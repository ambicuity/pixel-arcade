-- Made By Ritesh Rana, contact@riteshrana.engineer
-- One row per player per game, holding that player's best run.
CREATE TABLE IF NOT EXISTS scores (
  game        TEXT    NOT NULL,
  username    TEXT    NOT NULL COLLATE NOCASE,
  score       INTEGER NOT NULL CHECK (score > 0),
  duration_ms INTEGER NOT NULL CHECK (duration_ms >= 0),
  created_at  INTEGER NOT NULL,
  PRIMARY KEY (game, username)
);

-- Ranking order: higher score first, then faster run, then earlier run.
CREATE INDEX IF NOT EXISTS scores_rank
  ON scores (game, score DESC, duration_ms ASC, created_at ASC);
