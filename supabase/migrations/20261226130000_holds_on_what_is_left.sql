-- Release 41, part 1 (V7.2, V72-03; docs/adr/0026). A hold is looked at line by line, on the quantity that has not left yet. A departure covers what left at
-- that moment under a valid approval, and nothing else: no other line, not the rest of the same line, nothing that is added later. Goods that left although
-- they were held are written down as an incident, which another person settles; an incident gives no right to anything.
create function pg_temp.splice(f regprocedure, was text, becomes text) returns void language plpgsql as $$
declare d text := replace(pg_get_functiondef(f), chr(13), '');
begin
  if (length(d) - length(replace(d, was, ''))) <> length(was) then raise exception '% is not as expected: %', f, was; end if;
  execute replace(d, was, becomes);
end $$;

-- 1. What left with a departure ------------------------------------------------------------------------------------------------------------------------
create table ops.line_departure (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references core.organizations (organization_id),
  shipment_line_id uuid not null references ops.shipment_line (id) on delete cascade,
  basis text not null check (basis in ('MILESTONE', 'LEG', 'COMPLETED', 'HISTORY')),
  quantity numeric(18,4) not null check (quantity > 0),
  valid_quantity numeric(18,4) not null check (valid_quantity >= 0),
  why text check (length(why) <= 1000),
  happened_at timestamptz not null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check (valid_quantity <= quantity), check (valid_quantity = quantity or why is not null)
);
comment on table ops.line_departure is '[Departures of shipment lines|Shipments|happened_at|happened_at,quantity,valid_quantity,basis] What of a line of a shipment left with a departure (milestone, leg, completion), and how much of it was free to go at that moment. Append only';
create index ix_line_departure_line on ops.line_departure (shipment_line_id);
create index ix_line_departure_tenant on ops.line_departure (tenant_id);
create index ix_line_departure_created_by on ops.line_departure (created_by);

create table ops.movement_incident (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  shipment_line_id uuid not null references ops.shipment_line (id) on delete cascade,
  departure_id bigint references ops.line_departure (id) on delete cascade,
  event_id bigint references ops.shipment_line_event (id) on delete cascade,
  quantity numeric(18,4) not null check (quantity > 0),
  happened_at timestamptz not null,
  held_because text not null check (length(held_because) <= 1000),
  reason text check (length(reason) <= 2000),
  evidence text check (length(evidence) <= 200),
  reported_by uuid default auth.uid(),
  reported_at timestamptz not null default now(),
  outcome text check (outcome in ('APPROVED_SINCE', 'BROUGHT_BACK', 'RECORDED_WRONG', 'FACT')),
  outcome_note text check (length(outcome_note) <= 2000),
  settled_by uuid,
  settled_at timestamptz,
  check (num_nonnulls(departure_id, event_id) = 1), check (num_nonnulls(outcome, outcome_note, settled_at) in (0, 3)), check (settled_by is null or settled_by is distinct from reported_by)
);
comment on table ops.movement_incident is '[Goods that left under a hold|Shipments|held_because|held_because,quantity,outcome,outcome_note] Goods that left although they were held: when, how much, why they were held, who wrote it down, and how another person settled it. It gives no right to ship, declare, claim or close anything';
create index ix_movement_incident_line on ops.movement_incident (shipment_line_id);
create index ix_movement_incident_open on ops.movement_incident (tenant_id) where settled_at is null;
create index ix_movement_incident_departure on ops.movement_incident (departure_id);
create index ix_movement_incident_event on ops.movement_incident (event_id);
create index ix_movement_incident_reported_by on ops.movement_incident (reported_by);
create index ix_movement_incident_settled_by on ops.movement_incident (settled_by);
do $$ declare t text; begin
  foreach t in array '{line_departure,movement_incident}'::text[] loop
    execute format('alter table ops.%I enable row level security', t);
    execute format('revoke all on ops.%I from public, anon, authenticated', t);
    execute format('grant select on ops.%I to authenticated', t);
    execute format($p$create policy tenant_read on ops.%I for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), '{}'::uuid[])))$p$, t);
  end loop; end $$;
