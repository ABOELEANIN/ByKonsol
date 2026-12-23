-- WeCom (WeChat): one account for each organization, answers within the limits of WeChat, filing on a shipment, and who sees what
set client_min_messages = warning;
set role authenticated;
select t.as_person('manager');
select t.ok('wecom', 'not set up at first', public.fn_wecom_status() = '{"ready": false}');
select t.refused('wecom', 'a manager cannot change the connection', 'select public.fn_set_wecom(''ww0123456789abcdef'', ''s'', '''', '''')', 'Only the Portal Super Admin');
select t.refused('wecom', 'nor take an account', format('select public.fn_set_wecom_account(''wk1'', ''Nile'', null, %L)', t.id('NILE')), 'Only the Portal Super Admin');
select t.refused('wecom', 'nobody signed in reads the keys', 'select public.fn_wecom_client()', 'permission denied');
select t.refused('wecom', 'nor writes incoming messages', format('select public.fn_wecom_save(%L, ''{}'')', gen_random_uuid()), 'permission denied');

select t.as_person('platform');
select t.refused('wecom', 'the corp id is checked', 'select public.fn_set_wecom(''abc'', '''', '''', '''')', 'starts with ww');
select t.refused('wecom', 'a relay needs https', 'select public.fn_set_wecom(''ww0123456789abcdef'', '''', ''http://relay.example'', ''k'')', 'https');
select t.refused('wecom', 'a relay needs its key', 'select public.fn_set_wecom(''ww0123456789abcdef'', '''', ''https://relay.example'', '''')', 'key of the relay');
select public.fn_set_wecom('ww0123456789abcdef', '', '', '');
select t.ok('wecom', 'the corp id alone gives the callback values, and nothing is on yet', s ->> 'ready' = 'false'
  and s #>> '{setup,aes_key}' ~ '^[A-Za-z0-9]{43}$' and length(decode((s #>> '{setup,aes_key}') || '=', 'base64')) = 32 and length(s #>> '{setup,token}') = 32) from public.fn_wecom_status() s;
create temp table wc_word as select public.fn_wecom_status() #>> '{setup,token}' as word;
grant select on wc_word to public;
select public.fn_set_wecom('ww0123456789abcdef', 'app-secret', 'https://relay.example/', 'relay-key');
select public.fn_set_wecom('ww0123456789abcdef', '', 'https://relay.example', '');
select t.ok('wecom', 'the callback values stay, no secret comes back', s ->> 'ready' = 'true' and s #>> '{setup,token}' = word
  and s::text !~ 'app-secret|relay-key' and s #>> '{setup,relay_url}' = 'https://relay.example') from public.fn_wecom_status() s, wc_word;
select t.keep('wk_nile', public.fn_set_wecom_account('wk1', 'Nile Foods', 'https://work.weixin.qq.com/kfid/x', t.id('NILE')));
select t.refused('wecom', 'one account for each organization', format('select public.fn_set_wecom_account(''wk2'', ''Second'', null, %L)', t.id('NILE')), 'already has');
reset role;
select t.ok('wecom', 'empty fields kept the saved secrets', public.fn_wecom_client() @> '{"secret": "app-secret", "relay_key": "relay-key"}');
select public.fn_wecom_callback_seen();
select t.ok('wecom', 'the setup knows when WeCom reached the app', public.fn_wecom_client() ->> 'callback_ok_at' is not null);

-- messages come in
create function t.wc(p_id text, p_ago interval, p_more jsonb default '{}') returns boolean language sql as $$
  select public.fn_wecom_save(t.id('wk_nile'), jsonb_build_object('msgid', p_id, 'external_userid', 'wm-li', 'direction', 'in', 'kind', 'text', 'body', 'Hello',
    'nickname', 'Li', 'send_time', extract(epoch from now() - p_ago)::bigint) || p_more) $$;
select t.ok('wecom', 'a message is saved once, also when WeCom sends it twice', t.wc('m1', '50 hours') and not t.wc('m1', '50 hours'));
select t.keep('li', id) from public.wecom_contacts where external_userid = 'wm-li';
select t.ok('wecom', 'an account without an organization saves nothing', not public.fn_wecom_save(gen_random_uuid(), '{"msgid": "x", "external_userid": "y", "send_time": 1}'));
set role authenticated;
select t.as_person('manager');
select t.ok('wecom', 'the manager sees the conversation, too late to answer', count(*) = 1 and bool_and(name = 'Li' and last_body = 'Hello' and replies_left = 0 and can_answer)) from public.fn_wecom_conversations();
select t.refused('wecom', 'no answer after 48 hours', format('select public.fn_wecom_send_start(%L, ''Hi'')', t.id('li')), '48 hours');
select t.as_person('purchaser');
select t.ok('wecom', 'a colleague does not see what is not on a shipment', (select count(*) = 0 from public.fn_wecom_conversations()) and not exists (select 1 from public.wa_messages where channel = 'wecom'));
select t.as_person('other_manager');
select t.ok('wecom', 'another organization sees nothing', not exists (select 1 from public.fn_wecom_conversations()) and not exists (select 1 from public.wecom_accounts) and not exists (select 1 from public.wa_messages where channel = 'wecom'));
reset role;

-- answers
select t.wc('m2', '1 hour');
set role authenticated;
select t.as_person('purchaser');
select t.refused('wecom', 'only a manager answers', format('select public.fn_wecom_send_start(%L, ''Hi'')', t.id('li')), 'Only a manager');
select t.as_person('other_manager');
select t.refused('wecom', 'not the manager of another organization', format('select public.fn_wecom_send_start(%L, ''Hi'')', t.id('li')), 'Only a manager');
select t.refused('wecom', 'who does not file it either', format('select public.fn_wecom_file(%L, '''')', t.id('li')), 'Only a manager');
select t.refused('wecom', 'nor renames the person', format('select public.fn_wecom_contact_save(%L, ''X'', null)', t.id('li')), 'Only a manager');
select t.as_person('manager');
select t.refused('wecom', 'an empty answer', format('select public.fn_wecom_send_start(%L, '' '')', t.id('li')), 'Write a message');
select t.refused('wecom', 'a text over 2,048 bytes', format('select public.fn_wecom_send_start(%L, repeat(''é'', 1025))', t.id('li')), 'too long');
select t.refused('wecom', 'a file of somebody else', format('select public.fn_wecom_send_start(%L, null, ''%s/outbox/%s/a.pdf'', ''a.pdf'', ''application/pdf'')', t.id('li'), t.id('NILE'), t.id('purchaser')), 'cannot be sent');
create temp table wc_out as select public.fn_wecom_send_start(t.id('li'), 'Answer 1') j;
select t.ok('wecom', 'an answer goes to the person at their account', j ->> 'external_userid' = 'wm-li' and j ->> 'open_kfid' = 'wk1') from wc_out;
select public.fn_wecom_send_start(t.id('li'), 'Answer ' || n) from generate_series(2, 4) n;
select public.fn_wecom_send_start(t.id('li'), null, t.id('NILE') || '/outbox/' || t.id('manager') || '/a.pdf', 'a.pdf', 'application/pdf');
select t.ok('wecom', 'five answers are used', replies_left = 0) from public.fn_wecom_conversations();
select t.refused('wecom', 'the sixth answer', format('select public.fn_wecom_send_start(%L, ''Answer 6'')', t.id('li')), 'All 5 answers');
reset role;
update public.wa_messages set status = 'failed' where id = (select (j ->> 'id')::uuid from wc_out);
select t.ok('wecom', 'an answer that was not sent does not count', public.fn_wecom_replies_left(t.id('li')) = 1);
select t.wc('m3', '0 seconds');
update public.wa_messages set created_at = created_at - interval '1 minute' where event = 'reply' and channel = 'wecom';
select t.ok('wecom', 'the next message gives five new answers', public.fn_wecom_replies_left(t.id('li')) = 5);
select t.wc('m4', '0 seconds', '{"direction": "out", "body": "from the WeCom app"}');
select t.ok('wecom', 'what a colleague sent in the WeCom app is kept and does not count', public.fn_wecom_replies_left(t.id('li')) = 5
  and exists (select 1 from public.wa_messages where wa_id = 'm4' and direction = 'out' and event = 'wecom_app'));

-- filing
set role authenticated;
select t.as_person('manager');
select t.refused('wecom', 'a reference that does not exist', format('select public.fn_wecom_file(%L, ''NOPE-1'')', t.id('li')), 'No shipment');
select public.fn_wecom_file(t.id('li'), 'ship-1');
select public.fn_wecom_contact_save(t.id('li'), 'Li Wei, Ningbo', null);
select t.ok('wecom', 'the conversation is on the shipment under the given name', shipment = 'SHIP-1' and name = 'Li Wei, Ningbo' and nickname = 'Li') from public.fn_wecom_conversations();
select t.as_person('purchaser');
select t.ok('wecom', 'now the colleagues read it, without answering', count(*) = 1 and bool_and(not can_answer)) from public.fn_wecom_conversations();
reset role;
select t.wc('m5', '0 seconds');
select t.ok('wecom', 'the next message goes there too', shipment_id = t.id('SHIP-1')) from public.wa_messages where wa_id = 'm5';
set role authenticated;
select t.as_person('manager');
select public.fn_wecom_file(t.id('li'), '');
reset role;
select t.wc('m6', '0 seconds');
select t.ok('wecom', 'after that it stays with the managers', shipment_id is null) from public.wa_messages where wa_id = 'm6';
select t.wc('m7', '0 seconds', '{"body": "Papers for SHIP-1 attached"}');
select t.ok('wecom', 'a reference in the text files the message', shipment_id = t.id('SHIP-1')) from public.wa_messages where wa_id = 'm7';

-- files to send
set role authenticated;
select t.as_person('manager');
select t.changes('wecom', 'a manager puts a file in the own outbox', format('insert into storage.objects (bucket_id, name) values (''whatsapp-media'', ''%s/outbox/%s/b.pdf'')', t.id('NILE'), t.id('manager')), 1);
select t.refused('wecom', 'not in that of another organization', format('insert into storage.objects (bucket_id, name) values (''whatsapp-media'', ''%s/outbox/%s/b.pdf'')', t.id('OTHER'), t.id('manager')), 'row-level security');
select t.as_person('purchaser');
select t.refused('wecom', 'nor does a colleague', format('insert into storage.objects (bucket_id, name) values (''whatsapp-media'', ''%s/outbox/%s/b.pdf'')', t.id('NILE'), t.id('purchaser')), 'row-level security');
select t.as_person('manager');
select public.fn_feature_save('MAIL_C', false);
select t.refused('wecom', 'switched off in Settings, nobody answers', format('select public.fn_wecom_send_start(%L, ''Hi'')', t.id('li')), 'switched off');
select public.fn_feature_save('MAIL_C', true);

-- the account goes to another organization: the old conversations do not
select t.as_person('platform');
select public.fn_set_wecom_account('wk1', 'Other', null, t.id('OTHER'));
reset role;
select t.wc('m8', '0 seconds');
set role authenticated;
select t.as_person('other_manager');
select t.ok('wecom', 'the new owner of an account sees only what comes from now on', (select count(*) = 1 from public.fn_wecom_conversations())
  and (select count(*) = 1 from public.wa_messages where channel = 'wecom'));
select t.as_person('manager');
select t.refused('wecom', 'the old owner reads, and answers no more', format('select public.fn_wecom_send_start(%L, ''Hi'')', t.id('li')), 'no longer belongs');
reset role;
delete from vault.secrets where name = 'wecom_client';
