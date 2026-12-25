-- /whos-off/<token>: the days people in one group are off (src/whos-off.ts). Deleted by the hourly cleanup after 120 days without use,
-- or by whoever made it.
CREATE TABLE off_links (
  token TEXT PRIMARY KEY,
  title TEXT,
  owner_hash TEXT NOT NULL,     -- hash of the link and a random code kept in the maker's browser
  created_at INTEGER NOT NULL,
  last_used_at INTEGER NOT NULL
);
CREATE INDEX off_links_used ON off_links(last_used_at);
CREATE TABLE off_people (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token TEXT NOT NULL,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL,       -- lower case, so a name is there once
  country TEXT,                 -- for its public holidays, if they said
  person_hash TEXT NOT NULL,    -- as owner_hash: different on every link
  UNIQUE (token, name_key),
  UNIQUE (token, person_hash)
);
CREATE TABLE off_days (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token TEXT NOT NULL,
  person_id INTEGER NOT NULL,
  first TEXT NOT NULL,          -- '2027-05-29'
  last TEXT NOT NULL,
  changed_at INTEGER NOT NULL
);
CREATE INDEX off_days_token ON off_days(token);
-- Calendars that added a page: the random code in each one's own address. Counted once, when it first fetches.
CREATE TABLE off_feeds (
  token TEXT NOT NULL,
  feed TEXT NOT NULL,
  PRIMARY KEY (token, feed)
);
