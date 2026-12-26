-- Release 42, V72-06: an exchange difference goes into the books under a rule that a second person approved, once, and is compared with the file of the accounting program; every amount of every import line beside the books.
-- The settlement FX-S of 69: 120.52 dollars, first in the books at 50 and then at 52, so 241.04 pounds more.
set client_min_messages = warning;
create function t.fx_rule(basis text, more jsonb default '{}') returns text language sql stable as $$ select t.rpc('fn_fx_rule_save', jsonb_build_object('valid_from', '2026-01-01', 'loss_account', '6900', 'gain_account', '7900', 'other_account', '2100', 'booked_when', 'SAME_DAY', 'smallest', 1, 'basis', basis) || more) $$;
create function t.fx_rule_step(basis text, action text, note text default null) returns text language sql stable security definer as $$ select t.rpc('fn_fx_rule_step', jsonb_build_object('id', (select r.id from cst.fx_rule r where r.basis = fx_rule_step.basis order by r.created_at desc limit 1), 'action', action, 'note', note)) $$;
create function t.fx_diff(kind text) returns jsonb language sql stable as $$ select d from jsonb_array_elements(public.fn_books_home() -> 'differences') d where d ->> 'settlement_no' = 'FX-S' and d ->> 'kind' = fx_diff.kind limit 1 $$;
create function t.fx_book(kind text) returns text language sql stable as $$ select t.rpc('fn_fx_book', jsonb_build_object('settlement_id', t.fx_diff(kind) ->> 'settlement_id', 'source', t.fx_diff(kind) ->> 'source')) $$;
create function t.fx_entry(back boolean default false) returns cst.fx_entry language sql stable security definer as $$ select e from cst.fx_entry e where e.tenant_id = t.id('NILE') and (e.reverses_id is not null) = back order by e.created_at desc limit 1 $$;
create function t.fx_step(action text, more jsonb default '{}', back boolean default false) returns text language sql stable as $$ select t.rpc('fn_fx_entry_step', jsonb_build_object('id', (t.fx_entry(back)).id, 'action', action) || more) $$;
grant execute on all functions in schema t to public;
select set_config('t.fx', min(a.adjustment_no) filter (where a.n = 1), false), set_config('t.fx2', min(a.adjustment_no) filter (where a.n = 2), false) from (select x.adjustment_no, row_number() over (order by x.approved_at) as n from cst.cost_adjustment x where x.settlement_id = (t.stl('FX-S')).id and x.reverses_id is null) a;
set role authenticated;
select t.as_person('manager');

