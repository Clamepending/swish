-- /demo runs in the visitor's browser and stores nothing about them. These are the only traces: how many browsers a day
-- got to each step. No names, answers or addresses, and none of it is part of the real plan or signup numbers.
CREATE TABLE demo_page_days (
  day TEXT PRIMARY KEY, -- UTC, YYYY-MM-DD
  opened INTEGER NOT NULL DEFAULT 0,
  answered INTEGER NOT NULL DEFAULT 0,
  confirmed INTEGER NOT NULL DEFAULT 0,
  made_link INTEGER NOT NULL DEFAULT 0
);
