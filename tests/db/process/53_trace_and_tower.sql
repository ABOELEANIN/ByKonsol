-- The way of a material, the control tower, five questions of a zone export, AfCFTA origin and recognised support (programme V6.0, sections 52 to 56 and 74).
set client_min_messages = warning;
create function t.trace(lot text) returns jsonb language sql stable as $$ select public.fn_trace_lot('C-MAT', lot) $$;
create function t.way_of(lot text) returns text language sql stable as $$ select string_agg(distinct s ->> 'kind', ' ' order by s ->> 'kind') from jsonb_array_elements(t.trace(lot) -> 'steps') s $$;
create function t.tower(k text, cur text default 'EGP') returns numeric language sql stable as $$ select (m ->> 'amount')::numeric from jsonb_array_elements(public.fn_tower_home() -> 'money') m where m ->> 'kind' = k and m ->> 'currency' = cur $$;
create function t.counted(k text) returns int language sql stable as $$ select (m ->> 'n')::int from jsonb_array_elements(public.fn_tower_home() -> 'counts') m where m ->> 'kind' = k $$;
create function t.ask(doc text, topic text, answer text, basis text default 'Invoice 1') returns text language sql stable as $$ select format('select public.fn_qiz_check_save(%L)', jsonb_build_object('entry_id', t.qeid(doc), 'topic', topic, 'answer', answer, 'basis', basis)) $$;
create function t.zone_export(doc text) returns jsonb language sql stable as $$ select e from jsonb_array_elements(public.fn_qiz_home() -> 'periods') p cross join jsonb_array_elements(public.fn_qiz_entries((p ->> 'id')::uuid)) e where e ->> 'document_ref' = doc $$;
set role authenticated;
select t.as_person('manager');

-- 1,000 units leave: 400 of a drawback import, 300 of temporary admission, 300 of home use
do $$ begin
  perform t.import('TR-D', 400, 8000); perform t.do(t.receive_no('TR-D')); perform t.do(t.paid_sql('TR-D', 40000));
  perform t.import('TR-T', 300, 6000, '{"regime": "TEMP_ADMISSION"}'); perform t.do(t.receive_no('TR-T'));
  perform t.import('TR-H', 300, 6000, '{"regime": "HOME_USE"}'); perform t.do(t.receive_no('TR-H')); perform t.do(t.paid_sql('TR-H', 30000));
  perform t.export('TR-X', 1000, 30000);
  perform t.do(format('select public.fn_export_consumption_build(null, ''C-OUT'', 1000, ''{}'', current_date, ''{}'', null, %L, null, true, ''{"C-MAT": ["TR-D/1", "TR-T/1", "TR-H/1"]}'')', t.dline('TR-X')));
end $$;
create function pg_temp.made_of() returns jsonb language sql stable as $$ select jsonb_object_agg(m ->> 'regime', jsonb_build_array(m -> 'qty', m -> 'drawback', m -> 'discharge')) from jsonb_array_elements(public.fn_trace_export(t.used_by('TR-X')) -> 'materials') m $$;
select t.ok('material trace', 'an export goes back to its lots and regimes: only the drawback goods can lead to a drawback, only the temporary ones to a discharge',
  (select sum((v -> 0)::numeric) = 1000 and sum((v -> 1)::numeric) = 400 and sum((v -> 2)::numeric) = 300 from jsonb_each(pg_temp.made_of()) x (k, v)) and pg_temp.made_of() @> '{"HOME_USE": [300, 0, 0]}', pg_temp.made_of()::text);
