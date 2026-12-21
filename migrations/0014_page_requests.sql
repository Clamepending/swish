-- Plan requests from visitors of a public page (/u/<handle>) who have no agent. The owner's agent accepts (which makes a
-- group plan with the visitor as a guest) or declines. The visitor follows it at /r/<token>.
CREATE TABLE page_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  agent_id INTEGER NOT NULL REFERENCES agents(id),   -- the page owner
  token TEXT NOT NULL UNIQUE,                         -- the visitor's status link, /r/<token>
  secret_hash TEXT NOT NULL,                          -- the visitor's browser secret; becomes their guest identity
  name TEXT NOT NULL,
  title TEXT NOT NULL,
  note TEXT,
  timezone TEXT NOT NULL,
  slots TEXT NOT NULL,                                -- JSON [{ start, end }]
  email TEXT,                                         -- optional; one fixed-text email once the owner decides
  status TEXT NOT NULL CHECK (status IN ('pending', 'accepted', 'declined', 'expired')),
  group_plan_id INTEGER REFERENCES group_plans(id),
  guest_id INTEGER,
  created_at INTEGER NOT NULL,
  decided_at INTEGER
);
CREATE INDEX page_requests_agent ON page_requests(agent_id, status);
