set local lock_timeout = '3s';
-- The customs file opens with the shipment, Customs authorizes an import before the booking, and a FIN is unloaded after its release (docs/adr/0097).

-- changes a part of a function that exists; stops when the part is not there any more
create function pg_temp.patch(p_fn regproc, p_old text, p_new text) returns void language plpgsql as $$
declare v text := pg_get_functiondef(p_fn);
begin
  if strpos(v, p_old) = 0 then raise exception 'The part to change is not in %', p_fn; end if;
  execute replace(v, p_old, p_new);
end $$;

-- 1. The customs file opens with the shipment ---------------------------------------------------------------------------------

-- the places of a file follow the plan until somebody works on the file
create function cst.fn_file_places(p_shipment uuid, out from_place text, out to_place text) language plpgsql stable set search_path to '' as $$
declare b record; v_own text; v_other text;
begin
  select * into b from ops.fn_shipment_sides(p_shipment);
  -- the mainland is proposed while nobody has said where the organization is, and a person confirms it
  v_own := coalesce(replace(b.own_area, 'DOMESTIC', 'MAINLAND'), 'MAINLAND');
  v_other := case when b.party_country is distinct from b.own_country or b.party_area is null or b.party_area = 'DOMESTIC' and v_own = 'MAINLAND' then 'OVERSEAS' else replace(b.party_area, 'DOMESTIC', 'MAINLAND') end;
  from_place := case when b.flow = 'FIN' then v_other else v_own end; to_place := case when b.flow = 'FIN' then v_own else v_other end;
end $$;

create or replace function cst.fn_file_open(p_shipment uuid) returns uuid language plpgsql set search_path to '' as $$
declare s record; v_id uuid;
begin
  select h.id, h.tenant_id, m.code::text as flow into s from public.shipments h join public.modules m on m.id = h.module_id where h.id = p_shipment;
  if s.flow is null or s.flow not in ('FIN', 'FOU') or not public.fn_org_module_on(s.tenant_id, 'CST') then return null; end if;
  insert into cst.customs_file (tenant_id, shipment_id, from_place, to_place) select s.tenant_id, s.id, x.from_place, x.to_place from cst.fn_file_places(s.id) x
    on conflict (shipment_id, part_no) do nothing returning id into v_id;
  if v_id is not null then insert into cst.customs_file_event (file_id, tenant_id, kind) values (v_id, s.tenant_id, 'OPENED'); end if;
  return v_id;
end $$;

-- a file that the app closes with its cancelled shipment was never ready, and nobody closed it
alter table cst.customs_file drop constraint customs_file_check2, add constraint customs_file_closed_check check (closed_at is null or ready_at is not null or closed_by is null);

create function cst.trg_file_of_shipment() returns trigger language plpgsql security definer set search_path to '' as $$
declare f record; v_note constant text := 'The shipment was cancelled';
begin
  if new.is_request or new.is_test then return null; end if;
  if tg_op = 'UPDATE' and new.status = 'CANCELLED' and old.status <> 'CANCELLED' then
    for f in select c.id from cst.customs_file c where c.shipment_id = new.id and c.closed_at is null and not (select x.submitted from cst.fn_file_facts(c.id) x) and not exists (select 1 from cst.fn_ship_declarations(new.id)) loop
      update cst.customs_file c set closed_at = now(), closed_by = null, updated_at = now() where c.id = f.id;
      insert into cst.customs_file_event (file_id, tenant_id, kind, note) values (f.id, new.tenant_id, 'CLOSED', v_note);
    end loop;
  elsif new.status not in ('COMPLETED', 'CANCELLED') then
    if tg_op = 'UPDATE' and old.status = 'CANCELLED' then
      for f in select c.id from cst.customs_file c where c.shipment_id = new.id and c.closed_at is not null and c.closed_by is null loop
        update cst.customs_file c set closed_at = null, updated_at = now() where c.id = f.id;
        insert into cst.customs_file_event (file_id, tenant_id, kind) values (f.id, new.tenant_id, 'REOPENED');
      end loop;
    end if;
    if not exists (select 1 from cst.customs_file c where c.shipment_id = new.id) then perform cst.fn_file_open(new.id);
    else update cst.customs_file c set from_place = x.from_place, to_place = x.to_place, updated_at = now() from cst.fn_file_places(new.id) x
      where c.shipment_id = new.id and c.route is null and c.use_code is null and c.chosen_by is null and (c.from_place, c.to_place) is distinct from (x.from_place, x.to_place); end if;
  end if;
  return null;
end $$;
create trigger trg_95_customs_file after insert or update of status, is_request, module_id, counterparty_id, own_site_id on public.shipments for each row execute function cst.trg_file_of_shipment();

-- Customs that is switched on later gives every import and export on the way its file; nobody's work is lost when it is switched off before anybody worked on a file
select pg_temp.patch('public.fn_module_save', $a$from ops.shipment_handover h join public.shipments s on s.id = h.shipment_id
        where h.tenant_id = v_co and h.goes_to = 'CUSTOMS' and s.status not in ('COMPLETED', 'CANCELLED') and not exists (select 1 from cst.customs_file f where f.shipment_id = h.shipment_id)
          and not exists (select 1 from ops.release_record x where x.shipment_id = h.shipment_id) loop$a$, $b$from (select s.id as shipment_id from public.shipments s where s.tenant_id = v_co and not s.is_request and not s.is_test and s.status not in ('COMPLETED', 'CANCELLED')) h
        where not exists (select 1 from cst.customs_file f where f.shipment_id = h.shipment_id) and not exists (select 1 from ops.release_record x where x.shipment_id = h.shipment_id) loop$b$);
