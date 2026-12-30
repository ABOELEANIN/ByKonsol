-- Goods under customs control (docs/adr/0077): what a file opens, what another one takes, what ends it, last days, and that nothing open is ever lost. Uses the helpers of 89_customs_file.sql.
set client_min_messages = warning;
reset role;
insert into md.uom (row_key, tenant_id, uom_code, uom_name, active) select x, t.id('BYK'), x, x, true from unnest(array['MTR', 'PCS']) x where not exists (select 1 from md.uom u where u.uom_code = x);
create function t.gc_got(ship text) returns jsonb language sql stable as $$ select public.fn_file_goods(t.cf(ship)) $$;
create function t.gc_goods(ship text, p jsonb) returns text language sql stable as $$ select format('select public.fn_file_lot_save(%L)', jsonb_build_object('file', t.cf(ship), 'description', 'Cotton fabric', 'quantity', 100, 'uom', 'MTR') || p) $$;
create function t.gc_lot(ship text) returns bigint language sql stable security definer as $$ select max(l.id) from cst.file_lot l where l.file_id = t.cf(ship) $$;
create function t.gc_move(p jsonb) returns text language sql stable as $$ select format('select public.fn_file_move_save(%L)', '{"reference": "P-1"}'::jsonb || p) $$;
create function t.gc_take(ship text, lot bigint, n numeric) returns text language sql stable as $$ select t.gc_move(jsonb_build_object('kind', 'TAKEN', 'file', t.cf(ship), 'lot', lot, 'quantity', n)) $$;
create function t.gc_end(lot bigint, k text, n numeric) returns text language sql stable as $$ select t.gc_move(jsonb_build_object('kind', k, 'lot', lot, 'quantity', n)) $$;
create function t.gc_open(lot bigint) returns numeric language sql stable security definer as $$ select cst.fn_lot_open(l) from cst.file_lot l where l.id = lot $$;
create function t.gc_last(lot bigint) returns bigint language sql stable security definer as $$ select max(m.id) from cst.file_move m where m.lot_id = lot and m.kind <> 'TAKEN_BACK' $$;
-- a movement, its route, its review when it needs one, and everything up to the number of customs
create function t.gc_file(ship text, a text, b text, u text, r text, p text, earlier jsonb default '{"earlier": false}') returns void language plpgsql as $$ begin
  perform t.as_person('manager');
  perform t.do(t.cf_moves(ship, a, b, u, earlier));
  perform t.do(t.cf_route(ship, r, p));
  if t.cf_state(ship) = 'REVIEW' then perform t.as_person('approver'); perform t.do(t.cf_step(ship, 'REVIEW_AGREED', 'Opinion of the broker')); perform t.as_person('manager'); end if;
end $$;
create function t.gc_customs(ship text) returns void language plpgsql as $$ begin
  perform t.as_person('manager'); perform t.cf_all(ship, 'PREPARE');
  perform t.as_person('approver'); perform t.do(t.cf_step(ship, 'READY', 'Checked by the customs broker'));
  perform t.as_person('manager'); perform t.do(t.cf_fact(ship, 'SUBMITTED', 'S-' || ship)); perform t.do(t.cf_fact(ship, 'REGISTERED', 'D-' || ship)); perform t.cf_all(ship, 'DECLARE INSPECT');
end $$;

select t.ok('goods under control', 'every route the file counts for has its rule', count(*) = 0, string_agg(r.code, ', ')) from cst.file_route r left join cst.file_account a on a.route = r.code where r.built <> 'LEDGER' and (r.built = 'FILE' or a.route is null);
select t.ok('goods under control', 'a route takes goods only from a place it starts at', count(*) = 0, string_agg(a.route || ' ' || x, ', ')) from cst.file_account a cross join unnest(a.taken_by) x left join cst.file_route r on r.code = x where r.code is null or not r.from_places && a.places;
select t.ok('goods under control', 'whatever is owed can be ended', count(*) = 0, string_agg(a.route, ', ')) from cst.file_account a where a.owed and cardinality(a.ends) = 0;
select t.ok('goods under control', 'a route that opens nothing has somewhere to take from', count(*) = 0, string_agg(a.route, ', ')) from cst.file_account a join cst.file_route r on r.code = a.route
  where r.built = 'COUNT' and not a.opens and not exists (select 1 from cst.file_account b where a.route = any (b.taken_by));

