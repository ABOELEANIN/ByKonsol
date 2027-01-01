-- STEP 4, THE JOURNEY (docs/adr/0055): a booking is requested from the service provider with the details or blank, and answered in its portal or by the Logistics team.
-- L-1ST is a shipment by sea of T-SEA with two requests on it, L-AIR one by air of the same service provider (89_tender_load.sql).
set client_min_messages = warning;
create function t.journey(k text) returns jsonb language sql stable as $$ select public.fn_shipment_booking(t.id(k)) $$;
create function t.day(n int) returns text language sql stable as $$ select to_char(now() at time zone 'UTC' + make_interval(days => n), 'YYYY-MM-DD') $$;
-- with one bill for the shipment, a confirmation number and the loading dates, unless a test says otherwise (89_till_loaded.sql has their own tests)
create function t.ask(k text, blank boolean, p jsonb) returns text language sql stable security definer as $$
  select format('select public.fn_booking_send(%L, %L, %L)', t.id(k), blank, jsonb_build_object('bills', jsonb_build_array(jsonb_build_object('level', 'MASTER', 'type', case k when 'L-AIR' then 'EAWB' else 'ORIGINAL' end, 'originals', 3, 'copies', 3))) || p) $$;
create function t.answer(k text, p jsonb) returns text language sql stable security definer as $$
  select format('select public.fn_booking_answer(%L, %L)', t.id(k), jsonb_build_object('confirmation', 'BC-1', 'loading', t.day(10), 'loadings', (select jsonb_object_agg(x.id, t.day(10)) from ops.fn_booking_parties(t.id(k)) x)) || p) $$;
create function t.acid(k text, p jsonb) returns text language sql stable security definer as $$ select format('select public.fn_booking_acid_save(%L, %L)', t.id(k), p) $$;
-- the same number for a shipper everywhere: 19 digits that end with n and the place of the shipper
create function t.acids(k text, n int) returns jsonb language sql stable security definer as $$ select jsonb_object_agg(coalesce(x.id::text, ''), '1234567890123456' || n || lpad(x.i::text, 2, '0')) from (select y.id, row_number() over (order by y.name, y.id) as i from ops.fn_booking_parties(t.id(k)) y) x $$;
create function t.correct(k text, p jsonb) returns text language sql stable security definer as $$ select format('select public.fn_shipment_booking_save(%L, %L)', t.id(k), p) $$;
-- ETD in 20 days, ETA in 45; both cut-offs with an hour before it
create function t.sailing(more jsonb default '{}') returns jsonb language sql stable as $$
  select jsonb_build_object('vessel', 'Test Star', 'voyage', '77E', 'docs', t.day(18) || 'T14:30:00Z', 'gate', t.day(19) || 'T10:00:00Z', 'etd', t.day(20), 'eta', t.day(45)) || more $$;
-- Customs authorizes an import before its booking (docs/adr/0097); 89_zzzzz_zzzzzz_authorize.sql has the tests of it
create function t.allow(k text, why text default 'Customs is on leave') returns text language sql stable security definer as $$ select format('select public.fn_shipment_authorize(%L)', jsonb_build_object('shipment', t.id(k), 'action', 'GIVE_IT', 'reason', why)) $$;
grant execute on all functions in schema t to public;
update goods_services.goods_services set hs_code = (select min(h.hs_code) from md.hsc h where length(h.hs_code) >= 6) where item_code = 'T-RAW' and hs_code is null;

set role authenticated;
select t.as_person('manager');
select t.ok('the journey', 'a shipping request has none', t.journey('L-H') is null);
select t.ok('the journey', 'a shipment has its service provider, the details by sea and the route of the movement', t.journey('L-1ST') @> '{"may": true, "open": true, "provider": "T-SEA", "booking": null, "fields": {"mode": "SEA", "need": ["vessel", "voyage", "docs", "gate", "etd", "eta"]}}'
  and t.journey('L-1ST') -> 'route' @> '[{"point": "POL"}, {"point": "POD", "place": "EGALY"}]', t.journey('L-1ST')::text);
