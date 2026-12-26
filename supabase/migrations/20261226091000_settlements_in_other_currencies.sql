-- Release 38 (programme V7.1, section 20). A settlement in another currency than the books: the amounts of customs stay as they are, the amounts for the books are worked out with an approved
-- rate of the day in the books, and both are kept with the rate, its direction, day and source. Without a rate nothing is prepared; it goes on by itself when the rate is approved.
-- An entry of the books is checked on organization, currency, period, total and the account and side of every amount, not on its total alone.

create function pg_temp.splice(f regprocedure, was text, becomes text) returns void language plpgsql as $$
declare d text := replace(pg_get_functiondef(f), chr(13), '');
begin
  if (length(d) - length(replace(d, was, ''))) <> length(was) then raise exception '% is not as expected: %', f, was; end if;
  execute replace(d, was, becomes);
end $$;

-- 1. The rates ----------------------------------------------------------------------------------------------------------------------------------------------
create table cst.fx_rate (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references core.organizations (organization_id),
  from_currency text not null check (from_currency ~ '^[A-Z]{3}$'),
  to_currency text not null check (to_currency ~ '^[A-Z]{3}$'),
  rate numeric(20, 10) not null check (rate > 0),
  rate_on date not null,
  source text not null check (length(trim(source)) between 1 and 300),
  status text not null default 'PROPOSED' check (status in ('PROPOSED', 'APPROVED', 'REFUSED', 'TAKEN_BACK')),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  decided_by uuid,
  decided_at timestamptz,
  decided_why text check (length(decided_why) <= 1000),
  check (from_currency <> to_currency),
  check ((status = 'PROPOSED') = (decided_at is null))
);
comment on table cst.fx_rate is '[Exchange rates for the books|Customs|from_currency|from_currency,to_currency,rate,rate_on,source,status] One unit of the first currency in units of the second, on a day, with its source. Another person approves it before settlements in other currencies are written in the books with it.';
create unique index ux_fx_rate_day on cst.fx_rate (tenant_id, from_currency, to_currency, rate_on) where status in ('PROPOSED', 'APPROVED');
alter table cst.fx_rate enable row level security;
revoke all on cst.fx_rate from public, anon, authenticated;
grant select on cst.fx_rate to authenticated;
create policy tenant_read on cst.fx_rate for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), '{}'::uuid[])));
create policy "managers: read" on cst.fx_rate as restrictive for select to authenticated using ((select public.fn_is_manager()));
create policy "modules of the person" on cst.fx_rate as restrictive for select to authenticated using (not (select public.fn_my_module_off('LCM')));
select audit.fn_attach('cst.fx_rate'::regclass, '{}');

/* The rate for a day: the last approved one on or before it, not older than 7 days, for weekends and holidays. A rate written the other way round is divided by. */
create function cst.fn_rate_on(p_tenant uuid, p_from text, p_to text, p_day date) returns table (id bigint, rate numeric, how text, rate_on date, source text) language sql stable set search_path = '' as $$
  select r.id, r.rate, case when r.from_currency = p_from then 'MULTIPLY' else 'DIVIDE' end, r.rate_on, r.source from cst.fx_rate r
    where r.tenant_id = p_tenant and r.status = 'APPROVED' and (r.from_currency, r.to_currency) in ((p_from, p_to), (p_to, p_from)) and r.rate_on between p_day - 7 and p_day
    order by r.rate_on desc, r.from_currency = p_from desc, r.id desc limit 1
$$;
create function cst.fn_in_books(p_amount numeric, p_rate numeric, p_how text) returns numeric language sql immutable set search_path = '' as $$
  select round(case p_how when 'MULTIPLY' then p_amount * p_rate when 'DIVIDE' then p_amount / p_rate else p_amount end, 2)
$$;
revoke all on function cst.fn_rate_on(uuid, text, text, date), cst.fn_in_books(numeric, numeric, text) from public, anon, authenticated;

