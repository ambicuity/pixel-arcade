// Made By Ritesh Rana, contact@riteshrana.engineer
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { validateSubmission, parseLimit, GAMES } from '../src/rules.js';
import { createFakeD1, createLimiter } from './fake-d1.mjs';

const SITE = 'https://pixel-arcade.riteshrana.engineer';
const API = 'https://pixel-arcade-api.riteshrana.engineer';

function makeEnv(limiter = createLimiter()) {
  return { DB: createFakeD1(), SUBMIT_LIMITER: limiter, ALLOWED_ORIGINS: `${SITE},http://localhost:8000` };
}

function submit(env, body, { origin = SITE, ip = '1.1.1.1', contentType = 'application/json' } = {}) {
  const headers = { 'Content-Type': contentType, 'CF-Connecting-IP': ip };
  if (origin) headers.Origin = origin;
  const payload = typeof body === 'string' ? body : JSON.stringify(body);
  return worker.fetch(new Request(`${API}/v1/scores`, { method: 'POST', headers, body: payload }), env);
}

function board(env, game, query = '') {
  return worker.fetch(new Request(`${API}/v1/leaderboard/${game}${query}`, { headers: { Origin: SITE } }), env);
}

const snakeOf = body => body.data.games.find(g => g.game === 'snake');
const run = (overrides = {}) => ({ game: 'snake', username: 'pixel_ace', score: 20, durationMs: 30000, ...overrides });

// ---- validation rules ----

test('accepts a well-formed submission and trims the name', () => {
  const result = validateSubmission(run({ username: '  pixel_ace ' }));
  assert.equal(result.ok, true);
  assert.equal(result.value.username, 'pixel_ace');
});

test('rejects unknown games, bad names and reserved names', () => {
  assert.equal(validateSubmission(run({ game: 'tetris' })).ok, false);
  assert.equal(validateSubmission(run({ game: '__proto__' })).ok, false);
  for (const username of ['ab', 'x'.repeat(21), 'has space', '<script>', 'émile', 42, 'Admin']) {
    assert.equal(validateSubmission(run({ username })).ok, false, String(username));
  }
});

test('rejects impossible scores and play times', () => {
  for (const [game, rules] of Object.entries(GAMES)) {
    assert.equal(validateSubmission(run({ game, score: rules.maxScore + 1, durationMs: 9e6 })).ok, false, game);
  }
  for (const score of [0, -5, 1.5, '20', NaN, Infinity, Number.MAX_SAFE_INTEGER + 2]) {
    assert.equal(validateSubmission(run({ score })).ok, false, String(score));
  }
  assert.equal(validateSubmission(run({ score: 100, durationMs: 1000 })).ok, false, 'snake too fast');
  assert.equal(validateSubmission(run({ durationMs: -1 })).ok, false);
  assert.equal(validateSubmission(run({ durationMs: 7 * 3600 * 1000 })).ok, false);
  assert.equal(validateSubmission(null).ok, false);
  assert.equal(validateSubmission([1]).ok, false);
});

test('limit parsing clamps to a safe range', () => {
  assert.equal(parseLimit(null), 10);
  assert.equal(parseLimit('abc'), 10);
  assert.equal(parseLimit('0'), 10);
  assert.equal(parseLimit('25'), 25);
  assert.equal(parseLimit('999'), 50);
});

// ---- HTTP API ----

test('health endpoint responds with the envelope', async () => {
  const res = await worker.fetch(new Request(`${API}/health`), makeEnv());
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { success: true, data: { status: 'ok' }, error: null });
});

test('records a score and returns it on the leaderboard', async () => {
  const env = makeEnv();
  const res = await submit(env, run());
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), SITE);
  const { data } = await res.json();
  assert.equal(data.rank, 1);
  assert.equal(data.isPersonalBest, true);

  const list = await (await board(env, 'snake')).json();
  assert.equal(list.success, true);
  assert.equal(list.data.entries.length, 1);
  assert.deepEqual(
    { ...list.data.entries[0], createdAt: 0 },
    { rank: 1, username: 'pixel_ace', score: 20, durationMs: 30000, createdAt: 0 }
  );
});

