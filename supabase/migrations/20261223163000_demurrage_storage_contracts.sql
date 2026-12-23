-- My MAP counts down the free days of a container (demurrage) and counts up the days goods are stored at the port of arrival.
-- What it needs is typed on the page of the shipment, comes from the workflow forms, or from the contract the shipment travels under.
-- Contracts and published tariffs keep the free days and the price per day once. What is typed on the shipment wins.
-- Additive: three tables, columns that may stay empty, new functions, and fn_my_map also gives "port".

alter table ops.shipment_cargo
  add column if not exists demurrage_per_day numeric(18,4) check (demurrage_per_day >= 0),
  add column if not exists demurrage_currency text references md.cur (cur_code) on update cascade,
  add column if not exists storage_free_days integer check (storage_free_days between 0 and 365),
  add column if not exists storage_per_day numeric(18,4) check (storage_per_day >= 0),
  add column if not exists storage_currency text references md.cur (cur_code) on update cascade;
create index if not exists ix_shipment_cargo_demurrage_currency on ops.shipment_cargo (demurrage_currency) where demurrage_currency is not null;
create index if not exists ix_shipment_cargo_storage_currency on ops.shipment_cargo (storage_currency) where storage_currency is not null;
comment on column ops.shipment_cargo.free_days is 'Days the shipping line gives without demurrage, counted from the actual arrival.';
comment on column ops.shipment_cargo.demurrage_per_day is 'Demurrage for one day after the free days, for the whole shipment (all containers together).';
comment on column ops.shipment_cargo.demurrage_currency is 'Currency of demurrage_per_day (md.cur.cur_code).';
comment on column ops.shipment_cargo.storage_free_days is 'Days the port stores the goods without a charge, counted from the actual arrival.';
comment on column ops.shipment_cargo.storage_per_day is 'Storage for one day after the free storage days, for the whole shipment.';
comment on column ops.shipment_cargo.storage_currency is 'Currency of storage_per_day (md.cur.cur_code).';

