set local lock_timeout = '3s';

-- "Today" in a record is the day in the country of the organization (docs/adr/0082). The database counted its days in world time,
-- so between midnight and 02:00 in Cairo it still had yesterday: a day typed as today was refused as "in the future".
-- The own time zone of a person does not count here, because it only changes how a date is shown. Without a person (the nightly
-- jobs) and without a known zone it is the day in world time, as before.
create or replace function public.fn_today() returns date
language plpgsql stable security definer set search_path to '' as $$
declare v_me text := auth.uid()::text; v_kept text; v_zone text; v_day date := current_date;
begin
  if v_me is null then return v_day; end if;
  -- asked for every row of a list, so the answer is kept for this person in this transaction
  v_kept := current_setting('app.today', true);
  if v_kept like v_me || ' ' || extract(epoch from now()) || ' %' then return right(v_kept, 10)::date; end if;
  select nullif(btrim(split_part(m.time_zone, ',', 1)), '') into v_zone
    from public.users u join core.organizations o on o.organization_id = u.tenant_id join md.cnt m on m.cnt_code = o.country_code
   where u.id = v_me::uuid;
  if v_zone is not null then
    begin v_day := (now() at time zone v_zone)::date; exception when invalid_parameter_value then null; end;
  end if;
  perform set_config('app.today', concat_ws(' ', v_me, extract(epoch from now()), to_char(v_day, 'YYYY-MM-DD')), true);
  return v_day;
end $$;
comment on function public.fn_today() is 'Today in the country of the organization of the signed-in person. Use it instead of current_date.';
revoke all on function public.fn_today() from public, anon;
grant execute on function public.fn_today() to authenticated, service_role;

-- Every function that a person calls now asks it. The others stay: measurements and nightly jobs, the days in a port and what they
-- cost, exchange rates, and roles given by the system.
do $$
declare f record;
begin
  for f in
    select p.oid, pg_get_functiondef(p.oid) as text
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('core', 'cst', 'goods_services', 'md', 'ops', 'public') and p.prokind = 'f'
       and n.nspname || '.' || p.proname <> all (array[
         'public.fn_today', 'public.fn_data_quality_measure', 'public.fn_engineering_health', 'public.fn_real_speed', 'public.fn_real_speed_add',
         'public.fn_learn_daily', 'public.fn_lex_next_check', 'public.fn_lex_register',
         'public.fn_has_perm', 'public.fn_refresh_effective_access',
         'cst.fn_finance_follow', 'cst.fn_last_days_tell', 'ops.fn_approval_tell', 'md.fn_fx_collect', 'md.trg_cur_rate',
         'cst.fn_tower_ports', 'cst.fn_price_offers', 'goods_services.fn_lcm_days_book', 'ops.fn_unit_days'])
  loop
    if f.text ~* '\mcurrent_date\M' then
      execute regexp_replace(f.text, '\mcurrent_date\M', 'public.fn_today()', 'gi');
    end if;
  end loop;
end $$;

-- the day that is filled in when nobody types one
alter table ops.work_role_grant alter column first_day set default public.fn_today();
alter table md.office_list alter column read_on set default public.fn_today();
alter table cst.reg_check alter column read_on set default public.fn_today();
alter table cst.customs_file_event alter column happened_on set default public.fn_today();
alter table cst.file_move alter column happened_on set default public.fn_today();

select public.fn_app_change_note('Settings', 'Today, as a record has it, is the day in the country of the organization, on the pages and in the database. Between midnight and 02:00 in Cairo a day typed as today was refused as lying in the future, and a hand-over of approvals that starts today began only at 02:00. The days in a port and what they cost are counted as before.');
