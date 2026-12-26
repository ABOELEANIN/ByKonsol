-- Production in a zone: material goes into work, products, scrap and losses come out, and the book of customs stays the same until a paper lets goods out.
set client_min_messages = warning;
insert into goods_services.goods_services (organization_uid, item_code, description, type_code, base_uom, status)
  select g.organization_uid, x.code, x.name, g.type_code, g.base_uom, 'DRAFT' from goods_services.goods_services g, (values ('C-LOC', 'Local yarn'), ('C-BY', 'Bran')) x (code, name) where g.item_code = 'C-MAT' on conflict do nothing;
create function t.order_id(no text) returns uuid language sql stable security definer as $$ select id from cst.zone_order where order_no = no $$;
create function t.order_sql(no text, more jsonb default '{}') returns text language sql stable as $$
  select t.zone('order_save', jsonb_build_object('order_no', no, 'regime', 'ECONOMIC_ZONE', 'item_code', 'C-OUT', 'planned', 100, 'started_on', current_date - 8) || more) $$;
create function t.move(no text, kind text, qty numeric, more jsonb default '{}') returns text language sql stable as $$
  select t.zone('move_save', jsonb_build_object('order_id', t.order_id(no), 'kind', kind, 'item_code', 'C-MAT', 'lot_no', 'M-1/1', 'qty', qty, 'moved_on', current_date - 5) || more) $$;
create function t.local(kind text, qty numeric, more jsonb default '{}') returns text language sql stable as $$
  select t.zone('move_save', jsonb_build_object('regime', 'ECONOMIC_ZONE', 'kind', kind, 'item_code', 'C-LOC', 'qty', qty, 'moved_on', current_date - 6, 'reference', 'INV-1') || more) $$;
create function t.order_step(no text, action text, more jsonb default '{}') returns text language sql stable as $$ select t.zone('order_step', jsonb_build_object('id', t.order_id(no), 'action', action) || more) $$;
create function t.last_move(k text) returns bigint language sql stable security definer as $$ select max(id) from cst.zone_move where kind = k and reverses_id is null $$;
create function t.undo(id bigint, why text default 'Typed wrong') returns text language sql stable as $$ select format('select public.fn_zone_move_undo(%s, %L)', id, why) $$;
create function t.place(lot text) returns numeric[] language sql as $$ select array[(l ->> 'book')::numeric, (l ->> 'in_store')::numeric, (l ->> 'in_work')::numeric, (l ->> 'in_products')::numeric, (l ->> 'waste')::numeric]
  from jsonb_array_elements(public.fn_zone_making() -> 'lots') l where l ->> 'lot_no' = lot $$;
create function t.goods(code text, k text) returns numeric language sql as $$ select (g ->> k)::numeric from jsonb_array_elements(public.fn_zone_making() -> 'goods') g where g ->> 'item_code' = code and g ->> 'regime' = 'ECONOMIC_ZONE' $$;
create function t.order_row(no text) returns jsonb language sql as $$ select o from jsonb_array_elements(public.fn_zone_making() -> 'orders') o where o ->> 'order_no' = no $$;
create function t.making_tables() returns text[] language sql immutable as $$ select '{cst.zone_order,cst.zone_move}'::text[] $$;

set role authenticated;
select t.as_person('manager');
do $$ begin perform t.import('M-1', 1000, 10000); perform t.into_site('M-1', 'EZ1'); end $$;
select t.ok('production', 'before any order everything is in the store', t.place('M-1/1') = '{1000,1000,0,0,0}', t.place('M-1/1')::text);

