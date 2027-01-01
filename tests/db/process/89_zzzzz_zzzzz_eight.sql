-- The eight statuses of a shipment, side by side (docs/adr/0096): how each follows, and what the Portal Super Admin sets.
set client_min_messages = warning;
reset role;
create function t.eight(ship text, a text) returns jsonb language sql stable as $$ select x from jsonb_array_elements(public.fn_shipment_statuses_of(t.id(ship))) x where x ->> 'area' = a $$;
create function t.code8(ship text, a text) returns text language sql stable as $$ select t.eight(ship, a) ->> 'code' $$;
create function t.values_sql(a text, p_more jsonb default '[]', p_without text default null) returns text language sql stable security definer as $$
  select format('select public.fn_status_values_save(%L, %L)', a, coalesce((select jsonb_agg(v) from jsonb_array_elements(public.fn_status_values()) v where v ->> 'area' = a and v ->> 'name' is distinct from p_without), '[]') || p_more) $$;
create function t.own8(n text, p_after text, p_event text) returns jsonb language sql immutable as $$ select jsonb_build_array(jsonb_build_object('name', n, 'own', true, 'after', p_after, 'event', p_event)) $$;
create function t.decl8(ship text, p_status text, p_released boolean default false) returns void language plpgsql security definer as $$
begin
  perform set_config('session_replication_role', 'replica', true);
  update cst.declaration set status = p_status where id = t.rec_decl(ship);
  perform set_config('session_replication_role', 'origin', true);
end $$;
create function t.lou8() returns uuid language sql stable security definer as $$ select s.id from public.shipments s join public.modules m on m.id = s.module_id join ops.shipment_order o on o.shipment_id = s.id where m.code::text = 'LOU' and s.tenant_id = t.id('NILE') and not s.is_request and s.status <> 'CANCELLED' order by s.created_at, s.id limit 1 $$;
grant execute on all functions in schema t to public;
-- what the lists before left open
update cst.inspection set removed_at = now(), removed_by = t.id('manager'), removed_why = 'Only a test' where shipment_id = t.id('WF') and removed_at is null;
update cst.approval set removed_at = now(), removed_by = t.id('manager'), removed_why = 'Only a test' where shipment_id = t.id('WF') and removed_at is null;

set role authenticated;
select t.as_person('manager');
select t.ok('eight statuses', 'eight in the order of the page', (select string_agg(x ->> 'area', ' ' order by n) from jsonb_array_elements(public.fn_shipment_statuses_of(t.id('WF'))) with ordinality j (x, n))
  = 'COMMERCIAL LOGISTICS CUSTOMS REGULATORY FINANCIAL DELIVERY LIABILITY RECONCILIATION');
select t.ok('eight statuses', 'without customs there are three', (select string_agg(x ->> 'area', ' ' order by n) from jsonb_array_elements(public.fn_shipment_statuses_of(t.lou8())) with ordinality j (x, n)) = 'COMMERCIAL LOGISTICS DELIVERY');
select t.ok('eight statuses', 'a shipping request has none', public.fn_shipment_statuses_of(t.id('CO-REQ')) is null);
select t.ok('eight statuses', 'the logistics status is the one of My MAP, for every shipment', not exists (select 1 from jsonb_array_elements(public.fn_my_map(null, false) -> 'shipments') s
  cross join lateral (select x ->> 'code' as code from jsonb_array_elements(public.fn_shipment_statuses_of((s ->> 'id')::uuid)) x where x ->> 'area' = 'LOGISTICS') o where o.code <> s ->> 'status'));
