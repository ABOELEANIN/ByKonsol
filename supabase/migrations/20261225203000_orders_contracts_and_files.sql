-- V7.0, sections 28 and 29: contracts whose prices keep their history, bills against the price of the contract, the quantities of an order line
-- from the order to the bill, and the closing of the file of a shipment.

-- 1. Prices keep their history ---------------------------------------------------------------------------------------------------------------------------
alter table ops.tariff_line add column valid_from date, add column valid_to date, add constraint tariff_line_days_check check (valid_to >= valid_from);
comment on column ops.tariff_line.valid_from is 'First day of these prices; empty: from the first day of the contract';
comment on column ops.tariff_line.valid_to is 'Last day of these prices, when others follow them. Shipments that arrived until then keep them.';
drop index ops.ux_tariff_line;
create unique index ux_tariff_line on ops.tariff_line (contract_id, svc_code, coalesce(port_code, ''), coalesce(container_size, '')) where valid_to is null;
create index ix_tariff_line_contract on ops.tariff_line (contract_id);
alter table ops.contract_price add column valid_from date, add column valid_to date, add column previous_id uuid references ops.contract_price (id), add constraint contract_price_days_check check (valid_to >= valid_from);
comment on column ops.contract_price.valid_from is 'First day of this price; empty: from the first day of the contract';
comment on column ops.contract_price.valid_to is 'Last day of this price; empty: until the last day of the contract';
comment on column ops.contract_price.previous_id is 'The price before this one. Costs that were worked out with it stay as they are.';
create index ix_contract_price_previous on ops.contract_price (previous_id) where previous_id is not null;

