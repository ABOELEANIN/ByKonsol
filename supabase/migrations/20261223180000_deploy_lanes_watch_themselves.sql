-- The queue of the deploy lanes watches itself (owner, 23 Dec 2026):
--   a lane is free again 10 minutes after its holder last kept it, also when more time was asked for,
--   the DB lane is only for a change with a recorded passing run on ByKONSOL-test,
--   one good backup serves every change and deploy of the next 3 hours,
--   and every night a report says how long each turn waited, why, and how long it took. How to use it: docs/deploy-lanes.md.
set local lock_timeout = '3s';

alter table ops.deploy_lock add column waited_for text[] not null default '{}', add column presses integer check (presses >= 0);
comment on column ops.deploy_lock.waited_for is 'Every reason for which it had to wait, each one once, in the order it met them';
comment on column ops.deploy_lock.presses is 'How often a person had to confirm something during the turn. Empty: not reported';

create table ops.deploy_test_run (
  id bigint generated always as identity primary key,
  thread text not null check (thread <> ''),
  change text not null check (length(btrim(change)) >= 6),
  passed boolean not null,
  proof text not null check (btrim(proof) <> ''),
  recorded_at timestamptz not null default now()
);
comment on table ops.deploy_test_run is 'Runs of a change on ByKONSOL-test, recorded by its thread. The DB lane needs one that passed. Written by ops.fn_test_record';
comment on column ops.deploy_test_run.change is 'Name of the change, usually the migration name. The text given to ops.fn_lane_take has to contain it';
comment on column ops.deploy_test_run.proof is 'What was run and checked there';
create index ix_deploy_test_run_thread on ops.deploy_test_run (thread, id);
alter table ops.deploy_test_run enable row level security;
revoke all on ops.deploy_test_run from public, anon, authenticated, service_role;

create function ops.fn_test_record(p_thread text, p_change text, p_proof text, p_passed boolean default true) returns timestamptz
language sql set search_path = pg_catalog, pg_temp as $$
  insert into ops.deploy_test_run (thread, change, proof, passed, recorded_at)
  values (p_thread, btrim(p_change), p_proof, p_passed, clock_timestamp()) returning recorded_at + interval '24 hours'
$$;
comment on function ops.fn_test_record(text, text, text, boolean) is 'Records a run of a change on ByKONSOL-test. A passing one opens the DB lane for that change for 24 hours';

create function ops.fn_test_passed(p_thread text, p_what text) returns boolean language sql stable set search_path = pg_catalog, pg_temp as $$
  -- only the last run of each change counts
  select coalesce(bool_or(r.passed), false) from (
    select distinct on (lower(change)) passed from ops.deploy_test_run
    where thread = p_thread and recorded_at > clock_timestamp() - interval '24 hours' and strpos(lower(p_what), lower(change)) > 0
    order by lower(change), id desc) r
$$;
comment on function ops.fn_test_passed(text, text) is 'Did the change that this text names pass on ByKONSOL-test in the last 24 hours?';

create or replace function ops.fn_backup_fresh() returns boolean language sql stable set search_path = pg_catalog, pg_temp as $$
  select exists (select 1 from ops.deploy_backup where ok and finished_at > clock_timestamp() - interval '3 hours')
$$;
comment on function ops.fn_backup_fresh() is 'Is there a good backup of the last 3 hours? It serves all changes made after it: each change has its own undo SQL';
comment on table ops.deploy_backup is 'Backups made before a change or a deploy. One good backup serves everybody for 3 hours. Used by ops.fn_backup_*';

create or replace function ops.fn_lane_take(p_lane text, p_thread text, p_title text, p_what text, p_minutes integer default 10, p_backup boolean default null)
returns jsonb language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  v_now timestamptz := ops.fn_lane_tidy();
  v_until timestamptz := v_now + make_interval(mins => least(greatest(coalesce(p_minutes, 10), 1), 10));
  me ops.deploy_lock; holder ops.deploy_lock; first ops.deploy_lock; db ops.deploy_lock; backup ops.deploy_backup;
  v_free timestamptz; v_place bigint; v_answer jsonb;
