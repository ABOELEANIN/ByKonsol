-- UN/LOCODE list (md.unl, Master Data list UNL): extra columns, owner 22 Dec 2026.
-- Data: supabase/sql/unl22/02_load.sql. Sources: UN/LOCODE (UNECE), OurAirports, World Port Index (NGA Pub. 150).
set local lock_timeout = '3s';
alter table md.unl
  add column if not exists name_local text,
  add column if not exists sub_code text,
  add column if not exists sub_name text,
  add column if not exists time_zone text,
  add column if not exists rail_terminal boolean,
  add column if not exists road_terminal boolean,
  add column if not exists postal_centre boolean,
  add column if not exists fixed_transport boolean,
  add column if not exists un_function text,
  add column if not exists un_status text,
  add column if not exists un_date text,
  add column if not exists code_src text,
  add column if not exists icao text,
  add column if not exists elevation_m numeric,
  add column if not exists airport_size text,
  add column if not exists wpi_no text,
  add column if not exists port_size text,
  add column if not exists harbor_type text,
  add column if not exists container_terminal boolean,
  add column if not exists ro_ro_terminal boolean,
  add column if not exists pilot_required boolean;

comment on column md.unl.name_local is 'Name with its own letters and accents, only where it differs from UNL_NAME';
comment on column md.unl.sub_code is 'State, governorate or province: ISO 3166-2 code (UN/LOCODE)';
comment on column md.unl.sub_name is 'Name of the state, governorate or province';
comment on column md.unl.lon is 'Longitude, same source as lat';
comment on column md.unl.time_zone is 'IANA time zone, from the coordinates; from the country or province where there are none';
comment on column md.unl.rail_terminal is 'UN/LOCODE function 2: rail terminal';
comment on column md.unl.road_terminal is 'UN/LOCODE function 3: road terminal';
comment on column md.unl.postal_centre is 'UN/LOCODE function 5: international mail processing centre';
comment on column md.unl.fixed_transport is 'UN/LOCODE function 7: fixed installation, such as an oil terminal or pipeline';
comment on column md.unl.un_function is 'UN/LOCODE function text as published, one position per function';
comment on column md.unl.un_status is 'UN/LOCODE approval status, such as AI or RL; XX and QQ are doubtful entries';
comment on column md.unl.un_date is 'Year and month of the UN/LOCODE entry (YYYY-MM)';
comment on column md.unl.code_src is 'UN = in the official list; LOCAL = our own code, not a UN code';
comment on column md.unl.icao is 'ICAO airport code (OurAirports)';
comment on column md.unl.elevation_m is 'Airport height above sea level in metres (OurAirports)';
comment on column md.unl.airport_size is 'Large, Medium, Small, Seaplane Base, Heliport (OurAirports)';
comment on column md.unl.wpi_no is 'World Port Index number (NGA Pub. 150)';
comment on column md.unl.port_size is 'Harbour size: Large, Medium, Small, Very Small (World Port Index)';
comment on column md.unl.harbor_type is 'Harbour type, such as Coastal (Breakwater) or River (World Port Index)';
comment on column md.unl.container_terminal is 'Container facilities (World Port Index); empty = not known';
comment on column md.unl.ro_ro_terminal is 'Ro-ro facilities (World Port Index); empty = not known';
comment on column md.unl.pilot_required is 'Pilotage is compulsory (World Port Index); empty = not known';

-- Show them in Master Data, right after UNL_TYPE. The trigger on public.mdx_tables renews the view public.mdx_rows.
update public.mdx_tables t
   set cols = (
         select jsonb_agg(c order by o, i)
           from (select c, i, case when i <= p.at then 1 else 3 end as o
                   from jsonb_array_elements(t.cols) with ordinality e (c, i)
                 union all
                 select jsonb_build_object('n', v.n, 't', v.t), v.i, 2
                   from (values
                     (1, 'NAME_LOCAL', 'text'),
                     (2, 'SUB_CODE', 'text'),
                     (3, 'SUB_NAME', 'text'),
                     (4, 'LAT', 'number'),
                     (5, 'LON', 'number'),
                     (6, 'TIME_ZONE', 'text'),
                     (7, 'RAIL_TERMINAL', 'yesno'),
                     (8, 'ROAD_TERMINAL', 'yesno'),
                     (9, 'POSTAL_CENTRE', 'yesno'),
                     (10, 'FIXED_TRANSPORT', 'yesno'),
                     (11, 'UN_FUNCTION', 'text'),
                     (12, 'UN_STATUS', 'text'),
                     (13, 'UN_DATE', 'text'),
                     (14, 'CODE_SRC', 'text'),
                     (15, 'ICAO', 'text'),
                     (16, 'ELEVATION_M', 'number'),
                     (17, 'AIRPORT_SIZE', 'text'),
                     (18, 'WPI_NO', 'text'),
                     (19, 'PORT_SIZE', 'text'),
                     (20, 'HARBOR_TYPE', 'text'),
                     (21, 'CONTAINER_TERMINAL', 'yesno'),
                     (22, 'RO_RO_TERMINAL', 'yesno'),
                     (23, 'PILOT_REQUIRED', 'yesno')) v (i, n, t)) x),
       descr = descr || ' Province, coordinates and time zone; UN function, status and date; airport and harbour details. '
                     || 'CODE_SRC: UN = official code, LOCAL = our own code.',
       updated_at = now()
  from (select i as at from public.mdx_tables m, jsonb_array_elements(m.cols) with ordinality e (c, i)
         where m.code = 'UNL' and c ->> 'n' = 'UNL_TYPE') p
 where t.code = 'UNL' and not t.cols @> '[{"n": "TIME_ZONE"}]';

-- The harbour size moved from extra to its own column.
create or replace function public.fn_map_port_info(p_kind text, p_code text) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  a intel.airports%rowtype; u md.unl%rowtype; r jsonb;
begin
  if p_code is null or length(p_code) > 10 then return null; end if;
  if p_kind = 'A' then
    select * into a from intel.airports where iata_code = upper(p_code)
      order by case airport_type when 'large_airport' then 1 when 'medium_airport' then 2 else 3 end limit 1;
    if not found then return null; end if;
    select * into u from md.unl where iata = a.iata_code and cnt_code = a.country_code and active
      order by airport desc, unl_code limit 1;
  else
    select * into u from md.unl where unl_code = upper(p_code) limit 1;
    if not found then return null; end if;
  end if;
  r := jsonb_build_object(
    'kind', p_kind,
    'name', coalesce(a.name, u.unl_name),
    'cc', coalesce(a.country_code, u.cnt_code),
    'country', coalesce(u.cnt_name, (select c.cnt_name from md.cnt c where c.cnt_code = a.country_code limit 1)),
    'unl', u.unl_code,
    'iata', coalesce(a.iata_code, u.iata),
    'icao', a.icao_code,
    'city', a.municipality,
    'types', u.unl_type,
    'size', case when p_kind = 'A' then a.airport_type else u.port_size end,
    'lat', coalesce(a.latitude, u.lat),
    'lon', coalesce(a.longitude, u.lon),
    'svc', (select coalesce(jsonb_agg(k), '[]'::jsonb) from (values ('fcl', u.fcl), ('lcl', u.lcl), ('afr', u.afr), ('ftl', u.ftl), ('rfc', u.rfc)) v(k, on_) where on_)
  );
  return jsonb_strip_nulls(r);
end $$;
