-- Release 19 (programme V6.0). Goods imported for home use (FNL) never get ordinary drawback, which is for drawback imports (DRW) alone.
-- What a home use import can get back is the duty of goods that were refused for their quality and left the country again (FNL_QRR), with its own
-- papers, its own claim and its own proof. A landed cost is final only when nothing of it is missing, and a cost keeps the treatment of its own day.

-- 1. The case of goods that were refused ---------------------------------------------------------------------------------------------------
create table cst.quality_rejection (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  case_no text not null check (length(trim(case_no)) between 1 and 60),
  item_code text not null,
  lot_no text not null,
  rejected_qty numeric not null check (rejected_qty > 0),
  reason text not null check (length(trim(reason)) between 1 and 2000),
  inspected_on date not null,
  inspection_ref text not null check (length(trim(inspection_ref)) between 1 and 200),
  ncr_ref text check (length(ncr_ref) <= 200),
  rejected_on date,
  rejection_ref text check (length(rejection_ref) <= 200),
  final_on date,
  final_ref text check (length(final_ref) <= 200),
  quarantine_ref text check (length(quarantine_ref) <= 200),
  supplier_told_on date,
  supplier_ref text check (length(supplier_ref) <= 200),
  return_ref text check (length(return_ref) <= 200),
  note text check (length(note) <= 2000),
  prepared_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, case_no),
  check (rejected_on is null or (rejected_on >= inspected_on and rejection_ref is not null)),
  check (final_on is null or (rejected_on is not null and final_on >= rejected_on and final_ref is not null))
);
comment on table cst.quality_rejection is '[Goods refused for their quality|Customs|case_no|item_code,lot_no,rejected_qty] FNL_QRR: goods of a lot that were refused for their quality: inspection, report, formal rejection, final refusal, quarantine, the supplier and the permission to return them.';
comment on column cst.quality_rejection.ncr_ref is 'Number of the non-conformance report';
comment on column cst.quality_rejection.final_on is 'The day on which the goods were refused for good. Without it nothing can be claimed back.';
comment on column cst.quality_rejection.return_ref is 'Number of the permission to return the goods';
create index ix_quality_rejection_lot on cst.quality_rejection (tenant_id, item_code, lot_no);

