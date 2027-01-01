-- Guarantees, duty really paid, drawback and export support claims, with the scenarios of the owner's programme V5.0.
set client_min_messages = warning;
-- these files follow the rule before the customs release letters: nothing here needs a settlement application (89_zzzzzz_release_letter.sql does)
update cst.tad_release_start set since = 'infinity';
insert into public.modules (code, name, direction, scope, family) select c::public.module_code, c, 'INBOUND', 'FOREIGN', 'COMPLIANCE' from unnest(array['DRW', 'EDF']) c where not exists (select 1 from public.modules m where m.code::text = c);
insert into goods_services.entitlement_scheme (scheme_code, kind, name_ar, refund_pct, period_months, max_extension_months, effective_from)
select * from (values ('EG-DRW', 'DRAWBACK', 'رد الرسوم', 100, 18, null::int, '2020-01-01'::date), ('EG-TAD', 'TEMPORARY_ADMISSION', 'سماح مؤقت', null, 18, 12, '2020-01-01')) v (c, k, n, r, p, x, f)
where not exists (select 1 from goods_services.entitlement_scheme s where s.scheme_code = v.c);
-- an organization has one Logistics Manager. Whoever approves is somebody else who may work as its manager: here a portal admin.
insert into t.ids values ('approver', md5('approver')::uuid) on conflict do nothing;
insert into auth.users (id, email, aud, role) values (t.id('approver'), 'approver@example.com', 'authenticated', 'authenticated') on conflict do nothing;
insert into public.users (id, tenant_id, role, full_name, email, username, portal_role) values (t.id('approver'), t.id('BYK'), 'ADMIN', 'approver', 'approver@example.com', 'approver', 'portal_admin');
insert into public.act_as_manager_sessions (user_id, customer_id) values (t.id('approver'), t.id('NILE'));

create function t.rcv(fn text, p jsonb) returns text language sql stable as $$ select format('select public.fn_rcv_%s_save(%L)', fn, jsonb_strip_nulls(p)) $$;
create function t.do(sql text) returns text language plpgsql as $$ declare r text; begin execute sql into r; return r; end $$;
create function t.decl(no text) returns uuid language sql stable security definer as $$ select id from cst.declaration where declaration_no = no $$;
create function t.dline(no text, n int default 1) returns uuid language sql stable security definer as $$ select l.id from cst.declaration_line l where l.declaration_id = t.decl(no) and l.line_no = n $$;
create function t.home(k text) returns jsonb language sql as $$ select public.fn_rcv_home() -> k $$;
create function t.claim(no text) returns jsonb language sql as $$ select c from jsonb_array_elements(public.fn_rcv_home() -> 'claims') c where c ->> 'claim_no' = no $$;
create function t.gua(no text) returns jsonb language sql as $$ select c from jsonb_array_elements(public.fn_rcv_home() -> 'guarantees') c where c ->> 'guarantee_no' = no $$;
create function t.money(k text, cur text default 'EGP') returns numeric language sql as $$ select (c ->> k)::numeric from jsonb_array_elements(public.fn_rcv_home() -> 'money') c where c ->> 'currency' = cur $$;
create function t.pick(kind text, no text) returns jsonb language sql as $$ select c from jsonb_array_elements(public.fn_rcv_lines(kind)) c where c ->> 'declaration_no' = no limit 1 $$;
create function t.import(no text, kg numeric, usd numeric, more jsonb default '{}') returns void language plpgsql as $$ begin
  execute t.declaration_sql(no, jsonb_build_object('acid_no', '1234567890123456789', 'regime', 'DRAWBACK', 'status', 'RELEASED', 'released_at', current_date - 10, 'lodged_at', current_date - 20, 'lines', jsonb_build_array(
    jsonb_build_object('item_code', 'C-MAT', 'hs_code', '110100', 'quantity', kg, 'uom', 'KG', 'customs_value', usd, 'origin_country', 'EG'))) || more);
end $$;
create function t.export(no text, kg numeric, usd numeric, more jsonb default '{}') returns void language plpgsql as $$ begin
  execute t.declaration_sql(no, jsonb_build_object('decl_type', 'ECD', 'regime', 'EXPORT', 'ucr_no', '2026000000000000019', 'status', 'RELEASED', 'released_at', current_date - 3, 'lines', jsonb_build_array(
    jsonb_build_object('item_code', 'C-OUT', 'hs_code', '110100', 'quantity', kg, 'uom', 'KG', 'customs_value', usd, 'origin_country', 'EG'))) || more);
end $$;
create function t.receive_no(no text) returns text language sql stable as $$ select format('select public.fn_cmp_icd_receive(null, %L, ''WH1'')', t.decl(no)) $$;
create function t.used_sql(kg numeric, first_lot text, ecd text default null, schemes text default '{}') returns text language sql stable as $$
  select format('select public.fn_export_consumption_build(null, ''C-OUT'', %s, ''{}'', current_date, %L, null, %L, null, true, %L) ->> ''consumption_id''', kg, schemes, case when ecd is not null then t.dline(ecd) end,
    jsonb_build_object('C-MAT', jsonb_build_array(first_lot))) $$;
