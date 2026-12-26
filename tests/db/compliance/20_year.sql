-- F01 to F12: one fiscal year of an economic zone, from approved orders to the books. Section 40A.4 of the requirement.
-- Every expected amount below is written down from the requirement and worked out by hand; none is asked from the app.
create function qa.call_as(k text, fn text, p jsonb) returns text language sql as $$ select qa.do(k, qa.rpc(fn, p::text)) $$;
create function qa.find(p_table text, p_col text, p_no text) returns uuid language plpgsql stable security definer as $$ declare r uuid; begin
  execute format('select id from cst.%I where %I = $1 and tenant_id = qa.id(''A'') order by created_at desc limit 1', p_table, p_col) into r using p_no; return r; end $$;
-- a paper: the file first, then its entry
create function qa.paper(k text, p_about text, p_id uuid) returns void language plpgsql as $$ declare v text := qa.id('A') || '/papers/' || p_id || '/decision.pdf'; begin
  perform qa.do(k, format('insert into storage.objects (bucket_id, name, metadata) values (''documents'', %L, ''{"size": 12, "mimetype": "application/pdf"}'') returning 1', v));
  perform qa.call_as(k, 'fn_cst_paper_save', jsonb_build_object('about', p_about, 'about_id', p_id, 'kind', 'DECISION', 'file_name', 'decision.pdf', 'storage_path', v)); end $$;
-- what the ledger of obligations says of one import and one part of the charge
create function qa.owed(p_no text, p_col text, p_part text default 'DUTY') returns numeric language plpgsql as $$ begin
  return qa.do('manager', format('select p ->> %L from jsonb_array_elements(public.fn_obl_home(false) -> ''lines'') l cross join jsonb_array_elements(l -> ''parts'') p where l ->> ''declaration_no'' = %L and p ->> ''component'' = %L', p_col, p_no, p_part))::numeric; end $$;
create function qa.stl(p_no text) returns uuid language sql as $$ select qa.find('settlement', 'settlement_no', p_no) $$;
create function qa.sview(p_no text) returns jsonb language plpgsql as $$ begin
  return qa.do('manager', format('select s from jsonb_array_elements(public.fn_stl_home() -> ''settlements'') s where s ->> ''settlement_no'' = %L', p_no))::jsonb; end $$;
create function qa.sstep(k text, p_no text, p_action text, p_more jsonb default '{}') returns void language plpgsql as $$ begin
  perform qa.call_as(k, 'fn_stl_step', jsonb_build_object('id', qa.stl(p_no), 'action', p_action, 'day', '2026-01-02') || p_more); end $$;
create function qa.pay_sql(p_no text, p_receipt text, p_more jsonb) returns text language sql as $$ select qa.rpc('fn_stl_pay', (jsonb_build_object('id', qa.stl(p_no), 'receipt', p_receipt, 'paid_on', '2026-01-10') || p_more)::text) $$;
create function qa.adj(p_settlement text) returns cst.cost_adjustment language sql stable security definer as $$ select a from cst.cost_adjustment a where a.settlement_id = (select s.id from cst.settlement s where s.settlement_no = p_settlement and s.tenant_id = qa.id('A')) order by a.created_at desc limit 1 $$;
create function qa.aview(p_settlement text) returns jsonb language plpgsql as $$ begin
  return qa.do('manager', format('select a from jsonb_array_elements(public.fn_lca_home() -> ''adjustments'') a where a ->> ''adjustment_no'' = %L', (qa.adj(p_settlement)).adjustment_no))::jsonb; end $$;

