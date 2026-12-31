set local lock_timeout = '3s';
-- Returns on the mainland (docs/adr/0086): goods of a customer come back with an LIN, goods go back to a vendor with an LOU. A return
-- belongs to the first shipment and its lines, and all returns together never bring back more than that shipment had.

-- 1. A return and its goods ----------------------------------------------------------------------------------------------------------
create table ops.shipment_return (
  shipment_id uuid primary key references public.shipments (id) on delete cascade,
  tenant_id uuid not null references core.organizations (organization_id),
  first_id uuid not null references public.shipments (id),
  why text not null check (length(btrim(why)) between 1 and 2000),
  request_key uuid unique,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid() references public.users (id) on delete set null,
  check (first_id <> shipment_id)
);
comment on table ops.shipment_return is '[Returns|Logistics|why|shipment_id,first_id,why] A shipping request or shipment that brings goods back: the shipment they came with, and why';
comment on column ops.shipment_return.request_key is 'Made by the page once: the same return sent twice counts once';
create index shipment_return_first_idx on ops.shipment_return (first_id);
create index shipment_return_tenant_idx on ops.shipment_return (tenant_id);
create index shipment_return_by_idx on ops.shipment_return (created_by);
alter table ops.shipment_return enable row level security;
create policy tenant_read on ops.shipment_return for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) and (select public.fn_has_work()));
revoke all on ops.shipment_return from anon, authenticated;
grant select on ops.shipment_return to authenticated;
select audit.fn_attach('ops.shipment_return');

-- a line of a return names the line it came with instead of an order line, so nothing that counts what was shipped of an order counts it
alter table ops.shipment_line add column returned_line_id uuid references ops.shipment_line (id);
alter table ops.shipment_line drop constraint shipment_line_check;
alter table ops.shipment_line add constraint shipment_line_check check (num_nonnulls(po_line_id, so_line_id, returned_line_id) = 1) not valid;
alter table ops.shipment_line validate constraint shipment_line_check;
create index shipment_line_returned_idx on ops.shipment_line (returned_line_id) where returned_line_id is not null;
comment on column ops.shipment_line.returned_line_id is 'On a return: the line of the first shipment whose goods come back';

create function ops.fn_line_order(x ops.shipment_line) returns uuid language sql stable set search_path to '' as $$
  select coalesce(x.po_line_id, x.so_line_id, (select coalesce(f.po_line_id, f.so_line_id) from ops.shipment_line f where f.id = x.returned_line_id)) $$;
comment on function ops.fn_line_order(ops.shipment_line) is 'The order line of the goods, also for goods that come back';

-- what the warehouse loaded or unloaded, less what is on returns; a return that is done counts with what really went
create function ops.fn_returnable(p_line uuid, out had numeric, out back numeric) language sql stable set search_path to '' as $$
  select coalesce((select k.quantity from ops.warehouse_line k join ops.warehouse_work w on w.shipment_id = k.shipment_id and w.done_at is not null where k.shipment_line_id = p_line), 0),
    coalesce((select sum(coalesce(k.quantity, x.quantity)) from ops.shipment_line x join public.shipments h on h.id = x.shipment_id and h.status <> 'CANCELLED'
      left join ops.warehouse_work w on w.shipment_id = x.shipment_id and w.done_at is not null left join ops.warehouse_line k on k.shipment_line_id = x.id and w.shipment_id is not null where x.returned_line_id = p_line), 0) $$;
create function ops.fn_return_kind(p_module text) returns text language sql immutable set search_path to '' as $$ select case p_module when 'LOU' then 'LIN' when 'LIN' then 'LOU' end $$;

-- 2. What reads the goods of a shipment ---------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION ops.trg_shipment_line_order()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare l record; s public.shipments; v_line uuid := coalesce(new.po_line_id, new.so_line_id); v_kind text; v_left numeric; v_more boolean;
begin
  if new.returned_line_id is not null then
    if tg_op = 'UPDATE' and new.returned_line_id is distinct from old.returned_line_id then raise exception 'A return takes only goods of the first shipment' using errcode = 'BKORD'; end if;
    -- two returns of one line come one after the other
    select * into l from ops.shipment_line x where x.id = new.returned_line_id for update;
    select * into s from public.shipments x where x.id = new.shipment_id;
    if s.id is null or l.id is null or l.tenant_id <> s.tenant_id or new.tenant_id <> s.tenant_id then raise exception 'The shipment and the order belong to different organizations' using errcode = '42501'; end if;
    if l.returned_line_id is not null or not exists (select 1 from ops.shipment_return r where r.shipment_id = s.id and r.first_id = l.shipment_id) then raise exception 'A return takes only goods of the first shipment' using errcode = 'BKORD'; end if;
    if s.status = 'CANCELLED' then raise exception 'This shipment is cancelled'; end if;
    new.uom := l.uom;
    v_left := (select r.had - r.back from ops.fn_returnable(l.id) r) + case when tg_op = 'UPDATE' then old.quantity else 0 end;
    if new.quantity > v_left then raise exception 'Only % of this line can still be returned', trim_scale(greatest(v_left, 0)) using errcode = 'BKORD'; end if;
    insert into ops.shipment_order (shipment_id, tenant_id, po_id, so_id)
      select s.id, s.tenant_id, (select q.order_id from public.purchase_order_lines q where q.id = l.po_line_id), (select q.order_id from public.sales_order_lines q where q.id = l.so_line_id) on conflict do nothing;
    return new;
  end if;
  if exists (select 1 from ops.shipment_return r where r.shipment_id = new.shipment_id) then raise exception 'A return takes only goods of the first shipment' using errcode = 'BKORD'; end if;
  if num_nonnulls(new.po_line_id, new.so_line_id) <> 1 then raise exception 'A line of a shipment belongs to one order line'; end if;
  v_more := tg_op = 'INSERT' or new.quantity > old.quantity or (new.po_line_id, new.so_line_id, new.shipment_id, new.tenant_id, new.uom) is distinct from (old.po_line_id, old.so_line_id, old.shipment_id, old.tenant_id, old.uom);
  if not v_more then return new; end if;
  -- the version of the order and the quantity stay as they are until this is done
  if new.po_line_id is not null then
    perform 1 from public.purchase_orders o join public.purchase_order_lines x on x.order_id = o.id where x.id = v_line for share of o; perform 1 from public.purchase_order_lines x where x.id = v_line for update;
  else
    perform 1 from public.sales_orders o join public.sales_order_lines x on x.order_id = o.id where x.id = v_line for share of o; perform 1 from public.sales_order_lines x where x.id = v_line for update;
  end if;
  select * into l from ops.fn_order_lines(array[v_line]);
  select * into s from public.shipments x where x.id = new.shipment_id;
  if l.line_id is null or s.id is null or l.tenant_id <> s.tenant_id or new.tenant_id <> s.tenant_id then raise exception 'The shipment and the order belong to different organizations' using errcode = '42501'; end if;
  v_kind := (select ops.fn_order_kind_of(m.code::text) from public.modules m where m.id = s.module_id);
  if v_kind is distinct from l.kind then raise exception '%', case v_kind when 'PO' then 'An inbound shipment takes goods of purchase orders' when 'SO' then 'An outbound shipment takes goods of sales orders' else 'This kind of shipment has no orders' end; end if;
  if s.status = 'CANCELLED' then raise exception 'This shipment is cancelled'; end if;
  if ops.fn_file_closed(s.id) then raise exception 'The file of this shipment is closed. Open it again first.'; end if;
  new.uom := coalesce(new.uom, l.uom);
  if new.uom <> l.uom then raise exception 'Order % line % is in %', l.order_no, l.line_no, l.uom; end if;
  if l.block is not null then raise exception 'Order % line %: %', l.order_no, l.line_no, ops.fn_block_said(l.block) using errcode = 'BKORD'; end if;
  v_left := l.approved - l.allocated + case when tg_op = 'UPDATE' and coalesce(old.po_line_id, old.so_line_id) = v_line then old.quantity else 0 end;
  if new.quantity > v_left then raise exception 'Only % of this line are left to ship', trim_scale(greatest(v_left, 0)) using errcode = 'BKORD'; end if;
  insert into ops.shipment_order (shipment_id, tenant_id, po_id, so_id) values (s.id, s.tenant_id, case l.kind when 'PO' then l.order_id end, case l.kind when 'SO' then l.order_id end) on conflict do nothing;
  return new;
