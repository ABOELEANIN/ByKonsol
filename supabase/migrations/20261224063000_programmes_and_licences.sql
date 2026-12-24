-- Export support programmes with their rates, limit and last day, and the licences of an organization in a zone.
-- No programme and no licence comes with this file: rates and last days are entered from the papers of the authority.

-- 1. Programmes, the same for every organization ------------------------------------------------------------------------------------
create table cst.support_programme (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 200),
  source_id uuid not null references cst.reg_source (id),
  exports_from date not null,
  exports_to date check (exports_to >= exports_from),
  apply_by date check (apply_by >= exports_from),
  ceiling numeric(18,2) check (ceiling > 0),
  currency text references md.cur (cur_code) on update cascade,
  without_zones boolean not null default false,
  conditions text check (length(conditions) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((ceiling is null) = (currency is null))
);
comment on table cst.support_programme is 'Export support programmes: which exports count, by when to apply, and the most an organization can get. Entered by a portal admin from a legal source.';
comment on column cst.support_programme.exports_from is 'First day of release of an export that counts; exports_to = the last one.';
comment on column cst.support_programme.ceiling is 'The most that one organization can get in this programme; empty = no limit is known.';
comment on column cst.support_programme.without_zones is 'The programme leaves out exports that customs released from a zone or that used goods of a zone.';
create unique index ux_support_programme_name on cst.support_programme (upper(trim(name)));
create index ix_support_programme_source on cst.support_programme (source_id);
create index ix_support_programme_currency on cst.support_programme (currency);

create table cst.support_rate (
  id uuid primary key default gen_random_uuid(),
  programme_id uuid not null references cst.support_programme (id) on delete cascade,
  sector text not null check (length(trim(sector)) between 1 and 200),
  hs_prefix text check (hs_prefix ~ '^[0-9]{2,10}$'),
  rate_pct numeric(9,4) not null check (rate_pct > 0 and rate_pct <= 100)
);
comment on table cst.support_rate is 'Rates of a support programme. hs_prefix = how the HS code of the goods starts; empty = any goods.';
create unique index ux_support_rate on cst.support_rate (programme_id, upper(trim(sector)), coalesce(hs_prefix, ''));

alter table cst.claim add column programme_id uuid references cst.support_programme (id) check (programme_id is null or module = 'EDF');
comment on column cst.claim.programme_id is 'The programme when it is in the list: its rates, days and limit are checked. Empty = the name was typed.';
create index ix_claim_programme on cst.claim (programme_id) where programme_id is not null;

-- 2. Licences of an organization in a zone -------------------------------------------------------------------------------------------
create table cst.zone_licence (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  regime text not null check (regime in ('FREE_ZONE', 'ECONOMIC_ZONE')),
  licence_no text not null check (length(trim(licence_no)) between 1 and 100),
  zone_name text not null check (length(trim(zone_name)) between 1 and 200),
  zone_kind text check (zone_kind in ('PUBLIC', 'PRIVATE')),
  activity text not null check (length(trim(activity)) between 1 and 1000),
  customs_office text check (length(customs_office) <= 200),
  valid_from date not null,
  valid_to date check (valid_to >= valid_from),
  document_ref text check (length(document_ref) <= 200),
  note text check (length(note) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, licence_no)
);
comment on table cst.zone_licence is 'The licence of an organization in a free or economic zone: approved activity, supervising customs office and the days it holds.';
create table cst.zone_licence_goods (
  licence_id uuid not null references cst.zone_licence (id) on delete cascade,
  tenant_id uuid not null references core.organizations (organization_id),
  item_code text not null check (length(trim(item_code)) between 1 and 60),
  primary key (licence_id, item_code)
);
comment on table cst.zone_licence_goods is 'Goods that a licence names. A licence without a line here does not name its goods.';
create index ix_zone_licence_goods_tenant on cst.zone_licence_goods (tenant_id);

