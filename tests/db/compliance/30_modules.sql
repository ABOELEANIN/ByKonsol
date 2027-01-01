-- One demonstration for each of the twelve modules: the reference cases of section 40A.5, from an approved order to the figure on the screen.
-- Every expected amount is written down from the requirement and worked out by hand; none is asked from the app.
create function qa.module_world() returns void language plpgsql as $$ declare v jsonb; begin
  perform qa.year_world();
  -- made-up rules: the programmes, the way back of refused goods, the charge for machines
  perform qa.ref($s$
    insert into goods_services.entitlement_scheme (scheme_code, kind, name_ar, refund_pct, period_months, max_extension_months, effective_from) select v.* from (values ('EG-DRW', 'DRAWBACK', 'رد الرسوم', 100, 18, null::integer, '2018-01-01'::date), ('EG-TAD', 'TEMPORARY_ADMISSION', 'سماح مؤقت', null, 18, 12, '2018-01-01')) v (c, k, n, r, p, x, f)
      where not exists (select 1 from goods_services.entitlement_scheme e where e.scheme_code = v.c);
    delete from cst.refused_goods_rule; insert into cst.refused_goods_rule (country_code, refund_pct, return_months, effective_from, basis) values ('EG', 100, 12, '2018-01-01', 'Synthetic rule');
    delete from cst.machine_rule;
    with s as (insert into cst.reg_source (module, jurisdiction, authority, regulation, article, says) values ('TMP', 'EG', 'Customs', 'Synthetic rule for machines', '34', '2 % for each started month, 20 % a year at most') returning id)
      insert into cst.machine_rule (jurisdiction, kind, month_pct, year_pct, source_id, effective_from) select 'EG', 'GENERAL', 2, 20, id, '2018-01-01' from s$s$);
  v := qa.do('manager', format('select public.fn_recipe_save(%L, %L)', qa.id('A'), jsonb_build_object('item_code', 'Z-FG', 'effective_from', current_date - 400, 'lines', jsonb_build_array(jsonb_build_object('component_code', 'C-MAT', 'qty', 1)))))::jsonb;
  perform qa.do('manager', format('select public.fn_recipe_status(%L, %s, ''APPROVE'')', qa.id('A'), v ->> 'recipe_id'));
end $$;
/** Goods that came in: approved order, shipment, declaration released by customs, stock. Values are in EGP. */
create function qa.imp(p_no text, p_regime text, p_kg numeric, p_worth numeric, p_more jsonb default '{}', p_line jsonb default '{}', p_day date default current_date - 20, p_receive boolean default true) returns void language plpgsql as $$ begin
  perform qa.order('PO', 'PO-' || p_no, jsonb_build_array(qa.line(1, 'C-MAT', p_kg)), jsonb_build_object('order_date', p_day - 40, 'approved_on', p_day - 35));
  perform qa.ship('IN-' || p_no, 'FIN', qa.take('PO-' || p_no, p_kg));
  perform qa.do('manager', qa.icd_sql(p_no, 'IN-' || p_no, jsonb_build_array(qa.dline('C-MAT', p_kg, jsonb_build_object('customs_value', p_worth) || p_line)), jsonb_build_object('regime', p_regime, 'currency', 'EGP', 'fx_rate', 1, 'status', 'RELEASED', 'lodged_at', p_day, 'released_at', p_day + 5) || p_more));
  if p_receive then perform qa.do('manager', format('select public.fn_cmp_icd_receive(null, %L, ''WH1'')', qa.decl(p_no))); end if; end $$;
/** Products that went out: approved order, shipment, declaration */
create function qa.exp(p_no text, p_kg numeric, p_worth numeric default 100000, p_more jsonb default '{}', p_day date default current_date - 3) returns void language plpgsql as $$ begin
  perform qa.order('SO', 'SO-' || p_no, jsonb_build_array(qa.line(1, 'Z-FG', p_kg)), jsonb_build_object('order_date', p_day - 40, 'approved_on', p_day - 35));
  perform qa.ship('OUT-' || p_no, 'FOU', qa.take('SO-' || p_no, p_kg));
  perform qa.do('manager', qa.ecd_sql(p_no, 'OUT-' || p_no, jsonb_build_array(qa.dline('Z-FG', p_kg, jsonb_build_object('customs_value', p_worth))), jsonb_build_object('currency', 'EGP', 'fx_rate', 1, 'status', 'RELEASED', 'lodged_at', p_day, 'released_at', p_day) || p_more)); end $$;
create function qa.used_sql(p_kg numeric, p_lot text, p_export text) returns text language sql stable as $$
  select format('select public.fn_export_consumption_build(null, ''Z-FG'', %s, ''{}'', current_date - 3, ''{}'', null, %L, null, true, %L)', p_kg, qa.dl(p_export), jsonb_build_object('C-MAT', jsonb_build_array(p_lot))) $$;
create function qa.rcv_sql(fn text, p jsonb) returns text language sql stable as $$ select qa.rpc('fn_rcv_' || fn || '_save', p::text) $$;
create function qa.paid_sql(p_no text, p_amount numeric) returns text language sql stable as $$
  select qa.rcv_sql('payment', jsonb_build_object('declaration_id', qa.decl(p_no), 'paid_on', current_date - 10, 'payment_ref', 'R-' || p_no, 'lines', jsonb_build_array(jsonb_build_object('line_id', qa.dl(p_no), 'amount', p_amount)))) $$;
create function qa.rcv(p_kind text, p_no text) returns jsonb language plpgsql as $$ begin return qa.do('manager', format('select c from jsonb_array_elements(public.fn_rcv_lines(%L)) c where c ->> ''declaration_no'' = %L limit 1', p_kind, p_no))::jsonb; end $$;
create function qa.claim_sql(p_module text, p_no text, p_import text, p_amount numeric, p_more jsonb default '{}') returns text language sql stable as $$
  select qa.rcv_sql('claim', jsonb_build_object('module', p_module, 'claim_no', p_no, 'lines', jsonb_build_array(jsonb_build_object('declaration_line_id', qa.dl(p_import), 'amount', p_amount))) || p_more) $$;
create function qa.claim(p_no text) returns jsonb language plpgsql as $$ begin return qa.do('manager', format('select c from jsonb_array_elements(public.fn_rcv_home() -> ''claims'') c where c ->> ''claim_no'' = %L', p_no))::jsonb; end $$;
create function qa.claim_step(k text, p_no text, p_action text, p_more jsonb default '{}') returns void language plpgsql as $$ begin perform qa.do(k, qa.rcv_sql('claim_event', jsonb_build_object('claim_id', qa.find('claim', 'claim_no', p_no), 'action', p_action) || p_more)); end $$;
create function qa.balance(p_no text) returns numeric language sql stable security definer as $$ select b.balance_qty from goods_services.custody_balance b where b.declaration_line_id = qa.dl(p_no) $$;
/** A rule that no official source confirms: the exception that a second person approved with its paper */
create function qa.exception(p_about uuid, p_no text) returns void language plpgsql as $$ declare e uuid; begin
  if not exists (select 1 from cst.fn_unconfirmed(qa.id('A')) u where u.about_id = p_about) then return; end if;
  e := qa.call_as('manager', 'fn_exc_save', jsonb_build_object('exception_no', p_no, 'legal_basis', 'Synthetic rule of the example', 'reason', 'No official source is on record for it', 'valid_until', current_date + 10, 'records', jsonb_build_array(p_about)))::uuid;
  perform qa.paper('manager', 'RULE_EXCEPTION', e); perform qa.call_as('second', 'fn_exc_step', jsonb_build_object('id', e, 'action', 'APPROVE')); end $$;
