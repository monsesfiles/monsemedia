-- Do not insert the singleton until the old ledger is fenced and reconciled.
CREATE TABLE IF NOT EXISTS mm_payment_cutover (
 id INTEGER PRIMARY KEY CHECK(id=1),
 legacy_fenced_at TEXT NOT NULL,
 verified_at TEXT NOT NULL,
 source_digest TEXT NOT NULL CHECK(length(source_digest)=64 AND source_digest NOT GLOB '*[^0-9a-f]*')
);
