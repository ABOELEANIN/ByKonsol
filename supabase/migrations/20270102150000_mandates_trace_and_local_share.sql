set local lock_timeout = '3s';
-- The second group of parts that were left out (docs/adr/0116): the mandate of a customs broker with its last day, what the warehouse did with a lot in the material trace, and the local share of an export for export support.

-- ---------- the mandate of a customs broker ----------
create table cst.broker_mandate (
  id uuid primary key, tenant_id uuid not null references core.organizations (organization_id),
  broker_id uuid not null references core.organizations (organization_id),
  mandate_no text not null check (length(btrim(mandate_no)) between 1 and 100),
  valid_from date not null, valid_until date,
  note text check (length(note) between 1 and 1000),
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  removed_at timestamptz, removed_by uuid, removed_why text check (length(removed_why) between 1 and 1000),
  check (valid_until >= valid_from), check ((removed_at is null) = (removed_why is null))
);
comment on table cst.broker_mandate is '[Mandates of customs brokers|Compliance|mandate_no|broker_id,mandate_no,valid_from,valid_until] The paper that lets a customs broker file for the organization, with its first and last day.';
comment on column cst.broker_mandate.valid_until is 'The last day it counts; empty = until it is taken back';
create index broker_mandate_tenant_idx on cst.broker_mandate (tenant_id);
create index broker_mandate_broker_idx on cst.broker_mandate (broker_id);
create unique index broker_mandate_number_key on cst.broker_mandate (tenant_id, broker_id, upper(btrim(mandate_no))) where removed_at is null;
alter table cst.broker_mandate enable row level security;
revoke all on cst.broker_mandate from public, anon, authenticated;
grant select on cst.broker_mandate to authenticated;
create policy tenant_read on cst.broker_mandate for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), '{}'::uuid[])));
create policy "managers: read" on cst.broker_mandate as restrictive for select to authenticated using ((select public.fn_is_manager()));
create policy "modules of the person" on cst.broker_mandate as restrictive for select to authenticated using (not (select public.fn_my_module_off('CST')));
select audit.fn_attach('cst.broker_mandate'::regclass);
select ops.fn_text_fields_add(array['cst.broker_mandate|tenant_id|note,removed_why']);

-- the customs brokers an organization works with: marked as one, on a shipment, or on a declaration
create function cst.fn_brokers(p_tenant uuid) returns table (id uuid, name text, open boolean)
language sql stable set search_path to '' as $function$
  select q.id, ops.fn_org_name(q.id), bool_or(q.open) from (
    select c.organization_id as id, false as open from ops.organization_category c where c.tenant_id = p_tenant and c.category = 'BRKR'
    union all select s.lsp_broker_id, not (cst.fn_cleared(s.id)).done from public.shipments s where s.tenant_id = p_tenant and s.lsp_broker_id is not null and not s.is_request and not s.is_test and s.status::text not in ('CANCELLED', 'COMPLETED')
    union all select o.organization_id, d.status <> 'RELEASED' from cst.declaration d join core.organizations o on o.org_uid = d.broker_org_uid where d.tenant_id = p_tenant and d.status <> 'CANCELLED') q
  where q.id <> p_tenant group by q.id
$function$;

-- the mandate that counts longest; the one before it is only history
create function cst.fn_mandate_of(p_tenant uuid, p_broker uuid) returns cst.broker_mandate
language sql stable set search_path to '' as $function$
  select m from cst.broker_mandate m where m.tenant_id = p_tenant and m.broker_id = p_broker and m.removed_at is null and m.valid_from <= public.fn_today() order by coalesce(m.valid_until, 'infinity') desc, m.valid_from desc limit 1
$function$;

create function public.fn_mandate_save(p jsonb) returns uuid
language plpgsql security definer set search_path to '' as $function$
declare v jsonb := (select coalesce(jsonb_object_agg(e.key, btrim(e.value)), '{}') from jsonb_each_text(p) e where btrim(e.value) <> ''); v_t uuid; q cst.broker_mandate; v_id uuid := (v ->> 'id')::uuid; v_broker uuid := (v ->> 'broker')::uuid; v_from date := (v ->> 'from')::date; v_until date := (v ->> 'until')::date;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_work_tenant('DUTY', 'PREPARE');
  if v_id is null or coalesce(v ->> 'action', 'SAVE') not in ('SAVE', 'REMOVE') then raise exception 'Unknown step'; end if;
  select * into q from cst.broker_mandate x where x.id = v_id for update;
  if q.id is not null and (q.tenant_id <> v_t or q.removed_at is not null) or q.id is null and v ->> 'action' = 'REMOVE' then raise exception 'This line was not found'; end if;
  if v ->> 'action' = 'REMOVE' then
    if v ->> 'why' is null then raise exception 'Enter the reason'; end if;
    update cst.broker_mandate x set removed_at = now(), removed_by = auth.uid(), removed_why = left(v ->> 'why', 1000), updated_at = now() where x.id = v_id;
    return v_id;
  end if;
  if v_broker is null or not exists (select 1 from cst.fn_brokers(v_t) b where b.id = v_broker) and v_broker is distinct from q.broker_id then raise exception 'Choose the customs broker'; end if;
  if v ->> 'no' is null then raise exception 'Enter the number of the mandate'; end if;
  if v_from is null then raise exception 'Enter the first day'; end if;
  if v_until < v_from then raise exception 'The last day is before the first day'; end if;
  insert into cst.broker_mandate as x (id, tenant_id, broker_id, mandate_no, valid_from, valid_until, note) values (v_id, v_t, v_broker, left(v ->> 'no', 100), v_from, v_until, left(v ->> 'note', 1000))
    on conflict (id) do update set broker_id = excluded.broker_id, mandate_no = excluded.mandate_no, valid_from = excluded.valid_from, valid_until = excluded.valid_until, note = excluded.note, updated_at = now();
  return v_id;
exception when unique_violation then raise exception 'A mandate with this number is there already';
end $function$;

