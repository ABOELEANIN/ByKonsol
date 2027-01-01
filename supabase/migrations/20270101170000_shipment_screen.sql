set local lock_timeout = '3s';
-- One screen for each shipment (docs/adr/0094): what its tabs show that no card of the shipment showed before. It only reads; every change stays with its owner.

-- the consignments of the landed cost that hold goods of a shipment
create function cst.fn_consignments_of(p_shipment uuid) returns setof text language sql stable set search_path to '' as $$
  select distinct z.consignment_ref from public.shipments s join goods_services.lot z on z.organization_uid = core.tenant_org(s.tenant_id) where s.id = p_shipment and z.consignment_ref is not null
    and (z.consignment_ref = s.reference or exists (select 1 from cst.declaration_line l join cst.declaration d on d.id = l.declaration_id where l.id = z.declaration_line_id and d.shipment_id = s.id))
$$;

create function cst.fn_tab_readiness(s public.shipments) returns jsonb language sql stable set search_path to '' as $$
  select jsonb_build_object('no', (select h.file_no from cst.shipment_customs h where h.shipment_id = s.id),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'file', f.id, 'part', f.part_no, 'route', f.route, 'state', cst.fn_file_state(f), 'step', i.step, 'who', t.who, 'status', i.status, 'reference', i.reference, 'until', i.valid_until) order by f.part_no, t.sort)
      from cst.customs_file f join cst.customs_file_item i on i.file_id = f.id join cst.file_step t on t.code = i.step where f.shipment_id = s.id), '[]'),
    'files', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'part', f.part_no, 'route', f.route, 'state', cst.fn_file_state(f), 'due', f.due_on) order by f.part_no) from cst.customs_file f where f.shipment_id = s.id), '[]'))
$$;
create function cst.fn_tab_numbers(s public.shipments) returns jsonb language sql stable set search_path to '' as $$
  select jsonb_build_object('rows', coalesce((select jsonb_agg(jsonb_build_object('id', q.kind || q.no, 'kind', q.kind, 'no', q.no, 'until', q.until, 'state', c ->> 'state', 'why', c ->> 'why', 'by', c ->> 'by', 'on', c ->> 'on') order by q.kind, q.no) from (
      select 'ACID' as kind, ops.fn_customs_ref(s.id, 'ACID') as no, (select a.valid_until from cst.acid a where a.tenant_id = s.tenant_id and a.acid_no = ops.fn_customs_ref(s.id, 'ACID')) as until
      union all select 'UCRD', ops.fn_customs_ref(s.id, 'UCR'), null) q left join lateral (select x as c from jsonb_array_elements(cst.fn_checks_of(s.id)) x where x ->> 'kind' = q.kind limit 1) k on true where q.no is not null), '[]'),
    'exempt', (select jsonb_build_object('why', e.reason, 'paper', e.document_ref) from cst.acid_exemption e where e.id = cst.fn_acid_exempt(s.id)))
$$;
-- the HS code of the same goods on the order, the invoice and the declaration, beside the code of the product
create function cst.fn_tab_hs(s public.shipments) returns jsonb language sql stable set search_path to '' as $$
  select jsonb_build_object('rows', coalesce((select jsonb_agg(jsonb_build_object('id', q.item, 'item', q.item, 'name', q.name, 'product', q.product, 'order', q.ordered, 'invoice', q.invoiced, 'declared', q.declared, 'origin', q.origin, 'differs', cardinality(array(select distinct left(u, 6) from unnest(q.product || q.ordered || q.invoiced || q.declared) u where u <> '')) > 1,
      'state', c ->> 'state', 'why', c ->> 'why', 'by', c ->> 'by', 'on', c ->> 'on') order by q.item) from (
    select w.item, min(w.name) as name, array_remove(array[max(g.hs_code)], null) as product, max(g.default_origin_country) as origin, array(select distinct u from unnest(array_agg(w.hs)) u where u is not null order by u) as ordered,
      array(select distinct l.hs_code from ops.commercial_invoice_line l join ops.commercial_invoice i on i.id = l.invoice_id where i.shipment_id = s.id and l.item_code = w.item and l.hs_code is not null order by 1) as invoiced,
      array(select distinct l.hs_code from cst.declaration_line l join cst.declaration d on d.id = l.declaration_id where d.shipment_id = s.id and d.status <> 'CANCELLED' and l.item_code = w.item and l.hs_code is not null order by 1) as declared
    from (select cst.fn_line_item(x) as item, coalesce(p.description_en, o.description_en) as name, nullif(coalesce(p.hs_code, o.hs_code), '') as hs from ops.shipment_line x left join public.purchase_order_lines p on p.id = x.po_line_id left join public.sales_order_lines o on o.id = x.so_line_id where x.shipment_id = s.id) w
      left join goods_services.goods_services g on g.organization_uid = core.tenant_org(s.tenant_id) and g.item_code = w.item where w.item is not null group by w.item) q
    left join lateral (select x as c from jsonb_array_elements(cst.fn_checks_of(s.id)) x where x ->> 'kind' = 'HS' and q.item in (x ->> 'subject', x ->> 'title') limit 1) k on true), '[]'))
