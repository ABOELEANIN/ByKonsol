-- Access rules: records link only to records of the same organization, and functions check the person.

-- A row points only to records of its own organization
create policy "links: own shipment (add)" on public.quotations as restrictive for insert to authenticated
  with check (exists (select 1 from public.shipments s where s.id = shipment_id and s.tenant_id = quotations.tenant_id)
    and (shipment_step_id is null or exists (select 1 from public.shipment_steps x where x.id = shipment_step_id and x.shipment_id = quotations.shipment_id)));
create policy "links: own shipment (change)" on public.quotations as restrictive for update to authenticated using (true)
  with check (exists (select 1 from public.shipments s where s.id = shipment_id and s.tenant_id = quotations.tenant_id)
    and (shipment_step_id is null or exists (select 1 from public.shipment_steps x where x.id = shipment_step_id and x.shipment_id = quotations.shipment_id)));
create policy "links: own shipment (add)" on public.bl_checks as restrictive for insert to authenticated
  with check (exists (select 1 from public.shipments s where s.id = shipment_id and s.tenant_id = bl_checks.tenant_id)
    and (shipment_step_id is null or exists (select 1 from public.shipment_steps x where x.id = shipment_step_id and x.shipment_id = bl_checks.shipment_id))
    and (instruction_step_id is null or exists (select 1 from public.shipment_steps x where x.id = instruction_step_id and x.shipment_id = bl_checks.shipment_id)));
create policy "links: own shipment (change)" on public.bl_checks as restrictive for update to authenticated using (true)
  with check (exists (select 1 from public.shipments s where s.id = shipment_id and s.tenant_id = bl_checks.tenant_id)
    and (shipment_step_id is null or exists (select 1 from public.shipment_steps x where x.id = shipment_step_id and x.shipment_id = bl_checks.shipment_id))
    and (instruction_step_id is null or exists (select 1 from public.shipment_steps x where x.id = instruction_step_id and x.shipment_id = bl_checks.shipment_id)));
create policy "links: own step (add)" on public.documents as restrictive for insert to authenticated
  with check (shipment_step_id is null or exists (select 1 from public.shipment_steps x where x.id = shipment_step_id and x.tenant_id = documents.tenant_id));
create policy "links: own step (change)" on public.documents as restrictive for update to authenticated using (true)
  with check (shipment_step_id is null or exists (select 1 from public.shipment_steps x where x.id = shipment_step_id and x.tenant_id = documents.tenant_id));
create policy "links: own step (add)" on public.document_types as restrictive for insert to authenticated
  with check (step_id is null or exists (select 1 from public.steps x where x.id = step_id and x.tenant_id = document_types.tenant_id));
create policy "links: own step (change)" on public.document_types as restrictive for update to authenticated using (true)
  with check (step_id is null or exists (select 1 from public.steps x where x.id = step_id and x.tenant_id = document_types.tenant_id));
create policy "links: own department (add)" on public.organization_party_departments as restrictive for insert to authenticated
  with check (exists (select 1 from public.departments d where d.id = department_id and d.company_id = organization_party_departments.company_id));
create policy "links: own department (change)" on public.organization_party_departments as restrictive for update to authenticated using (true)
  with check (exists (select 1 from public.departments d where d.id = department_id and d.company_id = organization_party_departments.company_id));
-- the process is the organization's own or a standard one
create policy "links: own process" on public.shipments as restrictive for insert to authenticated
  with check (exists (select 1 from public.templates t where t.id = template_id and (t.is_default or t.tenant_id = shipments.tenant_id)));

-- A file in the bucket is removed by the person who uploaded it or by a manager
alter policy "documents: tenant delete" on storage.objects
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = (select public.current_tenant_id())::text
    and (owner_id = (select auth.uid())::text or (select public.fn_is_manager())));

-- ID numbers of people: for the managers who look after them
create function public.fn_people_ids(p_company uuid) returns table(id uuid, national_id text, passport_number text)
 language sql stable security definer set search_path to 'public'
as $$
  select u.id, u.national_id, u.passport_number from public.users u
  where u.tenant_id = p_company and (u.national_id is not null or u.passport_number is not null)
    and (public.is_platform_admin() or (p_company = public.current_tenant_id() and public.fn_is_manager())
      or p_company = any(coalesce(public.fn_director_companies(), '{}'::uuid[])))
