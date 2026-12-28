-- Private in-app notices and consent-based email outbox. No contract terms are copied.
create table public.studio_notification_preferences (
 account_id uuid primary key references auth.users(id) on delete cascade,
 booking_updates boolean not null default false,
 payment_reminders boolean not null default false,
 updated_at timestamptz not null default now()
);
alter table public.studio_notification_preferences enable row level security;
revoke all on public.studio_notification_preferences from public,anon,authenticated,service_role;
grant select,insert,update on public.studio_notification_preferences to authenticated;
create policy own_notification_preferences on public.studio_notification_preferences for all to authenticated
 using(account_id=(select auth.uid())) with check(account_id=(select auth.uid()));

create table public.studio_notifications (
 id uuid primary key default gen_random_uuid(),
 audience text not null check(audience in ('studio','client')),
 account_id uuid references auth.users(id) on delete cascade,
 project_id uuid not null references public.projects(id) on delete cascade,
 kind text not null check(kind in ('inquiry','inquiry_received','change_requested','change_reviewed','date_confirmed','date_changed','date_cancelled','quote_updated','project_updated','payment_recorded','payment_corrected','agreement_signed','deposit_due','balance_due')),
 event_key text not null,
 title text not null check(length(title)<=160),
 message text not null check(length(message)<=500),
 deadline date,
 created_at timestamptz not null default now(),
 read_at timestamptz,
 email_state text not null check(email_state in ('off','pending','processing','sent','skipped','unknown')),
 email_expires_at timestamptz not null default now()+interval '7 days',
 claimed_at timestamptz,
 sent_at timestamptz,
 unique(audience,event_key),
 check((audience='studio' and account_id is null) or (audience='client' and account_id is not null)),
 check((kind in ('deposit_due','balance_due'))=(deadline is not null))
);
alter table public.studio_notifications enable row level security;
revoke all on public.studio_notifications from public,anon,authenticated,service_role;
grant select(id,audience,account_id,project_id,kind,title,message,deadline,created_at,read_at,email_state) on public.studio_notifications to authenticated;
grant update(read_at) on public.studio_notifications to authenticated;
grant select(id,audience,account_id,project_id,kind,title,deadline,created_at,email_state,email_expires_at,claimed_at,sent_at), update(email_state,claimed_at,sent_at) on public.studio_notifications to service_role;
create index studio_notification_inbox on public.studio_notifications(audience,created_at desc);
create index client_notification_inbox on public.studio_notifications(account_id,created_at desc) where audience='client';
create index studio_notification_pending on public.studio_notifications(email_state,created_at) where email_state in ('pending','processing');
create policy notification_read on public.studio_notifications for select to authenticated using (
 (audience='studio' and exists(select 1 from public.studio_admins a where a.user_id=(select auth.uid())))
 or (audience='client' and account_id=(select auth.uid()) and exists(select 1 from public.projects p where p.id=project_id and p.account_id=(select auth.uid())))
);
create policy notification_read_marker on public.studio_notifications for update to authenticated using (
 (audience='studio' and exists(select 1 from public.studio_admins a where a.user_id=(select auth.uid())))
 or (audience='client' and account_id=(select auth.uid()) and exists(select 1 from public.projects p where p.id=project_id and p.account_id=(select auth.uid())))
) with check (
 (audience='studio' and exists(select 1 from public.studio_admins a where a.user_id=(select auth.uid())))
 or (audience='client' and account_id=(select auth.uid()) and exists(select 1 from public.projects p where p.id=project_id and p.account_id=(select auth.uid())))
);

