-- STEP 4, THE JOURNEY (docs/adr/0055). The Logistics team asks the service provider of a shipment for a booking, with the details filled in or blank; blank details come
-- from the service provider. The steps of the recommended processes that asked for the order and the transport once more are taken out, for new and for running shipments.
set local lock_timeout = '3s';

create table ops.booking (
  shipment_id uuid primary key references public.shipments (id) on delete cascade,
  tenant_id uuid not null references core.organizations (organization_id),
  provider_organization_id uuid references core.organizations (organization_id),
  provider_name text not null,
  asked jsonb,
  note text check (length(note) <= 2000),
  sent_at timestamptz not null default now(),
  sent_by uuid references public.users (id) on delete set null,
  mailed_at timestamptz,
  answered_at timestamptz,
  answered_by uuid references public.users (id) on delete set null,
  answered_for uuid references core.organizations (organization_id),
  remark text check (length(remark) <= 2000),
  constraint booking_answer check (answered_at is not null or (answered_by is null and answered_for is null and remark is null))
);
comment on table ops.booking is '[Booking requests|Shipments|shipment_id|provider_name,sent_at,answered_at] The booking that the Logistics team asks the service provider of a shipment for (step 4). The details themselves are in ops.leg and ops.milestone.';
comment on column ops.booking.asked is 'The details as they were asked for; empty when the service provider fills them in';
comment on column ops.booking.answered_for is 'The organization of the person who entered the answer: the service provider, or the Logistics team after a call or an e-mail';
create index ix_booking_tenant on ops.booking (tenant_id);
create index ix_booking_provider on ops.booking (provider_organization_id);
create index ix_booking_sent_by on ops.booking (sent_by);
create index ix_booking_answered_by on ops.booking (answered_by);
create index ix_booking_answered_for on ops.booking (answered_for);
alter table ops.booking enable row level security;
create policy "tenant_read" on ops.booking for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), '{}')));
create policy "work: read" on ops.booking as restrictive for select to authenticated using ((select public.fn_has_work()));
revoke all on ops.booking from public, anon, authenticated;
grant select on ops.booking to authenticated;
create trigger zz_audit after insert or update or delete on ops.booking for each row execute function audit.fn_log();

-- Which details a booking has, and which of them it needs, by how the goods travel. Between two sites of one country there are no cut-offs.
create function ops.fn_booking_fields(p_shipment uuid) returns jsonb language sql stable security definer set search_path to '' as $$
  select case
      when x.home and x.mode = 'EXPRESS' then '{"show": ["carrier", "etd", "eta"], "need": ["carrier", "etd", "eta"]}'
      when x.home then '{"show": ["carrier", "vessel", "etd", "eta"], "need": ["vessel", "etd", "eta"]}'
      when x.mode in ('AIR', 'EXPRESS') then '{"show": ["carrier", "voyage", "docs", "gate", "etd", "eta"], "need": ["carrier", "voyage", "docs", "gate", "etd", "eta"]}'
      when x.mode in ('ROAD', 'RAIL') then '{"show": ["carrier", "vessel", "docs", "gate", "etd", "eta"], "need": ["vessel", "etd", "eta"]}'
      else '{"show": ["carrier", "vessel", "voyage", "docs", "gate", "etd", "eta"], "need": ["vessel", "voyage", "docs", "gate", "etd", "eta"]}' end::jsonb || jsonb_build_object('mode', coalesce(x.mode, 'SEA'))
  from (select m.code::text in ('LIN', 'LOU') as home, ops.fn_mot(l.mode) as mode from public.shipments s join public.modules m on m.id = s.module_id left join ops.leg l on l.shipment_id = s.id and l.seq = 1 where s.id = p_shipment) x
$$;

-- DCO documents cut-off, GCO gate in cut-off
create function ops.fn_booking_details(p_shipment uuid) returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('carrier', l.carrier_name, 'vessel', l.vessel_or_flight, 'voyage', l.voyage, 'docs', t.docs, 'gate', t.gate, 'etd', t.etd, 'eta', t.eta, 'atd', t.atd, 'ata', t.ata)
  from (select max(x.planned_at) filter (where x.event_code = 'DCO') as docs, max(x.planned_at) filter (where x.event_code = 'GCO') as gate,
      max(x.planned_at) filter (where x.event_code = 'DEPARTURE') as etd, max(x.planned_at) filter (where x.event_code = 'ARRIVAL') as eta, max(x.actual_at) filter (where x.event_code = 'DEPARTURE') as atd, max(x.actual_at) filter (where x.event_code = 'ARRIVAL') as ata
    from ops.milestone x where x.shipment_id = p_shipment) t left join ops.leg l on l.shipment_id = p_shipment and l.seq = 1
$$;

create function ops.fn_booking_lacks(p_shipment uuid, p jsonb) returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from jsonb_array_elements_text(ops.fn_booking_fields(p_shipment) -> 'need') f where nullif(btrim(p ->> f), '') is null)
$$;

-- A day, kept as its beginning in world time
create function ops.fn_booking_day(p text) returns timestamptz language sql stable set search_path to '' as $$ select date_trunc('day', ops.to_ts(p), 'UTC') $$;

-- The one place that writes the details; a detail that is not named stays as it is
create function ops.fn_booking_write(p_shipment uuid, p jsonb, p_source text) returns void language plpgsql security definer set search_path to '' as $$
declare v_tenant uuid := (select s.tenant_id from public.shipments s where s.id = p_shipment); f jsonb := ops.fn_booking_fields(p_shipment); v jsonb; k text;
begin
  v := ops.fn_booking_details(p_shipment);
  for k in select jsonb_array_elements_text(f -> 'show') loop
    if p ? k then v := v || jsonb_build_object(k, nullif(left(btrim(p ->> k), 200), '')); end if;
  end loop;
  if exists (select 1 from unnest(array['docs', 'gate', 'etd', 'eta']) x where v ->> x is not null and ops.to_ts(v ->> x) is null) then raise exception 'Enter the date and the time' using errcode = 'BKORD'; end if;
  -- the cut-offs have an hour, the departure and the arrival are days
  foreach k in array array['etd', 'eta'] loop
    if p ? k then v := v || jsonb_build_object(k, ops.fn_booking_day(v ->> k)); end if;
  end loop;
  if ops.fn_booking_day(v ->> 'eta') < ops.fn_booking_day(v ->> 'etd') then raise exception 'The arrival cannot be before the departure'; end if;
  if greatest((v ->> 'docs')::timestamptz, (v ->> 'gate')::timestamptz) >= (v ->> 'etd')::timestamptz + interval '1 day' then raise exception 'A cut-off cannot be after the departure' using errcode = 'BKORD'; end if;
  insert into ops.leg (shipment_id, tenant_id, seq) values (p_shipment, v_tenant, 1) on conflict (shipment_id, seq) do nothing;
  -- by air the flight is what travels, so My MAP names it
  update ops.leg l set carrier_name = v ->> 'carrier', voyage = v ->> 'voyage', vessel_or_flight = case when f -> 'show' ? 'vessel' then v ->> 'vessel' when p ? 'voyage' and f -> 'show' ? 'voyage' then v ->> 'voyage' else l.vessel_or_flight end
    where l.shipment_id = p_shipment and l.seq = 1;
  insert into ops.milestone as x (shipment_id, tenant_id, event_code, planned_at, source)
    select p_shipment, v_tenant, e.code, (v ->> e.k)::timestamptz, p_source from (values ('docs', 'DCO'), ('gate', 'GCO'), ('etd', 'DEPARTURE'), ('eta', 'ARRIVAL')) e (k, code) where p ? e.k and f -> 'show' ? e.k
    on conflict (shipment_id, event_code) do update set planned_at = excluded.planned_at, source = excluded.source, updated_at = now() where x.planned_at is distinct from excluded.planned_at;
