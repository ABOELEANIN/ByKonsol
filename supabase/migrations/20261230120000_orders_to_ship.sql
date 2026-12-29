-- The tab 0_ORDERS of the page SHIPMENTS (docs/adr/0068): approved orders with goods still to ship, by the week of their readiness day.
set local lock_timeout = '3s';

alter table public.purchase_orders add column ready_on date;
alter table public.sales_orders add column ready_on date;
comment on column public.purchase_orders.ready_on is 'The day on which the goods are ready to leave the vendor. Empty: nobody has said it yet.';
comment on column public.sales_orders.ready_on is 'The day on which the goods are ready to leave the organization. Empty: nobody has said it yet.';

create function ops.fn_order_ready_put(p_kind text, p_order uuid, p_ready_on date) returns void language sql set search_path = '' as $$
  update public.purchase_orders set ready_on = p_ready_on where p_kind = 'PO' and id = p_order and ready_on is distinct from p_ready_on;
  update public.sales_orders set ready_on = p_ready_on where p_kind = 'SO' and id = p_order and ready_on is distinct from p_ready_on;
$$;
comment on function ops.fn_order_ready_put(text, uuid, date) is 'Writes the readiness day of an order. The callers check who may do it.';

-- pairs of text: what it was, what it is now
create function pg_temp.swap(f regprocedure, variadic pairs text[]) returns void language plpgsql as $$
declare v text := pg_get_functiondef(f); begin
  for i in 1 .. array_length(pairs, 1) by 2 loop
    if length(v) - length(replace(v, pairs[i], '')) <> length(pairs[i]) then raise exception '%: this place was not found once: %', f, pairs[i]; end if;
    v := replace(v, pairs[i], pairs[i + 1]);
  end loop;
  execute v;
end $$;
-- an order that is saved, uploaded or sent without the field keeps the day it has
select pg_temp.swap('public.fn_save_orders(text,jsonb,uuid)', $q$    if o ? 'approved_on' then perform ops.fn_order_approval_keep(p_kind, v_id, o); end if;$q$, $q$    if o ? 'ready_on' then
      begin perform ops.fn_order_ready_put(p_kind, v_id, nullif(btrim(o ->> 'ready_on'), '')::date);
      exception when data_exception then raise exception 'Order %: the readiness day is not a date', v_no; end;
    end if;
    if o ? 'approved_on' then perform ops.fn_order_approval_keep(p_kind, v_id, o); end if;$q$);
select pg_temp.swap('ops.fn_order_write(text,uuid,uuid,uuid,jsonb)', $q$  perform set_config('ops.new_version', v_id::text, true);$q$, $q$  if p ? 'ready_on' then perform ops.fn_order_ready_put(p_kind, v_id, nullif(btrim(p ->> 'ready_on'), '')::date); end if;
  perform set_config('ops.new_version', v_id::text, true);$q$);

-- The week of the owner starts on Saturday and ends on Thursday. Friday belongs to the week that ended the day before.
create function ops.fn_week_start(p_day date) returns date language sql immutable set search_path = '' as $$
  select p_day - ((extract(dow from p_day)::int + 1) % 7)
$$;
comment on function ops.fn_week_start(date) is 'The Saturday on which the week of this day starts.';

create function ops.fn_ready_group(p_ready_on date, p_today date) returns text language sql immutable set search_path = '' as $$
  select case when p_ready_on is null then 'NOT_READY' else case (ops.fn_week_start(p_ready_on) - ops.fn_week_start(p_today)) / 7
    when 0 then 'READY' when 1 then 'READY_NEXT' when -1 then 'DELAYED_1' else case when p_ready_on < p_today then 'DELAYED_2' else 'NOT_READY' end end end
$$;
comment on function ops.fn_ready_group(date, date) is 'The group of a readiness day, by weeks: DELAYED_2, DELAYED_1, READY, READY_NEXT or NOT_READY.';