/** A claim from its draft to the authority: one person prepares, a second one approves */
create function qa.claim_go(p_no text) returns void language plpgsql as $$ begin
  perform qa.claim_step('manager', p_no, 'REVIEW'); perform qa.claim_step('second', p_no, 'APPROVE', '{"note": "Synthetic rule read"}'); perform qa.exception(qa.find('claim', 'claim_no', p_no), 'EX-' || p_no);
  perform qa.claim_step('manager', p_no, 'SUBMIT', '{"reference": "LETTER"}'); end $$;
create function qa.refused_sql(p_no text, p_import text, p_kg numeric, p_more jsonb default '{}') returns text language sql stable as $$
  select qa.rcv_sql('rejection', jsonb_build_object('case_no', p_no, 'item_code', 'C-MAT', 'lot_no', p_import || '/1', 'rejected_qty', p_kg, 'reason', 'Wrong colour', 'inspected_on', current_date - 8, 'inspection_ref', 'QC-1', 'ncr_ref', 'NCR-1',
    'rejected_on', current_date - 7, 'rejection_ref', 'RJ-1', 'final_on', current_date - 6, 'final_ref', 'FR-1', 'return_ref', 'RMA-1') || p_more) $$;
create function qa.case_id(p_no text) returns uuid language sql stable security definer as $$ select id from cst.quality_rejection where case_no = p_no and tenant_id = qa.id('A') $$;
create function qa.taxes(p_no text) returns jsonb language sql stable security definer as $$ select jsonb_object_agg(lower(x.tax_type), x.amount) from cst.declaration_tax x where x.line_id = qa.dl(p_no) $$;

create function qa.m_fnl(p_id text) returns void language plpgsql as $$ declare v_orders bigint; v_back jsonb; begin
  perform qa.module_world(); perform qa.imp('QF-1', 'HOME_USE', 1000, 1000000);
  if p_id = 'M-FNL-1' then
    perform qa.see('Read the taxes of an import worth 1,000,000 at 10 % duty and 14 % VAT', '{"duty": 100000, "vat": 154000}', qa.taxes('QF-1'));
    perform qa.accept('manager', 'Record the customs receipt', qa.paid_sql('QF-1', 100000), $s$select jsonb_build_object('paid', x.paid_amount) from cst.declaration_tax x where x.line_id = qa.dl('QF-1') and x.tax_type = 'DUTY'$s$, '{"paid": 100000}');
    return;
  end if;
  perform qa.do('manager', qa.paid_sql('QF-1', 100000));
  if p_id = 'M-FNL-2' then
    perform qa.exp('QFX-1', 400); perform qa.do('manager', qa.used_sql(400, 'QF-1/1', 'QFX-1'));
    perform qa.see('What 400 kg used in exported products give back of a home use import', '{"entitled": 0}', qa.rcv('FNL', 'QF-1'));
    perform qa.refuse('manager', 'Claim drawback for goods imported for home use', qa.claim_sql('DRW', 'QFC-1', 'QF-1', 40000), 'only for goods that were imported under drawback');
    perform qa.do('manager', qa.refused_sql('QFQ-1', 'QF-1', 100)); perform qa.do('manager', qa.rcv_sql('settlement', jsonb_build_object('rejection_id', qa.case_id('QFQ-1'), 'kind', 'SUPPLIER_CREDIT', 'amount', 50000, 'currency', 'EGP', 'reference', 'CN-1')));
    perform qa.see('A credit note of the supplier is no proof for customs', '{"entitled": 0}', qa.rcv('FNL', 'QF-1'));
    perform qa.refuse('manager', 'Claim the duty with the credit note of the supplier alone', qa.claim_sql('FNL', 'QFC-2', 'QF-1', 10000), 'only 0(\.00)? is proven');
  else
    perform qa.imp('QF-2', 'HOME_USE', 100, 100000); perform qa.do('manager', qa.paid_sql('QF-2', 10000)); select count(*) into v_orders from public.sales_orders;
    perform qa.do('manager', qa.refused_sql('QFQ-3', 'QF-1', 100));
    v_back := jsonb_build_object('currency', 'EGP', 'fx_rate', 1, 'status', 'RELEASED', 'lodged_at', current_date - 4, 'released_at', current_date - 4);
    perform qa.refuse('manager', 'Send back 101 kg when 100 kg were refused', qa.ecd_sql('QFR-0', null, jsonb_build_array(qa.dline('C-MAT', 101, jsonb_build_object('sources', jsonb_build_array(jsonb_build_object('rejection_id', qa.case_id('QFQ-3'), 'qty', 101))))), v_back), 'only 100 of the refused goods');
    perform qa.accept('manager', 'Declare the way back of the 100 kg, from the case of their refusal', qa.ecd_sql('QFR-1', null, jsonb_build_array(qa.dline('C-MAT', 100, jsonb_build_object('customs_value', 100000, 'sources', jsonb_build_array(jsonb_build_object('rejection_id', qa.case_id('QFQ-3'), 'qty', 100))))), v_back),
      qa.read_decl('QFR-1'), '{"status": "RELEASED", "quantity": 100}');
    v_back := jsonb_build_object('item_code', 'C-MAT', 'lot_no', 'QF-1/1', 'declaration_line_id', qa.dl('QFR-1'), 'qty', 100, 'reason', 'REJECTED', 'checked_on', current_date - 5, 'check_ref', 'CHECK-1', 'released_on', current_date - 4, 'rejection_id', qa.case_id('QFQ-3'));
    perform qa.refuse('manager', 'Take the goods from another lot than the refused one', qa.rcv_sql('return', v_back || '{"lot_no": "QF-2/1"}'), 'for another lot');
    perform qa.do('manager', qa.rcv_sql('return', v_back));
    perform qa.see('Until the paper of the departure is there, nothing is proven', '{"entitled": 0}', qa.rcv('FNL', 'QF-1'));
    perform qa.do('manager', format('select public.fn_rcv_departure_save(%s, %L, ''BL-1'')', (select max(x.release_id) from cst.return_export x), current_date - 3));
    perform qa.see('100 of 1,000 kg refused, sent back and gone: a tenth of the duty of 100,000', '{"entitled": 10000}', qa.rcv('FNL', 'QF-1'));
    perform qa.see('The way back made no sales order', '{"made": 0}', jsonb_build_object('made', (select count(*) from public.sales_orders) - v_orders));
    perform qa.see('From the export line back to import, shipment and purchase order', '{"import": "QF-1", "order": "PO-QF-1"}', (select jsonb_build_object('import', d.declaration_no, 'order', o.order_no) from cst.return_export x join goods_services.custody_release r on r.release_id = x.release_id
      join goods_services.lot z on z.organization_uid = r.organization_uid and z.item_code = r.item_code and z.lot_no = r.lot_no join cst.declaration_line l on l.id = z.declaration_line_id join cst.declaration d on d.id = l.declaration_id
      join ops.shipment_line s on s.shipment_id = d.shipment_id join public.purchase_order_lines p on p.id = s.po_line_id join public.purchase_orders o on o.id = p.order_id where x.declaration_line_id = qa.dl('QFR-1')));
  end if; end $$;

