-- Release 36, part 2 (V7.1, section 28; docs/adr/0020). Every order line on a shipment is looked at by itself: its order is approved and checked, the line is
-- open, the goods are of the right class, and the quantity is still free. One valid order does not carry the goods of another. When an approval is
-- withdrawn or cut, what has not left yet is held; what has left can still be written down.
create function pg_temp.splice(f regprocedure, was text, becomes text) returns void language plpgsql as $$
declare d text := replace(pg_get_functiondef(f), chr(13), '');
begin
  if (length(d) - length(replace(d, was, ''))) <> length(was) then raise exception '% is not as expected: %', f, was; end if;
  execute replace(d, was, becomes);
end $$;

-- 1. One line, and why nothing of it may go ------------------------------------------------------------------------------------------------------------
create function ops.fn_order_lines(p_lines uuid[]) returns table (line_id uuid, kind text, order_id uuid, tenant_id uuid, order_no text, line_no integer, item_code text, description text, uom text, ordered numeric, cancelled numeric, approved numeric, allocated numeric, trust text, block text) language sql stable set search_path = '' as $$
  with l as (
    select x.id, 'PO' as kind, x.order_id, o.tenant_id, o.order_no, o.status, x.line_no, x.item_code, coalesce(x.description_en, x.description_ar) as description, x.uom, x.qty, x.cancelled_qty, x.line_state
      from public.purchase_order_lines x join public.purchase_orders o on o.id = x.order_id where x.id = any (p_lines)
    union all select x.id, 'SO', x.order_id, o.tenant_id, o.order_no, o.status, x.line_no, x.item_code, coalesce(x.description_en, x.description_ar), x.uom, x.qty, x.cancelled_qty, x.line_state
      from public.sales_order_lines x join public.sales_orders o on o.id = x.order_id where x.id = any (p_lines)),
    t as materialized (select o.order_id, ops.fn_order_trust(o.order_id) as trust from (select distinct l.order_id from l) o),
    a as materialized (select z.line_id, sum(z.quantity) as qty from (select x.po_line_id as line_id, x.shipment_id, x.quantity from ops.shipment_line x where x.po_line_id = any (p_lines) union all select x.so_line_id, x.shipment_id, x.quantity from ops.shipment_line x where x.so_line_id = any (p_lines)) z
      join public.shipments h on h.id = z.shipment_id and h.status <> 'CANCELLED' group by 1)
  select l.id, l.kind, l.order_id, l.tenant_id, l.order_no, l.line_no, l.item_code, l.description, l.uom, l.qty, case l.line_state when 'CANCELLED' then l.qty else l.cancelled_qty end, case when l.status = 'cancelled' or l.line_state = 'CANCELLED' then 0 else l.qty - l.cancelled_qty end, coalesce(a.qty, 0), t.trust,
    case when l.status = 'cancelled' or t.trust = 'CANCELLED' then 'ORDER_CANCELLED' when t.trust <> 'TRUSTED' then 'APPROVAL_' || t.trust when l.status <> 'open' then 'PARTY' when l.line_state <> 'OPEN' then 'LINE_' || l.line_state
      when k.kind is null or k.type_code = 'UNSORTED' then 'NO_CLASS' when l.kind = 'PO' and k.kind not in ('RAW', 'SEMI', 'PACKAGING', 'CONSUMABLE') then 'NOT_MATERIAL' when l.kind = 'SO' and k.kind <> 'FINISHED' then 'NOT_FINISHED' end
  from l join t on t.order_id = l.order_id left join a on a.line_id = l.id
    left join goods_services.goods_services g on g.organization_uid = core.tenant_org(l.tenant_id) and g.item_code = goods_services.norm_code(l.item_code) left join goods_services.goods_services_type k on k.organization_uid = g.organization_uid and k.type_code = g.type_code
$$;
create function ops.fn_block_said(p_block text) returns text language sql immutable set search_path = '' as $$
  select case p_block when 'ORDER_CANCELLED' then 'the order is cancelled' when 'APPROVAL_NONE' then 'the order has no approval yet' when 'APPROVAL_WAITING' then 'nobody has checked the approval yet' when 'APPROVAL_REFUSED' then 'the approval did not pass the check' when 'APPROVAL_WITHDRAWN' then 'the approval was withdrawn'
    when 'APPROVAL_CLOSED' then 'the order is closed' when 'PARTY' then 'the external organization is not approved' when 'LINE_HELD' then 'the line is held' when 'LINE_CLOSED' then 'the line is closed' when 'LINE_CANCELLED' then 'the line is cancelled' when 'NO_CLASS' then 'the goods have no type in Goods & Services'
    when 'NOT_MATERIAL' then 'the goods are not material' when 'NOT_FINISHED' then 'the goods are not finished goods' else p_block end $$;

-- whatever writes a line of a shipment comes through here
create function ops.trg_shipment_line_order() returns trigger language plpgsql security definer set search_path = '' as $$
declare l record; s public.shipments; v_line uuid := coalesce(new.po_line_id, new.so_line_id); v_kind text; v_left numeric; v_more boolean;
begin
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
end $$;
create trigger trg_05_order before insert or update of shipment_id, tenant_id, po_line_id, so_line_id, quantity, uom on ops.shipment_line for each row execute function ops.trg_shipment_line_order();
-- the app writes through its functions only
revoke insert, update, delete on ops.shipment_line from public, anon, authenticated;
do $$ declare p record; begin for p in select polname from pg_policy where polrelid = 'ops.shipment_line'::regclass and polname in ('tenant_rw', 'work: add', 'work: change', 'work: remove', 'managers: remove') loop execute format('drop policy %I on ops.shipment_line', p.polname); end loop; end $$;
create policy tenant_read on ops.shipment_line for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), '{}'::uuid[])));