select t.ok('the journey', 'goods of two shippers from abroad need an ACID number of each', jsonb_array_length(t.journey('L-1ST') -> 'acids') = 2 and t.journey('L-1ST') ->> 'side' = 'SHIPPER' and jsonb_array_length(t.journey('L-1ST') -> 'parties') = 2, (t.journey('L-1ST') -> 'acids')::text);
select t.refused('the journey', 'no booking before the ACID number is there', t.ask('L-1ST', false, t.sailing()), 'ACID number before');
select t.refused('the journey', 'an ACID number that is too short', t.acid('L-1ST', t.acids('L-1ST', 1) || jsonb_build_object(t.journey('L-1ST') #>> '{acids,0,party}', '123')), '19 digits');
do $$ begin perform t.do(t.acid('L-1ST', t.acids('L-1ST', 9) - (t.journey('L-1ST') #>> '{acids,1,party}'))); end $$;
select t.refused('the journey', 'nor with the number of one shipper only', t.ask('L-1ST', false, t.sailing()), 'ACID number before');
do $$ begin perform t.do(t.acid('L-1ST', t.acids('L-1ST', 1))); perform t.do(t.acid('L-AIR', t.acids('L-AIR', 2))); end $$;
select t.ok('the journey', 'a number that was typed wrong is corrected, not kept twice', (select count(*) from cst.acid a where a.shipment_id = t.id('L-1ST')) = 2 and not exists (select 1 from cst.acid a where a.acid_no like '1234567890123456901'), (t.journey('L-1ST') -> 'acids')::text);
select t.refused('the journey', 'the ACID number of another shipment', t.acid('L-AIR', (select jsonb_object_agg(x.key, '1234567890123456101') from jsonb_each(t.acids('L-AIR', 1)) x)), 'belongs to another shipment');
select t.refused('the journey', 'no booking before Customs authorized the import', t.ask('L-1ST', false, t.sailing()), 'Customs has to authorize');
do $$ begin perform t.do(t.allow('L-1ST')); perform t.do(t.allow('L-AIR')); end $$;
select t.refused('the journey', 'a request without every detail', t.ask('L-1ST', false, t.sailing('{"voyage": ""}')), 'or send it blank');
select t.refused('the journey', 'a cut-off after the day of departure', t.ask('L-1ST', false, t.sailing(jsonb_build_object('gate', t.day(21) || 'T00:30:00Z'))), 'cut-off cannot be after');
select t.refused('the journey', 'an arrival before the departure', t.ask('L-1ST', false, t.sailing(jsonb_build_object('eta', t.day(19)))), 'arrival cannot be before');
select t.refused('the journey', 'a date that is none', t.ask('L-1ST', false, t.sailing('{"docs": "soon"}')), 'Enter the date');
select t.refused('the journey', 'a shipping request asks for no booking', t.ask('L-H', true, '{}'), 'shipping request has no booking');
select t.as_person('purchaser');
select t.ok('the journey', 'Purchasing reads it', t.journey('L-1ST') ->> 'may' = 'false');
select t.refused('the journey', 'and requests nothing', t.ask('L-1ST', true, '{}'), 'Only the Logistics team');
select t.refused('the journey', 'nor changes it', t.correct('L-1ST', t.sailing()), 'Only the Logistics team');
select t.as_person('other_manager');
select t.ok('the journey', 'another organization does not see it', t.journey('L-1ST') is null);
select t.refused('the journey', 'nor requests it', t.ask('L-1ST', true, '{}'), 'Shipment not found');
select t.refused('the journey', 'nor enters its ACID number', t.acid('L-1ST', t.acids('L-1ST', 3)), 'Shipment not found');

-- ---------- with the details ----------
reset role;
select t.breaks('request a booking', 'manager', t.ask('L-1ST', false, t.sailing('{"note": "Please hurry"}')), 'ops.booking', '{ops.booking,ops.booking_bill,ops.leg,ops.milestone,public.workflow_notifications}');
set role authenticated;
select t.as_person('manager');
select t.ok('the journey', 'the request goes out with the details; a cut-off keeps its hour on the day of departure too', t.journey('L-1ST') #>> '{booking,asked,vessel}' = 'Test Star' and t.journey('L-1ST') #>> '{booking,note}' = 'Please hurry'
  and (t.journey('L-1ST') #>> '{now,docs}')::timestamptz = (t.day(18) || 'T14:30:00Z')::timestamptz and (t.journey('L-1ST') #>> '{now,etd}')::timestamptz = (t.day(20) || 'T00:00:00Z')::timestamptz, t.journey('L-1ST')::text);
do $$ begin perform t.do(t.ask('L-1ST', false, t.sailing(jsonb_build_object('gate', t.day(20) || 'T14:00:00Z')))); end $$;
select t.refused('the journey', 'the addresses are for the server only', format('select * from public.fn_booking_mails(%L)', t.id('L-1ST')), 'permission denied');
reset role;
select t.ok('the journey', 'the people of the service provider get an e-mail once', (select array_agg(m.mail_to) from public.fn_booking_mails(t.id('L-1ST')) m) = '{sea_person@example.com}');
select public.fn_booking_mailed(t.id('L-1ST'));
select t.ok('the journey', 'and not again', not exists (select 1 from public.fn_booking_mails(t.id('L-1ST'))));
set role authenticated;
select t.as_person('air_person');
select t.ok('the journey', 'another service provider does not see it', public.fn_my_booking(t.id('L-1ST')) is null and not exists (select 1 from public.fn_my_bookings() b where b.id = t.id('L-1ST')));
select t.refused('the journey', 'nor answers it', t.answer('L-1ST', t.sailing()), 'not found');
select t.as_person('sea_person');
select t.ok('the journey', 'the service provider finds it in its portal, with a notice, the goods and the equipment', exists (select 1 from public.fn_my_bookings() b where b.id = t.id('L-1ST') and b.is_open and not b.blank and b.answered_at is null)
  and public.fn_my_booking(t.id('L-1ST')) @> '{"open": true, "equipment": "(2/CNDYGP-20ST, 2/CNDYGP-40HC)", "now": {"vessel": "Test Star"}}' and jsonb_array_length(public.fn_my_booking(t.id('L-1ST')) -> 'goods') = 2
  and exists (select 1 from public.workflow_notifications n where n.title = 'A booking is requested from you' and t.id('sea_person') = any (n.user_ids)), public.fn_my_booking(t.id('L-1ST'))::text);
select t.refused('the journey', 'it corrects no shipment', t.correct('L-1ST', t.sailing()), 'Shipment not found');
select t.refused('the journey', 'an answer without every detail', t.answer('L-1ST', '{"vessel": ""}'), 'every detail');
do $$ begin perform t.do(t.answer('L-1ST', '{}')); end $$;
select t.ok('the journey', 'confirmed as it was asked', public.fn_my_booking(t.id('L-1ST')) -> 'booking' @> '{"by_provider": true, "changed": false}' and public.fn_my_booking(t.id('L-1ST')) #>> '{booking,answered}' is not null, public.fn_my_booking(t.id('L-1ST'))::text);
do $$ begin perform t.do(t.answer('L-1ST', jsonb_build_object('vessel', 'Other Star', 'etd', t.day(22), 'remark', 'The first ship is full', 'atd', t.day(0)))); end $$;
select t.as_person('manager');
select t.ok('the journey', 'other details count at once; what was asked stays to read, and the service provider enters no actual dates', t.journey('L-1ST') @> '{"now": {"vessel": "Other Star", "atd": null}, "booking": {"changed": true, "remark": "The first ship is full", "asked": {"vessel": "Test Star"}}}', t.journey('L-1ST')::text);
select t.ok('the journey', 'the person who asked gets a notice', exists (select 1 from public.workflow_notifications n where n.title = 'The service provider answered the booking' and t.id('manager') = any (n.user_ids)));

-- ---------- blank ----------
do $$ begin perform t.do(t.ask('L-AIR', true, '{"voyage": "X1"}')); end $$;
select t.ok('the journey', 'a blank request by air has nothing filled in', t.journey('L-AIR') @> '{"now": {"voyage": null, "etd": null}, "booking": {"asked": null}, "fields": {"mode": "AIR"}}', t.journey('L-AIR')::text);
select t.as_person('sea_person');
select t.ok('the journey', 'the service provider fills in the details', exists (select 1 from public.fn_my_bookings() b where b.id = t.id('L-AIR') and b.blank) and not (public.fn_my_booking(t.id('L-AIR')) -> 'fields' -> 'show') ? 'vessel');
select t.refused('the journey', 'all of them', t.answer('L-AIR', '{"voyage": "MS 956"}'), 'every detail');
reset role;
select t.breaks('answer a booking', 'sea_person', t.answer('L-AIR', t.sailing('{"carrier": "Test Air", "voyage": "MS 956"}')), 'ops.booking', '{ops.booking,ops.leg,ops.milestone,public.workflow_notifications}');
select t.ok('the journey', 'My MAP names the flight', (select carrier_name || ' ' || vessel_or_flight from ops.leg where shipment_id = t.id('L-AIR') and seq = 1) = 'Test Air MS 956');
set role authenticated;

-- ---------- an answer by phone, and what really happened ----------
select t.as_person('manager');
do $$ begin perform t.do(t.ask('L-AIR', true, '{}')); perform t.do(t.answer('L-AIR', t.sailing('{"carrier": "Test Air", "voyage": "MS 958"}'))); end $$;
select t.ok('the journey', 'the Logistics team enters an answer that came by phone', t.journey('L-AIR') -> 'booking' @> '{"by_provider": false}' and t.journey('L-AIR') #>> '{now,voyage}' = 'MS 958', t.journey('L-AIR')::text);
select t.refused('the journey', 'an actual date in the future', t.correct('L-AIR', jsonb_build_object('atd', t.day(2))), 'in the future');
select t.refused('the journey', 'an arrival before the goods left', t.correct('L-AIR', jsonb_build_object('atd', t.day(-1), 'ata', t.day(-2))), 'arrival cannot be before');
do $$ begin perform t.do(t.correct('L-AIR', jsonb_build_object('atd', t.day(-1), 'ata', t.day(-1)))); end $$;
select t.ok('the journey', 'left and arrived on one day', t.journey('L-AIR') ->> 'open' = 'false' and (t.journey('L-AIR') #>> '{now,ata}')::timestamptz = (t.day(-1) || 'T00:00:00Z')::timestamptz, t.journey('L-AIR')::text);
select t.refused('the journey', 'after that no booking is needed', t.ask('L-AIR', true, '{}'), 'left already');
select t.as_person('sea_person');
select t.refused('the journey', 'and none is answered', t.answer('L-AIR', t.sailing()), 'closed');
select t.ok('the journey', 'it stays in the list of the service provider', exists (select 1 from public.fn_my_bookings() b where b.id = t.id('L-AIR') and not b.is_open));

-- ---------- steps that are not used any more ----------
reset role;
select t.ok('the journey', 'no step of the recommended processes asks for the order or the transport again', not exists (select 1 from public.steps s join public.phases p on p.id = s.phase_id where s.is_active and s.name in ('Purchase order', 'Sales order', 'On the way', 'Loading and departure')));
select t.ok('the journey', 'and no running shipment stands on one', not exists (select 1 from public.shipment_steps x join public.steps s on s.id = x.step_id where not s.is_active and x.status::text in ('PENDING', 'IN_PROGRESS')));
reset role;
