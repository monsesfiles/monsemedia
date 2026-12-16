create table public.delivery_emails (
 id uuid primary key default gen_random_uuid(),
 gallery_id uuid not null references public.delivery_galleries(id),
 token text check(token is null or token ~ '^[a-f0-9]{64}$'),
 status text not null default 'pending' check(status in ('pending','processing','sent','cancelled','unknown')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index delivery_emails_gallery_idx on public.delivery_emails(gallery_id,created_at desc);
create index delivery_emails_pending_idx on public.delivery_emails(created_at) where status='pending';
alter table public.delivery_emails enable row level security;
revoke all on public.delivery_emails from anon,authenticated;
grant select,insert on public.delivery_emails to authenticated;
grant all on public.delivery_emails to service_role;
create policy delivery_emails_admin_read on public.delivery_emails for select to authenticated using(exists(select 1 from public.studio_admins where user_id=(select auth.uid())));
create policy delivery_emails_admin_enqueue on public.delivery_emails for insert to authenticated with check(status='pending' and token is not null and exists(select 1 from public.studio_admins where user_id=(select auth.uid())));
