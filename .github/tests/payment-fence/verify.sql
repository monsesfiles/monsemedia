-- Every check targets the disposable PostgreSQL fixture; no real client records.
DO $$
BEGIN
 IF (SELECT count(*) FROM pg_trigger WHERE tgname='payment_cutover_write_fence' AND tgenabled='A'
 AND tgrelid IN ('public.project_production'::regclass,'public.project_payment_records'::regclass))<>2 THEN
  RAISE EXCEPTION 'Expected the two ALWAYS-enabled payment fences';
 END IF;
END $$;
CREATE SCHEMA fixture_test;
GRANT USAGE ON SCHEMA fixture_test TO authenticated,service_role;
CREATE FUNCTION fixture_test.assert_fenced() RETURNS void LANGUAGE plpgsql SECURITY INVOKER AS $$
DECLARE stmt text;
BEGIN
 FOREACH stmt IN ARRAY ARRAY[
  'INSERT INTO public.project_production VALUES(2,''quoted'',1000)',
  'UPDATE public.project_production SET stage=''booked'' WHERE id=1',
  'DELETE FROM public.project_production WHERE id=1',
  'TRUNCATE public.project_production CASCADE',
  'INSERT INTO public.project_payment_records VALUES(12,1,25000)',
  'UPDATE public.project_payment_records SET amount_cents=25000 WHERE id=10',
  'DELETE FROM public.project_payment_records WHERE id=10',
  'TRUNCATE public.project_payment_records'
 ] LOOP
  BEGIN
   EXECUTE stmt;
   RAISE EXCEPTION 'Fence allowed mutation: %',stmt;
  EXCEPTION WHEN SQLSTATE '55000' THEN
   IF SQLERRM<>'Legacy payment ledger is read-only; use Monse Media Studio.' THEN RAISE; END IF;
  END;
 END LOOP;
 IF (SELECT count(*) FROM public.project_production)<>1 OR
    (SELECT stage FROM public.project_production WHERE id=1)<>'deposit_pending' OR
    (SELECT total_cents FROM public.project_production WHERE id=1)<>50000 OR
    (SELECT count(*) FROM public.project_payment_records)<>1 OR
    (SELECT amount_cents FROM public.project_payment_records WHERE id=10)<>10000 THEN
  RAISE EXCEPTION 'Fixture rows changed or expected reads failed';
 END IF;
END $$;
REVOKE ALL ON FUNCTION fixture_test.assert_fenced() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fixture_test.assert_fenced() TO authenticated,service_role;
SET ROLE authenticated;
SELECT fixture_test.assert_fenced();
DO $$
BEGIN
 BEGIN
  ALTER TABLE public.project_production DISABLE TRIGGER payment_cutover_write_fence;
  RAISE EXCEPTION 'Legacy writer could disable fence';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
END $$;
RESET ROLE;
SET ROLE service_role;
SELECT fixture_test.assert_fenced();
DO $$
BEGIN
 BEGIN
  ALTER TABLE public.project_payment_records DISABLE TRIGGER payment_cutover_write_fence;
  RAISE EXCEPTION 'Service role could disable fence';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
END $$;
RESET ROLE;
-- Replication-role writes normally bypass conventional triggers; ALWAYS must block.
SET session_replication_role=replica;
SELECT fixture_test.assert_fenced();
RESET session_replication_role;
DO $$
BEGIN
 IF (SELECT count(*) FROM pg_trigger WHERE tgname='payment_cutover_write_fence' AND tgenabled='A'
 AND tgrelid IN ('public.project_production'::regclass,'public.project_payment_records'::regclass))<>2 THEN
  RAISE EXCEPTION 'Fence lost during verification';
 END IF;
END $$;
SELECT 'PASS: ordinary writer, service role and replica-mode writes blocked; rows unchanged' AS result;
