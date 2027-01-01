set local lock_timeout = '3s';
-- Reconciliation (docs/adr/0110): eleven reconciliations on one page, read from the pages that do the work, in fifteen statuses; the statement of the bank for a guarantee.

-- 1. What the bank says is used of a guarantee -----------------------------------------------------------------------------------------------

create table cst.guarantee_statement (id uuid primary key, tenant_id uuid not null references core.organizations (organization_id), guarantee_id uuid not null references cst.guarantee (id) on delete cascade, on_day date not null, used numeric(18, 2) not null check (used >= 0), our_used numeric(18, 2) not null,
  reference text not null check (length(btrim(reference)) between 1 and 200), note text check (length(note) between 1 and 2000), created_by uuid default auth.uid(), created_at timestamptz not null default now(), undone_at timestamptz, undone_by uuid, undone_why text check (length(undone_why) between 1 and 1000), check ((undone_at is null) = (undone_why is null)));
create unique index on cst.guarantee_statement (guarantee_id, on_day) where undone_why is null;
create index on cst.guarantee_statement (tenant_id);
comment on table cst.guarantee_statement is '[Statements of guarantees|Customs|reference|guarantee_id,on_day,used,our_used,reference] What the bank or the insurer says is used of a guarantee on a day, beside what the app had on the same day. A statement is taken back with a reason, never changed.';
alter table cst.guarantee_statement enable row level security;
revoke all on cst.guarantee_statement from public, anon, authenticated;
grant select on cst.guarantee_statement to authenticated;
create policy tenant_read on cst.guarantee_statement for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), '{}'::uuid[])));
create policy "managers: read" on cst.guarantee_statement as restrictive for select to authenticated using ((select public.fn_is_manager()));
create policy "modules of the person" on cst.guarantee_statement as restrictive for select to authenticated using (not (select public.fn_my_module_off('CST')));
select audit.fn_attach('cst.guarantee_statement'::regclass);
select ops.fn_text_fields_add(array['cst.guarantee_statement|tenant_id|note,undone_why']);

-- what was used of a guarantee at the end of a day
create function cst.fn_guarantee_used(p_guarantee uuid, p_day date) returns numeric language sql stable set search_path to '' as $$
  select coalesce(sum(case m.kind when 'USE' then m.amount else -m.amount end), 0) from cst.guarantee_move m
  where m.guarantee_id = p_guarantee and m.kind in ('USE', 'RELEASE', 'CLAIM') and m.moved_on <= p_day and not exists (select 1 from cst.guarantee_move r where r.reverses_id = m.id) $$;

-- 2. The rows of all reconciliations ---------------------------------------------------------------------------------------------------------

