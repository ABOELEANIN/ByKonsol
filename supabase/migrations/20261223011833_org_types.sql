-- What an organization IS (manufacturer, bank, government ...): one type per organization, from the owner's list of ten.
-- What it DOES for another organization (vendor, customer, carrier ...) stays in core.org_role and core.organization_partner_roles.
set local lock_timeout = '3s';

create table core.org_type (
  code text primary key check (code ~ '^[A-Z]{3}$'),
  sort integer not null,
  name_en text not null,
  name_ar text not null,
  name_tr text not null,
  name_fr text not null,
  name_es text not null,
  name_zh text not null,
  name_de text not null,
  name_hi text not null,
  name_pt text not null,
  name_ja text not null,
  name_ru text not null,
  name_ko text not null,
  is_active boolean not null default true
);
comment on table core.org_type is 'Organization types: what an organization is. Names in 12 languages.';
alter table core.org_type enable row level security;
create policy read_all on core.org_type for select to authenticated using (true);
grant select on core.org_type to authenticated, service_role;
select audit.fn_attach('core.org_type');

insert into core.org_type (code, sort, name_en, name_ar, name_tr, name_fr, name_es, name_zh, name_de, name_hi, name_pt, name_ja, name_ru, name_ko) values
  ('MFG', 10, 'Manufacturing Company', 'شركة تصنيع', 'Üretim Şirketi', 'Entreprise de fabrication', 'Empresa manufacturera', '制造企业', 'Produktionsunternehmen', 'विनिर्माण कंपनी', 'Empresa de manufatura', '製造会社', 'Производственная компания', '제조 회사'),
  ('TRD', 20, 'Trading Company', 'شركة تجارية', 'Ticaret Şirketi', 'Société de négoce', 'Empresa comercializadora', '贸易公司', 'Handelsunternehmen', 'व्यापारिक कंपनी', 'Empresa comercial', '商社', 'Торговая компания', '무역 회사'),
  ('SVC', 30, 'Service Provider Company', 'شركة مقدمة خدمات', 'Hizmet Sağlayıcı Şirket', 'Entreprise prestataire de services', 'Empresa proveedora de servicios', '服务提供商', 'Dienstleistungsunternehmen', 'सेवा प्रदाता कंपनी', 'Empresa prestadora de serviços', 'サービス提供会社', 'Компания — поставщик услуг', '서비스 제공 회사'),
  ('LSP', 40, 'Logistics Provider Company', 'شركة مقدمة خدمات لوجستية', 'Lojistik Hizmet Sağlayıcı Şirket', 'Prestataire logistique', 'Empresa proveedora de logística', '物流服务商', 'Logistikdienstleister', 'लॉजिस्टिक्स प्रदाता कंपनी', 'Empresa prestadora de logística', '物流会社', 'Логистическая компания', '물류 회사'),
  ('GOV', 50, 'Governmental Authority', 'جهة حكومية', 'Devlet Kurumu', 'Autorité gouvernementale', 'Autoridad gubernamental', '政府机构', 'Regierungsbehörde', 'सरकारी प्राधिकरण', 'Autoridade governamental', '政府機関', 'Государственный орган', '정부 기관'),
  ('NGO', 60, 'Non-Governmental Organization', 'منظمة غير حكومية', 'Sivil Toplum Kuruluşu', 'Organisation non gouvernementale', 'Organización no gubernamental', '非政府组织', 'Nichtregierungsorganisation', 'गैर-सरकारी संगठन', 'Organização não governamental', '非政府組織', 'Неправительственная организация', '비정부 기구'),
  ('NPO', 70, 'Non-Profit Organization', 'منظمة غير ربحية', 'Kâr Amacı Gütmeyen Kuruluş', 'Organisation à but non lucratif', 'Organización sin fines de lucro', '非营利组织', 'Gemeinnützige Organisation', 'गैर-लाभकारी संगठन', 'Organização sem fins lucrativos', '非営利団体', 'Некоммерческая организация', '비영리 단체'),
  ('BNK', 80, 'Bank', 'بنك', 'Banka', 'Banque', 'Banco', '银行', 'Bank', 'बैंक', 'Banco', '銀行', 'Банк', '은행'),
  ('IGO', 90, 'Independent Government Organization', 'هيئة حكومية مستقلة', 'Bağımsız Kamu Kuruluşu', 'Organisme public indépendant', 'Organismo público independiente', '独立政府机构', 'Unabhängige staatliche Organisation', 'स्वतंत्र सरकारी संगठन', 'Organização governamental independente', '独立政府機関', 'Независимая государственная организация', '독립 정부 기관'),
  ('FGE', 100, 'Foreign Government Entity', 'جهة حكومية أجنبية', 'Yabancı Devlet Kurumu', 'Entité gouvernementale étrangère', 'Entidad gubernamental extranjera', '外国政府机构', 'Ausländische Regierungsstelle', 'विदेशी सरकारी इकाई', 'Entidade governamental estrangeira', '外国政府機関', 'Учреждение иностранного государства', '외국 정부 기관');