-- a broker that works for the organization now: its mandate ends, has ended or was never entered
CREATE OR REPLACE FUNCTION cst.fn_paper_days(p_tenant uuid)
 RETURNS TABLE(kind text, what text, due date)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select 'PROGRAMME', g.name, g.apply_by from cst.support_programme g where g.apply_by is not null and public.fn_module_on(p_tenant, 'EDF')
    and (g.apply_by >= public.fn_today() or exists (select 1 from cst.claim c where c.programme_id = g.id and c.tenant_id = p_tenant and c.status in ('DRAFT', 'REVIEW', 'READY')))
  union all
  select 'LICENCE', l.licence_no || ' · ' || l.zone_name, l.valid_to from cst.zone_licence l where l.tenant_id = p_tenant and l.valid_to is not null
    and not exists (select 1 from cst.zone_licence n where n.tenant_id = p_tenant and n.regime = l.regime and upper(trim(n.zone_name)) = upper(trim(l.zone_name)) and coalesce(n.valid_to, 'infinity') > l.valid_to and n.valid_from <= l.valid_to + 1)
  union all select 'EZ_LICENCE', l.licence_no || ' · ' || l.zone_name, l.valid_to from cst.ez_licence l where l.tenant_id = p_tenant and l.valid_to is not null
    and not exists (select 1 from cst.ez_licence n where n.tenant_id = p_tenant and upper(trim(n.zone_name)) = upper(trim(l.zone_name)) and coalesce(n.valid_to, 'infinity') > l.valid_to and n.valid_from <= l.valid_to + 1)
  union all select 'ZONE_ENTRY', e.permit_no, e.last_day from cst.zone_entry e where e.tenant_id = p_tenant and e.ended_on is null and public.fn_module_on(p_tenant, 'FZN') and exists (select 1 from cst.zone_entry_goods g where g.entry_id = e.id and g.quantity > cst.fn_zone_entry_used(p_tenant, e.permit_no, g.item_code, g.uom))
  union all select 'EZ_ENTRY', e.permit_no, e.last_day from cst.ez_entry e where e.tenant_id = p_tenant and e.ended_on is null and public.fn_module_on(p_tenant, 'EZN') and exists (select 1 from cst.ez_entry_goods g where g.entry_id = e.id and g.quantity > cst.fn_ez_entry_used(p_tenant, e.permit_no, g.item_code, g.uom))
  union all select 'ZONE_APPROVAL', concat_ws(' · ', a.approval_no, a.item_code), a.valid_until from cst.zone_approval a where a.tenant_id = p_tenant and a.kind = 'GOODS' and a.undone_on is null and a.valid_until is not null and public.fn_module_on(p_tenant, 'FZN')
  union all select 'EZ_APPROVAL', concat_ws(' · ', a.approval_no, a.item_code), a.valid_until from cst.ez_approval a where a.tenant_id = p_tenant and a.kind = 'GOODS' and a.undone_on is null and a.valid_until is not null and public.fn_module_on(p_tenant, 'EZN')
  union all select 'ZONE_OUTSIDE', o.item_code || ' · ' || o.holder, coalesce((select m.new_day from cst.zone_outside_move m where m.outside_id = o.id and m.kind = 'NEW_DAY' and m.undone_why is null order by m.id desc limit 1), o.last_day) from cst.zone_outside o
    where o.tenant_id = p_tenant and o.undone_on is null and public.fn_module_on(p_tenant, 'FZN') and o.qty > coalesce((select sum(m.qty) from cst.zone_outside_move m where m.outside_id = o.id and m.undone_why is null), 0)
  union all select 'EZ_OUTSIDE', o.item_code || ' · ' || o.holder, coalesce((select m.new_day from cst.ez_outside_move m where m.outside_id = o.id and m.kind = 'NEW_DAY' and m.undone_why is null order by m.id desc limit 1), o.last_day) from cst.ez_outside o
    where o.tenant_id = p_tenant and o.undone_on is null and public.fn_module_on(p_tenant, 'EZN') and o.qty > coalesce((select sum(m.qty) from cst.ez_outside_move m where m.outside_id = o.id and m.undone_why is null), 0)
  union all select 'ORIGIN_CHECK', o.proof_no || ' · ' || v.reference, v.last_day from cst.origin_verification v join cst.origin_proof o on o.id = v.proof_id where v.tenant_id = p_tenant and v.answered_on is null and v.last_day is not null and public.fn_module_on(p_tenant, 'COO')
  union all select 'AUTHORITY_' || d.kind, c.authority || ' · ' || s.reference, d.due from cst.authority_case c join public.shipments s on s.id = c.shipment_id cross join lateral cst.fn_case_days(c.id) d where c.tenant_id = p_tenant and public.fn_module_on(p_tenant, 'CST')
  union all select 'DISPUTE', 'DSP-' || lpad(q.case_no::text, 4, '0') || ' · ' || left(q.subject, 80), q.appeal_until from cst.dispute q where q.tenant_id = p_tenant and q.removed_at is null and q.status = 'OPEN' and q.appeal_until is not null and public.fn_module_on(p_tenant, 'CST')
  union all select case q.kind when 'ACTION' then 'ACTION' else 'FINDING' end, left(q.title, 100), q.due_on from cst.finding q where q.tenant_id = p_tenant and q.removed_at is null and q.done_on is null and public.fn_module_on(p_tenant, 'CST')
  union all select 'PERMIT', p.permit_no, p.valid_until from cst.permit p where p.tenant_id = p_tenant and p.ended_at is null and p.valid_until is not null and public.fn_module_on(p_tenant, 'CST')
    and not exists (select 1 from cst.permit n where n.tenant_id = p.tenant_id and n.id <> p.id and n.ended_at is null and (n.authority, n.kind) = (p.authority, p.kind) and n.authority_name is not distinct from p.authority_name and n.holder_id is not distinct from p.holder_id
      and n.item_code is not distinct from p.item_code and coalesce(n.valid_until, 'infinity') > p.valid_until)
  union all select 'APPROVAL', concat_ws(' · ', q.authority, q.number, s.reference), q.valid_until from cst.approval q join public.shipments s on s.id = q.shipment_id where q.tenant_id = p_tenant and q.removed_at is null and q.status = 'GRANTED' and q.valid_until is not null and public.fn_module_on(p_tenant, 'CST') and not (cst.fn_cleared(s.id)).done
  union all select 'AUTHORIZATION', concat_ws(' · ', a.code, a.number), a.valid_until from cst.customs_authorization a where a.tenant_id = p_tenant and a.ended_at is null and a.valid_until is not null and public.fn_module_on(p_tenant, 'CST')
  union all select 'MANDATE', concat_ws(' · ', b.name, (m.x).mandate_no), (m.x).valid_until from cst.fn_brokers(p_tenant) b cross join lateral (select cst.fn_mandate_of(p_tenant, b.id) as x) m where (m.x).valid_until is not null and public.fn_module_on(p_tenant, 'CST')
  union all select 'IDA_LICENCE', l.licence_no, l.valid_to from cst.ida_licence l where l.tenant_id = p_tenant and l.status in ('ACTIVE', 'SUSPENDED') and l.valid_to is not null and public.fn_module_on(p_tenant, 'IDA')
  union all select 'IDA_FOLLOW_UP', l.licence_no, l.follow_up_on from cst.ida_licence l where l.tenant_id = p_tenant and l.status in ('ACTIVE', 'SUSPENDED') and l.follow_up_on is not null and public.fn_module_on(p_tenant, 'IDA')
  union all select 'IDA_ANSWER', coalesce(e.reference, left(e.result, 60)), e.next_on from cst.ida_event e where e.tenant_id = p_tenant and e.next_on is not null and e.done_on is null and public.fn_module_on(p_tenant, 'IDA')
  union all select 'IDA_APPROVAL', n.need_no || ' · ' || n.document_no, n.last_day from cst.ida_need n where n.tenant_id = p_tenant and n.layer = 'APPROVED' and n.status = 'APPROVED' and public.fn_module_on(p_tenant, 'IDA')
    and exists (select 1 from cst.ida_need_line l cross join lateral cst.fn_ida_free(l.id) f where l.need_id = n.id and (f.free > 0 or f.reserved > 0))
  union all select 'MACHINE', x.name || coalesce(' · ' || x.serial_no, ''), cst.fn_machine_until(x.id) from cst.machine_stay x where x.tenant_id = p_tenant and x.removed_why is null and x.left_on is null and cst.fn_machine_until(x.id) is not null
  union all select 'DEFERRAL', d.declaration_no || ' / ' || l.line_no || ' · ' || m.reference, m.until_day from cst.obligation_move m join cst.declaration_line l on l.id = m.line_id join cst.declaration d on d.id = l.declaration_id
    where m.tenant_id = p_tenant and m.kind = 'DEFERRAL' and m.status = 'APPROVED' and m.until_day >= public.fn_today() and not exists (select 1 from cst.obligation_move r where r.reverses_id = m.id and r.status = 'APPROVED')
  union all select 'RENEWAL', g.guarantee_no, g.renew_on from cst.guarantee g join cst.fn_guarantees(p_tenant) f on f.id = g.id where g.renew_on >= public.fn_today() and f.used > 0
  union all select 'YEAR_CLOSE', y.code, y.close_by from cst.fiscal_year y where y.tenant_id = p_tenant and y.status = 'OPEN' and y.close_by >= public.fn_today()
  union all select 'PERIOD_CLOSE', y.code || ' · ' || p.starts_on || ' – ' || p.ends_on, p.close_by from cst.fiscal_period p join cst.fiscal_year y on y.id = p.year_id where p.tenant_id = p_tenant and p.locked_at is null and p.close_by >= public.fn_today()
  union all select 'SETTLEMENT', s.settlement_no, s.due_on from cst.settlement s where s.tenant_id = p_tenant and s.internal <> 'WITHDRAWN' and s.customs <> 'CLOSED' and s.due_on is not null and cst.fn_settlement_paid(s.id) <> 'PAID'
  union all select 'COST_ADJUSTMENT', a.adjustment_no, a.answer_by from cst.cost_adjustment a where a.tenant_id = p_tenant and a.status in ('APPROVED', 'NOTIFIED') and a.answer_by is not null and public.fn_module_on(p_tenant, 'LCM')
