-- Native Client Space self-serve password setup / reset. Optional and off by default.
CREATE TABLE IF NOT EXISTS mm_client_email_links (
  account_id TEXT PRIMARY KEY REFERENCES mm_accounts(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  email_snapshot TEXT NOT NULL,
  auth_version INTEGER NOT NULL,
  issued_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS mm_client_email_link_expiry ON mm_client_email_links(expires_at);
CREATE TABLE IF NOT EXISTS mm_client_email_attempts (
  scope TEXT NOT NULL,
  bucket INTEGER NOT NULL,
  attempts INTEGER NOT NULL,
  PRIMARY KEY(scope,bucket)
);
CREATE TABLE IF NOT EXISTS mm_client_email_approvals (
  account_id TEXT PRIMARY KEY REFERENCES mm_accounts(id) ON DELETE CASCADE,
  email_snapshot TEXT NOT NULL,
  approved_at INTEGER NOT NULL
);