create function t.claim_id(no text) returns uuid language sql stable security definer as $$ select id from cst.claim where claim_no = no $$;
create function t.step(no text, action text, more jsonb default '{}') returns text language sql stable as $$ select t.rcv('claim_event', jsonb_build_object('claim_id', t.claim_id(no), 'action', action) || more) $$;
create function t.event(no text, a text) returns bigint language sql stable security definer as $$ select max(e.id) from cst.claim_event e where e.claim_id = t.claim_id(no) and e.action = a $$;
-- a rule that no official source confirms lets a record out only with an exception that somebody else approved; here it is written straight into the tables
create function t.allow(record uuid) returns void language plpgsql security definer as $$ declare v uuid; begin
  if not exists (select 1 from cst.fn_unconfirmed(t.id('NILE')) x where x.about_id = record) then return; end if;
  insert into cst.rule_exception (tenant_id, exception_no, legal_basis, reason, valid_until, status, decided_by, decided_at) values (t.id('NILE'), 'EX ' || gen_random_uuid(), 'Letter', 'Test', current_date + 30, 'APPROVED', t.id('approver'), now()) returning id into v;
  insert into cst.rule_exception_item (exception_id, tenant_id, about, about_id, rule, label) select v, t.id('NILE'), x.about, x.about_id, x.rule, x.label from cst.fn_unconfirmed(t.id('NILE')) x where x.about_id = record;
end $$;
create function t.gid(no text) returns uuid language sql stable security definer as $$ select id from cst.guarantee where guarantee_no = no $$;
create function t.gmove(no text, kind text, more jsonb) returns text language sql stable as $$ select t.rcv('guarantee_move', jsonb_build_object('guarantee_id', t.gid(no), 'kind', kind) || more) $$;
-- the second person decides about a release, a reversal, a return or a replacement
create function t.gwait(no text) returns cst.guarantee_request language sql stable security definer as $$ select r from cst.guarantee_request r where r.guarantee_id = t.gid(no) order by r.created_at desc, r.status = 'PROPOSED' desc limit 1 $$;
create function t.gstep(no text, action text, note text default null) returns text language sql stable as $$ select format('select public.fn_rcv_guarantee_step(%L)', jsonb_build_object('id', (t.gwait(no)).id, 'action', action, 'note', note)) $$;
create function t.given(no text) returns void language plpgsql as $$ begin perform t.as_person('approver'); perform t.do(t.gstep(no, 'APPROVE')); perform t.as_person('manager'); end $$;
create function t.gmove_id(no text, k text) returns bigint language sql stable security definer as $$ select max(id) from cst.guarantee_move where guarantee_id = t.gid(no) and kind = k $$;
create function t.drw(no text, icd text, amount numeric, more jsonb default '{}') returns text language sql stable as $$
  select t.rcv('claim', jsonb_build_object('module', 'DRW', 'claim_no', no, 'lines', jsonb_build_array(jsonb_build_object('declaration_line_id', t.dline(icd), 'amount', amount))) || more) $$;
create function t.edf(no text, ecd text, basis numeric, rate numeric, more jsonb default '{}') returns text language sql stable as $$
  select t.rcv('claim', jsonb_build_object('module', 'EDF', 'claim_no', no, 'programme', 'Rebate', 'lines', jsonb_build_array(jsonb_build_object('declaration_line_id', t.dline(ecd), 'basis', basis, 'rate_pct', rate))) || more) $$;
create function t.paid_sql(icd text, amount numeric, more jsonb default '{}') returns text language sql stable as $$
  select t.rcv('payment', jsonb_build_object('declaration_id', t.decl(icd), 'paid_on', current_date - 10, 'payment_ref', 'R-' || icd, 'lines', jsonb_build_array(jsonb_build_object('line_id', t.dline(icd), 'amount', amount))) || more) $$;
create function t.balance(no text) returns numeric language sql stable security definer as $$ select b.balance_qty from goods_services.custody_balance b where b.declaration_line_id = t.dline(no) $$;
create function t.claim_tables() returns text[] language sql immutable as $$ select '{cst.claim,cst.claim_line,cst.claim_event,cst.guarantee,cst.guarantee_move,cst.declaration,cst.declaration_tax}'::text[] $$;

create function t.source(more jsonb) returns text language sql stable as $$ select format('select public.fn_reg_source_save(%L)', '{"module": "DRW", "jurisdiction": "eg", "authority": "Customs", "regulation": "Law", "says": "x"}'::jsonb || more) $$;

