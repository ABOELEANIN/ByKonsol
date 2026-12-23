-- Free zone and economic zone (owner's programme V5.0, modules FZN and EZN): a period of custody is counted and closed, and a product sold
-- in the country gets a certificate of its foreign parts. Which value the duty is worked out on comes from a rule with a legal source.

-- 1. Tables -------------------------------------------------------------------------------------------------------------------
create table cst.custody_period (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  regime text not null check (regime in ('FREE_ZONE', 'ECONOMIC_ZONE', 'TEMPORARY_ADMISSION', 'BONDED')),
  first_day date not null,
  last_day date not null check (last_day >= first_day),
  status text not null default 'OPEN' check (status in ('OPEN', 'CLOSED')),
  reference text check (length(reference) <= 200),
  note text check (length(note) <= 2000),
  prepared_by uuid default auth.uid(),
  closed_by uuid,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, regime, first_day),
  check ((status = 'CLOSED') = (closed_at is not null))
);
comment on table cst.custody_period is 'A period of goods in customs custody under one regime. CLOSED = counted and agreed: no movement may be dated in it any more.';

create table cst.custody_count (
  period_id uuid not null references cst.custody_period (id) on delete cascade,
  tenant_id uuid not null references core.organizations (organization_id),
  item_code text not null,
  lot_no text not null,
  counted numeric(28,10) not null check (counted >= 0),
  reason text check (length(reason) <= 500),
  opening numeric(28,10), received numeric(28,10), used numeric(28,10), released numeric(28,10), destroyed numeric(28,10), book numeric(28,10),
  primary key (period_id, item_code, lot_no)
);
comment on table cst.custody_count is 'What was found on the shelf at the end of a period. The other quantities are written when the period is closed. A difference changes no balance: that takes a release with its paper.';
create index ix_custody_count_tenant on cst.custody_count (tenant_id);

create table cst.valuation_rule (
  id uuid primary key default gen_random_uuid(),
  regime text not null check (regime in ('FREE_ZONE', 'ECONOMIC_ZONE')),
  jurisdiction text not null references md.cnt (cnt_code) on update cascade,
  basis text not null check (basis in ('FOREIGN_PARTS', 'PRODUCT_PRICE')),
  with_costs boolean not null default false,
  capped boolean not null default false,
  source_id uuid not null references cst.reg_source (id),
  effective_from date not null,
  effective_to date check (effective_to >= effective_from),
  note text check (length(note) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (basis = 'FOREIGN_PARTS' or not with_costs),
  unique (regime, jurisdiction, effective_from)
);
comment on table cst.valuation_rule is 'On which value customs works out the duty when goods made in a zone are sold in the country. with_costs = manufacturing and operating cost count too; capped = never more than the duty on the product. Same for every organization.';
create index ix_valuation_rule_source on cst.valuation_rule (source_id);
create index ix_valuation_rule_jurisdiction on cst.valuation_rule (jurisdiction);

create table cst.component_certificate (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  certificate_no text not null check (length(trim(certificate_no)) between 1 and 60),
  regime text not null check (regime in ('FREE_ZONE', 'ECONOMIC_ZONE')),
  item_code text not null check (length(trim(item_code)) between 1 and 60),
  quantity numeric(28,10) not null check (quantity > 0),
  uom text not null,
  made_on date not null,
  production_ref text check (length(production_ref) <= 100),
  recipe_id bigint references goods_services.recipe (recipe_id),
  currency text not null default 'EGP' check (currency ~ '^[A-Z]{3}$'),
  manufacturing_cost numeric(18,2) check (manufacturing_cost >= 0),
  operating_cost numeric(18,2) check (operating_cost >= 0),
  selling_price numeric(18,2) check (selling_price >= 0),
  stock_value numeric(18,2) check (stock_value >= 0),
  product_rate_pct numeric(9,4) check (product_rate_pct between 0 and 3000),
  rule_id uuid references cst.valuation_rule (id),
  status text not null default 'DRAFT' check (status in ('DRAFT', 'APPROVED', 'RELEASED', 'CANCELLED')),
  foreign_value numeric(18,2), local_value numeric(18,2), customs_basis numeric(18,2), duty numeric(18,2),
  release_ref text check (length(release_ref) <= 200),
  released_on date,
  note text check (length(note) <= 2000),
  reason text check (length(reason) <= 2000),
  prepared_by uuid default auth.uid(),
  approved_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, certificate_no),
  check ((status = 'RELEASED') = (release_ref is not null and released_on is not null))
);
comment on table cst.component_certificate is 'What a product made in a zone consists of. Parts, costs, price, value in the books and the value for customs are kept apart. The last four values are written at the approval.';
create index ix_component_certificate_rule on cst.component_certificate (rule_id);
create index ix_component_certificate_recipe on cst.component_certificate (recipe_id);

