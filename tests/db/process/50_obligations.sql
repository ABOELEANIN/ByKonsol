-- What is owed to customs, its ledger, the cover by guarantees, releases for the local market and temporary imports (programme V6.0, sections 17 to 19, 26 and 27).
set client_min_messages = warning;
insert into public.modules (code, name, direction, scope, family) select c::public.module_code, c, 'INBOUND', 'FOREIGN', 'COMPLIANCE' from unnest(array['TMP', 'TAD']) c where not exists (select 1 from public.modules m where m.code::text = c);
create function t.rpc(fn text, p jsonb) returns text language sql stable as $$ select format('select public.%I(%L)', fn, p) $$;
-- an import whose duty and VAT are fixed, in one currency
create function t.owed(no text, kg numeric, duty numeric, vat numeric, more jsonb default '{}', paid boolean default false) returns void language plpgsql security definer as $$ begin
  perform t.import(no, kg, 1000, '{"regime": "HOME_USE"}' || more);
  update cst.declaration set currency = 'EGP', tax_currency = 'EGP' where id = t.decl(no);
  delete from cst.declaration_tax where line_id = t.dline(no);
  insert into cst.declaration_tax (line_id, tenant_id, tax_type, base, amount, is_estimate, paid_amount) select t.dline(no), t.id('NILE'), x.k, 1000, x.n, false, case when paid then x.n end from (values ('DUTY', duty), ('VAT', vat)) x (k, n);
end $$;
create function t.o(no text, part text default 'DUTY') returns jsonb language sql as $$ select p from jsonb_array_elements(public.fn_obl_home(false) -> 'lines') l cross join jsonb_array_elements(l -> 'parts') p where l ->> 'declaration_no' = no and p ->> 'component' = part $$;
create function t.on(no text, col text, part text default 'DUTY') returns numeric language sql as $$ select (t.o(no, part) ->> col)::numeric $$;
create function t.lmove(no text, kind text, amount numeric, ref text, more jsonb default '{}') returns text language sql stable as $$ select t.rpc('fn_obl_move_save', jsonb_build_object('line_id', t.dline(no), 'component', 'DUTY', 'kind', kind, 'amount', amount, 'reference', ref) || more) $$;
create function t.lid(ref text) returns bigint language sql stable security definer as $$ select max(id) from cst.obligation_move where reference = ref $$;
create function t.lstep(ref text, action text, note text default null) returns text language sql stable as $$ select t.rpc('fn_obl_move_step', jsonb_build_object('id', t.lid(ref), 'action', action, 'note', note)) $$;
create function t.agreed(ref text) returns void language plpgsql as $$ begin perform t.as_person('approver'); perform t.do(t.lstep(ref, 'APPROVE')); perform t.as_person('manager'); end $$;
create function t.lotof(no text) returns goods_services.lot language sql stable security definer as $$ select z from goods_services.lot z where z.declaration_line_id = t.dline(no) limit 1 $$;
create function t.rm(no text) returns cst.regime_move language sql stable security definer as $$ select m from cst.regime_move m where m.move_no = no $$;
create function t.rel(no text, icd text, kg numeric, more jsonb default '{}') returns text language sql stable as $$ select t.rpc('fn_rgm_save', jsonb_build_object('move_no', no, 'item_code', (t.lotof(icd)).item_code, 'lot_no', (t.lotof(icd)).lot_no, 'qty', kg, 'authority_no', 'AUTH-1', 'authority_on', current_date - 5) || more) $$;
create function t.rel_step(no text, action text, note text default null) returns text language sql stable as $$ select t.rpc('fn_rgm_step', jsonb_build_object('id', (t.rm(no)).id, 'action', action, 'note', note)) $$;
create function t.rel_paper(no text) returns void language sql security definer as $$ insert into cst.paper (tenant_id, about, about_id, kind, file_name, storage_path) select t.id('NILE'), 'REGIME_MOVE', (t.rm(no)).id, 'DECISION', 'paper.pdf', t.id('NILE') || '/papers/' || (t.rm(no)).id || '/paper.pdf' $$;
create function t.longer(no text, until_day date, permit text, more jsonb default '{}') returns text language sql stable as $$ select t.rpc('fn_tad_extension_save', jsonb_build_object('machine_id', t.machine_id(no), 'until_day', until_day, 'permit_no', permit) || more) $$;
create function t.not_longer(permit text, note text default 'typed wrong') returns text language sql stable security definer as $$ select format('select public.fn_tad_extension_undo(%s, %L)', max(e.id), $2) from cst.machine_extension e where e.permit_no = $1 $$;
create function t.treat(part text, more jsonb default '{}') returns text language sql stable as $$ select t.rpc('fn_obl_treatment_save', jsonb_build_object('component', part, 'accounting', 'RECEIVABLE', 'recovery', 'YES', 'account', '1400', 'basis', 'VAT return', 'valid_from', current_date - 100) || more) $$;
set role authenticated;

