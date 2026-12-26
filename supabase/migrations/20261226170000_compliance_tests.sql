-- Compliance Tests (programme V7.2, section 40A). The evidence of every run, who may do what, and what the page reads and asks.
-- The tests themselves and their made-up data are no part of this migration: they are the schema qa (tests/db/compliance), which exists on throw-away and test databases only.
-- So on the live database a run cannot be asked for, there is nothing that could run it, and only evidence that was brought over is shown.

-- 1. Evidence: kept apart from business data and from the made-up data, never overwritten by the next run --------------------------------------------------------
create table ops.compliance_rule (
  id text primary key check (id ~ '^R-[A-Z]+-[0-9]{2}$'),
  module text not null, title text not null, formula text not null, rounding text not null, source text not null, valid_from text not null,
  decides text not null, movements text not null, depends_on text[] not null default '{}', not_covered text not null, kit text not null, sort integer not null
);
comment on table ops.compliance_rule is '[Rules under test|Platform|id|id,module,title] The rules that Compliance Tests check: formula, rounding, source, who decides, and what no test covers yet.';

create table ops.compliance_test (
  id text primary key, module text not null, rule_id text not null references ops.compliance_rule (id), requirement text not null, scenario text not null, title text not null, purpose text not null,
  inputs text not null, owner text not null, severity text not null check (severity in ('CRITICAL', 'HIGH', 'MEDIUM')), earlier text, source text not null, kit text not null, sort integer not null
);
comment on table ops.compliance_test is '[Compliance tests|Platform|id|id,module,title,severity] The list of tests that may be asked for. Nothing else can be run.';
comment on column ops.compliance_test.earlier is 'What an earlier version did, as reported at that time. Never a result of today.';
create index ix_compliance_test_rule on ops.compliance_test (rule_id);

create table ops.compliance_run (
  id uuid primary key default gen_random_uuid(),
  run_no integer generated always as identity unique,
  place text not null check (place in ('TEST SITE', 'THROW-AWAY')),
  kind text not null check (kind in ('ALL', 'MODULE', 'SCENARIO', 'TEST', 'FAILED')),
  what text,
  status text not null default 'QUEUED' check (status in ('QUEUED', 'RUNNING', 'DONE', 'STOPPED')),
  tests text[] not null check (cardinality(tests) > 0),
  asked_by uuid references public.users (id) on delete set null, asked_name text not null, asked_at timestamptz not null default now(),
  started_at timestamptz, finished_at timestamptz, taken_up integer not null default 0,
  versions jsonb not null default '{}', self_test jsonb, gate jsonb,
  review text check (review in ('ACCEPTED', 'REJECTED')), reviewed_by uuid references public.users (id) on delete set null, reviewed_name text, reviewed_at timestamptz, review_note text check (length(review_note) <= 2000),
  check ((review is null) = (reviewed_at is null)), check (reviewed_by <> asked_by)
);
comment on table ops.compliance_run is '[Runs of the compliance tests|Platform|run_no|run_no,kind,what,status,asked_at,review] Each run with the versions it was made with, the check of the report itself, the release gate and the review by another person.';
comment on column ops.compliance_run.taken_up is 'How often an interrupted run was taken up again.';
create index ix_compliance_run_asked on ops.compliance_run (asked_by);
create index ix_compliance_run_reviewed on ops.compliance_run (reviewed_by);
create unique index ux_compliance_run_open on ops.compliance_run ((true)) where status in ('QUEUED', 'RUNNING');

create table ops.compliance_result (
  id bigint generated always as identity primary key,
  run_id uuid not null references ops.compliance_run (id) on delete cascade,
  test_id text not null, test jsonb not null,
  status text not null check (status in ('VERIFIED PASS', 'VERIFIED FAIL', 'BLOCKED')),
  blocked_why text, steps jsonb not null, ms integer not null, at timestamptz not null default clock_timestamp(),
  unique (run_id, test_id), check ((status = 'BLOCKED') = (blocked_why is not null))
);
comment on table ops.compliance_result is '[Results of the compliance tests|Platform|test_id|test_id,status,at] What one test found in one run: every step with what was expected and what was read back. test is the test as it was at that moment.';
create index ix_compliance_result_test on ops.compliance_result (test_id, at desc);