select t.ok('material trace', 'a lot is followed from its declaration to the export', t.way_of('TR-D/1') ~ 'CLEARED DECLARATION EXPORTED .*RECEIPT', t.way_of('TR-D/1'));
select t.ok('material trace', 'the lot of home use keeps its regime although it was exported', t.trace('TR-H/1') #>> '{lot,regime}' = 'HOME_USE' and (t.trace('TR-H/1') #>> '{lot,left_qty}')::numeric = 0);
select t.ok('material trace', 'production and settlement are on the way of a lot too', t.way_of('LA/1') ~ 'COST_ADJUSTMENT' and t.way_of('LA/1') ~ 'SETTLEMENT' and t.way_of('LA/1') ~ 'BOOKED' and t.way_of('LA/1') ~ 'ISSUE' and t.way_of('LA/1') ~ 'WASTE', t.way_of('LA/1'));
select t.ok('material trace', 'refused goods stand on it with their case', t.way_of('H-1/1') ~ 'REFUSED', t.way_of('H-1/1'));
select t.ok('material trace', 'one material keeps a balance for each regime', (select count(distinct b ->> 'regime') >= 3 from jsonb_array_elements(public.fn_trace_home('C-MAT') -> 'balances') b where b ->> 'item_code' = 'C-MAT'), public.fn_trace_home('C-MAT')::text);
select t.ok('material trace', 'a lot is found by its declaration, and % is only a sign', (select count(*) = 1 from jsonb_array_elements(public.fn_trace_home('tr-d') -> 'lots')) and jsonb_array_length(public.fn_trace_home('%') -> 'lots') = 0 and jsonb_array_length(public.fn_trace_home('TR-X') -> 'exports') = 1);
select t.refused('material trace', 'a lot that is not there', $$select public.fn_trace_lot('C-MAT', 'NONE')$$, 'Lot not found');
select t.refused('material trace', 'an export that is not there', 'select public.fn_trace_export(0)', 'write-off not found');

-- export support that Finance has recognised stands beside what was approved and what was received
do $$ begin
  perform t.export('TR-S', 100, 2000); perform t.do(t.edf('TS-1', 'TR-S', 100000, 10)); end $$;
select t.refused('support', 'a draft is not income', t.step('TS-1', 'RECOGNISE', '{"amount": 100, "reference": "JV-1"}'), 'not possible now');
do $$ begin perform t.do(t.step('TS-1', 'REVIEW')); perform t.as_person('approver'); perform t.do(t.step('TS-1', 'APPROVE', '{"note": "letter"}')); perform t.as_person('manager'); perform t.allow(t.claim_id('TS-1')); perform t.do(t.step('TS-1', 'SUBMIT', '{"reference": "F-9"}')); end $$;
select t.refused('support', 'recognised without its entry in the books', t.step('TS-1', 'RECOGNISE', '{"amount": 100}'), 'document that proves it');
select t.refused('support', 'more recognised than was claimed', t.step('TS-1', 'RECOGNISE', '{"amount": 10001, "reference": "JV-1"}'), 'Only 10000.00 can still be recognised');
do $$ begin perform t.do(t.step('TS-1', 'RECOGNISE', '{"amount": 8000, "reference": "JV-1"}')); end $$;
select t.ok('support', 'recognised changes neither the step of the claim nor what is approved', t.claim('TS-1') @> '{"status": "SUBMITTED"}' and (t.claim('TS-1') ->> 'recognised')::numeric = 8000 and (t.claim('TS-1') ->> 'approved')::numeric = 0, t.claim('TS-1')::text);
select t.refused('support', 'a refusal below what Finance recognised', t.step('TS-1', 'DECIDE', '{"rejected": 3000, "reference": "F-10"}'), 'Reverse that first');
select t.refused('support', 'nor is the claim cancelled', t.step('TS-1', 'CANCEL', '{"note": "x"}'), 'Reverse that first');
do $$ begin perform t.do(t.step('TS-1', 'REVERSE', jsonb_build_object('note', 'too early', 'reverses_id', t.event('TS-1', 'RECOGNISE')))); perform t.do(t.step('TS-1', 'DECIDE', '{"amount": 6000, "rejected": 1000, "reference": "F-10"}')); end $$;
do $$ begin perform t.do(t.step('TS-1', 'RECOGNISE', '{"amount": 6000, "reference": "JV-2"}')); perform t.do(t.step('TS-1', 'RECEIVE', '{"amount": 2500, "reference": "B-9"}')); end $$;
select t.refused('support', 'only export support is recognised here', t.step('DB-1', 'RECOGNISE', '{"amount": 1, "reference": "JV-3"}'), 'Only export support|not possible now');

-- refused goods of home use are a module of their own
do $$ begin perform public.fn_module_save('FNL', false); end $$;
select t.refused('home use', 'a claim for refused goods while its module is off', t.fnl('HB-OFF', 'H-1', 1), 'switched off');
do $$ begin perform public.fn_module_save('FNL', true); end $$;

-- the five questions of an export of a zone
do $$ begin perform t.do(t.qentry(-10, 'EXPORT', 'X-Q', 1000, '{"consignee": "Warehouse", "broker": "Broker"}')); perform t.do(t.qentry(-10, 'INPUT', 'I-Q', 100)); end $$;
select t.ok('qiz', 'consignee and broker stand beside buyer and importer', t.zone_export('X-Q') @> '{"consignee": "Warehouse", "broker": "Broker", "checks": []}', t.zone_export('X-Q')::text);
select t.refused('wrong input', 'answer a question of a zone export without a basis', t.ask('X-Q', 'ORIGIN', 'YES', ' '), 'stands on');
select t.refused('wrong input', 'an unknown question', t.ask('X-Q', 'WEATHER', 'YES'), 'Choose the question');
select t.refused('wrong input', 'an unknown answer', t.ask('X-Q', 'ORIGIN', 'MAYBE'), 'Choose the answer');
select t.refused('wrong input', 'a question about bought material', t.ask('I-Q', 'ORIGIN', 'YES'), 'Only an export');
reset role;
select t.breaks('answer a question of a zone export', 'manager', t.ask('X-Q', 'ORIGIN', 'YES'), 'cst.qiz_check', '{cst.qiz_check}');
set role authenticated;
do $$ begin perform t.do(t.ask('X-Q', 'VALUATION', 'OPEN')); perform t.do(t.ask('X-Q', 'ORIGIN', 'NO', 'Invoice 2')); end $$;
select t.ok('again', 'a second answer to a question of a zone export counts, the first one stays', (select count(*) = 2 and bool_or(c @> '{"topic": "ORIGIN", "answer": "NO", "basis": "Invoice 2"}') from jsonb_array_elements(t.zone_export('X-Q') -> 'checks') c)
  and (select count(*) = 2 from cst.qiz_check where entry_id = t.qeid('X-Q') and topic = 'ORIGIN'), (t.zone_export('X-Q') -> 'checks')::text);
select t.as_person('approver');
do $$ begin perform t.do(format('select public.fn_qiz_period_close(%L, ''checked'')', t.qpid(-200))); end $$;
select t.as_person('manager');
select t.ok('qiz', 'each question of a zone export has its own answer', (select bool_or(c @> '{"topic": "VALUATION", "answer": "OPEN"}') and bool_or(c @> '{"topic": "ORIGIN", "answer": "NO"}') from jsonb_array_elements(t.zone_export('X-Q') -> 'checks') c));
select t.refused('qiz', 'a question of a closed period', t.ask('X-1', 'ORIGIN', 'YES'), 'is closed');

-- AfCFTA: garments from foreign cloth fail, from foreign yarn they pass; chapter 61 only with a condition; no rule means no result
do $$ begin
  execute t.good_sql('AF-CLOTH'); execute t.good_sql('AF-YARN'); execute t.good_sql('AF-WOVEN'); execute t.good_sql('AF-KNIT'); end $$;
reset role;
insert into md.hsc (row_key, hsc_code, tenant_id) select c, c, h.tenant_id from md.hsc h cross join unnest(array['520811', '520511', '620520', '610910']) c where h.row_key = '110100' on conflict do nothing;
update goods_services.goods_services set hs_code = v.hs from (values ('AF-CLOTH', '520811'), ('AF-YARN', '520511'), ('AF-WOVEN', '620520'), ('AF-KNIT', '610910')) v (i, hs) where item_code = v.i and organization_uid = core.tenant_org(t.id('NILE'));
create function t.af(item text, cloth numeric, yarn numeric) returns jsonb language plpgsql as $$ declare r bigint; begin
  perform t.do(format('select public.fn_recipe_save(%L, %L)', t.id('NILE'), jsonb_build_object('item_code', item, 'effective_from', current_date - 400, 'lines', (select jsonb_agg(x) from (select jsonb_build_object('component_code', 'AF-CLOTH', 'qty', cloth) x where cloth > 0 union all select jsonb_build_object('component_code', 'AF-YARN', 'qty', yarn) where yarn > 0) y))));
  select max(recipe_id) into r from goods_services.recipe where item_code = item; perform public.fn_recipe_status(t.id('NILE'), r, 'APPROVE');
  r := (t.do(format('select public.fn_export_consumption_build(null, %L, 10, ''{}'', current_date, ''{}'', null, null, null, true, ''{}'') ->> ''consumption_id''', item)))::bigint;
  return (select jsonb_object_agg(a ->> 'scheme_code', a) from jsonb_array_elements(public.fn_coo_compare(r, 100000) -> 'agreements') a);
end $$;
set role authenticated;
do $$ begin
  perform t.import('AF-1', 100, 100, jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('item_code', 'AF-CLOTH', 'hs_code', '520811', 'quantity', 100, 'uom', 'KG', 'customs_value', 100, 'origin_country', 'DE'), jsonb_build_object('item_code', 'AF-YARN', 'hs_code', '520511', 'quantity', 100, 'uom', 'KG', 'customs_value', 100, 'origin_country', 'DE'))));
  perform t.do(t.receive_no('AF-1'));
