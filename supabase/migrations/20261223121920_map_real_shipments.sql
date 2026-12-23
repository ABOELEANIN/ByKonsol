-- Real shipments on My MAP, and the journey (ship, dates, ports) of one shipment.
-- Additive: two new functions for the journey, one helper, and fn_my_map also reads public.shipments.

create or replace function ops.fn_map_shipments(p_tenants uuid[] default null)
returns setof public.map_shipments
language sql stable security definer set search_path to ''
as $$
  with s as (
    select s.id, s.tenant_id, s.reference, s.description, s.status::text as step_state, s.completed_at, s.created_at, s.updated_at,
      s.port_of_loading as o_code, s.port_of_discharge as d_code, s.incoterm, m.code::text as module_code,
      case when m.scope::text = 'LOCAL' then 'LOCAL' when m.direction::text = 'INBOUND' then 'IMPORT' else 'EXPORT' end as direction,
      m.direction::text as way, s.counterparty_id, s.consignee_id,
      l.mode as leg_mode, nullif(trim(l.vessel_or_flight), '') as vessel, nullif(trim(l.voyage), '') as voyage, l.carrier_name
    from public.shipments s
    join public.modules m on m.id = s.module_id
    left join ops.leg l on l.shipment_id = s.id and l.seq = 1
    where not s.is_test and s.parent_ship is null and s.status <> 'CANCELLED'
      and (p_tenants is null or s.tenant_id = any(p_tenants))
      and (s.status <> 'COMPLETED' or coalesce(s.completed_at, s.updated_at) > now() - interval '30 days')
    order by s.created_at desc limit 2000
  ), ms as (
    select x.shipment_id,
      max(x.planned_at) filter (where x.event_code = 'DEPARTURE') as etd, max(x.actual_at) filter (where x.event_code = 'DEPARTURE') as atd,
      max(x.planned_at) filter (where x.event_code = 'ARRIVAL') as eta, max(x.actual_at) filter (where x.event_code = 'ARRIVAL') as ata,
      max(x.actual_at) filter (where x.event_code = 'LOADED') as loaded, max(x.actual_at) filter (where x.event_code = 'CUSTOMS_DECLARED') as declared,
      max(x.actual_at) filter (where x.event_code = 'RELEASED') as released,
      max(x.actual_at) filter (where x.event_code in ('DELIVERED', 'RECEIVED', 'ARRIVED_SITE')) as delivered
    from ops.milestone x where x.shipment_id in (select s.id from s) group by x.shipment_id
  ), rf as (
    select r.shipment_id, max(r.ref_value) filter (where r.ref_type = 'ACID') as acid, max(r.ref_value) filter (where r.ref_type = 'BL') as bl,
      max(r.ref_value) filter (where r.ref_type = 'AWB') as awb
    from ops.shipment_reference r where r.shipment_id in (select s.id from s) and r.ref_type in ('ACID', 'BL', 'AWB') group by r.shipment_id
  ), a as (
    select s.*, ms.etd, ms.atd, ms.eta, ms.ata, ms.loaded, ms.declared, ms.released, ms.delivered, rf.acid, rf.bl, rf.awb,
      uo.lat as o_lat, uo.lon as o_lon, ud.lat as d_lat, ud.lon as d_lon,
      case when s.leg_mode ~* 'air|flight' then 'AIR' when s.leg_mode ~* 'road|truck|land|rail' then 'LAND' when s.leg_mode ~* 'sea|ocean|vessel|fcl|lcl' then 'SEA'
        when s.direction = 'LOCAL' then 'LAND'
        when (rf.awb is not null and rf.bl is null) or (uo.airport and not uo.seaport and ud.airport and not ud.seaport) then 'AIR' else 'SEA' end as mode,
      -- a planned departure that has passed counts as departed until somebody records the real one
      coalesce(ms.atd, case when ms.etd <= now() then ms.etd end) as gone
    from s left join ms on ms.shipment_id = s.id left join rf on rf.shipment_id = s.id
    left join md.unl uo on uo.unl_code = s.o_code left join md.unl ud on ud.unl_code = s.d_code
  ), b as (
    select a.*,
      case when a.step_state = 'COMPLETED' or a.delivered is not null or (a.direction = 'LOCAL' and a.ata is not null) then 'DELIVERED'
        when a.ata is not null and a.direction = 'IMPORT' and a.released is not null then 'CLEARED'
        when a.ata is not null and a.direction = 'IMPORT' and a.declared is not null then 'AT_CUSTOMS'
        when a.ata is not null then 'ARRIVED'
        when a.gone is not null then 'IN_TRANSIT'
        when a.loaded is not null then 'LOADING'
        when a.direction = 'EXPORT' and a.released is not null then 'LOADING'
        when a.direction = 'EXPORT' and a.declared is not null then 'EXPORT_CUSTOMS'
        else 'BOOKED' end as state
    from a
  )
  select b.id, b.tenant_id, b.id, b.acid, b.reference, b.direction, b.module_code, b.mode,
    case b.mode when 'AIR' then 'FLIGHT' when 'LAND' then 'TRUCK' else 'VESSEL' end,
    -- shipments of one organization on the same ship, voyage and dates share one carrier on the map
    'EST-' || case when b.vessel is null then b.id::text
      else md5(concat_ws('|', b.tenant_id, b.mode, lower(b.vessel), lower(b.voyage), b.o_code, b.d_code, b.etd, b.atd, b.eta, b.ata)) end,
    coalesce(b.vessel, b.reference), null::text, b.voyage, coalesce(b.bl, b.awb),
    (select array_agg(cu.container_no order by cu.container_no) from ops.consignment_unit cu where cu.shipment_id = b.id and cu.container_no is not null),
    b.o_code, b.d_code, case b.direction when 'IMPORT' then b.d_code when 'EXPORT' then b.o_code end,
    case b.way when 'INBOUND' then cp.legal_name_en else own.legal_name_en end,
    case b.way when 'INBOUND' then coalesce(cn.legal_name_en, own.legal_name_en) else coalesce(cn.legal_name_en, cp.legal_name_en) end,
    b.description, null::text, cg.packages, cg.gross_kg, cg.volume_m3, b.incoterm, null::numeric, null::text,
    b.state,
    case b.state when 'DELIVERED' then coalesce(b.delivered, b.completed_at, b.ata) when 'CLEARED' then b.released when 'AT_CUSTOMS' then b.declared
      when 'ARRIVED' then b.ata when 'IN_TRANSIT' then b.gone when 'LOADING' then coalesce(b.loaded, b.released)
      when 'EXPORT_CUSTOMS' then b.declared else b.created_at end,
    case when b.state in ('BOOKED', 'LOADING', 'EXPORT_CUSTOMS') then b.o_code when b.state <> 'IN_TRANSIT' then b.d_code end,
    case when b.state in ('BOOKED', 'LOADING', 'EXPORT_CUSTOMS') then b.o_lat when b.state <> 'IN_TRANSIT' then b.d_lat end::float8,
    case when b.state in ('BOOKED', 'LOADING', 'EXPORT_CUSTOMS') then b.o_lon when b.state <> 'IN_TRANSIT' then b.d_lon end::float8,
    coalesce(b.atd, b.etd), coalesce(b.ata, b.eta), false, null::jsonb, b.created_at, b.updated_at, null::jsonb
  from b
  left join core.organizations own on own.company_id = b.tenant_id
  left join core.organizations cp on cp.company_id = b.counterparty_id
  left join core.organizations cn on cn.company_id = b.consignee_id
  left join ops.shipment_cargo cg on cg.shipment_id = b.id
