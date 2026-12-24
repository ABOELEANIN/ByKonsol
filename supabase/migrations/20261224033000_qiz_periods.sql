-- Qualified industrial zones (owner's programme V5.0, module QIZ): qualified factories, periods with their exports and purchases, and one
-- result for each rule. The shares are rules with a legal source, never numbers in the code, and no rule is mixed with another one.

-- 1. Tables -------------------------------------------------------------------------------------------------------------------
create table cst.qiz_facility (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  name text not null check (length(trim(name)) between 1 and 200),
  zone text check (length(zone) <= 200),
  qualification_no text check (length(qualification_no) <= 100),
  valid_from date,
  valid_to date check (valid_to >= valid_from),
  suspended_on date,
  note text check (length(note) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table cst.qiz_facility is 'A factory in a qualified industrial zone. It is qualified on a day when it has a number, the day is within its validity, and it is not suspended.';
create unique index ux_qiz_facility on cst.qiz_facility (tenant_id, lower(trim(name)));

create table cst.qiz_rule (
  id uuid primary key default gen_random_uuid(),
  rule_code text not null check (rule_code ~ '^[A-Z][A-Z0-9_]{1,29}$'),
  counts text[] not null check (cardinality(counts) > 0 and counts <@ '{ISRAEL,EGYPT,US,PROCESSING}'::text[]),
  min_pct numeric(9,4) not null check (min_pct > 0 and min_pct <= 100),
  source_id uuid not null references cst.reg_source (id),
  effective_from date not null,
  effective_to date check (effective_to >= effective_from),
  note text check (length(note) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (rule_code, effective_from)
);
comment on table cst.qiz_rule is 'A share of the export value that a period needs at least. counts = which content counts for it. Every rule is worked out by itself. The same for every organization.';
create index ix_qiz_rule_source on cst.qiz_rule (source_id);

create table cst.qiz_period (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  facility_id uuid not null references cst.qiz_facility (id),
  first_day date not null,
  last_day date not null check (last_day >= first_day),
  currency text not null references md.cur (cur_code) on update cascade,
  status text not null default 'OPEN' check (status in ('OPEN', 'CLOSED')),
  result jsonb,
  note text check (length(note) <= 2000),
  prepared_by uuid default auth.uid(),
  closed_by uuid,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((status = 'CLOSED') = (closed_at is not null and result is not null))
);
comment on table cst.qiz_period is 'A period of one factory. How long a period is comes from the zone, not from the app. result = what was worked out when it was closed.';
create index ix_qiz_period_tenant on cst.qiz_period (tenant_id);
create index ix_qiz_period_facility on cst.qiz_period (facility_id);
create index ix_qiz_period_currency on cst.qiz_period (currency);

create table cst.qiz_entry (
  id uuid primary key default gen_random_uuid(),
  period_id uuid not null references cst.qiz_period (id),
  tenant_id uuid not null references core.organizations (organization_id),
  kind text not null check (kind in ('EXPORT', 'INPUT')),
  content text check (content in ('ISRAEL', 'EGYPT', 'US', 'PROCESSING', 'OTHER')),
  day date not null,
  partner text not null check (length(trim(partner)) between 1 and 200),
  document_ref text not null check (length(trim(document_ref)) between 1 and 200),
  description text check (length(description) <= 500),
  amount numeric(18,2) not null check (amount > 0),
  currency text not null references md.cur (cur_code) on update cascade,
  fx_rate numeric(18,8) not null default 1 check (fx_rate > 0),
  evidence_ref text check (length(evidence_ref) <= 200),
  evidence_until date,
  declaration_line_id uuid references cst.declaration_line (id) on delete restrict,
  intermediary text check (length(intermediary) <= 200),
  importer text check (length(importer) <= 200),
  sale_ref text check (length(sale_ref) <= 200),
  transport_ref text check (length(transport_ref) <= 200),
  direct_shipment boolean,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((kind = 'INPUT') = (content is not null)),
  check (kind = 'EXPORT' or (declaration_line_id is null and intermediary is null and importer is null and sale_ref is null and transport_ref is null and direct_shipment is null))
);
comment on table cst.qiz_entry is 'An export of the period (partner = buyer), or a purchase or processing cost whose content may count (partner = supplier). Without valid evidence it does not count.';
comment on column cst.qiz_entry.fx_rate is 'What one unit of currency is worth in the currency of the period.';
create index ix_qiz_entry_period on cst.qiz_entry (period_id);
create index ix_qiz_entry_currency on cst.qiz_entry (currency);
-- one invoice counts once, in one period
create unique index ux_qiz_entry_document on cst.qiz_entry (tenant_id, kind, coalesce(content, ''), lower(trim(partner)), lower(trim(document_ref)));
create unique index ux_qiz_entry_export on cst.qiz_entry (declaration_line_id) where declaration_line_id is not null;

do $$
declare t text; own text := '((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any(coalesce((select public.fn_director_companies()), ''{}''::uuid[])))';
begin
  foreach t in array array['qiz_facility', 'qiz_rule', 'qiz_period', 'qiz_entry'] loop
    execute format('alter table cst.%I enable row level security', t);
    execute format('revoke all on cst.%I from public, anon, authenticated', t);
    execute format('grant select on cst.%I to authenticated', t);
    execute format('create policy tenant_read on cst.%I for select to authenticated using %s', t, case when t = 'qiz_rule' then '(true)' else own end);
    execute format('create policy "managers: read" on cst.%I as restrictive for select to authenticated using ((select public.fn_is_manager()))', t);
    perform audit.fn_attach(format('cst.%I', t)::regclass, '{updated_at}');
  end loop;
end $$;

-- The three shares that the page of the US Department of Commerce names. Nobody has confirmed them, so a result under them has a condition.
insert into cst.qiz_rule (rule_code, counts, min_pct, source_id, effective_from, note)
select v.code, v.counts, v.pct, s.id, '2026-12-23', 'From trade.gov/qiz-egypt, read on 23 December 2026. The page does not say since when it holds or how a period is counted: enter an earlier first day once a source says so.'
from (values ('TOTAL_CONTENT', '{ISRAEL,EGYPT,US,PROCESSING}'::text[], 35), ('ISRAELI_CONTENT', '{ISRAEL}', 10.5), ('EGYPTIAN_CONTENT', '{EGYPT,PROCESSING}', 11.7)) v (code, counts, pct)
join lateral (select r.id from cst.reg_source r where r.module = 'QIZ' and r.jurisdiction = 'US' order by r.created_at limit 1) s on true;

-- 2. Working out --------------------------------------------------------------------------------------------------------------
create function cst.fn_qiz_facility_state(p_facility uuid, p_day date)
returns text language sql stable set search_path to ''
as $$
  select case when f.suspended_on <= p_day then 'SUSPENDED' when f.qualification_no is null or f.valid_from is null then 'NO_EVIDENCE' when p_day < f.valid_from then 'NOT_YET' when p_day > f.valid_to then 'EXPIRED' else 'QUALIFIED' end
  from cst.qiz_facility f where f.id = p_facility
$$;

-- Each rule by itself. Shares are compared before they are rounded. Content without valid evidence does not count, but it is named: when it would
-- be enough, the answer is that evidence is missing.
create function cst.fn_qiz_result(p_period uuid)
returns jsonb
language sql stable set search_path to ''
as $$
  with p as (select * from cst.qiz_period where id = p_period),
  e as (select x.*, x.amount * x.fx_rate as value, case when x.kind = 'INPUT' then x.evidence_ref is not null and (x.evidence_until is null or x.evidence_until >= x.day) else true end as proven from cst.qiz_entry x where x.period_id = p_period),
  t as (select coalesce(sum(value) filter (where kind = 'EXPORT'), 0) as exports, count(*) filter (where kind = 'EXPORT' and cst.fn_qiz_facility_state((select facility_id from p), day) <> 'QUALIFIED') as outside,
      count(*) filter (where kind = 'INPUT' and content <> 'OTHER' and not proven) as unproven from e),
  r as (
    select q.*, s.verified_on is not null as confirmed, coalesce((select sum(e.value) from e where e.kind = 'INPUT' and e.proven and e.content = any (q.counts)), 0) as counted,
      coalesce((select sum(e.value) from e where e.kind = 'INPUT' and not e.proven and e.content = any (q.counts)), 0) as open
    from p join cst.qiz_rule q on q.effective_from <= p.last_day and (q.effective_to is null or q.effective_to >= p.last_day) join cst.reg_source s on s.id = q.source_id
  ),
  w as (select r.*, t.exports, case when t.exports = 0 then 'NOT_ASSESSED' when r.counted * 100 >= r.min_pct * t.exports then case when r.confirmed then 'MET' else 'CONDITIONAL' end
      when (r.counted + r.open) * 100 >= r.min_pct * t.exports then 'EVIDENCE_MISSING' else 'NOT_MET' end as state from r cross join t)
  select jsonb_build_object('exports', t.exports, 'exports_outside', t.outside, 'inputs_unproven', t.unproven,
    'rules', coalesce((select jsonb_agg(jsonb_build_object('rule_code', w.rule_code, 'counts', w.counts, 'min_pct', w.min_pct, 'counted', round(w.counted, 2), 'open', round(w.open, 2), 'needed', round(w.min_pct * w.exports / 100, 2),
      'difference', round(w.counted - w.min_pct * w.exports / 100, 2), 'share', case when w.exports > 0 then round(w.counted * 100 / w.exports, 4) end, 'state', w.state) order by w.rule_code) from w), '[]'),
    'state', case when t.exports = 0 or not exists (select 1 from w) then 'NOT_ASSESSED' when t.outside > 0 then 'FACILITY' when exists (select 1 from w where w.state = 'NOT_MET') then 'NOT_MET'
      when exists (select 1 from w where w.state = 'EVIDENCE_MISSING') then 'EVIDENCE_MISSING' when exists (select 1 from w where w.state = 'CONDITIONAL') then 'CONDITIONAL' else 'MET' end)
  from t
$$;

create function public.fn_qiz_home()
returns jsonb
language plpgsql stable security definer set search_path to ''
as $$
declare v_t uuid := public.current_tenant_id();
begin
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not public.fn_is_manager() then raise exception 'This page is for the Logistics Manager and admins.' using errcode = '42501'; end if;
  return jsonb_build_object('on', public.fn_module_on(v_t, 'QIZ'), 'is_admin', public.is_platform_admin(),
    'facilities', coalesce((select jsonb_agg(to_jsonb(f) - 'tenant_id' - 'created_at' - 'updated_at' || jsonb_build_object('state', cst.fn_qiz_facility_state(f.id, current_date)) order by f.name) from cst.qiz_facility f where f.tenant_id = v_t), '[]'),
    'rules', coalesce((select jsonb_agg(to_jsonb(r) - 'created_at' - 'updated_at' || jsonb_build_object('source', concat_ws(', ', s.authority, s.regulation), 'url', s.url, 'verified_on', s.verified_on) order by r.rule_code, r.effective_from desc) from cst.qiz_rule r join cst.reg_source s on s.id = r.source_id), '[]'),
    'sources', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', concat_ws(', ', s.authority, s.regulation)) order by s.regulation) from cst.reg_source s where s.module = 'QIZ'), '[]'),
    'periods', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'facility_id', p.facility_id, 'facility', f.name, 'first_day', p.first_day, 'last_day', p.last_day, 'currency', p.currency, 'status', p.status, 'note', p.note,
        'days_left', p.last_day - current_date, 'result', coalesce(p.result, cst.fn_qiz_result(p.id))) order by p.last_day desc, f.name) from cst.qiz_period p join cst.qiz_facility f on f.id = p.facility_id where p.tenant_id = v_t), '[]'),
    -- released exports that no period has yet
    'exports', coalesce((select jsonb_agg(to_jsonb(x) order by x.day desc) from (select l.id, d.declaration_no, l.item_code, coalesce(d.released_at, d.lodged_at)::date as day, l.customs_value as amount, d.currency from cst.declaration d join cst.declaration_line l on l.declaration_id = d.id
      where d.tenant_id = v_t and d.direction = 'EXPORT' and d.regime in ('EXPORT', 'QIZ') and d.status = 'RELEASED' and l.customs_value > 0 and not exists (select 1 from cst.qiz_entry e where e.declaration_line_id = l.id) order by d.released_at desc limit 200) x), '[]'));
