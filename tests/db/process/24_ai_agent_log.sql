-- What an AI agent sends is in the history of the run in the same moment, and a run that is repeated sends nothing twice.
insert into public.workflow_ai_recipients (tenant_id, pattern) values (t.id('NILE'), 'log.example');
create function t.sent(recipient text) returns bigint language sql security definer as $$
  select count(*) from net.http_request_queue where url ~ 'resend' and convert_from(body, 'UTF8')::jsonb->'to' = jsonb_build_array(recipient) $$;
create function t.events(what text) returns bigint language sql security definer as $$
  select count(*) from public.workflow_events where shipment_id = t.id('AI-1') and node_id = t.id('ai_free') and kind = what $$;
create function t.run_mail(run text, recipient text, body text) returns jsonb language sql as $$
  select t.ai('ai_free', 'send_email', jsonb_build_object('to', recipient, 'subject', 'S', 'body', body, '_run', run)) $$;
delete from public.workflow_events where node_id = t.id('ai_free');
select t.agent('ai_free');

select t.run_mail('run-1', 'a@log.example', 'Good morning');
select t.ok('ai agent', 'an e-mail is in the history as soon as it left, with its recipient', t.sent('a@log.example') = 1
  and exists (select 1 from public.workflow_events where shipment_id = t.id('AI-1') and kind = 'AI_EMAIL_SENT' and detail->>'note' = 'a@log.example: S'));
select t.ok('ai agent', 'a second, different e-mail of the same run goes out', t.run_mail('run-1', 'a@log.example', 'One more thing') = '{"sent": true}' and t.sent('a@log.example') = 2);
select t.ok('ai agent', 'the same words do not', t.run_mail('run-1', 'a@log.example', 'Good morning')->>'note' ~ 'sent before' and t.sent('a@log.example') = 2);
-- the box is done again: the AI chooses other words
select t.agent('ai_free');
select t.ok('ai agent', 'a repeated run does not send it again, whatever its words', t.run_mail('run-2', ' A@log.example', 'Hello')->>'note' ~ 'sent before'
  and t.run_mail('run-2', 'a@log.example', 'Something else')->>'note' ~ 'sent before' and t.sent('a@log.example') = 2);
select t.ok('ai agent', 'only what is new after that', t.run_mail('run-2', 'a@log.example', 'A third one') = '{"sent": true}' and t.sent('a@log.example') = 3);
select t.ok('ai agent', 'somebody else still gets the e-mail', t.run_mail('run-2', 'b@log.example', 'Hello') = '{"sent": true}' and t.sent('b@log.example') = 1);
select t.ok('ai agent', 'what was stopped is in the history too', t.events('AI_REPEAT_STOPPED') = 3 and t.events('AI_EMAIL_SENT') = 4, t.events('AI_REPEAT_STOPPED') || ' and ' || t.events('AI_EMAIL_SENT'));
select t.run_mail('run-2', 'x@nobody.example', 'Hello');
select t.ok('ai agent', 'and an address that is not allowed', t.events('AI_EMAIL_REFUSED') = 1);

select t.ai('ai_free', 'notify', '{"message": "Please look", "_run": "run-2"}'), t.ai('ai_free', 'notify', '{"message": "Please look at it", "_run": "run-3"}');
select t.ok('ai agent', 'a message to a team is written down and not repeated', t.events('AI_MESSAGE_SENT') = 1
  and (select count(*) = 1 from public.workflow_notifications where shipment_id = t.id('AI-1') and message like 'Please look%'));

update public.workflow_nodes set config = '{"tools": [{"type": "webhook", "name": "Port", "approval": false}]}' where id = t.id('ai_free');
select t.ok('ai agent', 'a call to another app is written down before it is made', t.ai('ai_free', 'webhook_start', '{"name": "call_port", "host": "port.example", "input": {}}') = '{"ok": true}' and t.events('AI_CALL_SENT') = 1);
select t.ai('ai_free', 'webhook_done', '{"name": "call_port", "answer": "HTTP 200"}');
select t.ok('ai agent', 'and its answer after it', t.events('AI_CALL_DONE') = 1);
select t.ok('ai agent', 'a call that needs a person is refused', t.ai('ai_box', 'webhook_start', '{"name": "call_port_site_", "input": {}}')->>'error' ~ 'person has to allow');
update public.shipment_flow set status = 'DONE' where node_id = t.id('ai_free');
select t.ok('ai agent', 'nothing is sent for a box that is over', t.run_mail('run-9', 'c@log.example', 'Late')->>'error' ~ 'already over' and t.sent('c@log.example') = 0);
set role authenticated;
select t.as_person('manager');
select t.refused('ai agent', 'nobody reads or empties the list of what was sent', 'delete from public.workflow_ai_actions', 'permission denied');
reset role;
