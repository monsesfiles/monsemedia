-- Non-contract booking updates, private owner review, deposit protection and encrypted file storage.
alter table public.projects add column event_date_end date;
alter table public.projects add constraint project_date_window_valid check (event_date_end is null or (event_date is not null and event_date_end>=event_date and event_date_end<=event_date+366));
alter table public.project_production add column deposit_due date, add column balance_due date;
alter table public.project_production add constraint project_payment_deadline_order check (deposit_due is null or balance_due is null or balance_due>=deposit_due);

create table public.studio_service_requests (
 id uuid primary key,
 project_id uuid not null references public.projects(id) on delete restrict,
 submitted_by text not null check (submitted_by in ('account','invitation')),
 date_start date, date_end date, preferred_time time,
 addons text[] not null default '{}',
 notes text not null default '' check(length(notes)<=3000),
 pinterest text check (length(pinterest)<=2048),
 status text not null default 'pending' check(status in ('pending','accepted','declined')),
 studio_reply text check(length(studio_reply)<=1500),
 created_at timestamptz not null default now(),
 reviewed_at timestamptz,
 constraint valid_request_window check(date_end is null or (date_start is not null and date_end>=date_start and date_end<=date_start+366)),
 constraint request_addons_limit check(cardinality(addons)<=12),
 constraint review_stamp check((status='pending' and reviewed_at is null and studio_reply is null) or (status<>'pending' and reviewed_at is not null))
);
create index studio_service_requests_project_created on public.studio_service_requests(project_id,created_at desc);
create index studio_service_requests_pending on public.studio_service_requests(created_at) where status='pending';
alter table public.studio_service_requests enable row level security;
revoke all on public.studio_service_requests from public,anon,authenticated;
grant select on public.studio_service_requests to authenticated;
grant update(status,studio_reply,reviewed_at) on public.studio_service_requests to authenticated;
create policy studio_request_owner_read on public.studio_service_requests for select to authenticated using (
 exists(select 1 from public.projects p where p.id=project_id and p.account_id=(select auth.uid())) or exists(select 1 from public.studio_admins a where a.user_id=(select auth.uid()))
);
create policy studio_request_review on public.studio_service_requests for update to authenticated
 using (status='pending' and exists(select 1 from public.studio_admins a where a.user_id=(select auth.uid())))
 with check (status in ('accepted','declined') and exists(select 1 from public.studio_admins a where a.user_id=(select auth.uid())));

create or replace function studio_private.submit_service_request(p_project uuid,p_token text,p_request uuid,p_payload jsonb)
 returns uuid language plpgsql security definer set search_path='' as $$
