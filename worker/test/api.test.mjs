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
