-- Counts per day (UTC) for tools whose work happens in the browser: which step was reached, and the ?ref= on the address that brought
-- people. Nothing about who. The tools and steps are fixed in code (POST /api/count in src/index.ts).
CREATE TABLE tool_counts (
  day TEXT NOT NULL,
  tool TEXT NOT NULL,
  step TEXT NOT NULL,
  ref TEXT NOT NULL DEFAULT '',
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, tool, step, ref)
);
