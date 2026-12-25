-- ICA: the four layers of consumption figures, the arithmetic of losses and stages, the mass balance and the disagreements (programme V6.0, sections 32 to 38).
set client_min_messages = warning;
insert into goods_services.goods_services (organization_uid, item_code, description, type_code, base_uom, status)
  select g.organization_uid, x.code, x.name, g.type_code, g.base_uom, 'DRAFT' from goods_services.goods_services g, (values ('I-FG', 'Finished good'), ('I-SEMI', 'Half-finished good'), ('I-RM', 'Raw material'), ('I-RM2', 'Second material'), ('I-BY', 'By-product')) x (code, name) where g.item_code = 'C-MAT' on conflict do nothing;
create function t.ica(fn text, p jsonb) returns text language sql stable as $$ select format('select public.fn_ica_%s(%L)', fn, p) $$;
create function t.norm_id(no text) returns uuid language sql stable security definer as $$ select id from cst.norm where norm_no = no order by version desc limit 1 $$;
create function t.line(item text, qty numeric, basis text default 'NONE', losses jsonb default '[]', more jsonb default '{}') returns jsonb language sql immutable as $$ select jsonb_build_object('item_code', item, 'qty', qty, 'loss_basis', basis, 'losses', losses) || more $$;
create function t.figures(no text, layer text, lines jsonb, more jsonb default '{}') returns text language sql stable as $$
  select t.ica('norm_save', jsonb_build_object('norm_no', no, 'layer', layer, 'item_code', 'I-FG', 'valid_from', current_date - 200, 'lines', lines) || more) $$;
create function t.nstep(no text, action text, note text default null) returns text language sql stable as $$ select t.ica('norm_step', jsonb_build_object('id', t.norm_id(no), 'action', action, 'note', note)) $$;
create function t.nline(no text, n integer default 1) returns cst.norm_line language sql stable security definer as $$ select l from cst.norm_line l where l.norm_id = t.norm_id(no) and l.line_no = n $$;
create function t.nstate(no text) returns text language sql stable security definer as $$ select status from cst.norm where id = t.norm_id(no) $$;
create function t.doc(no text, kind text, file text default 'decision.pdf') returns text language sql stable as $$ select format('select public.fn_cst_paper_save(%L)', jsonb_build_object('about', 'NORM', 'about_id', t.norm_id(no), 'kind', kind, 'file_name', file, 'storage_path', t.id('NILE') || '/papers/' || t.norm_id(no) || '/' || file)) $$;
create function t.doc_send(no text, file text default 'decision.pdf') returns text language sql stable as $$ select format('insert into storage.objects (bucket_id, name, metadata) values (''documents'', %L, ''{"size": 12, "mimetype": "application/pdf"}'')', t.id('NILE') || '/papers/' || t.norm_id(no) || '/' || file) $$;
create function t.mo(no text) returns uuid language sql stable security definer as $$ select id from cst.making_order where order_no = no $$;
create function t.mo_sql(no text, more jsonb default '{}') returns text language sql stable as $$ select t.ica('order_save', jsonb_build_object('order_no', no, 'item_code', 'I-FG', 'planned', 1000, 'started_on', current_date - 50) || more) $$;
create function t.mv(no text, kind text, qty numeric, more jsonb default '{}') returns text language sql stable as $$ select t.ica('move_save', jsonb_build_object('order_id', t.mo(no), 'kind', kind, 'item_code', 'I-RM', 'qty', qty, 'moved_on', current_date - 45) || more) $$;
create function t.mo_step(no text, action text, more jsonb default '{}') returns text language sql stable as $$ select t.ica('order_step', jsonb_build_object('id', t.mo(no), 'action', action, 'day', current_date - 40) || more) $$;
create function t.compared(material text) returns jsonb language sql as $$ select c from jsonb_array_elements(public.fn_ica_compare(current_date - 60, current_date)) c where c ->> 'material' = material and c ->> 'item_code' = 'I-FG' $$;
create function t.mass(key text, by text default 'ORDER', first integer default 60, last integer default 0) returns jsonb language sql as $$ select c from jsonb_array_elements(public.fn_ica_balance(current_date - first, current_date - last, by)) c where c ->> 'key' = key and c ->> 'item_code' = 'I-RM' $$;
create function t.dispute(m text) returns jsonb language sql as $$ select d from jsonb_array_elements(public.fn_ica_home() -> 'disputes') d where d ->> 'material' is not distinct from m limit 1 $$;
create function t.dstep(m text, action text, more jsonb default '{}') returns text language sql as $$ select t.ica('dispute_save', jsonb_build_object('id', t.dispute(m) ->> 'id', 'action', action, 'reference', 'P-1') || more) $$;
create function t.semi() returns jsonb language sql as $$ select c from jsonb_array_elements(public.fn_ica_compare(current_date - 60, current_date)) c where c ->> 'material' = 'C-MAT' and c ->> 'item_code' = 'I-SEMI' $$;
insert into public.modules (code, name, direction, scope, family) values ('ICA', 'Industrial Control Authority', 'INBOUND', 'FOREIGN', 'COMPLIANCE') on conflict (code) do nothing;
set role authenticated;

-- the module
select t.as_person('manager');
do $$ begin perform public.fn_module_save('ICA', false); end $$;
select t.refused('industrial control', 'nothing is written while the module is off', t.figures('N-1', 'STANDARD', jsonb_build_array(t.line('I-RM', 1))), 'switched off');
do $$ begin perform public.fn_module_save('ICA', true); end $$;

