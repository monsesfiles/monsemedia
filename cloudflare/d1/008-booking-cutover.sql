-- Stage in CLIENT_RECORDS_DB. Do not create verification marker until legacy
-- appointment writes are fenced and the appointment snapshot is reconciled.
CREATE TABLE IF NOT EXISTS mm_booking_cutover (
 id INTEGER PRIMARY KEY CHECK(id=1),
 legacy_fenced_at TEXT NOT NULL,
 verified_at TEXT NOT NULL,
 source_digest TEXT NOT NULL CHECK(length(source_digest)=64 AND source_digest NOT GLOB '*[^0-9a-f]*')
);

-- A single statement gives D1 a serialized check + write transaction. The view
-- itself stores no command history or private payloads.
CREATE VIEW IF NOT EXISTS mm_booking_change AS SELECT
 NULL AS action,NULL AS project_id,NULL AS project_record,NULL AS plan_record,
 NULL AS prior_id,NULL AS prior_record,NULL AS appointment_id,
 NULL AS appointment_json,NULL AS starts_at,NULL AS revision,NULL AS updated_at WHERE 0;
CREATE TRIGGER IF NOT EXISTS mm_apply_booking_change
INSTEAD OF INSERT ON mm_booking_change BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM mm_booking_cutover WHERE id=1) OR NOT EXISTS(SELECT 1 FROM mm_payment_cutover WHERE id=1) THEN RAISE(ABORT,'MM_BOOKING_PAUSED') END;
 SELECT CASE WHEN NEW.action NOT IN('schedule','cancel') OR NOT EXISTS(
  SELECT 1 FROM mm_records p WHERE p.kind='projects' AND p.id=NEW.project_id
  AND p.record_json=NEW.project_record AND json_extract(p.record_json,'$.status') IN('pending','more_info','approved','signed')
 ) OR NOT EXISTS(
  SELECT 1 FROM mm_records p WHERE p.kind='project_production' AND p.id=NEW.project_id AND p.record_json=NEW.plan_record
  AND json_extract(p.record_json,'$.project_id')=NEW.project_id
  AND (NEW.action='cancel' OR json_extract(p.record_json,'$.stage') IN('inquiry','quoted','deposit_pending','booked'))
 ) THEN RAISE(ABORT,'MM_BOOKING_CHANGED') END;
 SELECT CASE WHEN (
   SELECT count(*) FROM mm_records WHERE kind='appointments' AND json_extract(record_json,'$.project_id')=NEW.project_id
  )<>CASE WHEN NEW.prior_id IS NULL THEN 0 ELSE 1 END OR (
   NEW.prior_id IS NOT NULL AND NOT EXISTS(
    SELECT 1 FROM mm_records WHERE kind='appointments' AND id=NEW.prior_id
    AND record_json=NEW.prior_record AND json_extract(record_json,'$.project_id')=NEW.project_id
   )
  ) THEN RAISE(ABORT,'MM_BOOKING_CHANGED') END;
 SELECT CASE WHEN NEW.action='schedule' AND (
  json_type(NEW.plan_record,'$.deposit_cents') IS NOT 'integer' OR
  json_extract(NEW.plan_record,'$.deposit_cents') NOT BETWEEN 0 AND 100000000 OR
  EXISTS(SELECT 1 FROM mm_records WHERE kind='project_payment_records' AND json_extract(record_json,'$.project_id')=NEW.project_id
    AND (json_extract(record_json,'$.kind') IS NULL OR json_extract(record_json,'$.kind') NOT IN ('payment','refund')
     OR json_type(record_json,'$.amount_cents') IS NOT 'integer' OR json_extract(record_json,'$.amount_cents') NOT BETWEEN 1 AND 100000000
     OR COALESCE(json_type(record_json,'$.voided_at'),'null') NOT IN ('null','text')))
  OR COALESCE((SELECT SUM(CASE WHEN json_extract(record_json,'$.kind')='payment' THEN json_extract(record_json,'$.amount_cents') ELSE -json_extract(record_json,'$.amount_cents') END)
      FROM mm_records WHERE kind='project_payment_records' AND json_extract(record_json,'$.project_id')=NEW.project_id
      AND json_extract(record_json,'$.voided_at') IS NULL),0)<json_extract(NEW.plan_record,'$.deposit_cents')
 ) THEN RAISE(ABORT,'MM_BOOKING_DEPOSIT') END;
 SELECT CASE WHEN NEW.action='schedule' AND EXISTS(
  SELECT 1 FROM mm_records WHERE kind='appointments' AND json_extract(record_json,'$.status')='confirmed'
   AND json_extract(record_json,'$.project_id')<>NEW.project_id
   AND julianday(json_extract(record_json,'$.starts_at'))=julianday(NEW.starts_at)
 ) THEN RAISE(ABORT,'MM_BOOKING_SLOT') END;
 SELECT CASE WHEN (
  NEW.action='cancel' AND (NEW.prior_id IS NULL OR json_extract(NEW.prior_record,'$.status') IS NOT 'confirmed')
 ) OR (NEW.action='schedule' AND NEW.prior_id IS NOT NULL AND COALESCE(json_extract(NEW.prior_record,'$.status'),'') NOT IN ('confirmed','cancelled')) THEN RAISE(ABORT,'MM_BOOKING_CHANGED') END;
 INSERT INTO mm_records(kind,id,owner_id,record_json)
 SELECT 'appointments',NEW.appointment_id,p.owner_id,NEW.appointment_json
 FROM mm_records p WHERE p.kind='projects' AND p.id=NEW.project_id
 ON CONFLICT(kind,id) DO UPDATE SET record_json=excluded.record_json
 WHERE mm_records.id=NEW.prior_id;
 UPDATE mm_records SET record_json=json_set(record_json,'$.stage',
   CASE WHEN NEW.action='schedule' THEN 'booked' WHEN json_extract(record_json,'$.stage')='booked' THEN 'quoted' ELSE json_extract(record_json,'$.stage') END,
  '$.ledger_revision',NEW.revision,'$.updated_at',NEW.updated_at)
 WHERE kind='project_production' AND id=NEW.project_id;
END;
