-- Orders: by hand, imported from Excel (the rows that src/features/orders/lib/ordersBulk.ts sends), partner approval, sharing and linking.
set role authenticated;

select t.as_person('manager');
select t.keep('delta_as_vendor', (public.fn_request_stakeholder('Delta Mills', '100000002', 'EG', 'VENDOR')->>'id')::uuid);
select t.ok('orders', 'a partner that is already on the portal is found by its tax number, not made twice', t.id('delta_as_vendor') = t.id('DELTA'));

-- by hand, by the purchaser
select t.as_person('purchaser');
select t.keep('po', (public.fn_save_orders('PO', jsonb_build_array(jsonb_build_object('order_no', 'PO-1', 'order_date', '2026-12-01', 'incoterm', 'fob',
  'currency', 'usd', 'stakeholder_id', t.id('DELTA'), 'lines', jsonb_build_array(
    jsonb_build_object('line_no', 1, 'item_code', 'FLOUR', 'description_en', 'Flour', 'uom', 'kg', 'qty', 1000, 'unit_price', 0.4),
    jsonb_build_object('line_no', 2, 'item_code', 'BAGS', 'description_en', 'Bags', 'uom', 'pcs', 'qty', 20, 'unit_price', 1.5)))))->'saved'->0->>'id')::uuid);
select t.ok('orders', 'a purchase order is saved with its lines, codes in capitals', (select o.incoterm = 'FOB' and o.currency = 'USD' and o.status = 'open' and o.entry_source = 'MANUAL'
    and (select sum(l.qty * l.unit_price) = 430 and bool_and(l.uom = upper(l.uom)) from public.purchase_order_lines l where l.order_id = o.id)
  from public.purchase_orders o where o.id = t.id('po')));

create function pg_temp.order_with(changes jsonb, line jsonb default '{}') returns text language sql as $$
  select format('select public.fn_save_orders(%L, %L)', 'PO', jsonb_build_array(jsonb_build_object('order_no', 'PO-9', 'order_date', '2026-12-01', 'stakeholder_id', t.id('DELTA'),
    'lines', jsonb_build_array(jsonb_build_object('line_no', 1, 'item_code', 'X', 'description_en', 'X', 'uom', 'KG', 'qty', 1, 'unit_price', 1) || line)) || changes)) $$;
select t.refused('orders', 'no order number', pg_temp.order_with('{"order_no": " "}'), 'order number is required');
select t.refused('orders', 'no order date', pg_temp.order_with('{"order_date": ""}'), 'order date is required');
select t.refused('orders', 'an unknown Incoterm', pg_temp.order_with('{"incoterm": "XXX"}'), 'unknown Incoterm');
select t.refused('orders', 'FCA without its place', pg_temp.order_with('{"incoterm": "FCA"}'), 'choose FCS (shipper premises) or FCC (carrier premises)');
select t.ok('orders', 'the list offers FCS and FCC instead of FCA', (select array_agg(m.code order by m.code) @> '{FCC,FCS}' and not 'FCA' = any (array_agg(m.code)) from public.fn_master_incoterms() m));
select t.refused('orders', 'an unknown unit', pg_temp.order_with('{}', '{"uom": "ELL"}'), 'unknown UOM');
select t.refused('orders', 'a quantity of 0', pg_temp.order_with('{}', '{"qty": 0}'), 'quantity above 0');
select t.refused('orders', 'a negative price', pg_temp.order_with('{}', '{"unit_price": -1}'), 'price of 0 or more');
select t.refused('orders', 'text where a number belongs', pg_temp.order_with('{}', '{"qty": "many"}'), 'must be numbers');
select t.refused('orders', 'no lines', pg_temp.order_with('{"lines": []}'), 'at least one goods/service');
select t.refused('orders', 'a partner that is not linked to the organization', pg_temp.order_with(jsonb_build_object('stakeholder_id', t.id('OTHER'))), 'not linked');
select t.refused('orders', 'the same number twice for one partner', pg_temp.order_with('{"order_no": "po-1"}'), 'already has an order');
select t.ok('orders', 'a refused order leaves nothing behind', (select count(*) = 1 from public.purchase_orders));

-- who may do what
select t.refused('orders', 'the purchaser makes no sales orders', replace(pg_temp.order_with('{}'), '''PO''', '''SO'''), 'Only Sales');
select t.as_person('seller');
select t.refused('orders', 'the seller makes no purchase orders', pg_temp.order_with('{}'), 'Only Purchasing');
select t.refused('orders', 'the seller cancels no purchase order', format('select public.fn_set_order_cancelled(''PO'', %L, true)', t.id('po')), 'cannot change');
select t.as_person('other_manager');
select t.ok('orders', 'another organization does not see the order', not exists (select 1 from public.purchase_orders));
select t.refused('orders', 'another organization does not cancel it', format('select public.fn_set_order_cancelled(''PO'', %L, true)', t.id('po')), 'cannot change');
select t.refused('orders', 'nobody saves orders for another organization', format('select public.fn_save_orders(''PO'', ''[{"order_no":"1"}]'', %L)', t.id('NILE')), 'Only Purchasing');

