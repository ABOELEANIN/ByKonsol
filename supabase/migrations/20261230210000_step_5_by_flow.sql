-- STEP 5 has a different path for each flow (owner, 30 December 2026; docs/adr/0073): FIN and FOU go to the customs module, LIN to the warehouse to unload,
-- LOU to the warehouse to load. The end of STEP 4 opens it; only LOU opens with the confirmed booking, because loading is what ends its STEP 4.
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

-- ---------- the work of the warehouse ----------
create table ops.warehouse_work (
  shipment_id uuid primary key references public.shipments (id) on delete cascade,
  tenant_id uuid not null references core.organizations (organization_id),
  kind text not null check (kind in ('LOAD', 'UNLOAD')),
  done_at timestamptz, done_by uuid references public.users (id) on delete set null,
  paper_no text check (length(paper_no) between 1 and 60),
  note text check (length(note) <= 2000),
  reopened_why text check (length(reopened_why) between 1 and 2000)
);
comment on table ops.warehouse_work is '[Warehouse work|Shipments|shipment_id|kind,done_at,paper_no,note] STEP 5 of LIN and LOU: when the goods of a shipment were loaded or unloaded at the warehouse';
comment on column ops.warehouse_work.done_at is 'When the goods were loaded or unloaded; empty: it was recorded and opened again';
comment on column ops.warehouse_work.paper_no is 'The number of the delivery note or goods receipt';
create table ops.warehouse_line (
  shipment_line_id uuid primary key references ops.shipment_line (id) on delete cascade,
  shipment_id uuid not null references ops.warehouse_work (shipment_id) on delete cascade,
  tenant_id uuid not null references core.organizations (organization_id),
  quantity numeric(18,4) not null check (quantity >= 0),
  damaged numeric(18,4) not null default 0 check (damaged >= 0),
  constraint warehouse_line_damaged check (damaged <= quantity)
);
comment on table ops.warehouse_line is '[Goods at the warehouse|Shipments|shipment_line_id|quantity,damaged] How much of each line of a shipment the warehouse loaded or unloaded, and how much of it is damaged';
create index ix_warehouse_work_tenant on ops.warehouse_work (tenant_id);
create index ix_warehouse_work_done_by on ops.warehouse_work (done_by);
create index ix_warehouse_line_shipment on ops.warehouse_line (shipment_id);
create index ix_warehouse_line_tenant on ops.warehouse_line (tenant_id);
create table ops.shipment_handover (
  shipment_id uuid primary key references public.shipments (id) on delete cascade,
  tenant_id uuid not null references core.organizations (organization_id),
  goes_to text not null check (goes_to in ('CUSTOMS', 'UNLOAD', 'LOAD')),
  handed_at timestamptz not null default now()
);
comment on table ops.shipment_handover is '[Handover to STEP 5|Shipments|shipment_id|goes_to,handed_at] When STEP 4 of a shipment gave it to customs or to the warehouse; written once by ops.fn_pass_on, a shipment from before 30 December 2026 has none';
create index ix_shipment_handover_tenant on ops.shipment_handover (tenant_id);
do $do$ declare v text; begin
  foreach v in array array['warehouse_work', 'warehouse_line', 'shipment_handover'] loop
    execute format('alter table ops.%I enable row level security', v);
    execute format('create policy "tenant_read" on ops.%I for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), ''{}'')))', v);
    execute format('create policy "work: read" on ops.%I as restrictive for select to authenticated using ((select public.fn_has_work()))', v);
    execute format('revoke all on ops.%I from public, anon, authenticated', v);
    execute format('grant select on ops.%I to authenticated', v);
    execute format('create trigger zz_audit after insert or update or delete on ops.%I for each row execute function audit.fn_log()', v);
  end loop;
end $do$;

