-- STEP 5 by flow (docs/adr/0073): FIN and FOU go to customs, LIN to the warehouse to unload, LOU to the warehouse to load.
-- L-1ST (FIN) finished STEP 4 in 89_till_loaded.sql.
set client_min_messages = warning;
reset role;
create function t.next(k text) returns jsonb language sql stable as $$ select public.fn_shipment_next(t.id(k)) $$;
create function t.handed(k text) returns text language sql stable security definer as $$ select h.goes_to from ops.shipment_handover h where h.shipment_id = t.id(k) $$;
create function t.moment(d int, h int) returns text language sql stable as $$ select t.day(d) || 'T' || lpad(h::text, 2, '0') || ':00:00Z' $$;
-- every line with this quantity and this much of it damaged
create function t.store(k text, d int, qty text, damaged text default '0', more jsonb default '{}') returns text language sql stable security definer as $$
  select format('select public.fn_warehouse_save(%L, %L)', t.id(k), jsonb_build_object('at', t.moment(d, 0), 'day', t.day(d), 'paper', 'GRN-1', 'lines', (select jsonb_object_agg(x.id, jsonb_build_object('qty', qty, 'damaged', damaged)) from ops.shipment_line x where x.shipment_id = t.id(k))) || more) $$;
create function t.again(k text, why text) returns text language sql stable security definer as $$ select format('select public.fn_warehouse_reopen(%L, %L)', t.id(k), why) $$;
create function t.real_day(k text, code text) returns timestamptz language sql stable security definer as $$ select m.actual_at from ops.milestone m where m.shipment_id = t.id(k) and m.event_code = code $$;
create function t.in_home(k text) returns text language sql stable as $$ select r ->> 'kind' || ' ' || (r ->> 'state') from jsonb_array_elements(public.fn_warehouse_home() -> 'rows') r where (r ->> 'id')::uuid = t.id(k) $$;
create function t.to_declare(k text) returns jsonb language sql stable as $$ select r from jsonb_array_elements(public.fn_customs_waiting()) r where (r ->> 'id')::uuid = t.id(k) $$;
create function t.start_it(k text) returns jsonb language sql stable as $$ select public.fn_customs_start(t.id(k)) $$;
create function t.codes(k text) returns text language sql stable as $$ select string_agg(e ->> 'code', ' ' order by n) from jsonb_array_elements(t.journey(k) -> 'steps') with ordinality x (e, n) $$;
create function t.did(k text, code text, d int) returns text language sql stable security definer as $$ select format('select public.fn_booking_step(%L, %L, %L)', t.id(k), code, t.day(d)) $$;
create function t.told_to(what text, person text) returns boolean language sql stable security definer as $$ select exists (select 1 from public.workflow_notifications n where n.title = what and t.id(person) = any (n.user_ids)) $$;
select t.ship_of('W-LIN', 'LIN', 'DOMT'), t.ship_of('W-LOU', 'LOU', 'DOMT'), t.ship_of('W-FOU', 'FOU', 'OFCL'), t.ship_of('W-FIN', 'FIN', 'OFCL');
update public.shipments set lsp_forwarder_id = t.id('T-SEA'), lsp_trucker_id = t.id('T-SEA') where id in (t.id('W-LIN'), t.id('W-LOU'), t.id('W-FOU'));
do $$ declare v_in uuid := (select l.id from public.purchase_order_lines l join public.purchase_orders o on o.id = l.order_id where o.tenant_id = t.id('NILE') and o.order_no = 'L-1' and l.line_no = 1);
  v_out uuid := (select l.id from public.sales_order_lines l join public.sales_orders o on o.id = l.order_id where o.tenant_id = t.id('NILE') and o.order_no = 'S23-SO' and l.line_no = 1);
begin perform ops.fn_line_put(v_in, t.id('W-LIN'), 20); perform ops.fn_line_put(v_in, t.id('W-FIN'), 30); perform ops.fn_line_put(v_out, t.id('W-LOU'), 40); perform ops.fn_line_put(v_out, t.id('W-FOU'), 50); end $$;
grant execute on all functions in schema t to public;

