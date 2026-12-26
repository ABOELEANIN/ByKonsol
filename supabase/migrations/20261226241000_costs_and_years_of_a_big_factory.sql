-- The pages COST ADJUSTMENTS and FISCAL YEARS of a factory with thousands of imports a year. The answers stay the same, character by character:
-- where the goods of a lot are was looked up by reading every movement of every order, and the rows of a year were compared each with each.
set local lock_timeout = '3s';
create index if not exists ix_making_move_lot on cst.making_move (lot_no, item_code) where lot_no is not null;

CREATE OR REPLACE FUNCTION cst.fn_year_orders(p_tenant uuid, p_from date, p_to date)
 RETURNS TABLE(order_id uuid, order_no text, finished_on date, site_code text, product text, material text, stage text, lot_no text, regime text, line_id uuid, norm_id uuid, produced numeric, opening numeric, issued numeric, added numeric, returned numeric, content numeric, closing numeric, scrap numeric, waste numeric, loss numeric, by_product numeric, other_out numeric, unexplained numeric, standard numeric, submitted numeric, accepted numeric, actual numeric, excess numeric, favourable numeric, unit_duty numeric, unit_vat numeric, currency text, flags text[])
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
as $$
declare v_co text := core.tenant_org(p_tenant);
begin
  return query
  with o as (select m.*, coalesce(m.finished_on <= p_to, false) as done from cst.fn_made(p_tenant) m where m.started_on <= p_to and (m.finished_on is null or m.finished_on >= p_from)),
    fig as (select o.order_id, y.layer, l.item_code as mat, sum(q.gross) as gross from o cross join (values ('STANDARD'), ('SUBMITTED'), ('ACCEPTED')) y (layer) join cst.norm n on n.id = cst.fn_norm_at(p_tenant, y.layer, o.item_code, o.site_code, o.finished_on)
      join cst.norm_line l on l.norm_id = n.id cross join lateral cst.fn_norm_need(v_co, l, n.basis_qty, o.produced) q where o.done group by 1, 2, 3),
    moved as materialized (select b.* from cst.fn_mass_rows(p_tenant, p_from, p_to) b),
    -- what an accepted material needed although none of it was written down is kept too, as a row without a lot
    mass as (select b.* from moved b
      union all select f.order_id, f.mat, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, null from fig f where f.layer = 'ACCEPTED' and not exists (select 1 from moved b where b.order_id = f.order_id and b.item_code = f.mat)),
    r as (select b.*, o.done, o.order_no as no, o.finished_on as ended, o.produced as made, o.site_code as site, o.item_code as prod, case when o.done then cst.fn_norm_at(p_tenant, 'ACCEPTED', o.item_code, o.site_code, o.finished_on) end as norm,
        case when o.done then b.opening + b.issued + b.added - b.returned - b.closing else 0 end as used from mass b join o on o.order_id = b.order_id),
    s as (select r.*, case when sum(r.used) over w > 0 then r.used / sum(r.used) over w when row_number() over (w order by r.lot_no nulls first, r.stage) = 1 then 1 else 0 end as share from r window w as (partition by r.order_id, r.item_code)),
    a as (select s.*, round(f1.gross * s.share, 10) as std, round(f2.gross * s.share, 10) as sub, round(f3.gross * s.share, 10) as acc, f3.gross as whole, coalesce(g.declaration_line_id::text, 'lot ' || s.lot_no, '') as src, cst.fn_lot_regime(g.customs_regime::text) as reg, g.declaration_line_id as dline,
        s.done and s.norm is null and s.used > 0 as no_norm, s.done and s.norm is not null and f3.gross is null and s.used > 0 as not_in,
        -- material without its lot, although this organization holds lots of it that customs watches
        s.lot_no is null and s.used > 0 and exists (select 1 from goods_services.lot z where z.organization_uid = v_co and z.item_code = s.item_code and z.declaration_line_id is not null and cst.fn_lot_regime(z.customs_regime::text) <> 'HOME_USE') as no_lot
      from s left join fig f1 on f1.order_id = s.order_id and f1.mat = s.item_code and f1.layer = 'STANDARD' left join fig f2 on f2.order_id = s.order_id and f2.mat = s.item_code and f2.layer = 'SUBMITTED'
        left join fig f3 on f3.order_id = s.order_id and f3.mat = s.item_code and f3.layer = 'ACCEPTED' left join goods_services.lot g on g.organization_uid = v_co and g.item_code = s.item_code and g.lot_no = s.lot_no),
    mixed as (select a.order_id, a.item_code, max(a.norm::text)::uuid as norm, max(a.made) as made, max(a.whole) as whole, array_agg(distinct a.src order by a.src) as srcs from a where a.done and a.used > 0 and a.whole is not null group by 1, 2 having count(distinct a.src) > 1 and bool_or(a.reg <> 'HOME_USE')),
    agreed as (select m.order_id, m.item_code, h.id from mixed m left join cst.order_share h on h.order_id = m.order_id and h.material = m.item_code and h.status = 'APPROVED' and h.norm_id = m.norm and h.produced = round(m.made, 10) and h.accepted = round(m.whole, 10)
      and m.srcs = (select array_agg(l.source order by l.source) from cst.order_share_line l where l.share_id = h.id)),
    c as (select a.order_id, a.item_code, a.stage, a.lot_no, k.item_code is not null and k.id is null and a.used > 0 as no_share, case when k.item_code is null then a.acc when k.id is null then null else coalesce(round(l.qty * a.used / nullif(sum(a.used) over (partition by a.order_id, a.item_code, a.src), 0), 10), 0) end as acc
      from a left join agreed k on k.order_id = a.order_id and k.item_code = a.item_code left join cst.order_share_line l on l.share_id = k.id and l.source = a.src),
    e as (select a.order_id, a.no, a.done, a.ended, a.site, a.prod, a.item_code, a.stage, a.lot_no, a.reg, a.dline, a.norm, a.made, a.opening, a.issued, a.added, a.returned, a.content, a.closing, a.scrap, a.waste, a.loss, a.by_product, a.other_out, a.unexplained, a.std, a.sub, a.used, a.no_norm, a.not_in, a.no_lot, c.acc, c.no_share
      from a join c on c.order_id = a.order_id and c.item_code = a.item_code and c.stage is not distinct from a.stage and c.lot_no is not distinct from a.lot_no),
    d as (select a.*, case when a.no_norm or a.not_in or a.no_share then null else greatest(0, a.used - coalesce(a.acc, 0)) end as over, case when a.no_norm or a.not_in or a.no_share then null when a.done then greatest(0, coalesce(a.acc, 0) - a.used) else 0 end as under from e a),
    -- duty and VAT of one unit of an import line, in the currency of customs: of all that was declared, also when not all of it came into stock
    tax as materialized (select b.line_id as id, max(b.assessed) filter (where b.component = 'DUTY') as duty, max(b.assessed) filter (where b.component = 'VAT') as vat from cst.fn_obligations(p_tenant) b where b.component in ('DUTY', 'VAT') group by 1),
    unit as materialized (select l.id, x.duty / nullif(q.qty, 0) as duty, x.vat / nullif(q.qty, 0) as vat, h.tax_currency::text as cur from cst.declaration_line l join cst.declaration h on h.id = l.declaration_id left join tax x on x.id = l.id
      cross join lateral (select greatest(sum(z.qty), max(case when l.uom is null or l.uom = i.base_uom then l.quantity end)) as qty from goods_services.lot z join goods_services.goods_services i on i.organization_uid = z.organization_uid and i.item_code = z.item_code where z.organization_uid = v_co and z.declaration_line_id = l.id) q
      where l.id in (select d.dline from d))
  select d.order_id, d.no, case when d.done then d.ended end, d.site, d.prod, d.item_code, d.stage, d.lot_no, d.reg, d.dline, d.norm, case when d.done then d.made else 0 end, d.opening, d.issued, d.added, d.returned, d.content, d.closing, d.scrap, d.waste, d.loss, d.by_product, d.other_out, d.unexplained,
    d.std, d.sub, d.acc, d.used, d.over, d.under, u.duty, u.vat, u.cur,
    array_remove(array[case when d.no_norm then 'NO_ACCEPTANCE' end, case when d.not_in then 'NOT_IN_ACCEPTANCE' end, case when d.no_share then 'NO_SHARE' end, case when d.over > 0 then 'OVER_ACCEPTED' end, case when coalesce(d.unexplained, 0) <> 0 then 'NOT_EXPLAINED' end, case when d.no_lot then 'NO_LOT' end,
      case when d.reg <> 'HOME_USE' and d.dline is null then 'NO_DECLARATION' end, case when d.over > 0 and d.dline is not null and d.reg <> 'HOME_USE' and u.duty is null then 'NO_DUTY' end], null)
  from d left join unit u on u.id = d.dline;
end $$;

select public.fn_app_change_note('Landed cost and fiscal years', 'The pages COST ADJUSTMENTS (/customs/cost-adjustments) and FISCAL YEARS (/customs/yearly) open faster for a factory with thousands of imports a year. The figures are the same.');
