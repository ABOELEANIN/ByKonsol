-- A start signal from another app starts one run per key, and says truthfully whether the run was there already.
update public.workflow_nodes set config = config || '{"trigger": "WEBHOOK", "token": "hook-1"}' where template_id = t.id('template') and kind = 'START' and version = 1;
set role service_role;
create temp table hook as select 1 as nr, public.fn_flow_webhook_start('hook-1', 'K-1', '{"reference": "HOOK-1", "order_no": "po-up", "lines": [{"line_no": 1, "qty": 1}]}') as r;
insert into hook select 2, public.fn_flow_webhook_start('hook-1', 'K-1', '{"reference": "HOOK-1", "order_no": "po-up", "lines": [{"line_no": 1, "qty": 1}]}');
select t.ok('shipments', 'the first signal starts a run', (select (r->>'ok')::boolean and not (r->>'duplicate')::boolean and r->>'reference' = 'HOOK-1' from hook where nr = 1));
select t.ok('shipments', 'a repeat, also at once, is called a repeat and gives the same run', (select (b.r->>'duplicate')::boolean and b.r->>'shipment_id' = a.r->>'shipment_id' from hook a, hook b where a.nr = 1 and b.nr = 2));
select t.ok('shipments', 'an unknown link starts nothing', public.fn_flow_webhook_start('no-such-link', 'K-2', '{}') = '{"ok": false, "error": "Unknown or unpublished trigger link"}');
reset role;
select t.ok('shipments', 'the repeat is in the history of the run', (select count(*) = 1 from public.workflow_events e, hook h where h.nr = 1 and e.shipment_id = (h.r->>'shipment_id')::uuid and e.kind = 'DUPLICATE_BLOCKED'));
set role authenticated;
select t.as_person('manager');
select t.refused('shipments', 'a person cannot send a start signal past the link', 'select public.fn_flow_webhook_start(''hook-1'', ''K-3'', ''{}'')', 'permission denied');
reset role;