declare target uuid; via text; start_date date; end_date date; time_value time; selected text[]; note text; link text; existing public.studio_service_requests%rowtype;
begin
 if p_request is null or p_payload is null or jsonb_typeof(p_payload)<>'object' or octet_length(p_payload::text)>12000 then raise exception 'Check request details'; end if;
 if auth.uid() is null then
   if p_project is not null or p_token is null or p_token !~ '^[0-9a-f]{64}$' then raise exception 'Invitation unavailable' using errcode='42501'; end if;
   select c.project_id into target from public.studio_service_contacts c join public.projects p on p.id=c.project_id join public.project_production pp on pp.project_id=p.id
   where c.token_hash=encode(extensions.digest(p_token,'sha256'),'hex') and c.expires_at>now() and p.status not in ('cancelled','declined','delivered') and pp.stage not in ('cancelled','delivered');
   via:='invitation';
 else
   if p_token is not null or not exists(select 1 from auth.users u where u.id=auth.uid() and u.email_confirmed_at is not null and not coalesce(u.is_anonymous,false)) then raise exception 'Verified account required' using errcode='42501'; end if;
   select p.id into target from public.projects p where p.id=p_project and p.account_id=auth.uid() and p.status not in ('cancelled','declined','delivered');
   via:='account';
 end if;
 if target is null then raise exception 'Project unavailable for changes' using errcode='42501'; end if;
 perform 1 from public.projects p where p.id=target and p.status not in ('cancelled','declined','delivered') for update;
 if not found then raise exception 'Project unavailable for changes' using errcode='42501'; end if;
 if via='invitation' and not exists(select 1 from public.studio_service_contacts c where c.project_id=target and c.token_hash=encode(extensions.digest(p_token,'sha256'),'hex') and c.expires_at>now()) then raise exception 'Invitation unavailable' using errcode='42501'; end if;
 start_date:=nullif(p_payload->>'date_start','')::date; end_date:=nullif(p_payload->>'date_end','')::date;
 time_value:=nullif(p_payload->>'preferred_time','')::time;
 note:=coalesce(btrim(p_payload->>'notes'),''); link:=nullif(btrim(p_payload->>'pinterest'),'');
 if start_date is not null and start_date<(now() at time zone 'America/Chicago')::date then raise exception 'Choose today or a future date'; end if;
 if (end_date is not null and (start_date is null or end_date<start_date or end_date>start_date+366)) or (time_value is not null and start_date is null) then raise exception 'Check the preferred date range'; end if;
 if p_payload ? 'addons' and jsonb_typeof(p_payload->'addons')<>'array' then raise exception 'Choose valid add-ons'; end if;
 select coalesce(array_agg(distinct value order by value),'{}') into selected from jsonb_array_elements_text(coalesce(p_payload->'addons','[]'::jsonb));
 if cardinality(selected)>12 or exists(select 1 from unnest(selected) v where v not in ('Additional coverage','Additional location','Printed photos','USB delivery','Expedited delivery','Second photographer','Additional video','Extra revisions','Custom design','Other')) then raise exception 'Choose valid add-ons'; end if;
 if length(note)>3000 or length(link)>2048 or (link is not null and link !~* '^https://(([a-z0-9-]+[.])*pinterest[.]com|([a-z0-9-]+[.])*pinterest[.]co[.]uk|pin[.]it)(/|[?]|$)') then raise exception 'Check your notes or Pinterest link'; end if;
 if start_date is null and cardinality(selected)=0 and note='' and link is null then raise exception 'Enter at least one requested change'; end if;
 select * into existing from public.studio_service_requests where id=p_request;
 if found then
   if existing.project_id=target and existing.date_start is not distinct from start_date and existing.date_end is not distinct from end_date and existing.preferred_time is not distinct from time_value and existing.addons=selected and existing.notes=note and existing.pinterest is not distinct from link then return p_request; end if;
   raise exception 'Request ID already used'; end if;
 if (select count(*) from public.studio_service_requests where project_id=target and status='pending')>=10 or (select count(*) from public.studio_service_requests where project_id=target and created_at>now()-interval '1 day')>=20 or (select count(*) from public.studio_service_requests where project_id=target)>=100 then raise exception 'Request limit reached. Contact Monse Media.'; end if;
 insert into public.studio_service_requests(id,project_id,submitted_by,date_start,date_end,preferred_time,addons,notes,pinterest) values(p_request,target,via,start_date,end_date,time_value,selected,note,link);
 return p_request;