do $$
declare t text; own text := '((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any(coalesce((select public.fn_director_companies()), ''{}''::uuid[])))';
begin
  foreach t in array array['support_programme', 'support_rate', 'zone_licence', 'zone_licence_goods'] loop
    execute format('alter table cst.%I enable row level security', t);
    execute format('revoke all on cst.%I from public, anon, authenticated', t);
    execute format('grant select on cst.%I to authenticated', t);
    if t like 'zone%' then
      execute format('create policy tenant_read on cst.%I for select to authenticated using %s', t, own);
      execute format('create policy "managers: read" on cst.%I as restrictive for select to authenticated using ((select public.fn_is_manager()))', t);
    else
      execute format('create policy managers_read on cst.%I for select to authenticated using ((select public.fn_is_manager()))', t);
    end if;
    perform audit.fn_attach(format('cst.%I', t)::regclass, '{updated_at}');
  end loop;
end $$;

-- 3. What a programme allows ---------------------------------------------------------------------------------------------------------
-- One line of a claim: the day of the export and the rate for its goods
create function cst.fn_programme_line(p_programme uuid, p_line uuid, p_rate numeric, p_n int)
returns void
language plpgsql stable security invoker set search_path to ''
as $$
declare g cst.support_programme; v_day date; v_hs text;
begin
  if p_programme is null then return; end if;
  select * into g from cst.support_programme where id = p_programme;
  select d.released_at::date, regexp_replace(coalesce(l.hs_code, ''), '\D', '', 'g') into v_day, v_hs from cst.declaration_line l join cst.declaration d on d.id = l.declaration_id where l.id = p_line;
  if v_day is null or v_day < g.exports_from or v_day > g.exports_to then
    raise exception 'Line %: the programme is for exports released from % to %', p_n, g.exports_from, coalesce(g.exports_to::text, '…');
  end if;
  if not exists (select 1 from cst.support_rate r where r.programme_id = g.id and r.rate_pct = p_rate and (r.hs_prefix is null or starts_with(v_hs, r.hs_prefix))) then
    raise exception 'Line %: the programme has no rate of % for goods with the HS code %', p_n, p_rate::float8, coalesce(nullif(v_hs, ''), '—');
  end if;
end $$;

-- All claims of an organization together: never above the limit, and no goods of a zone where the programme leaves them out
create function cst.fn_programmes_hold(p_tenant uuid)
returns void
language plpgsql stable security invoker set search_path to ''
as $$
declare r record;
begin
  for r in
    select g.name, g.ceiling, g.currency, string_agg(c.claim_no, ', ' order by c.claim_no) as nos, sum(m.claimed - m.rejected) as asked, bool_or(c.currency <> g.currency) as other
    from cst.claim c join cst.support_programme g on g.id = c.programme_id cross join lateral cst.fn_claim_money(c.id) m
    where c.tenant_id = p_tenant and c.status not in ('CANCELLED', 'REJECTED') and g.ceiling is not null group by g.id
  loop
    if r.other then raise exception 'The limit of the programme % is in %', r.name, r.currency using errcode = '23514'; end if;
    if r.asked > r.ceiling then raise exception 'Claims % would ask for %, but the limit of the programme is %', r.nos, r.asked, r.ceiling using errcode = '23514'; end if;
  end loop;
  select c.claim_no, d.declaration_no into r from cst.claim c join cst.support_programme g on g.id = c.programme_id join cst.claim_line l on l.claim_id = c.id
    join cst.declaration_line dl on dl.id = l.declaration_line_id join cst.declaration d on d.id = dl.declaration_id
    where c.tenant_id = p_tenant and c.status not in ('CANCELLED', 'REJECTED') and g.without_zones
      and (d.regime = 'FREE_ZONE' or exists (select 1 from cst.fn_export_uses(p_tenant, l.declaration_line_id) u where u.module in ('FZN', 'EZN'))) limit 1;
  if found then raise exception 'The programme of claim % leaves out exports from a zone: %', r.claim_no, r.declaration_no using errcode = '23514'; end if;
end $$;

