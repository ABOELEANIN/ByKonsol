-- Landed cost after a settlement with customs (programme V6.0, sections 58 to 63): the cost as it was stays, each change is a
-- record of its own per import line and lot, with what Finance decided about every part and the evidence that Finance knows.

-- 1. Adjustments -------------------------------------------------------------------------------------------------------------------------------
create table cst.cost_adjustment (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  adjustment_no text not null check (length(trim(adjustment_no)) between 1 and 60),
  version integer not null default 1,
  line_id uuid not null references cst.declaration_line (id),
  settlement_id uuid references cst.settlement (id),
  cause text not null check (cause in ('ICA_DEVIATION', 'EXCESS_LOSS', 'REASSESSMENT', 'TAD_SETTLEMENT', 'FZN_SETTLEMENT', 'EZN_SETTLEMENT', 'ADDITIONAL_DUTY', 'MONTHLY_CHARGE', 'VAT_ADJUSTMENT', 'DRAWBACK_REFUND', 'EXCEPTIONAL_REFUND', 'DECISION_REVERSED', 'OTHER')),
  currency text not null,
  booked_on date not null,
  reference text not null check (length(trim(reference)) between 1 and 200),
  reason text not null check (length(trim(reason)) between 1 and 1000),
  status text not null default 'DRAFT' check (status in ('DRAFT', 'REVIEWED', 'APPROVED', 'NOTIFIED', 'ACKNOWLEDGED', 'TREATED', 'POSTED', 'RECONCILED', 'CLOSED', 'DISPUTED', 'WITHDRAWN')),
  finance_person uuid,
  answer_by date,
  reverses_id uuid references cst.cost_adjustment (id),
  prepared_by uuid default auth.uid(),
  reviewed_by uuid,
  approved_by uuid,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, adjustment_no)
);
comment on table cst.cost_adjustment is '[Landed cost adjustments|Customs|adjustment_no|adjustment_no,cause,currency,booked_on,status] What a settlement, a reassessment or a refund of customs changes in the landed cost of one import line. The first cost is kept; a correction is one more adjustment or a reversal.';
create unique index ux_cost_adjustment_reversal on cst.cost_adjustment (reverses_id) where status <> 'WITHDRAWN';
create unique index ux_cost_adjustment_open on cst.cost_adjustment (settlement_id) where status in ('DRAFT', 'REVIEWED');
create index ix_cost_adjustment_line on cst.cost_adjustment (line_id);
create index ix_cost_adjustment_finance on cst.cost_adjustment (finance_person);

create table cst.cost_adjustment_part (
  adjustment_id uuid not null references cst.cost_adjustment (id) on delete cascade,
  tenant_id uuid not null references core.organizations (organization_id),
  code text not null check (code in ('DUTY_PRINCIPAL_DUE', 'ADDITIONAL_CUSTOMS_CHARGE', 'VAT_ON_ADDITIONAL_CUSTOMS_CHARGE', 'OTHER_DUTY_ADJUSTMENT', 'OTHER_VAT_ADJUSTMENT')),
  amount numeric(18,2) not null check (amount <> 0),
  accounting text check (accounting in ('COST_OF_GOODS', 'EXPENSE', 'RECEIVABLE', 'MEMO')),
  account text,
  basis text,
  primary key (adjustment_id, code)
);
comment on table cst.cost_adjustment_part is '[Parts of landed cost adjustments|Customs|code|code,amount,accounting,account] Each amount of an adjustment with the treatment that Finance had set on that day. A part without a treatment stops the approval.';
create index ix_cost_adjustment_part_tenant on cst.cost_adjustment_part (tenant_id);

create table cst.cost_adjustment_lot (
  adjustment_id uuid not null references cst.cost_adjustment (id) on delete cascade,
  tenant_id uuid not null references core.organizations (organization_id),
  item_code text not null,
  lot_no text not null,
  site_code text,
  uom text,
  qty numeric(28,10) not null check (qty > 0),
  original jsonb not null,
  base_total numeric(18,2),
  earlier numeric(18,2) not null default 0,
  amounts jsonb not null default '{}',
  capitalised numeric(18,2) not null default 0,
  raw_qty numeric(28,10) not null default 0 check (raw_qty >= 0),
  wip_qty numeric(28,10) not null default 0 check (wip_qty >= 0),
  made_qty numeric(28,10) not null default 0 check (made_qty >= 0),
  sold_qty numeric(28,10) not null default 0 check (sold_qty >= 0),
  exported_qty numeric(28,10) not null default 0 check (exported_qty >= 0),
  scrapped_qty numeric(28,10) not null default 0 check (scrapped_qty >= 0),
  other_qty numeric(28,10) not null default 0 check (other_qty >= 0),
  places jsonb not null default '{}',
  by_hand_why text check (length(by_hand_why) <= 1000),
  primary key (adjustment_id, item_code, lot_no),
  check (raw_qty + wip_qty + made_qty + sold_qty + exported_qty + scrapped_qty + other_qty = qty)
);
comment on table cst.cost_adjustment_lot is '[Lots of landed cost adjustments|Customs|lot_no|item_code,lot_no,qty,base_total,earlier,capitalised] The landed cost of a lot before and after an adjustment, and where its material is: in stock, in work, in products, sold, exported or scrapped.';
create index ix_cost_adjustment_lot_tenant on cst.cost_adjustment_lot (tenant_id, item_code, lot_no);

