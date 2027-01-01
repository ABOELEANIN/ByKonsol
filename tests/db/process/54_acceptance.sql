-- The acceptance scenarios of the programme V6.0 (section 79) with their own numbers, where no earlier file has them. docs/engineering/acceptance.json names the check of each of the 100.
set client_min_messages = warning;
insert into goods_services.goods_services (organization_uid, item_code, description, type_code, base_uom, status)
  select g.organization_uid, x.code, x.name, g.type_code, g.base_uom, 'DRAFT' from goods_services.goods_services g, (values ('A-FG', 'Accepted product'), ('A-FG2', 'Product under its figures'), ('A-FG3', 'Product of home use material'), ('A-FG4', 'Product with waste'), ('A-FG5', 'Product of two factories')) x (code, name) where g.item_code = 'C-MAT' on conflict do nothing;
create function t.year_row(product text) returns jsonb language sql as $$ select r from jsonb_array_elements(public.fn_fyr_rows(current_date - 90, current_date)) r where r ->> 'product' = year_row.product and r ->> 'material' = 'C-MAT' limit 1 $$;
create function t.lot_row(icd text) returns jsonb language sql as $$ select r from jsonb_array_elements(public.fn_fyr_rows(current_date - 90, current_date)) r where r ->> 'declaration_no' = icd $$;
create function t.versus(product text) returns jsonb language sql as $$ select c from jsonb_array_elements(public.fn_ica_compare(current_date - 90, current_date)) c where c ->> 'material' = 'C-MAT' and c ->> 'item_code' = product $$;
create function t.agreed_settlement(no text, duty numeric, charge numeric, vat numeric) returns void language plpgsql as $$ begin
  perform t.accepted(no); perform t.do(t.sstep(no, 'ASSESS', jsonb_build_object('reference', 'AS-' || no, 'duty', duty, 'charge', charge, 'vat', vat)));
  perform t.as_person('approver'); perform t.do(t.sstep(no, 'ACCEPT')); perform t.do(t.sstep(no, 'AUTHORISE')); perform t.as_person('manager'); end $$;
create function t.old_day() returns jsonb language sql as $$ select t.on_day(current_date - 100) $$;
grant select, insert on t.ids to authenticated;
set role authenticated;
select t.as_person('manager');

-- final importation and drawback
do $$ begin execute t.declaration_sql('A-01', '{"regime": "HOME_USE", "lines": [{"item_code": "C-MAT", "hs_code": "110100", "quantity": 1000, "uom": "KG", "customs_value": 1000000}]}'); end $$;
select t.ok('V6.0', '1: 1,000,000 at 10 % and 14 % VAT on value and duty: 100,000 and 154,000', t.taxes('A-01') = '1 DUTY 1000000.00 10.0 100000.00, 1 VAT 1100000.00 14.0 154000.00', t.taxes('A-01'));
do $$ begin
  perform t.owed('A-03', 1000, 100000, 140000, '{"regime": "DRAWBACK"}', true); perform t.do(t.paid_sql('A-03', 100000)); perform t.do(t.receive_no('A-03')); perform t.export('A-X3', 600, 200000); perform t.do(t.used_sql(600, 'A-03/1', 'A-X3'));
  perform t.owed('A-13', 1000, 100000, 140000, '{}', true); perform t.do(t.paid_sql('A-13', 100000)); perform t.do(t.receive_no('A-13')); perform t.export('A-X13', 400, 200000); perform t.do(t.used_sql(400, 'A-13/1', 'A-X13'));
end $$;
select t.ok('V6.0', '3: 600 of 1,000 kg exported prove 60,000 of 100,000', (t.pick('DRW', 'A-03') ->> 'entitled')::numeric = 60000, t.pick('DRW', 'A-03')::text);
select t.refused('V6.0', '39: the VAT that was paid is not in the drawback', t.drw('A-D39', 'A-03', 60001), 'only 60000.00 is proven');
select t.ok('V6.0', '51: goods of home use were exported: no drawback for them', t.pick('DRW', 'A-13') is null);
select t.refused('V6.0', '2: ordinary drawback of a final import is zero', t.drw('A-D2', 'A-13', 1), 'imported under drawback');
do $$ begin perform t.do(t.edf('A-S51', 'A-X13', 1000000, 5)); perform t.do(t.qentry(-10, 'EXPORT', 'A-Q51', 1000, jsonb_build_object('declaration_line_id', t.dline('A-X13')))); end $$;
select t.ok('V6.0', '51: the same export has its export support, its zone entry and its origin', (t.claim('A-S51') ->> 'claimed')::numeric = 50000 and t.zone_export('A-Q51') is not null and jsonb_array_length(public.fn_coo_compare(t.used_by('A-X13'), 10000) -> 'agreements') > 0, t.claim('A-S51')::text);

-- refused goods: 200 refused, 150 returned
do $$ begin perform t.do(t.refuse('A-R15', 'A-13', 200)); perform t.leave('A-X15', 150); perform t.do(t.back('A-13', 'A-X15', 150, jsonb_build_object('reason', 'REJECTED', 'rejection_id', t.case_id('A-R15')))); end $$;
select t.ok('V6.0', '15: 200 refused and 150 exported again: 50 are still here', (select (c ->> 'rejected_qty')::numeric - (c ->> 'returned')::numeric = 50 from t.case_of('A-R15') c), t.case_of('A-R15')::text);
select t.ok('V6.0', '14: without the proof that they left nothing comes back', coalesce((t.pick('FNL', 'A-13') ->> 'entitled')::numeric, 0) = 0, t.pick('FNL', 'A-13')::text);

-- temporary admission and guarantees
do $$ begin
  perform t.owed('A-05', 1000, 100000, 0, '{"regime": "TEMP_ADMISSION"}'); perform t.do(t.receive_no('A-05')); perform t.export('A-X5', 600, 200000); perform t.do(t.used_sql(600, 'A-05/1', 'A-X5'));
  perform t.owed('A-06', 10, 400000, 0, '{"regime": "TEMP_ADMISSION"}'); perform t.owed('A-06B', 10, 350000, 0, '{"regime": "TEMP_ADMISSION"}'); perform t.owed('A-07', 10, 500000, 0, '{"regime": "TEMP_ADMISSION"}');
  perform t.do(t.rcv('guarantee', jsonb_build_object('guarantee_no', no, 'kind', 'BANK', 'currency', 'EGP', 'amount', amount, 'issued_on', current_date - 30, 'expires_on', current_date + 300))) from (values ('A-LG6', 1000000), ('A-LG7', 350000)) g (no, amount);
  perform t.do(t.gmove(no, 'USE', jsonb_build_object('amount', amount, 'declaration_id', t.decl(icd), 'moved_on', current_date))) from (values ('A-LG6', 400000, 'A-06'), ('A-LG6', 350000, 'A-06B'), ('A-LG7', 350000, 'A-07')) g (no, amount, icd);
