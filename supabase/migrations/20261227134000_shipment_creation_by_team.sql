-- Step 1 of the four shipment processes (owner, 27 December 2026; docs/adr/0036): Purchasing creates the inbound shipments (FIN, LIN) and Sales the
-- outbound ones (FOU, LOU), from orders that are approved already. A shipment has one vendor or one customer. It may take one or many orders and one
-- or many goods of them, each in full or in part.
set local lock_timeout = '3s';

create function public.fn_can_create_shipments(p_kind text) returns boolean
language sql stable security definer set search_path to '' as $$
  -- the same people who enter these orders, and the Logistics Director of the organization
  select public.fn_can_edit_orders(p_kind) or coalesce(public.me_role() = 'logistics_director', false)
$$;
comment on function public.fn_can_create_shipments(text) is 'Purchasing creates inbound shipments (PO), Sales outbound ones (SO); managers create both';
revoke all on function public.fn_can_create_shipments(text) from public, anon;
grant execute on function public.fn_can_create_shipments(text) to authenticated, service_role;

create function ops.fn_need_shipment_team(p_kind text) returns void
language plpgsql stable set search_path to '' as $$
begin
  if p_kind is null or public.fn_can_create_shipments(p_kind) then return; end if;
  if p_kind = 'PO' then raise exception 'Only Purchasing and the Logistics Manager can create inbound shipments' using errcode = '42501'; end if;
  raise exception 'Only Sales and the Logistics Manager can create outbound shipments' using errcode = '42501';
end $$;
comment on function ops.fn_need_shipment_team(text) is 'Stops a person who may not create shipments of this kind of order';
revoke all on function ops.fn_need_shipment_team(text) from public, anon, authenticated;

create function ops.fn_one_party_said(p_module text) returns void
language plpgsql immutable set search_path to '' as $$
begin
  if ops.fn_order_kind_of(p_module) = 'PO' then raise exception 'A shipment has goods of one vendor only' using errcode = 'BKORD'; end if;
  raise exception 'A shipment has goods of one customer only' using errcode = 'BKORD';
end $$;
comment on function ops.fn_one_party_said(text) is 'The refusal of a second vendor or customer on a shipment';
revoke all on function ops.fn_one_party_said(text) from public, anon, authenticated;

-- whoever writes: goods and orders of a shipment belong to one vendor or customer, and that is the counterparty of the shipment
create function ops.trg_shipment_one_party() returns trigger
language plpgsql security definer set search_path to '' as $$
declare v_party uuid; v_with uuid; v_module text;
begin
  select coalesce((select o.party_organization_id from public.purchase_orders o where o.id = new.po_id), (select o.party_organization_id from public.sales_orders o where o.id = new.so_id)) into v_party;
  if v_party is null then return new; end if;
  -- two people who add an order to one shipment do it one after the other
  perform pg_advisory_xact_lock(hashtextextended('shipment party ' || new.shipment_id, 0));
  select s.counterparty_id, m.code::text into v_with, v_module from public.shipments s join public.modules m on m.id = s.module_id where s.id = new.shipment_id;
  if v_with <> v_party or exists (select 1 from ops.shipment_order k left join public.purchase_orders a on a.id = k.po_id left join public.sales_orders b on b.id = k.so_id
      where k.shipment_id = new.shipment_id and k.id <> new.id and coalesce(a.party_organization_id, b.party_organization_id) <> v_party) then perform ops.fn_one_party_said(v_module); end if;
  if v_with is null then update public.shipments s set counterparty_id = v_party where s.id = new.shipment_id; end if;
  return new;
end $$;
comment on function ops.trg_shipment_one_party() is 'One vendor or customer per shipment: its orders are all of the counterparty';
revoke all on function ops.trg_shipment_one_party() from public, anon, authenticated;
create trigger trg_10_one_party before insert or update of po_id, so_id, shipment_id on ops.shipment_order for each row execute function ops.trg_shipment_one_party();

