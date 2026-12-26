-- Whole ways through the app for the scenarios of the programme V7.0 (section 41) that no single earlier file goes from end to end:
-- 1 refund for refused goods beside drawback, 2 temporary admission, 8 the two industrial authorities, 10 export support, 15 purchase to closed file.
-- docs/engineering/scenarios.json names the check of every step. Runs after 58_yearly_ways.sql and uses its product Z-FG.
set client_min_messages = warning;
insert into goods_services.goods_services (organization_uid, item_code, description, type_code, base_uom, status, is_manufacturable)
  select g.organization_uid, x.code, x.name, g.type_code, g.base_uom, 'DRAFT', true from goods_services.goods_services g, (values ('W-FG1', 'Product whose figures ended'), ('W-FG2', 'Product with valid figures'), ('W-MAT', 'Second material')) x (code, name) where g.item_code = 'C-MAT' on conflict do nothing;
-- everything that is owed and secured, line by line: export support must not move any of it
create function t.duties() returns text language sql stable security definer as $$ select md5(string_agg(x, '|' order by x)) from (select o::text as x from cst.fn_obligations(t.id('NILE')) o union all select g::text from cst.fn_guarantees(t.id('NILE')) g) y $$;
create function t.without(what text) returns text language sql stable as $$ select string_agg(m ->> 'kind' || ' ' || trim_scale((m ->> 'qty')::numeric), ', ') from jsonb_array_elements(public.fn_tower_home() -> 'missing') m where m ->> 'what' = without.what $$;
create function t.settled_claim(no text, asked numeric, given numeric, received numeric) returns void language plpgsql as $$ begin
  perform t.do(t.step(no, 'REVIEW')); perform t.as_person('approver'); perform t.do(t.step(no, 'APPROVE', '{"note": "Read by our lawyer"}')); perform t.as_person('manager');
  perform t.allow(t.claim_id(no)); perform t.do(t.step(no, 'SUBMIT', '{"reference": "W-S"}')); perform t.do(t.step(no, 'DECIDE', jsonb_build_object('amount', given, 'reference', 'W-D') || case when asked > given then jsonb_build_object('rejected', asked - given) else '{}' end));
  perform t.do(t.step(no, 'RECEIVE', jsonb_build_object('amount', received, 'reference', 'W-B'))); end $$;
create function t.order_sql(no text, code text, qty numeric) returns text language sql stable as $$ select format('select public.fn_save_orders(''PO'', %L)', jsonb_build_array(jsonb_build_object('order_no', no, 'order_date', current_date - 60, 'approved_on', current_date - 59, 'approval_ref', 'ERP-' || no, 'currency', 'EGP', 'stakeholder_id', t.id('DELTA'),
  'lines', jsonb_build_array(jsonb_build_object('line_no', 1, 'item_code', code, 'description_en', 'Goods', 'uom', 'KG', 'qty', qty, 'unit_price', 10))))) $$;
create function t.w_line(k text) returns jsonb language sql stable as $$ select l from jsonb_array_elements(public.fn_order_progress(t.id(k)) -> 'lines') l limit 1 $$;

create function t.freight(icd text, item text) returns numeric language sql stable security definer as $$ select sum((c ->> 'actual')::numeric) from goods_services.lot z cross join jsonb_array_elements(cst.fn_lot_cost(z.organization_uid, z.item_code, z.lot_no) -> 'charges') c
  where z.declaration_line_id in (select l.id from cst.declaration_line l where l.declaration_id = t.decl(icd)) and z.item_code = item and c ->> 'charge_code' = 'QUOTED' $$;

select t.as_person('manager');
-- ---------- scenario 1: refused goods of a final import, beside a drawback import ----------
do $$ begin
  perform t.owed('WF-1', 1000, 100000, 140000, '{}', true); perform t.owed('WF-2', 1000, 100000, 140000, '{"regime": "DRAWBACK"}', true);