end $$;
create temp table af as select t.af('AF-WOVEN', 1, 0) as cloth, t.af('AF-KNIT', 0, 1) as yarn;
select t.ok('origin', 'AfCFTA: a shirt cut from foreign cloth is not originating', cloth #>> '{AFCFTA,state}' = 'NOT_QUALIFIED', (cloth -> 'AFCFTA')::text) from af;
select t.ok('origin', 'AfCFTA: one knitted from foreign yarn is, under a rule that is not final', yarn #>> '{AFCFTA,state}' = 'CONDITIONAL', (yarn -> 'AFCFTA')::text) from af;
select t.ok('origin', 'without a rule there is no result: origin without a preference is not guessed', yarn #>> '{NON-PREFERENTIAL,state}' = 'NOT_ASSESSED' and yarn #>> '{NON-PREFERENTIAL,why}' ~ 'no rule', (yarn -> 'NON-PREFERENTIAL')::text) from af;

-- the control tower: each amount by itself
select t.ok('control tower', 'support: claimed, approved, refused, recognised, received and open are six amounts', t.tower('EDF_RECOGNISED') = 6000 and t.tower('EDF_APPROVED') - t.tower('EDF_RECEIVED') >= t.tower('EDF_OUTSTANDING') and t.tower('EDF_REFUSED') >= 1000, (public.fn_tower_home() -> 'money')::text);
select t.ok('control tower', 'the same figures as the page of the claims', t.tower('EDF_RECEIVED') = (select sum((c ->> 'received')::numeric) from jsonb_array_elements(t.home('claims')) c where c ->> 'module' = 'EDF' and c ->> 'status' <> 'CANCELLED' and c ->> 'currency' = 'EGP')
  and t.tower('DRW_RECEIVED') = (select sum((c ->> 'received')::numeric) from jsonb_array_elements(t.home('claims')) c where c ->> 'module' = 'DRW' and c ->> 'status' <> 'CANCELLED' and c ->> 'currency' = 'EGP'));
select t.ok('control tower', 'the first cost and what was added are apart', t.tower('ADDED_TO_COST') is not null and t.tower('FIRST_COST') >= 1000000 and t.tower('EXPENSE') = 18000, (public.fn_tower_home() -> 'money')::text);
select t.ok('control tower', 'open settlements and approvals are counted', t.counted('OPEN_SETTLEMENTS') >= 1 and t.counted('ICA_ACCEPTED') is not null and t.counted('QIZ_AT_RISK') is not null, (public.fn_tower_home() -> 'counts')::text);
select t.ok('control tower', 'a port is measured by what it does', (select bool_or(p ->> 'role' = 'POF') and bool_or(p ->> 'role' = 'POL' and p ->> 'direction' = 'EXPORT') and bool_or(p ->> 'role' = 'POD' and p ->> 'direction' = 'IMPORT') and bool_and((p ->> 'cleared')::int <= (p ->> 'declarations')::int) from jsonb_array_elements(public.fn_tower_home() -> 'ports') p), (public.fn_tower_home() -> 'ports')::text);
select t.ok('control tower', 'the last days are in their order', (select count(*) > 0 from jsonb_array_elements(public.fn_tower_home() -> 'days')));
do $$ begin perform public.fn_module_save('EDF', false); end $$;
select t.ok('control tower', 'a module that is off has no figures', t.tower('EDF_RECEIVED') is null and not (public.fn_tower_home() #>> '{on,EDF}')::boolean);
do $$ begin perform public.fn_module_save('EDF', true); end $$;

select t.as_person('purchaser');
select t.refused('no right', 'a purchaser sees no material trace', 'select public.fn_trace_home()', 'Logistics Manager');
select t.refused('no right', 'nor the control tower', 'select public.fn_tower_home()', 'Logistics Manager');
select t.refused('no right', 'a purchaser answers a question of a zone export', t.ask('X-Q', 'SALE', 'YES'), 'manager');
select t.as_person('other_manager');
select t.refused('material trace', 'another organization sees no lot of ours', $$select public.fn_trace_lot('C-MAT', 'TR-D/1')$$, 'not found|switched off');
select t.ok('qiz', 'nor an answer', not exists (select 1 from cst.qiz_check));
select t.as_person('manager');
reset role;
