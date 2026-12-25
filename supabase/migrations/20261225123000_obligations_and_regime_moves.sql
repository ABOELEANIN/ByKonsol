-- Release 23 (programme V6.0). What is owed to customs, per import line and per kind of charge, with a ledger of every change; the controlled
-- release for the local market out of temporary admission, a free zone, an economic zone or a temporary import; and temporary imports (TMP) with
-- serial number, permit and extensions. A guarantee covers what is owed and never lowers it.

insert into public.modules (code, name, direction, scope, family, settings_group, sort_order, description) values
  ('TMP', 'Temporary Import Management', 'INBOUND', 'FOREIGN', 'COMPLIANCE', 2, 9,
   'Machinery, equipment and tools that stay in the country for a time: charge per month, extensions, export again or release for good')
on conflict (code) do nothing;

-- 1. A temporary import is a regime of its own ----------------------------------------------------------------------------------------------
alter table cst.declaration drop constraint declaration_regime_check;
alter table cst.declaration add constraint declaration_regime_check check (regime in ('HOME_USE', 'EXPORT', 'TEMP_ADMISSION', 'TEMP_IMPORT', 'FREE_ZONE', 'ECONOMIC_ZONE', 'DRAWBACK', 'TRANSIT', 'RE_EXPORT', 'QIZ'));
alter table cst.guarantee drop constraint guarantee_scheme_check;
alter table cst.guarantee add constraint guarantee_scheme_check check (scheme in ('ANY', 'TAD', 'TMP', 'DRW', 'FZN', 'EZN', 'TRANSIT'));
alter table cst.guarantee
  add column beneficiary text check (length(beneficiary) <= 200),
  add column renew_on date,
  add column charges numeric(18,2) check (charges >= 0),
  add constraint guarantee_renew_check check (renew_on >= issued_on);
alter table cst.machine_stay
  add column serial_no text check (length(serial_no) <= 100),
  add column asset_code text check (length(asset_code) <= 100),
  add column permit_no text check (length(permit_no) <= 100),
  add column approved_until date;

create table cst.machine_extension (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references core.organizations (organization_id),
  machine_id uuid not null references cst.machine_stay (id),
  until_day date not null,
  permit_no text not null check (length(trim(permit_no)) between 1 and 100),
  decided_on date not null,
  note text check (length(note) <= 2000),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  undone_by uuid,
  undone_why text check (length(undone_why) <= 2000),
  check (until_day > decided_on)
);
comment on table cst.machine_extension is '[Longer stays of temporary imports|Customs|permit_no|until_day,permit_no,decided_on] Each time customs lets a machine stay longer. A row is only taken back, never changed.';
create index ix_machine_extension_machine on cst.machine_extension (machine_id);
create index ix_machine_extension_tenant on cst.machine_extension (tenant_id);

-- 2. The ledger of obligations ----------------------------------------------------------------------------------------------------------------
create table cst.obligation_move (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references core.organizations (organization_id),
  line_id uuid not null references cst.declaration_line (id),
  component text not null check (component in ('DUTY', 'VAT', 'ADDITIONAL_DUTY', 'MONTHLY_CHARGE', 'VAT_ON_MONTHLY_CHARGE', 'OTHER_DUTY', 'OTHER_TAX', 'FEE')),
  kind text not null check (kind in ('INCREASE', 'REDUCTION', 'PAYMENT', 'EXEMPTION', 'DEFERRAL', 'DISPUTE', 'DISPUTE_END', 'DISCHARGE', 'REVERSAL')),
  amount numeric(18,2) not null check (amount > 0),
  happened_on date not null,
  until_day date,
  reference text not null check (length(trim(reference)) between 1 and 200),
  basis numeric(18,2) check (basis >= 0),
  rate_pct numeric(9,4) check (rate_pct between 0 and 3000),
  rule text check (length(rule) <= 500),
  note text check (length(note) <= 2000),
  reverses_id bigint references cst.obligation_move (id),
  status text not null default 'DRAFT' check (status in ('DRAFT', 'APPROVED', 'REFUSED')),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  decided_by uuid,
  decided_at timestamptz,
  decided_why text check (length(decided_why) <= 2000),
  check ((kind = 'REVERSAL') = (reverses_id is not null)),
  check ((kind = 'DEFERRAL') = (until_day is not null)),
  check (until_day >= happened_on),
  check ((status = 'DRAFT') = (decided_at is null)),
  check (status <> 'REFUSED' or decided_why is not null)
);
comment on table cst.obligation_move is '[Changes of what is owed to customs|Customs|reference|component,kind,amount,happened_on,status] The ledger of customs obligations: every increase, payment, reduction, exemption, deferral, dispute, discharge and reversal of one kind of charge on one import line. A row is decided once by a second person and never changed.';
create index ix_obligation_move_line on cst.obligation_move (line_id, component);
create index ix_obligation_move_tenant on cst.obligation_move (tenant_id);
create unique index ux_obligation_move_reversed on cst.obligation_move (reverses_id) where status <> 'REFUSED';
create unique index ux_obligation_move_receipt on cst.obligation_move (tenant_id, line_id, component, upper(trim(reference))) where kind = 'PAYMENT' and status <> 'REFUSED';

create table cst.obligation_treatment (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references core.organizations (organization_id),
  component text not null check (component in ('DUTY', 'VAT', 'ADDITIONAL_DUTY', 'MONTHLY_CHARGE', 'VAT_ON_MONTHLY_CHARGE', 'OTHER_DUTY', 'OTHER_TAX', 'FEE')),
  regime text not null default 'ANY' check (regime in ('ANY', 'HOME_USE', 'TEMP_ADMISSION', 'TEMP_IMPORT', 'FREE_ZONE', 'ECONOMIC_ZONE', 'DRAWBACK', 'QIZ')),
  accounting text not null check (accounting in ('COST_OF_GOODS', 'EXPENSE', 'RECEIVABLE', 'MEMO')),
  recovery text not null check (recovery in ('YES', 'NO', 'DEPENDS')),
  account text check (length(account) <= 100),
  basis text not null check (length(trim(basis)) between 1 and 1000),
  valid_from date not null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  unique (tenant_id, component, regime, valid_from)
);
comment on table cst.obligation_treatment is '[How charges of customs are treated|Customs|component|component,regime,accounting,recovery,valid_from] For each kind of charge: into the cost of the goods, an expense, to be claimed back, or only noted; whether it comes back; the account; and what this stands on. A new treatment starts on a day, the old one stays.';

-- 3. Release for the local market --------------------------------------------------------------------------------------------------------------
create table cst.regime_move (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  move_no text not null check (length(trim(move_no)) between 1 and 60),
  module text not null check (module in ('TAD', 'FZN', 'EZN', 'TMP')),
  item_code text,
  lot_no text,
  machine_id uuid references cst.machine_stay (id),
  source_line_id uuid references cst.declaration_line (id),
  qty numeric(28,10) check (qty > 0),
  authority_no text check (length(authority_no) <= 100),
  authority_on date,
  new_line_id uuid references cst.declaration_line (id),
  credit numeric(18,2) not null default 0 check (credit >= 0),
  credit_basis text check (length(credit_basis) <= 1000),
  note text check (length(note) <= 2000),
  status text not null default 'DRAFT' check (status in ('DRAFT', 'APPROVED', 'DONE', 'WITHDRAWN', 'REVERSED')),
  reason text check (length(reason) <= 2000),
  release_id bigint references goods_services.custody_release (release_id),
  done_on date,
  prepared_by uuid default auth.uid(),
  approved_by uuid,
  approved_at timestamptz,
  finished_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, move_no),
  check ((module = 'TMP') = (machine_id is not null)),
  check ((module = 'TMP') = (lot_no is null) and (lot_no is null) = (item_code is null) and (lot_no is null) = (qty is null)),
  check (credit = 0 or credit_basis is not null),
  check (status not in ('DONE', 'REVERSED') or new_line_id is not null and done_on is not null)
);
comment on table cst.regime_move is '[Releases for the local market|Customs|move_no|module,item_code,lot_no,qty,status] Goods under temporary admission, in a free or economic zone, or a temporary import, that are released for good: the approval of the authority, the new declaration with duty and VAT in force, credits, and two people. The first declaration stays as it was.';
create unique index ux_regime_move_line on cst.regime_move (new_line_id) where status not in ('WITHDRAWN', 'REVERSED');
create unique index ux_regime_move_machine on cst.regime_move (machine_id) where status not in ('WITHDRAWN', 'REVERSED');
create index ix_regime_move_source on cst.regime_move (source_line_id);
create index ix_regime_move_release on cst.regime_move (release_id);

