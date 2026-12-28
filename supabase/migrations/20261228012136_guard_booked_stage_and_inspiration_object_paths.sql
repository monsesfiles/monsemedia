-- Explicitly qualify the outer storage object name, and prevent manual stage changes from claiming an unpaid reservation.
alter policy service_inspiration_read on storage.objects using(bucket_id='service-inspiration' and exists(select 1 from public.studio_service_requests r join public.projects p on p.id=r.project_id where r.id::text=(storage.foldername(objects.name))[1] and (p.account_id=(select auth.uid()) or exists(select 1 from public.studio_admins a where a.user_id=(select auth.uid())))));
alter policy service_inspiration_upload on storage.objects with check(bucket_id='service-inspiration' and array_length(storage.foldername(objects.name),1)=1 and storage.filename(objects.name) ~ '^[1-5]$' and exists(select 1 from public.studio_service_requests r join public.projects p on p.id=r.project_id where r.id::text=(storage.foldername(objects.name))[1] and r.status='pending' and p.status not in ('cancelled','declined','delivered') and p.account_id=(select auth.uid())));
alter policy service_inspiration_cleanup on storage.objects using(bucket_id='service-inspiration' and exists(select 1 from public.studio_service_requests r join public.projects p on p.id=r.project_id where r.id::text=(storage.foldername(objects.name))[1] and r.status='pending' and p.account_id=(select auth.uid())));
create or replace function studio_private.submit_service_request(p_project uuid,p_token text,p_request uuid,p_payload jsonb)
 returns uuid language plpgsql security definer set search_path='' as $$
declare target uuid; via text; start_date date; end_date date; time_value time; selected text[]; note text; link text; existing public.studio_service_requests%rowtype;
begin
 if p_request is null or p_payload is null or jsonb_typeof(p_payload)<>'object' or octet_length(p_payload::text)>12000 then raise exception 'Check request details'; end if;
 if auth.uid() is null then
   if p_project is not null or p_token is null or p_token !~ '^[0-9a-f]{64}$' then raise exception 'Invitation unavailable' using errcode='42501'; end if;
   select c.project_id into target from public.studio_service_contacts c join public.projects p on p.id=c.project_id join public.project_production pp on pp.project_id=p.id
   where c.token_hash=encode(extensions.digest(p_token,'sha256'),'hex') and c.expires_at>now() and p.status not in ('cancelled','declined','delivered') and pp.stage not in ('cancelled','delivered');
   via:='invitation';
 else
   if p_token is not null or not exists(select 1 from auth.users u where u.id=auth.uid() and u.email_confirmed_at is not null and not coalesce(u.is_anonymous,false)) then raise exception 'Verified account required' using errcode='42501'; end if;
   select p.id into target from public.projects p where p.id=p_project and p.account_id=auth.uid() and p.status not in ('cancelled','declined','delivered');
   via:='account';
 end if;
 if target is null then raise exception 'Project unavailable for changes' using errcode='42501'; end if;
 perform 1 from public.projects p where p.id=target and p.status not in ('cancelled','declined','delivered') for update;
 if not found or exists(select 1 from public.project_production pp where pp.project_id=target and pp.stage in ('cancelled','delivered')) then raise exception 'Project unavailable for changes' using errcode='42501'; end if;
 if via='invitation' and not exists(select 1 from public.studio_service_contacts c where c.project_id=target and c.token_hash=encode(extensions.digest(p_token,'sha256'),'hex') and c.expires_at>now()) then raise exception 'Invitation unavailable' using errcode='42501'; end if;
 start_date:=nullif(p_payload->>'date_start','')::date; end_date:=nullif(p_payload->>'date_end','')::date;
 time_value:=nullif(p_payload->>'preferred_time','')::time;
 note:=coalesce(btrim(p_payload->>'notes'),''); link:=nullif(btrim(p_payload->>'pinterest'),'');
 if start_date is not null and start_date<(now() at time zone 'America/Chicago')::date then raise exception 'Choose today or a future date'; end if;
 if (end_date is not null and (start_date is null or end_date<start_date or end_date>start_date+366)) or (time_value is not null and start_date is null) then raise exception 'Check the preferred date range'; end if;
 if p_payload ? 'addons' and jsonb_typeof(p_payload->'addons')<>'array' then raise exception 'Choose valid add-ons'; end if;
 select coalesce(array_agg(distinct value order by value),'{}') into selected from jsonb_array_elements_text(coalesce(p_payload->'addons','[]'::jsonb));
 if cardinality(selected)>12 or exists(select 1 from unnest(selected) v where v not in ('Additional coverage','Additional location','Printed photos','USB delivery','Expedited delivery','Second photographer','Additional video','Extra revisions','Custom design','Other')) then raise exception 'Choose valid add-ons'; end if;
 if length(note)>3000 or length(link)>2048 or (link is not null and link !~* '^https://(([a-z0-9-]+[.])*pinterest[.]com|([a-z0-9-]+[.])*pinterest[.]co[.]uk|pin[.]it)(/|[?]|$)') then raise exception 'Check your notes or Pinterest link'; end if;
 if start_date is null and cardinality(selected)=0 and note='' and link is null then raise exception 'Enter at least one requested change'; end if;
 select * into existing from public.studio_service_requests where id=p_request;
 if found then
   if existing.project_id=target and existing.date_start is not distinct from start_date and existing.date_end is not distinct from end_date and existing.preferred_time is not distinct from time_value and existing.addons=selected and existing.notes=note and existing.pinterest is not distinct from link then return p_request; end if;
   raise exception 'Request ID already used'; end if;
 if (select count(*) from public.studio_service_requests where project_id=target and status='pending')>=10 or (select count(*) from public.studio_service_requests where project_id=target and created_at>now()-interval '1 day')>=20 or (select count(*) from public.studio_service_requests where project_id=target)>=100 then raise exception 'Request limit reached. Contact Monse Media.'; end if;
 insert into public.studio_service_requests(id,project_id,submitted_by,date_start,date_end,preferred_time,addons,notes,pinterest) values(p_request,target,via,start_date,end_date,time_value,selected,note,link);
 return p_request;
end $$;

create or replace function studio_private.guard_booked_stage() returns trigger language plpgsql security invoker set search_path='' as $$
declare paid bigint;
begin
 if new.stage<>'booked' then return new; end if;
 if tg_op='UPDATE' and old.stage='booked' then return new; end if;
 if new.deposit_cents is null or not exists(select 1 from public.appointments a where a.project_id=new.project_id and a.status='confirmed') then raise exception 'Confirm the session dates after verifying the required deposit to mark the project booked.'; end if;
 select coalesce(sum(case when kind='payment' then amount_cents else -amount_cents end),0) into paid from public.project_payment_records where project_id=new.project_id and voided_at is null;
 if paid<new.deposit_cents then raise exception 'Deposit not yet verified.'; end if;
 return new;
end $$;
revoke all on function studio_private.guard_booked_stage() from public,anon,authenticated;
create trigger guard_booked_stage before insert or update of stage on public.project_production for each row execute function studio_private.guard_booked_stage();