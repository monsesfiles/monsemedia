-- Use a dedicated private D1 binding STUDIO_BANK_DB. No raw transactions are stored.
CREATE TABLE IF NOT EXISTS studio_bank_flows (
 owner TEXT PRIMARY KEY,
 id TEXT NOT NULL UNIQUE,
 expires_at INTEGER NOT NULL,
 sealed_link TEXT,
 claim TEXT
);
CREATE TABLE IF NOT EXISTS studio_bank_connections (
 owner TEXT NOT NULL,
 id TEXT NOT NULL,
 sealed_token TEXT NOT NULL,
 item_id TEXT NOT NULL,
 institution_id TEXT NOT NULL,
 label TEXT NOT NULL,
 added_at INTEGER NOT NULL,
 last_read_at INTEGER,
 PRIMARY KEY (owner,id),
 UNIQUE(owner,item_id),
 UNIQUE(owner,institution_id)
);
