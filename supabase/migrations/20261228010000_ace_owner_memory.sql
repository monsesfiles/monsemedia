begin;
create table public.ace_owner_memory (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  note text not null check (char_length(btrim(note)) between 1 and 500),
  created_at timestamptz not null default now()
);
create index ace_owner_memory_owner_created_idx on public.ace_owner_memory(owner_id, created_at desc);
alter table public.ace_owner_memory enable row level security;
revoke all on public.ace_owner_memory from public, anon, authenticated;
grant select, delete on public.ace_owner_memory to authenticated;
grant insert(note) on public.ace_owner_memory to authenticated;
create policy ace_memory_select on public.ace_owner_memory for select to authenticated
using (owner_id = (select auth.uid()) and exists (select 1 from public.studio_admins a where a.user_id = (select auth.uid())));
create policy ace_memory_insert on public.ace_owner_memory for insert to authenticated
with check (owner_id = (select auth.uid()) and exists (select 1 from public.studio_admins a where a.user_id = (select auth.uid())));
create policy ace_memory_delete on public.ace_owner_memory for delete to authenticated
using (owner_id = (select auth.uid()) and exists (select 1 from public.studio_admins a where a.user_id = (select auth.uid())));
commit;
