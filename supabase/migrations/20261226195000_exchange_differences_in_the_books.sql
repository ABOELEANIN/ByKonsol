-- Release 42 (programme V7.2, V72-06). An exchange difference goes into the books only under an approved rule of Finance: the accounts, the day and what is too small to book. Without such a rule
-- it stays shown as pending. Each difference has one entry at most; the amount, the rates and the rule are kept in it, and it counts as booked when a file of the accounting program shows it.
-- What Finance confirmed is compared with the books amount by amount, for each line of an import declaration.

create function pg_temp.splice(f regprocedure, was text, becomes text) returns void language plpgsql as $$
declare d text := replace(pg_get_functiondef(f), chr(13), '');
begin
  if (length(d) - length(replace(d, was, ''))) <> length(was) then raise exception '% is not as expected: %', f, was; end if;
  execute replace(d, was, becomes);
end $$;

-- 1. The rule of Finance --------------------------------------------------------------------------------------------------------------------------------------
create table cst.fx_rule (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  valid_from date not null,
  loss_account text not null check (length(trim(loss_account)) between 1 and 100),
  gain_account text not null check (length(trim(gain_account)) between 1 and 100),
  other_account text not null check (length(trim(other_account)) between 1 and 100),
  booked_when text not null check (booked_when in ('SAME_DAY', 'MONTH_END')),
  smallest numeric(18, 2) not null default 0.01 check (smallest >= 0.01),
  basis text not null check (length(trim(basis)) between 1 and 1000),
  status text not null default 'PROPOSED' check (status in ('PROPOSED', 'APPROVED', 'REFUSED', 'TAKEN_BACK')),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  decided_by uuid,
  decided_at timestamptz,
  decided_why text check (length(decided_why) <= 1000),
  check ((status = 'PROPOSED') = (decided_at is null))
);
comment on table cst.fx_rule is '[Rules for exchange differences|Customs|valid_from|valid_from,loss_account,gain_account,other_account,booked_when,smallest,basis,status] How Finance books an exchange difference: the accounts of loss and gain, the account on the other side, the day in the books and the smallest amount that is booked. Another person approves it.';
create unique index ux_fx_rule_day on cst.fx_rule (tenant_id, valid_from) where status in ('PROPOSED', 'APPROVED');

-- 2. One entry for each difference ----------------------------------------------------------------------------------------------------------------------------
create table cst.fx_entry (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  settlement_id uuid not null references cst.settlement (id),
  source text not null check (length(source) between 1 and 60),
  kind text not null check (kind in ('PAYMENT', 'CORRECTION')),
  happened_on date not null,
  reference text not null,
  source_currency text not null check (source_currency ~ '^[A-Z]{3}$'),
  source_amount numeric(18, 2) not null,
  rate_books numeric(20, 10) not null,
  rate_then numeric(20, 10) not null,
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  amount numeric(18, 2) not null check (amount <> 0),
  rule_id uuid not null references cst.fx_rule (id),
  debit_account text not null,
  credit_account text not null,
  booked_on date not null,
  status text not null default 'PREPARED' check (status in ('PREPARED', 'APPROVED', 'POSTED', 'RECONCILED', 'WITHDRAWN')),
  entry_no text check (length(trim(entry_no)) between 1 and 200),
  reverses_id uuid references cst.fx_entry (id),
  taken_back boolean not null default false,
  prepared_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  decided_by uuid,
  decided_at timestamptz,
  note text check (length(note) <= 2000),
  updated_at timestamptz not null default now(),
  check (status not in ('POSTED', 'RECONCILED') or entry_no is not null)
);
comment on table cst.fx_entry is '[Exchange differences in the books|Customs|reference|kind,happened_on,reference,source_amount,source_currency,rate_books,rate_then,amount,currency,debit_account,credit_account,booked_on,status,entry_no] The entry for one exchange difference of a settlement, with the amount and the rates as they were when it was prepared. Above 0 it is a loss, below 0 a gain.';
comment on column cst.fx_entry.source is 'What made the difference: payment and its number, or correction and the number of the adjustment.';
comment on column cst.fx_entry.taken_back is 'An approved entry of the other sign took it back. Then the difference may be booked anew.';
-- a difference is never booked twice, and an entry is taken back once
create unique index ux_fx_entry_once on cst.fx_entry (settlement_id, source) where reverses_id is null and status <> 'WITHDRAWN' and not taken_back;
create unique index ux_fx_entry_reverses on cst.fx_entry (reverses_id) where status <> 'WITHDRAWN';
create unique index ux_fx_entry_no on cst.fx_entry (tenant_id, upper(entry_no)) where status <> 'WITHDRAWN';
create index ix_fx_entry_rule on cst.fx_entry (rule_id);
do $$ declare x text; begin
  foreach x in array array['cst.fx_rule', 'cst.fx_entry'] loop
    execute format('alter table %s enable row level security', x);
    execute format('revoke all on %s from public, anon, authenticated', x);
    execute format('grant select on %s to authenticated', x);
    execute format($p$create policy tenant_read on %s for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), '{}'::uuid[])))$p$, x);
    execute format('create policy "managers: read" on %s as restrictive for select to authenticated using ((select public.fn_is_manager()))', x);
    execute format('create policy "modules of the person" on %s as restrictive for select to authenticated using (not (select public.fn_my_module_off(''LCM'')))', x);
    perform audit.fn_attach(x::regclass, '{}');
  end loop;