-- code = the reconciliation, part = what the row is, n = lines that differ or are not counted
create function cst.fn_reconciliation_rows(p_tenant uuid) returns table (code text, part text, ref text, item text, status text, quantity numeric, uom text, amount numeric, currency text, due date, n bigint, of text) language sql stable set search_path to '' as $$
  with org as materialized (select core.tenant_org(p_tenant) as uid),
    held as materialized (select d.id as declaration_id, d.declaration_no, d.shipment_id, d.tax_currency, l.id, l.line_no, l.item_code, l.quantity, l.uom,
        case d.regime when 'TEMP_ADMISSION' then 'TAD' when 'TEMP_IMPORT' then 'TMP' when 'FREE_ZONE' then 'FZN' when 'ECONOMIC_ZONE' then 'EZN' when 'BONDED' then 'BWH' else 'TRN' end as code
      from cst.declaration d join cst.declaration_line l on l.declaration_id = d.id where d.tenant_id = p_tenant and d.direction = 'IMPORT' and d.status not in ('DRAFT', 'CANCELLED') and d.regime in ('TEMP_ADMISSION', 'TEMP_IMPORT', 'FREE_ZONE', 'ECONOMIC_ZONE', 'BONDED', 'TRANSIT')),
    duty as materialized (select o.line_id, sum(o.suspended) as suspended from cst.fn_obligations(p_tenant) o group by 1),
    waits as materialized (select u.item_code, u.lot_no, sum(u.used - u.accepted) as waits, sum(u.letter - u.accepted) as letter, sum(u.submitted) as submitted, sum(u.accepted) as accepted from cst.fn_tad_use(p_tenant) u group by 1, 2),
    stock as materialized (select b.declaration_line_id as id, sum(b.received_qty) as received, sum(b.balance_qty) as here, sum(b.export_written_off_qty + b.released_qty + coalesce(b.consumed_qty, 0)) as gone, sum(coalesce(w.waits, 0)) as waits, sum(coalesce(w.letter, 0)) as letter, sum(coalesce(w.submitted, 0)) as submitted,
        sum(coalesce(w.accepted, 0)) as accepted, min(b.deadline) filter (where b.balance_qty > 0 or w.waits > 0) as due, min(g.base_uom) as uom
      from goods_services.custody_balance b left join waits w on w.item_code = b.item_code and w.lot_no = b.lot_no left join goods_services.goods_services g on g.organization_uid = b.organization_uid and g.item_code = b.item_code
      where b.organization_uid = (select uid from org) and b.declaration_line_id is not null group by 1),
    asked as materialized (select distinct on (x.line_id) x.line_id, a.status from cst.tad_application_line x join cst.tad_application a on a.id = x.application_id where a.tenant_id = p_tenant and a.status <> 'WITHDRAWN' order by x.line_id, a.created_at desc),
    secured as materialized (select m.declaration_id, sum(case m.kind when 'USE' then m.amount else -m.amount end) as used from cst.guarantee_move m where m.tenant_id = p_tenant and m.declaration_id is not null and m.kind in ('USE', 'RELEASE', 'CLAIM') and not exists (select 1 from cst.guarantee_move r where r.reverses_id = m.id) group by 1),
    line as (select h.*, s.received, s.here, s.gone, s.waits, s.letter, s.submitted, s.accepted, s.due, s.uom as base, y.suspended, a.status as asked, coalesce(c.used, 0) > 0 as secured, case when s.id is null then h.quantity else greatest(0, s.here + s.waits) end as open
      from held h left join stock s on s.id = h.id left join duty y on y.line_id = h.id left join asked a on a.line_id = h.id left join secured c on c.declaration_id = h.declaration_id
      where not exists (select 1 from cst.machine_stay m where m.declaration_line_id = h.id and m.removed_why is null) and not (h.code = 'TRN' and exists (select 1 from cst.customs_file f where f.shipment_id = h.shipment_id and f.route like 'TR%'))),
    period as (select case p.regime when 'FREE_ZONE' then 'FZN' when 'BONDED' then 'BWH' else 'TAD' end as code, p.id, p.regime, p.first_day, p.last_day, p.status, 'CUSTODY' as of_set from cst.custody_period p where p.tenant_id = p_tenant
      union all select 'EZN', p.id, p.regime, p.first_day, p.last_day, p.status, 'EZ' from cst.ez_period p where p.tenant_id = p_tenant),
    counted as (select c.period_id, c.item_code, c.lot_no, c.counted, c.accepted_as from cst.custody_count c where c.tenant_id = p_tenant union all select c.period_id, c.item_code, c.lot_no, c.counted, c.accepted_as from cst.ez_count c where c.tenant_id = p_tenant),
    sums as (select p.*, q.lots, q.missing, q.differ from period p cross join lateral (select count(*) filter (where l.book <> 0 or c.counted is not null) as lots, count(*) filter (where l.book <> 0 and c.counted is null) as missing, count(*) filter (where c.counted <> l.book and c.accepted_as is null) as differ
        from cst.fn_custody_ledger(p_tenant, p.regime, p.first_day, p.last_day) l left join counted c on c.period_id = p.id and c.item_code = l.item_code and c.lot_no = l.lot_no) q where p.status = 'OPEN')
  -- an import line under a regime that keeps its duty open
  select l.code, 'LINE', l.declaration_no || ' / ' || l.line_no, l.item_code,
    case when l.received is not null and l.open <= 0 then case when l.secured then 'GUARANTEE_RELEASE' else 'DISCHARGED' end when l.submitted > 0 then 'SUBMITTED' when l.asked = 'REFUSED' then 'REJECTED'
      when l.here <= 0 and l.letter < l.waits then 'DOCUMENTS' when l.here <= 0 then case when l.asked = 'DRAFT' then 'READY' else 'ALLOCATED' end when l.accepted > 0 then 'PART_APPROVED' when l.gone > 0 then 'PART_ALLOCATED' else 'OPEN' end,
    l.open, coalesce(l.base, l.uom), l.suspended, l.tax_currency, l.due, null::bigint, l.declaration_id::text from line l
  -- a period that is counted; its goods are in the lines already, so it has no quantity or amount
  union all select s.code, 'PERIOD', s.first_day || ' – ' || s.last_day, null, case when s.lots > 0 and s.missing = s.lots then 'OPEN' when s.missing > 0 then 'PART_ALLOCATED' when s.differ > 0 then 'DOCUMENTS' else 'READY' end, null, null, null, null, s.last_day, s.missing + s.differ, s.id::text from sums s
  union all select p.code, 'PERIOD', p.first_day || ' – ' || p.last_day, null, 'CLOSED', null, null, null, null, null, 0, p.id::text from period p where p.status = 'CLOSED'
  union all select 'BWH', 'COUNT', w.name || ' · ' || c.counted_on, null, case when c.closed_at is null then 'OPEN' when q.n > 0 then 'UNDER_REVIEW' else 'CLOSED' end, null, null, null, null, null, q.n, c.id::text
    from cst.warehouse_count c join cst.warehouse w on w.id = c.warehouse_id cross join lateral (select count(*) filter (where x.found is distinct from x.book and x.decision is null) as n from cst.warehouse_count_line x where x.count_id = c.id) q where c.tenant_id = p_tenant
  -- a settlement with customs: until customs accepts it, its duty is still in the line
  union all select case when d.regime = 'FREE_ZONE' then 'FZN' when d.regime = 'ECONOMIC_ZONE' then 'EZN' else 'TAD' end, 'SETTLEMENT', t.settlement_no, l.item_code, case when t.customs = 'CLOSED' then 'CLOSED' when t.customs = 'ACCEPTED' then 'APPROVED' when t.customs in ('ASSESSED', 'DISPUTED') then 'UNDER_REVIEW' when t.customs = 'SUBMITTED' then 'SUBMITTED' when t.internal = 'APPROVED' then 'READY' else 'DOCUMENTS' end,
      null, null, case when t.customs = 'ACCEPTED' then (select sum(x.amount - x.paid) from cst.fn_settlement_sums(t.id) x) end, t.currency, case when t.customs <> 'CLOSED' then t.due_on end, null, t.id::text
    from cst.settlement t left join cst.declaration_line l on l.id = t.line_id left join cst.declaration d on d.id = l.declaration_id where t.tenant_id = p_tenant and t.internal <> 'WITHDRAWN'
  union all select 'DRW', 'RIGHT', r.declaration_no || ' / ' || r.line_no, r.item_code, 'OPEN', null, null, r.rest, r.currency, r.last_day, null, r.line_id::text from cst.fn_drawback_rights(p_tenant) r where r.closed_at is null and r.rest > 0
  union all select 'DRW', 'CLAIM', k.claim_no, null, case when k.status in ('DRAFT', 'REVIEW') then 'DOCUMENTS' when k.status in ('UNDER_REVIEW', 'APPEALED') then 'UNDER_REVIEW' when k.status = 'APPROVED' then case when m.approved > m.received + m.written_off then 'REFUND' else 'APPROVED' end else k.status end,
      null, null, case when k.status in ('CLOSED', 'REJECTED') then 0 when k.status in ('APPROVED', 'PART_APPROVED') then m.approved - m.received - m.written_off else m.claimed end, k.currency, case when k.status not in ('CLOSED', 'REJECTED') then k.due_on end, null, k.id::text
    from cst.claim k cross join lateral cst.fn_claim_money(k.id) m where k.tenant_id = p_tenant and k.module = 'DRW' and k.status <> 'CANCELLED'
  union all select 'TMP', 'MACHINE', concat_ws(' · ', x.name, x.serial_no), l.item_code, case when x.left_on is null then 'OPEN' when q.charge is null then 'DOCUMENTS' when q.charge > q.paid then 'APPROVED' when coalesce(c.used, 0) > 0 then 'GUARANTEE_RELEASE' else 'DISCHARGED' end,
      case when x.left_on is null then x.units else 0 end, l.uom, greatest(q.charge - q.paid, 0), q.currency, case when x.left_on is null then cst.fn_machine_until(x.id) end, null, x.id::text
    from cst.fn_machines(p_tenant) q join cst.machine_stay x on x.id = q.id join cst.declaration_line l on l.id = x.declaration_line_id left join secured c on c.declaration_id = l.declaration_id
  union all select 'TRN', 'TRANSIT', t.ref, null, case when t.state = 'ARRIVED' then case when t.used > 0 then 'GUARANTEE_RELEASE' else 'DISCHARGED' end when t.state = 'ON_THE_WAY' then 'UNDER_REVIEW' else 'OPEN' end, null, null, case when t.first then t.suspended end, t.currency, case when t.state <> 'ARRIVED' then t.expected_on end, null, t.file_id::text
    from (select x.*, row_number() over (partition by x.shipment_id order by x.ref) = 1 as first, g.* from cst.fn_transits(p_tenant) x left join lateral (select sum(y.suspended) as suspended, min(h.tax_currency) as currency, (select sum(c.used) from secured c where c.declaration_id in (select z.declaration_id from held z where z.shipment_id = x.shipment_id and z.code = 'TRN')) as used
        from held h left join duty y on y.line_id = h.id where h.shipment_id = x.shipment_id and h.code = 'TRN') g on true) t
  union all select 'QIZ', 'PERIOD', f.name || ' · ' || p.first_day || ' – ' || p.last_day, null, case when p.status = 'CLOSED' then 'CLOSED' when r.j ->> 'state' = 'MET' then 'READY' when r.j ->> 'state' in ('EVIDENCE_MISSING', 'COST_MISSING', 'CONDITIONAL') then 'DOCUMENTS' else 'OPEN' end,
      null, null, case when p.status = 'OPEN' then (select max(greatest(-(x ->> 'difference')::numeric, 0)) from jsonb_array_elements(r.j -> 'rules') x) end, p.currency, case when p.status = 'OPEN' then p.last_day end, (r.j ->> 'inputs_unproven')::bigint, p.id::text
    from cst.qiz_period p join cst.qiz_facility f on f.id = p.facility_id cross join lateral (select case when p.status = 'CLOSED' then p.result else cst.fn_qiz_result(p.id) end as j) r where p.tenant_id = p_tenant
  -- a guarantee agrees when the newest statement of the bank shows what the app shows; without one it waits for its paper
  union all select 'GUA', 'GUARANTEE', concat_ws(' · ', g.guarantee_no, g.issuer), null, case when g.ended_on is not null then 'CLOSED' when s.id is null or s.on_day < m.last_move then case when x.used > 0 then 'DOCUMENTS' else 'DISCHARGED' end when s.used <> cst.fn_guarantee_used(g.id, s.on_day) then 'OPEN' when x.used <= 0 then 'DISCHARGED' when x.used >= g.amount then 'ALLOCATED' else 'PART_ALLOCATED' end,
      null, null, case when g.ended_on is null then x.used end, g.currency, case when g.ended_on is null and x.used > 0 then x.last_day end, case when s.used <> cst.fn_guarantee_used(g.id, s.on_day) then 1 else 0 end, g.id::text
    from cst.guarantee g join cst.fn_guarantees(p_tenant) x on x.id = g.id left join lateral (select y.* from cst.guarantee_statement y where y.guarantee_id = g.id and y.undone_why is null order by y.on_day desc limit 1) s on true
      cross join lateral (select max(v.moved_on) as last_move from cst.guarantee_move v where v.guarantee_id = g.id and v.kind in ('USE', 'RELEASE', 'CLAIM')) m where g.tenant_id = p_tenant
  union all select 'FIN', 'BOOKS', b.adjustment_no, null, case when bool_or(b.state = 'DIFFERENT') then 'OPEN' when bool_or(b.state in ('NO_ENTRY', 'NO_ACCOUNT')) then 'DOCUMENTS' when bool_or(b.state = 'NOT_ANSWERED') then 'SUBMITTED' when bool_or(b.state = 'NOT_POSTED') then 'APPROVED' else 'CLOSED' end,
      null, null, coalesce(sum(b.amount) filter (where b.state not in ('FITS', 'NOT_BOOKED')), 0), b.currency, case when bool_or(b.state = 'NOT_ANSWERED') then min(a.answer_by) end, count(*) filter (where b.state = 'DIFFERENT'), b.adjustment_id::text
    from cst.fn_books_parts(p_tenant) b join cst.cost_adjustment a on a.id = b.adjustment_id group by b.adjustment_id, b.adjustment_no, b.currency
  -- a production order in the newest yearly report: what was used against what the industrial authority accepted
  union all select 'BOM', 'ORDER', o.order_no || ' · ' || y.code, l.material, case when y.status <> 'OPEN' then 'CLOSED' when bool_or(o.norm_id is null) then 'DOCUMENTS' when sum(o.excess) > 0 then case when bool_or(t.id is not null) then 'SUBMITTED' else 'OPEN' end else 'ALLOCATED' end, sum(o.excess), l.uom, null, null, case when y.status = 'OPEN' then y.close_by end, null, y.id::text
    from cst.yearly_order o join cst.yearly_line l on l.id = o.yearly_line_id join cst.yearly_report r on r.id = l.report_id and r.status = 'CURRENT' join cst.fiscal_year y on y.id = r.year_id left join lateral (select s.id from cst.settlement s where s.report_id = r.id and s.line_id = l.line_id and s.internal <> 'WITHDRAWN' and s.customs <> 'NOT_SENT' limit 1) t on true
    where o.tenant_id = p_tenant group by y.id, y.code, y.status, y.close_by, o.order_no, l.material, l.uom $$;

