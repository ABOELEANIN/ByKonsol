-- The usual routes of a vendor or customer are set beforehand in its own record (owner, 27 December 2026; docs/adr/0037): mode of transport, facilities and ports
-- for each kind of shipment and Incoterm. THE PLAN of a new shipment starts from them. Imports and exports have a port of
-- transit (POT) too, between POL and POD: on a shipment it is the first port in between of its journey (ops.leg).
set local lock_timeout = '3s';

alter table ops.party_route add column transit_place text;

-- one check for both ways a route is written: with THE PLAN of a shipment, and in the record of the vendor or customer. A box that is still empty is not refused here.
create function ops.fn_route_check(p_tenant uuid, p_party uuid, p_module text, p_mot text, p_origin uuid, p_pol text, p_pot text, p_pod text, p_pof text, p_destination uuid) returns void
language plpgsql stable security definer set search_path to '' as $$
declare v_in boolean := p_module in ('FIN', 'LIN'); v_from uuid := case when v_in then p_party else p_tenant end; v_to uuid := case when v_in then p_tenant else p_party end;
begin
  if p_mot <> all (coalesce(ops.fn_flow_modes(p_module), '{}')) then raise exception 'This mode of transport does not fit this kind of shipment' using errcode = 'BKORD'; end if;
  if p_origin is not null and not exists (select 1 from ops.fn_plan_sites(v_from) x where x.id = p_origin)
    or p_destination is not null and not exists (select 1 from ops.fn_plan_sites(v_to) x where x.id = p_destination) then
    raise exception 'Choose a facility from the list' using errcode = 'BKORD';
  end if;
  if p_module in ('LIN', 'LOU') then
    if num_nonnulls(p_pol, p_pot, p_pod, p_pof) > 0 then raise exception 'LIN and LOU shipments have no ports' using errcode = 'BKORD'; end if;
    return;
  end if;
  if p_pol = p_pod then raise exception 'The port of loading and the port of discharge are the same' using errcode = 'BKORD'; end if;
  if p_pot in (p_pol, p_pod) then raise exception 'The port of transit is another port than those of loading and discharge' using errcode = 'BKORD'; end if;
  if exists (select 1 from unnest(array[p_pol, p_pot, p_pod]) c where c is not null and not exists (select 1 from md.unl u where u.unl_code = c)) then
    raise exception 'Choose a port from the list' using errcode = 'BKORD';
  end if;
  -- a place nobody has confirmed yet may be planned: the declaration asks again
  if p_pof is not null and cst.fn_place_refused(p_tenant, p_pof, case when v_in then 'POF_IMPORT' else 'POF_EXPORT' end, current_date) <> 'NOT_CONFIRMED' then
    raise exception 'No declaration can be filed at this place' using errcode = 'BKORD';
  end if;
end $$;
comment on function ops.fn_route_check(uuid, uuid, text, text, uuid, text, text, text, text, uuid) is 'Refuses a route that does not fit the kind of shipment, the two organizations or the place of filing';
revoke all on function ops.fn_route_check(uuid, uuid, text, text, uuid, text, text, text, text, uuid) from public, anon, authenticated;

create or replace function public.fn_shipment_plan(p_shipment uuid) returns jsonb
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
    'mot', s.mot_code, 'origin', v_plan.origin_site, 'pol', s.port_of_loading, 'pot', case when v_module in ('FIN', 'FOU') then (select l.from_code from ops.leg l where l.shipment_id = p_shipment and l.seq = 2) end, 'pod', s.port_of_discharge, 'pof', v_plan.filing_place, 'destination', v_plan.destination_site,
    'from', (select coalesce(o.legal_name_en, o.legal_name_ar) from core.organizations o where o.organization_id = v_from),
    'to', (select coalesce(o.legal_name_en, o.legal_name_ar) from core.organizations o where o.organization_id = v_to),
    'origins', coalesce((select jsonb_agg(to_jsonb(x) order by lower(x.name), x.id) from ops.fn_plan_sites(v_from) x), '[]'),
    'destinations', coalesce((select jsonb_agg(to_jsonb(x) order by lower(x.name), x.id) from ops.fn_plan_sites(v_to) x), '[]'),
    'routes', coalesce((select jsonb_agg(jsonb_build_object('incoterm', r.incoterm, 'mot', r.mot_code, 'origin', r.origin_site, 'pol', r.loading_place, 'pot', r.transit_place, 'pod', r.discharge_place, 'pof', r.filing_place, 'destination', r.destination_site)
        order by (r.incoterm is not distinct from s.incoterm) desc, (r.mot_code is not distinct from s.mot_code) desc, r.updated_at desc)
      from ops.party_route r where r.tenant_id = s.tenant_id and r.party_organization_id = s.counterparty_id and r.module_code = v_module), '[]'));
