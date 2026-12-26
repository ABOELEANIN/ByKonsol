-- Release 41 (V7.2): where declared goods come from, what may go back, what a departure covers, and corrections of customs.
set client_min_messages = warning;
create function t.k_line(code text, kg numeric, more jsonb default '{}') returns jsonb language sql immutable as $$ select jsonb_build_object('item_code', code, 'hs_code', '110100', 'quantity', kg, 'uom', 'KG', 'customs_value', kg * 10, 'origin_country', 'EG') || more $$;
create function t.k_in(no text, ship text, lines jsonb, more jsonb default '{}') returns text language sql stable as $$ select t.dec(no, 'x', jsonb_build_object('shipment_id', t.id(ship), 'lines', lines) || more) $$;
create function t.k_out(no text, ship text, lines jsonb, more jsonb default '{}') returns text language sql stable as $$ select t.dec_out(no, 'x', jsonb_build_object('shipment_id', t.id(ship), 'lines', lines) || more) $$;
create function t.k_from(kind text, id uuid, kg numeric) returns jsonb language sql immutable as $$ select jsonb_build_object(kind || '_id', id, 'qty', kg) $$;
create function t.k_ship(ship text, kind text, order_no text, kg numeric, line int default 1) returns void language plpgsql as $$ begin perform t.keep(ship, t.do(t.from_sql(jsonb_build_array(jsonb_build_object('line_id', t.ol(order_no, line), 'qty', kg)), case kind when 'PO' then 'template' else 't_out' end))::uuid); end $$;
-- what customs has of a line of a shipment
create function t.k_filed(ship text) returns numeric language sql stable security definer as $$ select coalesce(sum(s.filed), 0) from cst.declaration_source s join ops.shipment_line x on x.id = s.shipment_line_id where x.shipment_id = t.id(ship) $$;
create function t.k_again(no text, change jsonb) returns text language sql stable as $$ select t.rpc('fn_cst_declaration_save', public.fn_cst_declaration_get(t.decl(no)) || '{"decl_type": null}' || change) $$;
create function t.k_qty(no text, kg numeric) returns text language sql stable as $$ select t.rpc('fn_cst_declaration_save', jsonb_set(jsonb_set(g, '{lines,0,quantity}', to_jsonb(kg)), '{lines,0,sources,0,qty}', to_jsonb(kg))) from (select public.fn_cst_declaration_get(t.decl(no)) as g) x $$;
create function t.fix(no text, kind text, more jsonb default '{}') returns text language sql stable as $$ select t.rpc('fn_declaration_correction', jsonb_build_object('declaration_id', t.decl(no), 'kind', kind, 'ref', 'CUS-1', 'on', current_date, 'reason', 'Weighed again') || more) $$;
create function t.fix_say(no text, yes boolean, note text default 'Seen') returns text language sql stable security definer as $$ select t.rpc('fn_declaration_correction', jsonb_build_object('id', (select c.id from cst.declaration_correction c where c.declaration_id = t.decl(no) order by c.asked_at desc limit 1), 'accept', yes, 'note', note)) $$;
create function t.settled(ship text, outcome text, note text default 'Seen') returns text language sql stable security definer as $$ select t.rpc('fn_movement_incident_settle', jsonb_build_object('id', (select i.id from ops.movement_incident i join ops.shipment_line x on x.id = i.shipment_line_id where x.shipment_id = t.id(ship) order by i.reported_at desc limit 1), 'outcome', outcome, 'note', note)) $$;
create function t.k_order(kind text, no text, lines jsonb) returns void language plpgsql as $$ begin perform t.o_save(kind, no, lines); perform t.as_person('approver'); perform t.do(t.o_check(no, true)); perform t.as_person('manager'); end $$;
grant execute on all functions in schema t to public;
update ops.order_control set from_day = current_date - 30 where tenant_id = t.id('NILE');
set role authenticated;
select t.as_person('manager');
do $$ begin
  perform t.k_order('PO', 'K-1', jsonb_build_array(t.o_line(1, 'T-RAW', 1000), t.o_line(2, 'T-RAW', 500), t.o_line(3, 'T-RAW2', 300)));
  perform t.k_order('SO', 'K-SO', jsonb_build_array(t.o_line(1, 'T-FG', 1000)));
  perform t.k_ship('K-S1', 'PO', 'K-1', 600); perform t.k_ship('K-S2', 'PO', 'K-1', 400); perform t.k_ship('K-X1', 'SO', 'K-SO', 600);
  perform t.keep('K-S3', t.do(t.from_sql(jsonb_build_array(jsonb_build_object('line_id', t.ol('K-1', 2), 'qty', 300), jsonb_build_object('line_id', t.ol('K-1', 3), 'qty', 300))))::uuid);
