-- Fiscal years, the yearly reconciliation of material, and settlements with customs (programme V6.0, sections 39 to 51).

-- 1. The fiscal year of an organization ---------------------------------------------------------------------------------------------------------
create table cst.fiscal_year (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  code text not null check (length(trim(code)) between 1 and 40),
  starts_on date not null,
  ends_on date not null,
  close_by date,
  responsible uuid references public.users (id),
  note text check (length(note) <= 2000),
  status text not null default 'OPEN' check (status in ('OPEN', 'CLOSED')),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, code),
  check (ends_on > starts_on and ends_on < starts_on + 732),
  check (close_by >= ends_on)
);
comment on table cst.fiscal_year is '[Fiscal years|Customs|code|code,starts_on,ends_on,close_by,status] The fiscal years of an organization, also ones that do not begin in January. Deadlines of customs stay where they are, whatever the year says.';
create index ix_fiscal_year_responsible on cst.fiscal_year (responsible);

create table cst.fiscal_period (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references core.organizations (organization_id),
  year_id uuid not null references cst.fiscal_year (id) on delete cascade,
  kind text not null check (kind in ('MONTH', 'CUSTOMS', 'ADJUSTMENT')),
  starts_on date not null,
  ends_on date not null,
  close_by date,
  locked_at timestamptz,
  locked_by uuid,
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on),
  check (close_by >= ends_on),
  unique (year_id, kind, starts_on)
);
comment on table cst.fiscal_period is '[Periods of a fiscal year|Customs|kind|kind,starts_on,ends_on,close_by,locked_at] Accounting periods, periods of reports to customs, and adjustment periods. Production cannot be written into a closed accounting period, unless an adjustment period for these days is open.';
create index ix_fiscal_period_tenant on cst.fiscal_period (tenant_id, starts_on);

create table cst.fiscal_event (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references core.organizations (organization_id),
  year_id uuid not null references cst.fiscal_year (id) on delete cascade,
  what text not null check (what in ('PERIOD_CLOSED', 'PERIOD_REOPENED', 'YEAR_CLOSED', 'YEAR_REOPENED')),
  kind text,
  starts_on date,
  note text check (length(note) <= 2000),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
comment on table cst.fiscal_event is '[Closing and reopening of fiscal periods|Customs|what|what,kind,starts_on,note] Who closed or reopened a period or a year, when and why.';
create index ix_fiscal_event_year on cst.fiscal_event (year_id);
create index ix_fiscal_event_tenant on cst.fiscal_event (tenant_id);

-- a day is closed when its year is closed, or its accounting period is closed and no adjustment period is open for it
create function cst.fn_day_closed(p_tenant uuid, p_day date) returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from cst.fiscal_year y where y.tenant_id = p_tenant and p_day between y.starts_on and y.ends_on and (y.status = 'CLOSED'
    or exists (select 1 from cst.fiscal_period p where p.year_id = y.id and p.kind = 'MONTH' and p.locked_at is not null and p_day between p.starts_on and p.ends_on)
      and not exists (select 1 from cst.fiscal_period p where p.year_id = y.id and p.kind = 'ADJUSTMENT' and p.locked_at is null and p_day between p.starts_on and p.ends_on)))
$$;
create function cst.trg_period_open() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_day date := (to_jsonb(new) ->> tg_argv[0])::date;
begin
  if v_day is not null and cst.fn_day_closed(new.tenant_id, v_day) then raise exception 'The period of % is closed. Reopen it first, with a reason.', v_day using errcode = '23514'; end if;
  return new;
end $$;
revoke all on function cst.trg_period_open() from public, anon, authenticated;
create trigger trg_05_period_open before insert on cst.making_move for each row execute function cst.trg_period_open('moved_on');
create trigger trg_05_period_open before insert on cst.zone_move for each row execute function cst.trg_period_open('moved_on');
create trigger trg_05_period_open before insert or update of finished_on, produced, status on cst.making_order for each row execute function cst.trg_period_open('finished_on');
create trigger trg_05_period_open before insert or update of finished_on, produced, status on cst.zone_order for each row execute function cst.trg_period_open('finished_on');

-- 2. The rule of the monthly charge ---------------------------------------------------------------------------------------------------------------
create table cst.charge_rule (
  id bigint generated always as identity primary key,
  tenant_id uuid references core.organizations (organization_id),
  regime text not null default 'ANY' check (regime in ('ANY', 'HOME_USE', 'TEMP_ADMISSION', 'TEMP_IMPORT', 'FREE_ZONE', 'ECONOMIC_ZONE', 'DRAWBACK', 'QIZ')),
  month_pct numeric(9,4) not null check (month_pct between 0 and 100),
  part_month text not null default 'FULL' check (part_month in ('FULL', 'NONE', 'DAYS')),
  starts_at text not null default 'REGISTERED' check (starts_at in ('REGISTERED', 'RELEASED', 'DUE')),
  vat_pct numeric(9,4) check (vat_pct between 0 and 100),
  basis text not null check (length(trim(basis)) between 1 and 1000),
  source_id uuid references cst.reg_source (id),
  valid_from date not null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  unique nulls not distinct (tenant_id, regime, valid_from)
);
comment on table cst.charge_rule is '[Rules of the monthly charge|Customs|regime|regime,month_pct,part_month,starts_at,vat_pct,valid_from] The additional charge of customs for each month: its rate, from which day it counts, what a part of a month counts, and the VAT on it. Without an organization: the rule for all. A new rule starts on a day, the old one stays.';
create index ix_charge_rule_source on cst.charge_rule (source_id);

with s as (insert into cst.reg_source (module, jurisdiction, authority, regulation, article, says, url, evidence, note)
  select 'CST', 'EG', 'Egyptian Customs Authority', 'Customs Law 207 of 2020', '1, 33', 'Additional duty: 1.5 % of the unpaid customs duty for each month or part of a month, from the day it is due until it is paid. For materials under temporary admission that are used otherwise it counts from the day they entered the country.',
    'https://eg.andersen.com/wp-content/uploads/2025/09/Law-207-of-2020.pdf', 'SECONDARY', 'English translation by a law firm; compare with the Official Gazette. The app counts from the registration of the import declaration: confirm this with customs before it is used in an official paper.'
  where exists (select 1 from md.cnt where cnt_code = 'EG') returning id)
insert into cst.charge_rule (tenant_id, regime, month_pct, part_month, starts_at, basis, source_id, valid_from, created_by)
  select null, 'ANY', 1.5, 'FULL', 'REGISTERED', 'Customs Law 207 of 2020, articles 1 and 33: 1.5 % of the unpaid duty for each month or part of a month. Counted from the registration of the import declaration.', (select id from s), date '2020-11-12', null;

create function cst.fn_charge_rule(p_tenant uuid, p_regime text, p_day date) returns cst.charge_rule language sql stable set search_path = '' as $$
  select r from cst.charge_rule r where (r.tenant_id = p_tenant or r.tenant_id is null) and r.regime in ('ANY', p_regime) and r.valid_from <= p_day
  order by r.tenant_id is null, r.regime = 'ANY', r.valid_from desc limit 1
$$;

-- how many months lie between two days; part of a month: a full one, none, or its days
create function cst.fn_months(p_from date, p_until date, p_part text) returns numeric language plpgsql immutable set search_path = '' as $$
declare v_whole integer; v_at date; v_next date;
begin
  if p_from is null or p_until is null then return null; end if;
  if p_until <= p_from then return 0; end if;
  v_whole := (extract(year from p_until)::integer - extract(year from p_from)::integer) * 12 + extract(month from p_until)::integer - extract(month from p_from)::integer;
  if (p_from + make_interval(months => v_whole))::date > p_until then v_whole := v_whole - 1; end if;
  v_at := (p_from + make_interval(months => v_whole))::date; v_next := (p_from + make_interval(months => v_whole + 1))::date;
  if v_at = p_until or p_part = 'NONE' then return v_whole; end if;
  return v_whole + case p_part when 'DAYS' then round((p_until - v_at)::numeric / (v_next - v_at), 10) else 1 end;
end $$;

-- 3. The yearly reconciliation ------------------------------------------------------------------------------------------------------------------
create table cst.yearly_report (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  year_id uuid not null references cst.fiscal_year (id),
  version integer not null default 1,
  status text not null default 'CURRENT' check (status in ('CURRENT', 'REPLACED')),
  head jsonb not null default '{}',
  lots jsonb not null default '[]',
  note text check (length(note) <= 2000),
  prepared_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  unique (year_id, version)
);
comment on table cst.yearly_report is '[Yearly reports to customs|Customs|version|version,status,note,created_at] The yearly reconciliation of material as it was on the day it was prepared. A correction is a new version; the old one stays.';
create unique index ux_yearly_report_current on cst.yearly_report (year_id) where status = 'CURRENT';
create index ix_yearly_report_tenant on cst.yearly_report (tenant_id);

create table cst.yearly_line (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references core.organizations (organization_id),
  report_id uuid not null references cst.yearly_report (id) on delete cascade,
  site_code text, product text not null, material text not null, stage text, lot_no text, uom text,
  regime text not null, treatment text not null check (treatment in ('INFORMATION', 'OVERCLAIM', 'DUTY_DUE')),
  line_id uuid references cst.declaration_line (id),
  norm_ids uuid[] not null default '{}',
  produced numeric(28,10), opening numeric(28,10), issued numeric(28,10), added numeric(28,10), returned numeric(28,10), content numeric(28,10), closing numeric(28,10),
  scrap numeric(28,10), waste numeric(28,10), loss numeric(28,10), by_product numeric(28,10), other_out numeric(28,10), unexplained numeric(28,10),
  standard numeric(28,10), submitted numeric(28,10), accepted numeric(28,10), actual numeric(28,10), excess numeric(28,10),
  duty numeric(18,2), vat numeric(18,2), currency text,
  flags text[] not null default '{}'
);
comment on table cst.yearly_line is '[Lines of yearly reports to customs|Customs|material|product,material,lot_no,regime,accepted,actual,excess,duty] One product, material, stage and lot in a yearly report: what came in, what was used, what the authority accepts, and the duty on what is too much.';
create index ix_yearly_line_report on cst.yearly_line (report_id);
create index ix_yearly_line_tenant on cst.yearly_line (tenant_id);
create index ix_yearly_line_line on cst.yearly_line (line_id);