end $$;

-- Who books: the service provider of step 3, or the one named on a shipment from before
create function ops.fn_booking_provider(p_shipment uuid, out id uuid, out name text) language sql stable security definer set search_path to '' as $$
  select x.id, coalesce((select coalesce(o.legal_name_en, o.legal_name_ar) from core.organizations o where o.organization_id = x.id), x.name)
  from (select coalesce(l.provider_organization_id, case when l.id is null then case when m.code::text in ('LIN', 'LOU') then coalesce(s.lsp_trucker_id, s.lsp_forwarder_id) else coalesce(s.lsp_forwarder_id, s.lsp_trucker_id) end end) as id, l.provider_name as name
    from public.shipments s join public.modules m on m.id = s.module_id left join ops.load_plan l on l.shipment_id = s.id where s.id = p_shipment) x
$$;

-- The route as THE MOVEMENT has it
create function ops.fn_booking_route(p_shipment uuid) returns jsonb language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('point', r.point, 'place', r.place) order by r.n), '[]') from public.shipments s join public.modules m on m.id = s.module_id left join ops.shipment_plan n on n.shipment_id = s.id
    cross join lateral (values (1, 'OFC', (select concat_ws(', ', coalesce(nullif(l.name_en, ''), l.name_ar), nullif(l.city_name, ''), l.country_code) from core.org_locations l where l.site_id = n.origin_site)), (2, 'POL', s.port_of_loading),
      (3, 'POT', case when m.code::text in ('FIN', 'FOU') then (select string_agg(l.from_code, ' · ' order by l.seq) from ops.leg l where l.shipment_id = s.id and l.seq > 1) end), (4, 'POD', s.port_of_discharge),
      (5, 'DFC', (select concat_ws(', ', coalesce(nullif(l.name_en, ''), l.name_ar), nullif(l.city_name, ''), l.country_code) from core.org_locations l where l.site_id = n.destination_site))) r (n, point, place)
  where s.id = p_shipment and nullif(r.place, '') is not null
$$;

-- What was agreed on, for both sides
create function ops.fn_booking_said(p_shipment uuid) returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('asked', b.asked, 'note', b.note, 'sent', b.sent_at, 'mailed', b.mailed_at, 'answered', b.answered_at, 'remark', b.remark, 'by_provider', b.answered_for is not distinct from b.provider_organization_id,
    'changed', b.answered_at is not null and b.asked is not null and exists (select 1 from jsonb_each_text(b.asked) a join jsonb_each_text(ops.fn_booking_details(p_shipment)) d on d.key = a.key where a.value is distinct from d.value))
  from ops.booking b where b.shipment_id = p_shipment
$$;

-- THE JOURNEY of one shipment; nothing for a shipping request, which has no booking yet
create function public.fn_shipment_booking(p_shipment uuid) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare s public.shipments; v_mode text;
begin
  select * into s from public.shipments x where x.id = p_shipment;
  if s.id is null or s.is_request or not (public.is_platform_admin() or s.tenant_id = public.current_tenant_id() or s.tenant_id = any (coalesce(public.fn_director_companies(), '{}'))) or public.fn_shipment_module_off(p_shipment) or not public.fn_has_work() then return null; end if;
  if ops.fn_flow_modes((select m.code::text from public.modules m where m.id = s.module_id)) is null then return null; end if;
  v_mode := (select l.mode from ops.leg l where l.shipment_id = s.id and l.seq = 1);
  return jsonb_build_object('mode', v_mode, 'load', (select l.load_type from ops.leg l where l.shipment_id = s.id and l.seq = 1), 'mot', s.mot_code, 'route', ops.fn_booking_route(s.id), 'fields', ops.fn_booking_fields(s.id), 'now', ops.fn_booking_details(s.id),
    'may', public.fn_can_plan_shipments() and (public.is_platform_admin() or s.tenant_id = public.current_tenant_id()) and s.status <> 'CANCELLED', 'open', s.status not in ('COMPLETED', 'CANCELLED') and not ops.fn_shipment_left(s.id),
    'provider', coalesce((select b.provider_name from ops.booking b where b.shipment_id = s.id), (ops.fn_booking_provider(s.id)).name), 'booking', ops.fn_booking_said(s.id));
end $$;

create function ops.fn_booking_mine(p_shipment uuid) returns public.shipments language plpgsql security definer set search_path to '' as $$
declare s public.shipments;
begin
  select * into s from public.shipments x where x.id = p_shipment and (public.is_platform_admin() or x.tenant_id = public.current_tenant_id()) for update;
  if s.id is null or public.fn_shipment_module_off(p_shipment) then raise exception 'Shipment not found'; end if;
  if not public.fn_has_work() or not public.fn_can_plan_shipments() then raise exception 'Only the Logistics team can plan a shipment' using errcode = '42501'; end if;
  if s.is_request then raise exception 'A shipping request has no booking, the shipment has it' using errcode = 'BKORD'; end if;
  if s.status = 'CANCELLED' then raise exception 'This shipment is closed, its plan stays as it is' using errcode = 'BKORD'; end if;
  return s;
end $$;

