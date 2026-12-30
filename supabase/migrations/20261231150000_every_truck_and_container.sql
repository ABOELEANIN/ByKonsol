-- Every truck and every container of a shipment has its own line, with the details of its type (owner, 30 December 2026; docs/adr/0080).
-- A line is a row of ops.consignment_unit, which had the containers already: demurrage and storage read the same rows.
set local lock_timeout = '5s';

create or replace function pg_temp.change(p_fn regprocedure, variadic p_pairs text[]) returns void language plpgsql as $function$
declare d text := pg_get_functiondef(p_fn); i int;
begin
  for i in 1 .. cardinality(p_pairs) by 2 loop
    if length(d) - length(replace(d, p_pairs[i], '')) <> length(p_pairs[i]) then raise exception '%: % was not found once', p_fn, p_pairs[i]; end if;
    d := replace(d, p_pairs[i], p_pairs[i + 1]);
  end loop;
  execute d;
end $function$;

alter table ops.consignment_unit
  add column if not exists line_no smallint check (line_no > 0),
  add column if not exists party_id uuid references core.organizations (organization_id) on delete set null,
  add column if not exists loading_on date,
  add column if not exists etd date,
  add column if not exists eta timestamptz,
  add column if not exists driver_name text check (length(driver_name) <= 120),
  add column if not exists driver_phone text check (length(driver_phone) <= 30),
  add column if not exists temperature_c numeric(5, 1) check (temperature_c between -90 and 60),
  add column if not exists oversize text check (length(oversize) <= 200),
  add column if not exists last_cargo text check (length(last_cargo) <= 200);
create index if not exists ix_ops_unit_party on ops.consignment_unit (party_id) where party_id is not null;
comment on table ops.consignment_unit is 'One row for each container or truck of a shipment. Of a truck (unit_type TRAILER) container_no is the truck number and size_type its type: DBB, JMB, TRC.';
comment on column ops.consignment_unit.line_no is 'Its place among the equipment planned for the shipment';
comment on column ops.consignment_unit.party_id is 'The shipper or consignee it is for; empty: all of them';
comment on column ops.consignment_unit.loading_on is 'The day a truck is loaded, as the booking says';
comment on column ops.consignment_unit.etd is 'The day a truck leaves, as the booking says';
comment on column ops.consignment_unit.eta is 'When a truck arrives, as the booking says; at home with its hour';
comment on column ops.consignment_unit.temperature_c is 'The temperature a reefer is set to, in degrees Celsius';
comment on column ops.consignment_unit.oversize is 'What stands out of an open top or a flat rack';
comment on column ops.consignment_unit.last_cargo is 'What a tank carried before';

