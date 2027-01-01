-- Qualified industrial zones (programme V5.0, scenario 3): every share in this file is invented.
set client_min_messages = warning;
insert into public.modules (code, name, direction, scope, family) select 'QIZ', 'Qualified zones', 'INBOUND', 'FOREIGN', 'COMPLIANCE' where not exists (select 1 from public.modules m where m.code::text = 'QIZ');
insert into cst.reg_source (module, jurisdiction, authority, regulation, says, evidence, verified_on, verified_by) values ('QIZ', 'EG', 'Test authority', 'Checked rule', 'x', 'OFFICIAL', current_date, t.id('approver')), ('QIZ', 'EG', 'Test authority', 'Unchecked rule', 'x', 'NONE', null, null);
create function t.qsource(name text) returns uuid language sql stable security definer as $$ select id from cst.reg_source where regulation = name $$;
create function t.qiz(fn text, p jsonb) returns text language sql stable as $$ select format('select public.fn_qiz_%s_save(%L)', fn, p) $$;
create function t.qrule(code text, counts text[], pct numeric, starts int, ends int default null, source text default 'Checked rule', more jsonb default '{}') returns text language sql stable as $$
  select t.qiz('rule', jsonb_build_object('rule_code', code, 'counts', counts, 'min_pct', pct, 'effective_from', current_date + starts, 'effective_to', current_date + ends, 'source_id', t.qsource(source)) || more) $$;
create function t.factory(name text, more jsonb default '{}') returns text language sql stable as $$ select t.qiz('facility', jsonb_build_object('name', name, 'qualification_no', 'Q-1', 'valid_from', current_date - 1000, 'valid_to', current_date + 100) || more) $$;
create function t.factory_id(n text) returns uuid language sql stable security definer as $$ select id from cst.qiz_facility where name = n $$;
create function t.qperiod(factory text, starts int, ends int, more jsonb default '{}') returns text language sql stable as $$ select t.qiz('period', jsonb_build_object('facility_id', t.factory_id(factory), 'first_day', current_date + starts, 'last_day', current_date + ends, 'currency', 'USD') || more) $$;
create function t.qpid(starts int, factory text default 'Mill') returns uuid language sql stable security definer as $$ select id from cst.qiz_period where first_day = current_date + starts and facility_id = t.factory_id(factory) $$;
create function t.qentry(starts int, kind text, doc text, amount numeric, more jsonb default '{}') returns text language sql stable as $$
  select t.qiz('entry', jsonb_build_object('period_id', t.qpid(starts), 'kind', kind, 'content', case kind when 'INPUT' then 'ISRAEL' end, 'day', current_date + starts + 5, 'partner', case kind when 'INPUT' then 'Supplier' else 'Buyer' end, 'document_ref', doc, 'amount', amount, 'currency', 'USD', 'evidence_ref', 'EV-' || doc) || more) $$;
create function t.qeid(doc text) returns uuid language sql stable security definer as $$ select id from cst.qiz_entry where document_ref = doc $$;
create function t.qresult(starts int) returns jsonb language sql as $$ select p -> 'result' from jsonb_array_elements(public.fn_qiz_home() -> 'periods') p where (p ->> 'id')::uuid = t.qpid(starts) $$;
create function t.qstate(starts int, code text) returns text language sql as $$ select r ->> 'state' from jsonb_array_elements(t.qresult(starts) -> 'rules') r where r ->> 'rule_code' = code $$;
create function t.qiz_tables() returns text[] language sql immutable as $$ select '{cst.qiz_facility,cst.qiz_rule,cst.qiz_period,cst.qiz_entry}'::text[] $$;

-- the rules: two invented ones, and one that changes between the periods
set role authenticated;
select t.as_person('manager');
select t.refused('no right', 'a manager changes a rule of the zones', t.qrule('T_ISRAEL', '{ISRAEL}', 10, -900), 'Only a portal admin');
select t.as_person('platform');
do $$ declare r jsonb; begin
  for r in select x from jsonb_array_elements(public.fn_qiz_home() -> 'rules') x loop perform t.do(t.qiz('rule', r || jsonb_build_object('effective_to', current_date - 1000))); end loop;
  perform t.do(t.qrule('T_LOCAL', '{EGYPT,PROCESSING}', 12, -900)); perform t.do(t.qrule('T_ISRAEL', '{ISRAEL}', 10, -900, -101)); end $$;
