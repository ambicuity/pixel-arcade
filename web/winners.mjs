// Made By Ritesh Rana, contact@riteshrana.engineer
// Last week's #1 in each game, shared by the home page banner and the
// leaderboard page's winners section.
import { fetchAll } from './leaderboard.mjs';

/**
 * Shapes a period=lastweek response for display, in the order of gameIds.
 * all: every known game with its winner entry or null; winners: only games with a winner.
 */
export function pickWinners(data, gameIds) {
  const top = new Map(data.games.map(({ game, entries }) => [game, entries[0] ?? null]));
  const all = gameIds.filter(id => top.has(id)).map(game => ({ game, entry: top.get(game) }));
  return { week: data.week, all, winners: all.filter(({ entry }) => entry) };
}

export async function loadLastWeekWinners(gameIds) {
  return pickWinners(await fetchAll(1, 'lastweek'), gameIds);
}
