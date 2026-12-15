// Made By Ritesh Rana, contact@riteshrana.engineer
// D1 access for the leaderboard. Everything else talks to the database
// through these functions. Every board is keyed by a period: 'all' for the
// all-time board, or a week's Monday date (see week.js) for a weekly board.

export const ALL_TIME = 'all';

const ORDER = 'score DESC, duration_ms ASC, created_at ASC';

const TOP_SQL = `
  SELECT username, score, duration_ms AS durationMs, created_at AS createdAt
  FROM bests
  WHERE game = ?1 AND period = ?2
  ORDER BY ${ORDER}
  LIMIT ?3`;

// Top N of every game in one query: rank within each game, then cut.
const TOP_ALL_SQL = `
  SELECT game, username, score, durationMs, createdAt, position AS rank
  FROM (
    SELECT game, username, score, duration_ms AS durationMs, created_at AS createdAt,
      ROW_NUMBER() OVER (PARTITION BY game ORDER BY ${ORDER}) AS position
    FROM bests
    WHERE period = ?1
  )
  WHERE position <= ?2
  ORDER BY game, position`;

// Keep only a player's best run: a higher score, or the same score faster.
const UPSERT_SQL = `
  INSERT INTO bests (game, period, username, score, duration_ms, created_at)
  VALUES (?1, ?2, ?3, ?4, ?5, ?6)
  ON CONFLICT (game, period, username) DO UPDATE SET
    score = excluded.score,
    duration_ms = excluded.duration_ms,
    created_at = excluded.created_at
  WHERE excluded.score > bests.score
     OR (excluded.score = bests.score AND excluded.duration_ms < bests.duration_ms)`;

const BEST_SQL = `
  SELECT score, duration_ms AS durationMs, created_at AS createdAt
  FROM bests WHERE game = ?1 AND period = ?2 AND username = ?3`;

const RANK_SQL = `
  SELECT COUNT(*) + 1 AS rank FROM bests
  WHERE game = ?1 AND period = ?2 AND (
    score > ?3
    OR (score = ?3 AND duration_ms < ?4)
    OR (score = ?3 AND duration_ms = ?4 AND created_at < ?5))`;

export async function topScores(db, game, period, limit) {
  const { results } = await db.prepare(TOP_SQL).bind(game, period, limit).all();
  return results.map((row, i) => ({ rank: i + 1, ...row }));
}

// Returns [{game, entries}] for every id in gameIds, in that order.
export async function topScoresAll(db, gameIds, period, limit) {
  const { results } = await db.prepare(TOP_ALL_SQL).bind(period, limit).all();
  const byGame = new Map(gameIds.map(id => [id, []]));
  for (const { game, ...entry } of results) byGame.get(game)?.push(entry);
  return gameIds.map(game => ({ game, entries: byGame.get(game) }));
}

// One player's rows on the all-time and current weekly boards, with each
// row's rank among everyone on that board. Usernames match case-insensitively
// (the column is COLLATE NOCASE).
const PLAYER_SQL = `
  SELECT game, period, username, score, durationMs, createdAt, position AS rank
  FROM (
    SELECT game, period, username, score, duration_ms AS durationMs, created_at AS createdAt,
      ROW_NUMBER() OVER (PARTITION BY game, period ORDER BY ${ORDER}) AS position
    FROM bests
    WHERE period IN (?1, ?2)
  )
  WHERE username = ?3 COLLATE NOCASE`;

// True when no other row on p's board ranks above p.
const IS_FIRST = `NOT EXISTS (
          SELECT 1 FROM bests b
          WHERE b.game = p.game AND b.period = p.period AND (
            b.score > p.score
            OR (b.score = p.score AND b.duration_ms < p.duration_ms)
            OR (b.score = p.score AND b.duration_ms = p.duration_ms AND b.created_at < p.created_at)))`;

// Weeks with at least one run, and finished weeks (before ?2) where the player
// was #1 in a game.
const STATS_SQL = `
  SELECT
    (SELECT COUNT(DISTINCT period) FROM bests
      WHERE username = ?1 AND period <> 'all') AS weeksPlayed,
    (SELECT COUNT(*) FROM bests p
      WHERE p.username = ?1 AND p.period <> 'all' AND p.period < ?2
        AND ${IS_FIRST}
    ) AS weeklyWins`;

// The same data for many players at once. ?1 is a JSON array of names,
// matched case-insensitively.
const NAMES_IN = 'lower(username) IN (SELECT lower(value) FROM json_each(?1))';
const MANY_ALL_TIME_SQL = `
  SELECT game, username, score, durationMs, createdAt, position AS rank
  FROM (
    SELECT game, username, score, duration_ms AS durationMs, created_at AS createdAt,
      ROW_NUMBER() OVER (PARTITION BY game ORDER BY ${ORDER}) AS position
    FROM bests
    WHERE period = 'all'
  )
  WHERE ${NAMES_IN}`;
