-- Release 40: an order in a zone that is finished in parts, and container days that raise the landed cost by themselves.
set client_min_messages = warning;
create function t.part_sql(no text, produced numeric, qty numeric, more jsonb default '{}') returns text language sql stable as $$ select format('select public.fn_zone_order_part(%L)',
  jsonb_build_object('id', t.order_id(no), 'produced', produced, 'day', current_date, 'materials', jsonb_build_array(jsonb_build_object('item_code', 'C-MAT', 'lot_no', 'PT-1/1', 'qty', qty))) || more) $$;
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.import('PT-1', 1000, 10000); perform t.into_site('PT-1', 'EZ1');
  perform t.do(t.order_sql('PT', jsonb_build_object('planned', 600, 'started_on', current_date)));
  perform t.do(t.move('PT', 'ISSUE', 600, jsonb_build_object('lot_no', 'PT-1/1', 'moved_on', current_date))); end $$;

select t.refused('wrong input', 'a part of nothing', t.part_sql('PT', 0, 10), 'more than 0');
select t.refused('wrong input', 'a part without its material', t.part_sql('PT', 100, 0), 'Enter the material');
select t.refused('parts', 'a part with more material than is in work', t.part_sql('PT', 100, 601), 'Only 600 of PT-1/1 is in work');
select t.refused('parts', 'a part below 0', t.part_sql('PT', 100, -5), 'more than 0');
select t.refused('parts', 'a part before the last movement', t.part_sql('PT', 100, 100, jsonb_build_object('day', current_date - 1)), 'The last movement was on');
select t.refused('parts', 'all of the material is the end of the order, not a part', t.part_sql('PT', 600, 600), 'Finish the order instead');
select t.refused('parts', 'a part of an order that does not exist', t.part_sql('NONE', 1, 1), 'Order not found');
select t.ok('parts', 'a refused part leaves nothing behind', t.place('PT-1/1') = '{1000,400,600,0,0}' and t.order_row('PT/1') is null, t.place('PT-1/1')::text);
reset role;
select t.breaks('deliver a part of an order', 'manager', t.part_sql('PT', 190, 200), 'cst.zone_move', t.making_tables());
set role authenticated;
select t.as_person('manager');
select t.ok('works', 'a part is in the products, the rest stays in work', t.place('PT-1/1') = '{1000,400,400,200,0}' and t.order_row('PT/1') ->> 'status' = 'FINISHED' and (t.order_row('PT/1') ->> 'produced')::numeric = 190 and t.order_row('PT') ->> 'status' = 'OPEN', t.place('PT-1/1')::text);
select t.ok('parts', 'the bill of material expects the rest: 600 less 190', (t.order_row('PT') -> 'expected' -> 0 ->> 'qty')::numeric = 410 and (t.order_row('PT') ->> 'in_parts')::numeric = 190, t.order_row('PT')::text);
do $$ begin perform t.do(t.part_sql('PT', 95, 100)); end $$;
select t.ok('again', 'the same part again is the next part, with its own material', t.place('PT-1/1') = '{1000,400,300,300,0}' and t.order_row('PT/2') ->> 'status' = 'FINISHED', t.place('PT-1/1')::text);
select t.refused('parts', 'the move into a part is not taken back by itself', t.undo((select (m ->> 'id')::bigint from jsonb_array_elements(t.order_row('PT') -> 'moves') m where m ->> 'kind' = 'RETURN' order by 1 desc limit 1)), 'belongs to a part');

select t.refused('parts', 'an order that was delivered in parts keeps its number', t.order_sql('PT-NEW', jsonb_build_object('id', t.order_id('PT'), 'planned', 600, 'started_on', current_date)), 'keeps its number');

-- a certificate takes one part out while the order still runs
do $$ begin perform t.do(t.cert('CC-PT', '{"quantity": 190, "production_ref": "PT/1", "lines": [{"kind": "FOREIGN", "item_code": "C-MAT", "lot_no": "PT-1/1", "quantity": 200}]}')); perform t.as_person('approver');
  perform t.do(t.cert_step('CC-PT', 'APPROVE', '{"note": "x"}')); perform t.allow(t.cert_id('CC-PT')); perform t.do(t.cert_step('CC-PT', 'RELEASE', '{"reference": "46-PT"}')); perform t.as_person('manager'); end $$;