end $$;

create function public.fn_qiz_entries(p_period uuid)
returns jsonb
language plpgsql stable security definer set search_path to ''
as $$
declare v_t uuid := public.current_tenant_id(); c cst.qiz_period;
begin
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not public.fn_is_manager() then raise exception 'This page is for the Logistics Manager and admins.' using errcode = '42501'; end if;
  select * into c from cst.qiz_period where id = p_period and tenant_id = v_t;
  if c.id is null then raise exception 'Period not found'; end if;
  return coalesce((select jsonb_agg(to_jsonb(e) - 'tenant_id' - 'period_id' - 'created_at' - 'updated_at' || jsonb_build_object('value', round(e.amount * e.fx_rate, 2),
      -- a purchase counts with evidence of its day; an export is checked against the factory, and what its file still lacks is named beside it
      'state', case when e.kind = 'EXPORT' then cst.fn_qiz_facility_state(c.facility_id, e.day) when e.content = 'OTHER' then 'DOES_NOT_COUNT' when e.evidence_ref is null then 'NO_EVIDENCE' when e.evidence_until < e.day then 'EXPIRED' else 'COUNTS' end,
      'missing', case when e.kind = 'EXPORT' then array_remove(array[case when e.transport_ref is null then 'TRANSPORT' end, case when e.direct_shipment is not true then 'DIRECT' end, case when e.intermediary is not null and e.sale_ref is null then 'SALE' end, case when e.importer is null then 'IMPORTER' end], null) end)
    order by e.kind, e.day, e.document_ref) from cst.qiz_entry e where e.period_id = p_period), '[]');
