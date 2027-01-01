-- My MAP opens faster. With 226 shipments in each organization its data took 2 to 6 seconds, and a page is cut off at 8 seconds. More than half of that went into planning: a function in the
-- language SQL is planned again at every call, and these ten call each other for every shipment. In PL/pgSQL the plan is kept. Nothing else changes: the queries are the same, letter by letter,
-- and the answer of public.fn_my_map is the same, with one thing more: each truck of a shipment (docs/adr/0131).
set local lock_timeout = '3s';

CREATE OR REPLACE FUNCTION ops.fn_days_price(p_free integer, p_over integer, p_price numeric, p_basis text, p_steps jsonb)
 RETURNS numeric
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
  return (
  select case when p_over is null then null when p_over = 0 then 0 when p_price is not null then p_over * p_price
    when p_basis is distinct from 'SHIPMENT' then (select case when count(p.price) = count(*) then sum(p.price) end from generate_series(p_free + 1, p_free + p_over) g(day)
      left join lateral (select (e ->> 'price')::numeric as price from jsonb_array_elements(p_steps) e where (e ->> 'from')::int <= g.day order by (e ->> 'from')::int desc limit 1) p on true) end);
end $function$;

CREATE OR REPLACE FUNCTION ops.fn_equipment(p_shipment uuid)
 RETURNS TABLE(code text, quantity numeric, place smallint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
  return query
  with s as (select x.id, x.mot_code as mot, x.truck_code from public.shipments x where x.id = p_shipment and not x.is_request),
    e as (select y.code, y.quantity, y.place from s join ops.load_plan l on l.shipment_id = s.id and l.status = 'DONE' join ops.load_equipment y on y.load_id = l.id),
    c as (select ops.fn_size_said(u.size_type) as code, count(*)::numeric as n from s join ops.consignment_unit u on u.shipment_id = s.id and u.unit_type = 'CONTAINER' where s.mot in ('FCL', 'CNS') group by 1),
    g as (select k.* from s join ops.shipment_cargo k on k.shipment_id = s.id),
    fewer as (select 1 from g where g.container_size is not null and g.container_count > (select coalesce(sum(c.n), 0) from c where c.code is not null)),
    old as (select c.code, c.n from c where c.code is not null and not exists (select 1 from fewer)
      union all select case g.container_size when '10' then 'CNDYGP-10ST' when '20' then 'CNDYGP-20ST' when '30' then 'CNBKPW-30PW' when '40' then 'CNDYGP-40ST' when '53' then 'CNDYDM-53HC' else 'CNDYGP-45HC' end, g.container_count from s, g where s.mot in ('FCL', 'CNS') and g.container_size is not null and exists (select 1 from fewer)
      union all select s.truck_code, 1 from s where s.mot = 'DOM' and s.truck_code is not null
      union all select 'CBM', g.volume_m3 from s, g where s.mot in ('LCL', 'LTL') and g.volume_m3 > 0
      union all select 'KGM', g.gross_kg from s, g where s.mot in ('AFR', 'FEX', 'DEX') and g.gross_kg > 0)
  select e.code, e.quantity, e.place from e
  union all select old.code, old.n, coalesce((select min(f.place) from ops.freight_type f where f.code = old.code), 9)::smallint from old where not exists (select 1 from e);
end $function$;

CREATE OR REPLACE FUNCTION ops.fn_port_containers(p_shipment uuid, p_at timestamp with time zone, p_out timestamp with time zone, p_back timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
  return (
  -- a container with days of its own is counted in whole days, as in ops.fn_unit_days; without them the hour of the shipment counts for all
  with o as (select bool_or(x.arrived_on is not null or x.returned_on is not null) as own, bool_or(x.left_on is not null) as gone
    from ops.consignment_unit x where x.shipment_id = p_shipment and x.unit_type = 'CONTAINER'),
  c as (select u.id, u.container_no, u.size_type, u.left_on, u.returned_on, d.arrived_on as day0, d.ended_on, d.running, d.free_days, d.charged_days, d.port_charged, d.gate_on, p.export, p.taken, o.own, o.gone,
      -- in the port since; for an export that is not the first day of detention
      case when p.export then u.arrived_on else d.arrived_on end as in_port, case when p.export then p.taken else p_at end as start
    from o cross join ops.fn_port_dates(p_shipment) p cross join ops.fn_unit_days(p_shipment) d join ops.consignment_unit u on u.id = d.unit_id)
  select coalesce(jsonb_agg(jsonb_build_object('no', c.container_no, 'size', c.size_type,
      'at', case when c.in_port is null or p_at::date = c.in_port then p_at else c.in_port::timestamp at time zone 'UTC' end, 'since', c.taken,
      'ends', case when c.own then (c.day0 + c.free_days + 1)::timestamp at time zone 'UTC' else c.start + make_interval(days => c.free_days) end,
      'back', case when c.own then c.ended_on::timestamp at time zone 'UTC' else p_back end,
      'over', case when c.own and not c.running then c.charged_days end, 'port_over', case when c.own and c.gate_on is not null then c.port_charged end,
      -- a container with its own day of return left the port with the shipment, not on the day of the return
      'out', case when c.left_on is null and c.returned_on is null then case when not c.gone or c.ended_on is not null then p_out end else c.gate_on::timestamp at time zone 'UTC' end)
    order by c.container_no, c.id), '[]')
  from c where coalesce(c.day0, c.in_port, p_at::date) is not null);
end $function$;

CREATE OR REPLACE FUNCTION ops.fn_port_dates(p_shipment uuid)
 RETURNS TABLE(export boolean, port text, at timestamp with time zone, gone timestamp with time zone, delivered timestamp with time zone, back timestamp with time zone, taken timestamp with time zone)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
  return query
  select w.export, case when w.export then s.port_of_loading else s.port_of_discharge end,
    case when w.export then w.entered else d.arrived end, case when w.export then b.loaded else d.gone end,
    case when not w.export then d.delivered end, case when w.export then b.loaded else d.back end, w.taken
  from public.shipments s join public.modules m on m.id = s.module_id
  cross join lateral (select max(x.actual_at) filter (where x.event_code = 'ARRIVAL') as arrived, max(x.actual_at) filter (where x.event_code = 'GATE_OUT') as gone,
      min(x.actual_at) filter (where x.event_code in ('DELIVERED', 'RECEIVED', 'ARRIVED_SITE')) as delivered, max(x.actual_at) filter (where x.event_code = 'EMPTY_RETURNED') as back,
      max(x.actual_at) filter (where x.event_code = 'EMPTY_PICKED_UP') as empty_out,
      max(x.actual_at) filter (where x.event_code = 'PORT_IN') as port_in, max(x.actual_at) filter (where x.event_code = 'ON_BOARD') as on_board,
      max(x.actual_at) filter (where x.event_code = 'LOADED') as loaded, max(x.actual_at) filter (where x.event_code = 'DEPARTURE') as left_port
    from ops.milestone x where x.shipment_id = s.id) d
  cross join lateral (select m.direction::text = 'OUTBOUND' and m.scope::text <> 'LOCAL' as export, case when s.mot_code = 'FCL' then d.port_in end as entered,
      case when s.mot_code = 'FCL' and m.direction::text = 'OUTBOUND' and m.scope::text <> 'LOCAL' then d.empty_out end as taken) w
  -- a loading recorded before the containers entered the port was the loading of the truck
  cross join lateral (select coalesce(d.on_board, case when d.loaded::date >= w.entered::date then d.loaded end, case when d.left_port::date >= coalesce(w.entered, w.taken)::date then d.left_port end) as loaded) b
  where s.id = p_shipment;
end $function$;

CREATE OR REPLACE FUNCTION ops.fn_port_days(p_shipment uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
  return (
  select jsonb_build_object('at', m.at, 'since', m.taken,
      'out', coalesce(m.gone, m.delivered, done.at), 'back', coalesce(m.back, done.at),
      'free', coalesce(c.free_days, d.free_days), 'day', c.demurrage_per_day, 'cur', case when c.demurrage_per_day is null then d.currency else c.demurrage_currency end,
      'store_free', coalesce(c.storage_free_days, t.free_days), 'store_day', c.storage_per_day, 'store_cur', case when c.storage_per_day is null then t.currency else c.storage_currency end)
    -- prices of the contract, for one container or the shipment, and how many times they count
    || case when c.demurrage_per_day is null and d.steps is not null then jsonb_build_object('steps', d.steps, 'units', d.units) else '{}'::jsonb end
    || case when c.storage_per_day is null and t.steps is not null then jsonb_build_object('store_steps', t.steps, 'store_units', t.units) else '{}'::jsonb end
    || jsonb_strip_nulls(jsonb_build_object('src', case when c.demurrage_per_day is null then d.label end, 'store_src', case when c.storage_per_day is null then t.label end))
    || coalesce((select jsonb_build_object('boxes', jsonb_build_object('count', count(*), 'over', max(u.charged_days), 'running', bool_or(u.running),
        'cost', case when bool_and(u.amount is not null) and count(distinct u.currency) = 1 then sum(u.amount) end, 'cur', max(u.currency),
        'gone', bool_or(u.gate_on is not null), 'port_over', max(u.port_charged), 'away_over', max(u.charged_days - u.port_charged) filter (where u.gate_on is not null),
        'port_cost', case when bool_and((case when u.gate_on is null then u.amount else u.port_amount end) is not null) and count(distinct u.currency) = 1 then sum(case when u.gate_on is null then u.amount else u.port_amount end) end))
      from ops.fn_unit_days(s.id) u having exists (select 1 from ops.consignment_unit o where o.shipment_id = s.id and (o.arrived_on is not null or o.returned_on is not null))), '{}')
    -- asked only for a shipment with containers: My MAP asks for every shipment at once
    || case when exists (select 1 from ops.consignment_unit x where x.shipment_id = s.id and x.unit_type = 'CONTAINER')
      then jsonb_build_object('each', ops.fn_port_containers(s.id, m.at, coalesce(m.gone, m.delivered, done.at), coalesce(m.back, done.at))) else '{}' end
  from public.shipments s
  left join ops.shipment_cargo c on c.shipment_id = s.id
  cross join lateral ops.fn_port_dates(s.id) m
  cross join lateral (select case when s.status = 'COMPLETED' then coalesce(s.completed_at, s.updated_at) end as at) done
  left join lateral ops.fn_port_tariff(s.id, c.demurrage_contract_id, 'DDEM', m.port, c.container_size, c.container_count, case when m.export then m.taken else m.at end::date) d on true
  left join lateral ops.fn_port_tariff(s.id, c.storage_contract_id, 'DSTG', m.port, c.container_size, c.container_count, m.at::date) t on true
  where s.id = p_shipment);
end $function$;

CREATE OR REPLACE FUNCTION ops.fn_port_tariff(p_shipment uuid, p_contract uuid, p_svc text, p_port text, p_size text, p_count integer, p_day date)
 RETURNS TABLE(free_days integer, currency text, label text, steps jsonb, units integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
  return query
  -- size and number as entered on the shipment, else those of its containers
  with u as (select coalesce(goods_services.fn_feet(x.size_type)::text, p_size) as size, count(*)::int as n from ops.consignment_unit x
      where x.shipment_id = p_shipment and x.unit_type = 'CONTAINER' and (p_size is null or p_count is null) group by 1),
  box as (select u.size, u.n from u union all select p_size, p_count where not exists (select 1 from u)),
  k as (select b.n, t.* from box b cross join lateral ops.fn_tariff_or_standard(p_shipment, p_contract, p_svc, p_port, b.size, p_day) t),
  a as (select count(*) as found, (select count(*) from box) as sizes, min(k.free_days) as free, max(k.free_days) as free9, min(k.currency) as cur, min(k.label) as label, bool_or(k.basis = 'SHIPMENT') as whole,
      bool_and(k.steps is not null) as priced, (array_agg(k.steps))[1] as steps, min(k.n) as n from k)
  select a.free, a.cur, a.label,
    case when a.found < a.sizes or not a.priced then null when a.sizes = 1 or a.whole then a.steps when a.free = a.free9 then
      -- containers of several sizes: the price of a day is that of all of them together
      (select jsonb_agg(jsonb_build_object('from', d.day, 'price', q.price) order by d.day) from (select distinct (e ->> 'from')::int as day from k, jsonb_array_elements(k.steps) e) d
        cross join lateral (select case when count(p.price) = count(*) then sum(k.n * p.price) end as price from k left join lateral
          (select (e ->> 'price')::numeric as price from jsonb_array_elements(k.steps) e where (e ->> 'from')::int <= d.day order by (e ->> 'from')::int desc limit 1) p on true) q where q.price is not null) end,
    case when a.whole or a.sizes > 1 then 1 else coalesce(p_count, a.n) end
  from a where a.found > 0;
end $function$;

CREATE OR REPLACE FUNCTION ops.fn_tariff(p_contract uuid, p_svc text, p_port text, p_size text, p_day date)
 RETURNS TABLE(free_days integer, currency text, label text, basis text, steps jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
  return query
  select l.free_days, c.currency, concat_ws(' ', c.party_name, c.contract_no), l.basis,
    (select jsonb_agg(jsonb_build_object('from', p.from_day, 'price', p.per_day) order by p.from_day) from ops.tariff_step p where p.line_id = l.id)
  from ops.contract c join ops.tariff_line l on l.contract_id = c.id
  where c.id = p_contract and l.svc_code = p_svc and p_day >= c.valid_from and (c.valid_to is null or p_day <= c.valid_to)
    and (l.valid_from is null or p_day >= l.valid_from) and (l.valid_to is null or p_day <= l.valid_to)
    and (l.port_code is null or l.port_code = p_port) and (l.container_size is null or l.container_size = p_size)
  order by (l.port_code is not null) desc, (l.container_size is not null) desc limit 1;
end $function$;

CREATE OR REPLACE FUNCTION ops.fn_tariff_or_standard(p_shipment uuid, p_contract uuid, p_svc text, p_port text, p_size text, p_day date)
 RETURNS TABLE(free_days integer, currency text, label text, basis text, steps jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
  return query
  with own as (select * from ops.fn_tariff(p_contract, p_svc, p_port, p_size, p_day))
  select * from own
  union all
  -- the standard price is one price: it counts from the first charged day, also when other free days were typed
  (select f.free_days, f.currency, f.label, f.basis, jsonb_set(f.steps, '{0,from}', '1')
    from public.shipments s join public.modules m on m.id = s.module_id and m.scope::text <> 'LOCAL'
    join ops.contract c on c.standard_for = case m.direction::text when 'OUTBOUND' then 'EXPORT' else 'IMPORT' end cross join lateral ops.fn_tariff(c.id, p_svc, p_port, p_size, p_day) f
    where s.id = p_shipment and s.mot_code = 'FCL' and not exists (select 1 from own) order by c.valid_from desc limit 1);
end $function$;

CREATE OR REPLACE FUNCTION ops.fn_unit_days(p_shipment uuid, p_today date DEFAULT CURRENT_DATE)
 RETURNS TABLE(unit_id uuid, arrived_on date, ended_on date, running boolean, days integer, free_days integer, charged_days integer, amount numeric, currency text, source text, gate_on date, port_charged integer, port_amount numeric)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
  return query
  with u as (
    select x.id, x.shipment_id, x.size_type, x.free_days, x.per_day, case when p.export then p.taken::date else coalesce(x.arrived_on, p.at::date) end as day0, p.port, p.export,
      case when p.export then coalesce(x.left_on, x.returned_on, p.gone::date) else x.returned_on end as returned_on,
      -- when it left the port: its own day, else that of the shipment while no container has a day of its own
      least(coalesce(x.left_on, case when bool_or(x.left_on is not null) over () then null else coalesce(p.gone, p.delivered)::date end, x.returned_on), x.returned_on) as gate_on
    from ops.consignment_unit x cross join lateral ops.fn_port_dates(x.shipment_id) p where x.shipment_id = p_shipment and x.unit_type = 'CONTAINER'
  ), t as (
    select u.id, u.export, u.day0, u.returned_on, u.gate_on, coalesce(u.returned_on, p_today) as day9, coalesce(u.free_days, c.free_days, k.free_days) as free, coalesce(u.per_day, c.demurrage_per_day) as price,
      case when coalesce(u.per_day, c.demurrage_per_day) is null then k.currency else c.demurrage_currency end as cur, k.steps, k.basis,
      case when coalesce(u.per_day, c.demurrage_per_day) is null then k.label end as src
    from u left join ops.shipment_cargo c on c.shipment_id = u.shipment_id
    left join lateral ops.fn_tariff_or_standard(u.shipment_id, c.demurrage_contract_id, 'DDEM', u.port, coalesce(goods_services.fn_feet(u.size_type)::text, c.container_size), u.day0) k on true
  ), d as (select t.*, greatest(t.day9 - t.day0, 0) as n, greatest(t.day9 - t.day0 - t.free, 0) as over, case when t.export then 0 else greatest(least(t.gate_on, t.day9) - t.day0 - t.free, 0) end as port_over from t)
  select d.id, d.day0, d.returned_on, d.returned_on is null and d.day0 is not null, d.n, d.free, d.over, ops.fn_days_price(d.free, d.over, d.price, d.basis, d.steps), d.cur, d.src,
    d.gate_on, d.port_over, ops.fn_days_price(d.free, d.port_over, d.price, d.basis, d.steps)
  from d;
end $function$;

CREATE OR REPLACE FUNCTION public.fn_equipment_said(p_shipment uuid)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
  return (
  -- the pieces are whole, volume and weight have two decimals
  select '(' || string_agg(case when e.code in ('CBM', 'KGM') then to_char(e.quantity, 'FM99999999990.00') else trim_scale(e.quantity)::text end || '/' || e.code, ', ' order by e.place, e.code) || ')' from ops.fn_equipment(p_shipment) e);
end $function$;

CREATE OR REPLACE FUNCTION public.fn_my_map(p_company uuid DEFAULT NULL::uuid, p_routes boolean DEFAULT true, p_find text[] DEFAULT NULL::text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_admin boolean := public.is_platform_admin(); v_dir uuid[] := public.fn_director_companies(); v_t uuid := public.current_tenant_id(); r jsonb;
  v_scope uuid[] := case when v_admin then case when p_company is not null then array[p_company] end
    when cardinality(v_dir) > 0 then case when p_company is null then v_dir else array(select unnest(v_dir) intersect select p_company) end
    else array[v_t] end;
  v_off text[] := array(select m.code::text from public.modules m where m.id = any(public.fn_my_modules_off()));
begin
  perform public.fn_need_my_map();
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  -- an organization keeps its sample shipments only until it has a real one with its ports filled in
  with live as materialized (
    select * from ops.fn_map_shipments(v_scope, p_find) s where s.module_code <> all(v_off)
  ), sh as (
    select m.* from public.map_shipments m
    where p_find is null and (v_scope is null or m.tenant_id = any(v_scope)) and (m.module_code is null or m.module_code <> all(v_off))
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
    'is_admin', v_admin or cardinality(v_dir) > 0, 'is_director', not v_admin and cardinality(v_dir) > 0, 'now', now(), 'categories', ops.fn_categories(), 'statuses', public.fn_shipment_statuses(),
    'shipments', coalesce((select jsonb_agg(jsonb_build_object('truck', (select case when x.mot_code = 'DEX' then 'DEX' else x.truck_code end from public.shipments x where x.id = sh.shipment_id)) || jsonb_build_object(
        'id', sh.id, 'organization_id', sh.tenant_id, 'company', co.legal_name_en, 'acid', sh.acid, 'reference', sh.reference, 'shipment_id', sh.shipment_id,
        'direction', sh.direction, 'module', sh.module_code, 'mode', sh.mode,
        'mots', (select jsonb_agg(distinct x.mot) from (select ops.fn_mot(l.mode) as mot from ops.leg l where l.shipment_id = sh.shipment_id) x where x.mot is not null), 'load', sh.load_type, 'status', sh.status, 'status_at', sh.status_at,
        'carrier_key', sh.carrier_key, 'carrier_kind', sh.carrier_kind, 'carrier_name', sh.carrier_name, 'carrier_ident', sh.carrier_ident,
        'voyage', sh.voyage, 'bl_awb', sh.bl_awb, 'containers', to_jsonb(sh.containers),
        'origin_code', sh.origin_code, 'origin', coalesce(po.name, uo.unl_name), 'origin_country', coalesce(po.country_code, uo.cnt_code),
        'dest_code', sh.dest_code, 'dest', coalesce(pd.name, ud.unl_name), 'dest_country', coalesce(pd.country_code, ud.cnt_code),
        'customs', coalesce(pc.name, uc.unl_name), 'customs_code', sh.customs_code, 'place_code', sh.place_code, 'place', coalesce(fp.name, pp.name, up.unl_name),
        'place_kind', coalesce(fp.kind, pp.kind, case when up.cross_border and sh.mode = 'LAND' then 'CUSTOMS' when up.seaport and sh.mode <> 'AIR' then 'PORT' when up.airport then 'AIRPORT' when up.unl_code is not null then 'SITE' end),
        'lat', case when sh.status = 'IN_TRANSIT' and pos.lat is not null then pos.lat else sh.lat end,
        'lon', case when sh.status = 'IN_TRANSIT' and pos.lon is not null then pos.lon else sh.lon end,
        'shipper', sh.shipper, 'consignee', sh.consignee, 'goods', sh.goods, 'hs_code', sh.hs_code,
        'packages', sh.packages, 'gross_kg', sh.gross_kg, 'cbm', sh.cbm, 'incoterm', sh.incoterm,
        'value', sh.value_amount, 'currency', sh.currency, 'etd', sh.etd, 'eta', sh.eta, 'is_sample', sh.is_sample,
        'lsp', pos.operator,
        -- a real shipment under way: the page estimates where it is from its ports and dates
        'ends', case when not sh.is_sample and sh.carrier_key like 'EST-%' then jsonb_build_array(coalesce(fa.lat, uo.lat), coalesce(fa.lon, uo.lon), coalesce(fb.lat, ud.lat), coalesce(fb.lon, ud.lon)) end,
        -- free days and storage at the port of arrival, of an export at the port of loading; a sample shows days only, never an amount
        'port', case when sh.direction = 'IMPORT' then case when sh.is_sample
          then case when sh.mode <> 'LAND' and sh.status in ('ARRIVED', 'AT_CUSTOMS', 'CLEARED', 'DELIVERED') then jsonb_build_object('at', least(sh.eta, sh.status_at),
            'out', case when sh.status = 'DELIVERED' then sh.status_at end, 'back', case when sh.status = 'DELIVERED' then sh.status_at end,
            'free', case when sh.mode = 'SEA' then 14 end, 'store_free', 5) end
          else ops.fn_port_days(sh.shipment_id) end when sh.direction = 'EXPORT' and sh.mode = 'SEA' and not sh.is_sample then ops.fn_port_days(sh.shipment_id) end,
        'cx', coalesce(sh.customs, case when sh.is_sample then public.fn_map_sample_customs(sh.direction, sh.status, sh.reference, sh.hs_code, sh.value_amount, sh.currency, sh.mode) end)
      ) || jsonb_build_object(
        -- an own status of the Portal Super Admin whose event is recorded; the map itself keeps the status of the app
        'own', case when not sh.is_sample then (select jsonb_strip_nulls(jsonb_build_object('name', x.name, 'color', x.color)) from ops.status_value x join ops.milestone e on e.shipment_id = sh.shipment_id and e.event_code = x.event_code and e.actual_at is not null
          where x.own and x.area = 'LOGISTICS' and x.after_code = sh.status order by x.position desc limit 1) end,
        'border', case when sh.mode = 'LAND' and up.cross_border then ops.fn_border_twin(up.unl_code) end, 'category', (select ops.fn_category_of((select x.mot_code from public.shipments x where x.id = sh.shipment_id),
          coalesce((select l.mode from ops.leg l where l.shipment_id = sh.shipment_id order by l.seq limit 1), sh.mode), sh.direction = 'LOCAL')), 'equipment', public.fn_equipment_said(sh.shipment_id),
        -- each of its trucks: number, variant code, driver and weight, only of shipments whose booking this person may open (the scope of both is the same: public.fn_shipment_booking)
        'trucks', (select jsonb_agg(jsonb_build_object('no', u.container_no, 'code', coalesce(u.size_type, ''), 'driver', u.driver_name, 'phone', u.driver_phone, 'kg', u.gross_kg) order by u.line_no, u.container_no) from ops.consignment_unit u
          where u.shipment_id = sh.shipment_id and u.unit_type = 'TRAILER'), 'ucr', case when sh.direction = 'EXPORT' then ops.fn_customs_ref(sh.shipment_id, 'UCR') end) order by sh.eta) from sh
      left join core.organizations co on co.organization_id = sh.tenant_id
      left join public.map_places po on po.code = sh.origin_code
      left join public.map_places pd on pd.code = sh.dest_code
      left join public.map_places pc on pc.code = sh.customs_code
      left join public.map_places pp on pp.code = sh.place_code
      left join md.unl uo on uo.unl_code = sh.origin_code
      left join md.unl ud on ud.unl_code = sh.dest_code
      left join md.unl uc on uc.unl_code = sh.customs_code
      left join md.unl up on up.unl_code = sh.place_code
      left join lateral ops.fn_facility_place(case when not sh.is_sample and length(sh.place_code) = 36 then sh.place_code::uuid end) fp on true
      -- a truck drives between its two facilities, not between the ports of its towns
      left join ops.shipment_plan tr on tr.shipment_id = sh.shipment_id and not sh.is_sample and sh.mode = 'LAND' and sh.status = 'IN_TRANSIT' and sh.place_code is null
        and not exists (select 1 from ops.leg l where l.shipment_id = sh.shipment_id and l.mode ~* 'rail')
      left join lateral ops.fn_facility_place(tr.origin_site) fa on true
      left join lateral ops.fn_facility_place(tr.destination_site) fb on true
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
        from (select distinct co.organization_id as id, co.legal_name_en as name from (select tenant_id from public.map_shipments union select s.tenant_id from public.shipments s where not s.is_test and s.status <> 'CANCELLED'
          union select o.organization_id from core.organizations o join core.org_role r on r.org_uid = o.org_uid where v_admin and r.role = 'PCL' and r.active) m
          join core.organizations co on co.organization_id = m.tenant_id where v_admin or m.tenant_id = any(v_dir)) x), '[]'::jsonb) end
  ) into r;
  return r;
end $function$;