create table cst.yearly_step (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references core.organizations (organization_id),
  report_id uuid not null references cst.yearly_report (id) on delete cascade,
  step text not null check (step in ('INVESTIGATION', 'PRODUCTION_REVIEW', 'INVENTORY_REVIEW', 'ICA_EVIDENCE', 'CUSTOMS_REVIEW', 'FINANCE_REVIEW', 'APPROVAL', 'SUBMITTED', 'ACKNOWLEDGED', 'EXAMINED', 'EVIDENCE_GIVEN', 'ASSESSED', 'GUARANTEE_ADJUSTED', 'FINANCE_ACKNOWLEDGED', 'POSTING_CHECKED', 'CUSTOMS_CLOSED')),
  done_on date not null,
  reference text check (length(reference) <= 200),
  note text check (length(note) <= 2000),
  undone_why text check (length(undone_why) <= 2000),
  undone_by uuid,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
comment on table cst.yearly_step is '[Steps of yearly reports to customs|Customs|step|step,done_on,reference,note] The reviews of a yearly report, its approval, and what customs and Finance did with it. Each is its own status: an approval inside the organization says nothing about customs.';
create unique index ux_yearly_step on cst.yearly_step (report_id, step) where undone_why is null and step <> 'EVIDENCE_GIVEN';
create index ix_yearly_step_tenant on cst.yearly_step (tenant_id);

-- the regime of a lot in the words of the declarations
create function cst.fn_lot_regime(p_regime text) returns text language sql immutable set search_path = '' as $$
  select case p_regime when 'TEMPORARY_ADMISSION' then 'TEMP_ADMISSION' when 'DRAWBACK' then 'DRAWBACK' when 'FREE_ZONE' then 'FREE_ZONE' when 'ECONOMIC_ZONE' then 'ECONOMIC_ZONE' else 'HOME_USE' end
$$;

/* The reconciliation of some days. Each finished order uses the figures that were accepted on the day it was finished, never the newest ones. What is too much is counted per factory, product, material and regime,
   so too little of one never pays for too much of another, and it is shared out over the lots by what each gave. */
create function cst.fn_year_rows(p_tenant uuid, p_from date, p_to date)
returns table (site_code text, product text, material text, stage text, lot_no text, uom text, regime text, treatment text, line_id uuid, norm_ids uuid[], produced numeric, opening numeric, issued numeric, added numeric, returned numeric, content numeric, closing numeric,
  scrap numeric, waste numeric, loss numeric, by_product numeric, other_out numeric, unexplained numeric, standard numeric, submitted numeric, accepted numeric, actual numeric, excess numeric, duty numeric, vat numeric, currency text, flags text[])
language plpgsql stable set search_path = '' as $$
declare v_co text := core.tenant_org(p_tenant);
begin
  return query
  with o as (select m.*, coalesce(m.finished_on <= p_to, false) as done from cst.fn_made(p_tenant) m where m.started_on <= p_to and (m.finished_on is null or m.finished_on >= p_from)),
    fig as (select o.order_id, y.layer, l.item_code as mat, sum(q.gross) as gross from o cross join (values ('STANDARD'), ('SUBMITTED'), ('ACCEPTED')) y (layer) join cst.norm n on n.id = cst.fn_norm_at(p_tenant, y.layer, o.item_code, o.site_code, o.finished_on)
      join cst.norm_line l on l.norm_id = n.id cross join lateral cst.fn_norm_need(v_co, l, n.basis_qty, o.produced) q where o.done group by 1, 2, 3),
    -- what an accepted material needed although none of it was written down is kept too, as a row without a lot
    mass as (select b.* from cst.fn_mass_rows(p_tenant, p_from, p_to) b
      union all select f.order_id, f.mat, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, null from (select distinct fig.order_id, fig.mat from fig where fig.layer = 'ACCEPTED') f where not exists (select 1 from cst.fn_mass_rows(p_tenant, p_from, p_to) b where b.order_id = f.order_id and b.item_code = f.mat)),
    r as (select b.*, o.done, o.produced as made, o.site_code as site, o.item_code as prod, case when o.done then cst.fn_norm_at(p_tenant, 'ACCEPTED', o.item_code, o.site_code, o.finished_on) end as norm_id,
        case when o.done then b.opening + b.issued + b.added - b.returned - b.closing else 0 end as used from mass b join o on o.order_id = b.order_id),
    s as (select r.*, case when sum(r.used) over w > 0 then r.used / sum(r.used) over w when row_number() over (w order by r.lot_no nulls first, r.stage) = 1 then 1 else 0 end as share from r window w as (partition by r.order_id, r.item_code)),
    a as (select s.*, f1.gross * s.share as std, f2.gross * s.share as sub, f3.gross * s.share as acc, g.customs_regime, g.declaration_line_id as dline from s
      left join fig f1 on f1.order_id = s.order_id and f1.mat = s.item_code and f1.layer = 'STANDARD' left join fig f2 on f2.order_id = s.order_id and f2.mat = s.item_code and f2.layer = 'SUBMITTED'
      left join fig f3 on f3.order_id = s.order_id and f3.mat = s.item_code and f3.layer = 'ACCEPTED' left join goods_services.lot g on g.organization_uid = v_co and g.item_code = s.item_code and g.lot_no = s.lot_no),
    k as (select a.site, a.prod, a.item_code as mat, a.stage as stg, a.lot_no as lot, cst.fn_lot_regime(a.customs_regime::text) as reg, a.dline, coalesce(array_agg(distinct a.norm_id) filter (where a.norm_id is not null), '{}') as norms,
        coalesce(sum(a.made) filter (where a.done), 0) as made, sum(a.opening) as opening, sum(a.issued) as issued, sum(a.added) as added, sum(a.returned) as returned, sum(a.content) as content, sum(a.closing) as closing, sum(a.scrap) as scrap, sum(a.waste) as waste,
        sum(a.loss) as loss, sum(a.by_product) as by_product, sum(a.other_out) as other_out, sum(a.unexplained) as unexplained, sum(a.std) as std, sum(a.sub) as sub, sum(a.acc) as acc, sum(a.used) as used,
        coalesce(bool_or(a.done and a.norm_id is null and a.used > 0), false) as no_norm, coalesce(bool_or(a.done and a.norm_id is not null and a.acc is null and a.used > 0), false) as not_in from a group by 1, 2, 3, 4, 5, 6, 7),
    t as (select k.*, case when bool_or(k.no_norm) over w then null else greatest(0, sum(k.used) over w - coalesce(sum(k.acc) over w, 0)) end as too_much, sum(k.used) over w as all_used from k window w as (partition by k.site, k.prod, k.mat, k.reg)),
    e as (select t.*, case when t.all_used > 0 then round(t.too_much * t.used / t.all_used, 10) when t.too_much is not null then 0 end as over from t),
    -- duty and VAT of the whole import line, in the currency of customs, and how much of it came into stock
    tax as (select b.line_id, max(b.assessed) filter (where b.component = 'DUTY') as duty, max(b.assessed) filter (where b.component = 'VAT') as vat from cst.fn_obligations(p_tenant) b where b.component in ('DUTY', 'VAT') group by 1),
    came as (select l.declaration_line_id, sum(l.qty) as qty from goods_services.lot l where l.organization_uid = v_co and l.declaration_line_id is not null group by 1)
  select e.site, e.prod, e.mat, e.stg, e.lot, i.base_uom::text, e.reg, case when e.dline is null or e.reg = 'HOME_USE' then 'INFORMATION' when e.reg = 'DRAWBACK' then 'OVERCLAIM' else 'DUTY_DUE' end, e.dline, e.norms,
    e.made, e.opening, e.issued, e.added, e.returned, e.content, e.closing, e.scrap, e.waste, e.loss, e.by_product, e.other_out, e.unexplained, round(e.std, 10), round(e.sub, 10), round(e.acc, 10), e.used, e.over,
    case when e.dline is not null and e.reg <> 'HOME_USE' then round(x.duty * e.over / nullif(c.qty, 0), 2) end, case when e.dline is not null and e.reg <> 'HOME_USE' then round(x.vat * e.over / nullif(c.qty, 0), 2) end, d.tax_currency::text,
    array_remove(array[case when e.no_norm then 'NO_ACCEPTANCE' end, case when e.not_in then 'NOT_IN_ACCEPTANCE' end, case when e.over > 0 then 'OVER_ACCEPTED' end, case when coalesce(e.unexplained, 0) <> 0 then 'NOT_EXPLAINED' end,
      case when e.reg <> 'HOME_USE' and e.dline is null then 'NO_DECLARATION' end, case when e.over > 0 and e.dline is not null and e.reg <> 'HOME_USE' and x.duty is null then 'NO_DUTY' end], null)
  from e left join goods_services.goods_services i on i.organization_uid = v_co and i.item_code = e.mat left join tax x on x.line_id = e.dline left join came c on c.declaration_line_id = e.dline
    left join cst.declaration_line l on l.id = e.dline left join cst.declaration d on d.id = l.declaration_id
  order by e.prod, e.mat, e.reg, e.lot, e.stg;
end $$;

-- the lots under a regime that were used in these days: imported, used, exported, released, what is left
create function cst.fn_year_lots(p_tenant uuid, p_from date, p_to date) returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('item_code', b.item_code, 'lot_no', b.lot_no, 'regime', cst.fn_lot_regime(b.customs_regime::text), 'declaration_no', d.declaration_no, 'line_no', l.line_no, 'registered_on', d.lodged_at::date, 'hs_code', l.hs_code, 'origin', b.origin_country,
      'pof', (select u.unl_name from md.unl u where u.unl_code = d.customs_office), 'pod', (select u.unl_name from md.unl u where u.unl_code = d.discharge_place), 'uom', g.base_uom, 'received', b.received_qty,
      'exported', coalesce(x.qty, 0), 'released', coalesce(r.qty, 0), 'balance', b.balance_qty) order by d.lodged_at, b.item_code, b.lot_no), '[]')
  from goods_services.custody_balance b left join cst.declaration_line l on l.id = b.declaration_line_id left join cst.declaration d on d.id = l.declaration_id
    left join goods_services.goods_services g on g.organization_uid = b.organization_uid and g.item_code = b.item_code
    left join lateral (select sum(a.qty) as qty from goods_services.export_consumption_alloc a join goods_services.export_consumption c on c.organization_uid = a.organization_uid and c.consumption_id = a.consumption_id where a.organization_uid = b.organization_uid and a.input_item = b.item_code and a.input_lot = b.lot_no and c.as_of between p_from and p_to) x on true
    left join lateral (select sum(case when z.kind = 'RELEASE' then z.qty else -z.qty end) as qty from goods_services.custody_release z where z.organization_uid = b.organization_uid and z.item_code = b.item_code and z.lot_no = b.lot_no and z.released_on between p_from and p_to) r on true
  where b.organization_uid = core.tenant_org(p_tenant) and cst.fn_lot_regime(b.customs_regime::text) <> 'HOME_USE' and coalesce(d.lodged_at::date, p_from) <= p_to and (b.balance_qty <> 0 or x.qty is not null or r.qty is not null or d.lodged_at::date >= p_from)
$$;

-- 4. Settlements with customs, one import line each ---------------------------------------------------------------------------------------------
create table cst.settlement (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  settlement_no text not null check (length(trim(settlement_no)) between 1 and 60),
  line_id uuid not null references cst.declaration_line (id),
  year_id uuid references cst.fiscal_year (id),
  report_id uuid references cst.yearly_report (id),
  product text,
  qty numeric(28,10) check (qty > 0),
  uom text,
  cause text not null check (length(trim(cause)) between 1 and 1000),
  principal numeric(18,2) not null default 0 check (principal >= 0),
  vat_on_duty numeric(18,2) not null default 0 check (vat_on_duty >= 0),
  other_duty numeric(18,2) not null default 0 check (other_duty >= 0),
  currency text not null,
  rule_id bigint not null references cst.charge_rule (id),
  counts_from date not null,
  counts_until date,
  found_on date,
  required_on date not null,
  due_on date,
  internal text not null default 'DRAFT' check (internal in ('DRAFT', 'REVIEWED', 'APPROVED', 'WITHDRAWN')),
  customs text not null default 'NOT_SENT' check (customs in ('NOT_SENT', 'SUBMITTED', 'ASSESSED', 'ACCEPTED', 'DISPUTED', 'CLOSED')),
  submitted_on date,
  assessed_on date,
  assessment_no text check (length(assessment_no) <= 100),
  authorised_at timestamptz,
  authorised_by uuid,
  finance_at timestamptz,
  finance_by uuid,
  prepared_by uuid default auth.uid(),
  approved_by uuid,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, settlement_no),
  check (principal + vat_on_duty + other_duty > 0),
  check (counts_until >= counts_from),
  check (customs = 'NOT_SENT' or internal = 'APPROVED')
);
comment on table cst.settlement is '[Settlements with customs|Customs|settlement_no|settlement_no,principal,currency,internal,customs] What has to be settled with customs on one line of one import declaration: the duty itself, the charge for each month since the declaration was registered, and the VAT on that charge, each an amount of its own. What the organization, customs, the bank and Finance did are separate statuses.';
create unique index ux_settlement_year_line on cst.settlement (year_id, line_id, product) nulls not distinct where year_id is not null and internal <> 'WITHDRAWN';
create index ix_settlement_line on cst.settlement (line_id);
create index ix_settlement_report on cst.settlement (report_id);
create index ix_settlement_rule on cst.settlement (rule_id);

