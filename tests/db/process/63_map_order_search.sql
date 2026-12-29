-- The search of My MAP finds a shipment by its purchase and sales orders and by their lines (owner, 25 Dec 2026).
reset role;
select t.as_person('manager');
select t.ship('MAP-PO'); select t.ship('MAP-SO'); select t.ship('MAP-TEST'); select t.ship('MAP-NONE'); select t.ship('MAP-START');
set session_replication_role = replica;
update public.shipments set is_test = true where id = t.id('MAP-TEST');
insert into public.purchase_orders (id, tenant_id, stakeholder_id, order_no, order_date) values (md5('map_po')::uuid, t.id('NILE'), t.id('DELTA'), 'MAPO-77', current_date);
insert into public.purchase_order_lines (id, order_id, tenant_id, line_no, item_code, description_en, description_ar, uom, qty, unit_price, hs_code, line_key) values
  (md5('map_po1')::uuid, md5('map_po')::uuid, t.id('NILE'), 1, 'ZQ-DYE-1', 'Quartz indigo', 'صبغة نيلي', 'KG', 10, 1, '3204170000', 'map1'),
  (md5('map_po2')::uuid, md5('map_po')::uuid, t.id('NILE'), 2, 'ZQ-DYE-2', 'Quartz scarlet', null, 'KG', 10, 1, null, 'map2');
insert into public.sales_orders (id, tenant_id, stakeholder_id, order_no, order_date) values (md5('map_so')::uuid, t.id('NILE'), t.id('DELTA'), 'MASO-88', current_date);
insert into public.sales_order_lines (id, order_id, tenant_id, line_no, item_code, description_en, uom, qty, unit_price, line_key) values
  (md5('map_so1')::uuid, md5('map_so')::uuid, t.id('NILE'), 1, 'ZQ-SHIRT', 'Quartz 100% shirt', 'KG', 5, 1, 'map3');
insert into ops.shipment_line (shipment_id, tenant_id, po_line_id, so_line_id, quantity, uom) values
  (t.id('MAP-PO'), t.id('NILE'), md5('map_po1')::uuid, null, 10, 'KG'), (t.id('MAP-PO'), t.id('NILE'), md5('map_po2')::uuid, null, 10, 'KG'),
  (t.id('MAP-SO'), t.id('NILE'), null, md5('map_so1')::uuid, 5, 'KG'), (t.id('MAP-TEST'), t.id('NILE'), md5('map_po1')::uuid, null, 1, 'KG');
-- starts from an approved order, its goods are not loaded yet
delete from ops.shipment_order where shipment_id = t.id('MAP-START');
insert into public.purchase_orders (id, tenant_id, stakeholder_id, order_no, order_date) values (md5('map_start')::uuid, t.id('NILE'), t.id('DELTA'), 'MAPO-99', current_date);
insert into public.purchase_order_lines (id, order_id, tenant_id, line_no, item_code, description_en, uom, qty, unit_price, line_key) values
  (md5('map_start1')::uuid, md5('map_start')::uuid, t.id('NILE'), 1, 'YK-ZIP', 'Yellow zip', 'PCS', 10, 1, 'map4');
insert into ops.shipment_order (shipment_id, tenant_id, po_id) values (t.id('MAP-START'), t.id('NILE'), md5('map_start')::uuid);
set session_replication_role = origin;

create function t.finds(words text[], lang text default 'en') returns jsonb language sql stable as $$ select public.fn_map_order_search(words, null, lang) $$;
create function t.found_ships(words text[]) returns text language sql stable security definer as $$
  select string_agg(s.reference, ' ' order by s.reference) from jsonb_array_elements(public.fn_map_order_search(words)) x join public.shipments s on s.id = (x ->> 'id')::uuid $$;
grant execute on all functions in schema t to public;

-- the Logistics Director of 45_user_modules.sql, only here
update public.director_organizations set ended_at = null where user_id = t.id('um_director');
set role authenticated;
select t.as_person('manager');
select t.ok('map search', 'a PO number finds its shipment, not the test run', t.found_ships('{mapo-77}') = 'MAP-PO', t.found_ships('{mapo-77}'));
select t.ok('map search', 'and tells the order once, without its lines', t.finds('{mapo-77}') -> 0 -> 'found' = '[{"kind": "PO", "no": "MAPO-77"}]', t.finds('{mapo-77}')::text);
select t.ok('map search', 'an SO number finds its shipment', t.found_ships('{MASO-88}') = 'MAP-SO');
select t.ok('map search', 'a code finds the one line', t.finds('{zq-dye-2}') -> 0 -> 'found' = '[{"kind": "PO", "no": "MAPO-77", "line": 2, "code": "ZQ-DYE-2", "name": "Quartz scarlet"}]', t.finds('{zq-dye-2}')::text);
select t.ok('map search', 'a name finds the lines of purchase and sales orders', t.found_ships('{quartz}') = 'MAP-PO MAP-SO');
select t.ok('map search', 'an Arabic name too, shown in Arabic', t.finds('{نيلي}', 'ar') -> 0 -> 'found' -> 0 ->> 'name' = 'صبغة نيلي', t.finds('{نيلي}', 'ar')::text);
select t.ok('map search', 'the approved order a shipment starts from finds it, by number and by line', t.found_ships('{mapo-99}') = 'MAP-START' and t.found_ships('{yk-zip}') = 'MAP-START', t.finds('{yk-zip}')::text);
select t.ok('map search', 'an HS code too', t.found_ships('{3204170000}') like '%MAP-PO%');
select t.ok('map search', 'it tells which words an order has', t.finds('{mapo-77,nowhere,indigo}') -> 0 -> 'w' = '[1, 3]', t.finds('{mapo-77,nowhere,indigo}')::text);
select t.ok('map search', 'the line with most words comes first', t.finds('{quartz,scarlet}') @> '[{"found": [{"line": 2}]}]' and (select x -> 'found' -> 0 ->> 'line' = '2' from jsonb_array_elements(t.finds('{quartz,scarlet}')) x where x ->> 'id' = t.id('MAP-PO')::text));
select t.ok('map search', 'percent is a sign like any other', t.found_ships('{100%}') = 'MAP-SO' and t.found_ships('{1%0}') is null);
select t.ok('map search', 'one letter, no word and nothing find nothing', t.finds('{q}') = '[]' and t.finds('{}') = '[]' and t.finds(null) = '[]');
select t.as_person('platform');
select t.ok('map search', 'a Portal Admin finds it in all organizations and in the chosen one, not in another', t.found_ships('{mapo-77}') = 'MAP-PO'
  and jsonb_array_length(public.fn_map_order_search('{mapo-77}', t.id('NILE'))) = 1 and public.fn_map_order_search('{mapo-77}', t.id('OTHER')) = '[]');
