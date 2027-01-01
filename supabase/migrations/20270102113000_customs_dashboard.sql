set local lock_timeout = '3s';
-- The customs dashboard (docs/adr/0112): eighteen key figures, fifteen new reports, and reminders in six named periods that come back every week while a day has passed.

-- 1. Reminders: 90, 60, 30, 15, 7 and 1 days, each period with its name ---------------------------------------------------------------------------

alter table cst.compliance_setting drop constraint compliance_setting_notice_days_check,
  add constraint compliance_setting_notice_days_check check (cardinality(notice_days) <= 6 and array_position(notice_days, null) is null and 0 <= all (notice_days) and 365 >= all (notice_days)),
  alter column notice_days set default '{90,60,30,15,7,1}';
-- who still has the first three days never chose others
update cst.compliance_setting s set notice_days = '{90,60,30,15,7,1}', updated_at = now() where s.notice_days = '{30,7,1}';
-- -1 = told on the day it had passed, -2 and below = told again in each later week
alter table cst.last_day_notice drop constraint last_day_notice_step_check;

create function cst.fn_last_day_level(p_days integer) returns text language sql immutable set search_path to '' as $$
  select case when p_days < 0 then 'Escalation' when p_days <= 1 then 'Immediate action' when p_days <= 7 then 'Critical' when p_days <= 15 then 'Warning' when p_days <= 30 then 'Attention' when p_days <= 60 then 'Planning' else 'Advance notification' end $$;
comment on function cst.fn_last_day_level(integer) is 'The name of the period a last day is in, by the days that are left. A reminder only: the last day itself follows from the law.';