create table ops.compliance_defect (
  id uuid primary key default gen_random_uuid(),
  defect_no integer generated always as identity unique,
  test_id text not null, severity text not null, found_run uuid not null references ops.compliance_run (id) on delete cascade, found_at timestamptz not null default clock_timestamp(),
  status text not null default 'OPEN' check (status in ('OPEN', 'RETESTED', 'CLOSED')),
  cause text check (length(cause) <= 2000), change text check (length(change) <= 2000), responsible text check (length(responsible) <= 200),
  retest_run uuid references ops.compliance_run (id) on delete set null, closed_by uuid references public.users (id) on delete set null, closed_name text, closed_at timestamptz,
  check (status <> 'CLOSED' or cause is not null and change is not null and responsible is not null and closed_at is not null)
);
comment on table ops.compliance_defect is '[Defects found by compliance tests|Platform|defect_no|defect_no,test_id,severity,status,responsible] A test that failed opens one. It closes after a good retest, with its cause and its change, by a reviewer.';
create unique index ux_compliance_defect_open on ops.compliance_defect (test_id) where status <> 'CLOSED';
create index ix_compliance_defect_found on ops.compliance_defect (found_run);
create index ix_compliance_defect_retest on ops.compliance_defect (retest_run);
create index ix_compliance_defect_closed on ops.compliance_defect (closed_by);

create table ops.compliance_event (
  id bigint generated always as identity primary key, at timestamptz not null default clock_timestamp(),
  person uuid references public.users (id) on delete set null, person_name text not null,
  what text not null check (what in ('RUN_ASKED', 'RUN_STOPPED', 'REVIEWED', 'DEMO_RESET', 'EXPORTED', 'DEFECT_CHANGED', 'RIGHT_GIVEN', 'RIGHT_TAKEN', 'TESTS_CHANGED', 'EVIDENCE_BROUGHT')),
  run_id uuid references ops.compliance_run (id) on delete set null, note text
);
comment on table ops.compliance_event is '[History of Compliance Tests|Platform|what|at,person_name,what,note] Who asked, stopped, reviewed, reset, exported or changed something. Only added to.';
create index ix_compliance_event_run on ops.compliance_event (run_id);
create index ix_compliance_event_person on ops.compliance_event (person);

create table ops.compliance_right (
  person uuid not null references public.users (id) on delete cascade,
  what text not null check (what in ('RUN', 'RESET', 'REVIEW', 'REPORT')),
  given_by uuid references public.users (id) on delete set null, given_at timestamptz not null default now(),
  primary key (person, what)
);
comment on table ops.compliance_right is '[Rights for Compliance Tests|Platform|person|person,what] Which portal admin may run, reset, review or read. The Portal Super Admin may do all of it and gives the rights.';
create index ix_compliance_right_given on ops.compliance_right (given_by);

do $$ declare t text; begin
  foreach t in array '{compliance_rule,compliance_test,compliance_run,compliance_result,compliance_defect,compliance_event,compliance_right}'::text[] loop
    execute format('alter table ops.%I enable row level security', t); execute format('revoke all on ops.%I from public, anon, authenticated', t); end loop;
  foreach t in array '{compliance_run,compliance_defect,compliance_event,compliance_right}'::text[] loop
    execute format('create trigger zz_audit after insert or update or delete on ops.%I for each row execute function audit.fn_log()', t); end loop;
end $$;

-- the history and the results are only added to
create function ops.fn_compliance_fixed() returns trigger language plpgsql set search_path = '' as $$ begin raise exception 'Evidence is never changed' using errcode = '42501'; end $$;
create trigger fixed before update on ops.compliance_result for each row execute function ops.fn_compliance_fixed();
create trigger fixed_too before delete on ops.compliance_result for each statement execute function ops.fn_compliance_fixed();
create trigger fixed before delete on ops.compliance_event for each statement execute function ops.fn_compliance_fixed();

