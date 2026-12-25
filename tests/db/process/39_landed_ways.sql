-- Landed cost, second part (programme V5.0): ways to divide, stages, prices of contracts, container days as a cost, reports.
set client_min_messages = warning;
create function t.pack(lot text, more jsonb default '{}') returns text language sql stable as $$ select format('select public.fn_lcm_packing_save(%L)', jsonb_build_object('item_code', 'C-MAT', 'lot_no', lot) || more) $$;
create function t.inside(box text, feet int, qty numeric) returns jsonb language sql immutable as $$ select jsonb_build_object('container_no', box, 'feet', feet, 'qty', qty) $$;
create function t.days_cost(ship text, more jsonb default '{}') returns text language sql stable as $$ select format('select public.fn_lcm_days_save(%L)', jsonb_build_object('shipment', t.id(ship), 'consignments', '["W-1"]'::jsonb, 'charge_code', 'BOXDAYS') || more) $$;
create function t.price(basis text, price numeric, more jsonb default '{}') returns text language sql stable as $$
  select format('select public.fn_lcm_price_save(%L)', jsonb_build_object('contract_id', t.id('W-CONTRACT'), 'charge_code', 'QUOTED', 'basis', basis, 'price', price) || more) $$;
create function t.use_price(k text, more jsonb default '{}') returns text language sql stable as $$ select format('select public.fn_lcm_price_use(%L)', jsonb_build_object('price_id', t.id(k), 'consignment', 'W-1') || more) $$;
create function t.offer(k text, consignment text default 'W-1') returns jsonb language sql as $$ select o from jsonb_array_elements(public.fn_lcm_file(consignment) -> 'offers') o where o ->> 'price_id' = t.id(k)::text $$;
create function t.live(p_source text) returns text language sql security definer as $$
  select string_agg(c.stage || ' ' || trim_scale(c.amount), ', ' order by c.id) from goods_services.landed_charge c where c.source like p_source || '%' and c.reverses_id is null and not exists (select 1 from goods_services.landed_charge r where r.reverses_id = c.id) $$;

set role authenticated;
select t.as_person('manager');
do $$ begin
  perform t.import('W-1', 10, 600, (select jsonb_build_object('lines', jsonb_agg(jsonb_build_object('item_code', 'C-MAT', 'hs_code', '110100', 'quantity', 10, 'uom', 'KG', 'customs_value', v, 'origin_country', 'EG') order by v desc)) from unnest(array[600, 300, 100]) v));
  perform t.import('W-2', 10, 1000); perform t.do(t.receive_no('W-1')); perform t.do(t.receive_no('W-2'));
  perform t.do(t.kind('BYBOX', 'CONTAINER', 'STOCK')); perform t.do(t.kind('BYTEU', 'TEU', 'STOCK')); perform t.do(t.kind('BYORDER', 'ORDER', 'STOCK')); perform t.do(t.kind('BYPACK', 'PACKAGES', 'STOCK'));
  perform t.do(t.kind('STAGED', 'VALUE', 'STOCK')); perform t.do(t.kind('QUOTED', 'VALUE', 'STOCK')); perform t.do(t.kind('BOXDAYS', 'VALUE', 'EXPENSE')); perform t.do(t.kind('SHARED', 'VALUE', 'STOCK'));
end $$;

-- a mix
select t.refused('landed cost', 'a mix of one way', t.kind('MIXED', 'MIX', 'STOCK', '{"mix": [{"basis": "VALUE", "pct": 100}]}'), 'at least two ways');
select t.refused('landed cost', 'a mix that makes 90 %', t.kind('MIXED', 'MIX', 'STOCK', '{"mix": [{"basis": "VALUE", "pct": 50}, {"basis": "CONTAINER", "pct": 40}]}'), 'make 100 %');
select t.refused('landed cost', 'a mix inside a mix', t.kind('MIXED', 'MIX', 'STOCK', '{"mix": [{"basis": "VALUE", "pct": 50}, {"basis": "MIX", "pct": 50}]}'), 'each way of a mix once');
do $$ begin perform t.do(t.kind('MIXED', 'MIX', 'STOCK', '{"mix": [{"basis": "VALUE", "pct": 50}, {"basis": "CONTAINER", "pct": "50"}]}')); end $$;