end $$;
create or replace function public.fn_shipment_plan_save(p_shipment uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare
  s public.shipments; v_module text; v_abroad boolean; v_via text[]; v_stops text[];
  v_mot text := nullif(upper(trim(p ->> 'mot')), ''); v_origin uuid := nullif(p ->> 'origin', '')::uuid; v_dest uuid := nullif(p ->> 'destination', '')::uuid;
  v_pol text := nullif(upper(trim(p ->> 'pol')), ''); v_pot text := nullif(upper(trim(p ->> 'pot')), ''); v_pod text := nullif(upper(trim(p ->> 'pod')), ''); v_pof text := nullif(upper(trim(p ->> 'pof')), '');
begin
  select * into s from public.shipments x where x.id = p_shipment and (public.is_platform_admin() or x.tenant_id = public.current_tenant_id()) for update;
  if s.id is null then raise exception 'Shipment not found'; end if;
  if public.fn_shipment_module_off(p_shipment) then raise exception 'This module is switched off for you. Your Logistics Manager can switch it on.'; end if;
  if not public.fn_can_plan_shipments() then raise exception 'Only the Logistics team can plan a shipment' using errcode = '42501'; end if;
  if s.status in ('COMPLETED', 'CANCELLED') then raise exception 'This shipment is closed, its plan stays as it is' using errcode = 'BKORD'; end if;
  v_module := (select m.code::text from public.modules m where m.id = s.module_id);
  v_abroad := v_module in ('FIN', 'FOU');
  if v_mot is null then raise exception 'Choose the mode of transport' using errcode = 'BKORD'; end if;
  if v_origin is null then raise exception 'Choose the origin facility' using errcode = 'BKORD'; end if;
  if v_dest is null then raise exception 'Choose the destination facility' using errcode = 'BKORD'; end if;
  if v_abroad then
    if v_pol is null then raise exception 'Choose the port of loading' using errcode = 'BKORD'; end if;
    if v_pod is null then raise exception 'Choose the port of discharge' using errcode = 'BKORD'; end if;
    if v_pof is null then raise exception 'Choose the port of filing' using errcode = 'BKORD'; end if;
  end if;
  perform ops.fn_route_check(s.tenant_id, s.counterparty_id, v_module, v_mot, v_origin, v_pol, v_pot, v_pod, v_pof, v_dest);
  -- the number of the shipment gets its mode of transport when this is the first one (ops.fn_shipment_mot_told)
  insert into ops.leg (shipment_id, tenant_id, seq, mode) values (p_shipment, s.tenant_id, 1, v_mot) on conflict (shipment_id, seq) do update set mode = excluded.mode, load_type = excluded.load_type where s.mot_code is distinct from v_mot;
  update public.shipments x set mot_code = v_mot, port_of_loading = case when v_abroad then v_pol else x.port_of_loading end, port_of_discharge = case when v_abroad then v_pod else x.port_of_discharge end where x.id = p_shipment;
  if v_abroad then
    -- the ports in between stay, unless the port of transit is another one now
    v_via := coalesce((select array_agg(x.from_code order by x.seq) from ops.leg x where x.shipment_id = p_shipment and x.seq > 1 and x.from_code is not null), '{}');
    if v_via[1] is distinct from v_pot then v_via := array_remove(array[v_pot], null); end if;
    v_stops := v_pol || v_via || v_pod;
    if v_via[cardinality(v_via)] = v_pod then raise exception 'The port of transit is another port than those of loading and discharge' using errcode = 'BKORD'; end if;
    insert into ops.leg (shipment_id, tenant_id, seq) select p_shipment, s.tenant_id, i from generate_series(2, cardinality(v_stops) - 1) i on conflict (shipment_id, seq) do nothing;
    update ops.leg x set from_code = case when x.seq < cardinality(v_stops) then v_stops[x.seq] end, to_code = case when x.seq < cardinality(v_stops) then v_stops[x.seq + 1] end where x.shipment_id = p_shipment;
  end if;
  insert into ops.shipment_plan as x (shipment_id, tenant_id, origin_site, filing_place, destination_site, planned_by) values (p_shipment, s.tenant_id, v_origin, v_pof, v_dest, auth.uid())
    on conflict (shipment_id) do update set origin_site = excluded.origin_site, filing_place = excluded.filing_place, destination_site = excluded.destination_site, planned_at = now(), planned_by = excluded.planned_by;
  if coalesce((p ->> 'keep')::boolean, false) and s.counterparty_id is not null then
    insert into ops.party_route (tenant_id, party_organization_id, module_code, incoterm, mot_code, origin_site, loading_place, transit_place, discharge_place, filing_place, destination_site, updated_by)
      values (s.tenant_id, s.counterparty_id, v_module, s.incoterm, v_mot, v_origin, v_pol, v_pot, v_pod, v_pof, v_dest, auth.uid())
      on conflict on constraint party_route_one do update set origin_site = excluded.origin_site, loading_place = excluded.loading_place, transit_place = excluded.transit_place, discharge_place = excluded.discharge_place,
        filing_place = excluded.filing_place, destination_site = excluded.destination_site, updated_at = now(), updated_by = excluded.updated_by;
  end if;
  return public.fn_shipment_plan(p_shipment);
end $$;

-- the relationship with a vendor or customer, when this person may see it
create function ops.fn_route_party(p_rel uuid) returns table (tenant uuid, party uuid, may boolean, kinds text[])
language sql stable security definer set search_path to '' as $$
  select r.tenant_id, r.partner_org_id, public.fn_can_plan_shipments(),
    -- a vendor sends FIN and LIN, a customer receives FOU and LOU
    array(select k.code from (values (1, 'FIN', 'VND'), (2, 'LIN', 'VND'), (3, 'FOU', 'CUS'), (4, 'LOU', 'CUS')) k (n, code, role)
      where exists (select 1 from public.relationship_roles x where x.relationship_id = r.id and x.role_type = k.role and x.is_active and (x.valid_to is null or x.valid_to >= current_date))
        and not exists (select 1 from public.modules m where m.code::text = k.code and m.id = any (coalesce(public.fn_my_modules_off(), '{}'))) order by k.n)
  from public.partner_relationships r
  where r.id = p_rel and public.fn_has_work() and (public.is_platform_admin() or r.tenant_id = public.current_tenant_id() and public.fn_has_perm('partners.view'))
$$;
comment on function ops.fn_route_party(uuid) is 'The two organizations of a relationship, and the kinds of shipment between them, for the usual routes';
revoke all on function ops.fn_route_party(uuid) from public, anon, authenticated;

create function public.fn_party_routes(p_rel uuid) returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('may', p.may, 'kinds', p.kinds,
    'own', coalesce((select jsonb_agg(to_jsonb(x) order by lower(x.name), x.id) from ops.fn_plan_sites(p.tenant) x), '[]'),
    'party', coalesce((select jsonb_agg(to_jsonb(x) order by lower(x.name), x.id) from ops.fn_plan_sites(p.party) x), '[]'),
    'routes', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'module', r.module_code, 'incoterm', r.incoterm, 'mot', r.mot_code, 'origin', r.origin_site, 'pol', r.loading_place,
        'pot', r.transit_place, 'pod', r.discharge_place, 'pof', r.filing_place, 'destination', r.destination_site) order by array_position(p.kinds, r.module_code), r.incoterm, r.mot_code)
      from ops.party_route r where r.tenant_id = p.tenant and r.party_organization_id = p.party and r.module_code = any (p.kinds)), '[]'))
  from ops.fn_route_party(p_rel) p
