create table public.delivery_clients (
 id uuid primary key default gen_random_uuid(),
 email text not null unique check(email=lower(btrim(email)) and length(email) between 3 and 320),
 first_name text not null check(length(first_name) between 1 and 80),
 last_name text not null check(length(last_name) between 1 and 80),
 phone text not null default '' check(length(phone)<=40),
 account_id uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now()
);
create index delivery_clients_account_idx on public.delivery_clients(account_id);
create table public.delivery_galleries (
 id uuid primary key default gen_random_uuid(),
 client_id uuid not null references public.delivery_clients(id),
 title text not null check(length(title) between 1 and 200),
 session_date date,
 published boolean not null default false,
 token_hash text unique check(token_hash is null or token_hash ~ '^[a-f0-9]{64}$'),
 invite_expires_at timestamptz,
 created_at timestamptz not null default now()
);
create index delivery_galleries_client_idx on public.delivery_galleries(client_id);
create table public.delivery_files (
 id uuid primary key default gen_random_uuid(),
 gallery_id uuid not null references public.delivery_galleries(id),
 path text not null unique,
 filename text not null check(length(filename) between 1 and 255),
 mime text not null check(mime in ('image/jpeg','image/png','image/webp','image/gif')),
 bytes bigint not null check(bytes between 1 and 52428800),
 created_at timestamptz not null default now(),
 check(path like gallery_id::text || '/%')
);
create index delivery_files_gallery_idx on public.delivery_files(gallery_id);
alter table public.delivery_clients enable row level security;
alter table public.delivery_galleries enable row level security;
alter table public.delivery_files enable row level security;
revoke all on public.delivery_clients,public.delivery_galleries,public.delivery_files from anon,authenticated;
grant select,insert,update on public.delivery_clients,public.delivery_galleries to authenticated;
grant select,insert,delete on public.delivery_files to authenticated;
grant all on public.delivery_clients,public.delivery_galleries,public.delivery_files to service_role;
create policy delivery_clients_admin on public.delivery_clients for all to authenticated using(exists(select 1 from public.studio_admins where user_id=(select auth.uid()))) with check(exists(select 1 from public.studio_admins where user_id=(select auth.uid())));
create policy delivery_galleries_admin on public.delivery_galleries for all to authenticated using(exists(select 1 from public.studio_admins where user_id=(select auth.uid()))) with check(exists(select 1 from public.studio_admins where user_id=(select auth.uid())));
create policy delivery_files_admin on public.delivery_files for all to authenticated using(exists(select 1 from public.studio_admins where user_id=(select auth.uid()))) with check(exists(select 1 from public.studio_admins where user_id=(select auth.uid())));
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('private-deliveries','private-deliveries',false,52428800,array['image/jpeg','image/png','image/webp','image/gif']);
create policy delivery_storage_admin on storage.objects for all to authenticated using(bucket_id='private-deliveries' and exists(select 1 from public.studio_admins where user_id=(select auth.uid()))) with check(bucket_id='private-deliveries' and exists(select 1 from public.studio_admins where user_id=(select auth.uid())));
