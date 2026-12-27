-- STEP 3 of FIN, FOU, LIN and LOU (docs/adr/0051): the Logistics team loads open shipping requests on a shipment and chooses its equipment.
-- One service provider: the shipment gets its number at once. Several: the Logistics Manager or Director assigns one of them first.
-- The goods move from the requests to the shipment, they never stand twice; request_id says where a line came from.

alter table public.shipments add column if not exists loaded_on uuid references public.shipments (id) on delete set null;
comment on column public.shipments.loaded_on is 'The shipment this shipping request was loaded on; empty: still open';
create index if not exists ix_shipments_loaded_on on public.shipments (loaded_on) where loaded_on is not null;
alter table ops.shipment_line add column if not exists request_id uuid references public.shipments (id) on delete set null;
comment on column ops.shipment_line.request_id is 'The shipping request these goods were asked for with, when it was loaded on this shipment';
create index if not exists ix_shipment_line_request on ops.shipment_line (request_id) where request_id is not null;

create table if not exists ops.load_plan (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  status text not null check (status in ('SENT', 'ASSIGNED', 'REFUSED', 'CANCELLED', 'DONE')),
  provider_key text, provider_name text, provider_organization_id uuid references core.organizations (organization_id),
  offer jsonb,
  shipment_id uuid references public.shipments (id) on delete cascade,
  note text check (length(note) <= 1000), reason text check (length(reason) <= 2000),
  sent_at timestamptz not null default now(), sent_by uuid references public.users (id) on delete set null, mailed_at timestamptz,
  decided_at timestamptz, decided_by uuid references public.users (id) on delete set null,
  finished_at timestamptz, finished_by uuid references public.users (id) on delete set null,
  constraint load_plan_provider check (status not in ('ASSIGNED', 'DONE') or provider_key is not null)
);
comment on table ops.load_plan is 'Shipping requests that are put on one shipment (STEP 3): who waits for whom, the one service provider, and its offer as it was when the shipment got its number';
create index if not exists ix_load_plan_tenant on ops.load_plan (tenant_id, status);
create unique index if not exists ux_load_plan_shipment on ops.load_plan (shipment_id) where shipment_id is not null;
create index if not exists ix_load_plan_provider on ops.load_plan (provider_organization_id);
create index if not exists ix_load_plan_sent_by on ops.load_plan (sent_by);
create index if not exists ix_load_plan_decided_by on ops.load_plan (decided_by);
create index if not exists ix_load_plan_finished_by on ops.load_plan (finished_by);
create table if not exists ops.load_request (
  load_id uuid not null references ops.load_plan (id) on delete cascade,
  request_id uuid not null references public.shipments (id) on delete cascade,
  tenant_id uuid not null references core.organizations (organization_id),
  primary key (load_id, request_id)
);
comment on table ops.load_request is '[Requests on a shipment|Shipments|request_id|load_id] The shipping requests of one row of ops.load_plan';
create index if not exists ix_load_request_request on ops.load_request (request_id);
create index if not exists ix_load_request_tenant on ops.load_request (tenant_id);
create table if not exists ops.load_equipment (
  load_id uuid not null references ops.load_plan (id) on delete cascade,
  tenant_id uuid not null references core.organizations (organization_id),
  code text not null check (code ~ '^[A-Z0-9]{3,4}$'),
  quantity numeric(14, 3) not null check (quantity > 0),
  place smallint not null default 1,
  primary key (load_id, code)
);
comment on table ops.load_equipment is '[Equipment of a shipment|Shipments|code|quantity] The equipment a shipment travels with and how many of each; CBM or KGM where the mode of transport is paid by volume or weight';
create index if not exists ix_load_equipment_tenant on ops.load_equipment (tenant_id);

do $do$ declare v text; begin
  foreach v in array array['load_plan', 'load_request', 'load_equipment'] loop
    execute format('alter table ops.%I enable row level security', v);
    execute format('drop policy if exists tenant_read on ops.%I', v);
    execute format('create policy tenant_read on ops.%I for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), ''{}''::uuid[])))', v);
    execute format('drop policy if exists "work: read" on ops.%I', v);
    execute format('create policy "work: read" on ops.%I as restrictive for select to authenticated using ((select public.fn_has_work()))', v);
    execute format('grant select on ops.%I to authenticated', v);
    execute format('grant all on ops.%I to service_role', v);
    execute format('drop trigger if exists zz_audit on ops.%I', v);
    execute format('create trigger zz_audit after insert or update or delete on ops.%I for each row execute function audit.fn_log()', v);
  end loop;
end $do$;
-- the offer holds contract prices, which only managers see; they get it from public.fn_shipment_load
revoke select on ops.load_plan from authenticated;

-- ---------- the equipment behind the number of a shipment ----------
-- '40HC', or an ISO 6346 size and type such as 45G1, as the equipment is written here
create or replace function ops.fn_size_said(p_size text) returns text language sql immutable set search_path to '' as $$
  select case when p_size in ('20GP', '40GP', '40HC', '40FR', '40RF', '45HC') then p_size when p_size ~ '^2.' then '20GP' when p_size ~ '^4.P' then '40FR' when p_size ~ '^4.[RH]' then '40RF' when p_size ~ '^45' then '40HC' when p_size ~ '^4.' then '40GP' when p_size ~ '^L' then '45HC' end
$$;
-- As chosen in STEP 3. A shipment from before: its containers, its truck, or its volume or weight.
create or replace function ops.fn_equipment(p_shipment uuid) returns table (code text, quantity numeric, place smallint) language sql stable security definer set search_path to '' as $$
  with s as (select x.id, x.mot_code as mot, x.truck_code from public.shipments x where x.id = p_shipment and not x.is_request),
    e as (select y.code, y.quantity, y.place from s join ops.load_plan l on l.shipment_id = s.id and l.status = 'DONE' join ops.load_equipment y on y.load_id = l.id),
    c as (select ops.fn_size_said(u.size_type) as code, count(*)::numeric as n from s join ops.consignment_unit u on u.shipment_id = s.id and u.unit_type = 'CONTAINER' where s.mot in ('FCL', 'CNS') group by 1),
    g as (select k.* from s join ops.shipment_cargo k on k.shipment_id = s.id),
    old as (select c.code, c.n from c where c.code is not null
      union all select case g.container_size when '20' then '20GP' when '40' then '40GP' else '45HC' end, g.container_count from s, g where s.mot in ('FCL', 'CNS') and g.container_size is not null and g.container_count > 0 and not exists (select 1 from c where c.code is not null)
      union all select s.truck_code, 1 from s where s.mot = 'DOM' and s.truck_code is not null
      union all select 'CBM', g.volume_m3 from s, g where s.mot in ('LCL', 'LTL') and g.volume_m3 > 0
      union all select 'KGM', g.gross_kg from s, g where s.mot in ('AFR', 'FEX', 'DEX') and g.gross_kg > 0)
  select e.code, e.quantity, e.place from e
  union all select old.code, old.n, coalesce((select min(f.place) from ops.freight_type f where f.code = old.code), 9)::smallint from old where not exists (select 1 from e)
