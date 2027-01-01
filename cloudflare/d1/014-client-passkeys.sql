-- Additive client-only passkeys. Private keys and biometric data are never stored.
CREATE TABLE IF NOT EXISTS mm_client_passkeys (
 id TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES mm_accounts(id), auth_version INTEGER NOT NULL,
 public_key TEXT NOT NULL, counter INTEGER NOT NULL CHECK(counter>=0), label TEXT NOT NULL,
 created_at INTEGER NOT NULL, last_used_at INTEGER, backed_up INTEGER NOT NULL CHECK(backed_up IN(0,1))
);
CREATE INDEX IF NOT EXISTS mm_client_passkeys_account ON mm_client_passkeys(account_id,auth_version);
CREATE TABLE IF NOT EXISTS mm_client_passkey_challenges (
 id_hash TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN ('register','login')), challenge TEXT NOT NULL,
 account_id TEXT, auth_version INTEGER, session_hash TEXT, label TEXT, expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS mm_client_passkey_expiry ON mm_client_passkey_challenges(expires_at);
