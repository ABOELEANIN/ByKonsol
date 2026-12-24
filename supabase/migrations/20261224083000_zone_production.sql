-- Production in a free or economic zone (owner's programme V5.0, FZN-10 and EZN): material goes into work, products, by-products, scrap and losses
-- come out of it, and goods without an import line have a balance of their own. Nothing here takes goods out of customs custody: material stays
-- in the book of customs until an export, a certificate or a release with its paper. This says only where it is until then.

-- 1. Tables -------------------------------------------------------------------------------------------------------------------
create table cst.zone_order (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  order_no text not null check (length(trim(order_no)) between 1 and 60),
  regime text not null check (regime in ('FREE_ZONE', 'ECONOMIC_ZONE')),
  item_code text not null,
  uom text not null,
  planned numeric(28,10) not null check (planned > 0),
  started_on date not null,
  recipe_id bigint references goods_services.recipe (recipe_id),
  status text not null default 'OPEN' check (status in ('OPEN', 'FINISHED', 'CANCELLED')),
  produced numeric(28,10) check (produced > 0),
  finished_on date check (finished_on >= started_on),
  note text check (length(note) <= 2000),
  reason text check (length(reason) <= 2000),
  prepared_by uuid default auth.uid(),
  finished_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, order_no),
  check ((status = 'FINISHED') = (produced is not null and finished_on is not null))
);
comment on table cst.zone_order is 'One batch made in a zone. Its material is work in progress until the order is finished; then it is in the products. A delivery in parts takes one order for each part.';
create index ix_zone_order_recipe on cst.zone_order (recipe_id);

create table cst.zone_move (
  id bigint primary key generated always as identity,
  tenant_id uuid not null references core.organizations (organization_id),
  regime text not null check (regime in ('FREE_ZONE', 'ECONOMIC_ZONE')),
  order_id uuid references cst.zone_order (id),
  kind text not null check (kind in ('ISSUE', 'RETURN', 'SCRAP', 'LOSS', 'BYPRODUCT', 'LOCAL_IN', 'OUT')),
  item_code text not null,
  lot_no text,
  qty numeric(28,10) not null check (qty > 0),
  moved_on date not null,
  reference text check (length(reference) <= 200),
  reason text check (length(reason) <= 500),
  reverses_id bigint unique references cst.zone_move (id),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check ((kind in ('LOCAL_IN', 'OUT')) = (order_id is null)),
  check (kind not in ('LOCAL_IN', 'OUT', 'BYPRODUCT') or lot_no is null),
  check (kind not in ('LOCAL_IN', 'OUT') or reference is not null),
  check (reverses_id is null or reason is not null)
);
comment on table cst.zone_move is 'Movements inside a zone, never changed: a mistake is taken back by a second row. lot_no = a lot with an import line; empty = local material, a product or a by-product.';
create index ix_zone_move_order on cst.zone_move (order_id);
create index ix_zone_move_item on cst.zone_move (tenant_id, regime, item_code, lot_no);
create trigger trg_10_append_only before update or delete on cst.zone_move for each row execute function goods_services.guard_append_only();

do $$
declare t text; own text := '((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any(coalesce((select public.fn_director_companies()), ''{}''::uuid[])))';
begin
  foreach t in array array['zone_order', 'zone_move'] loop
    execute format('alter table cst.%I enable row level security', t);
    execute format('revoke all on cst.%I from public, anon, authenticated', t);
    execute format('grant select on cst.%I to authenticated', t);
    execute format('create policy tenant_read on cst.%I for select to authenticated using %s', t, own);
    execute format('create policy "managers: read" on cst.%I as restrictive for select to authenticated using ((select public.fn_is_manager()))', t);
    perform audit.fn_attach(format('cst.%I', t)::regclass, '{updated_at}');
  end loop;
end $$;

