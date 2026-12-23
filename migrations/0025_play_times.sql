-- /play/<game>: when people say they'll be online. One row per browser per time. No names or addresses: the voter is the
-- hash of a random code kept in that browser. Rows are deleted two days after the time.
CREATE TABLE play_times (
  game TEXT NOT NULL,
  start INTEGER NOT NULL,
  voter_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (game, start, voter_hash)
);
CREATE INDEX play_times_start ON play_times(start);