create function public.fn_orders_to_ship(p_group text default null, p_module text default null, p_search text default null, p_page integer default 1) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_t uuid := public.current_tenant_id(); v_off text[]; v_find text := lower(btrim(coalesce(p_search, ''))); v_size constant int := 25; v_today date := (now() at time zone 'Africa/Cairo')::date; v_lines uuid[]; v jsonb;
begin
  if auth.uid() is null or v_t is null or not public.fn_has_work() then return null; end if;
  select coalesce(array_agg(m.code::text), '{}') into v_off from public.modules m where m.id = any (coalesce(public.fn_my_modules_off(), '{}'));
  select array_agg(l.id) into v_lines from (select x.id from public.purchase_order_lines x join public.purchase_orders o on o.id = x.order_id where o.tenant_id = v_t and o.status = 'open'
    union all select x.id from public.sales_order_lines x join public.sales_orders o on o.id = x.order_id where o.tenant_id = v_t and o.status = 'open') l;
  with l as materialized (select x.* from ops.fn_order_lines(v_lines) x where x.block is null),
  -- an order stays here while something of it is on no request and no shipment
  w as materialized (select l.order_id, l.kind, bool_or(l.allocated > 0) as partly from l group by 1, 2 having bool_or(l.allocated < l.approved)),
  o as materialized (select w.*, h.order_no, h.order_date, h.incoterm, h.notes, h.ready_on, h.party from w join lateral (
      select p.order_no, p.order_date, p.incoterm, p.notes, p.ready_on, p.party_organization_id as party from public.purchase_orders p where w.kind = 'PO' and p.id = w.order_id
      union all select p.order_no, p.order_date, p.incoterm, p.notes, p.ready_on, p.party_organization_id from public.sales_orders p where w.kind = 'SO' and p.id = w.order_id) h on true),
  -- foreign goods come in by FIN and go out by FOU, the others by LIN and LOU
  c as materialized (select g.organization_id as party, coalesce(g.legal_name_en, g.legal_name_ar) as name, g.country_code::text as country, coalesce(ops.fn_foreign(v_t, g.organization_id), false) as abroad from core.organizations g where g.organization_id in (select o.party from o)),
  f as materialized (select o.*, c.name, c.country, m.module, ops.fn_ready_group(o.ready_on, v_today) as grp from o left join c on c.party = o.party
      cross join lateral (select case when coalesce(c.abroad, false) then 'F' else 'L' end || case o.kind when 'PO' then 'IN' else 'OU' end as module) m
    where m.module <> all (v_off) and (coalesce(p_module, '') = '' or m.module = p_module)
      and (v_find = '' or strpos(lower(concat_ws(' ', o.order_no, c.name)), v_find) > 0 or exists (select 1 from l where l.order_id = o.order_id and strpos(lower(concat_ws(' ', l.item_code, l.description)), v_find) > 0))),
  r as (select f.*, row_number() over (order by f.ready_on nulls last, f.order_date, f.order_no, f.order_id) as nr from f where f.grp = p_group),
  k as (select r.* from r order by r.nr limit v_size offset (greatest(coalesce(p_page, 1), 1) - 1) * v_size),
  may as (select x.kind, public.fn_can_edit_orders(x.kind) as edit, public.fn_can_create_shipments(x.kind) as ship from (values ('PO'), ('SO')) x (kind))
  select jsonb_build_object('week', ops.fn_week_start(v_today), 'size', v_size, 'groups', coalesce((select jsonb_object_agg(g.grp, g.n) from (select f.grp, count(*) as n from f group by 1) g), '{}'),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('id', k.order_id, 'kind', k.kind, 'no', k.order_no, 'date', k.order_date, 'ready', k.ready_on, 'incoterm', k.incoterm, 'notes', nullif(btrim(k.notes), ''), 'party', k.name, 'country', k.country, 'module', k.module, 'partly', k.partly, 'edit', may.edit, 'ship', may.ship,
        'lines', (select jsonb_agg(jsonb_build_object('id', l.line_id, 'line_no', l.line_no, 'item_code', l.item_code, 'description', l.description, 'names', goods_services.names(i.organization_uid, i.item_code, i.name_i18n), 'uom', l.uom, 'ordered', l.approved, 'shipped', l.allocated, 'left', greatest(l.approved - l.allocated, 0)) order by l.line_no, l.line_id)
          from l left join goods_services.goods_services i on i.organization_uid = core.tenant_org(v_t) and i.item_code = goods_services.norm_code(l.item_code) where l.order_id = k.order_id)) order by k.nr) from k join may on may.kind = k.kind), '[]')) into v;
  return v;
end $$;
comment on function public.fn_orders_to_ship(text, text, text, integer) is 'The tab 0_ORDERS of SHIPMENTS: how many approved orders with goods still to ship each readiness group has, and the orders of one group, without prices.';

create function public.fn_order_ready_save(p_order uuid, p_ready_on date) returns void language plpgsql security definer set search_path = '' as $$
declare v_t uuid := public.current_tenant_id(); v_kind text;
begin
  select x.kind into v_kind from (select 'PO' as kind, o.id, o.tenant_id, o.status from public.purchase_orders o union all select 'SO', o.id, o.tenant_id, o.status from public.sales_orders o) x where x.id = p_order and x.tenant_id = v_t and x.status <> 'cancelled';
  if v_kind is null then raise exception 'This order is not here any more' using errcode = '42501'; end if;
  if not public.fn_can_edit_orders(v_kind) then raise exception '%', case v_kind when 'PO' then 'Only Purchasing and the Logistics Manager can change purchase orders' else 'Only Sales and the Logistics Manager can change sales orders' end using errcode = '42501'; end if;
  -- the name of the person first: it refuses while somebody else is editing the order
  if v_kind = 'PO' then update public.purchase_orders set updated_by = auth.uid() where id = p_order; else update public.sales_orders set updated_by = auth.uid() where id = p_order; end if;
  perform ops.fn_order_ready_put(v_kind, p_order, p_ready_on);
end $$;
comment on function public.fn_order_ready_save(uuid, date) is 'The readiness day of one order, entered in the tab 0_ORDERS by those who may edit the order.';

revoke all on function ops.fn_order_ready_put(text, uuid, date), ops.fn_week_start(date), ops.fn_ready_group(date, date) from public, anon, authenticated;
revoke all on function public.fn_orders_to_ship(text, text, text, integer), public.fn_order_ready_save(uuid, date) from public, anon;
grant execute on function public.fn_orders_to_ship(text, text, text, integer), public.fn_order_ready_save(uuid, date) to authenticated;

select public.fn_app_change_note('Shipments', 'The page SHIPMENTS (/shipments) has a new first tab, 0_ORDERS: approved purchase and sales orders with goods that are not on a shipping request or shipment yet, none of them or a part. They stand in five groups by the week of their readiness day, which starts on Saturday and ends on Thursday: DELAYED 2 WEEKS, DELAYED 1 WEEK, READY (this week), READY NEXT WEEK and NOT READY (later, or without a day). Groups and orders open and close; an opened order shows what was ordered, shipped and is left, and starts a shipping request.');
select public.fn_app_change_note('Orders', 'Purchase orders and sales orders have a new field, the readiness day: the day the goods are ready to leave. Purchasing, Sales and the Logistics Manager enter it in the order, in the Excel form (column Ready On), in the mapping of a report, or in the tab 0_ORDERS of SHIPMENTS; an ERP can send it as ready_on.');
