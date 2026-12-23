-- The external organization lists of Master Data (vendors, customers, logistics service providers, banks, government, NGOs,
-- embassies) show the live organization: public.mdx_tables.core_sql took the names, codes and countries from an old copy in
-- core.organization_partner_roles.details, so the form builder and the forms offered old data, and lists without that copy were empty.
-- The list of organization types is core.org_type itself.

-- One list = the organizations with that role. What only the list knows (default terms, SWIFT, contract dates ...) stays in details.
create function md.role_list_sql(p_code text) returns text
language plpgsql stable set search_path to 'public', 'pg_temp'
as $function$
declare c jsonb; n text; e text; cols text := ''; own text[] := '{}';
        v_key text := case p_code when 'LSP' then 'coalesce(nullif(r.details ->> ''LSP_CODE'', ''''), cp.internal_code)' else 'cp.internal_code' end;
begin
  for c in select * from jsonb_array_elements((select t.cols from public.mdx_tables t where t.code = p_code)) loop
    n := c ->> 'n';
    own := own || n;
    e := case
      when n = p_code || '_CODE' then v_key
      when n = 'PRT_CODE' then 'cp.internal_code'
      when n = p_code || '_NAME' then 'coalesce(cp.display_name, o.legal_name_en)'
      when n = 'PRT_TYPE' then quote_literal(p_code) || '::text'
      when n = 'CNT_CODE' then 'coalesce(cp.custom_fields ->> ''CNT_CODE'', o.country_code::text)'
      when n = 'ACTIVE' then '(r.is_active and coalesce(cp.is_active, true) and cp.status <> ''ON_HOLD'')'
      when c ->> 't' = 'yesno' then format('md.yn(r.details ->> %L)', n)
      when c ->> 't' = 'number' then format('case when r.details ->> %L ~ ''^-?[0-9]*\.?[0-9]+$'' then (r.details ->> %L)::numeric end', n, n)
      else format('r.details ->> %L', n) end;
    cols := cols || format(', %s as %I', e, lower(n));
  end loop;
  return format($q$select l.tenant_id, %s as row_key, coalesce(cp.updated_at, cp.created_at) as updated_at, null::uuid as updated_by,
    '{}'::uuid[] as assigned_tenants, '{}'::uuid[] as assigned_departments%s,
    nullif(r.details - %L::text[], '{}'::jsonb) as extra
   from core.organization_partner_roles r
     join core.organization_partners cp on cp.company_uid = r.company_uid and cp.partner_uid = r.partner_uid
     join core.organizations o on o.org_uid = r.partner_uid
     join core.org_tenant_link l on l.org_uid = r.company_uid
  where %s and cp.internal_code is not null and (r.is_active or r.details ? %L) and (r.valid_to is null or r.valid_to >= current_date)$q$,
    v_key, cols, own,
    -- an embassy has the role GOV; its type says that it belongs to a foreign government
    case p_code when 'EMB' then 'r.role_code = ''GOV'' and o.org_type = ''FGE'''
                when 'GOV' then 'r.role_code = ''GOV'' and o.org_type is distinct from ''FGE'''
                else format('r.role_code = %L', p_code) end,
    p_code || '_CODE');
end $function$;
revoke all on function md.role_list_sql(text) from public, anon, authenticated;

create or replace function md.role_of_list(p_code text) returns text
language sql immutable set search_path to 'public', 'extensions', 'pg_temp'
as $function$ select case upper(p_code) when 'CUS' then 'CUS' when 'VND' then 'VND' when 'LSP' then 'LSP' when 'BNK' then 'BNK'
                            when 'EMB' then 'GOV' when 'NGO' then 'NGO' when 'GOV' then 'GOV' end $function$;

-- The relationship behind one row of such a list
create function md.role_row(p_code text, p_tenant uuid, p_key text) returns uuid
language sql stable security definer set search_path to 'public', 'pg_temp'
as $function$
  select r.id from core.organization_partner_roles r
    join core.organization_partners cp on cp.company_uid = r.company_uid and cp.partner_uid = r.partner_uid
    join core.organizations o on o.org_uid = r.partner_uid
   where r.role_code = md.role_of_list(p_code) and r.company_uid = core.tenant_org(p_tenant)
     and (p_code <> 'EMB' or o.org_type = 'FGE') and (p_code <> 'GOV' or o.org_type is distinct from 'FGE')
     and (r.valid_to is null or r.valid_to >= current_date)
     and p_key = case when p_code = 'LSP' then coalesce(nullif(r.details ->> 'LSP_CODE', ''), cp.internal_code) else cp.internal_code end
   limit 1
$function$;
revoke all on function md.role_row(text, uuid, text) from public, anon, authenticated;

-- Saving a row of such a list changes the organization's own record, not a copy
create function md.role_row_save(p_code text, p_tenant uuid, p_key text, p_data jsonb) returns void
language plpgsql security definer set search_path to 'public', 'pg_temp'
as $function$
declare v_id uuid := md.role_row(p_code, p_tenant, p_key); v_co text := core.tenant_org(p_tenant); v_role text := md.role_of_list(p_code);
        v_pa text; v_code text := nullif(btrim(p_data ->> 'PRT_CODE'), ''); v_name text := nullif(btrim(p_data ->> (p_code || '_NAME')), '');
        v_act boolean := upper(coalesce(p_data ->> 'ACTIVE', 'Y')) not in ('N', 'NO', 'FALSE', '0');
        -- what the organization's record holds is not kept a second time
        v_own jsonb := p_data - array[p_code || '_NAME', 'PRT_CODE', 'PRT_TYPE', 'CNT_CODE', 'ACTIVE'] || jsonb_build_object(p_code || '_CODE', p_key);
begin
  if v_id is null then
    v_pa := (select partner_uid from core.organization_partners where company_uid = v_co and internal_code = v_code);
    if v_pa is null then raise exception 'External organization % not found. Add the external organization first.', coalesce(v_code, '(empty)'); end if;
    if p_code <> 'LSP' and p_key <> v_code then
      raise exception 'External organization % already has a % code. Edit that row instead.', v_code, p_code; end if;
    select r.id into v_id from core.organization_partner_roles r where r.company_uid = v_co and r.partner_uid = v_pa and r.role_code = v_role
       and (r.valid_to is null or r.valid_to >= current_date) limit 1;
    if v_id is not null and exists (select 1 from core.organization_partner_roles r where r.id = v_id and r.is_active and nullif(r.details ->> (p_code || '_CODE'), '') <> p_key) then
      raise exception 'External organization % already has a % code. Edit that row instead.', v_code, p_code; end if;
    if v_id is null then
      insert into core.organization_partner_roles (company_uid, partner_uid, role_code, valid_from) values (v_co, v_pa, v_role, current_date) returning id into v_id;
    end if;
    if p_code = 'EMB' then update core.organizations set org_type = 'FGE' where org_uid = v_pa and org_type is null; end if;
  end if;
  update core.organization_partner_roles set details = coalesce(details, '{}'::jsonb) || v_own where id = v_id;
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
   where r.id = v_id and cp.company_uid = r.company_uid and cp.partner_uid = r.partner_uid and o.org_uid = cp.partner_uid;
end $function$;
revoke all on function md.role_row_save(text, uuid, text, jsonb) from public, anon, authenticated;

-- A type of organization, changed in Master Data
create function md.org_type_save(p_key text, p_data jsonb) returns void
language plpgsql security definer set search_path to 'public', 'pg_temp'
as $function$
begin
  if nullif(btrim(p_data ->> 'PTY_NAME'), '') is null then raise exception 'Name is required'; end if;
  insert into core.org_type as t (code, sort, name_en, name_ar, name_tr, name_fr, name_es, name_zh, name_de, name_hi, name_pt, name_ja, name_ru, name_ko, is_active)
  select p_key, coalesce((select max(sort) from core.org_type), 0) + 10, btrim(p_data ->> 'PTY_NAME'),
         n[1], n[2], n[3], n[4], n[5], n[6], n[7], n[8], n[9], n[10], n[11], upper(coalesce(p_data ->> 'ACTIVE', 'Y')) not in ('N', 'NO', 'FALSE', '0')
    from (select array_agg(coalesce(nullif(btrim(p_data ->> ('PTY_NAME_' || l)), ''), btrim(p_data ->> 'PTY_NAME')) order by i) as n
            from unnest(array['AR', 'TR', 'FR', 'ES', 'ZH', 'DE', 'HI', 'PT', 'JA', 'RU', 'KO']) with ordinality x (l, i)) y
  on conflict (code) do update set (name_en, name_ar, name_tr, name_fr, name_es, name_zh, name_de, name_hi, name_pt, name_ja, name_ru, name_ko, is_active)
    = (excluded.name_en, excluded.name_ar, excluded.name_tr, excluded.name_fr, excluded.name_es, excluded.name_zh, excluded.name_de, excluded.name_hi,
       excluded.name_pt, excluded.name_ja, excluded.name_ru, excluded.name_ko, excluded.is_active);
end $function$;
revoke all on function md.org_type_save(text, jsonb) from public, anon, authenticated;