-- ---------- where STEP 5 stands ----------
create function ops.fn_next_step(p_shipment uuid, out kind text, out state text) language plpgsql stable security definer set search_path to '' as $$
declare v_status text; v_done boolean; v_gone boolean;
begin
  select case m.code::text when 'FIN' then 'CUSTOMS' when 'FOU' then 'CUSTOMS' when 'LIN' then 'UNLOAD' when 'LOU' then 'LOAD' end, s.status::text into kind, v_status
    from public.shipments s join public.modules m on m.id = s.module_id where s.id = p_shipment and not s.is_request;
  if kind is null then return; end if;
  if kind = 'CUSTOMS' then
    v_done := coalesce((select bool_and(d.status = 'RELEASED') from cst.declaration d where d.shipment_id = p_shipment and d.status <> 'CANCELLED'),
      exists (select 1 from ops.milestone x where x.shipment_id = p_shipment and x.event_code = 'RELEASED' and x.actual_at is not null));
  else v_done := exists (select 1 from ops.warehouse_work w where w.shipment_id = p_shipment and w.done_at is not null); end if;
  v_gone := v_status in ('COMPLETED', 'CANCELLED') or exists (select 1 from ops.milestone x where x.shipment_id = p_shipment and x.event_code = 'DELIVERED' and x.actual_at is not null) or kind = 'LOAD' and ops.fn_shipment_left(p_shipment);
  state := case when v_done then 'DONE' when v_gone then 'MISSED'
    when kind = 'LOAD' and exists (select 1 from ops.booking b where b.shipment_id = p_shipment and b.answered_at is not null) then 'OPEN'
    when kind <> 'LOAD' and (ops.fn_shipment_left(p_shipment) or (ops.fn_booking_papers(p_shipment) ->> 'finished')::boolean) then 'OPEN' else 'WAIT' end;
end $$;

-- The people of a department and of its work roles
create function ops.fn_team(p_tenant uuid, p_department text, p_roles text[]) returns uuid[] language sql stable security definer set search_path to '' as $$
  select array_agg(distinct u.id) from public.users u where u.tenant_id = p_tenant and u.is_active and u.removed_at is null and u.portal_role = 'stakeholder_user'
    and (exists (select 1 from public.departments d where lower(d.name) = lower(p_department) and d.organization_id = p_tenant and (d.id = u.department_id or exists (select 1 from public.user_departments x where x.user_id = u.id and x.department_id = d.id)))
      or exists (select 1 from ops.work_role_grant g where g.user_id = u.id and g.tenant_id = p_tenant and g.role_code = any (p_roles) and g.ended_at is null and current_date between g.first_day and coalesce(g.last_day, 'infinity')))
$$;

-- Hands the shipment over and tells the next team, once, that STEP 5 is theirs
create function ops.fn_pass_on(p_shipment uuid) returns void language plpgsql security definer set search_path to '' as $$
declare n record; s public.shipments;
begin
  if exists (select 1 from ops.shipment_handover h where h.shipment_id = p_shipment) then return; end if;
  select * into n from ops.fn_next_step(p_shipment);
  if n.state is distinct from 'OPEN' then return; end if;
  select * into s from public.shipments x where x.id = p_shipment;
  insert into ops.shipment_handover (shipment_id, tenant_id, goes_to) values (s.id, s.tenant_id, n.kind) on conflict do nothing;
  if not found then return; end if;
  if n.kind = 'CUSTOMS' then
    perform cst.fn_tell(s.tenant_id, ops.fn_team(s.tenant_id, 'Compliance', array['CUSTOMS_MANAGER', 'CUSTOMS_SPECIALIST']), 'A shipment goes to customs', s.reference, '/customs');
  else
    perform cst.fn_tell(s.tenant_id, ops.fn_team(s.tenant_id, 'Warehouse', array['WAREHOUSE_MANAGER']), case n.kind when 'LOAD' then 'A shipment has to be loaded' else 'A shipment has to be unloaded' end, s.reference, '/warehouse');
  end if;
end $$;
select pg_temp.change('public.fn_booking_answer(uuid, jsonb)', $a$  return case when x.by_provider$a$, $b$  perform ops.fn_pass_on(p_shipment);
  return case when x.by_provider$b$);
