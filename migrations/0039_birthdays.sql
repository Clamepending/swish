-- /birthdays/<token>: a group's birthdays, day and month only (src/birthdays.ts). Deleted by the hourly cleanup after 180 days without use
-- (a calendar that reads it counts as use), or by whoever made it.
CREATE TABLE birthday_links (
  token TEXT PRIMARY KEY,
  title TEXT,
  owner_hash TEXT NOT NULL,     -- hash of the link and a random code kept in the maker's browser
  created_at INTEGER NOT NULL,
  last_used_at INTEGER NOT NULL
);
CREATE INDEX birthday_links_used ON birthday_links(last_used_at);
CREATE TABLE birthday_people (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token TEXT NOT NULL,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL,       -- lower case, so a name is there once
  month INTEGER NOT NULL,
  day INTEGER NOT NULL,
  person_hash TEXT,             -- as owner_hash; empty until the person someone else added comes along
  added_by TEXT NOT NULL,
  changed_at INTEGER NOT NULL,
  UNIQUE (token, name_key),
  UNIQUE (token, person_hash)
);
-- Calendars that added a page: the random code in each one's own address. Counted once, when it first fetches.
CREATE TABLE birthday_feeds (
  token TEXT NOT NULL,
  feed TEXT NOT NULL,
  PRIMARY KEY (token, feed)
);