-- the arithmetic, with the numbers of the programme
reset role;
select t.ok('industrial control', '1,000 kg net and 5 % of the net quantity make 1,050 kg', (cst.fn_norm_amounts(1000, 'NET', 5, 100)).gross = 1050);
select t.ok('industrial control', '1,000 kg net and 5 % of the gross quantity make 1,052.631579 kg', round((cst.fn_norm_amounts(1000, 'GROSS', 5, 100)).gross, 6) = 1052.631579);
select t.ok('industrial control', 'stages of 95 % and 90 % yield 85.5 %, not 85 %', cst.fn_stage_yield('[{"name": "One", "yield_pct": 95}, {"name": "Two", "yield_pct": 90}]') = 85.5);
select t.ok('industrial control', 'a coefficient that holds the loss gets no loss on top', (cst.fn_norm_amounts(1.075, 'INCLUDED', 5, 100)).gross = 1.075);
set role authenticated;

-- the standard of the organization
select t.refused('wrong input', 'figures without a material', t.figures('N-1', 'STANDARD', '[]'), 'at least one material');
select t.refused('wrong input', 'figures of an unknown layer', t.figures('N-1', 'OTHER', jsonb_build_array(t.line('I-RM', 1))), 'whose figures');
select t.refused('wrong input', 'figures of an unknown product', t.figures('N-1', 'STANDARD', jsonb_build_array(t.line('I-RM', 1)), '{"item_code": "NONE"}'), 'Choose the product');
select t.refused('wrong input', 'figures of an unknown factory', t.figures('N-1', 'STANDARD', jsonb_build_array(t.line('I-RM', 1)), '{"site_code": "NONE"}'), 'Choose the factory');
select t.refused('wrong input', 'a material that is not there', t.figures('N-1', 'STANDARD', jsonb_build_array(t.line('NONE', 1))), 'Line 1: choose the material');
select t.refused('wrong input', 'a quantity of 0', t.figures('N-1', 'STANDARD', jsonb_build_array(t.line('I-RM', 0))), 'Line 1: the quantity');
select t.refused('wrong input', 'an unknown kind of loss', t.figures('N-1', 'STANDARD', jsonb_build_array(t.line('I-RM', 1, 'NET', '[{"code": "MAGIC", "pct": 1}]'))), 'choose the kind of loss');
select t.refused('wrong input', 'a loss without its percentage', t.figures('N-1', 'STANDARD', jsonb_build_array(t.line('I-RM', 1, 'NET', '[{"code": "CUTTING"}]'))), 'percentage of the loss');
select t.refused('wrong input', 'one kind of loss twice', t.figures('N-1', 'STANDARD', jsonb_build_array(t.line('I-RM', 1, 'NET', '[{"code": "CUTTING", "pct": 1}, {"code": "CUTTING", "pct": 2}]'))), 'there twice');
select t.refused('wrong input', 'a loss that is a share of nothing', t.figures('N-1', 'STANDARD', jsonb_build_array(t.line('I-RM', 1, 'NONE', '[{"code": "CUTTING", "pct": 1}]'))), 'taken of');
select t.refused('wrong input', 'losses of 100 percent', t.figures('N-1', 'STANDARD', jsonb_build_array(t.line('I-RM', 1, 'GROSS', '[{"code": "CUTTING", "pct": 100}]'))), 'below 100');
select t.refused('wrong input', 'more loss than the stages lose', t.figures('N-1', 'STANDARD', jsonb_build_array(t.line('I-RM', 1, 'YIELD', '[{"code": "CUTTING", "pct": 20}]')), '{"stages": [{"name": "One", "yield_pct": 90}]}'), 'than the stages lose');
select t.refused('wrong input', 'a stage without a yield', t.figures('N-1', 'STANDARD', jsonb_build_array(t.line('I-RM', 1)), '{"stages": [{"name": "One"}]}'), 'Each stage');
select t.refused('wrong input', 'a batch without its size', t.figures('N-1', 'STANDARD', jsonb_build_array(t.line('I-RM', 1, more => '{"method": "PER_BATCH"}'))), 'one batch makes');
select t.refused('industrial control', 'a product made of itself', t.figures('N-1', 'STANDARD', jsonb_build_array(t.line('I-FG', 1))), 'not made of itself');
do $$ begin perform t.do(t.figures('N-SEMI', 'STANDARD', jsonb_build_array(t.line('I-RM2', 2)), '{"item_code": "I-SEMI"}')); end $$;
do $$ begin perform t.do(t.figures('N-X', 'STANDARD', jsonb_build_array(t.line('I-SEMI', 1)))); end $$;
select t.refused('industrial control', 'nor by way of a part', t.figures('N-Y', 'STANDARD', jsonb_build_array(t.line('I-FG', 1)), '{"item_code": "I-SEMI"}'), 'not made of itself');
do $$ begin perform t.do(t.nstep('N-X', 'WITHDRAW', 'only a trial')); end $$;
-- 1 net + 5 % cutting + 3 % evaporation of the net quantity: 1.08; a fixed 10 for the set-up; 4 for each batch of 300
reset role;
create table t.t_std as select jsonb_build_array(t.line('I-RM', 1, 'NET', '[{"code": "CUTTING", "pct": 5}, {"code": "EVAPORATION", "pct": 3}]'), t.line('I-RM2', 10, more => '{"method": "FIXED"}'), t.line('C-LOC', 4, more => '{"method": "PER_BATCH", "batch_qty": 300}')) as lines;
grant select on t.t_std to authenticated;
select t.breaks('save consumption figures', 'manager', t.figures('N-1', 'STANDARD', (select lines from t.t_std)), 'cst.norm_line', '{cst.norm,cst.norm_line}');
set role authenticated;
select t.refused('again', 'consumption figures with the same number', t.figures('N-1', 'STANDARD', (select lines from t.t_std)), 'already have figures');
select t.ok('industrial control', 'losses of one line are added: 1 net is 1.08 gross', (t.nline('N-1')).gross_qty = 1.08 and (t.nline('N-1')).loss_pct = 8);
do $$ begin perform t.do(t.figures('N-1', 'STANDARD', (select lines from t.t_std), jsonb_build_object('id', t.norm_id('N-1'), 'note', 'checked'))); end $$;
select t.ok('works', 'a draft of consumption figures is saved again', (select count(*) from cst.norm_line where norm_id = t.norm_id('N-1')) = 3);
select t.refused('industrial control', 'whoever prepared the standard does not approve it', t.nstep('N-1', 'APPROVE'), 'Another person');
select t.refused('industrial control', 'a standard is not sent', t.nstep('N-1', 'SEND'), 'not possible now');
select t.refused('industrial control', 'a submission made from a draft', t.figures('S-1', 'SUBMITTED', jsonb_build_array(t.line('I-RM', 1)), jsonb_build_object('source_id', t.norm_id('N-1'))), 'approved figures');
do $$ begin perform public.fn_rcv_setting_save(false); perform t.do(t.nstep('N-1', 'APPROVE')); end $$;
select t.refused('industrial control', 'approved figures change', t.figures('N-1', 'STANDARD', (select lines from t.t_std), jsonb_build_object('id', t.norm_id('N-1'))), 'new version');
reset role;
select t.refused('industrial control', 'approved figures change past the page', format('update cst.norm_line set net_qty = 2 where norm_id = %L', t.norm_id('N-1')), 'new version');
select t.refused('industrial control', 'nor their head', format('update cst.norm set basis_qty = 2 where id = %L', t.norm_id('N-1')), 'new version');
select t.refused('industrial control', 'figures are never deleted', format('delete from cst.norm where id = %L', t.norm_id('N-1')), 'never deleted');
set role authenticated;

