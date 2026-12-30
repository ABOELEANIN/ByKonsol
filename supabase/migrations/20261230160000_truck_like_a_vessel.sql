-- The truck number is for a truck what the vessel name is for a ship, and its loading date what the voyage number is (docs/adr/0070): ops.leg.vessel_or_flight and ops.leg.voyage.
-- The loading date is kept as a day, YYYY-MM-DD. Shipments of one organization with the same truck number and loading date travel in one truck.
set local lock_timeout = '3s';

-- Each change is made in the function as it is now; a text that is not found once stops the migration.
create or replace function pg_temp.change(p_fn regprocedure, variadic p_pairs text[]) returns void language plpgsql as $function$
declare d text := pg_get_functiondef(p_fn); i int;
begin
  for i in 1 .. cardinality(p_pairs) by 2 loop
    if length(d) - length(replace(d, p_pairs[i], '')) <> length(p_pairs[i]) then raise exception '%: % was not found once', p_fn, p_pairs[i]; end if;
    d := replace(d, p_pairs[i], p_pairs[i + 1]);
  end loop;
  execute d;
end $function$;

-- 1. The booking of a truck asks for both. The loading date of the truck is the expected loading date too; only several shippers or consignees still have one each.
select pg_temp.change('ops.fn_booking_fields(uuid)',
  $a$      when x.home then '{"show": ["carrier", "vessel", "etd", "eta"], "need": ["vessel", "etd", "eta"]}'$a$,
  $b$      when x.home and x.mode = 'ROAD' then '{"show": ["carrier", "vessel", "voyage", "etd", "eta"], "need": ["vessel", "voyage", "etd", "eta"]}'
      when x.home then '{"show": ["carrier", "vessel", "etd", "eta"], "need": ["vessel", "etd", "eta"]}'$b$,
  $a$      when x.mode in ('ROAD', 'RAIL') then$a$,
  $b$      when x.mode = 'ROAD' then '{"show": ["carrier", "vessel", "voyage", "docs", "gate", "etd", "eta"], "need": ["vessel", "voyage", "etd", "eta"]}'
      when x.mode = 'RAIL' then$b$,
  $a$'answer', '["confirmation", "loading"]'::jsonb, 'answer_need', case when x.home then '[]' else '["confirmation", "loading"]' end::jsonb,$a$,
  $b$'answer', case when x.one_day then '["confirmation"]' else '["confirmation", "loading"]' end::jsonb, 'answer_need', case when x.home then '[]' when x.one_day then '["confirmation"]' else '["confirmation", "loading"]' end::jsonb,$b$,
  $a$ops.fn_mot(l.mode) as mode from public.shipments s$a$,
  $b$ops.fn_mot(l.mode) as mode, coalesce(ops.fn_mot(l.mode) = 'ROAD', false) and (select count(*) from ops.fn_booking_parties(p_shipment)) < 2 as one_day from public.shipments s$b$);

select pg_temp.change('ops.fn_booking_write(uuid, jsonb, text)',
  $a$  if (v ->> 'eta')::timestamptz <$a$,
  $b$  -- the loading date of a truck is a day, written the same way by everybody
  if f ->> 'mode' = 'ROAD' and p ? 'voyage' and v ->> 'voyage' is not null then
    if ops.to_ts(v ->> 'voyage') is null then raise exception 'Enter the date and the time' using errcode = 'BKORD'; end if;
    v := v || jsonb_build_object('voyage', to_char(ops.to_ts(v ->> 'voyage') at time zone 'UTC', 'YYYY-MM-DD'));
  end if;
  if f ->> 'mode' = 'ROAD' and ops.fn_booking_day(v ->> 'voyage') > ops.fn_booking_day(v ->> 'etd') then raise exception 'The loading date cannot be after the departure' using errcode = 'BKORD'; end if;
  if (v ->> 'eta')::timestamptz <$b$);

select pg_temp.change('ops.fn_booking_answer_write(uuid, jsonb, boolean, text)',
  $a$    v_day := case when p ? 'loading' then$a$,
  $b$    v_day := case when ops.fn_booking_fields(p_shipment) ->> 'mode' = 'ROAD' then ops.fn_booking_day(d ->> 'voyage') when p ? 'loading' then$b$);

-- 2. My MAP: one truck for the same number and loading date, whatever the towns and the dates of its shipments; spaces, hyphens and capitals in the number do not matter
select pg_temp.change('ops.fn_map_shipments(uuid[], text[])',
  $a$    'EST-' || case when b.vessel is null then b.id::text$a$,
  $b$    -- and those on the same truck with the same loading date share one truck
    'EST-' || case when b.vessel is null then b.id::text
      when b.road and b.voyage is not null then md5(concat_ws('|', b.tenant_id, 'TRUCK', regexp_replace(lower(b.vessel), '[\s-]+', '', 'g'), b.voyage))$b$);

-- 3. The trucks from before: the day they were loaded, else the day they left
update ops.leg l set voyage = to_char(x.day at time zone 'UTC', 'YYYY-MM-DD')
from (select m.shipment_id, coalesce(max(m.actual_at) filter (where m.event_code = 'LOADED'), max(m.planned_at) filter (where m.event_code = 'SHIPPER_LOADED'), max(coalesce(m.actual_at, m.planned_at)) filter (where m.event_code = 'DEPARTURE')) as day
  from ops.milestone m where m.event_code in ('LOADED', 'SHIPPER_LOADED', 'DEPARTURE') group by m.shipment_id) x
where x.shipment_id = l.shipment_id and x.day is not null and l.seq = 1 and ops.fn_mot(l.mode) = 'ROAD' and nullif(btrim(l.vessel_or_flight), '') is not null and nullif(btrim(l.voyage), '') is null;

comment on column ops.leg.vessel_or_flight is 'Vessel name, flight or truck number: what the goods travel with';
comment on column ops.leg.voyage is 'Voyage number of a vessel, flight number, or the loading date of a truck (YYYY-MM-DD)';

select public.fn_app_change_note('Shipments', 'A truck is identified by its truck number and its truck loading date, the way a ship is by vessel and voyage. Both are asked for in STEP 4, THE JOURNEY, by the Logistics team and in the portal of the service provider, and stand on the road consignment note. On My MAP, shipments of one organization with the same truck number and loading date travel in one truck. Pages /shipments and /my-map.');
