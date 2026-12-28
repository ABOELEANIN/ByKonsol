-- The four processes of before (Import, Export, Local purchase, Local sale) go, with their steps, forms, drawings and runs:
-- FIN, FOU, LIN and LOU are the steps of the owner now, THE TRIGGER, THE PLAN, THE SHIPMENT and THE JOURNEY (docs/adr/0057).
-- A process that an organization built itself stays as it is. The shipments stay, with everything that is not a step.
set local lock_timeout = '5s';

-- A shipment without steps stands in the list where its journey stands.
CREATE OR REPLACE FUNCTION public.fn_shipment_board(p_tab text DEFAULT NULL::text, p_module text DEFAULT NULL::text, p_search text DEFAULT NULL::text, p_page integer DEFAULT 1)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := public.current_tenant_id(); v_off uuid[] := coalesce(public.fn_my_modules_off(), '{}'); v_size constant int := 25; v_find text := lower(btrim(coalesce(p_search, ''))); v jsonb;
begin
  if auth.uid() is null or v_t is null then return null; end if;
  with s as materialized (
    select s.id, s.reference, s.status::text as status, s.is_request, s.asked_by_party, s.created_at, s.updated_at, s.completed_at, s.mot_code, s.port_of_loading, s.port_of_discharge, s.description, m.code::text as module, c.legal_name_en as party, coalesce(n.due_at, w.due) as due_at, coalesce(n.place, w.place) as place, w.booking, n.phase is null as by_day,
      case when s.status::text in ('COMPLETED', 'CANCELLED') then s.status::text when s.is_request then 'REQUEST'
        when s.status::text = 'ON_HOLD' or s.flow_status = 'PAUSED' then 'ON_HOLD' else coalesce(n.phase, w.tab) end as tab
    from public.shipments s join public.modules m on m.id = s.module_id left join core.organizations c on c.organization_id = s.counterparty_id
      -- the first step that can be worked on; else the first that waits; else, with every step done, the last one
      left join lateral (select upper(btrim(h.name)) as phase, h.position as place, case when x.open = 0 then q.due_at end as due_at
        from public.shipment_steps q join public.steps t on t.id = q.step_id join public.phases h on h.id = t.phase_id
          cross join lateral (select case when q.status::text in ('PENDING', 'IN_PROGRESS', 'WAITING_EXTERNAL', 'ON_HOLD') then 0 when q.status::text = 'BLOCKED' then 1 else 2 end as open) x
        where q.shipment_id = s.id order by x.open, case when x.open = 2 then -h.position else h.position end, case when x.open = 2 then -t.position else t.position end limit 1) n on not s.is_request and s.status::text not in ('COMPLETED', 'CANCELLED')
      -- without steps of a process: where THE JOURNEY stands, and the next day of its way
      left join lateral (select case when d.ata is not null then 'ARRIVED' when d.atd is not null then 'ON_THE_WAY' else 'JOURNEY' end as tab, case when d.ata is not null then 3 when d.atd is not null then 2 else 1 end as place,
          case when d.ata is not null then null when d.atd is not null then d.eta else d.etd end as due, coalesce(d.booking, 'NONE') as booking
        from (select max(x.planned_at) filter (where x.event_code = 'DEPARTURE') as etd, max(x.actual_at) filter (where x.event_code = 'DEPARTURE') as atd, max(x.planned_at) filter (where x.event_code = 'ARRIVAL') as eta, max(x.actual_at) filter (where x.event_code = 'ARRIVAL') as ata,
            (select case when b.answered_at is null then 'ASKED' else 'ANSWERED' end from ops.booking b where b.shipment_id = s.id) as booking from ops.milestone x where x.shipment_id = s.id) d) w on not s.is_request and s.status::text not in ('COMPLETED', 'CANCELLED')
    where s.tenant_id = v_t and not s.is_test and s.loaded_on is null and s.module_id <> all (v_off)
  ), f as materialized (
    select s.*, s.tab not in ('REQUEST', 'ON_HOLD', 'COMPLETED', 'CANCELLED') and coalesce(s.due_at + case when s.by_day then interval '1 day' else interval '0' end < now(), false) as late from s
    where (coalesce(p_module, '') = '' or s.module = p_module)
      and (v_find = '' or strpos(lower(concat_ws(' ', s.reference, s.party, s.description)), v_find) > 0
        or exists (select 1 from ops.shipment_order o left join public.purchase_orders p on p.id = o.po_id left join public.sales_orders q on q.id = o.so_id where o.shipment_id = s.id and strpos(lower(concat_ws(' ', p.order_no, q.order_no)), v_find) > 0))
  ), g as (select f.tab as key, count(*) as n, count(*) filter (where f.late) as late, min(f.place) as place from f group by f.tab),
  -- the tab that was asked for; without one the first that has something in it
  a as (select coalesce(nullif(p_tab, ''), (select g.key from g order by case g.key when 'REQUEST' then 0 when 'ON_HOLD' then 2 when 'COMPLETED' then 3 when 'CANCELLED' then 4 else 1 end, g.place, g.key limit 1), 'REQUEST') as tab),
  r as (select f.*, row_number() over (order by case when f.tab in ('COMPLETED', 'CANCELLED') then coalesce(f.completed_at, f.updated_at) end desc nulls last, f.due_at nulls last, f.created_at desc, f.id) as nr from f, a where f.tab = a.tab),
  k as (select r.* from r order by r.nr limit v_size offset (greatest(coalesce(p_page, 1), 1) - 1) * v_size)
  select jsonb_build_object('tab', (select a.tab from a), 'size', v_size,
    'tabs', coalesce((select jsonb_agg(jsonb_build_object('key', g.key, 'n', g.n, 'late', g.late) order by g.place, g.key) from g), '[]'),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'ref', k.reference, 'equipment', public.fn_equipment_said(k.id), 'module', k.module, 'mot', k.mot_code, 'party', k.party, 'by_party', k.asked_by_party, 'request', k.is_request, 'about', k.description,
        'created', k.created_at, 'closed', k.completed_at, 'due', k.due_at, 'late', k.late, 'booking', k.booking, 'pol', k.port_of_loading, 'pod', k.port_of_discharge,
        'missing', case when k.tab = 'REQUEST' then ops.fn_request_missing(k.id) end, 'orders', o.list, 'etd', w.etd, 'atd', w.atd, 'eta', w.eta, 'ata', w.ata,
        'done', y.done, 'all', y.total, 'steps', y.open) order by k.nr)
      from k
        left join lateral (select coalesce(jsonb_agg(distinct coalesce(p.order_no, q.order_no)), '[]') as list from ops.shipment_order x left join public.purchase_orders p on p.id = x.po_id left join public.sales_orders q on q.id = x.so_id where x.shipment_id = k.id) o on true
        left join lateral (select max(x.planned_at) filter (where x.event_code = 'DEPARTURE') as etd, max(x.actual_at) filter (where x.event_code = 'DEPARTURE') as atd, max(x.planned_at) filter (where x.event_code = 'ARRIVAL') as eta, max(x.actual_at) filter (where x.event_code = 'ARRIVAL') as ata from ops.milestone x where x.shipment_id = k.id) w on true
        left join lateral (select count(*) filter (where q.status::text in ('COMPLETED', 'SKIPPED')) as done, count(*) as total,
            coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'name', t.name, 'status', q.status, 'due', q.due_at, 'may', public.can_act_on_shipment_step(q.id)) order by h.position, t.position) filter (where q.status::text in ('PENDING', 'IN_PROGRESS', 'WAITING_EXTERNAL', 'ON_HOLD') and k.tab not in ('COMPLETED', 'CANCELLED')), '[]') as open
          from public.shipment_steps q join public.steps t on t.id = q.step_id join public.phases h on h.id = t.phase_id where q.shipment_id = k.id) y on true), '[]')) into v;
  return v;
