// Made By Ritesh Rana, contact@riteshrana.engineer
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { GAMES, validateSubmission } from '../src/rules.js';
import { weekOf, previousWeekOf } from '../src/week.js';
import { ACHIEVEMENTS } from '../../web/achievements.mjs';
import { HOUSE_PREFIX, houseRows, houseSql, houseWeekRows } from '../scripts/house-scores.mjs';
import { createFakeD1, createLimiter } from './fake-d1.mjs';

const SITE = 'https://pixel-arcade.riteshrana.engineer';
const API = 'https://pixel-arcade-api.riteshrana.engineer';
const NOW = Date.parse('2026-12-15T18:00:00Z'); // a Tuesday
const BOARDS = [...Object.keys(GAMES), 'fivecolor'];
const NEXT_MONDAY = Date.parse('2026-12-21T00:05:00Z'); // when the daily job first meets a new week
const CRON_CTX = { waitUntil() {} };

function seededEnv(now = NOW) {
  const DB = createFakeD1();
  DB.sqlite.exec(houseSql(now));
  return { DB, SUBMIT_LIMITER: createLimiter(), ALLOWED_ORIGINS: SITE };
}

async function get(env, path) {
  const res = await worker.fetch(new Request(API + path, { headers: { Origin: SITE } }), env);
  return (await res.json()).data;
}

// House names are reserved, so check each run's score and time under a player name.
test('every house run is one a real player could post', () => {
  for (const row of [...houseRows(NOW), ...houseWeekRows(weekOf(NEXT_MONDAY))]) {
    const result = validateSubmission({ game: row.game, username: 'score_check', score: row.score, durationMs: row.durationMs });
    assert.equal(result.ok, true, `${row.game} ${row.period} ${row.username}: ${result.error}`);
    assert.ok(row.username.startsWith(HOUSE_PREFIX));
  }
});

test('fills ten places on every board for all time, this week and last week', () => {
  const rows = houseRows(NOW);
  const periods = ['all', weekOf(NOW).start, previousWeekOf(NOW).start];
  for (const game of BOARDS) {
    for (const period of periods) {
      const board = rows.filter(r => r.game === game && r.period === period);
      assert.equal(board.length, 10, `${game} ${period}`);
      assert.equal(new Set(board.map(r => r.username.toLowerCase())).size, 10, `${game} ${period} names`);
    }
  }
});

test('runs are dated inside their own week and never in the future', () => {
  const thisWeek = weekOf(NOW), lastWeek = previousWeekOf(NOW);
  for (const row of houseRows(NOW)) {
    if (row.period === 'all') continue;
    const week = row.period === thisWeek.start ? thisWeek : lastWeek;
    const start = Date.parse(`${week.start}T00:00:00Z`);
    assert.ok(row.createdAt >= start && row.createdAt < Date.parse(week.resetsAt), `${row.game} ${row.username}`);
    assert.ok(row.createdAt < NOW);
  }
});

test('the all-time row is each house player\'s better weekly run', () => {
  const rows = houseRows(NOW);
  for (const top of rows.filter(r => r.period === 'all')) {
    const runs = rows.filter(r => r.period !== 'all' && r.game === top.game && r.username === top.username);
    assert.ok(runs.length >= 1);
    assert.equal(top.score, Math.max(...runs.map(r => r.score)));
  }
});

test('house scores stay below every score badge, so earning one beats them', () => {
  const goals = ACHIEVEMENTS.filter(a => a.game);
  for (const row of houseRows(NOW)) {
    const goal = goals.find(a => a.game === row.game);
    if (goal) assert.ok(row.score < goal.target, `${row.game} ${row.score} >= ${goal.target}`);
  }
});

test('the same moment always gives the same rows', () => {
  assert.deepEqual(houseRows(NOW), houseRows(NOW));
});

test('the API serves the seeded boards for every period', async () => {
  const env = seededEnv();
  for (const period of ['alltime', 'weekly', 'lastweek']) {
    const data = await get(env, `/v1/leaderboards?limit=10&period=${period}`);
    for (const { game, entries } of data.games) {
      assert.equal(entries.length, 10, `${game} ${period}`);
      assert.ok(entries[0].score >= entries[9].score);
    }
  }
  const five = await get(env, '/v1/leaderboard/fivecolor?period=weekly');
  assert.equal(five.entries.length, 10);
});

test('a real run that beats the house moves above it, and a weaker one does not', async () => {
  const env = seededEnv();
  const before = await get(env, '/v1/leaderboard/snake?period=weekly');
  const top = before.entries[0].score;
  const post = (username, score) => worker.fetch(new Request(`${API}/v1/scores`, {
    method: 'POST',
    headers: { Origin: SITE, 'Content-Type': 'application/json', 'CF-Connecting-IP': username },
    body: JSON.stringify({ game: 'snake', username, score, durationMs: 600000 })
  }), env);
  const strong = await (await post('real_player', top + 1)).json();
  assert.equal(strong.data.weekly.rank, 1);
  const weak = await (await post('new_player', 1)).json();
  assert.equal(weak.data.weekly.rank, 12);
});

