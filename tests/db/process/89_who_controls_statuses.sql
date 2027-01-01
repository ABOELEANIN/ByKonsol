-- The Portal Super Admin controls the statuses of a shipment; the people of a shipment correct its dates (owner, 30 Dec 2026).
reset role;
set client_min_messages = warning;
create function t.statuses(p_code text, p_change jsonb) returns text language sql stable security definer as $$
  select format('select public.fn_shipment_statuses_save(%L)', (select jsonb_agg(case when s ->> 'code' = p_code then s || p_change else s end) from jsonb_array_elements(public.fn_shipment_statuses()) s)) $$;
create function t.set_status(p_code text, p_change jsonb) returns void language plpgsql as $$ begin execute t.statuses(p_code, p_change); end $$;
create function t.status_of(k text) returns text language sql stable as $$ select s ->> 'status' from jsonb_array_elements(public.fn_my_map(null, false) -> 'shipments') s where s ->> 'id' = t.id(k)::text $$;
create function t.dates(k text, p jsonb) returns text language sql stable security definer as $$ select format('select public.fn_shipment_dates_save(%L, %L)', t.id(k), p) $$;
create function t.set_dates(k text, p jsonb) returns void language plpgsql as $$ begin execute t.dates(k, p); end $$;
create function t.moment_of(n int) returns text language sql stable as $$ select (date_trunc('hour', now()) - make_interval(days => n))::text $$;
create function t.date_of(k text, p_code text) returns text language sql stable as $$ select e ->> 'at' from jsonb_array_elements(public.fn_shipment_dates(t.id(k))) e where e ->> 'code' = p_code $$;
grant execute on all functions in schema t to public;
do $$ begin perform t.ship_of('S-FIN', 'FIN', 'OFCL'); perform t.ship_of('S-FOU', 'FOU', 'OFCL'); perform t.ship_of('S-LOU', 'LOU', 'DOMT'); end $$;
set role authenticated;

-- the rule as it always was
select t.as_person('manager');
select t.ok('statuses', 'everyone reads the eight statuses, in the order of the route', (select string_agg(s ->> 'code', ' ' order by n) from jsonb_array_elements(public.fn_shipment_statuses()) with ordinality x (s, n))
  = 'BOOKED EXPORT_CUSTOMS LOADING IN_TRANSIT ARRIVED AT_CUSTOMS CLEARED DELIVERED');
select t.ok('statuses', 'the events to choose from come in their usual order', (select string_agg(e ->> 'code', ' ' order by n) from jsonb_array_elements(public.fn_shipment_events()) with ordinality x (e, n)) like 'CARGO_READY PICKUP %DEPARTURE ARRIVAL CUSTOMS_DECLARED RELEASED%EMPTY_RETURNED');
select t.ok('statuses', 'My MAP gets them too', jsonb_array_length(public.fn_my_map(null, false) -> 'statuses') = 8);
select t.ok('statuses', 'without a date it is booked', t.status_of('S-FIN') = 'BOOKED', t.status_of('S-FIN'));
select t.set_dates('S-FIN', jsonb_build_object('LOADED', t.moment_of(9)));
select t.ok('statuses', 'a corrected date moves the status', t.status_of('S-FIN') = 'LOADING', t.status_of('S-FIN'));
select t.set_dates('S-FIN', jsonb_build_object('CUSTOMS_DECLARED', t.moment_of(5)));
select t.ok('statuses', 'papers made before the arrival wait for it', t.status_of('S-FIN') = 'LOADING', t.status_of('S-FIN'));
reset role;
do $$ begin perform t.reached('S-FIN', 'DEPARTURE', 8), t.reached('S-LOU', 'DEPARTURE', 3); end $$;
set role authenticated;
select t.ok('statuses', 'departed', t.status_of('S-FIN') = 'IN_TRANSIT' and t.status_of('S-LOU') = 'IN_TRANSIT', concat_ws(' ', t.status_of('S-FIN'), t.status_of('S-LOU')));
reset role;
do $$ begin perform t.reached('S-FIN', 'ARRIVAL', 6), t.reached('S-LOU', 'ARRIVAL', 2); end $$;
set role authenticated;
select t.ok('statuses', 'arrived and declared', t.status_of('S-FIN') = 'AT_CUSTOMS', t.status_of('S-FIN'));
select t.ok('statuses', 'at home the arrival is the delivery', t.status_of('S-LOU') = 'DELIVERED', t.status_of('S-LOU'));
reset role;
do $$ begin perform t.reached('S-LOU', 'DELIVERED', 3); end $$;
set role authenticated;
select t.ok('statuses', 'with a delivery of its own, that date counts', (select (s ->> 'status_at')::timestamptz < now() - interval '60 hours' from jsonb_array_elements(public.fn_my_map(null, false) -> 'shipments') s where s ->> 'id' = t.id('S-LOU')::text));
reset role;
delete from ops.milestone where shipment_id = t.id('S-LOU') and event_code = 'DELIVERED';
set role authenticated;
select t.set_dates('S-FIN', jsonb_build_object('RELEASED', t.moment_of(4)));
select t.ok('statuses', 'released', t.status_of('S-FIN') = 'CLEARED', t.status_of('S-FIN'));
select t.set_dates('S-FIN', jsonb_build_object('DELIVERED', t.moment_of(3)));
select t.ok('statuses', 'delivered', t.status_of('S-FIN') = 'DELIVERED', t.status_of('S-FIN'));
select t.set_dates('S-FIN', '{"DELIVERED": ""}');
select t.ok('statuses', 'an emptied date takes the status back', t.status_of('S-FIN') = 'CLEARED', t.status_of('S-FIN'));
select t.ok('statuses', 'and what was not sent stays', t.date_of('S-FIN', 'LOADED') is not null and t.date_of('S-FIN', 'DELIVERED') is null);
select t.set_dates('S-FOU', jsonb_build_object('CUSTOMS_DECLARED', t.moment_of(3)));
select t.ok('statuses', 'an export passes customs before it leaves', t.status_of('S-FOU') = 'EXPORT_CUSTOMS', t.status_of('S-FOU'));
select t.set_dates('S-FOU', jsonb_build_object('RELEASED', t.moment_of(2)));
select t.ok('statuses', 'and is loaded once released', t.status_of('S-FOU') = 'LOADING', t.status_of('S-FOU'));

