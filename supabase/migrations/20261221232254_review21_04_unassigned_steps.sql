-- Found by the shipment tests and the second pass of the tenant-access test (review findings, steps 4 and 5).
-- "assigned to me" is unknown (null) when nobody is assigned, and the checks below let that through: anybody with the id of
-- an unassigned step could fill in its form, complete it and read its details. Now nobody assigned means: not me.
set local lock_timeout = '3s';

CREATE OR REPLACE FUNCTION public.fn_submit_record(p_ss uuid, p_data jsonb)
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
  if not (public.is_platform_admin() or public.can_act_on_step(ss.step_id) or coalesce(ss.assigned_to = public.fn_me(), false) or public.fn_step_routed_to(ss.id, public.fn_me())) then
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
      and (dd.id in (select public.me_departments()) or dd.company_id = public.current_tenant_id())
    order by (dd.id in (select public.me_departments())) desc limit 1;
  insert into public.form_records(tenant_id, shipment_step_id, step_assignment_id, data, submitted_by)
  values (ss.tenant_id, p_ss, aid, d, auth.uid()) returning id into rid;
  if ss.status::text = 'PENDING' then
    update public.shipment_steps set status = 'IN_PROGRESS', started_at = coalesce(started_at, now()) where id = p_ss;
  end if;
  perform ops.fn_apply_form(ss.shipment_id, d, 'WORKFLOW', ss.step_id);
  return rid;
end $function$;

CREATE OR REPLACE FUNCTION public.fn_set_my_step_status(p_ss uuid, p_status text, p_outcome text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare ss public.shipment_steps; k text; fs text;
begin
  select * into ss from public.shipment_steps where id = p_ss;
  if not found then raise exception 'Step not found'; end if;
  if not (public.is_platform_admin() or public.can_act_on_step(ss.step_id) or coalesce(ss.assigned_to = public.fn_me(), false) or public.fn_step_routed_to(ss.id, public.fn_me())
                           or (ss.tenant_id = public.current_tenant_id() and public.me_role() = 'logistics_manager')) then
    raise exception 'This step is not assigned to you'; end if;
  select flow_status into fs from public.shipments where id = ss.shipment_id;
  if fs in ('PAUSED','CANCELLED') then raise exception 'The workflow for this shipment is %', lower(fs); end if;
  if ss.status::text = 'BLOCKED' then raise exception 'The workflow has not reached this step yet'; end if;
  if ss.status::text = 'SKIPPED' then raise exception 'This step was skipped by the workflow'; end if;
  if p_status not in ('PENDING','IN_PROGRESS','COMPLETED') then raise exception 'Invalid status'; end if;
  select n.kind into k from public.workflow_nodes n join public.shipments sh on sh.id = ss.shipment_id
  where n.step_id = ss.step_id and n.version = coalesce(sh.flow_version, 0);
  if k in ('DECISION','APPROVAL') and p_status = 'COMPLETED' and coalesce(p_outcome,'') not in ('YES','NO') then
    raise exception 'Choose % to complete this step', case when k = 'APPROVAL' then 'Approve or Reject' else 'YES or NO' end; end if;
  if k in ('DECISION','APPROVAL') and ss.status::text = 'COMPLETED' and p_status <> 'COMPLETED' then
    raise exception 'This answer cannot be changed once the workflow has moved on'; end if;
  update public.shipment_steps set status = p_status::step_status,
    outcome = case when k in ('DECISION','APPROVAL') and p_status = 'COMPLETED' then p_outcome else outcome end,
    started_at = case when p_status <> 'PENDING' then coalesce(started_at, now()) else started_at end,
    completed_at = case when p_status = 'COMPLETED' then now() else null end
  where id = p_ss;
end $function$;

CREATE OR REPLACE FUNCTION public.fn_shipment_step_detail(p_ss uuid)
 RETURNS TABLE(shipment_step_id uuid, status text, due_at timestamp with time zone, started_at timestamp with time zone, completed_at timestamp with time zone, notes text, step_id uuid, step_name text, step_description text, phase_name text, process_name text, shipment_reference text, client_company text, departments text, can_act boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare ss public.shipment_steps; act boolean;
begin
  select * into ss from public.shipment_steps where id = p_ss;
  if not found then return; end if;
  act := public.is_platform_admin() or public.can_act_on_step(ss.step_id) or coalesce(ss.assigned_to = public.fn_me(), false) or public.fn_step_routed_to(ss.id, public.fn_me());
  if not (act or ss.tenant_id = public.current_tenant_id()) then return; end if;
  return query
    select ss.id, ss.status::text, ss.due_at, ss.started_at, ss.completed_at, ss.notes,
           st.id, st.name, st.description, ph.name, tp.name, sh.reference, t.legal_name_en,
           (select string_agg(coalesce(nullif(dt.name, ''), '') || case when dt.company_id <> ss.tenant_id then ' (' || dtn.legal_name_en || ')' else '' end, ', ')
              from public.step_assignments sa join public.departments dt on dt.id = sa.department_id
              join core.organizations dtn on dtn.company_id = dt.company_id where sa.step_id = st.id),
           act or (ss.tenant_id = public.current_tenant_id() and public.me_role() = 'logistics_manager')
    from public.steps st
    join public.phases ph on ph.id = st.phase_id
    join public.templates tp on tp.id = ph.template_id
    join public.shipments sh on sh.id = ss.shipment_id
    join core.organizations t on t.company_id = ss.tenant_id
    where st.id = ss.step_id;
end $function$;

select public.fn_app_change_note('Security', 'Only the people of a shipment step can fill it in, complete it and open its details, also when no person is assigned to the step.');