-- the order
select t.refused('production', 'an order outside a zone', t.order_sql('O-1', '{"regime": "BONDED"}'), 'Choose the zone');
select t.refused('wrong input', 'an order without its product', t.order_sql('O-1', '{"item_code": "NOTHING"}'), 'Choose the product');
select t.refused('production', 'an order of 0', t.order_sql('O-1', '{"planned": 0}'), 'more than 0');
select t.refused('production', 'an order that starts tomorrow', t.order_sql('O-1', jsonb_build_object('started_on', current_date + 1)), 'in the future');
select t.refused('production', 'an order that does not exist', t.order_sql('O-1', jsonb_build_object('id', gen_random_uuid())), 'Order not found');
reset role;
select t.breaks('save a production order', 'manager', t.order_sql('O-1'), 'cst.zone_order', t.making_tables());
set role authenticated;
select t.as_person('manager');
select t.refused('again', 'the same production order twice', t.order_sql('O-1'), 'already have an order');
select t.ok('works', 'a production order knows its bill of material', t.order_row('O-1') -> 'expected' -> 0 ->> 'item_code' = 'C-MAT' and (t.order_row('O-1') -> 'expected' -> 0 ->> 'qty')::numeric = 100 and t.order_row('O-1') ->> 'recipe_version' = '1', t.order_row('O-1')::text);
do $$ begin perform t.do(t.zone('order_save', jsonb_build_object('regime', 'ECONOMIC_ZONE', 'item_code', 'C-BY', 'planned', 1))); end $$;
select t.ok('production', 'an order without a number gets one, and without a bill of material nothing is expected', (select count(*) = 1 from jsonb_array_elements(public.fn_zone_making() -> 'orders') o where o ->> 'order_no' like 'PRD-%' and o -> 'expected' = '[]'));

-- local material, always with its paper
select t.refused('production', 'local material without its paper', t.local('LOCAL_IN', 50, '{"reference": ""}'), 'number of the paper');
select t.refused('production', 'local material outside a zone', t.local('LOCAL_IN', 50, '{"regime": "BONDED"}'), 'Choose the zone');
do $$ begin perform t.do(t.local('LOCAL_IN', 50)); end $$;
select t.refused('production', 'more local material leaves than there is', t.local('OUT', 51), 'Only 50 of C-LOC');
do $$ begin perform t.do(t.local('OUT', 10, jsonb_build_object('moved_on', current_date - 5))); end $$;
select t.ok('production', 'local material has a balance of its own', t.goods('C-LOC', 'on_hand') = 40 and t.goods('C-LOC', 'received') = 50 and t.goods('C-LOC', 'gone') = 10);

-- movements of an order
select t.refused('wrong input', 'a movement without a quantity', t.move('O-1', 'ISSUE', 0), 'more than 0');
select t.refused('production', 'a movement of an unknown kind', t.move('O-1', 'MAGIC', 1), 'Choose what happened');
select t.refused('production', 'a movement of no order', t.move('O-9', 'ISSUE', 1), 'Order not found');
select t.refused('production', 'a movement before the order', t.move('O-1', 'ISSUE', 1, jsonb_build_object('moved_on', current_date - 9)), 'The order starts on');
select t.refused('production', 'a lot of another regime', t.move('O-1', 'ISSUE', 1, '{"lot_no": "FZ-1/1"}'), 'Choose a lot');
select t.refused('production', 'goods that are not in the list', t.move('O-1', 'ISSUE', 1, '{"lot_no": "", "item_code": "NOTHING"}'), 'Choose the goods');
select t.refused('production', 'a product made of itself', t.move('O-1', 'ISSUE', 1, '{"lot_no": "", "item_code": "C-OUT"}'), 'not made of itself');
select t.refused('production', 'more than the lot has', t.move('O-1', 'ISSUE', 1001), 'Only 1000 of M-1/1');
reset role;
select t.breaks('take material into work', 'manager', t.move('O-1', 'ISSUE', 120), 'cst.zone_move', t.making_tables());
set role authenticated;
select t.as_person('manager');
select t.ok('works', 'material in work stays in the book of customs', t.place('M-1/1') = '{1000,880,120,0,0}' and t.balance('M-1') = 1000, t.place('M-1/1')::text);
select t.refused('again', 'the material that is in work is not taken twice', t.move('O-1', 'ISSUE', 881), 'Only 880 of M-1/1');
do $$ begin perform t.do(t.move('O-1', 'ISSUE', 20, '{"item_code": "C-LOC", "lot_no": ""}')); perform t.do(t.move('O-1', 'RETURN', 10)); perform t.do(t.move('O-1', 'SCRAP', 6)); perform t.do(t.move('O-1', 'LOSS', 4)); perform t.do(t.move('O-1', 'BYPRODUCT', 3, '{"item_code": "C-BY", "lot_no": ""}')); end $$;
select t.ok('production', 'returned, scrap and loss come out of the work', t.place('M-1/1') = '{1000,890,100,0,10}', t.place('M-1/1')::text);
select t.refused('production', 'more comes back than is in work', t.move('O-1', 'RETURN', 101), 'Only 100 of M-1/1 is in work');
select t.ok('production', 'local material in work and a by-product', t.goods('C-LOC', 'in_work') = 20 and t.goods('C-LOC', 'on_hand') = 20 and t.goods('C-BY', 'on_hand') = 3);
select t.refused('production', 'an order with movements keeps its product', t.order_sql('O-1', jsonb_build_object('id', t.order_id('O-1'), 'item_code', 'C-BY')), 'its zone and its product stay');
select t.refused('production', 'and does not start after them', t.order_sql('O-1', jsonb_build_object('id', t.order_id('O-1'), 'started_on', current_date)), 'cannot start after it');
select t.refused('production', 'a movement is never changed', 'delete from cst.zone_move', 'permission denied');

