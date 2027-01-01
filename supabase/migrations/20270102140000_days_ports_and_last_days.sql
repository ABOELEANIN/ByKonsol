set local lock_timeout = '3s';
-- Parts that were left out of the releases before (docs/adr/0115): days of a trade capacity, the ports of the new export system and the last days of an authority on a page, and bonded goods in the yearly report.

-- ---------- first and last day of a trade capacity ----------
create table core.capacity_period (
  organization_id uuid not null references core.company_profile (organization_id) on delete cascade,
  code text not null references core.trade_capacity (code) on update cascade,
  starts_on date, ends_on date,
  primary key (organization_id, code),
  check (ends_on >= starts_on), check (starts_on is not null or ends_on is not null)
);
comment on table core.capacity_period is '[Days of trade capacities|Organizations|code|starts_on, ends_on] First and last day of a trade capacity of an organization. Without a row it counts without an end.';
comment on column core.capacity_period.starts_on is 'The first day it counts; empty = always did';
comment on column core.capacity_period.ends_on is 'The last day it counts; empty = no end';
create index capacity_period_code_idx on core.capacity_period (code);
alter table core.capacity_period enable row level security;
revoke all on core.capacity_period from public, anon, authenticated;
grant select on core.capacity_period to service_role;
create policy admin_read on core.capacity_period for select to authenticated using ((select public.is_platform_admin()));
select audit.fn_attach('core.capacity_period'::regclass);

create or replace function core.fn_capacities_for(p_company uuid, p_flow text) returns text[]
language sql stable security definer set search_path to '' as $function$
  select array(select t.code from core.company_profile c join core.trade_capacity t on t.code = any (c.trade_capacities) where c.organization_id = p_company and t.is_active
    and t.way in ('BOTH', case p_flow when 'FIN' then 'IN' when 'FOU' then 'OUT' end) and p_flow in ('FIN', 'FOU')
    and not exists (select 1 from core.capacity_period d where d.organization_id = p_company and d.code = t.code and (d.starts_on > public.fn_today() or d.ends_on < public.fn_today())) order by t.sort)
$function$;

create or replace function public.fn_shipment_capacity(p_shipment uuid) returns jsonb
language sql stable security definer set search_path to '' as $function$
  select jsonb_build_object('may', x.may, 'code', s.trade_capacity,
    'choices', (select coalesce(jsonb_agg(t.code order by t.sort), '[]') from core.trade_capacity t where t.is_active and t.way in ('BOTH', f.way)
      -- an organization that chose none yet can take any; one whose capacities are all over can take none
      and (t.code = s.trade_capacity or t.code = any (core.fn_capacities_for(s.tenant_id, x.flow)) or not exists (select 1 from core.company_profile c join core.trade_capacity o on o.code = any (c.trade_capacities) where c.organization_id = s.tenant_id and o.is_active and o.way in ('BOTH', f.way)))),
    'registers', (select coalesce(jsonb_agg(jsonb_build_object('register', r, 'until', w.until) order by r), '[]') from core.trade_capacity t cross join lateral unnest(t.registers) r
        left join core.company_profile c on c.organization_id = s.tenant_id
        cross join lateral (select case r when 'IMPORTERS' then c.importers_no else c.exporters_no end as no, case r when 'IMPORTERS' then c.importers_until else c.exporters_until end as until) w
      where t.code = s.trade_capacity and x.may and r = case x.flow when 'FIN' then 'IMPORTERS' else 'EXPORTERS' end and (w.no is null or w.until < public.fn_today())))
  from (select y.plan ->> 'module' as flow, (y.plan ->> 'may')::boolean as may from (select public.fn_shipment_plan(p_shipment) as plan) y) x join public.shipments s on s.id = p_shipment
    cross join lateral (select case x.flow when 'FIN' then 'IN' else 'OUT' end as way) f
  where x.flow in ('FIN', 'FOU')
$function$;

create or replace function public.fn_company_profile_get(p_company uuid default null::uuid) returns jsonb
language sql stable security definer set search_path to '' as $function$
  select jsonb_build_object('egypt', o.country_code = 'EG', 'org_type', o.org_type, 'regime', o.operating_regime, 'zone', o.zone_name, 'licence', o.zone_licence_no,
    'legal_structure', c.legal_structure, 'legal_structure_other', c.legal_structure_other, 'capacities', coalesce(to_jsonb(c.trade_capacities), '[]'),
    'capacity_days', (select coalesce(jsonb_object_agg(d.code, jsonb_build_object('from', coalesce(d.starts_on::text, ''), 'to', coalesce(d.ends_on::text, '')) order by d.code), '{}') from core.capacity_period d where d.organization_id = o.organization_id),
    'importers_no', c.importers_no, 'importers_until', c.importers_until, 'exporters_no', c.exporters_no, 'exporters_until', c.exporters_until)
  from core.organizations o left join core.company_profile c on c.organization_id = o.organization_id
  where o.organization_id = coalesce(p_company, public.current_tenant_id()) and public.fn_order_entry_can_edit(o.organization_id)
