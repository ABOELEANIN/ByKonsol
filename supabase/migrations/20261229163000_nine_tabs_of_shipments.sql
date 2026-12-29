-- The page SHIPMENTS has nine tabs in the order of the work (docs/adr/0054): the two of a shipping request, those of a shipment by its booking and its days, and its end.
set local lock_timeout = '3s';
CREATE OR REPLACE FUNCTION public.fn_shipment_board(p_tab text DEFAULT NULL::text, p_module text DEFAULT NULL::text, p_search text DEFAULT NULL::text, p_page integer DEFAULT 1)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := public.current_tenant_id(); v_off uuid[] := coalesce(public.fn_my_modules_off(), '{}'); v_size constant int := 25; v_find text := lower(btrim(coalesce(p_search, ''))); v jsonb;
  -- the names of before still open their tab: they stand in saved addresses
  v_tab text := case p_tab when 'REQUEST' then 'TRIGGER' when 'ON_THE_WAY' then 'JOURNEY' when 'COMPLETED' then 'DELIVERED' else nullif(p_tab, '') end;
begin
  if auth.uid() is null or v_t is null then return null; end if;
  with s as materialized (
    select s.id, s.reference, s.status::text as status, s.is_request, s.asked_by_party, s.created_at, s.updated_at, coalesce(s.completed_at, w.delivered) as completed_at, s.mot_code, s.port_of_loading, s.port_of_discharge, s.description, m.code::text as module, c.legal_name_en as party, coalesce(n.due_at, w.due) as due_at, coalesce(n.place, w.place) as place, w.booking, n.phase is null as by_day,
      case when s.status::text = 'COMPLETED' then 'DELIVERED' when s.status::text = 'CANCELLED' then 'CANCELLED'
        when s.is_request then case when s.mot_code is null or l.planned_at is null then 'TRIGGER' else 'PLANNING' end
        when s.status::text = 'ON_HOLD' or s.flow_status = 'PAUSED' then 'ON_HOLD' else coalesce(n.phase, w.tab) end as tab
    from public.shipments s join public.modules m on m.id = s.module_id left join core.organizations c on c.organization_id = s.counterparty_id left join ops.shipment_plan l on l.shipment_id = s.id and s.is_request
      -- the first step that can be worked on; else the first that waits; else, with every step done, the last one
      left join lateral (select upper(btrim(h.name)) as phase, h.position as place, case when x.open = 0 then q.due_at end as due_at
        from public.shipment_steps q join public.steps t on t.id = q.step_id join public.phases h on h.id = t.phase_id
          cross join lateral (select case when q.status::text in ('PENDING', 'IN_PROGRESS', 'WAITING_EXTERNAL', 'ON_HOLD') then 0 when q.status::text = 'BLOCKED' then 1 else 2 end as open) x
        where q.shipment_id = s.id order by x.open, case when x.open = 2 then -h.position else h.position end, case when x.open = 2 then -t.position else t.position end limit 1) n on not s.is_request and s.status::text not in ('COMPLETED', 'CANCELLED')
      -- without steps of a process: its booking and the days of its way say where it stands, and which day comes next. An export passes customs before it leaves
      left join lateral (select x.tab, x.booking, x.delivered, case x.tab when 'SHIPMENT' then 1 when 'JOURNEY' then 2 when 'ARRIVED' then 3 when 'CUSTOMS' then 4 else 5 end as place,
          case when x.tab in ('SHIPMENT', 'JOURNEY') then case when x.atd is not null then x.eta else x.etd end end as due
        from (select d.*, case when d.delivered is not null then 'DELIVERED' when d.ata is not null then case when d.declared is not null and m.code::text = 'FIN' then 'CUSTOMS' else 'ARRIVED' end
              when d.atd is not null or d.booking <> 'NONE' then 'JOURNEY' else 'SHIPMENT' end as tab
          from (select max(x.planned_at) filter (where x.event_code = 'DEPARTURE') as etd, max(x.actual_at) filter (where x.event_code = 'DEPARTURE') as atd, max(x.planned_at) filter (where x.event_code = 'ARRIVAL') as eta, max(x.actual_at) filter (where x.event_code = 'ARRIVAL') as ata,
              max(x.actual_at) filter (where x.event_code = 'CUSTOMS_DECLARED') as declared, max(x.actual_at) filter (where x.event_code = 'DELIVERED') as delivered,
              coalesce((select case when b.answered_at is null then 'ASKED' else 'ANSWERED' end from ops.booking b where b.shipment_id = s.id), 'NONE') as booking from ops.milestone x where x.shipment_id = s.id) d) x) w on not s.is_request and s.status::text not in ('COMPLETED', 'CANCELLED')
    where s.tenant_id = v_t and not s.is_test and s.loaded_on is null and s.module_id <> all (v_off)
  ), f as materialized (
    select s.*, not s.is_request and s.tab not in ('ON_HOLD', 'DELIVERED', 'CANCELLED') and coalesce(s.due_at + case when s.by_day then interval '1 day' else interval '0' end < now(), false) as late from s
    where (coalesce(p_module, '') = '' or s.module = p_module)
      and (v_find = '' or strpos(lower(concat_ws(' ', s.reference, s.party, s.description)), v_find) > 0
        or exists (select 1 from ops.shipment_order o left join public.purchase_orders p on p.id = o.po_id left join public.sales_orders q on q.id = o.so_id where o.shipment_id = s.id and strpos(lower(concat_ws(' ', p.order_no, q.order_no)), v_find) > 0))
  ), g as (select f.tab as key, count(*) as n, count(*) filter (where f.late) as late, min(f.place) as place from f group by f.tab),
  -- the tab that was asked for; without one the first that has something in it
  a as (select coalesce(v_tab, (select g.key from g order by case g.key when 'TRIGGER' then 0 when 'PLANNING' then 1 when 'DELIVERED' then 3 when 'ON_HOLD' then 4 when 'CANCELLED' then 5 else 2 end, g.place, g.key limit 1), 'TRIGGER') as tab),
  r as (select f.*, row_number() over (order by case when f.tab in ('DELIVERED', 'CANCELLED') then coalesce(f.completed_at, f.updated_at) end desc nulls last, f.due_at nulls last, f.created_at desc, f.id) as nr from f, a where f.tab = a.tab),
  k as (select r.* from r order by r.nr limit v_size offset (greatest(coalesce(p_page, 1), 1) - 1) * v_size)
  select jsonb_build_object('tab', (select a.tab from a), 'size', v_size,
    'tabs', coalesce((select jsonb_agg(jsonb_build_object('key', g.key, 'n', g.n, 'late', g.late) order by g.place, g.key) from g), '[]'),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'ref', k.reference, 'equipment', public.fn_equipment_said(k.id), 'module', k.module, 'mot', k.mot_code, 'party', k.party, 'by_party', k.asked_by_party, 'request', k.is_request, 'about', k.description,
        'created', k.created_at, 'closed', k.completed_at, 'due', k.due_at, 'late', k.late, 'booking', k.booking, 'pol', k.port_of_loading, 'pod', k.port_of_discharge,
        'missing', case when k.tab in ('TRIGGER', 'PLANNING') and k.is_request then ops.fn_request_missing(k.id) end, 'orders', o.list, 'etd', w.etd, 'atd', w.atd, 'eta', w.eta, 'ata', w.ata,
        'done', y.done, 'all', y.total, 'steps', y.open) order by k.nr)
      from k
        left join lateral (select coalesce(jsonb_agg(distinct coalesce(p.order_no, q.order_no)), '[]') as list from ops.shipment_order x left join public.purchase_orders p on p.id = x.po_id left join public.sales_orders q on q.id = x.so_id where x.shipment_id = k.id) o on true
        left join lateral (select max(x.planned_at) filter (where x.event_code = 'DEPARTURE') as etd, max(x.actual_at) filter (where x.event_code = 'DEPARTURE') as atd, max(x.planned_at) filter (where x.event_code = 'ARRIVAL') as eta, max(x.actual_at) filter (where x.event_code = 'ARRIVAL') as ata from ops.milestone x where x.shipment_id = k.id) w on true
        left join lateral (select count(*) filter (where q.status::text in ('COMPLETED', 'SKIPPED')) as done, count(*) as total,
            coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'name', t.name, 'status', q.status, 'due', q.due_at, 'may', public.can_act_on_shipment_step(q.id)) order by h.position, t.position) filter (where q.status::text in ('PENDING', 'IN_PROGRESS', 'WAITING_EXTERNAL', 'ON_HOLD') and k.tab not in ('DELIVERED', 'CANCELLED')), '[]') as open
          from public.shipment_steps q join public.steps t on t.id = q.step_id join public.phases h on h.id = t.phase_id where q.shipment_id = k.id) y on true), '[]')) into v;
  return v;
end $function$;

select public.fn_app_change_note('Shipments', 'The page /shipments has nine tabs, in the order of the work: 1_TRIGGER (shipping requests without a planned movement), 2_PLANNING (requests with a movement, until they are loaded on a shipment), 3_SHIPMENT (shipments without a booking request), 4_JOURNEY (booking requested or goods on the way), 5_ARRIVED, 6_CUSTOMS (an import that arrived and is declared to customs), 7_DELIVERED (goods delivered or shipment completed), 8_ON HOLD and 9_CANCELLED. The Logistics team, managers, Purchasing and Sales use them. The bar ACT AS now says when acting for somebody else has ended after 2 hours.');
