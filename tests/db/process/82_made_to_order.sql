-- Material bought to order and to stock, line by line of a purchase order: the exports of a sales order use what was bought for it first, nobody else may use
-- what is still kept for it, and a shortage comes from stock only when somebody says so.
set client_min_messages = warning;
insert into goods_services.goods_services (organization_uid, item_code, description, type_code, base_uom, status, is_manufacturable)
  select g.organization_uid, x.code, x.name, g.type_code, g.base_uom, 'DRAFT', x.made from goods_services.goods_services g, (values ('M-FG', 'Product made for an order', true), ('M-MAT', 'Material bought to order and to stock', false)) x (code, name, made) where g.item_code = 'C-MAT';
create function t.m_line(no text) returns uuid language sql stable security definer as $$ select coalesce((select l.id from public.purchase_order_lines l join public.purchase_orders o on o.id = l.order_id where o.order_no = no), (select l.id from public.sales_order_lines l join public.sales_orders o on o.id = l.order_id where o.order_no = no)) $$;
create function t.m_order(kind text, no text, code text, qty numeric) returns text language sql stable as $$ select format('select public.fn_save_orders(%L, %L)', kind, jsonb_build_array(jsonb_build_object('order_no', no, 'order_date', current_date - 60, 'approved_on', current_date - 59, 'approval_ref', 'ERP-' || no, 'currency', 'EGP', 'stakeholder_id', t.id('DELTA'),
  'lines', jsonb_build_array(jsonb_build_object('line_no', 1, 'item_code', code, 'description_en', 'Goods', 'uom', 'KG', 'qty', qty, 'unit_price', 10))))) $$;
-- where the goods of a declaration come from, straight into the tables: file 73 tests the way to them
create function t.m_from(decl text, orders text[], qty numeric) returns void language plpgsql security definer as $$ declare v uuid; o text; begin
  perform set_config('session_replication_role', 'replica', true);
  delete from cst.declaration_source where declaration_line_id = t.dline(decl);
  foreach o in array orders loop
    insert into ops.shipment_line (shipment_id, tenant_id, po_line_id, so_line_id, quantity, uom) select t.id('M-1'), t.id('NILE'), case when o like 'MP%' then t.m_line(o) end, case when o like 'MS%' then t.m_line(o) end, qty / cardinality(orders), 'KG' returning id into v;
    insert into cst.declaration_source (tenant_id, declaration_line_id, shipment_line_id, declared, quantity, uom, factor, factor_basis) values (t.id('NILE'), t.dline(decl), v, qty / cardinality(orders), qty / cardinality(orders), 'KG', 1, 'SAME');
  end loop;
  perform set_config('session_replication_role', 'origin', true); end $$;
create function t.m_import(no text, kg numeric, days integer) returns void language plpgsql security definer as $$ begin
  perform t.import(no, kg, 1000, jsonb_build_object('regime', 'TEMP_ADMISSION', 'released_at', current_date - days, 'lodged_at', current_date - days - 5, 'lines', jsonb_build_array(jsonb_build_object('item_code', 'M-MAT', 'hs_code', '110100', 'quantity', kg, 'uom', 'KG', 'customs_value', 1000, 'origin_country', 'EG'))));
  perform t.do(t.receive_no(no)); end $$;
create function t.m_export(no text, qty numeric) returns text language sql stable as $$ select t.declaration_sql(no, jsonb_build_object('decl_type', 'ECD', 'regime', 'EXPORT', 'ucr_no', '2026000000000000019', 'status', 'RELEASED', 'released_at', current_date, 'lines', jsonb_build_array(jsonb_build_object('item_code', 'M-FG', 'hs_code', '110100', 'quantity', qty, 'uom', 'KG', 'customs_value', 5000, 'origin_country', 'EG')))) $$;
create function t.m_use(ecd text, qty numeric, save boolean default false, stock boolean default false, lots jsonb default null) returns text language sql stable as $$
  select format('select public.fn_export_consumption_build(null, ''M-FG'', %s, ''{}'', current_date, ''{}'', null, %L, null, %L, %L, %L)', qty, t.dline(ecd), save, lots, stock) $$;