select t.ok('exchange', 'the difference of 241.04 is shown as pending: no rule, no entry', (select (d ->> 'amount')::numeric = 241.04 and not (d ->> 'rule')::boolean and d ->> 'booked' is null from t.fx_diff('CORRECTION') d), t.fx_diff('CORRECTION')::text);
select t.refused('exchange', 'without an approved rule nothing is booked', t.fx_book('CORRECTION'), 'No approved rule of Finance');
select t.refused('wrong input', 'a rule without accounts', t.fx_rule('x', '{"gain_account": " "}'), 'accounts of loss and gain');
select t.refused('wrong input', 'a rule with one account on both sides', t.fx_rule('x', '{"other_account": "69 00"}'), 'another one');
select t.refused('wrong input', 'a rule without its paper', t.fx_rule(' '), 'policy or the letter');
select t.refused('wrong input', 'a rule without the day in the books', t.fx_rule('x', '{"booked_when": "LATER"}'), 'day in the books');
select t.refused('wrong input', 'a rule that books nothing', t.fx_rule('x', '{"smallest": 0}'), '0.01 or more');
reset role;
select t.breaks('write a rule for exchange differences down', 'manager', t.fx_rule('Policy FX 1'), 'cst.fx_rule', '{cst.fx_rule}');
set role authenticated;
select t.refused('again', 'two rules from one day', t.fx_rule('Policy FX 2'), 'already');
select t.refused('exchange', 'a rule that nobody approved is not used', t.fx_book('CORRECTION'), 'No approved rule of Finance');
select t.refused('exchange', 'the one who wrote the rule does not approve it', t.fx_rule_step('Policy FX 1', 'APPROVE'), 'Another person');
select t.refused('wrong input', 'a rule for exchange differences refused without a reason', t.fx_rule_step('Policy FX 1', 'REFUSE'), 'Enter the reason');
select t.as_person('approver');
do $$ begin perform t.do(t.decide('FX_RULE', (select w ->> 'item' from jsonb_array_elements(public.fn_approvals() -> 'waiting') w where w ->> 'kind' = 'FX_RULE'), false, 'The accountant wants the end of the month')); perform t.as_person('manager'); perform t.do(t.fx_rule('Policy FX 3', '{"smallest": 1000}')); end $$;
reset role;
select t.breaks('decide on a rule for exchange differences', 'approver', t.fx_rule_step('Policy FX 3', 'APPROVE'), 'cst.fx_rule', '{cst.fx_rule}');
set role authenticated;
select t.refused('again', 'decide on a rule for exchange differences twice', t.fx_rule_step('Policy FX 3', 'APPROVE'), 'does not fit');
select t.as_person('manager');
select t.refused('exchange', 'what the rule calls too small is not booked', t.fx_book('CORRECTION'), 'books nothing below 1000');
do $$ begin perform t.do(t.fx_rule_step('Policy FX 3', 'TAKE_BACK', 'Too high')); exception when others then perform t.as_person('approver'); perform t.do(t.fx_rule_step('Policy FX 3', 'TAKE_BACK', 'Too high')); perform t.as_person('manager'); end $$;
do $$ begin perform t.do(t.fx_rule('Policy FX 4', '{"booked_when": "MONTH_END"}')); perform t.as_person('approver'); perform t.do(t.fx_rule_step('Policy FX 4', 'APPROVE')); perform t.as_person('manager'); end $$;
select t.refused('wrong input', 'an entry for a difference that is not there', t.rpc('fn_fx_book', jsonb_build_object('settlement_id', (t.stl('FX-S')).id, 'source', 'PAYMENT 0')), 'not there any more');
select t.refused('exchange', 'a difference of 0 is not booked', t.fx_book('PAYMENT'), 'books nothing below');
reset role;
select t.breaks('prepare the entry of an exchange difference', 'manager', t.fx_book('CORRECTION'), 'cst.fx_entry', '{cst.fx_entry}');
set role authenticated;
select t.refused('again', 'one difference has one entry', t.fx_book('CORRECTION'), 'has an entry already');
select t.ok('exchange', 'dearer in pounds is a loss: debit 6900, credit 2100, on the last day of the month', (select e.amount = 241.04 and e.debit_account = '6900' and e.credit_account = '2100' and e.booked_on = (date_trunc('month', e.happened_on) + interval '1 month - 1 day')::date and e.source_amount = 120.52 and e.rate_books = 50 from t.fx_entry() e), t.fx_entry()::text);
select t.refused('exchange', 'the one who prepared the entry does not approve it', t.fx_step('APPROVE'), 'Another person');
select t.refused('exchange', 'an entry that nobody approved is not posted', t.fx_step('POSTED', '{"reference": "FX-E1"}'), 'does not fit');
select t.refused('wrong input', 'an entry withdrawn without a reason', t.fx_step('WITHDRAW'), 'Enter the reason');
select t.ok('exchange', 'it waits on the page of approvals with its amount', exists (select 1 from jsonb_array_elements(public.fn_approvals() -> 'waiting') w where w ->> 'kind' = 'FX_ENTRY' and (w ->> 'amount')::numeric = 241.04), (public.fn_approvals() -> 'waiting')::text);
reset role;
create temp table was as select a.id, a.status, to_jsonb(k) as lot from cst.cost_adjustment a join cst.cost_adjustment_lot k on k.adjustment_id = a.id where a.settlement_id = (t.stl('FX-S')).id;
select t.breaks('decide on the entry of an exchange difference', 'approver', t.fx_step('APPROVE'), 'cst.fx_entry', '{cst.fx_entry}');
select t.ok('exchange', 'the landed cost is not touched by it', not exists (select 1 from was w left join cst.cost_adjustment a on a.id = w.id left join cst.cost_adjustment_lot k on k.adjustment_id = a.id and to_jsonb(k) = w.lot where k.adjustment_id is null or a.status <> w.status));
set role authenticated;
select t.refused('again', 'approve the entry of an exchange difference twice', t.fx_step('APPROVE'), 'does not fit');
select t.as_person('manager');
select t.refused('wrong input', 'an entry posted without its number', t.fx_step('POSTED'), 'number of the entry');
select t.refused('exchange', 'a number that belongs to an adjustment', t.fx_step('POSTED', '{"reference": "fj-5"}'), 'belongs to another');
do $$ begin perform t.do(t.fx_step('POSTED', '{"reference": "FX-E1"}')); end $$;
select t.refused('exchange', 'the number alone proves nothing', t.fx_step('RECONCILED'), 'not in a file');
do $$ declare d date := (t.fx_entry()).booked_on; begin
  perform t.do(t.booked('FX-E1', '{"6900": -241.04, "2100": 241.04}', d)); perform t.do(t.booked('FX-E2', '{"6900": 241.04, "2100": -241.04}', d - 40));
  perform t.do(t.booked('FX-E3', '{"6900": 241.04, "2100": -241.04}', d, 'USD')); perform t.do(t.booked('FX-E4', '{"6900": 241.04, "2100": -241.04}', d)); end $$;