create table cst.component_line (
  id bigint primary key generated always as identity,
  certificate_id uuid not null references cst.component_certificate (id) on delete cascade,
  tenant_id uuid not null references core.organizations (organization_id),
  kind text not null check (kind in ('FOREIGN', 'LOCAL')),
  item_code text not null,
  lot_no text,
  quantity numeric(28,10) not null check (quantity > 0),
  value numeric(18,2) not null check (value >= 0),
  duty_rate_pct numeric(9,4) check (duty_rate_pct between 0 and 3000),
  release_id bigint references goods_services.custody_release (release_id),
  check ((kind = 'FOREIGN') = (lot_no is not null))
);
comment on table cst.component_line is 'Parts of a product. A foreign part names its lot, so its import line, value and duty rate are known; release_id = the release from custody when customs let the product go.';
create index ix_component_line_certificate on cst.component_line (certificate_id);
create index ix_component_line_tenant on cst.component_line (tenant_id);
create index ix_component_line_release on cst.component_line (release_id);

do $$
declare t text; own text := '((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any(coalesce((select public.fn_director_companies()), ''{}''::uuid[])))';
begin
  foreach t in array array['custody_period', 'custody_count', 'component_certificate', 'component_line', 'valuation_rule'] loop
    execute format('alter table cst.%I enable row level security', t);
    execute format('revoke all on cst.%I from public, anon, authenticated', t);
    execute format('grant select on cst.%I to authenticated', t);
    if t <> 'valuation_rule' then
      execute format('create policy tenant_read on cst.%I for select to authenticated using %s', t, own);
      execute format('create policy "managers: read" on cst.%I as restrictive for select to authenticated using ((select public.fn_is_manager()))', t);
    end if;
    perform audit.fn_attach(format('cst.%I', t)::regclass, '{updated_at}');
  end loop;
end $$;
create policy managers_read on cst.valuation_rule for select to authenticated using ((select public.fn_is_manager()));

-- 2. Reading ------------------------------------------------------------------------------------------------------------------
-- Every movement of a lot with its day. The sum over all days is the balance of goods_services.custody_balance.
create function cst.fn_custody_moves(p_tenant uuid)
returns table (regime text, item_code text, lot_no text, moved_on date, kind text, qty numeric)
language sql stable security invoker set search_path to ''
as $$
  with z as (select l.* from goods_services.lot l where l.organization_uid = core.tenant_org(p_tenant) and l.customs_regime in ('FREE_ZONE', 'ECONOMIC_ZONE', 'TEMPORARY_ADMISSION', 'BONDED'))
  select z.customs_regime, z.item_code, z.lot_no, z.received_on, 'RECEIVED', z.qty from z
  union all
  select z.customs_regime, z.item_code, z.lot_no, c.consumed_on, 'USED', -c.qty from z
    join goods_services.lot_consumption c on c.organization_uid = z.organization_uid and c.input_item = z.item_code and c.input_lot = z.lot_no
  union all
  select z.customs_regime, z.item_code, z.lot_no, c.as_of, 'USED', -a.qty from z
    join goods_services.export_consumption_alloc a on a.organization_uid = z.organization_uid and a.input_item = z.item_code and a.input_lot = z.lot_no and a.lot_consumption_id is null
    join goods_services.export_consumption c on c.organization_uid = a.organization_uid and c.consumption_id = a.consumption_id
  union all
  select z.customs_regime, z.item_code, z.lot_no, r.released_on, case when r.reason = 'DESTROYED' then 'DESTROYED' else 'RELEASED' end, case r.kind when 'RELEASE' then -r.qty else r.qty end from z
    join goods_services.custody_release r on r.organization_uid = z.organization_uid and r.item_code = z.item_code and r.lot_no = z.lot_no
$$;

-- Opening, in, out and closing of each lot between two days
create function cst.fn_custody_ledger(p_tenant uuid, p_regime text, p_from date, p_to date)
returns table (item_code text, lot_no text, opening numeric, received numeric, used numeric, released numeric, destroyed numeric, book numeric)
language sql stable security invoker set search_path to ''
as $$
  select m.item_code, m.lot_no, coalesce(sum(m.qty) filter (where m.moved_on < p_from), 0),
    coalesce(sum(m.qty) filter (where m.kind = 'RECEIVED' and m.moved_on >= p_from), 0), -coalesce(sum(m.qty) filter (where m.kind = 'USED' and m.moved_on >= p_from), 0),
    -coalesce(sum(m.qty) filter (where m.kind = 'RELEASED' and m.moved_on >= p_from), 0), -coalesce(sum(m.qty) filter (where m.kind = 'DESTROYED' and m.moved_on >= p_from), 0), sum(m.qty)
  from cst.fn_custody_moves(p_tenant) m
  where m.regime = p_regime and m.moved_on <= p_to
  group by m.item_code, m.lot_no
  having bool_or(m.moved_on >= p_from) or sum(m.qty) <> 0
$$;

-- The value of a lot in the currency of the taxes and the duty rate of its import line
create function cst.fn_lot_value(p_org text, p_item text, p_lot text, p_qty numeric)
returns table (value numeric, rate_pct numeric, currency text)
language sql stable security invoker set search_path to ''
as $$
  select cst.fn_line_value(z.declaration_line_id) * p_qty / nullif((select sum(o.qty) from goods_services.lot o where o.organization_uid = z.organization_uid and o.declaration_line_id = z.declaration_line_id), 0),
    (select t.rate_pct from cst.declaration_tax t where t.line_id = z.declaration_line_id and t.tax_type = 'DUTY'),
    (select d.tax_currency from cst.declaration_line l join cst.declaration d on d.id = l.declaration_id where l.id = z.declaration_line_id)
  from goods_services.lot z where z.organization_uid = p_org and z.item_code = p_item and z.lot_no = p_lot