select t.refused('wrong input', 'a rule without its legal source', t.qrule('T_X', '{ISRAEL}', 10, -900, null, 'nothing'), 'legal source');
select t.refused('qiz', 'a share of more than 100', t.qrule('T_X', '{ISRAEL}', 101, -900), 'between 0 and 100');
select t.refused('qiz', 'a rule that counts nothing', t.qrule('T_X', '{}', 10, -900), 'which content');
select t.refused('again', 'two rules with one code on the same days', t.qrule('T_ISRAEL', '{ISRAEL}', 8, -150), 'holds on some of these days');
reset role;
select t.breaks('save a rule of the zones', 'platform', t.qrule('T_ISRAEL', '{ISRAEL}', 8, -100), 'cst.qiz_rule', t.qiz_tables());
set role authenticated;
select t.ok('works', 'a rule of the zones follows another one', (select count(*) = 2 from cst.qiz_rule where rule_code = 'T_ISRAEL'));

-- a factory, a period, and its exports and purchases
select t.as_person('manager');
select t.refused('qiz', 'a module that is switched off', t.factory('Mill'), 'switched off');
do $$ begin perform public.fn_module_save('QIZ', true); end $$;
select t.refused('wrong input', 'a factory without a name', t.factory(' '), 'name of the factory');
reset role;
select t.breaks('save a factory', 'manager', t.factory('Mill'), 'cst.qiz_facility', t.qiz_tables());
set role authenticated;
select t.refused('again', 'the same factory twice', t.factory('mill'), 'already have a factory');
select t.refused('wrong input', 'a period that ends before it starts', t.qperiod('Mill', -200, -210), 'before the first day');
reset role;
select t.breaks('open a period of a factory', 'manager', t.qperiod('Mill', -200, -111), 'cst.qiz_period', t.qiz_tables());
set role authenticated;
select t.refused('again', 'two periods of one factory on the same days', t.qperiod('Mill', -120, -50), 'already has a period');
select t.ok('qiz', 'a period without exports is not judged', t.qresult(-200) ->> 'state' = 'NOT_ASSESSED', t.qresult(-200)::text);
select t.refused('wrong input', 'an entry on a day outside the period', t.qentry(-200, 'EXPORT', 'X-1', 1000, jsonb_build_object('day', current_date)), 'within the period');
select t.refused('qiz', 'a purchase that does not say what it is', t.qentry(-200, 'INPUT', 'I-1', 1, '{"content": ""}'), 'which content');
select t.refused('qiz', 'another currency without its rate', t.qentry(-200, 'INPUT', 'I-1', 1, '{"currency": "EGP"}'), 'exchange rate');
reset role;
select t.breaks('enter an export of a period', 'manager', t.qentry(-200, 'EXPORT', 'X-1', 1000), 'cst.qiz_entry', t.qiz_tables());
set role authenticated;
select t.refused('again', 'the same invoice twice', t.qentry(-200, 'EXPORT', 'x-1 ', 5), 'already counted: Mill');
do $$ begin perform t.do(t.qentry(-200, 'INPUT', 'L-1', 5000, '{"content": "EGYPT", "currency": "EGP", "fx_rate": 0.02}')); perform t.do(t.qentry(-200, 'INPUT', 'L-2', 50, '{"content": "PROCESSING"}')); perform t.do(t.qentry(-200, 'INPUT', 'I-1', 100)); end $$;

-- scenario 3: at, below and above the limit
select t.ok('V5.0', '3: exactly at the limit the rule is met', t.qstate(-200, 'T_ISRAEL') = 'MET' and t.qresult(-200) ->> 'state' = 'MET', t.qresult(-200)::text);
select t.ok('V5.0', '3: every rule is worked out by itself, in the currency of the period', (select (r ->> 'counted')::numeric = 150 and (r ->> 'share')::numeric = 15 and (r ->> 'difference')::numeric = 30 from jsonb_array_elements(t.qresult(-200) -> 'rules') r where r ->> 'rule_code' = 'T_LOCAL'), t.qresult(-200) ->> 'rules');
do $$ begin perform t.do(t.qentry(-200, 'INPUT', 'I-1', 99.99, jsonb_build_object('id', t.qeid('I-1')))); end $$;
select t.ok('V5.0', '3: one cent below the limit it is not met, and what is missing is named', t.qstate(-200, 'T_ISRAEL') = 'NOT_MET' and t.qresult(-200) ->> 'state' = 'NOT_MET'
  and (select (r ->> 'difference')::numeric = -0.01 from jsonb_array_elements(t.qresult(-200) -> 'rules') r where r ->> 'rule_code' = 'T_ISRAEL'), t.qresult(-200)::text);