select t.as_person('manager');
do $$ begin perform public.fn_module_save('TAD', true); perform public.fn_module_save('TMP', true); end $$;
do $$ begin
  perform t.owed('OB-1', 100, 500, 700, '{"regime": "TEMP_ADMISSION"}'); perform t.do(t.receive_no('OB-1'));
  perform t.owed('OB-2', 100, 1000, 1400);
end $$;

-- what is owed, each question on its own
select t.ok('obligations', 'suspended duty is owed and guaranteed for, but not due now', t.on('OB-1', 'assessed') = 500 and t.on('OB-1', 'outstanding') = 500 and t.on('OB-1', 'suspended') = 500 and t.on('OB-1', 'payable') = 0 and t.on('OB-1', 'suspended', 'VAT') = 700, t.o('OB-1')::text);
select t.ok('obligations', 'home use: what is not paid is due, and an unknown payment says so', t.on('OB-2', 'payable') = 1000 and t.on('OB-2', 'suspended') = 0 and (t.o('OB-2') ->> 'paid_known')::boolean = false, t.o('OB-2')::text);

-- the ledger
select t.refused('wrong input', 'a change of an obligation without its line', t.lmove('NONE', 'INCREASE', 5, 'L-0'), 'line of an import');
select t.refused('wrong input', 'a change of an obligation of 0', t.lmove('OB-2', 'INCREASE', 0, 'L-0'), 'above 0');
select t.refused('wrong input', 'a change of an obligation without a paper', t.lmove('OB-2', 'INCREASE', 5, ' '), 'receipt or the decision');
select t.refused('wrong input', 'a deferral without its last day', t.lmove('OB-2', 'DEFERRAL', 5, 'L-0'), 'until which customs waits');
select t.refused('wrong input', 'a rate below 0', t.lmove('OB-2', 'INCREASE', 5, 'L-0', '{"rate_pct": -1}'), 'basis and the rate');
reset role;
select t.breaks('write down a change of an obligation', 'manager', t.lmove('OB-2', 'PAYMENT', 600, 'REC-1'), 'cst.obligation_move', '{cst.obligation_move}');
set role authenticated;
select t.refused('again', 'the same receipt for one charge', t.lmove('OB-2', 'PAYMENT', 600, 'rec-1'), 'already recorded');
select t.ok('obligations', 'a change counts only when a second person agreed', t.on('OB-2', 'paid') = 0);
select t.refused('obligations', 'the one who wrote a change down does not approve it', t.lstep('REC-1', 'APPROVE'), 'Another person');
reset role;
select t.breaks('approve a change of an obligation', 'approver', t.lstep('REC-1', 'APPROVE'), 'cst.obligation_move', '{cst.obligation_move}');
set role authenticated;
select t.refused('again', 'approve a change of an obligation twice', t.lstep('REC-1', 'APPROVE'), 'already decided');
select t.as_person('manager');
select t.ok('obligations', 'a payment lowers what is due', t.on('OB-2', 'paid') = 600 and t.on('OB-2', 'payable') = 400, t.o('OB-2')::text);
do $$ begin
  perform t.do(t.lmove('OB-2', 'INCREASE', 200, 'DEC-1', '{"basis": 2000, "rate_pct": 10, "rule": "Decision 1"}')); perform t.agreed('DEC-1');
  perform t.do(t.lmove('OB-2', 'DEFERRAL', 150, 'DEC-2', jsonb_build_object('until_day', current_date + 20))); perform t.agreed('DEC-2');
  perform t.do(t.lmove('OB-2', 'DISPUTE', 100, 'DEC-3')); perform t.agreed('DEC-3');