-- 2. An adjustment keeps both amounts and the rate between them -----------------------------------------------------------------------------------------------
alter table cst.cost_adjustment add column source_currency text, add column fx_rate_id bigint references cst.fx_rate (id), add column fx_rate numeric(20, 10), add column fx_how text check (fx_how in ('MULTIPLY', 'DIVIDE')), add column fx_on date, add column fx_source text, add column fx_rounding numeric(18, 2) not null default 0;
create index ix_cost_adjustment_fx on cst.cost_adjustment (fx_rate_id);
update cst.cost_adjustment set source_currency = currency where true;
alter table cst.cost_adjustment alter column source_currency set not null, add constraint cost_adjustment_fx_check check (status in ('DRAFT', 'WITHDRAWN') or (source_currency = currency) = (fx_rate is null));
comment on column cst.cost_adjustment.currency is 'The currency of the books. The amounts of its parts and lots are in it.';
comment on column cst.cost_adjustment.source_currency is 'The currency in which customs asked for it.';
comment on column cst.cost_adjustment.fx_rate is 'The rate as it was approved for the day in the books. A reversal keeps the rate of what it takes back.';
comment on column cst.cost_adjustment.fx_how is 'MULTIPLY: one unit of the currency of customs is this many of the books. DIVIDE: the other way round.';
comment on column cst.cost_adjustment.fx_rounding is 'What rounding each amount to 2 places adds to the rounded sum.';
alter table cst.cost_adjustment_part add column source_amount numeric(18, 2);
update cst.cost_adjustment_part set source_amount = amount where true;
alter table cst.cost_adjustment_part alter column source_amount set not null, drop constraint cost_adjustment_part_amount_check, add constraint cost_adjustment_part_amount_check check (source_amount <> 0 and sign(amount) in (0, sign(source_amount)));
comment on column cst.cost_adjustment_part.source_amount is 'The amount in the currency of customs.';

/* Takes the rate of the day in the books into the adjustment and works its amounts out again. */
create function cst.fn_adjustment_convert(p_id uuid) returns void language plpgsql set search_path = '' as $$
declare a cst.cost_adjustment; x record;
begin
  select * into a from cst.cost_adjustment where id = p_id;
  select r.* into x from (select 1) one left join lateral cst.fn_rate_on(a.tenant_id, a.source_currency, a.currency, a.booked_on) r on a.source_currency <> a.currency;
  if a.source_currency <> a.currency then
    if x.id is null then raise exception 'There is no approved exchange rate from % to % for %. Add it on the page LANDED COST ADJUSTMENTS, EXCHANGE RATES.', a.source_currency, a.currency, a.booked_on; end if;
  end if;
  update cst.cost_adjustment_part p set amount = cst.fn_in_books(p.source_amount, x.rate, x.how) where p.adjustment_id = a.id;
  update cst.cost_adjustment c set fx_rate_id = x.id, fx_rate = x.rate, fx_how = x.how, fx_on = x.rate_on, fx_source = x.source,
    fx_rounding = coalesce((select sum(p.amount) - cst.fn_in_books(sum(p.source_amount), x.rate, x.how) from cst.cost_adjustment_part p where p.adjustment_id = a.id), 0) where c.id = a.id;
end $$;
revoke all on function cst.fn_adjustment_convert(uuid) from public, anon, authenticated;

-- what is still to be brought into the cost is counted in the currency of customs
select pg_temp.splice('cst.fn_to_adjust(uuid)', 'select sum(p.amount) from', 'select sum(p.source_amount) from');

select pg_temp.splice('public.fn_lca_save(jsonb)', 'v_org text; v_max numeric;', 'v_org text; v_max numeric; v_base text; fx record;');
select pg_temp.splice('public.fn_lca_save(jsonb)', $a$  if v_cur is distinct from cst.fn_base_currency(v_org) then raise exception 'The landed cost is counted in %, this declaration in %', cst.fn_base_currency(v_org), v_cur; end if;
$a$, $b$  v_base := cst.fn_base_currency(v_org);
  select r.* into fx from (select 1) one left join lateral cst.fn_rate_on(v_t, v_cur, v_base, v_day) r on v_cur <> v_base;
  if v_cur <> v_base then
    if fx.id is null then raise exception 'There is no approved exchange rate from % to % for %. Add it on the page LANDED COST ADJUSTMENTS, EXCHANGE RATES.', v_cur, v_base, v_day; end if;
  end if;
$b$);
select pg_temp.splice('public.fn_lca_save(jsonb)', $a$if -(v_parts ->> 'DUTY_PRINCIPAL_DUE')::numeric > coalesce(v_max, 0)$a$, $b$if -(case when v_cur = v_base then (v_parts ->> 'DUTY_PRINCIPAL_DUE')::numeric else cst.fn_in_books((v_parts ->> 'DUTY_PRINCIPAL_DUE')::numeric, fx.rate, fx.how) end) > coalesce(v_max, 0)$b$);
select pg_temp.splice('public.fn_lca_save(jsonb)', $a$settlement_id, cause, currency, booked_on, reference, reason, finance_person, answer_by)$a$, $b$settlement_id, cause, currency, source_currency, booked_on, reference, reason, finance_person, answer_by)$b$);
select pg_temp.splice('public.fn_lca_save(jsonb)', 's.id, v_cause, v_cur, v_day,', 's.id, v_cause, v_base, v_cur, v_day,');
select pg_temp.splice('public.fn_lca_save(jsonb)', $a$(adjustment_id, tenant_id, code, amount) select v_id, v_t, x.key, x.value::numeric from jsonb_each_text(v_parts) x where coalesce(nullif(x.value, '')::numeric, 0) <> 0;
$a$, $b$(adjustment_id, tenant_id, code, amount, source_amount) select v_id, v_t, y.key, y.value::numeric, y.value::numeric from jsonb_each_text(v_parts) y where round(coalesce(nullif(y.value, '')::numeric, 0), 2) <> 0;
  perform cst.fn_adjustment_convert(v_id);
$b$);