$function$;

CREATE OR REPLACE FUNCTION cst.fn_register(p_tenant uuid)
 RETURNS TABLE(kind text, what text, detail text, due date, amount numeric, currency text, of text, shipment_id uuid)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with b as (select cst.fn_base_currency(core.tenant_org(p_tenant)) as cur),
    s as (select x.id, x.reference, m.code::text as flow, x.status::text as status from public.shipments x join public.modules m on m.id = x.module_id where x.tenant_id = p_tenant and not x.is_request and not x.is_test and x.status::text <> 'CANCELLED'),
    i as (select d.id as declaration_id, d.declaration_no, d.shipment_id, d.currency, d.regime, l.id, l.line_no, l.item_code, l.hs_code, l.customs_value, l.preference, coalesce(d.lodged_at, d.created_at)::date as on_day from cst.declaration d join cst.declaration_line l on l.declaration_id = d.id where d.tenant_id = p_tenant and d.direction = 'IMPORT' and d.status not in ('DRAFT', 'CANCELLED')),
    days as (select case when q.kind in ('AUTHORIZATION', 'MANDATE', 'WAREHOUSE', 'LICENCE', 'EZ_LICENCE', 'IDA_LICENCE') then 'LICENCE' when q.kind in ('GUARANTEE', 'RENEWAL') then 'GUARANTEE' when q.kind in ('SETTLEMENT', 'QIZ', 'COST_ADJUSTMENT') then 'RECONCILIATION' when q.kind in ('MACHINE', 'ABROAD') then 'TEMPORARY'
        when q.kind in ('ORIGIN', 'ORIGIN_CHECK') then 'ORIGIN' when q.kind in ('CLAIM', 'PROGRAMME') then 'DRAWBACK' when q.kind in ('CUSTODY', 'DEFERRAL', 'RETURN', 'SUBCONTRACT', 'TRANSIT', 'ZONE_OUTSIDE', 'EZ_OUTSIDE', 'ACID') then 'OBLIGATION' when q.kind in ('CONTRACT', 'DISPUTE', 'FINDING', 'ACTION', 'YEAR_CLOSE', 'PERIOD_CLOSE') then null else 'PERMIT' end as kind, q.kind as day, q.what, q.due from cst.fn_last_days(p_tenant) q)
  select d.kind, d.what, 'DAY ' || d.day, d.due, null::numeric, null::text, null::text, null::uuid from days d where d.kind is not null and d.due <= public.fn_today() + 90
  union all select 'LICENCE', b.name, 'NO_MANDATE', null, null, null, b.id::text, null from cst.fn_brokers(p_tenant) b where b.open and (cst.fn_mandate_of(p_tenant, b.id)).id is null
  union all select 'OBLIGATION', d.declaration_no, 'PAYABLE', null, sum(o.payable), (select b.cur from b), d.id::text, d.shipment_id from cst.fn_obligations(p_tenant) o join cst.declaration_line l on l.id = o.line_id join cst.declaration d on d.id = l.declaration_id group by d.id having sum(o.payable) > 0
  union all select 'RECONCILIATION', y.code, 'DAY YEAR_CLOSE', y.close_by, null, null, y.id::text, null from cst.fiscal_year y where y.tenant_id = p_tenant and y.status = 'OPEN' and y.close_by <= public.fn_today() + 90
  union all select 'RECONCILIATION', y.code || ' · ' || p.starts_on || ' – ' || p.ends_on, 'DAY PERIOD_CLOSE', p.close_by, null, null, y.id::text, null from cst.fiscal_period p join cst.fiscal_year y on y.id = p.year_id where p.tenant_id = p_tenant and p.locked_at is null and p.close_by <= public.fn_today() + 90
  union all select 'CLASSIFICATION', q.item_code, case when q.other then 'OTHER_CODE' when q.old then 'DECISION_ENDED' else 'NO_DECISION' end, null, null, null, q.item_code, null from (select i.item_code, bool_or(h.id is not null and h.hs_code <> i.hs_code) as other, bool_or(h.id is not null and h.valid_until < public.fn_today()) as old, bool_and(h.id is not null) as known
      from i left join cst.hs_decision h on h.tenant_id = p_tenant and h.item_code = i.item_code and h.approved_at is not null and h.ended_at is null where i.item_code is not null and i.on_day >= public.fn_today() - 365 group by i.item_code) q where q.other or q.old or not q.known
  union all select 'CLASSIFICATION', concat_ws(' / ', i.declaration_no, i.line_no), 'CUSTOMS_CODE', null, null, null, i.declaration_id::text, i.shipment_id from i join cst.hs_accepted h on h.line_id = i.id where h.hs_code <> i.hs_code and h.decision is null
  union all select 'ORIGIN', concat_ws(' / ', i.declaration_no, i.line_no), 'NO_PROOF', null, null, null, i.declaration_id::text, i.shipment_id from i where coalesce(i.preference, 'NONE') not in ('NONE', '') and not exists (select 1 from cst.origin_proof p join cst.origin_proof_line x on x.proof_id = p.id where p.tenant_id = p_tenant and p.direction = 'IMPORT' and p.status = 'CONFIRMED' and x.item_code = i.item_code)
  union all select 'VALUATION', concat_ws(' / ', i.declaration_no, i.line_no), 'VALUE_DIFFERS', null, abs(q.total - i.customs_value), i.currency, i.declaration_id::text, i.shipment_id from i join cst.line_value v on v.line_id = i.id and v.removed_at is null cross join lateral (select sum(p.signed) as total from cst.line_value_part p where p.value_id = v.id) q where abs(q.total - i.customs_value) >= 0.01
  union all select 'VALUATION', i.declaration_no, 'VALUE_DIFFERS', null, abs(max(v.total) - sum(i.customs_value)), i.currency, i.declaration_id::text, i.shipment_id from i join cst.valuation v on v.declaration_id = i.declaration_id and v.removed_at is null group by i.declaration_id, i.declaration_no, i.currency, i.shipment_id having abs(max(v.total) - sum(i.customs_value)) >= 0.01
  union all select 'VALUATION', concat_ws(' / ', i.declaration_no, i.line_no), 'CUSTOMS_VALUE', null, abs(v.value - i.customs_value), i.currency, i.declaration_id::text, i.shipment_id from i join cst.accepted_value v on v.line_id = i.id and v.removed_at is null where v.value <> i.customs_value and not exists (select 1 from cst.dispute q where q.line_id = i.id and q.about = 'VALUE' and q.removed_at is null)
  -- goods that reached the warehouse although customs did not release them, and nobody holds them under custody
  union all select 'MOVEMENT', s.reference, 'NOT_RELEASED', null, null, null, s.id::text, s.id from s join ops.warehouse_work w on w.shipment_id = s.id and w.done_at is not null and not w.from_before where s.flow = 'FIN' and not (cst.fn_cleared(s.id)).done
      and not exists (select 1 from cst.authority_case a where a.shipment_id = s.id and (cst.fn_case_now(a.id)).meaning = 'CUSTODY') and not exists (select 1 from cst.fn_ship_declarations(s.id) d where d.status = 'RELEASED')
  union all select 'MOVEMENT', concat_ws(' · ', w.name, n.description), 'COUNT_DIFFERS', null, null, null, c.id::text, null from cst.warehouse_count c join cst.warehouse w on w.id = c.warehouse_id join cst.warehouse_count_line n on n.count_id = c.id where c.tenant_id = p_tenant and c.closed_at is not null and n.found <> n.book and n.decision is null
  union all select 'EXIT', s.reference, 'NO_EVIDENCE', null, null, null, s.id::text, s.id from s where s.flow = 'FOU' and ops.fn_shipment_left(s.id) and exists (select 1 from cst.customs_file f where f.shipment_id = s.id and f.closed_at is null and not exists (select 1 from cst.customs_file_item q where q.file_id = f.id and q.step = 'EXIT' and q.status <> 'OPEN'))
  union all select 'DRAWBACK', concat_ws(' / ', r.declaration_no, r.line_no), 'NOT_CLAIMED', r.last_day, r.rest, r.currency, r.line_id::text, null from cst.fn_drawback_rights(p_tenant) r where r.closed_at is null and r.rest > 0 and public.fn_module_on(p_tenant, 'DRW')
  union all select 'INSPECTION', coalesce(q.reference, q.authority, s.reference), 'FAILED_INSPECTION', null, null, null, s.id::text, s.id from cst.inspection q join s on s.id = q.shipment_id where q.removed_at is null and q.result = 'FAILED' and not (cst.fn_cleared(s.id)).done
  union all select case q.kind when 'FINDING' then 'INSPECTION' else q.kind end, q.title, 'FINDING ' || q.about, q.due_on, q.amount, q.currency, q.id::text, null from cst.finding q where q.tenant_id = p_tenant and q.removed_at is null and q.done_on is null
  union all select 'DISPUTE', 'DSP-' || lpad(q.case_no::text, 4, '0') || ' · ' || left(q.subject, 120), 'STAGE ' || q.stage, q.appeal_until, q.amount, q.currency, q.id::text, q.shipment_id from cst.dispute q where q.tenant_id = p_tenant and q.removed_at is null and q.status = 'OPEN'
  union all select 'DISPUTE', concat_ws(' · ', n.norm_no, q.material), 'INDUSTRIAL', null, q.impact, q.currency, q.id::text, null from cst.norm_dispute q join cst.norm n on n.id = q.submission_id where q.tenant_id = p_tenant and q.status not in ('CLOSED', 'REVISED') $function$;

