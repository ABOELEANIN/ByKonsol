-- Proof of origin: one product under several agreements (programme V5.0, scenario 8, with invented rules) and the papers behind it.
set client_min_messages = warning;
insert into public.modules (code, name, direction, scope, family) select 'COO', 'Origin', 'INBOUND', 'FOREIGN', 'COMPLIANCE' where not exists (select 1 from public.modules m where m.code::text = 'COO');
insert into md.cnt (row_key, tenant_id, cnt_code, cnt_name, active) select 'DE', c.tenant_id, 'DE', 'Germany', true from md.cnt c where c.cnt_code = 'EG' and not exists (select 1 from md.cnt x where x.cnt_code = 'DE');
insert into goods_services.origin_scheme (scheme_code, name_ar, name_en, value_basis, input_valuation) select c, c, c, 'EX_WORKS', 'CUSTOMS_VALUE' from unnest(array['T-WIDE', 'T-TIGHT', 'T-TRIAL', 'T-EMPTY']) c;
insert into goods_services.origin_group_country (scheme_code, group_code, country_code, effective_from) select c, 'PARTIES', 'EG', '2020-01-01' from unnest(array['T-WIDE', 'T-TIGHT', 'T-TRIAL', 'T-EMPTY']) c;
insert into goods_services.origin_rule (scheme_code, rule_code, group_code, measure, pct, provisional, effective_from) values
  ('T-WIDE', 'FOREIGN_MAX', 'NON_ORIGINATING', 'MAX_PCT', 60, false, '2020-01-01'), ('T-TIGHT', 'FOREIGN_MAX', 'NON_ORIGINATING', 'MAX_PCT', 20, false, '2020-01-01'), ('T-TRIAL', 'FOREIGN_MAX', 'NON_ORIGINATING', 'MAX_PCT', 50, true, '2020-01-01');
create function t.coo(fn text, p jsonb) returns text language sql stable as $$ select format('select public.fn_coo_proof_%s(%L)', fn, jsonb_strip_nulls(p)) $$;
create function t.used_by(ecd text) returns bigint language sql stable security definer as $$ select max(c.consumption_id) from goods_services.export_consumption c where c.kind = 'BUILD' and c.declaration_line_id = t.dline(ecd) $$;
create function t.under(ecd text, scheme text, exw numeric default 10000) returns jsonb language sql as $$ select a from jsonb_array_elements(public.fn_coo_compare(t.used_by(ecd), exw) -> 'agreements') a where a ->> 'scheme_code' = scheme $$;
create function t.proof(no text, more jsonb default '{}') returns text language sql stable as $$
  select t.coo('save', jsonb_build_object('direction', 'ISSUED', 'kind', 'MOVEMENT_CERTIFICATE', 'proof_no', no, 'scheme_code', 'T-WIDE', 'origin_country', 'eg', 'issued_on', current_date - 5, 'valid_until', current_date + 100,
    'lines', jsonb_build_array(jsonb_build_object('consumption_id', t.used_by('O-X1'), 'quantity', 60, 'ex_works', 10000))) || more) $$;
create function t.paper(no text, lot text, more jsonb default '{}') returns text language sql stable as $$
  select t.proof(no, jsonb_build_object('direction', 'RECEIVED', 'kind', 'SUPPLIER_DECLARATION', 'origin_country', 'DE', 'scheme_code', '', 'lines', jsonb_build_array(jsonb_build_object('item_code', 'C-MAT', 'lot_no', lot, 'quantity', 100))) || more) $$;