$$;

-- The value for customs and the duty of a certificate under its rule. Empty when something the rule needs is not known: never a guess.
create function cst.fn_certificate_money(p_id uuid)
returns table (foreign_value numeric, local_value numeric, margin numeric, basis text, customs_basis numeric, duty numeric, duty_product numeric)
language sql stable security invoker set search_path to ''
as $$
  with c as (select x.*, r.basis, r.with_costs, r.capped from cst.component_certificate x left join cst.valuation_rule r on r.id = x.rule_id where x.id = p_id),
  p as (select coalesce(sum(l.value) filter (where l.kind = 'FOREIGN'), 0) as f, coalesce(sum(l.value) filter (where l.kind = 'LOCAL'), 0) as o,
      case when count(*) filter (where l.kind = 'FOREIGN' and l.duty_rate_pct is null) = 0 then coalesce(sum(l.value * l.duty_rate_pct / 100) filter (where l.kind = 'FOREIGN'), 0) end as d
    from cst.component_line l where l.certificate_id = p_id),
  m as (select c.*, p.f, p.o, p.d, c.manufacturing_cost + c.operating_cost as costs, c.selling_price * c.product_rate_pct / 100 as product_duty from c, p),
  n as (select m.*, case m.basis when 'PRODUCT_PRICE' then m.product_duty when 'FOREIGN_PARTS' then m.d + case when m.with_costs then m.costs * m.product_rate_pct / 100 else 0 end end as plain from m)
  select n.f, n.o, n.selling_price - n.f - n.o - n.costs, n.basis,
    round(case n.basis when 'PRODUCT_PRICE' then n.selling_price when 'FOREIGN_PARTS' then n.f + case when n.with_costs then n.costs else 0 end end, 2),
    -- least() leaves out an empty value, so an unknown limit has to make the duty unknown too
    round(case when n.capped then case when n.product_duty is not null and n.plain is not null then least(n.plain, n.product_duty) end else n.plain end, 2), round(n.product_duty, 2)
  from n
$$;

create function public.fn_zone_home()
returns jsonb
language plpgsql stable security definer set search_path to ''
as $$
declare v_t uuid := public.current_tenant_id(); v_co text;
begin
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not public.fn_is_manager() then raise exception 'This page is for the Logistics Manager and admins.' using errcode = '42501'; end if;
  v_co := core.tenant_org(v_t);
  return jsonb_build_object('is_admin', public.is_platform_admin(), 'on', public.fn_module_on(v_t, 'CST'),
    'periods', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'regime', p.regime, 'first_day', p.first_day, 'last_day', p.last_day, 'status', p.status, 'reference', p.reference, 'note', p.note,
        'prepared_by', (select u.full_name from public.users u where u.id = p.prepared_by), 'closed_by', (select u.full_name from public.users u where u.id = p.closed_by), 'closed_at', p.closed_at::date,
        'last', not exists (select 1 from cst.custody_period n where n.tenant_id = v_t and n.regime = p.regime and n.first_day > p.first_day)) order by p.last_day desc, p.regime)
      from cst.custody_period p where p.tenant_id = v_t), '[]'),
    'certificates', coalesce((select jsonb_agg(to_jsonb(c) - 'tenant_id' - 'created_at' - 'updated_at' - 'approved_by' - 'prepared_by' || jsonb_build_object('money', to_jsonb(m), 'recipe_version', (select r.version from goods_services.recipe r where r.recipe_id = c.recipe_id),
        'prepared_by', (select u.full_name from public.users u where u.id = c.prepared_by), 'approved_by', (select u.full_name from public.users u where u.id = c.approved_by),
        'lines', coalesce((select jsonb_agg(to_jsonb(l) - 'tenant_id' - 'certificate_id' || jsonb_build_object('declaration_no', d.declaration_no, 'line_no', dl.line_no) order by l.id)
          from cst.component_line l left join goods_services.lot z on z.organization_uid = v_co and z.item_code = l.item_code and z.lot_no = l.lot_no
          left join cst.declaration_line dl on dl.id = z.declaration_line_id left join cst.declaration d on d.id = dl.declaration_id where l.certificate_id = c.id), '[]')) order by c.created_at desc)
      from cst.component_certificate c cross join lateral cst.fn_certificate_money(c.id) m where c.tenant_id = v_t), '[]'),
    'rules', coalesce((select jsonb_agg(to_jsonb(r) - 'created_at' - 'updated_at' || jsonb_build_object('regulation', s.regulation, 'article', s.article, 'verified_on', s.verified_on, 'url', s.url) order by r.regime, r.effective_from desc)
      from cst.valuation_rule r join cst.reg_source s on s.id = r.source_id), '[]'),
    'sources', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'module', s.module, 'regulation', s.regulation, 'article', s.article) order by s.regulation, s.article)
      from cst.reg_source s where s.module in ('FZN', 'EZN', 'CST')), '[]'),
    'lots', coalesce((select jsonb_agg(jsonb_build_object('regime', b.customs_regime, 'item_code', b.item_code, 'lot_no', b.lot_no, 'left', b.balance_qty, 'uom', g.base_uom,
        'unit_value', v.value, 'rate_pct', v.rate_pct, 'currency', v.currency) order by b.item_code, b.lot_no)
      from goods_services.custody_balance b join goods_services.goods_services g on g.organization_uid = b.organization_uid and g.item_code = b.item_code
      cross join lateral cst.fn_lot_value(v_co, b.item_code, b.lot_no, 1) v
      where b.organization_uid = v_co and b.balance_qty > 0 and b.customs_regime in ('FREE_ZONE', 'ECONOMIC_ZONE')), '[]'));
