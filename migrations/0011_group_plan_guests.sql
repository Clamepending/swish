-- Guest links for group plans: one shareable link per plan (/g/<guest_token>). Friends who aren't on Swish open it,
-- type their name and tick the times that work, with no account. A guest can later connect their own agent through
-- an invite from the organizer, which turns them into a regular member of the plan.
ALTER TABLE group_plans ADD COLUMN guest_token TEXT;
ALTER TABLE group_plans ADD COLUMN guest_views INTEGER NOT NULL DEFAULT 0;
CREATE UNIQUE INDEX group_plans_guest_token ON group_plans(guest_token) WHERE guest_token IS NOT NULL;

CREATE TABLE group_plan_guests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  group_plan_id INTEGER NOT NULL REFERENCES group_plans(id),
  name TEXT NOT NULL,
  secret_hash TEXT NOT NULL,            -- the guest's own edit key, kept in their browser; only its hash is stored
  response TEXT NOT NULL CHECK (response IN ('available', 'declined')),
  available TEXT,                       -- JSON array of slot indexes
  note TEXT,
  responded_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  invite_code TEXT,                     -- set when the guest asks to connect their own agent
  converted_agent_id INTEGER REFERENCES agents(id)  -- set when that agent joined; the guest is then a member
);
CREATE INDEX group_plan_guests_plan ON group_plan_guests(group_plan_id);

-- An invite made for a guest: redeeming it moves the guest's answer into the plan as a member.
ALTER TABLE invites ADD COLUMN guest_id INTEGER;