-- 3. What the page reads and what a person does ----------------------------------------------------------------------------------------------

create function cst.fn_reconciliation_on(p_tenant uuid, p_code text) returns boolean language sql stable set search_path to '' as $$
  select public.fn_module_on(p_tenant, case p_code when 'GUA' then 'CST' when 'FIN' then 'LCM' when 'BOM' then 'CST' else p_code end) $$;

create function public.fn_reconciliation() returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_t uuid := public.current_tenant_id();
begin
  if v_t is null or not public.fn_module_on(v_t, 'CST') then return '{}'; end if;
  v_t := cst.fn_work_tenant('DUTY', 'SEE');
  return jsonb_build_object('may', ops.fn_may('DUTY', 'PREPARE'), 'today', public.fn_today(),
    'on', (select jsonb_agg(c) from unnest('{TAD,DRW,TMP,FZN,EZN,BWH,TRN,QIZ,GUA,FIN,BOM}'::text[]) c where cst.fn_reconciliation_on(v_t, c)),
    'rows', coalesce((select jsonb_agg(to_jsonb(q)) from (select r.* from cst.fn_reconciliation_rows(v_t) r where cst.fn_reconciliation_on(v_t, r.code) order by r.status in ('CLOSED', 'DISCHARGED'), r.due nulls last, r.code, r.ref limit 5000) q), '[]'),
    'statements', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'guarantee', s.guarantee_id, 'on', s.on_day, 'used', s.used, 'ours', cst.fn_guarantee_used(s.guarantee_id, s.on_day), 'reference', s.reference, 'note', s.note, 'by', (select u.full_name from public.users u where u.id = s.created_by)) order by s.on_day desc) from cst.guarantee_statement s where s.tenant_id = v_t and s.undone_why is null), '[]'));
