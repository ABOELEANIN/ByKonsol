set local lock_timeout = '3s';
-- The company profile: main business, legal structure, and the capacities in which a company imports and exports (docs/adr/0083).
-- Nothing here blocks a shipment or a module. The register rules are not confirmed by a customs broker, so they only warn.

-- 1. The main business: the one list core.org_type ---------------------------------------------------------------------------------
alter table core.org_type
  add column at_registration boolean not null default false,
  add column activity text check (activity in ('MANUFACTURER', 'TRADER', 'SERVICES')),
  add column capacities text[] not null default '{}';
comment on column core.org_type.at_registration is 'Offered to a company that registers as its main business';
comment on column core.org_type.activity is 'public.module_fit.activity: which row says how well a module fits. A company that makes and trades goods, and one that grows them, counts as a manufacturer.';
comment on column core.org_type.capacities is 'core.trade_capacity: proposed when this business is chosen, the company can change them';
-- nothing carries SVC; the two tables that point here follow the new code by themselves
update core.org_type set code = 'SRV' where code = 'SVC';
insert into core.org_type (code, sort, name_en, name_ar, name_tr, name_fr, name_es, name_zh, name_de, name_hi, name_pt, name_ja, name_ru, name_ko) values
('MFT', 25, 'Manufacturing & Trading Company', 'شركة تصنيع وتجارة', 'Üretim ve Ticaret Şirketi', 'Entreprise de fabrication et de négoce', 'Empresa de fabricación y comercio', '制造与贸易公司', 'Produktions- und Handelsunternehmen', 'विनिर्माण और व्यापार कंपनी', 'Empresa de fabricação e comércio', '製造・販売会社', 'Производственно-торговая компания', '제조 및 무역 회사'),
('AGR', 32, 'Agricultural Company', 'شركة زراعية', 'Tarım Şirketi', 'Entreprise agricole', 'Empresa agrícola', '农业公司', 'Landwirtschaftliches Unternehmen', 'कृषि कंपनी', 'Empresa agrícola', '農業会社', 'Сельскохозяйственная компания', '농업 회사'),
('CON', 34, 'Construction & Contracting Company', 'شركة إنشاءات ومقاولات', 'İnşaat ve Müteahhitlik Şirketi', 'Entreprise de construction et de travaux', 'Empresa de construcción y contratas', '建筑与承包公司', 'Bau- und Vertragsunternehmen', 'निर्माण और ठेका कंपनी', 'Empresa de construção e empreitadas', '建設・請負会社', 'Строительно-подрядная компания', '건설 및 도급 회사');
update core.org_type set name_en = 'Logistics & Warehousing Company', name_ar = 'شركة لوجستيات وتخزين', name_tr = 'Lojistik ve Depolama Şirketi', name_fr = 'Entreprise de logistique et d''entreposage', name_es = 'Empresa de logística y almacenamiento', name_zh = '物流与仓储公司', name_de = 'Logistik- und Lagerunternehmen', name_hi = 'लॉजिस्टिक्स और भंडारण कंपनी', name_pt = 'Empresa de logística e armazenagem', name_ja = '物流・倉庫会社', name_ru = 'Логистическая и складская компания', name_ko = '물류 및 창고 회사' where code = 'LSP';
update core.org_type t set at_registration = true, activity = x.activity, capacities = x.capacities from (values
  ('MFG', 'MANUFACTURER', array['IPD', 'IOU', 'EOP']), ('TRD', 'TRADER', array['ITR', 'ETP', 'IET']), ('MFT', 'MANUFACTURER', array['IPD', 'IOU', 'EOP', 'ITR', 'ETP', 'IET']),
  ('SRV', 'SERVICES', array['ISV', 'IOU']), ('CON', 'SERVICES', array['ISV', 'IOU']), ('LSP', 'SERVICES', array['ISV', 'IOU']), ('AGR', 'MANUFACTURER', array['IPD', 'IOU', 'EOP'])) x (code, activity, capacities)
  where t.code = x.code;

