-- Landed cost and the days of containers (programme V5.0, scenario 7).
set client_min_messages = warning;
insert into public.modules (code, name, direction, scope, family) select 'LCM', 'Landed cost', 'INBOUND', 'FOREIGN', 'COMPLIANCE' where not exists (select 1 from public.modules m where m.code::text = 'LCM');
create function t.kind(code text, basis text, treatment text, more jsonb default '{}') returns text language sql stable as $$
  select format('select public.fn_lcm_type_save(%L)', jsonb_build_object('charge_code', code, 'name', code, 'basis', basis, 'treatment', treatment, 'effective_from', current_date - 400) || more) $$;
create function t.cost(consignment text, code text, amount numeric, more jsonb default '{}') returns text language sql stable as $$
  select format('select public.fn_lcm_charge_save(%L)', jsonb_build_object('consignment', consignment, 'charge_code', code, 'stage', 'ESTIMATE', 'amount', amount, 'currency', 'EGP', 'charge_date', current_date - 5) || more) $$;
create function t.cost_id(consignment text, code text) returns bigint language sql stable security definer as $$ select max(id) from goods_services.landed_charge where consignment_ref = consignment and charge_code = code and reverses_id is null $$;
create function t.back_sql(id bigint, reason text default 'Wrong amount') returns text language sql stable as $$ select format('select public.fn_lcm_charge_reverse(%s, %L)', id, reason) $$;
create function t.lots(consignment text, k text) returns text language sql as $$ select string_agg(l ->> k, ' ' order by l ->> 'lot_no') from jsonb_array_elements(public.fn_lcm_file(consignment) -> 'lots') l $$;
create function t.part(consignment text, code text, k text default 'amount') returns text language sql as $$
  select string_agg(c ->> k, ' ' order by l ->> 'lot_no') from jsonb_array_elements(public.fn_lcm_file(consignment) -> 'lots') l, jsonb_array_elements(l -> 'charges') c where c ->> 'charge_code' = code $$;
create function t.box(ship text, no text, back int, more jsonb default '{}') returns text language sql stable as $$
  select format('select public.fn_lcm_unit_save(%L)', jsonb_strip_nulls(jsonb_build_object('shipment', t.id(ship), 'container_no', no, 'arrived_on', current_date - 20, 'returned_on', current_date - 20 + back, 'free_days', 5, 'per_day', 100, 'currency', 'EGP') || more)) $$;
create function t.box_id(no text) returns uuid language sql stable security definer as $$ select id from ops.consignment_unit where container_no = no $$;
create function t.landed_tables() returns text[] language sql immutable as $$ select '{goods_services.landed_charge,goods_services.landed_run,goods_services.landed_allocation}'::text[] $$;

set role authenticated;
select t.as_person('manager');
-- one consignment of three goods worth 60, 30 and 10 % of 1,000 USD (50,000 EGP)
do $$ begin perform t.import('L-1', 10, 600, (select jsonb_build_object('lines', jsonb_agg(jsonb_build_object('item_code', 'C-MAT', 'hs_code', '110100', 'quantity', 10, 'uom', 'KG', 'customs_value', v, 'origin_country', 'EG') order by v desc)) from unnest(array[600, 300, 100]) v));
  perform t.do(t.receive_no('L-1')); end $$;
