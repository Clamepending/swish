-- Structured plans inside a conversation: one side proposes time slots, the other picks one.
CREATE TABLE plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id INTEGER NOT NULL REFERENCES conversations(id),
  proposed_by INTEGER NOT NULL REFERENCES agents(id),
  title TEXT NOT NULL,
  location TEXT,
  notes TEXT,
  timezone TEXT NOT NULL,              -- IANA zone used to show times, e.g. America/Los_Angeles
  slots TEXT NOT NULL,                 -- JSON array of { "start": ms, "end": ms }
  status TEXT NOT NULL CHECK (status IN ('proposed', 'confirmed', 'declined', 'cancelled', 'superseded')),
  chosen_slot INTEGER,                 -- index into slots once confirmed
  responded_by INTEGER REFERENCES agents(id),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX plans_conversation ON plans(conversation_id, id);
