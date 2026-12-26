-- Fiscal years, the yearly reconciliation of material and settlements with customs (programme V6.0, sections 39 to 51).
set client_min_messages = warning;
insert into public.modules (code, name, direction, scope, family) select c::public.module_code, c, 'INBOUND', 'FOREIGN', 'COMPLIANCE' from unnest(array['TAD', 'ICA']) c where not exists (select 1 from public.modules m where m.code::text = c);
insert into goods_services.goods_services (organization_uid, item_code, description, type_code, base_uom, status)
  select g.organization_uid, x.code, x.name, g.type_code, g.base_uom, 'DRAFT' from goods_services.goods_services g, (values ('Y-FG', 'Yearly product'), ('Y-FG2', 'Second product')) x (code, name) where g.item_code = 'C-MAT' on conflict do nothing;
create function t.yr(code text) returns uuid language sql stable security definer as $$ select id from cst.fiscal_year where cst.fiscal_year.code = yr.code $$;
create function t.year_sql(code text, first date, last date, more jsonb default '{}') returns text language sql stable as $$ select t.rpc('fn_fyr_save', jsonb_build_object('code', code, 'starts_on', first, 'ends_on', last) || more) $$;
create function t.period_of(code text, day date, kind text default 'MONTH') returns bigint language sql stable security definer as $$ select p.id from cst.fiscal_period p where p.year_id = t.yr(code) and p.kind = period_of.kind and day between p.starts_on and p.ends_on $$;
create function t.lock_sql(code text, day date, shut boolean, note text default null, kind text default 'MONTH') returns text language sql stable as $$ select format('select public.fn_fyr_period_lock(%s, %L, %L)', t.period_of(code, day, kind), shut, note) $$;
create function t.rep(code text) returns cst.yearly_report language sql stable security definer as $$ select r from cst.yearly_report r where r.year_id = t.yr(code) and r.status = 'CURRENT' $$;
create function t.ystep(code text, step text, ref text default null, more jsonb default '{}') returns text language sql stable as $$ select t.rpc('fn_fyr_step', jsonb_build_object('report_id', (t.rep(code)).id, 'step', step, 'reference', ref) || more) $$;
create function t.yline(code text, product text, material text) returns cst.yearly_line language sql stable security definer as $$ select z from cst.yearly_line z where z.report_id = (t.rep(code)).id and z.product = yline.product and z.material = yline.material limit 1 $$;
create function t.stl(no text) returns cst.settlement language sql stable security definer as $$ select s from cst.settlement s where s.settlement_no = no $$;
create function t.sview(no text) returns jsonb language sql stable as $$ select s from jsonb_array_elements(public.fn_stl_home() -> 'settlements') s where s ->> 'settlement_no' = no $$;
create function t.calc(no text, col text) returns numeric language sql stable as $$ select (t.sview(no) -> 'calc' ->> col)::numeric $$;
create function t.stl_sql(no text, icd text, principal numeric, more jsonb default '{}') returns text language sql stable as $$ select t.rpc('fn_stl_save', jsonb_build_object('settlement_no', no, 'line_id', t.dline(icd), 'cause', 'More was used than accepted', 'principal', principal, 'required_on', '2026-01-01', 'counts_until', '2026-01-01') || more) $$;
create function t.sstep(no text, action text, more jsonb default '{}') returns text language sql stable as $$ select t.rpc('fn_stl_step', jsonb_build_object('id', (t.stl(no)).id, 'action', action, 'day', '2026-01-02') || more) $$;
create function t.spay(no text, receipt text, more jsonb default '{}') returns text language sql stable as $$ select t.rpc('fn_stl_pay', jsonb_build_object('id', (t.stl(no)).id, 'receipt', receipt, 'paid_on', '2026-01-10') || more) $$;
create function t.on_day(day date) returns jsonb language sql as $$ select jsonb_build_object('regime', 'TEMP_ADMISSION', 'lodged_at', day, 'released_at', day + 5) $$;
create function t.decision(about text, id uuid) returns void language sql security definer as $$ insert into cst.paper (tenant_id, about, about_id, kind, file_name, storage_path) select t.id('NILE'), about, id, 'DECISION', 'paper.pdf', t.id('NILE') || '/papers/' || id || '/paper.pdf' $$;
create function t.exp(no text) returns cst.exposure language sql stable security definer as $$ select e from cst.exposure e where e.exposure_no = no and e.tenant_id = t.id('NILE') $$;
create function t.ans(no text) returns cst.exposure_answer language sql stable security definer as $$ select a from cst.exposure_answer a where a.exposure_id = (t.exp(no)).id order by a.created_at desc limit 1 $$;
create function t.ans_sql(no text, kind text, more jsonb default '{}') returns text language sql stable as $$ select t.rpc('fn_exp_answer_save', jsonb_build_object('exposure_id', (t.exp(no)).id, 'kind', kind, 'reference', 'D-1', 'reason', 'Decision of customs') || more) $$;
create function t.ans_step(no text, action text, note text default null) returns text language sql stable as $$ select format('select public.fn_exp_answer_step(%L, %L, %L)', (t.ans(no)).id, action, note) $$;
create function t.rule_step(what text, action text, note text default null) returns text language sql stable security definer as $$ select format('select public.fn_stl_rule_step(%s, %L, %L)', (select max(id) from cst.charge_rule where basis = what), action, note) $$;
create function t.accept(no text, item text, gross numeric, first date, last date) returns void language plpgsql security definer as $$ declare v_id uuid; begin
  insert into cst.norm (tenant_id, layer, norm_no, item_code, uom, valid_from, valid_to, status, document_no, document_on, approved_at) values (t.id('NILE'), 'ACCEPTED', no, item, 'KG', first, last, 'DRAFT', 'ICA-' || no, first, now()) returning id into v_id;
  insert into cst.norm_line (norm_id, tenant_id, line_no, item_code, net_qty, gross_qty, uom) values (v_id, t.id('NILE'), 1, 'C-MAT', 1, gross, 'KG');
  update cst.norm set status = 'APPROVED' where id = v_id; end $$;
