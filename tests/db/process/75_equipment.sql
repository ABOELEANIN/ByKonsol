-- Release 42 (V7.2, V72-05; docs/adr/0029): machinery, tools and samples come in only under a rule of two people, and are followed piece by piece until they leave.
set client_min_messages = warning;
create function t.eq_rule(kind text, use text, regimes text[], more jsonb default '{}') returns text language sql stable as $$ select t.rpc('fn_order_class_save', jsonb_build_object('kind', kind, 'purpose', use, 'regimes', regimes, 'valid_from', current_date, 'evidence', 'Board decision 12') || more) $$;
create function t.eq_rule_id(kind text, use text) returns uuid language sql stable security definer as $$ select r.id from ops.order_class r where r.tenant_id = t.id('NILE') and r.kind = $1 and r.purpose = use order by r.created_at desc limit 1 $$;
create function t.eq_step(kind text, use text, act text, note text default null) returns text language sql stable as $$ select t.rpc('fn_order_class_step', jsonb_build_object('id', t.eq_rule_id(kind, use), 'action', act, 'note', note)) $$;
create function t.use_of(no text, line int, use text) returns text language sql stable as $$ select t.rpc('fn_order_line_use', jsonb_build_object('line_id', t.ol(no, line), 'purpose', use)) $$;
create function t.piece(no text, name text, more jsonb default '{}') returns text language sql stable as $$ select t.rpc('fn_tad_machine_save', jsonb_build_object('line_id', t.dline(no), 'name', name, 'kind', 'GENERAL') || more) $$;
create function t.piece_id(name text) returns uuid language sql stable security definer as $$ select id from cst.machine_stay x where x.name = $1 order by created_at desc limit 1 $$;
create function t.piece_again(piece text, more jsonb) returns text language sql stable security definer as $$ select t.rpc('fn_tad_machine_save', jsonb_strip_nulls(to_jsonb(x)) || more) from cst.machine_stay x where x.id = t.piece_id(piece) $$;
create function t.moved(name text, kind text, place text, more jsonb default '{}') returns text language sql stable as $$ select t.rpc('fn_tad_machine_move', jsonb_build_object('machine_id', t.piece_id(name), 'kind', kind, 'place', place, 'happened_on', current_date) || more) $$;
create function t.piece_row(piece text) returns jsonb language sql stable as $$ select x from jsonb_array_elements(public.fn_tad_machines() -> 'machines') x where x ->> 'name' = piece $$;
grant execute on all functions in schema t to public;
update ops.order_control set from_day = current_date - 30 where tenant_id = t.id('NILE');
do $$ begin perform t.class('Q-PRESS', 'EQUIPMENT'); perform t.class('Q-MOULD', 'TOOL'); perform t.class('Q-PART', 'SPARE'); perform t.class('Q-TRY', 'SAMPLE'); end $$;
set role authenticated;
select t.as_person('manager');
do $$ begin
  perform t.k_order('PO', 'EQ-1', jsonb_build_array(t.o_line(1, 'Q-PRESS', 4), t.o_line(2, 'Q-PART', 10), t.o_line(3, 'Q-MOULD', 2), t.o_line(4, 'Q-TRY', 1)));
  perform t.k_order('SO', 'EQ-SO', jsonb_build_array(t.o_line(1, 'Q-PRESS', 1)));
end $$;