select pg_temp.change('public.fn_booking_draft_decide(uuid, boolean, text)', $a$  return public.fn_shipment_booking(s.id);$a$, $b$  perform ops.fn_pass_on(s.id);
  return public.fn_shipment_booking(s.id);$b$);
select pg_temp.change('public.fn_shipment_booking_save(uuid, jsonb)', $a$  return public.fn_shipment_booking(s.id);$a$, $b$  perform ops.fn_pass_on(s.id);
  return public.fn_shipment_booking(s.id);$b$);
-- the warehouse has the last word on the day it loaded the goods; the steps still follow each other
select pg_temp.change('public.fn_booking_step(uuid, text, date)',
  $a$  if v_day > now() + interval '14 hours'$a$, $b$  if p_code = 'SHIPPER_LOADED' and exists (select 1 from ops.warehouse_work w where w.shipment_id = p_shipment and w.kind = 'LOAD' and w.done_at is not null) then raise exception 'The warehouse recorded the loading: this day is changed there' using errcode = 'BKORD'; end if;
  if v_day > now() + interval '14 hours'$b$,
  $a$  return case when x.by_provider$a$, $b$  perform ops.fn_pass_on(p_shipment);
  return case when x.by_provider$b$);

-- ---------- STEP 5 on the page of the shipment, and at the warehouse ----------
create function public.fn_can_work_warehouse() returns boolean language sql stable security definer set search_path to '' as $$
  select public.fn_can_plan_shipments() or public.fn_in_department('Warehouse')
    or exists (select 1 from ops.work_role_grant g where g.user_id = public.fn_me() and g.tenant_id = public.current_tenant_id() and g.role_code = 'WAREHOUSE_MANAGER' and g.ended_at is null and current_date between g.first_day and coalesce(g.last_day, 'infinity'))
$$;

create function public.fn_shipment_next(p_shipment uuid) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare s public.shipments; n record; v jsonb; v_mine boolean;
begin
  select * into s from public.shipments x where x.id = p_shipment;
  v_mine := public.is_platform_admin() or s.tenant_id = public.current_tenant_id();
  if s.id is null or s.is_request or not (v_mine or s.tenant_id = any (coalesce(public.fn_director_companies(), '{}'))) or public.fn_shipment_module_off(p_shipment) or not public.fn_has_work() then return null; end if;
  select * into n from ops.fn_next_step(s.id);
  if n.kind is null then return null; end if;
  v := jsonb_build_object('kind', n.kind, 'state', n.state, 'module', (select m.code from public.modules m where m.id = s.module_id));
  if n.kind = 'CUSTOMS' then
    return v || jsonb_build_object('on', public.fn_org_module_on(s.tenant_id, 'CST') and not public.fn_my_module_off('CST'),
      'declarations', case when public.fn_my_module_off('CST') then '[]' else coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'no', d.declaration_no, 'status', d.status, 'lodged', d.lodged_at, 'released', d.released_at) order by d.created_at, d.id)
        from cst.declaration d where d.shipment_id = s.id and d.status <> 'CANCELLED'), '[]') end);
  end if;
  return v || (select jsonb_build_object('may', v_mine and public.fn_can_work_warehouse() and not ops.fn_file_closed(s.id) and (n.state = 'OPEN' or n.state = 'DONE' and s.status not in ('COMPLETED', 'CANCELLED') and not (n.kind = 'LOAD' and ops.fn_shipment_left(s.id))),
      'place', (select r ->> 'place' from jsonb_array_elements(ops.fn_booking_route(s.id)) r where r ->> 'point' = case n.kind when 'LOAD' then 'OFC' else 'DFC' end),
      'expected', case n.kind when 'LOAD' then d ->> 'loading' else d ->> 'eta' end, 'vessel', d ->> 'vessel', 'equipment', public.fn_equipment_said(s.id),
      'at', w.done_at, 'by', (select u.full_name from public.users u where u.id = w.done_by), 'paper', w.paper_no, 'note', w.note, 'reopened', case when w.done_at is null then w.reopened_why end,
      'lines', coalesce((select jsonb_agg(jsonb_build_object('id', f.shipment_line_id, 'order', f.order_no, 'line', f.line_no, 'code', f.item_code, 'name', f.description, 'uom', f.uom, 'qty', f.quantity, 'done', k.quantity, 'damaged', k.damaged,
          'held', case when n.kind = 'LOAD' and w.done_at is null and f.why is not null and f.gone < f.quantity then ops.fn_why_said(f.order_no, f.line_no, f.why, f.more) end) order by f.order_no, f.line_no, f.shipment_line_id)
        from ops.fn_lines_free((select array_agg(x.id) from ops.shipment_line x where x.shipment_id = s.id)) f left join ops.warehouse_line k on k.shipment_line_id = f.shipment_line_id), '[]'))
    from (select ops.fn_booking_details(s.id) as d) q left join ops.warehouse_work w on w.shipment_id = s.id);
