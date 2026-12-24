-- Landed cost (owner's programme V5.0, module LCM): what goods cost until they are in the store, and the days of each container.
-- The engine that divides a charge over the lots of a consignment exists (goods_services.allocate_landed_cost); it had no screen,
-- goods from an import declaration had no consignment, and all containers of a shipment shared one return day.

-- 1. Containers ---------------------------------------------------------------------------------------------------------------
alter table ops.consignment_unit
  add column arrived_on date, add column left_on date, add column returned_on date,
  add column free_days integer check (free_days between 0 and 365), add column per_day numeric(18,4) check (per_day >= 0),
  add constraint consignment_unit_days_check check (left_on >= arrived_on and returned_on >= coalesce(left_on, arrived_on));
comment on column ops.consignment_unit.returned_on is 'The day this container was given back empty. Never taken from another container of the shipment.';
comment on column ops.consignment_unit.per_day is 'Price per day after the free days, in ops.shipment_cargo.demurrage_currency; empty = the price of the shipment or its contract.';

-- Days and price of each container by its own dates. Day 1 is the day after the arrival, as on MY MAP. Without a return day it still runs.
create function ops.fn_unit_days(p_shipment uuid, p_today date default current_date)
returns table (unit_id uuid, arrived_on date, ended_on date, running boolean, days integer, free_days integer, charged_days integer, amount numeric, currency text, source text)
language sql stable security invoker set search_path to ''
as $$
  with u as (
    select x.*, coalesce(x.arrived_on, (select m.actual_at::date from ops.milestone m where m.shipment_id = x.shipment_id and m.event_code = 'ARRIVAL')) as day0
    from ops.consignment_unit x where x.shipment_id = p_shipment and x.unit_type = 'CONTAINER'
  ), t as (
    select u.id, u.day0, u.returned_on, coalesce(u.returned_on, p_today) as day9, coalesce(u.free_days, c.free_days, k.free_days) as free, coalesce(u.per_day, c.demurrage_per_day) as price,
      case when coalesce(u.per_day, c.demurrage_per_day) is null then k.currency else c.demurrage_currency end as cur, k.steps, k.basis,
      case when coalesce(u.per_day, c.demurrage_per_day) is null then k.label end as src
    from u join public.shipments s on s.id = u.shipment_id left join ops.shipment_cargo c on c.shipment_id = u.shipment_id
    left join lateral ops.fn_tariff(c.demurrage_contract_id, 'DDEM', s.port_of_discharge, coalesce(u.size_type, c.container_size), u.day0) k on true
  ), d as (select t.*, greatest(t.day9 - t.day0, 0) as n, greatest(t.day9 - t.day0 - t.free, 0) as over from t)
  select d.id, d.day0, d.returned_on, d.returned_on is null and d.day0 is not null, d.n, d.free, d.over,
    case when d.over is null then null when d.over = 0 then 0 when d.price is not null then d.over * d.price
      when d.basis is distinct from 'SHIPMENT' then (select case when count(p.price) = count(*) then sum(p.price) end from generate_series(d.free + 1, d.free + d.over) g(day)
        left join lateral (select (e ->> 'price')::numeric as price from jsonb_array_elements(d.steps) e where (e ->> 'from')::int <= g.day order by (e ->> 'from')::int desc limit 1) p on true) end,
    d.cur, d.src
  from d
$$;

-- MY MAP and the shipment count each container by its own dates as soon as one of them has a date of its own
do $$
declare f text := pg_get_functiondef('ops.fn_port_days(uuid)'::regprocedure); a text := E'\n  from public.shipments s\n  left join ops.shipment_cargo c on c.shipment_id = s.id\n';
begin
  if position(a in f) = 0 then raise exception 'fn_port_days is not as expected'; end if;
  execute replace(f, a, E'\n    || coalesce((select jsonb_build_object(''boxes'', jsonb_build_object(''count'', count(*), ''over'', max(u.charged_days), ''running'', bool_or(u.running),
        ''cost'', case when bool_and(u.amount is not null) and count(distinct u.currency) = 1 then sum(u.amount) end, ''cur'', max(u.currency)))
      from ops.fn_unit_days(s.id) u having exists (select 1 from ops.consignment_unit o where o.shipment_id = s.id and (o.arrived_on is not null or o.returned_on is not null))), ''{}'')' || a);
