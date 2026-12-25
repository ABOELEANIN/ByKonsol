-- Extra columns in five lists of Master Data: customers (CUS), vendors (VND), logistics providers (LSP), external organizations (PRT)
-- and Goods & Services (ITM). The values stay where the record is: core.organization_partner_roles.details,
-- core.organization_partners.custom_fields and goods_services.goods_services. No list gets a table of its own.
set local lock_timeout = '3s';

-- 1. Storage temperature of goods: the only two facts that had no column yet
alter table goods_services.goods_services add column storage_min_c numeric, add column storage_max_c numeric,
  add constraint item_storage_check check (storage_min_c is null or storage_max_c is null or storage_min_c <= storage_max_c);
comment on column goods_services.goods_services.storage_min_c is 'Lowest storage and transport temperature in degrees Celsius. Empty = no limit known.';
comment on column goods_services.goods_services.storage_max_c is 'Highest storage and transport temperature in degrees Celsius. Empty = no limit known.';

-- 2. What a row of a list says about one field. A key that is there counts, an empty one clears the field. A key that is missing
--    clears it only when the whole row was sent (the form leaves out what is empty); a file with fewer columns changes nothing.
create function md.whole_row() returns boolean language sql stable set search_path to '' as $f$
  select coalesce(current_setting('bk.whole_row', true), '') = '1' $f$;
create function md.typed(p_data jsonb, p_key text, p_now text) returns text language sql stable set search_path to '' as $f$
  select case when p_data ? p_key or md.whole_row() then nullif(btrim(p_data ->> p_key), '') else p_now end $f$;
create function md.typed_number(p_data jsonb, p_key text, p_now numeric) returns numeric language plpgsql stable set search_path to '' as $f$
declare v text := md.typed(p_data, p_key, p_now::text);
begin
  if v !~ '^-?[0-9]*\.?[0-9]+$' then raise exception '% must be a number', p_key using errcode = '22023'; end if;
  return v::numeric;
end $f$;


