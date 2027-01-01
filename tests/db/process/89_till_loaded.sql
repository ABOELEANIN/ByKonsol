-- STEP 4 goes on (docs/adr/0062): the bills a booking asks for, its confirmation number and loading dates, the steps until the goods are on board, and the drafts of the bills.
-- L-1ST is by sea with goods of two shippers, booked with T-SEA in 89_the_journey.sql; T-LIN is not needed here.
set client_min_messages = warning;
create function t.shipper(n int) returns text language sql stable security definer as $$ select x.id::text from ops.fn_booking_parties(t.id('L-1ST')) x order by x.name, x.id offset n - 1 limit 1 $$;
create function t.one_bill(party text default null, more jsonb default '{}') returns jsonb language sql immutable as $$ select jsonb_build_object('party', party, 'level', 'HOUSE', 'type', 'ORIGINAL', 'originals', 3, 'copies', 2) || more $$;
create function t.with_bills(variadic p jsonb[]) returns jsonb language sql stable as $$ select t.sailing(jsonb_build_object('bills', to_jsonb(p))) $$;
create function t.bill_no(n int) returns uuid language sql stable security definer as $$ select b.id from ops.booking_bill b where b.shipment_id = t.id('L-1ST') and b.organization_id = t.shipper(n)::uuid $$;
create function t.file_of(n int, person text) returns text language sql stable security definer as $$ select (select u.tenant_id from public.users u where u.id = t.id(person)) || '/bookings/' || t.bill_no(n) || '/draft.pdf' $$;
create function t.draft(n int, person text default 'sea_person') returns text language sql stable security definer as $$ select format('select public.fn_booking_draft(%L, %L, %L)', t.bill_no(n), t.file_of(n, person), 'draft.pdf') $$;
create function t.decide(n int, ok boolean, note text default null) returns text language sql stable security definer as $$ select format('select public.fn_booking_draft_decide(%L, %L, %L)', t.bill_no(n), ok, note) $$;
create function t.step(code text, d int) returns text language sql stable security definer as $$ select format('select public.fn_booking_step(%L, %L, %L)', t.id('L-1ST'), code, t.day(d)) $$;
create function t.mine() returns jsonb language sql stable as $$ select public.fn_my_booking(t.id('L-1ST')) $$;
create function t.box(n int, code text, no text, more jsonb default '{}') returns jsonb language sql immutable as $$ select jsonb_build_object('n', n, 'code', code, 'now', jsonb_build_object('no', no) || more) $$;
create function t.boxes(variadic p jsonb[]) returns text language sql stable security definer as $$ select format('select public.fn_booking_containers_save(%L, %L)', t.id('L-1ST'), to_jsonb(p)) $$;
-- a valid container number: the last digit is found by trying
create function t.iso(n int) returns text language sql stable security definer as $$ select 'TSTU' || lpad((770000 + n)::text, 6, '0') || d from generate_series(0, 9) d where md.fn_iso6346_ok('TSTU' || lpad((770000 + n)::text, 6, '0') || d) limit 1 $$;
grant execute on all functions in schema t to public;

