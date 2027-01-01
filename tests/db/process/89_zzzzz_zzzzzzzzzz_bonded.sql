-- Bonded warehouses and transit (docs/adr/0102): licence, where the goods are, transfers, counts with the decision of customs, and late transits. Uses the helpers of 89_customs_file.sql and 89_goods_under_control.sql.
set client_min_messages = warning;
reset role;
insert into md.unl (row_key, tenant_id, unl_code, unl_name, cnt_code, active) select x, t.id('BYK'), x, x, 'EG', true from unnest(array['EGALY', 'EGSUZ']) x where not exists (select 1 from md.unl u where u.unl_code = x);
-- the two switches, and what they do to new work
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.ship('BW-' || i), t.ship('TN-' || i) from generate_series(1, 4) i; end $$;
reset role;
select t.cf_open('BW-' || i), t.cf_open('TN-' || i) from generate_series(1, 4) i;
create function t.bw_rpc(fn text, p jsonb) returns text language sql stable as $$ select format('select public.%I(%L)', fn, p) $$;
create function t.bw_id(w text) returns uuid language sql stable security definer as $$ select x.id from cst.warehouse x where x.name = w and x.tenant_id = t.id('NILE') order by x.created_at desc limit 1 $$;
create function t.bw_new(w text, more jsonb default '{}') returns text language sql stable as $$ select t.bw_rpc('fn_bwh_save', jsonb_build_object('name', w, 'kind', 'PUBLIC', 'licence_no', 'BL-' || w, 'customs_office', 'EGALY', 'licence_until', current_date + 200) || more) $$;
create function t.bw_put(ship text, w text, more jsonb default '{}') returns text language sql stable as $$ select t.bw_rpc('fn_bwh_place', jsonb_build_object('lot', t.gc_lot(ship), 'warehouse_id', t.bw_id(w), 'spot', 'A-1', 'since', current_date - 20) || more) $$;
create function t.bw_goods(ship text) returns jsonb language sql stable as $$ select g from jsonb_array_elements(public.fn_bwh_home() -> 'goods') g where (g ->> 'id')::bigint = t.gc_lot(ship) $$;
create function t.bw_count() returns uuid language sql stable security definer as $$ select c.id from cst.warehouse_count c where c.tenant_id = t.id('NILE') order by c.created_at desc limit 1 $$;
create function t.bw_line(ship text) returns bigint language sql stable security definer as $$ select max(n.id) from cst.warehouse_count_line n where n.count_id = t.bw_count() and n.lot_id is not distinct from t.gc_lot(ship) $$;
create function t.bw_do(a text, p jsonb default '{}') returns text language sql stable as $$ select t.bw_rpc('fn_bwh_count', jsonb_build_object('action', a, 'id', t.bw_count()) || p) $$;
create function t.bw_found(one numeric, two numeric) returns jsonb language sql stable as $$ select jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('id', t.bw_line('BW-1'), 'found', one, 'reason', 'Broken cartons'), jsonb_build_object('id', t.bw_line('BW-2'), 'found', two, 'reason', 'Counted twice'))) $$;
create function t.bw_decide(ship text, d text, more jsonb default '{"reference": "CUS-9"}') returns text language sql stable as $$ select t.bw_rpc('fn_bwh_count', jsonb_build_object('action', 'DECIDE', 'line', t.bw_line(ship), 'decision', d) || more) $$;
create function t.bw_undecide(ship text, why text default 'Wrong paper') returns text language sql stable as $$ select t.bw_rpc('fn_bwh_count', jsonb_build_object('action', 'TAKE_BACK', 'line', t.bw_line(ship), 'reason', why)) $$;
create function t.bw_paper(what text, x uuid) returns void language sql security definer as $$ insert into cst.paper (tenant_id, about, about_id, kind, file_name, storage_path) values (t.id('NILE'), what, x, 'INSPECTION', 'count.pdf', t.id('NILE') || '/papers/' || x || '/count-' || gen_random_uuid() || '.pdf') $$;
create function t.tn_plan(ship text, more jsonb default '{}') returns text language sql stable as $$ select t.bw_rpc('fn_trn_save', jsonb_build_object('file', t.cf(ship), 'origin_office', 'EGALY', 'destination_office', 'EGSUZ', 'road', 'Desert road', 'departs_on', current_date - 6, 'expected_on', current_date - 2) || more) $$;
create function t.tn_step(ship text, more jsonb default '{}') returns text language sql stable as $$ select t.bw_rpc('fn_trn_step', jsonb_build_object('file', t.cf(ship), 'kind', 'ASKED_CARRIER', 'note', 'The truck waits at the scale', 'reference', 'CALL-1') || more) $$;
create function t.tn_undo(why text default 'Wrong truck') returns text language sql stable security definer as $$ select t.bw_rpc('fn_trn_step', jsonb_build_object('undo', (select max(s.id) from cst.transit_step s), 'reason', why)) $$;
create function t.tn(ship text) returns jsonb language sql stable as $$ select x from jsonb_array_elements(public.fn_trn_home() -> 'transits') x where x ->> 'file_id' = t.cf(ship)::text $$;
create function t.bw_open(step text) returns bigint language sql stable as $$ select count(*) from jsonb_array_elements(public.fn_open_steps() -> 'open') s where s ->> 'step' = step $$;
create function t.bw_due(k text) returns bigint language sql stable security definer as $$ select count(*) from cst.fn_last_days(t.id('NILE')) d where d.kind = k $$;
grant execute on all functions in schema t to public;
update public.organization_module_settings set enabled = false where organization_id = t.id('NILE') and module_code::text in ('BWH', 'TRN');
set role authenticated;
select t.as_person('manager');