-- 2. Who may, and where ----------------------------------------------------------------------------------------------------------------------------------------
create function ops.fn_compliance_may(p_what text) returns boolean language sql stable set search_path = '' as $$
  select coalesce(public.is_super_admin(), false) or coalesce(public.is_platform_admin(), false) and exists (select 1 from ops.compliance_right r where r.person = public.fn_me() and (r.what = p_what or p_what = 'REPORT')) $$;
create function ops.fn_compliance_need(p_what text) returns void language plpgsql stable set search_path = '' as $$ begin
  if not ops.fn_compliance_may(p_what) then raise exception 'You have no right for this step of Compliance Tests' using errcode = '42501'; end if; end $$;
-- why no run is possible here, or nothing. The address of the live system decides, and so does the missing test kit
create function ops.fn_compliance_barred() returns text language sql stable set search_path = '' as $$
  select case when exists (select 1 from public.workflow_settings s where to_jsonb(s) ->> 'app_url' ~* '^https?://([a-z]+\.)?bykonsol\.(app|vercel\.app)') then 'LIVE' when to_regprocedure('qa.run_test(text)') is null then 'NO_KIT' end $$;
create function ops.fn_compliance_note(p_what text, p_run uuid, p_note text) returns void language sql set search_path = '' as $$
  insert into ops.compliance_event (person, person_name, what, run_id, note) values (public.fn_me(), coalesce(cst.fn_name_of(public.fn_me()), 'Command'), p_what, p_run, left(p_note, 2000)) $$;

/** Whether a version may go out after this run, and every reason why not. */
create function ops.fn_compliance_gate(p_run uuid) returns jsonb language sql stable set search_path = '' as $$
  with r as (select * from ops.compliance_run where id = p_run), x as (select s.status, count(*) as n from ops.compliance_result s where s.run_id = p_run group by 1),
    why as (
      select 1 as n, 'NOT_FINISHED' as code, null::bigint as count from r where status <> 'DONE'
      union all select 2, 'FAILED', x.n from x where x.status = 'VERIFIED FAIL'
      union all select 3, 'BLOCKED', x.n from x where x.status = 'BLOCKED'
      union all select 4, 'NOT_RUN', c.n from (select count(*) as n from ops.compliance_test t where not exists (select 1 from ops.compliance_result s where s.run_id = p_run and s.test_id = t.id)) c where c.n > 0
      union all select 5, 'REPORT_NOT_PROVEN', null from r where self_test is null or exists (select 1 from jsonb_array_elements(self_test) k where not (k ->> 'ok')::boolean))
  select jsonb_build_object('open', not exists (select 1 from why), 'why', coalesce((select jsonb_agg(jsonb_build_object('code', w.code, 'count', w.count) order by w.n) from why w), '[]')) $$;

/** Writes one result down; a failure opens a defect, a good result after it marks the retest. */
create function ops.fn_compliance_keep(p_run uuid, p_result jsonb) returns void language plpgsql set search_path = '' as $$
declare v_test text := p_result ->> 'test_id'; t ops.compliance_test; begin
  select * into strict t from ops.compliance_test where id = v_test;
  insert into ops.compliance_result (run_id, test_id, test, status, blocked_why, steps, ms) values (p_run, v_test, to_jsonb(t) - 'sort', p_result ->> 'status', p_result ->> 'blocked_why', p_result -> 'steps', (p_result ->> 'ms')::numeric::integer);
  if p_result ->> 'status' = 'VERIFIED PASS' then update ops.compliance_defect set status = 'RETESTED', retest_run = p_run where test_id = v_test and status = 'OPEN';
  else
    update ops.compliance_defect set status = 'OPEN', retest_run = null where test_id = v_test and status = 'RETESTED';
    insert into ops.compliance_defect (test_id, severity, found_run) values (v_test, t.severity, p_run) on conflict do nothing;
  end if;
