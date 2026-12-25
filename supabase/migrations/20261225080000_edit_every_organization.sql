-- The Portal Super Admin and the Portal Admin change the details of every organization in core.organizations: Portal Customers,
-- External Organizations and those of the general directory. Names, country, type and group, its identifiers, addresses and contacts.
set local lock_timeout = '3s';

-- A contact is kept by a customer about an external organization (relationship_id), or it is the organization's own
-- (no relationship, tenant_id = the organization itself).
alter table public.partner_contacts alter column relationship_id drop not null;
comment on column public.partner_contacts.relationship_id is 'The link in core.organization_partners the contact belongs to. Empty = the organization''s own contact, tenant_id is the organization.';

-- 1. What is shown and changed
create function core.org_admin_detail(p_org uuid) returns jsonb
language sql stable security definer set search_path to '' as $function$
  select jsonb_build_object(
    'card', jsonb_build_object('id', o.organization_id, 'uid', o.org_uid, 'name', o.legal_name_en,
      'local', case when o.legal_name_ar is distinct from o.legal_name_en then o.legal_name_ar end,
      'trade', o.trade_name_en, 'trade_local', o.trade_name_ar, 'country', o.country_code, 'org_type', o.org_type, 'kind', o.org_kind,
      'email', o.contact_email, 'phone', o.contact_phone, 'is_active', o.is_active,
      'parent_id', g.organization_id, 'parent', g.legal_name_en),
    'identifiers', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'scheme', i.id_scheme, 'country', i.country_code, 'value', i.id_value)
                      order by i.id_scheme, i.created_at), '[]') from core.org_identifiers i where i.org_uid = o.org_uid::text),
    'sites', (select coalesce(jsonb_agg(jsonb_build_object('id', l.site_id, 'name', coalesce(l.name_en, l.name_ar), 'site_type', l.site_type,
                      'country', l.country_code, 'city', coalesce(c.name, l.city_name), 'address', l.address, 'phone', l.phone, 'email', l.email,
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
   where o.organization_id = p_org
$function$;

-- 2. One function for each part
create function core.org_admin_card(o core.organizations, p jsonb) returns void
language plpgsql security definer set search_path to '' as $function$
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
end $function$;

create function core.org_admin_identifier(o core.organizations, p jsonb) returns void
language plpgsql security definer set search_path to '' as $function$
declare v_id uuid := nullif(p->>'id', '')::uuid; v_value text := nullif(btrim(p->>'value'), ''); v_scheme text := p->>'scheme';
        v_country text := coalesce(upper(nullif(btrim(p->>'country'), '')), o.country_code::text);
begin
  if v_value is null or public.md_norm_tax(v_value) is null then raise exception 'The number is required'; end if;
  if not exists (select 1 from public.countries where code = v_country) then raise exception 'Unknown country %', v_country; end if;
  if v_scheme in ('TAX', 'VAT', 'LEGACY') and exists (select 1 from core.orgs_by_tax(v_country, v_value) x where x <> o.organization_id) then
    raise exception 'An organization with Tax ID % already exists', v_value using errcode = '23505'; end if;
  if exists (select 1 from core.org_identifiers i where i.org_uid = o.org_uid::text and i.id_scheme = v_scheme and i.id is distinct from v_id
              and public.md_norm_tax(i.id_value) = public.md_norm_tax(v_value)) then
    raise exception 'The organization already has this number'; end if;
  if exists (select 1 from core.org_identifiers i where i.org_uid <> o.org_uid::text and i.id_scheme = v_scheme and i.id_value_norm = public.md_norm_tax(v_value)) then
    raise exception 'Another organization already has this number'; end if;
  if v_id is null then
    insert into core.org_identifiers (org_uid, id_scheme, id_value, country_code) values (o.org_uid::text, v_scheme, v_value, v_country);
  else
    update core.org_identifiers set id_scheme = v_scheme, id_value = v_value, country_code = v_country,
      verified_at = case when id_scheme = v_scheme and id_value = v_value then verified_at end
     where id = v_id and org_uid = o.org_uid::text;
    if not found then raise exception 'Not found'; end if;
  end if;
end $function$;

create function core.org_admin_site(o core.organizations, p jsonb) returns void
language plpgsql security definer set search_path to '' as $function$
declare v_id uuid := nullif(p->>'id', '')::uuid; v_name text := nullif(btrim(p->>'name'), ''); v_city text := nullif(btrim(p->>'city'), '');
        v_country text := upper(nullif(btrim(p->>'country'), '')); v_type text := nullif(p->>'site_type', ''); v_city_id uuid;
begin
  if v_name is null then raise exception 'Name is required'; end if;
  if v_country is not null and not exists (select 1 from public.countries where code = v_country) then raise exception 'Unknown country %', v_country; end if;
  select c.id into v_city_id from public.cities c where c.country_code = v_country and lower(c.name) = lower(v_city) limit 1;
  if v_id is null then
    v_id := gen_random_uuid();
    insert into core.org_locations (site_id, org_uid, name_ar, name_en) values (v_id, o.org_uid, v_name, v_name);
  elsif not exists (select 1 from core.org_locations where site_id = v_id and org_uid::text = o.org_uid::text) then raise exception 'Not found'; end if;
  update core.org_locations set name_ar = case when name_ar = coalesce(name_en, name_ar) then v_name else name_ar end, name_en = v_name,
    site_kind = case when site_type is not distinct from v_type and site_kind is not null then site_kind else
      case v_type when 'WHS' then 'WAREHOUSE' when 'FAC' then 'FACTORY' when 'TRM' then 'PORT' when 'HQ' then 'OFFICE' when 'BRN' then 'OFFICE'
                  when 'REG' then 'OFFICE' when 'OFF' then 'OFFICE' end end,
    site_type = v_type, country_code = v_country, city_id = v_city_id, city_name = v_city, address = nullif(btrim(p->>'address'), ''),
    phone = nullif(btrim(p->>'phone'), ''), email = nullif(btrim(p->>'email'), ''), is_hq = coalesce((p->>'is_hq')::boolean, false),
    is_active = coalesce((p->>'is_active')::boolean, true)
   where site_id = v_id;
end $function$;

create function core.org_admin_contact(o core.organizations, p jsonb) returns void
language plpgsql security definer set search_path to '' as $function$
declare v_id uuid := nullif(p->>'id', '')::uuid; v_name text := nullif(btrim(p->>'name'), ''); v_site uuid := nullif(p->>'site_id', '')::uuid;
begin
  if v_name is null then raise exception 'Name is required'; end if;
  if v_site is not null and not exists (select 1 from core.org_locations where site_id = v_site and org_uid::text = o.org_uid::text) then raise exception 'Not found'; end if;
  if v_id is null then
    v_id := gen_random_uuid();
    insert into public.partner_contacts (id, tenant_id, full_name) values (v_id, o.organization_id, v_name);
  elsif not core.org_admin_has_contact(o, v_id) then raise exception 'Not found'; end if;
  update public.partner_contacts set full_name = v_name, job_title = nullif(btrim(p->>'job_title'), ''), department = nullif(btrim(p->>'department'), ''),
    phone = nullif(btrim(p->>'phone'), ''), mobile = nullif(btrim(p->>'mobile'), ''), email = nullif(btrim(p->>'email'), ''), site_id = v_site,
    is_main = coalesce((p->>'is_main')::boolean, false), is_active = coalesce((p->>'is_active')::boolean, true)
   where id = v_id;
end $function$;

create function core.org_admin_has_contact(o core.organizations, p_id uuid) returns boolean
language sql stable security definer set search_path to '' as $function$
  select exists (select 1 from public.partner_contacts p left join core.organization_partners r on r.id = p.relationship_id
                  where p.id = p_id and ((p.relationship_id is null and p.tenant_id = o.organization_id) or r.partner_uid::text = o.org_uid::text))
$function$;

-- 3. What the screen calls. Each answer is the organization as it is now.
create function core.org_admin_open(p_org uuid) returns core.organizations
language plpgsql stable security definer set search_path to '' as $function$
declare o core.organizations;
begin
  if not coalesce(public.is_platform_admin(), false) then raise exception 'Not allowed'; end if;
  select * into o from core.organizations where organization_id = p_org;
  if not found then raise exception 'Organization not found'; end if;
  return o;
end $function$;

create function public.fn_org_admin_get(p_org uuid) returns jsonb
language plpgsql stable security definer set search_path to '' as $function$
begin
  perform core.org_admin_open(p_org);
  return core.org_admin_detail(p_org);
end $function$;

create function public.fn_org_admin_save(p_org uuid, p_part text, p jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $function$
declare o core.organizations := core.org_admin_open(p_org);
begin
  if p_part = 'card' then perform core.org_admin_card(o, p);
  elsif p_part = 'identifiers' then perform core.org_admin_identifier(o, p);
  elsif p_part = 'sites' then perform core.org_admin_site(o, p);
  elsif p_part = 'contacts' then perform core.org_admin_contact(o, p);
  else raise exception 'Not found'; end if;
  return core.org_admin_detail(p_org);
end $function$;

create function public.fn_org_admin_delete(p_org uuid, p_part text, p_id uuid) returns jsonb
language plpgsql security definer set search_path to '' as $function$
declare o core.organizations := core.org_admin_open(p_org);
begin
  if p_part = 'identifiers' then
    delete from core.org_identifiers where id = p_id and org_uid = o.org_uid::text;
  elsif p_part = 'sites' and exists (select 1 from core.org_locations where site_id = p_id and org_uid::text = o.org_uid::text) then
    -- the people there stay, without a site
    update public.partner_contacts set site_id = null where site_id = p_id;
    delete from core.org_locations where site_id = p_id;
  elsif p_part = 'contacts' and core.org_admin_has_contact(o, p_id) then
    delete from public.partner_contacts where id = p_id;
  else raise exception 'Not found'; end if;
  if not found then raise exception 'Not found'; end if;
  return core.org_admin_detail(p_org);
end $function$;

-- Every organization by a part of its name or by a number, also those that nobody works with yet
create function public.fn_org_admin_find(p_q text) returns table (id uuid, name text, tax_id text, country_code text, company_type text, is_active boolean)
language plpgsql stable security definer set search_path to '' as $function$
declare v_q text := btrim(coalesce(p_q, '')); v_like text; v_norm text := public.md_norm_tax(p_q);
begin
  if not coalesce(public.is_platform_admin(), false) then raise exception 'Not allowed'; end if;
  if length(v_q) < 2 then return; end if;
  v_like := '%' || replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  return query
  select o.organization_id, o.legal_name_en, core.org_tax(o.organization_id), o.country_code::text,
         case core.portal_account(o.organization_id) when 'platform' then 'customer' when 'customer' then 'customer' when 'partner' then 'stakeholder' end, o.is_active
    from core.organizations o
   where o.legal_name_en ilike v_like or o.legal_name_ar ilike v_like or o.trade_name_en ilike v_like or o.trade_name_ar ilike v_like
      or exists (select 1 from core.org_identifiers i where i.org_uid = o.org_uid::text and i.id_value_norm = v_norm)
   order by lower(o.legal_name_en) not like lower(v_q) || '%', o.legal_name_en
   limit 50;
end $function$;

-- The choices of the form, named in the language of the person
create function public.fn_org_admin_lists(p_lang text) returns jsonb
language plpgsql stable security definer set search_path to '' as $function$
begin
  if not coalesce(public.is_platform_admin(), false) then raise exception 'Not allowed'; end if;
  return jsonb_build_object(
    'countries', (select jsonb_agg(jsonb_build_object('value', c.code, 'label', c.name) order by c.name)
                    from (select n.cnt_code code, coalesce(to_jsonb(n) ->> ('cnt_name_' || lower(left(p_lang, 2))), n.cnt_name) name from md.cnt n where n.active) c),
    'site_types', (select jsonb_agg(jsonb_build_object('value', c.code, 'label', c.name) order by c.name)
                    from (select s.sty_code code, coalesce(to_jsonb(s) ->> ('sty_name_' || lower(left(p_lang, 2))), s.sty_name) name from md.sty s) c));
end $function$;

revoke all on function core.org_admin_detail(uuid), core.org_admin_card(core.organizations, jsonb), core.org_admin_identifier(core.organizations, jsonb),
  core.org_admin_site(core.organizations, jsonb), core.org_admin_contact(core.organizations, jsonb), core.org_admin_has_contact(core.organizations, uuid),
  core.org_admin_open(uuid), public.fn_org_admin_get(uuid), public.fn_org_admin_save(uuid, text, jsonb), public.fn_org_admin_delete(uuid, text, uuid),
  public.fn_org_admin_find(text), public.fn_org_admin_lists(text) from public, anon, authenticated;
grant execute on function public.fn_org_admin_get(uuid), public.fn_org_admin_save(uuid, text, jsonb), public.fn_org_admin_delete(uuid, text, uuid),
  public.fn_org_admin_find(text), public.fn_org_admin_lists(text) to authenticated, service_role;

select public.fn_app_change_note('Organizations', 'On the page /platform/organizations the Portal Super Admin and the Portal Admin open EDIT DETAILS on any organization, a Portal Customer, an External Organization or one of the general directory, and change its names, country, type, group, e-mail and telephone, its identifiers (tax ID, commercial register and others), its addresses and its contacts. The search field there also finds the organizations of the general directory.');