select t.refused('exchange', 'debit and credit the wrong way round', t.fx_step('RECONCILED'), 'has to show 241.04 on account 6900');
select t.refused('exchange', 'another number needs a reason', t.fx_step('POSTED', '{"reference": "FX-E2"}'), 'Enter the reason');
do $$ begin perform t.do(t.fx_step('POSTED', '{"reference": "FX-E2", "note": "Wrong side"}')); end $$;
select t.refused('exchange', 'an entry of another month', t.fx_step('RECONCILED'), 'another month');
do $$ begin perform t.do(t.fx_step('POSTED', '{"reference": "FX-E3", "note": "Wrong month"}')); end $$;
select t.refused('exchange', 'an entry in dollars', t.fx_step('RECONCILED'), 'another currency than EGP');
do $$ begin perform t.do(t.fx_step('POSTED', '{"reference": "FX-E4", "note": "In pounds"}')); perform t.do(t.fx_step('RECONCILED')); end $$;
select t.ok('exchange', 'checked against the file it counts as booked, with who prepared and who approved it', (select e ->> 'status' = 'RECONCILED' and e ->> 'misfit' is null and not (e ->> 'changed')::boolean and e ->> 'by' <> e ->> 'decider' from jsonb_array_elements(public.fn_books_home() -> 'entries') e where e ->> 'entry_no' = 'FX-E4'), (public.fn_books_home() -> 'entries')::text);
select t.refused('exchange', 'an adjustment cannot name the entry of an exchange difference', t.astep(current_setting('t.fx'), 'POSTED', '{"reference": "FX-E4", "note": "x"}'), 'does not fit|belongs to another');

-- taken back: an entry of the other sign, that another person approves; then it can be booked anew, once
select t.as_person('approver');
select t.refused('wrong input', 'an entry taken back without a reason', t.fx_step('REVERSE'), 'Enter the reason');
select t.refused('wrong input', 'an entry taken back before it was booked', t.fx_step('REVERSE', '{"note": "x", "day": "2020-01-01"}'), 'before the day');
do $$ begin perform t.do(t.fx_step('REVERSE', '{"note": "The rate was corrected"}')); end $$;
select t.refused('again', 'one entry is taken back once', t.fx_step('REVERSE', '{"note": "x"}'), 'being taken back already');
select t.as_person('manager');
select t.refused('exchange', 'until that is approved the difference counts as booked', t.fx_book('CORRECTION'), 'has an entry already');
do $$ begin perform t.do(t.fx_step('APPROVE', '{}', true)); end $$;
select t.ok('exchange', 'the entry that takes it back has the other sign and the accounts the other way round', (select e.amount = -241.04 and e.debit_account = '2100' and e.credit_account = '6900' and e.status = 'APPROVED' from t.fx_entry(true) e) and (t.fx_entry()).taken_back and (t.fx_entry()).status = 'RECONCILED', t.fx_entry(true)::text);
do $$ begin perform t.do(t.fx_step('POSTED', '{"reference": "FX-R1"}', true)); perform t.do(t.booked('FX-R1', '{"6900": -241.04, "2100": 241.04}', (t.fx_entry(true)).booked_on)); perform t.do(t.fx_step('RECONCILED', '{}', true)); perform t.do(t.fx_book('CORRECTION')); end $$;
select t.refused('exchange', 'booked anew, and once only', t.fx_book('CORRECTION'), 'has an entry already');
select t.ok('exchange', 'all that is approved adds up to nothing, the new one waits', (select sum(e.amount) filter (where e.status = 'RECONCILED') = 0 and count(*) filter (where e.status = 'PREPARED') = 1 from cst.fx_entry e where e.source = (t.fx_entry()).source));