create table cst.cost_adjustment_event (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references core.organizations (organization_id),
  adjustment_id uuid not null references cst.cost_adjustment (id) on delete cascade,
  action text not null,
  happened_on date not null,
  reference text check (length(reference) <= 200),
  note text check (length(note) <= 2000),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
comment on table cst.cost_adjustment_event is '[Steps of landed cost adjustments|Customs|action|action,happened_on,reference,note] Every step of an adjustment: who did what, when, and with which evidence.';
create index ix_cost_adjustment_event_adjustment on cst.cost_adjustment_event (adjustment_id);
create index ix_cost_adjustment_event_tenant on cst.cost_adjustment_event (tenant_id);

do $$
declare t text;
begin
  foreach t in array array['cost_adjustment', 'cost_adjustment_part', 'cost_adjustment_lot', 'cost_adjustment_event'] loop
    execute format('alter table cst.%I enable row level security', t);
    execute format('revoke all on cst.%I from public, anon, authenticated', t);
    execute format('grant select on cst.%I to authenticated', t);
    execute format('create policy tenant_read on cst.%I for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), ''{}''::uuid[])))', t);
    execute format('create policy "managers: read" on cst.%I as restrictive for select to authenticated using ((select public.fn_is_manager()))', t);
    execute format('create policy "modules of the person" on cst.%I as restrictive for select to authenticated using (not (select public.fn_my_module_off(''LCM'')))', t);
    perform audit.fn_attach(format('cst.%I', t)::regclass, '{}');
  end loop;
end $$;

-- 2. What the numbers come from ------------------------------------------------------------------------------------------------------------------
-- where the material of a lot is now, in the unit of the lot; what is left over is still in stock, below 0 it is not clear
create function cst.fn_lot_places(p_org text, p_item text, p_lot text)
returns table (raw_qty numeric, wip_qty numeric, made_qty numeric, sold_qty numeric, exported_qty numeric, scrapped_qty numeric, other_qty numeric) language sql stable set search_path = '' as $$
  with z as (select l.qty from goods_services.lot l where l.organization_uid = p_org and l.item_code = p_item and l.lot_no = p_lot),
    used as (select coalesce(sum(c.qty), 0) as qty from goods_services.lot_consumption c where c.organization_uid = p_org and c.input_item = p_item and c.input_lot = p_lot),
    gone as (select coalesce(sum(a.qty), 0) as qty from goods_services.export_consumption_alloc a where a.organization_uid = p_org and a.input_item = p_item and a.input_lot = p_lot),
    rel as (select coalesce(sum(r.n) filter (where r.reason = 'LOCAL_USE_DUTY_PAID'), 0) as sold, coalesce(sum(r.n) filter (where r.reason = 'RE_EXPORTED_AS_IS'), 0) as back, coalesce(sum(r.n) filter (where r.reason = 'DESTROYED'), 0) as destroyed, coalesce(sum(r.n) filter (where r.reason = 'OTHER'), 0) as other
      from (select x.reason, case x.kind when 'RELEASE' then x.qty else -x.qty end as n from goods_services.custody_release x where x.organization_uid = p_org and x.item_code = p_item and x.lot_no = p_lot) r),
    made as (select coalesce(sum(greatest(cst.fn_making_left(o.id, p_item, p_lot), 0)) filter (where o.status = 'OPEN'), 0) as wip, coalesce(sum(greatest(cst.fn_making_left(o.id, p_item, p_lot), 0)) filter (where o.status = 'FINISHED'), 0) as done,
        coalesce(sum((select coalesce(sum(case when m.reverses_id is null then m.qty else -m.qty end), 0) from cst.making_move m where m.order_id = o.id and m.item_code = p_item and m.lot_no = p_lot and m.kind in ('SCRAP', 'WASTE', 'LOSS'))), 0) as lost
      from cst.making_order o where o.tenant_id = (select g.organization_id from core.organizations g where g.org_uid = p_org) and exists (select 1 from cst.making_move m where m.order_id = o.id and m.item_code = p_item and m.lot_no = p_lot)),
    x as (select z.qty, greatest(used.qty, made.done) as product, made.wip, made.lost + rel.destroyed as lost, gone.qty as exported, rel.* from z, used, gone, rel, made)
  -- goods that left count once: first what was made of the lot, then the lot itself
  select x.qty - greatest(x.product, x.exported) - x.wip - x.lost - x.sold - x.back - x.other, x.wip, greatest(x.product - x.exported, 0), x.sold, x.exported + x.back, x.lost, x.other from x
$$;

-- what Finance decided about one part, for this regime before for any
create function cst.fn_treated(p_tenant uuid, p_code text, p_regime text, p_day date) returns cst.obligation_treatment language sql stable set search_path = '' as $$
  select t from cst.obligation_treatment t where t.tenant_id = p_tenant and t.regime in (p_regime, 'ANY') and t.valid_from <= p_day
    and t.component = case p_code when 'DUTY_PRINCIPAL_DUE' then 'DUTY' when 'ADDITIONAL_CUSTOMS_CHARGE' then 'MONTHLY_CHARGE' when 'VAT_ON_ADDITIONAL_CUSTOMS_CHARGE' then 'VAT_ON_MONTHLY_CHARGE' when 'OTHER_DUTY_ADJUSTMENT' then 'OTHER_DUTY' else 'VAT' end
  order by t.regime = 'ANY', t.valid_from desc, t.id desc limit 1
$$;

-- what a settlement still has to bring into the cost: what customs assessed less what earlier adjustments brought
create function cst.fn_to_adjust(p_settlement uuid) returns table (code text, amount numeric) language sql stable set search_path = '' as $$
  select x.code, x.amount - coalesce((select sum(p.amount) from cst.cost_adjustment_part p join cst.cost_adjustment a on a.id = p.adjustment_id where a.settlement_id = p_settlement and p.code = x.code and a.status not in ('DRAFT', 'REVIEWED', 'WITHDRAWN')), 0)
  from cst.fn_settlement_sums(p_settlement) x
$$;

-- how far a settlement is: 0 nothing, 1 prepared, 2 in the cost, 3 Finance knows it
create function cst.fn_adjusted(p_settlement uuid) returns integer language sql stable set search_path = '' as $$
  select case when not exists (select 1 from cst.cost_adjustment a where a.settlement_id = p_settlement and a.status <> 'WITHDRAWN') then 0
    when exists (select 1 from cst.fn_to_adjust(p_settlement) x where x.amount <> 0) then 1
    when exists (select 1 from cst.cost_adjustment a where a.settlement_id = p_settlement and a.status = 'APPROVED') then 2 else 3 end
$$;

create function cst.fn_adjustment_note(p_id uuid, p_action text, p_day date, p_ref text, p_note text) returns void language sql set search_path = '' as $$
  insert into cst.cost_adjustment_event (tenant_id, adjustment_id, action, happened_on, reference, note) select a.tenant_id, a.id, p_action, coalesce(p_day, current_date), left(nullif(trim(p_ref), ''), 200), left(nullif(trim(p_note), ''), 2000) from cst.cost_adjustment a where a.id = p_id
$$;

-- one amount divided over shares; the last one takes what rounding leaves, so that nothing is lost
create function cst.fn_split(p_amount numeric, p_shares numeric[]) returns numeric[] language plpgsql immutable set search_path = '' as $$
declare v numeric[] := '{}'; v_all numeric := (select sum(s) from unnest(p_shares) s); v_left numeric := p_amount; v_last int; i int; n numeric;
begin
  select max(o) into v_last from unnest(p_shares) with ordinality u (s, o) where s <> 0;
  for i in 1 .. coalesce(cardinality(p_shares), 0) loop
    n := case when p_shares[i] = 0 then 0 when i = v_last then v_left else round(p_amount * p_shares[i] / v_all, 2) end;
    v := v || n; v_left := v_left - n;
  end loop;
  return v;
end $$;

-- the lots of the import line with their cost before, their share of every part and where that share lies
create function cst.fn_adjustment_build(p_id uuid, p_places jsonb default '[]') returns void language plpgsql set search_path = '' as $$
declare a cst.cost_adjustment; v_org text; v_regime text; z record; q record; v_hand jsonb; v_cost jsonb; v_first jsonb; v_kept cst.cost_adjustment_lot; v_amounts jsonb; v_cap numeric; v_split numeric[]; v_qty numeric[]; v_refund boolean; v_back numeric;
begin
  select * into a from cst.cost_adjustment where id = p_id;
  v_org := core.tenant_org(a.tenant_id); v_refund := a.cause in ('DRAWBACK_REFUND', 'EXCEPTIONAL_REFUND');
  select d.regime into v_regime from cst.declaration_line l join cst.declaration d on d.id = l.declaration_id where l.id = a.line_id;
  update cst.cost_adjustment_part p set accounting = t.accounting, account = t.account, basis = t.basis from cst.cost_adjustment_part o left join lateral cst.fn_treated(a.tenant_id, o.code, v_regime, a.booked_on) t on true
    where a.reverses_id is null and o.adjustment_id = a.id and p.adjustment_id = o.adjustment_id and p.code = o.code;
  for z in select l.*, g.base_uom, row_number() over w as nr, array_agg(l.qty) over (order by l.item_code, l.lot_no rows between unbounded preceding and unbounded following) as shares
      from goods_services.lot l join goods_services.goods_services g on g.organization_uid = l.organization_uid and g.item_code = l.item_code where l.organization_uid = v_org and l.declaration_line_id = a.line_id window w as (order by l.item_code, l.lot_no) loop
    select * into v_kept from cst.cost_adjustment_lot k where k.adjustment_id = a.id and k.item_code = z.item_code and k.lot_no = z.lot_no;
    v_hand := (select x from jsonb_array_elements(p_places) x where x ->> 'item_code' = z.item_code and x ->> 'lot_no' = z.lot_no limit 1);
    if v_hand is null and v_kept.by_hand_why is not null then v_hand := to_jsonb(v_kept); end if;
    select * into q from cst.fn_lot_places(v_org, z.item_code, z.lot_no);
    if v_hand is not null then
      if nullif(trim(v_hand ->> 'by_hand_why'), '') is null then raise exception 'Enter why you divide lot % by hand', z.lot_no; end if;
      select coalesce(x.raw_qty, 0) as raw_qty, coalesce(x.wip_qty, 0) as wip_qty, coalesce(x.made_qty, 0) as made_qty, coalesce(x.sold_qty, 0) as sold_qty, coalesce(x.exported_qty, 0) as exported_qty, coalesce(x.scrapped_qty, 0) as scrapped_qty, coalesce(x.other_qty, 0) as other_qty into q from jsonb_to_record(jsonb_strip_nulls(v_hand)) x (raw_qty numeric, wip_qty numeric, made_qty numeric, sold_qty numeric, exported_qty numeric, scrapped_qty numeric, other_qty numeric);
      v_qty := array[q.raw_qty, q.wip_qty, q.made_qty, q.sold_qty, q.exported_qty, q.scrapped_qty, q.other_qty];
      if exists (select 1 from unnest(v_qty) u where u < 0) or (select sum(u) from unnest(v_qty) u) <> z.qty then raise exception 'The parts of lot % have to be % together', z.lot_no, trim_scale(z.qty); end if;
    elsif q.raw_qty < 0 then
      raise exception 'More of lot % was used than came in. Divide it by hand and say why.', z.lot_no;
    end if;
    v_qty := array[q.raw_qty, q.wip_qty, q.made_qty, q.sold_qty + q.exported_qty, q.scrapped_qty, q.other_qty];
    v_cost := cst.fn_lot_cost(v_org, z.item_code, z.lot_no);
    -- the first cost of this lot that an adjustment met; it is never written again
    select k.original into v_first from cst.cost_adjustment_lot k join cst.cost_adjustment b on b.id = k.adjustment_id where b.tenant_id = a.tenant_id and k.item_code = z.item_code and k.lot_no = z.lot_no and b.status not in ('DRAFT', 'REVIEWED', 'WITHDRAWN') and b.id <> a.id order by b.approved_at limit 1;
    select coalesce(jsonb_object_agg(p.code, (cst.fn_split(p.amount, z.shares))[z.nr]), '{}'), coalesce(sum((cst.fn_split(p.amount, z.shares))[z.nr]) filter (where p.accounting = 'COST_OF_GOODS'), 0) into v_amounts, v_cap from cst.cost_adjustment_part p where p.adjustment_id = a.id;
    -- a refund that customs paid is in the landed cost already: here it is shown, not counted again
    v_back := case when v_refund then v_cap else 0 end;
    v_split := cst.fn_split(v_cap, v_qty);
    delete from cst.cost_adjustment_lot k where k.adjustment_id = a.id and k.item_code = z.item_code and k.lot_no = z.lot_no;
    insert into cst.cost_adjustment_lot (adjustment_id, tenant_id, item_code, lot_no, site_code, uom, qty, original, base_total, earlier, amounts, capitalised, raw_qty, wip_qty, made_qty, sold_qty, exported_qty, scrapped_qty, other_qty, places, by_hand_why)
      values (a.id, a.tenant_id, z.item_code, z.lot_no, z.site_code, z.base_uom, z.qty, coalesce(v_first, v_cost || jsonb_build_object('kept_on', current_date, 'fx_rate', z.fx_rate, 'invoice_value', z.invoice_value, 'invoice_currency', z.invoice_currency)), (v_cost ->> 'total')::numeric - v_back,
        coalesce((select sum(k.capitalised) from cst.cost_adjustment_lot k join cst.cost_adjustment b on b.id = k.adjustment_id where b.tenant_id = a.tenant_id and b.id <> a.id and b.status not in ('DRAFT', 'REVIEWED', 'WITHDRAWN') and b.cause not in ('DRAWBACK_REFUND', 'EXCEPTIONAL_REFUND') and k.item_code = z.item_code and k.lot_no = z.lot_no), 0),
        v_amounts, v_cap, q.raw_qty, q.wip_qty, q.made_qty, q.sold_qty, q.exported_qty, q.scrapped_qty, q.other_qty, jsonb_build_object('RAW', v_split[1], 'WIP', v_split[2], 'PRODUCTS', v_split[3], 'SOLD', v_split[4], 'SCRAPPED', v_split[5], 'OTHER', v_split[6]), left(nullif(trim(v_hand ->> 'by_hand_why'), ''), 1000));
  end loop;
  if not found then raise exception 'No lot was received from this import line yet. Receive the goods first.'; end if;
end $$;

create function cst.fn_adjustment_view(p_id uuid) returns jsonb language sql stable set search_path = '' as $$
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
    'papers', cst.fn_papers(a.id))
  from cst.cost_adjustment a join core.organizations o on o.organization_id = a.tenant_id join cst.declaration_line l on l.id = a.line_id join cst.declaration d on d.id = l.declaration_id where a.id = p_id