-- 2. Reading ------------------------------------------------------------------------------------------------------------------
-- What each order took and gave until a day. used = taken, less returned, scrap and loss: work in progress, or in the products once it is finished.
create function cst.fn_zone_work(p_tenant uuid, p_to date)
returns table (order_id uuid, regime text, finished_on date, item_code text, lot_no text, issued numeric, returned numeric, scrap numeric, loss numeric, byproduct numeric, used numeric)
language sql stable security invoker set search_path to ''
as $$
  with m as (select o.id, o.regime, case when o.finished_on <= p_to then o.finished_on end as done, v.item_code, v.lot_no, v.kind, case when v.reverses_id is null then v.qty else -v.qty end as q
    from cst.zone_order o join cst.zone_move v on v.order_id = o.id where o.tenant_id = p_tenant and v.moved_on <= p_to),
  s as (select m.id, m.regime, m.done, m.item_code, m.lot_no, coalesce(sum(m.q) filter (where m.kind = 'ISSUE'), 0) as i, coalesce(sum(m.q) filter (where m.kind = 'RETURN'), 0) as r,
      coalesce(sum(m.q) filter (where m.kind = 'SCRAP'), 0) as s, coalesce(sum(m.q) filter (where m.kind = 'LOSS'), 0) as l, coalesce(sum(m.q) filter (where m.kind = 'BYPRODUCT'), 0) as b
    from m group by m.id, m.regime, m.done, m.item_code, m.lot_no)
  select s.id, s.regime, s.done, s.item_code, s.lot_no, s.i, s.r, s.s, s.l, s.b, s.i - s.r - s.s - s.l from s
$$;

-- Where the balance of customs of each lot is. What leaves by an export or a certificate comes out of the products, what is destroyed out of the
-- waste; the store is the rest, so the four always add up to the book. A store below 0 means that a movement is missing.
create function cst.fn_zone_places(p_tenant uuid, p_regime text, p_to date)
returns table (item_code text, lot_no text, book numeric, in_store numeric, in_work numeric, in_products numeric, waste numeric)
language sql stable security invoker set search_path to ''
as $$
  with w as (select k.item_code, k.lot_no, coalesce(sum(k.used) filter (where k.finished_on is null), 0) as working, coalesce(sum(k.used) filter (where k.finished_on is not null), 0) as made,
      sum(k.scrap + k.loss) as waste, min(k.finished_on) as first_made,
      (select min(v.moved_on) from cst.zone_move v where v.tenant_id = p_tenant and v.regime = p_regime and v.item_code = k.item_code and v.lot_no = k.lot_no and v.kind in ('SCRAP', 'LOSS')) as first_waste
    from cst.fn_zone_work(p_tenant, p_to) k where k.regime = p_regime and k.lot_no is not null group by k.item_code, k.lot_no),
  b as (select m.item_code, m.lot_no, sum(m.qty) as book, -coalesce(sum(m.qty) filter (where m.kind = 'USED' and m.moved_on >= w.first_made), 0) as exported, -coalesce(sum(m.qty) filter (where m.kind = 'DESTROYED' and m.moved_on >= w.first_waste), 0) as destroyed
    from cst.fn_custody_moves(p_tenant) m left join w on w.item_code = m.item_code and w.lot_no = m.lot_no where m.regime = p_regime and m.moved_on <= p_to group by m.item_code, m.lot_no),
  c as (select l.item_code, l.lot_no, sum(l.quantity) as sold from cst.component_line l join cst.component_certificate x on x.id = l.certificate_id join w on w.item_code = l.item_code and w.lot_no = l.lot_no
    where x.tenant_id = p_tenant and x.status = 'RELEASED' and x.released_on between w.first_made and p_to group by l.item_code, l.lot_no),
  s as (select b.item_code, b.lot_no, b.book, coalesce(w.working, 0) as working, greatest(coalesce(w.made, 0) - b.exported - coalesce(c.sold, 0), 0) as made, greatest(coalesce(w.waste, 0) - b.destroyed, 0) as waste
    from b left join w on w.item_code = b.item_code and w.lot_no = b.lot_no left join c on c.item_code = b.item_code and c.lot_no = b.lot_no)
  select s.item_code, s.lot_no, s.book, s.book - s.working - s.made - s.waste, s.working, s.made, s.waste from s
$$;