create function qa.year_world() returns void language plpgsql as $$
declare r record; v text; begin
  -- rates of the example, and where each part of a charge is booked
  perform qa.ref($s$insert into md.hsc (row_key, hsc_code, tenant_id) select '110311', '110311', public.platform_tenant_id() where not exists (select 1 from md.hsc where hsc_code = '110311');
    delete from goods_services.duty_rate where hs_code in ('110100', '110311');
    insert into goods_services.duty_rate (country_code, hs_code, duty_pct, effective_from) values ('EG', '110100', 10, '2018-01-01'), ('EG', '110311', 30, '2018-01-01')$s$);
  for r in select * from (values ('DUTY', 'COST_OF_GOODS', 'NO', '1300'), ('MONTHLY_CHARGE', 'EXPENSE', 'NO', '6100'), ('VAT_ON_MONTHLY_CHARGE', 'RECEIVABLE', 'YES', '1400'), ('VAT', 'RECEIVABLE', 'YES', '1400')) x (part, acc, back, no) loop
    perform qa.call_as('manager', 'fn_obl_treatment_save', jsonb_build_object('component', r.part, 'accounting', r.acc, 'recovery', r.back, 'account', r.no, 'basis', 'QA policy 1', 'valid_from', '2018-01-01')); end loop;
  -- the product, and its recipe: 1 kg for 1 kg
  insert into goods_services.goods_services (organization_uid, item_code, description, type_code, base_uom, status, is_manufacturable) values (qa.org('A'), 'Z-FG', 'Product of the zone', 'FINISHED', 'KG', 'DRAFT', true);
end $$;
create function qa.zone_import(p_x text, p_kg numeric, p_worth numeric, p_hs text, p_day date) returns void language plpgsql as $$ declare n text := 'ZY-' || p_x; begin
  perform qa.order('PO', 'ZPO-' || p_x, jsonb_build_array(qa.line(1, 'C-MAT', p_kg)), jsonb_build_object('order_date', p_day - 40, 'approved_on', p_day - 35));
  perform qa.ship('ZIN-' || p_x, 'FIN', qa.take('ZPO-' || p_x, p_kg));
  perform qa.do('manager', qa.icd_sql(n, 'ZIN-' || p_x, jsonb_build_array(qa.dline('C-MAT', p_kg, jsonb_build_object('hs_code', p_hs, 'customs_value', p_worth))),
    jsonb_build_object('regime', 'ECONOMIC_ZONE', 'currency', 'EGP', 'fx_rate', 1, 'status', 'RELEASED', 'lodged_at', p_day, 'released_at', p_day + 5))); end $$;
create function qa.zone_export(p_x text, p_kg numeric, p_lot text, p_day date) returns void language plpgsql as $$ declare n text := 'ZX-' || p_x; begin
  perform qa.order('SO', 'ZSO-' || p_x, jsonb_build_array(qa.line(1, 'Z-FG', p_kg)), jsonb_build_object('order_date', p_day - 40, 'approved_on', p_day - 35));
  perform qa.ship('ZOUT-' || p_x, 'FOU', qa.take('ZSO-' || p_x, p_kg));
  perform qa.do('manager', qa.ecd_sql(n, 'ZOUT-' || p_x, jsonb_build_array(qa.dline('Z-FG', p_kg, jsonb_build_object('customs_value', p_kg * 20))), jsonb_build_object('status', 'RELEASED', 'lodged_at', p_day, 'released_at', p_day)));
  perform qa.do('manager', format('select public.fn_export_consumption_build(null, ''Z-FG'', %s, ''{}'', %L, ''{}'', null, %L, null, true, %L)', p_kg, p_day, qa.dl(n), jsonb_build_object('C-MAT', jsonb_build_array(p_lot)))); end $$;
create function qa.zone_make(p_no text, p_made numeric, p_kg numeric, p_lot text, p_day date) returns void language plpgsql as $$ declare v_id uuid; begin
  perform qa.call_as('manager', 'fn_ica_order_save', jsonb_build_object('order_no', p_no, 'item_code', 'Z-FG', 'planned', p_made, 'started_on', p_day - 20)); v_id := qa.find('making_order', 'order_no', p_no);
  perform qa.call_as('manager', 'fn_ica_move_save', jsonb_build_object('order_id', v_id, 'kind', 'ISSUE', 'item_code', 'C-MAT', 'qty', p_kg, 'lot_no', p_lot, 'moved_on', p_day - 10));
  perform qa.call_as('manager', 'fn_ica_move_save', jsonb_build_object('order_id', v_id, 'kind', 'SCRAP', 'item_code', 'C-MAT', 'qty', p_kg - p_made, 'lot_no', p_lot, 'loss_code', 'CUTTING', 'moved_on', p_day));
  perform qa.call_as('manager', 'fn_ica_order_step', jsonb_build_object('id', v_id, 'action', 'FINISH', 'produced', p_made, 'day', p_day)); end $$;