create table ops.contract (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid references core.organizations (company_id),
  party_kind text not null check (party_kind in ('LINE', 'PORT', 'FORWARDER', 'OTHER')),
  party_name text not null check (length(trim(party_name)) between 1 and 200),
  contract_no text check (length(contract_no) <= 100),
  valid_from date not null,
  valid_to date check (valid_to >= valid_from),
  currency text not null references md.cur (cur_code) on update cascade,
  doc_path text check (length(doc_path) <= 500),
  doc_name text check (length(doc_name) <= 300),
  note text check (length(note) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table ops.contract is 'Contracts with shipping lines, ports and forwarders, and published tariffs (tenant_id empty: every organization may use them).';
comment on column ops.contract.tenant_id is 'The organization whose contract it is. Empty = a published tariff, kept by the portal admins.';
comment on column ops.contract.doc_path is 'The signed document in the storage bucket "documents".';
create index ix_contract_tenant_id on ops.contract (tenant_id) where tenant_id is not null;
create index ix_contract_currency on ops.contract (currency);

create table ops.tariff_line (
  id uuid primary key default gen_random_uuid(),
  contract_id uuid not null references ops.contract (id) on delete cascade,
  tenant_id uuid references core.organizations (company_id),
  svc_code text not null check (svc_code in ('DDEM', 'DSTG')),
  port_code text references md.unl (unl_code) on update cascade,
  container_size text check (container_size in ('20', '40', '45')),
  basis text not null default 'CONTAINER' check (basis in ('CONTAINER', 'SHIPMENT')),
  free_days integer not null check (free_days between 0 and 365)
);
comment on table ops.tariff_line is 'What a contract or tariff gives and charges: service, port, container size, free days. The prices are in ops.tariff_step.';
comment on column ops.tariff_line.svc_code is 'Service of md.svc: DDEM demurrage, DSTG storage.';
comment on column ops.tariff_line.port_code is 'Port of arrival (md.unl). Empty = every port.';
comment on column ops.tariff_line.container_size is 'Length in feet. Empty = every size.';
create unique index ux_tariff_line on ops.tariff_line (contract_id, svc_code, coalesce(port_code, ''), coalesce(container_size, ''));
create index ix_tariff_line_tenant_id on ops.tariff_line (tenant_id) where tenant_id is not null;
create index ix_tariff_line_port_code on ops.tariff_line (port_code) where port_code is not null;

create table ops.tariff_step (
  line_id uuid not null references ops.tariff_line (id) on delete cascade,
  tenant_id uuid references core.organizations (company_id),
  from_day integer not null check (from_day between 1 and 999),
  per_day numeric(18,4) not null check (per_day >= 0),
  primary key (line_id, from_day)
);
comment on table ops.tariff_step is 'Price per day of a tariff line from a day on, until the next step begins. Day 1 is the first day after the arrival.';
create index ix_tariff_step_tenant_id on ops.tariff_step (tenant_id) where tenant_id is not null;

do $$
declare t text; own text := '((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any(coalesce((select public.fn_director_companies()), ''{}''::uuid[])))';
begin
  foreach t in array array['contract', 'tariff_line', 'tariff_step'] loop
    execute format('alter table ops.%I enable row level security', t);
    execute format('revoke all on ops.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on ops.%I to authenticated', t);
    execute format('grant all on ops.%I to service_role', t);
    execute format('create policy tenant_rw on ops.%I for all to authenticated using %s with check %s', t, own, own);
    execute format('create policy published_read on ops.%I for select to authenticated using (tenant_id is null)', t);
    execute format('create policy "work: read" on ops.%I as restrictive for select to authenticated using ((select public.fn_has_work()))', t);
    execute format('create policy "managers: add" on ops.%I as restrictive for insert to authenticated with check ((select public.fn_is_manager()))', t);
    execute format('create policy "managers: change" on ops.%I as restrictive for update to authenticated using ((select public.fn_is_manager()))', t);
    execute format('create policy "managers: remove" on ops.%I as restrictive for delete to authenticated using ((select public.fn_is_manager()))', t);
  end loop;
end $$;
select audit.fn_attach('ops.contract', '{updated_at}');
select audit.fn_attach('ops.tariff_line', '{}');
select audit.fn_attach('ops.tariff_step', '{}');

alter table ops.shipment_cargo
  add column demurrage_contract_id uuid references ops.contract (id),
  add column storage_contract_id uuid references ops.contract (id),
  add column container_size text check (container_size in ('20', '40', '45')),
  add column container_count integer check (container_count between 1 and 9999);
comment on column ops.shipment_cargo.demurrage_contract_id is 'Contract or tariff the free days and demurrage come from, when they are not typed.';
comment on column ops.shipment_cargo.storage_contract_id is 'Contract or tariff the storage comes from, when it is not typed.';
create index ix_shipment_cargo_demurrage_contract on ops.shipment_cargo (demurrage_contract_id) where demurrage_contract_id is not null;
create index ix_shipment_cargo_storage_contract on ops.shipment_cargo (storage_contract_id) where storage_contract_id is not null;

create function public.fn_contracts()
returns jsonb
language sql stable security invoker set search_path to ''
as $$
  select coalesce(jsonb_agg(to_jsonb(c) - 'created_at' - 'updated_at' || jsonb_build_object(
      'may_change', public.fn_is_manager() and (public.is_platform_admin() or c.tenant_id is not null),
      'lines', (select coalesce(jsonb_agg(jsonb_build_object('svc', l.svc_code, 'port', l.port_code, 'size', l.container_size, 'basis', l.basis, 'free', l.free_days,
          'steps', (select coalesce(jsonb_agg(jsonb_build_object('from', p.from_day, 'price', p.per_day) order by p.from_day), '[]'::jsonb) from ops.tariff_step p where p.line_id = l.id))
          order by l.svc_code, l.port_code nulls first, l.container_size nulls first), '[]'::jsonb) from ops.tariff_line l where l.contract_id = c.id))
    order by c.party_name, c.valid_from desc), '[]'::jsonb)
  from ops.contract c
$$;

create function public.fn_contract_save(p_id uuid, p_data jsonb)
returns uuid
language plpgsql security invoker set search_path to ''
as $$
declare v_id uuid; ten uuid; x jsonb; v_line uuid; v_free int; v_first int;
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
    update ops.contract c set party_kind = p_data ->> 'party_kind', party_name = trim(p_data ->> 'party_name'), contract_no = nullif(trim(p_data ->> 'contract_no'), ''),
      valid_from = (p_data ->> 'valid_from')::date, valid_to = nullif(p_data ->> 'valid_to', '')::date, currency = p_data ->> 'currency',
      note = nullif(trim(p_data ->> 'note'), ''), updated_at = now()
    where c.id = p_id returning c.id, c.tenant_id into v_id, ten;
    if v_id is null then raise exception 'Contract not found'; end if;
    delete from ops.tariff_line l where l.contract_id = v_id;
  end if;
  for x in select * from jsonb_array_elements(coalesce(p_data -> 'lines', '[]'::jsonb)) loop
    v_free := nullif(x ->> 'free', '')::int;
    if v_free is null or v_free not between 0 and 365 then raise exception 'Free days must be between 0 and 365'; end if;
    select min((e ->> 'from')::int) into v_first from jsonb_array_elements(coalesce(x -> 'steps', '[]'::jsonb)) e;
    -- a day that is charged without a price would make the cost too low
    if v_first > v_free + 1 then raise exception 'The first price must begin on the day after the free days'; end if;
    if exists (select 1 from jsonb_array_elements(coalesce(x -> 'steps', '[]'::jsonb)) e group by e ->> 'from' having count(*) > 1) then raise exception 'Two prices begin on the same day'; end if;
    if exists (select 1 from ops.tariff_line l where l.contract_id = v_id and l.svc_code = x ->> 'svc' and l.port_code is not distinct from nullif(x ->> 'port', '')
        and l.container_size is not distinct from nullif(x ->> 'size', '')) then raise exception 'Two lines are for the same service, port and container size'; end if;
    insert into ops.tariff_line (contract_id, tenant_id, svc_code, port_code, container_size, basis, free_days)
    values (v_id, ten, x ->> 'svc', nullif(x ->> 'port', ''), nullif(x ->> 'size', ''), coalesce(nullif(x ->> 'basis', ''), 'CONTAINER'), v_free) returning id into v_line;
    insert into ops.tariff_step (line_id, tenant_id, from_day, per_day)
    select v_line, ten, (e ->> 'from')::int, (e ->> 'price')::numeric from jsonb_array_elements(coalesce(x -> 'steps', '[]'::jsonb)) e;
  end loop;
  return v_id;
end $$;

create function public.fn_contract_document(p_id uuid, p_path text, p_name text)
returns void
language plpgsql security invoker set search_path to ''
as $$
begin
  update ops.contract c set doc_path = p_path, doc_name = p_name, updated_at = now()
  where c.id = p_id and (p_path is null or p_path like c.tenant_id::text || '/contracts/' || c.id::text || '/%');
  if not found then raise exception 'Contract not found'; end if;
end $$;

create function public.fn_contract_delete(p_id uuid)
returns void
language plpgsql security invoker set search_path to ''
as $$
begin
  if exists (select 1 from ops.shipment_cargo c where p_id in (c.demurrage_contract_id, c.storage_contract_id)) then raise exception 'Shipments use this contract. Set its last day instead.'; end if;
  delete from ops.contract c where c.id = p_id;
  if not found then raise exception 'Contract not found'; end if;
end $$;

-- The line of a contract for a service at a port on a day: the one that names the port and the size wins over one for all.
create function ops.fn_tariff(p_contract uuid, p_svc text, p_port text, p_size text, p_day date)
returns table (free_days integer, currency text, label text, basis text, steps jsonb)
language sql stable security definer set search_path to ''
as $$
  select l.free_days, c.currency, concat_ws(' ', c.party_name, c.contract_no), l.basis,
    (select jsonb_agg(jsonb_build_object('from', p.from_day, 'price', p.per_day) order by p.from_day) from ops.tariff_step p where p.line_id = l.id)
  from ops.contract c join ops.tariff_line l on l.contract_id = c.id
  where c.id = p_contract and l.svc_code = p_svc and p_day >= c.valid_from and (c.valid_to is null or p_day <= c.valid_to)
    and (l.port_code is null or l.port_code = p_port) and (l.container_size is null or l.container_size = p_size)
  order by (l.port_code is not null) desc, (l.container_size is not null) desc limit 1
$$;
revoke all on function ops.fn_tariff(uuid, text, text, text, date) from public, anon, authenticated;

-- "at" the arrival, "out" when the goods left the port, "back" when the empty containers were returned
create or replace function ops.fn_port_days(p_shipment uuid)
returns jsonb
language sql stable security definer set search_path to ''
as $$
  select jsonb_build_object('at', m.at,
      'out', coalesce(m.gone, m.delivered, done.at), 'back', coalesce(m.back, done.at),
      'free', coalesce(c.free_days, d.free_days), 'day', c.demurrage_per_day, 'cur', case when c.demurrage_per_day is null then d.currency else c.demurrage_currency end,
      'store_free', coalesce(c.storage_free_days, t.free_days), 'store_day', c.storage_per_day, 'store_cur', case when c.storage_per_day is null then t.currency else c.storage_currency end)
    -- prices of the contract, for one container or the shipment, and how many times they count
    || case when c.demurrage_per_day is null and d.steps is not null then jsonb_build_object('steps', d.steps, 'units', case d.basis when 'SHIPMENT' then 1 else c.container_count end) else '{}'::jsonb end
    || case when c.storage_per_day is null and t.steps is not null then jsonb_build_object('store_steps', t.steps, 'store_units', case t.basis when 'SHIPMENT' then 1 else c.container_count end) else '{}'::jsonb end
    || jsonb_strip_nulls(jsonb_build_object('src', case when c.demurrage_per_day is null then d.label end, 'store_src', case when c.storage_per_day is null then t.label end))
  from public.shipments s
  left join ops.shipment_cargo c on c.shipment_id = s.id
  cross join lateral (select max(x.actual_at) filter (where x.event_code = 'ARRIVAL') as at,
      max(x.actual_at) filter (where x.event_code = 'GATE_OUT') as gone,
      min(x.actual_at) filter (where x.event_code in ('DELIVERED', 'RECEIVED', 'ARRIVED_SITE')) as delivered,
      max(x.actual_at) filter (where x.event_code = 'EMPTY_RETURNED') as back
    from ops.milestone x where x.shipment_id = s.id) m
  cross join lateral (select case when s.status = 'COMPLETED' then coalesce(s.completed_at, s.updated_at) end as at) done
  left join lateral ops.fn_tariff(c.demurrage_contract_id, 'DDEM', s.port_of_discharge, c.container_size, m.at::date) d on true
  left join lateral ops.fn_tariff(c.storage_contract_id, 'DSTG', s.port_of_discharge, c.container_size, m.at::date) t on true
  where s.id = p_shipment
$$;

revoke all on function ops.fn_port_days(uuid) from public, anon, authenticated;
comment on function ops.fn_port_days(uuid) is 'Free days, storage and their prices of one shipment. Only public.fn_my_map calls it, after checking who asks.';

create or replace function public.fn_shipment_port_days(p_shipment uuid)
returns jsonb
language sql stable security invoker set search_path to ''
as $$
  select jsonb_build_object('at', a.actual_at, 'out', g.actual_at, 'back', b.actual_at,
    'free', c.free_days, 'day', c.demurrage_per_day, 'cur', c.demurrage_currency,
    'store_free', c.storage_free_days, 'store_day', c.storage_per_day, 'store_cur', c.storage_currency,
    'contract', c.demurrage_contract_id, 'store_contract', c.storage_contract_id, 'size', c.container_size, 'count', c.container_count)
  from public.shipments s
  join public.modules m on m.id = s.module_id and m.direction::text = 'INBOUND' and m.scope::text <> 'LOCAL'
  left join ops.shipment_cargo c on c.shipment_id = s.id
  left join ops.milestone a on a.shipment_id = s.id and a.event_code = 'ARRIVAL'
  left join ops.milestone g on g.shipment_id = s.id and g.event_code = 'GATE_OUT'
  left join ops.milestone b on b.shipment_id = s.id and b.event_code = 'EMPTY_RETURNED'
  where s.id = p_shipment
$$;

create or replace function public.fn_shipment_port_days_save(p_shipment uuid, p_data jsonb)
returns jsonb
language plpgsql security invoker set search_path to ''
as $$
declare
  v_contract uuid := nullif(p_data ->> 'contract', '')::uuid; v_store_contract uuid := nullif(p_data ->> 'store_contract', '')::uuid; v_count int := nullif(p_data ->> 'count', '')::int;
  ten uuid; arrived timestamptz;
  v_free int := nullif(p_data ->> 'free', '')::int; v_store_free int := nullif(p_data ->> 'store_free', '')::int;
  v_day numeric := nullif(p_data ->> 'day', '')::numeric; v_store_day numeric := nullif(p_data ->> 'store_day', '')::numeric;
  v_cur text := nullif(upper(trim(p_data ->> 'cur')), ''); v_store_cur text := nullif(upper(trim(p_data ->> 'store_cur')), '');
  gone timestamptz := nullif(p_data ->> 'out', '')::timestamptz; back timestamptz := nullif(p_data ->> 'back', '')::timestamptz;
begin
  select s.tenant_id into ten from public.shipments s where s.id = p_shipment;
  if ten is null then raise exception 'Shipment not found'; end if;
  if v_free not between 0 and 365 or v_store_free not between 0 and 365 then raise exception 'Free days must be between 0 and 365'; end if;
  if v_day < 0 or v_store_day < 0 then raise exception 'A price cannot be negative'; end if;
  if (v_day is not null and v_cur is null) or (v_store_day is not null and v_store_cur is null) then raise exception 'Choose the currency of the price'; end if;
  if v_count not between 1 and 9999 then raise exception 'Enter how many containers there are'; end if;
  -- of this organization, or a published tariff
  if exists (select 1 from unnest(array[v_contract, v_store_contract]) k where k is not null
      and not exists (select 1 from ops.contract o where o.id = k and (o.tenant_id is null or o.tenant_id = ten))) then raise exception 'Contract not found'; end if;
  if gone > now() + interval '1 day' or back > now() + interval '1 day' then raise exception 'An actual date cannot be in the future'; end if;
  select x.actual_at into arrived from ops.milestone x where x.shipment_id = p_shipment and x.event_code = 'ARRIVAL';
  if gone < arrived or back < coalesce(gone, arrived) then raise exception 'These dates are not in the right order'; end if;
  insert into ops.shipment_cargo as c (shipment_id, tenant_id, free_days, demurrage_per_day, demurrage_currency, storage_free_days, storage_per_day, storage_currency,
    demurrage_contract_id, storage_contract_id, container_size, container_count)
  values (p_shipment, ten, v_free, v_day, v_cur, v_store_free, v_store_day, v_store_cur,
    v_contract, v_store_contract, nullif(p_data ->> 'size', ''), v_count)
  on conflict (shipment_id) do update set free_days = excluded.free_days, demurrage_per_day = excluded.demurrage_per_day, demurrage_currency = excluded.demurrage_currency,
    storage_free_days = excluded.storage_free_days, storage_per_day = excluded.storage_per_day, storage_currency = excluded.storage_currency,
    demurrage_contract_id = excluded.demurrage_contract_id, storage_contract_id = excluded.storage_contract_id, container_size = excluded.container_size,
    container_count = excluded.container_count, updated_at = now();
  insert into ops.milestone as x (shipment_id, tenant_id, event_code, actual_at, source)
  values (p_shipment, ten, 'GATE_OUT', gone, 'MANUAL'), (p_shipment, ten, 'EMPTY_RETURNED', back, 'MANUAL')
  on conflict (shipment_id, event_code) do update set actual_at = excluded.actual_at, source = excluded.source, updated_at = now()
    where x.actual_at is distinct from excluded.actual_at;
  return public.fn_shipment_port_days(p_shipment);
end $$;
revoke all on function public.fn_shipment_port_days(uuid), public.fn_shipment_port_days_save(uuid, jsonb) from public, anon;
grant execute on function public.fn_shipment_port_days(uuid), public.fn_shipment_port_days_save(uuid, jsonb) to authenticated, service_role;
revoke all on function public.fn_contracts(), public.fn_contract_save(uuid, jsonb), public.fn_contract_document(uuid, text, text), public.fn_contract_delete(uuid) from public, anon;
grant execute on function public.fn_contracts(), public.fn_contract_save(uuid, jsonb), public.fn_contract_document(uuid, text, text), public.fn_contract_delete(uuid) to authenticated, service_role;

create or replace function public.fn_my_map(p_company uuid DEFAULT NULL::uuid, p_routes boolean DEFAULT true) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare v_admin boolean := public.is_platform_admin(); v_dir uuid[] := public.fn_director_companies(); v_t uuid := public.current_tenant_id(); r jsonb;
  v_scope uuid[] := case when v_admin then case when p_company is not null then array[p_company] end
    when cardinality(v_dir) > 0 then case when p_company is null then v_dir else array(select unnest(v_dir) intersect select p_company) end
    else array[v_t] end;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  -- an organization keeps its sample shipments only until it has a real one with its ports filled in
  with live as materialized (
    select * from ops.fn_map_shipments(v_scope)
  ), sh as (
    select m.* from public.map_shipments m
    where (v_scope is null or m.tenant_id = any(v_scope))
      and not (m.is_sample and exists (select 1 from live where live.tenant_id = m.tenant_id and live.origin_code is not null and live.dest_code is not null))
    union all
    select live.* from live
  ), car as (
    select distinct sh.carrier_key, sh.carrier_kind from sh where sh.carrier_key is not null and sh.carrier_key not like 'EST-%'
  ), pos as (
    select car.carrier_key as key, car.carrier_kind as kind,
      coalesce(md.vessel_name, ad.flight_number, sc.name) as name,
      coalesce(md.call_sign, ad.callsign, sc.ident) as ident,
      coalesce(md.latitude, ad.latitude, sc.lat) as lat, coalesce(md.longitude, ad.longitude, sc.lon) as lon,
      coalesce(md.heading_deg, ad.heading_deg, sc.heading) as heading,
      coalesce(md.speed_knots * 1.852, ad.speed_kmh, sc.speed) as speed_kmh,
      ad.altitude_m,
      coalesce(md.navigation_status, ad.flight_status, sc.state) as nav,
      coalesce(md.departure_port, ad.origin_airport, case when sc.leg = 'B' then sc.dest_code else sc.origin_code end) as from_code,
      coalesce(md.destination_port, ad.destination_airport, case when sc.leg = 'B' then sc.origin_code else sc.dest_code end) as to_code,
      coalesce(md.eta, ad.estimated_arrival, sc.eta) as eta,
      coalesce(md.position_at, ad.position_at, sc.updated_at) as position_at,
      sc.state, sc.leg, sc.progress, sc.route, sc.operator,
      coalesce(md.vessel_type, sc.extra->>'type') as vessel_type,
      coalesce((md.raw_payload->>'sample')::boolean, (ad.raw_payload->>'sample')::boolean, sc.key is not null) as is_sample,
      (select jsonb_agg(jsonb_build_array(tp.latitude, tp.longitude) order by tp.at) from intel.track_points tp
        where tp.record_key = car.carrier_key and tp.at > now() - interval '30 days') as trail
    from car
    left join intel.maritime_data md on car.carrier_kind = 'VESSEL' and md.record_key = car.carrier_key
    left join intel.aviation_data ad on car.carrier_kind = 'FLIGHT' and ad.record_key = car.carrier_key
    left join public.map_sim_carriers sc on sc.key = car.carrier_key
  )
  select jsonb_build_object(
    'is_admin', v_admin or cardinality(v_dir) > 0, 'is_director', not v_admin and cardinality(v_dir) > 0, 'now', now(),
    'shipments', coalesce((select jsonb_agg(jsonb_build_object(
        'id', sh.id, 'company_id', sh.tenant_id, 'company', co.legal_name_en, 'acid', sh.acid, 'reference', sh.reference, 'shipment_id', sh.shipment_id,
        'direction', sh.direction, 'module', sh.module_code, 'mode', sh.mode, 'status', sh.status, 'status_at', sh.status_at,
        'carrier_key', sh.carrier_key, 'carrier_kind', sh.carrier_kind, 'carrier_name', sh.carrier_name, 'carrier_ident', sh.carrier_ident,
        'voyage', sh.voyage, 'bl_awb', sh.bl_awb, 'containers', to_jsonb(sh.containers),
        'origin_code', sh.origin_code, 'origin', coalesce(po.name, uo.unl_name), 'origin_country', coalesce(po.country_code, uo.cnt_code),
        'dest_code', sh.dest_code, 'dest', coalesce(pd.name, ud.unl_name), 'dest_country', coalesce(pd.country_code, ud.cnt_code),
        'customs', coalesce(pc.name, uc.unl_name), 'customs_code', sh.customs_code, 'place_code', sh.place_code, 'place', coalesce(pp.name, up.unl_name),
        'place_kind', coalesce(pp.kind, case when up.seaport and sh.mode <> 'AIR' then 'PORT' when up.airport then 'AIRPORT' when up.unl_code is not null then 'SITE' end),
        'lat', case when sh.status = 'IN_TRANSIT' and pos.lat is not null then pos.lat else sh.lat end,
        'lon', case when sh.status = 'IN_TRANSIT' and pos.lon is not null then pos.lon else sh.lon end,
        'shipper', sh.shipper, 'consignee', sh.consignee, 'goods', sh.goods, 'hs_code', sh.hs_code,
        'packages', sh.packages, 'gross_kg', sh.gross_kg, 'cbm', sh.cbm, 'incoterm', sh.incoterm,
        'value', sh.value_amount, 'currency', sh.currency, 'etd', sh.etd, 'eta', sh.eta, 'is_sample', sh.is_sample,
        'lsp', pos.operator,
        -- a real shipment under way: the page estimates where it is from its ports and dates
        'ends', case when not sh.is_sample and sh.carrier_key like 'EST-%' then jsonb_build_array(uo.lat, uo.lon, ud.lat, ud.lon) end,
        -- free days and storage at the port of arrival; a sample shows days only, never an amount
        'port', case when sh.direction = 'IMPORT' then case when sh.is_sample
          then case when sh.mode <> 'LAND' and sh.status in ('ARRIVED', 'AT_CUSTOMS', 'CLEARED', 'DELIVERED') then jsonb_build_object('at', least(sh.eta, sh.status_at),
            'out', case when sh.status = 'DELIVERED' then sh.status_at end, 'back', case when sh.status = 'DELIVERED' then sh.status_at end,
            'free', case when sh.mode = 'SEA' then 14 end, 'store_free', 5) end
          else ops.fn_port_days(sh.shipment_id) end end,
        'cx', coalesce(sh.customs, case when sh.is_sample then public.fn_map_sample_customs(sh.direction, sh.status, sh.reference, sh.hs_code, sh.value_amount, sh.currency, sh.mode) end)
      ) order by sh.eta) from sh
      left join core.organizations co on co.company_id = sh.tenant_id
      left join public.map_places po on po.code = sh.origin_code
      left join public.map_places pd on pd.code = sh.dest_code
      left join public.map_places pc on pc.code = sh.customs_code
      left join public.map_places pp on pp.code = sh.place_code
      left join md.unl uo on uo.unl_code = sh.origin_code
      left join md.unl ud on ud.unl_code = sh.dest_code
      left join md.unl uc on uc.unl_code = sh.customs_code
      left join md.unl up on up.unl_code = sh.place_code
      left join pos on pos.key = sh.carrier_key), '[]'::jsonb),
    'carriers', coalesce((select jsonb_agg(jsonb_build_object(
        'key', pos.key, 'kind', pos.kind, 'name', pos.name, 'ident', pos.ident, 'operator', pos.operator, 'vessel_type', pos.vessel_type,
        'lat', pos.lat, 'lon', pos.lon, 'heading', pos.heading, 'speed_kmh', round(pos.speed_kmh::numeric, 1), 'altitude_m', pos.altitude_m,
        'nav', pos.nav, 'state', pos.state, 'leg', pos.leg, 'progress', pos.progress,
        'from_code', pos.from_code, 'from', pf.name, 'to_code', pos.to_code, 'to', pt.name,
        'eta', pos.eta, 'position_at', pos.position_at, 'route', case when p_routes then pos.route end, 'trail', case when p_routes then pos.trail end, 'is_sample', pos.is_sample))
      from pos left join public.map_places pf on pf.code = pos.from_code left join public.map_places pt on pt.code = pos.to_code
      where pos.lat is not null), '[]'::jsonb),
    'companies', case when v_admin or cardinality(v_dir) > 0 then coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name) order by x.name)
        from (select distinct co.company_id as id, co.legal_name_en as name from (select tenant_id from public.map_shipments union select s.tenant_id from public.shipments s where not s.is_test and s.status <> 'CANCELLED') m
          join core.organizations co on co.company_id = m.tenant_id where v_admin or m.tenant_id = any(v_dir)) x), '[]'::jsonb) end
  ) into r;
  return r;
end $$;

-- A form field can pick from the new tables under their own names.
do $$
declare f text := pg_get_functiondef('public.fn_app_tables(text)'::regprocedure); a text := '    (''goods_services.price_list'', ''Price lists'',';
begin
  if position(a in f) = 0 then raise exception 'fn_app_tables is not as expected'; end if;
  execute replace(f, a, '    (''ops.contract'', ''Contracts'', ''Finance'', ''party_name'', ''contract_no,valid_from,valid_to''),
    (''ops.tariff_line'', ''Tariff lines'', ''Finance'', ''id'', ''svc_code,port_code,container_size,free_days''),
    (''ops.tariff_step'', ''Tariff prices'', ''Finance'', ''line_id'', ''from_day,per_day''),
' || a);
end $$;
