-- Who owns which data (docs/adr/0087): Customs confirms or sends back, a confirmed number stays, and the lock that leaves declarations to the customs team.
set client_min_messages = warning;
reset role;
create function t.checks(ship text) returns jsonb language sql stable as $$ select t.cf_got(ship) -> 'checks' $$;
create function t.check_of(ship text, k text, n int default 0) returns jsonb language sql stable as $$ select c from jsonb_array_elements(t.checks(ship)) with ordinality x (c, o) where c ->> 'kind' = k order by o offset n limit 1 $$;
create function t.checking(ship text, k text, more jsonb default '{"ok": true}', n int default 0) returns text language sql stable as $$ select t.cf_sql('fn_data_check_save', ship, (t.check_of(ship, k, n) - array['title', 'detail', 'why', 'by', 'on', 'state']) || more) $$;
create function t.only_customs(yes boolean) returns text language sql stable as $$ select format('select public.fn_customs_only_save(%L)', yes) $$;
create function t.drafted(ship text, more jsonb default '{}') returns text language sql stable security definer as $$ select t.rpc('fn_cst_declaration_save', jsonb_build_object('decl_type', 'ICD', 'shipment_id', t.id(ship)) || more) $$;
create function t.acid_new(ship text, no text) returns text language sql stable security definer as $$ select format('update cst.acid set acid_no = %L where id = %L', no, (select a.id from cst.acid a where a.shipment_id = t.id(ship) order by a.acid_no limit 1)) $$;
create function t.sent_back(ship text) returns int language sql stable as $$ select jsonb_array_length(public.fn_shipment_sent_back(t.id(ship))) $$;
create function t.recode(ship text) returns void language sql security definer as $$ update goods_services.goods_services g set hs_code = '110100' from jsonb_array_elements(cst.fn_checks_of(t.id(ship))) c where c ->> 'kind' = 'HS' and c ->> 'state' = 'OK' and g.organization_uid::text || ' ' || g.item_code = c ->> 'subject' $$;
insert into public.user_departments (user_id, department_id) select t.id(k), (select d.id from public.departments d where d.organization_id = t.id('NILE') order by d.id limit 1) from unnest(array['w_specialist', 'w_shipping']) k on conflict do nothing;
insert into md.hsc (row_key, tenant_id, hsc_code, hsc_desc, active) select x, t.id('BYK'), x, 'Checked goods ' || x, true from unnest(array['110100', '110290']) x where not exists (select 1 from md.hsc h where h.hsc_code = x);
grant execute on all functions in schema t to public;

set role authenticated;
select t.as_person('w_specialist');
select t.ok('data owners', 'the file lists what Customs checks: goods, numbers and codes', t.check_of('L-1ST', 'PACKING') ->> 'state' = 'OPEN' and t.check_of('L-1ST', 'ACID', 1) ->> 'state' = 'OPEN' and t.check_of('L-1ST', 'HS') is not null, t.checks('L-1ST')::text);
select t.refused('wrong input', 'Customs sends data back without a reason', t.checking('L-1ST', 'PACKING', '{"ok": false}'), 'Enter the reason');
select t.refused('wrong input', 'a check without an answer', t.checking('L-1ST', 'PACKING', '{"ok": null}'), 'Choose yes or no');
select t.refused('data owners', 'a check of something that is not there', t.cf_sql('fn_data_check_save', 'L-1ST', '{"kind": "INVOICE", "subject": "x", "ok": true}'), 'not found on the shipment');
select t.refused('data owners', 'a check of what changed while the page was open', t.checking('L-1ST', 'PACKING', '{"ok": true, "print": "old"}'), 'changed this in the meantime');
select t.refused('data owners', 'nobody writes a confirmation into the table', format('insert into cst.data_check (tenant_id, kind, subject, ok, print) values (%L, ''ACID'', ''x'', true, ''x'')', t.id('NILE')), 'permission denied');
select t.as_person('w_shipping');
select t.refused('no right', 'the shipping coordinator confirms for Customs', t.checking('L-1ST', 'PACKING'), 'lets you see this, not change it');
select t.as_person('other_manager');
select t.refused('no right', 'another organization confirms data', format('select public.fn_data_check_save(%L)', jsonb_build_object('id', t.cf('L-1ST'), 'kind', 'PACKING', 'subject', t.id('L-1ST'), 'ok', true)), 'Customs is switched off');
reset role;
select t.breaks('check data', 'w_specialist', (select t.checking('L-1ST', 'ACID') from t.as_person('w_specialist')), 'cst.data_check', '{cst.data_check}');
set role authenticated;
select t.as_person('w_specialist');
do $$ declare q text := t.checking('L-1ST', 'ACID'); begin perform t.do(q); perform t.do(q); end $$;
select t.ok('again', 'the same number confirmed twice is one confirmation', t.check_of('L-1ST', 'ACID') ->> 'state' = 'OK' and t.check_of('L-1ST', 'ACID') ->> 'by' = 'w_specialist');

-- a confirmed number stays, an open one can be corrected
select t.as_person('w_shipping');
select t.refused('data owners', 'Logistics changes a number that Customs confirmed', t.acid_new('L-1ST', '9990000000000000001'), 'Customs confirmed this number');
select t.as_person('w_specialist');
do $$ begin perform t.do(t.acid_new('L-1ST', '1000000000000000001') || ' returning 1'); end $$;
select t.ok('data owners', 'Customs changes it, and then the old confirmation does not count', t.check_of('L-1ST', 'ACID') ->> 'state' = 'CHANGED', t.checks('L-1ST')::text);

