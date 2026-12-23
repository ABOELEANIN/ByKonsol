-- AI agents: an e-mail or a call to another app needs the answer of a person first, unless a portal admin switched that off
-- for the tool ("approval": false in the settings of the box). And an agent writes only to addresses or domains on the list
-- of its organization. Both are checked here, so the app cannot go around them.
-- What an agent sends is written to the history of the run (public.workflow_events) in the same moment, so nothing that left is
-- missing when the answer of the AI is cut off, and a run that is repeated does not send the same e-mail again.
-- Undo: put public.fn_flow_ai_tool and public.fn_flow_ai_decide back as they are in baseline.sql, then drop the three new
-- functions and the tables public.workflow_ai_recipients and public.workflow_ai_actions.
set local lock_timeout = '3s';

create table public.workflow_ai_recipients (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  pattern text not null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  constraint workflow_ai_recipients_once unique (tenant_id, pattern),
  constraint workflow_ai_recipients_pattern check (length(pattern) <= 254
    and pattern ~ '^([a-z0-9._%+-]+@)?[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$')
);
comment on table public.workflow_ai_recipients is
  'Who the AI agents of an organization may e-mail: one address or one domain (without its subdomains) per row, in small letters. No row: nobody';
alter table public.workflow_ai_recipients enable row level security;
revoke all on public.workflow_ai_recipients from public, anon, authenticated;
grant select, insert, delete on public.workflow_ai_recipients to authenticated;
grant all on public.workflow_ai_recipients to service_role;
create policy "ai recipients read" on public.workflow_ai_recipients for select to authenticated using (
  tenant_id = (select public.current_tenant_id()) or (select public.is_platform_admin())
  or tenant_id = any (coalesce((select public.fn_director_companies()), '{}'::uuid[])));
create policy "ai recipients add" on public.workflow_ai_recipients for insert to authenticated with check (public.can_manage_templates(tenant_id));
create policy "ai recipients remove" on public.workflow_ai_recipients for delete to authenticated using (public.can_manage_templates(tenant_id));
select audit.fn_attach('public.workflow_ai_recipients');

-- May an agent of this organization write to this address? One plain address only: no list, no "Name <address>".
create function public.fn_ai_recipient_ok(p_tenant uuid, p_to text) returns boolean
 language sql stable security definer set search_path to 'public', 'pg_temp'
as $function$
  select coalesce(lower(btrim(p_to)) ~ '^[a-z0-9._%+-]+@[a-z0-9.-]+$', false)
    and exists (select 1 from public.workflow_ai_recipients r
      where r.tenant_id = p_tenant and r.pattern in (lower(btrim(p_to)), split_part(lower(btrim(p_to)), '@', 2)))
$function$;

-- Why the agent may not use this tool now, or null. p_name is the name the AI uses: send_email or call_<name>.
create function public.fn_flow_ai_refusal(p_ship uuid, p_node uuid, p_name text, p_input jsonb) returns text
 language plpgsql stable security definer set search_path to 'public', 'pg_temp'
as $function$
declare cfg jsonb; f public.shipment_flow; ask jsonb;
begin
  select t into cfg from public.workflow_nodes n,
      jsonb_array_elements(case when jsonb_typeof(n.config->'tools') = 'array' then n.config->'tools' else '[]' end) with ordinality x (t, o)
    where n.id = p_node and n.kind = 'AI_AGENT' and p_name = case t->>'type' when 'email' then 'send_email'
      when 'webhook' then 'call_' || left(regexp_replace(lower(coalesce(nullif(t->>'name', ''), 'tool')), '[^a-z0-9]+', '_', 'g'), 40) end
    order by o limit 1;
  if cfg is null then return 'This AI box does not have this tool'; end if;
  if (select is_test from public.shipments where id = p_ship) or cfg->'approval' = 'false'::jsonb then return null; end if;
  select * into f from public.shipment_flow where shipment_id = p_ship and node_id = p_node;
  ask := f.data->'pending';
  -- the answer of the person counts for exactly this action, once
  if f.data->'decision'->'approve' = 'true'::jsonb and not f.data->'decision' ? 'used'
    and ask->>'name' = p_name and coalesce(ask->'input', '{}') = coalesce(p_input, '{}') then return null; end if;
  return 'A person has to allow this action first';
