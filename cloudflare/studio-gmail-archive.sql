-- Apply once to the existing Studio Gmail D1 database before rolling out optional archive.
ALTER TABLE studio_gmail_accounts ADD COLUMN access_mode TEXT NOT NULL DEFAULT 'metadata' CHECK(access_mode IN ('metadata','archive'));
ALTER TABLE studio_gmail_oauth ADD COLUMN grant_mode TEXT NOT NULL DEFAULT 'metadata' CHECK(grant_mode IN ('metadata','archive'));