$$;
revoke all on function ops.fn_map_shipments(uuid[]) from public, anon, authenticated;
comment on function ops.fn_map_shipments(uuid[]) is 'The real shipments of the given organizations (all when null) in the shape of public.map_shipments. Only public.fn_my_map calls it, after checking who asks.';

create or replace function public.fn_shipment_journey(p_shipment uuid)
returns jsonb
language sql stable security invoker set search_path to ''
as $$
  select jsonb_build_object('mode', l.mode, 'vessel', l.vessel_or_flight, 'voyage', l.voyage,
    'from', s.port_of_loading, 'to', s.port_of_discharge,
    'etd', d.planned_at, 'atd', d.actual_at, 'eta', a.planned_at, 'ata', a.actual_at)
  from public.shipments s
  left join ops.leg l on l.shipment_id = s.id and l.seq = 1
  left join ops.milestone d on d.shipment_id = s.id and d.event_code = 'DEPARTURE'
  left join ops.milestone a on a.shipment_id = s.id and a.event_code = 'ARRIVAL'
  where s.id = p_shipment
$$;

create or replace function public.fn_shipment_journey_save(p_shipment uuid, p_data jsonb)
returns jsonb
language plpgsql security invoker set search_path to ''
as $$
declare
  ten uuid; old_from text; old_to text;
  v_mode text := nullif(upper(trim(p_data ->> 'mode')), '');
  v_ship text := nullif(left(trim(p_data ->> 'vessel'), 200), '');
  v_voy text := nullif(left(trim(p_data ->> 'voyage'), 200), '');
  v_from text := nullif(upper(trim(p_data ->> 'from')), '');
  v_to text := nullif(upper(trim(p_data ->> 'to')), '');
  etd timestamptz := nullif(p_data ->> 'etd', '')::timestamptz; atd timestamptz := nullif(p_data ->> 'atd', '')::timestamptz;
  eta timestamptz := nullif(p_data ->> 'eta', '')::timestamptz; ata timestamptz := nullif(p_data ->> 'ata', '')::timestamptz;
