-- Release 28 (programme V7.0, sections 16, 17 and 19). What was used beyond the accepted figures is counted for each production order and each import
-- line: too little of one never pays for too much of another. Every difference gets a record of its own, a settlement takes its amounts from these
-- records, and a fiscal year closes only when each of them has an answer.

-- 1. When the law lets differences be set off against each other ----------------------------------------------------------------------------------
create table cst.netting_rule (
  id bigint generated always as identity primary key,
  regime text not null check (regime in ('TEMP_ADMISSION', 'FREE_ZONE', 'ECONOMIC_ZONE', 'DRAWBACK')),
  scope text not null check (scope in ('APPROVAL', 'LINE')),
  basis text not null check (length(trim(basis)) between 1 and 1000),
  source_id uuid not null references cst.reg_source (id),
  valid_from date not null,
  valid_to date,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check (valid_to >= valid_from),
  unique (regime, valid_from)
);
comment on table cst.netting_rule is '[Rules for setting differences off|Customs|regime|regime,scope,basis,valid_from,valid_to] Where the law lets less use of one production order pay for more use of another, within one import line and one approval (APPROVAL) or one import line (LINE). Counts only while its official source is confirmed. Never across import lines.';
create index ix_netting_rule_source on cst.netting_rule (source_id);
create trigger trg_10_append_only before update or delete on cst.netting_rule for each row execute function goods_services.guard_append_only();

-- a rule is confirmed by its official source alone: neither a law firm's page nor an organization's own word is the law
create function cst.fn_source_confirmed(p_source uuid) returns boolean language sql stable set search_path = '' as $$
  select coalesce((select s.verified_on is not null and s.evidence = 'OFFICIAL' and coalesce(s.effective_to, 'infinity') >= current_date from cst.reg_source s where s.id = p_source), false)
$$;
create function cst.fn_netting(p_regime text, p_day date) returns text language sql stable set search_path = '' as $$
  select r.scope from cst.netting_rule r where r.regime = p_regime and r.valid_from <= p_day and coalesce(r.valid_to, 'infinity') >= p_day and cst.fn_source_confirmed(r.source_id) order by r.valid_from desc limit 1
$$;

-- 2. The reconciliation, order by order ------------------------------------------------------------------------------------------------------------
/* One row for each production order, material, lot and stage. Each finished order uses the figures that were accepted on the day it was finished. When an
   order used several lots, its accepted quantity is shared out by what each gave. A material without accepted figures has no difference: it has a flag. */
create function cst.fn_year_orders(p_tenant uuid, p_from date, p_to date)
returns table (order_id uuid, order_no text, finished_on date, site_code text, product text, material text, stage text, lot_no text, regime text, line_id uuid, norm_id uuid, produced numeric, opening numeric, issued numeric, added numeric, returned numeric, content numeric, closing numeric,
  scrap numeric, waste numeric, loss numeric, by_product numeric, other_out numeric, unexplained numeric, standard numeric, submitted numeric, accepted numeric, actual numeric, excess numeric, favourable numeric, unit_duty numeric, unit_vat numeric, currency text, flags text[])
language plpgsql stable set search_path = '' as $$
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
    a as (select s.*, round(f1.gross * s.share, 10) as std, round(f2.gross * s.share, 10) as sub, round(f3.gross * s.share, 10) as acc, cst.fn_lot_regime(g.customs_regime::text) as reg, g.declaration_line_id as dline,
        s.done and s.norm is null and s.used > 0 as no_norm, s.done and s.norm is not null and f3.gross is null and s.used > 0 as not_in,
        -- material without its lot, although this organization holds lots of it that customs watches
        s.lot_no is null and s.used > 0 and exists (select 1 from goods_services.lot z where z.organization_uid = v_co and z.item_code = s.item_code and z.declaration_line_id is not null and cst.fn_lot_regime(z.customs_regime::text) <> 'HOME_USE') as no_lot
      from s left join fig f1 on f1.order_id = s.order_id and f1.mat = s.item_code and f1.layer = 'STANDARD' left join fig f2 on f2.order_id = s.order_id and f2.mat = s.item_code and f2.layer = 'SUBMITTED'
        left join fig f3 on f3.order_id = s.order_id and f3.mat = s.item_code and f3.layer = 'ACCEPTED' left join goods_services.lot g on g.organization_uid = v_co and g.item_code = s.item_code and g.lot_no = s.lot_no),
    d as (select a.*, case when a.no_norm or a.not_in then null else greatest(0, a.used - coalesce(a.acc, 0)) end as over, case when a.no_norm or a.not_in then null when a.done then greatest(0, coalesce(a.acc, 0) - a.used) else 0 end as under from a),
    -- duty and VAT of one unit of an import line, in the currency of customs: of all that was declared, also when not all of it came into stock
    tax as (select b.line_id as id, max(b.assessed) filter (where b.component = 'DUTY') as duty, max(b.assessed) filter (where b.component = 'VAT') as vat from cst.fn_obligations(p_tenant) b where b.component in ('DUTY', 'VAT') group by 1),
    unit as (select l.id, x.duty / nullif(q.qty, 0) as duty, x.vat / nullif(q.qty, 0) as vat, h.tax_currency::text as cur from cst.declaration_line l join cst.declaration h on h.id = l.declaration_id left join tax x on x.id = l.id
      cross join lateral (select greatest(sum(z.qty), max(case when l.uom is null or l.uom = i.base_uom then l.quantity end)) as qty from goods_services.lot z join goods_services.goods_services i on i.organization_uid = z.organization_uid and i.item_code = z.item_code where z.organization_uid = v_co and z.declaration_line_id = l.id) q
      where l.id in (select d.dline from d))
  select d.order_id, d.no, case when d.done then d.ended end, d.site, d.prod, d.item_code, d.stage, d.lot_no, d.reg, d.dline, d.norm, case when d.done then d.made else 0 end, d.opening, d.issued, d.added, d.returned, d.content, d.closing, d.scrap, d.waste, d.loss, d.by_product, d.other_out, d.unexplained,
    d.std, d.sub, d.acc, d.used, d.over, d.under, u.duty, u.vat, u.cur,
    array_remove(array[case when d.no_norm then 'NO_ACCEPTANCE' end, case when d.not_in then 'NOT_IN_ACCEPTANCE' end, case when d.over > 0 then 'OVER_ACCEPTED' end, case when coalesce(d.unexplained, 0) <> 0 then 'NOT_EXPLAINED' end, case when d.no_lot then 'NO_LOT' end,
      case when d.reg <> 'HOME_USE' and d.dline is null then 'NO_DECLARATION' end, case when d.over > 0 and d.dline is not null and d.reg <> 'HOME_USE' and u.duty is null then 'NO_DUTY' end], null)
  from d left join unit u on u.id = d.dline;
end $$;

-- the same, added up for one product, material, stage and lot. Too much stays too much, whatever another order saved: both are shown
drop function cst.fn_year_rows(uuid, date, date);
create function cst.fn_year_rows(p_tenant uuid, p_from date, p_to date)
returns table (site_code text, product text, material text, stage text, lot_no text, uom text, regime text, treatment text, line_id uuid, norm_ids uuid[], produced numeric, opening numeric, issued numeric, added numeric, returned numeric, content numeric, closing numeric,
  scrap numeric, waste numeric, loss numeric, by_product numeric, other_out numeric, unexplained numeric, standard numeric, submitted numeric, accepted numeric, actual numeric, excess numeric, duty numeric, vat numeric, currency text, flags text[], favourable numeric, set_off numeric, orders jsonb)
