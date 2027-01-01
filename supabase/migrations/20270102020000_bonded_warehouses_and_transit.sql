set local lock_timeout = '3s';
-- Bonded warehouses (BWH) and transit (TRN) as modules with a page of their own, and the purpose and place of a temporary release (docs/adr/0102).

create function pg_temp.patch(p_fn regproc, p_old text, p_new text) returns void language plpgsql as $$
declare v text := pg_get_functiondef(p_fn);
begin
  if strpos(v, p_old) = 0 then raise exception 'The part to change is not in %', p_fn; end if;
  execute replace(v, p_old, p_new);
end $$;

-- 1. The two modules ----------------------------------------------------------------------------------------------------------------------

insert into public.modules (code, name, direction, scope, family, settings_group, sort_order, description) values
  ('BWH', 'Customs Bonded Warehouse', 'INBOUND', 'FOREIGN', 'COMPLIANCE', 2, 11, 'Bonded warehouses with their licence and last day, which warehouse holds which goods, transfers, counts with their differences and the decision of customs'),
  ('TRN', 'Transit', 'INBOUND', 'FOREIGN', 'COMPLIANCE', 2, 12, 'Goods under transit: customs offices, approved road, departure and expected arrival, and the steps taken when they are late')
on conflict (code) do nothing;
insert into public.module_needs (module_code, needs_code)
  select m::public.module_code, n::public.module_code from unnest(array['BWH', 'TRN']) m cross join unnest(array['CST', 'FIN', 'FOU', 'LIN', 'LOU']) n on conflict do nothing;
insert into public.module_fit (customs_side, activity, module_code, level)
  select s, a, m::public.module_code, 'CONDITIONAL' from unnest(array['MAINLAND', 'FREE_ZONE', 'ECONOMIC_ZONE']) s cross join unnest(array['MANUFACTURER', 'TRADER', 'SERVICES']) a cross join unnest(array['BWH', 'TRN']) m on conflict do nothing;
-- who works with Customs today could use both regimes already: nothing is taken away
insert into public.organization_module_settings (organization_id, module_code, enabled, updated_at)
  select s.organization_id, m::public.module_code, true, now() from public.organization_module_settings s cross join unnest(array['BWH', 'TRN']) m where s.module_code::text = 'CST' and s.enabled on conflict do nothing;

-- a regime whose module is off is not offered for new work
create function cst.fn_regime_off(p_tenant uuid, p_regime text) returns boolean language sql stable set search_path to '' as $$
  select case p_regime when 'BONDED' then not public.fn_module_on(p_tenant, 'BWH') when 'TRANSIT' then not public.fn_module_on(p_tenant, 'TRN') else false end
$$;
revoke all on function cst.fn_regime_off(uuid, text) from public, anon;
grant execute on function cst.fn_regime_off(uuid, text) to authenticated;
select pg_temp.patch('cst.fn_route_for', $a$and f.use_code = any (r.uses)$a$, $b$and f.use_code = any (r.uses) and (f.route is not distinct from r.code or not cst.fn_regime_off(f.tenant_id, r.regime))$b$);
select pg_temp.patch('public.fn_cst_declaration_save', $a$  if v_id is null then
    insert into cst.declaration(tenant_id, direction, regime)$a$, $b$  if cst.fn_regime_off(v_t, p ->> 'regime') and not exists (select 1 from cst.declaration x where x.id = v_id and x.regime = p ->> 'regime') then
    raise exception 'The module of this customs regime is switched off. The Logistics Manager can switch it on in Settings.'; end if;
  if v_id is null then
    insert into cst.declaration(tenant_id, direction, regime)$b$);
select pg_temp.patch('ops.fn_module_open_work', $a$or p_code = 'QIZ' and d.regime = 'QIZ')$a$, $b$or p_code = 'QIZ' and d.regime = 'QIZ' or p_code = 'BWH' and d.regime = 'BONDED' or p_code = 'TRN' and d.regime = 'TRANSIT')
    union all select 17, 'FILE_GOODS', s.reference from cst.file_lot l join cst.customs_file f on f.id = l.file_id join public.shipments s on s.id = f.shipment_id
      where l.tenant_id = p_company and (p_code = 'BWH' and l.place = 'BONDED' or p_code = 'TRN' and l.account like 'TR%') and cst.fn_lot_live(l) and cst.fn_lot_open(l) > 0$b$);

-- 2. Bonded warehouses ---------------------------------------------------------------------------------------------------------------------

alter table cst.guarantee drop constraint guarantee_scheme_check;
alter table cst.guarantee add constraint guarantee_scheme_check check (scheme in ('ANY', 'TAD', 'TMP', 'DRW', 'FZN', 'EZN', 'BWH', 'TRANSIT'));

create table cst.warehouse (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references core.organizations (organization_id), name text not null check (length(btrim(name)) between 1 and 200), kind text not null check (kind in ('PUBLIC', 'PRIVATE')),
  run_by text check (length(run_by) <= 200), address text check (length(address) <= 500), customs_office text references md.unl (unl_code) on update cascade, licence_no text not null check (length(licence_no) between 1 and 100), licence_until date, guarantee_id uuid references cst.guarantee (id),
  note text check (length(note) <= 2000), ended_on date, ended_why text check (length(ended_why) <= 2000), created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(), check ((ended_on is null) = (ended_why is null)));
comment on table cst.warehouse is '[Bonded warehouses|Customs|id|name,kind,licence_no,licence_until] Warehouses under customs control. A public one is run by a public company, a private one by a private company, both under the supervision of customs.';
comment on column cst.warehouse.run_by is 'The company that runs it';
create unique index ux_warehouse_name on cst.warehouse (tenant_id, lower(name)) where ended_on is null;
create index ix_warehouse_tenant on cst.warehouse (tenant_id);
create index ix_warehouse_guarantee on cst.warehouse (guarantee_id);
create index ix_warehouse_office on cst.warehouse (customs_office);