end $function$;
CREATE OR REPLACE FUNCTION ops.fn_lines_free(p_lines uuid[])
 RETURNS TABLE(shipment_line_id uuid, shipment_id uuid, tenant_id uuid, kind text, order_id uuid, order_line_id uuid, order_no text, line_no integer, item_code text, description text, uom text, ordered numeric, approved numeric, allocated numeric, quantity numeric, gone numeric, moved numeric, why text, more numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with x as materialized (select y.*, ops.fn_line_order(y) as line from ops.shipment_line y where y.id = any (p_lines)),
    l as materialized (select * from ops.fn_order_lines((select array_agg(distinct x.line) from x)))
  select x.id, x.shipment_id, x.tenant_id, l.kind, l.order_id, l.line_id, l.order_no, l.line_no, l.item_code, l.description, x.uom, l.ordered, l.approved, l.allocated, x.quantity,
    least(x.quantity, greatest(v.valid, d.valid)), least(x.quantity, greatest(v.valid + v.settled, d.valid + d.settled)),
    -- a line that was closed after its goods were taken takes no more, and these go on
    case when x.returned_line_id is not null then null when l.block not in ('LINE_CLOSED', 'APPROVAL_CLOSED') then l.block when l.allocated > l.approved then 'TOO_MUCH' end, greatest(0, l.allocated - l.approved)
  from x join l on l.line_id = x.line
    cross join lateral (select coalesce(sum(e.quantity) filter (where e.under_hold is null), 0) as valid, coalesce(sum(e.quantity) filter (where e.under_hold is not null and exists (select 1 from ops.movement_incident i where i.event_id = e.id and i.outcome in ('APPROVED_SINCE', 'FACT'))), 0) as settled
      from ops.shipment_line_event e where e.shipment_line_id = x.id and e.kind = 'DISPATCHED' and e.reverses is null and not exists (select 1 from ops.shipment_line_event r where r.reverses = e.id)) v
    cross join lateral (select coalesce(sum(g.valid_quantity), 0) as valid, coalesce(sum(g.quantity - g.valid_quantity) filter (where exists (select 1 from ops.movement_incident i where i.departure_id = g.id and i.outcome in ('APPROVED_SINCE', 'FACT'))), 0) as settled from ops.line_departure g where g.shipment_line_id = x.id) d
$function$;
CREATE OR REPLACE FUNCTION ops.fn_order_holds(p_shipment uuid)
 RETURNS TABLE(code text, order_no text, line_no integer, detail text)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with s as (select x.id, x.tenant_id, ops.fn_order_kind_of(m.code::text) as kind from public.shipments x join public.modules m on m.id = x.module_id where x.id = public.fn_ship_root(p_shipment) and not x.is_test and x.status <> 'CANCELLED'),
    z as (select l.*, x.quantity from s join ops.shipment_line x on x.shipment_id = s.id and x.returned_line_id is null cross join lateral ops.fn_order_lines(array[coalesce(x.po_line_id, x.so_line_id)]) l)
  select 'NO_ORDER', null::text, null::integer, null::text from s where s.kind is not null and not exists (select 1 from ops.shipment_order o where o.shipment_id = s.id)
  union all select 'NO_GOODS', null, null, null from s where s.kind is not null and exists (select 1 from ops.shipment_order o where o.shipment_id = s.id) and not exists (select 1 from ops.shipment_line x where x.shipment_id = s.id)
  -- a line that was closed after its goods were taken takes no more, and these go on
  union all select distinct z.block, z.order_no, z.line_no, null from z where z.block not in ('LINE_CLOSED', 'APPROVAL_CLOSED')
  union all select 'TOO_MUCH', z.order_no, z.line_no, trim_scale(z.allocated - z.approved)::text from z where z.allocated > z.approved and coalesce(z.block, '') not in ('ORDER_CANCELLED', 'LINE_CANCELLED') group by z.order_no, z.line_no, z.allocated, z.approved
$function$;
CREATE OR REPLACE FUNCTION public.fn_my_booking(p_shipment uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object('id', s.id, 'ref', s.reference, 'from', coalesce(o.legal_name_en, o.legal_name_ar), 'module', m.code, 'mot', s.mot_code, 'category', ops.fn_mode_category(s.mot_code), 'mode', l.mode, 'load', l.load_type, 'equipment', public.fn_equipment_said(s.id), 'route', ops.fn_booking_route(s.id),
    'fields', ops.fn_booking_fields(s.id), 'now', ops.fn_booking_details(s.id), 'open', s.status not in ('COMPLETED', 'CANCELLED') and not ops.fn_shipment_left(s.id), 'booking', ops.fn_booking_said(s.id),
    'cargo', (select jsonb_build_object('kg', c.gross_kg, 'm3', c.volume_m3, 'packages', c.packages) from ops.shipment_cargo c where c.shipment_id = s.id),
    'goods', coalesce((select jsonb_agg(jsonb_build_object('name', g.description, 'qty', x.quantity, 'uom', g.uom) order by g.order_no, g.line_no) from ops.shipment_line x cross join lateral ops.fn_order_lines(array[ops.fn_line_order(x)]) g where x.shipment_id = s.id), '[]'))
    || jsonb_build_object('running', s.status not in ('COMPLETED', 'CANCELLED')) || ops.fn_booking_papers(s.id)
    || jsonb_build_object('fleet', jsonb_build_object('trucks', coalesce((select jsonb_agg(jsonb_build_object('no', v.plate, 'code', v.truck_code) order by v.plate) from ops.provider_vehicle v where v.provider_organization_id = b.provider_organization_id and v.is_active), '[]'),
      'drivers', coalesce((select jsonb_agg(jsonb_build_object('name', d.name, 'phone', d.phone) order by d.name) from ops.provider_driver d where d.provider_organization_id = b.provider_organization_id and d.is_active), '[]')))
  from ops.booking b join public.shipments s on s.id = b.shipment_id join public.modules m on m.id = s.module_id join core.organizations o on o.organization_id = b.tenant_id left join ops.leg l on l.shipment_id = s.id and l.seq = 1
  where s.id = p_shipment and b.provider_organization_id = public.current_tenant_id()
$function$;
CREATE OR REPLACE FUNCTION public.fn_my_tender(p_tender uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object('id', t.id, 'no', t.tender_no, 'from', coalesce(o.legal_name_en, o.legal_name_ar), 'module', m.code, 'mot', s.mot_code, 'incoterm', s.incoterm, 'abroad', m.code::text in ('FIN', 'FOU'),
    'sent', t.sent_at, 'due', t.due_at, 'hours', t.response_hours, 'open', t.status = 'OPEN' and not ops.fn_tender_decided(t.id) and s.status not in ('COMPLETED', 'CANCELLED'),
    'result', case when p.answered_at is not null and t.status = 'OPEN' then (select jsonb_build_object('approved', c.provider_organization_id = p.provider_organization_id, 'carrier', case when c.provider_organization_id = p.provider_organization_id then (select coalesce(k.legal_name_en, k.legal_name_ar) from core.organizations k where k.organization_id = c.carrier_organization_id) end)
      from ops.tender_comparison c where c.tender_id = t.id and c.status = 'APPROVED') end, 'choice', t.carrier_choice, 'ref', p.quote_ref, 'answered', p.answered_at, 'late', coalesce(p.answered_at > t.due_at, false),
    'route', (select jsonb_agg(jsonb_build_object('point', r.point, 'place', r.place) order by r.n) from (values
        (1, 'OFC', (select concat_ws(', ', coalesce(nullif(l.name_en, ''), l.name_ar), nullif(l.city_name, ''), l.country_code) from core.org_locations l where l.site_id = n.origin_site)),
        (2, 'POL', s.port_of_loading), (3, 'POT', case when m.code::text in ('FIN', 'FOU') then (select l.from_code from ops.leg l where l.shipment_id = s.id and l.seq = 2) end), (4, 'POD', s.port_of_discharge), (5, 'POF', n.filing_place),
        (6, 'DFC', (select concat_ws(', ', coalesce(nullif(l.name_en, ''), l.name_ar), nullif(l.city_name, ''), l.country_code) from core.org_locations l where l.site_id = n.destination_site))) r (n, point, place) where nullif(r.place, '') is not null),
    'goods', coalesce((select jsonb_agg(jsonb_build_object('name', g.description, 'qty', x.quantity, 'uom', g.uom) order by g.order_no, g.line_no) from ops.shipment_line x cross join lateral ops.fn_order_lines(array[ops.fn_line_order(x)]) g where x.shipment_id = s.id), '[]'),
    'cargo', (select jsonb_build_object('kg', c.gross_kg, 'm3', c.volume_m3, 'packages', c.packages, 'containers', c.container_count, 'size', c.container_size) from ops.shipment_cargo c where c.shipment_id = s.id),
    'services', (select jsonb_agg(jsonb_build_object('item', y.item_code, 'freight', y.item_code = any (ops.fn_tender_freight(t.id)), 'name', g.description, 'names', goods_services.names(g.organization_uid, g.item_code, g.name_i18n)) order by lower(g.description), y.item_code)
      from ops.tender_service y join goods_services.goods_services g on g.organization_uid = y.organization_uid and g.item_code = y.item_code where y.tender_id = t.id),
    'types', ops.fn_tender_types(t.id),
    'carriers', case when t.carrier_choice = 'LOGISTICS' then (select jsonb_agg(jsonb_build_object('id', c.carrier_organization_id, 'name', coalesce(x.legal_name_en, x.legal_name_ar)) order by c.place) from ops.tender_carrier c join core.organizations x on x.organization_id = c.carrier_organization_id where c.tender_id = t.id)
      else coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by lower(c.name), c.id) from ops.fn_tender_carriers(t.tenant_id, s.mot_code) c), '[]') end,
    'offers', coalesce((select jsonb_agg(jsonb_build_object('carrier', q.carrier, 'type', q.freight_code, 'lines', q.rate_lines, 'total', q.total_rate, 'currency', q.currency, 'days', q.transit_days, 'free', q.free_days, 'departs', q.departs_on, 'until', q.validity_date) order by q.option_number)
      from public.quotations q where q.tender_id = t.id and q.lsp_id = p.provider_organization_id), '[]'))
  from ops.tender_provider p join ops.tender t on t.id = p.tender_id join public.shipments s on s.id = t.shipment_id join public.modules m on m.id = s.module_id join core.organizations o on o.organization_id = t.tenant_id left join ops.shipment_plan n on n.shipment_id = s.id
  where t.id = p_tender and p.provider_organization_id = public.current_tenant_id() and t.sent_at is not null