-- 2. What happens with goods sold: picked, packed, on their way, delivered, sent back -------------------------------------------------------------------
create table ops.shipment_line_event (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references core.organizations (organization_id),
  shipment_line_id uuid not null references ops.shipment_line (id) on delete cascade,
  kind text not null check (kind in ('PICKED', 'PACKED', 'DISPATCHED', 'DELIVERED', 'RETURNED')),
  quantity numeric(18,4) not null check (quantity > 0),
  happened_on date not null,
  lot_no text check (length(lot_no) <= 100),
  reference text check (length(reference) <= 200),
  note text check (length(note) <= 1000),
  under_hold text,
  reverses bigint unique references ops.shipment_line_event (id),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
comment on table ops.shipment_line_event is '[Steps of sold goods|Shipments|kind|kind,quantity,happened_on,lot_no,reference] How much of an order line was picked, packed, sent, delivered and sent back. A mistake is taken back by a second row. Only added to.';
create index ix_shipment_line_event_line on ops.shipment_line_event (shipment_line_id);
create index ix_shipment_line_event_tenant on ops.shipment_line_event (tenant_id);
create index ix_shipment_line_event_created_by on ops.shipment_line_event (created_by);
alter table ops.shipment_line_event enable row level security;
revoke all on ops.shipment_line_event from public, anon, authenticated;
grant select on ops.shipment_line_event to authenticated;
create policy tenant_read on ops.shipment_line_event for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), '{}'::uuid[])));
create trigger trg_10_append_only before update or delete on ops.shipment_line_event for each row execute function goods_services.guard_append_only();
select audit.fn_attach('ops.shipment_line_event'::regclass, '{}');

create function ops.fn_line_steps(p_shipment_line uuid) returns table (picked numeric, packed numeric, dispatched numeric, delivered numeric, returned numeric) language sql stable set search_path = '' as $$
  select coalesce(sum(e.quantity) filter (where e.kind = 'PICKED'), 0), coalesce(sum(e.quantity) filter (where e.kind = 'PACKED'), 0), coalesce(sum(e.quantity) filter (where e.kind = 'DISPATCHED'), 0), coalesce(sum(e.quantity) filter (where e.kind = 'DELIVERED'), 0), coalesce(sum(e.quantity) filter (where e.kind = 'RETURNED'), 0)
  from ops.shipment_line_event e where e.shipment_line_id = p_shipment_line and e.reverses is null and not exists (select 1 from ops.shipment_line_event r where r.reverses = e.id) $$;

-- the goods of a sales order line, each unit in one place only: open, reserved, allocated, picked, packed, on the way, delivered, sent back.
-- "done" is on shipments that were completed without these steps: the app says so, and invents none
create function ops.fn_sales_lines(p_lines uuid[]) returns table (line_id uuid, ordered numeric, cancelled numeric, open numeric, over numeric, reserved numeric, allocated numeric, picked numeric, packed numeric, on_the_way numeric, delivered numeric, returned numeric, done numeric, exported numeric, billed numeric) language sql stable set search_path = '' as $$
  with l as (select * from ops.fn_order_lines(p_lines) x where x.kind = 'SO'),
    s as (select x.id, x.so_line_id as line_id, x.shipment_id, x.quantity, h.status, exists (select 1 from public.shipment_steps y where y.shipment_id = h.id) as started, e.*, l.item_code, l.uom, (select count(distinct y.so_line_id) from ops.shipment_line y join public.sales_order_lines k on k.id = y.so_line_id where y.shipment_id = x.shipment_id and k.item_code = l.item_code) as same
      from l join ops.shipment_line x on x.so_line_id = l.line_id join public.shipments h on h.id = x.shipment_id and h.status <> 'CANCELLED' cross join lateral ops.fn_line_steps(x.id) e),
    z as (select s.*, s.status = 'COMPLETED' and s.picked + s.packed + s.dispatched = 0 as silent from s)
  select l.line_id, l.ordered, l.cancelled, greatest(0, l.approved - l.allocated), greatest(0, l.allocated - l.approved), coalesce(sum(z.quantity) filter (where not z.silent and not z.started), 0), coalesce(sum(z.quantity - z.picked) filter (where not z.silent and z.started), 0),
    coalesce(sum(z.picked - z.packed) filter (where not z.silent and z.started), 0), coalesce(sum(z.packed - z.dispatched) filter (where not z.silent and z.started), 0), coalesce(sum(z.dispatched - z.delivered) filter (where not z.silent and z.started), 0), coalesce(sum(z.delivered - z.returned) filter (where not z.silent and z.started), 0), coalesce(sum(z.returned) filter (where not z.silent and z.started), 0), coalesce(sum(z.quantity) filter (where z.silent), 0),
    -- goods of several lines under one code in one shipment cannot be told apart in the export declaration
    case when bool_or(z.same > 1) then null else coalesce(sum((select sum(y.quantity) from cst.declaration_line y join cst.declaration d on d.id = y.declaration_id and d.direction = 'EXPORT' and d.status = 'RELEASED' where d.shipment_id = z.shipment_id and y.item_code = z.item_code and y.uom = z.uom)), 0) end,
    (select sum(i.quantity) from ops.commercial_invoice_line i join ops.commercial_invoice v on v.id = i.invoice_id and v.direction = 'SALE' where i.sales_order_line_id = l.line_id and coalesce(i.uom, l.uom) = l.uom)
  from l left join z on z.line_id = l.line_id group by l.line_id, l.ordered, l.cancelled, l.approved, l.allocated, l.uom
$$;

-- 3. What is held --------------------------------------------------------------------------------------------------------------------------------------
create function ops.fn_shipment_left(p_shipment uuid) returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from ops.milestone m where m.shipment_id = p_shipment and m.event_code = 'DEPARTURE' and m.actual_at is not null) or exists (select 1 from ops.leg g where g.shipment_id = p_shipment and (g.atd is not null or g.ata is not null))
    or exists (select 1 from ops.shipment_line x cross join lateral ops.fn_line_steps(x.id) e where x.shipment_id = p_shipment and e.dispatched > 0) or exists (select 1 from public.shipments s where s.id = p_shipment and s.status = 'COMPLETED') $$;
