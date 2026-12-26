-- Release 38, V7.1 sections 18 and 20, scenarios 20 and 21: a settlement in dollars and the books in pounds; the entry of the books checked account by account;
-- nothing goes to customs on a rule that nobody confirmed without an exception of another person; the charge counts from the registration of the import.
set client_min_messages = warning;
create function t.rate_sql(rate numeric, day date, a text default 'USD', b text default 'EGP', src text default 'Central bank, closing') returns text language sql stable as $$ select t.rpc('fn_fx_rate_save', jsonb_build_object('from_currency', a, 'to_currency', b, 'rate', rate, 'rate_on', day, 'source', src)) $$;
create function t.rate_step(rate numeric, action text, note text default null) returns text language sql stable security definer as $$ select format('select public.fn_fx_rate_step(%s, %L, %L)', (select max(r.id) from cst.fx_rate r where r.rate = rate_step.rate), action, note) $$;
create function t.checks_of(no text) returns text language sql stable as $$ select string_agg(concat_ws(':', c ->> 'what', c ->> 'account'), ' ' order by n) from jsonb_array_elements(t.aview(no) -> 'checks') with ordinality x (c, n) where not (c ->> 'fits')::boolean $$;
create function t.exc_sql(no text, records uuid[], more jsonb default '{}') returns text language sql stable as $$ select t.rpc('fn_exc_save', jsonb_build_object('exception_no', no, 'legal_basis', 'Letter 12 of the Customs Authority', 'reason', 'The office asks for it before the law is read', 'valid_until', current_date + 10, 'records', to_jsonb(records)) || more) $$;
create function t.exc(no text) returns cst.rule_exception language sql stable security definer as $$ select e from cst.rule_exception e where e.exception_no = no $$;
create function t.exc_step(no text, action text, note text default null) returns text language sql stable as $$ select t.rpc('fn_exc_step', jsonb_build_object('id', (t.exc(no)).id, 'action', action, 'note', note)) $$;
create function t.exc_row(no text) returns jsonb language sql stable as $$ select e from jsonb_array_elements(public.fn_exc_home() -> 'exceptions') e where e ->> 'exception_no' = no $$;
grant execute on all functions in schema t to public;
set role authenticated;
select t.as_person('manager');

