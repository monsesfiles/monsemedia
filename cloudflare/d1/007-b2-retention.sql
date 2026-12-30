-- Apply to the same private CLIENT_RECORDS_DB after 006-b2-delivery.sql.
-- Only a new native gallery publication creates a retention job. Deliberately
-- do not backfill legacy or owner-revoked rows lacking publication evidence.
CREATE TABLE IF NOT EXISTS mm_b2_retention (
 gallery_id TEXT PRIMARY KEY REFERENCES mm_b2_galleries(id) ON DELETE RESTRICT,
 published_at INTEGER NOT NULL CHECK(published_at > 0),
 due_at INTEGER NOT NULL CHECK(due_at - published_at = 259200000),
 next_attempt_at INTEGER NOT NULL CHECK(next_attempt_at >= due_at),
 after_file_id TEXT NOT NULL DEFAULT '',
 next_part INTEGER NOT NULL DEFAULT 1 CHECK(next_part BETWEEN 1 AND 1024),
 attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts >= 0),
 lease_until INTEGER,
 lease_token TEXT,
 completed_at INTEGER CHECK(completed_at IS NULL OR completed_at >= due_at),
 last_error TEXT CHECK(last_error IN ('media-verify','provider-retry')),
 CHECK((lease_until IS NULL) = (lease_token IS NULL))
);
CREATE INDEX IF NOT EXISTS mm_b2_retention_due ON mm_b2_retention(next_attempt_at, due_at) WHERE completed_at IS NULL;

CREATE TABLE IF NOT EXISTS mm_b2_retention_worker_status (
 id INTEGER PRIMARY KEY CHECK(id=1),
 checked_at INTEGER NOT NULL CHECK(checked_at > 0)
);

-- Same D1 transaction as publication. No window can open without queuing the
-- exact original due date. Revocation and guest-link refresh cannot edit it.
CREATE TRIGGER IF NOT EXISTS mm_b2_queue_retention_on_publish
AFTER UPDATE OF state ON mm_b2_galleries
WHEN OLD.state='checking' AND NEW.state='published'
BEGIN
 INSERT INTO mm_b2_retention(gallery_id,published_at,due_at,next_attempt_at)
 VALUES(NEW.id,NEW.expires_at-259200000,NEW.expires_at,NEW.expires_at);
END;

CREATE TRIGGER IF NOT EXISTS mm_b2_keep_retention_deadline
BEFORE UPDATE OF gallery_id,published_at,due_at ON mm_b2_retention
BEGIN
 SELECT RAISE(ABORT,'NATIVE_RETENTION_DEADLINE_IMMUTABLE');
END;

-- Cleanup reads only the native immutable registry. Keep identifiers and the
-- number of original parts intact after a gallery leaves its draft state.
CREATE TRIGGER IF NOT EXISTS mm_b2_no_late_file_insert
BEFORE INSERT ON mm_b2_files
WHEN COALESCE((SELECT state FROM mm_b2_galleries WHERE id=NEW.gallery_id),'')<>'draft'
BEGIN
 SELECT RAISE(ABORT,'NATIVE_GALLERY_FILE_REGISTRY_IMMUTABLE');
END;
CREATE TRIGGER IF NOT EXISTS mm_b2_keep_published_file_id
BEFORE UPDATE OF id,gallery_id,parts,bytes ON mm_b2_files
WHEN COALESCE((SELECT state FROM mm_b2_galleries WHERE id=OLD.gallery_id),'')<>'draft'
 OR COALESCE((SELECT state FROM mm_b2_galleries WHERE id=NEW.gallery_id),'')<>'draft'
BEGIN
 SELECT RAISE(ABORT,'NATIVE_GALLERY_FILE_REGISTRY_IMMUTABLE');
END;
CREATE TRIGGER IF NOT EXISTS mm_b2_keep_published_file_record
BEFORE DELETE ON mm_b2_files
WHEN COALESCE((SELECT state FROM mm_b2_galleries WHERE id=OLD.gallery_id),'')<>'draft'
BEGIN
 SELECT RAISE(ABORT,'NATIVE_GALLERY_FILE_REGISTRY_IMMUTABLE');
END;
