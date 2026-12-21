-- Found by the "two people at once" test (review findings, step 5): one person said yes and another no at the same moment, the
-- shipment went on with yes, but the step showed no. The first answer now counts, and the second person is told so.
set local lock_timeout = '3s';

CREATE OR REPLACE FUNCTION public.fn_set_my_step_status(p_ss uuid, p_status text, p_outcome text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare ss public.shipment_steps; k text; fs text;
begin
  select * into ss from public.shipment_steps where id = p_ss for update;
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
  if k in ('DECISION','APPROVAL') and ss.status::text = 'COMPLETED' and (p_status <> 'COMPLETED' or p_outcome is distinct from ss.outcome) then
    raise exception 'This answer cannot be changed once the workflow has moved on'; end if;
  update public.shipment_steps set status = p_status::step_status,
    outcome = case when k in ('DECISION','APPROVAL') and p_status = 'COMPLETED' then p_outcome else outcome end,
    started_at = case when p_status <> 'PENDING' then coalesce(started_at, now()) else started_at end,
    completed_at = case when p_status = 'COMPLETED' then now() else null end
  where id = p_ss;
end $function$;

select public.fn_app_change_note('Shipments', 'When two people answer the same approval, the first answer counts and the second person is told that it cannot be changed.');