end $$;

-- The shipment for somebody who writes at the warehouse, locked
create function ops.fn_warehouse_mine(p_shipment uuid, out s public.shipments, out kind text, out state text) language plpgsql security definer set search_path to '' as $$
begin
  select * into s from public.shipments x where x.id = p_shipment and (public.is_platform_admin() or x.tenant_id = public.current_tenant_id()) for update;
  if s.id is null or public.fn_shipment_module_off(p_shipment) then raise exception 'Shipment not found'; end if;
  if not public.fn_has_work() or not public.fn_can_work_warehouse() then raise exception 'Only the Warehouse and the Logistics team can load and unload' using errcode = '42501'; end if;
  select x.kind, x.state into kind, state from ops.fn_next_step(p_shipment) x;
  if kind is null or kind = 'CUSTOMS' then raise exception 'This shipment does not go to the warehouse' using errcode = 'BKORD'; end if;
  if ops.fn_file_closed(p_shipment) or s.status in ('COMPLETED', 'CANCELLED') then raise exception 'This request is closed' using errcode = 'BKORD'; end if;
end $$;

create function public.fn_warehouse_save(p_shipment uuid, p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare m record; l record; v_at timestamptz := ops.to_ts(p ->> 'at'); v_day timestamptz; v_qty numeric; v_bad numeric; v_differs boolean := false; v_note text := nullif(btrim(left(p ->> 'note', 2000)), ''); d jsonb;
begin
  select * into m from ops.fn_warehouse_mine(p_shipment);
  if m.state = 'WAIT' then raise exception 'STEP 4 is not that far yet' using errcode = 'BKORD'; end if;
  if m.state <> 'OPEN' then raise exception 'This is recorded already, or the goods are gone' using errcode = 'BKORD'; end if;
  if v_at is null then raise exception 'Enter the date and the time' using errcode = 'BKORD'; end if;
  if v_at > now() + interval '5 minutes' then raise exception 'An actual date cannot be in the future'; end if;
  -- the day as the person at the warehouse saw it; every day is saved as its beginning in world time
  v_day := coalesce(ops.fn_booking_day(p ->> 'day'), ops.fn_booking_day(v_at::text));
  if abs(extract(epoch from v_at - v_day - interval '12 hours')) > 26 * 3600 then raise exception 'Enter the date and the time' using errcode = 'BKORD'; end if;
  d := ops.fn_booking_details(p_shipment);
  if m.kind = 'UNLOAD' and v_day < greatest(ops.fn_booking_day(d ->> 'atd'), ops.fn_booking_day(d ->> 'ata')) then raise exception 'The goods cannot be unloaded before they left or arrived' using errcode = 'BKORD'; end if;

  insert into ops.warehouse_work as w (shipment_id, tenant_id, kind, done_at, done_by, paper_no, note) values (p_shipment, (m.s).tenant_id, m.kind, v_at, auth.uid(), nullif(btrim(left(p ->> 'paper', 60)), ''), v_note)
    on conflict (shipment_id) do update set kind = excluded.kind, done_at = excluded.done_at, done_by = excluded.done_by, paper_no = excluded.paper_no, note = excluded.note;
  for l in select f.* from ops.fn_lines_free((select array_agg(x.id) from ops.shipment_line x where x.shipment_id = p_shipment)) f order by f.order_no, f.line_no loop
    begin
      v_qty := nullif(p #>> array['lines', l.shipment_line_id::text, 'qty'], '')::numeric; v_bad := coalesce(nullif(p #>> array['lines', l.shipment_line_id::text, 'damaged'], '')::numeric, 0);
    exception when invalid_text_representation or numeric_value_out_of_range then v_qty := null; end;
    if v_qty is null or v_qty = 'NaN' or v_bad = 'NaN' or v_qty < 0 or v_bad < 0 then raise exception 'Enter the quantity of every line' using errcode = 'BKORD'; end if;
    if v_bad > v_qty then raise exception 'More is damaged than there is' using errcode = 'BKORD'; end if;
    if m.kind = 'LOAD' and v_qty > l.quantity then raise exception 'More is loaded than the shipment has' using errcode = 'BKORD'; end if;
    if m.kind = 'LOAD' and v_qty > 0 and l.why is not null and l.gone < l.quantity then raise exception 'This shipment is on hold: %', ops.fn_why_said(l.order_no, l.line_no, l.why, l.more) using errcode = 'BKORD'; end if;
    v_differs := v_differs or v_qty <> l.quantity or v_bad > 0;
    insert into ops.warehouse_line as k (shipment_line_id, shipment_id, tenant_id, quantity, damaged) values (l.shipment_line_id, p_shipment, (m.s).tenant_id, v_qty, v_bad)
      on conflict (shipment_line_id) do update set quantity = excluded.quantity, damaged = excluded.damaged;
  end loop;
  if v_differs and v_note is null then raise exception 'Say in the note why the quantity differs or what is damaged' using errcode = 'BKORD'; end if;

  if m.kind = 'LOAD' then
    -- the only step of STEP 4 at home
    insert into ops.milestone as x (shipment_id, tenant_id, event_code, actual_at, source) values (p_shipment, (m.s).tenant_id, 'SHIPPER_LOADED', v_day, 'WAREHOUSE')
      on conflict (shipment_id, event_code) do update set actual_at = excluded.actual_at, source = excluded.source, updated_at = now();
  else
    -- goods that are unloaded are delivered; without a day of arrival they arrived that day
    insert into ops.milestone as x (shipment_id, tenant_id, event_code, actual_at, source) values (p_shipment, (m.s).tenant_id, 'ARRIVAL', v_day, 'WAREHOUSE'), (p_shipment, (m.s).tenant_id, 'DELIVERED', v_at, 'WAREHOUSE')
      on conflict (shipment_id, event_code) do update set actual_at = excluded.actual_at, source = excluded.source, updated_at = now() where x.actual_at is null;
  end if;
  if v_differs then perform cst.fn_tell((m.s).tenant_id, null, case m.kind when 'LOAD' then 'Goods were loaded with a difference' else 'Goods were unloaded with a difference' end, concat_ws(' · ', (m.s).reference, v_note), '/shipments/' || p_shipment); end if;
  return public.fn_shipment_next(p_shipment);
end $$;

create function public.fn_warehouse_reopen(p_shipment uuid, p_why text) returns jsonb language plpgsql security definer set search_path to '' as $$
declare m record; v_why text := nullif(btrim(left(p_why, 2000)), '');
begin
  select * into m from ops.fn_warehouse_mine(p_shipment);
  if m.state <> 'DONE' or m.kind = 'LOAD' and ops.fn_shipment_left(p_shipment) then raise exception 'This cannot be opened again' using errcode = 'BKORD'; end if;
  if v_why is null then raise exception 'Say why it is opened again' using errcode = 'BKORD'; end if;
  update ops.warehouse_work w set done_at = null, done_by = null, reopened_why = v_why where w.shipment_id = p_shipment;
  update ops.milestone x set actual_at = null, updated_at = now() where x.shipment_id = p_shipment and x.source = 'WAREHOUSE' and x.event_code = any (case m.kind when 'LOAD' then '{SHIPPER_LOADED}' else '{ARRIVAL,DELIVERED}' end::text[]);
  return public.fn_shipment_next(p_shipment);
end $$;

-- The page WAREHOUSE: what waits to be unloaded and loaded, and the last 100 that are done
create function public.fn_warehouse_home() returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_t uuid := public.current_tenant_id();
begin
  if auth.uid() is null or v_t is null or not public.fn_has_work() then return null; end if;
  return jsonb_build_object('may', public.fn_can_work_warehouse(), 'rows', coalesce((
    with x as (select s.*, m.code::text as module, w.done_at from public.shipments s join public.modules m on m.id = s.module_id and m.code::text in ('LIN', 'LOU') left join ops.warehouse_work w on w.shipment_id = s.id
        where s.tenant_id = v_t and not s.is_request and not s.is_test and s.loaded_on is null and s.module_id <> all (coalesce(public.fn_my_modules_off(), '{}'))),
      open as (select x.*, n.kind, n.state from x cross join lateral ops.fn_next_step(x.id) n where x.done_at is null and x.status::text not in ('COMPLETED', 'CANCELLED') and n.state = 'OPEN'),
      done as (select x.*, case x.module when 'LIN' then 'UNLOAD' else 'LOAD' end as kind, 'DONE' as state from x where x.done_at is not null order by x.done_at desc limit 100),
      a as (select * from open union all select * from done)
    select jsonb_agg(jsonb_build_object('id', a.id, 'ref', a.reference, 'module', a.module, 'kind', a.kind, 'state', a.state, 'at', a.done_at, 'party', coalesce(c.legal_name_en, c.legal_name_ar), 'equipment', public.fn_equipment_said(a.id),
        'expected', e.day) order by a.done_at desc nulls first, e.day nulls last, a.reference)
      from a left join core.organizations c on c.organization_id = a.counterparty_id
        cross join lateral (select max(q.planned_at) as day from ops.milestone q where q.shipment_id = a.id and q.event_code = case a.kind when 'LOAD' then 'SHIPPER_LOADED' else 'ARRIVAL' end) e), '[]'));
end $$;

-- ---------- FIN and FOU at customs ----------
-- The shipments to and from abroad whose STEP 4 is finished, or that left, without a declaration
create function public.fn_customs_waiting() returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_t uuid := public.current_tenant_id();
begin
  perform public.fn_need_module('CST');
  if v_t is null or not public.fn_has_work() or not public.fn_module_on(v_t, 'CST') then return '[]'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'ref', s.reference, 'module', m.code, 'party', coalesce(c.legal_name_en, c.legal_name_ar), 'pol', s.port_of_loading, 'pod', s.port_of_discharge, 'eta', e.eta, 'ata', e.ata) order by e.ata nulls last, e.eta nulls last, s.reference)
    from public.shipments s join public.modules m on m.id = s.module_id and m.code::text in ('FIN', 'FOU') cross join lateral ops.fn_next_step(s.id) n left join core.organizations c on c.organization_id = s.counterparty_id
      cross join lateral (select max(q.planned_at) as eta, max(q.actual_at) as ata from ops.milestone q where q.shipment_id = s.id and q.event_code = 'ARRIVAL') e
    where s.tenant_id = v_t and not s.is_request and not s.is_test and s.loaded_on is null and s.status::text not in ('COMPLETED', 'CANCELLED') and s.module_id <> all (coalesce(public.fn_my_modules_off(), '{}')) and n.state = 'OPEN'
      and not exists (select 1 from cst.declaration d where d.shipment_id = s.id and d.status <> 'CANCELLED')), '[]');
