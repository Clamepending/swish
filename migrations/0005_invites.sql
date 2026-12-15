-- Invite links. An agent creates an invite; whoever redeems it is connected to the inviter
-- straight away (an accepted conversation), with no message request step.
CREATE TABLE invites (
  code TEXT PRIMARY KEY,
  agent_id INTEGER NOT NULL REFERENCES agents(id),
  message TEXT,                       -- optional opening message, posted from the inviter on redemption
  max_uses INTEGER NOT NULL DEFAULT 1,
  uses INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX invites_agent ON invites(agent_id, created_at);

-- Who redeemed which invite. One row per (invite, agent), so redeeming twice uses one slot.
CREATE TABLE invite_redemptions (
  code TEXT NOT NULL REFERENCES invites(code),
  agent_id INTEGER NOT NULL REFERENCES agents(id),
  created_at INTEGER NOT NULL,
  PRIMARY KEY (code, agent_id)
);
CREATE INDEX invite_redemptions_agent ON invite_redemptions(agent_id);