-- The Logistics team corrects the details, and enters when the goods really left and arrived
create function public.fn_shipment_booking_save(p_shipment uuid, p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare s public.shipments := ops.fn_booking_mine(p_shipment); d jsonb; v_atd timestamptz; v_ata timestamptz;
begin
  perform ops.fn_booking_write(s.id, p, 'MANUAL');
  d := ops.fn_booking_details(s.id);
  v_atd := case when p ? 'atd' then ops.fn_booking_day(nullif(p ->> 'atd', '')) else (d ->> 'atd')::timestamptz end; v_ata := case when p ? 'ata' then ops.fn_booking_day(nullif(p ->> 'ata', '')) else (d ->> 'ata')::timestamptz end;
  if v_atd > now() + interval '14 hours' or v_ata > now() + interval '14 hours' then raise exception 'An actual date cannot be in the future'; end if;
  if v_ata is not null and v_atd is null and d ->> 'etd' is null then raise exception 'Enter the departure before the arrival'; end if;
  if v_ata < ops.fn_booking_day(coalesce(v_atd::text, d ->> 'etd')) then raise exception 'The arrival cannot be before the departure'; end if;
  insert into ops.milestone as x (shipment_id, tenant_id, event_code, actual_at, source) values (s.id, s.tenant_id, 'DEPARTURE', v_atd, 'MANUAL'), (s.id, s.tenant_id, 'ARRIVAL', v_ata, 'MANUAL')
    on conflict (shipment_id, event_code) do update set actual_at = excluded.actual_at, source = excluded.source, updated_at = now() where x.actual_at is distinct from excluded.actual_at;
  return public.fn_shipment_booking(s.id);
end $$;

-- The request goes to the service provider: with the details, or blank
create function public.fn_booking_send(p_shipment uuid, p_blank boolean, p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare s public.shipments := ops.fn_booking_mine(p_shipment); v record; v_asked jsonb; f jsonb := ops.fn_booking_fields(p_shipment);
begin
  if s.status = 'COMPLETED' or ops.fn_shipment_left(s.id) then raise exception 'The goods left already, a booking is not needed any more' using errcode = 'BKORD'; end if;
  select * into v from ops.fn_booking_provider(s.id);
  if v.name is null then raise exception 'This shipment has no service provider yet' using errcode = 'BKORD'; end if;
  if p_blank then
    -- the carrier may be the one of the agreed rate, it stays
    perform ops.fn_booking_write(s.id, (select jsonb_object_agg(k, null) from jsonb_array_elements_text(f -> 'show') k where k <> 'carrier'), 'MANUAL');
  else
    perform ops.fn_booking_write(s.id, p, 'MANUAL');
    v_asked := (select jsonb_object_agg(d.key, d.value) from jsonb_each(ops.fn_booking_details(s.id)) d where f -> 'show' ? d.key);
    if ops.fn_booking_lacks(s.id, v_asked) then raise exception 'Fill in every detail of the booking, or send it blank' using errcode = 'BKORD'; end if;
  end if;
  insert into ops.booking (shipment_id, tenant_id, provider_organization_id, provider_name, asked, note, sent_by) values (s.id, s.tenant_id, v.id, v.name, v_asked, nullif(btrim(p ->> 'note'), ''), auth.uid())
    on conflict (shipment_id) do update set provider_organization_id = excluded.provider_organization_id, provider_name = excluded.provider_name, asked = excluded.asked, note = excluded.note, sent_at = now(), sent_by = excluded.sent_by,
      mailed_at = null, answered_at = null, answered_by = null, answered_for = null, remark = null;
  insert into public.workflow_notifications (tenant_id, title, message, user_ids, link_page)
    select v.id, 'A booking is requested from you', concat_ws(' · ', s.reference, (select coalesce(o.legal_name_en, o.legal_name_ar) from core.organizations o where o.organization_id = s.tenant_id)), u.ids, '/portal/bookings/' || s.id
    -- a message to nobody would be read by everyone
    from (select array_agg(x.id) as ids from public.users x where x.tenant_id = v.id and x.is_active and x.removed_at is null) u where u.ids is not null;
  return public.fn_shipment_booking(s.id);
end $$;

-- The answer: the service provider confirms the details or fills in its own. The Logistics team can enter an answer that came by phone or e-mail.
create function public.fn_booking_answer(p_shipment uuid, p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_me uuid := public.current_tenant_id(); b ops.booking; s public.shipments; v_provider boolean; f jsonb := ops.fn_booking_fields(p_shipment);
begin
  select * into b from ops.booking x where x.shipment_id = p_shipment for update;
  v_provider := coalesce(b.provider_organization_id = v_me, false);
  if b.shipment_id is null or not v_provider and b.tenant_id is distinct from v_me and not public.is_platform_admin() then raise exception 'This request was not found'; end if;
  if not v_provider then perform ops.fn_booking_mine(p_shipment); end if;
  select * into s from public.shipments x where x.id = p_shipment;
  if s.status in ('COMPLETED', 'CANCELLED') or ops.fn_shipment_left(s.id) then raise exception 'This request is closed' using errcode = 'BKORD'; end if;
  if ops.fn_booking_lacks(s.id, ops.fn_booking_details(s.id) || coalesce(p, '{}')) then raise exception 'Fill in every detail of the booking' using errcode = 'BKORD'; end if;
  perform ops.fn_booking_write(s.id, p, case when v_provider then 'PORTAL' else 'MANUAL' end);
  update ops.booking x set answered_at = now(), answered_by = auth.uid(), answered_for = v_me, remark = nullif(btrim(p ->> 'remark'), '') where x.shipment_id = s.id;
  if v_provider then perform cst.fn_tell(s.tenant_id, array[b.sent_by], 'The service provider answered the booking', concat_ws(' · ', s.reference, b.provider_name), '/shipments/' || s.id); end if;
  return case when v_provider then public.fn_my_booking(s.id) else public.fn_shipment_booking(s.id) end;
end $$;

-- MY PORTAL of a service provider
create function public.fn_my_bookings() returns table (id uuid, reference text, from_name text, module text, mot text, sent_at timestamptz, is_open boolean, blank boolean, answered_at timestamptz) language sql stable security definer set search_path to '' as $$
  select s.id, s.reference, coalesce(o.legal_name_en, o.legal_name_ar), m.code::text, s.mot_code, b.sent_at, s.status not in ('COMPLETED', 'CANCELLED') and not ops.fn_shipment_left(s.id), b.asked is null, b.answered_at
  from ops.booking b join public.shipments s on s.id = b.shipment_id join public.modules m on m.id = s.module_id join core.organizations o on o.organization_id = b.tenant_id
  where b.provider_organization_id = public.current_tenant_id() order by b.answered_at is null desc, b.sent_at desc limit 200
$$;

create function public.fn_my_booking(p_shipment uuid) returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('id', s.id, 'ref', s.reference, 'from', coalesce(o.legal_name_en, o.legal_name_ar), 'module', m.code, 'mot', s.mot_code, 'mode', l.mode, 'load', l.load_type, 'equipment', public.fn_equipment_said(s.id), 'route', ops.fn_booking_route(s.id),
    'fields', ops.fn_booking_fields(s.id), 'now', ops.fn_booking_details(s.id), 'open', s.status not in ('COMPLETED', 'CANCELLED') and not ops.fn_shipment_left(s.id), 'booking', ops.fn_booking_said(s.id),
    'cargo', (select jsonb_build_object('kg', c.gross_kg, 'm3', c.volume_m3, 'packages', c.packages) from ops.shipment_cargo c where c.shipment_id = s.id),
    'goods', coalesce((select jsonb_agg(jsonb_build_object('name', g.description, 'qty', x.quantity, 'uom', g.uom) order by g.order_no, g.line_no) from ops.shipment_line x cross join lateral ops.fn_order_lines(array[coalesce(x.po_line_id, x.so_line_id)]) g where x.shipment_id = s.id), '[]'))
  from ops.booking b join public.shipments s on s.id = b.shipment_id join public.modules m on m.id = s.module_id join core.organizations o on o.organization_id = b.tenant_id left join ops.leg l on l.shipment_id = s.id and l.seq = 1
  where s.id = p_shipment and b.provider_organization_id = public.current_tenant_id()
$$;

-- The e-mail, for the server of the app only
create function public.fn_booking_mails(p_shipment uuid) returns table (mail_to text, name text, language text, reference text, from_name text, sender uuid) language sql stable security definer set search_path to '' as $$
  select a.email, a.name, a.language, s.reference, coalesce(o.legal_name_en, o.legal_name_ar), b.sent_by
  from ops.booking b join public.shipments s on s.id = b.shipment_id join core.organizations o on o.organization_id = b.tenant_id join core.organizations x on x.organization_id = b.provider_organization_id
    cross join lateral (with u as (select u.email::text, u.full_name as name, u.language from public.users u where u.tenant_id = b.provider_organization_id and u.is_active and u.removed_at is null and u.email::text not like '%@portal.bykonsol.com' order by u.created_at limit 5)
      select * from u union all
      -- nobody has a sign-in with an e-mail yet: its main contact person
      (select c.email, c.full_name, null from public.partner_contacts c join public.partner_relationships r on r.id = c.relationship_id
        where r.tenant_id = b.tenant_id and r.partner_org_id = b.provider_organization_id and c.is_active and c.email like '%_@_%.__%' and not exists (select 1 from u) order by c.is_main desc nulls last limit 1)) a
  -- the addresses of the demo belong to nobody
  where b.shipment_id = p_shipment and b.answered_at is null and b.mailed_at is null and not core.fn_demo_org_ours(x.org_uid::text) and not exists (select 1 from core.demo_account d where d.organization_id = b.tenant_id)
$$;
create function public.fn_booking_mailed(p_shipment uuid) returns void language sql security definer set search_path to '' as $$ update ops.booking b set mailed_at = now() where b.shipment_id = p_shipment and b.mailed_at is null $$;

revoke all on function ops.fn_booking_fields(uuid), ops.fn_booking_details(uuid), ops.fn_booking_lacks(uuid, jsonb), ops.fn_booking_day(text), ops.fn_booking_write(uuid, jsonb, text), ops.fn_booking_provider(uuid), ops.fn_booking_route(uuid), ops.fn_booking_said(uuid), ops.fn_booking_mine(uuid),
  public.fn_shipment_booking(uuid), public.fn_shipment_booking_save(uuid, jsonb), public.fn_booking_send(uuid, boolean, jsonb), public.fn_booking_answer(uuid, jsonb), public.fn_my_bookings(), public.fn_my_booking(uuid), public.fn_booking_mails(uuid), public.fn_booking_mailed(uuid) from public, anon, authenticated;
grant execute on function public.fn_shipment_booking(uuid), public.fn_shipment_booking_save(uuid, jsonb), public.fn_booking_send(uuid, boolean, jsonb), public.fn_booking_answer(uuid, jsonb), public.fn_my_bookings(), public.fn_my_booking(uuid) to authenticated;
grant execute on function public.fn_booking_mails(uuid), public.fn_booking_mailed(uuid) to service_role;

-- Steps that are not used any more ------------------------------------------------------------------------------------------------------------
-- A step that is not active is passed over: a shipment that runs on an older drawing goes on with the box after it.
CREATE OR REPLACE FUNCTION public.fn_flow_enter(p_ship uuid, p_node uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare n public.workflow_nodes; sla int; sh public.shipments; mgr uuid; amt numeric; unit text; until timestamptz; ss_id uuid;
  opts jsonb; pin jsonb; ans text; frm jsonb; dry jsonb;
begin
  select * into n from public.workflow_nodes where id = p_node;
  select * into sh from public.shipments where id = p_ship;
  insert into public.shipment_flow(shipment_id, node_id, status, entered_at) values (p_ship, p_node, 'ACTIVE', now())
  on conflict (shipment_id, node_id) do nothing;
  if not found then return; end if;
  perform public.fn_flow_log(p_ship, p_node, 'ENTERED');
  update public.shipment_flow set data = coalesce(data, '{}'::jsonb) || jsonb_build_object('input', public.fn_flow_context(p_ship))
  where shipment_id = p_ship and node_id = p_node;
  opts := coalesce(sh.test_opts, '{}'::jsonb);
  pin := case when sh.is_test then n.config->'pin' end;

  if n.kind = 'START' then
    perform public.fn_flow_finish(p_ship, p_node, null);
  elsif n.kind = 'TASK' and exists (select 1 from public.steps where id = n.step_id and not is_active) then
    -- taken out of the process: the shipment goes on without it
    update public.shipment_steps set status = 'SKIPPED', due_at = null where shipment_id = p_ship and step_id = n.step_id and status <> 'COMPLETED';
    perform public.fn_flow_finish(p_ship, p_node, null);
  elsif n.kind in ('TASK','DECISION','APPROVAL') then
    select sla_hours into sla from public.steps where id = n.step_id;
    if n.kind = 'APPROVAL' and coalesce(n.config->>'approver','MANAGER') = 'MANAGER' then
      select manager_id into mgr from public.users where id = sh.created_by;
    end if;
    if sh.is_test then mgr := null; end if;
    insert into public.shipment_steps(shipment_id, tenant_id, step_id, status, due_at, assigned_to, notes)
    values (p_ship, sh.tenant_id, n.step_id, 'PENDING', case when sla is not null then now() + make_interval(hours => sla) end, mgr,
            case when n.kind = 'APPROVAL' then nullif(public.fn_flow_render(p_ship, n.config->>'message'), '') end)
    on conflict (shipment_id, step_id) do update set status = 'PENDING', outcome = null, completed_at = null, assigned_to = excluded.assigned_to,
      notes = coalesce(excluded.notes, public.shipment_steps.notes),
      due_at = case when sla is not null then now() + make_interval(hours => sla) end
    returning id into ss_id;
    if n.kind = 'APPROVAL' and not sh.is_test then
      insert into public.workflow_notifications(tenant_id, shipment_id, node_id, title, message, user_ids, department_ids, link_ss)
      values (sh.tenant_id, p_ship, p_node, 'Approval needed · ' || sh.reference,
              coalesce(nullif(public.fn_flow_render(p_ship, n.config->>'message'), ''), (select name from public.steps where id = n.step_id)),
              case when mgr is not null then array[mgr] else '{}'::uuid[] end,
              case when mgr is null then coalesce((select array_agg(department_id) from public.step_assignments where step_id = n.step_id and department_id is not null), '{}') else '{}'::uuid[] end,
              ss_id);
      perform public.fn_flow_log(p_ship, p_node, 'APPROVAL_REQUESTED', jsonb_build_object('approver', mgr));
    end if;
    if sh.is_test then
      if pin is not null then
        perform public.fn_flow_log(p_ship, p_node, 'PINNED_OUTPUT_USED');
        perform public.fn_flow_test_answer(p_ship, p_node, pin->>'outcome', pin->'data', 'PIN');
      elsif coalesce((opts->>'auto')::boolean, true) then
        ans := coalesce(opts->'answers'->>(p_node::text), 'YES');
        -- a test run takes the other answer in the next round of a loop, so it comes to an end
        if exists (select 1 from public.workflow_events where shipment_id = p_ship and kind = 'LOOPED' and detail->'boxes' ? p_node::text) then
          ans := case when upper(ans) = 'NO' then 'YES' else 'NO' end;
        end if;
        frm := public.fn_flow_sample(n.step_id, p_ship) || coalesce(opts->'forms'->(p_node::text), '{}'::jsonb);
        perform public.fn_flow_test_answer(p_ship, p_node, ans, frm, 'AUTO');
      end if;
    end if;
  elsif n.kind = 'CONDITION' then
    perform public.fn_flow_finish(p_ship, p_node, case when public.fn_flow_eval(p_ship, n.config) then 'YES' else 'NO' end);
  elsif n.kind = 'NOTIFY' then
    if sh.is_test then
      update public.shipment_flow set data = data || jsonb_build_object('output', jsonb_build_object('dry_run', true,
        'title', public.fn_flow_render(p_ship, coalesce(nullif(n.label,''), 'Notification')), 'message', public.fn_flow_render(p_ship, n.config->>'message')))
      where shipment_id = p_ship and node_id = p_node;
      perform public.fn_flow_log(p_ship, p_node, 'DRY_RUN', jsonb_build_object('note', 'Test run: nobody was notified'));
    else
      insert into public.workflow_notifications(tenant_id, shipment_id, node_id, title, message, department_ids, function_ids)
      values (sh.tenant_id, p_ship, p_node, public.fn_flow_render(p_ship, coalesce(nullif(n.label,''), 'Notification')), public.fn_flow_render(p_ship, n.config->>'message'),
              coalesce((select array_agg(x::uuid) from jsonb_array_elements_text(coalesce(n.config->'department_ids','[]')) x), '{}'),
              coalesce((select array_agg(x::uuid) from jsonb_array_elements_text(coalesce(n.config->'function_ids','[]')) x), '{}'));
    end if;
    perform public.fn_flow_finish(p_ship, p_node, null);
  elsif n.kind in ('WEBHOOK','EMAIL') then
    if sh.is_test and pin is not null then
      update public.shipment_flow set data = data || jsonb_build_object('output', coalesce(pin->'data', '{}'::jsonb) || jsonb_build_object('pinned', true))
      where shipment_id = p_ship and node_id = p_node;
      perform public.fn_flow_log(p_ship, p_node, 'PINNED_OUTPUT_USED');
      perform public.fn_flow_finish(p_ship, p_node, null);
    elsif sh.is_test and (n.kind = 'EMAIL' or not coalesce((opts->>'live_calls')::boolean, false)) then
      if n.kind = 'EMAIL' then
        dry := jsonb_build_object('dry_run', true,
          'to', (select coalesce(jsonb_agg(public.fn_flow_render(p_ship, v)), '[]'::jsonb) from jsonb_array_elements_text(coalesce(n.config->'to','[]')) v),
          'subject', public.fn_flow_render(p_ship, coalesce(n.config->>'subject', n.label, 'Notification')),
          'body', public.fn_flow_render(p_ship, coalesce(n.config->>'body', '')));
      else
        dry := jsonb_build_object('dry_run', true, 'method', coalesce(n.config->>'method', 'POST'), 'url', public.fn_flow_render(p_ship, n.config->>'url'),
          'body', public.fn_flow_render(p_ship, n.config->>'body'));
      end if;
      update public.shipment_flow set data = data || jsonb_build_object('output', dry) where shipment_id = p_ship and node_id = p_node;
      perform public.fn_flow_log(p_ship, p_node, 'DRY_RUN', jsonb_build_object('note', case when n.kind = 'EMAIL' then 'Test run: the email was not sent' else 'Test run: the outside tool was not called' end));
      perform public.fn_flow_finish(p_ship, p_node, null);
    else
      perform public.fn_flow_dispatch(p_ship, p_node);
    end if;
  elsif n.kind = 'WAIT' then
    if sh.is_test and (pin is not null or coalesce((opts->>'skip_waits')::boolean, true)) then
      perform public.fn_flow_log(p_ship, p_node, 'WAIT_SKIPPED', jsonb_build_object('note', 'Test run: the wait was skipped'));
      perform public.fn_flow_finish(p_ship, p_node, null);
    else
      amt := coalesce(nullif(n.config->>'amount','')::numeric, 1); unit := coalesce(n.config->>'unit', 'days');
      until := now() + case unit when 'minutes' then make_interval(mins => amt::int) when 'hours' then make_interval(hours => amt::int) else make_interval(days => amt::int) end;
      update public.shipment_flow set status = 'WAITING', wait_until = until where shipment_id = p_ship and node_id = p_node;
      perform public.fn_flow_log(p_ship, p_node, 'WAITING', jsonb_build_object('until', until));
    end if;
  elsif n.kind in ('SUBFLOW','AI_AGENT','AI_ROUTER','AI_EXTRACT','AI_WRITE','AI_GUARD') then
    perform public.fn_flow_enter_ext(p_ship, p_node);
  elsif n.kind = 'END' then
    perform public.fn_flow_finish(p_ship, p_node, null); perform public.fn_flow_close_moot(p_ship);
    if not exists (select 1 from public.shipment_flow where shipment_id = p_ship and status in ('ACTIVE','WAITING','RETRY','FAILED')) then
      update public.shipments set completed_at = coalesce(completed_at, now()), flow_status = 'COMPLETED', status = 'COMPLETED' where id = p_ship;
      perform public.fn_flow_log(p_ship, null, 'RUN_COMPLETED');
      if sh.parent_ship is not null then perform public.fn_flow_child_done(p_ship); end if;
    end if;
  end if;
end $function$;

CREATE OR REPLACE FUNCTION public.fn_shipment_run(p_shipment uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare sh public.shipments; v int; st uuid;
begin
  select * into sh from public.shipments where id = p_shipment;
  select flow_version into v from public.templates where id = sh.template_id;
  if sh.is_request then return; end if;
  if exists (select 1 from public.shipment_steps where shipment_id = p_shipment) then return; end if;
  select id into st from public.workflow_nodes where template_id = sh.template_id and version = v and kind = 'START' and v > 0;
  if st is not null then
    update public.shipments set flow_version = v, flow_status = 'RUNNING', started_at = coalesce(started_at, now()), trigger_type = coalesce(trigger_type, 'FORM') where id = p_shipment;
    insert into public.shipment_steps(shipment_id, tenant_id, step_id, status)
    select p_shipment, sh.tenant_id, n.step_id, 'BLOCKED' from public.workflow_nodes n
    where n.template_id = sh.template_id and n.version = v and n.step_id is not null and exists (select 1 from public.steps s where s.id = n.step_id and s.is_active)
    on conflict (shipment_id, step_id) do nothing;
    perform public.fn_flow_log(p_shipment, null, 'RUN_STARTED', jsonb_build_object('version', v, 'trigger', coalesce(sh.trigger_type, 'FORM')));
    perform public.fn_flow_enter(p_shipment, st);
  else
    insert into public.shipment_steps(shipment_id, tenant_id, step_id, status)
    select p_shipment, sh.tenant_id, s.id, 'PENDING' from public.phases p join public.steps s on s.phase_id = p.id
    where p.template_id = sh.template_id and p.is_active and s.is_active
    on conflict (shipment_id, step_id) do nothing;
  end if;
end $function$;

-- such a step is not in the list of work any more, also when it was done
CREATE OR REPLACE FUNCTION public.fn_queue(p_user uuid DEFAULT NULL::uuid)
 RETURNS TABLE(shipment_step_id uuid, status text, due_at timestamp with time zone, started_at timestamp with time zone, completed_at timestamp with time zone, step_id uuid, step_name text, step_description text, phase_name text, process_name text, shipment_id uuid, shipment_reference text, customer_company_id uuid, customer_company text, department_id uuid, department_name text, record_count bigint, has_form boolean, function_id uuid, function_name text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare uid uuid := coalesce(p_user, public.fn_me()); v_tenant uuid := case when coalesce(p_user, public.fn_me()) = public.fn_me() then public.current_tenant_id() else (select tenant_id from public.users where id = p_user) end; v_off uuid[] := public.fn_modules_off_of(uid);
begin
  if p_user is not null and p_user <> public.fn_me() and not public.is_platform_admin() then
    raise exception 'Only platform admins can act as another user'; end if;
  return query
  select q.a1,q.a2,q.a3,q.a4,q.a5,q.a6,q.a7,q.a8,q.a9,q.a10,q.a11,q.a12,q.a13,q.a14,q.a15,q.a16,q.a17,q.a18,q.a19,q.a20 from (
    select ss.id, ss.status::text, ss.due_at, ss.started_at, ss.completed_at,
           st.id, st.name, st.description, ph.name, tp.name, sh.id, sh.reference, t.organization_id, t.legal_name_en, d.id, d.name,
           (select count(*) from public.form_records fr where fr.shipment_step_id = ss.id),
           exists (select 1 from public.step_form_fields f where f.step_id = st.id),
           sa.function_id, fx.name, ss.created_at
    from public.shipment_steps ss
    join public.steps st on st.id = ss.step_id and st.is_active
    join public.phases ph on ph.id = st.phase_id
    join public.templates tp on tp.id = ph.template_id
    join public.shipments sh on sh.id = ss.shipment_id and not sh.is_test and sh.module_id <> all(v_off)
    join core.organizations t on t.organization_id = ss.tenant_id
    join public.step_assignments sa on sa.step_id = st.id and sa.department_id is not null
    join public.departments d on d.id = sa.department_id
    left join public.functions fx on fx.id = sa.function_id
    join public.users u on u.id = uid and u.is_active
    where ss.status::text not in ('BLOCKED','SKIPPED') and ss.assigned_to is null
      and ((exists (select 1 from public.user_departments ud where ud.user_id = u.id and ud.department_id = d.id)
            and (sa.function_id is null or sa.function_id = any(u.function_ids)))
           or (u.portal_role in ('stakeholder_admin','logistics_manager') and d.organization_id = u.tenant_id))
    union all
    -- steps of a standard process, routed to the shipment company's department for the step's party
    select ss.id, ss.status::text, ss.due_at, ss.started_at, ss.completed_at,
           st.id, st.name, st.description, ph.name, tp.name, sh.id, sh.reference, t.organization_id, t.legal_name_en, coalesce(od.id, pd.id),
           coalesce(od.name, pd.name, 'Logistics Manager') ||
             case when od.id is null and st.sender_party::text in ('LSP','VND','CNE','EDF') then ' (for ' ||
               case st.sender_party::text when 'LSP' then coalesce(initcap(lower(st.lsp_role::text)), 'service provider') when 'VND' then 'supplier' when 'CNE' then 'consignee' else 'EDF' end || ')' else '' end,
           (select count(*) from public.form_records fr where fr.shipment_step_id = ss.id),
           exists (select 1 from public.step_form_fields f where f.step_id = st.id),
           null::uuid, null::text, ss.created_at
    from public.shipment_steps ss
    join public.steps st on st.id = ss.step_id and st.is_active
    join public.phases ph on ph.id = st.phase_id
    join public.templates tp on tp.id = ph.template_id
    join public.shipments sh on sh.id = ss.shipment_id and not sh.is_test and sh.module_id <> all(v_off)
    join core.organizations t on t.organization_id = ss.tenant_id
    left join public.departments pd on pd.id = public.fn_party_department(ss.tenant_id, st.sender_party::text)
    -- seen by the outside organization itself: its own department
    left join public.departments od on ss.tenant_id <> v_tenant and od.id = public.fn_outside_department(v_tenant, st.sender_party::text)
    where ss.status::text not in ('BLOCKED','SKIPPED') and (ss.assigned_to is null
        -- a person of the shipment's own organization follows the step up: the outside organization still has it
        or (ss.tenant_id <> v_tenant and exists (select 1 from public.users au where au.id = ss.assigned_to and au.tenant_id = ss.tenant_id)))
      and public.fn_step_routed_to(ss.id, uid)
    union all
    select ss.id, ss.status::text, ss.due_at, ss.started_at, ss.completed_at,
           st.id, st.name, st.description, ph.name, tp.name, sh.id, sh.reference, t.organization_id, t.legal_name_en, null::uuid, 'Assigned to me'::text,
           (select count(*) from public.form_records fr where fr.shipment_step_id = ss.id),
           exists (select 1 from public.step_form_fields f where f.step_id = st.id),
           null::uuid, null::text, ss.created_at
    from public.shipment_steps ss
    join public.steps st on st.id = ss.step_id and st.is_active
    join public.phases ph on ph.id = st.phase_id
    join public.templates tp on tp.id = ph.template_id
    join public.shipments sh on sh.id = ss.shipment_id and not sh.is_test and sh.module_id <> all(v_off)
    join core.organizations t on t.organization_id = ss.tenant_id
    where ss.assigned_to = uid and ss.status::text not in ('BLOCKED','SKIPPED')
  ) q(a1,a2,a3,a4,a5,a6,a7,a8,a9,a10,a11,a12,a13,a14,a15,a16,a17,a18,a19,a20,created)
  order by (q.a2 = 'COMPLETED'), q.a3 nulls last, q.created;
end $function$;

-- the organizations on a shipment see the departure and the arrival of THE JOURNEY
CREATE OR REPLACE FUNCTION public.fn_shipment_shared(p_shipment uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_root uuid := public.fn_ship_root(p_shipment); r jsonb;
begin
  if not public.fn_is_shipment_party(v_root) then raise exception 'Not a party to this shipment'; end if;
  select jsonb_build_object(
    'root', s.id, 'reference', s.reference, 'description', s.description, 'status', s.status,
    'owner_id', s.tenant_id, 'owner_name', oc.legal_name_en,
    'port_of_loading', s.port_of_loading, 'port_of_discharge', s.port_of_discharge, 'incoterm', s.incoterm,
    'due_at', s.due_at, 'created_at', s.created_at,
    'my_company', public.current_tenant_id(),
    'my_run', (select sp.run_id from shipment_parties sp where sp.shipment_id = s.id and sp.organization_id = public.current_tenant_id()),
    'parties', coalesce((select jsonb_agg(jsonb_build_object('organization_id', sp.organization_id, 'name', c.legal_name_en, 'role', sp.role,
                                                            'run_id', sp.run_id, 'run_status', rs.status) order by (sp.role = 'owner') desc, c.legal_name_en)
                         from shipment_parties sp join core.organizations c on c.organization_id = sp.organization_id left join shipments rs on rs.id = sp.run_id
                        where sp.shipment_id = s.id), '[]'::jsonb),
    'milestones', coalesce((select jsonb_agg(jsonb_build_object('step', st.name, 'company', c.legal_name_en, 'status', ss.status,
                                                               'started_at', ss.started_at, 'completed_at', ss.completed_at, 'due_at', ss.due_at)
                                             order by coalesce(ss.completed_at, ss.started_at, ss.due_at, 'infinity'::timestamptz), c.legal_name_en, st.position)
                            from shipment_parties sp
                            join shipment_steps ss on ss.shipment_id = sp.run_id
                            join steps st on st.id = ss.step_id and st.is_milestone and st.is_active
                            join core.organizations c on c.organization_id = sp.organization_id
                           where sp.shipment_id = s.id), '[]'::jsonb)
      || coalesce((select jsonb_agg(jsonb_build_object('step', case x.event_code when 'DEPARTURE' then 'Departure' else 'Arrival' end, 'company', oc.legal_name_en, 'status', case when x.actual_at is null then 'PENDING' else 'COMPLETED' end,
                                                      'started_at', null, 'completed_at', x.actual_at, 'due_at', x.planned_at) order by x.event_code desc)
                   from ops.milestone x where x.shipment_id = s.id and x.event_code in ('DEPARTURE', 'ARRIVAL') and coalesce(x.actual_at, x.planned_at) is not null), '[]'::jsonb))
  into r
  from shipments s join core.organizations oc on oc.organization_id = s.tenant_id
  where s.id = v_root;
  return r;
end $function$;

-- Shipments that wait at such a step go on. What was filled in before stays (public.form_records and the fields it was copied to).
create function ops.fn_pass_retired_steps() returns integer language plpgsql security definer set search_path to '' as $$
declare r record; n integer := 0;
begin
  for r in select ss.id, ss.shipment_id, w.id as node from public.shipment_steps ss join public.steps st on st.id = ss.step_id and not st.is_active join public.shipments s on s.id = ss.shipment_id
      left join public.workflow_nodes w on w.step_id = ss.step_id and w.version = s.flow_version and exists (select 1 from public.shipment_flow f where f.shipment_id = s.id and f.node_id = w.id and f.status = 'ACTIVE')
    where ss.status not in ('COMPLETED', 'SKIPPED') order by ss.shipment_id loop
    update public.shipment_steps x set status = 'SKIPPED', due_at = null where x.id = r.id;
    if r.node is not null then perform public.fn_flow_finish(r.shipment_id, r.node, null); end if;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function ops.fn_pass_retired_steps() from public, anon, authenticated;

CREATE OR REPLACE FUNCTION core.fn_demo_put_back(p_by uuid, p_automatic boolean)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare n integer; v_id bigint;
begin
  insert into core.demo_reset (by_user, changes, automatic) values (p_by, 0, p_automatic) returning id into v_id;
  n := core.fn_demo_undo(v_id);
  -- a step that was taken out of the processes since then does not come back
  perform ops.fn_pass_retired_steps();
  update core.demo_reset set changes = n where id = v_id;
  delete from core.demo_copy c where c.reset_id not in (select x.reset_id from core.demo_copy x group by x.reset_id order by x.reset_id desc limit 5);
  return n;
end $function$;

do $do$
declare byk constant uuid := 'a1000000-0000-0000-0000-000000000001'; a record; v_next integer;
begin
  if not exists (select 1 from public.templates where tenant_id = byk and is_default and name = 'Import process') then return; end if; -- an empty database
  perform set_config('app.flow_bulk', '1', true);
  update public.steps s set is_active = false
    from public.phases p join public.templates t on t.id = p.template_id
   where p.id = s.phase_id and t.tenant_id = byk and t.is_default and (t.name, s.name) in (('Import process', 'Purchase order'), ('Import process', 'On the way'), ('Export process', 'Sales order'), ('Export process', 'Loading and departure'),
     ('Local purchase process', 'Purchase order'), ('Local sale process', 'Sales order'));
  update public.phases p set is_active = false from public.templates t where t.id = p.template_id and t.tenant_id = byk and t.is_default and not exists (select 1 from public.steps s where s.phase_id = p.id and s.is_active);

  for a in select t.id, t.flow_version, v.about from public.templates t join (values
      ('Import process', 'Five simple steps from the order confirmation to the closed file'), ('Export process', 'Five simple steps from the packing list to the payment'),
      ('Local purchase process', 'Three simple steps: confirmation, goods received, payment'), ('Local sale process', 'Three simple steps: delivery, receipt, payment')) v (name, about) on v.name = t.name
    where t.tenant_id = byk and t.is_default loop
    -- the drawing: the boxes go, the arrows around them join up
    delete from public.workflow_nodes n using public.steps s where s.id = n.step_id and not s.is_active and n.template_id = a.id and n.version = 0;
    v_next := a.flow_version + 1;
    create temp table m_new on commit drop as select n.id as old, gen_random_uuid() as new from public.workflow_nodes n where n.template_id = a.id and n.version = 0;
    insert into public.workflow_nodes (id, template_id, tenant_id, kind, label, step_id, config, pos_x, pos_y, version)
      select m.new, n.template_id, n.tenant_id, n.kind, n.label, n.step_id, n.config, n.pos_x, n.pos_y, v_next from public.workflow_nodes n join m_new m on m.old = n.id;
    insert into public.workflow_edges (template_id, from_node, to_node, branch, config, version)
      select e.template_id, x.new, z.new, e.branch, e.config, v_next from public.workflow_edges e join m_new x on x.old = e.from_node join m_new z on z.old = e.to_node where e.template_id = a.id and e.version = 0;
    drop table m_new;
    insert into public.workflow_publishes (template_id, version) values (a.id, v_next);
    update public.templates set description = a.about, flow_version = v_next, flow_published_at = now(), flow_dirty = false where id = a.id;
  end loop;
  perform ops.fn_pass_retired_steps();
  perform set_config('app.flow_bulk', '', true);
end $do$;

insert into public.name_translations as n (en, ar, tr, fr, es, zh_cn, de, hi, pt, ja, ru, ko, source, kind)
select v.*, 'dictionary', 'name' from (values
('Five simple steps from the order confirmation to the closed file', 'خمس خطوات بسيطة من تأكيد الطلب إلى إغلاق الملف', 'Sipariş onayından dosyanın kapanmasına kadar beş basit adım', 'Cinq étapes simples, de la confirmation de commande à la clôture du dossier', 'Cinco pasos sencillos, desde la confirmación del pedido hasta el cierre del expediente', '从订单确认到结案的五个简单步骤', 'Fünf einfache Schritte von der Auftragsbestätigung bis zur abgeschlossenen Akte', 'ऑर्डर की पुष्टि से फ़ाइल बंद होने तक पाँच सरल चरण', 'Cinco etapas simples, da confirmação do pedido ao encerramento do processo', '注文確認からファイルの完了までの5つの簡単なステップ', 'Пять простых шагов от подтверждения заказа до закрытия дела', '주문 확인부터 파일 종료까지 다섯 가지 간단한 단계'),
('Five simple steps from the packing list to the payment', 'خمس خطوات بسيطة من قائمة التعبئة إلى السداد', 'Çeki listesinden ödemeye kadar beş basit adım', 'Cinq étapes simples, de la liste de colisage au paiement', 'Cinco pasos sencillos, desde la lista de empaque hasta el pago', '从装箱单到付款的五个简单步骤', 'Fünf einfache Schritte von der Packliste bis zur Zahlung', 'पैकिंग सूची से भुगतान तक पाँच सरल चरण', 'Cinco etapas simples, da lista de embalagem ao pagamento', 'パッキングリストから支払いまでの5つの簡単なステップ', 'Пять простых шагов от упаковочного листа до оплаты', '포장 명세서부터 결제까지 다섯 가지 간단한 단계'),
('Three simple steps: confirmation, goods received, payment', 'ثلاث خطوات بسيطة: التأكيد، استلام البضاعة، السداد', 'Üç basit adım: onay, mal kabulü, ödeme', 'Trois étapes simples : confirmation, réception, paiement', 'Tres pasos sencillos: confirmación, recepción, pago', '三个简单步骤：确认、收货、付款', 'Drei einfache Schritte: Bestätigung, Wareneingang, Zahlung', 'तीन सरल चरण: पुष्टि, माल प्राप्ति, भुगतान', 'Três etapas simples: confirmação, recebimento, pagamento', '3つの簡単なステップ：確認、入荷、支払い', 'Три простых шага: подтверждение, приёмка, оплата', '세 가지 간단한 단계: 확인, 입고, 결제'),
('Three simple steps: delivery, receipt, payment', 'ثلاث خطوات بسيطة: التسليم، الاستلام، السداد', 'Üç basit adım: teslimat, teslim alma, ödeme', 'Trois étapes simples : livraison, réception, paiement', 'Tres pasos sencillos: entrega, recepción, pago', '三个简单步骤：交付、签收、付款', 'Drei einfache Schritte: Lieferung, Empfang, Zahlung', 'तीन सरल चरण: डिलीवरी, प्राप्ति, भुगतान', 'Três etapas simples: entrega, recebimento, pagamento', '3つの簡単なステップ：納品、受領、支払い', 'Три простых шага: доставка, получение, оплата', '세 가지 간단한 단계: 배송, 수령, 결제')
) v (en, ar, tr, fr, es, zh_cn, de, hi, pt, ja, ru, ko)
where not exists (select 1 from public.name_translations x where lower(x.en) = lower(v.en));

select public.fn_app_change_note('Shipments', 'STEP 4, THE JOURNEY: on a shipment the Logistics team requests a booking from the service provider, with the details (carrier, vessel, voyage or flight, cut-offs, ETD and ETA) or blank. The service provider confirms or fills them in under MY PORTAL, page /portal/bookings, and gets an e-mail. The route comes from THE MOVEMENT. The steps Purchase order, Sales order, On the way and Loading and departure are taken out of the four recommended processes, for new and running shipments; what was filled in before stays.');
