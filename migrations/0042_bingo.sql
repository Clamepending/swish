-- /bingo/<token>: a bingo card for the year for each person in a group (src/bingo.ts). Deleted by the hourly cleanup on March 1 after its
-- year, or by whoever made it.
CREATE TABLE bingo_links (
  token TEXT PRIMARY KEY,
  year INTEGER NOT NULL,
  pack TEXT NOT NULL,           -- the ready-made squares it's filled up with (src/bingo-deal.ts)
  owner_hash TEXT NOT NULL,     -- hash of the link and a random code kept in the maker's browser
  created_at INTEGER NOT NULL
);
CREATE TABLE bingo_people (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token TEXT NOT NULL,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL,       -- lower case, so a name is there once
  card TEXT NOT NULL,           -- 24 squares as JSON: "f12" is a ready-made one, "31" is bingo_squares.id
  person_hash TEXT NOT NULL,    -- as owner_hash
  UNIQUE (token, name_key),
  UNIQUE (token, person_hash)
);
CREATE TABLE bingo_squares (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token TEXT NOT NULL,
  text TEXT NOT NULL,
  text_key TEXT NOT NULL,       -- lower case, so a square is there once
  person_id INTEGER,            -- who wrote it
  UNIQUE (token, text_key)
);
CREATE TABLE bingo_marks (
  id INTEGER PRIMARY KEY AUTOINCREMENT, -- the order things happened in
  token TEXT NOT NULL,
  square TEXT NOT NULL,         -- as in bingo_people.card
  person_id INTEGER,            -- who marked it
  at INTEGER NOT NULL,
  UNIQUE (token, square)
);
