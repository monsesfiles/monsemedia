-- Owner-only desktop imagery. Do not commit private image bytes to the public repo.
create table if not exists public.studio_desktop_images (
  owner_id uuid not null references auth.users(id) on delete cascade,
  slot text not null check (slot in ('ash','vision')),
  mime text not null check (mime in ('image/webp','image/jpeg','image/png')),
  image_base64 text not null check (char_length(image_base64) between 4 and 1500000),
  updated_at timestamptz not null default now(),
  primary key(owner_id,slot)
);
alter table public.studio_desktop_images enable row level security;
revoke all on public.studio_desktop_images from public,anon,authenticated;
grant select on public.studio_desktop_images to authenticated;
grant all on public.studio_desktop_images to service_role;
create policy studio_desktop_images_owner_read on public.studio_desktop_images
  for select to authenticated using (
    owner_id=(select auth.uid()) and exists (
      select 1 from public.studio_admins where user_id=(select auth.uid())
    )
  );
