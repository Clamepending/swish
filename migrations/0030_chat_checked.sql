-- Group links whose answers were read again from the assistant's chat (by the assistant or its card), at least a minute after the link was made.
ALTER TABLE group_plans ADD COLUMN chat_checked INTEGER NOT NULL DEFAULT 0;
ALTER TABLE expired_link_totals ADD COLUMN chat_checked INTEGER NOT NULL DEFAULT 0;
