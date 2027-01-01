-- The truck number and the loading date of a truck (docs/adr/0070) are what vessel and voyage are for a ship. L-O3 (LIN by truck) was booked in 89_till_loaded_by_flow.sql.
set client_min_messages = warning;
set role authenticated;
select t.as_person('manager');
select t.ok('a truck like a vessel', 'its booking needs the truck number and the loading date, and asks for no second loading date', t.journey('L-O3') -> 'fields' @> '{"mode": "ROAD", "need": ["vessel", "voyage", "etd", "eta"], "answer": ["confirmation"]}'
  and not t.journey('L-O3') #> '{fields,answer}' ? 'loading', (t.journey('L-O3') -> 'fields')::text);
select t.refused('a truck like a vessel', 'a request without the loading date', t.ask('L-O3', false, t.by_truck(1, '08:00') || '{"voyage": ""}'), 'or send it blank');
select t.refused('a truck like a vessel', 'a loading date that is no date', t.ask('L-O3', false, t.by_truck(1, '08:00') || '{"voyage": "D1"}'), 'Enter the date');
select t.refused('a truck like a vessel', 'a loading date after the departure', t.ask('L-O3', false, t.by_truck(1, '08:00') || jsonb_build_object('voyage', t.day(21))), 'loading date cannot be after');
do $$ begin perform t.do(t.ask('L-O3', false, t.by_truck(1, '08:00') || jsonb_build_object('voyage', t.day(19) || 'T10:00:00Z'))); end $$;
select t.as_person('sea_person');
do $$ begin perform t.do(t.answer('L-O3', jsonb_build_object('voyage', t.day(18)))); end $$;
select t.as_person('manager');
select t.ok('a truck like a vessel', 'it is kept as a day, what was asked stays to read, and the expected loading at the shipper follows it', t.journey('L-O3') #>> '{now,voyage}' = t.day(18) and t.journey('L-O3') #>> '{booking,asked,voyage}' = t.day(19)
  and (t.journey('L-O3') #>> '{now,loading}')::timestamptz = (t.day(18) || 'T00:00:00Z')::timestamptz, t.journey('L-O3')::text);
reset role;

-- ---------- My MAP: one truck ----------
create temp table before_truck as select l.shipment_id, l.mode, l.load_type, l.vessel_or_flight, l.voyage from ops.leg l where l.seq = 1 and l.shipment_id in (t.id('L-O3'), t.id('L-O4'));
create function pg_temp.keys(a text, a_day text, b text, b_day text) returns boolean language plpgsql as $$
begin
  update ops.leg set mode = 'LAND', load_type = 'ILTL', vessel_or_flight = a, voyage = a_day where shipment_id = t.id('L-O3') and seq = 1;
  update ops.leg set mode = 'LAND', load_type = 'ILTL', vessel_or_flight = b, voyage = b_day where shipment_id = t.id('L-O4') and seq = 1;
  return (select count(distinct m.carrier_key) = 1 and count(*) = 2 from ops.fn_map_shipments(array[t.id('NILE')], null) m where m.shipment_id in (t.id('L-O3'), t.id('L-O4')));
end $$;
select t.ok('a truck like a vessel', 'the same number and loading date is one truck, also to other towns and written another way', pg_temp.keys('ABC 123', '2026-12-01', 'abc-123', '2026-12-01'));
select t.ok('a truck like a vessel', 'another loading date is another trip', not pg_temp.keys('ABC 123', '2026-12-01', 'ABC 123', '2026-12-02'));
select t.ok('a truck like a vessel', 'another number is another truck', not pg_temp.keys('ABC 123', '2026-12-01', 'ABC 124', '2026-12-01'));
update ops.leg l set mode = x.mode, load_type = x.load_type, vessel_or_flight = x.vessel_or_flight, voyage = x.voyage from before_truck x where x.shipment_id = l.shipment_id and l.seq = 1;
