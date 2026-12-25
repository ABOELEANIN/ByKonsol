-- V7.0, sections 21, 22 and 25: guarantees that change, are claimed, replaced or cancelled; Finance is told again until it answers, and an entry
-- counts as checked only when the file of the accounting program shows it; export money that came in and the support that can be expected.

-- 1. Guarantees -------------------------------------------------------------------------------------------------------------------------------------------
alter table cst.guarantee add column covers text[], add column ended_on date, add column ended_how text, add column replaced_by uuid references cst.guarantee (id),
  drop constraint guarantee_amount_check, add constraint guarantee_amount_check check (amount >= 0),
  drop constraint guarantee_kind_check, add constraint guarantee_kind_check check (kind in ('BANK', 'LETTER', 'INSURANCE', 'CASH', 'CORPORATE', 'OTHER')),
  add constraint guarantee_covers_check check (covers <@ '{DUTY,VAT,CHARGE}'::text[] and cardinality(covers) > 0),
  add constraint guarantee_ended_check check ((ended_on is null) = (ended_how is null) and ended_how in ('CANCELLED', 'REPLACED') and (ended_how is not distinct from 'REPLACED') = (replaced_by is not null));
comment on column cst.guarantee.amount is 'What it is worth now: after every amendment, and without what customs claimed';
comment on column cst.guarantee.covers is 'What it stands for: DUTY, VAT, CHARGE; empty: all of it';
comment on column cst.guarantee.ended_on is 'The day it was given back or replaced; empty while it counts';
comment on column cst.guarantee.ended_how is 'CANCELLED or REPLACED';
comment on column cst.guarantee.replaced_by is 'The guarantee that took over what this one secured';
create index ix_guarantee_replaced_by on cst.guarantee (replaced_by) where replaced_by is not null;
alter table cst.guarantee_move add column component text check (component in ('DUTY', 'VAT', 'CHARGE')), add column change numeric(18,2), add column other_id uuid references cst.guarantee (id),
  drop constraint guarantee_move_kind_check, add constraint guarantee_move_kind_check check (kind in ('USE', 'RELEASE', 'EXTEND', 'REVERSAL', 'AMEND', 'CLAIM', 'CANCEL', 'REPLACE')),
  drop constraint guarantee_move_check1, add constraint guarantee_move_check1 check ((kind in ('EXTEND', 'CANCEL', 'REPLACE')) = (amount is null)),
  add constraint guarantee_move_change_check check (kind not in ('AMEND', 'CLAIM') or change is not null);
comment on column cst.guarantee_move.component is 'What the amount stands for: DUTY, VAT or CHARGE; empty: not divided';
comment on column cst.guarantee_move.change is 'By how much the guarantee is worth more or less since this step';
comment on column cst.guarantee_move.other_id is 'The other guarantee, when one replaces the other';
create index ix_guarantee_move_other on cst.guarantee_move (other_id) where other_id is not null;

-- 2. Finance: every message is kept ------------------------------------------------------------------------------------------------------------------------
create table cst.finance_notice (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references core.organizations (organization_id),
  adjustment_id uuid not null references cst.cost_adjustment (id),
  nr integer not null check (nr > 0),
  kind text not null check (kind in ('FIRST', 'REMINDER', 'ESCALATION')),
  people uuid[] not null default '{}',
  error text check (length(error) <= 1000),
  sent_at timestamptz not null default now(),
  unique (adjustment_id, nr),
  check ((cardinality(people) = 0) = (error is not null))
);
comment on table cst.finance_notice is '[Messages to Finance|Landed cost|kind|nr,sent_at,error] Every message about a landed cost adjustment that Finance got: the first, the reminders and the one to the managers when nobody answered. A message that could not be sent keeps its reason and is tried again the next day.';
create index ix_finance_notice_tenant on cst.finance_notice (tenant_id);

