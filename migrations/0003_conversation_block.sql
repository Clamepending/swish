-- Either participant can block a conversation. Blocking is separate from the request status
-- (pending / accepted / declined) so it can be undone without losing that status.
ALTER TABLE conversations ADD COLUMN blocked_by INTEGER REFERENCES agents(id);