-- Money and goods that follow from the refusal and are not the refund of customs. Only added to; taken back by a second row.
create table cst.rejection_settlement (
  id bigint generated always as identity primary key,
  rejection_id uuid not null references cst.quality_rejection (id),
  tenant_id uuid not null references core.organizations (organization_id),
  kind text not null check (kind in ('SUPPLIER_CREDIT', 'REPLACEMENT', 'RETURN_FREIGHT', 'STOCK_REVERSAL', 'VAT_ADJUSTMENT')),
  amount numeric(18, 2) not null check (amount <> 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  happened_on date not null,
  reference text not null check (length(trim(reference)) between 1 and 200),
  note text check (length(note) <= 2000),
  reverses_id bigint unique references cst.rejection_settlement (id),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
comment on table cst.rejection_settlement is '[What follows from refused goods|Customs|reference|kind,amount,currency] What the supplier gave back, replacement goods, return freight, stock taken out and VAT corrected for refused goods. Each kind stays apart from the refund of customs, which is a claim.';
create index ix_rejection_settlement_case on cst.rejection_settlement (rejection_id);
create index ix_rejection_settlement_tenant on cst.rejection_settlement (tenant_id);

alter table cst.return_export add column rejection_id uuid references cst.quality_rejection (id);
comment on column cst.return_export.rejection_id is 'The case of refused goods. Goods of a home use import always have one.';
create index ix_return_export_rejection on cst.return_export (rejection_id);

create table cst.return_departure (
  release_id bigint primary key references cst.return_export (release_id),
  tenant_id uuid not null references core.organizations (organization_id),
  departed_on date not null,
  proof_ref text not null check (length(trim(proof_ref)) between 1 and 200),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
comment on table cst.return_departure is '[Proof that goods left the country|Customs|proof_ref|departed_on] Proof that goods which were exported again really left the country, such as a bill of lading or a sailing report.';
create index ix_return_departure_tenant on cst.return_departure (tenant_id);

create trigger trg_10_append_only before update or delete on cst.rejection_settlement for each row execute function goods_services.guard_append_only();
create trigger trg_10_append_only before update or delete on cst.return_departure for each row execute function goods_services.guard_append_only();
do $$
declare t text;
begin
  foreach t in array array['quality_rejection', 'rejection_settlement', 'return_departure'] loop
    execute format('alter table cst.%I enable row level security', t);
    execute format('revoke all on cst.%I from public, anon, authenticated', t);
    execute format('grant select on cst.%I to authenticated', t);
    execute format('create policy tenant_read on cst.%I for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), ''{}''::uuid[])))', t);
    execute format('create policy "managers: read" on cst.%I as restrictive for select to authenticated using ((select public.fn_is_manager()))', t);
    execute format('create policy "modules of the person" on cst.%I as restrictive for select to authenticated using (not (select public.fn_my_module_off(''CST'')))', t);
    perform audit.fn_attach(format('cst.%I', t)::regclass, '{}');
  end loop;
end $$;

-- 2. Claims for three things that are never mixed: drawback (DRW), refused goods of home use imports (FNL), export support (EDF) ----------
alter table cst.claim drop constraint claim_module_check;
alter table cst.claim add constraint claim_module_check check (module in ('DRW', 'FNL', 'EDF'));
alter table cst.reg_source drop constraint reg_source_module_check;
alter table cst.reg_source add constraint reg_source_module_check check (module in ('CST', 'FNL', 'TAD', 'DRW', 'TMP', 'QIZ', 'EDF', 'FZN', 'EZN', 'LCM', 'COO', 'IDA', 'ICA'));

-- The invented data of the demo organizations claimed drawback on home use imports. Those imports are drawback imports from the start.
select set_config('item.origin_correction', 'on', true);
update goods_services.lot z set customs_regime = 'DRAWBACK'
  from cst.declaration_line l join cst.declaration d on d.id = l.declaration_id
  where z.declaration_line_id = l.id and z.customs_regime = 'DOMESTIC' and d.regime = 'HOME_USE' and d.tenant_id in (select a.organization_id from core.demo_account a)
    and exists (select 1 from cst.declaration_line x join cst.claim_line k on k.declaration_line_id = x.id join cst.claim c on c.id = k.claim_id and c.module = 'DRW' where x.declaration_id = d.id);
update cst.declaration d set regime = 'DRAWBACK'
  where d.regime = 'HOME_USE' and d.tenant_id in (select a.organization_id from core.demo_account a)
    and exists (select 1 from cst.declaration_line x join cst.claim_line k on k.declaration_line_id = x.id join cst.claim c on c.id = k.claim_id and c.module = 'DRW' where x.declaration_id = d.id);
select set_config('item.origin_correction', '', true);

-- An import that customs released for home use does not turn into a drawback import afterwards
create function cst.trg_home_use_stays()
returns trigger
language plpgsql set search_path to ''
as $$
begin
  raise exception 'Import % was cleared for home use. It cannot become a drawback import afterwards.', coalesce(old.declaration_no, '—') using errcode = '23514';
end $$;
create trigger trg_20_home_use_stays before update of regime on cst.declaration for each row
  when (old.regime = 'HOME_USE' and new.regime = 'DRAWBACK' and old.direction = 'IMPORT' and old.status in ('PAID', 'RELEASED')) execute function cst.trg_home_use_stays();

-- A line belongs in the claims of its own regime, whoever writes it
create function cst.trg_claim_of_regime()
returns trigger
language plpgsql security definer set search_path to ''
as $$
declare v_module text; v_regime text; v_direction text;
begin
  select c.module into v_module from cst.claim c where c.id = new.claim_id;
  select d.regime, d.direction into v_regime, v_direction from cst.declaration_line l join cst.declaration d on d.id = l.declaration_id where l.id = new.declaration_line_id;
  if v_module = 'DRW' and (v_direction <> 'IMPORT' or v_regime <> 'DRAWBACK') then
    raise exception 'Drawback is only for goods that were imported under drawback' using errcode = '23514';
  elsif v_module = 'FNL' and (v_direction <> 'IMPORT' or v_regime <> 'HOME_USE') then
    raise exception 'The refund for refused goods is only for goods that were imported for home use' using errcode = '23514';
  end if;
  return null;
end $$;
create trigger trg_60_claim_of_regime after insert or update on cst.claim_line for each row execute function cst.trg_claim_of_regime();

-- 3. What comes back -----------------------------------------------------------------------------------------------------------------------
-- Every return that still counts, with its lot, its import and its own last day. Refused goods of a home use import count when they were
-- refused for good and there is proof that they left.
create or replace function cst.fn_returns(p_tenant uuid)
returns table (release_id bigint, item_code text, lot_no text, qty numeric, import_line uuid, export_line uuid, last_day date, proven boolean)
language sql stable security invoker set search_path to ''
as $$
  select r.release_id, r.item_code, r.lot_no, r.qty, z.declaration_line_id, x.declaration_line_id, y.last_day,
    coalesce(e.status = 'RELEASED' and e.direction = 'EXPORT' and e.released_at::date <= y.last_day
      and (i.regime = 'DRAWBACK' or (x.reason = 'REJECTED' and q.final_on is not null and exists (select 1 from cst.return_departure g where g.release_id = x.release_id))), false)
  from cst.return_export x join goods_services.custody_release r on r.release_id = x.release_id
  join goods_services.lot z on z.organization_uid = r.organization_uid and z.item_code = r.item_code and z.lot_no = r.lot_no
  join cst.declaration_line il on il.id = z.declaration_line_id join cst.declaration i on i.id = il.declaration_id
  join cst.declaration_line el on el.id = x.declaration_line_id join cst.declaration e on e.id = el.declaration_id
  left join cst.quality_rejection q on q.id = x.rejection_id
  left join cst.fn_return_rule(p_tenant) y on y.line_id = z.declaration_line_id
  where x.tenant_id = p_tenant and not exists (select 1 from goods_services.custody_release b where b.organization_uid = r.organization_uid and b.reverses_id = r.release_id)
$$;

-- Drawback: drawback imports alone. The whole definition, with the regime as the only change.
create or replace function cst.fn_drawback(p_tenant uuid)
returns table (line_id uuid, paid numeric, refund_pct numeric, last_day date, share_used numeric, share_proven numeric, entitled numeric)
language sql stable set search_path to ''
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
    where d.tenant_id = p_tenant and d.direction = 'IMPORT' and d.regime = 'DRAWBACK' and d.status in ('PAID', 'RELEASED')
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
  ),
  back as (select r.import_line as id, sum(r.qty) as qty, sum(r.qty) filter (where r.proven) as proven from cst.fn_returns(p_tenant) r group by r.import_line)
  select l.id, l.paid_amount, l.refund_pct, case when l.limited then (l.last_day + make_interval(months => coalesce((select max(z.more) from lots z where z.id = l.id), 0)))::date end,
    -- least() leaves out an empty value, so nothing used has to be 0 before it
    least(1, coalesce((coalesce(u.qty, 0) + coalesce(b.qty, 0)) / nullif(s.qty, 0), 0)), p.share,
    round(l.paid_amount * p.share * coalesce(l.refund_pct, 0) / 100, 2)
  from l left join size s on s.id = l.id left join used u on u.id = l.id left join back b on b.id = l.id
  cross join lateral (select least(1, coalesce((coalesce(u.proven, 0) + coalesce(b.proven, 0)) / nullif(s.qty, 0), 0)) as share) p
$$;

-- Home use: only the goods that were refused and left again. What went into products gives nothing back here.
create function cst.fn_home_refund(p_tenant uuid)
returns table (line_id uuid, paid numeric, refund_pct numeric, last_day date, share_used numeric, share_proven numeric, entitled numeric)
language sql stable security invoker set search_path to ''
as $$
  select l.id, t.paid_amount, k.refund_pct, y.last_day, s.used, s.proven, round(t.paid_amount * s.proven * coalesce(k.refund_pct, 0) / 100, 2)
  from cst.declaration d join cst.declaration_line l on l.declaration_id = d.id
  join cst.declaration_tax t on t.line_id = l.id and t.tax_type = 'DUTY' and t.paid_amount > 0
  join cst.fn_return_rule(p_tenant) y on y.line_id = l.id
  left join lateral (select e.refund_pct from goods_services.entitlement_scheme e where e.kind = 'DRAWBACK' and e.scheme_code like d.country_code || '-%' and e.return_months is not null and e.effective_from <= d.paid_at::date
    and (e.effective_to is null or e.effective_to >= d.paid_at::date) order by e.effective_from desc limit 1) k on true
  cross join lateral (select greatest(sum(z.qty), max(case when l.uom is null or l.uom = g.base_uom then l.quantity end)) as qty
    from goods_services.lot z join goods_services.goods_services g on g.organization_uid = z.organization_uid and g.item_code = z.item_code where z.organization_uid = core.tenant_org(p_tenant) and z.declaration_line_id = l.id) q
  cross join lateral (select coalesce(sum(r.qty), 0) as qty, coalesce(sum(r.qty) filter (where r.proven), 0) as proven from cst.fn_returns(p_tenant) r where r.import_line = l.id) b
  cross join lateral (select least(1, coalesce(b.qty / nullif(q.qty, 0), 0)) as used, least(1, coalesce(b.proven / nullif(q.qty, 0), 0)) as proven) s
  where d.tenant_id = p_tenant and d.direction = 'IMPORT' and d.regime = 'HOME_USE' and d.status in ('PAID', 'RELEASED')
$$;
comment on function cst.fn_home_refund(uuid) is 'Duty of home use imports that comes back for goods refused for their quality and exported again (FNL_QRR)';

create or replace function cst.fn_claims_hold(p_tenant uuid)
returns void
language plpgsql stable set search_path to ''
as $$
declare r record;
begin
  select d.declaration_no, l.line_no, l.quantity, sum(x.qty) as qty into r from cst.fn_returns(p_tenant) x join cst.declaration_line l on l.id = x.export_line join cst.declaration d on d.id = l.declaration_id
    group by d.declaration_no, l.id, x.item_code having sum(x.qty) > coalesce(l.quantity, 0) or l.item_code is distinct from x.item_code limit 1;
  if found then
    raise exception 'Line % of export % carries %, but % of the goods of a lot are recorded as exported with it', r.line_no, r.declaration_no, trim_scale(coalesce(r.quantity, 0)), trim_scale(r.qty) using errcode = '23514';
  end if;
  if not exists (select 1 from cst.claim c where c.tenant_id = p_tenant and c.status not in ('CANCELLED', 'REJECTED')) then return; end if;
  perform cst.fn_programmes_hold(p_tenant);
  for r in
    select x.nos, x.asked, coalesce(b.entitled, 0) as may
    from (select l.declaration_line_id as id, c.module, sum(l.amount) as asked, string_agg(c.claim_no, ', ' order by c.claim_no) as nos
          from cst.claim c join cst.claim_line l on l.claim_id = c.id
          where c.tenant_id = p_tenant and c.module in ('DRW', 'FNL') and c.status not in ('CANCELLED', 'REJECTED') group by l.declaration_line_id, c.module) x
    left join (select 'DRW' as module, w.line_id, w.entitled from cst.fn_drawback(p_tenant) w union all select 'FNL', h.line_id, h.entitled from cst.fn_home_refund(p_tenant) h) b on b.line_id = x.id and b.module = x.module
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

-- The entitlement of one product, lot by lot: drawback counts drawback goods alone
create or replace function goods_services.entitlement(p_company text, p_item text, p_lot text, p_qty numeric, p_scheme text, p_export_date date)
returns table (input_item text, input_lot text, qty numeric, customs_regime text, duty numeric, deadline date, eligible boolean, amount numeric)
language plpgsql stable set search_path to 'goods_services', 'core', 'extensions', 'pg_temp'
as $$
#variable_conflict use_column
declare
  e goods_services.entitlement_scheme;
begin
  perform goods_services.require_origin_access(p_company);
  select * into e from goods_services.entitlement_scheme s
   where s.scheme_code = p_scheme and s.effective_from <= p_export_date
     and (s.effective_to is null or s.effective_to >= p_export_date);
  if e.scheme_code is null then
    raise exception 'entitlement: scheme % is not in force on %', p_scheme, p_export_date using errcode = 'P0002';
  end if;
  -- an input the scheme applies to, with a time limit, needs its release date
  perform 1 from goods_services.lot_trace(p_company, p_item, p_lot, p_qty) t
    join goods_services.lot l on l.organization_uid = p_company and l.item_code = t.item_code and l.lot_no = t.lot_no
   where t.is_leaf and l.lot_source = 'RECEIPT' and l.customs_release_date is null
     and coalesce(e.period_days, e.period_months) is not null
     and (case e.kind when 'DRAWBACK' then t.customs_regime = 'DRAWBACK' and goods_services.lot_duty_per_unit(p_company, t.item_code, t.lot_no) > 0
                      else t.customs_regime = 'TEMPORARY_ADMISSION' end);
  if found then
    raise exception 'entitlement: an imported lot inside % / % has no customs release date; the time limit runs from it', p_item, p_lot
      using errcode = '23502';
  end if;
  return query
  with t as (
    select t.item_code, t.lot_no, t.qty, t.customs_regime, l.received_on,
           round(t.qty * goods_services.lot_duty_per_unit(p_company, t.item_code, t.lot_no), 2) as duty,
           l.customs_release_date,
           (case when e.period_days is not null then l.customs_release_date + e.period_days
                 when e.period_months is not null then (l.customs_release_date + make_interval(months => e.period_months))::date end
            + make_interval(months => coalesce((select sum(x.months) from goods_services.lot_period_extension x
                                                 where x.organization_uid = p_company and x.item_code = t.item_code
                                                   and x.lot_no = t.lot_no and x.scheme_code = p_scheme), 0)::int))::date as deadline
    from goods_services.lot_trace(p_company, p_item, p_lot, p_qty) t
    join goods_services.lot l on l.organization_uid = p_company and l.item_code = t.item_code and l.lot_no = t.lot_no
    where t.is_leaf and l.lot_source = 'RECEIPT'
  )
  select t.item_code, t.lot_no, t.qty, t.customs_regime, t.duty,
         t.deadline,
         case e.kind
           when 'DRAWBACK' then t.customs_regime = 'DRAWBACK' and t.duty > 0 and (t.deadline is null or p_export_date <= t.deadline)
           else t.customs_regime = 'TEMPORARY_ADMISSION' and p_export_date <= t.deadline
         end,
         case e.kind when 'DRAWBACK' then case when t.customs_regime = 'DRAWBACK' then round(t.duty * e.refund_pct / 100, 2) else 0 end else t.duty end
  from t
  order by t.item_code, t.lot_no;
end;
$$;

-- 4. The page ------------------------------------------------------------------------------------------------------------------------------
create function public.fn_rcv_rejections()
returns jsonb
language plpgsql stable security definer set search_path to ''
as $$
declare v_t uuid := public.current_tenant_id(); v_co text;
begin
  perform public.fn_need_module('CST');
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not public.fn_is_manager() then raise exception 'This page is for the Logistics Manager and admins.' using errcode = '42501'; end if;
  v_co := core.tenant_org(v_t);
  return jsonb_build_object(
    'cases', coalesce((select jsonb_agg(to_jsonb(q) - 'tenant_id' - 'created_at' - 'updated_at' - 'prepared_by' || jsonb_build_object('uom', g.base_uom, 'by', (select u.full_name from public.users u where u.id = q.prepared_by),
        'import_no', d.declaration_no, 'import_line', l.line_no, 'regime', d.regime, 'imported_on', d.released_at::date, 'currency', d.tax_currency,
        'duty_paid', (select t.paid_amount from cst.declaration_tax t where t.line_id = l.id and t.tax_type = 'DUTY'), 'vat_paid', (select t.paid_amount from cst.declaration_tax t where t.line_id = l.id and t.tax_type = 'VAT'),
        'last_day', y.last_day, 'returned', coalesce((select sum(r.qty) from cst.fn_returns(v_t) r join cst.return_export x on x.release_id = r.release_id where x.rejection_id = q.id), 0),
        'proven', coalesce((select sum(r.qty) from cst.fn_returns(v_t) r join cst.return_export x on x.release_id = r.release_id where x.rejection_id = q.id and r.proven), 0),
        'settlements', coalesce((select jsonb_agg(to_jsonb(s) - 'tenant_id' - 'rejection_id' - 'created_at' - 'created_by' || jsonb_build_object('reversed', exists (select 1 from cst.rejection_settlement b where b.reverses_id = s.id)) order by s.id desc)
          from cst.rejection_settlement s where s.rejection_id = q.id), '[]')) order by q.created_at desc)
      from cst.quality_rejection q join goods_services.goods_services g on g.organization_uid = v_co and g.item_code = q.item_code
      join goods_services.lot z on z.organization_uid = v_co and z.item_code = q.item_code and z.lot_no = q.lot_no
      join cst.declaration_line l on l.id = z.declaration_line_id join cst.declaration d on d.id = l.declaration_id
      left join cst.fn_return_rule(v_t) y on y.line_id = l.id where q.tenant_id = v_t), '[]'),
    'lots', coalesce((select jsonb_agg(jsonb_build_object('item_code', b.item_code, 'lot_no', b.lot_no, 'left', b.balance_qty, 'uom', g.base_uom, 'import_no', d.declaration_no, 'regime', d.regime) order by b.item_code, b.lot_no)
      from goods_services.custody_balance b join cst.declaration_line l on l.id = b.declaration_line_id join cst.declaration d on d.id = l.declaration_id
      join goods_services.goods_services g on g.organization_uid = v_co and g.item_code = b.item_code
      where b.organization_uid = v_co and d.tenant_id = v_t and d.regime in ('HOME_USE', 'DRAWBACK') and b.balance_qty > 0), '[]'));
end $$;
comment on function public.fn_rcv_rejections() is 'Goods refused for their quality: the cases with their papers, and the lots that can still be refused';

create function public.fn_rcv_rejection_save(p jsonb)
returns uuid
language plpgsql security definer set search_path to ''
as $$
declare v_t uuid := cst.fn_manager_tenant(); v_co text := core.tenant_org(v_t); v_id uuid := nullif(p ->> 'id', '')::uuid; q cst.quality_rejection; z goods_services.lot; v_qty numeric := nullif(p ->> 'rejected_qty', '')::numeric;
  v_no text := nullif(trim(p ->> 'case_no'), ''); v_left numeric; v_gone numeric := 0; v_other numeric; v_day text; v_in date := nullif(p ->> 'inspected_on', '')::date;
begin
  perform public.fn_need_module('CST');
  if v_id is not null then
    select * into q from cst.quality_rejection where id = v_id and tenant_id = v_t for update;
    if q.id is null then raise exception 'Not found'; end if;
    select coalesce(sum(r.qty), 0) into v_gone from cst.fn_returns(v_t) r join cst.return_export x on x.release_id = r.release_id where x.rejection_id = v_id;
  end if;
  select * into z from goods_services.lot where organization_uid = v_co and item_code = coalesce(q.item_code, p ->> 'item_code') and lot_no = coalesce(q.lot_no, p ->> 'lot_no') for update;
  if z.declaration_line_id is null then raise exception 'Choose a lot that came with an import declaration'; end if;
  if nullif(trim(p ->> 'reason'), '') is null then raise exception 'Enter why the goods were refused'; end if;
  if v_in is null or nullif(trim(p ->> 'inspection_ref'), '') is null then raise exception 'Enter the day and the number of the quality inspection'; end if;
  if v_in < z.received_on then raise exception 'Lot % came in on %', z.lot_no, z.received_on; end if;
  foreach v_day in array array['inspected_on', 'rejected_on', 'final_on', 'supplier_told_on'] loop
    if nullif(p ->> v_day, '')::date > current_date then raise exception 'The day cannot be in the future'; end if;
  end loop;
  if nullif(p ->> 'rejected_on', '') is not null and (nullif(trim(p ->> 'rejection_ref'), '') is null or nullif(trim(p ->> 'ncr_ref'), '') is null) then raise exception 'The formal rejection needs its number and the number of the non-conformance report'; end if;
  if nullif(p ->> 'final_on', '') is not null and (nullif(p ->> 'rejected_on', '') is null or nullif(trim(p ->> 'final_ref'), '') is null) then raise exception 'The final refusal needs its number and comes after the formal rejection'; end if;
  if (p ->> 'rejected_on')::text <> '' and (p ->> 'rejected_on')::date < v_in or (p ->> 'final_on')::text <> '' and (p ->> 'final_on')::date < (p ->> 'rejected_on')::date then raise exception 'The days must follow each other: inspection, rejection, final refusal'; end if;
  if v_gone > 0 and nullif(p ->> 'final_on', '') is null then raise exception 'Goods of this case were already exported again. The final refusal has to stay.'; end if;
  if coalesce(v_qty, 0) <= 0 then raise exception 'Quantity must be more than 0'; end if;
  if v_qty < v_gone then raise exception '% of these goods were already exported again', trim_scale(v_gone); end if;
  select b.balance_qty into v_left from goods_services.custody_balance b where b.organization_uid = v_co and b.item_code = z.item_code and b.lot_no = z.lot_no;
  -- what other cases of the lot still hold back cannot be refused a second time
  select coalesce(sum(o.rejected_qty - coalesce((select sum(r.qty) from cst.fn_returns(v_t) r join cst.return_export x on x.release_id = r.release_id where x.rejection_id = o.id), 0)), 0) into v_other
    from cst.quality_rejection o where o.tenant_id = v_t and o.item_code = z.item_code and o.lot_no = z.lot_no and o.id is distinct from v_id;
  if v_qty - v_gone > coalesce(v_left, 0) - v_other then raise exception 'Only % of % can be refused: the rest was used, sold or is in another case', trim_scale(greatest(coalesce(v_left, 0) - v_other + v_gone, 0)), z.lot_no using errcode = '23514'; end if;
  if v_no is null then select coalesce(q.case_no, 'QR-' || to_char(current_date, 'YYYY') || '-' || lpad((count(*) + 1)::text, 4, '0')) into v_no from cst.quality_rejection k where k.tenant_id = v_t; end if;
  begin
    if v_id is null then
      insert into cst.quality_rejection (tenant_id, case_no, item_code, lot_no, rejected_qty, reason, inspected_on, inspection_ref)
        values (v_t, v_no, z.item_code, z.lot_no, v_qty, trim(p ->> 'reason'), v_in, trim(p ->> 'inspection_ref')) returning id into v_id;
    end if;
    update cst.quality_rejection set case_no = v_no, rejected_qty = v_qty, reason = trim(p ->> 'reason'), inspected_on = v_in, inspection_ref = trim(p ->> 'inspection_ref'), ncr_ref = nullif(trim(p ->> 'ncr_ref'), ''),
      rejected_on = nullif(p ->> 'rejected_on', '')::date, rejection_ref = nullif(trim(p ->> 'rejection_ref'), ''), final_on = nullif(p ->> 'final_on', '')::date, final_ref = nullif(trim(p ->> 'final_ref'), ''),
      quarantine_ref = nullif(trim(p ->> 'quarantine_ref'), ''), supplier_told_on = nullif(p ->> 'supplier_told_on', '')::date, supplier_ref = nullif(trim(p ->> 'supplier_ref'), ''), return_ref = nullif(trim(p ->> 'return_ref'), ''),
      note = nullif(trim(p ->> 'note'), ''), updated_at = now() where id = v_id;
  exception when unique_violation then raise exception 'You already have a case with this number';
  end;
  return v_id;
end $$;
comment on function public.fn_rcv_rejection_save(jsonb) is 'Adds or changes a case of goods that were refused for their quality';

create function public.fn_rcv_settlement_save(p jsonb)
returns bigint
language plpgsql security definer set search_path to ''
as $$
declare v_t uuid := cst.fn_manager_tenant(); s cst.rejection_settlement; v_id bigint; v_amount numeric := nullif(p ->> 'amount', '')::numeric;
begin
  perform public.fn_need_module('CST');
  if nullif(p ->> 'reverses_id', '') is not null then
    select * into s from cst.rejection_settlement where id = (p ->> 'reverses_id')::bigint and tenant_id = v_t and reverses_id is null;
    if s.id is null then raise exception 'Not found'; end if;
    if nullif(trim(p ->> 'note'), '') is null then raise exception 'Enter the reason'; end if;
    insert into cst.rejection_settlement (rejection_id, tenant_id, kind, amount, currency, happened_on, reference, note, reverses_id)
      values (s.rejection_id, v_t, s.kind, -s.amount, s.currency, current_date, s.reference, trim(p ->> 'note'), s.id) returning id into v_id;
    return v_id;
  end if;
  if not exists (select 1 from cst.quality_rejection q where q.id = nullif(p ->> 'rejection_id', '')::uuid and q.tenant_id = v_t) then raise exception 'Not found'; end if;
  if coalesce(p ->> 'kind', '') not in ('SUPPLIER_CREDIT', 'REPLACEMENT', 'RETURN_FREIGHT', 'STOCK_REVERSAL', 'VAT_ADJUSTMENT') then raise exception 'Choose what it is'; end if;
  if coalesce(v_amount, 0) <= 0 then raise exception 'Enter an amount above 0'; end if;
  if nullif(trim(p ->> 'reference'), '') is null then raise exception 'Enter the number of the paper'; end if;
  insert into cst.rejection_settlement (rejection_id, tenant_id, kind, amount, currency, happened_on, reference, note)
    values ((p ->> 'rejection_id')::uuid, v_t, p ->> 'kind', v_amount, upper(p ->> 'currency'), cst.fn_day(p ->> 'happened_on'), trim(p ->> 'reference'), nullif(trim(p ->> 'note'), '')) returning id into v_id;
  return v_id;
exception when unique_violation then raise exception 'This was already taken back';
end $$;
comment on function public.fn_rcv_settlement_save(jsonb) is 'Records what follows from refused goods beside the refund of customs, or takes it back';

create function public.fn_rcv_departure_save(p_id bigint, p_day date, p_ref text)
returns void
language plpgsql security definer set search_path to ''
as $$
declare v_t uuid := cst.fn_manager_tenant(); r record;
begin
  perform public.fn_need_module('CST');
  select c.released_on, exists (select 1 from goods_services.custody_release b where b.organization_uid = c.organization_uid and b.reverses_id = c.release_id) as undone into r
    from cst.return_export x join goods_services.custody_release c on c.release_id = x.release_id where x.release_id = p_id and x.tenant_id = v_t;
  if r.released_on is null or r.undone then raise exception 'Not found'; end if;
  if nullif(trim(p_ref), '') is null then raise exception 'Enter the number of the paper'; end if;
  if p_day is null or p_day > current_date then raise exception 'The day cannot be in the future'; end if;
  if p_day < r.released_on then raise exception 'The goods left the stock on %', r.released_on; end if;
  insert into cst.return_departure (release_id, tenant_id, departed_on, proof_ref) values (p_id, v_t, p_day, trim(p_ref));
exception when unique_violation then raise exception 'The proof was already entered';
end $$;
comment on function public.fn_rcv_departure_save(bigint, date, text) is 'Proof that goods exported again left the country';

create or replace function public.fn_rcv_return_save(p jsonb)
returns bigint
language plpgsql security definer set search_path to ''
as $$
declare v_t uuid := cst.fn_manager_tenant(); v_co text := core.tenant_org(v_t); z goods_services.lot; l cst.declaration_line; q cst.quality_rejection; v_no text; v_q numeric := nullif(p ->> 'qty', '')::numeric; v_left numeric; v_unit text;
  v_day date := cst.fn_day(p ->> 'released_on'); v_checked date := nullif(p ->> 'checked_on', '')::date; v_ref text := nullif(trim(p ->> 'check_ref'), ''); v_last date; v_id bigint; v_regime text; v_case uuid := nullif(p ->> 'rejection_id', '')::uuid;
begin
  perform public.fn_need_module('CST');
  select * into z from goods_services.lot where organization_uid = v_co and item_code = p ->> 'item_code' and lot_no = p ->> 'lot_no' for update;
  select d.regime into v_regime from cst.declaration_line x join cst.declaration d on d.id = x.declaration_id where x.id = z.declaration_line_id;
  if v_regime = 'DRAWBACK' and not public.fn_module_on(v_t, 'DRW') then raise exception 'This module is switched off for this organization. The Logistics Manager can switch it on in Settings.'; end if;
  select y.last_day into v_last from cst.fn_return_rule(v_t) y where y.line_id = z.declaration_line_id;
  if v_last is null then raise exception 'Choose a lot whose duty was paid'; end if;
  if coalesce(v_q, 0) <= 0 then raise exception 'Quantity must be more than 0'; end if;
  if coalesce(p ->> 'reason', '') not in ('NO_LOCAL_EQUIVALENT', 'REJECTED') then raise exception 'Choose why the duty comes back'; end if;
  if v_regime = 'HOME_USE' and (p ->> 'reason' <> 'REJECTED' or v_case is null) then raise exception 'Goods imported for home use only get their duty back when they were refused for their quality. Choose the case of the refusal.'; end if;
  if v_case is not null then
    select * into q from cst.quality_rejection x where x.id = v_case and x.tenant_id = v_t for update;
    if q.id is null or q.item_code <> z.item_code or q.lot_no <> z.lot_no then raise exception 'The case of the refusal is for another lot'; end if;
    if q.final_on is null then raise exception 'The goods were not refused for good yet. Enter the final refusal in the case first.'; end if;
    if q.return_ref is null then raise exception 'Enter the permission to return the goods in the case first'; end if;
    select q.rejected_qty - coalesce(sum(r.qty), 0) into v_left from cst.fn_returns(v_t) r join cst.return_export x on x.release_id = r.release_id where x.rejection_id = v_case;
    if v_q > v_left then raise exception 'Only % of the refused goods of case % are left', trim_scale(greatest(v_left, 0)), q.case_no using errcode = '23514'; end if;
  end if;
  if v_checked is null or v_ref is null then raise exception 'Enter the day and the number of the report of the customs committee that checked the goods'; end if;
  if v_checked > v_day then raise exception 'Customs checks the goods before they leave'; end if;
  if v_day < z.received_on then raise exception 'Lot % came in on %', z.lot_no, z.received_on; end if;
  if v_day > v_last then raise exception 'The last day to export these goods again was %', v_last; end if;
  select x.* into l from cst.declaration_line x join cst.declaration y on y.id = x.declaration_id where x.id = nullif(p ->> 'declaration_line_id', '')::uuid and y.tenant_id = v_t and y.direction = 'EXPORT' and y.status <> 'CANCELLED';
  if l.id is null then raise exception 'Choose the line of the export declaration'; end if;
  if l.item_code is distinct from z.item_code then raise exception 'The export line is for other goods: %', coalesce(l.item_code, '—'); end if;
  select g.base_uom into v_unit from goods_services.goods_services g where g.organization_uid = v_co and g.item_code = z.item_code;
  if l.uom <> v_unit then raise exception 'The export line is in %, the lot in %', l.uom, v_unit; end if;
  select b.balance_qty into v_left from goods_services.custody_balance b where b.organization_uid = v_co and b.item_code = z.item_code and b.lot_no = z.lot_no;
  if v_q > v_left then raise exception 'Only % of % can be taken', trim_scale(greatest(v_left, 0)), z.lot_no using errcode = '23514'; end if;
  select d.declaration_no into v_no from cst.declaration d where d.id = l.declaration_id;
  insert into goods_services.custody_release (organization_uid, item_code, lot_no, reason, qty, released_on, declaration_ref, note)
    values (v_co, z.item_code, z.lot_no, 'RE_EXPORTED_AS_IS', v_q, v_day, v_no, nullif(trim(p ->> 'note'), '')) returning release_id into v_id;
  insert into cst.return_export (release_id, tenant_id, declaration_line_id, reason, checked_on, check_ref, rejection_id) values (v_id, v_t, l.id, p ->> 'reason', v_checked, v_ref, v_case);
  return v_id;
end $$;

create or replace function public.fn_rcv_returns()
returns jsonb
language plpgsql stable security definer set search_path to ''
as $$
declare v_t uuid := public.current_tenant_id(); v_co text;
begin
  perform public.fn_need_module('CST');
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not public.fn_is_manager() then raise exception 'This page is for the Logistics Manager and admins.' using errcode = '42501'; end if;
  v_co := core.tenant_org(v_t);
  return jsonb_build_object(
    'returns', coalesce((select jsonb_agg(jsonb_build_object('id', x.release_id, 'item_code', r.item_code, 'lot_no', r.lot_no, 'qty', r.qty, 'uom', g.base_uom, 'released_on', r.released_on, 'reason', x.reason, 'checked_on', x.checked_on,
        'check_ref', x.check_ref, 'note', r.note, 'import_no', i.declaration_no, 'regime', i.regime, 'export_no', e.declaration_no, 'export_line', el.line_no, 'last_day', y.last_day, 'proven', coalesce(y.proven, false),
        'case_no', q.case_no, 'departed_on', w.departed_on, 'departure_ref', w.proof_ref, 'released', e.status = 'RELEASED',
        'by', (select u.full_name from public.users u where u.id = x.created_by), 'undone', y.release_id is null) order by x.release_id desc)
      from cst.return_export x join goods_services.custody_release r on r.release_id = x.release_id
      join goods_services.goods_services g on g.organization_uid = r.organization_uid and g.item_code = r.item_code
      join goods_services.lot z on z.organization_uid = r.organization_uid and z.item_code = r.item_code and z.lot_no = r.lot_no
      join cst.declaration_line il on il.id = z.declaration_line_id join cst.declaration i on i.id = il.declaration_id
      join cst.declaration_line el on el.id = x.declaration_line_id join cst.declaration e on e.id = el.declaration_id
      left join cst.quality_rejection q on q.id = x.rejection_id left join cst.return_departure w on w.release_id = x.release_id
      left join cst.fn_returns(v_t) y on y.release_id = x.release_id where x.tenant_id = v_t), '[]'),
    'lots', coalesce((select jsonb_agg(jsonb_build_object('item_code', b.item_code, 'lot_no', b.lot_no, 'left', b.balance_qty, 'uom', g.base_uom, 'import_no', d.declaration_no, 'regime', d.regime, 'last_day', y.last_day,
        'cases', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'case_no', q.case_no) order by q.case_no) from cst.quality_rejection q where q.tenant_id = v_t and q.item_code = b.item_code and q.lot_no = b.lot_no and q.final_on is not null), '[]')) order by y.last_day, b.item_code, b.lot_no)
      from cst.fn_return_rule(v_t) y join cst.declaration_line l on l.id = y.line_id join cst.declaration d on d.id = l.declaration_id
      join goods_services.custody_balance b on b.organization_uid = v_co and b.declaration_line_id = y.line_id and b.balance_qty > 0
      join goods_services.goods_services g on g.organization_uid = v_co and g.item_code = b.item_code), '[]'),
    'exports', coalesce((select jsonb_agg(jsonb_build_object('line_id', l.id, 'declaration_no', d.declaration_no, 'line_no', l.line_no, 'item_code', l.item_code, 'quantity', l.quantity, 'uom', l.uom) order by d.declaration_no desc, l.line_no)
      from cst.declaration d join cst.declaration_line l on l.declaration_id = d.id where d.tenant_id = v_t and d.direction = 'EXPORT' and d.status <> 'CANCELLED' and l.item_code is not null), '[]'));
