-- Stage only after reconciling every imported appointment by stable project ID.
-- Duplicate appointments abort index creation; do not choose a winner by date or email.
CREATE UNIQUE INDEX IF NOT EXISTS mm_one_appointment_per_project
 ON mm_records(json_extract(record_json,'$.project_id'))
 WHERE kind='appointments';