end $$;

-- 2. Charges ------------------------------------------------------------------------------------------------------------------
alter table goods_services.charge_type add column treatment text not null default 'STOCK' check (treatment in ('STOCK', 'EXPENSE', 'RECOVERABLE', 'INCLUDED'));
alter table goods_services.charge_type add constraint charge_type_recoverable_check check (recoverable = (treatment = 'RECOVERABLE'));
comment on column goods_services.charge_type.treatment is 'STOCK: part of the cost of the goods. EXPENSE: a cost of the period, such as demurrage. RECOVERABLE: comes back, such as a tax credit. INCLUDED: already in the value on the declaration.';
alter table goods_services.landed_charge add column reverses_id bigint, add column note text check (length(note) <= 2000),
  add constraint landed_charge_reverses_fkey foreign key (organization_uid, reverses_id) references goods_services.landed_charge (organization_uid, id) on update cascade deferrable;
comment on column goods_services.landed_charge.reverses_id is 'The charge that this one takes back with the opposite amount. A charge is never edited.';
create unique index ux_landed_charge_reversed on goods_services.landed_charge (organization_uid, reverses_id) where reverses_id is not null;

-- The consignment of goods from a declaration without a UCR number is the declaration itself
do $$
declare f text := pg_get_functiondef('public.fn_cmp_icd_receive(uuid,uuid,text,text)'::regprocedure); a text := 'nullif(dl.preference_ref, ''''), dc.ucr_no, dl.id,';
begin
  if position(a in f) = 0 then raise exception 'fn_cmp_icd_receive is not as expected'; end if;
  execute replace(f, a, 'nullif(dl.preference_ref, ''''), coalesce(nullif(btrim(dc.ucr_no), ''''), upper(btrim(dc.declaration_no))), dl.id,');
end $$;

-- A charge that was taken back counts no more: neither it nor the line that took it back. Before, a reversed invoice left an actual cost
-- of 0 instead of the estimate. Every calculation divides all charges of its stage, so the newest one of each stage counts.
create or replace function goods_services.lot_landed(p_company text, p_item text, p_lot text)
returns table (charge_code text, estimate numeric, actual numeric, current_amount numeric, variance numeric, recoverable boolean, stage_used text)
language sql stable set search_path to ''
as $$
  with runs as (
    select r.stage, max(r.run_id) as run_id from goods_services.landed_run r
    where r.organization_uid = p_company and r.consignment_ref = (select l.consignment_ref from goods_services.lot l where l.organization_uid = p_company and l.item_code = p_item and l.lot_no = p_lot)
    group by r.stage
  ), sums as (
    select a.charge_code, sum(a.amount_base) filter (where r.stage = 'ESTIMATE') as est, sum(a.amount_base) filter (where r.stage = 'ACTUAL') as act, bool_or(a.recoverable) as rec
    from runs r join goods_services.landed_allocation a on a.organization_uid = p_company and a.run_id = r.run_id and a.item_code = p_item and a.lot_no = p_lot
    left join goods_services.landed_charge c on c.organization_uid = a.organization_uid and c.id = a.charge_id
    where c.reverses_id is null and not exists (select 1 from goods_services.landed_charge b where b.organization_uid = a.organization_uid and b.reverses_id = a.charge_id)
    group by a.charge_code
  )
  select s.charge_code, s.est, s.act, coalesce(s.act, s.est), case when s.act is not null then s.act - coalesce(s.est, 0) end, s.rec, case when s.act is not null then 'ACTUAL' else 'ESTIMATE' end from sums s order by 1
$$;
create function goods_services.fn_treatment(p_org text, p_code text)
returns text language sql stable set search_path to ''
as $$ select t.treatment from goods_services.charge_type t where t.organization_uid = p_org and t.charge_code = p_code order by t.effective_from desc limit 1 $$;
-- Costs of the period and costs that are already in the value of the goods are no part of the landed cost
do $$
declare f text := pg_get_functiondef('goods_services.lot_landed_total(text,text,text)'::regprocedure); a text := 'from goods_services.lot_landed(p_company, p_item, p_lot);';
begin
  if position(a in f) = 0 then raise exception 'lot_landed_total is not as expected'; end if;
  execute replace(f, a, 'from goods_services.lot_landed(p_company, p_item, p_lot) where coalesce(goods_services.fn_treatment(p_company, charge_code), '''') not in (''EXPENSE'', ''INCLUDED'');');