create table cst.warehouse_stay (id bigint generated always as identity primary key, tenant_id uuid not null references core.organizations (organization_id), lot_id bigint not null references cst.file_lot (id) on delete cascade, warehouse_id uuid not null references cst.warehouse (id), spot text check (length(spot) <= 200),
  since date not null, paper_no text check (length(paper_no) between 1 and 100), note text check (length(note) <= 1000), created_by uuid default auth.uid(), created_at timestamptz not null default now());
comment on table cst.warehouse_stay is '[Where bonded goods are|Customs|id|lot_id,warehouse_id,spot,since,paper_no] In which bonded warehouse goods are, and where inside it. The newest row counts, the earlier ones show the way between warehouses.';
create index ix_warehouse_stay_lot on cst.warehouse_stay (lot_id);
create index ix_warehouse_stay_warehouse on cst.warehouse_stay (warehouse_id);
create index ix_warehouse_stay_tenant on cst.warehouse_stay (tenant_id);

create table cst.warehouse_count (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references core.organizations (organization_id), warehouse_id uuid not null references cst.warehouse (id), counted_on date not null, note text check (length(note) <= 2000),
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), closed_at timestamptz, closed_by uuid);
comment on table cst.warehouse_count is '[Counts of a bonded warehouse|Customs|id|warehouse_id,counted_on,closed_at] What was found in a bonded warehouse on a day. When the count is closed, the quantity of the books is written beside it.';
create unique index ux_warehouse_count_open on cst.warehouse_count (warehouse_id) where closed_at is null;
create index ix_warehouse_count_tenant on cst.warehouse_count (tenant_id);

create table cst.warehouse_count_line (id bigint generated always as identity primary key, count_id uuid not null references cst.warehouse_count (id) on delete cascade, tenant_id uuid not null references core.organizations (organization_id), lot_id bigint references cst.file_lot (id), description text check (length(btrim(description)) between 1 and 300),
  uom text not null references md.uom (uom_code) on update cascade, book numeric(18, 4), found numeric(18, 4) check (found >= 0), reason text check (length(reason) <= 1000),
  decision text check (decision in ('DUTY', 'ACCEPTED', 'ENTERED', 'SENT_AWAY')), decision_ref text check (length(decision_ref) between 1 and 200), decided_on date, decided_by uuid, move_id bigint references cst.file_move (id) on delete set null,
  check ((lot_id is null) = (description is not null)), check ((decision is null) = (decision_ref is null)), check ((decision is null) = (decided_on is null)), unique (count_id, lot_id));
comment on table cst.warehouse_count_line is '[Lines of a count|Customs|id|lot_id,description,book,found,decision] The quantity found for goods of a bonded warehouse, or goods that no customs file names; the difference and what customs decided about it.';
comment on column cst.warehouse_count_line.decision is 'DUTY: duty is paid on what is missing. ACCEPTED: customs accepts the difference. ENTERED: what was found too much goes into a declaration. SENT_AWAY: it left the country again.';
comment on column cst.warehouse_count_line.move_id is 'The movement in the customs file that took the missing goods out';
create index ix_warehouse_count_line_lot on cst.warehouse_count_line (lot_id);
create index ix_warehouse_count_line_tenant on cst.warehouse_count_line (tenant_id);
create index ix_warehouse_count_line_move on cst.warehouse_count_line (move_id);
create index ix_warehouse_count_line_uom on cst.warehouse_count_line (uom);

-- 3. Transit --------------------------------------------------------------------------------------------------------------------------------

create table cst.transit (file_id uuid primary key references cst.customs_file (id) on delete cascade, tenant_id uuid not null references core.organizations (organization_id), origin_office text references md.unl (unl_code) on update cascade, destination_office text references md.unl (unl_code) on update cascade,
  road text check (length(road) <= 1000), departs_on date, expected_on date, updated_by uuid default auth.uid(), updated_at timestamptz not null default now(), check (expected_on >= departs_on));
comment on table cst.transit is '[Transits|Customs|file_id|origin_office,destination_office,departs_on,expected_on] The plan of a transit: from which customs office to which one, on which approved road, when it leaves and when it has to arrive. What really happened is in its customs file.';
comment on column cst.transit.road is 'The road that customs approved';
create index ix_transit_tenant on cst.transit (tenant_id);
create index ix_transit_origin on cst.transit (origin_office);
create index ix_transit_destination on cst.transit (destination_office);

create table cst.transit_step (id bigint generated always as identity primary key, file_id uuid not null references cst.customs_file (id) on delete cascade, tenant_id uuid not null references core.organizations (organization_id), kind text not null check (kind in ('ASKED_CARRIER', 'ASKED_OFFICE', 'TOLD_CUSTOMS', 'FOUND', 'NOTE')),
  happened_on date not null, reference text check (length(reference) between 1 and 200), note text not null check (length(btrim(note)) between 1 and 2000), created_by uuid default auth.uid(), created_at timestamptz not null default now(), undone_at timestamptz, undone_by uuid, undone_why text check (length(undone_why) <= 2000), check ((undone_at is null) = (undone_why is null)));
comment on table cst.transit_step is '[Steps for late transits|Customs|id|kind,happened_on,reference,note] What was done to find goods under transit that did not arrive on the expected day.';
create index ix_transit_step_file on cst.transit_step (file_id);
create index ix_transit_step_tenant on cst.transit_step (tenant_id);