-- A shipment without a load plan: the number of containers it was said to have counts until as many are known, so filling in one of two leaves two
select pg_temp.change('ops.fn_equipment(uuid)', $a$old as (select c.code, c.n from c where c.code is not null$a$, $b$fewer as (select 1 from g where g.container_size is not null and g.container_count > (select coalesce(sum(c.n), 0) from c where c.code is not null)),
    old as (select c.code, c.n from c where c.code is not null and not exists (select 1 from fewer)$b$,
  $a$and g.container_count > 0 and not exists (select 1 from c where c.code is not null)$a$, $b$and exists (select 1 from fewer)$b$);

-- Which details a type of equipment has, and which of them are needed
create function ops.fn_unit_fields(p_code text, p_home boolean) returns jsonb language sql immutable set search_path to '' as $$
  select case when p_code !~ '^[0-9]' then jsonb_build_object('kind', 'TRUCK', 'show', case when p_home then '["no", "loading", "etd", "eta", "driver", "phone"]' else '["no", "loading", "etd", "eta", "driver", "phone", "seal"]' end::jsonb, 'need', '["no", "loading", "etd", "eta"]'::jsonb)
    else jsonb_build_object('kind', 'CONTAINER',
      'show', '["no", "seal", "gross", "tare", "vgm"]'::jsonb || case when p_code ~ 'RF$' then '["temperature"]' when p_code ~ '(OT|FR)$' then '["oversize"]' when p_code ~ 'TK$' then '["last_cargo"]' else '[]' end::jsonb,
      'need', case when p_code ~ 'RF$' then '["no", "temperature"]' else '["no"]' end::jsonb) end
$$;

-- One line for each planned piece, filled with the row it has. A truck of a booking made before the lines keeps what the booking says.
create function ops.fn_booking_units(p_shipment uuid) returns jsonb language sql stable security definer set search_path to '' as $$
  with s as (select x.id, m.code::text in ('LIN', 'LOU') as home, ops.fn_mot(l.mode) = 'ROAD' as road, l.vessel_or_flight as no, ops.fn_booking_day(l.voyage)::date as loading
      from public.shipments x join public.modules m on m.id = x.module_id left join ops.leg l on l.shipment_id = x.id and l.seq = 1 where x.id = p_shipment),
    plan as (select e.code, k::int as k, row_number() over (order by e.place, e.code, k)::int as n
      from ops.fn_equipment(p_shipment) e cross join s cross join lateral generate_series(1, least(trunc(e.quantity), 200)::int) k
      where e.code not in ('CBM', 'KGM') and (e.code ~ '^[0-9]' or s.road)),
    unit as (select u.*, coalesce(ops.fn_size_said(u.size_type), u.size_type, (select p.code from plan p order by p.n limit 1)) as code from ops.consignment_unit u
        where u.shipment_id = p_shipment and exists (select 1 from plan) and u.unit_type = case when (select p.code from plan p order by p.n limit 1) ~ '^[0-9]' then 'CONTAINER' else 'TRAILER' end),
    -- a row keeps the line it was saved on; the others take the free lines of their type, one after the other
    own as (select distinct on (p.n) u.id, p.n from unit u join plan p on p.n = u.line_no and p.code = u.code order by p.n, u.id),
    free as (select p.n, p.code, row_number() over (partition by p.code order by p.n) as k from plan p where not exists (select 1 from own o where o.n = p.n)),
    rest as (select u.id, u.code, row_number() over (partition by u.code order by u.line_no nulls last, u.container_no, u.id) as k from unit u where not exists (select 1 from own o where o.id = u.id)),
    have as (select u.*, coalesce(o.n, f.n) as n, r.k from unit u left join own o on o.id = u.id left join rest r on r.id = u.id left join free f on f.code = r.code and f.k = r.k),
    line as (select coalesce(p.code, h.code) as code, coalesce(p.n, 1000 + h.k) as n, h.id, h.container_no, h.party_id, h.loading_on, h.etd, h.eta, h.driver_name, h.driver_phone, h.seal_no, h.gross_kg, h.tare_kg, h.vgm_kg, h.temperature_c, h.oversize, h.last_cargo,
        s.home, p.n = 1 and s.road and s.no is not null and not exists (select 1 from have x where x.loading_on is not null) as old, s.no, s.loading
      from plan p full join have h on h.n = p.n cross join s)
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'code', x.code, 'n', x.at) || ops.fn_unit_fields(x.code, x.home) || jsonb_build_object('party', x.party_id,
      'now', jsonb_build_object('no', case when x.old then x.no else x.container_no end, 'loading', case when x.old then x.loading else x.loading_on end,
        'etd', case when x.old then (ops.fn_booking_details(p_shipment) ->> 'etd')::timestamptz::date else x.etd end, 'eta', case when x.old then (ops.fn_booking_details(p_shipment) ->> 'eta')::timestamptz else x.eta end,
        'driver', x.driver_name, 'phone', x.driver_phone, 'seal', x.seal_no, 'gross', x.gross_kg, 'tare', x.tare_kg, 'vgm', x.vgm_kg, 'temperature', x.temperature_c, 'oversize', x.oversize, 'last_cargo', x.last_cargo)) order by x.at), '[]')
  from (select l.*, row_number() over (order by l.n, l.id)::int as at from line l) x
$$;

