-- OAuth hardening. Safe on a database with data: only adds nullable columns.

-- A refresh token is marked used instead of deleted, and stays usable for a short grace window (src/oauth.ts
-- REFRESH_GRACE) so a client's retry, or two refreshes racing, don't force the owner to sign in again.
ALTER TABLE oauth_tokens ADD COLUMN used_at INTEGER;

-- Rejected sign-in attempts per client app, by reason, as a JSON object such as {"redirect_uri_mismatch": 3}.
-- Reported in /api/admin/stats under oauth.by_client[].rejected, next to the consent funnel (migration 0016).
ALTER TABLE oauth_clients ADD COLUMN rejections TEXT;
ALTER TABLE oauth_clients ADD COLUMN last_rejected_at INTEGER;