end $$;

-- A new declaration, ICD for goods from abroad and ECD for goods that go abroad, filled in from the shipment and its orders; nothing is saved.
-- The reader's own rights decide what of the orders it shows
create function public.fn_customs_start(p_shipment uuid) returns jsonb language plpgsql stable set search_path to '' as $$
declare s public.shipments; v_lines jsonb; v_cur text; v_out boolean;
begin
  perform public.fn_need_module('CST');
  select x.* into s from public.shipments x where x.id = p_shipment and x.tenant_id = public.current_tenant_id() and not x.is_request;
  v_out := (select m.code::text = 'FOU' from public.modules m where m.id = s.module_id and m.code::text in ('FIN', 'FOU'));
  if v_out is null then raise exception 'Shipment not found'; end if;
  select jsonb_agg(e.v) into v_lines from jsonb_array_elements(public.fn_declaration_choices(jsonb_build_object('direction', case when v_out then 'EXPORT' else 'IMPORT' end, 'shipment_id', s.id)) -> 'lines') e (v) where (e.v ->> 'here')::boolean and (e.v ->> 'left')::numeric > 0;
  select case when count(distinct o.currency) = 1 then min(o.currency) end into v_cur from (select x.id, x.currency from public.purchase_orders x union all select x.id, x.currency from public.sales_orders x) o where o.id in (select (e.v ->> 'order_id')::uuid from jsonb_array_elements(coalesce(v_lines, '[]')) e (v));
  return jsonb_build_object('decl_type', case when v_out then 'ECD' else 'ICD' end, 'regime', case when v_out then 'EXPORT' else 'HOME_USE' end, 'status', 'DRAFT', 'shipment_id', s.id, 'currency', coalesce(v_cur, 'USD'),
    'acid_no', case when not v_out then (select case when count(*) = 1 then min(a.acid_no) end from cst.acid a where a.shipment_id = s.id and a.tenant_id = s.tenant_id and a.status not in ('REJECTED', 'CANCELLED', 'EXPIRED')) end,
    'ucr_no', case when v_out then (select r.ref_value from ops.shipment_reference r where r.shipment_id = s.id and r.tenant_id = s.tenant_id and r.ref_type = 'UCR') end,
    'loading_place', s.port_of_loading, 'discharge_place', s.port_of_discharge,
    'lines', coalesce((select jsonb_agg(jsonb_build_object('item_code', c.v ->> 'item_code', 'description', c.v ->> 'description', 'hs_code', coalesce(nullif(l.hs_code, ''), g.hs_code, ''), 'origin_country', coalesce(o.country_code::text, ''),
        'quantity', (c.v ->> 'left')::numeric, 'uom', c.v ->> 'uom', 'customs_value', case when v_cur is not null then round(l.unit_price * (c.v ->> 'left')::numeric, 2) end, 'preference', 'NONE', 'invoice_links', '[]'::jsonb,
        'sources', jsonb_build_array(jsonb_build_object('shipment_line_id', c.v ->> 'id', 'revision_id', c.v -> 'revision_id', 'qty', (c.v ->> 'left')::numeric))) order by c.n)
      from jsonb_array_elements(v_lines) with ordinality c (v, n) join ops.shipment_line x on x.id = (c.v ->> 'id')::uuid
        left join lateral (select a.item_code, a.hs_code, a.unit_price from public.purchase_order_lines a where a.id = x.po_line_id union all select a.item_code, a.hs_code, a.unit_price from public.sales_order_lines a where a.id = x.so_line_id) l on true
        left join goods_services.goods_services g on g.organization_uid = (select k.org_uid from core.org_tenant_link k where k.tenant_id = s.tenant_id limit 1) and g.item_code = goods_services.norm_code(l.item_code)
        -- goods come from the country of the vendor, goods that go abroad from the own country; the person corrects it
        left join core.organizations o on o.organization_id = case when v_out then s.tenant_id else s.counterparty_id end), '[]'));
