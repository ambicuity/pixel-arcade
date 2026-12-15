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