-- how the goods are packed: container A holds lot 1 and 2, container B lot 3
select t.refused('landed cost', 'a cost by container while nobody said what is in which container', t.cost('W-1', 'BYBOX', 3000), 'cannot be divided');
select t.refused('wrong input', 'a container that does not hold the whole lot', t.pack('W-1/1', jsonb_build_object('containers', jsonb_build_array(t.inside('MSCU1001008', 40, 9)))), 'hold 9 of 10');
select t.refused('landed cost', 'a container number with a wrong check digit', t.pack('W-1/1', jsonb_build_object('containers', jsonb_build_array(t.inside('MSCU1001009', 40, 10)))), 'not a valid container number');
select t.refused('again', 'the same container twice for one lot', t.pack('W-1/1', jsonb_build_object('containers', jsonb_build_array(t.inside('MSCU1001008', 40, 5), t.inside('mscu 100100-8', 40, 5)))), 'in the list twice');
select t.refused('landed cost', 'packing of a lot that does not exist', t.pack('W-9/1'), 'Choose a lot');
reset role;
select t.breaks('save the packing', 'manager', t.pack('W-1/1', jsonb_build_object('packages', 10, 'order_ref', 'PO-1', 'containers', jsonb_build_array(t.inside('MSCU 100100-8', 40, 10)))), 'goods_services.lot_container', '{goods_services.lot_packing,goods_services.lot_container}');
set role authenticated;
select t.refused('landed cost', 'one container with two sizes', t.pack('W-1/2', jsonb_build_object('containers', jsonb_build_array(t.inside('MSCU1001008', 20, 10)))), 'another size');
do $$ begin
  perform t.do(t.pack('W-1/2', jsonb_build_object('packages', 5, 'order_ref', 'po-1', 'containers', jsonb_build_array(t.inside('MSCU1001008', 40, 10)))));
  perform t.do(t.pack('W-1/3', jsonb_build_object('packages', 5, 'order_ref', 'PO-2', 'containers', jsonb_build_array(t.inside('MSCU1002004', 20, 10)))));
  perform t.do(t.cost('W-1', 'BYBOX', 3000)); perform t.do(t.cost('W-1', 'BYTEU', 3000)); perform t.do(t.cost('W-1', 'BYORDER', 3000)); perform t.do(t.cost('W-1', 'BYPACK', 3000)); perform t.do(t.cost('W-1', 'MIXED', 2000));
end $$;
select t.ok('landed cost', 'by container: each one carries the same, and its goods share it by value', t.part('W-1', 'BYBOX') = '1000.00 500.00 1500.00', t.part('W-1', 'BYBOX'));
select t.ok('landed cost', 'by TEU: 40 feet count twice as much as 20 feet', t.part('W-1', 'BYTEU') = '1333.33 666.67 1000.00', t.part('W-1', 'BYTEU'));
select t.ok('landed cost', 'by purchase order: PO-1 with two lots carries as much as PO-2 with one', t.part('W-1', 'BYORDER') = '1000.00 500.00 1500.00', t.part('W-1', 'BYORDER'));
select t.ok('landed cost', 'by packages', t.part('W-1', 'BYPACK') = '1500.00 750.00 750.00', t.part('W-1', 'BYPACK'));
select t.ok('landed cost', 'half by value and half by container', t.part('W-1', 'MIXED') = '933.33 466.67 600.00', t.part('W-1', 'MIXED'));
do $$ begin perform t.do(t.pack('W-1/3', jsonb_build_object('packages', 15, 'order_ref', 'PO-2', 'containers', jsonb_build_array(t.inside('MSCU1002004', 20, 10))))); end $$;
select t.ok('landed cost', 'other packing divides the costs again at once', t.part('W-1', 'BYPACK') = '1000.00 500.00 1500.00', t.part('W-1', 'BYPACK'));
select t.refused('landed cost', 'packing that a cost needs cannot be emptied', t.pack('W-1/3', '{"packages": 15, "order_ref": "PO-2"}'), 'cannot be divided');