-- Scenario 20: USD 100 of duty from 2015-01-01, 12 months at 1.5 %, and 14 % VAT on the charge
do $$ begin perform t.owed('FX-1', 10, 400, 0, t.on_day('2015-01-01')); perform t.do(t.receive_no('FX-1')); perform t.costs('FX-1', 10000); end $$;
reset role;
set session_replication_role = replica;
update cst.declaration set tax_currency = 'USD' where declaration_no = 'FX-1';
set session_replication_role = origin;
set role authenticated;
do $$ begin perform t.do(t.stl_sql('FX-S', 'FX-1', 100, '{"required_on": "2026-01-01", "counts_until": "2016-01-01"}')); end $$;
select t.ok('V7.1', 'S20: USD 100 of duty, 18 of charge, 2.52 of VAT, 120.52 together', t.calc('FX-S', 'charge') = 18 and t.calc('FX-S', 'vat') = 2.52 and t.calc('FX-S', 'total') = 120.52 and t.sview('FX-S') ->> 'currency' = 'USD', t.sview('FX-S')::text);
do $$ begin perform t.accepted('FX-S'); perform t.do(t.sstep('FX-S', 'ASSESS', '{"reference": "FX-A", "duty": 100, "charge": 18, "vat": 2.52}')); perform t.as_person('approver'); perform t.do(t.sstep('FX-S', 'ACCEPT')); perform t.as_person('manager'); end $$;
select t.ok('V7.1', 'S20: without a rate nothing is prepared, and it says which rate is missing', (t.job('FX-S')).status = 'NO_RATE' and (t.job('FX-S')).error like 'There is no approved exchange rate from USD to EGP%' and (t.job('FX-S')).adjustment_id is null, (t.job('FX-S'))::text);
select t.refused('V7.1', 'S20: nor by hand', t.adj_sql('FX-X', 'FX-1', jsonb_build_object('settlement_id', (t.stl('FX-S')).id)), 'no approved exchange rate from USD to EGP');
select t.ok('V7.1', 'S20: trying again without a rate changes nothing', t.follow('FX-S') = 'NO_RATE' and not exists (select 1 from cst.cost_adjustment a where a.settlement_id = (t.stl('FX-S')).id));
select t.refused('wrong input', 'a rate of 0', t.rate_sql(0, current_date), 'above 0');
select t.refused('wrong input', 'a rate between one currency', t.rate_sql(50, current_date, 'EGP'), 'two different currencies');
select t.refused('wrong input', 'a rate without a source', t.rate_sql(50, current_date, 'USD', 'EGP', ' '), 'where the rate comes from');
select t.refused('wrong input', 'a rate without a day', t.rpc('fn_fx_rate_save', '{"from_currency": "USD", "to_currency": "EGP", "rate": 50, "source": "x"}'), 'day of the rate');
select t.refused('wrong input', 'a rate of tomorrow', t.rate_sql(50, current_date + 1), 'in the future');
reset role;
select t.breaks('write an exchange rate down', 'manager', t.rate_sql(50, current_date), 'cst.fx_rate', '{cst.fx_rate}');
set role authenticated;
select t.refused('again', 'two rates of one day', t.rate_sql(51, current_date), 'already');
select t.ok('V7.1', 'S20: a rate that nobody approved is not used, and it waits on the page of approvals', t.follow('FX-S') = 'NO_RATE' and exists (select 1 from jsonb_array_elements(public.fn_approvals() -> 'waiting') w where w ->> 'kind' = 'FX_RATE' and w ->> 'label' like '1 USD = 50 EGP%'));
select t.refused('V7.1', 'S20: the one who wrote it down does not approve it', t.rate_step(50, 'APPROVE'), 'Another person');
select t.refused('wrong input', 'a rate refused without a reason', t.rate_step(50, 'REFUSE'), 'Enter the reason');
reset role;
select t.breaks('decide on an exchange rate', 'approver', t.rate_step(50, 'APPROVE'), 'cst.fx_rate', '{cst.fx_rate,cst.cost_job,cst.cost_adjustment,cst.cost_adjustment_part,cst.cost_adjustment_lot}');
set role authenticated;
select t.refused('again', 'decide on an exchange rate twice', t.rate_step(50, 'APPROVE'), 'does not fit');
select t.as_person('manager');
do $$ begin perform set_config('t.fx', (t.auto('FX-S')).adjustment_no, false); end $$;
select t.ok('V7.1', 'S20: with the approved rate it goes on by itself: 5,000 + 900 + 126 = EGP 6,026', (t.job('FX-S')).status = 'DONE' and (select sum((p ->> 'amount')::numeric) = 6026 and sum((p ->> 'source_amount')::numeric) = 120.52 and count(*) = 3 from jsonb_array_elements(t.aview(current_setting('t.fx')) -> 'parts') p), t.aview(current_setting('t.fx'))::text);
select t.ok('V7.1', 'S20: both currencies, the rate, its direction, day and source stay with it', (select a ->> 'currency' = 'EGP' and a ->> 'source_currency' = 'USD' and (a ->> 'book_rate')::numeric = 50 and a ->> 'fx_how' = 'MULTIPLY' and a ->> 'fx_on' = current_date::text and a ->> 'fx_source' = 'Central bank, closing' and (a ->> 'fx_rounding')::numeric = 0 from t.aview(current_setting('t.fx')) a));
select t.ok('V7.1', 'S20: prepared once, however often it is delivered', t.follow('FX-S') = 'DONE' and t.follow('FX-S') = 'DONE' and (select count(*) = 1 from cst.cost_adjustment a where a.settlement_id = (t.stl('FX-S')).id));
do $$ declare n text := current_setting('t.fx'); begin
  perform t.do(t.treat('DUTY', '{"accounting": "COST_OF_GOODS", "recovery": "NO", "basis": "Policy 2", "account": "1310", "valid_from": "2026-01-01", "regime": "TEMP_ADMISSION"}'));
  perform t.do(t.adj_sql(n, 'FX-1', jsonb_build_object('settlement_id', (t.stl('FX-S')).id, 'finance_person', t.id('finance')))); perform t.agree(n); end $$;