CREATE OR REPLACE FUNCTION core.org_type_of_role(p_role text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'core', 'pg_temp'
AS $function$
  select case when p_role in ('LSP', 'CRR', 'TRK', 'BRK', 'WHS', 'PTO') then 'LSP'
              when p_role in ('INS', 'INP') then 'SRV'
              when p_role in ('BNK', 'GOV', 'NGO') then p_role
              when p_role = 'EMB' then 'FGE' end
$function$;

CREATE OR REPLACE FUNCTION ops.fn_category_types(p_tenant uuid, p_party uuid)
 RETURNS text[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  -- a company that makes and trades goods chooses from the categories of both
  select array(select x.code from core.organizations o cross join lateral unnest(case when o.org_type = 'MFT' then array['MFG', 'MFT', 'TRD'] else array[o.org_type] end) x (code) where o.organization_id = p_party and o.org_type is not null
    union select 'LSP' from public.partner_relationships r join public.relationship_roles x on x.relationship_id = r.id
      where r.tenant_id = p_tenant and r.partner_org_id = p_party and x.role_type in ('LSP', 'CRR', 'BRK', 'WHS') and x.is_active and (x.valid_to is null or x.valid_to >= current_date) order by 1)
$function$;

CREATE OR REPLACE FUNCTION public.fn_modules_get(p_company uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with me as (select coalesce(p_company, public.current_tenant_id()) as id),
  own as (select me.id, (select public.is_platform_admin()) or me.id = public.current_tenant_id() or me.id = any (coalesce(public.fn_director_companies(), '{}'::uuid[])) as may from me),
  org as (select o.country_code, o.operating_regime, o.zone_name, o.zone_licence_no, r.customs_side,
      t.activity
    from own join core.organizations o on o.organization_id = own.id left join core.org_type t on t.code = o.org_type left join core.operating_regime r on r.code = o.operating_regime where own.may),
  m as (select m.code::text as code, m.name, m.family::text as family, m.settings_group, m.sort_order, public.fn_org_module_on(own.id, m.code::text) as enabled,
      (select coalesce(jsonb_agg(n.needs_code order by n.needs_code::text), '[]') from public.module_needs n where n.module_code = m.code) as needs,
      -- without the activity of the company only what is the same for all activities
      (select case when count(distinct f.level) = 1 then min(f.level) end from org join public.module_fit f on f.customs_side = org.customs_side and f.activity = coalesce(org.activity, f.activity) where f.module_code = m.code) as level
    from public.modules m cross join own where own.may and m.is_active and m.family::text in ('FLOW', 'COMPLIANCE'))
  select jsonb_build_object(
    'can_edit', public.fn_order_entry_can_edit((select me.id from me)),
    -- the modules this person may not use, whatever the organization has
    'off', (select coalesce(jsonb_agg(o.code order by o.code), '[]'::jsonb) from public.modules o where o.id = any (public.fn_my_modules_off())),
    'flows', coalesce((select jsonb_agg(jsonb_build_object('code', m.code, 'name', m.name, 'enabled', m.enabled) order by array_position(array['FIN', 'FOU', 'LIN', 'LOU'], m.code)) from m where m.family = 'FLOW'), '[]'::jsonb),
    'modules', coalesce((select jsonb_agg(jsonb_build_object('code', m.code, 'name', m.name, 'family', m.family, 'enabled', m.enabled, 'base', m.code = 'CST', 'group', m.settings_group, 'needs', m.needs, 'level', m.level)
        order by m.settings_group nulls last, m.sort_order nulls last, m.name) from m where m.family = 'COMPLIANCE'), '[]'::jsonb),
    'regime', (select jsonb_build_object('egypt', org.country_code = 'EG', 'code', org.operating_regime, 'side', org.customs_side, 'zone', org.zone_name, 'licence', org.zone_licence_no) from org))
$function$;

-- 2. Capacities and legal structures -------------------------------------------------------------------------------------------------
create table core.trade_capacity (
  code text primary key check (code ~ '^[A-Z]{3}$'),
  sort integer not null,
  way text not null check (way in ('IN', 'OUT', 'BOTH')),
  purposes text[] not null,
  registers text[] not null default '{}' check (registers <@ array['IMPORTERS', 'EXPORTERS']),
  name_en text not null, name_ar text not null, name_tr text not null, name_fr text not null, name_es text not null, name_zh text not null, name_de text not null, name_hi text not null, name_pt text not null, name_ja text not null, name_ru text not null, name_ko text not null,
  is_active boolean not null default true
);
comment on table core.trade_capacity is 'Why a company imports or exports. A company has one or more, a FIN or FOU carries one. REX is also the code of a customs regime: that is another list.';
comment on column core.trade_capacity.purposes is 'cst.customs_file.purpose: proposed in the customs file, IP.. on an import and EP.. on an export';
comment on column core.trade_capacity.registers is 'Which register number the app asks for. A reminder, it blocks nothing.';
insert into core.trade_capacity (code, sort, way, purposes, registers, name_en, name_ar, name_tr, name_fr, name_es, name_zh, name_de, name_hi, name_pt, name_ja, name_ru, name_ko) values
('IPD', 1, 'IN', '{IP02}', '{}', 'Import for Production', 'استيراد بغرض الإنتاج', 'Üretim için ithalat', 'Importation pour la production', 'Importación para producción', '生产用进口', 'Import für die Produktion', 'उत्पादन के लिए आयात', 'Importação para produção', '生産用輸入', 'Импорт для производства', '생산용 수입'),
('ITR', 2, 'IN', '{IP01}', '{IMPORTERS}', 'Import for Trading', 'استيراد بغرض الاتجار', 'Ticaret için ithalat', 'Importation pour la revente', 'Importación para comercio', '贸易用进口', 'Import für den Handel', 'व्यापार के लिए आयात', 'Importação para comércio', '販売用輸入', 'Импорт для торговли', '판매용 수입'),
('IOU', 3, 'IN', '{IP03}', '{}', 'Import for Own Use', 'استيراد للاستخدام الخاص', 'Kendi kullanımı için ithalat', 'Importation pour usage propre', 'Importación para uso propio', '自用进口', 'Import für den Eigenbedarf', 'स्वयं के उपयोग के लिए आयात', 'Importação para uso próprio', '自家使用の輸入', 'Импорт для собственных нужд', '자가 사용 수입'),
('ISV', 4, 'IN', '{IP13}', '{}', 'Import for Service Activities', 'استيراد لمستلزمات النشاط الخدمي', 'Hizmet faaliyetleri için ithalat', 'Importation pour des activités de service', 'Importación para actividades de servicios', '服务活动用进口', 'Import für Dienstleistungen', 'सेवा गतिविधियों के लिए आयात', 'Importação para atividades de serviços', 'サービス活動用の輸入', 'Импорт для оказания услуг', '서비스 활동용 수입'),
('EOP', 5, 'OUT', '{EP01,EP07}', '{EXPORTERS}', 'Export of Own Production', 'تصدير منتجات المصنع', 'Kendi üretiminin ihracatı', 'Exportation de sa propre production', 'Exportación de producción propia', '自产产品出口', 'Export eigener Erzeugnisse', 'स्वयं के उत्पादन का निर्यात', 'Exportação de produção própria', '自社製品の輸出', 'Экспорт собственной продукции', '자사 생산품 수출'),
('ETP', 6, 'OUT', '{EP02}', '{EXPORTERS}', 'Export of Third-Party Products', 'تصدير منتجات الغير', 'Üçüncü taraf ürünlerinin ihracatı', 'Exportation de produits de tiers', 'Exportación de productos de terceros', '第三方产品出口', 'Export von Erzeugnissen Dritter', 'तृतीय पक्ष के उत्पादों का निर्यात', 'Exportação de produtos de terceiros', '第三者製品の輸出', 'Экспорт продукции третьих лиц', '제3자 제품 수출'),
('REX', 7, 'OUT', '{EP06}', '{}', 'Re-export', 'إعادة التصدير', 'Yeniden ihracat', 'Réexportation', 'Reexportación', '再出口', 'Wiederausfuhr', 'पुनः निर्यात', 'Reexportação', '再輸出', 'Реэкспорт', '재수출'),
('IET', 8, 'BOTH', '{IP01,EP02}', '{IMPORTERS,EXPORTERS}', 'Import and Export Trading', 'استيراد وتصدير بغرض الاتجار', 'İthalat ve ihracat ticareti', 'Négoce à limportation et à lexportation', 'Comercio de importación y exportación', '进出口贸易', 'Import- und Exporthandel', 'आयात और निर्यात व्यापार', 'Comércio de importação e exportação', '輸出入取引', 'Импортно-экспортная торговля', '수출입 무역');

create table core.legal_structure (
  code text primary key check (code ~ '^[A-Z]{3}$'),
  sort integer not null,
  capital_reminder boolean not null default false,
  name_en text not null, name_ar text not null, name_tr text not null, name_fr text not null, name_es text not null, name_zh text not null, name_de text not null, name_hi text not null, name_pt text not null, name_ja text not null, name_ru text not null, name_ko text not null,
  is_active boolean not null default true
);
comment on table core.legal_structure is 'Legal structures of a company in Egypt. Another structure, and one of another country, is typed: core.company_profile.legal_structure_other.';
comment on column core.legal_structure.capital_reminder is 'Remind of the paid-up capital of EGP 2 million that the importers register asks of this structure (Decree 271 of 2026)';
insert into core.legal_structure (code, sort, capital_reminder, name_en, name_ar, name_tr, name_fr, name_es, name_zh, name_de, name_hi, name_pt, name_ja, name_ru, name_ko) values
('SAE', 1, false, 'Joint Stock Company', 'شركة مساهمة مصرية', 'Anonim şirket', 'Société anonyme', 'Sociedad anónima', '股份公司', 'Aktiengesellschaft', 'संयुक्त स्टॉक कंपनी', 'Sociedade anônima', '株式会社', 'Акционерное общество', '주식회사'),
('LLC', 2, true, 'Limited Liability Company', 'شركة ذات مسؤولية محدودة', 'Limited şirket', 'Société à responsabilité limitée', 'Sociedad de responsabilidad limitada', '有限责任公司', 'Gesellschaft mit beschränkter Haftung', 'सीमित देयता कंपनी', 'Sociedade de responsabilidade limitada', '有限責任会社', 'Общество с ограниченной ответственностью', '유한책임회사'),
('OPC', 3, true, 'One-Person Company', 'شركة الشخص الواحد', 'Tek kişilik şirket', 'Société unipersonnelle', 'Sociedad unipersonal', '一人公司', 'Einpersonengesellschaft', 'एक व्यक्ति कंपनी', 'Sociedade unipessoal', '一人会社', 'Компания одного лица', '1인 회사'),
('SLP', 4, false, 'Sole Proprietorship', 'منشأة فردية', 'Şahıs işletmesi', 'Entreprise individuelle', 'Empresa individual', '个人独资企业', 'Einzelunternehmen', 'एकल स्वामित्व', 'Empresa individual', '個人事業', 'Индивидуальное предприятие', '개인 사업체'),
('GNP', 5, true, 'General Partnership', 'شركة تضامن', 'Kollektif şirket', 'Société en nom collectif', 'Sociedad colectiva', '普通合伙企业', 'Offene Handelsgesellschaft', 'सामान्य साझेदारी', 'Sociedade em nome coletivo', '合名会社', 'Полное товарищество', '합명회사'),
('LPR', 6, true, 'Limited Partnership', 'شركة توصية بسيطة', 'Komandit şirket', 'Société en commandite simple', 'Sociedad en comandita simple', '有限合伙企业', 'Kommanditgesellschaft', 'सीमित साझेदारी', 'Sociedade em comandita simples', '合資会社', 'Коммандитное товарищество', '합자회사'),
('LPS', 7, true, 'Partnership Limited by Shares', 'شركة توصية بالأسهم', 'Sermayesi paylara bölünmüş komandit şirket', 'Société en commandite par actions', 'Sociedad en comandita por acciones', '股份两合公司', 'Kommanditgesellschaft auf Aktien', 'शेयरों द्वारा सीमित साझेदारी', 'Sociedade em comandita por ações', '株式合資会社', 'Коммандитное товарищество на акциях', '주식합자회사');

-- 3. The profile of one organization. The regime, the zone and the main business stand on core.organizations -----------------------
create table core.company_profile (
  organization_id uuid primary key references core.organizations (organization_id) on delete cascade,
  legal_structure text references core.legal_structure (code) on update cascade,
  legal_structure_other text check (length(legal_structure_other) <= 200),
  trade_capacities text[] not null default '{}',
  importers_no text check (length(importers_no) <= 100),
  importers_until date,
  exporters_no text check (length(exporters_no) <= 100),
  exporters_until date,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  constraint company_profile_one_structure check (legal_structure is null or legal_structure_other is null)
);
comment on table core.company_profile is 'Legal structure, capacities and register numbers of an organization. Its own managers and the Portal Super Admin read it through functions, other organizations never see it.';
create index company_profile_legal_structure_idx on core.company_profile (legal_structure);
alter table public.organization_signups
  add column org_type text references core.org_type (code) on update cascade, add column legal_structure text references core.legal_structure (code) on update cascade,
  add column legal_structure_other text, add column trade_capacities text;
comment on column public.organization_signups.trade_capacities is 'Codes of core.trade_capacity with a space between them';

do $$
declare t text;
begin
  foreach t in array array['core.trade_capacity', 'core.legal_structure', 'core.company_profile'] loop
    execute format('alter table %s enable row level security', t);
    execute format('revoke all on %s from public, anon, authenticated', t);
    -- people read them through the functions below, never as tables
    execute format('create policy admin_read on %s for select to authenticated using ((select public.is_platform_admin()))', t);
    execute format('grant select on %s to service_role', t);
    perform audit.fn_attach(t::regclass, '{}');
  end loop;
end $$;

create function public.fn_company_lists(p_lang text default 'en') returns jsonb
language sql stable security definer set search_path to '' as $$
  select case when auth.uid() is not null then jsonb_build_object(
    'types', (select coalesce(jsonb_agg(jsonb_build_object('code', t.code, 'name', coalesce(to_jsonb(t) ->> ('name_' || l.l), t.name_en), 'capacities', t.capacities) order by t.sort), '[]') from core.org_type t where t.is_active and t.at_registration),
    'capacities', (select coalesce(jsonb_agg(jsonb_build_object('code', t.code, 'name', coalesce(to_jsonb(t) ->> ('name_' || l.l), t.name_en), 'way', t.way, 'registers', t.registers) order by t.sort), '[]') from core.trade_capacity t where t.is_active),
    'structures', (select coalesce(jsonb_agg(jsonb_build_object('code', t.code, 'name', coalesce(to_jsonb(t) ->> ('name_' || l.l), t.name_en), 'capital', t.capital_reminder) order by t.sort), '[]') from core.legal_structure t where t.is_active)) end
  from (select lower(left(p_lang, 2)) as l) l
$$;
comment on function public.fn_company_lists(text) is 'The lists of the company profile in one language: main businesses with the capacities they propose, capacities, legal structures.';

/* How well the compliance modules fit a company that registers; for one that is there, public.fn_modules_get says it */
create function public.fn_module_levels(p_regime text, p_type text) returns jsonb
language sql stable security definer set search_path to '' as $$
  select case when auth.uid() is not null then coalesce((select jsonb_object_agg(f.module_code, f.level) from public.module_fit f join core.operating_regime r on r.customs_side = f.customs_side join core.org_type t on t.activity = f.activity
    where r.code = p_regime and t.code = p_type), '{}') end
$$;

create function core.fn_profile_ok(p_type text, p_structure text, p_capacities text) returns void
language plpgsql stable set search_path to '' as $$
begin
  if nullif(p_type, '') is not null and not exists (select 1 from core.org_type t where t.code = p_type and t.is_active and t.at_registration) then raise exception 'Choose the main business from the list'; end if;
  if nullif(p_structure, '') is not null and not exists (select 1 from core.legal_structure l where l.code = p_structure and l.is_active) then raise exception 'Choose a legal structure from the list'; end if;
  if exists (select 1 from regexp_split_to_table(btrim(coalesce(p_capacities, '')), '\s+') c where c <> '' and not exists (select 1 from core.trade_capacity t where t.code = c and t.is_active)) then raise exception 'Choose a capacity from the list'; end if;
end $$;

/* What the registration form says becomes the profile of the new organization */
create function core.fn_profile_start(p_company uuid, p jsonb) returns void
language plpgsql security definer set search_path to '' as $$
begin
  perform core.fn_profile_ok(p ->> 'org_type', p ->> 'legal_structure', p ->> 'trade_capacities');
  update core.organizations o set org_type = nullif(p ->> 'org_type', '') where o.organization_id = p_company and nullif(p ->> 'org_type', '') is not null;
  insert into core.company_profile (organization_id, legal_structure, legal_structure_other, trade_capacities, updated_by)
    values (p_company, nullif(p ->> 'legal_structure', ''), case when nullif(p ->> 'legal_structure', '') is null then nullif(btrim(p ->> 'legal_structure_other'), '') end,
      array(select t.code from core.trade_capacity t where t.code = any (regexp_split_to_array(coalesce(p ->> 'trade_capacities', ''), '\s+')) order by t.sort), auth.uid())
    on conflict (organization_id) do nothing;
end $$;

create function core.fn_legal_structure_put(p_company uuid, p jsonb) returns void
language plpgsql security definer set search_path to '' as $$
declare v_code text := nullif(p ->> 'legal_structure', ''); v_other text := nullif(btrim(p ->> 'legal_structure_other'), '');
begin
  perform core.fn_profile_ok(null, v_code, null);
  insert into core.company_profile as c (organization_id, legal_structure, legal_structure_other, updated_by) values (p_company, v_code, case when v_code is null then v_other end, auth.uid())
    on conflict (organization_id) do update set legal_structure = excluded.legal_structure, legal_structure_other = excluded.legal_structure_other, updated_at = now(), updated_by = auth.uid()
    where (c.legal_structure, c.legal_structure_other) is distinct from (excluded.legal_structure, excluded.legal_structure_other);
end $$;

create function public.fn_company_profile_get(p_company uuid default null::uuid) returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('egypt', o.country_code = 'EG', 'org_type', o.org_type, 'regime', o.operating_regime, 'zone', o.zone_name, 'licence', o.zone_licence_no,
    'legal_structure', c.legal_structure, 'legal_structure_other', c.legal_structure_other, 'capacities', coalesce(to_jsonb(c.trade_capacities), '[]'),
    'importers_no', c.importers_no, 'importers_until', c.importers_until, 'exporters_no', c.exporters_no, 'exporters_until', c.exporters_until)
  from core.organizations o left join core.company_profile c on c.organization_id = o.organization_id
  where o.organization_id = coalesce(p_company, public.current_tenant_id()) and public.fn_order_entry_can_edit(o.organization_id)
$$;

/* One form, one save. The answer is that of fn_modules_get, because the regime and the main business decide how well a module fits. */
create function public.fn_company_profile_save(p_company uuid default null, p jsonb default null) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_co uuid := coalesce(p_company, public.current_tenant_id()); v_type text := nullif(p ->> 'org_type', ''); v_caps text;
begin
  if not public.fn_order_entry_can_edit(v_co) then raise exception 'Only the Logistics Manager of this organization can change this'; end if;
  if jsonb_typeof(p) is distinct from 'object' then raise exception 'Nothing to save'; end if;
  v_caps := (select string_agg(x, ' ') from jsonb_array_elements_text(case when jsonb_typeof(p -> 'capacities') = 'array' then p -> 'capacities' else '[]' end) x);
  -- a type that is not offered at registration, such as a bank, stays as it is
  perform core.fn_profile_ok(case when v_type is distinct from (select o.org_type from core.organizations o where o.organization_id = v_co) then v_type end, p ->> 'legal_structure', v_caps);
  if nullif(p ->> 'regime', '') is not null then perform public.fn_operating_regime_save(v_co, p ->> 'regime', p ->> 'zone', p ->> 'licence'); end if;
  update core.organizations o set org_type = v_type, updated_at = now() where o.organization_id = v_co and o.org_type is distinct from v_type and v_type is not null;
  perform core.fn_legal_structure_put(v_co, p);
  update core.company_profile c set trade_capacities = array(select t.code from core.trade_capacity t where t.code = any (string_to_array(v_caps, ' ')) order by t.sort),
      importers_no = nullif(btrim(p ->> 'importers_no'), ''), importers_until = nullif(p ->> 'importers_until', '')::date, exporters_no = nullif(btrim(p ->> 'exporters_no'), ''), exporters_until = nullif(p ->> 'exporters_until', '')::date,
      updated_at = now(), updated_by = auth.uid() where c.organization_id = v_co;
  return public.fn_modules_get(v_co);
end $$;

-- 4. A shipment that crosses the customs border carries one capacity ----------------------------------------------------------------
alter table public.shipments add column trade_capacity text references core.trade_capacity (code) on update cascade;
create index shipments_trade_capacity_idx on public.shipments (trade_capacity) where trade_capacity is not null;
comment on column public.shipments.trade_capacity is 'core.trade_capacity: in which capacity the organization imports (FIN) or exports (FOU) these goods';

create function core.fn_capacities_for(p_company uuid, p_flow text) returns text[]
language sql stable security definer set search_path to '' as $$
  select array(select t.code from core.company_profile c join core.trade_capacity t on t.code = any (c.trade_capacities) where c.organization_id = p_company and t.is_active
    and t.way in ('BOTH', case p_flow when 'FIN' then 'IN' when 'FOU' then 'OUT' end) and p_flow in ('FIN', 'FOU') order by t.sort)
$$;
create function public.fn_capacities_of(p_company uuid) returns jsonb
language sql stable security definer set search_path to '' as $$
  select case when p_company = public.current_tenant_id() then jsonb_build_object('FIN', core.fn_capacities_for(p_company, 'FIN'), 'FOU', core.fn_capacities_for(p_company, 'FOU')) end
$$;

create function ops.trg_shipment_capacity() returns trigger language plpgsql security definer set search_path to '' as $$
declare v_flow text := (select m.code::text from public.modules m where m.id = new.module_id); v_fit text[];
begin
  if v_flow not in ('FIN', 'FOU') then new.trade_capacity := null; return new; end if;
  if new.trade_capacity is null then
    v_fit := core.fn_capacities_for(new.tenant_id, v_flow);
    -- only one fits: nobody has to choose it
    if tg_op = 'INSERT' and cardinality(v_fit) = 1 then new.trade_capacity := v_fit[1]; end if;
  elsif not exists (select 1 from core.trade_capacity t where t.code = new.trade_capacity and t.way in ('BOTH', case v_flow when 'FIN' then 'IN' else 'OUT' end)) then
    raise exception 'This capacity does not fit the kind of shipment' using errcode = 'BKORD';
  end if;
  return new;
end $$;
create trigger trg_04_capacity before insert or update of trade_capacity, module_id on public.shipments for each row execute function ops.trg_shipment_capacity();

/* The capacity of a shipment, what else can be chosen, and what the registers of the organization lack for it */
create function public.fn_shipment_capacity(p_shipment uuid) returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('may', x.may, 'code', s.trade_capacity,
    'choices', (select coalesce(jsonb_agg(t.code order by t.sort), '[]') from core.trade_capacity t where t.is_active and t.way in ('BOTH', case x.flow when 'FIN' then 'IN' else 'OUT' end)
      -- an organization that chose none yet can take any
      and (t.code = s.trade_capacity or t.code = any (core.fn_capacities_for(s.tenant_id, x.flow)) or cardinality(core.fn_capacities_for(s.tenant_id, x.flow)) = 0)),
    'registers', (select coalesce(jsonb_agg(jsonb_build_object('register', r, 'until', w.until) order by r), '[]') from core.trade_capacity t cross join lateral unnest(t.registers) r
        left join core.company_profile c on c.organization_id = s.tenant_id
        cross join lateral (select case r when 'IMPORTERS' then c.importers_no else c.exporters_no end as no, case r when 'IMPORTERS' then c.importers_until else c.exporters_until end as until) w
      where t.code = s.trade_capacity and x.may and r = case x.flow when 'FIN' then 'IMPORTERS' else 'EXPORTERS' end and (w.no is null or w.until < current_date)))
  from (select y.plan ->> 'module' as flow, (y.plan ->> 'may')::boolean as may from (select public.fn_shipment_plan(p_shipment) as plan) y) x join public.shipments s on s.id = p_shipment
  where x.flow in ('FIN', 'FOU')
$$;
create function public.fn_shipment_capacity_save(p_shipment uuid, p_capacity text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v jsonb := public.fn_shipment_capacity(p_shipment);
begin
  if v is null then raise exception 'Shipment not found'; end if;
  if not (v ->> 'may')::boolean then raise exception 'Only the Logistics team can plan a shipment' using errcode = '42501'; end if;
  if nullif(p_capacity, '') is not null and not (v -> 'choices' ? p_capacity) then raise exception 'Choose a capacity of the company profile' using errcode = 'BKORD'; end if;
  update public.shipments s set trade_capacity = nullif(p_capacity, '') where s.id = p_shipment;
  return public.fn_shipment_capacity(p_shipment);
end $$;

CREATE OR REPLACE FUNCTION public.fn_shipment_start_choices()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := public.current_tenant_id(); v_kind text; v_may boolean; v_lines uuid[]; v_out jsonb := '{}';
begin
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  foreach v_kind in array array['PO', 'SO'] loop
    v_may := public.fn_can_create_shipments(v_kind);
    v_lines := case when not v_may then null when v_kind = 'PO' then (select array_agg(x.id) from public.purchase_order_lines x join public.purchase_orders o on o.id = x.order_id where o.tenant_id = v_t and o.status = 'open')
      else (select array_agg(x.id) from public.sales_order_lines x join public.sales_orders o on o.id = x.order_id where o.tenant_id = v_t and o.status = 'open') end;
    v_out := v_out || jsonb_build_object(v_kind, jsonb_build_object('may', v_may, 'parties', coalesce((
      select jsonb_agg(jsonb_build_object('id', z.party, 'name', z.name, 'orders', z.orders, 'lines', z.lines, 'foreign', ops.fn_foreign(v_t, z.party), 'off', not ops.fn_flow_offered(v_t, ops.fn_foreign(v_t, z.party), case v_kind when 'PO' then 'IN' else 'OU' end)) order by lower(z.name), z.party) from (
        select o.party, coalesce(g.legal_name_en, g.legal_name_ar) as name, count(distinct l.order_id) as orders, count(*) as lines from ops.fn_order_lines(v_lines) l
          join lateral (select a.party_organization_id as party from public.purchase_orders a where a.id = l.order_id union all select a.party_organization_id from public.sales_orders a where a.id = l.order_id) o on true
          join core.organizations g on g.organization_id = o.party where l.block is null and l.allocated < l.approved group by 1, 2) z), '[]')));
  end loop;
  return v_out || jsonb_build_object('capacities', public.fn_capacities_of(v_t));
end $function$;

CREATE OR REPLACE FUNCTION ops.fn_request_put(p_tenant uuid, p_template uuid, p_party uuid, p_by_party boolean, p jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_id uuid; l record;
begin
  if ops.fn_foreign(p_tenant, p_party) <> (select m.code::text in ('FIN', 'FOU') from public.templates t join public.modules m on m.id = t.module_id where t.id = p_template) then
    if ops.fn_foreign(p_tenant, p_party) then raise exception 'This organization is foreign: its shipping requests are FIN or FOU' using errcode = 'BKORD'; end if;
    raise exception 'This organization is local: its shipping requests are LIN or LOU' using errcode = 'BKORD';
  end if;
  insert into public.shipments (tenant_id, module_id, template_id, reference, is_request, asked_by_party, mot_code, description, counterparty_id, port_of_loading, port_of_discharge, incoterm, bl_type, bl_originals, trade_capacity, status, created_by)
    select p_tenant, t.module_id, t.id, coalesce(nullif(trim(p ->> 'reference'), ''), ops.fn_ref_next(p_tenant, 'SRQ', null)), true, p_by_party, nullif(p ->> 'mot_code', ''), nullif(trim(p ->> 'description'), ''), p_party, nullif(p ->> 'port_of_loading', ''), nullif(p ->> 'port_of_discharge', ''),
      nullif(p ->> 'incoterm', ''), nullif(p ->> 'bl_type', ''), nullif(p ->> 'bl_originals', '')::smallint, nullif(p ->> 'trade_capacity', ''), 'PENDING', auth.uid() from public.templates t where t.id = p_template returning id into v_id;
  for l in select (e ->> 'line_id')::uuid as line_id, sum((e ->> 'qty')::numeric) as qty from jsonb_array_elements(p -> 'lines') e group by 1 order by 1 loop
    if coalesce(l.qty, 0) <= 0 then raise exception 'Enter a quantity above 0 for every line'; end if;
    perform ops.fn_line_put(l.line_id, v_id, l.qty);
  end loop;
  perform ops.fn_request_cargo(v_id, p_tenant, p -> 'cargo');
  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION ops.fn_load_make(p_load uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare l ops.load_plan; f public.shipments; v_ids uuid[]; v_id uuid; v_parties uuid[]; v_module text; v_eq jsonb := ops.fn_load_equipment_of(p_load); r uuid; v_offer jsonb;
begin
  select * into l from ops.load_plan x where x.id = p_load for update;
  select array_agg(s.id order by s.created_at, s.id), array_agg(distinct s.counterparty_id) into v_ids, v_parties from ops.load_request q join public.shipments s on s.id = q.request_id where q.load_id = p_load;
  perform 1 from public.shipments s where s.id = any (v_ids) order by s.id for update;
  if exists (select 1 from public.shipments s where s.id = any (v_ids) and (s.loaded_on is not null or s.status in ('COMPLETED', 'CANCELLED'))) then raise exception 'One of these shipping requests is closed or loaded already' using errcode = 'BKORD'; end if;
  select * into f from public.shipments s where s.id = v_ids[1];
  v_module := (select m.code::text from public.modules m where m.id = f.module_id);
  v_offer := (select to_jsonb(o) - 'provider' - 'key' from ops.fn_load_offers(v_ids, v_eq, true) o where o.key = l.provider_key);
  insert into public.shipments (tenant_id, module_id, template_id, reference, mot_code, truck_code, description, counterparty_id, port_of_loading, port_of_discharge, incoterm, bl_type, bl_originals, trade_capacity, lsp_forwarder_id, lsp_trucker_id, status, created_by)
    select l.tenant_id, f.module_id, f.template_id, '', f.mot_code, case when f.mot_code = 'DOM' then (select e.code from ops.load_equipment e where e.load_id = p_load order by e.quantity desc, e.place limit 1) end, case when cardinality(v_ids) = 1 then f.description end, case when cardinality(v_parties) = 1 then v_parties[1] end, f.port_of_loading, f.port_of_discharge,
      case when count(distinct coalesce(s.incoterm, '')) = 1 then min(s.incoterm) end, case when count(distinct coalesce(s.bl_type, '')) = 1 then min(s.bl_type) end, max(s.bl_originals), case when count(distinct coalesce(s.trade_capacity, '')) = 1 then min(s.trade_capacity) end, case when v_module in ('FIN', 'FOU') then l.provider_organization_id end, case when v_module in ('LIN', 'LOU') then l.provider_organization_id end, 'PENDING', auth.uid()
    from public.shipments s where s.id = any (v_ids) returning id into v_id;
  -- before the goods come: a shipment made here may have goods of several vendors or customers
  update ops.load_plan x set shipment_id = v_id, status = 'DONE', offer = v_offer, finished_at = now(), finished_by = auth.uid() where x.id = p_load;
  insert into ops.shipment_plan (shipment_id, tenant_id, origin_site, filing_place, destination_site, planned_at, planned_by) select v_id, p.tenant_id, p.origin_site, p.filing_place, p.destination_site, p.planned_at, p.planned_by from ops.shipment_plan p where p.shipment_id = f.id;
  insert into ops.leg (shipment_id, tenant_id, seq, mode, load_type, from_code, to_code, carrier_name) select v_id, g.tenant_id, g.seq, g.mode, g.load_type, g.from_code, g.to_code, coalesce(g.carrier_name, v_offer ->> 'carrier') from ops.leg g where g.shipment_id = f.id
    on conflict (shipment_id, seq) do update set mode = excluded.mode, load_type = excluded.load_type, from_code = excluded.from_code, to_code = excluded.to_code, carrier_name = excluded.carrier_name;
  insert into ops.shipment_cargo as c (shipment_id, tenant_id, gross_kg, net_kg, volume_m3, packages, container_count, container_size)
    select v_id, l.tenant_id, coalesce((select e.quantity from ops.load_equipment e where e.load_id = p_load and e.code = 'KGM'), sum(g.gross_kg)), sum(g.net_kg), coalesce((select e.quantity from ops.load_equipment e where e.load_id = p_load and e.code = 'CBM'), sum(g.volume_m3)), sum(g.packages)::integer,
      (select sum(e.quantity)::integer from ops.load_equipment e where e.load_id = p_load and f.mot_code in ('FCL', 'CNS')), (select min(left(e.code, 2)) from ops.load_equipment e where e.load_id = p_load and f.mot_code in ('FCL', 'CNS') having count(distinct left(e.code, 2)) = 1)
    from unnest(v_ids) i (id) left join ops.shipment_cargo g on g.shipment_id = i.id
    on conflict (shipment_id) do update set gross_kg = excluded.gross_kg, net_kg = excluded.net_kg, volume_m3 = excluded.volume_m3, packages = excluded.packages, container_count = excluded.container_count, container_size = excluded.container_size;
  foreach r in array v_ids loop
    update ops.shipment_line x set shipment_id = v_id, request_id = r where x.shipment_id = r;
    delete from ops.shipment_order x where x.shipment_id = r;
    update ops.shipment_reference x set shipment_id = v_id where x.shipment_id = r and not exists (select 1 from ops.shipment_reference y where y.shipment_id = v_id and y.ref_type = x.ref_type);
    update ops.charge x set shipment_id = v_id where x.shipment_id = r;
    update ops.commercial_invoice x set shipment_id = v_id where x.shipment_id = r;
    update cst.acid x set shipment_id = v_id where x.shipment_id = r;
    update cst.declaration x set shipment_id = v_id where x.shipment_id = r;
    -- steps that began with the request go on with the shipment
    update public.shipments s set loaded_on = v_id, status = 'COMPLETED', completed_at = now(), flow_status = case when s.flow_status in ('RUNNING', 'PAUSED', 'FAILED') then 'CANCELLED' else s.flow_status end where s.id = r;
    update public.shipment_steps x set status = 'SKIPPED' where x.shipment_id = r and x.status::text in ('BLOCKED', 'PENDING', 'IN_PROGRESS');
    update public.shipment_flow x set status = 'SKIPPED' where x.shipment_id = r and x.status in ('ACTIVE', 'WAITING', 'RETRY', 'FAILED');
  end loop;
  -- organizations on a request come along when all goods are of one vendor or customer; several of them do not see each other
  if cardinality(v_parties) = 1 then
    insert into public.shipment_parties (shipment_id, organization_id, role, added_by) select distinct on (p.organization_id) v_id, p.organization_id, p.role, p.added_by from public.shipment_parties p where p.shipment_id = any (v_ids) and p.role <> 'owner' order by p.organization_id on conflict (shipment_id, organization_id) do nothing;
  end if;
  perform ops.fn_shipment_needs_order(v_id);
  perform public.fn_shipment_run(v_id);
  return v_id;
end $function$;

-- 5. The customs file: the purpose that was missing, and the one that the capacity proposes ------------------------------------------
-- supplies of a service activity follow the rules of goods for the own business until a customs broker says otherwise
insert into cst.file_fit (purpose, route, verdict) select 'IP13', x.route, x.verdict from cst.file_fit x where x.purpose = 'IP03';

CREATE OR REPLACE FUNCTION public.fn_file_get(p_file uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid; f cst.customs_file; r cst.file_route; x record;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_work_tenant('DUTY', 'SEE');
  select * into f from cst.customs_file c where c.id = p_file and c.tenant_id = v_t;
  if f.id is null then raise exception 'This customs file was not found'; end if;
  select * into r from cst.file_route where code = f.route;
  select * into x from cst.fn_file_facts(f.id);
  return jsonb_build_object('state', cst.fn_file_state(f), 'capacity', (select jsonb_build_object('code', c.code, 'purposes', (select coalesce(jsonb_agg(u order by n), '[]') from unnest(c.purposes) with ordinality a (u, n) where left(u, 2) = case m.code::text when 'FIN' then 'IP' else 'EP' end))
      from public.shipments s join public.modules m on m.id = s.module_id join core.trade_capacity c on c.code = s.trade_capacity where s.id = f.shipment_id), 'facts', to_jsonb(x), 'routes', cst.fn_file_routes(f),
    'file', to_jsonb(f) - 'tenant_id' - 'chosen_by' - 'ready_by' - 'closed_by' || jsonb_build_object('reference', (select s.reference from public.shipments s where s.id = f.shipment_id), 'regime', r.regime, 'built', r.built),
    'items', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'step', i.step, 'kind', t.kind, 'stage', t.stage, 'only_when', t.only_when, 'who', t.who, 'status', i.status, 'reference', i.reference, 'valid_until', i.valid_until,
        'note', i.note, 'by', u.full_name, 'on', i.done_at::date) order by t.sort), '[]') from cst.customs_file_item i join cst.file_step t on t.code = i.step left join public.users u on u.id = i.done_by where i.file_id = f.id),
    'events', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'kind', e.kind, 'on', e.happened_on, 'reference', e.reference, 'packages', e.packages, 'note', e.note, 'takes_back', e.takes_back, 'by', u.full_name,
        'back', exists (select 1 from cst.customs_file_event b where b.takes_back = e.id)) order by e.id desc), '[]') from cst.customs_file_event e left join public.users u on u.id = e.created_by where e.file_id = f.id),
    'declarations', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'no', d.declaration_no, 'type', d.decl_type, 'regime', d.regime, 'status', d.status, 'fits', r.regime is null or d.regime = r.regime) order by d.created_at, d.id), '[]')
      from cst.declaration d where d.shipment_id = f.shipment_id and d.status <> 'CANCELLED'),
    'rules_changed', f.rules is not null and f.rules -> 'sources' is distinct from cst.fn_file_sources(r.sources),
    'modules', (select jsonb_agg(jsonb_build_object('code', c, 'on', public.fn_module_on(v_t, c), 'applies', c = any (r.modules)) order by n)
      from unnest(array['LCM', 'EDF', 'QIZ', 'COO', 'DRW', 'TAD', 'FZN', 'EZN', 'TMP', 'ICA', 'IDA', 'FNL']) with ordinality m (c, n)),
    'reports', cst.fn_broker_reports(f.shipment_id), 'papers', cst.fn_papers(f.id));
