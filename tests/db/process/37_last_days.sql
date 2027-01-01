-- Messages before a last day: one a day for each organization, each day told once for each step, and the days are the choice of the organization.
set client_min_messages = warning;
create function t.tell(org text default 'NILE') returns int language sql security definer as $$ select cst.fn_last_days_tell(t.id(org)) $$;
create function t.job() returns int language sql security definer as $$ select cst.fn_last_days_job() $$;
create function t.days_sql(d integer[]) returns text language sql immutable as $$ select format('select public.fn_last_day_setting_save(%L)', d) $$;
create function t.last_message() returns public.workflow_notifications language sql security definer as $$ select n from public.workflow_notifications n where n.link_page is not null order by n.created_at desc limit 1 $$;
create function t.messages(org text default 'NILE') returns bigint language sql security definer as $$ select count(*) from public.workflow_notifications n where n.link_page is not null and n.link_page <> '/connections' and n.tenant_id = t.id(org) $$;
create function t.steps_of(k text, w text) returns integer[] language sql security definer as $$ select array_agg(n.step order by n.id) from cst.last_day_notice n where n.kind = k and n.what like w || '%' $$;
-- (the functions above are not stable: they have to see what was sent in the same statement)
-- the calendar goes on: what was a day away comes closer
create function t.licence_ends(no text, days int) returns void language sql security definer as $$ update cst.zone_licence set valid_to = current_date + days where licence_no = no $$;

-- how many days before
set role authenticated;
select t.as_person('manager');
select t.ok('last days', 'an organization starts with the six periods', t.home('notice_days') = '[90, 60, 30, 15, 7, 1]');
select t.refused('wrong input', 'days of a message after the day', t.days_sql('{7,-1}'), 'from 0 to 365');
select t.refused('last days', 'more than a year before', t.days_sql('{366}'), 'from 0 to 365');
select t.refused('last days', 'seven messages for one day', t.days_sql('{1,2,3,4,5,6,7}'), 'Up to 6');
select t.as_person('purchaser');
select t.refused('no right', 'an internal user chooses the days of the messages', t.days_sql('{5}'), 'Only a manager');
reset role;
select t.breaks('choose the days of the messages', 'manager', t.days_sql('{3,10,10}'), 'cst.compliance_setting', '{cst.compliance_setting}');
set role authenticated;
select t.as_person('manager');
select t.ok('works', 'the days of the messages are kept, the longest first', t.home('notice_days') = '[10, 3]' and (t.home('two_people') is not null));
do $$ begin execute t.days_sql('{3,10}'); end $$;
select t.ok('again', 'the same days twice are the same days', t.home('notice_days') = '[10, 3]');

-- every kind of last day is in one list
select t.ok('last days', 'the overview lists all kinds', (select array_agg(distinct d ->> 'kind' order by d ->> 'kind') @> '{CLAIM,CUSTODY,GUARANTEE,LICENCE,ORIGIN,PROGRAMME,QIZ}' from jsonb_array_elements(t.home('deadlines')) d), t.home('deadlines')::text);
do $$ begin perform t.do(t.licence('LD-1', jsonb_build_object('zone_name', 'Last day zone', 'valid_to', current_date + 9))); perform t.do(t.licence('LD-2', jsonb_build_object('zone_name', 'Far zone', 'valid_to', current_date + 11))); end $$;

-- the message
reset role;
select t.ok('wrong input', 'send the messages of an organization that does not exist', cst.fn_last_days_tell(gen_random_uuid()) = 0);
select t.breaks('send the messages of a day', 'manager', 'select t.tell()', 'public.workflow_notifications', '{cst.last_day_notice}');
select t.ok('works', 'the message names the paper, the day and what ends', (t.last_message()).message like '%' || (current_date + 9) || ' · LD-1 · Last day zone · Licence of a free zone ends · Warning%' and (t.last_message()).link_page = '/customs/claims', (t.last_message()).message);
select t.ok('last days', 'a day that is further away is not told', t.steps_of('LICENCE', 'LD-2') is null and position('LD-2' in (t.last_message()).message) = 0);
select t.ok('last days', 'days that have passed are told as passed', (select count(*) filter (where n.kind = 'PROGRAMME') > 0 and count(*) filter (where n.kind = 'QIZ') > 0 from cst.last_day_notice n where n.step < 0) and (t.last_message()).message like '% · Escalation%');
select t.ok('last days', 'only the managers get it, not everyone', (t.last_message()).user_ids @> array[t.id('manager')] and not (t.last_message()).user_ids && array[t.id('purchaser'), t.id('other_manager'), t.id('platform')], (t.last_message()).user_ids::text);
select t.ok('again', 'the same day does not send twice', t.tell() = 0 and t.messages() = 1);
select t.licence_ends('LD-1', 3);
select t.ok('last days', 'a day that moved is told again', t.tell() = 1 and t.steps_of('LICENCE', 'LD-1') = '{10,3}' and (t.last_message()).message like (current_date + 3) || ' · LD-1%');
select t.licence_ends('LD-1', 9);
select t.ok('last days', 'back to a day that was told, nothing is sent', t.tell() = 0);