select t.ok('eight statuses', 'of two declarations the one furthest behind counts, with its number', t.eight('WF', 'CUSTOMS') @> '{"code": "CUS_RELEASED", "n": 2, "of": 2}', t.eight('WF', 'CUSTOMS')::text);
select t.decl8('WF', 'LODGED');
select t.ok('eight statuses', 'registered, 1 of 2', t.eight('WF', 'CUSTOMS') @> '{"code": "CUS_REGISTERED", "n": 1, "of": 2}', t.eight('WF', 'CUSTOMS')::text);
select t.ok('eight statuses', 'nothing is assessed for that one', t.eight('WF', 'FINANCIAL') @> '{"code": "FIN_NOT_ASSESSED", "n": 1, "of": 2}', t.eight('WF', 'FINANCIAL')::text);
select t.ok('eight statuses', 'and the delivery waits for the release', t.code8('WF', 'DELIVERY') = 'DEL_AWAITING_RELEASE', t.code8('WF', 'DELIVERY'));
do $$ begin perform t.do(t.rec_sql('WF', 'INSPECTION', 'E1', jsonb_build_object('what', 'INSPECTION', 'authority', 'CUSTOMS', 'result', 'OPEN', 'happened_on', public.fn_today()))); end $$;
select t.ok('eight statuses', 'customs looks at the goods', t.code8('WF', 'CUSTOMS') = 'CUS_INSPECTION', t.code8('WF', 'CUSTOMS'));
do $$ begin perform t.do(t.rec_sql('WF', 'INSPECTION', 'E1', jsonb_build_object('what', 'INSPECTION', 'authority', 'CUSTOMS', 'result', 'FAILED', 'note', 'Other goods', 'happened_on', public.fn_today(), 'answered_on', public.fn_today()))); end $$;
select t.ok('eight statuses', 'a failed inspection stops it', t.code8('WF', 'CUSTOMS') = 'CUS_ON_HOLD', t.code8('WF', 'CUSTOMS'));
do $$ begin perform t.do(t.rec_out('WF', 'INSPECTION', 'E1', 'Only a test')); end $$;
select t.decl8('WF', 'DRAFT');
select t.ok('eight statuses', 'a draft is being prepared', t.code8('WF', 'CUSTOMS') in ('CUS_PREPARING', 'CUS_READY'), t.code8('WF', 'CUSTOMS'));
select t.decl8('WF', 'ASSESSED');
select t.ok('eight statuses', 'assessed and its duties not paid', t.code8('WF', 'CUSTOMS') = 'CUS_ASSESSED' and t.code8('WF', 'FINANCIAL') = 'FIN_DUTIES_PENDING', t.eight('WF', 'FINANCIAL')::text);
select t.decl8('WF', 'RELEASED');
select t.ok('eight statuses', 'released means paid', t.code8('WF', 'FINANCIAL') = 'FIN_PAID', t.code8('WF', 'FINANCIAL'));

-- the authorities, with their names; registers that ran out in the tests before would come first
reset role;
set session_replication_role = replica;
create temp table ran_out as select id, valid_until from cst.customs_authorization where tenant_id = t.id('NILE') and valid_until < public.fn_today();
update cst.customs_authorization set valid_until = public.fn_today() + 30 where id in (select id from ran_out);
set session_replication_role = origin;
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(t.rec_sql('WF', 'APPROVAL', 'E2', '{"authority": "GOEIC", "status": "ASKED"}')); end $$;
select t.ok('eight statuses', 'pending, with the name of the authority', t.code8('WF', 'REGULATORY') = 'REG_PENDING' and t.eight('WF', 'REGULATORY') ->> 'who' ~ 'GOEIC', t.eight('WF', 'REGULATORY')::text);
do $$ begin perform t.do(t.rec_sql('WF', 'APPROVAL', 'E2', jsonb_build_object('authority', 'GOEIC', 'status', 'REFUSED', 'note', 'No certificate', 'answered_on', public.fn_today()))); end $$;
select t.ok('eight statuses', 'refused', t.code8('WF', 'REGULATORY') = 'REG_REFUSED', t.eight('WF', 'REGULATORY')::text);
do $$ begin perform t.do(t.rec_out('WF', 'APPROVAL', 'E2', 'Only a test')); end $$;

-- goods under customs control
reset role;
set session_replication_role = replica;
update cst.customs_authorization a set valid_until = r.valid_until from ran_out r where r.id = a.id;
update cst.declaration set regime = 'TEMP_ADMISSION' where id = t.rec_decl('WF');
set session_replication_role = origin;
set role authenticated;
select t.as_person('manager');
select t.ok('eight statuses', 'goods under temporary admission are an open liability', t.code8('WF', 'LIABILITY') = 'LIA_OPEN' and t.code8('WF', 'RECONCILIATION') = 'REC_NOT_YET_DUE', concat_ws(' ', t.code8('WF', 'LIABILITY'), t.code8('WF', 'RECONCILIATION')));
select t.ok('eight statuses', 'their duties are suspended', t.code8('WF', 'FINANCIAL') in ('FIN_SUSPENDED', 'FIN_GUARANTEE'), t.eight('WF', 'FINANCIAL')::text);
reset role;
set session_replication_role = replica;
update cst.declaration set regime = 'HOME_USE' where id = t.rec_decl('WF');
set session_replication_role = origin;
set role authenticated;