CREATE OR REPLACE FUNCTION cst.fn_tab_company(s shipments)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select jsonb_build_object('company', coalesce((select jsonb_agg(jsonb_build_object('id', q.n || coalesce(q.what, ''), 'kind', q.kind, 'what', q.what, 'until', q.until, 'state', case when q.what is null then 'MISSING' when q.until < public.fn_today() then 'EXPIRED' else 'VALID' end) order by q.n, q.what) from (
      select 1 as n, 'REGIME' as kind, g.name_en as what, null::date as until from core.operating_regime g where g.code = o.operating_regime
      union all select 2, 'CAPACITY', s.trade_capacity, null where s.trade_capacity is not null
      union all select 3, case m.code::text when 'FIN' then 'IMPORTERS' else 'EXPORTERS' end, case m.code::text when 'FIN' then c.importers_no else c.exporters_no end, case m.code::text when 'FIN' then c.importers_until else c.exporters_until end where m.code::text in ('FIN', 'FOU')
      union all select 4, 'ZONE', concat_ws(' · ', l.licence_no, l.zone_name), l.valid_to from cst.v_zone_licence l where l.tenant_id = s.tenant_id and coalesce(l.valid_to, 'infinity') >= public.fn_today()
      union all select 5, 'IDA', l.licence_no, l.valid_to from cst.ida_licence l where l.tenant_id = s.tenant_id and l.status = 'ACTIVE'
      union all select distinct 6, 'BROKER', coalesce(b.trade_name_en, b.legal_name_en, b.org_uid::text), null::date from cst.declaration d join core.organizations b on b.org_uid = d.broker_org_uid where d.shipment_id = s.id and d.status <> 'CANCELLED'
      union all select 7, 'MANDATE', nullif(concat_ws(' · ', (k.m).mandate_no, case when (k.m).id is not null then ops.fn_org_name(k.id) end), ''), (k.m).valid_until from (select b.id, cst.fn_mandate_of(s.tenant_id, b.id) as m from (select s.lsp_broker_id as id where s.lsp_broker_id is not null union select b.organization_id from cst.declaration d join core.organizations b on b.org_uid = d.broker_org_uid where d.shipment_id = s.id and d.status <> 'CANCELLED') b where b.id <> s.tenant_id) k) q), '[]'))
  from core.organizations o join public.modules m on m.id = s.module_id left join core.company_profile c on c.organization_id = o.organization_id where o.organization_id = s.tenant_id
