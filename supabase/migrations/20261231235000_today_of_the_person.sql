-- "Not in the future" means the day of the person who writes (docs/adr/0081). The database counts its days in world time, so between
-- midnight and 02:00 in Cairo it refused the day that had just begun.
set local lock_timeout = '3s';

create or replace function ops.fn_today() returns date language sql stable security definer set search_path = '' as $function$
  -- never before the day of world time: rows that the database dates by itself carry that day
  select greatest(current_date, (now() at time zone (
    select coalesce(nullif(u.time_zone, ''), c.zone)
      from public.users u
      left join core.organizations o on o.organization_id = u.tenant_id
      left join lateral (select nullif(btrim(split_part(m.time_zone, ',', 1)), '') as zone from md.cnt m where m.cnt_code = o.country_code limit 1) c on true
     where u.id = (select auth.uid())))::date)
$function$;
comment on function ops.fn_today() is 'The newest day that is not in the future for the person who asks: the day in the own time zone, else in that of the country of the organization, and never before the day of world time.';
revoke all on function ops.fn_today() from public, anon;
grant execute on function ops.fn_today() to authenticated, service_role;

do $do$
declare
  r record; d text; v_done int := 0;
  v_names text[] := array['cst.fn_day', 'public.fn_bill_save', 'public.fn_cst_place_save', 'public.fn_declaration_correction', 'public.fn_fx_entry_step',
    'public.fn_office_list_save', 'public.fn_rcv_departure_save', 'public.fn_rcv_extension_save', 'public.fn_rcv_rejection_save', 'public.fn_reg_check_save',
    'public.fn_rgm_save', 'public.fn_stock_open', 'public.fn_tad_machine_move', 'public.fn_tad_machine_save', 'public.fn_tad_payment_save',
    'public.fn_tad_report', 'public.fn_zone_permit_save', 'public.fn_zone_period_save', 'public.fn_line_step_save', 'ops.fn_order_approval_keep'];
begin
  -- where public.fn_today() is already there (docs/adr/0091), 20270101140000 puts it into these functions
  if to_regprocedure('public.fn_today()') is not null then return; end if;
  for r in select p.oid, x.name from unnest(v_names) x(name) join pg_proc p on p.oid = x.name::regproc loop
    d := pg_get_functiondef(r.oid);
    -- only the line that refuses the future, and the day that is taken when none was typed
    d := regexp_replace(d, '(> (?:greatest\()?)current_date(?=[^\n]*(?:in the future|it is over|day it happened))', '\1ops.fn_today()', 'g');
    if d not like '%ops.fn_today()%' then raise exception '%: the check was not found', r.name; end if;
    if r.name = 'cst.fn_day' then d := replace(d, '::date, current_date)', '::date, ops.fn_today())'); end if;
    execute d;
    v_done := v_done + 1;
  end loop;
  if v_done <> cardinality(v_names) then raise exception '% of % functions were found', v_done, cardinality(v_names); end if;
end $do$;

select public.fn_app_change_note('Dates', 'A day counts as "in the future" by the time zone of the person who types it. Between midnight and 02:00 in Cairo the app refused the new day for orders, stock, permits, payments and customs records.');