-- 3. What the accounting program says ----------------------------------------------------------------------------------------------------------------------
create table cst.books_file (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  file_name text not null check (length(trim(file_name)) between 1 and 255),
  entries integer not null check (entries >= 0),
  known integer not null check (known >= 0),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
comment on table cst.books_file is '[Files of the accounting program|Landed cost|file_name|entries,known] The files with entries of the books that were read in, by whom and when.';
create index ix_books_file_tenant on cst.books_file (tenant_id);
create table cst.books_entry (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  file_id uuid not null references cst.books_file (id),
  entry_no text not null check (length(trim(entry_no)) between 1 and 200),
  booked_on date not null,
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  total numeric(18,2) not null check (total > 0),
  lines jsonb not null check (jsonb_typeof(lines) = 'array')
);
comment on table cst.books_entry is '[Entries of the books|Landed cost|entry_no|booked_on,total,currency] The entries as the accounting program gave them, debit equal to credit. An adjustment is checked against the books only with one of these, never with a number that somebody typed.';
create unique index ux_books_entry on cst.books_entry (tenant_id, upper(entry_no));
create index ix_books_entry_file on cst.books_entry (file_id);

-- 4. Export support ----------------------------------------------------------------------------------------------------------------------------------------
alter table cst.support_programme add column council text check (length(council) <= 200), add column markets text[] check (cardinality(markets) > 0), add column collected_pct numeric(5,2) check (collected_pct > 0 and collected_pct <= 100);
comment on column cst.support_programme.council is 'The export council the programme goes through';
comment on column cst.support_programme.markets is 'Country codes the exports must go to; empty: any country';
comment on column cst.support_programme.collected_pct is 'Share of the export value that must have come in from abroad before a claim is sent; empty: the programme does not ask for it';
create table cst.export_receipt (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references core.organizations (organization_id),
  declaration_id uuid not null references cst.declaration (id),
  amount numeric(18,2) not null check (amount > 0),
  received_on date not null,
  reference text not null check (length(trim(reference)) between 1 and 200),
  note text check (length(note) <= 2000),
  reverses_id bigint unique references cst.export_receipt (id),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
comment on table cst.export_receipt is '[Export money received|Export support|reference|amount,received_on] Money from abroad for an export declaration, in the currency of the declaration, with the number of the paper of the bank. A wrong one is taken back with a reason, never removed.';
create index ix_export_receipt_declaration on cst.export_receipt (declaration_id);
create index ix_export_receipt_tenant on cst.export_receipt (tenant_id);

do $$ declare t text; begin
  foreach t in array '{finance_notice,books_file,books_entry,export_receipt}'::text[] loop
    execute format('alter table cst.%I enable row level security', t);
    execute format('revoke all on cst.%I from public, anon, authenticated', t);
    execute format('grant select on cst.%I to authenticated', t);
    execute format('create policy tenant_read on cst.%I for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), ''{}''::uuid[])))', t);
    execute format('create policy "managers: read" on cst.%I as restrictive for select to authenticated using ((select public.fn_is_manager()))', t);
    execute format('create policy "modules of the person" on cst.%I as restrictive for select to authenticated using (not (select public.fn_my_module_off(%L)))', t, case when t = 'export_receipt' then 'CST' else 'LCM' end);
    execute format('create trigger trg_10_append_only before update or delete on cst.%I for each row execute function goods_services.guard_append_only()', t);
    perform audit.fn_attach(format('cst.%I', t)::regclass, '{}');
  end loop;
end $$;

-- 5. The functions -----------------------------------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION cst.fn_guarantees(p_tenant uuid)
 RETURNS TABLE(id uuid, last_day date, used numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select g.id, coalesce((select m.new_expiry from cst.guarantee_move m where m.guarantee_id = g.id and m.kind = 'EXTEND' order by m.id desc limit 1), g.expires_on),
    coalesce((select sum(case m.kind when 'USE' then m.amount else -m.amount end) from cst.guarantee_move m
      where m.guarantee_id = g.id and m.kind in ('USE', 'RELEASE', 'CLAIM') and not exists (select 1 from cst.guarantee_move r where r.reverses_id = m.id)), 0)
  from cst.guarantee g where g.tenant_id = p_tenant
$function$;
/** What a guarantee was worth on a day: what changed later is taken out again */
create function cst.fn_guarantee_worth(p_id uuid, p_day date) returns numeric language sql stable set search_path = '' as $$
  select g.amount - coalesce((select sum(m.change) from cst.guarantee_move m where m.guarantee_id = g.id and m.kind in ('AMEND', 'CLAIM') and m.moved_on > p_day and not exists (select 1 from cst.guarantee_move r where r.reverses_id = m.id)), 0) from cst.guarantee g where g.id = p_id
$$;
CREATE OR REPLACE FUNCTION public.fn_rcv_guarantee_save(p jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := cst.fn_manager_tenant(); v_id uuid := nullif(p ->> 'id', '')::uuid; v_used numeric; v_was cst.guarantee; v_amount numeric := nullif(p ->> 'amount', '')::numeric; v_covers text[] := (select array_agg(x order by x) from jsonb_array_elements_text(case when jsonb_typeof(p -> 'covers') = 'array' then p -> 'covers' else '[]' end) x);
begin
  perform public.fn_need_module('CST');
  if nullif(trim(p ->> 'guarantee_no'), '') is null then raise exception 'Enter the number of the guarantee'; end if;
  if coalesce(v_amount, 0) <= 0 and not (v_amount = 0 and exists (select 1 from cst.guarantee g where g.id = v_id and g.tenant_id = v_t and g.amount = 0)) then raise exception 'Enter the amount of the guarantee'; end if;
  if nullif(p ->> 'currency', '') is null then raise exception 'Choose the currency of the guarantee'; end if;
  if nullif(p ->> 'issued_on', '') is null then raise exception 'Enter the day the guarantee was issued'; end if;
  if nullif(p ->> 'expires_on', '')::date < (p ->> 'issued_on')::date then raise exception 'The guarantee cannot end before it is issued'; end if;
  if nullif(p ->> 'renew_on', '')::date < (p ->> 'issued_on')::date then raise exception 'The guarantee cannot be renewed before it is issued'; end if;
  if v_covers is not null and not v_covers <@ '{DUTY,VAT,CHARGE}' then raise exception 'Choose what the guarantee covers'; end if;
  if nullif(p ->> 'charges', '')::numeric < 0 then raise exception 'An amount cannot be below 0'; end if;
  if v_id is not null then
    select * into v_was from cst.guarantee where id = v_id and tenant_id = v_t for update;
    if v_was.id is null then raise exception 'Guarantee not found'; end if;
    if v_was.ended_on is not null then raise exception 'This guarantee ended on %', v_was.ended_on; end if;
    if exists (select 1 from cst.guarantee_move m where m.guarantee_id = v_id) then
      select g.used into v_used from cst.fn_guarantees(v_t) g where g.id = v_id;
      if v_amount < v_used then raise exception 'The amount cannot be below the % that is in use', v_used; end if;
      if v_amount <> v_was.amount then raise exception 'Record an amendment to change the amount of a guarantee that was used'; end if;
      if p ->> 'currency' <> v_was.currency then raise exception 'The currency of a guarantee that was used cannot be changed'; end if;
      if nullif(p ->> 'expires_on', '')::date is distinct from v_was.expires_on then raise exception 'Record an extension to change the last day of a guarantee that was used'; end if;
    end if;
    update cst.guarantee set guarantee_no = trim(p ->> 'guarantee_no'), kind = p ->> 'kind', issuer = nullif(trim(p ->> 'issuer'), ''), scheme = coalesce(nullif(p ->> 'scheme', ''), 'ANY'),
      currency = p ->> 'currency', amount = v_amount, issued_on = (p ->> 'issued_on')::date, expires_on = nullif(p ->> 'expires_on', '')::date, note = nullif(trim(p ->> 'note'), ''),
      beneficiary = left(nullif(trim(p ->> 'beneficiary'), ''), 200), renew_on = nullif(p ->> 'renew_on', '')::date, charges = nullif(p ->> 'charges', '')::numeric, covers = case when p ? 'covers' then v_covers else covers end, updated_at = now()
    where id = v_id;
  else
    insert into cst.guarantee (tenant_id, guarantee_no, kind, issuer, scheme, currency, amount, issued_on, expires_on, note, beneficiary, renew_on, charges, covers)
    values (v_t, trim(p ->> 'guarantee_no'), p ->> 'kind', nullif(trim(p ->> 'issuer'), ''), coalesce(nullif(p ->> 'scheme', ''), 'ANY'), p ->> 'currency', v_amount,
      (p ->> 'issued_on')::date, nullif(p ->> 'expires_on', '')::date, nullif(trim(p ->> 'note'), ''),
      left(nullif(trim(p ->> 'beneficiary'), ''), 200), nullif(p ->> 'renew_on', '')::date, nullif(p ->> 'charges', '')::numeric, v_covers) returning id into v_id;
  end if;
  return v_id;
exception when unique_violation then raise exception 'You already have a guarantee with this number';
  when check_violation then raise exception 'Choose the kind of guarantee';
end $function$;
CREATE OR REPLACE FUNCTION public.fn_rcv_guarantee_move_save(p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := cst.fn_manager_tenant(); g cst.guarantee; s record; o cst.guarantee_move; v_kind text := p ->> 'kind'; v_amount numeric := nullif(p ->> 'amount', '')::numeric;
  v_on date := cst.fn_day(p ->> 'moved_on'); v_decl uuid := nullif(p ->> 'declaration_id', '')::uuid; v_ref text := nullif(trim(p ->> 'reference'), ''); v_new date := nullif(p ->> 'new_expiry', '')::date; v_open numeric; v_comp text := nullif(p ->> 'component', ''); v_change numeric; v_other uuid; n cst.guarantee; f record; u record;
begin
  perform public.fn_need_module('CST');
  select * into g from cst.guarantee where id = nullif(p ->> 'guarantee_id', '')::uuid and tenant_id = v_t for update;
  if g.id is null then raise exception 'Guarantee not found'; end if;
  if g.ended_on is not null then raise exception 'This guarantee ended on %', g.ended_on; end if;
  if v_comp not in ('DUTY', 'VAT', 'CHARGE') then raise exception 'Choose what the amount stands for'; end if;
  select * into s from cst.fn_guarantees(v_t) x where x.id = g.id;
  if v_decl is not null and not exists (select 1 from cst.declaration d where d.id = v_decl and d.tenant_id = v_t and d.direction = 'IMPORT') then raise exception 'Declaration not found'; end if;
  if v_on < g.issued_on then raise exception 'The guarantee was not issued yet on this day'; end if;
  if v_kind = 'REVERSAL' then
    select * into o from cst.guarantee_move where id = nullif(p ->> 'reverses_id', '')::bigint and guarantee_id = g.id and kind in ('USE', 'RELEASE', 'CLAIM');
    if o.id is null then raise exception 'Only a use, a release or a claim of customs can be reversed'; end if;
    if exists (select 1 from cst.guarantee_move r where r.reverses_id = o.id) then raise exception 'This was already reversed'; end if;
    if nullif(trim(p ->> 'note'), '') is null then raise exception 'Enter the reason'; end if;
    v_amount := o.amount; v_decl := o.declaration_id; v_comp := o.component; v_open := s.used + case o.kind when 'USE' then -o.amount else o.amount end;
    if v_open < 0 then raise exception 'Reverse the release first: it gave back what this use took'; end if;
    if o.kind = 'CLAIM' then v_change := o.amount; end if;
    if v_open > g.amount + coalesce(v_change, 0) then raise exception 'Only % of this guarantee is free', g.amount - s.used; end if;
  elsif v_kind = 'EXTEND' then
    v_amount := null;
    if v_new is null then raise exception 'Enter the new last day'; end if;
    if v_new < g.issued_on then raise exception 'The guarantee cannot end before it is issued'; end if;
    if v_ref is null then raise exception 'Enter the reference of the letter that changes the last day'; end if;
  elsif v_kind = 'AMEND' then
    if coalesce(v_amount, 0) <= 0 then raise exception 'Enter an amount above 0'; end if;
    if v_amount < s.used then raise exception 'The amount cannot be below the % that is in use', s.used; end if;
    if v_ref is null then raise exception 'Enter the reference of the letter that changes the amount'; end if;
    v_change := v_amount - g.amount;
    if v_change = 0 then raise exception 'Enter an amount that changes something'; end if;
    v_comp := null; v_decl := null;
  elsif v_kind in ('CANCEL', 'REPLACE') then
    v_amount := null; v_comp := null; v_decl := null;
    if v_ref is null then raise exception 'Enter the reference of the letter that ends the guarantee'; end if;
    if v_kind = 'CANCEL' then
      if s.used > 0 then raise exception '% of this guarantee is still in use. Customs has to release it first, or another guarantee replaces it.', s.used; end if;
    else
      select * into n from cst.guarantee where id = nullif(p ->> 'other_id', '')::uuid and tenant_id = v_t and id <> g.id for update;
      if n.id is null or n.ended_on is not null then raise exception 'Choose the guarantee that takes over'; end if;
      if n.currency <> g.currency then raise exception 'The new guarantee has another currency'; end if;
      select * into f from cst.fn_guarantees(v_t) x where x.id = n.id;
      if v_on < n.issued_on or v_on > f.last_day then raise exception 'The new guarantee does not count on this day'; end if;
      if n.scheme <> 'ANY' and n.scheme <> g.scheme then raise exception 'The new guarantee is for another regime'; end if;
      if n.covers is not null and not coalesce(g.covers, '{DUTY,VAT,CHARGE}') <@ n.covers then raise exception 'The new guarantee covers less than this one'; end if;
      if s.used > n.amount - f.used then raise exception 'Only % of the new guarantee is free, but % is in use', n.amount - f.used, s.used; end if;
      v_other := n.id;
      -- what was secured stays secured without a gap: the same amounts leave here and stand there
      for u in select m.declaration_id, m.component, sum(case m.kind when 'USE' then m.amount else -m.amount end) as amount from cst.guarantee_move m
          where m.guarantee_id = g.id and m.kind in ('USE', 'RELEASE', 'CLAIM') and not exists (select 1 from cst.guarantee_move r where r.reverses_id = m.id) group by 1, 2 having sum(case m.kind when 'USE' then m.amount else -m.amount end) > 0 loop
        insert into cst.guarantee_move (guarantee_id, tenant_id, kind, amount, declaration_id, moved_on, reference, component, other_id) values
          (g.id, v_t, 'RELEASE', u.amount, u.declaration_id, v_on, v_ref, u.component, n.id), (n.id, v_t, 'USE', u.amount, u.declaration_id, v_on, v_ref, u.component, g.id);
      end loop;
    end if;
    update cst.guarantee set ended_on = v_on, ended_how = case v_kind when 'CANCEL' then 'CANCELLED' else 'REPLACED' end, replaced_by = v_other, updated_at = now() where id = g.id;
  elsif v_kind in ('USE', 'RELEASE', 'CLAIM') then
    if coalesce(v_amount, 0) <= 0 then raise exception 'Enter an amount above 0'; end if;
    if v_kind = 'USE' then
      if g.covers is not null and (v_comp is null or v_comp <> all (g.covers)) then raise exception 'Choose what the amount stands for: this guarantee does not cover everything'; end if;
      if v_on > s.last_day then raise exception 'The guarantee ended on %', s.last_day; end if;
      if v_amount > g.amount - s.used then raise exception 'Only % of this guarantee is free', g.amount - s.used; end if;
    else
      if v_ref is null and v_kind = 'CLAIM' then raise exception 'Enter the reference of the claim of customs'; end if;
      if v_ref is null then raise exception 'Enter the reference of the customs release: duty stays guaranteed until customs releases it'; end if;
      if v_kind = 'CLAIM' then v_change := -v_amount; end if;
      select coalesce(sum(case m.kind when 'USE' then m.amount else -m.amount end), 0) into v_open from cst.guarantee_move m
        where m.guarantee_id = g.id and m.kind in ('USE', 'RELEASE', 'CLAIM') and m.declaration_id is not distinct from v_decl and m.component is not distinct from v_comp and not exists (select 1 from cst.guarantee_move r where r.reverses_id = m.id);
      if v_amount > v_open then raise exception 'Only % is in use for this declaration', v_open; end if;
    end if;
  else raise exception 'Unknown movement';
  end if;
  -- a claim of customs or an amendment changes what it is worth. A claim pays nothing here: the payment is recorded with the duty it is for
  if v_change is not null then update cst.guarantee set amount = amount + v_change, updated_at = now() where id = g.id; end if;
  insert into cst.guarantee_move (guarantee_id, tenant_id, kind, amount, new_expiry, declaration_id, moved_on, reference, note, reverses_id, component, change, other_id)
  values (g.id, v_t, v_kind, v_amount, case when v_kind = 'EXTEND' then v_new end, v_decl, v_on, v_ref, nullif(trim(p ->> 'note'), ''), o.id, v_comp, v_change, v_other);
end $function$;
CREATE OR REPLACE FUNCTION cst.fn_obligation_cover(p_tenant uuid)
 RETURNS TABLE(declaration_id uuid, currency text, needed numeric, covered numeric, other_currency boolean)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select d.id, d.tax_currency, o.needed, coalesce(g.covered, 0), coalesce(g.other, false)
  from (select l.declaration_id, sum(y.suspended + y.deferred) as needed from cst.fn_obligations(p_tenant) y join cst.declaration_line l on l.id = y.line_id group by 1) o join cst.declaration d on d.id = o.declaration_id
  left join lateral (select sum(case m.kind when 'USE' then m.amount else -m.amount end) filter (where q.currency = d.tax_currency) as covered, bool_or(q.currency <> d.tax_currency) as other
    from cst.guarantee_move m join cst.guarantee q on q.id = m.guarantee_id join cst.fn_guarantees(p_tenant) f on f.id = q.id
    where m.declaration_id = d.id and m.kind in ('USE', 'RELEASE', 'CLAIM') and coalesce(f.last_day, current_date) >= current_date and not exists (select 1 from cst.guarantee_move r where r.reverses_id = m.id)) g on true
  where o.needed > 0 or g.covered > 0
$function$;
CREATE OR REPLACE FUNCTION public.fn_tad_report(p_from date, p_to date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := public.current_tenant_id(); v_co text;
begin
  perform public.fn_need_module('TAD');
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not public.fn_is_manager() then raise exception 'This page is for the Logistics Manager and admins.' using errcode = '42501'; end if;
  if p_from is null or p_to is null or p_from > p_to then raise exception 'The first day has to be before the last day'; end if;
  if p_to > current_date then raise exception 'The last day cannot be in the future'; end if;
  v_co := core.tenant_org(v_t);
  return (
    with lots as (
      select m.*, g.description, g.base_uom as uom, x.declaration_no, x.currency, round(x.unit_taxes * m.book, 2) as suspended, round(x.unit_value * m.book, 2) as value, b.deadline
      from cst.fn_custody_ledger(v_t, 'TEMPORARY_ADMISSION', p_from, p_to) m
      join cst.fn_lot_taxes(v_t) x on x.item_code = m.item_code and x.lot_no = m.lot_no
      left join goods_services.goods_services g on g.organization_uid = v_co and g.item_code = m.item_code
      left join goods_services.custody_balance b on b.organization_uid = v_co and b.item_code = m.item_code and b.lot_no = m.lot_no),
    -- the guarantees as they stood on the last day: those for temporary admission, and of the others what was used for such an import
    moves as (
      select m.* from cst.guarantee_move m where m.tenant_id = v_t and m.moved_on <= p_to and not exists (select 1 from cst.guarantee_move r where r.reverses_id = m.id)),
    guarantees as (
      select g.guarantee_no, g.issuer, g.scheme, g.currency, cst.fn_guarantee_worth(g.id, p_to) as amount,
        coalesce((select m.new_expiry from moves m where m.guarantee_id = g.id and m.kind = 'EXTEND' order by m.id desc limit 1), g.expires_on) as last_day,
        coalesce((select sum(case m.kind when 'USE' then m.amount else -m.amount end) from moves m left join cst.declaration d on d.id = m.declaration_id
          where m.guarantee_id = g.id and m.kind in ('USE', 'RELEASE', 'CLAIM') and (g.scheme = 'TAD' or d.regime = 'TEMP_ADMISSION')), 0) as used
      from cst.guarantee g where g.tenant_id = v_t and g.issued_on <= p_to),
    shown as (select g.*, coalesce(g.last_day < p_to, false) as expired from guarantees g where g.scheme = 'TAD' or g.used <> 0),
    sums as (
      select k.currency, coalesce((select sum(l.suspended) from lots l where l.currency = k.currency), 0) as suspended,
        (select count(*) from lots l where l.currency = k.currency and l.book > 0 and l.suspended is null) as unknown,
        coalesce((select sum(s.used) from shown s where s.currency = k.currency and not s.expired), 0) as covered,
        coalesce((select sum(s.used) from shown s where s.currency = k.currency and s.expired), 0) as expired
      from (select l.currency from lots l union select s.currency from shown s) k)
    select jsonb_build_object('from', p_from, 'to', p_to,
      'lots', coalesce((select jsonb_agg(to_jsonb(l) order by l.declaration_no, l.item_code, l.lot_no) from lots l), '[]'),
      'guarantees', coalesce((select jsonb_agg(to_jsonb(s) order by s.guarantee_no) from shown s), '[]'),
      'money', coalesce((select jsonb_agg(to_jsonb(s) || jsonb_build_object('uncovered', greatest(s.suspended - s.covered, 0)) order by s.currency) from sums s), '[]')));
end $function$;
CREATE OR REPLACE FUNCTION cst.fn_tower_money(p_tenant uuid)
 RETURNS TABLE(area text, kind text, currency text, amount numeric, unknown bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with o as (select x.*, d.tax_currency as cur, d.regime from cst.fn_obligations(p_tenant) x join cst.declaration_line l on l.id = x.line_id join cst.declaration d on d.id = l.declaration_id),
    c as (select k.module, k.status, k.currency as cur, m.*, cst.fn_claim_recognised(k.id) as recognised from cst.claim k cross join lateral cst.fn_claim_money(k.id) m where k.tenant_id = p_tenant and k.status <> 'CANCELLED'),
    s as (select x.internal, x.customs, x.currency as cur, y.* from cst.settlement x cross join lateral cst.fn_settlement_sums(x.id) y where x.tenant_id = p_tenant and x.internal <> 'WITHDRAWN'),
    a as (select x.status, x.currency as cur, p.amount, p.accounting, x.id from cst.cost_adjustment x join cst.cost_adjustment_part p on p.adjustment_id = x.id where x.tenant_id = p_tenant and x.status not in ('DRAFT', 'REVIEWED', 'WITHDRAWN')),
    al as (select x.currency as cur, k.* from cst.cost_adjustment x join cst.cost_adjustment_lot k on k.adjustment_id = x.id where x.tenant_id = p_tenant and x.status not in ('DRAFT', 'REVIEWED', 'WITHDRAWN')),
    g as (select x.currency as cur, x.amount, f.used, f.last_day from cst.guarantee x join cst.fn_guarantees(p_tenant) f on f.id = x.id where x.ended_on is null)
  select 'OBLIGATIONS', 'PAID_DUTY', o.cur, sum(o.paid), count(*) filter (where o.paid is null) from o where o.component = 'DUTY' group by o.cur
  union all select 'OBLIGATIONS', 'PAID_VAT', o.cur, sum(o.paid), count(*) filter (where o.paid is null) from o where o.component = 'VAT' group by o.cur
  union all select 'OBLIGATIONS', 'SUSPENDED_DUTY', o.cur, sum(o.suspended), count(*) filter (where o.suspended is null) from o where o.component = 'DUTY' group by o.cur
  union all select 'OBLIGATIONS', 'SUSPENDED_VAT', o.cur, sum(o.suspended), count(*) filter (where o.suspended is null) from o where o.component = 'VAT' group by o.cur
  union all select 'OBLIGATIONS', 'OUTSTANDING', o.cur, sum(o.payable), count(*) filter (where o.payable is null) from o group by o.cur
  union all select 'GUARANTEES', 'FACILITIES', g.cur, sum(g.amount), 0 from g where coalesce(g.last_day, current_date) >= current_date group by g.cur
  union all select 'GUARANTEES', 'IN_USE', g.cur, sum(g.used), 0 from g group by g.cur
  union all select 'GUARANTEES', 'FREE', g.cur, sum(greatest(g.amount - g.used, 0)), 0 from g where coalesce(g.last_day, current_date) >= current_date group by g.cur
  union all select 'GUARANTEES', 'UNSECURED', v.currency, sum(greatest(0, v.needed - v.covered)), count(*) filter (where v.needed is null) from cst.fn_obligation_cover(p_tenant) v group by v.currency
  union all select 'RECOVERY', 'DRW_ENTITLED', d.tax_currency, sum(b.entitled), count(*) filter (where b.refund_pct is null) from cst.fn_drawback(p_tenant) b join cst.declaration_line l on l.id = b.line_id join cst.declaration d on d.id = l.declaration_id where public.fn_module_on(p_tenant, 'DRW') group by d.tax_currency
  union all select 'RECOVERY', 'DRW_OPEN', c.cur, sum(c.approved - c.received - c.written_off), 0 from c where c.module = 'DRW' group by c.cur
  union all select 'RECOVERY', 'DRW_RECEIVED', c.cur, sum(c.received), 0 from c where c.module = 'DRW' group by c.cur
  union all select 'RECOVERY', 'FNL_CLAIMED', c.cur, sum(c.claimed), 0 from c where c.module = 'FNL' and c.status not in ('DRAFT', 'REVIEW', 'READY') group by c.cur
  union all select 'RECOVERY', 'FNL_RECEIVED', c.cur, sum(c.received), 0 from c where c.module = 'FNL' group by c.cur
  union all select 'SETTLEMENTS', 'ESTIMATED_DUTY', s.cur, sum(s.amount), count(*) filter (where s.amount is null) from s where s.code in ('DUTY_PRINCIPAL_DUE', 'OTHER_DUTY_ADJUSTMENT') and not s.assessed group by s.cur
  union all select 'SETTLEMENTS', 'MONTHLY_CHARGE', s.cur, sum(s.amount), count(*) filter (where s.amount is null) from s where s.code = 'ADDITIONAL_CUSTOMS_CHARGE' group by s.cur
  union all select 'SETTLEMENTS', 'VAT_ON_CHARGE', s.cur, sum(s.amount), count(*) filter (where s.amount is null) from s where s.code = 'VAT_ON_ADDITIONAL_CUSTOMS_CHARGE' group by s.cur
  union all select 'SETTLEMENTS', 'ASSESSED', s.cur, sum(s.amount), 0 from s where s.assessed group by s.cur
  union all select 'SETTLEMENTS', 'PAID', s.cur, sum(s.paid), 0 from s group by s.cur
  union all select 'SETTLEMENTS', 'TO_PAY', s.cur, sum(s.amount - s.paid), count(*) filter (where s.amount is null) from s where s.customs <> 'CLOSED' group by s.cur
  union all select 'LANDED_COST', 'FIRST_COST', y.cur, sum(y.total), count(*) filter (where y.total is null) from (select distinct on (al.item_code, al.lot_no) al.cur, (al.original ->> 'total')::numeric as total from al order by al.item_code, al.lot_no, al.adjustment_id) y where public.fn_module_on(p_tenant, 'LCM') group by y.cur
  union all select 'LANDED_COST', 'ADDED_TO_COST', al.cur, sum(al.capitalised), 0 from al where public.fn_module_on(p_tenant, 'LCM') group by al.cur
  union all select 'LANDED_COST', 'IN_STOCK', al.cur, sum(coalesce((al.places ->> 'RAW')::numeric, 0) + coalesce((al.places ->> 'WIP')::numeric, 0) + coalesce((al.places ->> 'PRODUCTS')::numeric, 0)), 0 from al where public.fn_module_on(p_tenant, 'LCM') group by al.cur
  union all select 'LANDED_COST', 'EXPENSE', a.cur, sum(a.amount), 0 from a where a.accounting = 'EXPENSE' and public.fn_module_on(p_tenant, 'LCM') group by a.cur
  union all select 'SUPPORT', x.kind, c.cur, sum(x.amount), 0 from c cross join lateral (values
      ('EDF_ESTIMATED', case when c.status in ('DRAFT', 'REVIEW') then c.claimed end), ('EDF_READY', case when c.status = 'READY' then c.claimed end), ('EDF_SUBMITTED', case when c.status not in ('DRAFT', 'REVIEW', 'READY') then c.claimed end), ('EDF_APPROVED', c.approved), ('EDF_REFUSED', c.rejected),
      ('EDF_RECOGNISED', c.recognised), ('EDF_RECEIVED', c.received), ('EDF_OUTSTANDING', c.approved - c.received - c.written_off)) x (kind, amount) where c.module = 'EDF' and x.amount is not null and public.fn_module_on(p_tenant, 'EDF') group by x.kind, c.cur
$function$;
CREATE OR REPLACE FUNCTION public.fn_rcv_home()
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
  return jsonb_build_object(
    'on', jsonb_build_object('CST', public.fn_module_on(v_t, 'CST'), 'DRW', public.fn_module_on(v_t, 'DRW'), 'EDF', public.fn_module_on(v_t, 'EDF'), 'FNL', public.fn_module_on(v_t, 'FNL')),
    'two_people', coalesce((select s.two_people from cst.compliance_setting s where s.tenant_id = v_t), true),
    'notice_days', coalesce((select to_jsonb(s.notice_days) from cst.compliance_setting s where s.tenant_id = v_t), '[30, 7, 1]'), 'organization', v_t, 'me', auth.uid(), 'is_admin', public.is_platform_admin(),
    'guarantees', coalesce((select jsonb_agg(to_jsonb(g) - 'tenant_id' - 'created_by' - 'created_at' - 'updated_at' || jsonb_build_object('last_day', x.last_day, 'used', x.used, 'replaced_with', (select q.guarantee_no from cst.guarantee q where q.id = g.replaced_by), 'papers', cst.fn_papers(g.id),
        'moves', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'kind', m.kind, 'amount', m.amount, 'new_expiry', m.new_expiry, 'moved_on', m.moved_on, 'reference', m.reference, 'note', m.note,
            'declaration_id', m.declaration_id, 'declaration_no', d.declaration_no, 'reverses_id', m.reverses_id, 'component', m.component, 'change', m.change, 'other', (select q.guarantee_no from cst.guarantee q where q.id = m.other_id), 'reversed', exists (select 1 from cst.guarantee_move r where r.reverses_id = m.id)) order by m.id desc)
          from cst.guarantee_move m left join cst.declaration d on d.id = m.declaration_id where m.guarantee_id = g.id), '[]'))
      order by x.last_day nulls last, g.guarantee_no) from cst.guarantee g join cst.fn_guarantees(v_t) x on x.id = g.id), '[]'),
    'claims', coalesce((select jsonb_agg(to_jsonb(c) - 'tenant_id' - 'created_at' - 'updated_at' || to_jsonb(m) || jsonb_build_object('recognised', cst.fn_claim_recognised(c.id),
        'lines', coalesce((select jsonb_agg(jsonb_build_object('declaration_line_id', l.declaration_line_id, 'basis', l.basis, 'rate_pct', l.rate_pct, 'addition', l.addition, 'deduction', l.deduction, 'adjust_rule', l.adjust_rule, 'amount', l.amount,
            'declaration_no', d.declaration_no, 'line_no', dl.line_no, 'item_code', dl.item_code, 'description', dl.description) order by d.declaration_no, dl.line_no)
          from cst.claim_line l join cst.declaration_line dl on dl.id = l.declaration_line_id join cst.declaration d on d.id = dl.declaration_id where l.claim_id = c.id), '[]'),
        'files', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'kind', f.kind, 'file_name', f.file_name, 'storage_path', f.storage_path, 'size_bytes', f.size_bytes, 'added_on', f.created_at::date,
            'by', (select u.full_name from public.users u where u.id = f.created_by), 'removed_why', f.removed_why) order by f.id) from cst.claim_file f where f.claim_id = c.id), '[]'),
        'events', coalesce((select jsonb_agg(to_jsonb(e) - 'tenant_id' - 'claim_id' - 'created_by' || jsonb_build_object('by', (select u.full_name from public.users u where u.id = e.created_by),
            'reversed', exists (select 1 from cst.claim_event r where r.reverses_id = e.id)) order by e.id desc) from cst.claim_event e where e.claim_id = c.id), '[]'))
      order by c.created_at desc) from cst.claim c cross join lateral cst.fn_claim_money(c.id) m where c.tenant_id = v_t), '[]'),
    'programmes', cst.fn_programmes(), 'deadlines', coalesce((select jsonb_agg(jsonb_build_object('kind', x.kind, 'what', x.what, 'due', x.due, 'days_left', x.due - current_date,
        'told_on', (select max(n.told_at)::date from cst.last_day_notice n where n.tenant_id = v_t and n.kind = x.kind and n.what = x.what and n.due = x.due)) order by x.due, x.kind, x.what) from (
        select y.kind, y.what, y.due from cst.fn_last_days(v_t) y
        union all select 'SOURCE', s.regulation || coalesce(' · ' || s.article, ''), s.review_on from cst.reg_source s where s.review_on is not null and public.is_platform_admin()) x), '[]'),
    'money', coalesce((select jsonb_agg(to_jsonb(y) order by y.currency) from (
        select k.currency, coalesce(max(s.amount), 0) as suspended, coalesce(max(s.unknown), 0) as suspended_unknown,
          coalesce(max(g.total), 0) as guaranteed, coalesce(max(g.used), 0) as guarantee_used, coalesce(max(g.expired), 0) as guarantee_expired,
          coalesce(max(w.paid), 0) as duty_paid, coalesce(max(w.entitled), 0) as duty_back, coalesce(max(w.home_back), 0) as home_back, coalesce(max(c.asked_home), 0) as home_claimed,
          coalesce(max(c.draft), 0) as not_sent, coalesce(max(c.pending), 0) as pending, coalesce(max(c.outstanding), 0) as outstanding, coalesce(max(c.received), 0) as received,
          coalesce(max(c.refused), 0) as refused, coalesce(max(c.asked_duty), 0) as duty_claimed
        from (select n.currency from cst.fn_suspended(v_t) n union select g.currency from cst.guarantee g where g.tenant_id = v_t union select c.currency from cst.claim c where c.tenant_id = v_t
              union select d.tax_currency from cst.declaration d where d.tenant_id = v_t and d.paid_at is not null) k
        left join cst.fn_suspended(v_t) s on s.currency = k.currency
        left join (select g.currency, sum(g.amount) filter (where coalesce(x.last_day, current_date) >= current_date) as total, sum(x.used) as used, sum(x.used) filter (where x.last_day < current_date) as expired
          from cst.guarantee g join cst.fn_guarantees(v_t) x on x.id = g.id where g.ended_on is null group by g.currency) g on g.currency = k.currency
        left join (select d.tax_currency as currency, sum(b.paid) as paid, sum(b.entitled) filter (where b.module = 'DRW') as entitled, sum(b.entitled) filter (where b.module = 'FNL') as home_back
          from (select 'DRW' as module, z.* from cst.fn_drawback(v_t) z union all select 'FNL', h.* from cst.fn_home_refund(v_t) h) b join cst.declaration_line l on l.id = b.line_id join cst.declaration d on d.id = l.declaration_id group by 1) w on w.currency = k.currency
        left join (select c.currency, sum(m.claimed) filter (where c.status in ('DRAFT', 'REVIEW', 'READY')) as draft,
            sum(m.claimed - m.approved - m.rejected) filter (where c.status not in ('DRAFT', 'REVIEW', 'READY')) as pending, sum(m.approved - m.received - m.written_off) as outstanding, sum(m.received) as received,
            sum(m.rejected) as refused, sum(m.claimed) filter (where c.module = 'DRW' and c.status <> 'REJECTED') as asked_duty, sum(m.claimed) filter (where c.module = 'FNL' and c.status <> 'REJECTED') as asked_home
          from cst.claim c cross join lateral cst.fn_claim_money(c.id) m where c.tenant_id = v_t and c.status <> 'CANCELLED' group by c.currency) c on c.currency = k.currency
        group by k.currency) y), '[]'),
    'sources', coalesce((select jsonb_agg(to_jsonb(s) - 'created_at' - 'updated_at' - 'verified_by' order by s.module, s.regulation, s.article) from cst.reg_source s), '[]'));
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
      when 'GUARANTEE' then exists (select 1 from cst.guarantee n where n.id = v_of and n.tenant_id = v_t)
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
alter table cst.paper drop constraint paper_about_check, add constraint paper_about_check check (about in ('NORM', 'IDA_LICENCE', 'IDA_NEED', 'IDA_CONTENT', 'REGIME_MOVE', 'YEARLY_REPORT', 'SETTLEMENT', 'COST_ADJUSTMENT', 'EXPOSURE_ANSWER', 'GUARANTEE'));

