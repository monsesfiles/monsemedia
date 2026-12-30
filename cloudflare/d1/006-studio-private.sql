-- Dedicated STUDIO_PRIVATE_DB. Never bind to a public frontend.
CREATE TABLE IF NOT EXISTS mm_studio_private_migration (
  kind TEXT PRIMARY KEY CHECK(kind IN ('planner','finance','workspace')),
  verified_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS mm_studio_private_state (
  kind TEXT PRIMARY KEY REFERENCES mm_studio_private_migration(kind),
  document TEXT NOT NULL CHECK(json_valid(document) AND json_type(document)='object' AND length(CAST(document AS BLOB))<=850000),
  revision TEXT NOT NULL
);
