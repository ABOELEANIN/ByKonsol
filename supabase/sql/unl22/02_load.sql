-- Fills the extra columns of md.unl. Run after the migration unl22_01_columns, in the DB lane.
-- <ID> = net.http_get of unl_enrich.tsv (made by build.py; kept with the project files). Safe to run again.
-- Lines: U = UN/LOCODE entry + harbour, A = airport by country and IATA code, C = country with one time zone.
-- Undo: old values are in audit.change_log.
set local lock_timeout = '5s';
create temp table l on commit drop as
  select string_to_array(x, E'\t') as a from net._http_response r, string_to_table(r.content, E'\n') x where r.id = <ID> and x <> '';
create temp table u on commit drop as
  select a[2] code, nullif(a[3],'') name_local, nullif(a[4],'') sub_code, nullif(a[5],'') sub_name, nullif(a[6],'') fn, nullif(a[7],'') st,
         nullif(a[8],'') dt, a[9] chg, nullif(a[10],'') csrc, nullif(a[11],'')::float8 lat, nullif(a[12],'')::float8 lon, nullif(a[13],'') tz,
         nullif(a[14],'') iata, nullif(a[15],'') wpi, nullif(a[16],'') psize, nullif(a[17],'') htype,
         nullif(a[18],'')::boolean cont, nullif(a[19],'')::boolean roro, nullif(a[20],'')::boolean pilot, nullif(a[21],'') uname, nullif(a[22],'') uiata from l where a[1] = 'U';
create temp table ap on commit drop as
  select a[2] cc, a[3] iata, nullif(a[4],'') icao, nullif(a[5],'')::numeric elev, nullif(a[6],'') size, nullif(a[7],'') sub_code,
         nullif(a[8],'') sub_name, a[9]::float8 lat, a[10]::float8 lon, nullif(a[11],'') tz from l where a[1] = 'A';
create temp table cz on commit drop as select a[2] cc, a[3] tz from l where a[1] = 'C';
create unique index on u (code); create unique index on ap (cc, iata); analyze u; analyze ap;
do $$ begin if (select count(*) from u) < 38000 then raise exception 'The file is not complete'; end if; end $$;

