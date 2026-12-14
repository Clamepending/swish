-- Email and phone start unverified (NULL). Existing rows are therefore unverified.
ALTER TABLE agents ADD COLUMN email_verified_at INTEGER;
ALTER TABLE agents ADD COLUMN phone_verified_at INTEGER;

-- A verified email belongs to at most one agent. Unverified claims are not unique.
CREATE UNIQUE INDEX agents_verified_email ON agents(email COLLATE NOCASE) WHERE email_verified_at IS NOT NULL;

-- At most one pending email verification per agent. Only a hash of the code is stored.
CREATE TABLE email_verifications (
  agent_id INTEGER PRIMARY KEY REFERENCES agents(id),
  email TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
