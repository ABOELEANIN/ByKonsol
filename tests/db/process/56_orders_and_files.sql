-- Orders, contracts and the files of shipments (programme V7.0, sections 28 and 29): an order line from the order to the bill, prices that keep their
-- history, bills beside the price of the contract, and the closing of a shipment's file.
set client_min_messages = warning;
create function t.q_ref() returns text language sql stable security definer as $$ select coalesce((select approval_ref from public.purchase_orders where id = t.id('Q-PO')), 'ERP-1') $$;
create function t.po_sql(lines jsonb, more jsonb default '{}') returns text language sql stable as $$ select format('select public.fn_save_orders(''PO'', %L)', jsonb_build_array(jsonb_build_object('id', t.id('Q-PO'), 'order_no', 'Q-PO', 'order_date', current_date - 60, 'approved_on', current_date - 59, 'approved_by', 'Head of purchasing', 'approval_ref', t.q_ref(), 'currency', 'EGP', 'stakeholder_id', t.id('DELTA'), 'lines', lines) || more)) $$;
create function t.po_line(no int, code text, qty numeric, more jsonb default '{}') returns jsonb language sql immutable as $$ select jsonb_build_object('line_no', no, 'item_code', code, 'description_en', 'Line ' || no, 'uom', 'KG', 'qty', qty, 'unit_price', 10) || more $$;
create function t.q_line(no int) returns uuid language sql stable security definer as $$ select l.id from public.purchase_order_lines l where l.order_id = t.id('Q-PO') and l.line_no = no $$;
create function t.confirm_sql(no int, qty numeric, more jsonb default '{}') returns text language sql stable as $$ select t.rpc('fn_order_confirm', jsonb_build_object('line_id', t.q_line(no), 'qty', qty, 'delivery_on', current_date + 5, 'reference', 'OC-1') || more) $$;
create function t.ship_sql(no int, ship text, qty numeric) returns text language sql stable as $$ select format('select public.fn_order_ship(%L, %L, %L)', t.q_line(no), t.id(ship), qty) $$;
create function t.q(no int) returns jsonb language sql stable as $$ select l from jsonb_array_elements(public.fn_order_progress(t.id('Q-PO')) -> 'lines') l where (l ->> 'line_no')::int = no $$;
create function t.confirmation(ref text) returns uuid language sql stable security definer as $$ select id from ops.order_confirmation where reference = ref order by created_at desc limit 1 $$;
create function t.bill_sql(no text, amount numeric, more jsonb default '{}') returns text language sql stable as $$ select t.rpc('fn_bill_save', jsonb_build_object('bill_no', no, 'amount', amount, 'price_id', t.id('P-TEU'), 'consignment', 'W-1', 'billed_on', current_date) || more) $$;
create function t.bill(no text) returns ops.service_bill language sql stable security definer as $$ select b from ops.service_bill b where b.bill_no = no order by b.created_at desc limit 1 $$;
create function t.bill_step(no text, action text, more jsonb default '{"note": "Checked"}') returns text language sql stable as $$ select format('select public.fn_bill_step(%L, %L, %L)', (t.bill(no)).id, action, more) $$;
create function t.file_sql(ship text, shut boolean, note text default null) returns text language sql stable as $$ select format('select public.fn_shipment_file_close(%L, %L, %L)', t.id(ship), shut, note) $$;
create function t.file_open(ship text) returns text language sql stable as $$ select string_agg(f ->> 'code', ' ') from jsonb_array_elements(public.fn_shipment_file(t.id(ship)) -> 'open') f $$;

