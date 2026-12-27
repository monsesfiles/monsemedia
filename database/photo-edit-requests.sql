-- Photo-specific revision requests for direct private galleries.
-- Clients access this table ONLY through the authenticated/guest-link edge function.
begin;
create unique index if not exists delivery_files_gallery_file_unique
  on public.delivery_files(gallery_id,id);
create table public.photo_edit_requests (
  id uuid primary key default gen_random_uuid(),
  gallery_id uuid not null,
  file_id uuid not null,
  category text not null check (category in ('retouch','background','color','crop','other')),
  note text not null check (char_length(btrim(note)) between 1 and 1200),
  status text not null default 'submitted' check (status in ('submitted','in_progress','completed','declined')),
  studio_reply text not null default '' check (char_length(studio_reply)<=1200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint photo_edit_requests_file_fk foreign key (gallery_id,file_id)
    references public.delivery_files(gallery_id,id) on delete cascade
);
create index photo_edit_requests_gallery_created_idx on public.photo_edit_requests(gallery_id,created_at desc);
create index photo_edit_requests_file_idx on public.photo_edit_requests(file_id);
create unique index photo_edit_requests_one_open_per_file
  on public.photo_edit_requests(file_id) where status in ('submitted','in_progress');
alter table public.photo_edit_requests enable row level security;
revoke all on public.photo_edit_requests from public, anon, authenticated;
grant select on public.photo_edit_requests to authenticated;
grant update(status,studio_reply,updated_at) on public.photo_edit_requests to authenticated;
grant select,insert on public.photo_edit_requests to service_role;
create policy photo_edit_requests_studio_select on public.photo_edit_requests
  for select to authenticated
  using (exists(select 1 from public.studio_admins where user_id=(select auth.uid())));
create policy photo_edit_requests_studio_update on public.photo_edit_requests
  for update to authenticated
  using (exists(select 1 from public.studio_admins where user_id=(select auth.uid())))
  with check (exists(select 1 from public.studio_admins where user_id=(select auth.uid())));
commit;
