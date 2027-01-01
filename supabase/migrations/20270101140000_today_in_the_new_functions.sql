set local lock_timeout = '3s';
-- One answer to "what is today". "Today" in a record is the day in the country of the organization: docs/adr/0091, public.fn_today(). Every function that was
-- written from an older text asks it again. The list of functions that stay
-- is the one of 20270101080000. ops.fn_today(), which also counted the own time zone of a person, is no longer needed.
do $$
declare f record;
begin
  for f in
    select pg_get_functiondef(p.oid) as text
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('core', 'cst', 'goods_services', 'md', 'ops', 'public') and p.prokind = 'f'
       and n.nspname || '.' || p.proname <> all (array[
         'public.fn_today', 'public.fn_data_quality_measure', 'public.fn_engineering_health', 'public.fn_real_speed', 'public.fn_real_speed_add',
         'public.fn_learn_daily', 'public.fn_lex_next_check', 'public.fn_lex_register',
         'public.fn_has_perm', 'public.fn_refresh_effective_access',
         'cst.fn_finance_follow', 'cst.fn_last_days_tell', 'ops.fn_approval_tell', 'md.fn_fx_collect', 'md.trg_cur_rate',
         'cst.fn_tower_ports', 'cst.fn_price_offers', 'ops.fn_unit_days'])
       and p.prosrc ~* '\m(current_date|ops\.fn_today)\M' and n.nspname || '.' || p.proname <> 'ops.fn_today'
  loop
    execute regexp_replace(replace(f.text, 'ops.fn_today()', 'public.fn_today()'), '\mcurrent_date\M', 'public.fn_today()', 'gi');
  end loop;
end $$;
drop function ops.fn_today();
select public.fn_app_change_note('Customs', 'Customs rules, permits, work roles and OPEN STEPS count the days by the day in the country of the organization.');
