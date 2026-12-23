-- The type of an organization is chosen by its managers; the search for an external organization looks in one's own list.
set local lock_timeout = '3s';

CREATE OR REPLACE FUNCTION public.fn_org_type_set(p_company uuid, p_type text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if auth.uid() is null or not coalesce(public.fn_can_edit_org(p_company), false) then raise exception 'Not allowed'; end if;
  -- the type of one's own organization is chosen by its managers, like its other details
  if p_company = public.current_tenant_id() and not public.is_company_manager(p_company) then raise exception 'Not allowed'; end if;
  if nullif(p_type, '') is not null and not exists (select 1 from core.org_type where code = p_type and is_active) then
    raise exception 'Unknown organization type'; end if;
  update core.organizations set org_type = nullif(p_type, ''), updated_at = now() where company_id = p_company;
end $function$;

CREATE OR REPLACE FUNCTION public.fn_partner_find(p_tax text, p_name text, p_country text DEFAULT NULL::text, p_company uuid DEFAULT NULL::uuid)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'core', 'pg_temp'
AS $function$
declare v_co text := core.tenant_org(coalesce(p_company, current_tenant_id())); v_key text;
        v_tax text := md_norm_tax(p_tax); v_cnt text := upper(nullif(btrim(coalesce(p_country,'')),''));
        v_name text := lower(regexp_replace(btrim(coalesce(p_name,'')), '\s+', ' ', 'g'));
begin
  if v_co is null then return null; end if;
  if auth.uid() is not null and not coalesce(is_platform_admin() or coalesce(p_company, current_tenant_id()) = current_tenant_id()
     or p_company = any(coalesce(fn_director_companies(), '{}')), false) then return null; end if;
  if v_tax is not null and v_tax not like 'TMP%' then
    select l.internal_code into v_key
      from core.partner_code_link l
      join core.organizations o on o.org_uid = l.partner_uid
      left join core.organization_partners cp on cp.company_uid = l.company_uid and cp.partner_uid = l.partner_uid
     where l.company_uid = v_co
       and (md_norm_tax(o.tax_id) = v_tax
            or exists (select 1 from core.org_identifiers i where i.org_uid = o.org_uid and i.id_value_norm = upper(v_tax)))
       and (v_cnt is null or upper(o.country_code) = v_cnt)
     order by (coalesce(cp.status,'ACTIVE') <> 'ACTIVE'), l.internal_code limit 1;
    if v_key is not null then return v_key; end if;
  end if;
  if v_name <> '' then
    select l.internal_code into v_key
      from core.partner_code_link l
      join core.organizations o on o.org_uid = l.partner_uid
      left join core.organization_partners cp on cp.company_uid = l.company_uid and cp.partner_uid = l.partner_uid
     where l.company_uid = v_co
       and v_name in (lower(regexp_replace(btrim(coalesce(cp.display_name,'')), '\s+', ' ', 'g')),
                      lower(regexp_replace(btrim(coalesce(o.legal_name_en,'')), '\s+', ' ', 'g')))
     order by (coalesce(cp.status,'ACTIVE') <> 'ACTIVE'), (o.tax_id like 'X%'), l.internal_code limit 1;
  end if;
  return v_key;
end $function$;