set role authenticated;
select t.as_person('manager');
select t.ok('step 5', 'each flow has its own path', (select string_agg(t.next(k) ->> 'kind', ' ' order by n) from unnest(array['W-FIN', 'W-FOU', 'W-LIN', 'W-LOU']) with ordinality x (k, n)) = 'CUSTOMS CUSTOMS UNLOAD LOAD');
select t.ok('step 5', 'all of them wait for STEP 4', (select bool_and(t.next(k) ->> 'state' = 'WAIT' and t.handed(k) is null) from unnest(array['W-FIN', 'W-FOU', 'W-LIN', 'W-LOU']) k));
select t.ok('step 5', 'a shipping request has none', t.next('L-H') is null);
select t.refused('step 5', 'nothing is loaded before the booking is confirmed', t.store('W-LOU', -1, '40'), 'The step before it is not finished');
select t.refused('step 5', 'a foreign shipment is not loaded at the warehouse page', t.store('W-FOU', -1, '50'), 'does not go to the warehouse');
select t.ok('step 5', 'a finished STEP 4 gave the import to customs', t.handed('L-1ST') = 'CUSTOMS' and t.told_to('A shipment goes to customs', 'w_customs'), t.handed('L-1ST'));

-- ---------- LOU: loaded at the warehouse ----------
do $$ begin perform t.do(t.ask('W-LOU', false, t.by_truck(0, '13:30'))); end $$;
select t.ok('step 5', 'a requested booking opens nothing yet', t.next('W-LOU') ->> 'state' = 'WAIT' and t.handed('W-LOU') is null);
do $$ begin perform t.do(t.answer('W-LOU', t.by_truck(0, '13:30'))); end $$;
select t.ok('step 5', 'the confirmed booking opens the loading, and the warehouse is told', t.next('W-LOU') @> '{"kind": "LOAD", "state": "OPEN", "may": true}' and t.handed('W-LOU') = 'LOAD' and t.told_to('A shipment has to be loaded', 'warehouse'), t.next('W-LOU')::text);
select t.as_person('purchaser');
select t.ok('step 5', 'Purchasing reads it', t.next('W-LOU') ->> 'may' = 'false');
select t.refused('step 5', 'and loads nothing', t.store('W-LOU', -1, '40'), 'Only the Warehouse');
select t.as_person('other_manager');
select t.ok('step 5', 'another organization does not see it', t.next('W-LOU') is null and t.in_home('W-LOU') is null);
select t.refused('step 5', 'nor loads it', t.store('W-LOU', -1, '40'), 'Shipment not found');
select t.refused('step 5', 'nor opens it again', t.again('W-LOU', 'x'), 'Shipment not found');
select t.as_person('warehouse');
select t.ok('step 5', 'the page of the warehouse lists it', t.in_home('W-LOU') = 'LOAD OPEN' and public.fn_warehouse_home() ->> 'may' = 'true', public.fn_warehouse_home()::text);
select t.refused('step 5', 'a day in the future', t.store('W-LOU', 2, '40'), 'in the future');
select t.refused('step 5', 'no moment', t.store('W-LOU', -1, '40', '0', '{"at": ""}'), 'date and the time');
select t.refused('step 5', 'a day that is not the day of the moment', t.store('W-LOU', -1, '40', '0', jsonb_build_object('day', t.day(-9))), 'date and the time');
select t.refused('step 5', 'more than the shipment has', t.store('W-LOU', -1, '41'), 'More is loaded');
select t.refused('step 5', 'a quantity that is none', t.store('W-LOU', -1, 'many'), 'quantity of every line');
select t.refused('step 5', 'a line without a quantity', t.store('W-LOU', -1, ''), 'quantity of every line');
select t.refused('step 5', 'more damaged than loaded', t.store('W-LOU', -1, '10', '11'), 'More is damaged');
select t.refused('step 5', 'less than the shipment has, without a word', t.store('W-LOU', -1, '39'), 'Say in the note');
reset role;
select t.breaks('load at the warehouse', 'warehouse', t.store('W-LOU', -1, '39', '1', '{"note": "One roll is wet"}'), 'ops.milestone', '{ops.warehouse_work,ops.warehouse_line,ops.milestone,public.workflow_notifications}');
set role authenticated;
select t.as_person('warehouse');
select t.ok('step 5', 'loaded, with the difference and the words', t.next('W-LOU') @> '{"state": "DONE", "note": "One roll is wet", "paper": "GRN-1", "lines": [{"qty": 40, "done": 39, "damaged": 1}]}' and t.in_home('W-LOU') = 'LOAD DONE', t.next('W-LOU')::text);
select t.refused('step 5', 'it is recorded once', t.store('W-LOU', -1, '40'), 'recorded already');
select t.as_person('manager');
select t.ok('step 5', 'loading fills in the step of STEP 4 and ends it', t.real_day('W-LOU', 'SHIPPER_LOADED') = (t.day(-1) || 'T00:00:00Z')::timestamptz and t.journey('W-LOU') ->> 'finished' = 'true', t.journey('W-LOU')::text);
select t.ok('step 5', 'the managers hear of the difference', t.told_to('Goods were loaded with a difference', 'manager'));
select t.refused('step 5', 'the day is not changed in STEP 4 any more', format('select public.fn_booking_step(%L, %L, %L)', t.id('W-LOU'), 'SHIPPER_LOADED', t.day(0)), 'warehouse recorded');
select t.refused('step 5', 'opened again without a reason', t.again('W-LOU', ' '), 'Say why');
reset role;
select t.breaks('open the warehouse work again', 'manager', t.again('W-LOU', 'Counted wrong'), 'ops.milestone', '{ops.warehouse_work,ops.milestone}');
set role authenticated;
select t.as_person('manager');
select t.ok('step 5', 'opened again: the day is gone, the reason stays', t.next('W-LOU') @> '{"state": "OPEN", "reopened": "Counted wrong", "at": null}' and t.real_day('W-LOU', 'SHIPPER_LOADED') is null);
select t.refused('step 5', 'what is open is not opened', t.again('W-LOU', 'x'), 'cannot be opened');
do $$ begin perform t.do(t.store('W-LOU', -1, '40')); perform t.do(t.correct('W-LOU', jsonb_build_object('atd', t.day(0)))); end $$;
select t.refused('step 5', 'goods that left are not loaded again', t.again('W-LOU', 'x'), 'cannot be opened');