end $$;

-- The currency costs are added up in: the one of the organization, else the one its declarations are taxed in
create function cst.fn_base_currency(p_org text)
returns text language sql stable set search_path to ''
as $$
  select coalesce((select o.base_currency::text from goods_services.organization_settings o where o.organization_uid = p_org),
    (select d.tax_currency from cst.declaration d where core.tenant_org(d.tenant_id) = p_org and d.tax_currency is not null order by d.created_at desc limit 1))
$$;

-- 3. Reading ------------------------------------------------------------------------------------------------------------------
-- The duty of a lot comes from its declaration: paid duty is a cost, suspended duty is an obligation and no cost, and a refund that was
-- received lowers the cost. An approved refund that was not received yet is shown, but lowers nothing.
create function cst.fn_lot_duty(p_org text, p_item text, p_lot text)
returns table (state text, amount numeric, refunded numeric, refund_due numeric, currency text)
language sql stable set search_path to ''
as $$
  select case when t.paid_amount is not null then 'PAID' when d.regime in ('TEMP_ADMISSION', 'FREE_ZONE', 'TRANSIT', 'RE_EXPORT') then 'SUSPENDED' when t.amount is not null then 'ESTIMATE' else 'UNKNOWN' end,
    round(coalesce(t.paid_amount, t.amount * case when d.currency = d.tax_currency then 1 else d.fx_rate end) * q.share, 2),
    round(coalesce(r.received, 0) * q.share, 2), round(coalesce(r.due, 0) * q.share, 2), d.tax_currency
  from goods_services.lot z join cst.declaration_line l on l.id = z.declaration_line_id join cst.declaration d on d.id = l.declaration_id
  left join cst.declaration_tax t on t.line_id = l.id and t.tax_type = 'DUTY'
  cross join lateral (select z.qty / nullif(sum(o.qty), 0) as share from goods_services.lot o where o.organization_uid = z.organization_uid and o.declaration_line_id = l.id) q
  left join lateral (select sum(m.received * c.amount / nullif(m.claimed, 0)) as received, sum(greatest(m.approved - m.received - m.written_off, 0) * c.amount / nullif(m.claimed, 0)) as due
    from cst.claim_line c join cst.claim k on k.id = c.claim_id and k.module = 'DRW' and k.status <> 'CANCELLED' cross join lateral cst.fn_claim_money(k.id) m where c.declaration_line_id = l.id) r on true
  where z.organization_uid = p_org and z.item_code = p_item and z.lot_no = p_lot
$$;