test('keeps only each player\'s best run, case-insensitively', async () => {
  const env = makeEnv();
  await submit(env, run({ score: 30, durationMs: 40000 }));
  const lower = await (await submit(env, run({ username: 'PIXEL_ACE', score: 10 }))).json();
  assert.equal(lower.data.isPersonalBest, false);
  assert.equal(lower.data.best.score, 30);
  await submit(env, run({ score: 30, durationMs: 35000 }));
  const { data } = await (await board(env, 'snake')).json();
  assert.equal(data.entries.length, 1);
  assert.equal(data.entries[0].score, 30);
  assert.equal(data.entries[0].durationMs, 35000);
});

test('ranks by score, then faster time; games are separate', async () => {
  const env = makeEnv();
  await submit(env, run({ game: 'mines', username: 'slow', score: 71, durationMs: 90000 }));
  await submit(env, run({ game: 'mines', username: 'fast', score: 71, durationMs: 40000 }));
  await submit(env, run({ game: 'mines', username: 'lost', score: 30, durationMs: 10000 }));
  const third = await (await submit(env, run({ game: 'mines', username: 'mid', score: 71, durationMs: 60000 }))).json();
  assert.equal(third.data.rank, 2);
  const { data } = await (await board(env, 'mines', '?limit=2')).json();
  assert.deepEqual(data.entries.map(e => e.username), ['fast', 'mid']);
  const snake = await (await board(env, 'snake')).json();
  assert.equal(snake.data.entries.length, 0);
});

test('rejects bad input with 400 and a readable message', async () => {
  const env = makeEnv();
  const res = await submit(env, run({ score: 5000 }));
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(body.success, false);
  assert.match(body.error, /Score/);
  assert.equal((await submit(env, '{not json')).status, 400);
  assert.equal((await submit(env, JSON.stringify({ pad: 'x'.repeat(2000) }))).status, 400);
  assert.equal((await submit(env, run(), { contentType: 'text/plain' })).status, 415);
});

test('blocks submissions from other origins', async () => {
  const env = makeEnv();
  assert.equal((await submit(env, run(), { origin: 'https://evil.example' })).status, 403);
  assert.equal((await submit(env, run(), { origin: null })).status, 403);
  const preflight = await worker.fetch(new Request(`${API}/v1/scores`, {
    method: 'OPTIONS', headers: { Origin: 'https://evil.example' }
  }), env);
  assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), null);
});

test('rate limits submissions per IP', async () => {
  const env = makeEnv(createLimiter(2));
  assert.equal((await submit(env, run())).status, 200);
  assert.equal((await submit(env, run())).status, 200);
  assert.equal((await submit(env, run())).status, 429);
  assert.equal((await submit(env, run(), { ip: '2.2.2.2' })).status, 200);
});

test('unknown routes, games and methods', async () => {
  const env = makeEnv();
  assert.equal((await board(env, 'tetris')).status, 404);
  assert.equal((await worker.fetch(new Request(`${API}/nope`), env)).status, 404);
  assert.equal((await worker.fetch(new Request(`${API}/v1/scores`), env)).status, 405);
  const del = await worker.fetch(new Request(`${API}/v1/leaderboard/snake`, { method: 'DELETE' }), env);
  assert.equal(del.status, 405);
});

test('database failures return a generic 500', async () => {
  const env = { ...makeEnv(), DB: { prepare: () => { throw new Error('D1 down'); } } };
  const original = console.error;
  console.error = () => {};
  try {
    const res = await board(env, 'snake');
    assert.equal(res.status, 500);
    assert.equal((await res.json()).error, 'Leaderboard is unavailable right now.');
  } finally {
    console.error = original;
  }
});

test('refuses writes when the rate limiter binding is missing', async () => {
  const env = { ...makeEnv(), SUBMIT_LIMITER: undefined };
  const original = console.error;
  console.error = () => {};
  try {
    assert.equal((await submit(env, run())).status, 429);
  } finally {
    console.error = original;
  }
});