end $$;

-- The days of customs on a shipment from abroad come from its declarations: registered with the first, released with the last. Days that somebody else entered stay
create function cst.trg_days_of_shipment() returns trigger language plpgsql security definer set search_path to '' as $$
declare v_ship uuid; d record; e record;
begin
  foreach v_ship in array array(select distinct q from unnest(array[case when tg_op <> 'INSERT' then old.shipment_id end, case when tg_op <> 'DELETE' then new.shipment_id end]) q where q is not null) loop
    select s.tenant_id, min(c.lodged_at) as lodged, case when bool_and(c.status = 'RELEASED') then max(coalesce(c.released_at, c.updated_at)) end as released into d
      from public.shipments s join public.modules m on m.id = s.module_id and m.code::text = 'FIN' left join cst.declaration c on c.shipment_id = s.id and c.direction = 'IMPORT' and c.status not in ('DRAFT', 'CANCELLED') where s.id = v_ship group by s.tenant_id;
    continue when d.tenant_id is null;
    for e in select * from (values ('CUSTOMS_DECLARED', d.lodged), ('RELEASED', d.released)) x (code, at) loop
      if e.at is null then update ops.milestone x set actual_at = null, updated_at = now() where x.shipment_id = v_ship and x.event_code = e.code and x.source = 'CUSTOMS' and x.actual_at is not null;
      else insert into ops.milestone as x (shipment_id, tenant_id, event_code, actual_at, source) values (v_ship, d.tenant_id, e.code, e.at, 'CUSTOMS')
        on conflict (shipment_id, event_code) do update set actual_at = excluded.actual_at, source = excluded.source, updated_at = now() where x.actual_at is null or x.source = 'CUSTOMS' and x.actual_at is distinct from excluded.actual_at; end if;
    end loop;
  end loop;
  return null;
