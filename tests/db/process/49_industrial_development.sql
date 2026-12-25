-- IDA: licences, registered products, capacity that is never counted twice, importation requirements with the use of approvals, local content (programme V6.0, sections 28 to 31).
set client_min_messages = warning;
insert into goods_services.goods_services (organization_uid, item_code, description, type_code, base_uom, status)
  select g.organization_uid, x.code, x.name, g.type_code, g.base_uom, 'DRAFT' from goods_services.goods_services g, (values ('J-FG', 'Finished good'), ('J-SEMI', 'Half-finished good'), ('J-RM', 'Raw material'), ('J-RM2', 'Second material'), ('J-PACK', 'Pack of ten')) x (code, name) where g.item_code = 'C-MAT' on conflict do nothing;
create function t.ida(fn text, p jsonb) returns text language sql stable as $$ select format('select public.fn_ida_%s(%L)', fn, p) $$;
create function t.lic(no text) returns uuid language sql stable security definer as $$ select id from cst.ida_licence where licence_no = no order by version desc limit 1 $$;
create function t.lic_sql(no text, more jsonb default '{}') returns text language sql stable as $$ select t.ida('licence_save', jsonb_build_object('kind', 'INDUSTRIAL_REGISTER', 'licence_no', no, 'issued_on', current_date - 300, 'valid_from', current_date - 300, 'valid_to', current_date + 20) || more) $$;
create function t.lic_step(no text, action text, note text default null) returns text language sql stable as $$ select t.ida('licence_step', jsonb_build_object('id', t.lic(no), 'action', action, 'note', note)) $$;
create function t.ida_file(about uuid, file text default 'paper.pdf') returns text language sql stable as $$ select format('insert into storage.objects (bucket_id, name, metadata) values (''documents'', %L, ''{"size": 12, "mimetype": "application/pdf"}'')', t.id('NILE') || '/papers/' || about || '/' || file) $$;
create function t.ida_paper(kind text, about uuid, file text default 'paper.pdf') returns text language sql stable as $$ select format('select public.fn_cst_paper_save(%L)', jsonb_build_object('about', kind, 'about_id', about, 'kind', 'DECISION', 'file_name', file, 'storage_path', t.id('NILE') || '/papers/' || about || '/' || file)) $$;
create function t.prod(no text) returns uuid language sql stable security definer as $$ select id from cst.ida_product where product_no = no $$;
create function t.pline(no text) returns uuid language sql stable security definer as $$ select id from cst.ida_line where line_no = no $$;
create function t.cap(kind text, product text, line text, qty numeric, more jsonb default '{}') returns text language sql stable as $$ select t.ida('capacity_save', jsonb_build_object('kind', kind, 'product_id', t.prod(product), 'line_id', t.pline(line), 'qty', qty, 'year', extract(year from current_date), 'evidence', 'REG-1') || more) $$;
create function t.year() returns integer language sql stable as $$ select extract(year from current_date)::integer $$;
create function t.on_line(product text) returns jsonb language sql as $$ select l from jsonb_array_elements(public.fn_ida_capacity(t.year()) -> 'lines') l where l ->> 'product_no' = product $$;
create function t.of_product(product text) returns jsonb language sql as $$ select l from jsonb_array_elements(public.fn_ida_capacity(t.year()) -> 'products') l where l ->> 'product_no' = product $$;
create function t.need(no text) returns uuid language sql stable security definer as $$ select id from cst.ida_need where need_no = no order by version desc limit 1 $$;
create function t.nl(no text, n integer default 1) returns cst.ida_need_line language sql stable security definer as $$ select l from cst.ida_need_line l where l.need_id = t.need(no) and l.line_no = n $$;
create function t.need_sql(no text, layer text, lines jsonb, more jsonb default '{}') returns text language sql stable as $$ select t.ida('need_save', jsonb_build_object('need_no', no, 'layer', layer, 'first_day', current_date - 100, 'last_day', current_date + 100, 'lines', lines) || more) $$;
create function t.need_step(no text, action text, more jsonb default '{}') returns text language sql stable as $$ select t.ida('need_step', jsonb_build_object('id', t.need(no), 'action', action) || more) $$;
create function t.nstate2(no text) returns text language sql stable security definer as $$ select status from cst.ida_need where id = t.need(no) $$;
create function t.take_sql(no text, qty numeric, ref text, more jsonb default '{}') returns text language sql stable as $$ select t.ida('take_save', jsonb_build_object('line_id', (t.nl(no)).id, 'qty', qty, 'reference', ref) || more) $$;
create function t.tk(ref text, at_stage text default null) returns uuid language sql stable security definer as $$ select id from cst.ida_take where reference = ref and (at_stage is null or stage = at_stage) order by created_at limit 1 $$;
create function t.take_step(ref text, action text, more jsonb default '{}', at_stage text default null) returns text language sql stable as $$ select t.ida('take_step', jsonb_build_object('id', t.tk(ref, at_stage), 'action', action) || more) $$;
create function t.free(no text) returns numeric language sql stable security definer as $$ select f.free from cst.fn_ida_free((t.nl(no)).id) f $$;
create function t.lc(no text) returns cst.ida_content language sql stable security definer as $$ select c from cst.ida_content c where c.content_no = no order by c.version desc limit 1 $$;
create function t.lc_sql(no text, layer text, method text, lines jsonb, more jsonb default '{}') returns text language sql stable as $$
  select t.ida('content_save', jsonb_build_object('content_no', no, 'layer', layer, 'method', method, 'item_code', 'J-FG', 'measure', 'LOCAL_CONTENT', 'purpose', 'PROCUREMENT', 'currency', 'EGP', 'lines', lines) || more) $$;
