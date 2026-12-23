-- Threads take turns: one per lane, lanes side by side, a backup before a change.
create function pg_temp.ask(lane text, who text, backup boolean default null) returns text language sql as $$
  select coalesce(x ->> 'status', '') || coalesce(': ' || (x ->> 'why'), '') from ops.fn_lane_take(lane, who, 'Thread ' || who, 'a change', 20, backup) x $$;
create function pg_temp.later(gone interval) returns void language sql as $$
  update ops.deploy_lock set asked_at = asked_at - gone, seen_at = seen_at - gone, taken_at = taken_at - gone, expires_at = expires_at - gone, ended_at = ended_at - gone;
  update ops.deploy_backup set started_at = started_at - gone, finished_at = finished_at - gone $$;
-- a migration without the lane makes a backup old; the ones of this repository have their real time
update supabase_migrations.schema_migrations set version = '2020' || substr(version, 5);

-- the database lane is only for a change that passed on the test site
select t.ok('lanes', 'no test run: no database lane', pg_temp.ask('DB', 'a') like 'test%');
select t.ok('lanes', 'and no place in the queue', not exists (select 1 from ops.v_deploy_lane where lane = 'DB' and state = 'waiting'));
select ops.fn_test_record('a', 'another change', 'ran it');
select t.ok('lanes', 'a run of another change does not count', pg_temp.ask('DB', 'a') like 'test%');
select ops.fn_test_record('b', 'a change', 'ran it');
select t.ok('lanes', 'nor a run of another thread', pg_temp.ask('DB', 'a') like 'test%');
select ops.fn_test_record('a', 'A change', 'ran it', false);
select t.ok('lanes', 'nor a failed run', pg_temp.ask('DB', 'a') like 'test%');
select t.refused('lanes', 'a run says what was checked', 'select ops.fn_test_record(''a'', ''a change'', '' '')', 'proof');
select ops.fn_test_record(who, 'a change', 'ran it') from unnest(array['a', 'e', 'f']) who;

select t.ok('lanes', 'no backup yet: make one first', pg_temp.ask('DB', 'a') like 'backup%');
select t.ok('lanes', 'the first one makes it', ops.fn_backup_start('a') ->> 'status' = 'run it');
select t.ok('lanes', 'no second backup beside it', ops.fn_backup_start('b') ->> 'status' = 'wait');
select t.ok('lanes', 'no database change while it runs', pg_temp.ask('DB', 'b', false) like 'wait%');
select t.ok('lanes', 'the test site goes on', pg_temp.ask('TEST', 'c') = 'yours');
select t.ok('lanes', 'the next one is told', ops.fn_backup_done('a', '1', true) -> 'tell' -> 0 ->> 'thread' = 'a');
select t.ok('lanes', 'the second in the queue does not go first', pg_temp.ask('DB', 'b') = 'wait: kept for the first in the queue');
select t.ok('lanes', 'the first one gets the lane', pg_temp.ask('DB', 'a') = 'yours');
select t.ok('lanes', 'asking twice changes nothing', pg_temp.ask('DB', 'a') = 'yours' and (select count(*) = 2 from ops.deploy_lock where lane = 'DB' and ended_at is null));
select t.ok('lanes', 'one thread at a time', pg_temp.ask('DB', 'b') = 'wait: in use');
select t.ok('lanes', 'production goes on beside it with the same backup', pg_temp.ask('PROD', 'd') = 'yours');
select t.ok('lanes', 'no backup in the middle of a change', ops.fn_backup_start('d') ->> 'status' = 'wait');
select t.refused('lanes', 'who does not hold it cannot keep it', 'select ops.fn_lane_keep(''DB'', ''b'')', 'you do not hold');
select t.ok('lanes', 'giving it back names the next one', x ->> 'released' = 'true' and x -> 'tell' -> 0 ->> 'thread' = 'b', x::text) from ops.fn_lane_release('DB', 'a', 'migration x') x;
select t.ok('lanes', 'the backup is older than that change', pg_temp.ask('DB', 'b') like 'backup%');
select ops.fn_backup_start('b');
select ops.fn_backup_done('b', '2', false);
select t.ok('lanes', 'a failed backup does not count', pg_temp.ask('DB', 'b') like 'backup%');
select ops.fn_backup_start('b');
select ops.fn_backup_done('b', '3', true);
select t.ok('lanes', 'a new one does', pg_temp.ask('DB', 'b') = 'yours');

