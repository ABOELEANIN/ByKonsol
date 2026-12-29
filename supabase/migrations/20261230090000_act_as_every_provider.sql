-- ACT AS lists every logistics provider of the organization. It listed only those with the role LSP and left out
-- carriers, customs brokers, warehouses and insurers, although a tender can be sent to them.
create or replace function core.act_as_parties(p_tenant uuid, p_type text, p_q text)
returns table (organization_id uuid, prt_code text, name text, country text)
language sql stable security definer set search_path to 'public', 'core', 'pg_temp'
as $function$
  select distinct on (v.organization_id, v.prt_code) v.organization_id, v.prt_code, v.name, v.country
    from core.v_partner_organization v
   where v.tenant_id = p_tenant and v.prt_type = p_type and v.partner_status = 'ACTIVE'
     and exists (select 1 from core.organization_partner_roles pr join core.org_role_type rt on rt.code = pr.role_code
                  where pr.organization_uid = v.organization_uid and pr.partner_uid = v.partner_uid
                    and (pr.role_code = core.act_as_role(p_type) or (p_type = 'LSP' and rt.role_group = 'SERVICE'))
                    and (pr.valid_to is null or pr.valid_to >= current_date))
     and (coalesce(p_q,'') = '' or v.name ilike '%'||p_q||'%' or v.prt_code ilike '%'||p_q||'%'
          or v.partner_uid ilike '%'||p_q||'%'
          or exists (select 1 from core.organizations o where o.org_uid = v.partner_uid and o.legal_name_ar ilike '%'||p_q||'%'))
$function$;

select public.fn_app_change_note('Act as', 'ACT AS lists every logistics provider of the Portal Customer: also carriers, customs brokers, warehouses and insurers, so that a tender can be answered on behalf of each provider it was sent to.');
