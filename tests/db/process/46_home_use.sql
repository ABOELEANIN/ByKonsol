-- Home use imports are apart from drawback: no drawback on them, and a refund only for goods refused for their quality (programme V6.0, tests 7 to 11).
set client_min_messages = warning;
create function t.fnl(no text, icd text, amount numeric, more jsonb default '{}') returns text language sql stable as $$
  select t.rcv('claim', jsonb_build_object('module', 'FNL', 'claim_no', no, 'lines', jsonb_build_array(jsonb_build_object('declaration_line_id', t.dline(icd), 'amount', amount))) || more) $$;
create function t.case_id(no text) returns uuid language sql stable security definer as $$ select id from cst.quality_rejection where case_no = no $$;
create function t.refuse(no text, icd text, kg numeric, more jsonb default '{}') returns text language sql stable as $$ select t.rcv('rejection', jsonb_build_object('case_no', no, 'item_code', 'C-MAT', 'lot_no', icd || '/1',
  'rejected_qty', kg, 'reason', 'Wrong colour', 'inspected_on', current_date - 8, 'inspection_ref', 'QC-1', 'ncr_ref', 'NCR-1', 'rejected_on', current_date - 7, 'rejection_ref', 'RJ-1',
  'final_on', current_date - 6, 'final_ref', 'FR-1', 'return_ref', 'RMA-1') || more) $$;
create function t.shipped(icd text, day date default current_date - 3, ref text default 'BL-1') returns text language sql stable as $$ select format('select public.fn_rcv_departure_save(%s, %L, %L)', t.back_id(icd), day, ref) $$;
create function t.settle(no text, kind text, amount numeric, more jsonb default '{}') returns text language sql stable as $$ select t.rcv('settlement', jsonb_build_object('rejection_id', t.case_id(no), 'kind', kind, 'amount', amount, 'currency', 'EGP', 'reference', 'CN-1') || more) $$;
create function t.case_of(no text) returns jsonb language sql as $$ select c from jsonb_array_elements(public.fn_rcv_rejections() -> 'cases') c where c ->> 'case_no' = no $$;

create function t.undo_settle(note text) returns text language sql as $$ select t.rcv('settlement', jsonb_build_object('reverses_id', (select (s ->> 'id')::bigint from jsonb_array_elements(t.case_of('Q-1') -> 'settlements') s where s ->> 'reverses_id' is null limit 1), 'note', note)) $$;
create function t.lotcost(no text) returns jsonb language sql stable security definer as $$ select cst.fn_lot_cost(z.organization_uid, z.item_code, z.lot_no) from goods_services.lot z where z.lot_no = no || '/1' $$;
set role authenticated;
select t.as_person('manager');
do $$ begin perform public.fn_module_save('FNL', true); end $$;
do $$ begin
  perform t.import('H-1', 1000, 20000, '{"regime": "HOME_USE"}'); perform t.do(t.receive_no('H-1')); perform t.do(t.paid_sql('H-1', 100000));
  perform t.import('H-2', 100, 2000); perform t.do(t.receive_no('H-2')); perform t.do(t.paid_sql('H-2', 5000));
  perform t.export('HX-1', 400, 9000); perform t.do(t.used_sql(400, 'H-1/1', 'HX-1'));
  perform t.leave('HX-2', 300); perform t.leave('HX-3', 100);
end $$;