end $$;

-- The lots of a period with what was counted. A closed period shows what was agreed then.
create function public.fn_zone_period_lines(p_period uuid)
returns jsonb
language plpgsql stable security definer set search_path to ''
as $$
declare p cst.custody_period;
begin
  if not public.fn_is_manager() then raise exception 'This page is for the Logistics Manager and admins.' using errcode = '42501'; end if;
  select * into p from cst.custody_period where id = p_period and tenant_id = public.current_tenant_id();
  if p.id is null then raise exception 'Period not found'; end if;
  return coalesce((select jsonb_agg(to_jsonb(x) || jsonb_build_object('uom', g.base_uom, 'description', g.description) order by x.item_code, x.lot_no) from (
      select l.item_code, l.lot_no, l.opening, l.received, l.used, l.released, l.destroyed, l.book, c.counted, c.reason
        from cst.fn_custody_ledger(p.tenant_id, p.regime, p.first_day, p.last_day) l
        left join cst.custody_count c on c.period_id = p.id and c.item_code = l.item_code and c.lot_no = l.lot_no where p.status = 'OPEN'
      union all
      select c.item_code, c.lot_no, c.opening, c.received, c.used, c.released, c.destroyed, c.book, c.counted, c.reason from cst.custody_count c where c.period_id = p.id and p.status = 'CLOSED') x
    left join goods_services.goods_services g on g.organization_uid = core.tenant_org(p.tenant_id) and g.item_code = x.item_code), '[]');
end $$;

-- 3. Writing ------------------------------------------------------------------------------------------------------------------
create function cst.fn_two_people(p_tenant uuid, p_prepared uuid)
returns void
language plpgsql stable security invoker set search_path to ''
as $$
begin
  if p_prepared = auth.uid() and coalesce((select s.two_people from cst.compliance_setting s where s.tenant_id = p_tenant), true) then
    raise exception 'Another person than the one who prepared it has to approve it' using errcode = '42501';
  end if;
end $$;

create function public.fn_zone_period_save(p jsonb)
returns uuid
language plpgsql security definer set search_path to ''
as $$
declare v_t uuid := cst.fn_manager_tenant(); v_id uuid := nullif(p ->> 'id', '')::uuid; c cst.custody_period; v_from date := nullif(p ->> 'first_day', '')::date; v_to date := nullif(p ->> 'last_day', '')::date; v_last date; x jsonb;
begin
  if v_id is null then
    if v_from is null or v_to is null then raise exception 'Enter the first and the last day'; end if;
    if v_to < v_from then raise exception 'The last day is before the first day'; end if;
    if v_to > current_date then raise exception 'A period can be counted when it is over'; end if;
    select max(o.last_day) into v_last from cst.custody_period o where o.tenant_id = v_t and o.regime = p ->> 'regime';
    if v_from <> v_last + 1 then raise exception 'The next period starts on %', v_last + 1; end if;
    if exists (select 1 from cst.custody_period o where o.tenant_id = v_t and o.regime = p ->> 'regime' and o.status = 'OPEN') then raise exception 'Close the period before it first'; end if;
    insert into cst.custody_period (tenant_id, regime, first_day, last_day, note) values (v_t, p ->> 'regime', v_from, v_to, nullif(trim(p ->> 'note'), '')) returning id into v_id;
    return v_id;
  end if;
  select * into c from cst.custody_period where id = v_id and tenant_id = v_t for update;
  if c.id is null then raise exception 'Period not found'; end if;
  if c.status = 'CLOSED' then raise exception 'This period is closed'; end if;
  for x in select * from jsonb_array_elements(coalesce(p -> 'lines', '[]')) loop
    if nullif(x ->> 'counted', '') is null then
      delete from cst.custody_count where period_id = v_id and item_code = x ->> 'item_code' and lot_no = x ->> 'lot_no';
      continue;
    end if;
    if (x ->> 'counted')::numeric < 0 then raise exception 'A quantity cannot be below 0'; end if;
    if not exists (select 1 from goods_services.lot l where l.organization_uid = core.tenant_org(v_t) and l.item_code = x ->> 'item_code' and l.lot_no = x ->> 'lot_no' and l.customs_regime = c.regime and l.received_on <= c.last_day) then
      raise exception 'Lot % is not in this period', x ->> 'lot_no'; end if;
    insert into cst.custody_count (period_id, tenant_id, item_code, lot_no, counted, reason) values (v_id, v_t, x ->> 'item_code', x ->> 'lot_no', (x ->> 'counted')::numeric, nullif(trim(x ->> 'reason'), ''))
    on conflict (period_id, item_code, lot_no) do update set counted = excluded.counted, reason = excluded.reason;
  end loop;
  -- whoever typed the counts prepared the period
  update cst.custody_period set prepared_by = auth.uid(), note = nullif(trim(p ->> 'note'), ''), updated_at = now() where id = v_id;
  return v_id;