language sql stable set search_path = '' as $$
  with o as materialized (select * from cst.fn_year_orders(p_tenant, p_from, p_to)),
    n as (select o.*, cst.fn_netting(o.regime, p_to) as net_by from o),
    -- set off within one approval; without a confirmed rule nothing is
    k as (select n.site_code, n.product, n.material, n.stage, n.lot_no, n.regime, n.line_id, n.net_by, case when n.net_by = 'APPROVAL' then n.norm_id end as norm, sum(n.excess) as over, sum(n.favourable) as under from n group by 1, 2, 3, 4, 5, 6, 7, 8, 9),
    off as (select k.site_code, k.product, k.material, k.stage, k.lot_no, k.regime, k.line_id, sum(case when k.net_by is null then 0 else least(coalesce(k.over, 0), coalesce(k.under, 0)) end) as qty from k group by 1, 2, 3, 4, 5, 6, 7),
    g as (select o.site_code, o.product, o.material, o.stage, o.lot_no, o.regime, o.line_id, array_agg(distinct o.norm_id) filter (where o.norm_id is not null) as norms, sum(o.produced) as produced, sum(o.opening) as opening, sum(o.issued) as issued, sum(o.added) as added, sum(o.returned) as returned,
        sum(o.content) as content, sum(o.closing) as closing, sum(o.scrap) as scrap, sum(o.waste) as waste, sum(o.loss) as loss, sum(o.by_product) as by_product, sum(o.other_out) as other_out, sum(o.unexplained) as unexplained, sum(o.standard) as standard, sum(o.submitted) as submitted, sum(o.accepted) as accepted,
        sum(o.actual) as actual, case when bool_or(o.excess is null) and coalesce(sum(o.excess), 0) = 0 then null else sum(o.excess) end as excess, sum(o.favourable) as favourable, max(o.unit_duty) as unit_duty, max(o.unit_vat) as unit_vat, max(o.currency) as currency,
        jsonb_agg(jsonb_strip_nulls(jsonb_build_object('order_id', o.order_id, 'order_no', o.order_no, 'finished_on', o.finished_on, 'norm_id', o.norm_id, 'produced', o.produced, 'standard', o.standard, 'submitted', o.submitted, 'accepted', o.accepted, 'actual', o.actual, 'excess', o.excess, 'favourable', o.favourable,
          'scrap', o.scrap, 'waste', o.waste, 'loss', o.loss, 'unexplained', o.unexplained, 'flags', o.flags)) order by o.finished_on, o.order_no) as orders
      from o group by 1, 2, 3, 4, 5, 6, 7)
  select g.site_code, g.product, g.material, g.stage, g.lot_no, i.base_uom::text, g.regime, case when g.line_id is null or g.regime = 'HOME_USE' then 'INFORMATION' when g.regime = 'DRAWBACK' then 'OVERCLAIM' else 'DUTY_DUE' end, g.line_id, coalesce(g.norms, '{}'), g.produced, g.opening, g.issued, g.added, g.returned,
    g.content, g.closing, g.scrap, g.waste, g.loss, g.by_product, g.other_out, g.unexplained, g.standard, g.submitted, g.accepted, g.actual, g.excess, case when g.line_id is not null and g.regime <> 'HOME_USE' then round(g.unit_duty * (g.excess - z.qty), 2) end,
    case when g.line_id is not null and g.regime <> 'HOME_USE' then round(g.unit_vat * (g.excess - z.qty), 2) end, g.currency,
    (select coalesce(array_agg(distinct f order by f), '{}') from o x cross join unnest(x.flags) f where (x.site_code, x.product, x.material, x.stage, x.lot_no, x.regime, x.line_id) is not distinct from (g.site_code, g.product, g.material, g.stage, g.lot_no, g.regime, g.line_id)), g.favourable, z.qty, g.orders
  from g join off z on (z.site_code, z.product, z.material, z.stage, z.lot_no, z.regime, z.line_id) is not distinct from (g.site_code, g.product, g.material, g.stage, g.lot_no, g.regime, g.line_id)
    left join goods_services.goods_services i on i.organization_uid = core.tenant_org(p_tenant) and i.item_code = g.material
  order by g.product, g.material, g.regime, g.lot_no, g.stage
$$;

-- a report made before today keeps its lines as they were; the new columns stay empty there
alter table cst.yearly_line add column favourable numeric(28,10), add column set_off numeric(28,10) not null default 0;
comment on column cst.yearly_line.favourable is 'What production orders used less than accepted. It is shown beside what others used too much and takes nothing off it.';
comment on column cst.yearly_line.set_off is 'What a confirmed rule of the law lets be set off within the import line; 0 without such a rule';
alter table cst.yearly_report add column fingerprint text;
comment on column cst.yearly_report.fingerprint is 'The numbers of the reconciliation when the report was prepared. When they are different today, something was written down afterwards and a new version is needed.';

create table cst.yearly_order (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references core.organizations (organization_id),
  yearly_line_id bigint not null references cst.yearly_line (id) on delete cascade,
  order_id uuid not null,
  order_no text not null,
  finished_on date,
  norm_id uuid references cst.norm (id),
  produced numeric(28,10), standard numeric(28,10), submitted numeric(28,10), accepted numeric(28,10), actual numeric(28,10), excess numeric(28,10), favourable numeric(28,10), scrap numeric(28,10), waste numeric(28,10), loss numeric(28,10), unexplained numeric(28,10),
  flags text[] not null default '{}'
);
comment on table cst.yearly_order is '[Production orders in yearly reports to customs|Customs|order_no|order_no,finished_on,accepted,actual,excess,favourable] What each production order gave to a line of a yearly report, with the accepted figures of its own day. Too much of one order and too little of another stay beside each other.';
create index ix_yearly_order_line on cst.yearly_order (yearly_line_id);
create index ix_yearly_order_tenant on cst.yearly_order (tenant_id);
create index ix_yearly_order_norm on cst.yearly_order (norm_id);

-- 3. A record for every difference -----------------------------------------------------------------------------------------------------------------
create table cst.exposure (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  exposure_no text not null,
  year_id uuid not null references cst.fiscal_year (id),
  report_id uuid not null references cst.yearly_report (id),
  yearly_line_id bigint references cst.yearly_line (id),
  kind text not null check (kind in ('EXCESS', 'NO_ACCEPTANCE', 'NOT_IN_ACCEPTANCE', 'NOT_EXPLAINED', 'NO_LOT', 'NO_DECLARATION', 'NO_DUTY')),
  line_id uuid references cst.declaration_line (id),
  registered_on date,
  site_code text, product text not null, material text not null, stage text, lot_no text,
  regime text not null,
  uom text,
  qty numeric(28,10) not null check (qty >= 0),
  duty numeric(18,2) not null default 0 check (duty >= 0),
  vat numeric(18,2) not null default 0 check (vat >= 0),
  currency text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, exposure_no),
  unique nulls not distinct (year_id, kind, line_id, site_code, product, material, stage, lot_no),
  check (kind = 'EXCESS' or duty + vat = 0)
);
comment on table cst.exposure is '[Differences to settle with customs|Customs|exposure_no|exposure_no,kind,product,material,lot_no,qty,duty,vat] Every difference that a yearly report found on one line of one import declaration, with the duty and VAT on it, and every gap that stops the numbers. Each needs an answer before the fiscal year closes: a settlement, or a decision with its paper.';
create index ix_exposure_report on cst.exposure (report_id);
create index ix_exposure_line on cst.exposure (line_id);
create index ix_exposure_yearly_line on cst.exposure (yearly_line_id);

