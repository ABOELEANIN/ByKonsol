-- Exports, goods abroad for a time, re-exports and goods that came back (docs/adr/0103): the four switches and pages, the proof that goods are the same, and returns over the customs border. Uses the helpers of 89_customs_file.sql, 89_goods_under_control.sql, 89_zzz_returns.sql and 89_zzzzz_zzzzzzzz_way_out.sql.
set client_min_messages = warning;
reset role;
create function t.xr(ship text, code text) returns jsonb language sql stable as $$ select x from jsonb_array_elements(public.fn_regime_home(code) -> 'files') x where x ->> 'file_id' = t.cf(ship)::text $$;
create function t.xr_proof(ship text, more jsonb default '{}') returns text language sql stable as $$ select format('select public.fn_same_goods_save(%L)', jsonb_build_object('file', t.cf(ship), 'method', 'SERIAL_NUMBERS', 'paper_no', 'INSP-7', 'checked_on', current_date, 'note', 'All numbers read') || more) $$;
create function t.xr_newest(ship text) returns uuid language sql stable security definer as $$ select g.id from cst.same_goods g where g.file_id = t.cf(ship) order by g.undone_at is not null, g.created_at desc limit 1 $$;
create function t.xr_undo(ship text, why text default 'Wrong paper') returns text language sql stable as $$ select format('select public.fn_same_goods_save(%L)', jsonb_build_object('undo', t.xr_newest(ship), 'reason', why)) $$;
create function t.xr_step(ship text) returns text language sql stable security definer as $$ select i.status || coalesce(' ' || i.reference, '') from cst.customs_file_item i where i.file_id = t.cf(ship) and i.step = 'IDENTITY' $$;
-- the warehouse has loaded or unloaded everything
create function t.xr_moved(ship text, k text) returns void language sql security definer as $$
  insert into ops.warehouse_work (shipment_id, tenant_id, kind, done_at) values (t.id(ship), t.id('NILE'), k, now() - interval '1 day') on conflict (shipment_id) do update set done_at = excluded.done_at, kind = excluded.kind;
  insert into ops.warehouse_line (shipment_line_id, shipment_id, tenant_id, quantity, damaged) select x.id, x.shipment_id, x.tenant_id, x.quantity, 0 from ops.shipment_line x where x.shipment_id = t.id(ship) on conflict (shipment_line_id) do nothing $$;
create function t.xr_file(ship text) returns jsonb language sql stable security definer as $$ select jsonb_build_object('from', f.from_place, 'to', f.to_place, 'use', f.use_code, 'earlier', f.earlier, 'ref', f.earlier_ref, 'scenario', s.export_scenario, 'loading', s.port_of_loading, 'discharge', s.port_of_discharge) from cst.customs_file f join public.shipments s on s.id = f.shipment_id where s.id = t.id(ship) $$;
create function t.xr_module(code text, state boolean) returns void language sql security definer as $$ insert into public.organization_module_settings (organization_id, module_code, enabled) values (t.id('NILE'), code::public.module_code, state) on conflict (organization_id, module_code) do update set enabled = excluded.enabled $$;
grant execute on all functions in schema t to public;
select t.wo_new(k) from unnest(array['XR-1', 'XR-2', 'XR-3', 'XR-4']) k;
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.ship('XR-IN'), t.ship('XR-BACK'); end $$;
reset role;
select t.cf_open(k) from unnest(array['XR-IN', 'XR-BACK', 'XR-1', 'XR-2', 'XR-3', 'XR-4']) k;

