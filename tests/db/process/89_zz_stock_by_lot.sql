-- Stock by lot from local shipments (docs/adr/0085): receipt with GRN and lot numbers, opening stock, loading by lot, quarantine,
-- corrections, and goods whose duty is not paid. Both stock books say the same after every entry.
set client_min_messages = warning;
reset role;
select t.both_ways(false);
select t.placed('DOMESTIC', null, 'DOMESTIC', null);
create function t.org() returns text language sql stable security definer as $$ select core.tenant_org(t.id('NILE')) $$;
create function t.lines_of(k text, v jsonb) returns jsonb language sql stable security definer as $$ select jsonb_object_agg(x.id, v) from ops.shipment_line x where x.shipment_id = t.id(k) $$;
create function t.grn(k text, lots jsonb, paper text default 'GRN-77', site text default 'CAIRO') returns text language sql stable as $$
  select format('select public.fn_receipt_save(%L, %L)', t.id(k), jsonb_build_object('paper', paper, 'site', site, 'lines', t.lines_of(k, lots))) $$;
create function t.load_lots(k text, qty text, lots jsonb) returns text language sql stable as $$ select t.store(k, -1, qty, '0', jsonb_build_object('lots', t.lines_of(k, lots))) $$;
create function t.lot_of(item text, lot text) returns jsonb language sql stable as $$ select r from jsonb_array_elements(public.fn_stock_home(item) -> 'lots') r where r ->> 'lot' = lot and r ->> 'item' = item $$;
create function t.there(item text, lot text) returns text language sql stable as $$ select (t.lot_of(item, lot) ->> 'usable') || ' usable ' || (t.lot_of(item, lot) ->> 'held') || ' held' $$;
create function t.booked(item text, lot text) returns text language sql stable security definer as $$
  select trim_scale(coalesce(sum(m.qty) filter (where m.bin_code is distinct from 'QUARANTINE'), 0)) || ' usable ' || trim_scale(coalesce(sum(m.qty) filter (where m.bin_code = 'QUARANTINE'), 0)) || ' held' from goods_services.stock_move m where m.organization_uid = t.org() and m.item_code = item and m.lot_no = lot $$;
create function t.entries(item text, lot text) returns bigint language sql stable security definer as $$ select count(*) from goods_services.lot_entry e where e.organization_uid = t.org() and e.item_code = item and e.lot_no = lot $$;
create function t.opening(item text, lot text, qty text, paper text, key uuid default gen_random_uuid(), site text default 'CAIRO') returns text language sql as $$
  select format('select public.fn_stock_open(%L)', jsonb_build_object('key', key, 'item', item, 'lot', lot, 'qty', qty, 'paper', paper, 'site', site)) $$;
create function t.key(n int) returns jsonb language sql immutable as $$ select jsonb_build_object('key', '00000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0')) $$;
create function t.step_of(way text, item text, lot text, qty text, more jsonb default '{}') returns text language sql as $$
  select format('select public.fn_stock_step(%L)', jsonb_build_object('key', gen_random_uuid(), 'way', way, 'item', item, 'lot', lot, 'qty', qty) || more) $$;
create function t.cleared(item text, lot text, qty text, paper text default 'ICD-900', more jsonb default '{}') returns text language sql as $$
  select format('select public.fn_stock_customs(%L)', jsonb_build_object('key', gen_random_uuid(), 'item', item, 'lot', lot, 'qty', qty, 'paper', paper) || more) $$;
create function t.local_ship(k text, module text, qty numeric, item text default null) returns void language plpgsql security definer as $$
declare v_line uuid; begin
  perform t.ship_of(k, module, 'DOMT');
  update public.shipments set lsp_forwarder_id = t.id('T-SEA'), lsp_trucker_id = t.id('T-SEA') where id = t.id(k);
  if module = 'LIN' then select l.id into v_line from public.purchase_order_lines l join public.purchase_orders o on o.id = l.order_id where o.tenant_id = t.id('NILE') and o.order_no = 'L-1' and l.line_no = 1;
  else select l.id into v_line from public.sales_order_lines l join public.sales_orders o on o.id = l.order_id where o.tenant_id = t.id('NILE') and o.order_no = 'S23-SO' and l.line_no = 1; end if;
  perform ops.fn_line_put(v_line, t.id(k), qty);
