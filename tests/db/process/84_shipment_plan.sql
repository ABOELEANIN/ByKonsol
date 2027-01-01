-- THE PLAN, step 2 of the four processes (docs/adr/0037): the Logistics team plans the route. FIN and FOU have ports, LIN and LOU have none.
-- The usual route of a vendor or customer fills the next plan.
set client_min_messages = warning;
create function t.site(k text, org text) returns void language plpgsql security definer as $$ declare v uuid; begin
  insert into core.org_locations (org_uid, name_ar, name_en, country_code) select o.org_uid, k, k, 'EG' from core.organizations o where o.organization_id = t.id(org) returning site_id into v;
  perform t.keep(k, v); end $$;
create function t.ship_of(k text, module text, mot text default null) returns void language plpgsql security definer as $$ begin
  perform t.keep(k, gen_random_uuid());
  insert into public.shipments (id, tenant_id, module_id, template_id, reference, mot_code, incoterm, counterparty_id, status)
    select t.id(k), t.id('NILE'), m.id, t.id('template'), '', mot, 'FCC', t.id('DELTA'), 'PENDING' from public.modules m where m.code::text = module; end $$;
create function t.ref_of(k text) returns text language sql stable security definer as $$ select reference from public.shipments where id = t.id(k) $$;
create function t.plan(k text) returns jsonb language sql stable as $$ select public.fn_shipment_plan(t.id(k)) $$;
create function t.to_plan(k text, mot text, origin text, destination text, more jsonb default '{}') returns text language sql stable as $$
  select format('select public.fn_shipment_plan_save(%L, %L)', t.id(k), jsonb_build_object('mot', mot, 'origin', t.id(origin), 'destination', t.id(destination)) || more) $$;
create function t.legs(k text) returns text language sql stable security definer as $$ select string_agg(concat_ws('/', seq, mode, load_type, from_code, to_code), ' ' order by seq) from ops.leg where shipment_id = t.id(k) $$;
create function t.routes() returns bigint language sql stable security definer as $$ select count(*) from ops.party_route $$;
grant execute on all functions in schema t to public;
select t.site('P-OWN', 'NILE'), t.site('P-DELTA', 'DELTA'), t.site('P-OTHER', 'vendor_m');
do $$ declare m text; begin foreach m in array array['FIN', 'FOU', 'LIN', 'LOU'] loop perform t.ship_of('P-' || m, m); end loop; perform t.ship_of('P-FIN2', 'FIN'); end $$;
update md.inc set pre_carriage = 'S', main_carriage = 'B' where inc_code = 'FCC';
update md.inc set pre_carriage = 'B', main_carriage = 'B' where inc_code = 'FCS';
create temp table ports as select '{"pol": "EGSOK", "pod": "EGALY", "pof": "EGCAI"}'::jsonb as p;
grant select on ports to public;

set role authenticated;
-- ---------- who ----------
select t.as_person('purchaser');
select t.ok('planning a shipment', 'Purchasing reads the plan and cannot write it', t.plan('P-FIN') ->> 'module' = 'FIN' and not (t.plan('P-FIN') ->> 'may')::boolean, t.plan('P-FIN')::text);
select t.refused('planning a shipment', 'Purchasing plans none', t.to_plan('P-FIN', 'OFCL', 'P-DELTA', 'P-OWN', (select p from ports)), 'Only the Logistics team');
select t.as_person('other_manager');
select t.ok('planning a shipment', 'another organization sees no plan', t.plan('P-FIN') is null);
select t.ok('planning a shipment', 'nor its places of filing', public.fn_shipment_filing_places(t.id('P-FIN'), 'EGCAI') = '[]');
select t.refused('planning a shipment', 'nor does it plan', t.to_plan('P-FIN', 'OFCL', 'P-DELTA', 'P-OWN', (select p from ports)), 'Shipment not found');
select t.as_person('manager');
select t.ok('planning a shipment', 'THE MOVEMENT does not depend on the Incoterm', not t.plan('P-FIN') ? 'incoterm' and (t.plan('P-FIN') ->> 'may')::boolean and t.plan('P-FIN') ->> 'planned_at' is null, t.plan('P-FIN')::text);
select t.ok('planning a shipment', 'inbound goods leave the vendor, outbound goods the organization itself',
  t.plan('P-FIN') -> 'origins' @> jsonb_build_array(jsonb_build_object('id', t.id('P-DELTA'))) and t.plan('P-FIN') -> 'destinations' @> jsonb_build_array(jsonb_build_object('id', t.id('P-OWN')))
  and t.plan('P-LOU') -> 'origins' @> jsonb_build_array(jsonb_build_object('id', t.id('P-OWN'))) and t.plan('P-LOU') -> 'destinations' @> jsonb_build_array(jsonb_build_object('id', t.id('P-DELTA'))));