create function qa.m_drw(p_id text) returns void language plpgsql as $$ begin
  perform qa.module_world(); perform qa.imp('QD-1', 'DRAWBACK', 1000, 1000000); perform qa.do('manager', qa.paid_sql('QD-1', 100000)); perform qa.exp('QDX-1', 600); perform qa.do('manager', qa.used_sql(600, 'QD-1/1', 'QDX-1'));
  if p_id = 'M-DRW-1' then
    perform qa.see('600 of 1,000 kg were exported in products: 60 % of 100,000', '{"entitled": 60000}', qa.rcv('DRW', 'QD-1'));
    perform qa.see('400 kg stay in custody', '{"left_kg": 400}', jsonb_build_object('left_kg', qa.balance('QD-1')));
    perform qa.refuse('manager', 'Claim one cent more than is proven', qa.claim_sql('DRW', 'QDC-1', 'QD-1', 60000.01), 'only 60000.00 is proven');
    perform qa.accept('manager', 'Claim 60,000', qa.claim_sql('DRW', 'QDC-1', 'QD-1', 60000), $s$select jsonb_build_object('claimed', sum(l.amount)) from cst.claim_line l join cst.claim c on c.id = l.claim_id where c.claim_no = 'QDC-1'$s$, '{"claimed": 60000}');
    perform qa.refuse('manager', 'Claim the same duty a second time', qa.claim_sql('DRW', 'QDC-2', 'QD-1', 1), 'only 60000.00 is proven');
    perform qa.refuse('manager', 'Use the claim number a second time', qa.claim_sql('DRW', 'QDC-1', 'QD-1', 1), 'already have a claim');
  elsif p_id = 'M-DRW-2' then
    perform qa.imp('QF-9', 'HOME_USE', 500, 500000); perform qa.do('manager', qa.paid_sql('QF-9', 50000)); perform qa.exp('QDX-2', 200); perform qa.do('manager', qa.used_sql(200, 'QF-9/1', 'QDX-2'));
    perform qa.refuse('manager', 'One claim for a drawback import and a home use import together', qa.claim_sql('DRW', 'QDC-3', 'QD-1', 1, jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('declaration_line_id', qa.dl('QD-1'), 'amount', 60000), jsonb_build_object('declaration_line_id', qa.dl('QF-9'), 'amount', 20000)))), 'Line 2: drawback is only');
    perform qa.see('The 200 kg of the home use import raise nothing', '{"entitled": 60000}', qa.rcv('DRW', 'QD-1'));
    perform qa.refuse('manager', 'Use 401 kg of the lot when 400 kg are left', qa.used_sql(401, 'QD-1/1', 'QDX-1'), 'only|left|not enough|carries');
  else
    perform qa.do('manager', qa.claim_sql('DRW', 'QDC-4', 'QD-1', 60000)); perform qa.refuse('manager', 'Send a draft to customs', qa.rcv_sql('claim_event', jsonb_build_object('claim_id', qa.find('claim', 'claim_no', 'QDC-4'), 'action', 'SUBMIT', 'reference', 'L')), 'not possible now');
    perform qa.claim_step('manager', 'QDC-4', 'REVIEW'); perform qa.refuse('manager', 'Approve the own claim', qa.rcv_sql('claim_event', jsonb_build_object('claim_id', qa.find('claim', 'claim_no', 'QDC-4'), 'action', 'APPROVE', 'note', 'x')), 'Another person');
    perform qa.claim_step('second', 'QDC-4', 'APPROVE', '{"note": "Synthetic rule read"}'); perform qa.exception(qa.find('claim', 'claim_no', 'QDC-4'), 'EX-1');
    perform qa.claim_step('manager', 'QDC-4', 'SUBMIT', '{"reference": "LETTER"}'); perform qa.claim_step('manager', 'QDC-4', 'DECIDE', '{"amount": 45000, "reference": "D-1"}'); perform qa.claim_step('manager', 'QDC-4', 'RECEIVE', '{"amount": 20000, "reference": "B-1"}');
    perform qa.see('60,000 claimed, 45,000 approved, 20,000 received', '{"claimed": 60000, "approved": 45000, "received": 20000, "status": "PART_APPROVED"}', qa.claim('QDC-4'));
    perform qa.refuse('manager', 'Receive 25,000.01 when 25,000 are still to come', qa.rcv_sql('claim_event', jsonb_build_object('claim_id', qa.find('claim', 'claim_no', 'QDC-4'), 'action', 'RECEIVE', 'amount', 25000.01, 'reference', 'B-2')), 'Only 25000.00 is still');
  end if; end $$;

/** The letter of the control authority: 1 kg of material and 5 % waste for 1 kg of product */
create function qa.letter() returns void language plpgsql as $$ declare v uuid; begin
  perform qa.figures('QL-1', 'STANDARD', 5, jsonb_build_object('valid_from', current_date - 200)); perform qa.nstep('second', 'QL-1', 'APPROVE');
  perform qa.figures('QL-2', 'SUBMITTED', 5, jsonb_build_object('valid_from', current_date - 200, 'source_id', qa.find('norm', 'norm_no', 'QL-1'), 'application_no', 'AP-L', 'submitted_on', current_date - 190)); perform qa.nstep('manager', 'QL-2', 'SEND');
  v := qa.figures('QL-3', 'ACCEPTED', 5, jsonb_build_object('valid_from', current_date - 200, 'source_id', qa.find('norm', 'norm_no', 'QL-2'), 'document_no', 'ICA-L', 'document_on', current_date - 180));
  perform qa.paper('manager', 'NORM', v); perform qa.nstep('second', 'QL-3', 'APPROVE'); end $$;
/** Customs releases an export under temporary admission: the application, its number, the paper, the letter */
create function qa.customs_letter(p_export text) returns void language plpgsql as $$ declare v uuid; begin
  v := qa.call_as('manager', 'fn_tad_apply', jsonb_build_object('exports', jsonb_build_array(qa.decl(p_export))))::uuid;
  perform qa.call_as('manager', 'fn_tad_step', jsonb_build_object('id', v, 'action', 'SUBMIT', 'no', 'SA-1')); perform qa.paper('manager', 'TAD_APPLICATION', v);
  perform qa.call_as('second', 'fn_tad_step', jsonb_build_object('id', v, 'action', 'APPROVE', 'paper_kind', 'RELEASE_LETTER', 'no', 'CRL-1')); end $$;