end $$;
create function t.sells(item text) returns void language plpgsql security definer as $$ begin
  perform set_config('session_replication_role', 'replica', true);
  update public.sales_order_lines l set item_code = item from public.sales_orders o where o.id = l.order_id and o.tenant_id = t.id('NILE') and o.order_no = 'S23-SO' and l.line_no = 1;
  -- only finished goods are sold: the material is one while it is sold
  if exists (select 1 from pg_tables where schemaname = 't' and tablename = 'type_before') then update goods_services.goods_services g set type_code = b.type_code from t.type_before b where g.organization_uid = t.org() and g.item_code = b.item_code;
  else create table t.type_before as select g.item_code, g.type_code from goods_services.goods_services g where g.organization_uid = t.org() and g.item_code in ('T-RAW', 'T-FG'); end if;
  update goods_services.goods_services g set type_code = (select b.type_code from t.type_before b where b.item_code = 'T-FG') where g.organization_uid = t.org() and g.item_code = item;
  perform set_config('session_replication_role', 'origin', true); end $$;
create function t.on_its_way(k text) returns void language plpgsql as $$ begin
  perform t.do(t.ask(k, false, t.by_truck(0, '13:30'))); perform t.do(t.answer(k, t.by_truck(0, '13:30'))); end $$;
create function t.came(k text) returns void language plpgsql as $$ begin
  perform t.on_its_way(k); perform t.do(t.did(k, 'SHIPPER_LOADED', -3)); perform t.do(t.correct(k, jsonb_build_object('atd', t.day(-2)))); end $$;
create function t.lines_seen(k text) returns jsonb language sql stable as $$ select t.next(k) #> '{lines,0}' $$;
grant execute on all functions in schema t to public;
select t.local_ship('ST-IN', 'LIN', 100), t.local_ship('ST-IN2', 'LIN', 10), t.local_ship('ST-OUT', 'LOU', 40), t.local_ship('ST-OUT2', 'LOU', 40), t.local_ship('ST-OUT3', 'LOU', 10);