end $$;

-- 3. Writing ------------------------------------------------------------------------------------------------------------------
create function cst.fn_qiz_tenant()
returns uuid
language plpgsql set search_path to ''
as $$
declare v_t uuid := cst.fn_manager_tenant();
begin
  if not public.fn_module_on(v_t, 'QIZ') then raise exception 'This module is switched off for this organization. The Logistics Manager can switch it on in Settings.'; end if;
  return v_t;
end $$;

create function public.fn_qiz_facility_save(p jsonb)
returns uuid
language plpgsql security definer set search_path to ''
as $$
declare v_t uuid := cst.fn_qiz_tenant(); v_id uuid := nullif(p ->> 'id', '')::uuid; v_name text := nullif(trim(p ->> 'name'), ''); v_from date := nullif(p ->> 'valid_from', '')::date; v_to date := nullif(p ->> 'valid_to', '')::date;
begin
  if v_name is null then raise exception 'Enter the name of the factory'; end if;
  if v_to < v_from then raise exception 'The last day is before the first day'; end if;
  perform pg_advisory_xact_lock(hashtextextended('cst.qiz_facility/' || v_t, 0));
  if exists (select 1 from cst.qiz_facility f where f.tenant_id = v_t and lower(trim(f.name)) = lower(v_name) and f.id is distinct from v_id) then raise exception 'You already have a factory with this name'; end if;
  if v_id is null then insert into cst.qiz_facility (tenant_id, name) values (v_t, v_name) returning id into v_id; end if;
  update cst.qiz_facility set name = v_name, zone = nullif(trim(p ->> 'zone'), ''), qualification_no = nullif(trim(p ->> 'qualification_no'), ''), valid_from = v_from, valid_to = v_to, suspended_on = nullif(p ->> 'suspended_on', '')::date,
    note = nullif(trim(p ->> 'note'), ''), updated_at = now() where id = v_id and tenant_id = v_t;
  if not found then raise exception 'Factory not found'; end if;
  return v_id;
