-- Temporary admission goes down only after customs released it (docs/adr/0101): settlement applications, goods with a subcontractor, the drawback statement.
set client_min_messages = warning;
reset role;
insert into goods_services.goods_services (organization_uid, item_code, description, type_code, base_uom, status, is_manufacturable)
  select g.organization_uid, x.code, x.name, g.type_code, g.base_uom, 'DRAFT', x.made from goods_services.goods_services g, (values ('R-FG', 'Product that customs settles', true), ('R-MAT', 'Material that customs settles', false)) x (code, name, made) where g.item_code = 'C-MAT' on conflict do nothing;
create function t.rl_import(no text, kg numeric, duty numeric) returns void language sql as $$
  select t.owed(no, kg, duty, 0, jsonb_build_object('regime', 'TEMP_ADMISSION', 'lines', jsonb_build_array(jsonb_build_object('item_code', 'R-MAT', 'hs_code', '110100', 'quantity', kg, 'uom', 'KG', 'customs_value', 1000, 'origin_country', 'EG')))) $$;
create function t.rl_export(ecd text, qty numeric, lots text[]) returns void language plpgsql as $$ begin
  execute t.declaration_sql(ecd, jsonb_build_object('decl_type', 'ECD', 'regime', 'EXPORT', 'ucr_no', '2026000000000000019', 'status', 'RELEASED', 'released_at', current_date, 'lines', jsonb_build_array(
    jsonb_build_object('item_code', 'R-FG', 'hs_code', '110100', 'quantity', qty, 'uom', 'KG', 'customs_value', 5000, 'origin_country', 'EG'))));
  perform set_config('t.rl_use', public.fn_export_consumption_build(null, 'R-FG', qty, '{}', current_date, '{}', null, t.dline(ecd), null, true, jsonb_build_object('R-MAT', to_jsonb(lots))) ->> 'consumption_id', false); end $$;
create function t.rl_apply(exports text[], id uuid default null) returns text language sql stable security definer as $$ select t.rpc('fn_tad_apply', jsonb_build_object('id', id, 'note', 'Race', 'exports', (select jsonb_agg(coalesce(t.decl(x), gen_random_uuid())) from unnest(exports) x))) $$;
-- the newest application that has this export
create function t.rl_id(ecd text) returns uuid language sql stable security definer as $$ select a.id from cst.tad_application a join cst.tad_application_export e on e.application_id = a.id where e.declaration_id = t.decl(ecd) order by a.created_at desc limit 1 $$;
create function t.rl_step(ecd text, action text, more jsonb default '{}') returns text language sql stable security definer as $$ select t.rpc('fn_tad_step', jsonb_build_object('id', t.rl_id(ecd), 'action', action) || more) $$;
create function t.rl_letter(ecd text, more jsonb default '{}') returns text language sql stable security definer as $$ select t.rl_step(ecd, 'APPROVE', '{"paper_kind": "RELEASE_LETTER", "no": "CCR-1"}'::jsonb || more) $$;
create function t.rl_part(ecd text, qty numeric, why text) returns jsonb language sql stable security definer as $$ select jsonb_build_object('lines', jsonb_agg(jsonb_build_object('id', l.id, 'approved', $2, 'reason', $3))) from cst.tad_application_line l where l.application_id = t.rl_id(ecd) $$;
create function t.rl_paper(ecd text) returns void language sql security definer as $$ insert into cst.paper (tenant_id, about, about_id, kind, file_name, storage_path) select t.id('NILE'), 'TAD_APPLICATION', x, 'LETTER', 'letter.pdf', t.id('NILE') || '/papers/' || x || '/letter.pdf' from t.rl_id(ecd) x $$;
create function t.rl_row(no text) returns jsonb language sql as $$ select l from jsonb_array_elements(public.fn_tad_home() -> 'lines') l where l ->> 'declaration_no' = no $$;
create function t.rl_four(no text) returns text language sql as $$ select concat_ws(' ', trim_scale((r ->> 'stock')::numeric), trim_scale((r ->> 'used')::numeric), trim_scale((r ->> 'submitted')::numeric), trim_scale((r ->> 'approved')::numeric), trim_scale((r ->> 'open')::numeric)) from t.rl_row(no) r $$;
create function t.rl_lines(ecd text) returns table (consumption_id bigint) language sql stable security definer as $$ select l.consumption_id from cst.tad_application_line l where l.declaration_id = t.decl(ecd) limit 1 $$;
-- goods sold in the country with their duty paid
create function t.rl_sold(no text, kg numeric) returns void language sql security definer as $$ insert into goods_services.custody_release (organization_uid, item_code, lot_no, reason, qty, released_on, declaration_ref) select (t.lotof(no)).organization_uid, (t.lotof(no)).item_code, (t.lotof(no)).lot_no, 'LOCAL_USE_DUTY_PAID', kg, current_date, 'ICD-SOLD' $$;
create function t.rl_state(ecd text) returns text language sql stable security definer as $$ select status from cst.tad_application where id = t.rl_id(ecd) $$;
create function t.rl_sub(kind text, no text, kg numeric, more jsonb default '{}') returns text language sql stable security definer as $$ select t.rpc('fn_tad_subcontract', jsonb_build_object('kind', kind, 'item_code', (t.lotof(no)).item_code, 'lot_no', (t.lotof(no)).lot_no, 'qty', kg, 'subcontractor_uid', (select o.org_uid from core.organizations o where o.legal_name_en = 'Cedar Imports'), 'paper_no', 'DN-1')
  || case kind when 'OUT' then jsonb_build_object('due_on', current_date + 10) else '{"came_as": "PRODUCT"}' end || more) $$;
