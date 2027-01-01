-- The acceptance scenarios 23 to 27 of the programme V7.2 with the figures it names; every amount here was worked out by hand.
set client_min_messages = warning;
create function t.s_left(ship text) returns numeric language sql stable as $$ select (c ->> 'left')::numeric from jsonb_array_elements(public.fn_declaration_choices(jsonb_build_object('direction', 'IMPORT', 'shipment_id', t.id(ship))) -> 'lines') c where (c ->> 'here')::boolean limit 1 $$;
create function t.s_free(order_no text, line int default 1) returns numeric language sql stable security definer as $$
  select l.qty - coalesce((select sum(x.quantity) from ops.shipment_line x where l.id in (x.po_line_id, x.so_line_id)), 0) from (select id, qty, order_id from public.purchase_order_lines union all select id, qty, order_id from public.sales_order_lines) l where l.id = t.ol(order_no, line) $$;
create function t.s_two(no text, ship text, order_no text, a numeric, b numeric) returns text language sql stable security definer as $$
  select t.k_in(no, ship, jsonb_build_array(t.k_line('T-RAW', a + b, jsonb_build_object('sources', (select jsonb_agg(t.k_from('shipment_line', x.id, case when x.po_line_id = t.ol(order_no, 1) then a else b end)) from ops.shipment_line x where x.shipment_id = t.id(ship) and case when x.po_line_id = t.ol(order_no, 1) then a else b end > 0))))) $$;
grant execute on all functions in schema t to public;
insert into goods_services.goods_services_uom_conversion (organization_uid, item_code, alt_uom, factor_to_base) select core.tenant_org(t.id('NILE')), 'T-RAW2', 'T_CTN', 12 on conflict do nothing;
update ops.order_control set from_day = current_date - 30 where tenant_id = t.id('NILE');
set role authenticated;
select t.as_person('manager');

-- ---------- 23: 1,000 approved, 600 on the shipment ----------
do $$ begin perform t.k_order('PO', 'S23-PO', jsonb_build_array(t.o_line(1, 'T-RAW', 1000))); perform t.k_order('SO', 'S23-SO', jsonb_build_array(t.o_line(1, 'T-FG', 1000)));
  perform t.k_ship('S23-A', 'PO', 'S23-PO', 600); perform t.k_ship('S23-X', 'SO', 'S23-SO', 600); end $$;
select t.refused('scenario 23', 'an import of 900 of 600', t.k_in('S23-1', 'S23-A', jsonb_build_array(t.k_line('T-RAW', 900))), 'only 600 KG of order S23-PO line 1');
do $$ begin perform t.do(t.k_in('S23-1', 'S23-A', jsonb_build_array(t.k_line('T-RAW', 400)))); end $$;
select t.refused('scenario 23', '201 more after 400', t.k_in('S23-2', 'S23-A', jsonb_build_array(t.k_line('T-RAW', 201))), 'only 200 KG of order S23-PO line 1');
do $$ begin perform t.do(t.k_in('S23-2', 'S23-A', jsonb_build_array(t.k_line('T-RAW', 200)))); end $$;
select t.ok('scenario 23', '400 and 200 leave 0 on the shipment and 400 on the purchase order', t.k_filed('S23-A') = 600 and t.s_left('S23-A') = 0 and t.s_free('S23-PO') = 400, concat_ws(' ', t.k_filed('S23-A'), t.s_left('S23-A'), t.s_free('S23-PO')));
select t.refused('scenario 23', 'an export of 900 of 600', t.k_out('S23-3', 'S23-X', jsonb_build_array(t.k_line('T-FG', 900))), 'only 600 KG of order S23-SO line 1');
do $$ begin perform t.do(t.k_out('S23-3', 'S23-X', jsonb_build_array(t.k_line('T-FG', 400)))); end $$;
select t.refused('scenario 23', '201 more of the sales order after 400', t.k_out('S23-4', 'S23-X', jsonb_build_array(t.k_line('T-FG', 201))), 'only 200 KG of order S23-SO line 1');
do $$ begin perform t.do(t.k_out('S23-4', 'S23-X', jsonb_build_array(t.k_line('T-FG', 200)))); end $$;
select t.ok('scenario 23', 'the same for the finished goods: 0 on the shipment and 400 on the sales order', t.k_filed('S23-X') = 600 and t.s_free('S23-SO') = 400);
select t.ok('scenario 23', 'each declaration names its order line and version', (select string_agg(concat_ws(' ', g ->> 'order_no', g ->> 'declaration_no'), ', ' order by g ->> 'declaration_no') = 'S23-PO S23-1, S23-PO S23-2' from jsonb_array_elements(public.fn_goods_chain(jsonb_build_object('shipment_line_id', t.sline('S23-A')))) g)
  and (select count(*) = 4 and bool_and(s.revision_id is not null) from cst.declaration_source s join cst.declaration_line l on l.id = s.declaration_line_id join cst.declaration d on d.id = l.declaration_id where d.declaration_no like 'S23-%'));