begin
  select * into me from ops.deploy_lock where lane = p_lane and thread = p_thread and ended_at is null;
  if me.taken_at is not null then return jsonb_build_object('status', 'yours', 'until', me.expires_at); end if;

  if p_lane = 'DB' and not ops.fn_test_passed(p_thread, p_what) then
    -- unready work holds no place; the row stays for the report
    if me.id is null then
      insert into ops.deploy_lock (lane, thread, title, what, asked_at, ended_at, result)
      values (p_lane, p_thread, p_title, p_what, v_now, v_now, 'refused: no passing test run');
    else
      update ops.deploy_lock set ended_at = v_now, what = p_what, result = 'refused: no passing test run' where id = me.id;
    end if;
    return jsonb_build_object('status', 'test', 'why', 'no passing run on ByKONSOL-test of the last 24 hours is recorded for this change',
      'do', 'record it with ops.fn_test_record(thread, change, proof), name the same change in this request, and ask again', 'tell', ops.fn_lane_next());
  end if;

  if me.id is null then
    insert into ops.deploy_lock (lane, thread, title, what) values (p_lane, p_thread, p_title, p_what) returning * into me;
  else
    update ops.deploy_lock set seen_at = v_now, title = p_title, what = p_what where id = me.id;
  end if;
  select count(*) into v_place from ops.deploy_lock where lane = p_lane and ended_at is null and taken_at is null and id <= me.id;

  select * into holder from ops.deploy_lock where lane = p_lane and taken_at is not null and ended_at is null;
  select * into first from ops.deploy_lock where lane = p_lane and ended_at is null and taken_at is null order by id limit 1;
  select greatest(first.asked_at, (select max(ended_at) from ops.deploy_lock where lane = p_lane and taken_at is not null),
    (select max(coalesce(finished_at, v_now)) from ops.deploy_backup)) into v_free;
  select * into backup from ops.deploy_backup where finished_at is null order by id desc limit 1;

  if holder.id is not null then
    v_answer := jsonb_build_object('status', 'wait', 'why', 'in use', 'by', holder.title, 'thread', holder.thread, 'until', holder.expires_at);
  elsif first.id <> me.id and v_free > v_now - interval '5 minutes' then
    -- the first in the queue has 5 minutes to come; a backup that is running does not count against it
    v_answer := jsonb_build_object('status', 'wait', 'why', 'kept for the first in the queue', 'by', first.title, 'thread', first.thread,
      'until', v_free + interval '5 minutes');
  elsif p_lane = 'DB' and backup.id is not null then
    v_answer := jsonb_build_object('status', 'wait', 'why', 'a backup is running', 'thread', backup.thread);
  elsif coalesce(p_backup, p_lane <> 'TEST') and not ops.fn_backup_fresh() then
    select * into db from ops.deploy_lock where lane = 'DB' and taken_at is not null and ended_at is null;
    if backup.id is not null then
      v_answer := jsonb_build_object('status', 'wait', 'why', 'a backup is running', 'thread', backup.thread);
    elsif db.id is not null then
      v_answer := jsonb_build_object('status', 'wait', 'why', 'needs a backup, and the database is being changed', 'by', db.title, 'thread', db.thread,
        'until', db.expires_at);
    else
      v_answer := jsonb_build_object('status', 'backup', 'why', 'no backup of the last 3 hours');
    end if;
  end if;

  if v_answer is not null then
    update ops.deploy_lock set waited_for = waited_for || (v_answer ->> 'why' || coalesce(': ' || (v_answer ->> 'by'), ''))
    where id = me.id and (v_answer ->> 'why' || coalesce(': ' || (v_answer ->> 'by'), '')) <> all (waited_for);
    return v_answer || jsonb_build_object('place', v_place);
  end if;

  update ops.deploy_lock set taken_at = v_now, expires_at = v_until where id = me.id;
  return jsonb_build_object('status', 'yours', 'until', v_until);
end $$;
comment on function ops.fn_lane_take(text, text, text, text, integer, boolean) is 'Asks for a lane, and joins its queue. yours: go. wait: ask again later. backup: you are first, make a backup (you hold nothing meanwhile) and ask again. test: record a passing test run first';

create or replace function ops.fn_lane_keep(p_lane text, p_thread text, p_minutes integer default 10) returns timestamptz
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare v_now timestamptz := ops.fn_lane_tidy(); v_until timestamptz;
begin
  update ops.deploy_lock set expires_at = greatest(expires_at, v_now + make_interval(mins => least(greatest(coalesce(p_minutes, 10), 1), 10)))
  where lane = p_lane and thread = p_thread and taken_at is not null and ended_at is null returning expires_at into v_until;
  if v_until is null then raise exception 'Stop: you do not hold the % lane. Ask for it again with ops.fn_lane_take', p_lane; end if;
  return v_until;
end $$;

create function ops.fn_lane_release(p_lane text, p_thread text, p_result text, p_presses integer) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare v_now timestamptz := ops.fn_lane_tidy(); v_done boolean;
begin
  update ops.deploy_lock set ended_at = v_now, result = p_result, presses = p_presses where lane = p_lane and thread = p_thread and ended_at is null;
  v_done := found;
  return jsonb_build_object('released', v_done, 'tell', ops.fn_lane_next());
end $$;
create or replace function ops.fn_lane_release(p_lane text, p_thread text, p_result text) returns jsonb
language sql set search_path = pg_catalog, pg_temp as $$ select ops.fn_lane_release(p_lane, p_thread, p_result, null) $$;
comment on function ops.fn_lane_release(text, text, text, integer) is 'Gives a lane back, or leaves its queue. The last number: how often a person had to confirm. tell: the threads to send a message, their turn has come';

