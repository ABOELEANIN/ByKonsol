-- How and why goods leave the country (docs/adr/0099), and the UCRD before the booking (docs/adr/0100).
set client_min_messages = warning;
reset role;
create function t.wo_scene(ship text, code text) returns text language sql stable security definer as $$ select format('select public.fn_shipment_scenario_save(%L, %L)', t.id(ship), code) $$;
create function t.wo_ucrd(ship text, status text) returns text language sql stable security definer as $$ select format('select public.fn_booking_ucrd_status(%L, %L)', t.id(ship), status) $$;
create function t.wo_routes(ship text) returns text language sql stable as $$ select string_agg(r ->> 'code', ' ' order by r ->> 'code') from jsonb_array_elements(t.cf_got(ship) -> 'routes') r $$;
create function t.wo_steps(ship text) returns text language sql stable security definer as $$ select coalesce(string_agg(i.step, ' ' order by i.step), '') from cst.customs_file_item i join cst.file_step s on s.code = i.step where s.at_ports and i.file_id = t.cf(ship) $$;
create function t.wo_says(ship text, person text) returns jsonb language plpgsql as $$ begin perform t.as_person(person); return public.fn_shipment_scenario(t.id(ship)); end $$;
-- a new shipment out of the country, from a port without the new export system
create function t.wo_new(ship text) returns void language plpgsql security definer as $$ begin
  perform t.as_person('manager'); perform t.ship(ship);
  set local session_replication_role = replica;
  update public.shipments set module_id = (select id from public.modules where code = 'FOU'), port_of_loading = 'EGALY', port_of_discharge = 'ITGOA' where id = t.id(ship);
  set local session_replication_role = origin;
  update cst.customs_file f set (from_place, to_place) = (select x.from_place, x.to_place from cst.fn_file_places(f.shipment_id) x) where f.shipment_id = t.id(ship); end $$;
grant execute on all functions in schema t to public;
select t.wo_new(k) from unnest(array['WO-A', 'WO-B', 'WO-C', 'WO-D', 'WO-E']) k;

-- ---------- the lists ----------
select t.ok('way out', 'every route of an export has a procedure, except a transfer inside the country', (select string_agg(r.code, ' ') from cst.file_route r where r.direction = 'EXPORT' and r.procedure is null) is not distinct from 'EX14', (select string_agg(r.code, ' ') from cst.file_route r where r.direction = 'EXPORT' and r.procedure is null));
select t.ok('way out', 'every scenario has its own route and a purpose the rules allow there', not exists (select 1 from cst.export_scenario e where not exists (select 1 from cst.file_fit x join cst.file_route r on r.code = x.route where x.route = any (e.routes) and x.purpose = e.purpose and x.verdict not in ('OUT', 'PROHIBITED'))),
  (select string_agg(e.code || ' ' || x.route || ' ' || x.verdict, ', ') from cst.export_scenario e join cst.file_fit x on x.purpose = e.purpose and x.route = any (e.routes)));

-- ---------- why the goods leave ----------
set role authenticated;
select t.as_person('manager');
select t.ok('way out', 'an export without an answer is a normal sale', t.wo_says('WO-A', 'manager') @> '{"may": true, "code": null}' and jsonb_array_length(t.wo_says('WO-A', 'manager') -> 'choices') = 6, t.wo_says('WO-A', 'manager')::text);
select t.ok('way out', 'an import has no export scenario', public.fn_shipment_scenario(t.id('NR-A')) is null);
do $$ begin perform t.do(t.cf_moves('WO-A', 'MAINLAND', 'OVERSEAS', 'SELL', '{"earlier": true, "earlier_ref": "ICD-9"}')); end $$;
select t.ok('way out', 'a normal sale is offered every route of its movement', t.wo_routes('WO-A') like '%EX01%' and t.wo_routes('WO-A') like '%EX07%', t.wo_routes('WO-A'));
select t.refused('wrong input', 'an export scenario that is not in the list', t.wo_scene('WO-A', 'XXX'), 'scenario of the list');
select t.refused('wrong input', 'an export scenario for an import', t.wo_scene('NR-A', 'ERP'), 'Shipment not found');
select t.as_person('other_manager');
select t.refused('no right', 'another organization chooses the export scenario', t.wo_scene('WO-A', 'ETP'), 'Shipment not found');
select t.as_person('purchaser');
select t.refused('no right', 'Purchasing chooses the export scenario', t.wo_scene('WO-A', 'ETP'), 'Only the Logistics team|Shipment not found');
reset role;
select t.breaks('choose the export scenario', 'manager', t.wo_scene('WO-A', 'ETP'), 'public.shipments', '{public.shipments}');
set role authenticated;
select t.ok('works', 'the export scenario of a shipment is chosen', t.wo_says('WO-A', 'manager') ->> 'code' = 'ETP');
do $$ begin perform t.do(t.wo_scene('WO-A', 'ETP')); end $$;
reset role;
select t.ok('again', 'the same export scenario twice is one change', (select count(*) = 1 from audit.change_log l where l.table_name = 'public.shipments' and l.new_values ->> 'export_scenario' = 'ETP' and l.op = 'U' and l.actor = t.id('manager') and l.at > now() - interval '1 hour'
  and l.old_values ->> 'export_scenario' is null), (select count(*)::text from audit.change_log l where l.table_name = 'public.shipments' and l.new_values ->> 'export_scenario' = 'ETP'));
