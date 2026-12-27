-- Material bought to order and material bought to stock (rule of the owner of 27 December 2026). A quantity of a purchase order line can be made for lines
-- of sales orders; what is not made for one is stock. The import declarations (ICD) that bring the purchase order line in serve the export declarations
-- (ECD) of those sales orders first, and nobody else may use what is still kept for them.
-- 1. ops.made_for: how much of a purchase order line is bought for a line of a sales order.
-- 2. cst.fn_made_for: what is kept now, less what exports of the sales order used already.
-- 3. goods_services.take_lots: the lots an export uses. Without a row in ops.made_for the choice is the one of before: picked by hand, then the nearest deadline.
-- 4. The page of the quantities of an order and the lists of customs custody show it.
-- Undo: run the earlier versions of the four changed functions again and drop ops.made_for with its functions.
set local lock_timeout = '3s';

create table ops.made_for (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  po_line_id uuid not null references public.purchase_order_lines (id) on delete cascade,
  so_line_id uuid not null references public.sales_order_lines (id) on delete cascade,
  qty numeric(18,4) not null check (qty > 0),
  factor numeric(28,10) not null check (factor > 0),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (po_line_id, so_line_id)
);
comment on table ops.made_for is '[Material bought to order|Orders|id|qty] How much of a purchase order line is bought for a line of a sales order (make to order). The rest of the line is stock (make to stock). factor turns the unit of the order into the unit of the goods.';
create index ix_made_for_sales_line on ops.made_for (so_line_id);
create index ix_made_for_tenant on ops.made_for (tenant_id);
alter table ops.made_for enable row level security;
revoke all on ops.made_for from public, anon, authenticated;
grant select on ops.made_for to authenticated;
create policy tenant_read on ops.made_for for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), '{}'::uuid[])));
create policy "managers: read" on ops.made_for as restrictive for select to authenticated using ((select public.fn_is_manager()));
select audit.fn_attach('ops.made_for'::regclass, '{}');

-- one row per purchase order line and sales order line: what was bought for it, what its exports used of the imports of that purchase order line, and what is
-- still kept, all in the unit of the goods. A sales order that was cancelled keeps nothing.
create function cst.fn_made_for(p_tenant uuid)
returns table(po_line_id uuid, so_line_id uuid, item_code text, bought numeric, used numeric, kept numeric)
language sql stable set search_path to '' as $$
  with co as materialized (select core.tenant_org(p_tenant) as uid),
  mine as materialized (select m.po_line_id, m.so_line_id, l.item_code, m.qty * m.factor as bought, o.status::text = 'cancelled' as gone from ops.made_for m join public.purchase_order_lines l on l.id = m.po_line_id
    join public.sales_order_lines s on s.id = m.so_line_id join public.sales_orders o on o.id = s.order_id where m.tenant_id = p_tenant),
  -- the part of each import line that a purchase order line brought in, and the part of each export line that a sales order line sent out
  came as materialized (select c.declaration_line_id, l.po_line_id, sum(c.quantity) / nullif(sum(sum(c.quantity)) over (partition by c.declaration_line_id), 0) as part
    from cst.declaration_source c left join ops.shipment_line l on l.id = c.shipment_line_id where c.tenant_id = p_tenant and c.declaration_line_id in (
      select x.declaration_line_id from cst.declaration_source x join ops.shipment_line y on y.id = x.shipment_line_id where x.tenant_id = p_tenant and y.po_line_id in (select n.po_line_id from mine n)) group by 1, 2),
  went as materialized (select c.declaration_line_id, l.so_line_id, sum(c.quantity) / nullif(sum(sum(c.quantity)) over (partition by c.declaration_line_id), 0) as part
    from cst.declaration_source c left join ops.shipment_line l on l.id = c.shipment_line_id where c.tenant_id = p_tenant and c.declaration_line_id in (
      select x.declaration_line_id from cst.declaration_source x join ops.shipment_line y on y.id = x.shipment_line_id where x.tenant_id = p_tenant and y.so_line_id in (select n.so_line_id from mine n)) group by 1, 2),
  took as (select i.po_line_id, w.so_line_id, sum(a.qty * i.part * w.part) as qty
    from came i join goods_services.lot z on z.organization_uid = (select uid from co) and z.declaration_line_id = i.declaration_line_id
      join goods_services.export_consumption_alloc a on a.organization_uid = z.organization_uid and a.input_item = z.item_code and a.input_lot = z.lot_no
      join goods_services.export_consumption c on c.organization_uid = a.organization_uid and c.consumption_id = a.consumption_id and c.kind = 'BUILD'
        and not exists (select 1 from goods_services.export_consumption r where r.organization_uid = c.organization_uid and r.reverses_id = c.consumption_id)
      join went w on w.declaration_line_id = c.declaration_line_id
    where i.po_line_id is not null and w.so_line_id is not null group by 1, 2)
  select m.po_line_id, m.so_line_id, m.item_code, m.bought, coalesce(t.qty, 0), case when m.gone then 0 else greatest(0, m.bought - coalesce(t.qty, 0)) end
  from mine m left join took t on t.po_line_id = m.po_line_id and t.so_line_id = m.so_line_id
