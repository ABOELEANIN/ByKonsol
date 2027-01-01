-- My MAP opens faster. With 226 shipments in each organization its data took 2 to 6 seconds, and a page is cut off at 8 seconds. More than half of that went into planning: a function in the
-- language SQL is planned again at every call, and these ten call each other for every shipment. In PL/pgSQL the plan is kept. Nothing else changes: the queries are the same, letter by letter,
-- and the answer of public.fn_my_map is the same (docs/adr/0128).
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