end $$;

/* The number of an entry in the books counts for one thing: an adjustment of the landed cost or an exchange difference. */
create function cst.fn_entry_taken(p_tenant uuid, p_ref text) returns text language sql stable set search_path = '' as $$
  select 'ADJUSTMENT' from cst.cost_adjustment_event e where e.tenant_id = p_tenant and e.action = 'POSTED' and upper(e.reference) = upper(p_ref)
  union all select 'DIFFERENCE' from cst.fx_entry x where x.tenant_id = p_tenant and x.status <> 'WITHDRAWN' and upper(x.entry_no) = upper(p_ref) limit 1
$$;
do $$ declare d text := pg_get_functiondef('public.fn_lca_step(jsonb)'::regprocedure); was text := 'exists (select 1 from cst.cost_adjustment_event e where e.tenant_id = v_t and e.action = ''POSTED'' and upper(e.reference) = upper(v_ref))'; begin
  if length(d) - length(replace(d, was, '')) <> 2 * length(was) then raise exception 'fn_lca_step is not as expected'; end if;
  execute replace(replace(d, was, 'cst.fn_entry_taken(v_t, v_ref) is not null'), 'This entry in the books belongs to another adjustment', 'This entry in the books belongs to another adjustment or exchange difference');
end $$;

-- the differences now name what made each of them
drop function cst.fn_fx_differences(uuid);
create function cst.fn_fx_differences(p_settlement uuid) returns table (kind text, happened_on date, reference text, source_amount numeric, rate_books numeric, rate_then numeric, amount numeric, source text) language sql stable set search_path = '' as $$
  with a as (select x.*, (select sum(p.source_amount) from cst.cost_adjustment_part p where p.adjustment_id = x.id) as src, (select sum(p.amount) from cst.cost_adjustment_part p where p.adjustment_id = x.id) as base from cst.cost_adjustment x
      where x.settlement_id = p_settlement and x.status not in ('DRAFT', 'REVIEWED', 'WITHDRAWN') and x.source_currency <> x.currency),
    live as (select min(a.tenant_id::text)::uuid as tenant, min(a.source_currency) as cur, min(a.currency) as books, sum(a.base) / nullif(sum(a.src), 0) as rate from a)
  select 'PAYMENT', p.paid_on, p.receipt, v.paid, round(l.rate, 10), round(cst.fn_in_books(1000000, r.rate, r.how) / 1000000, 10), cst.fn_in_books(v.paid, r.rate, r.how) - round(v.paid * l.rate, 2), 'PAYMENT ' || p.id
    from live l join cst.settlement_payment p on p.settlement_id = p_settlement and p.undone_why is null cross join lateral (select p.duty + p.charge + p.vat + p.other_duty + p.other_vat as paid) v left join lateral cst.fn_rate_on(l.tenant, l.cur, l.books, p.paid_on) r on true where l.rate is not null
  union all select 'CORRECTION', n.booked_on, n.adjustment_no, o.src, round(o.base / o.src, 10), round(n.base / n.src, 10), round(o.src * n.base / n.src, 2) - o.base, 'CORRECTION ' || n.id
    from a r join a o on o.id = r.reverses_id cross join lateral (select * from a w where w.reverses_id is null and w.approved_at > r.approved_at and w.src <> 0 order by w.approved_at limit 1) n where o.src <> 0
  order by 2, 3