$$;

-- the lots that an export takes of one material. First what was bought for its own sales order; then stock, but never what is kept for other orders.
-- When material was bought for the order and is not enough, the rest is missing until somebody says that stock may be used (item.from_stock).
-- The last row, without a lot, is what is missing; for_order then says that stock was not touched.
create function goods_services.take_lots(p_company text, p_item text, p_qty numeric, p_as_of date, p_ecd_line uuid, p_taken jsonb)
returns table(lot_no text, qty numeric, customs_regime text, origin_country text, deadline date, for_order boolean)
language plpgsql stable set search_path to '' as $$
declare v_t uuid := (select o.organization_id from core.organizations o where o.org_uid = p_company); v_left numeric := p_qty; v_take numeric; v_can numeric; v_part numeric; v_own numeric := 0; k text; z record;
  v_mine jsonb := '{}'; v_free jsonb := '{}'; v_left_in jsonb := '{}'; v_first jsonb := coalesce(nullif(current_setting('item.lot_first', true), '')::jsonb -> p_item, '[]'); v_ordered boolean := false; v_way integer; r record;
begin
  if exists (select 1 from ops.made_for m where m.tenant_id = v_t) then
    -- per purchase order line: what is here of it, what of that is for this export, and what is free for anybody
    for r in
      with own as (select distinct l.so_line_id from cst.declaration_source c join ops.shipment_line l on l.id = c.shipment_line_id where c.declaration_line_id = p_ecd_line and l.so_line_id is not null),
      m as (select f.po_line_id, coalesce(sum(f.kept) filter (where f.so_line_id in (select o.so_line_id from own o)), 0) as mine, coalesce(sum(f.kept) filter (where f.so_line_id not in (select o.so_line_id from own o)), 0) as others,
          coalesce(bool_or(f.so_line_id in (select o.so_line_id from own o)), false) as ordered from cst.fn_made_for(v_t) f
        where f.item_code = p_item or f.po_line_id in (select l.po_line_id from goods_services.lot q join cst.declaration_source c on c.declaration_line_id = q.declaration_line_id join ops.shipment_line l on l.id = c.shipment_line_id where q.organization_uid = p_company and q.item_code = p_item) group by 1),
      here as (select l.po_line_id, sum(greatest(0, b.balance_qty) * c.quantity / nullif(w.whole, 0)) as qty, sum(coalesce((p_taken ->> (b.item_code || '|' || b.lot_no))::numeric, 0) * c.quantity / nullif(w.whole, 0)) as taken from goods_services.custody_balance b join cst.declaration_source c on c.declaration_line_id = b.declaration_line_id
          join ops.shipment_line l on l.id = c.shipment_line_id cross join lateral (select sum(x.quantity) as whole from cst.declaration_source x where x.declaration_line_id = b.declaration_line_id) w
        where b.organization_uid = p_company and b.item_code = p_item and l.po_line_id in (select m.po_line_id from m) group by 1)
      select m.*, coalesce(h.qty, 0) as here, coalesce(h.taken, 0) as taken from m left join here h on h.po_line_id = m.po_line_id
    loop
      v_ordered := v_ordered or r.ordered; v_can := least(r.mine, r.here);
      v_free := v_free || jsonb_build_object(r.po_line_id, greatest(0, r.here - r.mine - r.others - greatest(0, r.taken - v_can)));
      v_mine := v_mine || jsonb_build_object(r.po_line_id, greatest(0, v_can - r.taken));
    end loop;
  end if;
  for v_way in 1 .. 2 loop
    exit when v_left <= 0 or v_way = 2 and v_ordered and coalesce(current_setting('item.from_stock', true), '') <> 'on';
    continue when v_way = 1 and v_mine = '{}';
    for z in
      select b.lot_no as lot, b.balance_qty - coalesce((p_taken ->> (b.item_code || '|' || b.lot_no))::numeric, 0) - coalesce((v_left_in ->> b.lot_no)::numeric, 0) as avail, b.customs_regime as regime, b.origin_country as origin, b.deadline as last,
        (select array_agg(distinct l.po_line_id::text) from cst.declaration_source c join ops.shipment_line l on l.id = c.shipment_line_id where c.declaration_line_id = b.declaration_line_id and v_free ? l.po_line_id::text) as orders
      from goods_services.custody_balance b join goods_services.lot q on q.organization_uid = b.organization_uid and q.item_code = b.item_code and q.lot_no = b.lot_no
      where b.organization_uid = p_company and b.item_code = p_item and coalesce(b.customs_release_date, q.received_on) <= p_as_of
      order by case when v_first ? b.lot_no then 0 else 1 end, b.deadline nulls last, coalesce(b.customs_release_date, q.received_on), b.lot_no
    loop
      exit when v_left <= 0;
      continue when z.avail <= 0 or v_way = 1 and z.orders is null;
      v_take := least(z.avail, v_left);
      if z.orders is not null then
        v_can := 0;
        foreach k in array z.orders loop
          v_part := least(v_take - v_can, (case v_way when 1 then v_mine else v_free end ->> k)::numeric);
          continue when v_part <= 0;
          if v_way = 1 then v_mine := v_mine || jsonb_build_object(k, (v_mine ->> k)::numeric - v_part); else v_free := v_free || jsonb_build_object(k, (v_free ->> k)::numeric - v_part); end if;
          v_can := v_can + v_part;
        end loop;
        v_take := v_can;
      end if;
      continue when v_take <= 0;
      v_left_in := v_left_in || jsonb_build_object(z.lot, coalesce((v_left_in ->> z.lot)::numeric, 0) + v_take);
      v_left := v_left - v_take;
      lot_no := z.lot; qty := v_take; customs_regime := z.regime; origin_country := z.origin; deadline := z.last; for_order := v_way = 1;
      return next;
    end loop;
  end loop;
  if v_left > 0 then
    lot_no := null; qty := v_left; customs_regime := null; origin_country := null; deadline := null; for_order := v_ordered and coalesce(current_setting('item.from_stock', true), '') <> 'on';
    return next;
  end if;