do $$
declare t text;
begin
  foreach t in array array['machine_extension', 'obligation_move', 'obligation_treatment', 'regime_move'] loop
    execute format('alter table cst.%I enable row level security', t);
    execute format('revoke all on cst.%I from public, anon, authenticated', t);
    execute format('grant select on cst.%I to authenticated', t);
    execute format('create policy tenant_read on cst.%I for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), ''{}''::uuid[])))', t);
    execute format('create policy "managers: read" on cst.%I as restrictive for select to authenticated using ((select public.fn_is_manager()))', t);
    execute format('create policy "modules of the person" on cst.%I as restrictive for select to authenticated using (not (select public.fn_my_module_off(''CST'')))', t);
    perform audit.fn_attach(format('cst.%I', t)::regclass, '{}');
  end loop;
end $$;

-- a row of the ledger is decided once and then stays as it is
create function cst.trg_ledger_stays() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and old.status = 'DRAFT' and to_jsonb(old) - '{status,decided_by,decided_at,decided_why}'::text[] = to_jsonb(new) - '{status,decided_by,decided_at,decided_why}'::text[] then return new; end if;
  raise exception 'The ledger of customs is never changed. Record a reversal instead.' using errcode = '42501';
end $$;
create trigger trg_10_stays before update or delete on cst.obligation_move for each row execute function cst.trg_ledger_stays();
create trigger trg_10_append_only before update or delete on cst.obligation_treatment for each row execute function goods_services.guard_append_only();

-- goods that were released for good are already in the stock: their new declaration brings no second receipt
create function cst.trg_no_second_receipt() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from cst.regime_move m where m.new_line_id = new.declaration_line_id and m.status not in ('WITHDRAWN', 'REVERSED')) then
    raise exception 'This declaration releases goods that are already in stock. They are not received a second time.' using errcode = '23514'; end if;
  if exists (select 1 from cst.declaration_line l join cst.declaration d on d.id = l.declaration_id where l.id = new.declaration_line_id and d.regime = 'TEMP_IMPORT') then
    raise exception 'A temporary import is followed as a machine, not as stock' using errcode = '23514'; end if;
  return new;
end $$;
create trigger trg_05_no_second_receipt before insert or update of declaration_line_id on goods_services.lot for each row when (new.declaration_line_id is not null) execute function cst.trg_no_second_receipt();
revoke all on function cst.trg_no_second_receipt() from public, anon, authenticated;

-- 4. Temporary imports --------------------------------------------------------------------------------------------------------------------------
create function cst.fn_machine_tenant() returns uuid language plpgsql set search_path = '' as $$
declare v_t uuid := cst.fn_manager_tenant();
begin
  if not public.fn_module_on(v_t, 'TAD') and not public.fn_module_on(v_t, 'TMP') then raise exception 'This module is switched off for this organization. The Logistics Manager can switch it on in Settings.'; end if;
  return v_t;
end $$;

-- the day by which a machine has to leave: the last extension that holds, else the day of the permit
create function cst.fn_machine_until(p_machine uuid) returns date language sql stable set search_path = '' as $$
  select coalesce((select e.until_day from cst.machine_extension e where e.machine_id = p_machine and e.undone_why is null order by e.decided_on desc, e.id desc limit 1),
    (select x.approved_until from cst.machine_stay x where x.id = p_machine))
$$;

create or replace function public.fn_tad_machines() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_t uuid := cst.fn_manager_tenant();
begin
  perform public.fn_need_module('TAD', 'TMP');
  return jsonb_build_object('on', public.fn_module_on(v_t, 'TAD') or public.fn_module_on(v_t, 'TMP'),
    'machines', coalesce((select jsonb_agg(to_jsonb(m) - 'rule_id' || jsonb_build_object('name', x.name, 'kind', x.kind, 'line_id', l.id, 'declaration_no', d.declaration_no, 'line_no', l.line_no, 'note', x.note,
        'left_how', x.left_how, 'left_on', x.left_on, 'left_ref', x.left_ref, 'month_pct', r.month_pct, 'year_pct', r.year_pct, 'regime', d.regime,
        'serial_no', x.serial_no, 'asset_code', x.asset_code, 'permit_no', x.permit_no, 'approved_until', x.approved_until, 'until', cst.fn_machine_until(x.id),
        'extensions', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'until_day', e.until_day, 'permit_no', e.permit_no, 'decided_on', e.decided_on, 'note', e.note, 'undone_why', e.undone_why,
          'by', (select u.full_name from public.users u where u.id = e.created_by)) order by e.decided_on, e.id) from cst.machine_extension e where e.machine_id = x.id), '[]'),
        'payments', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'paid_on', p.paid_on, 'amount', p.amount, 'receipt', p.receipt, 'undone_why', p.undone_why,
          'by', (select u.full_name from public.users u where u.id = p.created_by)) order by p.paid_on, p.id) from cst.machine_payment p where p.machine_id = x.id), '[]'))
        order by x.left_on desc nulls first, m.released_on, x.name)
      from cst.fn_machines(v_t) m join cst.machine_stay x on x.id = m.id join cst.declaration_line l on l.id = x.declaration_line_id join cst.declaration d on d.id = l.declaration_id left join cst.machine_rule r on r.id = m.rule_id), '[]'),
    'lines', coalesce((select jsonb_agg(jsonb_build_object('line_id', l.id, 'declaration_no', d.declaration_no, 'line_no', l.line_no, 'description', coalesce(l.description, l.item_code), 'released_on', d.released_at::date) order by d.released_at desc, l.line_no)
      from cst.declaration d join cst.declaration_line l on l.declaration_id = d.id where d.tenant_id = v_t and d.direction = 'IMPORT' and d.regime in ('TEMP_ADMISSION', 'TEMP_IMPORT') and d.status = 'RELEASED' and d.released_at is not null
        and not exists (select 1 from cst.machine_stay x where x.declaration_line_id = l.id and x.removed_why is null)), '[]'),
    'unconfirmed', exists (select 1 from cst.machine_rule r join cst.reg_source s on s.id = r.source_id where s.verified_on is null));
end $$;

