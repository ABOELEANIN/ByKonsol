-- What every call to an AI service costs, per organization, and a limit for a calendar month (UTC): 20 US dollars, or what a portal
-- admin sets for the organization. At 80% the Logistics Managers and the portal admins get a message, at 100% the AI stops.
-- The app asks public.fn_ai_start before each call, which writes down the highest price it can have, and public.fn_ai_done
-- puts the real price there. So calls at the same moment count each other, and a call that is cut off stays counted.
-- Undo: take 'tenant_id' (and in fn_learn_email_jobs the line with fn_ai_open) out of the three job functions again, drop the
-- functions below, public.ai_usage, public.ai_budget and the column public.workflow_settings.ai_monthly_usd. public.workflow_notifications.shipment_id may stay empty.
set local lock_timeout = '3s';

alter table public.workflow_settings add column ai_monthly_usd numeric(10, 2) not null default 20 check (ai_monthly_usd >= 0);
comment on column public.workflow_settings.ai_monthly_usd is 'What the AI may cost an organization in a month (USD) when it has no limit of its own in public.ai_budget';

create table public.ai_usage (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid references public.tenants (id) on delete cascade,
  feature text not null,
  model text not null,
  tokens_in integer,
  tokens_out integer,
  cost_usd numeric(12, 6) not null check (cost_usd >= 0),
  started_at timestamptz not null default now(),
  done_at timestamptz
);
create index ai_usage_month on public.ai_usage (tenant_id, started_at) include (cost_usd);
comment on table public.ai_usage is
  'One row per call to an AI service. No organization: ByKonsol itself (the website assistant, the design of tools). Until done_at the cost is the highest it can be';
create table public.ai_budget (
  tenant_id uuid primary key references public.tenants (id) on delete cascade,
  monthly_usd numeric(10, 2) check (monthly_usd >= 0),
  warned_month date,
  warned_percent integer not null default 0
);
comment on table public.ai_budget is 'The AI limit of an organization for a month (USD; empty: the general one), and the last message about it';
alter table public.ai_usage enable row level security;
alter table public.ai_budget enable row level security;
revoke all on public.ai_usage, public.ai_budget from public, anon, authenticated;
grant all on public.ai_usage, public.ai_budget to service_role;
select audit.fn_attach('public.ai_budget');

-- a message may be about the organization and not about a shipment
alter table public.workflow_notifications alter column shipment_id drop not null;
do $patch$
declare src text := pg_get_functiondef('public.trg_wa_workflow_notice()'::regprocedure); old text := 'coalesce(sh.reference, ''shipment'')';
begin
  if position(old in src) = 0 then raise exception 'public.trg_wa_workflow_notice is not the version this change was written for'; end if;
  execute replace(src, old, 'coalesce(sh.reference, case when new.shipment_id is null then ''ByKonsol'' else ''shipment'' end)');
end $patch$;

create function public.fn_ai_limit(p_tenant uuid) returns numeric
 language sql stable security definer set search_path to 'public', 'pg_temp'
as $function$
  select coalesce((select monthly_usd from public.ai_budget where tenant_id = p_tenant), (select ai_monthly_usd from public.workflow_settings where id = 1), 20)
$function$;

create function public.fn_ai_spent(p_tenant uuid) returns numeric
 language sql stable security definer set search_path to 'public', 'pg_temp'
as $function$
  select coalesce(sum(cost_usd), 0) from public.ai_usage where tenant_id = p_tenant and started_at >= date_trunc('month', now(), 'UTC')
$function$;

-- May the AI still work for this organization this month?
create function public.fn_ai_open(p_tenant uuid) returns boolean
 language sql stable security definer set search_path to 'public', 'pg_temp'
as $function$ select p_tenant is null or public.fn_ai_spent(p_tenant) < public.fn_ai_limit(p_tenant) $function$;

-- One message when 80% is reached and one at 100%, each once a month.
create function public.fn_ai_warn(p_tenant uuid) returns void
 language plpgsql security definer set search_path to 'public', 'pg_temp'