end $$;
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(t.paid_sql(x, 100000)) from unnest('{WF-1,WF-2}'::text[]) x; perform t.do(t.receive_no(x)) from unnest('{WF-1,WF-2}'::text[]) x;
  perform t.export('WF-X2', 400, 200000); perform t.do(t.used_sql(400, 'WF-2/1', 'WF-X2')); end $$;
select t.refused('V7.0', 'scenario 1: duty of a final import goes into no drawback claim', t.drw('WF-D', 'WF-1', 1), 'imported under drawback');
do $$ begin perform t.do(t.refuse('WF-R', 'WF-1', 300)); perform t.leave('WF-X1', 300); perform t.do(t.back('WF-1', 'WF-X1', 300, jsonb_build_object('reason', 'REJECTED', 'rejection_id', t.case_id('WF-R')))); perform t.do(t.shipped('WF-1')); end $$;
select t.ok('V7.0', 'scenario 1: 300 of 1,000 refused and gone give back 30,000, and the drawback import beside it 40,000', (t.pick('FNL', 'WF-1') ->> 'entitled')::numeric = 30000 and (t.pick('DRW', 'WF-2') ->> 'entitled')::numeric = 40000, concat_ws(' ', t.pick('FNL', 'WF-1'), t.pick('DRW', 'WF-2')));
do $$ begin perform t.do(t.fnl('WF-C', 'WF-1', 30000)); perform t.settled_claim('WF-C', 30000, 30000, 30000); perform t.do(t.step('WF-C', 'CLOSE')); end $$;
select t.ok('V7.0', 'scenario 1: the refund is sent, granted, received and closed, as a claim of its own', t.claim('WF-C') @> '{"module": "FNL", "status": "CLOSED"}' and (t.claim('WF-C') ->> 'received')::numeric = 30000, t.claim('WF-C')::text);
select t.refused('V7.0', 'scenario 1: and the same goods give nothing back twice', t.fnl('WF-C2', 'WF-1', 1), 'only|already|proven');
select t.ok('V7.0', 'scenario 1: the drawback beside it is still whole', (t.pick('DRW', 'WF-2') ->> 'entitled')::numeric = 40000 and t.pick('FNL', 'WF-2') is null);

-- ---------- scenario 2: temporary admission, and new figures in the middle of a year (scenario 8) ----------
do $$ begin perform t.do(t.year_sql('2021', '2021-01-01', '2021-12-31'));
  execute t.declaration_sql('WT-1', jsonb_build_object('acid_no', '1234567890123456789', 'regime', 'TEMP_ADMISSION', 'currency', 'EGP', 'fx_rate', 1, 'status', 'RELEASED', 'lodged_at', '2021-01-10', 'released_at', '2021-01-15',
    'lines', jsonb_build_array(jsonb_build_object('item_code', 'C-MAT', 'hs_code', '110100', 'quantity', 1000, 'uom', 'KG', 'customs_value', 300000, 'origin_country', 'EG'))));
  perform t.do(t.lg('WG-1', 30000, '{"covers": ["DUTY"], "scheme": "TAD", "issued_on": "2021-01-01"}')); perform t.do(t.gmove('WG-1', 'USE', jsonb_build_object('amount', t.on('WT-1', 'suspended'), 'component', 'DUTY', 'declaration_id', t.decl('WT-1')))); perform t.do(t.receive_no('WT-1')); end $$;
select t.ok('V7.0', 'scenario 2: 30,000 are suspended, and the guarantee holds as much', t.on('WT-1', 'suspended') = 30000 and t.lg_now('WG-1', 'used') = 30000 and t.balance('WT-1') = 1000, t.o('WT-1')::text);
-- 440 kg for 400 before the new figures, 212 kg for 200 after them
do $$ begin perform t.zone_make('WO-1', 400, 440, 'WT-1/1', '2021-05-31'); perform t.do(format('select public.fn_fyr_report_make(%L)', t.yr('2021'))); end $$;
select t.ok('V7.0', 'scenario 2: 440 kg were used and 420 accepted: 20 too much', (t.found_in('2021', 'WT-1') ->> 'qty')::numeric = 20 and (t.found_in('2021', 'WT-1') ->> 'duty')::numeric = 600, t.found_in('2021', 'WT-1')::text);
do $$ begin perform t.do(t.figures('ZF-IC2', 'ACCEPTED', jsonb_build_array(t.line('C-MAT', 1, 'NET', '[{"code": "CUTTING", "pct": 2}]')), jsonb_build_object('item_code', 'Z-FG', 'valid_from', '2021-07-01', 'source_id', t.norm_id('ZF-ASK'), 'document_no', 'ICA-Z2', 'document_on', '2021-06-20')));
  perform t.do(t.doc_send('ZF-IC2') || ' returning 1'); perform t.do(t.doc('ZF-IC2', 'DECISION')); perform t.as_person('approver'); perform t.do(t.nstep('ZF-IC2', 'APPROVE')); perform t.as_person('manager');
  perform t.do(format('select public.fn_fyr_report_make(%L, ''More was made'')', t.yr('2021'))); end $$;