set role authenticated;
select t.as_person('manager');
select public.fn_module_save('CST', true);
do $$ begin execute t.good_sql('C-MAT'); execute t.good_sql('C-OUT');
  execute format('select public.fn_recipe_save(%L, %L)', t.id('NILE'), jsonb_build_object('item_code', 'C-OUT', 'effective_from', current_date - 400, 'lines', jsonb_build_array(jsonb_build_object('component_code', 'C-MAT', 'qty', 1)))); end $$;
reset role;
-- accepted figures of the Industrial Control Authority, written straight into the tables: file 48 tests the way to them, file 81 what they decide
create function t.letter(no text, product text, material text, gross numeric, day date default current_date - 400) returns void language plpgsql security definer as $$ declare v uuid; begin
  insert into cst.norm (tenant_id, layer, norm_no, version, item_code, uom, basis_qty, stages, yield_pct, valid_from, status, document_no, document_on, approved_at) values (t.id('NILE'), 'ACCEPTED', no, 1, product, 'KG', 1, '[]', 100, day, 'APPROVED', no, day, now()) returning id into v;
  perform set_config('session_replication_role', 'replica', true);
  insert into cst.norm_line (norm_id, tenant_id, line_no, item_code, method, loss_basis, losses, loss_pct, net_qty, gross_qty, uom) values (v, t.id('NILE'), 1, material, 'PER_UNIT', 'NONE', '[]', 0, gross, gross, 'KG');
  perform set_config('session_replication_role', 'origin', true); end $$;
-- without it nothing exported under temporary admission would discharge duty
select t.letter('C-LETTER', 'C-OUT', 'C-MAT', 1);
create function t.crecipe() returns bigint language sql stable security definer as $$ select max(recipe_id) from goods_services.recipe where item_code = 'C-OUT' $$;
set role authenticated;
select public.fn_recipe_status(t.id('NILE'), t.crecipe(), 'APPROVE') is not null;

-- 1. temporary admission: 1,000 kg, 600 and 250 exported, 50 destroyed as approved waste: 100 stay in custody
select t.import('T-1', 1000, 10000, '{"regime": "TEMP_ADMISSION"}');
do $$ begin perform t.do(t.receive_no('T-1')); end $$;
select t.ok('custody', 'the screen, which names no organization, takes an import into custody', t.balance('T-1') = 1000, t.balance('T-1')::text);
select t.ok('custody', 'and sees its import declarations', exists (select 1 from jsonb_array_elements(public.fn_cmp_icd_home(null) -> 'icds') x where x ->> 'declaration_no' = 'T-1'));
select t.keep('t1_line', t.dline('T-1'));
do $$ begin perform t.export('X-1', 850, 20000); perform t.do(t.used_sql(600, 'T-1/1', 'X-1')); perform t.do(t.used_sql(250, 'T-1/1', 'X-1')); end $$;
select t.ok('V5.0', 'before the waste is approved it is still in custody', t.balance('T-1') = 150, t.balance('T-1')::text);
select public.fn_cmp_release_save(null, jsonb_build_object('item_code', 'C-MAT', 'lot_no', 'T-1/1', 'qty', 50, 'reason', 'DESTROYED', 'released_on', current_date, 'declaration_ref', 'WASTE-1')) is not null;
select t.ok('V5.0', '1: 1,000 kg less 600, 250 and 50 approved waste leaves 100', t.balance('T-1') = 100, t.balance('T-1')::text);
select t.ok('V5.0', '1: and the suspended duty and VAT of a tenth of the import', (select t.money('suspended') = round(sum(x.amount) * 50 / 10, 2) and sum(x.amount) > 0 from cst.declaration_tax x where x.line_id = t.id('t1_line')), t.money('suspended')::text);
select t.refused('duty paid', 'suspended duty is never paid', t.paid_sql('T-1', 100), 'suspended under this regime');

-- a declaration that is in custody can still be saved, and keeps its lines
select t.do(format('select public.fn_cst_declaration_save(%L)', public.fn_cst_declaration_get(t.decl('T-1')) || '{"remark": "changed"}')) is not null;
select t.ok('declaration', 'one in custody is saved, its line keeps its id', (select remark = 'changed' from cst.declaration where id = t.decl('T-1')) and t.dline('T-1') = t.id('t1_line'));
select t.refused('declaration', 'goods in custody keep their quantity', format('select public.fn_cst_declaration_save(%L)', jsonb_set(public.fn_cst_declaration_get(t.decl('T-1')), '{lines,0,quantity}', '900')), 'already in customs custody');
select t.refused('declaration', 'and their line', format('select public.fn_cst_declaration_save(%L)', public.fn_cst_declaration_get(t.decl('T-1')) || '{"lines": []}'), 'has to stay in the declaration');
select t.import('T-L', 10, 100, jsonb_build_object('status', 'DRAFT', 'lines', (select jsonb_agg(jsonb_build_object('hs_code', '110100', 'description', d, 'quantity', 1)) from unnest(array['a', 'b', 'c']) d)));
create temp table was as select id, description from cst.declaration_line where declaration_id = t.decl('T-L');
do $$ declare j jsonb := public.fn_cst_declaration_get(t.decl('T-L')); begin
  perform t.do(format('select public.fn_cst_declaration_save(%L)', j || jsonb_build_object('lines', jsonb_build_array(j->'lines'->2, '{"hs_code": "110100", "description": "new"}'::jsonb, j->'lines'->0)))); end $$;