end $$;
revoke all on function studio_private.submit_service_request(uuid,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function studio_private.submit_service_request(uuid,text,uuid,jsonb) to anon,authenticated;
create or replace function public.studio_submit_service_request(p_project uuid,p_token text,p_request uuid,p_payload jsonb)
 returns uuid language sql security invoker set search_path='' as $$ select studio_private.submit_service_request(p_project,p_token,p_request,p_payload) $$;
revoke all on function public.studio_submit_service_request(uuid,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.studio_submit_service_request(uuid,text,uuid,jsonb) to anon,authenticated;

-- Guest read remains invitation-scoped; no writing of quote, payment or agreement fields.
CREATE OR REPLACE FUNCTION studio_private.studio_guest_service(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb;
begin
  if auth.uid() is not null or p_token is null or p_token !~ '^[0-9a-f]{64}$' then return null; end if;
  select jsonb_build_object(
    'name',p.name,'service',p.service,'category',p.event_type,'date',p.event_date,
    'status',p.status,'stage',pp.stage,'total_cents',pp.total_cents,'deposit_cents',pp.deposit_cents,
    'paid_cents',coalesce((select sum(case when r.kind='payment' then r.amount_cents else -r.amount_cents end)
      from public.project_payment_records r where r.project_id=p.id and r.voided_at is null),0),
    'payments',coalesce((select jsonb_agg(jsonb_build_object('kind',r.kind,'amount_cents',r.amount_cents,'method',r.method,'received_on',r.received_on) order by r.received_on,r.recorded_at)
      from public.project_payment_records r where r.project_id=p.id and r.voided_at is null),'[]'::jsonb),
    'contract',case when p.status in ('approved','signed','delivered') then coalesce(p.signature_contract_text,p.contract_text) else null end,
    'signed',p.signed_at is not null,'deposit_due',pp.deposit_due,'balance_due',pp.balance_due,
    'date_end',p.event_date_end,
    'requests',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'date_start',r.date_start,'date_end',r.date_end,'preferred_time',r.preferred_time,'addons',r.addons,'notes',r.notes,'pinterest',r.pinterest,'status',r.status,'studio_reply',r.studio_reply,'created_at',r.created_at,'reviewed_at',r.reviewed_at) order by r.created_at desc) from public.studio_service_requests r where r.project_id=p.id),'[]'::jsonb))
  into result from public.studio_service_contacts c join public.projects p on p.id=c.project_id
    join public.project_production pp on pp.project_id=p.id
  where c.token_hash=encode(extensions.digest(p_token,'sha256'),'hex') and c.expires_at>now()
    and p.status not in ('declined','cancelled') and pp.stage<>'cancelled';
  return result;
end $function$
;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('service-inspiration','service-inspiration',false,10485760,array['image/jpeg','image/png','image/webp','image/heic','image/heif']);
create policy service_inspiration_read on storage.objects for select to authenticated using(bucket_id='service-inspiration' and exists(select 1 from public.studio_service_requests r join public.projects p on p.id=r.project_id where r.id::text=(storage.foldername(name))[1] and (p.account_id=(select auth.uid()) or exists(select 1 from public.studio_admins a where a.user_id=(select auth.uid())))));
create policy service_inspiration_upload on storage.objects for insert to authenticated with check(bucket_id='service-inspiration' and array_length(storage.foldername(name),1)=1 and storage.filename(name) ~ '^[1-5]$' and exists(select 1 from public.studio_service_requests r join public.projects p on p.id=r.project_id where r.id::text=(storage.foldername(name))[1] and r.status='pending' and p.status not in ('cancelled','declined','delivered') and p.account_id=(select auth.uid())));
create policy service_inspiration_cleanup on storage.objects for delete to authenticated using(bucket_id='service-inspiration' and exists(select 1 from public.studio_service_requests r join public.projects p on p.id=r.project_id where r.id::text=(storage.foldername(name))[1] and r.status='pending' and p.account_id=(select auth.uid())));

-- Require a configured deposit (0 explicitly means waived) and verified net funds
-- for new confirmed reservations. Already-confirmed historical sessions remain intact.
create or replace function studio_private.require_booking_deposit() returns trigger language plpgsql security invoker set search_path='' as $$
declare required integer; paid bigint; p_status text;
begin
 if new.status<>'confirmed' then return new; end if;
 if tg_op='UPDATE' and old.status='confirmed' and new.project_id=old.project_id and new.starts_at=old.starts_at then return new; end if;
 select status into p_status from public.projects where id=new.project_id for update;
 if p_status is null or p_status in ('cancelled','declined','delivered') then raise exception 'This project cannot be booked'; end if;
 select deposit_cents into required from public.project_production where project_id=new.project_id for share;
 if required is null then raise exception 'Set the required deposit in Project progress & payments (0 if explicitly waived). Date requests are not reservations.'; end if;
 select coalesce(sum(case when kind='payment' then amount_cents else -amount_cents end),0) into paid from public.project_payment_records where project_id=new.project_id and voided_at is null;
 if paid<required then raise exception 'Deposit not yet verified. Leave the requested date tentative until the deposit is paid.'; end if;
 return new;
