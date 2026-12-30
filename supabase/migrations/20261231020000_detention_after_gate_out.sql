-- Demurrage and detention of an import (owner, 30 December 2026; docs/adr/0075): demurrage counts from the arrival until the container leaves the port, detention from there until it is back empty.
-- The free days are one total for both, used first in the port. A day of detention costs the same as a day of demurrage. The days of an export are all detention (docs/adr/0076). Storage counts as before.
set local lock_timeout = '3s';

create function ops.fn_days_price(p_free integer, p_over integer, p_price numeric, p_basis text, p_steps jsonb) returns numeric language sql immutable set search_path to '' as $$
  select case when p_over is null then null when p_over = 0 then 0 when p_price is not null then p_over * p_price
    when p_basis is distinct from 'SHIPMENT' then (select case when count(p.price) = count(*) then sum(p.price) end from generate_series(p_free + 1, p_free + p_over) g(day)
      left join lateral (select (e ->> 'price')::numeric as price from jsonb_array_elements(p_steps) e where (e ->> 'from')::int <= g.day order by (e ->> 'from')::int desc limit 1) p on true) end
$$;
comment on function ops.fn_days_price(integer, integer, numeric, text, jsonb) is 'What the first days over the free ones cost for one container: at a typed price, else at the steps of the tariff. Only ops.fn_unit_days calls it.';

-- two more columns, so the function is made again; nothing in the database is built on it but functions that look it up by name
drop function ops.fn_unit_days(uuid, date);
create function ops.fn_unit_days(p_shipment uuid, p_today date default current_date)
returns table (unit_id uuid, arrived_on date, ended_on date, running boolean, days integer, free_days integer, charged_days integer, amount numeric, currency text, source text, gate_on date, port_charged integer, port_amount numeric)
language sql stable set search_path to '' as $$
  with u as (
    select x.id, x.shipment_id, x.size_type, x.free_days, x.per_day, coalesce(x.arrived_on, p.at::date) as day0, p.port, p.export,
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
  from d
$$;
comment on function ops.fn_unit_days(uuid, date) is 'The days of every container of a shipment and what they cost: charged_days and amount for demurrage and detention together, port_charged and port_amount for demurrage alone (until gate_on; none for an export)';
revoke all on function ops.fn_unit_days(uuid, date), ops.fn_days_price(integer, integer, numeric, text, jsonb) from public, anon;
grant execute on function ops.fn_unit_days(uuid, date), ops.fn_days_price(integer, integer, numeric, text, jsonb) to authenticated, service_role;

-- each old text must stand there exactly once
create function pg_temp.swap(f regprocedure, variadic pairs text[]) returns void language plpgsql as $$
declare v text := pg_get_functiondef(f); begin
  for i in 1 .. array_length(pairs, 1) by 2 loop
    if length(v) - length(replace(v, pairs[i], '')) <> length(pairs[i]) then raise exception '%: this place was not found once: %', f, pairs[i]; end if;
    v := replace(v, pairs[i], pairs[i + 1]);
  end loop;
  execute v;
end $$;
select pg_temp.swap('ops.fn_port_containers(uuid, timestamptz, timestamptz, timestamptz)', $q$'over', case when o.own and not d.running then d.charged_days end,$q$,
    $q$'over', case when o.own and not d.running then d.charged_days end, 'port_over', case when o.own and d.gate_on is not null then d.port_charged end,$q$,
    $q$coalesce(u.left_on::timestamp at time zone 'UTC', u.returned_on::timestamp at time zone 'UTC', case when not o.gone or d.ended_on is not null then p_out end)$q$,
    -- a container with its own day of return left the port with the shipment, not on the day of the return
    $q$case when u.left_on is null and u.returned_on is null then case when not o.gone or d.ended_on is not null then p_out end else d.gate_on::timestamp at time zone 'UTC' end$q$),
  pg_temp.swap('ops.fn_port_days(uuid)', $q$'cur', max(u.currency)))$q$, $q$'cur', max(u.currency),
        'gone', bool_or(u.gate_on is not null), 'port_over', max(u.port_charged), 'away_over', max(u.charged_days - u.port_charged) filter (where u.gate_on is not null),
        'port_cost', case when bool_and((case when u.gate_on is null then u.amount else u.port_amount end) is not null) and count(distinct u.currency) = 1 then sum(case when u.gate_on is null then u.amount else u.port_amount end) end))$q$);

select public.fn_app_change_note('My MAP', 'For an FCL import demurrage counts from the arrival at the port until the containers leave it, and detention from there until the empty containers are returned. The free days are shared: the port uses them first, detention gets the rest. A day of detention costs the same as a day of demurrage. My MAP shows a detention timer for each container that left the port, and the days of the containers in the landed cost show both.');
