-- My MAP asks for the place of every facility. The search in md.unl ran each time, also for a facility that has its own coordinates,
-- and read all 41,000 places. Now it runs only without coordinates, and by the code or the country of the facility. The answers are the same.
create or replace function ops.fn_facility_place(p_site uuid)
 returns table(code text, name text, kind text, lat double precision, lon double precision)
 language sql
 stable
 set search_path to ''
as $function$
  select l.site_id::text, concat_ws(' · ', coalesce(nullif(l.name_en, ''), l.name_ar), coalesce(o.legal_name_en, o.legal_name_ar)),
    case when l.site_type = 'FZN' then 'ZONE' when l.site_type = 'FAC' then 'FACTORY' when l.site_type = 'WHS' then 'WAREHOUSE' when l.site_type is null then 'SITE' else 'OFFICE' end,
    coalesce(l.geo[1], p.lat), coalesce(l.geo[0], p.lon)
  from core.org_locations l left join core.organizations o on o.org_uid = l.org_uid
  left join lateral (
    select min(t.lat) as lat, min(t.lon) as lon from (
      select u.lat, u.lon from md.unl u
      where l.geo is null and u.unl_code = l.loc_code
        and u.lat is not null and u.lon is not null and not coalesce(u.seaport, false) and not coalesce(u.airport, false)
      union all
      select u.lat, u.lon from md.unl u
      where l.geo is null and l.loc_code is null and u.cnt_code = l.country_code and lower(u.unl_name) = lower(trim(l.city_name))
        and u.lat is not null and u.lon is not null and not coalesce(u.seaport, false) and not coalesce(u.airport, false)) t
    having count(*) = 1) p on true
  where l.site_id = p_site
$function$;

select public.fn_app_change_note('My MAP', 'My MAP opens faster: the place of a facility with coordinates is no longer searched in the list of all places. Before, the map with every organization could end with "This took too long".');