do $$
declare t text;
begin
  foreach t in array '{cst.warehouse,cst.warehouse_stay,cst.warehouse_count,cst.warehouse_count_line,cst.transit,cst.transit_step}'::text[] loop
    execute format('alter table %s enable row level security', t);
    execute format('revoke all on %s from public, anon, authenticated', t);
    execute format('grant select on %s to authenticated', t);
    execute format('create policy tenant_read on %s for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) and (select public.fn_has_work()))', t);
    execute format('create policy "modules of the person" on %s as restrictive for select to authenticated using (not (select public.fn_my_module_off(''CST'')))', t);
    perform audit.fn_attach(t::regclass);
  end loop;
end $$;
select ops.fn_text_fields_add(array['cst.warehouse|tenant_id|note,ended_why', 'cst.warehouse_stay|tenant_id|note', 'cst.warehouse_count|tenant_id|note', 'cst.warehouse_count_line|tenant_id|description,reason', 'cst.transit|tenant_id|road', 'cst.transit_step|tenant_id|note,undone_why']);

-- 4. Reading --------------------------------------------------------------------------------------------------------------------------------

-- how much of these goods was there at the end of a day: what another file takes is there until customs releases that file
create function cst.fn_lot_held(l cst.file_lot, p_day date) returns numeric language sql stable set search_path to '' as $$
  select l.quantity - coalesce((select sum(m.quantity) from cst.fn_lot_moves(l.id) m where m.quantity is not null and case when m.kind = 'TAKEN'
    then (select x.released from cst.fn_file_facts(m.taker) x) and coalesce((select max(e.happened_on) from cst.customs_file_event e where e.file_id = m.taker and e.kind = 'RELEASED' and not exists (select 1 from cst.customs_file_event b where b.takes_back = e.id)) <= p_day, false)
    else m.happened_on <= p_day end), 0)
$$;
create function cst.fn_lot_stay(p_lot bigint, p_day date) returns cst.warehouse_stay language sql stable set search_path to '' as $$
  select s.* from cst.warehouse_stay s where s.lot_id = p_lot and s.since <= p_day order by s.since desc, s.id desc limit 1
$$;

create function cst.fn_transits(p_tenant uuid) returns table (file_id uuid, shipment_id uuid, ref text, route text, state text, left_on date, arrived_on date, departs_on date, expected_on date, late integer) language sql stable set search_path to '' as $$
  select f.id, s.id, s.reference || case when f.part_no > 1 then ' / ' || f.part_no else '' end, f.route, y.state, x.left_on, case y.state when 'ARRIVED' then g.last_day end, t.departs_on, t.expected_on,
    case when y.state = 'ON_THE_WAY' and t.expected_on < public.fn_today() then public.fn_today() - t.expected_on when y.state = 'ARRIVED' and g.last_day > t.expected_on then g.last_day - t.expected_on else 0 end
  from cst.customs_file f join public.shipments s on s.id = f.shipment_id left join cst.transit t on t.file_id = f.id cross join lateral cst.fn_file_facts(f.id) k
    cross join lateral (select max(e.happened_on) as left_on from cst.customs_file_event e where e.file_id = f.id and e.kind = 'LEFT' and not exists (select 1 from cst.customs_file_event b where b.takes_back = e.id)) x
    cross join lateral (select count(*) as n, coalesce(sum(cst.fn_lot_open(l)), 0) as open, max((select max(m.happened_on) from cst.fn_lot_moves(l.id) m where m.quantity is not null)) as last_day
      from cst.file_lot l where l.file_id = f.id and l.earlier_ref is null and l.account like 'TR%' and cst.fn_lot_live(l)) g
    cross join lateral (select case when f.closed_at is not null or k.released and g.n > 0 and g.open = 0 then 'ARRIVED' when k.released then 'ON_THE_WAY' else 'PREPARED' end as state) y
  where f.tenant_id = p_tenant and f.route like 'TR%' and not s.is_test and s.status::text <> 'CANCELLED'
$$;
revoke all on function cst.fn_lot_held(cst.file_lot, date), cst.fn_lot_stay(bigint, date), cst.fn_transits(uuid) from public, anon, authenticated;

