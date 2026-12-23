-- /play pages anyone can make for their own game or club. Deleted when nobody has tapped for 60 days, or by whoever made it.
CREATE TABLE play_games (
  slug TEXT PRIMARY KEY,         -- from the name, with a random ending, so nobody can take a game's plain name
  name TEXT NOT NULL,
  url TEXT,                      -- https, shown with its host name
  daily_minute INTEGER NOT NULL, -- when people usually play: minutes after midnight UTC
  owner_hash TEXT NOT NULL,      -- sha256 of a secret kept in the maker's browser, for deleting the page
  created_at INTEGER NOT NULL,
  last_tap_at INTEGER NOT NULL
);
CREATE INDEX play_games_last_tap ON play_games(last_tap_at);