-- md.apply_upsert and md.apply_delete: the role lists and the type list go to the functions above, the rest stays as it was
do $$
declare d text := pg_get_functiondef('md.apply_upsert(uuid,uuid,text,jsonb,uuid,uuid[],uuid[])'::regprocedure); a int; b int; o text;
begin
  a := strpos(d, '  elsif v_role is not null then'); b := strpos(d, E'\n  end if;\nend');
  if a = 0 or b < a then raise exception 'md.apply_upsert is not as expected'; end if;
  d := left(d, a - 1) || E'  elsif v_role is not null then\n    perform md.role_row_save(v_code, p_tenant, p_key, coalesce(p_data, ''{}''::jsonb));\n    return;\n'
    || E'  elsif v_code = ''PTY'' then\n    perform md.org_type_save(p_key, coalesce(p_data, ''{}''::jsonb));\n    return;' || substr(d, b);
  -- the type of an external organization, by the same rules as on its card
  o := E'     where cp.company_uid = v_co and cp.internal_code = p_key and o.org_uid = cp.partner_uid;\n    return;';
  if strpos(d, o) = 0 then raise exception 'md.apply_upsert is not as expected'; end if;
  d := replace(d, o, E'     where cp.company_uid = v_co and cp.internal_code = p_key and o.org_uid = cp.partner_uid;\n'
    || E'    if p_data ? ''ORG_TYPE'' then\n      select o.company_id into v_rel from core.organization_partners cp join core.organizations o on o.org_uid = cp.partner_uid\n'
    || E'       where cp.company_uid = v_co and cp.internal_code = p_key and o.org_type is distinct from nullif(p_data ->> ''ORG_TYPE'', '''');\n'
    || E'      if v_rel is not null then perform public.fn_org_type_set(v_rel, p_data ->> ''ORG_TYPE''); end if;\n    end if;\n    return;');
  execute d;

  d := pg_get_functiondef('md.apply_delete(uuid,uuid,text,jsonb)'::regprocedure);
  a := strpos(d, '  elsif v_role is not null then'); b := strpos(d, E'\n  end if;\n  if md.is_view');
  if a = 0 or b < a then raise exception 'md.apply_delete is not as expected'; end if;
  d := left(d, a - 1) || E'  elsif v_role is not null then\n    update core.organization_partner_roles set details = details - (v_code || ''_CODE''), is_active = false\n'
    || E'     where id = md.role_row(v_code, p_tenant, p_key);\n    return;\n'
    || E'  elsif v_code = ''PTY'' then\n    update core.org_type set is_active = false where code = p_key;\n    return;' || substr(d, b);
  execute d;
end $$;

-- The names of the types are kept in core.org_type, not in md.pty
do $$
declare d text := pg_get_functiondef('md.name_lists()'::regprocedure);
begin
  execute regexp_replace(d, E'\\n  \\(''PTY''[^\\n]*', '');
end $$;

-- The lists themselves
update public.mdx_tables set core_sql = md.role_list_sql(code) where code in ('VND', 'CUS', 'LSP', 'BNK', 'GOV', 'NGO', 'EMB');
update public.mdx_tables set
  core_sql = $q$select 'a1000000-0000-0000-0000-000000000001'::uuid as tenant_id, t.code as row_key, now() as updated_at, null::uuid as updated_by,
    '{}'::uuid[] as assigned_tenants, '{}'::uuid[] as assigned_departments, t.code as pty_code, t.name_en as pty_name, t.name_ar as pty_name_ar, t.name_tr as pty_name_tr,
    t.name_fr as pty_name_fr, t.name_es as pty_name_es, t.name_zh as pty_name_zh, t.name_de as pty_name_de, t.name_hi as pty_name_hi, t.name_pt as pty_name_pt,
    t.name_ja as pty_name_ja, t.name_ru as pty_name_ru, t.name_ko as pty_name_ko, t.is_active as active, null::jsonb as extra
   from core.org_type t$q$,
  cols = (select jsonb_agg(c order by i) from jsonb_array_elements(cols) with ordinality x (c, i) where c ->> 'n' not in ('PREFIX', 'FLOWS', 'ASG_CODE', 'ACTIVE'))
         || '[{"n": "ACTIVE", "t": "yesno"}]'::jsonb
 where code = 'PTY';
update public.mdx_tables set
  core_sql = replace(core_sql, 'AS extra', 'AS extra, o.org_type'),
  cols = (select jsonb_agg(c order by i) from (
            select c, i::numeric from jsonb_array_elements(cols) with ordinality x (c, i)
            union all select '{"n": "ORG_TYPE", "t": "text", "ref": "PTY"}'::jsonb, (select i + 0.5 from jsonb_array_elements(cols) with ordinality y (c, i) where c ->> 'n' = 'PRT_TYPE')) z)
 where code = 'PRT' and core_sql is not null and not cols @> '[{"n": "ORG_TYPE"}]';

update public.mdx_tables set title = 'GOVERNMENTAL AUTHORITIES' where code = 'GOV' and title = 'GOVERNMENT';
update public.mdx_tables set title = 'NON-GOVERNMENTAL ORGANIZATIONS' where code = 'NGO' and title = 'NON-GOVERNMENTAL ORGANISATIONS';
update public.mdx_tables set title = 'FOREIGN GOVERNMENT ENTITIES' where code = 'EMB' and title = 'EMBASSIES';
update public.mdx_tables set grp = 'Organization' where grp = 'Organisation';
-- A database built from the files has no rows in public.mdx_tables, so there the view is written out: the text of the live one.
do $do$
begin
  if exists (select 1 from public.mdx_tables) then perform md.rebuild_view(); return; end if;
  create or replace view public.mdx_rows as
 SELECT table_id,
    tenant_id,
    row_key,
    data,
    updated_at,
    updated_by,
    assigned_tenants,
    assigned_departments
   FROM ( SELECT 'acfc2f27-42a6-4173-9b71-f01c4d044ac6'::uuid AS table_id,
            acc.tenant_id,
            acc.row_key,
            (COALESCE(acc.extra, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('ACC_CODE', acc.acc_code, 'ACC_NAME', acc.acc_name, 'ACC_NAME_AR', acc.acc_name_ar, 'ACC_NAME_TR', acc.acc_name_tr, 'ACC_NAME_FR', acc.acc_name_fr, 'ACC_NAME_ES', acc.acc_name_es, 'ACC_NAME_ZH', acc.acc_name_zh, 'ACC_NAME_DE', acc.acc_name_de, 'ACC_NAME_HI', acc.acc_name_hi, 'ACC_NAME_PT', acc.acc_name_pt, 'ACC_NAME_JA', acc.acc_name_ja, 'ACC_NAME_RU', acc.acc_name_ru, 'ACC_NAME_KO', acc.acc_name_ko, 'COMPANY', acc.company, 'NATURAL_ACC', acc.natural_acc, 'ACC_TYPE', acc.acc_type, 'PARENT_ACC', acc.parent_acc, 'ACTIVE',
                CASE
                    WHEN acc.active THEN 'Y'::text
                    WHEN (NOT acc.active) THEN 'N'::text
                    ELSE NULL::text
                END))) AS data,
            acc.updated_at,
            acc.updated_by,
            acc.assigned_tenants,
            acc.assigned_departments
           FROM md.acc
        UNION ALL
         SELECT '256a9ab0-e186-4b8e-ad44-a66e3d5ad47e'::uuid AS table_id,
            bmk.tenant_id,
            bmk.row_key,
            (COALESCE(bmk.extra, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('BMK_ID', bmk.bmk_id, 'FLW_CODE', bmk.flw_code, 'CNT_CODE', bmk.cnt_code, 'POL', bmk.pol, 'POD', bmk.pod, 'MOT_CODE', bmk.mot_code, 'EXW', bmk.exw, 'FOB', bmk.fob, 'CPT', bmk.cpt, 'CIP', bmk.cip, 'DAP', bmk.dap))) AS data,
            bmk.updated_at,
            bmk.updated_by,
            bmk.assigned_tenants,
            bmk.assigned_departments
           FROM md.bmk
        UNION ALL
         SELECT '14396a1a-63d5-4f86-8b75-f76a28ecfae4'::uuid AS table_id,
            src_bnk.tenant_id,
            src_bnk.row_key,
            (COALESCE(src_bnk.extra, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('BNK_CODE', src_bnk.bnk_code, 'PRT_CODE', src_bnk.prt_code, 'BNK_NAME', src_bnk.bnk_name, 'PRT_TYPE', src_bnk.prt_type, 'CNT_CODE', src_bnk.cnt_code, 'SWIFT_BIC', src_bnk.swift_bic, 'IBAN_BANK_CODE', src_bnk.iban_bank_code, 'IBAN_FORMAT', src_bnk.iban_format, 'IBAN_SOURCE', src_bnk.iban_source, 'ACCOUNT_IBAN', src_bnk.account_iban, 'ACCOUNT_IBAN_CHECK', src_bnk.account_iban_check, 'BRANCH_COUNT', src_bnk.branch_count, 'BRANCH', src_bnk.branch, 'SERVICES', src_bnk.services, 'CONTACT_NAME', src_bnk.contact_name, 'PHONE', src_bnk.phone, 'ACTIVE',
                CASE
                    WHEN src_bnk.active THEN 'Y'::text
                    WHEN (NOT src_bnk.active) THEN 'N'::text
                    ELSE NULL::text
                END))) AS data,
            src_bnk.updated_at,
            src_bnk.updated_by,
            src_bnk.assigned_tenants,
            src_bnk.assigned_departments
           FROM ( SELECT l.tenant_id,
                    cp.internal_code AS row_key,
                    COALESCE(cp.updated_at, cp.created_at) AS updated_at,
                    NULL::uuid AS updated_by,
                    '{}'::uuid[] AS assigned_tenants,
                    '{}'::uuid[] AS assigned_departments,
                    cp.internal_code AS bnk_code,
                    cp.internal_code AS prt_code,
                    COALESCE(cp.display_name, o.legal_name_en) AS bnk_name,
                    'BNK'::text AS prt_type,
                    COALESCE((cp.custom_fields ->> 'CNT_CODE'::text), (o.country_code)::text) AS cnt_code,
                    (r.details ->> 'SWIFT_BIC'::text) AS swift_bic,
                    (r.details ->> 'IBAN_BANK_CODE'::text) AS iban_bank_code,
                    (r.details ->> 'IBAN_FORMAT'::text) AS iban_format,
                    (r.details ->> 'IBAN_SOURCE'::text) AS iban_source,
                    (r.details ->> 'ACCOUNT_IBAN'::text) AS account_iban,
                    (r.details ->> 'ACCOUNT_IBAN_CHECK'::text) AS account_iban_check,
                        CASE
                            WHEN ((r.details ->> 'BRANCH_COUNT'::text) ~ '^-?[0-9]*\.?[0-9]+$'::text) THEN ((r.details ->> 'BRANCH_COUNT'::text))::numeric
                            ELSE NULL::numeric
                        END AS branch_count,
                    (r.details ->> 'BRANCH'::text) AS branch,
                    (r.details ->> 'SERVICES'::text) AS services,
                    (r.details ->> 'CONTACT_NAME'::text) AS contact_name,
                    (r.details ->> 'PHONE'::text) AS phone,
                    (r.is_active AND COALESCE(cp.is_active, true) AND (cp.status <> 'ON_HOLD'::text)) AS active,
                    NULLIF((r.details - '{BNK_CODE,PRT_CODE,BNK_NAME,PRT_TYPE,CNT_CODE,SWIFT_BIC,IBAN_BANK_CODE,IBAN_FORMAT,IBAN_SOURCE,ACCOUNT_IBAN,ACCOUNT_IBAN_CHECK,BRANCH_COUNT,BRANCH,SERVICES,CONTACT_NAME,PHONE,ACTIVE}'::text[]), '{}'::jsonb) AS extra
                   FROM (((core.organization_partner_roles r
                     JOIN core.organization_partners cp ON ((((cp.company_uid)::text = (r.company_uid)::text) AND ((cp.partner_uid)::text = (r.partner_uid)::text))))
                     JOIN core.organizations o ON (((o.org_uid)::text = (r.partner_uid)::text)))
                     JOIN core.org_tenant_link l ON (((l.org_uid)::text = (r.company_uid)::text)))
                  WHERE ((r.role_code = 'BNK'::text) AND (cp.internal_code IS NOT NULL) AND (r.is_active OR (r.details ? 'BNK_CODE'::text)) AND ((r.valid_to IS NULL) OR (r.valid_to >= CURRENT_DATE)))) src_bnk
        UNION ALL
         SELECT 'a5a51631-0315-4246-ba36-25b68efa2833'::uuid AS table_id,
            bty.tenant_id,
            bty.row_key,
            (COALESCE(bty.extra, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('BTY_CODE', bty.bty_code, 'BTY_NAME', bty.bty_name, 'BTY_NAME_AR', bty.bty_name_ar, 'BTY_NAME_TR', bty.bty_name_tr, 'BTY_NAME_FR', bty.bty_name_fr, 'BTY_NAME_ES', bty.bty_name_es, 'BTY_NAME_ZH', bty.bty_name_zh, 'BTY_NAME_DE', bty.bty_name_de, 'BTY_NAME_HI', bty.bty_name_hi, 'BTY_NAME_PT', bty.bty_name_pt, 'BTY_NAME_JA', bty.bty_name_ja, 'BTY_NAME_RU', bty.bty_name_ru, 'BTY_NAME_KO', bty.bty_name_ko, 'OPERATIONAL',
                CASE
                    WHEN bty.operational THEN 'Y'::text
                    WHEN (NOT bty.operational) THEN 'N'::text
                    ELSE NULL::text
                END, 'ACTIVE',
                CASE
                    WHEN bty.active THEN 'Y'::text
                    WHEN (NOT bty.active) THEN 'N'::text
                    ELSE NULL::text
                END))) AS data,
            bty.updated_at,
            bty.updated_by,
            bty.assigned_tenants,
            bty.assigned_departments
           FROM md.bty
        UNION ALL
         SELECT 'b9c3a81e-7f07-443e-9e7e-fc46a12d5e17'::uuid AS table_id,
            cnt.tenant_id,
            cnt.row_key,
            (COALESCE(cnt.extra, '{}'::jsonb) || jsonb_strip_nulls((jsonb_build_object('CNT_CODE', cnt.cnt_code, 'CNT_NAME', cnt.cnt_name, 'CNT_NAME_AR', cnt.cnt_name_ar, 'CNT_NAME_TR', cnt.cnt_name_tr, 'CNT_NAME_FR', cnt.cnt_name_fr, 'CNT_NAME_ES', cnt.cnt_name_es, 'CNT_NAME_ZH', cnt.cnt_name_zh, 'CNT_NAME_DE', cnt.cnt_name_de, 'CNT_NAME_HI', cnt.cnt_name_hi, 'CNT_NAME_PT', cnt.cnt_name_pt, 'CNT_NAME_JA', cnt.cnt_name_ja, 'CNT_NAME_RU', cnt.cnt_name_ru, 'CNT_NAME_KO', cnt.cnt_name_ko, 'ISO3', cnt.iso3, 'REGION', cnt.region, 'CUR_CODE', cnt.cur_code, 'PREF_COO', cnt.pref_coo, 'TRADE_AGREEMENT', cnt.trade_agreement, 'FLAG_SMALL', cnt.flag_small, 'ISO_NUM', cnt.iso_num, 'OFFICIAL_NAME', cnt.official_name, 'OFFICIAL_NAME_AR', cnt.official_name_ar, 'OFFICIAL_NAME_TR', cnt.official_name_tr, 'OFFICIAL_NAME_FR', cnt.official_name_fr, 'OFFICIAL_NAME_ES', cnt.official_name_es, 'OFFICIAL_NAME_ZH', cnt.official_name_zh, 'OFFICIAL_NAME_DE', cnt.official_name_de, 'OFFICIAL_NAME_HI', cnt.official_name_hi, 'OFFICIAL_NAME_PT', cnt.official_name_pt, 'OFFICIAL_NAME_JA', cnt.official_name_ja, 'OFFICIAL_NAME_RU', cnt.official_name_ru, 'OFFICIAL_NAME_KO', cnt.official_name_ko, 'CONTINENT', cnt.continent, 'SUBREGION', cnt.subregion, 'CAPITAL', cnt.capital, 'CAPITAL_UNL', cnt.capital_unl, 'LANGUAGES', cnt.languages, 'DIAL_PREFIX', cnt.dial_prefix, 'TIME_ZONE', cnt.time_zone, 'UTC_OFFSET', cnt.utc_offset) || jsonb_build_object('WEEKEND', cnt.weekend, 'LANDLOCKED',
                CASE
                    WHEN cnt.landlocked THEN 'Y'::text
                    WHEN (NOT cnt.landlocked) THEN 'N'::text
                    ELSE NULL::text
                END, 'TRADE_BLOCS', cnt.trade_blocs, 'WTO_MEMBER',
                CASE
                    WHEN cnt.wto_member THEN 'Y'::text
                    WHEN (NOT cnt.wto_member) THEN 'N'::text
                    ELSE NULL::text
                END, 'TLD', cnt.tld, 'TAX_ID_FORMAT', cnt.tax_id_format, 'PRESIDENT', cnt.president, 'PRIME_MINISTER', cnt.prime_minister, 'LEADERS_CHECKED', cnt.leaders_checked, 'FLAG_MEDIUM', cnt.flag_medium, 'FLAG_LARGE', cnt.flag_large, 'PHONE_FORMAT', cnt.phone_format, 'PHONE_PATTERN', cnt.phone_pattern, 'TAX_ID_PATTERN', cnt.tax_id_pattern, 'ACTIVE',
                CASE
                    WHEN cnt.active THEN 'Y'::text
                    WHEN (NOT cnt.active) THEN 'N'::text
                    ELSE NULL::text
                END)))) AS data,
            cnt.updated_at,
            cnt.updated_by,
            cnt.assigned_tenants,
            cnt.assigned_departments
           FROM md.cnt
        UNION ALL
         SELECT '10711a5c-37a6-4346-b240-6e55b5f7a5d5'::uuid AS table_id,
            coo.tenant_id,
            coo.row_key,
            (COALESCE(coo.extra, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('COO_CODE', coo.coo_code, 'COO_NAME', coo.coo_name, 'COO_NAME_AR', coo.coo_name_ar, 'COO_NAME_TR', coo.coo_name_tr, 'COO_NAME_FR', coo.coo_name_fr, 'COO_NAME_ES', coo.coo_name_es, 'COO_NAME_ZH', coo.coo_name_zh, 'COO_NAME_DE', coo.coo_name_de, 'COO_NAME_HI', coo.coo_name_hi, 'COO_NAME_PT', coo.coo_name_pt, 'COO_NAME_JA', coo.coo_name_ja, 'COO_NAME_RU', coo.coo_name_ru, 'COO_NAME_KO', coo.coo_name_ko, 'REGIME', coo.regime, 'AGREEMENT', coo.agreement, 'AGREEMENT_TYPE', coo.agreement_type, 'PARTIES', coo.parties, 'ISSUING_BODY', coo.issuing_body, 'PREFERENTIAL',
                CASE
                    WHEN coo.preferential THEN 'Y'::text
                    WHEN (NOT coo.preferential) THEN 'N'::text
                    ELSE NULL::text
                END, 'APPLIES_TO_FLOW', coo.applies_to_flow))) AS data,
            coo.updated_at,
            coo.updated_by,
            coo.assigned_tenants,
            coo.assigned_departments
           FROM md.coo
        UNION ALL
         SELECT '4ffba148-a789-40e6-8b2e-c2615162f482'::uuid AS table_id,
            cur.tenant_id,
            cur.row_key,
            (COALESCE(cur.extra, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('CUR_CODE', cur.cur_code, 'CUR_NAME', cur.cur_name, 'CUR_NAME_AR', cur.cur_name_ar, 'CUR_NAME_TR', cur.cur_name_tr, 'CUR_NAME_FR', cur.cur_name_fr, 'CUR_NAME_ES', cur.cur_name_es, 'CUR_NAME_ZH', cur.cur_name_zh, 'CUR_NAME_DE', cur.cur_name_de, 'CUR_NAME_HI', cur.cur_name_hi, 'CUR_NAME_PT', cur.cur_name_pt, 'CUR_NAME_JA', cur.cur_name_ja, 'CUR_NAME_RU', cur.cur_name_ru, 'CUR_NAME_KO', cur.cur_name_ko, 'SYMBOL', cur.symbol, 'DECIMALS', cur.decimals, 'ACTIVE',
                CASE
                    WHEN cur.active THEN 'Y'::text
                    WHEN (NOT cur.active) THEN 'N'::text
                    ELSE NULL::text
                END, 'LATEST_FX_DATE', cur.latest_fx_date, 'RATE_TO_EGP', cur.rate_to_egp, 'FX_AUTO_UPDATE',
                CASE
                    WHEN cur.fx_auto_update THEN 'Y'::text
                    WHEN (NOT cur.fx_auto_update) THEN 'N'::text
                    ELSE NULL::text
                END, 'FX_SOURCE', cur.fx_source, 'BUDGET_YEAR', cur.budget_year, 'BUDGET_M01', cur.budget_m01, 'BUDGET_M02', cur.budget_m02, 'BUDGET_M03', cur.budget_m03, 'BUDGET_M04', cur.budget_m04, 'BUDGET_M05', cur.budget_m05, 'BUDGET_M06', cur.budget_m06, 'BUDGET_M07', cur.budget_m07, 'BUDGET_M08', cur.budget_m08, 'BUDGET_M09', cur.budget_m09, 'BUDGET_M10', cur.budget_m10, 'BUDGET_M11', cur.budget_m11, 'BUDGET_M12', cur.budget_m12))) AS data,
            cur.updated_at,
            cur.updated_by,
            cur.assigned_tenants,
            cur.assigned_departments
           FROM md.cur
        UNION ALL
         SELECT 'ded943d2-0e9a-4246-8cc0-b99bde4844b0'::uuid AS table_id,
            src_cus.tenant_id,
            src_cus.row_key,
            (COALESCE(src_cus.extra, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('CUS_CODE', src_cus.cus_code, 'PRT_CODE', src_cus.prt_code, 'CUS_NAME', src_cus.cus_name, 'PRT_TYPE', src_cus.prt_type, 'CNT_CODE', src_cus.cnt_code, 'FLW_CODE', src_cus.flw_code, 'CUS_CLASS', src_cus.cus_class, 'CUS_TYPE', src_cus.cus_type, 'DEFAULT_INC', src_cus.default_inc, 'DEFAULT_PAY', src_cus.default_pay, 'DEFAULT_CUR', src_cus.default_cur, 'DEFAULT_MOT', src_cus.default_mot, 'POL_CODE', src_cus.pol_code, 'POD_CODE', src_cus.pod_code, 'PAY_LEGACY', src_cus.pay_legacy, 'PAY_SOURCE', src_cus.pay_source, 'SALES_USR', src_cus.sales_usr, 'ACTIVE',
                CASE
                    WHEN src_cus.active THEN 'Y'::text
                    WHEN (NOT src_cus.active) THEN 'N'::text
                    ELSE NULL::text
                END))) AS data,
            src_cus.updated_at,
            src_cus.updated_by,
            src_cus.assigned_tenants,
            src_cus.assigned_departments
           FROM ( SELECT l.tenant_id,
                    cp.internal_code AS row_key,
                    COALESCE(cp.updated_at, cp.created_at) AS updated_at,
                    NULL::uuid AS updated_by,
                    '{}'::uuid[] AS assigned_tenants,
                    '{}'::uuid[] AS assigned_departments,
                    cp.internal_code AS cus_code,
                    cp.internal_code AS prt_code,
                    COALESCE(cp.display_name, o.legal_name_en) AS cus_name,
                    'CUS'::text AS prt_type,
                    COALESCE((cp.custom_fields ->> 'CNT_CODE'::text), (o.country_code)::text) AS cnt_code,
                    (r.details ->> 'FLW_CODE'::text) AS flw_code,
                    (r.details ->> 'CUS_CLASS'::text) AS cus_class,
                    (r.details ->> 'CUS_TYPE'::text) AS cus_type,
                    (r.details ->> 'DEFAULT_INC'::text) AS default_inc,
                    (r.details ->> 'DEFAULT_PAY'::text) AS default_pay,
                    (r.details ->> 'DEFAULT_CUR'::text) AS default_cur,
                    (r.details ->> 'DEFAULT_MOT'::text) AS default_mot,
                    (r.details ->> 'POL_CODE'::text) AS pol_code,
                    (r.details ->> 'POD_CODE'::text) AS pod_code,
                    (r.details ->> 'PAY_LEGACY'::text) AS pay_legacy,
                    (r.details ->> 'PAY_SOURCE'::text) AS pay_source,
                    (r.details ->> 'SALES_USR'::text) AS sales_usr,
                    (r.is_active AND COALESCE(cp.is_active, true) AND (cp.status <> 'ON_HOLD'::text)) AS active,
                    NULLIF((r.details - '{CUS_CODE,PRT_CODE,CUS_NAME,PRT_TYPE,CNT_CODE,FLW_CODE,CUS_CLASS,CUS_TYPE,DEFAULT_INC,DEFAULT_PAY,DEFAULT_CUR,DEFAULT_MOT,POL_CODE,POD_CODE,PAY_LEGACY,PAY_SOURCE,SALES_USR,ACTIVE}'::text[]), '{}'::jsonb) AS extra
                   FROM (((core.organization_partner_roles r
                     JOIN core.organization_partners cp ON ((((cp.company_uid)::text = (r.company_uid)::text) AND ((cp.partner_uid)::text = (r.partner_uid)::text))))
                     JOIN core.organizations o ON (((o.org_uid)::text = (r.partner_uid)::text)))
                     JOIN core.org_tenant_link l ON (((l.org_uid)::text = (r.company_uid)::text)))
                  WHERE ((r.role_code = 'CUS'::text) AND (cp.internal_code IS NOT NULL) AND (r.is_active OR (r.details ? 'CUS_CODE'::text)) AND ((r.valid_to IS NULL) OR (r.valid_to >= CURRENT_DATE)))) src_cus
        UNION ALL
         SELECT '8e261710-92f2-46d4-b6dd-77fd2cc85530'::uuid AS table_id,
            doc.tenant_id,
            doc.row_key,
            (COALESCE(doc.extra, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('DOC_CODE', doc.doc_code, 'DOC_NAME', doc.doc_name, 'DOC_NAME_AR', doc.doc_name_ar, 'DOC_NAME_TR', doc.doc_name_tr, 'DOC_NAME_FR', doc.doc_name_fr, 'DOC_NAME_ES', doc.doc_name_es, 'DOC_NAME_ZH', doc.doc_name_zh, 'DOC_NAME_DE', doc.doc_name_de, 'DOC_NAME_HI', doc.doc_name_hi, 'DOC_NAME_PT', doc.doc_name_pt, 'DOC_NAME_JA', doc.doc_name_ja, 'DOC_NAME_RU', doc.doc_name_ru, 'DOC_NAME_KO', doc.doc_name_ko, 'DOC_LIST', doc.doc_list, 'ISSUED_BY', doc.issued_by, 'FIN', doc.fin, 'LIN', doc.lin, 'FOU', doc.fou, 'LOU', doc.lou, 'UND_CODE', doc.und_code, 'UND_NAME', doc.und_name, 'UND_DESC', doc.und_desc, 'CXD_CODE', doc.cxd_code, 'CXD_NAME', doc.cxd_name, 'CXD_GROUP', doc.cxd_group, 'ACI_EG', doc.aci_eg, 'ACI_MOT', doc.aci_mot, 'ACI_FORMAT', doc.aci_format, 'APPLIES_TO_MOT', doc.applies_to_mot, 'REMARK', doc.remark))) AS data,
            doc.updated_at,
            doc.updated_by,
            doc.assigned_tenants,
            doc.assigned_departments
           FROM md.doc
        UNION ALL
         SELECT '02c55844-8afe-4b37-bb20-a22204530835'::uuid AS table_id,
            src_dpt.tenant_id,
            src_dpt.row_key,
            (COALESCE(src_dpt.extra, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('DPT_CODE', src_dpt.dpt_code, 'DPT_NAME', src_dpt.dpt_name, 'COST_CENTER', src_dpt.cost_center, 'ACTIVE',
                CASE
                    WHEN src_dpt.active THEN 'Y'::text
                    WHEN (NOT src_dpt.active) THEN 'N'::text
                    ELSE NULL::text
                END))) AS data,
            src_dpt.updated_at,
            src_dpt.updated_by,
            src_dpt.assigned_tenants,
            src_dpt.assigned_departments
           FROM ( SELECT d.company_id AS tenant_id,
                    d.code AS row_key,
                    COALESCE(d.updated_at, d.created_at) AS updated_at,
                    NULL::uuid AS updated_by,
                    '{}'::uuid[] AS assigned_tenants,
                    '{}'::uuid[] AS assigned_departments,
                    d.code AS dpt_code,
                    d.name AS dpt_name,
                    d.cost_center,
                    d.is_active AS active,
                    jsonb_build_object('DEPT_ID', (d.id)::text) AS extra
                   FROM departments d) src_dpt
        UNION ALL
         SELECT 'ec1b2951-4556-44be-ae60-bb2dabe0b2cb'::uuid AS table_id,
            src_emb.tenant_id,
            src_emb.row_key,
            (COALESCE(src_emb.extra, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('EMB_CODE', src_emb.emb_code, 'PRT_CODE', src_emb.prt_code, 'EMB_NAME', src_emb.emb_name, 'PRT_TYPE', src_emb.prt_type, 'CNT_CODE', src_emb.cnt_code, 'HOME_CNT', src_emb.home_cnt, 'HOME_CNT_NAME', src_emb.home_cnt_name, 'MISSION_TYPE', src_emb.mission_type, 'HEAD_TITLE', src_emb.head_title, 'LEGALISATION',
                CASE
                    WHEN src_emb.legalisation THEN 'Y'::text
                    WHEN (NOT src_emb.legalisation) THEN 'N'::text
                    ELSE NULL::text
                END, 'WEBSITE', src_emb.website, 'PHONE', src_emb.phone, 'ACTIVE',
                CASE
                    WHEN src_emb.active THEN 'Y'::text
                    WHEN (NOT src_emb.active) THEN 'N'::text
                    ELSE NULL::text
                END))) AS data,
            src_emb.updated_at,
            src_emb.updated_by,
            src_emb.assigned_tenants,
            src_emb.assigned_departments
           FROM ( SELECT l.tenant_id,
                    cp.internal_code AS row_key,
                    COALESCE(cp.updated_at, cp.created_at) AS updated_at,
                    NULL::uuid AS updated_by,
                    '{}'::uuid[] AS assigned_tenants,
                    '{}'::uuid[] AS assigned_departments,
                    cp.internal_code AS emb_code,
                    cp.internal_code AS prt_code,
                    COALESCE(cp.display_name, o.legal_name_en) AS emb_name,
                    'EMB'::text AS prt_type,
                    COALESCE((cp.custom_fields ->> 'CNT_CODE'::text), (o.country_code)::text) AS cnt_code,
                    (r.details ->> 'HOME_CNT'::text) AS home_cnt,
                    (r.details ->> 'HOME_CNT_NAME'::text) AS home_cnt_name,
                    (r.details ->> 'MISSION_TYPE'::text) AS mission_type,
                    (r.details ->> 'HEAD_TITLE'::text) AS head_title,
                    md.yn((r.details ->> 'LEGALISATION'::text)) AS legalisation,
                    (r.details ->> 'WEBSITE'::text) AS website,
                    (r.details ->> 'PHONE'::text) AS phone,
                    (r.is_active AND COALESCE(cp.is_active, true) AND (cp.status <> 'ON_HOLD'::text)) AS active,
                    NULLIF((r.details - '{EMB_CODE,PRT_CODE,EMB_NAME,PRT_TYPE,CNT_CODE,HOME_CNT,HOME_CNT_NAME,MISSION_TYPE,HEAD_TITLE,LEGALISATION,WEBSITE,PHONE,ACTIVE}'::text[]), '{}'::jsonb) AS extra
                   FROM (((core.organization_partner_roles r
                     JOIN core.organization_partners cp ON ((((cp.company_uid)::text = (r.company_uid)::text) AND ((cp.partner_uid)::text = (r.partner_uid)::text))))
                     JOIN core.organizations o ON (((o.org_uid)::text = (r.partner_uid)::text)))
                     JOIN core.org_tenant_link l ON (((l.org_uid)::text = (r.company_uid)::text)))
                  WHERE ((r.role_code = 'GOV'::text) AND (o.org_type = 'FGE'::text) AND (cp.internal_code IS NOT NULL) AND (r.is_active OR (r.details ? 'EMB_CODE'::text)) AND ((r.valid_to IS NULL) OR (r.valid_to >= CURRENT_DATE)))) src_emb
        UNION ALL
         SELECT '445c304c-148e-4bf2-b4a1-913bb69f714e'::uuid AS table_id,
            equ.tenant_id,
            equ.row_key,
            (COALESCE(equ.extra, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('EQU_CODE', equ.equ_code, 'EQU_NAME', equ.equ_name, 'EQU_NAME_AR', equ.equ_name_ar, 'EQU_NAME_TR', equ.equ_name_tr, 'EQU_NAME_FR', equ.equ_name_fr, 'EQU_NAME_ES', equ.equ_name_es, 'EQU_NAME_ZH', equ.equ_name_zh, 'EQU_NAME_DE', equ.equ_name_de, 'EQU_NAME_HI', equ.equ_name_hi, 'EQU_NAME_PT', equ.equ_name_pt, 'EQU_NAME_JA', equ.equ_name_ja, 'EQU_NAME_RU', equ.equ_name_ru, 'EQU_NAME_KO', equ.equ_name_ko, 'EQU_CLASS', equ.equ_class, 'STD_CODE', equ.std_code, 'APPLIES_TO_MOT', equ.applies_to_mot, 'LENGTH_CM', equ.length_cm, 'WIDTH_CM', equ.width_cm, 'HEIGHT_CM', equ.height_cm, 'VOLUME_CBM', equ.volume_cbm, 'TARE_KG', equ.tare_kg, 'MAX_GROSS_KG', equ.max_gross_kg, 'CAPACITY_KG', equ.capacity_kg, 'UTILISED_KG', equ.utilised_kg, 'TEU', equ.teu, 'PALLETS', equ.pallets, 'UOM_CODE', equ.uom_code, 'NOTE', equ.note))) AS data,
            equ.updated_at,
            equ.updated_by,
            equ.assigned_tenants,
            equ.assigned_departments
           FROM md.equ
        UNION ALL
         SELECT 'b6110fd5-310d-42e5-b702-3a72a61914ef'::uuid AS table_id,
            flw.tenant_id,
            flw.row_key,
            (COALESCE(flw.extra, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('FLW_CODE', flw.flw_code, 'FLW_NAME', flw.flw_name, 'FLW_NAME_AR', flw.flw_name_ar, 'FLW_NAME_TR', flw.flw_name_tr, 'FLW_NAME_FR', flw.flw_name_fr, 'FLW_NAME_ES', flw.flw_name_es, 'FLW_NAME_ZH', flw.flw_name_zh, 'FLW_NAME_DE', flw.flw_name_de, 'FLW_NAME_HI', flw.flw_name_hi, 'FLW_NAME_PT', flw.flw_name_pt, 'FLW_NAME_JA', flw.flw_name_ja, 'FLW_NAME_RU', flw.flw_name_ru, 'FLW_NAME_KO', flw.flw_name_ko, 'DIRECTION', flw.direction, 'SCOPE', flw.scope, 'ORDER_TABLE', flw.order_table, 'SOURCE_DPT', flw.source_dpt, 'CUSTOMS_REQUIRED',
                CASE
                    WHEN flw.customs_required THEN 'Y'::text
                    WHEN (NOT flw.customs_required) THEN 'N'::text
                    ELSE NULL::text
                END, 'PRT_TYPE', flw.prt_type, 'ORIGIN', flw.origin, 'CHECK_POL',
                CASE
                    WHEN flw.check_pol THEN 'Y'::text
                    WHEN (NOT flw.check_pol) THEN 'N'::text
                    ELSE NULL::text
                END, 'ALLOWED_INC', flw.allowed_inc, 'ALLOWED_MOT', flw.allowed_mot, 'NOTE', flw.note))) AS data,
            flw.updated_at,
            flw.updated_by,
            flw.assigned_tenants,
            flw.assigned_departments
           FROM md.flw
        UNION ALL
         SELECT '429550bd-25e1-415c-8691-8f772203e0d2'::uuid AS table_id,
            src_gov.tenant_id,
            src_gov.row_key,
            (COALESCE(src_gov.extra, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('GOV_CODE', src_gov.gov_code, 'PRT_CODE', src_gov.prt_code, 'GOV_NAME', src_gov.gov_name, 'PRT_TYPE', src_gov.prt_type, 'CNT_CODE', src_gov.cnt_code, 'JURISDICTION', src_gov.jurisdiction, 'FLOWS', src_gov.flows, 'PORTAL_URL', src_gov.portal_url, 'CONTACT_NAME', src_gov.contact_name, 'PHONE', src_gov.phone, 'ACTIVE',
                CASE
                    WHEN src_gov.active THEN 'Y'::text
                    WHEN (NOT src_gov.active) THEN 'N'::text
                    ELSE NULL::text
                END))) AS data,
            src_gov.updated_at,
            src_gov.updated_by,
            src_gov.assigned_tenants,
            src_gov.assigned_departments
           FROM ( SELECT l.tenant_id,
                    cp.internal_code AS row_key,
                    COALESCE(cp.updated_at, cp.created_at) AS updated_at,
                    NULL::uuid AS updated_by,
                    '{}'::uuid[] AS assigned_tenants,
                    '{}'::uuid[] AS assigned_departments,
                    cp.internal_code AS gov_code,
                    cp.internal_code AS prt_code,
                    COALESCE(cp.display_name, o.legal_name_en) AS gov_name,
                    'GOV'::text AS prt_type,
                    COALESCE((cp.custom_fields ->> 'CNT_CODE'::text), (o.country_code)::text) AS cnt_code,
                    (r.details ->> 'JURISDICTION'::text) AS jurisdiction,
                    (r.details ->> 'FLOWS'::text) AS flows,
                    (r.details ->> 'PORTAL_URL'::text) AS portal_url,
                    (r.details ->> 'CONTACT_NAME'::text) AS contact_name,
                    (r.details ->> 'PHONE'::text) AS phone,
                    (r.is_active AND COALESCE(cp.is_active, true) AND (cp.status <> 'ON_HOLD'::text)) AS active,
                    NULLIF((r.details - '{GOV_CODE,PRT_CODE,GOV_NAME,PRT_TYPE,CNT_CODE,JURISDICTION,FLOWS,PORTAL_URL,CONTACT_NAME,PHONE,ACTIVE}'::text[]), '{}'::jsonb) AS extra
                   FROM (((core.organization_partner_roles r
                     JOIN core.organization_partners cp ON ((((cp.company_uid)::text = (r.company_uid)::text) AND ((cp.partner_uid)::text = (r.partner_uid)::text))))
                     JOIN core.organizations o ON (((o.org_uid)::text = (r.partner_uid)::text)))
                     JOIN core.org_tenant_link l ON (((l.org_uid)::text = (r.company_uid)::text)))
                  WHERE ((r.role_code = 'GOV'::text) AND (o.org_type IS DISTINCT FROM 'FGE'::text) AND (cp.internal_code IS NOT NULL) AND (r.is_active OR (r.details ? 'GOV_CODE'::text)) AND ((r.valid_to IS NULL) OR (r.valid_to >= CURRENT_DATE)))) src_gov
        UNION ALL
         SELECT '51c6c5ed-80f7-4340-a18c-b0aaf7ca1506'::uuid AS table_id,
            hsc.tenant_id,
            hsc.row_key,
            (COALESCE(hsc.extra, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('HSC_CODE', hsc.hsc_code, 'HS6', hsc.hs6, 'HSC_DESC', hsc.hsc_desc, 'HSC_DESC_AR', hsc.hsc_desc_ar, 'HSC_DESC_TR', hsc.hsc_desc_tr, 'HSC_DESC_FR', hsc.hsc_desc_fr, 'HSC_DESC_ES', hsc.hsc_desc_es, 'HSC_DESC_ZH', hsc.hsc_desc_zh, 'HSC_DESC_DE', hsc.hsc_desc_de, 'HSC_DESC_HI', hsc.hsc_desc_hi, 'HSC_DESC_PT', hsc.hsc_desc_pt, 'HSC_DESC_JA', hsc.hsc_desc_ja, 'HSC_DESC_RU', hsc.hsc_desc_ru, 'HSC_DESC_KO', hsc.hsc_desc_ko, 'CHAPTER', hsc.chapter, 'STAT_UOM', hsc.stat_uom, 'IMPORT_RESTRICTED', hsc.import_restricted, 'REMARK', hsc.remark))) AS data,
            hsc.updated_at,
            hsc.updated_by,
            hsc.assigned_tenants,
            hsc.assigned_departments
           FROM md.hsc
        UNION ALL
         SELECT 'ed175444-d28f-4f8d-9978-f054dd5e4c41'::uuid AS table_id,
            icr.tenant_id,
            icr.row_key,
            (COALESCE(icr.extra, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('ICR_CODE', icr.icr_code, 'FLW_CODE', icr.flw_code, 'SVC_CODE', icr.svc_code, 'SVC_NAME', icr.svc_name, 'NODE', icr.node, 'REQ', icr.req, 'EXW',
                CASE
                    WHEN icr.exw THEN 'Y'::text
                    WHEN (NOT icr.exw) THEN 'N'::text
                    ELSE NULL::text
                END, 'FCS', icr.fcs, 'FCC', icr.fcc, 'FAS', icr.fas, 'FOB',
                CASE
                    WHEN icr.fob THEN 'Y'::text
                    WHEN (NOT icr.fob) THEN 'N'::text
                    ELSE NULL::text
                END, 'CFR', icr.cfr, 'CIF', icr.cif, 'CPT',
                CASE
                    WHEN icr.cpt THEN 'Y'::text
                    WHEN (NOT icr.cpt) THEN 'N'::text
                    ELSE NULL::text
                END, 'CIP',
                CASE
                    WHEN icr.cip THEN 'Y'::text
                    WHEN (NOT icr.cip) THEN 'N'::text
                    ELSE NULL::text
                END, 'DAP',
                CASE
                    WHEN icr.dap THEN 'Y'::text
                    WHEN (NOT icr.dap) THEN 'N'::text
                    ELSE NULL::text
                END, 'DPU', icr.dpu, 'DDP', icr.ddp, 'RULE_SOURCE', icr.rule_source, 'NOTE', icr.note))) AS data,
            icr.updated_at,
            icr.updated_by,
            icr.assigned_tenants,
            icr.assigned_departments
           FROM md.icr
        UNION ALL
         SELECT '773911d9-fd05-488a-9a28-97ef5eea03d9'::uuid AS table_id,
            inc.tenant_id,
            inc.row_key,
            (COALESCE(inc.extra, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('INC_CODE', inc.inc_code, 'INC_NAME', inc.inc_name, 'INC_NAME_AR', inc.inc_name_ar, 'INC_NAME_TR', inc.inc_name_tr, 'INC_NAME_FR', inc.inc_name_fr, 'INC_NAME_ES', inc.inc_name_es, 'INC_NAME_ZH', inc.inc_name_zh, 'INC_NAME_DE', inc.inc_name_de, 'INC_NAME_HI', inc.inc_name_hi, 'INC_NAME_PT', inc.inc_name_pt, 'INC_NAME_JA', inc.inc_name_ja, 'INC_NAME_RU', inc.inc_name_ru, 'INC_NAME_KO', inc.inc_name_ko, 'MOT_SCOPE', inc.mot_scope, 'RISK_TRANSFER', inc.risk_transfer, 'PACKING', inc.packing, 'LOADING_AT_SELLER', inc.loading_at_seller, 'PRE_CARRIAGE', inc.pre_carriage, 'EXPORT_LICENCE', inc.export_licence, 'EXPORT_CUSTOMS', inc.export_customs, 'ORIGIN_STORAGE', inc.origin_storage, 'ORIGIN_PORT_DUES', inc.origin_port_dues, 'ORIGIN_HANDLING', inc.origin_handling, 'ORIGIN_LOADING', inc.origin_loading, 'MAIN_CARRIAGE', inc.main_carriage, 'CARGO_INSURANCE', inc.cargo_insurance, 'DESTINATION_UNLOADING', inc.destination_unloading, 'DESTINATION_STORAGE', inc.destination_storage, 'DESTINATION_PORT_DUES', inc.destination_port_dues, 'DESTINATION_HANDLING', inc.destination_handling, 'ON_CARRIAGE', inc.on_carriage, 'UNLOADING_AT_BUYER', inc.unloading_at_buyer, 'IMPORT_LICENCE', inc.import_licence, 'IMPORT_CUSTOMS', inc.import_customs, 'IMPORT_DUTY_TAX', inc.import_duty_tax, 'COST_GROUP', inc.cost_group, 'RATE_AS', inc.rate_as, 'DUTY_BASIS', inc.duty_basis, 'NOTE', inc.note))) AS data,
            inc.updated_at,
            inc.updated_by,
            inc.assigned_tenants,
            inc.assigned_departments
           FROM md.inc
        UNION ALL
         SELECT 'c963bf5f-4f9f-4e1c-a0b5-e56a6c090fa0'::uuid AS table_id,
            irl.tenant_id,
            irl.row_key,
            (COALESCE(irl.extra, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('IRL_ID', irl.irl_id, 'PREFIX', irl.prefix, 'DESC_HAS', irl.desc_has, 'HSC_CODE', irl.hsc_code, 'UOM_CODE', irl.uom_code, 'KGM', irl.kgm, 'NO_UOM_ONLY',
                CASE
                    WHEN irl.no_uom_only THEN 'Y'::text
                    WHEN (NOT irl.no_uom_only) THEN 'N'::text
                    ELSE NULL::text
                END, 'NOTE', irl.note))) AS data,
            irl.updated_at,
            irl.updated_by,
            irl.assigned_tenants,
            irl.assigned_departments
           FROM md.irl
        UNION ALL
         SELECT '4a113a15-195a-4f4d-9be1-166ddaa2a848'::uuid AS table_id,
            src_itm.tenant_id,
            src_itm.row_key,
            (COALESCE(src_itm.extra, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('ITM_CODE', src_itm.itm_code, 'ITM_DESC', src_itm.itm_desc, 'BARCODE', src_itm.barcode, 'MC4_CODE', src_itm.mc4_code, 'MC3_CODE', src_itm.mc3_code, 'MC2_CODE', src_itm.mc2_code, 'MC1_CODE', src_itm.mc1_code, 'BASE_UOM', src_itm.base_uom, 'KGM_PER_UOM', src_itm.kgm_per_uom, 'FG_KGM', src_itm.fg_kgm, 'HSC_CODE', src_itm.hsc_code, 'HS_STATUS', src_itm.hs_status, 'UOM_PRED', src_itm.uom_pred, 'UOM_WHY', src_itm.uom_why, 'CBM_PER_UOM', src_itm.cbm_per_uom, 'ORIGIN_CNT', src_itm.origin_cnt, 'DEFAULT_VND', src_itm.default_vnd, 'INV_CATEGORY', src_itm.inv_category, 'INV_CATEGORY_NAME', src_itm.inv_category_name, 'PUR_CATEGORY', src_itm.pur_category, 'PUR_SUB_CATEGORY', src_itm.pur_sub_category, 'SALES_CATEGORIES', src_itm.sales_categories, 'SALES_CATEGORY', src_itm.sales_category, 'CATALOG', src_itm.catalog, 'BRAND', src_itm.brand, 'FAMILY', src_itm.family, 'SUB_FAMILY', src_itm.sub_family, 'ACTIVE',
                CASE
                    WHEN src_itm.active THEN 'Y'::text
                    WHEN (NOT src_itm.active) THEN 'N'::text
                    ELSE NULL::text
                END))) AS data,
            src_itm.updated_at,
            src_itm.updated_by,
            src_itm.assigned_tenants,
            src_itm.assigned_departments
           FROM ( SELECT l.tenant_id,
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
                    NULL::text AS cbm_per_uom,
                    NULL::text AS origin_cnt,
                    NULL::text AS default_vnd,
                    (i.attrs ->> 'X_INV_CATEGORY'::text) AS inv_category,
                    (i.attrs ->> 'X_INV_CATEGORY_NAME'::text) AS inv_category_name,
                    (i.attrs ->> 'X_PUR_CATEGORY'::text) AS pur_category,
                    (i.attrs ->> 'X_PUR_SUB_CATEGORY'::text) AS pur_sub_category,
                    (i.attrs ->> 'X_SALES_CATEGORIES'::text) AS sales_categories,
                    (i.attrs ->> 'X_SALES_CATEGORY'::text) AS sales_category,
                    (i.attrs ->> 'X_CATALOG'::text) AS catalog,
                    (i.attrs ->> 'X_BRAND'::text) AS brand,
                    (i.attrs ->> 'X_FAMILY'::text) AS family,
                    (i.attrs ->> 'X_SUB_FAMILY'::text) AS sub_family,
                    (i.status = ANY (ARRAY['ACTIVE'::text, 'PHASE_OUT'::text, 'PENDING_APPROVAL'::text, 'DRAFT'::text])) AS active,
                    NULLIF((i.attrs - ARRAY['X_MC3_CODE'::text, 'X_MC4_CODE'::text, 'X_HS_STATUS'::text, 'X_UOM_WHY'::text, 'X_INV_CATEGORY'::text, 'X_INV_CATEGORY_NAME'::text, 'X_PUR_CATEGORY'::text, 'X_PUR_SUB_CATEGORY'::text, 'X_SALES_CATEGORIES'::text, 'X_SALES_CATEGORY'::text, 'X_CATALOG'::text, 'X_BRAND'::text, 'X_FAMILY'::text, 'X_SUB_FAMILY'::text]), '{}'::jsonb) AS extra
                   FROM (goods_services.goods_services i
                     JOIN core.org_tenant_link l ON (((l.org_uid)::text = (i.company_uid)::text)))) src_itm
        UNION ALL
         SELECT '9dae35e6-9dbe-4be3-b313-260f4e76de8a'::uuid AS table_id,
            loc.tenant_id,
            loc.row_key,
            (COALESCE(loc.extra, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('LOC_CODE', loc.loc_code, 'LOC_NAME', loc.loc_name, 'LOC_NAME_AR', loc.loc_name_ar, 'LOC_NAME_TR', loc.loc_name_tr, 'LOC_NAME_FR', loc.loc_name_fr, 'LOC_NAME_ES', loc.loc_name_es, 'LOC_NAME_ZH', loc.loc_name_zh, 'LOC_NAME_DE', loc.loc_name_de, 'LOC_NAME_HI', loc.loc_name_hi, 'LOC_NAME_PT', loc.loc_name_pt, 'LOC_NAME_JA', loc.loc_name_ja, 'LOC_NAME_RU', loc.loc_name_ru, 'LOC_NAME_KO', loc.loc_name_ko, 'STY_CODE', loc.sty_code, 'LTY_CODE', loc.lty_code, 'PARENT_LOC', loc.parent_loc, 'OWNER_PRT', loc.owner_prt, 'CNT_CODE', loc.cnt_code, 'CITY', loc.city, 'ADDRESS', loc.address, 'MOT_LIST', loc.mot_list, 'ACTIVE',
                CASE
                    WHEN loc.active THEN 'Y'::text
                    WHEN (NOT loc.active) THEN 'N'::text
                    ELSE NULL::text
                END))) AS data,
            loc.updated_at,
            loc.updated_by,
            loc.assigned_tenants,
            loc.assigned_departments
           FROM md.loc
        UNION ALL
         SELECT 'bade6ec1-abba-4356-8e81-9910baed176f'::uuid AS table_id,
            src_lsp.tenant_id,
            src_lsp.row_key,
            (COALESCE(src_lsp.extra, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('LSP_CODE', src_lsp.lsp_code, 'PRT_CODE', src_lsp.prt_code, 'LSP_NAME', src_lsp.lsp_name, 'PRT_TYPE', src_lsp.prt_type, 'XPL_CODE', src_lsp.xpl_code, 'SERVICES_MOT', src_lsp.services_mot, 'API_INTEGRATION',
                CASE
                    WHEN src_lsp.api_integration THEN 'Y'::text
                    WHEN (NOT src_lsp.api_integration) THEN 'N'::text
                    ELSE NULL::text
                END, 'APPROVED',
                CASE
                    WHEN src_lsp.approved THEN 'Y'::text
                    WHEN (NOT src_lsp.approved) THEN 'N'::text
                    ELSE NULL::text
                END, 'CONTRACT_START', src_lsp.contract_start, 'CONTRACT_END', src_lsp.contract_end, 'RATING_TAG', src_lsp.rating_tag))) AS data,
            src_lsp.updated_at,
            src_lsp.updated_by,
            src_lsp.assigned_tenants,
            src_lsp.assigned_departments
           FROM ( SELECT l.tenant_id,
                    COALESCE(NULLIF((r.details ->> 'LSP_CODE'::text), ''::text), cp.internal_code) AS row_key,
                    COALESCE(cp.updated_at, cp.created_at) AS updated_at,
                    NULL::uuid AS updated_by,
                    '{}'::uuid[] AS assigned_tenants,
                    '{}'::uuid[] AS assigned_departments,
                    COALESCE(NULLIF((r.details ->> 'LSP_CODE'::text), ''::text), cp.internal_code) AS lsp_code,
                    cp.internal_code AS prt_code,
                    COALESCE(cp.display_name, o.legal_name_en) AS lsp_name,
                    'LSP'::text AS prt_type,
                    (r.details ->> 'XPL_CODE'::text) AS xpl_code,
                    (r.details ->> 'SERVICES_MOT'::text) AS services_mot,
                    md.yn((r.details ->> 'API_INTEGRATION'::text)) AS api_integration,
                    md.yn((r.details ->> 'APPROVED'::text)) AS approved,
                    (r.details ->> 'CONTRACT_START'::text) AS contract_start,
                    (r.details ->> 'CONTRACT_END'::text) AS contract_end,
                    (r.details ->> 'RATING_TAG'::text) AS rating_tag,
                    NULLIF((r.details - '{LSP_CODE,PRT_CODE,LSP_NAME,PRT_TYPE,XPL_CODE,SERVICES_MOT,API_INTEGRATION,APPROVED,CONTRACT_START,CONTRACT_END,RATING_TAG}'::text[]), '{}'::jsonb) AS extra
                   FROM (((core.organization_partner_roles r
                     JOIN core.organization_partners cp ON ((((cp.company_uid)::text = (r.company_uid)::text) AND ((cp.partner_uid)::text = (r.partner_uid)::text))))
                     JOIN core.organizations o ON (((o.org_uid)::text = (r.partner_uid)::text)))
                     JOIN core.org_tenant_link l ON (((l.org_uid)::text = (r.company_uid)::text)))
                  WHERE ((r.role_code = 'LSP'::text) AND (cp.internal_code IS NOT NULL) AND (r.is_active OR (r.details ? 'LSP_CODE'::text)) AND ((r.valid_to IS NULL) OR (r.valid_to >= CURRENT_DATE)))) src_lsp
        UNION ALL
         SELECT 'ff6a5415-04a0-4542-9b97-2f245aa98f19'::uuid AS table_id,
            lty.tenant_id,
            lty.row_key,
            (COALESCE(lty.extra, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('LTY_CODE', lty.lty_code, 'LTY_NAME', lty.lty_name, 'LTY_NAME_AR', lty.lty_name_ar, 'LTY_NAME_TR', lty.lty_name_tr, 'LTY_NAME_FR', lty.lty_name_fr, 'LTY_NAME_ES', lty.lty_name_es, 'LTY_NAME_ZH', lty.lty_name_zh, 'LTY_NAME_DE', lty.lty_name_de, 'LTY_NAME_HI', lty.lty_name_hi, 'LTY_NAME_PT', lty.lty_name_pt, 'LTY_NAME_JA', lty.lty_name_ja, 'LTY_NAME_RU', lty.lty_name_ru, 'LTY_NAME_KO', lty.lty_name_ko, 'LEVEL', lty.level))) AS data,
            lty.updated_at,
            lty.updated_by,
            lty.assigned_tenants,
            lty.assigned_departments
           FROM md.lty
        UNION ALL
         SELECT 'd9b9a85b-a47c-4784-8d75-54eb23b206ec'::uuid AS table_id,
            mc1.tenant_id,
            mc1.row_key,
            (COALESCE(mc1.extra, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('MC1_CODE', mc1.mc1_code, 'MC1_NAME', mc1.mc1_name, 'MC1_NAME_AR', mc1.mc1_name_ar, 'MC1_NAME_TR', mc1.mc1_name_tr, 'MC1_NAME_FR', mc1.mc1_name_fr, 'MC1_NAME_ES', mc1.mc1_name_es, 'MC1_NAME_ZH', mc1.mc1_name_zh, 'MC1_NAME_DE', mc1.mc1_name_de, 'MC1_NAME_HI', mc1.mc1_name_hi, 'MC1_NAME_PT', mc1.mc1_name_pt, 'MC1_NAME_JA', mc1.mc1_name_ja, 'MC1_NAME_RU', mc1.mc1_name_ru, 'MC1_NAME_KO', mc1.mc1_name_ko))) AS data,
            mc1.updated_at,
            mc1.updated_by,
            mc1.assigned_tenants,
            mc1.assigned_departments
           FROM md.mc1
        UNION ALL
         SELECT 'b3eda5ef-c79a-4e74-a162-69cd724d69f5'::uuid AS table_id,
            mc2.tenant_id,
            mc2.row_key,
            (COALESCE(mc2.extra, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('MC2_CODE', mc2.mc2_code, 'MC1_CODE', mc2.mc1_code, 'MC2_NAME', mc2.mc2_name, 'MC2_NAME_AR', mc2.mc2_name_ar, 'MC2_NAME_TR', mc2.mc2_name_tr, 'MC2_NAME_FR', mc2.mc2_name_fr, 'MC2_NAME_ES', mc2.mc2_name_es, 'MC2_NAME_ZH', mc2.mc2_name_zh, 'MC2_NAME_DE', mc2.mc2_name_de, 'MC2_NAME_HI', mc2.mc2_name_hi, 'MC2_NAME_PT', mc2.mc2_name_pt, 'MC2_NAME_JA', mc2.mc2_name_ja, 'MC2_NAME_RU', mc2.mc2_name_ru, 'MC2_NAME_KO', mc2.mc2_name_ko))) AS data,
            mc2.updated_at,
            mc2.updated_by,
            mc2.assigned_tenants,
            mc2.assigned_departments
           FROM md.mc2
        UNION ALL
         SELECT 'c84e9dc5-1d50-4601-930a-6d9cdea589eb'::uuid AS table_id,
            mc3.tenant_id,
            mc3.row_key,
            (COALESCE(mc3.extra, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('MC3_CODE', mc3.mc3_code, 'MC2_CODE', mc3.mc2_code, 'MC3_NAME', mc3.mc3_name, 'MC3_NAME_AR', mc3.mc3_name_ar, 'MC3_NAME_TR', mc3.mc3_name_tr, 'MC3_NAME_FR', mc3.mc3_name_fr, 'MC3_NAME_ES', mc3.mc3_name_es, 'MC3_NAME_ZH', mc3.mc3_name_zh, 'MC3_NAME_DE', mc3.mc3_name_de, 'MC3_NAME_HI', mc3.mc3_name_hi, 'MC3_NAME_PT', mc3.mc3_name_pt, 'MC3_NAME_JA', mc3.mc3_name_ja, 'MC3_NAME_RU', mc3.mc3_name_ru, 'MC3_NAME_KO', mc3.mc3_name_ko))) AS data,
            mc3.updated_at,
            mc3.updated_by,
            mc3.assigned_tenants,
            mc3.assigned_departments
           FROM md.mc3
        UNION ALL
         SELECT '2919ade3-669e-43d3-866c-7a3c3537b47a'::uuid AS table_id,
            mc4.tenant_id,
            mc4.row_key,
            (COALESCE(mc4.extra, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('MC4_CODE', mc4.mc4_code, 'MC3_CODE', mc4.mc3_code, 'MC4_NAME', mc4.mc4_name, 'MC4_NAME_AR', mc4.mc4_name_ar, 'MC4_NAME_TR', mc4.mc4_name_tr, 'MC4_NAME_FR', mc4.mc4_name_fr, 'MC4_NAME_ES', mc4.mc4_name_es, 'MC4_NAME_ZH', mc4.mc4_name_zh, 'MC4_NAME_DE', mc4.mc4_name_de, 'MC4_NAME_HI', mc4.mc4_name_hi, 'MC4_NAME_PT', mc4.mc4_name_pt, 'MC4_NAME_JA', mc4.mc4_name_ja, 'MC4_NAME_RU', mc4.mc4_name_ru, 'MC4_NAME_KO', mc4.mc4_name_ko))) AS data,
            mc4.updated_at,
            mc4.updated_by,
            mc4.assigned_tenants,
            mc4.assigned_departments
           FROM md.mc4
        UNION ALL
         SELECT '7de939d7-a4d1-4f19-a507-d51e1d93f80b'::uuid AS table_id,
            mot.tenant_id,
            mot.row_key,
            (COALESCE(mot.extra, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('MOT_CODE', mot.mot_code, 'MOT_NAME', mot.mot_name, 'MOT_NAME_AR', mot.mot_name_ar, 'MOT_NAME_TR', mot.mot_name_tr, 'MOT_NAME_FR', mot.mot_name_fr, 'MOT_NAME_ES', mot.mot_name_es, 'MOT_NAME_ZH', mot.mot_name_zh, 'MOT_NAME_DE', mot.mot_name_de, 'MOT_NAME_HI', mot.mot_name_hi, 'MOT_NAME_PT', mot.mot_name_pt, 'MOT_NAME_JA', mot.mot_name_ja, 'MOT_NAME_RU', mot.mot_name_ru, 'MOT_NAME_KO', mot.mot_name_ko, 'MODE', mot.mode, 'SCOPE', mot.scope, 'DEFAULT_EQU', mot.default_equ, 'CHARGE_UOM', mot.charge_uom, 'CAPACITY_KG', mot.capacity_kg, 'UTIL_PCT', mot.util_pct, 'UTIL_KG', mot.util_kg, 'EPS', mot.eps))) AS data,
            mot.updated_at,
            mot.updated_by,
            mot.assigned_tenants,
            mot.assigned_departments
           FROM md.mot
        UNION ALL
         SELECT 'fa4c314f-fd7d-492c-9450-76a8cfe913ab'::uuid AS table_id,
            src_ngo.tenant_id,
            src_ngo.row_key,
            (COALESCE(src_ngo.extra, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('NGO_CODE', src_ngo.ngo_code, 'PRT_CODE', src_ngo.prt_code, 'NGO_NAME', src_ngo.ngo_name, 'PRT_TYPE', src_ngo.prt_type, 'CNT_CODE', src_ngo.cnt_code, 'NGO_CLASS', src_ngo.ngo_class, 'REG_NO', src_ngo.reg_no, 'SERVICES', src_ngo.services, 'WEBSITE', src_ngo.website, 'PHONE', src_ngo.phone, 'ACTIVE',
                CASE
                    WHEN src_ngo.active THEN 'Y'::text
                    WHEN (NOT src_ngo.active) THEN 'N'::text
                    ELSE NULL::text
                END))) AS data,
            src_ngo.updated_at,
            src_ngo.updated_by,
            src_ngo.assigned_tenants,
            src_ngo.assigned_departments
           FROM ( SELECT l.tenant_id,
                    cp.internal_code AS row_key,
                    COALESCE(cp.updated_at, cp.created_at) AS updated_at,
                    NULL::uuid AS updated_by,
                    '{}'::uuid[] AS assigned_tenants,
                    '{}'::uuid[] AS assigned_departments,
                    cp.internal_code AS ngo_code,
                    cp.internal_code AS prt_code,
                    COALESCE(cp.display_name, o.legal_name_en) AS ngo_name,
                    'NGO'::text AS prt_type,
                    COALESCE((cp.custom_fields ->> 'CNT_CODE'::text), (o.country_code)::text) AS cnt_code,
                    (r.details ->> 'NGO_CLASS'::text) AS ngo_class,
                    (r.details ->> 'REG_NO'::text) AS reg_no,
                    (r.details ->> 'SERVICES'::text) AS services,
                    (r.details ->> 'WEBSITE'::text) AS website,
                    (r.details ->> 'PHONE'::text) AS phone,
                    (r.is_active AND COALESCE(cp.is_active, true) AND (cp.status <> 'ON_HOLD'::text)) AS active,
                    NULLIF((r.details - '{NGO_CODE,PRT_CODE,NGO_NAME,PRT_TYPE,CNT_CODE,NGO_CLASS,REG_NO,SERVICES,WEBSITE,PHONE,ACTIVE}'::text[]), '{}'::jsonb) AS extra
                   FROM (((core.organization_partner_roles r
                     JOIN core.organization_partners cp ON ((((cp.company_uid)::text = (r.company_uid)::text) AND ((cp.partner_uid)::text = (r.partner_uid)::text))))
                     JOIN core.organizations o ON (((o.org_uid)::text = (r.partner_uid)::text)))
                     JOIN core.org_tenant_link l ON (((l.org_uid)::text = (r.company_uid)::text)))
                  WHERE ((r.role_code = 'NGO'::text) AND (cp.internal_code IS NOT NULL) AND (r.is_active OR (r.details ? 'NGO_CODE'::text)) AND ((r.valid_to IS NULL) OR (r.valid_to >= CURRENT_DATE)))) src_ngo
        UNION ALL
         SELECT 'badb7fb6-906c-4e18-ad7e-eb8fa4bbae5a'::uuid AS table_id,
            pay.tenant_id,
            pay.row_key,
            (COALESCE(pay.extra, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('PAY_CODE', pay.pay_code, 'S1_MODE', pay.s1_mode, 'S1_REF', pay.s1_ref, 'S1_DAYS', pay.s1_days, 'S1_PCT', pay.s1_pct, 'S2_MODE', pay.s2_mode, 'S2_REF', pay.s2_ref, 'S2_DAYS', pay.s2_days, 'S2_PCT', pay.s2_pct, 'SYSTEM_CODE', pay.system_code, 'DESCRIPTION', pay.description, 'DESCRIPTION_AR', pay.description_ar, 'DESCRIPTION_TR', pay.description_tr, 'DESCRIPTION_FR', pay.description_fr, 'DESCRIPTION_ES', pay.description_es, 'DESCRIPTION_ZH', pay.description_zh, 'DESCRIPTION_DE', pay.description_de, 'DESCRIPTION_HI', pay.description_hi, 'DESCRIPTION_PT', pay.description_pt, 'DESCRIPTION_JA', pay.description_ja, 'DESCRIPTION_RU', pay.description_ru, 'DESCRIPTION_KO', pay.description_ko, 'STATUS', pay.status, 'APPLIES_TO', pay.applies_to, 'LEGACY', pay.legacy, 'NOTE', pay.note))) AS data,
            pay.updated_at,
            pay.updated_by,
            pay.assigned_tenants,
            pay.assigned_departments
           FROM md.pay
        UNION ALL
         SELECT '115190ab-e70d-46a7-9dd8-f03f2e386763'::uuid AS table_id,
            pct.tenant_id,
            pct.row_key,
            (COALESCE(pct.extra, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('PCT_CODE', pct.pct_code, 'PCT_NAME', pct.pct_name, 'PCT_NAME_AR', pct.pct_name_ar, 'PCT_NAME_TR', pct.pct_name_tr, 'PCT_NAME_FR', pct.pct_name_fr, 'PCT_NAME_ES', pct.pct_name_es, 'PCT_NAME_ZH', pct.pct_name_zh, 'PCT_NAME_DE', pct.pct_name_de, 'PCT_NAME_HI', pct.pct_name_hi, 'PCT_NAME_PT', pct.pct_name_pt, 'PCT_NAME_JA', pct.pct_name_ja, 'PCT_NAME_RU', pct.pct_name_ru, 'PCT_NAME_KO', pct.pct_name_ko, 'PRT_TYPE', pct.prt_type))) AS data,
            pct.updated_at,
            pct.updated_by,
            pct.assigned_tenants,
            pct.assigned_departments
           FROM md.pct
        UNION ALL
         SELECT 'd1ee2fb5-c555-43f7-910a-48f62b800cfe'::uuid AS table_id,
            pdp.tenant_id,
            pdp.row_key,
            (COALESCE(pdp.extra, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('PDP_CODE', pdp.pdp_code, 'BRN_CODE', pdp.brn_code, 'PRT_CODE', pdp.prt_code, 'PRT_NAME', pdp.prt_name, 'CNT_CODE', pdp.cnt_code, 'BRN_NAME', pdp.brn_name, 'PDT_CODE', pdp.pdt_code, 'PDT_NAME', pdp.pdt_name, 'PDP_NAME', pdp.pdp_name, 'PDP_NAME_AR', pdp.pdp_name_ar, 'PDP_NAME_TR', pdp.pdp_name_tr, 'PDP_NAME_FR', pdp.pdp_name_fr, 'PDP_NAME_ES', pdp.pdp_name_es, 'PDP_NAME_ZH', pdp.pdp_name_zh, 'PDP_NAME_DE', pdp.pdp_name_de, 'PDP_NAME_HI', pdp.pdp_name_hi, 'PDP_NAME_PT', pdp.pdp_name_pt, 'PDP_NAME_JA', pdp.pdp_name_ja, 'PDP_NAME_RU', pdp.pdp_name_ru, 'PDP_NAME_KO', pdp.pdp_name_ko, 'EMAIL', pdp.email, 'PHONE', pdp.phone, 'HEAD_PUS', pdp.head_pus, 'ACTIVE',
                CASE
                    WHEN pdp.active THEN 'Y'::text
                    WHEN (NOT pdp.active) THEN 'N'::text
                    ELSE NULL::text
                END))) AS data,
            pdp.updated_at,
            pdp.updated_by,
            pdp.assigned_tenants,
            pdp.assigned_departments
           FROM md.pdp
        UNION ALL
         SELECT '2fc91c9a-c1b3-4229-884b-454873f8e180'::uuid AS table_id,
            pdt.tenant_id,
            pdt.row_key,
            (COALESCE(pdt.extra, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('PDT_CODE', pdt.pdt_code, 'PDT_NAME', pdt.pdt_name, 'PDT_NAME_AR', pdt.pdt_name_ar, 'PDT_NAME_TR', pdt.pdt_name_tr, 'PDT_NAME_FR', pdt.pdt_name_fr, 'PDT_NAME_ES', pdt.pdt_name_es, 'PDT_NAME_ZH', pdt.pdt_name_zh, 'PDT_NAME_DE', pdt.pdt_name_de, 'PDT_NAME_HI', pdt.pdt_name_hi, 'PDT_NAME_PT', pdt.pdt_name_pt, 'PDT_NAME_JA', pdt.pdt_name_ja, 'PDT_NAME_RU', pdt.pdt_name_ru, 'PDT_NAME_KO', pdt.pdt_name_ko, 'ACTIVE',
                CASE
                    WHEN pdt.active THEN 'Y'::text
                    WHEN (NOT pdt.active) THEN 'N'::text
                    ELSE NULL::text
                END))) AS data,
            pdt.updated_at,
            pdt.updated_by,
            pdt.assigned_tenants,
            pdt.assigned_departments
           FROM md.pdt
        UNION ALL
         SELECT '57aaaf87-0927-4c64-9453-928ca9708ed7'::uuid AS table_id,
            src_prb.tenant_id,
            src_prb.row_key,
            (COALESCE(src_prb.extra, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('BRN_CODE', src_prb.brn_code, 'PRC_CODE', src_prb.prc_code, 'PRT_CODE', src_prb.prt_code, 'PRT_NAME', src_prb.prt_name, 'CNT_CODE', src_prb.cnt_code, 'BTY_CODE', src_prb.bty_code, 'BTY_NAME', src_prb.bty_name, 'BRN_NAME', src_prb.brn_name, 'BRANCH_SWIFT', src_prb.branch_swift, 'CITY', src_prb.city, 'ADDRESS', src_prb.address, 'LOC_CODE', src_prb.loc_code, 'PARENT_BRN', src_prb.parent_brn, 'PHONE', src_prb.phone, 'EMAIL', src_prb.email, 'WORKING_HOURS', src_prb.working_hours, 'ACTIVE',
                CASE
                    WHEN src_prb.active THEN 'Y'::text
                    WHEN (NOT src_prb.active) THEN 'N'::text
                    ELSE NULL::text
                END))) AS data,
            src_prb.updated_at,
            src_prb.updated_by,
            src_prb.assigned_tenants,
            src_prb.assigned_departments
           FROM ( SELECT t.tenant_id,
                    l.legacy_code AS row_key,
                    l.created_at AS updated_at,
                    NULL::uuid AS updated_by,
                    '{}'::uuid[] AS assigned_tenants,
                    '{}'::uuid[] AS assigned_departments,
                    l.legacy_code AS brn_code,
                    ((l.prt_code || '-'::text) || (l.country_code)::text) AS prc_code,
                    l.prt_code,
                    COALESCE(cp.display_name, o.legal_name_en) AS prt_name,
                    (l.country_code)::text AS cnt_code,
                    l.site_type AS bty_code,
                    s.sty_name AS bty_name,
                    l.name_en AS brn_name,
                    l.branch_swift,
                    l.city_name AS city,
                    l.address,
                    l.loc_code,
                    l.parent_code AS parent_brn,
                    l.phone,
                    l.email,
                    l.working_hours,
                    l.is_active AS active,
                    NULL::jsonb AS extra
                   FROM ((((core.org_locations l
                     JOIN core.org_tenant_link t ON (((t.org_uid)::text = l.owner_company_uid)))
                     LEFT JOIN core.organization_partners cp ON ((((cp.company_uid)::text = l.owner_company_uid) AND (cp.internal_code = l.prt_code))))
                     LEFT JOIN core.organizations o ON (((o.org_uid)::text = (l.org_uid)::text)))
                     LEFT JOIN md.sty s ON (((s.sty_code = l.site_type) AND (s.tenant_id = 'a1000000-0000-0000-0000-000000000001'::uuid))))
                  WHERE (l.legacy_code IS NOT NULL)) src_prb
        UNION ALL
         SELECT 'cd909489-8cf8-4cd5-8866-be7dfd43221b'::uuid AS table_id,
            prf.tenant_id,
            prf.row_key,
            (COALESCE(prf.extra, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('PRF_CODE', prf.prf_code, 'PRF_NAME', prf.prf_name, 'PRF_NAME_AR', prf.prf_name_ar, 'PRF_NAME_TR', prf.prf_name_tr, 'PRF_NAME_FR', prf.prf_name_fr, 'PRF_NAME_ES', prf.prf_name_es, 'PRF_NAME_ZH', prf.prf_name_zh, 'PRF_NAME_DE', prf.prf_name_de, 'PRF_NAME_HI', prf.prf_name_hi, 'PRF_NAME_PT', prf.prf_name_pt, 'PRF_NAME_JA', prf.prf_name_ja, 'PRF_NAME_RU', prf.prf_name_ru, 'PRF_NAME_KO', prf.prf_name_ko, 'EVENT', prf.event))) AS data,
            prf.updated_at,
            prf.updated_by,
            prf.assigned_tenants,
            prf.assigned_departments
           FROM md.prf
        UNION ALL
         SELECT '66d34180-eaae-4db9-a7d2-d28ded3902ad'::uuid AS table_id,
            src_prt.tenant_id,
            src_prt.row_key,
            (COALESCE(src_prt.extra, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('PRT_CODE', src_prt.prt_code, 'PRT_NAME', src_prt.prt_name, 'NAME_AR', src_prt.name_ar, 'SHORT_CODE', src_prt.short_code, 'PRT_TYPE', src_prt.prt_type, 'ORG_TYPE', src_prt.org_type, 'PCT_CODE', src_prt.pct_code, 'FLW_CODE', src_prt.flw_code, 'ORIGIN', src_prt.origin, 'CNT_CODE', src_prt.cnt_code, 'CITY', src_prt.city, 'CUR_CODE', src_prt.cur_code, 'TAX_ID', src_prt.tax_id, 'CONTACT_EMAIL', src_prt.contact_email, 'STATUS_TAG', src_prt.status_tag, 'ACTIVE',
                CASE
                    WHEN src_prt.active THEN 'Y'::text
                    WHEN (NOT src_prt.active) THEN 'N'::text
                    ELSE NULL::text
                END))) AS data,
            src_prt.updated_at,
            src_prt.updated_by,
            src_prt.assigned_tenants,
            src_prt.assigned_departments
           FROM ( SELECT l.tenant_id,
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
                    NULLIF((COALESCE(cp.custom_fields, '{}'::jsonb) - ARRAY['NAME_AR'::text, 'SHORT_CODE'::text, 'PCT_CODE'::text, 'FLW_CODE'::text, 'ORIGIN'::text, 'CITY'::text, 'CUR_CODE'::text, 'CONTACT_EMAIL'::text, 'STATUS_TAG'::text, 'TAX_ID'::text, 'CNT_CODE'::text, 'departments'::text]), '{}'::jsonb) AS extra,
                    o.org_type
                   FROM (((core.organization_partners cp
                     JOIN core.org_tenant_link l ON (((l.org_uid)::text = (cp.company_uid)::text)))
                     JOIN core.organizations o ON (((o.org_uid)::text = (cp.partner_uid)::text)))
                     LEFT JOIN core.partner_code_link pcl ON (((pcl.company_uid = (cp.company_uid)::text) AND (pcl.internal_code = cp.internal_code))))
                  WHERE (cp.internal_code IS NOT NULL)) src_prt
        UNION ALL
         SELECT '3f7cb145-e968-4eaf-b15e-6124958723b3'::uuid AS table_id,
            src_pty.tenant_id,
            src_pty.row_key,
            (COALESCE(src_pty.extra, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('PTY_CODE', src_pty.pty_code, 'PTY_NAME', src_pty.pty_name, 'PTY_NAME_AR', src_pty.pty_name_ar, 'PTY_NAME_TR', src_pty.pty_name_tr, 'PTY_NAME_FR', src_pty.pty_name_fr, 'PTY_NAME_ES', src_pty.pty_name_es, 'PTY_NAME_ZH', src_pty.pty_name_zh, 'PTY_NAME_DE', src_pty.pty_name_de, 'PTY_NAME_HI', src_pty.pty_name_hi, 'PTY_NAME_PT', src_pty.pty_name_pt, 'PTY_NAME_JA', src_pty.pty_name_ja, 'PTY_NAME_RU', src_pty.pty_name_ru, 'PTY_NAME_KO', src_pty.pty_name_ko, 'ACTIVE',
                CASE
                    WHEN src_pty.active THEN 'Y'::text
                    WHEN (NOT src_pty.active) THEN 'N'::text
                    ELSE NULL::text
                END))) AS data,
            src_pty.updated_at,
            src_pty.updated_by,
            src_pty.assigned_tenants,
            src_pty.assigned_departments
           FROM ( SELECT 'a1000000-0000-0000-0000-000000000001'::uuid AS tenant_id,
                    t.code AS row_key,
                    now() AS updated_at,
                    NULL::uuid AS updated_by,
                    '{}'::uuid[] AS assigned_tenants,
                    '{}'::uuid[] AS assigned_departments,
                    t.code AS pty_code,
                    t.name_en AS pty_name,
                    t.name_ar AS pty_name_ar,
                    t.name_tr AS pty_name_tr,
                    t.name_fr AS pty_name_fr,
                    t.name_es AS pty_name_es,
                    t.name_zh AS pty_name_zh,
                    t.name_de AS pty_name_de,
                    t.name_hi AS pty_name_hi,
                    t.name_pt AS pty_name_pt,
                    t.name_ja AS pty_name_ja,
                    t.name_ru AS pty_name_ru,
                    t.name_ko AS pty_name_ko,
                    t.is_active AS active,
                    NULL::jsonb AS extra
                   FROM core.org_type t) src_pty
        UNION ALL
         SELECT 'fa82b634-e18e-4844-9342-13353e8639a6'::uuid AS table_id,
            src_pus.tenant_id,
            src_pus.row_key,
            (COALESCE(src_pus.extra, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('PUS_CODE', src_pus.pus_code, 'PDP_CODE', src_pus.pdp_code, 'PRT_CODE', src_pus.prt_code, 'PRT_NAME', src_pus.prt_name, 'CNT_CODE', src_pus.cnt_code, 'BRN_CODE', src_pus.brn_code, 'PDT_CODE', src_pus.pdt_code, 'FULL_NAME', src_pus.full_name, 'JOB_TITLE', src_pus.job_title, 'EMAIL', src_pus.email, 'PHONE', src_pus.phone, 'MOBILE', src_pus.mobile, 'TOP_MGMT',
                CASE
                    WHEN src_pus.top_mgmt THEN 'Y'::text
                    WHEN (NOT src_pus.top_mgmt) THEN 'N'::text
                    ELSE NULL::text
                END, 'MANAGER_PUS', src_pus.manager_pus, 'MANAGER_NAME', src_pus.manager_name, 'REGIONAL_PUS', src_pus.regional_pus, 'REGIONAL_NAME', src_pus.regional_name, 'ESCALATION', src_pus.escalation, 'MAIN_CONTACT',
                CASE
                    WHEN src_pus.main_contact THEN 'Y'::text
                    WHEN (NOT src_pus.main_contact) THEN 'N'::text
                    ELSE NULL::text
                END, 'PORTAL_USER',
                CASE
                    WHEN src_pus.portal_user THEN 'Y'::text
                    WHEN (NOT src_pus.portal_user) THEN 'N'::text
                    ELSE NULL::text
                END, 'ACTIVE',
                CASE
                    WHEN src_pus.active THEN 'Y'::text
                    WHEN (NOT src_pus.active) THEN 'N'::text
                    ELSE NULL::text
                END))) AS data,
            src_pus.updated_at,
            src_pus.updated_by,
            src_pus.assigned_tenants,
            src_pus.assigned_departments
           FROM ( SELECT c.owner_tenant_id AS tenant_id,
                    c.legacy_code AS row_key,
                    now() AS updated_at,
                    NULL::uuid AS updated_by,
                    '{}'::uuid[] AS assigned_tenants,
                    '{}'::uuid[] AS assigned_departments,
                    c.legacy_code AS pus_code,
                    c.pdp_code,
                    cp.internal_code AS prt_code,
                    COALESCE(cp.display_name, o.legal_name_en) AS prt_name,
                    (l.country_code)::text AS cnt_code,
                    l.legacy_code AS brn_code,
                    d.pdt_code,
                    c.full_name,
                    c.job_title,
                    c.email,
                    c.phone,
                    c.mobile,
                    c.top_mgmt,
                    c.manager_code AS manager_pus,
                    m.full_name AS manager_name,
                    c.regional_code AS regional_pus,
                    r.full_name AS regional_name,
                    c.escalation,
                    c.is_main AS main_contact,
                    c.portal_user,
                    c.is_active AS active,
                    NULL::jsonb AS extra
                   FROM ((((((partner_contacts c
                     LEFT JOIN core.organization_partners cp ON ((cp.id = c.relationship_id)))
                     LEFT JOIN core.organizations o ON (((o.org_uid)::text = (cp.partner_uid)::text)))
                     LEFT JOIN core.org_locations l ON ((l.site_id = c.site_id)))
                     LEFT JOIN md.pdp d ON (((d.tenant_id = c.owner_tenant_id) AND (d.row_key = c.pdp_code))))
                     LEFT JOIN partner_contacts m ON (((m.owner_tenant_id = c.owner_tenant_id) AND (m.legacy_code = c.manager_code))))
                     LEFT JOIN partner_contacts r ON (((r.owner_tenant_id = c.owner_tenant_id) AND (r.legacy_code = c.regional_code))))
                  WHERE ((c.legacy_code IS NOT NULL) AND (c.owner_tenant_id IS NOT NULL))) src_pus
        UNION ALL
         SELECT '1d3f9d6b-e88c-472a-9db0-070ffc2d9dba'::uuid AS table_id,
            pym.tenant_id,
            pym.row_key,
            (COALESCE(pym.extra, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('PYM_CODE', pym.pym_code, 'PYM_NAME', pym.pym_name, 'PYM_NAME_AR', pym.pym_name_ar, 'PYM_NAME_TR', pym.pym_name_tr, 'PYM_NAME_FR', pym.pym_name_fr, 'PYM_NAME_ES', pym.pym_name_es, 'PYM_NAME_ZH', pym.pym_name_zh, 'PYM_NAME_DE', pym.pym_name_de, 'PYM_NAME_HI', pym.pym_name_hi, 'PYM_NAME_PT', pym.pym_name_pt, 'PYM_NAME_JA', pym.pym_name_ja, 'PYM_NAME_RU', pym.pym_name_ru, 'PYM_NAME_KO', pym.pym_name_ko, 'TYPICAL_USE', pym.typical_use))) AS data,
            pym.updated_at,
            pym.updated_by,
            pym.assigned_tenants,
            pym.assigned_departments
           FROM md.pym
        UNION ALL
         SELECT 'd9954b5a-7046-44f6-87ac-5a48b0cb94cc'::uuid AS table_id,
            rtl.tenant_id,
            rtl.row_key,
            (COALESCE(rtl.extra, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('RTL_ID', rtl.rtl_id, 'FLW_CODE', rtl.flw_code, 'MOT_CODE', rtl.mot_code, 'COL', rtl.col, 'COD', rtl.cod, 'NODE', rtl.node, 'PLACE', rtl.place, 'TO_PLACE', rtl.to_place, 'SVC_CODE', rtl.svc_code, 'BASIS', rtl.basis, 'PRICE', rtl.price, 'CUR_CODE', rtl.cur_code, 'NOTE', rtl.note, 'M01', rtl.m01, 'M02', rtl.m02, 'M03', rtl.m03, 'M04', rtl.m04, 'M05', rtl.m05, 'M06', rtl.m06, 'M07', rtl.m07, 'M08', rtl.m08, 'M09', rtl.m09, 'M10', rtl.m10, 'M11', rtl.m11, 'M12', rtl.m12))) AS data,
            rtl.updated_at,
            rtl.updated_by,
            rtl.assigned_tenants,
            rtl.assigned_departments
           FROM md.rtl
        UNION ALL
         SELECT '2b3cd394-8c6d-4819-a4af-f7446de0f7b1'::uuid AS table_id,
            set.tenant_id,
            set.row_key,
            (COALESCE(set.extra, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('SET_KEY', set.set_key, 'VALUE', set.value, 'NOTE', set.note))) AS data,
            set.updated_at,
            set.updated_by,
            set.assigned_tenants,
            set.assigned_departments
           FROM md.set
        UNION ALL
         SELECT 'edbb65d6-37de-4c27-b745-543441dcb884'::uuid AS table_id,
            sgl.tenant_id,
            sgl.row_key,
            (COALESCE(sgl.extra, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('SGL_ID', sgl.sgl_id, 'SEG_FLW', sgl.seg_flw, 'SEG_SPEND', sgl.seg_spend, 'SEG_MOT', sgl.seg_mot, 'SEG_SVC', sgl.seg_svc, 'SEG_CTY', sgl.seg_cty, 'NAME_EN', sgl.name_en, 'NAME_AR', sgl.name_ar, 'NAME_TR', sgl.name_tr, 'NAME_FR', sgl.name_fr, 'NAME_ES', sgl.name_es, 'NAME_ZH', sgl.name_zh, 'NAME_DE', sgl.name_de, 'NAME_HI', sgl.name_hi, 'NAME_PT', sgl.name_pt, 'NAME_JA', sgl.name_ja, 'NAME_RU', sgl.name_ru, 'NAME_KO', sgl.name_ko, 'ACC_CODE', sgl.acc_code, 'ACC_NAME', sgl.acc_name, 'USED',
                CASE
                    WHEN sgl.used THEN 'Y'::text
                    WHEN (NOT sgl.used) THEN 'N'::text
                    ELSE NULL::text
                END, 'CARDS', sgl.cards))) AS data,
            sgl.updated_at,
            sgl.updated_by,
            sgl.assigned_tenants,
            sgl.assigned_departments
           FROM md.sgl
        UNION ALL
         SELECT '65aa9d24-4f23-43b4-b207-bc3bf0604f3a'::uuid AS table_id,
            src.tenant_id,
            src.row_key,
            (COALESCE(src.extra, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('SRC_CODE', src.src_code, 'SRC_NAME', src.src_name, 'SRC_NAME_AR', src.src_name_ar, 'SRC_NAME_TR', src.src_name_tr, 'SRC_NAME_FR', src.src_name_fr, 'SRC_NAME_ES', src.src_name_es, 'SRC_NAME_ZH', src.src_name_zh, 'SRC_NAME_DE', src.src_name_de, 'SRC_NAME_HI', src.src_name_hi, 'SRC_NAME_PT', src.src_name_pt, 'SRC_NAME_JA', src.src_name_ja, 'SRC_NAME_RU', src.src_name_ru, 'SRC_NAME_KO', src.src_name_ko))) AS data,
            src.updated_at,
            src.updated_by,
            src.assigned_tenants,
            src.assigned_departments
           FROM md.src
        UNION ALL
         SELECT 'd4693cc4-45e9-426f-9159-b8322224f0d8'::uuid AS table_id,
            sty.tenant_id,
            sty.row_key,
            (COALESCE(sty.extra, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('STY_CODE', sty.sty_code, 'STY_NAME', sty.sty_name, 'STY_NAME_AR', sty.sty_name_ar, 'STY_NAME_TR', sty.sty_name_tr, 'STY_NAME_FR', sty.sty_name_fr, 'STY_NAME_ES', sty.sty_name_es, 'STY_NAME_ZH', sty.sty_name_zh, 'STY_NAME_DE', sty.sty_name_de, 'STY_NAME_HI', sty.sty_name_hi, 'STY_NAME_PT', sty.sty_name_pt, 'STY_NAME_JA', sty.sty_name_ja, 'STY_NAME_RU', sty.sty_name_ru, 'STY_NAME_KO', sty.sty_name_ko))) AS data,
            sty.updated_at,
            sty.updated_by,
            sty.assigned_tenants,
            sty.assigned_departments
           FROM md.sty
        UNION ALL
         SELECT '1d26c7da-2afd-46fe-8452-1625d81982c4'::uuid AS table_id,
            svc.tenant_id,
            svc.row_key,
            (COALESCE(svc.extra, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('SVC_CODE', svc.svc_code, 'SVC_NAME', svc.svc_name, 'SVC_NAME_AR', svc.svc_name_ar, 'SVC_NAME_TR', svc.svc_name_tr, 'SVC_NAME_FR', svc.svc_name_fr, 'SVC_NAME_ES', svc.svc_name_es, 'SVC_NAME_ZH', svc.svc_name_zh, 'SVC_NAME_DE', svc.svc_name_de, 'SVC_NAME_HI', svc.svc_name_hi, 'SVC_NAME_PT', svc.svc_name_pt, 'SVC_NAME_JA', svc.svc_name_ja, 'SVC_NAME_RU', svc.svc_name_ru, 'SVC_NAME_KO', svc.svc_name_ko, 'SRC_CODE', svc.src_code, 'CHARGE_UOM', svc.charge_uom, 'VAT_APPLICABLE', svc.vat_applicable, 'STATUS', svc.status))) AS data,
            svc.updated_at,
            svc.updated_by,
            svc.assigned_tenants,
            svc.assigned_departments
           FROM md.svc
        UNION ALL
         SELECT '9a185e75-37a3-43f4-b95b-2f558c578848'::uuid AS table_id,
            unl.tenant_id,
            unl.row_key,
            (COALESCE(unl.extra, '{}'::jsonb) || jsonb_strip_nulls((jsonb_build_object('UNL_CODE', unl.unl_code, 'UNL_NAME', unl.unl_name, 'CNT_CODE', unl.cnt_code, 'CNT_NAME', unl.cnt_name, 'SEAPORT',
                CASE
                    WHEN unl.seaport THEN 'Y'::text
                    WHEN (NOT unl.seaport) THEN 'N'::text
                    ELSE NULL::text
                END, 'AIRPORT',
                CASE
                    WHEN unl.airport THEN 'Y'::text
                    WHEN (NOT unl.airport) THEN 'N'::text
                    ELSE NULL::text
                END, 'WATERWAY',
                CASE
                    WHEN unl.waterway THEN 'Y'::text
                    WHEN (NOT unl.waterway) THEN 'N'::text
                    ELSE NULL::text
                END, 'CROSS_BORDER',
                CASE
                    WHEN unl.cross_border THEN 'Y'::text
                    WHEN (NOT unl.cross_border) THEN 'N'::text
                    ELSE NULL::text
                END, 'DRYPORT',
                CASE
                    WHEN unl.dryport THEN 'Y'::text
                    WHEN (NOT unl.dryport) THEN 'N'::text
                    ELSE NULL::text
                END, 'MULTIMODAL',
                CASE
                    WHEN unl.multimodal THEN 'Y'::text
                    WHEN (NOT unl.multimodal) THEN 'N'::text
                    ELSE NULL::text
                END, 'IATA', unl.iata, 'AIRPORTS', unl.airports, 'UNL_TYPE', unl.unl_type, 'NAME_LOCAL', unl.name_local, 'SUB_CODE', unl.sub_code, 'SUB_NAME', unl.sub_name, 'LAT', unl.lat, 'LON', unl.lon, 'TIME_ZONE', unl.time_zone, 'RAIL_TERMINAL',
                CASE
                    WHEN unl.rail_terminal THEN 'Y'::text
                    WHEN (NOT unl.rail_terminal) THEN 'N'::text
                    ELSE NULL::text
                END, 'ROAD_TERMINAL',
                CASE
                    WHEN unl.road_terminal THEN 'Y'::text
                    WHEN (NOT unl.road_terminal) THEN 'N'::text
                    ELSE NULL::text
                END, 'POSTAL_CENTRE',
                CASE
                    WHEN unl.postal_centre THEN 'Y'::text
                    WHEN (NOT unl.postal_centre) THEN 'N'::text
                    ELSE NULL::text
                END, 'FIXED_TRANSPORT',
                CASE
                    WHEN unl.fixed_transport THEN 'Y'::text
                    WHEN (NOT unl.fixed_transport) THEN 'N'::text
                    ELSE NULL::text
                END, 'UN_FUNCTION', unl.un_function, 'UN_STATUS', unl.un_status, 'UN_DATE', unl.un_date, 'CODE_SRC', unl.code_src, 'ICAO', unl.icao, 'ELEVATION_M', unl.elevation_m, 'AIRPORT_SIZE', unl.airport_size, 'WPI_NO', unl.wpi_no, 'PORT_SIZE', unl.port_size, 'HARBOR_TYPE', unl.harbor_type, 'CONTAINER_TERMINAL',
                CASE
                    WHEN unl.container_terminal THEN 'Y'::text
                    WHEN (NOT unl.container_terminal) THEN 'N'::text
                    ELSE NULL::text
                END, 'RO_RO_TERMINAL',
                CASE
                    WHEN unl.ro_ro_terminal THEN 'Y'::text
                    WHEN (NOT unl.ro_ro_terminal) THEN 'N'::text
                    ELSE NULL::text
                END, 'PILOT_REQUIRED',
                CASE
                    WHEN unl.pilot_required THEN 'Y'::text
                    WHEN (NOT unl.pilot_required) THEN 'N'::text
                    ELSE NULL::text
                END, 'ACH',
                CASE
                    WHEN unl.ach THEN 'Y'::text
                    WHEN (NOT unl.ach) THEN 'N'::text
                    ELSE NULL::text
                END, 'AFR',
                CASE
                    WHEN unl.afr THEN 'Y'::text
                    WHEN (NOT unl.afr) THEN 'N'::text
                    ELSE NULL::text
                END, 'DAF',
                CASE
                    WHEN unl.daf THEN 'Y'::text
                    WHEN (NOT unl.daf) THEN 'N'::text
                    ELSE NULL::text
                END, 'DEX',
                CASE
                    WHEN unl.dex THEN 'Y'::text
                    WHEN (NOT unl.dex) THEN 'N'::text
                    ELSE NULL::text
                END) || jsonb_build_object('DBB',
                CASE
                    WHEN unl.dbb THEN 'Y'::text
                    WHEN (NOT unl.dbb) THEN 'N'::text
                    ELSE NULL::text
                END, 'DCT',
                CASE
                    WHEN unl.dct THEN 'Y'::text
                    WHEN (NOT unl.dct) THEN 'N'::text
                    ELSE NULL::text
                END, 'DLT',
                CASE
                    WHEN unl.dlt THEN 'Y'::text
                    WHEN (NOT unl.dlt) THEN 'N'::text
                    ELSE NULL::text
                END, 'JMB',
                CASE
                    WHEN unl.jmb THEN 'Y'::text
                    WHEN (NOT unl.jmb) THEN 'N'::text
                    ELSE NULL::text
                END, 'T45',
                CASE
                    WHEN unl.t45 THEN 'Y'::text
                    WHEN (NOT unl.t45) THEN 'N'::text
                    ELSE NULL::text
                END, 'FEX',
                CASE
                    WHEN unl.fex THEN 'Y'::text
                    WHEN (NOT unl.fex) THEN 'N'::text
                    ELSE NULL::text
                END, 'OBC',
                CASE
                    WHEN unl.obc THEN 'Y'::text
                    WHEN (NOT unl.obc) THEN 'N'::text
                    ELSE NULL::text
                END, 'PIP',
                CASE
                    WHEN unl.pip THEN 'Y'::text
                    WHEN (NOT unl.pip) THEN 'N'::text
                    ELSE NULL::text
                END, 'DIW',
                CASE
                    WHEN unl.diw THEN 'Y'::text
                    WHEN (NOT unl.diw) THEN 'N'::text
                    ELSE NULL::text
                END, 'IWT',
                CASE
                    WHEN unl.iwt THEN 'Y'::text
                    WHEN (NOT unl.iwt) THEN 'N'::text
                    ELSE NULL::text
                END, 'MMT',
                CASE
                    WHEN unl.mmt THEN 'Y'::text
                    WHEN (NOT unl.mmt) THEN 'N'::text
                    ELSE NULL::text
                END, 'PRJ',
                CASE
                    WHEN unl.prj THEN 'Y'::text
                    WHEN (NOT unl.prj) THEN 'N'::text
                    ELSE NULL::text
                END, 'SAR',
                CASE
                    WHEN unl.sar THEN 'Y'::text
                    WHEN (NOT unl.sar) THEN 'N'::text
                    ELSE NULL::text
                END, 'CPU',
                CASE
                    WHEN unl.cpu THEN 'Y'::text
                    WHEN (NOT unl.cpu) THEN 'N'::text
                    ELSE NULL::text
                END, 'HND',
                CASE
                    WHEN unl.hnd THEN 'Y'::text
                    WHEN (NOT unl.hnd) THEN 'N'::text
                    ELSE NULL::text
                END, 'PST',
                CASE
                    WHEN unl.pst THEN 'Y'::text
                    WHEN (NOT unl.pst) THEN 'N'::text
                    ELSE NULL::text
                END, 'DRL',
                CASE
                    WHEN unl.drl THEN 'Y'::text
                    WHEN (NOT unl.drl) THEN 'N'::text
                    ELSE NULL::text
                END, 'RFC',
                CASE
                    WHEN unl.rfc THEN 'Y'::text
                    WHEN (NOT unl.rfc) THEN 'N'::text
                    ELSE NULL::text
                END, 'RFW',
                CASE
                    WHEN unl.rfw THEN 'Y'::text
                    WHEN (NOT unl.rfw) THEN 'N'::text
                    ELSE NULL::text
                END, 'RLW',
                CASE
                    WHEN unl.rlw THEN 'Y'::text
                    WHEN (NOT unl.rlw) THEN 'N'::text
                    ELSE NULL::text
                END, 'DRF',
                CASE
                    WHEN unl.drf THEN 'Y'::text
                    WHEN (NOT unl.drf) THEN 'N'::text
                    ELSE NULL::text
                END, 'FRF',
                CASE
                    WHEN unl.frf THEN 'Y'::text
                    WHEN (NOT unl.frf) THEN 'N'::text
                    ELSE NULL::text
                END, 'FTL',
                CASE
                    WHEN unl.ftl THEN 'Y'::text
                    WHEN (NOT unl.ftl) THEN 'N'::text
                    ELSE NULL::text
                END, 'LTL',
                CASE
                    WHEN unl.ltl THEN 'Y'::text
                    WHEN (NOT unl.ltl) THEN 'N'::text
                    ELSE NULL::text
                END, 'BBK',
                CASE
                    WHEN unl.bbk THEN 'Y'::text
                    WHEN (NOT unl.bbk) THEN 'N'::text
                    ELSE NULL::text
                END, 'BLK',
                CASE
                    WHEN unl.blk THEN 'Y'::text
                    WHEN (NOT unl.blk) THEN 'N'::text
                    ELSE NULL::text
                END, 'CNS',
                CASE
                    WHEN unl.cns THEN 'Y'::text
                    WHEN (NOT unl.cns) THEN 'N'::text
                    ELSE NULL::text
                END, 'FCL',
                CASE
                    WHEN unl.fcl THEN 'Y'::text
                    WHEN (NOT unl.fcl) THEN 'N'::text
                    ELSE NULL::text
                END, 'LCL',
                CASE
                    WHEN unl.lcl THEN 'Y'::text
                    WHEN (NOT unl.lcl) THEN 'N'::text
                    ELSE NULL::text
                END, 'RRO',
                CASE
                    WHEN unl.rro THEN 'Y'::text
                    WHEN (NOT unl.rro) THEN 'N'::text
                    ELSE NULL::text
                END, 'ACTIVE',
                CASE
                    WHEN unl.active THEN 'Y'::text
                    WHEN (NOT unl.active) THEN 'N'::text
                    ELSE NULL::text
                END)))) AS data,
            unl.updated_at,
            unl.updated_by,
            unl.assigned_tenants,
            unl.assigned_departments
           FROM md.unl
        UNION ALL
         SELECT 'd56a041e-828c-4bb2-9bec-a7a9769816ae'::uuid AS table_id,
            uom.tenant_id,
            uom.row_key,
            (COALESCE(uom.extra, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('UOM_CODE', uom.uom_code, 'UOM_NAME', uom.uom_name, 'UOM_NAME_AR', uom.uom_name_ar, 'UOM_NAME_TR', uom.uom_name_tr, 'UOM_NAME_FR', uom.uom_name_fr, 'UOM_NAME_ES', uom.uom_name_es, 'UOM_NAME_ZH', uom.uom_name_zh, 'UOM_NAME_DE', uom.uom_name_de, 'UOM_NAME_HI', uom.uom_name_hi, 'UOM_NAME_PT', uom.uom_name_pt, 'UOM_NAME_JA', uom.uom_name_ja, 'UOM_NAME_RU', uom.uom_name_ru, 'UOM_NAME_KO', uom.uom_name_ko, 'SYMBOL', uom.symbol, 'UOM_CLASS', uom.uom_class, 'BASE_UOM', uom.base_uom, 'TO_BASE', uom.to_base, 'CONVERSION', uom.conversion, 'SYSTEM', uom.system, 'KG_PER_UNIT', uom.kg_per_unit, 'DECIMALS', uom.decimals, 'UNECE_CODE', uom.unece_code, 'ALIASES', uom.aliases, 'USE', uom.use, 'DESCRIPTION', uom.description, 'ACTIVE',
                CASE
                    WHEN uom.active THEN 'Y'::text
                    WHEN (NOT uom.active) THEN 'N'::text
                    ELSE NULL::text
                END))) AS data,
            uom.updated_at,
            uom.updated_by,
            uom.assigned_tenants,
            uom.assigned_departments
           FROM md.uom
        UNION ALL
         SELECT '56163698-f78c-4c59-bc75-fadf81b18793'::uuid AS table_id,
            src_vnd.tenant_id,
            src_vnd.row_key,
            (COALESCE(src_vnd.extra, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('VND_CODE', src_vnd.vnd_code, 'PRT_CODE', src_vnd.prt_code, 'VND_NAME', src_vnd.vnd_name, 'PRT_TYPE', src_vnd.prt_type, 'CNT_CODE', src_vnd.cnt_code, 'FLW_CODE', src_vnd.flw_code, 'DEFAULT_INC', src_vnd.default_inc, 'DEFAULT_PAY', src_vnd.default_pay, 'DEFAULT_CUR', src_vnd.default_cur, 'DEFAULT_MOT', src_vnd.default_mot, 'POL_CODE', src_vnd.pol_code, 'POD_CODE', src_vnd.pod_code, 'PAY_LEGACY', src_vnd.pay_legacy, 'PAY_SOURCE', src_vnd.pay_source, 'BUYER_USR', src_vnd.buyer_usr, 'ACTIVE',
                CASE
                    WHEN src_vnd.active THEN 'Y'::text
                    WHEN (NOT src_vnd.active) THEN 'N'::text
                    ELSE NULL::text
                END))) AS data,
            src_vnd.updated_at,
            src_vnd.updated_by,
            src_vnd.assigned_tenants,
            src_vnd.assigned_departments
           FROM ( SELECT l.tenant_id,
                    cp.internal_code AS row_key,
                    COALESCE(cp.updated_at, cp.created_at) AS updated_at,
                    NULL::uuid AS updated_by,
                    '{}'::uuid[] AS assigned_tenants,
                    '{}'::uuid[] AS assigned_departments,
                    cp.internal_code AS vnd_code,
                    cp.internal_code AS prt_code,
                    COALESCE(cp.display_name, o.legal_name_en) AS vnd_name,
                    'VND'::text AS prt_type,
                    COALESCE((cp.custom_fields ->> 'CNT_CODE'::text), (o.country_code)::text) AS cnt_code,
                    (r.details ->> 'FLW_CODE'::text) AS flw_code,
                    (r.details ->> 'DEFAULT_INC'::text) AS default_inc,
                    (r.details ->> 'DEFAULT_PAY'::text) AS default_pay,
                    (r.details ->> 'DEFAULT_CUR'::text) AS default_cur,
                    (r.details ->> 'DEFAULT_MOT'::text) AS default_mot,
                    (r.details ->> 'POL_CODE'::text) AS pol_code,
                    (r.details ->> 'POD_CODE'::text) AS pod_code,
                    (r.details ->> 'PAY_LEGACY'::text) AS pay_legacy,
                    (r.details ->> 'PAY_SOURCE'::text) AS pay_source,
                    (r.details ->> 'BUYER_USR'::text) AS buyer_usr,
                    (r.is_active AND COALESCE(cp.is_active, true) AND (cp.status <> 'ON_HOLD'::text)) AS active,
                    NULLIF((r.details - '{VND_CODE,PRT_CODE,VND_NAME,PRT_TYPE,CNT_CODE,FLW_CODE,DEFAULT_INC,DEFAULT_PAY,DEFAULT_CUR,DEFAULT_MOT,POL_CODE,POD_CODE,PAY_LEGACY,PAY_SOURCE,BUYER_USR,ACTIVE}'::text[]), '{}'::jsonb) AS extra
                   FROM (((core.organization_partner_roles r
                     JOIN core.organization_partners cp ON ((((cp.company_uid)::text = (r.company_uid)::text) AND ((cp.partner_uid)::text = (r.partner_uid)::text))))
                     JOIN core.organizations o ON (((o.org_uid)::text = (r.partner_uid)::text)))
                     JOIN core.org_tenant_link l ON (((l.org_uid)::text = (r.company_uid)::text)))
                  WHERE ((r.role_code = 'VND'::text) AND (cp.internal_code IS NOT NULL) AND (r.is_active OR (r.details ? 'VND_CODE'::text)) AND ((r.valid_to IS NULL) OR (r.valid_to >= CURRENT_DATE)))) src_vnd) u
  WHERE ((CURRENT_USER <> ALL (ARRAY['authenticated'::name, 'anon'::name])) OR (tenant_id = ANY (COALESCE(( SELECT fn_director_companies() AS fn_director_companies), '{}'::uuid[]))) OR (EXISTS ( SELECT 1
           FROM mdx_tables t
          WHERE ((t.id = u.table_id) AND mdx_row_ok(t.*, u.tenant_id, u.assigned_tenants, u.assigned_departments) AND ((t.code <> ALL (ARRAY['PRT'::text, 'PRC'::text, 'PRB'::text, 'PDP'::text, 'PUS'::text])) OR is_platform_admin() OR (NOT mdx_partner_hidden(t.code, u.tenant_id, u.data)))))));
end $do$;

-- Browsers fetch the external organizations again
select public.fn_cache_bump(array['partners:ANY']);