select t.ok('declaration', 'lines are moved, removed and added, the others keep their id', (select string_agg(l.description || case when w.id = l.id then '=' else '+' end, ' ' order by l.line_no) = 'c= new+ a='
  from cst.declaration_line l left join was w on w.description = l.description where l.declaration_id = t.decl('T-L')));

-- 5. free zone: opening 1,000, received 500, 800 used: 700 stay
select t.import('Z-1', 1000, 1000, '{"regime": "FREE_ZONE"}'), t.import('Z-2', 500, 500, '{"regime": "FREE_ZONE"}');
do $$ begin perform t.do(t.receive_no('Z-1')); perform t.do(t.receive_no('Z-2')); perform t.do(t.used_sql(800, 'Z-1/1')); end $$;
select t.ok('V5.0', '5: free zone 1,000 and 500 less 800 leaves 700', t.balance('Z-1') + t.balance('Z-2') = 700, (t.balance('Z-1') + t.balance('Z-2'))::text);

-- duty really paid
select t.import('P-1', 1000, 20000);
do $$ begin perform t.do(t.receive_no('P-1')); end $$;
select t.refused('duty paid', 'no payment without the customs receipt', t.paid_sql('P-1', 100000, '{"payment_ref": " "}'), 'number of the customs receipt');
select t.refused('duty paid', 'nor on a day to come', t.paid_sql('P-1', 100000, jsonb_build_object('paid_on', current_date + 1)), 'in the future');
select t.refused('duty paid', 'nor below 0', t.paid_sql('P-1', -1), 'below 0');
select t.refused('duty paid', 'nor on an export declaration', t.paid_sql('X-1', 1), 'on an import declaration');
select t.refused('duty paid', 'nor on another declaration''s line', t.paid_sql('P-1', 1, jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('line_id', t.dline('T-1'), 'amount', 1)))), 'not found');
reset role;
select t.breaks('record the duty paid', 'manager', t.paid_sql('P-1', 100000), 'cst.declaration_tax', t.claim_tables());
set role authenticated;
select t.ok('duty paid', 'is kept beside the estimate, in the currency of the taxes', (select x.paid_amount = 100000 and x.amount <> 100000 and x.is_estimate from cst.declaration_tax x where x.line_id = t.dline('P-1') and x.tax_type = 'DUTY')
  and t.pick('PAY', 'P-1') -> 'lines' -> 0 ->> 'duty_paid' = '100000.00' and t.pick('PAY', 'P-1') ->> 'payment_ref' = 'R-P-1' and (t.pick('PAY', 'T-1') ->> 'suspended')::boolean);
select t.do(format('select public.fn_cst_declaration_save(%L)', public.fn_cst_declaration_get(t.decl('P-1')))) is not null;
select t.ok('duty paid', 'stays when the declaration is saved again', (select x.paid_amount = 100000 from cst.declaration_tax x where x.line_id = t.dline('P-1') and x.tax_type = 'DUTY') and (select paid_at is not null from cst.declaration where id = t.decl('P-1')));

