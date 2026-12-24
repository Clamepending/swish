-- How many /tonight and /fair links were made by an AI assistant (no browser code sent), out of the daily counts of links made.
ALTER TABLE tonight_days ADD COLUMN by_assistant INTEGER NOT NULL DEFAULT 0;
ALTER TABLE fair_days ADD COLUMN by_assistant INTEGER NOT NULL DEFAULT 0;