test('rejects oversized bodies by Content-Length before reading', async () => {
  const env = makeEnv();
  const res = await worker.fetch(new Request(`${API}/v1/scores`, {
    method: 'POST',
    headers: { Origin: SITE, 'Content-Type': 'application/json', 'Content-Length': '5000' },
    body: JSON.stringify(run())
  }), env);
  assert.equal(res.status, 400);
});

test('measures the body limit in bytes, not characters', async () => {
  // 600 two-byte characters: under 1024 characters but over 1024 bytes.
  const body = JSON.stringify({ ...run(), pad: 'é'.repeat(600) });
  assert.ok(body.length < 1024 && new TextEncoder().encode(body).length > 1024);
  const res = await submit(makeEnv(), body);
  assert.equal(res.status, 400);
  assert.equal((await res.json()).error, 'Request body is too large.');
});

test('rejects offensive usernames on the server', async () => {
  for (const username of ['fuck_you', 'sh1thead', 'n1gger']) {
    assert.deepEqual(validateSubmission(run({ username })), { ok: false, error: 'Please choose a different name.' }, username);
  }
  assert.equal(validateSubmission(run({ username: 'Scunthorpe' })).ok, true);
  const res = await submit(makeEnv(), run({ username: 'b1tch' }));
  assert.equal(res.status, 400);
  assert.equal((await res.json()).error, 'Please choose a different name.');
});

// ---- all-games leaderboard ----

function allBoards(env, query = '') {
  return worker.fetch(new Request(`${API}/v1/leaderboards${query}`, { headers: { Origin: SITE } }), env);
}

test('returns every game, including empty ones, in catalog order', async () => {
  const env = makeEnv();
  const res = await allBoards(env);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), SITE);
  const { success, data } = await res.json();
  assert.equal(success, true);
  assert.deepEqual(data.games.map(g => g.game), Object.keys(GAMES));
  assert.ok(data.games.every(g => Array.isArray(g.entries) && g.entries.length === 0));
});

test('ranks each game separately and applies the limit per game', async () => {
  const env = makeEnv();
  for (const [username, score] of [['amy', 5], ['ben', 9], ['cat', 7]]) {
    await submit(env, run({ username, score, durationMs: 60000 }));
  }
  await submit(env, run({ game: 'mines', username: 'dan', score: 71, durationMs: 50000 }));
  await submit(env, run({ game: 'mines', username: 'eve', score: 71, durationMs: 45000 }));

  const { data } = await (await allBoards(env, '?limit=2')).json();
  const byGame = Object.fromEntries(data.games.map(g => [g.game, g.entries]));
  assert.deepEqual(byGame.snake.map(e => [e.rank, e.username, e.score]), [[1, 'ben', 9], [2, 'cat', 7]]);
  assert.deepEqual(byGame.mines.map(e => [e.rank, e.username]), [[1, 'eve'], [2, 'dan']]);
  assert.deepEqual(Object.keys(byGame.snake[0]).sort(), ['createdAt', 'durationMs', 'rank', 'score', 'username']);
  assert.equal(byGame.breaker.length, 0);
});

test('all-games endpoint only allows GET', async () => {
  const res = await worker.fetch(new Request(`${API}/v1/leaderboards`, { method: 'POST' }), makeEnv());
  assert.equal(res.status, 405);
});

// ---- weekly boards ----
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from './fake-d1.mjs';

const DAY = 24 * 60 * 60 * 1000;
const MON = Date.parse('2026-12-14T09:00:00Z');

async function withClock(t, now) {
  t.mock.timers.enable({ apis: ['Date'], now });
}

function weeklyBoards(env, query = '') {
  return worker.fetch(new Request(`${API}/v1/leaderboards?period=weekly${query}`, { headers: { Origin: SITE } }), env);
}