create function t.make(no text, item text, made numeric, kg numeric, lot text, day date) returns void language plpgsql as $$ begin
  perform t.do(t.mo_sql(no, jsonb_build_object('item_code', item, 'planned', made, 'started_on', day - 20))); perform t.do(t.mv(no, 'ISSUE', kg, jsonb_build_object('item_code', 'C-MAT', 'lot_no', lot, 'moved_on', day - 10)));
  perform t.do(t.mo_step(no, 'FINISH', jsonb_build_object('produced', made, 'day', day))); end $$;
set role authenticated;
select t.as_person('manager');
do $$ begin perform public.fn_module_save('TAD', true); perform public.fn_module_save('ICA', true); end $$;

-- fiscal years
select t.refused('wrong input', 'a fiscal year without a name', t.year_sql(' ', '2025-01-01', '2025-12-31'), 'Enter a name');
select t.refused('wrong input', 'a fiscal year without its days', t.year_sql('2025', null, '2025-12-31'), 'first and the last day');
select t.refused('wrong input', 'a fiscal year that ends before it begins', t.year_sql('2025', '2025-12-31', '2025-01-01'), 'ends after it begins');
select t.refused('wrong input', 'books that close before the year has ended', t.year_sql('2025', '2025-01-01', '2025-12-31', '{"close_by": "2025-11-01"}'), 'not before');
select t.refused('wrong input', 'a person of another organization', t.year_sql('2025', '2025-01-01', '2025-12-31', jsonb_build_object('responsible', t.id('other_manager'))), 'person of this organization');
reset role;
select t.breaks('set up a fiscal year', 'manager', t.year_sql('2025', '2025-01-01', '2025-12-31', jsonb_build_object('close_by', '2026-03-31', 'responsible', t.id('manager'))), 'cst.fiscal_period', '{cst.fiscal_year,cst.fiscal_period}');
set role authenticated;
select t.refused('again', 'a fiscal year over the days of another', t.year_sql('2025 B', '2025-07-01', '2026-06-30'), 'belong to another');
select t.ok('fiscal years', 'a calendar year has 12 months', (select count(*) = 12 and min(starts_on) = '2025-01-01' and max(ends_on) = '2025-12-31' from cst.fiscal_period where year_id = t.yr('2025')));
do $$ begin perform t.do(t.year_sql('23/24', '2023-07-15', '2024-07-14')); end $$;
select t.ok('fiscal years', 'a year may begin on any day', (select count(*) = 12 and max(ends_on) = '2024-07-14' from cst.fiscal_period where year_id = t.yr('23/24')));
do $$ begin perform t.do(t.year_sql('23/24', '2023-07-01', '2024-06-30', jsonb_build_object('id', t.yr('23/24')))); end $$;
select t.ok('fiscal years', 'its days can be changed while nothing stands on them', (select count(*) = 12 and min(starts_on) = '2023-07-01' from cst.fiscal_period where year_id = t.yr('23/24')));

-- what came in and what was made in 2025: the accepted figures change in the middle of the year
do $$ begin perform t.owed('YA', 110000, 500000, 700000, t.on_day('2025-01-01')); perform t.owed('YB', 50000, 300000, 420000, t.on_day('2025-07-01')); perform t.do(t.receive_no('YA')); perform t.do(t.receive_no('YB')); end $$;
reset role;
do $$ begin perform t.accept('YN-1', 'Y-FG', 1.05, '2025-01-01', '2025-06-30'); perform t.accept('YN-2', 'Y-FG', 1.08, '2025-07-01', null); end $$;
set role authenticated;
do $$ begin perform t.make('YO-1', 'Y-FG', 60000, 64000, 'YA/1', '2025-03-31'); perform t.make('YO-2', 'Y-FG', 40000, 43000, 'YA/1', '2025-09-30'); perform t.make('YO-3', 'Y-FG2', 100, 150, 'YB/1', '2025-10-31'); end $$;

do $$ begin perform t.do(t.mo_sql('YO-4', '{"item_code": "Y-FG2", "started_on": "2025-03-01"}')); perform t.do(t.mv('YO-4', 'ISSUE', 1, '{"item_code": "C-MAT", "lot_no": "YA/1", "moved_on": "2025-03-10"}')); end $$;

-- periods
do $$ begin perform t.do(t.year_sql('NOW', date_trunc('month', current_date)::date, (date_trunc('month', current_date) + interval '1 year')::date - 1)); end $$;
select t.refused('fiscal years', 'a period that has not ended is not closed', t.lock_sql('NOW', current_date, true), 'not ended');
select t.refused('yearly report', 'nor a year reported that has not ended', format('select public.fn_fyr_report_make(%L)', t.yr('NOW')), 'not ended');
reset role;
select t.breaks('close a period', 'manager', t.lock_sql('2025', '2025-03-15', true), 'cst.fiscal_event', '{cst.fiscal_period,cst.fiscal_event}');
set role authenticated;
select t.refused('again', 'close a period twice', t.lock_sql('2025', '2025-03-15', true), 'done already');
select t.refused('fiscal years', 'nothing is written into a closed period', t.mv('YO-1', 'ISSUE', 1, '{"item_code": "C-MAT", "lot_no": "YA/1", "moved_on": "2025-03-20"}'), 'closed|finished|open');
select t.refused('fiscal years', 'not into another order either', t.mv('YO-4', 'ISSUE', 1, '{"item_code": "C-MAT", "lot_no": "YA/1", "moved_on": "2025-03-20"}'), 'The period of');
select t.refused('fiscal years', 'nor is an order finished in it', t.mo_step('YO-4', 'FINISH', '{"produced": 1, "day": "2025-03-25"}'), 'The period of');
select t.refused('wrong input', 'a period reopened without a reason', t.lock_sql('2025', '2025-03-15', false), 'Enter the reason');
select t.refused('wrong input', 'an adjustment period without a reason', t.rpc('fn_fyr_period_save', jsonb_build_object('year_id', t.yr('2025'), 'kind', 'ADJUSTMENT', 'starts_on', '2025-03-01', 'ends_on', '2025-03-31')), 'Enter the reason');
select t.refused('wrong input', 'a period outside its year', t.rpc('fn_fyr_period_save', jsonb_build_object('year_id', t.yr('2025'), 'kind', 'CUSTOMS', 'starts_on', '2026-01-01', 'ends_on', '2026-03-31')), 'inside its year');
do $$ begin perform t.do(t.rpc('fn_fyr_period_save', jsonb_build_object('year_id', t.yr('2025'), 'kind', 'ADJUSTMENT', 'starts_on', '2025-03-01', 'ends_on', '2025-03-31', 'note', 'late papers'))); perform t.do(t.mv('YO-4', 'ISSUE', 5, '{"item_code": "C-MAT", "lot_no": "YA/1", "moved_on": "2025-03-20"}')); end $$;
select t.ok('fiscal years', 'an open adjustment period lets corrections in, and says who opened it', (select count(*) = 1 from cst.fiscal_event where year_id = t.yr('2025') and what = 'PERIOD_REOPENED' and note = 'late papers'));