-- what was submitted, and what the authority answered
do $$ begin perform t.do(t.figures('S-1', 'SUBMITTED', jsonb_build_array(t.line('I-RM', 1, 'NET', '[{"code": "CUTTING", "pct": 6}, {"code": "EVAPORATION", "pct": 4}]'), t.line('I-RM2', 10, more => '{"method": "FIXED"}')), jsonb_build_object('source_id', t.norm_id('N-1')))); end $$;
select t.refused('industrial control', 'a submission without its number', t.nstep('S-1', 'SEND'), 'number and the day');
do $$ begin perform t.do(t.figures('S-1', 'SUBMITTED', jsonb_build_array(t.line('I-RM', 1, 'NET', '[{"code": "CUTTING", "pct": 6}, {"code": "EVAPORATION", "pct": 4}]'), t.line('I-RM2', 10, more => '{"method": "FIXED"}')),
  jsonb_build_object('id', t.norm_id('S-1'), 'source_id', t.norm_id('N-1'), 'application_no', 'APP-7', 'submitted_on', current_date - 150))); end $$;
do $$ begin perform t.do(t.nstep('S-1', 'SEND')); end $$;
select t.refused('industrial control', 'an answer to a submission of another product', t.figures('A-1', 'ACCEPTED', jsonb_build_array(t.line('I-RM2', 1)), jsonb_build_object('source_id', t.norm_id('S-1'), 'item_code', 'I-SEMI')), 'another product');
-- accepted: 2 % cutting, 3 % trimming (never asked for), no evaporation: 1.05
do $$ begin perform t.do(t.figures('A-1', 'ACCEPTED', jsonb_build_array(t.line('I-RM', 1, 'NET', '[{"code": "CUTTING", "pct": 2}, {"code": "TRIMMING", "pct": 3}]'), t.line('I-RM2', 10, more => '{"method": "FIXED"}')), jsonb_build_object('source_id', t.norm_id('S-1')))); end $$;
select t.refused('industrial control', 'accepted figures without the number of the document', t.nstep('A-1', 'APPROVE'), 'number and the day of the document');
do $$ begin perform t.do(t.figures('A-1', 'ACCEPTED', jsonb_build_array(t.line('I-RM', 1, 'NET', '[{"code": "CUTTING", "pct": 2}, {"code": "TRIMMING", "pct": 3}]'), t.line('I-RM2', 10, more => '{"method": "FIXED"}')),
  jsonb_build_object('id', t.norm_id('A-1'), 'source_id', t.norm_id('S-1'), 'document_no', 'ICA-55', 'document_on', current_date - 120))); end $$;
