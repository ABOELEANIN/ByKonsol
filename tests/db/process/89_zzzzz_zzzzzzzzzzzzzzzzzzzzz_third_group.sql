-- Own logistics statuses on My MAP, stock of a FIN without Customs, and the money of a return (docs/adr/0117).
set client_min_messages = warning;
reset role;
create function t.tg_id(k text) returns uuid language sql immutable as $$ select md5('third ' || k)::uuid $$;
create function t.tg_map(k text) returns jsonb language sql stable as $$ select s from jsonb_array_elements(public.fn_my_map(null, false) -> 'shipments') s where s ->> 'id' = t.id(k)::text $$;
create function t.tg_steps(k text) returns text language sql stable as $$ select string_agg(o ->> 'step', ' ' order by o ->> 'step') from jsonb_array_elements(public.fn_open_steps() -> 'open') o where o ->> 'of' = t.id(k)::text and o ->> 'step' in ('RECEIVE', 'RETURN_NOTE', 'RETURN_SETTLE', 'TAKE_INTO_STOCK') $$;
create function t.tg_unload(k text) returns jsonb language sql stable as $$ select t.next(k) -> 'unload' $$;
create function t.tg_customs(p_on boolean) returns void language sql security definer as $$
  insert into public.organization_module_settings (organization_id, module_code, enabled) values (t.id('NILE'), 'CST', p_on) on conflict (organization_id, module_code) do update set enabled = excluded.enabled $$;
create function t.tg_note(k text, more jsonb default '{}') returns text language sql stable as $$
  select format('select public.fn_return_note_save(%L)', jsonb_build_object('id', t.tg_id(k), 'shipment', t.id('RT-BACK'), 'kind', 'CREDIT', 'no', 'CN-' || k, 'on', public.fn_today(), 'amount', '10', 'currency', 'EGP') || more) $$;
create function t.tg_money(k text default 'RT-BACK') returns jsonb language sql stable as $$ select public.fn_return_money(t.id(k)) $$;
-- a foreign inbound shipment of 20 that customs released, without a declaration in the app
create function t.tg_fin(k text) returns void language plpgsql security definer as $$ begin
  perform t.ship_of(k, 'FIN', 'OFCL');
  insert into ops.shipment_line (shipment_id, tenant_id, po_line_id, quantity) select t.id(k), t.id('NILE'), l.id, 20 from public.purchase_order_lines l join public.purchase_orders o on o.id = l.order_id where o.tenant_id = t.id('NILE') and o.order_no = 'L-1' and l.line_no = 1;
  insert into ops.milestone (shipment_id, tenant_id, event_code, actual_at, source) values (t.id(k), t.id('NILE'), 'ARRIVAL', now() - interval '5 days', 'USER'), (t.id(k), t.id('NILE'), 'RELEASED', now() - interval '3 days', 'USER') on conflict (shipment_id, event_code) do update set actual_at = excluded.actual_at; end $$;
grant execute on all functions in schema t to public;

