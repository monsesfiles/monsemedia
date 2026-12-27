-- Manual service intake and revocable, read-only bearer invitations.
-- All mutations are available to verified studio owners only.
create table public.studio_service_contacts (
  project_id uuid primary key references public.projects(id) on delete cascade,
  phone text not null check (phone ~ '^[+][1-9][0-9]{7,14}$'),
  private_note text check (length(private_note)<=1000),
  token_hash text check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  check ((token_hash is null) = (expires_at is null))
);
alter table public.studio_service_contacts enable row level security;
revoke all on public.studio_service_contacts from public, anon, authenticated;
grant select,insert,update on public.studio_service_contacts to authenticated;
create policy studio_service_owner on public.studio_service_contacts for all to authenticated
  using (exists(select 1 from public.studio_admins a where a.user_id=(select auth.uid())))
  with check (exists(select 1 from public.studio_admins a where a.user_id=(select auth.uid())));
create unique index studio_service_token_hash_idx on public.studio_service_contacts(token_hash) where token_hash is not null;
create index studio_service_phone_idx on public.studio_service_contacts(phone);

create function public.studio_start_service(p_id uuid,p_name text,p_phone text,p_email text,p_service text,p_category text,p_date date,p_scope text,p_total integer,p_deposit integer,p_note text,p_paid integer,p_method text,p_received date)
returns uuid language plpgsql security invoker set search_path='' as $$
begin
  if auth.uid() is null or not exists(select 1 from public.studio_admins a where a.user_id=auth.uid()) then raise exception 'Owner access required'; end if;
  if p_id is null or p_name is null or length(trim(p_name)) not between 1 and 120 or p_phone is null or p_phone !~ '^[+][1-9][0-9]{7,14}$'
    or p_email is null or length(p_email)>254 or (p_email<>'' and p_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$')
    or p_service is null or p_service not in ('Photography','Videography','Graphic Design','Website')
    or p_category is null or length(trim(p_category)) not between 1 and 100
    or p_scope is null or length(p_scope)>5000 or coalesce(length(p_note),0)>1000
    or p_total is null or p_total not between 0 and 100000000 or p_deposit is null or p_deposit not between 0 and p_total
    or p_paid is null or p_paid not between 0 and p_total then raise exception 'Check service details and payment amounts'; end if;
  if p_paid>0 and (p_received is null or p_received>(now() at time zone 'America/Chicago')::date or p_method is null or p_method not in ('cash','check','cash_app','paypal','zelle','chime','onepay','other')) then raise exception 'Confirm payment method and received date'; end if;
  insert into public.projects(id,account_id,name,email,service,event_type,event_date,message,status,published,portfolio_permission)
    values(p_id,null,trim(p_name),lower(trim(p_email)),p_service,trim(p_category),p_date,p_scope,'pending',false,'pending');
  insert into public.project_production(project_id,stage,total_cents,deposit_cents,client_visible)
    values(p_id,'quoted',p_total,p_deposit,false);
  insert into public.studio_service_contacts(project_id,phone,private_note) values(p_id,p_phone,nullif(trim(p_note),''));
  if p_paid>0 then insert into public.project_payment_records(project_id,kind,amount_cents,method,received_on)
    values(p_id,'payment',p_paid,p_method,p_received); end if;
  return p_id;
end $$;
revoke all on function public.studio_start_service(uuid,text,text,text,text,text,date,text,integer,integer,text,integer,text,date) from public,anon,authenticated;
grant execute on function public.studio_start_service(uuid,text,text,text,text,text,date,text,integer,integer,text,integer,text,date) to authenticated;

-- The public wrapper is invoker; only the narrow private function may read
-- a single matching project. No anonymous table permissions are added.
create function studio_private.studio_guest_service(p_token text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
  if auth.uid() is not null or p_token is null or p_token !~ '^[0-9a-f]{64}$' then return null; end if;
  select jsonb_build_object(
    'name',p.name,'service',p.service,'category',p.event_type,'date',p.event_date,
    'status',p.status,'stage',pp.stage,'total_cents',pp.total_cents,'deposit_cents',pp.deposit_cents,
    'paid_cents',coalesce((select sum(case when r.kind='payment' then r.amount_cents else -r.amount_cents end)
      from public.project_payment_records r where r.project_id=p.id and r.voided_at is null),0),
    'payments',coalesce((select jsonb_agg(jsonb_build_object('kind',r.kind,'amount_cents',r.amount_cents,'method',r.method,'received_on',r.received_on) order by r.received_on,r.recorded_at)
      from public.project_payment_records r where r.project_id=p.id and r.voided_at is null),'[]'::jsonb),
    'contract',case when p.status in ('approved','signed','delivered') then coalesce(p.signature_contract_text,p.contract_text) else null end,
    'signed',p.signed_at is not null)
  into result from public.studio_service_contacts c join public.projects p on p.id=c.project_id
    join public.project_production pp on pp.project_id=p.id
  where c.token_hash=encode(extensions.digest(p_token,'sha256'),'hex') and c.expires_at>now()
    and p.status<>'declined' and pp.stage<>'cancelled';
  return result;
end $$;
revoke all on function studio_private.studio_guest_service(text) from public,anon,authenticated;
grant usage on schema studio_private to anon;
grant execute on function studio_private.studio_guest_service(text) to anon;
create function public.studio_guest_service(p_token text) returns jsonb
  language sql security invoker set search_path='' as $$select studio_private.studio_guest_service(p_token)$$;
revoke all on function public.studio_guest_service(text) from public,anon,authenticated;
grant execute on function public.studio_guest_service(text) to anon;
