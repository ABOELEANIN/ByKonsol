-- The usual routes of a vendor or customer, set beforehand in its own record (docs/adr/0037): they fill THE PLAN of a new shipment.
-- The facilities and the shipments of 84_shipment_plan.sql are there already.
set client_min_messages = warning;
insert into t.ids select 'R-REL', r.id from public.partner_relationships r where r.tenant_id = t.id('NILE') and r.partner_org_id = t.id('DELTA');
update public.relationship_roles set is_active = true, valid_to = null where relationship_id = t.id('R-REL') and role_type = 'VND';
insert into public.relationship_roles (relationship_id, tenant_id, role_type) select t.id('R-REL'), t.id('NILE'), x from unnest(array['VND', 'CUS']) x
  where not exists (select 1 from public.relationship_roles r where r.relationship_id = t.id('R-REL') and r.role_type = x);
delete from ops.party_route;
create function t.usual_route(module text, mot text, more jsonb default '{}') returns text language sql stable as $$
  select format('select public.fn_party_route_save(%L, %L)', t.id('R-REL'), jsonb_build_object('module', module, 'mot', mot) || more) $$;
create function t.usual() returns jsonb language sql stable as $$ select public.fn_party_routes(t.id('R-REL')) $$;
grant execute on all functions in schema t to public;
create temp table way as select '{"pol": "EGSOK", "pot": "EGCAI", "pod": "EGALY", "pof": "EGCAI"}'::jsonb as p;
grant select on way to public;

set role authenticated;
-- ---------- who ----------
select t.as_person('purchaser');
select t.ok('usual routes', 'Purchasing reads the routes and sets none', t.usual() -> 'may' = 'false' and t.usual() -> 'kinds' @> '["FIN"]', t.usual()::text);
select t.refused('usual routes', 'Purchasing adds none', t.usual_route('FIN', 'FCL'), 'Only the Logistics team');
select t.as_person('other_manager');
select t.ok('usual routes', 'another organization sees nothing', t.usual() is null and public.fn_party_filing_places(t.id('R-REL'), true, 'EGCAI') = '[]');
select t.refused('usual routes', 'and adds nothing', t.usual_route('FIN', 'FCL'), 'Not found');
select t.as_person('manager');
select t.ok('usual routes', 'a vendor that is a customer too has all four kinds', t.usual() -> 'kinds' = '["FIN", "LIN", "FOU", "LOU"]' and (t.usual() ->> 'may')::boolean, t.usual()::text);
select t.ok('usual routes', 'the facilities of both sides are offered', t.usual() -> 'party' @> jsonb_build_array(jsonb_build_object('id', t.id('P-DELTA'))) and t.usual() -> 'own' @> jsonb_build_array(jsonb_build_object('id', t.id('P-OWN'))));
select t.ok('usual routes', 'the places of filing are offered', public.fn_party_filing_places(t.id('R-REL'), true, 'EGCAI') @> '[{"code": "EGCAI"}]' and public.fn_party_filing_places(t.id('R-REL'), false, 'EGCAI') @> '[{"code": "EGCAI"}]');

-- ---------- what is refused ----------
select t.refused('usual routes', 'without a kind of shipment', t.usual_route(null, 'FCL'), 'Choose the kind of shipment');
select t.refused('usual routes', 'without a mode of transport', t.usual_route('FIN', ''), 'Choose the mode of transport');
select t.refused('usual routes', 'a truck of the mainland abroad', t.usual_route('FIN', 'JMB'), 'does not fit');
select t.refused('usual routes', 'an Incoterm that does not exist', t.usual_route('FIN', 'FCL', '{"incoterm": "ZZZ"}'), 'Choose the Incoterm from the list');
select t.refused('usual routes', 'a facility of the other side', t.usual_route('FIN', 'FCL', jsonb_build_object('origin', t.id('P-OWN'))), 'Choose a facility from the list');
select t.refused('usual routes', 'one port twice', t.usual_route('FIN', 'FCL', '{"pol": "EGALY", "pod": "EGALY"}'), 'are the same');
select t.refused('usual routes', 'a transit through the port of loading', t.usual_route('FIN', 'FCL', '{"pol": "EGALY", "pot": "EGALY"}'), 'The port of transit is another port');
select t.refused('usual routes', 'a port that does not exist', t.usual_route('FIN', 'FCL', '{"pol": "XXXXX"}'), 'Choose a port from the list');
select t.refused('usual routes', 'filed at a place without customs', t.usual_route('FIN', 'FCL', '{"pof": "XXXXX"}'), 'No declaration can be filed');
select t.refused('usual routes', 'ports at home', t.usual_route('LIN', 'JMB', '{"pol": "EGALY"}'), 'have no ports');