create function t.m_took(sql text) returns text language plpgsql as $$ declare j jsonb; begin execute sql into j;
  return concat_ws(' ', (select string_agg(concat_ws(':', a ->> 'lot_no', trim_scale((a ->> 'qty')::numeric), case when (a ->> 'for_order')::boolean then 'order' else 'stock' end), ' ' order by n) from jsonb_array_elements(j -> 'allocations') with ordinality x (a, n)),
    (select string_agg('short:' || trim_scale((s ->> 'qty_not_in_custody')::numeric) || case when (s ->> 'for_order')::boolean then ':order' else '' end, ' ') from jsonb_array_elements(j -> 'not_in_custody') s)); end $$;
create function t.m_for(po text, orders jsonb) returns text language sql stable as $$ select t.rpc('fn_order_made_for', jsonb_build_object('line_id', t.m_line(po), 'rows', (select coalesce(jsonb_agg(jsonb_build_object('so_line_id', t.m_line(o.key), 'qty', o.value)), '[]') from jsonb_each(orders) o))) $$;
create function t.m_kept(so text) returns numeric language sql stable security definer as $$ select sum(f.kept) from cst.fn_made_for(t.id('NILE')) f where f.so_line_id = t.m_line(so) $$;
create function t.m_id(po text) returns uuid language sql stable security definer as $$ select id from public.purchase_orders where order_no = po $$;
create function t.m_undo(ecd text) returns text language sql stable security definer as $$ select format('select public.fn_export_consumption_reverse(null, %s)', max(c.consumption_id)) from goods_services.export_consumption c where c.declaration_line_id = t.dline(ecd) and c.kind = 'BUILD' $$;

set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(format('select public.fn_recipe_save(%L, %L)', t.id('NILE'), jsonb_build_object('item_code', 'M-FG', 'effective_from', current_date - 400, 'lines', jsonb_build_array(jsonb_build_object('component_code', 'M-MAT', 'qty', 0.5), jsonb_build_object('component_code', 'M-MAT', 'qty', 0.5))))); end $$;
reset role;
create function t.m_recipe() returns bigint language sql stable security definer as $$ select max(recipe_id) from goods_services.recipe where item_code = 'M-FG' $$;
set role authenticated;
select public.fn_recipe_status(t.id('NILE'), t.m_recipe(), 'APPROVE') is not null;

-- 600 and 400 kg of one order line, and 200 kg that no order knows; the last to come has the latest deadline
-- (the declarations come first here, because goods of an approved order name their shipment)
do $$ begin perform t.ship('M-1'); perform t.m_import('MI-1', 600, 60); perform t.m_import('MI-2', 400, 40); perform t.m_import('MI-S', 200, 80); perform t.do(t.m_export('MX-1', 500)); perform t.do(t.m_export('MX-2', 300)); perform t.do(t.m_export('MX-3', 100));
  perform t.do(t.m_order('PO', 'MP-1', 'M-MAT', 1000)); perform t.do(t.m_order('SO', 'MS-1', 'M-FG', 500)); perform t.do(t.m_order('SO', 'MS-2', 'M-FG', 500)); 
  perform t.m_from('MI-1', '{MP-1}', 600); perform t.m_from('MI-2', '{MP-1}', 400); perform t.m_from('MX-1', '{MS-1}', 500); perform t.m_from('MX-2', '{MS-2}', 300); perform t.m_from('MX-3', '{MS-1,MS-2}', 100); end $$;
select t.ok('made to order', 'without a split everything is stock: the nearest deadline first, and a material on two lines of the recipe is not counted twice', t.m_took(t.m_use('MX-1', 1300)) = 'MI-S/1:200:stock MI-1/1:450:stock MI-1/1:150:stock MI-2/1:400:stock short:100', t.m_took(t.m_use('MX-1', 1300)));