end $$;
select t.ok('obligations', 'increase, deferral and dispute each have their own column', t.on('OB-2', 'outstanding') = 600 and t.on('OB-2', 'deferred') = 150 and t.on('OB-2', 'payable') = 450 and t.on('OB-2', 'disputed') = 100, t.o('OB-2')::text);
do $$ begin perform t.do(t.lmove('OB-2', 'PAYMENT', 601, 'REC-2')); end $$;
select t.as_person('approver');
select t.refused('obligations', 'nobody pays more than is open', t.lstep('REC-2', 'APPROVE'), 'Only 600');
select t.refused('obligations', 'a refusal says why', t.lstep('REC-2', 'REFUSE'), 'Enter the reason');
do $$ begin perform t.do(t.lstep('REC-2', 'REFUSE', 'one too much')); end $$;
select t.as_person('manager');
do $$ begin perform t.do(t.lmove('OB-2', 'PAYMENT', 100, 'REC-2')); perform t.do(t.lmove('OB-2', 'DISPUTE_END', 101, 'DEC-4')); perform t.do(t.lmove('OB-2', 'REDUCTION', 50, 'DEC-5')); perform t.do(t.lmove('OB-2', 'EXEMPTION', 50, 'DEC-6')); perform t.do(t.lmove('OB-2', 'DISCHARGE', 100, 'DEC-7')); end $$;
select t.as_person('approver');
select t.refused('obligations', 'nor ends more than is in dispute', t.lstep('DEC-4', 'APPROVE'), 'Only 100');
select t.as_person('manager');
do $$ begin perform t.agreed('REC-2'); perform t.agreed('DEC-5'); perform t.agreed('DEC-6'); perform t.agreed('DEC-7'); end $$;
select t.ok('obligations', '1,000 + 200 − 50 − 50 − 700 − 100 = 300', t.on('OB-2', 'outstanding') = 300 and t.on('OB-2', 'paid') = 700, t.o('OB-2')::text);
select t.refused('wrong input', 'a reversal without a reason', t.rpc('fn_obl_move_save', jsonb_build_object('reverses_id', t.lid('REC-2'))), 'Enter the reason');
do $$ begin perform t.do(t.rpc('fn_obl_move_save', jsonb_build_object('reverses_id', t.lid('REC-2'), 'note', 'bank sent it back'))); end $$;
select t.refused('again', 'one change is reversed twice', t.rpc('fn_obl_move_save', jsonb_build_object('reverses_id', (select min(id) from cst.obligation_move where reference = 'REC-2' and status = 'APPROVED'), 'note', 'x')), 'already recorded');
select t.ok('obligations', 'a reversal waits for the second person too', t.on('OB-2', 'paid') = 700);
do $$ begin perform t.agreed('REC-2'); end $$;
select t.ok('obligations', 'then the payment does not count any more, and both rows stay', t.on('OB-2', 'paid') = 600 and t.on('OB-2', 'outstanding') = 400 and (select count(*) = 3 from cst.obligation_move where reference = 'REC-2'), t.o('OB-2')::text);
select t.ok('obligations', 'additional charges stand beside the duty, never in it', (select t.on('OB-2', 'outstanding', 'MONTHLY_CHARGE') is null));
do $$ begin perform t.do(t.lmove('OB-2', 'INCREASE', 60, 'MC-1', '{"component": "MONTHLY_CHARGE"}')); perform t.agreed('MC-1'); end $$;
select t.ok('obligations', 'and have an amount of their own', t.on('OB-2', 'payable', 'MONTHLY_CHARGE') = 60 and t.on('OB-2', 'outstanding') = 400);
reset role;
select t.refused('obligations', 'the ledger is never changed, not even by the owner of the table', 'update cst.obligation_move set amount = 1 where reference = ''REC-1''', 'never changed');
select t.refused('obligations', 'nor emptied', 'delete from cst.obligation_move where reference = ''REC-1''', 'never changed');
set role authenticated;