-- a message can be missing its people: who sends it has to know
drop function cst.fn_tell(uuid, uuid[], text, text, text);
create function cst.fn_tell(p_tenant uuid, p_users uuid[], p_title text, p_message text, p_page text) returns uuid[] language plpgsql set search_path = '' as $$
declare v_users uuid[];
begin
  select array_agg(u.id) into v_users from public.users u where u.id = any (p_users) and u.is_active and u.removed_at is null;
  if v_users is null then select array_agg(u.id) into v_users from public.users u where u.is_active and u.removed_at is null and (u.tenant_id = p_tenant and u.portal_role in ('logistics_manager', 'stakeholder_admin')
      or u.portal_role = 'logistics_director' and exists (select 1 from public.director_organizations d where d.user_id = u.id and d.tenant_id = p_tenant and d.ended_at is null)); end if;
  -- a message to nobody would be read by everyone
  if v_users is not null then insert into public.workflow_notifications (tenant_id, title, message, user_ids, link_page) values (p_tenant, p_title, p_message, v_users, p_page); end if;
  return coalesce(v_users, '{}');
end $$;
revoke all on function cst.fn_tell(uuid, uuid[], text, text, text) from public, anon, authenticated;

/** Tells Finance about one adjustment and keeps that it was told, or why not */
create function cst.fn_finance_tell(p_id uuid, p_kind text) returns void language plpgsql set search_path = '' as $$
declare a cst.cost_adjustment; v_people uuid[] := '{}'; v_error text;
begin
  select * into a from cst.cost_adjustment where id = p_id for update;
  begin
    v_people := cst.fn_tell(a.tenant_id, case when p_kind = 'ESCALATION' then '{}'::uuid[] else array[a.finance_person] end, case p_kind when 'FIRST' then 'A change of the landed cost waits for Finance' when 'REMINDER' then 'Finance has not answered yet' else 'Finance did not answer: a manager has to act' end,
      concat_ws(' · ', a.adjustment_no, a.reference, a.answer_by), '/customs/cost-adjustments');
    if cardinality(v_people) = 0 then v_error := 'Nobody can be told: no person of Finance and no manager is active'; end if;
  exception when others then v_people := '{}'; v_error := left(sqlerrm, 1000);
  end;
  insert into cst.finance_notice (tenant_id, adjustment_id, nr, kind, people, error) select a.tenant_id, a.id, coalesce(max(n.nr), 0) + 1, p_kind, v_people, v_error from cst.finance_notice n where n.adjustment_id = a.id;