alter table cst.cost_job drop constraint cost_job_status_check, add constraint cost_job_status_check check (status in ('PENDING', 'DONE', 'FAILED', 'NO_RATE'));
select pg_temp.splice('cst.fn_cost_follow(uuid)', $a$v_told boolean := false;$a$, $b$v_told boolean := false; v_base text; v_rate boolean := true;$b$);
select pg_temp.splice('cst.fn_cost_follow(uuid)', 'coalesce(x.amount, 0) <> coalesce(q.amount, 0)) then v_id := a.id;', 'coalesce(x.amount, 0) <> coalesce(q.source_amount, 0)) then v_id := a.id;');
select pg_temp.splice('cst.fn_cost_follow(uuid)', 'select y.code, y.amount from cst.cost_adjustment_part y', 'select y.code, y.source_amount from cst.cost_adjustment_part y');
select pg_temp.splice('cst.fn_cost_follow(uuid)', $a$      if v_cur is distinct from cst.fn_base_currency(core.tenant_org(s.tenant_id)) then raise exception 'The landed cost is counted in %, this declaration in %', cst.fn_base_currency(core.tenant_org(s.tenant_id)), v_cur; end if;
$a$, $b$      v_base := cst.fn_base_currency(core.tenant_org(s.tenant_id));
      v_rate := v_cur = v_base or exists (select 1 from cst.fn_rate_on(s.tenant_id, v_cur, v_base, coalesce(a.booked_on, current_date)));
      if not v_rate then raise exception 'There is no approved exchange rate from % to % for %. Add it on the page LANDED COST ADJUSTMENTS, EXCHANGE RATES.', v_cur, v_base, coalesce(a.booked_on, current_date); end if;
$b$);
select pg_temp.splice('cst.fn_cost_follow(uuid)', 'settlement_id, cause, currency, booked_on, reference, reason, finance_person, prepared_by)', 'settlement_id, cause, currency, source_currency, booked_on, reference, reason, finance_person, prepared_by)');
select pg_temp.splice('cst.fn_cost_follow(uuid)', $a$'ADDITIONAL_DUTY' end, v_cur, current_date,$a$, $b$'ADDITIONAL_DUTY' end, v_base, v_cur, current_date,$b$);
select pg_temp.splice('cst.fn_cost_follow(uuid)', $a$(adjustment_id, tenant_id, code, amount) select v_id, s.tenant_id, x.code, x.amount from cst.fn_to_adjust(s.id) x where x.amount <> 0;
$a$, $b$(adjustment_id, tenant_id, code, amount, source_amount) select v_id, s.tenant_id, x.code, x.amount, x.amount from cst.fn_to_adjust(s.id) x where x.amount <> 0;
      perform cst.fn_adjustment_convert(v_id);
$b$);
select pg_temp.splice('cst.fn_cost_follow(uuid)', $a$then v_status := 'FAILED';$a$, $b$then v_status := case when v_rate then 'FAILED' else 'NO_RATE' end;$b$);