end $$;

create function public.fn_zone_period_close(p_period uuid, p_reference text)
returns void
language plpgsql security definer set search_path to ''
as $$
declare v_t uuid := cst.fn_manager_tenant(); c cst.custody_period; r record;
begin
  select * into c from cst.custody_period where id = p_period and tenant_id = v_t for update;
  if c.id is null then raise exception 'Period not found'; end if;
  if c.status = 'CLOSED' then raise exception 'This period is closed'; end if;
  perform cst.fn_two_people(v_t, c.prepared_by);
  for r in select l.*, n.counted, n.reason from cst.fn_custody_ledger(v_t, c.regime, c.first_day, c.last_day) l
      left join cst.custody_count n on n.period_id = c.id and n.item_code = l.item_code and n.lot_no = l.lot_no loop
    if r.book < 0 then raise exception 'Lot % is below 0 on the last day. Correct its movements first.', r.lot_no; end if;
    if r.counted is null then
      if r.book <> 0 then raise exception 'Lot % is not counted yet', r.lot_no; end if;
      insert into cst.custody_count (period_id, tenant_id, item_code, lot_no, counted) values (c.id, v_t, r.item_code, r.lot_no, 0);
    elsif r.counted <> r.book and r.reason is null then raise exception 'Lot %: enter the reason of the difference', r.lot_no;
    end if;
    update cst.custody_count set opening = r.opening, received = r.received, used = r.used, released = r.released, destroyed = r.destroyed, book = r.book
      where period_id = c.id and item_code = r.item_code and lot_no = r.lot_no;
  end loop;
  update cst.custody_period set status = 'CLOSED', closed_by = auth.uid(), closed_at = now(), reference = nullif(trim(p_reference), ''), updated_at = now() where id = c.id;
end $$;

-- Only the last period can be opened again; the reason stays in its note and in the history
create function public.fn_zone_period_reopen(p_period uuid, p_reason text)
returns void
language plpgsql security definer set search_path to ''
as $$
declare v_t uuid := cst.fn_manager_tenant(); c cst.custody_period;
begin
  select * into c from cst.custody_period where id = p_period and tenant_id = v_t for update;
  if c.id is null then raise exception 'Period not found'; end if;
  if c.status = 'OPEN' then raise exception 'This period is open'; end if;
  if nullif(trim(p_reason), '') is null then raise exception 'Enter the reason'; end if;
  if exists (select 1 from cst.custody_period n where n.tenant_id = v_t and n.regime = c.regime and n.first_day > c.first_day) then raise exception 'Only the last period can be opened again'; end if;
  update cst.custody_period set status = 'OPEN', closed_by = null, closed_at = null, note = left(concat_ws(E'\n', c.note, current_date || ': ' || trim(p_reason)), 2000), updated_at = now() where id = c.id;
end $$;

-- A movement dated in a closed period would change what was agreed
create function goods_services.guard_closed_period()
returns trigger
language plpgsql security definer set search_path to ''
as $$
declare v_day date; v_regime text; v_item text; v_lot text;
begin
  if tg_table_name = 'lot' then
    v_regime := new.customs_regime; v_day := new.received_on;
    if tg_op = 'UPDATE' then
      if (new.customs_regime, new.received_on, new.qty) is not distinct from (old.customs_regime, old.received_on, old.qty) then return new; end if;
      v_day := least(old.received_on, new.received_on);
      if old.customs_regime is distinct from new.customs_regime then perform goods_services.period_open(new.organization_uid, old.customs_regime, v_day); end if;
    end if;
  else
    if tg_table_name = 'custody_release' then v_day := new.released_on; v_item := new.item_code; v_lot := new.lot_no;
    elsif tg_table_name = 'lot_consumption' then v_day := new.consumed_on; v_item := new.input_item; v_lot := new.input_lot;
    else
      select c.as_of into v_day from goods_services.export_consumption c where c.organization_uid = new.organization_uid and c.consumption_id = new.consumption_id;
      v_item := new.input_item; v_lot := new.input_lot;
    end if;
    select l.customs_regime into v_regime from goods_services.lot l where l.organization_uid = new.organization_uid and l.item_code = v_item and l.lot_no = v_lot;
  end if;
  perform goods_services.period_open(new.organization_uid, v_regime, v_day);
  return new;
end $$;
create function goods_services.period_open(p_org text, p_regime text, p_day date)
returns void
language plpgsql stable security definer set search_path to ''
as $$
declare v_last date;
begin
  select max(p.last_day) into v_last from cst.custody_period p join core.org_tenant_link k on k.tenant_id = p.tenant_id where k.org_uid = p_org and p.regime = p_regime and p.status = 'CLOSED';
  if p_day <= v_last then raise exception 'Customs custody is closed until %. Use a later day, or open the period again.', v_last using errcode = '23514'; end if;