$$;
create or replace function public.fn_equipment_said(p_shipment uuid) returns text language sql stable security definer set search_path to '' as $$
  -- the pieces are whole, volume and weight have two decimals
  select '(' || string_agg(case when e.code in ('CBM', 'KGM') then to_char(e.quantity, 'FM99999999990.00') else trim_scale(e.quantity)::text end || '/' || e.code, ', ' order by e.place, e.code) || ')' from ops.fn_equipment(p_shipment) e
$$;
revoke all on function public.fn_equipment_said(uuid) from public, anon;
grant execute on function public.fn_equipment_said(uuid) to authenticated, service_role;

create or replace view public.v_shipments with (security_invoker = true) as
  select s.id, s.tenant_id, s.reference, s.description, s.status, m.code as module_code, m.name as module_name, st.legal_name_en as counterparty_name, s.due_at, s.created_at, s.updated_at, s.is_request, s.asked_by_party,
    s.loaded_on, public.fn_equipment_said(s.id) as equipment
  from public.shipments s join public.modules m on m.id = s.module_id left join core.organizations st on st.organization_id = s.counterparty_id
  where not s.is_test;

-- ---------- who carries a request, and for how much ----------
-- The service provider of the freight; where a request has no freight, those of all its services. rates: one entry for each type of equipment.
create or replace function ops.fn_request_offers(p_request uuid) returns table (key text, provider uuid, name text, carrier text, days integer, source text, no text, currency text, rates jsonb, others numeric)
language sql stable security definer set search_path to '' as $$
  with s as (select x.id, x.tenant_id, m.code::text as module, x.port_of_loading as pol, x.port_of_discharge as pod, p.filing_place as pof from public.shipments x join public.modules m on m.id = x.module_id left join ops.shipment_plan p on p.shipment_id = x.id where x.id = p_request),
    v as (select y.*, exists (select 1 from goods_services.goods_services_service g join md.svc k on k.row_key = g.svc_row_key and k.tenant_id = g.svc_tenant_id where g.organization_uid = y.organization_uid and g.item_code = y.item_code
        and lower(k.svc_code) = any (case when s.module in ('FIN', 'FOU') then array['ifrt', 'efrt'] else array['ifrt', 'efrt', 'dtrk', 'etrk'] end)) as freight from s join ops.shipment_service y on y.shipment_id = s.id),
    u as (select v.* from v where v.freight or not exists (select 1 from v f where f.freight)),
    spot as (select distinct t.id, t.tender_no, c.provider_organization_id as provider, c.carrier_organization_id as carrier from u join ops.tender t on t.shipment_id = u.shipment_id and t.status = 'OPEN' join ops.tender_service y on y.tender_id = t.id and y.item_code = u.item_code
        join ops.tender_comparison c on c.tender_id = t.id and c.status = 'APPROVED' where u.way = 'SPOT'),
    -- in a quote the prices of the other services stand again beside each type
    quote as (select spot.id, q.freight_code as code, min(q.currency) as currency, min(q.transit_days) as days, sum((l ->> 'amount')::numeric) filter (where l ->> 'basis' is not null) as rate, min(l ->> 'basis') as basis, coalesce(sum((l ->> 'amount')::numeric) filter (where l ->> 'basis' is null), 0) as others
      from spot join public.quotations q on q.tender_id = spot.id and q.lsp_id = spot.provider and q.carrier_organization_id = spot.carrier cross join lateral jsonb_array_elements(q.rate_lines) l group by spot.id, q.freight_code),
    price as (select distinct u.contract_id, cp.id, cp.price, cp.basis, cp.feet from s join u on u.contract_id is not null
        join goods_services.charge_type k on k.organization_uid = u.organization_uid and k.service_code = u.item_code and k.effective_from <= current_date and (k.effective_to is null or k.effective_to >= current_date)
        join ops.contract_price cp on cp.contract_id = u.contract_id and cp.tenant_id = s.tenant_id and cp.charge_code = k.charge_code
      where (cp.port_code is null or cp.port_code = case cp.port_role when 'POL' then s.pol when 'POF' then s.pof else s.pod end) and (cp.valid_from is null or cp.valid_from <= current_date) and (cp.valid_to is null or cp.valid_to >= current_date)),
    -- a contract has a price for each container, for some sizes only or for all, and one for a TEU
    box as (select p.contract_id, z.code, sum(p.price * case when p.basis = 'TEU' and z.code not like '20%' then 2 else 1 end) as rate, 'CONTAINER' as basis from price p join (values ('20GP'), ('40GP'), ('40HC'), ('40FR'), ('40RF')) z (code) on p.basis = 'TEU' or p.basis = 'CONTAINER' and (p.feet is null or p.feet::text = left(z.code, 2)) group by 1, 2
      union all select p.contract_id, case p.basis when 'M3' then 'CBM' else 'KGM' end, sum(p.price), p.basis from price p where p.basis in ('M3', 'KG') group by 1, 2, p.basis),
    paper as (select distinct u.contract_id, u.way from u where u.contract_id is not null)
  select 'O:' || spot.provider, spot.provider, coalesce(o.legal_name_en, o.legal_name_ar), coalesce(k.legal_name_en, k.legal_name_ar), (select min(q.days) from quote q where q.id = spot.id), 'SPOT', spot.tender_no, (select min(q.currency) from quote q where q.id = spot.id),
      coalesce((select jsonb_agg(jsonb_build_object('code', q.code, 'basis', q.basis, 'rate', q.rate)) from quote q where q.id = spot.id and q.code is not null), '[]'), coalesce((select max(q.others) from quote q where q.id = spot.id), 0)
    from spot join core.organizations o on o.organization_id = spot.provider join core.organizations k on k.organization_id = spot.carrier
  union all select coalesce('O:' || o.organization_id, 'N:' || lower(btrim(c.party_name))), o.organization_id, c.party_name, null, null, paper.way, c.contract_no, c.currency,
      coalesce((select jsonb_agg(jsonb_build_object('code', b.code, 'basis', b.basis, 'rate', b.rate)) from box b where b.contract_id = c.id), '[]'), coalesce((select sum(p.price) from price p where p.contract_id = c.id and p.basis = 'CONSIGNMENT'), 0)
    from paper join ops.contract c on c.id = paper.contract_id
      -- a contract names its party in words
      left join lateral (select g.organization_id from core.organizations g where lower(btrim(c.party_name)) in (lower(g.legal_name_en), lower(g.legal_name_ar)) order by g.organization_id limit 1) o on true