$$;

-- 3. What the page LANDED COST ADJUSTMENTS calls --------------------------------------------------------------------------------------------------
create function public.fn_lca_home() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_t uuid; v_org text;
begin
  perform public.fn_need_module('LCM');
  v_t := cst.fn_lcm_tenant(); v_org := core.tenant_org(v_t);
  return jsonb_build_object('organization', v_t, 'currency', cst.fn_base_currency(v_org),
    'people', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'name', u.full_name) order by u.full_name) from public.users u where u.tenant_id = v_t and coalesce(u.is_active, true)), '[]'),
    'adjustments', coalesce((select jsonb_agg(cst.fn_adjustment_view(a.id) order by a.created_at desc) from cst.cost_adjustment a where a.tenant_id = v_t), '[]'),
    -- settlements whose assessment was accepted and whose amounts are not all in the cost
    'waiting', coalesce((select jsonb_agg(jsonb_build_object('settlement_id', s.id, 'settlement_no', s.settlement_no, 'line_id', s.line_id, 'cause', s.cause, 'assessment_no', s.assessment_no, 'declaration_no', d.declaration_no, 'line_no', l.line_no, 'regime', d.regime, 'currency', s.currency, 'qty', s.qty, 'uom', s.uom,
          'amounts', (select jsonb_object_agg(x.code, x.amount) from cst.fn_to_adjust(s.id) x), 'prepared', exists (select 1 from cst.cost_adjustment a where a.settlement_id = s.id and a.status in ('DRAFT', 'REVIEWED'))) order by s.assessed_on, s.settlement_no)
      from cst.settlement s join cst.declaration_line l on l.id = s.line_id join cst.declaration d on d.id = l.declaration_id where s.tenant_id = v_t and s.internal = 'APPROVED' and s.customs in ('ACCEPTED', 'CLOSED') and exists (select 1 from cst.fn_to_adjust(s.id) x where x.amount <> 0)), '[]'),
    'lines', coalesce((select jsonb_agg(jsonb_build_object('line_id', l.id, 'declaration_no', d.declaration_no, 'line_no', l.line_no, 'description', coalesce(l.description, l.item_code), 'regime', d.regime, 'registered_on', d.lodged_at::date, 'currency', d.tax_currency,
          'lots', (select jsonb_agg(jsonb_build_object('item_code', z.item_code, 'lot_no', z.lot_no, 'qty', z.qty) || to_jsonb(q) order by z.item_code, z.lot_no) from goods_services.lot z cross join lateral cst.fn_lot_places(v_org, z.item_code, z.lot_no) q where z.organization_uid = v_org and z.declaration_line_id = l.id)) order by d.lodged_at desc, d.declaration_no, l.line_no)
      from cst.declaration d join cst.declaration_line l on l.declaration_id = d.id where d.tenant_id = v_t and d.direction = 'IMPORT' and d.status not in ('DRAFT', 'CANCELLED') and exists (select 1 from goods_services.lot z where z.organization_uid = v_org and z.declaration_line_id = l.id)), '[]'));