-- ---------- 24: the same goods from two approved lines ----------
do $$ begin perform t.k_order('PO', 'S24-PO', jsonb_build_array(t.o_line(1, 'T-RAW', 100), t.o_line(2, 'T-RAW', 150)));
  perform t.keep('S24-A', t.go(t.from_sql(jsonb_build_array(jsonb_build_object('line_id', t.ol('S24-PO', 1), 'qty', 100), jsonb_build_object('line_id', t.ol('S24-PO', 2), 'qty', 150))))::uuid); end $$;
select t.refused('scenario 24', '200 against the first line of 100', t.s_two('S24-1', 'S24-A', 'S24-PO', 200, 0), 'only 100 KG of order S24-PO line 1');
do $$ begin perform t.do(t.s_two('S24-1', 'S24-A', 'S24-PO', 100, 100)); end $$;
select t.ok('scenario 24', '100 and 100 leave 0 on the first line and 50 on the second', (select string_agg(concat_ws(' ', c ->> 'line_no', trim_scale((c ->> 'left')::numeric)), ', ' order by c ->> 'line_no') = '1 0, 2 50' from jsonb_array_elements(public.fn_declaration_choices(jsonb_build_object('direction', 'IMPORT', 'shipment_id', t.id('S24-A'))) -> 'lines') c where (c ->> 'here')::boolean),
  (select jsonb_agg(c)::text from jsonb_array_elements(public.fn_declaration_choices(jsonb_build_object('direction', 'IMPORT', 'shipment_id', t.id('S24-A'))) -> 'lines') c where (c ->> 'here')::boolean));
select t.refused('scenario 24', 'an export takes nothing from an import shipment', t.k_out('S24-2', 'S24-A', jsonb_build_array(t.k_line('T-RAW', 10))), 'import|export');
-- 12 to a carton, entered for these goods
do $$ begin perform t.k_order('PO', 'S24-CT', jsonb_build_array(t.o_line(1, 'T-RAW2', 120))); perform t.k_ship('S24-B', 'PO', 'S24-CT', 120); end $$;
select t.refused('scenario 24', 'a unit without a conversion is not guessed', t.k_in('S24-3', 'S24-B', jsonb_build_array(t.k_line('T-RAW2', 10, '{"uom": "T_PC"}'))), 'no conversion');
select t.refused('scenario 24', '11 cartons of 12 against 120', t.k_in('S24-3', 'S24-B', jsonb_build_array(t.k_line('T-RAW2', 11, '{"uom": "T_CTN"}'))), 'only 120 KG of order S24-CT line 1');
do $$ begin perform t.do(t.k_in('S24-3', 'S24-B', jsonb_build_array(t.k_line('T-RAW2', 10, '{"uom": "T_CTN"}')))); end $$;
select t.ok('scenario 24', '10 cartons of 12 are the whole 120', t.k_filed('S24-B') = 120 and t.s_left('S24-B') = 0);

-- ---------- 25: more, less, back, and an earlier day ----------
do $$ begin perform t.k_order('PO', 'S25-PO', jsonb_build_array(t.o_line(1, 'T-RAW', 100))); perform t.k_ship('S25-A', 'PO', 'S25-PO', 100);
  perform t.do(t.k_in('S25-1', 'S25-A', jsonb_build_array(t.k_line('T-RAW', 70)), '{"request_key": "s25-0001"}')); perform t.do(t.k_in('S25-1', 'S25-A', jsonb_build_array(t.k_line('T-RAW', 70)), '{"request_key": "s25-0001"}')); end $$;
