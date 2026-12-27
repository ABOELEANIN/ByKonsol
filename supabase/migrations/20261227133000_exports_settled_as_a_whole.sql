-- An import declaration is settled in parts, an export declaration only as a whole (rule of the owner of 27 December 2026). Under temporary admission an
-- export discharges nothing until accepted figures of the Industrial Control Authority cover every material of all its goods, and the consumption of
-- everything made is saved for the whole declaration. What was used above the figures stays suspended by itself; it does not hold the rest.
-- 1. cst.fn_tad_use: accepted = 0 for every part of an export declaration that is held, with its number and why.
-- 2. cst.fn_tad_waits: names the export declarations, and says when only the rest of the declaration is missing.
-- The import side stays: each import line is discharged by the part that settled exports used. No stored data changes.
-- Undo: drop cst.fn_tad_use and run both functions of 20261227083000 again.
set local lock_timeout = '3s';

drop function cst.fn_tad_use(uuid, date);

-- what exports used of goods under temporary admission, one row per export consumption and lot. accepted = the part within the accepted figures that
-- were in force for the product on the day of the export (more used than accepted: every lot of the material bears its share), and nothing while the
-- export declaration ecd is held: LETTER = a material of it has no accepted figures, CONSUMPTION = not everything made was turned into materials yet.
create or replace function cst.fn_tad_use(p_tenant uuid, p_to date default null)
returns table(consumption_id bigint, line_id uuid, item_code text, lot_no text, product text, used_on date, norm_id uuid, listed boolean, used numeric, accepted numeric, ecd text, held text)
language sql stable set search_path to '' as $$
  with co as materialized (select core.tenant_org(p_tenant) as uid),
  tad as materialized (
    select z.organization_uid, z.item_code, z.lot_no, z.site_code, z.declaration_line_id from goods_services.lot z join cst.declaration_line l on l.id = z.declaration_line_id join cst.declaration d on d.id = l.declaration_id
    where z.organization_uid = (select uid from co) and d.regime = 'TEMP_ADMISSION'),
  build as materialized (
    select c.* from goods_services.export_consumption c where c.organization_uid = (select uid from co) and c.kind = 'BUILD' and (p_to is null or c.as_of <= p_to)
      and not exists (select 1 from goods_services.export_consumption r where r.organization_uid = c.organization_uid and r.reverses_id = c.consumption_id and (p_to is null or r.as_of <= p_to))),
  part as materialized (
    select a.consumption_id, a.input_item, a.input_lot, sum(a.qty) as qty, sum(sum(a.qty)) over (partition by a.consumption_id, a.input_item) as whole
    from goods_services.export_consumption_alloc a join build b on b.consumption_id = a.consumption_id where a.organization_uid = (select uid from co) group by 1, 2, 3),
  used as materialized (
    select b.consumption_id, t.declaration_line_id, p.input_item, p.input_lot, b.output_item, b.as_of, b.qty as made, b.uom, p.qty, p.whole, coalesce(o.site_code, t.site_code) as site
    from part p join tad t on t.item_code = p.input_item and t.lot_no = p.input_lot join build b on b.consumption_id = p.consumption_id
      left join goods_services.lot o on o.organization_uid = b.organization_uid and o.item_code = b.output_item and o.lot_no = b.output_lot),
  letter as materialized (select k.*, cst.fn_norm_at(p_tenant, 'ACCEPTED', k.output_item, k.site, k.as_of) as norm from (select distinct u.output_item, u.site, u.as_of from used u) k),
  need as materialized (
    select k.consumption_id, k.norm, l.item_code, sum(q.gross) as gross
    from (select distinct u.consumption_id, u.output_item, u.made, u.uom, w.norm from used u join letter w on w.output_item = u.output_item and w.site is not distinct from u.site and w.as_of = u.as_of where w.norm is not null) k
      join cst.norm n on n.id = k.norm join cst.norm_line l on l.norm_id = n.id
      cross join lateral cst.fn_norm_need((select uid from co), l, n.basis_qty, goods_services.convert_qty((select uid from co), k.output_item, k.made, k.uom, n.uom)) q
    group by 1, 2, 3),
  part_used as materialized (
    select u.consumption_id, u.declaration_line_id, u.input_item, u.input_lot, u.output_item, u.as_of, w.norm, e.gross is not null as listed, u.qty,
      -- less than a ten-thousandth is rounding
      case when e.gross is null then 0 when u.whole - e.gross < 0.0001 then u.qty else round(u.qty * e.gross / u.whole, 10) end as accepted, x.declaration_id as ecd
    from used u join letter w on w.output_item = u.output_item and w.site is not distinct from u.site and w.as_of = u.as_of
      join build b on b.consumption_id = u.consumption_id left join cst.declaration_line x on x.id = b.declaration_line_id
      left join need e on e.consumption_id = u.consumption_id and e.norm = w.norm and e.item_code = u.input_item),
  -- export declarations that cannot be settled as a whole yet: made goods without their consumption, or a material without accepted figures
  held as materialized (
    select k.ecd, case when bool_or(k.why = 'LETTER') then 'LETTER' else 'CONSUMPTION' end as why from (
      select p.ecd, 'LETTER' as why from part_used p where p.ecd is not null and not p.listed
      union all
      select x.declaration_id, 'CONSUMPTION' from cst.declaration_line x join goods_services.goods_services g on g.organization_uid = (select uid from co) and g.item_code = x.item_code and g.is_manufacturable
        where x.declaration_id in (select p.ecd from part_used p) and x.quantity - 0.0001 > coalesce((select sum(goods_services.convert_qty(b.organization_uid, b.output_item, b.qty, b.uom, x.uom)) from build b where b.declaration_line_id = x.id), 0)) k
    group by 1)
  select p.consumption_id, p.declaration_line_id, p.input_item, p.input_lot, p.output_item, p.as_of, p.norm, p.listed, p.qty, case when h.ecd is null then p.accepted else 0 end, d.declaration_no, h.why
  from part_used p left join held h on h.ecd = p.ecd left join cst.declaration d on d.id = p.ecd