as $function$
declare v_limit numeric := public.fn_ai_limit(p_tenant); v_spent numeric := public.fn_ai_spent(p_tenant); v_month date := date_trunc('month', now(), 'UTC')::date; v_percent integer;
begin
  v_percent := case when v_spent >= v_limit then 100 when v_spent >= v_limit * 0.8 then 80 end;
  if v_percent is null then return; end if;
  insert into public.ai_budget as b (tenant_id, warned_month, warned_percent) values (p_tenant, v_month, v_percent)
    on conflict (tenant_id) do update set warned_month = excluded.warned_month, warned_percent = excluded.warned_percent
    where b.warned_month is distinct from excluded.warned_month or b.warned_percent < excluded.warned_percent;
  if not found then return; end if;
  insert into public.workflow_notifications (tenant_id, title, message, user_ids) values (p_tenant,
    case v_percent when 100 then 'AI stopped: monthly limit reached' else 'AI spending is at 80% of the monthly limit' end,
    format('AI cost this month: $%s of $%s. ', round(v_spent, 2), round(v_limit, 2)) || case v_percent
      when 100 then 'The AI does no more work for this organization until next month, or until a portal admin raises the limit under AI SETTINGS.'
      else 'At 100% the AI stops until next month. A portal admin can raise the limit under AI SETTINGS.' end,
    coalesce((select array_agg(id) from public.users where is_active and removed_at is null
      and (portal_role in ('super_admin', 'portal_admin') or (tenant_id = p_tenant and portal_role = 'logistics_manager'))), '{}'));
end $function$;

create function public.fn_ai_start(p_tenant uuid, p_feature text, p_model text, p_usd numeric) returns jsonb
 language plpgsql security definer set search_path to 'public', 'pg_temp'
as $function$
declare v_id uuid;
begin
  if p_tenant is not null then
    -- calls of one organization line up here, so each sees what the others take
    perform pg_advisory_xact_lock(hashtextextended('ai_usage ' || p_tenant, 0));
    if not public.fn_ai_open(p_tenant) then
      perform public.fn_ai_warn(p_tenant);
      return jsonb_build_object('error', 'The monthly AI spending limit of this organization is reached. A portal admin can raise it under AI SETTINGS.');
    end if;
  end if;
  insert into public.ai_usage (tenant_id, feature, model, cost_usd) values (p_tenant, p_feature, p_model, greatest(p_usd, 0)) returning id into v_id;
  return jsonb_build_object('id', v_id);
end $function$;

create function public.fn_ai_done(p_id uuid, p_in integer, p_out integer, p_usd numeric) returns void
 language plpgsql security definer set search_path to 'public', 'pg_temp'
as $function$
declare v_tenant uuid;
begin
  update public.ai_usage set tokens_in = p_in, tokens_out = p_out, cost_usd = greatest(p_usd, 0), done_at = now()
    where id = p_id and done_at is null returning tenant_id into v_tenant;
  if v_tenant is not null then perform public.fn_ai_warn(v_tenant); end if;
end $function$;

-- For the screen: what this organization spent this month and its limit.
create function public.fn_ai_spending(p_tenant uuid) returns jsonb
 language plpgsql stable security definer set search_path to 'public', 'pg_temp'
as $function$
begin
  if not (public.can_manage_templates(p_tenant) or coalesce(p_tenant = any (public.fn_director_companies()), false)
    or coalesce(public.me_role() = 'logistics_manager' and p_tenant = public.current_tenant_id(), false)) then raise exception 'Not allowed'; end if;
  return jsonb_build_object('spent', round(public.fn_ai_spent(p_tenant), 2), 'limit', public.fn_ai_limit(p_tenant),
    'own', exists (select 1 from public.ai_budget where tenant_id = p_tenant and monthly_usd is not null),
    'can_set', public.can_manage_templates(p_tenant));
end $function$;

-- p_usd null: back to the general limit. No organization: the general limit itself.
create function public.fn_ai_limit_set(p_tenant uuid, p_usd numeric) returns void
 language plpgsql security definer set search_path to 'public', 'pg_temp'
