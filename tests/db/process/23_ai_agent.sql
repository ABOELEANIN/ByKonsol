-- The AI agent of a process: an e-mail or a call to another app waits for the answer of a person, and e-mails go only to
-- the addresses and domains of the organization's list. Nothing is sent: the sender is a fake that only keeps the request.
select vault.create_secret('ai-secret', 'flow_ai_secret'), vault.create_secret('mail-key', 'resend_api_key');
insert into public.workflow_settings (id, app_url) values (1, 'https://app.example') on conflict (id) do update set app_url = excluded.app_url;

set session_replication_role = replica;
insert into public.workflow_nodes (id, template_id, tenant_id, kind, label, version, config) values
  (t.keep('ai_box', gen_random_uuid()), t.id('template'), t.id('NILE'), 'AI_AGENT', 'Tell the customer', 1, '{"tools": [{"type": "email"}, {"type": "webhook", "name": "Port Site!"}]}'),
  (t.keep('ai_free', gen_random_uuid()), t.id('template'), t.id('NILE'), 'AI_AGENT', 'Tell the customer at once', 1, '{"tools": [{"type": "email", "approval": false}]}');
set session_replication_role = origin;
create function t.agent(box text) returns void language sql security definer as $$
  insert into public.shipment_flow (shipment_id, node_id, status, data) values (t.id('AI-1'), t.id(box), 'ACTIVE', '{}')
  on conflict (shipment_id, node_id) do update set status = 'ACTIVE', data = '{}', entered_at = clock_timestamp() $$;
create function t.ai(box text, tool text, args jsonb) returns jsonb language sql security definer as $$
  select public.fn_flow_ai_tool('ai-secret', t.id('AI-1'), t.id(box), tool, args) $$;
create function t.mails() returns bigint language sql security definer as $$ select count(*) from net.http_request_queue where url ~ 'resend' $$;
create function t.mail(recipient text) returns jsonb language sql as $$ select jsonb_build_object('to', recipient, 'subject', 'Your shipment', 'body', 'It arrived') $$;
grant execute on all functions in schema t to public;
set role authenticated;
select t.as_person('manager');
select t.ship('AI-1');
reset role;
select t.agent('ai_free'), t.agent('ai_box');

-- the list of allowed recipients
select t.ok('ai agent', 'without a list nobody gets an e-mail', t.ai('ai_free', 'send_email', t.mail('buyer@customer.example')) ? 'error' and t.mails() = 0);
set role authenticated;
select t.as_person('manager');
select t.refused('ai agent', 'only a portal admin changes the list', format('insert into public.workflow_ai_recipients (tenant_id, pattern) values (%L, ''customer.example'')', t.id('NILE')), 'row-level security');
select t.as_person('platform');
insert into public.workflow_ai_recipients (tenant_id, pattern) values (t.id('NILE'), 'customer.example'), (t.id('NILE'), 'one@bank.example'), (t.id('OTHER'), 'other.example');
select t.refused('ai agent', 'the list takes no "everybody"', format('insert into public.workflow_ai_recipients (tenant_id, pattern) values (%L, ''%%'')', t.id('NILE')), 'workflow_ai_recipients_pattern');
select t.as_person('manager');
select t.ok('ai agent', 'the manager sees the list of the own organization only', (select count(*) = 2 from public.workflow_ai_recipients));
reset role;
select t.ok('ai agent', 'allowed: ' || a, public.fn_ai_recipient_ok(t.id('NILE'), a)) from unnest(array['buyer@customer.example', ' Buyer@Customer.Example ', 'one@bank.example']) a;
select t.ok('ai agent', 'not allowed: ' || coalesce(a, 'no address'), not public.fn_ai_recipient_ok(t.id('NILE'), a)) from unnest(array['two@bank.example', 'x@evil-customer.example',
  'x@customer.example.evil.example', 'x@sub.customer.example', 'x@evil.example, y@customer.example', 'x@evil.example@customer.example', '"x" <y@customer.example>', 'x@other.example', 'customer.example', '', null]) a;

-- the answer of a person
select t.ok('ai agent', 'a manager switched the question off: the e-mail goes out', t.ai('ai_free', 'send_email', t.mail('buyer@customer.example')) = '{"sent": true}' and t.mails() = 1);
select t.ok('ai agent', 'otherwise it is refused without an answer', t.ai('ai_box', 'send_email', t.mail('buyer@customer.example'))->>'error' ~ 'person has to allow' and t.mails() = 1);
select t.ok('ai agent', 'a call to another app too', public.fn_flow_ai_refusal(t.id('AI-1'), t.id('ai_box'), 'call_port_site_', '{}') ~ 'person has to allow');
select t.ok('ai agent', 'a tool that the box does not have is refused', public.fn_flow_ai_refusal(t.id('AI-1'), t.id('ai_free'), 'call_port_site_', '{}') ~ 'does not have');
select public.fn_flow_ai_pause('ai-secret', t.id('AI-1'), t.id('ai_box'), jsonb_build_object('name', 'send_email', 'input', t.mail('buyer@customer.example'), 'summary', 'x'), '{}');
set role authenticated;
select t.as_person('seller');
select t.refused('ai agent', 'an operator does not answer the AI', format('select public.fn_flow_ai_decide(%L, %L, true)', t.id('AI-1'), t.id('ai_box')), 'Only a logistics manager');
select t.as_person('other_manager');
select t.refused('ai agent', 'nor the manager of another organization', format('select public.fn_flow_ai_decide(%L, %L, true)', t.id('AI-1'), t.id('ai_box')), 'Only a logistics manager');
select t.as_person('manager');
select public.fn_flow_ai_decide(t.id('AI-1'), t.id('ai_box'), true);
reset role;
select t.ok('ai agent', 'a yes counts for that e-mail only', t.ai('ai_box', 'send_email', t.mail('one@bank.example')) ? 'error' and t.mails() = 1);
select t.ok('ai agent', 'the e-mail that was allowed goes out', t.ai('ai_box', 'send_email', t.mail('buyer@customer.example')) = '{"sent": true}' and t.mails() = 2);
select t.ok('ai agent', 'and only once', t.ai('ai_box', 'send_email', t.mail('buyer@customer.example')) ? 'error' and t.mails() = 2);
