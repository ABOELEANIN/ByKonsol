-- Reconciliation (docs/adr/0110): eleven reconciliations in fifteen statuses, read from where the work is done, and the statement of the bank.
set client_min_messages = warning;
reset role;
create function t.re_id(k text) returns uuid language sql immutable as $$ select md5('reconciliation ' || k)::uuid $$;
create function t.re_rows(code text) returns setof jsonb language sql stable as $$ select x from jsonb_array_elements(public.fn_reconciliation() -> 'rows') x where x ->> 'code' = $1 $$;
create function t.re_gua(k text) returns jsonb language sql stable as $$ select x from t.re_rows('GUA') x where x ->> 'of' = (select g.id::text from cst.guarantee g where g.guarantee_no = k) $$;
create function t.re_say(k text, g text, used numeric, more jsonb default '{}') returns text language sql stable as $$ select format('select public.fn_guarantee_statement_save(%L)', jsonb_build_object('id', t.re_id(k), 'guarantee', (select x.id from cst.guarantee x where x.guarantee_no = g), 'on', public.fn_today(), 'used', used, 'reference', 'BANK-' || k) || more) $$;
create function t.re_undo(k text, why text default 'Wrong day') returns text language sql stable as $$ select format('select public.fn_guarantee_statement_save(%L)', jsonb_build_object('id', t.re_id(k), 'undo', why)) $$;
grant execute on all functions in schema t to public;
insert into cst.guarantee (id, tenant_id, guarantee_no, kind, issuer, scheme, currency, amount, issued_on, covers) select t.re_id(x), t.id('NILE'), x, 'BANK', 'Bank', 'ANY', 'EGP', 1000, '2026-01-01', '{DUTY}' from unnest('{RE-1,RE-2}'::text[]) x;
insert into cst.guarantee_move (guarantee_id, tenant_id, kind, amount, moved_on, reference) values (t.re_id('RE-1'), t.id('NILE'), 'USE', 400, '2026-06-01', 'U-1'), (t.re_id('RE-1'), t.id('NILE'), 'RELEASE', 100, '2026-07-01', 'U-2'), (t.re_id('RE-2'), t.id('NILE'), 'USE', 1000, '2026-06-01', 'U-3');

set role authenticated;
select t.as_person('manager');
select t.ok('reconciliation', 'eleven reconciliations at most, each only with its module', (select count(*) between 8 and 11 from jsonb_array_elements(public.fn_reconciliation() -> 'on')) and not exists (select 1 from jsonb_array_elements(public.fn_reconciliation() -> 'rows') x where not public.fn_reconciliation() -> 'on' @> jsonb_build_array(x ->> 'code')), public.fn_reconciliation() ->> 'on');
select t.ok('reconciliation', 'every line has one of the fifteen statuses', not exists (select 1 from jsonb_array_elements(public.fn_reconciliation() -> 'rows') x where x ->> 'status' is null or x ->> 'status' not in ('OPEN', 'PART_ALLOCATED', 'ALLOCATED', 'DOCUMENTS', 'READY', 'SUBMITTED', 'UNDER_REVIEW', 'INFO_REQUESTED', 'PART_APPROVED', 'APPROVED', 'REJECTED', 'GUARANTEE_RELEASE', 'REFUND', 'DISCHARGED', 'CLOSED')),
  (select string_agg(distinct x ->> 'code' || ' ' || (x ->> 'status'), ', ') from jsonb_array_elements(public.fn_reconciliation() -> 'rows') x));
reset role;
-- nothing is counted twice: the lines of the regimes hold exactly the duty that is suspended
select t.ok('reconciliation', 'the open duty of the lines is the suspended duty of the obligations', (select coalesce(sum(r.amount), 0) from cst.fn_reconciliation_rows(t.id('NILE')) r where r.part in ('LINE', 'TRANSIT'))
  = (select coalesce(sum(o.suspended), 0) from cst.fn_obligations(t.id('NILE')) o where not exists (select 1 from cst.machine_stay m where m.declaration_line_id = o.line_id and m.removed_why is null)),
  (select coalesce(sum(r.amount), 0)::text from cst.fn_reconciliation_rows(t.id('NILE')) r where r.part in ('LINE', 'TRANSIT')) || ' / ' || (select coalesce(sum(o.suspended), 0) from cst.fn_obligations(t.id('NILE')) o where not exists (select 1 from cst.machine_stay m where m.declaration_line_id = o.line_id and m.removed_why is null)));
