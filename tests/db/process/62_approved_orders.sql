-- The boundary of the system (docs/adr/0019): inbound starts from an approved purchase order, outbound from an approved sales order.
-- The approval is given in the system the order comes from; here it is kept, and nothing starts without it.
set client_min_messages = warning;
insert into public.modules (id, code, name, direction, scope) values (t.keep('up_out', gen_random_uuid()), 'FOU', 'Foreign Outbound', 'OUTBOUND', 'FOREIGN');
create function t.up_sql(no text, more jsonb default '{}', kind text default 'PO') returns text language sql stable as $$ select format('select public.fn_save_orders(%L, %L)', kind, jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('id', (select id from t.ids where k = no), 'order_no', no, 'order_date', current_date - 9, 'currency', 'EGP', 'stakeholder_id', t.id('DELTA'),
  'lines', jsonb_build_array(jsonb_build_object('line_no', 1, 'item_code', 'FLOUR', 'description_en', 'Flour', 'uom', 'KG', 'qty', 10, 'unit_price', 1)))) || more)) $$;
create function t.up_goods(no text, qty numeric, ship text default 'UP-IN') returns text language sql stable security definer as $$ select format('select public.fn_order_ship(%L, %L, %L)', coalesce((select id from public.purchase_order_lines where order_id = t.id(no)), (select id from public.sales_order_lines where order_id = t.id(no))), t.id(ship), $2) $$;
create function t.up(no text) returns text language sql stable security definer as $$ select concat_ws(' ', o.approved_on, o.approved_by, o.approval_ref) from public.purchase_orders o where o.order_no = no $$;
create function t.up_ship(k text, module text) returns void language sql security definer as $$ insert into public.shipments (id, tenant_id, template_id, module_id, reference, incoterm) values (t.keep(k, gen_random_uuid()), t.id('NILE'), t.id('template'), t.id(module), k, 'FOB') $$;
create function t.up_put(ship text, orders text[]) returns text language sql stable as $$ select format('select public.fn_shipment_orders_save(%L, %L)', t.id(ship), (select array_agg(t.id(x)) from unnest(orders) x)) $$;
create function t.up_of(ship text) returns text language sql stable as $$ select string_agg(o ->> 'order_no', ' ' order by o ->> 'order_no') from jsonb_array_elements(public.fn_shipment_orders(t.id(ship)) -> 'orders') o $$;
create function t.up_offered(module text) returns text language sql stable as $$ select string_agg(o ->> 'order_no', ' ' order by o ->> 'order_no') from jsonb_array_elements(public.fn_shipment_order_choices(module) -> 'orders') o where o ->> 'order_no' like 'UP-%' $$;
grant execute on all functions in schema t to public;