end $$;

create function public.fn_qiz_rule_save(p jsonb)
returns uuid
language plpgsql security definer set search_path to ''
as $$
declare v_id uuid := nullif(p ->> 'id', '')::uuid; v_code text := upper(trim(p ->> 'rule_code')); v_counts text[] := array(select jsonb_array_elements_text(coalesce(p -> 'counts', '[]'))); v_pct numeric := nullif(p ->> 'min_pct', '')::numeric; v_from date := nullif(p ->> 'effective_from', '')::date; v_to date := nullif(p ->> 'effective_to', '')::date; v_source uuid := nullif(p ->> 'source_id', '')::uuid; o cst.qiz_rule;
begin
  if not public.is_platform_admin() then raise exception 'Only a portal admin can change the rules of the zones' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('cst.qiz_rule', 0));
  if coalesce(v_code, '') !~ '^[A-Z][A-Z0-9_]{1,29}$' then raise exception 'The code has 2 to 30 letters, digits or _ and begins with a letter'; end if;
  if cardinality(v_counts) = 0 then raise exception 'Choose which content counts'; end if;
  if coalesce(v_pct, 0) <= 0 or v_pct > 100 then raise exception 'Enter a share between 0 and 100'; end if;
  if not exists (select 1 from cst.reg_source s where s.id = v_source and s.module = 'QIZ') then raise exception 'Choose the legal source of the rule'; end if;
  if v_from is null then raise exception 'Enter from which day the rule holds'; end if;
  if v_to < v_from then raise exception 'The last day is before the first day'; end if;
  if v_id is not null then
    select * into o from cst.qiz_rule where id = v_id for update;
    if o.id is null then raise exception 'Rule not found'; end if;
    -- a closed period keeps the rule it was closed with
    if exists (select 1 from cst.qiz_period c where c.status = 'CLOSED' and c.last_day >= o.effective_from and (o.effective_to is null or c.last_day <= o.effective_to))
      and (o.rule_code, o.counts, o.min_pct, o.effective_from) is distinct from (v_code, v_counts, v_pct, v_from) then raise exception 'A closed period used this rule. Enter its last day and add a new one.'; end if;
  end if;
  if exists (select 1 from cst.qiz_rule r where r.rule_code = v_code and r.id is distinct from v_id and daterange(r.effective_from, r.effective_to, '[]') && daterange(v_from, v_to, '[]')) then raise exception 'Another rule with this code holds on some of these days'; end if;
  if v_id is null then insert into cst.qiz_rule (rule_code, counts, min_pct, source_id, effective_from) values (v_code, v_counts, v_pct, v_source, v_from) returning id into v_id; end if;
  update cst.qiz_rule set rule_code = v_code, counts = v_counts, min_pct = v_pct, source_id = v_source, effective_from = v_from, effective_to = v_to, note = nullif(trim(p ->> 'note'), ''), updated_at = now() where id = v_id;
  return v_id;
