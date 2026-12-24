-- /club/<token>: a group that keeps meeting. Its calendar holds the next date, or a poll to pick it (src/club.ts). Deleted by the
-- hourly cleanup when no date has been settled for 120 days, or by whoever runs it.
CREATE TABLE clubs (
  token TEXT PRIMARY KEY,
  what TEXT NOT NULL,
  name TEXT NOT NULL,           -- first name of whoever made it, shown on the polls
  timezone TEXT NOT NULL,
  every TEXT NOT NULL,          -- '2weeks' or 'month'
  run_hash TEXT NOT NULL,       -- sha256 of the code in the private link
  created_at INTEGER NOT NULL,
  last_used_at INTEGER NOT NULL -- when a date was last settled, or that date if it's later
);
CREATE INDEX clubs_used ON clubs(last_used_at);
-- One row per meeting. Open while its poll runs, then it has a start, or none if nobody answered.
CREATE TABLE club_dates (
  token TEXT NOT NULL,
  n INTEGER NOT NULL,
  usual TEXT NOT NULL,          -- the usual day this one is for, on the wall: '2027-01-14T19:00'
  start INTEGER,
  plan_id INTEGER,              -- its poll (group_plans)
  open INTEGER NOT NULL,
  seq INTEGER NOT NULL DEFAULT 0, -- times it changed, for calendars
  changed_at INTEGER NOT NULL,
  PRIMARY KEY (token, n)
);
CREATE INDEX club_dates_plan ON club_dates(plan_id);
-- Calendars that added a club: the random code in each browser's own calendar address, and the last day it was fetched.
CREATE TABLE club_feeds (
  token TEXT NOT NULL,
  feed TEXT NOT NULL,
  last_day TEXT NOT NULL,
  PRIMARY KEY (token, feed)
);
-- What outlives the clubs: counts per day (UTC).
CREATE TABLE club_days (
  day TEXT PRIMARY KEY,
  home INTEGER NOT NULL DEFAULT 0,       -- browsers that opened /club
  link INTEGER NOT NULL DEFAULT 0,       -- browsers that opened a club
  shared INTEGER NOT NULL DEFAULT 0,     -- taps on a share button
  made INTEGER NOT NULL DEFAULT 0,
  subscribed INTEGER NOT NULL DEFAULT 0, -- calendars that fetched a club for the first time
  asked INTEGER NOT NULL DEFAULT 0,      -- polls opened
  answered INTEGER NOT NULL DEFAULT 0,   -- polls that closed with an answer
  settled INTEGER NOT NULL DEFAULT 0     -- polls that became a date
);
CREATE TABLE club_refs (
  day TEXT NOT NULL,
  ref TEXT NOT NULL,                     -- the ?ref= on the address of /club
  opened INTEGER NOT NULL DEFAULT 0,
  made INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, ref)
);
