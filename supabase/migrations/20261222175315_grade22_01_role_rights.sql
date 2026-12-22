-- Rights inside one organization. Until now every active person of an organization could write in these tables:
--   1. a person without any work in the organization (no department, function or step) only reads;
--   2. deleting a whole record, and the organization's own identity and document types, is for its managers.
-- Nobody gets a new right: the policies are restrictive, on top of the ones that keep organizations apart.
set local lock_timeout = '3s';

create function public.fn_has_work() returns boolean language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  select coalesce(public.is_platform_admin(), false)
    or coalesce(public.me_role() in ('logistics_manager', 'stakeholder_admin', 'logistics_director'), false)
    or exists (select 1 from public.user_departments d where d.user_id = public.fn_me())
    or exists (select 1 from public.users u where u.id = public.fn_me() and u.is_active and (u.department_id is not null or cardinality(u.function_ids) > 0))
    or exists (select 1 from public.shipment_steps s where s.assigned_to = public.fn_me()) $$;
comment on function public.fn_has_work() is 'True when the signed-in person has work in the organization: a manager, or somebody with a department, a function or a step';

create function public.fn_is_manager() returns boolean language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  select coalesce(public.is_platform_admin(), false)
    or coalesce(public.me_role() in ('logistics_manager', 'stakeholder_admin', 'logistics_director'), false) $$;
comment on function public.fn_is_manager() is 'True for a Logistics Manager, an External Admin, a Logistics Director and the platform. Which organization is decided by the other policies';
revoke all on function public.fn_has_work(), public.fn_is_manager() from public, anon;
grant execute on function public.fn_has_work(), public.fn_is_manager() to authenticated, service_role;

do $$
declare t text;
begin
  -- 1. writing is work
  foreach t in array array['public.shipments', 'public.shipment_steps', 'public.shipment_step_data', 'public.documents', 'public.quotations',
    'public.rate_comparisons', 'public.bl_checks', 'public.tool_runs', 'public.items', 'ops.leg', 'ops.milestone', 'ops.charge',
    'ops.commercial_invoice', 'ops.commercial_invoice_line', 'ops.consignment_unit', 'ops.shipment_cargo', 'ops.shipment_line',
    'ops.shipment_reference', 'cst.acid', 'cst.declaration', 'cst.declaration_line', 'cst.declaration_line_invoice', 'cst.declaration_tax',
    'intel.watchlist'] loop
    execute format('create policy "work: add" on %s as restrictive for insert to authenticated with check ((select public.fn_has_work()))', t);
    execute format('create policy "work: change" on %s as restrictive for update to authenticated using ((select public.fn_has_work()))', t);
    execute format('create policy "work: remove" on %s as restrictive for delete to authenticated using ((select public.fn_has_work()))', t);
  end loop;
  -- 2. removing a whole record is for managers. Lines are not in this list: saving an invoice or a declaration replaces them.
  foreach t in array array['public.shipment_step_data', 'public.quotations', 'public.rate_comparisons', 'public.bl_checks', 'public.tool_runs',
    'public.items', 'ops.leg', 'ops.milestone', 'ops.charge', 'ops.commercial_invoice', 'ops.consignment_unit', 'ops.shipment_cargo',
    'ops.shipment_line', 'ops.shipment_reference', 'cst.acid', 'cst.declaration'] loop
    execute format('create policy "managers: remove" on %s as restrictive for delete to authenticated using ((select public.fn_is_manager()))', t);
  end loop;
  -- the list of document types, and the organization's own tax and register numbers and addresses. Partners' numbers and
  -- addresses stay with whoever may edit partners.
  execute 'create policy "managers: add" on public.document_types as restrictive for insert to authenticated with check ((select public.fn_is_manager()))';
  execute 'create policy "managers: change" on public.document_types as restrictive for update to authenticated using ((select public.fn_is_manager()))';
  execute 'create policy "managers: remove" on public.document_types as restrictive for delete to authenticated using ((select public.fn_is_manager()))';
  foreach t in array array['core.org_identifiers', 'core.org_locations'] loop
    execute format('create policy "managers: add own" on %s as restrictive for insert to authenticated with check ((select public.fn_is_manager()) or core.tenant_of(org_uid) is distinct from (select public.current_tenant_id()))', t);
    execute format('create policy "managers: change own" on %s as restrictive for update to authenticated using ((select public.fn_is_manager()) or core.tenant_of(org_uid) is distinct from (select public.current_tenant_id()))', t);
    execute format('create policy "managers: remove own" on %s as restrictive for delete to authenticated using ((select public.fn_is_manager()) or core.tenant_of(org_uid) is distinct from (select public.current_tenant_id()))', t);
  end loop;
end $$;

-- 3. The process builder is for the platform only (owner rule of 21 Dec 2026). These functions run with the rights of their
-- owner, so the policies on the tables did not stop them. can_edit_template() guards fn_reorder_phases, fn_reorder_steps
-- and fn_save_step_form.
create or replace function public.can_edit_template(p_template uuid) returns boolean language sql stable security definer set search_path = public as $$
  select public.is_platform_admin() or coalesce(public.fn_can_build_processes(), false) and exists (
    select 1 from public.templates t where t.id = p_template and t.tenant_id = public.current_tenant_id()) $$;