$function$;

CREATE OR REPLACE FUNCTION public.fn_compliance_register()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := public.current_tenant_id();
begin
  if v_t is null or not public.fn_module_on(v_t, 'CST') then return '{}'; end if;
  v_t := cst.fn_work_tenant('DUTY', 'SEE');
  return jsonb_build_object('may', ops.fn_may('DUTY', 'PREPARE'), 'today', public.fn_today(),
    'people', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'name', coalesce(u.full_name, u.username)) order by coalesce(u.full_name, u.username)) from public.users u where u.tenant_id = v_t and u.is_active and u.removed_at is null), '[]'),
    'rows', coalesce((select jsonb_agg(to_jsonb(q) || jsonb_build_object('shipment', (select s.reference from public.shipments s where s.id = q.shipment_id))) from (select r.* from cst.fn_register(v_t) r where r.shipment_id is null or not public.fn_shipment_module_off(r.shipment_id) order by r.due nulls last, r.kind, r.what limit 2000) q), '[]'),
    'disputes', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'no', 'DSP-' || lpad(q.case_no::text, 4, '0'), 'shipment_id', q.shipment_id, 'shipment', (select s.reference from public.shipments s where s.id = q.shipment_id), 'declaration', q.declaration_id, 'line', q.line_id, 'declaration_no', d.declaration_no, 'line_no', (select l.line_no from cst.declaration_line l where l.id = q.line_id), 'about', q.about, 'subject', q.subject, 'our_position', q.our_position,
        'customs_position', q.customs_position, 'legal_basis', q.legal_basis, 'amount', q.amount, 'currency', q.currency, 'final_amount', q.final_amount, 'opened_on', q.opened_on, 'reference', q.reference, 'appeal_until', q.appeal_until, 'responsible', q.responsible, 'person', (select u.full_name from public.users u where u.id = q.responsible), 'stage', q.stage, 'status', q.status, 'closed_on', q.closed_on, 'outcome', q.outcome,
        'steps', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'stage', x.stage, 'on', x.on_day, 'reference', x.reference, 'note', x.note, 'by', (select u.full_name from public.users u where u.id = x.created_by)) order by x.on_day, x.created_at) from cst.dispute_step x where x.dispute_id = q.id), '[]')) order by q.status <> 'OPEN', q.case_no desc)
      from cst.dispute q left join cst.declaration d on d.id = q.declaration_id where q.tenant_id = v_t and q.removed_at is null and (q.shipment_id is null or not public.fn_shipment_module_off(q.shipment_id))), '[]'),
    'findings', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'kind', q.kind, 'parent', q.parent_id, 'about', q.about, 'title', q.title, 'found_by', q.found_by, 'found_on', q.found_on, 'reference', q.reference, 'legal_basis', q.legal_basis, 'declaration', q.declaration_id, 'declaration_no', (select d.declaration_no from cst.declaration d where d.id = q.declaration_id), 'amount', q.amount, 'currency', q.currency,
        'responsible', q.responsible, 'person', (select u.full_name from public.users u where u.id = q.responsible), 'due_on', q.due_on, 'note', q.note, 'done_on', q.done_on, 'done_how', q.done_how) order by q.done_on is not null, q.due_on, q.created_at) from cst.finding q where q.tenant_id = v_t and q.removed_at is null), '[]'),
    'brokers', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'open', b.open) order by b.name) from cst.fn_brokers(v_t) b), '[]'),
    'mandates', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'broker', m.broker_id, 'name', ops.fn_org_name(m.broker_id), 'no', m.mandate_no, 'from', m.valid_from, 'until', m.valid_until, 'note', m.note) order by ops.fn_org_name(m.broker_id), m.valid_from desc) from cst.broker_mandate m where m.tenant_id = v_t and m.removed_at is null), '[]'),
    'declarations', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'no', d.declaration_no, 'lines', (select jsonb_agg(jsonb_build_object('id', l.id, 'line', l.line_no, 'item', coalesce(l.item_code, l.description)) order by l.line_no) from cst.declaration_line l where l.declaration_id = d.id)) order by coalesce(d.lodged_at, d.created_at) desc) from (select x.* from cst.declaration x where x.tenant_id = v_t and x.declaration_no is not null and x.status <> 'CANCELLED' and (x.shipment_id is null or not public.fn_shipment_module_off(x.shipment_id)) order by coalesce(x.lodged_at, x.created_at) desc limit 300) d), '[]'));
end $function$;

