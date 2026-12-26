-- /which-days/<token>: the days each person in a group can make (src/which-days.ts). Deleted by the hourly cleanup 30 days after the last
-- day on the calendar, or by whoever made it.
CREATE TABLE dates_links (
  token TEXT PRIMARY KEY,
  title TEXT,
  first TEXT NOT NULL,          -- 2027-02-01
  last TEXT NOT NULL,
  length INTEGER NOT NULL,      -- days in a row
  weekend INTEGER NOT NULL,     -- 1: only Saturday and Sunday together
  picked TEXT,                  -- the first day, once it's settled
  owner_hash TEXT NOT NULL,     -- hash of the link and a random code kept in the maker's browser
  created_at INTEGER NOT NULL
);
CREATE INDEX dates_links_last ON dates_links(last);
CREATE TABLE dates_people (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token TEXT NOT NULL,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL,       -- lower case, so a name is there once
  days TEXT NOT NULL,           -- one character for each day from first to last: 1 can, 0 can't
  person_hash TEXT NOT NULL,    -- as owner_hash
  UNIQUE (token, name_key),
  UNIQUE (token, person_hash)
);
