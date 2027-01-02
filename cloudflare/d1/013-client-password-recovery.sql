-- D1-only recovery. Only a keyed verifier is retained; never a plain code or password.
CREATE TABLE IF NOT EXISTS mm_client_password_recovery (
 account_id TEXT PRIMARY KEY REFERENCES mm_accounts(id) ON DELETE CASCADE,
 code_hash TEXT NOT NULL CHECK(length(code_hash)=64),
 email_snapshot TEXT NOT NULL,
 auth_version INTEGER NOT NULL,
 issued_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL,
 attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 5)
);
CREATE INDEX IF NOT EXISTS mm_client_password_recovery_expiry ON mm_client_password_recovery(expires_at);
