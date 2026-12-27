-- Export support: the incentive for exports under a registered trademark of the organization (owner, 27 Dec 2026: 1 % until 31 October 2026, 2 % after it).
-- The rate depends on the day customs released the export, so it is kept with its days and never in the code.
create function pg_temp.splice(f regprocedure, was text, becomes text) returns void language plpgsql as $$
declare d text := replace(pg_get_functiondef(f), chr(13), '');
begin
  if (length(d) - length(replace(d, was, ''))) <> length(was) then raise exception '% is not as expected: %', f, was; end if;
  execute replace(d, was, becomes);
end $$;

-- 1. The rates with their days, the same for every organization, and the registered trademarks of an organization ----------------------------
create table cst.trademark_rate (
  id uuid primary key default gen_random_uuid(),
  rate_pct numeric(9,4) not null check (rate_pct > 0 and rate_pct <= 100),
  exports_from date,
  exports_to date check (exports_to >= exports_from),
  source_id uuid not null references cst.reg_source (id),
  created_at timestamptz not null default now(),
  constraint trademark_rate_days exclude using gist (daterange(exports_from, exports_to, '[]') with &&)
);
comment on table cst.trademark_rate is 'What export support adds for goods under an own registered trademark, in % of the value claimed, by the day customs released the export. Entered by a portal admin from a legal source.';
comment on column cst.trademark_rate.exports_from is 'First day of release that counts; empty = no first day. exports_to = the last one.';
create index ix_trademark_rate_source on cst.trademark_rate (source_id);

create table cst.trademark (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  name text not null check (length(trim(name)) between 1 and 200),
  registration_no text not null check (length(trim(registration_no)) between 1 and 100),
  registered_with text check (length(registered_with) <= 200),
  registered_on date not null,
  valid_to date check (valid_to >= registered_on),
  note text check (length(note) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table cst.trademark is 'Trademarks that are registered for the organization. Goods whose BRAND in Goods & Services has the same name are exported under it.';
create unique index ux_trademark on cst.trademark (tenant_id, upper(trim(name)), upper(trim(registration_no)));

alter table cst.claim_line add column trademark_id uuid references cst.trademark (id), add column trademark_pct numeric(9,4) check (trademark_pct > 0 and trademark_pct <= 100),
  add constraint claim_line_trademark check ((trademark_id is null) = (trademark_pct is null) and (trademark_id is null or basis is not null));
comment on column cst.claim_line.trademark_id is 'The own registered trademark the goods were exported under';
comment on column cst.claim_line.trademark_pct is 'What the support adds for it, in % of the value claimed, as it was on the day of the export';
create index ix_claim_line_trademark on cst.claim_line (trademark_id) where trademark_id is not null;

do $$
declare t text;
begin
  foreach t in array array['trademark_rate', 'trademark'] loop
    execute format('alter table cst.%I enable row level security', t);
    execute format('revoke all on cst.%I from public, anon, authenticated', t);
    execute format('grant select on cst.%I to authenticated', t);
    perform audit.fn_attach(format('cst.%I', t)::regclass, '{updated_at}');
  end loop;
end $$;
create policy managers_read on cst.trademark_rate for select to authenticated using ((select public.fn_is_manager()));
create policy tenant_read on cst.trademark for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), '{}'::uuid[])));
create policy "managers: read" on cst.trademark as restrictive for select to authenticated using ((select public.fn_is_manager()));
create policy "modules of the person" on cst.trademark as restrictive for select to authenticated using (not (select public.fn_my_module_off('EDF')));

-- 2. What a day and a trademark give ----------------------------------------------------------------------------------------------------------
create function cst.fn_trademark_pct(p_day date) returns numeric language sql stable set search_path = '' as $$
  select r.rate_pct from cst.trademark_rate r where daterange(r.exports_from, r.exports_to, '[]') @> p_day
$$;

/** The own trademark of goods on a day: the one with the name of their brand */
create function cst.fn_trademark_of(p_tenant uuid, p_item text, p_day date) returns uuid language sql stable set search_path = '' as $$
  select m.id from cst.trademark m join goods_services.goods_services i on i.organization_uid = core.tenant_org(p_tenant) and i.item_code = p_item and upper(trim(i.brand)) = upper(trim(m.name))
  where m.tenant_id = p_tenant and p_day between m.registered_on and coalesce(m.valid_to, 'infinity') order by m.valid_to desc nulls first, m.id limit 1
$$;

