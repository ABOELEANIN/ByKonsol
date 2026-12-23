-- WeCom (WeChat Customer Service): people in WeChat write to an organization, managers answer from the app, and a conversation can
-- be filed on a shipment. The messages stand beside the WhatsApp messages in public.wa_messages; docs/wecom.md has the setup.

set local lock_timeout = '3s';

-- 1. The switch for each organization (Settings, MAIL)
alter type public.module_code add value if not exists 'MAIL_C';

create or replace function public.fn_feature_on(p_company uuid, p_code text)
returns boolean language sql stable security definer set search_path to '' as $function$
  select coalesce((select s.enabled from public.organization_module_settings s
                   where s.organization_id = p_company and s.module_code::text = upper(p_code)), true)
     and (upper(p_code) not in ('MAIL_P','MAIL_S','MAIL_W','MAIL_C')
          or coalesce((select s.enabled from public.organization_module_settings s
                       where s.organization_id = p_company and s.module_code::text = 'MAIL'), true));
$function$;

create or replace function public.fn_feature_save(p_code text, p_on boolean)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare v_co uuid := public.current_tenant_id(); v_code text := upper(coalesce(p_code,''));
begin
  if not public.fn_order_entry_can_edit(v_co) then
    raise exception 'Only the Logistics Manager of this organization can switch this on or off';
  end if;
  if v_code not in ('DOC','MAIL','MAIL_P','MAIL_S','MAIL_W','MAIL_C') then
    raise exception 'Unknown setting %', v_code;
  end if;
  if p_on is null then raise exception 'On or off is missing'; end if;
  insert into public.organization_module_settings(organization_id, module_code, enabled, updated_at, updated_by)
  values (v_co, v_code::public.module_code, p_on, now(), auth.uid())
  on conflict (organization_id, module_code) do update set enabled = excluded.enabled, updated_at = now(), updated_by = auth.uid();
  return public.fn_features_get(v_co);
end $function$;

create or replace function public.fn_features_get(p_company uuid default null::uuid)
returns jsonb language sql stable security definer set search_path to '' as $function$
  with c as (select coalesce(p_company, public.current_tenant_id()) as co)
  select case when (select public.is_platform_admin()) or c.co = public.current_tenant_id()
                   or c.co = any(coalesce(public.fn_director_companies(),'{}'::uuid[]))
    then jsonb_build_object(
      'can_edit', public.fn_order_entry_can_edit(c.co),
      'features', (select jsonb_agg(jsonb_build_object('code', f.code, 'parent', f.parent,
                     'saved', coalesce((select s.enabled from public.organization_module_settings s
                                        where s.organization_id = c.co and s.module_code::text = f.code), true),
                     'on', public.fn_feature_on(c.co, f.code)) order by f.ord)
                   from (values ('DOC', null, 1), ('MAIL', null, 2), ('MAIL_P', 'MAIL', 3),
                                ('MAIL_S', 'MAIL', 4), ('MAIL_W', 'MAIL', 5), ('MAIL_C', 'MAIL', 6)) f(code, parent, ord)))
    else null end
  from c;
$function$;

-- 2. The customer service accounts at WeCom: one for each organization, so that a message always has one owner
create table public.wecom_accounts (
  id uuid primary key default gen_random_uuid(),
  open_kfid text not null unique,
  name text not null,
  organization_id uuid unique references core.organizations (organization_id) on delete set null,
  link_url text,
  sync_cursor text,
  synced_at timestamptz,
  sync_error text,
  created_at timestamptz not null default now()
);
comment on table public.wecom_accounts is 'Customer service accounts at WeCom (WeChat). Messages to an account belong to its organization.';
comment on column public.wecom_accounts.open_kfid is 'Id of the account at WeCom.';
comment on column public.wecom_accounts.organization_id is 'Organization that owns the conversations; empty while the account is not in use.';
comment on column public.wecom_accounts.link_url is 'Link (and QR code) that opens the chat in WeChat.';
comment on column public.wecom_accounts.sync_cursor is 'Up to where the messages were fetched from WeCom.';
alter table public.wecom_accounts enable row level security;
revoke all on public.wecom_accounts from anon, authenticated;
grant select on public.wecom_accounts to authenticated;
grant all on public.wecom_accounts to service_role;
create policy "wecom_accounts: read own" on public.wecom_accounts for select to authenticated
  using ((select public.is_platform_admin()) or organization_id = (select public.current_tenant_id()));
select audit.fn_attach('public.wecom_accounts', '{sync_cursor,synced_at,sync_error}');

-- 3. The people in WeChat who wrote. A person who writes to an account that moved to another organization starts a new conversation.
create table public.wecom_contacts (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.wecom_accounts (id) on delete cascade,
  organization_id uuid not null references core.organizations (organization_id) on delete cascade,
  external_userid text not null,
  nickname text,
  display_name text,
  partner_contact_id uuid references public.partner_contacts (id) on delete set null,
  shipment_id uuid references public.shipments (id) on delete set null,
  last_inbound_at timestamptz,
  created_at timestamptz not null default now(),
  unique (account_id, organization_id, external_userid)
);
comment on table public.wecom_contacts is 'People in WeChat who wrote to an organization, one row for each conversation.';
comment on column public.wecom_contacts.external_userid is 'Id of the person at WeCom.';
comment on column public.wecom_contacts.nickname is 'Name of the person in WeChat.';
comment on column public.wecom_contacts.display_name is 'Name given by the organization, shown instead of the nickname.';
comment on column public.wecom_contacts.shipment_id is 'Shipment on which new messages of the conversation are filed.';
comment on column public.wecom_contacts.last_inbound_at is 'Last message from the person. WeChat takes up to 5 answers within 48 hours after it.';
create index wecom_contacts_organization_idx on public.wecom_contacts (organization_id, last_inbound_at desc);
create index wecom_contacts_shipment_idx on public.wecom_contacts (shipment_id) where shipment_id is not null;
create index wecom_contacts_partner_contact_idx on public.wecom_contacts (partner_contact_id) where partner_contact_id is not null;
alter table public.wecom_contacts enable row level security;
revoke all on public.wecom_contacts from anon, authenticated;
grant select on public.wecom_contacts to authenticated;
grant all on public.wecom_contacts to service_role;
-- the same rule as public.wa_messages: managers all of it, everybody else in the organization what is filed on a shipment
create policy "wecom_contacts: read" on public.wecom_contacts for select to authenticated
  using ((select public.is_platform_admin())
         or (organization_id = (select public.current_tenant_id())
             and (public.is_company_manager(organization_id) or shipment_id is not null)));
select audit.fn_attach('public.wecom_contacts', '{last_inbound_at,nickname}');

-- 4. The messages
alter table public.wa_messages add column channel text not null default 'whatsapp',
  add column wecom_contact_id uuid references public.wecom_contacts (id) on delete cascade,
  alter column phone drop not null,
  add constraint wa_messages_channel_check check (channel in ('whatsapp', 'wecom')),
  add constraint wa_messages_sender_check check (case channel when 'wecom' then wecom_contact_id is not null else phone is not null end);
comment on table public.wa_messages is 'WhatsApp and WeCom messages, in and out.';
comment on column public.wa_messages.channel is 'whatsapp or wecom.';
comment on column public.wa_messages.wecom_contact_id is 'Person in WeChat, for a WeCom message.';
create index wa_messages_wecom_contact_idx on public.wa_messages (wecom_contact_id, created_at desc) where wecom_contact_id is not null;

-- 5. Files that a manager sends go to the outbox of the organization in the private bucket first
create policy "whatsapp-media: manager outbox upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'whatsapp-media' and (storage.foldername(name))[2] = 'outbox'
    and (storage.foldername(name))[3] = (auth.uid())::text
    and case when (storage.foldername(name))[1] ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
             then public.is_company_manager(((storage.foldername(name))[1])::uuid) else false end);

-- 6. The keys, for the server only
create or replace function public.fn_wecom_client()
returns jsonb language sql stable security definer set search_path to 'public', 'vault' as $function$
  select decrypted_secret::jsonb from vault.decrypted_secrets where name = 'wecom_client'
$function$;