create function qa.m_tad(p_id text) returns void language plpgsql as $$ begin
  perform qa.module_world(); perform qa.imp('QT-1', 'TEMP_ADMISSION', 1000, 1000000);
  if p_id = 'M-TAD-1' then
    perform qa.see('The duty of 1,000,000 at 10 % is suspended, not paid', '{"suspended": 100000, "paid": 0}', jsonb_build_object('suspended', qa.owed('QT-1', 'suspended'), 'paid', qa.owed('QT-1', 'paid')));
    perform qa.exp('QTX-1', 600); perform qa.do('manager', qa.used_sql(600, 'QT-1/1', 'QTX-1'));
    perform qa.see('600 of 1,000 kg left in products, no letter of the control authority yet: all of it stays suspended', '{"discharged": 0, "suspended": 100000}', jsonb_build_object('discharged', qa.owed('QT-1', 'discharged'), 'suspended', qa.owed('QT-1', 'suspended')));
    perform qa.letter();
    perform qa.see('600 of 1,000 kg left in products, the letter of the control authority alone: customs has released nothing, all of it stays suspended', '{"discharged": 0, "suspended": 100000}', jsonb_build_object('discharged', qa.owed('QT-1', 'discharged'), 'suspended', qa.owed('QT-1', 'suspended')));
    perform qa.customs_letter('QTX-1');
    perform qa.see('600 of 1,000 kg left in products and customs released them: 60,000 are discharged and 40,000 stay', '{"discharged": 60000, "suspended": 40000, "left_kg": 400}', jsonb_build_object('discharged', qa.owed('QT-1', 'discharged'), 'suspended', qa.owed('QT-1', 'suspended'), 'left_kg', qa.balance('QT-1')));
    perform qa.refuse('manager', 'Claim discharged duty as money', qa.claim_sql('DRW', 'QTC-1', 'QT-1', 60000), 'only for goods that were imported under drawback|suspended');
    perform qa.refuse('manager', 'Record suspended duty as paid', qa.paid_sql('QT-1', 100), 'suspended under this regime');
    perform qa.refuse('manager', 'Use 401 kg of the lot when 400 kg are left', qa.used_sql(401, 'QT-1/1', 'QTX-1'), 'only|left|not enough|carries');
  else
    perform qa.do('manager', qa.rcv_sql('guarantee', jsonb_build_object('guarantee_no', 'QTG-1', 'kind', 'BANK', 'issuer', 'Bank', 'scheme', 'TAD', 'currency', 'EGP', 'amount', 100000, 'issued_on', current_date - 30, 'expires_on', current_date + 20)));
    perform qa.accept('manager', 'Use 100,000 of the guarantee for the import', qa.rcv_sql('guarantee_move', jsonb_build_object('guarantee_id', qa.find('guarantee', 'guarantee_no', 'QTG-1'), 'kind', 'USE', 'amount', 100000, 'component', 'DUTY', 'declaration_id', qa.decl('QT-1'))));
    perform qa.refuse('manager', 'Use one cent more than the guarantee has', qa.rcv_sql('guarantee_move', jsonb_build_object('guarantee_id', qa.find('guarantee', 'guarantee_no', 'QTG-1'), 'kind', 'USE', 'amount', 0.01, 'component', 'DUTY', 'declaration_id', qa.decl('QT-1'))), 'Only 0(\.00)? of this guarantee');
    perform qa.exp('QTX-1', 600); perform qa.do('manager', qa.used_sql(600, 'QT-1/1', 'QTX-1'));
    perform qa.refuse('manager', 'Give 60,000 back before the letter of the control authority', qa.rcv_sql('guarantee_move', jsonb_build_object('guarantee_id', qa.find('guarantee', 'guarantee_no', 'QTG-1'), 'kind', 'RELEASE', 'amount', 60000, 'component', 'DUTY', 'reference', 'C-1', 'declaration_id', qa.decl('QT-1'))), 'Only 0 can be released');
    perform qa.letter(); perform qa.customs_letter('QTX-1');
    perform qa.do('manager', qa.rcv_sql('guarantee_move', jsonb_build_object('guarantee_id', qa.find('guarantee', 'guarantee_no', 'QTG-1'), 'kind', 'RELEASE', 'amount', 60000, 'component', 'DUTY', 'reference', 'C-1', 'declaration_id', qa.decl('QT-1'))));
    perform qa.see('Until a second person approves, everything stays in use', '{"used": 100000}', qa.do('manager', $s$select g from jsonb_array_elements(public.fn_rcv_home() -> 'guarantees') g where g ->> 'guarantee_no' = 'QTG-1'$s$)::jsonb);
    perform qa.call_as('second', 'fn_rcv_guarantee_step', jsonb_build_object('id', (select r.id from cst.guarantee_request r where r.guarantee_id = qa.find('guarantee', 'guarantee_no', 'QTG-1') and r.status = 'PROPOSED'), 'action', 'APPROVE'));
    perform qa.see('60,000 given back, 40,000 stay in use', '{"used": 40000}', qa.do('manager', $s$select g from jsonb_array_elements(public.fn_rcv_home() -> 'guarantees') g where g ->> 'guarantee_no' = 'QTG-1'$s$)::jsonb);
    perform qa.see('The end of the guarantee is among the deadlines', '{"days_left": 20}', qa.do('manager', $s$select d from jsonb_array_elements(public.fn_rcv_home() -> 'deadlines') d where d ->> 'kind' = 'GUARANTEE' and d ->> 'what' = 'QTG-1'$s$)::jsonb);
  end if; end $$;

create function qa.m_fzn(p_id text) returns void language plpgsql as $$ declare v uuid; begin
  perform qa.module_world(); perform qa.imp('QZ-1', 'FREE_ZONE', 1000, 100000, '{}', '{}', current_date - 60); perform qa.imp('QZ-2', 'FREE_ZONE', 500, 50000); perform qa.exp('QZX-1', 800); perform qa.do('manager', qa.used_sql(800, 'QZ-1/1', 'QZX-1'));
  perform qa.see('1,000 there, 500 admitted, 800 left in products', '{"left_kg": 700}', jsonb_build_object('left_kg', qa.balance('QZ-1') + qa.balance('QZ-2')));
  perform qa.refuse('manager', 'Take 701 kg out when 700 kg are there', format('select public.fn_cmp_release_save(null, %L)', jsonb_build_object('item_code', 'C-MAT', 'lot_no', 'QZ-2/1', 'qty', 701, 'reason', 'DESTROYED', 'released_on', current_date, 'declaration_ref', 'W-1')), 'only|left|not enough|more than');
  v := qa.call_as('manager', 'fn_zone_period_save', jsonb_build_object('regime', 'FREE_ZONE', 'first_day', current_date - 70, 'last_day', current_date))::uuid;
  perform qa.see('The book of the zone for the period', '{"book": 700}', (select jsonb_build_object('book', sum((x ->> 'book')::numeric)) from jsonb_array_elements(qa.do('manager', format('select public.fn_zone_period_lines(%L)', v))::jsonb) x));
  perform qa.refuse('second', 'Close the period without a count of the stock', format('select public.fn_zone_period_close(%L, ''LETTER-1'')', v), 'count');
end $$;

create function qa.m_tmp(p_id text) returns void language plpgsql as $$ declare v_day date := (current_date - interval '3 months')::date; v uuid; begin
  perform qa.module_world(); perform qa.imp('QM-1', 'TEMP_ADMISSION', 1, 10000, jsonb_build_object('released_at', v_day), '{}', v_day - 5, false);
  perform qa.see('The duty of a machine worth 10,000 at 10 %', '{"duty": 1000}', qa.taxes('QM-1'));
  v := qa.call_as('manager', 'fn_tad_machine_save', jsonb_build_object('line_id', qa.dl('QM-1'), 'name', 'Press', 'kind', 'GENERAL'))::uuid;
  perform qa.see('3 months and a day: 4 started months of 2 % on 1,000', '{"months": 4, "charge": 80}', qa.do('manager', $s$select x from jsonb_array_elements(public.fn_tad_machines() -> 'machines') x where x ->> 'name' = 'Press'$s$)::jsonb);
  perform qa.see('A year costs 20 % at most, and the next year starts again', '{"day_1": 2, "month_1": 2, "month_1_and_a_day": 4, "month_10": 20, "month_12": 20, "month_12_and_a_day": 22}',
    (select jsonb_object_agg(d.n, (select x.share_pct from cst.fn_machine_share('2025-01-15', d.day, 2, 20) x)) from (values ('day_1', '2025-01-15'::date), ('month_1', '2025-02-14'), ('month_1_and_a_day', '2025-02-15'), ('month_10', '2025-11-14'), ('month_12', '2026-01-14'), ('month_12_and_a_day', '2026-01-15')) d (n, day)));
  perform qa.accept('manager', 'Pay 80', qa.rpc('fn_tad_payment_save', jsonb_build_object('machine_id', v, 'amount', 80, 'receipt', 'MR-1')::text), $s$select jsonb_build_object('paid', sum(amount)) from cst.machine_payment where receipt = 'MR-1'$s$, '{"paid": 80}');
  perform qa.refuse('manager', 'Record the same receipt twice', qa.rpc('fn_tad_payment_save', jsonb_build_object('machine_id', v, 'amount', 80, 'receipt', 'MR-1')::text), 'already recorded');
