-- STEP 4 by flow (docs/adr/0065): UCRD number for goods that leave Egypt, a number of the app and an arrival with its hour for goods that stay in the country.
-- L-O3 (LIN by truck), L-O4 (FOU) and L-O5 (LOU by courier) were made in 89_tender_load.sql.
set client_min_messages = warning;
reset role;
update public.shipments set lsp_forwarder_id = t.id('T-SEA'), lsp_trucker_id = t.id('T-SEA') where id in (t.id('L-O3'), t.id('L-O4'), t.id('L-O5'));
create function t.ucrd(k text, no text) returns text language sql stable security definer as $$ select format('select public.fn_booking_ucrd_save(%L, %L)', t.id(k), no) $$;
-- the details by road: ETD in 20 days, the arrival at the facility n days later at an hour
create function t.by_truck(n int, hour text) returns jsonb language sql stable as $$
  select jsonb_build_object('carrier', 'Test Trucks', 'vessel', 'ABC 123', 'voyage', t.day(19), 'etd', t.day(20), 'eta', t.day(20 + n) || 'T' || hour || ':00Z', 'docs', t.day(18) || 'T14:30:00Z', 'gate', t.day(19) || 'T10:00:00Z') $$;
grant execute on all functions in schema t to public;
select t.ok('step 4 by flow', 'every shipment at home has its own number of the app, a foreign one has none', (select count(distinct r.ref_value) = count(*) and bool_and(r.ref_value ~ '^[A-Z0-9]{3}-LCND-[0-9]{4}$') from public.shipments s join public.modules m on m.id = s.module_id left join ops.shipment_reference r on r.shipment_id = s.id and r.ref_type = 'LCND' where m.code::text in ('LIN', 'LOU') and not s.is_request)
  and not exists (select 1 from ops.shipment_reference r join public.shipments s on s.id = r.shipment_id join public.modules m on m.id = s.module_id where r.ref_type = 'LCND' and m.code::text in ('FIN', 'FOU')));

set role authenticated;
select t.as_person('manager');
-- ---------- goods that leave Egypt ----------
select t.ok('step 4 by flow', 'an export asks for its UCRD number, not for an ACID number', t.journey('L-O4') @> '{"ucrd": {"no": null}, "acids": null, "lcn": null, "fields": {"hours": ["docs", "gate"]}}', t.journey('L-O4')::text);
select t.refused('step 4 by flow', 'no booking before the UCRD number is there', t.ask('L-O4', true, '{}'), 'UCRD number before');
select t.refused('step 4 by flow', 'a UCRD number that is too short', t.ucrd('L-O4', '123'), '19 digits');
select t.refused('step 4 by flow', 'a shipment that is no export has none', t.ucrd('L-O3', '7777777777777777001'), 'has no UCRD number');
do $$ begin perform t.do(t.ucrd('L-O4', '7777777777777777001')); perform t.do(t.ucrd('L-O4', '7777 7777 7777 7777 002')); end $$;
select t.ok('step 4 by flow', 'the number can be corrected', t.journey('L-O4') #>> '{ucrd,no}' = '7777777777777777002');
select t.as_person('other_manager');
select t.refused('step 4 by flow', 'another organization saves none', t.ucrd('L-O4', '7777777777777777003'), 'not found');
select t.as_person('purchaser');
select t.refused('step 4 by flow', 'nor does Purchasing', t.ucrd('L-O4', '7777777777777777003'), 'Only the Logistics team');
reset role;
insert into ops.shipment_reference (shipment_id, tenant_id, ref_type, ref_value, source) values (t.id('P-FOU'), t.id('NILE'), 'UCR', '7777777777777777009', 'MANUAL') on conflict (shipment_id, ref_type) do update set ref_value = excluded.ref_value;
set role authenticated;
select t.as_person('manager');
select t.refused('step 4 by flow', 'the UCRD number of another shipment', t.ucrd('L-O4', '7777777777777777009'), 'belongs to another shipment');
do $$ begin perform t.do(t.ask('L-O4', true, '{}')); end $$;
select t.ok('step 4 by flow', 'then the booking is requested', t.journey('L-O4') -> 'booking' <> 'null', t.journey('L-O4')::text);

-- ---------- goods that stay in the country ----------
select t.ok('step 4 by flow', 'at home: a number of the app, no ACID, no UCRD, no cut-offs, an hour of arrival', t.journey(k) @> '{"acids": null, "ucrd": null, "fields": {"home": true, "hours": ["eta"]}}' and t.journey(k) ->> 'lcn' ~ '-LCND-[0-9]{4}$' and not t.journey(k) #> '{fields,show}' ?| array['docs', 'gate'], t.journey(k)::text) from unnest(array['L-O3', 'L-O5']) k;
select t.ok('step 4 by flow', 'SHIPMENTS finds it by that number, also as it was written before', (select count(distinct x.ids) = 1 and min(x.ids) <> '' from (select (select string_agg(r ->> 'id', ' ') from jsonb_array_elements(public.fn_shipment_board(b #>> '{tabs,0,key}', '', f) -> 'rows') r) as ids
  from (values (t.journey('L-O3') ->> 'lcn'), (replace(t.journey('L-O3') ->> 'lcn', 'LCND', 'lcn'))) v (f) cross join lateral public.fn_shipment_board(null, '', f) b) x));
select t.refused('step 4 by flow', 'an arrival long before the day of departure', t.ask('L-O3', false, t.by_truck(-1, '08:00')), 'arrival cannot be before');
do $$ begin perform t.do(t.ask('L-O3', false, t.by_truck(0, '13:30'))); end $$;
select t.ok('step 4 by flow', 'the arrival at the facility keeps its hour, a cut-off is not kept', (t.journey('L-O3') #>> '{now,eta}')::timestamptz = (t.day(20) || 'T13:30:00Z')::timestamptz and t.journey('L-O3') @> '{"now": {"docs": null, "gate": null}}', (t.journey('L-O3') -> 'now')::text);
select t.as_person('sea_person');
select t.ok('step 4 by flow', 'and in the list of its bookings', exists (select 1 from public.fn_my_bookings() b where b.id = t.id('L-O3') and b.no ~ '-LCND-[0-9]{4}$'));
select t.ok('step 4 by flow', 'the service provider reads the number of the shipment', public.fn_my_booking(t.id('L-O3')) ->> 'lcn' ~ '-LCND-[0-9]{4}$' and public.fn_my_booking(t.id('L-O4')) #>> '{ucrd,no}' = '7777777777777777002');
select t.refused('step 4 by flow', 'and saves no UCRD number', t.ucrd('L-O4', '7777777777777777004'), 'not found|Only the Logistics team');
do $$ begin perform t.do(t.answer('L-O3', t.by_truck(1, '06:15'))); end $$;
select t.ok('step 4 by flow', 'its answer has the hour too', (public.fn_my_booking(t.id('L-O3')) #>> '{now,eta}')::timestamptz = (t.day(21) || 'T06:15:00Z')::timestamptz, public.fn_my_booking(t.id('L-O3'))::text);
reset role;
