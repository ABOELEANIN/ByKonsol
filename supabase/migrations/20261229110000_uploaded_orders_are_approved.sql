-- An order that is typed or uploaded here was approved in the ERP before (owner, 28 Dec 2026; docs/adr/0057): it counts at once, without a second person.
-- What stays: every version of the terms is kept, each line has its limits, and an order that an ERP sends is changed only there.
create or replace function pg_temp.splice(f regprocedure, was text, becomes text) returns void language plpgsql as $$
declare d text := replace(pg_get_functiondef(f), chr(13), '');
begin
  if (length(d) - length(replace(d, was, ''))) <> length(was) then raise exception '% is not as expected: %', f, was; end if;
  execute replace(d, was, becomes);
end $$;

-- 1. A recorded approval counts. One that was refused before today stays refused until the order is saved with its corrections
create or replace function ops.fn_order_trust(p_order uuid) returns text language sql stable set search_path = '' as $$
  select coalesce((select case when r.status <> 'APPROVED' then r.status when exists (select 1 from ops.order_check c where c.revision_id = r.id and c.result = 'REFUSED') then 'REFUSED' else 'TRUSTED' end
    from ops.fn_order_last(p_order) r where r.id is not null), 'NONE') $$;

-- 2. Where nobody typed who approved the order and when, it is the person who entered it, today
create function ops.fn_order_entered_by() returns text language sql stable set search_path = '' as $$
  select coalesce((select left(nullif(trim(u.full_name), ''), 200) from public.users u where u.id = auth.uid()), 'MyLogistics') $$;
create function ops.fn_order_approve(p_kind text, p_order uuid) returns void language plpgsql set search_path = '' as $$
begin
  execute format('update public.%I set approved_on = current_date, approved_by = $2, approval_ref = null where id = $1', case p_kind when 'PO' then 'purchase_orders' else 'sales_orders' end) using p_order, ops.fn_order_entered_by();
end $$;
revoke all on function ops.fn_order_entered_by(), ops.fn_order_approve(text, uuid) from public, anon, authenticated;

create or replace function ops.fn_order_approval_keep(p_kind text, p_id uuid, o jsonb) returns void language plpgsql set search_path = '' as $$
declare v_on date; v_by text := nullif(trim(o ->> 'approved_by'), ''); v_ref text := nullif(trim(o ->> 'approval_ref'), '');
begin
  begin v_on := nullif(trim(o ->> 'approved_on'), '')::date;
  exception when others then raise exception 'Order %: the day of the approval is not a date', o ->> 'order_no'; end;
  if coalesce(v_on::text, v_by, v_ref) is null then return; end if;
  if v_on > current_date then raise exception 'Order %: the approval lies in the future', o ->> 'order_no'; end if;
  if greatest(length(v_by), length(v_ref)) > 200 then raise exception 'Order %: up to 200 characters for the approval', o ->> 'order_no'; end if;
  v_on := coalesce(v_on, current_date);
  if coalesce(v_by, v_ref) is null then v_by := ops.fn_order_entered_by(); end if;
  execute format('update public.%I set approved_on = $2, approved_by = $3, approval_ref = $4 where id = $1 and (approved_on, approved_by, approval_ref) is distinct from ($2, $3, $4)', case p_kind when 'PO' then 'purchase_orders' else 'sales_orders' end) using p_id, v_on, v_by, v_ref;
end $$;

-- 3. Every save that changes the terms or the approval makes the next approved version
create or replace function ops.fn_order_saved(p_kind text, p_order uuid, p_was jsonb) returns void language plpgsql set search_path = '' as $$
declare r ops.order_revision := ops.fn_order_last(p_order); v_now jsonb := ops.fn_order_state(p_kind, p_order); v_terms boolean := v_now -> 'terms' is distinct from p_was -> 'terms'; v_approval boolean := v_now -> 'approval' is distinct from p_was -> 'approval';
begin
  if not v_terms and not v_approval and (r.status = 'APPROVED' or r.origin = 'ERP') then return; end if;
  if r.origin = 'ERP' then raise exception 'Order % comes from %. Its terms and its approval change there.', v_now ->> 'order_no', r.source_name; end if;
  if v_now ->> 'approved_on' is null or v_terms and not v_approval then perform ops.fn_order_approve(p_kind, p_order); end if;
  perform ops.fn_order_revise(p_kind, p_order, 'RECORDED', 'APPROVED');
end $$;

-- 4. An order that is opened again counts again
select pg_temp.splice('public.fn_set_order_cancelled(text, uuid, boolean)', $a$  -- opened again, its approval has to be looked at again
  if r.id is not null and p_cancel <> (r.status = 'CANCELLED') then perform ops.fn_order_revise(p_kind, p_id, 'RECORDED', case when p_cancel then 'CANCELLED' when (ops.fn_order_state(p_kind, p_id) ->> 'approved_on') is null then 'WITHDRAWN' else 'APPROVED' end); end if;$a$,
  $b$  if p_cancel then
    if r.status <> 'CANCELLED' then perform ops.fn_order_revise(p_kind, p_id, 'RECORDED', 'CANCELLED'); end if;
  elsif r.status is distinct from 'APPROVED' then
    if (ops.fn_order_state(p_kind, p_id) ->> 'approved_on') is null then perform ops.fn_order_approve(p_kind, p_id); end if;
    perform ops.fn_order_revise(p_kind, p_id, 'RECORDED', 'APPROVED');
  end if;$b$);

-- 5. No order waits on the page APPROVALS any more
select pg_temp.splice('ops.fn_waiting(uuid)', $a$    union all select 'ORDERS', 'ORDER', r.id::text, concat_ws(' · ', coalesce(p.order_no, s.order_no), g.legal_name_en, r.approved_on, r.approved_by, r.approval_ref), (select sum((l ->> 'qty')::numeric * (l ->> 'unit_price')::numeric) from jsonb_array_elements(r.terms -> 'lines') l), r.terms ->> 'currency', r.created_by, r.created_at, '/orders/approved', 'CONFIRM', 'REFUSE'
      from ops.order_revision r left join public.purchase_orders p on p.id = r.po_id left join public.sales_orders s on s.id = r.so_id left join core.organizations g on g.organization_id = coalesce(p.stakeholder_id, s.stakeholder_id)
      where r.tenant_id = p_tenant and r.status = 'APPROVED' and r.origin = 'RECORDED' and coalesce(p.status, s.status) <> 'cancelled' and not exists (select 1 from ops.order_check c where c.revision_id = r.id) and not exists (select 1 from ops.order_revision n where n.id > r.id and (n.po_id = r.po_id or n.so_id = r.so_id))
$a$, '');
select pg_temp.splice('public.fn_approval_decide(jsonb)', $a$    when 'ORDER' then perform public.fn_order_check(w.item::bigint, v_yes, v_note);
$a$, '');
drop function public.fn_order_check(bigint, boolean, text);

select public.fn_app_change_note('Orders', 'Every purchase or sales order that is typed or uploaded counts as approved at once: its goods can go on a shipping request without a second person. The day and the name of the approval may stay empty; then the person who entered the order and the day are kept. A change of the order makes the next version.');
select public.fn_app_change_note('Orders', 'The page APPROVED ORDERS is gone. Its lists are tabs of PURCHASE ORDERS (/orders/purchase) and SALES ORDERS (/orders/sales): the goods that may go on a shipment, the differences, machinery, tools and samples, and the connected systems.');