create table cst.settlement_amount (
  settlement_id uuid not null references cst.settlement (id) on delete cascade,
  tenant_id uuid not null references core.organizations (organization_id),
  stage text not null check (stage in ('CALCULATED', 'SUBMITTED', 'ASSESSED')),
  code text not null check (code in ('DUTY_PRINCIPAL_DUE', 'ADDITIONAL_CUSTOMS_CHARGE', 'VAT_ON_ADDITIONAL_CUSTOMS_CHARGE', 'OTHER_DUTY_ADJUSTMENT', 'OTHER_VAT_ADJUSTMENT')),
  amount numeric(18,2) not null check (amount >= 0),
  as_of date not null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (settlement_id, stage, code)
);
comment on table cst.settlement_amount is '[Amounts of settlements with customs|Customs|code|stage,code,amount,as_of] The amounts of a settlement as they were calculated, sent and assessed. None replaces another.';
create index ix_settlement_amount_tenant on cst.settlement_amount (tenant_id);

create table cst.settlement_payment (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references core.organizations (organization_id),
  settlement_id uuid not null references cst.settlement (id) on delete cascade,
  paid_on date not null,
  receipt text not null check (length(trim(receipt)) between 1 and 100),
  duty numeric(18,2) not null default 0 check (duty >= 0),
  charge numeric(18,2) not null default 0 check (charge >= 0),
  vat numeric(18,2) not null default 0 check (vat >= 0),
  other_duty numeric(18,2) not null default 0 check (other_duty >= 0),
  other_vat numeric(18,2) not null default 0 check (other_vat >= 0),
  undone_why text check (length(undone_why) <= 2000),
  undone_by uuid,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check (duty + charge + vat + other_duty + other_vat > 0)
);
comment on table cst.settlement_payment is '[Payments of settlements with customs|Customs|receipt|paid_on,receipt,duty,charge,vat] What was paid on a settlement, each part apart. Duty that is paid stops bearing the monthly charge on that day; the rest goes on from the first day.';
create unique index ux_settlement_payment_receipt on cst.settlement_payment (settlement_id, upper(trim(receipt))) where undone_why is null;
create index ix_settlement_payment_tenant on cst.settlement_payment (tenant_id);

create table cst.settlement_event (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references core.organizations (organization_id),
  settlement_id uuid not null references cst.settlement (id) on delete cascade,
  action text not null,
  happened_on date not null,
  reference text check (length(reference) <= 200),
  note text check (length(note) <= 2000),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
comment on table cst.settlement_event is '[Steps of settlements with customs|Customs|action|action,happened_on,reference,note] Every step of a settlement: who did what, when, with which paper.';
create index ix_settlement_event_settlement on cst.settlement_event (settlement_id);
create index ix_settlement_event_tenant on cst.settlement_event (tenant_id);

do $$
declare t text;
begin
  foreach t in array array['fiscal_year', 'fiscal_period', 'fiscal_event', 'charge_rule', 'yearly_report', 'yearly_line', 'yearly_step', 'settlement', 'settlement_amount', 'settlement_payment', 'settlement_event'] loop
    execute format('alter table cst.%I enable row level security', t);
    execute format('revoke all on cst.%I from public, anon, authenticated', t);
    execute format('grant select on cst.%I to authenticated', t);
    execute format('create policy tenant_read on cst.%I for select to authenticated using (%s(select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), ''{}''::uuid[])))', t, case when t = 'charge_rule' then 'tenant_id is null or ' else '' end);
    execute format('create policy "managers: read" on cst.%I as restrictive for select to authenticated using ((select public.fn_is_manager()))', t);
    execute format('create policy "modules of the person" on cst.%I as restrictive for select to authenticated using (not (select public.fn_my_module_off(''CST'')))', t);
    perform audit.fn_attach(format('cst.%I', t)::regclass, '{}');
  end loop;
end $$;
create trigger trg_10_append_only before update or delete on cst.charge_rule for each row execute function goods_services.guard_append_only();

-- 5. The arithmetic of a settlement ---------------------------------------------------------------------------------------------------------------
/* Simple, never on top of itself: each part of the duty bears the monthly rate from the first day until the day it was paid, what is left until the last day. The VAT is taken once, of the whole charge. */
create function cst.fn_settlement_calc(p_id uuid, p_until date default null) returns jsonb language plpgsql stable set search_path = '' as $$
declare s cst.settlement; r cst.charge_rule; v_until date; v_vat numeric; v_from text := 'RULE'; v_parts jsonb; v_charge numeric; v_vat_sum numeric; v_left numeric;
begin
  select * into s from cst.settlement where id = p_id;
  select * into r from cst.charge_rule where id = s.rule_id;
  v_until := coalesce(p_until, s.counts_until, current_date); v_vat := r.vat_pct;
  -- no rate in the rule: the one that customs used on this very line
  if v_vat is null then v_from := 'DECLARATION'; select max(t.rate_pct) into v_vat from cst.declaration_tax t where t.line_id = s.line_id and t.tax_type = 'VAT'; end if;
  select s.principal - coalesce(sum(p.duty), 0) into v_left from cst.settlement_payment p where p.settlement_id = s.id and p.undone_why is null and p.paid_on <= v_until;
  select coalesce(jsonb_agg(jsonb_build_object('amount', x.amount, 'from', s.counts_from, 'until', x.until, 'months', x.months, 'charge', round(x.amount * r.month_pct / 100 * x.months, 2), 'paid', x.paid) order by x.until, x.paid desc), '[]') into v_parts
  from (select y.*, cst.fn_months(s.counts_from, y.until, r.part_month) as months from (select sum(p.duty) as amount, p.paid_on as until, true as paid from cst.settlement_payment p where p.settlement_id = s.id and p.undone_why is null and p.duty > 0 and p.paid_on <= v_until group by p.paid_on
    union all select v_left, v_until, false where v_left > 0) y) x;
  select coalesce(sum((z ->> 'charge')::numeric), 0) into v_charge from jsonb_array_elements(v_parts) z;
  v_vat_sum := case when v_charge = 0 then 0 else round(v_charge * v_vat / 100, 2) end;
  return jsonb_build_object('from', s.counts_from, 'until', v_until, 'month_pct', r.month_pct, 'part_month', r.part_month, 'parts', v_parts, 'charge', v_charge, 'vat_pct', v_vat, 'vat_from', v_from, 'vat', v_vat_sum,
    'additional', v_charge + v_vat_sum, 'total', s.principal + v_charge + v_vat_sum + s.other_duty + s.vat_on_duty);
end $$;

-- the five amounts of a settlement: as assessed by customs, else as calculated
create function cst.fn_settlement_sums(p_id uuid) returns table (code text, amount numeric, paid numeric, assessed boolean) language sql stable set search_path = '' as $$
  with s as (select x.*, cst.fn_settlement_calc(x.id) as c, exists (select 1 from cst.settlement_amount a where a.settlement_id = x.id and a.stage = 'ASSESSED') as said from cst.settlement x where x.id = p_id),
    p as (select coalesce(sum(p.duty), 0) as duty, coalesce(sum(p.charge), 0) as charge, coalesce(sum(p.vat), 0) as vat, coalesce(sum(p.other_duty), 0) as other_duty, coalesce(sum(p.other_vat), 0) as other_vat from cst.settlement_payment p where p.settlement_id = p_id and p.undone_why is null)
  select v.code, case when s.said then coalesce((select a.amount from cst.settlement_amount a where a.settlement_id = s.id and a.stage = 'ASSESSED' and a.code = v.code), 0) else v.amount end, v.paid, s.said
  from s cross join p cross join lateral (values ('DUTY_PRINCIPAL_DUE', s.principal, p.duty), ('ADDITIONAL_CUSTOMS_CHARGE', (s.c ->> 'charge')::numeric, p.charge), ('VAT_ON_ADDITIONAL_CUSTOMS_CHARGE', (s.c ->> 'vat')::numeric, p.vat),
    ('OTHER_DUTY_ADJUSTMENT', s.other_duty, p.other_duty), ('OTHER_VAT_ADJUSTMENT', s.vat_on_duty, p.other_vat)) v (code, amount, paid)
$$;
create function cst.fn_settlement_paid(p_id uuid) returns text language sql stable set search_path = '' as $$
  select case when bool_and(x.assessed) and sum(x.amount) = sum(x.paid) then 'PAID' when sum(x.paid) > 0 then 'PARTLY_PAID' else 'NOT_PAID' end from cst.fn_settlement_sums(p_id) x
$$;
create function cst.fn_settlement_note(p_id uuid, p_action text, p_day date, p_ref text, p_note text) returns void language sql set search_path = '' as $$
  insert into cst.settlement_event (tenant_id, settlement_id, action, happened_on, reference, note) select s.tenant_id, s.id, p_action, coalesce(p_day, current_date), left(nullif(trim(p_ref), ''), 200), left(nullif(trim(p_note), ''), 2000) from cst.settlement s where s.id = p_id
$$;
create function cst.fn_settlement_keep(p_id uuid, p_stage text, p_amounts jsonb, p_day date) returns void language plpgsql set search_path = '' as $$
begin
  delete from cst.settlement_amount where settlement_id = p_id and stage = p_stage;
  insert into cst.settlement_amount (settlement_id, tenant_id, stage, code, amount, as_of) select s.id, s.tenant_id, p_stage, a.key, round(a.value::numeric, 2), coalesce(p_day, current_date) from cst.settlement s cross join jsonb_each_text(p_amounts) a where s.id = p_id;
end $$;
create function cst.fn_settlement_now(p_id uuid) returns jsonb language plpgsql stable set search_path = '' as $$
declare s cst.settlement; c jsonb := cst.fn_settlement_calc(p_id);
begin
  select * into s from cst.settlement where id = p_id;
  if c ->> 'vat' is null then raise exception 'The VAT rate on the monthly charge is not known. Set it in the rule of the charge.'; end if;
  return jsonb_build_object('DUTY_PRINCIPAL_DUE', s.principal, 'ADDITIONAL_CUSTOMS_CHARGE', c -> 'charge', 'VAT_ON_ADDITIONAL_CUSTOMS_CHARGE', c -> 'vat', 'OTHER_DUTY_ADJUSTMENT', s.other_duty, 'OTHER_VAT_ADJUSTMENT', s.vat_on_duty);
end $$;

-- what customs assessed and we accepted goes into the ledger of obligations, only the difference to what is there already. Duty and VAT that were suspended are there from the beginning: they only become due
create function cst.fn_settlement_post(p_id uuid) returns void language plpgsql set search_path = '' as $$
declare s cst.settlement; x record; v_held boolean;
begin
  select * into s from cst.settlement where id = p_id;
  select d.regime in ('TEMP_ADMISSION', 'TEMP_IMPORT', 'FREE_ZONE', 'ECONOMIC_ZONE', 'TRANSIT') into v_held from cst.declaration_line l join cst.declaration d on d.id = l.declaration_id where l.id = s.line_id;
  for x in select v.component, v.amount - coalesce((select sum(case m.kind when 'INCREASE' then m.amount else -m.amount end) from cst.obligation_move m where m.line_id = s.line_id and m.component = v.component and m.reference = s.settlement_no and m.kind in ('INCREASE', 'REDUCTION') and m.status = 'APPROVED'), 0) as more
    from (select y.component, sum(y.amount) as amount from (select case z.code when 'ADDITIONAL_CUSTOMS_CHARGE' then 'MONTHLY_CHARGE' when 'VAT_ON_ADDITIONAL_CUSTOMS_CHARGE' then 'VAT_ON_MONTHLY_CHARGE' when 'OTHER_DUTY_ADJUSTMENT' then 'OTHER_DUTY' when 'DUTY_PRINCIPAL_DUE' then 'DUTY' else 'VAT' end as component,
        case when v_held and z.code in ('DUTY_PRINCIPAL_DUE', 'OTHER_VAT_ADJUSTMENT') then 0 else z.amount end as amount from cst.fn_settlement_sums(p_id) z) y group by 1) v loop
    if x.more <> 0 then
      insert into cst.obligation_move (tenant_id, line_id, component, kind, amount, happened_on, reference, rule, status, created_by, decided_by, decided_at)
        values (s.tenant_id, s.line_id, x.component, case when x.more > 0 then 'INCREASE' else 'REDUCTION' end, abs(x.more), current_date, s.settlement_no, 'Settlement with customs', 'APPROVED', s.prepared_by, auth.uid(), now());
    end if;
  end loop;
end $$;

-- 6. Fiscal years: read and change ----------------------------------------------------------------------------------------------------------------
create function cst.fn_step_rank(p_step text) returns integer language sql immutable set search_path = '' as $$
  select case when p_step = 'INVESTIGATION' then 0 when p_step in ('PRODUCTION_REVIEW', 'INVENTORY_REVIEW', 'ICA_EVIDENCE', 'CUSTOMS_REVIEW', 'FINANCE_REVIEW') then 1 when p_step = 'APPROVAL' then 2 when p_step = 'SUBMITTED' then 3 when p_step = 'CUSTOMS_CLOSED' then 5 else 4 end
$$;

create function public.fn_fyr_home() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_t uuid;
begin
  perform public.fn_need_module('ICA', 'CST');
  v_t := cst.fn_manager_tenant();
  return jsonb_build_object('organization', v_t, 'me', auth.uid(),
    'people', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'name', u.full_name) order by u.full_name) from public.users u where u.tenant_id = v_t and coalesce(u.is_active, true)), '[]'),
    'years', coalesce((select jsonb_agg(to_jsonb(y) - 'tenant_id' - 'created_by' - 'updated_at' || jsonb_build_object('person', (select u.full_name from public.users u where u.id = y.responsible),
        'periods', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'kind', p.kind, 'starts_on', p.starts_on, 'ends_on', p.ends_on, 'close_by', p.close_by, 'locked_on', p.locked_at::date, 'by', (select u.full_name from public.users u where u.id = p.locked_by)) order by p.starts_on, p.kind desc) from cst.fiscal_period p where p.year_id = y.id), '[]'),
        'events', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'what', e.what, 'kind', e.kind, 'starts_on', e.starts_on, 'note', e.note, 'day', e.created_at::date, 'by', (select u.full_name from public.users u where u.id = e.created_by)) order by e.id desc) from cst.fiscal_event e where e.year_id = y.id), '[]'),
        'reports', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'version', r.version, 'status', r.status, 'note', r.note, 'day', r.created_at::date, 'mine', r.prepared_by = auth.uid(), 'by', (select u.full_name from public.users u where u.id = r.prepared_by), 'papers', cst.fn_papers(r.id),
            'steps', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'step', s.step, 'done_on', s.done_on, 'reference', s.reference, 'note', s.note, 'undone_why', s.undone_why, 'by', (select u.full_name from public.users u where u.id = s.created_by)) order by s.id) from cst.yearly_step s where s.report_id = r.id), '[]')) order by r.version desc) from cst.yearly_report r where r.year_id = y.id), '[]'),
        'settlements', (select jsonb_build_object('all', count(*), 'open', count(*) filter (where cst.fn_settlement_paid(z.id) <> 'PAID'), 'authorised', count(*) filter (where z.authorised_at is not null), 'assessed', count(*) filter (where z.assessed_on is not null)) from cst.settlement z where z.year_id = y.id and z.internal <> 'WITHDRAWN')) order by y.starts_on desc)
      from cst.fiscal_year y where y.tenant_id = v_t), '[]'));
