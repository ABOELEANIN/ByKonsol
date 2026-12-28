-- The page SHIPMENTS shows one status at a time (docs/adr/0054). public.shipments.status says only whether a shipment is open: where
-- it stands is the phase of the first step that is not done yet.
create or replace function public.fn_shipment_board(p_tab text default null, p_module text default null, p_search text default null, p_page integer default 1) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare v_t uuid := public.current_tenant_id(); v_off uuid[] := coalesce(public.fn_my_modules_off(), '{}'); v_size constant int := 25; v_find text := lower(btrim(coalesce(p_search, ''))); v jsonb;
begin
  if auth.uid() is null or v_t is null then return null; end if;
  with s as materialized (
    select s.id, s.reference, s.status::text as status, s.is_request, s.asked_by_party, s.created_at, s.updated_at, s.completed_at, s.mot_code, s.port_of_loading, s.port_of_discharge, s.description, m.code::text as module, c.legal_name_en as party, n.due_at, n.place,
      case when s.status::text in ('COMPLETED', 'CANCELLED') then s.status::text when s.is_request then 'REQUEST'
        when s.status::text = 'ON_HOLD' or s.flow_status = 'PAUSED' then 'ON_HOLD' else coalesce(n.phase, 'ORDER') end as tab
    from public.shipments s join public.modules m on m.id = s.module_id left join core.organizations c on c.organization_id = s.counterparty_id
      -- the first step that can be worked on; else the first that waits; else, with every step done, the last one
      left join lateral (select upper(btrim(h.name)) as phase, h.position as place, case when x.open = 0 then q.due_at end as due_at
        from public.shipment_steps q join public.steps t on t.id = q.step_id join public.phases h on h.id = t.phase_id
          cross join lateral (select case when q.status::text in ('PENDING', 'IN_PROGRESS', 'WAITING_EXTERNAL', 'ON_HOLD') then 0 when q.status::text = 'BLOCKED' then 1 else 2 end as open) x
        where q.shipment_id = s.id order by x.open, case when x.open = 2 then -h.position else h.position end, case when x.open = 2 then -t.position else t.position end limit 1) n on not s.is_request and s.status::text not in ('COMPLETED', 'CANCELLED')
    where s.tenant_id = v_t and not s.is_test and s.loaded_on is null and s.module_id <> all (v_off)
  ), f as materialized (
    select s.*, s.tab not in ('REQUEST', 'ON_HOLD', 'COMPLETED', 'CANCELLED') and coalesce(s.due_at < now(), false) as late from s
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
        'created', k.created_at, 'closed', k.completed_at, 'due', k.due_at, 'late', k.late, 'pol', k.port_of_loading, 'pod', k.port_of_discharge,
        'missing', case when k.tab = 'REQUEST' then ops.fn_request_missing(k.id) end, 'orders', o.list, 'etd', w.etd, 'atd', w.atd, 'eta', w.eta, 'ata', w.ata,
        'done', y.done, 'all', y.total, 'steps', y.open) order by k.nr)
      from k
        left join lateral (select coalesce(jsonb_agg(distinct coalesce(p.order_no, q.order_no)), '[]') as list from ops.shipment_order x left join public.purchase_orders p on p.id = x.po_id left join public.sales_orders q on q.id = x.so_id where x.shipment_id = k.id) o on true
        left join lateral (select max(x.planned_at) filter (where x.event_code = 'DEPARTURE') as etd, max(x.actual_at) filter (where x.event_code = 'DEPARTURE') as atd, max(x.planned_at) filter (where x.event_code = 'ARRIVAL') as eta, max(x.actual_at) filter (where x.event_code = 'ARRIVAL') as ata from ops.milestone x where x.shipment_id = k.id) w on true
        left join lateral (select count(*) filter (where q.status::text in ('COMPLETED', 'SKIPPED')) as done, count(*) as total,
            coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'name', t.name, 'status', q.status, 'due', q.due_at, 'may', public.can_act_on_shipment_step(q.id)) order by h.position, t.position) filter (where q.status::text in ('PENDING', 'IN_PROGRESS', 'WAITING_EXTERNAL', 'ON_HOLD') and k.tab not in ('COMPLETED', 'CANCELLED')), '[]') as open
          from public.shipment_steps q join public.steps t on t.id = q.step_id join public.phases h on h.id = t.phase_id where q.shipment_id = k.id) y on true), '[]')) into v;
  return v;
end $$;
revoke all on function public.fn_shipment_board(text, text, text, integer) from public, anon;
grant execute on function public.fn_shipment_board(text, text, text, integer) to authenticated, service_role;

select public.fn_app_change_note('Shipments', 'The page SHIPMENTS (/shipments) has one tab for each status: SHIPPING REQUESTS, ORDER, CUSTOMS, TRANSPORT, DELIVERY, ON HOLD, COMPLETED, CANCELLED. Each tab says how many shipments are in it and how many are late. A shipment opens under its line with the step that waits and its form; a shipping request opens with what it still needs. Filters: module and search by reference, organization or order number.');