select t.ok('V7.0', 'scenario 8: new accepted figures from July change nothing of what was made in May', (t.found_in('2021', 'WT-1') ->> 'qty')::numeric = 20, t.found_in('2021', 'WT-1')::text);
do $$ begin perform t.zone_make('WO-2', 200, 212, 'WT-1/1', '2021-08-31'); perform t.zone_export('WT-X', 500, 'WT-1/1', '2021-10-05'); perform t.do(format('select public.fn_fyr_report_make(%L, ''More was made'')', t.yr('2021'))); end $$;
select t.ok('V7.0', 'scenario 8: what was made in August stands on the new ones: 8 too much of 212, together 28', (t.found_in('2021', 'WT-1') ->> 'qty')::numeric = 28 and (t.found_in('2021', 'WT-1') ->> 'duty')::numeric = 840, t.found_in('2021', 'WT-1')::text);
select t.ok('V7.0', 'scenario 2: 500 of 600 products left: half of the duty is discharged, half stays suspended, 500 kg are still here', t.on('WT-1', 'discharged') = 15000 and t.on('WT-1', 'suspended') = 15000 and t.balance('WT-1') = 500, t.o('WT-1')::text);
do $$ begin perform t.do(t.stl_sql('WS-1', 'WT-1', null, jsonb_build_object('report_id', (t.rep('2021')).id, 'required_on', '2022-01-10', 'counts_until', '2022-01-10'))); perform t.assessed_as_worked_out('WS-1'); end $$;
select t.ok('V7.0', 'scenario 2: the excess is due: 840 and 12 months of 1.5 % with its VAT; the rest stays suspended', t.on('WT-1', 'payable') = 840 and t.on('WT-1', 'payable', 'MONTHLY_CHARGE') = 151.2 and t.on('WT-1', 'payable', 'VAT_ON_MONTHLY_CHARGE') = 21.17 and t.on('WT-1', 'suspended') = 14160, t.o('WT-1')::text);
do $$ begin perform t.do(t.spay('WS-1', 'WR-1', jsonb_build_object('duty', t.on('WT-1', 'payable'), 'charge', t.on('WT-1', 'payable', 'MONTHLY_CHARGE'), 'vat', t.on('WT-1', 'payable', 'VAT_ON_MONTHLY_CHARGE'), 'other_vat', t.on('WT-1', 'payable', 'VAT')))); end $$;
select t.refused('V7.0', 'scenario 2: the guarantee gives back no more than is discharged and paid', t.gmove('WG-1', 'RELEASE', jsonb_build_object('amount', 30001, 'component', 'DUTY', 'reference', 'WGX', 'declaration_id', t.decl('WT-1'))), 'Only 30000');
do $$ begin perform t.do(t.gmove('WG-1', 'RELEASE', jsonb_build_object('amount', t.on('WT-1', 'assessed') - t.on('WT-1', 'suspended'), 'component', 'DUTY', 'reference', 'WGR', 'declaration_id', t.decl('WT-1')))); perform t.given('WG-1'); end $$;
select t.ok('V7.0', 'scenario 2: 15,840 are given back, 14,160 still secure what is suspended', t.lg_now('WG-1', 'used') = 14160 and t.on('WT-1', 'suspended') = 14160 and t.sview('WS-1') ->> 'paid' = 'PAID', t.gua('WG-1')::text);

