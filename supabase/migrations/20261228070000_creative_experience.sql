-- REVIEW on a non-production database first. No existing access policies are replaced.
begin;
create schema if not exists studio_feature_private;
revoke all on schema studio_feature_private from public;
grant usage on schema studio_feature_private to anon, authenticated;

create table public.studio_comparisons (
 id uuid primary key default gen_random_uuid(),
 title text not null check (char_length(title) between 1 and 120),
 category text not null check (category in ('portrait','wedding','graduation','event','commercial','creative','other')),
 position integer not null default 0 check (position between 0 and 10000),
 published boolean not null default false,
 created_at timestamptz not null default now()
);
create table public.studio_comparison_sources (
 comparison_id uuid primary key references public.studio_comparisons(id) on delete cascade,
 project_id uuid references public.projects(id) on delete cascade,
 gallery_id uuid references public.delivery_galleries(id) on delete cascade,
 file_id uuid not null,
 check (num_nonnulls(project_id,gallery_id)=1)
);
-- This helper exposes only a boolean, never private source identifiers.
create function studio_feature_private.comparison_allowed(p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
 select exists (
  select 1 from public.studio_comparison_sources s
  left join public.projects p on p.id=s.project_id
  left join public.delivery_galleries g on g.id=s.gallery_id
  where s.comparison_id=p_id and (
   (p.published and p.signed_at is not null and p.portfolio_permission='approved' and p.status not in ('cancelled','declined')
    and exists(select 1 from public.files f where f.id=s.file_id and f.project_id=p.id and f.kind='gallery'))
   or (g.published and g.portfolio_permission='approved'
    and exists(select 1 from public.delivery_files f where f.id=s.file_id and f.gallery_id=g.id)
    and (g.payment_project_id is null or exists(select 1 from public.projects q
      where q.id=g.payment_project_id and q.portfolio_permission='approved' and q.status not in ('cancelled','declined'))))
  )
 );
$$;
revoke all on function studio_feature_private.comparison_allowed(uuid) from public;
grant execute on function studio_feature_private.comparison_allowed(uuid) to anon,authenticated;

alter table public.studio_comparisons enable row level security;
alter table public.studio_comparison_sources enable row level security;
revoke all on public.studio_comparisons, public.studio_comparison_sources from anon,authenticated;
grant select on public.studio_comparisons to anon,authenticated;
grant insert,update,delete on public.studio_comparisons to authenticated;
grant select,insert,delete on public.studio_comparison_sources to authenticated;
create policy comparison_admin on public.studio_comparisons for all to authenticated
 using (exists(select 1 from public.studio_admins a where a.user_id=(select auth.uid())))
 with check (exists(select 1 from public.studio_admins a where a.user_id=(select auth.uid()))
 and (not published or studio_feature_private.comparison_allowed(id)));
create policy comparison_public on public.studio_comparisons for select to anon,authenticated
 using (published and studio_feature_private.comparison_allowed(id));
create policy comparison_sources_admin on public.studio_comparison_sources for all to authenticated
 using (exists(select 1 from public.studio_admins a where a.user_id=(select auth.uid())))
 with check (exists(select 1 from public.studio_admins a where a.user_id=(select auth.uid())));

create table public.studio_scout_locations (
 id uuid primary key default gen_random_uuid(),
 name text not null check(char_length(name) between 1 and 160),
 address text not null default '' check(char_length(address)<=500),
 parking text not null default '' check(char_length(parking)<=1000),
 permit text not null default '' check(char_length(permit)<=1000),
 lighting text not null default '' check(char_length(lighting)<=1000),
 weather text not null default '' check(char_length(weather)<=1000),
 notes text not null default '' check(char_length(notes)<=3000),
 has_photo boolean not null default false,
 created_at timestamptz not null default now()
);
alter table public.studio_scout_locations enable row level security;
revoke all on public.studio_scout_locations from anon,authenticated;
grant select,insert,update,delete on public.studio_scout_locations to authenticated;
create policy scout_admin on public.studio_scout_locations for all to authenticated
 using (exists(select 1 from public.studio_admins a where a.user_id=(select auth.uid())))
 with check (exists(select 1 from public.studio_admins a where a.user_id=(select auth.uid())));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values
 ('studio-comparison-media','studio-comparison-media',false,5242880,array['image/jpeg']),
 ('studio-scout-media','studio-scout-media',false,5242880,array['image/jpeg']),
 ('creative-board-media','creative-board-media',false,5242880,array['image/jpeg']);
create policy comparison_media_admin on storage.objects for all to authenticated
 using (bucket_id='studio-comparison-media' and exists(select 1 from public.studio_admins a where a.user_id=(select auth.uid())))
 with check (bucket_id='studio-comparison-media' and name ~ '^[0-9a-f-]{36}/(before|after)[.]jpg$'
 and exists(select 1 from public.studio_admins a where a.user_id=(select auth.uid())));
create policy comparison_media_public on storage.objects for select to anon,authenticated
 using (bucket_id='studio-comparison-media' and exists(select 1 from public.studio_comparisons c
 where c.published and (objects.name=c.id::text||'/before.jpg' or objects.name=c.id::text||'/after.jpg')
 and studio_feature_private.comparison_allowed(c.id)));
create policy scout_media_admin on storage.objects for all to authenticated
 using (bucket_id='studio-scout-media' and exists(select 1 from public.studio_admins a where a.user_id=(select auth.uid())))
 with check (bucket_id='studio-scout-media' and name ~ '^[0-9a-f-]{36}[.]jpg$'
 and exists(select 1 from public.studio_admins a where a.user_id=(select auth.uid())));

-- Creative direction board: replaces the earlier draft migration, not yet deployed.
create table public.creative_direction_items (
 id uuid primary key default gen_random_uuid(),
 project_id uuid not null references public.projects(id) on delete cascade,
 author_id uuid not null default auth.uid(),
 category text not null check(category in ('inspiration','outfit','pose','palette','location','notes')),
 title text not null check(char_length(title) between 1 and 120),
 notes text not null default '' check(char_length(notes)<=3000),
 reference_url text check(reference_url is null or (char_length(reference_url)<=2000 and reference_url ~ '^https://')),
 attachment_path text check(attachment_path is null or attachment_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}[.]jpg$'),
 status text not null default 'pending' check(status in ('pending','approved','revision')),
 created_at timestamptz not null default now(),
 check(attachment_path is null or split_part(attachment_path,'/',1)=project_id::text)
);
create index direction_project_idx on public.creative_direction_items(project_id);
create table public.creative_direction_comments(
 id uuid primary key default gen_random_uuid(),
 item_id uuid not null references public.creative_direction_items(id) on delete cascade,
 author_id uuid not null default auth.uid(),
 decision text not null default 'comment' check(decision in ('comment','approved','revision')),
 body text not null default '' check(char_length(body)<=2000),
 created_at timestamptz not null default now(),
 check(decision<>'comment' or char_length(btrim(body))>0)
);
create index direction_comment_item_idx on public.creative_direction_comments(item_id);
alter table public.creative_direction_items enable row level security;
alter table public.creative_direction_comments enable row level security;
revoke all on public.creative_direction_items,public.creative_direction_comments from anon,authenticated;
grant select on public.creative_direction_items,public.creative_direction_comments to authenticated;
grant insert(project_id,category,title,notes,reference_url,attachment_path) on public.creative_direction_items to authenticated;
grant update(status) on public.creative_direction_items to authenticated;
grant insert(item_id,decision,body) on public.creative_direction_comments to authenticated;
create policy direction_read on public.creative_direction_items for select to authenticated using (
 exists(select 1 from public.projects p where p.id=project_id and p.account_id=(select auth.uid()))
 or exists(select 1 from public.studio_admins a where a.user_id=(select auth.uid())));
create policy direction_insert on public.creative_direction_items for insert to authenticated with check (
 author_id=(select auth.uid()) and status='pending' and (
 exists(select 1 from public.projects p where p.id=project_id and p.account_id=(select auth.uid()))
 or exists(select 1 from public.studio_admins a where a.user_id=(select auth.uid()))));
create policy direction_review on public.creative_direction_items for update to authenticated using (
 exists(select 1 from public.studio_admins a where a.user_id=(select auth.uid())))
 with check (exists(select 1 from public.studio_admins a where a.user_id=(select auth.uid())));
create policy direction_comment_read on public.creative_direction_comments for select to authenticated
 using (exists(select 1 from public.creative_direction_items i where i.id=item_id));
create policy direction_comment_add on public.creative_direction_comments for insert to authenticated
 with check (author_id=(select auth.uid()) and exists(select 1 from public.creative_direction_items i where i.id=item_id));
create policy direction_media_read on storage.objects for select to authenticated using (
 bucket_id='creative-board-media' and (
 exists(select 1 from public.projects p where p.id::text=split_part(objects.name,'/',1) and p.account_id=(select auth.uid()))
 or exists(select 1 from public.studio_admins a where a.user_id=(select auth.uid()))));
create policy direction_media_upload on storage.objects for insert to authenticated with check (
 bucket_id='creative-board-media' and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}[.]jpg$' and (
 exists(select 1 from public.projects p where p.id::text=split_part(objects.name,'/',1) and p.account_id=(select auth.uid()))
 or exists(select 1 from public.studio_admins a where a.user_id=(select auth.uid()))));
create policy direction_media_cleanup on storage.objects for delete to authenticated using (
 bucket_id='creative-board-media' and owner_id=(select auth.uid())::text
 and not exists(select 1 from public.creative_direction_items i where i.attachment_path=objects.name));
commit;