-- what a split refuses
select t.refused('made to order', 'more than was ordered', t.m_for('MP-1', '{"MS-1": 700, "MS-2": 301}'), 'Only 1000 of this line were ordered');
select t.refused('wrong input', 'material bought for an order without a quantity', t.m_for('MP-1', '{"MS-1": 0}'), 'above 0');
select t.refused('made to order', 'a sales order line that does not exist', t.m_for('MP-1', '{"MP-1": 1}'), 'Choose a line of a sales order');
select t.refused('made to order', 'the same sales order line twice', t.rpc('fn_order_made_for', jsonb_build_object('line_id', t.m_line('MP-1'), 'rows', jsonb_build_array(jsonb_build_object('so_line_id', t.m_line('MS-1'), 'qty', 1), jsonb_build_object('so_line_id', t.m_line('MS-1'), 'qty', 1)))), 'is there twice');
select t.refused('made to order', 'a call without its list', t.rpc('fn_order_made_for', jsonb_build_object('line_id', t.m_line('MP-1'))), 'Enter the sales orders');
select t.as_person('warehouse');
select t.refused('no right', 'the warehouse says for whom material is bought', t.m_for('MP-1', '{"MS-1": 1}'), 'Order line not found');
select t.as_person('other_manager');
select t.refused('made to order', 'nor does another organization', t.m_for('MP-1', '{"MS-1": 1}'), 'Order line not found');
reset role;
select t.breaks('say for whom material is bought', 'manager', t.m_for('MP-1', '{"MS-1": 400, "MS-2": 300}'), 'ops.made_for', '{ops.made_for}');
set role authenticated;
do $$ begin perform t.do(t.m_for('MP-1', '{"MS-1": 400, "MS-2": 300}')); end $$;
select t.ok('again', 'the same split a second time changes nothing', (select count(*) = 2 and sum(m.qty) = 700 from ops.made_for m) and t.m_kept('MS-1') = 400 and t.m_kept('MS-2') = 300);
select t.ok('made to order', 'one line of the order is both: 700 to order, the rest to stock', (select jsonb_agg(x ->> 'order_no' order by x ->> 'order_no') = '["MS-1", "MS-2"]' from jsonb_array_elements(public.fn_order_progress(t.m_id('MP-1')) #> '{lines,0,made_for}') x));
select t.ok('made to order', 'the sales order lines can be chosen from a list', exists (select 1 from jsonb_array_elements(public.fn_order_progress(t.m_id('MP-1')) -> 'sold') x where (x ->> 'id')::uuid = t.m_line('MS-1') and x ->> 'order_no' = 'MS-1'));
select t.ok('made to order', 'the import lines say what is kept for whom', (select l -> 'made_for' @> '[{"order_no": "MS-1", "kept": 400}, {"order_no": "MS-2", "kept": 300}]' from jsonb_array_elements(public.fn_cmp_icd_home(null) -> 'icds') i cross join jsonb_array_elements(i -> 'lines') l where i ->> 'declaration_no' = 'MI-2'));

-- who gets what
select t.ok('made to order', 'an export of no order gets stock only: 200 and the 300 that are not kept', t.m_took(format('select public.fn_export_consumption_build(null, ''M-FG'', 600)')) = 'MI-S/1:200:stock MI-1/1:100:stock MI-1/1:200:stock short:100', t.m_took(format('select public.fn_export_consumption_build(null, ''M-FG'', 600)')));
select t.ok('made to order', 'the export of the order gets the material of its order, although stock has the nearer deadline', t.m_took(t.m_use('MX-1', 400)) = 'MI-1/1:200:order MI-1/1:200:order', t.m_took(t.m_use('MX-1', 400)));
select t.ok('made to order', 'a lot picked by hand comes first among the material of the order', t.m_took(t.m_use('MX-1', 200, false, false, '{"M-MAT": ["MI-2/1"]}')) = 'MI-2/1:100:order MI-2/1:100:order', t.m_took(t.m_use('MX-1', 200, false, false, '{"M-MAT": ["MI-2/1"]}')));
select t.ok('made to order', 'a shortage of the order is shown, and stock is not touched', t.m_took(t.m_use('MX-1', 500)) = 'MI-1/1:250:order MI-1/1:150:order short:100:order', t.m_took(t.m_use('MX-1', 500)));
select t.refused('made to order', 'and it is not saved like that', t.m_use('MX-1', 500, true), 'not enough: 100 KG of M-MAT are missing');
select t.ok('made to order', 'with TAKE THE REST FROM STOCK the rest is stock, never what is kept for the other order', t.m_took(t.m_use('MX-1', 1000, false, true)) = 'MI-1/1:400:order MI-S/1:100:stock MI-S/1:100:stock MI-1/1:200:stock MI-2/1:100:stock short:100', t.m_took(t.m_use('MX-1', 1000, false, true)));
select t.ok('made to order', 'an export for two orders may use what is kept for both', t.m_took(t.m_use('MX-3', 700)) = 'MI-1/1:350:order MI-1/1:250:order MI-2/1:100:order', t.m_took(t.m_use('MX-3', 700)));

-- the first export uses 300 of its 400
do $$ begin perform t.do(t.m_use('MX-1', 300, true)); end $$;
select t.ok('made to order', 'what an export used is kept no more', t.m_kept('MS-1') = 100 and t.m_kept('MS-2') = 300 and t.balance('MI-1') = 300, concat_ws(' ', t.m_kept('MS-1'), t.balance('MI-1')));
select t.ok('made to order', 'the page of the order says so', (select (x ->> 'used')::numeric = 300 from jsonb_array_elements(public.fn_order_progress(t.m_id('MP-1')) #> '{lines,0,made_for}') x where x ->> 'order_no' = 'MS-1'));
select t.refused('made to order', 'the split does not go below what was used', t.m_for('MP-1', '{"MS-1": 299, "MS-2": 300}'), '300 were used for this sales order already');
select t.refused('made to order', 'nor is the order taken out of it', t.m_for('MP-1', '{"MS-2": 300}'), '300 were used for this sales order already');
do $$ begin perform t.do(t.m_for('MP-1', '{"MS-1": 300, "MS-2": 300}')); end $$;
select t.ok('made to order', 'what is left over is stock once somebody frees it', t.m_kept('MS-1') = 0 and t.m_took('select public.fn_export_consumption_build(null, ''M-FG'', 700)') like '%short:100' and t.m_took(t.m_use('MX-1', 1)) = 'short:0.5:order short:0.5:order', t.m_took(t.m_use('MX-1', 1)));
do $$ begin perform t.do(t.m_use('MX-1', 100, true, true)); end $$;
select t.ok('made to order', 'the order took 100 from stock, the other one still has its 300', t.balance('MI-S') = 100 and t.m_kept('MS-2') = 300, t.balance('MI-S')::text);
do $$ begin perform t.do(t.m_undo('MX-1')); perform t.do(t.m_for('MP-1', '{"MS-1": 400, "MS-2": 300}')); end $$;
select t.ok('made to order', 'a reversed export gives its material back to the order', t.balance('MI-S') = 200 and t.m_kept('MS-1') = 100, t.m_kept('MS-1')::text);

-- a sales order that is cancelled keeps nothing
reset role;
update public.sales_orders set status = 'cancelled' where order_no = 'MS-2';
select t.ok('made to order', 'a cancelled sales order keeps nothing, its material is stock', t.m_kept('MS-2') = 0, t.m_kept('MS-2')::text);
set role authenticated;
select t.ok('made to order', 'and it can no longer be chosen', not exists (select 1 from jsonb_array_elements(public.fn_order_progress(t.m_id('MP-1')) -> 'sold') x where x ->> 'order_no' = 'MS-2'));
reset role;
