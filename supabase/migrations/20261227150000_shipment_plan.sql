-- Step 2 of the four shipment processes, THE PLAN (owner, 27 December 2026; docs/adr/0037): the Logistics team looks at the Incoterm and plans how the
-- goods move. FIN and FOU: mode of transport, origin facility (OFC), port of loading (POL), port of discharge (POD), port of filing (POF) and destination
-- facility (DFC). LIN and LOU: mode of transport, OFC and DFC. A route that was saved for the vendor or customer fills the boxes.
set local lock_timeout = '3s';

create table ops.party_route (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  party_organization_id uuid not null references core.organizations (organization_id) on delete cascade,
  module_code text not null check (module_code in ('FIN', 'FOU', 'LIN', 'LOU')),
  incoterm text references md.inc (inc_code) on update cascade,
  mot_code text not null,
  origin_site uuid references core.org_locations (site_id) on delete set null,
  loading_place text,
  discharge_place text,
  filing_place text,
  destination_site uuid references core.org_locations (site_id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.users (id) on delete set null,
  -- one route for each way to ship with this organization: its terms and its mode of transport
  constraint party_route_one unique nulls not distinct (tenant_id, party_organization_id, module_code, incoterm, mot_code)
);
comment on table ops.party_route is '[Usual routes|Shipments|id|incoterm,mot_code,loading_place,discharge_place] The usual route of a vendor or customer, by kind of shipment, Incoterm and mode of transport; it fills THE PLAN of a new shipment';
create index ix_party_route_party on ops.party_route (party_organization_id);
create index ix_party_route_incoterm on ops.party_route (incoterm);
create index ix_party_route_origin on ops.party_route (origin_site);
create index ix_party_route_destination on ops.party_route (destination_site);
create index ix_party_route_updated_by on ops.party_route (updated_by);

create table ops.shipment_plan (
  shipment_id uuid primary key references public.shipments (id) on delete cascade,
  tenant_id uuid not null references core.organizations (organization_id),
  origin_site uuid references core.org_locations (site_id) on delete set null,
  filing_place text,
  destination_site uuid references core.org_locations (site_id) on delete set null,
  planned_at timestamptz not null default now(),
  planned_by uuid references public.users (id) on delete set null
);
comment on table ops.shipment_plan is '[Shipment plans|Shipments|shipment_id|filing_place,planned_at] THE PLAN of a shipment: its facilities and the port of filing. Mode of transport, port of loading and port of discharge stay in public.shipments';
create index ix_shipment_plan_tenant on ops.shipment_plan (tenant_id);
create index ix_shipment_plan_origin on ops.shipment_plan (origin_site);
create index ix_shipment_plan_destination on ops.shipment_plan (destination_site);
create index ix_shipment_plan_planned_by on ops.shipment_plan (planned_by);

do $$ declare v_table text; begin
  foreach v_table in array array['party_route', 'shipment_plan'] loop
    execute format('alter table ops.%I enable row level security', v_table);
    -- written only by public.fn_shipment_plan_save
    execute format('revoke all on ops.%I from public, anon, authenticated', v_table);
    execute format('grant select on ops.%I to authenticated', v_table);
    execute format('grant all on ops.%I to service_role', v_table);
    execute format('create policy tenant_read on ops.%I for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), ''{}''::uuid[])))', v_table);
    execute format('create policy "work: read" on ops.%I as restrictive for select to authenticated using ((select public.fn_has_work()))', v_table);
  end loop;
end $$;
create trigger zz_audit after insert or delete or update on ops.party_route for each row execute function audit.fn_log('updated_at');
create trigger zz_audit after insert or delete or update on ops.shipment_plan for each row execute function audit.fn_log();

create function public.fn_can_plan_shipments() returns boolean
language sql stable security definer set search_path to '' as $$
  select public.fn_is_manager() or public.fn_in_department('Logistics')
$$;
comment on function public.fn_can_plan_shipments() is 'The Logistics team and the managers plan the shipments (THE PLAN)';
revoke all on function public.fn_can_plan_shipments() from public, anon;
grant execute on function public.fn_can_plan_shipments() to authenticated, service_role;

-- the facilities of one side of a shipment: the goods leave the vendor or arrive at the customer, the other side is the organization itself
create function ops.fn_plan_sites(p_org uuid) returns table (id uuid, name text, kind text, place text)
language sql stable security definer set search_path to '' as $$
  select l.site_id, coalesce(nullif(l.name_en, ''), l.name_ar), l.site_type, nullif(concat_ws(', ', coalesce(nullif(l.city_name, ''), nullif(l.governorate, '')), l.country_code), '')
  from core.org_locations l join core.organizations o on o.org_uid = l.org_uid where o.organization_id = p_org and l.is_active
$$;
comment on function ops.fn_plan_sites(uuid) is 'The facilities in use of an organization, for THE PLAN of a shipment';
revoke all on function ops.fn_plan_sites(uuid) from public, anon, authenticated;

create function public.fn_shipment_plan(p_shipment uuid) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare s public.shipments; v_module text; v_in boolean; v_from uuid; v_to uuid; v_plan ops.shipment_plan;
begin
  select * into s from public.shipments x where x.id = p_shipment;
  if s.id is null or not (public.is_platform_admin() or s.tenant_id = public.current_tenant_id() or s.tenant_id = any (coalesce(public.fn_director_companies(), '{}'))) or public.fn_shipment_module_off(p_shipment) or not public.fn_has_work() then return null; end if;
  v_module := (select m.code::text from public.modules m where m.id = s.module_id);
  if ops.fn_flow_modes(v_module) is null then return null; end if;
  v_in := v_module in ('FIN', 'LIN');
  v_from := case when v_in then s.counterparty_id else s.tenant_id end;
  v_to := case when v_in then s.tenant_id else s.counterparty_id end;
  select * into v_plan from ops.shipment_plan x where x.shipment_id = p_shipment;
  return jsonb_build_object('module', v_module, 'abroad', v_module in ('FIN', 'FOU'), 'inbound', v_in,
    'may', public.fn_can_plan_shipments() and (public.is_platform_admin() or s.tenant_id = public.current_tenant_id()) and s.status not in ('COMPLETED', 'CANCELLED'),
    'planned_at', v_plan.planned_at, 'planned_by', (select u.full_name from public.users u where u.id = v_plan.planned_by),
    -- who arranges what: S = the seller, B = the buyer
    'incoterm', (select jsonb_build_object('code', i.inc_code, 'name', i.inc_name, 'pre', i.pre_carriage, 'main', i.main_carriage, 'on', i.on_carriage, 'export', i.export_customs, 'import', i.import_customs)
      from md.inc i where i.inc_code = s.incoterm limit 1),
    'mot', s.mot_code, 'origin', v_plan.origin_site, 'pol', s.port_of_loading, 'pod', s.port_of_discharge, 'pof', v_plan.filing_place, 'destination', v_plan.destination_site,
    'from', (select coalesce(o.legal_name_en, o.legal_name_ar) from core.organizations o where o.organization_id = v_from),
    'to', (select coalesce(o.legal_name_en, o.legal_name_ar) from core.organizations o where o.organization_id = v_to),
    'origins', coalesce((select jsonb_agg(to_jsonb(x) order by lower(x.name), x.id) from ops.fn_plan_sites(v_from) x), '[]'),
    'destinations', coalesce((select jsonb_agg(to_jsonb(x) order by lower(x.name), x.id) from ops.fn_plan_sites(v_to) x), '[]'),
    'routes', coalesce((select jsonb_agg(jsonb_build_object('incoterm', r.incoterm, 'mot', r.mot_code, 'origin', r.origin_site, 'pol', r.loading_place, 'pod', r.discharge_place, 'pof', r.filing_place, 'destination', r.destination_site)
        order by (r.incoterm is not distinct from s.incoterm) desc, (r.mot_code is not distinct from s.mot_code) desc, r.updated_at desc)
      from ops.party_route r where r.tenant_id = s.tenant_id and r.party_organization_id = s.counterparty_id and r.module_code = v_module), '[]'));
end $$;
comment on function public.fn_shipment_plan(uuid) is 'THE PLAN of a shipment: Incoterm, route, the facilities to choose from and the saved routes of its vendor or customer';
revoke all on function public.fn_shipment_plan(uuid) from public, anon;
grant execute on function public.fn_shipment_plan(uuid) to authenticated, service_role;

create function public.fn_shipment_plan_save(p_shipment uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare
  s public.shipments; v_module text; v_in boolean; v_abroad boolean; v_why text;
  v_mot text := nullif(upper(trim(p ->> 'mot')), ''); v_origin uuid := nullif(p ->> 'origin', '')::uuid; v_dest uuid := nullif(p ->> 'destination', '')::uuid;
  v_pol text := nullif(upper(trim(p ->> 'pol')), ''); v_pod text := nullif(upper(trim(p ->> 'pod')), ''); v_pof text := nullif(upper(trim(p ->> 'pof')), '');
begin
  select * into s from public.shipments x where x.id = p_shipment and (public.is_platform_admin() or x.tenant_id = public.current_tenant_id()) for update;
  if s.id is null then raise exception 'Shipment not found'; end if;
  if public.fn_shipment_module_off(p_shipment) then raise exception 'This module is switched off for you. Your Logistics Manager can switch it on.'; end if;
  if not public.fn_can_plan_shipments() then raise exception 'Only the Logistics team can plan a shipment' using errcode = '42501'; end if;
  if s.status in ('COMPLETED', 'CANCELLED') then raise exception 'This shipment is closed, its plan stays as it is' using errcode = 'BKORD'; end if;
  v_module := (select m.code::text from public.modules m where m.id = s.module_id);
  v_in := v_module in ('FIN', 'LIN'); v_abroad := v_module in ('FIN', 'FOU');
  if v_mot is null then raise exception 'Choose the mode of transport' using errcode = 'BKORD'; end if;
  if v_mot <> all (coalesce(ops.fn_flow_modes(v_module), '{}')) then raise exception 'This mode of transport does not fit this kind of shipment' using errcode = 'BKORD'; end if;
  if v_origin is null then raise exception 'Choose the origin facility' using errcode = 'BKORD'; end if;
  if v_dest is null then raise exception 'Choose the destination facility' using errcode = 'BKORD'; end if;
  if not exists (select 1 from ops.fn_plan_sites(case when v_in then s.counterparty_id else s.tenant_id end) x where x.id = v_origin)
    or not exists (select 1 from ops.fn_plan_sites(case when v_in then s.tenant_id else s.counterparty_id end) x where x.id = v_dest) then
    raise exception 'Choose a facility from the list' using errcode = 'BKORD';
  end if;
  if v_abroad then
    if v_pol is null then raise exception 'Choose the port of loading' using errcode = 'BKORD'; end if;
    if v_pod is null then raise exception 'Choose the port of discharge' using errcode = 'BKORD'; end if;
    if v_pof is null then raise exception 'Choose the port of filing' using errcode = 'BKORD'; end if;
    if v_pol = v_pod then raise exception 'The port of loading and the port of discharge are the same' using errcode = 'BKORD'; end if;
    v_why := cst.fn_place_refused(s.tenant_id, v_pof, case when v_in then 'POF_IMPORT' else 'POF_EXPORT' end, current_date);
    -- a place nobody has confirmed yet may be planned: the declaration asks again
    if v_why <> 'NOT_CONFIRMED' then raise exception 'No declaration can be filed at this place' using errcode = 'BKORD'; end if;
  elsif num_nonnulls(v_pol, v_pod, v_pof) > 0 then raise exception 'LIN and LOU shipments have no ports' using errcode = 'BKORD';
  end if;
  -- the number of the shipment gets its mode of transport when this is the first one (ops.fn_shipment_mot_told)
  insert into ops.leg (shipment_id, tenant_id, seq, mode) values (p_shipment, s.tenant_id, 1, v_mot) on conflict (shipment_id, seq) do update set mode = excluded.mode, load_type = excluded.load_type where s.mot_code is distinct from v_mot;
  update public.shipments x set mot_code = v_mot, port_of_loading = case when v_abroad then v_pol else x.port_of_loading end, port_of_discharge = case when v_abroad then v_pod else x.port_of_discharge end where x.id = p_shipment;
  if v_abroad then
    update ops.leg x set from_code = v_pol where x.shipment_id = p_shipment and x.seq = 1;
    update ops.leg x set to_code = v_pod where x.shipment_id = p_shipment and x.seq = (select max(y.seq) from ops.leg y where y.shipment_id = p_shipment);
  end if;
  insert into ops.shipment_plan as x (shipment_id, tenant_id, origin_site, filing_place, destination_site, planned_by) values (p_shipment, s.tenant_id, v_origin, v_pof, v_dest, auth.uid())
    on conflict (shipment_id) do update set origin_site = excluded.origin_site, filing_place = excluded.filing_place, destination_site = excluded.destination_site, planned_at = now(), planned_by = excluded.planned_by;
  if coalesce((p ->> 'keep')::boolean, false) and s.counterparty_id is not null then
    insert into ops.party_route (tenant_id, party_organization_id, module_code, incoterm, mot_code, origin_site, loading_place, discharge_place, filing_place, destination_site, updated_by)
      values (s.tenant_id, s.counterparty_id, v_module, s.incoterm, v_mot, v_origin, v_pol, v_pod, v_pof, v_dest, auth.uid())
      on conflict on constraint party_route_one do update set origin_site = excluded.origin_site, loading_place = excluded.loading_place, discharge_place = excluded.discharge_place,
        filing_place = excluded.filing_place, destination_site = excluded.destination_site, updated_at = now(), updated_by = excluded.updated_by;
  end if;
  return public.fn_shipment_plan(p_shipment);
end $$;
comment on function public.fn_shipment_plan_save(uuid, jsonb) is 'The Logistics team saves THE PLAN of a shipment, and as the usual route of its vendor or customer when asked';
revoke all on function public.fn_shipment_plan_save(uuid, jsonb) from public, anon;
grant execute on function public.fn_shipment_plan_save(uuid, jsonb) to authenticated, service_role;

-- the places for one purpose, read by the customs pages (public.fn_cst_places) and by THE PLAN of a shipment (public.fn_shipment_filing_places)
create function cst.fn_place_list(p_tenant uuid, p_role text, p_q text, p_mode text, p_limit integer) returns jsonb
language sql stable security definer set search_path to '' as $$
  select coalesce((select jsonb_agg(to_jsonb(r) - 'ord' - 'listed' - 'proven' order by r.ord) from (
    select x.*, coalesce(x.listed, x.proven) as confirmed, row_number() over (order by x.own desc, (x.code = upper(trim(p_q))) desc, (coalesce(x.listed, x.proven) is true) desc, (x.name ilike trim(p_q) || '%') desc, x.name) as ord from (
      select u.unl_code as code, u.unl_name as name, u.name_ar, u.cnt_code as country, u.cnt_name as country_name, u.sub_name as region, u.iata, u.transport_modes as modes,
        coalesce(s.office_code, u.customs_office_code) as office_code, s.own_code, u.customs_office_type as office_type,
        coalesce(case p_role when 'POL' then s.for_loading when 'POD' then s.for_discharge else s.for_filing end, false) as own,
        case p_role when 'POL' then u.loading when 'POD' then u.discharge when 'POF_IMPORT' then u.import_filing else u.export_filing end as listed,
        nullif(s.proof_ref is not null and case p_role when 'POL' then s.for_loading when 'POD' then s.for_discharge else s.for_filing end, false) as proven
      from (select trim(coalesce(p_q, '')) as q, case upper(p_mode) when 'SEA' then 'Sea|waterway' when 'AIR' then 'Air' when 'LAND' then 'Road|Rail' end as mode) m
      cross join md.unl u left join cst.place_setting s on s.place_code = u.unl_code and s.tenant_id = p_tenant
      where coalesce(u.active, true) and (u.valid_to is null or u.valid_to >= current_date)
        and (m.mode is null or u.transport_modes is null or u.transport_modes ~* m.mode)
        and case when length(m.q) < 2 then s.place_code is not null
          else u.unl_code like upper(m.q) || '%' or u.unl_name ilike '%' || m.q || '%' or u.name_ar ilike '%' || m.q || '%' or u.cnt_name ilike m.q || '%' or u.sub_name ilike m.q || '%'
            or u.airports ilike '%' || m.q || '%' or u.iata = upper(m.q) or u.customs_office_code ilike m.q || '%' or s.office_code ilike m.q || '%' or s.own_code ilike m.q || '%' end) x
    -- a country whose customs offices are known offers those for filing; elsewhere every port, airport, dry port and border crossing stays possible
    where x.own and x.listed is not false or x.listed or x.listed is null and case when p_role in ('POL', 'POD') then x.modes is not null
      else exists (select 1 from md.unl o where o.unl_code = x.code and (o.customs_office or (not exists (select 1 from md.unl k where k.cnt_code = o.cnt_code and k.customs_office)
        and (o.seaport or o.airport or o.dryport or o.cross_border)))) end
    order by ord limit least(greatest(coalesce(p_limit, 20), 1), 50)) r), '[]')
$$;
comment on function cst.fn_place_list(uuid, text, text, text, integer) is 'Places for filing, loading or discharge, those of the organization first';
revoke all on function cst.fn_place_list(uuid, text, text, text, integer) from public, anon, authenticated;

create or replace function public.fn_cst_places(p_role text, p_q text default ''::text, p_mode text default null::text, p_limit integer default 20) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  perform public.fn_need_module('CST');
  if p_role is null or p_role not in ('POF_IMPORT', 'POF_EXPORT', 'POL', 'POD') then raise exception 'Choose what the place is for'; end if;
  return cst.fn_place_list(public.current_tenant_id(), p_role, p_q, p_mode, p_limit);
end $$;

create function public.fn_shipment_filing_places(p_shipment uuid, p_q text default '', p_limit integer default 20) returns jsonb
language sql stable security definer set search_path to '' as $$
  -- nothing for a shipment that this person cannot open, or that has no ports
  select case when (x.plan ->> 'abroad')::boolean then cst.fn_place_list((select s.tenant_id from public.shipments s where s.id = p_shipment), case when (x.plan ->> 'inbound')::boolean then 'POF_IMPORT' else 'POF_EXPORT' end, p_q, null, p_limit)
    else '[]' end from (select public.fn_shipment_plan(p_shipment) as plan) x
$$;
comment on function public.fn_shipment_filing_places(uuid, text, integer) is 'The places where the declaration of a shipment can be filed';
revoke all on function public.fn_shipment_filing_places(uuid, text, integer) from public, anon;
grant execute on function public.fn_shipment_filing_places(uuid, text, integer) to authenticated, service_role;

-- a message that names the shipment as it was called before its mode of transport was planned (NIL-FIN-0001) still finds it (NIL-FIN-FCL-0001)
create or replace function public.fn_wa_match_shipment(p_company uuid, p_text text) returns uuid
language sql stable security definer set search_path to 'public' as $$
  select sh.id from public.shipments sh
  where sh.tenant_id = p_company and coalesce(sh.is_test, false) = false and sh.reference is not null and length(sh.reference) >= 3
    and (position(upper(sh.reference) in upper(coalesce(p_text,''))) > 0
      or position(upper(regexp_replace(sh.reference, '^([A-Z0-9]{3}-(?:FIN|FOU|LIN|LOU)-)[A-Z][A-Z0-9]{2}-([0-9]{4,9})$', '\1\2')) in upper(coalesce(p_text,''))) > 0)
  order by length(sh.reference) desc, sh.created_at desc limit 1
$$;

select public.fn_app_change_note('Shipments', 'Step 2 of every shipment process is THE PLAN on the page of the shipment: the Logistics team sees who arranges what by the Incoterm and chooses the mode of transport, the origin facility (OFC) and the destination facility (DFC); for imports and exports also the port of loading (POL), port of discharge (POD) and port of filing (POF). The route can be saved for the vendor or customer and fills the next plan.');
