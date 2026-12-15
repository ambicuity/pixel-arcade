// Made By Ritesh Rana, contact@riteshrana.engineer
import test from 'node:test';
import assert from 'node:assert/strict';
import { ACHIEVEMENTS, achievementsFor } from '../web/achievements.mjs';
import { catalog } from '../web/games.mjs';

const GAME_IDS = ['classic', 'snake', 'breaker', 'merge', 'stack', 'wings', 'mines'];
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
  assert.deepEqual(list.find(a => a.id === 'explorer').progress, { current: 0, target: 7 });
  assert.deepEqual(list.find(a => a.id === 'snake_50').progress, { current: 0, target: 50 });
});

test('score, rank and weekly achievements unlock from the profile', () => {
  const list = achievementsFor(profileWith(
    { snake: best(50, 1), breaker: best(400, 12), mines: best(71, 3, 40000), stack: best(24, 9) },
    { weeksPlayed: 4, weeklyWins: 1 }));
  assert.deepEqual(earned(list).sort(), ['breaker_clear', 'champion', 'first_post', 'mines_clear', 'regular', 'snake_50', 'top_10', 'weekly_winner'].sort());
  assert.deepEqual(list.find(a => a.id === 'explorer').progress, { current: 4, target: 7 });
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

// ---- tooltip details for the profile's Achievements section ----

const NAMES = { classic: 'Blocks', snake: 'Snake', breaker: 'Breaker', merge: 'Merge', stack: 'Stack', wings: 'Wings', mines: 'Mines' };

async function details(bests, stats) {
  const { achievementsFor, badgeDetail } = await import('../web/achievements.mjs');
  const profile = profileWith(bests, stats);
  return Object.fromEntries(achievementsFor(profile).map(b => [b.id, badgeDetail(b, profile, NAMES)]));
}

test('badge details describe progress from the player\'s own scores', async () => {
  const d = await details(
    { snake: best(42, 2), mines: best(71, 1, 40000), merge: best(12500, 4) },
    { weeksPlayed: 2, weeklyWins: 0 });
  assert.deepEqual(d.snake_50, ['Best: 42 of 50 · 8 to go']);
  assert.deepEqual(d.merge_10k, ['Best: 12,500 (goal 10,000)']);
  assert.deepEqual(d.wings_25, ['Not played yet']);
  assert.deepEqual(d.explorer, ['Played: Snake, Merge, Mines', 'Still to play: Blocks, Breaker, Stack, Wings']);
  assert.deepEqual(d.regular, ['Played in 2 of 4 weeks · 2 to go']);
  assert.deepEqual(d.champion, ['Best all-time rank: #1 in Mines']);
  assert.deepEqual(d.top_10, ['Best all-time rank: #1 in Mines']);
  assert.deepEqual(d.weekly_winner, ['No finished week won yet']);
  assert.deepEqual(d.first_post, ['Posted in 3 of 7 games']);
});

test('badge details for a finished set and for singular counts', async () => {
  const all = Object.fromEntries(GAME_IDS.map(g => [g, best(1, 30)]));
  const d = await details(all, { weeksPlayed: 1, weeklyWins: 1 });
  assert.deepEqual(d.explorer, ['Played all seven games']);
  assert.deepEqual(d.weekly_winner, ['Won 1 week']);
  assert.deepEqual(d.regular, ['Played in 1 of 4 weeks · 3 to go']);
  assert.deepEqual(d.top_10, ['Best all-time rank: #30 in Blocks']);
  const none = await details({}, undefined);
  assert.deepEqual(none.top_10, ['No scores yet']);
  assert.deepEqual(none.explorer, ['Played: none yet', 'Still to play: Blocks, Snake, Breaker, Merge, Stack, Wings, Mines']);
});

// ---- badges on each game card of the profile ----

async function cardBadges(bests, game) {
  const { gameBadges } = await import('../web/achievements.mjs');
  return gameBadges(profileWith(bests), game, NAMES)
    .map(({ badge, earned, lines }) => `${earned ? '★' : '·'} ${badge.id}: ${lines.join(' / ')}`);
}

test('a game card shows its score badge and the rank badge it earns', async () => {
  const bests = { snake: best(60, 1), breaker: best(260, 4), mines: best(30, 14) };
  assert.deepEqual(await cardBadges(bests, 'snake'),
    ['★ snake_50: Best: 60 (goal 50)', '★ champion: #1 all time in Snake']);
  assert.deepEqual(await cardBadges(bests, 'breaker'),
    ['· breaker_clear: Best: 260 of 400 · 140 to go', '★ top_10: #4 all time in Breaker']);
  assert.deepEqual(await cardBadges(bests, 'mines'), ['· mines_clear: Best: 30 of 71 · 41 to go']);
  assert.deepEqual(await cardBadges(bests, 'wings'), ['· wings_25: Not played yet']);
});

// ---- Weekly Winner progress on a game card's "This week" row ----

function weeklyProfile(weekly, stats) {
  const p = profileWith({ snake: best(40, 3) }, stats);
  return { ...p, games: p.games.map(g => (g.game in weekly ? { ...g, weekly: weekly[g.game] } : g)) };
}

test('the This week row shows how close the player is to winning the week', async () => {
  const { weeklyBadge } = await import('../web/achievements.mjs');
  const leading = weeklyBadge(weeklyProfile({ snake: best(30, 1) }), 'snake', NAMES);
  assert.equal(leading.badge.id, 'weekly_winner');
  assert.equal(leading.leading, true);
  assert.deepEqual(leading.lines, ['#1 this week in Snake', 'Stay #1 until Mon 00:00 UTC to earn it']);

  const chasing = weeklyBadge(weeklyProfile({ snake: best(12, 3) }), 'snake', NAMES);
  assert.equal(chasing.leading, false);
  assert.deepEqual(chasing.lines, ['#3 this week in Snake', 'Reach #1 by Mon 00:00 UTC to earn it']);

  const again = weeklyBadge(weeklyProfile({ snake: best(30, 1) }, { weeksPlayed: 3, weeklyWins: 2 }), 'snake', NAMES);
  assert.deepEqual(again.lines, ['#1 this week in Snake', 'Stay #1 until Mon 00:00 UTC to win another week']);

  assert.equal(weeklyBadge(weeklyProfile({}), 'snake', NAMES), null);   // no run this week
});
