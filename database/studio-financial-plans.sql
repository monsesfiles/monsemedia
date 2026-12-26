-- Owner-only finance schema; applied separately. Never include personal financial records in GitHub.
create table public.studio_financial_plans (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  plan jsonb not null default '{}'::jsonb check (jsonb_typeof(plan)='object' and octet_length(plan::text)<=50000),
  updated_at timestamptz not null default now()
);
alter table public.studio_financial_plans enable row level security;
revoke all on table public.studio_financial_plans from public, anon, authenticated;
grant select,insert,update on table public.studio_financial_plans to authenticated;
create policy finance_owner_select on public.studio_financial_plans for select to authenticated using (owner_id=(select auth.uid()) and exists (select 1 from public.studio_admins a where a.user_id=(select auth.uid())));
create policy finance_owner_insert on public.studio_financial_plans for insert to authenticated with check (owner_id=(select auth.uid()) and exists (select 1 from public.studio_admins a where a.user_id=(select auth.uid())));
create policy finance_owner_update on public.studio_financial_plans for update to authenticated using (owner_id=(select auth.uid()) and exists (select 1 from public.studio_admins a where a.user_id=(select auth.uid()))) with check (owner_id=(select auth.uid()) and exists (select 1 from public.studio_admins a where a.user_id=(select auth.uid())));