create function t.proof_id(no text) returns uuid language sql stable security definer as $$ select id from cst.origin_proof where proof_no = no $$;
create function t.proof_step(no text, action text, more jsonb default '{}') returns text language sql stable as $$ select t.coo('step', jsonb_build_object('id', t.proof_id(no), 'action', action) || more) $$;
create function t.state(no text) returns text language sql as $$ select p ->> 'state' from jsonb_array_elements(public.fn_coo_home() -> 'proofs') p where p ->> 'proof_no' = no $$;
create function t.older(no text) returns void language sql security definer as $$ update cst.origin_proof set issued_on = current_date - 50, valid_until = current_date - 1 where proof_no = no $$;
create function t.origin_tables() returns text[] language sql immutable as $$ select '{cst.origin_proof,cst.origin_proof_line,goods_services.origin_determination}'::text[] $$;
create function t.stock_left() returns numeric language sql stable security definer as $$ select sum(b.balance_qty) from goods_services.custody_balance b $$;

set role authenticated;
select t.as_person('manager');
-- 100 kg of a German material for 100 USD (5,000 EGP) go into goods worth 10,000 EGP; a second export uses a material of unknown origin
do $$ begin
  perform t.import('O-1', 100, 100, jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('item_code', 'C-MAT', 'hs_code', '110100', 'quantity', 100, 'uom', 'KG', 'customs_value', 100, 'origin_country', 'DE'))));
  perform t.import('O-2', 100, 100, jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('item_code', 'C-MAT', 'hs_code', '110100', 'quantity', 100, 'uom', 'KG', 'customs_value', 100))));
  perform t.do(t.receive_no('O-1')); perform t.do(t.receive_no('O-2')); perform t.export('O-X1', 100, 200); perform t.export('O-X2', 100, 200);
  perform t.do(t.used_sql(100, 'O-1/1', 'O-X1')); perform t.do(t.used_sql(100, 'O-2/1', 'O-X2')); end $$;
select t.keep('stock', md5(t.stock_left()::text)::uuid);
select t.ok('V5.0', '8: half of the value is foreign: the wide agreement, 60 % at most, is met', (select a ->> 'state' = 'QUALIFIED' and (a -> 'rules' -> 0 ->> 'actual_pct')::numeric = 50 from t.under('O-X1', 'T-WIDE') a), t.under('O-X1', 'T-WIDE')::text);
select t.ok('V5.0', '8: the same goods fail the tight one, 20 % at most', t.under('O-X1', 'T-TIGHT') ->> 'state' = 'NOT_QUALIFIED', t.under('O-X1', 'T-TIGHT')::text);
select t.ok('V5.0', '8: exactly at the limit of a provisional rule: only with a condition', t.under('O-X1', 'T-TRIAL') ->> 'state' = 'CONDITIONAL', t.under('O-X1', 'T-TRIAL')::text);
select t.ok('V5.0', '8: just above the limit it fails', t.under('O-X1', 'T-TRIAL', 9999) ->> 'state' = 'NOT_QUALIFIED', t.under('O-X1', 'T-TRIAL', 9999)::text);
select t.ok('V5.0', '8: an agreement without a rule is not assessed and says why', (select a ->> 'state' = 'NOT_ASSESSED' and a ->> 'why' ~ 'no rule in force' from t.under('O-X1', 'T-EMPTY') a));
select t.ok('origin', 'a material of unknown origin asks for evidence and is named', t.under('O-X2', 'T-TIGHT') ->> 'state' = 'PENDING_EVIDENCE' and public.fn_coo_compare(t.used_by('O-X2'), 10000) -> 'unknown' -> 0 ->> 'lot_no' = 'O-2/1', public.fn_coo_compare(t.used_by('O-X2'), 10000) ->> 'unknown');
select t.ok('origin', 'comparing uses no goods', md5(t.stock_left()::text)::uuid = t.id('stock'));
select t.refused('origin', 'a value of 0', format('select public.fn_coo_compare(%s, 0)', t.used_by('O-X1')), 'above 0');