-- ---------- what the warehouse did with a lot ----------
CREATE OR REPLACE FUNCTION cst.fn_trace_steps(p_tenant uuid, p_item text, p_lot text, p_line uuid)
 RETURNS TABLE(place integer, kind text, day date, reference text, detail text, qty numeric, uom text, by text)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with co as (select core.tenant_org(p_tenant) as uid), z as (select l.* from goods_services.lot l, co where l.organization_uid = co.uid and l.item_code = p_item and l.lot_no = p_lot), g as (select x.base_uom from goods_services.goods_services x, co where x.organization_uid = co.uid and x.item_code = p_item),
    d as (select d.*, l.line_no, l.quantity, l.uom as line_uom, l.description from cst.declaration_line l join cst.declaration d on d.id = l.declaration_id where l.id = p_line)
  select 10, 'ORDER', null::date, w.order_ref, null::text, null::numeric, null::text, null::text from goods_services.lot_packing w, co where w.organization_uid = co.uid and w.item_code = p_item and w.lot_no = p_lot and w.order_ref is not null
  union all select distinct on (v.invoice_no) 20, 'INVOICE', v.invoice_date::date, v.invoice_no, v.description, i.quantity, v.uom, null from cst.declaration_line_invoice i join ops.v_invoice_line_pick v on v.id = i.invoice_line_id where i.declaration_line_id = p_line
  union all select 30, 'PACKING', null, z.consignment_ref, concat_ws(' · ', w.packages, w.pallets), null, null, null from goods_services.lot_packing w join z on z.organization_uid = w.organization_uid and z.item_code = w.item_code and z.lot_no = w.lot_no where w.packages is not null or w.pallets is not null
  union all select 40, 'SHIPMENT', h.started_at::date, h.reference, h.description, null, null, null from d join public.shipments h on h.id = d.shipment_id
  union all select 50, 'DECLARATION', d.lodged_at::date, d.declaration_no || ' / ' || d.line_no, d.description, d.quantity, d.line_uom, null from d
  union all select 55, 'FILED_AT', d.lodged_at::date, (select u.unl_name from md.unl u where u.unl_code = d.customs_office), null, null, null, null from d where d.customs_office is not null
  union all select 60, 'CLEARED', d.released_at::date, d.declaration_no, null, null, null, null from d where d.released_at is not null
  union all select 70, 'RECEIPT', z.received_on, z.lot_no, z.site_code, z.qty, g.base_uom, null from z, g
  -- a line that was taken back, and the line that takes it back, say nothing about the goods
  union all select case e.kind when 'LOADING' then 95 when 'DISCARDED' then 96 when 'CORRECTION' then 97 else 75 end, 'LOT_' || e.kind, e.on_day, coalesce(s.reference, e.paper_no), coalesce(case when e.kind = 'LOADING' then ops.fn_org_name(s.counterparty_id) end, e.why),
      case when e.kind = 'CORRECTION' then e.usable + e.held else e.qty end, g.base_uom, (select u.full_name from public.users u where u.id = e.entered_by)
    from goods_services.lot_entry e join co on co.uid = e.organization_uid cross join g left join public.shipments s on s.id = e.shipment_id
    where e.tenant_id = p_tenant and e.item_code = p_item and e.lot_no = p_lot and e.kind in ('LOADING', 'HELD', 'USABLE', 'DISCARDED', 'CORRECTION') and e.reverses_id is null and not exists (select 1 from goods_services.lot_entry b where b.reverses_id = e.id)
  union all select 80, m.kind, m.moved_on, o.order_no, concat_ws(' · ', o.item_code, o.batch_no), sum(m.qty), max(g.base_uom), null from cst.fn_made_moves(p_tenant) m join cst.fn_made(p_tenant) o on o.order_id = m.order_id cross join g where m.item_code = p_item and m.lot_no = p_lot group by m.kind, m.moved_on, o.order_no, o.item_code, o.batch_no having sum(m.qty) <> 0
  union all select distinct 85, 'APPROVAL', n.document_on, n.document_no, n.norm_no || ' v' || n.version || ' · ' || n.item_code, null::numeric, null, null from cst.norm n where n.tenant_id = p_tenant and n.layer = 'ACCEPTED' and n.status in ('APPROVED', 'REPLACED') and exists (select 1 from cst.norm_line k where k.norm_id = n.id and k.item_code = p_item)
      and exists (select 1 from cst.fn_made(p_tenant) o join cst.fn_made_moves(p_tenant) m on m.order_id = o.order_id where o.item_code = n.item_code and m.item_code = p_item and m.lot_no = p_lot and coalesce(o.finished_on, public.fn_today()) between n.valid_from and coalesce(n.valid_to, 'infinity'))
  union all select 90, 'USED_IN', c.consumed_on, c.output_item || ' · ' || c.output_lot, null, c.qty, g.base_uom, null from goods_services.lot_consumption c, co, g where c.organization_uid = co.uid and c.input_item = p_item and c.input_lot = p_lot
      and not exists (select 1 from goods_services.export_consumption_alloc a where a.organization_uid = co.uid and a.lot_consumption_id = c.id)
  union all select 100, 'EXPORTED', c.as_of, coalesce(e.declaration_no, c.consumption_id::text), concat_ws(' · ', c.output_item, c.output_lot, c.qty || ' ' || c.uom), sum(a.qty), max(g.base_uom), max((select u.full_name from public.users u where u.id = c.created_by))
    from goods_services.export_consumption_alloc a join co on co.uid = a.organization_uid join goods_services.export_consumption c on c.organization_uid = a.organization_uid and c.consumption_id = a.consumption_id and c.kind = 'BUILD' cross join g left join cst.declaration_line el on el.id = c.declaration_line_id left join cst.declaration e on e.id = el.declaration_id
    where a.input_item = p_item and a.input_lot = p_lot and not exists (select 1 from goods_services.export_consumption r where r.organization_uid = co.uid and r.reverses_id = c.consumption_id) group by c.as_of, e.declaration_no, c.consumption_id, c.output_item, c.output_lot, c.qty, c.uom
  union all select 110, r.reason, r.released_on, r.declaration_ref, r.note, r.qty, g.base_uom, (select u.full_name from public.users u where u.id = r.created_by) from goods_services.custody_release r, co, g where r.organization_uid = co.uid and r.item_code = p_item and r.lot_no = p_lot and r.kind = 'RELEASE'
      and not exists (select 1 from goods_services.custody_release b where b.organization_uid = co.uid and b.reverses_id = r.release_id)
  union all select 115, 'REFUSED', q.inspected_on, q.case_no, q.reason, q.rejected_qty, g.base_uom, (select u.full_name from public.users u where u.id = q.prepared_by) from cst.quality_rejection q, g where q.tenant_id = p_tenant and q.item_code = p_item and q.lot_no = p_lot
  union all select 120, 'SETTLEMENT', coalesce(s.assessed_on, s.found_on), s.settlement_no, s.cause, s.qty, s.uom, (select u.full_name from public.users u where u.id = s.prepared_by) from cst.settlement s where s.tenant_id = p_tenant and s.line_id = p_line and s.internal <> 'WITHDRAWN'
  union all select 130, 'COST_ADJUSTMENT', a.booked_on, a.adjustment_no, a.reason, null, null, (select u.full_name from public.users u where u.id = a.prepared_by) from cst.cost_adjustment a where a.tenant_id = p_tenant and a.line_id = p_line and a.status <> 'WITHDRAWN'
  union all select 140, 'BOOKED', e.happened_on, e.reference, a.adjustment_no, null, null, (select u.full_name from public.users u where u.id = e.created_by) from cst.cost_adjustment a join cst.cost_adjustment_event e on e.adjustment_id = a.id and e.action in ('POSTED', 'RECONCILED') where a.tenant_id = p_tenant and a.line_id = p_line and a.status <> 'WITHDRAWN'