-- one invoice for two consignments
do $$ begin perform t.do(t.cost('W-1', 'SHARED', 1000.01, '{"also": ["W-2"], "stage": "ACTUAL", "invoice_ref": "ONE-1"}')); end $$;
select t.ok('landed cost', 'one invoice over two consignments of the same value: every cent is in one of them', (select string_agg(trim_scale(amount)::text, ' ' order by amount) = '500 500.01' and count(distinct invoice_group) = 1 from goods_services.landed_charge where invoice_ref = 'ONE-1'));
select t.refused('again', 'one of the two gets the same invoice again', t.cost('W-2', 'SHARED', 5, '{"stage": "ACTUAL", "invoice_ref": "one-1"}'), 'already entered');
select t.refused('landed cost', 'an invoice for a consignment nobody has', t.cost('W-1', 'SHARED', 5, '{"also": ["W-9"]}'), 'Consignment not found');
select t.refused('landed cost', 'by container while the containers of one consignment are not known', t.cost('W-1', 'BYBOX', 5, '{"also": ["W-2"]}'), 'cannot be divided over these consignments');
do $$ begin perform t.do(t.pack('W-2/1', jsonb_build_object('containers', jsonb_build_array(t.inside('MSCU1002004', 20, 10))))); perform t.do(t.cost('W-1', 'BYBOX', 3000, '{"also": ["W-2"], "stage": "ACTUAL", "invoice_ref": "ONE-2"}')); end $$;
select t.ok('landed cost', 'a container that two consignments share counts once', (select string_agg(consignment_ref || ' ' || trim_scale(amount), ', ' order by consignment_ref) = 'W-1 1636.36, W-2 1363.64' from goods_services.landed_charge where invoice_ref = 'ONE-2'));
do $$ begin perform t.do(t.back_sql(t.cost_id('W-2', 'SHARED'))); end $$;
select t.ok('landed cost', 'an invoice is taken back in all its consignments', t.part('W-1', 'SHARED') is null and t.part('W-2', 'SHARED') is null);

-- from the budget to the invoice: the most certain stage counts, the budget stays beside it
do $$ begin perform t.do(t.cost('W-2', 'STAGED', 900, '{"stage": "BUDGET"}')); end $$;
select t.ok('landed cost', 'with a budget alone the budget counts, and says so', t.part('W-2', 'STAGED') = '900.00' and t.part('W-2', 'STAGED', 'stage') = 'BUDGET');
do $$ begin perform t.do(t.cost('W-2', 'STAGED', 1000, '{"stage": "ACCRUED"}')); perform t.do(t.cost('W-2', 'STAGED', 950, '{"stage": "COMMITTED"}')); perform t.do(t.cost('W-2', 'STAGED', 800, '{"stage": "QUOTE"}')); end $$;
select t.ok('landed cost', 'what is accrued counts more than what was ordered, quoted or budgeted, in any order of entry', t.part('W-2', 'STAGED') = '1000.00' and t.part('W-2', 'STAGED', 'stage') = 'ACCRUED' and t.part('W-2', 'STAGED', 'budget') = '900.00');
do $$ begin perform t.do(t.cost('W-2', 'STAGED', 1010, '{"stage": "ACTUAL"}')); end $$;
select t.ok('landed cost', 'the invoice takes the place of all of them', t.part('W-2', 'STAGED') = '1010.00' and t.part('W-2', 'STAGED', 'stage') = 'ACTUAL');
select t.refused('landed cost', 'a stage that does not exist', t.cost('W-2', 'STAGED', 1, '{"stage": "GUESS"}'), 'Choose a stage');

-- the days of the containers become a cost
select t.ship('SHIP-W');
do $$ begin perform t.do(t.box('SHIP-W', 'MSCU1001008', 5)); end $$;
select t.refused('landed cost', 'containers that cost nothing', t.days_cost('SHIP-W'), 'costs anything yet');
do $$ begin perform t.do(t.box('SHIP-W', 'MSCU1001008', 8, jsonb_build_object('id', (select id from ops.consignment_unit where shipment_id = t.id('SHIP-W'))))); perform t.do(t.box('SHIP-W', 'MSCU1002004', 12, '{"returned_on": null}')); end $$;
select t.refused('wrong input', 'container days without a consignment', t.days_cost('SHIP-W', '{"consignments": []}'), 'Choose the consignment');
reset role;
select t.breaks('take over the container days', 'manager', t.days_cost('SHIP-W'), 'goods_services.landed_allocation', t.landed_tables());
set role authenticated;
select t.ok('landed cost', 'the days so far are an accrued cost while a container is out: 300 and 1,500', t.live('DAYS') = 'ACCRUED 1800' and t.part('W-1', 'BOXDAYS') = '1080.00 540.00 180.00', t.live('DAYS'));
do $$ begin perform t.do(t.days_cost('SHIP-W')); end $$;
select t.ok('again', 'the same container days are one cost', t.live('DAYS') = 'ACCRUED 1800' and (select count(*) = 1 from goods_services.landed_charge where source like 'DAYS%'));
do $$ begin perform t.do(t.box('SHIP-W', 'MSCU1002004', 12, jsonb_build_object('id', (select id from ops.consignment_unit where shipment_id = t.id('SHIP-W') and container_no = 'MSCU1002004')))); end $$;
select t.ok('landed cost', 'when the last container is back the cost corrects itself and is final: 300 and 700', t.live('DAYS') = 'ACTUAL 1000' and public.fn_lcm_units(t.id('SHIP-W')) -> 'booked' ->> 'current' = 'true', t.live('DAYS'));
select t.ok('landed cost', 'the days are a cost of the period: the goods cost the same', (select bool_and(c ->> 'treatment' = 'EXPENSE') from jsonb_array_elements(public.fn_lcm_file('W-1') -> 'lots') l, jsonb_array_elements(l -> 'charges') c where c ->> 'charge_code' = 'BOXDAYS'));

