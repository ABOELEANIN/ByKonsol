-- Goods & services: what leaves DRAFT keeps its identity, stock is only ever added to, prices never overlap, and an
-- organization works with its own goods alone.
set client_min_messages = warning;
select t.as_person('manager');

create function t.good(code text, more jsonb default '{}', is_new boolean default false) returns text language sql as $$
  select format('select public.fn_item_save(%L, %L, %L)', t.id('NILE'), jsonb_build_object('item_code', code, 'description', 'Good ' || code) || more, is_new) $$;
create function t.move(m jsonb) returns text language sql as $$ select format('select public.fn_itemx_stock_post(%L, %L)', t.id('NILE'), m) $$;
create function t.stock(code text) returns jsonb language sql as $$
  select coalesce(jsonb_object_agg(b ->> 'site', (b ->> 'qty')::numeric), '{}') from jsonb_array_elements(public.fn_itemx_stock(t.id('NILE'), code) -> 'balances') b $$;
create function t.price(p jsonb) returns text language sql as $$ select format('select public.fn_itemx_price_save(%L, %L)', t.id('NILE'), '{"list": "RETAIL", "item_code": "OIL-1"}'::jsonb || p) $$;

-- the life of a good
select public.fn_item_save(t.id('NILE'), '{"item_code": " oil-1 ", "description": "Olive oil", "base_uom": "KG", "hs_code": "1101.00", "status": "DRAFT"}', true);
create function t.oil() returns jsonb language sql as $$ select public.fn_item_save(t.id('NILE'), '{"item_code": "OIL-1", "description": "Olive oil", "hs_code": "110100"}') $$;
select t.ok('goods', 'a code is kept in capitals, an HS code without its dots', t.oil() @> '{"item_code": "OIL-1", "hs_code": "110100", "status": "DRAFT"}', t.oil()::text);
select t.refused('goods', 'the same code twice', t.good('oil-1', '{}', true), 'already exists');
select t.refused('goods', 'an HS code that does not exist', t.good('OIL-1', '{"hs_code": "999999"}'), 'not in the HS list');
select t.refused('goods', 'a draft is not used before it was approved', t.good('OIL-1', '{"status": "ACTIVE"}'), 'cannot go from DRAFT to ACTIVE');
select public.fn_item_save(t.id('NILE'), '{"item_code": "OIL-1", "description": "Olive oil", "base_uom": "PCS", "status": "PENDING_APPROVAL"}');
select public.fn_item_save(t.id('NILE'), '{"item_code": "OIL-1", "description": "Olive oil", "base_uom": "KG", "status": "ACTIVE"}');
select t.ok('goods', 'the unit is chosen in the draft and stays afterwards, whatever a screen sends', t.oil() @> '{"base_uom": "PCS", "status": "ACTIVE"}', t.oil()::text);
select t.refused('goods', 'a good in use does not become a draft again', t.good('OIL-1', '{"status": "DRAFT"}'), 'cannot go from ACTIVE to DRAFT');

-- stock
select public.fn_itemx_site_save(t.id('NILE'), jsonb_build_object('code', k, 'name', k, 'place', 'UNL:EGZZP'), true) from unnest(array['cairo', 'alex']) k;
select t.move('{"item_code": "oil-1", "site_code": "CAIRO", "move_type": "RECEIPT", "qty": 100, "unit_cost": 2, "currency": "USD"}') as receipt,
  t.move('{"item_code": "OIL-1", "site_code": "CAIRO", "move_type": "ISSUE", "qty": 30}') as issue,
  t.move('{"item_code": "OIL-1", "site_code": "CAIRO", "to_site": "ALEX", "move_type": "TRANSFER", "qty": 25}') as transfer,
  t.move('{"item_code": "OIL-1", "site_code": "ALEX", "move_type": "ADJUST", "qty": -5}') as adjust \gset
