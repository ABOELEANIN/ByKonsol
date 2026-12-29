-- The tab 0_ORDERS of SHIPMENTS (docs/adr/0068): approved orders with goods still to ship, in groups by the week of their readiness day.
set client_min_messages = warning;
reset role;
create function t.cairo() returns date language sql stable as $$ select (now() at time zone 'Africa/Cairo')::date $$;
create function t.saturday(weeks int default 0) returns date language sql stable security definer as $$ select ops.fn_week_start(t.cairo()) + weeks * 7 $$;
create function t.ready_group(day date, today date) returns text language sql stable security definer as $$ select ops.fn_ready_group(day, today) $$;
create function t.to_ship(find text, grp text default null, module text default null, page int default 1) returns jsonb language sql stable as $$ select public.fn_orders_to_ship(grp, module, find, page) $$;
-- the group in which an order stands, and its row there
create function t.group_of(no text) returns text language sql stable as $$ select string_agg(key || value, ',') from jsonb_each_text(t.to_ship(no) -> 'groups') $$;
create function t.row_of(no text, grp text) returns jsonb language sql stable as $$ select r from jsonb_array_elements(t.to_ship(no, grp) -> 'rows') r where r ->> 'no' = no $$;
create function t.ready_sql(k text, day date) returns text language sql stable as $$ select format('select public.fn_order_ready_save(%L, %L)', t.id(k), day) $$;
create function t.ready_order(no text, more jsonb) returns text language sql stable as $$ select format('select public.fn_save_orders(''PO'', %L)', jsonb_build_array(jsonb_build_object('order_no', no, 'order_date', current_date - 20, 'currency', 'EGP', 'stakeholder_id', t.id('DELTA'),
  'approved_on', current_date - 10, 'approved_by', 'Head of purchasing', 'approval_ref', 'ERP-9', 'lines', jsonb_build_array(jsonb_build_object('line_no', 1, 'item_code', 'UP-MAT', 'description_en', 'Flour', 'uom', 'KG', 'qty', 100, 'unit_price', 7))) || more)) $$;
create function t.ready_of(k text) returns date language sql stable security definer as $$ select ready_on from public.purchase_orders where id = t.id(k) $$;
create function t.some_goods(k text, ship text, qty numeric) returns void language sql security definer as $$ select ops.fn_line_put(l.id, t.id($2), $3) from public.purchase_order_lines l where l.order_id = t.id(k) $$;
create function t.saves(sql text) returns jsonb language plpgsql as $$ declare v jsonb; begin execute sql into v; return v; end $$;
grant execute on all functions in schema t to public;

-- 26 December 2026 is a Saturday
select t.ok('orders to ship', 'the week runs from Saturday to Thursday, and Friday belongs to the week before it', (select string_agg(t.ready_group(d, '2026-12-29'), ' ' order by d) from unnest(array['2026-12-11', '2026-12-18', '2026-12-19', '2026-12-25', '2026-12-26', '2027-01-01', '2027-01-02', '2027-01-08', '2027-01-09']::date[]) d)
  = 'DELAYED_2 DELAYED_2 DELAYED_1 DELAYED_1 READY READY READY_NEXT READY_NEXT NOT_READY');
select t.ok('orders to ship', 'the week counts and not the number of days', t.ready_group('2026-12-24', '2026-12-26') = 'DELAYED_1' and t.ready_group('2026-12-26', '2026-12-31') = 'READY');
select t.ok('orders to ship', 'without a day it is not ready', t.ready_group(null, '2026-12-29') = 'NOT_READY');

set role authenticated;
select t.as_person('purchaser');
select t.keep('READY-1', ((t.saves(t.ready_order('READY-1', '{}'))) -> 'saved' -> 0 ->> 'id')::uuid);
select t.ok('orders to ship', 'an approved order without a readiness day stands under NOT READY', t.group_of('READY-1') = 'NOT_READY1', t.group_of('READY-1'));
select public.fn_order_ready_save(t.id('READY-1'), t.saturday(-1));
select t.ok('orders to ship', 'purchasing enters the day, and it moves', t.group_of('READY-1') = 'DELAYED_11', t.group_of('READY-1'));
select t.ok('orders to ship', 'its goods come with what is left, without a price', (select (r #>> '{lines,0,ordered}')::numeric = 100 and (r #>> '{lines,0,left}')::numeric = 100 and not (r ->> 'partly')::boolean and (r ->> 'edit')::boolean and strpos(r::text, 'price') = 0 from t.row_of('READY-1', 'DELAYED_1') r));
select t.ok('orders to ship', 'a module shows its own orders', (select count(*) = 1 from unnest(array['FIN', 'FOU', 'LIN', 'LOU']) m where t.to_ship('READY-1', null, m) -> 'groups' <> '{}'));
select t.ok('orders to ship', 'found by its goods too', exists (select 1 from jsonb_array_elements(t.to_ship('up-mat', 'DELAYED_1') -> 'rows') r where r ->> 'no' = 'READY-1'));
select t.saves(t.ready_order('READY-1', jsonb_build_object('id', t.id('READY-1'), 'notes', 'Again')));
select t.ok('orders to ship', 'an order that is saved without the field keeps its day', t.ready_of('READY-1') = t.saturday(-1));
select t.saves(t.ready_order('READY-1', jsonb_build_object('id', t.id('READY-1'), 'ready_on', t.saturday(1))));
select t.ok('orders to ship', 'with the field it takes the new one', t.group_of('READY-1') = 'READY_NEXT1', t.group_of('READY-1'));
select t.refused('orders to ship', 'a word is no day', t.ready_order('READY-1', jsonb_build_object('id', t.id('READY-1'), 'ready_on', 'soon')), 'readiness day is not a date');
select t.saves(t.ready_order('READY-1', jsonb_build_object('id', t.id('READY-1'), 'ready_on', '')));
select t.ok('orders to ship', 'emptied it is not ready', t.ready_of('READY-1') is null);
select t.as_person('manager');
select t.lship('READY-S');
select t.some_goods('READY-1', 'READY-S', 40);
select t.ok('orders to ship', 'partly on a shipment it stays, with the rest', (select (r ->> 'partly')::boolean and (r #>> '{lines,0,shipped}')::numeric = 40 and (r #>> '{lines,0,left}')::numeric = 60 from t.row_of('READY-1', 'NOT_READY') r));
select t.some_goods('READY-1', 'READY-S', 100);
select t.ok('orders to ship', 'once all of it is on a shipment it is gone', t.to_ship('READY-1') -> 'groups' = '{}', t.group_of('READY-1'));
select t.as_person('seller');
select t.refused('orders to ship', 'sales does not enter the day of a purchase order', t.ready_sql('READY-1', current_date), 'Only Purchasing');
select t.as_person('other_manager');
select t.ok('orders to ship', 'another organization does not see it', coalesce(t.to_ship('READY-1') -> 'groups', '{}') = '{}');
select t.refused('orders to ship', 'or change it', t.ready_sql('READY-1', current_date), 'not here any more');
reset role;