-- 2. a proof that goes with an export
select t.refused('origin', 'a module that is switched off', t.proof('EUR-1'), 'switched off');
do $$ begin perform public.fn_module_save('COO', true); end $$;
select t.refused('wrong input', 'a proof without goods', t.proof('EUR-1', '{"lines": []}'), 'at least one line');
select t.refused('origin', 'a proof without a country', t.proof('EUR-1', '{"origin_country": "??"}'), 'country of origin');
select t.refused('origin', 'a last day before the first', t.proof('EUR-1', jsonb_build_object('valid_until', current_date - 9)), 'before the first day');
select t.refused('origin', 'more than was exported', t.proof('EUR-1', jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('consumption_id', t.used_by('O-X1'), 'quantity', 101, 'ex_works', 10000)))), 'only 100 of this export');
reset role;
select t.breaks('save a proof of origin', 'manager', t.proof('EUR-1'), 'cst.origin_proof_line', t.origin_tables());
set role authenticated;
select t.refused('again', 'the same proof number twice', t.proof('EUR-1', jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('consumption_id', t.used_by('O-X1'), 'quantity', 10, 'ex_works', 10000)))), 'already have a proof');
select t.refused('origin', 'the same goods are proven once per agreement', t.proof('EUR-2'), 'only 40 of this export');
select t.ok('origin', 'a draft proves nothing yet', t.state('EUR-1') = 'UNDER_REVIEW');
select t.refused('origin', 'whoever entered a proof does not confirm it', t.proof_step('EUR-1', 'CONFIRM'), 'Another person');
do $$ begin perform t.do(t.proof('BAD-1', '{"scheme_code": "T-TIGHT"}')); end $$;
select t.as_person('approver');
select t.refused('wrong input', 'confirm a paper whose goods do not meet the rule', t.proof_step('BAD-1', 'CONFIRM'), 'do not meet the rule');
reset role;
select t.breaks('confirm a proof of origin', 'approver', t.proof_step('EUR-1', 'CONFIRM'), 'cst.origin_proof', t.origin_tables());
set role authenticated;
select t.refused('again', 'confirm a proof twice', t.proof_step('EUR-1', 'CONFIRM'), 'not possible now');
select t.ok('origin', 'confirmed, with goods that meet the rule', t.state('EUR-1') = 'QUALIFIED', t.state('EUR-1'));
select t.as_person('manager');
select t.refused('origin', 'a confirmed proof is not changed', t.proof('EUR-1', jsonb_build_object('id', t.proof_id('EUR-1'))), 'Only a draft');
select t.refused('origin', 'suspending needs a reason', t.proof_step('EUR-1', 'SUSPEND'), 'Enter the reason');
do $$ begin perform t.do(t.proof_step('EUR-1', 'SUSPEND', '{"note": "Asked by customs"}')); end $$;
select t.ok('origin', 'suspended', t.state('EUR-1') = 'SUSPENDED');
do $$ begin perform t.do(t.proof_step('EUR-1', 'RESUME', '{"note": "Answered"}')); perform t.do(t.proof('EUR-3', jsonb_build_object('replaces_id', t.proof_id('EUR-1')))); perform t.as_person('approver'); perform t.do(t.proof_step('EUR-3', 'CONFIRM')); end $$;
select t.ok('origin', 'a new proof replaces the old one, for the same goods', t.state('EUR-1') = 'REPLACED' and t.state('EUR-3') = 'QUALIFIED');
select t.as_person('manager');

-- the rules of an agreement count without a condition only after a person has compared their source with the law
reset role;
with s as (insert into cst.reg_source (module, jurisdiction, authority, regulation, article, says, url, evidence) values ('COO', 'EG', 'T', 'Agreement T', '5', 'At most 60 % foreign materials', 'https://example.com/t', 'OFFICIAL') returning id)
  update goods_services.origin_scheme set source_id = (select id from s) where scheme_code = 'T-WIDE';