end $function$;

-- The four templates stay as the names of the four flows: a shipment belongs to one of them. Nothing else of them stays.
do $do$
declare byk constant uuid := 'a1000000-0000-0000-0000-000000000001'; v_tpl uuid[]; v_nodes uuid[]; v_steps uuid[]; v_phases uuid[]; v_ships uuid[]; v_ss uuid[]; v_edges uuid[]; v_left integer; v_gone text[];
begin
  select array_agg(t.id) into v_tpl from public.templates t where t.tenant_id = byk and t.is_default and t.name in ('Import process', 'Export process', 'Local purchase process', 'Local sale process');
  if v_tpl is null then return; end if; -- an empty database
  -- nobody saves a step or a change of the demo while this runs
  lock table core.demo_change, public.shipment_steps, public.shipment_flow in share row exclusive mode;
  select coalesce(array_agg(p.id), '{}') into v_phases from public.phases p where p.template_id = any (v_tpl);
  select coalesce(array_agg(s.id), '{}') into v_steps from public.steps s where s.phase_id = any (v_phases);
  select coalesce(array_agg(n.id), '{}') into v_nodes from public.workflow_nodes n where n.template_id = any (v_tpl);
  select coalesce(array_agg(e.id), '{}') into v_edges from public.workflow_edges e where e.template_id = any (v_tpl);
  select coalesce(array_agg(s.id), '{}') into v_ships from public.shipments s where s.template_id = any (v_tpl);
  select coalesce(array_agg(x.id), '{}') into v_ss from public.shipment_steps x where x.step_id = any (v_steps) or x.shipment_id = any (v_ships);

  -- Thousands of rows that nobody wrote by hand: no log line, message or task for each of them. So the rows that hang on them are named here one by one.
  set local session_replication_role = replica;
  update public.quotations x set shipment_step_id = null where x.shipment_step_id = any (v_ss);
  update public.bl_checks x set shipment_step_id = case when x.shipment_step_id = any (v_ss) then null else x.shipment_step_id end, instruction_step_id = case when x.instruction_step_id = any (v_ss) then null else x.instruction_step_id end
    where x.shipment_step_id = any (v_ss) or x.instruction_step_id = any (v_ss);
  update public.wa_messages x set shipment_step_id = null where x.shipment_step_id = any (v_ss);
  delete from public.form_records x where x.shipment_step_id = any (v_ss);
  delete from public.workflow_run_edges x where x.shipment_id = any (v_ships) or x.edge_id = any (v_edges);
  delete from public.workflow_ai_actions x where x.node_id = any (v_nodes);
  delete from public.workflow_notifications x where x.node_id = any (v_nodes) or x.link_ss = any (v_ss);
  delete from public.workflow_events x where x.shipment_id = any (v_ships) or x.node_id = any (v_nodes);
  delete from public.shipment_flow x where x.shipment_id = any (v_ships) or x.node_id = any (v_nodes);
  delete from public.shipment_steps x where x.id = any (v_ss);
  update public.shipments x set flow_status = null, flow_version = null, flow_error = null where x.id = any (v_ships) and (x.flow_status is not null or x.flow_version is not null);

  delete from public.workflow_edges x where x.id = any (v_edges);
  delete from public.workflow_nodes x where x.id = any (v_nodes);
  delete from public.workflow_changes x where x.template_id = any (v_tpl);
  delete from public.workflow_publishes x where x.template_id = any (v_tpl);
  delete from public.workflow_snapshots x where x.template_id = any (v_tpl);
  delete from public.workflow_annotations x where x.template_id = any (v_tpl);
  delete from public.workflow_schedules x where x.template_id = any (v_tpl);
  delete from public.step_form_fields x where x.step_id = any (v_steps);
  delete from public.step_dependencies x where x.step_id = any (v_steps) or x.depends_on_step_id = any (v_steps);
  delete from public.step_assignments x where x.step_id = any (v_steps);
  delete from public.document_types x where x.step_id = any (v_steps);
  delete from public.step_receivers x where x.step_id = any (v_steps);
  delete from public.form_counters x where x.step_id = any (v_steps);
  delete from public.steps x where x.id = any (v_steps);
  delete from public.phases x where x.id = any (v_phases);
  update public.templates t set name = m.name, description = null, flow_version = 0, flow_published_at = null, flow_dirty = false, updated_at = now() from public.modules m where m.id = t.module_id and t.id = any (v_tpl);

  -- the reset of the demo puts back what visitors changed: not these rows, and not the old run of a shipment
  delete from core.demo_change c where c.table_name = any (array['public.form_records', 'public.workflow_run_edges', 'public.workflow_events', 'public.workflow_notifications', 'public.shipment_flow', 'public.shipment_steps', 'public.workflow_nodes', 'public.workflow_edges',
    'public.step_form_fields', 'public.steps', 'public.phases', 'public.templates', 'public.workflow_changes', 'public.workflow_publishes']);
  update core.demo_change c set old_row = c.old_row || '{"flow_status": null, "flow_version": null, "flow_error": null}' where c.table_name = 'public.shipments' and c.old_row is not null;
  update core.demo_change c set old_row = c.old_row || '{"shipment_step_id": null}' where c.table_name in ('public.quotations', 'public.bl_checks', 'public.wa_messages') and c.old_row ? 'shipment_step_id';
  update core.demo_change c set old_row = c.old_row || '{"instruction_step_id": null}' where c.table_name = 'public.bl_checks' and c.old_row ? 'instruction_step_id';
  set local session_replication_role = origin;

  -- no row of any table may point at what is gone: every foreign key to these tables is asked
  declare f record;
  begin
    for f in select c.conrelid::regclass as child, c.confrelid::regclass as parent, a.attname as col, b.attname as key from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1] join pg_attribute b on b.attrelid = c.confrelid and b.attnum = c.confkey[1]
        where c.contype = 'f' and cardinality(c.conkey) = 1 and c.confrelid in ('public.phases'::regclass, 'public.steps'::regclass, 'public.shipment_steps'::regclass, 'public.workflow_nodes'::regclass, 'public.workflow_edges'::regclass, 'public.form_records'::regclass, 'public.step_form_fields'::regclass) loop
      execute format('select count(*) from %s x where x.%I is not null and not exists (select 1 from %s y where y.%I = x.%I)', f.child, f.col, f.parent, f.key, f.col) into v_left;
      if v_left > 0 then raise exception '% rows of % still point at %', v_left, f.child, f.parent; end if;
    end loop;
  end;
  update public.cache_versions set version = version + 1, changed_at = now() where list_key is not null;