$$;
revoke all on function public.fn_people_ids(uuid) from public, anon;
grant execute on function public.fn_people_ids(uuid) to authenticated, service_role;

-- Changed functions: only the marked lines are new
CREATE OR REPLACE FUNCTION public.assignment_counts(p_kind text, p_id uuid)
 RETURNS TABLE(active_assignments bigint, open_work bigint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with sa as (
    select sa.* from public.step_assignments sa
    join public.steps st on st.id = sa.step_id
    join public.phases ph on ph.id = st.phase_id
    left join public.departments d on d.id = sa.department_id
    where sa.department_id is not null
      -- a signed-in person counts only the own organization; the server and triggers without a person count all
      and (auth.uid() is null or public.is_platform_admin() or sa.tenant_id = public.current_tenant_id() or d.company_id = public.current_tenant_id()
        or sa.tenant_id = any(coalesce(public.fn_director_companies(), '{}'::uuid[])))
      and (
         (p_kind = 'department' and sa.department_id = p_id)
      or (p_kind = 'step' and sa.step_id = p_id)
      or (p_kind = 'phase' and st.phase_id = p_id)
      or (p_kind = 'template' and ph.template_id = p_id)
      or (p_kind in ('company', 'stakeholder') and d.company_id = p_id)
    )
  )
  select (select count(*) from sa),
         (select count(*) from public.shipment_steps ss where ss.step_id in (select step_id from sa) and ss.status not in ('COMPLETED','SKIPPED'))
$function$;
CREATE OR REPLACE FUNCTION public.fn_flow_validate(p_template uuid)
 RETURNS TABLE(severity text, node_id uuid, message text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare st uuid; n record; nm text;
begin
  -- a signed-in person checks only a process they may see
  if auth.uid() is not null and not coalesce(public.is_platform_admin(), false) and not exists (select 1 from public.templates t where t.id = p_template
      and (t.is_default or t.tenant_id = public.current_tenant_id() or public.can_manage_templates(t.tenant_id)
        or t.tenant_id = any(coalesce(public.fn_director_companies(), '{}'::uuid[])))) then
    raise exception 'Not allowed'; end if;
  select id into st from public.workflow_nodes where template_id = p_template and version = 0 and kind = 'START';
  if st is null then return query select 'ERROR'::text, null::uuid, 'The workflow has no trigger. Create the workflow first.'::text; return; end if;
  for n in
    with recursive reach(id) as (select st union select e.to_node from public.workflow_edges e join reach r on r.id = e.from_node)
    select w.*, s.name step_name, (w.id in (select id from reach)) reachable,
           (select count(*) from public.workflow_edges e where e.from_node = w.id) outs,
           (select count(*) from public.workflow_edges e where e.from_node = w.id and e.branch = 'YES') yes_out,
           (select count(*) from public.workflow_edges e where e.from_node = w.id and e.branch = 'NO') no_out,
           (select count(*) from public.workflow_edges e where e.from_node = w.id and jsonb_array_length(coalesce(e.config->'rules','[]')) > 0) rule_out,
           (select count(*) from public.workflow_edges e where e.from_node = w.id and coalesce((e.config->>'is_else')::boolean,false)) else_out,
           (select count(*) from public.step_assignments sa where sa.step_id = w.step_id) assigned
    from public.workflow_nodes w left join public.steps s on s.id = w.step_id
    where w.template_id = p_template and w.version = 0
  loop
    nm := coalesce(n.step_name, nullif(n.label,''), initcap(n.kind));
    if not n.reachable then return query select 'ERROR'::text, n.id, ('"' || nm || '" is not connected to the flow.')::text; continue; end if;
    if n.kind <> 'END' and n.outs = 0 then return query select 'ERROR'::text, n.id, ('"' || nm || '" leads nowhere. Connect it to the next box or to an END.')::text; end if;
    if n.kind in ('CONDITION','DECISION','APPROVAL','AI_GUARD') then
      if n.yes_out = 0 then return query select 'ERROR'::text, n.id, ('"' || nm || '" has no ' || case when n.kind = 'APPROVAL' then 'APPROVED' when n.kind = 'AI_GUARD' then 'SAFE' else 'YES' end || ' path.')::text; end if;
      if n.no_out = 0 then return query select 'ERROR'::text, n.id, ('"' || nm || '" has no ' || case when n.kind = 'APPROVAL' then 'REJECTED' when n.kind = 'AI_GUARD' then 'BLOCKED' else 'NO' end || ' path.')::text; end if;
    end if;
    if n.kind = 'CONDITION' and jsonb_array_length(coalesce(n.config->'rules','[]')) = 0 then return query select 'WARNING'::text, n.id, ('"' || nm || '" has no rule, so it always takes YES.')::text; end if;
    if n.kind not in ('CONDITION','DECISION','APPROVAL','AI_GUARD','AI_ROUTER') and n.rule_out > 0 and n.else_out = 0 and n.rule_out = n.outs then
      return query select 'WARNING'::text, n.id, ('"' || nm || '": when none of its arrow rules match, nothing runs next. Add an ELSE arrow.')::text; end if;
    if n.kind in ('TASK','DECISION') and n.assigned = 0 then return query select 'WARNING'::text, n.id, ('"' || nm || '" is not assigned to any department, so nobody will see it. Set it in Assignments.')::text; end if;
    if n.kind = 'APPROVAL' and coalesce(n.config->>'approver','MANAGER') = 'ASSIGNMENTS' and n.assigned = 0 then return query select 'ERROR'::text, n.id, ('"' || nm || '" has no approver. Assign it in Assignments or choose the manager of the person who started it.')::text; end if;
    if n.kind = 'WAIT' and coalesce(nullif(n.config->>'amount',''), '0')::numeric <= 0 then return query select 'ERROR'::text, n.id, ('"' || nm || '" has no waiting time.')::text; end if;
    if n.kind = 'WEBHOOK' and coalesce(n.config->>'url','') !~* '^https?://' then return query select 'ERROR'::text, n.id, ('"' || nm || '" needs a web address starting with https://')::text; end if;
    if n.kind = 'EMAIL' and jsonb_array_length(coalesce(n.config->'to','[]')) + jsonb_array_length(coalesce(n.config->'department_ids','[]')) + jsonb_array_length(coalesce(n.config->'function_ids','[]')) = 0 then
      return query select 'ERROR'::text, n.id, ('"' || nm || '" has no recipients.')::text; end if;
    if n.kind = 'NOTIFY' and jsonb_array_length(coalesce(n.config->'department_ids','[]')) + jsonb_array_length(coalesce(n.config->'function_ids','[]')) = 0 then
      return query select 'WARNING'::text, n.id, ('"' || nm || '" has no recipients; everyone in the organization will see it.')::text; end if;
    if n.kind = 'AI_AGENT' and coalesce(trim(n.config->>'goal'), '') = '' then return query select 'ERROR'::text, n.id, ('"' || nm || '" needs a goal: tell the AI what to achieve.')::text; end if;
    if n.kind = 'AI_ROUTER' then
      if jsonb_array_length(coalesce(n.config->'categories','[]')) < 2 then return query select 'ERROR'::text, n.id, ('"' || nm || '" needs at least two categories to choose from.')::text; end if;
      if coalesce(trim(n.config->>'text'), '') = '' then return query select 'ERROR'::text, n.id, ('"' || nm || '" has no text to read. Pick the email, message or form field it should sort.')::text; end if;
      if exists (select 1 from jsonb_array_elements(coalesce(n.config->'categories','[]')) c where not exists (select 1 from public.workflow_edges e where e.from_node = n.id and lower(e.config->>'category') = lower(c->>'name'))) then
        return query select 'WARNING'::text, n.id, ('"' || nm || '": some categories have no arrow. Click an arrow label and choose its category.')::text; end if;
    end if;
    if n.kind = 'AI_EXTRACT' then
      if jsonb_array_length(coalesce(n.config->'fields','[]')) = 0 then return query select 'ERROR'::text, n.id, ('"' || nm || '" has no fields to pull out.')::text; end if;
      if coalesce(trim(n.config->>'text'), '') = '' then return query select 'ERROR'::text, n.id, ('"' || nm || '" has no text or file to read.')::text; end if;
    end if;
    if n.kind = 'AI_WRITE' and coalesce(trim(n.config->>'instruction'), '') = '' then return query select 'ERROR'::text, n.id, ('"' || nm || '" needs an instruction: what should it write?')::text; end if;
    if n.kind = 'AI_GUARD' and coalesce(trim(n.config->>'text'), '') = '' then return query select 'ERROR'::text, n.id, ('"' || nm || '" has no text to check.')::text; end if;
    if n.kind = 'SUBFLOW' then
      if nullif(n.config->>'template_id', '') is null then return query select 'ERROR'::text, n.id, ('"' || nm || '" has no workflow chosen.')::text;
      elsif coalesce((select flow_version from public.templates where id = (n.config->>'template_id')::uuid), 0) = 0 then
        return query select 'WARNING'::text, n.id, ('"' || nm || '": the chosen workflow is not published, so real runs will take the failure path. Test runs use its draft.')::text; end if;
    end if;
    if n.kind in ('AI_AGENT','AI_ROUTER','AI_EXTRACT','AI_WRITE','SUBFLOW') and not exists (select 1 from public.workflow_edges e where e.from_node = n.id and coalesce((e.config->>'fallback')::boolean, false)) then
      return query select 'WARNING'::text, n.id, ('"' || nm || '" has no fallback arrow. When it is unsure, fails or the AI is not connected, it carries on along the normal arrows.')::text; end if;
    if n.kind = 'START' and n.config->>'trigger' = 'SCHEDULE' and coalesce(n.config#>>'{schedule,every}','') = '' then return query select 'ERROR'::text, n.id, 'The trigger is set to a schedule but has no timing.'::text; end if;
  end loop;
  return query select 'ERROR'::text, e.from_node, 'An arrow rule refers to a step that is no longer in this template.'::text
    from public.workflow_edges e, jsonb_array_elements(coalesce(e.config->'rules','[]')) r
    where e.template_id = p_template and e.version = 0 and r->>'step_id' <> 'vars' and not exists (select 1 from public.steps s join public.phases p on p.id = s.phase_id where p.template_id = p_template and s.id::text = r->>'step_id');
  if not exists (select 1 from public.workflow_nodes where template_id = p_template and version = 0 and kind = 'END') then
    return query select 'WARNING'::text, null::uuid, 'There is no END box. Runs will never be marked as finished.'::text; end if;
  if exists (with recursive walk(id, path, cyc) as (
               select st, array[st], false
               union all select e.to_node, w.path || e.to_node, e.to_node = any(w.path)
               from public.workflow_edges e join walk w on w.id = e.from_node where not w.cyc and array_length(w.path, 1) < 300)
             select 1 from walk where cyc) then
    return query select 'WARNING'::text, null::uuid, 'An arrow loops back to an earlier box. On a run, each box runs only once (use Rewind to repeat work).'::text; end if;
end $function$;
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
CREATE OR REPLACE FUNCTION public.fn_email_save_imap(p_kind text, p_function uuid, p_email text, p_imap_host text, p_imap_port integer, p_imap_ssl boolean, p_smtp_host text, p_smtp_port integer, p_smtp_ssl boolean, p_username text, p_password text, p_display_name text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'vault'
AS $function$
declare
  v_company uuid := current_tenant_id();
  v_id uuid; v_secret uuid; v_old record; v_changed boolean;
begin
  if auth.uid() is null or v_company is null then raise exception 'Please sign in again'; end if;
  if coalesce(trim(p_email), '') = '' or position('@' in p_email) = 0 then raise exception 'Enter a valid email address'; end if;
  if coalesce(trim(p_imap_host), '') = '' or coalesce(trim(p_smtp_host), '') = '' then raise exception 'Enter both the incoming (IMAP) and outgoing (SMTP) server'; end if;

  if p_kind = 'shared' then
    if not exists (select 1 from functions where id = p_function and company_id = v_company) then
      raise exception 'That function is not part of your organization';
    end if;
    if not fn_email_is_company_admin(v_company) then raise exception 'Only the organization admin can connect shared mailboxes'; end if;
    select * into v_old from organization_mailboxes where company_id = v_company and function_id = p_function;
  elsif p_kind = 'personal' then
    select * into v_old from user_mailboxes where user_id = auth.uid();
  else
    raise exception 'Unknown mailbox type';
  end if;

  if v_old.id is null and coalesce(p_password, '') = '' then raise exception 'Enter the mailbox password'; end if;
  -- the saved password goes only to the server and username it was entered for
  if v_old.id is not null and coalesce(p_password, '') = '' and (
      (lower(trim(p_imap_host)), coalesce(p_imap_port, 993), coalesce(p_imap_ssl, true), lower(trim(p_smtp_host)), coalesce(p_smtp_port, 465), coalesce(p_smtp_ssl, true),
        coalesce(nullif(trim(p_username), ''), lower(trim(p_email))))
      is distinct from (lower(v_old.imap_host), v_old.imap_port, v_old.imap_use_ssl, lower(v_old.smtp_host), v_old.smtp_port, v_old.smtp_use_ssl, v_old.username)) then
    raise exception 'Enter the mailbox password'; end if;
  v_changed := v_old.id is null or lower(v_old.email_address::text) <> lower(trim(p_email)) or lower(coalesce(v_old.imap_host,'')) <> lower(trim(p_imap_host));

  v_secret := v_old.credentials_secret_id;
  if coalesce(p_password, '') <> '' then
    if v_secret is not null and exists (select 1 from vault.secrets where id = v_secret) then
      perform vault.update_secret(v_secret, jsonb_build_object('password', p_password)::text);
    else
      v_secret := vault.create_secret(jsonb_build_object('password', p_password)::text,
                                      'email:' || p_kind || ':' || gen_random_uuid()::text, 'ByKonsol mailbox password');
    end if;
  end if;

  if p_kind = 'shared' then
    insert into organization_mailboxes as m (company_id, function_id, email_address, display_name, provider,
        imap_host, imap_port, imap_use_ssl, smtp_host, smtp_port, smtp_use_ssl, username, credentials_secret_id,
        sync_status, sync_error, is_active, connected_by, connected_at)
    values (v_company, p_function, lower(trim(p_email)), nullif(trim(p_display_name), ''), 'imap',
        lower(trim(p_imap_host)), coalesce(p_imap_port, 993), coalesce(p_imap_ssl, true),
        lower(trim(p_smtp_host)), coalesce(p_smtp_port, 465), coalesce(p_smtp_ssl, true),
        coalesce(nullif(trim(p_username), ''), lower(trim(p_email))), v_secret,
        'pending', null, true, auth.uid(), now())
    on conflict (company_id, function_id) do update set
        email_address = excluded.email_address, display_name = excluded.display_name, provider = 'imap',
        imap_host = excluded.imap_host, imap_port = excluded.imap_port, imap_use_ssl = excluded.imap_use_ssl,
        smtp_host = excluded.smtp_host, smtp_port = excluded.smtp_port, smtp_use_ssl = excluded.smtp_use_ssl,
        username = excluded.username, credentials_secret_id = excluded.credentials_secret_id,
        sync_status = 'pending', sync_error = null, is_active = true, sync_lock_until = null,
        sync_cursor = case when v_changed then '{}'::jsonb else m.sync_cursor end,
        connected_by = auth.uid(), connected_at = now()
    returning id into v_id;
  else
    insert into user_mailboxes as m (user_id, company_id, email_address, display_name, provider,
        imap_host, imap_port, imap_use_ssl, smtp_host, smtp_port, smtp_use_ssl, username, credentials_secret_id,
        sync_status, sync_error, is_active, connected_at)
    values (auth.uid(), v_company, lower(trim(p_email)), nullif(trim(p_display_name), ''), 'imap',
        lower(trim(p_imap_host)), coalesce(p_imap_port, 993), coalesce(p_imap_ssl, true),
        lower(trim(p_smtp_host)), coalesce(p_smtp_port, 465), coalesce(p_smtp_ssl, true),
        coalesce(nullif(trim(p_username), ''), lower(trim(p_email))), v_secret,
        'pending', null, true, now())
    on conflict (user_id) do update set
        email_address = excluded.email_address, display_name = excluded.display_name, provider = 'imap',
        imap_host = excluded.imap_host, imap_port = excluded.imap_port, imap_use_ssl = excluded.imap_use_ssl,
        smtp_host = excluded.smtp_host, smtp_port = excluded.smtp_port, smtp_use_ssl = excluded.smtp_use_ssl,
        username = excluded.username, credentials_secret_id = excluded.credentials_secret_id,
        sync_status = 'pending', sync_error = null, is_active = true, sync_lock_until = null,
        sync_cursor = case when v_changed then '{}'::jsonb else m.sync_cursor end,
        connected_at = now()
    returning id into v_id;
  end if;
  return v_id;
end $function$;