set role authenticated;
select t.as_person('manager');
select t.ok('way out', 'goods of another maker: only the routes that fit', t.wo_routes('WO-A') = 'EX01 EX07 EX08', t.wo_routes('WO-A'));
select t.ok('way out', 'the file proposes the purpose of the scenario', t.cf_got('WO-A') -> 'scenario' = '{"code": "ETP", "purpose": "EP02", "confirmed": false, "left_out": false}', t.cf_got('WO-A') ->> 'scenario');
select t.refused('way out', 'a route for another reason is not taken', t.cf_route('WO-A', 'EX02', 'EP04'), 'does not cover the movement');
do $$ begin perform t.do(t.cf_route('WO-A', 'EX07', 'EP02')); end $$;
select t.ok('way out', 'the route gives the procedure, here one the broker still confirms', t.cf_got('WO-A') -> 'procedure' = '{"code": "EAD", "confirmed": false}', t.cf_got('WO-A') ->> 'procedure');
select t.ok('way out', 'the list of customs files shows both', exists (select 1 from jsonb_array_elements(public.fn_file_home() -> 'files') f where f ->> 'shipment_id' = t.id('WO-A')::text and f ->> 'procedure' = 'EAD' and f ->> 'scenario' = 'ETP'));
do $$ begin perform t.do(t.wo_scene('WO-A', 'ERP')); end $$;
select t.ok('afterwards', 'another export scenario says that the route does not fit any more', t.cf_got('WO-A') #> '{scenario,left_out}' = 'true', t.cf_got('WO-A') ->> 'scenario');
do $$ begin perform t.do(t.wo_scene('WO-A', '')); end $$;
select t.ok('way out', 'and it can be a normal sale again', t.wo_says('WO-A', 'manager') ->> 'code' is null and t.cf_got('WO-A') ->> 'scenario' is null);
-- a file that is ready keeps its reason
do $$ begin perform t.do(t.cf_route('WO-A', 'EX01', 'EP02')); perform t.cf_all('WO-A', 'PREPARE'); perform t.as_person('approver'); perform t.do(t.cf_step('WO-A', 'READY', 'Broker')); perform t.as_person('manager'); end $$;
select t.refused('way out', 'no other reason once the file is ready with its route', t.wo_scene('WO-A', 'ERP'), 'ready for its declaration with another route');
select t.ok('way out', 'customs options say what does not fit the scenario', exists (select 1 from jsonb_array_elements(public.fn_customs_options(t.id('WO-B')) -> 'options') o where o -> 'why' ? 'SCENARIO') = false);
do $$ begin perform t.do(t.wo_scene('WO-B', 'ERT')); end $$;
select t.ok('way out', 'a return to the supplier is a re-export, not a permanent export', exists (select 1 from jsonb_array_elements(public.fn_customs_options(t.id('WO-B')) -> 'options') o where o ->> 'regime' = 'EXPORT' and o -> 'why' ? 'SCENARIO')
  and not exists (select 1 from jsonb_array_elements(public.fn_customs_options(t.id('WO-B')) -> 'options') o where o ->> 'code' = 'REX' and o -> 'why' ? 'SCENARIO'), public.fn_customs_options(t.id('WO-B'))::text);
-- the capacity of a trader proposes it
reset role;
set session_replication_role = replica;
update public.shipments set trade_capacity = null where id = t.id('WO-C');
set session_replication_role = origin;
alter table public.shipments disable trigger user;
alter table public.shipments enable trigger trg_06_scenario_way;
update public.shipments set trade_capacity = 'ETP' where id = t.id('WO-C');
alter table public.shipments enable trigger user;
select t.ok('way out', 'goods of another maker follow from the capacity', (select s.export_scenario = 'ETP' from public.shipments s where s.id = t.id('WO-C')));
set role authenticated;

-- ---------- the UCRD before the booking ----------
select t.as_person('manager');
select t.ok('ucrd', 'nobody asked for the number yet', t.journey('WO-B') -> 'ucrd' @> '{"no": null, "status": null, "tax": "100000001", "again": false}', t.journey('WO-B') ->> 'ucrd');
select t.refused('wrong input', 'a UCRD status that does not exist', t.wo_ucrd('WO-B', 'LOST'), 'status of the list');
select t.refused('wrong input', 'issued is not chosen, the number says it', t.wo_ucrd('WO-B', 'ISSUED'), 'status of the list');
select t.refused('wrong input', 'a UCRD number that was never there is cancelled', t.wo_ucrd('WO-B', 'CANCELLED'), 'no UCRD number to cancel');
select t.refused('wrong input', 'the UCRD status of an import', t.wo_ucrd('NR-A', 'REQUESTED'), 'has no UCRD number');
select t.as_person('other_manager');
select t.refused('no right', 'another organization says how far the UCRD number is', t.wo_ucrd('WO-B', 'REQUESTED'), 'not found');
select t.as_person('purchaser');
select t.refused('no right', 'Purchasing says how far the UCRD number is', t.wo_ucrd('WO-B', 'REQUESTED'), 'Only the Logistics team');
reset role;
select t.breaks('say how far the UCRD number is', 'manager', t.wo_ucrd('WO-B', 'REQUESTED'), 'ops.shipment_ucrd', '{ops.shipment_ucrd}');
set role authenticated;
select t.as_person('manager');
select t.ok('works', 'the UCRD number is requested', t.journey('WO-B') #>> '{ucrd,status}' = 'REQUESTED');
do $$ begin perform t.do(t.wo_ucrd('WO-B', 'REQUESTED')); end $$;
reset role;
select t.ok('again', 'the same UCRD status twice is one line', (select count(*) = 1 from audit.change_log l where l.table_name = 'ops.shipment_ucrd' and l.new_values ->> 'shipment_id' = t.id('WO-B')::text and l.op = 'I') and (select count(*) = 0 from audit.change_log l where l.table_name = 'ops.shipment_ucrd' and l.new_values ->> 'shipment_id' = t.id('WO-B')::text and l.op = 'U'));
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(t.wo_ucrd('WO-B', 'WAITS_APPROVAL')); end $$;
select t.ok('afterwards', 'the UCRD number waits for an approval', t.journey('WO-B') #>> '{ucrd,status}' = 'WAITS_APPROVAL');
do $$ begin perform t.do(t.ucrd('WO-B', '7777777777777777101')); end $$;
select t.ok('ucrd', 'with its number it is issued', t.journey('WO-B') -> 'ucrd' @> '{"no": "7777777777777777101", "status": "ISSUED"}', t.journey('WO-B') ->> 'ucrd');
select t.refused('ucrd', 'an issued number is not requested again', t.wo_ucrd('WO-B', 'REQUESTED'), 'has its UCRD number already');
do $$ begin perform t.do(t.wo_ucrd('WO-B', 'CANCELLED')); end $$;
select t.ok('ucrd', 'a cancelled number is gone, the booking waits for the new one', t.journey('WO-B') -> 'ucrd' @> '{"no": null, "status": "CANCELLED"}', t.journey('WO-B') ->> 'ucrd');
select t.ok('ucrd', 'another organization reads no status', (select count(*) from ops.shipment_ucrd) >= 1);
select t.as_person('other_manager');
select t.ok('ucrd', 'not even that there is one', (select count(*) from ops.shipment_ucrd) = 0);

-- the tax number on the request, and a new request after a change
reset role;
update core.org_identifiers i set id_value = 'NONE' from core.organizations o where o.org_uid = i.org_uid and o.organization_id = t.id('NILE') and i.id_value = '100000001';
set role authenticated;
select t.as_person('manager');
select t.refused('ucrd', 'no request without the tax number of the exporter', t.ask('L-O4', true, '{}'), 'asks for the tax number');
reset role;
update core.org_identifiers i set id_value = '100-000-001' from core.organizations o where o.org_uid = i.org_uid and o.organization_id = t.id('NILE') and i.id_value = 'NONE';
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(t.ask('L-O4', true, '{}')); end $$;
select t.ok('ucrd', 'the request carries the nine digits', t.journey('L-O4') -> 'ucrd' @> '{"tax": "100000001", "again": false}', t.journey('L-O4') ->> 'ucrd');
do $$ begin perform t.do(t.ucrd('L-O4', '7777777777777777102')); end $$;
select t.ok('ucrd', 'another number after the request: request the booking again', t.journey('L-O4') #> '{ucrd,again}' = 'true', t.journey('L-O4') ->> 'ucrd');
do $$ begin perform t.do(t.ask('L-O4', true, '{}')); end $$;
select t.ok('ucrd', 'the new request has the new number', t.journey('L-O4') #> '{ucrd,again}' = 'false');
reset role;
update core.org_identifiers i set id_value = '100000001' from core.organizations o where o.org_uid = i.org_uid and o.organization_id = t.id('NILE') and i.id_value = '100-000-001';

-- ---------- what follows the number at the port ----------
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(t.cf_moves('WO-D', 'MAINLAND', 'OVERSEAS', 'SELL', '{"earlier": false}')); perform t.do(t.cf_route('WO-D', 'EX01', 'EP01')); end $$;
select t.ok('export papers', 'a port without the new export system asks for none of them', t.wo_steps('WO-D') = '', t.wo_steps('WO-D'));
reset role;
update public.shipments set port_of_loading = 'EGSOK' where id = t.id('WO-D');
select t.ok('export papers', 'Ain Sokhna asks for the three papers', t.wo_steps('WO-D') = 'EMPTY_PERMIT NUMBER_FORTY_SIX STOWAGE', t.wo_steps('WO-D'));
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(t.cf_item('WO-D', 'STOWAGE', '{"status": "DONE", "reference": "ST-1"}')); end $$;
reset role;
update public.shipments set port_of_loading = 'EGALY' where id = t.id('WO-D');
select t.ok('export papers', 'another port: only what somebody wrote stays', t.wo_steps('WO-D') = 'STOWAGE', t.wo_steps('WO-D'));

-- ---------- the ports of the new export system (docs/adr/0115) ----------
create function t.wo_port(code text, since date) returns text language sql immutable as $$ select format('select public.fn_export_port_save(%L, %L)', code, since) $$;
grant execute on function t.wo_port(text, date) to public;
set role authenticated;
select t.as_person('manager');
select t.ok('export papers', 'everybody of Customs reads the ports', public.fn_export_ports() ->> 'super' = 'false' and jsonb_path_exists(public.fn_export_ports(), '$.ports[*] ? (@.code == "EGSOK" && @.since == "2026-07-18")'), public.fn_export_ports()::text);
select t.refused('no right', 'a manager adds a port of the new export system', t.wo_port('EGALY', '2026-01-01'), 'Only the Portal Super Admin');
select t.as_person('two_factor_super');
select t.refused('wrong input', 'a port of another country', t.wo_port('ITGOA', '2026-01-01'), 'port of Egypt');
select t.refused('wrong input', 'a port before its day', t.wo_port('EGALY', '2099-01-01'), 'on the day the system starts there');
select t.refused('wrong input', 'a port that is not in the list is taken away', t.wo_port('EGALY', null), 'not found');
do $$ begin perform t.do(t.wo_port('EGALY', '2026-01-01')); end $$;
select t.ok('export papers', 'a new port: the open files of its exports ask for the three papers', t.wo_steps('WO-A') = 'EMPTY_PERMIT NUMBER_FORTY_SIX STOWAGE', t.wo_steps('WO-A'));
do $$ begin perform t.do(t.wo_port('EGALY', null)); end $$;
select t.ok('export papers', 'taken away: they go, and what somebody wrote stays', t.wo_steps('WO-A') = '' and t.wo_steps('WO-D') = 'STOWAGE', t.wo_steps('WO-A'));
reset role;
