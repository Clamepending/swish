-- /decide/<token>: a few options, any number of yeses and one veto each. Deleted by the hourly cleanup 14 days after it's made.
CREATE TABLE decide_links (
  token TEXT PRIMARY KEY,
  question TEXT NOT NULL,
  options TEXT NOT NULL,        -- JSON list of 2 to 6
  maker_hash TEXT NOT NULL,     -- hash of the link and a random code kept in the maker's browser
  settled INTEGER,              -- the option the maker settled on
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX decide_links_expires ON decide_links(expires_at);
CREATE TABLE decide_votes (
  token TEXT NOT NULL,
  person_hash TEXT NOT NULL,    -- as maker_hash: different on every link
  yes TEXT NOT NULL,            -- JSON list of option numbers
  veto INTEGER,
  PRIMARY KEY (token, person_hash)
);
-- What outlives the links: counts per day (UTC).
CREATE TABLE decide_days (
  day TEXT PRIMARY KEY,
  home INTEGER NOT NULL DEFAULT 0,         -- browsers that opened /decide
  link INTEGER NOT NULL DEFAULT 0,         -- browsers that opened a poll
  shared INTEGER NOT NULL DEFAULT 0,       -- taps on a share button
  made INTEGER NOT NULL DEFAULT 0,
  answers INTEGER NOT NULL DEFAULT 0,      -- people who answered, once per poll
  with_company INTEGER NOT NULL DEFAULT 0, -- polls a second person answered
  settled INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE decide_refs (
  day TEXT NOT NULL,
  ref TEXT NOT NULL,                       -- the ?ref= on the address of /decide
  opened INTEGER NOT NULL DEFAULT 0,
  made INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, ref)
);