-- it goes only with the shipment itself
create trigger trg_10_append_only before update on ops.line_departure for each row execute function goods_services.guard_append_only();
create trigger trg_11_append_only before delete on ops.line_departure for each row when (pg_trigger_depth() = 0) execute function goods_services.guard_append_only();
select audit.fn_attach('ops.line_departure'::regclass, '{}'), audit.fn_attach('ops.movement_incident'::regclass, '{}');

-- 2. What is free of a line, now ------------------------------------------------------------------------------------------------------------------------
-- gone = left under a valid approval; moved = left at all, once another person has settled what was not in order
create function ops.fn_lines_free(p_lines uuid[]) returns table (shipment_line_id uuid, shipment_id uuid, tenant_id uuid, kind text, order_id uuid, order_line_id uuid, order_no text, line_no integer, item_code text, description text, uom text, ordered numeric, approved numeric, allocated numeric, quantity numeric, gone numeric, moved numeric, why text, more numeric) language sql stable set search_path = '' as $$
  with x as materialized (select y.*, coalesce(y.po_line_id, y.so_line_id) as line from ops.shipment_line y where y.id = any (p_lines)),
    l as materialized (select * from ops.fn_order_lines((select array_agg(distinct x.line) from x)))
  select x.id, x.shipment_id, x.tenant_id, l.kind, l.order_id, l.line_id, l.order_no, l.line_no, l.item_code, l.description, x.uom, l.ordered, l.approved, l.allocated, x.quantity,
    least(x.quantity, greatest(v.valid, d.valid)), least(x.quantity, greatest(v.valid + v.settled, d.valid + d.settled)),
    -- a line that was closed after its goods were taken takes no more, and these go on
    case when l.block not in ('LINE_CLOSED', 'APPROVAL_CLOSED') then l.block when l.allocated > l.approved then 'TOO_MUCH' end, greatest(0, l.allocated - l.approved)
  from x join l on l.line_id = x.line
    cross join lateral (select coalesce(sum(e.quantity) filter (where e.under_hold is null), 0) as valid, coalesce(sum(e.quantity) filter (where e.under_hold is not null and exists (select 1 from ops.movement_incident i where i.event_id = e.id and i.outcome in ('APPROVED_SINCE', 'FACT'))), 0) as settled
      from ops.shipment_line_event e where e.shipment_line_id = x.id and e.kind = 'DISPATCHED' and e.reverses is null and not exists (select 1 from ops.shipment_line_event r where r.reverses = e.id)) v
    cross join lateral (select coalesce(sum(g.valid_quantity), 0) as valid, coalesce(sum(g.quantity - g.valid_quantity) filter (where exists (select 1 from ops.movement_incident i where i.departure_id = g.id and i.outcome in ('APPROVED_SINCE', 'FACT'))), 0) as settled from ops.line_departure g where g.shipment_line_id = x.id) d
$$;
create function ops.fn_why_said(p_order text, p_line integer, p_why text, p_more numeric) returns text language sql immutable set search_path = '' as $$
  select case p_why when 'TOO_MUCH' then format('order %s line %s: %s more than approved', p_order, p_line, trim_scale(p_more)) else format('order %s line %s: %s', p_order, p_line, ops.fn_block_said(p_why)) end $$;

/** A departure is written down for every line: what left, and what of it was free to go. */
create function ops.fn_departed(p_shipment uuid, p_basis text, p_at timestamptz) returns void language plpgsql security definer set search_path = '' as $$
declare l record; v_free numeric; v_new numeric; v_id bigint; v_steps boolean; v_why text;
begin
  -- where goods sold are picked, packed and sent line by line, these entries say what left
  v_steps := exists (select 1 from ops.shipment_line_event e join ops.shipment_line x on x.id = e.shipment_line_id where x.shipment_id = p_shipment);
  for l in select f.*, (select coalesce(sum(g.quantity), 0) from ops.line_departure g where g.shipment_line_id = f.shipment_line_id) as before from ops.fn_lines_free((select array_agg(x.id) from ops.shipment_line x where x.shipment_id = p_shipment)) f order by f.shipment_line_id loop
    v_new := l.quantity - l.before;
    continue when v_new <= 0 or v_steps;
    v_free := case when l.why is null then v_new when l.why = 'TOO_MUCH' then greatest(0, v_new - l.more) else 0 end;
    v_why := case when v_free < v_new then ops.fn_why_said(l.order_no, l.line_no, l.why, l.more) end;
    insert into ops.line_departure (tenant_id, shipment_line_id, basis, quantity, valid_quantity, why, happened_at) values (l.tenant_id, l.shipment_line_id, p_basis, v_new, v_free, v_why, coalesce(p_at, now())) returning id into v_id;
    if v_free < v_new then
      insert into ops.movement_incident (tenant_id, shipment_line_id, departure_id, quantity, happened_at, held_because) values (l.tenant_id, l.shipment_line_id, v_id, v_new - v_free, coalesce(p_at, now()), v_why);
    end if;
  end loop;
