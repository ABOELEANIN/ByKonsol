-- dbstd21_02_data_quality: nightly data quality score (ISO/IEC 25012, ISO 8000). Additive only.
create table if not exists public.data_quality_score (
  id bigint generated always as identity primary key,
  measured_on date not null default current_date,
  scope_kind text not null check (scope_kind in ('platform', 'company')),
  scope_uid text,
  area text not null,
  rule text not null,
  total integer not null check (total >= 0),
  passing integer not null check (passing >= 0 and passing <= total),
  created_at timestamptz not null default now(),
  unique nulls not distinct (measured_on, scope_kind, scope_uid, area, rule)
);
comment on table public.data_quality_score is 'Nightly data quality measurements (ISO/IEC 25012): rows checked and rows passing per rule, per day, platform-wide or per client company.';
comment on column public.data_quality_score.scope_kind is 'platform = all data; company = one client company (scope_uid = core.organizations.org_uid).';
comment on column public.data_quality_score.rule is 'Rule key, see docs/data/quality.md.';
comment on column public.data_quality_score.passing is 'Rows that pass the rule; score = passing / total.';
create index if not exists ix_data_quality_score_day on public.data_quality_score (measured_on desc, area);
alter table public.data_quality_score enable row level security;
drop policy if exists dq_read_admin on public.data_quality_score;
create policy dq_read_admin on public.data_quality_score for select to authenticated using ((select public.is_platform_admin()));
revoke all on public.data_quality_score from anon, authenticated;
grant select on public.data_quality_score to authenticated;

create or replace function public.fn_data_quality_measure()
returns integer
language plpgsql security definer set search_path = public, pg_temp
as $$
declare n integer;
begin
  delete from public.data_quality_score where measured_on = current_date;
  insert into public.data_quality_score (scope_kind, scope_uid, area, rule, total, passing)
  -- organizations: platform-wide
  select 'platform', null::text, 'organizations', r.rule, count(*), count(*) filter (where r.ok)
  from core.organizations o
  cross join lateral (values
    ('org_name_en', coalesce(trim(o.legal_name_en), '') <> ''),
    ('org_country', o.country_code is not null and o.country_code <> 'XX'),
    ('org_identifier', exists (select 1 from core.org_identifiers i where i.org_uid = o.org_uid)),
    ('org_location', exists (select 1 from core.org_locations l where l.org_uid = o.org_uid))
  ) r(rule, ok)
  where coalesce(o.is_active, true)
  group by r.rule
  union all
  -- partner terms: per client company
  select 'company', p.company_uid, 'partner_terms', r.rule, count(*), count(*) filter (where r.ok)
  from core.company_partner_roles p
  cross join lateral (values
    ('terms_currency', p.currency is not null),
    ('terms_payment', p.payment_terms_code is not null),
    ('terms_incoterm', p.default_incoterm is not null)
  ) r(rule, ok)
  where coalesce(p.is_active, true)
  group by p.company_uid, r.rule
  union all
  -- items: per client company
  select 'company', i.company_uid, 'items', r.rule, count(*), count(*) filter (where r.ok)
  from item.item i
  cross join lateral (values
    ('item_name', coalesce(trim(i.description), '') <> '' and i.description not ilike 'CHK ITM%'),
    ('item_unit', i.base_uom is not null),
    ('item_hs_code', coalesce(i.is_service, false) or coalesce(i.hs_code, '') <> ''),
    ('item_type', i.type_code is not null)
  ) r(rule, ok)
  where not coalesce(i.is_template, false)
  group by i.company_uid, r.rule
  union all
  -- order lines: platform-wide (purchase + sales)
  select 'platform', null::text, 'order_lines', r.rule, count(*), count(*) filter (where r.ok)
  from (select item_code, item_ref, qty, uom, unit_price from public.purchase_order_lines
        union all select item_code, item_ref, qty, uom, unit_price from public.sales_order_lines) l
  cross join lateral (values
    ('line_item', l.item_ref is not null or coalesce(l.item_code, '') <> ''),
    ('line_qty', coalesce(l.qty, 0) > 0),
    ('line_unit', l.uom is not null),
    ('line_price', l.unit_price is not null)
  ) r(rule, ok)
  group by r.rule
  union all
  -- declaration lines: platform-wide
  select 'platform', null::text, 'declaration_lines', r.rule, count(*), count(*) filter (where r.ok)
  from cst.declaration_line d
  cross join lateral (values
    ('decl_hs_code', coalesce(d.hs_code, '') <> ''),
    ('decl_origin', d.origin_country is not null),
    ('decl_value', d.customs_value is not null)
  ) r(rule, ok)
  group by r.rule
  union all
  -- traceability: business tables with change logging
  select 'platform', null::text, 'traceability', 'table_change_logged', count(*),
         count(*) filter (where exists (select 1 from pg_trigger g where g.tgrelid = c.oid and not g.tgisinternal and g.tgname like 'zz_audit%'))
  from pg_class c join pg_namespace s on s.oid = c.relnamespace
  where s.nspname in ('core', 'item', 'ops', 'cst') and c.relkind in ('r', 'p') and not c.relispartition;
  get diagnostics n = row_count;
  return n;
end $$;
comment on function public.fn_data_quality_measure() is 'Computes today''s data quality score into public.data_quality_score (nightly cron data-quality-score).';
revoke all on function public.fn_data_quality_measure() from public, anon, authenticated;

create or replace function public.fn_data_quality_latest()
returns table (measured_on date, area text, rule text, total bigint, passing bigint, score numeric, prev_score numeric)
language sql stable security definer set search_path = public, pg_temp
as $$
  with d as (select max(measured_on) d from public.data_quality_score),
  p as (select max(measured_on) d from public.data_quality_score where measured_on < (select d from d)),
  agg as (
    select s.measured_on, s.area, s.rule, sum(s.total) total, sum(s.passing) passing
    from public.data_quality_score s
    where s.measured_on in ((select d from d), (select d from p))
    group by 1, 2, 3
  )
  select a.measured_on, a.area, a.rule, a.total, a.passing,
         round(100.0 * a.passing / nullif(a.total, 0), 1),
         (select round(100.0 * b.passing / nullif(b.total, 0), 1) from agg b where b.area = a.area and b.rule = a.rule and b.measured_on = (select d from p))
  from agg a
  where a.measured_on = (select d from d) and (select public.is_platform_admin())
  order by a.area, a.rule
$$;
comment on function public.fn_data_quality_latest() is 'Latest data quality score per rule with the previous day''s score, for Portal Super Admin / Portal Admins.';
revoke all on function public.fn_data_quality_latest() from public, anon;
grant execute on function public.fn_data_quality_latest() to authenticated;

select cron.schedule('data-quality-score', '40 2 * * *', 'select public.fn_data_quality_measure()');
select public.fn_data_quality_measure();
