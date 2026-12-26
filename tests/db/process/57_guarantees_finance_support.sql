-- Guarantees that change and end, Finance that is told until it answers and is checked against the books, export money and expected support
-- (programme V7.0, sections 21, 22 and 25). Every rate is invented.
set client_min_messages = warning;
create function t.lg(no text, amount numeric, more jsonb default '{}') returns text language sql stable as $$ select t.rcv('guarantee', jsonb_build_object('guarantee_no', no, 'kind', 'LETTER', 'currency', 'EGP', 'amount', amount, 'issued_on', current_date - 30, 'expires_on', current_date + 300) || more) $$;
create function t.lg_now(no text, col text) returns numeric language sql as $$ select (t.gua(no) ->> col)::numeric $$;
create function t.books_sql(no text, amount numeric, more jsonb default '{}') returns text language sql stable as $$
  select t.rpc('fn_books_import', jsonb_build_object('file_name', 'books.csv', 'rows', jsonb_build_array(jsonb_build_object('entry_no', no, 'day', current_date, 'account', '1300', 'debit', amount, 'currency', 'EGP'), jsonb_build_object('entry_no', no, 'day', current_date, 'account', '2100', 'credit', amount, 'currency', 'EGP'))) || more) $$;
create function t.money_in(ecd text, amount numeric, more jsonb default '{}') returns text language sql stable as $$ select t.rpc('fn_export_receipt_save', jsonb_build_object('declaration_id', t.decl(ecd), 'amount', amount, 'reference', 'SWIFT-' || ecd, 'received_on', current_date) || more) $$;
create function t.receipt(ecd text) returns bigint language sql stable security definer as $$ select max(id) from cst.export_receipt where declaration_id = t.decl(ecd) and reverses_id is null $$;
create function t.forecast(ecd text, prog text) returns jsonb language sql as $$ select e from jsonb_array_elements(public.fn_edf_forecast() -> 'expected') e where e ->> 'declaration_no' = ecd and e ->> 'programme' = prog $$;
create function t.owed_all() returns numeric language sql stable security definer as $$ select sum(o.payable) from cst.fn_obligations(t.id('NILE')) o $$;
create function t.follow() returns integer language sql security definer as $$ select cst.fn_finance_follow() $$;
create function t.notices(no text) returns text language sql stable security definer as $$ select string_agg(n.kind || case when n.error is null then '' else ' failed' end, ',' order by n.nr) from cst.finance_notice n where n.adjustment_id = (t.adj(no)).id $$;
create function t.days_pass(no text, n int) returns void language sql security definer set session_replication_role = replica as $$ update cst.finance_notice set sent_at = sent_at - make_interval(days => n) where adjustment_id = (t.adj(no)).id $$;
create function t.gone(away boolean) returns void language sql security definer set session_replication_role = replica as $$ update public.users set is_active = not away where tenant_id = t.id('NILE') or id in (select d.user_id from public.director_organizations d where d.tenant_id = t.id('NILE')) $$;
set role authenticated;
select t.as_person('manager');

-- guarantees: what they cover
select t.refused('wrong input', 'a guarantee covers something unknown', t.lg('L-A', 1000, '{"covers": ["FEES"]}'), 'Choose what the guarantee covers');
select t.refused('wrong input', 'a guarantee of an unknown kind', t.lg('L-A', 1000, '{"kind": "GOLD"}'), 'Choose the kind of guarantee');
do $$ begin perform t.do(t.lg('L-A', 1000, '{"covers": ["VAT", "DUTY"]}')); perform t.do(t.lg('L-B', 500)); perform t.do(t.lg('L-C', 900)); perform t.do(t.lg('L-USD', 900, '{"currency": "USD"}')); perform t.do(t.lg('L-DUTY', 900, '{"covers": ["DUTY"]}')); perform t.do(t.lg('L-ZONE', 900, '{"scheme": "FZN"}')); perform t.do(t.lg('L-OLD', 900, jsonb_build_object('expires_on', current_date - 1))); end $$;
select t.refused('guarantees', 'one that covers only a part asks what the amount is for', t.gmove('L-A', 'USE', '{"amount": 100}'), 'does not cover everything');
select t.refused('guarantees', 'and refuses what it does not cover', t.gmove('L-A', 'USE', '{"amount": 100, "component": "CHARGE"}'), 'does not cover everything');
select t.refused('wrong input', 'an amount stands for something unknown', t.gmove('L-A', 'USE', '{"amount": 100, "component": "X"}'), 'what the amount stands for');
do $$ begin perform t.do(t.gmove('L-A', 'USE', jsonb_build_object('amount', 400, 'component', 'DUTY', 'declaration_id', t.decl('T-1')))); perform t.do(t.gmove('L-A', 'USE', jsonb_build_object('amount', 200, 'component', 'VAT', 'declaration_id', t.decl('T-1')))); end $$;
select t.refused('guarantees', 'the duty is not released with the VAT', t.gmove('L-A', 'RELEASE', jsonb_build_object('amount', 300, 'component', 'VAT', 'reference', 'R', 'declaration_id', t.decl('T-1'))), 'Only 200.00 is in use');

