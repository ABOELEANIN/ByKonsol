-- Each mode of transport belongs to a master category (docs/adr/0060): the list md.mtc, and md.mot.mtc_code.
reset role;
insert into md.mtc (tenant_id, row_key, mtc_code, mtc_name) values (t.id('NILE'), 'OFR', 'OFR', 'Ocean Freight'), (t.id('NILE'), 'AFR', 'AFR', 'Air Freight');
insert into md.mot (tenant_id, row_key, mot_code, mtc_code) select t.id('NILE'), 'MTC-' || x.mot, x.mot, x.mtc
  from (select distinct s.mot_code as mot, case when l.mode = 'AIR' then 'AFR' else 'OFR' end as mtc from public.shipments s join ops.leg l on l.shipment_id = s.id and l.seq = 1 where s.id in (t.id('L-1ST'), t.id('L-AIR'))) x;
select t.ok('master category', 'the list is in Master Data, and the list of modes says the category', (select count(*) from public.mdx_rows r where r.data ->> 'MTC_NAME' in ('Ocean Freight', 'Air Freight')) = 2
  and exists (select 1 from public.mdx_rows r where r.row_key like 'MTC-%' and r.data ->> 'MTC_CODE' = 'OFR'));
select t.refused('master category', 'a mode has a category of the list', $$update md.mot set mtc_code = 'XXX' where row_key like 'MTC-%'; set constraints all immediate$$, 'mot_mtc_code_fkey');
select t.refused('master category', 'equipment has none, its mode has it', $$update md.mot set mtc_code = 'OFR' where mot_code = 'T_SEA-T_BOX'$$, 'mot_mtc_code_check');
set role authenticated;
select t.as_person('manager');
select t.ok('master category', 'THE JOURNEY names it; AFR the category is not AFR the mode', t.journey('L-1ST') @> '{"category": {"code": "OFR", "name": "Ocean Freight"}}' and t.journey('L-AIR') @> '{"mot": "AFR", "category": {"code": "AFR", "name": "Air Freight"}}', t.journey('L-1ST')::text || t.journey('L-AIR')::text);
select t.as_person('sea_person');
select t.ok('master category', 'the service provider reads it too', public.fn_my_booking(t.id('L-1ST')) @> '{"category": {"code": "OFR"}}');
reset role;
update md.mtc set mtc_name = 'Sea Freight' where row_key = 'OFR' and tenant_id = t.id('NILE');
set role authenticated;
select t.as_person('manager');
select t.ok('master category', 'another name in Master Data is the name on the shipment', t.journey('L-1ST') #>> '{category,name}' = 'Sea Freight');
reset role;