end $$;

create function public.fn_fyr_save(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_t uuid; v_id uuid := nullif(p ->> 'id', '')::uuid; y cst.fiscal_year; v_from date := nullif(p ->> 'starts_on', '')::date; v_to date := nullif(p ->> 'ends_on', '')::date; v_who uuid := nullif(p ->> 'responsible', '')::uuid; v_code text := nullif(trim(p ->> 'code'), ''); v_new boolean;
begin
  perform public.fn_need_module('ICA', 'CST');
  v_t := cst.fn_manager_tenant();
  if v_code is null then raise exception 'Enter a name for the year'; end if;
  if v_from is null or v_to is null then raise exception 'Enter the first and the last day of the year'; end if;
  if v_to <= v_from or v_to >= v_from + 732 then raise exception 'A fiscal year ends after it begins, and within two years'; end if;
  if v_who is not null and not exists (select 1 from public.users u where u.id = v_who and u.tenant_id = v_t) then raise exception 'Choose a person of this organization'; end if;
  if exists (select 1 from cst.fiscal_year x where x.tenant_id = v_t and x.id is distinct from v_id and x.starts_on <= v_to and x.ends_on >= v_from) then raise exception 'These days belong to another fiscal year already'; end if;
  if v_id is not null then
    select * into y from cst.fiscal_year where id = v_id and tenant_id = v_t for update;
    if y.id is null then raise exception 'Fiscal year not found'; end if;
    if y.status = 'CLOSED' then raise exception 'This fiscal year is closed. Reopen it first, with a reason.'; end if;
  end if;
  v_new := y.id is null or y.starts_on <> v_from or y.ends_on <> v_to;
  if y.id is not null and v_new and (exists (select 1 from cst.fiscal_event e where e.year_id = y.id) or exists (select 1 from cst.yearly_report r where r.year_id = y.id) or exists (select 1 from cst.settlement s where s.year_id = y.id)) then
    raise exception 'The days of this year are in use: a period was closed, a report prepared or a settlement written. They stay.'; end if;
  if y.id is null then
    insert into cst.fiscal_year (tenant_id, code, starts_on, ends_on, close_by, responsible, note) values (v_t, v_code, v_from, v_to, nullif(p ->> 'close_by', '')::date, v_who, left(nullif(trim(p ->> 'note'), ''), 2000)) returning id into v_id;
  else
    update cst.fiscal_year set code = v_code, starts_on = v_from, ends_on = v_to, close_by = nullif(p ->> 'close_by', '')::date, responsible = v_who, note = left(nullif(trim(p ->> 'note'), ''), 2000), updated_at = now() where id = v_id;
  end if;
  if v_new then
    delete from cst.fiscal_period where year_id = v_id and (kind = 'MONTH' or starts_on < v_from or ends_on > v_to);
    insert into cst.fiscal_period (tenant_id, year_id, kind, starts_on, ends_on)
      select v_t, v_id, 'MONTH', (v_from + make_interval(months => n))::date, least((v_from + make_interval(months => n + 1))::date - 1, v_to) from generate_series(0, 24) n where (v_from + make_interval(months => n))::date <= v_to;
  end if;
  return v_id;
exception
  when unique_violation then raise exception 'There is a fiscal year with this name already';
  when check_violation then raise exception 'The books are closed after the year has ended, not before';
end $$;

create function public.fn_fyr_period_save(p jsonb) returns bigint language plpgsql security definer set search_path = '' as $$
declare v_t uuid; y cst.fiscal_year; v_from date := nullif(p ->> 'starts_on', '')::date; v_to date := nullif(p ->> 'ends_on', '')::date; v_id bigint := nullif(p ->> 'id', '')::bigint; v_kind text := p ->> 'kind';
begin
  perform public.fn_need_module('ICA', 'CST');
  v_t := cst.fn_manager_tenant();
  select * into y from cst.fiscal_year where id = nullif(p ->> 'year_id', '')::uuid and tenant_id = v_t for update;
  if y.id is null then raise exception 'Fiscal year not found'; end if;
  if y.status = 'CLOSED' then raise exception 'This fiscal year is closed. Reopen it first, with a reason.'; end if;
  if v_id is not null then
    -- the months come from the year: only their deadline is set here
    update cst.fiscal_period set close_by = nullif(p ->> 'close_by', '')::date where id = v_id and year_id = y.id and locked_at is null;
    if not found then raise exception 'This period is closed. Reopen it first, with a reason.'; end if;
    return v_id;
  end if;
  if coalesce(v_kind, 'MONTH') = 'MONTH' then raise exception 'Choose a period of reports to customs or an adjustment period'; end if;
  if v_from is null or v_to is null or v_to < v_from or v_from < y.starts_on or v_to > y.ends_on then raise exception 'The days of a period lie inside its year'; end if;
  if v_kind = 'ADJUSTMENT' and nullif(trim(p ->> 'note'), '') is null then raise exception 'Enter the reason'; end if;
  insert into cst.fiscal_period (tenant_id, year_id, kind, starts_on, ends_on, close_by) values (v_t, y.id, v_kind, v_from, v_to, nullif(p ->> 'close_by', '')::date) returning id into v_id;
  if v_kind = 'ADJUSTMENT' then insert into cst.fiscal_event (tenant_id, year_id, what, kind, starts_on, note) values (v_t, y.id, 'PERIOD_REOPENED', v_kind, v_from, left(trim(p ->> 'note'), 2000)); end if;
  return v_id;
exception
  when unique_violation then raise exception 'A period of this kind starts on this day already';
  when check_violation then raise exception 'A period is closed after its last day, not before';
end $$;

create function public.fn_fyr_period_lock(p_id bigint, p_lock boolean, p_note text default null) returns void language plpgsql security definer set search_path = '' as $$
declare v_t uuid; z cst.fiscal_period;
begin
  perform public.fn_need_module('ICA', 'CST');
  v_t := cst.fn_manager_tenant();
  select p.* into z from cst.fiscal_period p join cst.fiscal_year y on y.id = p.year_id where p.id = p_id and p.tenant_id = v_t and y.status = 'OPEN' for update of p;
  if z.id is null then raise exception 'This period was not found, or its year is closed'; end if;
  if coalesce(p_lock, true) = (z.locked_at is not null) then raise exception 'This was done already'; end if;
  if p_lock and z.ends_on >= current_date then raise exception 'This period has not ended yet'; end if;
  if not p_lock and nullif(trim(p_note), '') is null then raise exception 'Enter the reason'; end if;
  update cst.fiscal_period set locked_at = case when p_lock then now() end, locked_by = case when p_lock then auth.uid() end where id = z.id;
  insert into cst.fiscal_event (tenant_id, year_id, what, kind, starts_on, note) values (v_t, z.year_id, case when p_lock then 'PERIOD_CLOSED' else 'PERIOD_REOPENED' end, z.kind, z.starts_on, left(nullif(trim(p_note), ''), 2000));
end $$;

-- the reconciliation of any days: for a month in between, or the year as it stands now. Nothing is stored
create function public.fn_fyr_rows(p_from date, p_to date) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_t uuid;
begin
  perform public.fn_need_module('ICA', 'CST');
  v_t := cst.fn_manager_tenant();
  if p_from is null or p_to is null or p_to < p_from then raise exception 'The last day is before the first'; end if;
  return coalesce((select jsonb_agg(to_jsonb(r) - 'norm_ids' || jsonb_build_object('declaration_no', d.declaration_no, 'line_no', l.line_no, 'registered_on', d.lodged_at::date, 'figures', (select string_agg(n.norm_no || ' v' || n.version, ', ' order by n.norm_no, n.version) from cst.norm n where n.id = any (r.norm_ids))))
    from cst.fn_year_rows(v_t, p_from, p_to) r left join cst.declaration_line l on l.id = r.line_id left join cst.declaration d on d.id = l.declaration_id), '[]');
end $$;

create function public.fn_fyr_report_make(p_year uuid, p_note text default null) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_t uuid; y cst.fiscal_year; v_old cst.yearly_report; v_id uuid;
begin
  perform public.fn_need_module('ICA');
  v_t := cst.fn_manager_tenant();
  select * into y from cst.fiscal_year where id = p_year and tenant_id = v_t for update;
  if y.id is null then raise exception 'Fiscal year not found'; end if;
  if y.status = 'CLOSED' then raise exception 'This fiscal year is closed. Reopen it first, with a reason.'; end if;
  if y.ends_on >= current_date then raise exception 'The year has not ended yet. Look at the days so far instead.'; end if;
  select * into v_old from cst.yearly_report where year_id = y.id and status = 'CURRENT' for update;
  if v_old.id is not null and nullif(trim(p_note), '') is null then raise exception 'There is a report of this year already. Enter why a new version is needed.'; end if;
  update cst.yearly_report set status = 'REPLACED' where id = v_old.id;
  insert into cst.yearly_report (tenant_id, year_id, version, note, lots, head) select v_t, y.id, coalesce(v_old.version, 0) + 1, left(nullif(trim(p_note), ''), 2000), cst.fn_year_lots(v_t, y.starts_on, y.ends_on),
    jsonb_build_object('name_en', o.legal_name_en, 'name_ar', o.legal_name_ar, 'tax_id', o.tax_id, 'org_uid', o.org_uid, 'code', y.code, 'starts_on', y.starts_on, 'ends_on', y.ends_on,
      'licences', coalesce((select jsonb_agg(jsonb_build_object('kind', c.kind, 'licence_no', c.licence_no, 'site_code', c.site_code, 'valid_from', c.valid_from, 'valid_to', c.valid_to) order by c.kind, c.licence_no) from cst.ida_licence c where c.tenant_id = v_t and c.status in ('ACTIVE', 'REPLACED', 'EXPIRED') and coalesce(c.valid_from, y.starts_on) <= y.ends_on and coalesce(c.valid_to, y.ends_on) >= y.starts_on), '[]'))
    from core.organizations o where o.organization_id = v_t returning id into v_id;
  insert into cst.yearly_line (tenant_id, report_id, site_code, product, material, stage, lot_no, uom, regime, treatment, line_id, norm_ids, produced, opening, issued, added, returned, content, closing, scrap, waste, loss, by_product, other_out, unexplained, standard, submitted, accepted, actual, excess, duty, vat, currency, flags)
    select v_t, v_id, r.site_code, r.product, r.material, r.stage, r.lot_no, r.uom, r.regime, r.treatment, r.line_id, r.norm_ids, r.produced, r.opening, r.issued, r.added, r.returned, r.content, r.closing, r.scrap, r.waste, r.loss, r.by_product, r.other_out, r.unexplained, r.standard, r.submitted, r.accepted, r.actual, r.excess, r.duty, r.vat, r.currency, r.flags
    from cst.fn_year_rows(v_t, y.starts_on, y.ends_on) r;
  if not exists (select 1 from cst.yearly_line l where l.report_id = v_id) then raise exception 'Nothing was made in this year: write down the production first'; end if;
  return v_id;
end $$;

create function public.fn_fyr_step(p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v_t uuid; r cst.yearly_report; v_step text := p ->> 'step'; v_ref text := left(nullif(trim(p ->> 'reference'), ''), 200); v_rank integer := cst.fn_step_rank(p ->> 'step'); v_missing integer;
begin
  perform public.fn_need_module('ICA');
  v_t := cst.fn_manager_tenant();
  select x.* into r from cst.yearly_report x join cst.fiscal_year y on y.id = x.year_id where x.id = nullif(p ->> 'report_id', '')::uuid and x.tenant_id = v_t and x.status = 'CURRENT' and y.status = 'OPEN' for update of x;
  if r.id is null then raise exception 'This report is not the current one, or its year is closed'; end if;
  if coalesce((p ->> 'undo')::boolean, false) then
    if nullif(trim(p ->> 'note'), '') is null then raise exception 'Enter the reason'; end if;
    if exists (select 1 from cst.yearly_step s where s.report_id = r.id and s.undone_why is null and cst.fn_step_rank(s.step) > greatest(v_rank, 1)) then raise exception 'Later steps stand on this one. Take them back first.'; end if;
    update cst.yearly_step set undone_why = left(trim(p ->> 'note'), 2000), undone_by = auth.uid() where id = (select max(s.id) from cst.yearly_step s where s.report_id = r.id and s.step = v_step and s.undone_why is null);
    if not found then raise exception 'This step was not done yet'; end if;
    return;
  end if;
  if v_rank = 1 and exists (select 1 from cst.yearly_step s where s.report_id = r.id and s.undone_why is null and s.step = 'APPROVAL') then raise exception 'This was done already'; end if;
  if v_rank = 2 then
    select 5 - count(*) into v_missing from cst.yearly_step s where s.report_id = r.id and s.undone_why is null and cst.fn_step_rank(s.step) = 1;
    if v_missing > 0 then raise exception 'All five reviews come before the approval'; end if;
    perform cst.fn_two_people(v_t, r.prepared_by);
  end if;
  if v_rank = 3 or v_step in ('FINANCE_ACKNOWLEDGED', 'POSTING_CHECKED', 'GUARANTEE_ADJUSTED') then
    if not exists (select 1 from cst.yearly_step s where s.report_id = r.id and s.undone_why is null and s.step = 'APPROVAL') then raise exception 'The report is approved first'; end if;
  elsif v_rank >= 4 and not exists (select 1 from cst.yearly_step s where s.report_id = r.id and s.undone_why is null and s.step = 'SUBMITTED') then raise exception 'The report goes to customs first'; end if;
  if v_ref is null and v_step in ('SUBMITTED', 'ACKNOWLEDGED', 'EXAMINED', 'EVIDENCE_GIVEN', 'ASSESSED', 'GUARANTEE_ADJUSTED', 'CUSTOMS_CLOSED') then raise exception 'Enter the number of the paper'; end if;
  if v_step = 'CUSTOMS_CLOSED' and not exists (select 1 from cst.paper f where f.about_id = r.id and f.kind in ('DECISION', 'CERTIFICATE') and f.removed_at is null) then raise exception 'Add the document of the authority first'; end if;
  insert into cst.yearly_step (tenant_id, report_id, step, done_on, reference, note) values (v_t, r.id, v_step, cst.fn_day(p ->> 'done_on'), v_ref, left(nullif(trim(p ->> 'note'), ''), 2000));
exception
  when unique_violation then raise exception 'This was done already';
  when check_violation or not_null_violation then raise exception 'Choose the step';
end $$;

create function public.fn_fyr_close(p_year uuid, p_close boolean, p_note text default null) returns void language plpgsql security definer set search_path = '' as $$
declare v_t uuid; y cst.fiscal_year; r cst.yearly_report;
begin
  perform public.fn_need_module('ICA', 'CST');
  v_t := cst.fn_manager_tenant();
  select * into y from cst.fiscal_year where id = p_year and tenant_id = v_t for update;
  if y.id is null then raise exception 'Fiscal year not found'; end if;
  if coalesce(p_close, true) = (y.status = 'CLOSED') then raise exception 'This was done already'; end if;
  if p_close then
    if exists (select 1 from cst.fiscal_period z where z.year_id = y.id and z.locked_at is null) then raise exception 'Close every period of the year first'; end if;
    select * into r from cst.yearly_report x where x.year_id = y.id and x.status = 'CURRENT';
    if (select count(distinct s.step) from cst.yearly_step s where s.report_id = r.id and s.undone_why is null and s.step in ('FINANCE_ACKNOWLEDGED', 'POSTING_CHECKED', 'CUSTOMS_CLOSED')) < 3 then raise exception 'Customs has to close the year and Finance has to confirm it first'; end if;
    if exists (select 1 from cst.settlement s where s.year_id = y.id and s.internal <> 'WITHDRAWN' and (s.customs <> 'CLOSED' or cst.fn_settlement_paid(s.id) <> 'PAID')) then raise exception 'A settlement of this year is still open'; end if;
    perform cst.fn_two_people(v_t, r.prepared_by);
  elsif nullif(trim(p_note), '') is null then raise exception 'Enter the reason'; end if;
  update cst.fiscal_year set status = case when p_close then 'CLOSED' else 'OPEN' end, updated_at = now() where id = y.id;
  insert into cst.fiscal_event (tenant_id, year_id, what, note) values (v_t, y.id, case when p_close then 'YEAR_CLOSED' else 'YEAR_REOPENED' end, left(nullif(trim(p_note), ''), 2000));
end $$;

-- 7. Settlements: read and change -----------------------------------------------------------------------------------------------------------------
create function cst.fn_settlement_view(p_id uuid) returns jsonb language sql stable set search_path = '' as $$
  select to_jsonb(s) - 'tenant_id' - 'created_at' - 'updated_at' - 'approved_by' - 'authorised_by' - 'finance_by' - 'prepared_by' || jsonb_build_object('mine', s.prepared_by = auth.uid(), 'prepared', (select u.full_name from public.users u where u.id = s.prepared_by),
    'approver', (select u.full_name from public.users u where u.id = s.approved_by), 'authoriser', (select u.full_name from public.users u where u.id = s.authorised_by), 'finance', (select u.full_name from public.users u where u.id = s.finance_by),
    'declaration_no', d.declaration_no, 'line_no', l.line_no, 'registered_on', d.lodged_at::date, 'released_on', d.released_at::date, 'regime', d.regime, 'item_code', l.item_code, 'description', l.description, 'hs_code', l.hs_code, 'origin', l.origin_country,
    'imported', l.quantity, 'import_uom', l.uom, 'customs_value', l.customs_value, 'value_currency', d.currency, 'fx_rate', d.fx_rate, 'duty_rate', (select max(t.rate_pct) from cst.declaration_tax t where t.line_id = l.id and t.tax_type = 'DUTY'),
    'pof', (select u.unl_name from md.unl u where u.unl_code = d.customs_office), 'pod', (select u.unl_name from md.unl u where u.unl_code = d.discharge_place), 'year', (select y.code from cst.fiscal_year y where y.id = s.year_id),
    'lots', (select string_agg(g.lot_no, ', ' order by g.lot_no) from goods_services.lot g where g.declaration_line_id = l.id), 'calc', cst.fn_settlement_calc(s.id), 'paid', cst.fn_settlement_paid(s.id),
    'rule', (select jsonb_build_object('regime', r.regime, 'valid_from', r.valid_from, 'starts_at', r.starts_at, 'basis', r.basis, 'own', r.tenant_id is not null, 'confirmed', r.tenant_id is not null or coalesce((select c.verified_on is not null from cst.reg_source c where c.id = r.source_id), false)) from cst.charge_rule r where r.id = s.rule_id),
    'sums', (select jsonb_agg(jsonb_build_object('code', x.code, 'amount', x.amount, 'paid', x.paid, 'assessed', x.assessed)) from cst.fn_settlement_sums(s.id) x),
    'kept', coalesce((select jsonb_agg(jsonb_build_object('stage', a.stage, 'code', a.code, 'amount', a.amount, 'as_of', a.as_of)) from cst.settlement_amount a where a.settlement_id = s.id), '[]'),
    'payments', coalesce((select jsonb_agg(to_jsonb(q) - 'tenant_id' - 'settlement_id' - 'created_by' - 'undone_by' - 'created_at' || jsonb_build_object('by', (select u.full_name from public.users u where u.id = q.created_by)) order by q.paid_on, q.id) from cst.settlement_payment q where q.settlement_id = s.id), '[]'),
    'events', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'action', e.action, 'happened_on', e.happened_on, 'reference', e.reference, 'note', e.note, 'by', (select u.full_name from public.users u where u.id = e.created_by)) order by e.id desc) from cst.settlement_event e where e.settlement_id = s.id), '[]'),
    'papers', cst.fn_papers(s.id))
  from cst.settlement s join cst.declaration_line l on l.id = s.line_id join cst.declaration d on d.id = l.declaration_id where s.id = p_id
