-- Calendars that added a /days-off calendar: the random code in each one's own address, and the first and last day it was fetched. Not
-- which countries. Forgotten by the hourly cleanup after 60 days without a fetch; the counts are in tool_counts.
CREATE TABLE daysoff_feeds (
  feed TEXT PRIMARY KEY,
  first_day TEXT NOT NULL,
  last_day TEXT NOT NULL
);
CREATE INDEX daysoff_feeds_first ON daysoff_feeds(first_day);
CREATE INDEX daysoff_feeds_last ON daysoff_feeds(last_day);