end $$;

CREATE OR REPLACE FUNCTION goods_services.export_consumption_build(p_company text, p_item text, p_qty numeric, p_choices jsonb DEFAULT '{}'::jsonb, p_as_of date DEFAULT CURRENT_DATE, p_schemes text[] DEFAULT '{}'::text[], p_batch_qty numeric DEFAULT NULL::numeric, p_declaration_line_id uuid DEFAULT NULL::uuid, p_output_lot text DEFAULT NULL::text, p_commit boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'goods_services', 'core', 'extensions', 'pg_temp'
AS $function$
declare
  v_root   record;
  v_out    goods_services.goods_services;
  v_rows   jsonb := '[]';
  v_alloc  jsonb := '[]';
  v_short  jsonb := '[]';
  v_taken  jsonb := '{}';
  v_cid    bigint;
  v_line   int := 0;
  v_scheme text := (p_schemes)[1];
  x        record;
  lot      record;
  v_kg     numeric;
  v_tr     jsonb;
  v_sum    jsonb := '{}';
  k        text;
  q        numeric;
  e        jsonb;
begin
  if p_qty is null or p_qty <= 0 then raise exception 'export qty must be above zero' using errcode = '22023'; end if;
  select * into v_out from goods_services.goods_services where organization_uid = p_company and item_code = upper(p_item);
  if not found then raise exception 'goods/service % not found', p_item using errcode = 'P0002'; end if;
  if p_schemes is not null and exists (select 1 from unnest(p_schemes) s where not goods_services.scheme_exists(s)) then
    raise exception 'unknown scheme in %', p_schemes using errcode = '23503';
  end if;
  select * into v_root from goods_services.norm_pick(p_company, v_out.item_code, p_as_of, p_schemes);
  if v_root.recipe_id is null then
    raise exception 'goods/service %: no approved bill of material or customs norm in force on %', v_out.item_code, p_as_of using errcode = 'P0002';
  end if;

  if p_commit then
    insert into goods_services.export_consumption (organization_uid, output_item, output_lot, qty, uom, declaration_line_id, recipe_id,
                                         recipe_version, approval_id, choices, as_of, scheme_codes)
    select p_company, v_out.item_code, p_output_lot, p_qty, v_out.base_uom, p_declaration_line_id, v_root.recipe_id,
           r.version, v_root.approval_id, coalesce(p_choices, '{}'), p_as_of, coalesce(p_schemes, '{}')
      from goods_services.recipe r where r.organization_uid = p_company and r.recipe_id = v_root.recipe_id
    returning consumption_id into v_cid;
  end if;

  for x in
    with recursive t as (
      select 0 as depth, null::text as parent, v_out.item_code as code, p_qty as qty, array[v_out.item_code] as path,
             v_root.recipe_id as rid, 'INPUT'::text as role, null::int as rline, null::numeric as net, null::jsonb as losses,
             null::text as uom, null::text as source, null::jsonb as rules, null::numeric as share, '0'::text as sort,
             null::bigint as from_rid
      union all
      select t.depth + 1, t.code, c.component_code, c.gross_qty, t.path || c.component_code,
             case when c.line_role = 'INPUT' then (goods_services.norm_pick(p_company, c.component_code, p_as_of, p_schemes)).recipe_id end,
             c.line_role, c.line_no, c.net_qty, c.losses, c.uom, c.source, c.rules, c.output_share_pct,
             t.sort || '.' || lpad(c.line_no::text, 5, '0'), t.rid
        from t
        cross join lateral goods_services.compliance_components(p_company, t.rid, t.qty, p_as_of,
                     coalesce(p_choices, '{}') || coalesce((select nullif(vi.variant_values, '{}'::jsonb) from goods_services.goods_services vi
                                                             where vi.organization_uid = p_company and vi.item_code = t.code), '{}'),
                     p_batch_qty) c
       where t.rid is not null and t.role = 'INPUT' and t.depth < 25 and not c.component_code = any (t.path)
    )
    select * from t where depth > 0 order by sort
  loop
    v_line := v_line + 1;
    v_kg := null;
    begin
      v_kg := goods_services.convert_qty(p_company, x.code, x.qty, x.uom, 'KGM');
    exception when others then v_kg := null;
    end;

    v_tr := '{}';
    if x.role = 'INPUT' then
      v_tr := jsonb_build_object('CONSUMED', x.net);
      for e in select value from jsonb_array_elements(coalesce(x.losses, '[]')) loop
        k := coalesce((select s.treatment from goods_services.scheme_loss_treatment s
                        where s.organization_uid = p_company and s.scheme_code = v_scheme and s.subject = e->>'loss_class'
                          and s.effective_from <= p_as_of and (s.effective_to is null or s.effective_to >= p_as_of)), 'UNSET');
        v_tr := v_tr || jsonb_build_object(k, coalesce((v_tr->>k)::numeric, 0) + (e->>'qty')::numeric);
      end loop;
    else
      k := coalesce((select s.treatment from goods_services.scheme_loss_treatment s
                      where s.organization_uid = p_company and s.scheme_code = v_scheme and s.subject = x.role
                        and s.effective_from <= p_as_of and (s.effective_to is null or s.effective_to >= p_as_of)), 'UNSET');
      v_tr := jsonb_build_object(k, x.qty);
    end if;
    -- totals per item and unit (bought inputs and outputs only; intermediate levels are not counted twice)
    if (x.rid is null and x.role = 'INPUT') or x.role <> 'INPUT' then
      for k, q in select key, value::numeric from jsonb_each_text(v_tr) loop
        v_sum := jsonb_set(v_sum, array[x.code], coalesce(v_sum -> x.code, jsonb_build_object('uom', x.uom))
                   || jsonb_build_object(k, round(coalesce((v_sum -> x.code ->> k)::numeric, 0) + q, 6)));
      end loop;
    end if;

    v_rows := v_rows || jsonb_build_object(
      'line_no', v_line, 'depth', x.depth, 'path', x.path, 'parent', x.parent, 'item_code', x.code,
      'line_role', x.role, 'net_qty', round(x.net, 6), 'gross_qty', round(x.qty, 6), 'uom', x.uom,
      'qty_kg', round(v_kg, 6), 'losses', coalesce(x.losses, '[]'), 'treatment', v_tr, 'source', x.source,
      'rules', coalesce(x.rules, '[]'), 'leaf', x.rid is null, 'recipe_id', x.from_rid, 'recipe_line_no', x.rline,
      'output_share_pct', x.share);

    if p_commit then
      insert into goods_services.export_consumption_line (organization_uid, consumption_id, line_no, depth, path, parent_item, input_item,
                                                line_role, net_qty, losses, gross_qty, uom, qty_kg, recipe_id, recipe_line_no)
      values (p_company, v_cid, v_line, x.depth, x.path, x.parent, x.code, x.role, x.net, coalesce(x.losses, '[]'),
              greatest(x.qty, x.net), x.uom, v_kg, x.from_rid, x.rline);
    end if;

    if x.role = 'INPUT' and x.rid is null then
      -- a material can stand on several lines of the recipe. What was saved a line before is out of the balance already; what was only shown is not.
      for lot in select t.lot_no, sum(t.qty) as qty, t.customs_regime, t.origin_country, t.deadline, bool_or(t.for_order) as for_order
          from goods_services.take_lots(p_company, x.code, x.qty, p_as_of, p_declaration_line_id, case when p_commit then '{}' else v_taken end) with ordinality t (lot_no, qty, customs_regime, origin_country, deadline, for_order, nr)
          group by t.lot_no, t.customs_regime, t.origin_country, t.deadline order by t.lot_no is null, min(t.nr) loop
        if lot.lot_no is null then
          if p_commit and lot.for_order then raise exception 'The material bought for this sales order is not enough: % % of % are missing. Tick TAKE THE REST FROM STOCK, or keep more for the order on its purchase order.', trim_scale(round(lot.qty, 6)), x.uom, x.code; end if;
          v_short := v_short || jsonb_build_object('line_no', v_line, 'item_code', x.code, 'qty_not_in_custody', round(lot.qty, 6), 'for_order', lot.for_order);
          continue;
        end if;
        v_taken := v_taken || jsonb_build_object(x.code || '|' || lot.lot_no, coalesce((v_taken ->> (x.code || '|' || lot.lot_no))::numeric, 0) + lot.qty);
        v_alloc := v_alloc || jsonb_build_object('line_no', v_line, 'item_code', x.code, 'lot_no', lot.lot_no, 'qty', round(lot.qty, 6),
                     'customs_regime', lot.customs_regime, 'origin_country', lot.origin_country, 'deadline', lot.deadline, 'for_order', lot.for_order);
        if p_commit then
          insert into goods_services.export_consumption_alloc (organization_uid, consumption_id, line_no, input_item, input_lot, qty)
          values (p_company, v_cid, v_line, x.code, lot.lot_no, lot.qty);
        end if;
      end loop;
    end if;
  end loop;

  return jsonb_build_object(
    'consumption_id', v_cid, 'committed', p_commit, 'item_code', v_out.item_code, 'qty', p_qty, 'uom', v_out.base_uom,
    'recipe_id', v_root.recipe_id, 'recipe_version', (select version from goods_services.recipe where organization_uid = p_company and recipe_id = v_root.recipe_id),
    'approval_id', v_root.approval_id, 'schemes', coalesce(p_schemes, '{}'), 'as_of', p_as_of, 'choices', coalesce(p_choices, '{}'),
    'lines', v_rows, 'allocations', v_alloc, 'not_in_custody', v_short, 'totals_by_item', v_sum);
end $function$;

-- one more parameter: stock may be used where the material of the order is not enough
drop function public.fn_export_consumption_build(uuid,text,numeric,jsonb,date,text[],numeric,uuid,text,boolean,jsonb);
create function public.fn_export_consumption_build(p_tenant uuid, p_item text, p_qty numeric, p_choices jsonb DEFAULT '{}'::jsonb, p_as_of date DEFAULT CURRENT_DATE, p_schemes text[] DEFAULT '{}'::text[], p_batch_qty numeric DEFAULT NULL::numeric, p_declaration_line_id uuid DEFAULT NULL::uuid, p_output_lot text DEFAULT NULL::text, p_commit boolean DEFAULT false, p_lot_first jsonb DEFAULT NULL::jsonb, p_from_stock boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'goods_services', 'core', 'public', 'pg_temp'
AS $function$
declare v_co text := goods_services.x_co(p_tenant, false); v jsonb;
begin
  perform public.fn_need_module('CST');
  perform ops.fn_need_work('DUTY', 'PREPARE');
  if p_commit then perform pg_advisory_xact_lock(hashtextextended('cst.claims ' || (select o.organization_id from core.organizations o where o.org_uid = v_co), 0)); end if; -- two exports at once never take what is kept for one order
  perform set_config('item.lot_first', coalesce(p_lot_first, '{}')::text, true);
  perform set_config('item.from_stock', case when p_from_stock then 'on' else '' end, true);
  begin
    v := goods_services.export_consumption_build(v_co, p_item, p_qty, p_choices, coalesce(p_as_of, current_date), p_schemes,
                                       p_batch_qty, p_declaration_line_id, p_output_lot, coalesce(p_commit, false));
  exception when others then
    perform set_config('item.lot_first', '', true); perform set_config('item.from_stock', '', true);
    raise;
  end;
  perform set_config('item.lot_first', '', true); perform set_config('item.from_stock', '', true);
  return v;
end $function$;
revoke all on function public.fn_export_consumption_build(uuid, text, numeric, jsonb, date, text[], numeric, uuid, text, boolean, jsonb, boolean) from public, anon;
grant execute on function public.fn_export_consumption_build(uuid, text, numeric, jsonb, date, text[], numeric, uuid, text, boolean, jsonb, boolean) to authenticated, service_role;

-- the split of one purchase order line, written as a whole: rows = [{so_line_id, qty}], none = all of it is stock
create function public.fn_order_made_for(p jsonb) returns void language plpgsql security definer set search_path to '' as $$
declare l public.purchase_order_lines; v_co text; v_base text; v_factor numeric; x record; v_sum numeric := 0; v_used numeric;
begin
  select * into l from public.purchase_order_lines y where y.id = nullif(p ->> 'line_id', '')::uuid for update;
  if l.id is null or not public.fn_can_edit_orders('PO', l.tenant_id) then raise exception 'Order line not found'; end if;
  if jsonb_typeof(p -> 'rows') is distinct from 'array' then raise exception 'Enter the sales orders and their quantities'; end if;
  perform pg_advisory_xact_lock(hashtextextended('cst.claims ' || l.tenant_id, 0));
  v_co := core.tenant_org(l.tenant_id);
  select g.base_uom into v_base from goods_services.goods_services g where g.organization_uid = v_co and g.item_code = l.item_code;
  if v_base is null and jsonb_array_length(p -> 'rows') > 0 then raise exception 'These goods are not in Goods & Services yet'; end if;
  v_factor := (cst.fn_factor(v_co, l.item_code, l.uom, v_base)).factor;
  if v_factor is null and jsonb_array_length(p -> 'rows') > 0 then raise exception 'Nobody has entered how the unit of the goods compares with the unit of this order.'; end if;
  for x in select nullif(r ->> 'so_line_id', '')::uuid as so_line, nullif(r ->> 'qty', '')::numeric as qty, count(*) over (partition by r ->> 'so_line_id') as times from jsonb_array_elements(p -> 'rows') r loop
    if not exists (select 1 from public.sales_order_lines s join public.sales_orders o on o.id = s.order_id where s.id = x.so_line and o.tenant_id = l.tenant_id and (o.status::text <> 'cancelled' or exists (select 1 from ops.made_for m where m.po_line_id = l.id and m.so_line_id = s.id))) then raise exception 'Choose a line of a sales order'; end if;
    if coalesce(x.qty, 0) <= 0 then raise exception 'Enter a quantity above 0'; end if;
    if x.times > 1 then raise exception 'The same sales order line is there twice'; end if;
    v_sum := v_sum + x.qty;
  end loop;
  if v_sum > l.qty - l.cancelled_qty then raise exception 'Only % of this line were ordered', trim_scale(l.qty - l.cancelled_qty); end if;
  -- what exports of an order used already stays with it
  for x in select f.so_line_id, f.used / m.factor as used, (select nullif(r ->> 'qty', '')::numeric from jsonb_array_elements(p -> 'rows') r where r ->> 'so_line_id' = f.so_line_id::text) as qty from cst.fn_made_for(l.tenant_id) f join ops.made_for m on m.po_line_id = f.po_line_id and m.so_line_id = f.so_line_id where f.po_line_id = l.id loop
    v_used := least(x.used, (select m.qty from ops.made_for m where m.po_line_id = l.id and m.so_line_id = x.so_line_id));
    if coalesce(x.qty, 0) < round(v_used, 4) then raise exception '% were used for this sales order already', trim_scale(round(v_used, 4)); end if;
  end loop;
  delete from ops.made_for m where m.po_line_id = l.id and m.so_line_id not in (select (r ->> 'so_line_id')::uuid from jsonb_array_elements(p -> 'rows') r);
  insert into ops.made_for (tenant_id, po_line_id, so_line_id, qty, factor) select l.tenant_id, l.id, (r ->> 'so_line_id')::uuid, (r ->> 'qty')::numeric, v_factor from jsonb_array_elements(p -> 'rows') r
    on conflict (po_line_id, so_line_id) do update set qty = excluded.qty, factor = excluded.factor, updated_at = now() where (ops.made_for.qty, ops.made_for.factor) is distinct from (excluded.qty, excluded.factor);
end $$;
revoke all on function public.fn_order_made_for(jsonb) from public, anon;
grant execute on function public.fn_order_made_for(jsonb) to authenticated;
revoke all on function cst.fn_made_for(uuid), goods_services.take_lots(text, text, numeric, date, uuid, jsonb) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.fn_order_progress(p_order uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare o public.purchase_orders;
begin
  select * into o from public.purchase_orders x where x.id = p_order;
  if o.id is null and exists (select 1 from public.sales_orders x where x.id = p_order and public.fn_can_edit_orders('SO', x.tenant_id)) then return ops.fn_sales_progress(p_order); end if;
  if o.id is null or not public.fn_can_edit_orders('PO', o.tenant_id) then raise exception 'Order not found'; end if;
  return jsonb_build_object('sold', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'order_no', q.order_no, 'line_no', q.line_no, 'item_code', q.item_code, 'qty', q.qty, 'uom', q.uom)) from (select k.id, w.order_no, k.line_no, k.item_code, k.qty, k.uom from public.sales_orders w
      join public.sales_order_lines k on k.order_id = w.id where w.tenant_id = o.tenant_id and w.status::text <> 'cancelled' order by w.order_date desc nulls last, w.order_no desc, k.line_no limit 1000) q), '[]'), 'order_no', o.order_no, 'open', o.status::text <> 'cancelled',
    'lines', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'line_no', l.line_no, 'item_code', l.item_code, 'description', coalesce(l.description_en, l.description_ar), 'uom', l.uom) || (to_jsonb(r) - 'line_id')
        || jsonb_build_object('to_ship', greatest(0, r.ordered - r.shipped), 'on_the_way', r.shipped - r.arrived, 'short', greatest(0, r.arrived - r.received), 'billed_too_much', greatest(0, r.billed - r.ordered),
          'made_for', coalesce((select jsonb_agg(jsonb_build_object('so_line_id', m.so_line_id, 'order_no', w.order_no, 'line_no', k.line_no, 'item_code', k.item_code, 'qty', m.qty, 'used', round(f.used / m.factor, 4)) order by w.order_no, k.line_no)
            from ops.made_for m join public.sales_order_lines k on k.id = m.so_line_id join public.sales_orders w on w.id = k.order_id left join cst.fn_made_for(o.tenant_id) f on f.po_line_id = m.po_line_id and f.so_line_id = m.so_line_id where m.po_line_id = l.id), '[]'),
          'confirmations', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'qty', c.qty, 'delivery_on', c.delivery_on, 'reference', c.reference, 'note', c.note, 'withdrawn', c.withdrawn_why) order by c.delivery_on, c.created_at) from ops.order_confirmation c where c.po_line_id = l.id), '[]'),
          'shipments', coalesce((select jsonb_agg(jsonb_build_object('id', h.id, 'reference', h.reference, 'status', h.status, 'qty', x.qty) order by h.created_at) from (select y.shipment_id, sum(y.quantity) as qty from ops.shipment_line y where y.po_line_id = l.id group by 1) x join public.shipments h on h.id = x.shipment_id), '[]')) order by l.line_no)
      from ops.fn_order_rows(o.id) r join public.purchase_order_lines l on l.id = r.line_id), '[]'),
    'shipments', coalesce((select jsonb_agg(jsonb_build_object('id', h.id, 'reference', h.reference) order by h.created_at desc) from (select x.id, x.reference, x.created_at from public.shipments x join public.modules m on m.id = x.module_id and m.direction::text = 'INBOUND' where x.tenant_id = o.tenant_id and x.status not in ('CANCELLED', 'COMPLETED') order by x.created_at desc limit 200) h), '[]'));