create function t.lc_step(no text, action text, note text default null) returns text language sql stable as $$ select t.ida('content_step', jsonb_build_object('id', (t.lc(no)).id, 'action', action, 'note', note)) $$;
insert into public.modules (code, name, direction, scope, family) values ('IDA', 'Industrial Development Authority', 'INBOUND', 'FOREIGN', 'COMPLIANCE') on conflict (code) do nothing;
set role authenticated;

select t.as_person('manager');
do $$ begin perform public.fn_module_save('IDA', false); end $$;
select t.refused('industrial development', 'nothing is written while the module is off', t.lic_sql('REG-1'), 'switched off');
do $$ begin perform public.fn_module_save('IDA', true); end $$;

-- licences and registers
select t.refused('wrong input', 'a licence without its number', t.lic_sql(''), 'number of the document');
select t.refused('wrong input', 'a licence of no kind', t.lic_sql('REG-1', '{"kind": null}'), 'kind of document');
select t.refused('wrong input', 'a licence of an unknown factory', t.lic_sql('REG-1', '{"site_code": "NONE"}'), 'Choose the factory');
reset role;
select t.breaks('save an industrial licence', 'manager', t.lic_sql('REG-1'), 'cst.ida_licence', '{cst.ida_licence}');
set role authenticated;
select t.refused('again', 'an industrial licence with the same number', t.lic_sql('REG-1'), 'already have a document');
do $$ begin perform t.do(t.lic_sql('REG-1', jsonb_build_object('id', t.lic('REG-1'), 'activity', 'Weaving'))); end $$;
select t.ok('works', 'a draft of an industrial licence is saved again', (select activity = 'Weaving' and version = 1 from cst.ida_licence where id = t.lic('REG-1')));
select t.refused('industrial development', 'a licence without its document does not count', t.lic_step('REG-1', 'APPROVE'), 'Add the document');
do $$ begin perform t.do(t.ida_file(t.lic('REG-1')) || ' returning 1'); perform t.do(t.ida_paper('IDA_LICENCE', t.lic('REG-1'))); end $$;
select t.refused('industrial development', 'the one who wrote a licence down does not approve it', t.lic_step('REG-1', 'APPROVE'), 'Another person');
select t.refused('wrong input', 'an amendment of a draft', t.lic_sql('REG-1', jsonb_build_object('previous_id', t.lic('REG-1'), 'change_kind', 'AMENDMENT')), 'that holds');
reset role;
select t.breaks('approve an industrial licence', 'approver', t.lic_step('REG-1', 'APPROVE'), 'cst.ida_licence', '{cst.ida_licence}');
set role authenticated;
select t.refused('again', 'approve an industrial licence twice', t.lic_step('REG-1', 'APPROVE'), 'not possible now');
select t.refused('industrial development', 'a licence that holds is not changed', t.lic_sql('REG-1', jsonb_build_object('id', t.lic('REG-1'))), 'no draft');
select t.refused('industrial development', 'the document of a licence that holds stays', format('select public.fn_cst_paper_remove(%s, ''x'')', (select id from cst.paper where about_id = t.lic('REG-1'))), 'stands on this document');
select t.ok('industrial development', 'the last day of a licence is told', (select count(*) = 1 from jsonb_array_elements(public.fn_ida_home() -> 'licences') l where l ->> 'licence_no' = 'REG-1' and l ->> 'status' = 'ACTIVE'));
select t.as_person('purchaser');
select t.refused('no right', 'an internal user saves an industrial licence', t.lic_sql('REG-9'), 'Only a manager');
select t.refused('no right', 'an internal user approves an industrial licence', t.lic_step('REG-1', 'END', 'x'), 'Only a manager');
select t.refused('no right', 'an internal user reads the page', 'select public.fn_ida_home()', 'for the Logistics Manager');
select t.as_person('manager');