-- time
select t.ok('lanes', 'ten minutes at most', (select expires_at <= clock_timestamp() + interval '10 minutes' from ops.deploy_lock where lane = 'DB' and ended_at is null));
select pg_temp.later('8 minutes');
select t.ok('lanes', 'keeping it gives ten more, not 40', ops.fn_lane_keep('DB', 'b', 40) between now() + interval '9 minutes' and clock_timestamp() + interval '10 minutes');
select pg_temp.ask('DB', 'e'), pg_temp.ask('DB', 'f');
select pg_temp.later('11 minutes');
select t.refused('lanes', 'out of time: the lane is lost', 'select ops.fn_lane_keep(''DB'', ''b'')', 'you do not hold');
select t.ok('lanes', 'the first one has 5 minutes to come', pg_temp.ask('DB', 'f', false) = 'wait: kept for the first in the queue');
select pg_temp.later('6 minutes');
select t.ok('lanes', 'it did not come: another may go', pg_temp.ask('DB', 'f', false) = 'yours');
select t.ok('lanes', 'the first one keeps its place', (select min(thread) = 'e' from ops.v_deploy_lane where lane = 'DB' and state = 'waiting'));
select ops.fn_lane_release('DB', 'f', 'done');
select pg_temp.later('3 hours');
select t.ok('lanes', 'who stopped asking leaves the queue', ops.fn_lane_release('DB', 'e', '') ->> 'released' = 'false');

-- a migration that did not use the lane
select ops.fn_backup_start('g');
select ops.fn_backup_done('g', '4', true);
select t.ok('lanes', 'a good backup', ops.fn_backup_fresh());
insert into supabase_migrations.schema_migrations (version, name) values (to_char((now() + interval '2 seconds') at time zone 'UTC', 'YYYYMMDDHH24MISS'), 'outside');
select t.ok('lanes', 'is old after any migration', not ops.fn_backup_fresh());

-- a later failed run takes the permission away, also from who waits already
select t.ok('lanes', 'it may ask', pg_temp.ask('DB', 'a') not like 'test%');
select ops.fn_test_record('a', 'a change', 'broke', false);
select t.ok('lanes', 'not after a failed run', pg_temp.ask('DB', 'a') like 'test%');
select ops.fn_test_record('a', 'a change', 'ran it');
update ops.deploy_test_run set recorded_at = recorded_at - interval '25 hours' where thread = 'a';
select t.ok('lanes', 'nor with a run of yesterday', pg_temp.ask('DB', 'a') like 'test%');

-- the report, on a day of its own
truncate ops.deploy_lock;
insert into ops.deploy_lock (lane, thread, title, what, asked_at, taken_at, expires_at, ended_at, result, waited_for, presses) values
  ('DB', 'x', 'X', 'x', '2026-01-05 20:00+00', '2026-01-05 20:30+00', '2026-01-05 20:40+00', '2026-01-05 20:36+00', 'm', '{in use: Y,a backup is running}', 2),
  ('DB', 'y', 'Y', 'y', '2026-01-06 03:30+00', '2026-01-06 03:40+00', '2026-01-06 03:50+00', '2026-01-06 03:50+00', 'ran out of time', '{}', null),
  ('DB', 'z', 'Z', 'z', '2026-01-06 04:10+00', '2026-01-06 04:10+00', '2026-01-06 04:20+00', '2026-01-06 04:11+00', 'm', '{}', 0);
select t.ok('lanes', 'a line says how long, why and how many presses', (select waited_min = 30 and why = 'in use: Y; a backup is running' and held_min = 6 and presses = 2
  from ops.fn_lane_report('2026-01-05') where title = 'X'));
select ops.fn_lane_report_take('2026-01-05');
select ops.fn_lane_report_take('2026-01-05');
select t.ok('lanes', 'the day ends at 6 in Cairo', (select turns = 2 and ran_out = 1 and waited_min = 40 and longest_wait_min = 30 and held_min = 16 and presses = 2
  and jsonb_array_length(lines) = 2 from ops.deploy_report where day = '2026-01-05'));
select ops.fn_lane_report_take('2026-01-04');
select t.ok('lanes', 'a day without turns has a row too', (select turns = 0 and waited_min = 0 and lines = '[]' from ops.deploy_report where day = '2026-01-04'));
select pg_temp.ask('TEST', 'c'), pg_temp.ask('TEST', 'd'), pg_temp.ask('TEST', 'd');
select t.ok('lanes', 'each reason once', (select waited_for = array['in use: Thread c'] from ops.deploy_lock where thread = 'd'));
select t.ok('lanes', 'today has the open turns', (select string_agg(state, ',') = 'working,waiting' from ops.fn_lane_report()));
select ops.fn_lane_release('TEST', 'c', 'done', 3);
select t.ok('lanes', 'the presses are kept', (select presses = 3 from ops.deploy_lock where thread = 'c'));
select t.ok('lanes', 'every morning', (select schedule = '5 4 * * *' from cron.job where jobname = 'deploy-lane-report'));

set role authenticated;
select t.refused('lanes', 'people of the app cannot see it', 'select 1 from ops.v_deploy_lane', 'permission denied');
select t.refused('lanes', 'nor take a lane', 'select ops.fn_lane_take(''DB'', ''x'', '''', '''')', 'permission denied');
reset role;
set role service_role;
select t.refused('lanes', 'nor can the app itself', 'select ops.fn_lane_take(''DB'', ''x'', '''', '''')', 'permission denied');
reset role;
