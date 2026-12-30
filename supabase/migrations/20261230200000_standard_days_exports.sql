-- An FCL export follows the standard tariff of demurrage and storage too (owner, 30 December 2026; docs/adr/0067).
-- As the shipping lines in Egypt count it, the days of an export run at the port of loading: from the day the full containers entered it (PORT_IN) until they are loaded on the vessel.
set local lock_timeout = '3s';

-- The dates between which the days of a shipment count, and the port where they do
create function ops.fn_port_dates(p_shipment uuid) returns table (export boolean, port text, at timestamptz, gone timestamptz, delivered timestamptz, back timestamptz)
  language sql stable set search_path to '' as $$
  select w.export, case when w.export then s.port_of_loading else s.port_of_discharge end,
    case when w.export then w.entered else d.arrived end, case when w.export then b.loaded else d.gone end,
    case when not w.export then d.delivered end, case when w.export then b.loaded else d.back end
  from public.shipments s join public.modules m on m.id = s.module_id
  cross join lateral (select max(x.actual_at) filter (where x.event_code = 'ARRIVAL') as arrived, max(x.actual_at) filter (where x.event_code = 'GATE_OUT') as gone,
      min(x.actual_at) filter (where x.event_code in ('DELIVERED', 'RECEIVED', 'ARRIVED_SITE')) as delivered, max(x.actual_at) filter (where x.event_code = 'EMPTY_RETURNED') as back,
      max(x.actual_at) filter (where x.event_code = 'PORT_IN') as port_in, max(x.actual_at) filter (where x.event_code = 'ON_BOARD') as on_board,
      max(x.actual_at) filter (where x.event_code = 'LOADED') as loaded, max(x.actual_at) filter (where x.event_code = 'DEPARTURE') as left_port
    from ops.milestone x where x.shipment_id = s.id) d
  cross join lateral (select m.direction::text = 'OUTBOUND' and m.scope::text <> 'LOCAL' as export, case when s.mot_code = 'FCL' then d.port_in end as entered) w
  -- a loading recorded before the containers entered the port was the loading of the truck
  cross join lateral (select coalesce(d.on_board, case when d.loaded::date >= w.entered::date then d.loaded end, case when d.left_port::date >= w.entered::date then d.left_port end) as loaded) b
  where s.id = p_shipment
$$;
revoke all on function ops.fn_port_dates(uuid) from public, anon;
grant execute on function ops.fn_port_dates(uuid) to authenticated, service_role;
comment on function ops.fn_port_dates(uuid) is 'Between which dates demurrage and storage of a shipment count: an import from its arrival, an FCL export from the day its containers entered the port of loading (PORT_IN) until they are on the vessel (ON_BOARD, else LOADED, else DEPARTURE)';

-- each old text must stand there exactly once
create function pg_temp.swap(f regprocedure, variadic pairs text[]) returns void language plpgsql as $$
declare v text := pg_get_functiondef(f); begin
  for i in 1 .. array_length(pairs, 1) by 2 loop
    if length(v) - length(replace(v, pairs[i], '')) <> length(pairs[i]) then raise exception '%: this place was not found once: %', f, pairs[i]; end if;
    v := replace(v, pairs[i], pairs[i + 1]);
  end loop;
  execute v;
