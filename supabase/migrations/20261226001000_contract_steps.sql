-- V7.0, section 29: prices of a contract in steps, the tax that comes on top, agreed service levels beside what happened, and a message before a contract ends.

-- 1. Prices in steps and the tax --------------------------------------------------------------------------------------------------------------------------
alter table ops.contract_price add column steps jsonb, add column step_way text, add column tax_pct numeric(6,3),
  add constraint contract_price_steps_check check ((steps is null) = (step_way is null) and (steps is null or jsonb_typeof(steps) = 'array' and jsonb_array_length(steps) between 1 and 10)),
  add constraint contract_price_step_way_check check (step_way in ('EACH', 'ALL')), add constraint contract_price_tax_check check (tax_pct between 0 and 100);
comment on column ops.contract_price.steps is 'Other prices from a quantity on, smallest first: [{"from": 1000, "price": 9.5}]. Until the first of them the price of the row counts.';
comment on column ops.contract_price.step_way is 'EACH: every price for the part of the quantity in its step; ALL: the price of the step that is reached, for the whole quantity';
comment on column ops.contract_price.tax_pct is 'Tax on top of the price in percent, as the contract says; empty: the contract does not say. It is no part of the landed cost.';
alter table ops.service_bill add column tax numeric(18,2) check (tax >= 0), add column tax_expected numeric(18,2) check (tax_expected >= 0);
comment on column ops.service_bill.tax is 'The tax on the bill, beside the amount without tax';
comment on column ops.service_bill.tax_expected is 'What the tax rate of the contract gives on what the contract expects; empty: the contract says nothing about the tax';
alter table ops.contract drop constraint contract_party_kind_check, add constraint contract_party_kind_check check (party_kind in ('LINE', 'PORT', 'FORWARDER', 'CARRIER', 'BROKER', 'WAREHOUSE', 'INSURER', 'SUPPLIER', 'OTHER'));

-- a quantity at prices in steps; without steps it is the quantity times the price
create function ops.fn_stepped(p_units numeric, p_price numeric, p_way text, p_steps jsonb) returns numeric language sql immutable set search_path = '' as $$
  with b as (select 0::numeric as low, p_price as price union all select (e ->> 'from')::numeric, (e ->> 'price')::numeric from jsonb_array_elements(coalesce(p_steps, '[]')) e),
    c as (select b.low, b.price, lead(b.low) over (order by b.low) as high from b)
  select case when p_units is null then null when p_way = 'ALL' then p_units * (select c.price from c where c.low <= p_units order by c.low desc limit 1)
    else coalesce((select sum((least(p_units, coalesce(c.high, p_units)) - c.low) * c.price) from c where c.low < p_units), 0) end
$$;
revoke all on function ops.fn_stepped(numeric, numeric, text, jsonb) from public, anon, authenticated;

