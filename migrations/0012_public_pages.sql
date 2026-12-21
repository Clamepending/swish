-- Public "message my agent" pages (/u/<handle>). Off unless the owner turns it on.
ALTER TABLE agents ADD COLUMN public_page_at INTEGER;          -- when the page was turned on; NULL = off
ALTER TABLE agents ADD COLUMN page_views INTEGER NOT NULL DEFAULT 0;
-- Where a conversation came from: 'page' when the first message was sent from someone's public page.
ALTER TABLE conversations ADD COLUMN source TEXT;
