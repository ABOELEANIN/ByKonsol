-- A container written as 40HC or 45G1 did not find the free days and prices that a contract gives for 40 feet:
-- the contract is asked with the length of the container.
CREATE OR REPLACE FUNCTION ops.fn_unit_days(p_shipment uuid, p_today date DEFAULT CURRENT_DATE)
 RETURNS TABLE(unit_id uuid, arrived_on date, ended_on date, running boolean, days integer, free_days integer, charged_days integer, amount numeric, currency text, source text)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with u as (
    select x.*, coalesce(x.arrived_on, (select m.actual_at::date from ops.milestone m where m.shipment_id = x.shipment_id and m.event_code = 'ARRIVAL')) as day0
    from ops.consignment_unit x where x.shipment_id = p_shipment and x.unit_type = 'CONTAINER'
  ), t as (
    select u.id, u.day0, u.returned_on, coalesce(u.returned_on, p_today) as day9, coalesce(u.free_days, c.free_days, k.free_days) as free, coalesce(u.per_day, c.demurrage_per_day) as price,
      case when coalesce(u.per_day, c.demurrage_per_day) is null then k.currency else c.demurrage_currency end as cur, k.steps, k.basis,
      case when coalesce(u.per_day, c.demurrage_per_day) is null then k.label end as src
    from u join public.shipments s on s.id = u.shipment_id left join ops.shipment_cargo c on c.shipment_id = u.shipment_id
    left join lateral ops.fn_tariff(c.demurrage_contract_id, 'DDEM', s.port_of_discharge, coalesce(goods_services.fn_feet(u.size_type)::text, c.container_size), u.day0) k on true
  ), d as (select t.*, greatest(t.day9 - t.day0, 0) as n, greatest(t.day9 - t.day0 - t.free, 0) as over from t)
  select d.id, d.day0, d.returned_on, d.returned_on is null and d.day0 is not null, d.n, d.free, d.over,
    case when d.over is null then null when d.over = 0 then 0 when d.price is not null then d.over * d.price
      when d.basis is distinct from 'SHIPMENT' then (select case when count(p.price) = count(*) then sum(p.price) end from generate_series(d.free + 1, d.free + d.over) g(day)
        left join lateral (select (e ->> 'price')::numeric as price from jsonb_array_elements(d.steps) e where (e ->> 'from')::int <= g.day order by (e ->> 'from')::int desc limit 1) p on true) end,
    d.cur, d.src
  from d
$function$;

grant execute on function goods_services.fn_feet(text) to authenticated;

select public.fn_app_change_note('My MAP', 'The close-up of a port shows the free days left and the days in storage over the cargo and on every shipment of the list. A contract price for 40 feet now also counts for containers written as 40HC or 45G1.');