-- the treatment of each charge
select t.refused('wrong input', 'a treatment that stands on nothing', t.treat('VAT', '{"basis": ""}'), 'stands on');
select t.refused('wrong input', 'a treatment without the accounting', t.treat('VAT', '{"accounting": null}'), 'Choose the charge');
select t.ok('obligations', 'nothing is said about recovery before somebody decided', t.o('OB-2', 'VAT') ->> 'recovery' is null);
reset role;
select t.breaks('set the treatment of a charge', 'manager', t.treat('VAT'), 'cst.obligation_treatment', '{cst.obligation_treatment}');
set role authenticated;
select t.refused('again', 'two treatments from one day', t.treat('VAT'), 'already starts');
do $$ begin perform t.do(t.treat('VAT', '{"regime": "TEMP_ADMISSION", "accounting": "MEMO", "recovery": "NO"}')); end $$;
select t.ok('obligations', 'a treatment of one regime goes before the general one, and duty is not treated as VAT', t.o('OB-2', 'VAT') ->> 'recovery' = 'YES' and t.o('OB-1', 'VAT') ->> 'recovery' = 'NO' and t.o('OB-2') ->> 'recovery' is null);

-- guarantees cover, they do not pay
do $$ begin
  perform t.do(t.rcv('guarantee', jsonb_build_object('guarantee_no', 'LG-OB', 'kind', 'BANK', 'currency', 'EGP', 'amount', 1000, 'issued_on', current_date - 30, 'expires_on', current_date + 300, 'beneficiary', 'Customs of Alexandria', 'renew_on', current_date + 270, 'charges', 12.5)));
  perform t.do(t.gmove('LG-OB', 'USE', jsonb_build_object('amount', 900, 'declaration_id', t.decl('OB-1'), 'moved_on', current_date)));
end $$;
create function pg_temp.cover(no text) returns jsonb language sql as $$ select c from jsonb_array_elements(public.fn_obl_home() -> 'cover') c where c ->> 'declaration_no' = no $$;
select t.ok('obligations', 'a guarantee of 900 leaves 300 of 1,200 open and lowers nothing', (select (c ->> 'needed')::numeric = 1200 and (c ->> 'covered')::numeric = 900 and (c ->> 'unsecured')::numeric = 300 from pg_temp.cover('OB-1') c) and t.on('OB-1', 'outstanding') = 500, pg_temp.cover('OB-1')::text);
select t.ok('obligations', 'who the guarantee is for, what it costs and when to renew it are kept', (select g ->> 'beneficiary' = 'Customs of Alexandria' and (g ->> 'charges')::numeric = 12.5 and (g ->> 'renew_on')::date = current_date + 270 from t.gua('LG-OB') g));
select t.refused('wrong input', 'a guarantee renewed before it was issued', t.rcv('guarantee', jsonb_build_object('guarantee_no', 'LG-X', 'kind', 'BANK', 'currency', 'EGP', 'amount', 1, 'issued_on', current_date, 'renew_on', current_date - 1)), 'renewed before');

