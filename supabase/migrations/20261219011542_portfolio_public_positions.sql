-- Public position is separate from the private gallery's 20-photo selection limit.
alter table public.portfolio_photos add column position integer;
with ranked as (select id,row_number() over(partition by category order by created_at,id)::integer as n from public.portfolio_photos)
update public.portfolio_photos p set position=r.n from ranked r where p.id=r.id;
alter table public.portfolio_photos alter column position set not null,
 add constraint portfolio_photos_position_range check (position between 1 and 10000),
 add constraint portfolio_photos_category_position_key unique(category,position) deferrable initially immediate;
create function public.portfolio_assign_position() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('monse:portfolio-positions',0));
 if new.position is null then
   select n into new.position from pg_catalog.generate_series(1,10000) n
   where not exists(select 1 from public.portfolio_photos p where p.category=new.category and p.position=n and p.id<>new.id)
   order by n limit 1;
   if new.position is null then raise exception 'No open portfolio positions'; end if;
 end if;
 return new;
end $$;
revoke all on function public.portfolio_assign_position() from public,anon,authenticated;
create trigger portfolio_assign_position before insert or update of category,position on public.portfolio_photos
for each row execute function public.portfolio_assign_position();
create or replace function public.studio_move_portfolio_gallery(p_source text,p_gallery uuid,p_category text)
returns void language plpgsql security invoker set search_path='' as $$
declare item record;
begin
 if not exists(select 1 from public.studio_admins a where a.user_id=(select auth.uid())) then raise exception 'Administrator access required' using errcode='42501'; end if;
 if p_category not in ('photography','videography','graphic-design','web-design') or p_category is null then raise exception 'Choose a portfolio category'; end if;
 if p_source not in ('delivery','project') or p_source is null then raise exception 'Invalid gallery source'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_source||':'||p_gallery::text,0));
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('monse:portfolio-positions',0));
 for item in select p.id from public.portfolio_photos p join public.portfolio_photo_sources s on p.id=s.id where s.source_type=p_source and s.gallery_id=p_gallery and p.category<>p_category order by p.position loop
   update public.portfolio_photos set category=p_category,position=null where id=item.id;
 end loop;
 if p_source='delivery' then update public.delivery_galleries set portfolio_category=p_category where id=p_gallery; end if;
end $$;
create function public.studio_add_portfolio_photo_at(p_id uuid,p_source text,p_gallery uuid,p_file uuid,p_category text,p_position integer)
returns smallint language plpgsql security invoker set search_path='' as $$
declare v_slot smallint;
begin
 if p_position is null or p_position not between 1 and 10000 then raise exception 'Choose a valid portfolio position'; end if;
 v_slot:=public.studio_add_portfolio_photo(p_id,p_source,p_gallery,p_file,p_category);
 update public.portfolio_photos set position=p_position where id=p_id;
 return v_slot;
end $$;
revoke all on function public.studio_add_portfolio_photo_at(uuid,text,uuid,uuid,text,integer) from public,anon,authenticated;
grant execute on function public.studio_add_portfolio_photo_at(uuid,text,uuid,uuid,text,integer) to authenticated;
create function public.studio_place_portfolio_gallery(p_source text,p_gallery uuid,p_category text,p_placements jsonb)
returns void language plpgsql security invoker set search_path='' as $$
declare expected integer; received integer; positions integer; ids integer; valid integer;
begin
 if not exists(select 1 from public.studio_admins a where a.user_id=(select auth.uid())) then raise exception 'Administrator access required' using errcode='42501'; end if;
 if p_category not in ('photography','videography','graphic-design','web-design') or p_category is null then raise exception 'Choose a portfolio category'; end if;
 if p_source not in ('delivery','project') or p_source is null or p_gallery is null then raise exception 'Invalid gallery source'; end if;
 if p_placements is null or pg_catalog.jsonb_typeof(p_placements)<>'array' then raise exception 'Invalid photo placements'; end if;
 if pg_catalog.jsonb_array_length(p_placements)>20 then raise exception 'Too many placements'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_source||':'||p_gallery::text,0));
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('monse:portfolio-positions',0));
 select count(*) into expected from public.portfolio_photo_sources s join public.portfolio_photos p on p.id=s.id where s.source_type=p_source and s.gallery_id=p_gallery;
 select count(*),count(distinct t.position),count(distinct t.id),count(*) filter(where t.position between 1 and 10000 and exists(select 1 from public.portfolio_photo_sources s join public.portfolio_photos p on p.id=s.id where s.id=t.id and s.source_type=p_source and s.gallery_id=p_gallery))
 into received,positions,ids,valid from pg_catalog.jsonb_to_recordset(p_placements) as t(id uuid,position integer);
 if received<>expected or positions<>expected or ids<>expected or valid<>expected then raise exception 'Gallery selections changed or positions are invalid. Refresh and try again'; end if;
 set constraints public.portfolio_photos_category_position_key deferred;
 update public.portfolio_photos p set category=p_category,position=t.position from pg_catalog.jsonb_to_recordset(p_placements) as t(id uuid,position integer) where p.id=t.id;
 set constraints public.portfolio_photos_category_position_key immediate;
 if p_source='delivery' then update public.delivery_galleries set portfolio_category=p_category where id=p_gallery; end if;
end $$;
revoke all on function public.studio_place_portfolio_gallery(text,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.studio_place_portfolio_gallery(text,uuid,text,jsonb) to authenticated;