select t.ok('parts', 'one part is sold while the rest is made', t.place('PT-1/1') = '{800,400,300,100,0}', t.place('PT-1/1')::text);

-- a part that was typed wrong
do $$ begin perform t.do(t.order_step('PT/2', 'BACK', '{"note": "Counted wrong"}')); end $$;
select t.ok('parts', 'a part that is opened again is in work, and the order expects it again', t.place('PT-1/1') = '{800,400,400,0,0}' and (t.order_row('PT') ->> 'in_parts')::numeric = 190, t.place('PT-1/1')::text);
select t.refused('parts', 'a part is not divided again', t.part_sql('PT/2', 10, 10), 'not divided again');
do $$ begin perform t.do(t.order_step('PT/2', 'FINISH', jsonb_build_object('produced', 96, 'day', current_date))); perform t.do(t.order_step('PT', 'FINISH', jsonb_build_object('produced', 290, 'day', current_date))); end $$;
select t.ok('parts', 'the last part finishes the order, and nothing is counted twice', t.place('PT-1/1') = '{800,400,0,400,0}' and (select sum((o ->> 'produced')::numeric) = 576 from jsonb_array_elements(public.fn_zone_making() -> 'orders') o where o ->> 'order_no' in ('PT', 'PT/1', 'PT/2')), t.place('PT-1/1')::text);
select t.refused('parts', 'a finished order has no more parts', t.part_sql('PT', 1, 1), 'not possible now');
select t.ok('parts', 'the industrial figures see every part with its own material', (select count(*) = 3 and sum(m.q) = 600 from (select o.order_no, sum(case x.kind when 'ISSUE' then x.qty else -x.qty end) as q from cst.zone_order o join cst.zone_move x on x.order_id = o.id where o.order_no like 'PT%' group by 1) m));
select t.as_person('purchaser');
select t.refused('no right', 'an internal user delivers a part', t.part_sql('PT', 1, 1), 'Only a manager');
select t.as_person('other_manager');
select t.refused('parts', 'nor does another organization', t.part_sql('PT', 1, 1), 'Order not found|switched off');

-- the days of a container that is still out
select t.as_person('manager');
select t.ship('SHIP-DAYS');
do $$ begin perform t.do(t.box('SHIP-DAYS', 'MSCU1009009', 12, '{"returned_on": null}')); perform t.do(t.days_cost('SHIP-DAYS')); end $$;
reset role;
create function t.days_live() returns text language sql as $$ select string_agg(c.stage || ' ' || trim_scale(c.amount), ', ') from goods_services.landed_charge c where c.source = 'DAYS:' || t.id('SHIP-DAYS') and c.reverses_id is null and not exists (select 1 from goods_services.landed_charge r where r.reverses_id = c.id) $$;
select t.ok('container days', 'the first count is owed: 15 days at 100', t.days_live() = 'ACCRUED 1500', t.days_live());
select t.ok('container days', 'on the same day nothing changes', cst.fn_days_cost_run() = 0 and t.days_live() = 'ACCRUED 1500', t.days_live());
update ops.consignment_unit set arrived_on = arrived_on - 1 where shipment_id = t.id('SHIP-DAYS');
select t.ok('container days', 'a day later the night adds the day by itself, once', cst.fn_days_cost_run() = 1 and cst.fn_days_cost_run() = 0 and t.days_live() = 'ACCRUED 1600', t.days_live());
select t.ok('container days', 'the count of the day before stays as taken back', (select count(*) = 1 and bool_and(c.note = 'Container days were counted again') from goods_services.landed_charge c join goods_services.landed_charge b on b.id = c.reverses_id where b.source = 'DAYS:' || t.id('SHIP-DAYS')));
update ops.consignment_unit set per_day = null where shipment_id = t.id('SHIP-DAYS');
select t.ok('container days', 'without a price nothing is guessed, and the last count stays', cst.fn_days_cost_run() = 0 and t.days_live() = 'ACCRUED 1600', t.days_live());
select t.refused('container days', 'nobody starts the count of the night', $$set local role authenticated; select cst.fn_days_cost_run()$$, 'permission denied');