create function qa.figures(p_no text, p_layer text, p_pct numeric, p_more jsonb) returns uuid language plpgsql as $$ begin
  perform qa.call_as('manager', 'fn_ica_norm_save', jsonb_build_object('norm_no', p_no, 'layer', p_layer, 'item_code', 'Z-FG', 'valid_from', '2019-01-01',
    'lines', jsonb_build_array(jsonb_build_object('item_code', 'C-MAT', 'qty', 1, 'loss_basis', 'NET', 'losses', jsonb_build_array(jsonb_build_object('code', 'CUTTING', 'pct', p_pct))))) || p_more);
  return qa.find('norm', 'norm_no', p_no); end $$;
create function qa.nstep(k text, p_no text, p_action text) returns void language plpgsql as $$ begin perform qa.call_as(k, 'fn_ica_norm_step', jsonb_build_object('id', qa.find('norm', 'norm_no', p_no), 'action', p_action, 'note', null)); end $$;

create function qa.year_figures(p_accepted boolean) returns void language plpgsql as $$ declare v jsonb; begin
  -- the recipe, the 10 % that the organization asks for and the 5 % that the control authority accepts
  v := qa.do('manager', format('select public.fn_recipe_save(%L, %L)', qa.id('A'), '{"item_code": "Z-FG", "effective_from": "2019-01-01", "lines": [{"component_code": "C-MAT", "qty": 1}]}'))::jsonb;
  perform qa.do('manager', format('select public.fn_recipe_status(%L, %s, ''APPROVE'')', qa.id('A'), v ->> 'recipe_id'));
  perform qa.figures('ZF-STD', 'STANDARD', 10, '{}'); perform qa.nstep('second', 'ZF-STD', 'APPROVE');
  perform qa.figures('ZF-ASK', 'SUBMITTED', 10, jsonb_build_object('source_id', qa.find('norm', 'norm_no', 'ZF-STD'), 'application_no', 'AP-Z', 'submitted_on', '2019-01-02')); perform qa.nstep('manager', 'ZF-ASK', 'SEND');
  if not p_accepted then return; end if;
  perform qa.figures('ZF-ICA', 'ACCEPTED', 5, jsonb_build_object('source_id', qa.find('norm', 'norm_no', 'ZF-ASK'), 'document_no', 'ICA-Z', 'document_on', '2019-01-08'));
  perform qa.paper('manager', 'NORM', qa.find('norm', 'norm_no', 'ZF-ICA')); perform qa.nstep('second', 'ZF-ICA', 'APPROVE');