$$;

-- Each service provider of these requests: its rates for every type of equipment beside what is used now, and the total in EGP.
-- One that carries several of the requests counts with the lowest rate it gave for a type.
create or replace function ops.fn_load_offers(p_requests uuid[], p_equipment jsonb, p_contracts boolean) returns table (key text, provider uuid, name text, carrier text, days integer, sources jsonb, requests jsonb, hidden boolean, rates jsonb, others numeric, total numeric)
language sql stable security definer set search_path to '' as $$
  with e as (select x ->> 'code' as code, (x ->> 'qty')::numeric as qty from jsonb_array_elements(p_equipment) x),
    o as (select r.id as request, f.*, case when f.currency = 'EGP' then 1 else (select nullif(c.rate_to_egp, 0) from md.cur c where c.cur_code = f.currency) end as fx from unnest(p_requests) r (id) cross join lateral ops.fn_request_offers(r.id) f),
    -- the size step that the volume or weight falls into; a price without steps counts for every size
    r as (select distinct on (o.key, x ->> 'code') o.key, x ->> 'code' as code, x ->> 'basis' as basis, (x ->> 'rate')::numeric as rate, o.currency, (x ->> 'rate')::numeric * o.fx as egp, nullif(substring(x ->> 'code' from '^[<>]([0-9]+)'), '')::numeric as step, left(x ->> 'code', 1) = '<' as under
      from o cross join lateral jsonb_array_elements(o.rates) x order by o.key, x ->> 'code', (x ->> 'rate')::numeric * o.fx nulls last),
    size as (select distinct on (r.key) r.key, r.code, e.qty from r join e on e.code = case r.basis when 'M3' then 'CBM' when 'KG' then 'KGM' end where r.step is null or r.under and e.qty < r.step or not r.under and e.qty >= r.step order by r.key, r.step is null, not r.under, r.step),
    w as (select r.*, coalesce(z.qty, e.qty) as qty from r left join size z on z.key = r.key and z.code = r.code left join e on e.code = r.code and r.basis not in ('M3', 'KG')),
    p as (select o.key, (array_agg(o.provider))[1] as provider, min(o.name) as name, string_agg(distinct o.carrier, ', ') as carrier, max(o.days) as days, jsonb_agg(distinct jsonb_build_object('way', o.source, 'no', o.no)) as sources, jsonb_agg(distinct s.reference) as requests, bool_or(o.source <> 'SPOT') and not p_contracts as hidden from o join public.shipments s on s.id = o.request group by o.key),
    -- the other services of one tender or contract count once
    x as (select y.key, sum(y.others) as others, sum(y.others * y.fx) as egp, bool_or(y.fx is null and y.others > 0) as unknown from (select distinct o.key, o.source, o.no, o.others, o.fx from o) y group by y.key)
  select p.key, p.provider, p.name, p.carrier, p.days, p.sources, p.requests, p.hidden,
    case when p.hidden then '[]' else coalesce((select jsonb_agg(jsonb_build_object('code', w.code, 'basis', w.basis, 'rate', w.rate, 'currency', w.currency, 'qty', w.qty, 'cost', round(w.rate * w.qty, 2)) order by coalesce((select min(f.place) from ops.freight_type f where f.code = w.code), 0), w.code) from w where w.key = p.key), '[]') end,
    case when not p.hidden then round(x.egp, 2) end,
    -- a total only when everything that is used has a rate
    case when not p.hidden and not x.unknown and (select count(*) from w where w.key = p.key and w.egp * w.qty is not null) = (select count(*) from e) and exists (select 1 from e) then round(x.egp + (select sum(w.egp * w.qty) from w where w.key = p.key), 2) end
  from p join x on x.key = p.key
$$;

-- What a request still needs before it can be loaded; empty when it is ready
create or replace function ops.fn_request_missing(p_request uuid) returns text language sql stable security definer set search_path to '' as $$
  select case when s.loaded_on is not null then 'LOADED' when s.status in ('COMPLETED', 'CANCELLED') then 'CLOSED'
      when exists (select 1 from ops.load_request r join ops.load_plan l on l.id = r.load_id where r.request_id = s.id and l.status in ('SENT', 'ASSIGNED')) then 'WAITS'
      when s.mot_code is null or p.planned_at is null then 'MOVEMENT'
      when p.services_at is null or not exists (select 1 from ops.shipment_service v where v.shipment_id = s.id) then 'SERVICE'
      when exists (select 1 from ops.shipment_service v where v.shipment_id = s.id and v.contract_id is null and not exists (select 1 from ops.tender t join ops.tender_service y on y.tender_id = t.id and y.item_code = v.item_code join ops.tender_comparison c on c.tender_id = t.id and c.status = 'APPROVED' where t.shipment_id = s.id and t.status = 'OPEN')) then 'TENDER' end
  from public.shipments s left join ops.shipment_plan p on p.shipment_id = s.id where s.id = p_request and s.is_request
$$;
-- The country the goods leave from: that of the origin facility, else of the port of loading
create or replace function ops.fn_request_country(p_request uuid) returns text language sql stable security definer set search_path to '' as $$
  select coalesce(o.country_code::text, left(s.port_of_loading, 2)) from public.shipments s left join ops.shipment_plan p on p.shipment_id = s.id left join core.org_locations o on o.site_id = p.origin_site where s.id = p_request
$$;
create or replace function ops.fn_request_free(p_request uuid) returns void language plpgsql stable set search_path to '' as $$
begin
  if ops.fn_request_missing(p_request) = 'WAITS' then raise exception 'This shipping request waits to be loaded on a shipment: take it off there first' using errcode = 'BKORD'; end if;
end $$;