-- a reversal keeps the rate and the amounts of what it takes back
select pg_temp.splice('public.fn_lca_reverse(uuid, text)', 'finance_person, answer_by, reverses_id)', 'finance_person, answer_by, reverses_id, source_currency, fx_rate_id, fx_rate, fx_how, fx_on, fx_source, fx_rounding)');
select pg_temp.splice('public.fn_lca_reverse(uuid, text)', 'a.finance_person, null, a.id) returning', 'a.finance_person, null, a.id, a.source_currency, a.fx_rate_id, a.fx_rate, a.fx_how, a.fx_on, a.fx_source, -a.fx_rounding) returning');
select pg_temp.splice('public.fn_lca_reverse(uuid, text)', '(adjustment_id, tenant_id, code, amount, accounting, account, basis) select v_id, v_t, x.code, -x.amount, x.accounting', '(adjustment_id, tenant_id, code, amount, source_amount, accounting, account, basis) select v_id, v_t, x.code, -x.amount, -x.source_amount, x.accounting');

-- 3. The entry of the books, line by line --------------------------------------------------------------------------------------------------------------------
alter table cst.books_entry add column organization text check (length(organization) <= 200);
comment on column cst.books_entry.organization is 'The organization as the file named it. Empty when the file has no such column: then it counts for the organization that read it in.';
create function cst.fn_account(p_account text) returns text language sql immutable set search_path = '' as $$ select nullif(upper(regexp_replace(coalesce(p_account, ''), '\s', '', 'g')), '') $$;
/* What an entry has to show for an adjustment, and what it shows. An amount above 0 stands on the debit side of the account that Finance set for it, one below 0 on the credit side. The other side of the entry is the choice of Finance. */
create function cst.fn_books_check(p_id uuid) returns table (nr integer, what text, account text, needed text, shown text, fits boolean) language sql stable set search_path = '' as $$
  with a as (select * from cst.cost_adjustment where id = p_id),
    b as (select k.* from cst.books_entry k join a on k.tenant_id = a.tenant_id where upper(k.entry_no) = upper((select e.reference from cst.cost_adjustment_event e where e.adjustment_id = p_id and e.action = 'POSTED' order by e.id desc limit 1))),
    p as (select cst.fn_account(coalesce(p.account, t.account)) as acc, coalesce(p.account, t.account) as name, p.amount from a join cst.cost_adjustment_part p on p.adjustment_id = a.id join cst.declaration_line l on l.id = a.line_id join cst.declaration d on d.id = l.declaration_id
      left join lateral cst.fn_treated(a.tenant_id, p.code, d.regime, a.booked_on) t on true where p.accounting <> 'MEMO' and p.amount <> 0),
    g as (select p.acc, min(p.name) as name, sum(p.amount) as net from p group by p.acc),
    s as (select coalesce(sum(greatest(p.amount, 0)), 0) as up, coalesce(sum(greatest(-p.amount, 0)), 0) as down, coalesce(sum(greatest(g.net, 0)), 0) as gup, coalesce(sum(greatest(-g.net, 0)), 0) as gdown from p full join g on false),
    l as (select cst.fn_account(x ->> 'account') as acc, sum((x ->> 'debit')::numeric - (x ->> 'credit')::numeric) as net from b cross join jsonb_array_elements(b.lines) x group by 1)
  select 1, 'ORGANIZATION', null, o.legal_name_en::text, b.organization, true from b join a on true join core.organizations o on o.organization_id = a.tenant_id
  union all select 2, 'CURRENCY', null, a.currency, b.currency, a.currency = b.currency from a join b on true
  union all select 3, 'PERIOD', null, to_char(a.booked_on, 'YYYY-MM'), b.booked_on::text, date_trunc('month', a.booked_on) = date_trunc('month', b.booked_on) from a join b on true
  -- the credit side of a mixed entry can be written on its own or be taken off the debit side
  union all select 4, 'TOTAL', null, (s.up + s.down)::text, b.total::text, b.total in (s.up + s.down, greatest(s.up, s.down), greatest(s.gup, s.gdown)) from b join s on true
  union all select 5, 'ACCOUNT', g.name, g.net::text, coalesce(l.net, 0)::text, g.acc is not null and coalesce(l.net, 0) = g.net from b join g on true left join l on l.acc = g.acc
  order by 1, 3
$$;
revoke all on function cst.fn_account(text), cst.fn_books_check(uuid) from public, anon, authenticated;