select pg_temp.patch('ops.fn_module_open_work', $a$(s.status <> 'COMPLETED' or f.chosen_at is not null)$a$,
  $b$(f.chosen_at is not null or s.status <> 'COMPLETED' and exists (select 1 from ops.shipment_handover h where h.shipment_id = s.id and h.goes_to = 'CUSTOMS'))$b$);
-- the declaration still waits for STEP 4
select pg_temp.patch('public.fn_file_event_save', $a$  select * into x from cst.fn_file_facts(f.id);$a$,
  $b$  if v_kind = 'SUBMITTED' and not exists (select 1 from ops.shipment_handover h where h.shipment_id = f.shipment_id) and (select n.state from ops.fn_next_step(f.shipment_id) n) = 'WAIT' then raise exception 'The declaration waits until STEP 4 of the shipment is finished'; end if;
  select * into x from cst.fn_file_facts(f.id);$b$);

-- 2. Customs authorizes an import before the booking -------------------------------------------------------------------------------

create table cst.shipment_authorization (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references core.organizations (organization_id), shipment_id uuid not null references public.shipments (id) on delete cascade,
  facts jsonb not null, given_as text not null check (given_as in ('CUSTOMS_TEAM', 'LOGISTICS_TEAM')), reason text check (length(reason) between 1 and 1000),
  given_by uuid not null default auth.uid(), given_at timestamptz not null default now(), ended_at timestamptz, ended_by uuid, ended_why text check (length(ended_why) between 1 and 1000), changed text[],
  check (given_as = 'CUSTOMS_TEAM' or reason is not null));
create unique index shipment_authorization_one on cst.shipment_authorization (shipment_id) where ended_at is null;
create index shipment_authorization_shipment on cst.shipment_authorization (shipment_id, given_at);
create index shipment_authorization_tenant on cst.shipment_authorization (tenant_id);
comment on table cst.shipment_authorization is '[Authorized imports|Customs|id|given_as,given_at,ended_at,ended_why] Customs confirmed once that an import is complete before its transport is booked. It ends when what it was given for changes.';
comment on column cst.shipment_authorization.facts is 'What it was given for: party, site, HS codes, quantities, values, ACID and permits';
comment on column cst.shipment_authorization.changed is 'Which of these had changed when a new one was given';
alter table cst.shipment_authorization enable row level security;
revoke all on cst.shipment_authorization from public, anon, authenticated; grant select on cst.shipment_authorization to authenticated;
create policy tenant_read on cst.shipment_authorization for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) and (select public.fn_has_work()));
create policy "modules of the person" on cst.shipment_authorization as restrictive for select to authenticated using (not (select public.fn_my_module_off('CST')));
select audit.fn_attach('cst.shipment_authorization');
select ops.fn_text_fields_add(array['cst.shipment_authorization|tenant_id|reason,ended_why']);

-- the goods of a shipment as its orders say them
create function cst.fn_goods_said(p_shipment uuid) returns table (id uuid, item text, name text, hs text, quantity numeric, uom text, price numeric) language sql stable set search_path to '' as $$
  select x.id, i.item, coalesce(p.description_en, p.description_ar, o.description_en, o.description_ar, i.item), nullif(coalesce(nullif(p.hs_code, ''), nullif(o.hs_code, ''), g.hs_code), ''), x.quantity, x.uom, coalesce(p.unit_price, o.unit_price)
  from ops.shipment_line x cross join lateral (select cst.fn_line_item(x) as item) i left join public.purchase_order_lines p on p.id = x.po_line_id left join public.sales_order_lines o on o.id = x.so_line_id
    left join goods_services.goods_services g on g.organization_uid = core.tenant_org(x.tenant_id) and g.item_code = i.item where x.shipment_id = p_shipment
$$;

create function cst.fn_authorize_facts(p_shipment uuid) returns jsonb language sql stable set search_path to '' as $$
  select jsonb_build_object('party', s.counterparty_id, 'site', p.destination_site,
    'hs', (select jsonb_agg(jsonb_build_array(g.item, g.hs) order by g.id) from cst.fn_goods_said(s.id) g), 'quantity', (select jsonb_agg(jsonb_build_array(g.item, trim_scale(g.quantity), g.uom) order by g.id) from cst.fn_goods_said(s.id) g),
    'value', (select jsonb_agg(jsonb_build_array(g.item, trim_scale(g.price)) order by g.id) from cst.fn_goods_said(s.id) g),
    'acid', jsonb_build_object('exempt', cst.fn_acid_exempt(s.id), 'numbers', (select jsonb_agg(a ->> 'no' order by a ->> 'no') from jsonb_array_elements(ops.fn_booking_acids(s.id)) a)),
    'permits', (select jsonb_agg(q.said order by q.said) from (
      select concat_ws(' ', z.authority, z.permit_no, z.valid_until, case when z.valid_until < public.fn_today() then 'late' end) as said from cst.zone_permit z join cst.customs_file f on f.id = z.file_id where f.shipment_id = s.id
      union all select concat_ws(' ', a.authority, a.status, a.number, a.valid_until, case when a.valid_until < public.fn_today() then 'late' end) from cst.approval a where a.shipment_id = s.id and a.removed_at is null
      union all select concat_ws(' ', t.authority, t.permit_no, t.valid_until, trim_scale(u.quantity), case when t.ended_at is not null then 'ended' when t.valid_until < public.fn_today() then 'late' end) from cst.permit_use u join cst.permit t on t.id = u.permit_id join ops.shipment_line x on x.id = u.shipment_line_id
        where x.shipment_id = s.id and u.taken_back_at is null) q))
  from public.shipments s left join ops.shipment_plan p on p.shipment_id = s.id where s.id = p_shipment
