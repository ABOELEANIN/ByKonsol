-- The landed cost after a settlement with customs, and what Finance is told (programme V6.0, sections 58 to 63).
set client_min_messages = warning;
-- the change that the app itself prepared for a settlement and that nobody took over yet
create function t.auto_adj(settlement text) returns uuid language sql stable security definer as $$ select a.id from cst.cost_adjustment a where a.settlement_id = settlement::uuid and a.status = 'DRAFT' and a.prepared_by is null $$;
create function t.adj(no text) returns cst.cost_adjustment language sql stable security definer as $$ select a from cst.cost_adjustment a where a.adjustment_no = no $$;
create function t.aview(no text) returns jsonb language sql stable as $$ select a from jsonb_array_elements(public.fn_lca_home() -> 'adjustments') a where a ->> 'adjustment_no' = no $$;
create function t.alot(no text, col text) returns numeric language sql stable as $$ select sum((k ->> col)::numeric) from jsonb_array_elements(t.aview(no) -> 'lots') k $$;
create function t.aplace(no text, place text) returns numeric language sql stable as $$ select sum((k -> 'places' ->> place)::numeric) from jsonb_array_elements(t.aview(no) -> 'lots') k $$;
create function t.adj_sql(no text, icd text, more jsonb default '{}') returns text language sql stable as $$ select t.rpc('fn_lca_save', jsonb_build_object('adjustment_no', no, 'line_id', t.dline(icd), 'cause', 'REASSESSMENT', 'reference', 'A-' || no, 'reason', 'Customs asked for more', 'booked_on', current_date) || jsonb_strip_nulls(jsonb_build_object('id', t.auto_adj(more ->> 'settlement_id'))) || more) $$;
create function t.astep(no text, action text, more jsonb default '{}') returns text language sql stable as $$ select t.rpc('fn_lca_step', jsonb_build_object('id', (t.adj(no)).id, 'action', action) || more) $$;
-- an entry of the books: what stands on each account, above 0 on the debit side
create function t.booked(no text, accounts jsonb, day date default current_date, cur text default 'EGP', more jsonb default '{}') returns text language sql stable as $$
  select t.rpc('fn_books_import', jsonb_build_object('file_name', 'books.csv', 'rows', (select jsonb_agg(jsonb_build_object('entry_no', no, 'day', day, 'account', k, 'debit', greatest(v::numeric, 0), 'credit', greatest(-v::numeric, 0), 'currency', cur) || more) from jsonb_each_text(accounts) e (k, v)))) $$;
-- the entry that Finance writes for an adjustment: every amount on its account, all of it owed to customs
create function t.entry_of(no text) returns jsonb language sql stable as $$ select jsonb_object_agg(x.acc, x.sum) || jsonb_build_object('2100', -sum(x.sum)) from (select p ->> 'account' as acc, sum((p ->> 'amount')::numeric) as sum from jsonb_array_elements(t.aview(no) -> 'parts') p where p ->> 'accounting' <> 'MEMO' group by 1) x $$;
create function t.agree(no text) returns void language plpgsql as $$ begin perform t.do(t.astep(no, 'REVIEWED')); perform t.as_person('approver'); perform t.do(t.astep(no, 'APPROVED')); perform t.as_person('manager'); end $$;
-- the value of a lot is never changed in the app; the test sets the round numbers of the example
create function t.costs(no text, total numeric) returns void language sql security definer set session_replication_role = replica as $$ update goods_services.lot set invoice_value = total, invoice_currency = 'EGP', fx_rate = 1, fx_date = current_date where declaration_line_id = t.dline(no) $$;
create function t.accepted(no text) returns void language plpgsql as $$ begin
  perform t.do(t.sstep(no, 'REVIEW')); perform t.as_person('approver'); perform t.do(t.sstep(no, 'APPROVE')); perform t.as_person('manager'); perform t.allow((t.stl(no)).id); perform t.do(t.sstep(no, 'SUBMIT', '{"reference": "L", "note": "The rule is not confirmed yet"}'));
end $$;
insert into t.ids values ('finance', md5('finance')::uuid) on conflict do nothing;
insert into auth.users (id, email, aud, role) values (t.id('finance'), 'finance@example.com', 'authenticated', 'authenticated') on conflict do nothing;
insert into public.users (id, tenant_id, role, full_name, email, username, portal_role) values (t.id('finance'), t.id('NILE'), 'ADMIN', 'finance', 'finance@example.com', 'finance', 'logistics_director');
set role authenticated;
select t.as_person('manager');
do $$ begin perform public.fn_module_save('LCM', true); end $$;

