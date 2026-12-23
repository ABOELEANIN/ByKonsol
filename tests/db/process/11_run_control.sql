-- What the process tests did not run before: skip, rewind and retry a shipment, undo and refuse an order link, link WhatsApp.
create function t.node(ship text, step text) returns uuid language sql stable security definer as $$
  select n.id from public.workflow_nodes n join public.shipment_flow f on f.node_id = n.id where f.shipment_id = t.id(ship) and n.step_id = t.id(step) $$;
grant execute on function t.node(text, text) to public;
set role authenticated;
select t.as_person('manager');
select t.ship('CTRL');
select t.keep('n_ctrl_docs', t.node('CTRL', 's_docs'));

select t.as_person('purchaser');
select t.refused('run control', 'an internal user does not skip a step', format('select public.fn_run_skip(%L, %L)', t.id('CTRL'), t.id('n_ctrl_docs')), 'Only a Logistics Manager');
select t.refused('run control', 'or go back', format('select public.fn_run_rewind(%L, %L)', t.id('CTRL'), t.id('n_ctrl_docs')), 'Only a Logistics Manager');
select t.as_person('other_manager');
select t.refused('run control', 'nor does the manager of another organization', format('select public.fn_run_skip(%L, %L)', t.id('CTRL'), t.id('n_ctrl_docs')), 'Only a Logistics Manager');
select t.as_person('manager');
select t.refused('run control', 'a box that works is not retried', format('select public.fn_run_retry(%L, %L)', t.id('CTRL'), t.id('n_ctrl_docs')), 'has not failed');
select public.fn_run_skip(t.id('CTRL'), t.id('n_ctrl_docs'));
select t.ok('run control', 'skipping a step opens the next one', t.status('CTRL', 's_docs') = 'COMPLETED' and t.status('CTRL', 's_approve') = 'PENDING');
select t.refused('run control', 'an approval cannot be skipped', format('select public.fn_run_skip(%L, %L)', t.id('CTRL'), t.node('CTRL', 's_approve')), 'needs an answer');
select t.refused('run control', 'a finished box is not skipped again', format('select public.fn_run_skip(%L, %L)', t.id('CTRL'), t.id('n_ctrl_docs')), 'not waiting');
select public.fn_run_rewind(t.id('CTRL'), t.id('n_ctrl_docs'));
select t.ok('run control', 'going back opens the step again and closes what came after', t.status('CTRL', 's_docs') = 'PENDING' and t.status('CTRL', 's_approve') = 'BLOCKED',
  t.status('CTRL', 's_docs') || ' ' || t.status('CTRL', 's_approve'));
select t.ok('run control', 'both are in the history of the shipment', (select array_agg(kind) @> array['SKIPPED_MANUAL', 'REWOUND'] from public.workflow_events where shipment_id = t.id('CTRL')));
reset role;
update public.shipment_flow set status = 'FAILED', last_error = 'x' where shipment_id = t.id('CTRL') and node_id = t.id('n_ctrl_docs');
update public.shipments set flow_status = 'FAILED', flow_error = 'x' where id = t.id('CTRL');
set role authenticated;
select t.as_person('manager');
select public.fn_run_retry(t.id('CTRL'), t.id('n_ctrl_docs'));
select t.ok('run control', 'a failed box runs again', (select flow_status = 'RUNNING' and flow_error is null from public.shipments where id = t.id('CTRL')));

-- the link between a purchase order and the sales order of the vendor, made in 02_orders.sql by the vendor
reset role;
select t.keep('order_link', id) from public.order_links where other_order = t.id('po');
set role authenticated;
select t.as_person('other_manager');
select t.refused('order links', 'a third organization does not compare the orders', format('select public.fn_order_link_compare(%L)', t.id('order_link')), 'Not allowed');
select t.refused('order links', 'or refuse the link', format('select public.fn_order_link_reject(%L)', t.id('order_link')), 'Only the organization');
select t.refused('order links', 'or undo it', format('select public.fn_order_unlink(%L)', t.id('order_link')), 'Only the organization');
select t.as_person('purchaser');
select t.ok('order links', 'the owner of the order compares both', public.fn_order_link_compare(t.id('order_link')) ->> 'side' = 'owner');
select t.refused('order links', 'but does not undo what the vendor made', format('select public.fn_order_unlink(%L)', t.id('order_link')), 'made the link');
select t.as_person('seller');
select t.refused('order links', 'Sales does not refuse a link of Purchasing', format('select public.fn_order_link_reject(%L)', t.id('order_link')), 'Only the organization');
select t.as_person('purchaser');
select public.fn_order_link_reject(t.id('order_link'), 'other goods');
select t.as_person('delta_manager');
select t.ok('order links', 'the vendor sees the refusal and the reason', (select status = 'rejected' and note = 'other goods' from public.order_links where id = t.id('order_link')));
select public.fn_order_unlink(t.id('order_link'));
reset role;
select t.ok('order links', 'the vendor undoes its own link', not exists (select 1 from public.order_links where id = t.id('order_link')));