select pg_temp.splice('public.fn_lca_step(jsonb)', 'b cst.books_entry; v_total numeric;', 'b cst.books_entry; v_total numeric; bad record;');
select pg_temp.splice('public.fn_lca_step(jsonb)', $a$      if v_total > 0 and (b.currency <> a.currency or b.total <> v_total) then raise exception 'Entry % shows % in the books, but this adjustment has %', v_ref, b.total || ' ' || b.currency, v_total || ' ' || a.currency; end if;
$a$, $b$      if v_total > 0 then
        select * into bad from cst.fn_books_check(a.id) x where not x.fits order by x.nr, x.account nulls first limit 1;
        case bad.what when 'CURRENCY', 'TOTAL' then raise exception 'Entry % shows % in the books, but this adjustment has %', v_ref, b.total || ' ' || b.currency, v_total || ' ' || a.currency;
          when 'PERIOD' then raise exception 'Entry % is booked on %, but this adjustment belongs to the month %', v_ref, b.booked_on, bad.needed;
          when 'ACCOUNT' then
            if bad.account is null then raise exception 'Finance has not set the account of every amount yet. Set it on the page CUSTOMS OBLIGATIONS.'; end if;
            raise exception 'Entry % shows % on account %, but this adjustment needs % there', v_ref, bad.shown, bad.account, bad.needed;
          else null; end case;
      end if;
$b$);
select pg_temp.splice('public.fn_lca_step(jsonb)', 'coalesce(x.amount, 0) <> coalesce(q.amount, 0)', 'coalesce(x.amount, 0) <> coalesce(q.source_amount, 0)');
select pg_temp.splice('public.fn_lca_step(jsonb)', 'select y.code, y.amount from cst.cost_adjustment_part y', 'select y.code, y.source_amount from cst.cost_adjustment_part y');
select pg_temp.splice('public.fn_lca_step(jsonb)', $a$if a.reverses_id is null then perform cst.fn_adjustment_build(a.id); end if;$a$, $b$if a.reverses_id is null then perform cst.fn_adjustment_convert(a.id); perform cst.fn_adjustment_build(a.id); end if;$b$);
select pg_temp.splice('public.fn_lca_step(jsonb)', $a$    update cst.cost_adjustment set status = act, approved_by = auth.uid(),$a$, $b$    if a.reverses_id is null and a.source_currency <> a.currency and a.fx_rate_id is distinct from (select x.id from cst.fn_rate_on(v_t, a.source_currency, a.currency, a.booked_on) x) then raise exception 'The exchange rate has changed since this was reviewed. Send it back to draft and review it again.'; end if;
    update cst.cost_adjustment set status = act, approved_by = auth.uid(),$b$);
-- an entry that was wrong in the books is written there again under another number: the new number, with the reason
select pg_temp.splice('public.fn_lca_step(jsonb)', $a$  elsif act = cst.fn_adjustment_next(a.status) then$a$, $b$  elsif act = 'POSTED' and a.status = 'POSTED' then
    if v_ref is null then raise exception 'Enter the number of the entry in the books'; end if;
    if v_note is null then raise exception 'Enter the reason'; end if;
    if exists (select 1 from cst.cost_adjustment_event e where e.tenant_id = v_t and e.action = 'POSTED' and upper(e.reference) = upper(v_ref)) then raise exception 'This entry in the books belongs to another adjustment'; end if;
    update cst.cost_adjustment set updated_at = now() where id = a.id;
  elsif act = cst.fn_adjustment_next(a.status) then$b$);

-- a file can name the organization of each entry
select pg_temp.splice('public.fn_books_import(jsonb)', $a$  select jsonb_array_length(p -> 'rows') into n;
$a$, $b$  select x.ord, trim(x.r ->> 'organization') as named, o.legal_name_en as mine into e from jsonb_array_elements(p -> 'rows') with ordinality x (r, ord) join core.organizations o on o.organization_id = v_t
    where nullif(trim(x.r ->> 'organization'), '') is not null and not exists (select 1 from unnest(array[o.org_uid, o.legal_name_en, o.legal_name_ar, o.trade_name_en]::text[]) q (name) where upper(trim(q.name)) = upper(trim(x.r ->> 'organization'))) order by x.ord limit 1;
  if found then raise exception 'Row %: this entry belongs to %, not to %', e.ord, e.named, e.mine; end if;
  select jsonb_array_length(p -> 'rows') into n;
$b$);
select pg_temp.splice('public.fn_books_import(jsonb)', $a$min(upper(trim(r ->> 'currency'))) as currency,$a$, $b$min(upper(trim(r ->> 'currency'))) as currency, max(left(nullif(trim(r ->> 'organization'), ''), 200)) as organization,$b$);
select pg_temp.splice('public.fn_books_import(jsonb)', $a$(tenant_id, file_id, entry_no, booked_on, currency, total, lines) values (v_t, v_file, e.entry_no, e.day, e.currency, e.debit, e.lines)$a$, $b$(tenant_id, file_id, entry_no, booked_on, currency, total, lines, organization) values (v_t, v_file, e.entry_no, e.day, e.currency, e.debit, e.lines, e.organization)$b$);

