-- Gives the codes that the UN uses for another town (471 rows, and 7 that shared a row with an express hub) back to the UN, and puts express hubs at their country's capital.
-- Owner, 23 Dec 2026. Run after migration unl22_04_airports_column, in the DB lane, with a backup. Runs once (needs CODE_SRC CONFLICT).
-- <ID> = net.http_get of unl_recode.tsv (kept with the project files). R = our airport row and the UN code of its city
-- (empty: the UN has no code for that city), V = UN places, K = capital positions (GeoNames).
-- An airport joins the row of its city and is listed in AIRPORTS. Without a UN city, and for express hubs: own code with the digit 1,
-- which the UN never uses (DEDHL -> DEDH1). Undo: old values are in audit.change_log.
set local lock_timeout = '5s';
create temp table l on commit drop as
  select string_to_array(x, E'\t') as a from net._http_response r, string_to_table(r.content, E'\n') x where r.id = <ID> and x <> '';
create temp table r on commit drop as select a[2] old, nullif(a[3], '') new from l where a[1] = 'R';
create temp table v on commit drop as
  select a[2] code, a[3] name, nullif(a[4], '') name_local, nullif(a[5], '') sub, nullif(a[6], '') subname, a[7] f, nullif(a[8], '') st,
         nullif(a[9], '') dt, nullif(a[10], '')::float8 lat, nullif(a[11], '')::float8 lon, nullif(a[12], '') src, nullif(a[13], '') tz
    from l where a[1] = 'V';
create temp table k on commit drop as select a[2] cc, a[4]::float8 lat, a[5]::float8 lon from l where a[1] = 'K';
create unique index on r (old); create unique index on v (code); create unique index on k (cc);
update v set lat = null, lon = null, src = null where code = 'CNLIJ'; -- the open source places it in another province

-- c = our rows as they are now
create temp table c on commit drop as
  select u.*, case when u.unl_type = 'Express hub' then null else r.new end new_code,
         coalesce(case when u.unl_type = 'Express hub' then null else r.new end, left(u.unl_code, 4) || '1') to_code
    from md.unl u left join r on r.old = u.unl_code
   where u.code_src = 'CONFLICT';
do $$
declare n int;
begin
  select count(*) into n from c;
  if n <> 471 then raise exception '% rows with CODE_SRC CONFLICT, not 471', n; end if;
  if exists (select 1 from c left join v on v.code = c.unl_code where v.code is null) then raise exception 'a UN place is missing in the file'; end if;
  if exists (select 1 from c where unl_type <> 'Express hub' and unl_code not in (select old from r)) then raise exception 'an airport is missing in the file'; end if;
  if exists (select 1 from c where new_code is null group by to_code having count(*) > 1)
     or exists (select 1 from c join md.unl u on u.unl_code = c.to_code where c.new_code is null) then raise exception 'an own code is not unique'; end if;
end $$;

-- 1. Rows that keep a place of their own, under an own code.
insert into md.unl
select (jsonb_populate_record(null::md.unl, to_jsonb(c) || jsonb_build_object('row_key', c.to_code, 'unl_code', c.to_code, 'code_src', 'LOCAL', 'updated_at', now()))).*
  from c where new_code is null;

-- 2. The UN's own town under each of the 471 codes, and the UN cities that the list did not have.
create temp table n on commit drop as
  select v.*, left(code, 2) cc, substr(f, 1, 1) = '1' f1, substr(f, 2, 1) = '2' f2, substr(f, 3, 1) = '3' f3, substr(f, 4, 1) = '4' f4,
         substr(f, 5, 1) = '5' f5, substr(f, 6, 1) = '6' f6, substr(f, 7, 1) = '7' f7, substr(f, 8, 1) = 'B' f8,
         code in ('USXSD') sea
    from v where code in (select unl_code from c) or (code in (select to_code from c) and code not in (select unl_code from md.unl));
insert into md.unl as m
      (tenant_id, row_key, unl_code, unl_name, name_local, cnt_code, cnt_name, sub_code, sub_name, lat, lon, time_zone, extra,
       seaport, waterway, airport, dryport, multimodal, cross_border, rail_terminal, road_terminal, postal_centre, fixed_transport, unl_type,
       un_function, un_status, un_date, code_src, fcl, lcl, cns, afr, mmt, ftl, rfc,
       ach, daf, dex, dbb, dct, dlt, jmb, t45, fex, obc, pip, diw, iwt, prj, sar, cpu, hnd, pst, drl, rfw, rlw, drf, frf, ltl, bbk, blk, rro,
       active, assigned_tenants, assigned_departments, updated_at)
select 'a1000000-0000-0000-0000-000000000001', n.code, n.code, n.name, n.name_local, n.cc, cn.cnt_name, n.sub, n.subname, n.lat, n.lon, n.tz,
       case when n.src <> 'UN' then jsonb_build_object('coord_src', n.src) end,
       f1 and sea, f1 and not sea, f4, f6, f6, f8, f2, f3, f5, f7,
       coalesce(nullif(concat_ws('; ', case when f4 then 'Airport' end, case when f8 then 'Border crossing' end, case when f7 then 'Fixed transport' end,
                                 case when f6 then 'ICD / multimodal' end, case when f1 then case when sea then 'Seaport' else 'River / lake port' end end), ''), 'Inland place'),
       n.f, n.st, n.dt, 'UN', f1, f1, f1, f4, f6, f3 and f6, f2 and f6,
       false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false,
       false, false, false, false, false, false, false, true, '{}', '{}', now()
  from n left join md.cnt cn on cn.cnt_code = n.cc