-- One lot with every part of its cost. The total is empty while a part is unknown: a missing duty is not a duty of 0.
create function cst.fn_lot_cost(p_org text, p_item text, p_lot text)
returns jsonb
language sql stable set search_path to ''
as $$
  select jsonb_build_object('item_code', z.item_code, 'lot_no', z.lot_no, 'quantity', z.qty, 'uom', g.base_uom, 'received_on', z.received_on, 'origin_country', z.origin_country,
    'net_kg', z.qty * g.net_weight_kg, 'goods', v.goods, 'charges', c.list, 'stock_charges', c.stock, 'expenses', c.expense,
    'duty', case when z.declaration_line_id is not null then jsonb_build_object('state', y.state, 'amount', y.amount, 'refunded', y.refunded, 'refund_due', y.refund_due, 'currency', y.currency) end,
    'final', c.all_actual and y.state is distinct from 'ESTIMATE' and z.declaration_line_id is not null,
    'total', w.total, 'per_unit', round(w.total / z.qty, 6))
  from goods_services.lot z join goods_services.goods_services g on g.organization_uid = z.organization_uid and g.item_code = z.item_code
  cross join lateral (select round(z.invoice_value * z.fx_rate, 2) as goods) v
  cross join lateral (select coalesce(jsonb_agg(to_jsonb(x) order by x.charge_code), '[]') as list, coalesce(sum(x.amount) filter (where x.treatment = 'STOCK'), 0) as stock,
      coalesce(sum(x.amount) filter (where x.treatment = 'EXPENSE'), 0) as expense, coalesce(bool_and(x.actual is not null), true) as all_actual
    from (select a.charge_code, a.estimate, a.actual, a.current_amount as amount, a.variance, goods_services.fn_treatment(p_org, a.charge_code) as treatment from goods_services.lot_landed(p_org, p_item, p_lot) a
      -- the duty of a declaration is read from the declaration alone
      where z.declaration_line_id is null or not exists (select 1 from goods_services.charge_type t where t.organization_uid = p_org and t.charge_code = a.charge_code and t.behaviour = 'SPECIFIC')) x) c
  left join lateral cst.fn_lot_duty(p_org, p_item, p_lot) y on true
  cross join lateral (select v.goods + c.stock + case when z.declaration_line_id is null or y.state = 'SUSPENDED' then 0 when y.currency = cst.fn_base_currency(p_org) then y.amount - y.refunded end as total) w
  where z.organization_uid = p_org and z.item_code = p_item and z.lot_no = p_lot
$$;

create function public.fn_lcm_home()
returns jsonb
language plpgsql stable security definer set search_path to ''
as $$
declare v_t uuid := public.current_tenant_id(); v_co text;
begin
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not public.fn_is_manager() then raise exception 'This page is for the Logistics Manager and admins.' using errcode = '42501'; end if;
  v_co := core.tenant_org(v_t);
  return jsonb_build_object('on', public.fn_module_on(v_t, 'LCM'), 'currency', cst.fn_base_currency(v_co),
    'types', coalesce((select jsonb_agg(jsonb_build_object('charge_code', t.charge_code, 'name', coalesce(t.name_en, t.name_ar), 'basis', t.basis, 'treatment', t.treatment, 'volumetric', t.volumetric_kg_per_m3, 'effective_from', t.effective_from, 'effective_to', t.effective_to,
        'used', exists (select 1 from goods_services.landed_charge c where c.organization_uid = v_co and c.charge_code = t.charge_code)) order by t.charge_code, t.effective_from)
      from goods_services.charge_type t where t.organization_uid = v_co and t.behaviour = 'APPORTIONED'), '[]'),
    'consignments', coalesce((select jsonb_agg(to_jsonb(c) order by c.received_on desc, c.consignment)
      from (select z.consignment_ref as consignment, max(z.received_on) as received_on, count(*) as lots, round(sum(z.invoice_value * z.fx_rate), 2) as goods, bool_or(z.invoice_value is null) as no_value,
          (select count(*) from goods_services.landed_charge h where h.organization_uid = v_co and h.consignment_ref = z.consignment_ref and h.reverses_id is null
            and not exists (select 1 from goods_services.landed_charge b where b.organization_uid = v_co and b.reverses_id = h.id)) as charges
        from goods_services.lot z where z.organization_uid = v_co and z.consignment_ref is not null and z.lot_source <> 'PRODUCTION' group by z.consignment_ref order by max(z.received_on) desc limit 200) c), '[]'),
    'shipments', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'reference', s.reference, 'units', s.units) order by s.created_at desc)
      from (select x.id, x.reference, x.created_at, (select count(*) from ops.consignment_unit u where u.shipment_id = x.id and u.unit_type = 'CONTAINER') as units
        from public.shipments x join public.modules m on m.id = x.module_id and m.direction::text = 'INBOUND' and m.scope::text <> 'LOCAL' where x.tenant_id = v_t order by x.created_at desc limit 200) s), '[]'));
end $$;