-- ---------- the switches ----------
set role authenticated;
select t.as_person('manager');
select t.ok('exports', 'permanent exports are on with Customs, without a row of their own', public.fn_modules_get() -> 'modules' @> '[{"code": "EXF", "enabled": true}]' and (public.fn_regime_home('EXF') ->> 'on')::boolean);
select t.refused('exports', 'and cannot be switched off alone', $$ select public.fn_module_save('EXF', false) $$, 'part of Customs');
select t.refused('exports', 'a page that is not one of the four', $$ select public.fn_regime_home('TAD') $$, 'Unknown module');
reset role;
select t.xr_module(c, false) from unnest(array['EXT', 'REX', 'RIM']) c;
set role authenticated;
select t.as_person('manager');
select t.ok('exports', 'the pages say that they are off', not (public.fn_regime_home('EXT') ->> 'on')::boolean and not (public.fn_regime_home('RIM') ->> 'on')::boolean);
do $$ begin perform t.do(t.cf_moves('XR-1', 'MAINLAND', 'OVERSEAS', 'REPAIR', '{"earlier": false}')); end $$;
select t.refused('exports', 'nor is the route for goods abroad for a time offered', t.cf_route('XR-1', 'EX03', 'EP05'), 'does not cover the movement');
select t.refused('exports', 'nor a declaration with this regime', $$ select public.fn_cst_declaration_save('{"decl_type": "ECD", "ucr_no": "2026000000000000029", "regime": "TEMP_EXPORT", "declaration_no": "XR-D", "lines": []}') $$, 'module of this customs regime is switched off');
do $$ begin perform public.fn_module_save(c, true) from unnest(array['EXT', 'REX', 'RIM']) c; end $$;
select t.ok('exports', 'switched on like any other module', (public.fn_regime_home('EXT') ->> 'on')::boolean and public.fn_regime_home('RIM') -> 'files' is not null);

