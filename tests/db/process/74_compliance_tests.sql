-- COMPLIANCE TESTS (release 42): who may run, review and read, never on the live system, only listed tests, and evidence that nobody changes.
-- The tests themselves have their own kit (tests/db/compliance, npm run compliance); here a stand-in with three tests takes its place.
select t.as_person('manager');
set role authenticated;
select t.refused('compliance tests', 'a Logistics Manager has no such page', 'select public.fn_compliance_home()', 'no right for this step');
select t.as_person('platform');
select t.refused('compliance tests', 'a portal admin without a right sees nothing', 'select public.fn_compliance_home()', 'no right for this step');
select t.refused('no right', 'a portal admin gives a right for compliance tests', format('select public.fn_compliance_right(%L, ''RUN'', true)', t.id('platform')), 'no right for this step');
select t.refused('no right', 'a portal admin without the right asks for a run', 'select public.fn_compliance_ask(''ALL'')', 'no right for this step');
select t.refused('no right', 'a portal admin without the right resets the demo data', 'select public.fn_compliance_reset(''x'')', 'no right for this step');
reset role;

-- a second portal admin, and the rights
select t.as_person('two_factor_super');
insert into t.ids values ('platform_2', md5('platform_2')::uuid);
insert into auth.users (id, email, aud, role) values (t.id('platform_2'), 'platform_2@example.com', 'authenticated', 'authenticated');
insert into public.users (id, tenant_id, role, full_name, email, username, portal_role) values (t.id('platform_2'), t.id('BYK'), 'ADMIN', 'platform_2', 'platform_2@example.com', 'platform_2', 'portal_admin');
create function t.may_sql(who text, what text, on_ boolean default true) returns text language sql stable as $$ select format('select public.fn_compliance_right(%L, %L, %L)', t.id(who), what, on_) $$;
select t.breaks('give a right for compliance tests', 'two_factor_super', t.may_sql('platform', 'RUN'), 'ops.compliance_right', '{ops.compliance_right}');
set role authenticated;
do $$ begin perform t.do(t.may_sql('platform', 'RUN')); perform t.do(t.may_sql('platform', 'RESET')); perform t.do(t.may_sql('platform_2', 'REVIEW')); end $$;
select t.ok('again', 'the same right given twice is there once', (select p -> 'rights' @> '["RUN", "RESET"]' and jsonb_array_length(p -> 'rights') = 2 from jsonb_array_elements(public.fn_compliance_home() -> 'people') p where p ->> 'id' = t.id('platform')::text));
select t.refused('wrong input', 'a right for compliance tests that does not exist', t.may_sql('platform', 'ALL'), 'Choose the right');
select t.refused('compliance tests', 'only portal admins get a right', t.may_sql('manager', 'RUN'), 'Only a portal admin');

-- without the kit, and with the address of the live system, there is no run
select t.ok('compliance tests', 'the page says why nothing can run', public.fn_compliance_home() ->> 'barred' = 'NO_KIT');
select t.refused('compliance tests', 'no run without the tests', 'select public.fn_compliance_ask(''ALL'')', 'not installed');
reset role;
create schema qa;
create function qa.run_test(p text) returns jsonb language sql as 'select null::jsonb';
create function qa.reset() returns jsonb language sql as $$ select '{"left_over": 0}'::jsonb $$;
insert into ops.compliance_rule (id, module, title, formula, rounding, source, valid_from, decides, movements, not_covered, kit, sort) values ('R-TRY-01', 'FNL', 'Rule', 'a = b', 'none', 'Test', 'always', 'Nobody', 'none', '', 'k1', 1);
insert into ops.compliance_test (id, module, rule_id, requirement, scenario, title, purpose, inputs, owner, severity, source, kit, sort) select x, m, 'R-TRY-01', 'R', 'S', x, 'P', 'I', 'O', 'CRITICAL', 'file', 'k1', n from (values ('T1', 'FNL', 1), ('T2', 'FNL', 2), ('T3', 'DRW', 3)) v (x, m, n);
create temp table was_url as select app_url from public.workflow_settings;
update public.workflow_settings set app_url = 'https://mylogistics.bykonsol.app';
set role authenticated;
select t.as_person('two_factor_super');
select t.ok('compliance tests', 'the live system says that it is the live system', public.fn_compliance_home() ->> 'barred' = 'LIVE');
select t.refused('compliance tests', 'no run on the live system, not even for the Portal Super Admin', 'select public.fn_compliance_ask(''ALL'')', 'never run on the live system');
select t.refused('compliance tests', 'and no reset', 'select public.fn_compliance_reset(''x'')', 'no demo data here');
reset role;
update public.workflow_settings set app_url = (select app_url from was_url);