end $$;
create function ops.trg_departed() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'milestone' then perform ops.fn_departed(new.shipment_id, 'MILESTONE', new.actual_at);
  elsif tg_table_name = 'leg' then perform ops.fn_departed(new.shipment_id, 'LEG', coalesce(new.atd, new.ata));
  else perform ops.fn_departed(new.id, 'COMPLETED', now()); end if;
  return null;
end $$;
create trigger trg_50_departed after insert or update of actual_at on ops.milestone for each row when (new.event_code = 'DEPARTURE' and new.actual_at is not null) execute function ops.trg_departed();
create trigger trg_50_departed after insert or update of atd, ata on ops.leg for each row when (new.atd is not null or new.ata is not null) execute function ops.trg_departed();
create trigger trg_50_departed after update of status on public.shipments for each row when (new.status = 'COMPLETED' and old.status <> 'COMPLETED') execute function ops.trg_departed();

-- what left before today is taken as it is: nobody asked then which part was free
insert into ops.line_departure (tenant_id, shipment_line_id, basis, quantity, valid_quantity, happened_at, created_by)
  select x.tenant_id, x.id, 'HISTORY', x.quantity, x.quantity, coalesce((select m.actual_at from ops.milestone m where m.shipment_id = x.shipment_id and m.event_code = 'DEPARTURE'), (select min(coalesce(g.atd, g.ata)) from ops.leg g where g.shipment_id = x.shipment_id), now()), null
  from ops.shipment_line x where ops.fn_shipment_left(x.shipment_id) and not exists (select 1 from ops.shipment_line_event e join ops.shipment_line y on y.id = e.shipment_line_id where y.shipment_id = x.shipment_id);
insert into ops.movement_incident (tenant_id, shipment_line_id, event_id, quantity, happened_at, held_because, reason, evidence, reported_by, reported_at)
  select e.tenant_id, e.shipment_line_id, e.id, e.quantity, e.happened_on, e.under_hold, e.note, e.reference, e.created_by, e.created_at from ops.shipment_line_event e where e.kind = 'DISPATCHED' and e.under_hold is not null and e.reverses is null and not exists (select 1 from ops.shipment_line_event r where r.reverses = e.id);

-- 3. The hold ----------------------------------------------------------------------------------------------------------------------------------------------
-- p_paper: the papers of goods that are gone may be finished, also when another person had to settle how they left
create function ops.fn_hold_left(p_shipment uuid, p_paper boolean) returns text language sql stable set search_path = '' as $$
  select string_agg(ops.fn_why_said(f.order_no, f.line_no, f.why, f.more), '; ' order by f.order_no, f.line_no) from ops.fn_lines_free((select array_agg(x.id) from ops.shipment_line x where x.shipment_id = public.fn_ship_root(p_shipment))) f where f.why is not null and f.quantity > case when p_paper then f.moved else f.gone end $$;
drop function ops.fn_shipment_go(uuid);
create function ops.fn_shipment_go(p_shipment uuid, p_paper boolean default false) returns void language plpgsql stable set search_path = '' as $$
declare v_why text;
begin
  if not exists (select 1 from ops.fn_order_holds(p_shipment)) then return; end if;
  -- a shipment without goods of an order: only one that left before the control of orders began
  if exists (select 1 from ops.fn_order_holds(p_shipment) h where h.code in ('NO_ORDER', 'NO_GOODS')) then
    if ops.fn_shipment_left(p_shipment) then return; end if;
    v_why := ops.fn_hold_said(p_shipment);
  else
    v_why := ops.fn_hold_left(p_shipment, p_paper);
  end if;
  if v_why is not null then raise exception 'This shipment is on hold: %', v_why using errcode = 'BKORD', hint = case when ops.fn_shipment_left(p_shipment) then 'Goods that left stay as they are. What is still here waits for the order: settle the order, take the held quantity off the shipment, or have the incident settled by another person.' else 'Settle the order, or take the held quantity off the shipment.' end; end if;
