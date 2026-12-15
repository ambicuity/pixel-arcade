import test from 'node:test';
import assert from 'node:assert/strict';
import { ACHIEVEMENTS, achievementsFor } from '../web/achievements.mjs';
import { catalog } from '../web/games.mjs';

const GAME_IDS = ['snake', 'breaker', 'merge', 'stack', 'wings', 'mines'];
const best = (score, rank = 5, durationMs = 60000) => ({ score, rank, durationMs, createdAt: 1 });
function profileWith(bests = {}, stats = { weeksPlayed: 0, weeklyWins: 0 }) {
  return { username: 'amy', stats, games: GAME_IDS.map(game => ({ game, allTime: bests[game] ?? null, weekly: null })) };
}
const earned = list => list.filter(a => a.earned).map(a => a.id);

test('every achievement has a unique id, a name, a description and an icon', () => {
  assert.equal(new Set(ACHIEVEMENTS.map(a => a.id)).size, ACHIEVEMENTS.length);
  for (const a of ACHIEVEMENTS) {
    assert.ok(a.name && a.description && a.icon, a.id);
    if (a.game) assert.ok(Object.hasOwn(catalog, a.game), a.id);
  }
});

test('a new profile has nothing earned and shows progress toward each goal', () => {
  const list = achievementsFor(profileWith());
  assert.deepEqual(earned(list), []);
  assert.equal(list.length, ACHIEVEMENTS.length);
  assert.deepEqual(list.find(a => a.id === 'explorer').progress, { current: 0, target: 6 });
  assert.deepEqual(list.find(a => a.id === 'snake_50').progress, { current: 0, target: 50 });
});

test('score, rank and weekly achievements unlock from the profile', () => {
  const list = achievementsFor(profileWith(
    { snake: best(50, 1), breaker: best(400, 12), mines: best(71, 3, 40000), stack: best(24, 9) },
    { weeksPlayed: 4, weeklyWins: 1 }));
  assert.deepEqual(earned(list).sort(), ['breaker_clear', 'champion', 'first_post', 'mines_clear', 'regular', 'snake_50', 'top_10', 'weekly_winner'].sort());
  assert.deepEqual(list.find(a => a.id === 'explorer').progress, { current: 4, target: 6 });
  assert.deepEqual(list.find(a => a.id === 'stack_25').progress, { current: 24, target: 25 });
});

test('progress never shows more than the target, and earned badges come first', () => {
  const list = achievementsFor(profileWith({ snake: best(200) }, { weeksPlayed: 9, weeklyWins: 0 }));
  assert.deepEqual(list.find(a => a.id === 'snake_50').progress, { current: 50, target: 50 });
  assert.deepEqual(list.find(a => a.id === 'regular').progress, { current: 4, target: 4 });
  const firstLocked = list.findIndex(a => !a.earned);
  assert.ok(list.slice(firstLocked).every(a => !a.earned));
});

test('a profile from an older server without stats still works', () => {
  const { stats, ...old } = profileWith({ snake: best(10, 15) });
  const list = achievementsFor(old);
  assert.deepEqual(earned(list), ['first_post']);
  assert.deepEqual(list.find(a => a.id === 'regular').progress, { current: 0, target: 4 });
});

test('showcase leaves out badges every board player has and ranks the rest', async () => {
  const { showcase } = await import('../web/achievements.mjs');
  const all = ['first_post', 'top_10', 'snake_50', 'regular', 'weekly_winner', 'champion', 'mines_clear'];
  const { shown, hidden } = showcase(all);
  assert.deepEqual(shown.map(b => b.id), ['champion', 'weekly_winner', 'regular']);
  assert.deepEqual(hidden.map(b => b.id), ['snake_50', 'mines_clear']);
  assert.deepEqual(showcase(['first_post', 'top_10']), { shown: [], hidden: [] });
  assert.deepEqual(showcase(['not_a_badge', 'explorer']).shown.map(b => b.id), ['explorer']);
});

test('showcase can leave out more badges for a list where everyone has them', async () => {
  const { showcase } = await import('../web/achievements.mjs');
  const ids = ['weekly_winner', 'champion', 'regular', 'snake_50', 'explorer'];
  assert.deepEqual(showcase(ids, { exclude: ['weekly_winner'] }).shown.map(b => b.id), ['champion', 'explorer', 'regular']);
  assert.deepEqual(showcase(ids, { limit: 1 }).hidden.map(b => b.id), ['weekly_winner', 'explorer', 'regular', 'snake_50']);
});

test('showcase with no limit lists every notable badge in showcase order', async () => {
  const { showcase } = await import('../web/achievements.mjs');
  const ids = ['first_post', 'mines_clear', 'weekly_winner', 'champion', 'top_10', 'regular'];
  const { shown, hidden } = showcase(ids, { limit: Infinity });
  assert.deepEqual(shown.map(b => b.id), ['champion', 'weekly_winner', 'regular', 'mines_clear']);
  assert.deepEqual(hidden, []);
});