end $function$;

-- 6. The registration and the details of an organization -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_signup_save(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_mail text; s organization_signups; v_phone text; v_extra jsonb; o jsonb; f text;
  t text[] := array['full_name','phone','job_title','organization_name','organization_name_local','tax_id','city','address','website','zone_name','zone_licence_no','legal_structure_other','trade_capacities'];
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
    if coalesce(o->>'operating_regime', '') <> '' and not exists (select 1 from core.operating_regime r where r.code = upper(btrim(o->>'operating_regime')) and r.is_active) then
      raise exception 'Choose an operating regime from the list'; end if;
    perform core.fn_profile_ok(o->>'org_type', o->>'legal_structure', o->>'trade_capacities');
  end loop;
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'organization_name', nullif(btrim(x->>'organization_name'), ''), 'organization_name_local', nullif(btrim(x->>'organization_name_local'), ''),
      'country_code', nullif(x->>'country_code', ''), 'tax_id', nullif(btrim(x->>'tax_id'), ''), 'city', nullif(btrim(x->>'city'), ''),
      'address', nullif(btrim(x->>'address'), ''), 'website', nullif(btrim(x->>'website'), ''),
      'operating_regime', nullif(upper(btrim(x->>'operating_regime')), ''), 'zone_name', nullif(btrim(x->>'zone_name'), ''), 'zone_licence_no', nullif(btrim(x->>'zone_licence_no'), ''),
      'org_type', nullif(x->>'org_type', ''), 'legal_structure', nullif(x->>'legal_structure', ''), 'legal_structure_other', nullif(btrim(x->>'legal_structure_other'), ''), 'trade_capacities', nullif(btrim(x->>'trade_capacities'), ''))) order by n), '[]'::jsonb)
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
    organization_name = case when p ? 'organization_name' then nullif(btrim(p->>'organization_name'), '') else organization_name end,
    organization_name_local = case when p ? 'organization_name_local' then nullif(btrim(p->>'organization_name_local'), '') else organization_name_local end,
    country_code = case when p ? 'country_code' then nullif(p->>'country_code', '') else country_code end,
    tax_id = case when p ? 'tax_id' then nullif(btrim(p->>'tax_id'), '') else tax_id end,
    city = case when p ? 'city' then nullif(btrim(p->>'city'), '') else city end,
    address = case when p ? 'address' then nullif(btrim(p->>'address'), '') else address end,
    website = case when p ? 'website' then nullif(btrim(p->>'website'), '') else website end,
    operating_regime = case when p ? 'operating_regime' then nullif(upper(btrim(p->>'operating_regime')), '') else operating_regime end,
    zone_name = case when p ? 'zone_name' then nullif(btrim(p->>'zone_name'), '') else zone_name end,
    zone_licence_no = case when p ? 'zone_licence_no' then nullif(btrim(p->>'zone_licence_no'), '') else zone_licence_no end,
    org_type = case when p ? 'org_type' then nullif(p->>'org_type', '') else org_type end,
    legal_structure = case when p ? 'legal_structure' then nullif(p->>'legal_structure', '') else legal_structure end,
    legal_structure_other = case when p ? 'legal_structure_other' then nullif(btrim(p->>'legal_structure_other'), '') else legal_structure_other end,
    trade_capacities = case when p ? 'trade_capacities' then nullif(btrim(p->>'trade_capacities'), '') else trade_capacities end,
    modules = case when jsonb_typeof(p->'modules') = 'array'
      then array(select distinct x from jsonb_array_elements_text(p->'modules') x
                 where x in ('FIN','FOU','LIN','LOU','WMS','CST','LCM','EDF','QIZ','COO','DRW','TAD','FZN','EZN','TMP','FNL','IDA','ICA')) else modules end
  where id = s.id;
  return public.fn_signup_me();