$$;
create function cst.fn_tab_approvals(s public.shipments) returns jsonb language sql stable set search_path to '' as $$
  select jsonb_build_object('rows', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'authority', p.authority, 'authority_name', coalesce(p.authority_name, a.name), 'no', p.permit_no, 'item', cst.fn_line_item(x), 'quantity', trim_scale(u.quantity), 'uom', x.uom, 'until', p.valid_until,
      'state', case when p.ended_at is not null then 'ENDED' when p.valid_until < public.fn_today() then 'EXPIRED' else 'VALID' end) order by p.authority, p.permit_no, u.id)
    from cst.permit_use u join cst.permit p on p.id = u.permit_id join cst.permit_authority a on a.code = p.authority join ops.shipment_line x on x.id = u.shipment_line_id where x.shipment_id = s.id and u.taken_back_at is null), '[]'), 'registers', cst.fn_registers_short(s.id))
$$;
create function cst.fn_tab_assessment(s public.shipments) returns jsonb language sql stable set search_path to '' as $$
  select jsonb_build_object('rows', coalesce((select jsonb_agg(jsonb_build_object('id', q.id || q.tax_type, 'declaration', q.id, 'no', q.declaration_no, 'channel', q.channel, 'tax', q.tax_type, 'amount', q.amount, 'paid', q.paid, 'estimate', q.estimate, 'currency', coalesce(q.tax_currency, q.currency), 'receipt', q.payment_ref) order by q.created_at, q.id, q.tax_type)
      from (select d.id, d.declaration_no, d.channel, d.tax_currency, d.currency, d.payment_ref, d.created_at, t.tax_type, sum(t.amount) as amount, sum(t.paid_amount) as paid, bool_or(t.is_estimate) as estimate from cst.declaration d join cst.declaration_line l on l.declaration_id = d.id join cst.declaration_tax t on t.line_id = l.id
        where d.shipment_id = s.id and d.status <> 'CANCELLED' group by d.id, t.tax_type) q), '[]'),
    'events', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'kind', e.kind, 'on', e.happened_on, 'reference', e.reference, 'note', e.note) order by e.happened_on, e.id) from cst.customs_file f join cst.customs_file_event e on e.file_id = f.id
      where f.shipment_id = s.id and e.kind in ('SUBMITTED', 'REGISTERED', 'HOLD', 'HOLD_OVER', 'INSPECTED', 'ASSESSED') and not exists (select 1 from cst.customs_file_event b where b.takes_back = e.id)), '[]'))
$$;
-- duty that is suspended, deferred or still payable, and the securities that cover the declarations
create function cst.fn_tab_obligations(s public.shipments) returns jsonb language sql stable set search_path to '' as $$
  select jsonb_build_object('rows', coalesce((select jsonb_agg(jsonb_build_object('id', o.line_id || o.component, 'no', concat_ws(' / ', d.declaration_no, l.line_no), 'component', o.component, 'assessed', o.assessed, 'paid', o.paid, 'suspended', o.suspended, 'deferred', o.deferred, 'payable', o.payable, 'currency', d.tax_currency) order by d.created_at, l.line_no, o.component)
      from cst.declaration d join cst.declaration_line l on l.declaration_id = d.id cross join lateral cst.fn_obligations(s.tenant_id, l.id) o where d.shipment_id = s.id and d.status <> 'CANCELLED'), '[]'),
    'securities', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'no', q.guarantee_no, 'kind', q.kind, 'used', q.used, 'currency', q.currency, 'until', q.expires_on) order by q.guarantee_no) from (
        select g.id, g.guarantee_no, g.kind, g.currency, g.expires_on, sum(case m.kind when 'USE' then m.amount else -m.amount end) as used from cst.guarantee g join cst.guarantee_move m on m.guarantee_id = g.id and m.kind in ('USE', 'RELEASE', 'CLAIM') join cst.declaration d on d.id = m.declaration_id
        where d.shipment_id = s.id and g.tenant_id = s.tenant_id and not exists (select 1 from cst.guarantee_move r where r.reverses_id = m.id) group by g.id) q), '[]'),
    'claims', coalesce((select jsonb_agg(distinct jsonb_build_object('id', k.id, 'no', k.claim_no, 'module', k.module, 'status', k.status)) from cst.claim k join cst.claim_line c on c.claim_id = k.id join cst.declaration_line l on l.id = c.declaration_line_id join cst.declaration d on d.id = l.declaration_id where d.shipment_id = s.id and k.status <> 'CANCELLED'), '[]'))