set role authenticated;
select t.ok('origin', 'a rule from a source that nobody confirmed gives a condition', t.under('O-X1', 'T-WIDE') ->> 'state' = 'CONDITIONAL' and t.state('EUR-3') = 'CONDITIONAL', t.under('O-X1', 'T-WIDE')::text);
select t.ok('origin', 'the check names where the rule was read', t.under('O-X1', 'T-WIDE') -> 'source' ->> 'law' = 'Agreement T · 5' and jsonb_typeof(t.under('O-X1', 'T-TIGHT') -> 'source') = 'null', t.under('O-X1', 'T-WIDE')::text);
select t.ok('origin', 'goods that fail the rule still fail it', t.under('O-X1', 'T-WIDE', 6000) ->> 'state' = 'NOT_QUALIFIED', t.under('O-X1', 'T-WIDE', 6000)::text);
reset role;
update cst.reg_source set verified_on = current_date, verified_by = (select id from public.users where username = 'platform' or username = 'manager' order by username desc limit 1) where regulation = 'Agreement T';
set role authenticated;
select t.ok('origin', 'and without a condition once it is confirmed', t.under('O-X1', 'T-WIDE') ->> 'state' = 'QUALIFIED' and t.state('EUR-3') = 'QUALIFIED', t.under('O-X1', 'T-WIDE')::text);

-- 3. a paper that came with an import is not proof by itself
select t.refused('origin', 'a paper names a lot of the organization', t.paper('SD-1', 'NO-LOT'), 'choose a lot');
select t.refused('origin', 'and not more than the lot has', t.paper('SD-1', 'O-1/1', '{"lines": [{"item_code": "C-MAT", "lot_no": "O-1/1", "quantity": 101}]}'), 'has only 100');
do $$ begin perform t.do(t.paper('SD-1', 'O-1/1')); perform t.as_person('approver'); perform t.do(t.proof_step('SD-1', 'CONFIRM')); end $$;
select t.ok('V5.0', '8: a certificate record alone is no conclusive proof', t.state('SD-1') = 'CONDITIONAL', t.state('SD-1'));
select t.refused('origin', 'the answer of the authority has a reference', t.proof_step('SD-1', 'VERIFY'), 'reference of the answer');
do $$ begin perform t.do(t.proof_step('SD-1', 'VERIFY', '{"reference": "Chamber 12"}')); end $$;
select t.ok('origin', 'after the answer of the authority it counts', t.state('SD-1') = 'QUALIFIED');
reset role; select t.older('SD-1'); set role authenticated;
select t.ok('origin', 'after its last day it has expired', t.state('SD-1') = 'EXPIRED');
do $$ begin perform t.do(t.proof_step('BAD-1', 'REVOKE', '{"note": "Wrong agreement"}')); end $$;
select t.ok('origin', 'a revoked proof stays in the register', t.state('BAD-1') = 'REVOKED');

-- who may what
select t.as_person('purchaser');
select t.refused('no right', 'an internal user saves a proof', t.proof('EUR-9'), 'Only a manager');
select t.refused('no right', 'an internal user confirms a proof', t.proof_step('EUR-3', 'REVOKE', '{"note": "x"}'), 'Only a manager');
select t.refused('origin', 'an internal user does not open the page', 'select public.fn_coo_home()', 'for the Logistics Manager');
select t.refused('origin', 'nor compares agreements', format('select public.fn_coo_compare(%s, 1)', t.used_by('O-X1')), 'for the Logistics Manager');
select t.as_person('other_manager');
select t.ok('origin', 'another organization sees nothing of it', public.fn_coo_home() -> 'proofs' = '[]' and public.fn_coo_home() -> 'exports' = '[]' and not exists (select 1 from cst.origin_proof_line));
select t.refused('origin', 'nor compares its export', format('select public.fn_coo_compare(%s, 1)', t.used_by('O-X1')), 'not found');
select t.refused('origin', 'nor moves its proof on', t.proof_step('EUR-3', 'REVOKE', '{"note": "x"}'), 'Proof not found');
select t.as_person('manager');
-- an export that is written back takes the proof with it
do $$ begin perform t.do(format('select public.fn_export_consumption_reverse(%L, %s)', t.id('acme'), t.used_by('O-X1'))); end $$;
select t.ok('origin', 'after the write-off is reversed the proof no longer counts', t.state('EUR-3') = 'NOT_QUALIFIED', t.state('EUR-3'));