-- ---------- the classes ----------
select t.ok('equipment', 'every organization has the types of machinery, tools, spare parts, supplies and samples', (select count(*) = 5 from goods_services.goods_services_type k where k.organization_uid = t.org('NILE') and k.type_code in ('MACHINE', 'TOOL', 'SPARE', 'MAINTENANCE', 'SAMPLE')));
select t.ok('equipment', 'spare parts count as material, machinery and tools do not', t.q_row('PO', 'EQ-1', 2) ->> 'why' is null and t.q_row('PO', 'EQ-1', 1) ->> 'why' = 'CLASS_NOT_OPENED' and t.q_row('PO', 'EQ-1', 3) ->> 'why' = 'CLASS_NOT_OPENED', t.q_row('PO', 'EQ-1', 1) ->> 'why');
select t.ok('equipment', 'and a machine is never finished goods to sell', t.q_row('SO', 'EQ-SO') ->> 'why' = 'NOT_FINISHED');
select t.refused('equipment', 'no shipment takes the machine before somebody opened its class', t.from_sql(jsonb_build_array(jsonb_build_object('line_id', t.ol('EQ-1'), 'qty', 1))), 'need an approved rule');
reset role;
select t.refused('equipment', 'a machine is no stock', format('insert into goods_services.lot (organization_uid, item_code, lot_no, site_code, qty, received_on, origin_basis, customs_regime) values (%L, ''Q-PRESS'', ''L1'', ''WH1'', 1, current_date, ''DECLARED'', ''HOME_USE'')', t.org('NILE')), 'followed piece by piece');
do $$ declare v_r bigint; begin
  insert into goods_services.recipe (organization_uid, item_code, version, base_qty, effective_from, status) select r.organization_uid, r.item_code, 975, 1, current_date, 'DRAFT' from goods_services.recipe r where r.organization_uid = t.org('NILE') order by r.recipe_id limit 1 returning recipe_id into v_r;
  perform t.refused('equipment', 'nor part of a bill of material, so of no yield and no loss', format('insert into goods_services.recipe_line (organization_uid, recipe_id, line_no, component_code, qty) values (%L, %s, 1, ''Q-MOULD'', 1)', t.org('NILE'), v_r), 'not used up');
end $$;
select t.refused('equipment', 'and material in stock does not become a machine', format('update goods_services.goods_services g set type_code = ''MACHINE'' where g.organization_uid = %L and g.item_code = (select z.item_code from goods_services.lot z join goods_services.goods_services d using (organization_uid, item_code) where z.organization_uid = g.organization_uid and d.status = ''DRAFT'' order by z.lot_no limit 1)', t.org('NILE')), 'cannot become');
select t.refused('equipment', 'nor does its whole type', format('update goods_services.goods_services_type k set kind = ''TOOL'' where k.organization_uid = %L and k.type_code = (select g.type_code from goods_services.lot z join goods_services.goods_services g using (organization_uid, item_code) where z.organization_uid = k.organization_uid limit 1)', t.org('NILE')), 'cannot become');
set role authenticated;
select t.as_person('manager');

