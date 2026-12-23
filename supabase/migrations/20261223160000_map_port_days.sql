-- My MAP counts down the free days of a container (demurrage) and counts up the days goods are stored at the port of arrival.
-- What it needs is typed on the page of the shipment, or comes from the workflow forms (free days, empty returned, delivered).
-- Additive: columns that may stay empty, three functions, and fn_my_map also gives "port".

alter table ops.shipment_cargo
  add column if not exists demurrage_per_day numeric(18,4) check (demurrage_per_day >= 0),
  add column if not exists demurrage_currency text references md.cur (cur_code) on update cascade,
  add column if not exists storage_free_days integer check (storage_free_days between 0 and 365),
  add column if not exists storage_per_day numeric(18,4) check (storage_per_day >= 0),
  add column if not exists storage_currency text references md.cur (cur_code) on update cascade;
create index if not exists ix_shipment_cargo_demurrage_currency on ops.shipment_cargo (demurrage_currency) where demurrage_currency is not null;
create index if not exists ix_shipment_cargo_storage_currency on ops.shipment_cargo (storage_currency) where storage_currency is not null;
comment on column ops.shipment_cargo.free_days is 'Days the shipping line gives without demurrage, counted from the actual arrival.';
comment on column ops.shipment_cargo.demurrage_per_day is 'Demurrage for one day after the free days, for the whole shipment (all containers together).';
comment on column ops.shipment_cargo.demurrage_currency is 'Currency of demurrage_per_day (md.cur.cur_code).';
comment on column ops.shipment_cargo.storage_free_days is 'Days the port stores the goods without a charge, counted from the actual arrival.';
comment on column ops.shipment_cargo.storage_per_day is 'Storage for one day after the free storage days, for the whole shipment.';
comment on column ops.shipment_cargo.storage_currency is 'Currency of storage_per_day (md.cur.cur_code).';

-- "at" the arrival, "out" when the goods left the port, "back" when the empty containers were returned
create or replace function ops.fn_port_days(p_shipment uuid)
returns jsonb
language sql stable security definer set search_path to ''
as $$
  select jsonb_build_object('at', m.at,
      'out', coalesce(m.gone, m.delivered, done.at), 'back', coalesce(m.back, done.at),
      'free', c.free_days, 'day', c.demurrage_per_day, 'cur', c.demurrage_currency,
      'store_free', c.storage_free_days, 'store_day', c.storage_per_day, 'store_cur', c.storage_currency)
  from public.shipments s
  left join ops.shipment_cargo c on c.shipment_id = s.id
  cross join lateral (select max(x.actual_at) filter (where x.event_code = 'ARRIVAL') as at,
      max(x.actual_at) filter (where x.event_code = 'GATE_OUT') as gone,
      min(x.actual_at) filter (where x.event_code in ('DELIVERED', 'RECEIVED', 'ARRIVED_SITE')) as delivered,
      max(x.actual_at) filter (where x.event_code = 'EMPTY_RETURNED') as back
    from ops.milestone x where x.shipment_id = s.id) m
  cross join lateral (select case when s.status = 'COMPLETED' then coalesce(s.completed_at, s.updated_at) end as at) done
  where s.id = p_shipment
$$;
revoke all on function ops.fn_port_days(uuid) from public, anon, authenticated;
comment on function ops.fn_port_days(uuid) is 'Free days, storage and their prices of one shipment. Only public.fn_my_map calls it, after checking who asks.';

create or replace function public.fn_shipment_port_days(p_shipment uuid)
returns jsonb
language sql stable security invoker set search_path to ''
as $$
  select jsonb_build_object('at', a.actual_at, 'out', g.actual_at, 'back', b.actual_at,
    'free', c.free_days, 'day', c.demurrage_per_day, 'cur', c.demurrage_currency,
    'store_free', c.storage_free_days, 'store_day', c.storage_per_day, 'store_cur', c.storage_currency)
  from public.shipments s
  join public.modules m on m.id = s.module_id and m.direction::text = 'INBOUND' and m.scope::text <> 'LOCAL'
  left join ops.shipment_cargo c on c.shipment_id = s.id
  left join ops.milestone a on a.shipment_id = s.id and a.event_code = 'ARRIVAL'
  left join ops.milestone g on g.shipment_id = s.id and g.event_code = 'GATE_OUT'
  left join ops.milestone b on b.shipment_id = s.id and b.event_code = 'EMPTY_RETURNED'
  where s.id = p_shipment