create table cst.exposure_event (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references core.organizations (organization_id),
  exposure_id uuid not null references cst.exposure (id),
  what text not null check (what in ('FOUND', 'CHANGED', 'GONE')),
  report_id uuid not null references cst.yearly_report (id),
  qty_before numeric(28,10), qty numeric(28,10) not null, duty_before numeric(18,2), duty numeric(18,2) not null, vat_before numeric(18,2), vat numeric(18,2) not null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
comment on table cst.exposure_event is '[History of differences to settle|Customs|what|what,qty_before,qty,duty_before,duty] What a new version of a yearly report changed in a difference. Only added to.';
create index ix_exposure_event_exposure on cst.exposure_event (exposure_id);
create index ix_exposure_event_tenant on cst.exposure_event (tenant_id);
create index ix_exposure_event_report on cst.exposure_event (report_id);
create trigger trg_10_append_only before update or delete on cst.exposure_event for each row execute function goods_services.guard_append_only();

-- an answer other than a payment: waived, exempt, explained. It needs a paper and a second person
create table cst.exposure_answer (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  exposure_id uuid not null references cst.exposure (id),
  kind text not null check (kind in ('WAIVED', 'EXEMPT', 'EXPLAINED', 'OTHER')),
  qty numeric(28,10) not null check (qty >= 0),
  duty numeric(18,2) not null check (duty >= 0),
  vat numeric(18,2) not null check (vat >= 0),
  reference text not null check (length(trim(reference)) between 1 and 200),
  reason text not null check (length(trim(reason)) between 1 and 2000),
  status text not null default 'PROPOSED' check (status in ('PROPOSED', 'APPROVED', 'REFUSED', 'TAKEN_BACK')),
  prepared_by uuid default auth.uid(),
  decided_by uuid,
  decided_at timestamptz,
  decided_why text check (length(decided_why) <= 2000),
  created_at timestamptz not null default now()
);
comment on table cst.exposure_answer is '[Answers to differences without a payment|Customs|kind|kind,duty,vat,reference,status] Why a difference is not paid: customs waived it, it is exempt, or it is explained. It counts when a second person approved it on the paper of the authority.';
create index ix_exposure_answer_exposure on cst.exposure_answer (exposure_id);
create index ix_exposure_answer_tenant on cst.exposure_answer (tenant_id);

-- which differences a settlement pays for
create table cst.settlement_exposure (
  settlement_id uuid not null references cst.settlement (id) on delete cascade,
  exposure_id uuid not null references cst.exposure (id),
  tenant_id uuid not null references core.organizations (organization_id),
  qty numeric(28,10) not null check (qty >= 0),
  duty numeric(18,2) not null check (duty >= 0),
  vat numeric(18,2) not null check (vat >= 0),
  primary key (settlement_id, exposure_id)
);
comment on table cst.settlement_exposure is '[Differences in settlements|Customs|exposure_id|qty,duty,vat] The part of each difference that a settlement with customs pays for. The amounts are worked out from the difference, never typed in.';
create index ix_settlement_exposure_exposure on cst.settlement_exposure (exposure_id);
create index ix_settlement_exposure_tenant on cst.settlement_exposure (tenant_id);

alter table cst.settlement add column from_report boolean not null default false;
comment on column cst.settlement.from_report is 'The amounts were worked out from the differences of the yearly report. False with a report: typed in before that was so.';
-- one line may be settled in parts now: what is left of the difference sets the limit
drop index cst.ux_settlement_year_line;
create index ix_settlement_year on cst.settlement (year_id, line_id);

do $$
declare t text;
begin
  foreach t in array array['netting_rule', 'yearly_order', 'exposure', 'exposure_event', 'exposure_answer', 'settlement_exposure'] loop
    execute format('alter table cst.%I enable row level security', t);
    execute format('revoke all on cst.%I from public, anon, authenticated', t);
    execute format('grant select on cst.%I to authenticated', t);
    if t = 'netting_rule' then execute 'create policy read_all on cst.netting_rule for select to authenticated using (true)';
    else execute format('create policy tenant_read on cst.%I for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), ''{}''::uuid[])))', t); end if;
    execute format('create policy "managers: read" on cst.%I as restrictive for select to authenticated using ((select public.fn_is_manager()))', t);
    execute format('create policy "modules of the person" on cst.%I as restrictive for select to authenticated using (not (select public.fn_my_module_off(''CST'')))', t);
    perform audit.fn_attach(format('cst.%I', t)::regclass, '{}');
  end loop;
end $$;

/* Where every difference stands. held: in a settlement that is not closed yet; done: settled, paid and closed by customs, or answered with a paper; left: what nobody has taken up. A gap has no amount: it is
   answered by an approved explanation, or gone in the next version of the report. */
create function cst.fn_exposures(p_tenant uuid, p_year uuid default null)
returns table (id uuid, held_duty numeric, held_vat numeric, done_duty numeric, done_vat numeric, left_qty numeric, left_duty numeric, left_vat numeric, state text) language sql stable set search_path = '' as $$
  with e as (select x.* from cst.exposure x where x.tenant_id = p_tenant and (p_year is null or x.year_id = p_year)),
    s as (select z.exposure_id, sum(z.qty) as qty, sum(z.duty) as duty, sum(z.vat) as vat, coalesce(sum(z.duty) filter (where q.done), 0) as done_duty, coalesce(sum(z.vat) filter (where q.done), 0) as done_vat from cst.settlement_exposure z join cst.settlement t on t.id = z.settlement_id and t.internal <> 'WITHDRAWN'
      cross join lateral (select t.customs = 'CLOSED' and cst.fn_settlement_paid(t.id) = 'PAID' as done) q where z.exposure_id in (select e.id from e) group by 1),
    a as (select w.exposure_id, sum(w.qty) as qty, sum(w.duty) as duty, sum(w.vat) as vat, coalesce(sum(w.qty) filter (where w.status = 'APPROVED'), 0) as done_qty, coalesce(sum(w.duty) filter (where w.status = 'APPROVED'), 0) as done_duty, coalesce(sum(w.vat) filter (where w.status = 'APPROVED'), 0) as done_vat
      from cst.exposure_answer w where w.status in ('PROPOSED', 'APPROVED') and w.exposure_id in (select e.id from e) group by 1),
    k as (select e.*, coalesce(s.qty, 0) + coalesce(a.qty, 0) as t_qty, coalesce(s.duty, 0) + coalesce(a.duty, 0) as t_duty, coalesce(s.vat, 0) + coalesce(a.vat, 0) as t_vat, coalesce(s.done_duty, 0) + coalesce(a.done_duty, 0) as d_duty, coalesce(s.done_vat, 0) + coalesce(a.done_vat, 0) as d_vat, coalesce(a.done_qty, 0) as a_qty
      from e left join s on s.exposure_id = e.id left join a on a.exposure_id = e.id)
  select k.id, k.t_duty - k.d_duty, k.t_vat - k.d_vat, k.d_duty, k.d_vat, greatest(0, k.qty - k.t_qty), greatest(0, k.duty - k.t_duty), greatest(0, k.vat - k.t_vat),
    case when k.qty = 0 then 'GONE' when k.kind <> 'EXCESS' then case when k.a_qty >= k.qty then 'DONE' when k.t_qty >= k.qty then 'IN_WORK' else 'OPEN' end
      when k.d_duty >= k.duty and k.d_vat >= k.vat then 'DONE' when k.t_duty >= k.duty and k.t_vat >= k.vat then 'IN_WORK' else 'OPEN' end
  from k
$$;

-- the differences of the current report: new ones are added, the others take the new numbers and remember the old ones
create function cst.fn_exposures_keep(p_report uuid) returns void language plpgsql set search_path = '' as $$
declare r cst.yearly_report; y cst.fiscal_year; z record; e cst.exposure; v_nr integer; v_id uuid;
begin
  select * into r from cst.yearly_report where id = p_report; select * into y from cst.fiscal_year where id = r.year_id;
  select count(*) into v_nr from cst.exposure where year_id = y.id;
  for z in with b as (select l.*, h.lodged_at::date as registered from cst.yearly_line l left join cst.declaration_line x on x.id = l.line_id left join cst.declaration h on h.id = x.declaration_id where l.report_id = p_report and (l.regime <> 'HOME_USE' or 'NO_LOT' = any (l.flags))),
      -- drawback: only what customs has really paid back can have been too much, and it is counted once for the whole import line
      back as (select o.line_id, max(o.refunded) as refunded from cst.fn_obligations(r.tenant_id) o where o.component = 'DUTY' group by 1),
      over as (select b.*, case when b.treatment = 'OVERCLAIM' then greatest(0, least(b.duty, coalesce(k.refunded, 0) - (sum(b.duty) over (partition by b.line_id, b.treatment order by b.id) - b.duty))) else b.duty end as due from b left join back k on k.line_id = b.line_id where b.excess - b.set_off > 0),
      w as (select 'EXCESS' as kind, o.id, o.line_id, o.registered, o.site_code, o.product, o.material, o.stage, o.lot_no, o.regime, o.uom, o.excess - o.set_off as qty, o.due as duty, case when o.treatment = 'OVERCLAIM' then 0 else coalesce(o.vat, 0) end as vat, o.currency from over o where coalesce(o.due, 0) + case when o.treatment = 'OVERCLAIM' then 0 else coalesce(o.vat, 0) end > 0
        union all select f, b.id, b.line_id, b.registered, b.site_code, b.product, b.material, b.stage, b.lot_no, b.regime, b.uom, abs(case f when 'NOT_EXPLAINED' then b.unexplained when 'NO_DUTY' then b.excess else b.actual end), 0, 0, b.currency from b cross join unnest(b.flags) f where f <> 'OVER_ACCEPTED')
    select w.*, x.id as old_id from w left join cst.exposure x on x.year_id = y.id and (x.kind, x.line_id, x.site_code, x.product, x.material, x.stage, x.lot_no) is not distinct from (w.kind, w.line_id, w.site_code, w.product, w.material, w.stage, w.lot_no) where w.qty > 0 order by w.id, w.kind loop
    if z.old_id is null then
      v_nr := v_nr + 1;
      insert into cst.exposure (tenant_id, exposure_no, year_id, report_id, yearly_line_id, kind, line_id, registered_on, site_code, product, material, stage, lot_no, regime, uom, qty, duty, vat, currency)
        values (r.tenant_id, y.code || '-' || lpad(v_nr::text, 4, '0'), y.id, r.id, z.id, z.kind, z.line_id, z.registered, z.site_code, z.product, z.material, z.stage, z.lot_no, z.regime, z.uom, z.qty, z.duty, z.vat, z.currency) returning id into v_id;
      insert into cst.exposure_event (tenant_id, exposure_id, what, report_id, qty, duty, vat) values (r.tenant_id, v_id, 'FOUND', r.id, z.qty, z.duty, z.vat);
    else
      select * into e from cst.exposure where id = z.old_id for update;
      if (e.qty, e.duty, e.vat) is distinct from (z.qty::numeric(28,10), z.duty::numeric(18,2), z.vat::numeric(18,2)) then
        insert into cst.exposure_event (tenant_id, exposure_id, what, report_id, qty_before, qty, duty_before, duty, vat_before, vat) values (r.tenant_id, e.id, 'CHANGED', r.id, e.qty, z.qty, e.duty, z.duty, e.vat, z.vat);
      end if;
      update cst.exposure set report_id = r.id, yearly_line_id = z.id, registered_on = z.registered, regime = z.regime, uom = z.uom, qty = z.qty, duty = z.duty, vat = z.vat, currency = z.currency, updated_at = now() where id = e.id;
    end if;
  end loop;
  -- what the new version does not find any more stays as a record of 0
  for e in select * from cst.exposure where year_id = y.id and report_id <> r.id and qty > 0 for update loop
    insert into cst.exposure_event (tenant_id, exposure_id, what, report_id, qty_before, qty, duty_before, duty, vat_before, vat) values (r.tenant_id, e.id, 'GONE', r.id, e.qty, 0, e.duty, 0, e.vat, 0);
    update cst.exposure set report_id = r.id, yearly_line_id = null, qty = 0, duty = 0, vat = 0, updated_at = now() where id = e.id;
  end loop;
end $$;

-- the numbers of a reconciliation as one short text: when it changes, the report no longer says what is in the books
create function cst.fn_year_print(p_tenant uuid, p_from date, p_to date) returns text language sql stable set search_path = '' as $$
  select md5(coalesce(string_agg(concat_ws('|', o.order_id, o.material, o.stage, o.lot_no, o.regime, o.line_id, o.norm_id, trim_scale(o.produced), trim_scale(o.accepted), trim_scale(o.actual), trim_scale(o.closing), trim_scale(o.unexplained), round(o.unit_duty, 6), round(o.unit_vat, 6)), chr(10)
    order by o.order_id, o.material, o.stage nulls first, o.lot_no nulls first), '')) from cst.fn_year_orders(p_tenant, p_from, p_to) o
$$;

-- a settlement of a report stands on its differences, whoever writes it: never more than one of them holds, and its own amounts are their sum
create function cst.trg_settlement_from_report() returns trigger language plpgsql security definer set search_path = '' as $$
declare s cst.settlement; v_id uuid := coalesce(to_jsonb(new) ->> 'settlement_id', to_jsonb(new) ->> 'id')::uuid; v_duty numeric; v_vat numeric; v_no text;
begin
  select * into s from cst.settlement where id = v_id;
  if s.id is null or not s.from_report or s.internal = 'WITHDRAWN' then return null; end if;
  select coalesce(sum(z.duty), 0), coalesce(sum(z.vat), 0) into v_duty, v_vat from cst.settlement_exposure z where z.settlement_id = v_id;
  if exists (select 1 from cst.settlement_exposure z join cst.exposure e on e.id = z.exposure_id where z.settlement_id = v_id and (e.line_id is distinct from s.line_id or e.tenant_id <> s.tenant_id or e.year_id is distinct from s.year_id)) or (v_duty, v_vat) <> (case when s.principal > 0 then s.principal else s.other_duty end, s.vat_on_duty) then
    raise exception 'The amounts of settlement % are not those of its differences', s.settlement_no using errcode = '23514';
  end if;
  return null;
end $$;
create constraint trigger trg_60_from_report after insert or update on cst.settlement deferrable initially deferred for each row execute function cst.trg_settlement_from_report();
create constraint trigger trg_60_from_report after insert or update on cst.settlement_exposure deferrable initially deferred for each row execute function cst.trg_settlement_from_report();
create function cst.trg_exposure_limit() returns trigger language plpgsql security definer set search_path = '' as $$
declare e cst.exposure; v_duty numeric; v_vat numeric;
begin
  -- the row is locked: two at the same moment come one after the other
  select * into e from cst.exposure where id = new.exposure_id for update;
  select coalesce(sum(z.duty), 0), coalesce(sum(z.vat), 0) into v_duty, v_vat from cst.settlement_exposure z join cst.settlement t on t.id = z.settlement_id and t.internal <> 'WITHDRAWN' where z.exposure_id = e.id;
  select v_duty + coalesce(sum(w.duty), 0), v_vat + coalesce(sum(w.vat), 0) into v_duty, v_vat from cst.exposure_answer w where w.exposure_id = e.id and w.status in ('PROPOSED', 'APPROVED');
  if v_duty > e.duty or v_vat > e.vat then raise exception 'Difference % is % of duty and % of VAT, and more than that would be settled', e.exposure_no, e.duty, e.vat using errcode = '23514'; end if;
  return null;
end $$;
create trigger trg_50_limit after insert or update of duty, vat on cst.settlement_exposure for each row execute function cst.trg_exposure_limit();
create trigger trg_50_limit after insert on cst.exposure_answer for each row execute function cst.trg_exposure_limit();
revoke all on function cst.trg_settlement_from_report(), cst.trg_exposure_limit() from public, anon, authenticated;

-- the day an import was registered carries the charge of its settlements: it does not move under them
create function cst.trg_registration_stays() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from cst.declaration_line l where l.declaration_id = new.id and (exists (select 1 from cst.settlement s where s.line_id = l.id and s.internal <> 'WITHDRAWN') or exists (select 1 from cst.exposure e where e.line_id = l.id and e.qty > 0))) then
    raise exception 'Import % was registered on %. Differences or settlements count from this day: it cannot be changed.', old.declaration_no, old.lodged_at::date using errcode = '23514';
  end if;
  return new;
