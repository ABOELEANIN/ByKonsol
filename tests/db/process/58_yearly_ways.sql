-- One year of an economic zone from the declaration to the books (programme V7.0, section 41, scenario 3), with no amount typed in by the test:
-- the duty comes from the value and the rate of each declaration, the difference from the orders and the accepted figures.
set client_min_messages = warning;
insert into goods_services.goods_services (organization_uid, item_code, description, type_code, base_uom, status, is_manufacturable)
  select g.organization_uid, x.code, x.name, g.type_code, g.base_uom, 'DRAFT', true from goods_services.goods_services g, (values ('Z-FG', 'Product of the zone')) x (code, name) where g.item_code = 'C-MAT' on conflict do nothing;
create function t.zone_import(no text, day date, kg numeric, worth numeric, hs text) returns void language plpgsql as $$ begin
  execute t.declaration_sql(no, jsonb_build_object('acid_no', '1234567890123456789', 'regime', 'ECONOMIC_ZONE', 'currency', 'EGP', 'fx_rate', 1, 'status', 'RELEASED', 'lodged_at', day, 'released_at', day + 5,
    'lines', jsonb_build_array(jsonb_build_object('item_code', 'C-MAT', 'hs_code', hs, 'quantity', kg, 'uom', 'KG', 'customs_value', worth, 'origin_country', 'EG')))); end $$;
create function t.zone_export(no text, qty numeric, lot text, day date, more jsonb default '{}') returns void language plpgsql as $$ begin
  execute t.declaration_sql(no, jsonb_build_object('decl_type', 'ECD', 'regime', 'EXPORT', 'ucr_no', '2026000000000000019', 'status', 'RELEASED', 'lodged_at', day, 'released_at', day, 'lines', jsonb_build_array(
    jsonb_build_object('item_code', 'Z-FG', 'hs_code', '110100', 'quantity', qty, 'uom', 'KG', 'customs_value', qty * 20, 'origin_country', 'EG'))) || more);
  perform public.fn_export_consumption_build(null, 'Z-FG', qty, '{}', day, '{}', null, t.dline(no), null, true, jsonb_build_object('C-MAT', jsonb_build_array(lot))); end $$;
-- made in 2019, with the cuttings weighed: what went in is in the product or on the scale
create function t.zone_make(no text, made numeric, kg numeric, lot text, day date) returns void language plpgsql as $$ begin
  perform t.do(t.mo_sql(no, jsonb_build_object('item_code', 'Z-FG', 'planned', made, 'started_on', day - 20))); perform t.do(t.mv(no, 'ISSUE', kg, jsonb_build_object('item_code', 'C-MAT', 'lot_no', lot, 'moved_on', day - 10)));
  perform t.do(t.mv(no, 'SCRAP', kg - made, jsonb_build_object('item_code', 'C-MAT', 'lot_no', lot, 'loss_code', 'CUTTING', 'moved_on', day))); perform t.do(t.mo_step(no, 'FINISH', jsonb_build_object('produced', made, 'day', day))); end $$;
-- customs answers with the amounts that the app has worked out; nothing is typed in
create function t.assessed_as_worked_out(no text) returns void language plpgsql as $$ declare c jsonb; begin
  perform t.accepted(no); c := t.sview(no) -> 'calc';
  perform t.do(t.sstep(no, 'ASSESS', jsonb_build_object('reference', 'ZAS-' || no, 'duty', (t.stl(no)).principal, 'charge', c -> 'charge', 'vat', c -> 'vat', 'other_vat', (t.stl(no)).vat_on_duty)));
  perform t.as_person('approver'); perform t.do(t.sstep(no, 'ACCEPT')); perform t.do(t.sstep(no, 'AUTHORISE')); perform t.as_person('manager'); end $$;