-- the approval on the order
set role authenticated;
select t.as_person('purchaser');
select t.refused('approved orders', 'an approval without its day', t.up_sql('UP-1', '{"approved_on": "", "approved_by": "Mona"}'), 'enter the day of the approval');
select t.refused('approved orders', 'an approval without who gave it', t.up_sql('UP-1', jsonb_build_object('approved_on', current_date - 5)), 'enter who approved it');
select t.refused('approved orders', 'an approval in the future', t.up_sql('UP-1', jsonb_build_object('approved_on', current_date + 2, 'approved_by', 'Mona')), 'in the future');
select t.refused('approved orders', 'a day that is no date', t.up_sql('UP-1', '{"approved_on": "soon", "approved_by": "Mona"}'), 'is not a date');
select t.refused('approved orders', 'an endless name', t.up_sql('UP-1', jsonb_build_object('approved_on', current_date - 5, 'approved_by', repeat('x', 201))), 'up to 200 characters');
select t.ok('approved orders', 'a refused approval saves no order', not exists (select 1 from public.purchase_orders where order_no = 'UP-1'));
do $$ begin perform t.keep('UP-1', ((t.do(t.up_sql('UP-1', jsonb_build_object('approved_on', current_date - 5, 'approved_by', ' Mona ', 'approval_ref', 'ERP-1'))))::jsonb #>> '{saved,0,id}')::uuid); end $$;
select t.ok('approved orders', 'the order keeps the day, who approved it and the number', t.up('UP-1') = concat_ws(' ', current_date - 5, 'Mona', 'ERP-1'), t.up('UP-1'));
do $$ begin perform t.do(t.up_sql('UP-1', '{"remarks": "x"}')); end $$;
select t.ok('approved orders', 'an order saved without a word about the approval keeps it', t.up('UP-1') = concat_ws(' ', current_date - 5, 'Mona', 'ERP-1'), t.up('UP-1'));
do $$ begin perform t.keep('UP-2', ((t.do(t.up_sql('UP-2')))::jsonb #>> '{saved,0,id}')::uuid); perform t.keep('UP-3', ((t.do(t.up_sql('UP-3', jsonb_build_object('approved_on', current_date - 4, 'approval_ref', 'ERP-3'))))::jsonb #>> '{saved,0,id}')::uuid);
  perform t.keep('UP-4', ((t.do(t.up_sql('UP-4', jsonb_build_object('approved_on', current_date - 4, 'approval_ref', 'ERP-4'))))::jsonb #>> '{saved,0,id}')::uuid); perform public.fn_set_order_cancelled('PO', t.id('UP-4'), true); perform t.class('FLOUR', 'RAW'); perform t.class('UP-FG', 'FINISHED'); perform t.trust('UP-1'); perform t.trust('UP-3'); end $$;
select t.as_person('seller');
do $$ begin perform t.keep('UP-S', ((t.do(t.up_sql('UP-S', jsonb_build_object('approved_on', current_date - 3, 'approved_by', 'Omar', 'lines', jsonb_build_array(jsonb_build_object('line_no', 1, 'item_code', 'UP-FG', 'description_en', 'Bread', 'uom', 'KG', 'qty', 10, 'unit_price', 1))), 'SO')))::jsonb #>> '{saved,0,id}')::uuid); perform t.trust('UP-S'); end $$;

-- which orders are offered
select t.as_person('manager');
select t.ok('approved orders', 'inbound offers the approved, open purchase orders, and no others', t.up_offered('FIN') = 'UP-1 UP-3' and t.up_offered('LIN') = 'UP-1 UP-3', t.up_offered('FIN'));
select t.ok('approved orders', 'outbound offers the approved sales orders', t.up_offered('FOU') = 'UP-S' and t.up_offered('LOU') = 'UP-S', t.up_offered('FOU'));
select t.as_person('other_manager');
select t.ok('approved orders', 'another organization is offered none of them', t.up_offered('FIN') is null and t.up_offered('FOU') is null);

-- a shipment starts only from them
select t.as_person('manager');
select t.up_ship('UP-IN', 'module'); select t.up_ship('UP-OUT', 'up_out');
select t.refused('approved orders', 'an inbound shipment without an order does not start', format('select public.fn_shipment_start(%L)', t.id('UP-IN')), 'starts from an approved purchase order');
select t.refused('approved orders', 'an outbound shipment without an order does not start', format('select public.fn_shipment_start(%L)', t.id('UP-OUT')), 'starts from an approved sales order');
select t.ok('approved orders', 'and nothing of its process is there', not exists (select 1 from public.shipment_steps where shipment_id in (t.id('UP-IN'), t.id('UP-OUT'))));
select t.refused('wrong input', 'an order without approval on a shipment', t.up_put('UP-IN', '{UP-2}'), 'Only open orders that were approved');
select t.refused('approved orders', 'a cancelled order', t.up_put('UP-IN', '{UP-4}'), 'Only open orders that were approved');
select t.refused('approved orders', 'a sales order on an inbound shipment', t.up_put('UP-IN', '{UP-S}'), 'Only open orders that were approved');
select t.as_person('other_manager');
select t.refused('no right', 'another organization chooses the orders of a shipment', t.up_put('UP-IN', '{UP-1}'), 'Shipment not found');
select t.ok('approved orders', 'and sees none of them', public.fn_shipment_orders(t.id('UP-IN')) is null);
reset role;
select t.breaks('choose the orders of a shipment', 'manager', t.up_put('UP-IN', '{UP-1,UP-3}'), 'ops.shipment_order', '{ops.shipment_order}');
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(t.up_put('UP-IN', '{UP-1,UP-3}')); end $$;
select t.ok('again', 'the same orders chosen twice are there once', t.up_of('UP-IN') = 'UP-1 UP-3', t.up_of('UP-IN'));
select t.refused('approved orders', 'an approved order without its goods starts nothing', format('select public.fn_shipment_start(%L)', t.id('UP-IN')), 'Choose the goods of the order');
do $$ begin perform t.do(t.up_goods('UP-1', 1)); perform public.fn_shipment_start(t.id('UP-IN')); perform t.do(t.up_put('UP-OUT', '{UP-S}')); perform t.do(t.up_goods('UP-S', 4, 'UP-OUT')); perform public.fn_shipment_start(t.id('UP-OUT')); end $$;
select t.ok('approved orders', 'with approved orders both start', t.status('UP-IN', 's_docs') = 'PENDING' and t.status('UP-OUT', 's_docs') = 'PENDING' and t.up_of('UP-OUT') = 'UP-S');
select t.refused('approved orders', 'a shipment that runs keeps an order', t.up_put('UP-IN', '{}'), 'Goods of order UP-1');
do $$ begin perform t.do(t.up_put('UP-IN', '{UP-1}')); end $$;
select t.ok('approved orders', 'one of two is taken off', t.up_of('UP-IN') = 'UP-1');

-- goods of an order
reset role;
set role authenticated;
select t.refused('approved orders', 'goods of an order without approval go on no shipment', t.up_goods('UP-2', 5), 'no approval yet');
do $$ begin perform t.do(t.up_goods('UP-3', 5)); end $$;
select t.ok('approved orders', 'the order of the goods is an order of the shipment', t.up_of('UP-IN') = 'UP-1 UP-3', t.up_of('UP-IN'));
select t.refused('approved orders', 'an order whose goods are on the shipment stays', t.up_put('UP-IN', '{UP-1}'), 'Goods of order UP-3');
do $$ begin perform t.do(t.up_goods('UP-3', 0)); perform t.do(t.up_put('UP-IN', '{UP-1}')); end $$;
select t.ok('approved orders', 'without its goods it is taken off', t.up_of('UP-IN') = 'UP-1');
do $$ begin perform public.fn_run_cancel(t.id('UP-OUT'), 'x'); end $$;
select t.refused('approved orders', 'a cancelled shipment takes no orders', t.up_put('UP-OUT', '{UP-S}'), 'is cancelled');

-- a signal from another system
reset role;
set role service_role;
create temp table up_hook as select public.fn_flow_webhook_start('hook-1', 'UP-A', '{"reference": "UP-HOOK-A"}') as a, public.fn_flow_webhook_start('hook-1', 'UP-B', '{"reference": "UP-HOOK-B", "order_no": "UP-2"}') as b, public.fn_flow_webhook_start('hook-1', 'UP-C', '{"reference": "UP-HOOK-C", "order_no": "UP-1", "lines": [{"line_no": 1, "qty": 2}]}') as c;
reset role;
select t.ok('approved orders', 'a signal without an order starts nothing, and says why', (select not (a ->> 'ok')::boolean and a ->> 'error' like '%approved purchase order%' and not (b ->> 'ok')::boolean from up_hook) and not exists (select 1 from public.shipments where reference in ('UP-HOOK-A', 'UP-HOOK-B')), (select a::text || b::text from up_hook));
select t.ok('approved orders', 'a signal with an approved order starts its shipment', (select (c ->> 'ok')::boolean from up_hook) and exists (select 1 from ops.shipment_order k join public.shipments s on s.id = k.shipment_id where s.reference = 'UP-HOOK-C' and k.po_id = t.id('UP-1')), (select c::text from up_hook));

-- the button of the process, and the clock
set role authenticated;
select t.as_person('manager');
select t.refused('approved orders', 'START A RUN without an order', format('select public.fn_flow_start_manual(%L, ''UP-M'')', t.id('template')), 'starts from an approved purchase order');
do $$ begin perform t.keep('UP-M', public.fn_flow_start_manual(t.id('template'), 'UP-M', 'UP-3')); end $$;
select t.ok('approved orders', 'START A RUN with an approved order opens its shipment', t.up_of('UP-M') = 'UP-3' and t.status('UP-M', 's_docs') = 'PENDING');
reset role;
create temp table up_start as select id, config from public.workflow_nodes where template_id = t.id('template') and kind = 'START' and version = 0;
grant select on up_start to public;
update public.workflow_nodes set config = config || '{"trigger": "SCHEDULE", "schedule": {"every": "day"}}' where id = (select id from up_start);
select t.ok('approved orders', 'a process of shipments that starts by the clock has a mistake', exists (select 1 from public.fn_flow_validate(t.id('template')) v where v.severity = 'ERROR' and v.message like '%a schedule has none%'));
update public.workflow_nodes n set config = s.config from up_start s where n.id = s.id;