CREATE OR REPLACE FUNCTION public.fn_unassign_step(p_assignment uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare t uuid;
begin
  if not public.fn_can_build_processes() then raise exception 'Only a Portal Admin can change a process'; end if;
  select tenant_id into t from public.step_assignments where id = p_assignment;
  if not (public.is_platform_admin() or (public.me_role() = 'logistics_manager' and t = public.current_tenant_id())) then
    raise exception 'Not allowed'; end if;
  delete from public.step_assignments where id = p_assignment;
end $function$;

CREATE OR REPLACE FUNCTION public.fn_assign_step(p_step uuid, p_department uuid, p_function uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare st_tenant uuid; d_company uuid; my uuid := public.current_tenant_id(); aid uuid;
begin
  if not public.fn_can_build_processes() then raise exception 'Only a Portal Admin can change a process'; end if;
  select tenant_id into st_tenant from public.steps where id = p_step;
  if st_tenant is null then raise exception 'Step not found'; end if;
  if not (public.is_platform_admin() or (public.me_role() = 'logistics_manager' and st_tenant = my)) then
    raise exception 'Only the owning logistics manager can assign this step'; end if;
  select company_id into d_company from public.departments where id = p_department;
  if d_company is null then raise exception 'Department not found'; end if;
  if d_company <> st_tenant and not exists (select 1 from public.tenant_stakeholders ts where ts.tenant_id = st_tenant and ts.company_id = d_company) then
    raise exception 'Department must be internal or belong to a linked partner';
  end if;
  if p_function is not null and not exists (select 1 from public.functions where id = p_function and company_id = d_company) then
    raise exception 'That function belongs to another organization'; end if;
  select id into aid from public.step_assignments where step_id = p_step and department_id = p_department and function_id is not distinct from p_function;
  if aid is null then
    insert into public.step_assignments(step_id, tenant_id, department_id, function_id, assigned_by, is_primary)
    values (p_step, st_tenant, p_department, p_function, auth.uid(), true) returning id into aid;
  end if;
  return aid;
end $function$;

-- 4. Starting a shipment is work as well
CREATE OR REPLACE FUNCTION public.fn_shipment_start(p_shipment uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare sh public.shipments;
begin
  select * into sh from public.shipments where id = p_shipment;
  if not found then raise exception 'Shipment not found'; end if;
  if not (public.is_platform_admin() or sh.tenant_id = public.current_tenant_id()) then raise exception 'Not allowed'; end if;
  if not public.fn_has_work() then raise exception 'You have no department, function or step in this organization yet'; end if;
  update public.shipments set created_by = coalesce(created_by, auth.uid()) where id = p_shipment;
  perform public.fn_shipment_run(p_shipment);
end $function$;

CREATE OR REPLACE FUNCTION public.fn_flow_start_manual(p_template uuid, p_reference text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare t public.templates; sid uuid;
begin
  select * into t from public.templates where id = p_template;
  if not (public.is_platform_admin() or t.tenant_id = public.current_tenant_id()) then raise exception 'Not allowed'; end if;
  if not public.fn_has_work() then raise exception 'You have no department, function or step in this organization yet'; end if;
  sid := public.fn_flow_trigger(p_template, 'MANUAL', null, jsonb_build_object('reference', p_reference));
  update public.shipments set created_by = coalesce(created_by, auth.uid()) where id = sid;
  return sid;
end $function$;

-- 5. A switched-off account changes nothing, not even its own profile
CREATE OR REPLACE FUNCTION public.fn_my_profile_save(p_full_name text, p_phone text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v uuid := auth.uid(); c jsonb := public.fn_ctx(); n text := btrim(coalesce(p_full_name, ''));
begin
  if v is null then return jsonb_build_object('ok', false, 'reason', 'Not signed in'); end if;
  if (c->>'int_user') is not null or (c->>'ext') is not null then
    return jsonb_build_object('ok', false, 'reason', 'Stop acting as another user before changing your profile'); end if;
  if length(n) < 2 then return jsonb_build_object('ok', false, 'reason', 'Enter your full name'); end if;
  update public.users set full_name = left(n, 120), phone = nullif(btrim(coalesce(p_phone, '')), '')
   where id = v and is_active and removed_at is null;
  if not found then return jsonb_build_object('ok', false, 'reason', 'This account is switched off'); end if;
  return jsonb_build_object('ok', true);
end $function$;

CREATE OR REPLACE FUNCTION public.fn_password_changed()
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ update public.users set must_change_password = false where id = auth.uid() and is_active and removed_at is null $function$;


select public.fn_app_change_note('Security', 'People without a department, function or step can only read in their organization. Deleting invoices, declarations and other whole records, and changing the organization''s tax numbers and addresses, is for its managers. Only Portal Admins assign process steps and change their order.');
