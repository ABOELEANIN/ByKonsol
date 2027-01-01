-- The rules for duty, tax, customs custody, recipe versions, invoice lines and orders, value by value. Written with the mutation
-- test (npm run test:mutation:db): each check here notices a mistake that no other test saw.

-- Which duty rate counts: the organization's own before the country's, by product, country and day, the last day included
set session_replication_role = replica; -- as in 01_world.sql: the owner of the public lists is not in the test database
insert into md.hsc (row_key, hsc_code, tenant_id) select '110311', '110311', tenant_id from md.hsc where row_key = '110100' on conflict do nothing;
set session_replication_role = origin;
delete from goods_services.duty_rate where hs_code in ('110100', '110311');
insert into goods_services.duty_rate (country_code, hs_code, duty_pct, effective_from, effective_to) values
  ('EG', '110100', 5, '2026-01-01', '2026-06-30'), ('EG', '110100', 10, '2026-07-01', null), ('AE', '110100', 20, '2026-01-01', null), ('EG', '110311', 30, '2026-01-01', null);
insert into goods_services.organization_duty_override (organization_uid, hs_code, duty_pct, reason, effective_from, effective_to) values
  (t.org('NILE'), '110100', 3, 'Free zone', '2026-03-01', '2026-03-31'), (t.org('NILE'), '110311', 1, 'Free zone', '2026-05-01', '2026-05-31'), (t.org('OTHER'), '110100', 2, 'Free zone', '2026-02-01', '2026-06-30');
select t.ok('duty', format('%s, %s, product %s on %s: %s %%', who, country, hs, day, coalesce(pct::text, 'no')), cst.fn_duty_pct(t.org(who), country, hs, day::date) is not distinct from pct, cst.fn_duty_pct(t.org(who), country, hs, day::date)::text)
from (values ('NILE', 'EG', '110100', '2025-12-31', null::numeric), ('NILE', 'EG', '110100', '2026-01-01', 5), ('NILE', 'EG', '110100', '2026-02-28', 5),
  ('NILE', 'EG', '110100', '2026-03-01', 3), ('NILE', 'EG', '110100', '2026-03-31', 3), ('NILE', 'EG', '110100', '2026-04-01', 5), ('NILE', 'EG', '110100', '2026-05-15', 5),
  ('NILE', 'EG', '110100', '2026-06-30', 5), ('NILE', 'EG', '110100', '2026-07-01', 10), ('NILE', 'AE', '110100', '2026-08-01', 20), ('NILE', 'EG', '110311', '2026-08-01', 30),
  ('DELTA', 'EG', '110100', '2026-03-15', 5), ('NILE', 'DE', '110100', '2026-08-01', null)) v (who, country, hs, day, pct);

-- The estimate of duty and VAT
select t.as_person('manager');
create function t.taxes(no text) returns text language sql stable as $$
  select string_agg(l.line_no || ' ' || x.tax_type || ' ' || round(x.base, 2) || ' ' || round(x.rate_pct, 1) || ' ' || round(x.amount, 2) || case when x.is_estimate then '' else ' real' end, ', ' order by l.line_no, x.tax_type)
  from cst.declaration d join cst.declaration_line l on l.declaration_id = d.id join cst.declaration_tax x on x.line_id = l.id where d.declaration_no = no $$;
do $$ begin execute t.declaration_sql('D-TAX', jsonb_build_object('lines', jsonb_build_array(
  jsonb_build_object('hs_code', '110100', 'description', 'Flour', 'quantity', 10, 'uom', 'KG', 'customs_value', 500),
  jsonb_build_object('hs_code', '110100', 'description', 'Flour', 'quantity', 10, 'uom', 'KG', 'customs_value', 300, 'preference', 'COMESA')))); end $$;