end $function$;

CREATE OR REPLACE FUNCTION public.fn_signup_submit()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare s organization_signups; v_match uuid; v_hold text; o record;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  select * into s from organization_signups where user_id = auth.uid() for update;
  if s.id is null then raise exception 'Fill in your organization first'; end if;
  if s.status not in ('DRAFT','INFO') then return public.fn_signup_me(); end if;
  if length(s.full_name) < 3 then raise exception 'Enter your full name'; end if;
  if s.phone is null then raise exception 'Enter your phone number'; end if;
  for o in select s.organization_name nm, s.country_code cc, s.tax_id tx, s.operating_regime rg, s.zone_name zn, s.org_type ty, coalesce(s.legal_structure, s.legal_structure_other) ls
           union all select x->>'organization_name', x->>'country_code', x->>'tax_id', x->>'operating_regime', x->>'zone_name', x->>'org_type', coalesce(x->>'legal_structure', x->>'legal_structure_other') from jsonb_array_elements(s.extra_orgs) x loop
    if length(coalesce(o.nm, '')) < 2 then raise exception 'Enter the organization name'; end if;
    if o.cc is null then raise exception 'Choose the country'; end if;
    if o.cc = 'EG' and o.rg is null then raise exception 'Choose the operating regime'; end if;
    if o.zn is null and exists (select 1 from core.operating_regime r where r.code = o.rg and r.customs_side <> 'MAINLAND') then raise exception 'Enter the name of the zone'; end if;
    if o.ty is null then raise exception 'Choose the main business'; end if;
    if o.cc = 'EG' and o.ls is null then raise exception 'Choose the legal structure'; end if;
    if public.fn_signup_tax_problem(o.cc, o.tx) = 'MISSING' then raise exception 'Enter the organization Tax ID'; end if;
  end loop;
  if exists (select 1 from (select s.organization_name nm, s.country_code cc, s.tax_id tx
                            union all select x->>'organization_name', x->>'country_code', x->>'tax_id' from jsonb_array_elements(s.extra_orgs) x) a
              group by a.cc, coalesce(public.md_norm_tax(a.tx), lower(a.nm)) having count(*) > 1) then
    raise exception 'The same organization is listed twice'; end if;
  perform pg_advisory_xact_lock(hashtextextended('company_signup', 7));
  select company, why into v_match, v_hold from public.fn_signup_match(s.country_code, s.tax_id, s.organization_name, s.organization_name_local);
  if v_hold is null and (select count(*) from organization_signups where submitted_at > now() - interval '1 day' and status in ('ACTIVE','DONE')) >= 30 then
    v_hold := 'LIMIT'; end if;
  update organization_signups set submitted_at = now(), terms_at = now(), reason = null, match_organization = v_match, hold_reason = v_hold,
    status = case when v_hold is null then status else 'HELD' end where id = s.id;
  if v_hold is null then perform public.fn_signup_activate(s.id, null); end if;
  return public.fn_signup_me();