-- no drawback on a home use import, by any way
select t.ok('home use', 'goods used in an export prove no drawback on a home use import', t.pick('DRW', 'H-1') is null and (t.pick('FNL', 'H-1') ->> 'entitled')::numeric = 0, t.pick('FNL', 'H-1')::text);
select t.refused('home use', 'a drawback claim on a home use import', t.drw('HB-1', 'H-1', 100), 'only for goods that were imported under drawback');
select t.refused('home use', 'a refund for refused goods on a drawback import', t.fnl('HB-1', 'H-2', 100), 'imported for home use');
select t.refused('home use', 'a refund without refused goods', t.fnl('HB-1', 'H-1', 100), 'only 0');
select t.refused('home use', 'a released home use import becomes a drawback import', format('select public.fn_cst_declaration_save(%L)', public.fn_cst_declaration_get(t.decl('H-1')) - 'direction' || '{"regime": "DRAWBACK"}'), 'cleared for home use');
select t.refused('home use', 'one claim for drawback and refused goods together', t.rcv('claim', jsonb_build_object('module', 'DRW', 'claim_no', 'HB-9', 'lines', jsonb_build_array(jsonb_build_object('declaration_line_id', t.dline('H-2'), 'amount', 1), jsonb_build_object('declaration_line_id', t.dline('H-1'), 'amount', 1)))), 'Line 2: drawback is only');
reset role;
select t.refused('home use', 'a line written past the page', format('insert into cst.claim_line (claim_id, tenant_id, declaration_line_id, amount) select id, tenant_id, %L, 1 from cst.claim where module = ''DRW'' limit 1', t.dline('H-1')), 'only for goods that were imported under drawback');
set role authenticated;