-- ---------- the rule, written by one person and approved by another ----------
select t.refused('wrong input', 'a rule for machinery without a regime', t.eq_rule('EQUIPMENT', 'OWN_USE', '{}'), 'at least one customs regime');
select t.refused('equipment', 'a rule for raw material', t.eq_rule('RAW', 'OWN_USE', '{HOME_USE}'), 'machinery, tools or samples');
select t.refused('equipment', 'a rule without its use', t.eq_rule('EQUIPMENT', 'FUN', '{HOME_USE}'), 'intended use');
select t.refused('equipment', 'a rule for a regime of exports', t.eq_rule('EQUIPMENT', 'OWN_USE', '{EXPORT}'), 'regime of imports');
select t.refused('equipment', 'a rule without its decision', t.eq_rule('EQUIPMENT', 'OWN_USE', '{FREE_ZONE}', '{"evidence": " "}'), 'Enter the decision');
select t.refused('equipment', 'a rule that ends before it starts', t.eq_rule('EQUIPMENT', 'OWN_USE', '{FREE_ZONE}', jsonb_build_object('valid_to', current_date - 1)), 'before the first day');
reset role;
select t.breaks('write a rule for machinery', 'manager', t.eq_rule('EQUIPMENT', 'CONTRACT', '{FREE_ZONE,TEMP_IMPORT}'), 'ops.order_class', '{ops.order_class}');
set role authenticated;
select t.as_person('manager');
select t.refused('again', 'the same rule for machinery twice', t.eq_rule('EQUIPMENT', 'CONTRACT', '{TEMP_IMPORT}'), 'already');
do $$ begin perform t.do(t.eq_rule('EQUIPMENT', 'CONTRACT', '{FREE_ZONE,TEMP_IMPORT}', jsonb_build_object('id', t.eq_rule_id('EQUIPMENT', 'CONTRACT'), 'evidence', 'Board decision 13'))); perform t.do(t.eq_rule('TOOL', 'OWN_USE', '{HOME_USE}')); perform t.do(t.eq_rule('EQUIPMENT', 'TRIAL', '{FREE_ZONE}', jsonb_build_object('valid_from', current_date + 5))); end $$;
select t.ok('works', 'a rule for machinery waits for a second person and opens nothing yet', (select r ->> 'status' = 'DRAFT' and r ->> 'evidence' = 'Board decision 13' and not (r ->> 'counts')::boolean from jsonb_array_elements(public.fn_order_classes() -> 'rules') r where r ->> 'kind' = 'EQUIPMENT' and r ->> 'purpose' = 'CONTRACT') and t.q_row('PO', 'EQ-1', 1) ->> 'why' = 'CLASS_NOT_OPENED');
select t.refused('equipment', 'nobody approves their own rule', t.eq_step('EQUIPMENT', 'CONTRACT', 'APPROVE'), 'Another person');
select t.as_person('seller');
select t.refused('no right', 'a seller writes a rule for machinery', t.eq_rule('SAMPLE', 'TRIAL', '{HOME_USE}'), 'Only a manager');
select t.refused('no right', 'a seller decides on a rule for machinery', t.eq_step('EQUIPMENT', 'CONTRACT', 'APPROVE'), 'Only a manager');
select t.refused('no right', 'a seller names the use of a machine', t.use_of('EQ-1', 1, 'CONTRACT'), 'Only a manager');
select t.refused('equipment', 'nor reads the rules', 'select public.fn_order_classes()', 'Only a manager');
select t.as_person('other_manager');
select t.ok('equipment', 'another organization sees none of it', public.fn_order_classes() -> 'rules' = '[]' and public.fn_order_classes() -> 'lines' = '[]' and not exists (select 1 from ops.order_class) and not exists (select 1 from cst.machine_move));
select t.refused('equipment', 'nor decides here', t.eq_step('EQUIPMENT', 'CONTRACT', 'APPROVE'), 'Rule not found');
select t.refused('equipment', 'nor changes the rule', t.eq_rule('EQUIPMENT', 'CONTRACT', '{HOME_USE}', jsonb_build_object('id', t.eq_rule_id('EQUIPMENT', 'CONTRACT'))), 'Rule not found');
select t.refused('equipment', 'nor names the use here', t.use_of('EQ-1', 1, 'CONTRACT'), 'Order line not found');
select t.as_person('approver');
select t.refused('wrong input', 'refuse a rule for machinery without a reason', t.eq_step('TOOL', 'OWN_USE', 'REFUSE'), 'Enter the reason');
reset role;
select t.breaks('decide on a rule for machinery', 'approver', t.eq_step('EQUIPMENT', 'CONTRACT', 'APPROVE'), 'ops.order_class', '{ops.order_class}');
set role authenticated;
select t.as_person('approver');
select t.refused('again', 'a rule for machinery is approved twice', t.eq_step('EQUIPMENT', 'CONTRACT', 'APPROVE'), 'does not fit');
select t.refused('equipment', 'a decided rule is not rewritten', t.eq_rule('EQUIPMENT', 'CONTRACT', '{HOME_USE}', jsonb_build_object('id', t.eq_rule_id('EQUIPMENT', 'CONTRACT'))), 'was decided');
do $$ begin perform t.do(t.eq_step('EQUIPMENT', 'TRIAL', 'APPROVE')); perform t.do(t.eq_step('TOOL', 'OWN_USE', 'REFUSE', 'Not now')); perform t.as_person('manager'); end $$;
select t.ok('works', 'an approved rule for machinery counts from its first day', (select bool_and((r ->> 'counts')::boolean = (r ->> 'purpose' = 'CONTRACT')) from jsonb_array_elements(public.fn_order_classes() -> 'rules') r where r ->> 'kind' = 'EQUIPMENT') and t.q_row('PO', 'EQ-1', 3) ->> 'why' = 'CLASS_NOT_OPENED');