-- ---------- an LIN: 100 unloaded, 5 damaged ----------
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.came('ST-IN'); perform t.came('ST-IN2'); end $$;
select t.as_person('warehouse');
select t.refused('stock by lot', 'nothing comes into stock before it is unloaded', t.grn('ST-IN', '[{"lot": "LK-1", "qty": 100}]'), 'after they were unloaded');
do $$ begin perform t.do(t.store('ST-IN', -1, '100', '5', '{"note": "Five are wet"}')); end $$;
select t.ok('stock by lot', 'unloaded goods wait for the GRN and the lot number, and nothing is in stock', t.next('ST-IN') @> '{"receipt": {"waits": true, "earlier": false, "may": true}}' and t.in_home('ST-IN') = 'UNLOAD RECEIVE' and t.lot_of('T-RAW', 'LK-1') is null, t.next('ST-IN')::text);
select t.refused('stock by lot', 'a receipt without its number', t.grn('ST-IN', '[{"lot": "LK-1", "qty": 100, "damaged": 5}]', ' '), 'GRN');
select t.refused('stock by lot', 'a line without a lot number', t.grn('ST-IN', '[{"lot": " ", "qty": 100}]'), 'lot number of every line');
select t.refused('stock by lot', 'a line that is left out', t.grn('ST-IN', '[]'), 'lot number of every line');
select t.refused('stock by lot', 'less than was unloaded', t.grn('ST-IN', '[{"lot": "LK-1", "qty": 90, "damaged": 5}]'), 'The lots make 90 and 5');
select t.refused('stock by lot', 'the damaged ones forgotten', t.grn('ST-IN', '[{"lot": "LK-1", "qty": 100}]'), 'The lots make 100 and 0');
select t.refused('stock by lot', 'a quantity that is none', t.grn('ST-IN', '[{"lot": "LK-1", "qty": "many"}]'), 'quantity of every lot');
select t.refused('stock by lot', 'a site that does not exist', t.grn('ST-IN', '[{"lot": "LK-1", "qty": 100, "damaged": 5}]', 'GRN-77', 'MOON'), 'Choose the site');
select t.as_person('purchaser');
select t.refused('no right', 'Purchasing brings goods into stock', t.grn('ST-IN', '[{"lot": "LK-1", "qty": 100, "damaged": 5}]'), 'Only the Warehouse');
select t.as_person('other_manager');
select t.refused('no right', 'another organization brings goods into stock', t.grn('ST-IN', '[{"lot": "LK-1", "qty": 100, "damaged": 5}]'), 'Shipment not found');
reset role;
select t.breaks('bring local goods into stock', 'warehouse', t.grn('ST-IN', '[{"lot": "lk-1", "qty": 100, "damaged": 5}]'), 'goods_services.lot_entry', '{goods_services.lot,goods_services.lot_entry,goods_services.stock_move,ops.warehouse_work}');
set role authenticated;
select t.as_person('warehouse');
select t.ok('stock by lot', '95 are usable and 5 stand in quarantine under that lot number', t.there('T-RAW', 'LK-1') = '95 usable 5 held' and t.lot_of('T-RAW', 'LK-1') @> '{"source": "RECEIPT", "got": 100, "paper": "GRN-77", "under_customs": false, "origin": null, "proven": false}', t.lot_of('T-RAW', 'LK-1')::text);
select t.ok('stock by lot', 'its value comes from the purchase order', t.lot_of('T-RAW', 'LK-1') @> '{"currency": "EGP"}' and (t.lot_of('T-RAW', 'LK-1') ->> 'value')::numeric = 200, t.lot_of('T-RAW', 'LK-1')::text);
select t.ok('stock by lot', 'the second stock book says the same', t.booked('T-RAW', 'LK-1') = '95 usable 5 held', t.booked('T-RAW', 'LK-1'));
do $$ begin perform t.do(t.grn('ST-IN', '[{"lot": "LK-1", "qty": 100, "damaged": 5}]')); end $$;
select t.ok('again', 'the same receipt sent twice changes the stock once', t.there('T-RAW', 'LK-1') = '95 usable 5 held' and t.entries('T-RAW', 'LK-1') = 1);
select t.refused('stock by lot', 'another receipt of the same goods', t.grn('ST-IN', '[{"lot": "LK-2", "qty": 100, "damaged": 5}]'), 'in stock already');
select t.ok('stock by lot', 'the shipment shows its lots and stands in the tab of what is done', t.lines_seen('ST-IN') @> '{"got": [{"lot": "LK-1", "qty": 100, "damaged": 5}]}' and t.in_home('ST-IN') = 'UNLOAD DONE' and t.next('ST-IN') #>> '{receipt,waits}' = 'false', t.lines_seen('ST-IN')::text);
-- a second delivery of the same lot, divided over two lots
do $$ begin perform t.do(t.store('ST-IN2', -1, '10')); end $$;
select t.ok('stock by lot', 'the lots that are there already are shown beside a new receipt', t.lines_seen('ST-IN2') -> 'lots' @> '[{"lot": "LK-1", "have": 95, "by_hand": false}]', t.lines_seen('ST-IN2')::text);
do $$ begin perform t.do(t.grn('ST-IN2', '[{"lot": "LK-1", "qty": 4}, {"lot": "LK-9", "qty": 6}]', 'GRN-78')); end $$;
select t.ok('stock by lot', 'a line may be divided over lots, and a lot may come twice', t.there('T-RAW', 'LK-1') = '99 usable 5 held' and t.there('T-RAW', 'LK-9') = '6 usable 0 held' and t.booked('T-RAW', 'LK-1') = '99 usable 5 held', t.booked('T-RAW', 'LK-1'));
do $$ begin perform t.do(t.again('ST-IN2', 'Wrong lot')); end $$;
select t.ok('stock by lot', 'opened again, the receipt is taken back by linked entries', t.there('T-RAW', 'LK-1') = '95 usable 5 held' and t.booked('T-RAW', 'LK-9') = '0 usable 0 held' and t.entries('T-RAW', 'LK-9') = 2, t.there('T-RAW', 'LK-1'));
do $$ begin perform t.do(t.store('ST-IN2', -1, '10')); perform t.do(t.grn('ST-IN2', '[{"lot": "LK-9", "qty": 10}]', 'GRN-78')); end $$;
select t.ok('stock by lot', 'and entered again, also into the lot that was taken back', t.there('T-RAW', 'LK-9') = '10 usable 0 held' and t.lot_of('T-RAW', 'LK-9') @> '{"got": 10}', t.lot_of('T-RAW', 'LK-9')::text);

-- ---------- an LOU takes the goods out by lot ----------
reset role;
select t.sells('T-RAW');
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.on_its_way('ST-OUT2'); end $$;
select t.as_person('warehouse');
select t.ok('stock by lot', 'the lots to choose from, the oldest first', t.lines_seen('ST-OUT2') -> 'lots' @> '[{"lot": "LK-1", "may": 95, "customs": false}, {"lot": "LK-9", "may": 10}]', t.lines_seen('ST-OUT2')::text);
select t.refused('stock by lot', 'loaded without naming the lots', t.store('ST-OUT2', -1, '40'), 'Name the lots of T-RAW: 40 are loaded, the lots make 0');
select t.refused('stock by lot', 'the lots make less than was loaded', t.load_lots('ST-OUT2', '40', '[{"lot": "LK-1", "qty": 39}]'), 'the lots make 39');
select t.refused('stock by lot', 'more than the lot has', t.load_lots('ST-OUT2', '40', '[{"lot": "LK-9", "qty": 40}]'), 'Only 10 of lot LK-9');
select t.refused('stock by lot', 'a lot that does not exist', t.load_lots('ST-OUT2', '40', '[{"lot": "NONE", "qty": 40}]'), 'There is no lot NONE');
select t.refused('stock by lot', 'a quantity of a lot that is none', t.load_lots('ST-OUT2', '40', '[{"lot": "LK-1", "qty": "x"}]'), 'quantity of every lot');
do $$ begin perform t.do(t.load_lots('ST-OUT2', '40', '[{"lot": "LK-1", "qty": 40}]')); end $$;
select t.ok('stock by lot', '100 received, 5 damaged, 40 loaded: 55 usable and 5 in quarantine', t.there('T-RAW', 'LK-1') = '55 usable 5 held' and t.booked('T-RAW', 'LK-1') = '55 usable 5 held' and t.lines_seen('ST-OUT2') @> '{"got": [{"lot": "LK-1", "qty": 40}]}', t.lines_seen('ST-OUT2')::text);
select t.refused('again', 'the same loading twice', t.load_lots('ST-OUT2', '40', '[{"lot": "LK-1", "qty": 40}]'), 'recorded already');
select t.refused('stock by lot', 'a receipt whose goods were loaded is not taken back', t.again('ST-IN', 'Wrong'), 'Correct the quantity of the lot');
do $$ begin perform t.do(t.again('ST-OUT2', 'Wrong truck')); end $$;
select t.ok('stock by lot', 'a loading that is opened again puts the goods back', t.there('T-RAW', 'LK-1') = '95 usable 5 held' and t.booked('T-RAW', 'LK-1') = '95 usable 5 held');
do $$ begin perform t.do(t.load_lots('ST-OUT2', '40', '[{"lot": "LK-1", "qty": 40}]')); end $$;

-- ---------- quarantine and corrections ----------
select t.refused('stock by lot', 'more out of quarantine than there is', t.step_of('USABLE', 'T-RAW', 'LK-1', '6', '{"why": "Dry"}'), 'Only 5 of lot LK-1 are in quarantine');
select t.refused('stock by lot', 'usable again without a word', t.step_of('USABLE', 'T-RAW', 'LK-1', '2'), 'Say why');
select t.refused('stock by lot', 'thrown away without a paper', t.step_of('DISCARDED', 'T-RAW', 'LK-1', '3'), 'Enter the paper');
select t.refused('stock by lot', 'an unknown way', t.step_of('SOLD', 'T-RAW', 'LK-1', '3'), 'Choose what happened');
do $$ begin perform t.do(t.step_of('USABLE', 'T-RAW', 'LK-1', '2', '{"why": "Dry again"}')); perform t.do(t.step_of('DISCARDED', 'T-RAW', 'LK-1', '3', '{"paper": "SCRAP-1"}')); end $$;
select t.ok('stock by lot', 'two are usable again and three left with a paper', t.there('T-RAW', 'LK-1') = '57 usable 0 held' and t.booked('T-RAW', 'LK-1') = '57 usable 0 held', t.booked('T-RAW', 'LK-1'));
do $$ begin perform t.do(t.step_of('HELD', 'T-RAW', 'LK-1', '7', '{"why": "Mould"}')); perform t.do(t.step_of('CORRECTION', 'T-RAW', 'LK-1', '-10', '{"why": "Counted"}')); end $$;
select t.ok('stock by lot', 'seven are held back, and a count takes ten away', t.there('T-RAW', 'LK-1') = '40 usable 7 held' and t.booked('T-RAW', 'LK-1') = '40 usable 7 held', t.booked('T-RAW', 'LK-1'));
do $$ begin perform t.do(t.step_of('CORRECTION', 'T-RAW', 'LK-1', '3', '{"why": "Found"}' || t.key(21))); perform t.do(t.step_of('CORRECTION', 'T-RAW', 'LK-1', '3', '{"why": "Found"}' || t.key(21))); end $$;
select t.ok('again', 'the same correction sent twice counts once', t.booked('T-RAW', 'LK-1') = '43 usable 7 held', t.booked('T-RAW', 'LK-1'));
do $$ begin perform t.do(t.step_of('CORRECTION', 'T-RAW', 'LK-1', '-3', '{"why": "Not found after all"}')); end $$;
select t.refused('stock by lot', 'a correction below nothing', t.step_of('CORRECTION', 'T-RAW', 'LK-1', '-41', '{"why": "x"}'), 'Only 40 of lot LK-1 are usable');
select t.refused('stock by lot', 'a correction without its reason', t.step_of('CORRECTION', 'T-RAW', 'LK-1', '1'), 'Say why');
select t.refused('stock by lot', 'the stock of a lot is not changed on the item page', t.move('{"item_code": "T-RAW", "site_code": "CAIRO", "lot_no": "LK-1", "move_type": "ISSUE", "qty": 1}'), 'page WAREHOUSE|not change them');
select t.as_person('manager');
select t.refused('stock by lot', 'nor by a manager', t.move('{"item_code": "T-RAW", "site_code": "CAIRO", "lot_no": "LK-1", "move_type": "ISSUE", "qty": 1}'), 'page WAREHOUSE');
select t.refused('stock by lot', 'nor moved out of quarantine there', t.move('{"item_code": "T-RAW", "site_code": "CAIRO", "bin_code": "QUARANTINE", "to_site": "ALEX", "lot_no": "LK-1", "move_type": "TRANSFER", "qty": 1}'), 'in and out of quarantine');
do $$ begin perform t.do(t.move('{"item_code": "T-RAW", "site_code": "CAIRO", "to_site": "ALEX", "lot_no": "LK-1", "move_type": "TRANSFER", "qty": 30}')); perform t.do(t.step_of('CORRECTION', 'T-RAW', 'LK-1', '-15', '{"why": "Counted at both sites"}')); end $$;
select t.ok('stock by lot', 'goods at two sites leave from both', t.booked('T-RAW', 'LK-1') = '25 usable 7 held' and t.there('T-RAW', 'LK-1') = '25 usable 7 held', t.booked('T-RAW', 'LK-1'));
select t.as_person('other_manager');
select t.ok('no right', 'another organization sees no lot', t.lot_of('T-RAW', 'LK-1') is null);
select t.refused('no right', 'another organization corrects a lot', t.step_of('CORRECTION', 'T-RAW', 'LK-1', '1', '{"why": "x"}'), 'Lot not found|Only the Warehouse|belongs to LIN');
select t.as_person('purchaser');
select t.refused('no right', 'Purchasing enters opening stock', t.opening('T-FG', 'OPEN-1', '100', 'COUNT-1'), 'Only the Warehouse');
select t.refused('no right', 'Purchasing corrects a lot', t.step_of('CORRECTION', 'T-RAW', 'LK-1', '1', '{"why": "x"}'), 'Only the Warehouse');
reset role;
select t.breaks('correct the stock of a lot', 'warehouse', t.step_of('HELD', 'T-RAW', 'LK-1', '1', '{"why": "Wet"}'), 'goods_services.stock_move', '{goods_services.lot_entry,goods_services.stock_move}');
select t.refused('stock by lot', 'an entry is never deleted', 'delete from goods_services.lot_entry', 'never changed or deleted');
select t.refused('stock by lot', 'nor changed', 'update goods_services.lot_entry set qty = 1', 'never changed or deleted');

-- ---------- opening stock: an organization with only LOU ----------
select t.sells('T-FG');
update goods_services.goods_services set serial_tracked = true where organization_uid = t.org() and item_code = 'T-FG';
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.on_its_way('ST-OUT'); perform t.on_its_way('ST-OUT3'); end $$;
select t.as_person('warehouse');
select t.refused('stock by lot', 'opening stock without a paper', t.opening('T-FG', 'OPEN-1', '100', ''), 'Enter the paper');
select t.refused('stock by lot', 'opening stock of nothing', t.opening('T-FG', 'OPEN-1', '0', 'COUNT-1'), 'Enter the quantity');
select t.refused('stock by lot', 'opening stock without a lot number', t.opening('T-FG', ' ', '1', 'COUNT-1'), 'Enter the lot number');
select t.refused('stock by lot', 'opening stock of goods that do not exist', t.opening('T-NONE', 'OPEN-1', '1', 'COUNT-1'), 'Choose goods');
select t.refused('stock by lot', 'opening stock at a site under customs', t.opening('T-FG', 'OPEN-1', '1', 'COUNT-1', gen_random_uuid(), 'EZ1'), 'under customs');
reset role;
select t.breaks('enter opening stock', 'warehouse', t.opening('T-FG', 'OPEN-1', '100', 'COUNT-1', '00000000-0000-4000-8000-000000000001'), 'goods_services.lot_entry', '{goods_services.lot,goods_services.lot_entry,goods_services.stock_move}');
set role authenticated;
select t.as_person('warehouse');
do $$ begin perform t.do(t.opening('T-FG', 'OPEN-1', '100', 'COUNT-1', '00000000-0000-4000-8000-000000000001')); end $$;
select t.ok('again', 'the same opening stock sent twice counts once', t.there('T-FG', 'OPEN-1') = '100 usable 0 held' and t.entries('T-FG', 'OPEN-1') = 1, t.there('T-FG', 'OPEN-1'));
select t.refused('stock by lot', 'the same lot entered as opening stock again', t.opening('T-FG', 'OPEN-1', '100', 'COUNT-1'), 'there already');
do $$ begin perform t.do(t.load_lots('ST-OUT', '40', '[{"lot": "OPEN-1", "qty": 40}]')); end $$;
select t.ok('stock by lot', 'opening stock of 100 with 40 loaded leaves 60, also of goods with serial numbers', t.there('T-FG', 'OPEN-1') = '60 usable 0 held' and t.booked('T-FG', 'OPEN-1') = '60 usable 0 held', t.booked('T-FG', 'OPEN-1'));

-- ---------- goods whose duty is not paid ----------
reset role;
do $$ declare v text := t.org(); begin
  insert into goods_services.lot (organization_uid, item_code, lot_no, site_code, lot_source, qty, received_on, origin_basis) values (v, 'T-RAW', 'TAD-1', 'EZ1', 'OPENING', 50, current_date - 9, 'UNKNOWN');
  insert into goods_services.lot (organization_uid, item_code, lot_no, site_code, lot_source, qty, received_on, origin_basis) values (v, 'T-FG', 'MADE-1', 'CAIRO', 'PRODUCTION', 30, current_date - 300, 'PRODUCED');
  insert into goods_services.lot_consumption (organization_uid, output_item, output_lot, input_item, input_lot, qty, consumed_on) values (v, 'T-FG', 'MADE-1', 'T-RAW', 'TAD-1', 20, current_date - 5);
end $$;
select t.ok('stock by lot', 'production takes its material out of both books', t.booked('T-RAW', 'TAD-1') = '30 usable 0 held' and t.booked('T-FG', 'MADE-1') = '30 usable 0 held', t.booked('T-RAW', 'TAD-1'));
set role authenticated;
select t.as_person('warehouse');
select t.ok('stock by lot', 'what was made of them waits for customs', t.lines_seen('ST-OUT3') -> 'lots' @> '[{"lot": "MADE-1", "have": 30, "may": 0, "customs": true}]', t.lines_seen('ST-OUT3')::text);
select t.refused('stock by lot', 'and is not loaded before customs recorded the sale', t.load_lots('ST-OUT3', '10', '[{"lot": "MADE-1", "qty": 10}]'), 'Customs has to record the local sale');
select t.refused('no right', 'the warehouse says that the duty is settled', t.cleared('T-FG', 'MADE-1', '10'), 'work role|Only a manager|switched off');
select t.as_person('manager');
select t.refused('stock by lot', 'the duty is settled without a declaration', t.cleared('T-FG', 'MADE-1', '10', ' '), 'number of the declaration');
select t.refused('stock by lot', 'more than waits for customs', t.cleared('T-FG', 'MADE-1', '31'), 'Only 30 of lot MADE-1');
select t.refused('stock by lot', 'goods that are free', t.cleared('T-FG', 'OPEN-1', '1'), 'can be loaded without this');
reset role;
select t.breaks('record the local sale of goods under customs', 'manager', t.cleared('T-RAW', 'TAD-1', '10'), 'goods_services.lot_entry', '{goods_services.lot_entry,goods_services.custody_release,goods_services.stock_move}');
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(t.cleared('T-FG', 'MADE-1', '10', 'ICD-901', t.key(22))); perform t.do(t.cleared('T-FG', 'MADE-1', '10', 'ICD-901', t.key(22))); end $$;
select t.ok('again', 'the same record of customs sent twice counts once', t.lot_of('T-FG', 'MADE-1') @> '{"may": 10}', t.lot_of('T-FG', 'MADE-1')::text);
select t.ok('stock by lot', 'material that customs released has left custody and waits to be loaded', t.lot_of('T-RAW', 'TAD-1') @> '{"may": 10, "usable": 30, "own": true}' and t.booked('T-RAW', 'TAD-1') = '20 usable 0 held', t.lot_of('T-RAW', 'TAD-1')::text);
select t.refused('stock by lot', 'a lot under customs is not corrected at the warehouse', t.step_of('CORRECTION', 'T-RAW', 'TAD-1', '1', '{"why": "x"}'), 'under customs');
select t.refused('stock by lot', 'nor is what production made', t.step_of('CORRECTION', 'T-FG', 'MADE-1', '1', '{"why": "x"}'), 'corrected there');
select t.as_person('warehouse');
do $$ begin perform t.do(t.load_lots('ST-OUT3', '10', '[{"lot": "MADE-1", "qty": 10}]')); end $$;
select t.ok('stock by lot', 'recorded by customs, exactly that much is loaded', t.lot_of('T-FG', 'MADE-1') @> '{"usable": 20, "may": 0, "loaded": 10}' and t.booked('T-FG', 'MADE-1') = '20 usable 0 held', t.lot_of('T-FG', 'MADE-1')::text);
reset role;
select t.refused('stock by lot', 'production does not use goods that were loaded or held back', format('insert into goods_services.lot_consumption (organization_uid, output_item, output_lot, input_item, input_lot, qty, consumed_on) values (%L, ''T-FG'', ''MADE-1'', ''T-RAW'', ''LK-1'', 26, current_date)', t.org()), 'Not so much of lot LK-1 is usable');
select t.ok('stock by lot', 'every lot with an entry stands the same in both books', not exists (select 1 from (select distinct e.organization_uid, e.item_code, e.lot_no from goods_services.lot_entry e) l
  where goods_services.lot_available(l.organization_uid, l.item_code, l.lot_no) <> (select coalesce(sum(m.qty), 0) from goods_services.stock_move m where m.organization_uid = l.organization_uid and m.item_code = l.item_code and m.lot_no = l.lot_no and m.bin_code is distinct from 'QUARANTINE')));

-- ---------- local content from the lots ----------
set session_replication_role = replica;
insert into goods_services.recipe (organization_uid, item_code, version, base_qty, status, effective_from) select t.org(), 'T-FG', 90, 10, 'DRAFT', current_date - 1 where not exists (select 1 from goods_services.recipe r where r.organization_uid = t.org() and r.item_code = 'T-FG' and r.version = 90);
insert into goods_services.recipe_line (organization_uid, recipe_id, line_no, component_code, qty) select t.org(), r.recipe_id, 1, 'T-RAW', 20 from goods_services.recipe r where r.organization_uid = t.org() and r.item_code = 'T-FG' and r.version = 90;
set session_replication_role = origin;
set role authenticated;
select t.as_person('manager');
select t.refused('stock by lot', 'local content of a product without an approved bill of material', $$ select public.fn_ida_content_propose('T-RAW') $$, 'approved bill of material');
reset role;
set session_replication_role = replica;
update goods_services.recipe set status = case version when 90 then 'APPROVED' else 'RETIRED' end, approved_at = now() where organization_uid = t.org() and item_code = 'T-FG';
set session_replication_role = origin;
create function t.offered() returns jsonb language sql stable as $$ select l from jsonb_array_elements(public.fn_ida_content_propose('T-FG') -> 'lines') l where l ->> 'item_code' = 'T-RAW' $$;
grant execute on function t.offered() to public;
set role authenticated;
select t.as_person('manager');
select t.ok('stock by lot', 'a lot without a paper of the maker is offered as not local', t.offered() ->> 'local_pct' = '0' and t.offered() ->> 'evidence' is null, t.offered()::text);
reset role;
select goods_services.correct_lot_origin(t.org(), 'T-RAW', 'LK-1', 'EG', 'SUPPLIER_DECLARATION', 'MAKER-1', 'The paper of the maker came');
set role authenticated;
select t.as_person('manager');
select t.ok('stock by lot', 'with it the lot counts as local, with its value for one unit of the product', t.offered() @> '{"lot": "LK-1", "made_in": "EG", "local_pct": 100, "evidence": "MAKER-1 / LK-1"}' and (t.offered() ->> 'value')::numeric = 4, t.offered()::text);
reset role;

-- ---------- unloaded before this release ----------
update ops.warehouse_work set from_before = true where shipment_id = t.id('ST-IN2');
select goods_services.fn_lots_undo(t.id('ST-IN2'), 'As it was before');
set role authenticated;
select t.as_person('warehouse');
select t.ok('stock by lot', 'earlier unloadings are listed apart', t.in_home('ST-IN2') = 'UNLOAD EARLIER' and t.next('ST-IN2') #>> '{receipt,earlier}' = 'true', t.in_home('ST-IN2'));
do $$ begin perform t.do(t.grn('ST-IN2', '[{"lot": "OLD-1", "qty": 10}]', 'GRN-60')); end $$;
select t.ok('stock by lot', 'and one that a person chooses comes into stock', t.there('T-RAW', 'OLD-1') = '10 usable 0 held' and t.in_home('ST-IN2') = 'UNLOAD DONE');
reset role;
update goods_services.goods_services set serial_tracked = false where organization_uid = t.org() and item_code = 'T-FG';
select t.both_ways(true);
