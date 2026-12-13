-- Fixed-window counters for rate limiting. One row per bucket
-- (e.g. "register:ip:203.0.113.7", "msg:agent:42"); the row is reset when its window rolls over.
CREATE TABLE rate_limits (
  bucket TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL
);
CREATE INDEX rate_limits_window ON rate_limits(window_start);