-- ---------- what has to be chosen ----------
select t.refused('planning a shipment', 'without a mode of transport', t.to_plan('P-FIN', '', 'P-DELTA', 'P-OWN', (select p from ports)), 'Choose the mode of transport');
select t.refused('planning a shipment', 'a truck of the mainland abroad', t.to_plan('P-FIN', 'DOMT', 'P-DELTA', 'P-OWN', (select p from ports)), 'does not fit');
select t.refused('planning a shipment', 'without an origin facility', t.to_plan('P-FIN', 'OFCL', null, 'P-OWN', (select p from ports)), 'Choose the origin facility');
select t.refused('planning a shipment', 'without a destination facility', t.to_plan('P-FIN', 'OFCL', 'P-DELTA', null, (select p from ports)), 'Choose the destination facility');
select t.refused('planning a shipment', 'a facility of somebody else', t.to_plan('P-FIN', 'OFCL', 'P-OTHER', 'P-OWN', (select p from ports)), 'Choose a facility from the list');
select t.refused('planning a shipment', 'without a port of loading', t.to_plan('P-FIN', 'OFCL', 'P-DELTA', 'P-OWN', (select p - 'pol' from ports)), 'Choose the port of loading');
select t.refused('planning a shipment', 'without a port of discharge', t.to_plan('P-FIN', 'OFCL', 'P-DELTA', 'P-OWN', (select p - 'pod' from ports)), 'Choose the port of discharge');
select t.refused('planning a shipment', 'without a port of filing', t.to_plan('P-FIN', 'OFCL', 'P-DELTA', 'P-OWN', (select p - 'pof' from ports)), 'Choose the port of filing');
select t.refused('planning a shipment', 'loaded and discharged at one port', t.to_plan('P-FIN', 'OFCL', 'P-DELTA', 'P-OWN', (select p || '{"pod": "EGSOK"}' from ports)), 'are the same');
select t.refused('planning a shipment', 'filed at a place without customs', t.to_plan('P-FIN', 'OFCL', 'P-DELTA', 'P-OWN', (select p || '{"pof": "XXXXX"}' from ports)), 'No declaration can be filed');
select t.refused('planning a shipment', 'ports on a mainland shipment', t.to_plan('P-LIN', 'DOMT', 'P-DELTA', 'P-OWN', (select p from ports)), 'have no ports');
select t.ok('planning a shipment', 'a refused plan leaves nothing', t.plan('P-FIN') ->> 'planned_at' is null and t.plan('P-FIN') ->> 'mot' is null and t.legs('P-FIN') is null);
select t.ok('planning a shipment', 'the places of filing are offered, for a shipment with ports only', public.fn_shipment_filing_places(t.id('P-FIN'), 'EGCAI') @> '[{"code": "EGCAI"}]' and public.fn_shipment_filing_places(t.id('P-FOU'), 'EGCAI') @> '[{"code": "EGCAI"}]'
  and public.fn_shipment_filing_places(t.id('P-LIN'), 'EGCAI') = '[]');

-- ---------- the four kinds ----------
create temp table old_ref as select t.ref_of('P-FIN') as r;
do $$ begin
  perform t.do(t.to_plan('P-FIN', 'OFCL', 'P-DELTA', 'P-OWN', (select p || '{"keep": true}' from ports)));
  perform t.do(t.to_plan('P-FOU', 'APAX', 'P-OWN', 'P-DELTA', '{"pol": "EGCAI", "pod": "EGALY", "pof": "EGCAI"}'));
  perform t.do(t.to_plan('P-LIN', 'DOMT', 'P-DELTA', 'P-OWN'));
  perform t.do(t.to_plan('P-LOU', 'domt', 'P-OWN', 'P-DELTA'));
