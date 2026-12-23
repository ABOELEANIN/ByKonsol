-- The third step of the registration form asks for modules, in two groups: Operations Modules and Compliance Modules.
-- 1. The registration keeps the codes of the modules in use (EZN took the place of SCZ).
create or replace function public.fn_signup_save(p jsonb)
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare v_mail text; s organization_signups; v_phone text; v_extra jsonb; o jsonb; f text;
  t text[] := array['full_name','phone','job_title','company_name','company_name_local','tax_id','city','address','website'];
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if exists (select 1 from users where id = auth.uid()) then raise exception 'You already belong to an organization'; end if;
  select email into v_mail from auth.users where id = auth.uid() and email_confirmed_at is not null and not coalesce(is_anonymous, false);
  if v_mail is null then raise exception 'Confirm your e-mail first'; end if;
  if jsonb_typeof(p) is distinct from 'object' then raise exception 'Nothing to save'; end if;
  if p ? 'extra_orgs' and (jsonb_typeof(p->'extra_orgs') is distinct from 'array' or jsonb_array_length(p->'extra_orgs') > 19) then
    raise exception 'You can register up to 20 organizations at once'; end if;
  for o in select p union all select x from jsonb_array_elements(coalesce(p->'extra_orgs', '[]'::jsonb)) x loop
    foreach f in array t loop
      if length(coalesce(o->>f, '')) > 300 then raise exception 'One of the fields is too long'; end if;
    end loop;
    if coalesce(o->>'country_code', '') <> '' and not exists (select 1 from countries where code = o->>'country_code') then
      raise exception 'Choose a country from the list'; end if;
  end loop;
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'company_name', nullif(btrim(x->>'company_name'), ''), 'company_name_local', nullif(btrim(x->>'company_name_local'), ''),
      'country_code', nullif(x->>'country_code', ''), 'tax_id', nullif(btrim(x->>'tax_id'), ''), 'city', nullif(btrim(x->>'city'), ''),
      'address', nullif(btrim(x->>'address'), ''), 'website', nullif(btrim(x->>'website'), ''))) order by n), '[]'::jsonb)
    into v_extra from jsonb_array_elements(coalesce(p->'extra_orgs', '[]'::jsonb)) with ordinality e(x, n);
  v_phone := nullif(btrim(p->>'phone'), '');
  if v_phone is not null and coalesce(p->>'phone_country', '') <> '' then
    v_phone := public.fn_phone_full(p->>'phone_country', v_phone);
    if v_phone is null then raise exception 'This phone number does not fit the chosen country'; end if;
  end if;
  insert into organization_signups (user_id, email) values (auth.uid(), v_mail) on conflict (user_id) do nothing;
  select * into s from organization_signups where user_id = auth.uid() for update;
  if s.status not in ('DRAFT','INFO') then raise exception 'Your registration was already sent'; end if;
  update organization_signups set
    email = v_mail,
    full_name = case when p ? 'full_name' then btrim(coalesce(p->>'full_name', '')) else full_name end,
    phone = case when p ? 'phone' then v_phone else phone end,
    phone_country = case when p ? 'phone' then nullif(p->>'phone_country', '') else phone_country end,
    requested_role = case when p->>'requested_role' in ('LM','LD') then p->>'requested_role' else requested_role end,
    extra_orgs = case when p->>'requested_role' = 'LM' then '[]'::jsonb when p ? 'extra_orgs' then v_extra else extra_orgs end,
    job_title = case when p ? 'job_title' then nullif(btrim(p->>'job_title'), '') else job_title end,
    language = case when exists (select 1 from languages where code = p->>'language') then p->>'language' else language end,
    company_name = case when p ? 'company_name' then nullif(btrim(p->>'company_name'), '') else company_name end,
    company_name_local = case when p ? 'company_name_local' then nullif(btrim(p->>'company_name_local'), '') else company_name_local end,
    country_code = case when p ? 'country_code' then nullif(p->>'country_code', '') else country_code end,
    tax_id = case when p ? 'tax_id' then nullif(btrim(p->>'tax_id'), '') else tax_id end,
    city = case when p ? 'city' then nullif(btrim(p->>'city'), '') else city end,
    address = case when p ? 'address' then nullif(btrim(p->>'address'), '') else address end,
    website = case when p ? 'website' then nullif(btrim(p->>'website'), '') else website end,
    modules = case when jsonb_typeof(p->'modules') = 'array'
      then array(select distinct x from jsonb_array_elements_text(p->'modules') x
                 where x in ('FIN','FOU','LIN','LOU','WMS','CST','LCM','EDF','QIZ','COO','DRW','TAD','FZN','EZN','TMP')) else modules end
  where id = s.id;
  return public.fn_signup_me();