-- 2. drawback: 100,000 paid. 40,000 and 35,000 claimed leaves 25,000; 30,000 more is refused
select t.refused('claims', 'a module that is switched off', t.drw('DB-1', 'P-1', 1), 'switched off');
select public.fn_module_save('DRW', true), public.fn_module_save('EDF', true);
select t.refused('claims', 'duty back without an export', t.drw('DB-1', 'P-1', 1), 'only 0.00 is proven|only 0 is proven');
do $$ begin perform t.export('X-2', 1000, 30000, '{"status": "LODGED"}'); perform set_config('t.use', t.do(t.used_sql(1000, 'P-1/1', 'X-2')), false); end $$;
select t.ok('claims', 'goods used in an export that customs has not released yet prove nothing', (t.pick('DRW', 'P-1') ->> 'share_used')::numeric = 1 and (t.pick('DRW', 'P-1') ->> 'entitled')::numeric = 0, t.pick('DRW', 'P-1')::text);
select t.export('X-2', 1000, 30000, public.fn_cst_declaration_get(t.decl('X-2')) - 'direction' || jsonb_build_object('status', 'RELEASED', 'released_at', current_date - 2));
select t.ok('claims', 'after the release all of it can be claimed', (t.pick('DRW', 'P-1') ->> 'entitled')::numeric = 100000, t.pick('DRW', 'P-1')::text);
select t.refused('wrong input', 'a claim without lines', t.drw('DB-0', 'P-1', 1, '{"lines": []}'), 'at least one line');
select t.refused('claims', 'duty back for an export line', t.drw('DB-0', 'X-2', 1), 'for an import line');
select t.refused('claims', 'an amount of 0', t.drw('DB-0', 'P-1', 0), 'above 0');
reset role;
select t.breaks('save a claim', 'manager', t.drw('DB-1', 'P-1', 40000), 'cst.claim_line', t.claim_tables());
set role authenticated;
select t.refused('again', 'the same claim number twice', t.drw('DB-1', 'P-1', 1), 'already have a claim');
do $$ begin perform t.do(t.drw('DB-2', 'P-1', 35000)); end $$;
select t.ok('V5.0', '2: 100,000 paid less claims of 40,000 and 35,000 leaves 25,000', (t.pick('DRW', 'P-1') ->> 'entitled')::numeric - (t.pick('DRW', 'P-1') ->> 'claimed')::numeric = 25000);
select t.refused('V5.0', '2: a further claim of 30,000 is refused', t.drw('DB-3', 'P-1', 30000), 'only 100000.00 is proven');
select t.refused('claims', 'the same line twice in one claim', t.drw('DB-3', 'P-1', 1, jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('declaration_line_id', t.dline('P-1'), 'amount', 1), jsonb_build_object('declaration_line_id', t.dline('P-1'), 'amount', 1)))), 'in the claim twice');
do $$ begin perform t.do(t.drw(null, 'P-1', 1)); end $$;
select t.ok('claims', 'a claim without a number gets the next one', exists (select 1 from cst.claim where claim_no ~ '^DRW-\d{4}-\d{4}$'));
do $$ declare n text := (select claim_no from cst.claim where claim_no ~ '^DRW-'); begin perform t.do(t.step(n, 'CANCEL', '{"note": "test"}')); end $$;

-- 10. what a claim stands on cannot go away behind it
select t.refused('V5.0', '10: the export behind a claim is not reversed', format('select public.fn_export_consumption_reverse(null, %s)', current_setting('t.use')), 'would ask for');
select t.refused('V5.0', '10: nor is the paid duty made smaller than the claims', t.paid_sql('P-1', 70000), 'would ask for');
select t.refused('V5.0', '10: nor the export declaration cancelled', format('select public.fn_cst_declaration_save(%L)', public.fn_cst_declaration_get(t.decl('X-2')) || '{"status": "CANCELLED"}'), 'would ask for');
do $$ begin perform t.do(t.step('DB-2', 'CANCEL', '{"note": "wrong import"}')); perform t.do(t.paid_sql('P-1', 70000)); perform t.do(t.paid_sql('P-1', 100000)); end $$;
select t.ok('V5.0', '10: a cancelled claim gives its amount back', (t.pick('DRW', 'P-1') ->> 'claimed')::numeric = 40000 and t.money('duty_claimed') = 40000);

-- the way of a claim: another person approves, and only what is proven moves it on
select t.refused('claims', 'a draft is not sent to customs', t.step('DB-1', 'SUBMIT', '{"reference": "A-1"}'), 'not possible now');
do $$ begin perform t.do(t.step('DB-1', 'REVIEW')); end $$;
select t.refused('claims', 'the one who prepared it does not approve it', t.step('DB-1', 'APPROVE', '{"note": "fine"}'), 'Another person');
select t.refused('claims', 'a claim under review is not changed', t.drw('DB-1', 'P-1', 1, jsonb_build_object('id', t.claim_id('DB-1'))), 'Only a draft');
select t.as_person('approver');
select t.refused('claims', 'without a confirmed legal source a reason is needed', t.step('DB-1', 'APPROVE'), 'legal source');
do $$ begin perform t.do(t.step('DB-1', 'APPROVE', '{"note": "Article 36 read by our lawyer"}')); end $$;
select t.ok('claims', 'approval inside the organization is not the approval of customs', t.claim('DB-1') ->> 'status' = 'READY' and (t.claim('DB-1') ->> 'approved')::numeric = 0 and t.money('outstanding') = 0);
select t.refused('claims', 'sending needs the receipt of the authority', t.step('DB-1', 'SUBMIT'), 'document that proves it');
do $$ begin perform t.allow(t.claim_id('DB-1')); perform t.do(t.step('DB-1', 'SUBMIT', jsonb_build_object('reference', 'A-1', 'due_on', current_date + 30))); perform t.do(t.step('DB-1', 'ASK', '{"note": "invoice"}')); perform t.do(t.step('DB-1', 'EXAMINE')); end $$;
select t.refused('claims', 'no money before a decision', t.step('DB-1', 'RECEIVE', '{"amount": 1, "reference": "B-1"}'), 'not possible now');
select t.ok('claims', 'its next day is among the deadlines', exists (select 1 from jsonb_array_elements(t.home('deadlines')) d where d ->> 'kind' = 'CLAIM' and d ->> 'what' = 'DB-1' and (d ->> 'days_left')::int = 30));