-- Goods without an import line: local material, products and by-products. Exports and certificates count from the first day the goods are here.
create function cst.fn_zone_goods(p_tenant uuid, p_to date)
returns table (regime text, item_code text, received numeric, made numeric, byproduct numeric, used numeric, in_work numeric, waste numeric, exported numeric, sold numeric, gone numeric, on_hand numeric)
language sql stable security invoker set search_path to ''
as $$
  with m as (
    select v.regime, v.item_code, v.moved_on as day, v.kind, case when v.reverses_id is null then v.qty else -v.qty end as q from cst.zone_move v where v.tenant_id = p_tenant and v.lot_no is null and v.moved_on <= p_to
    union all
    select o.regime, o.item_code, o.finished_on, 'MADE', o.produced from cst.zone_order o where o.tenant_id = p_tenant and o.finished_on <= p_to),
  g as (select m.regime, m.item_code, min(m.day) as first_day, coalesce(sum(m.q) filter (where m.kind = 'LOCAL_IN'), 0) as received, coalesce(sum(m.q) filter (where m.kind = 'MADE'), 0) as made,
      coalesce(sum(m.q) filter (where m.kind = 'BYPRODUCT'), 0) as byproduct, coalesce(sum(m.q) filter (where m.kind = 'OUT'), 0) as gone from m group by m.regime, m.item_code),
  w as (select k.regime, k.item_code, sum(k.issued - k.returned) as taken, coalesce(sum(k.used) filter (where k.finished_on is null), 0) as working, coalesce(sum(k.used) filter (where k.finished_on is not null), 0) as used, sum(k.scrap + k.loss) as waste
    from cst.fn_zone_work(p_tenant, p_to) k where k.lot_no is null group by k.regime, k.item_code),
  x as (select g.regime, g.item_code, sum(case e.kind when 'BUILD' then e.qty else -e.qty end) as q
    from g join goods_services.export_consumption e on e.organization_uid = core.tenant_org(p_tenant) and e.output_item = g.item_code and e.as_of between g.first_day and p_to
    where exists (select 1 from goods_services.export_consumption_alloc a join goods_services.lot l on l.organization_uid = a.organization_uid and l.item_code = a.input_item and l.lot_no = a.input_lot
      where a.organization_uid = e.organization_uid and a.consumption_id = e.consumption_id and l.customs_regime = g.regime) group by g.regime, g.item_code),
  c as (select g.regime, g.item_code, sum(t.quantity) as q from g join cst.component_certificate t on t.tenant_id = p_tenant and t.regime = g.regime and t.item_code = g.item_code and t.status = 'RELEASED' and t.released_on between g.first_day and p_to
    group by g.regime, g.item_code)
  select g.regime, g.item_code, g.received, g.made, g.byproduct, coalesce(w.used, 0), coalesce(w.working, 0), coalesce(w.waste, 0), coalesce(x.q, 0), coalesce(c.q, 0), g.gone,
    g.received + g.made + g.byproduct - g.gone - coalesce(w.taken, 0) - coalesce(x.q, 0) - coalesce(c.q, 0)
  from g left join w using (regime, item_code) left join x using (regime, item_code) left join c using (regime, item_code)
$$;

-- What can still be taken: of a lot what is in the store, of other goods what is on hand
create function cst.fn_zone_left(p_tenant uuid, p_regime text, p_item text, p_lot text)
returns numeric
language sql stable security invoker set search_path to ''
as $$
  select coalesce(case when p_lot is null then (select g.on_hand from cst.fn_zone_goods(p_tenant, current_date) g where g.regime = p_regime and g.item_code = p_item)
    else (select s.in_store from cst.fn_zone_places(p_tenant, p_regime, current_date) s where s.item_code = p_item and s.lot_no = p_lot) end, 0)
$$;

-- What the bill of material says an order needs. Empty when it cannot be worked out, so that the page still opens.
create function cst.fn_zone_recipe(p_org text, p_recipe bigint, p_qty numeric, p_day date)
returns jsonb
language plpgsql stable security invoker set search_path to ''
as $$
begin
  return coalesce((select jsonb_agg(jsonb_build_object('item_code', c.component_code, 'qty', c.qty, 'uom', c.uom) order by c.line_no) from goods_services.recipe_components(p_org, p_recipe, p_qty, p_day) c), '[]');
exception when check_violation then return '[]';
end $$;