-- ---------- goods abroad for a time, and the proof that they are the same ----------
select t.gc_file('XR-1', 'MAINLAND', 'OVERSEAS', 'REPAIR', 'EX03', 'EP05');
select t.ok('exports', 'the file stands on its page and needs a proof', t.xr('XR-1', 'EXT') @> '{"route": "EX03", "state": "PREPARED", "need_proof": true, "proofs": []}' and t.xr('XR-1', 'EXF') is null and t.xr_step('XR-1') = 'OPEN', t.xr('XR-1', 'EXT')::text);
select t.refused('wrong input', 'a proof without its paper', t.xr_proof('XR-1', '{"paper_no": " "}'), 'number of the paper');
select t.refused('wrong input', 'a proof without a way', t.xr_proof('XR-1', '{"method": "GUESS"}'), 'how the goods are recognised');
select t.refused('exports', 'a proof for a file without a route', t.xr_proof('XR-2'), 'need no proof');
select t.as_person('w_auditor');
select t.refused('no right', 'an auditor writes down a proof of the same goods', t.xr_proof('XR-1'), 'see this, not change it');
select t.as_person('other_manager');
select t.refused('no right', 'another organization writes down a proof', t.xr_proof('XR-1'), 'switched off|not found');
reset role;
select t.breaks('prove that goods are the same', 'manager', t.xr_proof('XR-1'), 'cst.customs_file_item', '{cst.same_goods,cst.customs_file_item}');
set role authenticated;
select t.as_person('manager');
select t.ok('works', 'the proof stands with the goods and does the task of the customs file', t.xr('XR-1', 'EXT') #>> '{proofs,0,paper_no}' = 'INSP-7' and t.xr_step('XR-1') = 'DONE INSP-7', t.xr_step('XR-1'));
do $$ begin perform t.do(t.xr_proof('XR-1', '{"method": "PHOTOS", "paper_no": "PH-1"}')); perform t.do(t.xr_undo('XR-1')); end $$;
select t.ok('exports', 'one proof is enough for the task', t.xr_step('XR-1') = 'DONE INSP-7' and jsonb_array_length(t.xr('XR-1', 'EXT') -> 'proofs') = 2, t.xr_step('XR-1'));
select t.refused('exports', 'taken back without a reason', t.xr_undo('XR-1', ' '), 'Enter the reason');
create temp table xr_first as select t.xr_undo('XR-1') as q;
do $$ begin perform t.do((select q from xr_first)); end $$;
select t.ok('exports', 'without a proof the task is open again', t.xr_step('XR-1') = 'OPEN', t.xr_step('XR-1'));
select t.refused('again', 'a proof is taken back once', (select q from xr_first), 'already taken back');
do $$ begin perform t.do(t.xr_proof('XR-1')); end $$;
select t.gc_customs('XR-1');
select t.refused('exports', 'the last proof of a file that is ready stays', t.xr_undo('XR-1'), 'ready for the declaration');
do $$ begin perform t.do(t.gc_goods('XR-1', '{"marks": "No 1 to 100"}')); perform t.do(t.cf_fact('XR-1', 'RELEASED', 'X-1')); perform t.do(t.cf_fact('XR-1', 'LEFT', 'GATE-5'));
  perform t.do(t.gc_move(jsonb_build_object('kind', 'LAST_DAY', 'lot', t.gc_lot('XR-1'), 'last_day', current_date + 20))); end $$;
select t.ok('exports', 'the goods are abroad, with the day customs gave', t.xr('XR-1', 'EXT') @> jsonb_build_object('state', 'GONE', 'left_paper', 'GATE-5', 'goods', jsonb_build_array(jsonb_build_object('quantity', 100, 'open', 100, 'back', 0, 'sold', 0, 'last_day', current_date + 20))) and t.bw_due('ABROAD') = 1, t.xr('XR-1', 'EXT')::text);
select t.ok('exports', 'the module stays on while goods are abroad', public.fn_module_save('EXT', false) #>> '{open,work}' like '%XR-1%', public.fn_module_save('EXT', false) ->> 'open');

-- part of them comes back, part is sold abroad
select t.gc_file('XR-BACK', 'OVERSEAS', 'MAINLAND', 'REPAIR', 'IM07', 'IP12', '{"earlier": true, "earlier_ref": "D-XR-1"}');
do $$ begin perform t.do(t.gc_take('XR-BACK', t.gc_lot('XR-1'), 60)); perform t.do(t.xr_proof('XR-BACK')); end $$;
select t.ok('exports', 'goods on the way back are not back yet', t.xr('XR-1', 'EXT') #> '{goods,0}' @> '{"open": 40, "coming": 60, "back": 0}', t.xr('XR-1', 'EXT') ->> 'goods');
select t.gc_customs('XR-BACK');
do $$ begin perform t.do(t.cf_fact('XR-BACK', 'RELEASED', 'X-2')); end $$;
select t.gc_file('XR-2', 'OVERSEAS', 'OVERSEAS', 'SELL', 'EX15', 'EP04', '{"earlier": true, "earlier_ref": "D-XR-1"}');
do $$ begin perform t.do(t.gc_take('XR-2', t.gc_lot('XR-1'), 30)); end $$;
select t.gc_customs('XR-2');
do $$ begin perform t.do(t.cf_fact('XR-2', 'RELEASED', 'X-3')); end $$;
select t.ok('exports', 'what came back, what was sold abroad and what is still there', t.xr('XR-1', 'EXT') #> '{goods,0}' @> '{"open": 10, "coming": 0, "back": 60, "sold": 30}', t.xr('XR-1', 'EXT') ->> 'goods');
select t.ok('exports', 'the goods that came back name the export they left with', t.xr('XR-BACK', 'RIM') @> '{"route": "IM07", "state": "RELEASED", "taken": [{"quantity": 60, "from": "XR-1", "marks": "No 1 to 100"}]}', t.xr('XR-BACK', 'RIM')::text);

-- ---------- a permanent export and what waits for it ----------
select t.gc_file('XR-3', 'MAINLAND', 'OVERSEAS', 'SELL', 'EX01', 'EP01');
select t.ok('exports', 'a permanent export stands on its page, with the exports that have no route beside it', t.xr('XR-3', 'EXF') @> '{"route": "EX01", "procedure": "EXF", "need_proof": false}' and (public.fn_regime_home('EXF') ->> 'no_route')::int > 0, t.xr('XR-3', 'EXF')::text);
-- two people take one proof back (concurrent.sh)
select t.gc_file('XR-4', 'MAINLAND', 'OVERSEAS', 'REPAIR', 'EX03', 'EP05');
do $$ begin perform t.do(t.xr_proof('XR-4')); end $$;
reset role;
select t.ok('exports', 'every waiting line says what waits and how far it is', not exists (select 1 from cst.declaration d cross join lateral jsonb_array_elements(cst.fn_export_waits(d.id)) w where d.direction = 'EXPORT' and (w ->> 'what' not in ('SETTLES_TAD', 'PROVES_DRW', 'MAY_GET_EDF') or w ->> 'state' not in ('NOTHING_YET', 'BEING_WRITTEN', 'SENT_IN', 'FINISHED'))));

-- ---------- returns over the customs border ----------
select t.both_ways(false);
select t.placed('DOMESTIC', null, 'FREE_ZONE', 'PORT SAID');
set role authenticated;
select t.as_person('manager');
select t.ok('returns', 'goods bought on the mainland from a partner that is in a zone now go back with an FOU', t.back_of('RT-IN') @> '{"module": "LIN", "back": "FOU", "off": []}', t.back_of('RT-IN')::text);
reset role;
select t.xr_module('FOU', false);
set role authenticated;
select t.as_person('manager');
select t.ok('returns', 'the page names the module that is off', t.back_of('RT-IN') -> 'off' ? 'FOU', t.back_of('RT-IN')::text);
select t.refused('returns', 'a return over the border without FOU', t.returns('RT-IN', '1'), 'FOU.* is switched off');
reset role;
select t.xr_module('FOU', true), t.xr_module('REX', false);
set role authenticated;
select t.as_person('manager');
select t.refused('returns', 'and without REX', t.returns('RT-IN', '1'), 'REX is switched off');
reset role;
select t.xr_module('REX', true);
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(t.returns('RT-IN', '1')); end $$;
select t.newest_return('XR-RZ', 'RT-IN');
select t.ok('returns', 'the return to a zone is an FOU', t.sent_as('XR-RZ') @> '{"module": "FOU", "request": true}', t.sent_as('XR-RZ')::text);
reset role;
update public.shipments set is_request = false where id = t.id('XR-RZ');
select t.ok('returns', 'its customs file goes to the zone as a return', t.xr_file('XR-RZ') @> '{"from": "MAINLAND", "to": "FREE_ZONE", "use": "RETURN"}', t.xr_file('XR-RZ')::text);
set role authenticated;
select t.as_person('manager');
select t.ok('returns', 'and offers the re-export of goods from there', t.wo_routes('XR-RZ') like '%EX05%', t.wo_routes('XR-RZ'));
reset role;
update public.shipments set status = 'CANCELLED' where id = t.id('XR-RZ');
-- goods of a vendor abroad
select t.placed('DOMESTIC', null, 'DOMESTIC', null);
select t.both_ways(true);
update core.organization_partners c set is_foreign = true from core.organizations a, core.organizations b, public.shipments s where s.id = t.id('XR-IN') and a.organization_id = t.id('NILE') and b.organization_id = s.counterparty_id and c.organization_uid = a.org_uid and c.partner_uid = b.org_uid;
select t.both_ways(false);
update public.shipments set port_of_loading = 'TRZZP', port_of_discharge = 'EGALY' where id = t.id('XR-IN');
select t.xr_moved('XR-IN', 'UNLOAD');
set role authenticated;
select t.as_person('manager');
select t.ok('returns', 'goods of a vendor abroad can go back', t.back_of('XR-IN') @> '{"module": "FIN", "back": "FOU", "off": []}', t.back_of('XR-IN')::text);
do $$ begin perform t.do(t.returns('XR-IN', '1')); end $$;
select t.newest_return('XR-OUT', 'XR-IN');
reset role;
update public.shipments set is_request = false where id = t.id('XR-OUT');
select t.ok('returns', 'the customs file knows the way, the use and why', t.xr_file('XR-OUT') @> '{"from": "MAINLAND", "to": "OVERSEAS", "use": "RETURN", "scenario": "ERT", "loading": "EGALY", "discharge": "TRZZP"}', t.xr_file('XR-OUT')::text);
set role authenticated;
select t.as_person('manager');
select t.ok('returns', 'the pages show what it is a return of', (select count(*) from jsonb_array_elements(t.cf_got('XR-OUT') -> 'routes')) = 2 and t.wo_routes('XR-OUT') = 'EX05 EX06', t.wo_routes('XR-OUT'));
reset role;
update public.shipments set status = 'CANCELLED' where id = t.id('XR-OUT');
update core.organization_partners c set is_foreign = null from core.organizations a, core.organizations b, public.shipments s where s.id = t.id('XR-IN') and a.organization_id = t.id('NILE') and b.organization_id = s.counterparty_id and c.organization_uid = a.org_uid and c.partner_uid = b.org_uid;
select t.both_ways(true);
set role authenticated;
select t.as_person('other_manager');
select t.ok('exports', 'another organization sees none of it', not exists (select 1 from cst.same_goods));
reset role;
