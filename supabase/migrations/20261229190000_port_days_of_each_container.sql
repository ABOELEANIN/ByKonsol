-- My MAP: a timer per container. Demurrage counts down to the end of the free days, storage counts up from the arrival (owner, 29 December 2026).
-- The free days are those of public.fn_my_map until now: typed on the container or the shipment, else of its contract or tariff (ops.tariff_line).
set local lock_timeout = '3s';

create function ops.fn_port_containers(p_shipment uuid, p_at timestamptz, p_out timestamptz, p_back timestamptz) returns jsonb
language sql stable security definer set search_path to '' as $$
  -- a container with days of its own is counted in whole days, as in ops.fn_unit_days; without them the hour of the arrival of the shipment counts for all
  with o as (select bool_or(x.arrived_on is not null or x.returned_on is not null) as own, bool_or(x.left_on is not null) as gone
    from ops.consignment_unit x where x.shipment_id = p_shipment and x.unit_type = 'CONTAINER')
  select coalesce(jsonb_agg(jsonb_build_object('no', u.container_no, 'size', u.size_type,
      'at', case when p_at::date = d.arrived_on then p_at else d.arrived_on::timestamp at time zone 'UTC' end,
      'ends', case when o.own then (d.arrived_on + d.free_days + 1)::timestamp at time zone 'UTC' else p_at + make_interval(days => d.free_days) end,
      'back', case when o.own then d.ended_on::timestamp at time zone 'UTC' else p_back end,
      'over', case when o.own and not d.running then d.charged_days end,
      'out', coalesce(u.left_on::timestamp at time zone 'UTC', u.returned_on::timestamp at time zone 'UTC', case when not o.gone then p_out end)) order by u.container_no, u.id), '[]')
  from o cross join ops.fn_unit_days(p_shipment) d join ops.consignment_unit u on u.id = d.unit_id
  where d.arrived_on is not null
$$;
comment on function ops.fn_port_containers(uuid, timestamptz, timestamptz, timestamptz) is 'For each container of a shipment that arrived: when its free days end, when it left the port and when it was returned. Only ops.fn_port_days calls it.';
revoke all on function ops.fn_port_containers(uuid, timestamptz, timestamptz, timestamptz) from public, anon, authenticated;

do $do$ declare v text := pg_get_functiondef('ops.fn_port_days(uuid)'::regprocedure); a text := E'\n  from public.shipments s\n  left join ops.shipment_cargo c on c.shipment_id = s.id'; begin
  if length(v) - length(replace(v, a, '')) <> length(a) then raise exception 'ops.fn_port_days: the place for the containers was not found once'; end if;
  execute replace(v, a, E'\n    -- asked only for a shipment with containers: My MAP asks for every shipment at once
    || case when exists (select 1 from ops.consignment_unit x where x.shipment_id = s.id and x.unit_type = ''CONTAINER'')
      then jsonb_build_object(''each'', ops.fn_port_containers(s.id, m.at, coalesce(m.gone, m.delivered, done.at), coalesce(m.back, done.at))) else ''{}'' end' || a);
end $do$;

select public.fn_app_change_note('My MAP', 'Each container of an import by sea has two running timers on My MAP, with days, hours, minutes and seconds: demurrage counts down the free days that are left and then counts the time over them, storage counts up the time in the port. They stand on the card of the shipment for each container, and in the list and over the cargo in the close-up for the container that is the most urgent. Demurrage is counted for FCL only.');