$$;

create or replace function cst.fn_tad_waits(p_tenant uuid)
returns jsonb language sql stable set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('declaration_id', d.id, 'declaration_no', d.declaration_no, 'line_id', l.id, 'line_no', l.line_no, 'item_code', w.item_code, 'product', w.product, 'letter', n.document_no,
      'why', case when w.norm_id is null then 'NO_LETTER' when not w.listed then 'NOT_IN_LETTER' when w.held = 'LETTER' then 'REST_OF_EXPORT' when w.held is not null then 'REST_NOT_RECORDED' else 'ABOVE_LETTER' end, 'exports', w.exports, 'used', w.used, 'waiting', w.waiting, 'uom', g.base_uom,
      'amount', case when b.assessed > 0 then least(b.suspended, round(b.assessed * w.waiting / nullif(q.qty, 0), 2)) end, 'currency', d.tax_currency) order by d.declaration_no, l.line_no, w.product, n.document_no), '[]')
  from (select u.line_id, u.item_code, u.product, u.norm_id, u.listed, sum(u.used) as used, sum(u.used - u.accepted) as waiting,
      coalesce(jsonb_agg(distinct u.ecd order by u.ecd) filter (where u.ecd is not null), '[]') as exports, case when u.listed then u.held end as held from cst.fn_tad_use(p_tenant) u group by 1, 2, 3, 4, 5, 9 having sum(u.used - u.accepted) > 0) w
    join cst.declaration_line l on l.id = w.line_id join cst.declaration d on d.id = l.declaration_id left join cst.norm n on n.id = w.norm_id
    left join goods_services.goods_services g on g.organization_uid = core.tenant_org(p_tenant) and g.item_code = w.item_code
    cross join lateral (select sum(z.qty) as qty from goods_services.lot z where z.organization_uid = core.tenant_org(p_tenant) and z.declaration_line_id = l.id) q
    left join (select o.line_id, case when count(*) = count(o.assessed) then sum(o.assessed) end as assessed, sum(o.suspended) as suspended from cst.fn_obligations(p_tenant) o group by 1) b on b.line_id = l.id
  -- what was settled with customs and paid waits no longer
  where b.assessed is null or b.assessed = 0 or b.suspended > 0
$$;
revoke all on function cst.fn_tad_use(uuid, date), cst.fn_tad_waits(uuid) from public, anon, authenticated;