-- another amount
select t.refused('guarantees', 'the amount of a used guarantee is not typed over', t.lg('L-A', 1200, jsonb_build_object('id', t.gid('L-A'))), 'Record an amendment');
select t.refused('guarantees', 'an amendment needs its letter', t.gmove('L-A', 'AMEND', '{"amount": 1200}'), 'letter that changes the amount');
select t.refused('guarantees', 'nor does it go below what is in use', t.gmove('L-A', 'AMEND', '{"amount": 599, "reference": "AM"}'), 'below the 600.00');
select t.refused('guarantees', 'an amendment changes something', t.gmove('L-A', 'AMEND', '{"amount": 1000, "reference": "AM"}'), 'changes something');
do $$ begin perform t.do(t.gmove('L-A', 'AMEND', '{"amount": 800, "reference": "AM-1"}')); end $$;
select t.ok('guarantees', 'an amendment changes what is free, and the step keeps by how much', t.lg_now('L-A', 'amount') = 800 and t.lg_now('L-A', 'used') = 600 and exists (select 1 from jsonb_array_elements(t.gua('L-A') -> 'moves') m where m ->> 'kind' = 'AMEND' and (m ->> 'change')::numeric = -200), t.gua('L-A')::text);

-- customs claims it: the money is gone from the guarantee, and nothing counts as paid
select t.refused('guarantees', 'a claim of customs needs its letter', t.gmove('L-A', 'CLAIM', jsonb_build_object('amount', 100, 'component', 'DUTY', 'declaration_id', t.decl('T-1'))), 'claim of customs');
select t.refused('guarantees', 'customs claims no more than is in use for it', t.gmove('L-A', 'CLAIM', jsonb_build_object('amount', 401, 'component', 'DUTY', 'reference', 'CL', 'declaration_id', t.decl('T-1'))), 'Only 400.00 is in use');
do $$ declare owed numeric := t.owed_all(); begin
  perform t.do(t.gmove('L-A', 'CLAIM', jsonb_build_object('amount', 100, 'component', 'DUTY', 'reference', 'CL-1', 'declaration_id', t.decl('T-1'))));
  perform t.ok('guarantees', 'a claim takes the amount out of the guarantee, and what is owed stays until it is paid', t.lg_now('L-A', 'amount') = 700 and t.lg_now('L-A', 'used') = 500 and t.owed_all() is not distinct from owed);
end $$;
do $$ begin perform t.do(t.gmove('L-A', 'REVERSAL', jsonb_build_object('note', 'wrong letter', 'reverses_id', t.gmove_id('L-A', 'CLAIM')))); perform t.given('L-A'); end $$;
select t.ok('guarantees', 'a claim taken back gives both back', t.lg_now('L-A', 'amount') = 800 and t.lg_now('L-A', 'used') = 600);
reset role;
select t.ok('guarantees', 'what it was worth yesterday is still known', cst.fn_guarantee_worth(t.gid('L-A'), current_date - 1) = 1000 and cst.fn_guarantee_worth(t.gid('L-A'), current_date) = 800);
set role authenticated;