select t.refused('industrial control', 'accepted figures without the document itself', t.nstep('A-1', 'APPROVE'), 'Add the document of the authority');
select t.refused('industrial control', 'a paper that never arrived', t.doc('A-1', 'DECISION'), 'did not arrive');
do $$ begin perform t.do(t.doc_send('A-1') || ' returning 1'); end $$;
select t.refused('industrial control', 'a paper in the folder of another record', replace(t.doc('A-1', 'DECISION'), '/papers/', '/claims/'), 'folder of this record');
select t.refused('industrial control', 'a paper of an unknown kind', t.doc('A-1', 'POEM'), 'kind of paper');
select t.refused('industrial control', 'a paper of nothing', replace(t.doc('A-1', 'DECISION'), '"NORM"', '"MOON"'), 'was not found');
select t.refused('industrial control', 'a paper without a name', replace(t.doc('A-1', 'DECISION'), '"file_name": "decision.pdf"', '"file_name": " "'), 'has no name');
reset role;
select t.breaks('add a paper of the authority', 'manager', t.doc('A-1', 'DECISION'), 'cst.paper', '{cst.paper}');
set role authenticated;
select t.refused('again', 'a paper of the authority twice', t.doc('A-1', 'DECISION'), 'already with the record');
do $$ begin perform t.do(t.nstep('A-1', 'APPROVE')); end $$;
select t.ok('industrial control', 'the document of the authority makes the figures accepted and answers the submission', t.nstate('A-1') = 'APPROVED' and t.nstate('S-1') = 'ANSWERED');
select t.ok('industrial control', 'the standard of the organization stays as it was', (t.nline('N-1')).gross_qty = 1.08 and (t.nline('S-1')).gross_qty = 1.10 and (t.nline('A-1')).gross_qty = 1.05);
select t.refused('industrial control', 'the document leaves the accepted figures', format('select public.fn_cst_paper_remove(%s, ''wrong'')', (select max(id) from cst.paper)), 'stand on this document');
select t.refused('wrong input', 'a paper taken out without a reason', format('select public.fn_cst_paper_remove(%s, '' '')', (select max(id) from cst.paper)), 'Enter the reason');
do $$ begin perform t.do(t.doc_send('A-1', 'study.pdf') || ' returning 1'); perform t.do(t.doc('A-1', 'STUDY', 'study.pdf')); perform public.fn_cst_paper_remove((select max(id) from cst.paper), 'wrong file'); end $$;
select t.refused('again', 'take a paper of the authority out twice', format('select public.fn_cst_paper_remove(%s, ''again'')', (select max(id) from cst.paper)), 'not with the record any more');
select t.refused('industrial control', 'figures checked without saying how', t.nstep('A-1', 'VERIFY'), 'Enter the reason');
do $$ begin perform t.do(t.nstep('A-1', 'VERIFY', 'Compared with the paper')); end $$;
select t.refused('again', 'accepted figures checked twice', t.nstep('A-1', 'VERIFY', 'x'), 'not possible now');

-- one disagreement for one material, with every way in which it differs
select t.ok('industrial control', 'the difference opens one disagreement with all its measures', t.dispute('I-RM') -> 'kinds' @> '["LOWER_CONSUMPTION", "DIFFERENT_YIELD", "DIFFERENT_LOSS", "REFUSED_LOSS_KIND", "RECLASSIFIED"]' and jsonb_array_length(public.fn_ica_home() -> 'disputes') = 1, (public.fn_ica_home() -> 'disputes')::text);
select t.refused('wrong input', 'an objection without its paper', t.dstep('I-RM', 'OBJECT', '{"reference": ""}'), 'number of the paper');
select t.refused('industrial control', 'an appeal before an objection', t.dstep('I-RM', 'APPEAL'), 'not possible now');
select t.refused('wrong input', 'an impact without its currency', t.dstep('I-RM', 'OBJECT', '{"impact": 500, "currency": ""}'), 'with its currency');
reset role;
select t.breaks('object to the authority', 'manager', (select t.ica('dispute_save', jsonb_build_object('id', id, 'action', 'OBJECT', 'reference', 'OBJ-1', 'impact', 500, 'currency', 'egp', 'position', 'We cut on old machines')) from cst.norm_dispute limit 1), 'cst.norm_dispute', '{cst.norm_dispute,cst.norm_dispute_event}');
set role authenticated;
select t.refused('again', 'the same objection twice', t.dstep('I-RM', 'OBJECT'), 'not possible now');
do $$ begin perform t.do(t.dstep('I-RM', 'APPEAL')); perform t.do(t.dstep('I-RM', 'RESUBMIT')); perform t.do(t.dstep('I-RM', 'REVISE')); perform t.do(t.dstep('I-RM', 'CLOSE', '{"note": "settled"}')); end $$;
select t.refused('wrong input', 'a disagreement opened again without a reason', t.dstep('I-RM', 'REOPEN'), 'Enter the reason');
do $$ begin perform t.do(t.dstep('I-RM', 'REOPEN', '{"note": "new paper"}')); end $$;
select t.ok('works', 'a disagreement keeps its steps, its position and its impact', jsonb_array_length(t.dispute('I-RM') -> 'events') = 6 and t.dispute('I-RM') ->> 'status' = 'OPEN' and (t.dispute('I-RM') ->> 'impact')::numeric = 500 and t.dispute('I-RM') ->> 'currency' = 'EGP', t.dispute('I-RM')::text);

