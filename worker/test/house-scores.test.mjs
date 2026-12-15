// Made By Ritesh Rana, contact@riteshrana.engineer
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { GAMES, validateSubmission } from '../src/rules.js';
import { weekOf, previousWeekOf } from '../src/week.js';
import { ACHIEVEMENTS } from '../../web/achievements.mjs';
import { HOUSE_PREFIX, houseRows, houseSql } from '../scripts/house-scores.mjs';
import { createFakeD1, createLimiter } from './fake-d1.mjs';

const SITE = 'https://pixel-arcade.riteshrana.engineer';
const API = 'https://pixel-arcade-api.riteshrana.engineer';
const NOW = Date.parse('2026-12-15T18:00:00Z'); // a Tuesday
const BOARDS = [...Object.keys(GAMES), 'fivecolor'];

function seededEnv(now = NOW) {
  const DB = createFakeD1();
  DB.sqlite.exec(houseSql(now));
  return { DB, SUBMIT_LIMITER: createLimiter(), ALLOWED_ORIGINS: SITE };
}

async function get(env, path) {
  const res = await worker.fetch(new Request(API + path, { headers: { Origin: SITE } }), env);
  return (await res.json()).data;
}

test('every house run is one a real player could post', () => {
  for (const row of houseRows(NOW)) {
    const result = validateSubmission({ game: row.game, username: row.username, score: row.score, durationMs: row.durationMs });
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