$$;

-- nothing for a shipment that needs none; otherwise GIVEN, CHANGED (it ended because something is different now) or WAITS
create function cst.fn_authorization(p_shipment uuid, out state text, out changed text[], out id uuid) language plpgsql stable security definer set search_path to '' as $$
declare v_facts jsonb; a cst.shipment_authorization;
begin
  if not exists (select 1 from public.shipments s join public.modules m on m.id = s.module_id where s.id = p_shipment and m.code::text = 'FIN' and not s.is_request and not s.is_test and public.fn_org_module_on(s.tenant_id, 'CST')) then return; end if;
  select * into a from cst.shipment_authorization x where x.shipment_id = p_shipment and x.ended_at is null;
  if a.id is null then state := 'WAITS'; return; end if;
  id := a.id; v_facts := cst.fn_authorize_facts(p_shipment);
  select array_agg(k.key order by k.key) into changed from jsonb_each(v_facts) k where k.value is distinct from a.facts -> k.key;
  state := case when changed is null then 'GIVEN' else 'CHANGED' end;
end $$;

-- what has to be there before the booking: YES, NO (it stops the authorization) or LOOK (the person decides)
create function cst.fn_authorize_checks(p_shipment uuid) returns jsonb language sql stable set search_path to '' as $$
  with s as (select h.id, h.tenant_id, p.destination_site as site from public.shipments h left join ops.shipment_plan p on p.shipment_id = h.id where h.id = p_shipment),
    a as (select x ->> 'no' as no, x ->> 'name' as name from s cross join lateral jsonb_array_elements(ops.fn_booking_acids(s.id)) x),
    g as materialized (select x.* from s cross join lateral cst.fn_goods_said(s.id) x),
    r as (select x.* from s join cst.approval x on x.shipment_id = s.id and x.removed_at is null),
    l as (select string_agg(f.route, ', ' order by f.part_no) as routes from s join cst.customs_file f on f.shipment_id = s.id and f.route is not null where cst.fn_rules_answer(s.tenant_id, cst.fn_rule_facts(f), public.fn_today()) ->> 'result' = 'PROHIBITED'),
    q as (select string_agg(concat_ws(' ', x ->> 'code', x ->> 'until'), ', ') as said from s cross join lateral jsonb_array_elements(cst.fn_registers_short(s.id)) x),
    c (nr, code, ok, what) as (
      select 1, 'ACID_NUMBER', case when exists (select 1 from a where a.no is null) then 'NO' else 'YES' end, case when exists (select 1 from a where a.no is null) then (select string_agg(a.name, ', ') from a where a.no is null) else (select string_agg(a.no, ', ') from a) end
      union all select 2, 'PLACE', case when s.site is null then 'NO' else 'YES' end, (select concat_ws(', ', coalesce(nullif(o.name_en, ''), o.name_ar), nullif(o.city_name, '')) from core.org_locations o where o.site_id = s.site limit 1) from s
      union all select 3, 'GOODS_LIST', case when exists (select 1 from g) then 'YES' else 'NO' end, null
      union all select 4, 'HS_CODE', case when exists (select 1 from g where g.hs is null) then 'NO' else 'YES' end, (select string_agg(distinct coalesce(g.item, g.name), ', ') from g where g.hs is null)
      union all select 5, 'GOODS_VALUE', case when exists (select 1 from g where coalesce(g.price, 0) = 0) then 'LOOK' else 'YES' end, (select string_agg(distinct coalesce(g.item, g.name), ', ') from g where coalesce(g.price, 0) = 0)
      union all select 6, 'APPROVAL_LIST', case when exists (select 1 from r where r.status = 'REFUSED') then 'NO' when exists (select 1 from r where r.status <> 'GRANTED' or r.valid_until < public.fn_today()) then 'LOOK' else 'YES' end,
        (select string_agg(coalesce(r.authority_name, r.authority), ', ') from r where r.status <> 'GRANTED' or r.valid_until < public.fn_today())
      union all select 7, 'REGISTER_LIST', case when q.said is null then 'YES' else 'LOOK' end, q.said from q
      union all select 8, 'RULE_LIST', case when l.routes is null then 'YES' else 'NO' end, l.routes from l)
  select jsonb_agg(jsonb_build_object('code', c.code, 'ok', c.ok, 'what', c.what) order by c.nr) from c
$$;

create function public.fn_shipment_authorization(p_shipment uuid) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare s public.shipments; z record; v_as text;
begin
  select * into s from public.shipments x where x.id = p_shipment and x.tenant_id = public.current_tenant_id();
  if s.id is null or public.fn_shipment_module_off(s.id) or public.fn_my_module_off('CST') or not public.fn_has_work() then return null; end if;
  select * into z from cst.fn_authorization(s.id);
  if z.state is null then return null; end if;
  v_as := case when public.fn_is_manager() then 'LOGISTICS_TEAM' when ops.fn_may('DUTY', 'PREPARE') then 'CUSTOMS_TEAM' end;
  return jsonb_build_object('state', z.state, 'changed', z.changed, 'open', s.status not in ('COMPLETED', 'CANCELLED') and not ops.fn_shipment_left(s.id), 'as', v_as, 'checks', cst.fn_authorize_checks(s.id),
    'history', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'as', a.given_as, 'by', (select u.full_name from public.users u where u.id = a.given_by), 'at', a.given_at, 'reason', a.reason, 'ended', a.ended_at, 'ended_why', a.ended_why, 'changed', a.changed) order by a.given_at desc) from cst.shipment_authorization a where a.shipment_id = s.id), '[]'));
end $$;