-- ---------- the intended use of the order line ----------
select t.ok('equipment', 'now the use has to be named', t.q_row('PO', 'EQ-1', 1) ->> 'why' = 'NO_USE');
select t.refused('wrong input', 'a use of a machine that does not exist', t.use_of('EQ-1', 1, 'FUN'), 'intended use');
select t.refused('equipment', 'material has no intended use', t.use_of('EQ-1', 2, 'OWN_USE'), 'Only a machine');
do $$ begin perform t.do(t.use_of('EQ-1', 1, 'TRIAL')); end $$;
select t.ok('equipment', 'a use whose rule does not count yet opens nothing', t.q_row('PO', 'EQ-1', 1) ->> 'why' = 'CLASS_NOT_OPENED');
reset role;
select t.breaks('name the use of a machine', 'manager', t.use_of('EQ-1', 1, 'CONTRACT'), 'ops.order_line_use', '{ops.order_line_use}');
set role authenticated;
select t.as_person('manager');
select t.refused('again', 'the same use of a machine twice', t.use_of('EQ-1', 1, 'CONTRACT'), 'recorded already');
select t.ok('works', 'with the rule and the use the machine may go on a shipment', t.q_row('PO', 'EQ-1', 1) ->> 'why' is null and (t.q_row('PO', 'EQ-1', 1) ->> 'available')::numeric = 4 and exists (select 1 from jsonb_array_elements(public.fn_order_classes() -> 'lines') l where l ->> 'order_no' = 'EQ-1' and l ->> 'purpose' = 'CONTRACT' and l ->> 'why' is null));
do $$ begin perform t.k_ship('EQ-S1', 'PO', 'EQ-1', 4); end $$;
select t.refused('equipment', 'on a shipment, the use stays', t.use_of('EQ-1', 1, 'TRIAL'), 'stays as it is');

-- ---------- customs: only a regime that the rule names ----------
select t.refused('equipment', 'home use was not opened', t.k_in('EQD-0', 'EQ-S1', jsonb_build_array(t.k_line('Q-PRESS', 1))), 'no approved rule lets Q-PRESS come in under this customs regime');
do $$ begin perform t.do(t.k_in('EQD-1', 'EQ-S1', jsonb_build_array(t.k_line('Q-PRESS', 4)), jsonb_build_object('regime', 'FREE_ZONE', 'status', 'RELEASED', 'released_at', current_date - 20, 'lodged_at', current_date - 21, 'currency', 'EGP', 'tax_currency', 'EGP', 'fx_rate', 1))); end $$;
reset role;
delete from cst.declaration_tax where line_id = t.dline('EQD-1');
insert into cst.declaration_tax (line_id, tenant_id, tax_type, base, amount, is_estimate, paid_amount) select t.dline('EQD-1'), t.id('NILE'), 'DUTY', 0, 4000, false, 0;
set role authenticated;
select t.as_person('manager');
select t.ok('equipment', 'the free zone was: the machines can be listed', exists (select 1 from jsonb_array_elements(public.fn_tad_machines() -> 'lines') l where l ->> 'declaration_no' = 'EQD-1' and (l ->> 'left')::numeric = 4));
select t.refused('equipment', 'they are not received as stock', t.receive_no('EQD-1'), 'followed piece by piece');

-- ---------- piece by piece ----------
do $$ begin perform t.do(t.piece('EQD-1', 'Loom A', '{"units": 1, "serial_no": "SN-A"}')); perform t.do(t.piece('EQD-1', 'Loom B', '{"units": 1, "serial_no": "SN-B"}')); end $$;
select t.refused('equipment', 'one serial number is one machine', t.piece('EQD-1', 'Loom C', '{"units": 1, "serial_no": "sn-a"}'), 'in the list already');
select t.refused('equipment', 'not more pieces than came', t.piece('EQD-1', 'Loom C', '{"units": 3}'), 'Only 2 of this import line');
do $$ begin perform t.do(t.piece('EQD-1', 'Looms C', '{"units": 2}')); end $$;
select t.refused('equipment', 'then the line is used up', t.piece('EQD-1', 'Loom D', '{"units": 1}'), 'already in the list');
select t.ok('equipment', 'each piece has its part of the duty, and a zone has no charge by the month', (select (x ->> 'duty')::numeric = 1000 and x ->> 'charge' is null from t.piece_row('Loom A') x) and (t.piece_row('Looms C') ->> 'duty')::numeric = 2000, t.piece_row('Loom A')::text);
select t.refused('equipment', 'a module that is off', 'do $x$ begin perform public.fn_module_save(''FZN'', false); perform t.do(t.piece_again(''Loom A'', ''{}'')); end $x$', 'switched off');