create function public.fn_bwh_home() returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_t uuid; v_day date := public.fn_today();
begin
  perform public.fn_need_module('BWH');
  v_t := cst.fn_work_tenant('DUTY', 'SEE');
  return jsonb_build_object('organization', v_t, 'on', public.fn_module_on(v_t, 'BWH'), 'may', ops.fn_may('DUTY', 'PREPARE'), 'may_decide', ops.fn_may('DUTY', 'APPROVE'), 'today', v_day, 'units', (select jsonb_agg(u.uom_code order by u.uom_code) from md.uom u where u.active),
    'warehouses', (select coalesce(jsonb_agg(to_jsonb(w) - 'tenant_id' - 'created_by' - 'created_at' - 'updated_at' || jsonb_build_object('guarantee_no', g.guarantee_no, 'guarantee_until', x.last_day,
        'papers', cst.fn_papers(w.id)) order by w.ended_on is not null, w.name), '[]')
      from cst.warehouse w left join cst.guarantee g on g.id = w.guarantee_id left join cst.fn_guarantees(v_t) x on x.id = g.id where w.tenant_id = v_t),
    'guarantees', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'guarantee_no', g.guarantee_no) order by g.guarantee_no), '[]') from cst.guarantee g where g.tenant_id = v_t and g.ended_on is null and g.scheme in ('ANY', 'BWH')),
    'goods', (select coalesce(jsonb_agg(cst.fn_lot_json(l) || jsonb_build_object('held', trim_scale(cst.fn_lot_held(l, v_day)), 'warehouse_id', s.warehouse_id, 'spot', s.spot, 'since', s.since,
        'from', (select w.name from cst.file_move m join cst.warehouse w on w.id = (cst.fn_lot_stay(m.lot_id, v_day)).warehouse_id where m.id = l.from_move),
        'stays', (select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'warehouse', w.name, 'spot', q.spot, 'since', q.since, 'paper_no', q.paper_no, 'note', q.note, 'by', u.full_name) order by q.since, q.id), '[]')
          from cst.warehouse_stay q join cst.warehouse w on w.id = q.warehouse_id left join public.users u on u.id = q.created_by where q.lot_id = l.id)) order by l.id desc), '[]')
      from cst.file_lot l left join lateral cst.fn_lot_stay(l.id, 'infinity') s on true where l.tenant_id = v_t and l.place = 'BONDED' and cst.fn_lot_live(l)),
    'counts', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'warehouse_id', c.warehouse_id, 'warehouse', w.name, 'counted_on', c.counted_on, 'note', c.note, 'closed_at', c.closed_at, 'by', u.full_name,
        'papers', cst.fn_papers(c.id),
        'lines', (select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'lot_id', n.lot_id, 'shipment', s.reference, 'item_code', l.item_code, 'description', coalesce(l.description, n.description), 'uom', n.uom,
            'book', trim_scale(case when c.closed_at is null and l.id is not null then cst.fn_lot_held(l, c.counted_on) else n.book end), 'found', trim_scale(n.found), 'reason', n.reason, 'decision', n.decision, 'decision_ref', n.decision_ref, 'decided_on', n.decided_on) order by n.id), '[]')
          from cst.warehouse_count_line n left join cst.file_lot l on l.id = n.lot_id left join cst.customs_file f on f.id = l.file_id left join public.shipments s on s.id = f.shipment_id where n.count_id = c.id)) order by c.closed_at is not null, c.counted_on desc, c.created_at desc), '[]')
      from cst.warehouse_count c join cst.warehouse w on w.id = c.warehouse_id left join public.users u on u.id = c.created_by where c.tenant_id = v_t));
end $$;

create function public.fn_trn_home() returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_t uuid;
begin
  perform public.fn_need_module('TRN');
  v_t := cst.fn_work_tenant('DUTY', 'SEE');
  return jsonb_build_object('on', public.fn_module_on(v_t, 'TRN'), 'may', ops.fn_may('DUTY', 'PREPARE'), 'today', public.fn_today(),
    'transits', (select coalesce(jsonb_agg(to_jsonb(x) || jsonb_build_object('origin_office', t.origin_office, 'origin_name', o.unl_name, 'destination_office', t.destination_office, 'destination_name', e.unl_name, 'road', t.road, 'closed', f.closed_at is not null,
        'from_place', f.from_place, 'to_place', f.to_place, 'last_day', (select min(m.last_day) from cst.file_lot l cross join lateral (select q.last_day from cst.fn_lot_moves(l.id) q where q.kind = 'LAST_DAY' order by q.id desc limit 1) m where l.file_id = x.file_id and cst.fn_lot_live(l) and cst.fn_lot_open(l) > 0),
        'declarations', (select coalesce(jsonb_agg(d.declaration_no order by d.declaration_no), '[]') from cst.fn_ship_declarations(x.shipment_id) d where d.declaration_no is not null and d.regime = 'TRANSIT'),
        'goods', (select coalesce(jsonb_agg(cst.fn_lot_json(l) order by l.id), '[]') from cst.file_lot l where l.file_id = x.file_id and l.earlier_ref is null and cst.fn_lot_live(l)),
        'units', (select coalesce(jsonb_agg(jsonb_build_object('container_no', u.container_no, 'seal_no', u.seal_no, 'size', u.size_type, 'driver', u.driver_name) order by u.line_no, u.container_no), '[]') from ops.consignment_unit u where u.shipment_id = x.shipment_id),
        'vehicles', (select coalesce(jsonb_agg(distinct v.plate), '[]') from ops.provider_job j join ops.provider_trip r on r.job_id = j.id join ops.provider_vehicle v on v.id = r.vehicle_id where j.shipment_id = x.shipment_id),
        'guarantees', (select coalesce(jsonb_agg(distinct g.guarantee_no), '[]') from cst.fn_ship_declarations(x.shipment_id) d join cst.guarantee_move m on m.declaration_id = d.id and m.kind = 'USE' join cst.guarantee g on g.id = m.guarantee_id where not exists (select 1 from cst.guarantee_move w where w.reverses_id = m.id)),
        'steps', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'kind', p.kind, 'happened_on', p.happened_on, 'reference', p.reference, 'note', p.note, 'undone_why', p.undone_why, 'by', u.full_name) order by p.happened_on, p.id), '[]') from cst.transit_step p left join public.users u on u.id = p.created_by where p.file_id = x.file_id))
        order by x.state = 'ARRIVED', x.late desc, x.expected_on nulls last, x.ref), '[]')
      from cst.fn_transits(v_t) x join cst.customs_file f on f.id = x.file_id left join cst.transit t on t.file_id = x.file_id left join md.unl o on o.unl_code = t.origin_office left join md.unl e on e.unl_code = t.destination_office));
end $$;

-- 5. Writing --------------------------------------------------------------------------------------------------------------------------------