create or replace function ops.fn_request_facts(p_request uuid) returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('id', s.id, 'ref', s.reference, 'module', m.code, 'mot', s.mot_code, 'country', ops.fn_request_country(s.id), 'party', coalesce(c.legal_name_en, c.legal_name_ar), 'at', s.created_at, 'pol', s.port_of_loading, 'pod', s.port_of_discharge,
      'from', coalesce(a.name_en, a.name_ar), 'to', coalesce(b.name_en, b.name_ar), 'kg', g.gross_kg, 'm3', g.volume_m3, 'lines', (select count(*) from ops.shipment_line x where s.id in (x.shipment_id, x.request_id)),
      'orders', (select coalesce(jsonb_agg(distinct coalesce(p.order_no, q.order_no)), '[]') from ops.shipment_line x left join public.purchase_order_lines i on i.id = x.po_line_id left join public.purchase_orders p on p.id = i.order_id left join public.sales_order_lines j on j.id = x.so_line_id left join public.sales_orders q on q.id = j.order_id where s.id in (x.shipment_id, x.request_id)))
  from public.shipments s join public.modules m on m.id = s.module_id left join core.organizations c on c.organization_id = s.counterparty_id left join ops.shipment_plan l on l.shipment_id = s.id
    left join core.org_locations a on a.site_id = l.origin_site left join core.org_locations b on b.site_id = l.destination_site left join ops.shipment_cargo g on g.shipment_id = s.id where s.id = p_request
$$;
-- what can be chosen for each mode of transport: pieces of equipment, or the volume or weight
create or replace function ops.fn_mode_equipment() returns table (mot text, code text, whole boolean, place smallint) language sql stable set search_path to '' as $$
  select f.mot_code, f.code, true, f.place from ops.freight_type f where f.basis in ('CONTAINER', 'TRUCK') union select f.mot_code, case f.basis when 'M3' then 'CBM' else 'KGM' end, false, 1::smallint from ops.freight_type f where f.basis in ('M3', 'KG')
$$;

-- The window of STEP 3: the open requests of the organization, those that are not ready with what they need, and the shipments that wait for a decision
create or replace function public.fn_load_choices() returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_t uuid := public.current_tenant_id();
begin
  if v_t is null or not public.fn_has_work() then return null; end if;
  return jsonb_build_object('may', public.fn_can_plan_shipments(),
    'requests', coalesce((select jsonb_agg(ops.fn_request_facts(s.id) || jsonb_build_object('missing', x.missing, 'providers', case when x.missing is null then (select coalesce(jsonb_agg(distinct jsonb_build_object('key', f.key, 'name', f.name)), '[]') from ops.fn_request_offers(s.id) f) else '[]' end) order by s.created_at, s.reference)
      from public.shipments s cross join lateral (select ops.fn_request_missing(s.id) as missing) x where s.tenant_id = v_t and s.is_request and s.loaded_on is null and s.status not in ('COMPLETED', 'CANCELLED') and not s.is_test and not public.fn_shipment_module_off(s.id)), '[]'),
    'equipment', (select jsonb_object_agg(q.mot, q.list) from (select e.mot, jsonb_agg(jsonb_build_object('code', e.code, 'whole', e.whole) order by e.place) as list from ops.fn_mode_equipment() e group by e.mot) q),
    'loads', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'status', l.status, 'at', l.sent_at, 'provider', l.provider_name, 'requests', q.refs) order by l.sent_at desc)
      from ops.load_plan l join lateral (select jsonb_agg(s.reference order by s.reference) as refs, bool_or(public.fn_shipment_module_off(s.id)) as off, bool_or(s.loaded_on is null and s.status not in ('COMPLETED', 'CANCELLED')) as open from ops.load_request r join public.shipments s on s.id = r.request_id where r.load_id = l.id) q on not q.off
      where l.tenant_id = v_t and (l.status in ('SENT', 'ASSIGNED') or l.status = 'REFUSED' and q.open and l.sent_at > now() - interval '30 days')), '[]'));
end $$;

-- What was chosen, put in order, or why it does not go together
create or replace function ops.fn_load_check(p_tenant uuid, p_requests uuid[], p_equipment jsonb) returns jsonb language plpgsql stable set search_path to '' as $$
declare v_mot text; v_eq jsonb; r record; v text;
begin
  if coalesce(cardinality(p_requests), 0) = 0 then raise exception 'Choose the shipping requests to load' using errcode = 'BKORD'; end if;
  if (select count(*) from public.shipments s where s.id = any (p_requests) and s.tenant_id = p_tenant and s.is_request and not public.fn_shipment_module_off(s.id)) <> cardinality(p_requests) then raise exception 'Shipping request not found'; end if;
  for r in select s.reference, ops.fn_request_missing(s.id) as missing from public.shipments s where s.id = any (p_requests) order by s.reference loop
    v := case r.missing when 'LOADED' then 'is loaded on a shipment already' when 'WAITS' then 'waits to be loaded already' when 'CLOSED' then 'is closed' when 'MOVEMENT' then 'has no movement yet' when 'SERVICE' then 'has no services yet' when 'TENDER' then 'has a service without an agreed price' end;
    if v is not null then raise exception 'Shipping request % %', r.reference, v using errcode = 'BKORD'; end if;
  end loop;
  if (select count(distinct (s.module_id, s.mot_code)) from public.shipments s where s.id = any (p_requests)) > 1 then raise exception 'Shipping requests on one shipment have the same flow and mode of transport' using errcode = 'BKORD'; end if;
  if (select count(distinct coalesce(ops.fn_request_country(i), '-')) from unnest(p_requests) i) > 1 then raise exception 'Shipping requests on one shipment have the same country of origin' using errcode = 'BKORD'; end if;
  if (select count(distinct concat_ws('/', coalesce(s.port_of_loading, '-'), coalesce(s.port_of_discharge, '-'))) from public.shipments s where s.id = any (p_requests)) > 1 then raise exception 'Shipping requests on one shipment have the same port of loading and port of discharge' using errcode = 'BKORD'; end if;
  select s.mot_code into v_mot from public.shipments s where s.id = p_requests[1];
  if jsonb_typeof(p_equipment) is distinct from 'array' or jsonb_array_length(p_equipment) = 0 then raise exception 'Choose the equipment and its quantity' using errcode = 'BKORD'; end if;
  for r in select upper(btrim(x ->> 'code')) as code, x ->> 'qty' as qty, e.whole from jsonb_array_elements(p_equipment) x left join ops.fn_mode_equipment() e on e.mot = v_mot and e.code = upper(btrim(x ->> 'code')) loop
    if r.whole is null then raise exception 'This equipment does not fit the mode of transport %', v_mot using errcode = 'BKORD'; end if;
    if coalesce(r.qty, '') !~ '^\d{1,9}(\.\d{1,3})?$' or r.qty::numeric <= 0 then raise exception 'Enter a quantity above 0 for every equipment' using errcode = 'BKORD'; end if;
    if r.whole and (r.qty::numeric <> trunc(r.qty::numeric) or r.qty::numeric > 999) then raise exception 'Enter whole numbers for the equipment, 999 at most' using errcode = 'BKORD'; end if;
  end loop;
  select jsonb_agg(jsonb_build_object('code', z.code, 'qty', z.qty, 'place', z.place) order by z.place, z.code) into v_eq from (select e.code, sum((x ->> 'qty')::numeric) as qty, min(e.place) as place from jsonb_array_elements(p_equipment) x join ops.fn_mode_equipment() e on e.mot = v_mot and e.code = upper(btrim(x ->> 'code')) group by e.code) z;
  return v_eq;
