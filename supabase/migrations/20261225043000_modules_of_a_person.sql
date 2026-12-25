-- Which modules a person uses. The Logistics Manager chooses it for the users of the own organization, the Logistics Director for
-- the users and Logistics Managers of the own organizations, the Portal Super Admin and the Portal Admin alike for every
-- organization. No row = the person uses every module that is on for the organization, as before.
set local lock_timeout = '3s';

create table public.user_module_settings (
  user_id uuid not null references public.users (id) on delete cascade,
  module_code public.module_code not null,
  enabled boolean not null,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  primary key (user_id, module_code)
);
comment on table public.user_module_settings is 'Modules a person may use, chosen by the Logistics Manager, the Logistics Director or a portal admin. No row = allowed.';
comment on column public.user_module_settings.module_code is 'Code of the module, see public.modules.';
comment on column public.user_module_settings.enabled is 'False = the person does not see or use the module, although the organization has it.';
comment on column public.user_module_settings.updated_by is 'Who chose it last.';
alter table public.user_module_settings enable row level security;
revoke all on public.user_module_settings from anon, authenticated;
grant select on public.user_module_settings to authenticated;
grant all on public.user_module_settings to service_role;
create policy "user_module_settings: read own" on public.user_module_settings for select to authenticated
  using ((select public.is_platform_admin()) or user_id = (select public.fn_me()));
select audit.fn_attach('public.user_module_settings');
create trigger zz_cache_key after insert or delete or update or truncate on public.user_module_settings
  for each statement execute function public.tg_cache_bump_key('settings');

-- 1. What is switched off for a person. Portal admins are never limited; jobs have no person.
create function public.fn_modules_off_of(p_user uuid) returns uuid[]
language sql stable security definer set search_path to '' as $function$
  select coalesce(array_agg(m.id), '{}'::uuid[])
    from public.user_module_settings s
    join public.users u on u.id = s.user_id and u.portal_role not in ('super_admin', 'portal_admin')
    join public.modules m on m.code = s.module_code
   where s.user_id = p_user and not s.enabled
$function$;
create function public.fn_my_modules_off() returns uuid[]
language sql stable security definer set search_path to '' as $function$
  select public.fn_modules_off_of(public.fn_me())
$function$;
-- The compliance modules are built on Customs: without it they are off too.
create function public.fn_my_module_off(p_code text) returns boolean
language sql stable security definer set search_path to '' as $function$
  select exists (select 1 from public.modules m
                  where m.id = any(public.fn_my_modules_off())
                    and (m.code::text = upper(p_code)
                         or (m.code::text = 'CST' and exists (select 1 from public.modules c where c.code::text = upper(p_code) and c.family::text = 'COMPLIANCE'))))
$function$;
create function public.fn_shipment_module_off(p_shipment uuid) returns boolean
language sql stable security definer set search_path to '' as $function$
  select exists (select 1 from public.shipments s where s.id = p_shipment and s.module_id = any(public.fn_my_modules_off()))
$function$;
create function public.fn_step_module_off(p_shipment_step uuid) returns boolean
language sql stable security definer set search_path to '' as $function$
  select exists (select 1 from public.shipment_steps ss where ss.id = p_shipment_step and public.fn_shipment_module_off(ss.shipment_id))
$function$;
-- Stops a page or a change when every module it belongs to is off for the person.
create function public.fn_need_module(variadic p_codes text[]) returns void
language plpgsql stable security definer set search_path to '' as $function$
begin
  if not exists (select 1 from unnest(p_codes) c where not public.fn_my_module_off(c)) then
    raise exception 'This module is switched off for you. Your Logistics Manager can switch it on.' using errcode = '42501';
  end if;
end $function$;

-- 2. Who chooses for whom
create function public.fn_can_set_user_modules(p_user uuid) returns boolean
language sql stable security definer set search_path to '' as $function$
  select coalesce((
    select case
        when u.portal_role in ('super_admin', 'portal_admin') then false
        when public.is_platform_admin() then true
        when public.me_role() = 'logistics_director' then u.portal_role <> 'logistics_director' and u.tenant_id = any(coalesce(public.fn_director_companies(), '{}'::uuid[]))
        when public.me_role() = 'logistics_manager' then u.portal_role in ('stakeholder_admin', 'stakeholder_user') and u.tenant_id = public.current_tenant_id()
        else false end
      from public.users u where u.id = p_user and u.is_active and u.removed_at is null), false)
$function$;

create function public.fn_user_modules_get(p_company uuid default null) returns jsonb
language plpgsql stable security definer set search_path to '' as $function$
declare v_orgs jsonb; v_co uuid;
begin
  if not coalesce(public.is_platform_admin() or public.me_role() in ('logistics_director', 'logistics_manager'), false) then
    return jsonb_build_object('can_edit', false);
  end if;
  with mine as (
    select distinct u.tenant_id from public.users u
     where (public.is_platform_admin() or u.tenant_id = public.current_tenant_id() or u.tenant_id = any(coalesce(public.fn_director_companies(), '{}'::uuid[])))
       and public.fn_can_set_user_modules(u.id))
  select coalesce(jsonb_agg(jsonb_build_object('id', o.organization_id, 'name', o.legal_name_en) order by o.legal_name_en), '[]'::jsonb)
    into v_orgs from mine join core.organizations o on o.organization_id = mine.tenant_id;
  -- the organization asked for, else the own one, else the first
  select (x.o->>'id')::uuid into v_co from jsonb_array_elements(v_orgs) with ordinality x (o, n)
   order by (x.o->>'id')::uuid is not distinct from p_company desc, (x.o->>'id')::uuid is not distinct from public.current_tenant_id() desc, x.n limit 1;
  return jsonb_build_object('can_edit', true, 'organizations', v_orgs, 'organization', v_co,
    -- the four kinds of shipment, and the compliance modules the organization has
    'modules', (select coalesce(jsonb_agg(jsonb_build_object('code', m.code, 'name', m.name, 'family', m.family)
          order by (m.family::text = 'COMPLIANCE'), m.settings_group nulls first, m.sort_order nulls last, m.name), '[]'::jsonb)
        from public.modules m where m.is_active and (m.family::text = 'FLOW' or (m.family::text = 'COMPLIANCE' and public.fn_org_module_on(v_co, m.code::text)))),
    'users', (select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'name', u.full_name, 'role', u.portal_role,
          'off', (select coalesce(jsonb_agg(s.module_code order by s.module_code), '[]'::jsonb) from public.user_module_settings s where s.user_id = u.id and not s.enabled),
          -- modules of which steps are still given to this person by name
          'open', (select coalesce(jsonb_agg(distinct m.code), '[]'::jsonb) from public.shipment_steps ss join public.shipments sh on sh.id = ss.shipment_id
                     join public.modules m on m.id = sh.module_id
                    where ss.assigned_to = u.id and ss.status::text in ('PENDING', 'IN_PROGRESS', 'BLOCKED') and not sh.is_test and sh.status::text not in ('COMPLETED', 'CANCELLED')))
          order by u.full_name), '[]'::jsonb)
        from public.users u where u.tenant_id = v_co and public.fn_can_set_user_modules(u.id)));