-- ---------- scenario 8: an approval of one authority says nothing about the other ----------
do $$ declare o record; begin
  perform t.import(x, 100, 1000, '{"regime": "TEMP_ADMISSION"}') from unnest('{WI-1,WI-2}'::text[]) x; perform t.do(t.receive_no(x)) from unnest('{WI-1,WI-2}'::text[]) x;
  perform t.do(t.need_sql('WN-1', 'APPROVED', '[{"item_code": "C-MAT", "category": "RAW_MATERIAL", "qty": 100}]', jsonb_build_object('document_no', 'DEC-W', 'document_on', current_date - 40, 'first_day', current_date - 40, 'last_day', current_date + 90)));
  perform t.do(t.ida_file(t.need('WN-1')) || ' returning 1'); perform t.do(t.ida_paper('IDA_NEED', t.need('WN-1'))); perform t.as_person('approver'); perform t.do(t.need_step('WN-1', 'APPROVE')); perform t.as_person('manager');
  perform t.do(t.take_sql('WN-1', 100, 'WPO-1', jsonb_build_object('day', current_date - 30))); perform t.do(t.take_step('WPO-1', 'SHIP', jsonb_build_object('day', current_date - 25))); end $$;
select t.ok('V7.0', 'scenario 8: before the approval is used for them, both imports stand without one', t.without('WI-1 / 1') = 'NO_IDA 100' and t.without('WI-2 / 1') = 'NO_IDA 100', concat_ws(' ', t.without('WI-1 / 1'), t.without('WI-2 / 1')));
do $$ begin perform t.do(t.take_step('WPO-1', 'DECLARE', jsonb_build_object('declaration_line_id', t.dline('WI-1'), 'day', current_date - 10))); end $$;
reset role;
select t.accept('W-A1', 'W-FG1', 1.05, current_date - 400, current_date - 30); select t.accept('W-A2', 'W-FG2', 1.05, current_date - 400, null);
set role authenticated;
select t.as_person('manager');
do $$ declare o record; begin for o in select * from (values ('WM-1', 'W-FG1', 'WI-1/1'), ('WM-2', 'W-FG2', 'WI-2/1')) v (no, product, lot) loop
  perform t.do(t.mo_sql(o.no, jsonb_build_object('item_code', o.product, 'planned', 40, 'started_on', current_date - 8))); perform t.do(t.mv(o.no, 'ISSUE', 42, jsonb_build_object('item_code', 'C-MAT', 'lot_no', o.lot, 'moved_on', current_date - 6))); end loop; end $$;
select t.ok('V7.0', 'scenario 8: the import is approved, but the figures of its product have ended: the production is named, the import is not', t.without('WM-1') = 'NO_ICA 40' and t.without('WI-1 / 1') is null, concat_ws(' ', t.without('WM-1'), t.without('WI-1 / 1')));
select t.ok('V7.0', 'scenario 8: the figures are valid, but the import has no approval: the import is named, the production is not', t.without('WM-2') is null and t.without('WI-2 / 1') = 'NO_IDA 100', concat_ws(' ', t.without('WM-2'), t.without('WI-2 / 1')));

-- ---------- scenario 9: the origin of a material is corrected ----------
do $$ begin perform t.import('WO-D', 100, 100, jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('item_code', 'C-MAT', 'hs_code', '110100', 'quantity', 100, 'uom', 'KG', 'customs_value', 100, 'origin_country', 'DE'))));
  perform t.do(t.receive_no('WO-D')); perform t.export('WO-X', 100, 200); perform t.do(t.used_sql(100, 'WO-D/1', 'WO-X')); end $$;
