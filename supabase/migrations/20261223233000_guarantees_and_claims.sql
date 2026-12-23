-- Customs guarantees, drawback and export support claims, duty really paid, deadlines and the register of legal sources.
-- Two faults go with it:
--  1. public.fn_cst_declaration_save deleted and wrote again every line of a declaration. Once a line was in customs custody the
--     declaration could not be saved any more, and the ids of the lines changed with every save. Lines now keep their id.
--  2. public.fn_cmp_icd_home and public.fn_cmp_icd_receive compared the organization with an empty value when the screen did not
--     name one: the list of import declarations was always empty and nothing could be taken into custody. A line in another unit
--     than the goods also came in with its number unchanged.
-- Additive: new tables and functions, and columns that may stay empty. Money in different currencies is never added together.

-- 1. Duty really paid ---------------------------------------------------------------------------------------------------------
alter table cst.declaration
  add column if not exists tax_currency text not null default 'EGP' references md.cur (cur_code) on update cascade,
  add column if not exists payment_ref text check (length(payment_ref) <= 100);
comment on column cst.declaration.tax_currency is 'Currency in which duty and taxes are paid (paid_amount of cst.declaration_tax).';
comment on column cst.declaration.payment_ref is 'Number of the customs receipt.';
create index if not exists ix_declaration_tax_currency on cst.declaration (tax_currency);
alter table cst.declaration_tax add column if not exists paid_amount numeric(18,2) check (paid_amount >= 0);
comment on column cst.declaration_tax.paid_amount is 'What customs really received, in cst.declaration.tax_currency. Empty = not known. amount is an estimate in the currency of the declaration.';

-- 2. Register of legal sources --------------------------------------------------------------------------------------------------
create table cst.reg_source (
  id uuid primary key default gen_random_uuid(),
  module text not null check (module in ('CST', 'TAD', 'DRW', 'QIZ', 'EDF', 'FZN', 'EZN', 'LCM', 'COO')),
  jurisdiction text not null references md.cnt (cnt_code) on update cascade,
  authority text not null check (length(trim(authority)) between 1 and 200),
  regulation text not null check (length(trim(regulation)) between 1 and 300),
  article text check (length(article) <= 100),
  says text not null check (length(trim(says)) between 1 and 2000),
  url text check (url ~ '^https://' and length(url) <= 500),
  effective_from date,
  effective_to date check (effective_to >= effective_from),
  evidence text not null default 'NONE' check (evidence in ('OFFICIAL', 'SECONDARY', 'NONE')),
  verified_on date,
  verified_by uuid,
  review_on date,
  note text check (length(note) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((verified_on is null) = (verified_by is null))
);
comment on table cst.reg_source is 'Where each customs rule comes from: law, article, what it says, and whether a person has checked it. The same for every organization.';
comment on column cst.reg_source.evidence is 'OFFICIAL = page of the authority itself, SECONDARY = translation or summary by somebody else, NONE = no source found yet.';
comment on column cst.reg_source.verified_by is 'The person who read the source and confirmed it. Never filled in by the system.';
create index ix_reg_source_jurisdiction on cst.reg_source (jurisdiction);

-- 3. Guarantees ---------------------------------------------------------------------------------------------------------------
create table cst.compliance_setting (
  tenant_id uuid primary key references core.organizations (organization_id),
  two_people boolean not null default true,
  updated_at timestamptz not null default now()
);
comment on table cst.compliance_setting is 'How an organization works with claims. two_people: the person who prepared a claim cannot approve it.';

create table cst.guarantee (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  guarantee_no text not null check (length(trim(guarantee_no)) between 1 and 100),
  kind text not null check (kind in ('BANK', 'INSURANCE', 'CASH', 'CORPORATE', 'OTHER')),
  issuer text check (length(issuer) <= 200),
  scheme text not null default 'ANY' check (scheme in ('ANY', 'TAD', 'DRW', 'FZN', 'EZN', 'TRANSIT')),
  currency text not null references md.cur (cur_code) on update cascade,
  amount numeric(18,2) not null check (amount > 0),
  issued_on date not null,
  expires_on date check (expires_on >= issued_on),
  note text check (length(note) <= 2000),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, guarantee_no)
);
comment on table cst.guarantee is 'Guarantees given to customs for duty that is suspended. What is used and released is in cst.guarantee_move.';
comment on column cst.guarantee.expires_on is 'Last day as issued. An extension is a row EXTEND in cst.guarantee_move.';
create index ix_guarantee_currency on cst.guarantee (currency);

create table cst.guarantee_move (
  id bigint generated always as identity primary key,
  guarantee_id uuid not null references cst.guarantee (id),
  tenant_id uuid not null references core.organizations (organization_id),
  kind text not null check (kind in ('USE', 'RELEASE', 'EXTEND', 'REVERSAL')),
  amount numeric(18,2) check (amount > 0),
  new_expiry date,
  declaration_id uuid references cst.declaration (id) on delete restrict,
  moved_on date not null,
  reference text check (length(reference) <= 200),
  note text check (length(note) <= 2000),
  reverses_id bigint unique references cst.guarantee_move (id),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check ((kind = 'EXTEND') = (new_expiry is not null)),
  check ((kind = 'EXTEND') = (amount is null)),
  check ((kind = 'REVERSAL') = (reverses_id is not null))
);
comment on table cst.guarantee_move is 'What was used, released and extended of a guarantee. Rows are only added: a mistake gets a REVERSAL. Nothing here is written by itself when goods are produced or exported.';
create index ix_guarantee_move_guarantee on cst.guarantee_move (guarantee_id);
create index ix_guarantee_move_tenant on cst.guarantee_move (tenant_id);
create index ix_guarantee_move_declaration on cst.guarantee_move (declaration_id) where declaration_id is not null;

-- 4. Claims -------------------------------------------------------------------------------------------------------------------
create table cst.claim (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  module text not null check (module in ('DRW', 'EDF')),
  claim_no text not null check (length(trim(claim_no)) between 1 and 60),
  programme text check (length(trim(programme)) between 1 and 200),
  authority text check (length(authority) <= 200),
  authority_ref text check (length(authority_ref) <= 100),
  currency text not null references md.cur (cur_code) on update cascade,
  status text not null default 'DRAFT' check (status in ('DRAFT', 'REVIEW', 'READY', 'SUBMITTED', 'UNDER_REVIEW', 'INFO_REQUESTED', 'PART_APPROVED', 'APPROVED', 'REJECTED', 'APPEALED', 'CLOSED', 'CANCELLED')),
  submitted_on date,
  due_on date,
  source_id uuid references cst.reg_source (id),
  note text check (length(note) <= 2000),
  prepared_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, claim_no),
  check ((module = 'EDF') = (programme is not null))
);
comment on table cst.claim is 'Claims for duty back (DRW) and for export support (EDF). READY = approved inside the organization; what the authority decided is in cst.claim_event.';
comment on column cst.claim.prepared_by is 'The last person who changed the claim before it was approved.';
comment on column cst.claim.due_on is 'Next day on which something has to be done or is expected.';
create index ix_claim_currency on cst.claim (currency);
create index ix_claim_source on cst.claim (source_id) where source_id is not null;

create table cst.claim_line (
  id uuid primary key default gen_random_uuid(),
  claim_id uuid not null references cst.claim (id),
  tenant_id uuid not null references core.organizations (organization_id),
  declaration_line_id uuid not null references cst.declaration_line (id) on delete restrict,
  basis numeric(18,2) check (basis > 0),
  rate_pct numeric(9,4) check (rate_pct > 0 and rate_pct <= 100),
  amount numeric(18,2) not null check (amount > 0),
  unique (claim_id, declaration_line_id),
  check ((basis is null) = (rate_pct is null))
);
comment on table cst.claim_line is 'DRW: the import line whose paid duty is claimed back. EDF: the export line, the part of its value that is claimed (basis) and the rate of the programme.';
create index ix_claim_line_tenant on cst.claim_line (tenant_id);
create index ix_claim_line_declaration_line on cst.claim_line (declaration_line_id);

create table cst.claim_event (
  id bigint generated always as identity primary key,
  claim_id uuid not null references cst.claim (id),
  tenant_id uuid not null references core.organizations (organization_id),
  action text not null check (action in ('REVIEW', 'BACK', 'APPROVE', 'SUBMIT', 'EXAMINE', 'ASK', 'DECIDE', 'APPEAL', 'RECEIVE', 'WRITE_OFF', 'REVERSE', 'CLOSE', 'CANCEL')),
  from_status text not null,
  to_status text not null,
  amount numeric(18,2),
  rejected numeric(18,2),
  happened_on date not null,
  reference text check (length(reference) <= 200),
  note text check (length(note) <= 2000),
  reverses_id bigint unique references cst.claim_event (id),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check ((action = 'REVERSE') = (reverses_id is not null))
);
comment on table cst.claim_event is 'The history of a claim: who did what, decisions (amount = approved, rejected), receipts and amounts written off. Rows are only added: a mistake gets a REVERSE.';
create index ix_claim_event_claim on cst.claim_event (claim_id);
create index ix_claim_event_tenant on cst.claim_event (tenant_id);