end $$;
create trigger trg_30_closed_period before insert or update on goods_services.lot for each row execute function goods_services.guard_closed_period();
create trigger trg_30_closed_period before insert on goods_services.custody_release for each row execute function goods_services.guard_closed_period();
create trigger trg_30_closed_period before insert on goods_services.lot_consumption for each row execute function goods_services.guard_closed_period();
create trigger trg_30_closed_period before insert on goods_services.export_consumption_alloc for each row execute function goods_services.guard_closed_period();

create function public.fn_zone_rule_save(p jsonb)
returns uuid
language plpgsql security definer set search_path to ''
as $$
declare v_id uuid := nullif(p ->> 'id', '')::uuid; s cst.reg_source;
begin
  if not public.is_platform_admin() then raise exception 'Only a portal admin can change the valuation rules' using errcode = '42501'; end if;
  select * into s from cst.reg_source where id = nullif(p ->> 'source_id', '')::uuid;
  if s.id is null then raise exception 'Choose the legal source of the rule'; end if;
  if nullif(p ->> 'effective_from', '') is null then raise exception 'Enter from which day the rule holds'; end if;
  if v_id is not null and exists (select 1 from cst.component_certificate c where c.rule_id = v_id and c.status in ('APPROVED', 'RELEASED')) then
    raise exception 'This rule was used in a certificate. End it and add a new one.'; end if;
  if v_id is null then
    insert into cst.valuation_rule (regime, jurisdiction, basis, source_id, effective_from) values (p ->> 'regime', s.jurisdiction, p ->> 'basis', s.id, (p ->> 'effective_from')::date) returning id into v_id;
  end if;
  update cst.valuation_rule set regime = p ->> 'regime', jurisdiction = s.jurisdiction, with_costs = coalesce((p ->> 'with_costs')::boolean, false) and p ->> 'basis' = 'FOREIGN_PARTS', basis = p ->> 'basis',
    capped = coalesce((p ->> 'capped')::boolean, false), source_id = s.id, effective_from = (p ->> 'effective_from')::date, effective_to = nullif(p ->> 'effective_to', '')::date, note = nullif(trim(p ->> 'note'), ''), updated_at = now() where id = v_id;
  if not found then raise exception 'Rule not found'; end if;
  return v_id;
exception when unique_violation then raise exception 'There is already a rule that starts on this day';
end $$;

-- Ends a rule that was used, so that the next one can follow
create function public.fn_zone_rule_end(p_rule uuid, p_last_day date)
returns void
language plpgsql security definer set search_path to ''
as $$
begin
  if not public.is_platform_admin() then raise exception 'Only a portal admin can change the valuation rules' using errcode = '42501'; end if;
  if exists (select 1 from cst.component_certificate c where c.rule_id = p_rule and c.status in ('APPROVED', 'RELEASED') and c.made_on > p_last_day) then raise exception 'A certificate after this day uses the rule'; end if;
  update cst.valuation_rule set effective_to = p_last_day, updated_at = now() where id = p_rule;
  if not found then raise exception 'Rule not found'; end if;
end $$;

create function public.fn_zone_certificate_save(p jsonb)
returns uuid
language plpgsql security definer set search_path to ''
as $$
declare v_t uuid := cst.fn_manager_tenant(); v_co text := core.tenant_org(v_t); v_id uuid := nullif(p ->> 'id', '')::uuid; c cst.component_certificate; x jsonb; v record; i int := 0; v_no text := nullif(trim(p ->> 'certificate_no'), '');
  v_regime text := p ->> 'regime'; v_made date := cst.fn_day(p ->> 'made_on'); v_uom text; v_rule uuid; v_q numeric; v_cur text := coalesce(nullif(upper(p ->> 'currency'), ''), 'EGP');