/* WeCom opened our callback address with the right signature: shown in WECOM SETUP. */
create or replace function public.fn_wecom_callback_seen()
returns void language plpgsql security definer set search_path to 'public', 'vault' as $function$
declare sid uuid; v jsonb;
begin
  select id, decrypted_secret::jsonb into sid, v from vault.decrypted_secrets where name = 'wecom_client';
  if sid is null then return; end if;
  perform vault.update_secret(sid, (v || jsonb_build_object('callback_ok_at', now()))::text);
end $function$;

/* What a screen may know: everybody whether it works, administrators of the portal also what has to be pasted at WeCom.
   The secret of the app and the key of the relay never leave the server. */
create or replace function public.fn_wecom_status()
returns jsonb language plpgsql stable security definer set search_path to 'public', 'vault' as $function$
declare c jsonb;
begin
  select decrypted_secret::jsonb into c from vault.decrypted_secrets where name = 'wecom_client';
  if not public.is_platform_admin() then return jsonb_build_object('ready', c ->> 'secret' is not null); end if;
  return jsonb_build_object('ready', c ->> 'secret' is not null, 'setup', jsonb_build_object(
    'corp_id', c ->> 'corp_id', 'token', c ->> 'token', 'aes_key', c ->> 'aes_key', 'relay_url', c ->> 'relay_url',
    'has_relay_key', c ->> 'relay_key' is not null, 'callback_ok_at', c ->> 'callback_ok_at'));
end $function$;

/* Save. An empty secret or relay key keeps the saved one. The two callback values are made once and stay. Only the corp id is needed
   at first, so that WeCom can check the callback address before anything is paid. */
create or replace function public.fn_set_wecom(p_corp_id text, p_secret text, p_relay_url text, p_relay_key text)
returns void language plpgsql security definer set search_path to 'public', 'vault' as $function$
declare sid uuid; v_old jsonb; v_new jsonb; v_relay text := nullif(rtrim(trim(coalesce(p_relay_url, '')), '/'), '');
begin
  if not public.is_platform_admin() then raise exception 'Only the Portal Super Admin can change the WeCom connection'; end if;
  if trim(coalesce(p_corp_id, '')) !~ '^w[A-Za-z0-9_-]{8,60}$' then raise exception 'The corp id starts with ww'; end if;
  if v_relay is not null and v_relay !~ '^https://[^\s/]+' then raise exception 'The relay address starts with https://'; end if;
  select id, decrypted_secret::jsonb into sid, v_old from vault.decrypted_secrets where name = 'wecom_client';
  -- another corp id is another account: nothing of the old one may be used with it
  if v_old ->> 'corp_id' is distinct from trim(p_corp_id) then v_old := v_old - 'secret' - 'callback_ok_at'; end if;
  v_new := jsonb_strip_nulls(jsonb_build_object(
    'corp_id', trim(p_corp_id),
    'secret', coalesce(nullif(trim(coalesce(p_secret, '')), ''), v_old ->> 'secret'),
    'relay_url', v_relay,
    'relay_key', case when v_relay is not null then coalesce(nullif(trim(coalesce(p_relay_key, '')), ''), v_old ->> 'relay_key') end,
    'token', coalesce(v_old ->> 'token', replace(gen_random_uuid()::text, '-', '')),
    'aes_key', coalesce(v_old ->> 'aes_key', rtrim(translate(encode(uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid()), 'base64'), '+/' || chr(10), 'Kz'), '=')),
    'callback_ok_at', v_old ->> 'callback_ok_at'));
  if v_relay is not null and v_new ->> 'relay_key' is null then raise exception 'Enter the key of the relay server'; end if;
  if sid is null then perform vault.create_secret(v_new::text, 'wecom_client', 'The ByKonsol app at WeCom (WeChat Customer Service)');
  else perform vault.update_secret(sid, v_new::text); end if;
end $function$;

/* Which organization a customer service account belongs to; no organization = not in use. */
create or replace function public.fn_set_wecom_account(p_open_kfid text, p_name text, p_link text, p_organization uuid)
returns uuid language plpgsql security definer set search_path to 'public' as $function$
declare v uuid;
begin
  if not public.is_platform_admin() then raise exception 'Only the Portal Super Admin can change the WeCom connection'; end if;
  if coalesce(trim(p_open_kfid), '') = '' then raise exception 'The WeCom account is missing'; end if;
  if p_organization is not null and exists (select 1 from public.wecom_accounts where organization_id = p_organization and open_kfid <> p_open_kfid) then
    raise exception 'This organization already has a WeCom account'; end if;
  insert into public.wecom_accounts (open_kfid, name, link_url, organization_id)
  values (trim(p_open_kfid), coalesce(nullif(trim(p_name), ''), 'WeCom'), nullif(trim(coalesce(p_link, '')), ''), p_organization)
  on conflict (open_kfid) do update set name = excluded.name, link_url = coalesce(excluded.link_url, wecom_accounts.link_url),
    organization_id = excluded.organization_id
  returning id into v;
  return v;
end $function$;

-- 7. An incoming message (or one that a colleague sent in the WeCom app). WeCom can deliver it twice: only the first one counts.
create or replace function public.fn_wecom_save(p_account uuid, p_message jsonb)
returns boolean language plpgsql security definer set search_path to 'public' as $function$
declare a public.wecom_accounts; c public.wecom_contacts; v_at timestamptz := to_timestamp((p_message ->> 'send_time')::bigint);
  v_in boolean := p_message ->> 'direction' = 'in'; v_new uuid;
begin
  select * into a from public.wecom_accounts where id = p_account;
  if a.organization_id is null or coalesce(p_message ->> 'external_userid', '') = '' or coalesce(p_message ->> 'msgid', '') = '' then return false; end if;
  insert into public.wecom_contacts (account_id, organization_id, external_userid, nickname)
  values (a.id, a.organization_id, p_message ->> 'external_userid', p_message ->> 'nickname')
  on conflict (account_id, organization_id, external_userid) do update set nickname = coalesce(excluded.nickname, wecom_contacts.nickname)
  returning * into c;
  if v_in and c.shipment_id is null then c.shipment_id := public.fn_wa_match_shipment(a.organization_id, p_message ->> 'body'); end if;
  insert into public.wa_messages (channel, direction, organization_id, wecom_contact_id, kind, body, media_id, media_mime, media_name, media_path,
    wa_id, shipment_id, event, status, created_at, sent_at)
  values ('wecom', case when v_in then 'in' else 'out' end, a.organization_id, c.id, coalesce(p_message ->> 'kind', 'text'), p_message ->> 'body',
    p_message ->> 'media_id', p_message ->> 'media_mime', p_message ->> 'media_name', p_message ->> 'media_path', p_message ->> 'msgid',
    c.shipment_id, case when v_in then 'message' else 'wecom_app' end, case when v_in then 'received' else 'sent' end, v_at, v_at)
  on conflict (wa_id) do nothing returning id into v_new;
  if v_new is null then return false; end if;
  update public.wecom_contacts set shipment_id = c.shipment_id,
    last_inbound_at = case when v_in then greatest(last_inbound_at, v_at) else last_inbound_at end where id = c.id;
  return true;
end $function$;

-- 8. An answer: checked and written down here, sent by the server right after
create or replace function public.fn_wecom_replies_left(p_contact uuid)
returns int language sql stable security invoker set search_path to 'public' as $function$
  select case when c.last_inbound_at > now() - interval '48 hours' then greatest(0, 5 - (
      select count(*) from public.wa_messages m where m.wecom_contact_id = c.id and m.event = 'reply' and m.created_at >= c.last_inbound_at
        and m.status <> 'failed' and not (m.status = 'sending' and m.created_at < now() - interval '5 minutes')))::int else 0 end
  from public.wecom_contacts c where c.id = p_contact
$function$;