select t.ok('scenario 25', '70 of 100, sent twice, count once', t.k_filed('S25-A') = 70 and (select count(*) = 1 from cst.declaration where declaration_no = 'S25-1'));
select t.refused('scenario 25', 'a second one of 70', t.k_in('S25-2', 'S25-A', jsonb_build_array(t.k_line('T-RAW', 70))), 'only 30 KG of order S25-PO line 1');
select t.refused('scenario 25', 'the day before the control began does not open the limit', t.k_in('S25-2', 'S25-A', jsonb_build_array(t.k_line('T-RAW', 70)), jsonb_build_object('lodged_at', current_date - 400)), 'only 30 KG of order S25-PO line 1');
select t.refused('scenario 25', 'changed to 101', t.k_qty('S25-1', 101), 'only with a correction');
select t.ok('scenario 25', 'a change that failed leaves 70', t.k_filed('S25-A') = 70);
select t.refused('scenario 25', '31 on a second one', t.k_in('S25-1B', 'S25-A', jsonb_build_array(t.k_line('T-RAW', 31))), 'only 30 KG');
do $$ begin perform t.do(t.k_in('S25-1B', 'S25-A', jsonb_build_array(t.k_line('T-RAW', 10)))); end $$;
select t.ok('scenario 25', 'with 10 on a second one 20 are left', t.k_filed('S25-A') = 80 and t.s_left('S25-A') = 20);
do $$ begin perform t.do(t.k_in('S25-D', 'S25-A', jsonb_build_array(t.k_line('T-RAW', 20)), '{"status": "DRAFT", "lodged_at": ""}')); end $$;
select t.ok('scenario 25', 'a draft takes nothing', t.k_filed('S25-A') = 80);
delete from cst.declaration where id = t.decl('S25-D');
select t.ok('scenario 25', 'and a deleted draft leaves nothing behind', t.k_filed('S25-A') = 80 and not exists (select 1 from cst.declaration where declaration_no = 'S25-D'));
do $$ begin perform t.do(t.k_again('S25-1', '{"status": "LODGED"}')); end $$;
select t.ok('scenario 25', 'the same status again changes nothing', t.k_filed('S25-A') = 80);
do $$ begin perform t.do(t.fix('S25-1', 'CANCEL')); perform t.as_person('approver'); perform t.do(t.fix_say('S25-1', true)); perform t.as_person('manager'); end $$;
select t.ok('scenario 25', 'cancelled by customs, exactly its 70 are free again', t.k_filed('S25-A') = 10 and t.s_left('S25-A') = 90);
select t.as_person('approver');
select t.refused('scenario 25', 'the same decision a second time', t.fix_say('S25-1', true), 'already|decided|answered');
select t.as_person('manager');
select t.ok('scenario 25', 'and still 90', t.s_left('S25-A') = 90);

-- ---------- 26: two lots of the same goods, one is refused ----------
reset role;
update ops.order_control set from_day = current_date + 2 where tenant_id = t.id('NILE');
set role authenticated;
select t.as_person('manager');
do $$ declare n text; begin foreach n in array array['S26-A', 'S26-B'] loop perform t.import(n, 500, 1000, '{"regime": "HOME_USE"}'); perform t.do(t.receive_no(n)); perform t.do(t.paid_sql(n, 5000)); end loop; perform t.do(t.refuse('S26', 'S26-A', 100)); end $$;
reset role;
update ops.order_control set from_day = current_date - 30 where tenant_id = t.id('NILE');
set role authenticated;
select t.as_person('manager');
create function pg_temp.s26(no text, kg numeric) returns text language sql as $$ select t.dec_out(no, 'x', jsonb_build_object('status', 'RELEASED', 'released_at', current_date, 'lines', jsonb_build_array(t.k_line('C-MAT', kg, jsonb_build_object('sources', jsonb_build_array(t.k_from('rejection', t.case_id('S26'), kg))))))) $$;
create function pg_temp.s26_back(lot text, no text, kg numeric) returns text language sql as $$ select t.back(lot, no, kg, jsonb_build_object('reason', 'REJECTED', 'rejection_id', t.case_id('S26'))) $$;
select t.refused('scenario 26', '101 of the 100 that were refused', pg_temp.s26('S26-X1', 101), 'only 100 of the refused goods of case S26');
do $$ begin perform t.do(pg_temp.s26('S26-X1', 60)); end $$;
select t.refused('scenario 26', 'the other lot of the same goods', pg_temp.s26_back('S26-B', 'S26-X1', 60), 'another lot|declared from another source|names 0');
do $$ begin perform t.do(pg_temp.s26_back('S26-A', 'S26-X1', 60)); perform t.do(t.shipped('S26-A')); end $$;
select t.refused('scenario 26', '41 more after 60', pg_temp.s26('S26-X2', 41), 'only 40 of the refused goods of case S26');
select t.refused('scenario 26', 'duty of 600.01 for 60 at 10 each', t.fnl('S26-F1', 'S26-A', 600.01), '600');
do $$ begin perform t.do(t.fnl('S26-F1', 'S26-A', 600)); end $$;
select t.ok('scenario 26', 'the refund for 60 is 600', (select cl.amount = 600 from cst.claim c join cst.claim_line cl on cl.claim_id = c.id where c.claim_no = 'S26-F1'));
select t.refused('scenario 26', 'the same refund twice', t.fnl('S26-F2', 'S26-A', 1), 'only 0|0');
select t.refused('scenario 26', 'and no drawback on it', t.drw('S26-D1', 'S26-A', 1), 'only for goods that were imported under drawback');
do $$ begin perform t.do(pg_temp.s26('S26-X2', 40)); end $$;
select t.refused('scenario 26', 'after 60 and 40 nothing is left', pg_temp.s26('S26-X3', 1), 'only 0 of the refused goods of case S26');

