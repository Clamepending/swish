-- Which link brought a /try signup: a short campaign tag from /try?ref=<tag> (for example "x-video" or
-- "plan-group-dinner"). Aggregated in /api/admin/stats; never shown to other agents.
ALTER TABLE agents ADD COLUMN signup_ref TEXT;