select t.refused('bonded', 'no page while the module is off', 'select public.fn_bwh_save(''{}'')', 'switched off');
select t.ok('bonded', 'the page says that it is off', not (public.fn_bwh_home() ->> 'on')::boolean and not (public.fn_trn_home() ->> 'on')::boolean);
do $$ begin perform t.do(t.cf_moves('BW-1', 'OVERSEAS', 'BONDED', 'STORE', '{"earlier": false}')); perform t.do(t.cf_moves('TN-1', 'CUSTOMS_OFFICE', 'FREE_ZONE', 'TRANSFER', '{"earlier": false}')); end $$;
select t.refused('bonded', 'nor the route of a warehouse', t.cf_route('BW-1', 'IM08', 'IP02'), 'does not cover the movement');
select t.refused('bonded', 'nor the route of a transit', t.cf_route('TN-1', 'TR03', 'IP02'), 'does not cover the movement');
select t.refused('bonded', 'nor a declaration with this regime', $$ select public.fn_cst_declaration_save('{"decl_type": "ICD", "regime": "BONDED", "declaration_no": "BW-D", "lines": []}') $$, 'module of this customs regime is switched off');
do $$ begin perform public.fn_module_save('BWH', true); perform public.fn_module_save('TRN', true); end $$;
select t.ok('bonded', 'both are switched on like any other module', (public.fn_bwh_home() ->> 'on')::boolean and (public.fn_trn_home() ->> 'on')::boolean and public.fn_bwh_home() -> 'goods' is not null);