-- Everything is written by the functions below; people read their own organization's rows, managers only
do $$
declare t text; own text := '((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any(coalesce((select public.fn_director_companies()), ''{}''::uuid[])))';
begin
  foreach t in array array['compliance_setting', 'guarantee', 'guarantee_move', 'claim', 'claim_line', 'claim_event', 'reg_source'] loop
    execute format('alter table cst.%I enable row level security', t);
    execute format('revoke all on cst.%I from public, anon, authenticated', t);
    execute format('grant select on cst.%I to authenticated', t);
    if t <> 'reg_source' then
      execute format('create policy tenant_read on cst.%I for select to authenticated using %s', t, own);
      execute format('create policy "managers: read" on cst.%I as restrictive for select to authenticated using ((select public.fn_is_manager()))', t);
    end if;
    perform audit.fn_attach(format('cst.%I', t)::regclass, '{updated_at}');
  end loop;
end $$;
create policy managers_read on cst.reg_source for select to authenticated using ((select public.fn_is_manager()));
create trigger trg_10_append_only before update or delete on cst.guarantee_move for each row execute function goods_services.guard_append_only();
create trigger trg_10_append_only before update or delete on cst.claim_event for each row execute function goods_services.guard_append_only();

-- 5. What may be claimed ------------------------------------------------------------------------------------------------------
-- Duty back for each import line with paid duty. Only what is proven counts: goods used in an export whose declaration customs has
-- released, within the period of the scheme, and losses only when the organization's rule for the scheme writes them off.
create function cst.fn_drawback(p_tenant uuid)
returns table (line_id uuid, paid numeric, refund_pct numeric, last_day date, share_used numeric, share_proven numeric, entitled numeric)
language sql stable security invoker set search_path to ''
as $$
  with co as (select core.tenant_org(p_tenant) as uid),
  l as (
    select dl.id, dl.quantity, dl.uom, t.paid_amount, s.refund_pct, s.scheme_code,
      (d.released_at::date + make_interval(months => coalesce(s.period_months, 0), days => coalesce(s.period_days, 0)))::date as last_day,
      s.period_months is not null or s.period_days is not null as limited
    from cst.declaration d
    join cst.declaration_line dl on dl.declaration_id = d.id
    join cst.declaration_tax t on t.line_id = dl.id and t.tax_type = 'DUTY' and t.paid_amount > 0
    left join lateral (select e.* from goods_services.entitlement_scheme e
      where e.kind = 'DRAWBACK' and e.scheme_code like d.country_code || '-%' and e.effective_from <= d.released_at::date
        and (e.effective_to is null or e.effective_to >= d.released_at::date) order by e.effective_from desc limit 1) s on true
    where d.tenant_id = p_tenant and d.direction = 'IMPORT' and d.regime in ('HOME_USE', 'DRAWBACK') and d.status in ('PAID', 'RELEASED')
  ),
  lots as (
    select z.declaration_line_id as id, z.item_code, z.lot_no, z.organization_uid, z.qty, g.base_uom,
      coalesce((select sum(x.months) from goods_services.lot_period_extension x where x.organization_uid = z.organization_uid and x.item_code = z.item_code and x.lot_no = z.lot_no), 0)::int as more
    from goods_services.lot z join goods_services.goods_services g on g.organization_uid = z.organization_uid and g.item_code = z.item_code
    where z.organization_uid = (select uid from co) and z.declaration_line_id in (select id from l)
  ),
  size as (
    select l.id, greatest(sum(z.qty), case when bool_and(l.uom is null or l.uom = z.base_uom) then max(l.quantity) end) as qty
    from l join lots z on z.id = l.id group by l.id
  ),
  used as (
    select l.id, sum(a.qty * f.part) as qty,
      sum(a.qty * f.part) filter (where e.status = 'RELEASED' and e.direction = 'EXPORT'
        and (not l.limited or e.released_at::date <= (l.last_day + make_interval(months => z.more))::date)) as proven
    from l join lots z on z.id = l.id
    join goods_services.export_consumption_alloc a on a.organization_uid = z.organization_uid and a.input_item = z.item_code and a.input_lot = z.lot_no
    join goods_services.export_consumption c on c.organization_uid = a.organization_uid and c.consumption_id = a.consumption_id and c.kind = 'BUILD'
      and not exists (select 1 from goods_services.export_consumption r where r.organization_uid = c.organization_uid and r.reverses_id = c.consumption_id)
    join goods_services.export_consumption_line u on u.organization_uid = a.organization_uid and u.consumption_id = a.consumption_id and u.line_no = a.line_no
    left join cst.declaration_line el on el.id = c.declaration_line_id
    left join cst.declaration e on e.id = el.declaration_id and e.tenant_id = p_tenant
    cross join lateral (select least(1, coalesce((u.net_qty + coalesce(sum((x.v ->> 'qty')::numeric) filter (where exists (
        select 1 from goods_services.scheme_loss_treatment w where w.organization_uid = c.organization_uid and w.scheme_code = l.scheme_code
          and w.subject = x.v ->> 'loss_class' and w.treatment = 'WRITE_OFF' and w.effective_from <= c.as_of
          and (w.effective_to is null or w.effective_to >= c.as_of))), 0)) / nullif(u.gross_qty, 0), 0)) as part
      from jsonb_array_elements(case when jsonb_typeof(u.losses) = 'array' then u.losses else '[]' end) x (v)) f
    group by l.id
  )
  select l.id, l.paid_amount, l.refund_pct, case when l.limited then (l.last_day + make_interval(months => coalesce((select max(z.more) from lots z where z.id = l.id), 0)))::date end,
    -- least() leaves out an empty value, so nothing used has to be 0 before it
    least(1, coalesce(u.qty / nullif(s.qty, 0), 0)), least(1, coalesce(u.proven / nullif(s.qty, 0), 0)),
    round(l.paid_amount * least(1, coalesce(u.proven / nullif(s.qty, 0), 0)) * coalesce(l.refund_pct, 0) / 100, 2)
  from l left join size s on s.id = l.id left join used u on u.id = l.id
$$;

-- The value of an export line in the currency of the taxes; empty when the exchange rate is missing
create function cst.fn_line_value(p_line uuid)
returns numeric
language sql stable security invoker set search_path to ''
as $$
  select round(l.customs_value * case when d.currency = d.tax_currency then 1 else d.fx_rate end, 2)
  from cst.declaration_line l join cst.declaration d on d.id = l.declaration_id where l.id = p_line
$$;

create function cst.fn_claim_money(p_claim uuid)
returns table (claimed numeric, approved numeric, rejected numeric, received numeric, written_off numeric)
language sql stable security invoker set search_path to ''
as $$
  select (select coalesce(sum(l.amount), 0) from cst.claim_line l where l.claim_id = p_claim),
    coalesce(sum(e.amount) filter (where e.action = 'DECIDE'), 0), coalesce(sum(e.rejected) filter (where e.action = 'DECIDE'), 0),
    coalesce(sum(e.amount) filter (where e.action = 'RECEIVE'), 0), coalesce(sum(e.amount) filter (where e.action = 'WRITE_OFF'), 0)
  from cst.claim_event e
  where e.claim_id = p_claim and e.action in ('DECIDE', 'RECEIVE', 'WRITE_OFF') and not exists (select 1 from cst.claim_event r where r.reverses_id = e.id)
$$;

-- Refuses any change that leaves a claim above what it may ask for: the same duty or the same export value is claimed once
create function cst.fn_claims_hold(p_tenant uuid)
returns void
language plpgsql stable security invoker set search_path to ''
as $$
declare r record;
begin
  if not exists (select 1 from cst.claim c where c.tenant_id = p_tenant and c.status not in ('CANCELLED', 'REJECTED')) then return; end if;
  for r in
    select x.nos, x.asked, coalesce(b.entitled, 0) as may
    from (select l.declaration_line_id as id, sum(l.amount) as asked, string_agg(c.claim_no, ', ' order by c.claim_no) as nos
          from cst.claim c join cst.claim_line l on l.claim_id = c.id
          where c.tenant_id = p_tenant and c.module = 'DRW' and c.status not in ('CANCELLED', 'REJECTED') group by l.declaration_line_id) x
    left join cst.fn_drawback(p_tenant) b on b.line_id = x.id
    where x.asked > coalesce(b.entitled, 0) limit 1
  loop
    raise exception 'Claims % would ask for % of the duty of one import line, but only % is proven', r.nos, r.asked, r.may using errcode = '23514';
  end loop;
  for r in
    select string_agg(c.claim_no, ', ' order by c.claim_no) as nos, sum(l.basis) as asked, max(case when d.status = 'RELEASED' then coalesce(cst.fn_line_value(dl.id), 0) else 0 end) as may
    from cst.claim c join cst.claim_line l on l.claim_id = c.id join cst.declaration_line dl on dl.id = l.declaration_line_id join cst.declaration d on d.id = dl.declaration_id
    where c.tenant_id = p_tenant and c.module = 'EDF' and c.status not in ('CANCELLED', 'REJECTED')
    group by l.declaration_line_id, upper(trim(c.programme))
    having sum(l.basis) > max(case when d.status = 'RELEASED' then coalesce(cst.fn_line_value(dl.id), 0) else 0 end) limit 1
  loop
    raise exception 'Claims % would use % of the value of one export line, but it is only %', r.nos, r.asked, r.may using errcode = '23514';
  end loop;