-- the end of a guarantee
select t.refused('guarantees', 'one in use is not cancelled', t.gmove('L-A', 'CANCEL', '{"reference": "CA"}'), 'still in use');
select t.refused('guarantees', 'its end needs a letter', t.gmove('L-B', 'CANCEL', '{}'), 'letter that ends');
select t.refused('guarantees', 'it is not replaced by itself', t.gmove('L-A', 'REPLACE', jsonb_build_object('reference', 'RP', 'other_id', t.gid('L-A'))), 'Choose the guarantee');
select t.refused('guarantees', 'nor by one that is too small', t.gmove('L-A', 'REPLACE', jsonb_build_object('reference', 'RP', 'other_id', t.gid('L-B'))), 'Only 500.00 of the new');
select t.refused('guarantees', 'nor by one in another currency', t.gmove('L-A', 'REPLACE', jsonb_build_object('reference', 'RP', 'other_id', t.gid('L-USD'))), 'another currency');
select t.refused('guarantees', 'nor by one that covers less', t.gmove('L-A', 'REPLACE', jsonb_build_object('reference', 'RP', 'other_id', t.gid('L-DUTY'))), 'covers less');
select t.refused('guarantees', 'nor by one for another regime', t.gmove('L-A', 'REPLACE', jsonb_build_object('reference', 'RP', 'other_id', t.gid('L-ZONE'))), 'another regime');
select t.refused('guarantees', 'nor by one that has ended', t.gmove('L-A', 'REPLACE', jsonb_build_object('reference', 'RP', 'other_id', t.gid('L-OLD'))), 'does not count on this day');
reset role;
select t.breaks('replace a guarantee', 'manager', t.gmove('L-A', 'REPLACE', jsonb_build_object('reference', 'RP-1', 'other_id', t.gid('L-C'))), 'cst.guarantee_request', '{cst.guarantee_request}');
set role authenticated;
do $$ begin perform t.do(t.gstep('L-A', 'TAKE_BACK')); perform t.ok('guarantees', 'taken back, nothing waits and nothing moved', t.gua('L-A') ->> 'waits' is null and t.lg_now('L-A', 'used') = 600);
  perform t.do(t.gmove('L-A', 'REPLACE', jsonb_build_object('reference', 'RP-1', 'other_id', t.gid('L-C')))); perform t.given('L-A'); end $$;
select t.ok('guarantees', 'the new one secures the same, amount by amount', t.lg_now('L-A', 'used') = 0 and t.lg_now('L-C', 'used') = 600 and t.gua('L-A') ->> 'ended_how' = 'REPLACED' and t.gua('L-A') ->> 'replaced_with' = 'L-C'
  and (select count(*) = 2 and sum((m ->> 'amount')::numeric) = 600 and bool_and(m ->> 'other' = 'L-A') from jsonb_array_elements(t.gua('L-C') -> 'moves') m), t.gua('L-C')::text);
select t.refused('again', 'a guarantee replaced twice', t.gmove('L-A', 'REPLACE', jsonb_build_object('reference', 'RP', 'other_id', t.gid('L-C'))), 'ended on');
select t.refused('guarantees', 'one that ended is not used again', t.gmove('L-A', 'USE', '{"amount": 1, "component": "DUTY"}'), 'ended on');
select t.refused('guarantees', 'nor changed', t.lg('L-A', 800, jsonb_build_object('id', t.gid('L-A'))), 'ended on');
do $$ declare was numeric := t.money('guaranteed'); begin perform t.do(t.gmove('L-B', 'CANCEL', '{"reference": "CA-1"}')); perform t.given('L-B');
  perform t.ok('guarantees', 'a cancelled one counts no more', t.money('guaranteed') = was - 500 and t.gua('L-B') ->> 'ended_how' = 'CANCELLED'); end $$;

