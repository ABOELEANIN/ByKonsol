-- A delivered shipment stands at its destination facility on My MAP, never at the port (owner, 29 Dec 2026).
-- Until now ops.fn_map_shipments gave every shipment that had arrived the port of discharge, also after the delivery.

-- Where a facility is: its own point, else its place code, else the town it names. A town that is itself a seaport or an airport
-- is not used, because the pin would stand on the port again. lat and lon are empty when nobody knows the place.
create function ops.fn_facility_place(p_site uuid) returns table (code text, name text, kind text, lat double precision, lon double precision)
language sql stable set search_path to '' as $$
  select l.site_id::text, concat_ws(' · ', coalesce(nullif(l.name_en, ''), l.name_ar), coalesce(o.legal_name_en, o.legal_name_ar)),
    case when l.site_type = 'FZN' then 'ZONE' when l.site_type = 'FAC' then 'FACTORY' when l.site_type = 'WHS' then 'WAREHOUSE' when l.site_type is null then 'SITE' else 'OFFICE' end,
    coalesce(l.geo[1], p.lat), coalesce(l.geo[0], p.lon)
  from core.org_locations l left join core.organizations o on o.org_uid = l.org_uid
  left join lateral (
    select min(u.lat) as lat, min(u.lon) as lon from md.unl u
    where u.lat is not null and u.lon is not null and not coalesce(u.seaport, false) and not coalesce(u.airport, false)
      and case when l.loc_code is not null then u.unl_code = l.loc_code else u.cnt_code = l.country_code and lower(u.unl_name) = lower(trim(l.city_name)) end
    having count(*) = 1) p on true
  where l.site_id = p_site
$$;
comment on function ops.fn_facility_place(uuid) is 'Name, kind and point of a facility for My MAP; core.org_locations.geo is (longitude, latitude)';
revoke all on function ops.fn_facility_place(uuid) from public, anon, authenticated;

create or replace function pg_temp.change(p_fn regprocedure, variadic p_pairs text[]) returns void
language plpgsql as $function$
declare d text := pg_get_functiondef(p_fn); i int;
begin
  for i in 1 .. cardinality(p_pairs) by 2 loop
    if length(d) - length(replace(d, p_pairs[i], '')) <> length(p_pairs[i]) then raise exception '%: % was not found once', p_fn, p_pairs[i]; end if;
    d := replace(d, p_pairs[i], p_pairs[i + 1]);
  end loop;
  execute d;
end $function$;

-- Without a facility a delivered shipment stands in its town of delivery; when that is a port or a border it is in the list only.
select pg_temp.change('ops.fn_map_shipments(uuid[], text[])',
  'uo.lat as o_lat, uo.lon as o_lon, ud.lat as d_lat, ud.lon as d_lon,',
  'uo.lat as o_lat, uo.lon as o_lon, ud.lat as d_lat, ud.lon as d_lon,
      not (coalesce(ud.seaport, false) or coalesce(ud.airport, false) or s.direction <> ''LOCAL'' and (coalesce(ud.dryport, false) or coalesce(ud.cross_border, false))) as d_town,',
  'then b.o_code when b.state <> ''IN_TRANSIT'' then b.d_code end',
  'then b.o_code when b.state = ''DELIVERED'' then coalesce(f.code, case when b.d_town then b.d_code end) when b.state <> ''IN_TRANSIT'' then b.d_code end',
  'then b.o_lat when b.state <> ''IN_TRANSIT'' then b.d_lat end',
  'then b.o_lat when b.state = ''DELIVERED'' then coalesce(f.lat, case when b.d_town then b.d_lat end) when b.state <> ''IN_TRANSIT'' then b.d_lat end',
  'then b.o_lon when b.state <> ''IN_TRANSIT'' then b.d_lon end',
  'then b.o_lon when b.state = ''DELIVERED'' then coalesce(f.lon, case when b.d_town then b.d_lon end) when b.state <> ''IN_TRANSIT'' then b.d_lon end',
  'left join ops.shipment_cargo cg on cg.shipment_id = b.id',
  'left join ops.shipment_cargo cg on cg.shipment_id = b.id
  left join ops.shipment_plan pl on pl.shipment_id = b.id and b.state = ''DELIVERED''
  left join lateral ops.fn_facility_place(pl.destination_site) f on true');
select pg_temp.change('public.fn_my_map(uuid, boolean, text[])',
  '''place'', coalesce(pp.name, up.unl_name)', '''place'', coalesce(fp.name, pp.name, up.unl_name)',
  '''place_kind'', coalesce(pp.kind,', '''place_kind'', coalesce(fp.kind, pp.kind,',
  'left join md.unl up on up.unl_code = sh.place_code',
  'left join md.unl up on up.unl_code = sh.place_code
      left join lateral ops.fn_facility_place(case when sh.status = ''DELIVERED'' and length(sh.place_code) = 36 then sh.place_code::uuid end) fp on true');

select public.fn_app_change_note('My MAP', 'On My MAP (/my-map) a delivered shipment stands at its destination facility, chosen in THE MOVEMENT of the shipment, and no longer in the port of discharge, its close-up or its counters. Without a known facility it stands in the town of delivery; when that is a port or a border it is in the list only, and its card says so.');