end $$;

-- The same check when a declaration, its lines, its paid duty or an export consumption changes behind a claim
create function cst.trg_claims_hold()
returns trigger
language plpgsql security definer set search_path to ''
as $$
declare v_t uuid;
begin
  if tg_table_schema = 'cst' then v_t := new.tenant_id;
  else select k.tenant_id into v_t from core.org_tenant_link k where k.org_uid = new.organization_uid limit 1; end if;
  perform cst.fn_claims_hold(v_t);
  return null;
end $$;
create trigger trg_70_claims_hold after update of status, regime, direction, released_at, currency, fx_rate, tax_currency on cst.declaration for each row execute function cst.trg_claims_hold();
create trigger trg_70_claims_hold after update of quantity, uom, customs_value on cst.declaration_line for each row execute function cst.trg_claims_hold();
create trigger trg_70_claims_hold after update of paid_amount on cst.declaration_tax for each row execute function cst.trg_claims_hold();
create trigger trg_70_claims_hold after insert on goods_services.export_consumption for each row when (new.kind = 'REVERSAL') execute function cst.trg_claims_hold();

-- An export consumption may name the line of the export declaration that proves it: the same organization, the same goods, not more
create function goods_services.guard_consumption_declaration()
returns trigger
language plpgsql security definer set search_path to ''
as $$
declare dl cst.declaration_line; dc cst.declaration; v_done numeric;
begin
  select * into dl from cst.declaration_line where id = new.declaration_line_id for update;
  select * into dc from cst.declaration where id = dl.declaration_id;
  if dc.id is null or core.tenant_org(dc.tenant_id) is distinct from new.organization_uid::text or dc.direction <> 'EXPORT' then
    raise exception 'Choose a line of one of your own export declarations' using errcode = '22023';
  end if;
  if dl.item_code is distinct from new.output_item then raise exception 'The export declaration line is for other goods' using errcode = '22023'; end if;
  select coalesce(sum(c.qty), 0) into v_done from goods_services.export_consumption c
    where c.declaration_line_id = dl.id and c.kind = 'BUILD' and not exists (select 1 from goods_services.export_consumption r where r.organization_uid = c.organization_uid and r.reverses_id = c.consumption_id);
  if dl.quantity is not null and (dl.uom is null or dl.uom = new.uom) and v_done + new.qty > dl.quantity then
    raise exception 'The export declaration line is for % only, % is already written off', dl.quantity, v_done using errcode = '23514';
  end if;
  return new;
end $$;
create trigger trg_20_declaration before insert on goods_services.export_consumption for each row
  when (new.kind = 'BUILD' and new.declaration_line_id is not null) execute function goods_services.guard_consumption_declaration();

-- 6. Writing ------------------------------------------------------------------------------------------------------------------
-- The organization a manager works for; one change of guarantees and claims at a time per organization
create function cst.fn_manager_tenant()
returns uuid
language plpgsql security invoker set search_path to ''
as $$
declare v_t uuid := public.current_tenant_id();
begin
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not public.fn_is_manager() then raise exception 'Only a manager can change guarantees and claims' using errcode = '42501'; end if;
  if not public.fn_module_on(v_t, 'CST') then raise exception 'Customs is switched off for this organization. The Logistics Manager can switch it on in Settings.'; end if;
  perform pg_advisory_xact_lock(hashtextextended('cst.claims ' || v_t, 0));
  return v_t;
end $$;

create function cst.fn_day(p_text text)
returns date
language plpgsql stable set search_path to ''
as $$
declare d date := coalesce(nullif(p_text, '')::date, current_date);
begin
  if d > current_date then raise exception 'The day cannot be in the future'; end if;
  return d;
end $$;

create function public.fn_rcv_setting_save(p_two_people boolean)
returns void
language plpgsql security definer set search_path to ''
as $$
declare v_t uuid := cst.fn_manager_tenant();
begin
  insert into cst.compliance_setting (tenant_id, two_people) values (v_t, coalesce(p_two_people, true))
  on conflict (tenant_id) do update set two_people = excluded.two_people, updated_at = now();
end $$;

create function public.fn_rcv_payment_save(p jsonb)
returns void
language plpgsql security definer set search_path to ''
as $$
declare v_t uuid := cst.fn_manager_tenant(); d cst.declaration; x jsonb; v_on date := cst.fn_day(p ->> 'paid_on'); v_amount numeric;
begin
  select * into d from cst.declaration where id = nullif(p ->> 'declaration_id', '')::uuid and tenant_id = v_t for update;
  if d.id is null then raise exception 'Declaration not found'; end if;
  if d.direction <> 'IMPORT' then raise exception 'Duty is paid on an import declaration'; end if;
  if d.regime in ('TEMP_ADMISSION', 'FREE_ZONE', 'TRANSIT') then raise exception 'Duty is suspended under this regime, not paid'; end if;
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
end $$;

create function public.fn_rcv_guarantee_save(p jsonb)
returns uuid
language plpgsql security definer set search_path to ''
as $$
declare v_t uuid := cst.fn_manager_tenant(); v_id uuid := nullif(p ->> 'id', '')::uuid; v_used numeric; v_was cst.guarantee; v_amount numeric := nullif(p ->> 'amount', '')::numeric;
begin
  if nullif(trim(p ->> 'guarantee_no'), '') is null then raise exception 'Enter the number of the guarantee'; end if;
  if coalesce(v_amount, 0) <= 0 then raise exception 'Enter the amount of the guarantee'; end if;
  if nullif(p ->> 'currency', '') is null then raise exception 'Choose the currency of the guarantee'; end if;
  if nullif(p ->> 'issued_on', '') is null then raise exception 'Enter the day the guarantee was issued'; end if;
  if nullif(p ->> 'expires_on', '')::date < (p ->> 'issued_on')::date then raise exception 'The guarantee cannot end before it is issued'; end if;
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
      currency = p ->> 'currency', amount = v_amount, issued_on = (p ->> 'issued_on')::date, expires_on = nullif(p ->> 'expires_on', '')::date, note = nullif(trim(p ->> 'note'), ''), updated_at = now()
    where id = v_id;
  else
    insert into cst.guarantee (tenant_id, guarantee_no, kind, issuer, scheme, currency, amount, issued_on, expires_on, note)
    values (v_t, trim(p ->> 'guarantee_no'), p ->> 'kind', nullif(trim(p ->> 'issuer'), ''), coalesce(nullif(p ->> 'scheme', ''), 'ANY'), p ->> 'currency', v_amount,
      (p ->> 'issued_on')::date, nullif(p ->> 'expires_on', '')::date, nullif(trim(p ->> 'note'), '')) returning id into v_id;
  end if;
  return v_id;
exception when unique_violation then raise exception 'You already have a guarantee with this number';
end $$;

-- Each guarantee with its last day and what is in use now
create function cst.fn_guarantees(p_tenant uuid)
returns table (id uuid, last_day date, used numeric)
language sql stable security invoker set search_path to ''
as $$
  select g.id, coalesce((select m.new_expiry from cst.guarantee_move m where m.guarantee_id = g.id and m.kind = 'EXTEND' order by m.id desc limit 1), g.expires_on),
    coalesce((select sum(case m.kind when 'USE' then m.amount else -m.amount end) from cst.guarantee_move m
      where m.guarantee_id = g.id and m.kind in ('USE', 'RELEASE') and not exists (select 1 from cst.guarantee_move r where r.reverses_id = m.id)), 0)
  from cst.guarantee g where g.tenant_id = p_tenant
$$;

create function public.fn_rcv_guarantee_move_save(p jsonb)
returns void
language plpgsql security definer set search_path to ''
as $$
declare v_t uuid := cst.fn_manager_tenant(); g cst.guarantee; s record; o cst.guarantee_move; v_kind text := p ->> 'kind'; v_amount numeric := nullif(p ->> 'amount', '')::numeric;
  v_on date := cst.fn_day(p ->> 'moved_on'); v_decl uuid := nullif(p ->> 'declaration_id', '')::uuid; v_ref text := nullif(trim(p ->> 'reference'), ''); v_new date := nullif(p ->> 'new_expiry', '')::date; v_open numeric;