set role authenticated;
select t.as_person('manager');
do $$ begin
  -- an earlier test closed the custody of the economic zone; the papers of a year before it come late
  perform t.do(format('select public.fn_zone_period_reopen(%L, ''The papers of 2019 came late'')', (select p ->> 'id' from jsonb_array_elements(public.fn_zone_home() -> 'periods') p where p ->> 'regime' = 'ECONOMIC_ZONE' and p ->> 'status' = 'CLOSED')));
  perform t.do(t.year_sql('2019', '2019-01-01', '2019-12-31'));
  perform t.zone_import('ZY-A', '2019-01-10', 1000, 400000, '110100'); perform t.zone_import('ZY-B', '2019-04-20', 500, 100000, '110311');
end $$;
select t.ok('V7.0', 'scenario 3: each import has the duty of its own value and rate: 400,000 at 10 % and 100,000 at 30 %', t.on('ZY-A', 'suspended') = 40000 and t.on('ZY-B', 'suspended') = 30000 and t.on('ZY-A', 'payable') = 0, t.taxes('ZY-A') || ' / ' || t.taxes('ZY-B'));

-- a guarantee stands for the suspended duty
do $$ begin perform t.do(t.lg('ZG-1', 100000, '{"covers": ["DUTY"], "scheme": "EZN", "issued_on": "2019-01-01"}'));
  perform t.do(t.gmove('ZG-1', 'USE', jsonb_build_object('amount', t.on(x, 'suspended'), 'component', 'DUTY', 'declaration_id', t.decl(x)))) from unnest('{ZY-A,ZY-B}'::text[]) x;
  perform t.do(t.receive_no(x)) from unnest('{ZY-A,ZY-B}'::text[]) x; end $$;
select t.ok('V7.0', 'scenario 3: two lots, and the guarantee holds the duty of both', t.balance('ZY-A') = 1000 and t.balance('ZY-B') = 500 and t.lg_now('ZG-1', 'used') = 70000, t.gua('ZG-1')::text);

-- the needs that the industrial authority approved
do $$ begin
  perform t.do(t.need_sql('ZN-1', 'APPROVED', '[{"item_code": "C-MAT", "category": "RAW_MATERIAL", "qty": 1500}]', '{"document_no": "DEC-Z", "document_on": "2018-12-20", "first_day": "2019-01-01", "last_day": "2019-12-31"}'));
  perform t.do(t.ida_file(t.need('ZN-1')) || ' returning 1'); perform t.do(t.ida_paper('IDA_NEED', t.need('ZN-1'))); perform t.as_person('approver'); perform t.do(t.need_step('ZN-1', 'APPROVE')); perform t.as_person('manager');
  perform t.do(t.take_sql('ZN-1', q, 'ZPO-' || x, '{"day": "2019-01-05"}')) from (values ('ZY-A', 1000), ('ZY-B', 500)) v (x, q);
  perform t.do(t.take_step('ZPO-' || x, 'SHIP', '{"day": "2019-01-06"}')) from unnest('{ZY-A,ZY-B}'::text[]) x;
  perform t.do(t.take_step('ZPO-' || x, 'DECLARE', jsonb_build_object('declaration_line_id', t.dline(x), 'day', '2019-04-25'))) from unnest('{ZY-A,ZY-B}'::text[]) x; end $$;
select t.ok('V7.0', 'scenario 3: both imports use up the approved needs', t.free('ZN-1') = 0, t.free('ZN-1')::text);
select t.refused('V7.0', 'scenario 3: and one kilogram more is not approved', t.take_sql('ZN-1', 1, 'ZPO-X', '{"day": "2019-05-01"}'), 'left|free|Only');