end $$;

-- Claims and their lists: FNL beside DRW and EDF. Whole definitions.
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
    'on', jsonb_build_object('CST', public.fn_module_on(v_t, 'CST'), 'DRW', public.fn_module_on(v_t, 'DRW'), 'EDF', public.fn_module_on(v_t, 'EDF')),
    'two_people', coalesce((select s.two_people from cst.compliance_setting s where s.tenant_id = v_t), true),
    'notice_days', coalesce((select to_jsonb(s.notice_days) from cst.compliance_setting s where s.tenant_id = v_t), '[30, 7, 1]'), 'organization', v_t, 'me', auth.uid(), 'is_admin', public.is_platform_admin(),
    'guarantees', coalesce((select jsonb_agg(to_jsonb(g) - 'tenant_id' - 'created_by' - 'created_at' - 'updated_at' || jsonb_build_object('last_day', x.last_day, 'used', x.used,
        'moves', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'kind', m.kind, 'amount', m.amount, 'new_expiry', m.new_expiry, 'moved_on', m.moved_on, 'reference', m.reference, 'note', m.note,
            'declaration_id', m.declaration_id, 'declaration_no', d.declaration_no, 'reverses_id', m.reverses_id, 'reversed', exists (select 1 from cst.guarantee_move r where r.reverses_id = m.id)) order by m.id desc)
          from cst.guarantee_move m left join cst.declaration d on d.id = m.declaration_id where m.guarantee_id = g.id), '[]'))
      order by x.last_day nulls last, g.guarantee_no) from cst.guarantee g join cst.fn_guarantees(v_t) x on x.id = g.id), '[]'),
    'claims', coalesce((select jsonb_agg(to_jsonb(c) - 'tenant_id' - 'created_at' - 'updated_at' || to_jsonb(m) || jsonb_build_object(
        'lines', coalesce((select jsonb_agg(jsonb_build_object('declaration_line_id', l.declaration_line_id, 'basis', l.basis, 'rate_pct', l.rate_pct, 'amount', l.amount,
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
          from cst.guarantee g join cst.fn_guarantees(v_t) x on x.id = g.id group by g.currency) g on g.currency = k.currency
        left join (select d.tax_currency as currency, sum(b.paid) as paid, sum(b.entitled) filter (where b.module = 'DRW') as entitled, sum(b.entitled) filter (where b.module = 'FNL') as home_back
          from (select 'DRW' as module, z.* from cst.fn_drawback(v_t) z union all select 'FNL', h.* from cst.fn_home_refund(v_t) h) b join cst.declaration_line l on l.id = b.line_id join cst.declaration d on d.id = l.declaration_id group by 1) w on w.currency = k.currency
        left join (select c.currency, sum(m.claimed) filter (where c.status in ('DRAFT', 'REVIEW', 'READY')) as draft,
            sum(m.claimed - m.approved - m.rejected) filter (where c.status not in ('DRAFT', 'REVIEW', 'READY')) as pending, sum(m.approved - m.received - m.written_off) as outstanding, sum(m.received) as received,
            sum(m.rejected) as refused, sum(m.claimed) filter (where c.module = 'DRW' and c.status <> 'REJECTED') as asked_duty, sum(m.claimed) filter (where c.module = 'FNL' and c.status <> 'REJECTED') as asked_home
          from cst.claim c cross join lateral cst.fn_claim_money(c.id) m where c.tenant_id = v_t and c.status <> 'CANCELLED' group by c.currency) c on c.currency = k.currency
        group by k.currency) y), '[]'),
    'sources', coalesce((select jsonb_agg(to_jsonb(s) - 'created_at' - 'updated_at' - 'verified_by' order by s.module, s.regulation, s.article) from cst.reg_source s), '[]'));
end $function$;

CREATE OR REPLACE FUNCTION public.fn_rcv_claim_save(p jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := cst.fn_manager_tenant(); v_id uuid := nullif(p ->> 'id', '')::uuid; v_module text := p ->> 'module'; c cst.claim; x jsonb; d cst.declaration; v_line uuid; n int := 0;
  v_no text := nullif(trim(p ->> 'claim_no'), ''); v_cur text := nullif(upper(p ->> 'currency'), ''); v_basis numeric; v_rate numeric; v_amount numeric; g cst.support_programme;
begin
  perform public.fn_need_module('CST');
  if v_id is not null then
    select * into c from cst.claim where id = v_id and tenant_id = v_t for update;
    if c.id is null then raise exception 'Claim not found'; end if;
    if c.status <> 'DRAFT' then raise exception 'Only a draft can be changed. Send the claim back first.'; end if;
    v_module := c.module;
  end if;
  if v_module is null or v_module not in ('DRW', 'FNL', 'EDF') then raise exception 'Choose what is claimed'; end if;
  if v_module <> 'FNL' and not public.fn_module_on(v_t, v_module) then raise exception 'This module is switched off for this organization. The Logistics Manager can switch it on in Settings.'; end if;
  if v_module = 'EDF' and nullif(trim(p ->> 'programme'), '') is null then raise exception 'Enter the name of the support programme'; end if;
  if v_module = 'EDF' then
    -- a programme of the list keeps its rules, also when only its name was typed
    perform pg_advisory_xact_lock_shared(hashtextextended('cst.programmes', 0));
    select * into g from cst.support_programme where upper(trim(name)) = upper(trim(p ->> 'programme'));
  end if;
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
    update cst.claim set claim_no = v_no, programme = case when v_module = 'EDF' then coalesce(g.name, trim(p ->> 'programme')) end, programme_id = g.id, authority = nullif(trim(p ->> 'authority'), ''), currency = v_cur,
      due_on = nullif(p ->> 'due_on', '')::date, source_id = coalesce(nullif(p ->> 'source_id', '')::uuid, g.source_id), note = nullif(trim(p ->> 'note'), ''), prepared_by = auth.uid(), updated_at = now() where id = v_id;
  exception when unique_violation then raise exception 'You already have a claim with this number';
  end;
  delete from cst.claim_line where claim_id = v_id;
  for x in select * from jsonb_array_elements(p -> 'lines') loop
    n := n + 1; v_line := nullif(x ->> 'declaration_line_id', '')::uuid; v_basis := null; v_rate := null; v_amount := nullif(x ->> 'amount', '')::numeric;
    select dd.* into d from cst.declaration_line l join cst.declaration dd on dd.id = l.declaration_id where l.id = v_line and dd.tenant_id = v_t;
    if d.id is null then raise exception 'Line %: choose the declaration line', n; end if;
    if d.direction <> (case v_module when 'EDF' then 'EXPORT' else 'IMPORT' end) then raise exception 'Line %: duty back is for an import line, export support for an export line', n; end if;
    if v_module = 'DRW' and d.regime <> 'DRAWBACK' then raise exception 'Line %: drawback is only for goods that were imported under drawback', n; end if;
    if v_module = 'FNL' and d.regime <> 'HOME_USE' then raise exception 'Line %: the refund for refused goods is only for goods that were imported for home use', n; end if;
    if d.tax_currency <> v_cur then raise exception 'Line %: one claim has one currency', n; end if;
    if v_module = 'EDF' then
      v_basis := nullif(x ->> 'basis', '')::numeric; v_rate := nullif(x ->> 'rate_pct', '')::numeric;
      if d.status <> 'RELEASED' then raise exception 'Line %: the export declaration is not released yet', n; end if;
      if cst.fn_line_value(v_line) is null then raise exception 'Line %: enter the exchange rate in the export declaration', n; end if;
      if coalesce(v_basis, 0) <= 0 or coalesce(v_rate, 0) <= 0 then raise exception 'Line %: enter the value and the rate of the programme', n; end if;
      perform cst.fn_programme_line(g.id, v_line, v_rate, n);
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
end $function$;

CREATE OR REPLACE FUNCTION cst.fn_lot_duty(p_org text, p_item text, p_lot text)
 RETURNS TABLE(state text, amount numeric, refunded numeric, refund_due numeric, currency text)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select case when t.paid_amount is not null then 'PAID' when d.regime in ('TEMP_ADMISSION', 'FREE_ZONE', 'ECONOMIC_ZONE', 'TRANSIT', 'RE_EXPORT') then 'SUSPENDED' when t.amount is not null then 'ESTIMATE' else 'UNKNOWN' end,
    round(coalesce(t.paid_amount, t.amount * case when d.currency = d.tax_currency then 1 else d.fx_rate end) * q.share, 2),
    round(coalesce(r.received, 0) * q.share, 2), round(coalesce(r.due, 0) * q.share, 2), d.tax_currency
  from goods_services.lot z join cst.declaration_line l on l.id = z.declaration_line_id join cst.declaration d on d.id = l.declaration_id
  left join cst.declaration_tax t on t.line_id = l.id and t.tax_type = 'DUTY'
  cross join lateral (select z.qty / nullif(sum(o.qty), 0) as share from goods_services.lot o where o.organization_uid = z.organization_uid and o.declaration_line_id = l.id) q
  left join lateral (select sum(m.received * c.amount / nullif(m.claimed, 0)) as received, sum(greatest(m.approved - m.received - m.written_off, 0) * c.amount / nullif(m.claimed, 0)) as due
    from cst.claim_line c join cst.claim k on k.id = c.claim_id and k.module in ('DRW', 'FNL') and k.status <> 'CANCELLED' cross join lateral cst.fn_claim_money(k.id) m where c.declaration_line_id = l.id) r on true
  where z.organization_uid = p_org and z.item_code = p_item and z.lot_no = p_lot
$function$;

CREATE OR REPLACE FUNCTION cst.fn_export_uses(p_tenant uuid, p_line uuid DEFAULT NULL::uuid)
 RETURNS TABLE(line_id uuid, module text, refs text[])
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with used as (
    select c.declaration_line_id as id, c.consumption_id, z.organization_uid, z.lot_no, z.customs_regime, z.declaration_line_id as import_line, z.consignment_ref
    from goods_services.export_consumption c
    join goods_services.export_consumption_alloc a on a.organization_uid = c.organization_uid and a.consumption_id = c.consumption_id
    join goods_services.lot z on z.organization_uid = a.organization_uid and z.item_code = a.input_item and z.lot_no = a.input_lot
    where c.organization_uid = core.tenant_org(p_tenant) and c.kind = 'BUILD' and c.declaration_line_id is not null and (p_line is null or c.declaration_line_id = p_line)
      and not exists (select 1 from goods_services.export_consumption r where r.organization_uid = c.organization_uid and r.reverses_id = c.consumption_id)
  ), u as (
    select id, case customs_regime when 'TEMPORARY_ADMISSION' then 'TAD' when 'FREE_ZONE' then 'FZN' else 'EZN' end as module, lot_no as ref from used where customs_regime in ('TEMPORARY_ADMISSION', 'FREE_ZONE', 'ECONOMIC_ZONE')
    union all select x.id, 'DRW', c.claim_no from used x join cst.claim_line l on l.declaration_line_id = x.import_line join cst.claim c on c.id = l.claim_id where c.module = 'DRW' and c.status not in ('CANCELLED', 'REJECTED')
    union all select r.export_line, c.module, c.claim_no from cst.fn_returns(p_tenant) r join cst.claim_line l on l.declaration_line_id = r.import_line join cst.claim c on c.id = l.claim_id
      where c.module in ('DRW', 'FNL') and c.status not in ('CANCELLED', 'REJECTED') and (p_line is null or r.export_line = p_line)
    union all select l.declaration_line_id, 'EDF', c.claim_no from cst.claim_line l join cst.claim c on c.id = l.claim_id where c.tenant_id = p_tenant and c.module = 'EDF' and c.status not in ('CANCELLED', 'REJECTED') and (p_line is null or l.declaration_line_id = p_line)
    union all select e.declaration_line_id, 'QIZ', e.document_ref from cst.qiz_entry e where e.tenant_id = p_tenant and e.declaration_line_id is not null and (p_line is null or e.declaration_line_id = p_line)
    union all select x.id, 'COO', o.proof_no from (select distinct id, consumption_id from used) x join cst.origin_proof_line l on l.consumption_id = x.consumption_id join cst.origin_proof o on o.id = l.proof_id where o.tenant_id = p_tenant and o.status in ('DRAFT', 'CONFIRMED', 'SUSPENDED')
    union all select x.id, 'LCM', g.consignment_ref from used x join goods_services.landed_charge g on g.organization_uid = x.organization_uid and g.consignment_ref = x.consignment_ref
  )
  select u.id, u.module, array_agg(distinct u.ref order by u.ref) from u group by 1, 2
$function$;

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
        'suspended', d.regime in ('TEMP_ADMISSION', 'FREE_ZONE', 'ECONOMIC_ZONE', 'TRANSIT'),
        'lines', (select coalesce(jsonb_agg(jsonb_build_object('line_id', l.id, 'line_no', l.line_no, 'item_code', l.item_code, 'description', l.description,
            'duty_estimate', round(t.amount * case when d.currency = d.tax_currency then 1 else d.fx_rate end, 2), 'duty_paid', t.paid_amount) order by l.line_no), '[]')
          from cst.declaration_line l left join cst.declaration_tax t on t.line_id = l.id and t.tax_type = 'DUTY' where l.declaration_id = d.id))
      order by d.lodged_at desc nulls last, d.declaration_no) from cst.declaration d where d.tenant_id = v_t and d.direction = 'IMPORT' and d.status not in ('DRAFT', 'CANCELLED')), '[]');
  end if;
  raise exception 'Unknown list';