end $$;

create function qa.m_ica(p_id text) returns void language plpgsql as $$ declare v uuid; begin
  perform qa.module_world(); perform qa.imp('QC-1', 'TEMP_ADMISSION', 2000, 20000, '{}', '{}', current_date - 60);
  if p_id = 'M-ICA-1' then
    perform qa.figures('QN-1', 'STANDARD', 5, jsonb_build_object('valid_from', current_date - 200)); perform qa.nstep('second', 'QN-1', 'APPROVE');
    for v in select qa.call_as('manager', 'fn_ica_order_save', jsonb_build_object('order_no', o, 'item_code', 'Z-FG', 'planned', 900, 'started_on', current_date - 20))::uuid from unnest('{QO-1,QO-2}'::text[]) o loop null; end loop;
    perform qa.call_as('manager', 'fn_ica_move_save', jsonb_build_object('order_id', qa.find('making_order', 'order_no', m.o), 'kind', m.k, 'item_code', 'C-MAT', 'qty', m.q, 'lot_no', 'QC-1/1', 'loss_code', m.l, 'moved_on', current_date - 5))
      from (values ('QO-1', 'ISSUE', 1000, null), ('QO-1', 'SCRAP', 50, 'CUTTING'), ('QO-1', 'WASTE', 30, 'NON_RECOVERABLE_WASTE'), ('QO-1', 'LOSS', 20, 'EVAPORATION'), ('QO-2', 'ISSUE', 1000, null), ('QO-2', 'SCRAP', 50, 'CUTTING'), ('QO-2', 'WASTE', 30, 'NON_RECOVERABLE_WASTE')) m (o, k, q, l);
    perform qa.call_as('manager', 'fn_ica_order_step', jsonb_build_object('id', qa.find('making_order', 'order_no', o), 'action', 'FINISH', 'produced', 900, 'day', current_date - 4)) from unnest('{QO-1,QO-2}'::text[]) o;
    perform qa.see('1,000 kg in: 900 in the product, 50 scrap, 30 waste, 20 loss', '{"issued": 1000, "content": 900, "scrap": 50, "waste": 30, "loss": 20, "unexplained": 0}', qa.do('manager', $s$select c from jsonb_array_elements(public.fn_ica_balance(current_date - 60, current_date, 'ORDER')) c where c ->> 'key' = 'QO-1' and c ->> 'item_code' = 'C-MAT'$s$)::jsonb);
    perform qa.see('Without the 20 kg of loss the shortage is named, not hidden', '{"issued": 1000, "content": 900, "unexplained": 20}', qa.do('manager', $s$select c from jsonb_array_elements(public.fn_ica_balance(current_date - 60, current_date, 'ORDER')) c where c ->> 'key' = 'QO-2' and c ->> 'item_code' = 'C-MAT'$s$)::jsonb);
  else
    perform qa.figures('QN-1', 'STANDARD', 10, jsonb_build_object('valid_from', current_date - 200)); perform qa.nstep('second', 'QN-1', 'APPROVE');
    perform qa.figures('QN-2', 'SUBMITTED', 10, jsonb_build_object('valid_from', current_date - 200, 'source_id', qa.find('norm', 'norm_no', 'QN-1'), 'application_no', 'AP-1', 'submitted_on', current_date - 190)); perform qa.nstep('manager', 'QN-2', 'SEND');
    v := qa.figures('QN-3', 'ACCEPTED', 5, jsonb_build_object('valid_from', current_date - 200, 'source_id', qa.find('norm', 'norm_no', 'QN-2'), 'document_no', 'ICA-1', 'document_on', current_date - 180));
    perform qa.refuse('second', 'Accept the figures of the authority without its decision', qa.rpc('fn_ica_norm_step', jsonb_build_object('id', v, 'action', 'APPROVE')::text), 'Add the document of the authority');
    perform qa.paper('manager', 'NORM', v);
    perform qa.refuse('manager', 'Accept them as the person who entered them', qa.rpc('fn_ica_norm_step', jsonb_build_object('id', v, 'action', 'APPROVE')::text), 'Another person');
    perform qa.accept('second', 'A second person accepts them with the decision', qa.rpc('fn_ica_norm_step', jsonb_build_object('id', v, 'action', 'APPROVE')::text), format($s$select jsonb_build_object('status', n.status) from cst.norm n where n.id = %L$s$, v), '{"status": "APPROVED"}');
    perform qa.see('The three versions stay beside each other', '{"STANDARD": 1.1, "SUBMITTED": 1.1, "ACCEPTED": 1.05}', (select jsonb_object_agg(n.layer, l.gross_qty) from cst.norm n join cst.norm_line l on l.norm_id = n.id where n.norm_no like 'QN-_'));
  end if; end $$;

create function qa.m_ida(p_id text) returns void language plpgsql as $$ declare v_need uuid; v_line bigint; begin
  perform qa.module_world();
  perform qa.call_as('manager', 'fn_ida_need_save', jsonb_build_object('need_no', 'QI-1', 'layer', 'APPROVED', 'document_no', 'DEC-1', 'document_on', current_date - 90, 'first_day', current_date - 80, 'last_day', current_date + 200, 'lines', '[{"item_code": "C-MAT", "category": "RAW_MATERIAL", "qty": 1500}]'::jsonb));
  v_need := qa.find('ida_need', 'need_no', 'QI-1'); select l.id into v_line from cst.ida_need_line l where l.need_id = v_need;
  perform qa.refuse('manager', 'Reserve material before the approval of the authority is on record', qa.rpc('fn_ida_take_save', jsonb_build_object('line_id', v_line, 'qty', 1, 'reference', 'QT-0')::text), 'approval of the authority');
  perform qa.refuse('second', 'Approve the requirement without the decision of the authority', qa.rpc('fn_ida_need_step', jsonb_build_object('id', v_need, 'action', 'APPROVE')::text), 'Add the document');
  -- figures that the control authority accepted are no industrial approval
  perform qa.figures('QN-5', 'STANDARD', 5, jsonb_build_object('valid_from', current_date - 200)); perform qa.nstep('second', 'QN-5', 'APPROVE');
  perform qa.refuse('manager', 'Name figures of the control authority (ICA) as the source of an industrial approval (IDA)', qa.rpc('fn_ida_need_save', jsonb_build_object('need_no', 'QI-2', 'layer', 'APPROVED', 'document_no', 'DEC-2', 'document_on', current_date - 90, 'first_day', current_date, 'last_day', current_date + 9, 'source_id', qa.find('norm', 'norm_no', 'QN-5'), 'lines', '[{"item_code": "C-MAT", "category": "RAW_MATERIAL", "qty": 9999}]'::jsonb)::text), 'Choose an approved requirement');
  perform qa.refuse('manager', 'And the other way round', qa.rpc('fn_ica_norm_save', jsonb_build_object('norm_no', 'QN-6', 'layer', 'ACCEPTED', 'item_code', 'Z-FG', 'valid_from', current_date, 'source_id', v_need, 'document_no', 'DEC-1', 'document_on', current_date - 90, 'lines', '[{"item_code": "C-MAT", "qty": 1}]'::jsonb)::text), 'Choose approved figures');
  perform qa.paper('manager', 'IDA_NEED', v_need); perform qa.call_as('second', 'fn_ida_need_step', jsonb_build_object('id', v_need, 'action', 'APPROVE'));
  perform qa.accept('manager', 'Reserve 1,000 kg of 1,500 kg', qa.rpc('fn_ida_take_save', jsonb_build_object('line_id', v_line, 'qty', 1000, 'reference', 'QT-1')::text), format($s$select jsonb_build_object('free', f.free) from cst.fn_ida_free(%s) f$s$, v_line), '{"free": 500}');
  perform qa.accept('manager', 'Reserve the other 500 kg', qa.rpc('fn_ida_take_save', jsonb_build_object('line_id', v_line, 'qty', 500, 'reference', 'QT-2')::text), format($s$select jsonb_build_object('free', f.free) from cst.fn_ida_free(%s) f$s$, v_line), '{"free": 0}');
  perform qa.refuse('manager', 'Reserve one kilogram more', qa.rpc('fn_ida_take_save', jsonb_build_object('line_id', v_line, 'qty', 1, 'reference', 'QT-3')::text), 'only 0|left|free');