-- ---------- the warehouse ----------
select t.refused('wrong input', 'a warehouse without its licence', t.bw_new('Port store', '{"licence_no": ""}'), 'number of the licence');
select t.refused('bonded', 'a warehouse without a kind', t.bw_new('Port store', '{"kind": ""}'), 'public or private');
select t.refused('bonded', 'nor with an office that is not in the list', t.bw_new('Port store', '{"customs_office": "ZZZZZ"}'), 'from the list');
select t.as_person('w_auditor');
select t.refused('no right', 'an auditor adds a bonded warehouse', t.bw_new('Port store'), 'see this, not change it');
select t.ok('bonded', 'but the auditor sees the page', (public.fn_bwh_home() ->> 'may')::boolean is false);
reset role;
select t.breaks('save a bonded warehouse', 'manager', t.bw_new('Port store'), 'cst.warehouse', '{cst.warehouse}');
set role authenticated;
select t.as_person('manager');
select t.ok('works', 'a bonded warehouse stands in the list with its licence', (select w ->> 'licence_no' = 'BL-Port store' and w ->> 'kind' = 'PUBLIC' from jsonb_array_elements(public.fn_bwh_home() -> 'warehouses') w where w ->> 'name' = 'Port store'));
select t.refused('again', 'a warehouse is in the list once', t.bw_new('port STORE'), 'in the list already');
do $$ begin perform t.do(t.bw_new('Factory store', jsonb_build_object('kind', 'PRIVATE', 'licence_until', current_date + 40))); perform t.do(t.bw_new('Old store', jsonb_build_object('licence_until', current_date - 30))); end $$;
select t.ok('bonded', 'the last day of a licence is among the last days', t.bw_due('WAREHOUSE') = 3);

-- ---------- where the goods are ----------
select t.gc_file('BW-1', 'OVERSEAS', 'BONDED', 'STORE', 'IM08', 'IP02'), t.gc_file('BW-2', 'OVERSEAS', 'BONDED', 'STORE', 'IM08', 'IP02');
do $$ begin perform t.do(t.gc_goods('BW-1', '{}')); perform t.do(t.gc_goods('BW-2', '{"quantity": 40, "description": "Machine parts"}')); end $$;
select t.refused('bonded', 'goods have no place before customs let them in', t.bw_put('BW-1', 'Port store'), 'has not released');
select t.gc_customs('BW-1'), t.gc_customs('BW-2');
do $$ begin perform t.do(t.cf_fact(x, 'RELEASED', 'R-' || x, jsonb_build_object('happened_on', current_date - 25))) from unnest('{BW-1,BW-2}'::text[]) x; end $$;
select t.ok('bonded', 'OPEN STEPS asks in which warehouse they are', t.bw_open('PLACE_GOODS') = 2);
select t.refused('wrong input', 'goods placed without a warehouse', t.bw_put('BW-1', 'Nowhere'), 'Choose the warehouse');
select t.refused('bonded', 'nor in one whose licence ended', t.bw_put('BW-1', 'Old store'), 'licence of this warehouse ended');
select t.as_person('w_auditor');
select t.refused('no right', 'an auditor places bonded goods', t.bw_put('BW-1', 'Port store'), 'see this, not change it');
reset role;
select t.breaks('place goods in a bonded warehouse', 'manager', t.bw_put('BW-1', 'Port store'), 'cst.warehouse_stay', '{cst.warehouse_stay}');
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(t.bw_put('BW-2', 'Port store')); end $$;
select t.ok('works', 'the goods are in the warehouse', t.bw_goods('BW-1') ->> 'warehouse_id' = t.bw_id('Port store')::text and t.bw_goods('BW-1') ->> 'spot' = 'A-1' and t.bw_open('PLACE_GOODS') = 0, t.bw_goods('BW-1')::text);
select t.refused('again', 'goods are not placed twice at the same spot', t.bw_put('BW-1', 'Port store'), 'there already');
select t.refused('bonded', 'another warehouse needs the paper of customs', t.bw_put('BW-1', 'Factory store', jsonb_build_object('since', current_date - 10)), 'paper of customs for the transfer');
select t.refused('bonded', 'and no day before the last one', t.bw_put('BW-1', 'Port store', jsonb_build_object('spot', 'B-2', 'since', current_date - 21)), 'since');
do $$ begin perform t.do(t.bw_put('BW-1', 'Port store', jsonb_build_object('spot', 'B-2', 'since', current_date - 15))); end $$;
select t.ok('bonded', 'the way inside the warehouse stays readable', jsonb_array_length(t.bw_goods('BW-1') -> 'stays') = 2 and t.bw_goods('BW-1') ->> 'spot' = 'B-2');
select t.refused('bonded', 'a warehouse with goods is not taken out of use', t.bw_new('Port store', jsonb_build_object('id', t.bw_id('Port store'), 'ended_on', current_date, 'ended_why', 'Closed')), 'goods in this warehouse');
-- a part goes on into another warehouse with a customs file of its own
select t.gc_file('BW-3', 'BONDED', 'BONDED', 'TRANSFER', 'TR04', 'IP02');
do $$ begin perform t.do(t.gc_take('BW-3', t.gc_lot('BW-1'), 30)); end $$;
select t.ok('bonded', 'what another file takes is here until customs releases that file', (t.bw_goods('BW-1') ->> 'held')::numeric = 100 and (t.bw_goods('BW-1') ->> 'open')::numeric = 70, t.bw_goods('BW-1')::text);
select t.gc_customs('BW-3');
do $$ begin perform t.do(t.cf_fact('BW-3', 'RELEASED', 'R-3', jsonb_build_object('happened_on', current_date - 8))); perform t.do(t.bw_put('BW-3', 'Factory store', jsonb_build_object('since', current_date - 8))); end $$;
select t.ok('bonded', 'the transfer shows from which warehouse they came', (t.bw_goods('BW-1') ->> 'held')::numeric = 70 and t.bw_goods('BW-3') ->> 'from' = 'Port store' and t.bw_goods('BW-3') ->> 'warehouse_id' = t.bw_id('Factory store')::text, t.bw_goods('BW-3')::text);

