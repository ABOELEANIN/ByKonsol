-- Machinery released temporarily (Customs Law 207 of 2020, article 34): the charge for each month in the country, the payments, and what is open.

-- 1. The rule ----------------------------------------------------------------------------------------------------------------------------
create table cst.machine_rule (
  id bigint generated always as identity primary key,
  jurisdiction text not null references md.cnt (cnt_code) on update cascade,
  kind text not null check (kind in ('GENERAL', 'RENEWABLE')),
  month_pct numeric(9, 4) not null check (month_pct between 0 and 100),
  year_pct numeric(9, 4) not null check (year_pct between 0 and 100),
  source_id uuid not null references cst.reg_source (id),
  effective_from date not null,
  effective_to date check (effective_to >= effective_from),
  unique (jurisdiction, kind, effective_from)
);
comment on table cst.machine_rule is 'Charge for machinery released temporarily: a share of its duty for each month or part of a month, and the most in a year. A new law gets a new row.';
create index ix_machine_rule_source on cst.machine_rule (source_id);
alter table cst.machine_rule enable row level security;
revoke all on cst.machine_rule from public, anon, authenticated;
grant select on cst.machine_rule to authenticated;
create policy managers_read on cst.machine_rule for select to authenticated using ((select public.fn_is_manager()));
select audit.fn_attach('cst.machine_rule'::regclass, '{}');

update cst.reg_source set says = 'Machinery and equipment released temporarily pay 2 % of the duty of the day of release for each month or part of a month, 20 % per year at most; 1 % and 10 % for new and renewable energy. Passenger cars and yachts are left out.',
  note = 'English translation by a law firm; compare with the Official Gazette. The article does not say from when a year is counted: the app counts from the release. Used by cst.machine_rule.', updated_at = now()
  where module = 'TAD' and article = '34' and regulation = 'Customs Law 207 of 2020' and verified_on is null;
update cst.reg_source set note = 'English translation by a law firm; compare with the Official Gazette. A bill that Parliament discussed in December 2026 would make it two years and at most two more. It is not in force: check before a new period is planned.', updated_at = now()
  where module = 'TAD' and article = '33' and regulation = 'Customs Law 207 of 2020' and verified_on is null;
-- the law is in force since 12 November 2020
insert into cst.machine_rule (jurisdiction, kind, month_pct, year_pct, source_id, effective_from)
select s.jurisdiction, k.kind, k.m, k.y, s.id, '2020-11-12' from cst.reg_source s cross join (values ('GENERAL', 2, 20), ('RENEWABLE', 1, 10)) k (kind, m, y)
where s.module = 'TAD' and s.article = '34' and s.regulation = 'Customs Law 207 of 2020';

-- 2. The machines and what was paid ------------------------------------------------------------------------------------------------------
create table cst.machine_stay (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  declaration_line_id uuid not null references cst.declaration_line (id),
  name text not null check (length(trim(name)) between 1 and 200),
  kind text not null check (kind in ('GENERAL', 'RENEWABLE')),
  left_how text check (left_how in ('RE_EXPORTED', 'FINAL_RELEASE')),
  left_on date,
  left_ref text check (length(left_ref) <= 200),
  note text check (length(note) <= 2000),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  removed_why text check (length(removed_why) <= 2000),
  check ((left_on is null) = (left_how is null) and (left_on is null) = (left_ref is null))
);
comment on table cst.machine_stay is 'A machine that is in the country under a temporary release: its import line, and how and when it left that state';
create unique index ux_machine_stay_line on cst.machine_stay (declaration_line_id) where removed_why is null;
create index ix_machine_stay_line on cst.machine_stay (declaration_line_id);
create index ix_machine_stay_tenant on cst.machine_stay (tenant_id);

create table cst.machine_payment (
  id bigint generated always as identity primary key,
  machine_id uuid not null references cst.machine_stay (id),
  tenant_id uuid not null references core.organizations (organization_id),
  paid_on date not null,
  amount numeric(18, 2) not null check (amount > 0),
  receipt text not null check (length(trim(receipt)) between 1 and 200),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  undone_by uuid,
  undone_why text check (length(undone_why) <= 2000)
);
comment on table cst.machine_payment is 'Charges paid for a machine, as the receipts of customs say. One that was taken back stays with its reason.';
create index ix_machine_payment_machine on cst.machine_payment (machine_id);
create index ix_machine_payment_tenant on cst.machine_payment (tenant_id);
create unique index ux_machine_payment_receipt on cst.machine_payment (machine_id, receipt) where undone_why is null;