begin
  select * into g from cst.guarantee where id = nullif(p ->> 'guarantee_id', '')::uuid and tenant_id = v_t for update;
  if g.id is null then raise exception 'Guarantee not found'; end if;
  select * into s from cst.fn_guarantees(v_t) x where x.id = g.id;
  if v_decl is not null and not exists (select 1 from cst.declaration d where d.id = v_decl and d.tenant_id = v_t and d.direction = 'IMPORT') then raise exception 'Declaration not found'; end if;
  if v_on < g.issued_on then raise exception 'The guarantee was not issued yet on this day'; end if;
  if v_kind = 'REVERSAL' then
    select * into o from cst.guarantee_move where id = nullif(p ->> 'reverses_id', '')::bigint and guarantee_id = g.id and kind in ('USE', 'RELEASE');
    if o.id is null then raise exception 'Only a use or a release can be reversed'; end if;
    if exists (select 1 from cst.guarantee_move r where r.reverses_id = o.id) then raise exception 'This was already reversed'; end if;
    if nullif(trim(p ->> 'note'), '') is null then raise exception 'Enter the reason'; end if;
    v_amount := o.amount; v_decl := o.declaration_id; v_open := s.used + case o.kind when 'USE' then -o.amount else o.amount end;
    if v_open < 0 then raise exception 'Reverse the release first: it gave back what this use took'; end if;
    if v_open > g.amount then raise exception 'Only % of this guarantee is free', g.amount - s.used; end if;
  elsif v_kind = 'EXTEND' then
    v_amount := null;
    if v_new is null then raise exception 'Enter the new last day'; end if;
    if v_new < g.issued_on then raise exception 'The guarantee cannot end before it is issued'; end if;
    if v_ref is null then raise exception 'Enter the reference of the letter that changes the last day'; end if;
  elsif v_kind in ('USE', 'RELEASE') then
    if coalesce(v_amount, 0) <= 0 then raise exception 'Enter an amount above 0'; end if;
    if v_kind = 'USE' then
      if v_on > s.last_day then raise exception 'The guarantee ended on %', s.last_day; end if;
      if v_amount > g.amount - s.used then raise exception 'Only % of this guarantee is free', g.amount - s.used; end if;
    else
      if v_ref is null then raise exception 'Enter the reference of the customs release: duty stays guaranteed until customs releases it'; end if;
      select coalesce(sum(case m.kind when 'USE' then m.amount else -m.amount end), 0) into v_open from cst.guarantee_move m
        where m.guarantee_id = g.id and m.kind in ('USE', 'RELEASE') and m.declaration_id is not distinct from v_decl and not exists (select 1 from cst.guarantee_move r where r.reverses_id = m.id);
      if v_amount > v_open then raise exception 'Only % is in use for this declaration', v_open; end if;
    end if;
  else raise exception 'Unknown movement';
  end if;
  insert into cst.guarantee_move (guarantee_id, tenant_id, kind, amount, new_expiry, declaration_id, moved_on, reference, note, reverses_id)
  values (g.id, v_t, v_kind, v_amount, case when v_kind = 'EXTEND' then v_new end, v_decl, v_on, v_ref, nullif(trim(p ->> 'note'), ''), o.id);
end $$;

create function public.fn_rcv_claim_save(p jsonb)
returns uuid
language plpgsql security definer set search_path to ''
as $$
declare v_t uuid := cst.fn_manager_tenant(); v_id uuid := nullif(p ->> 'id', '')::uuid; v_module text := p ->> 'module'; c cst.claim; x jsonb; d cst.declaration; v_line uuid; n int := 0;
  v_no text := nullif(trim(p ->> 'claim_no'), ''); v_cur text := nullif(upper(p ->> 'currency'), ''); v_basis numeric; v_rate numeric; v_amount numeric;
begin
  if v_id is not null then
    select * into c from cst.claim where id = v_id and tenant_id = v_t for update;
    if c.id is null then raise exception 'Claim not found'; end if;
    if c.status <> 'DRAFT' then raise exception 'Only a draft can be changed. Send the claim back first.'; end if;
    v_module := c.module;
  end if;
  if v_module is null or v_module not in ('DRW', 'EDF') then raise exception 'Choose what is claimed'; end if;
  if not public.fn_module_on(v_t, v_module) then raise exception 'This module is switched off for this organization. The Logistics Manager can switch it on in Settings.'; end if;
  if v_module = 'EDF' and nullif(trim(p ->> 'programme'), '') is null then raise exception 'Enter the name of the support programme'; end if;
  if jsonb_array_length(coalesce(p -> 'lines', '[]')) = 0 then raise exception 'Add at least one line to the claim'; end if;
  select dd.tax_currency into v_cur from cst.declaration_line l join cst.declaration dd on dd.id = l.declaration_id
    where dd.tenant_id = v_t and l.id = nullif(p -> 'lines' -> 0 ->> 'declaration_line_id', '')::uuid;
  if v_cur is null then raise exception 'Line %: choose the declaration line', 1; end if;
  if v_no is null then
    select v_module || '-' || to_char(current_date, 'YYYY') || '-' || lpad((count(*) + 1)::text, 4, '0') into v_no from cst.claim k where k.tenant_id = v_t and k.module = v_module;
  end if;
  begin
    if v_id is null then
      insert into cst.claim (tenant_id, module, claim_no, programme, currency) values (v_t, v_module, v_no, case when v_module = 'EDF' then trim(p ->> 'programme') end, v_cur) returning id into v_id;
    end if;
    update cst.claim set claim_no = v_no, programme = case when v_module = 'EDF' then trim(p ->> 'programme') end, authority = nullif(trim(p ->> 'authority'), ''), currency = v_cur,
      due_on = nullif(p ->> 'due_on', '')::date, source_id = nullif(p ->> 'source_id', '')::uuid, note = nullif(trim(p ->> 'note'), ''), prepared_by = auth.uid(), updated_at = now() where id = v_id;
  exception when unique_violation then raise exception 'You already have a claim with this number';
  end;
  delete from cst.claim_line where claim_id = v_id;
  for x in select * from jsonb_array_elements(p -> 'lines') loop
    n := n + 1; v_line := nullif(x ->> 'declaration_line_id', '')::uuid; v_basis := null; v_rate := null; v_amount := nullif(x ->> 'amount', '')::numeric;
    select dd.* into d from cst.declaration_line l join cst.declaration dd on dd.id = l.declaration_id where l.id = v_line and dd.tenant_id = v_t;
    if d.id is null then raise exception 'Line %: choose the declaration line', n; end if;
    if d.direction <> (case v_module when 'DRW' then 'IMPORT' else 'EXPORT' end) then raise exception 'Line %: duty back is for an import line, export support for an export line', n; end if;
    if d.tax_currency <> v_cur then raise exception 'Line %: one claim has one currency', n; end if;
    if v_module = 'EDF' then
      v_basis := nullif(x ->> 'basis', '')::numeric; v_rate := nullif(x ->> 'rate_pct', '')::numeric;
      if d.status <> 'RELEASED' then raise exception 'Line %: the export declaration is not released yet', n; end if;
      if cst.fn_line_value(v_line) is null then raise exception 'Line %: enter the exchange rate in the export declaration', n; end if;
      if coalesce(v_basis, 0) <= 0 or coalesce(v_rate, 0) <= 0 then raise exception 'Line %: enter the value and the rate of the programme', n; end if;
      v_amount := round(v_basis * v_rate / 100, 2);
    end if;
    if coalesce(v_amount, 0) <= 0 then raise exception 'Line %: enter an amount above 0', n; end if;
    begin
      insert into cst.claim_line (claim_id, tenant_id, declaration_line_id, basis, rate_pct, amount) values (v_id, v_t, v_line, v_basis, v_rate, v_amount);
    exception when unique_violation then raise exception 'Line %: this declaration line is in the claim twice', n;
    end;
  end loop;
  perform cst.fn_claims_hold(v_t);
  return v_id;
end $$;

create function public.fn_rcv_claim_event_save(p jsonb)
returns void
language plpgsql security definer set search_path to ''
as $$
declare v_t uuid := cst.fn_manager_tenant(); c cst.claim; m record; o cst.claim_event; act text := p ->> 'action'; v_to text; v_on date := cst.fn_day(p ->> 'happened_on');
  v_ref text := nullif(trim(p ->> 'reference'), ''); v_note text := nullif(trim(p ->> 'note'), ''); v_amount numeric := nullif(p ->> 'amount', '')::numeric; v_rej numeric := nullif(p ->> 'rejected', '')::numeric;
  allowed constant jsonb := '{"REVIEW": ["DRAFT"], "BACK": ["REVIEW", "READY"], "APPROVE": ["REVIEW"], "SUBMIT": ["READY"], "EXAMINE": ["SUBMITTED", "INFO_REQUESTED"], "ASK": ["SUBMITTED", "UNDER_REVIEW", "APPEALED"],
    "DECIDE": ["SUBMITTED", "UNDER_REVIEW", "INFO_REQUESTED", "PART_APPROVED", "APPEALED"], "APPEAL": ["PART_APPROVED", "REJECTED"], "RECEIVE": ["PART_APPROVED", "APPROVED", "APPEALED"], "WRITE_OFF": ["PART_APPROVED", "APPROVED"],
    "REVERSE": ["PART_APPROVED", "APPROVED", "REJECTED", "APPEALED", "UNDER_REVIEW"], "CLOSE": ["PART_APPROVED", "APPROVED", "REJECTED"], "CANCEL": ["DRAFT", "REVIEW", "READY", "SUBMITTED", "UNDER_REVIEW", "INFO_REQUESTED"]}';
