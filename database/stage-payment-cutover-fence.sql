-- Operator-run only; do not run on production before the cutover runbook prerequisites.
-- Blocks direct PostgREST writes, legacy procedures, normal SQL writes and replication
-- writes to both old ledger tables. Reads retain their existing RLS. Because this
-- also freezes legacy production stage/instructions, do not use those legacy tools.
BEGIN;
SET LOCAL lock_timeout='10s';
LOCK TABLE public.project_production, public.project_payment_records IN ACCESS EXCLUSIVE MODE;
CREATE OR REPLACE FUNCTION studio_private.reject_legacy_payment_cutover_write()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 RAISE EXCEPTION USING ERRCODE='55000', MESSAGE='Legacy payment ledger is read-only; use Monse Media Studio.';
END;
$$;
DROP TRIGGER IF EXISTS payment_cutover_write_fence ON public.project_production;
CREATE TRIGGER payment_cutover_write_fence
 BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.project_production
 FOR EACH STATEMENT EXECUTE FUNCTION studio_private.reject_legacy_payment_cutover_write();
ALTER TABLE public.project_production ENABLE ALWAYS TRIGGER payment_cutover_write_fence;
DROP TRIGGER IF EXISTS payment_cutover_write_fence ON public.project_payment_records;
CREATE TRIGGER payment_cutover_write_fence
 BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.project_payment_records
 FOR EACH STATEMENT EXECUTE FUNCTION studio_private.reject_legacy_payment_cutover_write();
ALTER TABLE public.project_payment_records ENABLE ALWAYS TRIGGER payment_cutover_write_fence;
REVOKE ALL ON FUNCTION studio_private.reject_legacy_payment_cutover_write() FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
-- Separately verify both triggers before exporting the final ledger.
SELECT t.tgrelid::regclass AS relation, t.tgenabled, pg_catalog.clock_timestamp() AS observed_at
FROM pg_catalog.pg_trigger t
WHERE t.tgname='payment_cutover_write_fence'
  AND t.tgrelid IN ('public.project_production'::regclass,'public.project_payment_records'::regclass)
ORDER BY relation;