-- prices of a contract
do $$ begin perform t.keep('W-CONTRACT', public.fn_contract_save(null, jsonb_build_object('party_kind', 'FORWARDER', 'party_name', 'Test Forwarder', 'contract_no', 'C-1', 'valid_from', current_date - 100, 'currency', 'EGP')));
  perform t.keep('W-OLD', public.fn_contract_save(null, jsonb_build_object('party_kind', 'FORWARDER', 'party_name', 'Test Forwarder', 'contract_no', 'C-0', 'valid_from', current_date - 100, 'valid_to', current_date - 50, 'currency', 'EGP'))); end $$;
select t.refused('wrong input', 'a price of 0', t.price('CONTAINER', 0), 'price above 0');
select t.refused('landed cost', 'a price for a kind of cost that does not exist', t.price('CONTAINER', 5, '{"charge_code": "NOPE"}'), 'Choose a kind of cost');
select t.refused('landed cost', 'a price per day without free days', t.price('CONTAINER_DAY', 5), 'Free days');
select t.refused('landed cost', 'a price for a port that does not exist', t.price('CONTAINER', 5, '{"port_code": "XXXXX"}'), 'does not exist');
reset role;
select t.breaks('save a price of a contract', 'manager', t.price('CONTAINER', 700, '{"feet": 40}'), 'ops.contract_price', '{ops.contract_price}');
set role authenticated;
do $$ begin perform t.keep('P-BOX', (select id from ops.contract_price where basis = 'CONTAINER')); perform t.keep('P-TEU', t.do(t.price('TEU', 100))::uuid); perform t.keep('P-PCT', t.do(t.price('VALUE_PCT', 0.5, '{"minimum": 400}'))::uuid);
  perform t.keep('P-KG', t.do(t.price('KG', 2))::uuid); perform t.keep('P-DAY', t.do(t.price('CONTAINER_DAY', 10, '{"free_days": 3}'))::uuid); perform t.keep('P-OLD', t.do(t.price('CONSIGNMENT', 10, jsonb_build_object('contract_id', t.id('W-OLD'))))::uuid);
  perform t.keep('P-PORT', t.do(t.price('CONSIGNMENT', 10, jsonb_build_object('port_code', (select min(u.unl_code) from md.unl u))))::uuid); end $$;