test('weekly board keeps this week\'s best even when lower than the all-time best', async t => {
  const env = makeEnv();
  await withClock(t, MON - 3 * DAY);                               // last week (Friday)
  await submit(env, run({ username: 'amy', score: 50, durationMs: 60000 }));
  t.mock.timers.setTime(MON + DAY);                                 // this week (Tuesday)
  const res = await (await submit(env, run({ username: 'amy', score: 20, durationMs: 60000 }))).json();
  assert.equal(res.data.isPersonalBest, false);
  assert.equal(res.data.rank, 1);
  assert.deepEqual(res.data.weekly, { rank: 1, isPersonalBest: true, best: { score: 20, durationMs: 60000 } });

  const all = await (await allBoards(env)).json();
  const week = await (await weeklyBoards(env)).json();
  assert.equal(all.data.period, 'alltime');
  assert.equal(snakeOf(all).entries[0].score, 50);
  assert.equal(week.data.period, 'weekly');
  assert.deepEqual(week.data.week, { start: '2026-12-14', resetsAt: '2026-12-21T00:00:00.000Z' });
  assert.equal(snakeOf(week).entries[0].score, 20);
});

test('weekly board starts empty again after Monday 00:00 UTC', async t => {
  const env = makeEnv();
  await withClock(t, MON);
  await submit(env, run({ username: 'amy' }));
  t.mock.timers.setTime(MON + 7 * DAY);
  const week = await (await weeklyBoards(env)).json();
  assert.equal(week.data.week.start, '2026-12-21');
  assert.ok(week.data.games.every(g => g.entries.length === 0));
  const all = await (await allBoards(env)).json();
  assert.equal(snakeOf(all).entries.length, 1);
});

test('single-game board supports the weekly period', async t => {
  const env = makeEnv();
  await withClock(t, MON - DAY);
  await submit(env, run({ username: 'old', score: 90, durationMs: 60000 }));
  t.mock.timers.setTime(MON);
  await submit(env, run({ username: 'new', score: 10, durationMs: 60000 }));
  const week = await (await board(env, 'snake', '?period=weekly')).json();
  assert.deepEqual(week.data.entries.map(e => e.username), ['new']);
  assert.equal(week.data.week.start, '2026-12-14');
  const all = await (await board(env, 'snake')).json();
  assert.deepEqual(all.data.entries.map(e => e.username), ['old', 'new']);
});

test('rejects an unknown period', async () => {
  const res = await allBoards(makeEnv(), '?period=yearly');
  assert.equal(res.status, 400);
  assert.match((await res.json()).error, /period/);
});

test('migration keeps existing scores and files them under their week', () => {
  const sqlite = new DatabaseSync(':memory:');
  applyMigrations(sqlite, '0001_create_scores.sql');
  sqlite.prepare('INSERT INTO scores VALUES (?, ?, ?, ?, ?)').run('snake', 'amy', 40, 60000, Date.parse('2026-12-20T23:00:00Z'));
  sqlite.prepare('INSERT INTO scores VALUES (?, ?, ?, ?, ?)').run('mines', 'ben', 71, 50000, Date.parse('2026-12-21T01:00:00Z'));
  applyMigrations(sqlite);
  const rows = sqlite.prepare('SELECT game, period, username, score FROM bests ORDER BY game, period').all().map(r => ({ ...r }));
  assert.deepEqual(rows, [
    { game: 'mines', period: '2026-12-21', username: 'ben', score: 71 },
    { game: 'mines', period: 'all', username: 'ben', score: 71 },
    { game: 'snake', period: '2026-12-14', username: 'amy', score: 40 },
    { game: 'snake', period: 'all', username: 'amy', score: 40 }
  ]);
  const tables = sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='scores'").all();
  assert.equal(tables.length, 0);
});

// ---- last week's winners ----

