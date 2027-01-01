-- Another organization than the shipper bills a purchase, and another than the consignee is billed for a sale (docs/adr/0122).
set client_min_messages = warning;
reset role;
create function t.bill_sql(kind text, no text, more jsonb) returns text language sql stable as $$ select format('select public.fn_save_orders(%L, %L)', kind, jsonb_build_array(jsonb_build_object('order_no', no, 'order_date', current_date - 20, 'currency', 'EGP', 'stakeholder_id', t.id('DELTA'),
  'approved_on', current_date - 10, 'approved_by', 'Head', 'approval_ref', 'ERP-9', 'lines', jsonb_build_array(jsonb_build_object('line_no', 1, 'item_code', 'UP-MAT', 'description_en', 'Flour', 'uom', 'KG', 'qty', 100, 'unit_price', 7))) || more)) $$;
create function t.bill_of(k text) returns uuid language sql stable security definer as $$ select billing_party_id from public.purchase_orders where id = t.id(k) union all select billing_party_id from public.sales_orders where id = t.id(k) $$;
create function t.bill_state(k text) returns text language sql stable security definer as $$ select status::text from public.purchase_orders where id = t.id(k) union all select status::text from public.sales_orders where id = t.id(k) $$;
create function t.bill_link(ship text, po text, so text) returns void language sql security definer as $$ insert into ops.shipment_order (tenant_id, shipment_id, po_id, so_id) values (t.id('NILE'), t.id(ship), t.id(po), t.id(so)) $$;
select t.keep('NOT-OURS', core.org_create('Not Ours', '100000777', 'EG'));
grant execute on all functions in schema t to public;
set role authenticated;