end $$;
/** The whole year up to the prepared settlements. Each amount comes from the app; the tests compare it with the requirement. */
create function qa.year_run(p_accepted boolean default true) returns void language plpgsql as $$ declare x text; v_need uuid; v_year uuid; v_rep uuid; v_line text; r record; begin
  perform qa.year_world();
  perform qa.do('second', qa.rpc('fn_stl_rule_step', qa.call_as('manager', 'fn_stl_rule_save', '{"regime": "ANY", "month_pct": 1.5, "part_month": "FULL", "starts_at": "REGISTERED", "vat_pct": 14, "basis": "Synthetic rule of the example", "valid_from": "2020-11-13"}'), 'APPROVE'));
  v_year := qa.call_as('manager', 'fn_fyr_save', '{"code": "2019", "starts_on": "2019-01-01", "ends_on": "2019-12-31"}')::uuid; perform qa.keep('2019', v_year);
  perform qa.zone_import('A', 1000, 400000, '110100', '2019-01-10'); perform qa.zone_import('B', 500, 100000, '110311', '2019-04-20');
  -- the guarantee for the suspended duty, and the goods in the store
  perform qa.call_as('manager', 'fn_rcv_guarantee_save', jsonb_build_object('guarantee_no', 'ZG-1', 'kind', 'LETTER', 'currency', 'EGP', 'amount', 100000, 'issued_on', '2019-01-01', 'expires_on', current_date + 300, 'covers', '["DUTY"]'::jsonb, 'scheme', 'EZN'));
  foreach x in array '{ZY-A,ZY-B}'::text[] loop
    perform qa.call_as('manager', 'fn_rcv_guarantee_move_save', jsonb_build_object('guarantee_id', qa.find('guarantee', 'guarantee_no', 'ZG-1'), 'kind', 'USE', 'amount', qa.owed(x, 'suspended'), 'component', 'DUTY', 'declaration_id', qa.decl(x)));
    perform qa.do('manager', format('select public.fn_cmp_icd_receive(null, %L, ''WH1'')', qa.decl(x)));
  end loop;
  -- 1,500 kg that the industrial authority approved, used up by both imports
  perform qa.call_as('manager', 'fn_ida_need_save', '{"need_no": "ZN-1", "layer": "APPROVED", "document_no": "DEC-Z", "document_on": "2018-12-20", "first_day": "2019-01-01", "last_day": "2019-12-31", "lines": [{"item_code": "C-MAT", "category": "RAW_MATERIAL", "qty": 1500}]}');
  v_need := qa.find('ida_need', 'need_no', 'ZN-1'); perform qa.paper('manager', 'IDA_NEED', v_need); perform qa.call_as('second', 'fn_ida_need_step', jsonb_build_object('id', v_need, 'action', 'APPROVE'));
  select l.id into v_line from cst.ida_need_line l where l.need_id = v_need;
  for r in select * from (values ('A', 1000), ('B', 500)) y (k, q) loop
    perform qa.call_as('manager', 'fn_ida_take_save', jsonb_build_object('line_id', v_line, 'qty', r.q, 'reference', 'ZT-' || r.k, 'day', '2019-01-05'));
    perform qa.call_as('manager', 'fn_ida_take_step', jsonb_build_object('id', (select t.id from cst.ida_take t where t.reference = 'ZT-' || r.k order by t.created_at limit 1), 'action', 'SHIP', 'day', '2019-01-06'));
    perform qa.call_as('manager', 'fn_ida_take_step', jsonb_build_object('id', (select t.id from cst.ida_take t where t.reference = 'ZT-' || r.k order by t.created_at limit 1), 'action', 'DECLARE', 'day', '2019-04-25', 'declaration_line_id', qa.dl('ZY-' || r.k)));
  end loop;
  perform qa.year_figures(p_accepted);
  -- made and exported
  perform qa.zone_make('ZO-1', 800, 880, 'ZY-A/1', '2019-05-31'); perform qa.zone_make('ZO-2', 400, 410, 'ZY-B/1', '2019-08-31'); perform qa.zone_make('ZO-3', 50, 60, 'ZY-B/1', '2019-09-30');
  perform qa.zone_export('1', 800, 'ZY-A/1', '2019-10-05'); perform qa.zone_export('2', 450, 'ZY-B/1', '2019-10-06');
  -- the report of the year, and a settlement for each import from it
  perform qa.do('manager', format('select public.fn_fyr_report_make(%L)', v_year));
  if not p_accepted then return; end if;
  select y.id into v_rep from cst.yearly_report y where y.year_id = v_year and y.status = 'CURRENT';
  foreach x in array '{A,B}'::text[] loop
    perform qa.call_as('manager', 'fn_stl_save', jsonb_build_object('settlement_no', 'ZS-' || x, 'line_id', qa.dl('ZY-' || x), 'cause', 'More was used than accepted', 'report_id', v_rep, 'required_on', '2026-01-10', 'counts_until', '2026-01-10'));
  end loop;