create function pg_temp.patch(f regprocedure, was text, becomes text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(f);
begin
  if (length(d) - length(replace(d, was, ''))) <> length(was) then raise exception '% is not as expected: %', f, was; end if;
  execute replace(d, was, becomes);
end $$;
select pg_temp.patch('cst.fn_last_days_tell(uuid)', '''{30,7,1}''', '''{90,60,30,15,7,1}''');
select pg_temp.patch('cst.fn_last_days_tell(uuid)', 'case when l.due < current_date then -1 else', 'case when l.due < current_date then -1 - greatest(0, (current_date - date ''2000-01-02'') / 7 - (l.due - date ''2000-01-02'') / 7) else');
select pg_temp.patch('cst.fn_last_days_tell(uuid)', 'when ''EZ_OUTSIDE'' then ''Goods have to be back in the economic zone'' end)', 'when ''EZ_OUTSIDE'' then ''Goods have to be back in the economic zone'' end, cst.fn_last_day_level(t.due - current_date))');
select pg_temp.patch('public.fn_last_day_setting_save(integer[])', 'if cardinality(v_days) > 5 then raise exception ''Up to 5 messages for each last day''', 'if cardinality(v_days) > 6 then raise exception ''Up to 6 messages for each last day''');
select pg_temp.patch('public.fn_rcv_home()', '''[30, 7, 1]''', '''[90, 60, 30, 15, 7, 1]''');

-- 2. The key figures ------------------------------------------------------------------------------------------------------------------------------

-- what one unit of each currency is in EGP on a day; no approved rate = no line
create function cst.fn_egp_rates(p_tenant uuid, p_currencies text[], p_day date) returns table (currency text, rate numeric) language sql stable set search_path to '' as $$
  select c.c, case when c.c = 'EGP' then 1 when r.how = 'MULTIPLY' then r.rate else 1 / r.rate end
    from (select distinct x from unnest(p_currencies) x where x is not null) c (c) left join lateral cst.fn_rate_on(p_tenant, c.c, 'EGP', p_day) r on c.c <> 'EGP' where c.c = 'EGP' or r.rate > 0 $$;

-- lines of an import that used the lower duty of an agreement, with the duty that would have been due without it
create function cst.fn_agreement_lines(p_tenant uuid, p_from date, p_to date) returns table (line_id uuid, agreement text, currency text, value numeric, saved numeric, proven boolean) language sql stable set search_path to '' as $$
  select l.id, l.preference, cst.fn_tax_currency(d), round(l.customs_value * cst.fn_tax_fx(d), 2),
      round(l.customs_value * cst.fn_tax_fx(d) * greatest(0, cst.fn_duty_pct(core.tenant_org(p_tenant), d.country_code, l.hs_code, coalesce(d.lodged_at, d.created_at)::date) - t.rate_pct) / 100, 2),
      exists (select 1 from cst.origin_proof p join cst.origin_proof_line x on x.proof_id = p.id where p.tenant_id = p_tenant and p.direction = 'IMPORT' and p.status = 'CONFIRMED' and x.item_code = l.item_code)
    from cst.declaration d join cst.declaration_line l on l.declaration_id = d.id left join cst.declaration_tax t on t.line_id = l.id and t.tax_type = 'DUTY'
    where d.tenant_id = p_tenant and d.direction = 'IMPORT' and d.status not in ('DRAFT', 'CANCELLED') and coalesce(l.preference, 'NONE') not in ('NONE', '') and coalesce(d.lodged_at, d.created_at)::date between p_from and p_to $$;

-- kind = the figure. amount without a currency = days, hours or percent. n = how many things it counts, unknown = how many of them have no amount
create function cst.fn_key_figures(p_tenant uuid, p_from date, p_to date) returns table (kind text, amount numeric, currency text, n bigint, unknown bigint) language sql stable set search_path to '' as $$
  with file as materialized (select f.id, m.code::text as flow from cst.customs_file f join public.shipments s on s.id = f.shipment_id join public.modules m on m.id = s.module_id where f.tenant_id = p_tenant and f.closed_at is null and not s.is_test and s.status::text <> 'CANCELLED'),
    waits as (select f.flow = 'FOU' as export from file f where not (select x.released from cst.fn_file_facts(f.id) x)),
    paid as (select t.tax_type, t.paid_amount, cst.fn_tax_currency(d) as currency from cst.declaration d join cst.declaration_line l on l.declaration_id = d.id join cst.declaration_tax t on t.line_id = l.id
      where d.tenant_id = p_tenant and d.direction = 'IMPORT' and d.status in ('PAID', 'RELEASED') and not t.is_estimate and t.tax_type in ('DUTY', 'VAT') and (t.paid_amount is not null or d.regime not in ('TEMP_ADMISSION', 'TEMP_IMPORT', 'FREE_ZONE', 'ECONOMIC_ZONE', 'BONDED', 'TRANSIT')) and coalesce(d.paid_at, d.released_at)::date between p_from and p_to),
    sealed as (select cst.fn_tax_currency(d) as currency, o.suspended from cst.fn_obligations(p_tenant) o join cst.declaration_line l on l.id = o.line_id join cst.declaration d on d.id = l.declaration_id where o.suspended is null or o.suspended > 0),
    bank as (select * from cst.fn_tower_money(p_tenant) m where m.area = 'GUARANTEES'),
    part as materialized (select * from cst.fn_reconciliation_rows(p_tenant) r where r.code in ('TAD', 'DRW') and r.status not in ('DISCHARGED', 'CLOSED', 'REJECTED', 'GUARANTEE_RELEASE')),
    late as (select * from cst.fn_register(p_tenant) r where r.due < public.fn_today()),
    fig as (select sum(f.customs) as customs, sum(f.estimate) as estimate, count(distinct f.line_id) as n from cst.fn_figures(p_tenant) f join cst.declaration d on d.id = f.declaration_id where f.customs is not null and f.estimate is not null and coalesce(d.lodged_at, d.created_at)::date between p_from and p_to),
    clock as (select extract(epoch from d.released_at - d.lodged_at) / 3600 as hours from cst.declaration d where d.tenant_id = p_tenant and d.status = 'RELEASED' and d.released_at >= d.lodged_at and d.released_at::date between p_from and p_to),
    port as (select coalesce(u.left_on, public.fn_today()) - u.arrived_on as days from ops.consignment_unit u where u.tenant_id = p_tenant and u.arrived_on between p_from and p_to),
    cost as (select c.amount, c.currency::text from goods_services.landed_charge c where c.organization_uid = core.tenant_org(p_tenant) and public.fn_module_on(p_tenant, 'LCM') and c.charge_code ~ '(DEMURRAGE|DETENTION|STORAGE)' and c.charge_date between p_from and p_to and c.reverses_id is null and not exists (select 1 from goods_services.landed_charge r where r.reverses_id = c.id))
  select 'FILES', null::numeric, null::text, count(*), 0::bigint from file
  union all select 'IMPORTS_WAITING', null, null, count(*) filter (where not w.export), 0 from waits w
  union all select 'EXPORTS_WAITING', null, null, count(*) filter (where w.export), 0 from waits w
  union all select 'CLEARANCE_HOURS', round(avg(c.hours), 1), null, count(*), 0 from clock c
  union all select 'PORT_DAYS', round(avg(p.days), 1), null, count(*), 0 from port p
  union all select case p.tax_type when 'DUTY' then 'DUTY_PAID' else 'VAT_PAID' end, sum(p.paid_amount), p.currency, count(*), count(*) filter (where p.paid_amount is null) from paid p group by p.tax_type, p.currency
  union all select 'SUSPENDED', sum(s.suspended), s.currency, count(*), count(*) filter (where s.suspended is null) from sealed s group by s.currency
  union all select 'GUARANTEES_USED', b.amount, b.currency, 1, b.unknown from bank b where b.kind = 'IN_USE'
  union all select 'GUARANTEES_FREE', b.amount, b.currency, 1, b.unknown from bank b where b.kind = 'FREE'
  union all select 'DRAWBACK', sum(r.amount), r.currency, count(*), count(*) filter (where r.amount is null) from part r where r.code = 'DRW' and public.fn_module_on(p_tenant, 'DRW') group by r.currency
  union all select 'TAD', sum(r.amount), r.currency, count(*), count(*) filter (where r.amount is null) from part r where r.code = 'TAD' and r.part = 'LINE' and public.fn_module_on(p_tenant, 'TAD') group by r.currency
  union all select 'OVERDUE', null, null, count(*), 0 from late
  union all select 'OVERDUE', sum(l.amount), l.currency, count(*), 0 from late l where l.amount is not null group by l.currency
  union all select 'PENALTIES', sum(q.amount), q.currency, count(*), count(*) filter (where q.amount is null) from cst.finding q where q.tenant_id = p_tenant and q.kind = 'VIOLATION' and q.removed_at is null and q.found_on between p_from and p_to group by q.currency
  union all select 'AGREEMENT_SAVINGS', sum(a.saved), a.currency, count(*), count(*) filter (where a.saved is null) from cst.fn_agreement_lines(p_tenant, p_from, p_to) a group by a.currency
  union all select 'PORT_COSTS', sum(c.amount), c.currency, count(*), 0 from cost c group by c.currency
  union all select 'VARIANCE', round(100 * (f.customs - f.estimate) / nullif(f.estimate, 0), 1), null, f.n, 0 from fig f $$;

create function cst.fn_report_days(p_from date, p_to date) returns void language plpgsql immutable set search_path to '' as $$
begin
  if p_from is null or p_to is null then raise exception 'Enter the first and the last day'; end if;
  if p_to < p_from then raise exception 'The last day is before the first day'; end if;
  if p_to - p_from > 1100 then raise exception 'A report covers three years at most'; end if;
end $$;

create function public.fn_key_figures(p_from date, p_to date) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_t uuid;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_trace_tenant();
  if not public.fn_module_on(v_t, 'CST') then raise exception 'Customs is switched off for this organization. The Logistics Manager can switch it on in Settings.'; end if;
  perform cst.fn_report_days(p_from, p_to);
  return (with f as materialized (select * from cst.fn_key_figures(v_t, p_from, p_to)), r as (select * from cst.fn_egp_rates(v_t, (select array_agg(distinct f.currency) from f), least(p_to, public.fn_today()))),
      -- in EGP where a rate is approved, else on a line of its own
      e as (select f.kind, case when r.rate is null then f.currency else 'EGP' end as currency, sum(round(f.amount * coalesce(r.rate, 1), case when f.currency is null then 1 else 2 end)) as amount, sum(f.n) as n, sum(f.unknown) as unknown from f left join r on r.currency = f.currency group by 1, 2)
    select coalesce(jsonb_agg(to_jsonb(e) order by e.kind, e.currency is not null, e.currency <> 'EGP', e.currency), '[]') from e);
end $$;

-- 3. The reports. Each row is a list in the order of its columns (src/features/customsReports/lib/reports.ts) ---------------------------------------------

-- lists of papers and days
create function cst.fn_report_lists(p_tenant uuid, p_code text, p_from date, p_to date) returns setof jsonb language plpgsql stable set search_path to '' as $$
declare v_off uuid[] := coalesce(public.fn_my_modules_off(), '{}');
begin
  if p_code in ('DAILY_IMPORT', 'DAILY_EXPORT') then
    return query select jsonb_build_array(coalesce(d.lodged_at, d.created_at)::date, d.declaration_no, s.reference, d.regime, d.customs_office, (select coalesce(o.trade_name_en, o.legal_name_en, o.org_uid::text) from core.organizations o where o.org_uid = d.broker_org_uid), d.status, count(l.id), sum(l.customs_value), d.currency)
      from cst.declaration d left join public.shipments s on s.id = d.shipment_id left join cst.declaration_line l on l.declaration_id = d.id
      where d.tenant_id = p_tenant and d.direction = case p_code when 'DAILY_IMPORT' then 'IMPORT' else 'EXPORT' end and d.status <> 'CANCELLED' and coalesce(d.lodged_at, d.created_at)::date between p_from and p_to and (s.id is null or s.module_id <> all (v_off))
      group by d.id, s.reference order by coalesce(d.lodged_at, d.created_at)::date desc, d.declaration_no;
  elsif p_code = 'SHIPMENT_AGE' then
    return query select jsonb_build_array(s.reference, m.code::text, s.status::text, s.created_at::date, public.fn_today() - s.created_at::date, (select min(u.arrived_on) from ops.consignment_unit u where u.shipment_id = s.id),
        (select v.evt_name from ops.milestone e join md.evt v on v.evt_code = e.event_code where e.shipment_id = s.id and e.actual_at is not null order by e.actual_at desc, e.event_code limit 1))
      from public.shipments s join public.modules m on m.id = s.module_id where s.tenant_id = p_tenant and not s.is_request and not s.is_test and s.status::text not in ('CANCELLED', 'COMPLETED') and s.module_id <> all (v_off) order by s.created_at, s.reference;
  elsif p_code = 'INSPECTION_AGE' then
    return query select q.r from (select public.fn_today() - i.happened_on as age, jsonb_build_array(s.reference, coalesce(i.authority, 'CUSTOMS'), i.reference, i.kind, i.result, i.happened_on, public.fn_today() - i.happened_on) as r
        from cst.inspection i join public.shipments s on s.id = i.shipment_id where i.tenant_id = p_tenant and i.removed_at is null and i.result = 'OPEN' and s.module_id <> all (v_off)
      union all select public.fn_today() - a.created_at::date, jsonb_build_array(s.reference, a.authority, null, 'AUTHORITY', coalesce(n.meaning, 'START'), a.created_at::date, public.fn_today() - a.created_at::date)
        from cst.authority_case a join public.shipments s on s.id = a.shipment_id cross join lateral cst.fn_case_now(a.id) n where a.tenant_id = p_tenant and a.back_on is null and coalesce(n.meaning, '') not in ('CLEAR', 'NOT_NEEDED', 'GONE') and s.module_id <> all (v_off)) q order by q.age desc, q.r::text;
  elsif p_code = 'MISSING_PAPERS' then
    return query select jsonb_build_array(s.reference, m.code::text, i.step, t.who, f.due_on, public.fn_today() - f.opened_at::date)
      from cst.customs_file f join public.shipments s on s.id = f.shipment_id join public.modules m on m.id = s.module_id join cst.customs_file_item i on i.file_id = f.id and i.status = 'OPEN' join cst.file_step t on t.code = i.step and t.stage = 'PREPARE'
      where f.tenant_id = p_tenant and f.closed_at is null and not s.is_test and s.status::text <> 'CANCELLED' and s.module_id <> all (v_off) order by f.due_on nulls last, s.reference, t.sort;
  elsif p_code = 'ACID_UCR' then
    return query select q.r from (select s.created_at as at, jsonb_build_array(s.reference, 'ACID', a.acid_no, coalesce(a.status, case when x.id is null then 'MISSING' else 'EXEMPT' end), coalesce(a.approved_at, a.requested_at), a.valid_until) as r
        from public.shipments s join public.modules m on m.id = s.module_id and m.code::text = 'FIN' left join cst.acid a on a.shipment_id = s.id and a.tenant_id = p_tenant left join lateral (select e.id from cst.acid_exemption e where e.tenant_id = p_tenant and exists (select 1 from cst.declaration d where d.shipment_id = s.id and d.acid_exemption_id = e.id) limit 1) x on true
        where s.tenant_id = p_tenant and not s.is_request and not s.is_test and s.status::text not in ('CANCELLED', 'COMPLETED') and s.module_id <> all (v_off)
      union all select s.created_at, jsonb_build_array(s.reference, 'UCR', coalesce(u.last_no, (select max(d.ucr_no) from cst.declaration d where d.shipment_id = s.id)), coalesce(u.status, 'MISSING'), u.status_on, null)
        from public.shipments s join public.modules m on m.id = s.module_id and m.code::text = 'FOU' left join ops.shipment_ucrd u on u.shipment_id = s.id
        where s.tenant_id = p_tenant and not s.is_request and not s.is_test and s.status::text not in ('CANCELLED', 'COMPLETED') and s.module_id <> all (v_off)) q order by q.at desc, q.r::text;
  elsif p_code = 'DISPUTES' then
    return query select jsonb_build_array('DSP-' || lpad(q.case_no::text, 4, '0'), q.subject, q.about, q.stage, q.opened_on, public.fn_today() - q.opened_on, q.appeal_until, q.amount, q.currency)
      from cst.dispute q where q.tenant_id = p_tenant and q.removed_at is null and q.status = 'OPEN' order by q.amount desc nulls last, q.case_no;
  else
    return query select jsonb_build_array(q.title, q.kind, q.about, q.found_by, q.found_on, q.due_on, q.done_on, q.amount, q.currency)
      from cst.finding q where q.tenant_id = p_tenant and q.removed_at is null and (q.done_on is null or q.found_on between p_from and p_to) order by q.done_on is not null, q.due_on nulls last, q.title;
  end if;
end $$;

-- sums
create function cst.fn_report_sums(p_tenant uuid, p_code text, p_from date, p_to date) returns setof jsonb language plpgsql stable set search_path to '' as $$
begin
  if p_code in ('OFFICE_AGE', 'BROKER_AGE') then
    return query select jsonb_build_array(q.who, count(*), count(*) filter (where q.status = 'RELEASED'), round(avg(extract(epoch from q.released_at - q.lodged_at) / 86400) filter (where q.status = 'RELEASED' and q.released_at >= q.lodged_at), 1),
        count(*) filter (where q.status <> 'RELEASED'), round(avg(public.fn_today() - q.lodged_at::date) filter (where q.status <> 'RELEASED'), 1), max(public.fn_today() - q.lodged_at::date) filter (where q.status <> 'RELEASED'))
      from (select d.*, case p_code when 'OFFICE_AGE' then concat_ws(' · ', d.customs_office, (select u.unl_name from md.unl u where u.unl_code = d.customs_office)) else (select coalesce(o.trade_name_en, o.legal_name_en, o.org_uid::text) from core.organizations o where o.org_uid = d.broker_org_uid) end as who
        from cst.declaration d where d.tenant_id = p_tenant and d.status not in ('DRAFT', 'CANCELLED') and d.lodged_at is not null and (d.status <> 'RELEASED' or d.released_at::date between p_from and p_to)) q
      group by q.who order by count(*) desc, q.who;
  elsif p_code in ('DUTY_ITEM', 'DUTY_HS') then
    return query select jsonb_build_array(q.what, q.name, count(distinct q.id), sum(q.duty), sum(q.vat), sum(q.other), q.currency)
      from (select l.id, case p_code when 'DUTY_ITEM' then l.item_code else l.hs_code end as what, case p_code when 'DUTY_ITEM' then (select g.description from goods_services.goods_services g where g.organization_uid = core.tenant_org(p_tenant) and g.item_code = l.item_code) end as name, cst.fn_tax_currency(d) as currency,
          sum(t.v) filter (where t.tax_type = 'DUTY') as duty, sum(t.v) filter (where t.tax_type = 'VAT') as vat, sum(t.v) filter (where t.tax_type not in ('DUTY', 'VAT')) as other
        from cst.declaration d join cst.declaration_line l on l.declaration_id = d.id join lateral (select x.tax_type, x.paid_amount as v from cst.declaration_tax x where x.line_id = l.id and x.paid_amount is not null) t on true
        where d.tenant_id = p_tenant and d.direction = 'IMPORT' and d.status in ('PAID', 'RELEASED') and coalesce(d.paid_at, d.released_at)::date between p_from and p_to group by l.id, d.id) q
      group by q.what, q.name, q.currency order by sum(coalesce(q.duty, 0) + coalesce(q.vat, 0) + coalesce(q.other, 0)) desc, q.what;
  elsif p_code = 'REGIME_LIABILITY' then
    return query select jsonb_build_array(d.regime, count(distinct o.line_id), sum(o.suspended) filter (where o.component = 'DUTY'), sum(o.suspended) filter (where o.component = 'VAT'), sum(o.suspended) filter (where o.component not in ('DUTY', 'VAT')), sum(o.payable), cst.fn_tax_currency(d))
      from cst.fn_obligations(p_tenant) o join cst.declaration_line l on l.id = o.line_id join cst.declaration d on d.id = l.declaration_id where o.suspended > 0 or o.payable > 0 or o.suspended is null group by d.regime, cst.fn_tax_currency(d) order by sum(o.suspended) desc nulls last, d.regime;
  elsif p_code = 'EZ_COMPONENTS' then
    return query select jsonb_build_array(b.item_code, (select g.description from goods_services.goods_services g where g.organization_uid = core.tenant_org(p_tenant) and g.item_code = b.item_code), sum(b.opening), sum(b.received), sum(b.used), sum(b.released), sum(b.destroyed), sum(b.book),
        (select g.base_uom from goods_services.goods_services g where g.organization_uid = core.tenant_org(p_tenant) and g.item_code = b.item_code))
      from cst.fn_custody_ledger(p_tenant, 'ECONOMIC_ZONE', p_from, p_to) b group by b.item_code order by b.item_code;
  else
    return query select jsonb_build_array(a.agreement, count(*), count(*) filter (where a.proven), sum(a.value), sum(a.saved), count(*) filter (where a.saved is null), a.currency) from cst.fn_agreement_lines(p_tenant, p_from, p_to) a group by a.agreement, a.currency order by sum(a.value) desc, a.agreement;
  end if;
end $$;

create function public.fn_customs_report(p_code text, p_from date, p_to date) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_t uuid; v_rows jsonb;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_trace_tenant();
  if not public.fn_module_on(v_t, 'CST') then raise exception 'Customs is switched off for this organization. The Logistics Manager can switch it on in Settings.'; end if;
  perform cst.fn_report_days(p_from, p_to);
  if p_code in ('DAILY_IMPORT', 'DAILY_EXPORT', 'SHIPMENT_AGE', 'INSPECTION_AGE', 'MISSING_PAPERS', 'ACID_UCR', 'DISPUTES', 'FINDINGS') then
    select coalesce(jsonb_agg(r), '[]') into v_rows from (select r from cst.fn_report_lists(v_t, p_code, p_from, p_to) r limit 2001) q;
  elsif p_code in ('OFFICE_AGE', 'BROKER_AGE', 'DUTY_ITEM', 'DUTY_HS', 'REGIME_LIABILITY', 'EZ_COMPONENTS', 'AGREEMENTS') then
    if p_code = 'EZ_COMPONENTS' and not public.fn_module_on(v_t, 'EZN') then raise exception 'This module is switched off for this organization. The Logistics Manager can switch it on in Settings.'; end if;
    select coalesce(jsonb_agg(r), '[]') into v_rows from (select r from cst.fn_report_sums(v_t, p_code, p_from, p_to) r limit 2001) q;
  else
    raise exception 'This report was not found';
  end if;
  return jsonb_build_object('rows', case when jsonb_array_length(v_rows) > 2000 then v_rows - 2000 else v_rows end, 'more', jsonb_array_length(v_rows) > 2000);
end $$;

do $$
declare r record;
begin
  for r in select p.oid::regprocedure as f, n.nspname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname in ('fn_key_figures', 'fn_customs_report') or n.nspname = 'cst' and p.proname in ('fn_last_day_level', 'fn_egp_rates', 'fn_agreement_lines', 'fn_key_figures', 'fn_report_days', 'fn_report_lists', 'fn_report_sums') loop
    execute format('revoke all on function %s from public, anon, authenticated', r.f);
    if r.nspname = 'public' then execute format('grant execute on function %s to authenticated', r.f); end if;
  end loop;
end $$;

select public.fn_app_change_note('Customs', 'The CONTROL TOWER opens with KEY FIGURES: eighteen figures of customs for a period you choose, in EGP where an exchange rate is approved. A figure without its data says "Not available yet", never zero. CUSTOMS REPORTS is a new page in the menu REPORTS with twenty-two reports, each as PDF and Excel in Arabic and English. Last days are told 90, 60, 30, 15, 7 and 1 days before, each period with its name, and every week again while a last day has passed. A reminder never moves the last day itself.');