-- what the factory did: 1,000 made of 1,090; cutting 60, evaporation 28
select t.refused('wrong input', 'an order for nothing', t.mo_sql('MO-1', '{"planned": 0}'), 'more than 0');
select t.refused('wrong input', 'an order for an unknown product', t.mo_sql('MO-1', '{"item_code": "NONE"}'), 'Choose the product');
select t.refused('wrong input', 'an order in an unknown factory', t.mo_sql('MO-1', '{"site_code": "NONE"}'), 'Choose the factory');
reset role;
select t.breaks('save a production order', 'manager', t.mo_sql('MO-1', '{"batch_no": "B-9"}'), 'cst.making_order', '{cst.making_order}');
set role authenticated;
select t.refused('again', 'a production order with the same number', t.mo_sql('MO-1'), 'already have an order');
do $$ begin perform t.do(t.mo_sql('MO-1', jsonb_build_object('id', t.mo('MO-1'), 'batch_no', 'B-9', 'planned', 1000))); end $$;
select t.refused('wrong input', 'a movement of an unknown kind', t.mv('MO-1', 'JUMP', 1), 'what happened');
select t.refused('wrong input', 'a movement of 0', t.mv('MO-1', 'ISSUE', 0), 'more than 0');
select t.refused('wrong input', 'a movement of unknown goods', t.mv('MO-1', 'ISSUE', 1, '{"item_code": "NONE"}'), 'Choose the goods');
select t.refused('wrong input', 'a movement of no order', t.mv('NONE', 'ISSUE', 1), 'Order not found');
select t.refused('wrong input', 'a movement before the order', t.mv('MO-1', 'ISSUE', 1, jsonb_build_object('moved_on', current_date - 51)), 'starts on');
select t.refused('wrong input', 'a lot that is not there', t.mv('MO-1', 'ISSUE', 1, '{"lot_no": "NONE"}'), 'was not found');
select t.refused('industrial control', 'a product goes into itself', t.mv('MO-1', 'ISSUE', 1, '{"item_code": "I-FG"}'), 'not made of itself');
select t.refused('industrial control', 'an order without material is not finished', t.mo_step('MO-1', 'FINISH', '{"produced": 1}'), 'No material');
reset role;
select t.breaks('put material into work', 'manager', t.mv('MO-1', 'ISSUE', 1100), 'cst.making_move', '{cst.making_move}');
set role authenticated;
select t.refused('industrial control', 'more comes out than is in work', t.mv('MO-1', 'RETURN', 1101), 'Only 1100');
select t.refused('wrong input', 'scrap without its kind', t.mv('MO-1', 'SCRAP', 1), 'kind of loss');
select t.refused('industrial control', 'rework is no scrap', t.mv('MO-1', 'SCRAP', 1, '{"loss_code": "REWORK"}'), 'Rework stays in work');
select t.refused('wrong input', 'a by-product without its goods', t.mv('MO-1', 'BY_PRODUCT', 1), 'Choose the by-product');
do $$ begin
  perform t.do(t.mv('MO-1', 'RETURN', 10)); perform t.do(t.mv('MO-1', 'REWORK', 30, '{"loss_code": "REWORK"}')); perform t.do(t.mv('MO-1', 'SCRAP', 60, '{"loss_code": "CUTTING"}'));
  perform t.do(t.mv('MO-1', 'LOSS', 28, '{"loss_code": "EVAPORATION"}')); perform t.do(t.mv('MO-1', 'BY_PRODUCT', 5, '{"output_code": "I-BY"}')); perform t.do(t.mv('MO-1', 'ISSUE', 10, '{"item_code": "I-RM2"}'));
end $$;
select t.refused('industrial control', 'an order with movements is not cancelled', t.mo_step('MO-1', 'CANCEL', '{"note": "x"}'), 'movements of this order back');
select t.refused('industrial control', 'an order with movements keeps its product', t.mo_sql('MO-1', jsonb_build_object('id', t.mo('MO-1'), 'item_code', 'I-SEMI')), 'its product stays');
select t.refused('wrong input', 'an order that ends before its last movement', t.mo_step('MO-1', 'FINISH', jsonb_build_object('produced', 1000, 'day', current_date - 46)), 'last movement was on');
select t.refused('wrong input', 'an order finished without a quantity', t.mo_step('MO-1', 'FINISH'), 'how much was made');
select t.ok('industrial control', 'while the order is open, what is left is still in work', (t.mass('MO-1') ->> 'closing')::numeric = 997 and (t.mass('MO-1') ->> 'unexplained')::numeric = 0, t.mass('MO-1')::text);
reset role;
select t.breaks('finish a production order', 'manager', t.mo_step('MO-1', 'FINISH', '{"produced": 990}'), 'cst.making_order', '{cst.making_order}');
set role authenticated;
select t.refused('again', 'finish a production order twice', t.mo_step('MO-1', 'FINISH', '{"produced": 990}'), 'not possible now');
select t.refused('industrial control', 'a finished order takes no movement', t.mv('MO-1', 'ISSUE', 1), 'open order');

-- the mass balance: 1,100 in, 10 back, 990 in the product, 60 scrap, 28 loss, 5 by-product, 7 not explained. Rework is not counted.
select t.ok('industrial control', 'the mass balance closes and names what is not explained', (t.mass('MO-1') ->> 'issued')::numeric = 1100 and (t.mass('MO-1') ->> 'returned')::numeric = 10 and (t.mass('MO-1') ->> 'content')::numeric = 990 and (t.mass('MO-1') ->> 'scrap')::numeric = 60
  and (t.mass('MO-1') ->> 'loss')::numeric = 28 and (t.mass('MO-1') ->> 'by_product')::numeric = 5 and (t.mass('MO-1') ->> 'unexplained')::numeric = 7, t.mass('MO-1')::text);