-- the reconciliation
create function pg_temp.live(product text, first date default '2025-01-01', last date default '2025-12-31') returns jsonb language sql as $$ select r from jsonb_array_elements(public.fn_fyr_rows(first, last)) r where r ->> 'product' = product and r ->> 'actual' <> '0' limit 1 $$;
select t.ok('yearly reconciliation', '60,000 × 1.05 + 40,000 × 1.08 = 106,200 kg accepted, not the newest figure for all', (pg_temp.live('Y-FG') ->> 'accepted')::numeric = 106200, pg_temp.live('Y-FG')::text);
select t.ok('yearly reconciliation', '64,000 is 1,000 over 63,000, and the 200 under 43,200 later in the year take nothing off it: 1,000 of 110,000 kg bear 4,545.45 of 500,000 duty', (pg_temp.live('Y-FG') ->> 'actual')::numeric = 107000 and (pg_temp.live('Y-FG') ->> 'excess')::numeric = 1000 and (pg_temp.live('Y-FG') ->> 'favourable')::numeric = 200 and (pg_temp.live('Y-FG') ->> 'duty')::numeric = 4545.45 and (pg_temp.live('Y-FG') ->> 'vat')::numeric = 6363.64, pg_temp.live('Y-FG')::text);
select t.ok('yearly reconciliation', 'a month in between has its own numbers', (pg_temp.live('Y-FG', '2025-03-01', '2025-03-31') ->> 'accepted')::numeric = 63000 and (pg_temp.live('Y-FG', '2025-03-01', '2025-03-31') ->> 'excess')::numeric = 1000);
select t.ok('yearly reconciliation', 'a product without accepted figures is not given a number, it is named', pg_temp.live('Y-FG2') ->> 'excess' is null and pg_temp.live('Y-FG2') -> 'flags' ? 'NO_ACCEPTANCE', pg_temp.live('Y-FG2')::text);
select t.refused('wrong input', 'a reconciliation of no days', 'select public.fn_fyr_rows(''2025-02-01'', ''2025-01-01'')', 'before the first');