-- release for the local market: 40 of 100 kg
do $$ begin perform t.owed('OB-1L', 40, 210, 290, jsonb_build_object('released_at', current_date - 2, 'lodged_at', current_date - 3), true); perform t.owed('OB-1M', 41, 210, 290, '{}', true); perform t.owed('OB-1N', 40, 210, 290); end $$;
select t.refused('wrong input', 'a release for the local market without a number', t.rel('', 'OB-1', 40), 'Enter a number');
select t.refused('wrong input', 'a release of 0', t.rel('RL-1', 'OB-1', 0), 'more than 0');
select t.refused('regime moves', 'more than the lot has', t.rel('RL-1', 'OB-1', 101), 'Only 100');
select t.refused('regime moves', 'a credit that stands on nothing', t.rel('RL-1', 'OB-1', 40, '{"credit": 5}'), 'credit stands on');
select t.refused('regime moves', 'a lot that is no longer in custody', t.rpc('fn_rgm_save', '{"move_no": "RL-1", "item_code": "C-MAT", "lot_no": "NONE", "qty": 1}'), 'Choose a lot');
reset role;
select t.breaks('prepare a release for the local market', 'manager', t.rel('RL-1', 'OB-1', 40), 'cst.regime_move', '{cst.regime_move}');
set role authenticated;
select t.refused('again', 'two releases with one number', t.rel('RL-1', 'OB-1', 10), 'already used');
select t.refused('regime moves', 'what one release keeps cannot be planned again', t.rel('RL-2', 'OB-1', 61), 'Only 60');
select t.refused('regime moves', 'the authority has to have approved it', t.rel_step('RL-1', 'APPROVE'), 'Add the document');
do $$ begin perform t.rel_paper('RL-1'); end $$;
select t.refused('regime moves', 'the one who prepared a release does not approve it', t.rel_step('RL-1', 'APPROVE'), 'Another person');
reset role;
select t.breaks('approve a release for the local market', 'approver', t.rel_step('RL-1', 'APPROVE'), 'cst.regime_move', '{cst.regime_move}');
set role authenticated;
select t.refused('again', 'approve a release for the local market twice', t.rel_step('RL-1', 'APPROVE'), 'not possible now');
select t.refused('regime moves', 'its paper stays', format('select public.fn_cst_paper_remove(%s, ''x'')', (select id from cst.paper where about_id = (t.rm('RL-1')).id)), 'stands on this document');
select t.refused('regime moves', 'nothing leaves without a new declaration', t.rel_step('RL-1', 'FINISH'), 'new declaration');
do $$ begin perform t.do(t.rel('RL-1', 'OB-1', 99, jsonb_build_object('id', (t.rm('RL-1')).id, 'new_line_id', t.dline('OB-1M')))); end $$;
select t.ok('regime moves', 'once approved, quantity and authority stay as they were', (t.rm('RL-1')).qty = 40 and (t.rm('RL-1')).status = 'APPROVED');
select t.refused('regime moves', 'the new declaration is for the same quantity', t.rel_step('RL-1', 'FINISH'), 'has to be for 40 KG');
do $$ begin perform t.do(t.rel('RL-1', 'OB-1', 40, jsonb_build_object('id', (t.rm('RL-1')).id, 'new_line_id', t.dline('OB-1N')))); end $$;
select t.refused('regime moves', 'duty and VAT are paid first', t.rel_step('RL-1', 'FINISH'), 'Enter the duty and the VAT paid');
do $$ begin perform t.do(t.rel('RL-1', 'OB-1', 40, jsonb_build_object('id', (t.rm('RL-1')).id, 'new_line_id', t.dline('OB-1L')))); end $$;
select t.refused('regime moves', 'one declaration line releases one time', t.rel('RL-3', 'OB-1', 40, jsonb_build_object('new_line_id', t.dline('OB-1L'))), 'already used');
reset role;
select t.breaks('finish a release for the local market', 'manager', t.rel_step('RL-1', 'FINISH'), 'goods_services.custody_release', '{cst.regime_move,goods_services.custody_release}');
set role authenticated;
select t.refused('again', 'one release is finished twice', t.rel_step('RL-1', 'FINISH'), 'not possible now');
select t.ok('regime moves', '60 kg stay in custody, and the first declaration is as it was', t.balance('OB-1') = 60 and (select regime = 'TEMP_ADMISSION' and status = 'RELEASED' from cst.declaration where id = t.decl('OB-1')));
select t.ok('regime moves', '40 % of the suspended duty is settled, 60 % stays', t.on('OB-1', 'discharged') = 200 and t.on('OB-1', 'suspended') = 300 and t.on('OB-1', 'outstanding') = 300, t.o('OB-1')::text);
select t.ok('regime moves', 'the new declaration is paid and owes nothing', t.on('OB-1L', 'outstanding') = 0);
select t.refused('regime moves', 'the goods are not received a second time', t.receive_no('OB-1L'), 'not received a second time');
select t.refused('regime moves', 'taking a release back needs a reason', t.rel_step('RL-1', 'REVERSE'), 'Enter the reason');
do $$ begin perform t.do(t.rel_step('RL-1', 'REVERSE', 'wrong lot')); end $$;
select t.ok('regime moves', 'taken back, all is in custody again and nothing is lost', t.balance('OB-1') = 100 and t.on('OB-1', 'suspended') = 500 and (t.rm('RL-1')).status = 'REVERSED' and (select count(*) = 2 from goods_services.custody_release r where r.lot_no = (t.lotof('OB-1')).lot_no));
do $$ begin perform t.do(t.rel('RL-4', 'OB-1', 100, jsonb_build_object('new_line_id', t.dline('OB-1L')))); perform t.do(t.rel_step('RL-4', 'WITHDRAW', 'not needed')); end $$;
select t.ok('regime moves', 'a withdrawn release keeps nothing', (select (l ->> 'free')::numeric = 100 from jsonb_array_elements(public.fn_rgm_home() -> 'lots') l where l ->> 'declaration_no' = 'OB-1'));

