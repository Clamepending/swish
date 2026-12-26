-- /snack-schedule/<token>: who brings snacks to which game (src/snacks.ts). Deleted by the hourly cleanup 60 days after the last game, or by
-- whoever made it.
CREATE TABLE snack_links (
  token TEXT PRIMARY KEY,
  title TEXT,
  note TEXT,                    -- for everyone, such as "No nuts"
  owner_hash TEXT NOT NULL,     -- hash of the link and a random code kept in the maker's browser
  created_at INTEGER NOT NULL
);
CREATE TABLE snack_slots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token TEXT NOT NULL,
  day TEXT NOT NULL,            -- 2027-01-09
  name TEXT,                    -- empty while nobody has it
  bringing TEXT,
  changed_at INTEGER NOT NULL
);
CREATE INDEX snack_slots_token ON snack_slots(token, day);
-- Browsers that changed something and calendars that added it, each once, to count them. Hashes and random codes.
CREATE TABLE snack_seen (
  token TEXT NOT NULL,
  who TEXT NOT NULL,
  PRIMARY KEY (token, who)
);