-- inspections and letters
select t.refused('wrong input', 'an inspection without its result', t.ida('event_save', '{"kind": "INSPECTION"}'), 'said or found');
select t.refused('wrong input', 'an answer that is due before the letter', t.ida('event_save', jsonb_build_object('kind', 'LETTER_IN', 'result', 'x', 'next_on', current_date - 1)), 'before the event');
do $$ begin perform t.do(t.ida('event_save', jsonb_build_object('kind', 'INSPECTION', 'licence_id', t.lic('REG-1'), 'reference', 'INS-7', 'result', 'Send the energy plan', 'happened_on', current_date - 10, 'next_on', current_date + 3))); end $$;
reset role;
select t.ok('industrial development', 'last days: the licence and the answer that is due', (select count(*) = 2 from cst.fn_last_days(t.id('NILE')) d where d.kind = 'IDA_LICENCE' and d.what = 'REG-1' or d.kind = 'IDA_ANSWER' and d.what = 'INS-7'));
set role authenticated;
do $$ begin perform t.do(t.ida('event_save', jsonb_build_object('id', (select id from cst.ida_event where reference = 'INS-7')))); end $$;
select t.refused('again', 'close an inspection twice', t.ida('event_save', jsonb_build_object('id', (select id from cst.ida_event where reference = 'INS-7'))), 'nothing left');

-- registered products and the goods sold as them
select t.refused('wrong input', 'a registered product without a name', t.ida('product_save', '{"product_no": "P1", "uom": "KG"}'), 'number, name and unit');
select t.refused('wrong input', 'goods that hold no unit of the product', t.ida('product_save', '{"product_no": "P1", "name": "Fabric", "uom": "KG", "goods": [{"item_code": "J-FG", "units": 0}]}'), 'how many units');
reset role;
select t.breaks('save a registered product', 'manager', t.ida('product_save', jsonb_build_object('product_no', 'P1', 'name', 'Fabric', 'uom', 'KG', 'licence_id', t.lic('REG-1'), 'goods', '[{"item_code": "J-FG", "units": 1}, {"item_code": "J-PACK", "units": 10}]'::jsonb)), 'cst.ida_product_code', '{cst.ida_product,cst.ida_product_code}');
set role authenticated;
select t.refused('again', 'a registered product with the same number', t.ida('product_save', '{"product_no": "P1", "name": "Fabric", "uom": "KG"}'), 'there twice');
select t.refused('industrial development', 'the same goods never fill two registered products', t.ida('product_save', '{"product_no": "P2", "name": "Yarn", "uom": "KG", "goods": [{"item_code": "J-FG", "units": 1}]}'), 'already belongs to the registered product P1');
do $$ begin perform t.do(t.ida('product_save', '{"product_no": "P2", "name": "Yarn", "uom": "KG"}')); perform t.do(t.ida('line_save', '{"line_no": "L1", "name": "Line one"}')); perform t.do(t.ida('line_save', '{"line_no": "L2", "name": "Line two"}')); end $$;
select t.refused('again', 'a production line with the same number', t.ida('line_save', '{"line_no": "L1", "name": "Line one"}'), 'already have a production line');
select t.refused('wrong input', 'a production line without a name', t.ida('line_save', '{"line_no": "L3"}'), 'number and name');

