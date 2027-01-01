-- What the tabs of a shipment keep themselves (docs/adr/0095): packing list, valuation, answers of authorities, inspections, accepted values, disputes.
set client_min_messages = warning;
reset role;
create function t.rec_id(n text) returns uuid language sql immutable as $$ select md5('record ' || n)::uuid $$;
create function t.rec_sql(ship text, k text, n text, more jsonb default '{}') returns text language sql stable as $$ select format('select public.fn_shipment_record_save(%L)', jsonb_build_object('shipment', t.id(ship), 'kind', k, 'action', 'SAVE', 'id', t.rec_id(n)) || more) $$;
create function t.rec_out(ship text, k text, n text, why text) returns text language sql stable as $$ select format('select public.fn_shipment_record_save(%L)', jsonb_build_object('shipment', t.id(ship), 'kind', k, 'action', 'REMOVE', 'id', t.rec_id(n), 'note', why)) $$;
create function t.rec_goods(ship text, n integer default 1) returns uuid language sql stable security definer as $$ select id from ops.shipment_line where shipment_id = t.id(ship) order by quantity desc, id offset n - 1 limit 1 $$;
create function t.rec_decl(ship text) returns uuid language sql stable security definer as $$ select id from cst.declaration where shipment_id = t.id(ship) and status <> 'CANCELLED' order by created_at, id limit 1 $$;
create function t.rec_line(ship text) returns uuid language sql stable security definer as $$ select id from cst.declaration_line where declaration_id = t.rec_decl(ship) order by line_no limit 1 $$;
create function t.tab_states(ship text) returns jsonb language sql stable as $$ select public.fn_shipment_tabs(t.id(ship)) -> 'states' $$;
create function t.pack_sql(ship text, n text, qty numeric, more jsonb default '{}') returns text language sql stable as $$ select t.rec_sql(ship, 'PACKING', n, jsonb_build_object('line', t.rec_goods(ship), 'package_no', '1-20', 'packages', 20, 'package_kind', 'DRUM', 'quantity', qty) || more) $$;
grant execute on all functions in schema t to public;