end $$;
revoke all on function cst.fn_finance_tell(uuid, text) from public, anon, authenticated;

/** Every day: a failed message is tried again, after 2 days Finance is reminded, after 2 reminders the managers are told once */
create function cst.fn_finance_follow() returns integer language plpgsql security definer set search_path = '' as $$
declare a record; v_sent integer := 0;
begin
  for a in
    select x.id, n.last_at, n.failed, n.told, n.up from cst.cost_adjustment x
      cross join lateral (select max(q.sent_at) as last_at, count(*) filter (where q.error is null) as told, coalesce(bool_or(q.kind = 'ESCALATION' and q.error is null), false) as up,
        coalesce((array_agg(q.error is not null order by q.nr desc))[1], true) as failed from cst.finance_notice q where q.adjustment_id = x.id) n
    where (x.status = 'APPROVED' or x.status = 'NOTIFIED' and x.answer_by < current_date) and public.fn_module_on(x.tenant_id, 'LCM') order by x.created_at, x.id
  loop
    continue when a.up or a.last_at::date = current_date or not a.failed and a.last_at::date > current_date - 2;
    perform cst.fn_finance_tell(a.id, case when a.told = 0 then 'FIRST' when a.told < 3 then 'REMINDER' else 'ESCALATION' end);
    v_sent := v_sent + 1;
  end loop;
  return v_sent;