end $do$;

-- No step is taken out of a running process any more: the function of the last change goes, and the reset of the demo without it.
create or replace function core.fn_demo_put_back(p_by uuid, p_automatic boolean) returns integer language plpgsql security definer set search_path to '' as $$
declare n integer; v_id bigint;
begin
  insert into core.demo_reset (by_user, changes, automatic) values (p_by, 0, p_automatic) returning id into v_id;
  n := core.fn_demo_undo(v_id);
  update core.demo_reset set changes = n where id = v_id;
  delete from core.demo_copy c where c.reset_id not in (select x.reset_id from core.demo_copy x group by x.reset_id order by x.reset_id desc limit 5);
  return n;
end $$;
drop function ops.fn_pass_retired_steps();

select public.fn_app_change_note('Shipments', 'The four recommended processes of before (Import, Export, Local purchase, Local sale) are deleted with their steps, forms and drawings. FIN, FOU, LIN and LOU are now the steps THE TRIGGER, THE PLAN, THE SHIPMENT and THE JOURNEY; more steps follow. On the page /shipments a shipment stands under THE JOURNEY, ON THE WAY or ARRIVED, by its actual departure and arrival, and the page of a shipment shows its four steps. Shipments, orders, goods, routes, bookings, costs and documents stay. A process that an organization builds itself on /templates works as before.');