begin
  if not public.fn_module_on(v_t, case v_regime when 'FREE_ZONE' then 'FZN' else 'EZN' end) then raise exception 'This module is switched off for this organization. The Logistics Manager can switch it on in Settings.'; end if;
  select g.base_uom into v_uom from goods_services.goods_services g where g.organization_uid = v_co and g.item_code = p ->> 'item_code';
  if v_uom is null then raise exception 'Choose the product'; end if;
  if coalesce(nullif(p ->> 'quantity', '')::numeric, 0) <= 0 then raise exception 'Quantity must be more than 0'; end if;
  if jsonb_array_length(coalesce(p -> 'lines', '[]')) = 0 then raise exception 'Add at least one part'; end if;
  select r.id into v_rule from cst.valuation_rule r where r.regime = v_regime and r.jurisdiction = coalesce(substring(v_co, 1, 2), 'EG') and r.effective_from <= v_made and (r.effective_to is null or r.effective_to >= v_made) order by r.effective_from desc limit 1;
  if v_id is null then
    if v_no is null then select 'CC-' || to_char(current_date, 'YYYY') || '-' || (count(*) + 1) into v_no from cst.component_certificate where tenant_id = v_t; end if;
    insert into cst.component_certificate (tenant_id, certificate_no, regime, item_code, quantity, uom, made_on) values (v_t, v_no, v_regime, p ->> 'item_code', (p ->> 'quantity')::numeric, v_uom, v_made) returning id into v_id;
  else
    select * into c from cst.component_certificate where id = v_id and tenant_id = v_t for update;
    if c.id is null then raise exception 'Certificate not found'; end if;
    if c.status <> 'DRAFT' then raise exception 'Only a draft can be changed. Send the certificate back first.'; end if;
    v_no := coalesce(v_no, c.certificate_no);
  end if;
  update cst.component_certificate set certificate_no = v_no, regime = v_regime, item_code = p ->> 'item_code', quantity = (p ->> 'quantity')::numeric, uom = v_uom, made_on = v_made, production_ref = nullif(trim(p ->> 'production_ref'), ''),
    currency = v_cur, manufacturing_cost = nullif(p ->> 'manufacturing_cost', '')::numeric, operating_cost = nullif(p ->> 'operating_cost', '')::numeric, selling_price = nullif(p ->> 'selling_price', '')::numeric,
    stock_value = nullif(p ->> 'stock_value', '')::numeric, product_rate_pct = nullif(p ->> 'product_rate_pct', '')::numeric, rule_id = v_rule,
    -- the version of the bill of material that held on the day it was made
    recipe_id = (select max(r.recipe_id) from goods_services.recipe r where r.organization_uid = v_co and r.item_code = p ->> 'item_code' and r.status <> 'DRAFT' and r.effective_from <= v_made and (r.effective_to is null or r.effective_to >= v_made)),
    note = nullif(trim(p ->> 'note'), ''), prepared_by = auth.uid(), updated_at = now() where id = v_id;
  delete from cst.component_line where certificate_id = v_id;
  for x in select * from jsonb_array_elements(p -> 'lines') loop
    i := i + 1; v_q := nullif(x ->> 'quantity', '')::numeric;
    if coalesce(v_q, 0) <= 0 then raise exception 'Line %: enter a quantity above 0', i; end if;
    if x ->> 'kind' = 'FOREIGN' then
      if not exists (select 1 from goods_services.lot l where l.organization_uid = v_co and l.item_code = x ->> 'item_code' and l.lot_no = x ->> 'lot_no' and l.customs_regime = v_regime) then
        raise exception 'Line %: choose a lot that is in custody under this regime', i; end if;
      -- the value and the rate come from the import, never from what is typed
      select * into v from cst.fn_lot_value(v_co, x ->> 'item_code', x ->> 'lot_no', v_q);
      if v.value is null then raise exception 'Line %: the import of lot % has no value or no exchange rate', i, x ->> 'lot_no'; end if;
      if v.currency <> v_cur then raise exception 'Line %: the import was valued in %, the certificate is in %', i, v.currency, v_cur; end if;
      insert into cst.component_line (certificate_id, tenant_id, kind, item_code, lot_no, quantity, value, duty_rate_pct) values (v_id, v_t, 'FOREIGN', x ->> 'item_code', x ->> 'lot_no', v_q, v.value, v.rate_pct);
    else
      if nullif(trim(x ->> 'item_code'), '') is null then raise exception 'Line %: enter the local part', i; end if;
      if nullif(x ->> 'value', '') is null then raise exception 'Line %: enter the value', i; end if;
      if (x ->> 'value')::numeric < 0 then raise exception 'An amount cannot be below 0'; end if;
      insert into cst.component_line (certificate_id, tenant_id, kind, item_code, quantity, value) values (v_id, v_t, 'LOCAL', trim(x ->> 'item_code'), v_q, (x ->> 'value')::numeric);
    end if;
  end loop;
  return v_id;
exception when unique_violation then raise exception 'You already have a certificate with this number';
end $$;