create function public.fn_shipment_authorize(p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare s public.shipments; z record; v_as text; v_why text := nullif(btrim(left(p ->> 'reason', 1000)), ''); v_no text;
begin
  perform public.fn_need_module('CST');
  select * into s from public.shipments x where x.id = nullif(p ->> 'shipment', '')::uuid and x.tenant_id = public.current_tenant_id() for update;
  if s.id is null or public.fn_shipment_module_off(s.id) then raise exception 'Shipment not found'; end if;
  v_as := case when not public.fn_has_work() then null when public.fn_is_manager() then 'LOGISTICS_TEAM' when ops.fn_may('DUTY', 'PREPARE') then 'CUSTOMS_TEAM' end;
  if v_as is null then raise exception 'Customs authorizes an import. When Customs is absent, the Logistics Director or the Logistics Manager can do it.' using errcode = '42501'; end if;
  select * into z from cst.fn_authorization(s.id);
  if z.state is null then raise exception 'This shipment needs no authorization' using errcode = 'BKORD'; end if;
  if s.status in ('COMPLETED', 'CANCELLED') or ops.fn_shipment_left(s.id) then raise exception 'The goods left already, or the shipment is closed' using errcode = 'BKORD'; end if;
  if p ->> 'action' = 'END' then
    if z.id is null then raise exception 'This shipment is not authorized' using errcode = 'BKORD'; end if;
    if v_why is null then raise exception 'Enter the reason' using errcode = 'BKORD'; end if;
    update cst.shipment_authorization a set ended_at = now(), ended_by = auth.uid(), ended_why = v_why, changed = z.changed where a.id = z.id;
    return public.fn_shipment_authorization(s.id);
  end if;
  if z.state = 'GIVEN' then raise exception 'This shipment is authorized already' using errcode = 'BKORD'; end if;
  if v_as = 'LOGISTICS_TEAM' and v_why is null then raise exception 'Say why you authorize it instead of Customs' using errcode = 'BKORD'; end if;
  select x ->> 'code' into v_no from jsonb_array_elements(cst.fn_authorize_checks(s.id)) x where x ->> 'ok' = 'NO' limit 1;
  if v_no is not null then raise exception 'Something is still missing before this shipment can be authorized' using errcode = 'BKORD'; end if;
  update cst.shipment_authorization a set ended_at = now(), changed = z.changed where a.id = z.id;
  insert into cst.shipment_authorization (tenant_id, shipment_id, facts, given_as, reason) values (s.tenant_id, s.id, cst.fn_authorize_facts(s.id), v_as, v_why);
  perform cst.fn_tell(s.tenant_id, (select array[x.planned_by] from ops.shipment_plan x where x.shipment_id = s.id), 'Customs authorized a shipment: the booking can be requested', s.reference, '/shipments/' || s.id);
  return public.fn_shipment_authorization(s.id);
end $$;

select pg_temp.patch('public.fn_booking_send', $a$  if ops.fn_booking_ucrd(s.id) @> '{"no": null}'$a$,
  $b$  if (select a.state from cst.fn_authorization(s.id) a) <> 'GIVEN' then raise exception 'Customs has to authorize this shipment before the booking is requested' using errcode = 'BKORD'; end if;
  if ops.fn_booking_ucrd(s.id) @> '{"no": null}'$b$);
select pg_temp.patch('public.fn_shipment_booking', $a$'running', s.status not in$a$, $b$'authorized', (select a.state from cst.fn_authorization(s.id) a), 'running', s.status not in$b$);

-- 3. A FIN is unloaded after its release, without counting the stock a second time ---------------------------------------------

-- the work of the warehouse on a shipment: STEP 5 of an LIN and an LOU, and what follows on the release of a FIN
create function ops.fn_store_step(p_shipment uuid, out kind text, out state text) language plpgsql stable security definer set search_path to '' as $$
declare s record; c record;
begin
  select x.id, x.status::text as status, m.code::text as flow into s from public.shipments x join public.modules m on m.id = x.module_id where x.id = p_shipment and not x.is_request;
  if s.flow is distinct from 'FIN' then select n.kind, n.state into kind, state from ops.fn_next_step(p_shipment) n where n.kind <> 'CUSTOMS'; return; end if;
  kind := 'UNLOAD';
  if exists (select 1 from ops.warehouse_work w where w.shipment_id = s.id and w.done_at is not null) then state := 'DONE'; return; end if;
  if s.status in ('COMPLETED', 'CANCELLED') or exists (select 1 from ops.milestone x where x.shipment_id = s.id and x.event_code = 'DELIVERED' and x.actual_at is not null) then state := 'MISSED'; return; end if;
  select * into c from cst.fn_cleared(s.id);
  state := case when case when c.n > 0 then c.done else exists (select 1 from ops.milestone x where x.shipment_id = s.id and x.event_code = 'RELEASED' and x.actual_at is not null) end then 'OPEN' else 'WAIT' end;
end $$;

select pg_temp.patch('ops.fn_warehouse_mine', $a$from ops.fn_next_step(p_shipment) x;$a$, $b$from ops.fn_store_step(p_shipment) x;$b$);
select pg_temp.patch('ops.fn_warehouse_mine', $a$if kind is null or kind = 'CUSTOMS' then$a$, $b$if kind is null then$b$);
-- an import arrived at its port on another day than it was unloaded
select pg_temp.patch('public.fn_warehouse_save', $a$values (p_shipment, (m.s).tenant_id, 'ARRIVAL', v_day, 'WAREHOUSE'), (p_shipment, (m.s).tenant_id, 'DELIVERED', v_at, 'WAREHOUSE')$a$,
  $b$select p_shipment, (m.s).tenant_id, e.code, e.at, 'WAREHOUSE' from (values ('ARRIVAL', v_day), ('DELIVERED', v_at)) e (code, at) where e.code = 'DELIVERED' or not exists (select 1 from public.modules q where q.id = (m.s).module_id and q.code::text = 'FIN')$b$);
select pg_temp.patch('public.fn_warehouse_save', $a$'STEP 4 is not that far yet'$a$, $b$'The step before it is not finished yet'$b$);
-- goods that customs released come into stock from their declaration, never from the warehouse too
select pg_temp.patch('goods_services.fn_receipt_waits', $a$where w.shipment_id = p_shipment and w.kind = 'UNLOAD'$a$, $b$where w.shipment_id = p_shipment and exists (select 1 from public.shipments h join public.modules m on m.id = h.module_id where h.id = p_shipment and m.code::text <> 'FIN') and w.kind = 'UNLOAD'$b$);
select pg_temp.patch('public.fn_receipt_save', $a$  if w.kind is distinct from 'UNLOAD'$a$, $b$  if exists (select 1 from public.modules m where m.id = s.module_id and m.code::text = 'FIN') then raise exception 'Goods that customs released come into stock from their declaration' using errcode = 'BKORD'; end if;
  if w.kind is distinct from 'UNLOAD'$b$);
select pg_temp.patch('public.fn_warehouse_home', $a$m.code::text in ('LIN', 'LOU')$a$, $b$m.code::text in ('LIN', 'LOU', 'FIN')$b$);
select pg_temp.patch('public.fn_warehouse_home', $a$cross join lateral ops.fn_next_step(x.id) n$a$, $b$cross join lateral ops.fn_store_step(x.id) n$b$);
select pg_temp.patch('public.fn_warehouse_home', $a$case x.module when 'LIN' then 'UNLOAD' else 'LOAD' end$a$, $b$case x.module when 'LOU' then 'LOAD' else 'UNLOAD' end$b$);

-- what the warehouse sees of a shipment, moved out of fn_shipment_next
create function ops.fn_store_seen(s public.shipments, p_kind text, p_state text, p_mine boolean) returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('kind', p_kind, 'state', p_state, 'module', m.code, 'may', p_mine and public.fn_can_work_warehouse() and not ops.fn_file_closed(s.id) and (p_state = 'OPEN' or p_state = 'DONE' and s.status not in ('COMPLETED', 'CANCELLED') and not (p_kind = 'LOAD' and ops.fn_shipment_left(s.id))),
      'place', (select r ->> 'place' from jsonb_array_elements(ops.fn_booking_route(s.id)) r where r ->> 'point' = case p_kind when 'LOAD' then 'OFC' else 'DFC' end),
      'expected', case p_kind when 'LOAD' then q.d ->> 'loading' else q.d ->> 'eta' end, 'vessel', q.d ->> 'vessel', 'equipment', public.fn_equipment_said(s.id),
      'at', w.done_at, 'by', (select u.full_name from public.users u where u.id = w.done_by), 'paper', w.paper_no, 'note', w.note, 'reopened', case when w.done_at is null then w.reopened_why end,
      'receipt', case when p_kind = 'UNLOAD' and m.code::text <> 'FIN' and w.done_at is not null then goods_services.fn_receipt_seen(s) end,
      'lines', coalesce((select jsonb_agg(jsonb_build_object('id', f.shipment_line_id, 'order', f.order_no, 'line', f.line_no, 'code', f.item_code, 'name', f.description, 'uom', f.uom, 'qty', f.quantity, 'done', k.quantity, 'damaged', k.damaged,
          'held', case when p_kind = 'LOAD' and w.done_at is null and f.why is not null and f.gone < f.quantity then ops.fn_why_said(f.order_no, f.line_no, f.why, f.more) end)
          || case when m.code::text = 'FIN' then '{"stocked": false}' else goods_services.fn_line_stock(s.tenant_id, f.shipment_line_id, f.item_code, f.uom, p_kind, w.done_at is not null) end order by f.order_no, f.line_no, f.shipment_line_id)
        from ops.fn_lines_free((select array_agg(x.id) from ops.shipment_line x where x.shipment_id = s.id)) f left join ops.warehouse_line k on k.shipment_line_id = f.shipment_line_id), '[]'))
    from (select ops.fn_booking_details(s.id) as d) q join public.modules m on m.id = s.module_id left join ops.warehouse_work w on w.shipment_id = s.id
$$;

create or replace function public.fn_shipment_next(p_shipment uuid) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare s public.shipments; n record; u record; v jsonb; v_mine boolean;
begin
  select * into s from public.shipments x where x.id = p_shipment;
  v_mine := public.is_platform_admin() or s.tenant_id = public.current_tenant_id();
  if s.id is null or s.is_request or not (v_mine or s.tenant_id = any (coalesce(public.fn_director_companies(), '{}'))) or public.fn_shipment_module_off(p_shipment) or not public.fn_has_work() then return null; end if;
  select * into n from ops.fn_next_step(s.id);
  if n.kind is null then return null; end if;
  if n.kind <> 'CUSTOMS' then return ops.fn_store_seen(s, n.kind, n.state, v_mine); end if;
  v := jsonb_build_object('kind', n.kind, 'state', n.state, 'module', (select m.code from public.modules m where m.id = s.module_id));
  if v ->> 'module' = 'FIN' then
    select * into u from ops.fn_store_step(s.id);
    v := v || jsonb_build_object('unload', ops.fn_store_seen(s, u.kind, u.state, v_mine));
  end if;
  if not public.fn_org_module_on(s.tenant_id, 'CST') then
    v := v || jsonb_build_object('release', jsonb_build_object('may', v_mine and public.fn_can_plan_shipments() and n.state in ('OPEN', 'DONE') and s.status <> 'CANCELLED' and not ops.fn_file_closed(s.id), 'folder', public.current_tenant_id(),
      'at', (select x.actual_at from ops.milestone x where x.shipment_id = s.id and x.event_code = 'RELEASED')) || coalesce((select jsonb_build_object('reference', r.reference, 'path', r.paper_path, 'paper', r.paper_name, 'note', r.note, 'by', (select q.full_name from public.users q where q.id = r.entered_by)) from ops.release_record r where r.shipment_id = s.id), '{}'));
  end if;
  return v || (select jsonb_build_object('declared', c.n, 'released', c.released, 'goods_left', c.n > 0 and c.goods_left) from cst.fn_cleared(s.id) c) || jsonb_build_object('on', public.fn_org_module_on(s.tenant_id, 'CST') and not public.fn_my_module_off('CST'),
    'declarations', case when public.fn_my_module_off('CST') then '[]' else coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'no', d.declaration_no, 'status', d.status, 'lodged', d.lodged_at, 'released', d.released_at) order by d.created_at, d.id)
      from cst.declaration d where d.shipment_id = s.id and d.status <> 'CANCELLED'), '[]') end);
