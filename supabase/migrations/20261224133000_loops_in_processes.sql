-- An arrow may lead back to an earlier box, such as "ask for an amendment of the L/C, then check the new L/C". Before, the box
-- the arrow leads back to waited for that arrow too, so a run stopped in front of it (the export process stopped after
-- "Payment"), and a box could run only once.
-- Now a box does not wait for an arrow that leads back to it, and when that arrow is taken, the boxes of the loop open again.
-- What was filled in stays (public.form_records), and each round is in the history (public.workflow_events, kind LOOPED).
-- The processes themselves and runs without such an arrow do not change.
set local lock_timeout = '3s';

-- The arrows that lead back to this box: they come from a box that can only be reached through this one.
create function public.fn_flow_back_edges(p_node uuid) returns table (edge_id uuid, tail uuid)
language sql stable security definer set search_path to 'public' as $function$
  with recursive ahead(id) as (
    -- reached from the start without passing this box
    select s.id from public.workflow_nodes n join public.workflow_nodes s on s.template_id = n.template_id and s.version = n.version and s.kind = 'START'
     where n.id = p_node and s.id <> p_node
    union
    select e.to_node from public.workflow_edges e join ahead a on a.id = e.from_node where e.to_node <> p_node
  ), after(id) as (
    select to_node from public.workflow_edges where from_node = p_node
    union
    select e.to_node from public.workflow_edges e join after a on a.id = e.from_node
  )
  select e.id, e.from_node from public.workflow_edges e
   where e.to_node = p_node and e.from_node in (select id from after) and e.from_node not in (select id from ahead)
$function$;

-- The boxes of a loop: from its first box to the box with the arrow back.
create function public.fn_flow_loop_boxes(p_head uuid, p_tail uuid) returns setof uuid
language sql stable security definer set search_path to 'public' as $function$
  with recursive body(id) as (
    select unnest(array[p_head, p_tail])
    union
    select e.from_node from public.workflow_edges e join body b on b.id = e.to_node where b.id <> p_head
  )
  select id from body
$function$;

-- True while an arrow that leaves a loop and was not taken can still be taken in a next round. The box behind it waits.
create function public.fn_flow_exit_open(p_ship uuid, p_edge uuid) returns boolean
language plpgsql stable security definer set search_path to 'public' as $function$
declare a uuid; b uuid; ring uuid[]; l record;
begin
  select from_node, to_node into a, b from public.workflow_edges where id = p_edge;
  with recursive after(id) as (
    select to_node from public.workflow_edges where from_node = a
    union
    select e.to_node from public.workflow_edges e join after x on x.id = e.from_node
  ) select array_agg(id) into ring from after;
  if ring is null or not a = any(ring) then return false; end if; -- not in a loop
  for l in select h.id as head, k.edge_id, k.tail from unnest(ring) h(id) cross join lateral public.fn_flow_back_edges(h.id) k loop
    if exists (select 1 from public.workflow_run_edges where shipment_id = p_ship and edge_id = l.edge_id and not fired)
       or exists (select 1 from public.shipment_flow where shipment_id = p_ship and node_id = l.tail and status = 'SKIPPED') then continue; end if;
    if exists (select 1 from public.fn_flow_loop_boxes(l.head, l.tail) x where x = a)
       and not exists (select 1 from public.fn_flow_loop_boxes(l.head, l.tail) x where x = b) then return true; end if;
  end loop;
  return false;
end $function$;