-- the values: only the Portal Super Admin changes them
select t.as_person('manager');
select t.refused('no right', 'a logistics manager changes the values of a status', t.values_sql('CUSTOMS'), 'Only the Portal Super Admin');
select t.as_person('two_factor_super');
select t.refused('wrong input', 'a status that does not exist', t.values_sql('MOON'), 'no statuses of a shipment');
select t.refused('wrong input', 'an own status without a name', t.values_sql('CUSTOMS', t.own8(' ', 'CUS_READY', 'ARRIVAL')), 'needs a name');
select t.refused('wrong input', 'an own status without a place', t.values_sql('CUSTOMS', t.own8('Waiting', 'COM_SHIPPED', 'ARRIVAL')), 'stands behind');
select t.refused('wrong input', 'an own status with an unknown event', t.values_sql('CUSTOMS', t.own8('Waiting', 'CUS_READY', 'MOON')), 'event that sets');
select t.refused('wrong input', 'two values with one name', t.values_sql('CUSTOMS', t.own8('Waiting', 'CUS_READY', 'ARRIVAL') || t.own8('waiting', 'CUS_ASSESSED', 'ARRIVAL')), 'same name');
select t.refused('wrong input', 'two values at one place with one event', t.values_sql('CUSTOMS', t.own8('Waiting', 'CUS_READY', 'ARRIVAL') || t.own8('Other', 'CUS_READY', 'ARRIVAL')), 'same event');
select t.refused('wrong input', 'a code somebody made up', t.values_sql('CUSTOMS', '[{"code": "CUS_MOON", "own": false}]'), 'no statuses of a shipment');
select t.refused('wrong input', 'a colour that is none', t.values_sql('CUSTOMS', t.own8('Waiting', 'CUS_READY', 'ARRIVAL') #- '{0,color}' || '[]') || ' where false or public.fn_status_values_save(''CUSTOMS'', ''[{"code": "CUS_READY", "color": "green"}]'') is null', 'not a colour');
reset role;
select t.breaks('save the values of a status', 'two_factor_super', t.values_sql('CUSTOMS', t.own8('Papers at the port', 'CUS_RELEASED', 'GATE_OUT')), 'ops.status_value', '{ops.status_value}');
set role authenticated;
select t.as_person('two_factor_super');
do $$ begin perform t.do(t.values_sql('CUSTOMS', t.own8('papers at the port', 'CUS_RELEASED', 'GATE_OUT'), 'Papers at the port')); end $$;
select t.ok('again', 'the same values sent twice are there once', (select count(*) = 1 from jsonb_array_elements(public.fn_status_values()) v where v ->> 'area' = 'CUSTOMS' and (v ->> 'own')::boolean));
select t.as_person('manager');
select t.ok('works', 'an own status waits for its event', t.eight('WF', 'CUSTOMS') -> 'own' is null);
reset role;
do $$ begin perform t.reached('WF', 'GATE_OUT', 1); end $$;
set role authenticated;
select t.as_person('manager');
select t.ok('works', 'an own status shows once its event is recorded', t.eight('WF', 'CUSTOMS') @> '{"code": "CUS_RELEASED", "own": {"name": "papers at the port"}}', t.eight('WF', 'CUSTOMS')::text);
select t.ok('eight statuses', 'the goods left the port', t.code8('WF', 'DELIVERY') = 'DEL_ON_THE_WAY', t.code8('WF', 'DELIVERY'));
select t.decl8('WF', 'ASSESSED');
select t.ok('eight statuses', 'an own status belongs to its place', t.eight('WF', 'CUSTOMS') -> 'own' is null);
select t.decl8('WF', 'RELEASED');
reset role;
select t.ok('who did it', 'save the values of a status', exists (select 1 from audit.change_log l where l.table_name = 'ops.status_value' and l.new_values ->> 'name' = 'papers at the port' and l.actor = t.id('two_factor_super')));
select t.ok('eight statuses', 'its name is asked for in 12 languages', exists (select 1 from public.record_texts where tbl = 'ops.status_value' and typed = 'papers at the port'));
select t.refused('eight statuses', 'the code of an event in use stays', 'update md.evt set evt_code = ''GATE_OUT_2'' where evt_code = ''GATE_OUT''', '');
set role authenticated;
select t.as_person('two_factor_super');
do $$ begin perform t.do(t.values_sql('CUSTOMS', '[]', 'papers at the port')); end $$;
select t.ok('afterwards', 'save the values of a status', not exists (select 1 from jsonb_array_elements(public.fn_status_values()) v where (v ->> 'own')::boolean));
do $$ begin perform t.do(format('select public.fn_status_values_save(''DELIVERY'', %L)', (select jsonb_agg(case when v ->> 'code' = 'DEL_READY' then v || '{"name": "Call the truck", "color": "#00ff00"}' else v end) from jsonb_array_elements(public.fn_status_values()) v where v ->> 'area' = 'DELIVERY'))); end $$;
reset role;
delete from ops.milestone where shipment_id = t.id('WF') and event_code = 'GATE_OUT';
set role authenticated;
select t.as_person('manager');
select t.ok('works', 'a name and a colour for everyone', t.eight('WF', 'DELIVERY') @> '{"code": "DEL_READY", "name": "Call the truck", "color": "#00FF00"}', t.eight('WF', 'DELIVERY')::text);
select t.as_person('two_factor_super');
do $$ begin perform t.do(format('select public.fn_status_values_save(''DELIVERY'', %L)', (select jsonb_agg(v || '{"name": null, "color": null}') from jsonb_array_elements(public.fn_status_values()) v where v ->> 'area' = 'DELIVERY'))); end $$;
reset role;