-- a run inside another shipment, or of another party to it, stands on the orders of that shipment
create function ops.fn_order_holds(p_shipment uuid) returns table (code text, order_no text, line_no integer, detail text) language sql stable set search_path = '' as $$
  with s as (select x.id, x.tenant_id, ops.fn_order_kind_of(m.code::text) as kind from public.shipments x join public.modules m on m.id = x.module_id where x.id = public.fn_ship_root(p_shipment) and not x.is_test and x.status <> 'CANCELLED'),
    z as (select l.*, x.quantity from s join ops.shipment_line x on x.shipment_id = s.id cross join lateral ops.fn_order_lines(array[coalesce(x.po_line_id, x.so_line_id)]) l)
  select 'NO_ORDER', null::text, null::integer, null::text from s where s.kind is not null and not exists (select 1 from ops.shipment_order o where o.shipment_id = s.id)
  union all select 'NO_GOODS', null, null, null from s where s.kind is not null and exists (select 1 from ops.shipment_order o where o.shipment_id = s.id) and not exists (select 1 from ops.shipment_line x where x.shipment_id = s.id)
  -- a line that was closed after its goods were taken takes no more, and these go on
  union all select distinct z.block, z.order_no, z.line_no, null from z where z.block not in ('LINE_CLOSED', 'APPROVAL_CLOSED')
  union all select 'TOO_MUCH', z.order_no, z.line_no, trim_scale(z.allocated - z.approved)::text from z where z.allocated > z.approved and coalesce(z.block, '') not in ('ORDER_CANCELLED', 'LINE_CANCELLED') group by z.order_no, z.line_no, z.allocated, z.approved
$$;
create function ops.fn_hold_said(p_shipment uuid) returns text language sql stable set search_path = '' as $$
  select string_agg(case h.code when 'NO_ORDER' then 'no approved order is on it' when 'NO_GOODS' then 'no goods of an approved order are on it' when 'TOO_MUCH' then format('order %s line %s: %s more than approved', h.order_no, h.line_no, h.detail) else format('order %s line %s: %s', h.order_no, h.line_no, ops.fn_block_said(h.code)) end, '; ' order by h.order_no, h.line_no, h.code) from ops.fn_order_holds(p_shipment) h $$;
-- what commits the goods further needs every line in order. Once they have left, the rest is written down as it happens
create function ops.fn_shipment_go(p_shipment uuid) returns void language plpgsql stable set search_path = '' as $$
declare v_why text;
begin
  if ops.fn_shipment_left(p_shipment) then return; end if;
  v_why := ops.fn_hold_said(p_shipment);
  if v_why is not null then raise exception 'This shipment is on hold: %', v_why using errcode = 'BKORD'; end if;
end $$;

create or replace function ops.fn_shipment_needs_order(p_shipment uuid) returns void language plpgsql set search_path = '' as $$
declare v_kind text; v_tenant uuid; v_no text;
begin
  select ops.fn_order_kind_of(m.code::text), s.tenant_id into v_kind, v_tenant from public.shipments s join public.modules m on m.id = s.module_id where s.id = p_shipment;
  if v_kind is null then return; end if;
  if not exists (select 1 from ops.shipment_order k where k.shipment_id = p_shipment) then
    if v_kind = 'PO' then raise exception 'An inbound shipment starts from an approved purchase order. Choose the order first.' using errcode = 'BKORD'; end if;
    raise exception 'An outbound shipment starts from an approved sales order. Choose the order first.' using errcode = 'BKORD';
  end if;
  if not exists (select 1 from ops.shipment_line x where x.shipment_id = p_shipment) then raise exception 'Choose the goods of the order and their quantity first' using errcode = 'BKORD'; end if;
  perform ops.fn_shipment_go(p_shipment);
end $$;

-- a step that is done before the goods leave (booking, papers, instructions, loading) is a commitment
create function ops.trg_step_order() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform ops.fn_shipment_go(new.shipment_id);
  return new;
end $$;
create trigger trg_05_order before update of status on public.shipment_steps for each row when (new.status = 'COMPLETED' and old.status <> 'COMPLETED') execute function ops.trg_step_order();

-- goods are declared to customs under an approved order; goods that were refused for good go back under their case, and what was filed before the control began is history
create function cst.fn_declaration_order(p_declaration uuid) returns void language plpgsql stable set search_path = '' as $$
declare d cst.declaration; v_line integer;
begin
  select * into d from cst.declaration x where x.id = p_declaration;
  if d.id is null or d.status in ('DRAFT', 'CANCELLED') or coalesce(d.lodged_at, d.released_at, now())::date < ops.fn_order_control_from(d.tenant_id) then return; end if;
  if d.direction = 'EXPORT' and exists (select 1 from cst.declaration_line l where l.declaration_id = d.id) and not exists (select 1 from cst.declaration_line l where l.declaration_id = d.id
      and not exists (select 1 from cst.return_export r where r.declaration_line_id = l.id) and not exists (select 1 from cst.quality_rejection q where q.tenant_id = d.tenant_id and q.item_code = l.item_code and q.final_on is not null and q.return_ref is not null)) then return; end if;
  if d.shipment_id is null then raise exception 'Goods are declared to customs under an approved order. Choose the shipment of these goods first.' using errcode = 'BKORD'; end if;
  perform ops.fn_shipment_go(d.shipment_id);
  if exists (select 1 from ops.fn_order_holds(d.shipment_id) h where h.code in ('NO_ORDER', 'NO_GOODS')) then raise exception 'This shipment is on hold: %', ops.fn_hold_said(d.shipment_id) using errcode = 'BKORD'; end if;
  select min(l.line_no) into v_line from cst.declaration_line l where l.declaration_id = d.id and l.item_code is not null and not exists (select 1 from ops.shipment_line x left join public.purchase_order_lines p on p.id = x.po_line_id left join public.sales_order_lines s on s.id = x.so_line_id
    where x.shipment_id = public.fn_ship_root(d.shipment_id) and goods_services.norm_code(coalesce(p.item_code, s.item_code)) = goods_services.norm_code(l.item_code));
  if v_line is not null then raise exception 'Line %: these goods are on no order line of the shipment', v_line using errcode = 'BKORD'; end if;
end $$;
-- looked at when the declaration is complete with its lines. What is filed already moves on: its release is a fact
create function cst.trg_declaration_order() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'declaration_line' then perform cst.fn_declaration_order(new.declaration_id);
  elsif tg_op = 'INSERT' or old.status in ('DRAFT', 'CANCELLED') then perform cst.fn_declaration_order(new.id); end if;
  return null;
end $$;

