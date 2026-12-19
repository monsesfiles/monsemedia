-- A published gallery reserves 20 portfolio positions in its chosen category.
alter table public.projects add column portfolio_category text
 check (portfolio_category in ('photography','videography','graphic-design','web-design'));
create function public.portfolio_service_category(p_service text) returns text language sql immutable security invoker set search_path='' as $$
 select case when lower(coalesce(p_service,''))~'video|film' then 'videography' when lower(coalesce(p_service,''))~'graphic|brand' then 'graphic-design' when lower(coalesce(p_service,''))~'web' then 'web-design' else 'photography' end
$$;
revoke all on function public.portfolio_service_category(text) from public,anon,authenticated;
grant execute on function public.portfolio_service_category(text) to authenticated,service_role;
create table public.portfolio_category_slots (
 category text primary key check(category in ('photography','videography','graphic-design','web-design')),
 base_slots integer not null check(base_slots>0),
 capacity integer not null check(capacity>=base_slots)
);
alter table public.portfolio_category_slots enable row level security;
revoke all on public.portfolio_category_slots from public,anon,authenticated;
grant select on public.portfolio_category_slots to anon,authenticated;
grant update on public.portfolio_category_slots to authenticated,service_role;
grant select on public.portfolio_category_slots to service_role;
create policy portfolio_capacity_public on public.portfolio_category_slots for select to anon,authenticated using (true);
create policy portfolio_capacity_admin on public.portfolio_category_slots for update to authenticated
 using (exists(select 1 from public.studio_admins a where a.user_id=(select auth.uid())))
 with check (exists(select 1 from public.studio_admins a where a.user_id=(select auth.uid())));
insert into public.portfolio_category_slots(category,base_slots,capacity)
select c.category,c.base_slots,c.base_slots+20*((select count(*) from public.delivery_galleries g where g.published and g.portfolio_category=c.category)+(select count(*) from public.projects p where p.published and p.signed_at is not null and coalesce(p.portfolio_category,public.portfolio_service_category(p.service))=c.category))::integer
from (values('photography',30),('videography',10),('graphic-design',10),('web-design',10)) c(category,base_slots);
create function public.sync_portfolio_category_slots() returns trigger language plpgsql security invoker set search_path='' as $$
declare before_cat text; after_cat text;
begin
 if TG_OP<>'INSERT' and old.published then
   if TG_TABLE_NAME='projects' then
     if old.signed_at is not null then before_cat:=coalesce(old.portfolio_category,public.portfolio_service_category(old.service)); end if;
   else before_cat:=old.portfolio_category; end if;
 end if;
 if TG_OP<>'DELETE' and new.published then
   if TG_TABLE_NAME='projects' then
     if new.signed_at is not null then after_cat:=coalesce(new.portfolio_category,public.portfolio_service_category(new.service)); end if;
   else after_cat:=new.portfolio_category; end if;
 end if;
 if before_cat is distinct from after_cat then
   perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('monse:portfolio-category-capacity',0));
   if before_cat is not null then update public.portfolio_category_slots set capacity=greatest(base_slots,capacity-20) where category=before_cat; end if;
   if after_cat is not null then update public.portfolio_category_slots set capacity=capacity+20 where category=after_cat; end if;
 end if;
 return null;
end $$;
revoke all on function public.sync_portfolio_category_slots() from public,anon,authenticated;
create trigger portfolio_capacity_delivery after insert or update or delete on public.delivery_galleries for each row execute function public.sync_portfolio_category_slots();
create trigger portfolio_capacity_project after insert or update or delete on public.projects for each row execute function public.sync_portfolio_category_slots();
CREATE OR REPLACE FUNCTION public.studio_place_portfolio_gallery(p_source text, p_gallery uuid, p_category text, p_placements jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
 if p_source='delivery' then update public.delivery_galleries set portfolio_category=p_category where id=p_gallery;
 else update public.projects set portfolio_category=p_category where id=p_gallery; end if;
end $function$
;