create or replace function public.fn_tad_machine_save(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_t uuid; v_id uuid := nullif(p ->> 'id', '')::uuid; v_line uuid := nullif(p ->> 'line_id', '')::uuid; v_in date; v_out date := nullif(p ->> 'left_on', '')::date; v_how text := nullif(p ->> 'left_how', ''); v_ref text := nullif(trim(p ->> 'left_ref'), ''); v_until date := nullif(p ->> 'approved_until', '')::date;
begin
  perform public.fn_need_module('TAD', 'TMP');
  v_t := cst.fn_machine_tenant();
  if v_id is not null then
    select x.declaration_line_id into v_line from cst.machine_stay x where x.id = v_id and x.tenant_id = v_t and x.removed_why is null for update;
    if v_line is null then raise exception 'Machine not found'; end if;
    if exists (select 1 from cst.regime_move m where m.machine_id = v_id and m.status = 'DONE') then raise exception 'This machine was released for good. Take the release back first.'; end if;
  end if;
  select d.released_at::date into v_in from cst.declaration_line l join cst.declaration d on d.id = l.declaration_id where l.id = v_line and d.tenant_id = v_t and d.direction = 'IMPORT' and d.regime in ('TEMP_ADMISSION', 'TEMP_IMPORT') and d.status = 'RELEASED';
  if v_in is null then raise exception 'Choose an import line that customs released temporarily'; end if;
  if nullif(trim(p ->> 'name'), '') is null then raise exception 'Enter the name of the machine'; end if;
  if coalesce(p ->> 'kind', '') not in ('GENERAL', 'RENEWABLE') then raise exception 'Choose the kind of machine'; end if;
  if num_nonnulls(v_out, v_how, v_ref) not in (0, 3) then raise exception 'Enter how the machine left, the day and the declaration together'; end if;
  if v_out < v_in or v_until < v_in then raise exception 'The machine was released on %', v_in; end if;
  if v_out > current_date then raise exception 'The day cannot be in the future'; end if;
  if v_id is null then
    insert into cst.machine_stay (tenant_id, declaration_line_id, name, kind) values (v_t, v_line, left(trim(p ->> 'name'), 200), p ->> 'kind') returning id into v_id;
  end if;
  update cst.machine_stay set name = left(trim(p ->> 'name'), 200), kind = p ->> 'kind', left_how = v_how, left_on = v_out, left_ref = left(v_ref, 200), note = left(nullif(trim(p ->> 'note'), ''), 2000),
    serial_no = left(nullif(trim(p ->> 'serial_no'), ''), 100), asset_code = left(nullif(trim(p ->> 'asset_code'), ''), 100), permit_no = left(nullif(trim(p ->> 'permit_no'), ''), 100), approved_until = v_until, updated_at = now() where id = v_id;
  return v_id;
exception when unique_violation then raise exception 'This import line is already in the list';
end $$;

create or replace function public.fn_tad_machine_remove(p_id uuid, p_note text) returns void language plpgsql security definer set search_path = '' as $$
declare v_t uuid;
begin
  perform public.fn_need_module('TAD', 'TMP');
  v_t := cst.fn_manager_tenant();
  if nullif(trim(p_note), '') is null then raise exception 'Enter the reason'; end if;
  perform 1 from cst.machine_stay where id = p_id and tenant_id = v_t and removed_why is null for update;
  if not found then raise exception 'Machine not found'; end if;
  if exists (select 1 from cst.machine_payment where machine_id = p_id and undone_why is null) then raise exception 'Take back the payments of this machine first'; end if;
  if exists (select 1 from cst.regime_move where machine_id = p_id and status not in ('WITHDRAWN', 'REVERSED')) then raise exception 'Take back the release for good of this machine first'; end if;
  update cst.machine_stay set removed_why = left(trim(p_note), 2000), updated_at = now() where id = p_id;
end $$;

create or replace function public.fn_tad_payment_undo(p_id bigint, p_note text) returns void language plpgsql security definer set search_path = '' as $$
declare v_t uuid;
begin
  perform public.fn_need_module('TAD', 'TMP');
  v_t := cst.fn_manager_tenant();
  if nullif(trim(p_note), '') is null then raise exception 'Enter the reason'; end if;
  update cst.machine_payment set undone_why = left(trim(p_note), 2000), undone_by = auth.uid() where id = p_id and tenant_id = v_t and undone_why is null;
  if not found then raise exception 'This payment was already taken back'; end if;
end $$;

create function public.fn_tad_extension_save(p jsonb) returns bigint language plpgsql security definer set search_path = '' as $$
declare v_t uuid; x cst.machine_stay; v_until date := nullif(p ->> 'until_day', '')::date; v_now date; v_id bigint;
begin
  perform public.fn_need_module('TAD', 'TMP');
  v_t := cst.fn_machine_tenant();
  select * into x from cst.machine_stay where id = nullif(p ->> 'machine_id', '')::uuid and tenant_id = v_t and removed_why is null for update;
  if x.id is null then raise exception 'Machine not found'; end if;
  if x.left_on is not null then raise exception 'This machine has already left'; end if;
  if nullif(trim(p ->> 'permit_no'), '') is null then raise exception 'Enter the number of the paper'; end if;
  if v_until is null then raise exception 'Enter the new last day'; end if;
  v_now := cst.fn_machine_until(x.id);
  if v_until <= v_now then raise exception 'The machine may already stay until %', v_now; end if;
  insert into cst.machine_extension (tenant_id, machine_id, until_day, permit_no, decided_on, note)
    values (v_t, x.id, v_until, left(trim(p ->> 'permit_no'), 100), cst.fn_day(p ->> 'decided_on'), left(nullif(trim(p ->> 'note'), ''), 2000)) returning id into v_id;
  return v_id;
exception when check_violation then raise exception 'The new last day has to be after the day of the decision';
end $$;

create function public.fn_tad_extension_undo(p_id bigint, p_note text) returns void language plpgsql security definer set search_path = '' as $$
declare v_t uuid;
begin
  perform public.fn_need_module('TAD', 'TMP');
  v_t := cst.fn_manager_tenant();
  if nullif(trim(p_note), '') is null then raise exception 'Enter the reason'; end if;
  update cst.machine_extension set undone_why = left(trim(p_note), 2000), undone_by = auth.uid() where id = p_id and tenant_id = v_t and undone_why is null;
  if not found then raise exception 'This extension was already taken back'; end if;
end $$;

-- 5. What is owed -------------------------------------------------------------------------------------------------------------------------------
-- The part of a line under a suspended regime that is settled: exported, exported again, destroyed or released for good.
create function cst.fn_line_settled(p_tenant uuid) returns table (line_id uuid, share numeric) language sql stable set search_path = '' as $$
  select b.declaration_line_id, least(1, sum(b.export_written_off_qty + b.released_qty) / nullif(sum(b.received_qty), 0)) from goods_services.custody_balance b
    where b.organization_uid = core.tenant_org(p_tenant) and b.declaration_line_id is not null group by 1
  union all select x.declaration_line_id, case when x.left_on is null then 0 else 1 end from cst.machine_stay x where x.tenant_id = p_tenant and x.removed_why is null
$$;

-- One row per import line and kind of charge. Each question has a column of its own; none of them is folded into one status.
create function cst.fn_obligations(p_tenant uuid) returns table (line_id uuid, component text, provisional boolean, paid_known boolean, assessed numeric, increased numeric, reduced numeric, exempt numeric, paid numeric, discharged numeric,
  outstanding numeric, suspended numeric, deferred numeric, payable numeric, disputed numeric, refunded numeric, recovery text, accounting text, account text) language sql stable set search_path = '' as $$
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
    select r.*, case when r.held then greatest(0, least(r.outstanding, r.assessed - round(r.assessed * r.share, 2))) else 0 end as suspended from rest r
  )
  select s.id, s.component, s.provisional, s.paid_known, s.assessed, s.increased, s.reduced, s.exempt, s.paid, s.discharged, s.outstanding, s.suspended,
    greatest(0, least(s.deferral, s.outstanding - s.suspended)), greatest(0, s.outstanding - s.suspended - s.deferral), greatest(0, s.disputed),
    case when s.component = 'DUTY' then round(coalesce(b.refunded, 0), 2) else 0 end, y.recovery, y.accounting, y.account
  from split s left join back b on b.line_id = s.id
  left join lateral (select z.* from cst.obligation_treatment z where z.tenant_id = p_tenant and z.component = s.component and z.regime in ('ANY', s.regime) and z.valid_from <= s.day
    order by z.regime = 'ANY', z.valid_from desc limit 1) y on true
$$;

-- What a guarantee has to cover beside what it covers now. Cover in another currency is told, not converted.
create function cst.fn_obligation_cover(p_tenant uuid) returns table (declaration_id uuid, currency text, needed numeric, covered numeric, other_currency boolean) language sql stable set search_path = '' as $$
  select d.id, d.tax_currency, o.needed, coalesce(g.covered, 0), coalesce(g.other, false)
  from (select l.declaration_id, sum(y.suspended + y.deferred) as needed from cst.fn_obligations(p_tenant) y join cst.declaration_line l on l.id = y.line_id group by 1) o join cst.declaration d on d.id = o.declaration_id
  left join lateral (select sum(case m.kind when 'USE' then m.amount else -m.amount end) filter (where q.currency = d.tax_currency) as covered, bool_or(q.currency <> d.tax_currency) as other
    from cst.guarantee_move m join cst.guarantee q on q.id = m.guarantee_id join cst.fn_guarantees(p_tenant) f on f.id = q.id
    where m.declaration_id = d.id and m.kind in ('USE', 'RELEASE') and coalesce(f.last_day, current_date) >= current_date and not exists (select 1 from cst.guarantee_move r where r.reverses_id = m.id)) g on true
  where o.needed > 0 or g.covered > 0
