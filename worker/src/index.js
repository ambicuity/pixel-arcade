// Made By Ritesh Rana, contact@riteshrana.engineer
// Pixel Arcade leaderboard API (Cloudflare Worker + D1).
//
//   GET  /health                      -> liveness check
//   GET  /v1/leaderboard/:game?limit=&period=  -> top scores for one game
//   GET  /v1/leaderboards?limit=&period=       -> top scores for every game
//        period: alltime (default), weekly (Monday 00:00 UTC reset) or lastweek
//        (the finished week before; its resetsAt is when it ended)
//   GET  /v1/players/:name             -> a player's all-time and weekly bests and ranks,
//                                         plus stats {weeksPlayed, weeklyWins}
//   GET  /v1/badges?names=a,b,c        -> earned achievement ids for up to 70 players (one per board row)
//   POST /v1/scores                    -> record a run {game, username, score, durationMs}
//
// Cron (daily 00:05 UTC, wrangler.jsonc): fills the current week with house
// scores (src/house.js) the first time it runs in that week.
//
// Every JSON response uses the envelope {success, data, error}.

import { DEFAULT_LIMIT, GAMES, USERNAME_PATTERN, isGame, parseLimit, parsePeriod, validateSubmission } from './rules.js';
import { ALL_TIME, playerBests, playersSummary, recordScore, topScores, topScoresAll } from './store.js';
import { achievementsFor } from '../../web/achievements.mjs';
import { previousWeekOf, weekOf } from './week.js';
import { fillHouseWeek } from './house.js';

// The leaderboard page asks for every name on its boards in one call:
// one board per game, DEFAULT_LIMIT names each.
const MAX_BADGE_NAMES = Object.keys(GAMES).length * DEFAULT_LIMIT;

const MAX_BODY_BYTES = 1024;

function corsHeaders(origin, env) {
  const allowed = (env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
  if (!origin || !allowed.includes(origin)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin'
  };
}

function json(status, body, cors) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...cors
    }
  });
}
const ok = (data, cors) => json(200, { success: true, data, error: null }, cors);
const fail = (status, error, cors) => json(status, { success: false, data: null, error }, cors);

async function readJson(request) {
  const declared = Number(request.headers.get('Content-Length'));
  if (declared > MAX_BODY_BYTES) return { error: 'Request body is too large.' };
  // Content-Length can be absent or wrong, so measure the bytes actually sent.
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > MAX_BODY_BYTES) return { error: 'Request body is too large.' };
  try {
    return { body: JSON.parse(new TextDecoder().decode(bytes)) };
  } catch {
    return { error: 'Request body must be valid JSON.' };
  }
}

async function isRateLimited(env, request) {
  // Fail closed: without the limiter binding, refuse writes rather than allow unlimited ones.
  if (!env.SUBMIT_LIMITER) {
    console.error('SUBMIT_LIMITER binding is missing; rejecting submissions');
    return true;
  }
  const key = request.headers.get('CF-Connecting-IP') || 'unknown';
  const { success } = await env.SUBMIT_LIMITER.limit({ key });
  return !success;
}

// Reads ?period= and ?limit=; returns null when the period is invalid.
function boardQuery(url) {
  const period = parsePeriod(url.searchParams.get('period'));
  if (!period) return null;
  const limit = parseLimit(url.searchParams.get('limit'));
  if (period === 'alltime') return { period, key: ALL_TIME, limit, extra: {} };
  const week = period === 'lastweek' ? previousWeekOf(Date.now()) : weekOf(Date.now());
  return { period, key: week.start, limit, extra: { week } };
}
const BAD_PERIOD = 'period must be alltime, weekly or lastweek.';

async function handleLeaderboard(env, url, game, cors) {
  if (!isGame(game)) return fail(404, 'Unknown game.', cors);
  const query = boardQuery(url);
  if (!query) return fail(400, BAD_PERIOD, cors);
  const entries = await topScores(env.DB, game, query.key, query.limit);
  return ok({ game, period: query.period, ...query.extra, entries }, cors);
}

async function handleAllLeaderboards(env, url, cors) {
  const query = boardQuery(url);
  if (!query) return fail(400, BAD_PERIOD, cors);
  const games = await topScoresAll(env.DB, Object.keys(GAMES), query.key, query.limit);
  return ok({ period: query.period, ...query.extra, games }, cors);
}