select t.ok('reconciliation', 'the drawback lines are what nobody claimed yet and what the claims still wait for', (select coalesce(sum(r.amount), 0) from cst.fn_reconciliation_rows(t.id('NILE')) r where r.part = 'RIGHT') = (select coalesce(sum(q.rest), 0) from cst.fn_drawback_rights(t.id('NILE')) q where q.closed_at is null));
select t.ok('reconciliation', 'a line is discharged only when nothing of it is open', not exists (select 1 from cst.fn_reconciliation_rows(t.id('NILE')) r where r.part = 'LINE' and (r.status in ('DISCHARGED', 'GUARANTEE_RELEASE')) <> (r.quantity = 0) and r.quantity is not null));

-- ---------- the statement of the bank ----------
set role authenticated;
select t.as_person('w_auditor');
select t.refused('no right', 'an auditor enters the statement of a bank', t.re_say('S1', 'RE-1', 300), 'see this, not change it|approve');
select t.as_person('manager');
select t.ok('reconciliation', 'a guarantee without a statement waits for its paper', t.re_gua('RE-1') ->> 'status' = 'DOCUMENTS' and t.re_gua('RE-1') ->> 'amount' = '300.00', t.re_gua('RE-1')::text);
select t.refused('wrong input', 'a statement of a bank below 0', t.re_say('S1', 'RE-1', -1), '0 or more');
select t.refused('reconciliation', 'a statement without its amount', t.re_say('S1', 'RE-1', null), '0 or more');
select t.refused('reconciliation', 'nor without its day', t.re_say('S1', 'RE-1', 300, '{"on": ""}'), 'Enter the day');
select t.refused('reconciliation', 'nor from tomorrow', t.re_say('S1', 'RE-1', 300, jsonb_build_object('on', public.fn_today() + 1)), 'in the future');
select t.refused('reconciliation', 'nor without the number of its paper', t.re_say('S1', 'RE-1', 300, '{"reference": ""}'), 'number of the paper');
select t.refused('reconciliation', 'nor for a guarantee nobody knows', t.re_say('S1', 'RE-99', 300), 'Guarantee not found');
select t.refused('reconciliation', 'nor without an id', 'select public.fn_guarantee_statement_save(''{"used": "1"}'')', 'Unknown step');
reset role;
select t.breaks('enter the statement of a bank', 'manager', t.re_say('S1', 'RE-1', 250), 'cst.guarantee_statement', '{cst.guarantee_statement}');
set role authenticated;
select t.as_person('manager');
select t.ok('works', 'a statement of the bank that differs opens the guarantee', t.re_gua('RE-1') ->> 'status' = 'OPEN' and t.re_gua('RE-1') ->> 'n' = '1' and public.fn_reconciliation() -> 'statements' @> jsonb_build_array(jsonb_build_object('id', t.re_id('S1'), 'used', 250, 'ours', 300)), t.re_gua('RE-1')::text);
select t.ok('again', 'the same statement of a bank twice is one', t.do(t.re_say('S1', 'RE-1', 250)) is not null and (select count(*) = 1 from jsonb_array_elements(public.fn_reconciliation() -> 'statements') s where s ->> 'guarantee' = t.re_id('RE-1')::text));
select t.refused('reconciliation', 'two statements of one day', t.re_say('S2', 'RE-1', 300), 'statement of this day already');
select t.refused('wrong input', 'a statement nobody knows is taken back', t.re_undo('S99'), 'not found');
select t.as_person('w_auditor');
select t.refused('no right', 'an auditor takes the statement of a bank back', t.re_undo('S1'), 'see this, not change it|approve');
reset role;
select t.breaks('take the statement of a bank back', 'manager', t.re_undo('S1'), 'cst.guarantee_statement', '{cst.guarantee_statement}');
set role authenticated;
select t.as_person('manager');
select t.ok('works', 'a statement of a bank taken back counts no more', t.re_gua('RE-1') ->> 'status' = 'DOCUMENTS');
select t.ok('again', 'a statement of a bank taken back twice keeps its first reason', t.do(t.re_undo('S1', 'Other')) is not null and (select s.undone_why = 'Wrong day' from cst.guarantee_statement s where s.id = t.re_id('S1')));
do $$ begin perform t.do(t.re_say('S2', 'RE-1', 300)); perform t.do(t.re_say('S3', 'RE-2', 1000)); end $$;
select t.ok('reconciliation', 'a guarantee that agrees with the bank is partly or fully allocated', t.re_gua('RE-1') ->> 'status' = 'PART_ALLOCATED' and t.re_gua('RE-2') ->> 'status' = 'ALLOCATED', t.re_gua('RE-2')::text);
select t.as_person('other_manager');
select t.ok('reconciliation', 'another organization sees none of it', not coalesce(public.fn_reconciliation() -> 'rows', '[]') @> jsonb_build_array(jsonb_build_object('of', t.re_id('RE-1'))));
reset role;