-- An arrow back to this box was decided. Taken: the boxes of the loop open again. Not taken: the loop is over, and the boxes
-- behind it that waited for that are decided.
create function public.fn_flow_loop(p_ship uuid, p_node uuid) returns void
language plpgsql security definer set search_path to 'public' as $function$
declare l record; e record; boxes uuid[]; rounds int;
begin
  for l in select k.edge_id, k.tail, re.fired from public.fn_flow_back_edges(p_node) k
            join public.workflow_run_edges re on re.edge_id = k.edge_id and re.shipment_id = p_ship order by re.fired desc loop
    select array_agg(x) into boxes from public.fn_flow_loop_boxes(p_node, l.tail) x;
    if l.fired then
      -- a loop without a person or a wait in it would never end: all its rounds happen in one transaction
      select count(*) into rounds from public.workflow_events where shipment_id = p_ship and node_id = p_node and kind = 'LOOPED' and at >= now();
      if rounds >= 20 then
        update public.shipments set flow_status = 'FAILED', flow_error = 'The process went back to the same box 20 times without stopping. Correct the process, then use Rewind.' where id = p_ship;
        perform public.fn_flow_log(p_ship, p_node, 'LOOP_STOPPED', jsonb_build_object('rounds', rounds));
        return;
      end if;
      perform public.fn_flow_log(p_ship, p_node, 'LOOPED', jsonb_build_object('from', l.tail, 'boxes', to_jsonb(boxes)));
      -- an arrow out of the loop that was already taken stays taken: the box behind it runs once
      delete from public.workflow_run_edges re using public.workflow_edges x
       where re.shipment_id = p_ship and re.edge_id = x.id and x.from_node = any(boxes) and (x.to_node = any(boxes) or not re.fired);
      delete from public.shipment_flow where shipment_id = p_ship and node_id = any(boxes);
      update public.shipment_steps ss set status = 'BLOCKED', outcome = null, completed_at = null, started_at = null
        from public.workflow_nodes n where n.id = any(boxes) and n.step_id = ss.step_id and ss.shipment_id = p_ship;
      perform public.fn_flow_enter(p_ship, p_node);
      return;
    end if;
    for e in select x.to_node from public.workflow_edges x join public.workflow_run_edges re on re.edge_id = x.id and re.shipment_id = p_ship
              where x.from_node = any(boxes) and not x.to_node = any(boxes) and not re.fired
                and not exists (select 1 from public.shipment_flow f where f.shipment_id = p_ship and f.node_id = x.to_node) loop
      perform public.fn_flow_try_enter(p_ship, e.to_node);
    end loop;
  end loop;
end $function$;

revoke all on function public.fn_flow_back_edges(uuid), public.fn_flow_loop_boxes(uuid, uuid), public.fn_flow_exit_open(uuid, uuid),
  public.fn_flow_loop(uuid, uuid) from public, anon, authenticated;
grant execute on function public.fn_flow_back_edges(uuid), public.fn_flow_loop_boxes(uuid, uuid), public.fn_flow_exit_open(uuid, uuid),
  public.fn_flow_loop(uuid, uuid) to service_role;