$function$;

-- ---------- the local share of an export, for export support ----------
alter table cst.support_programme add column local_pct numeric(5,2) check (local_pct > 0 and local_pct <= 100);
comment on column cst.support_programme.local_pct is 'The local share of the goods that the programme asks for, in percent of their value; empty = it asks for none';

-- What is left of the value of an export line after the materials that are not proven local. Empty when it cannot be said:
-- the materials of a part are not written off, a material has no lot, or a lot has no value.
create function cst.fn_line_local_pct(p_line uuid) returns numeric
language sql stable set search_path to '' as $function$
  with l as (select x.id, x.quantity, x.uom, cst.fn_line_value(x.id) as value, core.tenant_org(d.tenant_id) as uid, d.tax_currency = cst.fn_base_currency(core.tenant_org(d.tenant_id)) as same from cst.declaration_line x join cst.declaration d on d.id = x.declaration_id where x.id = p_line),
    c as (select x.* from goods_services.export_consumption x join l on l.uid = x.organization_uid where x.declaration_line_id = l.id and x.kind = 'BUILD' and not exists (select 1 from goods_services.export_consumption b where b.organization_uid = x.organization_uid and b.reverses_id = x.consumption_id)),
    parts as (select case when z.origin_country = left(z.organization_uid, 2) and z.origin_basis in ('CERTIFICATE', 'SUPPLIER_DECLARATION') and z.origin_document_ref is not null then 0
        when z.lot_source <> 'PRODUCTION' then z.invoice_value * z.fx_rate / z.qty * t.qty end as abroad
      from c join goods_services.export_consumption_alloc a on a.organization_uid = c.organization_uid and a.consumption_id = c.consumption_id cross join lateral goods_services.lot_trace(a.organization_uid, a.input_item, a.input_lot, a.qty) t
        join goods_services.lot z on z.organization_uid = a.organization_uid and z.item_code = t.item_code and z.lot_no = t.lot_no where t.is_leaf),
    short as (select 1 from c join goods_services.export_consumption_line n on n.organization_uid = c.organization_uid and n.consumption_id = c.consumption_id and n.line_role = 'INPUT'
      where not exists (select 1 from goods_services.export_consumption_line k where k.organization_uid = n.organization_uid and k.consumption_id = n.consumption_id and k.depth = n.depth + 1 and k.parent_item = n.input_item and k.path[1:array_length(n.path, 1)] = n.path)
        and n.gross_qty - coalesce((select sum(a.qty) from goods_services.export_consumption_alloc a where a.organization_uid = n.organization_uid and a.consumption_id = n.consumption_id and a.line_no = n.line_no), 0) > 0.000001)
  select case when l.same and l.value > 0 and not exists (select 1 from short) and (select count(*) > 0 and count(*) = count(p.abroad) from parts p)
      and not exists (select 1 from c where c.uom = l.uom having sum(c.qty) < l.quantity) then greatest(0, round(100 * (l.value - (select sum(p.abroad) from parts p)) / l.value, 2)) end from l
$function$;