-- 2. Bills of service providers --------------------------------------------------------------------------------------------------------------------------
create table ops.service_bill (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  bill_no text not null check (length(trim(bill_no)) between 1 and 100),
  billed_on date not null,
  consignment_ref text not null,
  contract_id uuid not null references ops.contract (id),
  price_id uuid not null references ops.contract_price (id),
  charge_code text not null,
  amount numeric(18,2) not null check (amount > 0),
  currency text not null,
  expected numeric(18,2) check (expected >= 0),
  agreed numeric(18,2) check (agreed between 0 and amount),
  status text not null check (status in ('MATCHED', 'DIFFERS', 'DISPUTED', 'ACCEPTED', 'SETTLED', 'WITHDRAWN')),
  reason text check (length(reason) <= 2000),
  reference text check (length(reference) <= 200),
  charge_id bigint,
  prepared_by uuid default auth.uid(),
  decided_by uuid,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
comment on table ops.service_bill is '[Bills of service providers|Shipments|bill_no|amount,expected,agreed,status] What a line, port or forwarder billed for one consignment, beside what the price of the contract gives. A bill that differs is no cost before a second person accepted it or an amount was agreed.';
comment on column ops.service_bill.expected is 'What the contract gives on the day of the entry, less what was billed for the same price before; empty: it cannot be worked out';
create unique index ux_service_bill on ops.service_bill (tenant_id, contract_id, lower(trim(bill_no)), consignment_ref, price_id) where status <> 'WITHDRAWN';
create index ix_service_bill_price on ops.service_bill (price_id);
create index ix_service_bill_contract on ops.service_bill (contract_id);
create index ix_service_bill_consignment on ops.service_bill (tenant_id, consignment_ref);
create table ops.service_bill_event (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references core.organizations (organization_id),
  bill_id uuid not null references ops.service_bill (id),
  action text not null check (action in ('ENTERED', 'ACCEPT', 'DISPUTE', 'SETTLE', 'WITHDRAW')),
  amount numeric(18,2),
  reference text,
  note text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
comment on table ops.service_bill_event is '[Steps of bills|Shipments|action|amount,reference,note] What happened to a bill of a service provider, who did it and why. Never changed.';
create index ix_service_bill_event_bill on ops.service_bill_event (bill_id);
create index ix_service_bill_event_tenant on ops.service_bill_event (tenant_id);
create trigger trg_10_append_only before update or delete on ops.service_bill_event for each row execute function goods_services.guard_append_only();

-- 3. What the supplier confirmed -------------------------------------------------------------------------------------------------------------------------
create table ops.order_confirmation (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  po_line_id uuid not null references public.purchase_order_lines (id) on delete cascade,
  qty numeric(18,4) not null check (qty > 0),
  delivery_on date not null,
  reference text not null check (length(trim(reference)) between 1 and 200),
  note text check (length(note) <= 1000),
  withdrawn_at timestamptz,
  withdrawn_by uuid,
  withdrawn_why text check (length(withdrawn_why) <= 1000),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
comment on table ops.order_confirmation is '[Confirmations of suppliers|Orders|reference|qty,delivery_on] How much of an order line the supplier confirmed and for which day; several rows are a delivery schedule. A confirmation that no longer counts is withdrawn, never removed.';
create index ix_order_confirmation_line on ops.order_confirmation (po_line_id);
create index ix_order_confirmation_tenant on ops.order_confirmation (tenant_id);

-- 4. The file of a shipment ------------------------------------------------------------------------------------------------------------------------------
create table ops.shipment_file_event (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references core.organizations (organization_id),
  shipment_id uuid not null references public.shipments (id) on delete cascade,
  action text not null check (action in ('CLOSED', 'REOPENED')),
  note text check (length(note) <= 1000),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
comment on table ops.shipment_file_event is '[Files of shipments|Shipments|action|note] When the file of a shipment was closed and opened again. The last row is the state. It is closed only when nothing of the goods, customs, containers or bills is open.';
create index ix_shipment_file_event_shipment on ops.shipment_file_event (shipment_id, id);
create index ix_shipment_file_event_tenant on ops.shipment_file_event (tenant_id);

do $$
declare t text;
begin
  foreach t in array array['service_bill', 'service_bill_event', 'order_confirmation', 'shipment_file_event'] loop
    execute format('alter table ops.%I enable row level security', t);
    execute format('revoke all on ops.%I from public, anon, authenticated', t);
    execute format('grant select on ops.%I to authenticated', t);
    execute format('create policy tenant_read on ops.%I for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), ''{}''::uuid[])))', t);
    execute format('create policy "managers: read" on ops.%I as restrictive for select to authenticated using ((select public.fn_is_manager()))', t);
    if t like 'service_bill%' then execute format('create policy "modules of the person" on ops.%I as restrictive for select to authenticated using (not (select public.fn_my_module_off(''LCM'')))', t); end if;
    perform audit.fn_attach(format('ops.%I', t)::regclass, '{}');
  end loop;
end $$;

-- 5. The changed functions -------------------------------------------------------------------------------------------------------------------------------
-- the last arrival of goods that carry a cost of this price, or were billed with it; empty while there are none
create function cst.fn_price_used(p_tenant uuid, p_price uuid) returns date language sql stable set search_path = '' as $$
  select max(z.day) from (select h.consignment_ref as ref from goods_services.landed_charge h where h.organization_uid = core.tenant_org(p_tenant) and h.source = 'PRICE:' || p_price and h.reverses_id is null
        and not exists (select 1 from goods_services.landed_charge r where r.organization_uid = h.organization_uid and r.reverses_id = h.id)
      union select b.consignment_ref from ops.service_bill b where b.price_id = p_price and b.tenant_id = p_tenant and b.status <> 'WITHDRAWN') u
    cross join lateral (select min(l.received_on) as day from goods_services.lot l where l.organization_uid = core.tenant_org(p_tenant) and l.consignment_ref = u.ref) z
$$;
revoke all on function cst.fn_price_used(uuid, uuid) from public, anon, authenticated;
create function ops.fn_contract_used(p_contract uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from ops.shipment_cargo g where p_contract in (g.demurrage_contract_id, g.storage_contract_id)) or exists (select 1 from ops.contract_price p where p.contract_id = p_contract and cst.fn_price_used(p.tenant_id, p.id) is not null)
$$;
revoke all on function ops.fn_contract_used(uuid) from public, anon;
grant execute on function ops.fn_contract_used(uuid) to authenticated;

CREATE OR REPLACE FUNCTION ops.fn_tariff(p_contract uuid, p_svc text, p_port text, p_size text, p_day date)
 RETURNS TABLE(free_days integer, currency text, label text, basis text, steps jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select l.free_days, c.currency, concat_ws(' ', c.party_name, c.contract_no), l.basis,
    (select jsonb_agg(jsonb_build_object('from', p.from_day, 'price', p.per_day) order by p.from_day) from ops.tariff_step p where p.line_id = l.id)
  from ops.contract c join ops.tariff_line l on l.contract_id = c.id
  where c.id = p_contract and l.svc_code = p_svc and p_day >= c.valid_from and (c.valid_to is null or p_day <= c.valid_to)
    and (l.valid_from is null or p_day >= l.valid_from) and (l.valid_to is null or p_day <= l.valid_to)
    and (l.port_code is null or l.port_code = p_port) and (l.container_size is null or l.container_size = p_size)
  order by (l.port_code is not null) desc, (l.container_size is not null) desc limit 1
$function$;

CREATE OR REPLACE FUNCTION public.fn_contracts()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select coalesce(jsonb_agg(to_jsonb(c) - 'created_at' - 'updated_at' || jsonb_build_object(
      'may_change', public.fn_is_manager() and (public.is_platform_admin() or c.tenant_id is not null),
      'used', exists (select 1 from ops.shipment_cargo g where c.id in (g.demurrage_contract_id, g.storage_contract_id)),
      'versions', (select coalesce(jsonb_agg(jsonb_build_object('from', q.valid_from, 'until', q.valid_to, 'lines', q.n) order by q.valid_to desc), '[]') from (select l.valid_from, l.valid_to, count(*) n from ops.tariff_line l where l.contract_id = c.id and l.valid_to is not null group by 1, 2) q),
      'lines', (select coalesce(jsonb_agg(jsonb_build_object('svc', l.svc_code, 'port', l.port_code, 'size', l.container_size, 'basis', l.basis, 'free', l.free_days,
          'steps', (select coalesce(jsonb_agg(jsonb_build_object('from', p.from_day, 'price', p.per_day) order by p.from_day), '[]'::jsonb) from ops.tariff_step p where p.line_id = l.id))
          order by l.svc_code, l.port_code nulls first, l.container_size nulls first), '[]'::jsonb) from ops.tariff_line l where l.contract_id = c.id and l.valid_to is null))
    order by c.party_name, c.valid_from desc), '[]'::jsonb)
  from ops.contract c
$function$;

CREATE OR REPLACE FUNCTION public.fn_contract_save(p_id uuid, p_data jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v_id uuid; ten uuid; x jsonb; v_line uuid; v_free int; v_first int; o ops.contract; v_used boolean := false; v_from date := nullif(p_data ->> 'change_from', '')::date; v_new jsonb; v_old jsonb; v_lines jsonb := coalesce(p_data -> 'lines', '[]'::jsonb);
begin
  if not public.fn_is_manager() then raise exception 'Only a manager can change contracts' using errcode = '42501'; end if;
  if nullif(trim(p_data ->> 'party_name'), '') is null then raise exception 'Enter who the contract is with'; end if;
  if nullif(p_data ->> 'valid_from', '') is null then raise exception 'Enter the first day of the contract'; end if;
  if nullif(p_data ->> 'valid_to', '')::date < (p_data ->> 'valid_from')::date then raise exception 'The contract cannot end before it starts'; end if;
  if nullif(p_data ->> 'currency', '') is null then raise exception 'Choose the currency of the price'; end if;
  if p_id is null then
    ten := case when coalesce((p_data ->> 'published')::boolean, false) then null else public.current_tenant_id() end;
    if ten is null and not public.is_platform_admin() then raise exception 'Only a manager can change contracts' using errcode = '42501'; end if;
    insert into ops.contract (tenant_id, party_kind, party_name, contract_no, valid_from, valid_to, currency, note)
    values (ten, p_data ->> 'party_kind', trim(p_data ->> 'party_name'), nullif(trim(p_data ->> 'contract_no'), ''), (p_data ->> 'valid_from')::date,
      nullif(p_data ->> 'valid_to', '')::date, p_data ->> 'currency', nullif(trim(p_data ->> 'note'), ''))
    returning id into v_id;
  else
    select * into o from ops.contract c where c.id = p_id for update;
    v_used := exists (select 1 from ops.shipment_cargo g where p_id in (g.demurrage_contract_id, g.storage_contract_id));
    if (v_used or ops.fn_contract_used(p_id)) and o.currency is distinct from p_data ->> 'currency' then raise exception 'This contract is in use: its currency stays. Set its last day and add a new contract.'; end if;
    update ops.contract c set party_kind = p_data ->> 'party_kind', party_name = trim(p_data ->> 'party_name'), contract_no = nullif(trim(p_data ->> 'contract_no'), ''),
      valid_from = (p_data ->> 'valid_from')::date, valid_to = nullif(p_data ->> 'valid_to', '')::date, currency = p_data ->> 'currency',
      note = nullif(trim(p_data ->> 'note'), ''), updated_at = now()
    where c.id = p_id returning c.id, c.tenant_id into v_id, ten;
    if v_id is null then raise exception 'Contract not found'; end if;
    -- the same lines in one order, with numbers as numbers: only a real change makes a new version
    select coalesce(jsonb_agg(z.j order by z.j), '[]') into v_old from (select jsonb_build_array(l.svc_code, coalesce(l.port_code, ''), coalesce(l.container_size, ''), l.basis, l.free_days, (select coalesce(jsonb_agg(jsonb_build_array(s.from_day, trim_scale(s.per_day)) order by s.from_day), '[]') from ops.tariff_step s where s.line_id = l.id)) j
      from ops.tariff_line l where l.contract_id = v_id and l.valid_to is null) z;
    select coalesce(jsonb_agg(z.j order by z.j), '[]') into v_new from (select jsonb_build_array(e ->> 'svc', coalesce(e ->> 'port', ''), coalesce(e ->> 'size', ''), coalesce(nullif(e ->> 'basis', ''), 'CONTAINER'), nullif(e ->> 'free', '')::int, (select coalesce(jsonb_agg(jsonb_build_array((s ->> 'from')::int, trim_scale((s ->> 'price')::numeric)) order by (s ->> 'from')::int), '[]') from jsonb_array_elements(coalesce(e -> 'steps', '[]')) s)) j
      from jsonb_array_elements(v_lines) e) z;
    if v_old = v_new then return v_id; end if;
    if v_used then
      if v_from is null then raise exception 'Shipments use this contract. Enter from which day the new prices count.'; end if;
      if v_from <= coalesce((select max(coalesce(l.valid_from, o.valid_from)) from ops.tariff_line l where l.contract_id = v_id), o.valid_from) then raise exception 'New prices count from a day after the ones before them'; end if;
      update ops.tariff_line l set valid_to = v_from - 1 where l.contract_id = v_id and l.valid_to is null;
    else
      v_from := null;
      delete from ops.tariff_line l where l.contract_id = v_id;
    end if;
  end if;
  for x in select * from jsonb_array_elements(v_lines) loop
    v_free := nullif(x ->> 'free', '')::int;
    if v_free is null or v_free not between 0 and 365 then raise exception 'Free days must be between 0 and 365'; end if;
    select min((e ->> 'from')::int) into v_first from jsonb_array_elements(coalesce(x -> 'steps', '[]'::jsonb)) e;
    -- a day that is charged without a price would make the cost too low
    if v_first > v_free + 1 then raise exception 'The first price must begin on the day after the free days'; end if;
    if exists (select 1 from jsonb_array_elements(coalesce(x -> 'steps', '[]'::jsonb)) e group by e ->> 'from' having count(*) > 1) then raise exception 'Two prices begin on the same day'; end if;
    if exists (select 1 from ops.tariff_line l where l.contract_id = v_id and l.valid_to is null and l.svc_code = x ->> 'svc' and l.port_code is not distinct from nullif(x ->> 'port', '')
        and l.container_size is not distinct from nullif(x ->> 'size', '')) then raise exception 'Two lines are for the same service, port and container size'; end if;
    insert into ops.tariff_line (contract_id, tenant_id, svc_code, port_code, container_size, basis, free_days, valid_from)
    values (v_id, ten, x ->> 'svc', nullif(x ->> 'port', ''), nullif(x ->> 'size', ''), coalesce(nullif(x ->> 'basis', ''), 'CONTAINER'), v_free, case when v_used then v_from end) returning id into v_line;
    insert into ops.tariff_step (line_id, tenant_id, from_day, per_day)
    select v_line, ten, (e ->> 'from')::int, (e ->> 'price')::numeric from jsonb_array_elements(coalesce(x -> 'steps', '[]'::jsonb)) e;
  end loop;
  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION cst.fn_price_offers(p_tenant uuid, p_ref text)
 RETURNS TABLE(price_id uuid, charge_code text, contract text, basis text, price numeric, units numeric, amount numeric, currency text, running boolean, booked numeric, booked_stage text, charge_id bigint)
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
  select p.id, p.charge_code, concat_ws(' ', c.party_name, c.contract_no), p.basis, p.price, q.n, case when q.n = 0 then 0 else round(greatest(q.n * p.price, p.minimum), 2) end, case when p.basis = 'VALUE_PCT' then cst.fn_base_currency(o.org) else c.currency end,
    p.basis = 'CONTAINER_DAY' and exists (select 1 from box b where b.left_on is null), b.amount, b.stage, b.id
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

CREATE OR REPLACE FUNCTION public.fn_lcm_price_save(p jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_from date := nullif(p ->> 'valid_from', '')::date; v_to date := nullif(p ->> 'valid_to', '')::date; o ops.contract_price; v_used date; v_t uuid := cst.fn_lcm_tenant(); v_co text := core.tenant_org(v_t); v_id uuid := nullif(p ->> 'id', '')::uuid; k ops.contract; v_basis text := p ->> 'basis'; v_price numeric := nullif(p ->> 'price', '')::numeric; v_min numeric := nullif(p ->> 'minimum', '')::numeric; v_port text := nullif(upper(trim(p ->> 'port_code')), ''); v_role text := coalesce(nullif(p ->> 'port_role', ''), 'POD');
  v_free int := case when p ->> 'basis' = 'CONTAINER_DAY' then nullif(p ->> 'free_days', '')::int end; v_feet int := case when p ->> 'basis' in ('CONTAINER', 'CONTAINER_DAY') then goods_services.fn_feet(p ->> 'feet') end;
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
  if v_to < v_from then raise exception 'The price cannot end before it starts'; end if;
  if v_id is not null then
    select * into o from ops.contract_price x where x.id = v_id and x.tenant_id = v_t for update;
    if o.id is null then raise exception 'Price not found'; end if;
    v_used := cst.fn_price_used(v_t, o.id);
    if v_used is not null then
      -- costs stand on this price: only its last day changes, anything else is a new price from a later day
      if (o.contract_id, o.charge_code, o.basis, o.price, o.minimum, o.port_code, o.port_role, o.feet, o.free_days) is not distinct from (k.id, p ->> 'charge_code', v_basis, v_price, v_min, v_port, v_role, v_feet, v_free) then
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
    insert into ops.contract_price (tenant_id, contract_id, charge_code, basis, price, minimum, port_code, port_role, feet, free_days, valid_from, valid_to, previous_id) values (v_t, k.id, p ->> 'charge_code', v_basis, v_price, v_min, v_port, v_role, v_feet, v_free, v_from, v_to, o.id) returning id into v_id;
  else
    update ops.contract_price set contract_id = k.id, charge_code = p ->> 'charge_code', basis = v_basis, price = v_price, minimum = v_min, port_code = v_port, port_role = v_role, feet = v_feet, free_days = v_free, valid_from = v_from, valid_to = v_to, updated_at = now() where id = v_id and tenant_id = v_t;
    if not found then raise exception 'Price not found'; end if;
  end if;
  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION public.fn_lcm_price_delete(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := cst.fn_lcm_tenant();
begin
  perform public.fn_need_module('LCM');
  if cst.fn_price_used(v_t, p_id) is not null or exists (select 1 from ops.service_bill b where b.price_id = p_id and b.tenant_id = v_t) or exists (select 1 from ops.contract_price n where n.previous_id = p_id) then raise exception 'Costs were worked out with this price. Set its last day instead.'; end if;
  delete from ops.contract_price x where x.id = p_id and x.tenant_id = v_t;
  if not found then raise exception 'Price not found'; end if;
end $function$;

CREATE OR REPLACE FUNCTION public.fn_lcm_home()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := public.current_tenant_id(); v_co text;
begin
  perform public.fn_need_module('LCM');
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not public.fn_is_manager() then raise exception 'This page is for the Logistics Manager and admins.' using errcode = '42501'; end if;
  v_co := core.tenant_org(v_t);
  return jsonb_build_object('on', public.fn_module_on(v_t, 'LCM'), 'currency', cst.fn_base_currency(v_co),
    'types', coalesce((select jsonb_agg(jsonb_build_object('charge_code', t.charge_code, 'name', coalesce(t.name_en, t.name_ar), 'basis', t.basis, 'treatment', t.treatment, 'volumetric', t.volumetric_kg_per_m3, 'mix', t.mix, 'effective_from', t.effective_from, 'effective_to', t.effective_to, 'service', t.service_code, 'service_name', (select g.description from goods_services.goods_services g where g.organization_uid = v_co and g.item_code = t.service_code),
        'used', exists (select 1 from goods_services.landed_charge c where c.organization_uid = v_co and c.charge_code = t.charge_code)) order by t.charge_code, t.effective_from)
      from goods_services.charge_type t where t.organization_uid = v_co and t.behaviour = 'APPORTIONED'), '[]'),
    'services', coalesce((select jsonb_agg(jsonb_build_object('code', g.item_code, 'name', g.description) order by g.item_code)
      from goods_services.goods_services g where g.organization_uid = v_co and g.is_service and g.status <> 'OBSOLETE'), '[]'),
    'consignments', coalesce((select jsonb_agg(to_jsonb(c) order by c.received_on desc, c.consignment)
      from (select z.consignment_ref as consignment, max(z.received_on) as received_on, count(*) as lots, round(sum(z.invoice_value * z.fx_rate), 2) as goods, bool_or(z.invoice_value is null) as no_value,
          (select count(*) from goods_services.landed_charge h where h.organization_uid = v_co and h.consignment_ref = z.consignment_ref and h.reverses_id is null
            and not exists (select 1 from goods_services.landed_charge b where b.organization_uid = v_co and b.reverses_id = h.id)) as charges
        from goods_services.lot z where z.organization_uid = v_co and z.consignment_ref is not null and z.lot_source <> 'PRODUCTION' group by z.consignment_ref order by max(z.received_on) desc limit 200) c), '[]'),
    'contracts', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', concat_ws(' ', c.party_name, c.contract_no), 'currency', c.currency, 'valid_to', c.valid_to) order by c.party_name, c.valid_from desc) from ops.contract c where c.tenant_id = v_t or c.tenant_id is null), '[]'),
    'prices', coalesce((select jsonb_agg(to_jsonb(x) - 'tenant_id' - 'updated_at' || jsonb_build_object('used', cst.fn_price_used(v_t, x.id), 'contract', concat_ws(' ', c.party_name, c.contract_no), 'currency', case when x.basis <> 'VALUE_PCT' then c.currency end) order by x.charge_code, c.party_name, c.contract_no, x.basis, x.feet, x.port_code, x.valid_from nulls first, x.id) from ops.contract_price x join ops.contract c on c.id = x.contract_id where x.tenant_id = v_t), '[]'),
    'shipments', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'reference', s.reference, 'units', s.units) order by s.created_at desc)
      from (select x.id, x.reference, x.created_at, (select count(*) from ops.consignment_unit u where u.shipment_id = x.id and u.unit_type = 'CONTAINER') as units
        from public.shipments x join public.modules m on m.id = x.module_id and m.direction::text = 'INBOUND' and m.scope::text <> 'LOCAL' where x.tenant_id = v_t order by x.created_at desc limit 200) s), '[]'));
end $function$;

alter table goods_services.landed_charge drop constraint landed_charge_source_check, add constraint landed_charge_source_check check (source ~ '^(DAYS|PRICE|BILL):[0-9a-f-]{36}$');
-- 6. Bills -----------------------------------------------------------------------------------------------------------------------------------------------
create function ops.fn_bill_book(p_bill uuid, p_amount numeric) returns void language plpgsql security definer set search_path = '' as $$
declare b ops.service_bill; v_id bigint;
begin
  if p_amount = 0 then return; end if;
  select * into b from ops.service_bill x where x.id = p_bill;
  v_id := goods_services.fn_lcm_add(core.tenant_org(b.tenant_id), jsonb_build_object('consignment', b.consignment_ref, 'charge_code', b.charge_code, 'stage', 'ACTUAL', 'amount', p_amount, 'currency', b.currency, 'charge_date', b.billed_on,
    'invoice_ref', b.bill_no, 'note', (select concat_ws(' ', c.party_name, c.contract_no) from ops.contract c where c.id = b.contract_id)), 'BILL:' || b.id);
  update ops.service_bill set charge_id = v_id where id = b.id;
end $$;
revoke all on function ops.fn_bill_book(uuid, numeric) from public, anon, authenticated;

create function public.fn_bill_save(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_t uuid; n record; c ops.contract_price; v_amount numeric := round(nullif(p ->> 'amount', '')::numeric, 2); v_day date := nullif(p ->> 'billed_on', '')::date; v_no text := nullif(trim(p ->> 'bill_no'), ''); v_note text := nullif(trim(p ->> 'note'), ''); v_expected numeric; v_id uuid; v_ref text := p ->> 'consignment'; v_status text;
begin
  perform public.fn_need_module('LCM');
  v_t := cst.fn_lcm_tenant();
  if v_no is null then raise exception 'Enter the number of the bill'; end if;
  if v_day is null then raise exception 'Enter the day of the bill'; end if;
  if v_day > current_date then raise exception 'The day of the bill lies in the future'; end if;
  if coalesce(v_amount, 0) <= 0 then raise exception 'Enter an amount above 0'; end if;
  select * into n from cst.fn_price_offers(v_t, v_ref) f where f.price_id = nullif(p ->> 'price_id', '')::uuid;
  if n.price_id is null then raise exception 'Price not found'; end if;
  select * into c from ops.contract_price x where x.id = n.price_id;
  if exists (select 1 from ops.service_bill b where b.tenant_id = v_t and b.contract_id = c.contract_id and lower(trim(b.bill_no)) = lower(v_no) and b.consignment_ref = v_ref and b.price_id = c.id and b.status <> 'WITHDRAWN') then raise exception 'This bill is entered already'; end if;
  -- what was billed for the same price before is taken off: a second bill for the same work is seen
  v_expected := case when n.amount is not null then greatest(0, round(n.amount, 2) - coalesce((select sum(coalesce(b.agreed, b.amount)) from ops.service_bill b where b.tenant_id = v_t and b.price_id = c.id and b.consignment_ref = v_ref and b.status <> 'WITHDRAWN'), 0)) end;
  v_status := case when v_expected = v_amount then 'MATCHED' else 'DIFFERS' end;
  insert into ops.service_bill (tenant_id, bill_no, billed_on, consignment_ref, contract_id, price_id, charge_code, amount, currency, expected, status, reason)
    values (v_t, v_no, v_day, v_ref, c.contract_id, c.id, c.charge_code, v_amount, n.currency, v_expected, v_status, v_note) returning id into v_id;
  insert into ops.service_bill_event (tenant_id, bill_id, action, amount, note) values (v_t, v_id, 'ENTERED', v_amount, v_note);
  if v_status = 'MATCHED' then perform ops.fn_bill_book(v_id, v_amount); end if;
  return v_id;
end $$;

create function public.fn_bill_step(p_id uuid, p_action text, p jsonb default '{}') returns void language plpgsql security definer set search_path = '' as $$
declare v_t uuid; b ops.service_bill; v_note text := nullif(trim(p ->> 'note'), ''); v_ref text := nullif(trim(p ->> 'reference'), ''); v_agreed numeric := case when p_action = 'SETTLE' then round(nullif(p ->> 'agreed', '')::numeric, 2) end; v_fits boolean;
begin
  perform public.fn_need_module('LCM');
  v_t := cst.fn_lcm_tenant();
  select * into b from ops.service_bill x where x.id = p_id and x.tenant_id = v_t for update;
  if b.id is null then raise exception 'Bill not found'; end if;
  if v_note is null then raise exception 'Enter the reason'; end if;
  v_fits := case p_action when 'ACCEPT' then b.status in ('DIFFERS', 'DISPUTED') when 'DISPUTE' then b.status = 'DIFFERS' when 'SETTLE' then b.status = 'DISPUTED' when 'WITHDRAW' then b.status <> 'WITHDRAWN' else false end;
  if not v_fits then raise exception 'This step does not fit the bill as it is now'; end if;
  if p_action in ('ACCEPT', 'SETTLE') then perform cst.fn_two_people(v_t, b.prepared_by); end if;
  if p_action = 'SETTLE' then
    if v_ref is null then raise exception 'Enter the number of the paper'; end if;
    if v_agreed is null or v_agreed < 0 or v_agreed > b.amount then raise exception 'The agreed amount lies between 0 and the amount of the bill'; end if;
  end if;
  if p_action = 'WITHDRAW' and b.charge_id is not null and not exists (select 1 from goods_services.landed_charge r where r.organization_uid = core.tenant_org(v_t) and r.reverses_id = b.charge_id) then
    perform goods_services.fn_lcm_undo(core.tenant_org(v_t), b.charge_id, v_note);
  end if;
  update ops.service_bill set status = case p_action when 'ACCEPT' then 'ACCEPTED' when 'DISPUTE' then 'DISPUTED' when 'SETTLE' then 'SETTLED' else 'WITHDRAWN' end, agreed = coalesce(v_agreed, agreed),
    reason = v_note, reference = coalesce(v_ref, reference), decided_by = auth.uid(), decided_at = now() where id = b.id;
  insert into ops.service_bill_event (tenant_id, bill_id, action, amount, reference, note) values (v_t, b.id, p_action, coalesce(v_agreed, b.agreed, b.amount), v_ref, v_note);
  if p_action in ('ACCEPT', 'SETTLE') then perform ops.fn_bill_book(b.id, coalesce(v_agreed, b.amount)); end if;
end $$;

create function public.fn_bills() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_t uuid := public.current_tenant_id();
begin
  perform public.fn_need_module('LCM');
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not public.fn_is_manager() then raise exception 'This page is for the Logistics Manager and admins.' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'bill_no', b.bill_no, 'billed_on', b.billed_on, 'consignment', b.consignment_ref, 'contract', concat_ws(' ', c.party_name, c.contract_no), 'charge_code', b.charge_code, 'amount', b.amount, 'currency', b.currency,
      'expected', b.expected, 'agreed', b.agreed, 'status', b.status, 'reason', b.reason, 'reference', b.reference, 'mine', b.prepared_by is not distinct from auth.uid(),
      'events', (select jsonb_agg(jsonb_build_object('id', e.id, 'action', e.action, 'amount', e.amount, 'reference', e.reference, 'note', e.note, 'day', e.created_at::date, 'by', (select u.full_name from public.users u where u.id = e.created_by)) order by e.id desc) from ops.service_bill_event e where e.bill_id = b.id))
      order by b.status in ('DIFFERS', 'DISPUTED') desc, b.billed_on desc, b.created_at desc)
    from (select * from ops.service_bill x where x.tenant_id = v_t order by x.status in ('DIFFERS', 'DISPUTED') desc, x.billed_on desc, x.created_at desc limit 500) b join ops.contract c on c.id = b.contract_id), '[]');
end $$;

-- 7. An order line from the order to the bill ------------------------------------------------------------------------------------------------------------
-- a quantity in the unit of the order line; empty when nobody has said how the units compare
create function ops.fn_in_unit(p_org text, p_item text, p_qty numeric, p_from text, p_to text) returns numeric language plpgsql stable set search_path = '' as $$
begin
  if p_qty is null or p_from is null then return null; end if;
  return goods_services.convert_qty(p_org, p_item, p_qty, p_from, p_to);
exception when raise_exception then return null;
end $$;

create function ops.fn_order_rows(p_order uuid)
returns table (line_id uuid, ordered numeric, confirmed numeric, next_delivery date, shipped numeric, arrived numeric, received numeric, rejected numeric, billed numeric, shared boolean, unit_unknown boolean)
language sql stable set search_path = '' as $$
  with l as (select x.id, x.item_code, x.qty, x.uom, o.tenant_id as t, core.tenant_org(o.tenant_id) as org from public.purchase_order_lines x join public.purchase_orders o on o.id = x.order_id where o.id = p_order),
    -- the shipments of each line. Goods of several order lines that came in one shipment under one code cannot be told apart
    s as (select l.id as line_id, x.shipment_id, sum(x.quantity) as qty, (select count(distinct y.po_line_id) > 1 from ops.shipment_line y join public.purchase_order_lines k on k.id = y.po_line_id where y.shipment_id = x.shipment_id and k.item_code = l.item_code) as shared
      from l join ops.shipment_line x on x.po_line_id = l.id join public.shipments h on h.id = x.shipment_id and h.status <> 'CANCELLED' group by l.id, l.item_code, x.shipment_id),
    z as (select l.id, s.shipment_id, s.shared, ops.fn_in_unit(l.org, l.item_code, b.qty, g.base_uom, l.uom) as qty,
        (select sum(ops.fn_in_unit(l.org, l.item_code, r.rejected_qty, g.base_uom, l.uom)) from cst.quality_rejection r where r.tenant_id = l.t and r.item_code = b.item_code and r.lot_no = b.lot_no and r.final_on is not null) as bad
      from l join s on s.line_id = l.id join cst.declaration d on d.shipment_id = s.shipment_id and d.tenant_id = l.t join cst.declaration_line y on y.declaration_id = d.id and y.item_code = l.item_code
      join goods_services.lot b on b.organization_uid = l.org and b.declaration_line_id = y.id and b.item_code = l.item_code and b.lot_source <> 'PRODUCTION' join goods_services.goods_services g on g.organization_uid = l.org and g.item_code = l.item_code),
    r as (select l.id, coalesce(bool_or(z.shared), false) as shared, coalesce(bool_or(z.id is not null and z.qty is null), false) as unknown, coalesce(sum(z.qty), 0) as qty, coalesce(sum(z.bad), 0) as bad from l left join z on z.id = l.id group by l.id)
  select l.id, l.qty, coalesce(c.qty, 0), c.next_on, coalesce((select sum(s.qty) from s where s.line_id = l.id), 0),
    -- on the shipments of which goods were received
    coalesce((select sum(s.qty) from s where s.line_id = l.id and s.shipment_id in (select z.shipment_id from z where z.id = l.id)), 0), case when not r.shared and not r.unknown then r.qty end, case when not r.shared and not r.unknown then r.bad end,
    (select case when count(q.n) = count(*) then coalesce(sum(q.n), 0) end from (select ops.fn_in_unit(l.org, l.item_code, i.quantity, coalesce(i.uom, l.uom), l.uom) as n from ops.commercial_invoice_line i join ops.commercial_invoice v on v.id = i.invoice_id and v.direction = 'PURCHASE'
      -- an invoice of this order that names no line: its goods tell the line, when only one line has them
      where i.purchase_order_line_id = l.id or (i.purchase_order_line_id is null and v.purchase_order_id = p_order and i.item_code = l.item_code and (select count(*) = 1 from l m where m.item_code = l.item_code))) q), r.shared, r.unknown
  from l join r on r.id = l.id left join lateral (select sum(k.qty) as qty, min(k.delivery_on) filter (where k.delivery_on >= current_date) as next_on from ops.order_confirmation k where k.po_line_id = l.id and k.withdrawn_at is null) c on true
$$;

create function public.fn_order_progress(p_order uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare o public.purchase_orders;
begin
  select * into o from public.purchase_orders x where x.id = p_order;
  if o.id is null or not public.fn_can_edit_orders('PO', o.tenant_id) then raise exception 'Order not found'; end if;
  return jsonb_build_object('order_no', o.order_no, 'open', o.status::text <> 'cancelled',
    'lines', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'line_no', l.line_no, 'item_code', l.item_code, 'description', coalesce(l.description_en, l.description_ar), 'uom', l.uom) || (to_jsonb(r) - 'line_id')
        || jsonb_build_object('to_ship', greatest(0, r.ordered - r.shipped), 'on_the_way', r.shipped - r.arrived, 'short', greatest(0, r.arrived - r.received), 'billed_too_much', greatest(0, r.billed - r.ordered),
          'confirmations', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'qty', c.qty, 'delivery_on', c.delivery_on, 'reference', c.reference, 'note', c.note, 'withdrawn', c.withdrawn_why) order by c.delivery_on, c.created_at) from ops.order_confirmation c where c.po_line_id = l.id), '[]'),
          'shipments', coalesce((select jsonb_agg(jsonb_build_object('id', h.id, 'reference', h.reference, 'status', h.status, 'qty', x.qty) order by h.created_at) from (select y.shipment_id, sum(y.quantity) as qty from ops.shipment_line y where y.po_line_id = l.id group by 1) x join public.shipments h on h.id = x.shipment_id), '[]')) order by l.line_no)
      from ops.fn_order_rows(o.id) r join public.purchase_order_lines l on l.id = r.line_id), '[]'),
    'shipments', coalesce((select jsonb_agg(jsonb_build_object('id', h.id, 'reference', h.reference) order by h.created_at desc) from (select x.id, x.reference, x.created_at from public.shipments x join public.modules m on m.id = x.module_id and m.direction::text = 'INBOUND' where x.tenant_id = o.tenant_id and x.status not in ('CANCELLED', 'COMPLETED') order by x.created_at desc limit 200) h), '[]'));