-- A box waits only for arrows that come from before it.
CREATE OR REPLACE FUNCTION public.fn_flow_try_enter(p_ship uuid, p_node uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare inc int; fired int; dead int; mode text := 'ALL'; sid uuid; st text;
begin
  select flow_status into st from public.shipments where id = p_ship;
  if st is distinct from 'RUNNING' then return; end if;
  if exists (select 1 from public.shipment_flow where shipment_id = p_ship and node_id = p_node) then
    if (select count(*) > 1 from public.workflow_edges where to_node = p_node) then perform public.fn_flow_loop(p_ship, p_node); end if;
    return;
  end if;
  select count(*), count(*) filter (where re.fired), count(*) filter (where re.fired = false)
    into inc, fired, dead
  from public.workflow_edges e left join public.workflow_run_edges re on re.shipment_id = p_ship and re.edge_id = e.id
  where e.to_node = p_node;
  if inc > fired + dead then
    -- the first time, nothing can come along an arrow that leads back to this box
    select count(*) into inc from public.workflow_edges e
     where e.to_node = p_node and e.id not in (select edge_id from public.fn_flow_back_edges(p_node));
  end if;
  select step_id into sid from public.workflow_nodes where id = p_node;
  if sid is not null then select coalesce(dependency_mode::text, 'ALL') into mode from public.steps where id = sid; end if;
  if fired > 0 and mode = 'ANY' then perform public.fn_flow_enter(p_ship, p_node); return; end if;
  if fired + dead < inc then return; end if;
  if dead > 0 and exists (select 1 from public.workflow_edges e join public.workflow_run_edges re on re.shipment_id = p_ship and re.edge_id = e.id
                           where e.to_node = p_node and not re.fired and public.fn_flow_exit_open(p_ship, e.id)) then return; end if;
  if fired = 0 then perform public.fn_flow_skip(p_ship, p_node); return; end if;
  perform public.fn_flow_enter(p_ship, p_node);
end $function$;

-- Test runs: the next round of a loop gets the other answer.
CREATE OR REPLACE FUNCTION public.fn_flow_enter(p_ship uuid, p_node uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare n public.workflow_nodes; sla int; sh public.shipments; mgr uuid; amt numeric; unit text; until timestamptz; ss_id uuid;
  opts jsonb; pin jsonb; ans text; frm jsonb; dry jsonb;
begin
  select * into n from public.workflow_nodes where id = p_node;
  select * into sh from public.shipments where id = p_ship;
  insert into public.shipment_flow(shipment_id, node_id, status, entered_at) values (p_ship, p_node, 'ACTIVE', now())
  on conflict (shipment_id, node_id) do nothing;
  if not found then return; end if;
  perform public.fn_flow_log(p_ship, p_node, 'ENTERED');
  update public.shipment_flow set data = coalesce(data, '{}'::jsonb) || jsonb_build_object('input', public.fn_flow_context(p_ship))
  where shipment_id = p_ship and node_id = p_node;
  opts := coalesce(sh.test_opts, '{}'::jsonb);
  pin := case when sh.is_test then n.config->'pin' end;

  if n.kind = 'START' then
    perform public.fn_flow_finish(p_ship, p_node, null);
  elsif n.kind in ('TASK','DECISION','APPROVAL') then
    select sla_hours into sla from public.steps where id = n.step_id;
    if n.kind = 'APPROVAL' and coalesce(n.config->>'approver','MANAGER') = 'MANAGER' then
      select manager_id into mgr from public.users where id = sh.created_by;
    end if;
    if sh.is_test then mgr := null; end if;
    insert into public.shipment_steps(shipment_id, tenant_id, step_id, status, due_at, assigned_to, notes)
    values (p_ship, sh.tenant_id, n.step_id, 'PENDING', case when sla is not null then now() + make_interval(hours => sla) end, mgr,
            case when n.kind = 'APPROVAL' then nullif(public.fn_flow_render(p_ship, n.config->>'message'), '') end)
    on conflict (shipment_id, step_id) do update set status = 'PENDING', outcome = null, completed_at = null, assigned_to = excluded.assigned_to,
      notes = coalesce(excluded.notes, public.shipment_steps.notes),
      due_at = case when sla is not null then now() + make_interval(hours => sla) end
    returning id into ss_id;
    if n.kind = 'APPROVAL' and not sh.is_test then
      insert into public.workflow_notifications(tenant_id, shipment_id, node_id, title, message, user_ids, department_ids, link_ss)
      values (sh.tenant_id, p_ship, p_node, 'Approval needed · ' || sh.reference,
              coalesce(nullif(public.fn_flow_render(p_ship, n.config->>'message'), ''), (select name from public.steps where id = n.step_id)),
              case when mgr is not null then array[mgr] else '{}'::uuid[] end,
              case when mgr is null then coalesce((select array_agg(department_id) from public.step_assignments where step_id = n.step_id and department_id is not null), '{}') else '{}'::uuid[] end,
              ss_id);
      perform public.fn_flow_log(p_ship, p_node, 'APPROVAL_REQUESTED', jsonb_build_object('approver', mgr));
    end if;
    if sh.is_test then
      if pin is not null then
        perform public.fn_flow_log(p_ship, p_node, 'PINNED_OUTPUT_USED');
        perform public.fn_flow_test_answer(p_ship, p_node, pin->>'outcome', pin->'data', 'PIN');
      elsif coalesce((opts->>'auto')::boolean, true) then
        ans := coalesce(opts->'answers'->>(p_node::text), 'YES');
        -- a test run takes the other answer in the next round of a loop, so it comes to an end
        if exists (select 1 from public.workflow_events where shipment_id = p_ship and kind = 'LOOPED' and detail->'boxes' ? p_node::text) then
          ans := case when upper(ans) = 'NO' then 'YES' else 'NO' end;
        end if;
        frm := public.fn_flow_sample(n.step_id, p_ship) || coalesce(opts->'forms'->(p_node::text), '{}'::jsonb);
        perform public.fn_flow_test_answer(p_ship, p_node, ans, frm, 'AUTO');
      end if;
    end if;
  elsif n.kind = 'CONDITION' then
    perform public.fn_flow_finish(p_ship, p_node, case when public.fn_flow_eval(p_ship, n.config) then 'YES' else 'NO' end);
  elsif n.kind = 'NOTIFY' then
    if sh.is_test then
      update public.shipment_flow set data = data || jsonb_build_object('output', jsonb_build_object('dry_run', true,
        'title', public.fn_flow_render(p_ship, coalesce(nullif(n.label,''), 'Notification')), 'message', public.fn_flow_render(p_ship, n.config->>'message')))
      where shipment_id = p_ship and node_id = p_node;
      perform public.fn_flow_log(p_ship, p_node, 'DRY_RUN', jsonb_build_object('note', 'Test run: nobody was notified'));
    else
      insert into public.workflow_notifications(tenant_id, shipment_id, node_id, title, message, department_ids, function_ids)
      values (sh.tenant_id, p_ship, p_node, public.fn_flow_render(p_ship, coalesce(nullif(n.label,''), 'Notification')), public.fn_flow_render(p_ship, n.config->>'message'),
              coalesce((select array_agg(x::uuid) from jsonb_array_elements_text(coalesce(n.config->'department_ids','[]')) x), '{}'),
              coalesce((select array_agg(x::uuid) from jsonb_array_elements_text(coalesce(n.config->'function_ids','[]')) x), '{}'));
    end if;
    perform public.fn_flow_finish(p_ship, p_node, null);
  elsif n.kind in ('WEBHOOK','EMAIL') then
    if sh.is_test and pin is not null then
      update public.shipment_flow set data = data || jsonb_build_object('output', coalesce(pin->'data', '{}'::jsonb) || jsonb_build_object('pinned', true))
      where shipment_id = p_ship and node_id = p_node;
      perform public.fn_flow_log(p_ship, p_node, 'PINNED_OUTPUT_USED');
      perform public.fn_flow_finish(p_ship, p_node, null);
    elsif sh.is_test and (n.kind = 'EMAIL' or not coalesce((opts->>'live_calls')::boolean, false)) then
      if n.kind = 'EMAIL' then
        dry := jsonb_build_object('dry_run', true,
          'to', (select coalesce(jsonb_agg(public.fn_flow_render(p_ship, v)), '[]'::jsonb) from jsonb_array_elements_text(coalesce(n.config->'to','[]')) v),
          'subject', public.fn_flow_render(p_ship, coalesce(n.config->>'subject', n.label, 'Notification')),
          'body', public.fn_flow_render(p_ship, coalesce(n.config->>'body', '')));
      else
        dry := jsonb_build_object('dry_run', true, 'method', coalesce(n.config->>'method', 'POST'), 'url', public.fn_flow_render(p_ship, n.config->>'url'),
          'body', public.fn_flow_render(p_ship, n.config->>'body'));
      end if;
      update public.shipment_flow set data = data || jsonb_build_object('output', dry) where shipment_id = p_ship and node_id = p_node;
      perform public.fn_flow_log(p_ship, p_node, 'DRY_RUN', jsonb_build_object('note', case when n.kind = 'EMAIL' then 'Test run: the email was not sent' else 'Test run: the outside tool was not called' end));
      perform public.fn_flow_finish(p_ship, p_node, null);
    else
      perform public.fn_flow_dispatch(p_ship, p_node);
    end if;
  elsif n.kind = 'WAIT' then
    if sh.is_test and (pin is not null or coalesce((opts->>'skip_waits')::boolean, true)) then
      perform public.fn_flow_log(p_ship, p_node, 'WAIT_SKIPPED', jsonb_build_object('note', 'Test run: the wait was skipped'));
      perform public.fn_flow_finish(p_ship, p_node, null);
    else
      amt := coalesce(nullif(n.config->>'amount','')::numeric, 1); unit := coalesce(n.config->>'unit', 'days');
      until := now() + case unit when 'minutes' then make_interval(mins => amt::int) when 'hours' then make_interval(hours => amt::int) else make_interval(days => amt::int) end;
      update public.shipment_flow set status = 'WAITING', wait_until = until where shipment_id = p_ship and node_id = p_node;
      perform public.fn_flow_log(p_ship, p_node, 'WAITING', jsonb_build_object('until', until));
    end if;
  elsif n.kind in ('SUBFLOW','AI_AGENT','AI_ROUTER','AI_EXTRACT','AI_WRITE','AI_GUARD') then
    perform public.fn_flow_enter_ext(p_ship, p_node);
  elsif n.kind = 'END' then
    perform public.fn_flow_finish(p_ship, p_node, null); perform public.fn_flow_close_moot(p_ship);
    if not exists (select 1 from public.shipment_flow where shipment_id = p_ship and status in ('ACTIVE','WAITING','RETRY','FAILED')) then
      update public.shipments set completed_at = coalesce(completed_at, now()), flow_status = 'COMPLETED', status = 'COMPLETED' where id = p_ship;
      perform public.fn_flow_log(p_ship, null, 'RUN_COMPLETED');
      if sh.parent_ship is not null then perform public.fn_flow_child_done(p_ship); end if;
    end if;
  end if;
end $function$;

-- A box with an arrow back is still needed while the box behind that arrow is done.
CREATE OR REPLACE FUNCTION public.fn_flow_close_moot(p_ship uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare sh public.shipments; n record; cnt int := 0; v int; back uuid[];
begin
  select * into sh from public.shipments where id = p_ship;
  v := coalesce(sh.flow_version, 0);
  select coalesce(array_agg(k.edge_id), '{}') into back
    from (select e.to_node from public.workflow_edges e where e.template_id = sh.template_id and e.version = v group by e.to_node having count(*) > 1) h
    cross join lateral public.fn_flow_back_edges(h.to_node) k;
  for n in
    with recursive live as (
      select f.node_id from public.shipment_flow f
      where f.shipment_id = p_ship and f.status in ('ACTIVE','WAITING')
    ), reach(node_id) as (
      select node_id from live
      union
      select e.to_node from public.workflow_edges e join reach r on r.node_id = e.from_node
      where e.template_id = sh.template_id and e.version = v
    )
    select w.id, w.step_id from public.workflow_nodes w
    where w.template_id = sh.template_id and w.version = v and w.kind in ('TASK','DECISION','APPROVAL')
      and not exists (select 1 from public.shipment_flow f where f.shipment_id = p_ship and f.node_id = w.id and f.status not in ('ACTIVE','WAITING'))
      and (
        -- A
        (exists (select 1 from public.workflow_edges e where e.from_node = w.id)
         and not exists (select 1 from public.workflow_edges e where e.from_node = w.id
                         -- an arrow that leads back opens a box again, so it still counts
                         and (e.id = any(back) or not exists (select 1 from public.shipment_flow f2 where f2.shipment_id = p_ship and f2.node_id = e.to_node))))
        or
        -- B
        (not exists (select 1 from public.shipment_flow f3 where f3.shipment_id = p_ship and f3.node_id = w.id)
         and not exists (select 1 from reach r where r.node_id = w.id))
      )
  loop
    if exists (select 1 from public.shipment_flow where shipment_id = p_ship and node_id = n.id) then
      update public.shipment_flow set status = 'SKIPPED', done_at = now(), updated_at = now() where shipment_id = p_ship and node_id = n.id;
    else
      insert into public.shipment_flow (shipment_id, node_id, status, done_at) values (p_ship, n.id, 'SKIPPED', now());
    end if;
    if n.step_id is not null then
      update public.shipment_steps set status = 'SKIPPED',
        notes = concat_ws(' · ', nullif(notes, ''), 'No longer needed: the process moved on without it')
      where shipment_id = p_ship and step_id = n.step_id and status not in ('COMPLETED','SKIPPED');
    end if;
    perform public.fn_flow_log(p_ship, n.id, 'SKIPPED', jsonb_build_object('reason', 'no longer needed'));
    cnt := cnt + 1;
  end loop;
  return cnt;
end $function$;

-- Resuming a run: a box that a loop opened again is not passed on twice.
CREATE OR REPLACE FUNCTION public.fn_run_continue(p_ship uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare f record; e record;
begin
  for f in select node_id, status from public.shipment_flow where shipment_id = p_ship and status in ('DONE','SKIPPED') order by seq loop
    -- a loop may have opened this box again in the meantime
    if not exists (select 1 from public.shipment_flow where shipment_id = p_ship and node_id = f.node_id and status = f.status) then continue; end if;
    if exists (select 1 from public.workflow_edges x where x.from_node = f.node_id
               and not exists (select 1 from public.workflow_run_edges re where re.shipment_id = p_ship and re.edge_id = x.id)) then
      if f.status = 'DONE' then perform public.fn_flow_route(p_ship, f.node_id);
      else
        for e in select id, to_node from public.workflow_edges where from_node = f.node_id loop
          insert into public.workflow_run_edges(shipment_id, edge_id, fired) values (p_ship, e.id, false) on conflict do nothing;
          perform public.fn_flow_try_enter(p_ship, e.to_node);
        end loop;
      end if;
    end if;
  end loop;
end $function$;

-- The check of a process: a loop is fine now, except one with two ways in.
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
  if exists (with recursive back(edge_id) as materialized (
               select k.edge_id from (select e.to_node from public.workflow_edges e where e.template_id = p_template and e.version = 0 group by e.to_node having count(*) > 1) h
               cross join lateral public.fn_flow_back_edges(h.to_node) k),
             walk(a, b) as (
               select e.from_node, e.to_node from public.workflow_edges e where e.template_id = p_template and e.version = 0 and e.id not in (select edge_id from back)
               union select w.a, e.to_node from public.workflow_edges e join walk w on w.b = e.from_node where e.id not in (select edge_id from back))
             select 1 from walk where a = b) then
    return query select 'WARNING'::text, null::uuid, 'Two paths lead into the same loop at different boxes, so a run stops there. Let every path enter the loop at the same box.'::text; end if;
end $function$;

select public.fn_app_change_note('Processes', 'A process may have an arrow back to an earlier step, for example an L/C amendment that leads back to the advice of the bank. The run no longer stops in front of that step, and when the arrow is taken, the steps in between open again and can be filled in again. What was filled in before stays in the history. Everybody who works on shipments uses it, in the tasks and in the process editor.');
