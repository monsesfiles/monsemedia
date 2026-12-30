-- Apply to the private, verified CLIENT_RECORDS_DB. Never put production rows in Git.
-- Legacy galleries are not promoted into this table by applying the schema.
CREATE TABLE IF NOT EXISTS mm_b2_galleries (
 id TEXT PRIMARY KEY,
 sequence INTEGER NOT NULL UNIQUE CHECK(sequence >= 2),
 account_id TEXT NOT NULL REFERENCES mm_accounts(id),
 project_id TEXT NOT NULL,
 title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 160),
 session_date TEXT,
 state TEXT NOT NULL DEFAULT 'draft' CHECK(state IN ('draft','checking','published','revoked')),
 guest_hash TEXT UNIQUE,
 expires_at INTEGER,
 CHECK((state='published') = (guest_hash IS NOT NULL AND expires_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS mm_b2_gallery_account ON mm_b2_galleries(account_id, state);
CREATE TABLE IF NOT EXISTS mm_b2_files (
 id TEXT PRIMARY KEY,
 gallery_id TEXT NOT NULL REFERENCES mm_b2_galleries(id),
 filename TEXT NOT NULL CHECK(length(filename) BETWEEN 1 AND 160),
 mime TEXT NOT NULL,
 bytes INTEGER NOT NULL CHECK(bytes BETWEEN 1 AND 8000000000),
 parts INTEGER NOT NULL CHECK(parts BETWEEN 1 AND 1024),
 favorite INTEGER NOT NULL DEFAULT 0 CHECK(favorite IN (0,1)),
 UNIQUE(gallery_id, filename)
);
CREATE INDEX IF NOT EXISTS mm_b2_file_gallery ON mm_b2_files(gallery_id);
