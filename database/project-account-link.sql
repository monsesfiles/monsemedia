-- Explicit one-time studio action for imported inquiries.
-- No existing projects or accounts are linked by this migration.
begin;
create schema if not exists studio_production_private;
revoke all on schema studio_production_private from public, anon, authenticated;
grant usage on schema studio_production_private to authenticated;
create function studio_production_private.link_verified_account(p_project uuid) returns text
language plpgsql security definer set search_path='' as $$
declare current_account uuid; project_email text; matches uuid[];
begin
  if auth.uid() is null or not exists(select 1 from public.studio_admins a where a.user_id=auth.uid()) then
    raise exception 'Studio access required' using errcode='42501';
  end if;
  select p.account_id,p.email into current_account,project_email from public.projects p where p.id=p_project for update;
  if not found then raise exception 'Project not found'; end if;
  if current_account is not null then return 'already_linked'; end if;
  select array_agg(u.id) into matches from auth.users u
   where lower(btrim(u.email))=lower(btrim(project_email))
     and u.email_confirmed_at is not null
     and coalesce(u.is_anonymous,false)=false
     and (u.banned_until is null or u.banned_until<=now())
     and not exists(select 1 from public.studio_admins a where a.user_id=u.id);
  if coalesce(cardinality(matches),0)<>1 then return 'no_verified_match'; end if;
  update public.projects set account_id=matches[1] where id=p_project and account_id is null;
  return 'linked';
end $$;
revoke all on function studio_production_private.link_verified_account(uuid) from public,anon,authenticated;
grant execute on function studio_production_private.link_verified_account(uuid) to authenticated;
create function public.studio_link_verified_project_account(p_project uuid) returns text
language sql security invoker set search_path='' as $$
  select studio_production_private.link_verified_account(p_project)
$$;
revoke all on function public.studio_link_verified_project_account(uuid) from public,anon,authenticated;
grant execute on function public.studio_link_verified_project_account(uuid) to authenticated;
commit;