-- 4. Goods on a shipment, and a shipment from order lines -----------------------------------------------------------------------------------------------
create function ops.fn_line_put(p_line uuid, p_shipment uuid, p_qty numeric) returns void language plpgsql set search_path = '' as $$
declare v_row uuid; v_kind text; v_t uuid; e record;
begin
  -- the order first, then its line: the same way round as everybody who changes an order
  select 'PO', o.tenant_id into v_kind, v_t from public.purchase_orders o join public.purchase_order_lines x on x.order_id = o.id where x.id = p_line for share of o;
  if v_kind is null then select 'SO', o.tenant_id into v_kind, v_t from public.sales_orders o join public.sales_order_lines x on x.order_id = o.id where x.id = p_line for share of o; end if;
  if v_kind is null then raise exception 'Order line not found'; end if;
  if v_kind = 'PO' then perform 1 from public.purchase_order_lines x where x.id = p_line for update; else perform 1 from public.sales_order_lines x where x.id = p_line for update; end if;
  if p_qty is null or p_qty < 0 then raise exception 'Enter a quantity, or 0 to take the line off the shipment'; end if;
  select x.id into v_row from ops.shipment_line x where x.shipment_id = p_shipment and p_line in (x.po_line_id, x.so_line_id) order by x.created_at, x.id limit 1;
  if v_row is not null then
    select * into e from ops.fn_line_steps(v_row);
    if p_qty < greatest(e.picked, e.dispatched) then raise exception '% of this line are picked or on their way already. Take that back first.', trim_scale(greatest(e.picked, e.dispatched)); end if;
    if p_qty = 0 and exists (select 1 from ops.shipment_line_event h where h.shipment_line_id = v_row) then raise exception 'This line has a history on the shipment and stays there'; end if;
    -- units of one line that stood apart come together
    delete from ops.shipment_line x where x.shipment_id = p_shipment and p_line in (x.po_line_id, x.so_line_id) and (p_qty = 0 or x.id <> v_row);
    if p_qty > 0 then update ops.shipment_line x set quantity = p_qty where x.id = v_row; end if;
  elsif p_qty > 0 then
    insert into ops.shipment_line (shipment_id, tenant_id, po_line_id, so_line_id, quantity) values (p_shipment, v_t, case v_kind when 'PO' then p_line end, case v_kind when 'SO' then p_line end, p_qty);
  end if;
end $$;
create or replace function public.fn_order_ship(p_line uuid, p_shipment uuid, p_qty numeric) returns void language plpgsql security definer set search_path = '' as $$
declare v_t uuid; s public.shipments;
begin
  select o.tenant_id into v_t from public.purchase_order_lines x join public.purchase_orders o on o.id = x.order_id where x.id = p_line and public.fn_can_edit_orders('PO', o.tenant_id);
  if v_t is null then select o.tenant_id into v_t from public.sales_order_lines x join public.sales_orders o on o.id = x.order_id where x.id = p_line and public.fn_can_edit_orders('SO', o.tenant_id); end if;
  if v_t is null then raise exception 'Order line not found'; end if;
  select * into s from public.shipments x where x.id = p_shipment and x.tenant_id = v_t for share;
  if s.id is null then raise exception 'Shipment not found'; end if;
  if s.status = 'CANCELLED' then raise exception 'This shipment is cancelled'; end if;
  if ops.fn_file_closed(s.id) then raise exception 'The file of this shipment is closed. Open it again first.'; end if;
  perform ops.fn_line_put(p_line, p_shipment, p_qty);
end $$;