-- ---------- 27: a part left, then the approval changes ----------
do $$ begin perform t.k_order('SO', 'S27-A', jsonb_build_array(t.o_line(1, 'T-FG', 500), t.o_line(2, 'T-FG', 500))); perform t.k_ship('S27-1', 'SO', 'S27-A', 500); perform t.k_ship('S27-2', 'SO', 'S27-A', 500, 2);
  perform t.do(t.went('S27-1', k, 500)) from unnest('{PICKED,PACKED,DISPATCHED}'::text[]) k; perform t.do(t.went('S27-2', k, 500)) from unnest('{PICKED,PACKED}'::text[]) k;
  perform t.o_withdraw('SO', 'S27-A'); end $$;
do $$ begin perform t.do(t.went('S27-1', 'DELIVERED', 500)); end $$;
select t.ok('scenario 27', 'the proof of delivery of the line that left is taken', (select (l ->> 'gone')::numeric = 500 from jsonb_array_elements(public.fn_shipment_goods(t.id('S27-1')) -> 'lines') l), public.fn_shipment_goods(t.id('S27-1'))::text);
select t.refused('scenario 27', 'the line that did not leave stays', t.went('S27-2', 'DISPATCHED', 1), 'on hold: order S27-A line 2');
-- one line of 1,000 from the ERP: 400 left, then the ERP approves 600 only
reset role;
create temp table s27_keys as select * from t.erp_key; -- the key of the system that the other tests use
truncate t.erp_key;
set role authenticated;
select t.as_person('manager');
insert into t.erp_key select (public.fn_order_source_save('{"name": "ERP 27", "kinds": ["SO"]}')) ->> 'key';
reset role;
create function pg_temp.s27(rev int, kg numeric) returns jsonb language sql as $$ select t.erp(t.msg('S27-' || rev, 'S27-B', rev, jsonb_build_array(t.o_line(1, 'T-FG', kg)), '{"kind": "SO"}')) $$;
do $$ begin perform pg_temp.s27(1, 1000); perform t.erp_order('S27-B'); end $$;
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.k_ship('S27-3', 'SO', 'S27-B', 1000); perform t.do(t.went('S27-3', k, 400)) from unnest('{PICKED,PACKED,DISPATCHED}'::text[]) k; end $$;
reset role;
select t.ok('scenario 27', 'the ERP approves 600 of the 1,000 after 400 left', pg_temp.s27(2, 600) ->> 'ok' = 'true');
set role authenticated;
select t.as_person('manager');
select t.refused('scenario 27', 'nothing moves while the shipment holds more than is approved', t.went('S27-3', 'PICKED', 1), 'on hold: order S27-B line 1');
do $$ begin perform t.do(t.o_ship('S27-B', 'S27-3', 600)); perform t.do(t.went('S27-3', k, 200)) from unnest('{PICKED,PACKED,DISPATCHED}'::text[]) k; end $$;
select t.refused('scenario 27', 'with 600 on the shipment 200 more leave, and not one more', t.went('S27-3', 'PICKED', 1), 'Only 0 of this line');
reset role;
select t.ok('scenario 27', 'then the ERP approves 300, less than what left', pg_temp.s27(3, 300) ->> 'ok' = 'true');
set role authenticated;
select t.as_person('manager');
select t.ok('scenario 27', 'the 600 that left stay as they were, and the 300 too much are named', (select (l ->> 'gone')::numeric = 600 from jsonb_array_elements(public.fn_shipment_goods(t.id('S27-3')) -> 'lines') l) and t.holds('S27-3') = 'TOO_MUCH:1:300', t.holds('S27-3'));
reset role;
truncate t.erp_key;
insert into t.erp_key select * from s27_keys;
set role authenticated;
select t.as_person('manager');