-- Saves the lines: each one belongs to a planned piece. What a line does not send stays as it is.
create function ops.fn_booking_units_write(p_shipment uuid, p_units jsonb) returns void language plpgsql security definer set search_path to '' as $$
declare v_tenant uuid := (select s.tenant_id from public.shipments s where s.id = p_shipment); v_now jsonb := ops.fn_booking_units(p_shipment); u jsonb; l jsonb; v jsonb; v_no text; v_id uuid; v_party uuid; v_home boolean := (ops.fn_booking_fields(p_shipment) ->> 'home')::boolean;
begin
  if jsonb_typeof(p_units) is distinct from 'array' or (select count(distinct x ->> 'n') <> count(*) from jsonb_array_elements(p_units) x) then raise exception 'This line does not belong to the shipment' using errcode = 'BKORD'; end if;
  -- two lines may change their numbers with each other
  update ops.consignment_unit c set container_no = null from jsonb_array_elements(p_units) x join jsonb_array_elements(v_now) o on o ->> 'n' = x ->> 'n' where c.id = (o ->> 'id')::uuid and c.shipment_id = p_shipment and x -> 'now' ? 'no';
  for u in select x from jsonb_array_elements(p_units) x order by (x ->> 'n')::int loop
    l := (select x from jsonb_array_elements(v_now) x where x ->> 'n' = u ->> 'n');
    if l is null or l ->> 'code' is distinct from u ->> 'code' then raise exception 'The equipment of the shipment was changed: open the page again' using errcode = 'BKORD'; end if;
    v := (select jsonb_object_agg(k, nullif(btrim(coalesce(u -> 'now' ->> k, case when not u -> 'now' ? k then l -> 'now' ->> k end)), '')) from jsonb_array_elements_text(l -> 'show') k);
    v_party := nullif(case when u ? 'party' then u ->> 'party' else l ->> 'party' end, '')::uuid;
    if v_party is not null and not exists (select 1 from ops.fn_booking_parties(p_shipment) q where q.id = v_party) then raise exception 'This line does not belong to the shipment' using errcode = 'BKORD'; end if;
    v_no := left(v ->> 'no', 60);
    if l ->> 'kind' = 'CONTAINER' then
      v_no := nullif(upper(regexp_replace(coalesce(v_no, ''), '[\s-]', '', 'g')), '');
      if v_no is null and exists (select 1 from jsonb_each_text(v) e where e.value is not null) then raise exception 'Enter the number of the container' using errcode = 'BKORD'; end if;
      if v_no is not null and not md.fn_iso6346_ok(v_no) then raise exception 'This is not a valid container number: four letters and seven digits, the last one is a check digit' using errcode = 'BKORD'; end if;
      if exists (select 1 from unnest(array['gross', 'tare', 'vgm', 'temperature']) k where v ->> k !~ '^-?[0-9]{1,9}([.][0-9]{1,3})?$' or k <> 'temperature' and v ->> k ~ '^-') then raise exception 'Enter a number' using errcode = 'BKORD'; end if;
      if (v ->> 'temperature')::numeric not between -90 and 60 then raise exception 'The temperature is between -90 and 60 degrees' using errcode = 'BKORD'; end if;
    else
      if exists (select 1 from unnest(array['loading', 'etd', 'eta']) k where v ->> k is not null and ops.to_ts(v ->> k) is null) then raise exception 'Enter the date and the time' using errcode = 'BKORD'; end if;
      if ops.fn_booking_day(v ->> 'loading') > ops.fn_booking_day(v ->> 'etd') then raise exception 'The loading date cannot be after the departure' using errcode = 'BKORD'; end if;
      if ops.fn_booking_day(v ->> 'eta') < ops.fn_booking_day(v ->> 'etd') - interval '14 hours' then raise exception 'The arrival cannot be before the departure' using errcode = 'BKORD'; end if;
    end if;
    if v_no is not null and exists (select 1 from ops.consignment_unit c where c.shipment_id = p_shipment and c.container_no = v_no and c.id is distinct from (l ->> 'id')::uuid) then raise exception 'This number stands on two lines' using errcode = 'BKORD'; end if;
    v_id := (l ->> 'id')::uuid;
    if v_id is null and v_no is null and v_party is null and not exists (select 1 from jsonb_each_text(v) e where e.value is not null) then continue; end if;
    -- a container without its number would count for demurrage and storage
    if v_id is null and v_no is null and l ->> 'kind' = 'CONTAINER' then continue; end if;
    if v_id is null then insert into ops.consignment_unit (shipment_id, tenant_id, unit_type, size_type) values (p_shipment, v_tenant, case l ->> 'kind' when 'TRUCK' then 'TRAILER' else 'CONTAINER' end, l ->> 'code') returning id into v_id; end if;
    update ops.consignment_unit c set line_no = (l ->> 'n')::smallint, container_no = v_no, size_type = coalesce(c.size_type, l ->> 'code'), party_id = v_party, seal_no = case when v ? 'seal' then left(v ->> 'seal', 60) else c.seal_no end,
        loading_on = (ops.fn_booking_day(v ->> 'loading') at time zone 'UTC')::date, etd = (ops.fn_booking_day(v ->> 'etd') at time zone 'UTC')::date, eta = case when v_home then ops.to_ts(v ->> 'eta') else ops.fn_booking_day(v ->> 'eta') end,
        driver_name = left(v ->> 'driver', 120), driver_phone = left(v ->> 'phone', 30), gross_kg = case when v ? 'gross' then (v ->> 'gross')::numeric else c.gross_kg end, tare_kg = case when v ? 'tare' then (v ->> 'tare')::numeric else c.tare_kg end, vgm_kg = case when v ? 'vgm' then (v ->> 'vgm')::numeric else c.vgm_kg end,
        temperature_c = (v ->> 'temperature')::numeric, oversize = left(v ->> 'oversize', 200), last_cargo = left(v ->> 'last_cargo', 200), updated_at = now() where c.id = v_id;
  end loop;
