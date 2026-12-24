-- /fair/<token>: the least painful time for a group across time zones, and whose turn it is to have it worst. Everyone with
-- the link sees the names and each person's local time, never the time zone's name. Deleted after 90 days without use
-- (scheduled() in src/index.ts).
CREATE TABLE fair_links (
  token TEXT PRIMARY KEY,
  owner_hash TEXT NOT NULL,          -- hash of the link and a random code kept in the maker's browser
  created_at INTEGER NOT NULL,
  last_used_at INTEGER NOT NULL,
  second INTEGER NOT NULL DEFAULT 0, -- a second browser has joined, so it's counted once below
  three INTEGER NOT NULL DEFAULT 0   -- it has had three people or more
);
CREATE INDEX fair_links_last_used ON fair_links(last_used_at);
CREATE TABLE fair_people (
  id INTEGER PRIMARY KEY,
  token TEXT NOT NULL,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL,            -- lower case, so there is one "Jo" per link
  timezone TEXT NOT NULL,
  person_hash TEXT,                  -- NULL until the person opens the link and takes over an entry a friend made
  added_by TEXT NOT NULL,
  turns INTEGER NOT NULL DEFAULT 0,  -- how often they've had it worst
  created_at INTEGER NOT NULL,
  UNIQUE (token, name_key),
  UNIQUE (token, person_hash)
);
-- What outlives the links: counts per day (UTC, the day the link was made).
CREATE TABLE fair_days (
  day TEXT PRIMARY KEY,
  made INTEGER NOT NULL DEFAULT 0,
  second INTEGER NOT NULL DEFAULT 0,
  three INTEGER NOT NULL DEFAULT 0
);