end $$;
select t.ok('planning a shipment', 'the plan is kept, with its day and its person', t.plan('P-FIN') @> (select p from ports) and t.plan('P-FIN') ->> 'mot' = 'OFCL' and t.plan('P-FIN') ->> 'origin' = t.id('P-DELTA')::text
  and t.plan('P-FIN') ->> 'destination' = t.id('P-OWN')::text and t.plan('P-FIN') ->> 'planned_at' is not null and t.plan('P-FIN') ->> 'planned_by' is not null, t.plan('P-FIN')::text);
select t.ok('planning a shipment', 'the journey takes the mode and the ports', t.legs('P-FIN') = '1/SEA/OFCL/EGSOK/EGALY', t.legs('P-FIN'));
select t.ok('planning a shipment', 'by air, and at home without ports', t.legs('P-FOU') = '1/AIR/EGCAI/EGALY' and t.plan('P-LIN') ->> 'mot' = 'DOMT' and t.plan('P-LOU') ->> 'mot' = 'DOMT' and t.plan('P-LOU') ->> 'pol' is null, concat_ws(' | ', t.legs('P-FOU'), t.legs('P-LIN'), t.legs('P-LOU')));
select t.ok('planning a shipment', 'the number of the shipment gets its mode', t.ref_of('P-FIN') = regexp_replace((select r from old_ref), '-(\d+)$', '-OFCL-\1') and t.ref_of('P-LOU') ~ '-LOU-DOMT-\d{4}$', concat_ws(' ', (select r from old_ref), t.ref_of('P-FIN'), t.ref_of('P-LOU')));

-- ---------- the usual route ----------
select t.ok('planning a shipment', 'a route is saved for the vendor only when asked', t.routes() = 1 and jsonb_array_length(t.plan('P-FIN2') -> 'routes') = 1 and t.plan('P-FIN2') #> '{routes,0}' @> (select p || '{"mot": "OFCL"}' from ports)
  and t.plan('P-LIN') -> 'routes' = '[]', t.plan('P-FIN2')::text);
do $$ begin
  perform t.do(t.to_plan('P-FIN2', 'OFCL', 'P-DELTA', 'P-OWN', '{"pol": "EGCAI", "pod": "EGSOK", "pof": "EGSOK", "keep": true}'));
  perform t.do(t.to_plan('P-FIN', 'OLCL', 'P-DELTA', 'P-OWN', (select p || '{"keep": true}' from ports)));
end $$;
select t.ok('planning a shipment', 'one route for each mode of transport, the last one counts', t.routes() = 2 and t.plan('P-FIN') #>> '{routes,0,mot}' = 'OLCL' and t.plan('P-FIN2') #>> '{routes,0,pol}' = 'EGCAI', (t.plan('P-FIN2') -> 'routes')::text);
select t.ok('planning a shipment', 'another mode later: the journey follows, the number stays', t.legs('P-FIN') = '1/SEA/OLCL/EGSOK/EGALY' and t.ref_of('P-FIN') ~ '-FIN-OFCL-', t.legs('P-FIN') || ' ' || t.ref_of('P-FIN'));
reset role;
select t.ok('planning a shipment', 'a message with the number from before the plan finds the shipment', public.fn_wa_match_shipment(t.id('NILE'), 'About ' || (select r from old_ref) || ' please') = t.id('P-FIN')
  and public.fn_wa_match_shipment(t.id('NILE'), 'About ' || t.ref_of('P-LOU')) = t.id('P-LOU'));
update public.shipments set status = 'CANCELLED' where id = t.id('P-LIN');
set role authenticated;
select t.as_person('manager');
select t.ok('planning a shipment', 'a closed shipment keeps its plan', not (t.plan('P-LIN') ->> 'may')::boolean);
select t.refused('planning a shipment', 'and refuses another one', t.to_plan('P-LIN', 'DEXP', 'P-DELTA', 'P-OWN'), 'is closed');
reset role;