-- a temporary import: permit, longer stay, release for good
do $$ begin perform t.machine_in('TI-1', 3); perform t.owed('TI-1L', 1, 900, 100, '{}', true); end $$;
reset role; update cst.declaration set regime = 'TEMP_IMPORT' where id = t.decl('TI-1'); set role authenticated;
select t.refused('temporary imports', 'a temporary import does not go into stock', t.receive_no('TI-1'), 'followed as a machine');
do $$ begin perform t.do(t.machine('TI-1', jsonb_build_object('serial_no', 'SN-77', 'asset_code', 'A-1', 'permit_no', 'P-1', 'approved_until', current_date + 10))); end $$;
select t.ok('temporary imports', 'serial number, permit and last day are kept', (select x ->> 'serial_no' = 'SN-77' and x ->> 'permit_no' = 'P-1' and (x ->> 'until')::date = current_date + 10 and x ->> 'regime' = 'TEMP_IMPORT' from t.machine_row('TI-1') x));
select t.refused('wrong input', 'a longer stay without its paper', t.longer('TI-1', current_date + 100, ''), 'number of the paper');
select t.refused('temporary imports', 'a longer stay is longer', t.longer('TI-1', current_date + 10, 'P-2'), 'may already stay');
reset role;
select t.breaks('let a machine stay longer', 'manager', t.longer('TI-1', current_date + 100, 'P-2'), 'cst.machine_extension', '{cst.machine_extension}');
set role authenticated;
select t.refused('again', 'the same longer stay twice', t.longer('TI-1', current_date + 100, 'P-2'), 'may already stay');
select t.ok('temporary imports', 'the last day is told like every other', exists (select 1 from jsonb_array_elements(t.home('deadlines')) x where x ->> 'kind' = 'MACHINE' and (x ->> 'due')::date = current_date + 100));
select t.refused('wrong input', 'take a longer stay back without a reason', t.not_longer('P-2', ''), 'Enter the reason');
reset role;
select t.breaks('take a longer stay back', 'manager', t.not_longer('P-2'), 'cst.machine_extension', '{cst.machine_extension}');
set role authenticated;
select t.refused('again', 'a longer stay is taken back twice', t.not_longer('P-2'), 'already taken back');
select t.ok('temporary imports', 'then the day of the permit counts again', (t.machine_row('TI-1') ->> 'until')::date = current_date + 10);
select t.ok('temporary imports', 'the share paid for the month of the release is proposed as a credit: 2 % of 1,000', (select (x ->> 'credit')::numeric = 20 from jsonb_array_elements(public.fn_rgm_home() -> 'machines') x where x ->> 'name' = 'Press TI-1'));
do $$ begin
  perform t.do(t.rpc('fn_rgm_save', jsonb_build_object('move_no', 'RM-1', 'machine_id', t.machine_id('TI-1'), 'authority_no', 'AUTH-2', 'authority_on', current_date - 1, 'new_line_id', t.dline('TI-1L'), 'credit', 20, 'credit_basis', 'Article 34')));
  perform t.rel_paper('RM-1'); perform t.as_person('approver'); perform t.do(t.rel_step('RM-1', 'APPROVE')); perform t.do(t.rel_step('RM-1', 'FINISH')); perform t.as_person('manager');