-- a day that has passed is told again in each later week, until it is closed
select t.ok('last days', 'the name of each period', (select string_agg(cst.fn_last_day_level(d), ', ' order by d desc) from unnest('{90,60,30,15,7,1,0,-1}'::int[]) d) = 'Advance notification, Planning, Attention, Warning, Critical, Immediate action, Immediate action, Escalation');
update cst.last_day_notice set step = step + 1 where kind = 'PROGRAMME' and step < 0;
select t.ok('last days', 'what was told last week is told again this week, once', (select count(*) from cst.last_day_notice n where n.kind = 'PROGRAMME' and n.step <= 0) = t.tell() and t.tell() = 0);
delete from public.workflow_notifications n where n.id = (t.last_message()).id;

-- the overview says when it was told; internal users and others read nothing of it
set role authenticated;
select t.as_person('manager');
select t.ok('last days', 'the overview shows on which day it was told', (select bool_and((d ->> 'told_on' = current_date::text) = (d ->> 'what' like 'LD-1%')) from jsonb_array_elements(t.home('deadlines')) d where d ->> 'what' like 'LD-%'));
select t.ok('last days', 'the manager reads the message', (select count(*) > 0 from public.workflow_notifications n where n.link_page is not null));
select t.as_person('purchaser');
select t.ok('last days', 'an internal user reads neither message nor list', (select count(*) = 0 from public.workflow_notifications n where n.link_page is not null) and (select count(*) = 0 from cst.last_day_notice));
select t.as_person('other_manager');
select t.ok('last days', 'nor does another organization', (select count(*) = 0 from public.workflow_notifications n where n.link_page is not null) and (select count(*) = 0 from cst.last_day_notice where tenant_id = t.id('NILE')));
select t.refused('no right', 'nobody of the app starts the messages', 'select cst.fn_last_days_job()', 'permission denied');
select t.refused('last days', 'or writes that one was sent', format('insert into cst.last_day_notice (tenant_id, kind, what, due, step) values (%L, ''CLAIM'', ''x'', current_date, 1)', t.id('OTHER')), 'permission denied');

-- no messages when none are wanted
select t.as_person('manager');
do $$ begin execute t.days_sql('{}'); end $$;
reset role;
select t.licence_ends('LD-1', 1);
select t.ok('last days', 'without days there are no messages', t.tell() = 0 and t.messages() = 2);

-- the daily job goes through every organization with customs; one that fails does not stop the others
set role authenticated;
select t.as_person('manager');
do $$ begin execute t.days_sql('{30,7,1}'); end $$;
reset role;
select t.ok('last days', 'the job sends one message', t.job() = 1 and t.messages() = 3 and t.messages('OTHER') = 0, t.messages('OTHER')::text);
create trigger zzz_broken before insert on public.workflow_notifications for each row execute function t.broken();
select t.licence_ends('LD-1', 6);
select t.ok('last days', 'a message that could not be written is no error of the job', t.job() = 0);
drop trigger zzz_broken on public.workflow_notifications;
select t.ok('last days', 'and is sent the next time', t.job() = 1 and t.messages() = 4);

-- an organization without a manager: the portal admins are told, never everyone
set session_replication_role = replica;
update public.users set is_active = false where id = t.id('manager');
select t.licence_ends('LD-1', 5);
select t.ok('last days', 'without a manager the portal admins are told', t.tell() = 1 and (t.last_message()).user_ids @> array[t.id('platform')] and not (t.last_message()).user_ids && array[t.id('manager'), t.id('purchaser')], (t.last_message()).user_ids::text);
create temp table admins as select id from public.users where is_active and portal_role in ('super_admin', 'portal_admin');
update public.users set is_active = false where id in (select id from admins);
select t.licence_ends('LD-1', 4);
select t.ok('last days', 'a message to nobody is not written', t.tell() = 0 and t.messages() = 5);
update public.users set is_active = true where id = t.id('manager') or id in (select id from admins);
set session_replication_role = origin;
select t.licence_ends('LD-1', 200);

-- a long list is cut, and says how many more
do $$ begin perform t.licence_ends('LD-1', 200); insert into cst.zone_licence (tenant_id, licence_no, regime, zone_name, activity, valid_from, valid_to)
  select t.id('NILE'), 'LONG-' || g, 'FREE_ZONE', 'Zone ' || g, 'x', current_date - 1, current_date + 2 from generate_series(1, 18) g; end $$;
select t.ok('last days', 'a long message is cut after 15', t.tell() = 18 and (t.last_message()).message like '%' || chr(10) || '+3' and cardinality(string_to_array((t.last_message()).message, chr(10))) = 16);