end $$;

create function public.fn_order_confirm(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare l public.purchase_order_lines; v_qty numeric := nullif(p ->> 'qty', '')::numeric; v_day date := nullif(p ->> 'delivery_on', '')::date; v_ref text := nullif(trim(p ->> 'reference'), ''); v_note text := nullif(trim(p ->> 'note'), ''); v_id uuid; v_left numeric; c ops.order_confirmation;
begin
  if nullif(p ->> 'withdraw', '') is not null then
    select * into c from ops.order_confirmation x where x.id = (p ->> 'withdraw')::uuid for update;
    if c.id is null or not public.fn_can_edit_orders('PO', c.tenant_id) then raise exception 'Confirmation not found'; end if;
    if c.withdrawn_at is not null then raise exception 'This confirmation was withdrawn already'; end if;
    if v_note is null then raise exception 'Enter the reason'; end if;
    update ops.order_confirmation set withdrawn_at = now(), withdrawn_by = auth.uid(), withdrawn_why = v_note where id = c.id;
    return c.id;
  end if;
  select * into l from public.purchase_order_lines x where x.id = nullif(p ->> 'line_id', '')::uuid for update;
  if l.id is null or not public.fn_can_edit_orders('PO', l.tenant_id) then raise exception 'Order line not found'; end if;
  if exists (select 1 from public.purchase_orders o where o.id = l.order_id and o.status::text = 'cancelled') then raise exception 'This order is cancelled'; end if;
  if coalesce(v_qty, 0) <= 0 then raise exception 'Enter a quantity above 0'; end if;
  if v_day is null then raise exception 'Enter the day of delivery'; end if;
  if v_ref is null then raise exception 'Enter the number of the paper'; end if;
  v_left := l.qty - coalesce((select sum(x.qty) from ops.order_confirmation x where x.po_line_id = l.id and x.withdrawn_at is null), 0);
  if v_qty > v_left then raise exception 'Only % of this line are left to confirm', trim_scale(v_left); end if;
  insert into ops.order_confirmation (tenant_id, po_line_id, qty, delivery_on, reference, note) values (l.tenant_id, l.id, v_qty, v_day, v_ref, v_note) returning id into v_id;
  return v_id;
end $$;

create function ops.fn_file_closed(p_shipment uuid) returns boolean language sql stable set search_path = '' as $$
  select coalesce((select e.action = 'CLOSED' from ops.shipment_file_event e where e.shipment_id = p_shipment order by e.id desc limit 1), false)
$$;

-- Lines that leave an order: all that are not among p_lines. Goods that are on a shipment or were confirmed cannot leave it
create function ops.fn_order_lines_leave(p_order uuid, p_lines jsonb) returns void language plpgsql set search_path = '' as $$
declare v_line integer;
begin
  perform 1 from public.purchase_order_lines l where l.order_id = p_order order by l.id for update;
  select min(l.line_no) into v_line from public.purchase_order_lines l where l.order_id = p_order and not exists (select 1 from jsonb_array_elements(p_lines) e where e ->> 'line_no' = l.line_no::text)
    and (exists (select 1 from ops.shipment_line x join public.shipments h on h.id = x.shipment_id and h.status <> 'CANCELLED' where x.po_line_id = l.id) or exists (select 1 from ops.order_confirmation c where c.po_line_id = l.id and c.withdrawn_at is null));
  if v_line is not null then raise exception 'Line % is on a shipment or confirmed by the supplier. Take it off there first.', v_line; end if;
  -- what a cancelled shipment still names goes with the line
  delete from ops.shipment_line x using public.purchase_order_lines l where l.order_id = p_order and x.po_line_id = l.id and jsonb_array_length(p_lines) > 0 and not exists (select 1 from jsonb_array_elements(p_lines) e where e ->> 'line_no' = l.line_no::text);
end $$;
revoke all on function ops.fn_order_lines_leave(uuid, jsonb) from public, anon, authenticated;
create function ops.trg_order_line_in_use() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_on numeric;
begin
  select greatest(coalesce((select sum(x.quantity) from ops.shipment_line x join public.shipments h on h.id = x.shipment_id and h.status <> 'CANCELLED' where x.po_line_id = new.id), 0),
    coalesce((select sum(c.qty) from ops.order_confirmation c where c.po_line_id = new.id and c.withdrawn_at is null), 0)) into v_on;
  if v_on = 0 then return new; end if;
  if new.qty < v_on then raise exception 'Line %: % are on shipments or confirmed by the supplier already', new.line_no, trim_scale(v_on); end if;
  if (upper(btrim(new.item_code)), new.uom) is distinct from (upper(btrim(old.item_code)), old.uom) then raise exception 'Line % is on a shipment or confirmed by the supplier: its code and unit stay', new.line_no; end if;
  return new;
end $$;
revoke all on function ops.trg_order_line_in_use() from public, anon, authenticated;
create trigger trg_90_in_use before update of qty, item_code, uom on public.purchase_order_lines for each row when (old.qty is distinct from new.qty or old.item_code is distinct from new.item_code or old.uom is distinct from new.uom) execute function ops.trg_order_line_in_use();
CREATE OR REPLACE FUNCTION public.fn_save_orders(p_kind text, p_orders jsonb, p_company uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_company uuid := coalesce(p_company, current_tenant_id());
  o jsonb; ln jsonb; v_id uuid; v_sh uuid; v_req jsonb; v_out jsonb := '[]'::jsonb; v_skip jsonb := '[]'::jsonb; v_no text; i int := 0;
  v_ht text := case p_kind when 'PO' then 'purchase_orders' when 'SO' then 'sales_orders' end;
  v_lt text := case p_kind when 'PO' then 'purchase_order_lines' when 'SO' then 'sales_order_lines' end;
  v_dup uuid; v_n int; v_inc text; v_mode text;
  v_extra jsonb; v_old jsonb; v_lx jsonb; v_entry text; v_src boolean; v_twice text;
begin
  if v_ht is null then raise exception 'Unknown order type %', p_kind; end if;
  if v_company is null then raise exception 'Choose an organization first'; end if;
  if not fn_can_edit_orders(p_kind, v_company) then
    raise exception '%', case p_kind when 'PO' then 'Only Purchasing and the Logistics Manager can create purchase orders' else 'Only Sales and the Logistics Manager can create sales orders' end;
  end if;
  if jsonb_typeof(p_orders) <> 'array' or jsonb_array_length(p_orders) = 0 then raise exception 'Nothing to save'; end if;
  v_entry := public.fn_order_entry_mode_of(v_company, p_kind);

  for o in select * from jsonb_array_elements(p_orders) loop
    i := i + 1;
    v_no := btrim(coalesce(o->>'order_no',''));
    v_mode := coalesce(o->>'on_existing', 'error');
    v_src := (o ? 'on_existing') or coalesce(o->>'via','') = 'source';
    if v_src and v_entry = 'MANUAL' then
      raise exception '%', case p_kind when 'PO' then 'This organization enters purchase orders by hand only. The Logistics Manager can change this in Settings.' else 'This organization enters sales orders by hand only. The Logistics Manager can change this in Settings.' end;
    elsif not v_src and v_entry = 'SOURCE' then
      raise exception '%', case p_kind when 'PO' then 'This organization reads purchase orders from a source only. The Logistics Manager can change this in Settings.' else 'This organization reads sales orders from a source only. The Logistics Manager can change this in Settings.' end;
    end if;
    -- company-specific columns: only sent by the order editor; imports leave them as they are
    v_extra := case when jsonb_typeof(o->'extra') = 'object' then o->'extra' end;
    if v_no = '' then raise exception 'Order %: the order number is required', i; end if;
    if coalesce(o->>'order_date','') = '' then raise exception 'Order %: the order date is required', v_no; end if;
    v_inc := nullif(upper(btrim(coalesce(o->>'incoterm',''))), '');
    if v_inc is not null and not exists (select 1 from public.fn_master_incoterms() mi where mi.code = v_inc) then raise exception 'Order %: unknown Incoterm "%"', v_no, o->>'incoterm'; end if;

    v_sh := nullif(o->>'stakeholder_id','')::uuid;
    if v_sh is null and coalesce(btrim(o->>'partner_key'),'') <> '' then v_sh := fn_partner_stakeholder(o->>'partner_key', v_company); end if;
    if v_sh is null then
      if o->'stakeholder' is null or jsonb_typeof(o->'stakeholder') <> 'object' then raise exception 'Order %: choose an external organization', v_no; end if;
      v_req := fn_request_stakeholder(o->'stakeholder'->>'name', o->'stakeholder'->>'tax_id', coalesce(o->'stakeholder'->>'country','EG'),
                 coalesce(o->'stakeholder'->>'category', case p_kind when 'PO' then 'VENDOR' else 'CUSTOMER' end), null, null, v_company);
      v_sh := (v_req->>'id')::uuid;
    elsif not exists (select 1 from tenant_stakeholders where tenant_id = v_company and stakeholder_id = v_sh) then
      raise exception 'Order %: that external organization is not linked to your organization', v_no;
    end if;

    if jsonb_typeof(o->'lines') <> 'array' or jsonb_array_length(o->'lines') = 0 then raise exception 'Order %: add at least one goods/service', v_no; end if;

    v_id := nullif(o->>'id','')::uuid;
    execute format('select id from public.%I where tenant_id = $1 and stakeholder_id = $2 and upper(btrim(order_no)) = upper($3) and ($4::uuid is null or id <> $4)', v_ht)
      into v_dup using v_company, v_sh, v_no, v_id;
    if v_dup is not null then
      if v_mode = 'skip' then v_skip := v_skip || jsonb_build_object('order_no', v_no); continue;
      elsif v_mode = 'update' and v_id is null then v_id := v_dup;
      else raise exception 'Order %: this external organization already has an order with that number', v_no; end if;
    end if;

    v_old := '{}'::jsonb;
    if v_id is null then
      execute format('insert into public.%I (tenant_id, stakeholder_id, order_no, order_date, incoterm, currency, notes, created_by, extra, entry_source) values ($1,$2,$3,$4,$5,$6,$7,auth.uid(),$8,$9) returning id', v_ht)
        into v_id using v_company, v_sh, v_no, (o->>'order_date')::date, v_inc, nullif(upper(btrim(o->>'currency')),''), nullif(btrim(o->>'notes'),''), coalesce(v_extra, '{}'::jsonb), case when v_src then 'SOURCE' else 'MANUAL' end;
    else
      execute format('update public.%I set stakeholder_id=$2, order_no=$3, order_date=$4, incoterm=$5, currency=$6, notes=coalesce($7, notes), extra=coalesce($9, extra), updated_by=auth.uid() where id=$1 and tenant_id=$8 and status <> ''cancelled''', v_ht)
        using v_id, v_sh, v_no, (o->>'order_date')::date, v_inc, nullif(upper(btrim(o->>'currency')),''), nullif(btrim(o->>'notes'),''), v_company, v_extra;
      get diagnostics v_n = row_count;
      if v_n = 0 then
        if v_mode = 'update' then v_skip := v_skip || jsonb_build_object('order_no', v_no, 'reason', 'cancelled'); continue; end if;
        raise exception 'Order %: not found or cancelled', v_no;
      end if;
      -- keep each line's company columns when the lines are rewritten
      execute format('select coalesce(jsonb_object_agg(line_no::text, extra), ''{}''::jsonb) from public.%I where order_id = $1', v_lt) into v_old using v_id;
      -- a line stays the same record: its confirmations, shipments and invoices hang on it. Only a line that was taken out goes
      if p_kind = 'PO' then perform ops.fn_order_lines_leave(v_id, o -> 'lines'); end if;
      execute format('delete from public.%I x where x.order_id = $1 and not exists (select 1 from jsonb_array_elements($2) e where e ->> ''line_no'' = x.line_no::text)', v_lt) using v_id, o -> 'lines';
    end if;

    select e ->> 'line_no' into v_twice from jsonb_array_elements(o->'lines') e group by 1 having count(*) > 1 limit 1;
    if v_twice is not null then raise exception 'Order % line %: that line number is used twice', v_no, v_twice; end if;
    for ln in select * from jsonb_array_elements(o->'lines') loop
      if not exists (select 1 from public.fn_master_uoms() mu where mu.code = upper(btrim(coalesce(ln->>'uom','')))) then
        raise exception 'Order % line %: unknown UOM "%"', v_no, ln->>'line_no', ln->>'uom';
      end if;
      v_lx := case when jsonb_typeof(ln->'extra') = 'object' then ln->'extra' else coalesce(v_old->(ln->>'line_no'), '{}'::jsonb) end;
      begin
        execute format('insert into public.%I (order_id, tenant_id, line_no, item_code, description_ar, description_en, uom, qty, hs_code, unit_price, line_key, extra) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'''',$11)
            on conflict (order_id, line_no) do update set item_code = excluded.item_code, description_ar = excluded.description_ar, description_en = excluded.description_en, uom = excluded.uom, qty = excluded.qty, hs_code = excluded.hs_code, unit_price = excluded.unit_price, extra = excluded.extra', v_lt)
          using v_id, v_company, (ln->>'line_no')::int, btrim(ln->>'item_code'), nullif(btrim(ln->>'description_ar'),''), nullif(btrim(ln->>'description_en'),''),
                upper(btrim(ln->>'uom')), (ln->>'qty')::numeric, nullif(btrim(ln->>'hs_code'),''), (ln->>'unit_price')::numeric, v_lx;
      exception
        when unique_violation then raise exception 'Order % line %: that line number is used twice', v_no, ln->>'line_no';
        when check_violation then raise exception 'Order % line %: needs a goods/service code, a description (Arabic or English), a quantity above 0 and a price of 0 or more', v_no, ln->>'line_no';
        when invalid_text_representation then raise exception 'Order % line %: line number, quantity and unit price must be numbers', v_no, ln->>'line_no';
        when not_null_violation then raise exception 'Order % line %: line number, goods/service code, UOM, quantity and unit price are required', v_no, ln->>'line_no';
      end;
    end loop;
    v_out := v_out || jsonb_build_object('id', v_id, 'order_no', v_no);
  end loop;
  return jsonb_build_object('saved', v_out, 'skipped', v_skip);
end $function$;

CREATE OR REPLACE FUNCTION public.fn_set_order_cancelled(p_kind text, p_id uuid, p_cancel boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_ht text := case p_kind when 'PO' then 'purchase_orders' when 'SO' then 'sales_orders' end; v_company uuid;
begin
  if v_ht is null then raise exception 'Unknown order type'; end if;
  execute format('select tenant_id from public.%I where id = $1', v_ht) into v_company using p_id;
  if v_company is null then raise exception 'Order not found'; end if;
  if not fn_can_edit_orders(p_kind, v_company) then raise exception 'You cannot change this order'; end if;
  if p_kind = 'PO' and p_cancel then perform ops.fn_order_lines_leave(p_id, '[]'); end if;
  execute format('update public.%I set status = $2, updated_by = auth.uid() where id = $1', v_ht) using p_id, case when p_cancel then 'cancelled' else 'open' end;
end $function$;

-- How much of an order line goes with a shipment; 0 takes it off again
create function public.fn_order_ship(p_line uuid, p_shipment uuid, p_qty numeric) returns void language plpgsql security definer set search_path = '' as $$
declare l public.purchase_order_lines; v_left numeric; s public.shipments;
begin
  select * into l from public.purchase_order_lines x where x.id = p_line for update;
  if l.id is null or not public.fn_can_edit_orders('PO', l.tenant_id) then raise exception 'Order line not found'; end if;
  if exists (select 1 from public.purchase_orders o where o.id = l.order_id and o.status::text = 'cancelled') then raise exception 'This order is cancelled'; end if;
  select * into s from public.shipments x where x.id = p_shipment and x.tenant_id = l.tenant_id for share;
  if s.id is null then raise exception 'Shipment not found'; end if;
  if s.status = 'CANCELLED' then raise exception 'This shipment is cancelled'; end if;
  if ops.fn_file_closed(s.id) then raise exception 'The file of this shipment is closed. Open it again first.'; end if;
  if p_qty is null or p_qty < 0 then raise exception 'Enter a quantity, or 0 to take the line off the shipment'; end if;
  v_left := l.qty - coalesce((select sum(x.quantity) from ops.shipment_line x join public.shipments h on h.id = x.shipment_id and h.status <> 'CANCELLED' where x.po_line_id = l.id and x.shipment_id <> s.id), 0);
  if p_qty > v_left then raise exception 'Only % of this line are left to ship', trim_scale(v_left); end if;
  delete from ops.shipment_line x where x.po_line_id = l.id and x.shipment_id = s.id;
  if p_qty > 0 then insert into ops.shipment_line (shipment_id, tenant_id, po_line_id, quantity, uom) values (s.id, l.tenant_id, l.id, p_qty, l.uom); end if;
end $$;

-- 8. Closing the file of a shipment ----------------------------------------------------------------------------------------------------------------------
create function ops.fn_file_open(p_shipment uuid) returns table (nr integer, code text, n bigint, what text) language sql stable set search_path = '' as $$
  with s as (select x.*, core.tenant_org(x.tenant_id) as org from public.shipments x where x.id = p_shipment),
    d as (select y.* from cst.declaration y join s on s.id = y.shipment_id and s.tenant_id = y.tenant_id where y.status <> 'CANCELLED'),
    k as (select y.id, d.declaration_no, y.line_no, d.status, d.direction from cst.declaration_line y join d on d.id = y.declaration_id),
    lots as (select b.item_code, b.lot_no, b.consignment_ref, b.declaration_line_id from goods_services.lot b join k on k.id = b.declaration_line_id join s on s.org = b.organization_uid),
    f (nr, code, n, what) as (
      select 1, 'PROCESS', count(*), string_agg(t.name, ', ' order by t.position) from s join public.shipment_steps x on x.shipment_id = s.id and x.status not in ('COMPLETED', 'SKIPPED', 'CANCELLED') join public.steps t on t.id = x.step_id where s.status not in ('COMPLETED', 'CANCELLED')
      union all select 2, 'DECLARATIONS', count(*), string_agg(coalesce(d.declaration_no, '—'), ', ' order by d.declaration_no) from d where d.status <> 'RELEASED'
      -- once goods of this shipment were received at a site, all of them have to be
      union all select 3, 'NOT_RECEIVED', count(*), string_agg(k.declaration_no || ' / ' || k.line_no, ', ' order by k.declaration_no, k.line_no) from k where k.direction = 'IMPORT' and k.status = 'RELEASED' and exists (select 1 from lots) and not exists (select 1 from lots where lots.declaration_line_id = k.id)
      union all select 4, 'CONTAINERS', count(*), string_agg(u.container_no, ', ' order by u.container_no) from ops.consignment_unit u join s on s.id = u.shipment_id where u.unit_type = 'CONTAINER' and u.arrived_on is not null and u.returned_on is null
      union all select 5, 'BILLS', count(*), string_agg(b.bill_no, ', ' order by b.bill_no) from ops.service_bill b join s on s.tenant_id = b.tenant_id where b.status in ('DIFFERS', 'DISPUTED') and b.consignment_ref in (select lots.consignment_ref from lots)
      union all select 6, 'SETTLEMENTS', count(*), string_agg(t.settlement_no, ', ' order by t.settlement_no) from cst.settlement t where t.line_id in (select k.id from k) and t.internal <> 'WITHDRAWN' and (t.customs <> 'CLOSED' or cst.fn_settlement_paid(t.id) is distinct from 'PAID')
      union all select 7, 'REFUSED_GOODS', count(*), string_agg(r.case_no, ', ' order by r.case_no) from cst.quality_rejection r join s on s.tenant_id = r.tenant_id where r.final_on is null and exists (select 1 from lots where lots.item_code = r.item_code and lots.lot_no = r.lot_no))
  select f.nr, f.code, f.n, f.what from f where f.n > 0
$$;

create function public.fn_shipment_file(p_shipment uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s public.shipments;
begin
  if not public.fn_is_manager() then raise exception 'This page is for the Logistics Manager and admins.' using errcode = '42501'; end if;
  select * into s from public.shipments x where x.id = p_shipment and x.tenant_id = public.current_tenant_id();
  if s.id is null or public.fn_shipment_module_off(s.id) then raise exception 'Shipment not found'; end if;
  return jsonb_build_object('closed', ops.fn_file_closed(s.id), 'open', coalesce((select jsonb_agg(jsonb_build_object('code', f.code, 'n', f.n, 'what', f.what) order by f.nr) from ops.fn_file_open(s.id) f), '[]'),
    'events', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'action', e.action, 'note', e.note, 'day', e.created_at::date, 'by', (select u.full_name from public.users u where u.id = e.created_by)) order by e.id desc) from ops.shipment_file_event e where e.shipment_id = s.id), '[]'));
end $$;

create function public.fn_shipment_file_close(p_shipment uuid, p_close boolean, p_note text default null) returns void language plpgsql security definer set search_path = '' as $$
declare s public.shipments; f record; v_note text := nullif(trim(p_note), '');
begin
  if not public.fn_is_manager() then raise exception 'Only a manager closes or opens the file of a shipment' using errcode = '42501'; end if;
  select * into s from public.shipments x where x.id = p_shipment and x.tenant_id = public.current_tenant_id() for update;
  if s.id is null or public.fn_shipment_module_off(s.id) then raise exception 'Shipment not found'; end if;
  if ops.fn_file_closed(s.id) = p_close then raise exception 'That is done already'; end if;
  if p_close then
    select * into f from ops.fn_file_open(s.id) x order by x.nr limit 1;
    if f.code is not null then raise exception 'The file cannot be closed yet. Still open: %', f.what; end if;
  elsif v_note is null then raise exception 'Enter the reason'; end if;
  insert into ops.shipment_file_event (tenant_id, shipment_id, action, note) values (s.tenant_id, s.id, case when p_close then 'CLOSED' else 'REOPENED' end, v_note);
end $$;

do $$
declare f regprocedure;
begin
  foreach f in array array['public.fn_bill_save(jsonb)', 'public.fn_bill_step(uuid, text, jsonb)', 'public.fn_bills()', 'public.fn_order_progress(uuid)', 'public.fn_order_confirm(jsonb)', 'public.fn_order_ship(uuid, uuid, numeric)', 'public.fn_shipment_file(uuid)', 'public.fn_shipment_file_close(uuid, boolean, text)']::regprocedure[] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
revoke all on function ops.fn_in_unit(text, text, numeric, text, text), ops.fn_order_rows(uuid), ops.fn_file_open(uuid), ops.fn_file_closed(uuid) from public, anon, authenticated;