end $$;

create or replace function ops.fn_load_equipment_of(p_load uuid) returns jsonb language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('code', e.code, 'qty', trim_scale(e.quantity)) order by e.place, e.code), '[]') from ops.load_equipment e where e.load_id = p_load
$$;

-- The number: the shipment is created, the goods and papers of the requests go to it, and its process starts
create or replace function ops.fn_load_make(p_load uuid) returns uuid language plpgsql security definer set search_path to '' as $$
declare l ops.load_plan; f public.shipments; v_ids uuid[]; v_id uuid; v_parties uuid[]; v_module text; v_eq jsonb := ops.fn_load_equipment_of(p_load); r uuid; v_offer jsonb;
begin
  select * into l from ops.load_plan x where x.id = p_load for update;
  select array_agg(s.id order by s.created_at, s.id), array_agg(distinct s.counterparty_id) into v_ids, v_parties from ops.load_request q join public.shipments s on s.id = q.request_id where q.load_id = p_load;
  perform 1 from public.shipments s where s.id = any (v_ids) order by s.id for update;
  if exists (select 1 from public.shipments s where s.id = any (v_ids) and (s.loaded_on is not null or s.status in ('COMPLETED', 'CANCELLED'))) then raise exception 'One of these shipping requests is closed or loaded already' using errcode = 'BKORD'; end if;
  select * into f from public.shipments s where s.id = v_ids[1];
  v_module := (select m.code::text from public.modules m where m.id = f.module_id);
  v_offer := (select to_jsonb(o) - 'provider' - 'key' from ops.fn_load_offers(v_ids, v_eq, true) o where o.key = l.provider_key);
  insert into public.shipments (tenant_id, module_id, template_id, reference, mot_code, truck_code, description, counterparty_id, port_of_loading, port_of_discharge, incoterm, bl_type, bl_originals, lsp_forwarder_id, lsp_trucker_id, status, created_by)
    select l.tenant_id, f.module_id, f.template_id, '', f.mot_code, case when f.mot_code = 'DOM' then (select e.code from ops.load_equipment e where e.load_id = p_load order by e.quantity desc, e.place limit 1) end, case when cardinality(v_ids) = 1 then f.description end, case when cardinality(v_parties) = 1 then v_parties[1] end, f.port_of_loading, f.port_of_discharge,
      case when count(distinct coalesce(s.incoterm, '')) = 1 then min(s.incoterm) end, case when count(distinct coalesce(s.bl_type, '')) = 1 then min(s.bl_type) end, max(s.bl_originals), case when v_module in ('FIN', 'FOU') then l.provider_organization_id end, case when v_module in ('LIN', 'LOU') then l.provider_organization_id end, 'PENDING', auth.uid()
    from public.shipments s where s.id = any (v_ids) returning id into v_id;
  -- before the goods come: a shipment made here may have goods of several vendors or customers
  update ops.load_plan x set shipment_id = v_id, status = 'DONE', offer = v_offer, finished_at = now(), finished_by = auth.uid() where x.id = p_load;
  insert into ops.shipment_plan (shipment_id, tenant_id, origin_site, filing_place, destination_site, planned_at, planned_by) select v_id, p.tenant_id, p.origin_site, p.filing_place, p.destination_site, p.planned_at, p.planned_by from ops.shipment_plan p where p.shipment_id = f.id;
  insert into ops.leg (shipment_id, tenant_id, seq, mode, load_type, from_code, to_code, carrier_name) select v_id, g.tenant_id, g.seq, g.mode, g.load_type, g.from_code, g.to_code, coalesce(g.carrier_name, v_offer ->> 'carrier') from ops.leg g where g.shipment_id = f.id
    on conflict (shipment_id, seq) do update set mode = excluded.mode, load_type = excluded.load_type, from_code = excluded.from_code, to_code = excluded.to_code, carrier_name = excluded.carrier_name;
  insert into ops.shipment_cargo as c (shipment_id, tenant_id, gross_kg, net_kg, volume_m3, packages, container_count, container_size)
    select v_id, l.tenant_id, coalesce((select e.quantity from ops.load_equipment e where e.load_id = p_load and e.code = 'KGM'), sum(g.gross_kg)), sum(g.net_kg), coalesce((select e.quantity from ops.load_equipment e where e.load_id = p_load and e.code = 'CBM'), sum(g.volume_m3)), sum(g.packages)::integer,
      (select sum(e.quantity)::integer from ops.load_equipment e where e.load_id = p_load and f.mot_code in ('FCL', 'CNS')), (select min(left(e.code, 2)) from ops.load_equipment e where e.load_id = p_load and f.mot_code in ('FCL', 'CNS') having count(distinct left(e.code, 2)) = 1)
    from unnest(v_ids) i (id) left join ops.shipment_cargo g on g.shipment_id = i.id
    on conflict (shipment_id) do update set gross_kg = excluded.gross_kg, net_kg = excluded.net_kg, volume_m3 = excluded.volume_m3, packages = excluded.packages, container_count = excluded.container_count, container_size = excluded.container_size;
  foreach r in array v_ids loop
    update ops.shipment_line x set shipment_id = v_id, request_id = r where x.shipment_id = r;
    delete from ops.shipment_order x where x.shipment_id = r;
    update ops.shipment_reference x set shipment_id = v_id where x.shipment_id = r and not exists (select 1 from ops.shipment_reference y where y.shipment_id = v_id and y.ref_type = x.ref_type);
    update ops.charge x set shipment_id = v_id where x.shipment_id = r;
    update ops.commercial_invoice x set shipment_id = v_id where x.shipment_id = r;
    update cst.acid x set shipment_id = v_id where x.shipment_id = r;
    update cst.declaration x set shipment_id = v_id where x.shipment_id = r;
    -- steps that began with the request go on with the shipment
    update public.shipments s set loaded_on = v_id, status = 'COMPLETED', completed_at = now(), flow_status = case when s.flow_status in ('RUNNING', 'PAUSED', 'FAILED') then 'CANCELLED' else s.flow_status end where s.id = r;
    update public.shipment_steps x set status = 'SKIPPED' where x.shipment_id = r and x.status::text in ('BLOCKED', 'PENDING', 'IN_PROGRESS');
    update public.shipment_flow x set status = 'SKIPPED' where x.shipment_id = r and x.status in ('ACTIVE', 'WAITING', 'RETRY', 'FAILED');
  end loop;
  -- organizations on a request come along when all goods are of one vendor or customer; several of them do not see each other
  if cardinality(v_parties) = 1 then
    insert into public.shipment_parties (shipment_id, organization_id, role, added_by) select distinct on (p.organization_id) v_id, p.organization_id, p.role, p.added_by from public.shipment_parties p where p.shipment_id = any (v_ids) and p.role <> 'owner' order by p.organization_id on conflict (shipment_id, organization_id) do nothing;
  end if;
  perform ops.fn_shipment_needs_order(v_id);
  perform public.fn_shipment_run(v_id);
  return v_id;