create function cst.trg_programmes_hold()
returns trigger
language plpgsql security definer set search_path to ''
as $$
begin
  if exists (select 1 from cst.support_programme where without_zones) then
    perform cst.fn_programmes_hold((select k.tenant_id from core.org_tenant_link k where k.org_uid = new.organization_uid limit 1));
  end if;
  return null;
end $$;
create trigger trg_81_programmes_hold after insert on goods_services.export_consumption_alloc for each row execute function cst.trg_programmes_hold();

-- A claim that is sent after the last day of its programme says why
create function cst.trg_claim_in_time()
returns trigger
language plpgsql security definer set search_path to ''
as $$
declare v_day date := (select g.apply_by from cst.claim c join cst.support_programme g on g.id = c.programme_id where c.id = new.claim_id);
begin
  if new.happened_on > v_day and new.note is null then raise exception 'The last day of the programme was %. Enter why the claim is sent later.', v_day; end if;
  return new;
end $$;
create trigger trg_20_claim_in_time before insert on cst.claim_event for each row when (new.action = 'SUBMIT') execute function cst.trg_claim_in_time();

-- 4. Saving --------------------------------------------------------------------------------------------------------------------------
create function public.fn_programme_save(p jsonb)
returns uuid
language plpgsql security definer set search_path to ''
as $$
declare v_id uuid := nullif(p ->> 'id', '')::uuid; g cst.support_programme; n cst.support_programme; x jsonb; i int := 0; v_was text; v_now text;
begin
  if not public.is_platform_admin() then raise exception 'Only a portal admin can change the support programmes' using errcode = '42501'; end if;
  if nullif(trim(p ->> 'name'), '') is null then raise exception 'Enter the name of the support programme'; end if;
  if not exists (select 1 from cst.reg_source s where s.id = nullif(p ->> 'source_id', '')::uuid and s.module = 'EDF') then raise exception 'Choose the legal source of the programme'; end if;
  if nullif(p ->> 'exports_from', '') is null then raise exception 'Enter from which day exports count'; end if;
  if nullif(p ->> 'ceiling', '') is not null and nullif(p ->> 'currency', '') is null then raise exception 'Choose the currency of the limit'; end if;
  if jsonb_array_length(coalesce(p -> 'rates', '[]')) = 0 then raise exception 'Add at least one rate'; end if;
  -- one change at a time: a claim that is saved now waits for it, or it sees the claim
  perform pg_advisory_xact_lock(hashtextextended('cst.programmes', 0));
  if v_id is null then
    insert into cst.support_programme (name, source_id, exports_from) values (trim(p ->> 'name'), (p ->> 'source_id')::uuid, (p ->> 'exports_from')::date) returning id into v_id;
  else
    select * into g from cst.support_programme where id = v_id;
    if g.id is null then raise exception 'Programme not found'; end if;
  end if;
  select string_agg(concat_ws('|', upper(trim(r.sector)), r.hs_prefix, r.rate_pct::float8), ',' order by upper(trim(r.sector)), r.hs_prefix) into v_was from cst.support_rate r where r.programme_id = v_id;
  delete from cst.support_rate where programme_id = v_id;
  for x in select * from jsonb_array_elements(p -> 'rates') loop
    i := i + 1;
    if nullif(trim(x ->> 'sector'), '') is null then raise exception 'Rate %: enter the sector', i; end if;
    if coalesce(nullif(x ->> 'rate_pct', '')::numeric, 0) <= 0 or (x ->> 'rate_pct')::numeric > 100 then raise exception 'Rate %: enter a rate above 0 and up to 100', i; end if;
    if regexp_replace(coalesce(x ->> 'hs_prefix', ''), '[ .]', '', 'g') !~ '^([0-9]{2,10})?$' then raise exception 'Rate %: an HS code has 2 to 10 digits', i; end if;
    begin
      insert into cst.support_rate (programme_id, sector, hs_prefix, rate_pct) values (v_id, trim(x ->> 'sector'), nullif(regexp_replace(coalesce(x ->> 'hs_prefix', ''), '[ .]', '', 'g'), ''), (x ->> 'rate_pct')::numeric);
    exception when unique_violation then raise exception 'Rate %: this sector is there twice', i;
    end;
  end loop;
  update cst.support_programme set name = trim(p ->> 'name'), source_id = (p ->> 'source_id')::uuid, exports_from = (p ->> 'exports_from')::date, exports_to = nullif(p ->> 'exports_to', '')::date,
    apply_by = nullif(p ->> 'apply_by', '')::date, ceiling = nullif(p ->> 'ceiling', '')::numeric, currency = case when nullif(p ->> 'ceiling', '') is not null then upper(p ->> 'currency') end,
    without_zones = coalesce((p ->> 'without_zones')::boolean, false), conditions = nullif(trim(p ->> 'conditions'), ''), updated_at = now() where id = v_id returning * into n;
  select string_agg(concat_ws('|', upper(trim(r.sector)), r.hs_prefix, r.rate_pct::float8), ',' order by upper(trim(r.sector)), r.hs_prefix) into v_now from cst.support_rate r where r.programme_id = v_id;
  if exists (select 1 from cst.claim c where c.programme_id = v_id) and (v_was, g.name, g.exports_from, g.ceiling, g.currency, g.without_zones) is distinct from (v_now, n.name, n.exports_from, n.ceiling, n.currency, n.without_zones) then
    raise exception 'A claim uses this programme. Only its last days, its source and its conditions can change. Add a new programme for new rates.';
  end if;
  return v_id;