-- WhatsApp: a number belongs to one person, and only with the code
set role authenticated;
select t.as_person('purchaser');
select t.refused('whatsapp', 'a number needs its country code', 'select public.fn_wa_link_start(''123'')', 'country code');
select t.refused('whatsapp', 'a number of somebody else is refused', 'select public.fn_wa_link_start(''+20 100 000 0001'')', 'already linked');
create temp table wa as select public.fn_wa_link_start('+20 100 000 0009') as j;
reset role;
select t.ok('whatsapp', 'a wrong code links nothing', (public.fn_wa_confirm_link('201000000009', case j ->> 'code' when '000000' then '111111' else '000000' end) ->> 'ok') = 'false') from wa;
select t.ok('whatsapp', 'the right code from another phone neither', (public.fn_wa_confirm_link('201000000008', j ->> 'code') ->> 'ok') = 'false') from wa;
select t.ok('whatsapp', 'the right code links the phone', (public.fn_wa_confirm_link('201000000009', j ->> 'code') ->> 'user_id')::uuid = t.id('purchaser')) from wa;
select t.ok('whatsapp', 'a code works once', (public.fn_wa_confirm_link('201000000009', j ->> 'code') ->> 'ok') = 'false') from wa;
set role authenticated;
select t.as_person('purchaser');
select public.fn_wa_unlink();
reset role;
select t.ok('whatsapp', 'unlinking takes only the own number away', not exists (select 1 from public.user_whatsapp where user_id = t.id('purchaser')) and exists (select 1 from public.user_whatsapp where user_id = t.id('warehouse')));

-- WHATSAPP SETUP: only administrators of the portal connect the number, and the secrets never come back
set role authenticated;
select t.as_person('purchaser');
select t.refused('whatsapp setup', 'a user cannot change the number', 'select public.fn_set_whatsapp(''12345'', ''67890'', ''+20 100 000 0000'', ''tok'', ''sec'')', 'Only the Portal Super Admin');
select t.refused('whatsapp setup', 'nobody signed in reads the keys', 'select public.fn_whatsapp_client()', 'permission denied');
select t.ok('whatsapp setup', 'not set up at first', public.fn_whatsapp_status() = '{"ready": false, "number": null}');
select t.as_person('platform');
select t.refused('whatsapp setup', 'a new number needs its secrets', 'select public.fn_set_whatsapp(''12345'', ''67890'', ''+20 100 000 0000'', '''', '''')', 'Enter the access token');
select public.fn_set_whatsapp('12345', '67890', '+20 100 000 0000', 'tok', 'sec');
create temp table wa_word as select public.fn_whatsapp_status() ->> 'verify_token' as word;
select public.fn_set_whatsapp('12346', '67890', '+20 100 000 0000', '', 'sec2');
select t.ok('whatsapp setup', 'the word for the webhook stays the same', length(word) = 32 and public.fn_whatsapp_status() ->> 'verify_token' = word) from wa_word;
select t.ok('whatsapp setup', 'an administrator sees no secret', not public.fn_whatsapp_status() ?| array['token', 'app_secret']);
select t.as_person('purchaser');
select t.ok('whatsapp setup', 'a user sees only the number', public.fn_whatsapp_status() = '{"ready": true, "number": "201000000000"}');
reset role;
select t.ok('whatsapp setup', 'an empty token keeps the saved one', public.fn_whatsapp_client() @> '{"token": "tok", "app_secret": "sec2", "phone_id": "12346"}');
delete from vault.secrets where name = 'whatsapp_client';

-- A follow-up e-mail waits for a yes
insert into public.agent_email_outbox (id, organization_id, mailbox_id, function_id, kind, agent_id, intent, subject, body_html, expires_at, status)
select t.keep(k, gen_random_uuid()), organization_id, id, function_id, 'initial', 'a', 'i', k, 'b', now() + interval '1 day', 'needs_approval'
from public.organization_mailboxes, unnest(array['mail_yes', 'mail_no']) k where id = t.id('mailbox');
set role authenticated;
select t.as_person('other_manager');
select t.refused('messages', 'another organization approves no e-mail', format('select public.fn_agent_email_approve(%L, true)', t.id('mail_yes')), 'not allowed');
select t.as_person('manager');
select t.ok('messages', 'the manager lets one go', public.fn_agent_email_approve(t.id('mail_yes'), true) = 'queued');
select t.ok('messages', 'and stops the other', public.fn_agent_email_approve(t.id('mail_no'), false) = 'rejected');
select t.refused('messages', 'an answer is final', format('select public.fn_agent_email_approve(%L, true)', t.id('mail_no')), 'no longer waiting');
reset role;
delete from public.agent_email_outbox where id in (t.id('mail_yes'), t.id('mail_no')); -- concurrent.sh counts the queue
