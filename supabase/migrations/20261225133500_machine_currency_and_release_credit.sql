-- Two faults of the customs pages: the duty of a machine declared in another currency was shown without its rate of
-- exchange, and a credit that customs accepted on a release for the local market did not lower the duty that is owed.
create or replace function cst.fn_machines(p_tenant uuid)
returns table (id uuid, released_on date, duty numeric, currency text, rule_id bigint, months int, share_pct numeric, charge numeric, paid numeric)
language sql stable set search_path to ''
as $$
  select x.id, d.released_at::date, y.duty, d.tax_currency, r.id, s.months, s.share_pct, round(y.duty * s.share_pct / 100, 2),
    coalesce((select sum(p.amount) from cst.machine_payment p where p.machine_id = x.id and p.undone_why is null), 0)
  from cst.machine_stay x join cst.declaration_line l on l.id = x.declaration_line_id join cst.declaration d on d.id = l.declaration_id
  left join cst.declaration_tax t on t.line_id = l.id and t.tax_type = 'DUTY'
  -- the duty is kept in the currency of the declaration and owed in the one of customs; without a rate it is not known
  cross join lateral (select round(t.amount * case when d.currency = d.tax_currency then 1 else d.fx_rate end, 2) as duty) y
  left join lateral (select z.* from cst.machine_rule z where z.jurisdiction = d.country_code and z.kind = x.kind and z.effective_from <= d.released_at::date
    and (z.effective_to is null or z.effective_to >= d.released_at::date) order by z.effective_from desc limit 1) r on true
  left join lateral cst.fn_machine_share(d.released_at::date, coalesce(x.left_on, current_date), r.month_pct, r.year_pct) s on true
  where x.tenant_id = p_tenant and x.removed_why is null
$$;

