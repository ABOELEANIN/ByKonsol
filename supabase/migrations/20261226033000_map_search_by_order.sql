-- The search of My MAP also finds a shipment by its purchase and sales orders and by their lines (owner, 25 Dec 2026):
-- order number, code, name in every language, HS code, bar code and part number of the Goods & Services.
-- One row for each shipment: which of the words it has (w, counted from 1) and up to three orders or lines that have them.

create or replace function public.fn_map_order_search(p_words text[], p_company uuid default null, p_lang text default 'en') returns jsonb
language plpgsql stable security definer set search_path to ''
as $function$
declare v_admin boolean := public.is_platform_admin(); v_dir uuid[] := public.fn_director_companies(); v_scope uuid[]; v_words text[]; v_off uuid[]; r jsonb;
begin
  perform public.fn_need_my_map();
  -- the same organizations as public.fn_my_map
  v_scope := case when v_admin then case when p_company is not null then array[p_company] end
    when cardinality(v_dir) > 0 then case when p_company is null then v_dir else array(select unnest(v_dir) intersect select p_company) end
    else array[public.current_tenant_id()] end;
  v_words := array(select lower(left(w, 80)) from unnest(p_words[1:8]) with ordinality x(w, n) order by n);
  v_off := array(select unnest(public.fn_my_modules_off()));
  if not exists (select 1 from unnest(v_words) w where length(w) >= 2) then return '[]'::jsonb; end if;

  with ship as materialized (
    select s.id from public.shipments s
    where not s.is_test and s.parent_ship is null and s.status <> 'CANCELLED' and s.module_id <> all(v_off)
      and (v_scope is null or s.tenant_id = any(v_scope))
      and (s.status <> 'COMPLETED' or coalesce(s.completed_at, s.updated_at) > now() - interval '30 days')
    order by s.created_at desc limit 2000
  ), link as (
    select l.shipment_id, l.po_line_id, l.so_line_id from ops.shipment_line l join ship on ship.id = l.shipment_id
    union
    select i.shipment_id, l.purchase_order_line_id, l.sales_order_line_id
    from ops.commercial_invoice i join ship on ship.id = i.shipment_id join ops.commercial_invoice_line l on l.invoice_id = i.id
  ), named as (
    -- orders a shipment starts from, or its invoice names: with all their lines until the shipment has lines of the order
    select x.shipment_id, x.po_id, x.so_id from ops.shipment_order x join ship on ship.id = x.shipment_id
    union
    select i.shipment_id, i.purchase_order_id, i.sales_order_id from ops.commercial_invoice i join ship on ship.id = i.shipment_id
  ), line as materialized (
    select link.shipment_id, 'PO' as kind, o.order_no, l.line_no, l.item_code, l.description_en, l.description_ar, l.hs_code, l.item_organization_uid, l.item_ref
    from link join public.purchase_order_lines l on l.id = link.po_line_id join public.purchase_orders o on o.id = l.order_id
    union all
    select link.shipment_id, 'SO', o.order_no, l.line_no, l.item_code, l.description_en, l.description_ar, l.hs_code, l.item_organization_uid, l.item_ref
    from link join public.sales_order_lines l on l.id = link.so_line_id join public.sales_orders o on o.id = l.order_id
    union all
    select n.shipment_id, 'PO', o.order_no, l.line_no, l.item_code, l.description_en, l.description_ar, l.hs_code, l.item_organization_uid, l.item_ref
    from named n join public.purchase_orders o on o.id = n.po_id left join public.purchase_order_lines l on l.order_id = o.id
    where not exists (select 1 from link k join public.purchase_order_lines kl on kl.id = k.po_line_id where k.shipment_id = n.shipment_id and kl.order_id = o.id)
    union all
    select n.shipment_id, 'SO', o.order_no, l.line_no, l.item_code, l.description_en, l.description_ar, l.hs_code, l.item_organization_uid, l.item_ref
    from named n join public.sales_orders o on o.id = n.so_id left join public.sales_order_lines l on l.order_id = o.id
    where not exists (select 1 from link k join public.sales_order_lines kl on kl.id = k.so_line_id where k.shipment_id = n.shipment_id and kl.order_id = o.id)
  ), goods as materialized (
    select g.organization_uid, g.item_code, goods_services.names(g.organization_uid, g.item_code, g.name_i18n) as names, concat_ws(' ', g.barcode, g.manufacturer_part_no) as codes
    from goods_services.goods_services g
    where (g.organization_uid, g.item_code) in (select line.item_organization_uid, line.item_ref from line)
  ), hit as (
    select line.shipment_id, line.kind, line.order_no, line.line_no, line.item_code,
      coalesce(goods.names ->> p_lang, case when p_lang = 'ar' then nullif(line.description_ar, '') end, nullif(line.description_en, ''), goods.names ->> 'en', line.description_ar) as name,
      array(select n::int from unnest(v_words) with ordinality x(w, n) where length(w) >= 2 and position(w in lower(line.order_no)) > 0) as in_order,
      array(select n::int from unnest(v_words) with ordinality x(w, n) where length(w) >= 2 and position(w in lower(concat_ws(' ', line.item_code, line.item_ref,
        line.description_en, line.description_ar, line.hs_code, goods.codes, (select string_agg(e.value, ' ') from jsonb_each_text(goods.names) e)))) > 0) as in_line
    from line left join goods on goods.organization_uid = line.item_organization_uid and goods.item_code = line.item_ref
  ), found as (
    -- a line is told only when a word is in the line itself; otherwise its order is enough
    select shipment_id, kind, order_no, case when cardinality(in_line) > 0 then line_no end as line_no,
      case when cardinality(in_line) > 0 then min(item_code) end as code, case when cardinality(in_line) > 0 then min(name) end as name,
      max(cardinality(in_order || in_line)) as score
    from hit where cardinality(in_order || in_line) > 0
    group by shipment_id, kind, order_no, case when cardinality(in_line) > 0 then line_no end, cardinality(in_line) > 0
  ), best as (
    select found.*, row_number() over (partition by shipment_id order by score desc, line_no is null, kind, order_no, line_no) as rank from found
  )
  select jsonb_agg(jsonb_build_object('id', x.shipment_id, 'w', x.w, 'found', x.found)) into r
  from (
    select best.shipment_id,
      (select jsonb_agg(distinct n order by n) from hit, unnest(hit.in_order || hit.in_line) n where hit.shipment_id = best.shipment_id) as w,
      jsonb_agg(jsonb_strip_nulls(jsonb_build_object('kind', best.kind, 'no', best.order_no, 'line', best.line_no, 'code', best.code, 'name', best.name)) order by best.rank) filter (where best.rank <= 3) as found
    from best group by best.shipment_id
  ) x;
  return coalesce(r, '[]'::jsonb);
end $function$;

revoke all on function public.fn_map_order_search(text[], uuid, text) from public, anon, authenticated;
grant execute on function public.fn_map_order_search(text[], uuid, text) to authenticated, service_role;

comment on function public.fn_map_order_search(text[], uuid, text) is 'My MAP: the shipments whose purchase or sales orders, or their lines, have one of the words searched for.';