-- capacity: a line that is shared is counted once
select t.refused('wrong input', 'a licensed capacity without its document', t.cap('LICENSED', 'P1', null, 900, '{"evidence": ""}'), 'document that states');
select t.refused('wrong input', 'the capacity of no line', t.cap('PRACTICAL', 'P1', null, 900), 'production line');
select t.refused('wrong input', 'a capacity of 0', t.cap('PRACTICAL', 'P1', 'L1', 0), 'more than 0');
reset role;
select t.breaks('save a capacity', 'manager', t.cap('PRACTICAL', 'P1', 'L1', 1000), 'cst.ida_capacity', '{cst.ida_capacity}');
set role authenticated;
do $$ begin perform t.do(t.cap('PRACTICAL', 'P1', 'L1', 1000)); perform t.do(t.cap('PRACTICAL', 'P2', 'L1', 500)); perform t.do(t.cap('PLANNED', 'P1', 'L1', 600)); perform t.do(t.cap('PLANNED', 'P2', 'L1', 100)); perform t.do(t.cap('LICENSED', 'P1', null, 900)); perform t.do(t.cap('REGISTERED', 'P1', null, 800)); end $$;
select t.ok('again', 'a capacity that is saved twice is there once', (select count(*) = 1 from cst.ida_capacity where kind = 'PRACTICAL' and product_id = t.prod('P1')));
select t.ok('industrial development', 'two products share a line: 60 % and 20 % make 80 %, and only the rest is free', (t.on_line('P1') ->> 'used_pct')::numeric = 80 and (t.on_line('P1') ->> 'available')::numeric = 200 and (t.on_line('P2') ->> 'available')::numeric = 100 and (t.on_line('P1') ->> 'shared')::boolean, t.on_line('P1')::text);
select t.ok('industrial development', 'the plan stays within what is licensed and registered', not (t.of_product('P1') ->> 'over')::boolean, t.of_product('P1')::text);
do $$ begin perform t.do(t.cap('PLANNED', 'P1', 'L1', 850)); end $$;
select t.ok('industrial development', 'a plan over the registered capacity is told', (t.of_product('P1') ->> 'over')::boolean and (t.on_line('P1') ->> 'available')::numeric = 0);
do $$ begin perform t.do(t.mo_sql('MO-J', '{"item_code": "J-PACK"}')); perform t.do(t.mv('MO-J', 'ISSUE', 50)); perform t.do(t.mo_step('MO-J', 'FINISH', jsonb_build_object('produced', 7, 'day', current_date))); end $$;
select t.ok('industrial development', '7 packs of ten are 70 units of the registered product', (t.of_product('P1') ->> 'actual')::numeric = 70, t.of_product('P1')::text);

-- what has to be imported: the loss is in the coefficient, once
do $$ begin
  perform t.do(t.figures('N-J', 'STANDARD', jsonb_build_array(t.line('J-RM', 1, 'NET', '[{"code": "CUTTING", "pct": 10}]'), t.line('J-SEMI', 2)), '{"item_code": "J-FG"}'));
  perform t.do(t.figures('N-JS', 'STANDARD', jsonb_build_array(t.line('J-RM', 0.5), t.line('J-RM2', 1)), '{"item_code": "J-SEMI"}'));
end $$;
select t.as_person('approver');
do $$ begin perform t.do(t.nstep('N-J', 'APPROVE')); perform t.do(t.nstep('N-JS', 'APPROVE')); end $$;
select t.as_person('manager');
select t.ok('industrial development', '1,000 products need 1,100 of the material and 1,000 more in the part that is made here', (select (l ->> 'gross')::numeric = 2100 and jsonb_array_length(l -> 'parts') = 2 from jsonb_array_elements(public.fn_ida_plan('{"plan": [{"item_code": "J-FG", "qty": 1000}, {"item_code": "J-PACK", "qty": 5}]}') -> 'lines') l where l ->> 'item_code' = 'J-RM'),
  public.fn_ida_plan('{"plan": [{"item_code": "J-FG", "qty": 1000}]}')::text);