end $$;

create function qa.m_qiz(p_id text) returns void language plpgsql as $$ declare v_f uuid; v_p uuid; v_e uuid; r jsonb; v jsonb; begin
  perform qa.module_world();
  perform qa.ref($s$insert into cst.reg_source (module, jurisdiction, authority, regulation, says, evidence, verified_on, verified_by) values ('QIZ', 'EG', 'Synthetic', 'QA share', '10 % at least', 'OFFICIAL', current_date, qa.id('second'))$s$);
  for r in select x from jsonb_array_elements(qa.do('platform', 'select public.fn_qiz_home() -> ''rules''')::jsonb) x loop perform qa.call_as('platform', 'fn_qiz_rule_save', r || jsonb_build_object('effective_to', current_date - 1000)); end loop;
  perform qa.call_as('platform', 'fn_qiz_rule_save', jsonb_build_object('rule_code', 'QA_SHARE', 'counts', '{ISRAEL}'::text[], 'min_pct', 10, 'effective_from', current_date - 900, 'source_id', (select id from cst.reg_source where regulation = 'QA share')));
  v_f := qa.call_as('manager', 'fn_qiz_facility_save', jsonb_build_object('name', 'QA mill', 'qualification_no', 'Q-1', 'valid_from', current_date - 1000, 'valid_to', current_date + 100))::uuid;
  v_p := qa.call_as('manager', 'fn_qiz_period_save', jsonb_build_object('facility_id', v_f, 'first_day', current_date - 100, 'last_day', current_date - 10, 'currency', 'USD'))::uuid;
  perform qa.call_as('manager', 'fn_qiz_entry_save', jsonb_build_object('period_id', v_p, 'kind', 'EXPORT', 'day', current_date - 50, 'partner', 'Buyer', 'document_ref', 'QX-1', 'amount', 1000, 'currency', 'USD', 'evidence_ref', 'E-1'));
  v := jsonb_build_object('period_id', v_p, 'kind', 'INPUT', 'content', 'ISRAEL', 'day', current_date - 50, 'partner', 'Supplier', 'document_ref', 'QI-1', 'currency', 'USD', 'evidence_ref', 'E-2', 'amount', 100);
  v_e := qa.call_as('manager', 'fn_qiz_entry_save', v)::uuid; v := v || jsonb_build_object('id', v_e);
  for r in select * from (values ('{"what": "Exactly 10 % of 1,000.00", "is": "MET", "amount": 100}'::jsonb), ('{"what": "One cent below", "is": "NOT_MET", "amount": 99.99}'), ('{"what": "One cent above", "is": "MET", "amount": 100.01}'),
      ('{"what": "No evidence of the supplier", "is": "EVIDENCE_MISSING", "amount": 150, "evidence_ref": ""}'), (jsonb_build_object('what', 'Evidence that ended the day before', 'is', 'EVIDENCE_MISSING', 'amount', 150, 'evidence_until', current_date - 51)), (jsonb_build_object('what', 'Evidence on its last day', 'is', 'MET', 'amount', 150, 'evidence_until', current_date - 50))) y (j) loop
    perform qa.call_as('manager', 'fn_qiz_entry_save', v || (r - 'what' - 'is'));
    perform qa.see(r ->> 'what', jsonb_build_object('state', r ->> 'is'), qa.do('manager', format('select p -> ''result'' from jsonb_array_elements(public.fn_qiz_home() -> ''periods'') p where p ->> ''id'' = %L', v_p))::jsonb);
  end loop;
  perform qa.call_as('manager', 'fn_qiz_facility_save', jsonb_build_object('id', v_f, 'name', 'QA mill', 'qualification_no', 'Q-1', 'valid_from', current_date - 1000, 'valid_to', current_date - 51));
  perform qa.see('The qualification of the factory ended the day before the export', '{"state": "FACILITY"}', qa.do('manager', format('select p -> ''result'' from jsonb_array_elements(public.fn_qiz_home() -> ''periods'') p where p ->> ''id'' = %L', v_p))::jsonb);
end $$;

create function qa.m_coo(p_id text) returns void language plpgsql as $$ declare v_used bigint; v_proof uuid; v jsonb; begin
  perform qa.module_world();
  perform qa.ref($s$
    insert into goods_services.origin_scheme (scheme_code, name_ar, name_en, value_basis, input_valuation) select c, c, c, 'EX_WORKS', 'CUSTOMS_VALUE' from unnest('{QA-60,QA-20}'::text[]) c;
    insert into goods_services.origin_group_country (scheme_code, group_code, country_code, effective_from) select c, 'PARTIES', 'EG', '2018-01-01' from unnest('{QA-60,QA-20}'::text[]) c;
    insert into goods_services.origin_rule (scheme_code, rule_code, group_code, measure, pct, provisional, effective_from) values ('QA-60', 'FOREIGN_MAX', 'NON_ORIGINATING', 'MAX_PCT', 60, false, '2018-01-01'), ('QA-20', 'FOREIGN_MAX', 'NON_ORIGINATING', 'MAX_PCT', 20, false, '2018-01-01')$s$);
  perform qa.imp('QO-1', 'TEMP_ADMISSION', 100, 5000, '{}', '{"origin_country": "DE"}'); perform qa.exp('QOX-1', 100, 10000); perform qa.do('manager', qa.used_sql(100, 'QO-1/1', 'QOX-1'));
  select max(c.consumption_id) into v_used from goods_services.export_consumption c where c.declaration_line_id = qa.dl('QOX-1');
  v := qa.do('manager', format('select jsonb_object_agg(a ->> ''scheme_code'', a) from jsonb_array_elements(public.fn_coo_compare(%s, 10000) -> ''agreements'') a', v_used))::jsonb;
  perform qa.see('5,000 of 10,000 are foreign: half, under an agreement that allows 60 %', '{"state": "QUALIFIED", "foreign_pct": 50}', (v -> 'QA-60') || jsonb_build_object('foreign_pct', v #> '{QA-60,rules,0,actual_pct}'));
  perform qa.see('The same product under an agreement that allows 20 %', '{"state": "NOT_QUALIFIED"}', v -> 'QA-20');
  perform qa.see('One cent of value less at the limit of 60 %', '{"at_60": "QUALIFIED", "above_60": "NOT_QUALIFIED"}', jsonb_build_object('at_60', qa.do('manager', format('select a ->> ''state'' from jsonb_array_elements(public.fn_coo_compare(%s, 8333.34) -> ''agreements'') a where a ->> ''scheme_code'' = ''QA-60''', v_used)),
    'above_60', qa.do('manager', format('select a ->> ''state'' from jsonb_array_elements(public.fn_coo_compare(%s, 8330) -> ''agreements'') a where a ->> ''scheme_code'' = ''QA-60''', v_used))));
  v := jsonb_build_object('direction', 'ISSUED', 'kind', 'MOVEMENT_CERTIFICATE', 'proof_no', 'QEUR-1', 'scheme_code', 'QA-60', 'origin_country', 'EG', 'issued_on', current_date - 2, 'valid_until', current_date + 100, 'lines', jsonb_build_array(jsonb_build_object('consumption_id', v_used, 'quantity', 100, 'ex_works', 10000)));
  perform qa.refuse('manager', 'Certify 101 kg of an export of 100 kg', qa.rpc('fn_coo_proof_save', (v || jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('consumption_id', v_used, 'quantity', 101, 'ex_works', 10000))))::text), 'only 100 of this export');
  v_proof := qa.call_as('manager', 'fn_coo_proof_save', v)::uuid;
  perform qa.refuse('manager', 'Confirm the own certificate', qa.rpc('fn_coo_proof_step', jsonb_build_object('id', v_proof, 'action', 'CONFIRM')::text), 'Another person');
  perform qa.accept('second', 'A second person confirms it', qa.rpc('fn_coo_proof_step', jsonb_build_object('id', v_proof, 'action', 'CONFIRM')::text));
  update cst.origin_proof set issued_on = current_date - 50, valid_until = current_date - 1 where id = v_proof;
  perform qa.see('A certificate whose last day was yesterday proves nothing', '{"state": "EXPIRED"}', qa.do('manager', format('select p from jsonb_array_elements(public.fn_coo_home() -> ''proofs'') p where p ->> ''id'' = %L', v_proof))::jsonb);