select t.ok('industrial control', 'the balance is grouped by batch and by month too', t.mass('B-9', 'BATCH') is not null and t.mass(to_char(current_date - 40, 'YYYY-MM'), 'MONTH') is not null);
select t.ok('industrial control', 'work that began before the period is its opening', (t.mass('MO-1', 'ORDER', 42) ->> 'opening')::numeric = 997 and (t.mass('MO-1', 'ORDER', 42) ->> 'issued')::numeric = 0 and (t.mass('MO-1', 'ORDER', 42) ->> 'unexplained')::numeric = 7, t.mass('MO-1', 'ORDER', 42)::text);
select t.ok('industrial control', 'and what is in work at its end is its closing', (t.mass('MO-1', 'ORDER', 60, 43) ->> 'closing')::numeric = 997, t.mass('MO-1', 'ORDER', 60, 43)::text);
select t.refused('wrong input', 'a balance grouped by nothing', 'select public.fn_ica_balance(current_date - 9, current_date, ''MOON'')', 'how the balance');
select t.refused('wrong input', 'a balance that ends before it begins', 'select public.fn_ica_balance(current_date, current_date - 9)', 'first and the last day');
select t.refused('wrong input', 'a comparison without days', 'select public.fn_ica_compare(null, current_date)', 'first and the last day');

-- the variances, for 990 units: standard 1,069.2, submitted 1,089, accepted 1,039.5, really 1,090
select t.ok('industrial control', 'four layers stand beside each other', (t.compared('I-RM') ->> 'standard')::numeric = 1069.2 and (t.compared('I-RM') ->> 'submitted')::numeric = 1089 and (t.compared('I-RM') ->> 'accepted')::numeric = 1039.5 and (t.compared('I-RM') ->> 'actual')::numeric = 1090, t.compared('I-RM')::text);
select t.ok('industrial control', 'and each variance is a measure of its own', (t.compared('I-RM') ->> 'submission_variance')::numeric = 19.8 and (t.compared('I-RM') ->> 'acceptance_variance')::numeric = 49.5 and (t.compared('I-RM') ->> 'disagreement')::numeric = 29.7 and (t.compared('I-RM') ->> 'operational_variance')::numeric = 20.8, t.compared('I-RM')::text);
select t.ok('industrial control', 'material without a customs regime counts for no settlement', (t.compared('I-RM') ->> 'settlement_variance')::numeric = 0 and not t.compared('I-RM') -> 'flags' ? 'OVER_ACCEPTED', t.compared('I-RM')::text);
select t.ok('industrial control', 'a loss that the authority did not accept is named', t.compared('I-RM') -> 'flags' ? 'LOSS_NOT_ACCEPTED' and (select (k ->> 'actual')::numeric = 28 and k ->> 'accepted' is null from jsonb_array_elements(t.compared('I-RM') -> 'kinds') k where k ->> 'code' = 'EVAPORATION'), t.compared('I-RM')::text);
select t.ok('industrial control', 'a fixed quantity does not grow with the production, a batch counts whole', (t.compared('I-RM2') ->> 'standard')::numeric = 10 and (t.compared('C-LOC') ->> 'standard')::numeric = 16, t.compared('C-LOC')::text);
select t.ok('industrial control', 'yield: 990 of 1,090 is 90.825688 %', (t.compared('I-RM') ->> 'actual_yield')::numeric = 90.825688 and (t.compared('I-RM') ->> 'accepted_yield')::numeric = 95.238095, t.compared('I-RM')::text);

-- material under temporary admission: more than the authority accepted is a variance for customs
do $$ begin perform t.import('ICA-1', 2000, 20000, '{"regime": "TEMP_ADMISSION"}'); perform t.do(t.receive_no('ICA-1')); end $$;
do $$ begin perform t.do(t.figures('N-2', 'STANDARD', jsonb_build_array(t.line('C-MAT', 1)), '{"item_code": "I-SEMI"}')); perform t.do(t.nstep('N-2', 'APPROVE')); end $$;
do $$ begin perform t.do(t.figures('A-2', 'ACCEPTED', jsonb_build_array(t.line('C-MAT', 1.05, 'INCLUDED', '[{"code": "CUTTING", "pct": 4}]')), jsonb_build_object('item_code', 'I-SEMI', 'document_no', 'ICA-56', 'document_on', current_date - 100)));
  perform t.do(t.doc_send('A-2') || ' returning 1'); perform t.do(t.doc('A-2', 'DECISION')); perform t.do(t.nstep('A-2', 'APPROVE')); end $$;
do $$ begin perform t.do(t.mo_sql('MO-2', jsonb_build_object('item_code', 'I-SEMI', 'started_on', current_date - 9)));
  perform t.do(t.mv('MO-2', 'ISSUE', 600, jsonb_build_object('item_code', 'C-MAT', 'lot_no', 'ICA-1/1', 'moved_on', current_date - 5))); perform t.do(t.mv('MO-2', 'ISSUE', 500, jsonb_build_object('item_code', 'C-MAT', 'moved_on', current_date - 5)));
  perform t.do(t.mo_step('MO-2', 'FINISH', jsonb_build_object('produced', 1000, 'day', current_date - 4))); end $$;
