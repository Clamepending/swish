-- /race/<token>: a marble race a group watches at the same moment (src/race.ts). The names aren't here: they're in the link, after the #.
-- Deleted by the hourly cleanup 30 days after the start.
CREATE TABLE races (
  token TEXT PRIMARY KEY,
  n INTEGER NOT NULL,           -- how many marbles
  names_check TEXT NOT NULL,    -- hash of the names and a random key that is only in the link, so the page can tell if the names were changed
  start_at INTEGER NOT NULL,
  seed INTEGER,                 -- decides the whole race. Drawn when somebody first looks after the start, so nobody can know it before
  created_at INTEGER NOT NULL
);
CREATE INDEX races_start ON races(start_at);