end $$;
revoke all on function cst.trg_registration_stays() from public, anon, authenticated;
create trigger trg_20_registration_stays before update of lodged_at on cst.declaration for each row when (old.lodged_at is not null and new.lodged_at is distinct from old.lodged_at) execute function cst.trg_registration_stays();
-- 4. Preparing the report, answering its differences, closing the year ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.fn_fyr_report_make(p_year uuid, p_note text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid; y cst.fiscal_year; v_old cst.yearly_report; v_id uuid; z record; v_line bigint;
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
  insert into cst.yearly_report (tenant_id, year_id, version, note, fingerprint, lots, head) select v_t, y.id, coalesce(v_old.version, 0) + 1, left(nullif(trim(p_note), ''), 2000), cst.fn_year_print(v_t, y.starts_on, y.ends_on), cst.fn_year_lots(v_t, y.starts_on, y.ends_on),
    jsonb_build_object('name_en', o.legal_name_en, 'name_ar', o.legal_name_ar, 'tax_id', o.tax_id, 'org_uid', o.org_uid, 'code', y.code, 'starts_on', y.starts_on, 'ends_on', y.ends_on,
      'licences', coalesce((select jsonb_agg(jsonb_build_object('kind', c.kind, 'licence_no', c.licence_no, 'site_code', c.site_code, 'valid_from', c.valid_from, 'valid_to', c.valid_to) order by c.kind, c.licence_no) from cst.ida_licence c where c.tenant_id = v_t and c.status in ('ACTIVE', 'REPLACED', 'EXPIRED') and coalesce(c.valid_from, y.starts_on) <= y.ends_on and coalesce(c.valid_to, y.ends_on) >= y.starts_on), '[]'))
    from core.organizations o where o.organization_id = v_t returning id into v_id;
  for z in select * from cst.fn_year_rows(v_t, y.starts_on, y.ends_on) loop
    insert into cst.yearly_line (tenant_id, report_id, site_code, product, material, stage, lot_no, uom, regime, treatment, line_id, norm_ids, produced, opening, issued, added, returned, content, closing, scrap, waste, loss, by_product, other_out, unexplained, standard, submitted, accepted, actual, excess, duty, vat, currency, flags, favourable, set_off)
      values (v_t, v_id, z.site_code, z.product, z.material, z.stage, z.lot_no, z.uom, z.regime, z.treatment, z.line_id, z.norm_ids, z.produced, z.opening, z.issued, z.added, z.returned, z.content, z.closing, z.scrap, z.waste, z.loss, z.by_product, z.other_out, z.unexplained, z.standard, z.submitted, z.accepted, z.actual, z.excess, z.duty, z.vat, z.currency, z.flags, z.favourable, z.set_off) returning id into v_line;
    insert into cst.yearly_order (tenant_id, yearly_line_id, order_id, order_no, finished_on, norm_id, produced, standard, submitted, accepted, actual, excess, favourable, scrap, waste, loss, unexplained, flags)
      select v_t, v_line, o.order_id, o.order_no, o.finished_on, o.norm_id, o.produced, o.standard, o.submitted, o.accepted, o.actual, o.excess, o.favourable, o.scrap, o.waste, o.loss, o.unexplained, coalesce(o.flags, '{}')
      from jsonb_to_recordset(z.orders) o (order_id uuid, order_no text, finished_on date, norm_id uuid, produced numeric, standard numeric, submitted numeric, accepted numeric, actual numeric, excess numeric, favourable numeric, scrap numeric, waste numeric, loss numeric, unexplained numeric, flags text[]);
  end loop;
  if not exists (select 1 from cst.yearly_line l where l.report_id = v_id) then raise exception 'Nothing was made in this year: write down the production first'; end if;
  perform cst.fn_exposures_keep(v_id);
  return v_id;
end $function$;


-- an answer to a difference that is not a payment. The whole of what is left, or a part of it
create function public.fn_exp_answer_save(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_t uuid; e cst.exposure; x record; v_id uuid; v_qty numeric := nullif(p ->> 'qty', '')::numeric; v_part numeric;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_manager_tenant();
  select * into e from cst.exposure where id = nullif(p ->> 'exposure_id', '')::uuid and tenant_id = v_t for update;
  if e.id is null then raise exception 'Difference not found'; end if;
  if exists (select 1 from cst.fiscal_year y where y.id = e.year_id and y.status = 'CLOSED') then raise exception 'This fiscal year is closed. Reopen it first, with a reason.'; end if;
  if nullif(trim(p ->> 'reference'), '') is null then raise exception 'Enter the number of the paper'; end if;
  if nullif(trim(p ->> 'reason'), '') is null then raise exception 'Enter the reason'; end if;
  select * into x from cst.fn_exposures(v_t, e.year_id) f where f.id = e.id;
  if x.left_qty = 0 then raise exception 'Nothing of this difference is left to answer'; end if;
  if v_qty <= 0 then raise exception 'Enter a quantity above 0'; end if;
  if v_qty > x.left_qty then raise exception 'Only % of this difference are left', trim_scale(x.left_qty); end if;
  v_part := coalesce(v_qty, x.left_qty) / x.left_qty;
  insert into cst.exposure_answer (tenant_id, exposure_id, kind, qty, duty, vat, reference, reason) values (v_t, e.id, p ->> 'kind', coalesce(v_qty, x.left_qty), round(x.left_duty * v_part, 2), round(x.left_vat * v_part, 2), left(trim(p ->> 'reference'), 200), left(trim(p ->> 'reason'), 2000)) returning id into v_id;
  return v_id;
exception when check_violation or not_null_violation then raise exception 'Choose the kind of answer';
end $$;

create function public.fn_exp_answer_step(p_id uuid, p_action text, p_note text default null) returns void language plpgsql security definer set search_path = '' as $$
declare v_t uuid; w cst.exposure_answer;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_manager_tenant();
  select * into w from cst.exposure_answer where id = p_id and tenant_id = v_t for update;
  if w.id is null then raise exception 'Answer not found'; end if;
  if exists (select 1 from cst.exposure e join cst.fiscal_year y on y.id = e.year_id where e.id = w.exposure_id and y.status = 'CLOSED') then raise exception 'This fiscal year is closed. Reopen it first, with a reason.'; end if;
  if p_action = 'APPROVE' and w.status = 'PROPOSED' then
    perform cst.fn_two_people(v_t, w.prepared_by);
    if not exists (select 1 from cst.paper f where f.about_id = w.id and f.kind in ('DECISION', 'CERTIFICATE') and f.removed_at is null) then raise exception 'Add the document of the authority first'; end if;
  elsif p_action = 'REFUSE' and w.status = 'PROPOSED' or p_action = 'TAKE_BACK' and w.status = 'APPROVED' then
    if nullif(trim(p_note), '') is null then raise exception 'Enter the reason'; end if;
  else raise exception 'This step does not fit the answer as it is now'; end if;
  update cst.exposure_answer set status = case p_action when 'APPROVE' then 'APPROVED' when 'REFUSE' then 'REFUSED' else 'TAKEN_BACK' end, decided_by = auth.uid(), decided_at = now(), decided_why = left(nullif(trim(p_note), ''), 2000) where id = w.id;
end $$;

/* What still stands between a fiscal year and its closing, in the order in which it is worked off. Nothing here is a judgement of a person: each row is counted in the books. */
create function cst.fn_year_open(p_year uuid) returns table (nr integer, code text, n bigint, what text) language plpgsql stable set search_path = '' as $$
declare y cst.fiscal_year; r cst.yearly_report; v_made boolean; v_print text;
begin
  select * into y from cst.fiscal_year where id = p_year;
  select * into r from cst.yearly_report x where x.year_id = y.id and x.status = 'CURRENT';
  v_print := cst.fn_year_print(y.tenant_id, y.starts_on, y.ends_on); v_made := v_print <> md5('');
  return query
    select v.* from (
      select 1, 'PERIODS', count(*), string_agg(z.starts_on::text, ', ' order by z.starts_on) from cst.fiscal_period z where z.year_id = y.id and z.locked_at is null
      union all select 2, 'NO_REPORT', case when v_made and r.id is null then 1 else 0 end, null
      union all select 3, 'REPORT_OLD', case when r.id is not null and r.fingerprint is distinct from v_print then 1 else 0 end, 'v' || r.version
      union all select 4, 'STEPS', count(*), string_agg(k.step, ', ' order by k.nr) from unnest('{APPROVAL,SUBMITTED,ACKNOWLEDGED,CUSTOMS_CLOSED,FINANCE_ACKNOWLEDGED,POSTING_CHECKED}'::text[]) with ordinality k (step, nr)
        where r.id is not null and not exists (select 1 from cst.yearly_step s where s.report_id = r.id and s.step = k.step and s.undone_why is null)
      union all select 5, 'SETTLEMENTS', count(*), string_agg(s.settlement_no, ', ' order by s.settlement_no) from cst.settlement s where s.year_id = y.id and s.internal <> 'WITHDRAWN' and (s.customs <> 'CLOSED' or cst.fn_settlement_paid(s.id) <> 'PAID')
      union all select case when e.kind = 'EXCESS' then 6 else 7 end, case when e.kind = 'EXCESS' then 'DIFFERENCES' else 'GAPS' end, count(*), string_agg(e.exposure_no, ', ' order by e.exposure_no) from cst.exposure e join cst.fn_exposures(y.tenant_id, y.id) f on f.id = e.id where f.state in ('OPEN', 'IN_WORK') group by 1, 2
      union all select 8, 'GUARANTEES', count(distinct g.id), string_agg(distinct g.guarantee_no, ', ') from cst.guarantee g join cst.guarantee_move m on m.guarantee_id = g.id join cst.declaration_line l on l.declaration_id = m.declaration_id join cst.exposure e on e.line_id = l.id and e.year_id = y.id and e.kind = 'EXCESS' and e.qty > 0
        where not exists (select 1 from cst.yearly_step s where s.report_id = r.id and s.step = 'GUARANTEE_ADJUSTED' and s.undone_why is null)
      union all select 9, 'CUSTODY', count(*), string_agg(c.regime || ' ' || c.first_day || ' – ' || c.last_day, ', ' order by c.first_day) from cst.custody_period c where c.tenant_id = y.tenant_id and c.last_day between y.starts_on and y.ends_on and c.status <> 'CLOSED'
      union all select 10, 'COSTS', count(*), string_agg(s.settlement_no, ', ' order by s.settlement_no) from cst.settlement s where s.year_id = y.id and s.internal <> 'WITHDRAWN' and s.customs in ('ACCEPTED', 'CLOSED') and public.fn_module_on(y.tenant_id, 'LCM')
        and (exists (select 1 from cst.fn_to_adjust(s.id) t where t.amount <> 0) or exists (select 1 from cst.cost_adjustment a where a.settlement_id = s.id and a.status not in ('RECONCILED', 'CLOSED', 'WITHDRAWN')))) v (nr, code, n, what)
    where v.n > 0 order by 1;
end $$;

CREATE OR REPLACE FUNCTION public.fn_fyr_close(p_year uuid, p_close boolean, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid; y cst.fiscal_year; r cst.yearly_report; o record;
begin
  perform public.fn_need_module('ICA', 'CST');
  v_t := cst.fn_manager_tenant();
  select * into y from cst.fiscal_year where id = p_year and tenant_id = v_t for update;
  if y.id is null then raise exception 'Fiscal year not found'; end if;
  if coalesce(p_close, true) = (y.status = 'CLOSED') then raise exception 'This was done already'; end if;
  if p_close then
    select * into r from cst.yearly_report x where x.year_id = y.id and x.status = 'CURRENT';
    select * into o from cst.fn_year_open(y.id) limit 1;
    if o.code = 'PERIODS' then raise exception 'Close every period of the year first';
    elsif o.code = 'NO_REPORT' then raise exception 'Prepare the yearly report first';
    elsif o.code = 'REPORT_OLD' then raise exception 'Something was written down after the yearly report was prepared. Prepare a new version.';
    elsif o.code = 'STEPS' then raise exception 'Customs has to close the year and Finance has to confirm it first';
    elsif o.code = 'SETTLEMENTS' then raise exception 'A settlement of this year is still open';
    elsif o.code = 'DIFFERENCES' then raise exception 'Differences without an answer: %. Settle them, or add the decision of the authority.', o.what;
    elsif o.code = 'GAPS' then raise exception 'Something is missing in the numbers of the year: %. Correct it, or add the decision of the authority.', o.what;
    elsif o.code = 'GUARANTEES' then raise exception 'Write down how guarantee % was adjusted', o.what;
    elsif o.code = 'CUSTODY' then raise exception 'The custody period % has not been counted and closed', o.what;
    elsif o.code = 'COSTS' then raise exception 'Finance has not booked the landed cost of settlement %', o.what; end if;
    perform cst.fn_two_people(v_t, coalesce(r.prepared_by, y.created_by));
  elsif nullif(trim(p_note), '') is null then raise exception 'Enter the reason'; end if;
  update cst.fiscal_year set status = case when p_close then 'CLOSED' else 'OPEN' end, updated_at = now() where id = y.id;
  insert into cst.fiscal_event (tenant_id, year_id, what, note) values (v_t, y.id, case when p_close then 'YEAR_CLOSED' else 'YEAR_REOPENED' end, left(nullif(trim(p_note), ''), 2000));
end $function$;


-- 5. Settlements take their amounts from the differences ---------------------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.fn_stl_save(p jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid; v_id uuid := nullif(p ->> 'id', '')::uuid; s cst.settlement; d record; r cst.charge_rule; v_line uuid; v_year uuid; v_report uuid; v_product text; v_duty numeric; v_taken numeric; v_came numeric; v_asked numeric;
  v_principal numeric := round(coalesce(nullif(p ->> 'principal', '')::numeric, 0), 2); v_vat numeric := round(coalesce(nullif(p ->> 'vat_on_duty', '')::numeric, 0), 2); v_other numeric := round(coalesce(nullif(p ->> 'other_duty', '')::numeric, 0), 2);
  v_required date := cst.fn_day(p ->> 'required_on'); v_due date := nullif(p ->> 'due_on', '')::date; v_qty numeric := nullif(p ->> 'qty', '')::numeric; v_from date; b record; v_part numeric; v_all jsonb := '[]'; v_back boolean;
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
  if v_report is null and (v_principal < 0 or v_vat < 0 or v_other < 0 or v_principal + v_vat + v_other = 0) then raise exception 'Enter the duty, the VAT or the other amount that is due'; end if;
  if v_qty <= 0 then raise exception 'Enter a quantity above 0'; end if;
  select h.regime, h.lodged_at::date as registered, h.released_at::date as released, h.tax_currency::text as currency, l.quantity, l.uom into d from cst.declaration_line l join cst.declaration h on h.id = l.declaration_id
    where l.id = v_line and h.tenant_id = v_t and h.direction = 'IMPORT' and h.status not in ('DRAFT', 'CANCELLED');
  if not found then raise exception 'Choose the line of an import declaration'; end if;
  if d.registered is null then raise exception 'This declaration has no day of registration. The charge counts from it.'; end if;
  if v_report is not null then select x.year_id into v_year from cst.yearly_report x where x.id = v_report and x.tenant_id = v_t; if v_year is null then raise exception 'Report not found'; end if; end if;
  perform 1 from cst.declaration_line l where l.id = v_line for update;
  v_back := d.regime = 'DRAWBACK';
  if v_report is not null then
    -- the amounts come from the differences that the report found on this line, not from the person who writes the settlement
    delete from cst.settlement_exposure where settlement_id = v_id;
    select jsonb_agg(jsonb_build_object('id', e.id, 'qty', f.left_qty, 'duty', f.left_duty, 'vat', f.left_vat) order by e.exposure_no), sum(f.left_qty) into v_all, v_asked from cst.exposure e join cst.fn_exposures(v_t, v_year) f on f.id = e.id
      where e.year_id = v_year and e.line_id = v_line and e.kind = 'EXCESS' and (v_product is null or e.product = v_product) and f.left_duty + f.left_vat > 0;
    if v_all is null then raise exception 'Everything the report found on this line is already settled for the year, or has another answer'; end if;
    if v_qty > v_asked then raise exception 'Only % of the difference are left to settle', trim_scale(v_asked); end if;
    v_part := coalesce(v_qty, v_asked) / v_asked;
    select jsonb_agg(jsonb_build_object('id', x ->> 'id', 'qty', round((x ->> 'qty')::numeric * v_part, 10), 'duty', round((x ->> 'duty')::numeric * v_part, 2), 'vat', round((x ->> 'vat')::numeric * v_part, 2))) into v_all from jsonb_array_elements(v_all) x;
    select sum((x ->> 'duty')::numeric), sum((x ->> 'vat')::numeric) into v_duty, v_taken from jsonb_array_elements(v_all) x;
    if nullif(p ->> 'principal', '') is not null and not v_back and v_principal <> v_duty or nullif(p ->> 'vat_on_duty', '') is not null and v_vat <> v_taken or v_other <> 0 and (not v_back or v_other <> v_duty) then
      raise exception 'The report works out % of duty and % of VAT for this. These amounts are not typed in.', v_duty, v_taken; end if;
    v_qty := coalesce(v_qty, v_asked); v_vat := v_taken; v_principal := case when v_back then 0 else v_duty end; v_other := case when v_back then v_duty else 0 end;
  end if;
  -- never more than the duty of this line that is still owed, all settlements together: the same duty is not asked for twice
  select max(c.assessed) as assessed, max(c.assessed + c.increased - c.reduced - c.exempt - c.paid) as owed, max(c.outstanding) as outstanding into b from cst.fn_obligations(v_t) c where c.line_id = v_line and c.component = 'DUTY';
  v_duty := b.assessed;
  -- what other settlements hold and have not paid yet; what they paid is gone from the duty that is owed
  select coalesce(sum(greatest(0, z.amount - z.paid)), 0), coalesce(sum(x.qty), 0) into v_taken, v_asked from cst.settlement x cross join lateral (select q.amount, q.paid from cst.fn_settlement_sums(x.id) q where q.code = 'DUTY_PRINCIPAL_DUE') z where x.line_id = v_line and x.internal <> 'WITHDRAWN' and x.id is distinct from v_id;
  if v_duty is null and v_principal > 0 then raise exception 'The duty of this line is not known yet'; end if;
  -- goods that left with too much material in them were discharged too early: what the report found is owed all the same
  if v_principal > (case when v_report is null then b.outstanding else b.owed end) - v_taken then raise exception 'The duty of this line is %, and % of it is still owed. Other settlements hold % of it.', v_duty, case when v_report is null then b.outstanding else b.owed end, v_taken; end if;
  select sum(g.qty) into v_came from goods_services.lot g where g.organization_uid = core.tenant_org(v_t) and g.declaration_line_id = v_line;
  if v_qty + v_asked > coalesce(v_came, d.quantity) then raise exception 'Only % came in on this line, and other settlements hold % of it', coalesce(v_came, d.quantity), v_asked; end if;
  r := cst.fn_charge_rule(v_t, d.regime, v_required);
  if r.id is null then raise exception 'There is no rule of the monthly charge for this day'; end if;
  v_from := case r.starts_at when 'RELEASED' then d.released when 'DUE' then v_due else d.registered end;
  if v_from is null then raise exception 'The rule counts from a day that is not known yet: the release or the day it is due'; end if;
  if v_required < d.registered then raise exception 'A settlement is not asked for before the goods were declared'; end if;
  if v_id is null then
    insert into cst.settlement (tenant_id, settlement_no, line_id, year_id, report_id, product, cause, qty, uom, principal, vat_on_duty, other_duty, currency, rule_id, counts_from, counts_until, found_on, required_on, due_on, from_report)
      values (v_t, trim(p ->> 'settlement_no'), v_line, v_year, v_report, v_product, left(trim(p ->> 'cause'), 1000), v_qty, coalesce(nullif(p ->> 'uom', ''), d.uom), v_principal, v_vat, v_other, d.currency, r.id, v_from, nullif(p ->> 'counts_until', '')::date, nullif(p ->> 'found_on', '')::date, v_required, v_due, v_report is not null) returning id into v_id;
    perform cst.fn_settlement_note(v_id, 'PREPARED', current_date, null, null);
  else
    update cst.settlement set settlement_no = trim(p ->> 'settlement_no'), cause = left(trim(p ->> 'cause'), 1000), qty = v_qty, principal = v_principal, vat_on_duty = v_vat, other_duty = v_other, rule_id = r.id, counts_from = v_from, counts_until = nullif(p ->> 'counts_until', '')::date,
      found_on = nullif(p ->> 'found_on', '')::date, required_on = v_required, due_on = v_due, prepared_by = auth.uid(), updated_at = now(), from_report = v_report is not null where id = v_id;
  end if;
  insert into cst.settlement_exposure (settlement_id, exposure_id, tenant_id, qty, duty, vat) select v_id, (x ->> 'id')::uuid, v_t, (x ->> 'qty')::numeric, (x ->> 'duty')::numeric, (x ->> 'vat')::numeric from jsonb_array_elements(v_all) x where v_report is not null;
  return v_id;
exception
  when unique_violation then raise exception 'This number is already used';
  when check_violation then raise exception 'Check the days and the amounts';
end $function$;


-- What customs assessed and we accepted goes into the ledger of obligations. Duty and VAT that the ledger still holds as owed only become due; what it does not hold any more, because goods were discharged or duty was paid back, is added
create or replace function cst.fn_settlement_post(p_id uuid) returns void language plpgsql set search_path = '' as $$
declare s cst.settlement; x record; v_mine numeric; v_owed numeric; v_more numeric;
begin
  select * into s from cst.settlement where id = p_id;
  for x in select y.component, sum(y.amount) as amount, sum(y.paid) as paid, y.component in ('DUTY', 'VAT') as in_books from (select case z.code when 'ADDITIONAL_CUSTOMS_CHARGE' then 'MONTHLY_CHARGE' when 'VAT_ON_ADDITIONAL_CUSTOMS_CHARGE' then 'VAT_ON_MONTHLY_CHARGE' when 'OTHER_DUTY_ADJUSTMENT' then 'OTHER_DUTY' when 'DUTY_PRINCIPAL_DUE' then 'DUTY' else 'VAT' end as component, z.amount, z.paid from cst.fn_settlement_sums(p_id) z) y group by 1 loop
    select coalesce(sum(case m.kind when 'INCREASE' then m.amount else -m.amount end), 0) into v_mine from cst.obligation_move m where m.line_id = s.line_id and m.component = x.component and m.reference = s.settlement_no and m.kind in ('INCREASE', 'REDUCTION') and m.status = 'APPROVED';
    v_owed := 0;
    if x.in_books then
      -- what the ledger holds as owed without this settlement, less what other accepted settlements still take from it
      select coalesce(max(o.outstanding), 0) + x.paid - v_mine into v_owed from cst.fn_obligations(s.tenant_id) o where o.line_id = s.line_id and o.component = x.component;
      select v_owed - coalesce(sum(greatest(0, q.amount - q.paid)), 0) into v_owed from cst.settlement t cross join lateral cst.fn_settlement_sums(t.id) q
        where t.line_id = s.line_id and t.id <> s.id and t.internal <> 'WITHDRAWN' and t.customs in ('ACCEPTED', 'CLOSED') and q.code = case x.component when 'DUTY' then 'DUTY_PRINCIPAL_DUE' else 'OTHER_VAT_ADJUSTMENT' end;
    end if;
    v_more := greatest(0, x.amount - greatest(0, coalesce(v_owed, 0))) - v_mine;
    if v_more <> 0 then
      insert into cst.obligation_move (tenant_id, line_id, component, kind, amount, happened_on, reference, rule, status, created_by, decided_by, decided_at)
        values (s.tenant_id, s.line_id, x.component, case when v_more > 0 then 'INCREASE' else 'REDUCTION' end, abs(v_more), current_date, s.settlement_no, 'Settlement with customs', 'APPROVED', s.prepared_by, auth.uid(), now());
    end if;
  end loop;
end $$;

CREATE OR REPLACE FUNCTION public.fn_stl_home()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_manager_tenant();
  return jsonb_build_object('organization', v_t,
    'settlements', coalesce((select jsonb_agg(cst.fn_settlement_view(s.id) order by s.created_at desc) from cst.settlement s where s.tenant_id = v_t), '[]'),
    'rules', coalesce((select jsonb_agg(to_jsonb(r) - 'tenant_id' - 'created_by' - 'created_at' - 'source_id' || jsonb_build_object('own', r.tenant_id is not null, 'by', (select u.full_name from public.users u where u.id = r.created_by), 'confirmed', cst.fn_source_confirmed(r.source_id)) order by r.tenant_id is null, r.regime, r.valid_from desc)
      from cst.charge_rule r where r.tenant_id = v_t or r.tenant_id is null), '[]'),
    -- every difference of the yearly reports, where it stands, and what was answered
    'found', coalesce((select jsonb_agg(to_jsonb(e) - 'tenant_id' - 'yearly_line_id' - 'updated_at' - 'created_at' || to_jsonb(f) || jsonb_build_object('year', y.code, 'version', r.version, 'year_open', y.status = 'OPEN', 'treatment', case when e.kind <> 'EXCESS' then 'INFORMATION' when e.regime = 'DRAWBACK' then 'OVERCLAIM' else 'DUTY_DUE' end,
          'declaration_no', d.declaration_no, 'line_no', l.line_no,
          'orders', coalesce((select jsonb_agg(jsonb_build_object('order_no', o.order_no, 'finished_on', o.finished_on, 'accepted', o.accepted, 'actual', o.actual, 'excess', o.excess, 'favourable', o.favourable, 'figures', (select n.norm_no || ' v' || n.version from cst.norm n where n.id = o.norm_id)) order by o.finished_on, o.order_no) from cst.yearly_order o where o.yearly_line_id = e.yearly_line_id), '[]'),
          'settlements', (select string_agg(s.settlement_no, ', ' order by s.settlement_no) from cst.settlement_exposure z join cst.settlement s on s.id = z.settlement_id where z.exposure_id = e.id and s.internal <> 'WITHDRAWN'),
          'history', (select jsonb_agg(jsonb_build_object('id', h.id, 'what', h.what, 'version', (select g.version from cst.yearly_report g where g.id = h.report_id), 'qty_before', h.qty_before, 'qty', h.qty, 'duty_before', h.duty_before, 'duty', h.duty, 'day', h.created_at::date) order by h.id desc) from cst.exposure_event h where h.exposure_id = e.id),
          'answers', coalesce((select jsonb_agg(to_jsonb(w) - 'tenant_id' - 'exposure_id' - 'prepared_by' - 'decided_by' - 'created_at' - 'decided_at' || jsonb_build_object('mine', w.prepared_by = auth.uid(), 'day', w.created_at::date, 'decided_on', w.decided_at::date, 'by', (select u.full_name from public.users u where u.id = w.prepared_by), 'decider', (select u.full_name from public.users u where u.id = w.decided_by), 'papers', cst.fn_papers(w.id)) order by w.created_at desc)
            from cst.exposure_answer w where w.exposure_id = e.id), '[]')) order by y.starts_on desc, e.duty desc, e.exposure_no)
      from cst.exposure e join cst.fn_exposures(v_t) f on f.id = e.id join cst.fiscal_year y on y.id = e.year_id join cst.yearly_report r on r.id = e.report_id left join cst.declaration_line l on l.id = e.line_id left join cst.declaration d on d.id = l.declaration_id where e.tenant_id = v_t), '[]'),
    'lines', coalesce((select jsonb_agg(jsonb_build_object('line_id', l.id, 'declaration_no', d.declaration_no, 'line_no', l.line_no, 'description', coalesce(l.description, l.item_code), 'regime', d.regime, 'registered_on', d.lodged_at::date, 'currency', d.tax_currency, 'duty', o.duty, 'vat', o.vat) order by d.lodged_at desc, d.declaration_no, l.line_no)
      from cst.declaration d join cst.declaration_line l on l.declaration_id = d.id left join (select b.line_id, max(b.assessed) filter (where b.component = 'DUTY') as duty, max(b.assessed) filter (where b.component = 'VAT') as vat from cst.fn_obligations(v_t) b group by 1) o on o.line_id = l.id
      where d.tenant_id = v_t and d.direction = 'IMPORT' and d.status not in ('DRAFT', 'CANCELLED') and d.lodged_at is not null), '[]'));
end $function$;

CREATE OR REPLACE FUNCTION cst.fn_settlement_view(p_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select to_jsonb(s) - 'tenant_id' - 'created_at' - 'updated_at' - 'approved_by' - 'authorised_by' - 'finance_by' - 'prepared_by' || jsonb_build_object('mine', s.prepared_by = auth.uid(), 'prepared', (select u.full_name from public.users u where u.id = s.prepared_by),
    'approver', (select u.full_name from public.users u where u.id = s.approved_by), 'authoriser', (select u.full_name from public.users u where u.id = s.authorised_by), 'finance', (select u.full_name from public.users u where u.id = s.finance_by),
    'declaration_no', d.declaration_no, 'line_no', l.line_no, 'registered_on', d.lodged_at::date, 'released_on', d.released_at::date, 'regime', d.regime, 'item_code', l.item_code, 'description', l.description, 'hs_code', l.hs_code, 'origin', l.origin_country,
    'imported', l.quantity, 'import_uom', l.uom, 'customs_value', l.customs_value, 'value_currency', d.currency, 'fx_rate', d.fx_rate, 'duty_rate', (select max(t.rate_pct) from cst.declaration_tax t where t.line_id = l.id and t.tax_type = 'DUTY'),
    'pof', (select u.unl_name from md.unl u where u.unl_code = d.customs_office), 'pod', (select u.unl_name from md.unl u where u.unl_code = d.discharge_place), 'year', (select y.code from cst.fiscal_year y where y.id = s.year_id),
    'lots', (select string_agg(g.lot_no, ', ' order by g.lot_no) from goods_services.lot g where g.declaration_line_id = l.id), 'calc', cst.fn_settlement_calc(s.id), 'paid', cst.fn_settlement_paid(s.id),
    'rule', (select jsonb_build_object('regime', r.regime, 'valid_from', r.valid_from, 'starts_at', r.starts_at, 'basis', r.basis, 'own', r.tenant_id is not null, 'confirmed', cst.fn_source_confirmed(r.source_id)) from cst.charge_rule r where r.id = s.rule_id),
    'sums', (select jsonb_agg(jsonb_build_object('code', x.code, 'amount', x.amount, 'paid', x.paid, 'assessed', x.assessed)) from cst.fn_settlement_sums(s.id) x),
    'kept', coalesce((select jsonb_agg(jsonb_build_object('stage', a.stage, 'code', a.code, 'amount', a.amount, 'as_of', a.as_of)) from cst.settlement_amount a where a.settlement_id = s.id), '[]'),
    'payments', coalesce((select jsonb_agg(to_jsonb(q) - 'tenant_id' - 'settlement_id' - 'created_by' - 'undone_by' - 'created_at' || jsonb_build_object('by', (select u.full_name from public.users u where u.id = q.created_by)) order by q.paid_on, q.id) from cst.settlement_payment q where q.settlement_id = s.id), '[]'),
    'events', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'action', e.action, 'happened_on', e.happened_on, 'reference', e.reference, 'note', e.note, 'by', (select u.full_name from public.users u where u.id = e.created_by)) order by e.id desc) from cst.settlement_event e where e.settlement_id = s.id), '[]'),
    'differences', coalesce((select jsonb_agg(jsonb_build_object('exposure_no', e.exposure_no, 'material', e.material, 'lot_no', e.lot_no, 'site_code', e.site_code, 'qty', z.qty, 'duty', z.duty, 'vat', z.vat) order by e.exposure_no) from cst.settlement_exposure z join cst.exposure e on e.id = z.exposure_id where z.settlement_id = s.id), '[]'),
    'papers', cst.fn_papers(s.id))
  from cst.settlement s join cst.declaration_line l on l.id = s.line_id join cst.declaration d on d.id = l.declaration_id where s.id = p_id
$function$;

CREATE OR REPLACE FUNCTION public.fn_fyr_home()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
        'settlements', (select jsonb_build_object('all', count(*), 'open', count(*) filter (where cst.fn_settlement_paid(z.id) <> 'PAID'), 'authorised', count(*) filter (where z.authorised_at is not null), 'assessed', count(*) filter (where z.assessed_on is not null),
            'adjusted', count(*) filter (where cst.fn_adjusted(z.id) >= 2), 'informed', count(*) filter (where cst.fn_adjusted(z.id) >= 3)) from cst.settlement z where z.year_id = y.id and z.internal <> 'WITHDRAWN'),
        'still_open', case when y.status = 'OPEN' and y.ends_on < current_date then (select coalesce(jsonb_agg(jsonb_build_object('code', o.code, 'n', o.n, 'what', o.what) order by o.nr), '[]') from cst.fn_year_open(y.id) o) else '[]' end) order by y.starts_on desc)
      from cst.fiscal_year y where y.tenant_id = v_t), '[]'));
