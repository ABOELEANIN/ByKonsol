-- Release 35. The boundary of the system (owner, 25 December 2026, ADR 0019): inbound starts from an approved purchase order for materials, outbound from an
-- approved sales order for finished goods. An order keeps who approved it upstream, and a shipment starts only from such an order. Shipments that run
-- already go on.
create function pg_temp.splice(f regprocedure, was text, becomes text) returns void language plpgsql as $$
declare d text := replace(pg_get_functiondef(f), chr(13), '');
begin
  if (length(d) - length(replace(d, was, ''))) <> length(was) then raise exception '% is not as expected: %', f, was; end if;
  execute replace(d, was, becomes);
end $$;

-- 1. The approval that was given upstream --------------------------------------------------------------------------------------------------------------
do $$ declare t text; begin
  foreach t in array array['purchase_orders', 'sales_orders'] loop
    execute format('alter table public.%I add column approved_on date, add column approved_by text constraint %I check (length(trim(approved_by)) between 1 and 200), add column approval_ref text constraint %I check (length(trim(approval_ref)) between 1 and 200),
      add constraint %I check (approved_on is null and approved_by is null and approval_ref is null or approved_on is not null and coalesce(approved_by, approval_ref) is not null)', t, t || '_approved_by_check', t || '_approval_ref_check', t || '_approval_check');
    execute format('comment on column public.%I.approved_on is ''The day the order was approved in the ERP or business system it comes from; empty: not known, and no shipment starts from it''', t);
    execute format('comment on column public.%I.approved_by is ''Who approved the order there, as that system names the person''', t);
    execute format('comment on column public.%I.approval_ref is ''The number of the approval there''', t);
  end loop;
end $$;

-- a key that was not sent leaves what is there; an empty day takes the approval off
create function ops.fn_order_approval_keep(p_kind text, p_id uuid, o jsonb) returns void language plpgsql set search_path = '' as $$
declare v_on date; v_by text := nullif(trim(o ->> 'approved_by'), ''); v_ref text := nullif(trim(o ->> 'approval_ref'), '');
begin
  begin v_on := nullif(trim(o ->> 'approved_on'), '')::date;
  exception when others then raise exception 'Order %: the day of the approval is not a date', o ->> 'order_no'; end;
  if v_on is null and coalesce(v_by, v_ref) is not null then raise exception 'Order %: enter the day of the approval', o ->> 'order_no'; end if;
  if v_on is not null and coalesce(v_by, v_ref) is null then raise exception 'Order %: enter who approved it, or the number of the approval', o ->> 'order_no'; end if;
  if v_on > current_date then raise exception 'Order %: the approval lies in the future', o ->> 'order_no'; end if;
  if greatest(length(v_by), length(v_ref)) > 200 then raise exception 'Order %: up to 200 characters for the approval', o ->> 'order_no'; end if;
  execute format('update public.%I set approved_on = $2, approved_by = $3, approval_ref = $4 where id = $1 and (approved_on, approved_by, approval_ref) is distinct from ($2, $3, $4)', case p_kind when 'PO' then 'purchase_orders' else 'sales_orders' end) using p_id, v_on, v_by, v_ref;
end $$;
revoke all on function ops.fn_order_approval_keep(text, uuid, jsonb) from public, anon, authenticated;
select pg_temp.splice('public.fn_save_orders(text, jsonb, uuid)', $a$    v_out := v_out || jsonb_build_object('id', v_id, 'order_no', v_no);$a$,
  $b$    if o ? 'approved_on' then perform ops.fn_order_approval_keep(p_kind, v_id, o); end if;
    v_out := v_out || jsonb_build_object('id', v_id, 'order_no', v_no);$b$);

-- 2. The orders of a shipment --------------------------------------------------------------------------------------------------------------------------
create table ops.shipment_order (
  id bigint generated always as identity primary key,
  shipment_id uuid not null references public.shipments (id) on delete cascade,
  tenant_id uuid not null references core.organizations (organization_id),
  po_id uuid references public.purchase_orders (id),
  so_id uuid references public.sales_orders (id),
  created_by uuid references public.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  check (num_nonnulls(po_id, so_id) = 1),
  unique (shipment_id, po_id),
  unique (shipment_id, so_id)
);
comment on table ops.shipment_order is '[Orders of shipments|Shipments|id|shipment_id,po_id,so_id] The approved orders that a shipment starts from: purchase orders inbound, sales orders outbound.';
create index ix_shipment_order_po on ops.shipment_order (po_id);
create index ix_shipment_order_so on ops.shipment_order (so_id);
create index ix_shipment_order_tenant on ops.shipment_order (tenant_id);
create index ix_shipment_order_created_by on ops.shipment_order (created_by);
alter table ops.shipment_order enable row level security;
revoke all on ops.shipment_order from public, anon, authenticated;
grant select on ops.shipment_order to authenticated;
create policy tenant_read on ops.shipment_order for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), '{}'::uuid[])));
select audit.fn_attach('ops.shipment_order'::regclass, '{}');