end $function$;

CREATE OR REPLACE FUNCTION public.fn_cmp_icd_home(p_tenant uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'goods_services', 'core', 'public', 'pg_temp'
AS $function$
declare v_co text := goods_services.x_co(p_tenant, false); v_t uuid := coalesce(p_tenant, public.current_tenant_id());
begin
  perform public.fn_need_module('CST');
  perform ops.fn_need_work('DUTY', 'SEE');
  return jsonb_build_object('icds', coalesce((
    with icd as materialized (select d.* from cst.declaration d where d.tenant_id = v_t and d.direction = 'IMPORT' and d.status <> 'CANCELLED'),
    b as materialized (select * from goods_services.custody_balance x where x.organization_uid = v_co and x.declaration_line_id is not null),
    kept as materialized (
      select c.declaration_line_id, jsonb_agg(distinct jsonb_build_object('order_no', o.order_no, 'line_no', k.line_no, 'bought', f.bought, 'kept', f.kept)) as orders
        from cst.fn_made_for(v_t) f join public.sales_order_lines k on k.id = f.so_line_id join public.sales_orders o on o.id = k.order_id
        join ops.shipment_line y on y.po_line_id = f.po_line_id join cst.declaration_source c on c.shipment_line_id = y.id group by 1),
    used as materialized (
      select a.input_item, a.input_lot, jsonb_agg(jsonb_build_object('consumption_id', c.consumption_id, 'qty', a.qty, 'as_of', c.as_of, 'output_item', c.output_item,
          'reversed', exists (select 1 from goods_services.export_consumption r where r.organization_uid = c.organization_uid and r.reverses_id = c.consumption_id)) order by c.consumption_id) as builds
        from goods_services.export_consumption_alloc a
        join goods_services.export_consumption c on c.organization_uid = a.organization_uid and c.consumption_id = a.consumption_id
       where a.organization_uid = v_co and c.kind = 'BUILD' group by a.input_item, a.input_lot),
    lines as materialized (
      select l.declaration_id, jsonb_agg(jsonb_build_object(
          'line_id', l.id, 'line_no', l.line_no, 'item_code', l.item_code, 'description', l.description,
          'hs_code', l.hs_code, 'origin_country', l.origin_country, 'quantity', l.quantity, 'uom', l.uom,
          'customs_value', l.customs_value, 'preference', l.preference,
          'lot_no', b.lot_no, 'received', b.lot_no is not null, 'customs_regime', b.customs_regime,
          'written_off_qty', b.export_written_off_qty, 'released_qty', b.released_qty, 'balance_qty', b.balance_qty,
          'deadline', b.deadline, 'made_for', coalesce(p.orders, '[]'), 'used_by', coalesce(u.builds, '[]')) order by l.line_no) as rows
        from icd join cst.declaration_line l on l.declaration_id = icd.id
        left join b on b.declaration_line_id = l.id
        left join kept p on p.declaration_line_id = l.id
        left join used u on u.input_item = l.item_code and u.input_lot = b.lot_no
       group by l.declaration_id)
    select jsonb_agg(jsonb_build_object(
        'declaration_id', d.id, 'declaration_no', d.declaration_no, 'regime', d.regime, 'status', d.status,
        'released_at', d.released_at, 'currency', d.currency, 'lines', coalesce(n.rows, '[]')) order by d.released_at desc nulls last, d.declaration_no)
      from icd d left join lines n on n.declaration_id = d.id), '[]'));
end $function$;

select public.fn_app_change_note('Orders', 'Material can be bought to order or to stock, line by line. In QUANTITIES of a purchase order, MADE FOR says how much of a line is bought for which line of a sales order (ops.made_for); the rest is stock. In CUSTOMS CUSTODY, EXPORT CONSUMPTION, the export declaration of that sales order uses these imports first, other exports cannot use what is kept for it, and a shortage is taken from stock only when TAKE THE REST FROM STOCK is ticked.');