$$;

create function public.fn_obl_home(p_open boolean default true) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_t uuid;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_manager_tenant();
  return jsonb_build_object('organization', v_t, 'me', auth.uid(),
    'lines', coalesce((select jsonb_agg(jsonb_build_object('line_id', l.id, 'declaration_id', d.id, 'declaration_no', d.declaration_no, 'line_no', l.line_no, 'item_code', l.item_code, 'description', l.description, 'hs_code', l.hs_code,
        'regime', d.regime, 'status', d.status, 'registered_on', d.lodged_at::date, 'released_on', d.released_at::date, 'customs_value', l.customs_value, 'value_currency', d.currency, 'currency', d.tax_currency,
        'office', (select u.unl_name from md.unl u where u.unl_code = d.customs_office), 'discharge', (select u.unl_name from md.unl u where u.unl_code = d.discharge_place), 'parts', y.parts)
        order by d.lodged_at desc nulls last, d.declaration_no, l.line_no)
      from (select o.line_id, jsonb_agg(to_jsonb(o) - 'line_id' order by array_position('{DUTY,VAT,ADDITIONAL_DUTY,MONTHLY_CHARGE,VAT_ON_MONTHLY_CHARGE,OTHER_DUTY,OTHER_TAX,FEE}', o.component)) as parts,
          bool_or(o.outstanding is null or o.outstanding <> 0 or o.disputed > 0) as open from cst.fn_obligations(v_t) o group by 1) y
      join cst.declaration_line l on l.id = y.line_id join cst.declaration d on d.id = l.declaration_id where y.open or not coalesce(p_open, true)), '[]'),
    'moves', coalesce((select jsonb_agg(to_jsonb(m) - 'tenant_id' || jsonb_build_object('declaration_no', d.declaration_no, 'line_no', l.line_no, 'currency', d.tax_currency, 'by', (select u.full_name from public.users u where u.id = m.created_by),
        'decider', (select u.full_name from public.users u where u.id = m.decided_by), 'reversed', exists (select 1 from cst.obligation_move r where r.reverses_id = m.id and r.status <> 'REFUSED')) order by m.id desc)
      from cst.obligation_move m join cst.declaration_line l on l.id = m.line_id join cst.declaration d on d.id = l.declaration_id where m.tenant_id = v_t), '[]'),
    'treatments', coalesce((select jsonb_agg(to_jsonb(z) - 'tenant_id' || jsonb_build_object('by', (select u.full_name from public.users u where u.id = z.created_by)) order by z.component, z.regime, z.valid_from desc) from cst.obligation_treatment z where z.tenant_id = v_t), '[]'),
    'cover', coalesce((select jsonb_agg(jsonb_build_object('declaration_id', c.declaration_id, 'declaration_no', d.declaration_no, 'regime', d.regime, 'currency', c.currency, 'needed', c.needed, 'covered', c.covered,
        'unsecured', greatest(0, c.needed - c.covered), 'other_currency', c.other_currency) order by greatest(0, c.needed - c.covered) desc, d.declaration_no) from cst.fn_obligation_cover(v_t) c join cst.declaration d on d.id = c.declaration_id), '[]'));
end $$;

create function public.fn_obl_move_save(p jsonb) returns bigint language plpgsql security definer set search_path = '' as $$
declare v_t uuid; m cst.obligation_move; r cst.obligation_move; v_day date := cst.fn_day(p ->> 'happened_on'); v_id bigint;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_manager_tenant();
  if nullif(p ->> 'reverses_id', '') is not null then
    select * into r from cst.obligation_move where id = (p ->> 'reverses_id')::bigint and tenant_id = v_t for update;
    if r.id is null or r.status <> 'APPROVED' or r.kind = 'REVERSAL' then raise exception 'Only an approved change can be reversed'; end if;
    if nullif(trim(p ->> 'note'), '') is null then raise exception 'Enter the reason'; end if;
    m.line_id := r.line_id; m.component := r.component; m.kind := 'REVERSAL'; m.amount := r.amount; m.reference := r.reference;
  else
    m.line_id := nullif(p ->> 'line_id', '')::uuid; m.component := p ->> 'component'; m.kind := p ->> 'kind'; m.amount := round(nullif(p ->> 'amount', '')::numeric, 2); m.reference := left(nullif(trim(p ->> 'reference'), ''), 200);
    if not exists (select 1 from cst.declaration_line l join cst.declaration d on d.id = l.declaration_id where l.id = m.line_id and d.tenant_id = v_t and d.direction = 'IMPORT' and d.status not in ('DRAFT', 'CANCELLED')) then raise exception 'Choose the line of an import declaration'; end if;
    if m.component is null then raise exception 'Choose the kind of charge'; end if;
    if coalesce(m.kind, 'REVERSAL') = 'REVERSAL' then raise exception 'Choose what changes'; end if;
    if coalesce(m.amount, 0) <= 0 then raise exception 'Enter an amount above 0'; end if;
    if m.reference is null then raise exception 'Enter the number of the receipt or the decision'; end if;
    if m.kind = 'DEFERRAL' and nullif(p ->> 'until_day', '') is null then raise exception 'Enter the day until which customs waits'; end if;
  end if;
  insert into cst.obligation_move (tenant_id, line_id, component, kind, amount, happened_on, until_day, reference, basis, rate_pct, rule, note, reverses_id)
    values (v_t, m.line_id, m.component, m.kind, m.amount, v_day, case when m.kind = 'DEFERRAL' then (p ->> 'until_day')::date end, m.reference, nullif(p ->> 'basis', '')::numeric, nullif(p ->> 'rate_pct', '')::numeric,
      left(nullif(trim(p ->> 'rule'), ''), 500), left(nullif(trim(p ->> 'note'), ''), 2000), r.id) returning id into v_id;
  return v_id;
exception
  when unique_violation then raise exception 'This receipt or reversal is already recorded';
  when check_violation then raise exception 'Check the kind of charge, the days, the basis and the rate';
end $$;

