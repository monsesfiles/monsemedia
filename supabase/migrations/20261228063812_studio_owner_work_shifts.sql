begin;
create table public.studio_owner_work_shifts (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 weekday smallint check (weekday between 0 and 6),
 shift_date date,
 start_time time,
 end_time time,
 day_off boolean not null default false,
 constraint studio_work_shift_scope check ((weekday is null) <> (shift_date is null)),
 constraint studio_work_shift_hours check (
  (day_off and shift_date is not null and start_time is null and end_time is null)
  or (not day_off and start_time is not null and end_time is not null and start_time < end_time)
 ),
 unique (owner_id,weekday),
 unique (owner_id,shift_date)
);
alter table public.studio_owner_work_shifts enable row level security;
revoke all on public.studio_owner_work_shifts from public, anon, authenticated;
grant select, delete on public.studio_owner_work_shifts to authenticated;
grant insert (weekday,shift_date,start_time,end_time,day_off) on public.studio_owner_work_shifts to authenticated;
grant update (start_time,end_time,day_off) on public.studio_owner_work_shifts to authenticated;
create policy studio_work_shift_select on public.studio_owner_work_shifts for select to authenticated
using (owner_id = (select auth.uid()) and exists (select 1 from public.studio_admins a where a.user_id=(select auth.uid())));
create policy studio_work_shift_insert on public.studio_owner_work_shifts for insert to authenticated
with check (owner_id = (select auth.uid()) and exists (select 1 from public.studio_admins a where a.user_id=(select auth.uid())));
create policy studio_work_shift_update on public.studio_owner_work_shifts for update to authenticated
using (owner_id = (select auth.uid()) and exists (select 1 from public.studio_admins a where a.user_id=(select auth.uid())))
with check (owner_id = (select auth.uid()) and exists (select 1 from public.studio_admins a where a.user_id=(select auth.uid())));
create policy studio_work_shift_delete on public.studio_owner_work_shifts for delete to authenticated
using (owner_id = (select auth.uid()) and exists (select 1 from public.studio_admins a where a.user_id=(select auth.uid())));
commit;
