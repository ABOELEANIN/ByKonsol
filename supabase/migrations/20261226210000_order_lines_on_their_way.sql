-- Release 42 (programme V7.2, V72-07). One list of every order line on its way: the approved version it was taken under, its shipment line, its declaration lines, and what is held. The page asks for it with filters and page by page.

create function public.fn_lines_report(p jsonb default '{}') returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_t uuid := public.current_tenant_id(); q text := nullif(trim(p ->> 'q'), ''); v_kind text := nullif(p ->> 'kind', ''); v_held text := nullif(p ->> 'held', ''); v_decl text := nullif(p ->> 'declared', ''); v_version text := nullif(p ->> 'version', '');
  v_from date := nullif(p ->> 'from', '')::date; v_to date := nullif(p ->> 'to', '')::date; v_order uuid := nullif(p ->> 'order_id', '')::uuid; v_shipment text := nullif(trim(p ->> 'shipment'), ''); v_number text := nullif(trim(p ->> 'declaration'), '');
  v_size integer := least(greatest(coalesce((p ->> 'size')::integer, 100), 1), 5000); v_start integer := greatest(coalesce((p ->> 'start')::integer, 0), 0);
begin
  if v_t is null or not public.fn_has_work() then raise exception 'You have no department, function or step in this organization yet' using errcode = '42501'; end if;
  if v_kind not in ('PO', 'SO') or v_held not in ('HELD', 'FREE') or v_decl not in ('NONE', 'PART', 'FULL', 'MORE') or v_version not in ('CURRENT', 'OLDER') then raise exception 'This filter does not exist'; end if;
  return (with h as (select x.id, s.reference, s.status, s.created_at from ops.shipment_line x join public.shipments s on s.id = x.shipment_id
      left join public.purchase_order_lines pl on pl.id = x.po_line_id left join public.sales_order_lines sl on sl.id = x.so_line_id
      where x.tenant_id = v_t and not s.is_test and s.status <> 'CANCELLED' and (v_kind is null or (v_kind = 'PO') = (x.po_line_id is not null)) and (v_order is null or v_order in (pl.order_id, sl.order_id)) and (v_from is null or s.created_at >= v_from) and (v_to is null or s.created_at < v_to + 1)
        and (v_shipment is null or strpos(upper(s.reference), upper(v_shipment)) > 0)),
    f as materialized (select f.*, h.reference, h.status, h.created_at from ops.fn_lines_free((select array_agg(h.id) from h)) f join h on h.id = f.shipment_line_id
      where q is null or strpos(upper(concat_ws(' ', f.order_no, f.item_code, f.description)), upper(q)) > 0),
    -- the version of the order that counts now, and the one a declaration was filed under
    v as (select o.order_id, n.id, n.nr, n.revision, n.status, n.approved_on from (select distinct f.order_id from f) o cross join lateral (select r.id, r.revision, r.status, r.approved_on, count(*) over () as nr from ops.order_revision r where o.order_id in (r.po_id, r.so_id) order by r.id desc limit 1) n),
    d as (select s.shipment_line_id as id, sum(s.quantity) as declared, sum(s.filed) as filed, min(s.revision_id) as revision_id,
        jsonb_agg(jsonb_build_object('id', c.id, 'no', c.declaration_no, 'line', l.line_no, 'status', c.status, 'quantity', trim_scale(s.quantity), 'filed', trim_scale(s.filed), 'version', (select count(*) from ops.order_revision n join f y on y.shipment_line_id = s.shipment_line_id and y.order_id in (n.po_id, n.so_id) where n.id <= s.revision_id)) order by c.created_at, l.line_no) as lines,
        bool_or(v_number is null or strpos(upper(c.declaration_no), upper(v_number)) > 0) as named
      from cst.declaration_source s join cst.declaration_line l on l.id = s.declaration_line_id join cst.declaration c on c.id = l.declaration_id where s.shipment_line_id in (select f.shipment_line_id from f) and c.status <> 'CANCELLED' group by 1),
    r as (select f.*, v.nr, v.revision, v.status as version_status, v.approved_on, coalesce(d.declared, 0) as declared, coalesce(d.filed, 0) as filed, d.lines, case when f.why is null then 0 else greatest(0, case when f.why = 'TOO_MUCH' then least(f.more, f.quantity - f.gone) else f.quantity - f.gone end) end as held,
        d.revision_id is not null and d.revision_id < v.id as older, m.currency, m.unit_price
      from f left join v on v.order_id = f.order_id left join d on d.id = f.shipment_line_id
        left join lateral (select o.currency::text as currency, l.unit_price from public.purchase_order_lines l join public.purchase_orders o on o.id = l.order_id where f.kind = 'PO' and l.id = f.order_line_id union all select o.currency::text, l.unit_price from public.sales_order_lines l join public.sales_orders o on o.id = l.order_id where f.kind = 'SO' and l.id = f.order_line_id) m on true
      where (v_number is null or d.named) and (v_held is null or (v_held = 'HELD') = (f.why is not null)) and (v_version is null or (v_version = 'OLDER') = coalesce(d.revision_id < v.id, false))
        and (v_decl is null or v_decl = case when coalesce(d.declared, 0) = 0 then 'NONE' when d.declared < f.quantity then 'PART' when d.declared = f.quantity then 'FULL' else 'MORE' end))
    select jsonb_build_object('all', (select count(*) from r), 'held', (select count(*) from r where r.why is not null), 'not_declared', (select count(*) from r where r.declared = 0),
      -- what is held is added up only within one currency
      'held_worth', coalesce((select jsonb_agg(jsonb_build_object('currency', g.currency, 'amount', g.amount, 'kind', g.kind) order by g.kind, g.currency) from (select r.kind, r.currency, sum(round(r.held * r.unit_price, 2)) as amount from r where r.held > 0 and r.currency is not null and r.unit_price is not null group by 1, 2) g), '[]'),
      'rows', coalesce((select jsonb_agg(jsonb_build_object('id', x.shipment_line_id, 'kind', x.kind, 'order_id', x.order_id, 'order_no', x.order_no, 'line_no', x.line_no, 'item_code', x.item_code, 'description', x.description, 'uom', x.uom, 'ordered', trim_scale(x.ordered), 'approved', trim_scale(x.approved), 'allocated', trim_scale(x.allocated),
          'version', x.nr, 'revision', x.revision, 'version_status', x.version_status, 'approved_on', x.approved_on, 'older', x.older, 'shipment_id', x.shipment_id, 'shipment', x.reference, 'status', x.status, 'day', x.created_at::date, 'quantity', trim_scale(x.quantity), 'gone', trim_scale(x.gone), 'held', trim_scale(x.held), 'why', x.why,
          'declared', trim_scale(x.declared), 'filed', trim_scale(x.filed), 'declarations', coalesce(x.lines, '[]'), 'currency', x.currency, 'worth', round(x.quantity * x.unit_price, 2)) order by x.created_at desc, x.order_no, x.line_no, x.shipment_line_id)
        from (select * from r order by r.created_at desc, r.order_no, r.line_no, r.shipment_line_id offset v_start limit v_size) x), '[]')));
end $$;
revoke all on function public.fn_lines_report(jsonb) from public, anon;
grant execute on function public.fn_lines_report(jsonb) to authenticated;
select public.fn_app_change_note('Reports', 'The report ORDER LINES (/reports/lines) lists every order line that is on a shipment, with the approved version of its order, its declaration lines and the quantity that is held. It can be filtered by all of these and saved as a file.');