create function t.rl_undo(kind text, why text default 'typed wrong') returns text language sql stable security definer as $$ select t.rpc('fn_tad_subcontract', jsonb_build_object('kind', 'UNDO', 'reason', why, 'id', (select max(m.id) from cst.subcontract_move m where m.kind = $1))) $$;
create function t.rl_outside(no text) returns jsonb language sql as $$ select o from jsonb_array_elements(public.fn_tad_home() -> 'outside') o where o ->> 'lot_no' = (t.lotof(no)).lot_no $$;
grant execute on all functions in schema t to public;
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(format('select public.fn_recipe_save(%L, %L)', t.id('NILE'), jsonb_build_object('item_code', 'R-FG', 'effective_from', current_date - 400, 'lines', jsonb_build_array(jsonb_build_object('component_code', 'R-MAT', 'qty', 1))))); end $$;
reset role;
create function t.rl_recipe() returns bigint language sql stable security definer as $$ select max(recipe_id) from goods_services.recipe where item_code = 'R-FG' $$;
set role authenticated;
select public.fn_recipe_status(t.id('NILE'), t.rl_recipe(), 'APPROVE') is not null;
reset role;
select t.rl_import('CR-1', 10000, 100000), t.rl_import('CR-2', 900, 9000), t.rl_import('CR-3', 400, 4000);
select t.letter('RLL-0', 'R-FG', 'R-MAT', 1);
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(t.receive_no(x)) from unnest('{CR-1,CR-2,CR-3}'::text[]) x; perform t.rl_export('RX-0', 100, '{CR-3/1}'); end $$;

-- ---------- the start: what was settled stays settled ----------
select t.ok('release letter', 'what was used and accepted before the start needs no application', t.rl_four('CR-3') = '300 100 0 100 300' and t.on('CR-3', 'discharged') = 1000, t.rl_four('CR-3'));
select t.refused('wrong input', 'an application for an export that is settled already', t.rl_apply('{RX-0}'), 'cannot be settled now');
reset role;
update cst.tad_release_start set since = clock_timestamp();
set role authenticated;
select t.as_person('manager');
select t.ok('release letter', 'and it stays settled from then on', t.rl_four('CR-3') = '300 100 0 100 300', t.rl_four('CR-3'));

-- ---------- the letter of the industry is not enough any more ----------
do $$ begin perform t.rl_export('RX-1', 7500, '{CR-1/1}'); perform t.rl_export('RX-2', 500, '{CR-1/1}'); perform t.rl_export('RX-3', 900, '{CR-2/1}'); end $$;
select t.ok('release letter', 'an export covered by the letter of the industry stays open until customs releases it', t.rl_four('CR-1') = '2000 8000 0 0 10000' and t.on('CR-1', 'discharged') = 0 and t.on('CR-1', 'suspended') = 100000, t.rl_four('CR-1'));
select t.ok('release letter', 'the pages say that nothing was submitted', t.l_waits('CR-1') = 'NOT_SUBMITTED 8000 80000', t.l_waits('CR-1'));
select t.ok('release letter', 'the report of temporary admission keeps it suspended', (t.l_report('CR-1') ->> 'waits')::numeric = 8000 and (t.l_report('CR-1') ->> 'suspended')::numeric = 100000, t.l_report('CR-1')::text);
select t.ok('release letter', 'OPEN STEPS asks for the application', (select count(*) from jsonb_array_elements(public.fn_open_steps() -> 'open') s where s ->> 'step' = 'SETTLE_TAD' and s ->> 'ref' in ('RX-1', 'RX-2', 'RX-3')) = 3, (select jsonb_agg(s)::text from jsonb_array_elements(public.fn_open_steps() -> 'open') s where s ->> 'step' = 'SETTLE_TAD'));