test('seeding twice changes nothing and never overwrites a real player', () => {
  const DB = createFakeD1();
  DB.sqlite.prepare(`INSERT INTO bests VALUES ('snake', 'all', ?, 1, 1000, 1)`).run(`${HOUSE_PREFIX}Ace`);
  DB.sqlite.exec(houseSql(NOW));
  DB.sqlite.exec(houseSql(NOW));
  const count = DB.sqlite.prepare('SELECT COUNT(*) AS n FROM bests').get().n;
  assert.equal(count, houseRows(NOW).length);
  const kept = DB.sqlite.prepare(`SELECT score FROM bests WHERE game='snake' AND period='all' AND username=?`).get(`${HOUSE_PREFIX}Ace`);
  assert.equal(kept.score, 1);
});

// ---- the daily job that fills each new week ----

const runCron = (env, at) => worker.scheduled({ scheduledTime: at, cron: '5 0 * * *' }, env, CRON_CTX);
const rowsIn = (env, period) =>
  env.DB.sqlite.prepare('SELECT game, username, score, duration_ms AS durationMs, created_at AS createdAt FROM bests WHERE period = ?').all(period);

test('players cannot post under a house name', () => {
  for (const username of ['CPU_Ace', 'cpu_ace', 'Cpu_Newcomer']) {
    assert.deepEqual(validateSubmission({ game: 'snake', username, score: 5, durationMs: 60000 }),
      { ok: false, error: 'That name is reserved.' }, username);
  }
  assert.equal(validateSubmission({ game: 'snake', username: 'CPUfan', score: 5, durationMs: 60000 }).ok, true);
});

test('a new week gets ten house runs per board, dated just after it starts', () => {
  const week = weekOf(NEXT_MONDAY);
  const rows = houseWeekRows(week);
  const start = Date.parse(`${week.start}T00:00:00Z`);
  for (const game of BOARDS) {
    const board = rows.filter(r => r.game === game);
    assert.equal(board.length, 10, game);
    assert.ok(board.every(r => r.period === week.start && r.username.startsWith(HOUSE_PREFIX)));
    assert.ok(board.every(r => r.createdAt > start && r.createdAt < NEXT_MONDAY), game);
  }
  assert.deepEqual(houseWeekRows(week), rows);
});

test('the daily job fills the new week and leaves every other week alone', async () => {
  const env = seededEnv();
  const before = { last: rowsIn(env, previousWeekOf(NOW).start), seeded: rowsIn(env, weekOf(NOW).start) };
  await runCron(env, NEXT_MONDAY);
  assert.equal(rowsIn(env, weekOf(NEXT_MONDAY).start).length, 10 * BOARDS.length);
  assert.deepEqual(rowsIn(env, previousWeekOf(NOW).start), before.last);
  assert.deepEqual(rowsIn(env, weekOf(NOW).start), before.seeded);
  const data = await get(env, '/v1/leaderboards?limit=10&period=weekly');
  assert.ok(data.games.every(g => g.entries.length === 10));
});

test('running the job again in the same week changes nothing', async () => {
  const env = seededEnv();
  await runCron(env, NEXT_MONDAY);
  const once = rowsIn(env, 'all').concat(rowsIn(env, weekOf(NEXT_MONDAY).start));
  await runCron(env, NEXT_MONDAY + 86400000);   // Tuesday's run
  assert.deepEqual(rowsIn(env, 'all').concat(rowsIn(env, weekOf(NEXT_MONDAY).start)), once);
});

test('house all-time bests keep up with their weekly runs', async () => {
  const env = seededEnv();
  await runCron(env, NEXT_MONDAY);
  const allTime = new Map(rowsIn(env, 'all').map(r => [`${r.game}:${r.username}`, r.score]));
  for (const run of rowsIn(env, weekOf(NEXT_MONDAY).start)) {
    assert.ok(allTime.get(`${run.game}:${run.username}`) >= run.score, `${run.game} ${run.username}`);
  }
});

test('the job never touches real players', async () => {
  const env = seededEnv();
  const week = weekOf(NEXT_MONDAY).start;
  env.DB.sqlite.prepare(`INSERT INTO bests VALUES ('snake', ?, 'real_player', 2, 5000, ?)`).run(week, NEXT_MONDAY - 60000);
  env.DB.sqlite.prepare(`INSERT INTO bests VALUES ('snake', 'all', 'real_player', 2, 5000, ?)`).run(NEXT_MONDAY - 60000);
  await runCron(env, NEXT_MONDAY);
  const real = env.DB.sqlite.prepare(`SELECT period, score FROM bests WHERE username = 'real_player' ORDER BY period`).all();
  assert.deepEqual(real.map(r => ({ ...r })), [{ period: week, score: 2 }, { period: 'all', score: 2 }]);
});
