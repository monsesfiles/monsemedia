-- Only public credential material, opaque challenge hashes, and metadata.
-- Applied idempotently by the passkey endpoint after password reauthentication.
CREATE TABLE IF NOT EXISTS studio_passkeys (
  id TEXT PRIMARY KEY,
  scope TEXT NOT NULL,
  public_key TEXT NOT NULL,
  counter INTEGER NOT NULL CHECK(counter>=0),
  label TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  last_used_at INTEGER,
  backed_up INTEGER NOT NULL CHECK(backed_up IN (0,1))
);
CREATE INDEX IF NOT EXISTS studio_passkeys_scope ON studio_passkeys(scope);
CREATE TABLE IF NOT EXISTS studio_passkey_challenges (
  id_hash TEXT PRIMARY KEY,
  scope TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('register','login')),
  challenge TEXT NOT NULL,
  session_hash TEXT,
  label TEXT,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS studio_passkey_expiry ON studio_passkey_challenges(expires_at);
