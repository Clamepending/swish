-- /tonight/<token>: "Anyone up for something tonight?". Names are shown only to people who are in. Closed at 5 AM where it
-- was made, and deleted by the hourly cleanup (scheduled() in src/index.ts).
CREATE TABLE tonight_links (
  token TEXT PRIMARY KEY,
  asker TEXT NOT NULL,             -- first name of whoever asked, shown to everyone with the link
  what TEXT,                       -- "drinks"; NULL means "something"
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  called_off INTEGER NOT NULL DEFAULT 0,
  matched INTEGER NOT NULL DEFAULT 0 -- a second person has been in, so it's counted once below
);
CREATE INDEX tonight_links_expires ON tonight_links(expires_at);
CREATE TABLE tonight_people (
  token TEXT NOT NULL,
  person_hash TEXT NOT NULL,       -- hash of the link and a random code kept in the browser: different on every link
  name TEXT NOT NULL,
  asker INTEGER NOT NULL DEFAULT 0,
  joined_at INTEGER NOT NULL,
  PRIMARY KEY (token, person_hash)
);
-- What outlives the links: two counts per day (UTC, the day the link was made).
CREATE TABLE tonight_days (
  day TEXT PRIMARY KEY,
  made INTEGER NOT NULL DEFAULT 0,
  matched INTEGER NOT NULL DEFAULT 0
);