on conflict (tenant_id, row_key) do update set
       unl_name = excluded.unl_name, name_local = excluded.name_local, sub_code = excluded.sub_code, sub_name = excluded.sub_name,
       lat = excluded.lat, lon = excluded.lon, time_zone = excluded.time_zone, extra = excluded.extra, map_rank = null,
       seaport = excluded.seaport, waterway = excluded.waterway, airport = excluded.airport, dryport = excluded.dryport,
       multimodal = excluded.multimodal, cross_border = excluded.cross_border, rail_terminal = excluded.rail_terminal,
       road_terminal = excluded.road_terminal, postal_centre = excluded.postal_centre, fixed_transport = excluded.fixed_transport,
       unl_type = excluded.unl_type, un_function = excluded.un_function, un_status = excluded.un_status, un_date = excluded.un_date,
       code_src = 'UN', iata = null, icao = null, elevation_m = null, airport_size = null,
       wpi_no = null, port_size = null, harbor_type = null, container_terminal = null, ro_ro_terminal = null, pilot_required = null,
       fcl = excluded.fcl, lcl = excluded.lcl, cns = excluded.cns, afr = excluded.afr, mmt = excluded.mmt, ftl = excluded.ftl, rfc = excluded.rfc,
       fex = false, updated_at = now();

-- 2b. Seven UN towns that carried an express hub on the same row: the hub gets a row of its own, the town its UN name.
create temp table h on commit drop as
  select u.unl_code code, left(u.unl_code, 4) || '1' own, u.cnt_code cc, v.name,
         case substr(u.unl_code, 3) when 'DHL' then 'DHL Express ' when 'UPS' then 'UPS Express ' when 'FDX' then 'FedEx Express '
              when 'JNT' then 'J&T Express ' when 'ARX' then 'Aramex ' end || cn.cnt_name hub
    from md.unl u join v on v.code = u.unl_code join md.cnt cn on cn.cnt_code = u.cnt_code
   where u.unl_type like '%Express hub%;%' or u.unl_type like '%;%Express hub%';
insert into md.unl
select (jsonb_populate_record(d, jsonb_build_object('row_key', h.own, 'unl_code', h.own, 'unl_name', h.hub, 'cnt_code', h.cc, 'cnt_name', cn.cnt_name,
                                                    'time_zone', null, 'extra', null, 'updated_at', now()))).*
  from h join md.cnt cn on cn.cnt_code = h.cc cross join md.unl d where d.unl_code = 'DEDH1';
update md.unl u
   set unl_name = h.name, fex = false, airport = u.unl_type ~ 'Airport',
       unl_type = array_to_string(array_remove(string_to_array(u.unl_type, '; '), 'Express hub'), '; '), updated_at = now()
  from h where u.unl_code = h.code;

-- 3. The airports join the row of their city. A city row that carried the name of one airport gets the name of the city.
create temp table t on commit drop as
  with own as ( -- the airport the city row already had
    select u.unl_code code, u.iata, coalesce(case when u.unl_name ~* '(airport|airfield|airpark|air force base|air station|heliport|seaplane base|\mfield\M)' then u.unl_name end, i.name) nm
      from md.unl u
      left join lateral (select name from intel.airports x where x.iata_code = u.iata and x.country_code = u.cnt_code
                          order by case airport_type when 'large_airport' then 1 when 'medium_airport' then 2 else 3 end limit 1) i on true
     where u.unl_code in (select new_code from c) and u.iata is not null and u.airport
       and not exists (select 1 from c where c.new_code = u.unl_code and c.iata = u.iata)),
  a as (select code, iata, nm, 0 o from own where nm is not null
        union all
        select new_code, iata, unl_name, case airport_size when 'Large' then 1 when 'Medium' then 2 else 3 end from c where new_code is not null)
  select code, string_agg(coalesce(iata || ' ', '') || nm, '; ' order by o, iata) airports, count(*) filter (where o > 0) n from a group by code;
create temp table one on commit drop as
  select c.* from c join t on t.code = c.new_code where t.n = 1 and c.unl_type = 'Airport';
update md.unl u
   set airports = t.airports, airport = true, afr = true,
       unl_name = case when u.unl_name ~* '(airport|airfield|airpark|air force base|air station|heliport|seaplane base|\mfield\M)' then v.name else u.unl_name end,
       name_local = coalesce(u.name_local, v.name_local),
       unl_type = case when u.unl_type ~ '(Airport|Heliport|Seaplane base)' then u.unl_type
                       when u.unl_type = 'Inland place' or u.unl_type is null then 'Airport'
                       else 'Airport; ' || u.unl_type end,
       iata = coalesce(u.iata, o.iata), icao = case when u.iata is null then coalesce(u.icao, o.icao) else u.icao end,
       elevation_m = case when u.iata is null then coalesce(u.elevation_m, o.elevation_m) else u.elevation_m end,
       airport_size = case when u.iata is null then coalesce(u.airport_size, o.airport_size) else u.airport_size end,
       updated_at = now()
  from t join v on v.code = t.code left join one o on o.new_code = t.code
 where u.unl_code = t.code;

-- 4. Express hubs stand for a whole country: position of its capital.
update md.unl u
   set lat = k.lat, lon = k.lon, extra = coalesce(u.extra, '{}') || '{"coord_src": "CAPITAL"}', updated_at = now(),
       time_zone = coalesce(u.time_zone, cu.time_zone)
  from k left join md.cnt cn on cn.cnt_code = k.cc left join md.unl cu on cu.unl_code = cn.capital_unl
 where k.cc = u.cnt_code and u.unl_type = 'Express hub';

-- 5. Partner records that name one of the old codes as port of loading follow it.
update core.organization_partner_roles p
   set details = jsonb_set(p.details, '{POL_CODE}', to_jsonb(c.to_code))
  from (select unl_code, to_code from c union all select code, own from h) c
 where p.details ->> 'POL_CODE' = c.unl_code and c.to_code <> c.unl_code;