alter table core.organizations add column org_type text references core.org_type(code) on update cascade;
create index organizations_org_type_idx on core.organizations (org_type);
comment on column core.organizations.org_type is 'What the organization is (core.org_type). Empty = not known yet.';

-- The type that follows from a role. A vendor or a customer can be anything, so those give none.
create function core.org_type_of_role(p_role text) returns text
language sql immutable set search_path to 'core', 'pg_temp' as $$
  select case when p_role in ('LSP', 'CRR', 'TRK', 'BRK', 'WHS', 'PTO') then 'LSP'
              when p_role in ('INS', 'INP') then 'SVC'
              when p_role in ('BNK', 'GOV', 'NGO') then p_role
              when p_role = 'EMB' then 'FGE' end
$$;
revoke all on function core.org_type_of_role(text) from public;

-- An organization without a type gets it from its role; a type that a person chose is never changed.
create function core.trg_org_type_from_role() returns trigger
language plpgsql security definer set search_path to 'core', 'pg_temp' as $$
begin
  update core.organizations set org_type = core.org_type_of_role(new.role)
   where org_uid = new.org_uid and org_type is null and core.org_type_of_role(new.role) is not null;
  return null;
end $$;
revoke all on function core.trg_org_type_from_role() from public;
create trigger trg_40_org_type after insert on core.org_role for each row execute function core.trg_org_type_from_role();

-- The organizations of today: from the role, then from the category "manufacturer" that a client gave it.
update core.organizations o set org_type = x.ty
  from (select org_uid, min(core.org_type_of_role(role)) ty from core.org_role where active group by org_uid
        having count(distinct core.org_type_of_role(role)) = 1) x
 where x.org_uid = o.org_uid;
update core.organizations o set org_type = 'MFG'
 where o.org_type is null and exists (select 1 from core.organization_partners p
   where p.partner_uid = o.org_uid and p.custom_fields ->> 'PCT_CODE' in ('MFR', 'MLC'));

-- The list for the screens, names in the language of the viewer
create function public.fn_org_types(p_lang text default 'en') returns table (code text, name text)
language sql stable security definer set search_path to 'core', 'pg_temp' as $$
  select t.code, coalesce(to_jsonb(t) ->> ('name_' || lower(left(p_lang, 2))), t.name_en)
    from core.org_type t where t.is_active and auth.uid() is not null order by t.sort
$$;
revoke all on function public.fn_org_types(text) from public;
grant execute on function public.fn_org_types(text) to authenticated, service_role;

-- The type of the given organizations, for those the person may see
create function public.fn_org_type_of(p_ids uuid[]) returns table (id uuid, org_type text)
language sql stable security definer set search_path to 'core', 'public', 'pg_temp' as $$
  select o.company_id, o.org_type from core.organizations o
   where o.company_id = any(p_ids) and o.org_type is not null
     and (coalesce(public.is_platform_admin(), false) or o.company_id in (select public.fn_visible_company_ids()))
