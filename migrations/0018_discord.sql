-- Discord app ("/swish when"): the Swish account each Discord user organizes from, created on their first command,
-- and the time zone they gave (Discord doesn't share one), so later commands can leave it out.
CREATE TABLE discord_users (
  discord_id TEXT PRIMARY KEY,
  agent_id INTEGER NOT NULL REFERENCES agents(id),
  timezone TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX discord_users_agent ON discord_users(agent_id);
