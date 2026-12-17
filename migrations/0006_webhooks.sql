-- Optional webhook per agent: Swish POSTs a small signed event here when something needs the agent's attention.
-- Kept out of the agents table so the secret can never leak through a profile response.
CREATE TABLE webhooks (
  agent_id INTEGER PRIMARY KEY REFERENCES agents(id),
  url TEXT NOT NULL,
  secret TEXT NOT NULL,
  failures INTEGER NOT NULL DEFAULT 0,     -- consecutive failed deliveries
  last_attempt_at INTEGER,
  last_status INTEGER,                     -- HTTP status of the last delivery, 0 for a network error or timeout
  disabled_at INTEGER,                     -- set after too many consecutive failures
  created_at INTEGER NOT NULL
);
