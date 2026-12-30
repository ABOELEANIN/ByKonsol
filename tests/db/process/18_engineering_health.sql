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
-- the e-mails about it: none without an address, one at the start and one at the end, three tries, each key works once
select t.ok('outage mail', 'without an address nothing is sent', count(*) = 2 and bool_and(tries = 0 and sent_at is null)) from audit.outage_mail;
delete from audit.outage_mail;
update audit.uptime_state set mail_url = 'https://functions.example/outage-mail';
insert into net._http_response (id, status_code, timed_out) select request_id, 503, false from audit.uptime_state;
select audit.fn_uptime_tick();
insert into net._http_response (id, status_code, timed_out) select request_id, 503, false from audit.uptime_state;
select audit.fn_uptime_tick();
insert into net._http_response (id, status_code, timed_out) select request_id, 503, false from audit.uptime_state;
select audit.fn_uptime_tick();
select t.ok('outage mail', 'one e-mail is asked for, once within two minutes', count(*) = 1 and bool_and(kind = 'start' and tries = 1 and posted_at is not null))
from audit.outage_mail;
select t.ok('outage mail', 'a key nobody gave opens nothing', public.fn_outage_mail_take(gen_random_uuid()) is null);
select t.ok('outage mail', 'without a mailbox nothing is sent', public.fn_outage_mail_take((select key from audit.outage_mail)) is null);
select t.ok('outage mail', 'and it says why', error like 'no mailbox%') from audit.outage_mail;
insert into public.user_mailboxes (user_id, organization_id, email_address, provider, username, smtp_host, smtp_port, credentials_secret_id)
  select id, tenant_id, 'owner@example.com', 'imap', 'owner@example.com', 'smtp.example.com', 465, vault.create_secret('{"password": "test-only"}', 'outage-test')
  from public.users where portal_role = 'super_admin' limit 1;
update audit.outage_mail set posted_at = now() - interval '3 minutes';
select t.ok('outage mail', 'it is tried again after two minutes', audit.fn_outage_mail_post() = 1);
create temp table taken as select public.fn_outage_mail_take(key) m from audit.outage_mail;
select t.ok('outage mail', 'the message goes from the mailbox of the owner',
  m ->> 'address' = 'owner@example.com' and m ->> 'password' = 'test-only' and m ->> 'subject' like 'MyLogistics does not answer since __:__' and m ->> 'text' like '%Answer: 503%', (m - 'password')::text) from taken;
select t.ok('outage mail', 'a key works once', public.fn_outage_mail_take((select key from audit.outage_mail)) is null);
select public.fn_outage_mail_done((select key from audit.outage_mail), 'refused');
select t.ok('outage mail', 'a refusal is kept and it stays to be sent', error = 'refused' and sent_at is null) from audit.outage_mail;
update audit.outage_mail set posted_at = now() - interval '3 minutes';
select audit.fn_outage_mail_post();
select public.fn_outage_mail_take(key) from audit.outage_mail;
select public.fn_outage_mail_done((select key from audit.outage_mail), null);
select t.ok('outage mail', 'sent is sent', sent_at is not null and error is null) from audit.outage_mail;
update audit.outage_mail set posted_at = now() - interval '3 minutes';
select t.ok('outage mail', 'and is not asked for again', audit.fn_outage_mail_post() = 0);
insert into net._http_response (id, status_code, timed_out) select request_id, 200, false from audit.uptime_state;
select audit.fn_uptime_tick();
select t.ok('outage mail', 'when it is over the second e-mail says so',
  public.fn_outage_mail_take(key) ->> 'subject' = 'MyLogistics answers again') from audit.outage_mail where kind = 'end';
insert into audit.outage_mail (kind) values ('test');
select audit.fn_outage_mail_post();
select t.ok('outage mail', 'the test says that it is a test', public.fn_outage_mail_take(key) ->> 'text' like 'This is a test. MyLogistics works.%') from audit.outage_mail where kind = 'test';
insert into audit.outage_mail (kind, tries, posted_at) values ('test', 3, now() - interval '1 hour');
select t.ok('outage mail', 'after three tries it stops', audit.fn_outage_mail_post() = 0);
-- the backups in Google Drive: one e-mail a week from 40 GB on
select t.ok('backup space', 'below 40 GB nobody is told', audit.fn_backup_space(40 * 1024::bigint * 1024 * 1024 - 1) = 'enough space'
  and not exists (select 1 from audit.outage_mail where kind = 'space'));
select t.ok('backup space', 'at 40 GB an e-mail is asked for', audit.fn_backup_space(40 * 1024::bigint * 1024 * 1024) = 'e-mail asked for');
select t.ok('backup space', 'and not again the same week', audit.fn_backup_space(50 * 1024::bigint * 1024 * 1024) = 'told this week'
  and (select count(*) = 1 from audit.outage_mail where kind = 'space'));
select audit.fn_outage_mail_post();
select t.ok('backup space', 'it says how much there is', m ->> 'subject' = 'MyLogistics: the backups in Google Drive use 40.0 GB' and m ->> 'text' like '%60 GB%', (m - 'password')::text)
from (select public.fn_outage_mail_take(key) m from audit.outage_mail where kind = 'space') x;
update audit.outage_mail set made_at = now() - interval '8 days' where kind = 'space';
select t.ok('backup space', 'a week later it is told again', audit.fn_backup_space(50 * 1024::bigint * 1024 * 1024) = 'e-mail asked for');
select t.ok('backup space', 'nobody in the app may ask', not exists (
  select 1 from unnest(array['anon', 'authenticated', 'service_role']) r where has_function_privilege(r, 'audit.fn_backup_space(bigint)', 'execute')));
select t.ok('outage mail', 'only the function outage-mail may ask', not exists (
  select 1 from unnest(array['anon', 'authenticated']) r, unnest(array['public.fn_outage_mail_take(uuid)', 'public.fn_outage_mail_done(uuid, text)']) f
  where has_function_privilege(r, f, 'execute')) and has_function_privilege('service_role', 'public.fn_outage_mail_take(uuid)', 'execute')
  and not has_table_privilege('service_role', 'audit.outage_mail', 'select'));
delete from public.user_mailboxes where email_address = 'owner@example.com';
update audit.uptime_state set mail_url = null;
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