$$;

create or replace function public.fn_shipment_port_days_save(p_shipment uuid, p_data jsonb)
returns jsonb
language plpgsql security invoker set search_path to ''
as $$
declare
  ten uuid; arrived timestamptz;
  v_free int := nullif(p_data ->> 'free', '')::int; v_store_free int := nullif(p_data ->> 'store_free', '')::int;
  v_day numeric := nullif(p_data ->> 'day', '')::numeric; v_store_day numeric := nullif(p_data ->> 'store_day', '')::numeric;
  v_cur text := nullif(upper(trim(p_data ->> 'cur')), ''); v_store_cur text := nullif(upper(trim(p_data ->> 'store_cur')), '');
  gone timestamptz := nullif(p_data ->> 'out', '')::timestamptz; back timestamptz := nullif(p_data ->> 'back', '')::timestamptz;
begin
  select s.tenant_id into ten from public.shipments s where s.id = p_shipment;
  if ten is null then raise exception 'Shipment not found'; end if;
  if v_free not between 0 and 365 or v_store_free not between 0 and 365 then raise exception 'Free days must be between 0 and 365'; end if;
  if v_day < 0 or v_store_day < 0 then raise exception 'A price cannot be negative'; end if;
  if (v_day is not null and v_cur is null) or (v_store_day is not null and v_store_cur is null) then raise exception 'Choose the currency of the price'; end if;
  if gone > now() + interval '1 day' or back > now() + interval '1 day' then raise exception 'An actual date cannot be in the future'; end if;
  select x.actual_at into arrived from ops.milestone x where x.shipment_id = p_shipment and x.event_code = 'ARRIVAL';
  if gone < arrived or back < coalesce(gone, arrived) then raise exception 'These dates are not in the right order'; end if;
  insert into ops.shipment_cargo as c (shipment_id, tenant_id, free_days, demurrage_per_day, demurrage_currency, storage_free_days, storage_per_day, storage_currency)
  values (p_shipment, ten, v_free, v_day, v_cur, v_store_free, v_store_day, v_store_cur)
  on conflict (shipment_id) do update set free_days = excluded.free_days, demurrage_per_day = excluded.demurrage_per_day, demurrage_currency = excluded.demurrage_currency,
    storage_free_days = excluded.storage_free_days, storage_per_day = excluded.storage_per_day, storage_currency = excluded.storage_currency, updated_at = now();
  insert into ops.milestone as x (shipment_id, tenant_id, event_code, actual_at, source)
  values (p_shipment, ten, 'GATE_OUT', gone, 'MANUAL'), (p_shipment, ten, 'EMPTY_RETURNED', back, 'MANUAL')
  on conflict (shipment_id, event_code) do update set actual_at = excluded.actual_at, source = excluded.source, updated_at = now()
    where x.actual_at is distinct from excluded.actual_at;
  return public.fn_shipment_port_days(p_shipment);
end $$;
revoke all on function public.fn_shipment_port_days(uuid), public.fn_shipment_port_days_save(uuid, jsonb) from public, anon;
grant execute on function public.fn_shipment_port_days(uuid), public.fn_shipment_port_days_save(uuid, jsonb) to authenticated, service_role;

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
        -- free days and storage at the port of arrival; a sample shows days only, never an amount
        'port', case when sh.direction = 'IMPORT' then case when sh.is_sample
          then case when sh.mode <> 'LAND' and sh.status in ('ARRIVED', 'AT_CUSTOMS', 'CLEARED', 'DELIVERED') then jsonb_build_object('at', least(sh.eta, sh.status_at),
            'out', case when sh.status = 'DELIVERED' then sh.status_at end, 'back', case when sh.status = 'DELIVERED' then sh.status_at end,
            'free', case when sh.mode = 'SEA' then 14 end, 'store_free', 5) end
          else ops.fn_port_days(sh.shipment_id) end end,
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
