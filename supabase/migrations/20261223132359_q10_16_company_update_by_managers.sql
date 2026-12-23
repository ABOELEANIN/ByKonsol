-- The name, country, contacts and state of an organization are changed by the people who manage it
-- (Logistics Manager, Stakeholder Admin, director, Portal Admin), the same rule as its departments and people.
set local lock_timeout = '3s';

CREATE OR REPLACE FUNCTION public.fn_company_update(p_id uuid, p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare o core.organizations; v_name text := nullif(btrim(p->>'name'), ''); v_tax text := nullif(btrim(p->>'tax_id'), '');
begin
  if not public.is_company_manager(p_id) then raise exception 'Only a manager of this organization or a Portal Admin can change it'; end if;
  select * into o from core.organizations where company_id = p_id for update;
  if not found then raise exception 'Organization not found'; end if;
  if p ? 'country_code' then perform core.org_set_country(p_id, p->>'country_code'); select * into o from core.organizations where company_id = p_id; end if;
  if v_name is not null and v_name <> o.legal_name_en then
    update core.organization_partners set display_name = v_name where partner_uid = o.org_uid and display_name = o.legal_name_en;
  end if;
  update core.organizations set
    legal_name_en = coalesce(v_name, legal_name_en),
    legal_name_ar = case when legal_name_ar = legal_name_en then coalesce(v_name, legal_name_en) else legal_name_ar end,
    contact_email = case when p ? 'contact_email' then nullif(btrim(p->>'contact_email'), '') else contact_email end,
    contact_phone = case when p ? 'contact_phone' then nullif(btrim(p->>'contact_phone'), '') else contact_phone end,
    is_active = coalesce((p->>'is_active')::boolean, is_active),
    updated_at = now()
   where company_id = p_id;
  if v_tax is not null and public.md_norm_tax(v_tax) is not null
     and public.md_norm_tax(v_tax) is distinct from public.md_norm_tax(core.org_tax(p_id)) then
    if exists (select 1 from core.orgs_by_tax(o.country_code::text, v_tax) x where x <> p_id) then
      raise exception 'An organization with Tax ID % already exists', v_tax using errcode = '23505'; end if;
    insert into core.org_identifiers (org_uid, id_scheme, id_value, country_code) values (o.org_uid, 'TAX', v_tax, o.country_code)
    on conflict do nothing;
  end if;
end $function$;