end $$;

create function public.fn_lca_save(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_t uuid; v_id uuid := nullif(p ->> 'id', '')::uuid; a cst.cost_adjustment; s cst.settlement; v_line uuid := nullif(p ->> 'line_id', '')::uuid; v_cur text; v_no text := left(nullif(trim(p ->> 'adjustment_no'), ''), 60); v_day date := coalesce(cst.fn_day(p ->> 'booked_on'), current_date);
  v_cause text := p ->> 'cause'; v_refund boolean; v_parts jsonb; v_org text; v_max numeric;
begin
  perform public.fn_need_module('LCM');
  v_t := cst.fn_lcm_tenant(); v_org := core.tenant_org(v_t);
  if v_id is not null then
    select * into a from cst.cost_adjustment where id = v_id and tenant_id = v_t for update;
    if a.id is null then raise exception 'Adjustment not found'; end if;
    if a.status <> 'DRAFT' then raise exception 'Only a draft can be changed'; end if;
    if a.reverses_id is not null then raise exception 'A reversal is not changed. Withdraw it when it is wrong.'; end if;
  end if;
  if coalesce(a.settlement_id::text, nullif(p ->> 'settlement_id', '')) is not null then
    select * into s from cst.settlement where id = coalesce(a.settlement_id, (p ->> 'settlement_id')::uuid) and tenant_id = v_t;
    if s.id is null then raise exception 'Settlement not found'; end if;
    if s.internal <> 'APPROVED' or s.customs not in ('ACCEPTED', 'CLOSED') then raise exception 'The assessment of customs has to be accepted first'; end if;
    v_line := s.line_id;
  end if;
  if v_no is null then raise exception 'Enter a number'; end if;
  if nullif(trim(p ->> 'reason'), '') is null then raise exception 'Enter the reason'; end if;
  if cst.fn_day_closed(v_t, v_day) then raise exception 'The period of % is closed. Choose a day in an open period.', v_day; end if;
  select d.tax_currency into v_cur from cst.declaration_line l join cst.declaration d on d.id = l.declaration_id where l.id = v_line and d.tenant_id = v_t and d.direction = 'IMPORT' and d.status not in ('DRAFT', 'CANCELLED');
  if v_cur is null then raise exception 'Choose the line of an import declaration'; end if;
  if v_cur is distinct from cst.fn_base_currency(v_org) then raise exception 'The landed cost is counted in %, this declaration in %', cst.fn_base_currency(v_org), v_cur; end if;
  v_refund := coalesce(v_cause in ('DRAWBACK_REFUND', 'EXCEPTIONAL_REFUND'), false);
  if s.id is not null then
    if v_refund then raise exception 'A settlement is not a refund. Choose another cause.'; end if;
    v_parts := (select jsonb_object_agg(x.code, x.amount) from cst.fn_to_adjust(s.id) x);
  else
    if nullif(trim(p ->> 'reference'), '') is null then raise exception 'Enter the number of the paper'; end if;
    v_parts := jsonb_build_object('DUTY_PRINCIPAL_DUE', p ->> 'duty', 'ADDITIONAL_CUSTOMS_CHARGE', p ->> 'charge', 'VAT_ON_ADDITIONAL_CUSTOMS_CHARGE', p ->> 'vat', 'OTHER_DUTY_ADJUSTMENT', p ->> 'other_duty', 'OTHER_VAT_ADJUSTMENT', p ->> 'other_vat');
  end if;
  if not exists (select 1 from jsonb_each_text(v_parts) x where coalesce(nullif(x.value, '')::numeric, 0) <> 0) then raise exception 'Enter an amount that changes the cost'; end if;
  if v_refund then
    if exists (select 1 from jsonb_each_text(v_parts) x where nullif(x.value, '')::numeric > 0 or (x.key <> 'DUTY_PRINCIPAL_DUE' and coalesce(nullif(x.value, '')::numeric, 0) <> 0)) then raise exception 'A refund is an amount of duty below 0'; end if;
    select coalesce(sum(y.refunded), 0) + coalesce((select sum(q.amount) from cst.cost_adjustment_part q join cst.cost_adjustment b on b.id = q.adjustment_id where b.line_id = v_line and b.id is distinct from v_id and b.status <> 'WITHDRAWN' and b.cause in ('DRAWBACK_REFUND', 'EXCEPTIONAL_REFUND')), 0) into v_max
      from goods_services.lot z cross join lateral cst.fn_lot_duty(v_org, z.item_code, z.lot_no) y where z.organization_uid = v_org and z.declaration_line_id = v_line;
    if -(v_parts ->> 'DUTY_PRINCIPAL_DUE')::numeric > coalesce(v_max, 0) then raise exception 'Only % of refunds were received for this line and are not reported yet', coalesce(v_max, 0); end if;
  end if;
  if nullif(p ->> 'finance_person', '') is not null and not exists (select 1 from public.users u where u.id = (p ->> 'finance_person')::uuid and u.tenant_id = v_t) then raise exception 'Choose a person of this organization'; end if;
  if v_id is null then
    insert into cst.cost_adjustment (tenant_id, adjustment_no, version, line_id, settlement_id, cause, currency, booked_on, reference, reason, finance_person, answer_by)
      values (v_t, v_no, 1 + (select count(*) from cst.cost_adjustment b where b.line_id = v_line and b.status <> 'WITHDRAWN'), v_line, s.id, v_cause, v_cur, v_day, left(coalesce(nullif(trim(p ->> 'reference'), ''), s.settlement_no), 200), left(trim(p ->> 'reason'), 1000), nullif(p ->> 'finance_person', '')::uuid, nullif(p ->> 'answer_by', '')::date) returning id into v_id;
    perform cst.fn_adjustment_note(v_id, 'PREPARED', null, null, null);
  else
    update cst.cost_adjustment set adjustment_no = v_no, cause = v_cause, booked_on = v_day, reference = left(coalesce(nullif(trim(p ->> 'reference'), ''), s.settlement_no), 200), reason = left(trim(p ->> 'reason'), 1000), finance_person = nullif(p ->> 'finance_person', '')::uuid, answer_by = nullif(p ->> 'answer_by', '')::date, prepared_by = auth.uid(), updated_at = now() where id = v_id;
    if v_line <> a.line_id then raise exception 'The import line of an adjustment stays. Withdraw it and prepare a new one.'; end if;
  end if;
  delete from cst.cost_adjustment_part where adjustment_id = v_id;
  insert into cst.cost_adjustment_part (adjustment_id, tenant_id, code, amount) select v_id, v_t, x.key, x.value::numeric from jsonb_each_text(v_parts) x where coalesce(nullif(x.value, '')::numeric, 0) <> 0;
  perform cst.fn_adjustment_build(v_id, coalesce(p -> 'places', '[]'));
  return v_id;
exception
  when unique_violation then
    if sqlerrm like '%ux_cost_adjustment_open%' then raise exception 'An adjustment of this settlement is already being prepared'; end if;
    raise exception 'This number is already used';
  when check_violation or not_null_violation then raise exception 'Choose the cause';
end $$;

create function public.fn_lca_reverse(p_id uuid, p_note text) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_t uuid; a cst.cost_adjustment; v_id uuid;
begin
  perform public.fn_need_module('LCM');
  v_t := cst.fn_lcm_tenant();
  select * into a from cst.cost_adjustment where id = p_id and tenant_id = v_t for update;
  if a.id is null then raise exception 'Adjustment not found'; end if;
  if nullif(trim(p_note), '') is null then raise exception 'Enter the reason'; end if;
  if a.status in ('DRAFT', 'REVIEWED', 'WITHDRAWN') then raise exception 'It does not count yet. Withdraw it instead.'; end if;
  if a.reverses_id is not null then raise exception 'A reversal is not reversed. Prepare a new adjustment.'; end if;
  if exists (select 1 from cst.cost_adjustment b where b.settlement_id = a.settlement_id and b.status in ('DRAFT', 'REVIEWED')) then raise exception 'An adjustment of this settlement is already being prepared'; end if;
  insert into cst.cost_adjustment (tenant_id, adjustment_no, version, line_id, settlement_id, cause, currency, booked_on, reference, reason, finance_person, answer_by, reverses_id)
    values (v_t, left(a.adjustment_no, 56) || ' REV', 1 + (select count(*) from cst.cost_adjustment b where b.line_id = a.line_id and b.status <> 'WITHDRAWN'), a.line_id, a.settlement_id, a.cause, a.currency, current_date, a.adjustment_no, left(trim(p_note), 1000), a.finance_person, null, a.id) returning id into v_id;
  insert into cst.cost_adjustment_part (adjustment_id, tenant_id, code, amount, accounting, account, basis) select v_id, v_t, x.code, -x.amount, x.accounting, x.account, x.basis from cst.cost_adjustment_part x where x.adjustment_id = a.id;
  -- it is taken out of the places where it was put, not where the goods are today
  insert into cst.cost_adjustment_lot select v_id, k.tenant_id, k.item_code, k.lot_no, k.site_code, k.uom, k.qty, k.original, k.base_total, coalesce((select sum(m.capitalised) from cst.cost_adjustment_lot m join cst.cost_adjustment b on b.id = m.adjustment_id where b.tenant_id = v_t and m.item_code = k.item_code and m.lot_no = k.lot_no and b.status not in ('DRAFT', 'REVIEWED', 'WITHDRAWN') and b.cause not in ('DRAWBACK_REFUND', 'EXCEPTIONAL_REFUND')), 0),
      (select coalesce(jsonb_object_agg(x.key, -x.value::numeric), '{}') from jsonb_each_text(k.amounts) x), -k.capitalised, k.raw_qty, k.wip_qty, k.made_qty, k.sold_qty, k.exported_qty, k.scrapped_qty, k.other_qty, (select coalesce(jsonb_object_agg(x.key, -x.value::numeric), '{}') from jsonb_each_text(k.places) x), k.by_hand_why
    from cst.cost_adjustment_lot k where k.adjustment_id = a.id;
  perform cst.fn_adjustment_note(v_id, 'PREPARED', null, a.adjustment_no, p_note);
  return v_id;
exception when unique_violation then raise exception 'This adjustment is already reversed';
end $$;

-- the steps after the approval, in their order; each one is written down with its evidence
create function cst.fn_adjustment_next(p_status text) returns text language sql immutable set search_path = '' as $$
  select case p_status when 'APPROVED' then 'NOTIFIED' when 'NOTIFIED' then 'ACKNOWLEDGED' when 'DISPUTED' then 'ACKNOWLEDGED' when 'ACKNOWLEDGED' then 'TREATED' when 'TREATED' then 'POSTED' when 'POSTED' then 'RECONCILED' when 'RECONCILED' then 'CLOSED' end
$$;

create function public.fn_lca_step(p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v_t uuid; a cst.cost_adjustment; act text := p ->> 'action'; v_day date := coalesce(cst.fn_day(p ->> 'day'), current_date); v_ref text := nullif(trim(p ->> 'reference'), ''); v_note text := nullif(trim(p ->> 'note'), ''); v_what text;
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
    perform cst.fn_two_people(v_t, a.prepared_by);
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
    if act in ('POSTED', 'RECONCILED') and v_ref is null then raise exception 'Enter the number of the entry in the books'; end if;
    if act = 'POSTED' and exists (select 1 from cst.cost_adjustment_event e where e.tenant_id = v_t and e.action = 'POSTED' and upper(e.reference) = upper(v_ref)) then raise exception 'This entry in the books belongs to another adjustment'; end if;
    update cst.cost_adjustment set status = act, updated_at = now() where id = a.id;
  else raise exception 'This step does not fit the adjustment as it is now'; end if;
  perform cst.fn_adjustment_note(a.id, act, v_day, v_ref, v_note);
end $$;

-- 4. What exists already learns of it -------------------------------------------------------------------------------------------------------------
create or replace function public.fn_fyr_home() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_t uuid;
begin
  perform public.fn_need_module('ICA', 'CST');
  v_t := cst.fn_manager_tenant();
  return jsonb_build_object('organization', v_t, 'me', auth.uid(),
    'people', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'name', u.full_name) order by u.full_name) from public.users u where u.tenant_id = v_t and coalesce(u.is_active, true)), '[]'),
    'years', coalesce((select jsonb_agg(to_jsonb(y) - 'tenant_id' - 'created_by' - 'updated_at' || jsonb_build_object('person', (select u.full_name from public.users u where u.id = y.responsible),
        'periods', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'kind', p.kind, 'starts_on', p.starts_on, 'ends_on', p.ends_on, 'close_by', p.close_by, 'locked_on', p.locked_at::date, 'by', (select u.full_name from public.users u where u.id = p.locked_by)) order by p.starts_on, p.kind desc) from cst.fiscal_period p where p.year_id = y.id), '[]'),
        'events', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'what', e.what, 'kind', e.kind, 'starts_on', e.starts_on, 'note', e.note, 'day', e.created_at::date, 'by', (select u.full_name from public.users u where u.id = e.created_by)) order by e.id desc) from cst.fiscal_event e where e.year_id = y.id), '[]'),
        'reports', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'version', r.version, 'status', r.status, 'note', r.note, 'day', r.created_at::date, 'mine', r.prepared_by = auth.uid(), 'by', (select u.full_name from public.users u where u.id = r.prepared_by), 'papers', cst.fn_papers(r.id),
            'steps', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'step', s.step, 'done_on', s.done_on, 'reference', s.reference, 'note', s.note, 'undone_why', s.undone_why, 'by', (select u.full_name from public.users u where u.id = s.created_by)) order by s.id) from cst.yearly_step s where s.report_id = r.id), '[]')) order by r.version desc) from cst.yearly_report r where r.year_id = y.id), '[]'),
        'settlements', (select jsonb_build_object('all', count(*), 'open', count(*) filter (where cst.fn_settlement_paid(z.id) <> 'PAID'), 'authorised', count(*) filter (where z.authorised_at is not null), 'assessed', count(*) filter (where z.assessed_on is not null),
            'adjusted', count(*) filter (where cst.fn_adjusted(z.id) >= 2), 'informed', count(*) filter (where cst.fn_adjusted(z.id) >= 3)) from cst.settlement z where z.year_id = y.id and z.internal <> 'WITHDRAWN')) order by y.starts_on desc)
      from cst.fiscal_year y where y.tenant_id = v_t), '[]'));