select t.ok('industrial development', 'a product without figures is named, not guessed', public.fn_ida_plan('{"plan": [{"item_code": "J-FG", "qty": 1000}, {"item_code": "J-PACK", "qty": 5}]}') -> 'without' = '["J-PACK"]');
select t.refused('wrong input', 'a requirement without days', t.need_sql('R-1', 'INTERNAL', '[]', '{"last_day": ""}'), 'first and the last day');
select t.refused('wrong input', 'a requirement without a material', t.need_sql('R-1', 'INTERNAL', '[]'), 'at least one material');
select t.refused('wrong input', 'nothing has to be imported', t.need_sql('R-1', 'INTERNAL', '[{"item_code": "J-RM", "category": "RAW_MATERIAL", "gross": 10, "opening": 50}]'), 'nothing of J-RM');
select t.refused('wrong input', 'a material for no purpose', t.need_sql('R-1', 'INTERNAL', '[{"item_code": "J-RM", "gross": 10}]'), 'what the material is for');
reset role;
select t.breaks('save importation requirements', 'manager', t.need_sql('R-1', 'INTERNAL', '[{"item_code": "J-RM", "category": "RAW_MATERIAL", "gross": 2100, "closing": 300, "opening": 200, "incoming": 400, "local_qty": 100}, {"item_code": "J-RM2", "category": "COMPONENT", "gross": 2000, "local_qty": 500, "local_counted": true}]'), 'cst.ida_need_line', '{cst.ida_need,cst.ida_need_line}');
set role authenticated;
select t.ok('industrial development', '2,100 + 300 - 200 - 400 = 1,800 to buy, less 100 local = 1,700 to import', (t.nl('R-1')).net_procurement = 1800 and (t.nl('R-1')).net_import = 1700 and (t.nl('R-1')).qty = 1700);
select t.ok('industrial development', 'local supply that is already counted is not taken off again', (t.nl('R-1', 2)).net_import = 2000);
select t.refused('again', 'importation requirements with the same number', t.need_sql('R-1', 'INTERNAL', '[{"item_code": "J-RM", "category": "RAW_MATERIAL", "gross": 10}]'), 'already have figures');
select t.refused('industrial development', 'the one who prepared a requirement does not approve it', t.need_step('R-1', 'APPROVE'), 'Another person');
select t.as_person('approver');
do $$ begin perform t.do(t.need_step('R-1', 'APPROVE')); end $$;
select t.as_person('manager');
do $$ begin perform t.do(t.need_sql('S-1', 'SUBMITTED', '[{"item_code": "J-RM", "category": "RAW_MATERIAL", "qty": 1700}]', jsonb_build_object('source_id', t.need('R-1')))); end $$;
select t.refused('wrong input', 'a submission without the number of the application', t.need_step('S-1', 'SEND'), 'day of the application');
do $$ begin perform t.do(t.need_sql('S-1', 'SUBMITTED', '[{"item_code": "J-RM", "category": "RAW_MATERIAL", "qty": 1700}]', jsonb_build_object('id', t.need('S-1'), 'source_id', t.need('R-1'), 'application_no', 'A-7', 'submitted_on', current_date - 50))); perform t.do(t.need_step('S-1', 'SEND')); perform t.do(t.need_step('S-1', 'ACKNOWLEDGE', '{"reference": "ACK-7"}')); end $$;
select t.ok('industrial development', 'an acknowledgement is not an approval', t.nstate2('S-1') = 'ACKNOWLEDGED' and not exists (select 1 from cst.ida_need where layer = 'APPROVED'));
do $$ begin perform t.do(t.need_sql('AP-1', 'APPROVED', '[{"item_code": "J-RM", "category": "RAW_MATERIAL", "qty": 1000, "value": 50000, "currency": "usd"}]', jsonb_build_object('source_id', t.need('S-1'), 'document_no', 'DEC-7', 'document_on', current_date - 40))); end $$;
select t.as_person('approver');
select t.refused('industrial development', 'an approval without the document of the authority', t.need_step('AP-1', 'APPROVE'), 'Add the document');
do $$ begin perform t.do(t.ida_file(t.need('AP-1')) || ' returning 1'); perform t.do(t.ida_paper('IDA_NEED', t.need('AP-1'))); end $$;
reset role;
select t.breaks('approve importation requirements', 'approver', t.need_step('AP-1', 'APPROVE'), 'cst.ida_need', '{cst.ida_need}');
set role authenticated;
select t.refused('again', 'approve importation requirements twice', t.need_step('AP-1', 'APPROVE'), 'not possible now');
select t.ok('industrial development', 'the requirement, the submission and the approval keep their own quantities', (t.nl('R-1')).qty = 1700 and (t.nl('S-1')).qty = 1700 and (t.nl('AP-1')).qty = 1000 and t.nstate2('S-1') = 'ANSWERED');