-- 4. export support: 500,000 estimated, 450,000 approved, 300,000 received leaves 150,000 to come, and 50,000 undecided
select t.as_person('manager');
select t.export('X-3', 100, 100000);
select t.refused('claims', 'more than the value of the export', t.edf('ES-1', 'X-3', 5000001, 10), 'but it is only 5000000.00');
select t.refused('claims', 'a rate is needed', t.edf('ES-1', 'X-3', 5000000, 0), 'the rate of the programme');
select t.refused('claims', 'and the name of the programme', t.edf('ES-1', 'X-3', 5000000, 10, '{"programme": " "}'), 'support programme');
do $$ begin perform t.do(t.edf('ES-1', 'X-3', 5000000, 10)); end $$;
select t.refused('claims', 'the same export value twice in one programme', t.edf('ES-2', 'X-3', 1, 10, '{"programme": "rebate "}'), 'would use');
do $$ begin perform t.do(t.edf('ES-2', 'X-3', 1000, 5, '{"programme": "Freight"}')); end $$;
select t.ok('claims', 'another programme is asked for on its own', (t.claim('ES-2') ->> 'claimed')::numeric = 50);
do $$ begin perform t.do(t.step('ES-1', 'REVIEW')); perform t.as_person('approver'); perform t.do(t.step('ES-1', 'APPROVE', '{"note": "letter of the Fund"}'));
  perform t.allow(t.claim_id('ES-1')); perform t.do(t.step('ES-1', 'SUBMIT', '{"reference": "F-1"}')); perform t.do(t.step('ES-1', 'DECIDE', '{"amount": 450000, "reference": "F-2"}')); end $$;
reset role;
select t.breaks('record money received', 'manager', t.step('ES-1', 'RECEIVE', '{"amount": 300000, "reference": "B-2"}'), 'cst.claim_event', t.claim_tables());
set role authenticated;
select t.ok('V5.0', '4: 450,000 approved less 300,000 received leaves 150,000 to come', (t.claim('ES-1') ->> 'approved')::numeric - (t.claim('ES-1') ->> 'received')::numeric = 150000 and t.money('outstanding') = 150000, t.money('outstanding')::text);
select t.ok('V5.0', '4: the other 50,000 stay undecided', t.claim('ES-1') ->> 'status' = 'PART_APPROVED' and (t.claim('ES-1') ->> 'claimed')::numeric - (t.claim('ES-1') ->> 'approved')::numeric - (t.claim('ES-1') ->> 'rejected')::numeric = 50000);
select t.refused('claims', 'not more than was approved is received', t.step('ES-1', 'RECEIVE', '{"amount": 150001, "reference": "B-3"}'), 'Only 150000.00 is still');
select t.refused('claims', 'an open claim is not closed', t.step('ES-1', 'CLOSE'), 'still open');
select t.refused('claims', 'not more than is open is decided', t.step('ES-1', 'DECIDE', '{"rejected": 50001, "reference": "F-3"}'), 'is still open');
do $$ begin perform t.do(t.step('ES-1', 'DECIDE', '{"rejected": 50000, "reference": "F-3"}')); perform t.do(t.step('ES-1', 'APPEAL', '{"note": "the invoice was there"}')); end $$;
select t.refused('claims', 'an appeal wins back what was refused at most', t.step('ES-1', 'DECIDE', '{"amount": 50001, "reference": "F-4"}'), 'Only 50000.00 was refused');
do $$ begin perform t.do(t.step('ES-1', 'DECIDE', '{"amount": 20000, "reference": "F-4"}')); end $$;
select t.ok('claims', 'the appeal turns 20,000 of the refused 50,000 into approved', (t.claim('ES-1') ->> 'approved')::numeric = 470000 and (t.claim('ES-1') ->> 'rejected')::numeric = 30000 and t.claim('ES-1') ->> 'status' = 'PART_APPROVED');
select t.refused('V5.0', '10: a decision is not reversed while its money is here', t.step('ES-1', 'REVERSE', jsonb_build_object('note', 'x', 'reverses_id', (select min(id) from cst.claim_event where claim_id = t.claim_id('ES-1') and action = 'DECIDE'))), 'Reverse the receipts first');
do $$ begin perform t.do(t.step('ES-1', 'REVERSE', jsonb_build_object('note', 'wrong claim', 'reverses_id', t.event('ES-1', 'RECEIVE')))); end $$;
select t.refused('again', 'a receipt reversed twice', t.step('ES-1', 'REVERSE', jsonb_build_object('note', 'x', 'reverses_id', t.event('ES-1', 'RECEIVE'))), 'already reversed');
select t.ok('V5.0', '10: a reversed receipt is to come again', t.money('outstanding') = 470000 and t.money('received') = 0, t.money('outstanding')::text);
do $$ begin perform t.do(t.step('ES-1', 'RECEIVE', '{"amount": 460000, "reference": "B-4"}')); perform t.do(t.step('ES-1', 'WRITE_OFF', '{"amount": 10000, "note": "bank charges"}')); perform t.do(t.step('ES-1', 'CLOSE')); end $$;
select t.ok('claims', 'closed when all is decided and received', t.claim('ES-1') ->> 'status' = 'CLOSED' and t.money('outstanding') = 0);
select t.refused('claims', 'a closed claim is not cancelled', t.step('ES-1', 'CANCEL', '{"note": "x"}'), 'not possible now');