-- the packing list
set role authenticated;
select t.as_person('manager');
select t.ok('shipment records', 'a packing list that is empty is an open tab', t.tab_states('WF') ->> 'PACKING' = 'OPEN' and t.tab_states('WF') ->> 'ORDERS' = 'DONE', t.tab_states('WF')::text);
select t.refused('wrong input', 'a packing list that holds more than the shipment', t.pack_sql('WF', 'P1', 401), 'more than the shipment');
select t.refused('wrong input', 'packages without a number', t.pack_sql('WF', 'P1', 10, '{"package_no": " "}'), 'numbers of the packages');
select t.refused('wrong input', 'no package at all', t.pack_sql('WF', 'P1', 10, '{"packages": 0}'), 'number of packages');
select t.refused('wrong input', 'goods of another shipment', t.pack_sql('WF', 'P1', 10, jsonb_build_object('line', t.rec_goods('WF-2'))), 'goods of this shipment');
select t.refused('wrong input', 'a gross weight below the net weight', t.pack_sql('WF', 'P1', 10, '{"net_kg": 5, "gross_kg": 4}'), 'less than the net weight');
select t.refused('wrong input', 'a list that does not exist', t.rec_sql('WF', 'OTHER', 'P1'), 'Unknown step');
select t.refused('wrong input', 'a step that does not exist', t.pack_sql('WF', 'P1', 10, '{"action": "X"}'), 'Unknown step');
select t.as_person('w_auditor');
select t.refused('no right', 'an auditor writes a line of the packing list', t.pack_sql('WF', 'P1', 10), '');
select t.refused('no right', 'an auditor removes a line of the packing list', t.rec_out('WF', 'PACKING', 'P1', 'x'), '');
select t.as_person('outsider');
select t.refused('no right', 'another organization writes a line of the packing list', t.pack_sql('WF', 'P1', 10), '');
reset role;
select t.breaks('write a line of a shipment list', 'manager', t.pack_sql('WF', 'P1', 300, '{"net_kg": 290, "gross_kg": 300, "container_no": "tstu1000003"}'), 'ops.packing_row', '{ops.packing_row}');
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(t.pack_sql('WF', 'P1', 300, '{"net_kg": 290, "gross_kg": 300, "container_no": "tstu1000003"}')); end $$;
select t.ok('again', 'a line of a shipment list sent twice is there once', jsonb_array_length(public.fn_shipment_tab(t.id('WF'), 'PACKING') -> 'packs') = 1);
select t.ok('works', 'the packing list says what is in which container, and what is left', public.fn_shipment_tab(t.id('WF'), 'PACKING') #> '{packs,0}' @> '{"container_no": "TSTU1000003", "packages": 20, "quantity": 300}' and public.fn_shipment_tab(t.id('WF'), 'PACKING') -> 'goods' @> '[{"item": "T-RAW", "packed": 300}]', public.fn_shipment_tab(t.id('WF'), 'PACKING')::text);
select t.refused('shipment records', 'two lines together hold more than the shipment', t.pack_sql('WF', 'P2', 101), '100');
do $$ begin perform t.do(t.pack_sql('WF', 'P2', 100)); perform t.do(t.pack_sql('WF', 'P3', 300, jsonb_build_object('line', t.rec_goods('WF', 2)))); end $$;
select t.ok('shipment records', 'when everything is packed the tab is done', t.tab_states('WF') ->> 'PACKING' = 'DONE', t.tab_states('WF')::text);
reset role;
select t.ok('shipment records', 'what Customs checks on the packing list follows its packages', c.print <> md5((select string_agg(concat_ws('~', x.id, trim_scale(x.quantity), x.uom, trim_scale(x.gross_kg), trim_scale(x.volume_m3)), '|' order by x.created_at, x.id) from ops.shipment_line x where x.shipment_id = t.id('WF')))) from cst.fn_checkable(t.id('WF')) c where c.kind = 'PACKING';
select t.ok('shipment records', 'a shipment without a packing list keeps the check it had', c.print = md5((select string_agg(concat_ws('~', x.id, trim_scale(x.quantity), x.uom, trim_scale(x.gross_kg), trim_scale(x.volume_m3)), '|' order by x.created_at, x.id) from ops.shipment_line x where x.shipment_id = t.id('WF-2')))) from cst.fn_checkable(t.id('WF-2')) c where c.kind = 'PACKING';
set role authenticated;
select t.as_person('manager');
select t.refused('wrong input', 'a line of a shipment list removed without a reason', t.rec_out('WF', 'PACKING', 'P2', ''), 'Enter the reason');
select t.refused('wrong input', 'a line that is not there removed', t.rec_out('WF', 'PACKING', 'P9', 'x'), 'was not found');
reset role;
select t.breaks('remove a line of a shipment list', 'manager', t.rec_out('WF', 'PACKING', 'P2', 'Typed twice'), 'ops.packing_row', '{ops.packing_row}');
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(t.rec_out('WF', 'PACKING', 'P2', 'Another reason')); end $$;
reset role;
select t.ok('again', 'a line removed twice keeps its first reason', (select removed_why = 'Typed twice' from ops.packing_row where id = t.rec_id('P2')));
set role authenticated;
select t.as_person('manager');
select t.ok('works', 'a removed line is gone from the list, and its goods are free again', jsonb_array_length(public.fn_shipment_tab(t.id('WF'), 'PACKING') -> 'packs') = 2 and t.tab_states('WF') ->> 'PACKING' = 'OPEN');
select t.refused('shipment records', 'a removed line stays as it is', t.pack_sql('WF', 'P2', 50), 'was removed');

-- the customs value
select t.refused('shipment records', 'a later method without the reason', t.rec_sql('WF', 'VALUATION', 'V1', jsonb_build_object('declaration', t.rec_decl('WF'), 'method', 4, 'price', 100)), 'methods before');
select t.refused('shipment records', 'a valuation without a price', t.rec_sql('WF', 'VALUATION', 'V1', jsonb_build_object('declaration', t.rec_decl('WF'))), 'price of the goods');
select t.refused('shipment records', 'the declaration of another shipment', t.rec_sql('WF-2', 'VALUATION', 'V1', jsonb_build_object('declaration', t.rec_decl('WF'), 'price', 1)), 'Choose the declaration');
do $$ begin perform t.do(t.rec_sql('WF', 'VALUATION', 'V1', jsonb_build_object('declaration', t.rec_decl('WF'), 'method', 1, 'price', 1000, 'freight', 120, 'insurance', 5.5, 'royalties', 20, 'discounts', 45.5))); end $$;
select t.ok('shipment records', 'the value is built from the price, the additions and the deductions', (public.fn_shipment_tab(t.id('WF'), 'DECLARATIONS') #>> '{values,0,total}')::numeric = 1100, public.fn_shipment_tab(t.id('WF'), 'DECLARATIONS') ->> 'values');
select t.refused('shipment records', 'a declaration has one valuation', t.rec_sql('WF', 'VALUATION', 'V2', jsonb_build_object('declaration', t.rec_decl('WF'), 'price', 1)), 'its valuation already');
select t.ok('shipment records', 'the lines of the declaration stand there too', jsonb_array_length(public.fn_shipment_tab(t.id('WF'), 'DECLARATIONS') -> 'rows') > 0 and public.fn_shipment_tab(t.id('WF'), 'DECLARATIONS') ? 'corrections' and public.fn_shipment_tab(t.id('WF'), 'DECLARATIONS') ? 'declarations');

-- the authorities
select t.ok('shipment records', 'without an authority the tab is not needed', t.tab_states('WF') ->> 'APPROVALS' in ('NONE', 'OPEN') and (t.tab_states('WF') ->> 'APPROVALS' = 'NONE') = (jsonb_array_length(public.fn_shipment_tab(t.id('WF'), 'APPROVALS') -> 'registers') = 0));
select t.refused('shipment records', 'an approval without its number', t.rec_sql('WF', 'APPROVAL', 'A1', '{"authority": "NFSA", "status": "GRANTED"}'), 'number of the approval');
select t.refused('shipment records', 'a refusal without the reason', t.rec_sql('WF', 'APPROVAL', 'A1', '{"authority": "NFSA", "status": "REFUSED"}'), 'Enter the reason');
select t.refused('shipment records', 'an authority that is not in the list', t.rec_sql('WF', 'APPROVAL', 'A1', '{"authority": "XX"}'), 'Choose the authority');
select t.refused('shipment records', 'another authority without its name', t.rec_sql('WF', 'APPROVAL', 'A1', '{"authority": "OTHER"}'), 'name of the authority');
do $$ begin perform t.do(t.rec_sql('WF', 'APPROVAL', 'A1', '{"authority": "NFSA", "asked_on": "2026-12-20"}')); end $$;
select t.ok('shipment records', 'an answer that is awaited keeps the tab open', t.tab_states('WF') ->> 'APPROVALS' = 'OPEN');
select t.refused('shipment records', 'an authority has one line', t.rec_sql('WF', 'APPROVAL', 'A2', '{"authority": "NFSA"}'), 'its line already');
do $$ begin perform t.do(t.rec_sql('WF', 'APPROVAL', 'A1', jsonb_build_object('authority', 'NFSA', 'status', 'GRANTED', 'number', 'F-77', 'asked_on', '2026-12-20', 'valid_until', current_date + 9))); end $$;
select t.ok('shipment records', 'the same line then holds the number and the last day', public.fn_shipment_tab(t.id('WF'), 'APPROVALS') #> '{asked,0}' @> '{"authority": "NFSA", "status": "GRANTED", "number": "F-77", "late": false}');
reset role;
select t.ok('shipment records', 'the last day of an approval is told only until customs released everything', (cst.fn_cleared(t.id('WF'))).done and not exists (select 1 from cst.fn_last_days(t.id('NILE')) d where d.kind = 'APPROVAL' and d.what like 'NFSA · F-77%'));
select t.keep('NOT-DONE', (select s.id from public.shipments s where s.tenant_id = t.id('NILE') and s.reference like '%-FIN-%' and not s.is_request and s.status::text <> 'CANCELLED' and s.flow_status is distinct from 'CANCELLED' and not (cst.fn_cleared(s.id)).done order by s.created_at desc, s.id limit 1));
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(t.rec_sql('NOT-DONE', 'APPROVAL', 'A3', jsonb_build_object('authority', 'GOEIC', 'status', 'GRANTED', 'number', 'F-78', 'valid_until', current_date + 9))); end $$;
reset role;
select t.ok('shipment records', 'its last day is among the days to come', exists (select 1 from cst.fn_last_days(t.id('NILE')) d where d.kind = 'APPROVAL' and d.what like 'GOEIC · F-78%'));
set role authenticated;
select t.as_person('manager');

-- inspections, samples and the accepted value
select t.refused('shipment records', 'an inspection tomorrow', t.rec_sql('WF', 'INSPECTION', 'I1', jsonb_build_object('happened_on', current_date + 3)), 'today or before');
select t.refused('shipment records', 'a sample without a number', t.rec_sql('WF', 'INSPECTION', 'I1', '{"what": "SAMPLE", "happened_on": "2026-12-21"}'), 'how many samples');
select t.refused('shipment records', 'a failure without what was found', t.rec_sql('WF', 'INSPECTION', 'I1', '{"result": "FAILED", "happened_on": "2026-12-21"}'), 'what was found');
do $$ begin perform t.do(t.rec_sql('WF', 'INSPECTION', 'I1', '{"what": "SAMPLE", "happened_on": "2026-12-21", "samples": 3, "laboratory": "Central laboratory"}')); end $$;
select t.ok('shipment records', 'a sample without an answer keeps the assessment open', t.tab_states('WF') ->> 'ASSESSMENT' = 'OPEN' and public.fn_shipment_tab(t.id('WF'), 'ASSESSMENT') #> '{inspections,0}' @> '{"what": "SAMPLE", "authority": "CUSTOMS", "samples": 3, "result": "OPEN"}');
do $$ begin perform t.do(t.rec_sql('WF', 'INSPECTION', 'I1', '{"what": "SAMPLE", "happened_on": "2026-12-21", "samples": 3, "result": "FAILED", "answered_on": "2026-12-24", "reference": "LAB-9", "note": "Too much moisture"}')); end $$;
select t.ok('shipment records', 'a failed sample is among what is stopped', public.fn_shipment_tab(t.id('WF'), 'OBLIGATIONS') -> 'stops' @> '[{"kind": "FAILED", "what": "LAB-9", "note": "Too much moisture"}]', public.fn_shipment_tab(t.id('WF'), 'OBLIGATIONS') ->> 'stops');
select t.refused('shipment records', 'an accepted value without the value', t.rec_sql('WF', 'ACCEPTED', 'L1', jsonb_build_object('line', t.rec_line('WF'))), 'value customs accepted');
select t.refused('shipment records', 'an accepted value of another shipment', t.rec_sql('WF-2', 'ACCEPTED', 'L1', jsonb_build_object('line', t.rec_line('WF'), 'value', 5)), 'line of the declaration');
select t.refused('shipment records', 'an accepted value tomorrow', t.rec_sql('WF', 'ACCEPTED', 'L1', jsonb_build_object('line', t.rec_line('WF'), 'value', 5, 'accepted_on', current_date + 3)), 'today or before');
do $$ begin perform t.do(t.rec_sql('WF', 'ACCEPTED', 'L1', jsonb_build_object('line', t.rec_line('WF'), 'value', 555))); end $$;
select t.ok('shipment records', 'the accepted value stands beside the declared one', exists (select 1 from jsonb_array_elements(public.fn_shipment_tab(t.id('WF'), 'ASSESSMENT') -> 'lines') l where l ->> 'id' = t.rec_line('WF')::text and (l ->> 'accepted')::numeric = 555 and l ->> 'value' is not null));
select t.refused('shipment records', 'a line has one accepted value', t.rec_sql('WF', 'ACCEPTED', 'L2', jsonb_build_object('line', t.rec_line('WF'), 'value', 5)), 'accepted value already');

-- disputes
select t.refused('shipment records', 'a dispute about nothing', t.rec_sql('WF', 'DISPUTE', 'D1'), 'what the dispute is about');
select t.refused('shipment records', 'a dispute that ended without saying how', t.rec_sql('WF', 'DISPUTE', 'D1', '{"subject": "Value", "status": "WON"}'), 'how the dispute ended');
select t.refused('shipment records', 'a currency that is not in the list', t.rec_sql('WF', 'DISPUTE', 'D1', '{"subject": "Value", "amount": 5, "currency": "QQQ"}'), 'not in the list');
select t.refused('shipment records', 'a dispute about a line of another shipment', t.rec_sql('WF-2', 'DISPUTE', 'D1', jsonb_build_object('subject', 'Value', 'line', t.rec_line('WF'))), 'line of the declaration');
do $$ begin perform t.do(t.rec_sql('WF', 'DISPUTE', 'D1', jsonb_build_object('about', 'VALUE', 'subject', 'Customs raised the value', 'line', t.rec_line('WF'), 'amount', 900))); end $$;
select t.ok('shipment records', 'an open dispute keeps the obligations open', t.tab_states('WF') ->> 'OBLIGATIONS' = 'OPEN' and public.fn_shipment_tab(t.id('WF'), 'OBLIGATIONS') #> '{disputes,0}' @> '{"about": "VALUE", "status": "OPEN", "currency": "EGP"}');
do $$ begin perform t.do(t.rec_sql('WF', 'DISPUTE', 'D1', '{"about": "VALUE", "subject": "Customs raised the value", "status": "SETTLED", "outcome": "Half of it is paid"}')); end $$;
select t.ok('shipment records', 'it ends with a day and an outcome', public.fn_shipment_tab(t.id('WF'), 'OBLIGATIONS') #> '{disputes,0}' @> '{"status": "SETTLED", "outcome": "Half of it is paid"}' and public.fn_shipment_tab(t.id('WF'), 'OBLIGATIONS') #>> '{disputes,0,closed_on}' is not null);

-- what is read from other places
select t.ok('shipment records', 'the supplier of each line, from its order', public.fn_shipment_tab(t.id('WF'), 'ORDERS') #>> '{rows,0,supplier}' is not null and jsonb_array_length(public.fn_shipment_tab(t.id('WF'), 'ORDERS') -> 'rows') = 2, public.fn_shipment_tab(t.id('WF'), 'ORDERS')::text);
select t.ok('shipment records', 'the register of the company, or that it is missing', public.fn_shipment_tab(t.id('WF'), 'CST_READINESS') -> 'company' @> '[{"kind": "IMPORTERS"}]', public.fn_shipment_tab(t.id('WF'), 'CST_READINESS') ->> 'company');
select t.ok('shipment records', 'the costs show accepted invoices of service providers', public.fn_shipment_tab(t.id('WF'), 'EXPENSES') ? 'invoiced');

-- who may
select t.as_person('w_stock');
select t.refused('shipment records', 'the warehouse writes no valuation', t.rec_sql('WF', 'DISPUTE', 'D9', '{"subject": "x"}'), '');
select t.as_person('manager');
select t.refused('shipment records', 'a shipping request has no such list', t.rec_sql('CO-REQ', 'DISPUTE', 'D9', '{"subject": "x"}'), 'not found');
reset role;