$function$;

-- the days of the chosen capacities; a capacity that is no longer chosen loses its days
create function core.fn_capacity_days_put(p_company uuid, p_days jsonb) returns void
language plpgsql security definer set search_path to '' as $function$
declare v_has text[] := (select c.trade_capacities from core.company_profile c where c.organization_id = p_company);
begin
  if p_days is not null and jsonb_typeof(p_days) = 'object' then
    if exists (select 1 from jsonb_each(p_days) d where nullif(d.value ->> 'to', '')::date < nullif(d.value ->> 'from', '')::date) then raise exception 'The last day is before the first day'; end if;
    delete from core.capacity_period p where p.organization_id = p_company and (coalesce(p_days -> p.code ->> 'from', '') || coalesce(p_days -> p.code ->> 'to', '')) = '';
    insert into core.capacity_period as p (organization_id, code, starts_on, ends_on)
      select p_company, d.key, nullif(d.value ->> 'from', '')::date, nullif(d.value ->> 'to', '')::date from jsonb_each(p_days) d
        where d.key = any (v_has) and coalesce(nullif(d.value ->> 'from', ''), nullif(d.value ->> 'to', '')) is not null
      on conflict (organization_id, code) do update set starts_on = excluded.starts_on, ends_on = excluded.ends_on where (p.starts_on, p.ends_on) is distinct from (excluded.starts_on, excluded.ends_on);
  end if;
  delete from core.capacity_period p where p.organization_id = p_company and p.code <> all (v_has);
end $function$;