$$;

create function public.fn_stl_home() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_t uuid;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_manager_tenant();
  return jsonb_build_object('organization', v_t,
    'settlements', coalesce((select jsonb_agg(cst.fn_settlement_view(s.id) order by s.created_at desc) from cst.settlement s where s.tenant_id = v_t), '[]'),
    'rules', coalesce((select jsonb_agg(to_jsonb(r) - 'tenant_id' - 'created_by' - 'created_at' - 'source_id' || jsonb_build_object('own', r.tenant_id is not null, 'by', (select u.full_name from public.users u where u.id = r.created_by), 'confirmed', r.tenant_id is not null or coalesce((select c.verified_on is not null from cst.reg_source c where c.id = r.source_id), false)) order by r.tenant_id is null, r.regime, r.valid_from desc)
      from cst.charge_rule r where r.tenant_id = v_t or r.tenant_id is null), '[]'),
    -- what the yearly reports found and nobody has settled yet
    'found', coalesce((select jsonb_agg(to_jsonb(x) - 'line_id' || jsonb_build_object('line_id', x.line_id, 'declaration_no', d.declaration_no, 'line_no', l.line_no, 'regime', d.regime, 'registered_on', d.lodged_at::date) order by x.duty desc nulls last)
      from (select r.id as report_id, r.year_id, y.code as year, z.line_id, z.product, z.material, z.treatment, max(z.uom) as uom, max(z.currency) as currency, sum(z.excess) as qty, sum(z.duty) as duty, sum(z.vat) as vat from cst.yearly_report r join cst.fiscal_year y on y.id = r.year_id join cst.yearly_line z on z.report_id = r.id
          where r.tenant_id = v_t and r.status = 'CURRENT' and z.treatment <> 'INFORMATION' and z.excess > 0 group by 1, 2, 3, 4, 5, 6, 7) x join cst.declaration_line l on l.id = x.line_id join cst.declaration d on d.id = l.declaration_id
      where not exists (select 1 from cst.settlement s where s.year_id = x.year_id and s.line_id = x.line_id and s.product = x.product and s.internal <> 'WITHDRAWN')), '[]'),
    'lines', coalesce((select jsonb_agg(jsonb_build_object('line_id', l.id, 'declaration_no', d.declaration_no, 'line_no', l.line_no, 'description', coalesce(l.description, l.item_code), 'regime', d.regime, 'registered_on', d.lodged_at::date, 'currency', d.tax_currency, 'duty', o.duty, 'vat', o.vat) order by d.lodged_at desc, d.declaration_no, l.line_no)
      from cst.declaration d join cst.declaration_line l on l.declaration_id = d.id left join (select b.line_id, max(b.assessed) filter (where b.component = 'DUTY') as duty, max(b.assessed) filter (where b.component = 'VAT') as vat from cst.fn_obligations(v_t) b group by 1) o on o.line_id = l.id
      where d.tenant_id = v_t and d.direction = 'IMPORT' and d.status not in ('DRAFT', 'CANCELLED') and d.lodged_at is not null), '[]'));