/** One line of a claim: whether the trademark held on the day of the export, and what the support adds for it */
create function cst.fn_trademark_line(p_tenant uuid, p_mark uuid, p_day date, p_n int) returns numeric language plpgsql stable set search_path = '' as $$
declare m cst.trademark; v_pct numeric := cst.fn_trademark_pct(p_day);
begin
  if p_mark is null then return null; end if;
  select * into m from cst.trademark where id = p_mark and tenant_id = p_tenant;
  if m.id is null then raise exception 'Line %: choose a registered trademark of your organization', p_n; end if;
  if p_day not between m.registered_on and coalesce(m.valid_to, 'infinity') then raise exception 'Line %: the trademark % was not registered on %, the day of the export', p_n, m.name, p_day; end if;
  if v_pct is null then raise exception 'Line %: there is no trademark incentive for exports released on %', p_n, p_day; end if;
  return v_pct;
end $$;

-- 3. Saving ------------------------------------------------------------------------------------------------------------------------------------
create function public.fn_trademark_save(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_t uuid := cst.fn_work_tenant('DUTY', 'PREPARE', 'EDF'); v_id uuid := nullif(p ->> 'id', '')::uuid; m cst.trademark;
  v_name text := trim(p ->> 'name'); v_no text := trim(p ->> 'registration_no'); v_on date := nullif(p ->> 'registered_on', '')::date; v_to date := nullif(p ->> 'valid_to', '')::date;
begin
  perform public.fn_need_module('EDF');
  if coalesce(v_name, '') = '' or coalesce(v_no, '') = '' then raise exception 'Enter the trademark and the number of its registration'; end if;
  if v_on is null then raise exception 'Enter the day the trademark was registered'; end if;
  if v_to < v_on then raise exception 'The registration cannot end before it starts'; end if;
  if v_id is null then
    insert into cst.trademark (tenant_id, name, registration_no, registered_on) values (v_t, v_name, v_no, v_on) returning id into v_id;
  else
    select * into m from cst.trademark where id = v_id and tenant_id = v_t for update;
    if m.id is null then raise exception 'Trademark not found'; end if;
    if (m.name, m.registration_no, m.registered_on) is distinct from (v_name, v_no, v_on) and exists (select 1 from cst.claim_line l where l.trademark_id = v_id) then
      raise exception 'A claim uses this trademark. Its name, its number and its first day stay.';
    end if;
  end if;
  update cst.trademark set name = v_name, registration_no = v_no, registered_on = v_on, valid_to = v_to, registered_with = nullif(trim(p ->> 'registered_with'), ''), note = nullif(trim(p ->> 'note'), ''), updated_at = now() where id = v_id;
  return v_id;
exception when unique_violation then raise exception 'This trademark is there already';
end $$;

create function public.fn_trademark_rates_save(p jsonb) returns integer language plpgsql security definer set search_path = '' as $$
declare x jsonb; i int := 0; v_from date; v_to date;
begin
  if not public.is_platform_admin() then raise exception 'Only a portal admin can change the trademark incentive' using errcode = '42501'; end if;
  if jsonb_typeof(p -> 'rates') is distinct from 'array' then raise exception 'Add at least one rate'; end if;
  -- a claim that is saved now waits for the new rates
  perform pg_advisory_xact_lock(hashtextextended('cst.programmes', 0));
  delete from cst.trademark_rate where true;
  for x in select * from jsonb_array_elements(p -> 'rates') loop
    i := i + 1; v_from := nullif(x ->> 'exports_from', '')::date; v_to := nullif(x ->> 'exports_to', '')::date;
    if coalesce(nullif(x ->> 'rate_pct', '')::numeric, 0) <= 0 or (x ->> 'rate_pct')::numeric > 100 then raise exception 'Rate %: enter a rate above 0 and up to 100', i; end if;
    if v_to < v_from then raise exception 'Rate %: the last day is before the first', i; end if;
    if not exists (select 1 from cst.reg_source s where s.id = nullif(x ->> 'source_id', '')::uuid and s.module = 'EDF') then raise exception 'Rate %: choose the legal source', i; end if;
    begin
      insert into cst.trademark_rate (rate_pct, exports_from, exports_to, source_id) values ((x ->> 'rate_pct')::numeric, v_from, v_to, (x ->> 'source_id')::uuid);
    exception when exclusion_violation then raise exception 'Rate %: another rate counts on some of these days', i;
    end;
  end loop;
  return i;
end $$;

-- 4. Claims: value times (rate + trademark), checked again before a claim goes on ---------------------------------------------------------------
select pg_temp.splice('public.fn_rcv_claim_save(jsonb)', 'v_rule text; g cst.support_programme;', 'v_rule text; v_mark uuid; v_plus numeric; g cst.support_programme;');
select pg_temp.splice('public.fn_rcv_claim_save(jsonb)', 'v_rule := null; v_amount := nullif(x ->> ''amount'', '''')::numeric;', 'v_rule := null; v_mark := null; v_plus := null; v_amount := nullif(x ->> ''amount'', '''')::numeric;');
select pg_temp.splice('public.fn_rcv_claim_save(jsonb)', 'v_amount := round(v_basis * v_rate / 100, 2) + v_add - v_less;', 'v_mark := nullif(x ->> ''trademark_id'', '''')::uuid; v_plus := cst.fn_trademark_line(v_t, v_mark, d.released_at::date, n);
      v_amount := round(v_basis * v_rate / 100, 2) + round(v_basis * coalesce(v_plus, 0) / 100, 2) + v_add - v_less;');
select pg_temp.splice('public.fn_rcv_claim_save(jsonb)', 'addition, deduction, adjust_rule, amount) values (v_id, v_t, v_line, v_basis, v_rate, v_add, v_less, v_rule, v_amount)', 'addition, deduction, adjust_rule, trademark_id, trademark_pct, amount) values (v_id, v_t, v_line, v_basis, v_rate, v_add, v_less, v_rule, v_mark, v_plus, v_amount)');

select pg_temp.splice('public.fn_rcv_claim_event_save(jsonb)', '  if act = ''APPROVE'' then
', '  if act in (''REVIEW'', ''APPROVE'', ''SUBMIT'') and exists (select 1 from cst.claim_line l join cst.declaration_line dl on dl.id = l.declaration_line_id join cst.declaration d on d.id = dl.declaration_id
      where l.claim_id = c.id and l.trademark_id is not null and l.trademark_pct is distinct from cst.fn_trademark_pct(d.released_at::date)) then
    raise exception ''The trademark incentive changed since this claim was saved. Open the claim as a draft and save it again.'';
  end if;
  if act = ''APPROVE'' then
');

-- a rate that no official source confirms needs the exception of a second person, like every other rule
create function cst.fn_claim_mark_source(p_claim uuid) returns uuid language sql stable set search_path = '' as $$
  select r.source_id from cst.claim_line l join cst.declaration_line dl on dl.id = l.declaration_line_id join cst.declaration d on d.id = dl.declaration_id
    join cst.trademark_rate r on daterange(r.exports_from, r.exports_to, '[]') @> d.released_at::date
  where l.claim_id = p_claim and l.trademark_id is not null and not cst.fn_source_confirmed(r.source_id) order by r.source_id limit 1
$$;
select pg_temp.splice('cst.fn_unconfirmed(uuid)', $a$from cst.claim c where c.tenant_id = p_tenant and c.status in ('DRAFT', 'REVIEW', 'READY') and not cst.fn_source_confirmed(c.source_id)$a$,
  $b$from cst.claim c cross join lateral (select cst.fn_claim_mark_source(c.id) as source_id) k where c.tenant_id = p_tenant and c.status in ('DRAFT', 'REVIEW', 'READY') and (k.source_id is not null or not cst.fn_source_confirmed(c.source_id))$b$);
select pg_temp.splice('cst.fn_unconfirmed(uuid)', $a$'source ' || coalesce(c.source_id::text, 'none'), (select concat_ws(', ', q.regulation, q.article) from cst.reg_source q where q.id = c.source_id)$a$,
  $b$concat_ws(' ', case when not cst.fn_source_confirmed(c.source_id) then 'source ' || coalesce(c.source_id::text, 'none') end, 'trademark ' || k.source_id), (select string_agg(concat_ws(', ', q.regulation, q.article), ' · ' order by q.id = k.source_id, q.id) from cst.reg_source q where q.id = k.source_id or q.id = c.source_id and not cst.fn_source_confirmed(q.id))$b$);

-- 5. What the pages read --------------------------------------------------------------------------------------------------------------------------
select pg_temp.splice('public.fn_rcv_home()', $a$'adjust_rule', l.adjust_rule, 'amount', l.amount,$a$, $b$'adjust_rule', l.adjust_rule, 'trademark_id', l.trademark_id, 'trademark_pct', l.trademark_pct, 'trademark', (select t.name from cst.trademark t where t.id = l.trademark_id), 'amount', l.amount,$b$);
select pg_temp.splice('public.fn_rcv_home()', $a$'programmes', cst.fn_programmes(),$a$, $b$'programmes', cst.fn_programmes(),
    'trademarks', coalesce((select jsonb_agg(to_jsonb(t) - 'tenant_id' - 'created_at' - 'updated_at' order by t.name, t.registered_on) from cst.trademark t where t.tenant_id = v_t), '[]'),
    'trademark_rates', coalesce((select jsonb_agg(to_jsonb(r) - 'created_at' || jsonb_build_object('regulation', s.regulation, 'article', s.article, 'confirmed', cst.fn_source_confirmed(s.id)) order by r.exports_from nulls first) from cst.trademark_rate r join cst.reg_source s on s.id = r.source_id), '[]'),$b$);
select pg_temp.splice('public.fn_rcv_lines(text)', $a$'hs_code', l.hs_code, 'currency', d.tax_currency, 'value', cst.fn_line_value(l.id),$a$, $b$'hs_code', l.hs_code, 'currency', d.tax_currency, 'value', cst.fn_line_value(l.id),
        'trademark_pct', cst.fn_trademark_pct(d.released_at::date), 'trademark_id', cst.fn_trademark_of(v_t, l.item_code, d.released_at::date),$b$);
select pg_temp.splice('public.fn_edf_forecast()', $a$'expected', round(q.open_value * q.rate_pct / 100, 2)$a$, $b$'expected', round(q.open_value * q.rate_pct / 100, 2) + round(q.open_value * coalesce(q.trademark_pct, 0) / 100, 2)$b$);
select pg_temp.splice('public.fn_edf_forecast()', $a$h.rate_pct, h.several,$a$, $b$h.rate_pct, h.several, case when cst.fn_trademark_of(v_t, l.item_code, d.released_at::date) is not null then cst.fn_trademark_pct(d.released_at::date) end as trademark_pct,$b$);
select pg_temp.splice('public.fn_app_tables(text)', $a$    ('cst.support_rate',$a$, $b$    ('cst.trademark', 'Own trademarks', 'Customs', 'name', 'registration_no,registered_on,valid_to'),
    ('cst.trademark_rate', 'Trademark incentive', 'Customs', 'id', 'rate_pct,exports_from,exports_to'),
    ('cst.support_rate',$b$);

do $$
declare f regprocedure;
begin
  foreach f in array array['cst.fn_trademark_pct(date)', 'cst.fn_trademark_of(uuid, text, date)', 'cst.fn_trademark_line(uuid, uuid, date, integer)', 'cst.fn_claim_mark_source(uuid)', 'public.fn_trademark_save(jsonb)', 'public.fn_trademark_rates_save(jsonb)']::regprocedure[] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    if f::text !~ '^cst\.' then execute format('grant execute on function %s to authenticated, service_role', f); end if;
  end loop;
end $$;

-- 6. The two rates --------------------------------------------------------------------------------------------------------------------------------
with s as (
  insert into cst.reg_source (module, jurisdiction, authority, regulation, says, url, evidence, note)
  select 'EDF', 'EG', 'Export Development Fund', 'Export rebate programme: incentive for own trademarks',
    'Exports under a registered trademark of the exporter get an incentive on top of the basic support. It is 1 % for exports released up to 31 October 2026 and 2 % from 1 November 2026, the first day of the present programme.',
    'https://almalnews.com/2095018/%D8%B5%D9%86%D8%AF%D9%88%D9%82-%D8%AA%D9%86%D9%85%D9%8A%D8%A9-%D8%A7%D9%84%D8%B5%D8%A7%D8%AF%D8%B1%D8%A7%D8%AA-%D9%8A%D8%B9%D8%AA%D9%85%D8%AF-%D9%85%D8%AD%D8%A7%D9%88%D8%B1-%D8%A5%D8%B6%D8%A7%D9%81%D9%8A%D8%A9-%D9%84%D9%84%D9%85%D8%B3%D8%A7%D9%86%D8%AF%D8%A9/',
    'SECONDARY', 'From newspapers: 1 % on top of the basic rate in January 2026, and on 15 November 2026 the head of the Fund said that 1 % was added. The decision of the Fund was not read. It has to confirm the rates, what they are a percentage of, and the papers that prove the trademark.'
  where exists (select 1 from md.cnt where cnt_code = 'EG') returning id)
insert into cst.trademark_rate (rate_pct, exports_from, exports_to, source_id)
  select r.pct, r.a, r.b, s.id from s, (values (1, null::date, date '2026-10-31'), (2, date '2026-11-01', null::date)) r (pct, a, b);

select public.fn_app_change_note('Customs', 'Export support adds an incentive for goods exported under a registered trademark of the organization: 1 % of the value for exports released up to 31 October 2026, 2 % from 1 November 2026. Trademarks are kept on GUARANTEES & CLAIMS, SUPPORT PROGRAMMES; a claim suggests the trademark that has the name of the brand of the goods. A portal admin changes the rates and their days there.');