-- the kind of order that a way of shipping starts from
create function ops.fn_order_kind_of(p_module text) returns text language sql immutable set search_path = '' as $$ select case when p_module in ('FIN', 'LIN') then 'PO' when p_module in ('FOU', 'LOU') then 'SO' end $$;
-- approved upstream, open here
create function ops.fn_orders_approved(p_kind text, p_tenant uuid) returns table (id uuid, order_no text, order_date date, party uuid, party_name text, incoterm text, approved_on date, approved_by text, approval_ref text) language sql stable set search_path = '' as $$
  select o.id, o.order_no, o.order_date, o.party, (select coalesce(g.legal_name_en, g.legal_name_ar) from core.organizations g where g.organization_id = o.party), o.incoterm, o.approved_on, o.approved_by, o.approval_ref from (
    select x.id, x.order_no, x.order_date, x.party_organization_id as party, x.incoterm, x.approved_on, x.approved_by, x.approval_ref from public.purchase_orders x where p_kind = 'PO' and x.tenant_id = p_tenant and x.status = 'open' and x.approved_on is not null
    union all select x.id, x.order_no, x.order_date, x.party_organization_id, x.incoterm, x.approved_on, x.approved_by, x.approval_ref from public.sales_orders x where p_kind = 'SO' and x.tenant_id = p_tenant and x.status = 'open' and x.approved_on is not null) o
$$;
create function ops.fn_shipment_needs_order(p_shipment uuid) returns void language plpgsql set search_path = '' as $$
declare v_kind text; v_tenant uuid;
begin
  select ops.fn_order_kind_of(m.code::text), s.tenant_id into v_kind, v_tenant from public.shipments s join public.modules m on m.id = s.module_id where s.id = p_shipment;
  if v_kind is null or exists (select 1 from ops.shipment_order k join ops.fn_orders_approved(v_kind, v_tenant) o on o.id = coalesce(k.po_id, k.so_id) where k.shipment_id = p_shipment) then return; end if;
  if v_kind = 'PO' then raise exception 'An inbound shipment starts from an approved purchase order. Choose the order first.' using errcode = 'BKORD'; end if;
  raise exception 'An outbound shipment starts from an approved sales order. Choose the order first.' using errcode = 'BKORD';
end $$;
revoke all on function ops.fn_order_kind_of(text), ops.fn_orders_approved(text, uuid), ops.fn_shipment_needs_order(uuid) from public, anon, authenticated;

create function public.fn_shipment_order_choices(p_module text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_t uuid := public.current_tenant_id(); v_kind text := ops.fn_order_kind_of(p_module);
begin
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not public.fn_has_work() then raise exception 'You have no department, function or step in this organization yet' using errcode = '42501'; end if;
  return jsonb_build_object('kind', v_kind, 'orders', coalesce((select jsonb_agg(to_jsonb(o) order by o.order_date desc, o.order_no) from (select * from ops.fn_orders_approved(v_kind, v_t) z order by z.order_date desc, z.order_no limit 1000) o), '[]'));
end $$;

create function public.fn_shipment_orders(p_shipment uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('kind', ops.fn_order_kind_of(m.code::text), 'orders', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'order_no', o.order_no, 'approved_on', o.approved_on, 'approved_by', o.approved_by, 'approval_ref', o.approval_ref, 'cancelled', o.status = 'cancelled') order by k.id)
      from ops.shipment_order k cross join lateral (select p.id, p.order_no, p.approved_on, p.approved_by, p.approval_ref, p.status::text from public.purchase_orders p where p.id = k.po_id
        union all select p.id, p.order_no, p.approved_on, p.approved_by, p.approval_ref, p.status::text from public.sales_orders p where p.id = k.so_id) o where k.shipment_id = s.id), '[]'))
  from public.shipments s join public.modules m on m.id = s.module_id where s.id = p_shipment and (public.is_platform_admin() or s.tenant_id = public.current_tenant_id() or s.tenant_id = any (coalesce(public.fn_director_companies(), '{}'::uuid[])))