end $$;
create or replace function ops.trg_step_order() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform ops.fn_shipment_go(new.shipment_id, true);
  return new;
end $$;

-- a line goes on by itself: another line of the shipment that is held does not stop it, and its own dispatched part does not carry the rest
select pg_temp.splice('public.fn_line_step_save(jsonb)', $a$    v_why := ops.fn_hold_said(x.shipment_id);$a$, $b$    select ops.fn_why_said(f.order_no, f.line_no, f.why, f.more) into v_why from ops.fn_lines_free(array[x.id]) f where f.why is not null and f.quantity > f.gone;$b$);
select pg_temp.splice('public.fn_line_step_save(jsonb)', $a$    if v_why is not null and v_note is null then raise exception 'These goods left although the shipment was on hold. Enter why.'; end if;$a$, $b$    if v_why is not null and v_note is null then raise exception 'These goods left although the shipment was on hold. Enter why.'; end if;
    if v_why is not null and nullif(trim(p ->> 'reference'), '') is null then raise exception 'Enter the number of the paper that proves it'; end if;$b$);
select pg_temp.splice('public.fn_line_step_save(jsonb)', $a$v_note, left(v_why, 1000)) returning id into v_id;$a$, $b$v_note, left(v_why, 1000)) returning id into v_id;
  if v_why is not null then
    insert into ops.movement_incident (tenant_id, shipment_line_id, event_id, quantity, happened_at, held_because, reason, evidence) values (v_t, x.id, v_id, v_q, v_day, left(v_why, 1000), v_note, trim(p ->> 'reference'));
  end if;$b$);
-- a dispatch that is taken back takes its incident along
select pg_temp.splice('public.fn_line_step_save(jsonb)', $a$current_date, v_note, b.id) returning id into v_id;$a$, $b$current_date, v_note, b.id) returning id into v_id;
    update ops.movement_incident i set outcome = 'RECORDED_WRONG', outcome_note = v_note, settled_at = now(), settled_by = null where i.event_id = b.id and i.settled_at is null;$b$);

-- held goods can be taken off a shipment of which a part has left; what left stays on it
select pg_temp.splice('ops.fn_line_put(uuid,uuid,numeric)', $a$    if p_qty = 0 and exists$a$, $b$    if p_qty < (select f.gone from ops.fn_lines_free(array[v_row]) f) then raise exception '% of this line left already with the shipment. They stay on it.', trim_scale((select f.gone from ops.fn_lines_free(array[v_row]) f)); end if;
    if p_qty = 0 and exists (select 1 from ops.line_departure h where h.shipment_line_id = v_row) then raise exception 'This line has a history on the shipment and stays there'; end if;
    if p_qty = 0 and exists$b$);

-- 4. Incidents: seen, and settled by another person ------------------------------------------------------------------------------------------------------
create function public.fn_movement_incidents(p_shipment uuid default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_t uuid := public.current_tenant_id();
begin
  if v_t is null or not public.fn_has_work() then raise exception 'You have no department, function or step in this organization yet' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'shipment_id', s.id, 'reference', s.reference, 'order_no', f.order_no, 'line_no', f.line_no, 'item_code', f.item_code, 'uom', f.uom, 'qty', i.quantity, 'at', i.happened_at, 'why', i.held_because, 'reason', i.reason, 'evidence', i.evidence,
      'reported_by', (select u.full_name from public.users u where u.id = i.reported_by), 'reported_at', i.reported_at, 'mine', i.reported_by is not distinct from public.fn_me(), 'outcome', i.outcome, 'outcome_note', i.outcome_note, 'settled_by', (select u.full_name from public.users u where u.id = i.settled_by), 'settled_at', i.settled_at) order by i.settled_at nulls first, i.reported_at desc)
    from (select * from ops.movement_incident y where y.tenant_id = v_t order by y.settled_at nulls first, y.reported_at desc limit 500) i join ops.shipment_line x on x.id = i.shipment_line_id join public.shipments s on s.id = x.shipment_id cross join lateral ops.fn_lines_free(array[x.id]) f
    where (p_shipment is null or x.shipment_id = p_shipment) and not public.fn_shipment_module_off(s.id)), '[]');