-- the example of the programme: 1,000 units that cost 1,000,000, then 100,000 duty, 18,000 charge and 2,520 VAT on it
do $$ begin perform t.owed('LA', 1000, 400000, 100000, t.on_day('2025-01-01')); end $$;
select t.refused('landed cost adjustments', 'goods that did not arrive have no cost to adjust', t.adj_sql('AD-0', 'LA', '{"duty": 100}'), 'Receive the goods first');
do $$ begin perform t.do(t.receive_no('LA')); perform t.costs('LA', 1000000); perform t.do(t.stl_sql('ST-L', 'LA', 100000)); end $$;
create function pg_temp.waiting(no text) returns jsonb language sql as $$ select w from jsonb_array_elements(public.fn_lca_home() -> 'waiting') w where w ->> 'settlement_no' = no $$;
select t.refused('landed cost adjustments', 'a settlement that customs has not assessed changes no cost', t.adj_sql('AD-1', 'LA', jsonb_build_object('settlement_id', (t.stl('ST-L')).id)), 'accepted first');
do $$ begin perform t.accepted('ST-L'); perform t.do(t.sstep('ST-L', 'ASSESS', '{"reference": "AS-L", "duty": 100000, "charge": 18000, "vat": 2520}')); perform t.as_person('approver'); perform t.do(t.sstep('ST-L', 'ACCEPT')); perform t.as_person('manager'); end $$;
select t.ok('landed cost adjustments', 'an accepted assessment waits until it is in the cost', (pg_temp.waiting('ST-L') -> 'amounts' ->> 'DUTY_PRINCIPAL_DUE')::numeric = 100000, pg_temp.waiting('ST-L')::text);

select t.refused('wrong input', 'an adjustment without a number', t.adj_sql(' ', 'LA', '{"duty": 1}'), 'Enter a number');
select t.refused('wrong input', 'an adjustment without a reason', t.adj_sql('AD-1', 'LA', '{"duty": 1, "reason": ""}'), 'Enter the reason');
select t.refused('wrong input', 'an adjustment without its paper', t.adj_sql('AD-1', 'LA', '{"duty": 1, "reference": ""}'), 'number of the paper');
select t.refused('wrong input', 'an adjustment of nothing', t.adj_sql('AD-1', 'LA', '{"duty": 0}'), 'amount that changes');
select t.refused('wrong input', 'an adjustment in the future', t.adj_sql('AD-1', 'LA', jsonb_build_object('duty', 1, 'booked_on', current_date + 1)), 'in the future');
select t.refused('wrong input', 'an adjustment with an unknown cause', t.adj_sql('AD-1', 'LA', '{"duty": 1, "cause": "RAIN"}'), 'Choose the cause');
select t.refused('wrong input', 'an adjustment of a line that is not there', t.adj_sql('AD-1', 'NONE', '{"duty": 1}'), 'line of an import');
select t.refused('wrong input', 'an adjustment for a person of another organization', t.adj_sql('AD-1', 'LA', jsonb_build_object('duty', 1, 'finance_person', t.id('other_manager'))), 'person of this organization');
reset role;
select t.breaks('prepare a landed cost adjustment', 'manager', t.adj_sql('AD-1', 'LA', jsonb_build_object('settlement_id', (t.stl('ST-L')).id, 'cause', 'ICA_DEVIATION', 'reference', null, 'finance_person', t.id('finance'), 'answer_by', current_date + 7)), 'cst.cost_adjustment_lot', '{cst.cost_adjustment,cst.cost_adjustment_part,cst.cost_adjustment_lot,cst.cost_adjustment_event}');
set role authenticated;
select t.refused('again', 'one settlement is prepared once', t.adj_sql('AD-1B', 'LA', jsonb_build_object('settlement_id', (t.stl('ST-L')).id)), 'already being prepared');
select t.refused('again', 'two adjustments with one number', t.adj_sql('AD-1', 'LA', '{"duty": 1}'), 'already used');
select t.ok('landed cost adjustments', 'without a decision of Finance no amount goes into the stock', t.alot('AD-1', 'capitalised') = 0 and (select bool_and(p ->> 'accounting' is null) and count(*) = 3 from jsonb_array_elements(t.aview('AD-1') -> 'parts') p), t.aview('AD-1')::text);
do $$ begin perform t.do(t.astep('AD-1', 'REVIEWED')); end $$;
select t.refused('landed cost adjustments', 'a reviewed adjustment is not changed', t.adj_sql('AD-1', 'LA', jsonb_build_object('id', (t.adj('AD-1')).id)), 'Only a draft');
select t.refused('landed cost adjustments', 'the one who prepared it does not approve it', t.astep('AD-1', 'APPROVED'), 'Another person');
select t.as_person('approver');
select t.refused('landed cost adjustments', 'nor is it approved without the treatment of every amount', t.astep('AD-1', 'APPROVED'), 'Finance has not set the treatment');
select t.as_person('manager');
select t.refused('wrong input', 'an adjustment sent back without a reason', t.astep('AD-1', 'BACK'), 'Enter the reason');
do $$ begin
  perform t.do(t.treat('DUTY', '{"accounting": "COST_OF_GOODS", "recovery": "NO", "basis": "Policy 1", "account": "1300", "valid_from": "2025-01-01", "regime": "TEMP_ADMISSION"}'));
  perform t.do(t.treat('MONTHLY_CHARGE', '{"accounting": "EXPENSE", "recovery": "NO", "basis": "Policy 1", "account": "6100", "valid_from": "2025-01-01"}'));
  perform t.do(t.treat('VAT_ON_MONTHLY_CHARGE', '{"basis": "Policy 1", "account": "1400", "valid_from": "2025-01-01", "regime": "TEMP_ADMISSION"}'));
  perform t.do(t.astep('AD-1', 'BACK', '{"note": "treatments"}')); perform t.do(t.astep('AD-1', 'REVIEWED'));