-- ---------- added, used, changed, deleted ----------
do $$ begin
  perform t.do(t.usual_route('FIN', 'FCL', (select p from way) || jsonb_build_object('incoterm', 'FCA', 'origin', t.id('P-DELTA'), 'destination', t.id('P-OWN'))));
  perform t.do(t.usual_route('LOU', 'JMB', jsonb_build_object('origin', t.id('P-OWN'))));
end $$;
select t.ok('usual routes', 'a route may be set with only a part of its boxes', jsonb_array_length(t.usual() -> 'routes') = 2 and t.usual() #>> '{routes,1,destination}' is null, (t.usual() -> 'routes')::text);
select t.ok('usual routes', 'THE PLAN of a shipment that has none yet starts from it', t.plan('P-FIN2') #> '{routes,0}' @> (select p || '{"mot": "FCL", "incoterm": "FCA"}' from way) and t.plan('P-FIN2') #>> '{routes,0,origin}' = t.id('P-DELTA')::text, t.plan('P-FIN2')::text);
do $$ begin perform t.do(t.usual_route('FIN', 'AFR', '{"incoterm": "FCA", "pol": "EGCAI"}')); end $$;
select t.ok('usual routes', 'each mode of transport has its own route', (select count(distinct r ->> 'mot') from jsonb_array_elements(t.plan('P-FIN2') -> 'routes') r where r ->> 'incoterm' = 'FCA') = 2, (t.plan('P-FIN2') -> 'routes')::text);
do $$ begin perform t.do(format('select public.fn_party_route_delete(%L, %L)', t.id('R-REL'), (select r ->> 'id' from jsonb_array_elements(t.usual() -> 'routes') r where r ->> 'mot' = 'AFR'))); end $$;
select t.refused('usual routes', 'the same Incoterm and mode twice', t.usual_route('FIN', 'FCL', '{"incoterm": "FCA"}'), 'There is already a usual route');
do $$ begin perform t.do(t.usual_route('FIN', 'LCL', jsonb_build_object('id', t.usual() #>> '{routes,0,id}', 'incoterm', 'FCA', 'pol', 'EGSOK'))); end $$;
select t.ok('usual routes', 'a route is changed in place', jsonb_array_length(t.usual() -> 'routes') = 2 and t.usual() #> '{routes,0}' @> '{"mot": "LCL", "pol": "EGSOK", "pod": null}', (t.usual() -> 'routes')::text);
select t.refused('usual routes', 'a route of nobody', t.usual_route('FIN', 'FCL', '{"id": "00000000-0000-0000-0000-000000000001"}'), 'Not found');
do $$ begin perform t.do(format('select public.fn_party_route_delete(%L, %L)', t.id('R-REL'), t.usual() #>> '{routes,0,id}')); end $$;
select t.ok('usual routes', 'a deleted route is gone, the other one stays', jsonb_array_length(t.usual() -> 'routes') = 1 and t.usual() #>> '{routes,0,module}' = 'LOU');
select t.ok('usual routes', 'and the planned shipments keep theirs', t.plan('P-FIN') ->> 'pol' = 'EGSOK' and t.plan('P-FIN') ->> 'planned_at' is not null);

-- ---------- the port of transit ----------
do $$ begin perform t.do(t.to_plan('P-FIN2', 'FCL', 'P-DELTA', 'P-OWN', (select p from way))); end $$;
select t.ok('usual routes', 'the goods change the ship at the port of transit', t.legs('P-FIN2') = '1/SEA/FCL/EGSOK/EGCAI 2/EGCAI/EGALY' and t.plan('P-FIN2') @> (select p from way), t.legs('P-FIN2'));
select t.refused('usual routes', 'a plan with a transit through the port of discharge', t.to_plan('P-FIN2', 'FCL', 'P-DELTA', 'P-OWN', (select p || '{"pot": "EGALY"}' from way)), 'The port of transit is another port');
do $$ begin perform t.do(t.to_plan('P-FIN2', 'FCL', 'P-DELTA', 'P-OWN', (select p - 'pot' from way))); end $$;
select t.ok('usual routes', 'without a transit the goods go straight', t.legs('P-FIN2') like '1/SEA/FCL/EGSOK/EGALY%' and t.legs('P-FIN2') not like '%EGCAI%' and t.plan('P-FIN2') ->> 'pot' is null and t.plan('P-FIN2') ->> 'pod' = 'EGALY', t.legs('P-FIN2'));
select t.as_person('purchaser');
select t.refused('usual routes', 'Purchasing deletes none', format('select public.fn_party_route_delete(%L, %L)', t.id('R-REL'), t.usual() #>> '{routes,0,id}'), 'Only the Logistics team');
reset role;