-- the shipment, its goods and its start in one: all of it, or nothing
create function public.fn_shipment_from_orders(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_t uuid := public.current_tenant_id(); t public.templates; v_id uuid; l record;
begin
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not public.fn_has_work() then raise exception 'You have no department, function or step in this organization yet' using errcode = '42501'; end if;
  select * into t from public.templates x where x.id = nullif(p ->> 'template_id', '')::uuid and x.is_active and (x.tenant_id = v_t or x.is_default);
  if t.id is null then raise exception 'There is no process for this module yet.'; end if;
  if t.module_id = any (coalesce(public.fn_my_modules_off(), '{}')) then raise exception 'This module is switched off for you. Your Logistics Manager can switch it on.'; end if;
  if coalesce(jsonb_typeof(p -> 'lines'), '') <> 'array' or jsonb_array_length(p -> 'lines') not between 1 and 500 then raise exception 'Choose the goods of the order and their quantity first' using errcode = 'BKORD'; end if;
  insert into public.shipments (tenant_id, module_id, template_id, reference, mot_code, description, counterparty_id, port_of_loading, port_of_discharge, incoterm, bl_type, bl_originals, status, created_by)
    values (v_t, t.module_id, t.id, coalesce(trim(p ->> 'reference'), ''), nullif(p ->> 'mot_code', ''), nullif(trim(p ->> 'description'), ''), nullif(p ->> 'counterparty_id', '')::uuid, nullif(p ->> 'port_of_loading', ''), nullif(p ->> 'port_of_discharge', ''), nullif(p ->> 'incoterm', ''), nullif(p ->> 'bl_type', ''), nullif(p ->> 'bl_originals', '')::smallint, 'PENDING', auth.uid()) returning id into v_id;
  for l in select (e ->> 'line_id')::uuid as line_id, sum((e ->> 'qty')::numeric) as qty from jsonb_array_elements(p -> 'lines') e group by 1 order by 1 loop
    if coalesce(l.qty, 0) <= 0 then raise exception 'Enter a quantity above 0 for every line'; end if;
    perform ops.fn_line_put(l.line_id, v_id, l.qty);
  end loop;
  perform public.fn_shipment_start(v_id);
  return v_id;
end $$;

-- a signal from another system names the order, and its lines with their quantities; without lines the shipment takes all that is still open of it
create function ops.fn_signal_goods(p_shipment uuid, p_tenant uuid, p_kind text, p jsonb) returns void language plpgsql set search_path = '' as $$
declare v_order uuid; l record; n integer := 0;
begin
  if p_kind is null then return; end if;
  select o.id into v_order from ops.fn_orders_approved(p_kind, p_tenant) o where upper(trim(o.order_no)) = upper(trim(p ->> 'order_no')) order by o.order_date desc, o.id limit 1;
  if v_order is null then return; end if;
  if jsonb_typeof(p -> 'lines') = 'array' and exists (select 1 from jsonb_array_elements(p -> 'lines') e where coalesce(e ->> 'line_no', '') !~ '^[0-9]{1,9}$' or coalesce(e ->> 'qty', '') !~ '^[0-9]{1,14}(\.[0-9]{1,4})?$') then raise exception 'Every line needs line_no and qty' using errcode = 'BKORD'; end if;
  for l in select x.id, w.qty, w.line_no from (select a.id, a.line_no from public.purchase_order_lines a where a.order_id = v_order union all select a.id, a.line_no from public.sales_order_lines a where a.order_id = v_order) x
      join lateral (select sum((e ->> 'qty')::numeric) as qty, x.line_no from jsonb_array_elements(p -> 'lines') e where jsonb_typeof(p -> 'lines') = 'array' and (e ->> 'line_no')::integer = x.line_no
        union all select o.approved - o.allocated, x.line_no from ops.fn_order_lines(array[x.id]) o where coalesce(jsonb_typeof(p -> 'lines'), '') <> 'array' and o.block is null) w on w.qty > 0 order by x.id loop
    perform ops.fn_line_put(l.id, p_shipment, l.qty); n := n + 1;
  end loop;
  if n = 0 or jsonb_typeof(p -> 'lines') = 'array' and n <> (select count(distinct (e ->> 'line_no')::integer) from jsonb_array_elements(p -> 'lines') e) then raise exception 'Nothing of order % is left to ship, or a line is not there', p ->> 'order_no' using errcode = 'BKORD'; end if;
end $$;
select pg_temp.splice('public.fn_flow_trigger_once(uuid, text, text, jsonb)', $a$    insert into ops.shipment_order (shipment_id, tenant_id, po_id, so_id) select shipment_id, t.tenant_id, case when k.kind = 'PO' then o.id end, case when k.kind = 'SO' then o.id end
      from (select ops.fn_order_kind_of(mcode) as kind) k cross join lateral ops.fn_orders_approved(k.kind, t.tenant_id) o where upper(trim(o.order_no)) = upper(trim(p_payload ->> 'order_no'));$a$,
  $b$    perform ops.fn_signal_goods(shipment_id, t.tenant_id, ops.fn_order_kind_of(mcode), p_payload);$b$);

-- only orders whose approval counts are offered
create or replace function ops.fn_orders_approved(p_kind text, p_tenant uuid) returns table (id uuid, order_no text, order_date date, party uuid, party_name text, incoterm text, approved_on date, approved_by text, approval_ref text) language sql stable set search_path = '' as $$
  select o.id, o.order_no, o.order_date, o.party, (select coalesce(g.legal_name_en, g.legal_name_ar) from core.organizations g where g.organization_id = o.party), o.incoterm, o.approved_on, o.approved_by, o.approval_ref from (
    select x.id, x.order_no, x.order_date, x.party_organization_id as party, x.incoterm, x.approved_on, x.approved_by, x.approval_ref from public.purchase_orders x where p_kind = 'PO' and x.tenant_id = p_tenant and x.status = 'open' and x.approved_on is not null
    union all select x.id, x.order_no, x.order_date, x.party_organization_id, x.incoterm, x.approved_on, x.approved_by, x.approval_ref from public.sales_orders x where p_kind = 'SO' and x.tenant_id = p_tenant and x.status = 'open' and x.approved_on is not null) o where ops.fn_order_trust(o.id) = 'TRUSTED'
$$;

-- 5. The steps of sold goods --------------------------------------------------------------------------------------------------------------------------
create function public.fn_line_step_save(p jsonb) returns bigint language plpgsql security definer set search_path = '' as $$
declare v_t uuid := public.current_tenant_id(); x ops.shipment_line; e record; b ops.shipment_line_event; v_kind text := upper(p ->> 'kind'); v_q numeric := nullif(p ->> 'qty', '')::numeric; v_day date := nullif(p ->> 'happened_on', '')::date; v_note text := nullif(trim(p ->> 'note'), ''); v_left numeric; v_why text; v_id bigint;
begin
  if not public.fn_has_work() then raise exception 'You have no department, function or step in this organization yet' using errcode = '42501'; end if;
  if nullif(p ->> 'take_back', '') is not null then select * into b from ops.shipment_line_event y where y.id = (p ->> 'take_back')::bigint and y.tenant_id = v_t; end if;
  select * into x from ops.shipment_line y where y.id = coalesce(b.shipment_line_id, nullif(p ->> 'shipment_line_id', '')::uuid) and y.tenant_id = v_t and y.so_line_id is not null for update;
  if x.id is null or public.fn_shipment_module_off(x.shipment_id) then raise exception 'Line of the shipment not found'; end if;
  if ops.fn_file_closed(x.shipment_id) then raise exception 'The file of this shipment is closed. Open it again first.'; end if;
  if exists (select 1 from public.shipments s where s.id = x.shipment_id and s.status = 'CANCELLED') then raise exception 'This shipment is cancelled'; end if;
  if exists (select 1 from public.shipments s where s.id = x.shipment_id and s.is_test) then raise exception 'This is a test run: no goods leave with it'; end if;
  select * into e from ops.fn_line_steps(x.id);
  if b.id is not null then
    if b.reverses is not null or exists (select 1 from ops.shipment_line_event y where y.reverses = b.id) then raise exception 'This was taken back already'; end if;
    if v_note is null then raise exception 'Enter the reason'; end if;
    v_left := case b.kind when 'PICKED' then e.picked - e.packed when 'PACKED' then e.packed - e.dispatched when 'DISPATCHED' then e.dispatched - e.delivered when 'DELIVERED' then e.delivered - e.returned else e.returned end;
    if b.quantity > v_left then raise exception 'What came after it has to be taken back first'; end if;
    insert into ops.shipment_line_event (tenant_id, shipment_line_id, kind, quantity, happened_on, note, reverses) values (v_t, x.id, b.kind, b.quantity, current_date, v_note, b.id) returning id into v_id;
    return v_id;
  end if;
  if v_kind is null or v_kind not in ('PICKED', 'PACKED', 'DISPATCHED', 'DELIVERED', 'RETURNED') then raise exception 'Choose what happened'; end if;
  if coalesce(v_q, 0) <= 0 then raise exception 'Enter a quantity above 0'; end if;
  if v_day is null or v_day > current_date then raise exception 'Enter the day it happened'; end if;
  if not exists (select 1 from public.shipment_steps y where y.shipment_id = x.shipment_id) then raise exception 'This shipment has not started yet'; end if;
  v_left := case v_kind when 'PICKED' then x.quantity - e.picked when 'PACKED' then e.picked - e.packed when 'DISPATCHED' then e.packed - e.dispatched when 'DELIVERED' then e.dispatched - e.delivered else e.delivered - e.returned end;
  if v_q > v_left then raise exception '%', format(case v_kind when 'PICKED' then 'Only %s of this line are left to pick' when 'PACKED' then 'Only %s are picked and not packed yet' when 'DISPATCHED' then 'Only %s are packed and not sent yet' when 'DELIVERED' then 'Only %s are on the way' else 'Only %s were delivered' end, trim_scale(v_left)); end if;
  if v_kind in ('DELIVERED', 'RETURNED') and nullif(trim(p ->> 'reference'), '') is null then raise exception 'Enter the number of the paper that proves it'; end if;
  if v_kind in ('PICKED', 'PACKED', 'DISPATCHED') then
    v_why := ops.fn_hold_said(x.shipment_id);
    -- the truth is written down also when it should not have happened; it is marked, and the reason is asked
    if v_why is not null and not (v_kind = 'DISPATCHED' and coalesce((p ->> 'happened')::boolean, false)) then raise exception 'This shipment is on hold: %', v_why using errcode = 'BKORD'; end if;
    if v_why is not null and v_note is null then raise exception 'These goods left although the shipment was on hold. Enter why.'; end if;
  end if;
  insert into ops.shipment_line_event (tenant_id, shipment_line_id, kind, quantity, happened_on, lot_no, reference, note, under_hold) values (v_t, x.id, v_kind, v_q, v_day, nullif(trim(p ->> 'lot_no'), ''), nullif(trim(p ->> 'reference'), ''), v_note, left(v_why, 1000)) returning id into v_id;
  return v_id;
end $$;

-- 6. The two queues, and what is held ------------------------------------------------------------------------------------------------------------------
create function public.fn_order_queue(p jsonb) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_t uuid := public.current_tenant_id(); v_kind text := upper(p ->> 'kind'); v_find text := lower(trim(coalesce(p ->> 'search', ''))); v_show text := coalesce(p ->> 'show', 'READY'); v_page integer := greatest(coalesce((p ->> 'page')::integer, 1), 1); v_ids uuid[]; v_out jsonb;
begin
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not public.fn_has_work() then raise exception 'You have no department, function or step in this organization yet' using errcode = '42501'; end if;
  if v_kind is null or v_kind not in ('PO', 'SO') then raise exception 'Choose purchase orders or sales orders'; end if;
  select array_agg(x.id) into v_ids from (select l.id, o.order_no, l.item_code, l.description_en, l.description_ar, o.stakeholder_id from public.purchase_orders o join public.purchase_order_lines l on l.order_id = o.id where v_kind = 'PO' and o.tenant_id = v_t
      union all select l.id, o.order_no, l.item_code, l.description_en, l.description_ar, o.stakeholder_id from public.sales_orders o join public.sales_order_lines l on l.order_id = o.id where v_kind = 'SO' and o.tenant_id = v_t) x left join core.organizations g on g.organization_id = x.stakeholder_id
    where (jsonb_typeof(p -> 'lines') is distinct from 'array' or p -> 'lines' ? x.id::text) and (v_find = '' or strpos(lower(concat_ws(' ', x.order_no, x.item_code, x.description_en, x.description_ar, g.legal_name_en, g.legal_name_ar)), v_find) > 0);
  with l as materialized (select x.*, case when x.block is not null then x.block when x.allocated > x.approved then 'TOO_MUCH' when x.allocated >= x.approved then 'NOTHING_LEFT' end as why from ops.fn_order_lines(v_ids) x),
    f as materialized (select l.* from l where case v_show when 'READY' then l.why is null when 'BLOCKED' then l.why not in ('NOTHING_LEFT', 'LINE_CLOSED', 'APPROVAL_CLOSED') and (l.why not in ('ORDER_CANCELLED', 'LINE_CANCELLED') or l.allocated > 0) when 'DONE' then l.why in ('NOTHING_LEFT', 'LINE_CLOSED', 'APPROVAL_CLOSED') else true end),
    o as (select x.id, x.order_date, x.stakeholder_id, x.incoterm from public.purchase_orders x where v_kind = 'PO' and x.tenant_id = v_t union all select x.id, x.order_date, x.stakeholder_id, x.incoterm from public.sales_orders x where v_kind = 'SO' and x.tenant_id = v_t),
    pg as (select f.*, o.order_date, o.stakeholder_id, o.incoterm, row_number() over (order by o.order_date desc, f.order_no, f.line_no, f.line_id) as nr from f join o on o.id = f.order_id order by nr offset (v_page - 1) * 100 limit 100)
  select jsonb_build_object('kind', v_kind, 'manager', public.fn_is_manager(), 'total', (select count(*) from f), 'counts', (select jsonb_build_object('READY', count(*) filter (where l.why is null), 'BLOCKED', count(*) filter (where l.why not in ('NOTHING_LEFT', 'LINE_CLOSED', 'APPROVAL_CLOSED') and (l.why not in ('ORDER_CANCELLED', 'LINE_CANCELLED') or l.allocated > 0)), 'DONE', count(*) filter (where l.why in ('NOTHING_LEFT', 'LINE_CLOSED', 'APPROVAL_CLOSED'))) from l),
    'lines', coalesce((select jsonb_agg(jsonb_build_object('id', pg.line_id, 'order_id', pg.order_id, 'order_no', pg.order_no, 'order_date', pg.order_date, 'line_no', pg.line_no, 'item_code', pg.item_code, 'description', pg.description, 'uom', pg.uom, 'party', pg.stakeholder_id, 'party_name', (select coalesce(g.legal_name_en, g.legal_name_ar) from core.organizations g where g.organization_id = pg.stakeholder_id), 'incoterm', pg.incoterm,
        'approved', pg.approved, 'allocated', pg.allocated, 'available', case when pg.why is null then pg.approved - pg.allocated else 0 end, 'why', pg.why,
        'fulfilled', case v_kind when 'SO' then (select s.on_the_way + s.delivered + s.done from ops.fn_sales_lines(array[pg.line_id]) s) else (select coalesce(sum(x.quantity), 0) from ops.shipment_line x join public.shipments h on h.id = x.shipment_id where x.po_line_id = pg.line_id and h.status <> 'CANCELLED' and (h.status = 'COMPLETED'
          or exists (select 1 from cst.declaration d join cst.declaration_line y on y.declaration_id = d.id join goods_services.lot b on b.declaration_line_id = y.id where d.shipment_id = h.id and y.item_code = pg.item_code))) end,
        'approval', (select jsonb_build_object('revision_id', r.id, 'revision', r.revision, 'version', (select count(*) from ops.order_revision n where n.id <= r.id and (n.po_id = r.po_id or n.so_id = r.so_id)), 'origin', r.origin, 'source', r.source_name, 'on', r.approved_on, 'by', r.approved_by, 'ref', r.approval_ref, 'mine', r.created_by = auth.uid(),
            'checked', (select jsonb_build_object('result', c.result, 'evidence', c.evidence, 'by', u.full_name, 'on', c.checked_at::date) from ops.order_check c left join public.users u on u.id = c.checked_by where c.revision_id = r.id)) from ops.fn_order_last(pg.order_id) r where r.id is not null)) order by pg.nr) from pg), '[]')) into v_out;
  return v_out;
end $$;

-- every version of one order, with who checked it
create function public.fn_order_versions(p_order uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'origin', r.origin, 'status', r.status, 'revision', r.revision, 'source', r.source_name, 'source_order_id', r.source_order_id, 'on', r.approved_on, 'by', r.approved_by, 'ref', r.approval_ref, 'at', r.created_at, 'recorded_by', (select u.full_name from public.users u where u.id = r.created_by), 'terms', r.terms,
      'checked', (select jsonb_build_object('result', c.result, 'evidence', c.evidence, 'by', u.full_name, 'on', c.checked_at::date) from ops.order_check c left join public.users u on u.id = c.checked_by where c.revision_id = r.id)) order by r.id desc), '[]')
  from ops.order_revision r where p_order in (r.po_id, r.so_id) and (public.is_platform_admin() or r.tenant_id = public.current_tenant_id()) and public.fn_has_work() $$;

