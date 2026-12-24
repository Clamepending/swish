-- The Fediverse account (src/fediverse.ts). Posts don't carry a time zone, so the one someone gives is remembered.
CREATE TABLE fediverse_users (
  actor TEXT PRIMARY KEY, -- the address of their profile
  timezone TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
-- Each post we answered, once. Rows with a plan are deleted with it, the rest after a week.
CREATE TABLE fediverse_posts (
  id TEXT PRIMARY KEY,          -- our answer: /fediverse/notes/<id>
  mention TEXT NOT NULL UNIQUE, -- the address of the post we answered
  author TEXT NOT NULL,
  conversation TEXT,
  draft TEXT,                   -- what they asked for, while we wait for a time zone
  group_plan_id INTEGER,
  note TEXT,                    -- our public answer as sent (JSON); NULL when only the author got one
  created_at INTEGER NOT NULL
);
CREATE INDEX fediverse_posts_plan ON fediverse_posts(group_plan_id);
CREATE INDEX fediverse_posts_conversation ON fediverse_posts(conversation);
