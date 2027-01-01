-- Each mode of transport belongs to a master category (docs/adr/0060): the list md.mtc, and md.mot.mtc_code.
reset role;
insert into md.mtc (tenant_id, row_key, mtc_code, mtc_name) values (t.id('NILE'), 'OFRT', 'OFRT', 'Ocean Freight'), (t.id('NILE'), 'AFRT', 'AFRT', 'Air Freight');
insert into md.mot (tenant_id, row_key, mot_code, mtc_code) select t.id('NILE'), 'MTC-' || x.mot, x.mot, x.mtc
  from (select distinct s.mot_code as mot, case when l.mode = 'AIR' then 'AFRT' else 'OFRT' end as mtc from public.shipments s join ops.leg l on l.shipment_id = s.id and l.seq = 1 where s.id in (t.id('L-1ST'), t.id('L-AIR'))) x;
select t.refused('master category', 'a mode has a category of the list', $$update md.mot set mtc_code = 'XXX' where row_key like 'MTC-%'; set constraints all immediate$$, 'mot_mtc_code_fkey');
select t.refused('master category', 'equipment has none, its mode has it', $$update md.mot set mtc_code = 'OFRT' where mot_code = 'T_SEA-T_BOX'$$, 'mot_mtc_code_check');
set role authenticated;
select t.as_person('manager');
select t.ok('master category', 'THE JOURNEY names it; the category of a flight is not its mode', t.journey('L-1ST') @> '{"category": {"code": "OFRT", "name": "Ocean Freight"}}' and t.journey('L-AIR') @> '{"mot": "APAX", "category": {"code": "AFRT", "name": "Air Freight"}}', t.journey('L-1ST')::text || t.journey('L-AIR')::text);
select t.as_person('sea_person');
select t.ok('master category', 'the service provider reads it too', public.fn_my_booking(t.id('L-1ST')) @> '{"category": {"code": "OFRT"}}');
reset role;
update md.mtc set mtc_name = 'Sea Freight' where row_key = 'OFRT' and tenant_id = t.id('NILE');
set role authenticated;
select t.as_person('manager');
select t.ok('master category', 'another name in Master Data is the name on the shipment', t.journey('L-1ST') #>> '{category,name}' = 'Sea Freight');
reset role;
-- My MAP and Landed cost are filtered by it
select t.ok('master category', 'a shipment without a mode is in the category of the usual one, at home or abroad', (select string_agg(coalesce(ops.fn_category_of(x.mot, x.mode, x.home), '-'), ' ' order by n)
  from (values (1, null, 'SEA', false), (2, null, 'AIR', false), (3, null, 'LAND', false), (4, null, 'LAND', true), (5, null, 'RAIL', false), (6, 'APAX', 'SEA', false)) x(n, mot, mode, home)) = 'OFRT AFRT - - - AFRT',
  'IFTL and DOMT have no category in this database');
select t.ok('master category', 'Landed cost names it for the shipment of a declaration', cst.fn_way_of(array[t.decl('MOT-L1')]) -> 'categories' = '[]' and cst.fn_way_of('{null}') -> 'categories' = '[]');
set role authenticated;
select t.as_person('manager');
select t.ok('master category', 'My MAP has the buttons, and the one category of a shipment', (select m -> 'categories' -> 0 = '{"code": "OFRT", "name": "Sea Freight"}' and m -> 'categories' -> 1 = '{"code": "AFRT", "name": "Air Freight"}'
  and exists (select 1 from jsonb_array_elements(m -> 'shipments') s where s ->> 'shipment_id' = t.id('L-1ST')::text and s ->> 'category' = 'OFRT') from public.fn_my_map(null, false) m), (public.fn_my_map(null, false) -> 'categories')::text);
select t.ok('master category', 'Landed cost has the same buttons', public.fn_lcm_home() -> 'categories' = public.fn_my_map(null, false) -> 'categories');
reset role;