create function public.fn_lcm_file(p_consignment text)
returns jsonb
language plpgsql stable security definer set search_path to ''
as $$
declare v_t uuid := public.current_tenant_id(); v_co text;
begin
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not public.fn_is_manager() then raise exception 'This page is for the Logistics Manager and admins.' using errcode = '42501'; end if;
  v_co := core.tenant_org(v_t);
  if not exists (select 1 from goods_services.lot z where z.organization_uid = v_co and z.consignment_ref = p_consignment) then raise exception 'Consignment not found'; end if;
  return jsonb_build_object('consignment', p_consignment, 'currency', cst.fn_base_currency(v_co),
    'lots', (select jsonb_agg(cst.fn_lot_cost(v_co, z.item_code, z.lot_no) order by z.lot_no, z.item_code) from goods_services.lot z where z.organization_uid = v_co and z.consignment_ref = p_consignment),
    -- goods that came after the last calculation carry no share of the charges yet
    'recalculate', exists (select 1 from goods_services.landed_charge h where h.organization_uid = v_co and h.consignment_ref = p_consignment and exists (select 1 from goods_services.lot z where z.organization_uid = v_co and z.consignment_ref = p_consignment
      and not exists (select 1 from goods_services.landed_allocation a join goods_services.landed_run r on r.organization_uid = a.organization_uid and r.run_id = a.run_id where a.organization_uid = v_co and a.item_code = z.item_code and a.lot_no = z.lot_no))),
    'charges', coalesce((select jsonb_agg(jsonb_build_object('id', h.id, 'charge_code', h.charge_code, 'stage', h.stage, 'amount', h.amount, 'currency', h.currency, 'fx_rate', h.fx_rate, 'charge_date', h.charge_date, 'invoice_ref', h.invoice_ref, 'lot_no', h.lot_no, 'item_code', h.item_code, 'note', h.note,
        'reversed', b.id is not null, 'reason', b.note) order by h.id desc) from goods_services.landed_charge h left join goods_services.landed_charge b on b.organization_uid = h.organization_uid and b.reverses_id = h.id
      where h.organization_uid = v_co and h.consignment_ref = p_consignment and h.reverses_id is null), '[]'),
    'shipments', coalesce((select jsonb_agg(distinct d.shipment_id) from goods_services.lot z join cst.declaration_line l on l.id = z.declaration_line_id join cst.declaration d on d.id = l.declaration_id
      where z.organization_uid = v_co and z.consignment_ref = p_consignment and d.shipment_id is not null), '[]'));
end $$;

create function public.fn_lcm_units(p_shipment uuid)
returns jsonb
language plpgsql stable security definer set search_path to ''
as $$
declare v_t uuid := public.current_tenant_id();
begin
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not public.fn_is_manager() then raise exception 'This page is for the Logistics Manager and admins.' using errcode = '42501'; end if;
  if not exists (select 1 from public.shipments s where s.id = p_shipment and s.tenant_id = v_t) then raise exception 'Shipment not found'; end if;
  return (with d as (select u.container_no, u.size_type, u.left_on, u.free_days as own_free, u.per_day as own_price, u.arrived_on as own_arrived, f.* from ops.fn_unit_days(p_shipment) f join ops.consignment_unit u on u.id = f.unit_id)
    select jsonb_build_object('shipment', p_shipment, 'currency', (select c.demurrage_currency from ops.shipment_cargo c where c.shipment_id = p_shipment),
      'units', coalesce((select jsonb_agg(to_jsonb(d) order by d.container_no) from d), '[]'),
      'unknown', (select count(*) from d where d.amount is null or d.currency is null),
      'totals', coalesce((select jsonb_agg(jsonb_build_object('currency', t.currency, 'amount', t.amount) order by t.currency) from (select d.currency, sum(d.amount) as amount from d where d.amount is not null and d.currency is not null group by d.currency) t), '[]')));
end $$;

-- 4. Writing ------------------------------------------------------------------------------------------------------------------
create function cst.fn_lcm_tenant()
returns uuid
language plpgsql set search_path to ''
as $$
declare v_t uuid := cst.fn_manager_tenant();
begin
  if not public.fn_module_on(v_t, 'LCM') then raise exception 'This module is switched off for this organization. The Logistics Manager can switch it on in Settings.'; end if;
  return v_t;
