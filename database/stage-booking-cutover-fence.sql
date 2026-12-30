-- Stage/operator only. Do not apply until legacy effects and parity are rehearsed.
BEGIN;
SET LOCAL lock_timeout='10s';
LOCK TABLE public.appointments IN ACCESS EXCLUSIVE MODE;
CREATE OR REPLACE FUNCTION studio_private.reject_legacy_booking_cutover_write()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 RAISE EXCEPTION USING ERRCODE='55000', MESSAGE='Legacy appointments are read-only; use Monse Media Studio.';
END;
$$;
DROP TRIGGER IF EXISTS booking_cutover_write_fence ON public.appointments;
CREATE TRIGGER booking_cutover_write_fence
 BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.appointments
 FOR EACH STATEMENT EXECUTE FUNCTION studio_private.reject_legacy_booking_cutover_write();
ALTER TABLE public.appointments ENABLE ALWAYS TRIGGER booking_cutover_write_fence;
REVOKE ALL ON FUNCTION studio_private.reject_legacy_booking_cutover_write() FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
SELECT t.tgrelid::regclass AS relation,t.tgenabled,pg_catalog.clock_timestamp() AS observed_at
FROM pg_catalog.pg_trigger t
WHERE t.tgname='booking_cutover_write_fence' AND t.tgrelid='public.appointments'::regclass;