$function$;
CREATE OR REPLACE FUNCTION public.fn_provider_job(p_job uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v uuid := ops.fn_provider_me(); v_money boolean := ops.fn_provider_money(); j ops.provider_job; s public.shipments; v_module text;
begin
  select * into j from ops.provider_job x where x.id = p_job and x.provider_organization_id = v;
  if j.id is null then return null; end if;
  select * into s from public.shipments x where x.id = j.shipment_id;
  v_module := (select m.code::text from public.modules m where m.id = s.module_id);
  return jsonb_build_object('id', j.id, 'no', ops.fn_job_no(j.kind, j.seq), 'kind', j.kind, 'slot', j.slot, 'status', j.status, 'reason', j.reason, 'asked', j.asked_note, 'own_ref', j.own_ref, 'own_note', j.own_note, 'responsible', j.responsible, 'given', j.given_at,
      'customer', ops.fn_org_name(j.tenant_id), 'customer_id', j.tenant_id, 'money', v_money, 'ready', ops.fn_provider_job_ready(j.id), 'people', (select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'name', u.full_name) order by u.full_name), '[]') from public.users u where u.id = any (ops.fn_provider_people(v))),
      'steps', ops.fn_provider_steps_of(j.id), 'trips', ops.fn_provider_trips_of(j.id))
    -- a job that was refused or taken back shows nothing more of the shipment
    || case when j.status in ('REFUSED', 'CANCELLED') then jsonb_build_object('ref', s.reference, 'module', v_module, 'mot', s.mot_code, 'route', '[]'::jsonb, 'goods', '[]'::jsonb, 'acids', null, 'ucrd', null, 'booking', null) else
      jsonb_build_object('ref', s.reference, 'module', v_module, 'mot', s.mot_code, 'route', ops.fn_booking_route(s.id), 'equipment', public.fn_equipment_said(s.id), 'dates', ops.fn_booking_details(s.id), 'booking', (select b.shipment_id from ops.booking b where b.shipment_id = s.id and b.provider_organization_id = v),
        'to_book', exists (select 1 from ops.booking b where b.shipment_id = s.id and b.provider_organization_id = v and b.sent_at is not null and b.answered_at is null),
        'cargo', (select jsonb_build_object('kg', c.gross_kg, 'm3', c.volume_m3, 'packages', c.packages) from ops.shipment_cargo c where c.shipment_id = s.id),
        'acids', case when j.kind <> 'TRKR' then ops.fn_booking_acids(s.id) end, 'ucrd', case when j.kind <> 'TRKR' then ops.fn_booking_ucrd(s.id) ->> 'no' end,
        'goods', coalesce((select jsonb_agg(jsonb_build_object('name', g.description, 'qty', x.quantity, 'uom', g.uom) order by g.order_no, g.line_no) from ops.shipment_line x cross join lateral ops.fn_order_lines(array[ops.fn_line_order(x)]) g where x.shipment_id = s.id), '[]')) end
    || case when v_money then jsonb_build_object('costs', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'description', c.description, 'supplier', c.supplier, 'paper', c.paper_no, 'on', c.spent_on, 'amount', c.amount, 'currency', c.currency, 'rebill', c.rebill,
          'invoice', (select coalesce(i.invoice_no, 'DRAFT') from ops.provider_invoice_line l join ops.provider_invoice i on i.id = l.invoice_id where l.cost_id = c.id and i.status <> 'CANCELLED' limit 1)) order by c.spent_on, c.created_at, c.id) from ops.provider_cost c where c.job_id = j.id), '[]'),
        'prices', case when j.status in ('REFUSED', 'CANCELLED') then '[]' else coalesce((select jsonb_agg(to_jsonb(p) order by p.key) from ops.fn_provider_job_prices(j.id) p), '[]') end,
        'invoices', coalesce((select jsonb_agg(ops.fn_provider_invoice_row(i) || jsonb_build_object('here', (select sum(round(l.quantity * l.unit_price, 2)) from ops.provider_invoice_line l where l.invoice_id = i.id and l.job_id = j.id)) order by i.created_at desc) from ops.provider_invoice i where exists (select 1 from ops.provider_invoice_line l where l.invoice_id = i.id and l.job_id = j.id)), '[]')) else '{}' end;
end $function$;
CREATE OR REPLACE FUNCTION public.fn_shipment_goods(p_shipment uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object('return_of', (select jsonb_build_object('id', f.id, 'ref', f.reference, 'why', r.why) from ops.shipment_return r join public.shipments f on f.id = r.first_id where r.shipment_id = s.id),
    'returns', coalesce((select jsonb_agg(jsonb_build_object('id', h.id, 'ref', h.reference, 'status', h.status, 'why', r.why) order by h.created_at, h.id) from ops.shipment_return r join public.shipments h on h.id = r.shipment_id where r.first_id = s.id and h.loaded_on is null), '[]'),
    'can_return', s.tenant_id = public.current_tenant_id() and not s.is_request and s.status <> 'CANCELLED' and ops.fn_return_kind(m.code::text) is not null and public.fn_can_create_shipments(ops.fn_order_kind_of(m.code::text))
      and exists (select 1 from ops.shipment_line y cross join lateral ops.fn_returnable(y.id) r where y.shipment_id = s.id and y.returned_line_id is null and r.had > r.back),
    'kind', ops.fn_order_kind_of(m.code::text), 'left', ops.fn_shipment_left(s.id), 'started', exists (select 1 from public.shipment_steps y where y.shipment_id = s.id), 'incidents', (select count(*) from ops.movement_incident i join ops.shipment_line y on y.id = i.shipment_line_id where y.shipment_id = s.id and i.settled_at is null), 'holds', coalesce((select jsonb_agg(to_jsonb(h)) from ops.fn_order_holds(s.id) h), '[]'),
    'lines', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'line_id', l.line_id, 'order_no', l.order_no, 'line_no', l.line_no, 'item_code', l.item_code, 'description', l.description, 'uom', l.uom, 'qty', x.quantity, 'gone', f.gone, 'held', case when f.why is not null and f.quantity > f.gone then f.quantity - f.gone end, 'why', f.why, 'picked', e.picked, 'packed', e.packed, 'dispatched', e.dispatched, 'delivered', e.delivered, 'returned', e.returned,
        'events', (select coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'kind', v.kind, 'qty', v.quantity, 'on', v.happened_on, 'lot_no', v.lot_no, 'reference', v.reference, 'note', v.note, 'under_hold', v.under_hold, 'by', (select u.full_name from public.users u where u.id = v.created_by), 'taken_back', (select r.note from ops.shipment_line_event r where r.reverses = v.id)) order by v.id), '[]') from ops.shipment_line_event v where v.shipment_line_id = x.id and v.reverses is null)) order by l.order_no, l.line_no)
      from ops.shipment_line x cross join lateral ops.fn_order_lines(array[ops.fn_line_order(x)]) l cross join lateral ops.fn_line_steps(x.id) e cross join lateral ops.fn_lines_free(array[x.id]) f where x.shipment_id = s.id), '[]'))
  from public.shipments s join public.modules m on m.id = s.module_id where s.id = p_shipment and not public.fn_shipment_module_off(s.id) and (public.is_platform_admin() or s.tenant_id = public.current_tenant_id() or s.tenant_id = any (coalesce(public.fn_director_companies(), '{}'::uuid[])))
$function$;
CREATE OR REPLACE FUNCTION public.fn_shipment_order_details(p_shipment uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'no', o.order_no, 'date', o.order_date, 'incoterm', o.incoterm, 'notes', nullif(btrim(o.notes), ''), 'cancelled', o.status = 'cancelled', 'lines', g.lines) order by o.order_no, o.id)
    from (select p.id, p.order_no, p.order_date, p.incoterm, p.notes, p.status::text as status from ops.shipment_order k join public.purchase_orders p on p.id = k.po_id where k.shipment_id = s.id
      union select p.id, p.order_no, p.order_date, p.incoterm, p.notes, p.status::text from ops.shipment_order k join public.sales_orders p on p.id = k.so_id where k.shipment_id = s.id) o
      cross join lateral (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'line_no', l.line_no, 'item_code', l.item_code, 'description', coalesce(l.description, i.description), 'names', goods_services.names(i.organization_uid, i.item_code, i.name_i18n),
            'hs', coalesce(nullif(l.hs_code, ''), i.hs_code), 'uom', l.uom, 'ordered', l.qty, 'qty', x.quantity, 'kg', x.gross_kg, 'm3', x.volume_m3) order by l.line_no, x.id), '[]') as lines
          from ops.shipment_line x join lateral (select a.order_id, a.line_no, a.item_code, coalesce(a.description_en, a.description_ar) as description, a.hs_code, a.uom, a.qty from public.purchase_order_lines a where a.id = ops.fn_line_order(x)
              union all select a.order_id, a.line_no, a.item_code, coalesce(a.description_en, a.description_ar), a.hs_code, a.uom, a.qty from public.sales_order_lines a where a.id = ops.fn_line_order(x)) l on l.order_id = o.id
            left join goods_services.goods_services i on i.organization_uid = core.tenant_org(s.tenant_id) and i.item_code = goods_services.norm_code(l.item_code)
          where x.shipment_id = s.id) g), '[]')
  from public.shipments s where s.id = p_shipment and not public.fn_shipment_module_off(s.id) and (public.is_platform_admin() or s.tenant_id = public.current_tenant_id() or s.tenant_id = any (coalesce(public.fn_director_companies(), '{}'::uuid[])))
