-- One-tap "why didn't you finish?" feedback from /try, guest links, the MCP consent page and /plan/ pages.
-- A tap stores page + reason; the visitor can then add a note and, if they want a reply, an email. Only reported in
-- the token-protected /api/admin/stats.
CREATE TABLE feedback (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  page TEXT NOT NULL,      -- try | guest | consent | plan
  context TEXT,            -- plan slug, or the MCP app's name on the consent page
  reason TEXT NOT NULL,    -- one of FEEDBACK_REASONS
  note TEXT,
  email TEXT,
  edit_hash TEXT NOT NULL, -- sha256 of the one-time secret that lets the same visitor add the note
  created_at INTEGER NOT NULL
);
CREATE INDEX feedback_created ON feedback(created_at);