as $function$
begin
  if not (case when p_tenant is null then public.is_platform_admin() else public.can_manage_templates(p_tenant) end) then
    raise exception 'Only a portal admin can change the AI limit'; end if;
  if p_usd < 0 or p_usd > 100000 or (p_tenant is null and p_usd is null) then raise exception 'Enter an amount from 0 to 100,000'; end if;
  if p_tenant is null then update public.workflow_settings set ai_monthly_usd = p_usd where id = 1; return; end if;
  -- a new limit starts its messages again
  insert into public.ai_budget (tenant_id, monthly_usd) values (p_tenant, p_usd)
    on conflict (tenant_id) do update set monthly_usd = excluded.monthly_usd, warned_month = null, warned_percent = 0;
end $function$;

revoke all on function public.fn_ai_limit(uuid), public.fn_ai_spent(uuid), public.fn_ai_open(uuid), public.fn_ai_warn(uuid),
  public.fn_ai_start(uuid, text, text, numeric), public.fn_ai_done(uuid, integer, integer, numeric),
  public.fn_ai_spending(uuid), public.fn_ai_limit_set(uuid, numeric) from public, anon, authenticated;
grant execute on function public.fn_ai_start(uuid, text, text, numeric), public.fn_ai_done(uuid, integer, integer, numeric) to service_role;
grant execute on function public.fn_ai_spending(uuid), public.fn_ai_limit_set(uuid, numeric) to authenticated;