end $function$;

revoke all on function public.fn_ai_recipient_ok(uuid, text), public.fn_flow_ai_refusal(uuid, uuid, text, jsonb) from public, anon, authenticated;

create table public.workflow_ai_actions (
  shipment_id uuid not null references public.shipments (id) on delete cascade,
  node_id uuid not null references public.workflow_nodes (id) on delete cascade,
  tool text not null,
  target text not null,
  nth integer not null,
  runs text[] not null,
  content_md5 text not null,
  sent_at timestamptz not null default now(),
  primary key (shipment_id, node_id, tool, target, nth)
);
create index workflow_ai_actions_node on public.workflow_ai_actions (node_id);
comment on table public.workflow_ai_actions is
  'What the AI agent of a box sent to whom: the first, second ... e-mail or message to a recipient, and which runs of the box asked for it. Server only';
alter table public.workflow_ai_actions enable row level security;
revoke all on public.workflow_ai_actions from public, anon, authenticated;
grant all on public.workflow_ai_actions to service_role;

-- True when this is to be sent now. The first message of a repeated run to a recipient is the first message of the earlier
-- run, whatever words the AI chose this time; the same words are never sent twice. The caller holds the row of the box.
create function public.fn_flow_ai_once(p_ship uuid, p_node uuid, p_tool text, p_target text, p_run text, p_content text) returns boolean
 language plpgsql security definer set search_path to 'public', 'pg_temp'
as $function$
declare r text := coalesce(p_run, 'unknown'); n integer;
begin
  select count(*) + 1 into n from public.workflow_ai_actions
    where shipment_id = p_ship and node_id = p_node and tool = p_tool and target = p_target and r = any (runs);
  if exists (select 1 from public.workflow_ai_actions where shipment_id = p_ship and node_id = p_node and tool = p_tool
    and target = p_target and content_md5 = md5(p_content) and nth <> n) then return false; end if;
  update public.workflow_ai_actions set runs = runs || r
    where shipment_id = p_ship and node_id = p_node and tool = p_tool and target = p_target and nth = n;
  if found then return false; end if;
  insert into public.workflow_ai_actions (shipment_id, node_id, tool, target, nth, runs, content_md5)
    values (p_ship, p_node, p_tool, p_target, n, array[r], md5(p_content));
  return true;
end $function$;
revoke all on function public.fn_flow_ai_once(uuid, uuid, text, text, text, text) from public, anon, authenticated;