$$;
create function cst.fn_fx_rule_on(p_tenant uuid, p_day date) returns cst.fx_rule language sql stable set search_path = '' as $$
  select r from cst.fx_rule r where r.tenant_id = p_tenant and r.status = 'APPROVED' and r.valid_from <= p_day order by r.valid_from desc limit 1
$$;
/* The entry in the books beside the entry that was approved: currency, month, and both accounts with their side. Empty: it fits. */
create function cst.fn_fx_misfit(p_id uuid) returns text language sql stable set search_path = '' as $$
  with x as (select * from cst.fx_entry where id = p_id), b as (select k.* from cst.books_entry k join x on k.tenant_id = x.tenant_id where upper(k.entry_no) = upper(x.entry_no)),
    l as (select cst.fn_account(y ->> 'account') as acc, sum((y ->> 'debit')::numeric - (y ->> 'credit')::numeric) as net from b cross join jsonb_array_elements(b.lines) y group by 1)
  select case when b.id is null then 'NO_ENTRY' when b.currency <> x.currency then 'CURRENCY' when date_trunc('month', b.booked_on) <> date_trunc('month', x.booked_on) then 'PERIOD'
    when b.total <> abs(x.amount) or coalesce((select l.net from l where l.acc = cst.fn_account(x.debit_account)), 0) <> abs(x.amount) or coalesce((select l.net from l where l.acc = cst.fn_account(x.credit_account)), 0) <> -abs(x.amount) then 'ACCOUNT' end
  from x left join b on true
$$;
revoke all on function cst.fn_entry_taken(uuid, text), cst.fn_fx_differences(uuid), cst.fn_fx_rule_on(uuid, date), cst.fn_fx_misfit(uuid) from public, anon, authenticated;