end $$;
select t.ok('landed cost adjustments', '1,000,000 becomes 1,100,000: the duty is capitalised, the charge is an expense, its VAT comes back', t.alot('AD-1', 'base_total') = 1000000 and t.alot('AD-1', 'earlier') = 0 and t.alot('AD-1', 'capitalised') = 100000 and t.alot('AD-1', 'qty') = 1000, t.aview('AD-1')::text);
select t.ok('landed cost adjustments', 'the whole payment of 120,520 is the sum of its treatments', (select sum((p ->> 'amount')::numeric) = 120520 and sum((p ->> 'amount')::numeric) filter (where p ->> 'accounting' = 'EXPENSE') = 18000 and sum((p ->> 'amount')::numeric) filter (where p ->> 'accounting' = 'RECEIVABLE') = 2520 from jsonb_array_elements(t.aview('AD-1') -> 'parts') p));
select t.ok('landed cost adjustments', 'all of it lies in stock while nothing was used', t.aplace('AD-1', 'RAW') = 100000 and t.aplace('AD-1', 'SOLD') = 0);
reset role;
select t.breaks('approve a landed cost adjustment', 'approver', t.astep('AD-1', 'APPROVED'), 'cst.cost_adjustment_event', '{cst.cost_adjustment,cst.cost_adjustment_event}');
set role authenticated;
select t.refused('again', 'approve a landed cost adjustment twice', t.astep('AD-1', 'APPROVED'), 'does not fit');
select t.as_person('manager');
select t.ok('landed cost adjustments', 'then the settlement waits no more', pg_temp.waiting('ST-L') is null);
select t.refused('landed cost adjustments', 'and it is not brought in twice', t.adj_sql('AD-1C', 'LA', jsonb_build_object('settlement_id', (t.stl('ST-L')).id)), 'amount that changes');

-- Finance: nobody counts as informed or as done without evidence
select t.refused('landed cost adjustments', 'Finance is not informed because somebody says so', t.astep('AD-1', 'NOTIFIED'), 'when its person opens this');
select t.refused('landed cost adjustments', 'nothing is posted before Finance knows it', t.astep('AD-1', 'POSTED', '{"reference": "JV-1"}'), 'does not fit');
select t.as_person('finance');
do $$ begin perform t.do(t.astep('AD-1', 'NOTIFIED')); end $$;
select t.as_person('manager');
select t.refused('landed cost adjustments', 'only the person of Finance confirms it', t.astep('AD-1', 'ACKNOWLEDGED'), 'Only the person of Finance');
select t.refused('wrong input', 'Finance disagrees without a reason', t.astep('AD-1', 'DISPUTED'), 'Enter the reason');
select t.as_person('finance');
do $$ begin perform t.do(t.astep('AD-1', 'DISPUTED', '{"note": "which lots?"}')); perform t.do(t.astep('AD-1', 'ACKNOWLEDGED')); perform t.do(t.astep('AD-1', 'TREATED')); end $$;
select t.as_person('manager');
select t.refused('landed cost adjustments', 'an entry in the books has a number', t.astep('AD-1', 'POSTED'), 'number of the entry');
do $$ begin perform t.do(t.astep('AD-1', 'POSTED', '{"reference": "JV-1"}')); perform t.do(t.booked('JV-1', '{"1300": 100000, "6100": 18000, "1400": 2520, "2100": -120520}')); perform t.do(t.astep('AD-1', 'RECONCILED')); perform t.do(t.astep('AD-1', 'CLOSED')); end $$;
select t.ok('landed cost adjustments', 'every step is kept with its evidence', (select count(*) = 12 and bool_or(e ->> 'action' = 'POSTED' and e ->> 'reference' = 'JV-1') from jsonb_array_elements(t.aview('AD-1') -> 'events') e), (t.aview('AD-1') -> 'events')::text);