const MANY_WEEKS_SQL = `
  SELECT lower(username) AS player, COUNT(DISTINCT period) AS weeksPlayed
  FROM bests WHERE period <> 'all' AND ${NAMES_IN} GROUP BY player`;
const MANY_WINS_SQL = `
  SELECT lower(p.username) AS player, COUNT(*) AS weeklyWins
  FROM bests p
  WHERE p.period <> 'all' AND p.period < ?2 AND lower(p.username) IN (SELECT lower(value) FROM json_each(?1))
    AND ${IS_FIRST}
  GROUP BY player`;

/**
 * Profile-shaped data ({username, stats, games:[{game, allTime}]}) for every
 * name that has scores; names with none are left out.
 */
export async function playersSummary(db, names, gameIds, week) {
  const list = JSON.stringify(names);
  const [rows, weeks, wins] = await Promise.all([
    db.prepare(MANY_ALL_TIME_SQL).bind(list).all(),
    db.prepare(MANY_WEEKS_SQL).bind(list).all(),
    db.prepare(MANY_WINS_SQL).bind(list, week).all()
  ]);
  const count = (results, key) => new Map(results.map(r => [r.player, r[key]]));
  const weeksBy = count(weeks.results, 'weeksPlayed');
  const winsBy = count(wins.results, 'weeklyWins');
  const byPlayer = new Map();
  for (const { game, username, ...best } of rows.results) {
    const key = username.toLowerCase();
    const player = byPlayer.get(key) ?? { username, bests: new Map() };
    player.bests.set(game, best);
    byPlayer.set(key, player);
  }
  return [...byPlayer].map(([key, { username, bests }]) => ({
    username,
    stats: { weeksPlayed: weeksBy.get(key) ?? 0, weeklyWins: winsBy.get(key) ?? 0 },
    games: gameIds.map(game => ({ game, allTime: bests.get(game) ?? null, weekly: null }))
  }));
}

/**
 * A player's bests in every game in gameIds, or null when they have none.
 * @returns {Promise<null | {username: string, stats: {weeksPlayed: number, weeklyWins: number}, games: Array<{game: string, allTime: object|null, weekly: object|null}>}>}
 */
export async function playerBests(db, username, gameIds, week) {
  const [{ results }, stats] = await Promise.all([
    db.prepare(PLAYER_SQL).bind(ALL_TIME, week, username).all(),
    db.prepare(STATS_SQL).bind(username, week).first()
  ]);
  if (!results.length) return null;
  const pick = (game, period) => {
    const row = results.find(r => r.game === game && r.period === period);
    return row ? { score: row.score, durationMs: row.durationMs, rank: row.rank, createdAt: row.createdAt } : null;
  };
  // The all-time row keeps the name as first saved (upserts never rewrite it).
  const named = gameIds.map(game => results.find(r => r.game === game && r.period === ALL_TIME)).find(Boolean)
    || results[0];
  return {
    username: named.username,
    stats: { weeksPlayed: stats.weeksPlayed, weeklyWins: stats.weeklyWins },
    games: gameIds.map(game => ({ game, allTime: pick(game, ALL_TIME), weekly: pick(game, week) }))
  };
}

async function standing(db, entry, period) {
  const { game, username, score, durationMs } = entry;
  const best = await db.prepare(BEST_SQL).bind(game, period, username).first();
  const { rank } = await db.prepare(RANK_SQL)
    .bind(game, period, best.score, best.durationMs, best.createdAt).first();
  const isPersonalBest = best.score === score && best.durationMs === durationMs;
  return { rank, isPersonalBest, best: { score: best.score, durationMs: best.durationMs } };
}

// Records a run on the all-time board and on its week's board, atomically.
export async function recordScore(db, entry, now, week) {
  const { game, username, score, durationMs } = entry;
  const upsert = period => db.prepare(UPSERT_SQL).bind(game, period, username, score, durationMs, now);
  await db.batch([upsert(ALL_TIME), upsert(week)]);
  const [allTime, weekly] = await Promise.all([standing(db, entry, ALL_TIME), standing(db, entry, week)]);
  return { ...allTime, weekly };
}

// A week's house runs: the week's rows are written once and never replace a
// row that exists; the all-time rows keep each house player's best, like a
// real run. House names are reserved (rules.js), so real players are never touched.
const INSERT_NEW_SQL = `
  INSERT INTO bests (game, period, username, score, duration_ms, created_at)
  VALUES (?1, ?2, ?3, ?4, ?5, ?6)
  ON CONFLICT (game, period, username) DO NOTHING`;

export async function saveHouseRuns(db, rows) {
  const statements = rows.flatMap(({ game, period, username, score, durationMs, createdAt }) => [
    db.prepare(INSERT_NEW_SQL).bind(game, period, username, score, durationMs, createdAt),
    db.prepare(UPSERT_SQL).bind(game, ALL_TIME, username, score, durationMs, createdAt)
  ]);
  await db.batch(statements);
}