-- Finance is told, reminded, and then the managers are
select t.ok('finance', 'the first message is kept with the adjustment', t.notices('AD-2') = 'FIRST' and exists (select 1 from jsonb_array_elements(t.aview('AD-2') -> 'notices') n where n ->> 'kind' = 'FIRST' and n ->> 'people' <> ''), t.aview('AD-2') ->> 'notices');
do $$ begin perform t.follow(); perform t.ok('finance', 'nobody is told twice on one day', t.notices('AD-2') = 'FIRST');
  perform t.days_pass('AD-2', 1); perform t.follow(); perform t.ok('finance', 'nor after one day', t.notices('AD-2') = 'FIRST');
  perform t.days_pass('AD-2', 1); perform t.follow(); perform t.follow(); perform t.ok('finance', 'after 2 days without an answer it is reminded', t.notices('AD-2') = 'FIRST,REMINDER', t.notices('AD-2'));
  perform t.days_pass('AD-2', 2); perform t.follow(); perform t.days_pass('AD-2', 2); perform t.follow(); perform t.days_pass('AD-2', 9); perform t.follow();
  perform t.ok('finance', 'after 2 reminders the managers are told, once', t.notices('AD-2') = 'FIRST,REMINDER,REMINDER,ESCALATION', t.notices('AD-2')); end $$;
-- a message that reaches nobody is no message
do $$ begin perform t.gone(true); perform t.days_pass('AD-2 REV', 2); perform t.follow(); perform t.gone(false); perform t.ok('finance', 'a message to nobody is kept as failed', t.notices('AD-2 REV') = 'FIRST,REMINDER failed', t.notices('AD-2 REV'));
  perform t.days_pass('AD-2 REV', 1); perform t.follow(); perform t.ok('finance', 'and tried again the next day', t.notices('AD-2 REV') = 'FIRST,REMINDER failed,REMINDER', t.notices('AD-2 REV')); end $$;

-- the books: only what the accounting program shows counts
select t.refused('finance', 'a number that was typed is no proof', t.astep('A-AD99', 'RECONCILED', '{"reference": "A-JV99"}'), 'not in a file of the accounting program');
select t.refused('wrong input', 'a file of the books without rows', t.rpc('fn_books_import', '{"file_name": "x.csv", "rows": []}'), 'no entries');
select t.refused('wrong input', 'a file of the books without a name', t.books_sql('A-JV99', 1, '{"file_name": " "}'), 'no name');
select t.refused('wrong input', 'an entry without its day', t.rpc('fn_books_import', '{"file_name": "x.csv", "rows": [{"entry_no": "J", "account": "1", "debit": 1, "currency": "EGP"}]}'), 'Row 1: an entry needs');
select t.refused('wrong input', 'an entry whose amount is a word', t.rpc('fn_books_import', '{"file_name": "x.csv", "rows": [{"entry_no": "J", "day": "2026-01-01", "account": "1", "debit": "ten", "currency": "EGP"}]}'), 'Row 1: an entry needs');
select t.refused('wrong input', 'debit and credit differ', t.rpc('fn_books_import', '{"file_name": "x.csv", "rows": [{"entry_no": "J", "day": "2026-01-01", "account": "1", "debit": 5, "currency": "EGP"}, {"entry_no": "J", "day": "2026-01-01", "account": "2", "credit": 4, "currency": "EGP"}]}'), 'have to be equal');
select t.refused('wrong input', 'one entry on two days', t.rpc('fn_books_import', '{"file_name": "x.csv", "rows": [{"entry_no": "J", "day": "2026-01-01", "account": "1", "debit": 5, "currency": "EGP"}, {"entry_no": "J", "day": "2026-01-02", "account": "2", "credit": 5, "currency": "EGP"}]}'), 'same day and currency');
select t.refused('wrong input', 'a debit below 0', t.rpc('fn_books_import', '{"file_name": "x.csv", "rows": [{"entry_no": "J", "day": "2026-01-01", "account": "1", "debit": -5, "currency": "EGP"}, {"entry_no": "J", "day": "2026-01-01", "account": "2", "debit": 10, "credit": 5, "currency": "EGP"}]}'), 'below 0');
reset role;
select t.breaks('read in the books', 'manager', t.books_sql('J-OTHER', 60260), 'cst.books_entry', '{cst.books_file,cst.books_entry}');
set role authenticated;
do $$ begin perform t.ok('again', 'the same file of the books is read in again: nothing is doubled', (public.fn_books_import((select jsonb_build_object('file_name', 'books.csv', 'rows', jsonb_build_array(jsonb_build_object('entry_no', 'j-other', 'day', current_date, 'account', '1300', 'debit', 60260, 'currency', 'egp'), jsonb_build_object('entry_no', 'j-other', 'day', current_date, 'account', '2100', 'credit', 60260, 'currency', 'EGP')))))) = '{"entries": 0, "known": 1}'); end $$;
select t.refused('finance', 'an entry that was read in does not change', t.books_sql('J-OTHER', 60261), 'read in before with other');
do $$ begin perform t.do(t.books_sql('A-JV99', 60000)); end $$;
select t.refused('finance', 'the entry shows another amount', t.astep('A-AD99', 'RECONCILED'), 'shows 60000.00 EGP in the books');
select t.ok('finance', 'the page shows both amounts beside each other', (t.aview('A-AD99') -> 'books' ->> 'total')::numeric = 60000 and (t.aview('A-AD99') ->> 'books_total')::numeric = 60260
  and exists (select 1 from jsonb_array_elements(public.fn_lca_home() -> 'books') b where b ->> 'entry_no' = 'A-JV99' and b ->> 'adjustment_no' = 'A-AD99'));

