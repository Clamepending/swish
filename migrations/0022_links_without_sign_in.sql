-- Group links made by an AI assistant with no account (POST /api/group-links, MCP make_group_link).

-- The organizer of such a link is a placeholder row: a name and nothing else, with no usable key. shadow = 1 keeps it out
-- of search, profiles and account counts. Keeping the link in an inbox ("claim") turns it into a normal account (0).
ALTER TABLE agents ADD COLUMN shadow INTEGER NOT NULL DEFAULT 0;

-- sha256 of the secret in the organizer's private link (/g/<token>#organizer=<secret>).
ALTER TABLE group_plans ADD COLUMN organizer_secret_hash TEXT;
-- When a link made without an account is deleted: 14 days if nobody answers, 30 days after the last time if someone
-- does. NULL for plans that belong to an account.
ALTER TABLE group_plans ADD COLUMN expires_at INTEGER;
-- Names the organizer expects to answer (JSON array), shown only to the organizer as "waiting for".
ALTER TABLE group_plans ADD COLUMN friends TEXT;
-- Which assistant made it: the product name from its User-Agent, e.g. "Claude-User". For counts only.
ALTER TABLE group_plans ADD COLUMN client TEXT;
CREATE INDEX group_plans_expires ON group_plans(expires_at) WHERE expires_at IS NOT NULL;

-- What deleted links had reached, so the funnel in /api/admin/stats doesn't shrink as they expire. Counts only.
CREATE TABLE expired_link_totals (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  created INTEGER NOT NULL DEFAULT 0,
  opened INTEGER NOT NULL DEFAULT 0,
  answered INTEGER NOT NULL DEFAULT 0,
  confirmed INTEGER NOT NULL DEFAULT 0
);
INSERT INTO expired_link_totals (id) VALUES (1);
