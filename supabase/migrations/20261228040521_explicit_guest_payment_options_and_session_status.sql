-- Guest payment instructions require explicit, per-project owner opt-in.
-- Existing link access and contract content are unchanged.
alter table public.project_production add column guest_payments_visible boolean not null default false;
grant insert(guest_payments_visible),update(guest_payments_visible) on public.project_production to authenticated;
comment on column public.project_production.guest_payments_visible is 'Owner explicitly allows configured payment instructions on a valid private service invitation. Client sharing must also be enabled.';
CREATE OR REPLACE FUNCTION studio_private.studio_guest_service(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    'signed',p.signed_at is not null,'deposit_due',pp.deposit_due,'balance_due',pp.balance_due,
    'date_end',p.event_date_end,
    'appointment',(select jsonb_build_object('status',a.status,'date',a.date,'time',a.time,'timezone',a.timezone,'starts_at',a.starts_at) from public.appointments a where a.project_id=p.id limit 1),
    'guest_payment_options_shared', (pp.client_visible and pp.guest_payments_visible),
    'payment_method',case when pp.client_visible and pp.guest_payments_visible then pp.payment_method else null end,
    'payment_url',case when pp.client_visible and pp.guest_payments_visible then pp.payment_url else null end,
    'payment_note',case when pp.client_visible and pp.guest_payments_visible then pp.payment_note else null end,
    'payment_options',case when pp.client_visible and pp.guest_payments_visible then pp.payment_options else '[]'::jsonb end,
    'requests',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'date_start',r.date_start,'date_end',r.date_end,'preferred_time',r.preferred_time,'addons',r.addons,'notes',r.notes,'pinterest',r.pinterest,'status',r.status,'studio_reply',r.studio_reply,'created_at',r.created_at,'reviewed_at',r.reviewed_at) order by r.created_at desc) from public.studio_service_requests r where r.project_id=p.id),'[]'::jsonb))
  into result from public.studio_service_contacts c join public.projects p on p.id=c.project_id
    join public.project_production pp on pp.project_id=p.id
  where c.token_hash=encode(extensions.digest(p_token,'sha256'),'hex') and c.expires_at>now()
    and p.status not in ('declined','cancelled') and pp.stage<>'cancelled';
  return result;
end $function$;
-- Existing token-validated private function and public invoker wrapper retain their original grants.