end $function$;

create function public.fn_user_module_save(p_user uuid, p_code text, p_on boolean) returns jsonb
language plpgsql security definer set search_path to '' as $function$
declare v_code text := upper(coalesce(p_code, '')); v_co uuid;
begin
  if not public.fn_can_set_user_modules(p_user) then
    raise exception 'You cannot choose the modules of this person' using errcode = '42501';
  end if;
  if p_on is null then raise exception 'On or off is missing'; end if;
  select u.tenant_id into v_co from public.users u where u.id = p_user;
  if not exists (select 1 from public.modules m where m.code::text = v_code and m.is_active and m.family::text in ('FLOW', 'COMPLIANCE')) then
    raise exception 'Unknown module %', v_code;
  end if;
  insert into public.user_module_settings (user_id, module_code, enabled, updated_at, updated_by)
  values (p_user, v_code::public.module_code, p_on, now(), auth.uid())
  on conflict (user_id, module_code) do update set enabled = excluded.enabled, updated_at = now(), updated_by = auth.uid();
  return public.fn_user_modules_get(v_co);
end $function$;

-- 3. The organization's switch alone, for the settings. fn_module_on, which every page and change asks, also asks the person's.
create or replace function public.fn_org_module_on(p_company uuid, p_code text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce((select s.enabled from public.organization_module_settings s
                   where s.organization_id = p_company and s.module_code::text = upper(p_code)), false)
     and (upper(p_code) = 'CST'
          or not exists (select 1 from public.modules m where m.code::text = upper(p_code) and m.family::text = 'COMPLIANCE')
          or coalesce((select s.enabled from public.organization_module_settings s
                       where s.organization_id = p_company and s.module_code = 'CST'), false));
$function$;

create or replace function public.fn_module_on(p_company uuid, p_code text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select public.fn_org_module_on(p_company, p_code) and not public.fn_my_module_off(p_code)
$function$;

create or replace function public.fn_module_save(p_code text, p_on boolean, p_company uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_co uuid := coalesce(p_company, public.current_tenant_id()); v_code text := upper(coalesce(p_code,''));
begin
  if not public.fn_order_entry_can_edit(v_co) then
    raise exception 'Only the Logistics Manager of this organization can switch modules on or off';
  end if;
  if not exists (select 1 from public.modules where code::text = v_code and family::text = 'COMPLIANCE') then
    raise exception 'Unknown compliance module %', v_code;
  end if;
  if p_on and v_code <> 'CST' and not public.fn_org_module_on(v_co, 'CST') then
    raise exception 'Switch on Customs first: the other compliance modules are built on it';
  end if;
  insert into public.organization_module_settings(organization_id, module_code, enabled, updated_at, updated_by)
  values (v_co, v_code::public.module_code, p_on, now(), auth.uid())
  on conflict (organization_id, module_code) do update set enabled = excluded.enabled, updated_at = now(), updated_by = auth.uid();
  if v_code = 'CST' and not p_on then
    update public.organization_module_settings s set enabled = false, updated_at = now(), updated_by = auth.uid()
    from public.modules m where m.code = s.module_code and m.family::text = 'COMPLIANCE'
      and s.organization_id = v_co and s.enabled;
  end if;
  return public.fn_modules_get(v_co);
end $function$;

create or replace function public.fn_modules_get(p_company uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'can_edit', public.fn_order_entry_can_edit(coalesce(p_company, public.current_tenant_id())),
    -- the modules this person may not use, whatever the organization has
    'off', (select coalesce(jsonb_agg(o.code order by o.code), '[]'::jsonb) from public.modules o where o.id = any(public.fn_my_modules_off())),
    'modules', coalesce(jsonb_agg(jsonb_build_object('code', m.code, 'name', m.name, 'family', m.family,
        'enabled', public.fn_org_module_on(coalesce(p_company, public.current_tenant_id()), m.code::text),
        'base', m.code::text = 'CST', 'group', m.settings_group) order by m.settings_group nulls last, m.sort_order nulls last, m.name), '[]'::jsonb))
  from public.modules m
  where m.family::text = 'COMPLIANCE'
    and ((select public.is_platform_admin()) or coalesce(p_company, public.current_tenant_id()) = public.current_tenant_id()
         or coalesce(p_company, public.current_tenant_id()) = any(coalesce(public.fn_director_companies(),'{}'::uuid[])));
$function$;

create or replace function public.can_act_on_shipment_step(p_ss uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (select 1 from public.shipment_steps ss where ss.id = p_ss and not public.fn_shipment_module_off(ss.shipment_id)
                 and (public.can_act_on_step(ss.step_id) or ss.assigned_to = public.fn_me() or public.fn_step_routed_to(ss.id, public.fn_me())
                      or (ss.tenant_id = public.current_tenant_id() and public.me_role() = 'logistics_manager')))
$function$;

create or replace function public.fn_can_view_ss(p_ss uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select public.is_platform_admin() or exists (
    select 1 from public.shipment_steps ss where ss.id = p_ss and not public.fn_shipment_module_off(ss.shipment_id)
      and (public.can_act_on_step(ss.step_id) or ss.assigned_to = public.fn_me() or ss.tenant_id = any(public.mdx_linked_tenants())))
$function$;

create or replace function public.fn_records(p_ss uuid)
 RETURNS TABLE(id uuid, data jsonb, submitted_at timestamp with time zone, submitted_by_name text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ select fr.id, fr.data, fr.submitted_at, u.full_name
   from public.form_records fr left join public.users u on u.id = fr.submitted_by
   join public.shipment_steps ss on ss.id = fr.shipment_step_id
   where fr.shipment_step_id = p_ss and not public.fn_shipment_module_off(ss.shipment_id)
     and (public.is_platform_admin() or ss.tenant_id = public.current_tenant_id() or public.can_act_on_shipment_step(p_ss))
   order by fr.submitted_at desc $function$;

create or replace function public.fn_is_shipment_party(p_shipment uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select public.is_platform_admin()
      or exists (select 1 from shipment_parties sp
                  where sp.shipment_id = public.fn_ship_root(p_shipment) and sp.organization_id = public.current_tenant_id()
                    and not public.fn_shipment_module_off(sp.run_id))
      or exists (select 1 from shipments s where s.id = p_shipment and s.tenant_id = public.current_tenant_id()
                    and not public.fn_shipment_module_off(s.id))
$function$;

create or replace function public.fn_shipments_shared_with_me()
 RETURNS TABLE(shipment_id uuid, reference text, owner_name text, role text, status text, my_run uuid, created_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select s.id, s.reference, c.legal_name_en, sp.role, s.status::text, sp.run_id, s.created_at
    from shipment_parties sp
    join shipments s on s.id = sp.shipment_id
    join core.organizations c on c.organization_id = s.tenant_id
   where sp.organization_id = public.current_tenant_id() and sp.role <> 'owner'
     and not public.fn_shipment_module_off(sp.run_id)
   order by s.created_at desc
$function$;

create or replace function public.fn_shipment_join(p_shipment uuid, p_module text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_root uuid := public.fn_ship_root(p_shipment); sh shipments; v_tpl uuid; v_mod uuid; v_run uuid; v_me uuid := public.current_tenant_id();
begin
  select * into sh from shipments where id = v_root;
  if not found then raise exception 'Shipment not found'; end if;
  if not exists (select 1 from shipment_parties where shipment_id = v_root and organization_id = v_me) then
    raise exception 'Your organization is not a party to this shipment'; end if;
  if exists (select 1 from shipment_parties where shipment_id = v_root and organization_id = v_me and run_id is not null) then
    raise exception 'Your organization already runs its process on this shipment'; end if;
  select id into v_mod from modules where code::text = upper(p_module);
  if v_mod is null then raise exception 'Unknown process %', p_module; end if;
  if v_mod = any(public.fn_my_modules_off()) then raise exception 'This module is switched off for you. Your Logistics Manager can switch it on.'; end if;
  select t.id into v_tpl from templates t
   where t.module_id = v_mod and t.is_active
     and (t.tenant_id = v_me or t.tenant_id = (select o.organization_id from core.organizations o join core.org_role r on r.org_uid = o.org_uid where r.role = 'PLT' and r.active limit 1))
   order by (t.tenant_id = v_me) desc, t.is_default desc, t.created_at
   limit 1;
  if v_tpl is null then raise exception 'No % process is set up yet', upper(p_module); end if;
  perform set_config('app.joining_shipment', 'on', true);
  insert into shipments (tenant_id, template_id, module_id, reference, description, status, created_by,
                         counterparty_id, port_of_loading, port_of_discharge, incoterm, due_at)
  values (v_me, v_tpl, v_mod, sh.reference, sh.description, 'PENDING', auth.uid(),
          sh.tenant_id, sh.port_of_loading, sh.port_of_discharge, sh.incoterm, sh.due_at)
  returning id into v_run;
  perform set_config('app.joining_shipment', 'off', true);
  update shipment_parties set run_id = v_run where shipment_id = v_root and organization_id = v_me;
  perform public.fn_shipment_run(v_run);
  return v_run;
end $function$;

create or replace function public.fn_shipment_start(p_shipment uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare sh public.shipments;
begin
  select * into sh from public.shipments where id = p_shipment;
  if not found then raise exception 'Shipment not found'; end if;
  if public.fn_shipment_module_off(p_shipment) then raise exception 'This module is switched off for you. Your Logistics Manager can switch it on.'; end if;
  if not (public.is_platform_admin() or sh.tenant_id = public.current_tenant_id()) then raise exception 'Not allowed'; end if;
  if not public.fn_has_work() then raise exception 'You have no department, function or step in this organization yet'; end if;
  update public.shipments set created_by = coalesce(created_by, auth.uid()) where id = p_shipment;
  perform public.fn_shipment_run(p_shipment);
end $function$;

create or replace function public.fn_run_guard(p_ship uuid)
 RETURNS shipments
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare sh public.shipments;
begin
  select * into sh from public.shipments where id = p_ship;
  if not found then raise exception 'Shipment not found'; end if;
  if public.fn_shipment_module_off(p_ship) then raise exception 'This module is switched off for you. Your Logistics Manager can switch it on.'; end if;
  if not (public.is_platform_admin() or public.is_company_manager(sh.tenant_id)) then raise exception 'Only a Logistics Manager or Portal Admin can control a run'; end if;
  if sh.flow_status is null then raise exception 'This shipment does not run on a published workflow'; end if;
  return sh;
end $function$;

create or replace function public.fn_flow_runs(p_template uuid)
 RETURNS TABLE(id uuid, reference text, is_test boolean, flow_status text, flow_version integer, created_at timestamp with time zone, done integer, total integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select s.id, s.reference, s.is_test, s.flow_status, s.flow_version, s.created_at,
    (select count(*)::int from public.shipment_flow f where f.shipment_id = s.id and f.status in ('DONE','SKIPPED')),
    (select count(*)::int from public.shipment_flow f where f.shipment_id = s.id)
  from public.shipments s
  where s.template_id = p_template and s.flow_version is not null and not public.fn_shipment_module_off(s.id)
    and exists (select 1 from public.templates t where t.id = p_template and (public.can_manage_templates(t.tenant_id) or t.tenant_id = public.current_tenant_id()))
  order by s.created_at desc limit 25
$function$;

create or replace function public.fn_submit_record(p_ss uuid, p_data jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare ss public.shipment_steps; rid uuid; aid uuid; d jsonb := coalesce(p_data,'{}'::jsonb); f record; n bigint;
  ck text; yp text; rs text;
begin
  select * into ss from public.shipment_steps where id = p_ss;
  if not found then raise exception 'Step not found'; end if;
  if public.fn_shipment_module_off(ss.shipment_id) then raise exception 'This module is switched off for you. Your Logistics Manager can switch it on.'; end if;
  if not (public.is_platform_admin() or public.can_act_on_step(ss.step_id) or coalesce(ss.assigned_to = public.fn_me(), false) or public.fn_step_routed_to(ss.id, public.fn_me())
          or (ss.tenant_id = public.current_tenant_id() and public.me_role() = 'logistics_manager')) then
    raise exception 'This step is not assigned to your department'; end if;
  for f in select field_key, coalesce(options,'{}'::jsonb) o from public.step_form_fields
           where step_id = ss.step_id and field_type::text = 'AUTO_NUMBER' order by position loop
    rs := coalesce(f.o->>'reset','');
    ck := f.field_key || case rs when 'yearly' then '@' || to_char(now(),'YYYY') when 'monthly' then '@' || to_char(now(),'YYYYMM') else '' end;
    insert into public.form_counters(tenant_id, step_id, field_key, last_value)
    values (ss.tenant_id, ss.step_id, ck, greatest(coalesce((f.o->>'start')::bigint, 1), 1))
    on conflict (tenant_id, step_id, field_key) do update set last_value = form_counters.last_value + 1
    returning last_value into n;
    yp := case f.o->>'yr' when 'YYYY' then to_char(now(),'YYYY') when 'YY' then to_char(now(),'YY') when 'YYYYMM' then to_char(now(),'YYYYMM') else '' end;
    d := d || jsonb_build_object(f.field_key,
           coalesce(f.o->>'prefix','') || case when yp <> '' then yp || coalesce(f.o->>'sep','') else '' end
           || lpad(n::text, greatest(coalesce((f.o->>'digits')::int, 1), length(n::text)), '0')
           || coalesce(f.o->>'suffix',''));
  end loop;
  select sa.id into aid from public.step_assignments sa join public.departments dd on dd.id = sa.department_id
    where sa.step_id = ss.step_id
      and (dd.id in (select public.me_departments()) or dd.organization_id = public.current_tenant_id())
    order by (dd.id in (select public.me_departments())) desc limit 1;
  insert into public.form_records(tenant_id, shipment_step_id, step_assignment_id, data, submitted_by)
  values (ss.tenant_id, p_ss, aid, d, auth.uid()) returning id into rid;
  if ss.status::text = 'PENDING' then
    update public.shipment_steps set status = 'IN_PROGRESS', started_at = coalesce(started_at, now()) where id = p_ss;
  end if;
  perform ops.fn_apply_form(ss.shipment_id, d, 'WORKFLOW', ss.step_id);
  return rid;
end $function$;

create or replace function public.fn_set_my_step_status(p_ss uuid, p_status text, p_outcome text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare ss public.shipment_steps; k text; fs text;
begin
  select * into ss from public.shipment_steps where id = p_ss for update;
  if not found then raise exception 'Step not found'; end if;
  if public.fn_shipment_module_off(ss.shipment_id) then raise exception 'This module is switched off for you. Your Logistics Manager can switch it on.'; end if;
  if not (public.is_platform_admin() or public.can_act_on_step(ss.step_id) or coalesce(ss.assigned_to = public.fn_me(), false) or public.fn_step_routed_to(ss.id, public.fn_me())
                           or (ss.tenant_id = public.current_tenant_id() and public.me_role() = 'logistics_manager')) then
    raise exception 'This step is not assigned to you'; end if;
  select flow_status into fs from public.shipments where id = ss.shipment_id;
  if fs in ('PAUSED','CANCELLED') then raise exception 'The workflow for this shipment is %', lower(fs); end if;
  if ss.status::text = 'BLOCKED' then raise exception 'The workflow has not reached this step yet'; end if;
  if ss.status::text = 'SKIPPED' then raise exception 'This step was skipped by the workflow'; end if;
  if p_status not in ('PENDING','IN_PROGRESS','COMPLETED','SKIPPED') then raise exception 'Invalid status'; end if;
  select n.kind into k from public.workflow_nodes n join public.shipments sh on sh.id = ss.shipment_id
  where n.step_id = ss.step_id and n.version = coalesce(sh.flow_version, 0);
  -- only a step outside a workflow is skipped by hand
  if p_status = 'SKIPPED' and k is not null then raise exception 'Invalid status'; end if;
  if k in ('DECISION','APPROVAL') and p_status = 'COMPLETED' and coalesce(p_outcome,'') not in ('YES','NO') then
    raise exception 'Choose % to complete this step', case when k = 'APPROVAL' then 'Approve or Reject' else 'YES or NO' end; end if;
  if k in ('DECISION','APPROVAL') and ss.status::text = 'COMPLETED' and (p_status <> 'COMPLETED' or p_outcome is distinct from ss.outcome) then
    raise exception 'This answer cannot be changed once the workflow has moved on'; end if;
  update public.shipment_steps set status = p_status::step_status,
    outcome = case when k in ('DECISION','APPROVAL') and p_status = 'COMPLETED' then p_outcome else outcome end,
    started_at = case when p_status <> 'PENDING' then coalesce(started_at, now()) else started_at end,
    completed_at = case when p_status = 'COMPLETED' then now() else null end
  where id = p_ss;
end $function$;

create or replace function public.fn_shipment_step_detail(p_ss uuid)
 RETURNS TABLE(shipment_step_id uuid, status text, due_at timestamp with time zone, started_at timestamp with time zone, completed_at timestamp with time zone, notes text, step_id uuid, step_name text, step_description text, phase_name text, process_name text, shipment_reference text, customer_company text, departments text, can_act boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare ss public.shipment_steps; act boolean;
begin
  select * into ss from public.shipment_steps where id = p_ss;
  if not found or public.fn_shipment_module_off(ss.shipment_id) then return; end if;
  act := public.is_platform_admin() or public.can_act_on_step(ss.step_id) or coalesce(ss.assigned_to = public.fn_me(), false) or public.fn_step_routed_to(ss.id, public.fn_me());
  if not (act or ss.tenant_id = public.current_tenant_id()) then return; end if;
  return query
    select ss.id, ss.status::text, ss.due_at, ss.started_at, ss.completed_at, ss.notes,
           st.id, st.name, st.description, ph.name, tp.name, sh.reference, t.legal_name_en,
           coalesce((select string_agg(coalesce(nullif(dt.name, ''), '') || case when dt.organization_id <> ss.tenant_id then ' (' || dtn.legal_name_en || ')' else '' end, ', ')
              from public.step_assignments sa join public.departments dt on dt.id = sa.department_id
              join core.organizations dtn on dtn.organization_id = dt.organization_id where sa.step_id = st.id),
             (select pd.name from public.departments pd where pd.id = public.fn_party_department(ss.tenant_id, st.sender_party::text))),
           act or (ss.tenant_id = public.current_tenant_id() and public.me_role() = 'logistics_manager')
    from public.steps st
    join public.phases ph on ph.id = st.phase_id
    join public.templates tp on tp.id = ph.template_id
    join public.shipments sh on sh.id = ss.shipment_id
    join core.organizations t on t.organization_id = ss.tenant_id
    where st.id = ss.step_id;
end $function$;

create or replace function public.fn_email_can_use_shipment(p_shipment uuid, p_company uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (select 1 from shipments s where s.id = p_shipment and s.tenant_id = p_company and not public.fn_shipment_module_off(s.id)
                   and (s.tenant_id = current_tenant_id()
                        or s.tenant_id = any (coalesce(fn_director_companies(), '{}'::uuid[]))
                        or is_platform_admin()));
$function$;

create or replace function public.fn_email_thread_shipments(p_thread uuid)
 RETURNS TABLE(shipment_id uuid, reference text, description text, status text, module_code text, linked_at timestamp with time zone, linked_by text, is_auto boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not (fn_email_can_see_thread(p_thread) or is_platform_admin()) then raise exception 'not allowed'; end if;
  return query
  select s.id, s.reference, s.description, s.status::text, m.code::text, l.linked_at,
         coalesce(u.full_name, case when l.via_link_id is not null then 'conversation' else l.linked_by_agent_id end),
         l.via_link_id is not null
    from shipment_email_links l
    join shipments s on s.id = l.shipment_id
    left join modules m on m.id = s.module_id
    left join shipment_email_links o on o.id = l.via_link_id
    left join users u on u.id = coalesce(l.linked_by_user_id, o.linked_by_user_id)
   where l.thread_id = p_thread and not public.fn_shipment_module_off(s.id)
   order by l.linked_at desc;
end $function$;

create or replace function public.fn_queue(p_user uuid DEFAULT NULL::uuid)
 RETURNS TABLE(shipment_step_id uuid, status text, due_at timestamp with time zone, started_at timestamp with time zone, completed_at timestamp with time zone, step_id uuid, step_name text, step_description text, phase_name text, process_name text, shipment_id uuid, shipment_reference text, customer_company_id uuid, customer_company text, department_id uuid, department_name text, record_count bigint, has_form boolean, function_id uuid, function_name text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare uid uuid := coalesce(p_user, public.fn_me()); v_off uuid[] := public.fn_modules_off_of(uid);
begin
  if p_user is not null and p_user <> public.fn_me() and not public.is_platform_admin() then
    raise exception 'Only platform admins can act as another user'; end if;
  return query
  select q.a1,q.a2,q.a3,q.a4,q.a5,q.a6,q.a7,q.a8,q.a9,q.a10,q.a11,q.a12,q.a13,q.a14,q.a15,q.a16,q.a17,q.a18,q.a19,q.a20 from (
    select ss.id, ss.status::text, ss.due_at, ss.started_at, ss.completed_at,
           st.id, st.name, st.description, ph.name, tp.name, sh.id, sh.reference, t.organization_id, t.legal_name_en, d.id, d.name,
           (select count(*) from public.form_records fr where fr.shipment_step_id = ss.id),
           exists (select 1 from public.step_form_fields f where f.step_id = st.id),
           sa.function_id, fx.name, ss.created_at
    from public.shipment_steps ss
    join public.steps st on st.id = ss.step_id
    join public.phases ph on ph.id = st.phase_id
    join public.templates tp on tp.id = ph.template_id
    join public.shipments sh on sh.id = ss.shipment_id and not sh.is_test and sh.module_id <> all(v_off)
    join core.organizations t on t.organization_id = ss.tenant_id
    join public.step_assignments sa on sa.step_id = st.id and sa.department_id is not null
    join public.departments d on d.id = sa.department_id
    left join public.functions fx on fx.id = sa.function_id
    join public.users u on u.id = uid and u.is_active
    where ss.status::text not in ('BLOCKED','SKIPPED') and ss.assigned_to is null
      and ((exists (select 1 from public.user_departments ud where ud.user_id = u.id and ud.department_id = d.id)
            and (sa.function_id is null or sa.function_id = any(u.function_ids)))
           or (u.portal_role in ('stakeholder_admin','logistics_manager') and d.organization_id = u.tenant_id))
    union all
    -- steps of a standard process, routed to the shipment company's department for the step's party
    select ss.id, ss.status::text, ss.due_at, ss.started_at, ss.completed_at,
           st.id, st.name, st.description, ph.name, tp.name, sh.id, sh.reference, t.organization_id, t.legal_name_en, pd.id,
           coalesce(pd.name, 'Logistics Manager') ||
             case when st.sender_party::text in ('LSP','VND','CNE','EDF') then ' (for ' ||
               case st.sender_party::text when 'LSP' then coalesce(initcap(lower(st.lsp_role::text)), 'service provider') when 'VND' then 'supplier' when 'CNE' then 'consignee' else 'EDF' end || ')' else '' end,
           (select count(*) from public.form_records fr where fr.shipment_step_id = ss.id),
           exists (select 1 from public.step_form_fields f where f.step_id = st.id),
           null::uuid, null::text, ss.created_at
    from public.shipment_steps ss
    join public.steps st on st.id = ss.step_id
    join public.phases ph on ph.id = st.phase_id
    join public.templates tp on tp.id = ph.template_id
    join public.shipments sh on sh.id = ss.shipment_id and not sh.is_test and sh.module_id <> all(v_off)
    join core.organizations t on t.organization_id = ss.tenant_id
    left join public.departments pd on pd.id = public.fn_party_department(ss.tenant_id, st.sender_party::text)
    where ss.status::text not in ('BLOCKED','SKIPPED') and ss.assigned_to is null
      and public.fn_step_routed_to(ss.id, uid)
    union all
    select ss.id, ss.status::text, ss.due_at, ss.started_at, ss.completed_at,
           st.id, st.name, st.description, ph.name, tp.name, sh.id, sh.reference, t.organization_id, t.legal_name_en, null::uuid, 'Assigned to me'::text,
           (select count(*) from public.form_records fr where fr.shipment_step_id = ss.id),
           exists (select 1 from public.step_form_fields f where f.step_id = st.id),
           null::uuid, null::text, ss.created_at
    from public.shipment_steps ss
    join public.steps st on st.id = ss.step_id
    join public.phases ph on ph.id = st.phase_id
    join public.templates tp on tp.id = ph.template_id
    join public.shipments sh on sh.id = ss.shipment_id and not sh.is_test and sh.module_id <> all(v_off)
    join core.organizations t on t.organization_id = ss.tenant_id
    where ss.assigned_to = uid and ss.status::text not in ('BLOCKED','SKIPPED')
  ) q(a1,a2,a3,a4,a5,a6,a7,a8,a9,a10,a11,a12,a13,a14,a15,a16,a17,a18,a19,a20,created)
  order by (q.a2 = 'COMPLETED'), q.a3 nulls last, q.created;
end $function$;

create or replace function public.fn_my_map(p_company uuid DEFAULT NULL::uuid, p_routes boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_admin boolean := public.is_platform_admin(); v_dir uuid[] := public.fn_director_companies(); v_t uuid := public.current_tenant_id(); r jsonb;
  v_scope uuid[] := case when v_admin then case when p_company is not null then array[p_company] end
    when cardinality(v_dir) > 0 then case when p_company is null then v_dir else array(select unnest(v_dir) intersect select p_company) end
    else array[v_t] end;
  v_off text[] := array(select m.code::text from public.modules m where m.id = any(public.fn_my_modules_off()));
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  -- an organization keeps its sample shipments only until it has a real one with its ports filled in
  with live as materialized (
    select * from ops.fn_map_shipments(v_scope) s where s.module_code <> all(v_off)
  ), sh as (
    select m.* from public.map_shipments m
    where (v_scope is null or m.tenant_id = any(v_scope)) and (m.module_code is null or m.module_code <> all(v_off))
      and not (m.is_sample and exists (select 1 from live where live.tenant_id = m.tenant_id and live.origin_code is not null and live.dest_code is not null))
    union all
    select live.* from live
  ), car as (
    select distinct sh.carrier_key, sh.carrier_kind from sh where sh.carrier_key is not null and sh.carrier_key not like 'EST-%'
  ), pos as (
    select car.carrier_key as key, car.carrier_kind as kind,
      coalesce(md.vessel_name, ad.flight_number, sc.name) as name,
      coalesce(md.call_sign, ad.callsign, sc.ident) as ident,
      coalesce(md.latitude, ad.latitude, sc.lat) as lat, coalesce(md.longitude, ad.longitude, sc.lon) as lon,
      coalesce(md.heading_deg, ad.heading_deg, sc.heading) as heading,
      coalesce(md.speed_knots * 1.852, ad.speed_kmh, sc.speed) as speed_kmh,
      ad.altitude_m,
      coalesce(md.navigation_status, ad.flight_status, sc.state) as nav,
      coalesce(md.departure_port, ad.origin_airport, case when sc.leg = 'B' then sc.dest_code else sc.origin_code end) as from_code,
      coalesce(md.destination_port, ad.destination_airport, case when sc.leg = 'B' then sc.origin_code else sc.dest_code end) as to_code,
      coalesce(md.eta, ad.estimated_arrival, sc.eta) as eta,
      coalesce(md.position_at, ad.position_at, sc.updated_at) as position_at,
      sc.state, sc.leg, sc.progress, sc.route, sc.operator,
      coalesce(md.vessel_type, sc.extra->>'type') as vessel_type,
      coalesce((md.raw_payload->>'sample')::boolean, (ad.raw_payload->>'sample')::boolean, sc.key is not null) as is_sample,
      (select jsonb_agg(jsonb_build_array(tp.latitude, tp.longitude) order by tp.at) from intel.track_points tp
        where tp.record_key = car.carrier_key and tp.at > now() - interval '30 days') as trail
    from car
    left join intel.maritime_data md on car.carrier_kind = 'VESSEL' and md.record_key = car.carrier_key
    left join intel.aviation_data ad on car.carrier_kind = 'FLIGHT' and ad.record_key = car.carrier_key
    left join public.map_sim_carriers sc on sc.key = car.carrier_key
  )
  select jsonb_build_object(
    'is_admin', v_admin or cardinality(v_dir) > 0, 'is_director', not v_admin and cardinality(v_dir) > 0, 'now', now(),
    'shipments', coalesce((select jsonb_agg(jsonb_build_object(
        'id', sh.id, 'organization_id', sh.tenant_id, 'company', co.legal_name_en, 'acid', sh.acid, 'reference', sh.reference, 'shipment_id', sh.shipment_id,
        'direction', sh.direction, 'module', sh.module_code, 'mode', sh.mode, 'status', sh.status, 'status_at', sh.status_at,
        'carrier_key', sh.carrier_key, 'carrier_kind', sh.carrier_kind, 'carrier_name', sh.carrier_name, 'carrier_ident', sh.carrier_ident,
        'voyage', sh.voyage, 'bl_awb', sh.bl_awb, 'containers', to_jsonb(sh.containers),
        'origin_code', sh.origin_code, 'origin', coalesce(po.name, uo.unl_name), 'origin_country', coalesce(po.country_code, uo.cnt_code),
        'dest_code', sh.dest_code, 'dest', coalesce(pd.name, ud.unl_name), 'dest_country', coalesce(pd.country_code, ud.cnt_code),
        'customs', coalesce(pc.name, uc.unl_name), 'customs_code', sh.customs_code, 'place_code', sh.place_code, 'place', coalesce(pp.name, up.unl_name),
        'place_kind', coalesce(pp.kind, case when up.seaport and sh.mode <> 'AIR' then 'PORT' when up.airport then 'AIRPORT' when up.unl_code is not null then 'SITE' end),
        'lat', case when sh.status = 'IN_TRANSIT' and pos.lat is not null then pos.lat else sh.lat end,
        'lon', case when sh.status = 'IN_TRANSIT' and pos.lon is not null then pos.lon else sh.lon end,
        'shipper', sh.shipper, 'consignee', sh.consignee, 'goods', sh.goods, 'hs_code', sh.hs_code,
        'packages', sh.packages, 'gross_kg', sh.gross_kg, 'cbm', sh.cbm, 'incoterm', sh.incoterm,
        'value', sh.value_amount, 'currency', sh.currency, 'etd', sh.etd, 'eta', sh.eta, 'is_sample', sh.is_sample,
        'lsp', pos.operator,
        -- a real shipment under way: the page estimates where it is from its ports and dates
        'ends', case when not sh.is_sample and sh.carrier_key like 'EST-%' then jsonb_build_array(uo.lat, uo.lon, ud.lat, ud.lon) end,
        -- free days and storage at the port of arrival; a sample shows days only, never an amount
        'port', case when sh.direction = 'IMPORT' then case when sh.is_sample
          then case when sh.mode <> 'LAND' and sh.status in ('ARRIVED', 'AT_CUSTOMS', 'CLEARED', 'DELIVERED') then jsonb_build_object('at', least(sh.eta, sh.status_at),
            'out', case when sh.status = 'DELIVERED' then sh.status_at end, 'back', case when sh.status = 'DELIVERED' then sh.status_at end,
            'free', case when sh.mode = 'SEA' then 14 end, 'store_free', 5) end
          else ops.fn_port_days(sh.shipment_id) end end,
        'cx', coalesce(sh.customs, case when sh.is_sample then public.fn_map_sample_customs(sh.direction, sh.status, sh.reference, sh.hs_code, sh.value_amount, sh.currency, sh.mode) end)
      ) order by sh.eta) from sh
      left join core.organizations co on co.organization_id = sh.tenant_id
      left join public.map_places po on po.code = sh.origin_code
      left join public.map_places pd on pd.code = sh.dest_code
      left join public.map_places pc on pc.code = sh.customs_code
      left join public.map_places pp on pp.code = sh.place_code
      left join md.unl uo on uo.unl_code = sh.origin_code
      left join md.unl ud on ud.unl_code = sh.dest_code
      left join md.unl uc on uc.unl_code = sh.customs_code
      left join md.unl up on up.unl_code = sh.place_code
      left join pos on pos.key = sh.carrier_key), '[]'::jsonb),
    'carriers', coalesce((select jsonb_agg(jsonb_build_object(
        'key', pos.key, 'kind', pos.kind, 'name', pos.name, 'ident', pos.ident, 'operator', pos.operator, 'vessel_type', pos.vessel_type,
        'lat', pos.lat, 'lon', pos.lon, 'heading', pos.heading, 'speed_kmh', round(pos.speed_kmh::numeric, 1), 'altitude_m', pos.altitude_m,
        'nav', pos.nav, 'state', pos.state, 'leg', pos.leg, 'progress', pos.progress,
        'from_code', pos.from_code, 'from', pf.name, 'to_code', pos.to_code, 'to', pt.name,
        'eta', pos.eta, 'position_at', pos.position_at, 'route', case when p_routes then pos.route end, 'trail', case when p_routes then pos.trail end, 'is_sample', pos.is_sample))
      from pos left join public.map_places pf on pf.code = pos.from_code left join public.map_places pt on pt.code = pos.to_code
      where pos.lat is not null), '[]'::jsonb),
    'companies', case when v_admin or cardinality(v_dir) > 0 then coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name) order by x.name)
        from (select distinct co.organization_id as id, co.legal_name_en as name from (select tenant_id from public.map_shipments union select s.tenant_id from public.shipments s where not s.is_test and s.status <> 'CANCELLED') m
          join core.organizations co on co.organization_id = m.tenant_id where v_admin or m.tenant_id = any(v_dir)) x), '[]'::jsonb) end
  ) into r;
  return r;
end $function$;

-- 5. The pages and changes of customs refuse a person for whom the module is off, before anything is read.
do $$
declare f record; v_def text; v_new text;
begin
  for f in
    select p.oid, p.proname, case substring(p.proname from '^fn_([a-z]+)_')
        when 'coo' then '''COO''' when 'lcm' then '''LCM''' when 'qiz' then '''QIZ''' when 'tad' then '''TAD'''
        when 'zone' then '''FZN'', ''EZN''' else '''CST''' end as codes
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace join pg_language l on l.oid = p.prolang
     where n.nspname = 'public' and l.lanname = 'plpgsql' and p.proname ~ '^fn_(cst|cmp|custody|rcv|coo|lcm|qiz|zone|tad|export_consumption)_'
       -- these two ask cst.fn_lcm_tenant() first
       and p.proname not in ('fn_lcm_charge_save', 'fn_lcm_charge_reverse')
  loop
    v_def := pg_get_functiondef(f.oid);
    v_new := regexp_replace(v_def, E'\nbegin\n', E'\nbegin\n  perform public.fn_need_module(' || f.codes || E');\n', 'i');
    if v_new = v_def then raise exception 'No place for the check in %', f.proname; end if;
    execute v_new;
  end loop;
end $$;

-- 6. The rows themselves. The list of the person is read once for each question; for nearly everybody it is empty.
create policy "modules of the person" on public.shipments as restrictive for all to authenticated
  using (module_id is null or module_id <> all((select public.fn_my_modules_off())::uuid[]))
  with check (module_id is null or module_id <> all((select public.fn_my_modules_off())::uuid[]));
create policy "modules of the person" on public.templates as restrictive for select to authenticated
  using (module_id is null or module_id <> all((select public.fn_my_modules_off())::uuid[]));
do $$
declare v_t text;
begin
  foreach v_t in array array['public.shipment_steps', 'public.shipment_flow', 'public.shipment_parties', 'public.bl_checks', 'public.tool_runs',
      'public.workflow_events', 'public.workflow_notifications', 'public.workflow_run_edges', 'ops.leg', 'ops.milestone', 'ops.charge',
      'ops.consignment_unit', 'ops.shipment_cargo', 'ops.shipment_line', 'ops.shipment_reference'] loop
    execute format('create policy "modules of the person" on %s as restrictive for select to authenticated
      using (cardinality((select public.fn_my_modules_off())) = 0 or not public.fn_shipment_module_off(shipment_id))', v_t);
  end loop;
  foreach v_t in array array['public.form_records', 'public.documents'] loop
    execute format('create policy "modules of the person" on %s as restrictive for select to authenticated
      using (cardinality((select public.fn_my_modules_off())) = 0 or not public.fn_step_module_off(shipment_step_id))', v_t);
  end loop;
  -- every customs table with rows of an organization
  for v_t in select distinct p.schemaname || '.' || p.tablename from pg_policies p
              where p.schemaname = 'cst' and p.policyname in ('tenant_read', 'tenant_rw') and p.qual <> 'true' loop
    execute format('create policy "modules of the person" on %s as restrictive for select to authenticated
      using (not (select public.fn_my_module_off(''CST'')))', v_t);
  end loop;
end $$;

revoke all on function public.fn_modules_off_of(uuid), public.fn_my_modules_off(), public.fn_my_module_off(text), public.fn_shipment_module_off(uuid),
  public.fn_step_module_off(uuid), public.fn_need_module(text[]), public.fn_can_set_user_modules(uuid), public.fn_user_modules_get(uuid),
  public.fn_user_module_save(uuid, text, boolean), public.fn_org_module_on(uuid, text) from public, anon, authenticated;
grant execute on function public.fn_my_modules_off(), public.fn_my_module_off(text), public.fn_shipment_module_off(uuid),
  public.fn_step_module_off(uuid), public.fn_need_module(text[]), public.fn_user_modules_get(uuid),
  public.fn_user_module_save(uuid, text, boolean) to authenticated, service_role;
grant execute on function public.fn_modules_off_of(uuid), public.fn_can_set_user_modules(uuid), public.fn_org_module_on(uuid, text) to service_role;

insert into public.name_translations (en, kind, source, de, hi, pt, ja, ru, ko) values
  ('USER MODULE SETTINGS', 'dict', 'usermodules', 'MODULEINSTELLUNGEN JE BENUTZER', 'उपयोगकर्ता मॉड्यूल सेटिंग्स', 'DEFINIÇÕES DE MÓDULOS POR UTILIZADOR', 'ユーザー別モジュール設定', 'НАСТРОЙКИ МОДУЛЕЙ ПОЛЬЗОВАТЕЛЕЙ', '사용자별 모듈 설정'),
  ('Choose which modules each user works with. A module that is off disappears for that user: menu, processes, shipments and steps. Nothing is deleted.', 'dict', 'usermodules', 'Wählen Sie, mit welchen Modulen jeder Benutzer arbeitet. Ein ausgeschaltetes Modul verschwindet für diesen Benutzer: Menü, Prozesse, Sendungen und Schritte. Nichts wird gelöscht.', 'चुनें कि हर उपयोगकर्ता किन मॉड्यूल के साथ काम करता है। बंद मॉड्यूल उस उपयोगकर्ता के लिए गायब हो जाता है: मेनू, प्रक्रियाएँ, शिपमेंट और चरण। कुछ भी हटाया नहीं जाता।', 'Escolha com que módulos cada utilizador trabalha. Um módulo desligado desaparece para esse utilizador: menu, processos, envios e etapas. Nada é eliminado.', '各ユーザーが使うモジュールを選びます。オフのモジュールは、そのユーザーのメニュー、プロセス、出荷、ステップに表示されなくなります。何も削除されません。', 'Выберите, с какими модулями работает каждый пользователь. Выключенный модуль исчезает для этого пользователя: меню, процессы, отправки и шаги. Ничего не удаляется.', '각 사용자가 사용할 모듈을 선택하세요. 꺼진 모듈은 해당 사용자에게 메뉴, 프로세스, 선적, 단계에서 보이지 않습니다. 아무것도 삭제되지 않습니다.'),
  ('ALL MODULES', 'dict', 'usermodules', 'ALLE MODULE', 'सभी मॉड्यूल', 'TODOS OS MÓDULOS', 'すべてのモジュール', 'ВСЕ МОДУЛИ', '모든 모듈'),
  ('NO USERS YET', 'dict', 'usermodules', 'NOCH KEINE BENUTZER', 'अभी कोई उपयोगकर्ता नहीं', 'AINDA NÃO HÁ UTILIZADORES', 'ユーザーはまだいません', 'ПОЛЬЗОВАТЕЛЕЙ ПОКА НЕТ', '아직 사용자가 없습니다'),
  ('Saved. Steps of this module are still assigned to this person.', 'dict', 'usermodules', 'Gespeichert. Dieser Person sind noch Schritte dieses Moduls zugewiesen.', 'सहेजा गया। इस मॉड्यूल के चरण अब भी इस व्यक्ति को सौंपे हुए हैं।', 'Guardado. Ainda há etapas deste módulo atribuídas a esta pessoa.', '保存しました。このモジュールのステップがまだこの人に割り当てられています。', 'Сохранено. Этому человеку всё ещё назначены шаги этого модуля.', '저장했습니다. 이 모듈의 단계가 아직 이 사람에게 배정되어 있습니다.'),
  ('This module is switched off for you. Your Logistics Manager can switch it on.', 'dict', 'usermodules', 'Dieses Modul ist für Sie ausgeschaltet. Ihr Logistikleiter kann es einschalten.', 'यह मॉड्यूल आपके लिए बंद है। आपके लॉजिस्टिक्स मैनेजर इसे चालू कर सकते हैं।', 'Este módulo está desligado para si. O seu gestor de logística pode ligá-lo.', 'このモジュールはあなたにはオフになっています。物流マネージャーがオンにできます。', 'Этот модуль для вас выключен. Его может включить ваш менеджер по логистике.', '이 모듈은 귀하에게 꺼져 있습니다. 물류 관리자가 켤 수 있습니다.'),
  ('You cannot choose the modules of this person', 'dict', 'usermodules', 'Sie können die Module dieser Person nicht wählen', 'आप इस व्यक्ति के मॉड्यूल नहीं चुन सकते', 'Não pode escolher os módulos desta pessoa', 'この人のモジュールは選べません', 'Вы не можете выбирать модули этого человека', '이 사람의 모듈을 선택할 수 없습니다')
on conflict do nothing;

select public.fn_app_change_note('Settings', 'New card USER MODULE SETTINGS on the page /settings: for each person, which modules they use (FOU, FIN, LOU, LIN, and Customs with the compliance modules the organization has). A Logistics Manager chooses for the users of the own organization, a Logistics Director for the users and Logistics Managers of the own organizations, a Portal Super Admin and a Portal Admin for the users of every organization. A module that is off disappears for that person: menu, processes, shipments, steps and customs pages. Until somebody changes it, everybody uses every module of the organization.');