end $$;

-- 3. What the page reads ---------------------------------------------------------------------------------------------------------------------------------------
create function ops.fn_compliance_run_row(r ops.compliance_run) returns jsonb language sql stable set search_path = '' as $$
  select to_jsonb(r) - '{tests,self_test,asked_by,reviewed_by}'::text[] || jsonb_build_object('mine', coalesce(r.asked_by = public.fn_me(), false), 'tests', cardinality(r.tests), 'passed', count(*) filter (where s.status = 'VERIFIED PASS'), 'failed', count(*) filter (where s.status = 'VERIFIED FAIL'),
    'blocked', count(*) filter (where s.status = 'BLOCKED'), 'modules', coalesce(jsonb_agg(distinct s.test ->> 'module') filter (where s.id is not null), '[]')) from ops.compliance_result s where s.run_id = r.id $$;

create function public.fn_compliance_home() returns jsonb language plpgsql stable security definer set search_path = '' as $$ begin
  perform ops.fn_compliance_need('REPORT');
  return jsonb_build_object('barred', ops.fn_compliance_barred(),
    'may', jsonb_build_object('run', ops.fn_compliance_may('RUN'), 'reset', ops.fn_compliance_may('RESET'), 'review', ops.fn_compliance_may('REVIEW'), 'give', public.is_super_admin()),
    'tests', (select coalesce(jsonb_agg(to_jsonb(t) || jsonb_build_object('last', (select jsonb_build_object('status', s.status, 'at', s.at, 'run_no', r.run_no, 'run_id', r.id) from ops.compliance_result s join ops.compliance_run r on r.id = s.run_id where s.test_id = t.id order by s.at desc limit 1)) order by t.sort), '[]') from ops.compliance_test t),
    'rules', (select coalesce(jsonb_agg(to_jsonb(u) || jsonb_build_object('tests', (select coalesce(jsonb_agg(t.id order by t.sort), '[]') from ops.compliance_test t where t.rule_id = u.id)) order by u.sort), '[]') from ops.compliance_rule u),
    'runs', (select coalesce(jsonb_agg(ops.fn_compliance_run_row(r) order by r.run_no desc), '[]') from (select * from ops.compliance_run order by run_no desc limit 100) r),
    'defects', (select coalesce(jsonb_agg(to_jsonb(d) - '{closed_by}'::text[] || jsonb_build_object('found_no', f.run_no, 'retest_no', g.run_no, 'title', (select t.title from ops.compliance_test t where t.id = d.test_id)) order by d.status = 'CLOSED', d.defect_no desc), '[]')
      from ops.compliance_defect d join ops.compliance_run f on f.id = d.found_run left join ops.compliance_run g on g.id = d.retest_run),
    'events', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'at', e.at, 'person', e.person_name, 'what', e.what, 'note', e.note, 'run_no', (select r.run_no from ops.compliance_run r where r.id = e.run_id)) order by e.id desc), '[]') from (select * from ops.compliance_event order by id desc limit 200) e),
    'people', case when public.is_super_admin() then (select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'name', u.full_name, 'rights', (select coalesce(jsonb_agg(g.what), '[]') from ops.compliance_right g where g.person = u.id)) order by u.full_name), '[]')
      from public.users u where u.portal_role = 'portal_admin' and u.is_active and u.removed_at is null) else '[]' end);
end $$;
comment on function public.fn_compliance_home() is 'Compliance Tests: the list of tests with their last result, rules, runs, defects, history and what this person may do';

