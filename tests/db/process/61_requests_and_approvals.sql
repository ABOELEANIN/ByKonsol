-- Programme V7.0, sections 28, 29 and 33: contract prices in steps with their tax, agreed service levels, a message before a contract ends, purchase requests,
-- and approvals that are handed over during an absence.
set client_min_messages = warning;
create function t.level_sql(levels jsonb) returns text language sql stable as $$ select format('select public.fn_contract_levels_save(%L, %L)', t.id('L-CONTRACT'), levels) $$;
create function t.levels() returns jsonb language sql stable as $$ select c -> 'levels' from jsonb_array_elements(public.fn_contracts()) c where c ->> 'id' = t.id('L-CONTRACT')::text $$;
create function t.level(m text) returns jsonb language sql stable as $$ select l from jsonb_array_elements(t.levels()) l where l ->> 'measure' = m $$;
create function t.req_sql(purpose text, more jsonb default '{}') returns text language sql stable as $$ select t.rpc('fn_purchase_request_save', jsonb_build_object('purpose', purpose, 'needed_on', current_date + 20, 'currency', 'EGP',
  'lines', jsonb_build_array(jsonb_build_object('item_code', 'C-MAT', 'description', 'Material', 'uom', 'KG', 'qty', 100, 'price_guess', 9), jsonb_build_object('item_code', 'FLOUR', 'description', 'Flour', 'uom', 'KG', 'qty', 40))) || more) $$;
create function t.req(purpose text) returns ops.purchase_request language sql stable security definer as $$ select r from ops.purchase_request r where r.purpose = $1 order by r.created_at desc limit 1 $$;
create function t.req_line(purpose text, no int) returns uuid language sql stable security definer as $$ select l.id from ops.purchase_request_line l where l.request_id = (t.req(purpose)).id and l.line_no = no $$;
create function t.req_step(purpose text, action text, note text default null) returns text language sql stable as $$ select format('select public.fn_purchase_request_step(%L, %L, %L)', (t.req(purpose)).id, action, note) $$;
create function t.req_order(purpose text, no text, qty1 numeric, more jsonb default '{}') returns text language sql stable as $$ select t.rpc('fn_purchase_request_order', jsonb_build_object('request_id', (t.req(purpose)).id, 'order_no', no, 'order_date', current_date, 'stakeholder_id', t.id('DELTA'),
  'lines', jsonb_build_array(jsonb_build_object('line_id', t.req_line(purpose, 1), 'qty', qty1, 'unit_price', 10))) || more) $$;
create function t.req_seen(purpose text) returns jsonb language sql stable as $$ select r from jsonb_array_elements(public.fn_purchase_requests() -> 'requests') r where r ->> 'purpose' = $1 $$;
create function t.po(no text) returns uuid language sql stable security definer as $$ select id from public.purchase_orders where order_no = no and tenant_id = t.id('NILE') $$;
create function t.decide(kind text, item text, yes boolean, note text default null) returns text language sql stable as $$ select t.rpc('fn_approval_decide', jsonb_build_object('kind', kind, 'item', item, 'approve', yes, 'note', note)) $$;
create function t.waits(kind text, item text) returns jsonb language sql stable as $$ select w from jsonb_array_elements(public.fn_approvals() -> 'waiting') w where w ->> 'kind' = $1 and w ->> 'item' = $2 $$;
create function t.hand_sql(who text, more jsonb default '{}') returns text language sql stable as $$ select t.rpc('fn_approval_handover_save', jsonb_build_object('to_user', t.id(who), 'first_day', current_date, 'last_day', current_date + 10, 'note', 'Away') || more) $$;
create function t.hand(who text) returns uuid language sql stable security definer as $$ select id from ops.approval_handover where to_user = t.id(who) order by created_at desc limit 1 $$;
create function t.told(p_title text, who text) returns bigint language sql stable security definer as $$ select count(*) from public.workflow_notifications where title = p_title and t.id(who) = any (user_ids) $$;
create function t.passes() returns bigint language sql stable security definer as $$ select count(*) from ops.approval_pass $$;
create function t.price_row(k text) returns ops.contract_price language sql stable security definer as $$ select p from ops.contract_price p where p.id = t.id(k) $$;

-- prices in steps: W-1 is 10 KG and 3 TEU
select t.ok('contract steps', 'a quantity in steps, value by value', (select bool_and(ops.fn_stepped(q, 10, way, '[{"from": 5, "price": 8}, {"from": 20, "price": 6}]') = due) from (values
  (0, 'EACH', 0), (4, 'EACH', 40), (5, 'EACH', 50), (6, 'EACH', 58), (20, 'EACH', 170), (30, 'EACH', 230), (4, 'ALL', 40), (5, 'ALL', 40), (19.5, 'ALL', 156), (20, 'ALL', 120)) x (q, way, due)));