-- shipments that are held, declarations without an order, goods that left under a hold
create function public.fn_order_differences() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_t uuid := public.current_tenant_id();
begin
  if v_t is null or not public.fn_has_work() then raise exception 'You have no department, function or step in this organization yet' using errcode = '42501'; end if;
  return jsonb_build_object('from_day', ops.fn_order_control_from(v_t),
    'held', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'reference', s.reference, 'left', ops.fn_shipment_left(s.id), 'holds', h.holds) order by s.created_at desc) from public.shipments s cross join lateral (select jsonb_agg(to_jsonb(x)) as holds from ops.fn_order_holds(s.id) x) h
      where s.tenant_id = v_t and s.status not in ('CANCELLED', 'COMPLETED') and s.parent_ship is null and h.holds is not null and (exists (select 1 from public.shipment_steps y where y.shipment_id = s.id) or exists (select 1 from ops.shipment_line y where y.shipment_id = s.id))), '[]'),
    'declared', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'declaration_no', d.declaration_no, 'direction', d.direction, 'on', coalesce(d.lodged_at, d.released_at)::date) order by d.created_at desc) from (select * from cst.declaration x where x.tenant_id = v_t and x.shipment_id is null and x.status not in ('DRAFT', 'CANCELLED') and x.created_at::date >= ops.fn_order_control_from(v_t) order by x.created_at desc limit 200) d), '[]'),
    'left_under_hold', coalesce((select jsonb_agg(jsonb_build_object('shipment', s.id, 'reference', s.reference, 'qty', e.quantity, 'on', e.happened_on, 'why', e.under_hold, 'note', e.note, 'by', (select u.full_name from public.users u where u.id = e.created_by)) order by e.id desc) from ops.shipment_line_event e join ops.shipment_line x on x.id = e.shipment_line_id join public.shipments s on s.id = x.shipment_id
      where e.tenant_id = v_t and e.under_hold is not null and e.reverses is null and not exists (select 1 from ops.shipment_line_event r where r.reverses = e.id)), '[]'));