-- ---------- a count ----------
do $$ begin perform t.do(t.bw_do('START', jsonb_build_object('warehouse_id', t.bw_id('Port store'), 'counted_on', current_date - 9))); end $$;
select t.ok('bonded', 'a count of an earlier day has the quantity of that day', (select (l ->> 'book')::numeric = 100 from jsonb_array_elements(public.fn_bwh_home() -> 'counts' -> 0 -> 'lines') l where (l ->> 'id')::bigint = t.bw_line('BW-1')), (public.fn_bwh_home() -> 'counts' -> 0)::text);
select t.refused('bonded', 'one open count for each warehouse', t.bw_do('START', jsonb_build_object('warehouse_id', t.bw_id('Port store'))), 'open count already');
do $$ begin perform t.do(t.bw_do('DELETE')); perform t.do(t.bw_do('START', jsonb_build_object('warehouse_id', t.bw_id('Port store'), 'counted_on', current_date - 1))); end $$;
select t.refused('wrong input', 'a count closed with an empty line', t.bw_do('CLOSE'), 'Enter what was found');
do $$ begin perform t.do(t.bw_do('SAVE', t.bw_found(68, 41) || '{"extra": [{"description": "Six pallets without a mark", "uom": "PCS", "found": "6", "reason": "Found behind the gate"}]}')); end $$;
select t.refused('bonded', 'nor without its signed list', t.bw_do('CLOSE'), 'signed list');
select t.bw_paper('WAREHOUSE_COUNT', t.bw_count());
select t.refused('bonded', 'a count with papers is not deleted', t.bw_do('DELETE'), 'Take out its papers');
select t.as_person('w_auditor');
select t.refused('no right', 'an auditor closes a count', t.bw_do('CLOSE'), 'see this, not change it');
reset role;
select t.breaks('close the count of a bonded warehouse', 'manager', t.bw_do('CLOSE'), 'cst.warehouse_count', '{cst.warehouse_count,cst.warehouse_count_line}');
set role authenticated;
select t.as_person('manager');
select t.ok('works', 'a closed count keeps the books beside what was found', (select string_agg(concat_ws(' ', l ->> 'book', l ->> 'found'), ', ' order by (l ->> 'id')::bigint) = '70 68, 40 41, 0 6' from jsonb_array_elements(public.fn_bwh_home() -> 'counts' -> 0 -> 'lines') l), (public.fn_bwh_home() -> 'counts' -> 0)::text);
select t.refused('again', 'a count is closed once', t.bw_do('CLOSE'), 'count is closed');
select t.ok('bonded', 'OPEN STEPS waits for the decision of customs', t.bw_open('COUNT_DECISION') = 1);