end $function$;

CREATE OR REPLACE FUNCTION public.fn_signup_me()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare s organization_signups; u users; a record;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  select * into u from users where id = auth.uid();
  select * into s from organization_signups where user_id = auth.uid();
  select email, raw_user_meta_data->>'full_name' fn, raw_user_meta_data->>'name' nm into a from auth.users where id = auth.uid();
  return jsonb_build_object(
    'state', case when u.id is not null then 'member' when s.id is null then 'new' else lower(s.status) end,
    'awaiting_role', coalesce(u.portal_role = 'stakeholder_user' and s.status = 'ACTIVE', false),
    'email', a.email,
    'full_name', coalesce(nullif(s.full_name, ''), a.fn, a.nm, ''),
    'phone', s.phone, 'phone_country', s.phone_country, 'requested_role', s.requested_role, 'extra_orgs', coalesce(s.extra_orgs, '[]'::jsonb),
    'job_title', s.job_title, 'language', s.language,
    'organization_name', s.organization_name, 'organization_name_local', s.organization_name_local, 'country_code', s.country_code,
    'tax_id', s.tax_id, 'city', s.city, 'address', s.address, 'website', s.website,
    'operating_regime', s.operating_regime, 'zone_name', s.zone_name, 'zone_licence_no', s.zone_licence_no,
    'org_type', s.org_type, 'legal_structure', s.legal_structure, 'legal_structure_other', s.legal_structure_other, 'trade_capacities', s.trade_capacities,
    'modules', coalesce(to_jsonb(s.modules), '[]'::jsonb),
    -- one entry per organization, the first one first: null, FORMAT (a warning) or MISSING
    'tax_problems', (select jsonb_agg(public.fn_signup_tax_problem(o.cc, o.tx) order by o.n)
       from (select 0 n, s.country_code cc, s.tax_id tx
             union all select n, x->>'country_code', x->>'tax_id' from jsonb_array_elements(coalesce(s.extra_orgs, '[]'::jsonb)) with ordinality e(x, n)) o),
    'reason', case when s.status in ('INFO','REJECTED') then s.reason end);
