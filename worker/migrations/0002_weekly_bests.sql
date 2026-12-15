-- Made By Ritesh Rana, contact@riteshrana.engineer
-- Best run per player, per game, per period. period is 'all' for the
-- all-time board, or the Monday (UTC, YYYY-MM-DD) that starts a weekly board.
-- A run updates both its 'all' row and its week's row, so a weekly board keeps
-- this week's best even when the player did better in an earlier week.
CREATE TABLE IF NOT EXISTS bests (
  game        TEXT    NOT NULL,
  period      TEXT    NOT NULL,
  username    TEXT    NOT NULL COLLATE NOCASE,
  score       INTEGER NOT NULL CHECK (score > 0),
  duration_ms INTEGER NOT NULL CHECK (duration_ms >= 0),
  created_at  INTEGER NOT NULL,
  PRIMARY KEY (game, period, username)
);

CREATE INDEX IF NOT EXISTS bests_rank
  ON bests (game, period, score DESC, duration_ms ASC, created_at ASC);

-- Carry over existing bests: all-time, plus the week each one was set in.
INSERT INTO bests (game, period, username, score, duration_ms, created_at)
  SELECT game, 'all', username, score, duration_ms, created_at FROM scores;
INSERT INTO bests (game, period, username, score, duration_ms, created_at)
  SELECT game, date(created_at / 1000, 'unixepoch', '-6 days', 'weekday 1'),
         username, score, duration_ms, created_at
  FROM scores;

DROP INDEX IF EXISTS scores_rank;
DROP TABLE scores;