create function public.fn_bwh_save(p jsonb) returns uuid language plpgsql security definer set search_path to '' as $$
declare v_t uuid := cst.fn_work_tenant('DUTY', 'PREPARE', 'BWH'); w cst.warehouse; v_id uuid := nullif(p ->> 'id', '')::uuid; v_why text := left(nullif(btrim(p ->> 'ended_why'), ''), 2000); v_end date := nullif(p ->> 'ended_on', '')::date; v_guarantee uuid := nullif(p ->> 'guarantee_id', '')::uuid; v_office text := nullif(upper(btrim(p ->> 'customs_office')), '');
begin
  perform public.fn_need_module('BWH');
  if v_id is not null then
    select * into w from cst.warehouse x where x.id = v_id and x.tenant_id = v_t for update;
    if w.id is null then raise exception 'Warehouse not found'; end if;
  end if;
  if nullif(btrim(p ->> 'name'), '') is null then raise exception 'Enter the name of the warehouse'; end if;
  if coalesce(p ->> 'kind', '') not in ('PUBLIC', 'PRIVATE') then raise exception 'Choose whether the warehouse is public or private'; end if;
  if nullif(btrim(p ->> 'licence_no'), '') is null then raise exception 'Enter the number of the licence'; end if;
  if v_office is not null and not exists (select 1 from md.unl u where u.unl_code = v_office) then raise exception 'Choose the customs office from the list'; end if;
  if v_guarantee is not null and not exists (select 1 from cst.guarantee g where g.id = v_guarantee and g.tenant_id = v_t) then raise exception 'Guarantee not found'; end if;
  if (v_end is null) <> (v_why is null) then raise exception 'Enter the day and the reason together'; end if;
  if v_end is not null and exists (select 1 from cst.file_lot l cross join lateral cst.fn_lot_stay(l.id, 'infinity') s where l.tenant_id = v_t and l.place = 'BONDED' and s.warehouse_id = w.id and cst.fn_lot_live(l) and cst.fn_lot_held(l, public.fn_today()) > 0) then
    raise exception 'There are goods in this warehouse. Move them first.'; end if;
  insert into cst.warehouse as x (id, tenant_id, name, kind, run_by, address, customs_office, licence_no, licence_until, guarantee_id, note, ended_on, ended_why)
    values (coalesce(v_id, gen_random_uuid()), v_t, left(btrim(p ->> 'name'), 200), p ->> 'kind', left(nullif(btrim(p ->> 'run_by'), ''), 200), left(nullif(btrim(p ->> 'address'), ''), 500), v_office, left(btrim(p ->> 'licence_no'), 100), nullif(p ->> 'licence_until', '')::date, v_guarantee, left(nullif(btrim(p ->> 'note'), ''), 2000), v_end, v_why)
    on conflict (id) do update set name = excluded.name, kind = excluded.kind, run_by = excluded.run_by, address = excluded.address, customs_office = excluded.customs_office, licence_no = excluded.licence_no, licence_until = excluded.licence_until, guarantee_id = excluded.guarantee_id, note = excluded.note, ended_on = excluded.ended_on, ended_why = excluded.ended_why, updated_at = now()
    returning x.id into v_id;
  return v_id;
exception when unique_violation then raise exception 'A warehouse with this name is in the list already';
end $$;

create function public.fn_bwh_place(p jsonb) returns bigint language plpgsql security definer set search_path to '' as $$
declare v_t uuid := cst.fn_work_tenant('DUTY', 'PREPARE', 'BWH'); l cst.file_lot; w cst.warehouse; s cst.warehouse_stay; v_on date := cst.fn_day(p ->> 'since'); v_paper text := left(nullif(btrim(p ->> 'paper_no'), ''), 100); v_spot text := left(nullif(btrim(p ->> 'spot'), ''), 200); v_id bigint;
begin
  perform public.fn_need_module('BWH');
  select * into l from cst.file_lot x where x.id = nullif(p ->> 'lot', '')::bigint and x.tenant_id = v_t and x.place = 'BONDED' for update;
  if l.id is null or not cst.fn_lot_live(l) then raise exception 'These goods were not found'; end if;
  if l.earlier_ref is null and not (select x.released from cst.fn_file_facts(l.file_id) x) then raise exception 'Customs has not released the file of these goods yet'; end if;
  select * into w from cst.warehouse x where x.id = nullif(p ->> 'warehouse_id', '')::uuid and x.tenant_id = v_t;
  if w.id is null then raise exception 'Choose the warehouse'; end if;
  if w.ended_on is not null then raise exception 'This warehouse is not in use any more'; end if;
  s := cst.fn_lot_stay(l.id, 'infinity');
  if w.id is distinct from s.warehouse_id and w.licence_until < v_on then raise exception 'The licence of this warehouse ended on %', w.licence_until; end if;
  if v_on < s.since then raise exception 'The goods are where they are since %', s.since; end if;
  if s.id is not null and w.id <> s.warehouse_id and v_paper is null then raise exception 'Enter the paper of customs for the transfer'; end if;
  if w.id = s.warehouse_id and v_spot is not distinct from s.spot then raise exception 'The goods are there already'; end if;
  if cst.fn_lot_held(l, v_on) <= 0 then raise exception 'Nothing of these goods is left'; end if;
  insert into cst.warehouse_stay (tenant_id, lot_id, warehouse_id, spot, since, paper_no, note) values (v_t, l.id, w.id, v_spot, v_on, v_paper, left(nullif(btrim(p ->> 'note'), ''), 1000)) returning id into v_id;
  return v_id;
end $$;