-- ---------- 30: support of 5 %, at most 4,000 ----------
select t.as_person('platform');
do $$ begin perform t.do(t.programme('S30', '{"ceiling": 4000, "rates": [{"sector": "Flour", "hs_prefix": "11.01", "rate_pct": 5}]}')); end $$;
select t.as_person('manager');
do $$ begin perform t.k_order('SO', 'S30-SO', jsonb_build_array(t.o_line(1, 'T-FG', 100))); perform t.k_ship('S30-S', 'SO', 'S30-SO', 100);
  perform t.do(t.k_out('S30-X', 'S30-S', jsonb_build_array(t.k_line('T-FG', 100, '{"customs_value": 100000}')), jsonb_build_object('status', 'RELEASED', 'released_at', current_date, 'currency', 'EGP', 'fx_rate', 1))); end $$;
create function pg_temp.s30(less numeric, rule text) returns text language sql as $$ select t.rcv('claim', jsonb_build_object('module', 'EDF', 'claim_no', 'S30-C', 'programme', 'S30', 'lines', jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('declaration_line_id', t.dline('S30-X'), 'basis', 100000, 'rate_pct', 5, 'deduction', less, 'adjust_rule', rule))))) $$;
select t.refused('scenario 30', '5 % of 100,000 is 5,000, above the ceiling', pg_temp.s30(null, null), '4000');
create temp table s30_before as select t.home('money') as money, (select count(*) from cst.guarantee_move) as moves;
do $$ begin perform t.do(pg_temp.s30(1000, 'Ceiling of the programme')); end $$;
select t.ok('scenario 30', 'with the ceiling written down it is 4,000', (select l.amount = 4000 from cst.claim_line l join cst.claim c on c.id = l.claim_id where c.claim_no = 'S30-C'));
do $$ begin perform t.do(t.step('S30-C', 'REVIEW')); perform t.as_person('approver'); perform t.do(t.step('S30-C', 'APPROVE', '{"note": "Test"}')); perform t.as_person('manager'); end $$;
select t.allow(t.claim_id('S30-C'));
do $$ begin perform t.do(t.step('S30-C', 'SUBMIT', '{"reference": "R-30"}')); perform t.do(t.step('S30-C', 'DECIDE', '{"amount": 3000, "rejected": 1000, "reference": "D-30"}')); perform t.do(t.step('S30-C', 'RECEIVE', '{"amount": 1200, "reference": "B-30"}')); end $$;
select t.ok('scenario 30', '3,000 approved and 1,200 received: 1,800 are still to come', (t.claim('S30-C') ->> 'approved')::numeric - (t.claim('S30-C') ->> 'received')::numeric = 1800, t.claim('S30-C')::text);
do $$ begin perform t.do(t.step('S30-C', 'REVERSE', jsonb_build_object('note', 'wrong account', 'reverses_id', t.event('S30-C', 'RECEIVE')))); end $$;
select t.ok('scenario 30', 'the receipt taken back: 3,000 are to come again', (t.claim('S30-C') ->> 'approved')::numeric - (t.claim('S30-C') ->> 'received')::numeric = 3000);
select t.ok('scenario 30', 'no guarantee moved', (select moves from s30_before) = (select count(*) from cst.guarantee_move));

reset role;
update ops.order_control set from_day = current_date + 2 where tenant_id = t.id('NILE'); -- the older tests with two people declare goods without an order