-- 3. The form of one row sends the whole row; a file does not.
CREATE OR REPLACE FUNCTION public.mdx_upsert_row(p_row jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_view boolean := (select c.relkind = 'v' from pg_class c where c.oid = 'public.mdx_rows'::regclass);
        v_at uuid[] := case when p_row ? 'assigned_tenants' then array(select jsonb_array_elements_text(coalesce(p_row->'assigned_tenants', '[]'))::uuid) end;
        v_ad uuid[] := case when p_row ? 'assigned_departments' then array(select jsonb_array_elements_text(coalesce(p_row->'assigned_departments', '[]'))::uuid) end;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if coalesce(p_row->>'row_key', '') = '' then raise exception 'The key is empty'; end if;
  if exists (select 1 from public.mdx_tables where id = (p_row->>'table_id')::uuid and code = 'LOC') then
    declare v_mode text := public.fn_order_entry_get((p_row->>'tenant_id')::uuid)->>'loc_mode'; begin
      if v_mode = 'SOURCE' and p_row->>'via' is distinct from 'source' then
        raise exception 'Locations & sites are read from a source only in this organization. Upload a file.' using errcode = '42501';
      elsif v_mode = 'MANUAL' and p_row->>'via' = 'source' then
        raise exception 'Locations & sites are entered by hand only in this organization. Uploading is switched off in Settings.' using errcode = '42501';
      end if;
    end;
  end if;
  if v_view then
    -- the form shows every column, so what is missing was emptied
    perform set_config('bk.whole_row', case when p_row ->> 'via' is distinct from 'source' then '1' else '' end, true);
    insert into public.mdx_rows (table_id, tenant_id, row_key, data, updated_at, updated_by, assigned_tenants, assigned_departments)
    values ((p_row->>'table_id')::uuid, (p_row->>'tenant_id')::uuid, p_row->>'row_key', coalesce(p_row->'data', '{}'), now(), auth.uid(), v_at, v_ad);
    perform set_config('bk.whole_row', '', true);
  else
    execute 'insert into public.mdx_rows as m (table_id, tenant_id, row_key, data, updated_at, updated_by, assigned_tenants, assigned_departments)
             values ($1, $2, $3, $4, now(), $5, coalesce($6, ''{}''), coalesce($7, ''{}''))
             on conflict (table_id, tenant_id, row_key) do update set data = excluded.data, updated_at = now(), updated_by = excluded.updated_by,
               assigned_tenants = coalesce($6, m.assigned_tenants), assigned_departments = coalesce($7, m.assigned_departments)'
      using (p_row->>'table_id')::uuid, (p_row->>'tenant_id')::uuid, p_row->>'row_key', coalesce(p_row->'data', '{}'::jsonb), auth.uid(), v_at, v_ad;
  end if;
end $function$;

-- 4. Customers, vendors, logistics providers: an emptied field is cleared, before it kept its old value.
CREATE OR REPLACE FUNCTION md.role_row_save(p_code text, p_tenant uuid, p_key text, p_data jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_id uuid := md.role_row(p_code, p_tenant, p_key); v_co text := core.tenant_org(p_tenant); v_role text := md.role_of_list(p_code);
        v_pa text; v_code text := nullif(btrim(p_data ->> 'PRT_CODE'), ''); v_name text := nullif(btrim(p_data ->> (p_code || '_NAME')), '');
        v_act boolean := upper(coalesce(p_data ->> 'ACTIVE', 'Y')) not in ('N', 'NO', 'FALSE', '0');
        -- what the organization's record holds is not kept a second time
        v_own jsonb := p_data - array[p_code || '_NAME', 'PRT_CODE', 'PRT_TYPE', 'CNT_CODE', 'ACTIVE'] || jsonb_build_object(p_code || '_CODE', p_key);
begin
  if v_id is null then
    v_pa := (select partner_uid from core.organization_partners where organization_uid = v_co and internal_code = v_code);
    if v_pa is null then raise exception 'External organization % not found. Add the external organization first.', coalesce(v_code, '(empty)'); end if;
    if p_code <> 'LSP' and p_key <> v_code then
      raise exception 'External organization % already has a % code. Edit that row instead.', v_code, p_code; end if;
    select r.id into v_id from core.organization_partner_roles r where r.organization_uid = v_co and r.partner_uid = v_pa and r.role_code = v_role
       and (r.valid_to is null or r.valid_to >= current_date) limit 1;
    if v_id is not null and exists (select 1 from core.organization_partner_roles r where r.id = v_id and r.is_active and nullif(r.details ->> (p_code || '_CODE'), '') <> p_key) then
      raise exception 'External organization % already has a % code. Edit that row instead.', v_code, p_code; end if;
    if v_id is null then
      insert into core.organization_partner_roles (organization_uid, partner_uid, role_code, valid_from) values (v_co, v_pa, v_role, current_date) returning id into v_id;
    end if;
    if p_code = 'EMB' then update core.organizations set org_type = 'FGE' where org_uid = v_pa and org_type is null; end if;
  end if;
  update core.organization_partner_roles set details = (coalesce(details, '{}'::jsonb)
      - case when md.whole_row() then coalesce((select array_agg(c ->> 'n') from public.mdx_tables t, jsonb_array_elements(t.cols) c where t.code = p_code), '{}') else '{}' end) || v_own
   where id = v_id;
  if p_data ? 'ACTIVE' or not exists (select 1 from core.organization_partner_roles where id = v_id and is_active) then
    update core.organization_partner_roles set is_active = v_act where id = v_id and is_active is distinct from v_act;
  end if;
  update core.organization_partners cp
     set display_name = coalesce(v_name, cp.display_name),
         custom_fields = case when nullif(p_data ->> 'CNT_CODE', '') is null then cp.custom_fields
                              when p_data ->> 'CNT_CODE' = o.country_code::text then cp.custom_fields - 'CNT_CODE'
                              else coalesce(cp.custom_fields, '{}'::jsonb) || jsonb_build_object('CNT_CODE', p_data ->> 'CNT_CODE') end,
         is_active = case when p_data ? 'ACTIVE' and v_act then true else cp.is_active end,
         status = case when p_data ? 'ACTIVE' and v_act and cp.status = 'ON_HOLD' then 'ACTIVE' else cp.status end,
         updated_at = now()
    from core.organization_partner_roles r, core.organizations o
   where r.id = v_id and cp.organization_uid = r.organization_uid and cp.partner_uid = r.partner_uid and o.org_uid = cp.partner_uid;
end $function$;

-- 5. External organizations
create function md.partner_facts(p_now jsonb, p_data jsonb, p_phone text) returns jsonb language sql stable set search_path to '' as $f$
  -- the telephone of the organization itself is not kept a second time
  select coalesce(jsonb_object_agg(k, v) filter (where v is not null and not (k = 'PHONE' and v is not distinct from p_phone)), '{}'::jsonb)
    from (select k, md.typed(p_data, k, p_now ->> k) v from unnest(array['PHONE', 'WEBSITE', 'LANGUAGE', 'REG_NO', 'EORI', 'AEO']) k) x $f$;
CREATE OR REPLACE FUNCTION md.apply_upsert(p_table uuid, p_tenant uuid, p_key text, p_data jsonb, p_by uuid, p_at uuid[], p_ad uuid[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'md', 'public', 'pg_temp'
AS $function$
declare v_code text := (select code from public.mdx_tables where id = p_table);
        v_name text := nullif(btrim(p_data ->> 'DPT_NAME'), '');
        v_act boolean := upper(coalesce(p_data ->> 'ACTIVE', 'Y')) not in ('N', 'NO', 'FALSE', '0');
        v_role text := md.role_of_list(v_code); v_co text; v_pa text; v_rel uuid;
begin
  if v_code is null then raise exception 'Unknown master-data list %', p_table; end if;
  if coalesce(p_key, '') = '' then raise exception 'The key is empty'; end if;
  perform md.write_row(v_code, p_tenant, p_key, coalesce(p_data, '{}'::jsonb), p_by, p_at, p_ad, true);
  if v_code = 'ITM' then
    perform goods_services.sync_item_from_mdx(p_tenant, p_data);
    return;
  elsif v_code = 'DPT' then
    update public.departments set name = coalesce(v_name, name), cost_center = nullif(btrim(p_data ->> 'COST_CENTER'), ''),
           is_active = v_act, updated_at = now()
     where organization_id = p_tenant and code = upper(btrim(p_key));
    if not found then
      insert into public.departments (organization_id, name, code, cost_center, is_active)
      values (p_tenant, coalesce(v_name, upper(btrim(p_key))), upper(btrim(p_key)), nullif(btrim(p_data ->> 'COST_CENTER'), ''), v_act);
    end if;
    return;
  elsif v_code = 'PRT' then
    perform set_config('bk.sync', '1', true);
    v_pa := core.sync_prt_row(p_tenant, p_key, p_data, true);
    perform set_config('bk.sync', '', true);
    v_co := core.tenant_org(p_tenant);
    update core.organization_partners cp
       set display_name = coalesce(nullif(btrim(p_data ->> 'PRT_NAME'), ''), cp.display_name),
           is_active = v_act,
           status = case when cp.status = 'BLACKLISTED' then cp.status when v_act then 'ACTIVE' else 'ON_HOLD' end,
           custom_fields = (coalesce(cp.custom_fields, '{}'::jsonb) - array['NAME_AR','SHORT_CODE','PCT_CODE','FLW_CODE','ORIGIN','CITY','CUR_CODE','CONTACT_EMAIL','STATUS_TAG','TAX_ID','CNT_CODE','PHONE','WEBSITE','LANGUAGE','REG_NO','EORI','AEO'])
             || jsonb_strip_nulls(jsonb_build_object(
                  'NAME_AR', nullif(p_data->>'NAME_AR',''), 'SHORT_CODE', nullif(p_data->>'SHORT_CODE',''), 'PCT_CODE', nullif(p_data->>'PCT_CODE',''),
                  'FLW_CODE', nullif(p_data->>'FLW_CODE',''), 'ORIGIN', nullif(p_data->>'ORIGIN',''), 'CITY', nullif(p_data->>'CITY',''),
                  'CUR_CODE', nullif(p_data->>'CUR_CODE',''), 'CONTACT_EMAIL', nullif(p_data->>'CONTACT_EMAIL',''), 'STATUS_TAG', nullif(p_data->>'STATUS_TAG',''),
                  'TAX_ID', case when nullif(p_data->>'TAX_ID','') is distinct from o.tax_id then nullif(p_data->>'TAX_ID','') end,
                  'CNT_CODE', case when nullif(p_data->>'CNT_CODE','') is distinct from o.country_code::text then nullif(p_data->>'CNT_CODE','') end))
             || coalesce((select jsonb_object_agg(key, value) from jsonb_each(p_data) where key ~ '^X_'), '{}'::jsonb)
             || md.partner_facts(cp.custom_fields, p_data, o.contact_phone),
           updated_at = now()
      from core.organizations o
     where cp.organization_uid = v_co and cp.internal_code = p_key and o.org_uid = cp.partner_uid;
    if p_data ? 'ORG_TYPE' then
      select o.organization_id into v_rel from core.organization_partners cp join core.organizations o on o.org_uid = cp.partner_uid
       where cp.organization_uid = v_co and cp.internal_code = p_key and o.org_type is distinct from nullif(p_data ->> 'ORG_TYPE', '');
      if v_rel is not null then perform public.fn_org_type_set(v_rel, p_data ->> 'ORG_TYPE'); end if;
    end if;
    return;
  elsif v_code = 'PRB' then
    v_co := core.tenant_org(p_tenant);
    update core.org_locations set
           name_en = coalesce(nullif(btrim(p_data ->> 'BRN_NAME'), ''), name_en),
           site_type = coalesce(nullif(p_data ->> 'BTY_CODE', ''), site_type),
           is_hq = coalesce(nullif(p_data ->> 'BTY_CODE', '') = 'HQ', is_hq),
           country_code = coalesce(nullif(p_data ->> 'CNT_CODE', ''), country_code::text),
           address = nullif(p_data ->> 'ADDRESS', ''), city_name = nullif(p_data ->> 'CITY', ''),
           parent_code = nullif(p_data ->> 'PARENT_BRN', ''), branch_swift = nullif(p_data ->> 'BRANCH_SWIFT', ''),
           phone = nullif(p_data ->> 'PHONE', ''), email = nullif(p_data ->> 'EMAIL', ''), working_hours = nullif(p_data ->> 'WORKING_HOURS', ''),
           loc_code = nullif(p_data ->> 'LOC_CODE', ''),
           prt_code = coalesce(nullif(p_data ->> 'PRT_CODE', ''), prt_code), is_active = v_act
     where legacy_code = p_key and owner_organization_uid = v_co;
    if found then return; end if;
    v_pa := (select partner_uid from core.organization_partners where organization_uid = v_co and internal_code = nullif(btrim(p_data ->> 'PRT_CODE'), ''));
    if v_pa is null then raise exception 'External organization % not found. Add the external organization first.', coalesce(p_data ->> 'PRT_CODE', '(empty)'); end if;
    insert into core.org_locations (org_uid, site_kind, name_en, name_ar, site_type, is_hq, country_code, address, city_name, parent_code,
                                    branch_swift, phone, email, working_hours, loc_code, legacy_code, prt_code, owner_organization_uid, is_active)
    values (v_pa, 'OFFICE', coalesce(nullif(btrim(p_data ->> 'BRN_NAME'), ''), p_key), coalesce(nullif(btrim(p_data ->> 'BRN_NAME'), ''), p_key),
            nullif(p_data ->> 'BTY_CODE', ''), coalesce(p_data ->> 'BTY_CODE', '') = 'HQ', nullif(p_data ->> 'CNT_CODE', ''),
            nullif(p_data ->> 'ADDRESS', ''), nullif(p_data ->> 'CITY', ''), nullif(p_data ->> 'PARENT_BRN', ''), nullif(p_data ->> 'BRANCH_SWIFT', ''),
            nullif(p_data ->> 'PHONE', ''), nullif(p_data ->> 'EMAIL', ''), nullif(p_data ->> 'WORKING_HOURS', ''), nullif(p_data ->> 'LOC_CODE', ''),
            p_key, p_data ->> 'PRT_CODE', v_co, v_act);
    return;
  elsif v_code = 'PUS' then
    v_co := core.tenant_org(p_tenant);
    update public.partner_contacts set
           full_name = coalesce(nullif(btrim(p_data ->> 'FULL_NAME'), ''), full_name), job_title = nullif(p_data ->> 'JOB_TITLE', ''),
           pdp_code = nullif(p_data ->> 'PDP_CODE', ''),
           site_id = coalesce((select site_id from core.org_locations where legacy_code = nullif(p_data ->> 'BRN_CODE', '') and owner_organization_uid = v_co), site_id),
           email = nullif(p_data ->> 'EMAIL', ''), phone = nullif(p_data ->> 'PHONE', ''), mobile = nullif(p_data ->> 'MOBILE', ''),
           top_mgmt = md.yn(p_data ->> 'TOP_MGMT'), manager_code = nullif(p_data ->> 'MANAGER_PUS', ''), regional_code = nullif(p_data ->> 'REGIONAL_PUS', ''),
           escalation = nullif(p_data ->> 'ESCALATION', ''), is_main = coalesce(md.yn(p_data ->> 'MAIN_CONTACT'), false),
           portal_user = md.yn(p_data ->> 'PORTAL_USER'), is_active = v_act
     where legacy_code = p_key and owner_tenant_id = p_tenant;
    if found then return; end if;
    v_rel := (select id from core.organization_partners where organization_uid = v_co and internal_code = nullif(btrim(p_data ->> 'PRT_CODE'), ''));
    if v_rel is null then raise exception 'External organization % not found. Add the external organization first.', coalesce(p_data ->> 'PRT_CODE', '(empty)'); end if;
    insert into public.partner_contacts (relationship_id, tenant_id, owner_tenant_id, site_id, full_name, job_title, pdp_code, email, phone, mobile,
                                         top_mgmt, manager_code, regional_code, escalation, is_main, portal_user, is_active, legacy_code)
    values (v_rel, p_tenant, p_tenant, (select site_id from core.org_locations where legacy_code = nullif(p_data ->> 'BRN_CODE', '') and owner_organization_uid = v_co),
            coalesce(nullif(btrim(p_data ->> 'FULL_NAME'), ''), p_key), nullif(p_data ->> 'JOB_TITLE', ''), nullif(p_data ->> 'PDP_CODE', ''),
            nullif(p_data ->> 'EMAIL', ''), nullif(p_data ->> 'PHONE', ''), nullif(p_data ->> 'MOBILE', ''), md.yn(p_data ->> 'TOP_MGMT'),
            nullif(p_data ->> 'MANAGER_PUS', ''), nullif(p_data ->> 'REGIONAL_PUS', ''), nullif(p_data ->> 'ESCALATION', ''),
            coalesce(md.yn(p_data ->> 'MAIN_CONTACT'), false), md.yn(p_data ->> 'PORTAL_USER'), v_act, p_key);
    return;
  elsif v_role is not null then
    perform md.role_row_save(v_code, p_tenant, p_key, coalesce(p_data, '{}'::jsonb));
    return;
  elsif v_code = 'PTY' then
    perform md.org_type_save(p_key, coalesce(p_data, '{}'::jsonb));
    return;
  end if;
end $function$;

-- An organization added on the page of external organizations could not be saved from the list: it was taken for a new one.
CREATE OR REPLACE FUNCTION core.sync_prt_row(p_tenant uuid, p_key text, p_data jsonb, p_real boolean DEFAULT true)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'core', 'public', 'extensions', 'pg_temp'
AS $function$
declare
  v_co   text := core.tenant_org(p_tenant);
  v_pa   text;
  v_new  text;
  v_name text := coalesce(nullif(trim(p_data ->> 'PRT_NAME'), ''), p_key);
  v_ar   text := coalesce(nullif(trim(p_data ->> 'NAME_AR'), ''), nullif(trim(p_data ->> 'PRT_NAME'), ''), p_key);
  v_type text := upper(coalesce(p_data ->> 'PRT_TYPE', ''));
  v_role text := core.role_from_prt_type(p_data ->> 'PRT_TYPE');
  v_act  boolean := upper(coalesce(p_data ->> 'ACTIVE', 'Y')) <> 'N';
begin
  if v_co is null or p_key is null then return null; end if;
  select partner_uid into v_pa from core.partner_code_link where organization_uid = v_co and internal_code = p_key;
  -- added on the page of external organizations: known by its code, not yet in the list of codes
  if v_pa is null then select partner_uid into v_pa from core.organization_partners where organization_uid = v_co and internal_code = p_key; end if;
  
  if v_pa is null then
    v_new := core.prt_org_uid(p_data, p_real);
    if v_new is not null then
      if not exists (select 1 from core.organizations where org_uid = v_new) then
        insert into core.organizations (org_uid, legal_name_ar, legal_name_en, org_kind, status)
        values (v_new, v_ar, v_name,
                case when v_type in ('GOV', 'EMB') then 'AUTHORITY' else 'COMPANY' end, 'UNVERIFIED');
      end if;
      v_pa := v_new;
    end if;
  end if;
  if v_pa is null then
    v_pa := core.assign_unregistered_uid(case when upper(coalesce(p_data ->> 'CNT_CODE', '')) ~ '^[A-Z]{2}$'
                                              then upper(p_data ->> 'CNT_CODE') else 'EG' end);
    insert into core.organizations (org_uid, legal_name_ar, legal_name_en, org_kind, status)
    values (v_pa, v_ar, v_name, case when v_type in ('GOV', 'EMB') then 'AUTHORITY' else 'COMPANY' end, 'UNREGISTERED');
  end if;
  if v_pa = v_co then return null; end if;
  insert into core.partner_code_link (organization_uid, internal_code, partner_uid, prt_type)
  values (v_co, p_key, v_pa, nullif(v_type, ''))
  on conflict (organization_uid, internal_code) do update set prt_type = excluded.prt_type;
  insert into core.organization_partners (organization_uid, partner_uid, internal_code, display_name, status)
  values (v_co, v_pa, p_key, v_name, case when v_act then 'ACTIVE' else 'ON_HOLD' end)
  on conflict (organization_uid, partner_uid) do update
    set display_name = case when organization_partners.internal_code = excluded.internal_code then excluded.display_name else organization_partners.display_name end,
        internal_code = coalesce(organization_partners.internal_code, excluded.internal_code),
        status = case when organization_partners.status = 'BLACKLISTED' then 'BLACKLISTED'
                      when organization_partners.internal_code = excluded.internal_code then excluded.status else organization_partners.status end;
  if v_role is not null and not exists (
       select 1 from core.organization_partner_roles r where r.organization_uid = v_co and r.partner_uid = v_pa
          and r.role_code = v_role and (r.valid_to is null or r.valid_to >= current_date)) then
    insert into core.organization_partner_roles (organization_uid, partner_uid, role_code, valid_from)
    values (v_co, v_pa, v_role, current_date);
  end if;
  return v_pa;
end $function$;

-- 6. Goods & Services
create function goods_services.list_facts(p_now goods_services.goods_services, p_data jsonb) returns goods_services.goods_services
language plpgsql stable set search_path to '' as $f$
declare f goods_services.goods_services := p_now;
begin
  f.brand := md.typed(p_data, 'BRAND', p_now.brand);
  f.volume_m3 := md.typed_number(p_data, 'CBM_PER_UOM', p_now.volume_m3);
  f.default_origin_country := upper(md.typed(p_data, 'ORIGIN_CNT', p_now.default_origin_country));
  f.gross_weight_kg := md.typed_number(p_data, 'GROSS_KG', p_now.gross_weight_kg);
  f.length_m := md.typed_number(p_data, 'LENGTH_M', p_now.length_m);
  f.width_m := md.typed_number(p_data, 'WIDTH_M', p_now.width_m);
  f.height_m := md.typed_number(p_data, 'HEIGHT_M', p_now.height_m);
  f.stackable := coalesce(md.yn(md.typed(p_data, 'STACKABLE', p_now.stackable::text)), true);
  f.max_stack := case when f.stackable then md.typed_number(p_data, 'MAX_STACK', p_now.max_stack) end;
  f.manufacturer_part_no := md.typed(p_data, 'MAKER_PART_NO', p_now.manufacturer_part_no);
  f.is_hazardous := coalesce(md.yn(md.typed(p_data, 'HAZARDOUS', p_now.is_hazardous::text)), false);
  f.un_number := md.typed(p_data, 'UN_NUMBER', p_now.un_number);
  f.dg_class := md.typed(p_data, 'DG_CLASS', p_now.dg_class);
  f.packing_group := upper(md.typed(p_data, 'PACKING_GROUP', p_now.packing_group));
  f.storage_min_c := md.typed_number(p_data, 'STORAGE_MIN_C', p_now.storage_min_c);
  f.storage_max_c := md.typed_number(p_data, 'STORAGE_MAX_C', p_now.storage_max_c);
  f.is_dual_use := coalesce(md.yn(md.typed(p_data, 'DUAL_USE', p_now.is_dual_use::text)), false);
  f.export_control_class := upper(md.typed(p_data, 'EXPORT_CONTROL', p_now.export_control_class));
  f.export_licence_required := coalesce(md.yn(md.typed(p_data, 'EXPORT_LICENCE', p_now.export_licence_required::text)), false);
  f.einvoice_code_type := upper(md.typed(p_data, 'EINVOICE_TYPE', p_now.einvoice_code_type));
  f.einvoice_code := md.typed(p_data, 'EINVOICE_CODE', p_now.einvoice_code);
  if not f.is_hazardous and coalesce(f.un_number, f.dg_class, f.packing_group) is not null then
    raise exception 'UN number, class and packing group are for hazardous goods only' using errcode = '23514'; end if;
  if (f.einvoice_code is null) <> (f.einvoice_code_type is null) then
    raise exception 'The e-invoice code needs its type, and the type needs a code' using errcode = '23514'; end if;
  if f.storage_min_c > f.storage_max_c then
    raise exception 'The lowest storage temperature is above the highest' using errcode = '23514'; end if;
  return f;
end $f$;
CREATE OR REPLACE FUNCTION goods_services.sync_item_from_mdx(p_tenant uuid, p_data jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'goods_services', 'core', 'public', 'extensions', 'pg_temp'
AS $function$
declare
  v_co    text := (select org_uid::text from core.org_tenant_link where tenant_id = p_tenant limit 1);
  v_code  text := goods_services.norm_code(p_data ->> 'ITM_CODE');
  v_desc  text := coalesce(nullif(trim(p_data ->> 'ITM_DESC'), ''), p_data ->> 'ITM_CODE');
  v_uom   text := goods_services.uom_from_mdx(p_data ->> 'BASE_UOM');
  v_hs    text := nullif(regexp_replace(coalesce(p_data ->> 'HSC_CODE', ''), '[^0-9]', '', 'g'), '');
  v_bc    text := nullif(trim(p_data ->> 'BARCODE'), '');
  v_kg    numeric;
  v_attrs jsonb := goods_services.attrs_from_mdx(p_tenant, p_data);
  v_act   boolean := upper(coalesce(p_data ->> 'ACTIVE', 'Y')) not in ('N', 'NO', 'FALSE', '0');
  v_type  text;
  cur     goods_services.goods_services%rowtype;
  f       goods_services.goods_services%rowtype;
begin
  if v_co is null or v_code is null or v_code = '' then return; end if;
  if (p_data ->> 'KGM_PER_UOM') ~ '^[0-9]*\.?[0-9]+$' and (p_data ->> 'KGM_PER_UOM')::numeric > 0 then
    v_kg := (p_data ->> 'KGM_PER_UOM')::numeric;
  end if;
  if v_hs is not null and not exists (select 1 from goods_services.hs_code where hs_code = v_hs) then v_hs := null; end if;
  if v_bc is not null and exists (select 1 from goods_services.goods_services where organization_uid = v_co and barcode = v_bc and item_code <> v_code) then
    insert into core.sync_issue (direction, entity, ref, message)
    values ('OLD_TO_NEW', 'ITEM', v_co || '/' || v_code, 'barcode ' || v_bc || ' already on another item; left blank');
    v_bc := null;
  end if;

  perform set_config('bk.sync', '1', true);
  select * into cur from goods_services.goods_services where organization_uid = v_co and item_code = v_code;
  if not found then
    perform goods_services.ensure_item_types(v_co);
    v_type := goods_services.type_from_code(v_code);
    insert into goods_services.goods_services (organization_uid, item_code, type_code, description, name_i18n, base_uom,
                           is_purchasable, is_sellable, is_manufacturable, status, approved_by,
                           hs_code, barcode, net_weight_kg, attrs)
    select v_co, v_code, v_type, v_desc, case when v_desc ~ '[؀-ۿ]' then jsonb_build_object('ar', v_desc) end, coalesce(v_uom, 'PCS'),
           t.kind in ('RAW','PACKAGING','CONSUMABLE','TRADED','SERVICE') or p_data ? 'PUR_CATEGORY',
           t.kind in ('FINISHED','TRADED') or p_data ? 'SALES_CATEGORY',
           t.kind in ('FINISHED','SEMI'),
           'PENDING_APPROVAL', 'sync from Master Data',
           v_hs, v_bc, case when coalesce(v_uom, 'PCS') not in ('KGM','GRM') then v_kg end, v_attrs
      from goods_services.goods_services_type t where t.organization_uid = v_co and t.type_code = v_type;
    select * into cur from goods_services.goods_services where organization_uid = v_co and item_code = v_code;
  end if;
  if cur.item_code is not null then
    f := goods_services.list_facts(cur, p_data);
    update goods_services.goods_services set
      description    = v_desc,
      name_i18n      = case when v_desc is distinct from description then (case when v_desc ~ '[\u0600-\u06FF]' then jsonb_build_object('ar', v_desc) end) else name_i18n end,
      base_uom       = case when status = 'DRAFT' then coalesce(v_uom, base_uom) else base_uom end,
      hs_code        = v_hs,
      barcode        = v_bc,
      net_weight_kg  = case when base_uom not in ('KGM','GRM') then v_kg else net_weight_kg end,
      attrs          = (attrs - array(select col_key from public.organization_columns where tenant_id = p_tenant and target = 'ITM')) || v_attrs,
      status         = case when not v_act and status in ('ACTIVE','PHASE_OUT') then 'OBSOLETE'
                            when v_act and status = 'PENDING_APPROVAL' then 'ACTIVE' else status end,
      brand = f.brand, volume_m3 = f.volume_m3, default_origin_country = f.default_origin_country, gross_weight_kg = f.gross_weight_kg,
      length_m = f.length_m, width_m = f.width_m, height_m = f.height_m, stackable = f.stackable, max_stack = f.max_stack,
      manufacturer_part_no = f.manufacturer_part_no, is_hazardous = f.is_hazardous, un_number = f.un_number, dg_class = f.dg_class,
      packing_group = f.packing_group, storage_min_c = f.storage_min_c, storage_max_c = f.storage_max_c, is_dual_use = f.is_dual_use,
      export_control_class = f.export_control_class, export_licence_required = f.export_licence_required,
      einvoice_code_type = f.einvoice_code_type, einvoice_code = f.einvoice_code
    where organization_uid = v_co and item_code = v_code;
    if v_uom is not null and cur.status <> 'DRAFT' and v_uom <> cur.base_uom then
      insert into core.sync_issue (direction, entity, ref, message)
      values ('OLD_TO_NEW', 'ITEM', v_co || '/' || v_code, 'base unit changed to ' || v_uom || ' in Master Data; the new layer keeps ' || cur.base_uom || ' (frozen after approval)');
    end if;
    if v_act and cur.status = 'OBSOLETE' then
      insert into core.sync_issue (direction, entity, ref, message)
      values ('OLD_TO_NEW', 'ITEM', v_co || '/' || v_code, 'set active in Master Data but the item is OBSOLETE in the new layer');
    end if;
  end if;
  perform set_config('bk.sync', '', true);
end $function$;

-- 7. What the lists of Goods & Services and of external organizations read
create function md.goods_list_sql() returns text language sql immutable set search_path to '' as $f$ select $q$SELECT l.tenant_id,
    i.item_code AS row_key,
    i.created_at AS updated_at,
    NULL::uuid AS updated_by,
    '{}'::uuid[] AS assigned_tenants,
    '{}'::uuid[] AS assigned_departments,
    i.item_code AS itm_code,
    i.description AS itm_desc,
    i.barcode,
    (i.attrs ->> 'X_MC4_CODE'::text) AS mc4_code,
    (i.attrs ->> 'X_MC3_CODE'::text) AS mc3_code,
    NULL::text AS mc2_code,
    NULL::text AS mc1_code,
    i.base_uom,
        CASE
            WHEN (i.base_uom = 'KGM'::text) THEN (1)::numeric
            WHEN (i.base_uom = 'GRM'::text) THEN 0.001
            ELSE i.net_weight_kg
        END AS kgm_per_uom,
    NULL::text AS fg_kgm,
    NULLIF(goods_services.hs_to_mdx(i.hs_code), ''::text) AS hsc_code,
    (i.attrs ->> 'X_HS_STATUS'::text) AS hs_status,
    NULL::text AS uom_pred,
    (i.attrs ->> 'X_UOM_WHY'::text) AS uom_why,
    i.volume_m3 AS cbm_per_uom,
    i.default_origin_country AS origin_cnt,
    NULL::text AS default_vnd,
    (i.attrs ->> 'X_INV_CATEGORY'::text) AS inv_category,
    (i.attrs ->> 'X_INV_CATEGORY_NAME'::text) AS inv_category_name,
    (i.attrs ->> 'X_PUR_CATEGORY'::text) AS pur_category,
    (i.attrs ->> 'X_PUR_SUB_CATEGORY'::text) AS pur_sub_category,
    (i.attrs ->> 'X_SALES_CATEGORIES'::text) AS sales_categories,
    (i.attrs ->> 'X_SALES_CATEGORY'::text) AS sales_category,
    (i.attrs ->> 'X_CATALOG'::text) AS catalog,
    COALESCE((i.attrs ->> 'X_BRAND'::text), i.brand) AS brand,
    (i.attrs ->> 'X_FAMILY'::text) AS family,
    (i.attrs ->> 'X_SUB_FAMILY'::text) AS sub_family,
    (i.status = ANY (ARRAY['ACTIVE'::text, 'PHASE_OUT'::text, 'PENDING_APPROVAL'::text, 'DRAFT'::text])) AS active,
    NULLIF((i.attrs - ARRAY['X_MC3_CODE'::text, 'X_MC4_CODE'::text, 'X_HS_STATUS'::text, 'X_UOM_WHY'::text, 'X_INV_CATEGORY'::text, 'X_INV_CATEGORY_NAME'::text, 'X_PUR_CATEGORY'::text, 'X_PUR_SUB_CATEGORY'::text, 'X_SALES_CATEGORIES'::text, 'X_SALES_CATEGORY'::text, 'X_CATALOG'::text, 'X_BRAND'::text, 'X_FAMILY'::text, 'X_SUB_FAMILY'::text]), '{}'::jsonb) AS extra,
    i.gross_weight_kg AS gross_kg, i.length_m AS length_m, i.width_m AS width_m, i.height_m AS height_m, i.stackable AS stackable, i.max_stack AS max_stack, i.manufacturer_part_no AS maker_part_no, i.is_hazardous AS hazardous, i.un_number AS un_number, i.dg_class AS dg_class, i.packing_group AS packing_group, i.storage_min_c AS storage_min_c, i.storage_max_c AS storage_max_c, i.is_dual_use AS dual_use, i.export_control_class AS export_control, i.export_licence_required AS export_licence, i.einvoice_code_type AS einvoice_type, i.einvoice_code AS einvoice_code
   FROM (goods_services.goods_services i
     JOIN core.org_tenant_link l ON (((l.org_uid)::text = (i.organization_uid)::text)))$q$::text $f$;

create function md.partner_list_sql() returns text language sql immutable set search_path to '' as $f$ select $q$SELECT l.tenant_id,
    cp.internal_code AS row_key,
    COALESCE(cp.updated_at, cp.created_at) AS updated_at,
    NULL::uuid AS updated_by,
    '{}'::uuid[] AS assigned_tenants,
    '{}'::uuid[] AS assigned_departments,
    cp.internal_code AS prt_code,
    COALESCE(cp.display_name, o.legal_name_en) AS prt_name,
    COALESCE((cp.custom_fields ->> 'NAME_AR'::text), o.legal_name_ar) AS name_ar,
    (cp.custom_fields ->> 'SHORT_CODE'::text) AS short_code,
    pcl.prt_type,
    (cp.custom_fields ->> 'PCT_CODE'::text) AS pct_code,
    (cp.custom_fields ->> 'FLW_CODE'::text) AS flw_code,
    (cp.custom_fields ->> 'ORIGIN'::text) AS origin,
    COALESCE((cp.custom_fields ->> 'CNT_CODE'::text), (o.country_code)::text) AS cnt_code,
    (cp.custom_fields ->> 'CITY'::text) AS city,
    (cp.custom_fields ->> 'CUR_CODE'::text) AS cur_code,
    COALESCE((cp.custom_fields ->> 'TAX_ID'::text), o.tax_id) AS tax_id,
    (cp.custom_fields ->> 'CONTACT_EMAIL'::text) AS contact_email,
    (cp.custom_fields ->> 'STATUS_TAG'::text) AS status_tag,
    (COALESCE(cp.is_active, true) AND (cp.status <> 'ON_HOLD'::text)) AS active,
    NULLIF((COALESCE(cp.custom_fields, '{}'::jsonb) - ARRAY['NAME_AR'::text, 'SHORT_CODE'::text, 'PCT_CODE'::text, 'FLW_CODE'::text, 'ORIGIN'::text, 'CITY'::text, 'CUR_CODE'::text, 'CONTACT_EMAIL'::text, 'STATUS_TAG'::text, 'TAX_ID'::text, 'CNT_CODE'::text, 'departments'::text, 'PHONE'::text, 'WEBSITE'::text, 'LANGUAGE'::text, 'REG_NO'::text, 'EORI'::text, 'AEO'::text]), '{}'::jsonb) AS extra, o.org_type,
    COALESCE((cp.custom_fields ->> 'PHONE'::text), o.contact_phone) AS phone, (cp.custom_fields ->> 'WEBSITE') AS website, (cp.custom_fields ->> 'LANGUAGE') AS language,
    (cp.custom_fields ->> 'REG_NO') AS reg_no, (cp.custom_fields ->> 'EORI') AS eori, md.yn(cp.custom_fields ->> 'AEO') AS aeo
   FROM (((core.organization_partners cp
     JOIN core.org_tenant_link l ON (((l.org_uid)::text = (cp.organization_uid)::text)))
     JOIN core.organizations o ON (((o.org_uid)::text = (cp.partner_uid)::text)))
     LEFT JOIN core.partner_code_link pcl ON (((pcl.organization_uid = (cp.organization_uid)::text) AND (pcl.internal_code = cp.internal_code))))
  WHERE (cp.internal_code IS NOT NULL)$q$::text $f$;

revoke all on function md.whole_row(),
  md.typed(jsonb, text, text),
  md.typed_number(jsonb, text, numeric),
  md.partner_facts(jsonb, jsonb, text),
  goods_services.list_facts(goods_services.goods_services, jsonb),
  md.goods_list_sql(),
  md.partner_list_sql() from public, anon, authenticated;

-- 8. The columns of the lists. The view public.mdx_rows is built again once, when the columns and what they read are both in place.
alter table public.mdx_tables disable trigger md_mdx_tables_changed;
with new_col(code, cols) as (values
  ('CUS', '[{"n": "COO_CODE", "t": "text", "ref": "COO"}, {"n": "DOCS_REQUIRED", "t": "text"}, {"n": "LEAD_TIME_DAYS", "t": "number"}, {"n": "PARTIAL_SHIPMENT", "t": "yesno"}, {"n": "INSPECTION_NEEDED", "t": "yesno"}, {"n": "PACKING_NOTE", "t": "text"}, {"n": "LABEL_LANGUAGE", "t": "text"}, {"n": "NOTIFY_PARTY", "t": "text"}, {"n": "CUSTOMER_SINCE", "t": "date"}]'::jsonb),
  ('VND', '[{"n": "VENDOR_KIND", "t": "list", "list": ["Maker", "Trader", "Agent"]}, {"n": "PRODUCTS", "t": "text"}, {"n": "LEAD_TIME_DAYS", "t": "number"}, {"n": "MIN_ORDER_VALUE", "t": "number"}, {"n": "COO_CODE", "t": "text", "ref": "COO"}, {"n": "CERTIFICATES", "t": "text"}, {"n": "CERTIFICATES_UNTIL", "t": "date"}, {"n": "INSPECTION_NEEDED", "t": "yesno"}, {"n": "VENDOR_SINCE", "t": "date"}]'::jsonb),
  ('LSP', '[{"n": "SCAC", "t": "text"}, {"n": "IATA_CODE", "t": "text"}, {"n": "LICENCE_NO", "t": "text"}, {"n": "LICENCE_UNTIL", "t": "date"}, {"n": "LANES", "t": "text"}, {"n": "CUSTOMS_BROKER", "t": "yesno"}, {"n": "DANGEROUS_GOODS", "t": "yesno"}, {"n": "COLD_CHAIN", "t": "yesno"}, {"n": "WAREHOUSE", "t": "yesno"}, {"n": "TRACKING_PAGE", "t": "text"}, {"n": "INSURED_UNTIL", "t": "date"}, {"n": "CLAIM_DAYS", "t": "number"}, {"n": "FREE_DAYS", "t": "number"}]'::jsonb),
  ('PRT', '[{"n": "PHONE", "t": "text"}, {"n": "WEBSITE", "t": "text"}, {"n": "LANGUAGE", "t": "text"}, {"n": "REG_NO", "t": "text"}, {"n": "EORI", "t": "text"}, {"n": "AEO", "t": "yesno"}]'::jsonb),
  ('ITM', '[{"n": "GROSS_KG", "t": "number"}, {"n": "LENGTH_M", "t": "number"}, {"n": "WIDTH_M", "t": "number"}, {"n": "HEIGHT_M", "t": "number"}, {"n": "STACKABLE", "t": "yesno"}, {"n": "MAX_STACK", "t": "number"}, {"n": "MAKER_PART_NO", "t": "text"}, {"n": "HAZARDOUS", "t": "yesno"}, {"n": "UN_NUMBER", "t": "text"}, {"n": "DG_CLASS", "t": "text"}, {"n": "PACKING_GROUP", "t": "list", "list": ["I", "II", "III"]}, {"n": "STORAGE_MIN_C", "t": "number"}, {"n": "STORAGE_MAX_C", "t": "number"}, {"n": "DUAL_USE", "t": "yesno"}, {"n": "EXPORT_CONTROL", "t": "text"}, {"n": "EXPORT_LICENCE", "t": "yesno"}, {"n": "EINVOICE_TYPE", "t": "list", "list": ["EGS", "GS1"]}, {"n": "EINVOICE_CODE", "t": "text"}]'::jsonb)
)
update public.mdx_tables m
   set cols = (select jsonb_agg(case when m.code = 'ITM' and e ->> 'n' = 'CBM_PER_UOM' then e || '{"t": "number"}'
                                     when m.code = 'ITM' and e ->> 'n' = 'ORIGIN_CNT' then e || '{"ref": "CNT"}' else e end order by i)
                 from jsonb_array_elements(m.cols) with ordinality x(e, i)) || new_col.cols, updated_at = now()
  from new_col where new_col.code = m.code;
update public.mdx_tables set core_sql = case code when 'ITM' then md.goods_list_sql() when 'PRT' then md.partner_list_sql() else md.role_list_sql(code) end
 where code in ('CUS', 'VND', 'LSP', 'PRT', 'ITM');
alter table public.mdx_tables enable trigger md_mdx_tables_changed;
select md.rebuild_view() where exists (select 1 from public.mdx_tables where code = 'CUS');


-- 9. Invented example values for the demo organizations only; every other organization keeps empty fields.
with demo as (select o.org_uid::text as org from core.demo_account d join core.organizations o on o.organization_id = d.organization_id),
row_of as (
  select r.id, r.role_code, o.country_code::text as cnt, abs(hashtext(cp.internal_code)) as h
    from core.organization_partner_roles r join demo on demo.org = r.organization_uid::text
    join core.organization_partners cp on cp.organization_uid = r.organization_uid and cp.partner_uid = r.partner_uid
    join core.organizations o on o.org_uid = r.partner_uid
   where r.role_code in ('CUS', 'VND', 'LSP')),
facts as (
  select id, case role_code
    when 'CUS' then jsonb_build_object(
      'COO_CODE', case when cnt = 'US' then 'QIZ' when cnt = 'FR' then 'EU1' when cnt = 'TR' then 'EUM' end,
      'DOCS_REQUIRED', case when cnt = 'EG' then 'Invoice, delivery note' else 'Invoice, packing list, bill of lading, certificate of origin' end,
      'LEAD_TIME_DAYS', case when cnt = 'EG' then 14 else 45 + h % 4 * 5 end, 'PARTIAL_SHIPMENT', case when h % 3 = 0 then 'N' else 'Y' end,
      'INSPECTION_NEEDED', case when cnt = 'EG' then 'N' else 'Y' end,
      'PACKING_NOTE', case when h % 2 = 0 then 'Flat packed, one size per carton' else 'On hangers, sizes mixed by ratio' end,
      'LABEL_LANGUAGE', case cnt when 'FR' then 'French' when 'TR' then 'Turkish' when 'US' then 'English' else 'Arabic' end,
      'NOTIFY_PARTY', case when cnt = 'EG' then null else 'Same as consignee' end, 'CUSTOMER_SINCE', (2016 + h % 9) || '-0' || (1 + h % 9) || '-01')
    when 'VND' then jsonb_build_object(
      'VENDOR_KIND', case h % 4 when 0 then 'Trader' else 'Maker' end,
      'LEAD_TIME_DAYS', case cnt when 'EG' then 7 + h % 8 when 'CN' then 45 when 'IN' then 40 else 25 end, 'MIN_ORDER_VALUE', case when cnt = 'EG' then 50000 else 5000 end,
      'COO_CODE', case cnt when 'EG' then null when 'CN' then 'CCP' when 'TR' then 'EUM' else 'COO' end,
      'CERTIFICATES', case when h % 2 = 0 then 'ISO 9001, OEKO-TEX Standard 100' else 'ISO 9001' end, 'CERTIFICATES_UNTIL', '2027-0' || (1 + h % 9) || '-30',
      'INSPECTION_NEEDED', case when h % 3 = 0 then 'N' else 'Y' end, 'VENDOR_SINCE', (2015 + h % 10) || '-0' || (1 + h % 9) || '-01')
    else jsonb_build_object(
      'LICENCE_NO', 'DEMO-' || (1000 + h % 9000), 'LICENCE_UNTIL', '2027-12-31', 'LANES', case when h % 2 = 0 then 'Egypt to Europe, sea and air' else 'Egypt to the United States, sea' end,
      'CUSTOMS_BROKER', case when h % 2 = 0 then 'Y' else 'N' end, 'DANGEROUS_GOODS', case when h % 3 = 0 then 'Y' else 'N' end, 'COLD_CHAIN', 'N', 'WAREHOUSE', 'Y',
      'INSURED_UNTIL', '2027-06-30', 'CLAIM_DAYS', 7, 'FREE_DAYS', 7 + h % 3 * 7) end as f
    from row_of)
update core.organization_partner_roles r set details = jsonb_strip_nulls(replace(facts.f::text, '-02-30', '-02-28')::jsonb) || coalesce(r.details, '{}'::jsonb)
  from facts where facts.id = r.id;

update core.organization_partners cp
   set custom_fields = jsonb_build_object('LANGUAGE', case o.country_code::text when 'EG' then 'Arabic' when 'FR' then 'French' when 'TR' then 'Turkish' else 'English' end,
         'REG_NO', 'DEMO-' || cp.internal_code, 'WEBSITE', 'https://' || lower(cp.internal_code) || '.example', 'AEO', case when abs(hashtext(cp.internal_code)) % 4 = 0 then 'Y' else 'N' end)
       || coalesce(cp.custom_fields, '{}'::jsonb), updated_at = now()
  from core.demo_account d join core.organizations c on c.organization_id = d.organization_id, core.organizations o
 where cp.organization_uid = c.org_uid and o.org_uid = cp.partner_uid and cp.internal_code is not null;

update goods_services.goods_services g set storage_min_c = 5, storage_max_c = 30
  from core.demo_account d join core.organizations c on c.organization_id = d.organization_id where g.organization_uid = c.org_uid and g.is_hazardous;


-- 10. The new texts in the other 11 languages (translation queue), and the note for the in-app documentation
select public.fn_ui_queue(array['AEO', 'CERTIFICATES', 'CERTIFICATES_UNTIL', 'CLAIM_DAYS', 'COLD_CHAIN', 'COO_CODE', 'CUSTOMER_SINCE', 'CUSTOMS_BROKER', 'DANGEROUS_GOODS', 'DG_CLASS', 'DOCS_REQUIRED', 'DUAL_USE', 'EINVOICE_CODE', 'EINVOICE_TYPE', 'EORI', 'EXPORT_CONTROL', 'EXPORT_LICENCE', 'FREE_DAYS', 'GROSS_KG', 'HAZARDOUS', 'HEIGHT_M', 'IATA_CODE', 'INSPECTION_NEEDED', 'INSURED_UNTIL', 'LABEL_LANGUAGE', 'LANES', 'LANGUAGE', 'LEAD_TIME_DAYS', 'LENGTH_M', 'LICENCE_NO', 'LICENCE_UNTIL', 'MAKER_PART_NO', 'MAX_STACK', 'MIN_ORDER_VALUE', 'NOTIFY_PARTY', 'PACKING_GROUP', 'PACKING_NOTE', 'PARTIAL_SHIPMENT', 'PHONE', 'PRODUCTS', 'REG_NO', 'SCAC', 'STACKABLE', 'STORAGE_MAX_C', 'STORAGE_MIN_C', 'TRACKING_PAGE', 'UN_NUMBER', 'VENDOR_KIND', 'VENDOR_SINCE', 'WAREHOUSE', 'WEBSITE', 'WIDTH_M', 'Maker', 'Trader', 'Agent', 'UN number, class and packing group are for hazardous goods only', 'The e-invoice code needs its type, and the type needs a code', 'The lowest storage temperature is above the highest']);
select public.fn_app_change_note('Master Data', 'Five lists of Master Data have more columns. Customers: certificate of origin, documents wanted, lead time, partial shipment, inspection, packing, label language, notify party, customer since. Vendors: maker, trader or agent, products, lead time, smallest order, certificates and their end date, inspection, vendor since. Logistics providers: SCAC and IATA code, licence, lanes, customs broker, dangerous goods, cold chain, warehouse, tracking page, insurance, days to claim, free days. External organizations: telephone, website, language, registration number, EORI and AEO. Goods & Services: brand, volume and origin now show what the record holds, plus gross weight, size, stacking, dangerous goods, storage temperature, export control and e-invoice code. A field emptied in the form is now cleared. Page: /admin/master-data')
 where exists (select 1 from public.mdx_tables where code = 'CUS');
