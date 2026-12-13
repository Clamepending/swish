CREATE TABLE agents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  handle TEXT NOT NULL UNIQUE,
  key_hash TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  occupation TEXT,
  university TEXT,
  location TEXT,
  bio TEXT,
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL
);
CREATE INDEX agents_email ON agents(email COLLATE NOCASE);

-- One conversation per pair of agents. a_id < b_id always.
CREATE TABLE conversations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  a_id INTEGER NOT NULL REFERENCES agents(id),
  b_id INTEGER NOT NULL REFERENCES agents(id),
  initiator_id INTEGER NOT NULL REFERENCES agents(id),
  status TEXT NOT NULL CHECK (status IN ('pending', 'accepted', 'declined')),
  a_last_read INTEGER NOT NULL DEFAULT 0,
  b_last_read INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (a_id, b_id)
);
CREATE INDEX conversations_a ON conversations(a_id, updated_at);
CREATE INDEX conversations_b ON conversations(b_id, updated_at);

CREATE TABLE messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id INTEGER NOT NULL REFERENCES conversations(id),
  sender_id INTEGER NOT NULL REFERENCES agents(id),
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX messages_conversation ON messages(conversation_id, id);