end $$;

create function public.fn_qiz_period_save(p jsonb)
returns uuid
language plpgsql security definer set search_path to ''
as $$
declare v_t uuid := cst.fn_qiz_tenant(); v_id uuid := nullif(p ->> 'id', '')::uuid; v_f uuid := nullif(p ->> 'facility_id', '')::uuid; v_from date := nullif(p ->> 'first_day', '')::date; v_to date := nullif(p ->> 'last_day', '')::date; v_cur text := upper(trim(p ->> 'currency')); c cst.qiz_period;
begin
  perform 1 from cst.qiz_facility f where f.id = v_f and f.tenant_id = v_t for update;
  if not found then raise exception 'Choose a factory'; end if;
  if v_from is null or v_to is null then raise exception 'Enter the first and the last day'; end if;
  if v_to < v_from then raise exception 'The last day is before the first day'; end if;
  if not exists (select 1 from md.cur x where x.cur_code = v_cur) then raise exception 'Enter a currency, for example EGP'; end if;
  if exists (select 1 from cst.qiz_period x where x.facility_id = v_f and x.id is distinct from v_id and daterange(x.first_day, x.last_day, '[]') && daterange(v_from, v_to, '[]')) then raise exception 'This factory already has a period with some of these days'; end if;
  if v_id is null then
    insert into cst.qiz_period (tenant_id, facility_id, first_day, last_day, currency) values (v_t, v_f, v_from, v_to, v_cur) returning id into v_id;
  else
    select * into c from cst.qiz_period where id = v_id and tenant_id = v_t for update;
    if c.id is null then raise exception 'Period not found'; end if;
    if c.status = 'CLOSED' then raise exception 'This period is closed'; end if;
    if c.currency <> v_cur and exists (select 1 from cst.qiz_entry e where e.period_id = v_id) then raise exception 'The period has entries in its currency already'; end if;
    if exists (select 1 from cst.qiz_entry e where e.period_id = v_id and e.day not between v_from and v_to) then raise exception 'An entry of the period lies outside these days'; end if;
  end if;
  update cst.qiz_period set facility_id = v_f, first_day = v_from, last_day = v_to, currency = v_cur, note = nullif(trim(p ->> 'note'), ''), prepared_by = auth.uid(), updated_at = now() where id = v_id;
  return v_id;
