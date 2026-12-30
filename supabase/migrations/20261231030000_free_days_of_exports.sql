-- An FCL export has two charges, each with its own free days, both until the containers are loaded on the vessel (owner, 30 December 2026; docs/adr/0076):
-- storage has 7 free days from the gate in of the full containers (PORT_IN), detention has 10 from the gate out of the empty ones (EMPTY_PICKED_UP).
-- The prices a day stay. Imports keep 14 free days for demurrage and detention, and no free day for storage.
set local lock_timeout = '3s';

alter table ops.contract add column standard_for text constraint contract_standard_for_check check (standard_for in ('IMPORT', 'EXPORT'));
comment on column ops.contract.standard_for is 'Which FCL shipments a standard tariff counts for; empty for every other contract';
comment on column ops.contract.is_standard is 'The published tariff that counts for every FCL import or export (standard_for) without a contract, a chosen tariff or a typed value of its own';

do $$
declare c record; l record; v uuid; w uuid; v_free int;
begin
  update ops.contract set standard_for = 'IMPORT', note = 'Counts for every FCL import without a contract, a chosen tariff or typed days and prices.' where is_standard;
  for c in select * from ops.contract where is_standard loop
    insert into ops.contract (tenant_id, party_kind, party_name, contract_no, valid_from, valid_to, currency, is_tariff, is_standard, standard_for, note)
      values (null, c.party_kind, c.party_name, case when c.contract_no like '%STORAGE' then 'STD-FCL-EXPORT-STORAGE' else 'STD-FCL-EXPORT-DETENTION' end, c.valid_from, c.valid_to, c.currency, true, true, 'EXPORT',
        'Counts for every FCL export without a contract, a chosen tariff or typed days and prices.') returning id into v;
    for l in select * from ops.tariff_line x where x.contract_id = c.id loop
      v_free := case l.svc_code when 'DSTG' then 7 else 10 end;
      insert into ops.tariff_line (contract_id, tenant_id, svc_code, port_code, container_size, basis, free_days, valid_from, valid_to)
        values (v, null, l.svc_code, l.port_code, l.container_size, l.basis, v_free, l.valid_from, l.valid_to) returning id into w;
      insert into ops.tariff_step (line_id, tenant_id, from_day, per_day) select w, null, s.from_day - l.free_days + v_free, s.per_day from ops.tariff_step s where s.line_id = l.id;
    end loop;
  end loop;
end $$;
alter table ops.contract add constraint contract_standard_has_flow check (is_standard = (standard_for is not null));

-- each old text must stand there exactly once
create function pg_temp.swap(f regprocedure, variadic pairs text[]) returns void language plpgsql as $$
declare v text := pg_get_functiondef(f); begin
  for i in 1 .. array_length(pairs, 1) by 2 loop
    if length(v) - length(replace(v, pairs[i], '')) <> length(pairs[i]) then raise exception '%: this place was not found once: %', f, pairs[i]; end if;
    v := replace(v, pairs[i], pairs[i + 1]);
  end loop;
  execute v;
end $$;
-- one date more, so the function is made again; the functions that use it look it up by name
drop function ops.fn_port_dates(uuid);
create function ops.fn_port_dates(p_shipment uuid) returns table (export boolean, port text, at timestamptz, gone timestamptz, delivered timestamptz, back timestamptz, taken timestamptz)
language sql stable set search_path to '' as $$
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
  where s.id = p_shipment
$$;
revoke all on function ops.fn_port_dates(uuid) from public, anon;
grant execute on function ops.fn_port_dates(uuid) to authenticated, service_role;
comment on function ops.fn_port_dates(uuid) is 'Between which dates the charges of a shipment count. An import: from its arrival (at). An FCL export: storage from the day its containers entered the port of loading (at, PORT_IN), detention from the day the empty ones were picked up (taken, EMPTY_PICKED_UP), both until they are on the vessel (gone: ON_BOARD, else LOADED, else DEPARTURE)';

create or replace function ops.fn_port_containers(p_shipment uuid, p_at timestamptz, p_out timestamptz, p_back timestamptz) returns jsonb language sql stable security definer set search_path to '' as $$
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
  from c where coalesce(c.day0, c.in_port, p_at::date) is not null
$$;

select pg_temp.swap('ops.fn_unit_days(uuid, date)', 'coalesce(x.arrived_on, p.at::date) as day0', 'case when p.export then p.taken::date else coalesce(x.arrived_on, p.at::date) end as day0'),
  pg_temp.swap('ops.fn_port_days(uuid)', $q$jsonb_build_object('at', m.at,$q$, $q$jsonb_build_object('at', m.at, 'since', m.taken,$q$, 'c.container_count, m.at::date) d on true', 'c.container_count, case when m.export then m.taken else m.at end::date) d on true'),
  pg_temp.swap('public.fn_shipment_port_days(uuid)', $q$'at', p.at,$q$, $q$'at', p.at, 'taken', p.taken,$q$),
  pg_temp.swap('public.fn_shipment_port_days_save(uuid, jsonb)', 'v_loaded timestamptz;', $q$v_loaded timestamptz; v_taken timestamptz := nullif(p_data ->> 'taken', '')::timestamptz;$q$,
    $q$if arrived > now() + interval '1 day' and v_export then$q$, $q$if greatest(arrived, v_taken) > now() + interval '1 day' and v_export then$q$,
    'if gone < arrived or', 'if gone < arrived or (v_export and v_taken > coalesce(arrived, gone)) or',
    $q$('PORT_IN', arrived, v_export),$q$, $q$('PORT_IN', arrived, v_export), ('EMPTY_PICKED_UP', v_taken, v_export and p_data ? 'taken'),$q$),
  pg_temp.swap('ops.fn_tariff_or_standard(uuid, uuid, text, text, text, date)', 'join ops.contract c on c.is_standard cross join', $q$join ops.contract c on c.standard_for = case m.direction::text when 'OUTBOUND' then 'EXPORT' else 'IMPORT' end cross join$q$),
  -- THE TENDER offers the standard of the same direction only
  pg_temp.swap('ops.fn_service_rates(uuid)', $q$x.mot_code = 'FCL' and m.scope::text <> 'LOCAL')$q$, $q$x.mot_code = 'FCL' and m.scope::text <> 'LOCAL' and c.standard_for = case m.direction::text when 'OUTBOUND' then 'EXPORT' else 'IMPORT' end)$q$);

select public.fn_app_change_note('My MAP', 'An FCL export has two charges with free days of their own, both until the containers are loaded on the vessel. Storage has 7 free days from the day the full containers entered the port of loading. Detention has 10 free days from the day the empty containers were picked up. After that the standard prices a day count: detention 50 USD for 20 feet and 80 USD for 40 or 45 feet, storage 250 EGP and 400 EGP. The card DETENTION AND STORAGE of the shipment takes the three dates; STEP 4 records them too.');
