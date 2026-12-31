-- "Today" is the day in the country of the organization, not in world time (docs/adr/0082). The zone XXX-24 is one day ahead at any
-- hour, so this finds at noon what happened in Cairo only between midnight and 02:00.
reset role;
create temp table today_before as select time_zone from md.cnt where cnt_code = 'EG';
update md.cnt set time_zone = 'XXX-24' where cnt_code = 'EG';
set role authenticated;
select t.as_person('manager');
select t.ok('today', 'it is the day of the organization', public.fn_today() = current_date + 1);
reset role; -- the person stays signed in; nobody calls cst.fn_day directly
select t.ok('today', 'a day typed as today is taken', cst.fn_day((current_date + 1)::text) = current_date + 1);
select t.ok('today', 'without a day it is today', cst.fn_day('') = current_date + 1);
select t.refused('today', 'tomorrow is refused', format('select cst.fn_day(%L)', current_date + 2), 'future');
set role authenticated;
select t.ok('today', 'the own time zone does not count', (public.fn_my_time_zone_set('Pacific/Pago_Pago') ->> 'ok')::boolean);
select t.ok('today', 'and today stays', public.fn_today() = current_date + 1);
select t.ok('today', 'the choice is taken back', (public.fn_my_time_zone_set('') ->> 'ok')::boolean);
reset role;
update md.cnt set time_zone = 'No/Such_Zone' where cnt_code = 'EG';
set role authenticated;
select t.ok('today', 'an unknown zone counts as world time', public.fn_today() = current_date);
reset role;
update md.cnt set time_zone = (select time_zone from today_before) where cnt_code = 'EG';
select t.ok('today', 'no other function counts its days in world time', not exists (
  select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('core', 'cst', 'goods_services', 'md', 'ops', 'public') and p.prokind = 'f'
     and pg_get_functiondef(p.oid) ~* '\mcurrent_date\M' and n.nspname || '.' || p.proname <> all (array[
       'public.fn_today', 'public.fn_data_quality_measure', 'public.fn_engineering_health', 'public.fn_real_speed', 'public.fn_real_speed_add',
       'public.fn_learn_daily', 'public.fn_lex_next_check', 'public.fn_lex_register', 'public.fn_has_perm', 'public.fn_refresh_effective_access',
       'cst.fn_finance_follow', 'cst.fn_last_days_tell', 'ops.fn_approval_tell', 'md.fn_fx_collect', 'md.trg_cur_rate',
       'cst.fn_tower_ports', 'cst.fn_price_offers', 'goods_services.fn_lcm_days_book', 'ops.fn_unit_days'])));
