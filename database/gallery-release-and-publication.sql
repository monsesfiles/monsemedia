-- Additive, opt-in direct-gallery payment release and recorded publication permission.
-- Existing sources remain legacy; new galleries / projects require recorded approval.
begin;
alter table public.delivery_galleries
 add column payment_project_id uuid references public.project_production(project_id) on delete restrict,
 add column portfolio_permission text not null default 'legacy' check (portfolio_permission in ('legacy','pending','approved','private'));
alter table public.projects
 add column portfolio_permission text not null default 'legacy' check (portfolio_permission in ('legacy','pending','approved','private'));
alter table public.delivery_galleries alter column portfolio_permission set default 'pending';
alter table public.projects alter column portfolio_permission set default 'pending';

-- Optional owner-entered payment instructions. Never collect payment credentials.
alter table public.project_production
 add column payment_method text check (payment_method is null or payment_method in ('cash','check','cash_app','paypal','zelle','chime','onepay','other')),
 add column payment_url text check (payment_url is null or
   (length(payment_url)<=500 and payment_method is not null and (
      (payment_method='cash_app' and payment_url ~ '^https://cash[.]app/[$][A-Za-z0-9_]+/?$')
      or (payment_method='paypal' and payment_url ~ '^https://(paypal[.]me|www[.]paypal[.]com|paypal[.]com)/[A-Za-z0-9/_-]+/?$')
   ))),
 add column payment_note text check (payment_note is null or length(payment_note)<=500);
grant insert(payment_method,payment_url,payment_note), update(payment_method,payment_url,payment_note) on public.project_production to authenticated;
-- Legacy projects are not altered. New records cannot bypass the pending default.
create function studio_private.check_gallery_portfolio_permission() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='INSERT' then
   if new.portfolio_permission <> 'pending' then raise exception 'New galleries require separate publication approval'; end if;
   return new;
 end if;
 if new.portfolio_permission is distinct from old.portfolio_permission then
   if new.portfolio_permission='legacy' then raise exception 'Legacy publication status cannot be restored'; end if;
   if new.portfolio_permission in ('pending','private') and exists(
     select 1 from public.portfolio_photo_sources s
     where s.gallery_id=new.id and s.source_type=tg_argv[0])
   then raise exception 'Remove the existing public portfolio copies first'; end if;
 end if;
 return new;
end $$;
revoke all on function studio_private.check_gallery_portfolio_permission() from public,anon,authenticated;
create trigger delivery_portfolio_permission_guard before insert or update of portfolio_permission on public.delivery_galleries
 for each row execute function studio_private.check_gallery_portfolio_permission('delivery');
create trigger project_portfolio_permission_guard before insert or update of portfolio_permission on public.projects
 for each row execute function studio_private.check_gallery_portfolio_permission('project');

create function studio_private.guard_portfolio_source_permission() returns trigger
language plpgsql security invoker set search_path='' as $$
declare v_permission text;
begin
 if new.source_type='delivery' then
  select portfolio_permission into v_permission from public.delivery_galleries where id=new.gallery_id for share;
 elsif new.source_type='project' then
  select portfolio_permission into v_permission from public.projects where id=new.gallery_id for share;
 elsif new.source_type='upload' then return new; -- independent, owner-selected uploads retain their existing workflow
 else raise exception 'Unknown portfolio source';
 end if;
 if v_permission is null or v_permission not in ('legacy','approved') then
   raise exception 'Separate publication approval is required before featuring this gallery';
 end if;
 return new;
end $$;
revoke all on function studio_private.guard_portfolio_source_permission() from public,anon,authenticated;
create trigger portfolio_source_permission before insert or update of source_type,gallery_id on public.portfolio_photo_sources
 for each row execute function studio_private.guard_portfolio_source_permission();

-- A payment requirement can only be assigned to an unpublished gallery and the exact
-- linked project must have the same client email. No automatic emails for gated drafts.
create function studio_private.guard_delivery_payment_project() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='UPDATE' then
  if new.payment_project_id is distinct from old.payment_project_id
     and (old.published or old.token_hash is not null or old.auto_upload_ids is not null)
  then raise exception 'Unpublish and finish or cancel the existing upload before changing release settings'; end if;
 end if;
 if new.payment_project_id is not null then
  if new.auto_upload_ids is not null then raise exception 'Payment-gated galleries use manual invitations'; end if;
  if not exists(select 1 from public.project_production pp join public.projects p on p.id=pp.project_id
      join public.delivery_clients c on c.id=new.client_id and c.email=lower(btrim(p.email))
      where pp.project_id=new.payment_project_id
      and (p.account_id is null or c.account_id is null or p.account_id=c.account_id))
    then raise exception 'Select a tracked project that belongs to this client'; end if;
 end if;
 return new;
end $$;
revoke all on function studio_private.guard_delivery_payment_project() from public,anon,authenticated;
create trigger delivery_payment_project_guard before insert or update of payment_project_id,client_id,auto_upload_ids on public.delivery_galleries
 for each row execute function studio_private.guard_delivery_payment_project();

-- Invoked only by the service role after checking gallery authorization.
-- Sum actual confirmed ledger entries (subtract refunds; ignore voids), not a browser flag.
create function public.delivery_release_allowed(p_gallery uuid) returns boolean
language sql stable security invoker set search_path='' as $$
 select coalesce((
  select case when g.payment_project_id is null then true else exists(
    select 1 from public.project_production pp join public.projects p on p.id=pp.project_id
    join public.delivery_clients c on c.id=g.client_id and c.email=lower(btrim(p.email))
    where pp.project_id=g.payment_project_id and pp.total_cents is not null and pp.stage<>'cancelled'
      and (p.account_id is null or c.account_id is null or p.account_id=c.account_id)
      and coalesce((select sum(case when r.kind='refund' then -r.amount_cents::bigint else r.amount_cents::bigint end)
          from public.project_payment_records r where r.project_id=pp.project_id and r.voided_at is null),0)>=pp.total_cents
  ) end from public.delivery_galleries g where g.id=p_gallery
 ),false);
$$;
revoke all on function public.delivery_release_allowed(uuid) from public,anon,authenticated;
grant select(id,email,account_id) on public.projects to service_role;
grant select(project_id,total_cents,stage) on public.project_production to service_role;
grant select(project_id,kind,amount_cents,voided_at) on public.project_payment_records to service_role;
grant execute on function public.delivery_release_allowed(uuid) to service_role;
commit;