$$;

-- the whole list each time; an order whose goods are on the shipment stays, and a shipment that runs keeps at least one
create function public.fn_shipment_orders_save(p_shipment uuid, p_orders uuid[]) returns void language plpgsql security definer set search_path = '' as $$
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
  if cardinality(v_orders) > 200 then raise exception 'Up to 200 orders on one shipment'; end if;
  if exists (select 1 from unnest(v_orders) x where not exists (select 1 from ops.shipment_order k where k.shipment_id = s.id and x in (k.po_id, k.so_id)) and not exists (select 1 from ops.fn_orders_approved(v_kind, s.tenant_id) o where o.id = x)) then
    raise exception 'Only open orders that were approved can be chosen'; end if;
  select o.order_no into v_no from ops.shipment_order k join public.purchase_orders o on o.id = k.po_id where k.shipment_id = s.id and not k.po_id = any (v_orders)
    and exists (select 1 from ops.shipment_line z join public.purchase_order_lines l on l.id = z.po_line_id where z.shipment_id = s.id and l.order_id = o.id) order by o.order_no limit 1;
  if v_no is not null then raise exception 'Goods of order % are on this shipment. Take them off first.', v_no; end if;
  if cardinality(v_orders) = 0 and exists (select 1 from public.shipment_steps x where x.shipment_id = s.id) and exists (select 1 from ops.shipment_order k where k.shipment_id = s.id) then raise exception 'A shipment keeps at least one order'; end if;
  delete from ops.shipment_order k where k.shipment_id = s.id and not coalesce(k.po_id, k.so_id) = any (v_orders);
  insert into ops.shipment_order (shipment_id, tenant_id, po_id, so_id) select s.id, s.tenant_id, case when v_kind = 'PO' then x end, case when v_kind = 'SO' then x end from unnest(v_orders) x on conflict do nothing;
end $$;
revoke all on function public.fn_shipment_order_choices(text), public.fn_shipment_orders(uuid), public.fn_shipment_orders_save(uuid, uuid[]) from public, anon;
grant execute on function public.fn_shipment_order_choices(text), public.fn_shipment_orders(uuid), public.fn_shipment_orders_save(uuid, uuid[]) to authenticated;

-- 3. Nothing starts without it -------------------------------------------------------------------------------------------------------------------------
-- a shipment that runs already is started again without a question, as before
select pg_temp.splice('public.fn_shipment_start(uuid)', $a$  update public.shipments set created_by = coalesce(created_by, auth.uid()) where id = p_shipment;$a$,
  $b$  if not exists (select 1 from public.shipment_steps x where x.shipment_id = p_shipment) then perform ops.fn_shipment_needs_order(p_shipment); end if;
  update public.shipments set created_by = coalesce(created_by, auth.uid()) where id = p_shipment;$b$);
-- a signal from another system names its order
select pg_temp.splice('public.fn_flow_trigger_once(uuid, text, text, jsonb)', $a$  if started then perform public.fn_shipment_run(shipment_id);$a$,
  $b$  if started then
    insert into ops.shipment_order (shipment_id, tenant_id, po_id, so_id) select shipment_id, t.tenant_id, case when k.kind = 'PO' then o.id end, case when k.kind = 'SO' then o.id end
      from (select ops.fn_order_kind_of(mcode) as kind) k cross join lateral ops.fn_orders_approved(k.kind, t.tenant_id) o where upper(trim(o.order_no)) = upper(trim(p_payload ->> 'order_no'));
    perform ops.fn_shipment_needs_order(shipment_id);
    perform public.fn_shipment_run(shipment_id);$b$);
-- and is told when the order is missing
select pg_temp.splice('public.fn_flow_webhook_start(text, text, jsonb)', $a$  select * into r from public.fn_flow_trigger_once(tid, 'WEBHOOK', coalesce(nullif(p_key,''), md5(p_payload::text)), p_payload);$a$,
  $b$  begin
    select * into r from public.fn_flow_trigger_once(tid, 'WEBHOOK', coalesce(nullif(p_key,''), md5(p_payload::text)), p_payload);
  exception when sqlstate 'BKORD' then return jsonb_build_object('ok', false, 'reason', 'ORDER', 'error', sqlerrm);
  end;$b$);