end $$;
select t.ok('V6.0', '5: 100,000 suspended less 60,000 discharged leaves 40,000', t.on('A-05', 'outstanding') = 40000 and t.on('A-05', 'suspended') = 40000 and t.on('A-05', 'payable') = 0, t.o('A-05')::text);
select t.refused('V6.0', '5: and no money comes back', t.drw('A-D5', 'A-05', 1), 'imported under drawback');
select t.ok('V6.0', '6: a guarantee of 1,000,000 less 400,000 and 350,000 has 250,000 left', (select (g ->> 'amount')::numeric - (g ->> 'used')::numeric = 250000 from t.gua('A-LG6') g), t.gua('A-LG6')::text);
select t.ok('V6.0', '7: 500,000 needed and 350,000 covered: 150,000 stand open', (select (c ->> 'unsecured')::numeric = 150000 from jsonb_array_elements(public.fn_obl_home() -> 'cover') c where c ->> 'declaration_no' = 'A-07'));

-- 1,000 kg of three regimes in one export
do $$ begin
  perform t.owed('A-11D', 300, 30000, 0, '{"regime": "DRAWBACK"}', true); perform t.do(t.receive_no('A-11D')); perform t.owed('A-11T', 300, 30000, 0, '{"regime": "TEMP_ADMISSION"}'); perform t.do(t.receive_no('A-11T'));
  perform t.owed('A-11H', 400, 40000, 0, '{}', true); perform t.do(t.receive_no('A-11H')); perform t.export('A-X11', 1000, 30000);
  perform t.do(format('select public.fn_export_consumption_build(null, ''C-OUT'', 1000, ''{}'', current_date, ''{}'', null, %L, null, true, ''{"C-MAT": ["A-11D/1", "A-11T/1", "A-11H/1"]}'')', t.dline('A-X11')));