-- The work that the database hands to the AI says for which organization it is. E-mails to learn from wait while the limit is reached.
do $patch$
declare c record; src text; changed text; col text;
begin
  for c in select * from (values
    ('fn_agent_reply_jobs', '''id'', p.id,', '''id'', p.id, ''tenant_id'', p.%I,'),
    ('fn_learn_email_jobs', '''id'', p.id,', '''id'', p.id, ''tenant_id'', p.%I,'),
    ('fn_learn_email_jobs', 'ei.attempts < 3', 'ei.attempts < 3 and public.fn_ai_open(ei.%I)'),
    ('fn_flow_ai_job', '''api_key'', k,', '''api_key'', k, ''tenant_id'', sh.tenant_id,')
  ) v (fn, old, new) loop
    select pg_get_functiondef(p.oid) into strict src from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = c.fn;
    -- the column with the organization, whatever it is called now
    col := coalesce(substring(src from 'core\.organizations where \w+ = p\.(\w+)'), 'tenant_id');
    changed := replace(src, c.old, replace(c.new, '%I', quote_ident(col)));
    if length(changed) - length(src) <> length(replace(c.new, '%I', quote_ident(col))) - length(c.old) then raise exception '% is not the version this change was written for', c.fn; end if;
    execute changed;
  end loop;
end $patch$;

-- New texts, in all 12 app languages
insert into public.name_translations (en, ar, tr, fr, es, zh_cn, de, hi, pt, ja, ru, ko, source, kind, reviewed) values
  ('AI COST THIS MONTH (USD)', 'تكلفة الذكاء الاصطناعي هذا الشهر (دولار)', 'BU AY YAPAY ZEKÂ MALİYETİ (USD)', 'COÛT DE L’IA CE MOIS-CI (USD)', 'COSTE DE LA IA ESTE MES (USD)', '本月 AI 费用（美元）', 'KI-KOSTEN DIESEN MONAT (USD)', 'इस महीने AI की लागत (USD)', 'CUSTO DA IA ESTE MÊS (USD)', '今月の AI 費用（USD）', 'РАСХОДЫ НА ИИ В ЭТОМ МЕСЯЦЕ (USD)', '이번 달 AI 비용 (USD)', 'ai_limit', 'dict', false),
  ('At 80% the logistics managers get a message. At 100% the AI stops until next month.', 'عند 80% يتلقى مديرو اللوجستيات رسالة. وعند 100% يتوقف الذكاء الاصطناعي حتى الشهر التالي.', '%80''de lojistik müdürleri bir mesaj alır. %100''de yapay zekâ gelecek aya kadar durur.', 'À 80 %, les responsables logistiques reçoivent un message. À 100 %, l’IA s’arrête jusqu’au mois suivant.', 'Al 80 % los jefes de logística reciben un mensaje. Al 100 % la IA se detiene hasta el mes siguiente.', '达到 80% 时物流经理会收到消息。达到 100% 时 AI 停止，直到下个月。', 'Bei 80 % erhalten die Logistikleiter eine Nachricht. Bei 100 % stoppt die KI bis zum nächsten Monat.', '80% पर लॉजिस्टिक्स मैनेजरों को संदेश मिलता है। 100% पर AI अगले महीने तक रुक जाता है।', 'A 80 % os gestores de logística recebem uma mensagem. A 100 % a IA para até ao mês seguinte.', '80% で物流マネージャーにメッセージが届きます。100% で AI は翌月まで停止します。', 'При 80 % менеджеры по логистике получают сообщение. При 100 % ИИ останавливается до следующего месяца.', '80%에서 물류 관리자에게 메시지가 전송됩니다. 100%에서 AI는 다음 달까지 중지됩니다.', 'ai_limit', 'dict', false),
  ('Monthly limit (USD)', 'الحد الشهري (دولار)', 'Aylık sınır (USD)', 'Limite mensuelle (USD)', 'Límite mensual (USD)', '每月限额（美元）', 'Monatliches Limit (USD)', 'मासिक सीमा (USD)', 'Limite mensal (USD)', '月間上限（USD）', 'Месячный лимит (USD)', '월 한도 (USD)', 'ai_limit', 'dict', false),
  ('USE THE GENERAL LIMIT', 'استخدام الحد العام', 'GENEL SINIRI KULLAN', 'UTILISER LA LIMITE GÉNÉRALE', 'USAR EL LÍMITE GENERAL', '使用通用限额', 'ALLGEMEINES LIMIT VERWENDEN', 'सामान्य सीमा का उपयोग करें', 'USAR O LIMITE GERAL', '共通の上限を使う', 'ИСПОЛЬЗОВАТЬ ОБЩИЙ ЛИМИТ', '공통 한도 사용', 'ai_limit', 'dict', false),
  ('The monthly AI spending limit of this organization is reached. A portal admin can raise it under AI SETTINGS.', 'بلغت هذه المؤسسة الحد الشهري لإنفاق الذكاء الاصطناعي. يمكن لمدير البوابة رفعه من إعدادات الذكاء الاصطناعي.', 'Bu kuruluşun aylık yapay zekâ harcama sınırına ulaşıldı. Bir portal yöneticisi bunu YAPAY ZEKÂ AYARLARI altında yükseltebilir.', 'La limite mensuelle de dépenses d’IA de cette organisation est atteinte. Un administrateur du portail peut l’augmenter dans les PARAMÈTRES IA.', 'Se alcanzó el límite mensual de gasto en IA de esta organización. Un administrador del portal puede aumentarlo en AJUSTES DE IA.', '该组织已达到每月 AI 支出限额。门户管理员可在“AI 设置”中提高限额。', 'Das monatliche KI-Ausgabenlimit dieser Organisation ist erreicht. Ein Portal-Administrator kann es in den KI-EINSTELLUNGEN erhöhen.', 'इस संगठन की मासिक AI खर्च सीमा पूरी हो गई है। पोर्टल एडमिन इसे AI सेटिंग्स में बढ़ा सकता है।', 'O limite mensal de gastos de IA desta organização foi atingido. Um administrador do portal pode aumentá-lo nas DEFINIÇÕES DE IA.', 'この組織の AI 月間利用上限に達しました。ポータル管理者が AI 設定で引き上げられます。', 'Месячный лимит расходов на ИИ этой организации исчерпан. Администратор портала может повысить его в НАСТРОЙКАХ ИИ.', '이 조직의 월간 AI 지출 한도에 도달했습니다. 포털 관리자가 AI 설정에서 늘릴 수 있습니다.', 'ai_limit', 'dict', false),
  ('Enter an amount from 0 to 100,000', 'أدخل مبلغًا من 0 إلى 100,000', '0 ile 100.000 arasında bir tutar girin', 'Saisissez un montant de 0 à 100 000', 'Introduzca un importe de 0 a 100.000', '请输入 0 到 100,000 之间的金额', 'Geben Sie einen Betrag von 0 bis 100.000 ein', '0 से 1,00,000 के बीच राशि लिखें', 'Introduza um valor de 0 a 100 000', '0 から 100,000 までの金額を入力してください', 'Введите сумму от 0 до 100 000', '0에서 100,000 사이의 금액을 입력하세요', 'ai_limit', 'dict', false)
on conflict do nothing;