end $function$;

CREATE OR REPLACE FUNCTION public.fn_fyr_rows(p_from date, p_to date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid;
begin
  perform public.fn_need_module('ICA', 'CST');
  v_t := cst.fn_manager_tenant();
  if p_from is null or p_to is null or p_to < p_from then raise exception 'The last day is before the first'; end if;
  return coalesce((select jsonb_agg(to_jsonb(r) - 'norm_ids' - 'orders' || jsonb_build_object('declaration_no', d.declaration_no, 'line_no', l.line_no, 'registered_on', d.lodged_at::date, 'figures', (select string_agg(n.norm_no || ' v' || n.version, ', ' order by n.norm_no, n.version) from cst.norm n where n.id = any (r.norm_ids))))
    from cst.fn_year_rows(v_t, p_from, p_to) r left join cst.declaration_line l on l.id = r.line_id left join cst.declaration d on d.id = l.declaration_id), '[]');
end $function$;

CREATE OR REPLACE FUNCTION public.fn_fyr_report(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid; r cst.yearly_report;
begin
  perform public.fn_need_module('ICA', 'CST');
  v_t := cst.fn_manager_tenant();
  select * into r from cst.yearly_report where id = p_id and tenant_id = v_t;
  if r.id is null then raise exception 'Report not found'; end if;
  return jsonb_build_object('id', r.id, 'version', r.version, 'status', r.status, 'note', r.note, 'day', r.created_at::date, 'head', r.head, 'lots', r.lots,
    'lines', (select coalesce(jsonb_agg(to_jsonb(z) - 'tenant_id' - 'report_id' - 'norm_ids' || jsonb_build_object('product_name', (select g.description from goods_services.goods_services g where g.organization_uid = core.tenant_org(v_t) and g.item_code = z.product), 'material_name', (select g.description from goods_services.goods_services g where g.organization_uid = core.tenant_org(v_t) and g.item_code = z.material),
        'declaration_no', d.declaration_no, 'line_no', l.line_no, 'registered_on', d.lodged_at::date, 'pof', (select u.unl_name from md.unl u where u.unl_code = d.customs_office), 'pod', (select u.unl_name from md.unl u where u.unl_code = d.discharge_place),
        'orders', (select coalesce(jsonb_agg(jsonb_build_object('order_no', o.order_no, 'finished_on', o.finished_on, 'accepted', o.accepted, 'actual', o.actual, 'excess', o.excess, 'favourable', o.favourable, 'figures', (select k.norm_no || ' v' || k.version from cst.norm k where k.id = o.norm_id)) order by o.finished_on, o.order_no), '[]') from cst.yearly_order o where o.yearly_line_id = z.id),
        'figures', (select string_agg(n.norm_no || ' v' || n.version || coalesce(' (' || n.document_no || ')', ''), ', ' order by n.norm_no, n.version) from cst.norm n where n.id = any (z.norm_ids))) order by z.id), '[]')
      from cst.yearly_line z left join cst.declaration_line l on l.id = z.line_id left join cst.declaration d on d.id = l.declaration_id where z.report_id = r.id),
    'approvals', (select coalesce(jsonb_agg(jsonb_build_object('norm_no', n.norm_no, 'version', n.version, 'item_code', n.item_code, 'document_no', n.document_no, 'document_on', n.document_on, 'valid_from', n.valid_from, 'valid_to', n.valid_to) order by n.item_code, n.valid_from), '[]') from cst.norm n where n.id in (select unnest(z.norm_ids) from cst.yearly_line z where z.report_id = r.id)),
    'settlements', (select coalesce(jsonb_agg(cst.fn_settlement_view(s.id) order by s.settlement_no), '[]') from cst.settlement s where s.year_id = r.year_id and s.internal <> 'WITHDRAWN'), 'papers', cst.fn_papers(r.id));
end $function$;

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
      when 'YEARLY_REPORT' then exists (select 1 from cst.yearly_report n where n.id = v_of and n.tenant_id = v_t) when 'SETTLEMENT' then exists (select 1 from cst.settlement n where n.id = v_of and n.tenant_id = v_t)
      when 'EXPOSURE_ANSWER' then exists (select 1 from cst.exposure_answer n where n.id = v_of and n.tenant_id = v_t)
      when 'COST_ADJUSTMENT' then exists (select 1 from cst.cost_adjustment n where n.id = v_of and n.tenant_id = v_t) end, false) then raise exception 'The record of this paper was not found'; end if;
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
      or exists (select 1 from cst.exposure_answer n where n.id = f.about_id and n.status = 'APPROVED')
      or exists (select 1 from cst.settlement n where n.id = f.about_id and n.customs = 'CLOSED') or exists (select 1 from cst.yearly_step n where n.report_id = f.about_id and n.step = 'CUSTOMS_CLOSED' and n.undone_why is null))
    and not exists (select 1 from cst.paper x where x.about_id = f.about_id and x.kind in ('DECISION', 'LICENCE', 'CERTIFICATE') and x.removed_at is null and x.id <> f.id) then
    raise exception 'This record stands on this document. Add the right one first.'; end if;
  update cst.paper set removed_at = now(), removed_by = auth.uid(), removed_why = left(trim(p_note), 2000) where id = f.id;