create function public.fn_zone_making()
returns jsonb
language plpgsql stable security definer set search_path to ''
as $$
declare v_t uuid := public.current_tenant_id(); v_co text;
begin
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not public.fn_is_manager() then raise exception 'This page is for the Logistics Manager and admins.' using errcode = '42501'; end if;
  v_co := core.tenant_org(v_t);
  return jsonb_build_object(
    'orders', coalesce((select jsonb_agg(to_jsonb(o) - 'tenant_id' - 'created_at' - 'updated_at' - 'prepared_by' - 'finished_by' || jsonb_build_object('description', g.description,
        'recipe_version', (select r.version from goods_services.recipe r where r.recipe_id = o.recipe_id),
        'prepared_by', (select u.full_name from public.users u where u.id = o.prepared_by), 'finished_by', (select u.full_name from public.users u where u.id = o.finished_by),
        'materials', coalesce((select jsonb_agg(to_jsonb(w) - 'order_id' - 'regime' - 'finished_on' || jsonb_build_object('uom', n.base_uom) order by w.item_code, w.lot_no) from cst.fn_zone_work(v_t, current_date) w
          left join goods_services.goods_services n on n.organization_uid = v_co and n.item_code = w.item_code where w.order_id = o.id), '[]'),
        'expected', cst.fn_zone_recipe(v_co, o.recipe_id, coalesce(o.produced, o.planned), o.started_on),
        'moves', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'kind', m.kind, 'item_code', m.item_code, 'lot_no', m.lot_no, 'qty', m.qty, 'moved_on', m.moved_on, 'reason', m.reason, 'reverses_id', m.reverses_id,
            'undone', exists (select 1 from cst.zone_move b where b.reverses_id = m.id), 'by', (select u.full_name from public.users u where u.id = m.created_by)) order by m.id desc)
          from cst.zone_move m where m.order_id = o.id), '[]')) order by o.status = 'OPEN' desc, o.started_on desc, o.created_at desc)
      from cst.zone_order o left join goods_services.goods_services g on g.organization_uid = v_co and g.item_code = o.item_code where o.tenant_id = v_t), '[]'),
    'lots', coalesce((select jsonb_agg(jsonb_build_object('regime', r.regime) || to_jsonb(s) || jsonb_build_object('uom', g.base_uom, 'description', g.description) order by r.regime, s.item_code, s.lot_no)
      from unnest(array['FREE_ZONE', 'ECONOMIC_ZONE']) r (regime) cross join lateral cst.fn_zone_places(v_t, r.regime, current_date) s
      left join goods_services.goods_services g on g.organization_uid = v_co and g.item_code = s.item_code where s.book <> 0 or s.in_store <> 0 or s.in_work <> 0), '[]'),
    'goods', coalesce((select jsonb_agg(to_jsonb(s) || jsonb_build_object('uom', g.base_uom, 'description', g.description) order by s.regime, s.item_code)
      from cst.fn_zone_goods(v_t, current_date) s left join goods_services.goods_services g on g.organization_uid = v_co and g.item_code = s.item_code), '[]'),
    'outside', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'regime', m.regime, 'kind', m.kind, 'item_code', m.item_code, 'qty', m.qty, 'moved_on', m.moved_on, 'reference', m.reference, 'reason', m.reason, 'reverses_id', m.reverses_id,
        'undone', exists (select 1 from cst.zone_move b where b.reverses_id = m.id), 'by', (select u.full_name from public.users u where u.id = m.created_by)) order by m.id desc)
      from cst.zone_move m where m.tenant_id = v_t and m.order_id is null), '[]'));
end $$;

-- 3. Writing ------------------------------------------------------------------------------------------------------------------
create function public.fn_zone_order_save(p jsonb)
returns uuid
language plpgsql security definer set search_path to ''
as $$
declare v_t uuid := cst.fn_manager_tenant(); v_co text := core.tenant_org(v_t); v_id uuid := nullif(p ->> 'id', '')::uuid; o cst.zone_order; v_no text := nullif(trim(p ->> 'order_no'), ''); v_regime text := p ->> 'regime'; v_item text := p ->> 'item_code';
  v_day date := cst.fn_day(p ->> 'started_on'); v_uom text; v_first date;
