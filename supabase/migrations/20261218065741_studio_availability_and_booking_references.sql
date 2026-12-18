begin;

-- Studio opening hours are shared with signed-in clients; only studio admins can edit.
create table public.studio_weekly_availability (
  weekday smallint primary key check (weekday between 0 and 6),
  available boolean not null default true,
  opens_at time not null default '08:00',
  closes_at time not null default '22:00',
  check (opens_at < closes_at)
);
create table public.studio_date_availability (
  appointment_date date primary key,
  available boolean not null default true,
  opens_at time not null default '08:00',
  closes_at time not null default '22:00',
  check (opens_at < closes_at)
);
alter table public.studio_weekly_availability enable row level security;
alter table public.studio_date_availability enable row level security;
revoke all on public.studio_weekly_availability, public.studio_date_availability from public, anon, authenticated;
grant select, insert, update on public.studio_weekly_availability to authenticated;
grant select, insert, update, delete on public.studio_date_availability to authenticated;
create policy studio_weekly_client_read on public.studio_weekly_availability for select to authenticated using (true);
create policy studio_date_client_read on public.studio_date_availability for select to authenticated using (true);
create policy studio_weekly_admin_insert on public.studio_weekly_availability for insert to authenticated
 with check (exists(select 1 from public.studio_admins where user_id=(select auth.uid())));
create policy studio_weekly_admin_update on public.studio_weekly_availability for update to authenticated
 using (exists(select 1 from public.studio_admins where user_id=(select auth.uid())))
 with check (exists(select 1 from public.studio_admins where user_id=(select auth.uid())));
create policy studio_dates_admin_insert on public.studio_date_availability for insert to authenticated
 with check (exists(select 1 from public.studio_admins where user_id=(select auth.uid())));
create policy studio_dates_admin_update on public.studio_date_availability for update to authenticated
 using (exists(select 1 from public.studio_admins where user_id=(select auth.uid())))
 with check (exists(select 1 from public.studio_admins where user_id=(select auth.uid())));
create policy studio_dates_admin_delete on public.studio_date_availability for delete to authenticated
 using (exists(select 1 from public.studio_admins where user_id=(select auth.uid())));
insert into public.studio_weekly_availability (weekday,available,opens_at,closes_at)
select day,true,'08:00'::time,case when day in (1,3) then '22:00'::time else '12:00'::time end
from generate_series(0,6) day;

alter table public.projects add column event_address text check (length(event_address)<=250);

-- New customer requests cannot select a closed time; the studio owner may manually arrange exceptions.
create function public.check_studio_booking_availability() returns trigger
language plpgsql security invoker set search_path = pg_catalog
as $$
declare
  central timestamp;
  selected_instant timestamptz;
  hours record;
begin
  if auth.uid() is null or exists(select 1 from public.studio_admins where user_id=auth.uid()) then
    return new;
  end if;
  if new.event_time is null then return new; end if;
  if new.event_date is null then raise exception 'Choose a date before choosing a preferred time.' using errcode='22023'; end if;
  selected_instant := (new.event_date + new.event_time) at time zone new.timezone;
  central := selected_instant at time zone 'America/Chicago';
  if selected_instant <= now() then
    raise exception 'Choose a future time.' using errcode='22023';
  end if;
  select available,opens_at,closes_at into hours
    from public.studio_date_availability where appointment_date=central::date;
  if not found then
    select available,opens_at,closes_at into hours
      from public.studio_weekly_availability where weekday=extract(dow from central)::smallint;
  end if;
  if not found or not hours.available or central::time < hours.opens_at or central::time >= hours.closes_at then
    raise exception 'That time is not currently available. Please choose another time or contact Monse Media to arrange a special session.' using errcode='22023';
  end if;
  return new;
end;
$$;
revoke execute on function public.check_studio_booking_availability() from public, anon, authenticated;
create trigger validate_studio_booking_time before insert on public.projects
for each row execute function public.check_studio_booking_availability();

-- Client reference images stay private with the booking. Keep separate size/type restrictions
-- from the original high-resolution gallery bucket.
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('booking-references','booking-references',false,10485760,
 array['image/jpeg','image/png','image/webp','image/heic','image/heif'])
on conflict (id) do nothing;
create policy booking_reference_owner_upload on storage.objects for insert to authenticated with check (
  bucket_id='booking-references' and array_length(storage.foldername(name),1)=1
  and exists(select 1 from public.projects p where p.id::text=(storage.foldername(name))[1]
    and p.account_id=(select auth.uid()) and p.status='pending')
);
create policy booking_reference_owner_read on storage.objects for select to authenticated using (
  bucket_id='booking-references' and exists(select 1 from public.projects p
    where p.id::text=(storage.foldername(name))[1] and p.account_id=(select auth.uid()))
);
create policy booking_reference_owner_cleanup on storage.objects for delete to authenticated using (
  bucket_id='booking-references' and exists(select 1 from public.projects p
    where p.id::text=(storage.foldername(name))[1] and p.account_id=(select auth.uid()) and p.status='pending')
  and not exists(select 1 from public.files f where f.stored='booking-references/'||objects.name)
);
create policy booking_reference_admin_access on storage.objects for all to authenticated
 using (bucket_id='booking-references' and exists(select 1 from public.studio_admins where user_id=(select auth.uid())))
 with check (bucket_id='booking-references' and exists(select 1 from public.studio_admins where user_id=(select auth.uid())));
create policy booking_reference_metadata_insert on public.files for insert to authenticated with check (
  kind='reference' and bytes between 1 and 10485760
  and mime in ('image/jpeg','image/png','image/webp','image/heic','image/heif')
  and split_part(stored,'/',1)='booking-references'
  and split_part(stored,'/',2)=project_id::text
  and split_part(stored,'/',3)<>'' and split_part(stored,'/',4)=''
  and exists(select 1 from public.projects p where p.id=files.project_id
    and p.account_id=(select auth.uid()) and p.status='pending')
);
commit;