end $$;
/** Customs decides with the amounts that the app worked out from the movements, and both are paid. A rule that no official source confirms needs an exception, which a second person approves. */
create function qa.year_settle(p_pay boolean default true) returns void language plpgsql as $$ declare x text; s text; n text; c jsonb; e uuid; begin
  foreach x in array '{A,B}'::text[] loop
    s := 'ZS-' || x; n := 'ZY-' || x;
    perform qa.sstep('manager', s, 'REVIEW'); perform qa.sstep('second', s, 'APPROVE');
    if exists (select 1 from cst.fn_unconfirmed(qa.id('A')) u where u.about_id = qa.stl(s)) then
      e := qa.call_as('manager', 'fn_exc_save', jsonb_build_object('exception_no', 'QE-' || x, 'legal_basis', 'Synthetic rule of the example', 'reason', 'No official source is on record for it', 'valid_until', current_date + 10, 'records', jsonb_build_array(qa.stl(s))))::uuid;
      perform qa.paper('manager', 'RULE_EXCEPTION', e); perform qa.call_as('second', 'fn_exc_step', jsonb_build_object('id', e, 'action', 'APPROVE'));
    end if;
    perform qa.sstep('manager', s, 'SUBMIT', '{"reference": "L"}'); c := qa.sview(s) -> 'calc';
    perform qa.sstep('manager', s, 'ASSESS', (select jsonb_build_object('reference', 'ZAS-' || x, 'duty', t.principal, 'charge', c -> 'charge', 'vat', c -> 'vat', 'other_vat', t.vat_on_duty) from cst.settlement t where t.id = qa.stl(s)));
    perform qa.sstep('second', s, 'ACCEPT'); perform qa.sstep('second', s, 'AUTHORISE');
    if p_pay then
      if x = 'A' then perform qa.do('manager', qa.pay_sql(s, 'ZR-1', '{"duty": 600}')); end if;
      perform qa.do('manager', qa.pay_sql(s, 'ZR-2' || x, jsonb_build_object('duty', qa.owed(n, 'payable'), 'charge', qa.owed(n, 'payable', 'MONTHLY_CHARGE'), 'vat', qa.owed(n, 'payable', 'VAT_ON_MONTHLY_CHARGE'), 'other_vat', qa.owed(n, 'payable', 'VAT'))));
    end if;
  end loop; end $$;