-- Only database event triggers and the reminder scheduler may create notices.
create or replace function studio_private.emit_notice(
 p_audience text,p_project uuid,p_kind text,p_key text,p_title text,p_message text,p_deadline date default null
) returns void language plpgsql security definer set search_path='' as $$
declare target uuid; allow_email boolean:=false;
begin
 if p_audience='studio' then allow_email:=true;
 else
   select p.account_id into target from public.projects p where p.id=p_project;
   if target is null or not exists(select 1 from auth.users u where u.id=target and u.email_confirmed_at is not null and not coalesce(u.is_anonymous,false)) then return; end if;
   select case when p_kind in ('deposit_due','balance_due') then pref.payment_reminders else pref.booking_updates end into allow_email
   from public.studio_notification_preferences pref where pref.account_id=target;
 end if;
 insert into public.studio_notifications(audience,account_id,project_id,kind,event_key,title,message,deadline,email_state,email_expires_at)
 values(p_audience,target,p_project,p_kind,p_key,p_title,p_message,p_deadline,case when allow_email is true then 'pending' else 'off' end,
 case when p_kind in ('deposit_due','balance_due') then now()+interval '1 day' else now()+interval '7 days' end)
 on conflict(audience,event_key) do nothing;
end $$;
revoke all on function studio_private.emit_notice(text,uuid,text,text,text,text,date) from public,anon,authenticated,service_role;
create or replace function studio_private.notify_project_event() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='INSERT' then
   if new.inquiry_origin='customer' then
     perform studio_private.emit_notice('studio',new.id,'inquiry','inquiry:'||new.id,'New customer inquiry','A customer submitted a new service inquiry. Review it in Studio.');
   end if;
   perform studio_private.emit_notice('client',new.id,'inquiry_received','received:'||new.id,'Inquiry received','Monse Media received your inquiry. Your requested date is not a reserved session.');
 elsif old.signed_at is null and new.signed_at is not null then
   perform studio_private.emit_notice('studio',new.id,'agreement_signed','signed:'||new.id,'Agreement signed','A linked client signed their existing agreement. Review the project in Studio.');
 elsif new.status is distinct from old.status and new.status in ('approved','more_info','declined','cancelled') then
   perform studio_private.emit_notice('client',new.id,'project_updated','project:'||new.id||':'||new.status||':'||clock_timestamp(),'Booking status updated','Open Client Space to review your latest booking status.');
 end if;
 return new;
end $$;
revoke all on function studio_private.notify_project_event() from public,anon,authenticated,service_role;
create trigger notify_project_event after insert or update of status,signed_at on public.projects for each row execute function studio_private.notify_project_event();

create or replace function studio_private.notify_request_event() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='INSERT' then
   perform studio_private.emit_notice('studio',new.project_id,'change_requested','request:'||new.id,'Client requests a change','Review a client’s requested date, add-ons or inspiration in Studio.');
 elsif new.status is distinct from old.status and new.status in ('accepted','declined') then
   perform studio_private.emit_notice('client',new.project_id,'change_reviewed','review:'||new.id,'Booking change reviewed','Monse Media reviewed your request. Check the reply and current booking status in Client Space.');
 end if;
 return new;
end $$;
revoke all on function studio_private.notify_request_event() from public,anon,authenticated,service_role;
create trigger notify_request_event after insert or update of status on public.studio_service_requests for each row execute function studio_private.notify_request_event();

create or replace function studio_private.notify_appointment_event() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status='confirmed' and (tg_op='INSERT' or old.status<>'confirmed') then
   perform studio_private.emit_notice('client',new.project_id,'date_confirmed','date:'||new.id||':'||new.revision,'Session confirmed','Your session has been confirmed. Check the latest date, time and location in Client Space.');
 elsif tg_op='UPDATE' and new.status='confirmed' and (new.starts_at is distinct from old.starts_at or new.location is distinct from old.location or new.timezone is distinct from old.timezone) then
   perform studio_private.emit_notice('client',new.project_id,'date_changed','date-change:'||new.id||':'||new.revision,'Session details updated','Review the updated session date, time or location in Client Space.');
 elsif tg_op='UPDATE' and new.status='cancelled' and old.status<>'cancelled' then
   perform studio_private.emit_notice('client',new.project_id,'date_cancelled','date-cancel:'||new.id||':'||new.revision,'Session cancelled','The scheduled session was cancelled. Review your booking or contact Monse Media about rescheduling.');
 end if;
 return new;