begin
  select s.tenant_id, s.port_of_loading, s.port_of_discharge into ten, old_from, old_to from public.shipments s where s.id = p_shipment;
  if ten is null then raise exception 'Shipment not found'; end if;
  if v_mode is not null and v_mode not in ('SEA', 'AIR', 'LAND') then raise exception 'Choose sea, air or land'; end if;
  if atd > now() + interval '1 day' or ata > now() + interval '1 day' then raise exception 'An actual date cannot be in the future'; end if;
  if ata is not null and atd is null and etd is null then raise exception 'Enter the departure before the arrival'; end if;
  if eta < etd or ata < coalesce(atd, etd) or (ata is null and eta < atd) then raise exception 'The arrival cannot be before the departure'; end if;
  if (v_from, v_to) is distinct from (old_from, old_to) then
    update public.shipments set port_of_loading = v_from, port_of_discharge = v_to where id = p_shipment;
    if not found then raise exception 'You cannot change this shipment'; end if;
  end if;
  insert into ops.leg (shipment_id, tenant_id, seq, mode, vessel_or_flight, voyage) values (p_shipment, ten, 1, v_mode, v_ship, v_voy)
  on conflict (shipment_id, seq) do update set mode = excluded.mode, vessel_or_flight = excluded.vessel_or_flight, voyage = excluded.voyage;
  insert into ops.milestone as x (shipment_id, tenant_id, event_code, planned_at, actual_at, source)
  values (p_shipment, ten, 'DEPARTURE', etd, atd, 'MANUAL'), (p_shipment, ten, 'ARRIVAL', eta, ata, 'MANUAL')
  on conflict (shipment_id, event_code) do update
    set planned_at = excluded.planned_at, actual_at = excluded.actual_at, source = excluded.source, updated_at = now()
    where (x.planned_at, x.actual_at) is distinct from (excluded.planned_at, excluded.actual_at);
  return public.fn_shipment_journey(p_shipment);
end $$;
revoke all on function public.fn_shipment_journey(uuid) from public, anon;
revoke all on function public.fn_shipment_journey_save(uuid, jsonb) from public, anon;
grant execute on function public.fn_shipment_journey(uuid) to authenticated, service_role;
grant execute on function public.fn_shipment_journey_save(uuid, jsonb) to authenticated, service_role;