end $$;

create function public.fn_stl_rule_save(p jsonb) returns bigint language plpgsql security definer set search_path = '' as $$
declare v_t uuid; v_id bigint;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_manager_tenant();
  if nullif(p ->> 'month_pct', '') is null then raise exception 'Enter the rate for a month'; end if;
  if nullif(trim(p ->> 'basis'), '') is null then raise exception 'Enter what this stands on'; end if;
  if nullif(p ->> 'valid_from', '') is null then raise exception 'Enter the first day'; end if;
  insert into cst.charge_rule (tenant_id, regime, month_pct, part_month, starts_at, vat_pct, basis, valid_from) values (v_t, coalesce(nullif(p ->> 'regime', ''), 'ANY'), (p ->> 'month_pct')::numeric, coalesce(nullif(p ->> 'part_month', ''), 'FULL'), coalesce(nullif(p ->> 'starts_at', ''), 'REGISTERED'),
    nullif(p ->> 'vat_pct', '')::numeric, left(trim(p ->> 'basis'), 1000), (p ->> 'valid_from')::date) returning id into v_id;
  return v_id;
exception
  when unique_violation then raise exception 'A rule for this regime already starts on this day';
  when check_violation or numeric_value_out_of_range then raise exception 'A rate lies between 0 and 100';
end $$;