-- 4. Exchange differences apart from the settlement ------------------------------------------------------------------------------------------------------------
/* PAYMENT: customs was paid on a day with another rate than the one in the books. CORRECTION: an adjustment was taken back with its own rate and written again with the rate of a later day. */
create function cst.fn_fx_differences(p_settlement uuid) returns table (kind text, happened_on date, reference text, source_amount numeric, rate_books numeric, rate_then numeric, amount numeric) language sql stable set search_path = '' as $$
  with a as (select x.*, (select sum(p.source_amount) from cst.cost_adjustment_part p where p.adjustment_id = x.id) as src, (select sum(p.amount) from cst.cost_adjustment_part p where p.adjustment_id = x.id) as base from cst.cost_adjustment x
      where x.settlement_id = p_settlement and x.status not in ('DRAFT', 'REVIEWED', 'WITHDRAWN') and x.source_currency <> x.currency),
    live as (select min(a.tenant_id::text)::uuid as tenant, min(a.source_currency) as cur, min(a.currency) as books, sum(a.base) / nullif(sum(a.src), 0) as rate from a)
  select 'PAYMENT', p.paid_on, p.receipt, v.paid, round(l.rate, 10), round(cst.fn_in_books(1000000, r.rate, r.how) / 1000000, 10), cst.fn_in_books(v.paid, r.rate, r.how) - round(v.paid * l.rate, 2)
    from live l join cst.settlement_payment p on p.settlement_id = p_settlement and p.undone_why is null cross join lateral (select p.duty + p.charge + p.vat + p.other_duty + p.other_vat as paid) v left join lateral cst.fn_rate_on(l.tenant, l.cur, l.books, p.paid_on) r on true where l.rate is not null
  union all select 'CORRECTION', n.booked_on, n.adjustment_no, o.src, round(o.base / o.src, 10), round(n.base / n.src, 10), round(o.src * n.base / n.src, 2) - o.base
    from a r join a o on o.id = r.reverses_id cross join lateral (select * from a w where w.reverses_id is null and w.approved_at > r.approved_at and w.src <> 0 order by w.approved_at limit 1) n where o.src <> 0
  order by 2, 3
$$;
revoke all on function cst.fn_fx_differences(uuid) from public, anon, authenticated;
select pg_temp.splice('cst.fn_adjustment_view(uuid)', $a$    'papers', cst.fn_papers(a.id))$a$, $b$    'book_rate', a.fx_rate, 'checks', coalesce((select jsonb_agg(to_jsonb(q) order by q.nr, q.account) from cst.fn_books_check(a.id) q), '[]'), 'fx_differences', coalesce((select jsonb_agg(to_jsonb(q) order by q.happened_on, q.reference) from cst.fn_fx_differences(a.settlement_id) q), '[]'),
    'papers', cst.fn_papers(a.id))$b$);

-- 5. Writing a rate down and approving it -----------------------------------------------------------------------------------------------------------------------
create function public.fn_fx_rate_save(p jsonb) returns bigint language plpgsql security definer set search_path = '' as $$
declare v_t uuid; v_id bigint; v_from text := upper(trim(p ->> 'from_currency')); v_to text := upper(trim(p ->> 'to_currency'));
begin
  perform public.fn_need_module('LCM');
  v_t := cst.fn_lcm_tenant();
  if coalesce(v_from, '') !~ '^[A-Z]{3}$' or coalesce(v_to, '') !~ '^[A-Z]{3}$' or v_from = v_to then raise exception 'Choose two different currencies'; end if;
  if coalesce(nullif(p ->> 'rate', '')::numeric, 0) <= 0 then raise exception 'Enter the exchange rate, above 0'; end if;
  if nullif(p ->> 'rate_on', '') is null then raise exception 'Enter the day of the rate'; end if;
  if nullif(trim(p ->> 'source'), '') is null then raise exception 'Enter where the rate comes from'; end if;
  insert into cst.fx_rate (tenant_id, from_currency, to_currency, rate, rate_on, source) values (v_t, v_from, v_to, (p ->> 'rate')::numeric, cst.fn_day(p ->> 'rate_on'), left(trim(p ->> 'source'), 300)) returning id into v_id;
  return v_id;