select t.ok('industrial control', 'only the 600 under temporary admission are settled: 600 less 572.727273', round((t.semi() ->> 'settlement_variance')::numeric, 6) = 27.272727 and t.semi() -> 'flags' ? 'OVER_ACCEPTED' and (t.semi() ->> 'actual')::numeric = 1100, t.semi()::text);
select t.ok('industrial control', 'the balance names the import declaration and the regime', exists (select 1 from jsonb_array_elements(public.fn_ica_balance(current_date - 60, current_date, 'ICD')) c where c ->> 'key' = 'ICA-1') and exists (select 1 from jsonb_array_elements(public.fn_ica_balance(current_date - 60, current_date, 'REGIME')) c where c ->> 'key' = 'TEMPORARY_ADMISSION'));
select t.ok('industrial control', 'orders of the zones are in the comparison too', exists (select 1 from jsonb_array_elements(public.fn_ica_compare(current_date - 60, current_date)) c where c ->> 'item_code' = 'C-OUT'));

-- a mistake is taken back, and what follows from it holds it
do $$ begin perform t.do(t.mo_sql('MO-3')); perform t.do(t.mv('MO-3', 'ISSUE', 100)); perform t.do(t.mv('MO-3', 'SCRAP', 20, '{"loss_code": "CUTTING"}')); end $$;
create function pg_temp.last_move(k text) returns bigint language sql stable as $$ select max(id) from cst.making_move where kind = k and reverses_id is null $$;
select t.refused('industrial control', 'material taken back that is scrap already', format('select public.fn_ica_move_undo(%s, ''x'')', pg_temp.last_move('ISSUE')), 'moved on since');
select t.refused('wrong input', 'a movement taken back without a reason', format('select public.fn_ica_move_undo(%s, '' '')', pg_temp.last_move('SCRAP')), 'Enter the reason');
reset role;
select t.breaks('take a movement back', 'manager', format('select public.fn_ica_move_undo(%s, ''typed twice'')', pg_temp.last_move('SCRAP')), 'cst.making_move', '{cst.making_move}');
set role authenticated;
select t.ok('works', 'scrap that is taken back is in work again', (t.mass('MO-3') ->> 'closing')::numeric = 100 and (t.mass('MO-3') ->> 'scrap')::numeric = 0, t.mass('MO-3')::text);
select t.refused('again', 'take a movement back twice', format('select public.fn_ica_move_undo(%s, ''again'')', pg_temp.last_move('SCRAP')), 'already taken back');
do $$ begin perform public.fn_ica_move_undo(pg_temp.last_move('ISSUE'), 'wrong order'); perform t.do(t.mo_step('MO-3', 'CANCEL', '{"note": "not made"}')); perform t.do(t.mo_step('MO-2', 'BACK', '{"note": "one more lot"}')); perform t.do(t.mo_step('MO-2', 'FINISH', jsonb_build_object('produced', 1000, 'day', current_date - 4))); end $$;

-- scrap is followed until a paper lets it go
select t.refused('industrial control', 'scrap leaves without a paper', t.ica('move_save', jsonb_build_object('kind', 'SCRAP_OUT', 'item_code', 'I-RM', 'qty', 10)), 'paper that allows');
select t.refused('industrial control', 'more scrap leaves than there is', t.ica('move_save', jsonb_build_object('kind', 'SCRAP_OUT', 'item_code', 'I-RM', 'qty', 61, 'reference', 'D-1')), 'Only 60');
do $$ begin perform t.do(t.ica('move_save', jsonb_build_object('kind', 'SCRAP_OUT', 'item_code', 'I-RM', 'qty', 45, 'reference', 'D-1'))); end $$;
select t.ok('industrial control', '15 of 60 scrap are still there', (public.fn_ica_home() -> 'scrap' -> 0 ->> 'left')::numeric = 15, (public.fn_ica_home() -> 'scrap')::text);

-- kinds of loss, once as the organization sees them and once as the authority accepted them
select t.ok('industrial control', '25 kinds of loss', (select count(*) from cst.loss_kind) = 25);
create function pg_temp.treat(more jsonb) returns text language sql stable as $$ select t.ica('treatment_save', jsonb_build_object('loss_code', 'CUTTING', 'party', 'ORGANIZATION', 'physically_recoverable', true, 'stock_treatment', 'SCRAP_STOCK', 'cost_treatment', 'PRODUCT_COST', 'customs_treatment', 'DEDUCT', 'approved_pct', 5, 'valid_from', current_date - 100) || more) $$;
select t.refused('wrong input', 'the treatment of an unknown loss', pg_temp.treat('{"loss_code": "MAGIC"}'), 'kind of loss');
select t.refused('wrong input', 'a treatment without a day', pg_temp.treat('{"valid_from": ""}'), 'which day');
select t.refused('industrial control', 'a treatment of the authority without its paper', pg_temp.treat('{"party": "ICA"}'), 'paper in which');
select t.refused('wrong input', 'a treatment without customs', pg_temp.treat('{"customs_treatment": "HIDE"}'), 'in cost and by customs');
do $$ begin perform t.do(pg_temp.treat('{}')); perform t.do(pg_temp.treat('{"approved_pct": 6}')); perform t.do(pg_temp.treat('{"party": "ICA", "evidence": "ICA-55", "approved_pct": 2, "customs_treatment": "DUTY_PAYABLE"}')); end $$;
select t.ok('industrial control', 'the two views of one loss stand beside each other', jsonb_array_length(public.fn_ica_home() -> 'treatments') = 2 and (select count(distinct customs_treatment) from cst.loss_treatment) = 2);