end $$;

create or replace function public.fn_cst_paper_save(p jsonb)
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

create or replace function cst.fn_paper_days(p_tenant uuid)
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
  union all select 'YEAR_CLOSE', y.code, y.close_by from cst.fiscal_year y where y.tenant_id = p_tenant and y.status = 'OPEN' and y.close_by >= current_date
  union all select 'PERIOD_CLOSE', y.code || ' · ' || p.starts_on || ' – ' || p.ends_on, p.close_by from cst.fiscal_period p join cst.fiscal_year y on y.id = p.year_id where p.tenant_id = p_tenant and p.locked_at is null and p.close_by >= current_date
  union all select 'SETTLEMENT', s.settlement_no, s.due_on from cst.settlement s where s.tenant_id = p_tenant and s.internal <> 'WITHDRAWN' and s.customs <> 'CLOSED' and s.due_on is not null and cst.fn_settlement_paid(s.id) <> 'PAID'
  union all select 'COST_ADJUSTMENT', a.adjustment_no, a.answer_by from cst.cost_adjustment a where a.tenant_id = p_tenant and a.status in ('APPROVED', 'NOTIFIED') and a.answer_by is not null and public.fn_module_on(p_tenant, 'LCM')
$function$;

alter table cst.paper drop constraint paper_about_check;
alter table cst.paper add constraint paper_about_check check (about in ('NORM', 'IDA_LICENCE', 'IDA_NEED', 'IDA_CONTENT', 'REGIME_MOVE', 'YEARLY_REPORT', 'SETTLEMENT', 'COST_ADJUSTMENT'));

do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'fn\_lca\_%' loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

select public.fn_app_change_note('Customs', 'New page LANDED COST ADJUSTMENTS for Logistics Managers and admins. When customs has settled duty on an import line, the landed cost of its lots is shown before and after, the change is divided over stock, work, products and sold goods, and each amount follows the treatment that Finance set. The first cost is never written over. The page gives the report for Finance in Arabic and English and keeps the evidence that Finance was informed, confirmed it and wrote it in the books.');
