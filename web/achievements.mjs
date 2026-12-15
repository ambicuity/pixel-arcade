// Achievement badges for player profiles. Every badge is worked out from the
// profile API response ({stats, games:[{game, allTime}]}), so nothing extra is
// stored: a badge appears as soon as the run that earns it is on the board.

const SCORE_GOALS = Object.freeze([
  { id: 'snake_50', game: 'snake', target: 50, icon: '🐍', name: 'Long Snake', description: 'Score 50 in Snake.' },
  { id: 'breaker_clear', game: 'breaker', target: 400, icon: '🧱', name: 'Wall Breaker', description: 'Clear every brick in Breaker.' },
  { id: 'merge_10k', game: 'merge', target: 10000, icon: '🔢', name: 'Big Merger', description: 'Score 10,000 in Merge.' },
  { id: 'stack_25', game: 'stack', target: 25, icon: '🗼', name: 'Sky High', description: 'Stack 25 layers.' },
  { id: 'wings_25', game: 'wings', target: 25, icon: '✈️', name: 'Frequent Flyer', description: 'Fly through 25 gates in Wings.' },
  { id: 'mines_clear', game: 'mines', target: 71, icon: '💣', name: 'Minesweeper', description: 'Clear the whole Mines board.' }
]);

const played = games => games.filter(g => g.allTime);
const bestRank = games => Math.min(Infinity, ...played(games).map(g => g.allTime.rank));
const scoreIn = (games, id) => games.find(g => g.game === id)?.allTime?.score ?? 0;

// current(profile) returns a number; the badge is earned once it reaches target.
const RULES = Object.freeze([
  { id: 'first_post', icon: '🎮', name: 'First Post', description: 'Post a score to the leaderboard.', target: 1,
    current: p => Math.min(1, played(p.games).length) },
  { id: 'explorer', icon: '🧭', name: 'Explorer', description: 'Post a score in all six games.', target: 6,
    current: p => played(p.games).length },
  { id: 'regular', icon: '📅', name: 'Regular', description: 'Play in 4 different weeks.', target: 4,
    current: p => p.stats?.weeksPlayed ?? 0 },
  { id: 'top_10', icon: '🔟', name: 'Top 10', description: 'Reach an all-time top 10.', target: 1,
    current: p => (bestRank(p.games) <= 10 ? 1 : 0) },
  { id: 'champion', icon: '👑', name: 'Champion', description: 'Hold an all-time #1 spot.', target: 1,
    current: p => (bestRank(p.games) === 1 ? 1 : 0) },
  { id: 'weekly_winner', icon: '🏆', name: 'Weekly Winner', description: 'Finish a week at #1 in any game.', target: 1,
    current: p => Math.min(1, p.stats?.weeklyWins ?? 0) },
  ...SCORE_GOALS.map(goal => ({ ...goal, current: p => scoreIn(p.games, goal.game) }))
]);

/** The badge list without the rules, for tests and documentation. */
export const ACHIEVEMENTS = Object.freeze(RULES.map(({ current, ...badge }) => Object.freeze(badge)));

/**
 * Every badge with earned and progress {current, target} for this profile,
 * earned badges first (each group keeps the list order).
 */
export function achievementsFor(profile) {
  const list = RULES.map(({ current, ...badge }) => {
    const value = Math.min(badge.target, current(profile));
    return { ...badge, earned: value >= badge.target, progress: { current: value, target: badge.target } };
  });
  return [...list.filter(a => a.earned), ...list.filter(a => !a.earned)];
}

// Badges every player on a board already has, so not worth showing there.
const COMMON = new Set(['first_post', 'top_10']);
// Most notable first; badges not listed keep the ACHIEVEMENTS order after these.
const SHOWCASE_ORDER = ['champion', 'weekly_winner', 'explorer', 'regular'];
const showcaseRank = id => {
  const i = SHOWCASE_ORDER.indexOf(id);
  return i === -1 ? SHOWCASE_ORDER.length + ACHIEVEMENTS.findIndex(a => a.id === id) : i;
};

/**
 * Which earned badges to show next to a name on a board: up to `limit` shown,
 * the rest hidden (for a "+N"). `exclude` leaves out more badges for a list
 * where everyone has them. Unknown ids are ignored.
 */
export function showcase(earnedIds, { limit = 3, exclude = [] } = {}) {
  const badges = ACHIEVEMENTS
    .filter(a => earnedIds.includes(a.id) && !COMMON.has(a.id) && !exclude.includes(a.id))
    .sort((a, b) => showcaseRank(a.id) - showcaseRank(b.id));
  return { shown: badges.slice(0, limit), hidden: badges.slice(limit) };
}