-- money from abroad
do $$ begin perform t.export('G7-1', 100, 1000, '{"discharge_place": "EGALY"}'); perform t.export('G7-2', 100, 400, '{"status": "LODGED", "released_at": null}'); end $$;
select t.refused('wrong input', 'export money without the paper of the bank', t.money_in('G7-1', 100, '{"reference": ""}'), 'paper of the bank');
select t.refused('wrong input', 'export money of 0', t.money_in('G7-1', 0), 'above 0');
select t.refused('export money', 'an import earns nothing abroad', t.money_in('T-1', 100), 'Declaration not found');
reset role;
select t.breaks('record export money', 'manager', t.money_in('G7-1', 600), 'cst.export_receipt', '{cst.export_receipt}');
set role authenticated;
select t.refused('again', 'one paper of the bank for one export twice', t.money_in('G7-1', 600), 'entered for this export already');
select t.ok('export money', '600 of 1,000 came in', (select (e ->> 'received')::numeric = 600 and (e ->> 'received_pct')::numeric = 60 and e ->> 'to' = 'EG' from jsonb_array_elements(public.fn_edf_forecast() -> 'exports') e where e ->> 'declaration_no' = 'G7-1'));

-- what a programme can ask for: countries and money that came in
select t.as_person('platform');
select t.refused('wrong input', 'a programme for a country that does not exist', t.programme('Markets', '{"markets": "EG, ZZ"}'), 'no country with the code ZZ');
select t.refused('wrong input', 'a share of money above 100', t.programme('Markets', '{"collected_pct": 101}'), 'above 0 and up to 100');
do $$ begin perform t.do(t.programme('Markets', '{"markets": "eg", "collected_pct": 80, "council": "Food council", "ceiling": null, "currency": null}')); perform t.do(t.programme('Far away', '{"markets": "DE TR", "ceiling": null, "currency": null}'));
  perform t.do(t.programme('Two rates', '{"ceiling": null, "currency": null, "rates": [{"sector": "All", "rate_pct": 2}, {"sector": "Flour A", "hs_prefix": "1101", "rate_pct": 6}, {"sector": "Flour B", "hs_prefix": "1101", "rate_pct": 4}]}')); end $$;