create or replace function public.fn_flow_ai_tool(p_secret text, p_ship uuid, p_node uuid, p_tool text, p_args jsonb)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare sec text; sh public.shipments; res jsonb; k text; frm text; rid bigint; q text; why text; run text := p_args->>'_run'; args jsonb := p_args - '_run';
begin
  select decrypted_secret into sec from vault.decrypted_secrets where name = 'flow_ai_secret';
  if sec is null or p_secret is distinct from sec then raise exception 'Not allowed'; end if;
  select * into sh from public.shipments where id = p_ship;
  if p_tool in ('notify', 'send_email', 'webhook_start') then
    -- one action at a time, and none after the box was finished, stopped or answered elsewhere
    perform 1 from public.shipment_flow where shipment_id = p_ship and node_id = p_node and status = 'ACTIVE' for update;
    if not found then return jsonb_build_object('error', 'Not done: this step of the process is already over'); end if;
  end if;
  if p_tool = 'lookup_shipment' then
    select jsonb_build_object('reference', s.reference, 'status', s.status, 'workflow_status', s.flow_status, 'started', s.started_at, 'completed', s.completed_at,
      'starting_data', s.trigger_payload, 'results', s.flow_vars,
      'steps', (select coalesce(jsonb_agg(jsonb_build_object('step', st.name, 'status', ss.status, 'due', ss.due_at)), '[]'::jsonb)
                from public.shipment_steps ss join public.steps st on st.id = ss.step_id where ss.shipment_id = s.id and ss.status::text <> 'BLOCKED'))
    into res from public.shipments s where s.tenant_id = sh.tenant_id and not s.is_test and upper(s.reference) = upper(coalesce(p_args->>'reference', '')) limit 1;
    return coalesce(res, jsonb_build_object('found', false));
  elsif p_tool = 'search_knowledge' then
    q := lower(coalesce(p_args->>'query', ''));
    select coalesce(jsonb_agg(jsonb_build_object('title', title, 'text', left(content, 3000))), '[]'::jsonb) into res
    from (select title, content from public.workflow_knowledge where tenant_id = sh.tenant_id
          and exists (select 1 from regexp_split_to_table(q, '\s+') w where length(w) > 2 and position(w in lower(title || ' ' || content)) > 0) limit 5) d;
    return jsonb_build_object('results', res);
  elsif p_tool = 'notify' then
    if sh.is_test then return jsonb_build_object('dry_run', true, 'note', 'Test run: nobody was notified'); end if;
    if not public.fn_flow_ai_once(p_ship, p_node, 'notify', coalesce(args->>'department_ids', ''), run, coalesce(args->>'message', '')) then
      perform public.fn_flow_log(p_ship, p_node, 'AI_REPEAT_STOPPED', jsonb_build_object('note', 'Message to the team'));
      return jsonb_build_object('sent', true, 'note', 'This message was sent before, it is not sent again'); end if;
    insert into public.workflow_notifications(tenant_id, shipment_id, node_id, title, message, department_ids)
    values (sh.tenant_id, p_ship, p_node, coalesce(p_args->>'title', 'Message from the AI assistant'), coalesce(p_args->>'message', ''),
      coalesce((select array_agg(y::uuid) from jsonb_array_elements_text(coalesce(p_args->'department_ids', '[]'::jsonb)) y), '{}'));
    perform public.fn_flow_log(p_ship, p_node, 'AI_MESSAGE_SENT', jsonb_build_object('note', left(coalesce(args->>'message', ''), 300)));
    return jsonb_build_object('sent', true);
  elsif p_tool in ('send_email', 'check_email') then
    if not public.fn_ai_recipient_ok(sh.tenant_id, args->>'to') then
      perform public.fn_flow_log(p_ship, p_node, 'AI_EMAIL_REFUSED', jsonb_build_object('note', left(coalesce(args->>'to', '?'), 300)));
      return jsonb_build_object('error', 'Not sent: this address is not on the list of people that the AI may email. A portal admin can add it under AI SETTINGS.'); end if;
    if p_tool = 'check_email' then return jsonb_build_object('ok', true); end if;
    why := public.fn_flow_ai_refusal(p_ship, p_node, p_tool, args);
    if why is not null then return jsonb_build_object('error', why); end if;
    if sh.is_test then return jsonb_build_object('dry_run', true, 'note', 'Test run: the email was not sent'); end if;
    update public.shipment_flow set data = jsonb_set(data, '{decision,used}', 'true')
      where shipment_id = p_ship and node_id = p_node and data ? 'decision';
    if not public.fn_flow_ai_once(p_ship, p_node, 'send_email', lower(btrim(args->>'to')), run, coalesce(args->>'subject', '') || E'\n' || coalesce(args->>'body', '')) then
      perform public.fn_flow_log(p_ship, p_node, 'AI_REPEAT_STOPPED', jsonb_build_object('note', 'Email to ' || btrim(args->>'to')));
      return jsonb_build_object('sent', true, 'note', 'This email was sent before, it is not sent again'); end if;
    select decrypted_secret into k from vault.decrypted_secrets where name = 'resend_api_key';
    select coalesce(email_from, 'ByKonsol <onboarding@resend.dev>') into frm from public.workflow_settings where id = 1;
    if k is null then
      insert into public.workflow_notifications(tenant_id, shipment_id, node_id, title, message)
      values (sh.tenant_id, p_ship, p_node, coalesce(args->>'subject', 'Email from the AI assistant'), 'To ' || coalesce(args->>'to', '?') || E'\n\n' || coalesce(args->>'body', ''));
      perform public.fn_flow_log(p_ship, p_node, 'AI_EMAIL_IN_APP', jsonb_build_object('note', btrim(args->>'to') || ': ' || left(coalesce(args->>'subject', ''), 200)));
      return jsonb_build_object('sent', 'in-app', 'note', 'No mail service connected, delivered as an in-app notification');
    end if;
    select net.http_post(url := 'https://api.resend.com/emails',
      body := jsonb_build_object('from', frm, 'to', jsonb_build_array(btrim(args->>'to')), 'subject', coalesce(args->>'subject', ''), 'text', coalesce(args->>'body', '')),
      headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || k), timeout_milliseconds := 15000) into rid;
    perform public.fn_flow_log(p_ship, p_node, 'AI_EMAIL_SENT', jsonb_build_object('note', btrim(args->>'to') || ': ' || left(coalesce(args->>'subject', ''), 200), 'request', rid));
    return jsonb_build_object('sent', true);
  elsif p_tool = 'webhook_start' then
    -- the app calls another app itself: it asks here first, and what it does is written down before it does it
    why := public.fn_flow_ai_refusal(p_ship, p_node, args->>'name', args->'input');
    if why is not null then return jsonb_build_object('error', why); end if;
    update public.shipment_flow set data = jsonb_set(data, '{decision,used}', 'true')
      where shipment_id = p_ship and node_id = p_node and data ? 'decision';
    perform public.fn_flow_log(p_ship, p_node, 'AI_CALL_SENT', jsonb_build_object('note', left(concat_ws(' · ', args->>'name', args->>'host'), 300)));
    return jsonb_build_object('ok', true);
  elsif p_tool = 'webhook_done' then
    perform public.fn_flow_log(p_ship, p_node, 'AI_CALL_DONE', jsonb_build_object('note', left(concat_ws(' · ', args->>'name', args->>'answer'), 300)));
    return jsonb_build_object('ok', true);
  end if;
  return jsonb_build_object('error', 'Unknown tool ' || p_tool);