end $function$;

-- 5. Landed cost: final only when nothing is missing, and every cost with the treatment of its own day ------------------------------------
create function goods_services.fn_treatment(p_org text, p_code text, p_on date)
returns text
language sql stable set search_path to ''
as $$
  -- a cost older than the first treatment that was written down follows that first one
  select t.treatment from goods_services.charge_type t where t.organization_uid = p_org and t.charge_code = p_code
  order by (t.effective_from <= p_on and coalesce(t.effective_to, 'infinity') >= p_on) desc, case when t.effective_from <= p_on then p_on - t.effective_from else 100000 + (t.effective_from - p_on) end limit 1
$$;
comment on function goods_services.fn_treatment(text, text, date) is 'How a kind of cost is treated on the day of the cost itself';

create function goods_services.fn_lot_parts(p_org text, p_item text, p_lot text)
returns table (charge_code text, stage text, treatment text, recoverable boolean, amount numeric)
language sql stable set search_path to ''
as $$
  with runs as (
    select r.stage, max(r.run_id) as run_id from goods_services.landed_run r
    where r.organization_uid = p_org and r.consignment_ref = (select l.consignment_ref from goods_services.lot l where l.organization_uid = p_org and l.item_code = p_item and l.lot_no = p_lot)
    group by r.stage
  )
  select a.charge_code, r.stage, goods_services.fn_treatment(p_org, a.charge_code, coalesce(c.charge_date, a.fx_date)), a.recoverable, sum(a.amount_base)
  from runs r join goods_services.landed_allocation a on a.organization_uid = p_org and a.run_id = r.run_id and a.item_code = p_item and a.lot_no = p_lot
  left join goods_services.landed_charge c on c.organization_uid = a.organization_uid and c.id = a.charge_id
  where c.reverses_id is null and not exists (select 1 from goods_services.landed_charge b where b.organization_uid = a.organization_uid and b.reverses_id = a.charge_id)
  group by 1, 2, 3, 4