select t.ok('V7.1', 'S20: before and after by import line: 10,000 become 15,000, the charge and its VAT stay out of the stock', (select a ->> 'declaration_no' = 'FX-1' and a ->> 'line_no' = '1' from t.aview(current_setting('t.fx')) a) and t.alot(current_setting('t.fx'), 'base_total') = 10000 and t.alot(current_setting('t.fx'), 'capitalised') = 5000, t.aview(current_setting('t.fx'))::text);

-- the entry of the books: the same total on wrong accounts is not the same entry
do $$ declare n text := current_setting('t.fx'); begin
  perform t.as_person('finance'); perform t.do(t.astep(n, 'NOTIFIED')); perform t.do(t.astep(n, 'ACKNOWLEDGED')); perform t.do(t.astep(n, 'TREATED')); perform t.as_person('manager');
  perform t.do(t.astep(n, 'POSTED', '{"reference": "FJ-1"}'));
  perform t.do(t.booked('FJ-1', '{"1310": 900, "6100": 5000, "1400": 126, "2100": -6026}')); perform t.do(t.booked('FJ-2', '{"1310": 5000, "6100": 900, "1400": 126, "2100": -6026}', current_date - 40));
  perform t.do(t.booked('FJ-3', '{"1310": -5000, "6100": -900, "1400": -126, "2100": 6026}')); perform t.do(t.booked('FJ-4', '{"1310": 100, "6100": 18, "1400": 2.52, "2100": -120.52}', current_date, 'USD'));
  perform t.do(t.booked('FJ-5', '{"1310": 5000, "6100": 900, "1400": 126, "2100": -6026}', current_date, 'EGP', jsonb_build_object('organization', (select o.legal_name_ar from core.organizations o where o.organization_id = t.id('NILE'))))); end $$;
select t.refused('V7.1', 'S20: 6,026 in total, but the charge stands on the account of the duty', t.astep(current_setting('t.fx'), 'RECONCILED'), 'shows 900.00 on account 1310, but this adjustment needs 5000.00 there');
select t.ok('V7.1', 'S20: the page names each account that does not fit', t.checks_of(current_setting('t.fx')) = 'ACCOUNT:1310 ACCOUNT:6100', t.checks_of(current_setting('t.fx')));
select t.refused('V7.1', 'a new number in the books needs a reason', t.astep(current_setting('t.fx'), 'POSTED', '{"reference": "FJ-2"}'), 'Enter the reason');
do $$ begin perform t.do(t.astep(current_setting('t.fx'), 'POSTED', '{"reference": "FJ-2", "note": "The accounts were mixed up"}')); end $$;
select t.refused('V7.1', 'S20: an entry of another month', t.astep(current_setting('t.fx'), 'RECONCILED'), 'belongs to the month');
do $$ begin perform t.do(t.astep(current_setting('t.fx'), 'POSTED', '{"reference": "FJ-3", "note": "Wrong month"}')); end $$;
select t.refused('V7.1', 'S20: debit and credit the wrong way round', t.astep(current_setting('t.fx'), 'RECONCILED'), 'shows -5000.00 on account 1310');
do $$ begin perform t.do(t.astep(current_setting('t.fx'), 'POSTED', '{"reference": "FJ-4", "note": "Wrong side"}')); end $$;
select t.refused('V7.1', 'S20: an entry in the currency of customs', t.astep(current_setting('t.fx'), 'RECONCILED'), 'shows 120.52 USD in the books');
select t.refused('V7.1', 'S20: a file with entries of another organization', t.booked('FJ-6', '{"1": 5, "2": -5}', current_date, 'EGP', '{"organization": "Somebody else"}'), 'belongs to Somebody else');
select t.refused('V7.1', 'S20: an entry counts for one adjustment', t.astep(current_setting('t.fx'), 'POSTED', '{"reference": "JV-1", "note": "x"}'), 'belongs to another adjustment');
do $$ begin perform t.do(t.astep(current_setting('t.fx'), 'POSTED', '{"reference": "FJ-5", "note": "Written anew in pounds"}')); perform t.do(t.astep(current_setting('t.fx'), 'RECONCILED')); end $$;
select t.ok('V7.1', 'S20: corrected in the books it fits, and every number that was named is kept', (t.adj(current_setting('t.fx'))).status = 'RECONCILED' and t.checks_of(current_setting('t.fx')) is null
  and (select string_agg(e ->> 'reference', ' ' order by (e ->> 'id')::bigint) = 'FJ-1 FJ-2 FJ-3 FJ-4 FJ-5' from jsonb_array_elements(t.aview(current_setting('t.fx')) -> 'events') e where e ->> 'action' = 'POSTED'), (t.aview(current_setting('t.fx')) -> 'events')::text);

