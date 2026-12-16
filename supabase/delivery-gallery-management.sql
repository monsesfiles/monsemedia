alter table public.delivery_files add column favorite boolean not null default false;
alter table public.delivery_galleries add column cover_file_id uuid references public.delivery_files(id) on delete set null, add column view_count bigint not null default 0, add column download_count bigint not null default 0, add column last_viewed_at timestamptz;
create index delivery_gallery_cover_idx on public.delivery_galleries(cover_file_id);
grant delete on public.delivery_galleries to authenticated;
alter table public.delivery_emails drop constraint delivery_emails_gallery_id_fkey, add constraint delivery_emails_gallery_id_fkey foreign key(gallery_id) references public.delivery_galleries(id) on delete cascade;
create function public.delivery_record_activity(p_gallery uuid,p_kind text) returns void language sql security invoker set search_path='' as $$
update public.delivery_galleries set view_count=view_count+case when p_kind='view' then 1 else 0 end, download_count=download_count+case when p_kind='download' then 1 else 0 end,last_viewed_at=case when p_kind='view' then now() else last_viewed_at end where id=p_gallery and published and p_kind in ('view','download');
$$;
revoke all on function public.delivery_record_activity(uuid,text) from public,anon,authenticated;
grant execute on function public.delivery_record_activity(uuid,text) to service_role;