end $$;

create or replace function public.fn_load(p_load uuid) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare l ops.load_plan; v_ids uuid[]; v_here boolean; v_right record; v_team boolean;
begin
  select * into l from ops.load_plan x where x.id = p_load;
  if l.id is null or not (public.is_platform_admin() or l.tenant_id = public.current_tenant_id() or l.tenant_id = any (coalesce(public.fn_director_companies(), '{}'))) or not public.fn_has_work() then return null; end if;
  v_ids := array(select r.request_id from ops.load_request r join public.shipments s on s.id = r.request_id where r.load_id = l.id order by s.created_at, s.id);
  if exists (select 1 from unnest(v_ids) i where public.fn_shipment_module_off(i)) then return null; end if;
  v_team := public.fn_can_plan_shipments() and (public.is_platform_admin() or l.tenant_id = public.current_tenant_id());
  if l.status = 'SENT' then select * into v_right from ops.fn_decide_right(l.tenant_id, l.sent_by, 'LOAD'); else select null::uuid as handover, 'CLOSED' as why into v_right; end if;
  return jsonb_build_object('id', l.id, 'status', l.status, 'sent', l.sent_at, 'by', (select u.full_name from public.users u where u.id = l.sent_by), 'mailed', l.mailed_at, 'note', l.note, 'decided', l.decided_at, 'decider', (select u.full_name from public.users u where u.id = l.decided_by), 'reason', l.reason,
    'provider', l.provider_key, 'provider_name', l.provider_name, 'requests', (select jsonb_agg(ops.fn_request_facts(q.i) order by q.n) from unnest(v_ids) with ordinality q (i, n)), 'equipment', ops.fn_load_equipment_of(l.id),
    'offers', coalesce((select jsonb_agg(to_jsonb(o) - 'provider' || jsonb_build_object('better', coalesce(o.total = o.least, false)) order by o.total nulls last, o.name) from (select f.*, case when count(*) filter (where f.total is null) over () = 0 then min(f.total) over () end as least from ops.fn_load_offers(v_ids, ops.fn_load_equipment_of(l.id), public.fn_sees_contract_prices()) f) o), '[]'),
    'may', v_team and l.status in ('SENT', 'ASSIGNED'), 'decide', v_right.why is null, 'why', nullif(v_right.why, 'CLOSED'),
    'shipment', (select jsonb_build_object('id', s.id, 'ref', s.reference, 'equipment', public.fn_equipment_said(s.id)) from public.shipments s where s.id = l.shipment_id));
end $$;

create or replace function ops.fn_load_label(p_load uuid) returns text language sql stable security definer set search_path to '' as $$
  select string_agg(s.reference, ', ' order by s.reference) from ops.load_request r join public.shipments s on s.id = r.request_id where r.load_id = p_load
$$;