-- what a date may not be
select t.refused('statuses', 'no date in the future', t.dates('S-FIN', jsonb_build_object('DELIVERED', t.moment_of(-3))), 'cannot be in the future');
select t.refused('statuses', 'not delivered before the arrival', t.dates('S-FIN', jsonb_build_object('DELIVERED', t.moment_of(7))), 'not in the right order');
select t.refused('statuses', 'not released before the declaration', t.dates('S-FIN', jsonb_build_object('RELEASED', t.moment_of(6))), 'not in the right order');
select t.refused('statuses', 'not loaded after the departure', t.dates('S-FIN', jsonb_build_object('LOADED', t.moment_of(2))), 'not in the right order');
select t.refused('statuses', 'no customs at home', t.dates('S-LOU', jsonb_build_object('RELEASED', t.moment_of(1))), 'does not belong');
select t.ok('statuses', 'the change says who typed it', (select source = 'MANUAL' from ops.milestone where shipment_id = t.id('S-FIN') and event_code = 'RELEASED'));
select t.as_person('other_manager');
select t.refused('statuses', 'another organization does not reach it', t.dates('S-FIN', '{"LOADED": ""}'), 'Shipment not found');
select t.ok('statuses', 'nor reads it', public.fn_shipment_dates(t.id('S-FIN')) is null);

-- who controls the rule, and what it may be
select t.as_person('manager');
select t.refused('statuses', 'a manager cannot change the rule', t.statuses('CLEARED', '{"name": "Free"}'), 'Only the Portal Super Admin');
select t.refused('statuses', 'nor read the table', 'select * from ops.shipment_status', 'permission denied');
select t.as_person('two_factor_super');
select t.refused('statuses', 'a date leads to one status', t.statuses('CLEARED', '{"import": ["CUSTOMS_DECLARED"]}'), 'one status only');
select t.refused('statuses', 'an unknown date', t.statuses('CLEARED', '{"import": ["MOON"]}'), 'cannot lead to a status');
select t.refused('statuses', 'the start has no date', t.statuses('BOOKED', '{"import": ["GATE_OUT"]}'), 'cannot lead to a status');
select t.refused('statuses', 'the end needs one', t.statuses('DELIVERED', '{"export": []}'), 'at least one event');
select t.refused('statuses', 'an import has no export customs', t.statuses('EXPORT_CUSTOMS', '{"import": []}'), 'no statuses of a shipment');
select t.refused('statuses', 'a colour is a colour', t.statuses('CLEARED', '{"color": "green"}'), 'not a colour');
select t.refused('statuses', 'a short name', t.statuses('CLEARED', jsonb_build_object('name', repeat('x', 41))), 'at most 40');
select t.refused('statuses', 'all of them or none', 'select public.fn_shipment_statuses_save(''[]'')', 'no statuses of a shipment');
select t.refused('statuses', 'a list, not a word', 'select public.fn_shipment_statuses_save(''"x"'')', 'no statuses of a shipment');

-- what it changes, for everyone
select t.set_status('CLEARED', '{"name": " Free to go ", "color": "#a3e635", "import": ["GATE_OUT"]}');
select t.as_person('manager');
select t.ok('statuses', 'a name and a colour for everyone', (select s ->> 'name' = 'Free to go' and s ->> 'color' = '#A3E635' from jsonb_array_elements(public.fn_my_map(null, false) -> 'statuses') s where s ->> 'code' = 'CLEARED'));
select t.ok('statuses', 'another date leads to it now', t.status_of('S-FIN') = 'AT_CUSTOMS', t.status_of('S-FIN'));
reset role;
do $$ begin perform t.reached('S-FIN', 'GATE_OUT', 1); end $$;
select t.ok('statuses', 'the change is in the history', exists (select 1 from audit.change_log where table_name = 'ops.shipment_status' and new_values ->> 'name' = 'Free to go'));
select t.ok('statuses', 'and the name is asked for in 12 languages', exists (select 1 from public.record_texts where tbl = 'ops.shipment_status' and typed = 'Free to go'));
set role authenticated;
select t.as_person('manager');
select t.ok('statuses', 'once it is recorded', t.status_of('S-FIN') = 'CLEARED', t.status_of('S-FIN'));
select t.as_person('two_factor_super');
select t.set_status('AT_CUSTOMS', '{"import": []}');
select t.set_status('CLEARED', '{"import": []}');
select t.as_person('manager');
select t.ok('statuses', 'a status without a date is switched off', t.status_of('S-FIN') = 'ARRIVED', t.status_of('S-FIN'));