end $function$;

CREATE OR REPLACE FUNCTION public.fn_signup_list()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.is_super_admin() then raise exception 'Only the Portal Super Admin can see new registrations'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', s.id, 'status', s.status, 'hold_reason', s.hold_reason, 'full_name', s.full_name, 'email', s.email, 'phone', s.phone,
      'job_title', s.job_title, 'language', s.language, 'organization_name', s.organization_name, 'organization_name_local', s.organization_name_local,
      'country_code', s.country_code, 'tax_id', s.tax_id, 'city', s.city, 'address', s.address, 'website', s.website, 'modules', s.modules,
      'operating_regime', s.operating_regime, 'zone_name', s.zone_name, 'zone_licence_no', s.zone_licence_no,
      'org_type', s.org_type, 'legal_structure', s.legal_structure, 'legal_structure_other', s.legal_structure_other, 'trade_capacities', s.trade_capacities,
      'organization_id', s.organization_id, 'joined_existing', s.joined_existing, 'submitted_at', s.submitted_at,
      'requested_role', s.requested_role, 'tax_fits', public.fn_signup_tax_problem(s.country_code, s.tax_id) is null,
      'extra_orgs', (select coalesce(jsonb_agg(x || jsonb_build_object('tax_fits', public.fn_signup_tax_problem(x->>'country_code', x->>'tax_id') is null,
          'exists', (select legal_name_en from core.organizations where organization_id = (public.fn_signup_match(x->>'country_code', x->>'tax_id',
             x->>'organization_name', x->>'organization_name_local')).company)) order by n), '[]'::jsonb) from jsonb_array_elements(s.extra_orgs) with ordinality e(x, n)),
      'match', case when m.organization_id is not null then jsonb_build_object('name', m.legal_name_en, 'account', core.portal_account(m.organization_id)) end,
      'manager', (select u.full_name from users u where u.tenant_id = s.organization_id and u.portal_role = 'logistics_manager' and u.is_active limit 1))
      order by s.submitted_at)
    from organization_signups s left join core.organizations m on m.organization_id = s.match_organization
    where s.status in ('HELD','ACTIVE') and s.user_id is not null), '[]'::jsonb);