$$;
revoke all on function public.fn_org_type_of(uuid[]) from public;
grant execute on function public.fn_org_type_of(uuid[]) to authenticated, service_role;

create function public.fn_org_type_set(p_company uuid, p_type text) returns void
language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
begin
  if auth.uid() is null or not coalesce(public.fn_can_edit_org(p_company), false) then raise exception 'Not allowed'; end if;
  if nullif(p_type, '') is not null and not exists (select 1 from core.org_type where code = p_type and is_active) then
    raise exception 'Unknown organization type'; end if;
  update core.organizations set org_type = nullif(p_type, ''), updated_at = now() where company_id = p_company;
end $$;
revoke all on function public.fn_org_type_set(uuid, text) from public;
grant execute on function public.fn_org_type_set(uuid, text) to authenticated, service_role;

-- The External Organizations page: show, choose and filter by type. The two functions get one argument more at the end, so
-- the app in production keeps working with them.
drop function public.fn_pv2_counts(uuid, text);
CREATE OR REPLACE FUNCTION public.fn_pv2_counts(p_tenant uuid DEFAULT NULL::uuid, p_role text DEFAULT NULL::text, p_type text DEFAULT NULL::text)
 RETURNS json
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select case when fn_has_perm('partners.view') then json_build_object(
    'total', (select count(*) from partner_relationships where tenant_id=fn_pv2_tenant(p_tenant)),
    'roles', (select coalesce(json_object_agg(role_type, n),'{}'::json) from (select rr.role_type, count(distinct rr.relationship_id) n from relationship_roles rr where rr.tenant_id=fn_pv2_tenant(p_tenant) and rr.is_active group by 1) x),
    'countries', (select coalesce(json_agg(json_build_object('code',cc,'name',coalesce(ct.name,cc),'n',n) order by n desc),'[]'::json) from (
        select c.country_code cc, count(*) n from partner_relationships pr join core.organizations c on c.company_id=pr.partner_org_id
        where pr.tenant_id=fn_pv2_tenant(p_tenant)
          and (p_role is null or exists (select 1 from relationship_roles rr where rr.relationship_id=pr.id and rr.role_type=p_role and rr.is_active))
          and (p_type is null or coalesce(c.org_type, 'NONE') = p_type)
        group by 1) x left join countries ct on ct.code=x.cc),
    -- how many of each organization type, for the chosen role; NONE = no type yet
    'types', (select coalesce(json_object_agg(ty, n),'{}'::json) from (
        select coalesce(c.org_type, 'NONE') ty, count(*) n from partner_relationships pr join core.organizations c on c.company_id=pr.partner_org_id
        where pr.tenant_id=fn_pv2_tenant(p_tenant)
          and (p_role is null or exists (select 1 from relationship_roles rr where rr.relationship_id=pr.id and rr.role_type=p_role and rr.is_active))
        group by 1) x),
    'pending', (select count(*) from partner_relationships where tenant_id=fn_pv2_tenant(p_tenant) and approval_status='pending'),
    'review', case when is_platform_admin() then (select count(*) from partner_review_queue where status='open') end
  ) end
$function$;
revoke all on function public.fn_pv2_counts(uuid, text, text) from public;
grant execute on function public.fn_pv2_counts(uuid, text, text) to authenticated, service_role;

