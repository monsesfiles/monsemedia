-- Direct portfolio uploads share the existing public manifest and private optimized-image storage.
alter table public.portfolio_photo_sources drop constraint portfolio_photo_sources_source_type_check,
 add constraint portfolio_photo_sources_source_type_check check(source_type in ('delivery','project','upload'));
alter table public.portfolio_photos drop constraint portfolio_photos_category_check,
 add constraint portfolio_photos_category_check check(category in ('all','photography','videography','graphic-design','web-design'));
alter table public.portfolio_category_slots drop constraint portfolio_category_slots_category_check,
 add constraint portfolio_category_slots_category_check check(category in ('all','photography','videography','graphic-design','web-design'));
insert into public.portfolio_category_slots(category,base_slots,capacity) values('all',30,30);
create function public.studio_extend_portfolio(p_category text,p_count integer)
returns integer language plpgsql security invoker set search_path='' as $$
declare result integer;
begin
 if not exists(select 1 from public.studio_admins a where a.user_id=(select auth.uid())) then raise exception 'Administrator access required' using errcode='42501'; end if;
 if p_count is null or p_count not between 1 and 100 then raise exception 'Add between 1 and 100 slots at a time'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('monse:portfolio-positions',0));
 update public.portfolio_category_slots c
 set capacity=greatest(c.capacity,coalesce((select max(p.position) from public.portfolio_photos p where p.category=c.category),0))+p_count
 where c.category=p_category returning c.capacity into result;
 if result is null then raise exception 'Unknown portfolio category'; end if;
 if result>10000 then raise exception 'Portfolio slot limit reached'; end if;
 return result;
end $$;
revoke all on function public.studio_extend_portfolio(text,integer) from public,anon,authenticated;
grant execute on function public.studio_extend_portfolio(text,integer) to authenticated;
create function public.studio_replace_portfolio_slot(p_id uuid,p_category text,p_position integer,p_expected uuid)
returns uuid language plpgsql security invoker set search_path='' as $$
declare existing uuid; prior_source text; prior_gallery uuid; capacity integer;
begin
 if not exists(select 1 from public.studio_admins a where a.user_id=(select auth.uid())) then raise exception 'Administrator access required' using errcode='42501'; end if;
 if p_id is null or p_position is null or p_position not between 1 and 10000 then raise exception 'Choose a valid portfolio position'; end if;
 if p_expected is not null then
   select source_type,gallery_id into prior_source,prior_gallery from public.portfolio_photo_sources where id=p_expected;
   if prior_source in ('delivery','project') then
     perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(prior_source||':'||prior_gallery::text,0));
   end if;
 end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('monse:portfolio-positions',0));
 select c.capacity into capacity from public.portfolio_category_slots c where c.category=p_category;
 if capacity is null then raise exception 'Unknown portfolio category'; end if;
 select p.id into existing from public.portfolio_photos p where p.category=p_category and p.position=p_position;
 if existing is distinct from p_expected then raise exception 'This position has changed. Refresh and try again'; end if;
 if existing is null and p_position>capacity then raise exception 'Add more slots first'; end if;
 if not exists(select 1 from storage.objects o where o.bucket_id='portfolio-media' and o.name=p_id::text||'.jpg') then raise exception 'Upload the new photo first'; end if;
 if existing is not null then
   -- Only the public placement/source association is removed. Original client files and old media are untouched.
   delete from public.portfolio_photo_sources where id=existing;
 end if;
 insert into public.portfolio_photo_sources(id,source_type,gallery_id,file_id,slot) values(p_id,'upload',p_id,p_id,1);
 insert into public.portfolio_photos(id,category,position) values(p_id,p_category,p_position);
 return p_id;
end $$;
revoke all on function public.studio_replace_portfolio_slot(uuid,text,integer,uuid) from public,anon,authenticated;
grant execute on function public.studio_replace_portfolio_slot(uuid,text,integer,uuid) to authenticated;