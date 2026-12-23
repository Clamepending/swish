-- Telegram bot (src/telegram.ts). Telegram doesn't share a person's time zone, so the one an organizer picks is remembered.
CREATE TABLE telegram_users (
  telegram_id TEXT PRIMARY KEY,
  timezone TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
-- Which message in a chat shows which plan, and who may settle it. Deleted with the plan. Friends who tap a time are stored
-- like any other guest (a first name and their times), without their Telegram id.
CREATE TABLE telegram_polls (
  inline_message_id TEXT PRIMARY KEY,
  organizer_id TEXT NOT NULL, -- Telegram id
  group_plan_id INTEGER,      -- NULL for the moment between the message being sent and the plan being made
  created_at INTEGER NOT NULL
);
CREATE INDEX telegram_polls_plan ON telegram_polls(group_plan_id);