-- ---------- what customs decided ----------
select t.refused('wrong input', 'a decision without its paper', t.bw_decide('BW-1', 'DUTY', '{}'), 'paper that proves it');
select t.refused('bonded', 'missing goods cannot be entered', t.bw_decide('BW-1', 'ENTERED'), 'Choose the decision');
select t.as_person('w_specialist');
select t.refused('no right', 'who only prepares records the decision about a difference', t.bw_decide('BW-1', 'DUTY'), 'may approve|approve');
reset role;
select t.breaks('record the decision about a difference', 'manager', t.bw_decide('BW-1', 'DUTY'), 'cst.warehouse_count_line', '{cst.warehouse_count_line,cst.file_move}');
set role authenticated;
select t.as_person('manager');
select t.ok('works', 'the missing goods leave the books of their customs file with the same paper', t.gc_open(t.gc_lot('BW-1')) = 68 and exists (select 1 from jsonb_array_elements(t.bw_goods('BW-1') -> 'moves') m where m ->> 'kind' = 'DUTY_PAID' and m ->> 'reference' = 'CUS-9'), t.bw_goods('BW-1')::text);
select t.refused('again', 'a difference is decided once', t.bw_decide('BW-1', 'DUTY'), 'already');
do $$ begin perform t.do(t.bw_decide('BW-2', 'ENTERED')); end $$;
select t.ok('bonded', 'goods found too much change no customs file', t.gc_open(t.gc_lot('BW-2')) = 40);
select t.refused('wrong input', 'a decision taken back without a reason', t.bw_undecide('BW-1', ''), 'Enter the reason');
select t.as_person('w_specialist');
select t.refused('no right', 'who only prepares takes a decision back', t.bw_undecide('BW-1'), 'may approve|approve');
reset role;
select t.breaks('take back the decision about a difference', 'manager', t.bw_undecide('BW-1'), 'cst.warehouse_count_line', '{cst.warehouse_count_line,cst.file_move}');
set role authenticated;
select t.as_person('manager');
select t.ok('works', 'the goods are in the books again', t.gc_open(t.gc_lot('BW-1')) = 70);
select t.refused('again', 'a decision is taken back once', t.bw_undecide('BW-1'), 'has not decided');