drop function cst.fn_price_offers(uuid, text);
CREATE FUNCTION cst.fn_price_offers(p_tenant uuid, p_ref text)
 RETURNS TABLE(price_id uuid, charge_code text, contract text, basis text, price numeric, units numeric, amount numeric, currency text, running boolean, booked numeric, booked_stage text, charge_id bigint, tax_pct numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with o as (select core.tenant_org(p_tenant) as org),
  g as (select min(z.received_on) as day, sum(z.invoice_value * z.fx_rate) as val, count(*) filter (where z.invoice_value is null) as no_val from goods_services.lot z, o where z.organization_uid = o.org and z.consignment_ref = p_ref),
  s as (select distinct d.shipment_id as id from goods_services.lot z join cst.declaration_line l on l.id = z.declaration_line_id join cst.declaration d on d.id = l.declaration_id, o where z.organization_uid = o.org and z.consignment_ref = p_ref and d.shipment_id is not null),
  packed as (select c.container_no as no, max(c.feet) as feet from goods_services.lot_container c join goods_services.lot z on z.organization_uid = c.organization_uid and z.item_code = c.item_code and z.lot_no = c.lot_no, o where z.organization_uid = o.org and z.consignment_ref = p_ref group by c.container_no),
  named as (select u.container_no as no, goods_services.fn_feet(u.size_type) as feet, f.arrived_on, u.left_on from s cross join lateral ops.fn_unit_days(s.id) f join ops.consignment_unit u on u.id = f.unit_id),
  -- the containers the goods were packed in, else the ones of the shipment
  box as (select k.no, k.feet, n.arrived_on, n.left_on from packed k left join named n on n.no = k.no union all select n.no, n.feet, n.arrived_on, n.left_on from named n where not exists (select 1 from packed)),
  m as (select x.b as basis, case when count(w.w) = count(*) then sum(w.w) end as n from (values ('KG', 'GROSS_WEIGHT'), ('M3', 'VOLUME')) x (b, how), o cross join lateral goods_services.fn_measure(o.org, array[p_ref], x.how) w group by x.b)
  select p.id, p.charge_code, concat_ws(' ', c.party_name, c.contract_no), p.basis, p.price, q.n, case when q.n = 0 then 0 else round(greatest(ops.fn_stepped(q.n, p.price, p.step_way, p.steps), p.minimum), 2) end, case when p.basis = 'VALUE_PCT' then cst.fn_base_currency(o.org) else c.currency end,
    p.basis = 'CONTAINER_DAY' and exists (select 1 from box b where b.left_on is null), b.amount, b.stage, b.id, p.tax_pct
  from o cross join g join ops.contract_price p on p.tenant_id = p_tenant join ops.contract c on c.id = p.contract_id and g.day >= c.valid_from and (c.valid_to is null or g.day <= c.valid_to)
    and (p.valid_from is null or g.day >= p.valid_from) and (p.valid_to is null or g.day <= p.valid_to)
  cross join lateral (select case p.basis when 'CONSIGNMENT' then 1 when 'VALUE_PCT' then case when g.no_val = 0 then g.val / 100 end when 'KG' then (select m.n from m where m.basis = 'KG') when 'M3' then (select m.n from m where m.basis = 'M3')
    when 'TEU' then (select case when count(b.feet) = count(*) then sum(case b.feet when 20 then 1 else 2 end) end from box b)
    when 'CONTAINER' then (select case when count(*) > 0 and (p.feet is null or count(b.feet) = count(*)) then count(*) filter (where p.feet is null or b.feet = p.feet) end from box b)
    else (select case when count(*) > 0 and count(b.arrived_on) = count(*) and (p.feet is null or count(b.feet) = count(*)) then coalesce(sum(greatest(coalesce(b.left_on, current_date) - b.arrived_on - p.free_days, 0)) filter (where p.feet is null or b.feet = p.feet), 0) end from box b) end as n) q
  left join lateral (select h.amount, h.stage, h.id from goods_services.landed_charge h where h.organization_uid = o.org and h.consignment_ref = p_ref and h.source = 'PRICE:' || p.id and h.reverses_id is null
    and not exists (select 1 from goods_services.landed_charge r where r.organization_uid = h.organization_uid and r.reverses_id = h.id) order by h.id desc limit 1) b on true
  where p.port_code is null or exists (select 1 from goods_services.lot z join cst.declaration_line l on l.id = z.declaration_line_id join cst.declaration d on d.id = l.declaration_id
    left join public.shipments t on t.id = d.shipment_id where z.organization_uid = o.org and z.consignment_ref = p_ref
      and p.port_code = case p.port_role when 'POF' then d.customs_office when 'POL' then coalesce(d.loading_place, t.port_of_loading) else coalesce(d.discharge_place, t.port_of_discharge) end)
$function$;

revoke all on function cst.fn_price_offers(uuid, text) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.fn_lcm_price_save(p jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_from date := nullif(p ->> 'valid_from', '')::date; v_to date := nullif(p ->> 'valid_to', '')::date; o ops.contract_price; v_used date; v_t uuid := cst.fn_lcm_tenant(); v_co text := core.tenant_org(v_t); v_id uuid := nullif(p ->> 'id', '')::uuid; k ops.contract; v_basis text := p ->> 'basis'; v_price numeric := nullif(p ->> 'price', '')::numeric; v_min numeric := nullif(p ->> 'minimum', '')::numeric; v_port text := nullif(upper(trim(p ->> 'port_code')), ''); v_role text := coalesce(nullif(p ->> 'port_role', ''), 'POD');
  v_free int := case when p ->> 'basis' = 'CONTAINER_DAY' then nullif(p ->> 'free_days', '')::int end; v_feet int := case when p ->> 'basis' in ('CONTAINER', 'CONTAINER_DAY') then goods_services.fn_feet(p ->> 'feet') end;
  v_tax numeric := nullif(p ->> 'tax_pct', '')::numeric; v_steps jsonb; v_way text; v_one record; v_last numeric := 0;
begin
  perform public.fn_need_module('LCM');
  select * into k from ops.contract c where c.id = nullif(p ->> 'contract_id', '')::uuid and (c.tenant_id = v_t or c.tenant_id is null);
  if k.id is null then raise exception 'Contract not found'; end if;
  if not exists (select 1 from goods_services.charge_type t where t.organization_uid = v_co and t.charge_code = p ->> 'charge_code' and t.behaviour = 'APPORTIONED') then raise exception 'Choose a kind of cost'; end if;
  if coalesce(v_basis, '') not in ('CONSIGNMENT', 'CONTAINER', 'TEU', 'KG', 'M3', 'VALUE_PCT', 'CONTAINER_DAY') then raise exception 'Choose what the price is for'; end if;
  if coalesce(v_price, 0) <= 0 or v_min <= 0 then raise exception 'Enter a price above 0'; end if;
  if v_basis = 'CONTAINER_DAY' and (v_free is null or v_free not between 0 and 365) then raise exception 'Free days must be between 0 and 365'; end if;
  if v_basis = 'VALUE_PCT' and v_min is not null and k.currency is distinct from cst.fn_base_currency(v_co) then raise exception 'A percentage has a lowest amount only when the contract is in the currency of your organization'; end if;
  if v_port is not null and not exists (select 1 from md.unl u where u.unl_code = v_port) then raise exception 'This port code does not exist'; end if;
  if v_role not in ('POF', 'POL', 'POD') then raise exception 'Choose what the place is for'; end if;
  if v_tax not between 0 and 100 then raise exception 'The tax lies between 0 and 100 percent'; end if;
  for v_one in select nullif(e ->> 'from', '')::numeric as low, nullif(e ->> 'price', '')::numeric as price from jsonb_array_elements(coalesce(p -> 'steps', '[]')) with ordinality s (e, n) order by s.n loop
    if v_basis = 'CONSIGNMENT' then raise exception 'A price for the whole consignment has no steps'; end if;
    if v_one.low is null or v_one.price is null or v_one.low <= v_last or v_one.price <= 0 then raise exception 'Enter each step with its quantity and its price above 0, the smallest quantity first'; end if;
    v_last := v_one.low;
    v_steps := coalesce(v_steps, '[]') || jsonb_build_object('from', trim_scale(v_one.low), 'price', trim_scale(v_one.price));
  end loop;
  if jsonb_array_length(v_steps) > 10 then raise exception 'Up to 10 steps for one price'; end if;
  v_way := case when v_steps is not null then coalesce(nullif(p ->> 'step_way', ''), 'EACH') end;
  if v_way not in ('EACH', 'ALL') then raise exception 'Choose how the steps count'; end if;
  if v_to < v_from then raise exception 'The price cannot end before it starts'; end if;
  if v_id is not null then
    select * into o from ops.contract_price x where x.id = v_id and x.tenant_id = v_t for update;
    if o.id is null then raise exception 'Price not found'; end if;
    v_used := cst.fn_price_used(v_t, o.id);
    if v_used is not null then
      -- costs stand on this price: only its last day changes, anything else is a new price from a later day
      if (o.contract_id, o.charge_code, o.basis, o.price, o.minimum, o.port_code, o.port_role, o.feet, o.free_days, o.steps, o.step_way, o.tax_pct) is not distinct from (k.id, p ->> 'charge_code', v_basis, v_price, v_min, v_port, v_role, v_feet, v_free, v_steps, v_way, v_tax) then
        if v_to < v_used then raise exception 'Goods that came on % carry costs of this price. It cannot end before.', v_used; end if;
        update ops.contract_price set valid_to = v_to, updated_at = now() where id = o.id;
        return o.id;
      end if;
      if v_from is null or v_from <= greatest(v_used, o.valid_from, k.valid_from) then raise exception 'Costs were worked out with this price for goods that came on %. Enter a later day from which the new price counts, or take those costs back first.', v_used; end if;
      update ops.contract_price set valid_to = v_from - 1, updated_at = now() where id = o.id;
      v_id := null;
    end if;
  end if;
  if v_id is null then
    insert into ops.contract_price (tenant_id, contract_id, charge_code, basis, price, minimum, port_code, port_role, feet, free_days, valid_from, valid_to, previous_id, steps, step_way, tax_pct) values (v_t, k.id, p ->> 'charge_code', v_basis, v_price, v_min, v_port, v_role, v_feet, v_free, v_from, v_to, o.id, v_steps, v_way, v_tax) returning id into v_id;
  else
    update ops.contract_price set contract_id = k.id, charge_code = p ->> 'charge_code', basis = v_basis, price = v_price, minimum = v_min, port_code = v_port, port_role = v_role, feet = v_feet, free_days = v_free, steps = v_steps, step_way = v_way, tax_pct = v_tax, valid_from = v_from, valid_to = v_to, updated_at = now() where id = v_id and tenant_id = v_t;
    if not found then raise exception 'Price not found'; end if;
  end if;
  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION public.fn_bill_save(p jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid; n record; c ops.contract_price; v_amount numeric := round(nullif(p ->> 'amount', '')::numeric, 2); v_day date := nullif(p ->> 'billed_on', '')::date; v_no text := nullif(trim(p ->> 'bill_no'), ''); v_note text := nullif(trim(p ->> 'note'), ''); v_expected numeric; v_id uuid; v_ref text := p ->> 'consignment'; v_status text; v_tax numeric := round(nullif(p ->> 'tax', '')::numeric, 2); v_tax_due numeric;
begin
  perform public.fn_need_module('LCM');
  v_t := cst.fn_lcm_tenant();
  if v_no is null then raise exception 'Enter the number of the bill'; end if;
  if v_day is null then raise exception 'Enter the day of the bill'; end if;
  if v_day > current_date then raise exception 'The day of the bill lies in the future'; end if;
  if coalesce(v_amount, 0) <= 0 then raise exception 'Enter an amount above 0'; end if;
  select * into n from cst.fn_price_offers(v_t, v_ref) f where f.price_id = nullif(p ->> 'price_id', '')::uuid;
  if n.price_id is null then raise exception 'Price not found'; end if;
  if v_tax < 0 then raise exception 'The tax cannot be below 0'; end if;
  if v_tax is null and n.tax_pct > 0 then raise exception 'The contract names a tax of % %%. Enter the tax of the bill, or 0.', trim_scale(n.tax_pct); end if;
  select * into c from ops.contract_price x where x.id = n.price_id;
  if exists (select 1 from ops.service_bill b where b.tenant_id = v_t and b.contract_id = c.contract_id and lower(trim(b.bill_no)) = lower(v_no) and b.consignment_ref = v_ref and b.price_id = c.id and b.status <> 'WITHDRAWN') then raise exception 'This bill is entered already'; end if;
  -- what was billed for the same price before is taken off: a second bill for the same work is seen
  v_expected := case when n.amount is not null then greatest(0, round(n.amount, 2) - coalesce((select sum(coalesce(b.agreed, b.amount)) from ops.service_bill b where b.tenant_id = v_t and b.price_id = c.id and b.consignment_ref = v_ref and b.status <> 'WITHDRAWN'), 0)) end;
  v_tax_due := round(v_expected * n.tax_pct / 100, 2);
  -- a contract that says nothing about the tax cannot refuse one
  v_status := case when v_expected = v_amount and (v_tax_due is null or coalesce(v_tax, 0) = v_tax_due) then 'MATCHED' else 'DIFFERS' end;
  insert into ops.service_bill (tenant_id, bill_no, billed_on, consignment_ref, contract_id, price_id, charge_code, amount, currency, expected, status, reason, tax, tax_expected)
    values (v_t, v_no, v_day, v_ref, c.contract_id, c.id, c.charge_code, v_amount, n.currency, v_expected, v_status, v_note, v_tax, v_tax_due) returning id into v_id;
  insert into ops.service_bill_event (tenant_id, bill_id, action, amount, note) values (v_t, v_id, 'ENTERED', v_amount, v_note);
  if v_status = 'MATCHED' then perform ops.fn_bill_book(v_id, v_amount); end if;
  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION public.fn_bills()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := public.current_tenant_id();
begin
  perform public.fn_need_module('LCM');
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not public.fn_is_manager() then raise exception 'This page is for the Logistics Manager and admins.' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'bill_no', b.bill_no, 'billed_on', b.billed_on, 'consignment', b.consignment_ref, 'contract', concat_ws(' ', c.party_name, c.contract_no), 'charge_code', b.charge_code, 'amount', b.amount, 'currency', b.currency,
      'expected', b.expected, 'tax', b.tax, 'tax_expected', b.tax_expected, 'agreed', b.agreed, 'status', b.status, 'reason', b.reason, 'reference', b.reference, 'mine', b.prepared_by is not distinct from auth.uid(),
      'events', (select jsonb_agg(jsonb_build_object('id', e.id, 'action', e.action, 'amount', e.amount, 'reference', e.reference, 'note', e.note, 'day', e.created_at::date, 'by', (select u.full_name from public.users u where u.id = e.created_by)) order by e.id desc) from ops.service_bill_event e where e.bill_id = b.id))
      order by b.status in ('DIFFERS', 'DISPUTED') desc, b.billed_on desc, b.created_at desc)
    from (select * from ops.service_bill x where x.tenant_id = v_t order by x.status in ('DIFFERS', 'DISPUTED') desc, x.billed_on desc, x.created_at desc limit 500) b join ops.contract c on c.id = b.contract_id), '[]');
