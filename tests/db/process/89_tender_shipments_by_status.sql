-- The page SHIPMENTS (docs/adr/0054): every shipment of the organization stands in one tab, that of its request, of the phase of its first open step, or of its end.
set client_min_messages = warning;
reset role;
create function t.tab(key text, module text default '', search text default '', page int default 1) returns jsonb language sql stable as $$ select public.fn_shipment_board(key, module, search, page) $$;
create function t.in_tab(k text, key text) returns jsonb language sql stable as $$ select r from jsonb_array_elements(t.tab(key, '', (select reference from public.shipments where id = t.id(k))) -> 'rows') r where r ->> 'id' = t.id(k)::text $$;
create function t.phase_of(ship text) returns text language sql stable security definer as $$ select upper(btrim(h.name)) from public.shipment_steps q join public.steps s on s.id = q.step_id join public.phases h on h.id = s.phase_id where q.shipment_id = t.id(ship) limit 1 $$;
create function t.put(ship text, column_name text, value text) returns void language plpgsql security definer as $$ begin
  perform set_config('session_replication_role', 'replica', true);
  execute format('update public.shipments set %I = %L where id = %L', column_name, value, t.id(ship));
  perform set_config('session_replication_role', 'origin', true); end $$;
grant execute on all functions in schema t to public;
set role authenticated;
select t.as_person('manager');
select t.lship('BOARD-1');
select t.ok('shipments by status', 'a running shipment stands in the phase of its open step', t.in_tab('BOARD-1', t.phase_of('BOARD-1')) #>> '{steps,0,id}' = t.ss('BOARD-1', 'l_pay')::text, t.phase_of('BOARD-1'));
select t.ok('shipments by status', 'the manager can do that step', (t.in_tab('BOARD-1', t.phase_of('BOARD-1')) #>> '{steps,0,may}')::boolean);
select t.done('BOARD-1', 'l_pay');
select t.ok('shipments by status', 'then the next step waits, and one more is done', (select r #>> '{steps,0,id}' = t.ss('BOARD-1', 'l_advice')::text and (r ->> 'done')::int = 1 from t.in_tab('BOARD-1', t.phase_of('BOARD-1')) r));
select t.ok('shipments by status', 'each shipment is in one tab: together they are the list as it was', (select sum((x ->> 'n')::int) from jsonb_array_elements(t.tab('') -> 'tabs') x) = (select count(*) from public.v_shipments where tenant_id = t.id('NILE') and loaded_on is null));
select t.ok('shipments by status', 'without a tab the requests come first', t.tab('') ->> 'tab' = 'REQUEST' and not exists (select 1 from jsonb_array_elements(t.tab('') -> 'rows') r where not (r ->> 'request')::boolean));
select t.ok('shipments by status', 'a request says what it needs', (select count(*) filter (where r ->> 'missing' = 'MOVEMENT') > 0 from jsonb_array_elements(t.tab('REQUEST') -> 'rows') r));
select t.ok('shipments by status', 'a loaded request stands on its shipment only', not exists (select 1 from public.shipments s where s.loaded_on is not null and s.tenant_id = t.id('NILE') and t.tab('COMPLETED', '', s.reference) -> 'rows' <> '[]'));
select t.ok('shipments by status', 'found by the number of its order', exists (select 1 from jsonb_array_elements(t.tab(t.phase_of('BOARD-1'), '', (t.in_tab('BOARD-1', t.phase_of('BOARD-1')) #>> '{orders,0}')) -> 'rows') r where r ->> 'id' = t.id('BOARD-1')::text));
select t.ok('shipments by status', 'a sign of a search pattern is only a sign', t.tab('REQUEST', '', '%') -> 'rows' = '[]');
select t.ok('shipments by status', 'the module filters the numbers of the tabs too', (select coalesce(sum((x ->> 'n')::int), 0) from jsonb_array_elements(t.tab('', 'LOU') -> 'tabs') x) = (select count(*) from public.v_shipments where tenant_id = t.id('NILE') and loaded_on is null and module_code = 'LOU'));
select t.ok('shipments by status', 'a page has 25 at most, and the next page goes on', (select jsonb_array_length(a -> 'rows') <= 25 and not exists (select 1 from jsonb_array_elements(a -> 'rows') x join jsonb_array_elements(b -> 'rows') y on x ->> 'id' = y ->> 'id') from t.tab('REQUEST') a, t.tab('REQUEST', '', '', 2) b));
-- a shipment without steps, as in the four flows of the app: its journey says where it stands
reset role;
create function t.no_steps(ship text) returns void language plpgsql security definer as $$ begin
  perform set_config('session_replication_role', 'replica', true);
  delete from public.shipment_steps where shipment_id = t.id(ship);
  perform set_config('session_replication_role', 'origin', true); end $$;
create function t.moment(ship text, event text, planned timestamptz, actual timestamptz) returns void language plpgsql security definer as $$ begin
  delete from ops.milestone where shipment_id = t.id(ship) and event_code = event;
  insert into ops.milestone (shipment_id, tenant_id, event_code, planned_at, actual_at) select id, tenant_id, event, planned, actual from public.shipments where id = t.id(ship); end $$;
create function t.asked_and_answered(ship text, answered timestamptz) returns void language plpgsql security definer as $$ begin
  delete from ops.booking where shipment_id = t.id(ship);
  insert into ops.booking (shipment_id, tenant_id, provider_name, answered_at) select id, tenant_id, 'North Lines', answered from public.shipments where id = t.id(ship); end $$;
create function t.line(ship text) returns text language sql stable as $$ select concat_ws(' ', x ->> 'key', r ->> 'booking', r ->> 'late') from jsonb_array_elements(t.tab('', '', (select reference from public.shipments where id = t.id(ship))) -> 'tabs') x join lateral t.in_tab(ship, x ->> 'key') r on r is not null $$;
grant execute on all functions in schema t to public;
set role authenticated;
select t.as_person('manager');
select t.lship('BOARD-2');
select t.no_steps('BOARD-2');
select t.ok('shipments by status', 'without steps it stands at THE JOURNEY', t.line('BOARD-2') = 'JOURNEY NONE false', t.line('BOARD-2'));
select t.asked_and_answered('BOARD-2', null);
select t.moment('BOARD-2', 'DEPARTURE', date_trunc('day', now()), null);
select t.ok('shipments by status', 'a day is not late before it is over', t.line('BOARD-2') = 'JOURNEY ASKED false', t.line('BOARD-2'));
select t.asked_and_answered('BOARD-2', now());
select t.moment('BOARD-2', 'DEPARTURE', now() - interval '3 days', null);
select t.ok('shipments by status', 'and late when it is over and the goods are still here', t.line('BOARD-2') = 'JOURNEY ANSWERED true', t.line('BOARD-2'));
select t.moment('BOARD-2', 'DEPARTURE', now() - interval '3 days', now() - interval '2 days');
select t.moment('BOARD-2', 'ARRIVAL', now() + interval '3 days', null);
select t.ok('shipments by status', 'gone, it is on the way', t.line('BOARD-2') = 'ON_THE_WAY ANSWERED false', t.line('BOARD-2'));
select t.moment('BOARD-2', 'ARRIVAL', now() - interval '3 days', now() - interval '1 day');
select t.ok('shipments by status', 'and then it has arrived', t.line('BOARD-2') = 'ARRIVED ANSWERED false', t.line('BOARD-2'));
select t.put('BOARD-1', 'flow_status', 'PAUSED');
select t.ok('shipments by status', 'a paused one is on hold', t.in_tab('BOARD-1', 'ON_HOLD') is not null and t.in_tab('BOARD-1', t.phase_of('BOARD-1')) is null);
select t.put('BOARD-1', 'status', 'CANCELLED');
select t.ok('shipments by status', 'a cancelled one offers no step', t.in_tab('BOARD-1', 'CANCELLED') -> 'steps' = '[]');
select t.as_person('other_manager');
select t.ok('shipments by status', 'another organization sees none of it', not exists (select 1 from unnest(array['REQUEST', 'CANCELLED', 'COMPLETED', 'ON_HOLD']) k where t.tab(k, '', 'BOARD-1') -> 'rows' <> '[]' or t.in_tab('BOARD-1', k) is not null));
reset role;
