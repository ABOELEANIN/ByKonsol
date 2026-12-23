-- ENGINEERING HEALTH: only counted values, only for the Portal Super Admin; the request for the sign-in page every minute.
set client_min_messages = warning;
-- the uptime request: nothing is asked without an address
select audit.fn_uptime_tick();
select t.ok('health', 'without an address nothing is asked', not exists (select 1 from audit.uptime_day));
insert into audit.uptime_state (url) values ('https://app.example/login');
select audit.fn_uptime_tick();
select t.ok('health', 'the first run only asks', request_id is not null and not exists (select 1 from audit.uptime_day)) from audit.uptime_state;
select audit.fn_uptime_tick();
select t.ok('health', 'no answer on record counts as nothing', not exists (select 1 from audit.uptime_day));
insert into net._http_response (id, status_code, timed_out) select request_id, 200, false from audit.uptime_state;
select audit.fn_uptime_tick();
insert into net._http_response (id, status_code, timed_out) select request_id, 503, false from audit.uptime_state;
select audit.fn_uptime_tick();
insert into net._http_response (id, status_code, timed_out, error_msg) select request_id, null, true, 'Timeout' from audit.uptime_state;
select audit.fn_uptime_tick();
select t.ok('health', 'answers and failures are counted per day', checks = 3 and answered = 1 and last_failure like '%Timeout', row_to_json(d)::text) from audit.uptime_day d;

-- an outage: two failures in a row open one record, the next good answer closes it
select t.ok('health', 'two failures in a row are an outage', count(*) = 1 and bool_and(ended_at is null and noticed_at >= started_at and reason = 'Timeout'))
from audit.uptime_outage;
insert into net._http_response (id, status_code, timed_out) select request_id, 500, false from audit.uptime_state;
select audit.fn_uptime_tick();
select t.ok('health', 'a third failure opens no second record', count(*) = 1) from audit.uptime_outage;
insert into net._http_response (id, status_code, timed_out) select request_id, 200, false from audit.uptime_state;
select audit.fn_uptime_tick();
select t.ok('health', 'a good answer ends it', count(*) = 1 and bool_and(ended_at is not null)) from audit.uptime_outage;
insert into net._http_response (id, status_code, timed_out) select request_id, 503, false from audit.uptime_state;
select audit.fn_uptime_tick();
insert into net._http_response (id, status_code, timed_out) select request_id, 200, false from audit.uptime_state;
select audit.fn_uptime_tick();
select t.ok('health', 'one failure alone is no outage', count(*) = 1) from audit.uptime_outage;
select t.ok('health', 'the page is asked for every minute', schedule = '* * * * *') from cron.job where jobname = 'uptime';
select t.ok('health', 'nobody reads the outages or asks for the page', not exists (
  select 1 from unnest(array['anon', 'authenticated', 'service_role']) r
  where has_table_privilege(r, 'audit.uptime_outage', 'select') or has_function_privilege(r, 'audit.fn_uptime_tick()', 'execute')));
delete from audit.uptime_day;
insert into audit.uptime_day (checks, answered) values (3, 1);

-- the measures
select t.ok('health', 'the share of answers', (select value = 33.33 and n = 3 from audit.fn_engineering_health_measure() where key = 'uptime.pct'));
select t.ok('health', 'where there was nothing to measure there is no value', not exists (
  select 1 from audit.fn_engineering_health_measure() where n = 0 and value is not null and key not in ('infra.files_mb', 'release.count', 'tenant.active')));
select t.ok('health', 'no measure comes twice', (select count(*) = count(distinct key) from audit.fn_engineering_health_measure()));
select t.ok('health', 'only the tables of this test can be read without row rules', value = (select count(*) from pg_class
  where relnamespace = 't'::regnamespace and relkind = 'r' and has_table_privilege('authenticated', oid, 'select')), value::text)
from audit.fn_engineering_health_measure() where key = 'sec.open_tables';

-- the day before, and the trend
select t.ok('health', 'the night keeps every value', audit.fn_engineering_health_take() > 5);
select t.ok('health', 'twice on a day keeps one', audit.fn_engineering_health_take() = (select count(*) from audit.engineering_health));
update audit.engineering_health set day = day - 1;
insert into audit.engineering_health (day, key, value, n) values (current_date - 2, 'uptime.pct', 90, 10), (current_date - 40, 'uptime.pct', 10, 10);

-- who may see it
select t.as_person('manager');
set role authenticated;
select t.ok('health', 'a client sees nothing', not exists (select 1 from public.fn_engineering_health()));
select t.refused('health', 'nobody reads the kept values themselves', 'select * from audit.engineering_health', 'permission denied');
select t.refused('health', 'nobody runs the measuring', 'select audit.fn_engineering_health_take()', 'permission denied');
reset role;
select t.as_person('platform');
set role authenticated;
select t.ok('health', 'a Portal Admin sees nothing', not exists (select 1 from public.fn_engineering_health()));
reset role;
set role anon;
select t.refused('health', 'a visitor may not ask', 'select * from public.fn_engineering_health()', 'permission denied');
reset role;
select t.as_person('two_factor_super');
set role authenticated;
select t.ok('health', 'the Super Admin sees now, the day before and the trend of 30 days',
  value = 33.33 and previous = 33.33 and previous_on = current_date - 1 and trend = array[90, 33.33], row_to_json(h)::text)
from public.fn_engineering_health() h where key = 'uptime.pct';
select t.password_only('two_factor_super');
select t.ok('health', 'but not with the password alone', not exists (select 1 from public.fn_engineering_health()));
reset role;