end $$;

create function public.fn_lcm_type_save(p jsonb)
returns void
language plpgsql security definer set search_path to ''
as $$
declare v_co text := core.tenant_org(cst.fn_lcm_tenant()); v_code text := upper(trim(p ->> 'charge_code')); v_name text := nullif(trim(p ->> 'name'), ''); v_basis text := p ->> 'basis'; v_how text := p ->> 'treatment';
  v_vol numeric := case when p ->> 'basis' = 'CHARGEABLE_WEIGHT' then nullif(p ->> 'volumetric', '')::numeric end; v_from date := nullif(p ->> 'effective_from', '')::date; o goods_services.charge_type;
begin
  if coalesce(v_code, '') !~ '^[A-Z][A-Z0-9_]{1,19}$' then raise exception 'The code has 2 to 20 letters, digits or _ and begins with a letter'; end if;
  if v_name is null then raise exception 'Enter a name'; end if;
  if v_from is null then raise exception 'Enter the first day'; end if;
  if v_basis = 'CHARGEABLE_WEIGHT' and coalesce(v_vol, 0) <= 0 then raise exception 'Enter how many kg one cubic metre counts'; end if;
  select * into o from goods_services.charge_type t where t.organization_uid = v_co and t.charge_code = v_code order by t.effective_from desc limit 1 for update;
  if o.behaviour = 'SPECIFIC' then raise exception 'This code belongs to the duty. Choose another one.'; end if;
  if o.charge_code is null then
    insert into goods_services.charge_type (organization_uid, charge_code, name_ar, name_en, behaviour, basis, treatment, recoverable, volumetric_kg_per_m3, effective_from)
      values (v_co, v_code, v_name, v_name, 'APPORTIONED', v_basis, v_how, v_how = 'RECOVERABLE', v_vol, v_from);
  elsif exists (select 1 from goods_services.landed_charge c where c.organization_uid = v_co and c.charge_code = v_code) and (o.basis, o.treatment, o.effective_from, coalesce(o.volumetric_kg_per_m3, 0)) is distinct from (v_basis, v_how, v_from, coalesce(v_vol, 0)) then
    raise exception 'This kind of cost is in use: only its name can be changed. Add a new kind for another way to divide or to treat it.';
  else
    update goods_services.charge_type set name_en = v_name, basis = v_basis, treatment = v_how, recoverable = (v_how = 'RECOVERABLE'), volumetric_kg_per_m3 = v_vol, effective_from = v_from where organization_uid = v_co and charge_code = v_code and effective_from = o.effective_from;
  end if;
end $$;

-- Saves the charge and divides all charges of its stage again
create function public.fn_lcm_charge_save(p jsonb)
returns bigint
language plpgsql security definer set search_path to ''
as $$
declare v_co text := core.tenant_org(cst.fn_lcm_tenant()); v_ref text := p ->> 'consignment'; v_code text := p ->> 'charge_code'; v_stage text := p ->> 'stage'; v_amount numeric := nullif(p ->> 'amount', '')::numeric; v_cur text := upper(trim(p ->> 'currency')); v_day date := nullif(p ->> 'charge_date', '')::date;
  v_inv text := nullif(trim(p ->> 'invoice_ref'), ''); v_lot text := nullif(p ->> 'lot_no', ''); v_item text := nullif(p ->> 'item_code', ''); v_id bigint;