-- ---------- an application ----------
select t.refused('wrong input', 'an application without an export', t.rl_apply('{}'), 'at least one export');
select t.refused('wrong input', 'an application with something that is no export', t.rl_apply('{RX-1,NOTHING}'), 'used no goods under temporary admission');
select t.as_person('w_auditor');
select t.refused('no right', 'an auditor prepares a settlement application', t.rl_apply('{RX-1}'), 'see this, not change it');
select t.as_person('other_manager');
select t.refused('no right', 'another organization prepares one with these exports', t.rl_apply('{RX-1}'), 'switched off|used no goods');
reset role;
select t.breaks('prepare a settlement application', 'manager', t.rl_apply('{RX-1}'), 'cst.tad_application_export', '{cst.tad_application,cst.tad_application_export}');
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(t.rl_apply('{RX-1,RX-2}', t.rl_id('RX-1'))); perform t.do(t.rl_apply('{RX-1,RX-2}', t.rl_id('RX-1'))); end $$;
select t.ok('again', 'a draft saved twice is one application with each export once', (select count(*) = 1 from jsonb_array_elements(public.fn_tad_home() -> 'applications') a where jsonb_array_length(a -> 'exports') = 2 and jsonb_array_length(a -> 'lines') = 2), (public.fn_tad_home() -> 'applications')::text);
select t.ok('works', 'a prepared application leaves OPEN STEPS and shows what it asks for', not exists (select 1 from jsonb_array_elements(public.fn_open_steps() -> 'open') s where s ->> 'step' = 'SETTLE_TAD' and s ->> 'ref' in ('RX-1', 'RX-2')) and t.rl_four('CR-1') = '2000 8000 0 0 10000');

select t.refused('release letter', 'an export stands in one draft only', t.rl_apply('{RX-2}'), 'in another draft');
select t.refused('wrong input', 'an application sent without its number', t.rl_step('RX-1', 'SUBMIT'), 'Enter the number');
select t.refused('wrong input', 'an application sent tomorrow', t.rl_step('RX-1', 'SUBMIT', jsonb_build_object('no', 'SA-1', 'on', current_date + 2)), 'future');
select t.refused('release letter', 'customs cannot release what it does not have', t.rl_letter('RX-1'), 'does not wait for customs');
select t.as_person('w_auditor');
select t.refused('no right', 'an auditor sends a settlement application', t.rl_step('RX-1', 'SUBMIT', '{"no": "SA-1"}'), 'see this, not change it');
reset role;
select t.breaks('send a settlement application to customs', 'manager', t.rl_step('RX-1', 'SUBMIT', '{"no": "SA-1"}'), 'cst.tad_application', '{cst.tad_application,cst.tad_application_line}');
set role authenticated;
select t.as_person('manager');
select t.refused('again', 'an application is sent to customs once', t.rl_step('RX-1', 'SUBMIT', '{"no": "SA-2"}'), 'has this application already');
select t.ok('works', 'what customs has is submitted and still open', t.rl_four('CR-1') = '2000 8000 8000 0 10000' and t.l_waits('CR-1') = 'WAITS_CUSTOMS 8000 80000' and t.on('CR-1', 'suspended') = 100000, t.rl_four('CR-1') || t.l_waits('CR-1'));
select t.refused('release letter', 'the same export is not asked for twice', t.rl_apply('{RX-1}'), 'cannot be settled now');
select t.refused('release letter', 'nor changed while customs has it', t.rl_apply('{RX-1}', t.rl_id('RX-1')), 'Withdraw it first');
select t.refused('release letter', 'nor its use taken back', format('select public.fn_export_consumption_reverse(null, %s)', (select consumption_id from t.rl_lines('RX-2'))), 'settlement application SA-1');