create function public.fn_obl_move_step(p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v_t uuid; m cst.obligation_move; act text := p ->> 'action'; v_note text := left(nullif(trim(p ->> 'note'), ''), 2000); v_open numeric; v_disputed numeric;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_manager_tenant();
  select * into m from cst.obligation_move where id = nullif(p ->> 'id', '')::bigint and tenant_id = v_t for update;
  if m.id is null then raise exception 'Change not found'; end if;
  if m.status <> 'DRAFT' then raise exception 'This change was already decided'; end if;
  if act = 'REFUSE' then
    if v_note is null then raise exception 'Enter the reason'; end if;
    update cst.obligation_move set status = 'REFUSED', decided_by = auth.uid(), decided_at = now(), decided_why = v_note where id = m.id;
    return;
  elsif act is distinct from 'APPROVE' then raise exception 'Choose approve or refuse'; end if;
  perform cst.fn_two_people(v_t, m.created_by);
  select o.outstanding, o.disputed into v_open, v_disputed from cst.fn_obligations(v_t) o where o.line_id = m.line_id and o.component = m.component;
  if m.kind in ('PAYMENT', 'REDUCTION', 'EXEMPTION', 'DISCHARGE', 'DEFERRAL', 'DISPUTE') and m.amount > coalesce(v_open, 0) then raise exception 'Only % is still open on this charge', coalesce(v_open, 0); end if;
  if m.kind = 'DISPUTE_END' and m.amount > coalesce(v_disputed, 0) then raise exception 'Only % is in dispute on this charge', coalesce(v_disputed, 0); end if;
  update cst.obligation_move set status = 'APPROVED', decided_by = auth.uid(), decided_at = now(), decided_why = v_note where id = m.id;
end $$;

create function public.fn_obl_treatment_save(p jsonb) returns bigint language plpgsql security definer set search_path = '' as $$
declare v_t uuid; v_id bigint;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_manager_tenant();
  if nullif(trim(p ->> 'basis'), '') is null then raise exception 'Enter what this treatment stands on'; end if;
  if nullif(p ->> 'valid_from', '') is null then raise exception 'Enter the first day of this treatment'; end if;
  insert into cst.obligation_treatment (tenant_id, component, regime, accounting, recovery, account, basis, valid_from)
    values (v_t, p ->> 'component', coalesce(nullif(p ->> 'regime', ''), 'ANY'), p ->> 'accounting', p ->> 'recovery', left(nullif(trim(p ->> 'account'), ''), 100), left(trim(p ->> 'basis'), 1000), (p ->> 'valid_from')::date) returning id into v_id;
  return v_id;
exception
  when unique_violation then raise exception 'A treatment of this charge already starts on this day';
  when check_violation or not_null_violation then raise exception 'Choose the charge, the accounting and whether it comes back';
end $$;

-- 6. Release for the local market ------------------------------------------------------------------------------------------------------------------
-- What can still be released of a lot: the balance less what other releases already keep
create function cst.fn_releasable(p_tenant uuid, p_but uuid default null) returns table (item_code text, lot_no text, module text, line_id uuid, deadline date, balance numeric, free numeric) language sql stable set search_path = '' as $$
  select b.item_code, b.lot_no, case b.customs_regime when 'TEMPORARY_ADMISSION' then 'TAD' when 'FREE_ZONE' then 'FZN' else 'EZN' end, b.declaration_line_id, b.deadline, b.balance_qty,
    b.balance_qty - coalesce((select sum(m.qty) from cst.regime_move m where m.tenant_id = p_tenant and m.item_code = b.item_code and m.lot_no = b.lot_no and m.status in ('DRAFT', 'APPROVED') and m.id is distinct from p_but), 0)
  from goods_services.custody_balance b where b.organization_uid = core.tenant_org(p_tenant) and b.customs_regime in ('TEMPORARY_ADMISSION', 'FREE_ZONE', 'ECONOMIC_ZONE') and b.balance_qty > 0
$$;

create function public.fn_rgm_home() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_t uuid; v_org text;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_manager_tenant();
  v_org := core.tenant_org(v_t);
  return jsonb_build_object('organization', v_t, 'me', auth.uid(),
    'moves', coalesce((select jsonb_agg(to_jsonb(m) - 'tenant_id' || jsonb_build_object('uom', g.base_uom, 'machine', x.name, 'source_no', sd.declaration_no, 'source_line', sl.line_no, 'new_no', nd.declaration_no, 'new_line', nl.line_no, 'new_status', nd.status, 'currency', nd.tax_currency,
        'taxes', coalesce((select jsonb_agg(jsonb_build_object('tax_type', t.tax_type, 'amount', round(t.amount * case when nd.currency = nd.tax_currency then 1 else nd.fx_rate end, 2), 'paid', t.paid_amount, 'provisional', t.is_estimate) order by t.tax_type) from cst.declaration_tax t where t.line_id = nl.id), '[]'),
        'prepared', (select u.full_name from public.users u where u.id = m.prepared_by), 'approver', (select u.full_name from public.users u where u.id = m.approved_by),
        'papers', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'kind', f.kind, 'file_name', f.file_name, 'storage_path', f.storage_path, 'added_on', f.created_at::date, 'by', (select u.full_name from public.users u where u.id = f.created_by), 'removed_why', f.removed_why) order by f.id)
          from cst.paper f where f.about = 'REGIME_MOVE' and f.about_id = m.id), '[]')) order by m.created_at desc)
      from cst.regime_move m left join goods_services.goods_services g on g.organization_uid = v_org and g.item_code = m.item_code left join cst.machine_stay x on x.id = m.machine_id
      left join cst.declaration_line sl on sl.id = m.source_line_id left join cst.declaration sd on sd.id = sl.declaration_id left join cst.declaration_line nl on nl.id = m.new_line_id left join cst.declaration nd on nd.id = nl.declaration_id where m.tenant_id = v_t), '[]'),
    'lots', coalesce((select jsonb_agg(to_jsonb(f) || jsonb_build_object('uom', g.base_uom, 'name', g.description, 'declaration_no', d.declaration_no) order by f.deadline nulls last, f.item_code, f.lot_no)
      from cst.fn_releasable(v_t) f join goods_services.goods_services g on g.organization_uid = v_org and g.item_code = f.item_code left join cst.declaration_line l on l.id = f.line_id left join cst.declaration d on d.id = l.declaration_id
      where f.free > 0 and public.fn_module_on(v_t, f.module)), '[]'),
    'machines', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'serial_no', x.serial_no, 'declaration_no', d.declaration_no, 'duty', y.duty, 'currency', y.currency, 'month_pct', r.month_pct, 'credit', round(y.duty * r.month_pct / 100, 2)) order by x.name)
      from cst.machine_stay x join cst.fn_machines(v_t) y on y.id = x.id join cst.declaration_line l on l.id = x.declaration_line_id join cst.declaration d on d.id = l.declaration_id left join cst.machine_rule r on r.id = y.rule_id
      where x.left_on is null and not exists (select 1 from cst.regime_move m where m.machine_id = x.id and m.status not in ('WITHDRAWN', 'REVERSED'))), '[]'),
    'declarations', coalesce((select jsonb_agg(jsonb_build_object('line_id', l.id, 'declaration_no', d.declaration_no, 'line_no', l.line_no, 'item_code', l.item_code, 'description', l.description, 'quantity', l.quantity, 'uom', l.uom, 'status', d.status) order by d.lodged_at desc nulls last, l.line_no)
      from cst.declaration d join cst.declaration_line l on l.declaration_id = d.id where d.tenant_id = v_t and d.direction = 'IMPORT' and d.regime = 'HOME_USE' and d.status <> 'CANCELLED'
        and not exists (select 1 from goods_services.lot z where z.declaration_line_id = l.id) and not exists (select 1 from cst.regime_move m where m.new_line_id = l.id and m.status not in ('WITHDRAWN', 'REVERSED'))), '[]'));
end $$;