end $$;

create function ops.fn_booking_units_lack(p_shipment uuid) returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from jsonb_array_elements(ops.fn_booking_units(p_shipment)) u cross join lateral jsonb_array_elements_text(u -> 'need') k where u -> 'now' ->> k is null)
$$;

-- The booking as a whole, said by its trucks: their numbers, the first loading and departure, the last arrival. My MAP and the warehouse read these.
create function ops.fn_booking_of_trucks(p_shipment uuid, p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare v jsonb; t jsonb;
begin
  if not coalesce(p ? 'units', false) or ops.fn_booking_units(p_shipment) #>> '{0,kind}' is distinct from 'TRUCK' then return p; end if;
  perform ops.fn_booking_units_write(p_shipment, p -> 'units');
  v := ops.fn_booking_units(p_shipment);
  t := (select jsonb_build_object('vessel', string_agg(u -> 'now' ->> 'no', ', ' order by (u ->> 'n')::int), 'voyage', min(u -> 'now' ->> 'loading'), 'etd', min(u -> 'now' ->> 'etd'), 'eta', max((u -> 'now' ->> 'eta')::timestamptz)) from jsonb_array_elements(v) u);
  if length(t ->> 'vessel') > 200 then t := t || jsonb_build_object('vessel', left(t ->> 'vessel', 199) || '…'); end if;
  return p || t || jsonb_build_object('loadings', (select coalesce(jsonb_object_agg(q.id, (select min(u -> 'now' ->> 'loading') from jsonb_array_elements(v) u where coalesce(u ->> 'party', q.id::text) = q.id::text)), '{}') from ops.fn_booking_parties(p_shipment) q));
end $$;

-- The containers are known later than the booking: both sides fill them in on their own
create function public.fn_booking_containers_save(p_shipment uuid, p_units jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_mine boolean := not exists (select 1 from ops.booking b where b.shipment_id = p_shipment and b.provider_organization_id = public.current_tenant_id());
begin
  if exists (select 1 from ops.booking b where b.shipment_id = p_shipment) then perform ops.fn_booking_side(p_shipment); else perform ops.fn_booking_mine(p_shipment); end if;
  if ops.fn_booking_units(p_shipment) #>> '{0,kind}' is distinct from 'CONTAINER' then raise exception 'This shipment has no containers' using errcode = 'BKORD'; end if;
  perform ops.fn_booking_units_write(p_shipment, p_units);
  return case when v_mine then public.fn_shipment_booking(p_shipment) else public.fn_my_booking(p_shipment) end;
end $$;
revoke all on function ops.fn_unit_fields(text, boolean), ops.fn_booking_units(uuid), ops.fn_booking_units_write(uuid, jsonb), ops.fn_booking_units_lack(uuid), ops.fn_booking_of_trucks(uuid, jsonb), public.fn_booking_containers_save(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.fn_booking_containers_save(uuid, jsonb) to authenticated;

-- What both sides read
select pg_temp.change('ops.fn_booking_papers(uuid)', $a$select jsonb_build_object('folder', public.current_tenant_id(),$a$, $b$select jsonb_build_object('units', ops.fn_booking_units(p_shipment), 'folder', public.current_tenant_id(),$b$);
-- the service provider chooses from its own trucks and drivers
select pg_temp.change('public.fn_my_booking(uuid)', $a$|| ops.fn_booking_papers(s.id)$a$, $b$|| ops.fn_booking_papers(s.id)
    || jsonb_build_object('fleet', jsonb_build_object('trucks', coalesce((select jsonb_agg(jsonb_build_object('no', v.plate, 'code', v.truck_code) order by v.plate) from ops.provider_vehicle v where v.provider_organization_id = b.provider_organization_id and v.is_active), '[]'),
      'drivers', coalesce((select jsonb_agg(jsonb_build_object('name', d.name, 'phone', d.phone) order by d.name) from ops.provider_driver d where d.provider_organization_id = b.provider_organization_id and d.is_active), '[]')))$b$);

-- Every writer of the booking takes the lines first
select pg_temp.change('public.fn_booking_answer(uuid, jsonb)', $a$  if ops.fn_booking_lacks(p_shipment,$a$, $b$  p := ops.fn_booking_of_trucks(p_shipment, p);
  if ops.fn_booking_units(p_shipment) #>> '{0,kind}' = 'TRUCK' and (p ? 'units' and ops.fn_booking_units_lack(p_shipment) or not p ? 'units' and jsonb_array_length(ops.fn_booking_units(p_shipment)) > 1) then raise exception 'Fill in the details of every truck' using errcode = 'BKORD'; end if;
  if ops.fn_booking_lacks(p_shipment,$b$);
select pg_temp.change('public.fn_booking_send(uuid, boolean, jsonb)', $a$  if p_blank then
$a$, $b$  if p_blank then
    update ops.consignment_unit u set container_no = null, loading_on = null, etd = null, eta = null, driver_name = null, driver_phone = null, seal_no = null, updated_at = now() where u.shipment_id = s.id and u.unit_type = 'TRAILER';
$b$, $a$  else
    perform ops.fn_booking_write(s.id, p, 'MANUAL');$a$, $b$  else
    p := ops.fn_booking_of_trucks(s.id, p);
    if p ? 'units' and ops.fn_booking_units_lack(s.id) then raise exception 'Fill in the details of every truck' using errcode = 'BKORD'; end if;
    perform ops.fn_booking_write(s.id, p, 'MANUAL');$b$);
select pg_temp.change('public.fn_shipment_booking_save(uuid, jsonb)', $a$  perform ops.fn_booking_write(s.id, p, 'MANUAL');$a$, $b$  p := ops.fn_booking_of_trucks(s.id, p);
  perform ops.fn_booking_write(s.id, p, 'MANUAL');$b$);
-- A container is loaded with its number: a full one at the shipper, a consolidated one before it goes on board
select pg_temp.change('public.fn_booking_step(uuid, text, date)', $a$  if v_day > now() + interval '14 hours'$a$, $b$  if p_on is not null and (p_code = 'ON_BOARD' or p_code = 'SHIPPER_LOADED' and exists (select 1 from public.shipments s where s.id = p_shipment and s.mot_code = 'FCL'))
    and ops.fn_booking_units(p_shipment) #>> '{0,kind}' = 'CONTAINER' and ops.fn_booking_units_lack(p_shipment) then raise exception 'Fill in the details of every container first' using errcode = 'BKORD'; end if;
  if v_day > now() + interval '14 hours'$b$);

-- A truck is no container: on My MAP it stands with its number
select pg_temp.change('ops.fn_map_shipments(uuid[],text[])', $a$where cu.shipment_id = b.id and cu.container_no is not null)$a$, $b$where cu.shipment_id = b.id and cu.unit_type = 'CONTAINER' and cu.container_no is not null)$b$);

select public.fn_app_change_note('Shipments', 'STEP 4: every truck and every container of a shipment has its own line with the details of its type. A truck has its number, loading date, ETD, ETA and driver. A container has its number, seal and weights, a reefer its temperature, an open top or flat rack its oversize, a tank its last cargo. Demurrage and storage read the same containers.');