-- what the page NEW SHIPMENT offers: which kinds this person may create, and the vendors and customers with approved goods that are still free
create function public.fn_shipment_start_choices() returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare v_t uuid := public.current_tenant_id(); v_kind text; v_may boolean; v_lines uuid[]; v_out jsonb := '{}';
begin
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  foreach v_kind in array array['PO', 'SO'] loop
    v_may := public.fn_can_create_shipments(v_kind);
    v_lines := case when not v_may then null when v_kind = 'PO' then (select array_agg(x.id) from public.purchase_order_lines x join public.purchase_orders o on o.id = x.order_id where o.tenant_id = v_t and o.status = 'open')
      else (select array_agg(x.id) from public.sales_order_lines x join public.sales_orders o on o.id = x.order_id where o.tenant_id = v_t and o.status = 'open') end;
    v_out := v_out || jsonb_build_object(v_kind, jsonb_build_object('may', v_may, 'parties', coalesce((
      select jsonb_agg(jsonb_build_object('id', z.party, 'name', z.name, 'orders', z.orders, 'lines', z.lines) order by lower(z.name), z.party) from (
        select o.party, coalesce(g.legal_name_en, g.legal_name_ar) as name, count(distinct l.order_id) as orders, count(*) as lines from ops.fn_order_lines(v_lines) l
          join lateral (select a.party_organization_id as party from public.purchase_orders a where a.id = l.order_id union all select a.party_organization_id from public.sales_orders a where a.id = l.order_id) o on true
          join core.organizations g on g.organization_id = o.party where l.block is null and l.allocated < l.approved group by 1, 2) z), '[]')));
  end loop;
  return v_out;
end $$;
comment on function public.fn_shipment_start_choices() is 'Page NEW SHIPMENT: the kinds of shipment a person may create, and the vendors and customers with approved goods still free';
revoke all on function public.fn_shipment_start_choices() from public, anon;
grant execute on function public.fn_shipment_start_choices() to authenticated, service_role;