exception when unique_violation then raise exception 'There is already a programme with this name';
end $$;

create function public.fn_zone_licence_save(p jsonb)
returns uuid
language plpgsql security definer set search_path to ''
as $$
declare v_t uuid := cst.fn_manager_tenant(); v_co text := core.tenant_org(v_t); v_id uuid := nullif(p ->> 'id', '')::uuid; v_regime text := p ->> 'regime'; v_code text;
begin
  if v_regime is null or v_regime not in ('FREE_ZONE', 'ECONOMIC_ZONE') then raise exception 'Choose the zone'; end if;
  if not public.fn_module_on(v_t, case v_regime when 'FREE_ZONE' then 'FZN' else 'EZN' end) then raise exception 'This module is switched off for this organization. The Logistics Manager can switch it on in Settings.'; end if;
  if nullif(trim(p ->> 'licence_no'), '') is null or nullif(trim(p ->> 'zone_name'), '') is null or nullif(trim(p ->> 'activity'), '') is null then raise exception 'Enter the number of the licence, the zone and the approved activity'; end if;
  if nullif(p ->> 'valid_from', '') is null then raise exception 'Enter from which day the licence holds'; end if;
  if v_id is null then
    insert into cst.zone_licence (tenant_id, regime, licence_no, zone_name, activity, valid_from) values (v_t, v_regime, trim(p ->> 'licence_no'), trim(p ->> 'zone_name'), trim(p ->> 'activity'), (p ->> 'valid_from')::date) returning id into v_id;
  end if;
  update cst.zone_licence set regime = v_regime, licence_no = trim(p ->> 'licence_no'), zone_name = trim(p ->> 'zone_name'), activity = trim(p ->> 'activity'), valid_from = (p ->> 'valid_from')::date,
    zone_kind = nullif(p ->> 'zone_kind', ''), customs_office = nullif(trim(p ->> 'customs_office'), ''), valid_to = nullif(p ->> 'valid_to', '')::date, document_ref = nullif(trim(p ->> 'document_ref'), ''),
    note = nullif(trim(p ->> 'note'), ''), updated_at = now() where id = v_id and tenant_id = v_t;
  if not found then raise exception 'Licence not found'; end if;
  delete from cst.zone_licence_goods where licence_id = v_id;
  for v_code in select distinct value from jsonb_array_elements_text(coalesce(p -> 'goods', '[]')) loop
    if not exists (select 1 from goods_services.goods_services g where g.organization_uid = v_co and g.item_code = v_code) then raise exception 'The goods % are not in your list', v_code; end if;
    insert into cst.zone_licence_goods (licence_id, tenant_id, item_code) values (v_id, v_t, v_code);
  end loop;
  return v_id;
