// D1 access for the leaderboard. Everything else talks to the database
// through these functions.

const TOP_SQL = `
  SELECT username, score, duration_ms AS durationMs, created_at AS createdAt
  FROM scores
  WHERE game = ?1
  ORDER BY score DESC, duration_ms ASC, created_at ASC
  LIMIT ?2`;

// Top N of every game in one query: rank within each game, then cut.
const TOP_ALL_SQL = `
  SELECT game, username, score, durationMs, createdAt, position AS rank
  FROM (
    SELECT game, username, score, duration_ms AS durationMs, created_at AS createdAt,
      ROW_NUMBER() OVER (
        PARTITION BY game ORDER BY score DESC, duration_ms ASC, created_at ASC
      ) AS position
    FROM scores
  )
  WHERE position <= ?1
  ORDER BY game, position`;

// Keep only a player's best run: a higher score, or the same score faster.
const UPSERT_SQL = `
  INSERT INTO scores (game, username, score, duration_ms, created_at)
  VALUES (?1, ?2, ?3, ?4, ?5)
  ON CONFLICT (game, username) DO UPDATE SET
    score = excluded.score,
    duration_ms = excluded.duration_ms,
    created_at = excluded.created_at
  WHERE excluded.score > scores.score
     OR (excluded.score = scores.score AND excluded.duration_ms < scores.duration_ms)`;

const BEST_SQL = `
  SELECT score, duration_ms AS durationMs, created_at AS createdAt
  FROM scores WHERE game = ?1 AND username = ?2`;

const RANK_SQL = `
  SELECT COUNT(*) + 1 AS rank FROM scores
  WHERE game = ?1 AND (
    score > ?2
    OR (score = ?2 AND duration_ms < ?3)
    OR (score = ?2 AND duration_ms = ?3 AND created_at < ?4))`;

export async function topScores(db, game, limit) {
  const { results } = await db.prepare(TOP_SQL).bind(game, limit).all();
  return results.map((row, i) => ({ rank: i + 1, ...row }));
}

// Returns [{game, entries}] for every id in gameIds, in that order.
export async function topScoresAll(db, gameIds, limit) {
  const { results } = await db.prepare(TOP_ALL_SQL).bind(limit).all();
  const byGame = new Map(gameIds.map(id => [id, []]));
  for (const { game, ...entry } of results) byGame.get(game)?.push(entry);
  return gameIds.map(game => ({ game, entries: byGame.get(game) }));
}

export async function recordScore(db, entry, now) {
  const { game, username, score, durationMs } = entry;
  await db.prepare(UPSERT_SQL).bind(game, username, score, durationMs, now).run();
  const best = await db.prepare(BEST_SQL).bind(game, username).first();
  const { rank } = await db.prepare(RANK_SQL)
    .bind(game, best.score, best.durationMs, best.createdAt).first();
  const isPersonalBest = best.score === score && best.durationMs === durationMs;
  return { rank, isPersonalBest, best: { score: best.score, durationMs: best.durationMs } };
}