-- the functions that create or start a shipment look at the team; the lines of orders can be asked for by vendor, customer or order
CREATE OR REPLACE FUNCTION public.fn_shipment_from_orders(p jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := public.current_tenant_id(); t public.templates; v_id uuid; l record; v_party uuid[];
begin
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not public.fn_has_work() then raise exception 'You have no department, function or step in this organization yet' using errcode = '42501'; end if;
  select * into t from public.templates x where x.id = nullif(p ->> 'template_id', '')::uuid and x.is_active and (x.tenant_id = v_t or x.is_default);
  if t.id is null then raise exception 'There is no process for this module yet.'; end if;
  if t.module_id = any (coalesce(public.fn_my_modules_off(), '{}')) then raise exception 'This module is switched off for you. Your Logistics Manager can switch it on.'; end if;
  if coalesce(jsonb_typeof(p -> 'lines'), '') <> 'array' or jsonb_array_length(p -> 'lines') not between 1 and 500 then raise exception 'Choose the goods of the order and their quantity first' using errcode = 'BKORD'; end if;
  perform ops.fn_need_shipment_team((select ops.fn_order_kind_of(m.code::text) from public.modules m where m.id = t.module_id));
  -- with whom: the one vendor or customer of the orders that were chosen
  select array_agg(distinct o.party) into v_party from (select (e ->> 'line_id')::uuid as id from jsonb_array_elements(p -> 'lines') e) c
    join lateral (select a.party_organization_id as party from public.purchase_order_lines x join public.purchase_orders a on a.id = x.order_id where x.id = c.id and a.tenant_id = v_t
      union all select a.party_organization_id from public.sales_order_lines x join public.sales_orders a on a.id = x.order_id where x.id = c.id and a.tenant_id = v_t) o on true;
  if cardinality(v_party) > 1 then perform ops.fn_one_party_said((select m.code::text from public.modules m where m.id = t.module_id)); end if;
  insert into public.shipments (tenant_id, module_id, template_id, reference, mot_code, description, counterparty_id, port_of_loading, port_of_discharge, incoterm, bl_type, bl_originals, status, created_by)
    values (v_t, t.module_id, t.id, coalesce(trim(p ->> 'reference'), ''), nullif(p ->> 'mot_code', ''), nullif(trim(p ->> 'description'), ''), coalesce(v_party[1], nullif(p ->> 'counterparty_id', '')::uuid), nullif(p ->> 'port_of_loading', ''), nullif(p ->> 'port_of_discharge', ''), nullif(p ->> 'incoterm', ''), nullif(p ->> 'bl_type', ''), nullif(p ->> 'bl_originals', '')::smallint, 'PENDING', auth.uid()) returning id into v_id;
  for l in select (e ->> 'line_id')::uuid as line_id, sum((e ->> 'qty')::numeric) as qty from jsonb_array_elements(p -> 'lines') e group by 1 order by 1 loop
    if coalesce(l.qty, 0) <= 0 then raise exception 'Enter a quantity above 0 for every line'; end if;
    perform ops.fn_line_put(l.line_id, v_id, l.qty);
  end loop;
  perform public.fn_shipment_start(v_id);
  return v_id;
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
    perform ops.fn_need_shipment_team((select ops.fn_order_kind_of(m.code::text) from public.modules m where m.id = sh.module_id));
    perform ops.fn_shipment_needs_order(p_shipment);
  end if;
  update public.shipments set created_by = coalesce(created_by, auth.uid()) where id = p_shipment;
  perform public.fn_shipment_run(p_shipment);
end $function$;

CREATE OR REPLACE FUNCTION public.fn_flow_start_manual(p_template uuid, p_reference text DEFAULT NULL::text, p_order text DEFAULT NULL::text, p_mode text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t public.templates; v_id uuid;
begin
  select * into t from public.templates x where x.id = p_template;
  if t.id is null or not (public.is_platform_admin() or t.tenant_id = public.current_tenant_id()) then raise exception 'Not allowed'; end if;
  if not public.fn_has_work() then raise exception 'You have no department, function or step in this organization yet'; end if;
  perform ops.fn_need_shipment_team((select ops.fn_order_kind_of(m.code::text) from public.modules m where m.id = t.module_id));
  v_id := public.fn_flow_trigger(p_template, 'MANUAL', null, jsonb_build_object('reference', p_reference, 'order_no', p_order, 'mode', p_mode));
  update public.shipments x set created_by = coalesce(x.created_by, auth.uid()) where x.id = v_id;
  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION public.fn_order_queue(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := public.current_tenant_id(); v_kind text := upper(p ->> 'kind'); v_find text := lower(trim(coalesce(p ->> 'search', ''))); v_show text := coalesce(p ->> 'show', 'READY'); v_page integer := greatest(coalesce((p ->> 'page')::integer, 1), 1); v_ids uuid[]; v_out jsonb;
begin
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not public.fn_has_work() then raise exception 'You have no department, function or step in this organization yet' using errcode = '42501'; end if;
  if v_kind is null or v_kind not in ('PO', 'SO') then raise exception 'Choose purchase orders or sales orders'; end if;
  select array_agg(x.id) into v_ids from (select l.id, l.order_id, o.order_no, l.item_code, l.description_en, l.description_ar, o.stakeholder_id from public.purchase_orders o join public.purchase_order_lines l on l.order_id = o.id where v_kind = 'PO' and o.tenant_id = v_t
      union all select l.id, l.order_id, o.order_no, l.item_code, l.description_en, l.description_ar, o.stakeholder_id from public.sales_orders o join public.sales_order_lines l on l.order_id = o.id where v_kind = 'SO' and o.tenant_id = v_t) x left join core.organizations g on g.organization_id = x.stakeholder_id
    where (jsonb_typeof(p -> 'lines') is distinct from 'array' or p -> 'lines' ? x.id::text)
      and (nullif(p ->> 'party', '') is null or x.stakeholder_id = (p ->> 'party')::uuid) and (nullif(p ->> 'order', '') is null or x.order_id = (p ->> 'order')::uuid) and (v_find = '' or strpos(lower(concat_ws(' ', x.order_no, x.item_code, x.description_en, x.description_ar, g.legal_name_en, g.legal_name_ar)), v_find) > 0);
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
end $function$;

select public.fn_app_change_note('Shipments', 'Purchasing creates inbound shipments (FIN, LIN) and Sales outbound ones (FOU, LOU) on the page NEW SHIPMENT; the Logistics Manager can create both. One vendor or customer is chosen first, then whole orders or single goods of one or more approved orders, each in full or in part.');