end $$;
revoke all on function studio_private.notify_appointment_event() from public,anon,authenticated,service_role;
create trigger notify_appointment_event after insert or update of status,starts_at,location,timezone on public.appointments for each row execute function studio_private.notify_appointment_event();

create or replace function studio_private.notify_quote_event() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.client_visible and new.total_cents is not null and new.stage<>'cancelled' and
  (tg_op='INSERT' or not old.client_visible or new.total_cents is distinct from old.total_cents or new.deposit_cents is distinct from old.deposit_cents or new.deposit_due is distinct from old.deposit_due or new.balance_due is distinct from old.balance_due) then
   perform studio_private.emit_notice('client',new.project_id,'quote_updated','quote:'||new.project_id||':'||new.updated_at,'Quote or payment schedule updated','Review the current quote, deposit and payment deadlines in Client Space.');
 end if;
 return new;
end $$;
revoke all on function studio_private.notify_quote_event() from public,anon,authenticated,service_role;
create trigger notify_quote_event after insert or update of total_cents,deposit_cents,deposit_due,balance_due,client_visible on public.project_production for each row execute function studio_private.notify_quote_event();

create or replace function studio_private.notify_payment_event() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.project_production pp where pp.project_id=new.project_id and pp.client_visible) then
  if tg_op='INSERT' and new.voided_at is null then
   perform studio_private.emit_notice('client',new.project_id,'payment_recorded','payment:'||new.id,'Payment record updated','Monse Media recorded a verified transaction. Review your payment history in Client Space.');
  elsif tg_op='UPDATE' and old.voided_at is null and new.voided_at is not null then
   perform studio_private.emit_notice('client',new.project_id,'payment_corrected','payment-void:'||new.id,'Payment record corrected','A payment record was corrected. This does not transfer money. Review your current balance with Monse Media.');
  end if;
 end if;
 return new;
end $$;
revoke all on function studio_private.notify_payment_event() from public,anon,authenticated,service_role;
create trigger notify_payment_event after insert or update of voided_at on public.project_payment_records for each row execute function studio_private.notify_payment_event();

-- Scheduler: a reminder 3 days before a configured deadline, on the due date,
-- and once 3 days overdue. No retroactive dump, no reminder when balance is satisfied.
create or replace function studio_private.prepare_payment_notices() returns integer language plpgsql security definer set search_path='' as $$
declare day_ct date:=(now() at time zone 'America/Chicago')::date; rec record; n integer:=0;
begin
 if extract(hour from now() at time zone 'America/Chicago')<9 then return 0; end if;
 for rec in
 select p.id, pp.client_visible,d.kind,d.deadline,d.required,coalesce(paid.amount,0) as paid
 from public.projects p join public.project_production pp on pp.project_id=p.id
 cross join lateral(values('deposit_due',pp.deposit_due,pp.deposit_cents),('balance_due',pp.balance_due,pp.total_cents)) d(kind,deadline,required)
 left join lateral(select sum(case when r.kind='payment' then r.amount_cents else -r.amount_cents end) amount from public.project_payment_records r where r.project_id=p.id and r.voided_at is null)paid on true
 where p.status not in ('declined','cancelled') and pp.stage<>'cancelled' and d.required>coalesce(paid.amount,0) and day_ct-d.deadline in (-3,0,3)
 loop
  perform studio_private.emit_notice('studio',rec.id,rec.kind,rec.kind||':'||rec.id||':'||rec.deadline||':'||day_ct,case when rec.kind='deposit_due' then 'Deposit deadline' else 'Balance deadline' end,'A client has an outstanding payment deadline. Review the current project balance.',rec.deadline);
  if rec.client_visible then
   perform studio_private.emit_notice('client',rec.id,rec.kind,rec.kind||':'||rec.id||':'||rec.deadline||':'||day_ct,case when rec.kind='deposit_due' then 'Deposit reminder' else 'Balance reminder' end,'Review your current verified balance and configured payment deadline in Client Space. If you have already paid, contact Monse Media for verification.',rec.deadline);
  end if;
  n:=n+1;
 end loop;
 return n;