$$;
comment on function public.fn_party_routes(uuid) is 'The usual routes of a vendor or customer, and the facilities to choose from';
revoke all on function public.fn_party_routes(uuid) from public, anon;
grant execute on function public.fn_party_routes(uuid) to authenticated, service_role;

create function public.fn_party_route_save(p_rel uuid, p jsonb) returns uuid
language plpgsql security definer set search_path to '' as $$
declare
  v record; v_id uuid := nullif(p ->> 'id', '')::uuid; v_module text := p ->> 'module'; v_terms text := nullif(upper(trim(p ->> 'incoterm')), ''); v_mot text := nullif(upper(trim(p ->> 'mot')), '');
  v_origin uuid := nullif(p ->> 'origin', '')::uuid; v_dest uuid := nullif(p ->> 'destination', '')::uuid;
  v_pol text := nullif(upper(trim(p ->> 'pol')), ''); v_pot text := nullif(upper(trim(p ->> 'pot')), ''); v_pod text := nullif(upper(trim(p ->> 'pod')), ''); v_pof text := nullif(upper(trim(p ->> 'pof')), '');
begin
  select * into v from ops.fn_route_party(p_rel);
  if v.tenant is null then raise exception 'Not found'; end if;
  if not v.may then raise exception 'Only the Logistics team can set the usual routes' using errcode = '42501'; end if;
  if v_module is null or v_module <> all (v.kinds) then raise exception 'Choose the kind of shipment' using errcode = 'BKORD'; end if;
  if v_mot is null then raise exception 'Choose the mode of transport' using errcode = 'BKORD'; end if;
  if v_terms is not null and not exists (select 1 from md.inc i where i.inc_code = v_terms) then raise exception 'Choose the Incoterm from the list' using errcode = 'BKORD'; end if;
  perform ops.fn_route_check(v.tenant, v.party, v_module, v_mot, v_origin, v_pol, v_pot, v_pod, v_pof, v_dest);
  if exists (select 1 from ops.party_route r where r.tenant_id = v.tenant and r.party_organization_id = v.party and r.module_code = v_module and r.incoterm is not distinct from v_terms and r.mot_code = v_mot and r.id is distinct from v_id) then
    raise exception 'There is already a usual route with this Incoterm and this mode of transport' using errcode = 'BKORD';
  end if;
  if v_id is null then
    insert into ops.party_route (tenant_id, party_organization_id, module_code, incoterm, mot_code, origin_site, loading_place, transit_place, discharge_place, filing_place, destination_site, updated_by)
      values (v.tenant, v.party, v_module, v_terms, v_mot, v_origin, v_pol, v_pot, v_pod, v_pof, v_dest, auth.uid()) returning id into v_id;
  else
    update ops.party_route r set module_code = v_module, incoterm = v_terms, mot_code = v_mot, origin_site = v_origin, loading_place = v_pol, transit_place = v_pot, discharge_place = v_pod, filing_place = v_pof,
      destination_site = v_dest, updated_at = now(), updated_by = auth.uid() where r.id = v_id and r.tenant_id = v.tenant and r.party_organization_id = v.party;
    if not found then raise exception 'Not found'; end if;
  end if;
  return v_id;
