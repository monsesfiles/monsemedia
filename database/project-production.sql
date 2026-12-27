-- Additive project tracking. Does not alter gallery access, existing project
-- status, contracts, or legacy private planning records.
begin;
create table public.project_production (
  project_id uuid primary key references public.projects(id) on delete restrict,
  stage text not null default 'inquiry' check (stage in ('inquiry','quoted','deposit_pending','booked','captured','editing','review','ready','delivered','cancelled')),
  total_cents integer check (total_cents between 0 and 100000000),
  deposit_cents integer check (deposit_cents between 0 and 100000000),
  delivery_due date,
  client_visible boolean not null default false,
  updated_at timestamptz not null default clock_timestamp(),
  check (deposit_cents is null or (total_cents is not null and deposit_cents <= total_cents))
);
create table public.project_payment_records (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.project_production(project_id) on delete restrict,
  kind text not null check (kind in ('payment','refund')),
  amount_cents integer not null check (amount_cents between 1 and 100000000),
  method text not null check (method in ('cash','check','cash_app','paypal','zelle','chime','onepay','card','other')),
  received_on date not null check (received_on <= current_date),
  recorded_at timestamptz not null default clock_timestamp(),
  voided_at timestamptz
);
create index project_payment_records_project_idx on public.project_payment_records(project_id,received_on desc);
alter table public.project_production enable row level security;
alter table public.project_payment_records enable row level security;
revoke all on public.project_production, public.project_payment_records from public, anon, authenticated;
grant select on public.project_production, public.project_payment_records to authenticated;
grant insert(project_id,stage,total_cents,deposit_cents,delivery_due,client_visible) on public.project_production to authenticated;
grant update(stage,total_cents,deposit_cents,delivery_due,client_visible) on public.project_production to authenticated;
grant insert(id,project_id,kind,amount_cents,method,received_on) on public.project_payment_records to authenticated;
grant update(voided_at) on public.project_payment_records to authenticated;

create policy production_studio_read on public.project_production for select to authenticated
using (exists(select 1 from public.studio_admins a where a.user_id=(select auth.uid())));
create policy production_studio_insert on public.project_production for insert to authenticated
with check (exists(select 1 from public.studio_admins a where a.user_id=(select auth.uid())));
create policy production_studio_update on public.project_production for update to authenticated
using (exists(select 1 from public.studio_admins a where a.user_id=(select auth.uid())))
with check (exists(select 1 from public.studio_admins a where a.user_id=(select auth.uid())));
create policy production_client_read on public.project_production for select to authenticated
using (client_visible and exists(select 1 from public.projects p where p.id=project_id and p.account_id=(select auth.uid())));

create policy payments_studio_read on public.project_payment_records for select to authenticated
using (exists(select 1 from public.studio_admins a where a.user_id=(select auth.uid())));
create policy payments_studio_insert on public.project_payment_records for insert to authenticated
with check (exists(select 1 from public.studio_admins a where a.user_id=(select auth.uid())));
create policy payments_studio_void on public.project_payment_records for update to authenticated
using (voided_at is null and exists(select 1 from public.studio_admins a where a.user_id=(select auth.uid())))
with check (voided_at is not null and exists(select 1 from public.studio_admins a where a.user_id=(select auth.uid())));
create policy payments_client_read on public.project_payment_records for select to authenticated
using (exists(select 1 from public.project_production pp join public.projects p on p.id=pp.project_id
 where pp.project_id=project_payment_records.project_id and pp.client_visible and p.account_id=(select auth.uid())));

-- Server times and one-way voids. All triggers run as the caller.
create function public.project_production_touch() returns trigger language plpgsql security invoker set search_path='' as $$
begin new.updated_at=clock_timestamp(); return new; end $$;
revoke execute on function public.project_production_touch() from public, anon, authenticated;
create trigger project_production_touch before update on public.project_production
  for each row execute function public.project_production_touch();

create function public.project_payment_void() returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if old.voided_at is not null or new.voided_at is null then raise exception 'Payment already voided or invalid void'; end if;
  new.voided_at=clock_timestamp(); return new;
end $$;
revoke execute on function public.project_payment_void() from public, anon, authenticated;
create trigger project_payment_void before update on public.project_payment_records
  for each row execute function public.project_payment_void();
commit;
