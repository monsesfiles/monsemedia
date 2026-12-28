-- Draft migration: review and test with synthetic accounts before applying.
begin;
create table public.creative_direction_items (
 id uuid primary key default gen_random_uuid(),
 project_id uuid not null references public.projects(id) on delete cascade,
 author_id uuid not null default auth.uid(),
 category text not null check(category in ('inspiration','outfit','pose','palette','location','notes')),
 title text not null check(char_length(title) between 1 and 120),
 notes text not null default '' check(char_length(notes)<=3000),
 reference_url text check(reference_url is null or (char_length(reference_url)<=2000 and reference_url ~ '^https://')),
 status text not null default 'pending' check(status in ('pending','approved','revision')),
 created_at timestamptz not null default now()
);
alter table public.creative_direction_items enable row level security;
revoke all on public.creative_direction_items from anon, authenticated;
grant select on public.creative_direction_items to authenticated;
grant insert(project_id,category,title,notes,reference_url) on public.creative_direction_items to authenticated;
grant update(status) on public.creative_direction_items to authenticated;
create policy direction_read on public.creative_direction_items for select to authenticated using (
 exists(select 1 from public.projects p where p.id=project_id and p.account_id=auth.uid())
 or exists(select 1 from public.studio_admins a where a.user_id=auth.uid())
);
create policy direction_insert on public.creative_direction_items for insert to authenticated with check (
 author_id=auth.uid() and status='pending' and (
 exists(select 1 from public.projects p where p.id=project_id and p.account_id=auth.uid())
 or exists(select 1 from public.studio_admins a where a.user_id=auth.uid()))
);
create policy direction_review on public.creative_direction_items for update to authenticated using (
 exists(select 1 from public.studio_admins a where a.user_id=auth.uid())
) with check (exists(select 1 from public.studio_admins a where a.user_id=auth.uid()));
commit;