end $function$;

CREATE OR REPLACE FUNCTION public.fn_signup_activate(p_id uuid, p_existing uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare s organization_signups; v_co uuid := p_existing; v_dep uuid;
begin
  select * into s from organization_signups where id = p_id for update;
  if s.user_id is null then raise exception 'This person no longer has a sign-in'; end if;
  if exists (select 1 from users where id = s.user_id) then raise exception 'This person already belongs to an organization'; end if;
  if v_co is null then
    v_co := core.org_create(s.organization_name, s.tax_id, s.country_code, s.organization_name_local, null, s.email::text, s.phone, false);
    insert into core.org_role (org_uid, role, source) select org_uid, 'PCL', 'fn_signup_activate' from core.organizations where organization_id = v_co
    on conflict (org_uid, role) do update set active = true;
    update core.organizations set operating_regime = s.operating_regime, zone_name = s.zone_name, zone_licence_no = s.zone_licence_no where organization_id = v_co;
    perform core.fn_profile_start(v_co, to_jsonb(s));
    perform public.fn_seed_company_org(v_co);
  end if;
  select id into v_dep from departments where organization_id = v_co and lower(name) = 'logistics' and is_active limit 1;
  insert into users (id, tenant_id, role, full_name, email, phone, portal_role, department_id, language, must_change_password)
  values (s.user_id, v_co, 'OPERATOR', s.full_name, s.email, s.phone, 'stakeholder_user', v_dep, s.language, false);
  update organization_signups set status = 'ACTIVE', organization_id = v_co, joined_existing = p_existing is not null, hold_reason = null where id = p_id;
  return v_co;
end $function$;

CREATE OR REPLACE FUNCTION public.fn_signup_extra_create(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
-- Creates the further organizations of a new Logistics Director and gives the person access to them. One that already exists is never
-- linked: its name comes back, and the Portal Super Admin decides.
declare s organization_signups; x jsonb; v_co uuid; v_skip jsonb := '[]'::jsonb;
begin
  select * into s from organization_signups where id = p_id;
  perform pg_advisory_xact_lock(hashtextextended('company_signup', 7));
  for x in select e from jsonb_array_elements(s.extra_orgs) e loop
    if (public.fn_signup_match(x->>'country_code', x->>'tax_id', x->>'organization_name', x->>'organization_name_local')).company is not null then
      v_skip := v_skip || jsonb_build_array(x->>'organization_name'); continue; end if;
    v_co := core.org_create(x->>'organization_name', x->>'tax_id', x->>'country_code', x->>'organization_name_local', null, s.email::text, s.phone, false);
    insert into core.org_role (org_uid, role, source) select org_uid, 'PCL', 'fn_signup_extra_create' from core.organizations where organization_id = v_co
    on conflict (org_uid, role) do update set active = true;
    update core.organizations set operating_regime = x->>'operating_regime', zone_name = x->>'zone_name', zone_licence_no = x->>'zone_licence_no' where organization_id = v_co;
    perform core.fn_profile_start(v_co, x);
    perform public.fn_seed_company_org(v_co);
    insert into organization_module_settings (organization_id, module_code, enabled, updated_by)
    select v_co, m.code, m.is_on, auth.uid() from fn_signup_module_rows(s.modules) m on conflict (organization_id, module_code) do nothing;
    insert into director_organizations (user_id, tenant_id, granted_by, is_lm) values (s.user_id, v_co, auth.uid(), false)
    on conflict (user_id, tenant_id) do nothing;
  end loop;
  return v_skip;
end $function$;

CREATE OR REPLACE FUNCTION core.org_admin_card(o core.organizations, p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_name text := nullif(btrim(p->>'name'), ''); v_parent text; v_country text := upper(nullif(btrim(p->>'country'), ''));
begin
  if v_name is null then raise exception 'Name is required'; end if;
  if v_country is not null and not exists (select 1 from public.countries where code = v_country) then raise exception 'Unknown country %', v_country; end if;
  if nullif(p->>'org_type', '') is not null and not exists (select 1 from core.org_type where code = p->>'org_type') then raise exception 'Unknown organization type'; end if;
  -- name, country, e-mail, telephone and active: the function the managers of the organization use too
  perform public.fn_company_update(o.organization_id, jsonb_build_object('name', v_name, 'country_code', v_country, 'contact_email', p->>'email',
    'contact_phone', p->>'phone', 'is_active', coalesce((p->>'is_active')::boolean, true) or exists (
      select 1 from core.org_role r where r.org_uid = o.org_uid::text and r.role = 'PLT' and r.active)));
  select g.org_uid::text into v_parent from core.organizations g where g.organization_id = nullif(p->>'parent_id', '')::uuid;
  update core.organizations set legal_name_ar = coalesce(nullif(btrim(p->>'local'), ''), v_name), trade_name_en = nullif(btrim(p->>'trade'), ''),
    trade_name_ar = nullif(btrim(p->>'trade_local'), ''), org_type = nullif(p->>'org_type', ''), org_kind = coalesce(nullif(p->>'kind', ''), org_kind),
    parent_org_uid = v_parent, updated_at = now()
   where organization_id = o.organization_id;
  if p ?| array['legal_structure', 'legal_structure_other'] then perform core.fn_legal_structure_put(o.organization_id, p); end if;
end $function$;

CREATE OR REPLACE FUNCTION core.org_admin_detail(p_org uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'card', jsonb_build_object('id', o.organization_id, 'uid', o.org_uid, 'name', o.legal_name_en,
      'local', case when o.legal_name_ar is distinct from o.legal_name_en then o.legal_name_ar end,
      'trade', o.trade_name_en, 'trade_local', o.trade_name_ar, 'country', o.country_code, 'org_type', o.org_type, 'kind', o.org_kind, 'legal_structure', c.legal_structure, 'legal_structure_other', c.legal_structure_other,
      'email', o.contact_email, 'phone', o.contact_phone, 'is_active', o.is_active,
      'parent_id', g.organization_id, 'parent', g.legal_name_en),
    'identifiers', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'scheme', i.id_scheme, 'country', i.country_code, 'value', i.id_value)
                      order by i.id_scheme, i.created_at), '[]') from core.org_identifiers i where i.org_uid = o.org_uid::text),
    'sites', (select coalesce(jsonb_agg(jsonb_build_object('id', l.site_id, 'name', coalesce(l.name_en, l.name_ar), 'site_type', l.site_type,
                      'country', l.country_code, 'city', coalesce(c.name, l.city_name), 'address', l.address, 'place', core.fn_place_of(l.loc_code, l.place_tenant, l.place_loc),
                      'place_name', core.fn_place_name(l.loc_code, l.place_tenant, l.place_loc), 'phone', l.phone, 'email', l.email,
                      'is_hq', l.is_hq, 'is_active', l.is_active) order by l.is_hq desc, coalesce(l.name_en, l.name_ar)), '[]')
                from core.org_locations l left join public.cities c on c.id = l.city_id where l.org_uid::text = o.org_uid::text),
    'contacts', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name, 'job_title', p.job_title, 'department', p.department,
                      'phone', p.phone, 'mobile', p.mobile, 'email', p.email, 'site_id', p.site_id, 'is_main', p.is_main, 'is_active', p.is_active,
                      'kept_by', k.legal_name_en) order by p.relationship_id is not null, p.is_main desc, p.full_name), '[]')
                from public.partner_contacts p
                left join core.organization_partners r on r.id = p.relationship_id
                left join core.organizations k on k.org_uid::text = r.organization_uid::text
               where (p.relationship_id is null and p.tenant_id = o.organization_id) or r.partner_uid::text = o.org_uid::text))
    from core.organizations o
    left join core.organizations g on g.org_uid::text = o.parent_org_uid
    left join core.company_profile c on c.organization_id = o.organization_id
   where o.organization_id = p_org