select t.ok('contract steps', 'without steps it is the quantity times the price, without a quantity nothing is known', ops.fn_stepped(7, 3, null, null) = 21 and ops.fn_stepped(null, 3, null, null) is null);
set role authenticated;
select t.as_person('manager');
select t.refused('contract steps', 'steps that go down in quantity', t.price('KG', 10, '{"steps": [{"from": 9, "price": 8}, {"from": 5, "price": 7}]}'), 'the smallest quantity first');
select t.refused('contract steps', 'a step without its price', t.price('KG', 10, '{"steps": [{"from": 9}]}'), 'its quantity and its price');
select t.refused('contract steps', 'steps for the whole consignment', t.price('CONSIGNMENT', 10, '{"steps": [{"from": 9, "price": 1}]}'), 'has no steps');
select t.refused('contract steps', 'an unknown way of counting', t.price('KG', 10, '{"steps": [{"from": 9, "price": 1}], "step_way": "X"}'), 'how the steps count');
select t.refused('contract steps', 'a tax above 100 percent', t.price('KG', 10, '{"tax_pct": 101}'), 'between 0 and 100');
do $$ begin
  perform t.keep('P-STEP', t.do(t.price('TEU', 100, '{"steps": [{"from": 2, "price": 70}], "tax_pct": 14}'))::uuid);
  perform t.keep('P-ALL', t.do(t.price('TEU', 100, '{"steps": [{"from": 2, "price": 70}], "step_way": "ALL"}'))::uuid);
end $$;
select t.ok('contract steps', '3 TEU: two at 100 and one at 70 are 270; with one price for all they are 210', (t.offer('P-STEP') ->> 'amount')::numeric = 270 and (t.offer('P-ALL') ->> 'amount')::numeric = 210, t.offer('P-STEP')::text);
select t.ok('contract steps', 'the way of counting is the part of each step unless it is chosen', (t.price_row('P-STEP')).step_way = 'EACH');