-- Submit: with one service provider the shipment gets its number now, with several the Logistics Manager or Director is asked
create or replace function public.fn_load_submit(p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_t uuid := public.current_tenant_id(); v_ids uuid[]; v_eq jsonb; v_id uuid; v_n integer; o record;
begin
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not public.fn_has_work() or not public.fn_can_plan_shipments() then raise exception 'Only the Logistics team creates shipments' using errcode = '42501'; end if;
  select array_agg(distinct x::uuid) into v_ids from jsonb_array_elements_text(case when jsonb_typeof(p -> 'requests') = 'array' then p -> 'requests' else '[]' end) x;
  if cardinality(v_ids) > 100 then raise exception 'Load at most 100 shipping requests on one shipment' using errcode = 'BKORD'; end if;
  -- two people do not load the same request
  perform 1 from public.shipments s where s.id = any (v_ids) order by s.id for update;
  v_eq := ops.fn_load_check(v_t, v_ids, p -> 'equipment');
  select count(*) into v_n from ops.fn_load_offers(v_ids, v_eq, true);
  if v_n = 0 then raise exception 'These shipping requests have no service provider yet' using errcode = 'BKORD'; end if;
  insert into ops.load_plan (tenant_id, status, note, sent_by) values (v_t, 'SENT', nullif(btrim(p ->> 'note'), ''), auth.uid()) returning id into v_id;
  insert into ops.load_request (load_id, request_id, tenant_id) select v_id, i, v_t from unnest(v_ids) i;
  insert into ops.load_equipment (load_id, tenant_id, code, quantity, place) select v_id, v_t, e ->> 'code', (e ->> 'qty')::numeric, (e ->> 'place')::smallint from jsonb_array_elements(v_eq) e;
  if v_n = 1 then
    select * into o from ops.fn_load_offers(v_ids, v_eq, true);
    update ops.load_plan x set status = 'ASSIGNED', provider_key = o.key, provider_name = o.name, provider_organization_id = o.provider where x.id = v_id;
    perform ops.fn_load_make(v_id);
  else
    perform cst.fn_tell(v_t, ops.fn_comparison_people(v_t, auth.uid()), 'A shipment waits for one service provider', ops.fn_load_label(v_id), '/shipments/load/' || v_id);
  end if;
  return public.fn_load(v_id);
end $$;

create or replace function ops.fn_load_decide(p_id uuid, p_ok boolean, p_provider text, p_note text) returns void language plpgsql security definer set search_path to '' as $$
declare l ops.load_plan; o record; v_note text := left(nullif(btrim(p_note), ''), 2000);
begin
  select * into l from ops.load_plan x where x.id = p_id for update;
  if l.id is null or l.status <> 'SENT' then raise exception 'This does not wait for an approval any more'; end if;
  if p_ok is null then raise exception 'Choose approve or refuse'; end if;
  if not p_ok and v_note is null then raise exception 'Enter the reason'; end if;
  if p_ok then
    select * into o from ops.fn_load_offers(array(select r.request_id from ops.load_request r where r.load_id = l.id), ops.fn_load_equipment_of(l.id), true) f where f.key = p_provider;
    if o.key is null then raise exception 'Open the comparison and assign one service provider' using errcode = 'BKORD'; end if;
  end if;
  update ops.load_plan x set status = case when p_ok then 'ASSIGNED' else 'REFUSED' end, provider_key = case when p_ok then o.key end, provider_name = case when p_ok then o.name end, provider_organization_id = case when p_ok then o.provider end, decided_at = now(), decided_by = auth.uid(), reason = v_note where x.id = l.id;
  if l.sent_by is not null then
    perform cst.fn_tell(l.tenant_id, array[l.sent_by], case when p_ok then 'One service provider is assigned: submit the shipment to get its number' else 'The shipment was refused' end, concat_ws(' · ', ops.fn_load_label(l.id), case when p_ok then o.name end, v_note), '/shipments/load/' || l.id);
  end if;
end $$;
create or replace function public.fn_load_decide(p_load uuid, p_ok boolean, p_provider text, p_note text) returns jsonb language plpgsql security definer set search_path to '' as $$
declare l ops.load_plan; v_right record;
begin
  select * into l from ops.load_plan x where x.id = p_load;
  if l.tenant_id = public.current_tenant_id() then
    -- the same rules, and the same list of decisions, as on the page APPROVALS
    perform public.fn_approval_decide(jsonb_build_object('kind', 'LOAD', 'item', l.id, 'approve', p_ok, 'provider', p_provider, 'note', p_note));
  else
    if l.id is null or not (public.is_platform_admin() or l.tenant_id = any (coalesce(public.fn_director_companies(), '{}'))) then raise exception 'Not found'; end if;
    select * into v_right from ops.fn_decide_right(l.tenant_id, l.sent_by, 'LOAD');
    if v_right.why = 'OWN' and p_ok then raise exception 'Another person than the one who prepared it has to approve it' using errcode = '42501'; end if;
    if v_right.why = 'DIRECTOR' then raise exception 'The Logistics Director approves this' using errcode = '42501'; end if;
    if v_right.why is distinct from 'OWN' and v_right.why is not null then raise exception 'Your work role does not approve this' using errcode = '42501'; end if;
    perform ops.fn_load_decide(l.id, p_ok, p_provider, p_note);
    insert into ops.approval_decision (tenant_id, kind, item, label, decision, note) values (l.tenant_id, 'LOAD', l.id::text, ops.fn_load_label(l.id), case when p_ok then 'APPROVED' else 'REFUSED' end, nullif(btrim(p_note), ''));
  end if;
  return public.fn_load(l.id);
end $$;

-- The Logistics team submits again after a service provider was assigned, or takes the requests off
create or replace function public.fn_load_step(p_load uuid, p_action text) returns jsonb language plpgsql security definer set search_path to '' as $$
declare l ops.load_plan;
begin
  select * into l from ops.load_plan x where x.id = p_load and (public.is_platform_admin() or x.tenant_id = public.current_tenant_id()) for update;
  if l.id is null or public.fn_load(p_load) is null then raise exception 'Not found'; end if;
  if not public.fn_can_plan_shipments() then raise exception 'Only the Logistics team creates shipments' using errcode = '42501'; end if;
  if p_action = 'SUBMIT' then
    if l.status = 'SENT' then raise exception 'The Logistics Manager or Director assigns one service provider first' using errcode = 'BKORD'; end if;
    if l.status <> 'ASSIGNED' then raise exception 'This is closed already' using errcode = 'BKORD'; end if;
    perform ops.fn_load_make(l.id);
  elsif p_action = 'CANCEL' then
    if l.status not in ('SENT', 'ASSIGNED') then raise exception 'This is closed already' using errcode = 'BKORD'; end if;
    update ops.load_plan x set status = 'CANCELLED', finished_at = now(), finished_by = auth.uid() where x.id = l.id;
  else raise exception 'Unknown action'; end if;
  return public.fn_load(l.id);
end $$;

-- On the page of a shipment: its requests and its equipment with the rates offered beside what was used. On the page of a request: where it is.
create or replace function public.fn_shipment_load(p_shipment uuid) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare s public.shipments; l ops.load_plan; v_see boolean; v_wait record;
begin
  select * into s from public.shipments x where x.id = p_shipment;
  if s.id is null or not (public.is_platform_admin() or s.tenant_id = public.current_tenant_id() or s.tenant_id = any (coalesce(public.fn_director_companies(), '{}'))) or public.fn_shipment_module_off(p_shipment) or not public.fn_has_work() then return null; end if;
  if s.is_request then
    select x.id, x.status into v_wait from ops.load_request r join ops.load_plan x on x.id = r.load_id where r.request_id = s.id and x.status in ('SENT', 'ASSIGNED');
    return jsonb_build_object('request', true, 'missing', ops.fn_request_missing(s.id), 'may', public.fn_can_plan_shipments() and s.tenant_id = public.current_tenant_id(), 'load', case when v_wait.id is not null then jsonb_build_object('id', v_wait.id, 'status', v_wait.status) end,
      'shipment', (select jsonb_build_object('id', x.id, 'ref', x.reference, 'equipment', public.fn_equipment_said(x.id)) from public.shipments x where x.id = s.loaded_on));
  end if;
  select * into l from ops.load_plan x where x.shipment_id = s.id;
  if l.id is null then return null; end if;
  -- contract prices are for managers only
  v_see := public.fn_sees_contract_prices() or not exists (select 1 from jsonb_array_elements(l.offer -> 'sources') x where x ->> 'way' <> 'SPOT');
  return jsonb_build_object('request', false, 'provider', l.provider_name, 'at', l.finished_at, 'by', (select u.full_name from public.users u where u.id = l.finished_by), 'equipment', ops.fn_load_equipment_of(l.id), 'hidden', not v_see,
    'offer', case when v_see then l.offer else l.offer - 'rates' - 'others' - 'total' end, 'requests', (select jsonb_agg(ops.fn_request_facts(r.request_id) order by x.created_at, x.id) from ops.load_request r join public.shipments x on x.id = r.request_id where r.load_id = l.id));
end $$;

-- whom the e-mail goes to, once (service role only)
create or replace function public.fn_load_mails(p_load uuid) returns table (load uuid, mail_to text, name text, language text, label text, from_name text, sender uuid) language sql stable security definer set search_path to '' as $$
  select l.id, u.email::text, u.full_name, u.language, ops.fn_load_label(l.id), coalesce(o.legal_name_en, o.legal_name_ar), l.sent_by
  from ops.load_plan l join core.organizations o on o.organization_id = l.tenant_id join public.users u on u.id = any (ops.fn_comparison_people(l.tenant_id, l.sent_by)) and u.is_active and u.removed_at is null and u.email::text not like '%@portal.bykonsol.com'
  where l.id = p_load and l.status = 'SENT' and l.mailed_at is null and not exists (select 1 from core.demo_account d where d.organization_id = l.tenant_id)
$$;
create or replace function public.fn_load_mailed(p_load uuid) returns void language sql security definer set search_path to '' as $$ update ops.load_plan l set mailed_at = now() where l.id = p_load and l.mailed_at is null $$;

-- The bill of lading is the work of the Logistics team: a shipping request does not ask for it, the shipment does
create or replace function public.fn_shipment_bl_save(p_shipment uuid, p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare s public.shipments; v_type text := nullif(upper(btrim(p ->> 'type')), ''); v_n text := nullif(btrim(p ->> 'originals'), '');
begin
  select * into s from public.shipments x where x.id = p_shipment and (public.is_platform_admin() or x.tenant_id = public.current_tenant_id()) for update;
  if s.id is null or public.fn_shipment_module_off(p_shipment) then raise exception 'Shipment not found'; end if;
  if not public.fn_can_plan_shipments() then raise exception 'Only the Logistics team can plan a shipment' using errcode = '42501'; end if;
  if s.is_request then raise exception 'A shipping request has no bill of lading, the shipment has it' using errcode = 'BKORD'; end if;
  if s.status in ('COMPLETED', 'CANCELLED') then raise exception 'This shipment is closed, its plan stays as it is' using errcode = 'BKORD'; end if;
  if v_type not in ('ORIGINAL', 'SEAWAY', 'EXPRESS', 'TELEX') then raise exception 'Choose the B/L type from the list' using errcode = 'BKORD'; end if;
  if v_n !~ '^[0-9]$' then raise exception 'The number of originals is 0 to 9' using errcode = 'BKORD'; end if;
  update public.shipments x set bl_type = v_type, bl_originals = v_n::smallint where x.id = p_shipment;
  return jsonb_build_object('type', v_type, 'originals', v_n::smallint);
end $$;

do $do$ declare v text; begin
  foreach v in array array['fn_shipment_bl_save(uuid,jsonb)', 'fn_load_choices()', 'fn_load(uuid)', 'fn_load_submit(jsonb)', 'fn_load_decide(uuid,boolean,text,text)', 'fn_load_step(uuid,text)', 'fn_shipment_load(uuid)'] loop
    execute 'revoke all on function public.' || v || ' from public, anon'; execute 'grant execute on function public.' || v || ' to authenticated';
  end loop;
  foreach v in array array['fn_load_mails(uuid)', 'fn_load_mailed(uuid)'] loop
    execute 'revoke all on function public.' || v || ' from public, anon, authenticated'; execute 'grant execute on function public.' || v || ' to service_role';
  end loop;
end $do$;
revoke all on function ops.fn_equipment(uuid), ops.fn_size_said(text), ops.fn_request_offers(uuid), ops.fn_load_offers(uuid[], jsonb, boolean), ops.fn_request_missing(uuid), ops.fn_request_country(uuid), ops.fn_request_free(uuid), ops.fn_request_facts(uuid), ops.fn_mode_equipment(), ops.fn_load_check(uuid, uuid[], jsonb),
  ops.fn_load_equipment_of(uuid), ops.fn_load_make(uuid), ops.fn_load_label(uuid), ops.fn_load_decide(uuid, boolean, text, text) from public;

-- ---------- what was there before ----------
do $do$ declare r record; v text; begin
  for r in select * from (values
    -- a request is a wish: the process starts with the shipment
    ('public.fn_shipment_run(uuid)', 'if exists (select 1 from public.shipment_steps where', 'if sh.is_request then return; end if;
  if exists (select 1 from public.shipment_steps where'),
    ('ops.trg_shipment_one_party()', 'if v_party is null then return new; end if;', 'if v_party is null or exists (select 1 from ops.load_plan l where l.shipment_id = new.shipment_id) then return new; end if;'),
    ('public.fn_issued_goods(uuid)', 'ops.shipment_line x on x.shipment_id = s.id', 'ops.shipment_line x on s.id in (x.shipment_id, x.request_id)'),
    ('ops.fn_map_shipments(uuid[],text[])', 's.parent_ship is null and s.status', 's.parent_ship is null and s.loaded_on is null and s.status'),
    ('public.fn_my_map(uuid,boolean,text[])', '''ucr'', case when', '''equipment'', public.fn_equipment_said(sh.shipment_id), ''ucr'', case when'),
    ('ops.fn_plan_turn(uuid)', 'return s;', 'perform ops.fn_request_free(p_shipment);
  return s;'),
    ('public.fn_shipment_plan_save(uuid,jsonb)', 'v_abroad := v_module in', 'perform ops.fn_request_free(p_shipment);
  v_abroad := v_module in'),
    ('public.fn_shipment_services_save(uuid,text[])', 'v_org := core.tenant_org(s.tenant_id);', 'perform ops.fn_request_free(p_shipment);
  v_org := core.tenant_org(s.tenant_id);'),
    -- managers decide it, as a comparison of quotes
    ('ops.fn_kind_area(text)', 'p_kind = ''TENDER''', 'p_kind in (''TENDER'', ''LOAD'')'),
    ('public.fn_approval_decide(jsonb)', 'when ''TENDER'' then', 'when ''LOAD'' then perform ops.fn_load_decide(w.item::uuid, v_yes, p ->> ''provider'', v_note);
    when ''TENDER'' then'),
    ('ops.fn_waiting(uuid)', 'union all select ''ORDERS'', ''TENDER''', 'union all select ''ORDERS'', ''LOAD'', l.id::text, ops.fn_load_label(l.id), null, null, l.sent_by, l.sent_at, ''/shipments/load/'' || l.id, ''APPROVE'', ''REFUSE'' from ops.load_plan l where l.tenant_id = p_tenant and l.status = ''SENT''
    union all select ''ORDERS'', ''TENDER''')
  ) x (fn, was, now) loop
    v := pg_get_functiondef(r.fn::regprocedure);
    if length(v) - length(replace(v, r.was, '')) <> length(r.was) then raise exception '%: % was not found once', r.fn, r.was; end if;
    execute replace(v, r.was, r.now);
  end loop;
end $do$;

select public.fn_app_change_note('Shipments', 'STEP 3: the Logistics team loads open shipping requests on a shipment, chooses the equipment with its quantity, and gets the shipment number. With several service providers the Logistics Manager or Director assigns one first. The equipment stands behind the number of every shipment, and the rates offered stand beside the equipment that was used.');