-- the use of an approval: one quantity, one stage at a time
select t.as_person('purchaser');
select t.refused('no right', 'an internal user saves a capacity', t.cap('PRACTICAL', 'P1', 'L1', 1), 'Only a manager');
select t.refused('no right', 'an internal user saves a registered product', t.ida('product_save', '{"product_no": "P9", "name": "x", "uom": "KG"}'), 'Only a manager');
select t.refused('no right', 'an internal user saves importation requirements', t.need_sql('R-9', 'INTERNAL', '[]'), 'Only a manager');
select t.refused('no right', 'an internal user approves importation requirements', t.need_step('AP-1', 'WITHDRAW', '{"note": "x"}'), 'Only a manager');
select t.refused('no right', 'an internal user reserves from an approval', t.take_sql('AP-1', 1, 'PO-9'), 'Only a manager');
select t.refused('no right', 'an internal user moves a reservation', t.ida('take_step', '{"action": "SHIP"}'), 'Only a manager');
select t.refused('no right', 'an internal user saves local content', t.lc_sql('LC-9', 'CALCULATION', 'COMPONENTS', '[]'), 'Only a manager');
select t.refused('no right', 'an internal user approves local content', t.lc_step('LC-9', 'APPROVE'), 'Only a manager');
select t.as_person('manager');
select t.refused('industrial development', 'more than the approval holds', t.take_sql('AP-1', 1001, 'PO-1', '{"value": 10}'), 'Only 1000 of J-RM');
select t.refused('industrial development', 'more value than the approval holds', t.take_sql('AP-1', 10, 'PO-1', '{"value": 50001}'), 'Only 50000 USD');
select t.refused('wrong input', 'a reservation without its value', t.take_sql('AP-1', 10, 'PO-1'), 'has a limit in USD');
select t.refused('wrong input', 'a reservation without its reference', t.take_sql('AP-1', 10, '', '{"value": 1}'), 'purchase order');
select t.refused('wrong input', 'a reservation from a submission', t.take_sql('S-1', 10, 'PO-1'), 'that holds');
reset role;
select t.breaks('reserve from an import approval', 'manager', t.take_sql('AP-1', 600, 'PO-1', '{"value": 30000}'), 'cst.ida_take_move', '{cst.ida_take,cst.ida_take_move}');
set role authenticated;
select t.refused('again', 'reserve more than is left of an import approval', t.take_sql('AP-1', 600, 'PO-1', '{"value": 10}'), 'Only 400 of J-RM');
reset role;
select t.breaks('move a reservation on', 'manager', t.take_step('PO-1', 'SHIP', '{"qty": 400}'), 'cst.ida_take_move', '{cst.ida_take,cst.ida_take_move}');
set role authenticated;
select t.refused('again', 'ship a reservation twice', t.take_step('PO-1', 'SHIP', at_stage => 'SHIPPED'), 'not possible now');
select t.ok('industrial development', 'a part that is shipped leaves the rest reserved, and nothing is counted twice', (select sum(qty) filter (where stage = 'SHIPPED') = 400 and sum(qty) filter (where stage = 'RESERVED') = 200 and sum(value) = 30000 from cst.ida_take where reference = 'PO-1') and t.free('AP-1') = 400);
reset role;
insert into cst.declaration (tenant_id, country_code, direction, regime, declaration_no, currency, fx_rate, status) values (t.id('NILE'), 'EG', 'IMPORT', 'HOME_USE', 'ICD-J', 'USD', 1, 'DRAFT');
insert into cst.declaration_line (declaration_id, tenant_id, line_no, organization_uid, item_code, hs_code, quantity, uom, customs_value)
  select d.id, t.id('NILE'), 1, core.tenant_org(t.id('NILE')), 'J-RM', '110100', 300, g.base_uom, 100 from cst.declaration d join goods_services.goods_services g on g.organization_uid = core.tenant_org(t.id('NILE')) and g.item_code = 'J-RM' where d.declaration_no = 'ICD-J';
