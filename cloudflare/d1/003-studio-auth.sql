-- Separate database; no private portfolio or client records.
CREATE TABLE IF NOT EXISTS studio_auth_sessions (
  token_hash TEXT PRIMARY KEY CHECK(length(token_hash)=64),
  credential_tag TEXT NOT NULL CHECK(length(credential_tag)=64),
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS studio_auth_expiry ON studio_auth_sessions(expires_at);
CREATE TABLE IF NOT EXISTS studio_auth_attempts (
  scope TEXT NOT NULL,
  bucket INTEGER NOT NULL,
  attempts INTEGER NOT NULL CHECK(attempts>0),
  PRIMARY KEY(scope,bucket)
);