-- APPROVE inside the organization, RELEASE with the paper of customs (only then goods leave custody), BACK, CANCEL
create function public.fn_zone_certificate_step(p jsonb)
returns void
language plpgsql security definer set search_path to ''
as $$
declare v_t uuid := cst.fn_manager_tenant(); v_co text := core.tenant_org(v_t); act text := p ->> 'action'; v_note text := nullif(trim(p ->> 'note'), ''); v_ref text := nullif(trim(p ->> 'reference'), ''); c cst.component_certificate; m record; l record; v_id bigint; v_day date := cst.fn_day(p ->> 'day');
begin
  select * into c from cst.component_certificate where id = nullif(p ->> 'id', '')::uuid and tenant_id = v_t for update;
  if c.id is null then raise exception 'Certificate not found'; end if;
  if not coalesce((act = 'APPROVE' and c.status = 'DRAFT') or (act = 'RELEASE' and c.status = 'APPROVED') or (act = 'BACK' and c.status in ('APPROVED', 'RELEASED')) or (act = 'CANCEL' and c.status in ('DRAFT', 'APPROVED')), false) then
    raise exception 'This step is not possible now. Open the certificate again: it may have changed.'; end if;
  if act in ('BACK', 'CANCEL') and v_note is null then raise exception 'Enter the reason'; end if;
  if act = 'APPROVE' then
    perform cst.fn_two_people(v_t, c.prepared_by);
    if c.rule_id is null then raise exception 'There is no valuation rule for this regime and day. A portal admin adds it with its legal source.'; end if;
    if v_note is null and not exists (select 1 from cst.valuation_rule r join cst.reg_source s on s.id = r.source_id where r.id = c.rule_id and s.verified_on is not null) then
      raise exception 'The legal source of the valuation rule is not confirmed. Enter why the certificate may go ahead.'; end if;
    select * into m from cst.fn_certificate_money(c.id);
    if m.customs_basis is null or m.duty is null then raise exception 'The rule needs a value that is missing: a duty rate, the costs or the selling price'; end if;
    update cst.component_certificate set status = 'APPROVED', approved_by = auth.uid(), reason = v_note, foreign_value = m.foreign_value, local_value = m.local_value, customs_basis = m.customs_basis, duty = m.duty, updated_at = now() where id = c.id;
  elsif act = 'RELEASE' then
    if v_ref is null then raise exception 'Enter the number of the customs declaration that releases the goods'; end if;
    for l in select * from cst.component_line where certificate_id = c.id and kind = 'FOREIGN' order by id loop
      if l.quantity > coalesce((select b.balance_qty from goods_services.custody_balance b where b.organization_uid = v_co and b.item_code = l.item_code and b.lot_no = l.lot_no), 0) then
        raise exception 'Lot % has less in custody than the certificate needs', l.lot_no using errcode = '23514'; end if;
      insert into goods_services.custody_release (organization_uid, item_code, lot_no, reason, qty, released_on, declaration_ref, note)
        values (v_co, l.item_code, l.lot_no, 'LOCAL_USE_DUTY_PAID', l.quantity, v_day, v_ref, c.certificate_no) returning release_id into v_id;
      update cst.component_line set release_id = v_id where id = l.id;
    end loop;
    update cst.component_certificate set status = 'RELEASED', release_ref = v_ref, released_on = v_day, updated_at = now() where id = c.id;
  elsif act = 'BACK' then
    for l in select r.* from cst.component_line x join goods_services.custody_release r on r.release_id = x.release_id where x.certificate_id = c.id
        and not exists (select 1 from goods_services.custody_release b where b.organization_uid = r.organization_uid and b.reverses_id = r.release_id) loop
      insert into goods_services.custody_release (organization_uid, item_code, lot_no, kind, reverses_id, reason, qty, released_on, declaration_ref, note)
        values (l.organization_uid, l.item_code, l.lot_no, 'REVERSAL', l.release_id, l.reason, l.qty, current_date, l.declaration_ref, v_note);
    end loop;
    update cst.component_line set release_id = null where certificate_id = c.id;
    update cst.component_certificate set status = 'DRAFT', approved_by = null, reason = v_note, foreign_value = null, local_value = null, customs_basis = null, duty = null, release_ref = null, released_on = null, updated_at = now() where id = c.id;
  else
    update cst.component_certificate set status = 'CANCELLED', reason = v_note, updated_at = now() where id = c.id;
  end if;
end $$;

-- 4. Rights and form fields -------------------------------------------------------------------------------------------------------
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where (n.nspname = 'cst' and p.proname in ('fn_custody_moves', 'fn_custody_ledger', 'fn_lot_value', 'fn_certificate_money', 'fn_two_people')) or (n.nspname = 'public' and p.proname like 'fn\_zone\_%')
        or (n.nspname = 'goods_services' and p.proname in ('guard_closed_period', 'period_open')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    if f::text ~ '^(public\.)?fn_zone_' then execute format('grant execute on function %s to authenticated, service_role', f); end if;
  end loop;
end $$;
do $$
declare f text := pg_get_functiondef('public.fn_app_tables(text)'::regprocedure); a text := '    (''cst.declaration'',';
begin
  if position(a in f) = 0 then raise exception 'fn_app_tables is not as expected'; end if;
  execute replace(f, a, '    (''cst.component_certificate'', ''Component certificates'', ''Customs'', ''certificate_no'', ''item_code,quantity,status''),
    (''cst.component_line'', ''Component certificate lines'', ''Customs'', ''id'', ''item_code,quantity,value''),
    (''cst.custody_count'', ''Custody counts'', ''Customs'', ''lot_no'', ''item_code,counted,book''),
    (''cst.custody_period'', ''Custody periods'', ''Customs'', ''first_day'', ''last_day,regime,status''),
    (''cst.valuation_rule'', ''Valuation rules'', ''Customs'', ''id'', ''regime,basis,effective_from''),
' || a);
end $$;

-- 5. The one rule that was read: the economic zone, articles 20 and 21. Its source is not confirmed, so an approval needs a reason.
insert into cst.valuation_rule (regime, jurisdiction, basis, capped, source_id, effective_from, note)
select 'ECONOMIC_ZONE', s.jurisdiction, 'FOREIGN_PARTS', true, s.id, date '2002-01-01', 'Nothing was read about manufacturing and operating cost, so they are left out. A person has to confirm this with the zone.'
from cst.reg_source s where s.module = 'EZN' and s.article = '20-21' limit 1;