create or replace function public.fn_company_profile_save(p_company uuid default null::uuid, p jsonb default null::jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $function$
declare v_co uuid := coalesce(p_company, public.current_tenant_id()); v_type text := nullif(p ->> 'org_type', ''); v_caps text;
begin
  if not public.fn_order_entry_can_edit(v_co) then raise exception 'Only the Logistics Manager of this organization can change this'; end if;
  if jsonb_typeof(p) is distinct from 'object' then raise exception 'Nothing to save'; end if;
  v_caps := (select string_agg(x, ' ') from jsonb_array_elements_text(case when jsonb_typeof(p -> 'capacities') = 'array' then p -> 'capacities' else '[]' end) x);
  -- a type that is not offered at registration, such as a bank, stays as it is
  perform core.fn_profile_ok(case when v_type is distinct from (select o.org_type from core.organizations o where o.organization_id = v_co) then v_type end, p ->> 'legal_structure', v_caps);
  if nullif(p ->> 'regime', '') is not null then perform public.fn_operating_regime_save(v_co, p ->> 'regime', p ->> 'zone', p ->> 'licence'); end if;
  update core.organizations o set org_type = v_type, updated_at = now() where o.organization_id = v_co and o.org_type is distinct from v_type and v_type is not null;
  perform core.fn_legal_structure_put(v_co, p);
  update core.company_profile c set trade_capacities = array(select t.code from core.trade_capacity t where t.code = any (string_to_array(v_caps, ' ')) order by t.sort),
      importers_no = nullif(btrim(p ->> 'importers_no'), ''), importers_until = nullif(p ->> 'importers_until', '')::date, exporters_no = nullif(btrim(p ->> 'exporters_no'), ''), exporters_until = nullif(p ->> 'exporters_until', '')::date,
      updated_at = now(), updated_by = auth.uid() where c.organization_id = v_co;
  perform core.fn_capacity_days_put(v_co, p -> 'capacity_days');
  return public.fn_modules_get(v_co);
end $function$;

-- ---------- the ports of the new export system ----------
create function public.fn_export_ports() returns jsonb
language sql stable security definer set search_path to '' as $function$
  select jsonb_build_object('super', coalesce(public.is_super_admin(), false), 'ports', (select coalesce(jsonb_agg(jsonb_build_object('code', p.unl_code, 'name', u.unl_name, 'since', p.since) order by p.since, p.unl_code), '[]') from cst.export_system_port p left join md.unl u on u.unl_code = p.unl_code))
    where auth.uid() is not null and (public.is_super_admin() or ops.fn_may('SHIPMENTS|DUTY', 'SEE') and public.fn_module_on(public.current_tenant_id(), 'CST') and not public.fn_my_module_off('CST'))
$function$;

create function public.fn_export_port_save(p_port text, p_since date) returns void
language plpgsql security definer set search_path to '' as $function$
begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'Only the Portal Super Admin can change this' using errcode = '42501'; end if;
  if p_since is null then
    delete from cst.export_system_port p where p.unl_code = p_port;
    if not found then raise exception 'This line was not found'; end if;
  else
    if p_port is null or not exists (select 1 from md.unl u where u.unl_code = p_port and u.cnt_code = 'EG' and (u.seaport or u.airport or u.dryport)) then raise exception 'Choose a port of Egypt from the list'; end if;
    if p_since > public.fn_today() then raise exception 'Enter the port on the day the system starts there'; end if;
    insert into cst.export_system_port as p (unl_code, since) values (p_port, p_since) on conflict (unl_code) do update set since = excluded.since where p.since <> excluded.since;
  end if;
  -- the open customs files of exports from this port get the papers, or lose those nobody wrote on
  perform cst.fn_port_steps(f.id) from cst.customs_file f join public.shipments s on s.id = f.shipment_id where f.closed_at is null and left(s.port_of_loading, 5) = p_port;
end $function$;

-- ---------- the last days of an authority ----------
create function public.fn_authority_day_list() returns jsonb
language sql stable security definer set search_path to '' as $function$
  select coalesce(jsonb_agg(jsonb_build_object('authority', d.authority, 'kind', d.kind, 'days', d.days, 'food', d.food_days, 'source', d.source) order by d.authority, d.kind), '[]')
    from cst.authority_day d where auth.uid() is not null and (public.is_super_admin() or ops.fn_may('SHIPMENTS|DUTY', 'SEE') and public.fn_module_on(public.current_tenant_id(), 'CST') and not public.fn_my_module_off('CST'))
$function$;

create function public.fn_authority_day_save(p jsonb) returns void
language plpgsql security definer set search_path to '' as $function$
declare v_days text := btrim(p ->> 'days'); v_food text := nullif(btrim(p ->> 'food'), ''); v_source text := nullif(btrim(p ->> 'source'), '');
begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'Only the Portal Super Admin can change this' using errcode = '42501'; end if;
  if v_days is null or v_days !~ '^[0-9]{1,4}$' or v_days::integer = 0 or v_food is not null and (v_food !~ '^[0-9]{1,4}$' or v_food::integer = 0) then raise exception 'Enter a whole number of days'; end if;
  if v_source is null then raise exception 'Enter the source'; end if;
  insert into cst.authority_day as d (authority, kind, days, food_days, source) values (p ->> 'authority', p ->> 'kind', v_days::smallint, v_food::smallint, left(v_source, 500))
    on conflict (authority, kind) do update set days = excluded.days, food_days = excluded.food_days, source = excluded.source;
end $function$;

-- ---------- goods of a bonded warehouse are under customs, also in the yearly report ----------
create or replace function cst.fn_lot_regime(p_regime text) returns text
language sql immutable set search_path to '' as $function$
  select case p_regime when 'TEMPORARY_ADMISSION' then 'TEMP_ADMISSION' when 'DRAWBACK' then 'DRAWBACK' when 'FREE_ZONE' then 'FREE_ZONE' when 'ECONOMIC_ZONE' then 'ECONOMIC_ZONE' when 'BONDED' then 'BONDED' else 'HOME_USE' end
$function$;

revoke all on function core.fn_capacity_days_put(uuid, jsonb), public.fn_export_ports(), public.fn_export_port_save(text, date), public.fn_authority_day_list(), public.fn_authority_day_save(jsonb) from public, anon, authenticated;
grant execute on function public.fn_export_ports(), public.fn_export_port_save(text, date), public.fn_authority_day_list(), public.fn_authority_day_save(jsonb) to authenticated, service_role;
select public.fn_app_change_note('Customs', 'A trade capacity of an organization has a first and a last day in COMPANY PROFILE; a new shipment is offered only capacities that count today. The Portal Super Admin adds ports of the new export system on CUSTOMS OFFICES and changes the last days of GOEIC and NTRA on GOEIC AND NTRA. Goods of a bonded warehouse stand under customs in the yearly report.');