-- taken back with its own rate, written again with the rate of the day, and what the rate made of it stands apart
do $$ begin perform t.do(t.rate_step(50, 'TAKE_BACK', 'The bank corrected it')); perform t.do(t.rate_sql(0.02, current_date, 'EGP', 'USD', 'Bank, the other way round')); perform t.as_person('approver'); perform t.do(t.decide('FX_RATE', (select w ->> 'item' from jsonb_array_elements(public.fn_approvals() -> 'waiting') w where w ->> 'kind' = 'FX_RATE'), false, 'Use the rate of the central bank')); perform t.as_person('manager');
  perform t.do(t.rate_sql(0.019230769, current_date, 'EGP', 'USD', 'Bank, the other way round')); perform t.as_person('approver'); perform t.do(t.rate_step(0.019230769, 'APPROVE')); perform t.as_person('manager');
  perform t.do(format('select public.fn_lca_reverse(%L, ''Wrong rate'')', (t.adj(current_setting('t.fx'))).id)); end $$;
select t.ok('V7.1', 'S20: the reversal has the rate of what it takes back, though that rate is gone', (select (a ->> 'book_rate')::numeric = 50 and (select sum((p ->> 'amount')::numeric) = -6026 and sum((p ->> 'source_amount')::numeric) = -120.52 from jsonb_array_elements(a -> 'parts') p) from t.aview(current_setting('t.fx') || ' REV') a), t.aview(current_setting('t.fx') || ' REV')::text);
do $$ begin perform t.agree(current_setting('t.fx') || ' REV'); end $$;
do $$ begin perform t.follow('FX-S'); perform set_config('t.fx2', (t.auto('FX-S')).adjustment_no, false); perform t.do(t.astep(current_setting('t.fx2'), 'REVIEWED')); perform t.as_person('approver'); perform t.do(t.astep(current_setting('t.fx2'), 'APPROVED')); perform t.as_person('manager'); end $$;
select t.ok('V7.1', 'S20: written again at 52 to the dollar, a rate written the other way round is divided by', (select a ->> 'fx_how' = 'DIVIDE' and (select sum((p ->> 'amount')::numeric) = 6267.04 from jsonb_array_elements(a -> 'parts') p) from t.aview(current_setting('t.fx2')) a), t.aview(current_setting('t.fx2'))::text);
select t.ok('V7.1', 'S20: the exchange difference of 241.04 stands apart from the settlement', (select count(*) = 1 and bool_and(d ->> 'kind' = 'CORRECTION' and (d ->> 'amount')::numeric = 241.04 and (d ->> 'source_amount')::numeric = 120.52) from jsonb_array_elements(t.aview(current_setting('t.fx2')) -> 'fx_differences') d), (t.aview(current_setting('t.fx2')) -> 'fx_differences')::text);
select t.as_person('approver');
do $$ begin perform t.do(t.sstep('FX-S', 'AUTHORISE')); end $$;
select t.as_person('manager');
do $$ begin perform t.do(t.spay('FX-S', 'FX-R', jsonb_build_object('duty', 100, 'charge', 18, 'vat', 2.52, 'paid_on', current_date))); end $$;
select t.ok('V7.1', 'S20: paid at the rate of the books there is no difference on the payment', (select (d ->> 'amount')::numeric = 0 from jsonb_array_elements(t.aview(current_setting('t.fx2')) -> 'fx_differences') d where d ->> 'kind' = 'PAYMENT'), (t.aview(current_setting('t.fx2')) -> 'fx_differences')::text);