end $$;

create function public.fn_guarantee_statement_save(p jsonb) returns uuid language plpgsql security definer set search_path to '' as $$
declare v jsonb := (select coalesce(jsonb_object_agg(e.key, btrim(e.value)), '{}') from jsonb_each_text(p) e where btrim(e.value) <> ''); v_t uuid; g cst.guarantee; s cst.guarantee_statement; v_id uuid := (v ->> 'id')::uuid; v_on date := (v ->> 'on')::date;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_work_tenant('DUTY', 'PREPARE');
  if v_id is null then raise exception 'Unknown step'; end if;
  select * into s from cst.guarantee_statement x where x.id = v_id for update;
  if v ->> 'undo' is not null then
    if s.id is null or s.tenant_id <> v_t then raise exception 'This line was not found'; end if;
    if s.undone_why is not null then return v_id; end if;
    update cst.guarantee_statement x set undone_at = now(), undone_by = auth.uid(), undone_why = left(v ->> 'undo', 1000) where x.id = v_id;
    return v_id;
  end if;
  select * into g from cst.guarantee x where x.id = (v ->> 'guarantee')::uuid and x.tenant_id = v_t for update;
  if g.id is null then raise exception 'Guarantee not found'; end if;
  -- the same statement sent twice, or by two people at once, is one
  if exists (select 1 from cst.guarantee_statement x where x.id = v_id) then return v_id; end if;
  if v_on is null then raise exception 'Enter the day'; end if;
  if v_on > public.fn_today() then raise exception 'This day is in the future'; end if;
  if v ->> 'reference' is null then raise exception 'Enter the number of the paper'; end if;
  if (v ->> 'used')::numeric is null or (v ->> 'used')::numeric < 0 then raise exception 'Enter the amount that is used, 0 or more'; end if;
  if exists (select 1 from cst.guarantee_statement x where x.guarantee_id = g.id and x.on_day = v_on and x.undone_why is null) then raise exception 'There is a statement of this day already. Take it back first' using errcode = 'BKORD'; end if;
  insert into cst.guarantee_statement (id, tenant_id, guarantee_id, on_day, used, our_used, reference, note) values (v_id, v_t, g.id, v_on, (v ->> 'used')::numeric, cst.fn_guarantee_used(g.id, v_on), left(v ->> 'reference', 200), left(v ->> 'note', 2000));
  return v_id;
end $$;

do $$
declare r record;
begin
  for r in select p.oid::regprocedure as f, n.nspname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname in ('fn_reconciliation', 'fn_guarantee_statement_save') or n.nspname = 'cst' and p.proname in ('fn_guarantee_used', 'fn_reconciliation_rows', 'fn_reconciliation_on') loop
    execute format('revoke all on function %s from public, anon, authenticated', r.f);
    if r.nspname = 'public' then execute format('grant execute on function %s to authenticated', r.f); end if;
  end loop;
end $$;

select public.fn_app_change_note('Customs', 'The page CUSTOMS RECONCILIATION shows eleven reconciliations in one place: temporary admission, drawback, temporary release, free zones, economic zones, bonded warehouses, transit, qualified zones, guarantees, the books and production orders. Each line has one of fifteen statuses, the open quantity, the open amount and the last day, and opens the page that does the work. Nothing is counted twice. The statement of the bank for a guarantee is entered here and compared with what the app shows.');
