-- Dedicated D1 database, never the application/identity or D1 shadow database.
-- All B2 writes must go through the application; no direct/manual bucket writes.
CREATE TABLE IF NOT EXISTS monse_b2_scope (
 id INTEGER PRIMARY KEY CHECK(id=1),
 bucket_id TEXT NOT NULL,
 bucket_name TEXT NOT NULL,
 reserved_bytes INTEGER NOT NULL DEFAULT 0 CHECK(reserved_bytes BETWEEN 0 AND 8000000000)
);
CREATE TABLE IF NOT EXISTS monse_b2_objects (
 object_key TEXT PRIMARY KEY,
 bytes INTEGER NOT NULL CHECK(bytes BETWEEN 1 AND 8388608),
 sha1 TEXT NOT NULL CHECK(length(sha1)=40),
 sha256 TEXT NOT NULL CHECK(length(sha256)=64),
 state TEXT NOT NULL CHECK(state IN ('reserved','stored','deleting')),
 version_id TEXT,
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL
);
CREATE TRIGGER IF NOT EXISTS monse_b2_reserve_guard BEFORE INSERT ON monse_b2_objects
WHEN NOT EXISTS(SELECT 1 FROM monse_b2_objects WHERE object_key=NEW.object_key)
BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM monse_b2_scope WHERE id=1) THEN RAISE(ABORT,'B2_SCOPE_REQUIRED') END;
 SELECT CASE WHEN (SELECT reserved_bytes FROM monse_b2_scope WHERE id=1)+NEW.bytes>8000000000 THEN RAISE(ABORT,'B2_STORAGE_CAP') END;
END;
CREATE TRIGGER IF NOT EXISTS monse_b2_reserve AFTER INSERT ON monse_b2_objects
BEGIN
 UPDATE monse_b2_scope SET reserved_bytes=reserved_bytes+NEW.bytes WHERE id=1;
END;
CREATE TRIGGER IF NOT EXISTS monse_b2_release AFTER DELETE ON monse_b2_objects
BEGIN
 UPDATE monse_b2_scope SET reserved_bytes=reserved_bytes-OLD.bytes WHERE id=1;
END;
CREATE TRIGGER IF NOT EXISTS monse_b2_immutable_reservation BEFORE UPDATE OF object_key,bytes,sha1,sha256 ON monse_b2_objects
BEGIN
 SELECT RAISE(ABORT,'B2_RESERVATION_IMMUTABLE');
END;