create table t.t_icd as select l.id from cst.declaration_line l join cst.declaration d on d.id = l.declaration_id where d.declaration_no = 'ICD-J';
grant select on t.t_icd to authenticated;
set role authenticated;
select t.refused('industrial development', 'a declaration line holds less than the quantity', t.take_step('PO-1', 'DECLARE', jsonb_build_object('declaration_line_id', (select id from t.t_icd)), 'SHIPPED'), 'uses an approval only once');
do $$ begin perform t.do(t.take_step('PO-1', 'DECLARE', jsonb_build_object('declaration_line_id', (select id from t.t_icd), 'qty', 250), 'SHIPPED')); end $$;
select t.refused('industrial development', 'the same import is never used on two approvals', t.take_step('PO-1', 'DECLARE', jsonb_build_object('declaration_line_id', (select id from t.t_icd), 'qty', 51), 'SHIPPED'), 'uses an approval only once');
select t.refused('industrial development', 'an approval is used only when customs released the goods', t.take_step('PO-1', 'USE', '{}', 'DECLARED'), 'not released');
reset role;
alter table cst.declaration disable trigger user;
alter table cst.declaration drop constraint declaration_link_when_lodged;
update cst.declaration set status = 'RELEASED', released_at = now() where declaration_no = 'ICD-J';
alter table cst.declaration enable trigger user;
set role authenticated;
do $$ begin perform t.do(t.take_step('PO-1', 'USE', '{}', 'DECLARED')); perform t.do(t.take_step('PO-1', 'RELEASE', '{"note": "order cancelled"}', 'RESERVED')); end $$;
select t.ok('industrial development', '1,000 less 250 used less 150 on their way leaves 600', t.free('AP-1') = 600, t.free('AP-1')::text);
select t.refused('industrial development', 'an approval in use is not withdrawn', t.need_step('AP-1', 'WITHDRAW', '{"note": "x"}'), 'in use');

-- local content: made abroad stays foreign, whoever sold it
select t.refused('industrial development', 'goods made abroad and bought here are not local', t.lc_sql('LC-1', 'CALCULATION', 'COMPONENTS', '[{"kind": "COMPONENT", "item_code": "J-RM", "value": 40, "supplier": "Shop in Cairo", "supplier_local": true, "made_in": "CN", "local_pct": 100, "evidence": "Invoice"}]'), 'Goods made abroad stay foreign');
select t.refused('industrial development', 'local without a proof is not local', t.lc_sql('LC-1', 'CALCULATION', 'COMPONENTS', '[{"kind": "COMPONENT", "item_code": "J-RM", "value": 40, "made_in": "EG", "local_pct": 100}]'), 'proves it');
select t.refused('wrong input', 'local content of nothing', t.lc_sql('LC-1', 'CALCULATION', 'COMPONENTS', '[]'), 'at least one component');
select t.refused('wrong input', 'a part left out without its reason', t.lc_sql('LC-1', 'CALCULATION', 'COMPONENTS', '[{"kind": "COMPONENT", "name": "x", "value": 1, "in_basis": false}]'), 'why it does not count');
reset role;
select t.breaks('save local content', 'manager', t.lc_sql('LC-1', 'CALCULATION', 'COMPONENTS', '[{"kind": "COMPONENT", "item_code": "J-RM", "value": 60, "made_in": "EG", "local_pct": 50, "evidence": "Letter 5"}, {"kind": "COMPONENT", "item_code": "J-RM2", "value": 40, "supplier_local": true, "made_in": "CN"}, {"kind": "MANUFACTURING", "name": "Sewing", "value": 50, "made_in": "EG", "local_pct": 100, "evidence": "Payroll"}]'), 'cst.ida_content_line', '{cst.ida_content,cst.ida_content_line}');
set role authenticated;
select t.refused('again', 'local content with the same number', t.lc_sql('LC-1', 'CALCULATION', 'COMPONENTS', '[{"kind": "COMPONENT", "name": "x", "value": 1}]'), 'already have figures');
select t.ok('industrial development', 'components: 30 local of 100 are 30 %', (t.lc('LC-1')).pct = 30, (t.lc('LC-1')).pct::text);
do $$ begin
  perform t.do(t.lc_sql('LC-2', 'CALCULATION', 'VALUE_LESS_FOREIGN', '[{"kind": "COMPONENT", "item_code": "J-RM", "value": 60, "made_in": "EG", "local_pct": 50, "evidence": "Letter 5"}, {"kind": "COMPONENT", "item_code": "J-RM2", "value": 40, "made_in": "CN"}]', '{"product_value": 200, "measure": "INDUSTRIAL_COMPONENT"}'));
  perform t.do(t.lc_sql('LC-3', 'CALCULATION', 'VALUE_ADDED', '[{"kind": "COMPONENT", "item_code": "J-RM", "value": 60, "made_in": "EG", "local_pct": 100, "evidence": "Letter 5"}, {"kind": "MANUFACTURING", "name": "Sewing", "value": 50, "made_in": "EG", "local_pct": 100, "evidence": "Payroll"}]', '{"basis_value": 125, "rule": "Test rule", "measure": "LOCAL_VALUE_ADDED"}'));