-- the figures: the organization asks for 10 % of loss, the control authority accepts 5 %
do $$ declare r text; begin
  execute format('select public.fn_recipe_save(%L, %L)', t.id('NILE'), jsonb_build_object('item_code', 'Z-FG', 'effective_from', '2019-01-01', 'lines', jsonb_build_array(jsonb_build_object('component_code', 'C-MAT', 'qty', 1)))) into r;
  perform t.do(t.recipe_do((r::jsonb ->> 'recipe_id')::bigint, 'APPROVE'));
  perform t.do(t.figures('ZF-STD', 'STANDARD', jsonb_build_array(t.line('C-MAT', 1, 'NET', '[{"code": "CUTTING", "pct": 10}]')), '{"item_code": "Z-FG", "valid_from": "2019-01-01"}')); perform t.as_person('approver'); perform t.do(t.nstep('ZF-STD', 'APPROVE')); perform t.as_person('manager');
  perform t.do(t.figures('ZF-ASK', 'SUBMITTED', jsonb_build_array(t.line('C-MAT', 1, 'NET', '[{"code": "CUTTING", "pct": 10}]')), jsonb_build_object('item_code', 'Z-FG', 'valid_from', '2019-01-01', 'source_id', t.norm_id('ZF-STD'), 'application_no', 'AP-Z', 'submitted_on', '2019-01-02'))); perform t.do(t.nstep('ZF-ASK', 'SEND'));
  perform t.do(t.figures('ZF-ICA', 'ACCEPTED', jsonb_build_array(t.line('C-MAT', 1, 'NET', '[{"code": "CUTTING", "pct": 5}]')), jsonb_build_object('item_code', 'Z-FG', 'valid_from', '2019-01-01', 'source_id', t.norm_id('ZF-ASK'), 'document_no', 'ICA-Z', 'document_on', '2019-01-08'))); end $$;
select t.as_person('approver');
select t.refused('V7.0', 'scenario 3: accepted figures need the decision of the authority', t.nstep('ZF-ICA', 'APPROVE'), 'document|decision|paper');
select t.as_person('manager');
do $$ begin perform t.do(t.doc_send('ZF-ICA') || ' returning 1'); perform t.do(t.doc('ZF-ICA', 'DECISION')); perform t.as_person('approver'); perform t.do(t.nstep('ZF-ICA', 'APPROVE')); perform t.as_person('manager'); end $$;

-- production and export. Import A: 880 kg for 800. Import B: 410 kg for 400, and 60 kg for 50
do $$ begin perform t.zone_make('ZO-1', 800, 880, 'ZY-A/1', '2019-05-31'); perform t.zone_make('ZO-2', 400, 410, 'ZY-B/1', '2019-08-31'); perform t.zone_make('ZO-3', 50, 60, 'ZY-B/1', '2019-09-30'); end $$;
select t.refused('V7.0', 'scenario 3: an export without its port of filing', format('select t.zone_export(''ZX-0'', 1, ''ZY-A/1'', ''2019-10-01'', %L)', '{"customs_office": null}'), 'fil');
select t.refused('V7.0', 'scenario 3: an export without its port of loading', format('select t.zone_export(''ZX-0'', 1, ''ZY-A/1'', ''2019-10-01'', %L)', '{"loading_place": null}'), 'load');
do $$ begin perform t.zone_export('ZX-1', 800, 'ZY-A/1', '2019-10-05'); perform t.zone_export('ZX-2', 450, 'ZY-B/1', '2019-10-06'); end $$;
select t.ok('V7.0', 'scenario 3: what was exported left the custody: 200 of 1,000 and 50 of 500 are still there', t.balance('ZY-A') = 200 and t.balance('ZY-B') = 50, t.balance('ZY-A') || ' ' || t.balance('ZY-B'));

-- the year
do $$ begin perform t.do(format('select public.fn_fyr_report_make(%L)', t.yr('2019'))); end $$;
select t.ok('V7.0', 'scenario 3: import A bears 40 kg too much at 40 a kilogram, import B 7.5 kg at 60; the 10 kg that B saved take nothing off',
  (t.found_in('2019', 'ZY-A') ->> 'qty')::numeric = 40 and (t.found_in('2019', 'ZY-A') ->> 'duty')::numeric = 1600 and (t.found_in('2019', 'ZY-B') ->> 'qty')::numeric = 7.5 and (t.found_in('2019', 'ZY-B') ->> 'duty')::numeric = 450, concat_ws(' ', t.found_in('2019', 'ZY-A'), t.found_in('2019', 'ZY-B')));