begin
  select * into c from cst.claim where id = nullif(p ->> 'claim_id', '')::uuid and tenant_id = v_t for update;
  if c.id is null then raise exception 'Claim not found'; end if;
  if act is null or not allowed ? act then raise exception 'Unknown step'; end if;
  if not (allowed -> act) ? c.status then raise exception 'This step is not possible now. Open the claim again: it may have changed.'; end if;
  if act not in ('REVIEW', 'BACK', 'APPROVE', 'SUBMIT', 'CANCEL') and v_on < c.submitted_on then raise exception 'The day is before the claim was sent'; end if;
  select * into m from cst.fn_claim_money(c.id);
  if act not in ('DECIDE', 'RECEIVE', 'WRITE_OFF') then v_amount := null; v_rej := null; end if;
  if act in ('SUBMIT', 'DECIDE', 'RECEIVE') and v_ref is null then raise exception 'Enter the reference of the document that proves it'; end if;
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
  elsif act in ('RECEIVE', 'WRITE_OFF') then
    if coalesce(v_amount, 0) <= 0 then raise exception 'Enter an amount above 0'; end if;
    if v_amount > m.approved - m.received - m.written_off then raise exception 'Only % is still to be received', m.approved - m.received - m.written_off; end if;
    v_rej := null;
  elsif act = 'REVERSE' then
    select * into o from cst.claim_event where id = nullif(p ->> 'reverses_id', '')::bigint and claim_id = c.id and action in ('DECIDE', 'RECEIVE', 'WRITE_OFF');
    if o.id is null then raise exception 'Only a decision, a receipt or an amount written off can be reversed'; end if;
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
  end if;
  if act = 'DECIDE' or (act = 'REVERSE' and o.action = 'DECIDE') then
    v_to := case when m.approved + m.rejected = 0 then 'UNDER_REVIEW' when m.approved = m.claimed then 'APPROVED' when m.rejected = m.claimed then 'REJECTED' else 'PART_APPROVED' end;
  end if;
  insert into cst.claim_event (claim_id, tenant_id, action, from_status, to_status, amount, rejected, happened_on, reference, note, reverses_id)
  values (c.id, v_t, act, c.status, v_to, v_amount, v_rej, v_on, v_ref, v_note, o.id);
  update cst.claim set status = v_to, submitted_on = case when act = 'SUBMIT' then v_on else submitted_on end, authority_ref = case when act = 'SUBMIT' then v_ref else authority_ref end,
    due_on = case when p ? 'due_on' then nullif(p ->> 'due_on', '')::date when v_to in ('CLOSED', 'CANCELLED', 'REJECTED') then null else due_on end, updated_at = now() where id = c.id;
  perform cst.fn_claims_hold(v_t);
end $$;

create function public.fn_reg_source_save(p jsonb)
returns uuid
language plpgsql security definer set search_path to ''
as $$
declare v_id uuid := nullif(p ->> 'id', '')::uuid; v_ok boolean := coalesce((p ->> 'verified')::boolean, false);
begin
  if not public.is_platform_admin() then raise exception 'Only a portal admin can change the legal sources' using errcode = '42501'; end if;
  if nullif(trim(p ->> 'authority'), '') is null or nullif(trim(p ->> 'regulation'), '') is null or nullif(trim(p ->> 'says'), '') is null then raise exception 'Enter the authority, the law and what it says'; end if;
  if v_ok and nullif(p ->> 'url', '') is null then raise exception 'A source without a link cannot be confirmed'; end if;
  if v_id is null then
    insert into cst.reg_source (module, jurisdiction, authority, regulation, says) values (p ->> 'module', upper(p ->> 'jurisdiction'), trim(p ->> 'authority'), trim(p ->> 'regulation'), trim(p ->> 'says')) returning id into v_id;
  end if;
  update cst.reg_source set module = p ->> 'module', jurisdiction = upper(p ->> 'jurisdiction'), authority = trim(p ->> 'authority'), regulation = trim(p ->> 'regulation'), article = nullif(trim(p ->> 'article'), ''),
    says = trim(p ->> 'says'), url = nullif(trim(p ->> 'url'), ''), effective_from = nullif(p ->> 'effective_from', '')::date, effective_to = nullif(p ->> 'effective_to', '')::date,
    evidence = coalesce(nullif(p ->> 'evidence', ''), 'NONE'), review_on = nullif(p ->> 'review_on', '')::date, note = nullif(trim(p ->> 'note'), ''),
    verified_on = case when v_ok then coalesce(verified_on, current_date) end, verified_by = case when v_ok then coalesce(verified_by, auth.uid()) end, updated_at = now() where id = v_id;
  if not found then raise exception 'Source not found'; end if;
  return v_id;
end $$;

-- 7. Reading ------------------------------------------------------------------------------------------------------------------
-- Duty and taxes that are suspended now: the estimate of each import line, for the part of its goods that is still in custody
create function cst.fn_suspended(p_tenant uuid)
returns table (currency text, amount numeric, unknown bigint)
language sql stable security invoker set search_path to ''
as $$
  select coalesce(d.tax_currency, 'EGP'), round(coalesce(sum(t.amount * fx.rate * b.balance_qty / b.received_qty), 0), 2), count(*) filter (where t.amount is null or fx.rate is null)
  from goods_services.custody_balance b
  left join cst.declaration_line l on l.id = b.declaration_line_id
  left join cst.declaration d on d.id = l.declaration_id
  left join lateral (select sum(x.amount) as amount from cst.declaration_tax x where x.line_id = l.id) t on true
  left join lateral (select case when d.currency = d.tax_currency then 1 else d.fx_rate end as rate) fx on true
  where b.organization_uid = core.tenant_org(p_tenant) and b.balance_qty > 0 and b.customs_regime in ('TEMPORARY_ADMISSION', 'FREE_ZONE', 'ECONOMIC_ZONE', 'BONDED')
  group by 1
$$;

create function public.fn_rcv_home()
returns jsonb
language plpgsql stable security definer set search_path to ''
as $$
declare v_t uuid := public.current_tenant_id();
begin
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not public.fn_is_manager() then raise exception 'This page is for the Logistics Manager and admins.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'on', jsonb_build_object('CST', public.fn_module_on(v_t, 'CST'), 'DRW', public.fn_module_on(v_t, 'DRW'), 'EDF', public.fn_module_on(v_t, 'EDF')),
    'two_people', coalesce((select s.two_people from cst.compliance_setting s where s.tenant_id = v_t), true),
    'me', auth.uid(), 'is_admin', public.is_platform_admin(),
    'guarantees', coalesce((select jsonb_agg(to_jsonb(g) - 'tenant_id' - 'created_by' - 'created_at' - 'updated_at' || jsonb_build_object('last_day', x.last_day, 'used', x.used,
        'moves', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'kind', m.kind, 'amount', m.amount, 'new_expiry', m.new_expiry, 'moved_on', m.moved_on, 'reference', m.reference, 'note', m.note,
            'declaration_id', m.declaration_id, 'declaration_no', d.declaration_no, 'reverses_id', m.reverses_id, 'reversed', exists (select 1 from cst.guarantee_move r where r.reverses_id = m.id)) order by m.id desc)
          from cst.guarantee_move m left join cst.declaration d on d.id = m.declaration_id where m.guarantee_id = g.id), '[]'))
      order by x.last_day nulls last, g.guarantee_no) from cst.guarantee g join cst.fn_guarantees(v_t) x on x.id = g.id), '[]'),
    'claims', coalesce((select jsonb_agg(to_jsonb(c) - 'tenant_id' - 'created_at' - 'updated_at' || to_jsonb(m) || jsonb_build_object(
        'lines', coalesce((select jsonb_agg(jsonb_build_object('declaration_line_id', l.declaration_line_id, 'basis', l.basis, 'rate_pct', l.rate_pct, 'amount', l.amount,
            'declaration_no', d.declaration_no, 'line_no', dl.line_no, 'item_code', dl.item_code, 'description', dl.description) order by d.declaration_no, dl.line_no)
          from cst.claim_line l join cst.declaration_line dl on dl.id = l.declaration_line_id join cst.declaration d on d.id = dl.declaration_id where l.claim_id = c.id), '[]'),
        'events', coalesce((select jsonb_agg(to_jsonb(e) - 'tenant_id' - 'claim_id' - 'created_by' || jsonb_build_object('by', (select u.full_name from public.users u where u.id = e.created_by),
            'reversed', exists (select 1 from cst.claim_event r where r.reverses_id = e.id)) order by e.id desc) from cst.claim_event e where e.claim_id = c.id), '[]'))
      order by c.created_at desc) from cst.claim c cross join lateral cst.fn_claim_money(c.id) m where c.tenant_id = v_t), '[]'),
    'deadlines', coalesce((select jsonb_agg(jsonb_build_object('kind', x.kind, 'what', x.what, 'due', x.due, 'days_left', x.due - current_date) order by x.due, x.kind, x.what) from (
        select 'CUSTODY' as kind, b.item_code || ' · ' || b.lot_no as what, b.deadline as due from goods_services.custody_balance b where b.organization_uid = core.tenant_org(v_t) and b.balance_qty > 0 and b.deadline is not null
        union all select 'GUARANTEE', g.guarantee_no, x.last_day from cst.guarantee g join cst.fn_guarantees(v_t) x on x.id = g.id where x.last_day is not null and x.used > 0
        union all select 'ACID', a.acid_no, a.valid_until from cst.acid a where a.tenant_id = v_t and a.status in ('REQUESTED', 'APPROVED') and a.valid_until is not null
          and not exists (select 1 from cst.declaration d where d.acid_id = a.id and d.status in ('PAID', 'RELEASED'))
        union all select 'CLAIM', c.claim_no, c.due_on from cst.claim c where c.tenant_id = v_t and c.due_on is not null and c.status not in ('CLOSED', 'CANCELLED', 'REJECTED')
        union all select 'SOURCE', s.regulation || coalesce(' · ' || s.article, ''), s.review_on from cst.reg_source s where s.review_on is not null and public.is_platform_admin()) x), '[]'),
    'money', coalesce((select jsonb_agg(to_jsonb(y) order by y.currency) from (
        select k.currency, coalesce(max(s.amount), 0) as suspended, coalesce(max(s.unknown), 0) as suspended_unknown,
          coalesce(max(g.total), 0) as guaranteed, coalesce(max(g.used), 0) as guarantee_used, coalesce(max(g.expired), 0) as guarantee_expired,
          coalesce(max(w.paid), 0) as duty_paid, coalesce(max(w.entitled), 0) as duty_back,
          coalesce(max(c.draft), 0) as not_sent, coalesce(max(c.pending), 0) as pending, coalesce(max(c.outstanding), 0) as outstanding, coalesce(max(c.received), 0) as received,
          coalesce(max(c.refused), 0) as refused, coalesce(max(c.asked_duty), 0) as duty_claimed
        from (select n.currency from cst.fn_suspended(v_t) n union select g.currency from cst.guarantee g where g.tenant_id = v_t union select c.currency from cst.claim c where c.tenant_id = v_t
              union select d.tax_currency from cst.declaration d where d.tenant_id = v_t and d.paid_at is not null) k
        left join cst.fn_suspended(v_t) s on s.currency = k.currency
        left join (select g.currency, sum(g.amount) filter (where coalesce(x.last_day, current_date) >= current_date) as total, sum(x.used) as used, sum(x.used) filter (where x.last_day < current_date) as expired
          from cst.guarantee g join cst.fn_guarantees(v_t) x on x.id = g.id group by g.currency) g on g.currency = k.currency
        left join (select d.tax_currency as currency, sum(b.paid) as paid, sum(b.entitled) as entitled from cst.fn_drawback(v_t) b join cst.declaration_line l on l.id = b.line_id join cst.declaration d on d.id = l.declaration_id group by 1) w on w.currency = k.currency
        left join (select c.currency, sum(m.claimed) filter (where c.status in ('DRAFT', 'REVIEW', 'READY')) as draft,
            sum(m.claimed - m.approved - m.rejected) filter (where c.status not in ('DRAFT', 'REVIEW', 'READY')) as pending, sum(m.approved - m.received - m.written_off) as outstanding, sum(m.received) as received,
            sum(m.rejected) as refused, sum(m.claimed) filter (where c.module = 'DRW' and c.status <> 'REJECTED') as asked_duty
          from cst.claim c cross join lateral cst.fn_claim_money(c.id) m where c.tenant_id = v_t and c.status <> 'CANCELLED' group by c.currency) c on c.currency = k.currency
        group by k.currency) y), '[]'),
    'sources', coalesce((select jsonb_agg(to_jsonb(s) - 'created_at' - 'updated_at' - 'verified_by' order by s.module, s.regulation, s.article) from cst.reg_source s), '[]'));
