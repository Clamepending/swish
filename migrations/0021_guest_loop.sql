-- When an account was first used by an agent: its API key sent from anywhere but Swish's own pages (which a browser
-- marks with Sec-Fetch-Site: same-origin), or an OAuth access token. NULL for an account only ever used in the browser
-- (/try or a make-a-link widget), whose group links then say "<name> is picking a time" instead of naming an AI agent.
ALTER TABLE agents ADD COLUMN agent_used_at INTEGER;

-- An address the organizer left on the link-ready panel to hear when friends answer a group link. Not verified, never
-- shown to other agents and never searchable (agents.email is the profile address). notify_token is the secret in the
-- emails' "stop these emails" link.
ALTER TABLE agents ADD COLUMN notify_email TEXT;
ALTER TABLE agents ADD COLUMN notify_token TEXT;
CREATE UNIQUE INDEX agents_notify_token ON agents(notify_token) WHERE notify_token IS NOT NULL;
-- When the address's owner clicked "Yes, email me" in the confirmation email. Answer emails go only to confirmed
-- addresses, so nobody can point them (and the page they link to) at someone else's inbox.
ALTER TABLE agents ADD COLUMN notify_confirmed_at INTEGER;
-- When the organizer was last emailed about answers to this plan (at most one email per plan per hour).
ALTER TABLE group_plans ADD COLUMN notified_at INTEGER;