end $$;

-- 4. Two separate ends ---------------------------------------------------------------------------------------------------------------

-- a customs settlement does not keep the file of the shipment open any more
select pg_temp.patch('ops.fn_file_open', $a$      union all select 6, 'SETTLEMENTS', count(*), string_agg(t.settlement_no, ', ' order by t.settlement_no) from cst.settlement t where t.line_id in (select k.id from k) and t.internal <> 'WITHDRAWN' and (t.customs <> 'CLOSED' or cst.fn_settlement_paid(t.id) is distinct from 'PAID')
$a$, '');
-- what Customs still watches after the shipment itself is finished
create function cst.fn_customs_watch(p_shipment uuid) returns table (nr integer, code text, n bigint, what text) language sql stable security definer set search_path to '' as $$
  with s as (select x.id, x.tenant_id from public.shipments x where x.id = p_shipment), d as (select y.* from s join cst.declaration y on y.shipment_id = s.id and y.status <> 'CANCELLED'),
    k as (select y.id, d.declaration_no || ' / ' || y.line_no as ref from d join cst.declaration_line y on y.declaration_id = d.id),
    f (nr, code, n, what) as (
      select 1, 'GUARANTEES', count(*), string_agg(q.guarantee_no, ', ' order by q.guarantee_no) from (select g.guarantee_no from cst.guarantee_move m join cst.guarantee g on g.id = m.guarantee_id where m.declaration_id in (select d.id from d) and m.kind in ('USE', 'RELEASE', 'CLAIM') and not exists (select 1 from cst.guarantee_move r where r.reverses_id = m.id)
        group by g.id, g.guarantee_no having sum(case m.kind when 'USE' then m.amount else -m.amount end) > 0) q
      union all select 2, 'GOODS_IN_CUSTODY', count(*), string_agg(k.ref, ', ' order by k.ref) from k where exists (select 1 from goods_services.custody_balance b join s on b.organization_uid = core.tenant_org(s.tenant_id) where b.declaration_line_id = k.id and b.balance_qty > 0 and b.customs_regime in ('TEMPORARY_ADMISSION', 'FREE_ZONE', 'ECONOMIC_ZONE', 'BONDED'))
      union all select 3, 'DRAWBACK_RIGHTS', count(*), string_agg(r.declaration_no || ' / ' || r.line_no, ', ' order by r.declaration_no, r.line_no) from s cross join lateral cst.fn_drawback_rights(s.tenant_id) r where r.line_id in (select k.id from k) and r.closed_at is null and r.rest > 0
      union all select 4, 'SETTLEMENT_LIST', count(*), string_agg(t.settlement_no, ', ' order by t.settlement_no) from cst.settlement t where t.line_id in (select k.id from k) and t.internal <> 'WITHDRAWN' and (t.customs <> 'CLOSED' or cst.fn_settlement_paid(t.id) is distinct from 'PAID'))
  select f.nr, f.code, f.n, f.what from f where f.n > 0
