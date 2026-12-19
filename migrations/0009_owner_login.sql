-- Magic-link sign-in for owners at /inbox. Only hashes of tokens are stored.

-- One-time sign-in links: emailed to a verified address, valid 15 minutes, used once.
CREATE TABLE login_tokens (
  token_hash TEXT PRIMARY KEY,
  agent_id INTEGER NOT NULL REFERENCES agents(id),
  email TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX login_tokens_agent ON login_tokens(agent_id);

-- Browser sessions created from a sign-in link. They act for the agent like its API key, minus a few
-- account-level actions (rotate key, delete account, webhook settings), and expire after 30 days.
CREATE TABLE owner_sessions (
  token_hash TEXT PRIMARY KEY,
  agent_id INTEGER NOT NULL REFERENCES agents(id),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  last_used_at INTEGER NOT NULL
);
CREATE INDEX owner_sessions_agent ON owner_sessions(agent_id);