-- the case
select t.refused('wrong input', 'a refusal without an inspection', t.refuse('Q-1', 'H-1', 300, '{"inspection_ref": " "}'), 'number of the quality inspection');
select t.refused('wrong input', 'a refusal without a reason', t.refuse('Q-1', 'H-1', 300, '{"reason": " "}'), 'why the goods were refused');
select t.refused('refused goods', 'a rejection without its report', t.refuse('Q-1', 'H-1', 300, '{"ncr_ref": ""}'), 'non-conformance report');
select t.refused('refused goods', 'a final refusal before the rejection', t.refuse('Q-1', 'H-1', 300, '{"rejected_on": "", "rejection_ref": ""}'), 'after the formal rejection');
select t.refused('refused goods', 'days in the wrong order', t.refuse('Q-1', 'H-1', 300, jsonb_build_object('rejected_on', current_date - 9)), 'must follow each other');
select t.refused('refused goods', 'an inspection before the goods came', t.refuse('Q-1', 'H-1', 300, jsonb_build_object('inspected_on', current_date - 300)), 'came in on');
select t.refused('refused goods', 'a day in the future', t.refuse('Q-1', 'H-1', 300, jsonb_build_object('final_on', current_date + 1)), 'in the future');
select t.refused('refused goods', 'a quantity of 0', t.refuse('Q-1', 'H-1', 0), 'more than 0');
select t.refused('refused goods', 'goods that were already used in products', t.refuse('Q-1', 'H-1', 601), 'Only 600 of H-1/1 can be refused');
select t.refused('refused goods', 'a lot without an import', t.refuse('Q-1', 'NO', 1), 'came with an import declaration');
reset role;
select t.breaks('record refused goods', 'manager', t.refuse('Q-1', 'H-1', 300, '{"final_on": "", "final_ref": "", "return_ref": ""}'), 'cst.quality_rejection', '{cst.quality_rejection}');
set role authenticated;
select t.refused('again', 'a second case with the same number', t.refuse('Q-1', 'H-1', 10), 'already have a case');
select t.refused('refused goods', 'the same goods in a second case', t.refuse('Q-2', 'H-1', 301), 'Only 300 of H-1/1');
select t.refused('home use', 'home use goods go back without a case', t.back('H-1', 'HX-2', 300), 'refused for their quality');
select t.refused('home use', 'or for another reason', t.back('H-1', 'HX-2', 300, jsonb_build_object('rejection_id', t.case_id('Q-1'))), 'refused for their quality');
select t.refused('home use', 'before they were refused for good', t.back('H-1', 'HX-2', 300, jsonb_build_object('reason', 'REJECTED', 'rejection_id', t.case_id('Q-1'))), 'refused for good yet');
do $$ begin perform t.do(t.refuse('Q-1', 'H-1', 300, jsonb_build_object('id', t.case_id('Q-1'), 'return_ref', ''))); end $$;
select t.refused('home use', 'without the permission to return them', t.back('H-1', 'HX-2', 300, jsonb_build_object('reason', 'REJECTED', 'rejection_id', t.case_id('Q-1'))), 'permission to return');
do $$ begin perform t.do(t.refuse('Q-1', 'H-1', 300, jsonb_build_object('id', t.case_id('Q-1')))); end $$;
select t.refused('home use', 'with the case of another lot', t.back('H-2', 'HX-3', 10, jsonb_build_object('reason', 'REJECTED', 'rejection_id', t.case_id('Q-1'))), 'for another lot');
-- a part goes back first
do $$ begin perform t.do(t.back('H-1', 'HX-2', 200, jsonb_build_object('reason', 'REJECTED', 'rejection_id', t.case_id('Q-1')))); end $$;
select t.refused('home use', 'more than was refused', t.back('H-1', 'HX-3', 101, jsonb_build_object('reason', 'REJECTED', 'rejection_id', t.case_id('Q-1'))), 'Only 100 of the refused goods of case Q-1');
select t.ok('home use', 'an export released by customs is not enough: the proof that they left is missing', (t.pick('FNL', 'H-1') ->> 'entitled')::numeric = 0 and (t.pick('FNL', 'H-1') ->> 'share_used')::numeric = 0.2, t.pick('FNL', 'H-1')::text);
select t.refused('wrong input', 'a departure without its paper', t.shipped('H-1', current_date - 3, ' '), 'number of the paper');
select t.refused('home use', 'a departure in the future', t.shipped('H-1', current_date + 1), 'in the future');
select t.refused('home use', 'a departure before the goods were taken', t.shipped('H-1', current_date - 5), 'left the stock on');
reset role;
select t.breaks('record the proof of departure', 'manager', t.shipped('H-1'), 'cst.return_departure', '{cst.return_departure}');
set role authenticated;
select t.refused('again', 'the proof twice', t.shipped('H-1'), 'already entered');
select t.ok('home use', '200 of 1,000 refused, returned and gone give back 20,000 of 100,000; the 400 in products give nothing', (t.pick('FNL', 'H-1') ->> 'entitled')::numeric = 20000, t.pick('FNL', 'H-1')::text);
select t.refused('home use', 'no claim above that', t.fnl('HB-1', 'H-1', 20000.01), 'only 20000.00 is proven');
do $$ begin perform t.do(t.fnl('HB-1', 'H-1', 20000)); end $$;
select t.ok('home use', 'the claim is apart from drawback in the figures', t.money('home_back') = 20000 and t.money('home_claimed') = 20000 and t.claim('HB-1') ->> 'module' = 'FNL', t.home('money')::text);
select t.refused('refused goods', 'the final refusal is taken out after the goods left', t.refuse('Q-1', 'H-1', 300, jsonb_build_object('id', t.case_id('Q-1'), 'final_on', '', 'final_ref', '')), 'has to stay');
select t.refused('refused goods', 'the case is made smaller than what left', t.refuse('Q-1', 'H-1', 199, jsonb_build_object('id', t.case_id('Q-1'))), '200 of these goods');
select t.refused('home use', 'what the claim stands on is not taken back', t.unback(t.back_id('H-1')), 'would ask for');