do $$ declare t text; begin
  foreach t in array array['cst.machine_stay', 'cst.machine_payment'] loop
    execute format('alter table %s enable row level security', t);
    execute format('revoke all on %s from public, anon, authenticated', t);
    execute format('grant select on %s to authenticated', t);
    execute format('create policy tenant_read on %s for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), ''{}''::uuid[])))', t);
    execute format('create policy "managers: read" on %s as restrictive for select to authenticated using ((select public.fn_is_manager()))', t);
    perform audit.fn_attach(t::regclass, '{}');
  end loop;
end $$;

-- 3. The charge --------------------------------------------------------------------------------------------------------------------------
-- Months that have started since the release, and the share of the duty they cost. A year is counted from the release.
create function cst.fn_machine_share(p_from date, p_to date, p_month numeric, p_year numeric)
returns table (months int, share_pct numeric)
language sql immutable set search_path to ''
as $$
  select m.n, (m.n / 12) * least(12 * p_month, p_year) + least((m.n % 12) * p_month, p_year)
  from (select (extract(year from a) * 12 + extract(month from a))::int + 1 as n from age(p_to::timestamp, p_from::timestamp) a) m
$$;
comment on function cst.fn_machine_share(date, date, numeric, numeric) is 'Months or parts of a month between two days, and the share of the duty that they cost with the limit per year';

create function cst.fn_machines(p_tenant uuid)
returns table (id uuid, released_on date, duty numeric, currency text, rule_id bigint, months int, share_pct numeric, charge numeric, paid numeric)
language sql stable set search_path to ''
as $$
  select x.id, d.released_at::date, t.amount, d.tax_currency, r.id, s.months, s.share_pct, round(t.amount * s.share_pct / 100, 2),
    coalesce((select sum(p.amount) from cst.machine_payment p where p.machine_id = x.id and p.undone_why is null), 0)
  from cst.machine_stay x join cst.declaration_line l on l.id = x.declaration_line_id join cst.declaration d on d.id = l.declaration_id
  left join cst.declaration_tax t on t.line_id = l.id and t.tax_type = 'DUTY'
  left join lateral (select y.* from cst.machine_rule y where y.jurisdiction = d.country_code and y.kind = x.kind and y.effective_from <= d.released_at::date
    and (y.effective_to is null or y.effective_to >= d.released_at::date) order by y.effective_from desc limit 1) r on true
  left join lateral cst.fn_machine_share(d.released_at::date, coalesce(x.left_on, current_date), r.month_pct, r.year_pct) s on true
  where x.tenant_id = p_tenant and x.removed_why is null
$$;
comment on function cst.fn_machines(uuid) is 'What each machine costs until today or until it left. The charge is empty while the duty or the rule is unknown.';
revoke all on function cst.fn_machine_share(date, date, numeric, numeric), cst.fn_machines(uuid) from public, anon, authenticated;

