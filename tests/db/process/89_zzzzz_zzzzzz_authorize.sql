-- The customs file opens with the shipment; Customs authorizes an import before its booking; a FIN is unloaded after its release (docs/adr/0097).
set client_min_messages = warning;
reset role;
create function t.auth(k text) returns jsonb language sql stable as $$ select public.fn_shipment_authorization(t.id(k)) $$;
create function t.auth_sql(k text, p jsonb) returns text language sql stable security definer as $$ select format('select public.fn_shipment_authorize(%L)', jsonb_build_object('shipment', t.id(k)) || p) $$;
create function t.auth_check(k text, a text) returns text language sql stable as $$ select c ->> 'ok' from jsonb_array_elements(t.auth(k) -> 'checks') c where c ->> 'code' = a $$;
create function t.auth_file(k text) returns cst.customs_file language sql stable security definer as $$ select f from cst.customs_file f where f.shipment_id = t.id(k) and f.part_no = 1 $$;
create function t.auth_told(what text, k text) returns bigint language sql stable security definer as $$ select count(*) from public.workflow_notifications n join public.shipments s on s.reference = n.message where n.title = what and s.id = t.id(k) $$;
create function t.auth_lines(k text) returns jsonb language sql stable security definer as $$ select jsonb_object_agg(x.id, jsonb_build_object('qty', trim_scale(x.quantity)::text, 'damaged', '0')) from ops.shipment_line x where x.shipment_id = t.id(k) $$;
grant execute on all functions in schema t to public;

-- ---------- the file opens with the shipment ----------
select t.ship_of('A-FIN', 'FIN', 'OFCL'), t.ship_of('A-FOU', 'FOU', 'OFCL'), t.ship_of('A-LOU', 'LOU', 'DOMT');
select t.ok('customs file with the shipment', 'an import and an export have a file at once', (t.auth_file('A-FIN')).id is not null and (t.auth_file('A-FOU')).id is not null);
select t.ok('customs file with the shipment', 'a mainland shipment has none', (t.auth_file('A-LOU')).id is null);
update public.shipments set status = 'CANCELLED' where id = t.id('A-FIN');
select t.ok('customs file with the shipment', 'it closes when the shipment is cancelled', (t.auth_file('A-FIN')).closed_at is not null and exists (select 1 from cst.customs_file_event e where e.file_id = (t.auth_file('A-FIN')).id and e.kind = 'CLOSED' and e.note = 'The shipment was cancelled'));
update public.shipments set status = 'PENDING' where id = t.id('A-FIN');
select t.ok('customs file with the shipment', 'and opens again with it', (t.auth_file('A-FIN')).closed_at is null);
select t.ok('customs file with the shipment', 'a cancelled shipment with a declaration keeps its file open', (select bool_and(f.closed_at is null) from public.shipments s join cst.customs_file f on f.shipment_id = s.id where s.status = 'CANCELLED' and exists (select 1 from cst.declaration d where d.shipment_id = s.id)) is not false);

-- ---------- the authorization ----------
set role authenticated;
select t.as_person('manager');
select t.ok('authorization', 'only an import needs one', t.auth('A-FOU') is null and t.auth('A-LOU') is null and t.auth('L-CON') ->> 'state' = 'WAITS');
select t.refused('authorization', 'an export is not authorized', t.auth_sql('A-FOU', '{"action": "GIVE_IT", "reason": "x"}'), 'needs no authorization');
select t.ok('authorization', 'the page says what is missing', t.auth_check('L-CON', 'ACID_NUMBER') = 'NO' and t.auth_check('L-CON', 'PLACE') = 'YES' and t.auth_check('L-CON', 'HS_CODE') = 'YES' and t.auth_check('A-FIN', 'GOODS_LIST') = 'NO', t.auth('L-CON')::text);
select t.as_person('w_specialist');
select t.refused('wrong input', 'an import without its ACID number is not authorized', t.auth_sql('L-CON', '{"action": "GIVE_IT"}'), 'still missing');
select t.as_person('manager');
do $$ begin perform t.do(t.acid('L-CON', t.acids('L-CON', 5))); end $$;
select t.refused('wrong input', 'the Logistics team says why it authorizes instead of Customs', t.auth_sql('L-CON', '{"action": "GIVE_IT"}'), 'instead of Customs');
select t.as_person('purchaser');
select t.refused('no right', 'Purchasing authorizes an import', t.auth_sql('L-CON', '{"action": "GIVE_IT", "reason": "x"}'), 'Customs authorizes an import');
select t.as_person('other_manager');
select t.refused('no right', 'the import of another organization is authorized', t.auth_sql('L-CON', '{"action": "GIVE_IT", "reason": "x"}'), 'Shipment not found');
select t.ok('no right', 'another organization reads no authorization', t.auth('L-CON') is null);
reset role;
select t.breaks('authorize an import', 'w_specialist', t.auth_sql('L-CON', '{"action": "GIVE_IT"}'), 'cst.shipment_authorization', '{cst.shipment_authorization,public.workflow_notifications}');
set role authenticated;
select t.as_person('w_specialist');
select t.ok('works', 'Customs authorized the import', t.auth('L-CON') @> '{"state": "GIVEN", "as": "CUSTOMS_TEAM"}' and jsonb_array_length(t.auth('L-CON') -> 'history') = 1, t.auth('L-CON')::text);
select t.refused('again', 'an import is authorized once', t.auth_sql('L-CON', '{"action": "GIVE_IT"}'), 'authorized already');
select t.ok('works', 'the booking page knows it', (select public.fn_shipment_booking(t.id('L-CON')) ->> 'authorized') is not distinct from 'GIVEN');
reset role;
select t.ok('who did it', 'authorize an import', exists (select 1 from audit.change_log l where l.table_name = 'cst.shipment_authorization' and l.actor = t.id('w_specialist') and (l.new_values ->> 'shipment_id')::uuid = t.id('L-CON')));