-- One row per place: m = our row, u = UN entry with that code, p = airport with our IATA code, w = harbour position for a seaport.
-- conf: our row is an airport or courier hub, and the UN uses the same code for another place (GBLCY = Lochgelly, not London City).
-- fix:  the right airport, but the coordinates are more than 60 km off.
create temp table n on commit drop as
with d as (
  select m.*, u.name_local u_local, u.sub_code u_sub, u.sub_name u_subname, u.lat u_lat, u.lon u_lon, u.csrc u_csrc, u.tz u_tz, u.fn, u.st, u.dt,
         u.iata u_iata, u.wpi, u.psize, u.htype, u.cont, u.roro, u.pilot, u.uname, u.uiata, w.lat w_lat, w.lon w_lon, cz.tz c_tz,
         p.iata p_iata, p.icao p_icao, p.elev, p.size, p.sub_code p_sub, p.sub_name p_subname, p.lat p_lat, p.lon p_lon, p.tz p_tz,
         coalesce(m.unl_type = 'Express hub', false) hub, lower(m.unl_name) is distinct from lower(u.uname) renamed,
         111.2 * sqrt((u.lat - p.lat) ^ 2 + ((u.lon - p.lon) * cos(radians(p.lat))) ^ 2) > 60 far,
         coalesce(111.2 * sqrt((m.lat - p.lat) ^ 2 + ((m.lon - p.lon) * cos(radians(p.lat))) ^ 2) > 60, false) m_far
    from md.unl m
    left join u on u.code = m.unl_code
    left join u w on w.code = m.unl_code and m.seaport and w.csrc = 'WPI'
    left join ap p on p.cc = m.cnt_code and p.iata = coalesce(m.iata, case when m.airport then u.iata end)
    left join cz on cz.cc = m.cnt_code
), e as (
  select d.*, fn is not null and (hub or (p_iata is not null and airport and not coalesce(seaport, false) and renamed
              and (fn not like '___4%' or (uiata is not null and uiata <> p_iata))
              and coalesce(far, split_part(lower(unl_name), ' ', 1) <> split_part(lower(uname), ' ', 1)))) conf from d
), f as (
  select e.*, not conf and p_iata is not null and airport and not coalesce(seaport, false) and renamed and (coalesce(far, false) or m_far) fix from e
), g as (
  select f.*, conf or fix as by_air, p_iata is not null and (conf or fix or not (coalesce(far, false) or m_far)) air_ok from f
)
select tenant_id, row_key, case when not conf then u_local end name_local,
       case when by_air then coalesce(p_sub, case when fix then u_sub end) else coalesce(u_sub, case when air_ok then p_sub end) end sub_code,
       case when by_air and p_sub is not null then p_subname when conf then null when u_sub is not null then u_subname when air_ok then p_subname end sub_name,
       round((case when conf and p_iata is null then null when by_air then p_lat else coalesce(lat, w_lat, case when air_ok then p_lat end, u_lat) end)::numeric, 5)::float8 lat,
       round((case when conf and p_iata is null then null when by_air then p_lon else coalesce(lon, w_lon, case when air_ok then p_lon end, u_lon) end)::numeric, 5)::float8 lon,
       case when by_air then case when p_iata is not null then 'OURAIRPORTS' end
            when lat is not null then null when w_lat is not null then 'WPI' when air_ok then 'OURAIRPORTS' when u_lat is not null then coalesce(u_csrc, 'UN') end csrc,
       case when by_air then coalesce(p_tz, c_tz) else coalesce(u_tz, case when air_ok then p_tz end, c_tz) end tz,
       case when not conf then fn end fn, case when not conf then st end st, case when not conf then dt end dt,
       coalesce(iata, case when airport and not conf then u_iata end) iata,
       case when conf then 'CONFLICT' when fn is not null then 'UN' else 'LOCAL' end code_src,
       case when air_ok then p_icao end icao, case when air_ok then elev end elev, case when air_ok then size end size,
       case when not conf then wpi end wpi, case when not conf then coalesce(psize, port_size, extra ->> 'wpi_size') end psize,
       case when not conf then htype end htype, case when not conf then cont end cont, case when not conf then roro end roro,
       case when not conf then pilot end pilot
  from g;

update md.unl m
   set name_local = n.name_local, sub_code = n.sub_code, sub_name = n.sub_name, lat = n.lat, lon = n.lon, time_zone = n.tz,
       rail_terminal = substr(n.fn, 2, 1) = '2', road_terminal = substr(n.fn, 3, 1) = '3',
       postal_centre = substr(n.fn, 5, 1) = '5', fixed_transport = substr(n.fn, 7, 1) = '7',
       un_function = n.fn, un_status = n.st, un_date = n.dt, iata = n.iata, code_src = n.code_src, icao = n.icao, elevation_m = n.elev,
       airport_size = n.size, wpi_no = n.wpi, port_size = n.psize, harbor_type = n.htype,
       container_terminal = n.cont, ro_ro_terminal = n.roro, pilot_required = n.pilot,
       extra = nullif((coalesce(m.extra, '{}') - array['wpi_size', 'code_src', 'un_function', 'un_status'])
                      || case when n.csrc is null then '{}'::jsonb else jsonb_build_object('coord_src', n.csrc) end, '{}'),
       updated_at = now()
  from n where n.tenant_id = m.tenant_id and n.row_key = m.row_key
   and (m.name_local, m.sub_code, m.sub_name, m.lat, m.lon, m.time_zone, m.un_function, m.un_status, m.un_date, m.iata, m.code_src, m.icao, m.elevation_m, m.airport_size, m.wpi_no, m.port_size, m.harbor_type, m.container_terminal, m.ro_ro_terminal, m.pilot_required)
       is distinct from (n.name_local, n.sub_code, n.sub_name, n.lat, n.lon, n.tz, n.fn, n.st, n.dt, n.iata, n.code_src, n.icao, n.elev, n.size, n.wpi, n.psize, n.htype, n.cont, n.roro, n.pilot);
