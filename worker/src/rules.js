// Made By Ritesh Rana, contact@riteshrana.engineer
// Server-side validation for score submissions.
// Scores come from the browser, so these checks reject impossible values and
// junk input. They cannot prove a score was earned (no client game is
// tamper-proof); they keep the board sane and make casual cheating obvious.

// Shared with the page so players get the same answer before posting.
import { isOffensiveName } from '../../web/username-filter.mjs';

export const USERNAME_PATTERN = /^[A-Za-z0-9_-]{3,20}$/;
export const MAX_DURATION_MS = 6 * 60 * 60 * 1000;
export const DEFAULT_LIMIT = 10;
export const MAX_LIMIT = 50;

// maxScore: the highest score the game rules allow.
// msPerPoint: a generous lower bound on play time per point.
// 5 Colors has a separate ranking within Pixel Blocks, outside the seven main boards.
const blockRules = Object.freeze({ maxScore: 9999999, msPerPoint: 0.1 });
export const GAMES = Object.freeze({
  classic: blockRules,
  snake: Object.freeze({ maxScore: 319, msPerPoint: 75 }),       // 18x18 board, 5-cell start, >=75 ms per step
  breaker: Object.freeze({ maxScore: 400, msPerPoint: 5 }),      // 40 bricks x 10 points
  merge: Object.freeze({ maxScore: 60000, msPerPoint: 0.5 }),    // reaching 2048 ends the run
  stack: Object.freeze({ maxScore: 5000, msPerPoint: 150 }),     // one drop per point
  wings: Object.freeze({ maxScore: 5000, msPerPoint: 800 }),     // gates arrive >1 s apart
  mines: Object.freeze({ maxScore: 71, msPerPoint: 0 })          // 81 squares - 10 mines
});

const RESERVED_NAMES = new Set(['admin', 'administrator', 'moderator', 'system', 'null', 'undefined']);
// House players (src/house.js). Reserved so only the daily job can post under them.
export const HOUSE_PREFIX = 'CPU_';

export function isGame(id) {
  return id === 'fivecolor' || (typeof id === 'string' && Object.hasOwn(GAMES, id));
}

export const PERIODS = Object.freeze(['alltime', 'weekly', 'lastweek']);

// Returns 'alltime' (the default), 'weekly', 'lastweek', or null for anything else.
export function parsePeriod(raw) {
  if (raw === null || raw === '') return 'alltime';
  return PERIODS.includes(raw) ? raw : null;
}

export function parseLimit(raw) {
  if (raw === null || raw === '') return DEFAULT_LIMIT;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) return DEFAULT_LIMIT;
  return Math.min(n, MAX_LIMIT);
}

// Returns {ok:true, value} with a fresh normalized object, or {ok:false, error}.
export function validateSubmission(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }
  const { game, username, score, durationMs } = body;
  if (!isGame(game)) return { ok: false, error: 'Unknown game.' };

  const name = typeof username === 'string' ? username.trim() : '';
  if (!USERNAME_PATTERN.test(name)) {
    return { ok: false, error: 'Name must be 3-20 letters, numbers, _ or -.' };
  }
  const lower = name.toLowerCase();
  if (RESERVED_NAMES.has(lower) || lower.startsWith(HOUSE_PREFIX.toLowerCase())) {
    return { ok: false, error: 'That name is reserved.' };
  }
  if (isOffensiveName(name)) return { ok: false, error: 'Please choose a different name.' };

  const rules = game === 'fivecolor' ? blockRules : GAMES[game];
  if (!Number.isSafeInteger(score) || score < 1 || score > rules.maxScore) {
    return { ok: false, error: 'Score is not valid for this game.' };
  }
  if (!Number.isSafeInteger(durationMs) || durationMs < 0 || durationMs > MAX_DURATION_MS) {
    return { ok: false, error: 'Play time is not valid.' };
  }
  if (durationMs < score * rules.msPerPoint) {
    return { ok: false, error: 'Score is not valid for this game.' };
  }
  return { ok: true, value: { game, username: name, score, durationMs } };
}