end $$;

create function public.fn_order_sources() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_t uuid := public.current_tenant_id();
begin
  if v_t is null or not public.fn_is_manager() then raise exception 'Only a manager sees the connections' using errcode = '42501'; end if;
  return jsonb_build_object('sources', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'kinds', s.kinds, 'key_end', s.key_end, 'since', s.created_at::date, 'closed', s.closed_at::date, 'last', (select max(m.received_at) from ops.order_message m where m.source_id = s.id)) order by s.closed_at nulls first, s.created_at desc) from ops.order_source s where s.tenant_id = v_t), '[]'),
    'messages', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'at', m.received_at, 'source', (select s.name from ops.order_source s where s.id = m.source_id), 'kind', m.kind, 'order_no', m.order_no, 'revision', m.revision, 'result', m.result, 'reason', m.reason, 'said', m.said, 'tries', m.tries) order by m.id desc) from (select * from ops.order_message x where x.tenant_id = v_t order by x.id desc limit 200) m), '[]'));
end $$;

-- the goods of a shipment with their steps, and its holds: shown on the shipment
create function public.fn_shipment_goods(p_shipment uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('kind', ops.fn_order_kind_of(m.code::text), 'left', ops.fn_shipment_left(s.id), 'started', exists (select 1 from public.shipment_steps y where y.shipment_id = s.id), 'holds', coalesce((select jsonb_agg(to_jsonb(h)) from ops.fn_order_holds(s.id) h), '[]'),
    'lines', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'line_id', l.line_id, 'order_no', l.order_no, 'line_no', l.line_no, 'item_code', l.item_code, 'description', l.description, 'uom', l.uom, 'qty', x.quantity, 'picked', e.picked, 'packed', e.packed, 'dispatched', e.dispatched, 'delivered', e.delivered, 'returned', e.returned,
        'events', (select coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'kind', v.kind, 'qty', v.quantity, 'on', v.happened_on, 'lot_no', v.lot_no, 'reference', v.reference, 'note', v.note, 'under_hold', v.under_hold, 'by', (select u.full_name from public.users u where u.id = v.created_by), 'taken_back', (select r.note from ops.shipment_line_event r where r.reverses = v.id)) order by v.id), '[]') from ops.shipment_line_event v where v.shipment_line_id = x.id and v.reverses is null)) order by l.order_no, l.line_no)
      from ops.shipment_line x cross join lateral ops.fn_order_lines(array[coalesce(x.po_line_id, x.so_line_id)]) l cross join lateral ops.fn_line_steps(x.id) e where x.shipment_id = s.id), '[]'))
  from public.shipments s join public.modules m on m.id = s.module_id where s.id = p_shipment and not public.fn_shipment_module_off(s.id) and (public.is_platform_admin() or s.tenant_id = public.current_tenant_id() or s.tenant_id = any (coalesce(public.fn_director_companies(), '{}'::uuid[])))