end $$;
select t.ok('industrial development', 'product value less foreign parts: (200 - 70) / 200 = 65 %', (t.lc('LC-2')).pct = 65, (t.lc('LC-2')).pct::text);
select t.ok('industrial development', 'value added: 50 of the basis 125 are 40 %, and a bought component adds none', (t.lc('LC-3')).pct = 40, (t.lc('LC-3')).pct::text);
select t.refused('wrong input', 'value added without the rule of its basis', t.lc_sql('LC-4', 'CALCULATION', 'VALUE_ADDED', '[]', '{"basis_value": 1}'), 'rule that defines');
select t.refused('industrial development', 'foreign parts worth more than the product', t.lc_sql('LC-4', 'CALCULATION', 'VALUE_LESS_FOREIGN', '[{"kind": "COMPONENT", "name": "x", "value": 300}]', '{"product_value": 200}'), 'worth more than the product');
reset role;
select t.breaks('approve local content', 'approver', t.lc_step('LC-1', 'APPROVE'), 'cst.ida_content', '{cst.ida_content}');
set role authenticated;
select t.refused('again', 'approve local content twice', t.lc_step('LC-1', 'APPROVE'), 'not possible now');
select t.as_person('manager');
do $$ begin perform t.do(t.lc_sql('LD-1', 'DECLARATION', 'COMPONENTS', '[{"kind": "COMPONENT", "item_code": "J-RM", "value": 60, "made_in": "EG", "local_pct": 50, "evidence": "Letter 5"}, {"kind": "COMPONENT", "item_code": "J-RM2", "value": 40, "made_in": "CN"}]', jsonb_build_object('source_id', (t.lc('LC-1')).id, 'rule', 'Test rule'))); end $$;
select t.as_person('approver');
do $$ begin perform t.do(t.lc_step('LD-1', 'APPROVE')); end $$;
select t.as_person('manager');
do $$ begin perform t.do(t.lc_sql('CE-1', 'CERTIFICATE', 'COMPONENTS', '[{"kind": "COMPONENT", "item_code": "J-RM", "value": 60, "made_in": "EG", "local_pct": 50, "evidence": "Letter 5"}, {"kind": "COMPONENT", "item_code": "J-RM2", "value": 40, "made_in": "CN"}]', jsonb_build_object('source_id', (t.lc('LD-1')).id, 'stated_pct', 28, 'document_no', 'CERT-1', 'document_on', current_date, 'valid_from', current_date))); end $$;
select t.as_person('approver');
select t.refused('industrial development', 'a certificate without its paper', t.lc_step('CE-1', 'APPROVE'), 'Add the document');
do $$ begin perform t.do(t.ida_file((t.lc('CE-1')).id) || ' returning 1'); perform t.do(t.ida_paper('IDA_CONTENT', (t.lc('CE-1')).id)); perform t.do(t.lc_step('CE-1', 'APPROVE')); end $$;
select t.ok('industrial development', 'what was worked out, declared and certified stays apart', (t.lc('LC-1')).pct = 30 and (t.lc('LD-1')).status = 'APPROVED' and (t.lc('CE-1')).pct = 30 and (t.lc('CE-1')).stated_pct = 28);
select t.ok('industrial development', 'the page reads everything', jsonb_array_length(public.fn_ida_home() -> 'contents') = 5 and jsonb_array_length(public.fn_ida_home() -> 'needs') = 3);