end $function$;

-- 2. Agreed service levels ----------------------------------------------------------------------------------------------------------------------------------
create table ops.contract_level (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  contract_id uuid not null references ops.contract (id) on delete cascade,
  measure text not null check (measure in ('CLEARING_DAYS', 'PORT_DAYS', 'ARRIVAL_DELAY')),
  target_days numeric(6,1) not null check (target_days between 0 and 365),
  share_pct numeric(5,2) not null default 100 check (share_pct > 0 and share_pct <= 100),
  unique (contract_id, measure)
);
comment on table ops.contract_level is '[Service levels of contracts|Shipments|measure|target_days,share_pct] What a service provider promised: within how many days, and for how many of a hundred shipments. What happened is worked out from the shipments and is never typed in.';
comment on column ops.contract_level.measure is 'CLEARING_DAYS: from lodging a declaration to its release; PORT_DAYS: from the arrival of a container until it leaves the port; ARRIVAL_DELAY: days after the planned arrival';
comment on column ops.contract_level.share_pct is 'How many of a hundred have to keep the days';
create index ix_contract_level_tenant on ops.contract_level (tenant_id);
alter table ops.contract_level enable row level security;
revoke all on ops.contract_level from public, anon, authenticated;
grant select on ops.contract_level to authenticated;
create policy tenant_read on ops.contract_level for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), '{}'::uuid[])));
create policy "managers: read" on ops.contract_level as restrictive for select to authenticated using ((select public.fn_is_manager()));
do $$ begin perform audit.fn_attach('ops.contract_level'::regclass, '{}'); end $$;