end $$;
revoke all on function cst.fn_finance_follow() from public, anon, authenticated;

/** What an entry of the books has to show for an adjustment: all its amounts but those Finance only takes note of */
create function cst.fn_adjustment_books(p_id uuid) returns numeric language sql stable set search_path = '' as $$
  select coalesce(sum(abs(p.amount)), 0) from cst.cost_adjustment_part p where p.adjustment_id = p_id and p.accounting <> 'MEMO'
$$;

/** Reads entries of the accounting program. Rows of one number are one entry; an entry that is known already is counted, one that changed is refused. */
create function public.fn_books_import(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_t uuid; e record; b cst.books_entry; v_new integer := 0; v_known integer := 0; v_file uuid; n integer;
begin
  perform public.fn_need_module('LCM');
  v_t := cst.fn_lcm_tenant();
  if nullif(trim(p ->> 'file_name'), '') is null then raise exception 'The file has no name'; end if;
  if jsonb_typeof(p -> 'rows') is distinct from 'array' or jsonb_array_length(p -> 'rows') = 0 then raise exception 'The file has no entries'; end if;
  if jsonb_array_length(p -> 'rows') > 5000 then raise exception 'A file can have up to 5000 rows. Divide it.'; end if;
  select x.ord into n from jsonb_array_elements(p -> 'rows') with ordinality x (r, ord)
    where nullif(trim(r ->> 'entry_no'), '') is null or length(trim(r ->> 'entry_no')) > 200 or not pg_input_is_valid(coalesce(r ->> 'day', ''), 'date') or coalesce(upper(trim(r ->> 'currency')), '') !~ '^[A-Z]{3}$' or nullif(trim(r ->> 'account'), '') is null
      or not pg_input_is_valid(coalesce(nullif(r ->> 'debit', ''), '0'), 'numeric(18,2)') or not pg_input_is_valid(coalesce(nullif(r ->> 'credit', ''), '0'), 'numeric(18,2)') limit 1;
  if n is not null then raise exception 'Row %: an entry needs its number, day, account, currency, and debit or credit as a number', n; end if;
  select jsonb_array_length(p -> 'rows') into n;
  insert into cst.books_file (tenant_id, file_name, entries, known) select v_t, left(trim(p ->> 'file_name'), 255), count(distinct upper(trim(r ->> 'entry_no'))),
      count(distinct upper(trim(r ->> 'entry_no'))) filter (where exists (select 1 from cst.books_entry k where k.tenant_id = v_t and upper(k.entry_no) = upper(trim(r ->> 'entry_no')))) from jsonb_array_elements(p -> 'rows') r returning id into v_file;
  for e in
    select min(trim(r ->> 'entry_no')) as entry_no, min((r ->> 'day')::date) as day, min(upper(trim(r ->> 'currency'))) as currency, count(distinct (r ->> 'day')::date) + count(distinct upper(trim(r ->> 'currency'))) as heads,
      sum(coalesce(nullif(r ->> 'debit', '')::numeric(18,2), 0)) as debit, sum(coalesce(nullif(r ->> 'credit', '')::numeric(18,2), 0)) as credit, min(least(coalesce(nullif(r ->> 'debit', '')::numeric, 0), coalesce(nullif(r ->> 'credit', '')::numeric, 0))) as lowest,
      jsonb_agg(jsonb_build_object('account', trim(r ->> 'account'), 'debit', coalesce(nullif(r ->> 'debit', '')::numeric(18,2), 0), 'credit', coalesce(nullif(r ->> 'credit', '')::numeric(18,2), 0), 'text', left(trim(coalesce(r ->> 'text', '')), 500)) order by ord) as lines
    from jsonb_array_elements(p -> 'rows') with ordinality x (r, ord) group by upper(trim(r ->> 'entry_no')) order by 1
  loop
    if e.heads > 2 then raise exception 'Entry %: all its rows need the same day and currency', e.entry_no; end if;
    if e.lowest < 0 then raise exception 'Entry %: debit and credit cannot be below 0', e.entry_no; end if;
    if e.debit <> e.credit or e.debit = 0 then raise exception 'Entry %: debit is % and credit is %, they have to be equal and above 0', e.entry_no, e.debit, e.credit; end if;
    select * into b from cst.books_entry k where k.tenant_id = v_t and upper(k.entry_no) = upper(e.entry_no);
    if b.id is null then
      insert into cst.books_entry (tenant_id, file_id, entry_no, booked_on, currency, total, lines) values (v_t, v_file, e.entry_no, e.day, e.currency, e.debit, e.lines);
      v_new := v_new + 1;
    elsif (b.booked_on, b.currency, b.total, b.lines) is distinct from (e.day, e.currency, e.debit, e.lines) then
      raise exception 'Entry % was read in before with other amounts, accounts or another day. A change in the books needs an entry of its own.', e.entry_no;
    else v_known := v_known + 1; end if;
  end loop;
  return jsonb_build_object('entries', v_new, 'known', v_known);
end $$;

CREATE OR REPLACE FUNCTION public.fn_lca_step(p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid; a cst.cost_adjustment; act text := p ->> 'action'; v_day date := coalesce(cst.fn_day(p ->> 'day'), current_date); v_ref text := nullif(trim(p ->> 'reference'), ''); v_note text := nullif(trim(p ->> 'note'), ''); v_what text; b cst.books_entry; v_total numeric;
begin
  perform public.fn_need_module('LCM');
  v_t := cst.fn_lcm_tenant();
  select * into a from cst.cost_adjustment where id = nullif(p ->> 'id', '')::uuid and tenant_id = v_t for update;
  if a.id is null then raise exception 'Adjustment not found'; end if;
  if act in ('BACK', 'WITHDRAWN', 'DISPUTED') and v_note is null then raise exception 'Enter the reason'; end if;
  if act = 'REVIEWED' and a.status = 'DRAFT' then
    if a.reverses_id is null then perform cst.fn_adjustment_build(a.id); end if;
    update cst.cost_adjustment set status = act, reviewed_by = auth.uid(), updated_at = now() where id = a.id;
  elsif act = 'BACK' and a.status = 'REVIEWED' then
    update cst.cost_adjustment set status = 'DRAFT', reviewed_by = null, updated_at = now() where id = a.id;
  elsif act = 'WITHDRAWN' and a.status in ('DRAFT', 'REVIEWED') then
    update cst.cost_adjustment set status = act, updated_at = now() where id = a.id;
  elsif act = 'APPROVED' and a.status = 'REVIEWED' then
    perform cst.fn_two_people(v_t, coalesce(a.prepared_by, a.reviewed_by));
    if exists (select 1 from cst.cost_adjustment_part x where x.adjustment_id = a.id and x.accounting is null) then raise exception 'Finance has not set the treatment of every amount yet. Set it on the page CUSTOMS OBLIGATIONS, then send this back to draft.'; end if;
    select string_agg(k.lot_no, ', ') into v_what from cst.cost_adjustment_lot k where k.adjustment_id = a.id and k.base_total is null;
    if v_what is not null then raise exception 'The landed cost of lot % is not known yet', v_what; end if;
    if cst.fn_day_closed(v_t, a.booked_on) then raise exception 'The period of % is closed. Choose a day in an open period.', a.booked_on; end if;
    if a.reverses_id is null and a.settlement_id is not null and exists (select 1 from cst.fn_to_adjust(a.settlement_id) x full join (select y.code, y.amount from cst.cost_adjustment_part y where y.adjustment_id = a.id) q on q.code = x.code where coalesce(x.amount, 0) <> coalesce(q.amount, 0)) then
      raise exception 'The assessment has changed since this was prepared. Send it back to draft and save it again.'; end if;
    update cst.cost_adjustment set status = act, approved_by = auth.uid(), approved_at = now(), updated_at = now() where id = a.id;
  elsif act = 'DISPUTED' and a.status in ('NOTIFIED', 'ACKNOWLEDGED', 'TREATED') then
    update cst.cost_adjustment set status = act, updated_at = now() where id = a.id;
  elsif act = cst.fn_adjustment_next(a.status) then
    if act = 'NOTIFIED' and a.finance_person is null and v_ref is null then raise exception 'Enter how Finance was informed: the number of the letter or message'; end if;
    -- the person of Finance who opens it here is the evidence; for all others the letter or message is
    if act = 'NOTIFIED' and v_ref is null and a.finance_person is distinct from auth.uid() then raise exception 'Finance counts as informed when its person opens this, or with the number of the letter or message'; end if;
    if act in ('ACKNOWLEDGED', 'TREATED') and a.finance_person is distinct from auth.uid() and v_ref is null then raise exception 'Only the person of Finance confirms this here. Otherwise enter the number of the letter or message.' using errcode = '42501'; end if;
    if act = 'RECONCILED' then
      -- the number that somebody typed proves nothing: the file of the accounting program has to show the entry with the same amount
      select e.reference into v_ref from cst.cost_adjustment_event e where e.adjustment_id = a.id and e.action = 'POSTED' order by e.id desc limit 1;
      v_total := cst.fn_adjustment_books(a.id);
      select * into b from cst.books_entry k where k.tenant_id = v_t and upper(k.entry_no) = upper(v_ref);
      if v_total > 0 and b.id is null then raise exception 'Entry % is not in a file of the accounting program yet. Read the file in first.', v_ref; end if;
      if v_total > 0 and (b.currency <> a.currency or b.total <> v_total) then raise exception 'Entry % shows % in the books, but this adjustment has %', v_ref, b.total || ' ' || b.currency, v_total || ' ' || a.currency; end if;
    end if;
    if act in ('POSTED', 'RECONCILED') and v_ref is null then raise exception 'Enter the number of the entry in the books'; end if;
    if act = 'POSTED' and exists (select 1 from cst.cost_adjustment_event e where e.tenant_id = v_t and e.action = 'POSTED' and upper(e.reference) = upper(v_ref)) then raise exception 'This entry in the books belongs to another adjustment'; end if;
    update cst.cost_adjustment set status = act, updated_at = now() where id = a.id;
  else raise exception 'This step does not fit the adjustment as it is now'; end if;
  perform cst.fn_adjustment_note(a.id, act, v_day, v_ref, v_note);
  -- the message tells Finance; that Finance knows it is only written down when its person opens it
  if act = 'APPROVED' then perform cst.fn_finance_tell(a.id, 'FIRST'); end if;
end $function$;
CREATE OR REPLACE FUNCTION cst.fn_adjustment_view(p_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select to_jsonb(a) - 'tenant_id' - 'created_at' - 'updated_at' - 'prepared_by' - 'reviewed_by' - 'approved_by' - 'approved_at' || jsonb_build_object('mine', a.prepared_by = auth.uid(), 'to_me', a.finance_person = auth.uid(), 'approved_on', a.approved_at::date,
    'prepared', (select u.full_name from public.users u where u.id = a.prepared_by), 'reviewer', (select u.full_name from public.users u where u.id = a.reviewed_by), 'approver', (select u.full_name from public.users u where u.id = a.approved_by), 'finance', (select u.full_name from public.users u where u.id = a.finance_person),
    'reverses', (select b.adjustment_no from cst.cost_adjustment b where b.id = a.reverses_id), 'reversed_by', (select b.adjustment_no from cst.cost_adjustment b where b.reverses_id = a.id and b.status <> 'WITHDRAWN'),
    'organization', o.legal_name_en, 'year', (select y.code from cst.fiscal_year y where y.tenant_id = a.tenant_id and a.booked_on between y.starts_on and y.ends_on), 'declaration_no', d.declaration_no, 'line_no', l.line_no, 'registered_on', d.lodged_at::date, 'regime', d.regime, 'hs_code', l.hs_code, 'description', l.description, 'imported', l.quantity, 'import_uom', l.uom,
    'customs_value', l.customs_value, 'value_currency', d.currency, 'fx_rate', case when d.currency = d.tax_currency then 1 else d.fx_rate end, 'pof', (select u.unl_name from md.unl u where u.unl_code = d.customs_office), 'pod', (select u.unl_name from md.unl u where u.unl_code = d.discharge_place),
    'invoices', (select string_agg(distinct v.invoice_no, ', ') from cst.declaration_line_invoice i join ops.v_invoice_line_pick v on v.id = i.invoice_line_id where i.declaration_line_id = l.id), 'shipment', (select h.reference from public.shipments h where h.id = d.shipment_id),
    'duty', (select max(b.assessed) from cst.fn_obligations(a.tenant_id) b where b.line_id = l.id and b.component = 'DUTY'), 'vat', (select max(b.assessed) from cst.fn_obligations(a.tenant_id) b where b.line_id = l.id and b.component = 'VAT'),
    'settlement', (select jsonb_build_object('settlement_no', s.settlement_no, 'cause', s.cause, 'qty', s.qty, 'uom', s.uom, 'assessment_no', s.assessment_no, 'calc', cst.fn_settlement_calc(s.id), 'paid', cst.fn_settlement_paid(s.id),
        'used', (select jsonb_build_object('accepted', sum(y.accepted), 'actual', sum(y.actual), 'excess', sum(y.excess), 'norms', (select string_agg(distinct n.document_no, ', ') from cst.yearly_line w join cst.norm n on n.id = any (w.norm_ids) where w.report_id = s.report_id and w.line_id = s.line_id and w.product is not distinct from s.product))
          from cst.yearly_line y where y.report_id = s.report_id and y.line_id = s.line_id and y.product is not distinct from s.product)) from cst.settlement s where s.id = a.settlement_id),
    'parts', coalesce((select jsonb_agg(to_jsonb(p) - 'tenant_id' - 'adjustment_id' order by p.code) from cst.cost_adjustment_part p where p.adjustment_id = a.id), '[]'),
    'lots', coalesce((select jsonb_agg(to_jsonb(k) - 'tenant_id' - 'adjustment_id' || jsonb_build_object('name', g.description, 'supplier', (select coalesce(c.trade_name_en, c.legal_name_en) from core.organizations c where c.org_uid = z.partner_uid), 'order_ref', (select w.order_ref from goods_services.lot_packing w where w.organization_uid = z.organization_uid and w.item_code = z.item_code and w.lot_no = z.lot_no)) order by k.item_code, k.lot_no)
      from cst.cost_adjustment_lot k join goods_services.lot z on z.organization_uid = o.org_uid and z.item_code = k.item_code and z.lot_no = k.lot_no join goods_services.goods_services g on g.organization_uid = z.organization_uid and g.item_code = z.item_code where k.adjustment_id = a.id), '[]'),
    'events', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'action', e.action, 'happened_on', e.happened_on, 'reference', e.reference, 'note', e.note, 'by', (select u.full_name from public.users u where u.id = e.created_by)) order by e.id desc) from cst.cost_adjustment_event e where e.adjustment_id = a.id), '[]'),
    'notices', coalesce((select jsonb_agg(jsonb_build_object('nr', n.nr, 'kind', n.kind, 'sent_on', n.sent_at::date, 'error', n.error, 'people', (select string_agg(u.full_name, ', ' order by u.full_name) from public.users u where u.id = any (n.people))) order by n.nr desc) from cst.finance_notice n where n.adjustment_id = a.id), '[]'),
    'books_total', cst.fn_adjustment_books(a.id),
    'books', (select jsonb_build_object('entry_no', k.entry_no, 'booked_on', k.booked_on, 'currency', k.currency, 'total', k.total) from cst.books_entry k where k.tenant_id = a.tenant_id and upper(k.entry_no) = upper((select e.reference from cst.cost_adjustment_event e where e.adjustment_id = a.id and e.action = 'POSTED' order by e.id desc limit 1))),
    'papers', cst.fn_papers(a.id))
  from cst.cost_adjustment a join core.organizations o on o.organization_id = a.tenant_id join cst.declaration_line l on l.id = a.line_id join cst.declaration d on d.id = l.declaration_id where a.id = p_id
