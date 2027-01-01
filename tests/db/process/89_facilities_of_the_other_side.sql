-- Whose facilities THE MOVEMENT and the usual routes offer (docs/adr/0048): in FIN and LIN the origin is one of the vendor in the country
-- of origin, in FOU and LOU the destination is one of the customer in the country of destination. Never one of the organization itself.
set client_min_messages = warning;
create function t.place(k text, org text, country text) returns void language plpgsql security definer as $$ declare v uuid; begin
  insert into core.org_locations (org_uid, name_ar, name_en, country_code) select o.org_uid, k, k, country from core.organizations o where o.organization_id = t.id(org) returning site_id into v;
  perform t.keep(k, v); end $$;
create function t.offered(k text, side text) returns text language sql stable as $$ select string_agg(x ->> 'name', ' ' order by x ->> 'name') from jsonb_array_elements(t.plan(k) -> side) x where x ->> 'name' ~ '^F-' $$;
create function t.usable(k text) returns jsonb language sql stable as $$ select x -> 'kinds' from jsonb_array_elements(t.usual() -> 'party') x where x ->> 'id' = t.id(k)::text $$;
create function t.party_is(k text, org text) returns void language sql security definer as $$ update public.shipments set counterparty_id = t.id(org) where id = t.id(k) $$;
grant execute on all functions in schema t to public;
do $$ declare m text; begin foreach m in array array['FIN', 'FOU', 'LIN', 'LOU'] loop perform t.ship_of('F-' || m, m); end loop; perform t.ship_of('F-SELF', 'FIN'); end $$;
select t.place('F-HOME', 'DELTA', 'EG'), t.place('F-OWN', 'NILE', 'EG'), t.place('F-NOWHERE', 'DELTA', null);
set role authenticated;
select t.as_person('manager');
select t.ok('planning a shipment', 'a vendor in a zone of the same country: its facilities are offered from abroad too', t.offered('F-FIN', 'origins') = 'F-HOME F-NOWHERE' and t.offered('F-FIN', 'destinations') = 'F-OWN', t.offered('F-FIN', 'origins'));
reset role;
select t.place('F-ABROAD', 'DELTA', 'TR');
set role authenticated;
select t.as_person('manager');
select t.ok('planning a shipment', 'from abroad the goods leave a facility of the vendor abroad', t.offered('F-FIN', 'origins') = 'F-ABROAD F-NOWHERE' and t.offered('F-FIN', 'destinations') = 'F-OWN', t.offered('F-FIN', 'origins'));
select t.ok('planning a shipment', 'and arrive at a facility of the customer abroad', t.offered('F-FOU', 'destinations') = 'F-ABROAD F-NOWHERE' and t.offered('F-FOU', 'origins') = 'F-OWN', t.offered('F-FOU', 'destinations'));
select t.ok('planning a shipment', 'at home those in the own country are offered', t.offered('F-LIN', 'origins') = 'F-HOME F-NOWHERE' and t.offered('F-LOU', 'destinations') = 'F-HOME F-NOWHERE' and t.offered('F-LIN', 'destinations') = 'F-OWN'
  and t.offered('F-LOU', 'origins') = 'F-OWN', t.offered('F-LIN', 'origins'));
select t.refused('planning a shipment', 'an origin of the organization itself, inbound', t.to_plan('F-LIN', 'DOMT', 'F-OWN', 'F-OWN'), 'Choose a facility from the list');
select t.refused('planning a shipment', 'a destination of the organization itself, outbound', t.to_plan('F-LOU', 'DOMT', 'F-OWN', 'F-OWN'), 'Choose a facility from the list');
select t.refused('planning a shipment', 'an origin in the wrong country', t.to_plan('F-LIN', 'DOMT', 'F-ABROAD', 'F-OWN'), 'Choose a facility from the list');
select t.refused('planning a shipment', 'an origin at home for goods from abroad', t.to_plan('F-FIN', 'OFCL', 'F-HOME', 'F-OWN', '{"pol": "EGSOK", "pod": "EGALY", "pof": "EGCAI"}'), 'Choose a facility from the list');
select t.ok('usual routes', 'each facility says for which kinds of shipment it can be chosen', t.usable('F-HOME') = '["LIN", "LOU"]' and t.usable('F-ABROAD') = '["FIN", "FOU"]' and t.usable('F-NOWHERE') = '["FIN", "LIN", "FOU", "LOU"]', t.usual()::text);
select t.refused('usual routes', 'an origin in the wrong country', t.usual_route('LIN', 'DOMT', jsonb_build_object('origin', t.id('F-ABROAD'))), 'Choose a facility from the list');
reset role;
select t.party_is('F-SELF', 'NILE');
set role authenticated;
select t.as_person('manager');
select t.ok('planning a shipment', 'an organization that is its own vendor offers none of its facilities as the origin', t.plan('F-SELF') -> 'origins' = '[]', t.plan('F-SELF')::text);
reset role;