end $$;

-- The lines a person chooses from: PAY = import lines and their duty, DRW = import lines with duty back, EDF = lines of exports
create function public.fn_rcv_lines(p_kind text)
returns jsonb
language plpgsql stable security definer set search_path to ''
as $$
declare v_t uuid := public.current_tenant_id();
begin
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not public.fn_is_manager() then raise exception 'This page is for the Logistics Manager and admins.' using errcode = '42501'; end if;
  if p_kind = 'DRW' then
    return coalesce((select jsonb_agg(jsonb_build_object('line_id', l.id, 'declaration_no', d.declaration_no, 'line_no', l.line_no, 'item_code', l.item_code, 'description', l.description, 'currency', d.tax_currency,
        'paid', b.paid, 'refund_pct', b.refund_pct, 'last_day', b.last_day, 'share_used', round(b.share_used, 6), 'share_proven', round(b.share_proven, 6), 'entitled', b.entitled,
        'claimed', (select coalesce(sum(x.amount), 0) from cst.claim_line x join cst.claim c on c.id = x.claim_id where x.declaration_line_id = l.id and c.module = 'DRW' and c.status not in ('CANCELLED', 'REJECTED')))
      order by b.last_day nulls last, d.declaration_no, l.line_no)
      from cst.fn_drawback(v_t) b join cst.declaration_line l on l.id = b.line_id join cst.declaration d on d.id = l.declaration_id), '[]');
  elsif p_kind = 'EDF' then
    return coalesce((select jsonb_agg(jsonb_build_object('line_id', l.id, 'declaration_no', d.declaration_no, 'line_no', l.line_no, 'item_code', l.item_code, 'description', l.description, 'quantity', l.quantity, 'uom', l.uom,
        'status', d.status, 'released_at', d.released_at, 'currency', d.tax_currency, 'value', cst.fn_line_value(l.id),
        'claimed', coalesce((select jsonb_object_agg(q.programme, q.basis) from (select upper(trim(c.programme)) as programme, sum(x.basis) as basis from cst.claim_line x join cst.claim c on c.id = x.claim_id
          where x.declaration_line_id = l.id and c.module = 'EDF' and c.status not in ('CANCELLED', 'REJECTED') group by 1) q), '{}'))
      order by d.released_at desc nulls first, d.declaration_no, l.line_no)
      from cst.declaration d join cst.declaration_line l on l.declaration_id = d.id where d.tenant_id = v_t and d.direction = 'EXPORT' and d.status <> 'CANCELLED'), '[]');
  elsif p_kind = 'PAY' then
    return coalesce((select jsonb_agg(jsonb_build_object('declaration_id', d.id, 'declaration_no', d.declaration_no, 'regime', d.regime, 'status', d.status, 'paid_on', d.paid_at::date, 'payment_ref', d.payment_ref, 'currency', d.tax_currency,
        'suspended', d.regime in ('TEMP_ADMISSION', 'FREE_ZONE', 'TRANSIT'),
        'lines', (select coalesce(jsonb_agg(jsonb_build_object('line_id', l.id, 'line_no', l.line_no, 'item_code', l.item_code, 'description', l.description,
            'duty_estimate', round(t.amount * case when d.currency = d.tax_currency then 1 else d.fx_rate end, 2), 'duty_paid', t.paid_amount) order by l.line_no), '[]')
          from cst.declaration_line l left join cst.declaration_tax t on t.line_id = l.id and t.tax_type = 'DUTY' where l.declaration_id = d.id))
      order by d.lodged_at desc nulls last, d.declaration_no) from cst.declaration d where d.tenant_id = v_t and d.direction = 'IMPORT' and d.status not in ('DRAFT', 'CANCELLED')), '[]');
  end if;
  raise exception 'Unknown list';
end $$;