begin
  if v_regime is null or v_regime not in ('FREE_ZONE', 'ECONOMIC_ZONE') then raise exception 'Choose the zone'; end if;
  if not public.fn_module_on(v_t, case v_regime when 'FREE_ZONE' then 'FZN' else 'EZN' end) then raise exception 'This module is switched off for this organization. The Logistics Manager can switch it on in Settings.'; end if;
  select g.base_uom into v_uom from goods_services.goods_services g where g.organization_uid = v_co and g.item_code = v_item;
  if v_uom is null then raise exception 'Choose the product'; end if;
  if coalesce(nullif(p ->> 'planned', '')::numeric, 0) <= 0 then raise exception 'Quantity must be more than 0'; end if;
  if v_id is null then
    if v_no is null then select 'PRD-' || to_char(current_date, 'YYYY') || '-' || (count(*) + 1) into v_no from cst.zone_order where tenant_id = v_t; end if;
    insert into cst.zone_order (tenant_id, order_no, regime, item_code, uom, planned, started_on) values (v_t, v_no, v_regime, v_item, v_uom, (p ->> 'planned')::numeric, v_day) returning id into v_id;
  else
    select * into o from cst.zone_order where id = v_id and tenant_id = v_t for update;
    if o.id is null then raise exception 'Order not found'; end if;
    if o.status <> 'OPEN' then raise exception 'Only an open order can be changed'; end if;
    select min(m.moved_on) into v_first from cst.zone_move m where m.order_id = o.id;
    if v_first is not null and (o.regime, o.item_code) is distinct from (v_regime, v_item) then raise exception 'This order has movements: its zone and its product stay'; end if;
    if v_day > v_first then raise exception 'The first movement was on %. The order cannot start after it.', v_first; end if;
  end if;
  update cst.zone_order set order_no = coalesce(v_no, order_no), regime = v_regime, item_code = v_item, uom = v_uom, planned = (p ->> 'planned')::numeric, started_on = v_day, note = nullif(trim(p ->> 'note'), ''),
    recipe_id = (select max(r.recipe_id) from goods_services.recipe r where r.organization_uid = v_co and r.item_code = v_item and r.status <> 'DRAFT' and r.effective_from <= v_day and (r.effective_to is null or r.effective_to >= v_day)),
    prepared_by = auth.uid(), updated_at = now() where id = v_id;
  return v_id;
exception when unique_violation then raise exception 'You already have an order with this number';
end $$;

-- One movement. With an order: ISSUE, RETURN, SCRAP, LOSS, BYPRODUCT. Without one: LOCAL_IN and OUT, each with its paper.
create function public.fn_zone_move_save(p jsonb)
returns bigint
language plpgsql security definer set search_path to ''
as $$
declare v_t uuid := cst.fn_manager_tenant(); v_co text := core.tenant_org(v_t); o cst.zone_order; v_kind text := p ->> 'kind'; v_item text := p ->> 'item_code'; v_lot text := nullif(p ->> 'lot_no', ''); v_regime text := p ->> 'regime';
  v_q numeric := nullif(p ->> 'qty', '')::numeric; v_day date := cst.fn_day(p ->> 'moved_on'); v_ref text := nullif(trim(p ->> 'reference'), ''); v_in date; v_left numeric; v_id bigint; v_inside boolean := v_kind in ('ISSUE', 'RETURN', 'SCRAP', 'LOSS', 'BYPRODUCT');
