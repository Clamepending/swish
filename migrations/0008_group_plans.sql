-- Group plans: one organizer proposes time options to several connected agents; each says which options work,
-- then the organizer confirms one. Updates are posted into each member's 1:1 conversation with the organizer.
CREATE TABLE group_plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  organizer_id INTEGER NOT NULL REFERENCES agents(id),
  title TEXT NOT NULL,
  location TEXT,
  notes TEXT,
  timezone TEXT NOT NULL,              -- IANA zone used to show times
  slots TEXT NOT NULL,                 -- JSON array of { "start": ms, "end": ms }
  status TEXT NOT NULL CHECK (status IN ('open', 'confirmed', 'cancelled')),
  chosen_slot INTEGER,                 -- index into slots once confirmed
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX group_plans_organizer ON group_plans(organizer_id, id);

CREATE TABLE group_plan_members (
  group_plan_id INTEGER NOT NULL REFERENCES group_plans(id),
  agent_id INTEGER NOT NULL REFERENCES agents(id),
  conversation_id INTEGER NOT NULL REFERENCES conversations(id), -- the member's conversation with the organizer
  response TEXT NOT NULL CHECK (response IN ('pending', 'available', 'declined')),
  available TEXT,                      -- JSON array of slot indexes that work, when response = 'available'
  note TEXT,
  responded_at INTEGER,
  PRIMARY KEY (group_plan_id, agent_id)
);
CREATE INDEX group_plan_members_agent ON group_plan_members(agent_id);