select t.refused('wrong input', 'a move of a machine without its place', t.moved('Loom A', 'MOVED', ' '), 'where the machine is');
select t.refused('equipment', 'a move of tomorrow', t.moved('Loom A', 'MOVED', 'Hall 1', jsonb_build_object('happened_on', current_date + 1)), 'in the future');
select t.refused('equipment', 'or before it came', t.moved('Loom A', 'MOVED', 'Hall 1', jsonb_build_object('happened_on', current_date - 30)), 'cannot be before');
select t.refused('equipment', 'an unknown kind of move', t.moved('Loom A', 'SOLD', 'Hall 1'), 'what happened');
reset role;
select t.breaks('record where a machine is', 'manager', t.moved('Loom A', 'MOVED', 'Hall 1', '{"paper_no": "MV-1"}'), 'cst.machine_move', '{cst.machine_move}');
select t.refused('equipment', 'a move is never changed', format('update cst.machine_move set place = ''Hall 9'' where machine_id = %L', t.piece_id('Loom A')), 'append-only');
set role authenticated;
select t.as_person('manager');
select t.refused('again', 'the same move of a machine twice', t.moved('Loom A', 'MOVED', 'Hall 1'), 'there already');
do $$ begin perform t.do(t.moved('Loom A', 'COUNTED', 'Hall 1')); end $$;
select t.ok('works', 'the list tells where a machine is, with every move', (select x ->> 'place' = 'Hall 1' and jsonb_array_length(x -> 'moves') = 2 and x #>> '{moves,1,paper_no}' = 'MV-1' from t.piece_row('Loom A') x));
select t.as_person('purchaser');
select t.refused('no right', 'an internal user moves a machine', t.moved('Loom A', 'MOVED', 'Hall 2'), 'Only a manager');
select t.as_person('other_manager');
select t.refused('equipment', 'another organization does not move it', t.moved('Loom A', 'MOVED', 'Hall 2'), 'Machine not found|switched off');
select t.as_person('manager');

-- ---------- missing: it does not leave, and its duty stays owed ----------
select t.refused('equipment', 'missing without a word', t.moved('Loom B', 'MISSING', null), 'what happened');
select t.refused('equipment', 'found, though never missing', t.moved('Loom B', 'FOUND', 'Hall 1'), 'not missing');
do $$ begin perform t.do(t.moved('Loom B', 'MISSING', null, '{"note": "Not there at the count"}')); end $$;
select t.refused('equipment', 'a missing machine is not moved', t.moved('Loom B', 'MOVED', 'Hall 2'), 'found first');
select t.refused('equipment', 'nor exported', t.piece_again('Loom B', jsonb_build_object('left_how', 'RE_EXPORTED', 'left_on', current_date, 'left_ref', 'EQX-1')), 'missing');
reset role;
select t.ok('equipment', 'the duty of all four is still held', (select o.suspended = 4000 from cst.fn_obligations(t.id('NILE'), t.dline('EQD-1')) o where o.component = 'DUTY'));
set role authenticated;
select t.as_person('manager');
select t.ok('equipment', 'the import line adds up: declared, here, missing', (select (b ->> 'declared')::numeric = 4 and (b ->> 'here')::numeric = 3 and (b ->> 'missing')::numeric = 1 from jsonb_array_elements(public.fn_tad_machines() -> 'balance') b where b ->> 'declaration_no' = 'EQD-1'));

-- ---------- out: only with an export declaration that names its own import line ----------
create function pg_temp.out_sql(no text, n numeric) returns text language sql stable as $$ select t.dec_out(no, 'x', jsonb_build_object('regime', 'RE_EXPORT', 'original_ids', jsonb_build_array(t.decl('EQD-1')), 'lines', jsonb_build_array(t.k_line('Q-PRESS', n, jsonb_build_object('sources', jsonb_build_array(t.k_from('import_line', t.dline('EQD-1'), n))))))) $$;
select t.refused('equipment', 'a machine leaves with a declaration, not with a word', t.piece_again('Loom A', jsonb_build_object('left_how', 'RE_EXPORTED', 'left_on', current_date, 'left_ref', 'EQX-1')), 'does not take this machine out of its own import line');
select t.refused('equipment', 'the missing one cannot be declared out', pg_temp.out_sql('EQX-1', 4), 'only 3 of import EQD-1');
do $$ begin perform t.do(pg_temp.out_sql('EQX-1', 1)); perform t.do(t.piece_again('Loom A', jsonb_build_object('left_how', 'RE_EXPORTED', 'left_on', current_date, 'left_ref', 'EQX-1'))); end $$;
select t.ok('equipment', 'exported again, a quarter of the duty is no longer held', (select x ->> 'left_ref' = 'EQX-1' from t.piece_row('Loom A') x));
reset role;
select t.ok('equipment', 'and the rest is', (select o.suspended = 3000 from cst.fn_obligations(t.id('NILE'), t.dline('EQD-1')) o where o.component = 'DUTY'), (select jsonb_agg(o)::text from cst.fn_obligations(t.id('NILE'), t.dline('EQD-1')) o));
select t.ok('equipment', 'the machine that left is bound to the line of that export', (select x.export_line_id = t.dline('EQX-1') from cst.machine_stay x where x.id = t.piece_id('Loom A')));
set role authenticated;
select t.as_person('manager');
select t.refused('equipment', 'one declared piece carries out one piece', t.piece_again('Looms C', jsonb_build_object('left_how', 'RE_EXPORTED', 'left_on', current_date, 'left_ref', 'EQX-1')), 'does not take this machine');
select t.refused('equipment', 'what left does not move any more', t.moved('Loom A', 'MOVED', 'Hall 3'), 'left on');
select t.ok('equipment', 'the two that are here can still be declared', (select (c ->> 'left')::numeric = 2 from jsonb_array_elements(public.fn_declaration_choices(jsonb_build_object('direction', 'EXPORT', 'search', 'EQD-1')) -> 'custody') c where c ->> 'import_no' = 'EQD-1'), (public.fn_declaration_choices(jsonb_build_object('direction', 'EXPORT', 'search', 'EQD-1')) -> 'custody')::text);
do $$ begin perform t.do(t.moved('Loom B', 'FOUND', 'Hall 2')); perform t.do(pg_temp.out_sql('EQX-2', 2)); perform t.do(t.piece_again('Looms C', jsonb_build_object('left_how', 'RE_EXPORTED', 'left_on', current_date, 'left_ref', 'EQX-2'))); end $$;

-- ---------- staying for good, and disposal ----------
select t.refused('equipment', 'to stay, it needs the release that another person approves', t.piece_again('Loom B', jsonb_build_object('left_how', 'FINAL_RELEASE', 'left_on', current_date, 'left_ref', 'X')), 'release for the local market');
select t.refused('equipment', 'who listed it does not record its disposal', t.piece_again('Loom B', jsonb_build_object('left_how', 'DISPOSED', 'left_on', current_date, 'left_ref', 'CUS-77')), 'Another person');
select t.as_person('approver');
do $$ begin perform t.do(t.piece_again('Loom B', jsonb_build_object('left_how', 'DISPOSED', 'left_on', current_date, 'left_ref', 'CUS-77'))); perform t.as_person('manager'); end $$;
select t.ok('equipment', 'at the end every piece of the import line has its way out', (select (b ->> 'here')::numeric = 0 and (b ->> 'missing')::numeric = 0 and (b ->> 're_exported')::numeric = 3 and (b ->> 'disposed')::numeric = 1 from jsonb_array_elements(public.fn_tad_machines() -> 'balance') b where b ->> 'declaration_no' = 'EQD-1'));
reset role;
select t.ok('equipment', 'and no duty is held for it any more', (select o.suspended = 0 and o.outstanding = 0 from cst.fn_obligations(t.id('NILE'), t.dline('EQD-1')) o where o.component = 'DUTY'));
set role authenticated;

-- ---------- a rule that is taken back holds what has not left ----------
select t.as_person('manager');
do $$ begin perform t.k_order('PO', 'EQ-2', jsonb_build_array(t.o_line(1, 'Q-PRESS', 2))); perform t.do(t.use_of('EQ-2', 1, 'CONTRACT')); perform t.k_ship('EQ-S2', 'PO', 'EQ-2', 2); perform t.do(t.eq_step('EQUIPMENT', 'CONTRACT', 'WITHDRAW', 'Contract ended')); end $$;
select t.ok('equipment', 'without its rule the shipment waits', t.holds('EQ-S2') ~ 'CLASS_NOT_OPENED', t.holds('EQ-S2'));
do $$ begin perform t.do(t.eq_rule('SAMPLE', 'TRIAL', '{HOME_USE}')); end $$;
reset role;
update ops.order_control set from_day = current_date + 1 where tenant_id = t.id('NILE'); -- the older tests with two people declare goods without an order