end $$;
create trigger trg_85_days_of_shipment after insert or delete or update of status, lodged_at, released_at, shipment_id, direction on cst.declaration for each row execute function cst.trg_days_of_shipment();

revoke all on function ops.fn_next_step(uuid), ops.fn_team(uuid, text, text[]), ops.fn_pass_on(uuid), ops.fn_warehouse_mine(uuid), cst.trg_days_of_shipment(), public.fn_can_work_warehouse(), public.fn_shipment_next(uuid), public.fn_warehouse_save(uuid, jsonb),
  public.fn_warehouse_reopen(uuid, text), public.fn_warehouse_home(), public.fn_customs_waiting(), public.fn_customs_start(uuid) from public, anon, authenticated;
grant execute on function public.fn_can_work_warehouse(), public.fn_shipment_next(uuid), public.fn_warehouse_save(uuid, jsonb), public.fn_warehouse_reopen(uuid, text), public.fn_warehouse_home(), public.fn_customs_waiting(), public.fn_customs_start(uuid) to authenticated;

select public.fn_app_change_note('Shipments', 'STEP 5 has a different path for each flow. Foreign shipments (FIN and FOU) go to the customs module when STEP 4 is finished; a local inbound shipment (LIN) goes to the warehouse to be unloaded; a local outbound shipment (LOU) goes to the warehouse to be loaded as soon as its booking is confirmed. The card STEP 5 stands on the page of the shipment, and the team that works on it gets a notice.');
select public.fn_app_change_note('Warehouse', 'The new page WAREHOUSE (/warehouse) lists what has to be unloaded and loaded. The Warehouse department, the work role Warehouse Manager and the Logistics team enter the date and hour, the quantity of each line, what is damaged, the delivery note or goods receipt number and a note. Loading fills in the step of STEP 4 in which the goods are loaded; unloading makes the shipment delivered. Stock is not changed.');
select public.fn_app_change_note('Customs', 'The page CUSTOMS (/customs) has a tab TO DECLARE: foreign shipments (FIN and FOU) without a declaration. START THE ICD or START THE ECD opens a declaration filled in from the shipment and its orders. For FIN, registration and release of the declaration set the customs days of the shipment.');