set role authenticated;
select t.as_person('manager');
do $$ declare i int; begin for i in 1..9 loop perform t.ship('GC-' || i); end loop; end $$;
reset role;
select t.cf_open('GC-' || i) from generate_series(1, 9) i;
set role authenticated;

-- a customs warehouse: 100 in, parts out to the country, abroad and to another warehouse
select t.gc_file('GC-1', 'OVERSEAS', 'BONDED', 'STORE', 'IM08', 'IP02');
select t.gc_customs('GC-1');
select t.refused('goods under control', 'no release before the goods are written down', t.cf_fact('GC-1', 'RELEASED', 'X-1'), 'Write down the goods');
select t.refused('goods under control', 'goods without a description', t.gc_goods('GC-1', '{"description": " "}'), 'Describe the goods');
select t.refused('goods under control', 'goods without a quantity', t.gc_goods('GC-1', '{"quantity": 0}'), 'above 0');
select t.refused('goods under control', 'goods in an unknown unit', t.gc_goods('GC-1', '{"uom": "XXX"}'), 'Choose the unit');
select t.refused('goods under control', 'a tariff code that is none', t.gc_goods('GC-1', '{"hs_code": "52"}'), 'Check the tariff code');
reset role;
select t.breaks('write down the goods of a customs file', 'manager', t.gc_goods('GC-1', '{"hs_code": "5208.11", "marks": "Roll 1 to 4"}'), 'cst.file_lot', '{cst.file_lot}');
set role authenticated;
select t.ok('goods under control', 'they stand at the place the file brings them to', t.gc_got('GC-1') #>> '{lots,0,place}' = 'BONDED' and t.gc_got('GC-1') #>> '{lots,0,hs_code}' = '520811' and not (t.gc_got('GC-1') #>> '{lots,0,released}')::boolean, t.gc_got('GC-1') ->> 'lots');
do $$ begin perform t.do(t.gc_goods('GC-1', jsonb_build_object('id', t.gc_lot('GC-1'), 'quantity', 100, 'description', 'Cotton fabric, white'))); end $$;
select t.ok('goods under control', 'a line is corrected before the release', t.gc_got('GC-1') #>> '{lots,0,description}' = 'Cotton fabric, white' and jsonb_array_length(t.gc_got('GC-1') -> 'lots') = 1);
select t.refused('goods under control', 'nothing goes out before customs let it in', t.gc_end(t.gc_lot('GC-1'), 'DUTY_PAID', 10), 'has not released');
select t.refused('goods under control', 'the route stays while there are goods', t.cf_moves('GC-1', 'OVERSEAS', 'MAINLAND', 'SELL'), 'ready for the declaration');
do $$ begin perform t.do(t.cf_fact('GC-1', 'RELEASED', 'X-1')); perform t.do(t.cf_fact('GC-1', 'LEFT', 'G-1')); end $$;
select t.refused('goods under control', 'the quantity is fixed by the release', t.gc_goods('GC-1', jsonb_build_object('id', t.gc_lot('GC-1'), 'quantity', 90)), 'released this file already');
select t.ok('goods under control', 'the list of open goods has it, without a last day of its own', jsonb_array_length(public.fn_file_stock()) = 1 and public.fn_file_stock() #>> '{0,open}' = '100' and public.fn_file_stock() #>> '{0,last_day}' is null, public.fn_file_stock()::text);
select t.refused('goods under control', 'a last day without its day', t.gc_move(jsonb_build_object('kind', 'LAST_DAY', 'lot', t.gc_lot('GC-1'))), 'last day customs gave');
do $$ begin perform t.do(t.gc_move(jsonb_build_object('kind', 'LAST_DAY', 'lot', t.gc_lot('GC-1'), 'last_day', current_date + 90)));
  perform t.do(t.gc_move(jsonb_build_object('kind', 'LAST_DAY', 'lot', t.gc_lot('GC-1'), 'last_day', current_date + 180, 'reference', 'Extension 7'))); end $$;
select t.ok('goods under control', 'a longer period replaces the first', (public.fn_file_stock() #>> '{0,last_day}')::date = current_date + 180);

select t.gc_file('GC-2', 'BONDED', 'OVERSEAS', 'SELL', 'EX09', 'EP02');
select t.refused('goods under control', 'no next file before the release', format('select public.fn_file_next(%L)', t.cf('GC-2')), 'released goods');
do $$ begin perform t.do(format('select public.fn_file_next(%L)', t.cf('GC-1'))); end $$;
select t.ok('goods under control', 'the same shipment gets a next file that starts in the warehouse and names the declaration', t.cf_got('GC-1', 2) #>> '{file,from_place}' = 'BONDED' and (t.cf_got('GC-1', 2) #>> '{file,earlier}')::boolean and t.cf_got('GC-1', 2) #>> '{file,earlier_ref}' is not null, t.cf_got('GC-1', 2)::text);
do $$ begin perform t.do(t.cf_sql('fn_file_answer', 'GC-1', '{"from_place": "BONDED", "to_place": "MAINLAND", "use_code": "PROCESS", "earlier": true, "earlier_ref": "R-1"}', 2)); perform t.do(t.cf_sql('fn_file_choose', 'GC-1', '{"route": "IM01", "purpose": "IP02"}', 2)); end $$;
select t.ok('goods under control', 'it is offered the goods of the first file', public.fn_file_goods(t.cf('GC-1', 2)) #>> '{can_take,0,open}' = '100');
select t.gc_customs('GC-2');
select t.refused('goods under control', 'a re-export has to say what it takes', t.cf_fact('GC-2', 'RELEASED', 'X-2'), 'Name the earlier goods');
select t.refused('goods under control', 'and cannot bring goods of its own', t.gc_goods('GC-2', '{}'), 'Name that one');
select t.ok('goods under control', 'it is offered what lies in the warehouse', t.gc_got('GC-2') #>> '{can_take,0,open}' = '100' and t.gc_got('GC-2') -> 'brings' = '["IM08"]', t.gc_got('GC-2')::text);
select t.refused('goods under control', 'more than there is', t.gc_take('GC-2', t.gc_lot('GC-1'), 101), 'Only 100 of these goods');
select t.refused('goods under control', 'less than nothing', t.gc_take('GC-2', t.gc_lot('GC-1'), -5), 'above 0');
select t.refused('goods under control', 'without a proof', t.gc_move(jsonb_build_object('kind', 'TAKEN', 'file', t.cf('GC-2'), 'lot', t.gc_lot('GC-1'), 'quantity', 5, 'reference', ' ')), 'proves it');
reset role;
select t.breaks('take goods out of customs control', 'manager', t.gc_take('GC-2', t.gc_lot('GC-1'), 60), 'cst.file_move', '{cst.file_move}');
set role authenticated;
select t.ok('goods under control', '60 of 100 are on the way, 40 are open', t.gc_open(t.gc_lot('GC-1')) = 40 and public.fn_file_stock() #>> '{0,on_the_way}' = '60');
do $$ begin perform t.do(t.gc_move(jsonb_build_object('kind', 'TAKEN_BACK', 'move', t.gc_last(t.gc_lot('GC-1')), 'note', 'typed wrong'))); end $$;
select t.ok('goods under control', 'a line taken back gives the goods back', t.gc_open(t.gc_lot('GC-1')) = 100);
select t.refused('goods under control', 'and is taken back once', t.gc_move(jsonb_build_object('kind', 'TAKEN_BACK', 'move', t.gc_last(t.gc_lot('GC-1')), 'note', 'again')), 'taken back already');
do $$ begin perform t.do(t.gc_take('GC-2', t.gc_lot('GC-1'), 60)); perform t.do(t.cf_fact('GC-2', 'RELEASED', 'X-2')); perform t.do(t.cf_fact('GC-2', 'LEFT', 'G-2')); end $$;
select t.refused('goods under control', 'released goods do not come back by a click', t.gc_move(jsonb_build_object('kind', 'TAKEN_BACK', 'move', t.gc_last(t.gc_lot('GC-1')), 'note', 'typed wrong')), 'Take back that release first');
create temp view gc_event as select e ->> 'kind' kind, max((e ->> 'id')::bigint) id from jsonb_array_elements(t.cf_got('GC-1') -> 'events') e group by 1;
do $$ begin perform t.do(t.cf_step('GC-1', 'TAKEN_BACK', 'typed wrong', (select jsonb_build_object('event', id) from gc_event where kind = 'LEFT'))); end $$;
select t.refused('goods under control', 'the entry cannot be undone behind them', t.cf_step('GC-1', 'TAKEN_BACK', 'typed wrong', (select jsonb_build_object('event', id) from gc_event where kind = 'RELEASED')), 'have movements already');
select t.refused('goods under control', 'nor cancelled', t.cf_fact('GC-1', 'CANCELLED', 'C-1'), 'have movements already');
do $$ begin perform t.do(t.cf_fact('GC-1', 'LEFT', 'G-1')); end $$;

-- from one warehouse to another: the goods stay under control there, and the last one is settled
select t.gc_file('GC-3', 'BONDED', 'BONDED', 'TRANSFER', 'TR04', 'IP02');
do $$ begin perform t.do(t.gc_take('GC-3', t.gc_lot('GC-1'), 30)); end $$;
select t.refused('goods under control', 'a file with goods keeps its movement', t.cf_moves('GC-3', 'BONDED', 'FREE_ZONE', 'TRANSFER'), 'has goods already');
select t.gc_customs('GC-3');
do $$ begin perform t.do(t.cf_fact('GC-3', 'RELEASED', 'X-3')); end $$;
select t.ok('goods under control', 'they follow the rules of the second warehouse', t.gc_got('GC-3') #>> '{lots,0,account}' = 'IM08' and t.gc_got('GC-3') #>> '{lots,0,open}' = '30' and (t.gc_got('GC-3') #>> '{lots,0,taken_over}')::boolean);
select t.refused('goods under control', 'an arrival does not end the control in a warehouse', t.gc_end(t.gc_lot('GC-3'), 'ARRIVED', 30), 'cannot end the control');
do $$ begin perform t.cf_all('GC-1', 'RELEASE SETTLE'); perform t.do(t.gc_end(t.gc_lot('GC-1'), 'DUTY_PAID', 9)); end $$;
select t.as_person('approver');
select t.refused('goods under control', 'a file with one open meter is not closed', t.cf_step('GC-1', 'CLOSED', 'done'), 'still under customs control');
select t.as_person('manager');
do $$ begin perform t.do(t.gc_end(t.gc_lot('GC-1'), 'CUSTOMS_END', 1)); perform t.as_person('approver'); perform t.do(t.cf_step('GC-1', 'CLOSED', 'All settled')); perform t.as_person('manager'); end $$;
select t.ok('goods under control', 'it closes when nothing is open; the other warehouse still has its 30', t.cf_state('GC-1') = 'CLOSED' and jsonb_array_length(public.fn_file_stock()) = 1 and public.fn_file_stock() #>> '{0,open}' = '30');
select t.refused('goods under control', 'nothing moves in a closed file', t.gc_move(jsonb_build_object('kind', 'TAKEN_BACK', 'move', t.gc_last(t.gc_lot('GC-1')), 'note', 'typed wrong')), 'is closed');

-- a temporary export of before the app: written down once, comes back in parts, the rest stays abroad
select t.gc_file('GC-4', 'OVERSEAS', 'MAINLAND', 'RETURN', 'IM07', 'IP09', '{"earlier": true, "earlier_ref": "OLD-77"}');
select t.refused('goods under control', 'an earlier declaration without its line', t.gc_goods('GC-4', '{"earlier_ref": "OLD-77", "account": "EX02"}'), 'line of the earlier declaration');
select t.refused('goods under control', 'nor of a route that has nothing to do with it', t.gc_goods('GC-4', '{"earlier_ref": "OLD-77", "earlier_line": 1, "account": "IM08"}'), 'route of the earlier declaration');
select t.refused('goods under control', 'a declaration whose goods are here already', t.gc_goods('GC-4', '{"earlier_ref": "d-gc-1", "earlier_line": 1, "account": "EX02"}'), 'Take them from there');
do $$ begin perform t.do(t.gc_goods('GC-4', '{"earlier_ref": "OLD-77", "earlier_line": 1, "account": "EX02", "quantity": 12, "uom": "PCS", "description": "Exhibition stand", "marks": "SN 1 to 12"}'));
  perform t.do(t.gc_take('GC-4', t.gc_lot('GC-4'), 8)); end $$;
select t.gc_file('GC-5', 'OVERSEAS', 'OVERSEAS', 'SELL', 'EX15', 'EP04', '{"earlier": true, "earlier_ref": "OLD-77"}');
select t.refused('goods under control', 'the same line is not written down twice', t.gc_goods('GC-5', '{"earlier_ref": "old-77", "earlier_line": 1, "account": "EX03", "quantity": 12}'), 'written down already');
select t.refused('goods under control', 'what came back is not abroad any more', t.gc_take('GC-5', t.gc_lot('GC-4'), 5), 'Only 4 of these goods');
do $$ begin perform t.do(t.gc_take('GC-5', t.gc_lot('GC-4'), 4)); end $$;
select t.ok('goods under control', '8 came back and 4 stay: nothing is open', t.gc_open(t.gc_lot('GC-4')) = 0);

-- a final export owes nothing: it only says how much can still come back
select t.gc_file('GC-6', 'OVERSEAS', 'MAINLAND', 'RETURN', 'IM06', 'IP09', '{"earlier": true, "earlier_ref": "EXP-5"}');
do $$ begin perform t.do(t.gc_goods('GC-6', '{"earlier_ref": "EXP-5", "earlier_line": 2, "account": "EX01", "quantity": 500, "uom": "PCS"}')); perform t.do(t.gc_take('GC-6', t.gc_lot('GC-6'), 20)); end $$;
select t.ok('goods under control', 'the 480 pieces sold abroad are not under customs control', not exists (select 1 from jsonb_array_elements(public.fn_file_stock()) x where x ->> 'earlier_ref' = 'EXP-5') and t.gc_open(t.gc_lot('GC-6')) = 480);
select t.refused('goods under control', 'and have no last day', t.gc_move(jsonb_build_object('kind', 'LAST_DAY', 'lot', t.gc_lot('GC-6'), 'last_day', current_date + 5)), 'Nothing is owed');

-- transit ends with the confirmed arrival; a missing part stays open until its duty is paid
select t.gc_file('GC-7', 'CUSTOMS_OFFICE', 'FREE_ZONE', 'TRANSFER', 'TR03', 'IP02');
do $$ begin perform t.do(t.gc_goods('GC-7', '{"quantity": 10.5}')); end $$;
select t.gc_customs('GC-7');
do $$ begin perform t.do(t.cf_fact('GC-7', 'RELEASED', 'X-7')); perform t.do(t.gc_end(t.gc_lot('GC-7'), 'ARRIVED', 10)); end $$;
select t.ok('goods under control', 'what did not arrive stays open', t.gc_open(t.gc_lot('GC-7')) = 0.5);
select t.refused('goods under control', 'goods in transit are not sold', t.gc_end(t.gc_lot('GC-7'), 'SOLD', 0.5), 'cannot end the control');

-- a route that has its own module keeps its goods there, but may take from a warehouse
select t.gc_file('GC-8', 'BONDED', 'MAINLAND', 'SELL', 'IM01', 'IP01');
select t.refused('goods under control', 'goods of a final import are in the declaration', t.gc_goods('GC-8', '{}'), 'kept in its module');
do $$ begin perform t.do(t.gc_take('GC-8', t.gc_lot('GC-3'), 30)); end $$;
select t.ok('goods under control', 'it takes them out of the second warehouse', t.gc_open(t.gc_lot('GC-3')) = 0 and jsonb_array_length(t.gc_got('GC-8') -> 'lots') = 0 and jsonb_array_length(t.gc_got('GC-8') -> 'taken') = 1);

-- the goods of the shipment, and removing a line
select t.gc_file('GC-9', 'OVERSEAS', 'DUTY_FREE', 'SELL', 'IM13', 'IP01');
select t.refused('goods under control', 'a line of another shipment', t.gc_goods('GC-9', jsonb_build_object('shipment_line_id', gen_random_uuid())), 'not on this shipment');
do $$ begin perform t.do(t.gc_goods('GC-9', '{}')); perform t.do(format('select public.fn_file_lot_save(%L)', jsonb_build_object('file', t.cf('GC-9'), 'id', t.gc_lot('GC-9'), 'remove', true))); end $$;
select t.ok('goods under control', 'a wrong line is removed before the release', jsonb_array_length(t.gc_got('GC-9') -> 'lots') = 0);

-- who may
select t.as_person('purchaser');
select t.refused('goods under control', 'without a work role no goods', 'select public.fn_file_stock()', 'Only a manager');
select t.refused('goods under control', 'nor a change of them', t.gc_goods('GC-9', '{}'), 'Only a manager');
select t.as_person('delta_manager');
select t.refused('goods under control', 'another organization finds none', format('select public.fn_file_goods(%L)', t.cf('GC-1')), 'was not found');
select t.refused('goods under control', 'takes none', t.gc_end(t.gc_lot('GC-7'), 'ARRIVED', 0.5), 'was not found');
select t.ok('goods under control', 'and reads no rows', not exists (select 1 from cst.file_lot) and not exists (select 1 from cst.file_move) and public.fn_file_stock() = '[]');
reset role;
select t.refused('goods under control', 'a movement is never changed', 'update cst.file_move set quantity = 1 where kind = ''TAKEN''', 'never changed');
select t.refused('goods under control', 'nor deleted', 'delete from cst.file_move', 'never changed');
