-- Private client database. Never put imported records in source control.
CREATE TABLE IF NOT EXISTS mm_accounts (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  first_name TEXT NOT NULL DEFAULT '',
  last_name TEXT NOT NULL DEFAULT '',
  preferred_language TEXT NOT NULL DEFAULT 'en' CHECK(preferred_language IN ('en','es')),
  password_salt TEXT, password_hash TEXT,
  verified_at TEXT,
  auth_version INTEGER NOT NULL DEFAULT 0,
  disabled INTEGER NOT NULL DEFAULT 0 CHECK(disabled IN(0,1))
);
CREATE TABLE IF NOT EXISTS mm_records (
  kind TEXT NOT NULL,
  id TEXT NOT NULL,
  owner_id TEXT,
  record_json TEXT NOT NULL CHECK(json_valid(record_json)),
  PRIMARY KEY(kind,id)
);
CREATE INDEX IF NOT EXISTS mm_records_owner ON mm_records(kind,owner_id);
CREATE TABLE IF NOT EXISTS mm_client_sessions (
  token_hash TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES mm_accounts(id),
  auth_version INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS mm_session_account ON mm_client_sessions(account_id);
CREATE TABLE IF NOT EXISTS mm_client_invites (
  token_hash TEXT PRIMARY KEY,
  account_id TEXT NOT NULL UNIQUE REFERENCES mm_accounts(id),
  expires_at INTEGER NOT NULL,
  issued_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS mm_client_attempts (
  scope TEXT NOT NULL,
  bucket INTEGER NOT NULL,
  attempts INTEGER NOT NULL,
  PRIMARY KEY(scope,bucket)
);
CREATE TABLE IF NOT EXISTS mm_client_migration (
  batch TEXT PRIMARY KEY,
  state TEXT NOT NULL CHECK(state IN ('verified')),
  imported_at TEXT NOT NULL,
  counts_json TEXT NOT NULL CHECK(json_valid(counts_json))
);