begin
  if v_inside is null or not v_inside and v_kind not in ('LOCAL_IN', 'OUT') then raise exception 'Choose what happened'; end if;
  if coalesce(v_q, 0) <= 0 then raise exception 'Quantity must be more than 0'; end if;
  if v_inside then
    select * into o from cst.zone_order where id = nullif(p ->> 'order_id', '')::uuid and tenant_id = v_t for update;
    if o.id is null then raise exception 'Order not found'; end if;
    if o.status <> 'OPEN' then raise exception 'Only an open order can be changed'; end if;
    if v_day < o.started_on then raise exception 'The order starts on %', o.started_on; end if;
    v_regime := o.regime;
  else
    if v_regime is null or v_regime not in ('FREE_ZONE', 'ECONOMIC_ZONE') then raise exception 'Choose the zone'; end if;
    if v_ref is null then raise exception 'Enter the number of the paper'; end if;
  end if;
  if not public.fn_module_on(v_t, case v_regime when 'FREE_ZONE' then 'FZN' else 'EZN' end) then raise exception 'This module is switched off for this organization. The Logistics Manager can switch it on in Settings.'; end if;
  if v_kind in ('LOCAL_IN', 'OUT', 'BYPRODUCT') then v_lot := null; end if;
  if v_lot is not null then
    select l.received_on into v_in from goods_services.lot l where l.organization_uid = v_co and l.item_code = v_item and l.lot_no = v_lot and l.customs_regime = v_regime;
    if v_in is null then raise exception 'Choose a lot that is in custody under this regime'; end if;
    if v_day < v_in then raise exception 'Lot % came in on %', v_lot, v_in; end if;
  elsif not exists (select 1 from goods_services.goods_services g where g.organization_uid = v_co and g.item_code = v_item) then raise exception 'Choose the goods';
  end if;
  if v_inside and v_kind <> 'BYPRODUCT' and v_item = o.item_code then raise exception 'A product is not made of itself'; end if;
  if v_kind in ('ISSUE', 'OUT') then
    v_left := cst.fn_zone_left(v_t, v_regime, v_item, v_lot);
    if v_q > v_left then raise exception 'Only % of % can be taken', trim_scale(greatest(v_left, 0)), coalesce(v_lot, v_item) using errcode = '23514'; end if;
  elsif v_kind in ('RETURN', 'SCRAP', 'LOSS') then
    select coalesce(sum(w.used), 0) into v_left from cst.fn_zone_work(v_t, current_date) w where w.order_id = o.id and w.item_code = v_item and w.lot_no is not distinct from v_lot;
    if v_q > v_left then raise exception 'Only % of % is in work', trim_scale(v_left), coalesce(v_lot, v_item) using errcode = '23514'; end if;
  end if;
  perform goods_services.period_open(v_co, v_regime, v_day);
  insert into cst.zone_move (tenant_id, regime, order_id, kind, item_code, lot_no, qty, moved_on, reference, reason)
    values (v_t, v_regime, o.id, v_kind, v_item, v_lot, v_q, v_day, v_ref, nullif(trim(p ->> 'reason'), '')) returning id into v_id;
  return v_id;
end $$;

-- Takes a movement back with a second row on the same day, or today when that day is in a closed period
create function public.fn_zone_move_undo(p_move bigint, p_reason text)
returns void
language plpgsql security definer set search_path to ''
as $$
declare v_t uuid := cst.fn_manager_tenant(); v_co text := core.tenant_org(v_t); m cst.zone_move; v_day date;
begin
  select * into m from cst.zone_move where id = p_move and tenant_id = v_t;
  if m.id is null then raise exception 'Movement not found'; end if;
  if nullif(trim(p_reason), '') is null then raise exception 'Enter the reason'; end if;
  if m.reverses_id is not null or exists (select 1 from cst.zone_move b where b.reverses_id = m.id) then raise exception 'This movement was already taken back'; end if;
  if m.order_id is not null and not exists (select 1 from cst.zone_order o where o.id = m.order_id and o.status = 'OPEN') then raise exception 'Only an open order can be changed'; end if;
  v_day := case when exists (select 1 from cst.custody_period c where c.tenant_id = v_t and c.regime = m.regime and c.status = 'CLOSED' and c.last_day >= m.moved_on) then current_date else m.moved_on end;
  insert into cst.zone_move (tenant_id, regime, order_id, kind, item_code, lot_no, qty, moved_on, reference, reason, reverses_id)
    values (v_t, m.regime, m.order_id, m.kind, m.item_code, m.lot_no, m.qty, v_day, m.reference, trim(p_reason), m.id);
  if m.kind = 'ISSUE' and (select sum(w.used) from cst.fn_zone_work(v_t, current_date) w where w.order_id = m.order_id and w.item_code = m.item_code and w.lot_no is not distinct from m.lot_no) < 0
     or m.kind in ('RETURN', 'BYPRODUCT', 'LOCAL_IN') and cst.fn_zone_left(v_t, m.regime, m.item_code, m.lot_no) < 0 then
    raise exception 'These goods were moved on since. Take the later movement back first.' using errcode = '23514'; end if;
end $$;

