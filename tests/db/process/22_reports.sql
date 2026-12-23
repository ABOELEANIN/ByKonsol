-- Reports (public.fn_reports): money of different currencies stays apart, and the oldest overdue steps are shown.
set client_min_messages = warning;
set session_replication_role = replica;
delete from public.quotations where shipment_id = t.id('SHIP-1');
insert into md.cur (cur_code, cur_name) select c, c from unnest(array['USD', 'EGP']) c where not exists (select 1 from md.cur where cur_code = c);
insert into public.quotations (tenant_id, shipment_id, carrier, total_rate, currency, status, transit_days) values
  (t.id('NILE'), t.id('SHIP-1'), 'Report Carrier', 100, 'USD', 'SELECTED', 10),
  (t.id('NILE'), t.id('SHIP-1'), 'Report Carrier', 300, 'USD', 'RECEIVED', 20),
  (t.id('NILE'), t.id('SHIP-1'), 'Report Carrier', 9000, 'EGP', 'RECEIVED', null);
update public.shipment_steps set status = 'PENDING', completed_at = null, due_at = now() - interval '3 hours' where shipment_id = t.id('SHIP-1');
update public.shipment_steps set due_at = now() - interval '9 days'
 where id = (select id from public.shipment_steps where shipment_id = t.id('SHIP-1') order by id desc limit 1);
reset session_replication_role;
select t.as_person('manager');

create function t.rates(p_currency text) returns jsonb language sql as $$
  select x from jsonb_array_elements(public.fn_reports(p_test => true, p_section => 'forwarders') -> 'forwarders') x
   where x ->> 'lsp' = 'Report Carrier' and x ->> 'currency' = p_currency $$;
select t.ok('reports', 'the average rate in dollars', (t.rates('USD') ->> 'avg_rate')::numeric = 200, t.rates('USD')::text);
select t.ok('reports', 'quotes and choices are counted per currency', t.rates('USD') @> '{"quotes": 2, "selected": 1, "min_rate": 100, "avg_transit": 15}', t.rates('USD')::text);
select t.ok('reports', 'pounds are not averaged with dollars', t.rates('EGP') @> '{"quotes": 1, "avg_rate": 9000}', t.rates('EGP')::text);

create function t.overdue() returns jsonb language sql as $$ select public.fn_reports(p_test => true, p_section => 'overdue') $$;
select t.ok('reports', 'the oldest overdue step comes first', t.overdue() #>> '{overdue,0,hours_late}' = '216', t.overdue() #>> '{overdue,0}');
select t.ok('reports', 'the number of all overdue steps', (t.overdue() ->> 'overdue_total')::int = jsonb_array_length(t.overdue() -> 'overdue'), t.overdue() ->> 'overdue_total');