create temp table before as select t.under('WO-X', 'T-TIGHT') ->> 'state' as state;
reset role;
select goods_services.correct_lot_origin(core.tenant_org(t.id('NILE')), 'C-MAT', 'WO-D/1', 'EG', 'SUPPLIER_DECLARATION', 'SD-77', 'The supplier corrected its declaration');
set role authenticated;
select t.as_person('manager');
select t.ok('V7.0', 'scenario 9: the material turns out to be local: the same goods now meet the tight agreement', (select state = 'NOT_QUALIFIED' from before) and t.under('WO-X', 'T-TIGHT') ->> 'state' = 'QUALIFIED', t.under('WO-X', 'T-TIGHT')::text);
reset role;
select t.ok('V7.0', 'scenario 9: and what was written before stays with the reason', (select h.old_origin ->> 'origin_country' = 'DE' and h.new_origin ->> 'origin_country' = 'EG' and h.reason is not null from goods_services.lot_origin_history h where h.lot_no = 'WO-D/1'));
set role authenticated;
select t.as_person('manager');

-- ---------- scenario 10: export support moves no duty and no guarantee ----------
do $$ begin perform t.export('WE-X', 100, 20000); create temp table was as select t.duties() as d; end $$;
select t.refused('V7.0', 'scenario 10: no support without its programme', t.edf('WE-1', 'WE-X', 1000000, 10, '{"programme": " "}'), 'support programme');
do $$ begin perform t.do(t.edf('WE-1', 'WE-X', 1000000, 10)); perform t.settled_claim('WE-1', 100000, 60000, 25000); end $$;
select t.ok('V7.0', 'scenario 10: 100,000 claimed, 60,000 granted, 25,000 received: 35,000 are still to come', t.claim('WE-1') ->> 'claimed' = '100000.00' and (t.claim('WE-1') ->> 'approved')::numeric - (t.claim('WE-1') ->> 'received')::numeric = 35000 and (t.claim('WE-1') ->> 'rejected')::numeric = 40000, t.claim('WE-1')::text);
select t.refused('V7.0', 'scenario 10: more than that is not received', t.step('WE-1', 'RECEIVE', '{"amount": 35001, "reference": "W-B2"}'), 'Only 35000.00');
select t.ok('V7.0', 'scenario 10: what is owed to customs and what is secured did not move', t.duties() = (select d from was), t.duties());