select t.ok('landed cost', 'a price per 40 feet counts the one container of this size, a price per TEU counts three', (t.offer('P-BOX') ->> 'amount')::numeric = 700 and (t.offer('P-TEU') ->> 'amount')::numeric = 300, t.offer('P-TEU')::text);
select t.ok('landed cost', 'half a percent of 50,000 is 250, the lowest amount of the contract is 400', (t.offer('P-PCT') ->> 'amount')::numeric = 400);
select t.ok('landed cost', 'a price per kg or per day has no amount while the weight or the days are not known', t.offer('P-KG') ->> 'amount' is null and t.offer('P-DAY') ->> 'amount' is null and t.offer('P-DAY') is not null);
select t.ok('landed cost', 'a contract that had ended and one of another port are not offered', t.offer('P-OLD') is null and t.offer('P-PORT') is null);
select t.refused('landed cost', 'use a price that cannot be worked out', t.use_price('P-KG'), 'cannot be worked out yet');
select t.refused('wrong input', 'a price of a contract as an invoice', t.use_price('P-BOX', '{"stage": "ACTUAL"}'), 'is no invoice');
reset role;
select t.breaks('use a price of a contract', 'manager', t.use_price('P-BOX'), 'goods_services.landed_allocation', t.landed_tables());
set role authenticated;
do $$ begin perform t.do(t.use_price('P-BOX')); end $$;
select t.ok('again', 'the same price is used once', t.live('PRICE') = 'ESTIMATE 700' and t.part('W-1', 'QUOTED') = '420.00 210.00 70.00', t.live('PRICE'));
select t.refused('landed cost', 'a price that costs were worked out with is not written over', t.price('CONTAINER', 800, jsonb_build_object('feet', 40, 'id', t.id('P-BOX'))), 'Enter a later day');
do $$ begin perform t.do(t.back_sql(t.cost_id('W-1', 'QUOTED'))); perform t.do(t.price('CONTAINER', 800, jsonb_build_object('feet', 40, 'id', t.id('P-BOX')))); perform t.do(t.use_price('P-BOX', '{"stage": "COMMITTED"}')); end $$;
select t.ok('landed cost', 'once the cost is taken back, the price is corrected and used again', t.live('PRICE') = 'COMMITTED 800' and (t.offer('P-BOX') ->> 'booked')::numeric = 800, t.live('PRICE'));
do $$ begin perform t.do(format('select public.fn_lcm_price_delete(%L)', t.id('P-PORT'))); end $$;
select t.refused('again', 'a price is deleted twice', format('select public.fn_lcm_price_delete(%L)', t.id('P-PORT')), 'Price not found');
-- storage: the days between the arrival and the way out of the port
reset role;
update cst.declaration set shipment_id = t.id('SHIP-W') where declaration_no = 'W-1';
update ops.consignment_unit set left_on = arrived_on + case container_no when 'MSCU1001008' then 4 else 10 end where shipment_id = t.id('SHIP-W');
set role authenticated;
select t.ok('landed cost', 'storage of 10 a day after 3 free days: 1 day and 7 days are 80', (t.offer('P-DAY') ->> 'amount')::numeric = 80, t.offer('P-DAY')::text);

-- the report
create function pg_temp.report() returns jsonb language sql as $$ select public.fn_lcm_report(current_date - 30, current_date) $$;
create function pg_temp.sum_of(k text, consignment text default 'W-1') returns numeric language sql as $$ select round(sum((l ->> k)::numeric), 2) from jsonb_array_elements(pg_temp.report() -> 'lots') l where l ->> 'consignment' = consignment $$;
select t.ok('landed cost', 'the report carries the costs of the page', pg_temp.sum_of('cost') = (select sum((c ->> 'amount')::numeric) from jsonb_array_elements(public.fn_lcm_file('W-1') -> 'lots') l, jsonb_array_elements(l -> 'charges') c), pg_temp.sum_of('cost')::text);
select t.ok('landed cost', 'and counts a container once, also when two consignments share it', (select round(sum((l ->> 'boxes')::numeric), 6) = 2 and round(sum((l ->> 'teu')::numeric), 6) = 3 from jsonb_array_elements(pg_temp.report() -> 'lots') l), pg_temp.sum_of('boxes')::text);
select t.ok('landed cost', 'budget and invoice stand beside each other', pg_temp.sum_of('budget', 'W-2') = 900 and pg_temp.sum_of('actual', 'W-2') = 1010 + 1363.64);
select t.refused('landed cost', 'a report that ends before it starts', 'select public.fn_lcm_report(current_date, current_date - 1)', 'first and the last day');

-- who may what
select t.as_person('purchaser');
select t.refused('no right', 'an internal user saves the packing', t.pack('W-1/1'), 'Only a manager');
select t.refused('no right', 'an internal user takes over container days', t.days_cost('SHIP-W'), 'Only a manager');
select t.refused('no right', 'an internal user saves a price of a contract', t.price('TEU', 1), 'Only a manager');
select t.refused('no right', 'an internal user uses a price', t.use_price('P-BOX'), 'Only a manager');
select t.refused('landed cost', 'an internal user reads no report', 'select pg_temp.report()', 'for the Logistics Manager');
select t.as_person('other_manager');
do $$ begin perform public.fn_module_save('LCM', true); end $$;
select t.refused('no right', 'another organization saves the packing', t.pack('W-1/1'), 'Choose a lot');
select t.refused('no right', 'another organization takes over container days', t.days_cost('SHIP-W'), 'Shipment not found');
select t.refused('no right', 'another organization uses the contract', t.price('TEU', 1), 'Contract not found');
select t.refused('no right', 'another organization uses a price', t.use_price('P-BOX'), 'Price not found');
select t.ok('landed cost', 'another organization sees none of it', not exists (select 1 from jsonb_array_elements(pg_temp.report() -> 'lots') l where l ->> 'consignment' like 'W-%') and not exists (select 1 from ops.contract_price) and not exists (select 1 from goods_services.lot_packing));
do $$ begin perform public.fn_module_save('LCM', false); end $$;
reset role;