create or replace function public.fn_wecom_send_start(p_contact uuid, p_body text, p_media_path text default null, p_media_name text default null, p_media_mime text default null)
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare c public.wecom_contacts; v_id uuid; v_file text := nullif(trim(coalesce(p_media_path, '')), ''); v_kfid text;
begin
  select * into c from public.wecom_contacts where id = p_contact for update; -- two answers at the same moment take turns
  if c.id is null or not coalesce(public.is_company_manager(c.organization_id), false) then raise exception 'Only a manager of the organization can answer'; end if;
  if not public.fn_feature_on(c.organization_id, 'MAIL_C') then raise exception 'WeCom is switched off for this organization'; end if;
  select open_kfid into v_kfid from public.wecom_accounts where id = c.account_id and organization_id = c.organization_id;
  if v_kfid is null then raise exception 'This WeCom account no longer belongs to the organization'; end if;
  if v_file is null and coalesce(trim(p_body), '') = '' then raise exception 'Write a message or choose a file'; end if;
  if v_file is not null and (not starts_with(v_file, c.organization_id || '/outbox/' || auth.uid() || '/') or v_file ~ '\.\.') then raise exception 'This file cannot be sent'; end if;
  if v_file is null and octet_length(p_body) > 2048 then raise exception 'This message is too long for WeChat'; end if;
  if coalesce(c.last_inbound_at < now() - interval '48 hours', true) then raise exception 'More than 48 hours have passed. The person has to write again first'; end if;
  if public.fn_wecom_replies_left(c.id) < 1 then raise exception 'All 5 answers are used. The person has to write again first'; end if;
  insert into public.wa_messages (channel, direction, organization_id, user_id, wecom_contact_id, kind, body, media_path, media_name, media_mime, shipment_id, event, status)
  values ('wecom', 'out', c.organization_id, auth.uid(), c.id, case when v_file is null then 'text' when p_media_mime in ('image/jpeg', 'image/png') then 'image' else 'file' end,
    case when v_file is null then p_body end, v_file, case when v_file is not null then left(p_media_name, 200) end, case when v_file is not null then left(p_media_mime, 200) end,
    c.shipment_id, 'reply', 'sending')
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'open_kfid', v_kfid, 'external_userid', c.external_userid);
end $function$;

-- 9. Who the person is, and on which shipment the conversation is filed
create or replace function public.fn_wecom_contact_save(p_contact uuid, p_name text, p_partner_contact uuid)
returns void language plpgsql security definer set search_path to 'public' as $function$
declare v_org uuid;
begin
  select organization_id into v_org from public.wecom_contacts where id = p_contact;
  if v_org is null or not coalesce(public.is_company_manager(v_org), false) then raise exception 'Only a manager of the organization can change this'; end if;
  if p_partner_contact is not null and not exists (select 1 from public.partner_contacts where id = p_partner_contact and tenant_id = v_org) then
    raise exception 'This contact was not found'; end if;
  update public.wecom_contacts set display_name = nullif(left(trim(coalesce(p_name, '')), 120), ''), partner_contact_id = p_partner_contact where id = p_contact;
end $function$;

/* An empty reference stops filing: new messages stay with the managers, what is filed stays on its shipment. */
create or replace function public.fn_wecom_file(p_contact uuid, p_reference text)
returns uuid language plpgsql security definer set search_path to 'public' as $function$
declare v_org uuid; v_ship uuid;
begin
  select organization_id into v_org from public.wecom_contacts where id = p_contact;
  if v_org is null or not coalesce(public.is_company_manager(v_org), false) then raise exception 'Only a manager of the organization can change this'; end if;
  if coalesce(trim(p_reference), '') <> '' then
    select id into v_ship from public.shipments where tenant_id = v_org and upper(reference) = upper(trim(p_reference)) and not coalesce(is_test, false)
      order by created_at desc limit 1;
    if v_ship is null then raise exception 'No shipment has this reference'; end if;
    update public.wa_messages set shipment_id = v_ship where wecom_contact_id = p_contact and shipment_id is null;
  end if;
  update public.wecom_contacts set shipment_id = v_ship where id = p_contact;
  return v_ship;
end $function$;

-- 10. The list of conversations, newest first, with what the person may see (the rules of the tables decide)
create or replace function public.fn_wecom_conversations(p_limit int default 200)
returns table (id uuid, organization_id uuid, organization text, name text, nickname text, partner_contact_id uuid, shipment_id uuid, shipment text,
  last_inbound_at timestamptz, last_at timestamptz, last_body text, last_direction text, replies_left int, can_answer boolean)
language sql stable security invoker set search_path to 'public' as $function$
  select c.id, c.organization_id, a.name, coalesce(c.display_name, p.full_name, c.nickname), c.nickname, c.partner_contact_id, c.shipment_id, s.reference,
    c.last_inbound_at, l.created_at, coalesce(l.body, l.media_name), l.direction, public.fn_wecom_replies_left(c.id), public.is_company_manager(c.organization_id)
  from public.wecom_contacts c
  left join public.wecom_accounts a on a.id = c.account_id
  left join public.partner_contacts p on p.id = c.partner_contact_id
  left join public.shipments s on s.id = c.shipment_id
  left join lateral (select m.body, m.media_name, m.direction, m.created_at from public.wa_messages m where m.wecom_contact_id = c.id order by m.created_at desc limit 1) l on true
  order by coalesce(l.created_at, c.created_at) desc limit least(greatest(coalesce(p_limit, 200), 1), 500)
$function$;

