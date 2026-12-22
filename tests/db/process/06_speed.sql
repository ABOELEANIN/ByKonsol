-- The nightly speed list: only names, the difference with the night before, and only for Portal Admins.
set client_min_messages = warning;
-- the statistics of PostgreSQL are not on in the test database: the same columns, filled by hand
create table extensions.pg_stat_statements (userid oid, query text, calls bigint, total_exec_time double precision, max_exec_time double precision, toplevel boolean default true);
insert into cron.job (jobname, schedule, command, active) values ('t-job', '* * * * *', 'select public.fn_flow_tick()', true);
insert into extensions.pg_stat_statements (userid, query, calls, total_exec_time, max_exec_time) values
  ('authenticated'::regrole, 'WITH pgrst_source AS (SELECT pgrst_call.pgrst_scalar FROM (SELECT "public"."fn_companies"() pgrst_scalar) pgrst_call) SELECT $1', 10, 20000, 4000),
  ('authenticated'::regrole, 'WITH pgrst_source AS (SELECT "public"."users"."id" FROM "public"."users" WHERE "public"."users"."email" = $1)', 5, 50, 20),
  ('postgres'::regrole, 'select public.fn_flow_tick()', 100, 1000, 30),
  ('postgres'::regrole, 'select public.fn_secret_thing(''a typed value'')', 1, 9, 9);
select t.ok('speed', 'screens and jobs are taken, other work is not', audit.fn_query_speed_take() = 3, (select string_agg(kind || ' ' || name, ', ') from audit.query_speed));
update audit.query_speed set day = day - 1;
update extensions.pg_stat_statements set calls = calls + 10, total_exec_time = total_exec_time + 5000 where query like '%fn_companies%';
select audit.fn_query_speed_take();
select t.ok('speed', 'a day holds only what came since the night before', calls = 10 and total_ms = 5000)
from audit.query_speed where name = 'public.fn_companies' and day = current_date;
delete from audit.query_speed where day = current_date;
update extensions.pg_stat_statements set calls = 3, total_exec_time = 900 where query like '%fn_companies%';
select audit.fn_query_speed_take();
select t.ok('speed', 'after a reset of the statistics it counts from zero', calls = 3 and total_ms = 900)
from audit.query_speed where name = 'public.fn_companies' and day = current_date;
select t.as_person('manager');
set role authenticated;
select t.ok('speed', 'a client sees nothing', (select count(*) from public.fn_query_speed()) = 0);
reset role;
select t.as_person('platform');
set role authenticated;
select t.ok('speed', 'a Portal Admin sees the slowest first, with its limit', name = 'public.fn_companies' and avg_ms = 1608 and limit_ms = 1000, name || ' ' || avg_ms)
from public.fn_query_speed() limit 1;
reset role;