/** One comparison. The expected amounts are written here from the requirement: first import A, then import B. */
create function qa.f(p_id text) returns void language plpgsql as $$
declare a boolean := p_id <= 'F06'; x text := case when p_id <= 'F06' then 'A' else 'B' end; n text; s text; v jsonb; w jsonb; c jsonb; begin
  n := 'ZY-' || x; s := 'ZS-' || x;
  perform qa.year_run(); perform qa.year_settle(); c := qa.sview(s) -> 'calc'; perform qa.act('manager');
  case when p_id in ('F01', 'F07') then
      v := qa.do('manager', format('select f from jsonb_array_elements(public.fn_stl_home() -> ''found'') f where f ->> ''year'' = ''2019'' and f ->> ''declaration_no'' = %L and f ->> ''kind'' = ''EXCESS''', n))::jsonb;
      perform qa.see('Read what was used above the accepted figures in the report of 2019', case when a then '{"qty": 40, "duty": 1600}'::jsonb else '{"qty": 7.5, "duty": 450}' end, v);
      perform qa.see('Read the duty that the settlement asks for', case when a then '{"duty": 1600}'::jsonb else '{"duty": 450}' end, (select jsonb_build_object('duty', t.principal) from cst.settlement t where t.id = qa.stl(s)));
      perform qa.see('Where the suspended duty went', case when a then '{"assessed": 40000, "discharged": 32000, "paid": 1600, "suspended": 6400}'::jsonb else '{"assessed": 30000, "discharged": 27000, "paid": 450, "suspended": 2550}' end,
        jsonb_build_object('assessed', qa.owed(n, 'assessed'), 'discharged', qa.owed(n, 'discharged'), 'paid', qa.owed(n, 'paid'), 'suspended', qa.owed(n, 'suspended')));
    when p_id in ('F02', 'F08') then
      perform qa.see('Charge of 1.5 % for each started month from the registration of the import to 10 January 2026', case when a then '{"months": 84, "charge": 2016}'::jsonb else '{"months": 81, "charge": 546.75}' end, c || jsonb_build_object('months', (select sum((k ->> 'months')::numeric) from jsonb_array_elements(c -> 'parts') k)));
    when p_id in ('F03', 'F09') then
      perform qa.see('VAT of 14 % on the charge, rounded half up', case when a then '{"vat": 282.24}'::jsonb else '{"vat": 76.55}' end, c);
    when p_id in ('F04', 'F10') then
      select jsonb_build_object('duty', sum(y.duty), 'charge', sum(y.charge), 'vat_on_charge', sum(y.vat), 'other_vat', sum(y.other_vat), 'total', sum(y.duty + y.charge + y.vat + y.other_vat)) into v from cst.settlement_payment y where y.settlement_id = qa.stl(s) and y.undone_why is null;
      perform qa.see('Add up the receipts', case when a then '{"duty": 1600, "charge": 2016, "vat_on_charge": 282.24, "other_vat": 2464, "total": 6362.24}'::jsonb else '{"duty": 450, "charge": 546.75, "vat_on_charge": 76.55, "other_vat": 273, "total": 1346.30}' end, v);
      perform qa.refuse('manager', 'Pay the same receipt once more', qa.pay_sql(s, 'ZR-2' || x, '{"duty": 1}'), 'Only 0.00 is still open');
    when p_id in ('F05', 'F11') then
      perform qa.see('Landed cost of the lot before and after', case when a then '{"before": 400000, "duty_added": 1600, "after": 401600, "per_kg_before": 400, "per_kg_after": 401.60}'::jsonb else '{"before": 100000, "duty_added": 450, "after": 100450, "per_kg_before": 200, "per_kg_after": 200.90}' end,
        (select jsonb_build_object('before', b, 'duty_added', d, 'after', b + d, 'per_kg_before', b / q, 'per_kg_after', (b + d) / q) from (select (k ->> 'base_total')::numeric as b, (k ->> 'capitalised')::numeric as d, (k ->> 'qty')::numeric as q from (select qa.aview(s) #> '{lots,0}' as k) y) z));
    else
      perform qa.see('Where the added duty lies: sold, scrapped, raw', case when a then '{"SOLD": 1280, "SCRAPPED": 128, "RAW": 192}'::jsonb else '{"SOLD": 405, "SCRAPPED": 18, "RAW": 27}' end, qa.aview(s) #> '{lots,0,places}');
  end case; end $$;
select qa.add('F' || lpad(n::text, 2, '0'), 'EZN', 'V72-09', 'F01-F12', (case when n <= 6 then 'ZY-A/1: ' else 'ZY-B/1: ' end) || (array['duty', 'additional charge', 'VAT on the charge', 'paid amount', 'landed cost', 'where the added cost lies'])[(n - 1) % 6 + 1],
  'At the end of a year the zone answers for material used above the accepted figures. A wrong amount is a wrong payment to customs and a wrong cost in the books.',
  case when n <= 6 then 'ZY-A/1 of 10 January 2019: 1,000 kg, EGP 400,000, duty 10 %; ZO-1 used 880 kg for 800 units, 840 kg accepted; 800 units exported; settled on 10 January 2026'
    else 'ZY-B/1 of 20 April 2019: 500 kg, EGP 100,000, duty 30 %; ZO-2 used 410 kg for 400 units (420 accepted), ZO-3 used 60 kg for 50 units (52.5 accepted); 450 units exported; settled on 10 January 2026' end, 'f') from generate_series(1, 12) n;