end $$;
comment on function public.fn_party_route_save(uuid, jsonb) is 'The Logistics team adds or changes a usual route of a vendor or customer; only the kind of shipment and the mode of transport are needed';
revoke all on function public.fn_party_route_save(uuid, jsonb) from public, anon;
grant execute on function public.fn_party_route_save(uuid, jsonb) to authenticated, service_role;

create function public.fn_party_route_delete(p_rel uuid, p_id uuid) returns void
language plpgsql security definer set search_path to '' as $$
declare v record;
begin
  select * into v from ops.fn_route_party(p_rel);
  if v.tenant is null then raise exception 'Not found'; end if;
  if not v.may then raise exception 'Only the Logistics team can set the usual routes' using errcode = '42501'; end if;
  delete from ops.party_route r where r.id = p_id and r.tenant_id = v.tenant and r.party_organization_id = v.party;
  if not found then raise exception 'Not found'; end if;
end $$;
comment on function public.fn_party_route_delete(uuid, uuid) is 'The Logistics team deletes a usual route of a vendor or customer; planned shipments keep theirs';
revoke all on function public.fn_party_route_delete(uuid, uuid) from public, anon;
grant execute on function public.fn_party_route_delete(uuid, uuid) to authenticated, service_role;

create function public.fn_party_filing_places(p_rel uuid, p_inbound boolean, p_q text default '', p_limit integer default 20) returns jsonb
language sql stable security definer set search_path to '' as $$
  -- nothing for an organization that this person cannot open
  select coalesce((select cst.fn_place_list(p.tenant, case when p_inbound then 'POF_IMPORT' else 'POF_EXPORT' end, p_q, null, p_limit) from ops.fn_route_party(p_rel) p), '[]')
$$;
comment on function public.fn_party_filing_places(uuid, boolean, text, integer) is 'The places where the declarations of a vendor or customer can be filed, for its usual routes';
revoke all on function public.fn_party_filing_places(uuid, boolean, text, integer) from public, anon;
grant execute on function public.fn_party_filing_places(uuid, boolean, text, integer) to authenticated, service_role;

select public.fn_app_change_note('External organizations', 'The window of a vendor or customer has a part USUAL ROUTES: the Logistics team sets there, for each kind of shipment and Incoterm, the mode of transport, the origin and destination facility and, for FIN and FOU, the ports of loading, transit, discharge and filing. THE PLAN of a new shipment starts from the route of its mode of transport, and has a port of transit (POT) for FIN and FOU, that may stay empty.');