-- the tax on a bill
create function pg_temp.b(no text, amount numeric, more jsonb default '{}') returns text language sql as $$ select t.bill_sql(no, amount, jsonb_build_object('price_id', t.id('P-STEP')) || more) $$;
select t.refused('contract steps', 'a contract with a tax asks for the tax of the bill', pg_temp.b('S-1', 270), 'names a tax of 14 %');
select t.refused('contract steps', 'a tax below 0', pg_temp.b('S-1', 270, '{"tax": -1}'), 'cannot be below 0');
do $$ begin perform t.do(pg_temp.b('S-1', 270, '{"tax": 30}')); end $$;
select t.ok('contract steps', 'the right amount with another tax differs and is no cost', (t.bill('S-1')).status = 'DIFFERS' and (t.bill('S-1')).tax_expected = 37.80 and (t.bill('S-1')).charge_id is null, (t.bill('S-1'))::text);
do $$ begin perform t.do(t.bill_step('S-1', 'WITHDRAW')); perform t.do(pg_temp.b('S-2', 270, '{"tax": 37.8}')); end $$;
select t.ok('contract steps', '270 with a tax of 37.80 fits; the cost is 270 without the tax', (t.bill('S-2')).status = 'MATCHED' and (select c.amount = 270 from goods_services.landed_charge c where c.id = (t.bill('S-2')).charge_id));
do $$ begin perform t.do(t.bill_sql('S-3', 210, jsonb_build_object('price_id', t.id('P-ALL'), 'tax', 29.4))); end $$;
select t.ok('contract steps', 'a contract that says nothing about the tax cannot refuse one', (t.bill('S-3')).status = 'MATCHED' and (t.bill('S-3')).tax = 29.40 and (t.bill('S-3')).tax_expected is null);
do $$ begin perform t.keep('P-STEP2', t.do(t.price('TEU', 100, jsonb_build_object('id', t.id('P-STEP'), 'valid_from', current_date + 1, 'tax_pct', 14, 'steps', '[{"from": 2, "price": 60}]'::jsonb)))::uuid); end $$;
select t.ok('contract steps', 'other steps for a price that costs stand on make a price of its own', t.id('P-STEP2') <> t.id('P-STEP') and (t.price_row('P-STEP')).steps #>> '{0,price}' = '70' and (t.price_row('P-STEP2')).steps #>> '{0,price}' = '60');

-- what a contract promises, beside what happened: one shipment that was given to this forwarder
reset role;
with c as (insert into ops.contract (tenant_id, party_kind, party_name, contract_no, currency, valid_from) values (t.id('NILE'), 'FORWARDER', 'Level Forwarding', 'L-1', 'EGP', current_date - 300) returning id) select t.keep('L-CONTRACT', id) from c;
select t.ship('Q-9');
insert into ops.shipment_cargo (shipment_id, tenant_id, storage_contract_id) values (t.id('Q-9'), t.id('NILE'), t.id('L-CONTRACT')) on conflict (shipment_id) do update set storage_contract_id = excluded.storage_contract_id;
select t.ok('service levels', 'a contract also worked for the shipments whose costs or bills stand on its prices', (select count(*) > 0 from ops.fn_contract_shipments(t.id('W-CONTRACT'))));
set role authenticated;
select t.refused('wrong input', 'a service level without its days', t.level_sql('[{"measure": "CLEARING_DAYS"}]'), 'Enter days');
select t.refused('service levels', 'an unknown measure', t.level_sql('[{"measure": "SMILES", "days": 3}]'), 'Choose what was promised');
select t.refused('service levels', 'a share of 0', t.level_sql('[{"measure": "PORT_DAYS", "days": 3, "share": 0}]'), 'from 1 to 100');
select t.refused('service levels', 'one measure twice', t.level_sql('[{"measure": "PORT_DAYS", "days": 3}, {"measure": "PORT_DAYS", "days": 4}]'), 'entered once');
reset role;
select t.breaks('save the service levels of a contract', 'manager', t.level_sql('[{"measure": "CLEARING_DAYS", "days": 2, "share": 90}, {"measure": "PORT_DAYS", "days": 4, "share": 50}, {"measure": "ARRIVAL_DELAY", "days": 1}]'), 'ops.contract_level', '{ops.contract_level}');
set role authenticated;
select t.ok('service levels', 'nothing happened yet: there is no answer, and it is not called kept', (select count(*) = 3 and bool_and(l ->> 'met' is null) from jsonb_array_elements(t.levels()) l where (l ->> 'n')::int = 0) or (t.level('ARRIVAL_DELAY') ->> 'n')::int = 0, t.levels()::text);
reset role;
update cst.declaration set shipment_id = t.id('Q-9'), status = 'RELEASED', lodged_at = now() - interval '10 days', released_at = now() - interval '7 days' where declaration_no = 'W-1';
insert into ops.consignment_unit (shipment_id, tenant_id, unit_type, container_no, arrived_on, left_on) values (t.id('Q-9'), t.id('NILE'), 'CONTAINER', 'MSCU1234566', current_date - 12, current_date - 8),
  (t.id('Q-9'), t.id('NILE'), 'CONTAINER', 'MSCU7654329', current_date - 12, current_date - 2), (t.id('Q-9'), t.id('NILE'), 'CONTAINER', 'TGHU1111114', current_date - 12, null);
insert into ops.milestone (shipment_id, tenant_id, event_code, planned_at, actual_at) values (t.id('Q-9'), t.id('NILE'), 'ARRIVAL', now() - interval '13 days', now() - interval '12 days')
  on conflict (shipment_id, event_code) do update set planned_at = excluded.planned_at, actual_at = excluded.actual_at;
set role authenticated;
select t.ok('service levels', 'released after 3 days instead of 2: not kept', (t.level('CLEARING_DAYS') ->> 'n')::int = 1 and (t.level('CLEARING_DAYS') ->> 'kept')::int = 0 and (t.level('CLEARING_DAYS') ->> 'average')::numeric = 3 and not (t.level('CLEARING_DAYS') ->> 'met')::boolean, t.levels()::text);
select t.ok('service levels', 'one of two containers left within 4 days, half was agreed: kept; the one still in the port does not count', (t.level('PORT_DAYS') ->> 'n')::int = 2 and (t.level('PORT_DAYS') ->> 'kept')::int = 1 and (t.level('PORT_DAYS') ->> 'met')::boolean, t.levels()::text);
select t.ok('service levels', 'one day late is within one day', (t.level('ARRIVAL_DELAY') ->> 'met')::boolean and (t.level('ARRIVAL_DELAY') ->> 'average')::numeric = 1, t.levels()::text);
do $$ begin perform t.do(t.level_sql('[{"measure": "PORT_DAYS", "days": 4, "share": 50}]')); perform t.do(t.level_sql('[{"measure": "PORT_DAYS", "days": 4, "share": 50}]')); end $$;
select t.ok('again', 'the same service levels saved again stay one, and one that is left out goes', jsonb_array_length(t.levels()) = 1);
select t.as_person('purchaser');
select t.refused('no right', 'an internal user changes the service levels of a contract', t.level_sql('[]'), 'Only a manager');
select t.as_person('other_manager');
select t.refused('service levels', 'another organization does not change them', t.level_sql('[]'), 'Contract not found');
select t.ok('service levels', 'nor read them', ops.fn_contract_levels(t.id('L-CONTRACT')) = '[]');

-- a contract that ends
reset role;
create function t.ends(name text) returns bigint language sql stable security definer as $$ select count(*) from cst.fn_last_days(t.id('NILE')) d where d.kind = 'CONTRACT' and d.what like name || '%' $$;
insert into ops.contract (tenant_id, party_kind, party_name, contract_no, currency, valid_from, valid_to) values (t.id('NILE'), 'CARRIER', 'Ending Truck', 'E-1', 'EGP', current_date - 300, current_date + 5), (t.id('OTHER'), 'BROKER', 'Ending Broker', 'E-2', 'EGP', current_date - 300, current_date + 5);
select t.ok('end of a contract', 'a contract that ends is in the list of last days', t.ends('Ending Truck') = 1);
insert into ops.contract (tenant_id, party_kind, party_name, contract_no, currency, valid_from) values (t.id('NILE'), 'CARRIER', ' ending truck', 'E-3', 'EGP', current_date + 6);
select t.ok('end of a contract', 'one that is followed by the next needs no message', t.ends('Ending Truck') = 0);
delete from public.organization_module_settings where organization_id = t.id('OTHER') and module_code = 'CST';
select cst.fn_last_days_job();
select t.ok('end of a contract', 'an organization without customs hears of its contracts too, with the page of the contracts', t.told('Contracts that end', 'other_manager') = 1 and (select bool_and(link_page = '/contracts') from public.workflow_notifications where title = 'Contracts that end'));
select cst.fn_last_days_job();
select t.ok('end of a contract', 'it is told once for each step', t.told('Contracts that end', 'other_manager') = 1);

-- purchase requests
set role authenticated;
select t.as_person('warehouse');
select t.refused('wrong input', 'a purchase request without its purpose', t.req_sql(' '), 'what it is for');
select t.refused('purchase requests', 'a request without goods', t.req_sql('x', '{"lines": []}'), 'at least one');
select t.refused('purchase requests', 'a quantity of 0', t.req_sql('x', '{"lines": [{"item_code": "A", "uom": "KG", "qty": 0}]}'), 'above 0');
select t.refused('purchase requests', 'an unknown unit', t.req_sql('x', '{"lines": [{"item_code": "A", "uom": "??", "qty": 1}]}'), 'choose the unit');
select t.refused('purchase requests', 'goods without a code', t.req_sql('x', '{"lines": [{"uom": "KG", "qty": 1}]}'), 'enter the goods');
select t.refused('purchase requests', 'a price below 0', t.req_sql('x', '{"lines": [{"item_code": "A", "uom": "KG", "qty": 1, "price_guess": -1}]}'), 'below 0');
select t.refused('purchase requests', 'an unknown currency', t.req_sql('x', '{"currency": "XXQ"}'), 'Unknown currency');
select t.refused('purchase requests', 'a day in the past', t.req_sql('x', jsonb_build_object('needed_on', current_date - 1)), 'in the past');
reset role;
select t.breaks('save a purchase request', 'warehouse', t.req_sql('Winter stock'), 'ops.purchase_request_line', '{ops.purchase_request,ops.purchase_request_line}');
set role authenticated;
select t.as_person('warehouse');
do $$ begin perform t.do(t.req_sql('Winter stock', jsonb_build_object('id', (t.req('Winter stock')).id))); end $$;
select t.ok('again', 'a purchase request saved again is still one with two lines', (t.req('Winter stock')).request_no = 'PR-' || extract(year from current_date) || '-0001' and jsonb_array_length(t.req_seen('Winter stock') -> 'lines') = 2 and jsonb_array_length(public.fn_purchase_requests() -> 'requests') = 1, t.req_seen('Winter stock')::text);
select t.refused('purchase requests', 'a draft is not approved', t.req_step('Winter stock', 'APPROVE'), 'does not fit');
select t.as_person('purchaser');
select t.refused('purchase requests', 'only the person who asks changes it', t.req_sql('y', jsonb_build_object('id', (t.req('Winter stock')).id)), 'Only the person who asks');
select t.refused('purchase requests', 'or sends it', t.req_step('Winter stock', 'SUBMIT'), 'Only the person who asks');
reset role;
delete from public.user_departments x using public.departments d where x.department_id = d.id and x.user_id = t.id('seller') and d.name = 'Purchasing';
set role authenticated;
select t.as_person('seller');
select t.refused('purchase requests', 'a colleague of another department does not see it', t.req_step('Winter stock', 'SUBMIT'), 'not found');
select t.ok('purchase requests', 'nor is it in the list or the table', t.req_seen('Winter stock') is null and (select count(*) = 0 from ops.purchase_request) and (select count(*) = 0 from ops.purchase_request_line));
select t.as_person('other_manager');
select t.refused('no right', 'another organization decides on a purchase request', t.req_step('Winter stock', 'REFUSE', 'x'), 'not found');
select t.refused('no right', 'another organization changes a purchase request', t.req_sql('y', jsonb_build_object('id', (t.req('Winter stock')).id)), 'not found');
reset role;
select t.breaks('send a purchase request', 'warehouse', t.req_step('Winter stock', 'SUBMIT'), 'public.workflow_notifications', '{ops.purchase_request,public.workflow_notifications}');
set role authenticated;
select t.as_person('warehouse');
select t.refused('again', 'a purchase request is sent twice', t.req_step('Winter stock', 'SUBMIT'), 'does not fit');
select t.refused('purchase requests', 'what was sent is not changed any more', t.req_sql('y', jsonb_build_object('id', (t.req('Winter stock')).id)), 'Take it back first');
select t.refused('purchase requests', 'the person who asks does not approve', t.req_step('Winter stock', 'APPROVE'), 'Only a manager');
select t.as_person('manager');
select t.refused('wrong input', 'a purchase request refused without a reason', t.req_step('Winter stock', 'REFUSE'), 'Enter the reason');
select t.refused('purchase requests', 'nothing is ordered before the approval', t.req_order('Winter stock', 'PR-O0', 10), 'Only an approved request');
select t.ok('approvals', 'it waits in the list of approvals, with what it will cost', (t.waits('PURCHASE', (t.req('Winter stock')).id::text) ->> 'amount')::numeric = 900 and t.waits('PURCHASE', (t.req('Winter stock')).id::text) ->> 'by' = 'warehouse');
do $$ begin perform t.do(t.decide('PURCHASE', (t.req('Winter stock')).id::text, true)); end $$;
select t.ok('purchase requests', 'the manager approves it, and the person who asked is told', (t.req('Winter stock')).status = 'APPROVED' and (t.req('Winter stock')).decided_by = t.id('manager') and t.told('Your purchase request is approved', 'warehouse') = 1);
do $$ begin perform t.do(t.req_sql('Of the manager')); perform t.do(t.req_step('Of the manager', 'SUBMIT')); end $$;
select t.refused('purchase requests', 'a manager does not approve the own request', t.req_step('Of the manager', 'APPROVE'), 'Another person');
select t.ok('approvals', 'the list says why', t.waits('PURCHASE', (t.req('Of the manager')).id::text) ->> 'why' = 'OWN');

-- orders out of a request
select t.as_person('warehouse');
select t.refused('no right', 'the warehouse makes an order of a purchase request', t.req_order('Winter stock', 'PR-O1', 60), 'Only Purchasing');
select t.as_person('purchaser');
select t.refused('wrong input', 'an order of 0 out of a purchase request', t.req_order('Winter stock', 'PR-O1', 0), 'above 0');
select t.refused('purchase requests', 'more than was approved', t.req_order('Winter stock', 'PR-O1', 101), 'only 100 is still');
select t.refused('purchase requests', 'an order without the price', t.req_order('Winter stock', 'PR-O1', 1, jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('line_id', t.req_line('Winter stock', 1), 'qty', 1)))), 'enter the price');
select t.refused('purchase requests', 'a line of another request', t.req_order('Winter stock', 'PR-O1', 1, jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('line_id', t.req_line('Of the manager', 1), 'qty', 1, 'unit_price', 1)))), 'not in the request');
select t.refused('purchase requests', 'one line twice in an order', t.req_order('Winter stock', 'PR-O1', 1, jsonb_build_object('lines', (select jsonb_agg(jsonb_build_object('line_id', t.req_line('Winter stock', 1), 'qty', 1, 'unit_price', 1)) from generate_series(1, 2)))), 'in the order once');
select t.refused('purchase requests', 'an order without lines', t.req_order('Winter stock', 'PR-O1', 1, '{"lines": []}'), 'Choose the lines');
reset role;
select t.breaks('make an order of a purchase request', 'purchaser', t.req_order('Winter stock', 'PR-O1', 60), 'ops.purchase_request_order', '{ops.purchase_request_order,public.purchase_orders,public.purchase_order_lines}');
set role authenticated;
select t.as_person('purchaser');
select t.ok('purchase requests', '60 of 100 are ordered, and the request names the order', (t.req_seen('Winter stock') #>> '{lines,0,ordered}')::numeric = 60 and t.req_seen('Winter stock') #>> '{orders,0,order_no}' = 'PR-O1' and t.req_seen('Winter stock') #>> '{lines,1,ordered}' = '0', t.req_seen('Winter stock')::text);
select t.refused('again', 'the same order is made of a purchase request twice', t.req_order('Winter stock', 'PR-O1', 5), 'already has an order');
select t.refused('purchase requests', 'the rest and no more', t.req_order('Winter stock', 'PR-O2', 41), 'only 40 is still');
create function pg_temp.edit(no text, code text, qty numeric) returns text language sql as $$ select format('select public.fn_save_orders(''PO'', %L)', jsonb_build_array(jsonb_build_object('id', t.po(no), 'order_no', no, 'order_date', current_date, 'stakeholder_id', t.id('DELTA'),
  'lines', jsonb_build_array(jsonb_build_object('line_no', 1, 'item_code', code, 'description_en', 'M', 'uom', 'KG', 'qty', qty, 'unit_price', 11))))) $$;
select t.refused('purchase requests', 'an order does not grow past the approval when it is edited', pg_temp.edit('PR-O1', 'C-MAT', 101), 'was approved for 100 only');
select t.refused('purchase requests', 'nor does it become other goods', pg_temp.edit('PR-O1', 'FLOUR', 60), 'its goods and unit stay');
do $$ begin perform t.do(pg_temp.edit('PR-O1', 'C-MAT', 70)); perform public.fn_set_order_cancelled('PO', t.po('PR-O1'), true); end $$;
select t.ok('purchase requests', 'a cancelled order gives its quantity back', (t.req_seen('Winter stock') #>> '{lines,0,ordered}')::numeric = 0);
do $$ begin perform t.do(t.req_order('Winter stock', 'PR-O2', 40)); end $$;
select t.refused('purchase requests', 'the cancelled order is not opened again past the approval', format('select public.fn_set_order_cancelled(''PO'', %L, false)', t.po('PR-O1')), 'was approved for 100 only');
select t.refused('purchase requests', 'a request is not closed without a reason', t.req_step('Winter stock', 'CLOSE'), 'Enter the reason');
do $$ begin perform t.do(t.req_step('Winter stock', 'CLOSE', 'The rest is not needed')); end $$;
select t.refused('purchase requests', 'nothing is ordered of a closed request', t.req_order('Winter stock', 'PR-O3', 1), 'Only an approved request');

-- approvals during an absence
select t.as_person('manager');
select t.refused('wrong input', 'approvals handed over without the last day', t.hand_sql('purchaser', '{"last_day": ""}'), 'first and the last day');
select t.refused('hand-over', 'for more than three months', t.hand_sql('purchaser', jsonb_build_object('last_day', current_date + 92)), 'three months');
select t.refused('hand-over', 'from yesterday on', t.hand_sql('purchaser', jsonb_build_object('first_day', current_date - 1)), 'in the past');
select t.refused('hand-over', 'to somebody of another organization', t.hand_sql('other_manager'), 'person of this organization');
select t.refused('hand-over', 'to the manager himself', t.hand_sql('manager'), 'can approve already');
select t.refused('hand-over', 'for somebody who is no manager', t.hand_sql('purchaser', jsonb_build_object('from_user', t.id('seller'))), 'manager who is away');
select t.as_person('purchaser');
select t.refused('no right', 'an internal user hands over approvals', t.hand_sql('seller'), 'Only a manager');
select t.refused('no right', 'an internal user decides about an approval', t.decide('PURCHASE', (t.req('Of the manager')).id::text, true), 'stands in for one');
select t.ok('hand-over', 'who stands in for nobody sees nothing that waits', public.fn_approvals() -> 'waiting' = '[]' and public.fn_approvals() -> 'people' = '[]' and not (public.fn_approvals() ->> 'manager')::boolean);
reset role;
select t.breaks('hand over approvals', 'manager', t.hand_sql('purchaser'), 'public.workflow_notifications', '{ops.approval_handover,public.workflow_notifications}');
set role authenticated;
select t.as_person('manager');
select t.refused('again', 'the same days are handed over twice', t.hand_sql('seller'), 'handed over in these days already');
-- what the manager prepared, what somebody else prepared, and what the stand-in prepared
reset role;
select t.as_person('seller');
set role authenticated;
do $$ begin perform t.do(t.req_sql('Of the seller')); perform t.do(t.req_step('Of the seller', 'SUBMIT')); perform t.do(t.req_sql('Refuse me')); perform t.do(t.req_step('Refuse me', 'SUBMIT')); end $$;
select t.as_person('purchaser');
do $$ begin perform t.do(t.req_sql('Of the stand-in')); perform t.do(t.req_step('Of the stand-in', 'SUBMIT')); end $$;
select t.refused('hand-over', 'the stand-in does not approve what the absent manager prepared', t.decide('PURCHASE', (t.req('Of the manager')).id::text, true), 'stand in for the person who prepared');
select t.refused('hand-over', 'nor the own work', t.decide('PURCHASE', (t.req('Of the stand-in')).id::text, true), 'Another person');
select t.refused('hand-over', 'nor refuse the own work for the manager', t.decide('PURCHASE', (t.req('Of the stand-in')).id::text, false, 'x'), 'Another person');
select t.refused('hand-over', 'and the right counts on the approvals page only', t.req_step('Of the seller', 'APPROVE'), 'Only a manager');
select t.refused('hand-over', 'no other page of the managers opens', 'select public.fn_rcv_home()', '.');
select t.refused('hand-over', 'a yes or a no is needed', t.decide('PURCHASE', (t.req('Of the seller')).id::text, null), 'approve or refuse');
select t.refused('wrong input', 'a no needs its reason', t.decide('PURCHASE', (t.req('Refuse me')).id::text, false), 'Enter the reason');
reset role;
select t.breaks('decide about an approval', 'purchaser', t.decide('PURCHASE', (t.req('Of the seller')).id::text, true), 'ops.approval_decision', '{ops.purchase_request,ops.approval_decision}');
set role authenticated;
select t.as_person('purchaser');
do $$ begin perform t.do(t.decide('PURCHASE', (t.req('Refuse me')).id::text, false, 'Too much')); end $$;
select t.ok('hand-over', 'the stand-in approved one and refused one; the history says for whom', (t.req('Of the seller')).status = 'APPROVED' and (t.req('Refuse me')).status = 'REFUSED'
  and (select count(*) = 2 and bool_and(d ->> 'for' = 'manager' and d ->> 'by' = 'purchaser') from jsonb_array_elements(public.fn_approvals() -> 'decisions') d), (public.fn_approvals() -> 'decisions')::text);
select t.refused('again', 'an approval is decided twice', t.decide('PURCHASE', (t.req('Of the seller')).id::text, true), 'does not wait');
select t.ok('hand-over', 'the right was gone with the decision', t.passes() = 0);
select t.refused('hand-over', 'nobody gives it to himself', 'insert into ops.approval_pass (user_id) values (auth.uid())', 'permission denied');
reset role;

-- customs work through the same page: a bill that differs and a change of a customs obligation
set role authenticated;
select t.as_person('approver');
do $$ begin perform t.do(t.bill_sql('H-1', 999, jsonb_build_object('price_id', t.id('P-ALL')))); end $$;
select t.as_person('purchaser');
select t.refused('hand-over', 'a bill is accepted with a reason', t.decide('BILL', (t.bill('H-1')).id::text, true), 'Enter the reason');
do $$ begin perform t.do(t.decide('BILL', (t.bill('H-1')).id::text, true, 'Agreed by phone')); end $$;
reset role;
select t.ok('hand-over', 'a stand-in accepts a bill: it is booked, in the own name', (t.bill('H-1')).status = 'ACCEPTED' and (t.bill('H-1')).decided_by = t.id('purchaser') and (t.bill('H-1')).charge_id is not null);
-- every kind is in the list, with a step that its own function knows; the difference is one that is not settled in full
insert into cst.exposure_answer (tenant_id, exposure_id, kind, qty, duty, vat, reference, reason, status) select e.tenant_id, e.id, 'OTHER', 0, 1, 0, 'WAIT', 'x', 'PROPOSED' from cst.exposure e
  where e.tenant_id = t.id('NILE') and e.duty >= 1 + (select coalesce(sum(z.duty), 0) from cst.settlement_exposure z join cst.settlement s on s.id = z.settlement_id and s.internal <> 'WITHDRAWN' where z.exposure_id = e.id)
    + (select coalesce(sum(w.duty), 0) from cst.exposure_answer w where w.exposure_id = e.id and w.status in ('PROPOSED', 'APPROVED')) order by e.exposure_no limit 1;
select t.ok('approvals', 'every step in the list is one that the function of its kind takes', (select bool_and(coalesce(p.prosrc ~ ('''' || w.yes || '''') and (w.no is null or p.prosrc ~ ('''' || w.no || '''|"' || w.no || '"')), false)) and count(*) > 2 from ops.fn_waiting(t.id('NILE')) w
  left join (values ('CLAIM', 'fn_rcv_claim_event_save'), ('SETTLEMENT', 'fn_stl_step'), ('CHARGE_RULE', 'fn_stl_rule_step'), ('OBLIGATION', 'fn_obl_move_step'), ('DIFFERENCE', 'fn_exp_answer_step'), ('REGIME', 'fn_rgm_step'), ('COST', 'fn_lca_step'), ('BILL', 'fn_bill_step'), ('NORM', 'fn_ica_norm_step'),
    ('YEAR', 'fn_fyr_step'), ('LICENCE', 'fn_ida_licence_step'), ('NEED', 'fn_ida_need_step'), ('CONTENT', 'fn_ida_content_step'), ('CERTIFICATE', 'fn_zone_certificate_step'), ('PROOF', 'fn_coo_proof_step'), ('PURCHASE', 'fn_purchase_request_step')) k (kind, fn) on k.kind = w.kind
  left join pg_proc p on p.proname = k.fn), (select string_agg(distinct w.kind, ' ') from ops.fn_waiting(t.id('NILE')) w));

-- the end of a hand-over
set session_replication_role = replica;
update public.users set portal_role = 'stakeholder_user' where id = t.id('manager');
set session_replication_role = origin;
set role authenticated;
select t.refused('hand-over', 'a manager who is no manager any more gives no right', t.decide('PURCHASE', (t.req('Of the stand-in')).id::text, true), 'stands in for one');
reset role;
set session_replication_role = replica;
update public.users set portal_role = 'logistics_manager' where id = t.id('manager');
set session_replication_role = origin;
update ops.approval_handover set first_day = current_date - 20, last_day = current_date - 1 where to_user = t.id('purchaser');
set role authenticated;
select t.as_person('purchaser');
select t.refused('hand-over', 'after the last day the right is gone', t.decide('PURCHASE', (t.req('Of the manager')).id::text, true), 'stands in for one');
select t.as_person('manager');
do $$ begin perform t.do(t.hand_sql('seller')); perform t.do(t.rpc('fn_approval_handover_save', jsonb_build_object('end', t.hand('seller')))); end $$;
select t.refused('hand-over', 'one that has ended is not ended again', t.rpc('fn_approval_handover_save', jsonb_build_object('end', t.hand('seller'))), 'ended already');
select t.as_person('seller');
select t.refused('hand-over', 'a hand-over that was ended gives no right', t.decide('PURCHASE', (t.req('Of the manager')).id::text, true), 'stands in for one');

-- what waits too long
select t.as_person('manager');
select t.refused('approvals', 'the late message comes after the reminder', 'select public.fn_approval_setting_save(5, 5)', 'more days');
do $$ begin perform public.fn_approval_setting_save(2, 6); end $$;
select t.as_person('seller');
select t.refused('approvals', 'an internal user does not change the reminders', 'select public.fn_approval_setting_save(2, 6)', 'Only a manager');
reset role;
update ops.purchase_request set submitted_at = now() - interval '3 days' where purpose = 'Of the manager';
select ops.fn_approval_job();
select t.ok('approvals', 'after two days the managers are reminded', t.told('Approvals that wait', 'manager') = 1 and t.told('Approvals that wait too long', 'manager') = (select count(*) from (select 1 from ops.approval_notice where step = 'LATE' and tenant_id = t.id('NILE') limit 1) x));
select ops.fn_approval_job();
select t.ok('approvals', 'and not every day again', t.told('Approvals that wait', 'manager') = 1);
insert into t.ids values ('boss', md5('boss')::uuid) on conflict do nothing;
insert into auth.users (id, email, aud, role) values (t.id('boss'), 'boss@example.com', 'authenticated', 'authenticated') on conflict do nothing;
set session_replication_role = replica;
insert into public.users (id, tenant_id, role, full_name, email, username, portal_role) values (t.id('boss'), t.id('NILE'), 'ADMIN', 'boss', 'boss@example.com', 'boss', 'logistics_director') on conflict do nothing;
insert into public.director_organizations (user_id, tenant_id) values (t.id('boss'), t.id('NILE')) on conflict do nothing;
update ops.purchase_request set submitted_at = now() - interval '9 days' where purpose = 'Of the manager';
set session_replication_role = origin;
select ops.fn_approval_job();
select t.ok('approvals', 'after six days the Logistics Director is told', t.told('Approvals that wait too long', 'boss') = 1, t.told('Approvals that wait too long', 'boss')::text);
set role authenticated;
select t.as_person('manager');
select t.ok('approvals', 'the page shows since how many days it waits', (t.waits('PURCHASE', (t.req('Of the manager')).id::text) ->> 'days')::int = 9 and public.fn_approvals() #>> '{setting,late}' = '6');
reset role;
select t.refused('approvals', 'a decision is never changed', 'update ops.approval_decision set note = ''x''', '.');

-- the change that only waited for this test is taken back: the fiscal year is closed further on
update cst.exposure_answer set status = 'TAKEN_BACK', decided_at = now(), decided_why = 'end of the test' where reference = 'WAIT';