-- amounts below 0 and of 0: customs lowers the duty and keeps the charge
do $$ begin perform t.do(t.spay('FX-S', 'FX-R0', jsonb_build_object('duty', 0))); exception when others then null; end $$;
do $$ begin perform t.owed('FX-2', 10, 400, 0, t.on_day('2015-02-01')); perform t.do(t.receive_no('FX-2')); perform t.costs('FX-2', 10000); perform t.do(t.adj_sql('FX-M', 'FX-2', jsonb_build_object('duty', 100, 'charge', -20, 'vat', 0, 'finance_person', t.id('finance')))); perform t.agree('FX-M'); perform t.as_person('finance'); perform t.do(t.astep('FX-M', 'NOTIFIED')); perform t.do(t.astep('FX-M', 'ACKNOWLEDGED')); perform t.do(t.astep('FX-M', 'TREATED')); perform t.as_person('manager');
  perform t.do(t.astep('FX-M', 'POSTED', '{"reference": "FJ-M1"}')); perform t.do(t.booked('FJ-M1', '{"1310": 100, "6100": 20, "2100": -120}')); perform t.do(t.booked('FJ-M2', '{"1310": 100, "6100": -20, "2100": -80}')); end $$;
select t.ok('V7.1', 'S20: an amount of 0 makes no part', (select count(*) = 2 from jsonb_array_elements(t.aview('FX-M') -> 'parts')));
select t.refused('V7.1', 'S20: an amount below 0 belongs on the credit side', t.astep('FX-M', 'RECONCILED'), 'shows 20.00 on account 6100, but this adjustment needs -20.00 there');
do $$ begin perform t.do(t.astep('FX-M', 'POSTED', '{"reference": "FJ-M2", "note": "Wrong side"}')); perform t.do(t.astep('FX-M', 'RECONCILED')); end $$;
select t.ok('V7.1', 'S20: with 20 on the credit side it fits', (t.adj('FX-M')).status = 'RECONCILED');

-- Scenario 21: customs gets nothing on a rule that nobody confirmed because of a note
do $$ begin perform t.owed('EX-1', 100, 1000, 0, t.on_day('2015-03-01')); perform t.do(t.stl_sql('EX-S', 'EX-1', 100)); perform t.do(t.stl_sql('EX-T', 'EX-1', 100)); perform t.do(t.sstep('EX-S', 'REVIEW')); perform t.do(t.sstep('EX-T', 'REVIEW'));
  perform t.as_person('approver'); perform t.do(t.sstep('EX-S', 'APPROVE')); perform t.do(t.sstep('EX-T', 'APPROVE')); perform t.as_person('manager'); end $$;
