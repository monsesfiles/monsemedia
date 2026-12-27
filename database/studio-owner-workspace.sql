-- Private owner-only planning, separate from client projects and financial ledger.
create table public.studio_owner_workspace (
 owner_id uuid primary key references auth.users(id) on delete cascade,
 plan jsonb not null default '{}'::jsonb check (jsonb_typeof(plan)='object' and octet_length(plan::text)<=500000),
 updated_at timestamptz not null default now()
);
alter table public.studio_owner_workspace enable row level security;
revoke all on public.studio_owner_workspace from public, anon, authenticated;
grant select,insert,update on public.studio_owner_workspace to authenticated;
create policy owner_workspace_select on public.studio_owner_workspace for select to authenticated using(owner_id=(select auth.uid()) and exists(select 1 from public.studio_admins where user_id=(select auth.uid())));
create policy owner_workspace_insert on public.studio_owner_workspace for insert to authenticated with check(owner_id=(select auth.uid()) and exists(select 1 from public.studio_admins where user_id=(select auth.uid())));
create policy owner_workspace_update on public.studio_owner_workspace for update to authenticated using(owner_id=(select auth.uid()) and exists(select 1 from public.studio_admins where user_id=(select auth.uid()))) with check(owner_id=(select auth.uid()) and exists(select 1 from public.studio_admins where user_id=(select auth.uid())));