end $$;

create function qa.m_edf(p_id text) returns void language plpgsql as $$ declare v jsonb; begin
  perform qa.module_world(); perform qa.exp('QEX-1', 1000, 10000000);
  if p_id = 'M-EDF-1' then
    v := jsonb_build_object('module', 'EDF', 'claim_no', 'QEC-1', 'programme', 'Synthetic support', 'lines', jsonb_build_array(jsonb_build_object('declaration_line_id', qa.dl('QEX-1'), 'basis', 10000000, 'rate_pct', 5, 'addition', 50000, 'deduction', 20000, 'adjust_rule', 'Synthetic rule: 50,000 more, 20,000 less')));
    perform qa.accept('manager', 'Ask for 5 % of 10,000,000, 50,000 more and 20,000 less', qa.rcv_sql('claim', v), $s$select jsonb_build_object('amount', sum(l.amount)) from cst.claim_line l join cst.claim c on c.id = l.claim_id where c.claim_no = 'QEC-1'$s$, '{"amount": 530000}');
    perform qa.refuse('manager', 'Ask for the support of one cent more than the export is worth', qa.rcv_sql('claim', v || jsonb_build_object('claim_no', 'QEC-2', 'programme', 'Other', 'lines', jsonb_build_array(jsonb_build_object('declaration_line_id', qa.dl('QEX-1'), 'basis', 10000000.01, 'rate_pct', 5)))), 'but it is only 10000000');
    perform qa.refuse('manager', 'Ask twice for the same export in one programme', qa.rcv_sql('claim', v || '{"claim_no": "QEC-3"}'), 'would use');
  else
    perform qa.do('manager', qa.rcv_sql('claim', jsonb_build_object('module', 'EDF', 'claim_no', 'QEC-4', 'programme', 'Synthetic support', 'lines', jsonb_build_array(jsonb_build_object('declaration_line_id', qa.dl('QEX-1'), 'basis', 10000000, 'rate_pct', 5)))));
    perform qa.claim_go('QEC-4'); perform qa.claim_step('manager', 'QEC-4', 'DECIDE', '{"amount": 450000, "reference": "F-1"}'); perform qa.claim_step('manager', 'QEC-4', 'RECEIVE', '{"amount": 300000, "reference": "B-1"}');
    perform qa.see('450,000 approved less 300,000 received', '{"approved": 450000, "received": 300000, "to_come": 150000}', qa.claim('QEC-4') || jsonb_build_object('to_come', (qa.claim('QEC-4') ->> 'approved')::numeric - (qa.claim('QEC-4') ->> 'received')::numeric));
    perform qa.refuse('manager', 'Receive one cent more than is to come', qa.rcv_sql('claim_event', jsonb_build_object('claim_id', qa.find('claim', 'claim_no', 'QEC-4'), 'action', 'RECEIVE', 'amount', 150000.01, 'reference', 'B-2')), 'Only 150000.00 is still');
    perform qa.see('Support is no duty: nothing of it counts as duty back', '{"duty_claimed": 0}', coalesce(qa.do('manager', $s$select m from jsonb_array_elements(public.fn_rcv_home() -> 'money') m where m ->> 'currency' = 'EGP'$s$)::jsonb, '{"duty_claimed": 0}'));
  end if; end $$;

create function qa.cost_sql(p_no text, p_kind text, p_amount numeric, p_more jsonb default '{}') returns text language sql stable as $$
  select qa.rpc('fn_lcm_charge_save', (jsonb_build_object('consignment', p_no, 'charge_code', p_kind, 'stage', 'ACTUAL', 'amount', p_amount, 'currency', 'EGP', 'charge_date', current_date - 5, 'invoice_ref', 'INV-' || p_kind) || p_more)::text) $$;
create function qa.cost_of(p_no text, p_kind text) returns jsonb language plpgsql as $$ begin
  return qa.do('manager', format('select jsonb_object_agg(split_part(l ->> ''lot_no'', ''/'', 2), c -> ''amount'') || jsonb_build_object(''sum'', sum((c ->> ''amount'')::numeric)) from jsonb_array_elements(public.fn_lcm_file(%L) -> ''lots'') l, jsonb_array_elements(l -> ''charges'') c where c ->> ''charge_code'' = %L', p_no, p_kind))::jsonb; end $$;