begin
  if not exists (select 1 from goods_services.lot z where z.organization_uid = v_co and z.consignment_ref = v_ref) then raise exception 'Consignment not found'; end if;
  if v_lot is not null and not exists (select 1 from goods_services.lot z where z.organization_uid = v_co and z.consignment_ref = v_ref and z.item_code = v_item and z.lot_no = v_lot) then raise exception 'Choose a lot of this consignment'; end if;
  if coalesce(v_amount, 0) = 0 then raise exception 'Enter an amount'; end if;
  if v_day is null then raise exception 'Enter the day of the cost'; end if;
  if not exists (select 1 from md.cur c where c.cur_code = v_cur) then raise exception 'Enter a currency, for example EGP'; end if;
  if not exists (select 1 from goods_services.charge_type t where t.organization_uid = v_co and t.charge_code = v_code and t.behaviour = 'APPORTIONED' and t.effective_from <= v_day and (t.effective_to is null or t.effective_to >= v_day)) then raise exception 'Choose a kind of cost that is valid on this day'; end if;
  if v_inv is not null and exists (select 1 from goods_services.landed_charge c where c.organization_uid = v_co and c.consignment_ref = v_ref and c.charge_code = v_code and c.stage = v_stage and lower(c.invoice_ref) = lower(v_inv) and c.reverses_id is null and c.lot_no is not distinct from v_lot
      and not exists (select 1 from goods_services.landed_charge b where b.organization_uid = v_co and b.reverses_id = c.id)) then raise exception 'This invoice is already entered for this kind of cost'; end if;
  insert into goods_services.landed_charge (organization_uid, consignment_ref, charge_code, stage, amount, currency, fx_rate, fx_date, charge_date, invoice_ref, item_code, lot_no, note)
    values (v_co, v_ref, v_code, v_stage, v_amount, v_cur, nullif(p ->> 'fx_rate', '')::numeric, v_day, v_day, v_inv, v_item, v_lot, nullif(trim(p ->> 'note'), '')) returning id into v_id;
  perform goods_services.fn_lcm_divide(v_co, v_ref, v_stage);
  return v_id;
end $$;

create function goods_services.fn_lcm_divide(p_org text, p_ref text, p_stage text)
returns void
language plpgsql set search_path to ''
as $$
begin
  insert into goods_services.organization_settings (organization_uid, base_currency) select p_org, c from cst.fn_base_currency(p_org) c where c is not null on conflict do nothing;
  perform goods_services.allocate_landed_cost(p_org, p_ref, p_stage);
exception
  when not_null_violation then raise exception 'The cost cannot be divided: goods of this consignment have no value, weight, volume or pallets. Enter it at the goods first, or choose a kind of cost that is divided another way.';
  when division_by_zero then raise exception 'The cost cannot be divided: all goods of this consignment count 0. Choose a kind of cost that is divided another way.';
  when no_data_found then raise exception 'There is no exchange rate for this day. Enter the rate.';
end $$;

create function public.fn_lcm_charge_reverse(p_id bigint, p_reason text)
returns void
language plpgsql security definer set search_path to ''
as $$
declare v_co text := core.tenant_org(cst.fn_lcm_tenant()); c goods_services.landed_charge;
begin
  select * into c from goods_services.landed_charge x where x.organization_uid = v_co and x.id = p_id;
  if c.id is null or c.reverses_id is not null then raise exception 'Cost not found'; end if;
  if nullif(trim(p_reason), '') is null then raise exception 'Enter the reason'; end if;
  if exists (select 1 from goods_services.landed_charge b where b.organization_uid = v_co and b.reverses_id = c.id) then raise exception 'This cost was already taken back'; end if;
  insert into goods_services.landed_charge (organization_uid, consignment_ref, charge_code, stage, amount, currency, fx_rate, fx_date, charge_date, partner_uid, invoice_ref, item_code, lot_no, reverses_id, note)
    values (v_co, c.consignment_ref, c.charge_code, c.stage, -c.amount, c.currency, c.fx_rate, c.fx_date, c.charge_date, c.partner_uid, c.invoice_ref, c.item_code, c.lot_no, c.id, trim(p_reason));
  perform goods_services.fn_lcm_divide(v_co, c.consignment_ref, c.stage);
end $$;

create function public.fn_lcm_recalculate(p_consignment text)
returns void
language plpgsql security definer set search_path to ''
as $$
declare v_co text := core.tenant_org(cst.fn_lcm_tenant()); v_stage text;
begin
  for v_stage in select distinct c.stage from goods_services.landed_charge c where c.organization_uid = v_co and c.consignment_ref = p_consignment order by 1 desc loop
    perform goods_services.fn_lcm_divide(v_co, p_consignment, v_stage);
  end loop;
  if not found then raise exception 'This consignment has no costs yet'; end if;
