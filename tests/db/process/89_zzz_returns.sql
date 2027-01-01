-- Returns on the mainland (docs/adr/0086): goods of a customer come back with an LIN, goods go back to a vendor with an LOU, never
-- more than the first shipment had, out of and into the lots they belong to.
set client_min_messages = warning;
reset role;
select t.both_ways(false);
select t.placed('DOMESTIC', null, 'DOMESTIC', null);
create function t.back_of(k text) returns jsonb language sql stable as $$ select r from jsonb_array_elements(public.fn_return_choices(null, t.id(k)) -> 'shipments') r $$;
create function t.first_line(k text) returns uuid language sql stable security definer as $$ select x.id from ops.shipment_line x where x.shipment_id = t.id(k) order by x.created_at, x.id limit 1 $$;
create function t.returns(k text, qty text, more jsonb default '{}') returns text language sql as $$
  select format('select public.fn_return_start(%L)', jsonb_build_object('key', gen_random_uuid(), 'first', t.id(k), 'why', 'Wrong colour', 'lines', jsonb_build_array(jsonb_build_object('line_id', t.first_line(k), 'qty', qty::numeric))) || more) $$;
create function t.newest_return(k text, first text) returns void language sql security definer as $$ select t.keep(k, (select r.shipment_id from ops.shipment_return r where r.first_id = t.id(first) order by r.created_at desc, r.shipment_id limit 1)) $$;
create function t.returned(k text) returns text language sql stable as $$ select (l ->> 'back') || ' of ' || (l ->> 'had') from jsonb_array_elements(t.back_of(k) -> 'lines') l $$;
create function t.sent_as(k text) returns jsonb language sql stable security definer as $$ select jsonb_build_object('module', m.code, 'party', s.counterparty_id, 'request', s.is_request, 'status', s.status, 'site', s.own_site_id) from public.shipments s join public.modules m on m.id = s.module_id where s.id = t.id(k) $$;
create function t.allocated(k text) returns numeric language sql stable security definer as $$ select l.allocated from ops.shipment_line x cross join lateral ops.fn_order_lines(array[ops.fn_line_order(x)]) l where x.id = t.first_line(k) $$;
create function t.on_the_way(k text) returns void language sql security definer as $$ update public.shipments set is_request = false, mot_code = 'DOMT', lsp_forwarder_id = t.id('T-SEA'), lsp_trucker_id = t.id('T-SEA') where id = t.id(k) $$;
grant execute on all functions in schema t to public;
-- a process of its own for LIN and LOU, as every organization has
insert into public.templates select (jsonb_populate_record(p, jsonb_build_object('id', gen_random_uuid(), 'module_id', m.id, 'name', 'Returns ' || m.code, 'tenant_id', t.id('NILE'), 'is_default', false, 'is_active', true))).* from public.templates p, public.modules m where p.id = t.id('template') and m.code::text in ('LIN', 'LOU');
select t.local_ship('RT-IN', 'LIN', 50), t.local_ship('RT-OUT', 'LOU', 30), t.local_ship('RT-WAIT', 'LIN', 5);
select t.sells('T-RAW');
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.came('RT-IN'); perform t.on_its_way('RT-OUT'); end $$;
select t.refused('returns', 'before the warehouse unloaded the goods', t.returns('RT-WAIT', '1'), 'after the warehouse loaded or unloaded');
select t.as_person('warehouse');
do $$ begin perform t.do(t.store('RT-IN', -1, '50', '8', '{"note": "Eight are torn"}')); perform t.do(t.grn('RT-IN', '[{"lot": "BUY-1", "qty": 50, "damaged": 8}]', 'GRN-90')); perform t.do(t.load_lots('RT-OUT', '30', '[{"lot": "BUY-1", "qty": 30}]')); end $$;