-- 11. WeCom tells us about new messages; every 30 minutes the app also asks by itself, in case a call was lost
create or replace function public.fn_wecom_sync_kick()
returns bigint language plpgsql security definer set search_path to 'public', 'vault' as $function$
declare v_app text; v_sec text; rid bigint;
begin
  select app_url into v_app from public.workflow_settings order by id limit 1;
  select decrypted_secret into v_sec from vault.decrypted_secrets where name = 'email_sync_secret';
  if v_app is null or v_sec is null then return null; end if;
  select net.http_post(url := rtrim(v_app, '/') || '/api/wecom/sync', body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-email-secret', v_sec), timeout_milliseconds := 5000) into rid;
  return rid;
end $function$;
select cron.schedule('wecom-sync', '7,37 * * * *', 'select public.fn_wecom_sync_kick() where exists (select 1 from public.wecom_accounts where organization_id is not null)');

-- 12. Who may call what
revoke all on function public.fn_wecom_client(), public.fn_wecom_callback_seen(), public.fn_wecom_save(uuid, jsonb), public.fn_wecom_sync_kick() from public, anon, authenticated;
grant execute on function public.fn_wecom_client(), public.fn_wecom_callback_seen(), public.fn_wecom_save(uuid, jsonb), public.fn_wecom_sync_kick() to service_role;
revoke all on function public.fn_wecom_status(), public.fn_set_wecom(text, text, text, text), public.fn_set_wecom_account(text, text, text, uuid),
  public.fn_wecom_replies_left(uuid), public.fn_wecom_send_start(uuid, text, text, text, text), public.fn_wecom_contact_save(uuid, text, uuid),
  public.fn_wecom_file(uuid, text), public.fn_wecom_conversations(int) from public, anon;
grant execute on function public.fn_wecom_status(), public.fn_set_wecom(text, text, text, text), public.fn_set_wecom_account(text, text, text, uuid),
  public.fn_wecom_replies_left(uuid), public.fn_wecom_send_start(uuid, text, text, text, text), public.fn_wecom_contact_save(uuid, text, uuid),
  public.fn_wecom_file(uuid, text), public.fn_wecom_conversations(int) to authenticated, service_role;

-- 13. Lookup fields offer the business tables, not these two (like the WhatsApp ones)
do $$
declare v text := pg_get_functiondef('public.fn_app_tables(text)'::regprocedure);
begin
  if position('|wa_|workflow_' in v) = 0 then raise exception 'public.fn_app_tables has changed: add wecom_ to its list by hand'; end if;
  execute replace(v, '|wa_|workflow_', '|wa_|wecom_|workflow_');
end $$;

-- 14. Texts in German, Hindi, Portuguese, Japanese, Russian and Korean (the other five are in the app), and the note for the in-app documentation
insert into public.name_translations (en, kind, source, de, hi, pt, ja, ru, ko)
select v.* from (values
  ('WeCom', 'dict', 'wecom23', 'WeCom', 'WeCom', 'WeCom', 'WeCom', 'WeCom', 'WeCom'),
  ('WeCom setup', 'dict', 'wecom23', 'WeCom-Einrichtung', 'WeCom सेटअप', 'Configuração do WeCom', 'WeCom設定', 'Настройка WeCom', 'WeCom 설정'),
  ('WeCom connection', 'dict', 'wecom23', 'WeCom-Verbindung', 'WeCom कनेक्शन', 'Conexão do WeCom', 'WeCom接続', 'Подключение WeCom', 'WeCom 연결'),
  ('Messages with people in WeChat.', 'dict', 'wecom23', 'Nachrichten mit Personen in WeChat.', 'WeChat पर लोगों के साथ संदेश।', 'Mensagens com pessoas no WeChat.', 'WeChatの相手とのメッセージ。', 'Сообщения с людьми в WeChat.', 'WeChat 사용자와 주고받은 메시지.'),
  ('Search conversations', 'dict', 'wecom23', 'Unterhaltungen suchen', 'बातचीत खोजें', 'Pesquisar conversas', '会話を検索', 'Поиск бесед', '대화 검색'),
  ('No WeCom messages yet', 'dict', 'wecom23', 'Noch keine WeCom-Nachrichten', 'अभी कोई WeCom संदेश नहीं', 'Ainda não há mensagens do WeCom', 'WeComメッセージはまだありません', 'Сообщений WeCom пока нет', '아직 WeCom 메시지가 없습니다'),
  ('Choose a conversation', 'dict', 'wecom23', 'Wählen Sie eine Unterhaltung', 'एक बातचीत चुनें', 'Escolha uma conversa', '会話を選択してください', 'Выберите беседу', '대화를 선택하세요'),
  ('To answer', 'dict', 'wecom23', 'Zu beantworten', 'जवाब देना है', 'A responder', '未返信', 'Ждёт ответа', '답변 필요'),
  ('Somebody in WeChat', 'dict', 'wecom23', 'Jemand in WeChat', 'WeChat पर कोई व्यक्ति', 'Alguém no WeChat', 'WeChatの相手', 'Кто-то в WeChat', 'WeChat 사용자'),
  ('Not sent', 'dict', 'wecom23', 'Nicht gesendet', 'नहीं भेजा गया', 'Não enviado', '未送信', 'Не отправлено', '전송되지 않음'),
  ('Taken back by the person', 'dict', 'wecom23', 'Von der Person zurückgezogen', 'व्यक्ति ने वापस ले लिया', 'Retirada pela pessoa', '相手が取り消しました', 'Отозвано отправителем', '상대방이 회수함'),
  ('A file came with this message, but it could not be fetched from WeCom.', 'dict', 'wecom23', 'Zu dieser Nachricht gehört eine Datei, sie konnte aber nicht von WeCom geholt werden.', 'इस संदेश के साथ एक फ़ाइल आई, लेकिन उसे WeCom से नहीं लाया जा सका।', 'Um arquivo veio com esta mensagem, mas não foi possível obtê-lo do WeCom.', 'このメッセージにはファイルがありましたが、WeComから取得できませんでした。', 'С этим сообщением пришёл файл, но получить его из WeCom не удалось.', '이 메시지에 파일이 있었지만 WeCom에서 가져오지 못했습니다.'),
  ('Sent in the WeCom app', 'dict', 'wecom23', 'In der WeCom-App gesendet', 'WeCom ऐप में भेजा गया', 'Enviado no aplicativo WeCom', 'WeComアプリで送信', 'Отправлено в приложении WeCom', 'WeCom 앱에서 보냄'),
  ('WeChat takes no more answers now. The person has to write again first.', 'dict', 'wecom23', 'WeChat nimmt jetzt keine Antworten mehr an. Die Person muss zuerst wieder schreiben.', 'WeChat अब और जवाब नहीं लेता। पहले व्यक्ति को फिर से लिखना होगा।', 'O WeChat não aceita mais respostas agora. A pessoa precisa escrever de novo primeiro.', 'WeChatは現在これ以上返信を受け付けません。先に相手からもう一度メッセージが必要です。', 'WeChat больше не принимает ответы. Сначала человек должен написать снова.', 'WeChat이 지금은 더 이상 답변을 받지 않습니다. 상대방이 먼저 다시 메시지를 보내야 합니다.'),
  ('All 5 answers are used. The person has to write again first.', 'dict', 'wecom23', 'Alle 5 Antworten sind verbraucht. Die Person muss zuerst wieder schreiben.', 'सभी 5 जवाब इस्तेमाल हो चुके हैं। पहले व्यक्ति को फिर से लिखना होगा।', 'As 5 respostas foram usadas. A pessoa precisa escrever de novo primeiro.', '5回の返信をすべて使いました。先に相手からもう一度メッセージが必要です。', 'Все 5 ответов использованы. Сначала человек должен написать снова.', '답변 5회를 모두 사용했습니다. 상대방이 먼저 다시 메시지를 보내야 합니다.'),
  ('{n} of 5 answers left', 'dict', 'wecom23', 'Noch {n} von 5 Antworten', '5 में से {n} जवाब बाकी', 'Restam {n} de 5 respostas', '返信の残り {n} 回（全5回）', 'Осталось ответов: {n} из 5', '답변 5회 중 {n}회 남음'),
  ('{n} hours left', 'dict', 'wecom23', 'Noch {n} Stunden', '{n} घंटे बाकी', 'Restam {n} horas', '残り {n} 時間', 'Осталось часов: {n}', '{n}시간 남음'),
  ('Your answer', 'dict', 'wecom23', 'Ihre Antwort', 'आपका जवाब', 'Sua resposta', '返信内容', 'Ваш ответ', '답변 내용'),
  ('This message is too long for WeChat', 'dict', 'wecom23', 'Diese Nachricht ist zu lang für WeChat', 'यह संदेश WeChat के लिए बहुत लंबा है', 'Esta mensagem é longa demais para o WeChat', 'このメッセージはWeChatには長すぎます', 'Сообщение слишком длинное для WeChat', '이 메시지는 WeChat에 너무 깁니다'),
  ('Send a file', 'dict', 'wecom23', 'Datei senden', 'फ़ाइल भेजें', 'Enviar um arquivo', 'ファイルを送信', 'Отправить файл', '파일 보내기'),
  ('File to send', 'dict', 'wecom23', 'Zu sendende Datei', 'भेजने के लिए फ़ाइल', 'Arquivo a enviar', '送信するファイル', 'Файл для отправки', '보낼 파일'),
  ('Only the managers of the organization answer.', 'dict', 'wecom23', 'Nur die Manager der Organisation antworten.', 'केवल संगठन के प्रबंधक जवाब देते हैं।', 'Somente os gerentes da organização respondem.', '返信できるのは組織のマネージャーだけです。', 'Отвечают только менеджеры организации.', '조직의 관리자만 답변합니다.'),
  ('Person and shipment', 'dict', 'wecom23', 'Person und Sendung', 'व्यक्ति और शिपमेंट', 'Pessoa e embarque', '相手と出荷', 'Человек и отправка', '상대방 및 선적'),
  ('Contact at an External Organization', 'dict', 'wecom23', 'Kontakt bei einer externen Organisation', 'बाहरी संगठन का संपर्क', 'Contato em uma organização externa', '外部組織の連絡先', 'Контакт во внешней организации', '외부 조직의 담당자'),
  ('Not in the list', 'dict', 'wecom23', 'Nicht in der Liste', 'सूची में नहीं', 'Não está na lista', 'リストにありません', 'Нет в списке', '목록에 없음'),
  ('Shipment reference', 'dict', 'wecom23', 'Sendungsreferenz', 'शिपमेंट संदर्भ', 'Referência do embarque', '出荷番号', 'Номер отправки', '선적 번호'),
  ('File on this shipment', 'dict', 'wecom23', 'Bei dieser Sendung ablegen', 'इस शिपमेंट में रखें', 'Arquivar neste embarque', 'この出荷に保存', 'Сохранять в этой отправке', '이 선적에 보관'),
  ('Stop filing', 'dict', 'wecom23', 'Ablage beenden', 'रखना बंद करें', 'Parar de arquivar', '保存をやめる', 'Больше не сохранять', '보관 중지'),
  ('Messages that are on no shipment yet go there, and so do the next ones. Everybody in your organization can read what is filed on a shipment.', 'dict', 'wecom23', 'Nachrichten ohne Sendung werden dort abgelegt, die nächsten ebenso. Alle in Ihrer Organisation können lesen, was bei einer Sendung abgelegt ist.', 'जो संदेश अभी किसी शिपमेंट में नहीं हैं वे वहाँ जाते हैं, और अगले भी। शिपमेंट में रखी चीज़ें आपके संगठन में सभी पढ़ सकते हैं।', 'As mensagens que ainda não estão em nenhum embarque vão para lá, e as próximas também. Todos na sua organização podem ler o que está arquivado em um embarque.', 'まだどの出荷にもないメッセージと今後のメッセージがそこに保存されます。出荷に保存された内容は組織の全員が読めます。', 'Туда попадут сообщения, ещё не связанные с отправкой, и все следующие. Сохранённое в отправке могут читать все в вашей организации.', '아직 선적에 없는 메시지와 이후 메시지가 그곳에 보관됩니다. 선적에 보관된 내용은 조직의 모든 사람이 읽을 수 있습니다.'),
  ('Your WeChat link', 'dict', 'wecom23', 'Ihr WeChat-Link', 'आपका WeChat लिंक', 'Seu link do WeChat', 'WeChatリンク', 'Ваша ссылка WeChat', 'WeChat 링크'),
  ('People open this link or scan the code with WeChat and write to you. They always write first. After each of their messages you can answer 5 times within 48 hours.', 'dict', 'wecom23', 'Personen öffnen diesen Link oder scannen den Code mit WeChat und schreiben Ihnen. Sie schreiben immer zuerst. Nach jeder ihrer Nachrichten können Sie innerhalb von 48 Stunden 5-mal antworten.', 'लोग यह लिंक खोलते हैं या WeChat से कोड स्कैन करके आपको लिखते हैं। पहले हमेशा वे लिखते हैं। उनके हर संदेश के बाद आप 48 घंटों में 5 बार जवाब दे सकते हैं।', 'As pessoas abrem este link ou leem o código com o WeChat e escrevem para você. Elas sempre escrevem primeiro. Depois de cada mensagem delas, você pode responder 5 vezes em 48 horas.', '相手はWeChatでこのリンクを開くかコードを読み取ってメッセージを送ります。最初に書くのは常に相手です。相手のメッセージごとに48時間以内に5回返信できます。', 'Люди открывают эту ссылку или сканируют код в WeChat и пишут вам. Они всегда пишут первыми. После каждого их сообщения можно ответить 5 раз за 48 часов.', '상대방이 WeChat으로 이 링크를 열거나 코드를 스캔해 메시지를 보냅니다. 항상 상대방이 먼저 씁니다. 상대방의 메시지마다 48시간 안에 5번 답변할 수 있습니다.'),
  ('Your organization has no WeCom account yet. The Portal Super Admin connects one in WECOM SETUP.', 'dict', 'wecom23', 'Ihre Organisation hat noch kein WeCom-Konto. Der Portal-Super-Admin verbindet eines in der WECOM-EINRICHTUNG.', 'आपके संगठन का अभी कोई WeCom खाता नहीं है। पोर्टल सुपर एडमिन WECOM सेटअप में खाता जोड़ते हैं।', 'Sua organização ainda não tem uma conta do WeCom. O superadministrador do portal conecta uma em CONFIGURAÇÃO DO WECOM.', '組織にはまだWeComアカウントがありません。ポータルのスーパー管理者がWeCom設定で接続します。', 'У вашей организации ещё нет аккаунта WeCom. Суперадминистратор портала подключает его в разделе «Настройка WeCom».', '조직에 아직 WeCom 계정이 없습니다. 포털 최고 관리자가 WeCom 설정에서 연결합니다.'),
  ('QR code for WeChat', 'dict', 'wecom23', 'QR-Code für WeChat', 'WeChat के लिए QR कोड', 'Código QR para o WeChat', 'WeChat用QRコード', 'QR-код для WeChat', 'WeChat용 QR 코드'),
  ('Connect WeCom once, so that people in WeChat can write to every organization.', 'dict', 'wecom23', 'Verbinden Sie WeCom einmal, damit Personen in WeChat jeder Organisation schreiben können.', 'WeCom को एक बार जोड़ें, ताकि WeChat पर लोग हर संगठन को लिख सकें।', 'Conecte o WeCom uma única vez para que as pessoas no WeChat possam escrever a cada organização.', 'WeComを一度接続すると、WeChatの相手がすべての組織にメッセージを送れます。', 'Подключите WeCom один раз, чтобы люди в WeChat могли писать любой организации.', 'WeCom을 한 번 연결하면 WeChat 사용자가 모든 조직에 메시지를 보낼 수 있습니다.'),
  ('Register the organization at WeCom and create a self-built app. Copy the corp id from My Company, enter it below and save.', 'dict', 'wecom23', 'Registrieren Sie die Organisation bei WeCom und erstellen Sie eine eigene App (self-built). Kopieren Sie die Corp-ID aus My Company, geben Sie sie unten ein und speichern Sie.', 'संगठन को WeCom पर पंजीकृत करें और अपना (self-built) ऐप बनाएं। My Company से corp id कॉपी करें, नीचे भरें और सहेजें।', 'Registre a organização no WeCom e crie um aplicativo próprio (self-built). Copie o corp id em My Company, digite-o abaixo e salve.', 'WeComに組織を登録し、自社アプリ（self-built）を作成します。My CompanyからCorp IDをコピーし、下に入力して保存します。', 'Зарегистрируйте организацию в WeCom и создайте собственное приложение (self-built). Скопируйте corp id из My Company, введите его ниже и сохраните.', 'WeCom에 조직을 등록하고 자체 앱(self-built)을 만드세요. My Company에서 corp id를 복사해 아래에 입력하고 저장하세요.'),
  ('WeCom admin', 'dict', 'wecom23', 'WeCom-Verwaltung', 'WeCom एडमिन', 'Administração do WeCom', 'WeCom管理画面', 'Управление WeCom', 'WeCom 관리'),
  ('In the app, open Receive messages, paste the three callback values from below and save. WeCom then checks whether it can reach ByKonsol.', 'dict', 'wecom23', 'Öffnen Sie in der App Receive messages, fügen Sie die drei Rückrufwerte von unten ein und speichern Sie. WeCom prüft dann, ob es ByKonsol erreicht.', 'ऐप में Receive messages खोलें, नीचे के तीनों कॉलबैक मान पेस्ट करें और सहेजें। फिर WeCom जाँचता है कि वह ByKonsol तक पहुँच सकता है या नहीं।', 'No aplicativo, abra Receive messages, cole os três valores de retorno abaixo e salve. O WeCom verifica então se consegue acessar o ByKonsol.', 'アプリでReceive messagesを開き、下の3つのコールバック値を貼り付けて保存します。その後、WeComがByKonsolに接続できるか確認します。', 'В приложении откройте Receive messages, вставьте три значения обратного вызова снизу и сохраните. Затем WeCom проверит, может ли он связаться с ByKonsol.', '앱에서 Receive messages를 열고 아래의 콜백 값 3개를 붙여넣은 뒤 저장하세요. 그러면 WeCom이 ByKonsol에 접속할 수 있는지 확인합니다.'),
  ('Set up the relay server with a fixed IP address and add this IP to the trusted IPs of the app. Enter its address and key below.', 'dict', 'wecom23', 'Richten Sie den Relay-Server mit fester IP-Adresse ein und fügen Sie diese IP zu den vertrauenswürdigen IPs der App hinzu. Geben Sie unten Adresse und Schlüssel ein.', 'स्थिर IP पते वाला रिले सर्वर बनाएं और यह IP ऐप के विश्वसनीय IP में जोड़ें। उसका पता और कुंजी नीचे भरें।', 'Configure o servidor de retransmissão com um endereço IP fixo e adicione esse IP aos IPs confiáveis do aplicativo. Digite abaixo o endereço e a chave.', '固定IPアドレスの中継サーバーを用意し、そのIPをアプリの信頼済みIPに追加します。アドレスとキーを下に入力します。', 'Настройте промежуточный сервер с постоянным IP-адресом и добавьте этот IP в доверенные IP приложения. Введите ниже его адрес и ключ.', '고정 IP 주소의 중계 서버를 준비하고 이 IP를 앱의 신뢰할 수 있는 IP에 추가하세요. 주소와 키를 아래에 입력하세요.'),
  ('How to set up the relay server', 'dict', 'wecom23', 'So richten Sie den Relay-Server ein', 'रिले सर्वर कैसे बनाएं', 'Como configurar o servidor de retransmissão', '中継サーバーの設定方法', 'Как настроить промежуточный сервер', '중계 서버 설정 방법'),
  ('Under WeChat Customer Service, create one account for each organization and allow the app to manage them (API).', 'dict', 'wecom23', 'Erstellen Sie unter WeChat Customer Service ein Konto für jede Organisation und erlauben Sie der App, sie zu verwalten (API).', 'WeChat Customer Service में हर संगठन के लिए एक खाता बनाएं और ऐप को उन्हें संभालने की अनुमति दें (API)।', 'Em WeChat Customer Service, crie uma conta para cada organização e permita que o aplicativo as gerencie (API).', 'WeChat Customer Serviceで組織ごとにアカウントを作成し、アプリによる管理（API）を許可します。', 'В разделе WeChat Customer Service создайте аккаунт для каждой организации и разрешите приложению управлять ими (API).', 'WeChat Customer Service에서 조직마다 계정을 하나씩 만들고 앱이 관리하도록 허용하세요(API).'),
  ('Copy the secret of the app, enter it below, test and save. Then choose the organization of each account.', 'dict', 'wecom23', 'Kopieren Sie das Geheimnis der App, geben Sie es unten ein, testen und speichern Sie. Wählen Sie dann die Organisation jedes Kontos.', 'ऐप का सीक्रेट कॉपी करें, नीचे भरें, जाँचें और सहेजें। फिर हर खाते का संगठन चुनें।', 'Copie a chave secreta do aplicativo, digite-a abaixo, teste e salve. Depois escolha a organização de cada conta.', 'アプリのシークレットをコピーして下に入力し、テストして保存します。次に各アカウントの組織を選択します。', 'Скопируйте секрет приложения, введите его ниже, проверьте и сохраните. Затем выберите организацию каждого аккаунта.', '앱의 시크릿을 복사해 아래에 입력하고 테스트 후 저장하세요. 그런 다음 각 계정의 조직을 선택하세요.'),
  ('Callback token', 'dict', 'wecom23', 'Rückruf-Token', 'कॉलबैक टोकन', 'Token de retorno', 'コールバックトークン', 'Токен обратного вызова', '콜백 토큰'),
  ('Encoding AES key', 'dict', 'wecom23', 'AES-Schlüssel', 'AES एन्क्रिप्शन कुंजी', 'Chave de criptografia AES', 'AES暗号キー', 'Ключ шифрования AES', 'AES 암호화 키'),
  ('WeCom reached ByKonsol on', 'dict', 'wecom23', 'WeCom hat ByKonsol erreicht am', 'WeCom ने ByKonsol तक पहुँच बनाई:', 'O WeCom acessou o ByKonsol em', 'WeComがByKonsolに接続した日時：', 'WeCom связался с ByKonsol:', 'WeCom이 ByKonsol에 접속한 시각:'),
  ('WeCom has not checked this address yet.', 'dict', 'wecom23', 'WeCom hat diese Adresse noch nicht geprüft.', 'WeCom ने अभी यह पता नहीं जाँचा है।', 'O WeCom ainda não verificou este endereço.', 'WeComはまだこのアドレスを確認していません。', 'WeCom ещё не проверил этот адрес.', 'WeCom이 아직 이 주소를 확인하지 않았습니다.'),
  ('Corp ID', 'dict', 'wecom23', 'Corp-ID', 'Corp ID', 'Corp ID', 'Corp ID', 'Corp ID', 'Corp ID'),
  ('Secret of the app', 'dict', 'wecom23', 'Geheimnis der App', 'ऐप का सीक्रेट', 'Chave secreta do aplicativo', 'アプリのシークレット', 'Секрет приложения', '앱의 시크릿'),
  ('Secret of the app (leave empty to keep the saved one)', 'dict', 'wecom23', 'Geheimnis der App (leer lassen, um das gespeicherte zu behalten)', 'ऐप का सीक्रेट (सहेजा हुआ रखने के लिए खाली छोड़ें)', 'Chave secreta do aplicativo (deixe vazio para manter a salva)', 'アプリのシークレット（空欄で保存済みを維持）', 'Секрет приложения (оставьте пустым, чтобы сохранить прежний)', '앱의 시크릿(비워 두면 저장된 값 유지)'),
  ('Address of the relay server', 'dict', 'wecom23', 'Adresse des Relay-Servers', 'रिले सर्वर का पता', 'Endereço do servidor de retransmissão', '中継サーバーのアドレス', 'Адрес промежуточного сервера', '중계 서버 주소'),
  ('Key of the relay server', 'dict', 'wecom23', 'Schlüssel des Relay-Servers', 'रिले सर्वर की कुंजी', 'Chave do servidor de retransmissão', '中継サーバーのキー', 'Ключ промежуточного сервера', '중계 서버 키'),
  ('Key of the relay server (leave empty to keep the saved one)', 'dict', 'wecom23', 'Schlüssel des Relay-Servers (leer lassen, um den gespeicherten zu behalten)', 'रिले सर्वर की कुंजी (सहेजी हुई रखने के लिए खाली छोड़ें)', 'Chave do servidor de retransmissão (deixe vazio para manter a salva)', '中継サーバーのキー（空欄で保存済みを維持）', 'Ключ промежуточного сервера (оставьте пустым, чтобы сохранить прежний)', '중계 서버 키(비워 두면 저장된 값 유지)'),
  ('Saved. WeCom is connected.', 'dict', 'wecom23', 'Gespeichert. WeCom ist verbunden.', 'सहेजा गया। WeCom जुड़ गया है।', 'Salvo. O WeCom está conectado.', '保存しました。WeComに接続されています。', 'Сохранено. WeCom подключён.', '저장되었습니다. WeCom이 연결되었습니다.'),
  ('Saved. Now paste the values below at WeCom.', 'dict', 'wecom23', 'Gespeichert. Fügen Sie jetzt die Werte unten bei WeCom ein.', 'सहेजा गया। अब नीचे के मान WeCom में पेस्ट करें।', 'Salvo. Agora cole os valores abaixo no WeCom.', '保存しました。次に下の値をWeComに貼り付けてください。', 'Сохранено. Теперь вставьте значения снизу в WeCom.', '저장되었습니다. 이제 아래 값을 WeCom에 붙여넣으세요.'),
  ('Accounts and organizations', 'dict', 'wecom23', 'Konten und Organisationen', 'खाते और संगठन', 'Contas e organizações', 'アカウントと組織', 'Аккаунты и организации', '계정 및 조직'),
  ('No account at WeCom yet', 'dict', 'wecom23', 'Noch kein Konto bei WeCom', 'WeCom पर अभी कोई खाता नहीं', 'Ainda não há conta no WeCom', 'WeComのアカウントはまだありません', 'В WeCom пока нет аккаунтов', '아직 WeCom 계정이 없습니다'),
  ('Account at WeCom', 'dict', 'wecom23', 'Konto bei WeCom', 'WeCom का खाता', 'Conta no WeCom', 'WeComのアカウント', 'Аккаунт в WeCom', 'WeCom 계정'),
  ('Organization of {a}', 'dict', 'wecom23', 'Organisation von {a}', '{a} का संगठन', 'Organização de {a}', '{a}の組織', 'Организация {a}', '{a}의 조직'),
  ('Not in use', 'dict', 'wecom23', 'Nicht in Gebrauch', 'उपयोग में नहीं', 'Não está em uso', '未使用', 'Не используется', '사용 안 함'),
  ('In use', 'dict', 'wecom23', 'In Gebrauch', 'उपयोग में', 'Em uso', '使用中', 'Используется', '사용 중'),
  ('The conversations cannot be read now', 'dict', 'wecom23', 'Die Unterhaltungen können gerade nicht gelesen werden', 'बातचीत अभी नहीं पढ़ी जा सकती', 'Não é possível ler as conversas agora', '現在、会話を読み込めません', 'Сейчас не удаётся прочитать беседы', '지금은 대화를 읽을 수 없습니다'),
  ('A file can have up to 16 MB', 'dict', 'wecom23', 'Eine Datei darf bis zu 16 MB haben', 'फ़ाइल 16 MB तक की हो सकती है', 'Um arquivo pode ter até 16 MB', 'ファイルは16 MBまでです', 'Размер файла до 16 МБ', '파일은 최대 16MB입니다'),
  ('Filed on the shipment', 'dict', 'wecom23', 'Bei der Sendung abgelegt', 'शिपमेंट में रखा गया', 'Arquivado no embarque', '出荷に保存しました', 'Сохранено в отправке', '선적에 보관했습니다'),
  ('New messages are no longer filed', 'dict', 'wecom23', 'Neue Nachrichten werden nicht mehr abgelegt', 'नए संदेश अब शिपमेंट में नहीं रखे जाते', 'As novas mensagens não são mais arquivadas', '新しいメッセージは今後保存されません', 'Новые сообщения больше не сохраняются в отправке', '새 메시지는 더 이상 보관되지 않습니다'),
  ('WeCom did not answer', 'dict', 'wecom23', 'WeCom hat nicht geantwortet', 'WeCom ने जवाब नहीं दिया', 'O WeCom não respondeu', 'WeComから応答がありません', 'WeCom не ответил', 'WeCom이 응답하지 않았습니다'),
  ('WeCom is not connected yet', 'dict', 'wecom23', 'WeCom ist noch nicht verbunden', 'WeCom अभी जुड़ा नहीं है', 'O WeCom ainda não está conectado', 'WeComはまだ接続されていません', 'WeCom ещё не подключён', 'WeCom이 아직 연결되지 않았습니다'),
  ('The relay server did not answer as expected. Check its address and key', 'dict', 'wecom23', 'Der Relay-Server hat nicht wie erwartet geantwortet. Prüfen Sie Adresse und Schlüssel', 'रिले सर्वर ने अपेक्षित जवाब नहीं दिया। उसका पता और कुंजी जाँचें', 'O servidor de retransmissão não respondeu como esperado. Verifique o endereço e a chave', '中継サーバーが想定どおりに応答しませんでした。アドレスとキーを確認してください', 'Промежуточный сервер ответил не так, как ожидалось. Проверьте его адрес и ключ', '중계 서버가 예상대로 응답하지 않았습니다. 주소와 키를 확인하세요'),
  ('The secret is wrong. Copy it again from the app in WeCom', 'dict', 'wecom23', 'Das Geheimnis ist falsch. Kopieren Sie es erneut aus der App bei WeCom', 'सीक्रेट गलत है। इसे WeCom के ऐप से फिर कॉपी करें', 'A chave secreta está errada. Copie-a novamente do aplicativo no WeCom', 'シークレットが正しくありません。WeComのアプリからもう一度コピーしてください', 'Секрет неверный. Скопируйте его снова из приложения в WeCom', '시크릿이 잘못되었습니다. WeCom의 앱에서 다시 복사하세요'),
  ('The corp id is wrong. Copy it again from My Company in WeCom', 'dict', 'wecom23', 'Die Corp-ID ist falsch. Kopieren Sie sie erneut aus My Company bei WeCom', 'corp id गलत है। इसे WeCom के My Company से फिर कॉपी करें', 'O corp id está errado. Copie-o novamente de My Company no WeCom', 'Corp IDが正しくありません。WeComのMy Companyからもう一度コピーしてください', 'Неверный corp id. Скопируйте его снова из My Company в WeCom', 'corp id가 잘못되었습니다. WeCom의 My Company에서 다시 복사하세요'),
  ('WeCom allows no more calls right now. Please try again later', 'dict', 'wecom23', 'WeCom erlaubt gerade keine weiteren Aufrufe. Bitte versuchen Sie es später erneut', 'WeCom अभी और कॉल की अनुमति नहीं देता। कृपया बाद में फिर कोशिश करें', 'O WeCom não permite mais chamadas agora. Tente novamente mais tarde', 'WeComは現在これ以上の呼び出しを許可していません。後でもう一度お試しください', 'WeCom сейчас не принимает больше запросов. Повторите попытку позже', 'WeCom이 지금은 더 이상의 호출을 허용하지 않습니다. 나중에 다시 시도하세요'),
  ('The app may not use WeChat Customer Service yet. Allow it under WeChat Customer Service, API', 'dict', 'wecom23', 'Die App darf WeChat Customer Service noch nicht nutzen. Erlauben Sie es unter WeChat Customer Service, API', 'ऐप को अभी WeChat Customer Service की अनुमति नहीं है। WeChat Customer Service, API में अनुमति दें', 'O aplicativo ainda não pode usar o WeChat Customer Service. Permita em WeChat Customer Service, API', 'アプリはまだWeChat Customer Serviceを使えません。WeChat Customer ServiceのAPIで許可してください', 'Приложению ещё не разрешено использовать WeChat Customer Service. Разрешите это в разделе WeChat Customer Service, API', '앱이 아직 WeChat Customer Service를 사용할 수 없습니다. WeChat Customer Service의 API에서 허용하세요'),
  ('WeCom does not accept calls from this server yet. Add the IP address of the relay server to the trusted IPs of the app', 'dict', 'wecom23', 'WeCom nimmt von diesem Server noch keine Aufrufe an. Fügen Sie die IP-Adresse des Relay-Servers zu den vertrauenswürdigen IPs der App hinzu', 'WeCom अभी इस सर्वर से कॉल स्वीकार नहीं करता। रिले सर्वर का IP पता ऐप के विश्वसनीय IP में जोड़ें', 'O WeCom ainda não aceita chamadas deste servidor. Adicione o endereço IP do servidor de retransmissão aos IPs confiáveis do aplicativo', 'WeComはまだこのサーバーからの呼び出しを受け付けていません。中継サーバーのIPアドレスをアプリの信頼済みIPに追加してください', 'WeCom ещё не принимает запросы с этого сервера. Добавьте IP-адрес промежуточного сервера в доверенные IP приложения', 'WeCom이 아직 이 서버의 호출을 받지 않습니다. 중계 서버의 IP 주소를 앱의 신뢰할 수 있는 IP에 추가하세요'),
  ('WeChat takes no answer in this conversation now. A colleague may have taken it over in the WeCom app', 'dict', 'wecom23', 'WeChat nimmt in dieser Unterhaltung gerade keine Antwort an. Vielleicht hat sie ein Kollege in der WeCom-App übernommen', 'WeChat अभी इस बातचीत में जवाब नहीं लेता। शायद किसी सहकर्मी ने इसे WeCom ऐप में संभाल लिया है', 'O WeChat não aceita resposta nesta conversa agora. Um colega pode tê-la assumido no aplicativo WeCom', 'WeChatは現在この会話への返信を受け付けません。同僚がWeComアプリで引き継いだ可能性があります', 'WeChat сейчас не принимает ответ в этой беседе. Возможно, её взял коллега в приложении WeCom', 'WeChat이 지금은 이 대화에서 답변을 받지 않습니다. 동료가 WeCom 앱에서 넘겨받았을 수 있습니다'),
  ('The conversation was closed in WeCom', 'dict', 'wecom23', 'Die Unterhaltung wurde in WeCom geschlossen', 'बातचीत WeCom में बंद कर दी गई', 'A conversa foi encerrada no WeCom', '会話はWeComで終了しました', 'Беседа закрыта в WeCom', '대화가 WeCom에서 종료되었습니다'),
  ('WeCom has not verified the organization of the account yet', 'dict', 'wecom23', 'WeCom hat die Organisation des Kontos noch nicht verifiziert', 'WeCom ने अभी खाते के संगठन का सत्यापन नहीं किया है', 'O WeCom ainda não verificou a organização da conta', 'WeComはまだこのアカウントの組織を認証していません', 'WeCom ещё не подтвердил организацию аккаунта', 'WeCom이 아직 계정의 조직을 인증하지 않았습니다'),
  ('The person does not accept messages from this account', 'dict', 'wecom23', 'Die Person nimmt keine Nachrichten von diesem Konto an', 'व्यक्ति इस खाते से संदेश स्वीकार नहीं करता', 'A pessoa não aceita mensagens desta conta', '相手はこのアカウントからのメッセージを受け付けていません', 'Человек не принимает сообщения от этого аккаунта', '상대방이 이 계정의 메시지를 받지 않습니다'),
  ('Nobody of the account has signed in to the WeCom app yet', 'dict', 'wecom23', 'Niemand vom Konto hat sich bisher in der WeCom-App angemeldet', 'खाते के किसी व्यक्ति ने अभी WeCom ऐप में साइन इन नहीं किया है', 'Ninguém da conta entrou ainda no aplicativo WeCom', 'このアカウントの誰もまだWeComアプリにサインインしていません', 'Никто из аккаунта ещё не входил в приложение WeCom', '계정의 누구도 아직 WeCom 앱에 로그인하지 않았습니다'),
  ('WeChat did not deliver this message', 'dict', 'wecom23', 'WeChat hat diese Nachricht nicht zugestellt', 'WeChat ने यह संदेश नहीं पहुँचाया', 'O WeChat não entregou esta mensagem', 'WeChatはこのメッセージを配信しませんでした', 'WeChat не доставил это сообщение', 'WeChat이 이 메시지를 전달하지 못했습니다'),
  ('The file was not found. Please add it again', 'dict', 'wecom23', 'Die Datei wurde nicht gefunden. Bitte fügen Sie sie erneut hinzu', 'फ़ाइल नहीं मिली। कृपया इसे फिर से जोड़ें', 'O arquivo não foi encontrado. Adicione-o novamente', 'ファイルが見つかりません。もう一度追加してください', 'Файл не найден. Добавьте его снова', '파일을 찾을 수 없습니다. 다시 추가하세요'),
  ('Only the Portal Super Admin can change the WeCom connection', 'dict', 'wecom23', 'Nur der Portal-Super-Admin kann die WeCom-Verbindung ändern', 'केवल पोर्टल सुपर एडमिन WeCom कनेक्शन बदल सकते हैं', 'Somente o superadministrador do portal pode alterar a conexão do WeCom', 'WeCom接続を変更できるのはポータルのスーパー管理者だけです', 'Изменить подключение WeCom может только суперадминистратор портала', '포털 최고 관리자만 WeCom 연결을 변경할 수 있습니다'),
  ('The relay address starts with https:// and has a public name', 'dict', 'wecom23', 'Die Relay-Adresse beginnt mit https:// und hat einen öffentlichen Namen', 'रिले का पता https:// से शुरू होता है और उसका सार्वजनिक नाम होता है', 'O endereço de retransmissão começa com https:// e tem um nome público', '中継アドレスはhttps://で始まる公開された名前です', 'Адрес промежуточного сервера начинается с https:// и имеет публичное имя', '중계 주소는 https://로 시작하는 공개된 이름이어야 합니다'),
  ('This account was not found at WeCom', 'dict', 'wecom23', 'Dieses Konto wurde bei WeCom nicht gefunden', 'यह खाता WeCom पर नहीं मिला', 'Esta conta não foi encontrada no WeCom', 'このアカウントはWeComで見つかりません', 'Этот аккаунт не найден в WeCom', 'WeCom에서 이 계정을 찾을 수 없습니다'),
  ('The corp id starts with ww', 'dict', 'wecom23', 'Die Corp-ID beginnt mit ww', 'corp id ww से शुरू होता है', 'O corp id começa com ww', 'Corp IDはwwで始まります', 'Corp id начинается с ww', 'corp id는 ww로 시작합니다'),
  ('Enter the key of the relay server', 'dict', 'wecom23', 'Geben Sie den Schlüssel des Relay-Servers ein', 'रिले सर्वर की कुंजी भरें', 'Digite a chave do servidor de retransmissão', '中継サーバーのキーを入力してください', 'Введите ключ промежуточного сервера', '중계 서버 키를 입력하세요'),
  ('This organization already has a WeCom account', 'dict', 'wecom23', 'Diese Organisation hat bereits ein WeCom-Konto', 'इस संगठन का पहले से एक WeCom खाता है', 'Esta organização já tem uma conta do WeCom', 'この組織にはすでにWeComアカウントがあります', 'У этой организации уже есть аккаунт WeCom', '이 조직에는 이미 WeCom 계정이 있습니다'),
  ('Only a manager of the organization can answer', 'dict', 'wecom23', 'Nur ein Manager der Organisation kann antworten', 'केवल संगठन का प्रबंधक जवाब दे सकता है', 'Somente um gerente da organização pode responder', '返信できるのは組織のマネージャーだけです', 'Отвечать может только менеджер организации', '조직의 관리자만 답변할 수 있습니다'),
  ('WeCom is switched off for this organization', 'dict', 'wecom23', 'WeCom ist für diese Organisation ausgeschaltet', 'इस संगठन के लिए WeCom बंद है', 'O WeCom está desativado para esta organização', 'この組織ではWeComがオフになっています', 'WeCom отключён для этой организации', '이 조직에서는 WeCom이 꺼져 있습니다'),
  ('This WeCom account no longer belongs to the organization', 'dict', 'wecom23', 'Dieses WeCom-Konto gehört nicht mehr zur Organisation', 'यह WeCom खाता अब संगठन का नहीं है', 'Esta conta do WeCom não pertence mais à organização', 'このWeComアカウントはもう組織のものではありません', 'Этот аккаунт WeCom больше не принадлежит организации', '이 WeCom 계정은 더 이상 조직에 속하지 않습니다'),
  ('Write a message or choose a file', 'dict', 'wecom23', 'Schreiben Sie eine Nachricht oder wählen Sie eine Datei', 'संदेश लिखें या फ़ाइल चुनें', 'Escreva uma mensagem ou escolha um arquivo', 'メッセージを書くかファイルを選択してください', 'Напишите сообщение или выберите файл', '메시지를 쓰거나 파일을 선택하세요'),
  ('This file cannot be sent', 'dict', 'wecom23', 'Diese Datei kann nicht gesendet werden', 'यह फ़ाइल नहीं भेजी जा सकती', 'Este arquivo não pode ser enviado', 'このファイルは送信できません', 'Этот файл нельзя отправить', '이 파일은 보낼 수 없습니다'),
  ('More than 48 hours have passed. The person has to write again first', 'dict', 'wecom23', 'Mehr als 48 Stunden sind vergangen. Die Person muss zuerst wieder schreiben', '48 घंटे से अधिक बीत चुके हैं। पहले व्यक्ति को फिर से लिखना होगा', 'Passaram-se mais de 48 horas. A pessoa precisa escrever de novo primeiro', '48時間以上経過しました。先に相手からもう一度メッセージが必要です', 'Прошло более 48 часов. Сначала человек должен написать снова', '48시간이 넘었습니다. 상대방이 먼저 다시 메시지를 보내야 합니다'),
  ('Only a manager of the organization can change this', 'dict', 'wecom23', 'Nur ein Manager der Organisation kann das ändern', 'इसे केवल संगठन का प्रबंधक बदल सकता है', 'Somente um gerente da organização pode alterar isto', '変更できるのは組織のマネージャーだけです', 'Изменить это может только менеджер организации', '조직의 관리자만 변경할 수 있습니다'),
  ('This contact was not found', 'dict', 'wecom23', 'Dieser Kontakt wurde nicht gefunden', 'यह संपर्क नहीं मिला', 'Este contato não foi encontrado', 'この連絡先は見つかりません', 'Этот контакт не найден', '이 담당자를 찾을 수 없습니다'),
  ('No shipment has this reference', 'dict', 'wecom23', 'Keine Sendung hat diese Referenz', 'इस संदर्भ का कोई शिपमेंट नहीं है', 'Nenhum embarque tem esta referência', 'この番号の出荷はありません', 'Отправки с таким номером нет', '이 번호의 선적이 없습니다')
) v (en, kind, source, de, hi, pt, ja, ru, ko)
on conflict do nothing;
select public.fn_app_change_note('WeCom', 'New page WECOM at /wecom, in the menu group MAIL BOX: people in WeChat write to an organization, its managers read and answer there (5 answers within 48 hours after each message, a limit of WeChat), send files, name the person and file the conversation on a shipment. The shipment page shows these messages in a card WECOM. New page WECOM SETUP at /wecom-setup, for the Portal Super Admin and Portal Admins only: it connects the one ByKonsol app at WeCom and gives each organization its customer service account. Settings, MAIL has a new switch WeCom. New tables public.wecom_accounts and public.wecom_contacts; the messages are in public.wa_messages (channel wecom).');
