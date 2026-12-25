-- /sealed/<token>: answers a group can't read until a day they chose (src/sealed.ts). We can't read them at all: they're encrypted in the
-- browser with a key that is only in the link, after the #. Deleted by the hourly cleanup 60 days after they open, or by whoever made it.
CREATE TABLE sealed_links (
  token TEXT PRIMARY KEY,
  question TEXT NOT NULL,
  opens_on TEXT NOT NULL,       -- '2027-12-31', the day as whoever made it picked it
  opens_at INTEGER NOT NULL,    -- when that day starts where they are
  owner_hash TEXT NOT NULL,     -- hash of the link and a random code kept in the maker's browser
  check_hash TEXT NOT NULL,     -- shows that someone has the key, without us having it
  created_at INTEGER NOT NULL
);
CREATE INDEX sealed_links_opens ON sealed_links(opens_at);
CREATE TABLE sealed_notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token TEXT NOT NULL,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL,       -- lower case, so a name is there once
  person_hash TEXT NOT NULL,    -- as owner_hash: different on every link
  box TEXT NOT NULL,            -- the encrypted answer
  UNIQUE (token, name_key),
  UNIQUE (token, person_hash)
);