-- asking: only what is on the list
create function t.run_at(p_no integer default null) returns uuid language sql stable security definer as $$ select r.id from ops.compliance_run r where p_no is null or r.run_no = p_no order by r.run_no desc limit 1 $$;
create function t.outcome(p_run uuid, p_test text, p_status text) returns void language sql security definer as $$
  select ops.fn_compliance_keep(p_run, jsonb_build_object('test_id', p_test, 'status', p_status, 'ms', 5, 'blocked_why', case when p_status = 'BLOCKED' then 'no data' end, 'steps', '[{"n": 1, "actor": "manager", "action": "x", "channel": "c", "expected": {"a": 1}, "actual": {"a": 2}, "ok": false}]'::jsonb)) $$;
create function t.ended(p_run uuid, p_good boolean default true) returns void language sql security definer as $$
  update ops.compliance_run set status = 'DONE', finished_at = now(), self_test = jsonb_build_array(jsonb_build_object('ok', p_good)) where id = p_run; update ops.compliance_run set gate = ops.fn_compliance_gate(id) where id = p_run $$;
set role authenticated;
select t.as_person('platform');
select t.refused('wrong input', 'a compliance test that is not on the list', $$select public.fn_compliance_ask('TEST', 'select 1')$$, 'no test to run');
select t.refused('wrong input', 'a kind of run that does not exist', $$select public.fn_compliance_ask('SQL', 'x')$$, 'no test to run');
select t.refused('compliance tests', 'nothing failed yet, so there is nothing to repeat', $$select public.fn_compliance_ask('FAILED')$$, 'no test to run');
reset role;
select t.breaks('ask for compliance tests', 'platform', $$select public.fn_compliance_ask('ALL')$$, 'ops.compliance_run', '{ops.compliance_run}');
set role authenticated;
select t.ok('works', 'a run holds the listed tests and who asked', (select r ->> 'status' = 'QUEUED' and r ->> 'tests' = '3' and (r ->> 'mine')::boolean and r ->> 'asked_name' = 'platform' from (select public.fn_compliance_run(t.run_at()) as r) x));
select t.refused('again', 'a second run while one is open', $$select public.fn_compliance_ask('MODULE', 'DRW')$$, 'not finished yet');
select t.refused('compliance tests', 'no reset while a run is open', $$select public.fn_compliance_reset('x')$$, 'not finished yet');
select t.refused('compliance tests', 'an open run is not reviewed', format('select public.fn_compliance_review(%L, true, ''x'')', t.run_at()), 'no right for this step');

-- results: a failure opens a defect, the gate says why it is closed
do $$ begin perform t.outcome(t.run_at(), 'T1', 'VERIFIED PASS'); perform t.outcome(t.run_at(), 'T2', 'VERIFIED FAIL'); perform t.outcome(t.run_at(), 'T3', 'BLOCKED'); perform t.ended(t.run_at(), false); end $$;
select t.ok('compliance tests', 'what failed comes first, what was not carried out next', (select string_agg(r ->> 'test_id', ' ' order by n) = 'T2 T3 T1' from jsonb_array_elements(public.fn_compliance_run(t.run_at()) -> 'results') with ordinality x (r, n)));
select t.ok('compliance tests', 'the gate is closed and gives every reason', (select g ->> 'open' = 'false' and (select string_agg(w ->> 'code', ' ') from jsonb_array_elements(g -> 'why') w) = 'FAILED BLOCKED REPORT_NOT_PROVEN' from (select public.fn_compliance_run(t.run_at()) -> 'gate' as g) x), public.fn_compliance_run(t.run_at()) ->> 'gate');
select t.ok('compliance tests', 'both open a defect', (select count(*) = 2 and bool_and(d ->> 'status' = 'OPEN') from jsonb_array_elements(public.fn_compliance_home() -> 'defects') d));
reset role;
select t.refused('compliance tests', 'a result is never changed', $$update ops.compliance_result set status = 'VERIFIED PASS'$$, 'never changed');
select t.refused('compliance tests', 'nor deleted', $$delete from ops.compliance_result$$, 'never changed');
select t.refused('compliance tests', 'nor the history', $$delete from ops.compliance_event$$, 'never changed');
select t.refused('compliance tests', 'nor by deleting the run', $$delete from ops.compliance_run$$, 'never changed');