set role authenticated;
select t.as_person('manager');
-- ---------- the bills ----------
select t.refused('till loaded', 'a booking without a bill', t.ask('L-1ST', false, t.sailing('{"bills": []}')), 'Fill in the bill');
select t.refused('till loaded', 'a bill for one of two shippers', t.ask('L-1ST', false, t.with_bills(t.one_bill(t.shipper(1)))), 'one for each shipper');
select t.refused('till loaded', 'a bill of nobody knows which level', t.ask('L-1ST', false, t.with_bills(t.one_bill(null, '{"level": "OTHER"}'))), 'master or a house');
select t.refused('till loaded', 'a bill by sea with the type of an air waybill', t.ask('L-1ST', false, t.with_bills(t.one_bill(null, '{"type": "EAWB"}'))), 'type of the bill');
select t.refused('till loaded', 'an original without originals', t.ask('L-1ST', false, t.with_bills(t.one_bill(null, '{"originals": 0}'))), 'at least one original');
select t.refused('till loaded', 'too many copies', t.ask('L-1ST', false, t.with_bills(t.one_bill(null, '{"copies": 21}'))), '0 to 20');
do $$ begin perform t.do(t.ask('L-1ST', false, t.with_bills(t.one_bill(t.shipper(1)), t.one_bill(t.shipper(2), '{"type": "SEAWAY", "originals": 0, "copies": 1}')))); end $$;
select t.ok('till loaded', 'each shipper has its own bill; a new request has no answer yet', jsonb_array_length(t.journey('L-1ST') -> 'bills') = 2 and t.journey('L-1ST') #>> '{booking,answered}' is null and t.journey('L-1ST') #>> '{now,confirmation}' is null and t.journey('L-1ST') #>> '{now,loading}' is null, t.journey('L-1ST')::text);

-- ---------- the answer ----------
select t.as_person('sea_person');
select t.ok('till loaded', 'the service provider sees the bills, the shippers and the ACID numbers', jsonb_array_length(t.mine() -> 'bills') = 2 and jsonb_array_length(t.mine() -> 'parties') = 2 and t.mine() #>> '{acids,0,no}' ~ '^[0-9]{19}$');
select t.refused('till loaded', 'a step before the booking is confirmed', t.step('PORT_IN', 0), 'Confirm the booking first');
select t.refused('till loaded', 'a draft before the booking is confirmed', t.draft(1), 'Confirm the booking first');
select t.refused('till loaded', 'an answer without the confirmation number', t.answer('L-1ST', '{"confirmation": " "}'), 'confirmation number');
select t.refused('till loaded', 'an answer with the loading date of one shipper', t.answer('L-1ST', jsonb_build_object('loadings', jsonb_build_object(t.shipper(1), t.day(5)))), 'loading date of each');
select t.refused('till loaded', 'loading after the departure', t.answer('L-1ST', jsonb_build_object('loadings', jsonb_build_object(t.shipper(1), t.day(5), t.shipper(2), t.day(30)))), 'cannot be after the departure');
do $$ begin perform t.do(t.answer('L-1ST', jsonb_build_object('confirmation', 'SEA-4711', 'loadings', jsonb_build_object(t.shipper(1), t.day(5), t.shipper(2), t.day(7))))); end $$;
select t.as_person('manager');
select t.ok('till loaded', 'the Logistics team sees the number and the loading date of each shipper; the last one counts for the shipment', t.journey('L-1ST') #>> '{now,confirmation}' = 'SEA-4711' and (t.journey('L-1ST') #>> '{now,loading}')::timestamptz = (t.day(7) || 'T00:00:00Z')::timestamptz
  and (select array_agg(p ->> 'loading' order by p ->> 'loading') from jsonb_array_elements(t.journey('L-1ST') -> 'parties') p) = array[t.day(5), t.day(7)], (t.journey('L-1ST') -> 'parties')::text);

-- ---------- the steps ----------
select t.as_person('air_person');
select t.refused('till loaded', 'another service provider enters no step', t.step('EMPTY_PICKED_UP', -4), 'not found');
select t.refused('till loaded', 'nor sends a draft', t.draft(1, 'air_person'), 'not found');
select t.as_person('sea_person');
select t.refused('till loaded', 'a step of another way to travel', t.step('WAREHOUSE_IN', 0), 'does not belong');
select t.refused('till loaded', 'a step in the future', t.step('EMPTY_PICKED_UP', 3), 'in the future');
do $$ begin perform t.do(t.step('EMPTY_PICKED_UP', -4)); end $$;

-- ---------- a line for every container (docs/adr/0080): 2/CNDYGP-20ST and 2/CNDYGP-40HC ----------
select t.ok('till loaded', 'one line for each planned container, with the details of its type', (select string_agg(concat_ws(' ', u ->> 'n', u ->> 'code'), ', ' order by (u ->> 'n')::int) from jsonb_array_elements(t.mine() -> 'units') u) = '1 CNDYGP-20ST, 2 CNDYGP-20ST, 3 CNDYGP-40HC, 4 CNDYGP-40HC'
  and t.mine() #> '{units,0}' @> '{"kind": "CONTAINER", "need": ["no"]}', (t.mine() -> 'units')::text);
select t.refused('till loaded', 'loaded without the numbers of the containers', t.step('SHIPPER_LOADED', -3), 'every container first');
select t.refused('till loaded', 'a container number with a wrong check digit', t.boxes(t.box(1, 'CNDYGP-20ST', 'CSQU3054384')), 'not a valid container number');
select t.refused('till loaded', 'a seal without a container', t.boxes(t.box(1, 'CNDYGP-20ST', '', '{"seal": "S1"}')), 'Enter the number of the container');
select t.refused('till loaded', 'the same container on two lines', t.boxes(t.box(1, 'CNDYGP-20ST', t.iso(1)), t.box(2, 'CNDYGP-20ST', t.iso(1))), 'on two lines');
select t.refused('till loaded', 'a container of another type than planned', t.boxes(t.box(1, 'CNDYGP-40HC', t.iso(1))), 'equipment of the shipment was changed');
select t.refused('till loaded', 'a fifth container', t.boxes(t.box(5, 'CNDYGP-40HC', t.iso(5))), 'equipment of the shipment was changed');
select t.refused('till loaded', 'a weight that is no number', t.boxes(t.box(1, 'CNDYGP-20ST', t.iso(1), '{"gross": "heavy"}')), 'Enter a number');
do $$ begin perform t.do(t.boxes(t.box(1, 'CNDYGP-20ST', '', '{"seal": ""}'), t.box(2, 'CNDYGP-20ST', t.iso(2)))); end $$;
select t.ok('till loaded', 'the second container stays on the second line while the first is empty', t.mine() #>> '{units,0,now,no}' is null and t.mine() #>> '{units,1,now,no}' = t.iso(2), (t.mine() -> 'units')::text);
do $$ begin perform t.do(t.boxes(t.box(1, 'CNDYGP-20ST', lower(t.iso(1)), '{"seal": "S1", "gross": "18000.5"}'), t.box(2, 'CNDYGP-20ST', t.iso(2)), t.box(3, 'CNDYGP-40HC', t.iso(3)))); end $$;
select t.refused('till loaded', 'one of four is still missing', t.step('SHIPPER_LOADED', -3), 'every container first');
do $$ begin perform t.do(t.boxes(t.box(4, 'CNDYGP-40HC', t.iso(4)))); perform t.do(t.boxes(t.box(1, 'CNDYGP-20ST', t.iso(2)), t.box(2, 'CNDYGP-20ST', t.iso(1)))); end $$;
select t.ok('till loaded', 'two lines change their numbers; what was not sent stays', t.mine() #>> '{units,0,now,no}' = t.iso(2) and t.mine() #>> '{units,1,now,no}' = t.iso(1) and t.mine() #>> '{units,0,now,seal}' = 'S1' and t.mine() #>> '{units,0,now,gross}' = '18000.500', (t.mine() -> 'units')::text);
select t.as_person('air_person');
select t.refused('till loaded', 'another service provider saves no container', t.boxes(t.box(1, 'CNDYGP-20ST', t.iso(1))), 'not found');
select t.as_person('purchaser');
select t.refused('till loaded', 'nor does Purchasing', t.boxes(t.box(1, 'CNDYGP-20ST', t.iso(1))), 'Only the Logistics team');
select t.as_person('manager');
do $$ begin perform t.do(t.boxes(t.box(1, 'CNDYGP-20ST', t.iso(2), '{"seal": "S2"}'))); end $$;
select t.ok('till loaded', 'the Logistics team corrects a line; the equipment stays as planned', t.journey('L-1ST') #>> '{units,0,now,seal}' = 'S2' and public.fn_equipment_said(t.id('L-1ST')) = '(2/CNDYGP-20ST, 2/CNDYGP-40HC)');
reset role;
select t.ok('till loaded', 'they are the containers of demurrage and storage', (select count(*) from ops.fn_unit_days(t.id('L-1ST'))) = 4);
set role authenticated;
select t.as_person('sea_person');
do $$ begin perform t.do(t.step('SHIPPER_LOADED', -3)); end $$;
select t.refused('till loaded', 'a step before the one it follows', t.step('PORT_IN', -5), 'follow each other');
do $$ begin perform t.do(t.step('PORT_IN', -2)); perform t.do(t.step('EXPORT_CLEARED', -1)); end $$;
select t.as_person('manager');
select t.ok('till loaded', 'the steps show at once, with a notice; the expected loading date stays beside the real one', (select count(*) from jsonb_array_elements(t.journey('L-1ST') -> 'steps') e where e ->> 'on' is not null) = 4 and t.journey('L-1ST') #>> '{now,loading}' is not null and t.journey('L-1ST') ->> 'finished' = 'false'
  and exists (select 1 from public.workflow_notifications n where n.title = 'The service provider updated the shipment' and t.id('manager') = any (n.user_ids)));

-- ---------- the drafts ----------
select t.as_person('sea_person');
select t.refused('till loaded', 'a draft in the folder of somebody else', t.draft(1, 'manager'), 'file of the draft');
reset role;
select t.breaks('send a draft', 'sea_person', t.draft(1), 'public.workflow_notifications', '{ops.booking_bill,public.workflow_notifications}');
set role authenticated;
select t.as_person('manager');
select t.ok('till loaded', 'both sides may open the file, another organization may not', public.fn_draft_open(t.file_of(1, 'sea_person')));
select t.as_person('air_person');
select t.ok('till loaded', 'another service provider cannot open it', not public.fn_draft_open(t.file_of(1, 'sea_person')));
select t.as_person('purchaser');
select t.refused('till loaded', 'Purchasing approves no draft', t.decide(1, true), 'Only the Logistics team');
select t.as_person('sea_person');
select t.refused('till loaded', 'nor does the service provider itself', t.decide(1, true), 'Shipment not found');
select t.as_person('manager');
select t.refused('till loaded', 'a draft sent back without a reason', t.decide(1, false), 'has to be corrected');
select t.refused('till loaded', 'a draft that was not sent yet', t.decide(2, true), 'No draft waits');
do $$ begin perform t.do(t.decide(1, false, 'The name of the consignee is wrong')); end $$;
select t.as_person('sea_person');
select t.ok('till loaded', 'the service provider reads why, with a notice', exists (select 1 from jsonb_array_elements(t.mine() -> 'bills') b where b ->> 'approved' = 'false' and b ->> 'note' like 'The name%') and exists (select 1 from public.workflow_notifications n where n.title = 'Your draft has to be corrected' and t.id('sea_person') = any (n.user_ids)));
do $$ begin perform t.do(t.draft(1)); perform t.do(t.draft(2)); end $$;
select t.ok('till loaded', 'the second draft of a bill has its number and waits again', exists (select 1 from jsonb_array_elements(t.mine() -> 'bills') b where b #>> '{draft,no}' = '2' and b ->> 'approved' is null));
select t.as_person('manager');
do $$ begin perform t.do(t.decide(1, true)); perform t.do(t.decide(2, true)); end $$;
select t.refused('till loaded', 'an approved draft is decided once', t.decide(1, true), 'No draft waits');
select t.ok('till loaded', 'STEP 4 is not finished before the goods are on board', t.journey('L-1ST') ->> 'finished' = 'false');
select t.as_person('sea_person');
select t.refused('till loaded', 'an approved draft is not sent again', t.draft(1), 'approved already');
do $$ begin perform t.do(t.step('ON_BOARD', 0)); end $$;
select t.as_person('manager');
select t.ok('till loaded', 'on board and every draft approved: STEP 4 is finished, the goods did not leave yet', t.journey('L-1ST') @> '{"finished": true, "open": true}');
do $$ begin perform t.do(format('select public.fn_booking_step(%L, %L, null)', t.id('L-1ST'), 'ON_BOARD')); end $$;
select t.ok('till loaded', 'a step entered by mistake is taken back', t.journey('L-1ST') ->> 'finished' = 'false');
-- the same bill asked again keeps what was approved, a changed one starts anew
do $$ begin perform t.do(t.correct('L-1ST', jsonb_build_object('bills', jsonb_build_array(t.one_bill(t.shipper(1)), t.one_bill(t.shipper(2)))))); end $$;
select t.ok('till loaded', 'a bill that stays the same keeps its approved draft, a changed one needs a new one', (select string_agg(coalesce(b ->> 'approved', 'none'), ' ' order by b ->> 'approved' nulls last) from jsonb_array_elements(t.journey('L-1ST') -> 'bills') b) = 'true none', (t.journey('L-1ST') -> 'bills')::text);
select t.as_person('other_manager');
select t.ok('till loaded', 'another organization sees no bill and no loading date', (select count(*) from ops.booking_bill) = 0 and (select count(*) from ops.booking_loading) = 0);
reset role;
