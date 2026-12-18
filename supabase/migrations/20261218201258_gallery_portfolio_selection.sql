-- Portfolio selections: public metadata is deliberately separate from private source IDs.
alter table public.delivery_galleries add column portfolio_category text not null default 'photography'
  check (portfolio_category in ('photography','videography','graphic-design','web-design'));

create table public.portfolio_photo_sources (
  id uuid primary key,
  source_type text not null check (source_type in ('delivery','project')),
  gallery_id uuid not null,
  file_id uuid not null,
  slot smallint not null check (slot between 1 and 20),
  unique (source_type,gallery_id,slot),
  unique (source_type,gallery_id,file_id)
);
create table public.portfolio_photos (
  id uuid primary key references public.portfolio_photo_sources(id) on delete cascade,
  category text not null check (category in ('photography','videography','graphic-design','web-design')),
  object_path text generated always as (id::text || '.jpg') stored unique,
  created_at timestamptz not null default now()
);
create index portfolio_photos_category_created_idx on public.portfolio_photos(category,created_at desc);
alter table public.portfolio_photo_sources enable row level security;
alter table public.portfolio_photos enable row level security;
revoke all on public.portfolio_photo_sources,public.portfolio_photos from public,anon,authenticated;
grant select,insert,delete on public.portfolio_photo_sources to authenticated;
grant select on public.portfolio_photos to anon,authenticated;
grant insert,update,delete on public.portfolio_photos to authenticated;
create policy portfolio_sources_admin on public.portfolio_photo_sources for all to authenticated
 using (exists(select 1 from public.studio_admins a where a.user_id=(select auth.uid())))
 with check (exists(select 1 from public.studio_admins a where a.user_id=(select auth.uid())));
create policy portfolio_photos_public on public.portfolio_photos for select to anon,authenticated using (true);
create policy portfolio_photos_admin on public.portfolio_photos for all to authenticated
 using (exists(select 1 from public.studio_admins a where a.user_id=(select auth.uid())))
 with check (exists(select 1 from public.studio_admins a where a.user_id=(select auth.uid())));
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('portfolio-media','portfolio-media',false,5242880,array['image/jpeg']::text[]);
create policy portfolio_storage_admin on storage.objects for all to authenticated
 using (bucket_id='portfolio-media' and exists(select 1 from public.studio_admins a where a.user_id=(select auth.uid())))
 with check (bucket_id='portfolio-media' and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.jpg$'
  and exists(select 1 from public.studio_admins a where a.user_id=(select auth.uid())));
create policy portfolio_storage_published on storage.objects for select to anon,authenticated
 using (bucket_id='portfolio-media' and exists(select 1 from public.portfolio_photos p where p.object_path=objects.name));
-- Guard both the source and the 20-slot limit on the server. No security-definer bypass.
create function public.studio_add_portfolio_photo(p_id uuid,p_source text,p_gallery uuid,p_file uuid,p_category text)
returns smallint language plpgsql security invoker set search_path='' as $$
declare v_slot smallint;
begin
 if not exists(select 1 from public.studio_admins a where a.user_id=(select auth.uid())) then
   raise exception 'Administrator access required' using errcode='42501';
 end if;
 if p_category not in ('photography','videography','graphic-design','web-design') or p_category is null then
   raise exception 'Choose a portfolio category';
 end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_source||':'||p_gallery::text,0));
 if p_source='delivery' then
   if not exists(select 1 from public.delivery_galleries g join public.delivery_files f on f.gallery_id=g.id
     where g.id=p_gallery and g.published and f.id=p_file and f.mime ~* '^image/(jpeg|png|webp|gif|avif|bmp|x-icon|vnd.microsoft.icon)$' and f.filename not like '.%')
   then raise exception 'Choose a supported photo from a published gallery'; end if;
 elsif p_source='project' then
   if not exists(select 1 from public.projects g join public.files f on f.project_id=g.id
     where g.id=p_gallery and g.published and g.signed_at is not null and f.id=p_file and f.kind='gallery'
       and f.mime ~* '^image/(jpeg|png|webp|gif|avif|bmp|x-icon|vnd.microsoft.icon)$' and f.filename not like '.%')
   then raise exception 'Choose a supported photo from a published gallery'; end if;
 else raise exception 'Invalid gallery source';
 end if;
 if not exists(select 1 from storage.objects o where o.bucket_id='portfolio-media' and o.name=p_id::text||'.jpg') then
   raise exception 'Optimized portfolio photo has not been uploaded';
 end if;
 select n::smallint into v_slot from pg_catalog.generate_series(1,20) n
  where not exists(select 1 from public.portfolio_photo_sources s where s.source_type=p_source and s.gallery_id=p_gallery and s.slot=n)
  order by n limit 1;
 if v_slot is null then raise exception 'All 20 portfolio slots are filled'; end if;
 insert into public.portfolio_photo_sources(id,source_type,gallery_id,file_id,slot) values(p_id,p_source,p_gallery,p_file,v_slot);
 insert into public.portfolio_photos(id,category) values(p_id,p_category);
 return v_slot;
end $$;
revoke all on function public.studio_add_portfolio_photo(uuid,text,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.studio_add_portfolio_photo(uuid,text,uuid,uuid,text) to authenticated;
-- Change the destination category for every selected photo without touching private galleries.
create function public.studio_move_portfolio_gallery(p_source text,p_gallery uuid,p_category text)
returns void language plpgsql security invoker set search_path='' as $$
begin
 if not exists(select 1 from public.studio_admins a where a.user_id=(select auth.uid())) then
   raise exception 'Administrator access required' using errcode='42501';
 end if;
 if p_category not in ('photography','videography','graphic-design','web-design') or p_category is null then
   raise exception 'Choose a portfolio category';
 end if;
 if p_source not in ('delivery','project') then raise exception 'Invalid gallery source'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_source||':'||p_gallery::text,0));
 update public.portfolio_photos p set category=p_category
 from public.portfolio_photo_sources s where p.id=s.id and s.source_type=p_source and s.gallery_id=p_gallery;
 if p_source='delivery' then
   update public.delivery_galleries set portfolio_category=p_category where id=p_gallery;
 end if;
end $$;
revoke all on function public.studio_move_portfolio_gallery(text,uuid,text) from public,anon,authenticated;
grant execute on function public.studio_move_portfolio_gallery(text,uuid,text) to authenticated;