create or replace function public.fn_my_map(p_company uuid DEFAULT NULL::uuid, p_routes boolean DEFAULT true) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare v_admin boolean := public.is_platform_admin(); v_dir uuid[] := public.fn_director_companies(); v_t uuid := public.current_tenant_id(); r jsonb;
  v_scope uuid[] := case when v_admin then case when p_company is not null then array[p_company] end
    when cardinality(v_dir) > 0 then case when p_company is null then v_dir else array(select unnest(v_dir) intersect select p_company) end
    else array[v_t] end;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  -- an organization keeps its sample shipments only until it has a real one with its ports filled in
  with live as materialized (
    select * from ops.fn_map_shipments(v_scope)
  ), sh as (
    select m.* from public.map_shipments m
    where (v_scope is null or m.tenant_id = any(v_scope))
      and not (m.is_sample and exists (select 1 from live where live.tenant_id = m.tenant_id and live.origin_code is not null and live.dest_code is not null))
    union all
    select live.* from live
  ), car as (
    select distinct sh.carrier_key, sh.carrier_kind from sh where sh.carrier_key is not null and sh.carrier_key not like 'EST-%'
  ), pos as (
    select car.carrier_key as key, car.carrier_kind as kind,
      coalesce(md.vessel_name, ad.flight_number, sc.name) as name,
      coalesce(md.call_sign, ad.callsign, sc.ident) as ident,
      coalesce(md.latitude, ad.latitude, sc.lat) as lat, coalesce(md.longitude, ad.longitude, sc.lon) as lon,
      coalesce(md.heading_deg, ad.heading_deg, sc.heading) as heading,
      coalesce(md.speed_knots * 1.852, ad.speed_kmh, sc.speed) as speed_kmh,
      ad.altitude_m,
      coalesce(md.navigation_status, ad.flight_status, sc.state) as nav,
      coalesce(md.departure_port, ad.origin_airport, case when sc.leg = 'B' then sc.dest_code else sc.origin_code end) as from_code,
      coalesce(md.destination_port, ad.destination_airport, case when sc.leg = 'B' then sc.origin_code else sc.dest_code end) as to_code,
      coalesce(md.eta, ad.estimated_arrival, sc.eta) as eta,
      coalesce(md.position_at, ad.position_at, sc.updated_at) as position_at,
      sc.state, sc.leg, sc.progress, sc.route, sc.operator,
      coalesce(md.vessel_type, sc.extra->>'type') as vessel_type,
      coalesce((md.raw_payload->>'sample')::boolean, (ad.raw_payload->>'sample')::boolean, sc.key is not null) as is_sample,
      (select jsonb_agg(jsonb_build_array(tp.latitude, tp.longitude) order by tp.at) from intel.track_points tp
        where tp.record_key = car.carrier_key and tp.at > now() - interval '30 days') as trail
    from car
    left join intel.maritime_data md on car.carrier_kind = 'VESSEL' and md.record_key = car.carrier_key
    left join intel.aviation_data ad on car.carrier_kind = 'FLIGHT' and ad.record_key = car.carrier_key
    left join public.map_sim_carriers sc on sc.key = car.carrier_key
  )
  select jsonb_build_object(
    'is_admin', v_admin or cardinality(v_dir) > 0, 'is_director', not v_admin and cardinality(v_dir) > 0, 'now', now(),
    'shipments', coalesce((select jsonb_agg(jsonb_build_object(
        'id', sh.id, 'company_id', sh.tenant_id, 'company', co.legal_name_en, 'acid', sh.acid, 'reference', sh.reference, 'shipment_id', sh.shipment_id,
        'direction', sh.direction, 'module', sh.module_code, 'mode', sh.mode, 'status', sh.status, 'status_at', sh.status_at,
        'carrier_key', sh.carrier_key, 'carrier_kind', sh.carrier_kind, 'carrier_name', sh.carrier_name, 'carrier_ident', sh.carrier_ident,
        'voyage', sh.voyage, 'bl_awb', sh.bl_awb, 'containers', to_jsonb(sh.containers),
        'origin_code', sh.origin_code, 'origin', coalesce(po.name, uo.unl_name), 'origin_country', coalesce(po.country_code, uo.cnt_code),
        'dest_code', sh.dest_code, 'dest', coalesce(pd.name, ud.unl_name), 'dest_country', coalesce(pd.country_code, ud.cnt_code),
        'customs', coalesce(pc.name, uc.unl_name), 'customs_code', sh.customs_code, 'place_code', sh.place_code, 'place', coalesce(pp.name, up.unl_name),
        'place_kind', coalesce(pp.kind, case when up.seaport and sh.mode <> 'AIR' then 'PORT' when up.airport then 'AIRPORT' when up.unl_code is not null then 'SITE' end),
        'lat', case when sh.status = 'IN_TRANSIT' and pos.lat is not null then pos.lat else sh.lat end,
        'lon', case when sh.status = 'IN_TRANSIT' and pos.lon is not null then pos.lon else sh.lon end,
        'shipper', sh.shipper, 'consignee', sh.consignee, 'goods', sh.goods, 'hs_code', sh.hs_code,
        'packages', sh.packages, 'gross_kg', sh.gross_kg, 'cbm', sh.cbm, 'incoterm', sh.incoterm,
        'value', sh.value_amount, 'currency', sh.currency, 'etd', sh.etd, 'eta', sh.eta, 'is_sample', sh.is_sample,
        'lsp', pos.operator,
        -- a real shipment under way: the page estimates where it is from its ports and dates
        'ends', case when not sh.is_sample and sh.carrier_key like 'EST-%' then jsonb_build_array(uo.lat, uo.lon, ud.lat, ud.lon) end,
        'cx', coalesce(sh.customs, case when sh.is_sample then public.fn_map_sample_customs(sh.direction, sh.status, sh.reference, sh.hs_code, sh.value_amount, sh.currency, sh.mode) end)
      ) order by sh.eta) from sh
      left join core.organizations co on co.company_id = sh.tenant_id
      left join public.map_places po on po.code = sh.origin_code
      left join public.map_places pd on pd.code = sh.dest_code
      left join public.map_places pc on pc.code = sh.customs_code
      left join public.map_places pp on pp.code = sh.place_code
      left join md.unl uo on uo.unl_code = sh.origin_code
      left join md.unl ud on ud.unl_code = sh.dest_code
      left join md.unl uc on uc.unl_code = sh.customs_code
      left join md.unl up on up.unl_code = sh.place_code
      left join pos on pos.key = sh.carrier_key), '[]'::jsonb),
    'carriers', coalesce((select jsonb_agg(jsonb_build_object(
        'key', pos.key, 'kind', pos.kind, 'name', pos.name, 'ident', pos.ident, 'operator', pos.operator, 'vessel_type', pos.vessel_type,
        'lat', pos.lat, 'lon', pos.lon, 'heading', pos.heading, 'speed_kmh', round(pos.speed_kmh::numeric, 1), 'altitude_m', pos.altitude_m,
        'nav', pos.nav, 'state', pos.state, 'leg', pos.leg, 'progress', pos.progress,
        'from_code', pos.from_code, 'from', pf.name, 'to_code', pos.to_code, 'to', pt.name,
        'eta', pos.eta, 'position_at', pos.position_at, 'route', case when p_routes then pos.route end, 'trail', case when p_routes then pos.trail end, 'is_sample', pos.is_sample))
      from pos left join public.map_places pf on pf.code = pos.from_code left join public.map_places pt on pt.code = pos.to_code
      where pos.lat is not null), '[]'::jsonb),
    'companies', case when v_admin or cardinality(v_dir) > 0 then coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name) order by x.name)
        from (select distinct co.company_id as id, co.legal_name_en as name from (select tenant_id from public.map_shipments union select s.tenant_id from public.shipments s where not s.is_test and s.status <> 'CANCELLED') m
          join core.organizations co on co.company_id = m.tenant_id where v_admin or m.tenant_id = any(v_dir)) x), '[]'::jsonb) end
  ) into r;
  return r;
end $$;