create function public.fn_rgm_save(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_t uuid; m cst.regime_move; f record; v_qty numeric := nullif(p ->> 'qty', '')::numeric; v_machine uuid := nullif(p ->> 'machine_id', '')::uuid; v_new uuid := nullif(p ->> 'new_line_id', '')::uuid; v_credit numeric := coalesce(nullif(p ->> 'credit', '')::numeric, 0); v_until date := nullif(p ->> 'authority_on', '')::date;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_manager_tenant();
  if nullif(p ->> 'id', '') is not null then
    select * into m from cst.regime_move where id = (p ->> 'id')::uuid and tenant_id = v_t for update;
    if m.id is null then raise exception 'Release not found'; end if;
    if m.status not in ('DRAFT', 'APPROVED') then raise exception 'This release is finished. It is not changed any more.'; end if;
  else m.id := gen_random_uuid(); m.status := 'DRAFT'; end if;
  if nullif(trim(p ->> 'move_no'), '') is null then raise exception 'Enter a number for this release'; end if;
  if v_until > current_date then raise exception 'The day cannot be in the future'; end if;
  if v_credit < 0 or v_credit > 0 and nullif(trim(p ->> 'credit_basis'), '') is null then raise exception 'Write down what the credit stands on'; end if;
  if v_new is not null and not exists (select 1 from cst.declaration_line l join cst.declaration d on d.id = l.declaration_id where l.id = v_new and d.tenant_id = v_t and d.direction = 'IMPORT' and d.regime = 'HOME_USE' and d.status <> 'CANCELLED') then
    raise exception 'Choose a line of an import declaration for home use'; end if;
  if v_new is not null and exists (select 1 from goods_services.lot z where z.declaration_line_id = v_new) then raise exception 'Goods were already received on this declaration line. Choose the line that releases goods in stock.'; end if;
  -- once approved, only the new declaration, the credit and the note are still filled in
  if m.status = 'DRAFT' then
    if v_machine is not null then
      select x.declaration_line_id as line_id into f from cst.machine_stay x where x.id = v_machine and x.tenant_id = v_t and x.removed_why is null and x.left_on is null;
      if f.line_id is null then raise exception 'Choose a machine that is still in the country'; end if;
      m.module := 'TMP'; m.machine_id := v_machine; m.source_line_id := f.line_id; m.item_code := null; m.lot_no := null; m.qty := null;
    else
      select r.* into f from cst.fn_releasable(v_t, m.id) r where r.item_code = p ->> 'item_code' and r.lot_no = p ->> 'lot_no';
      if f.lot_no is null then raise exception 'Choose a lot under temporary admission or in a zone'; end if;
      if not public.fn_module_on(v_t, f.module) then raise exception 'This module is switched off for this organization. The Logistics Manager can switch it on in Settings.'; end if;
      if coalesce(v_qty, 0) <= 0 then raise exception 'Quantity must be more than 0'; end if;
      if v_qty > f.free then raise exception 'Only % of this lot can still be released', trim_scale(round(f.free, 3)); end if;
      m.module := f.module; m.machine_id := null; m.source_line_id := f.line_id; m.item_code := f.item_code; m.lot_no := f.lot_no; m.qty := v_qty;
    end if;
    m.move_no := left(trim(p ->> 'move_no'), 60); m.authority_no := left(nullif(trim(p ->> 'authority_no'), ''), 100); m.authority_on := v_until;
  end if;
  insert into cst.regime_move as t (id, tenant_id, move_no, module, item_code, lot_no, machine_id, source_line_id, qty, authority_no, authority_on, new_line_id, credit, credit_basis, note, status)
    values (m.id, v_t, m.move_no, m.module, m.item_code, m.lot_no, m.machine_id, m.source_line_id, m.qty, m.authority_no, m.authority_on, v_new, round(v_credit, 2), left(nullif(trim(p ->> 'credit_basis'), ''), 1000), left(nullif(trim(p ->> 'note'), ''), 2000), 'DRAFT')
  on conflict (id) do update set move_no = excluded.move_no, module = excluded.module, item_code = excluded.item_code, lot_no = excluded.lot_no, machine_id = excluded.machine_id, source_line_id = excluded.source_line_id, qty = excluded.qty,
    authority_no = excluded.authority_no, authority_on = excluded.authority_on, new_line_id = excluded.new_line_id, credit = excluded.credit, credit_basis = excluded.credit_basis, note = excluded.note, updated_at = now(),
    prepared_by = case when t.status = 'DRAFT' then auth.uid() else t.prepared_by end;
  return m.id;
exception when unique_violation then raise exception 'This number, machine or declaration line is already used by another release';
end $$;

-- the new declaration has to be for the same goods, released, and its duty and VAT paid
create function cst.fn_regime_move_ready(m cst.regime_move) returns text language plpgsql stable set search_path = '' as $$
declare d record; v_uom text; v_due numeric; v_paid numeric;
begin
  select dd.status, dd.declaration_no, l.item_code, l.quantity, l.uom, case when dd.currency = dd.tax_currency then 1 else dd.fx_rate end as fx into d
    from cst.declaration_line l join cst.declaration dd on dd.id = l.declaration_id where l.id = m.new_line_id;
  if d.declaration_no is null then raise exception 'Choose the new declaration for home use and give it its number'; end if;
  if d.status <> 'RELEASED' then raise exception 'Customs has not released declaration % yet', d.declaration_no; end if;
  if m.module <> 'TMP' then
    select g.base_uom into v_uom from goods_services.goods_services g where g.organization_uid = core.tenant_org(m.tenant_id) and g.item_code = m.item_code;
    if d.item_code is distinct from m.item_code then raise exception 'Declaration % is for other goods', d.declaration_no; end if;
    if coalesce(d.uom, v_uom) <> v_uom or round(d.quantity, 4) is distinct from round(m.qty, 4) then raise exception 'Declaration % has to be for % %', d.declaration_no, trim_scale(m.qty), v_uom; end if;
  end if;
  if (select count(*) filter (where t.tax_type in ('DUTY', 'VAT') and t.paid_amount is not null) from cst.declaration_tax t where t.line_id = m.new_line_id) < 2 then
    raise exception 'Enter the duty and the VAT paid on declaration %, 0 where nothing is due', d.declaration_no; end if;
  select round(t.amount * d.fx, 2), t.paid_amount into v_due, v_paid from cst.declaration_tax t where t.line_id = m.new_line_id and t.tax_type = 'DUTY' and not t.is_estimate;
  if v_paid + m.credit < v_due then raise exception 'The duty is %: % paid and % credit do not cover it', v_due, v_paid, m.credit; end if;
  return d.declaration_no;
end $$;

create function public.fn_rgm_step(p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v_t uuid; m cst.regime_move; act text := p ->> 'action'; v_note text := left(nullif(trim(p ->> 'note'), ''), 2000); v_no text; v_day date; v_free numeric; v_release bigint;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_manager_tenant();
  select * into m from cst.regime_move where id = nullif(p ->> 'id', '')::uuid and tenant_id = v_t for update;
  if m.id is null then raise exception 'Release not found'; end if;
  if not coalesce(case act when 'APPROVE' then m.status = 'DRAFT' when 'FINISH' then m.status = 'APPROVED' when 'WITHDRAW' then m.status in ('DRAFT', 'APPROVED') when 'REVERSE' then m.status = 'DONE' end, false) then
    raise exception 'This step is not possible now. Open the release again: it may have changed.'; end if;
  if act in ('WITHDRAW', 'REVERSE') and v_note is null then raise exception 'Enter the reason'; end if;
  if act = 'APPROVE' then
    if m.authority_no is null or m.authority_on is null then raise exception 'Enter the number and the day of the document of the authority'; end if;
    if not cst.fn_ida_has_paper(m.id) then raise exception 'Add the document of the authority first'; end if;
    perform cst.fn_two_people(v_t, m.prepared_by);
    update cst.regime_move set status = 'APPROVED', approved_by = auth.uid(), approved_at = now(), updated_at = now() where id = m.id;
  elsif act = 'FINISH' then
    v_no := cst.fn_regime_move_ready(m);
    v_day := cst.fn_day(p ->> 'day');
    if v_day < m.authority_on then raise exception 'The authority approved this on %', m.authority_on; end if;
    if m.module = 'TMP' then
      update cst.machine_stay set left_how = 'FINAL_RELEASE', left_on = v_day, left_ref = v_no, updated_at = now() where id = m.machine_id and left_on is null and removed_why is null
        and exists (select 1 from cst.declaration_line l join cst.declaration d on d.id = l.declaration_id where l.id = declaration_line_id and d.released_at::date <= v_day);
      if not found then raise exception 'Choose a machine that is still in the country'; end if;
    else
      select r.balance into v_free from cst.fn_releasable(v_t, m.id) r where r.item_code = m.item_code and r.lot_no = m.lot_no;
      if m.qty > coalesce(v_free, 0) then raise exception 'Only % of this lot can still be released', trim_scale(round(coalesce(v_free, 0), 3)); end if;
      insert into goods_services.custody_release (organization_uid, item_code, lot_no, reason, qty, released_on, declaration_ref, note)
        values (core.tenant_org(v_t), m.item_code, m.lot_no, 'LOCAL_USE_DUTY_PAID', m.qty, v_day, v_no, m.move_no) returning release_id into v_release;
    end if;
    update cst.regime_move set status = 'DONE', done_on = v_day, release_id = v_release, finished_by = auth.uid(), updated_at = now() where id = m.id;
  elsif act = 'REVERSE' then
    if m.module = 'TMP' then update cst.machine_stay set left_how = null, left_on = null, left_ref = null, updated_at = now() where id = m.machine_id;
    elsif not exists (select 1 from goods_services.custody_release r where r.organization_uid = core.tenant_org(v_t) and r.reverses_id = m.release_id) then
      insert into goods_services.custody_release (organization_uid, item_code, lot_no, kind, reverses_id, reason, qty, released_on, declaration_ref, note)
        select r.organization_uid, r.item_code, r.lot_no, 'REVERSAL', r.release_id, r.reason, r.qty, current_date, r.declaration_ref, v_note from goods_services.custody_release r where r.release_id = m.release_id;
    end if;
    update cst.regime_move set status = 'REVERSED', reason = v_note, updated_at = now() where id = m.id;
  else update cst.regime_move set status = 'WITHDRAWN', reason = v_note, updated_at = now() where id = m.id; end if;
end $$;

-- 7. Functions of before that learn about the new records ---------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_tad_payment_save(p jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := cst.fn_manager_tenant(); v_m uuid := nullif(p ->> 'machine_id', '')::uuid; v_day date := cst.fn_day(p ->> 'paid_on'); v_amount numeric := nullif(p ->> 'amount', '')::numeric; v_id bigint;
begin
  perform public.fn_need_module('TAD', 'TMP');
  perform 1 from cst.machine_stay where id = v_m and tenant_id = v_t and removed_why is null for update;
  if not found then raise exception 'Machine not found'; end if;
  if coalesce(v_amount, 0) <= 0 then raise exception 'Amount must be more than 0'; end if;
  if nullif(trim(p ->> 'receipt'), '') is null then raise exception 'Enter the number of the customs receipt'; end if;
  if v_day > current_date then raise exception 'The day cannot be in the future'; end if;
  insert into cst.machine_payment (machine_id, tenant_id, paid_on, amount, receipt) values (v_m, v_t, v_day, v_amount, left(trim(p ->> 'receipt'), 200)) returning id into v_id;
  return v_id;
exception when unique_violation then raise exception 'This receipt is already recorded for the machine';
end $function$;

CREATE OR REPLACE FUNCTION public.fn_rcv_guarantee_save(p jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := cst.fn_manager_tenant(); v_id uuid := nullif(p ->> 'id', '')::uuid; v_used numeric; v_was cst.guarantee; v_amount numeric := nullif(p ->> 'amount', '')::numeric;
begin
  perform public.fn_need_module('CST');
  if nullif(trim(p ->> 'guarantee_no'), '') is null then raise exception 'Enter the number of the guarantee'; end if;
  if coalesce(v_amount, 0) <= 0 then raise exception 'Enter the amount of the guarantee'; end if;
  if nullif(p ->> 'currency', '') is null then raise exception 'Choose the currency of the guarantee'; end if;
  if nullif(p ->> 'issued_on', '') is null then raise exception 'Enter the day the guarantee was issued'; end if;
  if nullif(p ->> 'expires_on', '')::date < (p ->> 'issued_on')::date then raise exception 'The guarantee cannot end before it is issued'; end if;
  if nullif(p ->> 'renew_on', '')::date < (p ->> 'issued_on')::date then raise exception 'The guarantee cannot be renewed before it is issued'; end if;
  if nullif(p ->> 'charges', '')::numeric < 0 then raise exception 'An amount cannot be below 0'; end if;
  if v_id is not null then
    select * into v_was from cst.guarantee where id = v_id and tenant_id = v_t for update;
    if v_was.id is null then raise exception 'Guarantee not found'; end if;
    if exists (select 1 from cst.guarantee_move m where m.guarantee_id = v_id) then
      select g.used into v_used from cst.fn_guarantees(v_t) g where g.id = v_id;
      if v_amount < v_used then raise exception 'The amount cannot be below the % that is in use', v_used; end if;
      if p ->> 'currency' <> v_was.currency then raise exception 'The currency of a guarantee that was used cannot be changed'; end if;
      if nullif(p ->> 'expires_on', '')::date is distinct from v_was.expires_on then raise exception 'Record an extension to change the last day of a guarantee that was used'; end if;
    end if;
    update cst.guarantee set guarantee_no = trim(p ->> 'guarantee_no'), kind = p ->> 'kind', issuer = nullif(trim(p ->> 'issuer'), ''), scheme = coalesce(nullif(p ->> 'scheme', ''), 'ANY'),
      currency = p ->> 'currency', amount = v_amount, issued_on = (p ->> 'issued_on')::date, expires_on = nullif(p ->> 'expires_on', '')::date, note = nullif(trim(p ->> 'note'), ''),
      beneficiary = left(nullif(trim(p ->> 'beneficiary'), ''), 200), renew_on = nullif(p ->> 'renew_on', '')::date, charges = nullif(p ->> 'charges', '')::numeric, updated_at = now()
    where id = v_id;
  else
    insert into cst.guarantee (tenant_id, guarantee_no, kind, issuer, scheme, currency, amount, issued_on, expires_on, note, beneficiary, renew_on, charges)
    values (v_t, trim(p ->> 'guarantee_no'), p ->> 'kind', nullif(trim(p ->> 'issuer'), ''), coalesce(nullif(p ->> 'scheme', ''), 'ANY'), p ->> 'currency', v_amount,
      (p ->> 'issued_on')::date, nullif(p ->> 'expires_on', '')::date, nullif(trim(p ->> 'note'), ''),
      left(nullif(trim(p ->> 'beneficiary'), ''), 200), nullif(p ->> 'renew_on', '')::date, nullif(p ->> 'charges', '')::numeric) returning id into v_id;
  end if;
  return v_id;
exception when unique_violation then raise exception 'You already have a guarantee with this number';
end $function$;

CREATE OR REPLACE FUNCTION public.fn_rcv_payment_save(p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := cst.fn_manager_tenant(); d cst.declaration; x jsonb; v_on date := cst.fn_day(p ->> 'paid_on'); v_amount numeric;
begin
  perform public.fn_need_module('CST');
  select * into d from cst.declaration where id = nullif(p ->> 'declaration_id', '')::uuid and tenant_id = v_t for update;
  if d.id is null then raise exception 'Declaration not found'; end if;
  if d.direction <> 'IMPORT' then raise exception 'Duty is paid on an import declaration'; end if;
  if d.regime in ('TEMP_ADMISSION', 'TEMP_IMPORT', 'FREE_ZONE', 'ECONOMIC_ZONE', 'TRANSIT') then raise exception 'Duty is suspended under this regime, not paid'; end if;
  if d.status in ('DRAFT', 'CANCELLED') then raise exception 'Enter the payment after the declaration is lodged'; end if;
  if nullif(trim(p ->> 'payment_ref'), '') is null then raise exception 'Enter the number of the customs receipt'; end if;
  update cst.declaration set paid_at = v_on, payment_ref = trim(p ->> 'payment_ref'), tax_currency = coalesce(nullif(upper(p ->> 'currency'), ''), tax_currency),
    status = case when status in ('LODGED', 'INSPECTION', 'ASSESSED') then 'PAID' else status end where id = d.id;
  for x in select * from jsonb_array_elements(coalesce(p -> 'lines', '[]')) loop
    v_amount := nullif(x ->> 'amount', '')::numeric;
    if v_amount < 0 then raise exception 'An amount cannot be below 0'; end if;
    if not exists (select 1 from cst.declaration_line l where l.id = (x ->> 'line_id')::uuid and l.declaration_id = d.id) then raise exception 'Declaration not found'; end if;
    insert into cst.declaration_tax (line_id, tenant_id, tax_type, paid_amount) values ((x ->> 'line_id')::uuid, v_t, coalesce(nullif(x ->> 'tax_type', ''), 'DUTY'), v_amount)
    on conflict (line_id, tax_type) do update set paid_amount = excluded.paid_amount;
  end loop;
end $function$;

CREATE OR REPLACE FUNCTION public.fn_rcv_lines(p_kind text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := public.current_tenant_id();
begin
  perform public.fn_need_module('CST');
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not public.fn_is_manager() then raise exception 'This page is for the Logistics Manager and admins.' using errcode = '42501'; end if;
  if p_kind in ('DRW', 'FNL') then
    return coalesce((select jsonb_agg(jsonb_build_object('line_id', l.id, 'declaration_no', d.declaration_no, 'line_no', l.line_no, 'item_code', l.item_code, 'description', l.description, 'currency', d.tax_currency,
        'paid', b.paid, 'refund_pct', b.refund_pct, 'last_day', b.last_day, 'share_used', round(b.share_used, 6), 'share_proven', round(b.share_proven, 6), 'entitled', b.entitled,
        'claimed', (select coalesce(sum(x.amount), 0) from cst.claim_line x join cst.claim c on c.id = x.claim_id where x.declaration_line_id = l.id and c.module = p_kind and c.status not in ('CANCELLED', 'REJECTED')))
      order by b.last_day nulls last, d.declaration_no, l.line_no)
      from (select w.* from cst.fn_drawback(v_t) w where p_kind = 'DRW' union all select h.* from cst.fn_home_refund(v_t) h where p_kind = 'FNL') b join cst.declaration_line l on l.id = b.line_id join cst.declaration d on d.id = l.declaration_id), '[]');
  elsif p_kind = 'EDF' then
    return coalesce((select jsonb_agg(jsonb_build_object('line_id', l.id, 'declaration_no', d.declaration_no, 'line_no', l.line_no, 'item_code', l.item_code, 'description', l.description, 'quantity', l.quantity, 'uom', l.uom,
        'status', d.status, 'released_at', d.released_at, 'hs_code', l.hs_code, 'currency', d.tax_currency, 'value', cst.fn_line_value(l.id),
        'claimed', coalesce((select jsonb_object_agg(q.programme, q.basis) from (select upper(trim(c.programme)) as programme, sum(x.basis) as basis from cst.claim_line x join cst.claim c on c.id = x.claim_id
          where x.declaration_line_id = l.id and c.module = 'EDF' and c.status not in ('CANCELLED', 'REJECTED') group by 1) q), '{}'))
      order by d.released_at desc nulls first, d.declaration_no, l.line_no)
      from cst.declaration d join cst.declaration_line l on l.declaration_id = d.id where d.tenant_id = v_t and d.direction = 'EXPORT' and d.status <> 'CANCELLED'), '[]');
  elsif p_kind = 'PAY' then
    return coalesce((select jsonb_agg(jsonb_build_object('declaration_id', d.id, 'declaration_no', d.declaration_no, 'regime', d.regime, 'status', d.status, 'paid_on', d.paid_at::date, 'payment_ref', d.payment_ref, 'currency', d.tax_currency,
        'suspended', d.regime in ('TEMP_ADMISSION', 'TEMP_IMPORT', 'FREE_ZONE', 'ECONOMIC_ZONE', 'TRANSIT'),
        'lines', (select coalesce(jsonb_agg(jsonb_build_object('line_id', l.id, 'line_no', l.line_no, 'item_code', l.item_code, 'description', l.description,
            'duty_estimate', round(t.amount * case when d.currency = d.tax_currency then 1 else d.fx_rate end, 2), 'duty_paid', t.paid_amount) order by l.line_no), '[]')
          from cst.declaration_line l left join cst.declaration_tax t on t.line_id = l.id and t.tax_type = 'DUTY' where l.declaration_id = d.id))
      order by d.lodged_at desc nulls last, d.declaration_no) from cst.declaration d where d.tenant_id = v_t and d.direction = 'IMPORT' and d.status not in ('DRAFT', 'CANCELLED')), '[]');
  end if;
  raise exception 'Unknown list';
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
$function$;

CREATE OR REPLACE FUNCTION cst.fn_last_days_tell(p_tenant uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_days integer[] := coalesce((select s.notice_days from cst.compliance_setting s where s.tenant_id = p_tenant), '{30,7,1}'); v_users uuid[]; v_lines text[];
begin
  if cardinality(v_days) = 0 or not public.fn_module_on(p_tenant, 'CST') then return 0; end if;
  select array_agg(u.id) into v_users from public.users u where u.is_active and u.removed_at is null
    and (u.tenant_id = p_tenant and u.portal_role in ('logistics_manager', 'stakeholder_admin')
      or u.portal_role = 'logistics_director' and exists (select 1 from public.director_organizations d where d.user_id = u.id and d.tenant_id = p_tenant and d.ended_at is null));
  -- an organization without a manager is looked after by the portal admins
  if v_users is null then select array_agg(u.id) into v_users from public.users u where u.is_active and u.removed_at is null and u.portal_role in ('super_admin', 'portal_admin'); end if;
  -- a message to nobody would be read by everyone
  if v_users is null then return 0; end if;
  with told as (
    insert into cst.last_day_notice as n (tenant_id, kind, what, due, step)
      select distinct p_tenant, l.kind, l.what, l.due, case when l.due < current_date then -1 else (select min(d) from unnest(v_days) d where d >= l.due - current_date) end
      from cst.fn_last_days(p_tenant) l where l.due < current_date or l.due - current_date <= (select max(d) from unnest(v_days) d)
    on conflict do nothing returning n.kind, n.what, n.due)
  select array_agg(concat_ws(' · ', t.due, t.what, case t.kind when 'CUSTODY' then 'Goods in customs custody' when 'GUARANTEE' then 'Guarantee ends' when 'ACID' then 'ACID number ends' when 'CLAIM' then 'Claim' when 'RETURN' then 'Goods exported again: release by'
      when 'PROGRAMME' then 'Support programme: apply by' when 'LICENCE' then 'Licence of a zone ends' when 'ORIGIN' then 'Proof of origin ends' when 'QIZ' then 'Qualified zone period ends' when 'IDA_LICENCE' then 'Industrial licence or register ends'
      when 'IDA_FOLLOW_UP' then 'Industrial licence: look again' when 'IDA_ANSWER' then 'Answer to the industrial authority is due' when 'IDA_APPROVAL' then 'Import approval ends' when 'MACHINE' then 'Machine has to leave' when 'DEFERRAL' then 'Deferred charge is due' when 'RENEWAL' then 'Renew the guarantee' end) order by t.due, t.kind, t.what)
    into v_lines from told t;
  if v_lines is null then return 0; end if;
  insert into public.workflow_notifications (tenant_id, title, message, user_ids, link_page)
    values (p_tenant, 'Last days at customs', array_to_string(v_lines[1:15], chr(10)) || case when cardinality(v_lines) > 15 then chr(10) || '+' || cardinality(v_lines) - 15 else '' end, v_users, '/customs/claims');
  return cardinality(v_lines);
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
      when 'REGIME_MOVE' then exists (select 1 from cst.regime_move n where n.id = v_of and n.tenant_id = v_t) end, false) then raise exception 'The record of this paper was not found'; end if;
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
      or exists (select 1 from cst.regime_move n where n.id = f.about_id and n.status in ('APPROVED', 'DONE')))
    and not exists (select 1 from cst.paper x where x.about_id = f.about_id and x.kind in ('DECISION', 'LICENCE', 'CERTIFICATE') and x.removed_at is null and x.id <> f.id) then
    raise exception 'This record stands on this document. Add the right one first.'; end if;
  update cst.paper set removed_at = now(), removed_by = auth.uid(), removed_why = left(trim(p_note), 2000) where id = f.id;
end $function$;

alter table cst.paper drop constraint paper_about_check;
alter table cst.paper add constraint paper_about_check check (about in ('NORM', 'IDA_LICENCE', 'IDA_NEED', 'IDA_CONTENT', 'REGIME_MOVE'));

do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proname like 'fn\_obl\_%' or p.proname like 'fn\_rgm\_%' or p.proname like 'fn\_tad\_extension\_%') loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

select public.fn_app_change_note('Customs', 'New page CUSTOMS OBLIGATIONS for Logistics Managers and admins: what is owed to customs per import line and kind of charge, with assessed, paid, suspended, deferred, disputed, discharged and refunded apart; a ledger of every change that a second person approves; how far guarantees cover it; how each charge is treated in the accounts; and the release for the local market out of temporary admission, a free or economic zone or a temporary import, with the approval of the authority, a new declaration and credits. Temporary imports (TMP) have a serial number, a permit and extensions.');