$function$;

-- 7. Rights ----------------------------------------------------------------------------------------------------------------------------
revoke all on function public.fn_company_lists(text), public.fn_module_levels(text, text), core.fn_profile_ok(text, text, text), core.fn_profile_start(uuid, jsonb), core.fn_legal_structure_put(uuid, jsonb), public.fn_company_profile_get(uuid),
  public.fn_company_profile_save(uuid, jsonb), core.fn_capacities_for(uuid, text), public.fn_capacities_of(uuid), ops.trg_shipment_capacity(), public.fn_shipment_capacity(uuid), public.fn_shipment_capacity_save(uuid, text) from public, anon, authenticated;
grant execute on function public.fn_company_lists(text), public.fn_module_levels(text, text), public.fn_company_profile_get(uuid), public.fn_company_profile_save(uuid, jsonb), public.fn_shipment_capacity(uuid), public.fn_shipment_capacity_save(uuid, text) to authenticated, service_role;
-- the form saves the regime with the rest of the profile
revoke execute on function public.fn_operating_regime_save(uuid, text, text, text) from authenticated;

select public.fn_app_change_note('Settings', 'ALL SETTINGS has the card COMPANY PROFILE: main business, operating regime and zone, legal structure, the capacities in which the organization imports and exports, and the numbers and expiry dates of the importers and exporters registers. The Logistics Manager fills it in.');
select public.fn_app_change_note('Registration', 'A new organization chooses its main business, and in Egypt its legal structure. The main business proposes the import and export capacities, and the form proposes the compliance modules that belong to such a company.');
select public.fn_app_change_note('Shipments', 'A FIN or FOU carries one import or export capacity, such as Import for Production. It is filled in when only one fits, the Logistics team can change it on the shipment, and the customs file proposes the purpose that belongs to it.');