end $$;

-- ---------- split and consolidated declarations ----------
do $$ begin perform t.do(t.k_in('KD-1', 'K-S1', jsonb_build_array(t.k_line('T-RAW', 400)))); end $$;
select t.ok('works', 'a filed quantity is bound to its line of the shipment and the version of the order', t.k_filed('K-S1') = 400 and exists (select 1 from cst.declaration_source s where s.declaration_line_id = (select l.id from cst.declaration_line l where l.declaration_id = t.decl('KD-1')) and s.origin = 'ONLY_MATCH' and s.revision_id is not null));
select t.refused('sources', 'more than is left of the line', t.k_in('KD-2', 'K-S1', jsonb_build_array(t.k_line('T-RAW', 201))), 'Line 1: only 200 KG of order K-1 line 1 are left to declare');
do $$ begin perform t.do(t.k_in('KD-2', 'K-S1', jsonb_build_array(t.k_line('T-RAW', 600, jsonb_build_object('sources', jsonb_build_array(t.k_from('shipment_line', t.sline('K-S1'), 200), t.k_from('shipment_line', t.sline('K-S2'), 400))))))); end $$;
select t.ok('sources', 'one line takes the rest of one shipment and all of another', t.k_filed('K-S1') = 600 and t.k_filed('K-S2') = 400);
select t.refused('sources', 'both are used up now', t.k_in('KD-3', 'K-S2', jsonb_build_array(t.k_line('T-RAW', 1))), 'only 0 KG');
select t.refused('sources', 'the sources have to give the whole quantity', t.k_in('KD-3', 'K-S3', jsonb_build_array(t.k_line('T-RAW', 100, jsonb_build_object('sources', jsonb_build_array(t.k_from('shipment_line', t.sline('K-S3'), 90)))))), 'their sources give 90');
select t.refused('sources', 'the same source named twice', t.k_in('KD-3', 'K-S3', jsonb_build_array(t.k_line('T-RAW', 100, jsonb_build_object('sources', jsonb_build_array(t.k_from('shipment_line', t.sline('K-S3'), 50), t.k_from('shipment_line', t.sline('K-S3'), 50)))))), 'named twice');
select t.refused('sources', 'a source with nothing', t.k_in('KD-3', 'K-S3', jsonb_build_array(t.k_line('T-RAW', 100, jsonb_build_object('sources', jsonb_build_array(t.k_from('shipment_line', t.sline('K-S3'), 0)))))), 'above 0 for every source');
select t.refused('sources', 'goods without a code name their source', t.k_in('KD-3', 'K-S3', jsonb_build_array(t.k_line('T-RAW', 100, '{"item_code": null}'))), 'choose which goods');
select t.refused('sources', 'a line whose quantity nobody entered', t.k_in('KD-3', 'K-S1', jsonb_build_array(t.k_line('T-RAW', 100, '{"quantity": null}'))), 'say from which lines|enter the quantity');
select t.refused('sources', 'an older version of the order than the one that counts', t.k_in('KD-3', 'K-S3', jsonb_build_array(t.k_line('T-RAW2', 100, jsonb_build_object('sources', jsonb_build_array(t.k_from('shipment_line', (select x.id from ops.shipment_line x where x.shipment_id = t.id('K-S3') and x.po_line_id = t.ol('K-1', 3)), 100) || '{"revision_id": 1}'))))), 'newer version');
reset role;
select t.refused('sources', 'nor from another organization', format('do $x$ begin perform t.as_person(''other_manager''); set local role authenticated; perform cst.fn_sources_put(%L, null); end $x$', (select l.id from cst.declaration_line l where l.declaration_id = t.decl('KD-1'))), 'not found|Not allowed|switched off');
set role authenticated;
select t.as_person('manager');
-- two order lines of the same goods on one shipment are never chosen between
reset role;
do $$ begin perform t.keep('K-TWO', x.id) from ops.shipment_line x where x.shipment_id = t.id('K-S3') and x.po_line_id = t.ol('K-1', 2); end $$;
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.k_order('PO', 'K-2', jsonb_build_array(t.o_line(1, 'T-RAW', 100))); perform t.do(t.o_ship('K-2', 'K-S3', 100)); end $$;
select t.refused('sources', 'two lines fit, and nobody said which: the app does not choose', t.k_in('KD-3', 'K-S3', jsonb_build_array(t.k_line('T-RAW', 50))), 'say from which lines of the shipment');
do $$ begin perform t.do(t.k_in('KD-3', 'K-S3', jsonb_build_array(t.k_line('T-RAW', 350, jsonb_build_object('sources', jsonb_build_array(t.k_from('shipment_line', t.id('K-TWO'), 300), t.k_from('shipment_line', (select x.id from ops.shipment_line x where x.po_line_id = t.ol('K-2')), 50)))), t.k_line('T-RAW2', 300)))); end $$;
select t.ok('sources', 'then each has its own quantity', (select string_agg(trim_scale(s.filed)::text, ' ' order by s.filed) = '50 300 300' from cst.declaration_source s join cst.declaration_line l on l.id = s.declaration_line_id where l.declaration_id = t.decl('KD-3')));
-- what can be chosen, with every figure
select t.ok('sources', 'the page shows what is on the shipment, declared elsewhere and left', (select (c ->> 'on_shipment')::numeric = 600 and (c ->> 'filed')::numeric = 600 and (c ->> 'left')::numeric = 0 and (c ->> 'here')::boolean from jsonb_array_elements(public.fn_declaration_choices(jsonb_build_object('direction', 'IMPORT', 'shipment_id', t.id('K-S1'))) -> 'lines') c where c ->> 'order_no' = 'K-1'));
select t.ok('sources', 'the declaration itself does not count against itself', (select (c ->> 'left')::numeric = 400 from jsonb_array_elements(public.fn_declaration_choices(jsonb_build_object('direction', 'IMPORT', 'shipment_id', t.id('K-S1'), 'declaration_id', t.decl('KD-1'))) -> 'lines') c where c ->> 'order_no' = 'K-1' and c ->> 'here' = 'true'));
select t.ok('sources', 'the whole way of the goods is one list, from the order to the declaration', (select g #>> '{0,order_no}' = 'K-1' and jsonb_array_length(g) = 2 and g #>> '{0,declaration_no}' = 'KD-1' from (select public.fn_goods_chain(jsonb_build_object('shipment_line_id', t.sline('K-S1'))) as g) x), public.fn_goods_chain(jsonb_build_object('shipment_line_id', t.sline('K-S1')))::text);

-- ---------- what is filed stays filed ----------
select t.refused('filed quantities', 'less without a decision of customs', t.k_qty('KD-1', 300), 'only with a correction');
select t.refused('filed quantities', 'nor a line taken out', t.rpc('fn_cst_declaration_save', jsonb_set(g, '{lines}', (g -> 'lines') - 1)), 'only with a correction') from (select public.fn_cst_declaration_get(t.decl('KD-3')) as g) x;
select t.refused('filed quantities', 'nor back to a draft', t.k_again('KD-1', '{"status": "DRAFT"}'), 'decision of customs');
select t.refused('filed quantities', 'nor cancelled by hand', t.k_again('KD-1', '{"status": "CANCELLED"}'), 'decision of customs');
select t.refused('filed quantities', 'nor deleted', format('delete from cst.declaration where id = %L', t.decl('KD-1')), 'not deleted');
select t.refused('filed quantities', 'nor changed past the functions of the app', format('do $x$ begin update cst.declaration_line set quantity = 999 where declaration_id = %L; set constraints all immediate; end $x$', t.decl('KD-1')), 'their sources give');
select t.refused('filed quantities', 'nobody writes a source by hand', format('update cst.declaration_source set filed = 0 where declaration_line_id in (select id from cst.declaration_line where declaration_id = %L)', t.decl('KD-1')), 'permission denied');
select t.refused('filed quantities', 'the shipment keeps what was declared', t.o_ship('K-1', 'K-S1', 500), 'declared to customs. They stay');
select t.refused('filed quantities', 'and is not cancelled under it', format('update public.shipments set status = ''CANCELLED'' where id = %L', t.id('K-S1')), 'declared to customs|permission denied');
select t.refused('filed quantities', 'an import does not become an export', t.k_again('KD-1', '{"decl_type": "ECD", "regime": "EXPORT", "ucr_no": "2026000000000000019", "loading_place": "EGALY"}'), 'an import stays an import');
do $$ begin perform t.do(t.k_again('KD-1', jsonb_build_object('status', 'RELEASED', 'released_at', current_date))); end $$;
select t.ok('filed quantities', 'its release is a fact and changes no quantity', t.k_filed('K-S1') = 600 and (select status = 'RELEASED' from cst.declaration where id = t.decl('KD-1')));
-- the correction: asked, confirmed by another person, used once
select t.refused('wrong input', 'a correction without the number of customs', t.fix('KD-1', 'CHANGE', '{"ref": ""}'), 'number and the day');
select t.refused('wrong input', 'a correction of tomorrow', t.fix('KD-1', 'CHANGE', jsonb_build_object('on', current_date + 1)), 'in the future');
select t.refused('corrections', 'of a draft', t.fix('TD-0', 'CHANGE'), 'not at customs');
select t.as_person('seller');
select t.refused('no right', 'a seller asks for a correction', t.fix('KD-1', 'CHANGE'), 'Only a manager');
reset role;
select t.breaks('ask for a correction', 'manager', t.fix('KD-1', 'CHANGE'), 'cst.declaration_correction', '{cst.declaration_correction}');
set role authenticated;
select t.as_person('manager');
select t.refused('again', 'a second correction while one is open', t.fix('KD-1', 'CANCEL'), 'open already');
select t.refused('corrections', 'nobody confirms their own', t.fix_say('KD-1', true), 'Another person');
select t.refused('corrections', 'and until then nothing is free', t.k_qty('KD-1', 300), 'only with a correction');
select t.as_person('approver');
do $$ begin perform t.do(t.fix_say('KD-1', true)); end $$;
select t.as_person('manager');
do $$ begin perform t.do(t.k_qty('KD-1', 300)); end $$;
select t.ok('works', 'a confirmed correction makes the filed quantity smaller, and says so', t.k_filed('K-S1') = 500 and exists (select 1 from cst.declaration_source_event e where e.declaration_id = t.decl('KD-1') and e.kind = 'CHANGED' and e.quantity_before = 400 and e.quantity_after = 300 and e.correction_id is not null));
select t.refused('corrections', 'one decision is good for one change', t.k_qty('KD-1', 200), 'only with a correction');
do $$ begin perform t.do(t.k_in('KD-4', 'K-S1', jsonb_build_array(t.k_line('T-RAW', 100)))); end $$;
select t.ok('corrections', 'what is free again can be declared', t.k_filed('K-S1') = 600);
do $$ begin perform t.do(t.fix('KD-4', 'CANCEL')); perform t.as_person('approver'); perform t.do(t.fix_say('KD-4', false, 'Wrong number')); perform t.as_person('manager'); end $$;
select t.ok('corrections', 'a refused one changes nothing', t.k_filed('K-S1') = 600 and (select status = 'LODGED' from cst.declaration where id = t.decl('KD-4')));
do $$ begin perform t.do(t.fix('KD-4', 'CANCEL')); perform t.as_person('approver'); perform t.do(t.fix_say('KD-4', true)); perform t.as_person('manager'); end $$;
select t.ok('corrections', 'cancelled by customs: the quantity is free, and the history keeps both', t.k_filed('K-S1') = 500 and (select status = 'CANCELLED' from cst.declaration where id = t.decl('KD-4')) and (select count(*) = 2 from cst.declaration_source_event where declaration_id = t.decl('KD-4')));
do $$ begin perform t.do(t.k_in('KD-5', 'K-S1', jsonb_build_array(t.k_line('T-RAW', 100)))); end $$;
select t.refused('corrections', 'a cancelled one does not come back over the limit', t.k_again('KD-4', '{"status": "LODGED"}'), 'only 0 KG');

-- ---------- the same save twice ----------
do $$ begin perform t.do(t.k_out('KE-1', 'K-X1', jsonb_build_array(t.k_line('T-FG', 100)), '{"request_key": "key-0001"}')); perform t.do(t.k_out('KE-1', 'K-X1', jsonb_build_array(t.k_line('T-FG', 100)), '{"request_key": "key-0001"}')); end $$;
select t.ok('again', 'the same save sent twice is one declaration', (select count(*) = 1 from cst.declaration where declaration_no = 'KE-1') and t.k_filed('K-X1') = 100);
select t.refused('sources', 'the same key with other content', t.k_out('KE-1', 'K-X1', jsonb_build_array(t.k_line('T-FG', 200)), '{"request_key": "key-0001"}'), 'with other content');

-- ---------- a hold counts for what is still here ----------
do $$ begin perform t.do(t.went('K-X1', 'PICKED', 600)); perform t.do(t.went('K-X1', 'PACKED', 600)); perform t.do(t.went('K-X1', 'DISPATCHED', 300));
  perform t.o_save('SO', 'K-SO', jsonb_build_array(t.o_line(1, 'T-FG', 1000)), '{"approved_on": "", "approved_by": "", "approval_ref": ""}'); end $$;
select t.refused('holds', 'the part that left does not carry the rest', t.went('K-X1', 'DISPATCHED', 1), 'on hold: order K-SO line 1');
select t.refused('holds', 'nor a step of the shipment', format('select public.fn_set_my_step_status(%L, ''COMPLETED'')', t.ss('K-X1', 's_docs')), 'on hold') where t.ss('K-X1', 's_docs') is not null;
do $$ begin perform t.do(t.k_out('KE-2', 'K-X1', jsonb_build_array(t.k_line('T-FG', 200)))); end $$;
select t.ok('holds', 'what left under a valid approval is still declared', t.k_filed('K-X1') = 300);
select t.refused('holds', 'and not one more', t.k_out('KE-3', 'K-X1', jsonb_build_array(t.k_line('T-FG', 1))), 'on hold: order K-SO line 1');
do $$ begin perform t.do(t.went('K-X1', 'DISPATCHED', 50, '{"happened": true, "note": "Taken by the wrong truck"}')); end $$;
select t.ok('holds', 'goods that left all the same are an incident, and give no right', (select count(*) = 1 and bool_and((i ->> 'qty')::numeric = 50 and (i ->> 'mine')::boolean and i ->> 'evidence' = 'R-1') from jsonb_array_elements(public.fn_movement_incidents(t.id('K-X1'))) i));
select t.refused('holds', 'they are not declared either', t.k_out('KE-3', 'K-X1', jsonb_build_array(t.k_line('T-FG', 1))), 'on hold');
select t.refused('holds', 'nobody settles what they wrote down', t.settled('K-X1', 'FACT'), 'Another person');
select t.refused('holds', 'the file does not close over it', t.file_sql('K-X1', true), 'INCIDENTS|Still open');
select t.as_person('seller');
select t.refused('no right', 'a seller settles goods that left under a hold', t.settled('K-X1', 'FACT'), 'Only a manager');
select t.as_person('approver');
select t.refused('wrong input', 'an incident without a reason', t.settled('K-X1', 'FACT', ''), 'Enter the reason');
select t.refused('holds', 'approved since: only when it is', t.settled('K-X1', 'APPROVED_SINCE'), 'does not allow it yet');
reset role;
select t.breaks('settle goods that left under a hold', 'approver', t.settled('K-X1', 'BROUGHT_BACK'), 'ops.movement_incident', '{ops.movement_incident}');
set role authenticated;
select t.as_person('approver');
select t.refused('again', 'an incident is settled twice', t.settled('K-X1', 'FACT'), 'settled already');
select t.as_person('manager');
select t.ok('works', 'another person settles goods that left under a hold, and nothing else is released', (select bool_and(i ->> 'outcome' = 'BROUGHT_BACK') from jsonb_array_elements(public.fn_movement_incidents(t.id('K-X1'))) i) and (select (l ->> 'gone')::numeric = 300 and (l ->> 'held')::numeric = 300 from jsonb_array_elements(public.fn_shipment_goods(t.id('K-X1')) -> 'lines') l), public.fn_shipment_goods(t.id('K-X1'))::text);

-- ---------- the way back of refused goods: this lot, this case, and no more ----------
-- the imports are from before the control began
reset role;
update ops.order_control set from_day = current_date + 1 where tenant_id = t.id('NILE');
set role authenticated;
select t.as_person('manager');
do $$ declare n text; begin foreach n in array array['KR-1', 'KR-2'] loop perform t.import(n, 100, 1000, '{"regime": "HOME_USE"}'); perform t.do(t.receive_no(n)); perform t.do(t.paid_sql(n, 5000)); end loop;
  perform t.import('KR-3', 100, 1000); perform t.do(t.receive_no('KR-3'));
  perform t.do(t.refuse('KQ-1', 'KR-1', 60, '{"final_on": "", "final_ref": "", "return_ref": ""}')); perform t.do(t.refuse('KQ-2', 'KR-2', 30)); end $$;
reset role;
update ops.order_control set from_day = current_date - 30 where tenant_id = t.id('NILE');
set role authenticated;
select t.as_person('manager');
create function pg_temp.back_dec(no text, kind text, id uuid, kg numeric, code text default 'C-MAT') returns text language sql as $$ select t.dec_out(no, 'x', jsonb_build_object('status', 'RELEASED', 'released_at', current_date, 'lines', jsonb_build_array(t.k_line(code, kg, jsonb_build_object('sources', jsonb_build_array(t.k_from(kind, id, kg))))))) $$;
select t.refused('returned goods', 'before the goods were refused for good', pg_temp.back_dec('KB-1', 'rejection', t.case_id('KQ-1'), 60), 'refused for good yet');
do $$ begin perform t.do(t.refuse('KQ-1', 'KR-1', 60, jsonb_build_object('id', t.case_id('KQ-1'), 'return_ref', ''))); end $$;
select t.refused('returned goods', 'without the permission to return them', pg_temp.back_dec('KB-1', 'rejection', t.case_id('KQ-1'), 60), 'permission to return');
do $$ begin perform t.do(t.refuse('KQ-1', 'KR-1', 60, jsonb_build_object('id', t.case_id('KQ-1')))); end $$;
select t.refused('returned goods', 'more than was refused', pg_temp.back_dec('KB-1', 'rejection', t.case_id('KQ-1'), 61), 'only 60 of the refused goods of case KQ-1');
select t.refused('returned goods', 'other goods than were refused', pg_temp.back_dec('KB-1', 'rejection', t.case_id('KQ-1'), 10, 'T-FG'), 'is for C-MAT');
select t.refused('returned goods', 'home use goods without the case', pg_temp.back_dec('KB-1', 'import_line', t.dline('KR-1'), 10), 'only with the case of their refusal');
select t.refused('returned goods', 'an import does not take refused goods', t.dec('KB-0', 'x', jsonb_build_object('lines', jsonb_build_array(t.k_line('C-MAT', 10, jsonb_build_object('sources', jsonb_build_array(t.k_from('rejection', t.case_id('KQ-1'), 10))))))), 'they do not come in');
do $$ begin perform t.do(pg_temp.back_dec('KB-1', 'rejection', t.case_id('KQ-1'), 40)); end $$;
select t.ok('returned goods', 'the way back stands on its case, without a sales order', (select s.filed = 40 and s.rejection_id = t.case_id('KQ-1') and s.shipment_line_id is null and d.shipment_id is null from cst.declaration_source s join cst.declaration_line l on l.id = s.declaration_line_id join cst.declaration d on d.id = l.declaration_id where d.declaration_no = 'KB-1'));
select t.refused('returned goods', 'the rest of the case, and not one more', pg_temp.back_dec('KB-2', 'rejection', t.case_id('KQ-1'), 21), 'only 20 of the refused goods');
select t.refused('returned goods', 'the case is not made smaller than what is declared', t.refuse('KQ-1', 'KR-1', 39, jsonb_build_object('id', t.case_id('KQ-1'))), 'declared for their way back');
select t.refused('returned goods', 'another lot does not leave under this declaration', t.back('KR-2', 'KB-1', 30, jsonb_build_object('reason', 'REJECTED', 'rejection_id', t.case_id('KQ-2'))), 'declared from another source|names 0 of these goods');
select t.refused('returned goods', 'nor more of the lot than it names', t.back('KR-1', 'KB-1', 41, jsonb_build_object('reason', 'REJECTED', 'rejection_id', t.case_id('KQ-1'))), 'names 40 of these goods|carries 40, but 41');
do $$ begin perform t.do(t.back('KR-1', 'KB-1', 25, jsonb_build_object('reason', 'REJECTED', 'rejection_id', t.case_id('KQ-1')))); end $$;
select t.ok('returned goods', 'what is declared and has not left is listed', (select (r ->> 'difference')::numeric = 15 from jsonb_array_elements(public.fn_declaration_differences() -> 'rows') r where r ->> 'why' = 'RETURN_NOT_LEFT' and r ->> 'declaration_no' = 'KB-1'));
select t.ok('returned goods', 'the chain names the case, its permission and the lot', (select g #>> '{0,case_no}' = 'KQ-1' and g #>> '{0,permission}' = 'RMA-1' and g #>> '{0,lots,0,lot_no}' = 'KR-1/1' from (select public.fn_goods_chain(jsonb_build_object('rejection_id', t.case_id('KQ-1'))) as g) x));
-- one export with sold goods and with goods that go back
do $$ begin perform t.k_order('SO', 'K-MIX', jsonb_build_array(t.o_line(1, 'T-FG', 50))); perform t.k_ship('K-X2', 'SO', 'K-MIX', 50);
  perform t.do(t.k_out('KE-5', 'K-X2', jsonb_build_array(t.k_line('T-FG', 50), t.k_line('C-MAT', 20, jsonb_build_object('sources', jsonb_build_array(t.k_from('rejection', t.case_id('KQ-1'), 20))))))); end $$;
select t.ok('returned goods', 'a mixed export keeps the two apart, line by line', (select string_agg(concat_ws(' ', l.line_no, trim_scale(s.filed), case when s.rejection_id is not null then 'back' else 'sold' end), ', ' order by l.line_no) = '1 50 sold, 2 20 back' from cst.declaration_source s join cst.declaration_line l on l.id = s.declaration_line_id where l.declaration_id = t.decl('KE-5')));
-- goods under suspended duty go to another regime or back from their own import line
do $$ begin perform t.do(pg_temp.back_dec('KB-3', 'import_line', t.dline('KR-3'), 70)); end $$;
select t.ok('returned goods', 'goods under suspended duty stand on their import line', (select s.filed = 70 and s.import_line_id = t.dline('KR-3') from cst.declaration_source s join cst.declaration_line l on l.id = s.declaration_line_id where l.declaration_id = t.decl('KB-3')));
select t.refused('returned goods', 'and not more than came in', pg_temp.back_dec('KB-4', 'import_line', t.dline('KR-3'), 31), 'only 30 of import KR-3 line 1');

-- ---------- who sees what ----------
select t.ok('sources', 'the list of differences counts what was at customs before', (public.fn_declaration_differences() ->> 'needed')::boolean and jsonb_typeof(public.fn_declaration_differences() -> 'before') = 'object');
select t.as_person('other_manager');
select t.ok('sources', 'another organization sees nothing of it', not exists (select 1 from cst.declaration_source s where s.tenant_id = t.id('NILE')) and not exists (select 1 from cst.declaration_correction c where c.tenant_id = t.id('NILE')) and not exists (select 1 from ops.movement_incident i where i.tenant_id = t.id('NILE')) and not exists (select 1 from ops.line_departure i where i.tenant_id = t.id('NILE')));
select t.refused('sources', 'nor asks for a correction', t.fix('KD-1', 'CHANGE'), 'not found|switched off');
select t.as_person('manager');
do $$ begin perform t.do(t.fix('KD-1', 'CHANGE')); end $$;
select t.ok('corrections', 'and after a refusal a new one can be asked', (select count(*) = 1 from cst.declaration_correction c where c.declaration_id = t.decl('KD-1') and c.accepted is null));
do $$ begin perform t.as_person('approver'); perform t.do(t.fix_say('KD-1', false, 'Not needed')); perform t.as_person('manager'); end $$;

-- ---------- what the test with two people at the same moment needs ----------
do $$ begin perform t.k_order('PO', 'K-RACE', jsonb_build_array(t.o_line(1, 'T-RAW', 100))); perform t.k_ship('K-RS', 'PO', 'K-RACE', 100); perform t.k_order('SO', 'K-RACE2', jsonb_build_array(t.o_line(1, 'T-FG', 100))); perform t.k_ship('K-RX', 'SO', 'K-RACE2', 100);
  perform t.do(t.went('K-RX', 'PICKED', 100)); perform t.do(t.went('K-RX', 'PACKED', 100)); perform t.o_save('SO', 'K-RACE2', jsonb_build_array(t.o_line(1, 'T-FG', 100)), '{"approved_on": "", "approved_by": "", "approval_ref": ""}');
  perform t.do(t.went('K-RX', 'DISPATCHED', 100, '{"happened": true, "note": "Left"}')); end $$;
reset role;
update ops.order_control set from_day = current_date + 1 where tenant_id = t.id('NILE'); -- the older tests with two people declare goods without an order