end $$;
revoke all on function studio_private.prepare_payment_notices() from public,anon,authenticated,service_role;
grant usage on schema studio_private to service_role;
grant execute on function studio_private.prepare_payment_notices() to service_role;
create or replace function public.studio_prepare_payment_notices() returns integer language sql security invoker set search_path='' as $$ select studio_private.prepare_payment_notices() $$;
revoke all on function public.studio_prepare_payment_notices() from public,anon,authenticated,service_role;
grant execute on function public.studio_prepare_payment_notices() to service_role;

-- Re-check recipient, current project ownership, disclosure settings, consent and
-- outstanding amount before the existing SMTP worker sends a claimed email.
create or replace function studio_private.notice_email_context(p_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare n public.studio_notifications%rowtype; p public.projects%rowtype; plan public.project_production%rowtype; allowed boolean; paid bigint; lang text;
begin
 select * into n from public.studio_notifications where id=p_id and email_state='processing' and email_expires_at>now();
 if not found then return null; end if;
 if n.audience='studio' then return jsonb_build_object('audience','studio'); end if;
 select * into p from public.projects where id=n.project_id and account_id=n.account_id;
 if not found then return null; end if;
 if not exists(select 1 from auth.users u where u.id=n.account_id and u.email_confirmed_at is not null and not coalesce(u.is_anonymous,false) and u.deleted_at is null and (u.banned_until is null or u.banned_until<now())) then return null; end if;
 select case when n.kind in ('deposit_due','balance_due') then pref.payment_reminders else pref.booking_updates end into allowed from public.studio_notification_preferences pref where pref.account_id=n.account_id;
 if allowed is distinct from true then return null; end if;
 if n.kind in ('quote_updated','payment_recorded','payment_corrected','deposit_due','balance_due') then
   select * into plan from public.project_production where project_id=n.project_id and client_visible;
   if not found then return null; end if;
   if n.kind in ('deposit_due','balance_due') then
      if p.status in ('cancelled','declined') or plan.stage='cancelled' then return null; end if;
      select coalesce(sum(case when kind='payment' then amount_cents else -amount_cents end),0) into paid from public.project_payment_records where project_id=n.project_id and voided_at is null;
      if n.kind='deposit_due' and (plan.deposit_due is distinct from n.deadline or coalesce(plan.deposit_cents,0)<=paid) then return null; end if;
      if n.kind='balance_due' and (plan.balance_due is distinct from n.deadline or coalesce(plan.total_cents,0)<=paid) then return null; end if;
   end if;
 end if;
 if n.kind in ('date_confirmed','date_changed') and not exists(select 1 from public.appointments a where a.project_id=n.project_id and a.status='confirmed' and a.starts_at>now()) then return null; end if;
 select preferred_language into lang from public.client_profiles where account_id=n.account_id;
 return jsonb_build_object('audience','client','account_id',n.account_id,'language',coalesce(lang,'en'));
end $$;
revoke all on function studio_private.notice_email_context(uuid) from public,anon,authenticated,service_role;
grant execute on function studio_private.notice_email_context(uuid) to service_role;
create or replace function public.studio_notice_email_context(p_id uuid) returns jsonb language sql security invoker set search_path='' as $$ select studio_private.notice_email_context(p_id) $$;
revoke all on function public.studio_notice_email_context(uuid) from public,anon,authenticated,service_role;
grant execute on function public.studio_notice_email_context(uuid) to service_role;
