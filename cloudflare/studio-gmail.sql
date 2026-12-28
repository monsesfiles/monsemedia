CREATE TABLE IF NOT EXISTS studio_gmail_accounts (
  owner TEXT NOT NULL,
  slot TEXT NOT NULL CHECK (slot IN ('personal','school')),
  email TEXT NOT NULL,
  encrypted_token TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY(owner, slot),
  UNIQUE(owner, email)
) STRICT;
CREATE TABLE IF NOT EXISTS studio_gmail_oauth (
  state_hash TEXT PRIMARY KEY,
  owner TEXT NOT NULL,
  slot TEXT NOT NULL CHECK (slot IN ('personal','school')),
  encrypted_verifier TEXT NOT NULL,
  expires_at INTEGER NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS studio_gmail_oauth_expiry ON studio_gmail_oauth(expires_at);