select t.keep('d_tax', id) from cst.declaration where declaration_no = 'D-TAX';
select t.ok('duty', 'duty on the value, VAT on value and duty, no duty with a trade agreement', t.taxes('D-TAX') = '1 DUTY 500.00 10.0 50.00, 1 VAT 550.00 14.0 77.00, 2 DUTY 300.00 0.0 0.00, 2 VAT 300.00 14.0 42.00', t.taxes('D-TAX'));
update cst.declaration_tax x set is_estimate = false, amount = 60 from cst.declaration_line l where l.id = x.line_id and l.declaration_id = t.id('d_tax') and l.line_no = 1;
update cst.declaration_line set customs_value = 1000 where declaration_id = t.id('d_tax');
select t.ok('duty', 'a new estimate answers for how many lines', cst.fn_estimate_taxes(t.id('d_tax'), 10) = 2);
select t.ok('duty', 'and leaves what customs really asked', t.taxes('D-TAX') = '1 DUTY 500.00 10.0 60.00 real, 1 VAT 550.00 14.0 60.00 real, 2 DUTY 1000.00 0.0 0.00, 2 VAT 1000.00 10.0 100.00', t.taxes('D-TAX'));
-- An export pays no import duty and its VAT rate is zero; an import is asked in the currency of customs
create function t.due(no text) returns text language sql stable as $$
  select string_agg(x ->> 'tax_type' || ' ' || coalesce(x ->> 'due', '?'), ', ' order by x ->> 'tax_type') from cst.declaration d cross join jsonb_array_elements(public.fn_cst_declaration_get(d.id) -> 'lines' -> 0 -> 'taxes') x where d.declaration_no = no $$;
do $$ declare v jsonb := jsonb_build_array(jsonb_build_object('hs_code', '110100', 'description', 'Flour', 'quantity', 10, 'uom', 'KG', 'customs_value', 500)); begin
  execute t.declaration_sql('D-FX', jsonb_build_object('currency', 'USD', 'fx_rate', 48.5, 'lines', v));
  execute t.declaration_sql('D-NOFX', jsonb_build_object('currency', 'USD', 'fx_rate', null, 'lines', v)); end $$;
select t.ok('duty', 'duty and VAT of an import in the currency of customs', t.due('D-FX') = 'DUTY 2425.00, VAT 3734.50', t.due('D-FX'));
select t.ok('duty', 'not known without an exchange rate', t.due('D-NOFX') = 'DUTY ?, VAT ?', t.due('D-NOFX'));
select t.ok('duty', 'and the list of declarations says the same', (select duty = 2425 and taxes_total = 6159.5 and tax_currency = 'EGP' from cst.v_declaration_list where declaration_no = 'D-FX') and (select duty is null from cst.v_declaration_list where declaration_no = 'D-NOFX'));
update cst.declaration_tax x set is_estimate = false from cst.declaration_line l join cst.declaration d on d.id = l.declaration_id where l.id = x.line_id and d.declaration_no = 'D-NOFX' and x.tax_type = 'DUTY';
alter table cst.declaration disable trigger user;
update cst.declaration set direction = 'EXPORT', regime = 'EXPORT' where declaration_no in ('D-FX', 'D-NOFX');
alter table cst.declaration enable trigger user;
select t.ok('duty', 'no line of an export is estimated', (select sum(cst.fn_estimate_taxes(id)) from cst.declaration where declaration_no in ('D-FX', 'D-NOFX')) = 0);
select t.ok('duty', 'and the older estimates of an export go', t.taxes('D-FX') is null, t.taxes('D-FX'));
select t.ok('duty', 'what customs really asked stays', t.taxes('D-NOFX') = '1 DUTY 500.00 10.0 50.00 real', t.taxes('D-NOFX'));
delete from cst.declaration where declaration_no in ('D-FX', 'D-NOFX');
select t.refused('duty', 'an estimate for a declaration that does not exist', format('select cst.fn_estimate_taxes(%L, 14)', gen_random_uuid()), 'Declaration not found');