$$;
create function cst.fn_tab_containers(s public.shipments) returns jsonb language sql stable set search_path to '' as $$
  select jsonb_build_object('rows', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'no', u.container_no, 'kind', u.unit_type, 'size', u.size_type, 'seal', u.seal_no, 'gross', trim_scale(u.gross_kg), 'arrived', u.arrived_on, 'left', u.left_on, 'returned', u.returned_on, 'waits', case when u.arrived_on is null then coalesce(cst.fn_place_name(u.waits_at), u.waits_at) end, 'until', u.waits_until,
      'why', case when u.left_on is null and u.container_no is not null and public.fn_module_on(s.tenant_id, 'CST') then cst.fn_container_waits(s.id, u.container_no) end) order by u.line_no, u.container_no, u.id) from ops.consignment_unit u where u.shipment_id = s.id), '[]'))
$$;
-- what was paid or charged for the shipment: charges of its consignments and the costs that its service providers noted
create function cst.fn_tab_expenses(s public.shipments) returns jsonb language sql stable set search_path to '' as $$
  select jsonb_build_object('rows', coalesce((select jsonb_agg(jsonb_build_object('id', h.id, 'code', h.charge_code, 'name', y.name_en, 'stage', h.stage, 'amount', round(h.amount, 2), 'currency', h.currency, 'on', h.charge_date, 'paper', h.invoice_ref, 'consignment', h.consignment_ref) order by h.charge_date nulls last, h.id)
      from goods_services.landed_charge h left join lateral (select t.name_en from goods_services.charge_type t where t.organization_uid = h.organization_uid and t.charge_code = h.charge_code order by t.effective_from desc limit 1) y on true
      where h.organization_uid = core.tenant_org(s.tenant_id) and h.reverses_id is null and not exists (select 1 from goods_services.landed_charge b where b.organization_uid = h.organization_uid and b.reverses_id = h.id) and h.consignment_ref in (select cst.fn_consignments_of(s.id) union select s.reference) and public.fn_module_on(s.tenant_id, 'LCM') and not public.fn_my_module_off('LCM')), '[]'),
    'noted', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'what', c.description, 'amount', c.amount, 'currency', c.currency, 'on', c.spent_on, 'paper', c.paper_no, 'by', ops.fn_org_name(c.provider_organization_id), 'supplier', c.supplier) order by c.spent_on, c.id)
      from ops.provider_cost c join ops.provider_job j on j.id = c.job_id where j.shipment_id = s.id), '[]'))
$$;
create function cst.fn_tab_landed(s public.shipments) returns jsonb language sql stable set search_path to '' as $$
  select jsonb_build_object('currency', cst.fn_base_currency(core.tenant_org(s.tenant_id)), 'rows', coalesce((select jsonb_agg(jsonb_build_object('id', q.item_code || q.lot_no || q.charge_code, 'consignment', q.consignment_ref, 'item', q.item_code, 'lot', q.lot_no, 'code', q.charge_code, 'stage', q.stage, 'amount', q.amount) order by q.consignment_ref, q.item_code, q.lot_no, q.charge_code) from (
      select r.consignment_ref, r.stage, a.item_code, a.lot_no, a.charge_code, sum(a.amount_base) as amount from cst.fn_consignments_of(s.id) c (ref) cross join lateral (select x.* from goods_services.landed_run x where x.organization_uid = core.tenant_org(s.tenant_id) and x.consignment_ref = c.ref order by x.run_id desc limit 1) r
        join goods_services.landed_allocation a on a.organization_uid = r.organization_uid and a.run_id = r.run_id group by 1, 2, 3, 4, 5) q), '[]'))
$$;
-- what happened, and who wrote it down. Customs events only for somebody who may see customs
create function cst.fn_tab_history(s public.shipments, p_customs boolean) returns jsonb language sql stable set search_path to '' as $$
  select jsonb_build_object('rows', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'at', q.at, 'day', q.day, 'of', q.of, 'what', q.what, 'detail', q.detail, 'by', (select u.full_name from public.users u where u.id = q.actor)) order by coalesce(q.at, q.day::timestamptz) desc, q.id) from (
      select 'S' as id, s.created_at as at, null::date as day, 'CREATED' as of, null::text as what, s.reference as detail, s.created_by as actor
      union all select 'M' || m.event_code, m.actual_at, null, 'DATE', coalesce((select min(e.evt_name) from md.evt e where e.evt_code = m.event_code), initcap(replace(m.event_code, '_', ' '))), m.location_code, null from ops.milestone m where m.shipment_id = s.id and m.actual_at is not null
      union all select 'P' || p.id, p.completed_at, null, 'STEP', null, t.name, p.acted_by from public.shipment_steps p join public.steps t on t.id = p.step_id where p.shipment_id = s.id and p.completed_at is not null
      union all select 'F' || e.id, e.created_at, null, 'CUSTOMS', e.kind, concat_ws(' · ', e.reference, e.note), e.created_by from cst.customs_file f join cst.customs_file_event e on e.file_id = f.id where p_customs and f.shipment_id = s.id
      union all select 'C' || (c ->> 'kind') || (c ->> 'subject'), null, (c ->> 'on')::date, 'CHECK', c ->> 'kind', concat_ws(' · ', c ->> 'title', c ->> 'why'), (select u.id from public.users u where u.full_name = c ->> 'by' and u.tenant_id = s.tenant_id limit 1) from jsonb_array_elements(cst.fn_checks_of(s.id)) c where p_customs and c ->> 'on' is not null and c ->> 'state' in ('OK', 'BACK')
    ) q where coalesce(q.at, q.day::timestamptz) is not null), '[]'))