-- the review: another person, once, with what was checked
create function t.review_sql(note text default 'Figures compared') returns text language sql stable as $$ select format('select public.fn_compliance_review(%L, false, %L)', t.run_at(), note) $$;
select t.as_person('two_factor_super');
do $$ begin perform t.do(t.may_sql('platform', 'REVIEW')); end $$;
select t.as_person('platform');
select t.refused('no right', 'the person who asked reviews the run', t.review_sql(), 'Another person has to review');
select t.as_person('platform_2');
select t.refused('wrong input', 'a review without what was checked', t.review_sql(' '), 'Write what you checked');
select t.refused('wrong input', 'a review of a run that does not exist', 'select public.fn_compliance_review(gen_random_uuid(), true, ''x'')', 'Run not found');
select t.refused('compliance tests', 'a reviewer does not ask for runs', $$select public.fn_compliance_ask('ALL')$$, 'no right for this step');
select t.breaks('review a compliance run', 'platform_2', t.review_sql(), 'ops.compliance_run', '{ops.compliance_run}');
set role authenticated;
select t.ok('works', 'the review names the other person and the note', (select r ->> 'review' = 'REJECTED' and r ->> 'reviewed_name' = 'platform_2' and r ->> 'review_note' = 'Figures compared' from (select public.fn_compliance_run(t.run_at()) as r) x));
select t.refused('again', 'a run reviewed twice', t.review_sql(), 'reviewed already');

