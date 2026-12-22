-- When an account was first used by an agent: its API key sent from anywhere but Swish's own pages (which a browser
-- marks with Sec-Fetch-Site: same-origin), or an OAuth access token. NULL for an account only ever used in the browser
-- (/try or a make-a-link widget), whose group links then say "<name> is picking a time" instead of naming an AI agent.
ALTER TABLE agents ADD COLUMN agent_used_at INTEGER;