$function$;
CREATE OR REPLACE FUNCTION public.fn_lca_home()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid; v_org text;
begin
  perform public.fn_need_module('LCM');
  v_t := cst.fn_lcm_tenant(); v_org := core.tenant_org(v_t);
  return jsonb_build_object('organization', v_t, 'currency', cst.fn_base_currency(v_org),
    'people', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'name', u.full_name) order by u.full_name) from public.users u where u.tenant_id = v_t and coalesce(u.is_active, true)), '[]'),
    'books', coalesce((select jsonb_agg(jsonb_build_object('entry_no', k.entry_no, 'booked_on', k.booked_on, 'currency', k.currency, 'total', k.total, 'lines', k.lines, 'file', f.file_name, 'read_on', f.created_at::date, 'by', (select u.full_name from public.users u where u.id = f.created_by),
        'adjustment_no', (select a.adjustment_no from cst.cost_adjustment_event e join cst.cost_adjustment a on a.id = e.adjustment_id where e.tenant_id = v_t and e.action = 'POSTED' and upper(e.reference) = upper(k.entry_no) order by e.id desc limit 1)) order by k.booked_on desc, k.entry_no)
      from cst.books_entry k join cst.books_file f on f.id = k.file_id where k.tenant_id = v_t), '[]'),
    'adjustments', coalesce((select jsonb_agg(cst.fn_adjustment_view(a.id) order by a.created_at desc) from cst.cost_adjustment a where a.tenant_id = v_t), '[]'),
    -- settlements whose assessment was accepted and whose amounts are not all in the cost
    'waiting', coalesce((select jsonb_agg(jsonb_build_object('settlement_id', s.id, 'settlement_no', s.settlement_no, 'line_id', s.line_id, 'cause', s.cause, 'assessment_no', s.assessment_no, 'declaration_no', d.declaration_no, 'line_no', l.line_no, 'regime', d.regime, 'currency', s.currency, 'qty', s.qty, 'uom', s.uom,
          'amounts', (select jsonb_object_agg(x.code, x.amount) from cst.fn_to_adjust(s.id) x), 'prepared', exists (select 1 from cst.cost_adjustment a where a.settlement_id = s.id and a.status in ('DRAFT', 'REVIEWED')),
          'job', (select jsonb_build_object('status', j.status, 'error', j.error, 'tries', j.tries, 'day', j.updated_at::date) from cst.cost_job j where j.settlement_id = s.id)) order by s.assessed_on, s.settlement_no)
      from cst.settlement s join cst.declaration_line l on l.id = s.line_id join cst.declaration d on d.id = l.declaration_id where s.tenant_id = v_t and s.internal = 'APPROVED' and s.customs in ('ACCEPTED', 'CLOSED') and exists (select 1 from cst.fn_to_adjust(s.id) x where x.amount <> 0)), '[]'),
    'lines', coalesce((select jsonb_agg(jsonb_build_object('line_id', l.id, 'declaration_no', d.declaration_no, 'line_no', l.line_no, 'description', coalesce(l.description, l.item_code), 'regime', d.regime, 'registered_on', d.lodged_at::date, 'currency', d.tax_currency,
          'lots', (select jsonb_agg(jsonb_build_object('item_code', z.item_code, 'lot_no', z.lot_no, 'qty', z.qty) || to_jsonb(q) order by z.item_code, z.lot_no) from goods_services.lot z cross join lateral cst.fn_lot_places(v_org, z.item_code, z.lot_no) q where z.organization_uid = v_org and z.declaration_line_id = l.id)) order by d.lodged_at desc, d.declaration_no, l.line_no)
      from cst.declaration d join cst.declaration_line l on l.declaration_id = d.id where d.tenant_id = v_t and d.direction = 'IMPORT' and d.status not in ('DRAFT', 'CANCELLED') and exists (select 1 from goods_services.lot z where z.organization_uid = v_org and z.declaration_line_id = l.id)), '[]'));
end $function$;

/** The money from abroad that came in for an export, in the currency of the declaration */
create function cst.fn_export_received(p_declaration uuid) returns numeric language sql stable set search_path = '' as $$
  select coalesce(sum(r.amount), 0) from cst.export_receipt r where r.declaration_id = p_declaration and r.reverses_id is null and not exists (select 1 from cst.export_receipt b where b.reverses_id = r.id)