create function qa.m_lcm(p_id text) returns void language plpgsql as $$ declare k text; n integer; begin
  perform qa.module_world();
  -- one import of three lines: worth 600, 300 and 100 thousand; 10, 20 and 70 kg net; 200, 60 and 140 kg gross; 5, 8 and 7 m3
  perform qa.order('PO', 'PO-QL-1', jsonb_build_array(qa.line(1, 'C-MAT', 10), qa.line(2, 'T-RAW', 20), qa.line(3, 'T-RAW2', 70))); perform qa.ship('IN-QL-1', 'FIN', qa.take('PO-QL-1', 10), qa.take('PO-QL-1', 20, 2), qa.take('PO-QL-1', 70, 3));
  perform qa.do('manager', qa.icd_sql('QL-1', 'IN-QL-1', jsonb_build_array(qa.dline('C-MAT', 10, '{"customs_value": 600000}'), qa.dline('T-RAW', 20, '{"customs_value": 300000}'), qa.dline('T-RAW2', 70, '{"customs_value": 100000}')), jsonb_build_object('currency', 'EGP', 'fx_rate', 1, 'status', 'RELEASED', 'lodged_at', current_date - 20, 'released_at', current_date - 15)));
  perform qa.do('manager', format('select public.fn_cmp_icd_receive(null, %L, ''WH1'')', qa.decl('QL-1')));
  perform qa.call_as('manager', 'fn_lcm_type_save', jsonb_build_object('charge_code', x.c, 'name', x.c, 'basis', x.b, 'treatment', x.t, 'effective_from', current_date - 400)) from (values ('BY_VALUE', 'VALUE', 'STOCK'), ('BY_QTY', 'QUANTITY', 'STOCK'), ('BY_WEIGHT', 'GROSS_WEIGHT', 'STOCK'), ('BY_VOLUME', 'VOLUME', 'STOCK'), ('DEMURRAGE', 'VALUE', 'EXPENSE')) x (c, b, t);
  if p_id = 'M-LCM-1' then
    perform qa.refuse('manager', 'Divide by weight while the weights are not known', qa.cost_sql('QL-1', 'BY_WEIGHT', 4000), 'cannot be divided');
    update goods_services.goods_services g set gross_weight_kg = x.w, volume_m3 = x.v from (values ('C-MAT', 20, 0.5), ('T-RAW', 3, 0.4), ('T-RAW2', 2, 0.1)) x (i, w, v) where g.organization_uid = qa.org('A') and g.item_code = x.i;
    foreach k in array '{BY_VALUE,BY_QTY,BY_WEIGHT,BY_VOLUME}'::text[] loop perform qa.do('manager', qa.cost_sql('QL-1', k, 4000)); end loop;
    perform qa.see('4,000 by value: 60, 30 and 10 %', '{"1": 2400, "2": 1200, "3": 400, "sum": 4000}', qa.cost_of('QL-1', 'BY_VALUE')); perform qa.see('4,000 by quantity: 10, 20 and 70 kg', '{"1": 400, "2": 800, "3": 2800, "sum": 4000}', qa.cost_of('QL-1', 'BY_QTY'));
    perform qa.see('4,000 by weight: 200, 60 and 140 kg', '{"1": 2000, "2": 600, "3": 1400, "sum": 4000}', qa.cost_of('QL-1', 'BY_WEIGHT')); perform qa.see('4,000 by volume: 5, 8 and 7 m3', '{"1": 1000, "2": 1600, "3": 1400, "sum": 4000}', qa.cost_of('QL-1', 'BY_VOLUME'));
    perform qa.refuse('manager', 'Enter the same invoice twice', qa.cost_sql('QL-1', 'BY_VALUE', 4000), 'already entered');
  else
    perform qa.do('manager', qa.cost_sql('QL-1', 'BY_VALUE', 100.01));
    perform qa.see('100.01 by value: 60.006, 30.003 and 10.001 are rounded and still add up', '{"sum": 100.01}', qa.cost_of('QL-1', 'BY_VALUE'));
    perform qa.do('manager', qa.cost_sql('QL-1', 'BY_QTY', 100, '{"currency": "USD", "fx_rate": 50}'));
    perform qa.see('USD 100 at 50 are 5,000', '{"1": 500, "2": 1000, "3": 3500, "sum": 5000}', qa.cost_of('QL-1', 'BY_QTY'));
    perform qa.do('manager', format('select public.fn_lcm_charge_reverse(%s, ''Rate was wrong'')', (select max(id) from goods_services.landed_charge where consignment_ref = 'QL-1' and charge_code = 'BY_QTY')));
    perform qa.do('manager', qa.cost_sql('QL-1', 'BY_QTY', 100, '{"currency": "USD", "fx_rate": 48, "invoice_ref": "INV-2"}'));
    perform qa.see('Taken back and entered again at 48: 4,800, and nothing counts twice', '{"1": 480, "2": 960, "3": 3360, "sum": 4800}', qa.cost_of('QL-1', 'BY_QTY'));
    perform qa.do('manager', qa.cost_sql('QL-1', 'DEMURRAGE', 1000));
    perform qa.see('Demurrage is an expense and no cost of the goods', '{"expenses": 1000}', qa.do('manager', $s$select jsonb_build_object('expenses', sum((l ->> 'expenses')::numeric)) from jsonb_array_elements(public.fn_lcm_file('QL-1') -> 'lots') l$s$)::jsonb);
  end if; end $$;

select qa.add('M-' || m || '-' || n, m, 'V72-09', '40A.5', title, purpose, inputs, 'm_' || lower(m)) from (values
  ('FNL', 1, 'Duty and VAT of a home use import', 'Duty is worked out on the value, VAT on the value and the duty. A wrong tax is a wrong payment.', 'QF-1: 1,000 kg, EGP 1,000,000, duty 10 %, VAT 14 %'),
  ('FNL', 2, 'Neither production nor a credit note gives duty back', 'Duty of goods imported for home use comes back only when the goods themselves go back, refused for their quality.', 'QF-1; 400 kg used in products of QFX-1; credit note of EGP 50,000'),
  ('FNL', 3, 'Refused goods go back to the supplier', 'The way back has to stand on the refused lot and its case, never on a made-up sales order.', 'QF-1; case QFQ-3 for 100 kg of lot QF-1/1; export QFR-1'),
  ('DRW', 1, 'Duty back for 600 of 1,000 kg', 'More than was paid for the exported part must never be asked for, nor twice.', 'QD-1: 1,000 kg, duty 100,000 paid; 600 kg in products of QDX-1'),
  ('DRW', 2, 'Home use material does not raise a drawback', 'Material of two regimes in one product must stay apart.', 'QD-1 and home use import QF-9; 200 kg of QF-9 in products of QDX-2'),
  ('DRW', 3, 'A claim that customs approves and pays in part', 'What customs decided and what the bank received are two amounts.', 'Claim QDC-4 of 60,000: 45,000 approved, 20,000 received'),
  ('TAD', 1, 'Suspended duty less what was exported', 'Suspended duty is an obligation, not money. It ends with the export and is never paid out.', 'QT-1: 1,000 kg, duty 100,000 suspended; 600 kg in products of QTX-1; the letter ICA-L accepts them'),
  ('TAD', 2, 'Use and release of the guarantee', 'A guarantee must not be given back by one person alone, nor used above its amount.', 'Guarantee QTG-1 of 100,000 for QT-1'),
  ('FZN', 1, 'Stock under customs custody', 'What came in less what left with a declaration has to be there.', 'QZ-1 1,000 kg, QZ-2 500 kg, 800 kg in products of QZX-1'),
  ('TMP', 1, 'Charge for a machine, for each started month', 'A started month counts as a month, and a year has a limit.', 'QM-1: press with EGP 1,000 duty, released 3 months ago; 2 % a month, 20 % a year'),
  ('ICA', 1, 'Where 1,000 kg of material went', 'A shortage that nobody explains is a duty that nobody paid.', 'Order QO-1: 1,000 kg for 900 units, 50 scrap, 30 waste, 20 loss; QO-2 without the loss'),
  ('ICA', 2, 'Three versions of the consumption figures', 'What the organization uses, what it asked for and what the authority accepted are three facts.', 'QN-1 10 %, QN-2 10 %, QN-3 5 % with decision ICA-1'),
  ('IDA', 1, 'An approved requirement of 1,500 kg', 'More than the industrial authority approved must not be reserved. Another authority cannot approve it.', 'QI-1: 1,500 kg of C-MAT'),
  ('QIZ', 1, 'Share of content at the limit', 'One cent decides whether goods enter free of duty.', 'Exports of USD 1,000, made-up limit of 10 %'),
  ('COO', 1, 'One product under two agreements', 'The same goods can be originating under one agreement and not under another.', 'QO-1: material of Germany worth 5,000 in a product worth 10,000'),
  ('EDF', 1, 'Export support of 530,000', 'The support is asked for once and never for more than the export is worth.', 'QEX-1 worth 10,000,000; 5 % and 50,000 more, 20,000 less'),
  ('EDF', 2, 'Support that is still to come', 'Money of the fund is apart from duty and VAT.', 'Claim QEC-4: 450,000 approved, 300,000 received'),
  ('LCM', 1, 'One cost divided in four ways', 'Each kind of cost has its own way to be divided, and nothing may get lost.', 'QL-1: three lines, costs of 4,000'),
  ('LCM', 2, 'Rounding, exchange rate and corrections', 'After a correction the cost counts once.', 'QL-1: 100.01 by value; USD 100 at 50, then at 48')) v (m, n, title, purpose, inputs);