-- FINISH with the quantity that was made, BACK to an open order, CANCEL an order without movements
create function public.fn_zone_order_step(p jsonb)
returns void
language plpgsql security definer set search_path to ''
as $$
declare v_t uuid := cst.fn_manager_tenant(); v_co text := core.tenant_org(v_t); act text := p ->> 'action'; v_note text := nullif(trim(p ->> 'note'), ''); o cst.zone_order; v_day date := cst.fn_day(p ->> 'day'); v_last date;
begin
  select * into o from cst.zone_order where id = nullif(p ->> 'id', '')::uuid and tenant_id = v_t for update;
  if o.id is null then raise exception 'Order not found'; end if;
  if not coalesce((act in ('FINISH', 'CANCEL') and o.status = 'OPEN') or (act = 'BACK' and o.status = 'FINISHED'), false) then raise exception 'This step is not possible now. Open the order again: it may have changed.'; end if;
  if act in ('BACK', 'CANCEL') and v_note is null then raise exception 'Enter the reason'; end if;
  if act = 'FINISH' then
    if coalesce(nullif(p ->> 'produced', '')::numeric, 0) <= 0 then raise exception 'Quantity must be more than 0'; end if;
    if not exists (select 1 from cst.fn_zone_work(v_t, current_date) w where w.order_id = o.id and w.used > 0) then raise exception 'No material is in work for this order'; end if;
    select max(m.moved_on) into v_last from cst.zone_move m where m.order_id = o.id;
    if v_day < v_last then raise exception 'The last movement was on %. The order cannot end before it.', v_last; end if;
    perform goods_services.period_open(v_co, o.regime, v_day);
    update cst.zone_order set status = 'FINISHED', produced = (p ->> 'produced')::numeric, finished_on = v_day, finished_by = auth.uid(), reason = v_note, updated_at = now() where id = o.id;
  elsif act = 'BACK' then
    if cst.fn_zone_left(v_t, o.regime, o.item_code, null) < o.produced then raise exception 'These goods were moved on since. Take the later movement back first.' using errcode = '23514'; end if;
    perform goods_services.period_open(v_co, o.regime, o.finished_on);
    update cst.zone_order set status = 'OPEN', produced = null, finished_on = null, finished_by = null, reason = v_note, updated_at = now() where id = o.id;
  else
    if exists (select 1 from cst.fn_zone_work(v_t, current_date) w where w.order_id = o.id and (w.used, w.scrap, w.loss, w.byproduct) <> (0, 0, 0, 0)) then raise exception 'Take the movements of this order back first'; end if;
    update cst.zone_order set status = 'CANCELLED', reason = v_note, updated_at = now() where id = o.id;
  end if;
end $$;

-- 4. A period shows where the goods are, so that whoever counts knows where to look ------------------------------------------------
do $$
declare f text := pg_get_functiondef('public.fn_zone_period_lines(uuid)'::regprocedure); a text := '''description'', g.description)'; b text := '    left join goods_services.goods_services g on';
begin
  if position(a in f) = 0 or position(b in f) = 0 then raise exception 'fn_zone_period_lines is not as expected'; end if;
  execute replace(replace(f, a, '''description'', g.description, ''in_store'', w.in_store, ''in_work'', w.in_work, ''in_products'', w.in_products, ''waste'', w.waste)'),
    b, '    left join cst.fn_zone_places(p.tenant_id, p.regime, p.last_day) w on p.regime in (''FREE_ZONE'', ''ECONOMIC_ZONE'') and w.item_code = x.item_code and w.lot_no = x.lot_no' || E'\n' || b);
  f := pg_get_functiondef('public.fn_app_tables(text)'::regprocedure); a := '    (''cst.zone_licence'',';
  if position(a in f) = 0 then raise exception 'fn_app_tables is not as expected'; end if;
  execute replace(f, a, '    (''cst.zone_move'', ''Movements in a zone'', ''Customs'', ''id'', ''kind,item_code,qty,moved_on''),
    (''cst.zone_order'', ''Production orders in a zone'', ''Customs'', ''order_no'', ''item_code,planned,produced,status''),
' || a);
end $$;

-- 5. Rights --------------------------------------------------------------------------------------------------------------------------
do $$
declare f regprocedure;
begin
  foreach f in array array['cst.fn_zone_work(uuid, date)', 'cst.fn_zone_places(uuid, text, date)', 'cst.fn_zone_goods(uuid, date)', 'cst.fn_zone_left(uuid, text, text, text)', 'cst.fn_zone_recipe(text, bigint, numeric, date)', 'public.fn_zone_making()',
      'public.fn_zone_order_save(jsonb)', 'public.fn_zone_move_save(jsonb)', 'public.fn_zone_move_undo(bigint, text)', 'public.fn_zone_order_step(jsonb)']::regprocedure[] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    if f::text !~ '^cst\.' then execute format('grant execute on function %s to authenticated, service_role', f); end if;
  end loop;
end $$;