test('lastweek returns the previous week\'s board, not this week\'s', async t => {
  const env = makeEnv();
  await withClock(t, MON - 8 * DAY);                                  // two weeks ago
  await submit(env, run({ username: 'ancient', score: 99, durationMs: 90000 }));
  t.mock.timers.setTime(MON - 2 * DAY);                               // last week (Saturday)
  await submit(env, run({ username: 'champ', score: 30, durationMs: 60000 }));
  await submit(env, run({ username: 'runner', score: 20, durationMs: 60000 }));
  await submit(env, run({ game: 'mines', username: 'sweeper', score: 71, durationMs: 40000 }));
  t.mock.timers.setTime(MON + DAY);                                   // this week
  await submit(env, run({ username: 'current', score: 50, durationMs: 60000 }));

  const res = await worker.fetch(new Request(`${API}/v1/leaderboards?period=lastweek&limit=1`, { headers: { Origin: SITE } }), env);
  assert.equal(res.status, 200);
  const { data } = await res.json();
  assert.equal(data.period, 'lastweek');
  assert.deepEqual(data.week, { start: '2026-12-07', resetsAt: '2026-12-14T00:00:00.000Z' });
  const byGame = Object.fromEntries(data.games.map(g => [g.game, g.entries.map(e => e.username)]));
  assert.deepEqual(byGame.snake, ['champ']);
  assert.deepEqual(byGame.mines, ['sweeper']);
  assert.deepEqual(byGame.breaker, []);
});

test('the error message lists every period', async () => {
  const res = await allBoards(makeEnv(), '?period=monthly');
  assert.equal((await res.json()).error, 'period must be alltime, weekly or lastweek.');
});

// ---- player profiles ----

function profile(env, name) {
  return worker.fetch(new Request(`${API}/v1/players/${name}`, { headers: { Origin: SITE } }), env);
}

test('a profile lists every game with all-time and weekly bests and ranks', async t => {
  const env = makeEnv();
  await withClock(t, MON - 3 * DAY);                                   // last week
  await submit(env, run({ username: 'Amy_Pix', score: 50, durationMs: 60000 }));
  await submit(env, run({ username: 'bob', score: 70, durationMs: 60000 }));
  t.mock.timers.setTime(MON + DAY);                                    // this week
  await submit(env, run({ username: 'amy_pix', score: 20, durationMs: 60000 }));
  await submit(env, run({ game: 'mines', username: 'amy_pix', score: 71, durationMs: 40000 }));

  const res = await profile(env, 'AMY_PIX');                           // any casing finds the player
  assert.equal(res.status, 200);
  const { data } = await res.json();
  assert.equal(data.username, 'Amy_Pix');                              // as first saved
  assert.deepEqual(data.week, { start: '2026-12-14', resetsAt: '2026-12-21T00:00:00.000Z' });
  assert.deepEqual(data.games.map(g => g.game), Object.keys(GAMES));
  const snake = data.games.find(g => g.game === 'snake');
  assert.deepEqual(
    { a: [snake.allTime.score, snake.allTime.rank], w: [snake.weekly.score, snake.weekly.rank] },
    { a: [50, 2], w: [20, 1] });
  const mines = data.games.find(g => g.game === 'mines');
  assert.deepEqual([mines.allTime.score, mines.allTime.durationMs, mines.allTime.rank], [71, 40000, 1]);
  const breaker = data.games.find(g => g.game === 'breaker');
  assert.equal(breaker.allTime, null);
  assert.equal(breaker.weekly, null);
});

test('a player with an all-time best but no run this week has a null weekly entry', async t => {
  const env = makeEnv();
  await withClock(t, MON - 3 * DAY);
  await submit(env, run({ username: 'oldtimer' }));
  t.mock.timers.setTime(MON + DAY);
  const { data } = await (await profile(env, 'oldtimer')).json();
  const snake = data.games.find(g => g.game === 'snake');
  assert.equal(snake.allTime.rank, 1);
  assert.equal(snake.weekly, null);
});

test('unknown players get 404 and invalid names get 400', async () => {
  const env = makeEnv();
  const missing = await profile(env, 'nobody_here');
  assert.equal(missing.status, 404);
  assert.equal((await missing.json()).error, 'No scores for that player yet.');
  for (const bad of ['ab', 'has%20space', 'x'.repeat(21), '%3Cscript%3E']) {
    const res = await profile(env, bad);
    assert.equal(res.status, 400, bad);
  }
  const post = await worker.fetch(new Request(`${API}/v1/players/someone`, { method: 'POST', headers: { Origin: SITE } }), env);
  assert.equal(post.status, 405);
});