select t.ok('V5.0', '3: too much of one content does not help another rule', t.qstate(-200, 'T_LOCAL') = 'MET');
do $$ begin perform t.do(t.qentry(-200, 'INPUT', 'I-1', 150, jsonb_build_object('id', t.qeid('I-1')))); end $$;
select t.ok('V5.0', '3: above the limit it is met', t.qstate(-200, 'T_ISRAEL') = 'MET');
do $$ begin perform t.do(t.qentry(-200, 'INPUT', 'I-1', 150, jsonb_build_object('id', t.qeid('I-1'), 'evidence_ref', ''))); end $$;
select t.ok('V5.0', '3: without evidence a purchase does not count: evidence is missing', t.qstate(-200, 'T_ISRAEL') = 'EVIDENCE_MISSING' and t.qresult(-200) ->> 'inputs_unproven' = '1', t.qresult(-200)::text);
do $$ begin perform t.do(t.qentry(-200, 'INPUT', 'I-1', 150, jsonb_build_object('id', t.qeid('I-1'), 'evidence_until', current_date - 196))); end $$;
select t.ok('V5.0', '3: evidence that ended before the day of the purchase does not count', t.qstate(-200, 'T_ISRAEL') = 'EVIDENCE_MISSING'
  and (select e ->> 'state' = 'EXPIRED' from jsonb_array_elements(public.fn_qiz_entries(t.qpid(-200))) e where e ->> 'document_ref' = 'I-1'));
do $$ begin perform t.do(t.qentry(-200, 'INPUT', 'I-1', 150, jsonb_build_object('id', t.qeid('I-1'), 'evidence_until', current_date - 195))); end $$;
select t.ok('V5.0', '3: on its last day the evidence still counts', t.qstate(-200, 'T_ISRAEL') = 'MET');
do $$ begin perform t.do(t.factory('Mill', jsonb_build_object('id', t.factory_id('Mill'), 'valid_to', current_date - 196))); end $$;
select t.ok('V5.0', '3: an export after the qualification of the factory ended does not qualify', t.qresult(-200) ->> 'state' = 'FACILITY' and t.qresult(-200) ->> 'exports_outside' = '1', t.qresult(-200)::text);
do $$ begin perform t.do(t.factory('Mill', jsonb_build_object('id', t.factory_id('Mill'), 'suspended_on', current_date - 195))); end $$;
select t.ok('V5.0', '3: nor one on the day the factory was suspended', t.qresult(-200) ->> 'state' = 'FACILITY');
do $$ begin perform t.do(t.factory('Mill', jsonb_build_object('id', t.factory_id('Mill')))); end $$;
-- the second period has another rule, and what is bought in it does not help the first one
do $$ begin perform t.do(t.qperiod('Mill', -100, -20)); perform t.do(t.qentry(-100, 'EXPORT', 'X-2', 1000)); perform t.do(t.qentry(-100, 'INPUT', 'I-2', 90)); perform t.do(t.qentry(-100, 'INPUT', 'L-3', 200, '{"content": "EGYPT"}')); end $$;
select t.ok('V5.0', '3: every period has the rule of its own days: 9 % is enough in the second and not in the first', t.qstate(-100, 'T_ISRAEL') = 'MET' and (select (r ->> 'min_pct')::numeric = 8 from jsonb_array_elements(t.qresult(-100) -> 'rules') r where r ->> 'rule_code' = 'T_ISRAEL')
  and (select (r ->> 'min_pct')::numeric = 10 from jsonb_array_elements(t.qresult(-200) -> 'rules') r where r ->> 'rule_code' = 'T_ISRAEL'));
select t.as_person('platform');
do $$ begin perform t.do(t.qrule('T_TOTAL', '{ISRAEL,EGYPT}', 20, -100, null, 'Unchecked rule')); end $$;
select t.as_person('manager');
select t.ok('V5.0', '3: under a rule that nobody has confirmed the result has a condition', t.qstate(-100, 'T_TOTAL') = 'CONDITIONAL' and t.qresult(-100) ->> 'state' = 'CONDITIONAL', t.qresult(-100)::text);

-- the file of an export through a trading company: each missing paper is named, none of them decides about the shares
do $$ begin perform t.do(t.qentry(-100, 'EXPORT', 'X-2', 1000, jsonb_build_object('id', t.qeid('X-2'), 'intermediary', 'Trader', 'transport_ref', 'BL-1'))); end $$;
select t.ok('qiz', 'an export through another company needs the evidence of the sale', (select e -> 'missing' = '["DIRECT", "SALE", "IMPORTER", "MAKER", "PRODUCT", "ADDRESS", "CHAIN", "QUESTIONS"]' from jsonb_array_elements(public.fn_qiz_entries(t.qpid(-100))) e where e ->> 'document_ref' = 'X-2') and t.qresult(-100) ->> 'state' = 'CONDITIONAL', public.fn_qiz_entries(t.qpid(-100))::text);
do $$ begin perform t.export('Q-X1', 10, 500); end $$;
select t.ok('qiz', 'a released export can be chosen', exists (select 1 from jsonb_array_elements(public.fn_qiz_home() -> 'exports') x where x ->> 'declaration_no' = 'Q-X1'));
do $$ begin perform t.do(t.qentry(-100, 'EXPORT', 'X-3', 500, jsonb_build_object('declaration_line_id', t.dline('Q-X1')))); end $$;
select t.refused('qiz', 'the same export declaration in another period', t.qentry(-200, 'EXPORT', 'X-4', 500, jsonb_build_object('declaration_line_id', t.dline('Q-X1'))), 'already counted');
select t.ok('qiz', 'a chosen export is not offered again', not exists (select 1 from jsonb_array_elements(public.fn_qiz_home() -> 'exports') x where x ->> 'declaration_no' = 'Q-X1'));
do $$ begin perform t.do(format('select public.fn_qiz_entry_remove(%L)', t.qeid('X-3'))); end $$;

