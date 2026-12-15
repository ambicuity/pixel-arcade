// Made By Ritesh Rana, contact@riteshrana.engineer
// House scores: the arcade-cabinet default high-score table. Ten clearly
// labelled CPU_ players per board, so a visitor always finds a board to beat.
// Every house score sits below the game's score badge, and house rows never
// replace an existing row, so real runs always win on merit.
//
// houseRows(now) is the one-off seed for the weeks around `now` (see
// scripts/house-scores.mjs). fillHouseWeek(db, now) is the daily job in
// index.js: it gives the current week its house runs the first time it runs
// in that week, and does nothing on later runs.
import { HOUSE_PREFIX } from './rules.js';
import { saveHouseRuns } from './store.js';
import { weekOf, previousWeekOf } from './week.js';

export { HOUSE_PREFIX };
const ROSTER = Object.freeze(['Ace', 'Bolt', 'Comet', 'Dash', 'Echo', 'Flux',
  'Glitch', 'Halo', 'Ion', 'Jet', 'Kite', 'Lumen']);
const PLACES = 10;
const DECAY = 0.84;                 // each place scores about 84% of the one above
const LAST_WEEK_SCALE = 1;
const THIS_WEEK_SCALE = 0.85;       // the current week has only just started
const BASE_DURATION_MS = 5000;

// top: last week's #1 score, kept below the game's score badge.
// msPerPoint: a believable pace, well above the Worker's minimum.
const BOARDS = Object.freeze({
  classic: { top: 4200, msPerPoint: 55 },
  fivecolor: { top: 3600, msPerPoint: 55 },
  snake: { top: 44, msPerPoint: 520 },
  breaker: { top: 330, msPerPoint: 320 },
  merge: { top: 7600, msPerPoint: 26 },
  stack: { top: 22, msPerPoint: 2100 },
  wings: { top: 21, msPerPoint: 1700 },
  mines: { top: 64, msPerPoint: 1800 }
});

// Small deterministic PRNG (mulberry32), seeded from a string.
function random(seedText) {
  let seed = [...seedText].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261) >>> 0;
  return () => {
    seed = (seed + 0x6D2B79F5) >>> 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled(list, rand) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// The ten house players for a game: a different slice of the roster per game.
function playersFor(game, index) {
  return Array.from({ length: PLACES }, (_, i) => HOUSE_PREFIX + ROSTER[(index * 5 + i) % ROSTER.length]);
}

function weekRuns(game, board, players, week, scale, latest) {
  const rand = random(`${game}:${week.start}`);
  const start = Date.parse(`${week.start}T00:00:00Z`);
  const end = Math.min(Date.parse(week.resetsAt), latest);
  return shuffled(players, rand).map((username, place) => {
    const score = Math.max(1, Math.round(board.top * scale * DECAY ** place * (0.93 + 0.07 * rand())));
    const durationMs = BASE_DURATION_MS + Math.round(score * board.msPerPoint * (0.9 + 0.4 * rand()));
    const createdAt = start + Math.floor(rand() * Math.max(1, end - start));
    return { game, period: week.start, username, score, durationMs, createdAt };
  });
}

const better = (a, b) => (a.score > b.score || (a.score === b.score && a.durationMs < b.durationMs) ? a : b);

/** Every house row for the boards around `now` (epoch ms). */
export function houseRows(now) {
  const lastWeek = previousWeekOf(now);
  const thisWeek = weekOf(now);
  return Object.entries(BOARDS).flatMap(([game, board], index) => {
    const players = playersFor(game, index);
    const weekly = [
      ...weekRuns(game, board, players, lastWeek, LAST_WEEK_SCALE, now),
      ...weekRuns(game, board, players, thisWeek, THIS_WEEK_SCALE, now)
    ];
    const allTime = players.map(username =>
      ({ ...weekly.filter(r => r.username === username).reduce(better), period: 'all' }));
    return [...allTime, ...weekly];
  });
}

// A new week's runs are dated a few seconds apart just after the week starts,
// before the 00:05 UTC job runs, so they never depend on when the job runs.
const NEW_WEEK_STEP_MS = 15 * 1000;

/** The house runs for one week, fixed by the week alone. */
export function houseWeekRows(week) {
  const start = Date.parse(`${week.start}T00:00:00Z`);
  return Object.entries(BOARDS).flatMap(([game, board], index) => {
    const runs = weekRuns(game, board, playersFor(game, index), week, THIS_WEEK_SCALE, Infinity);
    return runs.map((run, place) => ({ ...run, createdAt: start + 1000 * (index + 1) + place * NEW_WEEK_STEP_MS }));
  });
}

/** The daily job: fill the week containing `now` with house runs. Safe to repeat. */
export async function fillHouseWeek(db, now) {
  await saveHouseRuns(db, houseWeekRows(weekOf(now)));
}

const quote = text => `'${String(text).replaceAll("'", "''")}'`;

/** One INSERT for every house row. Existing rows are left untouched. */
export function houseSql(now) {
  const values = houseRows(now).map(r =>
    `(${quote(r.game)}, ${quote(r.period)}, ${quote(r.username)}, ${r.score}, ${r.durationMs}, ${r.createdAt})`);
  return `INSERT INTO bests (game, period, username, score, duration_ms, created_at) VALUES\n  ${values.join(',\n  ')}\nON CONFLICT (game, period, username) DO NOTHING;\n`;
}