create function public.fn_bwh_count(p jsonb) returns uuid language plpgsql security definer set search_path to '' as $$
declare v_act text := p ->> 'action'; v_t uuid := cst.fn_work_tenant('DUTY', case when p ->> 'action' in ('DECIDE', 'TAKE_BACK') then 'APPROVE' else 'PREPARE' end, 'BWH'); c cst.warehouse_count; n cst.warehouse_count_line; l cst.file_lot; r record; v_gap numeric; v_ref text := left(nullif(btrim(p ->> 'reference'), ''), 200); v_move bigint;
begin
  perform public.fn_need_module('BWH');
  if v_act = 'START' then
    if not exists (select 1 from cst.warehouse w where w.id = nullif(p ->> 'warehouse_id', '')::uuid and w.tenant_id = v_t) then raise exception 'Choose the warehouse'; end if;
    insert into cst.warehouse_count (tenant_id, warehouse_id, counted_on, note) values (v_t, (p ->> 'warehouse_id')::uuid, cst.fn_day(p ->> 'counted_on'), left(nullif(btrim(p ->> 'note'), ''), 2000)) returning * into c;
    insert into cst.warehouse_count_line (count_id, tenant_id, lot_id, uom) select c.id, v_t, x.id, x.uom from cst.file_lot x
      where x.tenant_id = v_t and x.place = 'BONDED' and cst.fn_lot_live(x) and (cst.fn_lot_stay(x.id, c.counted_on)).warehouse_id = c.warehouse_id and cst.fn_lot_held(x, c.counted_on) > 0 order by x.id;
    return c.id;
  end if;
  if v_act in ('DECIDE', 'TAKE_BACK') then
    select x.* into n from cst.warehouse_count_line x where x.id = nullif(p ->> 'line', '')::bigint and x.tenant_id = v_t for update;
    if n.id is null then raise exception 'Count not found'; end if;
    select * into c from cst.warehouse_count x where x.id = n.count_id;
    if c.closed_at is null then raise exception 'Close the count first'; end if;
    if v_act = 'TAKE_BACK' then
      if n.decision is null then raise exception 'Customs has not decided about this difference'; end if;
      if nullif(btrim(p ->> 'reason'), '') is null then raise exception 'Enter the reason'; end if;
      if n.move_id is not null and not exists (select 1 from cst.file_move b where b.takes_back = n.move_id) then perform public.fn_file_move_save(jsonb_build_object('kind', 'TAKEN_BACK', 'move', n.move_id, 'note', p ->> 'reason')); end if;
      update cst.warehouse_count_line x set decision = null, decision_ref = null, decided_on = null, decided_by = null, move_id = null where x.id = n.id;
      return c.id;
    end if;
    v_gap := n.found - coalesce(n.book, 0);
    if n.decision is not null then raise exception 'Customs decided about this difference already'; end if;
    if v_gap = 0 then raise exception 'There is no difference here'; end if;
    if not coalesce(p ->> 'decision' = any (case when v_gap < 0 then '{DUTY,ACCEPTED}' else '{ENTERED,SENT_AWAY,ACCEPTED}' end::text[]), false) then raise exception 'Choose the decision of customs'; end if;
    if v_ref is null then raise exception 'Enter the number or the paper that proves it'; end if;
    if cst.fn_day(p ->> 'decided_on') < c.counted_on then raise exception 'Customs cannot decide before the count'; end if;
    -- what is missing leaves the books of the customs file with the same paper, so nobody writes it twice
    if v_gap < 0 then v_move := public.fn_file_move_save(jsonb_build_object('kind', case p ->> 'decision' when 'DUTY' then 'DUTY_PAID' else 'CUSTOMS_END' end, 'lot', n.lot_id, 'quantity', -v_gap, 'happened_on', p ->> 'decided_on', 'reference', v_ref, 'note', n.reason)); end if;
    update cst.warehouse_count_line x set decision = p ->> 'decision', decision_ref = v_ref, decided_on = cst.fn_day(p ->> 'decided_on'), decided_by = auth.uid(), move_id = v_move where x.id = n.id;
    return c.id;
  end if;
  select * into c from cst.warehouse_count x where x.id = nullif(p ->> 'id', '')::uuid and x.tenant_id = v_t for update;
  if c.id is null then raise exception 'Count not found'; end if;
  if c.closed_at is not null then raise exception 'This count is closed'; end if;
  if v_act = 'DELETE' then
    if exists (select 1 from cst.paper x where x.about = 'WAREHOUSE_COUNT' and x.about_id = c.id and x.removed_at is null) then raise exception 'Take out its papers first'; end if;
    delete from cst.warehouse_count x where x.id = c.id;
    return c.id;
  end if;
  if v_act is null or v_act not in ('SAVE', 'CLOSE') then raise exception 'Choose what to do with the count'; end if;
  for r in select * from jsonb_to_recordset(case when jsonb_typeof(p -> 'lines') = 'array' then p -> 'lines' else '[]' end) as x (id bigint, found text, reason text) loop
    if nullif(r.found, '')::numeric < 0 then raise exception 'A quantity is 0 or more'; end if;
    update cst.warehouse_count_line x set found = nullif(r.found, '')::numeric, reason = left(nullif(btrim(r.reason), ''), 1000) where x.id = r.id and x.count_id = c.id;
  end loop;
  -- goods that no customs file names
  if jsonb_typeof(p -> 'extra') = 'array' then
    delete from cst.warehouse_count_line x where x.count_id = c.id and x.lot_id is null;
    for r in select * from jsonb_to_recordset(p -> 'extra') as x (description text, uom text, found text, reason text) loop
      if nullif(btrim(r.description), '') is null then raise exception 'Describe the goods'; end if;
      if not exists (select 1 from md.uom u where u.uom_code = r.uom and u.active) then raise exception 'Choose the unit'; end if;
      if not coalesce(nullif(r.found, '')::numeric > 0, false) then raise exception 'Enter a quantity above 0'; end if;
      insert into cst.warehouse_count_line (count_id, tenant_id, description, uom, found, reason) values (c.id, v_t, left(btrim(r.description), 300), r.uom, r.found::numeric, left(nullif(btrim(r.reason), ''), 1000));
    end loop;
  end if;
  if v_act = 'SAVE' then return c.id; end if;
  update cst.warehouse_count_line x set book = coalesce((select cst.fn_lot_held(y, c.counted_on) from cst.file_lot y where y.id = x.lot_id), 0) where x.count_id = c.id;
  for r in select x.*, coalesce(y.description, x.description) as name from cst.warehouse_count_line x left join cst.file_lot y on y.id = x.lot_id where x.count_id = c.id order by x.id loop
    if r.found is null then raise exception 'Enter what was found of %', r.name; end if;
    if r.found <> r.book and r.reason is null then raise exception 'Enter why % differs from the books', r.name; end if;
  end loop;
  if not exists (select 1 from cst.paper x where x.about = 'WAREHOUSE_COUNT' and x.about_id = c.id and x.removed_at is null) then raise exception 'Add the signed list of the count first'; end if;
  update cst.warehouse_count x set closed_at = now(), closed_by = auth.uid() where x.id = c.id;
  return c.id;