-- a new assessment brings only the difference, and the material has moved
do $$ begin
  perform t.do(t.mo_sql('LO-1', '{"item_code": "Y-FG", "planned": 100}')); perform t.do(t.mv('LO-1', 'ISSUE', 400, '{"item_code": "C-MAT", "lot_no": "LA/1"}')); perform t.do(t.mv('LO-1', 'WASTE', 50, '{"item_code": "C-MAT", "lot_no": "LA/1", "loss_code": "CUTTING"}'));
  perform t.do(t.mo_step('LO-1', 'FINISH', '{"produced": 300}')); perform t.do(t.mo_sql('LO-2', '{"item_code": "Y-FG", "planned": 100}')); perform t.do(t.mv('LO-2', 'ISSUE', 150, '{"item_code": "C-MAT", "lot_no": "LA/1"}'));
  perform t.do(t.sstep('ST-L', 'ASSESS', '{"reference": "AS-L2", "duty": 90000, "charge": 18000, "vat": 2520}')); perform t.as_person('approver'); perform t.do(t.sstep('ST-L', 'ACCEPT')); perform t.as_person('manager');
  perform t.do(t.adj_sql('AD-2', 'LA', jsonb_build_object('settlement_id', (t.stl('ST-L')).id)));
end $$;
select t.ok('landed cost adjustments', 'customs lowers the duty by 10,000: the next version holds only that, on top of the first', (t.aview('AD-2') ->> 'version')::int = 2 and t.alot('AD-2', 'capitalised') = -10000 and t.alot('AD-2', 'earlier') = 100000 and t.alot('AD-2', 'base_total') = 1000000, t.aview('AD-2')::text);
select t.ok('landed cost adjustments', 'it is divided over where the material is: 45 % stock, 15 % work, 35 % products, 5 % waste', t.alot('AD-2', 'raw_qty') = 450 and t.alot('AD-2', 'wip_qty') = 150 and t.alot('AD-2', 'made_qty') = 350 and t.alot('AD-2', 'scrapped_qty') = 50 and t.aplace('AD-2', 'RAW') = -4500 and t.aplace('AD-2', 'WIP') = -1500 and t.aplace('AD-2', 'PRODUCTS') = -3500 and t.aplace('AD-2', 'SCRAPPED') = -500, t.aview('AD-2')::text);
create function pg_temp.hand(raw numeric, sold numeric, why text default 'sold in the shop') returns jsonb language sql as $$ select jsonb_build_object('id', (t.adj('AD-2')).id, 'places', jsonb_build_array(jsonb_build_object('item_code', 'C-MAT', 'lot_no', 'LA/1', 'raw_qty', raw, 'wip_qty', 150, 'made_qty', 150, 'scrapped_qty', 50, 'sold_qty', sold, 'by_hand_why', why))) $$;
select t.refused('wrong input', 'a lot divided by hand without a reason', t.adj_sql('AD-2', 'LA', pg_temp.hand(450, 200, '')), 'why you divide');
select t.refused('wrong input', 'a lot divided by hand into more than it is', t.adj_sql('AD-2', 'LA', pg_temp.hand(450, 201)), 'have to be 1000 together');
do $$ begin perform t.do(t.adj_sql('AD-2', 'LA', pg_temp.hand(450, 200))); perform t.agree('AD-2'); end $$;
select t.ok('landed cost adjustments', 'what was sold bears its share, it is not put on what is left', t.aplace('AD-2', 'SOLD') = -2000 and t.aplace('AD-2', 'RAW') = -4500 and (select sum(v::numeric) = -10000 from jsonb_each_text(t.aview('AD-2') #> '{lots,0,places}') e (k, v)));
do $$ begin perform t.costs('LA', 1200000); end $$;
select t.ok('landed cost adjustments', 'the first cost stays as it was', (t.aview('AD-1') #>> '{lots,0,original,total}')::numeric = 1000000 and t.alot('AD-1', 'base_total') = 1000000);
reset role;
select t.breaks('reverse a landed cost adjustment', 'manager', format('select public.fn_lca_reverse(%L, ''wrong decision'')', (t.adj('AD-2')).id), 'cst.cost_adjustment_event', '{cst.cost_adjustment,cst.cost_adjustment_part,cst.cost_adjustment_lot,cst.cost_adjustment_event}');
set role authenticated;
select t.refused('again', 'reverse a landed cost adjustment twice', format('select public.fn_lca_reverse(%L, ''x'')', (t.adj('AD-2')).id), 'already');
select t.refused('wrong input', 'a reversal without a reason', format('select public.fn_lca_reverse(%L, '' '')', (t.adj('AD-1')).id), 'Enter the reason');
do $$ begin perform t.agree('AD-2 REV'); end $$;
select t.ok('landed cost adjustments', 'a reversal takes back exactly what was put where', t.aplace('AD-2 REV', 'SOLD') = 2000 and t.alot('AD-2 REV', 'capitalised') = 10000 and (pg_temp.waiting('ST-L') -> 'amounts' ->> 'DUTY_PRINCIPAL_DUE')::numeric = -10000, t.aview('AD-2 REV')::text);
select t.refused('landed cost adjustments', 'a reversal is not reversed', format('select public.fn_lca_reverse(%L, ''x'')', (t.adj('AD-2 REV')).id), 'not reversed');

-- one line in three lots: no cent is lost
select t.ok('landed cost adjustments', 'an amount is divided without losing a cent', cst.fn_split(100, '{1,1,1}') = '{33.33,33.33,33.34}' and cst.fn_split(-0.01, '{1,1,0}') = '{-0.01,0.00,0}' and cst.fn_split(5, '{0,2,0}') = '{0,5,0}');

-- a refund is in the landed cost as soon as it is received, so it is shown and not counted again
select t.refused('wrong input', 'a refund that is not below 0', t.adj_sql('AD-R', 'LA', '{"cause": "DRAWBACK_REFUND", "duty": 100}'), 'below 0');
select t.refused('landed cost adjustments', 'a refund that was not received', t.adj_sql('AD-R', 'LA', '{"cause": "DRAWBACK_REFUND", "duty": -100}'), 'Only 0');

-- the page of the fiscal years learns of it
create function pg_temp.in_year() returns text language sql as $$ select concat_ws(' ', y #>> '{settlements,all}', y #>> '{settlements,adjusted}', y #>> '{settlements,informed}') from jsonb_array_elements(public.fn_fyr_home() -> 'years') y where y ->> 'code' = '2025' $$;
do $$ begin perform t.do(t.stl_sql('ST-Z', 'YA', 100, jsonb_build_object('report_id', (t.rep('2025')).id, 'qty', 22))); perform t.accepted('ST-Z'); perform t.do(t.sstep('ST-Z', 'ASSESS', '{"reference": "AS-Z", "duty": 100, "charge": 0, "vat": 0}')); perform t.as_person('approver'); perform t.do(t.sstep('ST-Z', 'ACCEPT')); perform t.as_person('manager'); end $$;
select t.ok('fiscal years', 'a settlement of the year is not in the cost yet', pg_temp.in_year() = '1 0 0', pg_temp.in_year());
do $$ begin perform t.do(t.adj_sql('AD-Z', 'YA', jsonb_build_object('settlement_id', (t.stl('ST-Z')).id, 'finance_person', t.id('finance')))); perform t.agree('AD-Z'); end $$;
select t.ok('fiscal years', 'approved, it is in the cost', pg_temp.in_year() = '1 1 0', pg_temp.in_year());
select t.as_person('finance');
do $$ begin perform t.do(t.astep('AD-Z', 'NOTIFIED')); end $$;
select t.as_person('manager');
select t.ok('fiscal years', 'and Finance knows when its person has opened it', pg_temp.in_year() = '1 1 1', pg_temp.in_year());

select t.as_person('purchaser');
select t.refused('no right', 'a purchaser sees no landed cost adjustments', 'select public.fn_lca_home()', 'manager');
select t.refused('no right', 'a purchaser prepares a landed cost adjustment', t.adj_sql('AD-P', 'LA', '{"duty": 1}'), 'manager');
select t.refused('no right', 'a purchaser approves a landed cost adjustment', t.astep('AD-1', 'APPROVED'), 'manager');
select t.refused('no right', 'a purchaser reverses a landed cost adjustment', format('select public.fn_lca_reverse(%L, ''x'')', (t.adj('AD-1')).id), 'manager');
select t.as_person('other_manager');
select t.ok('landed cost adjustments', 'another organization sees none of it', not exists (select 1 from cst.cost_adjustment) and not exists (select 1 from cst.cost_adjustment_lot) and not exists (select 1 from cst.cost_adjustment_event));
select t.as_person('manager');
reset role;