-- Versions of a recipe
do $$ begin execute t.good_sql('R-BREAD'); execute t.good_sql('R-CAKE'); end $$;
create function t.recipe(item text, alt int, starts date, ends date default null) returns bigint language sql as $$
  select (public.fn_recipe_save(t.id('NILE'), jsonb_build_object('item_code', item, 'alternative', alt, 'effective_from', starts, 'effective_to', ends,
    'lines', jsonb_build_array(jsonb_build_object('component_code', 'M-FLOUR', 'qty', 1))))->>'recipe_id')::bigint $$;
create function t.recipe_do(id bigint, action text) returns text language sql stable as $$ select format('select public.fn_recipe_status(%L, %s, %L)', t.id('NILE'), id, action) $$;
create function t.recipes() returns text language sql stable security definer as $$
  select string_agg(format('%s/%s/%s %s %s', item_code, alternative, version, status, coalesce(effective_to::text, 'open')), ', ' order by item_code, alternative, version) from goods_services.recipe where item_code like 'R-%' $$;
create temp table rcp as select 'bread1' k, t.recipe('R-BREAD', 1, '2026-01-01') id;
insert into rcp values ('bread2', t.recipe('R-BREAD', 2, '2026-01-01')), ('bread3', t.recipe('R-BREAD', 3, '2026-01-01', '2026-02-10')), ('bread4', t.recipe('R-BREAD', 4, '2026-01-01', '2026-06-30')), ('cake', t.recipe('R-CAKE', 1, '2026-01-01'));
do $$ declare r record; begin for r in select id from rcp loop execute t.recipe_do(r.id, 'approve'); end loop; end $$;
insert into rcp values ('new1', t.recipe('R-BREAD', 1, '2026-03-01')), ('new3', t.recipe('R-BREAD', 3, '2026-03-01')), ('new4', t.recipe('R-BREAD', 4, '2026-06-30'));
do $$ declare r record; begin for r in select id from rcp where k like 'new%' loop execute t.recipe_do(r.id, 'APPROVE'); end loop; end $$;
select t.ok('recipes', 'a new version ends only the open version before it, the day before', t.recipes() = 'R-BREAD/1/1 APPROVED 2026-02-28, R-BREAD/1/2 APPROVED open, R-BREAD/2/1 APPROVED open, R-BREAD/3/1 APPROVED 2026-02-10, R-BREAD/3/2 APPROVED open, R-BREAD/4/1 APPROVED 2026-06-29, R-BREAD/4/2 APPROVED open, R-CAKE/1/1 APPROVED open', t.recipes());
insert into rcp values ('same', t.recipe('R-BREAD', 1, '2026-03-01')), ('older', t.recipe('R-CAKE', 1, '2025-01-01'));
select t.refused('recipes', 'two versions from the same day', t.recipe_do((select id from rcp where k = 'same'), 'APPROVE'), 'Another approved version');
select t.refused('recipes', 'a version from before the approved one', t.recipe_do((select id from rcp where k = 'older'), 'APPROVE'), 'Another approved version');
select t.refused('recipes', 'a draft is not retired', t.recipe_do((select id from rcp where k = 'same'), 'RETIRE'), 'Only an approved recipe');
select t.refused('recipes', 'an approved recipe is not deleted', t.recipe_do((select id from rcp where k = 'cake'), 'DELETE'), 'retire it instead');
select t.refused('recipes', 'a recipe that does not exist', t.recipe_do(999999999, 'APPROVE'), 'not found');
select t.ok('recipes', 'a draft is deleted', (public.fn_recipe_status(t.id('NILE'), (select id from rcp where k = 'same'), 'DELETE')->>'deleted')::boolean);
do $$ begin execute t.recipe_do((select id from rcp where k = 'cake'), 'RETIRE'); end $$;
select t.ok('recipes', 'one is deleted and one retired today, the others stay', t.recipes() = 'R-BREAD/1/1 APPROVED 2026-02-28, R-BREAD/1/2 APPROVED open, R-BREAD/2/1 APPROVED open, R-BREAD/3/1 APPROVED 2026-02-10, R-BREAD/3/2 APPROVED open, R-BREAD/4/1 APPROVED 2026-06-29, R-BREAD/4/2 APPROVED open, R-CAKE/1/1 RETIRED ' || current_date || ', R-CAKE/1/2 DRAFT open', t.recipes());