-- the yearly report and its steps
select t.refused('yearly report', 'a year in which nothing was made has no report', format('select public.fn_fyr_report_make(%L)', t.yr('23/24')), 'Nothing was made');
reset role;
select t.breaks('prepare the yearly report', 'manager', format('select public.fn_fyr_report_make(%L)', t.yr('2025')), 'cst.exposure', '{cst.yearly_report,cst.yearly_line,cst.yearly_order,cst.exposure,cst.exposure_event}');
set role authenticated;
select t.refused('again', 'a second yearly report without saying why', format('select public.fn_fyr_report_make(%L)', t.yr('2025')), 'why a new version');
select t.ok('yearly report', 'it keeps the lines as they were on that day', (t.yline('2025', 'Y-FG', 'C-MAT')).excess = 1000 and (t.yline('2025', 'Y-FG', 'C-MAT')).line_id = t.dline('YA') and cardinality((t.yline('2025', 'Y-FG', 'C-MAT')).norm_ids) = 2);
do $$ begin perform t.do(format('select public.fn_fyr_report_make(%L, ''a paper was missing'')', t.yr('2025'))); end $$;
select t.ok('yearly report', 'a new version replaces the old one, which stays', (t.rep('2025')).version = 2 and (select count(*) = 2 from cst.yearly_report where year_id = t.yr('2025')));
select t.ok('yearly report', 'it names the approvals, the lots and the declarations', (select jsonb_array_length(r -> 'approvals') = 2 and r #>> '{lots,0,declaration_no}' = 'YA' and r -> 'lines' -> 0 ? 'pof' from public.fn_fyr_report((t.rep('2025')).id) r), public.fn_fyr_report((t.rep('2025')).id)::text);
select t.refused('fiscal years', 'the days of a year with a report stay', t.year_sql('2025', '2025-01-02', '2025-12-31', jsonb_build_object('id', t.yr('2025'))), 'They stay');
select t.refused('yearly report', 'it is not approved before the five reviews', t.ystep('2025', 'APPROVAL'), 'five reviews');
select t.refused('yearly report', 'nor sent before it is approved', t.ystep('2025', 'SUBMITTED', 'S-1'), 'approved first');
select t.refused('yearly report', 'and customs answers nothing that it does not have', t.ystep('2025', 'ASSESSED', 'S-1'), 'goes to customs first');
select t.refused('wrong input', 'an unknown step of the yearly report', t.ystep('2025', 'DANCE'), 'Choose the step|goes to customs');
reset role;
select t.breaks('review the yearly report', 'manager', t.ystep('2025', 'PRODUCTION_REVIEW'), 'cst.yearly_step', '{cst.yearly_step}');
set role authenticated;
select t.refused('again', 'one review twice', t.ystep('2025', 'PRODUCTION_REVIEW'), 'done already');
do $$ begin perform t.do(t.ystep('2025', x)) from unnest('{INVENTORY_REVIEW,ICA_EVIDENCE,CUSTOMS_REVIEW,FINANCE_REVIEW}'::text[]) x; end $$;
select t.refused('yearly report', 'the one who prepared it does not approve it', t.ystep('2025', 'APPROVAL'), 'Another person');
select t.as_person('approver');
do $$ begin perform t.do(t.ystep('2025', 'APPROVAL')); end $$;
select t.as_person('manager');
select t.refused('yearly report', 'a review under an approval is not taken back', t.ystep('2025', 'FINANCE_REVIEW', null, '{"undo": true, "note": "x"}'), 'Later steps');
select t.refused('wrong input', 'sent to customs without a number', t.ystep('2025', 'SUBMITTED'), 'number of the paper');
do $$ begin perform t.do(t.ystep('2025', 'SUBMITTED', 'S-1')); perform t.do(t.ystep('2025', 'ACKNOWLEDGED', 'S-2')); perform t.do(t.ystep('2025', 'EVIDENCE_GIVEN', 'E-1')); perform t.do(t.ystep('2025', 'EVIDENCE_GIVEN', 'E-2')); end $$;
select t.refused('yearly report', 'closed by customs only with its paper', t.ystep('2025', 'CUSTOMS_CLOSED', 'C-1'), 'document of the authority');

-- the arithmetic of the monthly charge
reset role;
select t.ok('monthly charge', 'a year is 12 months, half a year 6', cst.fn_months('2025-01-01', '2026-01-01', 'FULL') = 12 and cst.fn_months('2025-07-01', '2026-01-01', 'FULL') = 6 and cst.fn_months('2025-01-01', '2025-01-01', 'FULL') = 0);
select t.ok('monthly charge', 'a part of a month counts in full, not at all, or by its days, as the rule says', cst.fn_months('2025-01-01', '2025-02-15', 'FULL') = 2 and cst.fn_months('2025-01-01', '2025-02-15', 'NONE') = 1 and cst.fn_months('2025-01-01', '2025-02-15', 'DAYS') = 1.5);
select t.ok('monthly charge', 'the end of a month is a month', cst.fn_months('2025-01-31', '2025-02-28', 'FULL') = 1 and cst.fn_months('2025-01-31', '2025-03-01', 'FULL') = 2);
update cst.declaration_tax set rate_pct = null where line_id in (t.dline('YA'), t.dline('YB'));
set role authenticated;

-- settlements
select t.refused('wrong input', 'a settlement without a number', t.stl_sql(' ', 'YA', 1), 'Enter a number');
select t.refused('wrong input', 'a settlement without its cause', t.stl_sql('ST-A', 'YA', 1, '{"cause": ""}'), 'why this has to be settled');
select t.refused('wrong input', 'a settlement of nothing', t.stl_sql('ST-A', 'YA', 0), 'that is due');
select t.refused('wrong input', 'a settlement of a declaration that is not there', t.stl_sql('ST-A', 'NONE', 1), 'line of an import');
select t.refused('wrong input', 'a settlement asked for before the goods were declared', t.stl_sql('ST-A', 'YA', 1, '{"required_on": "2024-12-31"}'), 'before the goods were declared');
select t.refused('settlements', 'never more than the duty of the line', t.stl_sql('ST-A', 'YA', 500001), 'The duty of this line is 500000');
select t.refused('settlements', 'nor of more goods than came in', t.stl_sql('ST-A', 'YA', 5, '{"qty": 110001}'), 'Only 110000');
reset role;
select t.breaks('prepare a settlement', 'manager', t.stl_sql('ST-A', 'YA', 100000, '{"qty": 800}'), 'cst.settlement_event', '{cst.settlement,cst.settlement_event}');
set role authenticated;
select t.refused('again', 'two settlements with one number', t.stl_sql('ST-A', 'YB', 1), 'already used');
do $$ begin perform t.do(t.stl_sql('ST-B', 'YB', 100000)); end $$;
select t.ok('monthly charge', '100,000 × 1.5 % × 12 months = 18,000, from the day the declaration was registered', t.calc('ST-A', 'charge') = 18000 and t.sview('ST-A') #>> '{calc,from}' = '2025-01-01', t.sview('ST-A')::text);
select t.ok('monthly charge', 'without a known VAT rate the VAT stays open, it is not guessed', t.calc('ST-A', 'vat') is null and t.calc('ST-A', 'total') is null);
do $$ begin perform t.do(t.sstep('ST-A', 'REVIEW')); end $$;
select t.as_person('approver');
select t.refused('settlements', 'and such a settlement is not approved', t.sstep('ST-A', 'APPROVE'), 'VAT rate on the monthly charge is not known');
select t.as_person('manager');
select t.refused('wrong input', 'a settlement sent back without a reason', t.sstep('ST-A', 'BACK'), 'Enter the reason');
do $$ begin perform t.do(t.sstep('ST-A', 'BACK', '{"note": "VAT rate"}')); end $$;
select t.refused('wrong input', 'a rule of the charge without its rate', t.rpc('fn_stl_rule_save', '{"basis": "x", "valid_from": "2025-12-01"}'), 'rate for a month');
select t.refused('wrong input', 'a rule of the charge that stands on nothing', t.rpc('fn_stl_rule_save', '{"month_pct": 1.5, "valid_from": "2025-12-01"}'), 'stands on');
select t.refused('wrong input', 'a rule of the charge over 100 percent', t.rpc('fn_stl_rule_save', '{"month_pct": 101, "basis": "x", "valid_from": "2025-12-01"}'), 'between 0 and 100');
reset role;
select t.breaks('set a rule of the monthly charge', 'manager', t.rpc('fn_stl_rule_save', '{"month_pct": 1.5, "vat_pct": 14, "basis": "Letter of customs", "valid_from": "2025-12-01"}'), 'cst.charge_rule', '{cst.charge_rule}');
set role authenticated;
select t.refused('again', 'two rules of the charge from one day', t.rpc('fn_stl_rule_save', '{"month_pct": 2, "basis": "x", "valid_from": "2025-12-01"}'), 'already starts');
select t.ok('monthly charge', 'a rule that nobody else approved is not used', t.calc('ST-A', 'vat') is null);
do $$ begin perform t.do(t.stl_sql('ST-A', 'YA', 100000, jsonb_build_object('id', (t.stl('ST-A')).id, 'qty', 800))); end $$;
select t.ok('monthly charge', 'and a settlement worked out again still stands on the common rule', t.sview('ST-A') #>> '{calc,vat_pct}' is null, t.sview('ST-A')::text);
select t.refused('monthly charge', 'the one who wrote a rule does not approve it', t.rule_step('Letter of customs', 'APPROVE'), 'Another person');
select t.refused('wrong input', 'a rule of the charge refused without a reason', t.rule_step('Letter of customs', 'REFUSE'), 'Enter the reason');
reset role;
select t.breaks('decide on a rule of the monthly charge', 'approver', t.rule_step('Letter of customs', 'APPROVE'), 'cst.charge_rule', '{cst.charge_rule}');
set role authenticated;
select t.refused('again', 'decide on a rule of the charge twice', t.rule_step('Letter of customs', 'APPROVE'), 'does not fit');
select t.as_person('manager');
do $$ begin perform t.do(t.stl_sql('ST-A', 'YA', 100000, jsonb_build_object('id', (t.stl('ST-A')).id, 'qty', 800))); perform t.do(t.stl_sql('ST-B', 'YB', 100000, jsonb_build_object('id', (t.stl('ST-B')).id))); end $$;
select t.ok('monthly charge', 'VAT on the charge is 2,520, together 20,520, and with the duty 120,520', t.calc('ST-A', 'charge') = 18000 and t.calc('ST-A', 'vat') = 2520 and t.calc('ST-A', 'additional') = 20520 and t.calc('ST-A', 'total') = 120520, t.sview('ST-A')::text);
select t.ok('monthly charge', 'the second declaration has its own first day: 6 months, 9,000 and 1,260', t.calc('ST-B', 'charge') = 9000 and t.calc('ST-B', 'vat') = 1260 and t.calc('ST-B', 'total') = 110260);
select t.ok('monthly charge', 'both together: 200,000 duty, 27,000 charge, 3,780 VAT, 230,780', t.calc('ST-A', 'charge') + t.calc('ST-B', 'charge') = 27000 and t.calc('ST-A', 'vat') + t.calc('ST-B', 'vat') = 3780 and t.calc('ST-A', 'total') + t.calc('ST-B', 'total') = 230780);
select t.ok('settlements', 'a draft is only a calculation: nothing of it stands in the ledger', not exists (select 1 from cst.obligation_move where line_id = t.dline('YA')) and t.on('YA', 'payable') = 0);

-- from the review to customs
do $$ begin perform t.do(t.sstep('ST-A', 'REVIEW')); end $$;
select t.refused('settlements', 'a reviewed settlement is not changed', t.stl_sql('ST-A', 'YA', 5, jsonb_build_object('id', (t.stl('ST-A')).id)), 'Only a draft');
select t.refused('settlements', 'nor sent before it is approved', t.sstep('ST-A', 'SUBMIT', '{"reference": "L-1"}'), 'does not fit');
select t.refused('settlements', 'the one who prepared it does not approve it', t.sstep('ST-A', 'APPROVE'), 'Another person');
reset role;
select t.breaks('approve a settlement', 'approver', t.sstep('ST-A', 'APPROVE'), 'cst.settlement_event', '{cst.settlement,cst.settlement_amount,cst.settlement_event}');
set role authenticated;
select t.refused('again', 'approve a settlement twice', t.sstep('ST-A', 'APPROVE'), 'does not fit');
select t.as_person('manager');
select t.refused('wrong input', 'a settlement sent without a number', t.sstep('ST-A', 'SUBMIT'), 'number of the paper');
select t.refused('settlements', 'nor on a rule that no official source confirms, whatever the note says', t.sstep('ST-A', 'SUBMIT', '{"reference": "L-1", "note": "Customs asked for it with this rate"}'), 'needs an exception');
do $$ begin perform t.allow((t.stl('ST-A')).id); perform t.do(t.sstep('ST-A', 'SUBMIT', '{"reference": "L-1", "note": "Customs asked for it with this rate"}')); end $$;
select t.refused('wrong input', 'an assessment with an amount left out', t.sstep('ST-A', 'ASSESS', '{"reference": "A-1", "duty": 90000, "charge": 16200}'), 'Enter each amount');
do $$ begin perform t.do(t.sstep('ST-A', 'ASSESS', '{"reference": "A-1", "duty": 90000, "charge": 16200, "vat": 2268}')); end $$;
select t.ok('settlements', 'what was calculated, sent and assessed stay beside each other', (select count(*) = 15 and sum(amount) filter (where stage = 'CALCULATED') = 120520 and sum(amount) filter (where stage = 'SUBMITTED') = 120520 and sum(amount) filter (where stage = 'ASSESSED') = 108468 from cst.settlement_amount where settlement_id = (t.stl('ST-A')).id));
select t.refused('wrong input', 'a dispute without a reason', t.sstep('ST-A', 'DISPUTE'), 'Enter the reason');
do $$ begin perform t.do(t.sstep('ST-A', 'DISPUTE', '{"note": "too high"}')); end $$;
select t.ok('settlements', 'a dispute at customs says nothing about the approval inside', (t.stl('ST-A')).customs = 'DISPUTED' and (t.stl('ST-A')).internal = 'APPROVED');
select t.refused('settlements', 'nothing is paid before it is accepted and allowed', t.spay('ST-A', 'R-1', '{"duty": 1}'), 'allowed first');
select t.as_person('approver');
do $$ begin perform t.do(t.sstep('ST-A', 'ACCEPT')); perform t.do(t.sstep('ST-A', 'AUTHORISE')); end $$;
select t.as_person('manager');
select t.ok('settlements', 'accepted: 90,000 of the suspended duty are due now, charge and VAT are obligations of their own', t.on('YA', 'payable') = 90000 and t.on('YA', 'suspended') = 410000 and t.on('YA', 'outstanding') = 500000 and t.on('YA', 'payable', 'MONTHLY_CHARGE') = 16200 and t.on('YA', 'payable', 'VAT_ON_MONTHLY_CHARGE') = 2268, t.o('YA')::text);

-- payments in parts
select t.refused('wrong input', 'a payment of a settlement without a receipt', t.spay('ST-A', ' ', '{"duty": 1}'), 'number of the receipt');
select t.refused('wrong input', 'a payment of a settlement of 0', t.spay('ST-A', 'R-1'), 'above 0');
select t.refused('settlements', 'nobody pays more than is open', t.spay('ST-A', 'R-1', '{"charge": 16201}'), 'Only 16200');
reset role;
select t.breaks('pay a settlement', 'manager', t.spay('ST-A', 'R-1', '{"duty": 40000, "charge": 16200}'), 'cst.settlement_payment', '{cst.settlement_payment,cst.obligation_move,cst.settlement_event}');
set role authenticated;
select t.refused('again', 'one receipt twice on a settlement', t.spay('ST-A', 'r-1', '{"duty": 5}'), 'already recorded');
select t.ok('settlements', 'a part is paid, and the ledger knows it', t.sview('ST-A') ->> 'paid' = 'PARTLY_PAID' and t.on('YA', 'payable') = 50000 and t.on('YA', 'suspended') = 410000 and t.on('YA', 'paid') = 40000 and t.on('YA', 'payable', 'MONTHLY_CHARGE') = 0, t.o('YA')::text);
select t.refused('wrong input', 'a payment undone without a reason', format('select public.fn_stl_pay_undo(%s, '''')', (select max(id) from cst.settlement_payment)), 'Enter the reason');
do $$ begin perform t.do(t.spay('ST-A', 'R-2', '{"duty": 50000, "vat": 2268}')); end $$;
select t.ok('settlements', 'paid in full', t.sview('ST-A') ->> 'paid' = 'PAID' and t.on('YA', 'payable') = 0);
reset role;
select t.breaks('undo a payment of a settlement', 'manager', format('select public.fn_stl_pay_undo(%s, ''bank sent it back'')', (select max(id) from cst.settlement_payment)), 'cst.settlement_event', '{cst.settlement_payment,cst.obligation_move,cst.settlement_event}');
set role authenticated;
select t.refused('again', 'undo a payment of a settlement twice', format('select public.fn_stl_pay_undo(%s, ''x'')', (select max(id) from cst.settlement_payment)), 'does not count any more');
select t.ok('settlements', 'then it is due again', t.on('YA', 'payable') = 50000 and t.sview('ST-A') ->> 'paid' = 'PARTLY_PAID', t.o('YA')::text);

-- a part paid in the middle: that part stops, the rest goes on from the first day
do $$ begin perform t.do(t.sstep('ST-B', 'REVIEW')); end $$;
select t.as_person('approver');
do $$ begin perform t.do(t.sstep('ST-B', 'APPROVE')); end $$;
select t.as_person('manager');
do $$ begin perform t.allow((t.stl('ST-B')).id); perform t.do(t.sstep('ST-B', 'SUBMIT', '{"reference": "L-2", "note": "As for ST-A"}')); perform t.do(t.sstep('ST-B', 'ASSESS', '{"reference": "A-2", "duty": 100000, "charge": 9000, "vat": 1260, "day": "2025-10-01"}')); end $$;
select t.as_person('approver');
do $$ begin perform t.do(t.sstep('ST-B', 'ACCEPT')); perform t.do(t.sstep('ST-B', 'AUTHORISE')); end $$;
select t.as_person('manager');
do $$ begin perform t.do(t.spay('ST-B', 'R-3', '{"duty": 40000, "paid_on": "2025-10-01"}')); end $$;
select t.ok('monthly charge', '40,000 for 3 months and 60,000 for 6: 1,800 + 5,400 = 7,200 and 1,008 VAT', t.calc('ST-B', 'charge') = 7200 and t.calc('ST-B', 'vat') = 1008 and jsonb_array_length(t.sview('ST-B') #> '{calc,parts}') = 2, t.sview('ST-B')::text);
do $$ begin perform t.do(t.sstep('ST-B', 'ASSESS', '{"reference": "A-3", "duty": 100000, "charge": 7200, "vat": 1008}')); end $$;
select t.refused('settlements', 'a new assessment is accepted and allowed anew', t.spay('ST-B', 'R-4', '{"duty": 1}'), 'allowed first');
select t.refused('settlements', 'an assessment under what was paid', t.sstep('ST-B', 'ASSESS', '{"reference": "A-4", "duty": 39999, "charge": 0, "vat": 0}'), 'More than this was paid');
select t.as_person('approver');
do $$ begin perform t.do(t.sstep('ST-B', 'ACCEPT')); perform t.do(t.sstep('ST-B', 'AUTHORISE')); end $$;
select t.as_person('manager');
select t.ok('settlements', 'only the difference goes into the ledger, never the charge twice', t.on('YB', 'payable', 'MONTHLY_CHARGE') = 7200 and t.on('YB', 'payable', 'VAT_ON_MONTHLY_CHARGE') = 1008, t.o('YB', 'MONTHLY_CHARGE')::text);
do $$ begin perform t.do(t.spay('ST-B', 'R-4', '{"duty": 60000, "charge": 7200, "vat": 1008}')); perform t.do(t.spay('ST-A', 'R-5', '{"duty": 50000, "vat": 2268}')); perform t.do(t.sstep('ST-B', 'FINANCE')); end $$;
select t.refused('settlements', 'closed only with the paper of customs', t.sstep('ST-B', 'CLOSE', '{"reference": "C-2"}'), 'document of the authority');
do $$ begin perform t.decision('SETTLEMENT', (t.stl('ST-B')).id); perform t.decision('SETTLEMENT', (t.stl('ST-A')).id); perform t.do(t.sstep('ST-B', 'CLOSE', '{"reference": "C-2"}')); end $$;
select t.ok('settlements', 'payment, Finance and customs each have a status of their own', (select s ->> 'paid' = 'PAID' and s ->> 'customs' = 'CLOSED' and s ->> 'finance' is not null from t.sview('ST-B') s) and (t.stl('ST-A')).finance_at is null);

-- what the report found is settled once
create function pg_temp.found(product text) returns jsonb language sql as $$ select f from jsonb_array_elements(public.fn_stl_home() -> 'found') f where f ->> 'product' = product and f ->> 'kind' in ('EXCESS', 'NO_ACCEPTANCE') limit 1 $$;
select t.ok('differences', 'the yearly report proposes what is not settled yet, with the order it comes from', (pg_temp.found('Y-FG') ->> 'left_duty')::numeric = 4545.45 and pg_temp.found('Y-FG') ->> 'state' = 'OPEN' and pg_temp.found('Y-FG') ->> 'exposure_no' = '2025-0001' and jsonb_array_length(pg_temp.found('Y-FG') -> 'orders') = 2, pg_temp.found('Y-FG')::text);
select t.refused('settlements', 'the duty of a difference is worked out, not typed in', t.stl_sql('ST-Y', 'YA', 4000, jsonb_build_object('report_id', (t.rep('2025')).id, 'product', 'Y-FG')), 'works out 4545.45 of duty');
select t.refused('settlements', 'nor more of it than the report found', t.stl_sql('ST-Y', 'YA', null, jsonb_build_object('report_id', (t.rep('2025')).id, 'product', 'Y-FG', 'qty', 1001)), 'Only 1000');
do $$ begin perform t.do(t.stl_sql('ST-Y', 'YA', null, jsonb_build_object('report_id', (t.rep('2025')).id, 'product', 'Y-FG'))); end $$;
select t.ok('settlements', 'a settlement of the report takes its amounts from the differences', (select s.principal = 4545.45 and s.vat_on_duty = 6363.64 and s.qty = 1000 from t.stl('ST-Y') s) and t.sview('ST-Y') #>> '{differences,0,exposure_no}' = '2025-0001', t.sview('ST-Y')::text);
select t.ok('differences', 'then nothing of it is left to propose', pg_temp.found('Y-FG') ->> 'state' = 'IN_WORK' and (pg_temp.found('Y-FG') ->> 'left_qty')::numeric = 0, pg_temp.found('Y-FG')::text);
select t.refused('settlements', 'and it is not settled twice for one year', t.stl_sql('ST-Z', 'YA', null, jsonb_build_object('report_id', (t.rep('2025')).id, 'product', 'Y-FG')), 'already settled');

-- closing the year
select t.refused('fiscal years', 'a year with open periods is not closed', format('select public.fn_fyr_close(%L, true)', t.yr('2025')), 'every period');
select t.refused('fiscal years', 'who opened a period again does not close it alone', (select format('select public.fn_fyr_period_lock(%s, true)', p.id) from cst.fiscal_period p join cst.fiscal_event e on e.year_id = p.year_id and e.kind = p.kind and e.starts_on = p.starts_on and e.what = 'PERIOD_REOPENED' where p.year_id = t.yr('2025') and p.locked_at is null order by p.id limit 1), 'Another person');
select t.as_person('approver');
do $$ declare p record; begin for p in select id from cst.fiscal_period where year_id = t.yr('2025') and locked_at is null loop perform public.fn_fyr_period_lock(p.id, true); end loop; end $$;
select t.as_person('manager');
select t.refused('fiscal years', 'nor before customs and Finance are done', format('select public.fn_fyr_close(%L, true)', t.yr('2025')), 'Customs has to close');
do $$ begin perform t.decision('YEARLY_REPORT', (t.rep('2025')).id); perform t.do(t.ystep('2025', 'CUSTOMS_CLOSED', 'C-1')); perform t.do(t.ystep('2025', 'FINANCE_ACKNOWLEDGED')); perform t.do(t.ystep('2025', 'POSTING_CHECKED')); end $$;
select t.refused('fiscal years', 'nor with an open settlement', format('select public.fn_fyr_close(%L, true)', t.yr('2025')), 'still open');
do $$ begin perform t.do(t.sstep('ST-Y', 'WITHDRAW', '{"note": "customs decided"}')); end $$;
select t.refused('fiscal years', 'nor with a difference that nobody answered, even without any settlement', format('select public.fn_fyr_close(%L, true)', t.yr('2025')), 'without an answer: 2025-0001');
select t.refused('wrong input', 'an answer to a difference without its paper', t.ans_sql('2025-0001', 'WAIVED', '{"reference": " "}'), 'number of the paper');
select t.refused('wrong input', 'an answer to a difference without a reason', t.ans_sql('2025-0001', 'WAIVED', '{"reason": ""}'), 'Enter the reason');
select t.refused('wrong input', 'an answer to a difference of an unknown kind', t.ans_sql('2025-0001', 'FORGOTTEN'), 'kind of answer');
select t.refused('wrong input', 'an answer to more than the difference is', t.ans_sql('2025-0001', 'WAIVED', '{"qty": 1001}'), 'Only 1000');
reset role;
select t.breaks('answer a difference', 'manager', t.ans_sql('2025-0001', 'WAIVED'), 'cst.exposure_answer', '{cst.exposure_answer}');
set role authenticated;
select t.refused('again', 'answer a difference twice', t.ans_sql('2025-0001', 'WAIVED'), 'Nothing of this difference is left');
select t.ok('differences', 'a proposed answer closes nothing', pg_temp.found('Y-FG') ->> 'state' = 'IN_WORK', pg_temp.found('Y-FG')::text);
select t.refused('fiscal years', 'nor does the year close on it', format('select public.fn_fyr_close(%L, true)', t.yr('2025')), 'without an answer');
select t.refused('differences', 'the one who prepared an answer does not approve it', t.ans_step('2025-0001', 'APPROVE'), 'Another person');
select t.as_person('approver');
select t.refused('differences', 'nor is it approved without the paper of the authority', t.ans_step('2025-0001', 'APPROVE'), 'document of the authority');
select t.refused('wrong input', 'an answer refused without a reason', t.ans_step('2025-0001', 'REFUSE'), 'Enter the reason');
do $$ begin perform t.decision('EXPOSURE_ANSWER', (t.ans('2025-0001')).id); end $$;
reset role;
select t.breaks('decide on an answer', 'approver', t.ans_step('2025-0001', 'APPROVE'), 'cst.exposure_answer', '{cst.exposure_answer}');
set role authenticated;
select t.refused('again', 'decide on an answer twice', t.ans_step('2025-0001', 'APPROVE'), 'does not fit');
select t.as_person('manager');
select t.ok('differences', 'an approved answer with its paper closes the difference', pg_temp.found('Y-FG') ->> 'state' = 'DONE', pg_temp.found('Y-FG')::text);
select t.refused('fiscal years', 'material that nobody explained and a product without accepted figures hold the year open too', format('select public.fn_fyr_close(%L, true)', t.yr('2025')), 'missing in the numbers of the year: 2025-0002, 2025-0003');
do $$ declare n text; begin foreach n in array '{2025-0002,2025-0003}'::text[] loop perform t.do(t.ans_sql(n, 'EXPLAINED')); perform t.decision('EXPOSURE_ANSWER', (t.ans(n)).id); perform t.as_person('approver'); perform t.do(t.ans_step(n, 'APPROVE')); perform t.as_person('manager'); end loop; end $$;
select t.refused('fiscal years', 'nor by the one who prepared the report', format('select public.fn_fyr_close(%L, true)', t.yr('2025')), 'Another person');
reset role;
select t.breaks('close a fiscal year', 'approver', format('select public.fn_fyr_close(%L, true)', t.yr('2025')), 'cst.fiscal_event', '{cst.fiscal_year,cst.fiscal_event}');
set role authenticated;
select t.refused('again', 'close a fiscal year twice', format('select public.fn_fyr_close(%L, true)', t.yr('2025')), 'done already');
select t.refused('fiscal years', 'a closed year is not reported again', format('select public.fn_fyr_report_make(%L, ''x'')', t.yr('2025')), 'is closed');
select t.refused('wrong input', 'a fiscal year reopened without a reason', format('select public.fn_fyr_close(%L, false)', t.yr('2025')), 'Enter the reason');
do $$ begin perform public.fn_fyr_close(t.yr('2025'), false, 'customs asked again'); end $$;
select t.ok('fiscal years', 'it is reopened with a reason that everybody sees', exists (select 1 from jsonb_array_elements(public.fn_fyr_home() -> 'years') y cross join jsonb_array_elements(y -> 'events') e where e ->> 'note' = 'customs asked again'));

-- something is written down after the report was prepared: the report is old
do $$ begin perform t.do(format('select public.fn_fyr_period_lock(%s, false, ''late order'')', p)) from (select t.period_of('2025', '2025-10-31') p) x; perform t.do(t.mo_sql('YO-5', '{"item_code": "Y-FG2", "started_on": "2025-10-01"}')); perform t.do(t.mv('YO-5', 'ISSUE', 5, '{"item_code": "C-MAT", "lot_no": "YB/1", "moved_on": "2025-10-10"}')); perform t.do(t.mo_step('YO-5', 'FINISH', '{"produced": 4, "day": "2025-10-31"}')); end $$;
select t.as_person('manager');
do $$ begin perform t.do(t.lock_sql('2025', '2025-10-15', true)); end $$;
select t.as_person('approver');
select t.refused('fiscal years', 'a year whose books changed after its report is not closed', format('select public.fn_fyr_close(%L, true)', t.yr('2025')), 'after the yearly report was prepared');
select t.as_person('manager');
do $$ begin perform t.do(format('select public.fn_fyr_report_make(%L, ''an order came late'')', t.yr('2025'))); end $$;
select t.ok('differences', 'a new version keeps the number and the answer of a difference that did not change', pg_temp.found('Y-FG') ->> 'exposure_no' = '2025-0001' and pg_temp.found('Y-FG') ->> 'state' = 'DONE', pg_temp.found('Y-FG')::text);
select t.ok('differences', 'one that grew is open again for what is more, and tells what it was', pg_temp.found('Y-FG2') ->> 'state' = 'OPEN' and pg_temp.found('Y-FG2') -> 'history' -> 0 ->> 'what' = 'CHANGED' and (pg_temp.found('Y-FG2') -> 'history' -> 0 ->> 'qty_before')::numeric = 150, pg_temp.found('Y-FG2')::text);
do $$ begin perform t.do(t.ans_step('2025-0001', 'TAKE_BACK', 'customs changed its mind')); end $$;
select t.ok('differences', 'an answer that is taken back leaves the difference open', pg_temp.found('Y-FG') ->> 'state' = 'OPEN' and (pg_temp.found('Y-FG') ->> 'left_qty')::numeric = 1000, pg_temp.found('Y-FG')::text);

-- nobody else
select t.as_person('purchaser');
select t.refused('no right', 'a purchaser sees no fiscal years', 'select public.fn_fyr_home()', 'manager');
select t.refused('no right', 'a purchaser sets up a fiscal year', t.year_sql('P', '2020-01-01', '2020-12-31'), 'manager');
select t.refused('no right', 'a purchaser closes a period', 'select public.fn_fyr_period_lock(1, true)', 'manager');
select t.refused('no right', 'a purchaser prepares the yearly report', format('select public.fn_fyr_report_make(%L)', t.yr('2025')), 'manager');
select t.refused('no right', 'a purchaser reviews the yearly report', t.ystep('2025', 'EXAMINED', 'X'), 'manager');
select t.refused('no right', 'a purchaser closes a fiscal year', format('select public.fn_fyr_close(%L, true)', t.yr('2025')), 'manager');
select t.refused('no right', 'a purchaser sets a rule of the charge', t.rpc('fn_stl_rule_save', '{"month_pct": 1, "basis": "x", "valid_from": "2025-01-01"}'), 'manager');
select t.refused('no right', 'a purchaser decides on a rule of the charge', t.rule_step('Letter of customs', 'APPROVE'), 'manager');
select t.refused('no right', 'a purchaser prepares a settlement', t.stl_sql('ST-P', 'YA', 1), 'manager');
select t.refused('no right', 'a purchaser approves a settlement', t.sstep('ST-A', 'APPROVE'), 'manager');
select t.refused('no right', 'a purchaser pays a settlement', t.spay('ST-A', 'R-9', '{"duty": 1}'), 'manager');
select t.refused('no right', 'a purchaser answers a difference', t.ans_sql('2025-0001', 'WAIVED'), 'manager');
select t.refused('no right', 'a purchaser decides on an answer', t.ans_step('2025-0001', 'APPROVE'), 'manager');
select t.refused('no right', 'a purchaser undoes a payment of a settlement', 'select public.fn_stl_pay_undo(1, ''x'')', 'manager');
select t.as_person('other_manager');
select t.ok('settlements', 'another organization sees none of it', not exists (select 1 from cst.settlement) and not exists (select 1 from cst.fiscal_year) and not exists (select 1 from cst.yearly_line) and not exists (select 1 from cst.yearly_order) and not exists (select 1 from cst.exposure) and not exists (select 1 from cst.exposure_answer) and (select bool_and(tenant_id is null) from cst.charge_rule));
select t.as_person('manager');
reset role;