-- a planned departure
reset role;
update ops.milestone set actual_at = null, planned_at = now() - interval '1 day' where shipment_id = t.id('S-LOU') and event_code = 'DEPARTURE';
update ops.milestone set actual_at = null where shipment_id = t.id('S-LOU') and event_code = 'ARRIVAL';
set role authenticated;
select t.as_person('manager');
select t.ok('statuses', 'a planned departure that has passed counts', t.status_of('S-LOU') = 'IN_TRANSIT', t.status_of('S-LOU'));
select t.as_person('two_factor_super');
select t.set_status('IN_TRANSIT', '{"planned": false}');
select t.as_person('manager');
select t.ok('statuses', 'unless that is switched off', t.status_of('S-LOU') = 'BOOKED', t.status_of('S-LOU'));

-- the later tests see the rule and the map as before
select t.as_person('two_factor_super');
select t.set_status('IN_TRANSIT', '{"planned": true}');
select t.set_status('AT_CUSTOMS', '{"import": ["CUSTOMS_DECLARED"]}');
select t.set_status('CLEARED', '{"name": "", "color": "", "import": ["RELEASED"]}');
select t.ok('statuses', 'an empty name brings the standard back', (select s ->> 'name' is null and s ->> 'color' is null from jsonb_array_elements(public.fn_shipment_statuses()) s where s ->> 'code' = 'CLEARED'));
reset role;

-- the list of event codes (Master Data)
insert into public.mdx_tables (code, title, grp, kind, scope, cols, key_cols, access)
  select 'EVT', 'EVENT CODE', 'Shipping', 'Lookup', 'portal', '[{"n": "EVT_CODE", "t": "text"}, {"n": "EVT_SEQ", "t": "number"}, {"n": "EVT_NAME", "t": "text"}, {"n": "ACTIVE", "t": "yesno"}]', array['EVT_CODE'], '{"lm": "R", "ext": "R", "int": "R"}'
  where not exists (select 1 from public.mdx_tables where code = 'EVT');
select t.ok('statuses', 'the event codes are a list of Master Data', exists (select 1 from public.mdx_rows where row_key = 'RELEASED' and data ->> 'EVT_NAME' = 'Released' and data ->> 'ACTIVE' = 'Y'));
select t.refused('statuses', 'only an event of the list can be recorded', $$insert into ops.milestone (shipment_id, tenant_id, event_code) values (t.id('S-FIN'), t.id('NILE'), 'MOON')$$, 'milestone_event_code_fkey');
select t.refused('statuses', 'the app keeps the codes it writes', $$delete from md.evt where evt_code = 'CUT_OFF'$$, 'records this event itself');
select t.refused('statuses', 'also from another name', $$update md.evt set evt_code = 'FREED' where evt_code = 'RELEASED'$$, 'records this event itself');
insert into md.evt (tenant_id, row_key, evt_code, evt_seq, evt_name) values (t.id('BYK'), 'INSPECTED', 'INSPECTED', 145, 'Inspected');
set role authenticated;
select t.as_person('two_factor_super');
select t.set_status('AT_CUSTOMS', '{"import": ["CUSTOMS_DECLARED", "INSPECTED"]}');
select t.as_person('manager');
select t.set_dates('S-FIN', jsonb_build_object('RELEASED', '', 'CUSTOMS_DECLARED', '', 'INSPECTED', t.moment_of(4)));
select t.ok('statuses', 'an event of the owner''s own leads to a status, and its date is entered on the shipment', t.status_of('S-FIN') = 'AT_CUSTOMS' and t.date_of('S-FIN', 'INSPECTED') is not null, t.status_of('S-FIN'));
reset role;
select t.refused('statuses', 'while it leads to a status it stays', $$delete from md.evt where evt_code = 'INSPECTED'$$, 'SHIPMENT STATUS SETTINGS first');
set role authenticated;
select t.as_person('two_factor_super');
select t.set_status('AT_CUSTOMS', '{"import": ["CUSTOMS_DECLARED"]}');
reset role;
delete from ops.milestone where event_code = 'INSPECTED';
delete from md.evt where evt_code = 'INSPECTED';
select t.ok('statuses', 'after that it can go', not exists (select 1 from md.evt where evt_code = 'INSPECTED'));
update public.shipments set status = 'CANCELLED' where id = any (array[t.id('S-FIN'), t.id('S-FOU'), t.id('S-LOU')]);