-- What an import brings into custody
create function t.custody_sql(no text, more jsonb) returns text language sql stable as $$
  select t.declaration_sql(no, jsonb_build_object('acid_no', '1234567890123456789', 'status', 'RELEASED', 'released_at', '2026-12-12', 'lines', jsonb_build_array(
    jsonb_build_object('item_code', 'M-FLOUR', 'hs_code', '110100', 'quantity', 10, 'uom', 'KG', 'customs_value', 500, 'origin_country', 'EG', 'preference', 'COMESA', 'preference_ref', 'C-1'),
    jsonb_build_object('item_code', 'M-FLOUR', 'hs_code', '110100', 'quantity', 20, 'uom', 'KG', 'customs_value', 100, 'origin_country', 'EG'),
    jsonb_build_object('item_code', 'M-FLOUR', 'hs_code', '110100', 'quantity', 30, 'uom', 'KG', 'customs_value', 0),
    jsonb_build_object('hs_code', '110100', 'description', 'Not a good of ours', 'quantity', 40, 'uom', 'KG', 'customs_value', 10))) || more) $$;
create function t.receive_as(no text, partner text default null) returns text language sql stable as $$
  select format('select public.fn_cmp_icd_receive(%L, %L, ''WH1'', %L)', t.id('NILE'), (select id from cst.declaration where declaration_no = no), partner) $$;
create function t.lots(no text) returns text language sql stable security definer as $$
  select string_agg(concat_ws(' ', lot_no, lot_source, round(qty), received_on, coalesce(partner_uid, '-'), origin_basis, coalesce(origin_document_ref, '-'), coalesce(round(invoice_value)::text, '-'),
    coalesce(invoice_currency, '-'), coalesce(round(fx_rate)::text, '-'), coalesce(fx_date::text, '-')), ', ' order by lot_no) from goods_services.lot where lot_no like no || '/%' $$;
do $$ begin
  execute t.custody_sql('D-C1', '{}'); execute t.custody_sql('D-C2', '{"fx_rate": ""}'); execute t.custody_sql('D-C3', '{"status": "LODGED"}');
  execute t.custody_sql('D-C4', '{"released_at": ""}'); execute t.custody_sql('D-C5', '{"decl_type": "ECD", "ucr_no": "2026000000000000019"}'); execute t.custody_sql('', '{"remark": "no number"}');
end $$;
update cst.declaration set assessed_at = '2026-12-10' where declaration_no = 'D-C1';
do $$ begin execute t.receive_as('D-C1', t.org('DELTA')); execute t.receive_as('D-C2'); end $$;
select t.ok('custody', 'each line of goods becomes a lot with its origin, value and rate', t.lots('D-C1') = replace('D-C1/1 RECEIPT 10 2026-12-12 DELTA CERTIFICATE C-1 500 USD 50 2026-12-10, D-C1/2 RECEIPT 20 2026-12-12 DELTA SUPPLIER_DECLARATION - 100 USD 50 2026-12-10, D-C1/3 RECEIPT 30 2026-12-12 DELTA UNKNOWN - - - - -', 'DELTA', t.org('DELTA')), t.lots('D-C1'));
select t.ok('custody', 'without a rate the lots have no value yet', t.lots('D-C2') = 'D-C2/1 OPENING 10 2026-12-12 - CERTIFICATE C-1 - - - -, D-C2/2 OPENING 20 2026-12-12 - SUPPLIER_DECLARATION - - - - -, D-C2/3 OPENING 30 2026-12-12 - UNKNOWN - - - - -', t.lots('D-C2'));
select t.refused('custody', 'a declaration that is not released', t.receive_as('D-C3'), 'must be released');
select t.refused('custody', 'or has no day of release', t.receive_as('D-C4'), 'must be released');
select t.refused('custody', 'an export declaration', t.receive_as('D-C5'), 'Only import declarations');
select t.refused('custody', 'a declaration without a number', format('select public.fn_cmp_icd_receive(%L, %L, ''WH1'')', t.id('NILE'), (select id from cst.declaration where remark = 'no number')), 'has no number');
select t.refused('custody', 'a declaration that does not exist', format('select public.fn_cmp_icd_receive(%L, %L, ''WH1'')', t.id('NILE'), gen_random_uuid()), 'not found');