-- guarantees: used, released with proof, never above the amount
do $$ begin perform t.do(t.rcv('guarantee', jsonb_build_object('guarantee_no', 'G-1', 'kind', 'BANK', 'issuer', 'Bank', 'scheme', 'TAD', 'currency', 'EGP', 'amount', 1000, 'issued_on', current_date - 30, 'expires_on', current_date + 20))); end $$;
select t.refused('guarantees', 'the same number twice', t.rcv('guarantee', jsonb_build_object('guarantee_no', 'G-1', 'kind', 'BANK', 'currency', 'EGP', 'amount', 1, 'issued_on', current_date)), 'already have a guarantee');
select t.refused('wrong input', 'a guarantee is used for more than it is', t.gmove('G-1', 'USE', '{"amount": 1001}'), 'Only 1000.00 of this guarantee');
reset role;
select t.breaks('use a guarantee', 'manager', t.gmove('G-1', 'USE', jsonb_build_object('amount', 700, 'declaration_id', t.decl('T-1'))), 'cst.guarantee_move', t.claim_tables());
set role authenticated;
select t.ok('guarantees', '700 of 1,000 are in use', (t.gua('G-1') ->> 'used')::numeric = 700 and t.money('guarantee_used') = 700 and t.money('guaranteed') = 1000);
select t.refused('guarantees', 'customs gives it back, not the export', t.gmove('G-1', 'RELEASE', jsonb_build_object('amount', 700, 'declaration_id', t.decl('T-1'))), 'reference of the customs release');
select t.refused('guarantees', 'not more than is in use for the declaration', t.gmove('G-1', 'RELEASE', jsonb_build_object('amount', 701, 'reference', 'C-1', 'declaration_id', t.decl('T-1'))), 'Only 700.00 is in use');
select t.refused('guarantees', 'the amount stays above what is in use', t.rcv('guarantee', jsonb_build_object('id', t.gid('G-1'), 'guarantee_no', 'G-1', 'kind', 'BANK', 'currency', 'EGP', 'amount', 600, 'issued_on', current_date - 30, 'expires_on', current_date + 20)), 'below the 700.00');
do $$ begin perform t.do(t.gmove('G-1', 'RELEASE', jsonb_build_object('amount', 200, 'reference', 'C-1', 'declaration_id', t.decl('T-1')))); end $$;
select t.ok('guarantees', 'a release waits for a second person, and until then everything stays in use', (t.gua('G-1') ->> 'used')::numeric = 700 and (t.gua('G-1') #>> '{waits,amount}')::numeric = 200 and (t.gua('G-1') #>> '{waits,mine}')::boolean, t.gua('G-1') ->> 'waits');
select t.refused('again', 'a second change while one waits', t.gmove('G-1', 'RELEASE', jsonb_build_object('amount', 1, 'reference', 'C-2', 'declaration_id', t.decl('T-1'))), 'waits for a second person');
select t.refused('guarantees', 'who prepared a release does not approve it', t.gstep('G-1', 'APPROVE'), 'Another person');
select t.as_person('purchaser');
select t.refused('no right', 'an internal user decides about a guarantee', t.gstep('G-1', 'APPROVE'), 'Only a manager');
select t.as_person('approver');
select t.refused('wrong input', 'a release refused without a reason', t.gstep('G-1', 'REFUSE'), 'Enter the reason');
select t.refused('guarantees', 'only the person who prepared it takes it back', t.gstep('G-1', 'TAKE_BACK'), 'Only the person who prepared');
reset role;
select t.breaks('decide about a guarantee', 'approver', t.gstep('G-1', 'APPROVE'), 'cst.guarantee_move', '{cst.guarantee_request,cst.guarantee_move}');
set role authenticated;
select t.refused('again', 'decide about a guarantee twice', t.gstep('G-1', 'APPROVE'), 'decided already');
select t.as_person('manager');
select t.ok('guarantees', 'approved by another person it counts', (t.gua('G-1') ->> 'used')::numeric = 500 and t.gua('G-1') ->> 'waits' is null);
select t.refused('guarantees', 'a use is not reversed below its release', t.gmove('G-1', 'REVERSAL', jsonb_build_object('note', 'x', 'reverses_id', t.gmove_id('G-1', 'USE'))), 'Reverse the release first');
do $$ begin perform t.do(t.gmove('G-1', 'REVERSAL', jsonb_build_object('note', 'wrong letter', 'reverses_id', t.gmove_id('G-1', 'RELEASE')))); perform t.given('G-1'); end $$;
select t.refused('again', 'a release reversed twice', t.gmove('G-1', 'REVERSAL', jsonb_build_object('note', 'x', 'reverses_id', t.gmove_id('G-1', 'RELEASE'))), 'already reversed');
select t.ok('V5.0', '10: a reversed release is in use again', (t.gua('G-1') ->> 'used')::numeric = 700);
do $$ begin perform t.do(t.gmove('G-1', 'EXTEND', jsonb_build_object('new_expiry', current_date + 200, 'reference', 'L-1'))); end $$;
select t.ok('guarantees', 'an extension moves its last day and its deadline', t.gua('G-1') ->> 'last_day' = (current_date + 200)::text and exists (select 1 from jsonb_array_elements(t.home('deadlines')) d where d ->> 'kind' = 'GUARANTEE' and (d ->> 'days_left')::int = 200));
select t.refused('guarantees', 'its history is only added to', 'update cst.guarantee_move set amount = 1', 'permission denied');

-- who may what
select t.as_person('purchaser');
select t.refused('no right', 'an internal user records a guarantee movement', t.gmove('G-1', 'USE', '{"amount": 1}'), 'Only a manager');
select t.refused('no right', 'an internal user saves a claim', t.drw('DB-9', 'P-1', 1), 'Only a manager');
select t.refused('no right', 'an internal user records the duty paid', t.paid_sql('P-1', 1), 'Only a manager');
select t.refused('no right', 'an internal user moves a claim on', t.step('DB-1', 'DECIDE', '{"amount": 1, "reference": "x"}'), 'Only a manager');
select t.refused('claims', 'an internal user does not open the page', 'select public.fn_rcv_home()', 'for the Logistics Manager');
select t.ok('claims', 'nor read the rows', not exists (select 1 from cst.claim) and not exists (select 1 from cst.guarantee));
select t.as_person('other_manager');
select t.ok('claims', 'another organization sees nothing of it', t.home('claims') = '[]' and t.home('guarantees') = '[]' and not exists (select 1 from cst.claim_event) and public.fn_rcv_lines('DRW') = '[]');
select t.refused('claims', 'nor moves it on', t.step('DB-1', 'DECIDE', '{"amount": 1, "reference": "x"}'), 'Claim not found');
select t.refused('claims', 'nor uses the guarantee', t.gmove('G-1', 'USE', '{"amount": 1}'), 'Guarantee not found');
select t.refused('claims', 'nor records a payment', t.paid_sql('P-1', 1), 'Declaration not found');
select t.refused('custody', 'an export consumption does not name the declaration of another organization', t.used_sql(1, 'P-1/1', 'X-1'), 'not found|own export');

-- one line of an export proves its own goods and quantity, once
select t.as_person('manager');
select t.import('P-2', 5000, 1000);
do $$ begin perform t.do(t.receive_no('P-2')); end $$;
select t.refused('custody', 'an export line is not written off twice', t.used_sql(1, 'P-2/1', 'X-2'), 'already written off');
select t.refused('custody', 'an import line proves no export', replace(t.used_sql(1, 'P-2/1', 'X-1'), t.dline('X-1')::text, t.dline('P-2')::text), 'own export declarations');
do $$ begin perform t.import('P-3', 5, 100, jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('item_code', 'C-MAT', 'hs_code', '110100', 'quantity', 5, 'uom', 'PCS', 'customs_value', 100)))); end $$;
select t.refused('custody', 'a unit that the goods do not have', t.receive_no('P-3'), 'Correct the unit');

-- a person confirms a legal source; the system never does
select t.refused('sources', 'a manager does not change the register', 'select public.fn_reg_source_save(''{}'')', 'Only a portal admin');
select t.as_person('platform');
select t.refused('sources', 'nothing is confirmed without a link', t.source('{"verified": true}'), 'without a link');
select t.keep('src', t.do(t.source('{"url": "https://example.com/law", "verified": true, "evidence": "OFFICIAL"}'))::uuid);
select t.ok('sources', 'a confirmed source says who and when', (select verified_on = current_date and verified_by = t.id('platform') from cst.reg_source where id = t.id('src')));
select t.as_person('manager');
do $$ begin perform t.do(t.drw('DB-5', 'P-1', 100, jsonb_build_object('source_id', t.id('src')))); perform t.do(t.step('DB-5', 'REVIEW')); perform t.as_person('approver'); perform t.do(t.step('DB-5', 'APPROVE')); end $$;
select t.ok('claims', 'with a confirmed source no reason is needed', t.claim('DB-5') ->> 'status' = 'READY');
select public.fn_rcv_setting_save(false);
select t.ok('claims', 'an organization with one manager may switch the second person off, and it is in the history', not t.home('two_people')::boolean);
select public.fn_rcv_setting_save(true);