-- 3. The steps ------------------------------------------------------------------------------------------------------------------------------------------------
create function public.fn_fx_rule_save(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_t uuid; v_id uuid; v_small numeric := coalesce(nullif(p ->> 'smallest', '')::numeric, 0.01);
begin
  perform public.fn_need_module('LCM');
  v_t := cst.fn_work_tenant('COST', 'PREPARE', 'LCM');
  if nullif(p ->> 'valid_from', '') is null then raise exception 'Enter the first day of the rule'; end if;
  if cst.fn_account(p ->> 'loss_account') is null or cst.fn_account(p ->> 'gain_account') is null or cst.fn_account(p ->> 'other_account') is null then raise exception 'Enter the accounts of loss and gain, and the account on the other side'; end if;
  if cst.fn_account(p ->> 'other_account') in (cst.fn_account(p ->> 'loss_account'), cst.fn_account(p ->> 'gain_account')) then raise exception 'The account on the other side has to be another one'; end if;
  if coalesce(p ->> 'booked_when', '') not in ('SAME_DAY', 'MONTH_END') then raise exception 'Choose the day in the books'; end if;
  if nullif(trim(p ->> 'basis'), '') is null then raise exception 'Enter the policy or the letter of the accountant that says so'; end if;
  if v_small < 0.01 then raise exception 'The smallest amount is 0.01 or more'; end if;
  insert into cst.fx_rule (tenant_id, valid_from, loss_account, gain_account, other_account, booked_when, smallest, basis)
    values (v_t, (p ->> 'valid_from')::date, left(trim(p ->> 'loss_account'), 100), left(trim(p ->> 'gain_account'), 100), left(trim(p ->> 'other_account'), 100), p ->> 'booked_when', v_small, left(trim(p ->> 'basis'), 1000)) returning id into v_id;
  return v_id;
exception when unique_violation then raise exception 'There is a rule from this day already. Refuse it or take it back first.';
end $$;

create function public.fn_fx_rule_step(p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v_t uuid; r cst.fx_rule; act text := p ->> 'action'; v_note text := left(nullif(trim(p ->> 'note'), ''), 1000);
begin
  perform public.fn_need_module('LCM');
  v_t := cst.fn_work_tenant('COST', ops.fn_step_level(act), 'LCM');
  select * into r from cst.fx_rule where id = nullif(p ->> 'id', '')::uuid and tenant_id = v_t for update;
  if r.id is null then raise exception 'Rule not found'; end if;
  if act = 'APPROVE' and r.status = 'PROPOSED' then perform cst.fn_two_people(v_t, r.created_by);
  elsif act = 'REFUSE' and r.status = 'PROPOSED' or act = 'TAKE_BACK' and r.status = 'APPROVED' then
    if v_note is null then raise exception 'Enter the reason'; end if;
  else raise exception 'This step does not fit the rule as it is now'; end if;
  update cst.fx_rule set status = case act when 'APPROVE' then 'APPROVED' when 'REFUSE' then 'REFUSED' else 'TAKEN_BACK' end, decided_by = auth.uid(), decided_at = now(), decided_why = v_note where id = r.id;
end $$;

/* Prepares the entry for one difference with the rule of that day. */
create function public.fn_fx_book(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_t uuid; s cst.settlement; d record; r cst.fx_rule; a record; v_day date; v_id uuid;
begin
  perform public.fn_need_module('LCM');
  v_t := cst.fn_work_tenant('COST', 'PREPARE', 'LCM');
  select * into s from cst.settlement where id = nullif(p ->> 'settlement_id', '')::uuid and tenant_id = v_t;
  if s.id is null then raise exception 'Settlement not found'; end if;
  select * into d from cst.fn_fx_differences(s.id) x where x.source = p ->> 'source';
  if d.source is null then raise exception 'This exchange difference is not there any more'; end if;
  if d.amount is null then raise exception 'There is no approved exchange rate for %', d.happened_on; end if;
  if exists (select 1 from cst.fx_entry e where e.settlement_id = s.id and e.source = d.source and e.reverses_id is null and e.status <> 'WITHDRAWN' and not e.taken_back) then raise exception 'This exchange difference has an entry already'; end if;
  r := cst.fn_fx_rule_on(v_t, d.happened_on);
  if r.id is null then raise exception 'No approved rule of Finance says how to book an exchange difference of %. Until then it stays pending.', d.happened_on; end if;
  if abs(d.amount) < r.smallest then raise exception 'The rule of Finance books nothing below %', r.smallest; end if;
  select x.source_currency as cur, x.currency as books into a from cst.cost_adjustment x where x.settlement_id = s.id and x.source_currency <> x.currency limit 1;
  v_day := case r.booked_when when 'SAME_DAY' then d.happened_on else (date_trunc('month', d.happened_on) + interval '1 month - 1 day')::date end;
  insert into cst.fx_entry (tenant_id, settlement_id, source, kind, happened_on, reference, source_currency, source_amount, rate_books, rate_then, currency, amount, rule_id, debit_account, credit_account, booked_on)
    values (v_t, s.id, d.source, d.kind, d.happened_on, d.reference, a.cur, d.source_amount, d.rate_books, d.rate_then, a.books, d.amount, r.id,
      case when d.amount > 0 then r.loss_account else r.other_account end, case when d.amount > 0 then r.other_account else r.gain_account end, v_day) returning id into v_id;
  return v_id;
end $$;

create function public.fn_fx_entry_step(p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v_t uuid; e cst.fx_entry; act text := p ->> 'action'; v_note text := left(nullif(trim(p ->> 'note'), ''), 2000); v_ref text := left(nullif(trim(p ->> 'reference'), ''), 200); v_bad text; v_day date;
begin
  perform public.fn_need_module('LCM');
  v_t := cst.fn_work_tenant('COST', ops.fn_step_level(act), 'LCM');
  select * into e from cst.fx_entry where id = nullif(p ->> 'id', '')::uuid and tenant_id = v_t for update;
  if e.id is null then raise exception 'Entry not found'; end if;
  if act = 'APPROVE' and e.status = 'PREPARED' then
    perform cst.fn_two_people(v_t, e.prepared_by);
    if cst.fn_day_closed(v_t, e.booked_on) then raise exception 'The period of % is closed. Choose a day in an open period.', e.booked_on; end if;
    if e.reverses_id is null then
      if not exists (select 1 from cst.fn_fx_differences(e.settlement_id) d where d.source = e.source and d.amount = e.amount) then raise exception 'The exchange difference has changed since this was prepared. Withdraw it and prepare it again.'; end if;
      if (cst.fn_fx_rule_on(v_t, e.happened_on)).id is distinct from e.rule_id then raise exception 'The rule of Finance has changed since this was prepared. Withdraw it and prepare it again.'; end if;
    else update cst.fx_entry set taken_back = true, updated_at = now() where id = e.reverses_id;
    end if;
    update cst.fx_entry set status = 'APPROVED', decided_by = auth.uid(), decided_at = now(), updated_at = now() where id = e.id;
  elsif act in ('REFUSE', 'WITHDRAW') and e.status = 'PREPARED' then
    if v_note is null then raise exception 'Enter the reason'; end if;
    update cst.fx_entry set status = 'WITHDRAWN', decided_by = auth.uid(), decided_at = now(), note = v_note, updated_at = now() where id = e.id;
  elsif act = 'POSTED' and e.status in ('APPROVED', 'POSTED') then
    if v_ref is null then raise exception 'Enter the number of the entry in the books'; end if;
    if e.status = 'POSTED' and v_note is null then raise exception 'Enter the reason'; end if;
    if cst.fn_entry_taken(v_t, v_ref) is not null then raise exception 'This entry in the books belongs to another adjustment or exchange difference'; end if;
    update cst.fx_entry set status = 'POSTED', entry_no = v_ref, note = coalesce(v_note, note), updated_at = now() where id = e.id;
  elsif act = 'RECONCILED' and e.status = 'POSTED' then
    v_bad := cst.fn_fx_misfit(e.id);
    case v_bad when 'NO_ENTRY' then raise exception 'Entry % is not in a file of the accounting program yet. Read the file in first.', e.entry_no;
      when 'CURRENCY' then raise exception 'Entry % is in another currency than %', e.entry_no, e.currency;
      when 'PERIOD' then raise exception 'Entry % is booked in another month than %', e.entry_no, to_char(e.booked_on, 'YYYY-MM');
      when 'ACCOUNT' then raise exception 'Entry % has to show % on account % and on the other side of account %', e.entry_no, abs(e.amount), e.debit_account, e.credit_account;
      else null; end case;
    update cst.fx_entry set status = 'RECONCILED', updated_at = now() where id = e.id;
  elsif act = 'REVERSE' and e.status in ('APPROVED', 'POSTED', 'RECONCILED') and e.reverses_id is null and not e.taken_back then
    if v_note is null then raise exception 'Enter the reason'; end if;
    if exists (select 1 from cst.fx_entry x where x.reverses_id = e.id and x.status <> 'WITHDRAWN') then raise exception 'This entry is being taken back already'; end if;
    -- the end of this month can be the day of the entry, so it can be the day it is taken back too
    v_day := coalesce(nullif(p ->> 'day', '')::date, greatest(current_date, e.booked_on));
    if v_day > greatest(current_date, e.booked_on) then raise exception 'The day cannot be in the future'; end if;
    if v_day < e.booked_on then raise exception 'It cannot be taken back before the day it was booked'; end if;
    insert into cst.fx_entry (tenant_id, settlement_id, source, kind, happened_on, reference, source_currency, source_amount, rate_books, rate_then, currency, amount, rule_id, debit_account, credit_account, booked_on, reverses_id, note)
      values (v_t, e.settlement_id, e.source, e.kind, e.happened_on, e.reference, e.source_currency, -e.source_amount, e.rate_books, e.rate_then, e.currency, -e.amount, e.rule_id, e.credit_account, e.debit_account, v_day, e.id, v_note);
  else raise exception 'This step does not fit the entry as it is now'; end if;
end $$;

-- 4. What the page shows ----------------------------------------------------------------------------------------------------------------------------------------
/* Each amount of each adjustment, for its line of the import declaration, beside what the books show on its account. An amount that shares its account with another one is compared together with it. */
create function cst.fn_books_parts(p_tenant uuid) returns table (adjustment_id uuid, adjustment_no text, declaration_no text, line_no integer, code text, source_amount numeric, source_currency text, amount numeric, currency text, accounting text, account text, status text, answered_on date, entry_no text, in_books numeric, needed numeric, state text) language sql stable set search_path = '' as $$
  with p as (select a.id, a.adjustment_no, d.declaration_no, l.line_no, x.code, x.source_amount, a.source_currency, x.amount, a.currency, x.accounting, coalesce(x.account, t.account) as account, a.status,
        (select max(e.happened_on) from cst.cost_adjustment_event e where e.adjustment_id = a.id and e.action = 'ACKNOWLEDGED') as answered, (select e.reference from cst.cost_adjustment_event e where e.adjustment_id = a.id and e.action = 'POSTED' order by e.id desc limit 1) as entry
      from cst.cost_adjustment a join cst.cost_adjustment_part x on x.adjustment_id = a.id join cst.declaration_line l on l.id = a.line_id join cst.declaration d on d.id = l.declaration_id left join lateral cst.fn_treated(a.tenant_id, x.code, d.regime, a.booked_on) t on true
      where a.tenant_id = p_tenant and a.status not in ('DRAFT', 'REVIEWED', 'WITHDRAWN')),
    q as (select p.*, k.id as book, case when p.accounting = 'MEMO' then p.amount else sum(p.amount) filter (where p.accounting <> 'MEMO') over (partition by p.id, cst.fn_account(p.account)) end as need,
        case when k.id is not null then coalesce((select sum((y ->> 'debit')::numeric - (y ->> 'credit')::numeric) from jsonb_array_elements(k.lines) y where cst.fn_account(y ->> 'account') = cst.fn_account(p.account)), 0) end as shown
      from p left join cst.books_entry k on k.tenant_id = p_tenant and upper(k.entry_no) = upper(p.entry))
  select q.id, q.adjustment_no, q.declaration_no, q.line_no, q.code, q.source_amount, q.source_currency, q.amount, q.currency, q.accounting, q.account, q.status, q.answered, q.entry, q.shown, q.need,
    case when q.accounting = 'MEMO' then 'NOT_BOOKED' when q.entry is null then case when q.answered is null then 'NOT_ANSWERED' else 'NOT_POSTED' end when q.book is null then 'NO_ENTRY' when q.account is null then 'NO_ACCOUNT' when q.shown = q.need then 'FITS' else 'DIFFERENT' end
  from q order by q.declaration_no, q.line_no, q.adjustment_no, q.code
$$;
revoke all on function cst.fn_books_parts(uuid) from public, anon, authenticated;

create function public.fn_books_home() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_t uuid;
begin
  perform public.fn_need_module('LCM');
  v_t := cst.fn_work_tenant('COST', 'SEE', 'LCM');
  return jsonb_build_object(
    'rules', coalesce((select jsonb_agg(to_jsonb(r) - 'tenant_id' - 'created_by' - 'created_at' - 'decided_by' - 'decided_at' || jsonb_build_object('mine', r.created_by = auth.uid(), 'by', (select u.full_name from public.users u where u.id = r.created_by), 'decider', (select u.full_name from public.users u where u.id = r.decided_by)) order by r.valid_from desc, r.created_at desc) from cst.fx_rule r where r.tenant_id = v_t), '[]'),
    -- a difference without a rule or an entry is pending; an entry whose difference has changed since has to be taken back
    'differences', coalesce((select jsonb_agg(to_jsonb(d) || jsonb_build_object('settlement_id', s.id, 'settlement_no', s.settlement_no, 'source_currency', s.currency, 'currency', cst.fn_base_currency(core.tenant_org(v_t)), 'rule', g.id is not null, 'small', coalesce(abs(d.amount) < g.smallest, d.amount = 0),
          'booked', (select e.amount from cst.fx_entry e where e.settlement_id = s.id and e.source = d.source and e.reverses_id is null and e.status <> 'WITHDRAWN' and not e.taken_back)) order by d.happened_on desc, d.reference)
      from cst.settlement s cross join lateral cst.fn_fx_differences(s.id) d left join lateral cst.fn_fx_rule_on(v_t, d.happened_on) g on true where s.tenant_id = v_t and exists (select 1 from cst.cost_adjustment a where a.settlement_id = s.id and a.source_currency <> a.currency)), '[]'),
    'entries', coalesce((select jsonb_agg(to_jsonb(e) - 'tenant_id' - 'prepared_by' - 'decided_by' - 'created_at' - 'updated_at' - 'decided_at' || jsonb_build_object('settlement_no', s.settlement_no, 'mine', e.prepared_by = auth.uid(), 'by', (select u.full_name from public.users u where u.id = e.prepared_by), 'decider', (select u.full_name from public.users u where u.id = e.decided_by),
          'misfit', case when e.status in ('POSTED', 'RECONCILED') then cst.fn_fx_misfit(e.id) end, 'changed', e.reverses_id is null and e.status <> 'WITHDRAWN' and not e.taken_back and not exists (select 1 from cst.fn_fx_differences(e.settlement_id) d where d.source = e.source and d.amount = e.amount)) order by e.created_at desc, e.id)
      from cst.fx_entry e join cst.settlement s on s.id = e.settlement_id where e.tenant_id = v_t), '[]'),
    'parts', coalesce((select jsonb_agg(to_jsonb(q)) from cst.fn_books_parts(v_t) q), '[]'));
end $$;
revoke all on function public.fn_fx_rule_save(jsonb), public.fn_fx_rule_step(jsonb), public.fn_fx_book(jsonb), public.fn_fx_entry_step(jsonb), public.fn_books_home() from public, anon;
grant execute on function public.fn_fx_rule_save(jsonb), public.fn_fx_rule_step(jsonb), public.fn_fx_book(jsonb), public.fn_fx_entry_step(jsonb), public.fn_books_home() to authenticated;

-- both wait on the page of approvals
select pg_temp.splice('ops.fn_kind_area(text)', $a$in ('COST', 'FX_RATE', 'BILL')$a$, $b$in ('COST', 'FX_RATE', 'FX_RULE', 'FX_ENTRY', 'BILL')$b$);
select pg_temp.splice('ops.fn_waiting(uuid)', $a$    union all select 'LCM', 'BILL',$a$, $b$    union all select 'LCM', 'FX_RULE', r.id::text, concat_ws(' · ', r.valid_from, r.loss_account, r.gain_account, r.other_account, r.basis), null, null, r.created_by, r.created_at, '/customs/books', 'APPROVE', 'REFUSE' from cst.fx_rule r where r.tenant_id = p_tenant and r.status = 'PROPOSED'
    union all select 'LCM', 'FX_ENTRY', e.id::text, concat_ws(' · ', e.reference, e.debit_account || ' / ' || e.credit_account, e.booked_on), abs(e.amount), e.currency, e.prepared_by, e.created_at, '/customs/books', 'APPROVE', 'REFUSE' from cst.fx_entry e where e.tenant_id = p_tenant and e.status = 'PREPARED'
    union all select 'LCM', 'BILL',$b$);
select pg_temp.splice('public.fn_approval_decide(jsonb)', $a$    when 'BILL' then$a$, $b$    when 'FX_RULE' then perform public.fn_fx_rule_step(v_step);
    when 'FX_ENTRY' then perform public.fn_fx_entry_step(v_step);
    when 'BILL' then$b$);

select public.fn_app_change_note('Landed cost adjustments', 'Exchange differences go into the books under a rule of Finance that a second person approved: accounts, day and smallest amount. Each has one entry, checked against the file of the accounting program. A new list compares every amount of every import line with the books. Page Customs, Check against the books.');