$function$;
CREATE OR REPLACE FUNCTION public.fn_shipment_orders_save(p_shipment uuid, p_orders uuid[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.shipments; v_kind text; v_orders uuid[] := (select coalesce(array_agg(distinct x), '{}') from unnest(p_orders) x where x is not null); v_no text;
begin
  select * into s from public.shipments x where x.id = p_shipment and (public.is_platform_admin() or x.tenant_id = public.current_tenant_id()) for update;
  if s.id is null then raise exception 'Shipment not found'; end if;
  if public.fn_shipment_module_off(s.id) then raise exception 'This module is switched off for you. Your Logistics Manager can switch it on.'; end if;
  if not public.fn_has_work() then raise exception 'You have no department, function or step in this organization yet' using errcode = '42501'; end if;
  if 'CANCELLED' in (s.status::text, s.flow_status::text) then raise exception 'This shipment is cancelled'; end if;
  if ops.fn_file_closed(s.id) then raise exception 'The file of this shipment is closed. Open it again first.'; end if;
  v_kind := (select ops.fn_order_kind_of(m.code::text) from public.modules m where m.id = s.module_id);
  if v_kind is null then raise exception 'This kind of shipment has no orders'; end if;
  if exists (select 1 from ops.shipment_return r where r.shipment_id = s.id) then raise exception 'A return takes only goods of the first shipment' using errcode = 'BKORD'; end if;
  if cardinality(v_orders) > 200 then raise exception 'Up to 200 orders on one shipment'; end if;
  if exists (select 1 from unnest(v_orders) x where not exists (select 1 from ops.shipment_order k where k.shipment_id = s.id and x in (k.po_id, k.so_id)) and not exists (select 1 from ops.fn_orders_approved(v_kind, s.tenant_id) o where o.id = x)) then
    raise exception 'Only open orders that were approved can be chosen'; end if;
  select o.order_no into v_no from ops.shipment_order k join public.purchase_orders o on o.id = k.po_id where k.shipment_id = s.id and not k.po_id = any (v_orders)
    and exists (select 1 from ops.shipment_line z join public.purchase_order_lines l on l.id = z.po_line_id where z.shipment_id = s.id and l.order_id = o.id) order by o.order_no limit 1;
  if v_no is not null then raise exception 'Goods of order % are on this shipment. Take them off first.', v_no; end if;
  if cardinality(v_orders) = 0 and exists (select 1 from public.shipment_steps x where x.shipment_id = s.id) and exists (select 1 from ops.shipment_order k where k.shipment_id = s.id) then raise exception 'A shipment keeps at least one order'; end if;
  delete from ops.shipment_order k where k.shipment_id = s.id and not coalesce(k.po_id, k.so_id) = any (v_orders);
  insert into ops.shipment_order (shipment_id, tenant_id, po_id, so_id) select s.id, s.tenant_id, case when v_kind = 'PO' then x end, case when v_kind = 'SO' then x end from unnest(v_orders) x on conflict do nothing;
end $function$;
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
  if public.fn_shipment_module_off(p_shipment) then raise exception 'This module is switched off for you. Your Logistics Manager can switch it on.'; end if;
  if not (public.is_platform_admin() or sh.tenant_id = public.current_tenant_id()) then raise exception 'Not allowed'; end if;
  if not public.fn_has_work() then raise exception 'You have no department, function or step in this organization yet'; end if;
  if not exists (select 1 from public.shipment_steps x where x.shipment_id = p_shipment) then
    perform ops.fn_need_shipment_team((select ops.fn_order_kind_of(m.code::text) from public.modules m where m.id = coalesce((select f.module_id from ops.shipment_return r join public.shipments f on f.id = r.first_id where r.shipment_id = sh.id), sh.module_id)));
    perform ops.fn_shipment_needs_order(p_shipment);
  end if;
  update public.shipments set created_by = coalesce(created_by, auth.uid()) where id = p_shipment;
  perform public.fn_shipment_run(p_shipment);
end $function$;
CREATE OR REPLACE FUNCTION ops.fn_load_check(p_tenant uuid, p_requests uuid[], p_equipment jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare v_mot text; v_eq jsonb; r record; v text;
begin
  if coalesce(cardinality(p_requests), 0) = 0 then raise exception 'Choose the shipping requests to load' using errcode = 'BKORD'; end if;
  if (select count(*) from public.shipments s where s.id = any (p_requests) and s.tenant_id = p_tenant and s.is_request and not public.fn_shipment_module_off(s.id)) <> cardinality(p_requests) then raise exception 'Shipping request not found'; end if;
  for r in select s.reference, ops.fn_request_missing(s.id) as missing from public.shipments s where s.id = any (p_requests) order by s.reference loop
    v := case r.missing when 'LOADED' then 'is loaded on a shipment already' when 'WAITS' then 'waits to be loaded already' when 'CLOSED' then 'is closed' when 'MOVEMENT' then 'has no movement yet' when 'SERVICE' then 'has no services yet' when 'TENDER' then 'has a service without an agreed price' end;
    if v is not null then raise exception 'Shipping request % %', r.reference, v using errcode = 'BKORD'; end if;
  end loop;
  if cardinality(p_requests) > 1 and exists (select 1 from ops.shipment_return r where r.shipment_id = any (p_requests)) then raise exception 'A return has a shipment of its own' using errcode = 'BKORD'; end if;
  if (select count(distinct (s.module_id, s.mot_code)) from public.shipments s where s.id = any (p_requests)) > 1 then raise exception 'Shipping requests on one shipment have the same flow and mode of transport' using errcode = 'BKORD'; end if;
  if (select count(distinct coalesce(ops.fn_request_country(i), '-')) from unnest(p_requests) i) > 1 then raise exception 'Shipping requests on one shipment have the same country of origin' using errcode = 'BKORD'; end if;
  if (select count(distinct concat_ws('/', coalesce(s.port_of_loading, '-'), coalesce(s.port_of_discharge, '-'))) from public.shipments s where s.id = any (p_requests)) > 1 then raise exception 'Shipping requests on one shipment have the same port of loading and port of discharge' using errcode = 'BKORD'; end if;
  select s.mot_code into v_mot from public.shipments s where s.id = p_requests[1];
  if jsonb_typeof(p_equipment) is distinct from 'array' or jsonb_array_length(p_equipment) = 0 then raise exception 'Choose the equipment and its quantity' using errcode = 'BKORD'; end if;
  for r in select upper(btrim(x ->> 'code')) as code, x ->> 'qty' as qty, e.whole from jsonb_array_elements(p_equipment) x left join ops.fn_mode_equipment() e on e.mot = v_mot and e.code = upper(btrim(x ->> 'code')) loop
    if r.whole is null then raise exception 'This equipment does not fit the mode of transport %', v_mot using errcode = 'BKORD'; end if;
    if coalesce(r.qty, '') !~ '^\d{1,9}(\.\d{1,3})?$' or r.qty::numeric <= 0 then raise exception 'Enter a quantity above 0 for every equipment' using errcode = 'BKORD'; end if;
    if r.whole and (r.qty::numeric <> trunc(r.qty::numeric) or r.qty::numeric > 999) then raise exception 'Enter whole numbers for the equipment, 999 at most' using errcode = 'BKORD'; end if;
  end loop;
  select jsonb_agg(jsonb_build_object('code', z.code, 'qty', z.qty, 'place', z.place) order by z.place, z.code) into v_eq from (select e.code, sum((x ->> 'qty')::numeric) as qty, min(e.place) as place from jsonb_array_elements(p_equipment) x join ops.fn_mode_equipment() e on e.mot = v_mot and e.code = upper(btrim(x ->> 'code')) group by e.code) z;
  return v_eq;
end $function$;
CREATE OR REPLACE FUNCTION ops.fn_load_make(p_load uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare l ops.load_plan; f public.shipments; v_ids uuid[]; v_id uuid; v_parties uuid[]; v_module text; v_eq jsonb := ops.fn_load_equipment_of(p_load); r uuid; v_offer jsonb;
begin
  select * into l from ops.load_plan x where x.id = p_load for update;
  select array_agg(s.id order by s.created_at, s.id), array_agg(distinct s.counterparty_id) into v_ids, v_parties from ops.load_request q join public.shipments s on s.id = q.request_id where q.load_id = p_load;
  perform 1 from public.shipments s where s.id = any (v_ids) order by s.id for update;
  if exists (select 1 from public.shipments s where s.id = any (v_ids) and (s.loaded_on is not null or s.status in ('COMPLETED', 'CANCELLED'))) then raise exception 'One of these shipping requests is closed or loaded already' using errcode = 'BKORD'; end if;
  select * into f from public.shipments s where s.id = v_ids[1];
  v_module := (select m.code::text from public.modules m where m.id = f.module_id);
  v_offer := (select to_jsonb(o) - 'provider' - 'key' from ops.fn_load_offers(v_ids, v_eq, true) o where o.key = l.provider_key);
  insert into public.shipments (tenant_id, module_id, template_id, reference, mot_code, truck_code, description, counterparty_id, port_of_loading, port_of_discharge, incoterm, bl_type, bl_originals, trade_capacity, own_site_id, by_places, lsp_forwarder_id, lsp_trucker_id, status, created_by)
    select l.tenant_id, f.module_id, f.template_id, '', f.mot_code, case when f.mot_code = 'DOM' then (select e.code from ops.load_equipment e where e.load_id = p_load order by e.quantity desc, e.place limit 1) end, case when cardinality(v_ids) = 1 then f.description end, case when cardinality(v_parties) = 1 then v_parties[1] end, f.port_of_loading, f.port_of_discharge,
      case when count(distinct coalesce(s.incoterm, '')) = 1 then min(s.incoterm) end, case when count(distinct coalesce(s.bl_type, '')) = 1 then min(s.bl_type) end, max(s.bl_originals), case when count(distinct coalesce(s.trade_capacity, '')) = 1 then min(s.trade_capacity) end, f.own_site_id, bool_and(s.by_places), case when v_module in ('FIN', 'FOU') then l.provider_organization_id end, case when v_module in ('LIN', 'LOU') then l.provider_organization_id end, 'PENDING', auth.uid()
    from public.shipments s where s.id = any (v_ids) returning id into v_id;
  -- before the goods come: a shipment made here may have goods of several vendors or customers
  update ops.load_plan x set shipment_id = v_id, status = 'DONE', offer = v_offer, finished_at = now(), finished_by = auth.uid() where x.id = p_load;
  insert into ops.shipment_return (shipment_id, tenant_id, first_id, why, created_by) select v_id, x.tenant_id, x.first_id, x.why, x.created_by from ops.shipment_return x where x.shipment_id = f.id;
  insert into ops.shipment_plan (shipment_id, tenant_id, origin_site, filing_place, destination_site, planned_at, planned_by) select v_id, p.tenant_id, p.origin_site, p.filing_place, p.destination_site, p.planned_at, p.planned_by from ops.shipment_plan p where p.shipment_id = f.id;
  insert into ops.leg (shipment_id, tenant_id, seq, mode, load_type, from_code, to_code, carrier_name) select v_id, g.tenant_id, g.seq, g.mode, g.load_type, g.from_code, g.to_code, coalesce(g.carrier_name, v_offer ->> 'carrier') from ops.leg g where g.shipment_id = f.id
    on conflict (shipment_id, seq) do update set mode = excluded.mode, load_type = excluded.load_type, from_code = excluded.from_code, to_code = excluded.to_code, carrier_name = excluded.carrier_name;
  insert into ops.shipment_cargo as c (shipment_id, tenant_id, gross_kg, net_kg, volume_m3, packages, container_count, container_size)
    select v_id, l.tenant_id, coalesce((select e.quantity from ops.load_equipment e where e.load_id = p_load and e.code = 'KGM'), sum(g.gross_kg)), sum(g.net_kg), coalesce((select e.quantity from ops.load_equipment e where e.load_id = p_load and e.code = 'CBM'), sum(g.volume_m3)), sum(g.packages)::integer,
      (select sum(e.quantity)::integer from ops.load_equipment e where e.load_id = p_load and f.mot_code in ('FCL', 'CNS')), (select min(left(e.code, 2)) from ops.load_equipment e where e.load_id = p_load and f.mot_code in ('FCL', 'CNS') having count(distinct left(e.code, 2)) = 1)
    from unnest(v_ids) i (id) left join ops.shipment_cargo g on g.shipment_id = i.id
    on conflict (shipment_id) do update set gross_kg = excluded.gross_kg, net_kg = excluded.net_kg, volume_m3 = excluded.volume_m3, packages = excluded.packages, container_count = excluded.container_count, container_size = excluded.container_size;
  foreach r in array v_ids loop
    update ops.shipment_line x set shipment_id = v_id, request_id = r where x.shipment_id = r;
    delete from ops.shipment_order x where x.shipment_id = r;
    update ops.shipment_reference x set shipment_id = v_id where x.shipment_id = r and not exists (select 1 from ops.shipment_reference y where y.shipment_id = v_id and y.ref_type = x.ref_type);
    update ops.charge x set shipment_id = v_id where x.shipment_id = r;
    update ops.commercial_invoice x set shipment_id = v_id where x.shipment_id = r;
    update cst.acid x set shipment_id = v_id where x.shipment_id = r;
    update cst.declaration x set shipment_id = v_id where x.shipment_id = r;
    -- steps that began with the request go on with the shipment
    update public.shipments s set loaded_on = v_id, status = 'COMPLETED', completed_at = now(), flow_status = case when s.flow_status in ('RUNNING', 'PAUSED', 'FAILED') then 'CANCELLED' else s.flow_status end where s.id = r;
    update public.shipment_steps x set status = 'SKIPPED' where x.shipment_id = r and x.status::text in ('BLOCKED', 'PENDING', 'IN_PROGRESS');
    update public.shipment_flow x set status = 'SKIPPED' where x.shipment_id = r and x.status in ('ACTIVE', 'WAITING', 'RETRY', 'FAILED');
  end loop;
  -- organizations on a request come along when all goods are of one vendor or customer; several of them do not see each other
  if cardinality(v_parties) = 1 then
    insert into public.shipment_parties (shipment_id, organization_id, role, added_by) select distinct on (p.organization_id) v_id, p.organization_id, p.role, p.added_by from public.shipment_parties p where p.shipment_id = any (v_ids) and p.role <> 'owner' order by p.organization_id on conflict (shipment_id, organization_id) do nothing;
  end if;
  perform ops.fn_shipment_needs_order(v_id);
  perform public.fn_shipment_run(v_id);
  return v_id;
end $function$;

-- 3. The warehouse and the lots ------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION goods_services.fn_receipt_waits(p_shipment uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select exists (select 1 from ops.warehouse_work w join ops.warehouse_line k on k.shipment_id = w.shipment_id join ops.shipment_line x on x.id = k.shipment_line_id
      join lateral (select a.item_code from public.purchase_order_lines a where a.id = ops.fn_line_order(x) union all select a.item_code from public.sales_order_lines a where a.id = ops.fn_line_order(x)) p on true
    where w.shipment_id = p_shipment and w.kind = 'UNLOAD' and w.done_at is not null and k.quantity > 0 and goods_services.fn_stock_item(core.tenant_org(w.tenant_id), p.item_code)
      and not exists (select 1 from goods_services.lot_entry e where e.shipment_line_id = k.shipment_line_id and e.reverses_id is null and not exists (select 1 from goods_services.lot_entry y where y.reverses_id = e.id)))
$function$;
-- the lots that came with, or left with, the line whose goods are returned, less what is back already; per lot in the units of the goods
create function goods_services.fn_return_lots(p_line uuid) returns table (lot_no text, qty numeric) language sql stable set search_path to '' as $$
  select e.lot_no, sum(case when e.reverses_id is null then e.qty else -e.qty end * case when e.shipment_line_id = x.returned_line_id then 1 else -1 end)
    from ops.shipment_line x join goods_services.lot_entry e on e.shipment_line_id = x.returned_line_id or e.shipment_line_id in (select y.id from ops.shipment_line y where y.returned_line_id = x.returned_line_id)
    where x.id = p_line and x.returned_line_id is not null group by e.lot_no having sum(case when e.reverses_id is null then e.qty else -e.qty end * case when e.shipment_line_id = x.returned_line_id then 1 else -1 end) > 0 $$;
create function goods_services.fn_lot_held(p_org text, p_item text, p_lot text) returns numeric language sql stable set search_path to '' as $$
  select coalesce(sum(e.held), 0) from goods_services.lot_entry e where e.organization_uid = p_org and e.item_code = p_item and e.lot_no = p_lot $$;
revoke all on function goods_services.fn_return_lots(uuid), goods_services.fn_lot_held(text, text, text) from public, anon, authenticated;
CREATE OR REPLACE FUNCTION goods_services.fn_lot_loadable(p_org text, p_item text, p_lot text, OUT customs boolean, OUT own boolean, OUT have numeric, OUT may numeric)
 RETURNS record
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare l goods_services.lot; v_loaded numeric; v_ok numeric;
begin
  select * into l from goods_services.lot x where x.organization_uid = p_org and x.item_code = p_item and x.lot_no = p_lot;
  if l.lot_no is null then return; end if;
  have := greatest(0, goods_services.lot_available(p_org, p_item, p_lot));
  own := l.customs_regime in ('TEMPORARY_ADMISSION', 'FREE_ZONE', 'ECONOMIC_ZONE', 'BONDED');
  customs := own or l.lot_source = 'PRODUCTION' and goods_services.fn_made_under_customs(p_org, p_item, p_lot);
  if not customs then may := have; return; end if;
  select coalesce(sum(case when e.reverses_id is null then e.qty else -e.qty end) filter (where e.kind = 'LOADING'), 0) - coalesce(sum(case when e.reverses_id is null then e.qty else -e.qty end) filter (where e.kind = 'RECEIPT'), 0), coalesce(sum(case when e.reverses_id is null then e.qty else -e.qty end) filter (where e.kind = 'CUSTOMS_OK'), 0)
    into v_loaded, v_ok from goods_services.lot_entry e where e.organization_uid = p_org and e.item_code = p_item and e.lot_no = p_lot;
  if own then
    -- what Customs released for the local market has left the lot already; it waits to be loaded
    select coalesce(sum(case r.kind when 'RELEASE' then r.qty else -r.qty end), 0) into v_ok from goods_services.custody_release r where r.organization_uid = p_org and r.item_code = p_item and r.lot_no = p_lot and r.reason = 'LOCAL_USE_DUTY_PAID';
    may := greatest(0, v_ok - v_loaded); have := have + may;
  else may := least(have, greatest(0, v_ok - v_loaded)); end if;
end $function$;
CREATE OR REPLACE FUNCTION goods_services.trg_stock_follows()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare n jsonb := to_jsonb(new); v_org text := new.organization_uid; v_item text := coalesce(n ->> 'item_code', n ->> 'input_item'); v_lot text := coalesce(n ->> 'lot_no', n ->> 'input_lot'); v_site text; v_known boolean; v_have numeric; v_held numeric;
begin
  if tg_table_name = 'lot' then
    perform goods_services.fn_stock_put(v_org, v_item, v_lot, new.site_code, new.qty, case new.lot_source when 'PRODUCTION' then 'PRODUCE' else new.lot_source end, false, new.received_on, new.declaration_ref, null);
    return null;
  end if;
  select l.site_code into v_site from goods_services.lot l where l.organization_uid = v_org and l.item_code = v_item and l.lot_no = v_lot;
  v_known := exists (select 1 from goods_services.stock_move m where m.organization_uid = v_org and m.item_code = v_item and m.lot_no = v_lot);
  if tg_table_name = 'lot_entry' then
    if not v_known then
      -- a lot from before this release: the second book takes over what was there
      v_have := goods_services.lot_available(v_org, v_item, v_lot) - new.usable;
      if v_have > 0 then perform goods_services.fn_stock_put(v_org, v_item, v_lot, v_site, v_have, 'ADJUST', false, new.on_day, null, 'Taken over from the lot'); end if;
    end if;
    if new.usable <> 0 then perform goods_services.fn_stock_put(v_org, v_item, v_lot, v_site, new.usable, case when new.reverses_id is not null then 'ADJUST' else
      case new.kind when 'LOADING' then 'ISSUE' when 'RECEIPT' then case when new.usable > 0 then 'RECEIPT' else 'TRANSFER_OUT' end when 'HELD' then 'TRANSFER_OUT' when 'USABLE' then 'TRANSFER_IN' else 'ADJUST' end end, false, new.on_day, new.paper_no, new.why); end if;
    if new.held <> 0 then perform goods_services.fn_stock_put(v_org, v_item, v_lot, v_site, new.held, case when new.reverses_id is not null then 'ADJUST' else
      case new.kind when 'DISCARDED' then 'SCRAP' when 'LOADING' then 'ISSUE' when 'USABLE' then 'TRANSFER_OUT' else 'TRANSFER_IN' end end, true, new.on_day, new.paper_no, new.why); end if;
    return null;
  end if;
  -- goods in quarantine and goods that were loaded are not used in production or exported
  if goods_services.lot_available(v_org, v_item, v_lot) < 0 and exists (select 1 from goods_services.lot_entry e where e.organization_uid = v_org and e.item_code = v_item and e.lot_no = v_lot) then
    raise exception 'Not so much of lot % is usable. Goods in quarantine and goods that were loaded cannot be used.', v_lot using errcode = '23514'; end if;
  if tg_table_name = 'custody_release' and n ->> 'kind' = 'REVERSAL' and n ->> 'reason' = 'LOCAL_USE_DUTY_PAID' then
    select coalesce(sum(case r.kind when 'RELEASE' then r.qty else -r.qty end), 0) into v_have from goods_services.custody_release r where r.organization_uid = v_org and r.item_code = v_item and r.lot_no = v_lot and r.reason = 'LOCAL_USE_DUTY_PAID';
    select coalesce(sum(case when e.reverses_id is null then e.qty else -e.qty end), 0) into v_held from goods_services.lot_entry e where e.organization_uid = v_org and e.item_code = v_item and e.lot_no = v_lot and e.kind = 'LOADING';
    if v_have < v_held then raise exception 'These goods were loaded for a local customer already. Open the loading again first.' using errcode = '23514'; end if;
  end if;
  if not v_known then return null; end if;
  if tg_table_name = 'lot_consumption' then
    perform goods_services.fn_stock_put(v_org, v_item, v_lot, v_site, -new.qty, 'CONSUME', false, (n ->> 'consumed_on')::date, n ->> 'output_lot', null);
  elsif tg_table_name = 'custody_release' then
    perform goods_services.fn_stock_put(v_org, v_item, v_lot, v_site, case n ->> 'kind' when 'RELEASE' then -new.qty else new.qty end, case n ->> 'reason' when 'DESTROYED' then 'SCRAP' else 'ISSUE' end, false, (n ->> 'released_on')::date, n ->> 'declaration_ref', null);
  elsif n ->> 'lot_consumption_id' is null then
    perform goods_services.fn_stock_put(v_org, v_item, v_lot, v_site, -new.qty, 'ISSUE', false, current_date, null, null);
  end if;
  return null;
end $function$;
CREATE OR REPLACE FUNCTION goods_services.fn_load_lots(s shipments, p_line uuid, p_item text, p_uom text, p_qty numeric, p_named jsonb, p_day date, p_paper text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v_org text := core.tenant_org(s.tenant_id); v_back boolean := exists (select 1 from goods_services.fn_return_lots(p_line)); v_held numeric := 0; v_most numeric; v_f numeric; v_need numeric; v_named numeric := 0; v_have numeric; v_may numeric; r record; z record; v_qty numeric;
begin
  if p_item is null or not goods_services.fn_stock_item(v_org, p_item) then return; end if;
  perform 1 from goods_services.lot l where l.organization_uid = v_org and l.item_code = p_item order by l.lot_no for update;
  select coalesce(sum(x.have), 0), coalesce(sum(x.may), 0) into v_have, v_may from goods_services.lot l cross join lateral goods_services.fn_lot_loadable(v_org, p_item, l.lot_no) x where l.organization_uid = v_org and l.item_code = p_item;
  -- goods go back to the vendor out of the lots they came in, also what stands in quarantine
  if v_back then
    select coalesce(sum(least(q.qty, x.have + goods_services.fn_lot_held(v_org, p_item, q.lot_no))), 0) into v_have from goods_services.fn_return_lots(p_line) q cross join lateral goods_services.fn_lot_loadable(v_org, p_item, q.lot_no) x; v_may := v_have;
    if round(p_qty * coalesce(goods_services.fn_factor(v_org, p_item, p_uom), 1), 6) > v_have + 0.00001 then raise exception 'Only % of these goods are still in stock', trim_scale(round(v_have / coalesce(goods_services.fn_factor(v_org, p_item, p_uom), 1), 4)) using errcode = 'BKORD'; end if;
  end if;
  if v_have <= 0 and jsonb_array_length(p_named) = 0 then return; end if; -- never brought into stock: loaded, and marked on the page
  v_f := goods_services.fn_factor(v_org, p_item, p_uom);
  if v_f is null then raise exception '% cannot be counted in %. Enter in Goods & Services how many units of the goods one of them is.', p_item, p_uom using errcode = 'BKORD'; end if;
  v_need := least(round(p_qty * v_f, 6), v_have);
  begin
    for r in select x.lot, sum(x.qty::numeric) as qty from jsonb_to_recordset(p_named) x (lot text, qty text) where nullif(btrim(x.qty), '') is not null group by x.lot order by x.lot loop
      v_qty := round(r.qty * v_f, 6);
      if v_qty is null or v_qty = 'NaN' or v_qty < 0 then raise exception 'Enter the quantity of every lot' using errcode = 'BKORD'; end if;
      continue when v_qty = 0;
      select * into z from goods_services.fn_lot_loadable(v_org, p_item, r.lot);
      if z.have is null then raise exception 'There is no lot % of %', r.lot, p_item using errcode = 'BKORD'; end if;
      if v_back then
        v_most := least(coalesce((select q.qty from goods_services.fn_return_lots(p_line) q where q.lot_no = r.lot), 0), z.have + goods_services.fn_lot_held(v_org, p_item, r.lot));
        if v_qty > v_most + 0.000001 then raise exception 'Only % of lot % can be loaded', trim_scale(round(v_most / v_f, 4)), r.lot using errcode = 'BKORD'; end if;
        v_held := least(v_qty, goods_services.fn_lot_held(v_org, p_item, r.lot));
      elsif v_qty > z.may + 0.000001 then
        if z.customs then raise exception 'The duty of lot % is not paid. Customs has to record the local sale first: % may be loaded now.', r.lot, trim_scale(round(z.may / v_f, 4)) using errcode = 'BKORD'; end if;
        raise exception 'Only % of lot % can be loaded', trim_scale(round(z.may / v_f, 4)), r.lot using errcode = 'BKORD';
      end if;
      insert into goods_services.lot_entry (tenant_id, organization_uid, item_code, lot_no, kind, qty, usable, held, on_day, paper_no, shipment_id, shipment_line_id)
        values (s.tenant_id, v_org, p_item, r.lot, 'LOADING', v_qty, case when z.own then 0 else v_held - v_qty end, -v_held, p_day, p_paper, s.id, p_line);
      v_named := v_named + v_qty;
    end loop;
  exception when invalid_text_representation or numeric_value_out_of_range then raise exception 'Enter the quantity of every lot' using errcode = 'BKORD'; end;
  if abs(v_named - v_need) > 0.00001 then
    if v_may < v_need - 0.00001 and v_named < v_need then raise exception 'The duty of % is not paid. Customs has to record the local sale first: % may be loaded now.', p_item, trim_scale(round(v_may / v_f, 4)) using errcode = 'BKORD'; end if;
    raise exception 'Name the lots of %: % are loaded, the lots make %', p_item, trim_scale(round(v_need / v_f, 4)), trim_scale(round(v_named / v_f, 4)) using errcode = 'BKORD';
  end if;
end $function$;
CREATE OR REPLACE FUNCTION goods_services.fn_line_stock(p_tenant uuid, p_line uuid, p_item text, p_uom text, p_kind text, p_done boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare v_org text := core.tenant_org(p_tenant); v_back boolean := exists (select 1 from goods_services.fn_return_lots(p_line)); v_f numeric; v jsonb; v_got jsonb;
begin
  if p_item is null or not goods_services.fn_stock_item(v_org, p_item) then return jsonb_build_object('stocked', false); end if;
  v_f := goods_services.fn_factor(v_org, p_item, p_uom);
  v := jsonb_build_object('stocked', true, 'counted', v_f is not null);
  if p_done then
    select coalesce(jsonb_agg(jsonb_build_object('lot', e.lot_no, 'qty', trim_scale(round(e.qty / coalesce(v_f, 1), 4)), 'damaged', trim_scale(round(abs(e.held) / coalesce(v_f, 1), 4))) order by e.lot_no), '[]') into v_got
      from goods_services.lot_entry e where e.shipment_line_id = p_line and e.reverses_id is null and not exists (select 1 from goods_services.lot_entry y where y.reverses_id = e.id);
    v := v || jsonb_build_object('got', v_got);
  end if;
  if v_back and p_kind = 'UNLOAD' then
    -- goods of a customer come back into the lots they left from; a lot that customs released takes nothing back
    return v || jsonb_build_object('back', coalesce((select jsonb_agg(jsonb_build_object('lot', q.lot_no, 'qty', trim_scale(round(q.qty / coalesce(v_f, 1), 4))) order by q.lot_no) from goods_services.fn_return_lots(p_line) q cross join lateral goods_services.fn_lot_loadable(v_org, p_item, q.lot_no) x where not x.own), '[]'));
  elsif v_back and not p_done then
    return v || jsonb_build_object('lots', coalesce((select jsonb_agg(jsonb_build_object('lot', q.lot_no, 'have', trim_scale(round(m.most / coalesce(v_f, 1), 4)), 'may', trim_scale(round(m.most / coalesce(v_f, 1), 4)), 'customs', false, 'day', l.received_on, 'by_hand', false, 'own_use', false,
        'held', trim_scale(round(least(m.most, goods_services.fn_lot_held(v_org, p_item, q.lot_no)) / coalesce(v_f, 1), 4))) order by goods_services.fn_lot_held(v_org, p_item, q.lot_no) desc, l.received_on, q.lot_no)
      from goods_services.fn_return_lots(p_line) q join goods_services.lot l on l.organization_uid = v_org and l.item_code = p_item and l.lot_no = q.lot_no cross join lateral goods_services.fn_lot_loadable(v_org, p_item, q.lot_no) x
        cross join lateral (select least(q.qty, x.have + goods_services.fn_lot_held(v_org, p_item, q.lot_no)) as most) m where m.most > 0), '[]'));
  end if;
  -- the lots to choose from, and beside a receipt the ones that are there, so that nothing is counted twice
  if p_kind = 'LOAD' and not p_done or p_kind = 'UNLOAD' and p_done and v_got = '[]' then
    v := v || jsonb_build_object('lots', coalesce((select jsonb_agg(jsonb_build_object('lot', z.lot_no, 'have', trim_scale(round(z.have / coalesce(v_f, 1), 4)), 'may', trim_scale(round(z.may / coalesce(v_f, 1), 4)), 'customs', z.customs, 'day', z.received_on, 'by_hand', z.by_hand, 'own_use', z.own_use) order by z.received_on, z.lot_no)
      from (select l.lot_no, l.received_on, x.have, x.may, x.customs, l.declaration_line_id is null and l.lot_source <> 'PRODUCTION' and not exists (select 1 from goods_services.lot_entry e where e.organization_uid = v_org and e.item_code = p_item and e.lot_no = l.lot_no and e.kind in ('RECEIPT', 'OPENING')) as by_hand,
          coalesce((select h.trade_capacity = 'IOU' from cst.declaration_line d join cst.declaration c on c.id = d.declaration_id join public.shipments h on h.id = c.shipment_id where d.id = l.declaration_line_id), false) as own_use
        from goods_services.lot l cross join lateral goods_services.fn_lot_loadable(v_org, p_item, l.lot_no) x where l.organization_uid = v_org and l.item_code = p_item and x.have > 0 order by l.received_on, l.lot_no limit 100) z), '[]'));
  end if;
  return v;
end $function$;
CREATE OR REPLACE FUNCTION public.fn_receipt_save(p_shipment uuid, p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.shipments; w ops.warehouse_work; v_org text; v_paper text := nullif(btrim(left(p ->> 'paper', 60)), ''); v_site text := nullif(p ->> 'site', ''); v_day date; l record; r record; v_f numeric; v_sum numeric; v_bad numeric; v_want jsonb := '[]'; v_there jsonb;
  z goods_services.lot; v_back boolean := exists (select 1 from ops.shipment_return q where q.shipment_id = p_shipment); v_most numeric; v_partner text; v_cur text; v_base text; v_rate numeric; v_rate_on date; v_value numeric; x record;
begin
  select * into s from public.shipments q where q.id = p_shipment and (public.is_platform_admin() or q.tenant_id = public.current_tenant_id()) for update;
  if s.id is null or public.fn_shipment_module_off(p_shipment) then raise exception 'Shipment not found'; end if;
  if not public.fn_has_work() or not public.fn_can_work_warehouse() then raise exception 'Only the Warehouse and the Logistics team can load and unload' using errcode = '42501'; end if;
  select * into w from ops.warehouse_work q where q.shipment_id = p_shipment;
  if w.kind is distinct from 'UNLOAD' or w.done_at is null then raise exception 'Goods come into stock after they were unloaded' using errcode = 'BKORD'; end if;
  if v_paper is null then raise exception 'Enter the goods receipt number (GRN)' using errcode = 'BKORD'; end if;
  v_org := core.tenant_org(s.tenant_id); v_day := (w.done_at at time zone 'UTC')::date;
  -- what is asked for, in the units of the goods
  for l in select f.shipment_line_id as id, f.order_no, f.line_no, f.item_code, f.uom, f.order_line_id, k.quantity, k.damaged from ops.fn_lines_free((select array_agg(q.id) from ops.shipment_line q where q.shipment_id = p_shipment)) f
      join ops.warehouse_line k on k.shipment_line_id = f.shipment_line_id where k.quantity > 0 and goods_services.fn_stock_item(v_org, f.item_code) order by f.order_no, f.line_no, f.shipment_line_id loop
    v_f := goods_services.fn_factor(v_org, l.item_code, l.uom); v_sum := 0; v_bad := 0;
    if v_f is null then raise exception '% cannot be counted in %. Enter in Goods & Services how many units of the goods one of them is.', l.item_code, l.uom using errcode = 'BKORD'; end if;
    begin
      for r in select upper(btrim(q.lot)) as lot, sum(q.qty::numeric) as qty, sum(coalesce(nullif(btrim(q.damaged), ''), '0')::numeric) as damaged from jsonb_to_recordset(coalesce(p #> array['lines', l.id::text], '[]')) q (lot text, qty text, damaged text)
          where nullif(btrim(q.lot), '') is not null or nullif(btrim(q.qty), '') is not null group by 1 order by 1 loop
        if nullif(r.lot, '') is null or length(r.lot) > 60 then raise exception 'Enter the lot number of every line' using errcode = 'BKORD'; end if;
        if r.qty is null or r.qty = 'NaN' or r.damaged = 'NaN' or r.qty <= 0 or r.damaged < 0 or r.damaged > r.qty then raise exception 'Enter the quantity of every lot' using errcode = 'BKORD'; end if;
        v_sum := v_sum + r.qty; v_bad := v_bad + r.damaged;
        v_want := v_want || jsonb_build_array(jsonb_build_object('line', l.id, 'order_line', l.order_line_id, 'item', l.item_code, 'lot', r.lot, 'said', r.qty, 'qty', trim_scale(round(r.qty * v_f, 6)), 'damaged', trim_scale(round(r.damaged * v_f, 6))));
      end loop;
    exception when invalid_text_representation or numeric_value_out_of_range then raise exception 'Enter the quantity of every lot' using errcode = 'BKORD'; end;
    if v_sum = 0 then raise exception 'Enter the lot number of every line' using errcode = 'BKORD'; end if;
    if v_sum <> l.quantity or v_bad <> l.damaged then raise exception 'Order % / %: % were unloaded and % of them are damaged. The lots make % and %.', l.order_no, l.line_no, trim_scale(l.quantity), trim_scale(l.damaged), trim_scale(v_sum), trim_scale(v_bad) using errcode = 'BKORD'; end if;
  end loop;
  if v_want = '[]' then raise exception 'None of these goods are kept in stock' using errcode = 'BKORD'; end if;
  -- the same receipt sent twice counts once
  select jsonb_agg(jsonb_build_object('line', e.shipment_line_id, 'lot', e.lot_no, 'qty', trim_scale(e.qty), 'damaged', trim_scale(e.held), 'paper', e.paper_no) order by e.shipment_line_id, e.lot_no) into v_there
    from goods_services.lot_entry e where e.shipment_id = p_shipment and e.kind = 'RECEIPT' and e.reverses_id is null and not exists (select 1 from goods_services.lot_entry y where y.reverses_id = e.id);
  if v_there is not null then
    if v_there = (select jsonb_agg(jsonb_build_object('line', q ->> 'line', 'lot', q ->> 'lot', 'qty', q -> 'qty', 'damaged', q -> 'damaged', 'paper', v_paper) order by (q ->> 'line')::uuid, q ->> 'lot') from jsonb_array_elements(v_want) q) then return public.fn_shipment_next(p_shipment); end if;
    raise exception 'These goods are in stock already. Open the unloading again to correct it.' using errcode = 'BKORD';
  end if;
  if not exists (select 1 from goods_services.site q where q.organization_uid = v_org) then
    -- an organization that never kept stock gets its first site by itself
    insert into goods_services.site (organization_uid, site_code, name_en, name_ar, org_location_id) select v_org, 'MAIN', coalesce(o.name_en, o.name_ar, 'Main warehouse'), coalesce(o.name_ar, o.name_en, 'Main warehouse'), o.id
      from (select 1) one left join core.org_locations o on o.site_id = s.own_site_id;
    v_site := 'MAIN';
  end if;
  if not exists (select 1 from goods_services.site q where q.organization_uid = v_org and q.site_code = v_site) then raise exception 'Choose the site where the goods are kept' using errcode = 'BKORD'; end if;
  select q.partner_uid::text into v_partner from core.organization_partners q join core.organizations o on o.org_uid = q.partner_uid where q.organization_uid = v_org and o.organization_id = s.counterparty_id and not v_back; -- what a customer returns has no vendor
  v_base := coalesce(cst.fn_base_currency(v_org), (select c.cur_code from core.organizations o join md.cnt c on c.cnt_code = o.country_code where o.org_uid = v_org and c.cur_code is not null order by c.cur_code limit 1));
  for x in select q.* from jsonb_to_recordset(v_want) q (line uuid, order_line uuid, item text, lot text, said numeric, qty numeric, damaged numeric) order by q.item, q.lot loop
    select * into z from goods_services.lot q where q.organization_uid = v_org and q.item_code = x.item and q.lot_no = x.lot for update;
    if z.lot_no is null then
      -- price and currency come from the purchase order; without an exchange rate the value stays open
      select o.currency, round(b.unit_price * x.said, 4) into v_cur, v_value from public.purchase_order_lines b join public.purchase_orders o on o.id = b.order_id where b.id = x.order_line;
      v_rate := null; v_rate_on := null;
      if v_cur = v_base then v_rate := 1; v_rate_on := v_day;
      elsif v_cur is not null then select case q.how when 'MULTIPLY' then q.rate else round(1 / nullif(q.rate, 0), 10) end, q.rate_on into v_rate, v_rate_on from cst.fn_rate_on(s.tenant_id, v_cur, v_base, v_day) q; end if;
      if v_rate is null or coalesce(v_value, 0) <= 0 then v_value := null; v_cur := null; v_rate := null; v_rate_on := null; end if;
      perform set_config('item.local_receipt', 'on', true);
      insert into goods_services.lot (organization_uid, item_code, lot_no, site_code, lot_source, qty, received_on, partner_uid, origin_basis, consignment_ref, invoice_value, invoice_currency, fx_rate, fx_date)
        values (v_org, x.item, x.lot, v_site, case when v_partner is null then 'OPENING' else 'RECEIPT' end, x.qty, v_day, v_partner, 'UNKNOWN', s.reference, v_value, v_cur, v_rate, v_rate_on);
      perform set_config('item.local_receipt', '', true);
    elsif v_back and exists (select 1 from ops.shipment_line q join goods_services.lot_entry e on e.shipment_line_id = q.returned_line_id where q.id = x.line and e.lot_no = x.lot) then
      -- goods that come back go into the lot they left from
      if z.customs_regime in ('TEMPORARY_ADMISSION', 'FREE_ZONE', 'ECONOMIC_ZONE', 'BONDED') then raise exception 'Lot % left the control of customs. Give the goods that come back another lot number.', x.lot using errcode = 'BKORD'; end if;
      v_most := coalesce((select q.qty from goods_services.fn_return_lots(x.line) q where q.lot_no = x.lot), 0);
      if x.qty > v_most then raise exception 'Only % of lot % left with the first shipment and are not back yet', trim_scale(v_most), x.lot using errcode = 'BKORD'; end if;
    elsif z.declaration_line_id is not null or z.lot_source = 'PRODUCTION' or z.customs_regime in ('TEMPORARY_ADMISSION', 'FREE_ZONE', 'ECONOMIC_ZONE', 'BONDED') or z.partner_uid::text is distinct from v_partner then
      raise exception 'Lot % of % is there already, from another vendor, an import or production. Give these goods another lot number.', x.lot, x.item using errcode = 'BKORD';
    end if;
    insert into goods_services.lot_entry (tenant_id, organization_uid, item_code, lot_no, kind, qty, usable, held, on_day, paper_no, shipment_id, shipment_line_id)
      values (s.tenant_id, v_org, x.item, x.lot, 'RECEIPT', x.qty, case when z.lot_no is null then 0 else x.qty end - x.damaged, x.damaged, v_day, v_paper, p_shipment, x.line);
  end loop;
  update ops.warehouse_work q set paper_no = v_paper where q.shipment_id = p_shipment and q.paper_no is distinct from v_paper;
  return public.fn_shipment_next(p_shipment);
end $function$;
CREATE OR REPLACE FUNCTION public.fn_warehouse_reopen(p_shipment uuid, p_why text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare m record; v_why text := nullif(btrim(left(p_why, 2000)), '');
begin
  select * into m from ops.fn_warehouse_mine(p_shipment);
  if m.state <> 'DONE' or m.kind = 'LOAD' and ops.fn_shipment_left(p_shipment) then raise exception 'This cannot be opened again' using errcode = 'BKORD'; end if;
  if v_why is null then raise exception 'Say why it is opened again' using errcode = 'BKORD'; end if;
  if exists (select 1 from ops.shipment_return r join public.shipments h on h.id = r.shipment_id and h.status <> 'CANCELLED' where r.first_id = p_shipment and h.loaded_on is null) then raise exception 'Goods of this shipment are on a return. Cancel the return first.' using errcode = 'BKORD'; end if;
  perform goods_services.fn_lots_undo(p_shipment, v_why);
  update ops.warehouse_work w set done_at = null, done_by = null, reopened_why = v_why where w.shipment_id = p_shipment;
  update ops.milestone x set actual_at = null, updated_at = now() where x.shipment_id = p_shipment and x.source = 'WAREHOUSE' and x.event_code = any (case m.kind when 'LOAD' then '{SHIPPER_LOADED}' else '{ARRIVAL,DELIVERED}' end::text[]);
  return public.fn_shipment_next(p_shipment);
end $function$;

-- 4. The pages -----------------------------------------------------------------------------------------------------------------------
-- the shipments whose goods can come back, or with a shipment its lines
create function public.fn_return_choices(p_q text default null, p_first uuid default null) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_t uuid := public.current_tenant_id(); v_q text := '%' || replace(replace(replace(btrim(coalesce(p_q, '')), '\', '\\'), '%', '\%'), '_', '\_') || '%';
begin
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  return jsonb_build_object('may', public.fn_can_create_shipments('PO') or public.fn_can_create_shipments('SO'), 'shipments', coalesce((
    select jsonb_agg(jsonb_build_object('id', z.id, 'ref', z.reference, 'module', z.module, 'back', ops.fn_return_kind(z.module), 'on', public.fn_org_module_on(v_t, ops.fn_return_kind(z.module)), 'party', z.party, 'at', z.done_at,
        'lines', case when p_first is not null then z.lines end) order by z.done_at desc, z.id)
    from (select s.id, s.reference, m.code::text as module, coalesce(o.legal_name_en, o.legal_name_ar) as party, w.done_at, g.lines
      from public.shipments s join public.modules m on m.id = s.module_id and m.code::text in ('LIN', 'LOU') join ops.warehouse_work w on w.shipment_id = s.id and w.done_at is not null left join core.organizations o on o.organization_id = s.counterparty_id
        cross join lateral (select jsonb_agg(jsonb_build_object('id', x.id, 'order', l.order_no, 'line', l.line_no, 'code', l.item_code, 'name', l.description, 'uom', x.uom, 'had', trim_scale(r.had), 'back', trim_scale(r.back), 'left', trim_scale(greatest(0, r.had - r.back))) order by l.order_no, l.line_no, x.id) as lines
          from ops.shipment_line x cross join lateral ops.fn_returnable(x.id) r cross join lateral ops.fn_order_lines(array[ops.fn_line_order(x)]) l where x.shipment_id = s.id and x.returned_line_id is null and (p_first is not null or r.had > r.back)) g
      where s.tenant_id = v_t and not s.is_request and not s.is_test and s.status <> 'CANCELLED' and not public.fn_shipment_module_off(s.id) and g.lines is not null and (p_first is null or s.id = p_first)
        and public.fn_can_create_shipments(ops.fn_order_kind_of(m.code::text)) and (p_first is not null or concat_ws(' ', s.reference, o.legal_name_en, o.legal_name_ar, ops.fn_order_words(s.id)) ilike v_q)
      order by w.done_at desc, s.id limit 100) z), '[]'));
end $$;

create function public.fn_return_start(p jsonb) returns uuid language plpgsql security definer set search_path to '' as $$
declare v_t uuid := public.current_tenant_id(); s public.shipments; t public.templates; v_from text; v_module text; v_key uuid := (p ->> 'key')::uuid; v_why text := nullif(btrim(left(p ->> 'why', 2000)), ''); v_id uuid; v_party uuid[]; l record;
begin
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not public.fn_has_work() then raise exception 'You have no department, function or step in this organization yet' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('return|' || v_key, 0));
  select r.shipment_id into v_id from ops.shipment_return r where r.request_key = v_key and r.tenant_id = v_t;
  if v_id is not null then return v_id; end if;
  select * into s from public.shipments x where x.id = nullif(p ->> 'first', '')::uuid and x.tenant_id = v_t for share;
  if s.id is null or public.fn_shipment_module_off(s.id) then raise exception 'Shipment not found'; end if;
  v_from := (select m.code::text from public.modules m where m.id = s.module_id); v_module := ops.fn_return_kind(v_from);
  if v_module is null then raise exception 'A return over the customs border needs its own declaration. The app cannot do it yet.' using errcode = 'BKORD'; end if;
  perform ops.fn_need_shipment_team(ops.fn_order_kind_of(v_from));
  if exists (select 1 from ops.shipment_return r where r.shipment_id = s.id) then raise exception 'This shipment is a return itself' using errcode = 'BKORD'; end if;
  if s.status = 'CANCELLED' or not exists (select 1 from ops.warehouse_work w where w.shipment_id = s.id and w.done_at is not null) then raise exception 'Goods can be returned after the warehouse loaded or unloaded them' using errcode = 'BKORD'; end if;
  if v_why is null then raise exception 'Say why the goods are returned' using errcode = 'BKORD'; end if;
  perform ops.fn_request_lines_ok(p);
  select array_agg(distinct o.party) into v_party from (select (e ->> 'line_id')::uuid as id from jsonb_array_elements(p -> 'lines') e) c join ops.shipment_line x on x.id = c.id and x.shipment_id = s.id
    join lateral (select a.party_organization_id as party from public.purchase_order_lines q join public.purchase_orders a on a.id = q.order_id where q.id = x.po_line_id union all select a.party_organization_id from public.sales_order_lines q join public.sales_orders a on a.id = q.order_id where q.id = x.so_line_id) o on true;
  if v_party is null then raise exception 'Choose the goods of the first shipment' using errcode = 'BKORD'; end if;
  if cardinality(v_party) > 1 then perform ops.fn_one_party_said(v_from); end if;
  if ops.fn_crosses(v_t, v_party[1], s.own_site_id) then raise exception 'A return over the customs border needs its own declaration. The app cannot do it yet.' using errcode = 'BKORD'; end if;
  select x.* into t from public.templates x where x.module_id = (select m.id from public.modules m where m.code::text = v_module) and x.is_active and (x.tenant_id = v_t or x.is_default) order by x.tenant_id is not distinct from v_t desc, x.is_default desc, x.created_at limit 1;
  if t.id is null then raise exception 'There is no process for this module yet.'; end if;
  if t.module_id = any (coalesce(public.fn_my_modules_off(), '{}')) then raise exception 'This module is switched off for you. Your Logistics Manager can switch it on.'; end if;
  v_id := ops.fn_request_put(v_t, t.id, v_party[1], false, jsonb_build_object('lines', '[]'::jsonb, 'description', p ->> 'description', 'incoterm', s.incoterm, 'own_site', s.own_site_id));
  insert into ops.shipment_return (shipment_id, tenant_id, first_id, why, request_key) values (v_id, v_t, s.id, v_why, v_key);
  for l in select (e ->> 'line_id')::uuid as id, sum((e ->> 'qty')::numeric) as qty from jsonb_array_elements(p -> 'lines') e group by 1 order by 1 loop
    if l.qty is null or l.qty = 'NaN' or l.qty <= 0 then raise exception 'Enter a quantity above 0 for every line'; end if;
    insert into ops.shipment_line (shipment_id, tenant_id, returned_line_id, quantity) values (v_id, v_t, l.id, l.qty);
  end loop;
  perform public.fn_shipment_start(v_id);
  return v_id;
end $$;

revoke all on function ops.fn_line_order(ops.shipment_line), ops.fn_returnable(uuid), ops.fn_return_kind(text) from public, anon, authenticated;
revoke all on function public.fn_return_choices(text, uuid), public.fn_return_start(jsonb) from public, anon;
grant execute on function public.fn_return_choices(text, uuid), public.fn_return_start(jsonb) to authenticated, service_role;

select public.fn_app_change_note('Shipments', 'Goods can be returned on the mainland. A customer returns goods with an LIN, and goods go back to a vendor with an LOU. The return is started on the first shipment or on NEW SHIPPING REQUEST, takes its goods from that shipment, and all returns together never exceed what was loaded or unloaded. The module of the return has to be switched on.');
