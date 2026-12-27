-- Public contact transport: inserts only into a narrow, write-only intake facade.
-- The trigger routes validated inquiries to existing private projects. No contact data is retained twice.
create schema if not exists studio_private;
revoke all on schema studio_private from public, anon, authenticated;

create table public.studio_contact_intake (
  submission_id uuid not null,
  name text not null,
  email text not null,
  service text not null,
  event_type text not null,
  event_date date,
  event_location text,
  message text not null
);
alter table public.studio_contact_intake enable row level security;
revoke all on table public.studio_contact_intake from public, anon, authenticated;
grant insert (submission_id,name,email,service,event_type,event_date,event_location,message)
  on public.studio_contact_intake to anon;
create policy studio_contact_insert on public.studio_contact_intake for insert to anon with check (true);

create or replace function studio_private.route_contact_intake()
returns trigger language plpgsql security definer set search_path=''
as $$
declare
  n text := btrim(new.name);
  e text := lower(btrim(new.email));
  s text := btrim(new.service);
  t text := btrim(new.event_type);
  loc text := nullif(btrim(new.event_location),'');
  msg text := btrim(new.message);
begin
  -- BEFORE INSERT returns null, so validation must happen here, not in table check constraints.
  if new.submission_id is null or n is null or length(n) not between 1 and 120
    or e is null or length(e) not between 5 and 254 or e !~ '^[^[:space:]@,;<>]+@[^[:space:]@,;<>]+\.[^[:space:]@,;<>]+$'
    or s is null or length(s) not between 1 and 80 or t is null or length(t) not between 1 and 100
    or length(loc)>200 or msg is null or length(msg) not between 1 and 5000
  then raise exception 'Invalid inquiry details' using errcode='22023'; end if;
  -- Serializes this narrow public entry point so concurrent requests cannot evade these limits.
  perform pg_catalog.pg_advisory_xact_lock(891423,20261226);
  if exists(select 1 from public.projects where id=new.submission_id and account_id is null) then return null; end if;
  if (select count(*) from public.projects where account_id is null and created_at > now()-interval '10 minutes') >= 100
      or (select count(*) from public.projects where account_id is null and lower(email)=e and created_at > now()-interval '20 minutes') >= 5
  then raise exception 'Inquiry intake temporarily busy' using errcode='22023'; end if;
  insert into public.projects(id,account_id,name,email,service,event_type,event_date,event_location,message,status,published)
  values(new.submission_id,null,n,e,s,t,new.event_date,loc,msg,'pending',false);
  return null;
end;
$$;
revoke all on function studio_private.route_contact_intake() from public, anon, authenticated;
create trigger route_public_contact before insert on public.studio_contact_intake
for each row execute function studio_private.route_contact_intake();

-- Preserve existing authenticated owner policies. Expand private finance JSON capacity for monthly history.
alter table public.studio_financial_plans drop constraint studio_financial_plans_plan_check;
alter table public.studio_financial_plans add constraint studio_financial_plans_plan_check
  check (jsonb_typeof(plan)='object' and octet_length(plan::text)<=1000000);
