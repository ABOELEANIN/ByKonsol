-- "Today" in a record is the day in the country of the organization: docs/adr/0091, public.fn_today(). The functions of customs,
-- permits, work roles and open steps that came after that change ask it too. Measurements and nightly jobs stay as they are.
set local lock_timeout = '3s';
do $$
declare f record;
begin
  -- where public.fn_today() comes later, its own migration changes these functions
  if to_regprocedure('public.fn_today()') is null then return; end if;
  for f in
    select pg_get_functiondef(p.oid) as text
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname || '.' || p.proname = any (array[
         'cst.fn_rule_review', 'cst.fn_rule_facts', 'cst.fn_line_approvals', 'public.fn_work_roles',
         'public.fn_open_steps', 'public.fn_permit_home', 'public.fn_permit_use'])
       and p.prosrc ~* '\mcurrent_date\M'
  loop
    execute regexp_replace(f.text, '\mcurrent_date\M', 'public.fn_today()', 'gi');
  end loop;
end $$;
select public.fn_app_change_note('Customs', 'Customs rules, permits, work roles and OPEN STEPS count the days by the day in the country of the organization.');