-- which bill of material counts for what
select t.refused('wrong input', 'a bill of material for an unknown purpose', t.ica('use_save', '{"item_code": "C-OUT", "purpose": "FUN"}'), 'is used for');
select t.refused('wrong input', 'a bill of material of another product', t.ica('use_save', jsonb_build_object('item_code', 'I-FG', 'purpose', 'COSTING', 'recipe_id', (public.fn_ica_recipes('C-OUT') -> 0 ->> 'recipe_id'), 'valid_from', current_date)), 'approved bill of material');
select t.refused('wrong input', 'a purpose without a day', t.ica('use_save', jsonb_build_object('item_code', 'C-OUT', 'purpose', 'COSTING', 'recipe_id', (public.fn_ica_recipes('C-OUT') -> 0 ->> 'recipe_id'))), 'which day');
do $$ begin perform t.do(t.ica('use_save', jsonb_build_object('item_code', 'C-OUT', 'purpose', 'COSTING', 'recipe_id', (public.fn_ica_recipes('C-OUT') -> 0 ->> 'recipe_id'), 'valid_from', current_date))); end $$;
select t.ok('industrial control', 'a bill of material counts for costing and brings its lines', public.fn_ica_home() -> 'uses' -> 0 ->> 'purpose' = 'COSTING' and jsonb_array_length(public.fn_ica_recipes('C-OUT') -> 0 -> 'lines') > 0);

-- a refused submission, a new version, and the end of the version before
do $$ begin perform t.do(t.figures('S-2', 'SUBMITTED', jsonb_build_array(t.line('I-RM2', 3)), jsonb_build_object('item_code', 'I-SEMI', 'application_no', 'APP-8', 'submitted_on', current_date - 20))); perform t.do(t.nstep('S-2', 'SEND')); end $$;
select t.refused('wrong input', 'a refusal of the authority without its reason', t.nstep('S-2', 'REFUSED'), 'Enter the reason');
do $$ begin perform t.do(t.nstep('S-2', 'REFUSED', 'Study not complete')); end $$;
select t.ok('industrial control', 'a refused submission is a disagreement of its own', t.nstate('S-2') = 'REFUSED' and t.dispute(null) -> 'kinds' = '["REFUSED"]');
do $$ declare v uuid := t.norm_id('N-1'); begin perform t.do(t.figures('N-1', 'STANDARD', (select lines from t.t_std), jsonb_build_object('previous_id', v, 'valid_from', current_date - 3))); perform t.do(t.nstep('N-1', 'APPROVE'));
  perform t.ok('industrial control', 'a new version ends the one before, which stays for its own days', (select status = 'REPLACED' and valid_to = current_date - 4 from cst.norm where id = v) and (select version = 2 from cst.norm where id = t.norm_id('N-1')));
end $$;
select t.refused('wrong input', 'a new version of nothing', t.figures('N-9', 'STANDARD', jsonb_build_array(t.line('I-RM', 1)), jsonb_build_object('previous_id', gen_random_uuid())), 'version before');
do $$ begin perform public.fn_rcv_setting_save(true); end $$;

-- who may what
select t.as_person('purchaser');
select t.refused('no right', 'an internal user saves consumption figures', t.figures('N-5', 'STANDARD', jsonb_build_array(t.line('I-RM', 1))), 'Only a manager');
select t.refused('no right', 'an internal user saves a production order', t.mo_sql('MO-9'), 'Only a manager');
select t.refused('no right', 'an internal user moves material', t.mv('MO-1', 'ISSUE', 1), 'Only a manager');
select t.refused('no right', 'an internal user finishes a production order', t.mo_step('MO-1', 'FINISH', '{"produced": 1}'), 'Only a manager');
select t.refused('no right', 'an internal user takes a movement back', 'select public.fn_ica_move_undo(1, ''x'')', 'Only a manager');
select t.refused('no right', 'an internal user objects to the authority', t.ica('dispute_save', '{}'), 'Only a manager');
select t.refused('no right', 'an internal user adds a paper of the authority', t.doc('A-1', 'DECISION'), 'Only a manager');
select t.refused('industrial control', 'an internal user reads the figures', 'select public.fn_ica_home()', 'for the Logistics Manager');
select t.refused('industrial control', 'nor the comparison', 'select public.fn_ica_compare(current_date, current_date)', 'for the Logistics Manager');
select t.refused('industrial control', 'nor the balance', 'select public.fn_ica_balance(current_date, current_date)', 'for the Logistics Manager');
select t.refused('industrial control', 'nor the bills of material', 'select public.fn_ica_recipes(''C-OUT'')', 'for the Logistics Manager');
select t.ok('industrial control', 'nor the files', not exists (select 1 from storage.objects where name like '%/papers/%') and not exists (select 1 from cst.paper));
select t.as_person('other_manager');
select t.ok('industrial control', 'another organization sees nothing of it', public.fn_ica_home() -> 'norms' = '[]' and public.fn_ica_home() -> 'orders' = '[]' and public.fn_ica_home() -> 'disputes' = '[]' and not exists (select 1 from cst.norm) and not exists (select 1 from cst.making_move));
select t.as_person('manager');
select t.refused('industrial control', 'movements are only added to', 'delete from cst.making_move', 'permission denied');
delete from storage.objects where name like '%/papers/%' and name like '%decision%';
select t.ok('industrial control', 'the file of a record stays in the storage', (select count(*) from storage.objects where name like '%/papers/%decision%') = 2);
reset role;