select t.as_person('manager');
select t.ok('export support', 'an estimate: 5 % of 50,000, and what is missing for it', (t.forecast('G7-1', 'Markets') ->> 'expected')::numeric = 2500 and t.forecast('G7-1', 'Markets') ->> 'missing' = 'MONEY' and t.forecast('G7-1', 'Far away') is null and t.forecast('G7-2', 'Markets') is null, t.forecast('G7-1', 'Markets')::text);
select t.ok('export support', 'of two rates that fit the lowest counts, and it is said', (t.forecast('G7-1', 'Two rates') ->> 'rate_pct')::numeric = 4 and (t.forecast('G7-1', 'Two rates') ->> 'several')::boolean);
select t.refused('export support', 'a programme for other countries', t.edf('G7-X', 'G7-1', 50000, 5, '{"programme": "Far away"}'), 'not for exports to EG');
do $$ begin perform t.do(t.edf('G7-C', 'G7-1', 30000, 5, '{"programme": "Markets"}')); perform t.do(t.step('G7-C', 'REVIEW')); perform t.as_person('approver'); perform t.do(t.step('G7-C', 'APPROVE', '{"note": "The source is not confirmed yet"}')); perform t.as_person('manager'); end $$;
select t.ok('export support', 'what a claim asks for is expected no more', (t.forecast('G7-1', 'Markets') ->> 'open_value')::numeric = 20000 and (t.forecast('G7-1', 'Markets') ->> 'expected')::numeric = 1000);
select t.allow(t.claim_id('G7-C'));
select t.refused('export support', 'a claim is not sent before the money came in', t.step('G7-C', 'SUBMIT', '{"reference": "F-1"}'), '60 % of its value came in from abroad, the programme asks for 80 %');
do $$ begin perform t.do(t.money_in('G7-1', 250, '{"reference": "SWIFT-2"}')); end $$;
do $$ begin perform t.allow(t.claim_id('G7-C')); perform t.do(t.step('G7-C', 'SUBMIT', '{"reference": "F-1"}')); perform t.ok('export support', 'with 85 % it is', t.step('G7-C', 'SUBMIT') is not null and exists (select 1 from jsonb_array_elements(t.home('claims')) c where c ->> 'claim_no' = 'G7-C' and c ->> 'status' = 'SUBMITTED')); end $$;
select t.refused('wrong input', 'export money taken back without a reason', t.rpc('fn_export_receipt_save', jsonb_build_object('reverses_id', t.receipt('G7-1'))), 'Enter the reason');
do $$ begin perform t.do(t.rpc('fn_export_receipt_save', jsonb_build_object('reverses_id', t.receipt('G7-1'), 'note', 'another export'))); end $$;
select t.ok('export money', 'what was taken back counts no more and stays to be seen', (select (e ->> 'received')::numeric = 600 and jsonb_array_length(e -> 'receipts') = 3 from jsonb_array_elements(public.fn_edf_forecast() -> 'exports') e where e ->> 'declaration_no' = 'G7-1'));
select t.refused('export money', 'nor is it taken back twice', t.rpc('fn_export_receipt_save', jsonb_build_object('reverses_id', t.receipt('G7-1'), 'note', 'x')), 'already reversed');

-- who may what
select t.as_person('purchaser');
select t.refused('no right', 'an internal user reads in the books', t.books_sql('J-9', 1), 'Only a manager');
select t.refused('no right', 'an internal user records export money', t.money_in('G7-1', 1, '{"reference": "z"}'), 'Only a manager');
select t.refused('no right', 'an internal user replaces a guarantee', t.gmove('L-C', 'REPLACE', jsonb_build_object('reference', 'x', 'other_id', t.gid('L-USD'))), 'Only a manager');
select t.refused('export support', 'an internal user does not read the estimate', 'select public.fn_edf_forecast()', 'for the Logistics Manager');
select t.ok('finance', 'nor the entries of the books', not exists (select 1 from cst.books_entry) and not exists (select 1 from cst.finance_notice) and not exists (select 1 from cst.export_receipt));
select t.as_person('other_manager');
select t.refused('export money', 'another organization records none', t.money_in('G7-1', 1, '{"reference": "z"}'), 'Declaration not found');
select t.refused('export money', 'nor takes one back', t.rpc('fn_export_receipt_save', jsonb_build_object('reverses_id', t.receipt('G7-1'), 'note', 'x')), 'Receipt not found');
select t.ok('finance', 'another organization sees none of it', not exists (select 1 from cst.books_file) and not exists (select 1 from cst.finance_notice) and not exists (select 1 from cst.export_receipt));
reset role;