end $$;
select pg_temp.swap('ops.fn_port_days(uuid)', $q$cross join lateral (select max(x.actual_at) filter (where x.event_code = 'ARRIVAL') as at,
      max(x.actual_at) filter (where x.event_code = 'GATE_OUT') as gone,
      min(x.actual_at) filter (where x.event_code in ('DELIVERED', 'RECEIVED', 'ARRIVED_SITE')) as delivered,
      max(x.actual_at) filter (where x.event_code = 'EMPTY_RETURNED') as back
    from ops.milestone x where x.shipment_id = s.id) m$q$, 'cross join lateral ops.fn_port_dates(s.id) m',
    $q$'DDEM', s.port_of_discharge$q$, $q$'DDEM', m.port$q$, $q$'DSTG', s.port_of_discharge$q$, $q$'DSTG', m.port$q$),
  pg_temp.swap('ops.fn_unit_days(uuid, date)', $q$select x.*, coalesce(x.arrived_on, (select m.actual_at::date from ops.milestone m where m.shipment_id = x.shipment_id and m.event_code = 'ARRIVAL')) as day0
    from ops.consignment_unit x where$q$, $q$select x.id, x.shipment_id, x.size_type, x.free_days, x.per_day, coalesce(x.arrived_on, p.at::date) as day0, p.port,
      case when p.export then coalesce(x.left_on, x.returned_on, p.gone::date) else x.returned_on end as returned_on
    from ops.consignment_unit x cross join lateral ops.fn_port_dates(x.shipment_id) p where$q$, $q$'DDEM', s.port_of_discharge$q$, $q$'DDEM', u.port$q$, 'from u join public.shipments s on s.id = u.shipment_id left join', 'from u left join'),
  pg_temp.swap('ops.fn_port_containers(uuid, timestamptz, timestamptz, timestamptz)', 'case when not o.gone then p_out end', 'case when not o.gone or d.ended_on is not null then p_out end'),
  pg_temp.swap('ops.fn_tariff_or_standard(uuid, uuid, text, text, text, date)', $q$m.id = s.module_id and m.direction::text = 'INBOUND' and m.scope::text <> 'LOCAL'$q$, $q$m.id = s.module_id and m.scope::text <> 'LOCAL'$q$),
  pg_temp.swap('ops.fn_service_rates(uuid)', $q$x.mot_code = 'FCL' and m.direction::text = 'INBOUND' and m.scope::text <> 'LOCAL'$q$, $q$x.mot_code = 'FCL' and m.scope::text <> 'LOCAL'$q$),
  pg_temp.swap('public.fn_my_map(uuid, boolean, text[])', '-- free days and storage at the port of arrival;', '-- free days and storage at the port of arrival, of an export at the port of loading;',
    'else ops.fn_port_days(sh.shipment_id) end end,', $q$else ops.fn_port_days(sh.shipment_id) end when sh.direction = 'EXPORT' and sh.mode = 'SEA' and not sh.is_sample then ops.fn_port_days(sh.shipment_id) end,$q$),
  -- the card on the page of the shipment: an export has the day of entering the port instead of the return of the empty containers
  pg_temp.swap('public.fn_shipment_port_days(uuid)', $q$jsonb_build_object('at', a.actual_at, 'out', g.actual_at,$q$, $q$jsonb_build_object('export', p.export, 'at', p.at, 'out', case when p.export then p.gone else g.actual_at end,$q$,
    $q$and m.direction::text = 'INBOUND' and m.scope::text <> 'LOCAL'$q$, $q$and m.scope::text <> 'LOCAL' and (m.direction::text = 'INBOUND' or s.mot_code = 'FCL')
  cross join lateral ops.fn_port_dates(s.id) p$q$, $q$left join ops.milestone a on a.shipment_id = s.id and a.event_code = 'ARRIVAL'
  $q$, ''),
  pg_temp.swap('public.fn_shipment_port_days_save(uuid, jsonb)', 'ten uuid; arrived timestamptz;', 'ten uuid; arrived timestamptz; v_export boolean; v_loaded timestamptz;',
    $q$if gone > now() + interval '1 day' or$q$, $q$select p.export, p.gone into v_export, v_loaded from ops.fn_port_dates(p_shipment) p;
  if v_export and exists (select 1 from public.shipments s where s.id = p_shipment and s.mot_code is distinct from 'FCL') then raise exception 'Shipment not found'; end if;
  if gone > now() + interval '1 day' or$q$,
    $q$x.event_code = 'ARRIVAL';$q$, $q$x.event_code = 'ARRIVAL';
  if v_export then arrived := nullif(p_data ->> 'at', '')::timestamptz; back := null; end if;
  if arrived > now() + interval '1 day' and v_export then raise exception 'An actual date cannot be in the future'; end if;$q$,
    $q$values (p_shipment, ten, 'GATE_OUT', gone, 'MANUAL'), (p_shipment, ten, 'EMPTY_RETURNED', back, 'MANUAL')$q$, $q$select p_shipment, ten, e.code, e.at, 'MANUAL' from (values ('GATE_OUT', gone, not v_export), ('EMPTY_RETURNED', back, not v_export), ('PORT_IN', arrived, v_export),
    -- the loading is kept as its own event only when it differs from what the shipment knew
    ('ON_BOARD', gone, v_export and gone is distinct from v_loaded)) e (code, at, wanted) where e.wanted$q$);
comment on function ops.fn_tariff_or_standard(uuid, uuid, text, text, text, date) is 'The tariff line of the contract chosen for a shipment, else, for an FCL import or export, of the standard tariff (ops.contract.is_standard)';
comment on column ops.contract.is_standard is 'The published tariff that counts for every FCL import and export without a contract, a chosen tariff or a typed value of its own';
update ops.contract set note = replace(note, 'every FCL import without', 'every FCL import and export without') where is_standard;

select public.fn_app_change_note('Contracts and tariffs', 'The standard tariff of demurrage and storage counts for FCL exports too, at the same prices as for imports. The days of an export run at the port of loading, from the day the containers entered the port until they are loaded on the vessel. My MAP shows both timers, and the card DEMURRAGE AND STORAGE on the page of the shipment takes the two dates.');