test('a profile counts weeks played and finished weeks won', async t => {
  const env = makeEnv();
  await withClock(t, MON - 10 * DAY);                                  // two weeks ago
  await submit(env, run({ username: 'amy', score: 40 }));
  await submit(env, run({ username: 'bob', score: 30 }));
  t.mock.timers.setTime(MON - 3 * DAY);                                // last week
  await submit(env, run({ username: 'bob', score: 60 }));
  await submit(env, run({ username: 'Amy', score: 50 }));
  await submit(env, run({ game: 'mines', username: 'amy', score: 71, durationMs: 40000 }));
  t.mock.timers.setTime(MON + DAY);                                    // this week: a lead here is not a win yet
  await submit(env, run({ username: 'amy', score: 90 }));

  const amy = (await (await profile(env, 'amy')).json()).data;
  assert.deepEqual(amy.stats, { weeksPlayed: 3, weeklyWins: 2 });     // snake two weeks ago, mines last week
  const bob = (await (await profile(env, 'bob')).json()).data;
  assert.deepEqual(bob.stats, { weeksPlayed: 2, weeklyWins: 1 });     // snake last week
});

// ---- badges for many players ----

function badgesFor(env, names) {
  return worker.fetch(new Request(`${API}/v1/badges?names=${names}`, { headers: { Origin: SITE } }), env);
}

test('badges returns earned achievement ids for each known player', async t => {
  const env = makeEnv();
  await withClock(t, MON - 3 * DAY);                                    // last week
  await submit(env, run({ username: 'Amy', score: 55 }));
  await submit(env, run({ username: 'bob', score: 10 }));
  t.mock.timers.setTime(MON + DAY);
  await submit(env, run({ game: 'mines', username: 'bob', score: 71, durationMs: 40000 }));

  const res = await badgesFor(env, 'amy,BOB,ghost_player');
  assert.equal(res.status, 200);
  const { data } = await res.json();
  const byName = Object.fromEntries(data.players.map(p => [p.username, p.badges.sort()]));
  assert.deepEqual(Object.keys(byName).sort(), ['Amy', 'bob']);           // unknown names are left out
  assert.deepEqual(byName.Amy, ['champion', 'first_post', 'snake_50', 'top_10', 'weekly_winner'].sort());
  assert.deepEqual(byName.bob, ['champion', 'first_post', 'mines_clear', 'top_10'].sort());
});

test('badges rejects missing, invalid or too many names', async () => {
  const env = makeEnv();
  assert.equal((await badgesFor(env, '')).status, 400);
  assert.equal((await badgesFor(env, 'ok_name,bad%20name')).status, 400);
  const many = Array.from({ length: 71 }, (_, i) => `player_${i}`).join(',');
  const res = await badgesFor(env, many);
  assert.equal(res.status, 400);
  assert.equal((await res.json()).error, 'Ask for 1 to 70 player names.');
  const dupes = Array.from({ length: 80 }, () => 'same_name').join(',');  // duplicates count once
  assert.equal((await badgesFor(env, dupes)).status, 200);
});

test('badges accepts every name the leaderboard page can show: seven boards of ten', async () => {
  const env = makeEnv();
  const names = Array.from({ length: 70 }, (_, i) => `player_${i}`).join(',');
  const res = await badgesFor(env, names);
  assert.equal(res.status, 200);
  assert.deepEqual((await res.json()).data.players, []);
});

test('Pixel Blocks keeps Classic and 5 Colors scores separate and Rapid unranked', async () => {
  const env = makeEnv();
  for (const [game, score] of [['classic', 345000], ['fivecolor', 22000]]) {
    const response = await submit(env, run({game, score, durationMs: 120000}));
    assert.equal(response.status, 200);
    for (const query of ['', '?period=weekly']) {
      const {data} = await (await board(env, game, query)).json();
      assert.deepEqual(data.entries.map(entry => entry.score), [score]);
    }
  }
  assert.equal((await board(env, 'rapid')).status, 404);
});