exception when unique_violation then raise exception 'There is a rate for these currencies and this day already. Refuse it or take it back first.';
end $$;
create function public.fn_fx_rate_step(p_id bigint, p_action text, p_note text default null) returns integer language plpgsql security definer set search_path = '' as $$
declare v_t uuid; r cst.fx_rate; j record; v_done integer := 0;
begin
  perform public.fn_need_module('LCM');
  v_t := cst.fn_lcm_tenant();
  select * into r from cst.fx_rate where id = p_id and tenant_id = v_t for update;
  if r.id is null then raise exception 'Exchange rate not found'; end if;
  if p_action = 'APPROVE' and r.status = 'PROPOSED' then perform cst.fn_two_people(v_t, r.created_by);
  elsif p_action = 'REFUSE' and r.status = 'PROPOSED' or p_action = 'TAKE_BACK' and r.status = 'APPROVED' then
    if nullif(trim(p_note), '') is null then raise exception 'Enter the reason'; end if;
  else raise exception 'This step does not fit the exchange rate as it is now'; end if;
  update cst.fx_rate set status = case p_action when 'APPROVE' then 'APPROVED' when 'REFUSE' then 'REFUSED' else 'TAKEN_BACK' end, decided_by = auth.uid(), decided_at = now(), decided_why = left(nullif(trim(p_note), ''), 1000) where id = r.id;
  -- what waited for this rate goes on at once
  if p_action = 'APPROVE' then
    for j in select k.settlement_id from cst.cost_job k where k.tenant_id = v_t and k.status = 'NO_RATE' order by k.created_at, k.settlement_id loop
      if cst.fn_cost_follow(j.settlement_id) = 'DONE' then v_done := v_done + 1; end if;
    end loop;
  end if;
  return v_done;
end $$;
revoke all on function public.fn_fx_rate_save(jsonb), public.fn_fx_rate_step(bigint, text, text) from public, anon;
grant execute on function public.fn_fx_rate_save(jsonb), public.fn_fx_rate_step(bigint, text, text) to authenticated;
select pg_temp.splice('public.fn_lca_home()', $a$    'people',$a$, $b$    'rates', coalesce((select jsonb_agg(to_jsonb(r) - 'tenant_id' - 'created_by' - 'created_at' - 'decided_by' - 'decided_at' || jsonb_build_object('mine', r.created_by = auth.uid(), 'by', (select u.full_name from public.users u where u.id = r.created_by), 'decider', (select u.full_name from public.users u where u.id = r.decided_by)) order by r.rate_on desc, r.id desc) from cst.fx_rate r where r.tenant_id = v_t), '[]'),
    'people',$b$);
select pg_temp.splice('ops.fn_waiting(uuid)', $a$    union all select 'LCM', 'BILL',$a$, $b$    union all select 'LCM', 'FX_RATE', r.id::text, concat_ws(' · ', '1 ' || r.from_currency || ' = ' || trim_scale(r.rate) || ' ' || r.to_currency, r.rate_on, r.source), null, null, r.created_by, r.created_at, '/customs/cost-adjustments', 'APPROVE', 'REFUSE' from cst.fx_rate r where r.tenant_id = p_tenant and r.status = 'PROPOSED'
    union all select 'LCM', 'BILL',$b$);
select pg_temp.splice('public.fn_approval_decide(jsonb)', $a$    when 'BILL' then$a$, $b$    when 'FX_RATE' then perform public.fn_fx_rate_step(w.item::bigint, act, v_note);
    when 'BILL' then$b$);

select public.fn_app_change_note('Landed cost', 'LANDED COST ADJUSTMENTS (/customs/cost-adjustments) takes settlements in another currency than the books. The tab EXCHANGE RATES holds rates with day and source that another person approves; the rate of the day in the books, at most 7 days old, turns the amounts of customs into amounts of the books, and both are kept. Without a rate nothing is prepared, and it goes on by itself when the rate is approved. A reversal keeps the first rate; exchange differences are shown apart. An entry of the books is checked on organization, currency, month, total and on the account and side of every amount.');
