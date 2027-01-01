-- A line for every truck (docs/adr/0080): a shipment at home with a pickup and a rigid truck is booked with two trucks, each with its own number, dates and driver.
-- L-O3 (LIN by truck, service provider T-SEA) has its helpers in 89_till_loaded_by_flow.sql.
set client_min_messages = warning;
reset role;
delete from ops.load_plan l where l.shipment_id = t.id('L-O3');
with l as (insert into ops.load_plan (shipment_id, tenant_id, status, provider_organization_id, provider_key) values (t.id('L-O3'), t.id('NILE'), 'DONE', t.id('T-SEA'), t.id('T-SEA')::text) returning id)
  insert into ops.load_equipment (load_id, tenant_id, code, quantity, place) select l.id, t.id('NILE'), e.code, 1, e.place from l, (values ('PUEGDB-SC42', 2), ('RTEGJM-DY42', 3)) e (code, place);
create function t.lorry(n int, code text, more jsonb default '{}') returns jsonb language sql stable as $$
  select jsonb_build_object('n', n, 'code', code, 'now', jsonb_build_object('no', 'ABC ' || n, 'loading', t.day(18 + n), 'etd', t.day(19 + n), 'eta', t.day(20 + n) || 'T09:30:00Z', 'driver', 'Driver ' || n, 'phone', '0100') || more) $$;
create function t.lorries(variadic p jsonb[]) returns jsonb language sql stable as $$ select jsonb_build_object('carrier', 'Test Trucks', 'units', to_jsonb(p)) $$;
create function t.units() returns jsonb language sql stable as $$ select t.journey('L-O3') -> 'units' $$;
grant execute on all functions in schema t to public;