create function public.fn_tad_machines()
returns jsonb
language plpgsql stable security definer set search_path to ''
as $$
declare v_t uuid := cst.fn_manager_tenant();
begin
  return jsonb_build_object('on', public.fn_module_on(v_t, 'TAD'),
    'machines', coalesce((select jsonb_agg(to_jsonb(m) - 'rule_id' || jsonb_build_object('name', x.name, 'kind', x.kind, 'line_id', l.id, 'declaration_no', d.declaration_no, 'line_no', l.line_no, 'note', x.note,
        'left_how', x.left_how, 'left_on', x.left_on, 'left_ref', x.left_ref, 'month_pct', r.month_pct, 'year_pct', r.year_pct,
        'payments', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'paid_on', p.paid_on, 'amount', p.amount, 'receipt', p.receipt, 'undone_why', p.undone_why,
          'by', (select u.full_name from public.users u where u.id = p.created_by)) order by p.paid_on, p.id) from cst.machine_payment p where p.machine_id = x.id), '[]'))
        order by x.left_on desc nulls first, m.released_on, x.name)
      from cst.fn_machines(v_t) m join cst.machine_stay x on x.id = m.id join cst.declaration_line l on l.id = x.declaration_line_id join cst.declaration d on d.id = l.declaration_id left join cst.machine_rule r on r.id = m.rule_id), '[]'),
    'lines', coalesce((select jsonb_agg(jsonb_build_object('line_id', l.id, 'declaration_no', d.declaration_no, 'line_no', l.line_no, 'description', coalesce(l.description, l.item_code), 'released_on', d.released_at::date) order by d.released_at desc, l.line_no)
      from cst.declaration d join cst.declaration_line l on l.declaration_id = d.id where d.tenant_id = v_t and d.direction = 'IMPORT' and d.regime = 'TEMP_ADMISSION' and d.status = 'RELEASED' and d.released_at is not null
        and not exists (select 1 from cst.machine_stay x where x.declaration_line_id = l.id and x.removed_why is null)), '[]'),
    'unconfirmed', exists (select 1 from cst.machine_rule r join cst.reg_source s on s.id = r.source_id where s.verified_on is null));
end $$;
comment on function public.fn_tad_machines() is 'The machines released temporarily with their charge, their payments and the import lines to choose from';

-- 4. Changes -----------------------------------------------------------------------------------------------------------------------------
create function public.fn_tad_machine_save(p jsonb)
returns uuid
language plpgsql security definer set search_path to ''
as $$
declare v_t uuid := cst.fn_manager_tenant(); v_id uuid := nullif(p ->> 'id', '')::uuid; v_line uuid := nullif(p ->> 'line_id', '')::uuid; v_in date; v_out date := nullif(p ->> 'left_on', '')::date; v_how text := nullif(p ->> 'left_how', ''); v_ref text := nullif(trim(p ->> 'left_ref'), '');
begin
  if not public.fn_module_on(v_t, 'TAD') then raise exception 'This module is switched off for this organization. The Logistics Manager can switch it on in Settings.'; end if;
  if v_id is not null then
    select x.declaration_line_id into v_line from cst.machine_stay x where x.id = v_id and x.tenant_id = v_t and x.removed_why is null for update;
    if v_line is null then raise exception 'Machine not found'; end if;
  end if;
  select d.released_at::date into v_in from cst.declaration_line l join cst.declaration d on d.id = l.declaration_id where l.id = v_line and d.tenant_id = v_t and d.direction = 'IMPORT' and d.regime = 'TEMP_ADMISSION' and d.status = 'RELEASED';
  if v_in is null then raise exception 'Choose an import line that customs released temporarily'; end if;
  if nullif(trim(p ->> 'name'), '') is null then raise exception 'Enter the name of the machine'; end if;
  if coalesce(p ->> 'kind', '') not in ('GENERAL', 'RENEWABLE') then raise exception 'Choose the kind of machine'; end if;
  if num_nonnulls(v_out, v_how, v_ref) not in (0, 3) then raise exception 'Enter how the machine left, the day and the declaration together'; end if;
  if v_out < v_in then raise exception 'The machine was released on %', v_in; end if;
  if v_out > current_date then raise exception 'The day cannot be in the future'; end if;
  if v_id is null then
    insert into cst.machine_stay (tenant_id, declaration_line_id, name, kind) values (v_t, v_line, left(trim(p ->> 'name'), 200), p ->> 'kind') returning id into v_id;
  end if;
  update cst.machine_stay set name = left(trim(p ->> 'name'), 200), kind = p ->> 'kind', left_how = v_how, left_on = v_out, left_ref = left(v_ref, 200), note = left(nullif(trim(p ->> 'note'), ''), 2000), updated_at = now() where id = v_id;
  return v_id;
exception when unique_violation then raise exception 'This import line is already in the list';
end $$;
comment on function public.fn_tad_machine_save(jsonb) is 'Adds a machine released temporarily, changes it, or records how it left';