-- the button START A RUN asks for the number of the order
drop function public.fn_flow_start_manual(uuid, text);
create function public.fn_flow_start_manual(p_template uuid, p_reference text default null, p_order text default null) returns uuid language plpgsql security definer set search_path = '' as $$
declare t public.templates; v_id uuid;
begin
  select * into t from public.templates x where x.id = p_template;
  if t.id is null or not (public.is_platform_admin() or t.tenant_id = public.current_tenant_id()) then raise exception 'Not allowed'; end if;
  if not public.fn_has_work() then raise exception 'You have no department, function or step in this organization yet'; end if;
  v_id := public.fn_flow_trigger(p_template, 'MANUAL', null, jsonb_build_object('reference', p_reference, 'order_no', p_order));
  update public.shipments x set created_by = coalesce(x.created_by, auth.uid()) where x.id = v_id;
  return v_id;
end $$;
revoke all on function public.fn_flow_start_manual(uuid, text, text) from public, anon;
grant execute on function public.fn_flow_start_manual(uuid, text, text) to authenticated, service_role;
-- the clock knows no order: such a process of shipments is not published
select pg_temp.splice('public.fn_flow_validate(uuid)', $a$    if n.kind = 'START' and n.config->>'trigger' = 'SCHEDULE' and coalesce($a$,
  $b$    if n.kind = 'START' and n.config->>'trigger' = 'SCHEDULE' and exists (select 1 from public.templates z join public.modules m on m.id = z.module_id where z.id = p_template and ops.fn_order_kind_of(m.code::text) is not null) then
      return query select 'ERROR'::text, n.id, 'A shipment starts from an approved order, and a schedule has none. Choose another way to start.'::text; end if;
    if n.kind = 'START' and n.config->>'trigger' = 'SCHEDULE' and coalesce($b$);
-- goods of an order that was not approved go on no shipment; the order of the goods is an order of the shipment
select pg_temp.splice('public.fn_order_ship(uuid, uuid, numeric)', $a$  delete from ops.shipment_line x where x.po_line_id = l.id and x.shipment_id = s.id;$a$,
  $b$  if p_qty > 0 and not exists (select 1 from public.purchase_orders o where o.id = l.order_id and o.approved_on is not null) then raise exception 'This order has no approval yet. Enter who approved it first.'; end if;
  if p_qty > 0 then insert into ops.shipment_order (shipment_id, tenant_id, po_id) values (s.id, l.tenant_id, l.order_id) on conflict do nothing; end if;
  delete from ops.shipment_line x where x.po_line_id = l.id and x.shipment_id = s.id;$b$);

-- shipments that have goods of an order already show it
insert into ops.shipment_order (shipment_id, tenant_id, po_id, so_id, created_by)
  select distinct z.shipment_id, z.tenant_id, l.order_id, null::uuid, null::uuid from ops.shipment_line z join public.purchase_order_lines l on l.id = z.po_line_id
  union select distinct z.shipment_id, z.tenant_id, null::uuid, l.order_id, null::uuid from ops.shipment_line z join public.sales_order_lines l on l.id = z.so_line_id;

-- the demo organizations hold invented orders: they get an invented approval, or nobody could try a new shipment there
update public.purchase_orders o set approved_on = least(o.order_date + 1, current_date), approved_by = 'Purchasing Manager (demo)', approval_ref = 'DEMO-' || o.order_no
  where o.status <> 'cancelled' and o.tenant_id in (select d.organization_id from core.demo_account d);
update public.sales_orders o set approved_on = least(o.order_date + 1, current_date), approved_by = 'Sales Manager (demo)', approval_ref = 'DEMO-' || o.order_no
  where o.status <> 'cancelled' and o.tenant_id in (select d.organization_id from core.demo_account d);

select public.fn_app_change_note('Orders', 'An order keeps its approval from the ERP: the day, who approved it and the number. It is typed in the order, or read from the form and other files. Orders without it are marked, and their goods go on no shipment.');
select public.fn_app_change_note('Shipments', 'A new shipment starts from an approved order: a purchase order inbound, a sales order outbound. The order is chosen in the form of the new shipment and shown on the shipment. A signal from another system names it as order_no.');