CREATE OR REPLACE FUNCTION public.fn_programme_save(p jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_id uuid := nullif(p ->> 'id', '')::uuid; g cst.support_programme; n cst.support_programme; x jsonb; i int := 0; v_was text; v_now text; v_markets text[] := (select array_agg(distinct upper(trim(m)) order by upper(trim(m))) from regexp_split_to_table(coalesce(p ->> 'markets', ''), '[,; ]+') m where trim(m) <> ''); v_pct numeric := nullif(p ->> 'collected_pct', '')::numeric; v_local numeric := nullif(p ->> 'local_pct', '')::numeric;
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
  if v_local <= 0 or v_local > 100 then raise exception 'The local share is above 0 and up to 100'; end if;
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
    without_zones = coalesce((p ->> 'without_zones')::boolean, false), conditions = nullif(trim(p ->> 'conditions'), ''), council = left(nullif(trim(p ->> 'council'), ''), 200), markets = v_markets, collected_pct = v_pct, local_pct = v_local, updated_at = now() where id = v_id returning * into n;
  select string_agg(concat_ws('|', upper(trim(r.sector)), r.hs_prefix, r.rate_pct::float8), ',' order by upper(trim(r.sector)), r.hs_prefix) into v_now from cst.support_rate r where r.programme_id = v_id;
  if exists (select 1 from cst.claim c where c.programme_id = v_id) and (v_was, g.name, g.exports_from, g.ceiling, g.currency, g.without_zones, g.markets, g.collected_pct, g.local_pct) is distinct from (v_now, n.name, n.exports_from, n.ceiling, n.currency, n.without_zones, n.markets, n.collected_pct, n.local_pct) then
    raise exception 'A claim uses this programme. Only its last days, its source and its conditions can change. Add a new programme for new rates.';
  end if;
  return v_id;
exception when unique_violation then raise exception 'There is already a programme with this name';
end $function$;

CREATE OR REPLACE FUNCTION public.fn_edf_forecast()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := public.current_tenant_id();
begin
  perform public.fn_need_module('EDF');
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not ops.fn_may('DUTY', 'SEE') then raise exception 'This page is for the Logistics Manager, admins and people whose work role opens it.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'exports', coalesce((select jsonb_agg(jsonb_build_object('declaration_id', d.id, 'declaration_no', d.declaration_no, 'released_on', d.released_at::date, 'currency', d.currency, 'to', left(d.discharge_place, 2), 'value', (select case when bool_and(l.customs_value is not null) then sum(l.customs_value) end from cst.declaration_line l where l.declaration_id = d.id),
        'received', cst.fn_export_received(d.id), 'received_pct', cst.fn_export_received_pct(d.id),
        'receipts', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'amount', r.amount, 'received_on', r.received_on, 'reference', r.reference, 'note', r.note, 'reverses_id', r.reverses_id, 'reversed', exists (select 1 from cst.export_receipt b where b.reverses_id = r.id)) order by r.id desc) from cst.export_receipt r where r.declaration_id = d.id), '[]')) order by d.released_at desc nulls first, d.declaration_no)
      from cst.declaration d where d.tenant_id = v_t and d.direction = 'EXPORT' and d.status not in ('DRAFT', 'CANCELLED')), '[]'),
    'expected', coalesce((select jsonb_agg(to_jsonb(q) || jsonb_build_object('expected', round(q.open_value * q.rate_pct / 100, 2) + round(q.open_value * coalesce(q.trademark_pct, 0) / 100, 2)) order by q.programme, q.released_on, q.declaration_no, q.line_no) from (
        select g.id as programme_id, g.name as programme, s.verified_on is not null as confirmed, g.apply_by, d.id as declaration_id, d.declaration_no, l.line_no, coalesce(l.description, l.item_code) as goods, d.released_at::date as released_on, d.tax_currency as currency,
          v.value, greatest(v.value - coalesce(c.basis, 0), 0) as open_value, h.rate_pct, h.several, case when cst.fn_trademark_of(v_t, l.item_code, d.released_at::date) is not null then cst.fn_trademark_pct(d.released_at::date) end as trademark_pct, g.collected_pct, cst.fn_export_received_pct(d.id) as received_pct, g.local_pct, f.share as local_share,
          case when v.value is null then 'VALUE' when g.markets is not null and d.discharge_place is null then 'PLACE' when g.apply_by < public.fn_today() then 'LATE' when g.collected_pct > coalesce(cst.fn_export_received_pct(d.id), 0) then 'MONEY'
            when g.local_pct > f.share then 'LOCAL' when g.local_pct is not null and f.share is null then 'LOCAL_OPEN' end as missing
        from cst.support_programme g join cst.reg_source s on s.id = g.source_id
        join cst.declaration d on d.tenant_id = v_t and d.direction = 'EXPORT' and d.status = 'RELEASED' and d.released_at::date >= g.exports_from and d.released_at::date <= coalesce(g.exports_to, 'infinity') and (g.markets is null or d.discharge_place is null or left(d.discharge_place, 2) = any (g.markets))
          and not (g.without_zones and d.regime in ('FREE_ZONE', 'ECONOMIC_ZONE'))
        join cst.declaration_line l on l.declaration_id = d.id cross join lateral (select cst.fn_line_value(l.id) as value) v
        cross join lateral (select case when g.local_pct is not null then cst.fn_line_local_pct(l.id) end as share) f
        -- the longest code that fits; of several rates for it the lowest, so that nobody counts on too much
        cross join lateral (select min(z.rate_pct) as rate_pct, count(distinct z.rate_pct) > 1 as several from (select r.rate_pct, rank() over (order by length(r.hs_prefix) desc nulls last) as k from cst.support_rate r where r.programme_id = g.id and (r.hs_prefix is null or starts_with(regexp_replace(coalesce(l.hs_code, ''), '\D', '', 'g'), r.hs_prefix))) z where z.k = 1) h
        left join lateral (select sum(x.basis) as basis from cst.claim_line x join cst.claim k on k.id = x.claim_id where x.declaration_line_id = l.id and k.programme_id = g.id and k.status not in ('CANCELLED', 'REJECTED')) c on true
        where h.rate_pct is not null and (v.value is null or v.value > coalesce(c.basis, 0))) q), '[]'));
end $function$;

CREATE OR REPLACE FUNCTION public.fn_rcv_claim_event_save(p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := cst.fn_work_tenant('DUTY', ops.fn_step_level(p ->> 'action')); c cst.claim; m record; k record; o cst.claim_event; act text := p ->> 'action'; v_to text; v_on date := cst.fn_day(p ->> 'happened_on');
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
  if act in ('REVIEW', 'APPROVE', 'SUBMIT') and exists (select 1 from cst.claim_line l join cst.declaration_line dl on dl.id = l.declaration_line_id join cst.declaration d on d.id = dl.declaration_id
      where l.claim_id = c.id and l.trademark_id is not null and l.trademark_pct is distinct from cst.fn_trademark_pct(d.released_at::date)) then
    raise exception 'The trademark incentive changed since this claim was saved. Open the claim as a draft and save it again.';
  end if;
  if act = 'APPROVE' then
    if c.prepared_by = auth.uid() and not ops.fn_super_decides() and coalesce((select s.two_people from cst.compliance_setting s where s.tenant_id = v_t), true) then
      raise exception 'Another person than the one who prepared the claim has to approve it' using errcode = '42501';
    end if;
    if v_note is null and not exists (select 1 from cst.reg_source r where r.id = c.source_id and r.verified_on is not null) then
      raise exception 'The legal source of this claim is not confirmed. Enter why the claim may go ahead.';
    end if;
  elsif act = 'SUBMIT' then
    perform cst.fn_may_go_out(v_t, c.id, v_on);
    for k in select distinct d.id, d.declaration_no, g.collected_pct, coalesce(cst.fn_export_received_pct(d.id), 0) as pct from cst.support_programme g join cst.claim_line x on x.claim_id = c.id join cst.declaration_line l on l.id = x.declaration_line_id join cst.declaration d on d.id = l.declaration_id
        where g.id = c.programme_id and g.collected_pct is not null loop
      if k.pct < k.collected_pct then raise exception 'Export %: % %% of its value came in from abroad, the programme asks for % %%', k.declaration_no, k.pct::float8, k.collected_pct::float8; end if;
    end loop;
    -- a share that cannot be worked out stops nobody: the authority looks at the papers
    for k in select d.declaration_no || ' / ' || l.line_no as line, g.local_pct, cst.fn_line_local_pct(l.id) as pct from cst.support_programme g join cst.claim_line x on x.claim_id = c.id join cst.declaration_line l on l.id = x.declaration_line_id join cst.declaration d on d.id = l.declaration_id
        where g.id = c.programme_id and g.local_pct is not null loop
      if k.pct < k.local_pct then raise exception 'Export %: its local share is % %%, the programme asks for % %%', k.line, k.pct::float8, k.local_pct::float8; end if;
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

revoke all on function cst.fn_brokers(uuid), cst.fn_mandate_of(uuid, uuid), cst.fn_line_local_pct(uuid), public.fn_mandate_save(jsonb) from public, anon, authenticated;
grant execute on function public.fn_mandate_save(jsonb) to authenticated, service_role;
select public.fn_app_change_note('Customs', 'The mandate of a customs broker is kept with its first and last day on COMPLIANCE & DISPUTES; the app reminds before it ends and names a broker that works without one. MATERIAL TRACE shows what the warehouse did with a lot: loaded, put aside, usable again, thrown away, corrected. A support programme can ask for a local share, and EXPECTED SUPPORT works it out from the lots of the export.');
