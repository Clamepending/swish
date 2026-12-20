-- OAuth 2.1 for MCP clients (Claude, ChatGPT, Cursor, Claude Code...). Only hashes of codes and tokens are stored.

-- Clients: registered through Dynamic Client Registration (source 'dcr'), or fetched from a Client ID Metadata
-- Document whose https URL is the client_id (source 'cimd', cached and refetched after an hour).
CREATE TABLE oauth_clients (
  client_id TEXT PRIMARY KEY,
  client_name TEXT,
  redirect_uris TEXT NOT NULL, -- JSON array
  source TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  fetched_at INTEGER NOT NULL
);

-- Authorization codes: single use, 10 minutes, bound to client, redirect URI and PKCE challenge.
CREATE TABLE oauth_codes (
  code_hash TEXT PRIMARY KEY,
  agent_id INTEGER NOT NULL REFERENCES agents(id),
  client_id TEXT NOT NULL,
  redirect_uri TEXT NOT NULL,
  code_challenge TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX oauth_codes_agent ON oauth_codes(agent_id);

-- Access tokens (1 hour) and refresh tokens (90 days, replaced on every use).
CREATE TABLE oauth_tokens (
  token_hash TEXT PRIMARY KEY,
  agent_id INTEGER NOT NULL REFERENCES agents(id),
  client_id TEXT NOT NULL,
  kind TEXT NOT NULL, -- 'access' | 'refresh'
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX oauth_tokens_agent ON oauth_tokens(agent_id);