end $$;
create function public.fn_movement_incident_settle(p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v_t uuid := public.current_tenant_id(); i ops.movement_incident; f record; v_out text := upper(p ->> 'outcome'); v_note text := nullif(trim(p ->> 'note'), '');
begin
  if v_t is null or not public.fn_is_manager() then raise exception 'Only a manager settles goods that left under a hold' using errcode = '42501'; end if;
  select * into i from ops.movement_incident y where y.id = nullif(p ->> 'id', '')::uuid and y.tenant_id = v_t for update;
  if i.id is null then raise exception 'Not found'; end if;
  if i.settled_at is not null then raise exception 'This was settled already'; end if;
  if i.reported_by = auth.uid() then raise exception 'Another person has to settle this, not the one who wrote it down' using errcode = '42501'; end if;
  if v_out is null or v_out not in ('APPROVED_SINCE', 'BROUGHT_BACK', 'RECORDED_WRONG', 'FACT') then raise exception 'Choose how it was settled'; end if;
  if v_note is null then raise exception 'Enter the reason'; end if;
  if v_out = 'APPROVED_SINCE' then
    select * into f from ops.fn_lines_free(array[i.shipment_line_id]);
    if f.why is not null then raise exception 'The order does not allow it yet: %', ops.fn_why_said(f.order_no, f.line_no, f.why, f.more) using errcode = 'BKORD'; end if;
  end if;
  update ops.movement_incident set outcome = v_out, outcome_note = left(v_note, 2000), settled_at = now(), settled_by = auth.uid() where id = i.id;
end $$;
revoke all on function ops.fn_departed(uuid, text, timestamptz) from public, anon, authenticated;
revoke all on function public.fn_movement_incidents(uuid), public.fn_movement_incident_settle(jsonb) from public, anon;
grant execute on function public.fn_movement_incidents(uuid), public.fn_movement_incident_settle(jsonb) to authenticated;

-- the shipment says for each line what left and what is held; its file stays open while an incident is
select pg_temp.splice('public.fn_shipment_goods(uuid)', $a$cross join lateral ops.fn_line_steps(x.id) e where x.shipment_id = s.id$a$, $b$cross join lateral ops.fn_line_steps(x.id) e cross join lateral ops.fn_lines_free(array[x.id]) f where x.shipment_id = s.id$b$);
select pg_temp.splice('public.fn_shipment_goods(uuid)', $a$'qty', x.quantity, 'picked'$a$, $b$'qty', x.quantity, 'gone', f.gone, 'held', case when f.why is not null and f.quantity > f.gone then f.quantity - f.gone end, 'why', f.why, 'picked'$b$);
select pg_temp.splice('public.fn_shipment_goods(uuid)', $a$'holds', coalesce((select$a$, $b$'incidents', (select count(*) from ops.movement_incident i join ops.shipment_line y on y.id = i.shipment_line_id where y.shipment_id = s.id and i.settled_at is null), 'holds', coalesce((select$b$);
select pg_temp.splice('ops.fn_file_open(uuid)', $a$      union all select 7, 'REFUSED_GOODS'$a$, $b$      union all select 9, 'INCIDENTS', count(*), string_agg(i.held_because, ', ' order by i.reported_at) from ops.movement_incident i join ops.shipment_line x on x.id = i.shipment_line_id join s on s.id = x.shipment_id where i.settled_at is null
      union all select 7, 'REFUSED_GOODS'$b$);
select public.fn_app_change_note('Shipments', 'A hold now counts for the quantity that has not left yet, line by line. A departure covers only what left at that moment under a valid approval; the rest of the line and the other lines wait until the order is in order. Goods that left although they were held become an incident on the shipment: a manager who did not write it down settles it. The file stays open until then.');