-- something changes: the authorization does not hold any more, and holds again when the change is taken back
update ops.shipment_line set quantity = quantity + 1 where id = (select g.id from cst.fn_goods_said(t.id('L-CON')) g order by g.id limit 1);
set role authenticated;
select t.as_person('manager');
select t.ok('authorization', 'another quantity ends it, and the page says so', t.auth('L-CON') ->> 'state' = 'CHANGED' and t.auth('L-CON') -> 'changed' = '["quantity"]', t.auth('L-CON')::text);
select t.refused('authorization', 'a booking waits for the new authorization', t.ask('L-CON', true, '{}'), 'Customs has to authorize');
reset role;
update ops.shipment_line set quantity = quantity - 1 where id = (select g.id from cst.fn_goods_said(t.id('L-CON')) g order by g.id limit 1);
select t.ok('authorization', 'the change is taken back: it holds', (select a.state from cst.fn_authorization(t.id('L-CON')) a) = 'GIVEN');
update ops.shipment_line set quantity = quantity + 2 where id = (select g.id from cst.fn_goods_said(t.id('L-CON')) g order by g.id limit 1);
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(t.auth_sql('L-CON', '{"action": "GIVE_IT", "reason": "Customs is on leave"}')); end $$;
select t.ok('afterwards', 'authorize an import again after a change', t.auth('L-CON') @> '{"state": "GIVEN"}' and jsonb_array_length(t.auth('L-CON') -> 'history') = 2, t.auth('L-CON')::text);
select t.refused('wrong input', 'an authorization is taken back without a reason', t.auth_sql('L-CON', '{"action": "END"}'), 'Enter the reason');
do $$ begin perform t.do(t.auth_sql('L-CON', '{"action": "END", "reason": "Wrong vendor"}')); end $$;
select t.ok('authorization', 'taken back with a reason', t.auth('L-CON') ->> 'state' = 'WAITS');
select t.refused('authorization', 'nothing is left to take back', t.auth_sql('L-CON', '{"action": "END", "reason": "Again"}'), 'is not authorized');
select t.refused('no right', 'the table is written by the server only', 'insert into cst.shipment_authorization (tenant_id, shipment_id, facts, given_as) select t.id(''NILE''), t.id(''L-CON''), ''{}'', ''CUSTOMS_TEAM''', 'permission denied|row-level');

-- ---------- the warehouse unloads an import after its release ----------
select t.ok('unload an import', 'two ends: customs and the warehouse', t.next('WF') @> '{"kind": "CUSTOMS", "unload": {"kind": "UNLOAD", "state": "OPEN"}}', t.next('WF')::text);
select t.refused('unload an import', 'nothing is unloaded before customs released it', t.store('W-FIN', 0, '30'), 'The step before it is not finished');
select t.as_person('warehouse');
select t.ok('unload an import', 'the warehouse sees it', t.in_home('WF') = 'UNLOAD OPEN', t.in_home('WF'));
reset role;
create table t.moves_before as select count(*) as n from goods_services.stock_move;
set role authenticated;
select t.as_person('warehouse');
do $$ begin perform t.do(t.store('WF', 0, '0', '0', jsonb_build_object('lines', t.auth_lines('WF')))); end $$;
select t.ok('unload an import', 'it is unloaded', t.next('WF') #>> '{unload,state}' = 'DONE', t.next('WF')::text);
reset role;
select t.ok('unload an import', 'its goods are not counted a second time', (select count(*) from goods_services.stock_move) = (select n from t.moves_before) and not goods_services.fn_receipt_waits(t.id('WF')));
select t.ok('unload an import', 'Customs is reminded once to take the goods into stock', t.auth_told('An import was unloaded: take its goods into stock on the declaration', 'WF') = 1);
drop table t.moves_before;

-- ---------- reminders and chances of an export ----------
insert into ops.milestone (shipment_id, tenant_id, event_code, actual_at, source) values (t.id('A-FIN'), t.id('NILE'), 'DEPARTURE', now(), 'PERSON'), (t.id('A-FOU'), t.id('NILE'), 'DEPARTURE', now(), 'PERSON');
update ops.milestone set actual_at = now() - interval '1 hour' where shipment_id in (t.id('A-FIN'), t.id('A-FOU')) and event_code = 'DEPARTURE';
select t.ok('reminders', 'an import that departed asks for its declaration, once', t.auth_told('An import has departed: prepare its declaration', 'A-FIN') = 1);
select t.ok('reminders', 'an export that departed asks for the evidence of its exit, once', t.auth_told('An export has departed: ask for the evidence of its exit', 'A-FOU') = 1);
set role authenticated;
select t.as_person('w_specialist');
select t.ok('export chances', 'the goods of an export with their recipe', public.fn_export_chances(t.id('W-FOU')) -> 'goods' @> '[{"item": "T-FG", "recipe": true, "quantity": 50}]', public.fn_export_chances(t.id('W-FOU'))::text);
select t.ok('export chances', 'an import has none', public.fn_export_chances(t.id('WF')) is null);
select t.as_person('other_manager');
select t.ok('export chances', 'nor has another organization', public.fn_export_chances(t.id('W-FOU')) is null);
reset role;