-- what the supplier does stays apart from the refund of customs
select t.refused('wrong input', 'a credit note without a number', t.settle('Q-1', 'SUPPLIER_CREDIT', 5, '{"reference": " "}'), 'number of the paper');
select t.refused('refused goods', 'an unknown kind', t.settle('Q-1', 'GIFT', 5), 'Choose what it is');
select t.refused('refused goods', 'an amount of 0', t.settle('Q-1', 'SUPPLIER_CREDIT', 0), 'above 0');
reset role;
select t.breaks('record what the supplier gave back', 'manager', t.settle('Q-1', 'SUPPLIER_CREDIT', 6000), 'cst.rejection_settlement', '{cst.rejection_settlement}');
set role authenticated;
select t.ok('refused goods', 'a credit note changes nothing at customs', (t.pick('FNL', 'H-1') ->> 'entitled')::numeric = 20000 and t.case_of('Q-1') -> 'settlements' -> 0 ->> 'kind' = 'SUPPLIER_CREDIT' and (t.case_of('Q-1') ->> 'returned')::numeric = 200 and (t.case_of('Q-1') ->> 'proven')::numeric = 200, t.case_of('Q-1')::text);
select t.refused('wrong input', 'take it back without a reason', t.undo_settle(' '), 'Enter the reason');
do $$ begin perform t.do(t.undo_settle('typed twice')); end $$;
select t.refused('again', 'take it back twice', t.undo_settle('again'), 'already taken back');

-- who may what
select t.as_person('purchaser');
select t.refused('no right', 'an internal user records refused goods', t.refuse('Q-3', 'H-2', 1), 'Only a manager');
select t.refused('no right', 'an internal user records a departure', format('select public.fn_rcv_departure_save(%s, current_date, ''X'')', t.back_id('H-1')), 'Only a manager');
select t.refused('no right', 'an internal user records a credit note', t.settle('Q-1', 'SUPPLIER_CREDIT', 1), 'Only a manager');
select t.refused('refused goods', 'an internal user reads the cases', 'select public.fn_rcv_rejections()', 'for the Logistics Manager');
select t.as_person('other_manager');
select t.ok('refused goods', 'another organization sees nothing of it', public.fn_rcv_rejections() -> 'cases' = '[]' and not exists (select 1 from cst.quality_rejection) and not exists (select 1 from cst.rejection_settlement) and not exists (select 1 from cst.return_departure));
select t.refused('refused goods', 'nor writes to it', t.settle('Q-1', 'SUPPLIER_CREDIT', 1), 'Not found|switched off');
select t.as_person('manager');
select t.refused('refused goods', 'the rows are only added to', 'delete from cst.rejection_settlement', 'permission denied');

-- landed cost: final only when nothing is missing
do $$ begin perform t.import('H-3', 100, 2000, '{"regime": "HOME_USE"}'); perform t.do(t.receive_no('H-3')); end $$;
reset role;
delete from cst.declaration_tax where line_id = t.dline('H-3');
select t.ok('landed cost', 'a cost with unknown duty is not final and says what is missing', not (t.lotcost('H-3') ->> 'final')::boolean and t.lotcost('H-3') -> 'missing' ? 'DUTY', t.lotcost('H-3')::text);
select t.ok('landed cost', 'with the duty paid nothing is missing', (t.lotcost('H-1') ->> 'final')::boolean and t.lotcost('H-1') -> 'missing' = '[]', t.lotcost('H-1')::text);
insert into goods_services.charge_type (organization_uid, charge_code, name_ar, name_en, behaviour, basis, recoverable, dutiable, effective_from, effective_to, treatment)
  values (core.tenant_org(t.id('NILE')), 'HTEST', 'اختبار', 'Test', 'APPORTIONED', 'VALUE', false, false, '2026-01-01', '2026-06-30', 'EXPENSE'), (core.tenant_org(t.id('NILE')), 'HTEST', 'اختبار', 'Test', 'APPORTIONED', 'VALUE', false, false, '2026-07-01', null, 'STOCK');
select t.ok('landed cost', 'a cost keeps the treatment of its own day', goods_services.fn_treatment(core.tenant_org(t.id('NILE')), 'HTEST', '2026-06-30') = 'EXPENSE' and goods_services.fn_treatment(core.tenant_org(t.id('NILE')), 'HTEST', '2026-07-01') = 'STOCK'
  and goods_services.fn_treatment(core.tenant_org(t.id('NILE')), 'HTEST', '2025-01-01') = 'EXPENSE' and goods_services.fn_treatment(core.tenant_org(t.id('NILE')), 'NONE', '2025-01-01') is null);