-- 8. The two faults -----------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_cst_declaration_save(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v_t uuid := public.current_tenant_id(); v_id uuid := nullif(p->>'id','')::uuid; l jsonb; k jsonb; i int := 0; v_co text;
        v_dir text := case upper(coalesce(p->>'decl_type', p->>'direction', 'ICD')) when 'ECD' then 'EXPORT' when 'EXPORT' then 'EXPORT' else 'IMPORT' end;
        v_acid uuid := nullif(p->>'acid_id','')::uuid; v_acid_no text := regexp_replace(coalesce(p->>'acid_no',''), '\s', '', 'g');
        v_line uuid; v_ucr text := nullif(upper(trim(coalesce(p->>'ucr_no',''))),'');
begin
  if not public.fn_module_on(v_t, 'CST') then
    raise exception 'Customs is switched off for this organization. The Logistics Manager can switch it on in Settings.';
  end if;
  select org_uid into v_co from core.org_tenant_link where tenant_id = v_t limit 1;
  if v_dir = 'IMPORT' and v_acid is null and v_acid_no <> '' then
    if v_acid_no !~ '^[0-9]{19}$' then raise exception 'The ACID number has 19 digits'; end if;
    select id into v_acid from cst.acid where tenant_id = v_t and acid_no = v_acid_no;
    if v_acid is null then
      insert into cst.acid(tenant_id, shipment_id, acid_no, status) values (v_t, nullif(p->>'shipment_id','')::uuid, v_acid_no, 'APPROVED')
      returning id into v_acid;
    end if;
  end if;
  if v_dir = 'EXPORT' then v_acid := null; else v_ucr := null; end if;
  if coalesce(nullif(p->>'status',''),'DRAFT') not in ('DRAFT','CANCELLED') then
    if v_dir = 'IMPORT' and v_acid is null then raise exception 'Enter the ACID number before the ICD moves on from DRAFT'; end if;
    if v_dir = 'EXPORT' and v_ucr is null then raise exception 'Enter the UCR number before the ECD moves on from DRAFT'; end if;
  end if;
  if v_id is null then
    insert into cst.declaration(tenant_id, direction) values (v_t, v_dir) returning id into v_id;
  end if;
  update cst.declaration set
    shipment_id = nullif(p->>'shipment_id','')::uuid, acid_id = v_acid, ucr_no = v_ucr,
    direction = v_dir, regime = coalesce(nullif(p->>'regime',''), case v_dir when 'EXPORT' then 'EXPORT' else 'HOME_USE' end),
    declaration_no = nullif(trim(p->>'declaration_no'),''), customs_office = nullif(upper(p->>'customs_office'),''),
    currency = coalesce(nullif(upper(p->>'currency'),''),'USD'), fx_rate = nullif(p->>'fx_rate','')::numeric,
    channel = nullif(p->>'channel',''), status = coalesce(nullif(p->>'status',''),'DRAFT'),
    lodged_at = nullif(p->>'lodged_at','')::timestamptz, released_at = nullif(p->>'released_at','')::timestamptz,
    remark = nullif(p->>'remark','')
  where id = v_id;
  if not found then raise exception 'Declaration not found'; end if;
  if p ? 'lines' then
    -- a line keeps its id: customs custody, exports, paid duty and claims point to it
    begin
      delete from cst.declaration_line x where x.declaration_id = v_id
        and x.id not in (select (e->>'id')::uuid from jsonb_array_elements(p->'lines') e where coalesce(e->>'id','') <> '');
    exception when foreign_key_violation then
      raise exception 'A removed line is already in customs custody, in an export or in a claim. It has to stay in the declaration.';
    end;
    update cst.declaration_line x set line_no = -o.n
      from (select (e->>'id')::uuid as id, n from jsonb_array_elements(p->'lines') with ordinality q(e, n) where coalesce(e->>'id','') <> '') o
      where x.id = o.id and x.declaration_id = v_id and x.line_no <> o.n;
    for l in select * from jsonb_array_elements(p->'lines') loop
      i := i + 1;
      if coalesce(l->>'hs_code','') = '' then raise exception 'Line %: choose the HS code', i; end if;
      v_line := null;
      if coalesce(l->>'id','') <> '' then
        if exists (select 1 from cst.declaration_line x join goods_services.lot z on z.declaration_line_id = x.id
                   where x.id = (l->>'id')::uuid and x.declaration_id = v_id
                     and (x.item_code is distinct from nullif(l->>'item_code','') or x.quantity is distinct from round(nullif(l->>'quantity','')::numeric, 4)
                       or x.uom is distinct from nullif(upper(l->>'uom'),''))) then
          raise exception 'Line %: these goods are already in customs custody. Their code, quantity and unit cannot be changed.', i;
        end if;
        update cst.declaration_line set line_no = i, organization_uid = case when nullif(l->>'item_code','') is null then null else v_co end,
          item_code = nullif(l->>'item_code',''), description = nullif(l->>'description',''), hs_code = l->>'hs_code',
          origin_country = nullif(upper(l->>'origin_country'),''), quantity = nullif(l->>'quantity','')::numeric, uom = nullif(upper(l->>'uom'),''),
          gross_kg = nullif(l->>'gross_kg','')::numeric, net_kg = nullif(l->>'net_kg','')::numeric,
          customs_value = coalesce(nullif(l->>'customs_value','')::numeric, 0), preference = coalesce(nullif(l->>'preference',''),'NONE'),
          preference_ref = nullif(l->>'preference_ref','')
        where id = (l->>'id')::uuid and declaration_id = v_id returning id into v_line;
        delete from cst.declaration_line_invoice where declaration_line_id = v_line;
      end if;
      if v_line is null then
        insert into cst.declaration_line(declaration_id, tenant_id, line_no, organization_uid, item_code, description, hs_code, origin_country,
          quantity, uom, gross_kg, net_kg, customs_value, preference, preference_ref)
        values (v_id, v_t, i, case when nullif(l->>'item_code','') is null then null else v_co end, nullif(l->>'item_code',''),
          nullif(l->>'description',''), l->>'hs_code', nullif(upper(l->>'origin_country'),''),
          nullif(l->>'quantity','')::numeric, nullif(upper(l->>'uom'),''), nullif(l->>'gross_kg','')::numeric, nullif(l->>'net_kg','')::numeric,
          coalesce(nullif(l->>'customs_value','')::numeric, 0), coalesce(nullif(l->>'preference',''),'NONE'), nullif(l->>'preference_ref',''))
        returning id into v_line;
      end if;
      for k in select * from jsonb_array_elements(coalesce(l->'invoice_links','[]'::jsonb)) loop
        if not exists (select 1 from ops.v_invoice_line_pick v where v.id = (k->>'invoice_line_id')::uuid and v.tenant_id = v_t
                       and v.direction = case v_dir when 'EXPORT' then 'SALE' else 'PURCHASE' end) then
          raise exception 'Line %: an % links only to % invoice lines', i, case v_dir when 'EXPORT' then 'ECD' else 'ICD' end,
            case v_dir when 'EXPORT' then 'sales' else 'purchase' end;
        end if;
        insert into cst.declaration_line_invoice(declaration_line_id, invoice_line_id, tenant_id, quantity, value)
        values (v_line, (k->>'invoice_line_id')::uuid, v_t, nullif(k->>'quantity','')::numeric, nullif(k->>'value','')::numeric)
        on conflict do nothing;
      end loop;
    end loop;
  end if;
  perform cst.fn_estimate_taxes(v_id, coalesce(nullif(p->>'vat_pct','')::numeric, 14));
  return public.fn_cst_declaration_get(v_id);
end $function$;

CREATE OR REPLACE FUNCTION public.fn_cmp_icd_home(p_tenant uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'goods_services', 'core', 'public', 'pg_temp'
AS $function$
declare v_co text := goods_services.x_co(p_tenant, false); v_t uuid := coalesce(p_tenant, public.current_tenant_id());
begin
  perform goods_services.require_origin_access(v_co);
  return jsonb_build_object(
    'icds', coalesce((select jsonb_agg(jsonb_build_object(
        'declaration_id', d.id, 'declaration_no', d.declaration_no, 'regime', d.regime, 'status', d.status,
        'released_at', d.released_at, 'currency', d.currency,
        'lines', (select coalesce(jsonb_agg(jsonb_build_object(
            'line_id', l.id, 'line_no', l.line_no, 'item_code', l.item_code, 'description', l.description,
            'hs_code', l.hs_code, 'origin_country', l.origin_country, 'quantity', l.quantity, 'uom', l.uom,
            'customs_value', l.customs_value, 'preference', l.preference,
            'lot_no', b.lot_no, 'received', b.lot_no is not null, 'customs_regime', b.customs_regime,
            'written_off_qty', b.export_written_off_qty, 'released_qty', b.released_qty, 'balance_qty', b.balance_qty,
            'deadline', b.deadline,
            'used_by', (select coalesce(jsonb_agg(jsonb_build_object('consumption_id', c.consumption_id, 'qty', a.qty,
                          'as_of', c.as_of, 'output_item', c.output_item,
                          'reversed', exists (select 1 from goods_services.export_consumption r where r.organization_uid = c.organization_uid and r.reverses_id = c.consumption_id))
                          order by c.consumption_id), '[]')
                          from goods_services.export_consumption_alloc a
                          join goods_services.export_consumption c on c.organization_uid = a.organization_uid and c.consumption_id = a.consumption_id
                         where a.organization_uid = v_co and a.input_item = l.item_code and a.input_lot = b.lot_no and c.kind = 'BUILD'))
            order by l.line_no), '[]')
            from cst.declaration_line l
            left join goods_services.custody_balance b on b.organization_uid = v_co and b.declaration_line_id = l.id
           where l.declaration_id = d.id))
        order by d.released_at desc nulls last, d.declaration_no)
      from cst.declaration d
     where d.tenant_id = v_t and d.direction = 'IMPORT' and d.status <> 'CANCELLED'), '[]'));
end $function$;

CREATE OR REPLACE FUNCTION public.fn_cmp_icd_receive(p_tenant uuid, p_declaration_id uuid, p_site_code text, p_partner_uid text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'goods_services', 'core', 'public', 'pg_temp'
AS $function$
declare v_co text := goods_services.x_co(p_tenant, true); dc cst.declaration; dl cst.declaration_line; v_n int := 0; v_t uuid := coalesce(p_tenant, public.current_tenant_id()); v_qty numeric; v_base text;
begin
  perform goods_services.require_origin_access(v_co);
  select * into dc from cst.declaration where id = p_declaration_id and tenant_id = v_t;
  if dc.id is null then raise exception 'Customs declaration not found' using errcode = 'P0002'; end if;
  if dc.direction <> 'IMPORT' then raise exception 'Only import declarations (ICD) come into custody' using errcode = '22023'; end if;
  if dc.status <> 'RELEASED' or dc.released_at is null then
    raise exception 'The ICD must be released before it comes into custody' using errcode = '22023';
  end if;
  if nullif(btrim(dc.declaration_no), '') is null then raise exception 'The ICD has no number yet' using errcode = '22023'; end if;
  for dl in select * from cst.declaration_line where declaration_id = dc.id and item_code is not null order by line_no loop
    continue when exists (select 1 from goods_services.lot where organization_uid = v_co and declaration_line_id = dl.id);
    select g.base_uom into v_base from goods_services.goods_services g where g.organization_uid = v_co and g.item_code = dl.item_code;
    begin
      v_qty := goods_services.convert_qty(v_co, dl.item_code, dl.quantity, coalesce(dl.uom, v_base), v_base);
    exception when others then
      raise exception 'Line %: % cannot be counted in %, the unit of the goods. Correct the unit in the declaration.', dl.line_no, dl.uom, v_base using errcode = '22023';
    end;
    insert into goods_services.lot (organization_uid, item_code, lot_no, site_code, lot_source, qty, received_on, partner_uid,
                          origin_country, origin_basis, origin_document_ref, consignment_ref, declaration_line_id,
                          invoice_value, invoice_currency, fx_rate, fx_date)
    values (v_co, dl.item_code, upper(btrim(dc.declaration_no)) || '/' || dl.line_no, p_site_code,
            case when nullif(p_partner_uid, '') is null then 'OPENING' else 'RECEIPT' end, v_qty,
            dc.released_at::date, nullif(p_partner_uid, ''), dl.origin_country,
            case when dl.origin_country is null then 'UNKNOWN' when dl.preference <> 'NONE' then 'CERTIFICATE'
                 else 'SUPPLIER_DECLARATION' end,
            nullif(dl.preference_ref, ''), dc.ucr_no, dl.id,
            case when dl.customs_value > 0 and dc.currency is not null and dc.fx_rate is not null then dl.customs_value end,
            case when dl.customs_value > 0 and dc.currency is not null and dc.fx_rate is not null then dc.currency end,
            case when dl.customs_value > 0 and dc.currency is not null and dc.fx_rate is not null then dc.fx_rate end,
            case when dl.customs_value > 0 and dc.currency is not null and dc.fx_rate is not null
                 then coalesce(dc.assessed_at, dc.released_at)::date end);
    v_n := v_n + 1;
  end loop;
  if v_n = 0 then raise exception 'Nothing to receive: every goods/service line of this ICD is already in custody (or has no goods/service)' using errcode = '22023'; end if;
  return public.fn_cmp_icd_home(p_tenant);
end $function$;

-- 9. Rights -------------------------------------------------------------------------------------------------------------------
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname = 'public' and (p.proname like 'fn\_rcv\_%' or p.proname = 'fn_reg_source_save'))
       or (n.nspname = 'cst' and p.proname in ('fn_drawback', 'fn_line_value', 'fn_claim_money', 'fn_claims_hold', 'trg_claims_hold', 'fn_manager_tenant', 'fn_day', 'fn_guarantees', 'fn_suspended'))
       or (n.nspname = 'goods_services' and p.proname = 'guard_consumption_declaration')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    if f::text ~ '^(public\.)?fn_(rcv|reg)_' then execute format('grant execute on function %s to authenticated, service_role', f); end if;
  end loop;
end $$;

-- A form field can pick from the new tables under their own names
do $$
declare f text := pg_get_functiondef('public.fn_app_tables(text)'::regprocedure); a text := '    (''cst.declaration'',';
begin
  if position(a in f) = 0 then raise exception 'fn_app_tables is not as expected'; end if;
  execute replace(f, a, '    (''cst.claim'', ''Customs claims'', ''Customs'', ''claim_no'', ''module,programme,status''),
    (''cst.claim_event'', ''Customs claim steps'', ''Customs'', ''id'', ''action,happened_on,amount''),
    (''cst.claim_line'', ''Customs claim lines'', ''Customs'', ''id'', ''basis,rate_pct,amount''),
    (''cst.compliance_setting'', ''Customs claim settings'', ''Customs'', ''tenant_id'', ''two_people''),
    (''cst.guarantee'', ''Customs guarantees'', ''Customs'', ''guarantee_no'', ''issuer,amount,currency''),
    (''cst.guarantee_move'', ''Customs guarantee movements'', ''Customs'', ''id'', ''kind,amount,moved_on''),
    (''cst.reg_source'', ''Customs legal sources'', ''Customs'', ''id'', ''regulation,article,authority''),
' || a);
end $$;

-- 10. The sources read so far. Nobody has confirmed them yet: verified_on stays empty until a person does it on the screen.
insert into cst.reg_source (module, jurisdiction, authority, regulation, article, says, url, evidence, note)
select v.* from (values
  ('TAD', 'EG', 'Egyptian Customs Authority', 'Customs Law 207 of 2020', '33', 'Materials for production are released temporarily against a guarantee equal to the duties, and are exported within one year and six months of the release. Extensions are one year at most, all together.',
    'https://eg.andersen.com/wp-content/uploads/2025/09/Law-207-of-2020.pdf', 'SECONDARY', 'English translation by a law firm; compare with the Official Gazette.'),
  ('TAD', 'EG', 'Egyptian Customs Authority', 'Customs Law 207 of 2020', '34', 'Machinery and equipment released temporarily pay 2 % of the duty per month, 20 % per year at most; 1 % and 10 % for renewable energy.',
    'https://eg.andersen.com/wp-content/uploads/2025/09/Law-207-of-2020.pdf', 'SECONDARY', 'English translation by a law firm; compare with the Official Gazette. Not used by a calculation yet.'),
  ('DRW', 'EG', 'Egyptian Customs Authority', 'Customs Law 207 of 2020', '36', 'Duty paid on materials used in exported products is paid back when the products are exported within one year and six months of the release. The Minister may add up to one year.',
    'https://eg.andersen.com/wp-content/uploads/2025/09/Law-207-of-2020.pdf', 'SECONDARY', 'English translation by a law firm. The scheme EG-DRW has no extension yet: goods_services.entitlement_scheme.max_extension_months is empty.'),
  ('DRW', 'EG', 'Egyptian Customs Authority', 'Customs Law 207 of 2020', '37', 'Duty on foreign goods that are rejected and exported again is paid back within one year of the payment, under conditions.',
    'https://eg.andersen.com/wp-content/uploads/2025/09/Law-207-of-2020.pdf', 'SECONDARY', 'English translation by a law firm. Not covered by a claim in the app yet.'),
  ('CST', 'EG', 'Ministry of Finance', 'Ministerial Decision 548 of 2025', null, 'The ACID is valid for six months from the day it is issued, goods may stay in a warehouse for one year instead of nine months, and a circular guarantee has a fee of EGP 10,000.',
    'https://www.pwc.com/m1/en/services/tax/middle-east-tax-news-alerts/2026/amendments-egypt-customs-law.html', 'SECONDARY', 'Summary by an audit firm of a change of the executive regulation (Decree 430 of 2021).'),
  ('EDF', 'EG', 'Export Development Fund', 'Export rebate programme approved by the Cabinet', null, 'Exports of free zones are left out, and an application is accepted only when it is complete. Rates per sector are not on the page.',
    'https://sis.gov.eg/en/media-center/news/cabinet-approves-new-export-subsidy-rebate-program/', 'OFFICIAL', 'State Information Service. The page has no rate, ceiling or last day: they have to come from the Fund.'),
  ('EDF', 'EG', 'Export Development Fund', 'Export rebate programme: local content', null, 'The app checks 40 % local content (rule EG-EXPORT-SUBSIDY). No source was found for this share.', null, 'NONE', 'Ask the Export Development Fund.'),
  ('QIZ', 'US', 'US Department of Commerce', 'Qualifying Industrial Zones in Egypt', null, 'Goods enter the United States free of duty with 35 % of their value from the zone, Israel or the United States: at least 10.5 % from Israel and 11.7 % from Egypt.',
    'https://www.trade.gov/qiz-egypt', 'OFFICIAL', 'The page does not say how the periods are counted. Newspapers wrote in February 2026 about talks to lower the Israeli share.'),
  ('EZN', 'EG', 'Suez Canal Economic Zone', 'Law 83 of 2002 on economic zones, executive regulation', '20-21', 'Goods from the zone enter Egypt as imports. When a product has local and foreign parts, duty is due on the foreign parts, at the rate of the day of the declaration, and never more than the duty on the product.',
    'https://sczone.eg/uplibrary/2019/09/Law-No-83-of-2002-on-economic-zones-of-a-special-nature.pdf', 'OFFICIAL', 'English text on the site of the zone.'),
  ('EZN', 'EG', 'Suez Canal Economic Zone', 'Law 83 of 2002 on economic zones, executive regulation', '25', 'Projects give an insurance policy in favour of customs that covers duty and taxes on goods moved between bonded areas and the zone.',
    'https://sczone.eg/uplibrary/2019/09/Law-No-83-of-2002-on-economic-zones-of-a-special-nature.pdf', 'OFFICIAL', 'English text on the site of the zone.'),
  ('FZN', 'EG', 'General Authority for Investment and Free Zones', 'Investment Law 72 of 2017, free zones', null, 'Not read yet: how foreign parts are valued when goods are sold in Egypt, and how shortages are treated.', null, 'NONE', 'The page of the authority with the law did not open.')
) v (module, jurisdiction, authority, regulation, article, says, url, evidence, note) join md.cnt c on c.cnt_code = v.jurisdiction;
