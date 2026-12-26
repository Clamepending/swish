-- /bingo/c/<id>: a bingo card somebody shared for anyone to see and copy (bingoCardPage in src/bingo.ts). Deleted by the hourly cleanup on
-- March 1 after its year, or by whoever shared it.
CREATE TABLE bingo_cards (
  id TEXT PRIMARY KEY,
  year INTEGER NOT NULL,
  name TEXT,                    -- whose it is, if they said
  pack TEXT NOT NULL,
  card TEXT NOT NULL,           -- 24 squares as JSON: "f12" is a ready-made one, { "text": "..." } one they wrote, null an empty one
  done TEXT NOT NULL,           -- the places of those that have happened, as JSON: [2, 3]
  colour TEXT NOT NULL,
  owner_hash TEXT NOT NULL,     -- hash of the id and a random code kept in their browser
  created_at INTEGER NOT NULL
);
CREATE INDEX bingo_cards_year ON bingo_cards(year);
