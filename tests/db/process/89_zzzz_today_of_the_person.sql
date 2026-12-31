-- "Not in the future" is decided by the day of the person who writes, not by the day of the database (ops.fn_today, docs/adr/0081).
reset role;
insert into md.cnt (tenant_id, row_key, cnt_code) select t.id('BYK'), 'EG', 'EG' where not exists (select 1 from md.cnt where cnt_code = 'EG');
create temp table today_before as select time_zone from md.cnt where cnt_code = 'EG';
update md.cnt set time_zone = null where cnt_code = 'EG';
set role authenticated;
select t.as_person('manager');
select t.ok('today', 'without a zone it is the day of world time', ops.fn_today() = current_date);
reset role;
-- the day begins first on Kiritimati, 14 hours before world time, and last 12 hours after it
update md.cnt set time_zone = 'Pacific/Kiritimati' where cnt_code = 'EG';
set role authenticated;
select t.ok('today', 'the zone of the country counts', ops.fn_today() = (now() at time zone 'Pacific/Kiritimati')::date);
-- the inner function is not for people, so it is asked as the owner of the database for the same person
reset role;
select t.ok('today', 'the day of the person is taken', cst.fn_day((now() at time zone 'Pacific/Kiritimati')::date::text) = ops.fn_today());
select t.ok('today', 'and it is the day when none is typed', cst.fn_day('') = ops.fn_today());
select t.refused('today', 'the day after it is refused', 'select cst.fn_day((ops.fn_today() + 1)::text)', 'in the future');
set role authenticated;
select t.ok('today', 'a person chooses a zone', (public.fn_my_time_zone_set('Etc/GMT+12') ->> 'ok')::boolean);
select t.ok('today', 'the own choice counts before the country', ops.fn_today() = current_date);
select t.ok('today', 'the choice is taken back', (public.fn_my_time_zone_set('') ->> 'ok')::boolean);
reset role;
update md.cnt set time_zone = (select time_zone from today_before) where cnt_code = 'EG';
-- a new function that looks at the day of the database would refuse the new day again
select t.ok('today', 'no check of the future looks at the day of the database', not exists (
  select 1 from pg_proc p where p.pronamespace in ('public'::regnamespace, 'ops'::regnamespace, 'cst'::regnamespace, 'core'::regnamespace, 'goods_services'::regnamespace)
    and p.prosrc ~ '> (greatest\()?current_date(?! \+ 1)[^\n]*(in the future|it is over|day it happened)'));
set role anon;
select t.refused('today', 'nobody asks without signing in', 'select ops.fn_today()', 'permission denied');
reset role;