$$;

-- a sales order from the order to the bill
select pg_temp.splice('public.fn_order_progress(uuid)', $a$  if o.id is null or not public.fn_can_edit_orders('PO', o.tenant_id) then raise exception 'Order not found'; end if;$a$, $b$  if o.id is null and exists (select 1 from public.sales_orders x where x.id = p_order and public.fn_can_edit_orders('SO', x.tenant_id)) then return ops.fn_sales_progress(p_order); end if;
  if o.id is null or not public.fn_can_edit_orders('PO', o.tenant_id) then raise exception 'Order not found'; end if;$b$);
create function ops.fn_sales_progress(p_order uuid) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('kind', 'SO', 'order_no', o.order_no, 'open', o.status::text <> 'cancelled',
    'lines', coalesce((select jsonb_agg((to_jsonb(r) - 'line_id') || jsonb_build_object('id', l.id, 'line_no', l.line_no, 'item_code', l.item_code, 'description', coalesce(l.description_en, l.description_ar), 'uom', l.uom,
        'shipments', coalesce((select jsonb_agg(jsonb_build_object('id', h.id, 'reference', h.reference, 'status', h.status, 'qty', x.quantity) order by h.created_at) from ops.shipment_line x join public.shipments h on h.id = x.shipment_id where x.so_line_id = l.id), '[]')) order by l.line_no)
      from public.sales_order_lines l join ops.fn_sales_lines((select array_agg(k.id) from public.sales_order_lines k where k.order_id = o.id)) r on r.line_id = l.id where l.order_id = o.id), '[]'),
    'shipments', coalesce((select jsonb_agg(jsonb_build_object('id', h.id, 'reference', h.reference) order by h.created_at desc) from (select x.id, x.reference, x.created_at from public.shipments x join public.modules m on m.id = x.module_id and m.direction::text = 'OUTBOUND' where x.tenant_id = o.tenant_id and x.status not in ('CANCELLED', 'COMPLETED') order by x.created_at desc limit 200) h), '[]'))
  from public.sales_orders o where o.id = p_order $$;

-- a file with a difference to its orders stays open
select pg_temp.splice('ops.fn_file_open(uuid)', $a$      union all select 7, 'REFUSED_GOODS'$a$, $b$      union all select 8, 'ORDERS', count(*), string_agg(concat_ws(' / ', h.order_no, h.line_no), ', ' order by h.order_no, h.line_no) from s cross join lateral ops.fn_order_holds(s.id) h
      union all select 7, 'REFUSED_GOODS'$b$);
create constraint trigger trg_90_order after insert or update of status on cst.declaration deferrable initially deferred for each row when (new.status not in ('DRAFT', 'CANCELLED')) execute function cst.trg_declaration_order();
create constraint trigger trg_90_order after insert or update of item_code on cst.declaration_line deferrable initially deferred for each row execute function cst.trg_declaration_order();
select pg_temp.splice('public.fn_cst_declaration_save(jsonb)', $a$  perform cst.fn_estimate_taxes(v_id, coalesce(nullif(p->>'vat_pct','')::numeric, 14));$a$, $b$  set constraints cst.trg_90_order immediate;
  set constraints cst.trg_90_order deferred;
  perform cst.fn_estimate_taxes(v_id, coalesce(nullif(p->>'vat_pct','')::numeric, 14));$b$);

-- goods without a class travel on no order. A class is chosen once also after the draft: until now a class that was never chosen could not be chosen any more.
select pg_temp.splice('goods_services.guard_item_lifecycle()', $a$    or new.type_code      is distinct from old.type_code
$a$, $b$    or (new.type_code     is distinct from old.type_code and old.type_code <> 'UNSORTED')
$b$);
select pg_temp.splice('public.fn_item_save(uuid, jsonb, boolean, jsonb)', $a$      type_code         = case when cur.status = 'DRAFT' then$a$, $b$      type_code         = case when cur.status = 'DRAFT' or cur.type_code = 'UNSORTED' then$b$);

revoke all on function ops.fn_order_lines(uuid[]), ops.fn_block_said(text), ops.trg_shipment_line_order(), ops.fn_line_steps(uuid), ops.fn_sales_lines(uuid[]), ops.fn_shipment_left(uuid), ops.fn_order_holds(uuid), ops.fn_hold_said(uuid), ops.fn_shipment_go(uuid), ops.trg_step_order(), cst.trg_declaration_order(), cst.fn_declaration_order(uuid), ops.fn_line_put(uuid, uuid, numeric), ops.fn_signal_goods(uuid, uuid, text, jsonb), ops.fn_sales_progress(uuid) from public, anon, authenticated;
revoke all on function public.fn_shipment_from_orders(jsonb), public.fn_line_step_save(jsonb), public.fn_order_queue(jsonb), public.fn_order_versions(uuid), public.fn_order_differences(), public.fn_order_sources(), public.fn_shipment_goods(uuid) from public, anon;
grant execute on function public.fn_shipment_from_orders(jsonb), public.fn_line_step_save(jsonb), public.fn_order_queue(jsonb), public.fn_order_versions(uuid), public.fn_order_differences(), public.fn_order_sources(), public.fn_shipment_goods(uuid) to authenticated;

select public.fn_app_change_note('Orders', 'APPROVED ORDERS (/orders/approved) shows the lines of approved material purchase orders and approved finished goods sales orders: approved, on shipments, fulfilled and still free, or why nothing of a line may go. You tick lines and start a shipment with them.');
select public.fn_app_change_note('Shipments', 'A shipment is held when an order on it loses its approval, is cancelled or is cut below what is on shipments. Until this is settled no step before departure is completed and nothing is declared to customs; what already left can still be written down. Sold goods are followed line by line: picked, packed, on the way, delivered, sent back.');