-- The report. A day runs from 6:00 to 6:00 in Cairo, so that a night of work is one day.
create function ops.fn_lane_day(p_at timestamptz) returns date language sql stable set search_path = pg_catalog, pg_temp as $$
  select ((p_at at time zone 'Africa/Cairo') - interval '6 hours')::date
$$;
comment on function ops.fn_lane_day(timestamptz) is 'The working day of a moment: from 6:00 to 6:00 in Cairo';

create function ops.fn_lane_report(p_day date default ops.fn_lane_day(now()))
returns table (lane text, title text, what text, state text, asked text, waited_min numeric, why text, held_min numeric, presses integer, result text)
language sql stable set search_path = pg_catalog, pg_temp as $$
  select l.lane, l.title, l.what,
    case when l.result = 'refused: no passing test run' then 'refused' when l.taken_at is null and l.ended_at is not null then 'left the queue'
      when l.taken_at is null then 'waiting' when l.result = 'ran out of time' or (l.ended_at is null and l.expires_at <= now()) then 'ran out of time'
      when l.ended_at is null then 'working' else 'done' end,
    to_char(l.asked_at at time zone 'Africa/Cairo', 'DD Mon HH24:MI'),
    round(extract(epoch from coalesce(l.taken_at, l.ended_at, now()) - l.asked_at) / 60, 1),
    nullif(array_to_string(l.waited_for, '; '), ''),
    round(extract(epoch from coalesce(l.ended_at, least(l.expires_at, now())) - l.taken_at) / 60, 1),
    l.presses, l.result
  from ops.deploy_lock l
  where ops.fn_lane_day(coalesce(l.ended_at, now())) = p_day
  order by l.asked_at, l.id
$$;
comment on function ops.fn_lane_report(date) is 'Every turn that ended on a day (from 6:00 to 6:00 in Cairo): how long it waited, why, how long it took. Today also has the open ones';

create table ops.deploy_report (
  day date primary key,
  made_at timestamptz not null default now(),
  turns integer not null,
  ran_out integer not null,
  refused integer not null,
  waited_min numeric not null,
  longest_wait_min numeric not null,
  held_min numeric not null,
  presses integer,
  lines jsonb not null
);
comment on table ops.deploy_report is 'One row per day about the deploy lanes, to compare days. Made every morning by the job deploy-lane-report';
comment on column ops.deploy_report.turns is 'Turns that held a lane';
comment on column ops.deploy_report.waited_min is 'Minutes that all turns together waited';
comment on column ops.deploy_report.lines is 'The lines of ops.fn_lane_report for that day';
alter table ops.deploy_report enable row level security;
revoke all on ops.deploy_report from public, anon, authenticated, service_role;

create function ops.fn_lane_report_take(p_day date default ops.fn_lane_day(now()) - 1) returns void language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  perform ops.fn_lane_tidy();
  insert into ops.deploy_report (day, turns, ran_out, refused, waited_min, longest_wait_min, held_min, presses, lines)
  select p_day, count(r.held_min), count(*) filter (where r.state = 'ran out of time'), count(*) filter (where r.state = 'refused'),
    coalesce(sum(r.waited_min), 0), coalesce(max(r.waited_min), 0), coalesce(sum(r.held_min), 0), sum(r.presses), coalesce(jsonb_agg(to_jsonb(r)), '[]')
  from ops.fn_lane_report(p_day) r
  on conflict (day) do update set made_at = now(), turns = excluded.turns, ran_out = excluded.ran_out, refused = excluded.refused,
    waited_min = excluded.waited_min, longest_wait_min = excluded.longest_wait_min, held_min = excluded.held_min, presses = excluded.presses, lines = excluded.lines;
end $$;
comment on function ops.fn_lane_report_take(date) is 'Keeps the report of a day, by default of the day that just ended';

revoke all on function ops.fn_test_record(text, text, text, boolean), ops.fn_test_passed(text, text), ops.fn_lane_release(text, text, text, integer),
  ops.fn_lane_day(timestamptz), ops.fn_lane_report(date), ops.fn_lane_report_take(date) from public, anon, authenticated, service_role;

-- who already waits for the database keeps its place
insert into ops.deploy_test_run (thread, change, proof, passed)
select thread, what, 'not checked: it was in the queue before this rule', true from ops.deploy_lock
where lane = 'DB' and ended_at is null and length(btrim(what)) >= 6;

-- 4:05 UTC is 6:05 in Cairo in winter and 7:05 in summer
select cron.schedule('deploy-lane-report', '5 4 * * *', 'select ops.fn_lane_report_take()');
