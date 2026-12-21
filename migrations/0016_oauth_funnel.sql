-- Sign-in funnel per MCP client app (Claude, ChatGPT, Cursor, directory checkers...): how often its consent page was
-- shown, and what people chose. Counters only, no per-person rows. Reported in /api/admin/stats under oauth.by_client.
ALTER TABLE oauth_clients ADD COLUMN consent_views INTEGER NOT NULL DEFAULT 0;
ALTER TABLE oauth_clients ADD COLUMN approved_new INTEGER NOT NULL DEFAULT 0;      -- created a Swish account on the consent page
ALTER TABLE oauth_clients ADD COLUMN approved_existing INTEGER NOT NULL DEFAULT 0; -- connected an existing account
ALTER TABLE oauth_clients ADD COLUMN denied INTEGER NOT NULL DEFAULT 0;
ALTER TABLE oauth_clients ADD COLUMN last_consent_view_at INTEGER;