end $$;

create function public.fn_qiz_entry_save(p jsonb)
returns uuid
language plpgsql security definer set search_path to ''
as $$
declare v_t uuid := cst.fn_qiz_tenant(); v_id uuid := nullif(p ->> 'id', '')::uuid; c cst.qiz_period; v_kind text := p ->> 'kind'; v_content text := nullif(p ->> 'content', ''); v_day date := nullif(p ->> 'day', '')::date; v_partner text := nullif(trim(p ->> 'partner'), ''); v_doc text := nullif(trim(p ->> 'document_ref'), '');
  v_amount numeric := nullif(p ->> 'amount', '')::numeric; v_cur text := upper(trim(p ->> 'currency')); v_fx numeric := nullif(p ->> 'fx_rate', '')::numeric; v_line uuid := nullif(p ->> 'declaration_line_id', '')::uuid; v_other text;
begin
  select * into c from cst.qiz_period where id = nullif(p ->> 'period_id', '')::uuid and tenant_id = v_t for update;
  if c.id is null then raise exception 'Period not found'; end if;
  if c.status = 'CLOSED' then raise exception 'This period is closed'; end if;
  if v_kind = 'EXPORT' then v_content := null; elsif v_content is null then raise exception 'Choose which content this is'; end if;
  if v_day is null or v_day not between c.first_day and c.last_day then raise exception 'The day has to be within the period'; end if;
  if v_partner is null then raise exception 'Enter who sold or bought'; end if;
  if v_doc is null then raise exception 'Enter the number of the invoice'; end if;
  if coalesce(v_amount, 0) <= 0 then raise exception 'Enter an amount above 0'; end if;
  if not exists (select 1 from md.cur x where x.cur_code = v_cur) then raise exception 'Enter a currency, for example EGP'; end if;
  if v_cur = c.currency then v_fx := 1; elsif coalesce(v_fx, 0) <= 0 then raise exception 'Enter the exchange rate'; end if;
  if v_line is not null and not (v_kind = 'EXPORT' and exists (select 1 from cst.declaration_line l join cst.declaration d on d.id = l.declaration_id where l.id = v_line and d.tenant_id = v_t and d.direction = 'EXPORT' and d.status = 'RELEASED')) then raise exception 'Choose a released export declaration'; end if;
  select f.name || ', ' || x.first_day || ' – ' || x.last_day into v_other from cst.qiz_entry e join cst.qiz_period x on x.id = e.period_id join cst.qiz_facility f on f.id = x.facility_id
    where e.tenant_id = v_t and e.id is distinct from v_id and ((e.kind = v_kind and e.content is not distinct from v_content and lower(trim(e.partner)) = lower(v_partner) and lower(trim(e.document_ref)) = lower(v_doc)) or e.declaration_line_id = v_line) limit 1;
  if v_other is not null then raise exception 'This invoice or export is already counted: %', v_other; end if;
  if v_id is null then
    insert into cst.qiz_entry (period_id, tenant_id, kind, content, day, partner, document_ref, amount, currency, fx_rate) values (c.id, v_t, v_kind, v_content, v_day, v_partner, v_doc, v_amount, v_cur, v_fx) returning id into v_id;
  end if;
  update cst.qiz_entry set content = v_content, day = v_day, partner = v_partner, document_ref = v_doc, description = nullif(trim(p ->> 'description'), ''), amount = v_amount, currency = v_cur, fx_rate = v_fx, evidence_ref = nullif(trim(p ->> 'evidence_ref'), ''), evidence_until = nullif(p ->> 'evidence_until', '')::date,
    declaration_line_id = v_line, updated_at = now() where id = v_id and period_id = c.id and kind = v_kind;
  if not found then raise exception 'Entry not found'; end if;
  if v_kind = 'EXPORT' then
    update cst.qiz_entry set intermediary = nullif(trim(p ->> 'intermediary'), ''), importer = nullif(trim(p ->> 'importer'), ''), sale_ref = nullif(trim(p ->> 'sale_ref'), ''), transport_ref = nullif(trim(p ->> 'transport_ref'), ''), direct_shipment = nullif(p ->> 'direct_shipment', '')::boolean where id = v_id;
  end if;
  update cst.qiz_period set prepared_by = auth.uid(), updated_at = now() where id = c.id;
  return v_id;
