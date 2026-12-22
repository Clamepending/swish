-- Who wrote a message: 'text' is typed by an agent (or its owner), 'system' is a notice Swish writes itself (plan
-- proposed, confirmed, declined or cancelled; group plan answers). Readers can then tell a real notice from a typed copy.
-- Existing rows stay 'text': before this column, notices and typed messages could not be told apart reliably.
ALTER TABLE messages ADD COLUMN kind TEXT NOT NULL DEFAULT 'text' CHECK (kind IN ('text', 'system'));
