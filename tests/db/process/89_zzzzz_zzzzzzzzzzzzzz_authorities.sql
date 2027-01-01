-- GOEIC and NTRA (docs/adr/0107): which goods wait, the flow of an authority, what customs may release, custody, last days, type approvals and IMEI numbers.
set client_min_messages = warning;
reset role;
select t.class(x, 'RAW') from unnest('{AU-STONE,AU-DYE,AU-PHONE,AU-HANDSET}'::text[]) x;
insert into md.hsc (row_key, hsc_code, tenant_id) select x, x, (select h.tenant_id from md.hsc h where h.row_key = '110100') from unnest('{680210,320411,851713,851714}'::text[]) x on conflict do nothing;
update goods_services.goods_services g set hs_code = v.hs, brand = v.brand, manufacturer_part_no = v.model, is_sellable = v.sell, base_uom = 'KG' from (values ('AU-STONE', '680210', null, null, false), ('AU-DYE', '320411', null, null, false), ('AU-PHONE', '851713', 'Telly', 'X-100', true), ('AU-HANDSET', '851714', 'Telly', 'H-1', true)) v (item, hs, brand, model, sell)
  where g.organization_uid = t.org('NILE') and g.item_code = v.item;
update cst.customs_authorization set valid_until = current_date + 90 where tenant_id = t.id('NILE') and kind = 'REGISTRATION' and ended_at is null and valid_until < current_date;
create function t.au(fn text, p jsonb) returns text language sql stable as $$ select format('select public.fn_authority_%s(%L)', fn, p) $$;
create function t.au_line(ship text, item text) returns uuid language sql stable security definer as $$ select g.id from cst.fn_goods_said(t.id(ship)) g where g.item = $2 order by g.id limit 1 $$;
create function t.au_id(c text) returns uuid language sql immutable as $$ select md5('authority ' || c)::uuid $$;
create function t.au_start(c text, ship text, who text, item text, qty numeric) returns text language sql stable as $$ select t.au('start', jsonb_build_object('id', t.au_id(c), 'shipment', t.id(ship), 'authority', who, 'lines', jsonb_build_array(jsonb_build_object('id', t.au_line(ship, item), 'quantity', qty)))) $$;
create function t.au_step(c text, s text, more jsonb default '{}') returns text language sql stable as $$ select t.au('step', jsonb_build_object('case', t.au_id(c), 'status', s, 'on', public.fn_today(), 'key', md5(c || s || more::text)::uuid, 'reference', 'REF-' || s) || more) $$;
create function t.au_got(c text) returns jsonb language sql stable as $$ select x from jsonb_array_elements(public.fn_authority_home() -> 'cases') x where x ->> 'id' = t.au_id(c)::text $$;
create function t.au_back(c text, why text default 'Wrong paper') returns text language sql stable as $$ select format('select public.fn_authority_step_back(%L, %L)', (select max((s ->> 'id')::bigint) from jsonb_array_elements(t.au_got(c) -> 'steps') s where s ->> 'back_why' is null), why) $$;
create function t.au_open(ship text, who text) returns jsonb language sql stable as $$ select coalesce(jsonb_agg(x), '[]') from jsonb_array_elements(public.fn_authority_home() -> 'open') x where x ->> 'shipment_id' = t.id(ship)::text and x ->> 'authority' = who $$;
create function t.au_free(ship text, item text) returns numeric language sql stable security definer as $$ select cst.fn_authority_free(t.au_line(ship, item)) $$;
create function t.au_days(c text) returns text language sql stable security definer as $$ select string_agg(d.kind || ' ' || (d.due - public.fn_today()), ', ' order by d.kind) from cst.fn_case_days(t.au_id(c)) d $$;
create function t.au_scope(hs text, more jsonb default '{}') returns text language sql stable as $$ select t.au('scope_save', jsonb_build_object('authority', 'GOEIC', 'hs', hs, 'basis', 'Test rule', 'goods', 'Goods of the test') || more) $$;
create function t.au_units(c text, item text, ship text, n text) returns text language sql stable as $$ select format('select public.fn_authority_units_save(%L, %L, %L)', t.au_id(c), t.au_line(ship, item), n) $$;
create function t.au_ship(k text, item text, qty numeric) returns void language plpgsql as $$ begin perform t.k_order('PO', k, jsonb_build_array(t.o_line(1, item, qty))); perform t.keep(k, t.go(t.from_sql(jsonb_build_array(jsonb_build_object('line_id', t.ol(k, 1), 'qty', qty))))::uuid); end $$;
create function t.au_decl(ship text, no text, item text, qty numeric, status text default 'RELEASED') returns text language sql stable as $$ select t.k_in(no, ship, jsonb_build_array(t.k_line(item, qty) || jsonb_build_object('hs_code', case item when 'AU-STONE' then '680210' else '851713' end)), jsonb_build_object('status', status, 'released_at', case when status = 'RELEASED' then current_date end, 'filed_by', 'NAFEZA')) $$;
-- a deferred rule speaks at the end of the work of one person
create function t.au_release(ship text, no text, item text, qty numeric) returns text language plpgsql as $$ declare r text := t.do(t.au_decl(ship, no, item, qty)); begin set constraints all immediate; set constraints all deferred; return r; end $$;
grant execute on all functions in schema t to public;