-- ---------- customs releases it ----------
select t.refused('wrong input', 'a release letter without its paper', t.rl_letter('RX-1'), 'Add the paper of customs');
reset role;
select t.rl_paper('RX-1');
set role authenticated;
select t.as_person('manager');
select t.refused('wrong input', 'a release before the application', t.rl_letter('RX-1', jsonb_build_object('on', current_date - 3)), 'before the application');
select t.refused('wrong input', 'a settlement report without the guarantee statement', t.rl_letter('RX-1', '{"paper_kind": "SETTLEMENT_REPORT"}'), 'guarantee statement');
select t.refused('wrong input', 'more released than asked', t.rl_letter('RX-1', t.rl_part('RX-1', 9000, '')), 'can release 0 to');
select t.as_person('w_specialist');
select t.refused('no right', 'who only prepares records the release of customs', t.rl_letter('RX-1'), 'may approve|approve');
reset role;
select t.breaks('record the release of customs', 'manager', t.rl_letter('RX-1'), 'cst.tad_application', '{cst.tad_application,cst.tad_application_line}');
set role authenticated;
select t.as_person('manager');
select t.refused('again', 'a release is recorded once', t.rl_letter('RX-1'), 'does not wait for customs');
reset role;
select t.ok('works', 'customs released 8,000 kg', (select sum(l.approved) = 8000 from cst.tad_application_line l where l.application_id = t.rl_id('RX-1')));
set role authenticated;
select t.as_person('manager');
reset role;
select t.rl_sold('CR-1', 1000);
set role authenticated;
select t.as_person('manager');
select t.ok('release letter', '10,000 less 7,500, 500 and 1,000 leaves 1,000 kg', t.rl_four('CR-1') = '1000 8000 0 8000 1000' and t.l_waits('CR-1') is null, t.rl_four('CR-1'));
select t.refused('release letter', 'the paper of a release stays', format('select public.fn_cst_paper_remove(%s, %L)', (public.fn_tad_home() #>> array['applications', (select (n - 1)::text from jsonb_array_elements(public.fn_tad_home() -> 'applications') with ordinality a (v, n) where v ->> 'application_no' = 'SA-1'), 'papers', '0', 'id']), 'x'), 'stands on this document');

-- ---------- customs releases a part ----------
do $$ begin perform t.do(t.rl_apply('{RX-3}')); end $$;
select t.refused('wrong input', 'two applications with one number', t.rl_step('RX-3', 'SUBMIT', '{"no": "sa-1"}'), 'with this number already');
do $$ begin perform t.do(t.rl_step('RX-3', 'SUBMIT', '{"no": "SA-2"}')); end $$;
reset role;
select t.rl_paper('RX-3');
set role authenticated;
select t.as_person('manager');
select t.refused('wrong input', 'less released without a reason', t.rl_letter('RX-3', t.rl_part('RX-3', 800, '')), 'why customs released less');
do $$ begin perform t.do(t.rl_letter('RX-3', t.rl_part('RX-3', 800, 'Waste not accepted') || '{"paper_kind": "SETTLEMENT_REPORT", "statement_no": "GS-9"}')); end $$;
select t.ok('release letter', 'customs accepts 800 of 900 kg: 800 leave the balance, 100 stay open', t.rl_four('CR-2') = '0 900 0 800 100' and t.on('CR-2', 'discharged') = 8000 and t.l_waits('CR-2') = 'NOT_SUBMITTED 100 1000', t.rl_four('CR-2') || t.l_waits('CR-2'));

-- ---------- a letter entered wrongly ----------
select t.refused('wrong input', 'a release opened again without a reason', t.rl_step('RX-3', 'REOPEN'), 'Enter the reason');
select t.as_person('w_specialist');
select t.refused('no right', 'who only prepares opens a release again', t.rl_step('RX-3', 'REOPEN', '{"reason": "x"}'), 'may approve|approve');
reset role;
select t.breaks('open a release of customs again', 'manager', t.rl_step('RX-3', 'REOPEN', '{"reason": "Wrong quantity"}'), 'cst.tad_application', '{cst.tad_application,cst.tad_application_line}');
set role authenticated;
select t.as_person('manager');
select t.refused('again', 'a release is opened again once', t.rl_step('RX-3', 'REOPEN', '{"reason": "x"}'), 'Only a released application');
select t.ok('works', 'opened again it waits for customs', t.rl_four('CR-2') = '0 900 900 0 900', t.rl_four('CR-2'));

-- ---------- refused, withdrawn, deleted ----------
select t.refused('wrong input', 'an application withdrawn without a reason', t.rl_step('RX-3', 'WITHDRAW'), 'Enter the reason');
select t.as_person('w_auditor');
select t.refused('no right', 'an auditor withdraws a settlement application', t.rl_step('RX-3', 'WITHDRAW', '{"reason": "x"}'), 'see this, not change it');
reset role;
select t.breaks('withdraw a settlement application', 'manager', t.rl_step('RX-3', 'WITHDRAW', '{"reason": "Number missing"}'), 'cst.tad_application', '{cst.tad_application}');
set role authenticated;
select t.as_person('manager');
select t.refused('again', 'an application is withdrawn once', t.rl_step('RX-3', 'WITHDRAW', '{"reason": "x"}'), 'does not wait for customs');
select t.ok('works', 'a withdrawn application frees its exports', t.rl_four('CR-2') = '0 900 0 0 900' and t.l_waits('CR-2') = 'NOT_SUBMITTED 900 9000', t.l_waits('CR-2'));
do $$ begin perform t.do(t.rl_apply('{RX-3}')); perform t.do(t.rl_step('RX-3', 'SUBMIT', '{"no": "SA-2"}')); perform t.do(t.rl_step('RX-3', 'REFUSE', '{"reason": "Papers missing"}')); end $$;
select t.ok('release letter', 'a refused application settles nothing, and its export can be asked for again', t.rl_state('RX-3') = 'REFUSED' and t.rl_four('CR-2') = '0 900 0 0 900');
do $$ begin perform t.do(t.rl_apply('{RX-3}')); end $$;
select t.refused('release letter', 'customs cannot refuse a draft', t.rl_step('RX-3', 'REFUSE', '{"reason": "x"}'), 'does not wait for customs');
do $$ begin perform t.do(t.rl_step('RX-3', 'DELETE')); end $$;
select t.ok('release letter', 'a draft can be deleted', t.rl_state('RX-3') = 'REFUSED');
select t.refused('release letter', 'nothing else can', t.rl_step('RX-3', 'DELETE'), 'Only a draft');
-- for the test of two people at once
do $$ begin perform t.rl_export('RX-4', 50, '{CR-3/1}'); end $$;

-- ---------- goods with a subcontractor ----------
select t.refused('wrong input', 'more goods to a subcontractor than are here', t.rl_sub('OUT', 'CR-1', 1001), 'Only 1000 of this lot');
select t.refused('wrong input', 'goods to a subcontractor without a day back', t.rl_sub('OUT', 'CR-1', 1, '{"due_on": null}'), 'day by which');
select t.refused('wrong input', 'goods to somebody who is not in the list', t.rl_sub('OUT', 'CR-1', 1, '{"subcontractor_uid": "EGX99999999"}'), 'from the list');
select t.refused('wrong input', 'goods of another regime to a subcontractor', t.rl_sub('OUT', 'LT-H', 1), 'temporary admission');
select t.as_person('w_auditor');
select t.refused('no right', 'an auditor sends goods to a subcontractor', t.rl_sub('OUT', 'CR-1', 1), 'see this, not change it');
reset role;
select t.breaks('record goods with a subcontractor', 'manager', t.rl_sub('OUT', 'CR-1', 600), 'cst.subcontract_move', '{cst.subcontract_move}');
set role authenticated;
select t.as_person('manager');
select t.ok('works', 'goods with a subcontractor stay in the customs balance', t.rl_four('CR-1') = '1000 8000 0 8000 1000' and (t.rl_row('CR-1') ->> 'outside')::numeric = 600 and t.on('CR-1', 'suspended') = 10000, t.rl_row('CR-1')::text);
select t.refused('again', 'the same goods do not go out twice', t.rl_sub('OUT', 'CR-1', 600), 'Only 400 of this lot');
do $$ begin perform t.do(t.rl_sub('OUT', 'CR-1', 100, jsonb_build_object('due_on', current_date + 20))); perform t.do(t.rl_sub('BACK', 'CR-1', 600)); end $$;
select t.ok('subcontractor', 'what comes back belongs to what went out first', (t.rl_outside('CR-1') ->> 'outside')::numeric = 100 and (t.rl_outside('CR-1') ->> 'due_on')::date = current_date + 20, t.rl_outside('CR-1')::text);
select t.ok('subcontractor', 'the day back is among the last days', exists (select 1 from jsonb_array_elements(public.fn_open_steps() -> 'open') s where s ->> 'step' = 'SUBCONTRACT' and (s ->> 'due')::date = current_date + 20));
select t.refused('subcontractor', 'no more comes back than went out', t.rl_sub('BACK', 'CR-1', 101), 'Only 100 of this lot is with');
select t.refused('subcontractor', 'nor before it went out', t.rl_sub('BACK', 'CR-1', 1, jsonb_build_object('moved_on', current_date - 5)), 'went out later');
select t.refused('subcontractor', 'nor without saying how', t.rl_sub('BACK', 'CR-1', 1, '{"came_as": ""}'), 'how the goods came back');
select t.refused('wrong input', 'a movement taken back without a reason', t.rl_undo('BACK', ''), 'Enter the reason');
select t.as_person('w_auditor');
select t.refused('no right', 'an auditor takes back a movement', t.rl_undo('BACK'), 'see this, not change it');
reset role;
select t.breaks('take back a movement of a subcontractor', 'manager', t.rl_undo('BACK'), 'cst.subcontract_move', '{cst.subcontract_move}');
set role authenticated;
select t.as_person('manager');
select t.ok('works', 'the goods are outside again', (t.rl_outside('CR-1') ->> 'outside')::numeric = 700, t.rl_outside('CR-1')::text);
select t.refused('again', 'a movement is taken back once', t.rl_undo('BACK'), 'already taken back');
do $$ begin perform t.do(t.rl_sub('BACK', 'CR-1', 650)); end $$;
select t.refused('subcontractor', 'goods that came back partly did go out', t.rl_undo('OUT'), 'came back already');

-- ---------- one statement of the drawback ----------
reset role;
create temp table rl_before as select * from cst.fn_drawback_statement(t.id('NILE')) where currency = 'EGP';
set session_replication_role = replica;
insert into cst.claim (id, tenant_id, module, claim_no, currency, status, submitted_on) values (md5('CR-C')::uuid, t.id('NILE'), 'DRW', 'CR-C', 'EGP', 'APPROVED', current_date);
insert into cst.claim_line (claim_id, tenant_id, declaration_line_id, amount) select md5('CR-C')::uuid, t.id('NILE'), t.dline('CR-1'), 800000;
insert into cst.claim_event (claim_id, tenant_id, action, from_status, to_status, happened_on, amount, rejected) values (md5('CR-C')::uuid, t.id('NILE'), 'DECIDE', 'SUBMITTED', 'APPROVED', current_date, 760000, 0), (md5('CR-C')::uuid, t.id('NILE'), 'RECEIVE', 'APPROVED', 'APPROVED', current_date, 700000, null);
set session_replication_role = origin;
select t.ok('drawback statement', '760,000 approved less 700,000 received leaves 60,000, and 800,000 less 760,000 leaves 40,000 not approved', s.submitted - coalesce(b.submitted, 0) = 800000 and s.approved - coalesce(b.approved, 0) = 760000 and s.received - coalesce(b.received, 0) = 700000 and s.to_receive - coalesce(b.to_receive, 0) = 60000 and s.not_approved - coalesce(b.not_approved, 0) = 40000, s::text)
  from cst.fn_drawback_statement(t.id('NILE')) s left join rl_before b on true where s.currency = 'EGP';
set session_replication_role = replica;
delete from cst.claim_event where claim_id = md5('CR-C')::uuid; delete from cst.claim_line where claim_id = md5('CR-C')::uuid; delete from cst.claim where id = md5('CR-C')::uuid;
set session_replication_role = origin;
set role authenticated;
select t.as_person('manager');
select t.ok('drawback statement', 'the tab shows it for each currency', jsonb_typeof(public.fn_drawback_rights() -> 'statement') = 'array');
select t.ok('release letter', 'another organization sees nothing of it', (select count(*) from cst.tad_application) >= 1);
select t.as_person('other_manager');
select t.ok('release letter', 'not one application and not one movement', (select count(*) from cst.tad_application) + (select count(*) from cst.tad_application_line) + (select count(*) from cst.subcontract_move) = 0);
reset role;