select t.as_person('um_director');
select public.fn_user_module_save(t.id('manager'), 'FIN', false);
select t.as_person('manager');
select t.ok('map search', 'a module that is off is not found', not exists (select 1 from jsonb_array_elements(t.finds('{mapo-77}')) x join public.shipments s on s.id = (x ->> 'id')::uuid join public.modules m on m.id = s.module_id where m.code::text = 'FIN'));
select t.as_person('um_director');
select public.fn_user_module_save(t.id('manager'), 'FIN', true);
reset role;

-- A shipment delivered long ago is found by its numbers and its orders, and never comes with the map (owner, 27 and 29 Dec 2026).
select t.as_person('manager');
select t.ship('MAP-OLD'); select t.ship('MAP-OLDTEST'); select t.ship('MAP-NEWDONE');
set session_replication_role = replica;
update public.shipments set status = 'COMPLETED', completed_at = now() - interval '200 days', is_test = reference = 'MAP-OLDTEST' where id in (t.id('MAP-OLD'), t.id('MAP-OLDTEST'));
update public.shipments set status = 'COMPLETED', completed_at = now() - interval '3 days' where id = t.id('MAP-NEWDONE');
insert into ops.shipment_reference (shipment_id, tenant_id, ref_type, ref_value) values (t.id('MAP-OLD'), t.id('NILE'), 'BL', 'ZQBL445566');
insert into public.purchase_orders (id, tenant_id, stakeholder_id, order_no, order_date) values (md5('map_old')::uuid, t.id('NILE'), t.id('DELTA'), 'MAPO-55', current_date);
insert into public.purchase_order_lines (id, order_id, tenant_id, line_no, item_code, description_en, uom, qty, unit_price, line_key) values
  (md5('map_old1')::uuid, md5('map_old')::uuid, t.id('NILE'), 1, 'XW-LINEN-7', 'Washed linen', 'KG', 10, 1, 'map5');
insert into ops.shipment_line (shipment_id, tenant_id, po_line_id, quantity, uom) values (t.id('MAP-OLD'), t.id('NILE'), md5('map_old1')::uuid, 10, 'KG');
set session_replication_role = origin;
create function t.on_map(find text[] default null, organization uuid default null) returns text language sql stable as $$
  select string_agg(x ->> 'reference' || ':' || (x ->> 'status'), ' ' order by x ->> 'reference') from jsonb_array_elements(public.fn_my_map(organization, false, find) -> 'shipments') x where x ->> 'reference' like 'MAP-%' $$;
grant execute on all functions in schema t to public;
set role authenticated;
select t.as_person('manager');
select t.ok('map search', 'a shipment delivered 3 days ago comes with the map, one of 200 days ago does not', t.on_map() like '%MAP-NEWDONE:DELIVERED%' and t.on_map() not like '%MAP-OLD%', t.on_map());
select t.ok('map search', 'its number finds the old one, not a test run', t.on_map('{map-old}') = 'MAP-OLD:DELIVERED', t.on_map('{map-old}'));
select t.ok('map search', 'its B/L too, and only when every word fits', t.on_map('{zqbl4455}') = 'MAP-OLD:DELIVERED' and t.on_map('{zqbl4455,map-old}') = 'MAP-OLD:DELIVERED' and t.on_map('{zqbl4455,nowhere}') is null);
select t.ok('map search', 'a part of an item code and of its order finds the old one, and tells the line', t.on_map('{-linen-,apo-55,ashed}') = 'MAP-OLD:DELIVERED' and t.found_ships('{-linen-}') = 'MAP-OLD', t.finds('{-linen-}')::text);
select t.ok('map search', 'the twelfth word counts too', t.on_map('{map,ma,ap,p-,-o,ol,ld,map-,ap-o,p-ol,-old,linen}') = 'MAP-OLD:DELIVERED' and t.on_map('{map,ma,ap,p-,-o,ol,ld,map-,ap-o,p-ol,-old,nowhere}') is null);
select t.ok('map search', 'what the map has already, two letters and no word find nothing', t.on_map('{map-newdone}') is null and t.on_map('{ma}') is null and t.on_map('{}') is null);
select t.as_person('platform');
select t.ok('map search', 'a Portal Admin finds it in its own organization, not in another', t.on_map('{map-old}', t.id('NILE')) = 'MAP-OLD:DELIVERED' and t.on_map('{map-old}', t.id('OTHER')) is null);
reset role;
select t.as_person('platform');
update public.director_organizations set ended_at = now() where user_id = t.id('um_director');