create function pg_temp.send(no text, day date default '2026-01-02') returns text language sql as $$ select t.sstep(no, 'SUBMIT', jsonb_build_object('reference', 'L', 'note', 'Our lawyer says it is fine', 'day', day)) $$;
select t.refused('V7.1', 'S21: a note does not send it', pg_temp.send('EX-S'), 'No official source confirms the rule');
select t.ok('V7.1', 'S21: the page names what needs an exception', (select count(*) = 2 and bool_and(not (w ->> 'covered')::boolean) from jsonb_array_elements(public.fn_exc_home() -> 'waiting') w where w ->> 'label' in ('EX-S', 'EX-T')), (public.fn_exc_home() -> 'waiting')::text);
select t.refused('wrong input', 'an exception without a number', t.exc_sql(' ', array[(t.stl('EX-S')).id]), 'Enter a number');
select t.refused('wrong input', 'an exception without a legal basis', t.exc_sql('E-1', array[(t.stl('EX-S')).id], '{"legal_basis": ""}'), 'legal basis');
select t.refused('wrong input', 'an exception without a reason', t.exc_sql('E-1', array[(t.stl('EX-S')).id], '{"reason": ""}'), 'Enter the reason');
select t.refused('wrong input', 'an exception that has ended already', t.exc_sql('E-1', array[(t.stl('EX-S')).id], jsonb_build_object('valid_until', current_date - 1)), 'last day');
select t.refused('wrong input', 'an exception for nothing', t.exc_sql('E-1', '{}'), 'Choose the records');
select t.refused('wrong input', 'an exception for a record that needs none', t.exc_sql('E-1', array[(t.stl('EX-S')).id, (t.stl('FX-S')).id]), 'needs no exception');
reset role;
select t.breaks('write an exception down', 'manager', t.exc_sql('E-1', array[(t.stl('EX-S')).id]), 'cst.rule_exception_event', '{cst.rule_exception,cst.rule_exception_item,cst.rule_exception_event}');
set role authenticated;
select t.refused('again', 'two exceptions with one number', t.exc_sql('e-1', array[(t.stl('EX-S')).id]), 'already used');
select t.refused('V7.1', 'S21: written down alone it allows nothing', pg_temp.send('EX-S'), 'needs an exception');
do $$ begin perform t.decision('RULE_EXCEPTION', (t.exc('E-1')).id); end $$;
reset role;
insert into cst.compliance_setting (tenant_id, two_people) values (t.id('NILE'), false) on conflict (tenant_id) do update set two_people = false;
set role authenticated;
select t.refused('V7.1', 'S21: nobody approves the own exception, also where a second person is switched off', t.exc_step('E-1', 'APPROVE'), 'Another person');
reset role;
update cst.compliance_setting set two_people = true where tenant_id = t.id('NILE');
update cst.settlement set prepared_by = t.id('approver') where settlement_no = 'EX-S';
set role authenticated;
select t.as_person('approver');
select t.refused('V7.1', 'S21: nor the one who prepared the settlement', t.exc_step('E-1', 'APPROVE'), 'You prepared one of the records');
reset role;
update cst.settlement set prepared_by = t.id('manager') where settlement_no = 'EX-S';
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(t.exc_sql('E-2', array[(t.stl('EX-T')).id])); end $$;
select t.as_person('approver');
select t.refused('V7.1', 'S21: without evidence it is not approved', t.exc_step('E-2', 'APPROVE'), 'Add the evidence');
select t.refused('wrong input', 'an exception refused without a reason', t.exc_step('E-2', 'REFUSE'), 'Enter the reason');
do $$ begin perform t.do(t.decide('EXCEPTION', (t.exc('E-2')).id::text, false, 'There is no letter')); end $$;
reset role;
select t.breaks('decide on an exception', 'approver', t.exc_step('E-1', 'APPROVE'), 'cst.rule_exception_event', '{cst.rule_exception,cst.rule_exception_event}');
set role authenticated;
select t.refused('again', 'decide on an exception twice', t.exc_step('E-1', 'APPROVE'), 'does not fit');
select t.as_person('manager');
select t.refused('V7.1', 'S21: it counts only for the records it names', pg_temp.send('EX-T'), 'needs an exception');
reset role;
update cst.rule_exception set valid_until = current_date - 1 where exception_no = 'E-1';
set role authenticated;
select t.refused('V7.1', 'S21: an exception that has ended counts no more', pg_temp.send('EX-S'), 'has ended');
reset role;
update cst.rule_exception set valid_until = current_date + 1 where exception_no = 'E-1';
set role authenticated;
do $$ begin perform t.do(pg_temp.send('EX-S')); end $$;
select t.ok('V7.1', 'S21: with it the settlement is sent, the history says with which, and the rule is no more confirmed than before', (t.stl('EX-S')).customs = 'SUBMITTED' and (t.sview('EX-S') -> 'rule' ->> 'confirmed')::boolean = false and t.sview('EX-S') -> 'exception' ->> 'exception_no' = 'E-1'
  and (select string_agg(h ->> 'action', ' ' order by (h ->> 'id')::bigint) = 'PREPARED APPROVED USED' from jsonb_array_elements(t.exc_row('E-1') -> 'events') h), t.exc_row('E-1')::text);