$$;
comment on function goods_services.fn_lot_parts(text, text, text) is 'The costs of a lot per kind and stage, split by the treatment that was in force on the day of each cost';

create or replace function goods_services.lot_landed_total(p_company text, p_item text, p_lot text, out goods_value numeric, out landed_estimate numeric, out landed_current numeric, out variance numeric, out landed_per_unit numeric, out duty_current numeric)
returns record
language plpgsql stable set search_path to 'goods_services', 'core', 'extensions', 'pg_temp'
as $$
#variable_conflict use_column
declare
  v_qty numeric;
begin
  select invoice_value * fx_rate, qty into goods_value, v_qty from goods_services.lot
   where organization_uid = p_company and item_code = p_item and lot_no = p_lot;
  select coalesce(sum(x.estimate), 0), coalesce(sum(x.now), 0), coalesce(sum(x.actual - coalesce(x.estimate, 0)), 0),
         coalesce(sum(x.now) filter (where x.charge_code in
           (select charge_code from goods_services.charge_type where organization_uid = p_company and behaviour = 'SPECIFIC')), 0)
    into landed_estimate, landed_current, variance, duty_current
    from (select p.charge_code, sum(p.amount) filter (where p.stage = 'ESTIMATE') as estimate, sum(p.amount) filter (where p.stage = 'ACTUAL') as actual, sum(p.amount) filter (where p.stage = l.stage_used) as now
      from goods_services.fn_lot_parts(p_company, p_item, p_lot) p join goods_services.lot_landed(p_company, p_item, p_lot) l on l.charge_code = p.charge_code
      where not p.recoverable and coalesce(p.treatment, '') not in ('EXPENSE', 'INCLUDED') group by p.charge_code) x;
  landed_per_unit := landed_current / v_qty;