-- ---------- LIN: unloaded at the warehouse ----------
do $$ begin perform t.do(t.ask('W-LIN', false, t.by_truck(0, '13:30'))); perform t.do(t.answer('W-LIN', t.by_truck(0, '13:30'))); end $$;
select t.ok('step 5', 'goods that come in wait until they are loaded at the vendor', t.next('W-LIN') ->> 'state' = 'WAIT');
do $$ begin perform t.do(format('select public.fn_booking_step(%L, %L, %L)', t.id('W-LIN'), 'SHIPPER_LOADED', t.day(-3))); end $$;
select t.ok('step 5', 'STEP 4 is finished: the warehouse is told to unload', t.handed('W-LIN') = 'UNLOAD' and t.next('W-LIN') ->> 'state' = 'OPEN' and t.told_to('A shipment has to be unloaded', 'warehouse'));
do $$ begin perform t.do(t.correct('W-LIN', jsonb_build_object('atd', t.day(-2)))); end $$;
select t.as_person('warehouse');
select t.refused('step 5', 'unloaded before the goods left', t.store('W-LIN', -3, '20'), 'before they left');
do $$ begin perform t.do(t.store('W-LIN', -1, '21', '0', '{"note": "One more than on the note"}')); end $$;
select t.ok('step 5', 'more than expected can come in, and the shipment is delivered and arrived', t.next('W-LIN') @> '{"state": "DONE", "lines": [{"done": 21}]}' and t.real_day('W-LIN', 'DELIVERED') = t.moment(-1, 0)::timestamptz and t.real_day('W-LIN', 'ARRIVAL') = t.moment(-1, 0)::timestamptz);
select t.as_person('manager');
select t.ok('step 5', 'it stands in the tab 7_DELIVERED', t.line('W-LIN') like 'DELIVERED%', t.line('W-LIN'));
do $$ begin perform t.do(t.again('W-LIN', 'Wrong truck')); end $$;
select t.ok('step 5', 'opened again it is not delivered', t.real_day('W-LIN', 'DELIVERED') is null and t.real_day('W-LIN', 'ARRIVAL') is null and t.in_home('W-LIN') = 'UNLOAD OPEN');

