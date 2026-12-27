-- In FIN and LIN the goods leave a facility of the vendor in the country of origin, in FOU and LOU they arrive at a facility of the
-- customer in the country of destination: never at a facility of the organization itself (docs/adr/0047).

-- The facilities of the vendor or customer that fit a kind of shipment. At home: those in the country of the organization. Abroad: those
-- in another country; when there is none, all, because a vendor or customer in a free or economic zone is in the same country.
create or replace function ops.fn_party_sites(p_tenant uuid, p_party uuid, p_module text) returns table (id uuid, name text, kind text, place text)
language sql stable security definer set search_path to '' as $$
  with s as (select x.*, l.country_code = coalesce((select o.country_code from core.organizations o where o.organization_id = p_tenant), 'EG') as at_home
    from ops.fn_plan_sites(p_party) x join core.org_locations l on l.site_id = x.id where p_party is distinct from p_tenant)
  select s.id, s.name, s.kind, s.place from s
   where case when p_module in ('LIN', 'LOU') then coalesce(s.at_home, true) else s.at_home is not true or not exists (select 1 from s y where not y.at_home) end
$$;
-- Where the goods of a shipment can leave (p_from) or arrive: a facility of the organization itself on one side, of the other party on the other
create or replace function ops.fn_move_sites(p_tenant uuid, p_party uuid, p_module text, p_from boolean) returns table (id uuid, name text, kind text, place text)
language sql stable security definer set search_path to '' as $$
  select x.* from ops.fn_party_sites(p_tenant, p_party, p_module) x where p_from = (p_module in ('FIN', 'LIN'))
  union all select x.* from ops.fn_plan_sites(p_tenant) x where p_from <> (p_module in ('FIN', 'LIN'))
$$;
revoke all on function ops.fn_party_sites(uuid, uuid, text), ops.fn_move_sites(uuid, uuid, text, boolean) from public, anon, authenticated;

do $do$ declare r record; v text; begin
  for r in select * from (values
    ('public.fn_shipment_plan(uuid)', 'ops.fn_plan_sites(v_from)', 'ops.fn_move_sites(s.tenant_id, s.counterparty_id, v_module, true)'),
    ('public.fn_shipment_plan(uuid)', 'ops.fn_plan_sites(v_to)', 'ops.fn_move_sites(s.tenant_id, s.counterparty_id, v_module, false)'),
    ('ops.fn_route_check(uuid,uuid,text,text,uuid,text,text,text,text,uuid)', 'ops.fn_plan_sites(v_from)', 'ops.fn_move_sites(p_tenant, p_party, p_module, true)'),
    ('ops.fn_route_check(uuid,uuid,text,text,uuid,text,text,text,text,uuid)', 'ops.fn_plan_sites(v_to)', 'ops.fn_move_sites(p_tenant, p_party, p_module, false)'),
    ('ops.fn_route_check(uuid,uuid,text,text,uuid,text,text,text,text,uuid)', '; v_from uuid := case when v_in then p_party else p_tenant end; v_to uuid := case when v_in then p_tenant else p_party end;', ';'),
    -- each facility of the vendor or customer says for which kinds of shipment it can be chosen
    ('public.fn_party_routes(uuid)', '''party'', coalesce((select jsonb_agg(to_jsonb(x) order by', '''party'', coalesce((select jsonb_agg(to_jsonb(x) || jsonb_build_object(''kinds'', array(select k from unnest(p.kinds) k where exists (select 1 from ops.fn_party_sites(p.tenant, p.party, k) y where y.id = x.id))) order by')
  ) x (fn, was, now) loop
    v := pg_get_functiondef(r.fn::regprocedure);
    if length(v) - length(replace(v, r.was, '')) <> length(r.was) then raise exception '%: % was not found once', r.fn, r.was; end if;
    execute replace(v, r.was, r.now);
  end loop;
end $do$;

select public.fn_app_change_note('Shipments', 'THE MOVEMENT and the usual routes: in FIN and LIN the origin facility (OFC) is a facility of the vendor in the country of origin, in FOU and LOU the destination facility (DFC) is a facility of the customer in the country of destination. A facility of the own organization cannot be chosen there, and the box says whose facilities it lists.');
