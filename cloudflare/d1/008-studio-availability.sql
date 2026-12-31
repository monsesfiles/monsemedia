-- In the existing private STUDIO_PRIVATE_DB, not the client or rehearsal database.
-- Seed once from a verified complete weekly/date availability snapshot. Never replace
-- an existing row; it may contain more recent owner edits.
CREATE TABLE IF NOT EXISTS mm_studio_availability (
 id INTEGER PRIMARY KEY CHECK(id=1),
 document TEXT NOT NULL CHECK(json_valid(document) AND json_type(document)='object' AND length(CAST(document AS BLOB))<=850000),
 revision TEXT NOT NULL,
 verified_at TEXT NOT NULL
);