-- ---------- FIN and FOU: customs ----------
select t.ok('step 5', 'goods that left are given to customs too, though STEP 4 was not finished', t.to_declare('W-FIN') is null);
do $$ begin perform t.do(t.correct('W-FIN', jsonb_build_object('atd', t.day(-9)))); end $$;
-- the clearance of an export stands in STEP 5: customs gets the goods before they go on board
do $$ begin perform t.do(t.ucrd('W-FOU', '7777777777777777055')); perform t.do(t.ask('W-FOU', false, t.sailing())); perform t.do(t.answer('W-FOU', t.sailing())); end $$;
select t.ok('step 5', 'STEP 4 of an export has no clearance, that of an import keeps it', t.codes('W-FOU') = 'EMPTY_PICKED_UP SHIPPER_LOADED PORT_IN ON_BOARD' and t.codes('L-1ST') = 'EMPTY_PICKED_UP SHIPPER_LOADED PORT_IN EXPORT_CLEARED ON_BOARD', t.codes('W-FOU'));
select t.refused('step 5', 'the clearance of an export is not entered in STEP 4', t.did('W-FOU', 'EXPORT_CLEARED', -2), 'does not belong');
do $$ begin perform t.do(t.did('W-FOU', 'EMPTY_PICKED_UP', -5)); perform t.do(t.did('W-FOU', 'SHIPPER_LOADED', -4)); end $$;
select t.ok('step 5', 'an export waits until its goods are in the port', t.next('W-FOU') ->> 'state' = 'WAIT' and t.handed('W-FOU') is null and t.to_declare('W-FOU') is null);
do $$ begin perform t.do(t.did('W-FOU', 'PORT_IN', -3)); end $$;
select t.ok('step 5', 'then customs gets it, before it is on board', t.next('W-FOU') ->> 'state' = 'OPEN' and t.handed('W-FOU') = 'CUSTOMS' and t.journey('W-FOU') ->> 'finished' = 'false', t.next('W-FOU')::text);
select t.ok('step 5', 'both stand in the list of customs', t.to_declare('W-FIN') ->> 'module' = 'FIN' and t.to_declare('W-FOU') ->> 'module' = 'FOU' and t.handed('W-FIN') = 'CUSTOMS' and t.handed('W-FOU') = 'CUSTOMS' and t.next('W-FIN') @> '{"state": "OPEN", "on": true, "declarations": []}', t.next('W-FIN')::text);
select t.ok('step 5', 'an ICD is filled in from the shipment and its order', t.start_it('W-FIN') @> jsonb_build_object('decl_type', 'ICD', 'regime', 'HOME_USE', 'shipment_id', t.id('W-FIN'), 'currency', 'EGP') and jsonb_array_length(t.start_it('W-FIN') -> 'lines') = 1
  and (t.start_it('W-FIN') #>> '{lines,0,quantity}')::numeric = 30 and (t.start_it('W-FIN') #>> '{lines,0,customs_value}')::numeric = 60 and (t.start_it('W-FIN') #>> '{lines,0,sources,0,qty}')::numeric = 30, t.start_it('W-FIN')::text);
select t.ok('step 5', 'an ECD for goods that go abroad', t.start_it('W-FOU') @> '{"decl_type": "ECD", "regime": "EXPORT", "acid_no": null}' and (t.start_it('W-FOU') #>> '{lines,0,quantity}')::numeric = 50, t.start_it('W-FOU')::text);
select t.refused('step 5', 'a shipment at home has no declaration', $$ select t.start_it('W-LIN') $$, 'Shipment not found');
select t.as_person('other_manager');
select t.refused('step 5', 'nor has one of another organization', $$ select t.start_it('W-FIN') $$, 'Shipment not found|switched off');
select t.as_person('manager');
do $$ declare v jsonb := t.start_it('W-FIN'); begin
  v := jsonb_set(v, '{lines,0,hs_code}', to_jsonb(coalesce(nullif(v #>> '{lines,0,hs_code}', ''), (select l.hs_code from cst.declaration_line l limit 1)))) || jsonb_build_object('acid_no', '1234567890123456955');
  perform t.keep('W-ICD', (public.fn_cst_declaration_save(v) ->> 'id')::uuid); end $$;
select t.ok('step 5', 'saved, it leaves the list, and the card shows it', t.to_declare('W-FIN') is null and t.next('W-FIN') #>> '{declarations,0,status}' = 'DRAFT' and t.next('W-FIN') ->> 'state' = 'OPEN', t.next('W-FIN')::text);
reset role;
create function t.customs_says(st text, lodged text, released text) returns void language sql security definer as $$
  update cst.declaration set status = st, lodged_at = lodged::timestamptz, released_at = released::timestamptz where id = t.id('W-ICD') $$;
set session_replication_role = replica;
alter table cst.declaration enable always trigger trg_85_days_of_shipment;
select t.customs_says('LODGED', t.moment(-4, 9), null);
select t.ok('step 5', 'the registration sets the day at customs', t.real_day('W-FIN', 'CUSTOMS_DECLARED') = t.moment(-4, 9)::timestamptz and t.real_day('W-FIN', 'RELEASED') is null);
select t.customs_says('RELEASED', t.moment(-4, 9), t.moment(-2, 9));
select t.ok('step 5', 'the release sets the other one and ends STEP 5', t.real_day('W-FIN', 'RELEASED') = t.moment(-2, 9)::timestamptz and (select n.state from ops.fn_next_step(t.id('W-FIN')) n) = 'DONE');
select t.customs_says('DRAFT', null, null);
select t.ok('step 5', 'taken back, both days go', t.real_day('W-FIN', 'CUSTOMS_DECLARED') is null and t.real_day('W-FIN', 'RELEASED') is null);
update ops.milestone set actual_at = t.moment(-5, 9)::timestamptz, source = 'MANUAL' where shipment_id = t.id('W-FIN') and event_code = 'CUSTOMS_DECLARED';
select t.customs_says('LODGED', t.moment(-4, 9), null);
select t.ok('step 5', 'a day that somebody entered stays', t.real_day('W-FIN', 'CUSTOMS_DECLARED') = t.moment(-5, 9)::timestamptz);
select t.customs_says('DRAFT', null, null);
-- the ECD of the export
update cst.declaration set shipment_id = t.id('W-FOU'), direction = 'EXPORT', regime = 'EXPORT', acid_id = null, ucr_no = '7777777777777777055' where id = t.id('W-ICD');
-- a line of an older declaration, which does not say from which goods of the shipment it comes
insert into cst.declaration_line (id, declaration_id, tenant_id, line_no, hs_code, quantity, uom, customs_value) select md5('W-ECD line')::uuid, d.id, d.tenant_id, 99, '110100', 1, 'KG', 1 from cst.declaration d where d.id = t.id('W-ICD');
select t.customs_says('LODGED', t.moment(-2, 9), null);
select t.ok('step 5', 'the ECD sets the day at customs of an export', t.real_day('W-FOU', 'CUSTOMS_DECLARED') = t.moment(-2, 9)::timestamptz and (select n.state from ops.fn_next_step(t.id('W-FOU')) n) = 'OPEN');
select t.customs_says('RELEASED', t.moment(-2, 9), t.moment(-1, 9));
select t.ok('step 5', 'its release ends STEP 5 of an export', t.real_day('W-FOU', 'RELEASED') = t.moment(-1, 9)::timestamptz and (select n.state from ops.fn_next_step(t.id('W-FOU')) n) = 'DONE');
set role authenticated;
select t.as_person('manager');
select t.refused('step 5', 'on board before customs released the goods', t.did('W-FOU', 'ON_BOARD', -2), 'follow each other');
do $$ begin perform t.do(t.did('W-FOU', 'ON_BOARD', -1)); end $$;
select t.ok('step 5', 'on board on the day of the release', t.real_day('W-FOU', 'ON_BOARD') = (t.day(-1) || 'T00:00:00Z')::timestamptz);
reset role;
delete from cst.declaration_line where id = md5('W-ECD line')::uuid;
update cst.declaration set status = 'DRAFT', shipment_id = t.id('W-FIN'), direction = 'IMPORT', regime = 'HOME_USE', ucr_no = null, lodged_at = null, released_at = null where id = t.id('W-ICD');
alter table cst.declaration enable trigger trg_85_days_of_shipment;
set session_replication_role = origin;
select t.ok('step 5', 'every handover is written once', (select count(*) = count(distinct h.shipment_id) and count(*) >= 5 from ops.shipment_handover h));
