-- Release 36, V7.1 section 28, scenarios 16, 17 and 18 (docs/adr/0020): an approval counts when the ERP sent it or a second person checked it; every order
-- line on a shipment is looked at by itself; purchase and sales orders have the same limits; what loses its approval is held, and what left is written down.
set client_min_messages = warning;
create table t.erp_key (v text);
create function t.o_line(no int, code text, qty numeric, more jsonb default '{}') returns jsonb language sql immutable as $$ select jsonb_build_object('line_no', no, 'item_code', code, 'description_en', code, 'uom', 'KG', 'qty', qty, 'unit_price', 2) || more $$;
create function t.o_sql(kind text, no text, lines jsonb, more jsonb default '{}') returns text language sql stable as $$ select format('select public.fn_save_orders(%L, %L)', kind, jsonb_build_array(jsonb_build_object('id', (select id from t.ids where k = no), 'order_no', no, 'order_date', current_date - 9, 'currency', 'EGP', 'stakeholder_id', t.id('DELTA'), 'approved_on', current_date - 5, 'approved_by', 'Mona', 'approval_ref', 'A-1', 'lines', lines) || more)) $$;
create function t.o_save(kind text, no text, lines jsonb, more jsonb default '{}') returns void language plpgsql as $$ begin perform t.keep(no, ((t.do(t.o_sql(kind, no, lines, more)))::jsonb #>> '{saved,0,id}')::uuid); end $$;
create function t.o_trust(no text) returns text language sql security definer as $$ select ops.fn_order_trust(t.id(no)) $$;
create function t.o_rev(no text) returns bigint language sql stable security definer as $$ select r.id from ops.fn_order_last(t.id(no)) r $$;
-- an approval that was withdrawn, as an ERP can do it
create function t.o_withdraw(kind text, no text) returns void language sql security definer as $$ select ops.fn_order_revise(kind, t.id(no), 'RECORDED', 'WITHDRAWN') $$;
create function t.ol(no text, line int default 1) returns uuid language sql stable security definer as $$ select coalesce((select id from public.purchase_order_lines where order_id = t.id(no) and line_no = line), (select id from public.sales_order_lines where order_id = t.id(no) and line_no = line)) $$;
create function t.o_ship(no text, ship text, qty numeric, line int default 1) returns text language sql stable as $$ select format('select public.fn_order_ship(%L, %L, %L)', t.ol(no, line), t.id(ship), qty) $$;
create function t.q_row(kind text, no text, line int default 1) returns jsonb language sql stable as $$ select l from jsonb_array_elements(public.fn_order_queue(jsonb_build_object('kind', kind, 'show', 'ALL', 'search', no)) -> 'lines') l where l ->> 'order_no' = no and (l ->> 'line_no')::int = line $$;
create function t.from_sql(lines jsonb, tpl text default 'template', more jsonb default '{}') returns text language sql stable as $$ select t.rpc('fn_shipment_from_orders', jsonb_build_object('template_id', t.id(tpl), 'lines', lines) || more) $$;
-- a request that is on its way as a shipment (STEP 3 is tested in 89_tender_load.sql)
create function t.as_shipment(ship uuid) returns uuid language plpgsql security definer as $$ begin update public.shipments set is_request = false where id = ship; perform public.fn_shipment_run(ship); return ship; end $$;
create function t.go(sql text) returns uuid language sql as $$ select t.as_shipment(t.do(sql)::uuid) $$;
create function t.holds(ship text) returns text language sql stable as $$ select string_agg(concat_ws(':', h ->> 'code', h ->> 'line_no', h ->> 'detail'), ' ' order by h ->> 'code', h ->> 'line_no') from jsonb_array_elements(public.fn_shipment_goods(t.id(ship)) -> 'holds') h $$;
create function t.so(no text, line int default 1) returns jsonb language sql stable as $$ select l from jsonb_array_elements(public.fn_order_progress(t.id(no)) -> 'lines') l where (l ->> 'line_no')::int = line $$;
create function t.sline(ship text, no text default null) returns uuid language sql stable security definer as $$ select x.id from ops.shipment_line x where x.shipment_id = t.id(ship) and (no is null or t.ol(no) in (x.po_line_id, x.so_line_id)) order by x.created_at, x.id limit 1 $$;
create function t.went(ship text, kind text, qty numeric, more jsonb default '{}') returns text language sql stable as $$ select t.rpc('fn_line_step_save', jsonb_build_object('shipment_line_id', t.sline(ship), 'kind', kind, 'qty', qty, 'happened_on', current_date, 'reference', 'R-1') || more) $$;
create function t.sums(j jsonb) returns numeric language sql immutable as $$ select sum((j ->> k)::numeric) from unnest(array['open', 'reserved', 'allocated', 'picked', 'packed', 'on_the_way', 'delivered', 'returned', 'done']) k $$;
create function t.erp(m jsonb, key text default null) returns jsonb language sql security definer as $$ select public.fn_orders_receive(coalesce(key, (select v from t.erp_key)), m) $$;
create function t.tax(k text) returns text language sql stable security definer as $$ select tax_id from core.organizations where organization_id = t.id(k) $$;
create function t.msg(id text, no text, rev int, lines jsonb, more jsonb default '{}') returns jsonb language sql stable security definer as $$ select jsonb_build_object('message_id', id, 'kind', 'PO', 'order_no', no, 'source_order_id', 'E-' || no, 'revision', rev, 'status', 'approved', 'organization_tax_id', t.tax('NILE'), 'party_tax_id', t.tax('DELTA'), 'order_date', current_date - 3, 'currency', 'EGP',
  'approved_at', current_date - 1, 'approved_by', 'Board', 'approval_ref', 'E-' || rev, 'lines', (select jsonb_agg(l || jsonb_build_object('source_line_id', l ->> 'line_no')) from jsonb_array_elements(lines) l)) || more $$;
create function t.erp_order(no text) returns uuid language sql security definer as $$ select t.keep(no, coalesce((select id from public.purchase_orders where order_no = no and tenant_id = t.id('NILE')), (select id from public.sales_orders where order_no = no and tenant_id = t.id('NILE')))) $$;
-- from here on one vendor and one customer are used for shipments abroad and at home; 89_vendor_foreign_or_local.sql tests the rule that keeps them apart
create function t.both_ways(p_on boolean) returns void language plpgsql security definer as $$ begin
  if to_regprocedure('t.fn_crosses(uuid, uuid, uuid, uuid)') is null then execute replace(pg_get_functiondef('ops.fn_crosses(uuid, uuid, uuid, uuid)'::regprocedure), 'FUNCTION ops.fn_crosses', 'FUNCTION t.fn_crosses'); end if;
  execute format('create or replace function ops.fn_crosses(p_tenant uuid, p_party uuid, p_own_site uuid default null, p_party_site uuid default null) returns boolean language sql stable security definer set search_path to '''' as %L',
    case when p_on then 'select null::boolean' else 'select t.fn_crosses(p_tenant, p_party, p_own_site, p_party_site)' end);
  -- a booking waits until somebody said where both sides are (docs/adr/0084); here every one of them is on the mainland
  if p_on then update core.organization_partners set customs_area = 'DOMESTIC' where customs_area is null; end if; end $$;
select t.both_ways(true);
revoke all on function t.both_ways(boolean) from public;
grant all on t.erp_key to public;
grant execute on all functions in schema t to public;
do $$ begin perform t.class(c, k) from (values ('T-RAW', 'RAW'), ('T-RAW2', 'RAW'), ('T-FG', 'FINISHED'), ('T-FG2', 'FINISHED'), ('T-TRADE', 'TRADED')) v (c, k); end $$;
-- an outbound process of its own, that opens all its steps
insert into public.templates (id, tenant_id, module_id, name) values (t.keep('t_out', gen_random_uuid()), t.id('NILE'), t.id('up_out'), 'Export of goods sold');
insert into public.phases (id, template_id, tenant_id, name, position) values (t.keep('t_out_p', gen_random_uuid()), t.id('t_out'), t.id('NILE'), 'Export', 1);
insert into public.steps (id, phase_id, tenant_id, name, position, sla_hours) select t.keep(k, gen_random_uuid()), t.id('t_out_p'), t.id('NILE'), k, p, 24 from (values ('t_book', 1), ('t_load', 2)) v (k, p);

-- ---------- a typed order counts as approved at once (docs/adr/0057) ----------
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.o_save('PO', 'T-1', jsonb_build_array(t.o_line(1, 'T-RAW', 1000), t.o_line(2, 'T-TRADE', 10), t.o_line(3, 'T-NOBODY', 10), t.o_line(4, 'T-RAW2', 55))); end $$;
select t.ok('trusted orders', 'a typed order counts at once, and its material may go', t.o_trust('T-1') = 'TRUSTED' and t.q_row('PO', 'T-1') ->> 'why' is null and (t.q_row('PO', 'T-1') ->> 'available')::numeric = 1000, t.q_row('PO', 'T-1')::text);
select t.ok('trusted orders', 'nothing of it waits on the page APPROVALS', not exists (select 1 from jsonb_array_elements(public.fn_approvals() -> 'waiting') w where w ->> 'label' like 'T-1 %'));
do $$ begin perform t.o_save('PO', 'T-0', jsonb_build_array(t.o_line(1, 'T-RAW', 5)), '{"approved_on": "", "approved_by": "", "approval_ref": ""}'); end $$;
select t.ok('trusted orders', 'without a word about its approval it keeps who entered it, and today', t.o_trust('T-0') = 'TRUSTED' and t.q_row('PO', 'T-0') #>> '{approval,on}' = current_date::text and nullif(t.q_row('PO', 'T-0') #>> '{approval,by}', '') is not null, t.q_row('PO', 'T-0')::text);
do $$ begin perform t.o_save('PO', 'T-0', jsonb_build_array(t.o_line(1, 'T-RAW', 5)), '{"approved_on": "", "approved_by": "Omar", "approval_ref": ""}'); end $$;
select t.ok('trusted orders', 'a name alone is an approval of today', (t.q_row('PO', 'T-0') -> 'approval') @> jsonb_build_object('by', 'Omar', 'on', current_date, 'version', 2), t.q_row('PO', 'T-0')::text);
do $$ begin perform public.fn_set_order_cancelled('PO', t.id('T-0'), true); end $$;
select t.ok('trusted orders', 'cancelled, nothing of it may go', t.o_trust('T-0') = 'CANCELLED');
do $$ begin perform public.fn_set_order_cancelled('PO', t.id('T-0'), false); end $$;
select t.ok('trusted orders', 'opened again, it counts again', t.o_trust('T-0') = 'TRUSTED' and t.q_row('PO', 'T-0') ->> 'why' is null, t.q_row('PO', 'T-0')::text);
do $$ begin perform public.fn_set_order_cancelled('PO', t.id('T-0'), true); end $$;
select t.ok('trusted orders', 'the queue tells who approved it, and which version', (t.q_row('PO', 'T-1') -> 'approval') @> '{"by": "Mona", "ref": "A-1", "version": 1, "origin": "RECORDED"}', (t.q_row('PO', 'T-1') -> 'approval')::text);
select t.ok('trusted orders', 'goods to sell and goods without a class stay out, line by line', t.q_row('PO', 'T-1', 2) ->> 'why' = 'NOT_MATERIAL' and t.q_row('PO', 'T-1', 3) ->> 'why' = 'NO_CLASS');
reset role;
select t.refused('trusted orders', 'a version is never changed', format('update ops.order_revision set approved_by = ''x'' where id = %s', t.o_rev('T-1')), 'append-only');
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.o_save('PO', 'T-1', jsonb_build_array(t.o_line(1, 'T-RAW', 1000), t.o_line(2, 'T-TRADE', 10), t.o_line(3, 'T-NOBODY', 10), t.o_line(4, 'T-RAW2', 55)), '{"notes": "Call before delivery"}'); end $$;
select t.ok('trusted orders', 'a note is no term: the approval stays', t.o_trust('T-1') = 'TRUSTED' and jsonb_array_length(public.fn_order_versions(t.id('T-1'))) = 1);
select t.as_person('other_manager');
select t.ok('trusted orders', 'another organization reads neither versions nor queue', public.fn_order_versions(t.id('T-1')) = '[]' and t.q_row('PO', 'T-1') is null and not exists (select 1 from ops.order_revision) and not exists (select 1 from ops.order_check));

-- ---------- a shipment from order lines: all of it, or nothing ----------
select t.as_person('manager');
create temp table was as select count(*) as n from public.shipments;
select t.refused('trusted orders', 'scenario 18: an unrelated line behind a valid order', t.from_sql(jsonb_build_array(jsonb_build_object('line_id', t.ol('T-1'), 'qty', 5), jsonb_build_object('line_id', t.ol('T-1', 2), 'qty', 1))), 'line 2: the goods are not material');
select t.refused('trusted orders', 'more than was approved', t.from_sql(jsonb_build_array(jsonb_build_object('line_id', t.ol('T-1'), 'qty', 1001))), 'Only 1000 of this line');
select t.refused('trusted orders', 'one line named twice counts together', t.from_sql(jsonb_build_array(jsonb_build_object('line_id', t.ol('T-1'), 'qty', 600), jsonb_build_object('line_id', t.ol('T-1'), 'qty', 600))), 'Only 1000 of this line');
select t.refused('wrong input', 'a shipment without goods', t.from_sql('[]'), 'Choose the goods');
select t.refused('wrong input', 'a quantity of 0', t.from_sql(jsonb_build_array(jsonb_build_object('line_id', t.ol('T-1'), 'qty', 0))), 'above 0');
select t.refused('trusted orders', 'a purchase order on an outbound shipment', t.from_sql(jsonb_build_array(jsonb_build_object('line_id', t.ol('T-1'), 'qty', 5)), 't_out'), 'takes goods of sales orders');
select t.ok('trusted orders', 'a refused shipment leaves nothing behind', (select count(*) = (select n from was) from public.shipments) and (t.q_row('PO', 'T-1') ->> 'allocated')::numeric = 0);
reset role;
select t.breaks('start a shipment from order lines', 'manager', t.from_sql(jsonb_build_array(jsonb_build_object('line_id', t.ol('T-1', 4), 'qty', 5))), 'ops.shipment_order', '{public.shipments,ops.shipment_line,ops.shipment_order}');
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.keep('T-S1', t.go(t.from_sql(jsonb_build_array(jsonb_build_object('line_id', t.ol('T-1'), 'qty', 700), jsonb_build_object('line_id', t.ol('T-1', 4), 'qty', 50))))::uuid); perform t.keep('T-S2', t.go(t.from_sql(jsonb_build_array(jsonb_build_object('line_id', t.ol('T-1'), 'qty', 300))))::uuid); end $$;
select t.refused('again', 'the same goods go on a second shipment', t.from_sql(jsonb_build_array(jsonb_build_object('line_id', t.ol('T-1', 4), 'qty', 55))), 'left to ship');
select t.ok('trusted orders', 'scenario 16: two shipments share the line, it is used up', (t.q_row('PO', 'T-1') ->> 'allocated')::numeric = 1000 and t.q_row('PO', 'T-1') ->> 'why' = 'NOTHING_LEFT' and t.status('T-S1', 's_docs') = 'PENDING', t.q_row('PO', 'T-1')::text);
select t.refused('trusted orders', 'nobody writes a line of a shipment past the functions', format('insert into ops.shipment_line (shipment_id, tenant_id, po_line_id, quantity) values (%L, %L, %L, 1)', t.id('T-S1'), t.id('NILE'), t.ol('T-1', 2)), 'permission denied');
reset role;
select t.refused('trusted orders', 'and the table itself looks at the line, whoever writes', format('insert into ops.shipment_line (shipment_id, tenant_id, po_line_id, quantity) values (%L, %L, %L, 1)', t.id('T-S1'), t.id('NILE'), t.ol('T-1', 2)), 'not material');
select t.refused('trusted orders', 'also in another unit', format('insert into ops.shipment_line (shipment_id, tenant_id, po_line_id, quantity, uom) values (%L, %L, %L, 1, ''PCS'')', t.id('T-S1'), t.id('NILE'), t.ol('T-1', 1)), 'is in KG');
set role authenticated;
select t.as_person('warehouse');
select t.refused('no right', 'the warehouse changes no quantity of an order on a shipment', t.o_ship('T-1', 'T-S1', 1), 'Order line not found');

-- ---------- scenario 18: 1,000 on shipments, the approval is cut to 600 ----------
select t.as_person('manager');
do $$ begin perform t.o_save('PO', 'T-1', jsonb_build_array(t.o_line(1, 'T-RAW', 600), t.o_line(2, 'T-TRADE', 10), t.o_line(3, 'T-NOBODY', 10), t.o_line(4, 'T-RAW2', 55)), '{"approval_ref": "A-2"}'); end $$;
select t.ok('trusted orders', 'scenario 18: the new version counts at once, and both shipments are held', t.o_trust('T-1') = 'TRUSTED' and t.holds('T-S1') like '%TOO_MUCH:1%', t.holds('T-S1'));
select t.ok('trusted orders', 'scenario 18: 1,000 on shipments, 600 approved: 400 too much, shown on both', t.holds('T-S1') = 'TOO_MUCH:1:400' and t.holds('T-S2') = 'TOO_MUCH:1:400' and t.q_row('PO', 'T-1') ->> 'why' = 'TOO_MUCH', concat_ws(' / ', t.holds('T-S1'), t.holds('T-S2')));
select t.refused('trusted orders', 'scenario 18: no step before departure is completed', format('select public.fn_set_my_step_status(%L, ''COMPLETED'')', t.ss('T-S2', 's_docs')), 'on hold: order T-1 line 1: 400 more than approved');
select t.refused('trusted orders', 'scenario 18: the file does not close', t.file_sql('T-S2', true), 'ORDERS|Still open');
select t.ok('trusted orders', 'scenario 18: it is on the list of differences', exists (select 1 from jsonb_array_elements(public.fn_order_differences() -> 'held') h where h ->> 'id' = t.id('T-S2')::text and not (h ->> 'left')::boolean));
reset role;
insert into ops.milestone (shipment_id, tenant_id, event_code, actual_at) values (t.id('T-S1'), t.id('NILE'), 'DEPARTURE', now()) on conflict (shipment_id, event_code) do update set actual_at = now();
set role authenticated;
select t.as_person('manager');
select t.ok('trusted orders', 'scenario 18: a departure under a hold is an incident for the part that was not free, and releases nothing', (select count(*) = 1 and bool_and((i ->> 'qty')::numeric = 400 and i ->> 'outcome' is null) from jsonb_array_elements(public.fn_movement_incidents(t.id('T-S1'))) i), public.fn_movement_incidents(t.id('T-S1'))::text);
select t.refused('trusted orders', 'scenario 18: the steps wait until another person has settled it', format('select public.fn_set_my_step_status(%L, ''COMPLETED'')', t.ss('T-S1', 's_docs')), 'on hold: order T-1 line 1: 400 more than approved');
select t.as_person('approver');
do $$ begin perform t.do(t.rpc('fn_movement_incident_settle', jsonb_build_object('id', public.fn_movement_incidents(t.id('T-S1')) #>> '{0,id}', 'outcome', 'FACT', 'note', 'The vessel had sailed'))); end $$;
select t.as_person('manager');
do $$ begin perform public.fn_set_my_step_status(t.ss('T-S1', 's_docs'), 'COMPLETED'); end $$;
select t.ok('trusted orders', 'scenario 18: then what left goes on being written down, and stays on the list', t.status('T-S1', 's_docs') = 'COMPLETED' and t.holds('T-S1') = 'TOO_MUCH:1:400');
do $$ begin perform t.do(t.o_ship('T-1', 'T-S2', 0)); perform t.do(t.o_ship('T-1', 'T-S1', 600)); end $$;
select t.ok('trusted orders', 'with the surplus taken off nothing is held any more', t.holds('T-S1') is null and t.holds('T-S2') = 'NO_GOODS', concat_ws(' / ', t.holds('T-S1'), t.holds('T-S2')));
do $$ begin perform t.o_withdraw('PO', 'T-1'); end $$;
select t.ok('trusted orders', 'an approval that is withdrawn holds the shipment at once', t.o_trust('T-1') = 'WITHDRAWN' and t.holds('T-S1') like 'APPROVAL_WITHDRAWN%', t.holds('T-S1'));

-- ---------- goods sold: the same limits, and each unit in one place ----------
do $$ begin perform t.o_save('SO', 'T-SO', jsonb_build_array(t.o_line(1, 'T-FG', 100), t.o_line(2, 'T-RAW', 5)));
  perform t.keep('T-X1', t.go(t.from_sql(jsonb_build_array(jsonb_build_object('line_id', t.ol('T-SO'), 'qty', 60)), 't_out'))::uuid); end $$;
select t.refused('trusted orders', 'scenario 17: material is not sold as finished goods', t.from_sql(jsonb_build_array(jsonb_build_object('line_id', t.ol('T-SO', 2), 'qty', 1)), 't_out'), 'not finished goods');
select t.refused('trusted orders', 'scenario 17: more of a sales order line than was approved', t.from_sql(jsonb_build_array(jsonb_build_object('line_id', t.ol('T-SO'), 'qty', 41)), 't_out'), 'Only 40 of this line');
select t.refused('trusted orders', 'scenario 17: a sales order line on its way does not leave the order', t.o_sql('SO', 'T-SO', jsonb_build_array(t.o_line(2, 'T-RAW', 5)), '{"approval_ref": "A-2"}'), 'Line 1 is on a shipment');
select t.refused('trusted orders', 'scenario 17: nor is the order cancelled over it', format('select public.fn_set_order_cancelled(''SO'', %L, true)', t.id('T-SO')), 'Line 1 is on a shipment');
select t.refused('trusted orders', 'nothing is sent before it was packed', t.went('T-X1', 'DISPATCHED', 1), 'Only 0 are packed');
select t.refused('trusted orders', 'nor more picked than is on the shipment', t.went('T-X1', 'PICKED', 61), 'Only 60 of this line');
select t.refused('wrong input', 'a delivery without its paper', t.went('T-X1', 'DELIVERED', 1, '{"reference": ""}'), 'Only 0 are on the way|number of the paper');
select t.refused('wrong input', 'a step of tomorrow', t.went('T-X1', 'PICKED', 1, jsonb_build_object('happened_on', current_date + 1)), 'day it happened');
reset role;
select t.breaks('write down a step of goods sold', 'manager', t.went('T-X1', 'PICKED', 60), 'ops.shipment_line_event', '{ops.shipment_line_event}');
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(t.went('T-X1', 'PACKED', 50)); perform t.do(t.went('T-X1', 'DISPATCHED', 40)); perform t.do(t.went('T-X1', 'DELIVERED', 30)); perform t.do(t.went('T-X1', 'RETURNED', 5)); end $$;
select t.ok('trusted orders', 'scenario 17: 40 open, 10 picked, 10 packed, 10 on the way, 25 delivered, 5 sent back: 100', t.so('T-SO') @> '{"open": 40, "reserved": 0, "allocated": 0, "picked": 10, "packed": 10, "on_the_way": 10, "delivered": 25, "returned": 5}' and t.sums(t.so('T-SO')) = 100, t.so('T-SO')::text);
select t.refused('trusted orders', 'scenario 17: goods sent back give no right to send others', t.from_sql(jsonb_build_array(jsonb_build_object('line_id', t.ol('T-SO'), 'qty', 45)), 't_out'), 'Only 40 of this line');
select t.refused('trusted orders', 'what is on its way is not taken off the shipment', t.o_ship('T-SO', 'T-X1', 30), '60 of this line are picked');
select t.refused('trusted orders', 'a pick is not taken back while its goods are packed', t.rpc('fn_line_step_save', jsonb_build_object('take_back', (select e ->> 'id' from jsonb_array_elements(public.fn_shipment_goods(t.id('T-X1')) #> '{lines,0,events}') e where e ->> 'kind' = 'PICKED'), 'note', 'x')), 'taken back first');
do $$ begin perform t.do(t.rpc('fn_line_step_save', jsonb_build_object('take_back', (select e ->> 'id' from jsonb_array_elements(public.fn_shipment_goods(t.id('T-X1')) #> '{lines,0,events}') e where e ->> 'kind' = 'RETURNED'), 'note', 'Wrong shipment'))); end $$;
select t.ok('trusted orders', 'a mistake is taken back, and both stay in the history', t.so('T-SO') @> '{"delivered": 30, "returned": 0}' and (select e ->> 'taken_back' = 'Wrong shipment' from jsonb_array_elements(public.fn_shipment_goods(t.id('T-X1')) #> '{lines,0,events}') e where e ->> 'kind' = 'RETURNED'), t.so('T-SO')::text);
select t.refused('again', 'a step is taken back twice', t.rpc('fn_line_step_save', jsonb_build_object('take_back', (select e ->> 'id' from jsonb_array_elements(public.fn_shipment_goods(t.id('T-X1')) #> '{lines,0,events}') e where e ->> 'kind' = 'RETURNED'), 'note', 'x')), 'taken back already');
select t.as_person('other_manager');
select t.refused('no right', 'another organization writes down no step', t.went('T-X1', 'PICKED', 1), 'not found');
select t.ok('trusted orders', 'and sees no goods of the shipment', public.fn_shipment_goods(t.id('T-X1')) is null and not exists (select 1 from ops.shipment_line_event));

-- ---------- an order from the ERP ----------
select t.as_person('purchaser');
select t.refused('no right', 'a purchaser connects a system', t.rpc('fn_order_source_save', '{"name": "ERP", "kinds": ["PO"]}'), 'Only a manager');
select t.refused('no right', 'a purchaser sees the connections', 'select public.fn_order_sources()', 'Only a manager');
select t.as_person('manager');
select t.refused('wrong input', 'a connection without a name', t.rpc('fn_order_source_save', '{"name": " ", "kinds": ["PO"]}'), 'Enter the name');
select t.refused('wrong input', 'a connection for nothing', t.rpc('fn_order_source_save', '{"name": "ERP", "kinds": []}'), 'Choose purchase orders');
reset role;
select t.breaks('connect a system that sends orders', 'manager', t.rpc('fn_order_source_save', '{"name": "ERP TRIAL", "kinds": ["PO", "SO"]}'), 'ops.order_source', '{ops.order_source}');
set role authenticated;
select t.as_person('manager');
insert into t.erp_key select (public.fn_order_source_save('{"name": "ERP", "kinds": ["PO", "SO"]}')) ->> 'key';
select t.ok('orders from the ERP', 'the key is shown once: the list has its last four signs, and no person reads the table', (select s ->> 'key_end' = right((select v from t.erp_key), 4) and not s ? 'key_hash' from jsonb_array_elements(public.fn_order_sources() -> 'sources') s where s ->> 'name' = 'ERP' and s ->> 'closed' is null));
select t.refused('again', 'a system is connected twice under one name', t.rpc('fn_order_source_save', '{"name": "erp", "kinds": ["PO"]}'), 'open already');
select t.refused('orders from the ERP', 'not even its hash', 'select key_hash from ops.order_source', 'permission denied');
select t.refused('orders from the ERP', 'a person cannot send an order past the door of the ERP', 'select public.fn_orders_receive(''x'', ''{}'')', 'permission denied');
reset role;
select t.ok('orders from the ERP', 'a wrong key opens nothing and leaves no trace', t.erp(t.msg('M-0', 'E-1', 1, jsonb_build_array(t.o_line(1, 'T-RAW', 100))), 'ord_wrong') ->> 'reason' = 'KEY' and not exists (select 1 from ops.order_message));
select t.ok('orders from the ERP', 'a draft is not taken in', t.erp(t.msg('M-1', 'E-1', 1, jsonb_build_array(t.o_line(1, 'T-RAW', 100)), '{"status": "draft"}')) ->> 'reason' = 'STATUS');
select t.ok('orders from the ERP', 'nor an order of another organization', t.erp(t.msg('M-2', 'E-1', 1, jsonb_build_array(t.o_line(1, 'T-RAW', 100)), jsonb_build_object('organization_tax_id', t.tax('OTHER')))) ->> 'reason' = 'ORGANIZATION');
select t.ok('orders from the ERP', 'nor one from an unknown supplier', t.erp(t.msg('M-3', 'E-1', 1, jsonb_build_array(t.o_line(1, 'T-RAW', 100)), '{"party_tax_id": "999"}')) ->> 'reason' = 'PARTY');
select t.ok('orders from the ERP', 'nor one without who approved it', t.erp(t.msg('M-4', 'E-1', 1, jsonb_build_array(t.o_line(1, 'T-RAW', 100)), '{"approved_by": ""}')) ->> 'reason' = 'FORMAT');
select t.ok('orders from the ERP', 'nor one with a unit nobody knows, and nothing of it stays', t.erp(t.msg('M-5', 'E-1', 1, jsonb_build_array(t.o_line(1, 'T-RAW', 100), t.o_line(2, 'T-RAW2', 5, '{"uom": "BUCKET"}')))) ->> 'reason' = 'FORMAT' and not exists (select 1 from public.purchase_orders where order_no = 'E-1'));
select t.ok('orders from the ERP', 'nor one with FCA, which does not say where the goods are handed over', t.erp(t.msg('M-5b', 'E-1', 1, jsonb_build_array(t.o_line(1, 'T-RAW', 100)), '{"incoterm": "FCA"}')) @> '{"reason": "INCOTERM", "error": "FCA needs its place: choose FCS (shipper premises) or FCC (carrier premises)"}');
select t.ok('orders from the ERP', 'every refusal is kept with its reason', (select count(*) = 6 and bool_and(result = 'REFUSED' and said is not null) from ops.order_message));
-- it breaks off halfway: the ERP is told, nothing of it stays, and the same message works afterwards
create trigger zzz_broken after insert or update on ops.order_message for each row execute function t.broken();
select t.refused('orders from the ERP', 'broken off halfway, the ERP gets no yes', format('select t.erp(%L)', t.msg('M-6', 'E-1', 1, jsonb_build_array(t.o_line(1, 'T-RAW', 1000), t.o_line(2, 'T-RAW2', 50)))), 'the disk is full');
drop trigger zzz_broken on ops.order_message;
select t.ok('orders from the ERP', 'and nothing of the order stays', not exists (select 1 from public.purchase_orders where order_no = 'E-1') and not exists (select 1 from ops.order_message where message_id = 'M-6'));
create temp table got as select t.erp(t.msg('M-6', 'E-1', 1, jsonb_build_array(t.o_line(1, 'T-RAW', 1000), t.o_line(2, 'T-RAW2', 50)))) as a;
do $$ begin perform t.erp_order('E-1'); end $$;
select t.ok('orders from the ERP', 'an approved order is there, and its goods may go at once', (select (a ->> 'ok')::boolean from got) and t.o_trust('E-1') = 'TRUSTED', (select a::text from got));
select t.ok('orders from the ERP', 'the same message again gets the same answer and changes nothing', t.erp((select t.msg('M-6', 'E-1', 1, jsonb_build_array(t.o_line(1, 'T-RAW', 1000), t.o_line(2, 'T-RAW2', 50))))) @> '{"ok": true, "duplicate": true}' and (select count(*) = 1 from ops.order_revision where po_id = t.id('E-1')));
select t.ok('orders from the ERP', 'its number with other goods is a replay', t.erp(t.msg('M-6', 'E-1', 1, jsonb_build_array(t.o_line(1, 'T-RAW', 5000)))) ->> 'reason' = 'REPLAY' and (select qty = 1000 from public.purchase_order_lines where id = t.ol('E-1')));
set role authenticated;
select t.as_person('manager');
select t.refused('orders from the ERP', 'nobody changes its terms here', t.o_sql('PO', 'E-1', jsonb_build_array(t.o_line(1, 'T-RAW', 2000), t.o_line(2, 'T-RAW2', 50)), '{"approval_ref": "A-9"}'), 'comes from ERP');
select t.refused('orders from the ERP', 'nor cancels it here', format('select public.fn_set_order_cancelled(''PO'', %L, true)', t.id('E-1')), 'comes from ERP');
do $$ begin perform t.keep('E-S1', t.go(t.from_sql(jsonb_build_array(jsonb_build_object('line_id', t.ol('E-1'), 'qty', 1000), jsonb_build_object('line_id', t.ol('E-1', 2), 'qty', 50))))::uuid); end $$;
reset role;
select t.ok('orders from the ERP', 'scenario 18: version 3 cuts the line to 600 and drops the second: it is taken in', t.erp(t.msg('M-7', 'E-1', 3, jsonb_build_array(t.o_line(1, 'T-RAW', 600)))) ->> 'ok' = 'true');
select t.ok('orders from the ERP', 'scenario 18: version 2 comes too late', t.erp(t.msg('M-8', 'E-1', 2, jsonb_build_array(t.o_line(1, 'T-RAW', 1000)))) ->> 'reason' = 'STALE' and (select qty = 600 from public.purchase_order_lines where id = t.ol('E-1')));
set role authenticated;
select t.as_person('manager');
select t.ok('orders from the ERP', 'scenario 18: 400 too much, and a line that is not there any more: held', t.holds('E-S1') = 'LINE_CANCELLED:2 TOO_MUCH:1:400', t.holds('E-S1'));
select t.ok('orders from the ERP', 'the history shows both versions with their terms', (select jsonb_array_length(v) = 2 and v #>> '{0,revision}' = '3' and v #>> '{0,terms,lines,0,qty}' = '600' and v #>> '{1,terms,lines,0,qty}' = '1000' from (select public.fn_order_versions(t.id('E-1')) as v) x));
reset role;
select t.ok('orders from the ERP', 'withdrawn there: nothing more goes here', t.erp(t.msg('M-9', 'E-1', 3, '[]', '{"status": "withdrawn"}')) ->> 'ok' = 'true' and t.o_trust('E-1') = 'WITHDRAWN');
select t.ok('orders from the ERP', 'approved again needs a higher version', t.erp(t.msg('M-10', 'E-1', 3, jsonb_build_array(t.o_line(1, 'T-RAW', 1000)))) ->> 'reason' = 'STALE');
select t.ok('orders from the ERP', 'and then it goes on', t.erp(t.msg('M-11', 'E-1', 4, jsonb_build_array(t.o_line(1, 'T-RAW', 1000), t.o_line(2, 'T-RAW2', 60, '{"cancelled_qty": 10}')))) ->> 'ok' = 'true' and t.o_trust('E-1') = 'TRUSTED');
set role authenticated;
select t.as_person('manager');
select t.ok('orders from the ERP', 'nothing is held any more, a cancelled part is not free', t.holds('E-S1') is null and (t.q_row('PO', 'E-1', 2) ->> 'approved')::numeric = 50, coalesce(t.holds('E-S1'), t.q_row('PO', 'E-1', 2)::text));
reset role;
-- a sales order: part of it left, then the whole order is cancelled
select t.ok('orders from the ERP', 'a sales order comes the same way', t.erp(t.msg('M-20', 'E-SO', 1, jsonb_build_array(t.o_line(1, 'T-FG', 100), t.o_line(2, 'T-FG2', 10, '{"status": "held"}')), '{"kind": "SO"}')) ->> 'ok' = 'true');
do $$ begin perform t.erp_order('E-SO'); end $$;
set role authenticated;
select t.as_person('manager');
select t.refused('orders from the ERP', 'a line that is held there takes no quantity', t.from_sql(jsonb_build_array(jsonb_build_object('line_id', t.ol('E-SO', 2), 'qty', 1)), 't_out'), 'the line is held');
do $$ begin perform t.keep('E-X1', t.go(t.from_sql(jsonb_build_array(jsonb_build_object('line_id', t.ol('E-SO'), 'qty', 60)), 't_out'))::uuid); perform t.keep('E-X2', t.go(t.from_sql(jsonb_build_array(jsonb_build_object('line_id', t.ol('E-SO'), 'qty', 40)), 't_out'))::uuid);
  perform t.do(t.went('E-X1', 'PICKED', 60)); perform t.do(t.went('E-X1', 'PACKED', 60)); perform t.do(t.went('E-X1', 'DISPATCHED', 60)); perform t.do(t.went('E-X2', 'PICKED', 40)); perform t.do(t.went('E-X2', 'PACKED', 40)); end $$;
reset role;
select t.ok('orders from the ERP', 'scenario 18: cancelled after a part left: it is taken in', t.erp(t.msg('M-21', 'E-SO', 1, '[]', '{"kind": "SO", "status": "cancelled"}')) ->> 'ok' = 'true' and t.o_trust('E-SO') = 'CANCELLED');
set role authenticated;
select t.as_person('manager');
select t.refused('orders from the ERP', 'scenario 18: what has not left stays', t.went('E-X2', 'DISPATCHED', 40), 'on hold: order E-SO line 1: the order is cancelled');
do $$ begin perform t.do(t.went('E-X1', 'DELIVERED', 60)); end $$;
select t.ok('orders from the ERP', 'scenario 18: what left is delivered, and stays in the books of the order', t.so('E-SO') @> '{"delivered": 60, "packed": 40, "open": 0}', t.so('E-SO')::text);
select t.refused('orders from the ERP', 'goods that left all the same: the reason is asked', t.went('E-X2', 'DISPATCHED', 40, '{"happened": true}'), 'Enter why');
select t.refused('orders from the ERP', 'and the paper that proves it', t.went('E-X2', 'DISPATCHED', 40, '{"happened": true, "note": "x", "reference": ""}'), 'number of the paper');
do $$ begin perform t.do(t.went('E-X2', 'DISPATCHED', 40, '{"happened": true, "note": "The truck had gone before the message came"}')); end $$;
select t.ok('orders from the ERP', 'then it is written down as it was, and marked', exists (select 1 from jsonb_array_elements(public.fn_order_differences() -> 'left_under_hold') x where x ->> 'shipment' = t.id('E-X2')::text and x ->> 'why' like '%cancelled%'));
select t.refused('orders from the ERP', 'another organization closes no connection', format('select public.fn_order_source_save(%L)', jsonb_build_object('close', gen_random_uuid())), 'does not exist');
do $$ begin perform t.do(t.rpc('fn_order_source_save', jsonb_build_object('close', (select s ->> 'id' from jsonb_array_elements(public.fn_order_sources() -> 'sources') s where s ->> 'name' = 'ERP')))); end $$;
reset role;
select t.ok('orders from the ERP', 'a closed connection takes nothing', t.erp(t.msg('M-30', 'E-9', 1, jsonb_build_array(t.o_line(1, 'T-RAW', 1)))) ->> 'reason' = 'KEY');

-- ---------- nothing is declared to customs past the orders ----------
update ops.order_control set from_day = current_date - 30 where tenant_id = t.id('NILE');
create function t.dec(no text, code text, more jsonb default '{}') returns text language sql as $$ select t.declaration_sql(no, jsonb_build_object('acid_no', '1234567890123456788', 'status', 'LODGED', 'lodged_at', current_date, 'lines', jsonb_build_array(jsonb_build_object('item_code', code, 'hs_code', '110100', 'quantity', 5, 'uom', 'KG', 'customs_value', 50, 'origin_country', 'EG'))) || more) $$;
create function t.dec_out(no text, code text, more jsonb default '{}') returns text language sql as $$ select t.dec(no, code, jsonb_build_object('decl_type', 'ECD', 'regime', 'EXPORT', 'ucr_no', '2026000000000000019') || more) $$;
grant execute on all functions in schema t to public;
set role authenticated;
select t.as_person('manager');
select t.refused('orders and customs', 'goods without a shipment are not declared', t.dec('TD-1', 'T-RAW'), 'under an approved order');
do $$ begin perform t.do(t.dec('TD-0', 'T-RAW', '{"status": "DRAFT", "lodged_at": null}')); end $$;
select t.ok('orders and customs', 'a draft is', (select status = 'DRAFT' from cst.declaration where declaration_no = 'TD-0'));
select t.refused('orders and customs', 'goods that are on no order line of the shipment', t.dec('TD-2', 'T-RAW2', jsonb_build_object('shipment_id', t.id('T-S2'))), 'on hold|on no order line');
select t.refused('orders and customs', 'nor under an order that lost its approval', t.dec('TD-3', 'T-FG', jsonb_build_object('shipment_id', t.id('T-S2'))), 'on hold');
do $$ begin perform t.do(t.dec('TD-4', 'T-RAW', jsonb_build_object('shipment_id', t.id('E-S1')))); end $$;
select t.ok('orders and customs', 'the goods of an approved order line are', (select status = 'LODGED' from cst.declaration where declaration_no = 'TD-4'));
select t.refused('orders and customs', 'other goods do not slip into it later', (select format('select public.fn_cst_declaration_save(%L)', jsonb_set(g, '{lines}', (g -> 'lines') || jsonb_build_array((g #> '{lines,0}') - 'id' || '{"item_code": "T-FG"}'))) from (select public.fn_cst_declaration_get(t.decl('TD-4')) as g) x), 'Line 2: these goods are on no order line');
select t.refused('orders and customs', 'an old date makes no history of a new declaration', t.dec('TD-5', 'T-RAW', jsonb_build_object('lodged_at', current_date - 40)), 'under an approved order');
select t.refused('orders and customs', 'goods go out only as goods sold', t.dec_out('TX-1', 'C-LOC'), 'under an approved order');
select t.ok('orders and customs', 'goods refused for good go back under their case', (select count(*) > 0 from cst.quality_rejection q where q.item_code = 'C-MAT' and q.final_on is not null and q.return_ref is not null));
select t.refused('orders and customs', 'a refusal somewhere opens nothing for the same goods: the case has to be named', t.dec_out('TX-2', 'C-MAT'), 'under an approved order');
reset role;
update ops.order_control set from_day = current_date + 2 where tenant_id = t.id('NILE');
-- for the tests of two people at once: orders with ten left
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.o_save('SO', 'R-SO', jsonb_build_array(t.o_line(1, 'T-FG', 10))); perform t.o_save('PO', 'R-PO', jsonb_build_array(t.o_line(1, 'T-RAW', 10)));
  delete from t.erp_key; end $$;
insert into t.erp_key select (public.fn_order_source_save('{"name": "ERP of the race", "kinds": ["PO", "SO"]}')) ->> 'key';
reset role;
