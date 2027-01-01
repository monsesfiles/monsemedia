-- Staging only. No row is installed in the cutover table by this migration.
CREATE TABLE IF NOT EXISTS mm_booking_reminder_cutover (
  id INTEGER PRIMARY KEY CHECK(id=1),
  legacy_drained_at INTEGER NOT NULL CHECK(legacy_drained_at>0),
  not_before INTEGER NOT NULL CHECK(not_before>=legacy_drained_at),
  reconciliation_digest TEXT NOT NULL CHECK(length(reconciliation_digest)=64 AND reconciliation_digest NOT GLOB '*[^0-9a-f]*')
);
CREATE TABLE IF NOT EXISTS mm_booking_reminder_claims (
  appointment_id TEXT NOT NULL,
  appointment_revision TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('week','day','morning')),
  claim_id TEXT NOT NULL UNIQUE,
  claimed_at INTEGER NOT NULL CHECK(claimed_at>0),
  state TEXT NOT NULL CHECK(state IN ('claimed','sent','unknown','skipped')),
  PRIMARY KEY(appointment_id,appointment_revision,kind)
);