create function public.fn_stl_save(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_t uuid; v_id uuid := nullif(p ->> 'id', '')::uuid; s cst.settlement; d record; r cst.charge_rule; v_line uuid; v_year uuid; v_report uuid; v_product text; v_duty numeric; v_taken numeric; v_came numeric; v_asked numeric;
  v_principal numeric := round(coalesce(nullif(p ->> 'principal', '')::numeric, 0), 2); v_vat numeric := round(coalesce(nullif(p ->> 'vat_on_duty', '')::numeric, 0), 2); v_other numeric := round(coalesce(nullif(p ->> 'other_duty', '')::numeric, 0), 2);
  v_required date := cst.fn_day(p ->> 'required_on'); v_due date := nullif(p ->> 'due_on', '')::date; v_qty numeric := nullif(p ->> 'qty', '')::numeric; v_from date;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_manager_tenant();
  if v_id is not null then
    select * into s from cst.settlement where id = v_id and tenant_id = v_t for update;
    if s.id is null then raise exception 'Settlement not found'; end if;
    if s.internal <> 'DRAFT' then raise exception 'Only a draft can be changed'; end if;
  end if;
  v_line := coalesce(s.line_id, nullif(p ->> 'line_id', '')::uuid); v_report := coalesce(s.report_id, nullif(p ->> 'report_id', '')::uuid); v_product := coalesce(s.product, nullif(p ->> 'product', ''));
  if nullif(trim(p ->> 'settlement_no'), '') is null then raise exception 'Enter a number for this settlement'; end if;
  if nullif(trim(p ->> 'cause'), '') is null then raise exception 'Enter why this has to be settled'; end if;
  if v_principal < 0 or v_vat < 0 or v_other < 0 or v_principal + v_vat + v_other = 0 then raise exception 'Enter the duty, the VAT or the other amount that is due'; end if;
  if v_qty <= 0 then raise exception 'Enter a quantity above 0'; end if;
  select h.regime, h.lodged_at::date as registered, h.released_at::date as released, h.tax_currency::text as currency, l.quantity, l.uom into d from cst.declaration_line l join cst.declaration h on h.id = l.declaration_id
    where l.id = v_line and h.tenant_id = v_t and h.direction = 'IMPORT' and h.status not in ('DRAFT', 'CANCELLED');
  if not found then raise exception 'Choose the line of an import declaration'; end if;
  if d.registered is null then raise exception 'This declaration has no day of registration. The charge counts from it.'; end if;
  if v_report is not null then select x.year_id into v_year from cst.yearly_report x where x.id = v_report and x.tenant_id = v_t; if v_year is null then raise exception 'Report not found'; end if; end if;
  -- never more than the duty of this line, all settlements together: the same duty is not asked for twice
  select max(b.assessed) into v_duty from cst.fn_obligations(v_t) b where b.line_id = v_line and b.component = 'DUTY';
  select coalesce(sum(x.principal), 0), coalesce(sum(x.qty), 0) into v_taken, v_asked from cst.settlement x where x.line_id = v_line and x.internal <> 'WITHDRAWN' and x.id is distinct from v_id;
  if v_duty is null and v_principal > 0 then raise exception 'The duty of this line is not known yet'; end if;
  if v_principal > v_duty - v_taken then raise exception 'The duty of this line is %. Other settlements hold % of it.', v_duty, v_taken; end if;
  select sum(g.qty) into v_came from goods_services.lot g where g.organization_uid = core.tenant_org(v_t) and g.declaration_line_id = v_line;
  if v_qty + v_asked > coalesce(v_came, d.quantity) then raise exception 'Only % came in on this line, and other settlements hold % of it', coalesce(v_came, d.quantity), v_asked; end if;
  r := cst.fn_charge_rule(v_t, d.regime, v_required);
  if r.id is null then raise exception 'There is no rule of the monthly charge for this day'; end if;
  v_from := case r.starts_at when 'RELEASED' then d.released when 'DUE' then v_due else d.registered end;
  if v_from is null then raise exception 'The rule counts from a day that is not known yet: the release or the day it is due'; end if;
  if v_required < d.registered then raise exception 'A settlement is not asked for before the goods were declared'; end if;
  if v_id is null then
    insert into cst.settlement (tenant_id, settlement_no, line_id, year_id, report_id, product, cause, qty, uom, principal, vat_on_duty, other_duty, currency, rule_id, counts_from, counts_until, found_on, required_on, due_on)
      values (v_t, trim(p ->> 'settlement_no'), v_line, v_year, v_report, v_product, left(trim(p ->> 'cause'), 1000), v_qty, coalesce(nullif(p ->> 'uom', ''), d.uom), v_principal, v_vat, v_other, d.currency, r.id, v_from, nullif(p ->> 'counts_until', '')::date, nullif(p ->> 'found_on', '')::date, v_required, v_due) returning id into v_id;
    perform cst.fn_settlement_note(v_id, 'PREPARED', current_date, null, null);
  else
    update cst.settlement set settlement_no = trim(p ->> 'settlement_no'), cause = left(trim(p ->> 'cause'), 1000), qty = v_qty, principal = v_principal, vat_on_duty = v_vat, other_duty = v_other, rule_id = r.id, counts_from = v_from, counts_until = nullif(p ->> 'counts_until', '')::date,
      found_on = nullif(p ->> 'found_on', '')::date, required_on = v_required, due_on = v_due, prepared_by = auth.uid(), updated_at = now() where id = v_id;
  end if;
  return v_id;
exception
  when unique_violation then raise exception 'This number is already used, or this line is already settled for the year';
  when check_violation then raise exception 'Check the days and the amounts';
end $$;

create function public.fn_stl_step(p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v_t uuid; s cst.settlement; act text := p ->> 'action'; v_day date := cst.fn_day(p ->> 'day'); v_ref text := nullif(trim(p ->> 'reference'), ''); v_note text := nullif(trim(p ->> 'note'), ''); v_amounts jsonb;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_manager_tenant();
  select * into s from cst.settlement where id = nullif(p ->> 'id', '')::uuid and tenant_id = v_t for update;
  if s.id is null then raise exception 'Settlement not found'; end if;
  if act in ('SUBMIT', 'ASSESS', 'CLOSE') and v_ref is null then raise exception 'Enter the number of the paper'; end if;
  if act in ('BACK', 'DISPUTE', 'WITHDRAW') and v_note is null then raise exception 'Enter the reason'; end if;
  if act = 'REVIEW' and s.internal = 'DRAFT' then
    update cst.settlement set internal = 'REVIEWED', updated_at = now() where id = s.id;
  elsif act = 'BACK' and s.internal in ('REVIEWED', 'APPROVED') and s.customs = 'NOT_SENT' then
    delete from cst.settlement_amount where settlement_id = s.id;
    update cst.settlement set internal = 'DRAFT', approved_by = null, approved_at = null, updated_at = now() where id = s.id;
  elsif act = 'APPROVE' and s.internal = 'REVIEWED' then
    perform cst.fn_two_people(v_t, s.prepared_by);
    perform cst.fn_settlement_keep(s.id, 'CALCULATED', cst.fn_settlement_now(s.id), v_day);
    update cst.settlement set internal = 'APPROVED', approved_by = auth.uid(), approved_at = now(), updated_at = now() where id = s.id;
  elsif act = 'SUBMIT' and s.internal = 'APPROVED' and s.customs = 'NOT_SENT' then
    perform cst.fn_settlement_keep(s.id, 'SUBMITTED', cst.fn_settlement_now(s.id), v_day);
    update cst.settlement set customs = 'SUBMITTED', submitted_on = v_day, updated_at = now() where id = s.id;
  elsif act = 'ASSESS' and s.customs in ('SUBMITTED', 'ASSESSED', 'DISPUTED', 'ACCEPTED') then
    v_amounts := jsonb_build_object('DUTY_PRINCIPAL_DUE', p -> 'duty', 'ADDITIONAL_CUSTOMS_CHARGE', p -> 'charge', 'VAT_ON_ADDITIONAL_CUSTOMS_CHARGE', p -> 'vat', 'OTHER_DUTY_ADJUSTMENT', coalesce(nullif(p -> 'other_duty', 'null'), '0'), 'OTHER_VAT_ADJUSTMENT', coalesce(nullif(p -> 'other_vat', 'null'), '0'));
    if exists (select 1 from jsonb_each_text(v_amounts) a where nullif(a.value, '') is null or a.value::numeric < 0) then raise exception 'Enter each amount of the assessment. An amount that customs did not ask for is 0.'; end if;
    if exists (select 1 from cst.fn_settlement_sums(s.id) x where (v_amounts ->> x.code)::numeric < x.paid) then raise exception 'More than this was paid already'; end if;
    perform cst.fn_settlement_keep(s.id, 'ASSESSED', v_amounts, v_day);
    update cst.settlement set customs = 'ASSESSED', assessed_on = v_day, assessment_no = left(v_ref, 100), authorised_at = null, authorised_by = null, updated_at = now() where id = s.id;
  elsif act = 'DISPUTE' and s.customs = 'ASSESSED' then
    update cst.settlement set customs = 'DISPUTED', updated_at = now() where id = s.id;
  elsif act = 'ACCEPT' and s.customs in ('ASSESSED', 'DISPUTED') then
    perform cst.fn_two_people(v_t, s.prepared_by);
    update cst.settlement set customs = 'ACCEPTED', updated_at = now() where id = s.id;
    perform cst.fn_settlement_post(s.id);
  elsif act = 'AUTHORISE' and s.customs = 'ACCEPTED' and s.authorised_at is null then
    perform cst.fn_two_people(v_t, s.prepared_by);
    update cst.settlement set authorised_at = now(), authorised_by = auth.uid(), updated_at = now() where id = s.id;
  elsif act = 'FINANCE' and s.customs in ('ACCEPTED', 'CLOSED') and s.finance_at is null then
    update cst.settlement set finance_at = now(), finance_by = auth.uid(), updated_at = now() where id = s.id;
  elsif act = 'CLOSE' and s.customs = 'ACCEPTED' then
    if cst.fn_settlement_paid(s.id) <> 'PAID' then raise exception 'It is closed when everything is paid'; end if;
    if not exists (select 1 from cst.paper f where f.about_id = s.id and f.kind in ('DECISION', 'CERTIFICATE') and f.removed_at is null) then raise exception 'Add the document of the authority first'; end if;
    update cst.settlement set customs = 'CLOSED', updated_at = now() where id = s.id;
  elsif act = 'WITHDRAW' and s.internal <> 'WITHDRAWN' and s.customs in ('NOT_SENT', 'SUBMITTED') then
    update cst.settlement set internal = 'WITHDRAWN', customs = 'NOT_SENT', updated_at = now() where id = s.id;
  else raise exception 'This step does not fit the settlement as it is now'; end if;
  perform cst.fn_settlement_note(s.id, act, v_day, v_ref, v_note);
end $$;

-- a payment goes into the ledger of obligations too, part by part
create function public.fn_stl_pay(p jsonb) returns bigint language plpgsql security definer set search_path = '' as $$
declare v_t uuid; s cst.settlement; q cst.settlement_payment; x record; v_day date := cst.fn_day(p ->> 'paid_on'); v_receipt text := nullif(trim(p ->> 'receipt'), '');
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_manager_tenant();
  select * into s from cst.settlement where id = nullif(p ->> 'id', '')::uuid and tenant_id = v_t for update;
  if s.id is null then raise exception 'Settlement not found'; end if;
  if s.authorised_at is null or s.customs <> 'ACCEPTED' then raise exception 'The payment has to be allowed first'; end if;
  if v_receipt is null then raise exception 'Enter the number of the receipt'; end if;
  if v_day < s.counts_from then raise exception 'It was not paid before the charge began'; end if;
  q.duty := round(coalesce(nullif(p ->> 'duty', '')::numeric, 0), 2); q.charge := round(coalesce(nullif(p ->> 'charge', '')::numeric, 0), 2); q.vat := round(coalesce(nullif(p ->> 'vat', '')::numeric, 0), 2);
  q.other_duty := round(coalesce(nullif(p ->> 'other_duty', '')::numeric, 0), 2); q.other_vat := round(coalesce(nullif(p ->> 'other_vat', '')::numeric, 0), 2);
  if least(q.duty, q.charge, q.vat, q.other_duty, q.other_vat) < 0 or q.duty + q.charge + q.vat + q.other_duty + q.other_vat = 0 then raise exception 'Enter an amount above 0'; end if;
  for x in select a.code, a.amount - a.paid as open, v.paying, v.component from cst.fn_settlement_sums(s.id) a join (values ('DUTY_PRINCIPAL_DUE', q.duty, 'DUTY'), ('ADDITIONAL_CUSTOMS_CHARGE', q.charge, 'MONTHLY_CHARGE'), ('VAT_ON_ADDITIONAL_CUSTOMS_CHARGE', q.vat, 'VAT_ON_MONTHLY_CHARGE'),
      ('OTHER_DUTY_ADJUSTMENT', q.other_duty, 'OTHER_DUTY'), ('OTHER_VAT_ADJUSTMENT', q.other_vat, 'VAT')) v (code, paying, component) on v.code = a.code where v.paying > 0 loop
    if x.paying > x.open then raise exception 'Only % is still open on one of these amounts', x.open; end if;
    insert into cst.obligation_move (tenant_id, line_id, component, kind, amount, happened_on, reference, rule, status, created_by, decided_by, decided_at) values (v_t, s.line_id, x.component, 'PAYMENT', x.paying, v_day, s.settlement_no || ' / ' || v_receipt, 'Settlement with customs', 'APPROVED', auth.uid(), s.authorised_by, now());
  end loop;
  insert into cst.settlement_payment (tenant_id, settlement_id, paid_on, receipt, duty, charge, vat, other_duty, other_vat) values (v_t, s.id, v_day, left(v_receipt, 100), q.duty, q.charge, q.vat, q.other_duty, q.other_vat) returning id into q.id;
  perform cst.fn_settlement_note(s.id, 'PAID', v_day, v_receipt, null);
  return q.id;
exception when unique_violation then raise exception 'This receipt is already recorded';
end $$;

create function public.fn_stl_pay_undo(p_id bigint, p_note text) returns void language plpgsql security definer set search_path = '' as $$
declare v_t uuid; q cst.settlement_payment; s cst.settlement;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_manager_tenant();
  if nullif(trim(p_note), '') is null then raise exception 'Enter the reason'; end if;
  select * into q from cst.settlement_payment where id = p_id and tenant_id = v_t and undone_why is null for update;
  if q.id is null then raise exception 'This payment does not count any more'; end if;
  select * into s from cst.settlement where id = q.settlement_id for update;
  if s.customs = 'CLOSED' then raise exception 'Customs has closed this settlement'; end if;
  update cst.settlement_payment set undone_why = left(trim(p_note), 2000), undone_by = auth.uid() where id = q.id;
  insert into cst.obligation_move (tenant_id, line_id, component, kind, amount, happened_on, reference, rule, note, reverses_id, status, created_by, decided_by, decided_at)
    select m.tenant_id, m.line_id, m.component, 'REVERSAL', m.amount, current_date, m.reference, m.rule, left(trim(p_note), 2000), m.id, 'APPROVED', auth.uid(), auth.uid(), now() from cst.obligation_move m
      where m.line_id = s.line_id and m.kind = 'PAYMENT' and m.status = 'APPROVED' and upper(m.reference) = upper(s.settlement_no || ' / ' || q.receipt) and not exists (select 1 from cst.obligation_move r where r.reverses_id = m.id and r.status <> 'REFUSED');
  perform cst.fn_settlement_note(s.id, 'PAYMENT_UNDONE', current_date, q.receipt, p_note);
end $$;

-- one report with everything that stands in it, for the screen, the file and the printed paper
create function public.fn_fyr_report(p_id uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_t uuid; r cst.yearly_report;
begin
  perform public.fn_need_module('ICA', 'CST');
  v_t := cst.fn_manager_tenant();
  select * into r from cst.yearly_report where id = p_id and tenant_id = v_t;
  if r.id is null then raise exception 'Report not found'; end if;
  return jsonb_build_object('id', r.id, 'version', r.version, 'status', r.status, 'note', r.note, 'day', r.created_at::date, 'head', r.head, 'lots', r.lots,
    'lines', (select coalesce(jsonb_agg(to_jsonb(z) - 'tenant_id' - 'report_id' - 'norm_ids' || jsonb_build_object('product_name', (select g.description from goods_services.goods_services g where g.organization_uid = core.tenant_org(v_t) and g.item_code = z.product), 'material_name', (select g.description from goods_services.goods_services g where g.organization_uid = core.tenant_org(v_t) and g.item_code = z.material),
        'declaration_no', d.declaration_no, 'line_no', l.line_no, 'registered_on', d.lodged_at::date, 'pof', (select u.unl_name from md.unl u where u.unl_code = d.customs_office), 'pod', (select u.unl_name from md.unl u where u.unl_code = d.discharge_place),
        'figures', (select string_agg(n.norm_no || ' v' || n.version || coalesce(' (' || n.document_no || ')', ''), ', ' order by n.norm_no, n.version) from cst.norm n where n.id = any (z.norm_ids))) order by z.id), '[]')
      from cst.yearly_line z left join cst.declaration_line l on l.id = z.line_id left join cst.declaration d on d.id = l.declaration_id where z.report_id = r.id),
    'approvals', (select coalesce(jsonb_agg(jsonb_build_object('norm_no', n.norm_no, 'version', n.version, 'item_code', n.item_code, 'document_no', n.document_no, 'document_on', n.document_on, 'valid_from', n.valid_from, 'valid_to', n.valid_to) order by n.item_code, n.valid_from), '[]') from cst.norm n where n.id in (select unnest(z.norm_ids) from cst.yearly_line z where z.report_id = r.id)),
    'settlements', (select coalesce(jsonb_agg(cst.fn_settlement_view(s.id) order by s.settlement_no), '[]') from cst.settlement s where s.year_id = r.year_id and s.internal <> 'WITHDRAWN'), 'papers', cst.fn_papers(r.id));
end $$;

-- 8. What exists already learns of it -----------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION cst.fn_obligations(p_tenant uuid)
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
      case when not coalesce(t.unknown, false) then coalesce(t.assessed, 0) end as assessed, coalesce(m.increased, 0) as increased, coalesce(m.reduced, 0) as reduced, coalesce(m.exempt, 0) as exempt,
      coalesce(t.paid, 0) + coalesce(m.paid, 0) as paid, coalesce(m.discharged, 0) as by_hand, coalesce(m.deferred, 0) as deferral, coalesce(m.disputed, 0) as disputed
    from line x join (tax t full join moved m on m.line_id = t.line_id and m.component = t.component) on x.id = coalesce(t.line_id, m.line_id)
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

CREATE OR REPLACE FUNCTION public.fn_cst_paper_save(p jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid; v_about text := p ->> 'about'; v_of uuid := nullif(p ->> 'about_id', '')::uuid; o record; v_path text := p ->> 'storage_path'; v_id bigint;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_manager_tenant();
  if not coalesce(case v_about when 'NORM' then exists (select 1 from cst.norm n where n.id = v_of and n.tenant_id = v_t) when 'IDA_LICENCE' then exists (select 1 from cst.ida_licence n where n.id = v_of and n.tenant_id = v_t)
      when 'IDA_NEED' then exists (select 1 from cst.ida_need n where n.id = v_of and n.tenant_id = v_t) when 'IDA_CONTENT' then exists (select 1 from cst.ida_content n where n.id = v_of and n.tenant_id = v_t)
      when 'REGIME_MOVE' then exists (select 1 from cst.regime_move n where n.id = v_of and n.tenant_id = v_t)
      when 'YEARLY_REPORT' then exists (select 1 from cst.yearly_report n where n.id = v_of and n.tenant_id = v_t) when 'SETTLEMENT' then exists (select 1 from cst.settlement n where n.id = v_of and n.tenant_id = v_t) end, false) then raise exception 'The record of this paper was not found'; end if;
  if nullif(trim(p ->> 'file_name'), '') is null then raise exception 'The file has no name'; end if;
  if v_path is null or not starts_with(v_path, v_t || '/papers/' || v_of || '/') then raise exception 'The file is not in the folder of this record' using errcode = '42501'; end if;
  select (s.metadata ->> 'size')::bigint as size, s.metadata ->> 'mimetype' as mime into o from storage.objects s where s.bucket_id = 'documents' and s.name = v_path;
  if not found then raise exception 'The file did not arrive. Send it again.'; end if;
  insert into cst.paper (tenant_id, about, about_id, kind, file_name, storage_path, mime_type, size_bytes) values (v_t, v_about, v_of, p ->> 'kind', left(trim(p ->> 'file_name'), 255), v_path, o.mime, o.size) returning id into v_id;
  return v_id;
exception
  when unique_violation then raise exception 'This file is already with the record';
  when check_violation or not_null_violation then raise exception 'Choose the kind of paper';
end $function$;

CREATE OR REPLACE FUNCTION public.fn_cst_paper_remove(p_id bigint, p_note text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid; f cst.paper;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_manager_tenant();
  if nullif(trim(p_note), '') is null then raise exception 'Enter the reason'; end if;
  select * into f from cst.paper where id = p_id and tenant_id = v_t and removed_at is null for update;
  if f.id is null then raise exception 'This paper is not with the record any more'; end if;
  -- figures that count as accepted stand on the document of the authority
  if f.kind = 'DECISION' and exists (select 1 from cst.norm n where n.id = f.about_id and n.layer = 'ACCEPTED' and n.status in ('APPROVED', 'REPLACED'))
    and not exists (select 1 from cst.paper x where x.about_id = f.about_id and x.kind = 'DECISION' and x.removed_at is null and x.id <> f.id) then
    raise exception 'The accepted figures stand on this document. Add the right one first.'; end if;
  if f.kind in ('DECISION', 'LICENCE', 'CERTIFICATE') and (exists (select 1 from cst.ida_licence n where n.id = f.about_id and n.status not in ('DRAFT', 'WITHDRAWN')) or exists (select 1 from cst.ida_need n where n.id = f.about_id and n.layer = 'APPROVED' and n.status in ('APPROVED', 'REPLACED'))
      or exists (select 1 from cst.ida_content n where n.id = f.about_id and n.layer in ('ASSESSMENT', 'CERTIFICATE') and n.status in ('APPROVED', 'REPLACED'))
      or exists (select 1 from cst.regime_move n where n.id = f.about_id and n.status in ('APPROVED', 'DONE'))
      or exists (select 1 from cst.settlement n where n.id = f.about_id and n.customs = 'CLOSED') or exists (select 1 from cst.yearly_step n where n.report_id = f.about_id and n.step = 'CUSTOMS_CLOSED' and n.undone_why is null))
    and not exists (select 1 from cst.paper x where x.about_id = f.about_id and x.kind in ('DECISION', 'LICENCE', 'CERTIFICATE') and x.removed_at is null and x.id <> f.id) then
    raise exception 'This record stands on this document. Add the right one first.'; end if;
  update cst.paper set removed_at = now(), removed_by = auth.uid(), removed_why = left(trim(p_note), 2000) where id = f.id;
end $function$;

CREATE OR REPLACE FUNCTION cst.fn_paper_days(p_tenant uuid)
 RETURNS TABLE(kind text, what text, due date)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select 'PROGRAMME', g.name, g.apply_by from cst.support_programme g where g.apply_by is not null and public.fn_module_on(p_tenant, 'EDF')
    and (g.apply_by >= current_date or exists (select 1 from cst.claim c where c.programme_id = g.id and c.tenant_id = p_tenant and c.status in ('DRAFT', 'REVIEW', 'READY')))
  union all
  select 'LICENCE', l.licence_no || ' · ' || l.zone_name, l.valid_to from cst.zone_licence l where l.tenant_id = p_tenant and l.valid_to is not null
    and not exists (select 1 from cst.zone_licence n where n.tenant_id = p_tenant and n.regime = l.regime and upper(trim(n.zone_name)) = upper(trim(l.zone_name)) and coalesce(n.valid_to, 'infinity') > l.valid_to and n.valid_from <= l.valid_to + 1)
  union all select 'IDA_LICENCE', l.licence_no, l.valid_to from cst.ida_licence l where l.tenant_id = p_tenant and l.status in ('ACTIVE', 'SUSPENDED') and l.valid_to is not null and public.fn_module_on(p_tenant, 'IDA')
  union all select 'IDA_FOLLOW_UP', l.licence_no, l.follow_up_on from cst.ida_licence l where l.tenant_id = p_tenant and l.status in ('ACTIVE', 'SUSPENDED') and l.follow_up_on is not null and public.fn_module_on(p_tenant, 'IDA')
  union all select 'IDA_ANSWER', coalesce(e.reference, left(e.result, 60)), e.next_on from cst.ida_event e where e.tenant_id = p_tenant and e.next_on is not null and e.done_on is null and public.fn_module_on(p_tenant, 'IDA')
  union all select 'IDA_APPROVAL', n.need_no || ' · ' || n.document_no, n.last_day from cst.ida_need n where n.tenant_id = p_tenant and n.layer = 'APPROVED' and n.status = 'APPROVED' and public.fn_module_on(p_tenant, 'IDA')
    and exists (select 1 from cst.ida_need_line l cross join lateral cst.fn_ida_free(l.id) f where l.need_id = n.id and (f.free > 0 or f.reserved > 0))
  union all select 'MACHINE', x.name || coalesce(' · ' || x.serial_no, ''), cst.fn_machine_until(x.id) from cst.machine_stay x where x.tenant_id = p_tenant and x.removed_why is null and x.left_on is null and cst.fn_machine_until(x.id) is not null
  union all select 'DEFERRAL', d.declaration_no || ' / ' || l.line_no || ' · ' || m.reference, m.until_day from cst.obligation_move m join cst.declaration_line l on l.id = m.line_id join cst.declaration d on d.id = l.declaration_id
    where m.tenant_id = p_tenant and m.kind = 'DEFERRAL' and m.status = 'APPROVED' and m.until_day >= current_date and not exists (select 1 from cst.obligation_move r where r.reverses_id = m.id and r.status = 'APPROVED')
  union all select 'RENEWAL', g.guarantee_no, g.renew_on from cst.guarantee g join cst.fn_guarantees(p_tenant) f on f.id = g.id where g.renew_on >= current_date and f.used > 0
  union all select 'YEAR_CLOSE', y.code, y.close_by from cst.fiscal_year y where y.tenant_id = p_tenant and y.status = 'OPEN' and y.close_by >= current_date
  union all select 'PERIOD_CLOSE', y.code || ' · ' || p.starts_on || ' – ' || p.ends_on, p.close_by from cst.fiscal_period p join cst.fiscal_year y on y.id = p.year_id where p.tenant_id = p_tenant and p.locked_at is null and p.close_by >= current_date
  union all select 'SETTLEMENT', s.settlement_no, s.due_on from cst.settlement s where s.tenant_id = p_tenant and s.internal <> 'WITHDRAWN' and s.customs <> 'CLOSED' and s.due_on is not null and cst.fn_settlement_paid(s.id) <> 'PAID'
$function$;

alter table cst.paper drop constraint paper_about_check;
alter table cst.paper add constraint paper_about_check check (about in ('NORM', 'IDA_LICENCE', 'IDA_NEED', 'IDA_CONTENT', 'REGIME_MOVE', 'YEARLY_REPORT', 'SETTLEMENT'));

do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proname like 'fn\_fyr\_%' or p.proname like 'fn\_stl\_%') loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

select public.fn_app_change_note('Customs', 'Two new pages for Logistics Managers and admins. YEARLY RECONCILIATION: fiscal years of any length with periods that are closed and reopened with a reason, the material used against the figures the authority accepted on the day of each production, and the yearly report to customs in Arabic and English with its reviews, approval and steps at customs. CUSTOMS SETTLEMENTS: the duty to settle on one import line, the additional charge for each month since the declaration was registered and the VAT on that charge as separate amounts, with part payments, the assessment of customs, disputes and closing.');
