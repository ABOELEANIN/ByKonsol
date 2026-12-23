-- The AI safety check of a process never says "safe" about a text that nobody checked.
set session_replication_role = replica;
insert into public.workflow_nodes (id, template_id, tenant_id, kind, label, version, config) values
  (t.keep('guard', gen_random_uuid()), t.id('template'), t.id('NILE'), 'AI_GUARD', 'Check the text', 1, '{"text": "Hello", "out_key": "guard"}'),
  (t.keep('guard_off', gen_random_uuid()), t.id('template'), t.id('NILE'), 'AI_GUARD', 'Check without AI', 1, '{"text": "Hello", "out_key": "guard_off", "ai_check": false}'),
  (t.keep('guard_bad', gen_random_uuid()), t.id('template'), t.id('NILE'), 'AI_GUARD', 'Check a password', 1, '{"text": "password: abcd1234", "out_key": "guard_bad", "ai_check": false}');
set session_replication_role = origin;
create function t.guard(box text) returns text language plpgsql security definer as $$
begin
  delete from public.workflow_notifications where node_id = t.id(box);
  insert into public.shipment_flow (shipment_id, node_id, status, data) values (t.id('AI-1'), t.id(box), 'ACTIVE', '{}')
  on conflict (shipment_id, node_id) do update set status = 'ACTIVE', outcome = null, data = '{}';
  perform public.fn_flow_enter_ext(t.id('AI-1'), t.id(box));
  return (select f.outcome || ' ' || coalesce(s.flow_vars->box->>'safe', '?') || ' ' || (select count(*) from public.workflow_notifications where node_id = f.node_id)
    from public.shipment_flow f join public.shipments s on s.id = f.shipment_id where f.shipment_id = t.id('AI-1') and f.node_id = t.id(box));
end $$;
delete from vault.secrets where name = 'anthropic_api_key';
select t.ok('ai guard', 'no AI key: the NO path, not safe, one message', t.guard('guard') = 'NO false 1', t.guard('guard'));
select t.ok('ai guard', 'the message goes to the Logistics Managers of the organization', (select t.id('manager') = any (user_ids) and tenant_id = t.id('NILE') and user_ids <@ (select array_agg(id) from public.users
  where tenant_id = t.id('NILE') and portal_role = 'logistics_manager') from public.workflow_notifications where node_id = t.id('guard')));
select t.ok('ai guard', 'the history says that no AI is connected', exists (select 1 from public.workflow_events where node_id = t.id('guard') and kind = 'AI_NOT_CONNECTED'));
select vault.create_secret('ai-key', 'anthropic_api_key');
update public.workflow_settings set app_url = null where id = 1;
select t.ok('ai guard', 'a key but no address of the app: the same', t.guard('guard') = 'NO false 1', t.guard('guard'));
update public.workflow_settings set app_url = ' ' where id = 1;
select t.ok('ai guard', 'an empty address is no address', t.guard('guard') = 'NO false 1', t.guard('guard'));
select t.ok('ai guard', 'AI check switched off on purpose: safe, as before, no message', t.guard('guard_off') = 'YES true 0', t.guard('guard_off'));
select t.ok('ai guard', 'and the checks without AI still stop a password', t.guard('guard_bad') = 'NO false 0', t.guard('guard_bad'));
update public.shipments set is_test = true where id = t.id('AI-1');
select t.ok('ai guard', 'a test run takes the NO path and disturbs nobody', t.guard('guard') = 'NO false 0', t.guard('guard'));
update public.shipments set is_test = false where id = t.id('AI-1');
update public.workflow_settings set app_url = 'https://app.example' where id = 1;
select t.ok('ai guard', 'with a key and an address nothing is decided yet', t.guard('guard') is null);
select t.ok('ai guard', 'the AI is asked', exists (select 1 from public.workflow_events where node_id = t.id('guard') and kind = 'AI_STARTED'));
delete from vault.secrets where name = 'anthropic_api_key';
