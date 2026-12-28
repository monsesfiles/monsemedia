-- Phase 2 shadow only: private import/ref integrity and parity, not an application
-- backend. No authorization is implied by this schema. DO NOT expose via an API.
PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS migration_batch (
 batch_id TEXT PRIMARY KEY,
 created_at TEXT NOT NULL,
 source TEXT NOT NULL CHECK(source='supabase'),
 state TEXT NOT NULL CHECK(state IN ('staged','verified')),
 manifest_sha256 TEXT NOT NULL CHECK(length(manifest_sha256)=64)
);
CREATE TABLE IF NOT EXISTS migration_manifest (
 batch_id TEXT NOT NULL REFERENCES migration_batch(batch_id) ON DELETE CASCADE,
 source_table TEXT NOT NULL CHECK(source_table IN ('delivery_clients','delivery_galleries','delivery_files')),
 row_count INTEGER NOT NULL CHECK(row_count>=0),
 sha256 TEXT NOT NULL CHECK(length(sha256)=64),
 PRIMARY KEY(batch_id,source_table)
);
CREATE TABLE IF NOT EXISTS delivery_clients_shadow (
 batch_id TEXT NOT NULL REFERENCES migration_batch(batch_id) ON DELETE CASCADE,
 id TEXT NOT NULL,
 record_json TEXT NOT NULL CHECK(json_valid(record_json)),
 sha256 TEXT NOT NULL CHECK(length(sha256)=64),
 PRIMARY KEY(batch_id,id)
);
CREATE TABLE IF NOT EXISTS delivery_galleries_shadow (
 batch_id TEXT NOT NULL,
 id TEXT NOT NULL,
 client_id TEXT NOT NULL,
 record_json TEXT NOT NULL CHECK(json_valid(record_json)),
 sha256 TEXT NOT NULL CHECK(length(sha256)=64),
 PRIMARY KEY(batch_id,id),
 FOREIGN KEY(batch_id,client_id) REFERENCES delivery_clients_shadow(batch_id,id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS delivery_files_shadow (
 batch_id TEXT NOT NULL,
 id TEXT NOT NULL,
 gallery_id TEXT NOT NULL,
 record_json TEXT NOT NULL CHECK(json_valid(record_json)),
 sha256 TEXT NOT NULL CHECK(length(sha256)=64),
 PRIMARY KEY(batch_id,id),
 FOREIGN KEY(batch_id,gallery_id) REFERENCES delivery_galleries_shadow(batch_id,id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS migration_gallery_client ON delivery_galleries_shadow(batch_id,client_id);
CREATE INDEX IF NOT EXISTS migration_file_gallery ON delivery_files_shadow(batch_id,gallery_id);