-- ---------- to a vendor: LIN first, the return is an LOU ----------
select t.as_person('manager');
select t.ok('returns', 'the shipments whose goods can go back, with their lines', t.back_of('RT-IN') @> '{"module": "LIN", "back": "LOU", "off": [], "lines": [{"had": 50, "back": 0, "left": 50}]}' and t.back_of('RT-WAIT') is null, t.back_of('RT-IN')::text);
select t.refused('returns', 'more than was unloaded', t.returns('RT-IN', '51'), 'Only 50 of this line can still be returned');
select t.refused('returns', 'without a reason', t.returns('RT-IN', '5', '{"why": " "}'), 'Say why');
select t.refused('returns', 'nothing', t.returns('RT-IN', '0'), 'above 0');
select t.refused('returns', 'goods of another shipment', t.returns('RT-IN', '5', jsonb_build_object('first', t.id('RT-OUT'))), 'goods of the first shipment');
select t.refused('returns', 'without goods', t.returns('RT-IN', '5', '{"lines": []}'), 'Choose the goods');
select t.as_person('seller');
select t.refused('no right', 'Sales returns goods to a vendor', t.returns('RT-IN', '5'), 'Only Purchasing');
select t.as_person('other_manager');
select t.refused('no right', 'another organization returns the goods', t.returns('RT-IN', '5'), 'Shipment not found');
reset role;
insert into public.organization_module_settings (organization_id, module_code, enabled) values (t.id('NILE'), 'LOU', false) on conflict (organization_id, module_code) do update set enabled = false;
set role authenticated;
select t.as_person('manager');
select t.ok('returns', 'the page says that the module of the return is off', t.back_of('RT-IN') @> '{"off": ["LOU"]}');
select t.refused('returns', 'the module of the return is switched off', t.returns('RT-IN', '5'), 'LOU is switched off');
select t.ok('returns', 'and what can be returned stays the same', t.returned('RT-IN') = '0 of 50', t.returned('RT-IN'));
reset role;
update public.organization_module_settings set enabled = true where organization_id = t.id('NILE') and module_code = 'LOU';
create table t.allocated_before as select t.allocated('RT-IN') as n;
grant select on t.allocated_before to public;
select t.breaks('return goods', 'manager', t.returns('RT-IN', '12'), 'ops.shipment_line', '{public.shipments,ops.shipment_return,ops.shipment_line,ops.shipment_order}');
select t.newest_return('RT-BACK', 'RT-IN');
set role authenticated;
select t.as_person('manager');
select t.ok('returns', 'the return is an LOU request to the same vendor', t.sent_as('RT-BACK') @> '{"module": "LOU", "request": true}' and t.sent_as('RT-BACK') ->> 'party' = t.sent_as('RT-IN') ->> 'party', t.sent_as('RT-BACK')::text);
select t.ok('returns', 'twelve are on their way back', t.returned('RT-IN') = '12 of 50', t.returned('RT-IN'));
select t.ok('returns', 'the order counts them neither as shipped again nor as taken back', t.allocated('RT-IN') = (select n from t.allocated_before), t.allocated('RT-IN')::text);
select t.ok('returns', 'both shipments show each other, with the reason', public.fn_shipment_goods(t.id('RT-BACK')) @> jsonb_build_object('return_of', jsonb_build_object('id', t.id('RT-IN'), 'why', 'Wrong colour'), 'can_return', false, 'holds', '[]'::jsonb) and public.fn_shipment_goods(t.id('RT-IN')) @> jsonb_build_object('can_return', true, 'returns', jsonb_build_array(jsonb_build_object('id', t.id('RT-BACK')))), public.fn_shipment_goods(t.id('RT-BACK'))::text);
select t.ok('returns', 'the return shows its goods with their order', jsonb_array_length(public.fn_shipment_order_details(t.id('RT-BACK')) #> '{0,lines}') = 1, public.fn_shipment_order_details(t.id('RT-BACK'))::text);
do $$ declare q text := t.returns('RT-IN', '3', t.key(31)); begin perform t.do(q); perform t.do(q); end $$;
select t.ok('again', 'the same return sent twice counts once', t.returned('RT-IN') = '15 of 50', t.returned('RT-IN'));
select t.refused('returns', 'two returns together exceed the shipment', t.returns('RT-IN', '36'), 'Only 35 of this line can still be returned');
reset role;
select t.newest_return('RT-BACK2', 'RT-IN');
update public.shipments set status = 'CANCELLED' where id = t.id('RT-BACK2');
set role authenticated;
select t.as_person('manager');
select t.ok('returns', 'a cancelled return gives its quantity back', t.returned('RT-IN') = '12 of 50', t.returned('RT-IN'));
select t.refused('returns', 'a return of a return', t.returns('RT-BACK', '1'), 'a return itself');
select t.refused('returns', 'goods of an order on a return', format('select public.fn_shipment_orders_save(%L, %L)', t.id('RT-BACK'), '{}'::uuid[]), 'only goods of the first shipment');
select t.as_person('warehouse');
select t.refused('returns', 'the first unloading is not opened again while goods go back', t.again('RT-IN', 'Wrong'), 'Cancel the return first');
reset role;
select t.on_the_way('RT-BACK');
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.on_its_way('RT-BACK'); end $$;
select t.as_person('warehouse');
select t.ok('returns', 'only the lot they came with is offered, with what stands in quarantine', t.lines_seen('RT-BACK') -> 'lots' @> '[{"lot": "BUY-1", "may": 20, "held": 8}]' and jsonb_array_length(t.lines_seen('RT-BACK') -> 'lots') = 1, t.lines_seen('RT-BACK')::text);
select t.refused('returns', 'another lot goes back', t.load_lots('RT-BACK', '12', '[{"lot": "LK-1", "qty": 12}]'), 'Only 0 of lot LK-1');
do $$ begin perform t.do(t.load_lots('RT-BACK', '12', '[{"lot": "BUY-1", "qty": 12}]')); end $$;
select t.ok('returns', 'the damaged ones went back first', t.there('T-RAW', 'BUY-1') = '8 usable 0 held' and t.booked('T-RAW', 'BUY-1') = '8 usable 0 held', t.booked('T-RAW', 'BUY-1'));
do $$ begin perform t.do(t.again('RT-BACK', 'Wrong truck')); end $$;
select t.ok('returns', 'opened again, they stand in quarantine as before', t.there('T-RAW', 'BUY-1') = '12 usable 8 held' and t.booked('T-RAW', 'BUY-1') = '12 usable 8 held', t.booked('T-RAW', 'BUY-1'));
do $$ begin perform t.do(t.store('RT-BACK', -1, '10', '0', jsonb_build_object('note', 'Two stay', 'lots', t.lines_of('RT-BACK', '[{"lot": "BUY-1", "qty": 10}]')))); end $$;
select t.as_person('manager');
select t.ok('returns', 'what really went counts', t.returned('RT-IN') = '10 of 50', t.returned('RT-IN'));

-- ---------- from a customer: LOU first, the return is an LIN ----------
select t.as_person('purchaser');
select t.refused('no right', 'Purchasing takes goods of a customer back', t.returns('RT-OUT', '5'), 'Only Sales');
select t.as_person('seller');
do $$ begin perform t.do(t.returns('RT-OUT', '9')); end $$;
reset role;
select t.newest_return('RT-HOME', 'RT-OUT');
select t.on_the_way('RT-HOME');
set role authenticated;
select t.as_person('manager');
select t.ok('returns', 'the return is an LIN from the same customer', t.sent_as('RT-HOME') @> '{"module": "LIN"}' and t.sent_as('RT-HOME') ->> 'party' = t.sent_as('RT-OUT') ->> 'party');
do $$ begin perform t.came('RT-HOME'); end $$;
select t.as_person('warehouse');
do $$ begin perform t.do(t.store('RT-HOME', -1, '9', '2', '{"note": "Two are open"}')); end $$;
select t.ok('returns', 'it waits for its GRN, and names the lot the goods left from', t.in_home('RT-HOME') = 'UNLOAD RECEIVE' and t.lines_seen('RT-HOME') @> '{"back": [{"lot": "BUY-1", "qty": 30}]}', t.lines_seen('RT-HOME')::text);
select t.refused('returns', 'back into a lot they did not leave from', t.grn('RT-HOME', '[{"lot": "LK-1", "qty": 9, "damaged": 2}]', 'GRN-91'), 'there already');
do $$ begin perform t.do(t.grn('RT-HOME', '[{"lot": "BUY-1", "qty": 6}, {"lot": "BACK-1", "qty": 3, "damaged": 2}]', 'GRN-91')); end $$;
select t.ok('returns', 'they are usable in that lot, and the rest in a new one without a vendor', t.booked('T-RAW', 'BUY-1') = t.there('T-RAW', 'BUY-1') and t.lot_of('T-RAW', 'BUY-1') @> '{"usable": 16}' and t.there('T-RAW', 'BACK-1') = '1 usable 2 held' and t.lot_of('T-RAW', 'BACK-1') @> '{"party": null}', t.lot_of('T-RAW', 'BUY-1')::text);
do $$ begin perform t.do(t.again('RT-HOME', 'Counted again')); perform t.do(t.store('RT-HOME', -1, '9')); perform t.do(t.grn('RT-HOME', '[{"lot": "BUY-1", "qty": 9}]', 'GRN-92')); end $$;
select t.ok('returns', 'taken back and received again', t.there('T-RAW', 'BUY-1') = t.booked('T-RAW', 'BUY-1') and t.lot_of('T-RAW', 'BUY-1') @> '{"usable": 19}', t.there('T-RAW', 'BUY-1'));
select t.as_person('manager');
select t.ok('returns', 'the list finds a shipment by its words, and leaves the returns out', (select count(*) = 1 from jsonb_array_elements(public.fn_return_choices(t.ref_of('RT-OUT')) -> 'shipments') r where r ->> 'id' = t.id('RT-OUT')::text) and public.fn_return_choices('no such words') @> '{"may": true, "shipments": []}'
  and not exists (select 1 from jsonb_array_elements(public.fn_return_choices() -> 'shipments') r where r ->> 'id' in (t.id('RT-HOME')::text, t.id('RT-BACK')::text)));

-- ---------- a partner that is in a zone now ----------
reset role;
select t.placed('DOMESTIC', null, 'FREE_ZONE', 'PORT SAID');
set role authenticated;
select t.as_person('manager');
select t.ok('returns', 'over the customs border the goods go back with an FOU (docs/adr/0103)', t.back_of('RT-IN') @> '{"back": "FOU", "off": []}', t.back_of('RT-IN')::text);
reset role;
select t.placed('DOMESTIC', null, 'DOMESTIC', null);
select t.both_ways(true);
-- the raw material is one again for the tests that follow
select t.sells('T-FG');