set role authenticated;
select t.as_person('manager');
do $$ begin perform t.au_ship('AU-1', 'AU-STONE', 100); perform t.au_ship('AU-2', 'AU-DYE', 80); perform t.au_ship('AU-3', 'AU-PHONE', 100); perform t.au_ship('AU-4', 'AU-STONE', 50); perform t.au_ship('AU-5', 'AU-STONE', 40); perform t.au_ship('AU-7', 'AU-HANDSET', 10); end $$;

-- ---------- which goods wait ----------
select t.ok('authorities', 'a whole HS code waits, and the list says why', t.au_open('AU-1', 'GOEIC') #> '{0}' @> '{"why": "LIST", "item": "AU-STONE", "left_over": 100}', t.au_open('AU-1', 'GOEIC')::text);
select t.ok('authorities', 'a rule about some goods of a code only asks', t.au_open('AU-2', 'GOEIC') #>> '{0,why}' = 'PART' and t.au_free('AU-2', 'AU-DYE') = 80 and t.au_open('AU-2', 'NTRA') = '[]', t.au_open('AU-2', 'GOEIC')::text);
select t.ok('authorities', 'a code of 6 digits meets a rule of 10: the whole rule when only zeros follow, otherwise a person is asked', t.au_open('AU-3', 'NTRA') #>> '{0,why}' = 'LIST' and t.au_open('AU-7', 'NTRA') #>> '{0,why}' = 'PART', (t.au_open('AU-3', 'NTRA') || t.au_open('AU-7', 'NTRA'))::text);
select t.ok('authorities', 'OPEN STEPS shows both', (select count(*) from jsonb_array_elements(public.fn_open_steps() -> 'open') s where s ->> 'step' = 'OPEN_AUTHORITY' and s ->> 'of' = t.id('AU-1')::text) = 1 and (select count(*) from jsonb_array_elements(public.fn_open_steps() -> 'open') s where s ->> 'step' = 'ASK_AUTHORITY' and s ->> 'of' = t.id('AU-2')::text) = 1);
select t.ok('authorities', 'the regulatory status of the shipment says what waits', t.eight('AU-1', 'REGULATORY') -> 'flow' @> '{"authority": "GOEIC", "code": "GOE_TO_REQUEST"}', t.eight('AU-1', 'REGULATORY')::text);
select t.refused('authorities', 'customs does not release goods that wait', $$ select t.au_release('AU-1', 'AU-D0', 'AU-STONE', 100) $$, 'AU-STONE waits for GOEIC: only 0 KG');

-- the list of HS codes
reset role;
set session_replication_role = replica;
update public.users set portal_role = 'super_admin' where id = t.id('platform');
set session_replication_role = origin;
set role authenticated;
select t.as_person('manager');
select t.refused('no right', 'a manager changes the HS codes of an authority', t.au_scope('6802'), 'Only the Portal Super Admin');
select t.as_person('platform');
select t.refused('wrong input', 'an HS code of an authority with letters', t.au_scope('68AB'), '2 to 12 digits');
select t.refused('authorities', 'nor without the goods it means', t.au_scope('6802', '{"goods": " "}'), 'goods that the rule means');
select t.refused('authorities', 'nor a last day before the first', t.au_scope('6802', '{"from": "2026-05-01", "to": "2026-04-01"}'), 'before the first day');
reset role;
select t.breaks('save an HS code of an authority', 'platform', t.au_scope('3204', jsonb_build_object('to', current_date - 1)), 'cst.authority_scope', '{cst.authority_scope}');
set role authenticated;
select t.as_person('platform');
select t.refused('again', 'the same HS code of an authority twice', t.au_scope('32.04'), 'stands in the list already');
select t.ok('works', 'the list shows the new HS code', exists (select 1 from jsonb_array_elements(public.fn_authority_scope()) x where x ->> 'hs' = '3204' and x ->> 'basis' = 'Test rule'));
select t.as_person('manager');
select t.ok('authorities', 'a rule that ended counts no more', t.au_open('AU-2', 'GOEIC') #>> '{0,why}' = 'PART');

-- ---------- how many days an authority gives (docs/adr/0115) ----------
select t.ok('authorities', 'everybody of Customs reads the days', jsonb_path_exists(public.fn_authority_day_list(), '$[*] ? (@.authority == "GOEIC" && @.kind == "SAMPLES" && @.days == 15 && @.food == 2)'), public.fn_authority_day_list()::text);
select t.refused('no right', 'a manager changes the days of an authority', t.au('day_save', '{"authority": "GOEIC", "kind": "SAMPLES", "days": 20, "source": "Letter"}'), 'Only the Portal Super Admin');
select t.as_person('two_factor_super');
select t.refused('wrong input', 'no days of an authority', t.au('day_save', '{"authority": "GOEIC", "kind": "SAMPLES", "days": 0, "source": "Letter"}'), 'whole number of days');
select t.refused('wrong input', 'days of an authority without a source', t.au('day_save', '{"authority": "GOEIC", "kind": "SAMPLES", "days": 20}'), 'Enter the source');
do $$ begin perform t.do(t.au('day_save', '{"authority": "GOEIC", "kind": "SAMPLES", "days": "20", "food": "", "source": " Letter "}')); end $$;
select t.ok('authorities', 'the days are changed for everybody', jsonb_path_exists(public.fn_authority_day_list(), '$[*] ? (@.kind == "SAMPLES" && @.days == 20 && @.food == null && @.source == "Letter")'), public.fn_authority_day_list()::text);
do $$ begin perform t.do(t.au('day_save', '{"authority": "GOEIC", "kind": "SAMPLES", "days": "15", "food": "2", "source": "GOEIC, rules of the inspection"}')); end $$;
select t.as_person('manager');

-- ---------- the flow ----------
select t.refused('wrong input', 'a flow of nothing', t.au('start', jsonb_build_object('id', t.au_id('X'), 'shipment', t.id('AU-1'), 'authority', 'GOEIC')), 'Choose the goods');
select t.refused('authorities', 'a flow with more than the shipment has', t.au_start('X', 'AU-1', 'GOEIC', 'AU-STONE', 101), 'more of AU-STONE than the shipment');
select t.refused('authorities', 'a flow of an authority without one', t.au_start('X', 'AU-1', 'NFSA', 'AU-STONE', 1), 'Choose the authority');
select t.as_person('w_auditor');
select t.refused('no right', 'an auditor opens the flow of an authority', t.au_start('X', 'AU-1', 'GOEIC', 'AU-STONE', 1), 'see this, not change it');
select t.ok('authorities', 'but the auditor sees the page', (public.fn_authority_home() ->> 'may')::boolean is false);
reset role;
select t.breaks('open the flow of an authority', 'manager', t.au_start('A', 'AU-1', 'GOEIC', 'AU-STONE', 60), 'cst.authority_case', '{cst.authority_case,cst.authority_case_line,cst.authority_step}');
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(t.au_start('A', 'AU-1', 'GOEIC', 'AU-STONE', 60)); end $$;
select t.ok('again', 'the same flow opened twice is one flow', (select count(*) from jsonb_array_elements(public.fn_authority_home() -> 'cases') x where x ->> 'id' = t.au_id('A')::text) = 1);
select t.ok('works', 'the flow begins with what has to be requested, and the rest still waits', t.au_got('A') ->> 'status' = 'GOE_TO_REQUEST' and (t.au_open('AU-1', 'GOEIC') #>> '{0,left_over}')::numeric = 40, t.au_open('AU-1', 'GOEIC')::text);

select t.refused('authorities', 'no result before the request', t.au_step('A', 'GOE_CONFORMING', '{"paper": "P"}'), 'Enter the request to the authority first');
select t.refused('wrong input', 'a status of an authority without its day', t.au_step('A', 'GOE_REQUESTED', '{"on": ""}'), 'Enter the day');
select t.refused('authorities', 'nor tomorrow', t.au_step('A', 'GOE_REQUESTED', jsonb_build_object('on', public.fn_today() + 1)), 'in the future');
select t.refused('authorities', 'nor without the number', t.au_step('A', 'GOE_REQUESTED', '{"reference": ""}'), 'Enter the number');
select t.refused('authorities', 'nor a status of another authority', t.au_step('A', 'NTR_REQUESTED'), 'Choose the status');
select t.refused('authorities', 'an appeal needs a refusal', t.au_step('A', 'GOE_APPEAL'), 'only after a refusal');
select t.as_person('w_auditor');
select t.refused('no right', 'an auditor enters a status of an authority', t.au_step('A', 'GOE_REQUESTED'), 'see this, not change it');
select t.as_person('other_manager');
select t.refused('authorities', 'another organization enters a status', t.au_step('A', 'GOE_REQUESTED'), 'was not found|switched off');
reset role;
select t.breaks('enter a status of an authority', 'manager', t.au_step('A', 'GOE_REQUESTED', jsonb_build_object('on', public.fn_today() - 6)), 'cst.authority_step', '{cst.authority_step}');
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(t.au_step('A', 'GOE_REQUESTED', jsonb_build_object('on', public.fn_today() - 6))); end $$;
select t.ok('again', 'the same status of an authority sent twice counts once', jsonb_array_length(t.au_got('A') -> 'steps') = 2);
select t.ok('works', 'the status of the flow is the newest one', t.au_got('A') @> '{"status": "GOE_REQUESTED", "meaning": "WAIT"}');
select t.refused('authorities', 'a day before the last status', t.au_step('A', 'GOE_VISUAL', jsonb_build_object('on', public.fn_today() - 7)), 'before the last status');
select t.refused('authorities', 'samples without their number', t.au_step('A', 'GOE_SAMPLES'), 'how many samples');
do $$ begin perform t.do(t.au_step('A', 'GOE_SAMPLES', jsonb_build_object('samples', 2, 'on', public.fn_today() - 5))); perform t.do(t.au_step('A', 'GOE_LAB', jsonb_build_object('laboratory', 'Lab 1', 'on', public.fn_today() - 4))); end $$;
select t.ok('authorities', 'the shipment shows the status of the authority', t.eight('AU-1', 'REGULATORY') #>> '{flow,code}' = 'GOE_TO_REQUEST' and public.fn_shipment_tab(t.id('AU-1'), 'APPROVALS') -> 'flows' @> '[{"status": "GOE_LAB"}]', public.fn_shipment_tab(t.id('AU-1'), 'APPROVALS')::text);

-- ---------- custody ----------
select t.refused('authorities', 'custody without the warehouse', t.au_step('A', 'GOE_CUSTODY'), 'Enter the warehouse');
do $$ begin perform t.do(t.au_step('A', 'GOE_CUSTODY', jsonb_build_object('place', 'Our warehouse', 'on', public.fn_today() - 3))); end $$;
select t.ok('authorities', 'goods under custody have two days to reach the warehouse', t.au_days('A') = 'MOVE -1' and (select count(*) from jsonb_array_elements(public.fn_open_steps() -> 'open') s where s ->> 'step' = 'AUTHORITY_MOVE') = 1, t.au_days('A'));
select t.ok('authorities', 'custody lets customs release that part, and no more', t.au_free('AU-1', 'AU-STONE') = 60);
select t.refused('authorities', 'the rest is not released with it', $$ select t.au_release('AU-1', 'AU-D1', 'AU-STONE', 61) $$, 'only 60 KG');
do $$ begin perform t.au_release('AU-1', 'AU-D1', 'AU-STONE', 60); end $$;
select t.refused('authorities', 'a custody that customs used is not taken back', t.au_back('A'), 'released these goods already');
select t.refused('wrong input', 'goods of a flow that came back before they arrived', t.au('days_save', jsonb_build_object('case', t.au_id('A'), 'back_on', public.fn_today())), 'after they arrived');
select t.refused('authorities', 'nor an arrival tomorrow', t.au('days_save', jsonb_build_object('case', t.au_id('A'), 'arrived_on', public.fn_today() + 1)), 'in the future');
select t.as_person('w_auditor');
select t.refused('no right', 'an auditor enters the days of a flow', t.au('days_save', jsonb_build_object('case', t.au_id('A'))), 'see this, not change it');
reset role;
select t.breaks('enter the days of a flow', 'manager', t.au('days_save', jsonb_build_object('case', t.au_id('A'), 'arrived_on', public.fn_today() - 2)), 'cst.authority_case', '{cst.authority_case}');
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(t.au('days_save', jsonb_build_object('case', t.au_id('A'), 'arrived_on', public.fn_today() - 2))); end $$;
select t.ok('again', 'the same days of a flow again change nothing', t.au_got('A') ->> 'arrived_on' = (public.fn_today() - 2)::text);
select t.ok('works', 'the last day of the move is done', t.au_days('A') is null, t.au_days('A'));
do $$ begin perform public.fn_cmp_icd_receive(t.id('NILE'), t.decl('AU-D1'), (select g.site_code from goods_services.lot g where g.organization_uid = t.org('NILE') limit 1)); end $$;
reset role;
select t.ok('authorities', 'the lot knows that it is under custody', (select u.authority from cst.fn_lot_under(t.org('NILE'), 'AU-STONE', 'AU-D1/1') u) = 'GOEIC');
select t.refused('authorities', 'the lot is not used in production', format($$ insert into goods_services.lot_consumption (organization_uid, output_item, output_lot, input_item, input_lot, qty) values (%L, 'X', 'X', 'AU-STONE', 'AU-D1/1', 1) $$, t.org('NILE')), 'is under custody and waits for GOEIC');
select t.refused('authorities', 'it is not sold', format($$ insert into goods_services.custody_release (organization_uid, item_code, lot_no, kind, reason, qty, released_on) values (%L, 'AU-STONE', 'AU-D1/1', 'RELEASE', 'LOCAL_USE_DUTY_PAID', 1, current_date) $$, t.org('NILE')), 'is under custody');
select t.refused('authorities', 'it is not moved', format($$ insert into goods_services.stock_move (organization_uid, item_code, site_code, lot_no, qty, move_type, source_doc_type) select organization_uid, item_code, site_code, lot_no, -1, 'TRANSFER_OUT', 'TRANSFER' from goods_services.lot where organization_uid = %L and lot_no = 'AU-D1/1' $$, t.org('NILE')), 'is under custody');
set role authenticated;
select t.as_person('manager');

-- ---------- the result ----------
do $$ begin perform t.do(t.au_step('A', 'GOE_REFUSED', jsonb_build_object('note', 'Wrong label', 'on', public.fn_today() - 1))); end $$;
select t.ok('authorities', 'a refusal after the laboratory: new test, samples and the way back', t.au_days('A') = 'RETEST 6, RETURN 13, SAMPLES 14', t.au_days('A'));
select t.ok('authorities', 'the shipment shows the refusal', t.eight('AU-1', 'REGULATORY') @> '{"code": "REG_REFUSED", "flow": {"code": "GOE_REFUSED"}}', t.eight('AU-1', 'REGULATORY')::text);
select t.refused('authorities', 'a refusal is not overruled by a person', t.au_step('A', 'GOE_CONFORMING', '{"paper": "P"}'), 'refused these goods');
do $$ begin perform t.do(t.au_step('A', 'GOE_APPEAL', jsonb_build_object('on', public.fn_today() - 1))); perform t.do(t.au_step('A', 'GOE_CONFORMING', '{"paper": "Certificate"}')); end $$;
reset role;
select t.ok('authorities', 'after the result the lot is free', (select u.authority from cst.fn_lot_under(t.org('NILE'), 'AU-STONE', 'AU-D1/1') u) is null);
set role authenticated;
select t.as_person('manager');
select t.refused('authorities', 'a flow that is over takes no new status', t.au_step('A', 'GOE_VISUAL'), 'This flow is over');
select t.refused('wrong input', 'a status taken back without a reason', t.au_back('A', ' '), 'Enter the reason');
select t.as_person('w_auditor');
select t.refused('no right', 'an auditor takes a status back', t.au_back('A'), 'see this, not change it');
select t.as_person('manager');
select t.refused('authorities', 'nor is the result taken back after the release', t.au_back('A'), 'released these goods already');

-- a refusal that is final
do $$ begin perform t.do(t.au_start('B', 'AU-4', 'GOEIC', 'AU-STONE', 50)); perform t.do(t.au_step('B', 'GOE_REQUESTED')); perform t.do(t.au_step('B', 'GOE_REFUSED', '{"note": "Broken"}')); end $$;
select t.ok('authorities', 'a refusal at the first look: seven days to appeal', t.au_days('B') = 'APPEAL 7', t.au_days('B'));
reset role;
select t.breaks('take a status of an authority back', 'manager', t.au_back('B'), 'cst.authority_step', '{cst.authority_step}');
set role authenticated;
select t.as_person('manager');
select t.ok('works', 'a status taken back stays in the list with its reason', t.au_got('B') ->> 'status' = 'GOE_REQUESTED' and t.au_got('B') #>> '{steps,2,back_why}' = 'Wrong paper', t.au_got('B')::text);
do $$ begin perform t.do(t.au_back('B')); end $$;
select t.refused('again', 'the first status of a flow is not taken back', t.au_back('B'), 'first status');
do $$ begin perform t.do(t.au_step('B', 'GOE_REQUESTED', '{"reference": "N-2"}')); perform t.do(t.au_step('B', 'GOE_REFUSED', '{"note": "Broken again"}')); end $$;
select t.refused('authorities', 'goods that left need the proof', t.au_step('B', 'GOE_GONE'), 'Enter the paper');
do $$ begin perform t.do(t.au_step('B', 'GOE_GONE', '{"paper": "Minutes of destruction"}')); end $$;
select t.ok('authorities', 'destroyed goods are never released', t.au_free('AU-4', 'AU-STONE') = 0);

-- ---------- goods that need none ----------
create function pg_temp.exempt(more jsonb default '{}') returns text language sql as $$ select t.au('exempt_save', '{"item": "AU-STONE", "authority": "GOEIC", "reason": "Input of our own factory", "paper": "Needs card 7"}'::jsonb || more) $$;
select t.refused('wrong input', 'goods that need no inspection without the paper', pg_temp.exempt('{"paper": ""}'), 'Enter the paper');
select t.refused('authorities', 'nor goods that do not exist', pg_temp.exempt('{"item": "NOTHING-1"}'), 'Item not found');
select t.as_person('w_auditor');
select t.refused('no right', 'an auditor frees goods from an inspection', pg_temp.exempt(), 'see this, not change it');
reset role;
select t.breaks('free goods from an inspection', 'manager', pg_temp.exempt(), 'cst.authority_exempt', '{cst.authority_exempt}');
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(pg_temp.exempt()); end $$;
select t.ok('again', 'goods stand once on the list of goods that need none', (select count(*) from jsonb_array_elements(public.fn_authority_home() -> 'exempt') x where x ->> 'item' = 'AU-STONE') = 1);
select t.ok('works', 'goods that need no inspection are free in every shipment', t.au_open('AU-5', 'GOEIC') = '[]' and t.au_free('AU-5', 'AU-STONE') = 40);
do $$ begin perform t.do(t.au('exempt_save', jsonb_build_object('end', public.fn_authority_home() #>> '{exempt,0,id}'))); end $$;
select t.ok('authorities', 'and wait again when it ended', t.au_free('AU-5', 'AU-STONE') = 0);

-- ---------- NTRA: papers before the shipment, two authorities on one line, IMEI numbers ----------
select t.ok('authorities', 'the step before the booking names the missing papers', exists (select 1 from jsonb_array_elements(public.fn_shipment_authorization(t.id('AU-3')) -> 'checks') c where c ->> 'code' = 'AUTHORITY_PAPERS' and c ->> 'ok' = 'LOOK' and c ->> 'what' = 'NTRA: AU-PHONE'), (public.fn_shipment_authorization(t.id('AU-3')) -> 'checks')::text);
do $$ begin perform t.do(t.au_start('N1', 'AU-3', 'NTRA', 'AU-PHONE', 60)); end $$;
select t.ok('authorities', 'the flow says that papers are missing', t.au_got('N1') ->> 'status' = 'NTR_PAPERS_MISSING' and t.au_got('N1') #> '{lines,0,missing}' = '["TYPE_APPROVAL", "IMPORT_PERMIT"]', t.au_got('N1')::text);
select t.refused('authorities', 'nothing is requested without them', t.au_step('N1', 'NTR_REQUESTED'), 'A paper is missing for AU-PHONE');
do $$ begin
  perform t.do(t.permit_sql('{"no": "TA-1", "authority": "NTRA", "kind": "PRODUCT", "brand": "Telly", "model": "x-100"}')); perform t.do(t.permit_sql(jsonb_build_object('no', 'IM-1', 'authority', 'NTRA', 'kind', 'IMPORT', 'brand', 'Telly', 'valid_until', current_date + 200))); end $$;
select t.ok('authorities', 'the model has to be written exactly as it was approved', t.au_got('N1') #> '{lines,0,missing}' = '["TYPE_APPROVAL"]', t.au_got('N1') #>> '{lines,0,missing}');
do $$ begin perform t.do(t.permit_sql(jsonb_build_object('id', t.permit_of('TA-1'), 'no', 'TA-1', 'authority', 'NTRA', 'kind', 'PRODUCT', 'brand', 'Telly', 'model', 'X-100'))); end $$;
select t.ok('authorities', 'with both papers nothing is missing', t.au_got('N1') #> '{lines,0,missing}' = '[]' and t.permit_seen('TA-1') ->> 'model' = 'X-100');
select t.refused('wrong input', 'a number that is no IMEI', t.au_units('N1', 'AU-PHONE', 'AU-3', '490154203237519'), 'is not an IMEI number');
select t.as_person('w_auditor');
select t.refused('no right', 'an auditor enters IMEI numbers', t.au_units('N1', 'AU-PHONE', 'AU-3', '490154203237518'), 'see this, not change it');
reset role;
select t.breaks('enter IMEI numbers', 'manager', t.au_units('N1', 'AU-PHONE', 'AU-3', E'490154203237518\n356938035643809'), 'cst.authority_unit', '{cst.authority_unit}');
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(t.au_units('N1', 'AU-PHONE', 'AU-3', '490154203237518, 356938035643809')); end $$;
select t.ok('again', 'the same IMEI numbers again stay the same', (t.au_got('N1') #>> '{lines,0,numbers}')::int = 2);
select t.ok('works', 'the list has the IMEI numbers', public.fn_authority_units(t.au_id('N1'), t.au_line('AU-3', 'AU-PHONE')) = '["356938035643809", "490154203237518"]' and (t.au_got('N1') #>> '{lines,0,wants_numbers}')::boolean);
do $$ begin perform t.do(t.au_start('N2', 'AU-3', 'NTRA', 'AU-PHONE', 40)); end $$;
select t.refused('authorities', 'a number stands in one list', t.au_units('N2', 'AU-PHONE', 'AU-3', '490154203237518'), 'another list already');
-- both authorities look at the same line: each clears 60 of 100, so only 20 are certainly clear for both
do $$ begin perform t.do(t.au_step('N1', 'NTR_REQUESTED')); perform t.do(t.au_step('N1', 'NTR_APPROVED', '{"paper": "Decision"}')); perform t.do(t.au_start('N3', 'AU-3', 'GOEIC', 'AU-PHONE', 60)); perform t.do(t.au_step('N3', 'GOE_REQUESTED')); end $$;
select t.ok('authorities', 'one authority alone releases nothing', t.au_free('AU-3', 'AU-PHONE') = 0);
do $$ begin perform t.do(t.au_step('N3', 'GOE_CONFORMING', '{"paper": "Certificate"}')); end $$;
select t.ok('authorities', 'GOEIC clears 60 and NTRA 60 of 100: only 20 can be released', t.au_free('AU-3', 'AU-PHONE') = 20, t.au_free('AU-3', 'AU-PHONE')::text);
select t.refused('authorities', 'customs releases 21 of them', $$ select t.au_release('AU-3', 'AU-D3', 'AU-PHONE', 21) $$, 'only 20 KG');
do $$ begin perform t.au_release('AU-3', 'AU-D3', 'AU-PHONE', 20); end $$;
select t.refused('shipment records', 'an authority with a flow is not asked on the shipment too', t.rec_sql('AU-3', 'APPROVAL', 'AU9', '{"authority": "GOEIC", "status": "ASKED"}'), 'GOEIC has its own flow');
-- for two people at once (concurrent.sh)
do $$ begin perform t.au_ship('AU-6', 'AU-STONE', 30); perform t.do(t.au_start('R', 'AU-5', 'GOEIC', 'AU-STONE', 40)); perform t.do(t.au_step('R', 'GOE_REQUESTED')); end $$;
reset role;
set session_replication_role = replica;
update public.users set portal_role = 'portal_admin' where id = t.id('platform');
set session_replication_role = origin;