exception when unique_violation then raise exception 'This warehouse has an open count already';
end $$;

create function public.fn_trn_save(p jsonb) returns uuid language plpgsql security definer set search_path to '' as $$
declare f cst.customs_file; v_from text := nullif(upper(btrim(p ->> 'origin_office')), ''); v_to text := nullif(upper(btrim(p ->> 'destination_office')), ''); v_out date := nullif(p ->> 'departs_on', '')::date; v_in date := nullif(p ->> 'expected_on', '')::date;
begin
  perform public.fn_need_module('TRN');
  perform cst.fn_work_tenant('DUTY', 'PREPARE', 'TRN');
  f := cst.fn_file_for_change(p ->> 'file', 'PREPARE');
  if f.route is null or f.route not like 'TR%' then raise exception 'This customs file is no transit'; end if;
  if f.closed_at is not null then raise exception 'This customs file is closed. Open it again first.'; end if;
  if exists (select 1 from unnest(array[v_from, v_to]) o where o is not null and not exists (select 1 from md.unl u where u.unl_code = o)) then raise exception 'Choose the customs office from the list'; end if;
  if v_from = v_to then raise exception 'A transit goes from one customs office to another one'; end if;
  if v_in < v_out then raise exception 'The goods cannot arrive before they leave'; end if;
  insert into cst.transit as x (file_id, tenant_id, origin_office, destination_office, road, departs_on, expected_on) values (f.id, f.tenant_id, v_from, v_to, left(nullif(btrim(p ->> 'road'), ''), 1000), v_out, v_in)
    on conflict (file_id) do update set origin_office = excluded.origin_office, destination_office = excluded.destination_office, road = excluded.road, departs_on = excluded.departs_on, expected_on = excluded.expected_on, updated_by = auth.uid(), updated_at = now();
  return f.id;
end $$;

create function public.fn_trn_step(p jsonb) returns bigint language plpgsql security definer set search_path to '' as $$
declare v_t uuid := cst.fn_work_tenant('DUTY', 'PREPARE', 'TRN'); f cst.customs_file; s cst.transit_step; v_id bigint; v_why text := left(nullif(btrim(p ->> 'reason'), ''), 2000);
begin
  perform public.fn_need_module('TRN');
  if nullif(p ->> 'undo', '') is not null then
    select * into s from cst.transit_step x where x.id = (p ->> 'undo')::bigint and x.tenant_id = v_t for update;
    if s.id is null then raise exception 'This step was not found'; end if;
    if s.undone_at is not null then raise exception 'This was already taken back'; end if;
    if v_why is null then raise exception 'Enter the reason'; end if;
    update cst.transit_step x set undone_at = now(), undone_by = auth.uid(), undone_why = v_why where x.id = s.id;
    return s.id;
  end if;
  f := cst.fn_file_for_change(p ->> 'file', 'PREPARE');
  if f.route is null or f.route not like 'TR%' then raise exception 'This customs file is no transit'; end if;
  if coalesce(p ->> 'kind', '') not in ('ASKED_CARRIER', 'ASKED_OFFICE', 'TOLD_CUSTOMS', 'FOUND', 'NOTE') then raise exception 'Choose what was done'; end if;
  if nullif(btrim(p ->> 'note'), '') is null then raise exception 'Describe what was done and what the answer was'; end if;
  insert into cst.transit_step (file_id, tenant_id, kind, happened_on, reference, note) values (f.id, v_t, p ->> 'kind', cst.fn_day(p ->> 'happened_on'), left(nullif(btrim(p ->> 'reference'), ''), 200), left(btrim(p ->> 'note'), 2000)) returning id into v_id;
  return v_id;
end $$;

revoke all on function public.fn_bwh_home(), public.fn_bwh_save(jsonb), public.fn_bwh_place(jsonb), public.fn_bwh_count(jsonb), public.fn_trn_home(), public.fn_trn_save(jsonb), public.fn_trn_step(jsonb) from public, anon;
grant execute on function public.fn_bwh_home(), public.fn_bwh_save(jsonb), public.fn_bwh_place(jsonb), public.fn_bwh_count(jsonb), public.fn_trn_home(), public.fn_trn_save(jsonb), public.fn_trn_step(jsonb) to authenticated;

-- 6. Papers, last days and open steps -------------------------------------------------------------------------------------------------------