-- import from Excel: new, existing (skip and update) and the setting "by hand only"
select t.as_person('purchaser');
create function pg_temp.import(mode text, no text, qty numeric) returns jsonb language sql as $$
  select public.fn_save_orders('PO', jsonb_build_array(jsonb_build_object('order_no', no, 'order_date', '2026-12-02', 'stakeholder_id', t.id('DELTA'), 'on_existing', mode,
    'lines', jsonb_build_array(jsonb_build_object('line_no', '1', 'item_code', 'FLOUR', 'description_ar', 'دقيق', 'uom', 'KG', 'qty', qty::text, 'unit_price', '0.5'))))) $$;
select t.ok('import', 'a new order comes in and is marked as imported', (pg_temp.import('skip', 'PO-2', 5)->'saved'->0->>'order_no') = 'PO-2'
  );
select t.ok('import', 'its source is recorded', (select entry_source = 'SOURCE' from public.purchase_orders where order_no = 'PO-2'));
select t.ok('import', 'skip leaves an existing order alone', pg_temp.import('skip', 'PO-2', 99)->'skipped'->0->>'order_no' = 'PO-2');
select t.ok('import', 'and keeps its quantity', (select l.qty = 5 from public.purchase_order_lines l join public.purchase_orders o on o.id = l.order_id where o.order_no = 'PO-2'));
select pg_temp.import('update', 'PO-2', 7);
select t.ok('import', 'update replaces the lines and makes no second order', (select count(*) = 1 and min(l.qty) = 7 from public.purchase_order_lines l join public.purchase_orders o on o.id = l.order_id where o.order_no = 'PO-2'));
select public.fn_set_order_cancelled('PO', (select id from public.purchase_orders where order_no = 'PO-2'), true);
select t.ok('import', 'a cancelled order is not changed by an import', pg_temp.import('update', 'PO-2', 8)->'skipped'->0->>'reason' = 'cancelled');
select t.as_person('manager');
select public.fn_order_entry_save('MANUAL', 'BOTH');
select t.as_person('purchaser');
select t.refused('import', 'an organization that enters orders by hand only', 'select pg_temp.import(''skip'', ''PO-3'', 1)', 'by hand only');
select t.refused('import', 'the purchaser does not change that setting', 'select public.fn_order_entry_save(''BOTH'', ''BOTH'')', 'Only the Logistics Manager');
select t.as_person('manager');
select public.fn_order_entry_save('BOTH', 'BOTH');

-- a new partner asked for by the purchaser waits for the manager
select t.as_person('purchaser');
select t.keep('new_vendor', (public.fn_request_stakeholder('Fresh Vendor', '100000009', 'EG', 'VENDOR')->>'id')::uuid);
select t.refused('partners', 'the purchaser does not approve a partner', format('select public.fn_decide_stakeholder(%L, true)', t.id('new_vendor')), 'Only the Logistics Manager');
select t.as_person('manager');
select public.fn_decide_stakeholder(t.id('new_vendor'), true);
select t.ok('partners', 'the manager approves it', (select approval_status = 'approved' from public.tenant_stakeholders where stakeholder_id = t.id('new_vendor')));

-- the vendor sees the shared order and links its own sales order
select t.as_person('delta_manager');
select public.fn_request_stakeholder('Nile Foods', '100000001', 'EG', 'CUSTOMER');
select t.ok('order links', 'the vendor does not see the order before the two organizations are connected', public.fn_shared_orders('SO')::text not like '%PO-1%');
reset role;
insert into public.organization_connections (id, from_tenant, to_tenant, status) values (t.keep('connection', gen_random_uuid()), t.id('NILE'), t.id('DELTA'), 'pending') on conflict do nothing;
update t.ids set id = (select c.id from public.organization_connections c where t.id('NILE') in (c.from_tenant, c.to_tenant) and t.id('DELTA') in (c.from_tenant, c.to_tenant)) where k = 'connection';
update public.organization_connections set from_tenant = t.id('NILE'), to_tenant = t.id('DELTA'), status = 'pending' where id = t.id('connection');
set role authenticated;
select t.as_person('manager');
select t.refused('order links', 'the organization that asked does not answer its own request', format('select public.fn_connection_decide(%L, true)', t.id('connection')), 'that was asked');
select t.as_person('delta_manager');
select public.fn_connection_decide(t.id('connection'), true);
select t.ok('order links', 'after its yes the vendor sees the purchase order that is for it', public.fn_shared_orders('SO')::text like '%PO-1%');
select t.keep('so', (public.fn_save_orders('SO', jsonb_build_array(jsonb_build_object('order_no', 'SO-77', 'order_date', '2026-12-03', 'stakeholder_id', t.id('NILE'),
  'lines', jsonb_build_array(jsonb_build_object('line_no', 1, 'item_code', 'FLOUR', 'description_en', 'Flour', 'uom', 'KG', 'qty', 1000, 'unit_price', 0.4)))))->'saved'->0->>'id')::uuid);
select t.ok('order links', 'its sales order is suggested', public.fn_order_link_suggest('PO', t.id('po'))->0->>'order_no' = 'SO-77');
select public.fn_order_link('PO', t.id('po'), t.id('so'));
select t.ok('order links', 'the two orders are linked', (select status = 'linked' from public.order_links where other_order = t.id('po')));
select t.as_person('other_manager');
select t.refused('order links', 'a third organization links nothing', format('select public.fn_order_link(''PO'', %L, %L)', t.id('po'), t.id('so')), 'not shared');
reset role;