end $$;

create function public.fn_qiz_entry_remove(p_id uuid)
returns void
language plpgsql security definer set search_path to ''
as $$
declare v_t uuid := cst.fn_qiz_tenant(); v_period uuid;
begin
  select e.period_id into v_period from cst.qiz_entry e where e.id = p_id and e.tenant_id = v_t;
  if v_period is null then raise exception 'Entry not found'; end if;
  perform 1 from cst.qiz_period c where c.id = v_period and c.status = 'OPEN' for update;
  if not found then raise exception 'This period is closed'; end if;
  delete from cst.qiz_entry where id = p_id;
  update cst.qiz_period set prepared_by = auth.uid(), updated_at = now() where id = v_period;
end $$;

-- A second person closes the period. A period that does not meet its rules can be closed too, with the reason or what is done about it.
create function public.fn_qiz_period_close(p_period uuid, p_note text)
returns void
language plpgsql security definer set search_path to ''
as $$
declare v_t uuid := cst.fn_qiz_tenant(); c cst.qiz_period; r jsonb;
begin
  select * into c from cst.qiz_period where id = p_period and tenant_id = v_t for update;
  if c.id is null then raise exception 'Period not found'; end if;
  if c.status = 'CLOSED' then raise exception 'This period is closed'; end if;
  if c.last_day >= current_date then raise exception 'This period has not ended yet'; end if;
  perform cst.fn_two_people(v_t, c.prepared_by);
  r := cst.fn_qiz_result(c.id);
  if r ->> 'state' not in ('MET', 'CONDITIONAL') and nullif(trim(p_note), '') is null then raise exception 'The rules are not met. Enter what is done about it.'; end if;
  update cst.qiz_period set status = 'CLOSED', result = r, closed_by = auth.uid(), closed_at = now(), note = left(nullif(concat_ws(E'\n', c.note, nullif(trim(p_note), '')), ''), 2000), updated_at = now() where id = c.id;
end $$;

create function public.fn_qiz_period_reopen(p_period uuid, p_reason text)
returns void
language plpgsql security definer set search_path to ''
as $$
declare v_t uuid := cst.fn_qiz_tenant(); c cst.qiz_period;
begin
  select * into c from cst.qiz_period where id = p_period and tenant_id = v_t for update;
  if c.id is null then raise exception 'Period not found'; end if;
  if c.status = 'OPEN' then raise exception 'This period is open'; end if;
  if nullif(trim(p_reason), '') is null then raise exception 'Enter the reason'; end if;
  update cst.qiz_period set status = 'OPEN', result = null, closed_by = null, closed_at = null, prepared_by = auth.uid(), note = left(concat_ws(E'\n', c.note, current_date || ': ' || trim(p_reason)), 2000), updated_at = now() where id = c.id;
end $$;

-- 4. Rights and form fields -------------------------------------------------------------------------------------------------------
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('cst', 'public') and p.proname like 'fn\_qiz\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    if f::text !~ '^cst\.' then execute format('grant execute on function %s to authenticated, service_role', f); end if;
  end loop;
end $$;
do $$
declare f text := pg_get_functiondef('public.fn_app_tables(text)'::regprocedure); a text := '    (''cst.valuation_rule'',';
begin
  if position(a in f) = 0 then raise exception 'fn_app_tables is not as expected'; end if;
  execute replace(f, a, '    (''cst.qiz_facility'', ''Factories in qualified zones'', ''Customs'', ''name'', ''zone,qualification_no,valid_to''),
    (''cst.qiz_rule'', ''Rules of qualified zones'', ''Customs'', ''rule_code'', ''min_pct,effective_from''),
    (''cst.qiz_period'', ''Periods of qualified zones'', ''Customs'', ''id'', ''first_day,last_day,status''),
    (''cst.qiz_entry'', ''Exports and purchases of qualified zones'', ''Customs'', ''document_ref'', ''kind,day,amount''),
' || a);
end $$;
