-- Private, account-owned unfinished booking drafts; never create a project or notify the studio.
create table public.client_booking_drafts (
 account_id uuid primary key references auth.users(id) on delete cascade,
 payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload)='object' and octet_length(payload::text)<=32000),
 references_list jsonb not null default '[]'::jsonb check (jsonb_typeof(references_list)='array' and jsonb_array_length(references_list)<=10 and octet_length(references_list::text)<=16000),
 revision bigint not null default 1 check (revision>=1),
 updated_at timestamptz not null default clock_timestamp()
);
alter table public.client_booking_drafts enable row level security;
revoke all on public.client_booking_drafts from public,anon,authenticated;
grant select,insert,update,delete on public.client_booking_drafts to authenticated;
create policy own_booking_draft on public.client_booking_drafts for all to authenticated
 using(account_id=(select auth.uid())) with check(account_id=(select auth.uid()));
create function public.booking_draft_touch() returns trigger language plpgsql security invoker set search_path='' as $$
begin new.revision=old.revision+1;new.updated_at=clock_timestamp();return new;end $$;
revoke all on function public.booking_draft_touch() from public,anon,authenticated;
create trigger booking_draft_touch before update on public.client_booking_drafts for each row execute function public.booking_draft_touch();

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('booking-drafts','booking-drafts',false,10485760,array['image/jpeg','image/png','image/webp','image/heic','image/heif']);
create policy own_booking_draft_images_read on storage.objects for select to authenticated
 using(bucket_id='booking-drafts' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy own_booking_draft_images_upload on storage.objects for insert to authenticated
 with check(bucket_id='booking-drafts' and (storage.foldername(name))[1]=(select auth.uid())::text
   and array_length(storage.foldername(name),1)=1 and storage.filename(name) ~ '^[0-9a-f-]{36}[.](jpg|png|webp|heic|heif)$');
create policy own_booking_draft_images_delete on storage.objects for delete to authenticated
 using(bucket_id='booking-drafts' and (storage.foldername(name))[1]=(select auth.uid())::text);

-- Retain exact executed agreement text and signature record; do not freeze unrelated
-- project status, appointment or gallery management fields.
create function public.guard_signed_agreement_snapshot() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if old.signed_at is not null and (
   new.signed_at is distinct from old.signed_at or new.signed_name is distinct from old.signed_name
   or new.signature_contract_text is distinct from old.signature_contract_text
   or new.contract_text is distinct from old.contract_text
   or new.quote is distinct from old.quote or new.duration is distinct from old.duration
   or new.deliverables is distinct from old.deliverables or new.turnaround is distinct from old.turnaround
   or new.cancellation is distinct from old.cancellation or new.usage_rights is distinct from old.usage_rights
 ) then raise exception 'Signed agreement is locked. Create an amended agreement instead.'; end if;
 return new;
end $$;
revoke all on function public.guard_signed_agreement_snapshot() from public,anon,authenticated;
create trigger guard_signed_agreement_snapshot before update on public.projects for each row execute function public.guard_signed_agreement_snapshot();