-- taking back
select t.refused('wrong input', 'take a movement back without a reason', t.undo(t.last_move('SCRAP'), ' '), 'Enter the reason');
select t.refused('production', 'take material back that became scrap', t.undo(t.last_move('ISSUE') - 1), 'Take the later movement back first');
reset role;
select t.breaks('take a movement back', 'manager', t.undo(t.last_move('SCRAP')), 'cst.zone_move', t.making_tables());
set role authenticated;
select t.as_person('manager');
select t.ok('works', 'a movement that is taken back counts no more and stays in the list', t.place('M-1/1') = '{1000,890,106,0,4}' and (select count(*) = 1 from jsonb_array_elements(t.order_row('O-1') -> 'moves') m where m ->> 'kind' = 'SCRAP' and (m ->> 'undone')::boolean), t.place('M-1/1')::text);
select t.refused('again', 'take a movement back twice', t.undo(t.last_move('SCRAP')), 'already taken back');
select t.refused('production', 'a movement that does not exist', t.undo(0), 'Movement not found');
do $$ begin perform t.do(t.move('O-1', 'SCRAP', 6)); end $$;
select t.refused('production', 'take local material back that was used', t.undo(t.last_move('LOCAL_IN')), 'Take the later movement back first');

-- finished
select t.refused('production', 'an order with movements is not cancelled', t.order_step('O-1', 'CANCEL', '{"note": "x"}'), 'Take the movements of this order back first');
select t.refused('wrong input', 'finish an order without a quantity', t.order_step('O-1', 'FINISH'), 'more than 0');
select t.refused('production', 'finish an order before its last movement', t.order_step('O-1', 'FINISH', jsonb_build_object('produced', 95, 'day', current_date - 6)), 'The last movement was on');
reset role;
select t.breaks('finish a production order', 'manager', t.order_step('O-1', 'FINISH', jsonb_build_object('produced', 95, 'day', current_date - 4)), 'cst.zone_order', t.making_tables());
set role authenticated;
select t.as_person('manager');
select t.ok('works', 'after the end the material is in the products', t.place('M-1/1') = '{1000,890,0,100,10}' and t.goods('C-OUT', 'on_hand') = 95 and t.goods('C-LOC', 'used') = 20, t.place('M-1/1')::text);
select t.ok('production', 'what was used beside what the bill of material says', (t.order_row('O-1') -> 'expected' -> 0 ->> 'qty')::numeric = 95 and (select (m ->> 'used')::numeric = 100 from jsonb_array_elements(t.order_row('O-1') -> 'materials') m where m ->> 'item_code' = 'C-MAT'));
select t.refused('again', 'finish an order twice', t.order_step('O-1', 'FINISH', '{"produced": 95}'), 'not possible now');
select t.refused('production', 'a finished order takes no material', t.move('O-1', 'ISSUE', 1), 'Only an open order');
select t.refused('production', 'nor is it changed', t.order_sql('O-1', jsonb_build_object('id', t.order_id('O-1'))), 'Only an open order');
select t.refused('production', 'nor is its movement taken back', t.undo(t.last_move('LOSS')), 'Only an open order');