select t.refused('landed cost', 'a module that is switched off', t.kind('FREIGHT', 'VALUE', 'STOCK'), 'switched off');
do $$ begin perform public.fn_module_save('LCM', true); end $$;
select t.refused('wrong input', 'a kind of cost without a proper code', t.kind('1', 'VALUE', 'STOCK'), 'begins with a letter');
select t.refused('landed cost', 'chargeable weight without its factor', t.kind('AIR', 'CHARGEABLE_WEIGHT', 'STOCK'), 'one cubic metre');
do $$ begin perform t.do(t.kind('FREIGHT', 'VALUE', 'STOCK')); perform t.do(t.kind('DEMURRAGE', 'VALUE', 'EXPENSE')); perform t.do(t.kind('VAT', 'VALUE', 'RECOVERABLE')); perform t.do(t.kind('CIF_FREIGHT', 'VALUE', 'INCLUDED')); perform t.do(t.kind('PORT', 'QUANTITY', 'STOCK')); perform t.do(t.kind('CRANE', 'GROSS_WEIGHT', 'STOCK')); end $$;
select t.ok('landed cost', 'goods from an import declaration belong to its consignment', exists (select 1 from jsonb_array_elements(public.fn_lcm_home() -> 'consignments') c where c ->> 'consignment' = 'L-1' and (c ->> 'goods')::numeric = 50000 and c ->> 'charges' = '0'), public.fn_lcm_home() ->> 'consignments');
select t.ok('landed cost', 'a consignment names its port of discharge, and no mode while no shipment is known', (select (c -> 'mots')::text || ' ' || (c #>> '{ports,0,code}') = '[] ' || (select discharge_place from cst.declaration where declaration_no = 'L-1')
  from jsonb_array_elements(public.fn_lcm_home() -> 'consignments') c where c ->> 'consignment' = 'L-1'), public.fn_lcm_home() ->> 'consignments');
select t.refused('wrong input', 'a cost of 0', t.cost('L-1', 'FREIGHT', 0), 'Enter an amount');
select t.refused('landed cost', 'a cost of an unknown consignment', t.cost('L-99', 'FREIGHT', 1), 'Consignment not found');
select t.refused('landed cost', 'a currency that does not exist', t.cost('L-1', 'FREIGHT', 1, '{"currency": "XXQ"}'), 'Enter a currency');
select t.refused('landed cost', 'a weight nobody entered is asked for', t.cost('L-1', 'CRANE', 100), 'cannot be divided');
reset role;
select t.breaks('save a cost', 'manager', t.cost('L-1', 'FREIGHT', 100000, '{"invoice_ref": "INV-1"}'), 'goods_services.landed_allocation', t.landed_tables());
set role authenticated;
select t.ok('V5.0', '7: freight of 100,000 over goods of 60, 30 and 10 % is 60,000 and 30,000 and 10,000', t.part('L-1', 'FREIGHT') = '60000.00 30000.00 10000.00', t.part('L-1', 'FREIGHT'));
select t.refused('again', 'the same invoice twice', t.cost('L-1', 'FREIGHT', 100000, '{"invoice_ref": "inv-1"}'), 'already entered');
do $$ begin perform t.do(t.cost('L-1', 'PORT', 100)); end $$;
select t.ok('landed cost', '100 over three equal goods still makes 100: the cent goes to one of them', (select sum((c ->> 'amount')::numeric) = 100 from jsonb_array_elements(public.fn_lcm_file('L-1') -> 'lots') l, jsonb_array_elements(l -> 'charges') c where c ->> 'charge_code' = 'PORT'), t.part('L-1', 'PORT'));

-- the duty comes from the declaration, and a missing one is not 0
reset role; delete from cst.declaration_tax where line_id = t.dline('L-1', 3); set role authenticated;
select t.ok('landed cost', 'while the duty is not known there is no total', (select l ->> 'total' is null and l -> 'duty' ->> 'state' = 'UNKNOWN' from jsonb_array_elements(public.fn_lcm_file('L-1') -> 'lots') l where l ->> 'lot_no' = 'L-1/3'));
do $$ begin perform t.do(t.rcv('payment', jsonb_build_object('declaration_id', t.decl('L-1'), 'paid_on', current_date - 10, 'payment_ref', 'R-L1', 'lines', (select jsonb_agg(jsonb_build_object('line_id', t.dline('L-1', n), 'amount', a)) from (values (1, 3000), (2, 1500), (3, 500)) v (n, a))))); end $$;
select t.ok('landed cost', 'goods, freight, port and the duty that was paid', (select (l ->> 'total')::numeric = 30000 + 60000 + (select (c ->> 'amount')::numeric from jsonb_array_elements(l -> 'charges') c where c ->> 'charge_code' = 'PORT') + 3000 and l -> 'duty' ->> 'state' = 'PAID' and round((l ->> 'total')::numeric / 10, 6) = (l ->> 'per_unit')::numeric
  from jsonb_array_elements(public.fn_lcm_file('L-1') -> 'lots') l where l ->> 'lot_no' = 'L-1/1'), t.lots('L-1', 'total'));

-- what is no cost of the goods is shown and not added
select t.keep('totals', md5(t.lots('L-1', 'total'))::uuid);
do $$ begin perform t.do(t.cost('L-1', 'DEMURRAGE', 1000)); perform t.do(t.cost('L-1', 'VAT', 7000)); perform t.do(t.cost('L-1', 'CIF_FREIGHT', 900)); end $$;
select t.ok('V5.0', '7: demurrage, a tax that comes back and freight that is already in the value do not raise the cost of the goods', md5(t.lots('L-1', 'total'))::uuid = t.id('totals') and t.part('L-1', 'DEMURRAGE') = '600.00 300.00 100.00' and t.lots('L-1', 'expenses') = '600.00 300.00 100.00', t.lots('L-1', 'total'));

-- the actual invoice takes the place of the estimate; taken back, the estimate counts again
do $$ begin perform t.do(t.cost('L-1', 'FREIGHT', 110000, '{"stage": "ACTUAL", "invoice_ref": "INV-2"}')); end $$;
select t.ok('landed cost', 'the actual cost takes the place of the estimate and shows the difference', t.part('L-1', 'FREIGHT') = '66000.00 33000.00 11000.00' and t.part('L-1', 'FREIGHT', 'variance') = '6000.00 3000.00 1000.00', t.part('L-1', 'FREIGHT'));
select t.refused('wrong input', 'take a cost back without a reason', t.back_sql(t.cost_id('L-1', 'FREIGHT'), ' '), 'Enter the reason');
reset role;
select t.breaks('take a cost back', 'manager', t.back_sql(t.cost_id('L-1', 'FREIGHT')), 'goods_services.landed_allocation', t.landed_tables());
set role authenticated;
select t.refused('again', 'take a cost back twice', t.back_sql(t.cost_id('L-1', 'FREIGHT')), 'already taken back');
select t.ok('landed cost', 'after an actual cost was taken back the estimate counts again', t.part('L-1', 'FREIGHT') = '60000.00 30000.00 10000.00' and md5(t.lots('L-1', 'total'))::uuid = t.id('totals'), t.part('L-1', 'FREIGHT'));
select t.ok('landed cost', 'both lines stay in the history', (select count(*) = 2 and sum(amount) = 0 from goods_services.landed_charge where consignment_ref = 'L-1' and charge_code = 'FREIGHT' and stage = 'ACTUAL'));
do $$ begin perform t.do(t.cost('L-1', 'FREIGHT', 50, jsonb_build_object('currency', 'USD', 'fx_rate', 50, 'item_code', 'C-MAT', 'lot_no', 'L-1/2'))); end $$;
select t.ok('landed cost', 'a cost of one lot goes to this lot alone, at its own rate', t.part('L-1', 'FREIGHT') = '60000.00 32500.00 10000.00', t.part('L-1', 'FREIGHT'));
select t.refused('landed cost', 'a kind of cost in use keeps its way to divide', t.kind('FREIGHT', 'QUANTITY', 'STOCK'), 'in use');

-- a refund lowers the cost once it was received, and only once
do $$ begin perform t.do(t.step('DB-1', 'DECIDE', '{"amount": 30000, "rejected": 10000, "reference": "A-7"}')); perform t.do(t.step('DB-1', 'RECEIVE', '{"amount": 25000, "reference": "B-7"}')); end $$;
select t.ok('V5.0', '7: a duty that came back is taken off once, and one that was only approved is not', (select (l ->> 'total')::numeric = 1000000 + 100000 - 25000 and (l -> 'duty' ->> 'refund_due')::numeric = 5000 from jsonb_array_elements(public.fn_lcm_file('P-1') -> 'lots') l limit 1), public.fn_lcm_file('P-1') ->> 'lots');
select t.ok('V5.0', '7: suspended duty is an obligation and no cost', (select l -> 'duty' ->> 'state' = 'SUSPENDED' and (l -> 'duty' ->> 'amount')::numeric > 0 and l ->> 'total' = l ->> 'goods' from jsonb_array_elements(public.fn_lcm_file('T-1') -> 'lots') l limit 1), public.fn_lcm_file('T-1') ->> 'lots');

-- two containers, each with its own return day
select t.ship('SHIP-L1');
select t.refused('wrong input', 'a container without a number', t.box('SHIP-L1', '', 8), 'number of the container');
select t.refused('landed cost', 'a number with a wrong check digit', t.box('SHIP-L1', 'MSCU1234567', 8), 'not a valid container number');
select t.refused('landed cost', 'a return before the arrival', t.box('SHIP-L1', 'MSCU1001008', -1), 'right order');
select t.refused('landed cost', 'a price without a currency', t.box('SHIP-L1', 'MSCU1001008', 8, '{"currency": null}'), 'currency of the price');
reset role;
select t.breaks('save a container', 'manager', t.box('SHIP-L1', 'MSCU 100100-8', 8), 'ops.consignment_unit', '{ops.consignment_unit,ops.shipment_cargo}');
set role authenticated;
select t.refused('again', 'the same container twice', t.box('SHIP-L1', 'mscu1001008', 8), 'already in the shipment');
do $$ begin perform t.do(t.box('SHIP-L1', 'MSCU1002004', 12)); end $$;
create function pg_temp.days(k text) returns text language sql as $$ select string_agg(u ->> k, ' ' order by u ->> 'container_no') from jsonb_array_elements(public.fn_lcm_units(t.id('SHIP-L1')) -> 'units') u $$;
select t.ok('V5.0', '7: two containers, 5 free days, 100 a day, back on day 8 and day 12: 300 and 700, together 1,000', pg_temp.days('amount') = '300.0000 700.0000' and (public.fn_lcm_units(t.id('SHIP-L1')) -> 'totals' -> 0 ->> 'amount')::numeric = 1000, public.fn_lcm_units(t.id('SHIP-L1'))::text);
do $$ begin perform t.do(t.box('SHIP-L1', 'MSCU1003000', 0, '{"returned_on": null}')); end $$;
select t.ok('V5.0', '7: a container that is not back runs until today, and takes no day of another one', pg_temp.days('charged_days') = '3 7 15' and pg_temp.days('running') = 'false false true', pg_temp.days('charged_days'));
do $$ begin perform t.do(t.box('SHIP-L1', 'MSCU1003000', 5, jsonb_build_object('id', t.box_id('MSCU1003000')))); end $$;
select t.ok('landed cost', 'back on the last free day it costs nothing', pg_temp.days('amount') = '300.0000 700.0000 0' and (public.fn_lcm_units(t.id('SHIP-L1')) ->> 'unknown')::int = 0, pg_temp.days('amount'));
select t.refused('landed cost', 'one shipment has prices in one currency', t.box('SHIP-L1', 'MSCU1004007', 5, '{"currency": "USD"}'), 'are in EGP');
reset role;
select t.ok('V5.0', '7: MY MAP counts each container by its own day as well', ops.fn_port_days(t.id('SHIP-L1')) -> 'boxes' ->> 'cost' = '1000.0000', ops.fn_port_days(t.id('SHIP-L1'))::text);
select t.ok('My MAP', 'each container has its own timers: the free days end at the end of the last one, and the days charged after its return are its own',
  (select string_agg((e ->> 'over') || ' ' || (((e ->> 'ends')::timestamptz - (e ->> 'back')::timestamptz) < interval '0') || ' ' || (e ->> 'out' is not null), ', ' order by e ->> 'no') from jsonb_array_elements(ops.fn_port_days(t.id('SHIP-L1')) -> 'each') e) = '3 true true, 7 true true, 0 false true', (ops.fn_port_days(t.id('SHIP-L1')) -> 'each')::text);
-- a contract gives a price for 40 feet: a container written as CNDYGP-40HC gets it too (tried and taken back)
do $$
declare v_c uuid := gen_random_uuid(); v_l uuid := gen_random_uuid(); v_s uuid := t.id('SHIP-L1'); v_got text;
begin
  insert into ops.contract (id, tenant_id, party_kind, party_name, contract_no, currency, valid_from) select v_c, tenant_id, 'VOCC', 'Line', 'C-40', 'USD', '2020-01-01' from public.shipments where id = v_s;
  insert into ops.tariff_line (id, contract_id, svc_code, container_size, free_days, basis) values (v_l, v_c, 'DDEM', '40', 2, 'CONTAINER');
  insert into ops.tariff_step (line_id, from_day, per_day) values (v_l, 1, 50);
  insert into ops.shipment_cargo (shipment_id, tenant_id, demurrage_contract_id) select v_s, tenant_id, v_c from public.shipments where id = v_s
    on conflict (shipment_id) do update set demurrage_contract_id = v_c, free_days = null, demurrage_per_day = null;
  update ops.consignment_unit set size_type = 'CNDYGP-40HC', free_days = null, per_day = null where shipment_id = v_s;
  select string_agg(distinct free_days || ' ' || currency || ' ' || source || ' ' || (amount = charged_days * 50), ', ') into v_got from ops.fn_unit_days(v_s);
  raise exception 'got:%', v_got;
exception when raise_exception then
  perform t.ok('landed cost', 'a contract price for 40 feet counts for a container written as CNDYGP-40HC', sqlerrm = 'got:2 USD Line C-40 true', sqlerrm);
end $$;
set role authenticated;

-- goods that come later get their share when the costs are divided again
do $$ begin perform t.do('select public.fn_lcm_recalculate(''L-1'')'); end $$;
select t.ok('landed cost', 'dividing again changes nothing when nothing is new', t.part('L-1', 'FREIGHT') = '60000.00 32500.00 10000.00' and public.fn_lcm_file('L-1') ->> 'recalculate' = 'false');

-- kinds of cost and the services of Goods & Services
create function pg_temp.kind_of(code text) returns jsonb language sql as $$ select k from jsonb_array_elements(public.fn_lcm_home() -> 'types') k where k ->> 'charge_code' = code $$;
select t.refused('wrong input', 'a kind of cost with goods in place of a service', t.kind('INSURANCE', 'VALUE', 'STOCK', '{"service": "C-MAT"}'), 'Choose a service');
do $$ begin perform t.do(t.kind('INSURANCE', 'VALUE', 'STOCK', '{"service": "+"}')); end $$;
select t.ok('landed cost', 'a new kind of cost makes its service', pg_temp.kind_of('INSURANCE') ->> 'service' = 'SRV-INSURANCE' and pg_temp.kind_of('INSURANCE') ->> 'service_name' = 'INSURANCE'
  and exists (select 1 from goods_services.goods_services g join goods_services.goods_services_service s using (organization_uid, item_code) where g.item_code = 'SRV-INSURANCE' and g.is_service and g.type_code = 'SERVICE' and g.status = 'ACTIVE' and g.is_purchasable), pg_temp.kind_of('INSURANCE')::text);
select t.ok('landed cost', 'and the list of services has it', public.fn_lcm_home() -> 'services' @> '[{"code": "SRV-INSURANCE"}]');
do $$ begin perform t.do(t.kind('INSURANCE', 'VALUE', 'STOCK', '{"name": "Cargo insurance"}')); end $$;
select t.ok('landed cost', 'saved without a service, it keeps the one it has', pg_temp.kind_of('INSURANCE') ->> 'service' = 'SRV-INSURANCE' and pg_temp.kind_of('INSURANCE') ->> 'name' = 'Cargo insurance');
do $$ begin perform t.do(t.kind('FREIGHT', 'VALUE', 'STOCK', '{"service": "+"}')); end $$;
select t.ok('landed cost', 'a kind in use can get a service', pg_temp.kind_of('FREIGHT') ->> 'service' = 'SRV-FREIGHT' and (pg_temp.kind_of('FREIGHT') ->> 'used')::boolean);
select t.refused('landed cost', 'but not another way to divide', t.kind('FREIGHT', 'QUANTITY', 'STOCK'), 'only its name and its service');
select t.refused('landed cost', 'a service that is used by a kind of cost stays a service', $$select public.fn_itemx_save(null, 'SRV-FREIGHT', '{"item": {"is_service": false}}')$$, 'uses this service');
do $$ begin perform t.do(t.kind('INSURANCE', 'VALUE', 'STOCK', '{"service": ""}')); end $$;
select t.ok('landed cost', 'a kind of cost can do without a service', pg_temp.kind_of('INSURANCE') -> 'service' = 'null');
select t.ok('landed cost', 'a service changes no divided cost', t.part('L-1', 'FREIGHT') = '60000.00 32500.00 10000.00');

-- who may what
select t.as_person('purchaser');
select t.refused('no right', 'an internal user saves a cost', t.cost('L-1', 'FREIGHT', 1), 'Only a manager');
select t.refused('no right', 'an internal user takes a cost back', t.back_sql(t.cost_id('L-1', 'PORT')), 'Only a manager');
select t.refused('no right', 'an internal user saves a container', t.box('SHIP-L1', 'MSCU1005003', 8), 'Only a manager');
select t.refused('landed cost', 'an internal user does not open the page', 'select public.fn_lcm_home()', 'for the Logistics Manager');
select t.as_person('other_manager');
select t.ok('landed cost', 'another organization sees nothing of it', not exists (select 1 from jsonb_array_elements(public.fn_lcm_home() -> 'consignments') c where c ->> 'consignment' = 'L-1'));
select t.refused('landed cost', 'nor its file', 'select public.fn_lcm_file(''L-1'')', 'not found');
select t.refused('landed cost', 'nor its containers', format('select public.fn_lcm_units(%L)', t.id('SHIP-L1')), 'not found');
reset role;