create function public.fn_compliance_run(p_id uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$ declare r ops.compliance_run; begin
  perform ops.fn_compliance_need('REPORT');
  select * into r from ops.compliance_run where id = p_id;
  if r.id is null then raise exception 'Run not found'; end if;
  return ops.fn_compliance_run_row(r) || jsonb_build_object('self_test', r.self_test, 'asked_for', r.tests,
    'results', (select coalesce(jsonb_agg(to_jsonb(s) - '{id,run_id}'::text[] order by array_position('{VERIFIED FAIL,BLOCKED,VERIFIED PASS}'::text[], s.status), s.id), '[]') from ops.compliance_result s where s.run_id = r.id));
end $$;
comment on function public.fn_compliance_run(uuid) is 'Compliance Tests: one run with every test and step, failed ones first';

-- 4. What the page asks ---------------------------------------------------------------------------------------------------------------------------------------
create function ops.fn_compliance_ask(p_kind text, p_what text, p_place text) returns uuid language plpgsql set search_path = '' as $$
declare v_tests text[]; v_id uuid; begin
  if ops.fn_compliance_barred() = 'LIVE' then raise exception 'Compliance Tests never run on the live system' using errcode = '42501'; end if;
  if ops.fn_compliance_barred() is not null then raise exception 'The tests are not installed on this database' using errcode = '42501'; end if;
  -- only names of the list are looked up; nothing that somebody sends is ever run
  select array_agg(t.id order by t.sort) into v_tests from ops.compliance_test t where case p_kind when 'ALL' then p_what is null when 'MODULE' then t.module = p_what when 'SCENARIO' then t.scenario = p_what when 'TEST' then t.id = p_what
    when 'FAILED' then p_what is null and (select s.status from ops.compliance_result s where s.test_id = t.id order by s.at desc limit 1) <> 'VERIFIED PASS' else false end;
  if v_tests is null then raise exception 'There is no test to run for this choice'; end if;
  if exists (select 1 from ops.compliance_run r where r.status in ('QUEUED', 'RUNNING')) then raise exception 'Another run is not finished yet'; end if;
  insert into ops.compliance_run (place, kind, what, tests, asked_by, asked_name) values (p_place, p_kind, p_what, v_tests, public.fn_me(), coalesce(cst.fn_name_of(public.fn_me()), 'Command')) returning id into v_id;
  perform ops.fn_compliance_note('RUN_ASKED', v_id, concat_ws(' ', p_kind, p_what));
  return v_id;
end $$;
create function public.fn_compliance_ask(p_kind text, p_what text default null) returns uuid language plpgsql security definer set search_path = '' as $$ begin
  perform ops.fn_compliance_need('RUN');
  return ops.fn_compliance_ask(p_kind, nullif(trim(p_what), ''), 'TEST SITE');
end $$;
comment on function public.fn_compliance_ask(text, text) is 'Compliance Tests: asks for a run of listed tests. Never on the live system';

create function public.fn_compliance_stop(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$ begin
  perform ops.fn_compliance_need('RUN');
  update ops.compliance_run set status = 'STOPPED', finished_at = now() where id = p_id and status in ('QUEUED', 'RUNNING');
  if not found then raise exception 'This run has ended already'; end if;
  perform ops.fn_compliance_note('RUN_STOPPED', p_id, null);
end $$;
comment on function public.fn_compliance_stop(uuid) is 'Compliance Tests: stops a run after the test it is at. Its results stay';

create function public.fn_compliance_review(p_id uuid, p_accept boolean, p_note text) returns void language plpgsql security definer set search_path = '' as $$ declare r ops.compliance_run; begin
  perform ops.fn_compliance_need('REVIEW');
  select * into r from ops.compliance_run where id = p_id for update;
  if r.id is null then raise exception 'Run not found'; end if;
  if r.status <> 'DONE' then raise exception 'Only a finished run is reviewed'; end if;
  if r.review is not null then raise exception 'This run was reviewed already'; end if;
  if r.asked_by = public.fn_me() then raise exception 'Another person has to review this run'; end if;
  if nullif(trim(p_note), '') is null then raise exception 'Write what you checked'; end if;
  update ops.compliance_run set review = case when p_accept then 'ACCEPTED' else 'REJECTED' end, reviewed_by = public.fn_me(), reviewed_name = coalesce(cst.fn_name_of(public.fn_me()), '?'), reviewed_at = now(), review_note = left(trim(p_note), 2000) where id = p_id;
  perform ops.fn_compliance_note('REVIEWED', p_id, case when p_accept then 'ACCEPTED' else 'REJECTED' end);
end $$;
comment on function public.fn_compliance_review(uuid, boolean, text) is 'Compliance Tests: another person accepts or rejects a finished run';

create function public.fn_compliance_reset(p_reason text) returns jsonb language plpgsql security definer set search_path = '' as $$ declare v jsonb; v_was bigint; begin
  perform ops.fn_compliance_need('RESET');
  if ops.fn_compliance_barred() is not null then raise exception 'There is no demo data here that could be reset' using errcode = '42501'; end if;
  if nullif(trim(p_reason), '') is null then raise exception 'Enter the reason'; end if;
  if exists (select 1 from ops.compliance_run r where r.status in ('QUEUED', 'RUNNING')) then raise exception 'Another run is not finished yet'; end if;
  select count(*) into v_was from ops.compliance_result;
  execute 'select qa.reset()' into v;
  v := v || jsonb_build_object('evidence_kept', (select count(*) from ops.compliance_result) = v_was, 'results', v_was);
  perform ops.fn_compliance_note('DEMO_RESET', null, trim(p_reason) || ' ' || v::text);
  return v;
end $$;
comment on function public.fn_compliance_reset(text) is 'Compliance Tests: takes away what is left of the made-up data. The evidence stays';

create function public.fn_compliance_exported(p_id uuid, p_format text) returns void language plpgsql security definer set search_path = '' as $$ begin
  perform ops.fn_compliance_need('REPORT');
  if p_format is null or p_format not in ('XLSX', 'CSV', 'JSON', 'PRINT') then raise exception 'Choose a file format'; end if;
  if not exists (select 1 from ops.compliance_run r where r.id = p_id) then raise exception 'Run not found'; end if;
  perform ops.fn_compliance_note('EXPORTED', p_id, p_format);
end $$;
comment on function public.fn_compliance_exported(uuid, text) is 'Compliance Tests: writes down that somebody exported the evidence of a run';

create function public.fn_compliance_defect_save(p jsonb) returns void language plpgsql security definer set search_path = '' as $$ declare d ops.compliance_defect; v_close boolean := coalesce((p ->> 'close')::boolean, false); begin
  perform ops.fn_compliance_need('REVIEW');
  select * into d from ops.compliance_defect where id = nullif(p ->> 'id', '')::uuid for update;
  if d.id is null then raise exception 'Defect not found'; end if;
  if d.status = 'CLOSED' then raise exception 'A closed defect stays as it is'; end if;
  d.cause := left(nullif(trim(p ->> 'cause'), ''), 2000); d.change := left(nullif(trim(p ->> 'change'), ''), 2000); d.responsible := left(nullif(trim(p ->> 'responsible'), ''), 200);
  if v_close and d.status <> 'RETESTED' then raise exception 'Run the test again first. A defect closes after a good result.'; end if;
  if v_close and (d.cause is null or d.change is null or d.responsible is null) then raise exception 'Enter the cause, the change and who is responsible'; end if;
  update ops.compliance_defect set cause = d.cause, change = d.change, responsible = d.responsible, status = case when v_close then 'CLOSED' else status end, closed_by = case when v_close then public.fn_me() end,
    closed_name = case when v_close then cst.fn_name_of(public.fn_me()) end, closed_at = case when v_close then now() end where id = d.id;
  perform ops.fn_compliance_note('DEFECT_CHANGED', d.found_run, 'D' || d.defect_no || case when v_close then ' CLOSED' else '' end);
end $$;
comment on function public.fn_compliance_defect_save(jsonb) is 'Compliance Tests: cause, change and responsible person of a defect, and its end after a good retest';

create function public.fn_compliance_right(p_person uuid, p_what text, p_on boolean) returns void language plpgsql security definer set search_path = '' as $$ begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'You have no right for this step of Compliance Tests' using errcode = '42501'; end if;
  if p_what is null or p_what not in ('RUN', 'RESET', 'REVIEW', 'REPORT') then raise exception 'Choose the right'; end if;
  if not exists (select 1 from public.users u where u.id = p_person and u.portal_role = 'portal_admin' and u.is_active and u.removed_at is null) then raise exception 'Only a portal admin can get this right'; end if;
  if p_on then insert into ops.compliance_right (person, what, given_by) values (p_person, p_what, public.fn_me()) on conflict do nothing;
  else delete from ops.compliance_right where person = p_person and what = p_what; end if;
  if found then perform ops.fn_compliance_note(case when p_on then 'RIGHT_GIVEN' else 'RIGHT_TAKEN' end, null, cst.fn_name_of(p_person) || ': ' || p_what); end if;
end $$;
comment on function public.fn_compliance_right(uuid, text, boolean) is 'Compliance Tests: the Portal Super Admin gives a portal admin a right or takes it away';

-- 5. Evidence of a finished run comes to another database as it is (for the live system, which only shows it). For the command, not for the app ------------------
create function ops.fn_compliance_pack(p_run uuid) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('run', to_jsonb(r) - '{run_no,asked_by,reviewed_by}'::text[], 'rules', (select jsonb_agg(to_jsonb(u)) from ops.compliance_rule u), 'tests', (select jsonb_agg(to_jsonb(t)) from ops.compliance_test t),
    'results', (select jsonb_agg(to_jsonb(s) - '{id,run_id}'::text[] order by s.id) from ops.compliance_result s where s.run_id = r.id)) from ops.compliance_run r where r.id = p_run and r.status = 'DONE' $$;
create function ops.fn_compliance_bring(p jsonb) returns uuid language plpgsql set search_path = '' as $$ declare v_id uuid := (p #>> '{run,id}')::uuid; r ops.compliance_run; begin
  if exists (select 1 from ops.compliance_run x where x.id = v_id) then return v_id; end if;
  delete from ops.compliance_test where true; delete from ops.compliance_rule where true;
  insert into ops.compliance_rule select * from jsonb_populate_recordset(null::ops.compliance_rule, p -> 'rules'); insert into ops.compliance_test select * from jsonb_populate_recordset(null::ops.compliance_test, p -> 'tests');
  r := jsonb_populate_record(null::ops.compliance_run, p -> 'run');
  insert into ops.compliance_run (id, place, kind, what, status, tests, asked_name, asked_at, started_at, finished_at, taken_up, versions, self_test, gate, review, reviewed_name, reviewed_at, review_note)
    values (r.id, r.place, r.kind, r.what, r.status, r.tests, r.asked_name, r.asked_at, r.started_at, r.finished_at, r.taken_up, r.versions, r.self_test, r.gate, r.review, r.reviewed_name, r.reviewed_at, r.review_note);
  insert into ops.compliance_result (run_id, test_id, test, status, blocked_why, steps, ms, at) select v_id, s.test_id, s.test, s.status, s.blocked_why, s.steps, s.ms, s.at from jsonb_populate_recordset(null::ops.compliance_result, p -> 'results') with ordinality s order by s.ordinality;
  perform ops.fn_compliance_note('EVIDENCE_BROUGHT', v_id, r.place);
  return v_id;
end $$;

do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('ops', 'public') and p.proname like 'fn\_compliance\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    if f::text !~ '^ops\.' then execute format('grant execute on function %s to authenticated', f); end if; end loop; end $$;

select public.fn_app_change_note('admin', 'New page Compliance Tests (Administration): on the test site the Portal Super Admin and portal admins with a right run listed tests with made-up data, see every step with expected and actual figures, compare runs, export the evidence and review a run of somebody else. On the live system the page only shows evidence.');
