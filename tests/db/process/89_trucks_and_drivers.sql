-- A line for every truck (docs/adr/0080): a shipment at home with a DBB and a JMB is booked with two trucks, each with its own number, dates and driver.
-- L-O3 (LIN by truck, service provider T-SEA) has its helpers in 89_till_loaded_by_flow.sql.
set client_min_messages = warning;
reset role;
delete from ops.load_plan l where l.shipment_id = t.id('L-O3');
with l as (insert into ops.load_plan (shipment_id, tenant_id, status, provider_organization_id, provider_key) values (t.id('L-O3'), t.id('NILE'), 'DONE', t.id('T-SEA'), t.id('T-SEA')::text) returning id)
  insert into ops.load_equipment (load_id, tenant_id, code, quantity, place) select l.id, t.id('NILE'), e.code, 1, e.place from l, (values ('DBB', 2), ('JMB', 3)) e (code, place);
create function t.lorry(n int, code text, more jsonb default '{}') returns jsonb language sql stable as $$
  select jsonb_build_object('n', n, 'code', code, 'now', jsonb_build_object('no', 'ABC ' || n, 'loading', t.day(18 + n), 'etd', t.day(19 + n), 'eta', t.day(20 + n) || 'T09:30:00Z', 'driver', 'Driver ' || n, 'phone', '0100') || more) $$;
create function t.lorries(variadic p jsonb[]) returns jsonb language sql stable as $$ select jsonb_build_object('carrier', 'Test Trucks', 'units', to_jsonb(p)) $$;
create function t.units() returns jsonb language sql stable as $$ select t.journey('L-O3') -> 'units' $$;
grant execute on all functions in schema t to public;

set role authenticated;
select t.as_person('manager');
select t.ok('trucks', 'a line for each truck, the first keeps the truck the booking had', jsonb_array_length(t.units()) = 2 and t.units() @> '[{"n": 1, "code": "DBB", "kind": "TRUCK"}, {"n": 2, "code": "JMB", "kind": "TRUCK"}]' and t.units() #>> '{0,now,no}' = 'ABC 123' and t.units() #>> '{1,now,no}' is null, t.units()::text);
select t.refused('trucks', 'a request with the details of one truck only', t.ask('L-O3', false, t.lorries(t.lorry(1, 'DBB'))), 'details of every truck');
do $$ begin perform t.do(t.ask('L-O3', true, '{}')); end $$;
select t.ok('trucks', 'a blank request empties every line', (select bool_and(u #>> '{now,no}' is null) from jsonb_array_elements(t.units()) u), t.units()::text);

select t.as_person('sea_person');
select t.refused('trucks', 'an answer with one truck, as it was before', t.answer('L-O3', t.by_truck(1, '06:15')), 'details of every truck');
select t.refused('trucks', 'an answer without the number of the second truck', t.answer('L-O3', t.lorries(t.lorry(1, 'DBB'), t.lorry(2, 'JMB', '{"no": " "}'))), 'details of every truck');
select t.refused('trucks', 'a truck that leaves before it is loaded', t.answer('L-O3', t.lorries(t.lorry(1, 'DBB'), t.lorry(2, 'JMB', jsonb_build_object('etd', t.day(1))))), 'loading date cannot be after');
select t.refused('trucks', 'a truck that arrives before it leaves', t.answer('L-O3', t.lorries(t.lorry(1, 'DBB'), t.lorry(2, 'JMB', jsonb_build_object('eta', t.day(2) || 'T08:00:00Z')))), 'arrival cannot be before');
select t.refused('trucks', 'the same truck twice', t.answer('L-O3', t.lorries(t.lorry(1, 'DBB'), t.lorry(2, 'JMB', '{"no": "ABC 1"}'))), 'on two lines');
select t.refused('trucks', 'a truck for somebody who is not on the shipment', t.answer('L-O3', t.lorries(t.lorry(1, 'DBB') || jsonb_build_object('party', t.id('NILE')), t.lorry(2, 'JMB'))), 'does not belong');
select t.refused('trucks', 'containers of a shipment by truck', format('select public.fn_booking_containers_save(%L, %L)', t.id('L-O3'), '[]'), 'has no containers');
do $$ begin perform t.do(t.answer('L-O3', t.lorries(t.lorry(1, 'DBB'), t.lorry(2, 'JMB')))); end $$;
select t.as_person('manager');
select t.ok('trucks', 'each truck has its number, dates and driver', t.units() #>> '{0,now,no}' = 'ABC 1' and t.units() #>> '{1,now,no}' = 'ABC 2' and t.units() #>> '{1,now,driver}' = 'Driver 2' and t.units() #>> '{1,now,loading}' = t.day(20) and (t.units() #>> '{1,now,eta}')::timestamptz = (t.day(22) || 'T09:30:00Z')::timestamptz, t.units()::text);
select t.ok('trucks', 'the booking says both trucks, the first loading and departure, the last arrival', t.journey('L-O3') #>> '{now,vessel}' = 'ABC 1, ABC 2' and t.journey('L-O3') #>> '{now,voyage}' = t.day(19) and (t.journey('L-O3') #>> '{now,etd}')::timestamptz = (t.day(20) || 'T00:00:00Z')::timestamptz and (t.journey('L-O3') #>> '{now,eta}')::timestamptz = (t.day(22) || 'T09:30:00Z')::timestamptz, (t.journey('L-O3') -> 'now')::text);
do $$ begin perform t.do(t.correct('L-O3', t.lorries(t.lorry(2, 'JMB', '{"no": "XYZ 9"}')))); end $$;
select t.ok('trucks', 'the Logistics team corrects one truck, the other stays', t.journey('L-O3') #>> '{now,vessel}' = 'ABC 1, XYZ 9', (t.journey('L-O3') -> 'now')::text);
select t.ok('trucks', 'a truck is no container on My MAP', (select s -> 'containers' = 'null' from jsonb_array_elements(public.fn_my_map(null, false) -> 'shipments') s where s ->> 'id' = t.id('L-O3')::text) is not false);
reset role;