-- what leaves: an export takes from the products, a destruction from the waste, a certificate from the products
do $$ begin perform t.do(t.used_sql(40, 'M-1/1')); perform t.do(t.out_sql('M-1/1', 7, 'DESTROYED', current_date)); end $$;
select t.ok('production', 'export and destruction leave the right place', t.place('M-1/1') = '{953,890,0,60,3}' and t.goods('C-OUT', 'exported') = 40 and t.goods('C-OUT', 'on_hand') = 55, t.place('M-1/1')::text);
do $$ begin perform t.do(t.cert('CC-M', '{"quantity": 30, "production_ref": "O-1", "lines": [{"kind": "FOREIGN", "item_code": "C-MAT", "lot_no": "M-1/1", "quantity": 32}]}')); perform t.as_person('approver');
  perform t.do(t.cert_step('CC-M', 'APPROVE', '{"note": "x"}')); perform t.allow(t.cert_id('CC-M')); perform t.do(t.cert_step('CC-M', 'RELEASE', '{"reference": "46-M"}')); perform t.as_person('manager'); end $$;
select t.ok('production', 'a certificate takes its parts out of the products', t.place('M-1/1') = '{921,890,0,28,3}' and t.goods('C-OUT', 'sold') = 30 and t.goods('C-OUT', 'on_hand') = 25, t.place('M-1/1')::text);
select t.refused('production', 'an order whose products left is not opened again', t.order_step('O-1', 'BACK', '{"note": "x"}'), 'moved on since');
select t.refused('production', 'opening an order again needs a reason', t.order_step('O-1', 'BACK'), 'Enter the reason');
do $$ begin perform t.do(t.cert_step('CC-M', 'BACK', '{"note": "x"}')); end $$;
select t.ok('production', 'sent back, the parts are in the products again', t.place('M-1/1') = '{953,890,0,60,3}', t.place('M-1/1')::text);
select t.ok('V5.0', '5: store, work, products and waste add up to the book of customs', (select bool_and((l ->> 'book')::numeric = (l ->> 'in_store')::numeric + (l ->> 'in_work')::numeric + (l ->> 'in_products')::numeric + (l ->> 'waste')::numeric) from jsonb_array_elements(public.fn_zone_making() -> 'lots') l));

-- a product goes into the next order; that order can be opened again and cancelled
do $$ begin perform t.do(t.order_sql('O-2', jsonb_build_object('item_code', 'C-BY', 'started_on', current_date - 1))); perform t.do(t.move('O-2', 'ISSUE', 5, jsonb_build_object('item_code', 'C-OUT', 'lot_no', '', 'moved_on', current_date - 1)));
  perform t.do(t.order_step('O-2', 'FINISH', '{"produced": 4}')); end $$;