create function public.fn_tad_machine_remove(p_id uuid, p_note text)
returns void
language plpgsql security definer set search_path to ''
as $$
declare v_t uuid := cst.fn_manager_tenant();
begin
  if nullif(trim(p_note), '') is null then raise exception 'Enter the reason'; end if;
  perform 1 from cst.machine_stay where id = p_id and tenant_id = v_t and removed_why is null for update;
  if not found then raise exception 'Machine not found'; end if;
  if exists (select 1 from cst.machine_payment where machine_id = p_id and undone_why is null) then raise exception 'Take back the payments of this machine first'; end if;
  update cst.machine_stay set removed_why = left(trim(p_note), 2000), updated_at = now() where id = p_id;
end $$;
comment on function public.fn_tad_machine_remove(uuid, text) is 'Takes a machine out of the list that was entered by mistake; the reason stays';

create function public.fn_tad_payment_save(p jsonb)
returns bigint
language plpgsql security definer set search_path to ''
as $$
declare v_t uuid := cst.fn_manager_tenant(); v_m uuid := nullif(p ->> 'machine_id', '')::uuid; v_day date := cst.fn_day(p ->> 'paid_on'); v_amount numeric := nullif(p ->> 'amount', '')::numeric; v_id bigint;
begin
  perform 1 from cst.machine_stay where id = v_m and tenant_id = v_t and removed_why is null for update;
  if not found then raise exception 'Machine not found'; end if;
  if coalesce(v_amount, 0) <= 0 then raise exception 'Amount must be more than 0'; end if;
  if nullif(trim(p ->> 'receipt'), '') is null then raise exception 'Enter the number of the customs receipt'; end if;
  if v_day > current_date then raise exception 'The day cannot be in the future'; end if;
  insert into cst.machine_payment (machine_id, tenant_id, paid_on, amount, receipt) values (v_m, v_t, v_day, v_amount, left(trim(p ->> 'receipt'), 200)) returning id into v_id;
  return v_id;
exception when unique_violation then raise exception 'This receipt is already recorded for the machine';
end $$;
comment on function public.fn_tad_payment_save(jsonb) is 'Records a charge that was paid for a machine released temporarily';

create function public.fn_tad_payment_undo(p_id bigint, p_note text)
returns void
language plpgsql security definer set search_path to ''
as $$
declare v_t uuid := cst.fn_manager_tenant();
begin
  if nullif(trim(p_note), '') is null then raise exception 'Enter the reason'; end if;
  update cst.machine_payment set undone_why = left(trim(p_note), 2000), undone_by = auth.uid() where id = p_id and tenant_id = v_t and undone_why is null;
  if not found then raise exception 'This payment was already taken back'; end if;
end $$;
comment on function public.fn_tad_payment_undo(bigint, text) is 'Takes a recorded payment back; the row and the reason stay';
revoke all on function public.fn_tad_machines(), public.fn_tad_machine_save(jsonb), public.fn_tad_machine_remove(uuid, text), public.fn_tad_payment_save(jsonb), public.fn_tad_payment_undo(bigint, text) from public, anon, authenticated;
grant execute on function public.fn_tad_machines(), public.fn_tad_machine_save(jsonb), public.fn_tad_machine_remove(uuid, text), public.fn_tad_payment_save(jsonb), public.fn_tad_payment_undo(bigint, text) to authenticated, service_role;

create function pg_temp.splice(f regprocedure, was text, becomes text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(f);
begin
  if (length(d) - length(replace(d, was, ''))) <> length(was) then raise exception '% is not as expected: %', f, was; end if;
  execute replace(d, was, becomes);
end $$;
select pg_temp.splice('public.fn_app_tables(text)', '    (''cst.origin_proof'',', '    (''cst.machine_payment'', ''Charges paid for machinery'', ''Customs'', ''receipt'', ''paid_on,amount''),
    (''cst.machine_rule'', ''Charge rules for machinery'', ''Customs'', ''id'', ''kind,month_pct,year_pct,effective_from''),
    (''cst.machine_stay'', ''Machinery released temporarily'', ''Customs'', ''name'', ''kind,left_on,left_ref''),
    (''cst.origin_proof'',');