-- a defect closes after a good retest, with its cause
reset role;
create function t.defect_sql(test text, more jsonb default '{}') returns text language sql stable security definer as $$ select t.rpc('fn_compliance_defect_save', jsonb_build_object('id', (select d.id from ops.compliance_defect d where d.test_id = test), 'cause', 'Wrong rate', 'change', 'Rate corrected', 'responsible', 'Finance') || more) $$;
select t.breaks('change a defect', 'platform_2', t.defect_sql('T2'), 'ops.compliance_defect', '{ops.compliance_defect}');
set role authenticated;
select t.refused('compliance tests', 'a defect does not close before a good retest', t.defect_sql('T2', '{"close": true}'), 'Run the test again first');
select t.refused('wrong input', 'a defect that does not exist', t.defect_sql('T2', '{"id": "00000000-0000-0000-0000-000000000009"}'), 'Defect not found');
select t.as_person('platform');
do $$ begin perform public.fn_compliance_ask('FAILED'); end $$;
select t.ok('compliance tests', 'what failed is asked for again, and only that', public.fn_compliance_run(t.run_at()) -> 'asked_for' = '["T2", "T3"]');
do $$ begin perform t.outcome(t.run_at(), 'T2', 'VERIFIED PASS'); perform t.outcome(t.run_at(), 'T3', 'VERIFIED FAIL'); perform t.ended(t.run_at()); end $$;
select t.ok('compliance tests', 'a part of the list never opens the gate', (select public.fn_compliance_run(t.run_at()) #>> '{gate,open}' = 'false' and public.fn_compliance_run(t.run_at()) ->> 'gate' like '%NOT_RUN%'));
select t.as_person('platform_2');
select t.ok('compliance tests', 'one defect was retested, the other stays open and is not doubled', (select string_agg(concat(d ->> 'test_id', ' ', d ->> 'status'), ', ' order by d ->> 'test_id') = 'T2 RETESTED, T3 OPEN' from jsonb_array_elements(public.fn_compliance_home() -> 'defects') d));
select t.refused('compliance tests', 'nor without its cause', t.defect_sql('T2', '{"close": true, "cause": " "}'), 'Enter the cause');
do $$ begin perform t.do(t.defect_sql('T2', '{"close": true}')); end $$;
select t.ok('works', 'a closed defect says who closed it, and in which run it was good', (select d ->> 'status' = 'CLOSED' and d ->> 'closed_name' = 'platform_2' and (d ->> 'retest_no')::integer > (d ->> 'found_no')::integer from jsonb_array_elements(public.fn_compliance_home() -> 'defects') d where d ->> 'test_id' = 'T2'));
select t.refused('again', 'a defect closed twice', t.defect_sql('T2', '{"close": true}'), 'stays as it is');
select t.as_person('platform');
select t.ok('compliance tests', 'the last result of a test is the newest one', (select x #>> '{last,status}' = 'VERIFIED PASS' from jsonb_array_elements(public.fn_compliance_home() -> 'tests') x where x ->> 'id' = 'T2'));

-- a retested defect opens again when the test fails again
do $$ begin perform public.fn_compliance_ask('TEST', 'T3'); perform t.outcome(t.run_at(), 'T3', 'VERIFIED PASS'); perform t.ended(t.run_at()); perform public.fn_compliance_ask('MODULE', 'DRW'); perform t.outcome(t.run_at(), 'T3', 'BLOCKED'); perform t.ended(t.run_at()); end $$;
select t.ok('compliance tests', 'a test that fails again opens its defect again', (select d ->> 'status' = 'OPEN' and d ->> 'retest_no' is null from jsonb_array_elements(public.fn_compliance_home() -> 'defects') d where d ->> 'test_id' = 'T3'));

-- stop, and a whole good run opens the gate
do $$ begin perform public.fn_compliance_ask('SCENARIO', 'S'); end $$;
select t.as_person('platform_2');
select t.refused('no right', 'a reviewer stops a run', format('select public.fn_compliance_stop(%L)', t.run_at()), 'no right for this step');
reset role;
select t.breaks('stop a compliance run', 'platform', format('select public.fn_compliance_stop(%L)', t.run_at()), 'ops.compliance_run', '{ops.compliance_run}');
set role authenticated;
select t.ok('works', 'a stopped run says so', public.fn_compliance_run(t.run_at()) ->> 'status' = 'STOPPED');
select t.refused('again', 'a run stopped twice', format('select public.fn_compliance_stop(%L)', t.run_at()), 'ended already');
select t.refused('wrong input', 'stop a run that does not exist', 'select public.fn_compliance_stop(gen_random_uuid())', 'ended already');
do $$ declare x text; begin perform public.fn_compliance_ask('ALL'); foreach x in array '{T1,T2,T3}'::text[] loop perform t.outcome(t.run_at(), x, 'VERIFIED PASS'); end loop; perform t.ended(t.run_at()); end $$;
select t.ok('compliance tests', 'only a whole good run opens the gate', public.fn_compliance_run(t.run_at()) -> 'gate' = '{"open": true, "why": []}', public.fn_compliance_run(t.run_at()) ->> 'gate');

-- reset, and files
reset role;
select t.breaks('reset the demo data of compliance tests', 'platform', $$select public.fn_compliance_reset('A clean start')$$, 'ops.compliance_event', '{ops.compliance_event}');
set role authenticated;
select t.ok('works', 'a reset keeps every result', (select v ->> 'evidence_kept' = 'true' and (v ->> 'results')::integer = 10 from (select public.fn_compliance_reset('Again') as v) x));
select t.ok('again', 'the demo data reset twice leaves nothing over twice', (select count(*) = 2 and bool_and(e ->> 'note' like '%"left_over": 0%') from jsonb_array_elements(public.fn_compliance_home() -> 'events') e where e ->> 'what' = 'DEMO_RESET'));
select t.refused('wrong input', 'a reset without a reason', $$select public.fn_compliance_reset(' ')$$, 'Enter the reason');
select t.refused('wrong input', 'a file format that does not exist', format('select public.fn_compliance_exported(%L, ''EXE'')', t.run_at()), 'Choose a file format');
select t.refused('wrong input', 'a file of a run that does not exist', $$select public.fn_compliance_exported(gen_random_uuid(), 'CSV')$$, 'Run not found');
do $$ begin perform public.fn_compliance_exported(t.run_at(), 'XLSX'); end $$;
select t.ok('compliance tests', 'the history says who took a file', (select e ->> 'person' = 'platform' and e ->> 'note' = 'XLSX' from jsonb_array_elements(public.fn_compliance_home() -> 'events') e limit 1));
select t.as_person('manager');
select t.refused('no right', 'a Logistics Manager changes a defect', t.defect_sql('T3'), 'no right for this step');
reset role;

-- evidence that comes to another database is the same there, once, and belongs to nobody of it
create temp table pack as select ops.fn_compliance_pack(t.run_at()) as p;
do $$ declare v jsonb := (select jsonb_set(p, '{run,id}', to_jsonb(gen_random_uuid())) from pack); v_id uuid; begin
  v_id := ops.fn_compliance_bring(v); perform ops.fn_compliance_bring(v);
  perform t.ok('compliance tests', 'evidence brought over is there once, with every result and the same gate', (select count(*) = 3 from ops.compliance_result where run_id = v_id) and (select r.gate ->> 'open' = 'true' and r.asked_by is null and r.asked_name = 'platform' from ops.compliance_run r where r.id = v_id));
end $$;
do $$ begin perform t.as_person('two_factor_super'); perform t.do(t.may_sql('platform_2', 'REVIEW', false)); end $$;
select t.as_person('platform_2');
set role authenticated;
select t.refused('compliance tests', 'a right that was taken away opens nothing', 'select public.fn_compliance_home()', 'no right for this step');
reset role;