end $function$;

-- 2. The group title is also a heading in capitals in Settings: one text in normal letters serves both, the app sets the capitals.
update public.name_translations set en = 'Compliance Modules', tr = 'Uyum Modülleri', fr = 'Modules de conformité', es = 'Módulos de cumplimiento',
  de = 'Compliance-Module', pt = 'Módulos de conformidade', ru = 'Модули соответствия'
where en = 'COMPLIANCE MODULES';

-- 3. New texts in 12 languages, and the note for the in-app documentation
insert into public.name_translations (en, ar, tr, fr, es, zh_cn, de, hi, pt, ja, ru, ko, source, kind, reviewed)
select v.*, 'signupmodules23', 'dict', false from (values
  ('Modules required', 'الوحدات المطلوبة', 'Gerekli modüller', 'Modules requis', 'Módulos necesarios', '所需模块', 'Benötigte Module', 'आवश्यक मॉड्यूल', 'Módulos necessários', '必要なモジュール', 'Нужные модули', '필요한 모듈'),
  ('Operations Modules', 'وحدات العمليات', 'Operasyon Modülleri', 'Modules d’opérations', 'Módulos de operaciones', '运营模块', 'Betriebsmodule', 'संचालन मॉड्यूल', 'Módulos de operações', 'オペレーションモジュール', 'Операционные модули', '운영 모듈'),
  ('Warehouse Management', 'إدارة المستودعات', 'Depo Yönetimi', 'Gestion d’entrepôt', 'Gestión de almacenes', '仓库管理', 'Lagerverwaltung', 'गोदाम प्रबंधन', 'Gestão de armazém', '倉庫管理', 'Управление складом', '창고 관리'),
  ('Which modules does your organization need? Choose all that apply.', 'ما الوحدات التي تحتاجها مؤسستك؟ اختر كل ما ينطبق.', 'Kuruluşunuzun hangi modüllere ihtiyacı var? Uygun olanların hepsini seçin.', 'De quels modules votre organisation a-t-elle besoin ? Choisissez tout ce qui s’applique.', '¿Qué módulos necesita su organización? Elija todo lo que corresponda.', '贵组织需要哪些模块？请选择所有适用项。', 'Welche Module benötigt Ihre Organisation? Wählen Sie alles Zutreffende.', 'आपके संगठन को कौन से मॉड्यूल चाहिए? जो भी लागू हो, चुनें।', 'De quais módulos sua organização precisa? Escolha tudo o que se aplica.', '組織に必要なモジュールはどれですか？該当するものをすべて選んでください。', 'Какие модули нужны вашей организации? Выберите всё подходящее.', '조직에 필요한 모듈은 무엇인가요? 해당하는 항목을 모두 선택하세요.')
) v
on conflict do nothing;
select public.fn_app_change_note('Registration', 'The third step of the registration form is now called Modules required and shows two groups: Operations Modules (FIN, FOU, LIN, LOU, WMS) and Compliance Modules (CST, LCM, EDF, QIZ, COO, DRW, TAD, FZN, EZN, TMP). A person who registers an organization uses it at /onboarding; the Portal Super Admin sees the chosen modules in NEW REGISTRATIONS at /platform/organizations.');