exception when unique_violation then raise exception 'You already have a licence with this number';
end $$;

-- 5. Reading -------------------------------------------------------------------------------------------------------------------------
create function cst.fn_programmes()
returns jsonb
language sql stable security invoker set search_path to ''
as $$
  select coalesce(jsonb_agg(to_jsonb(g) - 'created_at' - 'updated_at' || jsonb_build_object('regulation', s.regulation, 'article', s.article, 'verified_on', s.verified_on,
      'rates', (select coalesce(jsonb_agg(jsonb_build_object('sector', r.sector, 'hs_prefix', r.hs_prefix, 'rate_pct', r.rate_pct) order by r.sector, r.hs_prefix), '[]') from cst.support_rate r where r.programme_id = g.id)) order by g.exports_from desc, g.name), '[]')
  from cst.support_programme g join cst.reg_source s on s.id = g.source_id
$$;

-- Goods in a zone that no licence of today covers: nothing is refused, because the zone decides about it
create function cst.fn_zone_unlicensed(p_tenant uuid)
returns table (regime text, item_code text, lot_no text, balance numeric, why text)
language sql stable security invoker set search_path to ''
as $$
  select b.customs_regime, b.item_code, b.lot_no, b.balance_qty, case when k.any_licence then 'NOT_NAMED' else 'NO_LICENCE' end
  from goods_services.custody_balance b
  cross join lateral (select count(*) > 0 as any_licence, coalesce(bool_or(not exists (select 1 from cst.zone_licence_goods g where g.licence_id = l.id)
        or exists (select 1 from cst.zone_licence_goods g where g.licence_id = l.id and g.item_code = b.item_code)), false) as covered
      from cst.zone_licence l where l.tenant_id = p_tenant and l.regime = b.customs_regime and current_date between l.valid_from and coalesce(l.valid_to, current_date)) k
  where b.organization_uid = core.tenant_org(p_tenant) and b.balance_qty > 0 and b.customs_regime in ('FREE_ZONE', 'ECONOMIC_ZONE') and not k.covered
$$;

-- The last day of a programme while it can still be used, and of a licence that nothing follows
create function cst.fn_paper_days(p_tenant uuid)
returns table (kind text, what text, due date)
language sql stable security invoker set search_path to ''
as $$
  select 'PROGRAMME', g.name, g.apply_by from cst.support_programme g where g.apply_by is not null and public.fn_module_on(p_tenant, 'EDF')
    and (g.apply_by >= current_date or exists (select 1 from cst.claim c where c.programme_id = g.id and c.tenant_id = p_tenant and c.status in ('DRAFT', 'REVIEW', 'READY')))
  union all
  select 'LICENCE', l.licence_no || ' · ' || l.zone_name, l.valid_to from cst.zone_licence l where l.tenant_id = p_tenant and l.valid_to is not null
    and not exists (select 1 from cst.zone_licence n where n.tenant_id = p_tenant and n.regime = l.regime and upper(trim(n.zone_name)) = upper(trim(l.zone_name)) and coalesce(n.valid_to, 'infinity') > l.valid_to and n.valid_from <= l.valid_to + 1)
$$;

