-- Preserve inquiry provenance and cancel unscheduled requests without inventing appointments.
alter table public.projects add column inquiry_origin text not null default 'customer' check (inquiry_origin in ('studio','customer','unknown'));
update public.projects p set inquiry_origin=case
 when exists(select 1 from public.studio_service_contacts c join public.project_production pp on pp.project_id=c.project_id where c.project_id=p.id and c.created_at=p.created_at) then 'studio'
 when p.account_id is not null or exists(select 1 from public.studio_contact_receipts r where r.project_id=p.id) then 'customer'
 else 'unknown' end;
alter table public.projects drop constraint projects_status_check;
alter table public.projects add constraint projects_status_check check(status in ('pending','more_info','approved','signed','declined','delivered','cancelled'));
create or replace function studio_private.guard_project_origin() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='UPDATE' then
   if new.inquiry_origin is distinct from old.inquiry_origin then raise exception 'Inquiry origin cannot be changed'; end if;
   if old.status='cancelled' and new.status is distinct from old.status then raise exception 'Cancelled inquiry is closed'; end if;
 elsif new.inquiry_origin <> 'customer' then
   if new.inquiry_origin <> 'studio' or auth.uid() is null or not exists(select 1 from public.studio_admins where user_id=auth.uid()) then raise exception 'Invalid inquiry origin' using errcode='42501'; end if;
 end if;
 return new;
end $$;
revoke all on function studio_private.guard_project_origin() from public,anon,authenticated;
create trigger guard_project_origin before insert or update on public.projects for each row execute function studio_private.guard_project_origin();
CREATE OR REPLACE FUNCTION public.studio_start_service(p_id uuid, p_name text, p_phone text, p_email text, p_service text, p_category text, p_date date, p_scope text, p_total integer, p_deposit integer, p_note text, p_paid integer, p_method text, p_received date)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if auth.uid() is null or not exists(select 1 from public.studio_admins a where a.user_id=auth.uid()) then raise exception 'Owner access required'; end if;
  if p_id is null or p_name is null or length(trim(p_name)) not between 1 and 120 or p_phone is null or p_phone !~ '^[+][1-9][0-9]{7,14}$'
    or p_email is null or length(p_email)>254 or (p_email<>'' and p_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$')
    or p_service is null or p_service not in ('Photography','Videography','Graphic Design','Website')
    or p_category is null or length(trim(p_category)) not between 1 and 100
    or p_scope is null or length(p_scope)>5000 or coalesce(length(p_note),0)>1000
    or p_total is null or p_total not between 0 and 100000000 or p_deposit is null or p_deposit not between 0 and p_total
    or p_paid is null or p_paid not between 0 and p_total then raise exception 'Check service details and payment amounts'; end if;
  if p_paid>0 and (p_received is null or p_received>(now() at time zone 'America/Chicago')::date or p_method is null or p_method not in ('cash','check','cash_app','paypal','zelle','chime','onepay','other')) then raise exception 'Confirm payment method and received date'; end if;
  insert into public.projects(id,account_id,name,email,service,event_type,event_date,message,status,published,portfolio_permission,inquiry_origin)
    values(p_id,null,trim(p_name),lower(trim(p_email)),p_service,trim(p_category),p_date,p_scope,'pending',false,'pending','studio');
  insert into public.project_production(project_id,stage,total_cents,deposit_cents,client_visible)
    values(p_id,'quoted',p_total,p_deposit,false);
  insert into public.studio_service_contacts(project_id,phone,private_note) values(p_id,p_phone,nullif(trim(p_note),''));
  if p_paid>0 then insert into public.project_payment_records(project_id,kind,amount_cents,method,received_on)
    values(p_id,'payment',p_paid,p_method,p_received); end if;
  return p_id;
end $function$
;
CREATE OR REPLACE FUNCTION public.studio_schedule_appointment(p_project uuid, p_date date, p_time time without time zone, p_timezone text, p_location text)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$ declare result_id uuid; begin if not exists(select 1 from public.studio_admins where user_id=(select auth.uid())) then raise exception 'Administrator access required' using errcode='42501'; end if; perform 1 from public.projects where id=p_project and status not in ('cancelled','declined','delivered') for update; if not found then raise exception 'This project cannot be scheduled'; end if; if not exists(select 1 from pg_catalog.pg_timezone_names where name=p_timezone) or p_location is null or length(trim(p_location)) not between 1 and 500 then raise exception 'Invalid appointment details'; end if; insert into public.appointments(project_id,date,time,timezone,location,starts_at,status) values(p_project,p_date,p_time,p_timezone,p_location,(p_date+p_time) at time zone p_timezone,'confirmed') on conflict(project_id) do update set date=excluded.date,time=excluded.time,timezone=excluded.timezone,location=excluded.location,starts_at=excluded.starts_at,status='confirmed',revision=appointments.revision+1,updated_at=now() returning id into result_id; return result_id; end; $function$
;
create or replace function public.studio_cancel_booking(p_project uuid,p_mode text) returns text language plpgsql security invoker set search_path='' as $$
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
   return 'session_cancelled';
 else raise exception 'Choose session or inquiry cancellation';
 end if;
end $$;
revoke all on function public.studio_cancel_booking(uuid,text) from public,anon;
grant execute on function public.studio_cancel_booking(uuid,text) to authenticated;