end $$;

create function public.fn_lcm_unit_save(p jsonb)
returns uuid
language plpgsql security definer set search_path to ''
as $$
declare v_t uuid := cst.fn_lcm_tenant(); v_ship uuid := nullif(p ->> 'shipment', '')::uuid; v_id uuid := nullif(p ->> 'id', '')::uuid; v_no text := upper(regexp_replace(coalesce(p ->> 'container_no', ''), '[\s-]', '', 'g')); v_size text := nullif(upper(trim(p ->> 'size_type')), '');
  v_in date := nullif(p ->> 'arrived_on', '')::date; v_out date := nullif(p ->> 'left_on', '')::date; v_back date := nullif(p ->> 'returned_on', '')::date; v_free int := nullif(p ->> 'free_days', '')::int; v_day numeric := nullif(p ->> 'per_day', '')::numeric; v_cur text := nullif(upper(trim(p ->> 'currency')), ''); v_have text;
begin
  if not exists (select 1 from public.shipments s where s.id = v_ship and s.tenant_id = v_t) then raise exception 'Shipment not found'; end if;
  if v_no = '' then raise exception 'Enter the number of the container'; end if;
  if not md.fn_iso6346_ok(v_no) then raise exception 'This is not a valid container number: four letters and seven digits, the last one is a check digit'; end if;
  if greatest(v_in, v_out, v_back) > current_date + 1 then raise exception 'An actual date cannot be in the future'; end if;
  if v_out < v_in or v_back < coalesce(v_out, v_in) then raise exception 'These dates are not in the right order'; end if;
  if v_free not between 0 and 365 then raise exception 'Free days must be between 0 and 365'; end if;
  if v_day < 0 then raise exception 'A price cannot be negative'; end if;
  if v_cur is not null and not exists (select 1 from md.cur c where c.cur_code = v_cur) then raise exception 'Enter a currency, for example EGP'; end if;
  if exists (select 1 from ops.consignment_unit u where u.shipment_id = v_ship and u.container_no = v_no and u.id is distinct from v_id) then raise exception 'This container is already in the shipment'; end if;
  select c.demurrage_currency into v_have from ops.shipment_cargo c where c.shipment_id = v_ship for update;
  if v_day is not null and coalesce(v_cur, v_have) is null then raise exception 'Choose the currency of the price'; end if;
  if v_have <> v_cur then raise exception 'The prices of this shipment are in %', v_have; end if;
  if v_have is null and v_cur is not null then
    insert into ops.shipment_cargo as c (shipment_id, tenant_id, demurrage_currency) values (v_ship, v_t, v_cur) on conflict (shipment_id) do update set demurrage_currency = excluded.demurrage_currency, updated_at = now();
  end if;
  if v_id is null then insert into ops.consignment_unit (shipment_id, tenant_id, unit_type, container_no) values (v_ship, v_t, 'CONTAINER', v_no) returning id into v_id; end if;
  update ops.consignment_unit set container_no = v_no, size_type = v_size, arrived_on = v_in, left_on = v_out, returned_on = v_back, free_days = v_free, per_day = v_day, updated_at = now() where id = v_id and shipment_id = v_ship;
  if not found then raise exception 'Container not found'; end if;
  return v_id;
end $$;

-- 5. Rights ---------------------------------------------------------------------------------------------------------------------
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where (n.nspname = 'cst' and p.proname in ('fn_lot_duty', 'fn_lot_cost', 'fn_lcm_tenant', 'fn_base_currency')) or (n.nspname = 'goods_services' and p.proname in ('fn_lcm_divide', 'fn_treatment')) or (n.nspname = 'ops' and p.proname = 'fn_unit_days') or (n.nspname = 'public' and p.proname like 'fn\_lcm\_%') loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    if f::text ~ '^(public\.)?fn_lcm_|fn_treatment|fn_unit_days' then execute format('grant execute on function %s to authenticated, service_role', f); end if;
  end loop;
end $$;
