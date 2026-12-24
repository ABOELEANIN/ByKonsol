-- The demo organizations use the recommended processes of ByKonsol in place of their own copies, which are deleted. Their
-- shipments keep every step, form, date and history line: only the process behind them changes. The empty draft "Test 1" goes
-- too. The owner asked for both on 24 December 2026.
-- Nobody is assigned to a step of a recommended process: each step goes to the department of its party in the organization
-- of the shipment (public.fn_step_routed_to). So the two customs declarations get the party Compliance.
set local lock_timeout = '3s';

do $do$
declare
  byk constant uuid := 'a1000000-0000-0000-0000-000000000001';
  n int;
begin
  if not exists (select 1 from core.organizations where organization_id = byk) then return; end if; -- an empty database
  perform set_config('app.flow_bulk', '1', true);

  update public.steps s set sender_party = 'CMP'
    from public.phases p join public.templates t on t.id = p.template_id
   where p.id = s.phase_id and t.tenant_id = byk and t.is_default and s.name in ('Import declaration (ICD)', 'Export declaration (ECD)');

  -- old process -> recommended process, then the same for steps, boxes and arrows
  create temp table m_tpl on commit drop as
  select o.id as old, w.id as new from public.templates o
    join (values ('Demo import', 'Import process'), ('Demo export', 'Export process'),
                 ('Demo local purchase', 'Local purchase process'), ('Demo local sale', 'Local sale process')) v (a, b) on v.a = o.name
    join public.templates w on w.name = v.b and w.tenant_id = byk and w.is_default and w.module_id = o.module_id
   where o.tenant_id <> byk;
  create temp table m_step on commit drop as
  select os.id as old, ws.id as new from m_tpl m
    join public.phases op on op.template_id = m.old join public.steps os on os.phase_id = op.id
    join public.phases wp on wp.template_id = m.new join public.steps ws on ws.phase_id = wp.id and ws.name = os.name;
  create temp table m_node on commit drop as
  select o.id as old, w.id as new from m_tpl m
    join public.workflow_nodes o on o.template_id = m.old
    left join m_step s on s.old = o.step_id
    join public.workflow_nodes w on w.template_id = m.new and w.version = o.version and w.kind = o.kind and w.step_id is not distinct from s.new;
  create temp table m_edge on commit drop as
  select o.id as old, w.id as new from m_tpl m
    join public.workflow_edges o on o.template_id = m.old
    join m_node f on f.old = o.from_node join m_node g on g.old = o.to_node
    join public.workflow_edges w on w.template_id = m.new and w.version = o.version and w.from_node = f.new and w.to_node = g.new;

  update public.shipment_steps x set step_id = m.new from m_step m where m.old = x.step_id;
  update public.shipment_flow x set node_id = m.new from m_node m where m.old = x.node_id;
  update public.workflow_run_edges x set edge_id = m.new from m_edge m where m.old = x.edge_id;
  update public.workflow_events x set node_id = m.new from m_node m where m.old = x.node_id;
  update public.workflow_notifications x set node_id = m.new from m_node m where m.old = x.node_id;
  update public.shipments x set template_id = m.new from m_tpl m where m.old = x.template_id;

  -- a delete takes the rows below it along, so nothing of a shipment may still point at an old process
  select (select count(*) from public.shipments where template_id in (select old from m_tpl))
       + (select count(*) from public.shipment_steps x join public.steps s on s.id = x.step_id join public.phases p on p.id = s.phase_id where p.template_id in (select old from m_tpl))
       + (select count(*) from public.shipment_flow x join public.workflow_nodes w on w.id = x.node_id where w.template_id in (select old from m_tpl))
       + (select count(*) from public.workflow_run_edges x join public.workflow_edges w on w.id = x.edge_id where w.template_id in (select old from m_tpl))
       + (select count(*) from public.workflow_events x join public.workflow_nodes w on w.id = x.node_id where w.template_id in (select old from m_tpl))
    into n;
  if n > 0 then raise exception 'A demo process differs from the recommended one: % rows still use it', n; end if;

  perform set_config('app.force_delete', 'on', true); -- their steps are assigned to departments
  delete from public.templates where id in (select old from m_tpl);
  perform set_config('app.force_delete', '', true);

  delete from public.templates t where t.tenant_id = byk and t.name = 'Test 1' and not t.is_default
    and not exists (select 1 from public.phases p join public.steps s on s.phase_id = p.id where p.template_id = t.id);
  perform set_config('app.flow_bulk', '', true);
end $do$;

-- "Assigned to" on the page of a step: a step of a recommended process shows the department it goes to; it was empty.
create or replace function public.fn_shipment_step_detail(p_ss uuid)
 returns table(shipment_step_id uuid, status text, due_at timestamp with time zone, started_at timestamp with time zone, completed_at timestamp with time zone, notes text, step_id uuid, step_name text, step_description text, phase_name text, process_name text, shipment_reference text, customer_company text, departments text, can_act boolean)
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
declare ss public.shipment_steps; act boolean;
begin
  select * into ss from public.shipment_steps where id = p_ss;
  if not found then return; end if;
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

select public.fn_app_change_note('Processes', 'The demo organizations use the recommended processes of ByKonsol (Import process, Export process, Local purchase process, Local sale process); their own demo processes are deleted. The import and export declarations go to the Compliance department. The page of a step shows the department it goes to. See Processes and Shipments.');