set role authenticated;
select t.as_person('manager');
select t.ok('trucks', 'a line for each truck, the first keeps the truck the booking had', jsonb_array_length(t.units()) = 2 and t.units() @> '[{"n": 1, "code": "PUEGDB-SC42", "kind": "TRUCK"}, {"n": 2, "code": "RTEGJM-DY42", "kind": "TRUCK"}]' and t.units() #>> '{0,now,no}' = 'ABC 123' and t.units() #>> '{1,now,no}' is null, t.units()::text);
select t.refused('trucks', 'a request with the details of one truck only', t.ask('L-O3', false, t.lorries(t.lorry(1, 'PUEGDB-SC42'))), 'details of every truck');
do $$ begin perform t.do(t.ask('L-O3', true, '{}')); end $$;
select t.ok('trucks', 'a blank request empties every line', (select bool_and(u #>> '{now,no}' is null) from jsonb_array_elements(t.units()) u), t.units()::text);

select t.as_person('sea_person');
select t.refused('trucks', 'an answer with one truck, as it was before', t.answer('L-O3', t.by_truck(1, '06:15')), 'details of every truck');
select t.refused('trucks', 'an answer without the number of the second truck', t.answer('L-O3', t.lorries(t.lorry(1, 'PUEGDB-SC42'), t.lorry(2, 'RTEGJM-DY42', '{"no": " "}'))), 'details of every truck');
select t.refused('trucks', 'a truck that leaves before it is loaded', t.answer('L-O3', t.lorries(t.lorry(1, 'PUEGDB-SC42'), t.lorry(2, 'RTEGJM-DY42', jsonb_build_object('etd', t.day(1))))), 'loading date cannot be after');
select t.refused('trucks', 'a truck that arrives before it leaves', t.answer('L-O3', t.lorries(t.lorry(1, 'PUEGDB-SC42'), t.lorry(2, 'RTEGJM-DY42', jsonb_build_object('eta', t.day(2) || 'T08:00:00Z')))), 'arrival cannot be before');
select t.refused('trucks', 'the same truck twice', t.answer('L-O3', t.lorries(t.lorry(1, 'PUEGDB-SC42'), t.lorry(2, 'RTEGJM-DY42', '{"no": "ABC 1"}'))), 'on two lines');
select t.refused('trucks', 'a truck for somebody who is not on the shipment', t.answer('L-O3', t.lorries(t.lorry(1, 'PUEGDB-SC42') || jsonb_build_object('party', t.id('NILE')), t.lorry(2, 'RTEGJM-DY42'))), 'does not belong');
select t.refused('trucks', 'containers of a shipment by truck', format('select public.fn_booking_containers_save(%L, %L)', t.id('L-O3'), '[]'), 'has no containers');
do $$ begin perform t.do(t.answer('L-O3', t.lorries(t.lorry(1, 'PUEGDB-SC42'), t.lorry(2, 'RTEGJM-DY42')))); end $$;
select t.as_person('manager');
select t.ok('trucks', 'each truck has its number, dates and driver', t.units() #>> '{0,now,no}' = 'ABC 1' and t.units() #>> '{1,now,no}' = 'ABC 2' and t.units() #>> '{1,now,driver}' = 'Driver 2' and t.units() #>> '{1,now,loading}' = t.day(20) and (t.units() #>> '{1,now,eta}')::timestamptz = (t.day(22) || 'T09:30:00Z')::timestamptz, t.units()::text);
select t.ok('trucks', 'the booking says both trucks, the first loading and departure, the last arrival', t.journey('L-O3') #>> '{now,vessel}' = 'ABC 1, ABC 2' and t.journey('L-O3') #>> '{now,voyage}' = t.day(19) and (t.journey('L-O3') #>> '{now,etd}')::timestamptz = (t.day(20) || 'T00:00:00Z')::timestamptz and (t.journey('L-O3') #>> '{now,eta}')::timestamptz = (t.day(22) || 'T09:30:00Z')::timestamptz, (t.journey('L-O3') -> 'now')::text);
do $$ begin perform t.do(t.correct('L-O3', t.lorries(t.lorry(2, 'RTEGJM-DY42', '{"no": "XYZ 9"}')))); end $$;
select t.ok('trucks', 'the Logistics team corrects one truck, the other stays', t.journey('L-O3') #>> '{now,vessel}' = 'ABC 1, XYZ 9', (t.journey('L-O3') -> 'now')::text);
select t.ok('trucks', 'an open truck has no temperature', not (t.units() #> '{0,show}') ? 'temperature');
select t.ok('trucks', 'a truck is no container on My MAP', (select s -> 'containers' = 'null' from jsonb_array_elements(public.fn_my_map(null, false) -> 'shipments') s where s ->> 'id' = t.id('L-O3')::text) is not false);
select t.ok('trucks', 'a truck has a cargo weight, and nobody has to fill it in', (t.units() #> '{0,show}') ? 'gross' and not (t.units() #> '{0,need}') ? 'gross' and t.units() #>> '{0,now,gross}' is null, t.units()::text);
select t.refused('trucks', 'a cargo weight in words', t.correct('L-O3', t.lorries(t.lorry(2, 'RTEGJM-DY42', '{"no": "XYZ 9", "gross": "heavy"}'))), 'Enter a number');
select t.refused('trucks', 'a cargo weight below zero', t.correct('L-O3', t.lorries(t.lorry(2, 'RTEGJM-DY42', '{"no": "XYZ 9", "gross": "-5"}'))), 'Enter a number');
do $$ begin perform t.do(t.correct('L-O3', t.lorries(t.lorry(2, 'RTEGJM-DY42', '{"no": "XYZ 9", "gross": "2450.5"}')))); end $$;
select t.ok('trucks', 'the Logistics team says what one truck carries, the other stays empty', (t.units() #>> '{1,now,gross}')::numeric = 2450.5 and t.units() #>> '{0,now,gross}' is null, t.units()::text);
do $$ begin perform t.do(t.correct('L-O3', t.lorries(t.lorry(2, 'RTEGJM-DY42', '{"no": "XYZ 9"}')))); end $$;
select t.ok('trucks', 'a correction that does not name the weight keeps it', (t.units() #>> '{1,now,gross}')::numeric = 2450.5, t.units()::text);
reset role;
insert into ops.shipment_cargo (shipment_id, tenant_id, gross_kg) values (t.id('L-O3'), t.id('NILE'), 5000) on conflict (shipment_id) do update set gross_kg = 5000;
set role authenticated;
select t.as_person('manager');
select t.ok('trucks', 'the Logistics team sees the weight of the shipment beside the trucks', (t.journey('L-O3') ->> 'cargo_kg')::numeric = 5000, t.journey('L-O3') ->> 'cargo_kg');
select t.as_person('sea_person');
select t.ok('trucks', 'the service provider sees it too, with the weight of each truck', (public.fn_my_booking(t.id('L-O3')) ->> 'cargo_kg')::numeric = 5000 and (public.fn_my_booking(t.id('L-O3')) #>> '{units,1,now,gross}')::numeric = 2450.5, (public.fn_my_booking(t.id('L-O3')) -> 'units')::text);
reset role;

-- the same two trucks, the second one refrigerated
update ops.load_equipment e set code = 'RTTCFZ-DY42' from ops.load_plan l where l.id = e.load_id and l.shipment_id = t.id('L-O3') and e.code = 'RTEGJM-DY42';
update ops.consignment_unit u set size_type = 'RTTCFZ-DY42' where u.shipment_id = t.id('L-O3') and u.size_type = 'RTEGJM-DY42';
set role authenticated;
select t.as_person('manager');
select t.refused('trucks', 'a temperature in words', t.correct('L-O3', t.lorries(t.lorry(2, 'RTTCFZ-DY42', '{"no": "XYZ 9", "temperature": "cold"}'))), 'Enter a number');
select t.refused('trucks', 'a temperature nobody can keep', t.correct('L-O3', t.lorries(t.lorry(2, 'RTTCFZ-DY42', '{"no": "XYZ 9", "temperature": "100"}'))), 'between -90 and 60');
do $$ begin perform t.do(t.correct('L-O3', t.lorries(t.lorry(2, 'RTTCFZ-DY42', '{"no": "XYZ 9", "temperature": "-18"}')))); end $$;
select t.ok('trucks', 'a refrigerated truck keeps its temperature, and nobody has to fill it in', not (t.units() #> '{1,need}') ? 'temperature' and (t.units() #>> '{1,now,temperature}')::numeric = -18, (t.units() #> '{1,now}')::text);
reset role;

-- the vehicles of Master Data, by VARIANT CODE (docs/adr/0124)
select t.ok('trucks', 'pickups, vans, rigid trucks and trailers travel by DOMT, IFTL and IGRP; only cargo vans by FEXP and DEXP; a tractor unit alone by none',
  (select string_agg(mot_code || ':' || n, ' ' order by mot_code) from (select f.mot_code, string_agg(distinct left(f.code, 2), ',' order by left(f.code, 2)) as n from ops.freight_type f where f.basis = 'TRUCK' group by 1) x) = 'DEXP:VN DOMT:PU,RT,TR,VN FEXP:VN IFTL:PU,RT,TR,VN IGRP:PU,RT,TR,VN'
  and not exists (select 1 from ops.freight_type f where f.code in ('TMN', 'DBB', 'JMB', 'JMC', 'TRO', 'TRC', 'T45')));
insert into md.vfm (tenant_id, row_key, vfm_code, vehicle_class, vfm_name) values (t.id('NILE'), 'RTEG', 'RTEG', 'Rigid truck', 'Egypt rigid');
insert into md.vhc (tenant_id, row_key, vhc_code, base_code, vfm_code, vhc_name, vhc_config, length_cm, width_cm, util_kg) values (t.id('NILE'), 'RTEGJM-DY42', 'RTEGJM-DY42', 'RTEGJM', 'RTEG', 'Jumbo', 'Day cab', 400, 200, 3000), (t.id('NILE'), 'RTEGJM-XC42', 'RTEGJM-XC42', 'RTEGJM', 'RTEG', 'Jumbo', 'Extended cab', null, null, null);
set role authenticated;
select t.as_person('manager');
select t.ok('trucks', 'the window of the vehicles has each vehicle once with its variants; a payload or size nobody knows is left out, never a number', (select count(*) = 1 from jsonb_array_elements(public.fn_vehicles() -> 'vehicles') v where v ->> 'code' = 'RTEGJM')
  and (select v -> 'variants' = '[{"end": "DY42", "name": "Day cab", "kg": 3000, "size": [400, 200, null]}, {"end": "XC42", "name": "Extended cab"}]' from jsonb_array_elements(public.fn_vehicles() -> 'vehicles') v where v ->> 'code' = 'RTEGJM')
  and public.fn_vehicles() -> 'classes' @> '[{"code": "VN", "modes": ["DEXP", "DOMT", "FEXP", "IFTL", "IGRP"]}, {"code": "TU", "modes": []}]', public.fn_vehicles()::text);
reset role;