end;
$$;

create or replace function cst.fn_lot_cost(p_org text, p_item text, p_lot text)
returns jsonb
language sql stable set search_path to ''
as $$
  select jsonb_build_object('item_code', z.item_code, 'lot_no', z.lot_no, 'quantity', z.qty, 'uom', g.base_uom, 'received_on', z.received_on, 'origin_country', z.origin_country,
    'net_kg', z.qty * g.net_weight_kg, 'goods', v.goods, 'charges', c.list, 'stock_charges', c.stock, 'expenses', c.expense,
    'duty', case when z.declaration_line_id is not null then jsonb_build_object('state', y.state, 'amount', y.amount, 'refunded', y.refunded, 'refund_due', y.refund_due, 'currency', y.currency) end,
    'missing', to_jsonb(m.list), 'final', cardinality(m.list) = 0,
    'total', w.total, 'per_unit', round(w.total / z.qty, 6))
  from goods_services.lot z join goods_services.goods_services g on g.organization_uid = z.organization_uid and g.item_code = z.item_code
  cross join lateral (select round(z.invoice_value * z.fx_rate, 2) as goods) v
  cross join lateral (select coalesce(jsonb_agg(to_jsonb(x) - 'stock' - 'expense' order by x.charge_code), '[]') as list, coalesce(sum(x.stock), 0) as stock,
      coalesce(sum(x.expense), 0) as expense, coalesce(bool_and(x.actual is not null), true) as all_actual, coalesce(bool_or(x.treatment is null), false) as untreated
    from (select a.charge_code, a.estimate, a.actual, a.current_amount as amount, a.variance, a.stage_used as stage,
        (select s.amount from goods_services.fn_lot_stages(p_org, p_item, p_lot) s where s.charge_code = a.charge_code and s.stage = 'BUDGET') as budget,
        k.treatment, k.stock, k.expense
      from goods_services.lot_landed(p_org, p_item, p_lot) a
      -- a kind whose treatment changed can have parts of both: each part counts as on its own day
      cross join lateral (select (array_agg(p.treatment order by abs(p.amount) desc))[1] as treatment, sum(p.amount) filter (where p.treatment = 'STOCK') as stock, sum(p.amount) filter (where p.treatment = 'EXPENSE') as expense
        from goods_services.fn_lot_parts(p_org, p_item, p_lot) p where p.charge_code = a.charge_code and p.stage = a.stage_used) k
      -- the duty of a declaration is read from the declaration alone
      where z.declaration_line_id is null or not exists (select 1 from goods_services.charge_type t where t.organization_uid = p_org and t.charge_code = a.charge_code and t.behaviour = 'SPECIFIC')) x) c
  left join lateral cst.fn_lot_duty(p_org, p_item, p_lot) y on true
  cross join lateral (select v.goods + c.stock + case when z.declaration_line_id is null or y.state = 'SUSPENDED' then 0 when y.currency = cst.fn_base_currency(p_org) then y.amount - y.refunded end as total) w
  -- what still has to be known before the cost is final
  cross join lateral (select array_remove(array[
      case when v.goods is null then 'VALUE' end,
      case when z.declaration_line_id is null then 'DECLARATION' when coalesce(y.state, 'UNKNOWN') = 'UNKNOWN' then 'DUTY' when y.state = 'ESTIMATE' then 'DUTY_ESTIMATE'
        when y.state = 'PAID' and y.currency is distinct from cst.fn_base_currency(p_org) then 'CURRENCY' end,
      case when not c.all_actual then 'COST_ESTIMATE' end,
      case when c.untreated then 'TREATMENT' end], null) as list) m
  where z.organization_uid = p_org and z.item_code = p_item and z.lot_no = p_lot
$$;
drop function goods_services.fn_treatment(text, text);

revoke all on function cst.trg_home_use_stays(), cst.trg_claim_of_regime(), cst.fn_home_refund(uuid), goods_services.fn_treatment(text, text, date), goods_services.fn_lot_parts(text, text, text),
  public.fn_rcv_rejections(), public.fn_rcv_rejection_save(jsonb), public.fn_rcv_settlement_save(jsonb), public.fn_rcv_departure_save(bigint, date, text) from public, anon, authenticated;
grant execute on function goods_services.fn_treatment(text, text, date), goods_services.fn_lot_parts(text, text, text), public.fn_rcv_rejections(), public.fn_rcv_rejection_save(jsonb), public.fn_rcv_settlement_save(jsonb), public.fn_rcv_departure_save(bigint, date, text) to authenticated, service_role;