do $$
declare v text := (select pg_get_constraintdef(c.oid) from pg_constraint c where c.conrelid = 'cst.paper'::regclass and c.conname = 'paper_about_check');
begin
  alter table cst.paper drop constraint paper_about_check;
  execute 'alter table cst.paper add constraint paper_about_check ' || replace(v, '''PERMIT''::text', '''PERMIT''::text, ''WAREHOUSE''::text, ''WAREHOUSE_COUNT''::text');
end $$;
select pg_temp.patch('public.fn_cst_paper_save', $a$      when 'PERMIT' then$a$, $b$      when 'WAREHOUSE' then exists (select 1 from cst.warehouse n where n.id = v_of and n.tenant_id = v_t)
      when 'WAREHOUSE_COUNT' then exists (select 1 from cst.warehouse_count n where n.id = v_of and n.tenant_id = v_t)
      when 'PERMIT' then$b$);
select pg_temp.patch('public.fn_cst_paper_remove', $a$  update cst.paper set removed_at$a$, $b$  if f.about = 'WAREHOUSE_COUNT' and exists (select 1 from cst.warehouse_count n where n.id = f.about_id and n.closed_at is not null)
    and not exists (select 1 from cst.paper x where x.about = f.about and x.about_id = f.about_id and x.removed_at is null and x.id <> f.id) then
    raise exception 'This record stands on this document. Add the right one first.'; end if;
  update cst.paper set removed_at$b$);
select pg_temp.patch('cst.fn_last_days', $a$  union all select 'CLAIM',$a$, $b$  union all select 'WAREHOUSE', w.name || ' · ' || w.licence_no, w.licence_until from cst.warehouse w where w.tenant_id = p_tenant and w.ended_on is null and w.licence_until is not null and public.fn_module_on(p_tenant, 'BWH')
  union all select 'TRANSIT', x.ref, x.expected_on from cst.fn_transits(p_tenant) x where x.state = 'ON_THE_WAY' and x.expected_on is not null and public.fn_module_on(p_tenant, 'TRN')
  union all select 'CLAIM',$b$);
select pg_temp.patch('public.fn_open_steps', $a$      union all select 'DRAWBACK', 'OPEN_RIGHT'$a$, $b$      union all select 'REMIND', 'PLACE_GOODS', 'CUSTOMS', s.reference, l.description, null, 'BWH', l.id::text from cst.file_lot l join cst.customs_file c on c.id = l.file_id join s on s.id = c.shipment_id
        where v_duty and public.fn_module_on(v_t, 'BWH') and not public.fn_my_module_off('BWH') and l.tenant_id = v_t and l.place = 'BONDED' and l.earlier_ref is null and cst.fn_lot_live(l) and cst.fn_lot_open(l) > 0 and (select x.released from cst.fn_file_facts(c.id) x) and not exists (select 1 from cst.warehouse_stay q where q.lot_id = l.id)
      union all select 'REMIND', 'COUNT_DECISION', 'CUSTOMS', w.name, c.counted_on::text, null, 'BWH', c.id::text from cst.warehouse_count c join cst.warehouse w on w.id = c.warehouse_id
        where v_duty and public.fn_module_on(v_t, 'BWH') and not public.fn_my_module_off('BWH') and c.tenant_id = v_t and c.closed_at is not null and exists (select 1 from cst.warehouse_count_line n where n.count_id = c.id and n.found <> n.book and n.decision is null)
      union all select 'REMIND', 'PLAN_TRANSIT', 'CUSTOMS', x.ref, null, null, 'TRN', x.file_id::text from cst.fn_transits(v_t) x where v_duty and public.fn_module_on(v_t, 'TRN') and not public.fn_my_module_off('TRN') and x.state <> 'ARRIVED' and x.expected_on is null
      union all select 'DRAWBACK', 'OPEN_RIGHT'$b$);

-- 7. Temporary release: for what, and where customs allows it -------------------------------------------------------------------------------

alter table cst.machine_stay add column purpose text check (purpose in ('PROJECT', 'CONSTRUCTION', 'EXHIBITION', 'TESTING', 'TOOLS', 'DEMONSTRATION', 'OTHER')), add column allowed_place text check (length(allowed_place) <= 200);
comment on column cst.machine_stay.purpose is 'For what customs released it temporarily';
comment on column cst.machine_stay.allowed_place is 'The place that customs approved. Where the machine is now is in cst.machine_move.';
select pg_temp.patch('public.fn_tad_machine_save', $a$  v_export := x.export_line_id;$a$, $b$  if nullif(p ->> 'purpose', '') is not null and p ->> 'purpose' not in ('PROJECT', 'CONSTRUCTION', 'EXHIBITION', 'TESTING', 'TOOLS', 'DEMONSTRATION', 'OTHER') then raise exception 'Choose the purpose from the list'; end if;
  v_export := x.export_line_id;$b$);
select pg_temp.patch('public.fn_tad_machine_save', $a$permit_no, approved_until)
    values$a$, $b$permit_no, approved_until, purpose, allowed_place)
    values$b$);
select pg_temp.patch('public.fn_tad_machine_save', $a$left(nullif(trim(p ->> 'permit_no'), ''), 100), v_until)$a$, $b$left(nullif(trim(p ->> 'permit_no'), ''), 100), v_until,
      case when p ? 'purpose' then nullif(p ->> 'purpose', '') else x.purpose end, case when p ? 'allowed_place' then left(nullif(trim(p ->> 'allowed_place'), ''), 200) else x.allowed_place end)$b$);
select pg_temp.patch('public.fn_tad_machine_save', $a$approved_until = excluded.approved_until,$a$, $b$approved_until = excluded.approved_until, purpose = excluded.purpose, allowed_place = excluded.allowed_place,$b$);
select pg_temp.patch('public.fn_tad_machines', $a$'approved_until', x.approved_until,$a$, $b$'approved_until', x.approved_until, 'purpose', x.purpose, 'allowed_place', x.allowed_place,$b$);

select public.fn_app_change_note('Customs', 'Bonded warehouses and transits have a page of their own, each with its own switch in the settings: https://mylogistics.bykonsol.app/customs/warehouses lists the warehouses with their licence, where the goods are, transfers and counts with the decision of customs; https://mylogistics.bykonsol.app/customs/transit shows customs offices, approved road, expected arrival and the steps for late goods. A temporary release keeps its purpose and the place that customs approved.');