$$;
/** Which part of the value of an export came in, in percent; empty while the value is not known */
create function cst.fn_export_received_pct(p_declaration uuid) returns numeric language sql stable set search_path = '' as $$
  select round(100 * cst.fn_export_received(p_declaration) / nullif(sum(l.customs_value), 0), 2) from cst.declaration_line l where l.declaration_id = p_declaration having bool_and(l.customs_value is not null)
$$;

/** Money that came in from abroad for an export, or with reverses_id one that is taken back */
create function public.fn_export_receipt_save(p jsonb) returns bigint language plpgsql security definer set search_path = '' as $$
declare v_t uuid := cst.fn_manager_tenant(); d cst.declaration; o cst.export_receipt; v_on date := cst.fn_day(p ->> 'received_on'); v_amount numeric := nullif(p ->> 'amount', '')::numeric; v_ref text := nullif(trim(p ->> 'reference'), ''); v_id bigint;
begin
  perform public.fn_need_module('CST');
  if nullif(p ->> 'reverses_id', '') is not null then
    select * into o from cst.export_receipt r where r.id = (p ->> 'reverses_id')::bigint and r.tenant_id = v_t and r.reverses_id is null;
    if o.id is null then raise exception 'Receipt not found'; end if;
    if exists (select 1 from cst.export_receipt r where r.reverses_id = o.id) then raise exception 'This was already reversed'; end if;
    if nullif(trim(p ->> 'note'), '') is null then raise exception 'Enter the reason'; end if;
    insert into cst.export_receipt (tenant_id, declaration_id, amount, received_on, reference, note, reverses_id) values (v_t, o.declaration_id, o.amount, v_on, o.reference, trim(p ->> 'note'), o.id) returning id into v_id;
    return v_id;
  end if;
  select * into d from cst.declaration x where x.id = nullif(p ->> 'declaration_id', '')::uuid and x.tenant_id = v_t and x.direction = 'EXPORT' and x.status not in ('DRAFT', 'CANCELLED');
  if d.id is null then raise exception 'Declaration not found'; end if;
  if coalesce(v_amount, 0) <= 0 then raise exception 'Enter an amount above 0'; end if;
  if v_ref is null then raise exception 'Enter the number of the paper of the bank'; end if;
  -- one transfer can pay several exports, but it is entered once for each of them
  if exists (select 1 from cst.export_receipt r where r.declaration_id = d.id and upper(trim(r.reference)) = upper(v_ref) and r.reverses_id is null and not exists (select 1 from cst.export_receipt b where b.reverses_id = r.id)) then raise exception 'This paper of the bank is entered for this export already'; end if;
  insert into cst.export_receipt (tenant_id, declaration_id, amount, received_on, reference, note) values (v_t, d.id, v_amount, v_on, left(v_ref, 200), nullif(trim(p ->> 'note'), '')) returning id into v_id;
  return v_id;
end $$;

/** What the exports of the organization could bring under the programmes of the list. An estimate: nothing here was claimed or approved. */
create function public.fn_edf_forecast() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_t uuid := public.current_tenant_id();
begin
  perform public.fn_need_module('EDF');
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not public.fn_is_manager() then raise exception 'This page is for the Logistics Manager and admins.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'exports', coalesce((select jsonb_agg(jsonb_build_object('declaration_id', d.id, 'declaration_no', d.declaration_no, 'released_on', d.released_at::date, 'currency', d.currency, 'to', left(d.discharge_place, 2), 'value', (select case when bool_and(l.customs_value is not null) then sum(l.customs_value) end from cst.declaration_line l where l.declaration_id = d.id),
        'received', cst.fn_export_received(d.id), 'received_pct', cst.fn_export_received_pct(d.id),
        'receipts', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'amount', r.amount, 'received_on', r.received_on, 'reference', r.reference, 'note', r.note, 'reverses_id', r.reverses_id, 'reversed', exists (select 1 from cst.export_receipt b where b.reverses_id = r.id)) order by r.id desc) from cst.export_receipt r where r.declaration_id = d.id), '[]')) order by d.released_at desc nulls first, d.declaration_no)
      from cst.declaration d where d.tenant_id = v_t and d.direction = 'EXPORT' and d.status not in ('DRAFT', 'CANCELLED')), '[]'),
    'expected', coalesce((select jsonb_agg(to_jsonb(q) || jsonb_build_object('expected', round(q.open_value * q.rate_pct / 100, 2)) order by q.programme, q.released_on, q.declaration_no, q.line_no) from (
        select g.id as programme_id, g.name as programme, s.verified_on is not null as confirmed, g.apply_by, d.id as declaration_id, d.declaration_no, l.line_no, coalesce(l.description, l.item_code) as goods, d.released_at::date as released_on, d.tax_currency as currency,
          v.value, greatest(v.value - coalesce(c.basis, 0), 0) as open_value, h.rate_pct, h.several, g.collected_pct, cst.fn_export_received_pct(d.id) as received_pct,
          case when v.value is null then 'VALUE' when g.markets is not null and d.discharge_place is null then 'PLACE' when g.apply_by < current_date then 'LATE' when g.collected_pct > coalesce(cst.fn_export_received_pct(d.id), 0) then 'MONEY' end as missing
        from cst.support_programme g join cst.reg_source s on s.id = g.source_id
        join cst.declaration d on d.tenant_id = v_t and d.direction = 'EXPORT' and d.status = 'RELEASED' and d.released_at::date >= g.exports_from and d.released_at::date <= coalesce(g.exports_to, 'infinity') and (g.markets is null or d.discharge_place is null or left(d.discharge_place, 2) = any (g.markets))
          and not (g.without_zones and d.regime in ('FREE_ZONE', 'ECONOMIC_ZONE'))
        join cst.declaration_line l on l.declaration_id = d.id cross join lateral (select cst.fn_line_value(l.id) as value) v
        -- the longest code that fits; of several rates for it the lowest, so that nobody counts on too much
        cross join lateral (select min(z.rate_pct) as rate_pct, count(distinct z.rate_pct) > 1 as several from (select r.rate_pct, rank() over (order by length(r.hs_prefix) desc nulls last) as k from cst.support_rate r where r.programme_id = g.id and (r.hs_prefix is null or starts_with(regexp_replace(coalesce(l.hs_code, ''), '\D', '', 'g'), r.hs_prefix))) z where z.k = 1) h
        left join lateral (select sum(x.basis) as basis from cst.claim_line x join cst.claim k on k.id = x.claim_id where x.declaration_line_id = l.id and k.programme_id = g.id and k.status not in ('CANCELLED', 'REJECTED')) c on true
        where h.rate_pct is not null and (v.value is null or v.value > coalesce(c.basis, 0))) q), '[]'));
end $$;
CREATE OR REPLACE FUNCTION cst.fn_programme_line(p_programme uuid, p_line uuid, p_rate numeric, p_n integer)
 RETURNS void
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare g cst.support_programme; v_day date; v_hs text; v_to text;
begin
  if p_programme is null then return; end if;
  select * into g from cst.support_programme where id = p_programme;
  select d.released_at::date, regexp_replace(coalesce(l.hs_code, ''), '\D', '', 'g'), left(d.discharge_place, 2) into v_day, v_hs, v_to from cst.declaration_line l join cst.declaration d on d.id = l.declaration_id where l.id = p_line;
  if v_day is null or v_day < g.exports_from or v_day > g.exports_to then
    raise exception 'Line %: the programme is for exports released from % to %', p_n, g.exports_from, coalesce(g.exports_to::text, '…');
  end if;
  if g.markets is not null and v_to is null then raise exception 'Line %: enter the port of discharge in the export declaration, the programme is for certain countries only', p_n; end if;
  if v_to <> all (g.markets) then raise exception 'Line %: the programme is not for exports to %', p_n, v_to; end if;
  if not exists (select 1 from cst.support_rate r where r.programme_id = g.id and r.rate_pct = p_rate and (r.hs_prefix is null or starts_with(v_hs, r.hs_prefix))) then
    raise exception 'Line %: the programme has no rate of % for goods with the HS code %', p_n, p_rate::float8, coalesce(nullif(v_hs, ''), '—');
  end if;
