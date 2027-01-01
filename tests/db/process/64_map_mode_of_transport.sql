-- My MAP filters by mode of transport: sea, air, road, rail and express (owner, 25 Dec 2026).
reset role;
-- two codes of Master Data
insert into md.mot (tenant_id, row_key, mot_code, mode) values (t.id('NILE'), 'MAPDEX', 'DEXP', 'Courier/Express'), (t.id('NILE'), 'MAPFRF', 'FRF', 'Road');
select t.ok('map mode', 'every way to say a mode gives one of the five', (select string_agg(coalesce(ops.fn_mot(m), '-'), ' ' order by n)
  from unnest(array['SEA', 'AIR', 'LAND', 'RAIL', 'EXPRESS', 'OFCL', 'IGRP', 'DEXP', 'FRF', 'Ocean OFCL', 'Air freight', 'Truck', 'balloon', null]) with ordinality x(m, n))
  = 'SEA AIR ROAD RAIL EXPRESS SEA ROAD EXPRESS ROAD SEA AIR ROAD - -',
  (select string_agg(coalesce(ops.fn_mot(m), '-'), ' ' order by n) from unnest(array['SEA', 'AIR', 'LAND', 'RAIL', 'EXPRESS', 'OFCL', 'IGRP', 'DEXP', 'FRF', 'Ocean OFCL', 'Air freight', 'Truck', 'balloon', null]) with ordinality x(m, n)));
select t.as_person('manager');
select t.ship('MOT-RAIL'); select t.ship('MOT-EXPRESS'); select t.ship('MOT-MANY');
create function t.travels(ref text) returns text language sql stable as $$
  select (s ->> 'mode') || ' ' || (s ->> 'mots') from jsonb_array_elements(public.fn_my_map(null, false) -> 'shipments') s where s ->> 'reference' = ref $$;
create function t.journey(ref text, mode text) returns text language sql stable as $$
  select format('select public.fn_shipment_journey_save(%L, %L)', t.id(ref), jsonb_build_object('mode', mode, 'from', 'EGALY', 'to', 'EGSOK')) $$;
grant execute on all functions in schema t to public;

set role authenticated;
select t.as_person('manager');
do $$ begin execute t.journey('MOT-RAIL', 'RAIL'); execute t.journey('MOT-EXPRESS', 'EXPRESS'); execute t.journey('MOT-MANY', 'SEA'); end $$;
select t.ok('map mode', 'rail is kept and drawn on land', t.travels('MOT-RAIL') = 'LAND ["RAIL"]', t.travels('MOT-RAIL'));
select t.ok('map mode', 'express is kept and drawn in the air', t.travels('MOT-EXPRESS') = 'AIR ["EXPRESS"]', t.travels('MOT-EXPRESS'));
select t.refused('map mode', 'another word is refused', t.journey('MOT-RAIL', 'BALLOON'), 'Choose sea, air, road, rail or express');
reset role;
insert into ops.leg (shipment_id, tenant_id, seq, mode) values (t.id('MOT-MANY'), t.id('NILE'), 2, 'LAND');
set role authenticated;
select t.as_person('manager');
select t.ok('map mode', 'a journey by ship and truck says both', t.travels('MOT-MANY') = 'SEA ["ROAD", "SEA"]', t.travels('MOT-MANY'));
reset role;
-- the truck of a transport at home, for its picture on the map
update public.shipments set mot_code = case reference when 'MOT-RAIL' then 'DOMT' when 'MOT-EXPRESS' then 'IFTL' end, truck_code = case reference when 'MOT-RAIL' then 'RTEGJM-DY42' end where id in (t.id('MOT-RAIL'), t.id('MOT-EXPRESS'));
select t.ok('map mode', 'the map knows the truck, and only the trucks at home', (select string_agg(coalesce(s ->> 'truck', '-'), ' ' order by s ->> 'reference')
  from jsonb_array_elements(public.fn_my_map(null, false) -> 'shipments') s where s ->> 'reference' in ('MOT-RAIL', 'MOT-EXPRESS', 'MOT-MANY')) = '- - RTEGJM-DY42');
-- the consignments of landed cost are filtered by the same modes
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.import('MOT-L1', 1, 1, jsonb_build_object('shipment_id', t.id('MOT-MANY'), 'status', 'DRAFT', 'released_at', null, 'lodged_at', null)); end $$;
reset role;
select t.ok('landed cost', 'goods that came by ship and truck say both', cst.fn_way_of(array[t.decl('MOT-L1')]) -> 'mots' = '["ROAD", "SEA"]', cst.fn_way_of(array[t.decl('MOT-L1')])::text);
update cst.declaration set discharge_place = null where id = t.decl('MOT-L1');
update public.shipments set port_of_discharge = 'egsok', mot_code = 'FRF' where id = t.id('MOT-MANY');
delete from ops.leg where shipment_id = t.id('MOT-MANY');
select t.ok('landed cost', 'without them the shipment says the port and the mode', (select (w -> 'mots')::text || (w #>> '{ports,0,code}') from cst.fn_way_of(array[t.decl('MOT-L1')]) w) = '["ROAD"]EGSOK', cst.fn_way_of(array[t.decl('MOT-L1')])::text);
select t.ok('landed cost', 'goods without a declaration have neither', cst.fn_way_of('{null}') = '{"mots": [], "ports": [], "categories": []}');