end $function$;

-- The Logistics Managers of the organization are asked, so they can answer too (before: portal admins only). Two answers at
-- the same moment: the first one counts.
CREATE OR REPLACE FUNCTION public.fn_flow_ai_decide(p_ship uuid, p_node uuid, p_approve boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare sh public.shipments; f public.shipment_flow; app text; sec text; rid bigint;
begin
  select * into sh from public.shipments where id = p_ship;
  if not (public.can_manage_templates(sh.tenant_id)
    or coalesce(public.me_role() = 'logistics_manager' and sh.tenant_id = public.current_tenant_id(), false)) then raise exception 'Only a logistics manager can answer the AI'; end if;
  select * into f from public.shipment_flow where shipment_id = p_ship and node_id = p_node for update;
  if f.status <> 'WAITING' or f.data->'pending' is null then raise exception 'The AI is not waiting for an answer here'; end if;
  update public.shipment_flow set status = 'ACTIVE', updated_at = now(),
    data = data || jsonb_build_object('decision', jsonb_build_object('approve', p_approve, 'by', (select full_name from public.users where id = auth.uid()), 'at', now()))
  where shipment_id = p_ship and node_id = p_node;
  perform public.fn_flow_log(p_ship, p_node, case when p_approve then 'AI_PERMISSION_GIVEN' else 'AI_PERMISSION_REFUSED' end);
  select app_url into app from public.workflow_settings where id = 1;
  select decrypted_secret into sec from vault.decrypted_secrets where name = 'flow_ai_secret';
  select net.http_post(url := rtrim(app, '/') || '/api/flow/ai', body := jsonb_build_object('ship', p_ship, 'node', p_node, 'resume', true),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-flow-secret', sec), timeout_milliseconds := 60000) into rid;
  update public.shipment_flow set request_id = rid where shipment_id = p_ship and node_id = p_node;
end $function$;

-- New texts, in all 12 app languages
insert into public.name_translations (en, ar, tr, fr, es, zh_cn, de, hi, pt, ja, ru, ko, source, kind, reviewed) values
  ('Goes only to the addresses and domains that are allowed under AI SETTINGS.', 'يُرسل فقط إلى العناوين والنطاقات المسموح بها في إعدادات الذكاء الاصطناعي.', 'Yalnızca YAPAY ZEKÂ AYARLARI altında izin verilen adreslere ve alan adlarına gider.', 'Envoyé uniquement aux adresses et domaines autorisés dans les PARAMÈTRES IA.', 'Se envía solo a las direcciones y los dominios permitidos en AJUSTES DE IA.', '仅发送到“AI 设置”中允许的地址和域名。', 'Geht nur an die Adressen und Domains, die in den KI-EINSTELLUNGEN erlaubt sind.', 'केवल AI सेटिंग्स में अनुमत पतों और डोमेन पर जाता है।', 'Vai apenas para os endereços e domínios permitidos nas DEFINIÇÕES DE IA.', 'AI 設定で許可されたアドレスとドメインにのみ送信されます。', 'Отправляется только на адреса и домены, разрешённые в НАСТРОЙКАХ ИИ.', 'AI 설정에서 허용된 주소와 도메인으로만 발송됩니다.', 'ai_recipients', 'dict', false),
  ('Emails and calls to other apps ask a person first, unless you untick it: the run pauses and a logistics manager allows or refuses that exact action.', 'رسائل البريد والاتصالات بالتطبيقات الأخرى تسأل شخصًا أولًا ما لم تُلغِ التحديد: يتوقف التشغيل مؤقتًا ويسمح مدير اللوجستيات بهذا الإجراء تحديدًا أو يرفضه.', 'E-postalar ve diğer uygulamalara yapılan çağrılar, işareti kaldırmadığınız sürece önce bir kişiye sorar: çalışma duraklar ve bir lojistik müdürü tam olarak bu işleme izin verir veya reddeder.', 'Les e-mails et les appels à d’autres applications demandent d’abord l’accord d’une personne, sauf si vous décochez la case : l’exécution s’arrête et un responsable logistique autorise ou refuse précisément cette action.', 'Los correos y las llamadas a otras aplicaciones preguntan primero a una persona, salvo que lo desmarque: la ejecución se detiene y un jefe de logística permite o rechaza esa acción concreta.', '除非取消勾选，否则发送邮件和调用其他应用前会先询问人员：运行会暂停，由物流经理允许或拒绝该具体操作。', 'E-Mails und Aufrufe anderer Apps fragen zuerst eine Person, außer Sie entfernen das Häkchen: Der Ablauf hält an, und ein Logistikleiter erlaubt oder verweigert genau diese Aktion.', 'ईमेल और दूसरे ऐप को कॉल पहले किसी व्यक्ति से पूछते हैं, जब तक आप निशान न हटाएँ: प्रक्रिया रुकती है और लॉजिस्टिक्स मैनेजर उसी कार्रवाई को अनुमति देता है या मना करता है।', 'Os e-mails e as chamadas a outras aplicações perguntam primeiro a uma pessoa, a menos que desmarque a opção: a execução para e um gestor de logística permite ou recusa essa ação exata.', 'チェックを外さない限り、メール送信と他アプリの呼び出しは先に担当者に確認します。実行は一時停止し、物流マネージャーがその操作を許可または拒否します。', 'Письма и обращения к другим приложениям сначала требуют согласия человека, если вы не снимете флажок: выполнение приостанавливается, и менеджер по логистике разрешает или запрещает именно это действие.', '선택을 해제하지 않는 한 이메일과 다른 앱 호출은 먼저 사람에게 묻습니다. 실행이 일시 중지되고 물류 관리자가 해당 작업을 허용하거나 거부합니다.', 'ai_recipients', 'dict', false),
  ('Enter one email address or one domain, e.g. customer.com', 'أدخل عنوان بريد إلكتروني واحدًا أو نطاقًا واحدًا، مثل customer.com', 'Bir e-posta adresi veya bir alan adı girin, ör. customer.com', 'Saisissez une adresse e-mail ou un domaine, p. ex. customer.com', 'Introduzca una dirección de correo o un dominio, p. ej. customer.com', '请输入一个邮箱地址或一个域名，例如 customer.com', 'Geben Sie eine E-Mail-Adresse oder eine Domain ein, z. B. customer.com', 'एक ईमेल पता या एक डोमेन लिखें, जैसे customer.com', 'Introduza um endereço de e-mail ou um domínio, p. ex. customer.com', 'メールアドレスまたはドメインを1つ入力してください（例: customer.com）', 'Введите один адрес e-mail или один домен, например customer.com', '이메일 주소 하나 또는 도메인 하나를 입력하세요. 예: customer.com', 'ai_recipients', 'dict', false),
  ('WHO THE AI MAY EMAIL', 'من يمكن للذكاء الاصطناعي مراسلته', 'YAPAY ZEKÂ KİME E-POSTA GÖNDEREBİLİR', 'À QUI L’IA PEUT ÉCRIRE', 'A QUIÉN PUEDE ESCRIBIR LA IA', 'AI 可以向谁发送邮件', 'WEM DIE KI E-MAILS SENDEN DARF', 'AI किसे ईमेल भेज सकता है', 'A QUEM A IA PODE ENVIAR E-MAILS', 'AI がメールを送れる相手', 'КОМУ ИИ МОЖЕТ ПИСАТЬ', 'AI가 이메일을 보낼 수 있는 대상', 'ai_recipients', 'dict', false),
  ('Nobody yet. The AI agents of this organization send no emails until you add an address or a domain.', 'لا أحد بعد. لن يرسل وكلاء الذكاء الاصطناعي في هذه المؤسسة أي بريد حتى تضيف عنوانًا أو نطاقًا.', 'Henüz kimse yok. Siz bir adres veya alan adı ekleyene kadar bu kuruluşun yapay zekâ ajanları e-posta göndermez.', 'Personne pour l’instant. Les agents IA de cette organisation n’envoient aucun e-mail tant que vous n’ajoutez pas une adresse ou un domaine.', 'Nadie todavía. Los agentes de IA de esta organización no envían correos hasta que añada una dirección o un dominio.', '尚无。在您添加地址或域名之前，该组织的 AI 代理不会发送任何邮件。', 'Noch niemand. Die KI-Agenten dieser Organisation senden keine E-Mails, bis Sie eine Adresse oder Domain hinzufügen.', 'अभी कोई नहीं। जब तक आप कोई पता या डोमेन नहीं जोड़ते, इस संगठन के AI एजेंट ईमेल नहीं भेजेंगे।', 'Ainda ninguém. Os agentes de IA desta organização não enviam e-mails até adicionar um endereço ou um domínio.', 'まだいません。アドレスまたはドメインを追加するまで、この組織の AI エージェントはメールを送信しません。', 'Пока никому. ИИ-агенты этой организации не отправляют писем, пока вы не добавите адрес или домен.', '아직 없습니다. 주소나 도메인을 추가할 때까지 이 조직의 AI 에이전트는 이메일을 보내지 않습니다.', 'ai_recipients', 'dict', false),
  ('name@customer.com or customer.com', 'name@customer.com أو customer.com', 'name@customer.com veya customer.com', 'name@customer.com ou customer.com', 'name@customer.com o customer.com', 'name@customer.com 或 customer.com', 'name@customer.com oder customer.com', 'name@customer.com या customer.com', 'name@customer.com ou customer.com', 'name@customer.com または customer.com', 'name@customer.com или customer.com', 'name@customer.com 또는 customer.com', 'ai_recipients', 'dict', false),
  ('AI sent an email', 'أرسل الذكاء الاصطناعي بريدًا إلكترونيًا', 'Yapay zekâ e-posta gönderdi', 'L’IA a envoyé un e-mail', 'La IA envió un correo', 'AI 发送了邮件', 'KI hat eine E-Mail gesendet', 'AI ने ईमेल भेजा', 'A IA enviou um e-mail', 'AI がメールを送信しました', 'ИИ отправил письмо', 'AI가 이메일을 보냈습니다', 'ai_agent_log', 'dict', false),
  ('AI email delivered in-app', 'تم تسليم بريد الذكاء الاصطناعي داخل التطبيق', 'Yapay zekâ e-postası uygulama içinde iletildi', 'E-mail de l’IA remis dans l’application', 'Correo de la IA entregado en la aplicación', 'AI 邮件已在应用内送达', 'KI-E-Mail in der App zugestellt', 'AI ईमेल ऐप के भीतर पहुँचाया गया', 'E-mail da IA entregue na aplicação', 'AI のメールをアプリ内で届けました', 'Письмо ИИ доставлено в приложении', 'AI 이메일이 앱 안에서 전달되었습니다', 'ai_agent_log', 'dict', false),
  ('AI email not allowed', 'بريد الذكاء الاصطناعي غير مسموح به', 'Yapay zekâ e-postasına izin verilmedi', 'E-mail de l’IA non autorisé', 'Correo de la IA no permitido', 'AI 邮件不被允许', 'KI-E-Mail nicht erlaubt', 'AI ईमेल की अनुमति नहीं', 'E-mail da IA não permitido', 'AI のメールは許可されていません', 'Письмо ИИ не разрешено', 'AI 이메일이 허용되지 않음', 'ai_agent_log', 'dict', false),
  ('AI messaged a team', 'راسل الذكاء الاصطناعي فريقًا', 'Yapay zekâ bir ekibe mesaj gönderdi', 'L’IA a écrit à une équipe', 'La IA envió un mensaje a un equipo', 'AI 向团队发送了消息', 'KI hat einem Team geschrieben', 'AI ने टीम को संदेश भेजा', 'A IA enviou uma mensagem a uma equipa', 'AI がチームに連絡しました', 'ИИ написал команде', 'AI가 팀에 메시지를 보냈습니다', 'ai_agent_log', 'dict', false),
  ('AI called another app', 'اتصل الذكاء الاصطناعي بتطبيق آخر', 'Yapay zekâ başka bir uygulamayı çağırdı', 'L’IA a appelé une autre application', 'La IA llamó a otra aplicación', 'AI 调用了其他应用', 'KI hat eine andere App aufgerufen', 'AI ने दूसरे ऐप को कॉल किया', 'A IA chamou outra aplicação', 'AI が他のアプリを呼び出しました', 'ИИ обратился к другому приложению', 'AI가 다른 앱을 호출했습니다', 'ai_agent_log', 'dict', false),
  ('The other app answered the AI', 'أجاب التطبيق الآخر الذكاء الاصطناعي', 'Diğer uygulama yapay zekâya yanıt verdi', 'L’autre application a répondu à l’IA', 'La otra aplicación respondió a la IA', '其他应用已回复 AI', 'Die andere App hat der KI geantwortet', 'दूसरे ऐप ने AI को उत्तर दिया', 'A outra aplicação respondeu à IA', '他のアプリが AI に応答しました', 'Другое приложение ответило ИИ', '다른 앱이 AI에 응답했습니다', 'ai_agent_log', 'dict', false),
  ('Not sent a second time', 'لم يُرسل مرة ثانية', 'İkinci kez gönderilmedi', 'Pas envoyé une deuxième fois', 'No se envió por segunda vez', '未重复发送', 'Nicht ein zweites Mal gesendet', 'दूसरी बार नहीं भेजा गया', 'Não enviado uma segunda vez', '2回目は送信しませんでした', 'Повторно не отправлено', '두 번 보내지 않음', 'ai_agent_log', 'dict', false),
  ('The AI service did not answer in time. Please try again.', 'لم تُجب خدمة الذكاء الاصطناعي في الوقت المحدد. حاول مرة أخرى.', 'Yapay zekâ hizmeti zamanında yanıt vermedi. Lütfen tekrar deneyin.', 'Le service d’IA n’a pas répondu à temps. Veuillez réessayer.', 'El servicio de IA no respondió a tiempo. Inténtelo de nuevo.', 'AI 服务未及时响应，请重试。', 'Der KI-Dienst hat nicht rechtzeitig geantwortet. Bitte versuchen Sie es erneut.', 'AI सेवा ने समय पर उत्तर नहीं दिया। कृपया फिर से प्रयास करें।', 'O serviço de IA não respondeu a tempo. Tente novamente.', 'AI サービスが時間内に応答しませんでした。もう一度お試しください。', 'Служба ИИ не ответила вовремя. Попробуйте ещё раз.', 'AI 서비스가 제시간에 응답하지 않았습니다. 다시 시도해 주세요.', 'ai_agent_log', 'dict', false)
on conflict do nothing;