end $$;
select t.ok('V6.0', '11: 400 kg of home use, 300 of drawback, 300 of temporary admission: 30,000 back, 30,000 discharged, nothing for home use', (t.pick('DRW', 'A-11D') ->> 'entitled')::numeric = 30000 and t.on('A-11T', 'outstanding') = 0 and t.pick('DRW', 'A-11H') is null and (t.trace('A-11H/1') #>> '{lot,left_qty}')::numeric = 0);

-- 300 of 1,000 kg are released for the local market
do $$ begin
  perform t.owed('A-12', 1000, 10000, 0, '{"regime": "TEMP_ADMISSION"}'); perform t.do(t.receive_no('A-12')); perform t.owed('A-12L', 300, 3000, 0, jsonb_build_object('released_at', current_date - 2, 'lodged_at', current_date - 3), true);
  perform t.do(t.rel('A-RL12', 'A-12', 300)); perform t.rel_paper('A-RL12'); perform t.as_person('approver'); perform t.do(t.rel_step('A-RL12', 'APPROVE')); perform t.as_person('manager');
  perform t.do(t.rel('A-RL12', 'A-12', 300, jsonb_build_object('id', (t.rm('A-RL12')).id, 'new_line_id', t.dline('A-12L')))); perform t.do(t.rel_step('A-RL12', 'FINISH')); end $$;
select t.ok('V6.0', '12: 1,000 kg less 300 released leaves 700, and the first regime stays', t.balance('A-12') = 700 and (select regime = 'TEMP_ADMISSION' from cst.declaration where id = t.decl('A-12')));

-- industrial development: capacity, material, one approval through all its steps
do $$ begin
  perform t.do(t.ida('product_save', '{"product_no": "A-P", "name": "Acceptance", "uom": "KG", "goods": [{"item_code": "A-FG", "units": 1}]}')); perform t.do(t.cap('REGISTERED', 'A-P', null, 100000));
  perform t.do(t.figures('A-N20', 'STANDARD', jsonb_build_array(t.line('C-MAT', 1, 'NET', '[{"code": "CUTTING", "pct": 5}]')), '{"item_code": "A-FG"}')); perform t.as_person('approver'); perform t.do(t.nstep('A-N20', 'APPROVE')); perform t.as_person('manager');
  perform t.owed('A-19', 90000, 900000, 0, t.old_day() || '{"regime": "HOME_USE"}'); perform t.do(t.receive_no('A-19')); perform t.make('A-MO19', 'A-FG', 75000, 78750, 'A-19/1', greatest(current_date - 1, date_trunc('year', current_date)::date)); -- in this year, also on 1 January
  perform t.do(t.need_sql('A-AP', 'APPROVED', '[{"item_code": "J-RM", "category": "RAW_MATERIAL", "qty": 100000}, {"item_code": "J-RM2", "category": "COMPONENT", "qty": 30000}]', jsonb_build_object('document_no', 'DEC-A', 'document_on', current_date - 40)));
  perform t.do(t.ida_file(t.need('A-AP')) || ' returning 1'); perform t.do(t.ida_paper('IDA_NEED', t.need('A-AP'))); perform t.as_person('approver'); perform t.do(t.need_step('A-AP', 'APPROVE')); perform t.as_person('manager');
end $$;
select t.ok('V6.0', '19: 75,000 made of 100,000 registered are 75 %', (select (p ->> 'actual')::numeric = 75000 and (p ->> 'actual')::numeric / (p ->> 'registered')::numeric = 0.75 from t.of_product('A-P') p), t.of_product('A-P')::text);
select t.ok('V6.0', '20: 100,000 units at 1.05 kg need 105,000 kg', (select (l ->> 'gross')::numeric = 105000 from jsonb_array_elements(public.fn_ida_plan('{"plan": [{"item_code": "A-FG", "qty": 100000}]}') -> 'lines') l where l ->> 'item_code' = 'C-MAT'));
reset role;
insert into cst.declaration (tenant_id, country_code, direction, regime, declaration_no, currency, fx_rate, status) values (t.id('NILE'), 'EG', 'IMPORT', 'HOME_USE', 'A-ICD', 'USD', 1, 'DRAFT');
insert into cst.declaration_line (declaration_id, tenant_id, line_no, organization_uid, item_code, hs_code, quantity, uom, customs_value) select t.decl('A-ICD'), t.id('NILE'), 1, core.tenant_org(t.id('NILE')), 'J-RM', '110100', 75000, g.base_uom, 100 from goods_services.goods_services g where g.organization_uid = core.tenant_org(t.id('NILE')) and g.item_code = 'J-RM';
alter table cst.declaration disable trigger user;
update cst.declaration set status = 'RELEASED', released_at = now() where declaration_no = 'A-ICD';
alter table cst.declaration enable trigger user;
create function pg_temp.taken(ref text) returns numeric language sql as $$ select sum(qty) from cst.ida_take where reference = ref $$;
create function pg_temp.second() returns numeric language sql as $$ select f.free from cst.fn_ida_free((t.nl('A-AP', 2)).id) f $$;
create table t.t_seen (step text, taken numeric, free numeric);
grant select, insert on t.t_seen to authenticated;
set role authenticated;
do $$ begin
  perform t.do(t.take_sql('A-AP', 20000, 'A-PO22')); insert into t.t_seen select 'ORDER', sum(qty), t.free('A-AP') from cst.ida_take where reference = 'A-PO22';
  perform t.do(t.take_step('A-PO22', 'SHIP')); insert into t.t_seen select 'SHIPMENT', sum(qty), t.free('A-AP') from cst.ida_take where reference = 'A-PO22';
  perform t.do(t.take_step('A-PO22', 'DECLARE', jsonb_build_object('declaration_line_id', t.dline('A-ICD')))); insert into t.t_seen select 'CUSTOMS', sum(qty), t.free('A-AP') from cst.ida_take where reference = 'A-PO22';
  perform t.do(t.take_step('A-PO22', 'USE')); insert into t.t_seen select 'USED', sum(qty), t.free('A-AP') from cst.ida_take where reference = 'A-PO22';
end $$;
select t.ok('V6.0', '22: 20,000 kg from the order to customs use the approval once, 80,000 stay free at every step', (select count(*) = 4 and bool_and(taken = 20000 and free = 80000) from t.t_seen), (select string_agg(step || ' ' || taken || ' ' || free, ', ') from t.t_seen));
do $$ begin perform t.do(t.take_sql('A-AP', 55000, 'A-PO21')); perform t.do(t.take_step('A-PO21', 'SHIP')); perform t.do(t.take_step('A-PO21', 'DECLARE', jsonb_build_object('declaration_line_id', t.dline('A-ICD')))); perform t.do(t.take_step('A-PO21', 'USE')); perform t.do(t.take_sql('A-AP', 15000, 'A-PO21B')); end $$;
select t.ok('V6.0', '21: 100,000 approved less 75,000 used and 15,000 reserved leaves 10,000', t.free('A-AP') = 10000 and (select sum(qty) filter (where stage = 'USED') = 75000 from cst.ida_take where line_id = (t.nl('A-AP')).id), t.free('A-AP')::text);
do $$ begin perform t.do(t.ida('take_save', jsonb_build_object('line_id', (t.nl('A-AP', 2)).id, 'qty', 30000, 'reference', 'A-PO23'))); perform t.do(t.take_step('A-PO23', 'SHIP', '{"qty": 12000}')); end $$;
select t.ok('V6.0', '23: 30,000 reserved less 12,000 on their way leaves 18,000 reserved', (select sum(qty) filter (where stage = 'RESERVED') = 18000 and sum(qty) = 30000 from cst.ida_take where reference = 'A-PO23'));

-- local content: worked out, declared, certified
do $$ begin
  perform t.do(t.lc_sql('A-L33', 'CALCULATION', 'COMPONENTS', '[{"kind": "COMPONENT", "item_code": "J-RM", "value": 400000, "made_in": "EG", "local_pct": 100, "evidence": "Letter"}, {"kind": "COMPONENT", "item_code": "J-RM2", "value": 600000, "made_in": "CN"}]'));
  perform t.do(t.lc_sql('A-L35', 'CALCULATION', 'COMPONENTS', '[{"kind": "COMPONENT", "item_code": "J-RM", "value": 47, "made_in": "EG", "local_pct": 100, "evidence": "Letter"}, {"kind": "COMPONENT", "item_code": "J-RM2", "value": 53, "made_in": "CN"}]'));
  perform t.as_person('approver'); perform t.do(t.lc_step('A-L35', 'APPROVE')); perform t.as_person('manager');
  perform t.do(t.lc_sql('A-L35D', 'DECLARATION', 'COMPONENTS', '[{"kind": "COMPONENT", "item_code": "J-RM", "value": 46, "made_in": "EG", "local_pct": 100, "evidence": "Letter"}, {"kind": "COMPONENT", "item_code": "J-RM2", "value": 54, "made_in": "CN"}]', jsonb_build_object('source_id', (t.lc('A-L35')).id, 'rule', 'Test rule')));
  perform t.as_person('approver'); perform t.do(t.lc_step('A-L35D', 'APPROVE')); perform t.as_person('manager');
  perform t.do(t.lc_sql('A-L35C', 'CERTIFICATE', 'COMPONENTS', '[{"kind": "COMPONENT", "item_code": "J-RM", "value": 46, "made_in": "EG", "local_pct": 100, "evidence": "Letter"}, {"kind": "COMPONENT", "item_code": "J-RM2", "value": 54, "made_in": "CN"}]', jsonb_build_object('source_id', (t.lc('A-L35D')).id, 'stated_pct', 43, 'document_no', 'CERT-A', 'document_on', current_date, 'valid_from', current_date)));
end $$;
select t.ok('V6.0', '33: 400,000 of 1,000,000 are 40 %', (t.lc('A-L33')).pct = 40, (t.lc('A-L33')).pct::text);
select t.ok('V6.0', '35: 47 % worked out, 46 % declared, 43 % by the authority stay beside each other', (t.lc('A-L35')).pct = 47 and (t.lc('A-L35D')).pct = 46 and (t.lc('A-L35C')).stated_pct = 43);

-- the mass balance of an order
do $$ begin perform t.do(t.figures('A-N27', 'STANDARD', jsonb_build_array(t.line('C-MAT', 1)), '{"item_code": "A-FG4"}')); perform t.as_person('approver'); perform t.do(t.nstep('A-N27', 'APPROVE')); perform t.as_person('manager');
  perform t.owed('A-27', 3000, 3000, 0, t.old_day() || '{"regime": "HOME_USE"}'); perform t.do(t.receive_no('A-27'));
  perform t.do(t.mo_sql(o, '{"item_code": "A-FG4"}')) from unnest('{A-MO27,A-MO28}'::text[]) o;
  perform t.do(t.mv(o, k, q, jsonb_strip_nulls(jsonb_build_object('item_code', 'C-MAT', 'loss_code', l, 'lot_no', 'A-27/1')))) from (values ('A-MO27', 'ISSUE', 1000, null), ('A-MO27', 'SCRAP', 50, 'CUTTING'), ('A-MO27', 'WASTE', 30, 'NON_RECOVERABLE_WASTE'), ('A-MO27', 'LOSS', 20, 'EVAPORATION'),
    ('A-MO28', 'ISSUE', 1000, null), ('A-MO28', 'SCRAP', 80, 'CUTTING')) m (o, k, q, l);
  perform t.do(t.mo_step(o, 'FINISH', '{"produced": 900}')) from unnest('{A-MO27,A-MO28}'::text[]) o; end $$;
create function pg_temp.bal(o text) returns jsonb language sql as $$ select c from jsonb_array_elements(public.fn_ica_balance(current_date - 60, current_date, 'ORDER')) c where c ->> 'key' = o and c ->> 'item_code' = 'C-MAT' $$;
select t.ok('V6.0', '27: 1,000 in are 900 in the product, 50 scrap, 30 waste and 20 loss', (select (b ->> 'issued')::numeric = 1000 and (b ->> 'content')::numeric = 900 and (b ->> 'scrap')::numeric = 50 and (b ->> 'unexplained')::numeric = 0 from pg_temp.bal('A-MO27') b), pg_temp.bal('A-MO27')::text);
select t.ok('V6.0', '28: 1,000 in and 980 explained: 20 are named as not explained', (pg_temp.bal('A-MO28') ->> 'unexplained')::numeric = 20, pg_temp.bal('A-MO28')::text);

-- organization 1.08, authority 1.05, really 1.075
reset role;
insert into cst.norm (tenant_id, layer, norm_no, item_code, uom, valid_from, status, approved_at) values (t.id('NILE'), 'STANDARD', 'A-N53', 'A-FG2', 'KG', current_date - 200, 'DRAFT', now());
insert into cst.norm_line (norm_id, tenant_id, line_no, item_code, net_qty, gross_qty, uom) select id, tenant_id, 1, 'C-MAT', 1, 1.08, 'KG' from cst.norm where norm_no = 'A-N53';
update cst.norm set status = 'APPROVED' where norm_no = 'A-N53';
do $$ begin perform t.accept('A-A53', 'A-FG2', 1.05, current_date - 200, null); perform t.accept('A-A56', 'A-FG', 1.10, current_date - 200, null); perform t.accept('A-A61', 'A-FG3', 1, current_date - 200, null); perform t.accept('A-A68', 'A-FG4', 1, current_date - 200, null); perform t.accept('A-A32', 'A-FG5', 1.05, current_date - 200, null); end $$;
set role authenticated;
do $$ begin
  perform t.owed('A-53', 110000, 1650000, 0, t.old_day() || '{"regime": "TEMP_ADMISSION"}'); perform t.do(t.receive_no('A-53')); perform t.make('A-MO53', 'A-FG2', 100000, 107500, 'A-53/1', current_date - 1);
  perform t.owed('A-61', 2000, 20000, 0, t.old_day() || '{"regime": "HOME_USE"}', true); perform t.do(t.receive_no('A-61')); perform t.make('A-MO61', 'A-FG3', 1000, 1100, 'A-61/1', current_date - 1);
  perform t.owed('A-68', 2000, 20000, 0, t.old_day() || '{"regime": "TEMP_ADMISSION"}'); perform t.do(t.receive_no('A-68'));
  perform t.owed('A-26', 2000, 20000, 0, t.old_day() || '{"regime": "TEMP_ADMISSION"}'); perform t.do(t.receive_no('A-26')); perform t.make('A-MO26', 'A-FG5', 1000, 1070, 'A-26/1', current_date - 1);
end $$;
select t.ok('V6.0', '53: 1.08 of the organization and 1.05 of the authority stay, 0.03 apart', (t.nline('A-N53')).gross_qty = 1.08 and (t.nline('A-A53')).gross_qty = 1.05 and (t.nline('A-N53')).gross_qty - (t.nline('A-A53')).gross_qty = 0.03);
select t.ok('V6.0', '54: 108,000, 105,000 and 107,500 kg: 500 under the own figures, 2,500 over the accepted ones', (select (v ->> 'standard')::numeric = 108000 and (v ->> 'accepted')::numeric = 105000 and (v ->> 'actual')::numeric = 107500 and (v ->> 'operational_variance')::numeric = -500 and (v ->> 'settlement_variance')::numeric = 2500 from t.versus('A-FG2') v), t.versus('A-FG2')::text);
select t.ok('V6.0', '60: what was really used is recorded, and the excess is an exception', t.versus('A-FG2') -> 'flags' ? 'OVER_ACCEPTED');
select t.ok('V6.0', '55: 2,500 kg at a duty of 15 are 37,500', (t.year_row('A-FG2') ->> 'excess')::numeric = 2500 and (t.year_row('A-FG2') ->> 'duty')::numeric = 37500, t.year_row('A-FG2')::text);
select t.ok('V6.0', '61: duty of a final import is not asked for a second time', coalesce((t.year_row('A-FG3') ->> 'duty')::numeric, 0) = 0 and (t.versus('A-FG3') ->> 'settlement_variance')::numeric = 0, t.versus('A-FG3')::text);
select t.ok('V6.0', '56: 3,750 kg less than accepted for one product take nothing off the 2,500 of another', (t.versus('A-FG') ->> 'actual')::numeric = 78750 and (t.versus('A-FG') ->> 'accepted')::numeric = 82500 and coalesce((t.year_row('A-FG') ->> 'excess')::numeric, 0) = 0 and (t.year_row('A-FG2') ->> 'excess')::numeric = 2500, t.versus('A-FG')::text);

-- 100 kg too much that are 100 kg of scrap are 100 kg
do $$ begin perform t.do(t.mo_sql('A-MO68', '{"item_code": "A-FG4"}')); perform t.do(t.mv('A-MO68', 'ISSUE', 1100, '{"item_code": "C-MAT", "lot_no": "A-68/1"}')); perform t.do(t.mv('A-MO68', 'SCRAP', 100, '{"item_code": "C-MAT", "lot_no": "A-68/1", "loss_code": "CUTTING"}')); perform t.do(t.mo_step('A-MO68', 'FINISH', '{"produced": 1000}')); end $$;
select t.ok('V6.0', '68: 100 kg too much that became 100 kg of scrap are counted once', (t.lot_row('A-68') ->> 'excess')::numeric = 100 and (pg_temp.bal('A-MO68') ->> 'unexplained')::numeric = 0, coalesce(t.lot_row('A-68')::text, '-') || pg_temp.bal('A-MO68')::text);
select t.ok('V6.0', '26: 1,070 used less 1,050 accepted is 20 too much', (t.lot_row('A-26') ->> 'accepted')::numeric = 1050 and (t.lot_row('A-26') ->> 'excess')::numeric = 20, t.lot_row('A-26')::text);

-- scrap: 100 less 40 used again and 30 sold
do $$ begin perform t.do(t.mo_sql('A-MO30', '{"item_code": "I-FG"}')); perform t.do(t.mv('A-MO30', 'ISSUE', 100, '{"item_code": "I-RM2"}')); perform t.do(t.mv('A-MO30', 'SCRAP', 100, '{"item_code": "I-RM2", "loss_code": "CUTTING"}'));
  perform t.do(t.ica('move_save', jsonb_build_object('kind', 'SCRAP_OUT', 'item_code', 'I-RM2', 'qty', q, 'reference', r))) from (values (40, 'Used again in A-MO31'), (30, 'Sold with D-30')) x (q, r); end $$;
select t.ok('V6.0', '30: 100 scrap less 40 used again and 30 sold leaves 30', (select (s ->> 'left')::numeric = 30 from jsonb_array_elements(public.fn_ica_home() -> 'scrap') s where s ->> 'item_code' = 'I-RM2'), (public.fn_ica_home() -> 'scrap')::text);

-- one product, two factories, two approvals; and a machine over a leap day
reset role;
insert into goods_services.site (organization_uid, site_code, name_ar) select core.tenant_org(t.id('NILE')), c, c from unnest('{A-S1,A-S2}'::text[]) c;
with n as (insert into cst.norm (tenant_id, layer, norm_no, item_code, site_code, uom, valid_from, document_no, document_on, status, approved_at) select t.id('NILE'), 'ACCEPTED', 'A-A32' || c, 'A-FG3', c, 'KG', current_date - 200, 'ICA-32', current_date - 200, 'DRAFT', now() from unnest('{A-S1,A-S2}'::text[]) c returning id, site_code)
  insert into cst.norm_line (norm_id, tenant_id, line_no, item_code, net_qty, gross_qty, uom) select id, t.id('NILE'), 1, 'C-MAT', 1, case site_code when 'A-S1' then 1.05 else 1.08 end, 'KG' from n;
update cst.norm set status = 'APPROVED' where norm_no like 'A-A32A-S%';
select t.ok('V6.0', '32: each factory has its own accepted figure, and another factory the general one', (select array_agg(l.gross_qty order by c) = '{1.05,1.08,1}' from unnest('{A-S1,A-S2,Z}'::text[]) c join cst.norm_line l on l.norm_id = cst.fn_norm_at(t.id('NILE'), 'ACCEPTED', 'A-FG3', nullif(c, 'Z'), current_date)));
select t.ok('V6.0', '10: a month over 29 February is one month, a day more begins the next, a year costs 20 % at most', (select string_agg(x.months || ':' || trim_scale(x.share_pct), ' ' order by d.day) = '1:2 2:4 12:20 13:22' from unnest(array['2024-02-28', '2024-03-15', '2025-01-15', '2025-02-01']::date[]) d (day), cst.fn_machine_share('2024-01-29', d.day, 2, 20) x), (select string_agg(x.months || ':' || trim_scale(x.share_pct), ' ' order by d.day) from unnest(array['2024-02-28', '2024-03-15', '2025-01-15', '2025-02-01']::date[]) d (day), cst.fn_machine_share('2024-01-29', d.day, 2, 20) x));
set role authenticated;

-- the same total in other kinds of loss
do $$ begin perform t.do(t.figures('A-N57', 'STANDARD', jsonb_build_array(t.line('C-MAT', 1, 'NET', '[{"code": "CUTTING", "pct": 3}, {"code": "EVAPORATION", "pct": 2}]')), '{"item_code": "A-FG5"}')); perform t.as_person('approver'); perform t.do(t.nstep('A-N57', 'APPROVE')); perform t.as_person('manager');
  perform t.do(t.figures('A-S57', 'SUBMITTED', jsonb_build_array(t.line('C-MAT', 1, 'NET', '[{"code": "CUTTING", "pct": 3}, {"code": "EVAPORATION", "pct": 2}]')), jsonb_build_object('item_code', 'A-FG5', 'source_id', t.norm_id('A-N57'), 'application_no', 'AP-57', 'submitted_on', current_date - 30))); perform t.do(t.nstep('A-S57', 'SEND'));
  perform t.do(t.figures('A-A57', 'ACCEPTED', jsonb_build_array(t.line('C-MAT', 1, 'NET', '[{"code": "CUTTING", "pct": 4}, {"code": "EVAPORATION", "pct": 1}]')), jsonb_build_object('item_code', 'A-FG5', 'source_id', t.norm_id('A-S57'), 'site_code', (select site_code from cst.making_order where site_code is not null limit 1), 'document_no', 'ICA-A57', 'document_on', current_date - 20)));
  perform t.do(t.doc_send('A-A57') || ' returning 1'); perform t.do(t.doc('A-A57', 'DECISION')); perform t.as_person('approver'); perform t.do(t.nstep('A-A57', 'APPROVE')); perform t.as_person('manager'); end $$;
select t.ok('V6.0', '57: 3 and 2 % against 4 and 1 %: the total is the same, the kinds are told', (t.nline('A-N57')).gross_qty = (t.nline('A-A57')).gross_qty and exists (select 1 from jsonb_array_elements(public.fn_ica_home() -> 'disputes') d where d ->> 'norm_no' = 'A-A57' or d ->> 'item_code' = 'A-FG5'), (public.fn_ica_home() -> 'disputes')::text);

-- export support: rate, addition, deduction
do $$ begin perform t.export('A-X37', 100, 200000); end $$;
select t.refused('V6.0', '37: an addition without its rule', t.edf('A-S37', 'A-X37', 1, 1, jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('declaration_line_id', t.dline('A-X37'), 'basis', 10000000, 'rate_pct', 5, 'addition', 50000)))), 'rule of the programme');
select t.refused('V6.0', '37: an addition below 0', t.edf('A-S37', 'A-X37', 1, 1, jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('declaration_line_id', t.dline('A-X37'), 'basis', 10000000, 'rate_pct', 5, 'addition', -1)))), 'below 0');
select t.refused('V6.0', '37: more is taken off than the support', t.edf('A-S37', 'A-X37', 1, 1, jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('declaration_line_id', t.dline('A-X37'), 'basis', 100, 'rate_pct', 5, 'deduction', 5, 'adjust_rule', 'Art. 4')))), 'above 0');
do $$ begin perform t.do(t.edf('A-S37', 'A-X37', 1, 1, jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('declaration_line_id', t.dline('A-X37'), 'basis', 10000000, 'rate_pct', 5, 'addition', 50000, 'deduction', 20000, 'adjust_rule', 'Programme, article 4'))))); end $$;
select t.ok('V6.0', '37: 10,000,000 × 5 % + 50,000 − 20,000 = 530,000', (t.claim('A-S37') ->> 'claimed')::numeric = 530000 and t.claim('A-S37') #> '{lines,0}' @> '{"addition": 50000, "deduction": 20000, "adjust_rule": "Programme, article 4"}', t.claim('A-S37')::text);

-- landed cost: what counts and what does not
do $$ begin
  perform t.owed('A-42', 1000, 50000, 150000, '{}', true); perform t.do(t.receive_no('A-42')); perform t.costs('A-42', 1000000);
  perform t.do(t.cost('A-42', 'FREIGHT', 100000, '{"stage": "ACTUAL", "invoice_ref": "A-INV42"}')); perform t.do(t.cost('A-42', 'VAT', 150000, '{"stage": "ACTUAL", "invoice_ref": "A-VAT42"}'));
  perform t.do(t.rcv('guarantee', jsonb_build_object('guarantee_no', 'A-LG42', 'kind', 'BANK', 'currency', 'EGP', 'amount', 500000, 'issued_on', current_date - 30, 'expires_on', current_date + 300)));
end $$;
select t.ok('V6.0', '42: goods 1,000,000, freight 100,000 and duty 50,000 cost 1,150,000; VAT that comes back and the guarantee do not count', t.lots('A-42', 'total') = '1150000.00', t.lots('A-42', 'total'));

-- money is exact
do $$ begin perform t.owed('A-45', 10, 100000.30, 0); perform t.do(t.lmove('A-45', 'PAYMENT', 75000.10, 'A-REC1')); perform t.agreed('A-REC1'); perform t.do(t.lmove('A-45', 'PAYMENT', 25000.20, 'A-REC2')); perform t.agreed('A-REC2'); end $$;
select t.ok('V6.0', '45: 100,000.30 less 75,000.10 and 25,000.20 is exactly 0', t.on('A-45', 'outstanding') = 0, t.o('A-45')::text);

-- fiscal year from 1 July to 30 June
select t.ok('V6.0', '64: 1 July and 30 June are in the year, the day after is not', t.period_of('23/24', '2023-07-01') is not null and t.period_of('23/24', '2024-06-30') is not null and t.period_of('23/24', '2024-06-30') <> t.period_of('23/24', '2023-07-01') and t.period_of('23/24', '2024-07-01') is null and t.period_of('23/24', '2023-06-30') is null);

-- the monthly charge
do $$ begin
  perform t.owed('A-71', 1000, 1000000, 0, t.on_day('2025-01-01')); perform t.do(t.stl_sql('A-ST71', 'A-71', 100000));
  perform t.owed('A-73', 1000, 50000, 0, t.on_day('2025-01-01') || jsonb_build_object('regime', 'ECONOMIC_ZONE', 'released_at', current_date)); perform t.do(t.receive_no('A-73')); perform t.costs('A-73', 1000000); perform t.do(t.stl_sql('A-ST73', 'A-73', 50000));
  perform t.owed('A-74', 1000, 100000, 0, t.on_day('2025-01-01')); perform t.do(t.stl_sql('A-ST74', 'A-74', 100000));
  perform t.do(t.stl_sql('A-ST72', 'A-71', 5000, '{"required_on": "2025-01-01", "counts_until": "2025-01-01"}'));
end $$;
select t.ok('V6.0', '71: 1,000,000 suspended, 100,000 due: 18,000 for 12 months, not 180,000', t.calc('A-ST71', 'charge') = 18000, t.sview('A-ST71')::text);
select t.ok('V6.0', '72: no month and no charge', t.calc('A-ST72', 'charge') = 0, t.sview('A-ST72')::text);
select t.refused('V6.0', '72: and nothing due is no settlement', t.stl_sql('A-ST72B', 'A-71', 0), 'that is due');
select t.ok('V6.0', '73: 50,000 due from an import of an economic zone for 12 months: 9,000', t.calc('A-ST73', 'charge') = 9000, t.sview('A-ST73')::text);
do $$ begin perform t.do(t.stl_sql('A-ST71', 'A-71', 100000, jsonb_build_object('id', (t.stl('A-ST71')).id))); perform t.do(t.stl_sql('A-ST71', 'A-71', 100000, jsonb_build_object('id', (t.stl('A-ST71')).id))); end $$;
select t.ok('V6.0', '75: worked out again three times it is one settlement with one amount', (select count(*) = 1 from cst.settlement where settlement_no = 'A-ST71') and t.calc('A-ST71', 'charge') = 18000 and not exists (select 1 from cst.obligation_move where line_id = t.dline('A-71')));
do $$ begin perform t.agreed_settlement('A-ST74', 100000, 18000, 2520); perform t.do(t.spay('A-ST74', 'A-R74', '{"duty": 40000, "paid_on": "2025-07-01"}')); end $$;
select t.ok('V6.0', '74: 100,000 for six months and 60,000 for six more: 14,400', t.calc('A-ST74', 'charge') = 14400, t.sview('A-ST74')::text);

-- customs assessed less than was worked out, and a part of it is paid
do $$ begin perform t.agreed_settlement('A-ST71', 85000, 15300, 2142); end $$;
select t.ok('V6.0', '65: 100,000 worked out and 85,000 assessed stay, 15,000 apart', (select sum(amount) filter (where stage = 'CALCULATED') - sum(amount) filter (where stage = 'ASSESSED') = 15000 from cst.settlement_amount where settlement_id = (t.stl('A-ST71')).id and code = 'DUTY_PRINCIPAL_DUE'), (select string_agg(stage || ' ' || code || ' ' || amount, ', ') from cst.settlement_amount where settlement_id = (t.stl('A-ST71')).id));
do $$ begin perform t.do(t.spay('A-ST71', 'A-R66', '{"duty": 60000}')); end $$;
select t.ok('V6.0', '66: 85,000 less 60,000 paid leaves 25,000', t.on('A-71', 'payable') = 25000, t.o('A-71')::text);

-- other rates from another day, each settlement keeps those of its own day
do $$ begin perform t.owed('A-76', 1000, 1000000, 0, t.on_day('2025-02-01')); perform t.do(t.rpc('fn_stl_rule_save', '{"month_pct": 2, "vat_pct": 0, "basis": "Test rule from February", "valid_from": "2026-02-01"}')); perform t.as_person('approver'); perform t.do(t.rule_step('Test rule from February', 'APPROVE')); perform t.as_person('manager');
  perform t.do(t.stl_sql('A-ST76', 'A-76', 100000, '{"required_on": "2026-02-01", "counts_until": "2026-02-01"}')); perform t.do(t.stl_sql('A-ST76B', 'A-76', 100000, '{"required_on": "2026-01-31", "counts_until": "2026-01-31"}')); end $$;
select t.ok('V6.0', '76: 2 % from February, 1.5 % the day before', t.calc('A-ST76', 'charge') = 24000 and t.calc('A-ST76B', 'charge') = 18000 and t.calc('A-ST73', 'charge') = 9000, t.sview('A-ST76B')::text);
select t.ok('V6.0', '81: VAT of 0 leaves the charge as it is', t.calc('A-ST76', 'vat') = 0 and t.calc('A-ST76', 'total') = 124000, t.sview('A-ST76')::text);
do $$ begin perform t.owed('A-80', 1000, 1000000, 0, t.on_day('2025-03-01')); perform t.do(t.rpc('fn_stl_rule_save', '{"month_pct": 2, "vat_pct": 10, "basis": "Test rule from March", "valid_from": "2026-03-01"}')); perform t.as_person('approver'); perform t.do(t.rule_step('Test rule from March', 'APPROVE')); perform t.as_person('manager'); perform t.do(t.stl_sql('A-ST80', 'A-80', 100000, '{"required_on": "2026-03-01", "counts_until": "2026-03-01"}')); end $$;
select t.ok('V6.0', '80: another VAT rate changes the VAT, not the charge and not the months', t.calc('A-ST80', 'charge') = t.calc('A-ST76', 'charge') and t.sview('A-ST80') #> '{calc,parts,0,months}' = t.sview('A-ST76') #> '{calc,parts,0,months}' and t.calc('A-ST80', 'vat') = 2400, t.sview('A-ST80')::text);

-- one declaration, two goods, two rates
reset role;
do $$ begin perform t.import('A-82', 100, 1000, t.on_day('2025-01-01') || '{"regime": "TEMP_ADMISSION", "lines": [{"item_code": "C-MAT", "hs_code": "110100", "quantity": 100, "uom": "KG", "customs_value": 1000}, {"item_code": "C-MAT", "hs_code": "110100", "quantity": 100, "uom": "KG", "customs_value": 1000}]}');
  update cst.declaration set currency = 'EGP', tax_currency = 'EGP' where id = t.decl('A-82'); delete from cst.declaration_tax where line_id in (t.dline('A-82', 1), t.dline('A-82', 2));
  insert into cst.declaration_tax (line_id, tenant_id, tax_type, base, rate_pct, amount, is_estimate) values (t.dline('A-82', 1), t.id('NILE'), 'DUTY', 100000, 10, 10000, false), (t.dline('A-82', 2), t.id('NILE'), 'DUTY', 100000, 20, 20000, false); end $$;
set role authenticated;
do $$ begin perform t.do(t.stl_sql('A-ST82', 'A-82', 10000)); perform t.do(t.stl_sql('A-ST82B', 'A-82', 20000, jsonb_build_object('line_id', t.dline('A-82', 2)))); end $$;
select t.ok('V6.0', '82: two lines of one declaration are worked out each for itself: 1,800 and 3,600', t.calc('A-ST82', 'charge') = 1800 and t.calc('A-ST82B', 'charge') = 3600 and (t.stl('A-ST82')).line_id <> (t.stl('A-ST82B')).line_id);
select t.refused('V6.0', '82: and never above the duty of the own line', t.stl_sql('A-ST82C', 'A-82', 10001), 'duty of this line is 10000');

-- an economic zone from the settlement to the books
do $$ begin
  perform t.agreed_settlement('A-ST73', 50000, 9000, 1260);
  perform t.do(t.treat('DUTY', '{"accounting": "COST_OF_GOODS", "recovery": "NO", "basis": "Policy 1", "valid_from": "2025-01-01", "regime": "ECONOMIC_ZONE"}')); perform t.do(t.treat('VAT_ON_MONTHLY_CHARGE', '{"basis": "Policy 1", "valid_from": "2025-01-01", "regime": "ECONOMIC_ZONE"}'));
  perform t.do(t.adj_sql('A-AD99', 'A-73', jsonb_build_object('settlement_id', (t.stl('A-ST73')).id, 'cause', 'ICA_DEVIATION', 'reference', null, 'finance_person', t.id('finance')))); perform t.agree('A-AD99');
  perform t.as_person('finance'); perform t.do(t.astep('A-AD99', 'NOTIFIED')); perform t.do(t.astep('A-AD99', 'ACKNOWLEDGED')); perform t.do(t.astep('A-AD99', 'TREATED')); perform t.as_person('manager'); perform t.do(t.astep('A-AD99', 'POSTED', '{"reference": "A-JV99"}'));
end $$;
select t.ok('V6.0', '99: from the import line of the zone to the books: 50,000 duty, 9,000 charge, 1,260 VAT, 1,050,000 cost', (select sum((p ->> 'amount')::numeric) = 60260 from jsonb_array_elements(t.aview('A-AD99') -> 'parts') p) and t.alot('A-AD99', 'base_total') + t.alot('A-AD99', 'capitalised') = 1050000 and (t.adj('A-AD99')).line_id = t.dline('A-73') and t.way_of('A-73/1') ~ 'BOOKED' and t.way_of('A-73/1') ~ 'SETTLEMENT', t.aview('A-AD99')::text);
select t.refused('V6.0', '99: and it goes there once', t.adj_sql('A-AD99B', 'A-73', jsonb_build_object('settlement_id', (t.stl('A-ST73')).id)), 'amount that changes');

-- the whole way twice: approval, import, production, export and money, once under drawback and once for home use
do $$ declare k text; begin
  perform t.do(t.need_sql('A-AP52', 'APPROVED', '[{"item_code": "C-MAT", "category": "RAW_MATERIAL", "qty": 2000}]', jsonb_build_object('document_no', 'DEC-52', 'document_on', current_date - 40)));
  perform t.do(t.ida_file(t.need('A-AP52')) || ' returning 1'); perform t.do(t.ida_paper('IDA_NEED', t.need('A-AP52'))); perform t.as_person('approver'); perform t.do(t.need_step('A-AP52', 'APPROVE')); perform t.as_person('manager');
  foreach k in array '{DRAWBACK,HOME_USE}'::text[] loop
    perform t.owed('A-52' || k, 1000, 100000, 0, jsonb_build_object('regime', k), true); perform t.do(t.paid_sql('A-52' || k, 100000));
    perform t.do(t.take_sql('A-AP52', 1000, 'A-PO52' || k)); perform t.do(t.take_step('A-PO52' || k, 'SHIP')); perform t.do(t.take_step('A-PO52' || k, 'DECLARE', jsonb_build_object('declaration_line_id', t.dline('A-52' || k)))); perform t.do(t.take_step('A-PO52' || k, 'USE'));
    perform t.do(t.receive_no('A-52' || k)); perform t.make('A-MO52' || k, 'A-FG', 600, 600, 'A-52' || k || '/1', current_date);
    perform t.export('A-X52' || k, 600, 200000); perform t.do(t.used_sql(600, 'A-52' || k || '/1', 'A-X52' || k));
  end loop;
  perform t.do(t.drw('A-D52', 'A-52DRAWBACK', 60000)); end $$;
select t.refused('V6.0', '52: the same way for home use gives no drawback', t.drw('A-D52H', 'A-52HOME_USE', 1), 'imported under drawback');
select t.ok('V6.0', '52: approval, import, production and export agree for both regimes, and 60,000 come back for one of them', t.free('A-AP52') = 0 and (t.claim('A-D52') ->> 'claimed')::numeric = 60000
  and (select bool_and((t.lot_row('A-52' || k) is null or (t.lot_row('A-52' || k) ->> 'excess')::numeric = 0) and t.balance('A-52' || k) = 400 and t.on('A-52' || k, 'payable') = 0) from unnest('{DRAWBACK,HOME_USE}'::text[]) k),
  concat_ws(' ', t.lot_row('A-52DRAWBACK'), t.lot_row('A-52HOME_USE'), t.free('A-AP52'), t.claim('A-D52') ->> 'claimed', t.balance('A-52DRAWBACK'), t.balance('A-52HOME_USE'), t.o('A-52DRAWBACK'), t.o('A-52HOME_USE')));
select t.refused('V6.0', '90: an export without port of filing', t.declaration_sql('A-X90', '{"decl_type": "ECD", "ucr_no": "2026000000000000019", "status": "LODGED", "customs_office": null, "loading_place": "EGALY"}'), 'fil');

-- all twelve modules worked on one set of books: nothing of it stands there twice
reset role;
select t.ok('V6.0', '100: every module has rows of this organization', (select array_agg(m order by m) from (select case d.regime when 'HOME_USE' then 'FNL' when 'DRAWBACK' then 'DRW' when 'TEMP_ADMISSION' then 'TAD' when 'FREE_ZONE' then 'FZN' when 'ECONOMIC_ZONE' then 'EZN' when 'TEMP_IMPORT' then 'TMP' end as m from cst.declaration d where d.tenant_id = t.id('NILE')
    union select 'IDA' from cst.ida_need union select 'ICA' from cst.norm union select 'QIZ' from cst.qiz_entry union select 'COO' from cst.origin_proof union select 'EDF' from cst.claim where module = 'EDF' union select 'LCM' from cst.cost_adjustment) x where m is not null) = '{COO,DRW,EDF,EZN,FNL,FZN,ICA,IDA,LCM,QIZ,TAD,TMP}');
select t.ok('V6.0', '100: no lot gives more than came in', not exists (select 1 from goods_services.custody_balance b where b.balance_qty < 0) and not exists (select 1 from cst.obligation_move m where m.amount < 0));
select t.ok('V6.0', '100: no duty is asked back above what was paid for its line', not exists (select 1 from cst.claim_line l join cst.claim c on c.id = l.claim_id join cst.declaration_tax x on x.line_id = l.declaration_line_id and x.tax_type = 'DUTY' where c.module in ('DRW', 'FNL') and c.status not in ('CANCELLED', 'REJECTED') group by l.declaration_line_id, x.paid_amount having sum(l.amount) > x.paid_amount));
select t.ok('V6.0', '100: no settlement is paid above its assessment, and none is in the cost twice', not exists (select 1 from cst.settlement s join cst.cost_adjustment a on a.settlement_id = s.id and a.status not in ('REVERSED', 'WITHDRAWN') and a.reverses_id is null group by s.id, a.cause having count(*) > 1 and count(distinct a.id) > (select count(*) from cst.settlement_event e where e.settlement_id = s.id and e.action = 'ASSESS')));
select t.ok('V6.0', '100: each entry in the books belongs to one adjustment', not exists (select 1 from cst.cost_adjustment_event e where e.action = 'POSTED' group by e.adjustment_id, e.reference having count(*) > 1));
