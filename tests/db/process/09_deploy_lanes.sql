-- Threads take turns: one per lane, lanes side by side, a backup before a change.
create function pg_temp.ask(lane text, who text, backup boolean default null) returns text language sql as $$
  select coalesce(x ->> 'status', '') || coalesce(': ' || (x ->> 'why'), '') from ops.fn_lane_take(lane, who, 'Thread ' || who, 'a change', 20, backup) x $$;
create function pg_temp.later(gone interval) returns void language sql as $$
  update ops.deploy_lock set asked_at = asked_at - gone, seen_at = seen_at - gone, taken_at = taken_at - gone, expires_at = expires_at - gone, ended_at = ended_at - gone;
  update ops.deploy_backup set started_at = started_at - gone, finished_at = finished_at - gone $$;
-- a migration without the lane makes a backup old; the ones of this repository have their real time
update supabase_migrations.schema_migrations set version = '2020' || substr(version, 5);

select t.ok('lanes', 'no backup yet: make one first', pg_temp.ask('DB', 'a') like 'backup%');
select t.ok('lanes', 'the first one makes it', ops.fn_backup_start('a') ->> 'status' = 'run it');
select t.ok('lanes', 'no second backup beside it', ops.fn_backup_start('b') ->> 'status' = 'wait');
select t.ok('lanes', 'no database change while it runs', pg_temp.ask('DB', 'b', false) like 'wait%');
select t.ok('lanes', 'the test site goes on', pg_temp.ask('TEST', 'c') = 'yours');
select t.ok('lanes', 'the next one is told', ops.fn_backup_done('a', '1', true) -> 'tell' -> 0 ->> 'thread' = 'a');
select t.ok('lanes', 'the second in the queue does not go first', pg_temp.ask('DB', 'b') = 'wait: kept for the first in the queue');
select t.ok('lanes', 'the first one gets the lane', pg_temp.ask('DB', 'a') = 'yours');
select t.ok('lanes', 'asking twice changes nothing', pg_temp.ask('DB', 'a') = 'yours' and (select count(*) = 2 from ops.deploy_lock where lane = 'DB'));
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
select t.ok('lanes', 'keeping it gives more time', ops.fn_lane_keep('DB', 'b', 40) > now() + interval '39 minutes');
select pg_temp.ask('DB', 'e'), pg_temp.ask('DB', 'f');
select pg_temp.later('41 minutes');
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

set role authenticated;
select t.refused('lanes', 'people of the app cannot see it', 'select 1 from ops.v_deploy_lane', 'permission denied');
select t.refused('lanes', 'nor take a lane', 'select ops.fn_lane_take(''DB'', ''x'', '''', '''')', 'permission denied');
reset role;
set role service_role;
select t.refused('lanes', 'nor can the app itself', 'select ops.fn_lane_take(''DB'', ''x'', '''', '''')', 'permission denied');
reset role;