select t.refused('wrong input', 'an exception taken back without a reason', t.exc_step('E-1', 'TAKE_BACK'), 'Enter the reason');
do $$ begin perform t.do(t.exc_step('E-1', 'TAKE_BACK', 'The office changed its mind')); end $$;
reset role;
select t.ok('V7.1', 'S21: every decision is in the audit log', (select count(*) >= 3 from audit.change_log l where l.table_name = 'cst.rule_exception' and l.row_key::text like '%' || (t.exc('E-1')).id || '%') and (select count(*) >= 4 from audit.change_log l where l.table_name = 'cst.rule_exception_event'));

-- the first day of the charge
set role authenticated;
do $$ begin perform t.do(t.stl_sql('EX-D', 'EX-1', 50)); end $$;
select t.refused('V7.1', 'S21: a manager cannot write another first day', $q$update cst.settlement set counts_from = '2020-01-01' where settlement_no = 'EX-D'$q$, 'permission denied');
reset role;
select t.refused('V7.1', 'S21: nor can the database itself while the rule counts from the registration', $q$update cst.settlement set counts_from = '2020-01-01' where settlement_no = 'EX-D'$q$, 'counts from the registration of the import on 2015-03-01');
select t.refused('V7.1', 'S21: the registration of the import does not move under a settlement', $q$update cst.declaration set lodged_at = '2020-01-01' where declaration_no = 'EX-1'$q$, 'was registered on 2015-03-01');
set role authenticated;
do $$ begin perform t.do(t.rpc('fn_stl_rule_save', '{"regime": "TEMP_ADMISSION", "month_pct": 1.5, "vat_pct": 14, "starts_at": "RELEASED", "basis": "Counts from the release", "valid_from": "2026-06-01"}')); end $$;
select t.as_person('approver');
select t.refused('V7.1', 'S21: a rule with another first day needs a confirmed official source', t.rule_step('Counts from the release', 'APPROVE'), 'confirmed official source');
reset role;
insert into cst.reg_source (module, jurisdiction, authority, regulation, says, url, effective_from, evidence, verified_on, verified_by) select 'CST', 'EG', 'Test authority', 'Test law of the first day', 'The charge counts from the release', 'https://example.com/law', '2020-01-01', 'OFFICIAL', current_date, t.id('platform');
set session_replication_role = replica;
update cst.charge_rule set source_id = (select id from cst.reg_source where regulation = 'Test law of the first day') where basis = 'Counts from the release';
set session_replication_role = origin;
set role authenticated;
select t.as_person('approver');
do $$ begin perform t.do(t.rule_step('Counts from the release', 'APPROVE')); end $$;
select t.as_person('manager');
select t.refused('V7.1', 'S21: and one that was in force when the import was registered', t.stl_sql('EX-E', 'EX-1', 50, '{"required_on": "2026-07-01", "counts_until": "2026-07-01"}'), 'in force on that day');
do $$ begin perform t.owed('EX-2', 100, 1000, 0, t.on_day('2020-03-01')); perform t.do(t.stl_sql('EX-F', 'EX-2', 50, '{"required_on": "2026-07-01", "counts_until": "2026-07-01"}')); end $$;
select t.ok('V7.1', 'S21: then it counts from the release', (t.stl('EX-F')).counts_from = '2020-03-06' and exists (select 1 from jsonb_array_elements(public.fn_stl_home() -> 'sources') q where q ->> 'name' like '%first day%'));

-- who may do it
select t.as_person('purchaser');
select t.refused('no right', 'a purchaser writes an exchange rate down', t.rate_sql(1, current_date), 'manager');
select t.refused('no right', 'a purchaser approves an exchange rate', t.rate_step(50, 'APPROVE'), 'manager');
select t.refused('no right', 'a purchaser writes an exception down', t.exc_sql('E-9', array[(t.stl('EX-T')).id]), 'manager');
select t.refused('no right', 'a purchaser approves an exception', t.exc_step('E-1', 'APPROVE'), 'manager');
select t.as_person('other_manager');
select t.ok('V7.1', 'another organization sees no rates and no exceptions', not exists (select 1 from cst.fx_rate) and not exists (select 1 from cst.rule_exception) and not exists (select 1 from cst.rule_exception_item) and not exists (select 1 from cst.rule_exception_event));
select t.as_person('manager');
reset role;