drop function public.fn_pv2_list(uuid, text, text, text, text, integer);
CREATE OR REPLACE FUNCTION public.fn_pv2_list(p_tenant uuid DEFAULT NULL::uuid, p_role text DEFAULT NULL::text, p_country text DEFAULT NULL::text, p_q text DEFAULT NULL::text, p_after text DEFAULT NULL::text, p_limit integer DEFAULT 100, p_type text DEFAULT NULL::text)
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_t uuid := fn_pv2_tenant(p_tenant); v json;
begin
  if not fn_has_perm('partners.view') then raise exception 'Not allowed'; end if;
  with base as (
    select pr.id, pr.partner_code, coalesce(pr.alias, c.legal_name_en) as name, c.legal_name_en as legal_name, case when c.legal_name_ar is distinct from c.legal_name_en then c.legal_name_ar end as legal_name_local, c.country_code, c.org_type,
           pr.is_active, pr.approval_status,
           coalesce((select array_agg(distinct rr.role_type) from relationship_roles rr where rr.relationship_id=pr.id and rr.is_active and (rr.valid_to is null or rr.valid_to>=current_date)), '{}') roles,
           (select count(*) from sites s where s.org_id=c.company_id) sites,
           (select count(*) from partner_contacts pc where pc.relationship_id=pr.id) contacts,
           exists (select 1 from tenants t where t.id=c.company_id) is_tenant,
           (select tc.status from tenant_connections tc where tc.relationship_id=pr.id) connection
    from partner_relationships pr join core.organizations c on c.company_id=pr.partner_org_id
    where pr.tenant_id=v_t
      and (p_country is null or c.country_code=p_country)
      and (p_q is null or p_q='' or pr.partner_code ilike '%'||p_q||'%' or c.legal_name_en ilike '%'||p_q||'%' or coalesce(pr.alias,'') ilike '%'||p_q||'%' or coalesce(c.legal_name_ar,'') ilike '%'||p_q||'%'
           or exists (select 1 from org_identifiers i where i.org_id=c.company_id and i.value ilike regexp_replace(p_q,'[^0-9A-Za-z]','','g')||'%'))
      and (p_role is null or exists (select 1 from relationship_roles rr where rr.relationship_id=pr.id and rr.role_type=p_role and rr.is_active))
      and (p_type is null or coalesce(c.org_type, 'NONE') = p_type)
      and (p_after is null or pr.partner_code > p_after)
    order by pr.partner_code
    limit least(greatest(p_limit,1),500)
  )
  select json_build_object('rows', coalesce(json_agg(b order by b.partner_code),'[]'::json),
                           'next', case when count(*) >= least(greatest(p_limit,1),500) then max(b.partner_code) end)
  into v from base b;
  return v;
end $function$;
revoke all on function public.fn_pv2_list(uuid, text, text, text, text, integer, text) from public;
grant execute on function public.fn_pv2_list(uuid, text, text, text, text, integer, text) to authenticated, service_role;