async function handlePlayer(env, rawName, cors) {
  let name;
  try {
    name = decodeURIComponent(rawName);
  } catch {
    name = '';
  }
  if (!USERNAME_PATTERN.test(name)) return fail(400, 'Not a valid player name.', cors);
  const week = weekOf(Date.now());
  const found = await playerBests(env.DB, name, Object.keys(GAMES), week.start);
  if (!found) return fail(404, 'No scores for that player yet.', cors);
  return ok({ ...found, week }, cors);
}

async function handleBadges(env, url, cors) {
  const raw = (url.searchParams.get('names') || '').split(',').map(n => n.trim()).filter(Boolean);
  const seen = new Set();
  const names = raw.filter(n => !seen.has(n.toLowerCase()) && seen.add(n.toLowerCase()));
  if (!names.length || names.length > MAX_BADGE_NAMES) return fail(400, `Ask for 1 to ${MAX_BADGE_NAMES} player names.`, cors);
  if (!names.every(n => USERNAME_PATTERN.test(n))) return fail(400, 'Not a valid player name.', cors);
  const players = await playersSummary(env.DB, names, Object.keys(GAMES), weekOf(Date.now()).start);
  const badges = players.map(player => ({
    username: player.username,
    badges: achievementsFor(player).filter(a => a.earned).map(a => a.id)
  }));
  return ok({ players: badges }, cors);
}

async function handleSubmit(env, request, cors) {
  // Browsers always send Origin on cross-site POSTs; only accept our own site.
  if (!cors['Access-Control-Allow-Origin']) return fail(403, 'Origin not allowed.', cors);
  if (!(request.headers.get('Content-Type') || '').includes('application/json')) {
    return fail(415, 'Content-Type must be application/json.', cors);
  }
  if (await isRateLimited(env, request)) {
    return fail(429, 'Too many submissions. Try again in a minute.', cors);
  }
  const { body, error } = await readJson(request);
  if (error) return fail(400, error, cors);
  const result = validateSubmission(body);
  if (!result.ok) return fail(400, result.error, cors);
  const now = Date.now();
  const saved = await recordScore(env.DB, result.value, now, weekOf(now).start);
  return ok({ game: result.value.game, username: result.value.username, ...saved }, cors);
}

async function route(request, env, cors) {
  const url = new URL(request.url);
  const { pathname } = url;
  const method = request.method;

  if (method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (pathname === '/health' && method === 'GET') return ok({ status: 'ok' }, cors);

  const board = pathname.match(/^\/v1\/leaderboard\/([a-z]+)$/);
  if (board) {
    if (method !== 'GET') return fail(405, 'Method not allowed.', cors);
    return handleLeaderboard(env, url, board[1], cors);
  }
  if (pathname === '/v1/leaderboards') {
    if (method !== 'GET') return fail(405, 'Method not allowed.', cors);
    return handleAllLeaderboards(env, url, cors);
  }
  const player = pathname.match(/^\/v1\/players\/([^/]+)$/);
  if (player) {
    if (method !== 'GET') return fail(405, 'Method not allowed.', cors);
    return handlePlayer(env, player[1], cors);
  }
  if (pathname === '/v1/badges') {
    if (method !== 'GET') return fail(405, 'Method not allowed.', cors);
    return handleBadges(env, url, cors);
  }
  if (pathname === '/v1/scores') {
    if (method !== 'POST') return fail(405, 'Method not allowed.', cors);
    return handleSubmit(env, request, cors);
  }
  return fail(404, 'Not found.', cors);
}

export default {
  async fetch(request, env) {
    const cors = corsHeaders(request.headers.get('Origin'), env);
    try {
      return await route(request, env, cors);
    } catch (error) {
      // Logged to Workers observability; the client only sees a generic message.
      console.error('leaderboard request failed', request.method, new URL(request.url).pathname, error);
      return fail(500, 'Leaderboard is unavailable right now.', cors);
    }
  },

  async scheduled(controller, env) {
    try {
      await fillHouseWeek(env.DB, controller.scheduledTime);
    } catch (error) {
      // Logged to Workers observability; tomorrow's run tries the week again.
      console.error('house scores failed', new Date(controller.scheduledTime).toISOString(), error);
      throw error;
    }
  }
};