-- ---------- transit ----------
select t.gc_file('TN-' || i, 'CUSTOMS_OFFICE', 'FREE_ZONE', 'TRANSFER', 'TR03', 'IP02') from generate_series(1, 2) i;
do $$ begin perform t.do(t.gc_goods('TN-' || i, '{"quantity": 20}')) from generate_series(1, 2) i; end $$;
select t.ok('transit', 'OPEN STEPS asks for the offices and the days', t.bw_open('PLAN_TRANSIT') >= 2);
select t.refused('wrong input', 'a transit that arrives before it leaves', t.tn_plan('TN-1', jsonb_build_object('expected_on', current_date - 9)), 'before they leave');
select t.refused('transit', 'one office is not two', t.tn_plan('TN-1', '{"destination_office": "EGALY"}'), 'one customs office to another');
select t.refused('transit', 'a file of a warehouse is no transit', t.tn_plan('BW-1'), 'no transit');
select t.as_person('w_auditor');
select t.refused('no right', 'an auditor plans a transit', t.tn_plan('TN-1'), 'see this, not change it');
reset role;
select t.breaks('plan a transit', 'manager', t.tn_plan('TN-1'), 'cst.transit', '{cst.transit}');
set role authenticated;
select t.as_person('manager');
select t.ok('works', 'the plan shows both offices and the road', t.tn('TN-1') ->> 'origin_office' = 'EGALY' and t.tn('TN-1') ->> 'road' = 'Desert road' and t.tn('TN-1') ->> 'state' = 'PREPARED', t.tn('TN-1')::text);
do $$ begin perform t.do(t.tn_plan('TN-1')); end $$;
reset role;
select t.ok('again', 'a transit planned twice is one plan', (select count(*) = 1 from cst.transit x where x.file_id = t.cf('TN-1')));
set role authenticated;
select t.as_person('manager');
select t.gc_customs('TN-1');
do $$ begin perform t.do(t.cf_fact('TN-1', 'RELEASED', 'R-T1', jsonb_build_object('happened_on', current_date - 6))); end $$;
select t.ok('transit', 'goods that did not arrive are late and among the last days', t.tn('TN-1') ->> 'state' = 'ON_THE_WAY' and (t.tn('TN-1') ->> 'late')::int = 2 and t.bw_due('TRANSIT') = 1, t.tn('TN-1')::text);
select t.refused('wrong input', 'a step without a word', t.tn_step('TN-1', '{"note": " "}'), 'Describe what was done');
select t.as_person('w_auditor');
select t.refused('no right', 'an auditor records a step for a transit', t.tn_step('TN-1'), 'see this, not change it');
reset role;
select t.breaks('record a step for a late transit', 'manager', t.tn_step('TN-1'), 'cst.transit_step', '{cst.transit_step}');
set role authenticated;
select t.as_person('manager');
select t.ok('works', 'the step stands with the transit', t.tn('TN-1') #>> '{steps,0,reference}' = 'CALL-1');
do $$ begin perform t.do(t.tn_undo()); end $$;
select t.refused('again', 'a step is taken back once', t.tn_undo(), 'already taken back');
do $$ begin perform t.do(t.gc_end(t.gc_lot('TN-1'), 'ARRIVED', 20)); end $$;
select t.ok('transit', 'the confirmed arrival ends it, and the days it was late stay', t.tn('TN-1') ->> 'state' = 'ARRIVED' and (t.tn('TN-1') ->> 'late')::int = 2 and t.bw_due('TRANSIT') = 0, t.tn('TN-1')::text);

select t.ok('bonded', 'goods of a bonded warehouse are under customs in the yearly report, free goods are not', cst.fn_lot_regime('BONDED') = 'BONDED' and cst.fn_lot_regime('DOMESTIC') = 'HOME_USE');

-- ---------- switching off ----------
select t.ok('bonded', 'a module with goods in it stays on, and says which', public.fn_module_save('BWH', false) #>> '{open,work}' like '%BW-1, BW-2, BW-3%' and public.fn_module_save('TRN', false) #>> '{open,work}' like '%TN-2%');
select t.as_person('other_manager');
select t.ok('bonded', 'another organization sees none of it', not exists (select 1 from cst.warehouse) and not exists (select 1 from cst.warehouse_stay) and not exists (select 1 from cst.warehouse_count) and not exists (select 1 from cst.transit) and not exists (select 1 from cst.transit_step));
select t.as_person('manager');

-- ---------- a temporary release: for what and where ----------
reset role;
select t.owed('BW-TMP', 1, 1000, 140, '{"regime": "TEMP_IMPORT"}');
create function t.bw_machine(more jsonb) returns text language sql stable security definer as $$ select format('select public.fn_tad_machine_save(%L)', jsonb_build_object('line_id', t.dline('BW-TMP'), 'name', 'Fair stand', 'kind', 'GENERAL', 'id', (select m.id from cst.machine_stay m where m.name = 'Fair stand')) || more) $$;
grant execute on function t.bw_machine(jsonb) to public;
set role authenticated;
select t.as_person('manager');
select t.refused('bonded', 'a purpose that is not in the list', t.bw_machine('{"purpose": "HOLIDAY"}'), 'purpose from the list');
do $$ begin perform t.do(t.bw_machine('{"purpose": "EXHIBITION", "allowed_place": "Cairo fair ground"}')); perform t.do(t.bw_machine('{"note": "Hall 3"}')); end $$;
select t.ok('bonded', 'the purpose and the approved place stay with the machine', (select m ->> 'purpose' = 'EXHIBITION' and m ->> 'allowed_place' = 'Cairo fair ground' from jsonb_array_elements(public.fn_tad_machines() -> 'machines') m where m ->> 'name' = 'Fair stand'));
reset role;