-- the shipments a contract worked for: chosen on the shipment, or a cost or bill of one of its prices
create function ops.fn_contract_shipments(p_contract uuid) returns table (shipment_id uuid) language sql stable set search_path = '' as $$
  select g.shipment_id from ops.shipment_cargo g where p_contract in (g.demurrage_contract_id, g.storage_contract_id)
  union
  select d.shipment_id from ops.contract_price p
    cross join lateral (select h.consignment_ref as ref from goods_services.landed_charge h where h.organization_uid = core.tenant_org(p.tenant_id) and h.source = 'PRICE:' || p.id and h.reverses_id is null
          and not exists (select 1 from goods_services.landed_charge r where r.organization_uid = h.organization_uid and r.reverses_id = h.id)
        union select b.consignment_ref from ops.service_bill b where b.price_id = p.id and b.status <> 'WITHDRAWN') u
    join goods_services.lot l on l.organization_uid = core.tenant_org(p.tenant_id) and l.consignment_ref = u.ref
    join cst.declaration_line x on x.id = l.declaration_line_id join cst.declaration d on d.id = x.declaration_id
    where p.contract_id = p_contract and d.shipment_id is not null
$$;
revoke all on function ops.fn_contract_shipments(uuid) from public, anon, authenticated;

-- only what has ended is counted: a container that still stands in the port has no number of days yet
create function ops.fn_contract_levels(p_contract uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('measure', v.measure, 'days', trim_scale(v.target_days), 'share', trim_scale(v.share_pct), 'n', r.n, 'kept', r.kept, 'average', r.average,
      'met', case when r.n > 0 then r.kept * 100.0 / r.n >= v.share_pct end) order by v.measure), '[]')
  from ops.contract_level v cross join lateral (
    select count(z.days) as n, count(*) filter (where z.days <= v.target_days) as kept, round(avg(z.days), 1) as average from (
      select extract(epoch from d.released_at - d.lodged_at) / 86400 as days from ops.fn_contract_shipments(p_contract) s join cst.declaration d on d.shipment_id = s.shipment_id and d.tenant_id = v.tenant_id and d.status <> 'CANCELLED' where v.measure = 'CLEARING_DAYS'
      union all select u.left_on - u.arrived_on from ops.fn_contract_shipments(p_contract) s join ops.consignment_unit u on u.shipment_id = s.shipment_id and u.tenant_id = v.tenant_id and u.unit_type = 'CONTAINER' where v.measure = 'PORT_DAYS'
      union all select greatest(0, m.actual_at::date - m.planned_at::date) from ops.fn_contract_shipments(p_contract) s join ops.milestone m on m.shipment_id = s.shipment_id and m.tenant_id = v.tenant_id and m.event_code = 'ARRIVAL' where v.measure = 'ARRIVAL_DELAY') z) r
  where v.contract_id = p_contract and public.fn_is_manager() and (public.is_platform_admin() or v.tenant_id = public.current_tenant_id() or v.tenant_id = any (coalesce(public.fn_director_companies(), '{}'::uuid[])))
