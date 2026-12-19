-- Match the actual UUID.jpg key without SQL-string escape ambiguity.
alter policy portfolio_storage_admin on storage.objects
 with check (
   bucket_id='portfolio-media'
   and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.]jpg$'
   and exists(select 1 from public.studio_admins a where a.user_id=(select auth.uid()))
 );