end $function$;
CREATE OR REPLACE FUNCTION public.fn_programme_save(p jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_id uuid := nullif(p ->> 'id', '')::uuid; g cst.support_programme; n cst.support_programme; x jsonb; i int := 0; v_was text; v_now text; v_markets text[] := (select array_agg(distinct upper(trim(m)) order by upper(trim(m))) from regexp_split_to_table(coalesce(p ->> 'markets', ''), '[,; ]+') m where trim(m) <> ''); v_pct numeric := nullif(p ->> 'collected_pct', '')::numeric;
begin
  if not public.is_platform_admin() then raise exception 'Only a portal admin can change the support programmes' using errcode = '42501'; end if;
  if nullif(trim(p ->> 'name'), '') is null then raise exception 'Enter the name of the support programme'; end if;
  if not exists (select 1 from cst.reg_source s where s.id = nullif(p ->> 'source_id', '')::uuid and s.module = 'EDF') then raise exception 'Choose the legal source of the programme'; end if;
  if nullif(p ->> 'exports_from', '') is null then raise exception 'Enter from which day exports count'; end if;
  if nullif(p ->> 'ceiling', '') is not null and nullif(p ->> 'currency', '') is null then raise exception 'Choose the currency of the limit'; end if;
  if jsonb_array_length(coalesce(p -> 'rates', '[]')) = 0 then raise exception 'Add at least one rate'; end if;
  select m into v_was from unnest(v_markets) m where not exists (select 1 from md.cnt c where c.cnt_code = m) limit 1;
  if v_was is not null then raise exception 'There is no country with the code %', v_was; end if;
  if v_pct <= 0 or v_pct > 100 then raise exception 'The share that has to come in is above 0 and up to 100'; end if;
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
    without_zones = coalesce((p ->> 'without_zones')::boolean, false), conditions = nullif(trim(p ->> 'conditions'), ''), council = left(nullif(trim(p ->> 'council'), ''), 200), markets = v_markets, collected_pct = v_pct, updated_at = now() where id = v_id returning * into n;
  select string_agg(concat_ws('|', upper(trim(r.sector)), r.hs_prefix, r.rate_pct::float8), ',' order by upper(trim(r.sector)), r.hs_prefix) into v_now from cst.support_rate r where r.programme_id = v_id;
  if exists (select 1 from cst.claim c where c.programme_id = v_id) and (v_was, g.name, g.exports_from, g.ceiling, g.currency, g.without_zones, g.markets, g.collected_pct) is distinct from (v_now, n.name, n.exports_from, n.ceiling, n.currency, n.without_zones, n.markets, n.collected_pct) then
    raise exception 'A claim uses this programme. Only its last days, its source and its conditions can change. Add a new programme for new rates.';
  end if;
  return v_id;
exception when unique_violation then raise exception 'There is already a programme with this name';
end $function$;
CREATE OR REPLACE FUNCTION public.fn_rcv_claim_event_save(p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := cst.fn_manager_tenant(); c cst.claim; m record; k record; o cst.claim_event; act text := p ->> 'action'; v_to text; v_on date := cst.fn_day(p ->> 'happened_on');
  v_ref text := nullif(trim(p ->> 'reference'), ''); v_note text := nullif(trim(p ->> 'note'), ''); v_amount numeric := nullif(p ->> 'amount', '')::numeric; v_rej numeric := nullif(p ->> 'rejected', '')::numeric;
  allowed constant jsonb := '{"REVIEW": ["DRAFT"], "BACK": ["REVIEW", "READY"], "APPROVE": ["REVIEW"], "SUBMIT": ["READY"], "EXAMINE": ["SUBMITTED", "INFO_REQUESTED"], "ASK": ["SUBMITTED", "UNDER_REVIEW", "APPEALED"],
    "DECIDE": ["SUBMITTED", "UNDER_REVIEW", "INFO_REQUESTED", "PART_APPROVED", "APPEALED"], "APPEAL": ["PART_APPROVED", "REJECTED"], "RECEIVE": ["PART_APPROVED", "APPROVED", "APPEALED"], "WRITE_OFF": ["PART_APPROVED", "APPROVED"], "RECOGNISE": ["SUBMITTED", "UNDER_REVIEW", "INFO_REQUESTED", "PART_APPROVED", "APPROVED", "APPEALED"],
    "REVERSE": ["SUBMITTED", "INFO_REQUESTED", "PART_APPROVED", "APPROVED", "REJECTED", "APPEALED", "UNDER_REVIEW"], "CLOSE": ["PART_APPROVED", "APPROVED", "REJECTED"], "CANCEL": ["DRAFT", "REVIEW", "READY", "SUBMITTED", "UNDER_REVIEW", "INFO_REQUESTED"]}';
begin
  perform public.fn_need_module('CST');
  select * into c from cst.claim where id = nullif(p ->> 'claim_id', '')::uuid and tenant_id = v_t for update;
  if c.id is null then raise exception 'Claim not found'; end if;
  if act is null or not allowed ? act then raise exception 'Unknown step'; end if;
  if not (allowed -> act) ? c.status then raise exception 'This step is not possible now. Open the claim again: it may have changed.'; end if;
  if act not in ('REVIEW', 'BACK', 'APPROVE', 'SUBMIT', 'CANCEL') and v_on < c.submitted_on then raise exception 'The day is before the claim was sent'; end if;
  select * into m from cst.fn_claim_money(c.id);
  if act not in ('DECIDE', 'RECEIVE', 'WRITE_OFF', 'RECOGNISE') then v_amount := null; v_rej := null; end if;
  if act in ('SUBMIT', 'DECIDE', 'RECEIVE', 'RECOGNISE') and v_ref is null then raise exception 'Enter the reference of the document that proves it'; end if;
  if act in ('BACK', 'APPEAL', 'WRITE_OFF', 'REVERSE', 'CANCEL') and v_note is null then raise exception 'Enter the reason'; end if;
  v_to := case act when 'REVIEW' then 'REVIEW' when 'BACK' then 'DRAFT' when 'APPROVE' then 'READY' when 'SUBMIT' then 'SUBMITTED' when 'EXAMINE' then 'UNDER_REVIEW' when 'ASK' then 'INFO_REQUESTED'
    when 'APPEAL' then 'APPEALED' when 'CLOSE' then 'CLOSED' when 'CANCEL' then 'CANCELLED' else c.status end;
  if act = 'APPROVE' then
    if c.prepared_by = auth.uid() and coalesce((select s.two_people from cst.compliance_setting s where s.tenant_id = v_t), true) then
      raise exception 'Another person than the one who prepared the claim has to approve it' using errcode = '42501';
    end if;
    if v_note is null and not exists (select 1 from cst.reg_source r where r.id = c.source_id and r.verified_on is not null) then
      raise exception 'The legal source of this claim is not confirmed. Enter why the claim may go ahead.';
    end if;
  elsif act = 'SUBMIT' then
    for k in select distinct d.id, d.declaration_no, g.collected_pct, coalesce(cst.fn_export_received_pct(d.id), 0) as pct from cst.support_programme g join cst.claim_line x on x.claim_id = c.id join cst.declaration_line l on l.id = x.declaration_line_id join cst.declaration d on d.id = l.declaration_id
        where g.id = c.programme_id and g.collected_pct is not null loop
      if k.pct < k.collected_pct then raise exception 'Export %: % %% of its value came in from abroad, the programme asks for % %%', k.declaration_no, k.pct::float8, k.collected_pct::float8; end if;
    end loop;
  elsif act = 'DECIDE' then
    v_amount := coalesce(v_amount, 0); v_rej := coalesce(v_rej, 0);
    if v_amount < 0 or v_rej < 0 then raise exception 'An amount cannot be below 0'; end if;
    if c.status = 'APPEALED' and m.claimed = m.approved + m.rejected then
      -- the answer to an appeal turns a refused amount into an approved one, or leaves it refused
      if v_amount > m.rejected or v_rej > m.rejected - v_amount then raise exception 'Only % was refused', m.rejected; end if;
      v_rej := -v_amount;
    else
      if v_amount + v_rej <= 0 then raise exception 'Enter what was approved or refused'; end if;
      if m.approved + m.rejected + v_amount + v_rej > m.claimed then raise exception 'Only % is still open', m.claimed - m.approved - m.rejected; end if;
    end if;
    m.approved := m.approved + v_amount; m.rejected := m.rejected + v_rej;
    if m.claimed - m.rejected < cst.fn_claim_recognised(c.id) then raise exception 'Finance recognised % of this claim. Reverse that first.', cst.fn_claim_recognised(c.id); end if;
  elsif act in ('RECEIVE', 'WRITE_OFF') then
    if coalesce(v_amount, 0) <= 0 then raise exception 'Enter an amount above 0'; end if;
    if v_amount > m.approved - m.received - m.written_off then raise exception 'Only % is still to be received', m.approved - m.received - m.written_off; end if;
    v_rej := null;
  elsif act = 'RECOGNISE' then
    -- Finance books the support as income: never more than was claimed and not refused. It changes no step of the claim.
    if c.module <> 'EDF' then raise exception 'Only export support is recognised as income here'; end if;
    if coalesce(v_amount, 0) <= 0 then raise exception 'Enter an amount above 0'; end if;
    if v_amount > m.claimed - m.rejected - cst.fn_claim_recognised(c.id) then raise exception 'Only % can still be recognised', m.claimed - m.rejected - cst.fn_claim_recognised(c.id); end if;
    v_rej := null;
  elsif act = 'REVERSE' then
    select * into o from cst.claim_event where id = nullif(p ->> 'reverses_id', '')::bigint and claim_id = c.id and action in ('DECIDE', 'RECEIVE', 'WRITE_OFF', 'RECOGNISE');
    if o.id is null then raise exception 'Only a decision, a receipt, an amount written off or an amount recognised can be reversed'; end if;
    if exists (select 1 from cst.claim_event r where r.reverses_id = o.id) then raise exception 'This was already reversed'; end if;
    v_amount := o.amount; v_rej := o.rejected;
    if o.action = 'DECIDE' then
      m.approved := m.approved - o.amount; m.rejected := m.rejected - o.rejected;
      if m.approved < m.received + m.written_off then raise exception 'Reverse the receipts first: % was received', m.received; end if;
      if m.rejected < 0 then raise exception 'Reverse the later decision first'; end if;
    end if;
  elsif act = 'CLOSE' and (m.claimed <> m.approved + m.rejected or m.approved <> m.received + m.written_off) then
    raise exception 'The claim is still open: % is undecided and % is not received', m.claimed - m.approved - m.rejected, m.approved - m.received - m.written_off;
  elsif act = 'CANCEL' and m.approved > 0 then raise exception 'An approved claim cannot be cancelled';
  elsif act = 'CANCEL' and cst.fn_claim_recognised(c.id) > 0 then raise exception 'Finance recognised % of this claim. Reverse that first.', cst.fn_claim_recognised(c.id);
  end if;
  if act = 'DECIDE' or (act = 'REVERSE' and o.action = 'DECIDE') then
    v_to := case when m.approved + m.rejected = 0 then 'UNDER_REVIEW' when m.approved = m.claimed then 'APPROVED' when m.rejected = m.claimed then 'REJECTED' else 'PART_APPROVED' end;
  end if;
  insert into cst.claim_event (claim_id, tenant_id, action, from_status, to_status, amount, rejected, happened_on, reference, note, reverses_id)
  values (c.id, v_t, act, c.status, v_to, v_amount, v_rej, v_on, v_ref, v_note, o.id);
  update cst.claim set status = v_to, submitted_on = case when act = 'SUBMIT' then v_on else submitted_on end, authority_ref = case when act = 'SUBMIT' then v_ref else authority_ref end,
    due_on = case when p ? 'due_on' then nullif(p ->> 'due_on', '')::date when v_to in ('CLOSED', 'CANCELLED', 'REJECTED') then null else due_on end, updated_at = now() where id = c.id;
  perform cst.fn_claims_hold(v_t);
end $function$;

do $$ declare f text; begin
  foreach f in array '{public.fn_books_import(jsonb),public.fn_export_receipt_save(jsonb),public.fn_edf_forecast()}'::text[] loop
    execute format('revoke all on function %s from public, anon', f); execute format('grant execute on function %s to authenticated', f);
  end loop;
  foreach f in array array['cst.fn_guarantee_worth(uuid, date)', 'cst.fn_adjustment_books(uuid)', 'cst.fn_export_received(uuid)', 'cst.fn_export_received_pct(uuid)'] loop execute format('revoke all on function %s from public, anon, authenticated', f); end loop;
end $$;
-- the adjustments that were told before this change keep that they were told
insert into cst.finance_notice (tenant_id, adjustment_id, nr, kind, people, error, sent_at)
  select a.tenant_id, a.id, 1, 'FIRST', w.people, case when cardinality(w.people) = 0 then 'Nobody can be told: no person of Finance and no manager is active' end, a.approved_at from cst.cost_adjustment a
    cross join lateral (select case when a.finance_person is not null then array[a.finance_person] else coalesce((select array_agg(u.id) from public.users u where u.tenant_id = a.tenant_id and u.is_active and u.removed_at is null and u.portal_role in ('logistics_manager', 'stakeholder_admin')), '{}') end as people) w
    where a.approved_at is not null;
select cron.schedule('finance-follow-up', '35 5 * * *', 'select cst.fn_finance_follow()');
