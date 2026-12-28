-- The existing public invoker wrapper needs schema USAGE for authenticated callers;
-- all unrelated private functions retain their revoked EXECUTE privileges.
grant usage on schema studio_private to authenticated;
create or replace function studio_private.studio_sign_contract(p_project uuid,p_name text,p_agree boolean,p_contract text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not exists(select 1 from auth.users u where u.id=auth.uid() and u.email_confirmed_at is not null and not coalesce(u.is_anonymous,false))
   or p_agree is distinct from true or p_name is null or length(trim(p_name)) not between 3 and 200
 then raise exception 'Verified account and valid signature required'; end if;
 update public.projects set signed_name=trim(p_name),signed_at=now(),signature_contract_text=contract_text,status='signed'
 where id=p_project and account_id=auth.uid() and status='approved' and signed_at is null and contract_text is not null and contract_text=p_contract;
 if not found then raise exception 'Agreement unavailable or changed'; end if;
 return true;
end $$;
revoke all on function studio_private.studio_sign_contract(uuid,text,boolean,text) from public,anon;
grant execute on function studio_private.studio_sign_contract(uuid,text,boolean,text) to authenticated;