-- the purchase: the trade house is in another country than the vendor
select t.as_person('manager');
select t.keep('TRADER', (public.fn_request_stakeholder('Bosphorus Trade House', 'TR-77001', 'TR', 'VENDOR') ->> 'id')::uuid);
select public.fn_decide_stakeholder(t.id('TRADER'), true);
select t.as_person('purchaser');
select t.keep('BILL-1', (t.saves(t.bill_sql('PO', 'BILL-1', jsonb_build_object('billing', jsonb_build_object('id', t.id('TRADER'))))) -> 'saved' -> 0 ->> 'id')::uuid);
select t.ok('billing party', 'a purchase order keeps who bills it', t.bill_of('BILL-1') = t.id('TRADER') and t.bill_state('BILL-1') = 'open', t.bill_state('BILL-1'));
select t.ok('billing party', 'it is in the approved version, by name', (select jsonb_array_length(v) = 1 and v #>> '{0,billing}' = 'Bosphorus Trade House' and v #>> '{0,kind}' = 'PO' from (select public.fn_order_versions(t.id('BILL-1')) as v) x), public.fn_order_versions(t.id('BILL-1'))::text);
select t.saves(t.bill_sql('PO', 'BILL-1', jsonb_build_object('id', t.id('BILL-1'), 'notes', 'Again')));
select t.ok('billing party', 'an order that is saved without the field keeps it', t.bill_of('BILL-1') = t.id('TRADER'));
select t.saves(t.bill_sql('PO', 'BILL-1', jsonb_build_object('id', t.id('BILL-1'), 'billing', null)));
select t.ok('billing party', 'emptied it is the vendor itself', t.bill_of('BILL-1') is null);
select t.ok('billing party', 'and that is another version of the order', jsonb_array_length(public.fn_order_versions(t.id('BILL-1'))) = 2);
select t.saves(t.bill_sql('PO', 'BILL-1', jsonb_build_object('id', t.id('BILL-1'), 'billing', jsonb_build_object('id', t.id('DELTA')))));
select t.ok('billing party', 'the vendor is not kept as somebody else', t.bill_of('BILL-1') is null);
select t.refused('billing party', 'an organization that is not an external one of ours', t.bill_sql('PO', 'BILL-1', jsonb_build_object('id', t.id('BILL-1'), 'billing', jsonb_build_object('id', t.id('NOT-OURS')))), 'not among your external organizations');

-- a new one waits for the Logistics Manager, and the order with it
select t.keep('BILL-2', (t.saves(t.bill_sql('PO', 'BILL-2', jsonb_build_object('billing', jsonb_build_object('name', 'Lotus Agency', 'tax_id', 'CN-88001', 'country', 'CN')))) -> 'saved' -> 0 ->> 'id')::uuid);
select t.ok('billing party', 'a new organization on the bill waits for its approval, and the order too', t.bill_of('BILL-2') is not null and t.bill_state('BILL-2') = 'awaiting_approval', t.bill_state('BILL-2'));
select t.as_person('manager');
select public.fn_decide_stakeholder(t.bill_of('BILL-2'), true);
select t.ok('billing party', 'approved, the order is open', t.bill_state('BILL-2') = 'open', t.bill_state('BILL-2'));
select public.fn_decide_stakeholder(t.bill_of('BILL-2'), false, 'Unknown company');
select t.ok('billing party', 'rejected, the order cannot go on', t.bill_state('BILL-2') = 'party_rejected', t.bill_state('BILL-2'));

-- the shipment takes it from its orders
select t.saves(t.bill_sql('PO', 'BILL-1', jsonb_build_object('id', t.id('BILL-1'), 'billing', jsonb_build_object('id', t.id('TRADER')))));
select t.lship('BILL-S');
select t.bill_link('BILL-S', 'BILL-1', null);
select t.ok('billing party', 'the new invoice is told who bills', (select b ->> 'direction' = 'PURCHASE' and exists (select 1 from jsonb_array_elements(b -> 'parties') p where p ->> 'name' = 'Bosphorus Trade House' and p ->> 'country' = 'TR' and (p ->> 'other')::boolean and p -> 'orders' = '["BILL-1"]' and p ->> 'org_uid' is not null) from (select public.fn_shipment_billing(t.id('BILL-S')) as b) x), public.fn_shipment_billing(t.id('BILL-S'))::text);
select t.ok('billing party', 'the list of shipments names it', exists (select 1 from jsonb_array_elements_text(public.fn_shipment_board(null, '', 'BILL-S') -> 'tabs') k cross join lateral jsonb_array_elements(public.fn_shipment_board(k::jsonb ->> 'key', '', 'BILL-S') -> 'rows') r where r ->> 'id' = t.id('BILL-S')::text and r -> 'billing' = '["Bosphorus Trade House"]'));
select t.ok('billing party', 'the papers name the real shipper and consignee', (select p #>> '{shipper,name}' = 'Delta Mills' and p #>> '{consignee,name}' = 'Nile Foods' from (select public.fn_shipment_papers(t.id('BILL-S')) as p) x), (public.fn_shipment_papers(t.id('BILL-S')) - 'invoices')::text);
select t.as_person('purchaser');
select t.ok('billing party', 'for purchasing too', public.fn_shipment_papers(t.id('BILL-S')) #>> '{shipper,name}' = 'Delta Mills' and jsonb_array_length(public.fn_shipment_billing(t.id('BILL-S')) -> 'parties') = 2);
select t.as_person('other_manager');
select t.ok('billing party', 'another organization is told nothing', public.fn_shipment_billing(t.id('BILL-S')) is null);

-- the sale
select t.as_person('manager');
select t.keep('BILL-3', (t.saves(t.bill_sql('SO', 'BILL-3', jsonb_build_object('billing', jsonb_build_object('id', t.id('TRADER'))))) -> 'saved' -> 0 ->> 'id')::uuid);
select t.ok('billing party', 'a sales order keeps who is billed', t.bill_of('BILL-3') = t.id('TRADER') and public.fn_order_versions(t.id('BILL-3')) #>> '{0,kind}' = 'SO', t.bill_state('BILL-3'));
reset role;

-- the ERP names it by its tax number
create function t.erp_key_of(no text) returns text language plpgsql as $$ begin perform t.erp_order(no); return no; end $$;
create function t.bill_msg(id text, rev int, more jsonb) returns jsonb language sql as $$ select t.erp(t.msg(id, 'BILL-E', rev, jsonb_build_array(t.o_line(1, 'T-RAW', 100)), more)) $$;
select t.bill_msg('M-B1', 1, jsonb_build_object('billing_tax_id', t.tax('TRADER')));
select t.ok('billing party', 'the ERP sends it', t.bill_of(t.erp_key_of('BILL-E')) = t.id('TRADER'));
select t.ok('billing party', 'a message without it is taken', t.bill_msg('M-B2', 2, '{}') ->> 'ok' = 'true');
select t.ok('billing party', 'and leaves it', t.bill_of(t.erp_key_of('BILL-E')) = t.id('TRADER'));
select t.ok('billing party', 'an unknown one is refused', t.bill_msg('M-B3', 3, '{"billing_tax_id": "999"}') ->> 'reason' = 'BILLING', t.bill_msg('M-B4', 3, '{"billing_tax_id": "999"}')::text);
