-- Approving a registration switches on the modules the organization chose in the form.
-- 1. The modules to switch on for a choice. Every compliance module is built on Customs, so Customs comes with it.
create or replace function public.fn_signup_modules(p_chosen text[])
returns setof public.module_code language sql stable set search_path to 'public' as $function$
  select m::module_code from unnest(p_chosen) m
  union
  select 'CST'::module_code from modules where code::text = any(p_chosen) and family::text = 'COMPLIANCE';
$function$;

-- 2. A registration is approved when its status becomes DONE, whichever screen gave the role. A module is only ever switched on: a switch
--    that was already set stays as it is, and an existing organization that the person joined keeps its own modules.
create or replace function public.trg_signup_modules()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
begin
  insert into organization_module_settings (company_id, module_code, enabled, updated_by)
  select new.company_id, m, true, auth.uid() from fn_signup_modules(new.modules) m
  on conflict (company_id, module_code) do nothing;
  return null;
end $function$;

create or replace trigger trg_02_signup_modules after update of status on public.organization_signups for each row
when (new.status = 'DONE' and old.status = 'ACTIVE' and new.company_id is not null and not new.joined_existing)
execute function public.trg_signup_modules();

-- 3. The further organizations of a new Logistics Director get the same modules.
create or replace function public.fn_signup_extra_create(p_id uuid)
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
-- Creates the further organizations of a new Logistics Director and gives the person access to them. One that already exists is never
-- linked: its name comes back, and the Portal Super Admin decides.
declare s organization_signups; x jsonb; v_co uuid; v_skip jsonb := '[]'::jsonb;
begin
  select * into s from organization_signups where id = p_id;
  perform pg_advisory_xact_lock(hashtextextended('company_signup', 7));
  for x in select e from jsonb_array_elements(s.extra_orgs) e loop
    if (public.fn_signup_match(x->>'country_code', x->>'tax_id', x->>'company_name', x->>'company_name_local')).company is not null then
      v_skip := v_skip || jsonb_build_array(x->>'company_name'); continue; end if;
    v_co := core.org_create(x->>'company_name', x->>'tax_id', x->>'country_code', x->>'company_name_local', null, s.email::text, s.phone, false);
    insert into core.org_role (org_uid, role, source) select org_uid, 'PCL', 'fn_signup_extra_create' from core.organizations where company_id = v_co
    on conflict (org_uid, role) do update set active = true;
    perform public.fn_seed_company_org(v_co);
    insert into organization_module_settings (company_id, module_code, enabled, updated_by)
    select v_co, m, true, auth.uid() from fn_signup_modules(s.modules) m on conflict (company_id, module_code) do nothing;
    insert into director_organizations (user_id, tenant_id, granted_by, is_lm) values (s.user_id, v_co, auth.uid(), false)
    on conflict (user_id, tenant_id) do nothing;
  end loop;
  return v_skip;
end $function$;