select t.ok('production', 'a product of one order is the material of the next', t.goods('C-OUT', 'on_hand') = 50 and t.goods('C-OUT', 'used') = 5 and t.goods('C-BY', 'on_hand') = 7);
do $$ begin perform t.do(t.order_step('O-2', 'BACK', '{"note": "Wrong quantity"}')); end $$;
select t.ok('production', 'opened again, nothing is made', t.goods('C-BY', 'on_hand') = 3 and t.order_row('O-2') ->> 'produced' is null and t.goods('C-OUT', 'in_work') = 5);
do $$ begin perform t.do(t.undo(t.last_move('ISSUE'))); end $$;
select t.refused('production', 'an order without material is not finished', t.order_step('O-2', 'FINISH', '{"produced": 4}'), 'No material is in work');
do $$ begin perform t.do(t.order_step('O-2', 'CANCEL', '{"note": "Not needed"}')); end $$;
select t.refused('production', 'a cancelled order stays cancelled', t.order_step('O-2', 'FINISH', '{"produced": 4}'), 'not possible now');

-- a closed period
do $$ begin perform t.do(t.order_sql('O-4', '{"item_code": "C-BY"}')); perform t.do(t.move('O-4', 'ISSUE', 10)); perform t.do(t.order_step('O-4', 'FINISH', jsonb_build_object('produced', 9, 'day', current_date - 4)));
  perform t.do(t.order_step('O-4', 'BACK', '{"note": "x"}')); perform t.do(t.order_step('O-4', 'FINISH', jsonb_build_object('produced', 9, 'day', current_date - 4))); end $$;
do $$ begin perform t.do(t.period_new('ECONOMIC_ZONE', current_date - 100, current_date - 4)); end $$;
select t.ok('production', 'a period shows where the goods are', (select (x ->> 'in_products')::numeric = 110 and (x ->> 'waste')::numeric = 10 and (x ->> 'in_store')::numeric = 880 from jsonb_array_elements(public.fn_zone_period_lines(t.period('ECONOMIC_ZONE', current_date - 100))) x where x ->> 'lot_no' = 'M-1/1'));
do $$ begin perform t.do(t.zone('period_save', jsonb_build_object('id', t.period('ECONOMIC_ZONE', current_date - 100), 'lines', (select jsonb_agg(x || jsonb_build_object('counted', x -> 'book')) from jsonb_array_elements(public.fn_zone_period_lines(t.period('ECONOMIC_ZONE', current_date - 100))) x))));
  perform t.do(t.order_sql('O-3')); perform t.as_person('approver'); perform t.do(t.close_sql(current_date - 100, 'ECONOMIC_ZONE')); perform t.as_person('manager'); end $$;
select t.refused('production', 'no material on a day of a closed period', t.move('O-3', 'ISSUE', 1), 'closed until');
select t.refused('production', 'nor an end', t.order_step('O-4', 'BACK', '{"note": "x"}'), 'closed until');
do $$ begin perform t.do(t.undo(t.last_move('OUT'))); end $$;
select t.ok('production', 'a movement of a closed period is taken back today', t.goods('C-LOC', 'on_hand') = 30 and (select max(m.moved_on) = current_date from cst.zone_move m where m.kind = 'OUT'));

-- who may what
select t.as_person('purchaser');
select t.refused('no right', 'an internal user saves a production order', t.order_sql('O-9'), 'Only a manager');
select t.refused('no right', 'an internal user moves material', t.local('LOCAL_IN', 1), 'Only a manager');
select t.refused('no right', 'an internal user takes a movement back', t.undo(1), 'Only a manager');
select t.refused('no right', 'an internal user finishes an order', t.order_step('O-3', 'FINISH', '{"produced": 1}'), 'Only a manager');
select t.refused('production', 'an internal user does not read the production', 'select public.fn_zone_making()', 'for the Logistics Manager');
select t.ok('production', 'nor its tables', (select count(*) = 0 from cst.zone_order) and (select count(*) = 0 from cst.zone_move));
select t.as_person('other_manager');
select t.ok('production', 'another organization sees nothing of it', public.fn_zone_making() -> 'orders' = '[]' and public.fn_zone_making() -> 'outside' = '[]' and (select count(*) = 0 from cst.zone_order) and (select count(*) = 0 from cst.zone_move));
select t.refused('production', 'nor finishes its order', t.order_step('O-3', 'CANCEL', '{"note": "x"}'), 'Order not found|switched off');
reset role;