-- 6. Tables that are offered in forms: a new table says itself how it is called ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_app_tables(p_code text DEFAULT NULL::text)
 RETURNS TABLE(code text, title text, grp text, cols jsonb, key_cols text[], show_cols text[])
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with known (code, title, grp, val, shown) as (values
    ('public.purchase_orders', 'Purchase orders', 'Orders', 'order_no', 'order_date,status'),
    ('public.purchase_order_lines', 'Purchase order lines', 'Orders', 'id', 'item_code,description_en,qty'),
    ('public.sales_orders', 'Sales orders', 'Orders', 'order_no', 'order_date,status'),
    ('public.sales_order_lines', 'Sales order lines', 'Orders', 'id', 'item_code,description_en,qty'),
    ('public.order_links', 'Links between orders', 'Orders', null, null),
    ('public.shipments', 'Shipments', 'Shipments', 'reference', 'description,status'),
    ('public.shipment_steps', 'Shipment steps', 'Shipments', 'id', 'status,due_at'),
    ('public.shipment_parties', 'Shipment parties', 'Shipments', 'organization_id', 'role'),
    ('public.quotations', 'Quotations', 'Shipments', 'id', 'lsp_name,carrier,total_rate'),
    ('public.documents', 'Documents', 'Shipments', 'id', 'name,status'),
    ('public.bl_checks', 'Bill of lading checks', 'Shipments', 'id', 'checked_at,discrepancy_notes'),
    ('public.unit_types', 'Cargo unit types', 'Shipments', null, null),
    ('public.form_records', 'Form answers', 'Shipments', null, null),
    ('public.map_shipments', 'Shipments on the map', 'Shipments', 'reference', 'mode,status'),
    ('public.map_places', 'Places on the map', 'Shipments', 'code', 'name,city'),
    ('ops.leg', 'Transport legs', 'Shipments', 'id', 'carrier_name,vessel_or_flight,from_code,to_code'),
    ('ops.consignment_unit', 'Containers and cargo units', 'Shipments', 'container_no', 'size_type,seal_no'),
    ('ops.shipment_cargo', 'Shipment cargo', 'Shipments', 'shipment_id', 'gross_kg,packages'),
    ('ops.shipment_line', 'Shipment lines', 'Shipments', 'id', 'quantity,uom'),
    ('ops.shipment_reference', 'Shipment reference numbers', 'Shipments', 'ref_value', 'ref_type'),
    ('ops.milestone', 'Shipment milestones', 'Shipments', 'event_code', 'planned_at,actual_at'),
    ('ops.charge', 'Shipment charges', 'Finance', 'charge_code', 'amount,currency,invoice_ref'),
    ('ops.commercial_invoice', 'Commercial invoices', 'Finance', 'invoice_no', 'invoice_date,currency'),
    ('ops.commercial_invoice_line', 'Commercial invoice lines', 'Finance', 'id', 'item_code,description,quantity'),
    ('cst.claim', 'Customs claims', 'Customs', 'claim_no', 'module,programme,status'),
    ('cst.claim_event', 'Customs claim steps', 'Customs', 'id', 'action,happened_on,amount'),
    ('cst.claim_file', 'Papers of customs claims', 'Customs', 'file_name', 'kind,created_at'),
    ('cst.claim_line', 'Customs claim lines', 'Customs', 'id', 'basis,rate_pct,amount'),
    ('cst.compliance_setting', 'Customs claim settings', 'Customs', 'tenant_id', 'two_people'),
    ('cst.guarantee', 'Customs guarantees', 'Customs', 'guarantee_no', 'issuer,amount,currency'),
    ('cst.guarantee_move', 'Customs guarantee movements', 'Customs', 'id', 'kind,amount,moved_on'),
    ('cst.reg_source', 'Customs legal sources', 'Customs', 'id', 'regulation,article,authority'),
    ('cst.component_certificate', 'Component certificates', 'Customs', 'certificate_no', 'item_code,quantity,status'),
    ('cst.component_tax', 'Taxes of component certificates', 'Customs', 'tax_type', 'base,rate_pct,paper,amount'),
    ('cst.component_line', 'Component certificate lines', 'Customs', 'id', 'item_code,quantity,value'),
    ('cst.custody_count', 'Custody counts', 'Customs', 'lot_no', 'item_code,counted,book'),
    ('cst.custody_period', 'Custody periods', 'Customs', 'first_day', 'last_day,regime,status'),
    ('cst.machine_payment', 'Charges paid for machinery', 'Customs', 'receipt', 'paid_on,amount'),
    ('cst.machine_rule', 'Charge rules for machinery', 'Customs', 'id', 'kind,month_pct,year_pct,effective_from'),
    ('cst.machine_stay', 'Machinery released temporarily', 'Customs', 'name', 'kind,left_on,left_ref'),
    ('cst.origin_proof', 'Proofs of origin', 'Customs', 'proof_no', 'kind,origin_country,valid_until'),
    ('cst.origin_proof_line', 'Proof of origin lines', 'Customs', 'id', 'item_code,quantity,lot_no'),
    ('cst.qiz_facility', 'Factories in qualified zones', 'Customs', 'name', 'zone,qualification_no,valid_to'),
    ('cst.qiz_rule', 'Rules of qualified zones', 'Customs', 'rule_code', 'min_pct,effective_from'),
    ('cst.qiz_period', 'Periods of qualified zones', 'Customs', 'id', 'first_day,last_day,status'),
    ('cst.qiz_entry', 'Exports and purchases of qualified zones', 'Customs', 'document_ref', 'kind,day,amount'),
    ('cst.regime_pair', 'Which regimes go together', 'Customs', 'id', 'module_a,module_b,answer'),
    ('cst.support_programme', 'Export support programmes', 'Customs', 'name', 'exports_from,apply_by,ceiling'),
    ('cst.support_rate', 'Rates of export support', 'Customs', 'id', 'sector,hs_prefix,rate_pct'),
    ('cst.zone_move', 'Movements in a zone', 'Customs', 'id', 'kind,item_code,qty,moved_on'),
    ('cst.zone_order', 'Production orders in a zone', 'Customs', 'order_no', 'item_code,planned,produced,status'),
    ('cst.return_export', 'Goods exported again', 'Customs', 'release_id', 'reason,checked_on,check_ref'),
    ('cst.last_day_notice', 'Messages before a last day', 'Customs', 'id', 'kind,what,due,step'),
    ('cst.zone_licence', 'Licences in a zone', 'Customs', 'licence_no', 'zone_name,activity,valid_to'),
    ('cst.zone_licence_goods', 'Goods of a zone licence', 'Customs', 'item_code', 'licence_id'),
    ('cst.valuation_rule', 'Valuation rules', 'Customs', 'id', 'regime,basis,effective_from'),
    ('cst.declaration', 'Customs declarations', 'Customs', 'declaration_no', 'decl_type,status'),
    ('cst.declaration_line', 'Customs declaration lines', 'Customs', 'id', 'item_code,description,hs_code'),
    ('cst.declaration_line_invoice', 'Invoice lines on customs declarations', 'Customs', null, null),
    ('cst.declaration_tax', 'Customs duties and taxes', 'Customs', 'id', 'tax_type,amount'),
    ('cst.acid', 'ACID numbers', 'Customs', 'acid_no', 'status,valid_until'),
    ('core.organizations', 'Organizations', 'Organization', 'org_uid', 'legal_name_en,country_code'),
    ('core.org_identifiers', 'Organization registration numbers', 'Organization', 'id_value', 'id_scheme,country_code'),
    ('core.org_locations', 'Organization sites', 'Organization', 'id', 'name_en,city_name,country_code'),
    ('core.org_type', 'Organization types', 'Organization', 'code', 'name_en'),
    ('core.org_role', 'Roles of organizations', 'Organization', null, null),
    ('core.org_role_type', 'Organization role types', 'Organization', 'code', 'label_en'),
    ('core.tax_id_formats', 'Tax number formats', 'Organization', 'country_code', null),
    ('core.organization_partners', 'External organization records', 'External organizations', 'internal_code', 'display_name,status'),
    ('core.organization_partner_roles', 'External organization terms', 'External organizations', 'id', 'role_code,currency,payment_terms_code'),
    ('public.partner_contacts', 'External organization contacts', 'External organizations', 'full_name', 'job_title,email'),
    ('public.role_terms', 'Default commercial terms', 'External organizations', 'id', 'currency,incoterm,payment_terms'),
    ('public.users', 'Users', 'Organization', 'full_name', 'email'),
    ('public.departments', 'Departments', 'Organization', 'code', 'name'),
    ('public.functions', 'Job functions', 'Organization', 'name', 'module_code'),
    ('public.user_departments', 'Users in departments', 'Organization', null, null),
    ('public.org_units', 'Organization units', 'Organization', null, null),
    ('public.contact_points', 'Phones and e-mail addresses', 'Organization', 'value', 'channel'),
    ('public.tenants', 'Portal customers', 'Organization', 'id', 'status'),
    ('public.tenant_entities', 'Legal entities', 'Organization', null, null),
    ('public.modules', 'Modules', 'Processes', 'code', 'name'),
    ('public.templates', 'Process templates', 'Processes', 'id', 'name'),
    ('public.phases', 'Process phases', 'Processes', 'id', 'name'),
    ('public.steps', 'Process steps', 'Processes', 'id', 'name'),
    ('public.document_types', 'Document types on steps', 'Processes', null, null),
    ('public.organization_document_types', 'Document types per organization', 'Processes', null, null),
    ('public.cities', 'Cities', 'General', 'name', 'country_code'),
    ('public.languages', 'Languages', 'General', 'code', null),
    ('intel.airports', 'Airports', 'Transport', 'iata_code', 'name,municipality,country_code'),
    ('intel.aviation_data', 'Flights', 'Transport', 'flight_number', 'airline_name,origin_airport,destination_airport'),
    ('intel.maritime_data', 'Vessels', 'Transport', 'vessel_name', 'imo,mmsi'),
    ('intel.watchlist', 'Tracked flights, vessels and containers', 'Transport', 'ref_value', 'kind'),
    ('intel.track_points', 'Position history', 'Transport', null, null),
    ('intel.aviation_weather', 'Airport weather', 'Transport', 'station_icao', null),
    ('goods_services.goods_services', 'Goods and services, all details', 'Goods & Services', 'item_code', 'description,base_uom'),
    ('goods_services.goods_services_type', 'Types of goods and services', 'Goods & Services', 'type_code', 'name_en'),
    ('goods_services.goods_services_category', 'Categories of goods and services', 'Goods & Services', 'category_code', 'name_en'),
    ('goods_services.goods_services_supplier', 'Goods and services per vendor', 'Goods & Services', 'item_code', null),
    ('goods_services.goods_services_customer', 'Goods and services per customer', 'Goods & Services', 'item_code', null),
    ('goods_services.goods_services_site', 'Goods and services per site', 'Goods & Services', 'item_code', 'site_code'),
    ('goods_services.goods_services_pack', 'Packing of goods', 'Goods & Services', 'pack_code', 'item_code'),
    ('goods_services.goods_services_trade', 'Trade data of goods', 'Goods & Services', 'item_code', null),
    ('goods_services.goods_services_manufacture', 'Production data of goods', 'Goods & Services', 'item_code', null),
    ('goods_services.goods_services_service', 'Service details', 'Goods & Services', 'item_code', null),
    ('goods_services.goods_services_substitute', 'Substitutes of goods', 'Goods & Services', 'substitute_code', 'item_code'),
    ('goods_services.goods_services_uom_conversion', 'Unit conversions of goods', 'Goods & Services', 'alt_uom', 'item_code'),
    ('goods_services.recipe', 'Bills of material', 'Goods & Services', 'recipe_id', 'item_code,version,status'),
    ('goods_services.recipe_line', 'Bill of material lines', 'Goods & Services', 'component_code', 'recipe_id,line_no'),
    ('goods_services.site', 'Stock sites', 'Stock', 'site_code', 'name_en'),
    ('goods_services.lot', 'Stock lots', 'Stock', 'lot_no', 'item_code,qty'),
    ('goods_services.serial', 'Serial numbers', 'Stock', 'serial_no', 'item_code'),
    ('goods_services.stock_move', 'Stock movements', 'Stock', 'id', 'item_code,move_type,qty'),
    ('ops.contract', 'Contracts', 'Finance', 'party_name', 'contract_no,valid_from,valid_to'),
    ('ops.tariff_line', 'Tariff lines', 'Finance', 'id', 'svc_code,port_code,container_size,free_days'),
    ('ops.tariff_step', 'Tariff prices', 'Finance', 'line_id', 'from_day,per_day'),
    ('goods_services.price_list', 'Price lists', 'Finance', 'price_list_code', 'name_en,currency'),
    ('goods_services.purchase_price', 'Purchase prices', 'Finance', 'id', 'item_code,currency'),
    ('goods_services.sales_price', 'Sales prices', 'Finance', 'id', 'item_code,currency'),
    ('goods_services.standard_cost', 'Standard costs', 'Finance', 'item_code', null),
    ('goods_services.charge_type', 'Landed cost charge types', 'Finance', 'charge_code', 'name_en'),
    ('goods_services.landed_charge', 'Landed cost charges', 'Finance', null, null),
    ('goods_services.goods_services_file', 'Files of goods', 'Goods & Services', 'file_name', 'item_code'),
    ('goods_services.recipe_approval', 'Bill of material approvals', 'Goods & Services', 'approval_id', 'recipe_id'),
    ('goods_services.recipe_line_formula', 'Bill of material formulas', 'Goods & Services', 'recipe_id', 'line_no'),
    ('goods_services.recipe_line_loss', 'Bill of material losses', 'Goods & Services', 'recipe_id', 'line_no,loss_class,loss_pct'),
    ('goods_services.recipe_line_matrix', 'Bill of material quantity tables', 'Goods & Services', 'recipe_id', 'line_no'),
    ('goods_services.recipe_line_rule', 'Bill of material rules', 'Goods & Services', 'recipe_id', 'line_no,rule_no'),
    ('goods_services.recipe_line_variant_qty', 'Bill of material quantities per variant', 'Goods & Services', 'recipe_id', 'line_no,axis_code,axis_value'),
    ('goods_services.routing', 'Production routes', 'Goods & Services', 'routing_code', 'name_en'),
    ('goods_services.routing_step', 'Production route steps', 'Goods & Services', 'step_no', 'routing_code'),
    ('goods_services.size_pack', 'Size packs', 'Goods & Services', 'pack_code', 'name_en'),
    ('goods_services.size_pack_line', 'Size pack lines', 'Goods & Services', 'variant_code', 'pack_code'),
    ('goods_services.variant_axis', 'Variant kinds', 'Goods & Services', 'axis_code', 'parent_code'),
    ('goods_services.variant_scale', 'Size and color scales', 'Goods & Services', 'scale_code', 'name_en'),
    ('goods_services.variant_scale_value', 'Sizes and colors', 'Goods & Services', 'value_code', 'scale_code'),
    ('goods_services.lot_consumption', 'Quantities taken from lots', 'Stock', null, null),
    ('goods_services.lot_period_extension', 'Extended storage periods of lots', 'Stock', 'id', 'item_code,lot_no'),
    ('goods_services.custody_release', 'Releases from customs custody', 'Customs', 'release_id', 'item_code,lot_no'),
    ('goods_services.entitlement_claim', 'Duty relief claims', 'Customs', 'id', 'scheme_code,status'),
    ('goods_services.entitlement_claim_line', 'Duty relief claim lines', 'Customs', null, null),
    ('goods_services.export_consumption', 'Materials used in exports', 'Customs', 'consumption_id', null),
    ('goods_services.export_consumption_line', 'Lines of materials used in exports', 'Customs', 'consumption_id', 'line_no'),
    ('goods_services.export_consumption_alloc', 'Lots used in exports', 'Customs', 'consumption_id', 'line_no,input_lot'),
    ('goods_services.organization_duty_override', 'Own customs duty rates', 'Customs', 'hs_code', null),
    ('goods_services.origin_determination', 'Origin results', 'Customs', 'id', 'item_code,scheme_code'),
    ('goods_services.origin_group_country', 'Countries of trade agreements', 'Customs', 'country_code', 'scheme_code,group_code'),
    ('goods_services.scheme_loss_treatment', 'Loss rules of duty relief schemes', 'Customs', 'scheme_code', 'subject'),
    ('goods_services.conversion_cost', 'Production costs', 'Finance', 'item_code', 'element'),
    ('goods_services.cost_run', 'Cost calculations', 'Finance', 'run_id', null),
    ('goods_services.lot_packing', 'Packing of received goods', 'Goods & Services', 'item_code', 'lot_no,packages,pallets,order_ref'),
    ('goods_services.lot_container', 'Containers of received goods', 'Goods & Services', 'item_code', 'lot_no,container_no,feet,qty'),
    ('ops.contract_price', 'Prices of contracts', 'Finance', 'charge_code', 'basis,price,minimum'),
    ('goods_services.landed_run', 'Landed cost calculations', 'Finance', 'run_id', null),
    ('goods_services.landed_allocation', 'Landed cost per item', 'Finance', 'item_code', 'run_id'),
    ('goods_services.duty_rate', 'Customs duty rates', 'Customs', 'hs_code', 'country_code'),
    ('goods_services.origin_scheme', 'Trade agreements', 'Customs', 'scheme_code', 'name_en'),
    ('goods_services.origin_rule', 'Rules of origin', 'Customs', 'rule_code', 'scheme_code,hs_prefix'),
    ('goods_services.entitlement_scheme', 'Duty relief schemes', 'Customs', 'scheme_code', 'name_en')
  ), app as (
    select r.oid, n.nspname || '.' || r.relname as code, r.relname
      from pg_class r join pg_namespace n on n.oid = r.relnamespace
     where r.relkind in ('r', 'p') and not r.relispartition and r.relrowsecurity
       and n.nspname in ('public', 'core', 'cst', 'ops', 'goods_services', 'intel')
       and (p_code is null or n.nspname || '.' || r.relname = p_code)
       and has_schema_privilege(n.oid, 'usage') and has_any_column_privilege(r.oid, 'select')
       -- the machinery of the app: rights, sessions, mail, logs, keys, settings, texts and the builder itself
       and r.relname !~ '^(account_|act_as_|agent_|aim_|api_|app_|auth_|cache_|deploy_|email_|field_|mdx_|nav_|rpt_|site_|sync_|ui_|wa_|wecom_|workflow_|step_|user_(mail|whats|sess)|session_|map_sim)'
       and r.relname !~ '(_log|_logs|_history|_settings|_job|_jobs|_state|_locks|_counters|_names|_translations|_texts|_queue|_mailboxes|_email_links|_code_link|_tenant_link)$'
       and r.relname not in ('data_quality_score', 'director_organizations', 'effective_access', 'grant_scopes', 'memberships', 'order_import_profiles',
                             'organization_columns', 'organization_connections', 'organization_party_departments', 'organization_signups', 'organization_upgrade_requests',
                             'permissions', 'portal_invites', 'portal_roles', 'role_grants', 'role_permissions', 'shipment_flow', 'system_tools', 'tenant_connections',
                             'tool_runs', 'goods_services_xref')
  ), col as (
    select a.oid, jsonb_agg(jsonb_build_object('n', c.attname, 't', 'text') order by c.attnum) as cols, array_agg(c.attname::text order by c.attnum) as names
      from app a join pg_attribute c on c.attrelid = a.oid and c.attnum > 0 and not c.attisdropped
     where has_column_privilege(a.oid, c.attnum, 'select')
       and c.atttypid = any (array['text', 'varchar', 'bpchar', 'uuid', 'int2', 'int4', 'int8', 'numeric', 'float4', 'float8', 'bool', 'date', 'timestamp', 'timestamptz', 'time']::regtype[]
                             || array(select t.oid::regtype from pg_type t where t.typtype in ('e', 'd')))
       and c.attname !~ '(password|secret|token|hash|storage_path)'
     group by a.oid
  )
  select a.code, coalesce(k.title, m.v[1], initcap(left(replace(a.relname, '_', ' '), 1)) || substr(replace(a.relname, '_', ' '), 2)), coalesce(k.grp, m.v[2], 'Other tables'), c.cols,
         array[case when coalesce(k.val, m.v[3]) = any (c.names) then coalesce(k.val, m.v[3]) else c.names[1] end],
         case when coalesce(k.shown, m.v[4]) is not null then array(select s from unnest(string_to_array(coalesce(k.shown, m.v[4]), ',')) with ordinality u (s, i) where s = any (c.names) order by i)
              else array(select s from unnest(c.names) with ordinality u (s, i) where s ~ '(^|_)(name|name_en|description|title|label)$' and s is distinct from k.val order by i limit 2) end
    from app a join col c on c.oid = a.oid left join known k on k.code = a.code
    -- a table that is not in the list says it at the start of its own comment: [title|group|column to save|columns shown]
    cross join lateral (select regexp_match(obj_description(a.oid, 'pg_class'), '^\[([^|\]]+)\|([^|\]]+)\|([^|\]]+)\|([^\]]*)\]') as v) m
   order by coalesce(k.grp, m.v[2]) is null, 3, 2
$function$;

select public.fn_app_change_note('Customs', 'Home use and drawback are apart now. On the page /customs/claims, drawback is only for goods that were imported under drawback. Goods imported for home use get their duty back in one case only: they were refused for their quality, returned, and proven to have left the country. The new tab REFUSED GOODS keeps the case (inspection, rejection, final refusal, permission to return), what follows from it with the supplier, freight, stock and VAT, and the steps that are still missing. Module FNL.');
select public.fn_app_change_note('Landed cost', 'The cost of a lot is final only when nothing is missing. The page /customs/landed-cost now says what is missing: the duty is not known, it is an estimate or in another currency, the value of the goods is not there, or a kind of cost has no treatment.');
