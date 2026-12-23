-- An External Admin could never ask to become a Portal Customer: the role was compared with an empty text, which is no role,
-- and PostgreSQL refused every request. The role is now compared as a text, as public.fn_upgrade_status does.
CREATE OR REPLACE FUNCTION public.fn_upgrade_request(p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_co uuid := current_tenant_id(); c core.organizations; v_id uuid;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if coalesce(me_role()::text,'') <> 'stakeholder_admin' then raise exception 'Only the organization''s External Admin can ask for an upgrade'; end if;
  select * into c from core.organizations where organization_id = v_co;
  if not found then raise exception 'Organization not found'; end if;
  if core.portal_account(v_co) in ('customer','platform') then raise exception '% is already a portal customer', c.legal_name_en; end if;
  select id into v_id from organization_upgrade_requests where organization_id = v_co and status = 'pending';
  if v_id is not null then return jsonb_build_object('id', v_id, 'status', 'pending', 'already', true); end if;
  insert into organization_upgrade_requests(organization_id, requested_by, note) values (v_co, auth.uid(), nullif(trim(p_note),'')) returning id into v_id;
  return jsonb_build_object('id', v_id, 'status', 'pending');
end $function$;