create or replace function cst.fn_obligations(p_tenant uuid)
 RETURNS TABLE(line_id uuid, component text, provisional boolean, paid_known boolean, assessed numeric, increased numeric, reduced numeric, exempt numeric, paid numeric, discharged numeric, outstanding numeric, suspended numeric, deferred numeric, payable numeric, disputed numeric, refunded numeric, recovery text, accounting text, account text)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with line as (
    select l.id, d.regime, coalesce(d.released_at::date, d.lodged_at::date, current_date) as day, case when d.currency = d.tax_currency then 1 else d.fx_rate end as fx,
      d.regime in ('TEMP_ADMISSION', 'TEMP_IMPORT', 'FREE_ZONE', 'ECONOMIC_ZONE', 'TRANSIT') as held, coalesce(s.share, 0) as share
    from cst.declaration d join cst.declaration_line l on l.declaration_id = d.id left join cst.fn_line_settled(p_tenant) s on s.line_id = l.id
    where d.tenant_id = p_tenant and d.direction = 'IMPORT' and d.status not in ('DRAFT', 'CANCELLED')
  ), tax as (
    select t.line_id, case t.tax_type when 'DUTY' then 'DUTY' when 'VAT' then 'VAT' when 'SERVICE_FEE' then 'FEE' when 'DEVELOPMENT_FEE' then 'FEE' else 'OTHER_TAX' end as component,
      bool_or(t.is_estimate) as provisional, bool_and(t.paid_amount is not null) as paid_known, sum(round(t.amount * x.fx, 2)) as assessed, bool_or(x.fx is null) as unknown, sum(coalesce(t.paid_amount, 0)) as paid
    from cst.declaration_tax t join line x on x.id = t.line_id group by 1, 2
  ), credit as (
    -- what customs accepted as paid before, on the declaration that releases the goods for the local market
    select m.new_line_id as line_id, 'DUTY' as component, sum(m.credit) as amount from cst.regime_move m where m.tenant_id = p_tenant and m.status = 'DONE' and m.credit > 0 group by 1
  ), moved as (
    select m.line_id, m.component,
      coalesce(sum(m.amount) filter (where m.kind = 'INCREASE'), 0) as increased, coalesce(sum(m.amount) filter (where m.kind = 'REDUCTION'), 0) as reduced, coalesce(sum(m.amount) filter (where m.kind = 'EXEMPTION'), 0) as exempt,
      coalesce(sum(m.amount) filter (where m.kind = 'PAYMENT'), 0) as paid, coalesce(sum(m.amount) filter (where m.kind = 'DISCHARGE'), 0) as discharged,
      coalesce(sum(m.amount) filter (where m.kind = 'DEFERRAL' and m.until_day >= current_date), 0) as deferred,
      coalesce(sum(case m.kind when 'DISPUTE' then m.amount when 'DISPUTE_END' then -m.amount end), 0) as disputed
    from cst.obligation_move m where m.tenant_id = p_tenant and m.status = 'APPROVED' and m.kind <> 'REVERSAL' and not exists (select 1 from cst.obligation_move r where r.reverses_id = m.id and r.status = 'APPROVED') group by 1, 2
  ), back as (
    select c.declaration_line_id as line_id, sum(m.received * c.amount / nullif(m.claimed, 0)) as refunded
    from cst.claim_line c join cst.claim k on k.id = c.claim_id and k.tenant_id = p_tenant and k.module in ('DRW', 'FNL') and k.status <> 'CANCELLED' cross join lateral cst.fn_claim_money(k.id) m group by 1
  ), due as (
    -- what a settlement with customs made due: it is suspended no longer
    select t.line_id, case a.code when 'DUTY_PRINCIPAL_DUE' then 'DUTY' else 'VAT' end as component, sum(a.amount) as amount from cst.settlement t join cst.settlement_amount a on a.settlement_id = t.id and a.stage = 'ASSESSED' and a.code in ('DUTY_PRINCIPAL_DUE', 'OTHER_VAT_ADJUSTMENT')
    where t.tenant_id = p_tenant and t.customs in ('ACCEPTED', 'CLOSED') group by 1, 2
  ), sums as (
    select x.*, coalesce(t.component, m.component) as component, coalesce(t.provisional, false) as provisional, coalesce(t.paid_known, true) as paid_known,
      case when not coalesce(t.unknown, false) then coalesce(t.assessed, 0) end as assessed, coalesce(m.increased, 0) as increased, coalesce(m.reduced, 0) + coalesce(c.amount, 0) as reduced, coalesce(m.exempt, 0) as exempt,
      coalesce(t.paid, 0) + coalesce(m.paid, 0) as paid, coalesce(m.discharged, 0) as by_hand, coalesce(m.deferred, 0) as deferral, coalesce(m.disputed, 0) as disputed
    from line x join (tax t full join moved m on m.line_id = t.line_id and m.component = t.component) on x.id = coalesce(t.line_id, m.line_id)
      left join credit c on c.line_id = x.id and c.component = coalesce(t.component, m.component)
  ), owed as (
    select s.*, s.by_hand + case when s.held then round(s.assessed * s.share, 2) else 0 end as discharged from sums s
  ), rest as (
    select o.*, o.assessed + o.increased - o.reduced - o.exempt - o.paid - o.discharged as outstanding from owed o
  ), split as (
    select r.*, case when r.held then greatest(0, least(r.outstanding, r.assessed - round(r.assessed * r.share, 2) - coalesce((select u.amount from due u where u.line_id = r.id and u.component = r.component), 0))) else 0 end as suspended from rest r
  )
  select s.id, s.component, s.provisional, s.paid_known, s.assessed, s.increased, s.reduced, s.exempt, s.paid, s.discharged, s.outstanding, s.suspended,
    greatest(0, least(s.deferral, s.outstanding - s.suspended)), greatest(0, s.outstanding - s.suspended - s.deferral), greatest(0, s.disputed),
    case when s.component = 'DUTY' then round(coalesce(b.refunded, 0), 2) else 0 end, y.recovery, y.accounting, y.account
  from split s left join back b on b.line_id = s.id
  left join lateral (select z.* from cst.obligation_treatment z where z.tenant_id = p_tenant and z.component = s.component and z.regime in ('ANY', s.regime) and z.valid_from <= s.day
    order by z.regime = 'ANY', z.valid_from desc limit 1) y on true
$function$;

select public.fn_app_change_note('Customs', 'Two corrections. The monthly charge of a machine declared in a foreign currency is now counted in the currency of customs. A credit that customs accepted when goods or a machine were released for the local market now lowers the duty that is still owed on the new declaration.');