set role authenticated;
select t.as_person('manager');
do $$ begin perform t.keep('Q-PO', null); perform t.keep('Q-PO', ((t.do(t.po_sql(jsonb_build_array(t.po_line(1, 'C-MAT', 100), t.po_line(2, 'FLOUR', 50)))))::jsonb #>> '{saved,0,id}')::uuid); perform t.class('C-MAT', 'RAW'); perform t.class('FLOUR', 'RAW'); perform t.trust('Q-PO'); perform t.ship('Q-1'); perform t.ship('Q-2'); end $$;

-- what the supplier confirmed
select t.refused('wrong input', 'a confirmation without its paper', t.confirm_sql(1, 5, '{"reference": " "}'), 'number of the paper');
select t.refused('order quantities', 'a confirmation of 0', t.confirm_sql(1, 0), 'above 0');
select t.refused('order quantities', 'a confirmation without a day', t.confirm_sql(1, 5, '{"delivery_on": ""}'), 'day of delivery');
reset role;
select t.breaks('confirm an order line', 'purchaser', t.confirm_sql(1, 60), 'ops.order_confirmation', '{ops.order_confirmation}');
set role authenticated;
do $$ begin perform t.do(t.confirm_sql(1, 30, jsonb_build_object('reference', 'OC-2', 'delivery_on', current_date + 20))); end $$;
select t.ok('order quantities', 'a delivery schedule: 60 for the first day and 30 for a later one are 90 of 100', (t.q(1) ->> 'confirmed')::numeric = 90 and (t.q(1) ->> 'next_delivery')::date = current_date + 5 and jsonb_array_length(t.q(1) -> 'confirmations') = 2, t.q(1)::text);
select t.refused('order quantities', 'more than was ordered cannot be confirmed', t.confirm_sql(1, 11), 'Only 10 of this line');
select t.refused('order quantities', 'a confirmation withdrawn without a reason', t.rpc('fn_order_confirm', jsonb_build_object('withdraw', t.confirmation('OC-2'))), 'Enter the reason');
do $$ begin perform t.do(t.rpc('fn_order_confirm', jsonb_build_object('withdraw', t.confirmation('OC-2'), 'note', 'The supplier changed it'))); end $$;
select t.ok('order quantities', 'a withdrawn confirmation stays in the list and counts no more', (t.q(1) ->> 'confirmed')::numeric = 60 and jsonb_array_length(t.q(1) -> 'confirmations') = 2);
select t.refused('again', 'a confirmation is withdrawn twice', t.rpc('fn_order_confirm', jsonb_build_object('withdraw', t.confirmation('OC-2'), 'note', 'x')), 'withdrawn already');

-- which goods go with which shipment
select t.refused('wrong input', 'a negative quantity on a shipment', t.ship_sql(1, 'Q-1', -1), 'Enter a quantity');
reset role;
select t.breaks('put an order line on a shipment', 'purchaser', t.ship_sql(1, 'Q-1', 70), 'ops.shipment_line', '{ops.shipment_line}');
set role authenticated;
do $$ begin perform t.do(t.ship_sql(1, 'Q-1', 70)); perform t.do(t.ship_sql(1, 'Q-2', 20)); end $$;
select t.ok('again', 'the same quantity on the same shipment counts once', (t.q(1) ->> 'shipped')::numeric = 90 and (t.q(1) ->> 'to_ship')::numeric = 10, t.q(1)::text);
select t.refused('order quantities', 'more than was ordered cannot be shipped', t.ship_sql(1, 'Q-2', 31), 'Only 30 of this line');

-- an order that is edited keeps its lines, and what hangs on them
select t.refused('order quantities', 'an approved price changes only with a new approval', t.po_sql(jsonb_build_array(t.po_line(1, 'C-MAT', 100, '{"unit_price": 12}'), t.po_line(3, 'FLOUR', 5))), 'Enter the new approval');
do $$ begin perform t.keep('Q-L1', t.q_line(1)); perform t.do(t.po_sql(jsonb_build_array(t.po_line(1, 'C-MAT', 100, '{"unit_price": 12}'), t.po_line(3, 'FLOUR', 5)), '{"approval_ref": "ERP-2"}')); perform t.trust('Q-PO'); end $$;
select t.ok('order quantities', 'a new price leaves the line, its confirmations and its shipments', t.q_line(1) = t.id('Q-L1') and (t.q(1) ->> 'confirmed')::numeric = 60 and (t.q(1) ->> 'shipped')::numeric = 90 and t.q_line(2) is null and t.q_line(3) is not null
  and (select l.unit_price = 12 from public.purchase_order_lines l where l.id = t.id('Q-L1')), t.q(1)::text);
select t.refused('order quantities', 'a line cannot be made smaller than what is on its way', t.po_sql(jsonb_build_array(t.po_line(1, 'C-MAT', 89))), '90 are on shipments');
select t.refused('order quantities', 'nor become other goods', t.po_sql(jsonb_build_array(t.po_line(1, 'FLOUR', 100))), 'code and unit stay');
select t.refused('order quantities', 'nor leave the order', t.po_sql(jsonb_build_array(t.po_line(2, 'FLOUR', 1))), 'Line 1 is on a shipment');
select t.refused('order quantities', 'nor is the order cancelled over it', format('select public.fn_set_order_cancelled(''PO'', %L, true)', t.id('Q-PO')), 'Line 1 is on a shipment');
select t.refused('orders', 'one line number twice in an order that exists', t.po_sql(jsonb_build_array(t.po_line(1, 'C-MAT', 100), t.po_line(1, 'C-MAT', 100))), 'used twice');

select t.as_person('manager');
-- the goods come: 65 of the 70 on the first shipment, 5 of them are refused for good; the second is on the way
do $$ begin perform t.import('QD-1', 65, 650); end $$;
reset role;
update cst.declaration set shipment_id = t.id('Q-1') where declaration_no = 'QD-1';
set role authenticated;
select t.ok('order quantities', 'before the goods are at the site nothing is received and nothing is short', (t.q(1) ->> 'received')::numeric = 0 and (t.q(1) ->> 'short')::numeric = 0 and (t.q(1) ->> 'on_the_way')::numeric = 90, t.q(1)::text);
do $$ begin perform t.do(t.receive_no('QD-1')); end $$;
select t.ok('order quantities', '65 of 70 came: 5 are short, 20 are on the way', (t.q(1) ->> 'received')::numeric = 65 and (t.q(1) ->> 'short')::numeric = 5 and (t.q(1) ->> 'on_the_way')::numeric = 20 and not (t.q(1) ->> 'shared')::boolean, t.q(1)::text);
reset role;
with v as (insert into ops.commercial_invoice (tenant_id, direction, invoice_no, purchase_order_id) values (t.id('NILE'), 'PURCHASE', 'Q-INV', t.id('Q-PO')) returning id)
insert into ops.commercial_invoice_line (invoice_id, tenant_id, line_no, purchase_order_line_id, item_code, quantity, uom) select v.id, t.id('NILE'), n, case n when 1 then t.q_line(1) end, 'C-MAT', q, 'KG' from v, (values (1, 70), (2, 40)) x (n, q);
set role authenticated;
select t.ok('order quantities', 'invoices of 110 for 100 ordered: 10 are billed too much', (t.q(1) ->> 'billed')::numeric = 110 and (t.q(1) ->> 'billed_too_much')::numeric = 10, t.q(1)::text);
do $$ begin perform t.do(t.po_sql(jsonb_build_array(t.po_line(1, 'C-MAT', 100), t.po_line(4, 'C-MAT', 30)), '{"approval_ref": "ERP-3"}')); perform t.trust('Q-PO'); perform t.do(t.ship_sql(4, 'Q-1', 10)); end $$;
select t.ok('order quantities', 'two lines of the same goods on one shipment: nobody can tell them apart, so nothing is guessed', (t.q(1) ->> 'shared')::boolean and t.q(1) ->> 'received' is null and t.q(4) ->> 'received' is null, t.q(1)::text);
do $$ begin perform t.do(t.ship_sql(4, 'Q-1', 0)); end $$;
select t.ok('order quantities', '0 takes a line off the shipment again', (t.q(4) ->> 'shipped')::numeric = 0 and (t.q(1) ->> 'received')::numeric = 65);

-- tariffs: older shipments keep the prices of their day
reset role;
create function t.tariff_sql(price numeric, more jsonb default '{}') returns text language sql stable as $$ select format('select public.fn_contract_save(%L, %L)', t.id('Q-TARIFF'), jsonb_build_object('party_kind', 'LINE', 'party_name', 'Test Line', 'contract_no', 'T-1', 'valid_from', current_date - 200, 'currency', 'EGP',
  'lines', jsonb_build_array(jsonb_build_object('svc', 'DDEM', 'free', 7, 'steps', jsonb_build_array(jsonb_build_object('from', 8, 'price', price))))) || more) $$;
create function t.tariff_at(day date) returns numeric language sql security definer as $$ select (f.steps -> 0 ->> 'price')::numeric from ops.fn_tariff(t.id('Q-TARIFF'), 'DDEM', null, null, day) f $$;
set role authenticated;
do $$ begin perform t.keep('Q-TARIFF', null); perform t.keep('Q-TARIFF', t.do(t.tariff_sql(20))::uuid); perform t.do(t.tariff_sql(25)); end $$;
select t.ok('contracts', 'a tariff that no shipment uses is simply corrected', t.tariff_at(current_date - 100) = 25 and t.tariff_at(current_date) = 25);
reset role;
insert into ops.shipment_cargo (shipment_id, tenant_id, demurrage_contract_id) values (t.id('Q-1'), t.id('NILE'), t.id('Q-TARIFF')) on conflict (shipment_id) do update set demurrage_contract_id = excluded.demurrage_contract_id;
set role authenticated;
select t.refused('contracts', 'other prices for a tariff in use need their first day', t.tariff_sql(30), 'from which day');
select t.refused('contracts', 'and that day lies after the prices before them', t.tariff_sql(30, jsonb_build_object('change_from', current_date - 200)), 'after the ones before');
select t.refused('contracts', 'a contract in use keeps its currency', t.tariff_sql(25, '{"currency": "USD"}'), 'its currency stays');
do $$ begin perform t.do(t.tariff_sql(25, '{"note": "Only a note"}')); end $$;
reset role;
select t.breaks('save a contract or tariff', 'manager', t.tariff_sql(30, jsonb_build_object('change_from', current_date - 10)), 'ops.tariff_step', '{ops.contract,ops.tariff_line,ops.tariff_step}');
set role authenticated;
select t.do(t.tariff_sql(30, jsonb_build_object('change_from', current_date - 10)));
select t.ok('contracts', 'an arrival before that day keeps 25, one after it pays 30', t.tariff_at(current_date - 11) = 25 and t.tariff_at(current_date - 10) = 30, t.tariff_at(current_date - 11) || ' ' || t.tariff_at(current_date - 10));
select t.ok('again', 'the same prices saved again make no new version', (select count(*) = 2 from ops.tariff_line l where l.contract_id = t.id('Q-TARIFF')));
select t.refused('wrong input', 'a contract that ends before it starts', t.tariff_sql(30, jsonb_build_object('valid_to', current_date - 201)), 'cannot end before');
select t.ok('contracts', 'the page shows the prices of now and names the ones before', (select jsonb_array_length(c -> 'lines') = 1 and jsonb_array_length(c -> 'versions') = 1 and (c ->> 'used')::boolean from jsonb_array_elements(public.fn_contracts()) c where c ->> 'id' = t.id('Q-TARIFF')::text));

-- prices of a contract: a cost that was worked out keeps its price
do $$ begin perform t.do(t.use_price('P-TEU')); end $$;
select t.refused('contracts', 'a price that costs stand on is not deleted', format('select public.fn_lcm_price_delete(%L)', t.id('P-TEU')), 'Set its last day');
select t.refused('contracts', 'nor does it end before the goods came', t.price('TEU', 100, jsonb_build_object('id', t.id('P-TEU'), 'valid_to', current_date - 90)), 'cannot end before');
select t.refused('contracts', 'a price that ends before it starts', t.price('TEU', 100, jsonb_build_object('valid_from', current_date, 'valid_to', current_date - 1)), 'cannot end before it starts');
do $$ begin perform t.keep('P-NEXT', t.do(t.price('TEU', 130, jsonb_build_object('id', t.id('P-TEU'), 'valid_from', current_date + 1)))::uuid); end $$;
select t.ok('contracts', 'a later price is a price of its own: goods that came before it keep 100', t.id('P-NEXT') <> t.id('P-TEU') and (t.offer('P-TEU') ->> 'amount')::numeric = 300 and t.offer('P-NEXT') is null
  and (select p.previous_id = t.id('P-TEU') and p.valid_from = current_date + 1 from ops.contract_price p where p.id = t.id('P-NEXT')) and (select p.valid_to = current_date from ops.contract_price p where p.id = t.id('P-TEU')));

-- bills beside the price of the contract: 3 TEU at 100 are 300
select t.refused('wrong input', 'a bill without its number', t.bill_sql(' ', 300), 'number of the bill');
select t.refused('bills', 'a bill of tomorrow', t.bill_sql('B-0', 300, jsonb_build_object('billed_on', current_date + 1)), 'in the future');
select t.refused('bills', 'a bill of 0', t.bill_sql('B-0', 0), 'above 0');
select t.refused('bills', 'a bill for a price that does not count for these goods', t.bill_sql('B-0', 5, jsonb_build_object('price_id', t.id('P-NEXT'))), 'Price not found');
reset role;
select t.breaks('enter a bill of a service provider', 'manager', t.bill_sql('B-1', 300), 'ops.service_bill_event', '{ops.service_bill,ops.service_bill_event,goods_services.landed_charge}');
set role authenticated;
select t.ok('bills', 'a bill of 300 fits the contract and is an actual cost at once', (t.bill('B-1')).status = 'MATCHED' and (t.bill('B-1')).expected = 300 and t.live('BILL') = 'ACTUAL 300', t.live('BILL'));
select t.refused('again', 'the same bill twice', t.bill_sql('b-1', 300), 'entered already');
do $$ begin perform t.do(t.bill_sql('B-2', 80)); end $$;
select t.ok('bills', 'a second bill for the same work differs: nothing more is expected, and it is no cost', (t.bill('B-2')).status = 'DIFFERS' and (t.bill('B-2')).expected = 0 and t.live('BILL') = 'ACTUAL 300');
select t.refused('bills', 'who entered a bill does not accept its difference', t.bill_step('B-2', 'ACCEPT'), 'Another person');
select t.refused('wrong input', 'a bill in dispute without a reason', t.bill_step('B-2', 'DISPUTE', '{}'), 'Enter the reason');
reset role;
select t.breaks('decide on a bill', 'manager', t.bill_step('B-2', 'DISPUTE'), 'ops.service_bill_event', '{ops.service_bill,ops.service_bill_event}');
set role authenticated;
select t.refused('again', 'a bill is put in dispute twice', t.bill_step('B-2', 'DISPUTE'), 'does not fit');
reset role;
update cst.declaration set shipment_id = t.id('Q-1') where declaration_no = 'W-1';
set role authenticated;
select t.ok('shipment files', 'everything that is open is named', t.file_open('Q-1') = 'PROCESS BILLS', t.file_open('Q-1'));
select t.as_person('approver');
select t.refused('bills', 'an agreement without its paper', t.bill_step('B-2', 'SETTLE', '{"note": "x", "agreed": 50}'), 'number of the paper');
select t.refused('bills', 'an agreement above the bill', t.bill_step('B-2', 'SETTLE', '{"note": "x", "reference": "CN-1", "agreed": 81}'), 'between 0 and');
do $$ begin perform t.do(t.bill_step('B-2', 'SETTLE', '{"note": "Half of it", "reference": "CN-1", "agreed": 50}')); end $$;
select t.ok('bills', 'of 80 in dispute 50 were agreed, and only these are a cost', (t.bill('B-2')).status = 'SETTLED' and (t.bill('B-2')).agreed = 50 and t.live('BILL') = 'ACTUAL 300, ACTUAL 50' and (select count(*) = 3 from ops.service_bill_event e where e.bill_id = (t.bill('B-2')).id), t.live('BILL'));
do $$ begin perform t.do(t.bill_step('B-1', 'WITHDRAW')); end $$;
select t.ok('bills', 'a withdrawn bill takes its cost back', t.live('BILL') = 'ACTUAL 50' and (t.bill('B-1')).status = 'WITHDRAWN', t.live('BILL'));
select t.as_person('manager');
do $$ begin perform t.do(t.bill_sql('B-1', 260)); perform t.as_person('approver'); perform t.do(t.bill_step('B-1', 'ACCEPT')); perform t.as_person('manager'); end $$;
select t.ok('bills', 'its number can be used again; 250 are left of the contract, 260 were accepted by a second person', (t.bill('B-1')).expected = 250 and (t.bill('B-1')).status = 'ACCEPTED' and t.live('BILL') = 'ACTUAL 50, ACTUAL 260', t.live('BILL'));
select t.ok('bills', 'the page lists them with their steps', (select count(*) = 3 and bool_and(jsonb_array_length(b -> 'events') >= 1) from jsonb_array_elements(public.fn_bills()) b));
reset role;
select t.refused('bills', 'a step of a bill is never changed', 'update ops.service_bill_event set note = ''x''', '.');

-- the file of a shipment
set role authenticated;
select t.refused('shipment files', 'a file with an open process stays open', t.file_sql('Q-1', true), 'Still open');
reset role;
update public.shipments set status = 'COMPLETED' where id = t.id('Q-1');
select t.breaks('close the file of a shipment', 'manager', t.file_sql('Q-1', true), 'ops.shipment_file_event', '{ops.shipment_file_event}');
set role authenticated;
select t.ok('shipment files', 'with nothing open the file is closed, and the page says by whom', (select (f ->> 'closed')::boolean and jsonb_array_length(f -> 'open') = 0 and f #>> '{events,0,action}' = 'CLOSED' and f #>> '{events,0,by}' is not null from public.fn_shipment_file(t.id('Q-1')) f));
select t.refused('again', 'a file is closed twice', t.file_sql('Q-1', true), 'done already');
select t.refused('shipment files', 'a closed file takes no other goods', t.ship_sql(4, 'Q-1', 1), 'is closed');
select t.refused('wrong input', 'a file opened again without a reason', t.file_sql('Q-1', false), 'Enter the reason');
do $$ begin perform t.do(t.file_sql('Q-1', false, 'One more bill')); end $$;
select t.ok('shipment files', 'it is opened again with a reason, and both stay in its history', (select not (f ->> 'closed')::boolean and jsonb_array_length(f -> 'events') = 2 from public.fn_shipment_file(t.id('Q-1')) f));

-- who may what
select t.as_person('purchaser');
select t.refused('no right', 'an internal user changes a contract', t.tariff_sql(1), 'Only a manager');
select t.refused('no right', 'an internal user enters a bill', t.bill_sql('B-9', 1), 'Only a manager');
select t.refused('no right', 'an internal user decides on a bill', t.bill_step('B-1', 'WITHDRAW'), 'Only a manager');
select t.refused('bills', 'an internal user reads no bills', 'select public.fn_bills()', 'for the Logistics Manager');
select t.refused('no right', 'an internal user closes the file of a shipment', t.file_sql('Q-1', true), 'Only a manager');
select t.refused('shipment files', 'an internal user does not read it', format('select public.fn_shipment_file(%L)', t.id('Q-1')), 'for the Logistics Manager');
select t.as_person('warehouse');
select t.refused('no right', 'the warehouse confirms a purchase order', t.confirm_sql(1, 1), 'Order line not found');
select t.refused('no right', 'the warehouse puts a purchase order on a shipment', t.ship_sql(1, 'Q-2', 1), 'Order line not found');
select t.refused('order quantities', 'the warehouse does not read them', format('select public.fn_order_progress(%L)', t.id('Q-PO')), 'Order not found');
select t.as_person('other_manager');
select t.refused('order quantities', 'another organization puts nothing on a shipment', t.ship_sql(1, 'Q-2', 1), 'Order line not found');
select t.refused('order quantities', 'another organization withdraws nothing', t.rpc('fn_order_confirm', jsonb_build_object('withdraw', t.confirmation('OC-1'), 'note', 'x')), 'Confirmation not found');
select t.refused('shipment files', 'another organization closes no file', t.file_sql('Q-1', true), 'Shipment not found');
do $$ begin perform public.fn_module_save('LCM', true); end $$;
select t.refused('bills', 'another organization decides on no bill', t.bill_step('B-1', 'WITHDRAW'), 'Bill not found');
select t.refused('bills', 'another organization enters no bill for it', t.bill_sql('B-9', 1), 'Price not found');
select t.ok('bills', 'and sees none', public.fn_bills() = '[]' and not exists (select 1 from ops.service_bill) and not exists (select 1 from ops.service_bill_event) and not exists (select 1 from ops.order_confirmation) and not exists (select 1 from ops.shipment_file_event));
do $$ begin perform public.fn_module_save('LCM', false); end $$;
reset role;