:receipt; :issue; :transfer; :adjust;
select t.ok('stock', 'received 100, issued 30, moved 25 to the other site, corrected by 5', t.stock('OIL-1') = '{"CAIRO": 45, "ALEX": 20}', t.stock('OIL-1')::text);
select t.refused('stock', 'a move of nothing', t.move('{"item_code": "OIL-1", "site_code": "CAIRO", "move_type": "ISSUE", "qty": 0}'), 'more than 0');
select t.refused('stock', 'a transfer to the same site', t.move('{"item_code": "OIL-1", "site_code": "CAIRO", "to_site": "CAIRO", "move_type": "TRANSFER", "qty": 1}'), 'different site');
select t.refused('stock', 'a transfer to a site that does not exist takes nothing away', t.move('{"item_code": "OIL-1", "site_code": "CAIRO", "to_site": "MOON", "move_type": "TRANSFER", "qty": 1}') || '; set constraints all immediate', 'site');
-- goods that are not there cannot leave, whatever the move is called
select t.refused('stock', 'issuing more than there is', t.move('{"item_code": "OIL-1", "site_code": "CAIRO", "move_type": "ISSUE", "qty": 45.5}'), 'Not enough stock of OIL-1 at site CAIRO: 45 in this bin and lot, 45.5 needed');
select t.refused('stock', 'moving more to another site than there is', t.move('{"item_code": "OIL-1", "site_code": "ALEX", "to_site": "CAIRO", "move_type": "TRANSFER", "qty": 21}'), 'Not enough stock');
select t.refused('stock', format('%s of more than there is', k), t.move(jsonb_build_object('item_code', 'OIL-1', 'site_code', 'ALEX', 'move_type', k, 'qty', -21)), 'Not enough stock') from unnest(array['ADJUST', 'SCRAP', 'CONSUME', 'RETURN_OUT']) k;
select t.refused('stock', 'issuing from a bin that is empty, when the goods lie elsewhere', t.move('{"item_code": "OIL-1", "site_code": "CAIRO", "bin_code": "A-1", "move_type": "ISSUE", "qty": 1}'), ': 0 in this bin and lot, 1 needed');
select t.ok('stock', 'after the refusals the stock is as before', t.stock('OIL-1') = '{"CAIRO": 45, "ALEX": 20}', t.stock('OIL-1')::text);
select t.move('{"item_code": "OIL-1", "site_code": "ALEX", "move_type": "ISSUE", "qty": 20}') as all_of_it, t.move('{"item_code": "OIL-1", "site_code": "ALEX", "move_type": "RETURN_IN", "qty": 20}') as back \gset
:all_of_it;
select t.ok('stock', 'everything there is may leave', (t.stock('OIL-1') ->> 'ALEX')::numeric = 0, t.stock('OIL-1')::text);
:back;
select t.refused('stock', 'not even the owner of the database rewrites a move', 'update goods_services.stock_move set qty = 1', 'never changed or deleted');
select t.refused('stock', 'or deletes one', 'delete from goods_services.stock_move', 'never changed or deleted');

-- prices
select t.as_person('manager');
select public.fn_itemx_price_list_save(t.id('NILE'), '{"code": "retail", "name": "Retail", "currency": "usd", "is_default": true}', true);
select t.price('{"price": 10, "from": "2027-01-01", "to": "2027-03-31"}') as first, t.price('{"price": 9, "min_qty": 50, "from": "2027-01-01"}') as volume,
  t.price('{"price": 11, "from": "2027-04-01"}') as next \gset
:first; :volume; :next;
select t.refused('prices', 'two prices for the same day and quantity', t.price('{"price": 12, "from": "2027-03-31", "to": "2027-03-31"}'), 'already covers these dates');
select t.refused('prices', 'a price below zero', t.price('{"price": -1, "min_qty": 900}'), 'sales_price_price_check');
select public.fn_itemx_price_list_save(t.id('NILE'), '{"code": "RETAIL", "name": "Retail", "currency": "EGP", "is_default": true}');
select public.fn_itemx_price_list_save(t.id('NILE'), '{"code": "EXPORT", "name": "Export", "currency": "USD", "is_default": true}', true);
create function t.lists() returns jsonb language sql stable security definer as $$
  select jsonb_object_agg(price_list_code, currency || case when is_default then ' default' else '' end) from goods_services.price_list where organization_uid = t.org('NILE') $$;
select t.ok('prices', 'a list with prices keeps its currency, and one list is the default', t.lists() @> '{"RETAIL": "USD", "EXPORT": "USD default"}', t.lists()::text);

-- another organization
select t.as_person('other_manager');
select t.refused('goods', 'another organization changes nothing', t.good('OIL-1'), 'cannot open this organization');
select t.refused('stock', 'and moves no stock', t.move('{"item_code": "OIL-1", "site_code": "CAIRO", "move_type": "ISSUE", "qty": 1}'), 'cannot open this organization');
select t.refused('stock', 'and sees none', 'select t.stock(''OIL-1'')', 'cannot open this organization');
select t.as_person('manager');
select t.ok('stock', 'the stock of the first one is untouched', t.stock('OIL-1') = '{"CAIRO": 45, "ALEX": 20}', t.stock('OIL-1')::text);