CREATE OR REPLACE FUNCTION public.fn_pv2_detail(p_rel uuid)
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare pr partner_relationships; v json;
begin
  select * into pr from partner_relationships where id=p_rel;
  if pr.id is null or not (is_platform_admin() or (pr.tenant_id=current_tenant_id() and fn_has_perm('partners.view'))) then raise exception 'Not found'; end if;
  select json_build_object(
    'relationship', to_json(pr),
    'org', (select json_build_object('id',c.company_id,'name',c.legal_name_en,'legal_name_local',case when c.legal_name_ar is distinct from c.legal_name_en then c.legal_name_ar end,'country_code',c.country_code,'org_type',c.org_type,'verification',case when c.status = 'VERIFIED' then 'verified' else 'unverified' end,
                    'is_tenant', exists (select 1 from tenants t where t.id=c.company_id), 'parent', (select p.legal_name_en from core.organizations p where p.org_uid=c.parent_org_uid)) from core.organizations c where c.company_id=pr.partner_org_id),
    'identifiers', (select coalesce(json_agg(json_build_object('id',i.id,'type',i.id_type,'country',i.country_code,'value',i.value) order by i.id_type),'[]'::json) from org_identifiers i where i.org_id=pr.partner_org_id),
    'roles', (select coalesce(json_agg(json_build_object('id',rr.id,'role_type',rr.role_type,'valid_from',rr.valid_from,'valid_to',rr.valid_to,'is_active',rr.is_active,'details',rr.details,
               'terms',(select coalesce(json_agg(json_build_object('id',t.id,'currency',t.currency,'incoterm',t.incoterm,'payment_terms',t.payment_terms,'valid_from',t.valid_from,'valid_to',t.valid_to) order by t.valid_from desc),'[]'::json) from role_terms t where t.role_id=rr.id)) order by rr.role_type),'[]'::json)
             from relationship_roles rr where rr.relationship_id=pr.id),
    'sites', (select coalesce(json_agg(json_build_object('id',s.id,'name',s.name,'site_type',s.site_type,'city',(select name from cities where id=s.city_id),'country_code',s.country_code,'address',s.address,'is_hq',s.is_hq,'is_active',s.is_active) order by s.is_hq desc, s.name),'[]'::json) from sites s where s.org_id=pr.partner_org_id),
    'contacts', (select coalesce(json_agg(json_build_object('id',c.id,'full_name',c.full_name,'department',c.department,'job_title',c.job_title,'is_main',c.is_main,'site_id',c.site_id,'user_id',c.user_id,
               'phones',(select coalesce(json_agg(cp.value),'[]'::json) from contact_points cp where cp.owner_type='contact' and cp.owner_id=c.id and cp.channel in ('phone','mobile','whatsapp')),
               'emails',(select coalesce(json_agg(cp.value),'[]'::json) from contact_points cp where cp.owner_type='contact' and cp.owner_id=c.id and cp.channel='email')) order by c.is_main desc, c.full_name),'[]'::json)
             from partner_contacts c where c.relationship_id=pr.id),
    'connection', (select to_json(tc) from tenant_connections tc where tc.relationship_id=pr.id),
    'can_edit', fn_has_perm('partners.edit') and (is_platform_admin() or pr.tenant_id=current_tenant_id()),
    'can_edit_org', fn_can_edit_org(pr.partner_org_id)
  ) into v;
  return v;
end $function$;

