-- The reconciliation of temporary admission as one report (owner's programme V5.0, TAD-9): goods of each lot from the first to the last day,
-- the duty and taxes that are suspended on what is left, and the guarantees behind it. The same figures as the overview.

-- 1. What one unit of a lot costs in suspended duty and taxes -----------------------------------------------------------------------------
create function cst.fn_lot_taxes(p_tenant uuid)
returns table (item_code text, lot_no text, regime text, declaration_no text, currency text, unit_taxes numeric, unit_value numeric)
language sql stable set search_path to ''
as $$
  select z.item_code, z.lot_no, z.customs_regime, d.declaration_no, coalesce(d.tax_currency, 'EGP'),
    (select sum(x.amount) from cst.declaration_tax x where x.line_id = l.id) * fx.rate / z.qty, l.customs_value * fx.rate / z.qty
  from goods_services.lot z
  left join cst.declaration_line l on l.id = z.declaration_line_id
  left join cst.declaration d on d.id = l.declaration_id
  cross join lateral (select case when d.currency = d.tax_currency then 1 else d.fx_rate end as rate) fx
  where z.organization_uid = core.tenant_org(p_tenant) and z.customs_regime in ('TEMPORARY_ADMISSION', 'FREE_ZONE', 'ECONOMIC_ZONE', 'BONDED')
$$;
comment on function cst.fn_lot_taxes(uuid) is 'Suspended duty and taxes and the customs value for one unit of each lot, in the currency of the taxes; empty when the import line, its taxes or its rate are not known';

create or replace function cst.fn_suspended(p_tenant uuid)
returns table (currency text, amount numeric, unknown bigint)
language sql stable set search_path to ''
as $$
  select t.currency, round(coalesce(sum(t.unit_taxes * b.balance_qty), 0), 2), count(*) filter (where t.unit_taxes is null)
  from goods_services.custody_balance b join cst.fn_lot_taxes(p_tenant) t on t.item_code = b.item_code and t.lot_no = b.lot_no
  where b.organization_uid = core.tenant_org(p_tenant) and b.balance_qty > 0
  group by 1
$$;

-- 2. The report ------------------------------------------------------------------------------------------------------------------------------
create function public.fn_tad_report(p_from date, p_to date)
returns jsonb
language plpgsql stable security definer set search_path to ''
as $$
declare v_t uuid := public.current_tenant_id(); v_co text;
begin
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not public.fn_is_manager() then raise exception 'This page is for the Logistics Manager and admins.' using errcode = '42501'; end if;
  if p_from is null or p_to is null or p_from > p_to then raise exception 'The first day has to be before the last day'; end if;
  if p_to > current_date then raise exception 'The last day cannot be in the future'; end if;
  v_co := core.tenant_org(v_t);
  return (
    with lots as (
      select m.*, g.description, g.base_uom as uom, x.declaration_no, x.currency, round(x.unit_taxes * m.book, 2) as suspended, round(x.unit_value * m.book, 2) as value, b.deadline
      from cst.fn_custody_ledger(v_t, 'TEMPORARY_ADMISSION', p_from, p_to) m
      join cst.fn_lot_taxes(v_t) x on x.item_code = m.item_code and x.lot_no = m.lot_no
      left join goods_services.goods_services g on g.organization_uid = v_co and g.item_code = m.item_code
      left join goods_services.custody_balance b on b.organization_uid = v_co and b.item_code = m.item_code and b.lot_no = m.lot_no),
    -- the guarantees as they stood on the last day: those for temporary admission, and of the others what was used for such an import
    moves as (
      select m.* from cst.guarantee_move m where m.tenant_id = v_t and m.moved_on <= p_to and not exists (select 1 from cst.guarantee_move r where r.reverses_id = m.id)),
    guarantees as (
      select g.guarantee_no, g.issuer, g.scheme, g.currency, g.amount,
        coalesce((select m.new_expiry from moves m where m.guarantee_id = g.id and m.kind = 'EXTEND' order by m.id desc limit 1), g.expires_on) as last_day,
        coalesce((select sum(case m.kind when 'USE' then m.amount else -m.amount end) from moves m left join cst.declaration d on d.id = m.declaration_id
          where m.guarantee_id = g.id and m.kind in ('USE', 'RELEASE') and (g.scheme = 'TAD' or d.regime = 'TEMP_ADMISSION')), 0) as used
      from cst.guarantee g where g.tenant_id = v_t and g.issued_on <= p_to),
    shown as (select g.*, coalesce(g.last_day < p_to, false) as expired from guarantees g where g.scheme = 'TAD' or g.used <> 0),
    sums as (
      select k.currency, coalesce((select sum(l.suspended) from lots l where l.currency = k.currency), 0) as suspended,
        (select count(*) from lots l where l.currency = k.currency and l.book > 0 and l.suspended is null) as unknown,
        coalesce((select sum(s.used) from shown s where s.currency = k.currency and not s.expired), 0) as covered,
        coalesce((select sum(s.used) from shown s where s.currency = k.currency and s.expired), 0) as expired
      from (select l.currency from lots l union select s.currency from shown s) k)
    select jsonb_build_object('from', p_from, 'to', p_to,
      'lots', coalesce((select jsonb_agg(to_jsonb(l) order by l.declaration_no, l.item_code, l.lot_no) from lots l), '[]'),
      'guarantees', coalesce((select jsonb_agg(to_jsonb(s) order by s.guarantee_no) from shown s), '[]'),
      'money', coalesce((select jsonb_agg(to_jsonb(s) || jsonb_build_object('uncovered', greatest(s.suspended - s.covered, 0)) order by s.currency) from sums s), '[]')));
end $$;
comment on function public.fn_tad_report(date, date) is 'Temporary admission between two days: every lot with what came in, went out and is left, its suspended duty and taxes, and the guarantees as they stood on the last day';

revoke all on function cst.fn_lot_taxes(uuid), public.fn_tad_report(date, date) from public, anon, authenticated;
grant execute on function public.fn_tad_report(date, date) to authenticated, service_role;