$$;
select pg_temp.patch('public.fn_shipment_file', $a$return jsonb_build_object('closed', ops.fn_file_closed(s.id),$a$,
  $b$return jsonb_build_object('closed', ops.fn_file_closed(s.id), 'customs', case when public.fn_module_on(s.tenant_id, 'CST') and not public.fn_my_module_off('CST') then coalesce((select jsonb_agg(jsonb_build_object('code', w.code, 'n', w.n, 'what', w.what) order by w.nr) from cst.fn_customs_watch(s.id) w), '[]') end,$b$);

-- 5. What an export can do, before its papers ---------------------------------------------------------------------------------------

create function public.fn_export_chances(p_shipment uuid) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare s public.shipments; v_org text; v_to text; v_goods jsonb; v_settle jsonb;
begin
  select x.* into s from public.shipments x join public.modules m on m.id = x.module_id where x.id = p_shipment and x.tenant_id = public.current_tenant_id() and not x.is_request and m.code::text = 'FOU';
  if s.id is null or not ops.fn_may('SHIPMENTS|DUTY', 'SEE') or not public.fn_module_on(s.tenant_id, 'CST') or public.fn_my_module_off('CST') or public.fn_shipment_module_off(s.id) then return null; end if;
  v_org := core.tenant_org(s.tenant_id);
  v_to := coalesce(left(s.port_of_discharge, 2), (select o.country_code::text from core.organizations o where o.organization_id = s.counterparty_id));
  with g as materialized (select x.item, min(x.name) as name, sum(x.quantity) as quantity, x.uom, goods_services.fn_factor(v_org, x.item, x.uom) as factor from cst.fn_goods_said(s.id) x where x.item is not null group by x.item, x.uom),
    b as materialized (select g.item, g.quantity * coalesce(g.factor, 1) as base, public.fn_bom_explode(s.tenant_id, g.item, g.quantity * coalesce(g.factor, 1), public.fn_today(), false) -> 'buy' as buy from g),
    need as (select q.item, sum(q.qty) as qty from (select b.item, b.base as qty from b union all select m ->> 'item_code', (m ->> 'qty')::numeric from b cross join lateral jsonb_array_elements(b.buy) m) q group by q.item),
    have as (select c.item_code, c.customs_regime, sum(c.balance_qty) as qty, min(c.deadline) as last_day from goods_services.custody_balance c join need on need.item = c.item_code
      where c.organization_uid = v_org and c.balance_qty > 0 and c.customs_regime in ('TEMPORARY_ADMISSION', 'DRAWBACK') group by c.item_code, c.customs_regime)
  select (select jsonb_agg(jsonb_build_object('item', g.item, 'name', g.name, 'quantity', trim_scale(g.quantity), 'uom', g.uom, 'recipe', exists (select 1 from b where b.item = g.item and b.buy <> '[]'),
        'origin', coalesce((select jsonb_agg(jsonb_build_object('scheme', o.scheme_code, 'ok', o.qualifies, 'on', o.as_of) order by o.scheme_code) from (select distinct on (d.scheme_code) d.scheme_code, d.qualifies, d.as_of from goods_services.origin_determination d where d.organization_uid = v_org and d.item_code = g.item order by d.scheme_code, d.id desc) o), '[]')) order by g.item) from g),
    (select jsonb_agg(jsonb_build_object('item', h.item_code, 'name', coalesce(i.description, h.item_code), 'uom', i.base_uom, 'regime', h.customs_regime, 'needed', trim_scale(round(need.qty, 4)), 'have', trim_scale(round(h.qty, 4)), 'last_day', h.last_day) order by h.last_day nulls last, h.item_code) from have h join need on need.item = h.item_code
      left join goods_services.goods_services i on i.organization_uid = v_org and i.item_code = h.item_code) into v_goods, v_settle;
  return jsonb_build_object('country', v_to, 'agreement', (select nullif(c.trade_agreement, '') from md.cnt c where c.cnt_code = v_to and c.trade_agreement not ilike 'none%' limit 1), 'goods', coalesce(v_goods, '[]'), 'settle', coalesce(v_settle, '[]'));
end $$;

-- 6. Reminders: a person does each step -----------------------------------------------------------------------------------------------

-- one reminder of a kind for a shipment
create function cst.fn_remind(p_shipment uuid, p_team text, p_title text, p_page text) returns void language plpgsql security definer set search_path to '' as $$
declare s public.shipments;
begin
  select * into s from public.shipments x where x.id = p_shipment;
  if s.is_test or exists (select 1 from public.workflow_notifications n where n.tenant_id = s.tenant_id and n.title = p_title and n.message = s.reference) then return; end if;
  perform cst.fn_tell(s.tenant_id, case p_team when 'CUSTOMS' then ops.fn_team(s.tenant_id, 'Compliance', array['CUSTOMS_MANAGER', 'CUSTOMS_SPECIALIST']) when 'WAREHOUSE' then ops.fn_team(s.tenant_id, 'Warehouse', array['WAREHOUSE_MANAGER']) end, p_title, s.reference, p_page);
end $$;

create function cst.trg_reminders() returns trigger language plpgsql security definer set search_path to '' as $$
declare v_flow text; v_customs boolean; c record;
begin
  select m.code::text, public.fn_org_module_on(s.tenant_id, 'CST') into v_flow, v_customs from public.shipments s join public.modules m on m.id = s.module_id where s.id = new.shipment_id and not s.is_request;
  if v_flow is null then return null; end if;
  if tg_table_name = 'shipment_plan' then
    update cst.customs_file f set from_place = x.from_place, to_place = x.to_place, updated_at = now() from cst.fn_file_places(new.shipment_id) x
      where f.shipment_id = new.shipment_id and f.route is null and f.use_code is null and f.chosen_by is null and (f.from_place, f.to_place) is distinct from (x.from_place, x.to_place);
    if v_flow = 'FIN' and v_customs then perform cst.fn_remind(new.shipment_id, 'CUSTOMS', 'An import waits for your authorization', '/shipments/' || new.shipment_id); end if;
  elsif tg_table_name = 'milestone' then
    if new.event_code = 'DEPARTURE' and v_customs and v_flow = 'FIN' then perform cst.fn_remind(new.shipment_id, 'CUSTOMS', 'An import has departed: prepare its declaration', '/customs');
    elsif new.event_code = 'DEPARTURE' and v_customs and v_flow = 'FOU' then perform cst.fn_remind(new.shipment_id, 'CUSTOMS', 'An export has departed: ask for the evidence of its exit', '/shipments/' || new.shipment_id);
    elsif new.event_code = 'RELEASED' and v_flow = 'FIN' and not v_customs then perform cst.fn_remind(new.shipment_id, 'WAREHOUSE', 'Customs released an import: it has to be unloaded', '/warehouse'); end if;
  elsif tg_table_name = 'declaration' then
    select * into c from cst.fn_cleared(new.shipment_id);
    if v_flow = 'FIN' and c.done then perform cst.fn_remind(new.shipment_id, 'WAREHOUSE', 'Customs released an import: it has to be unloaded', '/warehouse');
    elsif v_flow = 'FIN' then perform cst.fn_remind(new.shipment_id, 'LOGISTICS', 'Customs released a part of an import', '/shipments/' || new.shipment_id); end if;
  elsif v_flow = 'FIN' and v_customs then
    perform cst.fn_remind(new.shipment_id, 'CUSTOMS', 'An import was unloaded: take its goods into stock on the declaration', '/customs');
  end if;
  return null;
end $$;
create trigger trg_90_reminders after insert or update on ops.shipment_plan for each row execute function cst.trg_reminders();
create trigger trg_91_reminders after insert or update of actual_at on ops.milestone for each row when (new.actual_at is not null and new.event_code in ('DEPARTURE', 'RELEASED')) execute function cst.trg_reminders();
create trigger trg_91_reminders after update of status on cst.declaration for each row when (new.status = 'RELEASED' and old.status <> 'RELEASED' and new.shipment_id is not null and new.direction = 'IMPORT') execute function cst.trg_reminders();
create trigger trg_91_reminders after insert or update of done_at on ops.warehouse_work for each row when (new.done_at is not null and new.kind = 'UNLOAD') execute function cst.trg_reminders();

-- the same steps stand in OPEN STEPS until they are done
select pg_temp.patch('public.fn_open_steps', $a$from s cross join lateral ops.fn_next_step(s.id) n where v_store and s.module in ('LIN', 'LOU')$a$, $b$from s cross join lateral ops.fn_store_step(s.id) n where v_store and s.module in ('LIN', 'LOU', 'FIN')$b$);
select pg_temp.patch('public.fn_open_steps', $a$      union all select 'BACK', c ->> 'kind'$a$, $b$      union all select 'REMIND', case z.state when 'CHANGED' then 'AUTHORIZE_AGAIN' else 'AUTHORIZE_IMPORT' end, 'CUSTOMS', s.reference, null, null, 'SHIPMENT', s.id::text from s join ops.shipment_plan p on p.shipment_id = s.id cross join lateral cst.fn_authorization(s.id) z
        where v_customs and v_ships and s.module = 'FIN' and s.status <> 'COMPLETED' and z.state <> 'GIVEN' and not exists (select 1 from ops.booking q where q.shipment_id = s.id and q.answered_at is not null) and not ops.fn_shipment_left(s.id)
      union all select 'REMIND', 'START_DECLARATION', 'CUSTOMS', s.reference, null, null, 'DECLARE', s.id::text from s join ops.shipment_handover h on h.shipment_id = s.id and h.goes_to = 'CUSTOMS' where v_duty and s.status <> 'COMPLETED' and not exists (select 1 from cst.fn_ship_declarations(s.id))
      union all select 'REMIND', 'EXIT_EVIDENCE', 'CUSTOMS', f.ref, null, null, 'FILE', f.id::text from f join s on s.id = f.shipment_id left join now n on n.file_id = f.id where s.module = 'FOU' and ops.fn_shipment_left(s.id) and n.stage is distinct from 'RELEASE' and not exists (select 1 from cst.customs_file_item i where i.file_id = f.id and i.step = 'EXIT' and i.status <> 'OPEN')
      union all select 'REMIND', 'TAKE_INTO_STOCK', 'CUSTOMS', s.reference, null, null, 'DECLARE', s.id::text from s join ops.warehouse_work w on w.shipment_id = s.id and w.done_at is not null where v_duty and s.module = 'FIN'
        and exists (select 1 from cst.fn_ship_declarations(s.id) d join cst.declaration_line l on l.declaration_id = d.id where d.status = 'RELEASED' and goods_services.fn_stock_item(core.tenant_org(v_t), l.item_code) and not exists (select 1 from goods_services.lot b where b.declaration_line_id = l.id))
      union all select 'BACK', c ->> 'kind'$b$);

revoke all on function cst.fn_file_places(uuid), cst.trg_file_of_shipment(), cst.fn_goods_said(uuid), cst.fn_authorize_facts(uuid), cst.fn_authorization(uuid), cst.fn_authorize_checks(uuid), public.fn_shipment_authorization(uuid), public.fn_shipment_authorize(jsonb), ops.fn_store_step(uuid),
  ops.fn_store_seen(public.shipments, text, text, boolean), cst.fn_customs_watch(uuid), public.fn_export_chances(uuid), cst.fn_remind(uuid, text, text, text), cst.trg_reminders() from public, anon, authenticated;
grant execute on function public.fn_shipment_authorization(uuid), public.fn_shipment_authorize(jsonb), public.fn_export_chances(uuid) to authenticated;

-- the imports and exports that are on the way get their file now
select cst.fn_file_open(s.id) from public.shipments s join public.modules m on m.id = s.module_id and m.code::text in ('FIN', 'FOU')
  where not s.is_request and not s.is_test and s.status not in ('COMPLETED', 'CANCELLED') and not exists (select 1 from cst.customs_file f where f.shipment_id = s.id) and not exists (select 1 from ops.release_record x where x.shipment_id = s.id) order by s.created_at, s.id;

select public.fn_app_change_note('customs', 'The customs file now opens together with the shipment (FIN and FOU); the declaration still waits for STEP 4. Before the booking of a FIN is requested, Customs authorizes the shipment once on the page of the shipment, tabs BOOKING and READINESS: ACID, factory or warehouse, HS codes, quantities, values, permits. When Customs is absent, the Logistics Director or the Logistics Manager can authorize it with a reason. The authorization ends by itself when one of these changes. A FIN is unloaded in WAREHOUSE after its release, and its stock still comes only from the declaration. The file of a shipment can be closed while Customs still watches guarantees, temporary admission, drawback or settlements. An export shows early which agreement fits its country and which open temporary admission and drawback goods it can settle. A cancelled shipment closes its customs file when nothing was declared.');