$$;

-- one tab, read when it is opened; null for somebody who may not see it
create function public.fn_shipment_tab(p_shipment uuid, p_tab text) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_t uuid := public.current_tenant_id(); s public.shipments; v_customs boolean;
begin
  select * into s from public.shipments x where x.id = p_shipment and x.tenant_id = v_t and x.module_id <> all (coalesce(public.fn_my_modules_off(), '{}'));
  if s.id is null or not ops.fn_may('SHIPMENTS|DUTY|COST', 'SEE') then return null; end if;
  v_customs := public.fn_module_on(v_t, 'CST') and not public.fn_my_module_off('CST') and ops.fn_may('SHIPMENTS|DUTY', 'SEE');
  if p_tab in ('EXPENSES', 'LANDED') then
    if not ops.fn_may('COST', 'SEE') then return null; end if;
    return case when p_tab = 'EXPENSES' then cst.fn_tab_expenses(s) when public.fn_module_on(v_t, 'LCM') and not public.fn_my_module_off('LCM') then cst.fn_tab_landed(s) end;
  elsif p_tab = 'CONTAINERS' then return cst.fn_tab_containers(s);
  elsif p_tab = 'HISTORY' then return cst.fn_tab_history(s, v_customs);
  elsif p_tab = 'CST_CHECKS' then return case when v_customs then jsonb_build_object('rows', cst.fn_checks_of(s.id)) end;
  elsif not v_customs then return null; end if;
  return case p_tab when 'CST_READINESS' then cst.fn_tab_readiness(s) when 'CST_NUMBERS' then cst.fn_tab_numbers(s) when 'HS' then cst.fn_tab_hs(s) when 'DECLARATIONS' then cst.fn_whole_file(s.id) when 'APPROVALS' then cst.fn_tab_approvals(s)
    when 'ASSESSMENT' then cst.fn_tab_assessment(s) when 'OBLIGATIONS' then cst.fn_tab_obligations(s) end;
end $$;
-- which tabs this person has: without Customs its group is gone, Landed cost only with its module
create function public.fn_shipment_tabs(p_shipment uuid) returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('customs', m.code::text in ('FIN', 'FOU') and not s.is_request and public.fn_module_on(s.tenant_id, 'CST') and not public.fn_my_module_off('CST') and ops.fn_may('SHIPMENTS|DUTY', 'SEE'), 'costs', not s.is_request and ops.fn_may('COST', 'SEE'), 'landed', not s.is_request and public.fn_module_on(s.tenant_id, 'LCM') and not public.fn_my_module_off('LCM') and ops.fn_may('COST', 'SEE'),
    'more', not s.is_request and ops.fn_may('SHIPMENTS|DUTY|COST', 'SEE')) from public.shipments s join public.modules m on m.id = s.module_id where s.id = p_shipment and s.tenant_id = public.current_tenant_id()
$$;

revoke all on function public.fn_shipment_tab(uuid, text), public.fn_shipment_tabs(uuid), cst.fn_consignments_of(uuid), cst.fn_tab_readiness(public.shipments), cst.fn_tab_numbers(public.shipments), cst.fn_tab_hs(public.shipments), cst.fn_tab_approvals(public.shipments), cst.fn_tab_assessment(public.shipments),
  cst.fn_tab_obligations(public.shipments), cst.fn_tab_containers(public.shipments), cst.fn_tab_expenses(public.shipments), cst.fn_tab_landed(public.shipments), cst.fn_tab_history(public.shipments, boolean) from public, anon, authenticated;
grant execute on function public.fn_shipment_tab(uuid, text), public.fn_shipment_tabs(uuid) to authenticated;
select public.fn_app_change_note('Shipments', 'The page of a shipment has five groups with 22 tabs: OVERVIEW, GOODS AND PAPERS, TRANSPORT, CUSTOMS and COSTS. Logistics and Customs work on the same page, and each tab is read only when it is opened. Without Customs its group is gone.');