-- ---------- own statuses on My MAP ----------
select t.tg_fin('TG-FIN'), t.tg_fin('TG-FIN2');
set role authenticated;
select t.as_person('manager');
create temp table tg_before as select s ->> 'id' as id, s ->> 'status' as status, s ->> 'status_at' as at, s ->> 'place_code' as place from jsonb_array_elements(public.fn_my_map(null, false) -> 'shipments') s;
select t.ok('own statuses on the map', 'without one the map shows the status of the app only', t.tg_map('TG-FIN') -> 'own' = 'null', t.tg_map('TG-FIN')::text);
reset role;
insert into ops.status_value (code, area, position, name, color, own, after_code, event_code) values ('LOG_TG_RELEASED', 'LOGISTICS', 90, 'Papers at the gate', null, true, (select x.status from ops.fn_map_shipments(null, null, t.id('TG-FIN')) x), 'RELEASED'), ('LOG_TG_MOON', 'LOGISTICS', 91, 'Waits for the crane', '#123456', true, (select x.status from ops.fn_map_shipments(null, null, t.id('TG-FIN')) x), 'GATE_OUT');
set role authenticated;
select t.as_person('manager');
select t.ok('own statuses on the map', 'an own one shows once its event is recorded, without a colour of its own', t.tg_map('TG-FIN') -> 'own' = '{"name": "Papers at the gate"}', t.tg_map('TG-FIN')::text);
select t.ok('own statuses on the map', 'the page of the shipment says the same', exists (select 1 from jsonb_array_elements(public.fn_shipment_statuses_of(t.id('TG-FIN'))) x where x ->> 'area' = 'LOGISTICS' and x #>> '{own,name}' = 'Papers at the gate' and x ->> 'code' = t.tg_map('TG-FIN') ->> 'status'));
select t.ok('own statuses on the map', 'no shipment changed its status, its day or its place', not exists ((select s ->> 'id', s ->> 'status', s ->> 'status_at', s ->> 'place_code' from jsonb_array_elements(public.fn_my_map(null, false) -> 'shipments') s) except select * from tg_before));
reset role;
delete from ops.status_value where code like 'LOG\_TG\_%';

-- ---------- stock of a FIN ----------
create table t.tg_was as select public.fn_org_module_on(t.id('NILE'), 'CST') as on_then;
select t.tg_customs(true);
set role authenticated;
select t.as_person('warehouse');
do $$ begin perform t.do(t.store('TG-FIN', -1, '20', '2', '{"note": "Two are wet"}')); end $$;
select t.ok('stock of a FIN', 'with Customs it does not wait for a GRN', t.in_home('TG-FIN') = 'UNLOAD DONE' and t.tg_unload('TG-FIN') -> 'receipt' = 'null', t.in_home('TG-FIN'));
select t.refused('stock of a FIN', 'with Customs a GRN is not taken', t.grn('TG-FIN', '[{"lot": "FF-1", "qty": 20, "damaged": 2}]'), 'from their declaration');
reset role;
select t.tg_customs(false);
set role authenticated;
select t.as_person('warehouse');
select t.ok('stock of a FIN', 'without Customs it waits for its GRN and lot number', t.in_home('TG-FIN') = 'UNLOAD RECEIVE' and t.tg_unload('TG-FIN') @> '{"receipt": {"waits": true, "may": true}}' and (t.tg_unload('TG-FIN') #> '{lines,0}') @> '{"stocked": true}' and t.tg_steps('TG-FIN') = 'RECEIVE', t.tg_unload('TG-FIN')::text);
select t.refused('stock of a FIN', 'the lots have to make what was unloaded', t.grn('TG-FIN', '[{"lot": "FF-1", "qty": 19, "damaged": 2}]'), 'The lots make');
do $$ begin perform t.do(t.grn('TG-FIN', '[{"lot": "FF-1", "qty": 20, "damaged": 2}]', 'GRN-F1')); perform t.do(t.grn('TG-FIN', '[{"lot": "FF-1", "qty": 20, "damaged": 2}]', 'GRN-F1')); end $$;
select t.ok('stock of a FIN', 'both books have it once, as a foreign purchase without an origin', t.there('T-RAW', 'FF-1') = '18 usable 2 held' and t.booked('T-RAW', 'FF-1') = '18 usable 2 held' and t.lot_of('T-RAW', 'FF-1') @> '{"source": "FOREIGN", "origin": null, "paper": "GRN-F1", "under_customs": false}', t.lot_of('T-RAW', 'FF-1')::text);
select t.ok('stock of a FIN', 'it waits no more', t.in_home('TG-FIN') = 'UNLOAD DONE' and t.tg_steps('TG-FIN') is null, t.tg_steps('TG-FIN'));
do $$ begin perform t.do(t.again('TG-FIN', 'Counted again')); perform t.do(t.store('TG-FIN', -1, '20')); perform t.do(t.grn('TG-FIN', '[{"lot": "FF-2", "qty": 20}]', 'GRN-F2')); end $$;
select t.ok('stock of a FIN', 'opened again, the first lot is empty and the second one full', t.there('T-RAW', 'FF-1') = '0 usable 0 held' and t.there('T-RAW', 'FF-2') = '20 usable 0 held', t.there('T-RAW', 'FF-2'));
do $$ begin perform t.do(t.store('TG-FIN2', -1, '20')); end $$;
reset role;
select t.tg_customs(true);
-- Customs is switched on later and declares both shipments
set session_replication_role = replica;
insert into cst.declaration (id, tenant_id, country_code, direction, regime, declaration_no, currency, fx_rate, status, released_at, shipment_id) select t.tg_id(k), t.id('NILE'), 'EG', 'IMPORT', 'HOME_USE', 'ICD-' || k, 'USD', 1, 'RELEASED', now() - interval '1 day', t.id(k) from unnest('{TG-FIN,TG-FIN2}'::text[]) k;
insert into cst.declaration_line (declaration_id, tenant_id, line_no, hs_code, item_code, quantity, uom, customs_value) select t.tg_id(k), t.id('NILE'), 1, '5208120000', 'T-RAW', 20, (select g.base_uom from goods_services.goods_services g where g.organization_uid = t.org() and g.item_code = 'T-RAW'), 100 from unnest('{TG-FIN,TG-FIN2}'::text[]) k;
set session_replication_role = origin;
set role authenticated;
select t.as_person('manager');
select t.ok('stock of a FIN', 'with Customs again the lots stay to be seen', t.tg_unload('TG-FIN') @> '{"receipt": {"waits": false}}' and (t.tg_unload('TG-FIN') #> '{lines,0}') @> '{"got": [{"lot": "FF-2", "qty": 20}]}', t.tg_unload('TG-FIN')::text);
select t.ok('stock of a FIN', 'only the one without a GRN waits for its declaration', t.tg_steps('TG-FIN') is null and t.tg_steps('TG-FIN2') = 'TAKE_INTO_STOCK', concat_ws(' | ', t.tg_steps('TG-FIN'), t.tg_steps('TG-FIN2')));
select t.refused('stock of a FIN', 'the same goods come in a second time from the declaration', format('select public.fn_cmp_icd_receive(null, %L, %L)', t.tg_id('TG-FIN'), 'CAIRO'), 'came into stock with their GRN');
do $$ begin perform public.fn_cmp_icd_receive(null, t.tg_id('TG-FIN2'), 'CAIRO'); end $$;
select t.ok('stock of a FIN', 'the other one comes in from its declaration', t.lot_of('T-RAW', 'ICD-TG-FIN2/1') @> '{"source": "IMPORT", "usable": 20}', t.lot_of('T-RAW', 'ICD-TG-FIN2/1')::text);
reset role;
select t.tg_customs(false);
set role authenticated;
select t.as_person('warehouse');
select t.ok('stock of a FIN', 'goods with a declaration wait for no GRN when Customs is switched off', t.in_home('TG-FIN2') = 'UNLOAD DONE', t.in_home('TG-FIN2'));
reset role;
select t.tg_customs((select on_then from t.tg_was));

-- ---------- the money of a return ----------
set role authenticated;
select t.as_person('manager');
select t.ok('money of a return', 'the vendor owes what went back, at the price of the first order', t.tg_money() @> '{"side": "VENDOR", "state": "NOTE", "may": true, "notes": []}' and jsonb_array_length(t.tg_money() -> 'worth') = 1 and (t.tg_money() #>> '{worth,0,amount}')::numeric > 0 and (t.tg_money() #>> '{worth,0,noted}')::numeric = 0, t.tg_money()::text);
select t.ok('money of a return', 'goods of a customer are money the organization owes', t.tg_money('RT-HOME') @> '{"side": "CUSTOMER", "state": "NOTE"}', t.tg_money('RT-HOME')::text);
select t.ok('money of a return', 'a shipment that is no return has none', t.tg_money('RT-IN') is null);
select t.ok('money of a return', 'the missing note is an open step', t.tg_steps('RT-BACK') = 'RETURN_NOTE', t.tg_steps('RT-BACK'));
select t.refused('wrong input', 'a note without a number', t.tg_note('1', '{"no": " "}'), 'Enter the number of the note');
select t.refused('wrong input', 'a note without a day', t.tg_note('1', '{"on": ""}'), 'Enter the day');
select t.refused('wrong input', 'a note of tomorrow', t.tg_note('1', jsonb_build_object('on', public.fn_today() + 1)), 'lies in the future');
select t.refused('wrong input', 'a note of nothing', t.tg_note('1', '{"amount": "0"}'), 'above 0');
select t.refused('wrong input', 'a note with words as its amount', t.tg_note('1', '{"amount": "ten"}'), 'above 0');
select t.refused('wrong input', 'a note in no currency', t.tg_note('1', '{"currency": "XQX"}'), 'Choose the currency');
select t.refused('wrong input', 'a note of no kind', t.tg_note('1', '{"kind": "GIFT"}'), 'Choose the kind');
select t.refused('wrong input', 'a note with an unknown step', t.tg_note('1', '{"action": "X"}'), 'Unknown step');
select t.refused('wrong input', 'a note on a shipment that is no return', t.tg_note('1', jsonb_build_object('shipment', t.id('RT-IN'))), 'Shipment not found');
select t.refused('wrong input', 'a note nobody knows is settled', t.tg_note('1', '{"action": "SETTLE", "how": "PAID"}'), 'not found');
select t.refused('wrong input', 'a note on a cancelled return', t.tg_note('1', jsonb_build_object('shipment', t.id('RT-BACK2'))), 'was cancelled');
select t.as_person('other_manager');
select t.refused('no right', 'another organization enters a note', t.tg_note('1'), 'Shipment not found');
select t.ok('no right', 'another organization sees no money', t.tg_money() is null);
select t.as_person('warehouse');
select t.refused('no right', 'the warehouse enters a note', t.tg_note('1'), 'Only a manager');
select t.ok('no right', 'the warehouse sees no money and no step about it', t.tg_money() is null and t.tg_steps('RT-BACK') is null);
select t.as_person('seller');
select t.ok('no right', 'Sales sees the returns of customers, not those of vendors', t.tg_money() is null and t.tg_money('RT-HOME') @> '{"may": true}', t.tg_money('RT-HOME')::text);
reset role;
select t.breaks('enter a note of a return', 'manager', t.tg_note('1'), 'ops.return_note', '{ops.return_note}');
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(t.tg_note('1')); end $$;
select t.ok('again', 'a note sent twice is one', jsonb_array_length(t.tg_money() -> 'notes') = 1 and t.tg_money() @> '{"state": "SETTLE", "notes": [{"no": "CN-1", "amount": 10, "settled_on": null}]}' and t.tg_steps('RT-BACK') = 'RETURN_SETTLE', t.tg_money()::text);
select t.refused('money of a return', 'the same number twice', t.tg_note('2', '{"no": "cn-1"}'), 'is there already');
select t.refused('wrong input', 'a note settled before its day', t.tg_note('1', jsonb_build_object('action', 'SETTLE', 'how', 'PAID', 'on', public.fn_today() - 1)), 'before the day of the note');
select t.refused('wrong input', 'a note settled in no way', t.tg_note('1', '{"action": "SETTLE"}'), 'Say whether');
do $$ begin perform t.do(t.tg_note('1', '{"action": "SETTLE", "how": "OFFSET", "ref": "INV-9"}')); end $$;
select t.ok('money of a return', 'taken off another invoice, it is settled', t.tg_money() @> '{"state": "DONE", "notes": [{"settled_how": "OFFSET", "settled_ref": "INV-9"}]}' and t.tg_steps('RT-BACK') is null, t.tg_money()::text);
select t.refused('money of a return', 'settled twice', t.tg_note('1', '{"action": "SETTLE", "how": "PAID"}'), 'set off already');
select t.refused('wrong input', 'a note removed without a reason', t.tg_note('1', '{"action": "REMOVE"}'), 'Enter the reason');
do $$ begin perform t.do(t.tg_note('1', '{"action": "REMOVE", "why": "Wrong return"}')); end $$;
select t.ok('money of a return', 'a removed note stays with its reason and counts no more', t.tg_money() @> '{"state": "NOTE", "notes": [{"removed": "Wrong return"}]}' and (t.tg_money() #>> '{worth,0,noted}')::numeric = 0, t.tg_money()::text);
do $$ begin perform t.do(t.tg_note('3', '{"no": "CN-1", "kind": "DEBIT"}')); end $$;
select t.ok('money of a return', 'its number is free again', t.tg_money() @> '{"state": "SETTLE"}');
reset role;
