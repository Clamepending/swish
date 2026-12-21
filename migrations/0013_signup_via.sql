-- Where an account was created from: 'try' for the in-browser playground (/try). NULL for agents and everything else.
ALTER TABLE agents ADD COLUMN signup_via TEXT;