-- a payment that is taken back after its entry was prepared
do $$ begin perform t.do(t.fx_rule_step('Policy FX 4', 'TAKE_BACK', 'New accounts')); perform t.do(t.fx_rule('Policy FX 5', '{"loss_account": "6950"}')); perform t.as_person('approver'); perform t.do(t.fx_rule_step('Policy FX 5', 'APPROVE')); end $$;
select t.refused('exchange', 'prepared under a rule that is gone', t.fx_step('APPROVE'), 'rule of Finance has changed');
do $$ begin perform t.as_person('manager'); perform t.do(t.fx_step('WITHDRAW', '{"note": "New accounts"}')); perform t.do(t.fx_book('CORRECTION')); end $$;
reset role;
update cst.fx_entry set amount = 200 where id = (t.fx_entry()).id;
set role authenticated;
select t.ok('exchange', 'an entry whose difference is another one now is marked', (select (e ->> 'changed')::boolean from jsonb_array_elements(public.fn_books_home() -> 'entries') e where e ->> 'id' = (t.fx_entry()).id::text));
select t.as_person('approver');
select t.refused('exchange', 'and not approved', t.fx_step('APPROVE'), 'has changed since');
select t.as_person('manager');

-- every amount of every import line beside the books
select t.ok('exchange', 'the three amounts of FX-1 fit, each on its account', (select count(*) = 3 and bool_and(q ->> 'state' = 'FITS' and q ->> 'declaration_no' = 'FX-1' and (q ->> 'line_no')::integer = 1 and q ->> 'entry_no' = 'FJ-5' and q ->> 'answered_on' is not null) from jsonb_array_elements(public.fn_books_home() -> 'parts') q where q ->> 'adjustment_no' = current_setting('t.fx')), (select jsonb_agg(q)::text from jsonb_array_elements(public.fn_books_home() -> 'parts') q where q ->> 'declaration_no' = 'FX-1'));
select t.ok('exchange', 'what Finance has not answered says so', (select bool_and(q ->> 'state' = 'NOT_ANSWERED' and q ->> 'in_books' is null) and count(*) = 3 from jsonb_array_elements(public.fn_books_home() -> 'parts') q where q ->> 'adjustment_no' = current_setting('t.fx2')));
do $$ declare n text := current_setting('t.fx2'); begin
  perform t.do(t.astep(n, 'NOTIFIED', '{"reference": "L-1"}')); perform t.do(t.astep(n, 'ACKNOWLEDGED', '{"reference": "L-2"}')); perform t.do(t.astep(n, 'TREATED', '{"reference": "L-3"}')); end $$;
select t.refused('exchange', 'an adjustment cannot name the entry of an exchange difference', t.astep(current_setting('t.fx2'), 'POSTED', '{"reference": "FX-E4"}'), 'belongs to another');
select t.ok('exchange', 'answered and not posted', (select bool_and(q ->> 'state' = 'NOT_POSTED') from jsonb_array_elements(public.fn_books_home() -> 'parts') q where q ->> 'adjustment_no' = current_setting('t.fx2')));
do $$ begin perform t.do(t.astep(current_setting('t.fx2'), 'POSTED', '{"reference": "FX-P1"}')); end $$;
select t.ok('exchange', 'posted by hand, and no file shows it', (select bool_and(q ->> 'state' = 'NO_ENTRY') from jsonb_array_elements(public.fn_books_home() -> 'parts') q where q ->> 'adjustment_no' = current_setting('t.fx2')));
do $$ begin perform t.do(t.booked('FX-P1', '{"1310": 5200, "6100": 930, "1400": 137.04, "2100": -6267.04}')); end $$;
select t.ok('exchange', 'the duty fits; the charge and its VAT are named as different', (select jsonb_object_agg(q ->> 'code', q ->> 'state') = '{"DUTY_PRINCIPAL_DUE": "FITS", "ADDITIONAL_CUSTOMS_CHARGE": "DIFFERENT", "VAT_ON_ADDITIONAL_CUSTOMS_CHARGE": "DIFFERENT"}' from jsonb_array_elements(public.fn_books_home() -> 'parts') q where q ->> 'adjustment_no' = current_setting('t.fx2')), (select jsonb_agg(q)::text from jsonb_array_elements(public.fn_books_home() -> 'parts') q where q ->> 'adjustment_no' = current_setting('t.fx2')));

select t.as_person('purchaser');
select t.refused('no right', 'a purchaser writes a rule for exchange differences', t.fx_rule('x'), 'manager');
select t.refused('no right', 'a purchaser approves a rule for exchange differences', t.fx_rule_step('Policy FX 5', 'APPROVE'), 'manager');
select t.refused('no right', 'a purchaser prepares the entry of an exchange difference', t.rpc('fn_fx_book', '{}'), 'manager');
select t.refused('no right', 'a purchaser approves the entry of an exchange difference', t.fx_step('APPROVE'), 'manager');
select t.refused('exchange', 'a purchaser does not see the books', 'select public.fn_books_home()', 'manager');
select t.as_person('other_manager');
select t.ok('exchange', 'another organization sees none of it', not exists (select 1 from cst.fx_rule) and not exists (select 1 from cst.fx_entry));
reset role;