end $$;
revoke all on function studio_private.require_booking_deposit() from public,anon,authenticated;
create trigger require_booking_deposit before insert or update of status,starts_at,project_id on public.appointments for each row execute function studio_private.require_booking_deposit();
CREATE OR REPLACE FUNCTION public.studio_schedule_appointment(p_project uuid, p_date date, p_time time without time zone, p_timezone text, p_location text)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$ declare result_id uuid; begin if not exists(select 1 from public.studio_admins where user_id=(select auth.uid())) then raise exception 'Administrator access required' using errcode='42501'; end if; perform 1 from public.projects where id=p_project and status not in ('cancelled','declined','delivered') for update; if not found then raise exception 'This project cannot be scheduled'; end if; if not exists(select 1 from pg_catalog.pg_timezone_names where name=p_timezone) or p_location is null or length(trim(p_location)) not between 1 and 500 then raise exception 'Invalid appointment details'; end if; insert into public.appointments(project_id,date,time,timezone,location,starts_at,status) values(p_project,p_date,p_time,p_timezone,p_location,(p_date+p_time) at time zone p_timezone,'confirmed') on conflict(project_id) do update set date=excluded.date,time=excluded.time,timezone=excluded.timezone,location=excluded.location,starts_at=excluded.starts_at,status='confirmed',revision=appointments.revision+1,updated_at=now() returning id into result_id; update public.project_production set stage='booked' where project_id=p_project and stage in ('inquiry','quoted','deposit_pending'); return result_id; end; $function$
;
CREATE OR REPLACE FUNCTION public.studio_cancel_booking(p_project uuid, p_mode text)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare p public.projects%rowtype; a public.appointments%rowtype;
begin
 if auth.uid() is null or not exists(select 1 from public.studio_admins where user_id=auth.uid()) then raise exception 'Studio owner access required' using errcode='42501'; end if;
 select * into p from public.projects where id=p_project for update;
 if not found then raise exception 'Project unavailable'; end if;
 select * into a from public.appointments where project_id=p_project for update;
 if p_mode='inquiry' then
   if p.status='cancelled' then return 'inquiry_cancelled'; end if;
   if p.signed_at is not null or p.published or p.status not in ('pending','more_info','approved') then raise exception 'Only open unsigned inquiries can be cancelled here'; end if;
   if a.id is not null and a.status <> 'cancelled' then raise exception 'Cancel the confirmed session first'; end if;
   update public.projects set status='cancelled' where id=p_project;
   update public.project_production set stage='cancelled' where project_id=p_project;
   update public.studio_service_contacts set token_hash=null,expires_at=null where project_id=p_project;
   return 'inquiry_cancelled';
 elsif p_mode='session' then
   if a.id is null then raise exception 'No confirmed session exists. Refresh and cancel the inquiry instead.'; end if;
   if a.status='cancelled' then return 'session_cancelled'; end if;
   if a.status<>'confirmed' then raise exception 'Only confirmed sessions can be cancelled'; end if;
   update public.appointments set status='cancelled',updated_at=now() where id=a.id;
   update public.email_reminders set status='cancelled',updated_at=now() where appointment_id=a.id and status='pending';
   update public.project_production set stage='quoted' where project_id=p_project and stage='booked';
   return 'session_cancelled';
 else raise exception 'Choose session or inquiry cancellation';
 end if;
end $function$
;

-- Owner-only encrypted documents. The browser encrypts before upload; the server receives ciphertext only.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('owner-encrypted-vault','owner-encrypted-vault',false,22000000,array['application/octet-stream']);
create policy owner_vault_read on storage.objects for select to authenticated using(bucket_id='owner-encrypted-vault' and (storage.foldername(name))[1]=((select auth.uid()))::text and exists(select 1 from public.studio_admins a where a.user_id=(select auth.uid())));
create policy owner_vault_upload on storage.objects for insert to authenticated with check(bucket_id='owner-encrypted-vault' and array_length(storage.foldername(name),1)=1 and (storage.foldername(name))[1]=((select auth.uid()))::text and storage.filename(name) ~ '^[0-9a-f-]{36}[.]vault$' and exists(select 1 from public.studio_admins a where a.user_id=(select auth.uid())));
create policy owner_vault_delete on storage.objects for delete to authenticated using(bucket_id='owner-encrypted-vault' and (storage.foldername(name))[1]=((select auth.uid()))::text and exists(select 1 from public.studio_admins a where a.user_id=(select auth.uid())));