CREATE OR REPLACE FUNCTION public.fn_pv2_save_partner(p jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_t uuid := fn_pv2_tenant(nullif(p->>'tenant_id','')::uuid);
  v_rel uuid := nullif(p->>'rel_id','')::uuid; v_org uuid; v_code text;
  v_tax text := regexp_replace(coalesce(p->>'tax',''),'[^0-9A-Za-z]','','g');
  v_cnt text := upper(nullif(p->>'country',''));
  v_can_edit boolean := fn_has_perm('partners.edit');
  v_roles text[] := coalesce((select array_agg(x) from jsonb_array_elements_text(coalesce(p->'roles','[]'::jsonb)) x), '{}');
  v_type text := nullif(p->>'org_type','');
  r text;
begin
  if not (v_can_edit or fn_has_perm('partners.view')) then raise exception 'Not allowed'; end if;
  if not is_platform_admin() and exists (select 1 from unnest(v_roles) x join role_types rt on rt.code=x where rt.portal_only) then
    raise exception 'Bank, government, NGO and embassy organizations are managed by the Portal Team';
  end if;
  if v_cnt is not null and not exists (select 1 from countries where code=v_cnt) then raise exception 'Unknown country %', v_cnt; end if;

  if v_type is not null and not exists (select 1 from core.org_type where code=v_type) then raise exception 'Unknown organization type'; end if;

  if v_rel is null then
    if coalesce(trim(p->>'name'),'')='' then raise exception 'Name is required'; end if;
    if v_tax <> '' and v_cnt is not null then
      select org_id into v_org from org_identifiers where id_type='TAX' and country_code=v_cnt and value=v_tax limit 1;
    end if;
    if v_org is null then
      v_org := core.org_create(trim(p->>'name'), case when v_cnt is not null then nullif(p->>'tax','') end, v_cnt, nullif(p->>'legal_name_local',''), v_t);
      -- an organization that already exists keeps its own type
      if v_type is not null then update core.organizations set org_type = v_type where company_id = v_org; end if;
    end if;
    if exists (select 1 from partner_relationships where tenant_id=v_t and partner_org_id=v_org) then
      raise exception 'This organization is already an external organization (%)', (select partner_code from partner_relationships where tenant_id=v_t and partner_org_id=v_org);
    end if;
    v_code := coalesce(nullif(trim(p->>'partner_code'),''), fn_pv2_next_code(v_t, coalesce(v_roles[1],'VND')));
    insert into partner_relationships(tenant_id, entity_id, partner_org_id, partner_code, alias, approval_status, is_active)
    values (v_t, (select id from tenant_entities where tenant_id=v_t and is_main), v_org, v_code, nullif(p->>'alias',''),
            case when v_can_edit then 'approved' else 'pending' end, coalesce((p->>'is_active')::boolean, true))
    returning id into v_rel;
  else
    select partner_org_id into v_org from partner_relationships where id=v_rel and (tenant_id=v_t or is_platform_admin());
    if v_org is null then raise exception 'Not found'; end if;
    if not v_can_edit then raise exception 'Not allowed'; end if;
    update partner_relationships set alias = coalesce(p->>'alias', alias), is_active = coalesce((p->>'is_active')::boolean, is_active),
      partner_code = coalesce(nullif(trim(p->>'partner_code'),''), partner_code), updated_at=now() where id=v_rel;
    if fn_can_edit_org(v_org) then
      perform core.org_set_country(v_org, v_cnt);
      update core.organization_partners cp set display_name = trim(p->>'name')
        from core.organizations o where o.company_id = v_org and cp.partner_uid = o.org_uid and cp.display_name = o.legal_name_en
         and nullif(trim(p->>'name'),'') is not null;
      update core.organizations set legal_name_en = coalesce(nullif(trim(p->>'name'),''), legal_name_en),
        legal_name_ar = coalesce(nullif(p->>'legal_name_local',''), case when legal_name_ar = legal_name_en then coalesce(nullif(trim(p->>'name'),''), legal_name_en) else legal_name_ar end),
        org_type = case when p ? 'org_type' then v_type else org_type end,
        updated_at = now() where company_id = v_org;
      if v_tax <> '' and coalesce(v_cnt,(select country_code::text from core.organizations where company_id=v_org)) is not null then
        insert into org_identifiers(org_id,id_type,country_code,value) values (v_org,'TAX',coalesce(v_cnt,(select country_code::text from core.organizations where company_id=v_org)),v_tax);
      end if;
    end if;
  end if;

  foreach r in array v_roles loop
    if r in (select code from role_types) and not exists (select 1 from relationship_roles where relationship_id=v_rel and role_type=r and is_active) then
      insert into relationship_roles(relationship_id, tenant_id, role_type) values (v_rel, v_t, r);
    end if;
  end loop;
  return v_rel;
end $function$;

-- New texts in the languages that come from the database (the other five are in src/infra/i18n/dict).
insert into public.name_translations (en, kind, source, de, hi, pt, ja, ru, ko)
select v.* from (values
  ('Organization type', 'dict', 'orgtype', 'Organisationstyp', 'संगठन का प्रकार', 'Tipo de organização', '組織の種類', 'Тип организации', '조직 유형'),
  ('ORGANIZATION TYPE', 'dict', 'orgtype', 'ORGANISATIONSTYP', 'संगठन का प्रकार', 'TIPO DE ORGANIZAÇÃO', '組織の種類', 'ТИП ОРГАНИЗАЦИИ', '조직 유형'),
  ('All organization types', 'dict', 'orgtype', 'Alle Organisationstypen', 'सभी संगठन प्रकार', 'Todos os tipos de organização', 'すべての組織の種類', 'Все типы организаций', '모든 조직 유형'),
  ('No type yet', 'dict', 'orgtype', 'Noch kein Typ', 'अभी कोई प्रकार नहीं', 'Ainda sem tipo', '種類は未設定', 'Тип ещё не указан', '아직 유형 없음')
) v(en, kind, source, de, hi, pt, ja, ru, ko)
on conflict do nothing;
