create table public.studio_planners (
    admin_id uuid primary key references auth.users(id) on delete cascade,
    tasks jsonb not null default '[]'::jsonb check (jsonb_typeof(tasks) = 'array' and jsonb_array_length(tasks) <= 100 and octet_length(tasks::text) <= 65536),
    notes text not null default '' check (char_length(notes) <= 4000),
    updated_at timestamptz not null default now()
);
alter table public.studio_planners enable row level security;
revoke all on public.studio_planners from anon, authenticated;
grant select, insert, update on public.studio_planners to authenticated;
create policy studio_planner_select on public.studio_planners for select to authenticated
using (admin_id = (select auth.uid()) and exists (select 1 from public.studio_admins a where a.user_id = (select auth.uid())));
create policy studio_planner_insert on public.studio_planners for insert to authenticated
with check (admin_id = (select auth.uid()) and exists (select 1 from public.studio_admins a where a.user_id = (select auth.uid())));
create policy studio_planner_update on public.studio_planners for update to authenticated
using (admin_id = (select auth.uid()) and exists (select 1 from public.studio_admins a where a.user_id = (select auth.uid())))
with check (admin_id = (select auth.uid()) and exists (select 1 from public.studio_admins a where a.user_id = (select auth.uid())));
