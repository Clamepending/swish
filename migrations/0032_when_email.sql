-- Emails sent to when@ that we answered (src/when-email.ts), so one delivered twice is answered once, and everyone replying to
-- all in a thread doesn't get another poll. Hashes only: no address and no words from the email. Rows with a plan are deleted
-- with it, the rest after a week.
CREATE TABLE when_emails (
  id TEXT PRIMARY KEY,      -- sender and Message-ID
  message TEXT NOT NULL,    -- Message-ID, which later emails in the thread refer to
  line TEXT,                -- the "when:" line; NULL if we only explained how it works
  group_plan_id INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX when_emails_message ON when_emails(message);
CREATE INDEX when_emails_plan ON when_emails(group_plan_id);