-- ---------- scenario 15: two orders, one shipment, and its file closed at the end ----------
do $$ begin
  perform t.keep('WP-1', ((t.do(t.order_sql('WP-1', 'C-MAT', 100)))::jsonb #>> '{saved,0,id}')::uuid); perform t.keep('WP-2', ((t.do(t.order_sql('WP-2', 'W-MAT', 50)))::jsonb #>> '{saved,0,id}')::uuid);
  perform t.class('W-MAT', 'RAW'); perform t.trust('WP-1'); perform t.trust('WP-2'); perform t.ship('WP-S'); perform t.do(format('select public.fn_order_ship(%L, %L, %s)', t.w_line(o) ->> 'id', t.id('WP-S'), q)) from (values ('WP-1', 90), ('WP-2', 50)) v (o, q);
  perform t.import('WP-D', 0, 0, jsonb_build_object('regime', 'HOME_USE', 'currency', 'EGP', 'fx_rate', 1, 'status', 'LODGED', 'released_at', null, 'lines', jsonb_build_array(
    jsonb_build_object('item_code', 'C-MAT', 'hs_code', '110100', 'quantity', 84, 'uom', 'KG', 'customs_value', 840, 'origin_country', 'EG'), jsonb_build_object('item_code', 'W-MAT', 'hs_code', '110100', 'quantity', 50, 'uom', 'KG', 'customs_value', 500, 'origin_country', 'EG')))); end $$;
reset role;
update cst.declaration set shipment_id = t.id('WP-S') where declaration_no = 'WP-D';
set role authenticated;
select t.ok('V7.0', 'scenario 15: two orders travel in one shipment, 10 of the first are not sent yet', (t.w_line('WP-1') ->> 'to_ship')::numeric = 10 and (t.w_line('WP-2') ->> 'to_ship')::numeric = 0 and t.file_open('WP-S') = 'PROCESS DECLARATIONS', concat_ws(' ', t.file_open('WP-S'), t.w_line('WP-1')));
do $$ begin execute format('select public.fn_cst_declaration_save(%L)', public.fn_cst_declaration_get(t.decl('WP-D')) || jsonb_build_object('status', 'RELEASED', 'released_at', current_date - 10)); perform t.do(t.receive_no('WP-D')); end $$;
select t.ok('V7.0', 'scenario 15: 84 of 90 came: 6 are short; the other order is whole', (t.w_line('WP-1') ->> 'received')::numeric = 84 and (t.w_line('WP-1') ->> 'short')::numeric = 6 and (t.w_line('WP-2') ->> 'short')::numeric = 0, concat_ws(' ', t.w_line('WP-1'), t.w_line('WP-2')));
do $$ begin perform t.do(t.refuse('WP-R', 'WP-D', 4, '{"final_on": "", "final_ref": "", "return_ref": ""}')); perform t.keep('WP-P', t.do(t.price('CONSIGNMENT', 500, jsonb_build_object('valid_from', current_date - 90)))::uuid);
  perform t.do(t.bill_sql('WP-B1', 500, jsonb_build_object('price_id', t.id('WP-P'), 'consignment', 'WP-D'))); perform t.do(t.bill_sql('WP-B2', 80, jsonb_build_object('price_id', t.id('WP-P'), 'consignment', 'WP-D'))); end $$;
reset role;
with v as (insert into ops.commercial_invoice (tenant_id, direction, invoice_no, purchase_order_id) values (t.id('NILE'), 'PURCHASE', 'WP-INV', t.id('WP-1')) returning id)
insert into ops.commercial_invoice_line (invoice_id, tenant_id, line_no, purchase_order_line_id, item_code, quantity, uom) select v.id, t.id('NILE'), 1, (t.w_line('WP-1') ->> 'id')::uuid, 'C-MAT', 103, 'KG' from v;
set role authenticated;
select t.ok('V7.0', 'scenario 15: the supplier billed 103 of 100, the carrier 80 above the contract', (t.w_line('WP-1') ->> 'billed_too_much')::numeric = 3 and (t.bill('WP-B1')).status = 'MATCHED' and (t.bill('WP-B2')).status = 'DIFFERS', t.w_line('WP-1')::text);
select t.refused('V7.0', 'scenario 15: the file stays open for the bill, the refused goods and the process', t.file_sql('WP-S', true), 'Still open');
select t.ok('V7.0', 'scenario 15: and it names them', t.file_open('WP-S') = 'PROCESS BILLS REFUSED_GOODS', t.file_open('WP-S'));
do $$ begin perform t.as_person('approver'); perform t.do(t.bill_step('WP-B2', 'DISPUTE')); perform t.do(t.bill_step('WP-B2', 'SETTLE', '{"note": "Half of it", "reference": "WP-CN", "agreed": 40}')); perform t.as_person('manager');
  perform t.do(t.refuse('WP-R', 'WP-D', 4, jsonb_build_object('id', t.case_id('WP-R')))); end $$;
reset role;
update public.shipments set status = 'COMPLETED' where id = t.id('WP-S');
set role authenticated;
select t.ok('V7.0', 'scenario 15: the 540 of freight that were accepted are in the cost of the two lots, by their value', t.freight('WP-D', 'C-MAT') = 338.50 and t.freight('WP-D', 'W-MAT') = 201.50, concat_ws(' ', t.freight('WP-D', 'C-MAT'), t.freight('WP-D', 'W-MAT')));
do $$ begin perform t.do(t.file_sql('WP-S', true)); end $$;
select t.ok('V7.0', 'scenario 15: with nothing open the file is closed', (public.fn_shipment_file(t.id('WP-S')) ->> 'closed')::boolean);
reset role;

-- ---------- one import line asked for alone is owed the same as in the list of all ----------
select t.ok('obligations', 'an import line alone is owed exactly what the list of all lines says', count(*) > 100 and count(*) filter (where to_jsonb(a) is distinct from (select to_jsonb(o) from cst.fn_obligations(t.id('NILE'), a.line_id) o where o.component = a.component)) = 0, count(*)::text)
from cst.fn_obligations(t.id('NILE')) a;