-- sent back: Logistics sees it with the reason, and the declaration waits
do $$ begin perform t.do(t.checking('L-1ST', 'PACKING', '{"ok": false, "why": "Weights are missing"}')); end $$;
select t.as_person('manager');
select t.ok('data owners', 'the shipment shows what came back', t.sent_back('L-1ST') = 1 and public.fn_shipment_sent_back(t.id('L-1ST')) #>> '{0,why}' = 'Weights are missing');
reset role;
select t.ok('data owners', 'and the organization is told', exists (select 1 from public.workflow_notifications n where n.tenant_id = t.id('NILE') and n.message like '%Weights are missing'));
set role authenticated;
select t.as_person('other_manager');
select t.ok('data owners', 'another organization sees nothing of it', t.sent_back('L-1ST') = 0);
select t.as_person('manager');
select t.refused('data owners', 'the declaration goes to customs while data is sent back', t.drafted('L-1ST', '{"acid_no": "1000000000000000001", "status": "LODGED"}'), 'sent data of this shipment back');

-- the tariff code: Logistics proposes, Customs decides
select t.as_person('w_specialist');
select t.refused('wrong input', 'an HS code that does not exist', t.checking('L-1ST', 'HS', '{"ok": true, "hs": "000001"}'), 'not in the list');
do $$ begin perform t.do(t.checking('L-1ST', 'HS', '{"ok": true, "hs": "110290"}')); end $$;
select t.ok('data owners', 'Customs decides the HS code of the goods', t.check_of('L-1ST', 'HS') @> '{"state": "OK", "detail": "110290"}', t.check_of('L-1ST', 'HS')::text);
select t.as_person('w_shipping');
select t.refused('data owners', 'nobody else changes it afterwards', 'select t.recode(''L-1ST'')', 'Customs confirmed this HS code');

-- the lock
select t.as_person('w_specialist');
select t.refused('no right', 'a customs person switches the lock', t.only_customs(true), 'Only a manager');
select t.as_person('w_shipping');
do $$ begin perform t.do(t.drafted('CF-1')); end $$;
select t.ok('data owners', 'without the lock everybody with work writes a declaration, as before', true);
select t.as_person('other_manager');
select t.refused('data owners', 'the lock where Customs is switched off', t.only_customs(true), 'Customs is switched off');
reset role;
create table t.cst_was as select m.* from public.organization_module_settings m join public.users u on u.tenant_id = m.organization_id where u.id = t.id('other_manager');
insert into public.organization_module_settings (organization_id, module_code, enabled) select u.tenant_id, 'CST', true from public.users u where u.id = t.id('other_manager') on conflict (organization_id, module_code) do update set enabled = true;
set role authenticated;
select t.refused('data owners', 'the lock without customs people', t.only_customs(true), 'First give one person a work role');
reset role;
delete from public.organization_module_settings where organization_id = (select u.tenant_id from public.users u where u.id = t.id('other_manager'));
insert into public.organization_module_settings select * from t.cst_was;
reset role;
select t.breaks('leave declarations to customs', 'manager', t.only_customs(true), 'cst.compliance_setting', '{cst.compliance_setting}');
set role authenticated;
select t.as_person('manager');
select t.refused('wrong input', 'the lock neither on nor off', 'select public.fn_customs_only_save(null)', 'Choose yes or no');
select t.ok('data owners', 'the page of the work roles says so', public.fn_work_roles() -> 'customs_only' @> '{"on": true, "ready": true, "module": true}', public.fn_work_roles() ->> 'customs_only');
select t.as_person('w_shipping');
select t.refused('data owners', 'with the lock Logistics saves a declaration', t.drafted('CF-1'), 'Only the customs team can change a declaration');
select t.as_person('w_specialist');
do $$ begin perform t.do(t.drafted('CF-1')); end $$;
select t.refused('data owners', 'Customs changes an invoice', 'insert into ops.commercial_invoice (tenant_id, direction, invoice_no) select tenant_id, ''PURCHASE'', ''LOCK-1'' from public.users where id = auth.uid()', 'invoice belongs to Logistics');
select t.as_person('w_shipping');
do $$ begin insert into ops.commercial_invoice (tenant_id, direction, invoice_no, shipment_id) values (t.id('NILE'), 'PURCHASE', 'LOCK-1', t.id('CF-1')); end $$;
select t.as_person('w_specialist');
select t.ok('data owners', 'Logistics writes it, and Customs finds it in the file', t.check_of('CF-1', 'INVOICE') @> '{"title": "LOCK-1", "state": "OPEN"}', t.checks('CF-1')::text);
do $$ begin perform t.do(t.checking('L-1ST', 'PACKING')); end $$;
select t.refused('data owners', 'the declaration goes on before the numbers are confirmed', t.drafted('L-1ST', '{"acid_no": "1000000000000000001", "status": "LODGED"}'), 'Confirm the ACID or UCRD number');
select t.as_person('manager');
do $$ begin perform t.do(t.drafted('CF-3', '{"decl_type": "ECD"}')); perform t.do(t.only_customs(false)); perform t.do(t.only_customs(false)); end $$;
select t.ok('again', 'the lock opened twice is open once', (select count(*) = 1 from cst.compliance_setting c where c.tenant_id = t.id('NILE') and not c.customs_only and c.customs_only_since is null));
select t.ok('data owners', 'a manager does both sides, and opens the lock again', public.fn_work_roles() -> 'customs_only' @> '{"on": false}');

-- a cost of the shipment from Logistics
select t.as_person('w_shipping');
select t.ok('data owners', 'the shipping coordinator sees the landed cost and may enter a cost', t.opens('select public.fn_lcm_home()') and t.opens('select public.fn_lcm_charge_save(''{}'')'));
reset role;