do $$ begin perform t.do(t.stl_sql('ZS-' || right(x, 1), x, null, jsonb_build_object('report_id', (t.rep('2019')).id, 'required_on', '2026-01-10', 'counts_until', '2026-01-10'))) from unnest('{ZY-A,ZY-B}'::text[]) x; end $$;
select t.ok('V7.0', 'scenario 3: the principal comes from the report, the charge from the day of each import: 1,600 for 84 months and 450 for 81',
  (t.stl('ZS-A')).principal = 1600 and t.calc('ZS-A', 'charge') = 2016 and t.calc('ZS-A', 'vat') = 282.24 and (t.stl('ZS-B')).principal = 450 and t.calc('ZS-B', 'charge') = 546.75 and t.calc('ZS-B', 'vat') = 76.55, concat_ws(' ', t.sview('ZS-A') -> 'calc', t.sview('ZS-B') -> 'calc'));

-- customs, the money, the cost
do $$ begin perform t.assessed_as_worked_out('ZS-A'); perform t.assessed_as_worked_out('ZS-B'); end $$;
select t.ok('V7.0', 'scenario 3: of 40,000 suspended, 32,000 left with the exports, 1,600 are due now and 6,400 stay suspended', t.on('ZY-A', 'payable') = 1600 and t.on('ZY-A', 'suspended') = 6400 and t.on('ZY-A', 'discharged') = 32000 and t.on('ZY-A', 'payable', 'MONTHLY_CHARGE') = 2016 and t.on('ZY-A', 'payable', 'VAT_ON_MONTHLY_CHARGE') = 282.24, t.o('ZY-A')::text);
do $$ begin perform t.do(t.spay('ZS-A', 'ZR-1', '{"duty": 600}')); end $$;
select t.ok('V7.0', 'scenario 3: 600 paid leave 1,000 of duty and the whole charge', t.on('ZY-A', 'payable') = 1000 and t.on('ZY-A', 'payable', 'MONTHLY_CHARGE') = 2016, t.o('ZY-A')::text);
select t.ok('V7.0', 'scenario 3: the landed cost of both is prepared by itself, each for its own import', (select bool_and((t.auto(x)).status = 'DRAFT' and (t.auto(x)).line_id = t.dline('ZY-' || right(x, 1)) and (select sum(amount) from cst.cost_adjustment_part where adjustment_id = (t.auto(x)).id) = (t.stl(x)).principal + (t.stl(x)).vat_on_duty + (t.sview(x) #>> '{calc,additional}')::numeric) from unnest('{ZS-A,ZS-B}'::text[]) x), concat_ws(' ', (t.job('ZS-A')).error, (t.job('ZS-B')).error, t.auto('ZS-A'), t.sview('ZS-A') -> 'calc'));
select t.ok('V7.0', 'scenario 3: Finance reads before and after: 800 of 1,000 kg are sold, 80 were scrapped, 120 lie in stock', (select (k -> 'places' ->> 'SOLD')::numeric = 1280 and (k -> 'places' ->> 'SCRAPPED')::numeric = 128 and (k -> 'places' ->> 'RAW')::numeric = 192 and (k #>> '{original,goods}')::numeric = 400000
  from jsonb_array_elements(t.aview((t.auto('ZS-A')).adjustment_no) -> 'lots') k), t.aview((t.auto('ZS-A')).adjustment_no)::text);

-- the steps of the year itself
do $$ declare p record; begin for p in select id from cst.fiscal_period where year_id = t.yr('2019') loop perform public.fn_fyr_period_lock(p.id, true); end loop;
  perform t.do(t.ystep('2019', x)) from unnest('{PRODUCTION_REVIEW,INVENTORY_REVIEW,ICA_EVIDENCE,CUSTOMS_REVIEW,FINANCE_REVIEW}'::text[]) x; perform t.as_person('approver'); perform t.do(t.ystep('2019', 'APPROVAL')); perform t.as_person('manager');
  perform t.do(t.ystep('2019', 'SUBMITTED', 'Z-1')); perform t.do(t.ystep('2019', 'ACKNOWLEDGED', 'Z-2')); perform t.decision('YEARLY_REPORT', (t.rep('2019')).id); perform t.do(t.ystep('2019', 'CUSTOMS_CLOSED', 'Z-3')); perform t.do(t.ystep('2019', 'FINANCE_ACKNOWLEDGED')); perform t.do(t.ystep('2019', 'POSTING_CHECKED')); end $$;
select t.ok('V7.0', 'scenario 3: customs and Finance are done, but the year waits for the settlements, the guarantee and the costs', t.waits_for('2019') = 'SETTLEMENTS DIFFERENCES GUARANTEES COSTS', t.waits_for('2019'));
select t.as_person('approver');
select t.refused('V7.0', 'scenario 3: so it is not closed', format('select public.fn_fyr_close(%L, true)', t.yr('2019')), 'settlement of this year is still open');
select t.as_person('manager');

-- the rest of the money, in the amounts that the ledger still asks for
do $$ declare k text; i text; begin foreach k in array '{A,B}'::text[] loop i := 'ZY-' || k;
  perform t.do(t.spay('ZS-' || k, 'ZR-2' || k, jsonb_build_object('duty', t.on(i, 'payable'), 'charge', t.on(i, 'payable', 'MONTHLY_CHARGE'), 'vat', t.on(i, 'payable', 'VAT_ON_MONTHLY_CHARGE'), 'other_vat', t.on(i, 'payable', 'VAT'))));
  perform t.decision('SETTLEMENT', (t.stl('ZS-' || k)).id); perform t.do(t.sstep('ZS-' || k, 'CLOSE', '{"reference": "ZC"}')); end loop; end $$;
select t.ok('V7.0', 'scenario 3: both are paid, and nothing is due any more', t.sview('ZS-A') ->> 'paid' = 'PAID' and t.sview('ZS-B') ->> 'paid' = 'PAID' and (select sum(t.on(i, 'payable', c)) = 0 from unnest('{ZY-A,ZY-B}'::text[]) i, unnest('{DUTY,VAT,MONTHLY_CHARGE,VAT_ON_MONTHLY_CHARGE}'::text[]) c));
select t.refused('V7.0', 'scenario 3: a closed settlement takes no more money', t.spay('ZS-A', 'ZR-9', '{"duty": 40}'), 'allowed first');
select t.ok('V7.0', 'scenario 3: 80 % of import A left with the exports, 1,600 are paid, 6,400 stay suspended', t.on('ZY-A', 'discharged') = 32000 and t.on('ZY-A', 'paid') = 1600 and t.on('ZY-A', 'suspended') = 6400 and t.on('ZY-B', 'discharged') = 27000 and t.on('ZY-B', 'paid') = 450 and t.on('ZY-B', 'suspended') = 2550, concat_ws(' ', t.o('ZY-A'), t.o('ZY-B')));

-- the guarantee keeps only what is still suspended
do $$ begin perform t.do(t.gmove('ZG-1', 'RELEASE', jsonb_build_object('amount', t.on(i, 'assessed') - t.on(i, 'suspended'), 'component', 'DUTY', 'reference', 'ZGR', 'declaration_id', t.decl(i)))) from unnest('{ZY-A,ZY-B}'::text[]) i;
  perform t.do(t.ystep('2019', 'GUARANTEE_ADJUSTED', 'ZGR')); end $$;
select t.ok('V7.0', 'scenario 3: 8,950 of the guarantee stay in use, as much as is suspended', t.lg_now('ZG-1', 'used') = 8950 and t.on('ZY-A', 'suspended') + t.on('ZY-B', 'suspended') = 8950, t.gua('ZG-1')::text);
select t.refused('V7.0', 'scenario 3: more than was used is not given back', t.gmove('ZG-1', 'RELEASE', jsonb_build_object('amount', 6401, 'component', 'DUTY', 'reference', 'ZGX', 'declaration_id', t.decl('ZY-A'))), 'Only 6400');

-- Finance takes both into its books, and the books are read in
do $$ declare k text; n text; begin foreach k in array '{A,B}'::text[] loop n := (t.auto('ZS-' || k)).adjustment_no;
  perform t.do(t.adj_sql(n, 'ZY-' || k, jsonb_build_object('settlement_id', (t.stl('ZS-' || k)).id, 'cause', 'ICA_DEVIATION', 'reference', null, 'finance_person', t.id('finance')))); perform t.agree(n);
  perform t.as_person('finance'); perform t.do(t.astep(n, 'NOTIFIED')); perform t.do(t.astep(n, 'ACKNOWLEDGED')); perform t.do(t.astep(n, 'TREATED')); perform t.as_person('manager');
  perform t.do(t.astep(n, 'POSTED', jsonb_build_object('reference', 'ZJ-' || k)));
  perform t.do(t.books_sql('ZJ-' || k, (select sum((p ->> 'amount')::numeric) from jsonb_array_elements(t.aview(n) -> 'parts') p))); perform t.do(t.astep(n, 'RECONCILED')); perform t.keep('ZAD-' || k, (t.adj(n)).id); end loop; end $$;
reset role;
select t.ok('V7.0', 'scenario 3: what Finance booked is what customs was paid, part by part', (select bool_and(coalesce(p.amount, 0) = s.amount) from (values ('A', 'DUTY_PRINCIPAL_DUE', 1600), ('A', 'ADDITIONAL_CUSTOMS_CHARGE', 2016), ('A', 'VAT_ON_ADDITIONAL_CUSTOMS_CHARGE', 282.24), ('A', 'OTHER_VAT_ADJUSTMENT', 2464), ('B', 'DUTY_PRINCIPAL_DUE', 450), ('B', 'ADDITIONAL_CUSTOMS_CHARGE', 546.75), ('B', 'VAT_ON_ADDITIONAL_CUSTOMS_CHARGE', 76.55)) s (k, code, amount)
  left join cst.cost_adjustment_part p on p.adjustment_id = t.id('ZAD-' || s.k) and p.code = s.code)
  and (select sum(amount) from cst.cost_adjustment_part where adjustment_id in (t.id('ZAD-A'), t.id('ZAD-B'))) = (select sum(duty + charge + vat + other_duty + other_vat) from cst.settlement_payment where settlement_id in ((t.stl('ZS-A')).id, (t.stl('ZS-B')).id)));
set role authenticated;
select t.ok('V7.0', 'scenario 3: then nothing is open', t.waits_for('2019') is null, t.waits_for('2019'));
select t.refused('V7.0', 'scenario 3: the one who prepared the report does not close the year', format('select public.fn_fyr_close(%L, true)', t.yr('2019')), 'Another person');
select t.as_person('approver');
do $$ begin perform public.fn_fyr_close(t.yr('2019'), true); end $$;
select t.as_person('manager');
select t.ok('V7.0', 'scenario 3: the year is closed', exists (select 1 from jsonb_array_elements(public.fn_fyr_home() -> 'years') y where y ->> 'code' = '2019' and y ->> 'status' = 'CLOSED'));
do $$ begin perform t.do(t.mo_sql('ZO-9', '{"item_code": "Z-FG", "started_on": "2019-06-01"}')); end $$;
select t.refused('V7.0', 'scenario 3: and no material is written into it any more', t.mv('ZO-9', 'ISSUE', 1, '{"item_code": "C-MAT", "lot_no": "ZY-A/1", "moved_on": "2019-06-02"}'), 'The period of|closed');
reset role;