end $$;
select t.ok('temporary imports', 'released for good, the monthly charge stops and the suspended duty is settled', (select x ->> 'left_how' = 'FINAL_RELEASE' and x ->> 'left_ref' = 'TI-1L' from t.machine_row('TI-1') x) and t.on('TI-1', 'outstanding') = 0, t.o('TI-1')::text);
select t.ok('temporary imports', 'the credit that customs accepted lowers what is owed on the new declaration', t.on('TI-1L', 'reduced') = 20, t.o('TI-1L')::text);
select t.refused('temporary imports', 'a machine released for good is not changed by hand', t.machine('TI-1', jsonb_build_object('id', t.machine_id('TI-1'))), 'Take the release back first');
select t.refused('temporary imports', 'nor taken out', t.unmachine('TI-1'), 'Take back the release');
select t.refused('temporary imports', 'and stays no longer', t.longer('TI-1', current_date + 500, 'P-3'), 'already left');
do $$ begin perform t.do(t.rel_step('RM-1', 'REVERSE', 'typed wrong')); end $$;
select t.ok('temporary imports', 'taken back, the credit does not count any more', t.on('TI-1L', 'reduced') = 0, t.o('TI-1L')::text);
select t.ok('temporary imports', 'taken back, it is in the country again', t.machine_row('TI-1') ->> 'left_on' is null);
do $$ begin perform public.fn_module_save('TAD', false); end $$;
select t.ok('temporary imports', 'the machines are there with one of the two modules', (public.fn_tad_machines() ->> 'on')::boolean);
do $$ begin perform public.fn_module_save('TMP', false); end $$;
select t.refused('temporary imports', 'and are not changed when both are off', t.longer('TI-1', current_date + 500, 'P-4'), 'switched off');
do $$ begin perform public.fn_module_save('TAD', true); perform public.fn_module_save('TMP', true); perform t.do(t.longer('TI-1', current_date + 50, 'P-5')); end $$;

-- who may what
select t.as_person('purchaser');
select t.refused('no right', 'an internal user writes down a change of an obligation', t.lmove('OB-2', 'PAYMENT', 1, 'X-1'), 'Only a manager');
select t.refused('no right', 'an internal user approves a change of an obligation', t.lstep('DEC-4', 'APPROVE'), 'Only a manager');
select t.refused('no right', 'an internal user sets the treatment of a charge', t.treat('DUTY'), 'Only a manager');
select t.refused('no right', 'an internal user prepares a release for the local market', t.rel('RL-9', 'OB-1', 1), 'Only a manager');
select t.refused('no right', 'an internal user approves a release for the local market', t.rel_step('RL-1', 'APPROVE'), 'Only a manager');
select t.refused('no right', 'an internal user finishes a release for the local market', t.rel_step('RL-1', 'FINISH'), 'Only a manager');
select t.refused('no right', 'an internal user lets a machine stay longer', t.longer('TI-1', current_date + 900, 'P-9'), 'Only a manager');
select t.refused('no right', 'an internal user takes a longer stay back', t.not_longer('P-5'), 'Only a manager');
select t.refused('obligations', 'nor opens the list', 'select public.fn_obl_home()', 'Only a manager');
select t.ok('obligations', 'and sees no row of the ledger', (select count(*) = 0 from cst.obligation_move));
select t.as_person('other_manager');
select t.ok('obligations', 'another organization sees none of it', (select count(*) = 0 from cst.obligation_move) and (select count(*) = 0 from cst.regime_move) and jsonb_array_length(public.fn_obl_home(false) -> 'moves') = 0);
select t.as_person('manager');
reset role;
select t.ok('who did it', 'write down a change of an obligation', exists (select 1 from cst.obligation_move where reference = 'REC-1' and created_by = t.id('manager') and decided_by = t.id('approver')));