-- Changing the lines of an invoice
create function t.lines(no text) returns text language sql stable security definer as $$
  select string_agg(concat_ws(' ', l.line_no, coalesce(l.item_code, '-'), coalesce(l.organization_uid, '-'), l.description, round(l.quantity), round(l.line_value)), ', ' order by l.line_no)
  from ops.commercial_invoice i join ops.commercial_invoice_line l on l.invoice_id = i.id where i.invoice_no = no $$;
create function t.line_id(no text, n int) returns uuid language sql stable as $$ select l.id from ops.commercial_invoice i join ops.commercial_invoice_line l on l.invoice_id = i.id where i.invoice_no = no and l.line_no = n $$;
do $$ declare l jsonb := '[{"item_code": "M-FLOUR", "description": "A", "quantity": 10, "unit_price": 3}, {"description": "B", "quantity": 5, "unit_price": 2, "line_value": 9}, {"description": "C", "quantity": 1, "unit_price": 4}]'; begin
  execute t.invoice_sql('L-1', jsonb_build_object('lines', l)); execute t.invoice_sql('L-2', jsonb_build_object('lines', l)); end $$;
select t.ok('invoices', 'lines are numbered, a good belongs to the organization, the value is given or counted', t.lines('L-1') = replace('1 M-FLOUR NILE A 10 30, 2 - - B 5 9, 3 - - C 1 4', 'NILE', t.org('NILE')), t.lines('L-1'));
do $$ begin execute t.invoice_sql('L-1', jsonb_build_object('id', (select id from ops.commercial_invoice where invoice_no = 'L-1'), 'lines', jsonb_build_array(
  jsonb_build_object('id', t.line_id('L-1', 3), 'item_code', 'M-FLOUR', 'description', 'C2', 'quantity', 6, 'unit_price', 4), jsonb_build_object('id', t.line_id('L-1', 1), 'description', 'A2', 'quantity', 2, 'unit_price', 8), jsonb_build_object('description', 'D', 'quantity', 7, 'unit_price', 1)))); end $$;
select t.ok('invoices', 'lines are changed, moved, removed and added', t.lines('L-1') = replace('1 M-FLOUR NILE C2 6 24, 2 - - A2 2 16, 3 - - D 7 7', 'NILE', t.org('NILE')), t.lines('L-1'));
select t.ok('invoices', 'another invoice keeps its lines', t.lines('L-2') = replace('1 M-FLOUR NILE A 10 30, 2 - - B 5 9, 3 - - C 1 4', 'NILE', t.org('NILE')), t.lines('L-2'));
select t.refused('invoices', 'the message names the line', t.invoice_sql('L-3', '{"lines": [{"quantity": 1}, {"quantity": ""}]}'), 'Line 2: enter the quantity');

-- Orders
create function t.order_with(more jsonb, lines jsonb default '[{"line_no": 1, "item_code": "X", "description_en": "X", "uom": "KG", "qty": 1, "unit_price": 1}]', kind text default 'PO') returns text language sql as $$
  select format('select public.fn_save_orders(%L, %L)', kind, jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('order_no', 'PO-R1', 'order_date', '2026-12-01', 'stakeholder_id', t.id('DELTA'), 'lines', lines) || more))) $$;