-- 6. The functions that are there learn about programmes and licences ----------------------------------------------------------------
create function pg_temp.splice(f regprocedure, was text, becomes text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(f);
begin
  if (length(d) - length(replace(d, was, ''))) <> length(was) then raise exception '% is not as expected: %', f, was; end if;
  execute replace(d, was, becomes);
end $$;
do $$
declare f regprocedure;
begin
  f := 'cst.fn_claims_hold(uuid)';
  perform pg_temp.splice(f, 'then return; end if;', 'then return; end if;
  perform cst.fn_programmes_hold(p_tenant);');

  f := 'public.fn_rcv_claim_save(jsonb)';
  perform pg_temp.splice(f, 'v_amount numeric;
begin', 'v_amount numeric; g cst.support_programme;
begin');
  perform pg_temp.splice(f, 'then raise exception ''Enter the name of the support programme''; end if;', 'then raise exception ''Enter the name of the support programme''; end if;
  if v_module = ''EDF'' then
    -- a programme of the list keeps its rules, also when only its name was typed
    perform pg_advisory_xact_lock_shared(hashtextextended(''cst.programmes'', 0));
    select * into g from cst.support_programme where upper(trim(name)) = upper(trim(p ->> ''programme''));
  end if;');
  perform pg_temp.splice(f, 'claim_no = v_no, programme = case when v_module = ''EDF'' then trim(p ->> ''programme'') end,', 'claim_no = v_no, programme = case when v_module = ''EDF'' then coalesce(g.name, trim(p ->> ''programme'')) end, programme_id = g.id,');
  perform pg_temp.splice(f, 'source_id = nullif(p ->> ''source_id'', '''')::uuid', 'source_id = coalesce(nullif(p ->> ''source_id'', '''')::uuid, g.source_id)');
  perform pg_temp.splice(f, 'v_amount := round(v_basis * v_rate / 100, 2);', 'perform cst.fn_programme_line(g.id, v_line, v_rate, n);
      v_amount := round(v_basis * v_rate / 100, 2);');

  f := 'public.fn_rcv_home()';
  perform pg_temp.splice(f, '''deadlines'', coalesce(', '''programmes'', cst.fn_programmes(), ''deadlines'', coalesce(');
  perform pg_temp.splice(f, 'union all select ''SOURCE'',', 'union all select y.kind, y.what, y.due from cst.fn_paper_days(v_t) y
        union all select ''SOURCE'',');
  f := 'public.fn_rcv_lines(text)';
  perform pg_temp.splice(f, '''status'', d.status, ''released_at'', d.released_at, ''currency'',', '''status'', d.status, ''released_at'', d.released_at, ''hs_code'', l.hs_code, ''currency'',');

  f := 'public.fn_zone_home()';
  perform pg_temp.splice(f, '''rules'', coalesce(', '''licences'', coalesce((select jsonb_agg(to_jsonb(l) - ''tenant_id'' - ''created_at'' - ''updated_at'' || jsonb_build_object(
        ''goods'', (select coalesce(jsonb_agg(g.item_code order by g.item_code), ''[]'') from cst.zone_licence_goods g where g.licence_id = l.id)) order by l.valid_to desc nulls first, l.licence_no)
      from cst.zone_licence l where l.tenant_id = v_t), ''[]''),
    ''unlicensed'', coalesce((select jsonb_agg(to_jsonb(u) order by u.regime, u.item_code, u.lot_no) from cst.fn_zone_unlicensed(v_t) u), ''[]''),
    ''rules'', coalesce(');

  f := 'public.fn_app_tables(text)';
  perform pg_temp.splice(f, '    (''cst.valuation_rule'',', '    (''cst.support_programme'', ''Export support programmes'', ''Customs'', ''name'', ''exports_from,apply_by,ceiling''),
    (''cst.support_rate'', ''Rates of export support'', ''Customs'', ''id'', ''sector,hs_prefix,rate_pct''),
    (''cst.zone_licence'', ''Licences in a zone'', ''Customs'', ''licence_no'', ''zone_name,activity,valid_to''),
    (''cst.zone_licence_goods'', ''Goods of a zone licence'', ''Customs'', ''item_code'', ''licence_id''),
    (''cst.valuation_rule'',');
end $$;

-- 7. Rights --------------------------------------------------------------------------------------------------------------------------
do $$
declare f regprocedure;
begin
  foreach f in array array['cst.fn_programme_line(uuid, uuid, numeric, integer)', 'cst.fn_programmes_hold(uuid)', 'cst.trg_programmes_hold()', 'cst.trg_claim_in_time()', 'cst.fn_programmes()', 'cst.fn_zone_unlicensed(uuid)',
      'cst.fn_paper_days(uuid)', 'public.fn_programme_save(jsonb)', 'public.fn_zone_licence_save(jsonb)']::regprocedure[] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    if f::text !~ '^cst\.' then execute format('grant execute on function %s to authenticated, service_role', f); end if;
  end loop;
end $$;