-- closing
select t.refused('qiz', 'whoever entered the period does not close it', format('select public.fn_qiz_period_close(%L, null)', t.qpid(-200)), 'Another person');
do $$ begin perform t.do(t.qperiod('Mill', -10, 10)); perform t.do(t.qentry(-100, 'INPUT', 'I-2', 10, jsonb_build_object('id', t.qeid('I-2')))); end $$;
select t.as_person('approver');
select t.refused('qiz', 'a period that still runs', format('select public.fn_qiz_period_close(%L, null)', t.qpid(-10)), 'not ended yet');
select t.refused('wrong input', 'close a period that fails without saying what is done', format('select public.fn_qiz_period_close(%L, '' '')', t.qpid(-100)), 'what is done about it');
reset role;
select t.breaks('close a period of a factory', 'approver', format('select public.fn_qiz_period_close(%L, null)', t.qpid(-200)), 'cst.qiz_period', t.qiz_tables());
set role authenticated;
select t.refused('again', 'close a period of a factory twice', format('select public.fn_qiz_period_close(%L, null)', t.qpid(-200)), 'is closed');
select t.refused('qiz', 'an entry of a closed period', t.qentry(-200, 'INPUT', 'I-9', 5), 'is closed');
select t.refused('qiz', 'nor is one taken out of it', format('select public.fn_qiz_entry_remove(%L)', t.qeid('I-1')), 'is closed');
select t.as_person('platform');
select t.refused('qiz', 'a rule that a closed period used is not changed', t.qrule('T_ISRAEL', '{ISRAEL}', 5, -900, -101, 'Checked rule', (select jsonb_build_object('id', id) from cst.qiz_rule where rule_code = 'T_ISRAEL' and min_pct = 10)), 'closed period used this rule');
select t.as_person('manager');
do $$ begin perform t.do(t.factory('Mill', jsonb_build_object('id', t.factory_id('Mill'), 'valid_to', current_date - 900))); end $$;
select t.ok('qiz', 'a closed period keeps the result it was closed with', t.qresult(-200) ->> 'state' = 'MET' and t.qresult(-100) ->> 'state' = 'FACILITY');
do $$ begin perform t.do(t.factory('Mill', jsonb_build_object('id', t.factory_id('Mill')))); end $$;
select t.refused('qiz', 'open a period again without a reason', format('select public.fn_qiz_period_reopen(%L, '''')', t.qpid(-200)), 'Enter the reason');
do $$ begin perform t.do(format('select public.fn_qiz_period_reopen(%L, ''Late invoice'')', t.qpid(-200))); end $$;
select t.ok('qiz', 'opened again it is worked out new, and the reason stays', (select status = 'OPEN' and result is null and note ~ 'Late invoice' from cst.qiz_period where id = t.qpid(-200)));

-- who may what
select t.as_person('purchaser');
select t.refused('no right', 'an internal user saves a factory', t.factory('Shop'), 'Only a manager');
select t.refused('no right', 'an internal user opens a period', t.qperiod('Mill', 20, 30), 'Only a manager');
select t.refused('no right', 'an internal user enters an export', t.qentry(-200, 'EXPORT', 'X-9', 5), 'Only a manager');
select t.refused('no right', 'an internal user closes a period', format('select public.fn_qiz_period_close(%L, null)', t.qpid(-200)), 'Only a manager');
select t.refused('qiz', 'an internal user does not open the page', 'select public.fn_qiz_home()', 'for the Logistics Manager');
select t.as_person('other_manager');
select t.ok('qiz', 'another organization sees nothing of it', public.fn_qiz_home() -> 'periods' = '[]' and public.fn_qiz_home() -> 'facilities' = '[]' and not exists (select 1 from cst.qiz_entry));
select t.refused('qiz', 'nor its entries', format('select public.fn_qiz_entries(%L)', t.qpid(-200)), 'not found');
reset role;