end $function$;

alter table cst.paper drop constraint paper_about_check;
alter table cst.paper add constraint paper_about_check check (about in ('NORM', 'IDA_LICENCE', 'IDA_NEED', 'IDA_CONTENT', 'REGIME_MOVE', 'YEARLY_REPORT', 'SETTLEMENT', 'COST_ADJUSTMENT', 'EXPOSURE_ANSWER'));

-- 6. Rights, and the reports that exist already ----------------------------------------------------------------------------------------------------
do $$
declare f regprocedure; r record;
begin
  foreach f in array array['public.fn_exp_answer_save(jsonb)', 'public.fn_exp_answer_step(uuid, text, text)']::regprocedure[] loop
    execute format('revoke all on function %s from public, anon', f); execute format('grant execute on function %s to authenticated', f);
  end loop;
  -- their lines stay as they were prepared; the differences on them get their records. Without a fingerprint they need a new version before the year closes
  for r in select x.id from cst.yearly_report x where x.status = 'CURRENT' loop perform cst.fn_exposures_keep(r.id); end loop;
  -- settlements that were typed in for a report are joined to its differences as far as these go
  insert into cst.settlement_exposure (settlement_id, exposure_id, tenant_id, qty, duty, vat)
    select s.id, e.id, s.tenant_id, least(coalesce(s.qty, e.qty), e.qty), least(greatest(s.principal, s.other_duty), e.duty), least(s.vat_on_duty, e.vat) from cst.settlement s join lateral (select x.* from cst.exposure x where x.year_id = s.year_id and x.line_id = s.line_id and x.product is not distinct from coalesce(s.product, x.product) and x.kind = 'EXCESS' order by x.duty desc limit 1) e on true
    where s.report_id is not null and s.internal <> 'WITHDRAWN';
end $$;