select t.refused('order rules', 'an unknown kind of order', t.order_with('{}', kind => 'XX'), 'Unknown order type');
select t.refused('order rules', 'cancelling an unknown kind of order', format('select public.fn_set_order_cancelled(''XX'', %L, true)', gen_random_uuid()), 'Unknown order type');
select t.refused('order rules', 'an empty list', 'select public.fn_save_orders(''PO'', ''[]'')', 'Nothing to save');
select t.refused('order rules', 'something that is not a list', 'select public.fn_save_orders(''PO'', ''{}'')', 'Nothing to save');
select t.refused('order rules', 'an order without the other organization', t.order_with('{"stakeholder_id": null}'), 'choose an external organization');
select t.refused('order rules', 'an other organization that is only a word', t.order_with('{"stakeholder_id": null, "stakeholder": "Delta"}'), 'choose an external organization');
select t.refused('order rules', 'the same line number twice', t.order_with('{}', '[{"line_no": 1, "item_code": "X", "description_en": "X", "uom": "KG", "qty": 1, "unit_price": 1}, {"line_no": 1, "item_code": "Y", "description_en": "Y", "uom": "KG", "qty": 1, "unit_price": 1}]'), 'used twice');
select t.refused('order rules', 'a line without a quantity', t.order_with('{}', '[{"line_no": 1, "item_code": "X", "description_en": "X", "uom": "KG", "unit_price": 1}]'), 'are required');
select t.refused('order rules', 'the message counts the orders of a file', format('select public.fn_save_orders(''PO'', %L)', jsonb_build_array(
  jsonb_build_object('order_no', 'PO-R3', 'order_date', '2026-12-01', 'stakeholder_id', t.id('DELTA'), 'lines', '[{"line_no": 1, "item_code": "X", "description_en": "X", "uom": "KG", "qty": 1, "unit_price": 1}]'::jsonb), '{}'::jsonb)), 'Order 2: the order number');
do $$ begin execute t.order_with('{"extra": {"color": "red"}}', '[{"line_no": 1, "item_code": "X", "description_en": "X", "uom": "KG", "qty": 1, "unit_price": 1, "extra": {"shelf": "A"}}]'); end $$;
select t.keep('po_r1', id) from public.purchase_orders where order_no = 'PO-R1';
select t.ok('order rules', 'an organization keeps its own columns', (select extra->>'color' = 'red' from public.purchase_orders where id = t.id('po_r1')) and (select extra->>'shelf' = 'A' from public.purchase_order_lines where order_id = t.id('po_r1')));
do $$ begin execute format('select public.fn_set_order_cancelled(''PO'', %L, true)', t.id('po_r1')); end $$;
select t.refused('order rules', 'a cancelled order is not changed', t.order_with(jsonb_build_object('id', t.id('po_r1'))), 'not found or cancelled');
select public.fn_order_entry_save('SOURCE', 'BOTH');
select t.refused('order rules', 'by hand, where orders come from a source', t.order_with('{"order_no": "PO-R2"}'), 'from a source only');
select public.fn_order_entry_save('BOTH', 'BOTH');
select t.ok('order rules', 'the Logistics Manager imports files, for the own organization only', public.fn_can_bulk_orders(null) and public.fn_can_bulk_orders(t.id('NILE')) and not public.fn_can_bulk_orders(t.id('DELTA')));
select t.as_person('purchaser');
select t.ok('order rules', 'the purchaser does not', not public.fn_can_bulk_orders(null) and not public.fn_can_bulk_orders(t.id('NILE')));
select t.ok('order rules', 'and changes purchase orders, not sales orders', public.fn_can_edit_orders('PO', null) and not public.fn_can_edit_orders('SO', null));
select t.as_person('nobody');
select t.ok('order rules', 'someone unknown gets a plain no', public.fn_can_bulk_orders(null) is false and public.fn_can_edit_orders('PO', null) is false);