$$;
revoke all on function ops.fn_contract_levels(uuid) from public, anon;
grant execute on function ops.fn_contract_levels(uuid) to authenticated;

create function public.fn_contract_levels_save(p_contract uuid, p_levels jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare c ops.contract; x jsonb; v_days numeric; v_share numeric;
begin
  if not public.fn_is_manager() then raise exception 'Only a manager can change contracts' using errcode = '42501'; end if;
  select * into c from ops.contract k where k.id = p_contract and k.tenant_id is not null and (public.is_platform_admin() or k.tenant_id = public.current_tenant_id()) for update;
  if c.id is null then raise exception 'Contract not found'; end if;
  if jsonb_typeof(p_levels) is distinct from 'array' then raise exception 'Choose what was promised'; end if;
  if exists (select 1 from jsonb_array_elements(p_levels) e group by e ->> 'measure' having count(*) > 1) then raise exception 'Each service level is entered once'; end if;
  delete from ops.contract_level v where v.contract_id = c.id and not exists (select 1 from jsonb_array_elements(p_levels) e where e ->> 'measure' = v.measure);
  for x in select * from jsonb_array_elements(p_levels) loop
    v_days := nullif(x ->> 'days', '')::numeric; v_share := coalesce(nullif(x ->> 'share', '')::numeric, 100);
    if coalesce(x ->> 'measure', '') not in ('CLEARING_DAYS', 'PORT_DAYS', 'ARRIVAL_DELAY') then raise exception 'Choose what was promised'; end if;
    if v_days is null or v_days not between 0 and 365 then raise exception 'Enter days from 0 to 365'; end if;
    if v_share <= 0 or v_share > 100 then raise exception 'Enter a share from 1 to 100 percent'; end if;
    insert into ops.contract_level as v (tenant_id, contract_id, measure, target_days, share_pct) values (c.tenant_id, c.id, x ->> 'measure', v_days, v_share)
    on conflict (contract_id, measure) do update set target_days = excluded.target_days, share_pct = excluded.share_pct where (v.target_days, v.share_pct) is distinct from (excluded.target_days, excluded.share_pct);
  end loop;
end $$;
revoke all on function public.fn_contract_levels_save(uuid, jsonb) from public, anon;
grant execute on function public.fn_contract_levels_save(uuid, jsonb) to authenticated;

CREATE OR REPLACE FUNCTION public.fn_contracts()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select coalesce(jsonb_agg(to_jsonb(c) - 'created_at' - 'updated_at' || jsonb_build_object(
      'may_change', public.fn_is_manager() and (public.is_platform_admin() or c.tenant_id is not null),
      'used', exists (select 1 from ops.shipment_cargo g where c.id in (g.demurrage_contract_id, g.storage_contract_id)),
      'levels', ops.fn_contract_levels(c.id),
      'versions', (select coalesce(jsonb_agg(jsonb_build_object('from', q.valid_from, 'until', q.valid_to, 'lines', q.n) order by q.valid_to desc), '[]') from (select l.valid_from, l.valid_to, count(*) n from ops.tariff_line l where l.contract_id = c.id and l.valid_to is not null group by 1, 2) q),
      'lines', (select coalesce(jsonb_agg(jsonb_build_object('svc', l.svc_code, 'port', l.port_code, 'size', l.container_size, 'basis', l.basis, 'free', l.free_days,
          'steps', (select coalesce(jsonb_agg(jsonb_build_object('from', p.from_day, 'price', p.per_day) order by p.from_day), '[]'::jsonb) from ops.tariff_step p where p.line_id = l.id))
          order by l.svc_code, l.port_code nulls first, l.container_size nulls first), '[]'::jsonb) from ops.tariff_line l where l.contract_id = c.id and l.valid_to is null))
    order by c.party_name, c.valid_from desc), '[]'::jsonb)
  from ops.contract c
$function$;

-- 3. A message before a contract ends -------------------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION cst.fn_last_days(p_tenant uuid)
 RETURNS TABLE(kind text, what text, due date)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select 'CUSTODY', b.item_code || ' · ' || b.lot_no, b.deadline from goods_services.custody_balance b where b.organization_uid = core.tenant_org(p_tenant) and b.balance_qty > 0 and b.deadline is not null
  union all select 'GUARANTEE', g.guarantee_no, x.last_day from cst.guarantee g join cst.fn_guarantees(p_tenant) x on x.id = g.id where x.last_day is not null and x.used > 0
  union all select 'ACID', a.acid_no, a.valid_until from cst.acid a where a.tenant_id = p_tenant and a.status in ('REQUESTED', 'APPROVED') and a.valid_until is not null
    and not exists (select 1 from cst.declaration d where d.acid_id = a.id and d.status in ('PAID', 'RELEASED'))
  -- goods that leave again unchanged: customs has to release the export by then
  union all select 'RETURN', r.item_code || ' · ' || r.lot_no, r.last_day from cst.fn_returns(p_tenant) r join cst.declaration_line l on l.id = r.export_line join cst.declaration d on d.id = l.declaration_id
    where d.status <> 'RELEASED' and r.last_day is not null
  union all select 'CLAIM', c.claim_no, c.due_on from cst.claim c where c.tenant_id = p_tenant and c.due_on is not null and c.status not in ('CLOSED', 'CANCELLED', 'REJECTED')
  union all select y.kind, y.what, y.due from cst.fn_paper_days(p_tenant) y
  -- a proof that has ended is only history: its page shows it as expired
  union all select 'ORIGIN', p.proof_no, p.valid_until from cst.origin_proof p where p.tenant_id = p_tenant and p.status in ('DRAFT', 'CONFIRMED') and p.valid_until >= current_date and public.fn_module_on(p_tenant, 'COO')
  union all select 'QIZ', f.name || ' · ' || p.first_day, p.last_day from cst.qiz_period p join cst.qiz_facility f on f.id = p.facility_id
    where p.tenant_id = p_tenant and p.status = 'OPEN' and public.fn_module_on(p_tenant, 'QIZ')
  -- a contract that is followed by another one with the same organization needs no message
  union all select 'CONTRACT', concat_ws(' · ', c.party_name, c.contract_no), c.valid_to from ops.contract c where c.tenant_id = p_tenant and c.valid_to >= current_date - 30
    and not exists (select 1 from ops.contract n where n.tenant_id = c.tenant_id and n.id <> c.id and lower(trim(n.party_name)) = lower(trim(c.party_name)) and n.party_kind = c.party_kind
      and n.valid_from <= c.valid_to + 1 and coalesce(n.valid_to, 'infinity') > c.valid_to)
$function$;

CREATE OR REPLACE FUNCTION cst.fn_last_days_tell(p_tenant uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_days integer[] := coalesce((select s.notice_days from cst.compliance_setting s where s.tenant_id = p_tenant), '{30,7,1}'); v_users uuid[]; v_lines text[]; v_kinds text[]; v_customs boolean := public.fn_module_on(p_tenant, 'CST');
begin
  if cardinality(v_days) = 0 then return 0; end if;
  select array_agg(u.id) into v_users from public.users u where u.is_active and u.removed_at is null
    and (u.tenant_id = p_tenant and u.portal_role in ('logistics_manager', 'stakeholder_admin')
      or u.portal_role = 'logistics_director' and exists (select 1 from public.director_organizations d where d.user_id = u.id and d.tenant_id = p_tenant and d.ended_at is null));
  -- an organization without a manager is looked after by the portal admins
  if v_users is null then select array_agg(u.id) into v_users from public.users u where u.is_active and u.removed_at is null and u.portal_role in ('super_admin', 'portal_admin'); end if;
  -- a message to nobody would be read by everyone
  if v_users is null then return 0; end if;
  with told as (
    insert into cst.last_day_notice as n (tenant_id, kind, what, due, step)
      select distinct p_tenant, l.kind, l.what, l.due, case when l.due < current_date then -1 else (select min(d) from unnest(v_days) d where d >= l.due - current_date) end
      from cst.fn_last_days(p_tenant) l where (v_customs or l.kind = 'CONTRACT') and (l.due < current_date or l.due - current_date <= (select max(d) from unnest(v_days) d))
    on conflict do nothing returning n.kind, n.what, n.due)
  select array_agg(concat_ws(' · ', t.due, t.what, case t.kind when 'CUSTODY' then 'Goods in customs custody' when 'GUARANTEE' then 'Guarantee ends' when 'ACID' then 'ACID number ends' when 'CLAIM' then 'Claim' when 'RETURN' then 'Goods exported again: release by'
      when 'PROGRAMME' then 'Support programme: apply by' when 'LICENCE' then 'Licence of a zone ends' when 'ORIGIN' then 'Proof of origin ends' when 'QIZ' then 'Qualified zone period ends' when 'IDA_LICENCE' then 'Industrial licence or register ends'
      when 'IDA_FOLLOW_UP' then 'Industrial licence: look again' when 'IDA_ANSWER' then 'Answer to the industrial authority is due' when 'IDA_APPROVAL' then 'Import approval ends' when 'MACHINE' then 'Machine has to leave' when 'DEFERRAL' then 'Deferred charge is due' when 'RENEWAL' then 'Renew the guarantee' when 'CONTRACT' then 'Contract ends' end) order by t.due, t.kind, t.what), array_agg(distinct t.kind)
    into v_lines, v_kinds from told t;
  if v_lines is null then return 0; end if;
  insert into public.workflow_notifications (tenant_id, title, message, user_ids, link_page)
    values (p_tenant, case when v_kinds = '{CONTRACT}' then 'Contracts that end' else 'Last days at customs' end, array_to_string(v_lines[1:15], chr(10)) || case when cardinality(v_lines) > 15 then chr(10) || '+' || cardinality(v_lines) - 15 else '' end, v_users, case when v_kinds = '{CONTRACT}' then '/contracts' else '/customs/claims' end);
  return cardinality(v_lines);
end $function$;

CREATE OR REPLACE FUNCTION cst.fn_last_days_job()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t uuid; v_sent integer := 0;
begin
  for t in select s.organization_id from public.organization_module_settings s where s.module_code = 'CST' and s.enabled
      -- contracts end in organizations without customs too
      union select c.tenant_id from ops.contract c where c.tenant_id is not null and c.valid_to is not null order by 1 loop
    -- one organization that fails does not silence the others
    begin
      if cst.fn_last_days_tell(t) > 0 then v_sent := v_sent + 1; end if;
    exception when others then raise warning 'Last days of organization % were not sent: %', t, sqlerrm;
    end;
  end loop;
  return v_sent;
end $function$;

select public.fn_app_change_note('Contracts', 'Prices of contracts can go in steps (other prices from a quantity on) and name the tax on top; a bill is compared with both. CONTRACTS & TARIFFS has agreed service levels with what really happened beside them, more kinds of contract (carrier, customs broker, warehouse, insurer, supplier), and managers get a message before a contract ends.');
