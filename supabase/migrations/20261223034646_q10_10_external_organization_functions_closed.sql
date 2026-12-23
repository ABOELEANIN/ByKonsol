-- The functions of q10_08 and q10_09 are for signed-in people only, and the check behind them for no caller at all.
revoke all on function public.fn_pv2_save_site(jsonb), public.fn_pv2_delete_site(uuid, uuid), public.fn_pv2_end_role(uuid, date) from public, anon;
revoke all on function public.fn_pv2_editable_org(uuid) from public, anon, authenticated;

-- Somebody without an organization gets "Not found" from the first check, not only "Not allowed" from the second.
create or replace function public.fn_pv2_end_role(p_role uuid, p_day date) returns void
language plpgsql security definer set search_path to 'public' as $function$
declare r record;
begin
  select rr.role_type, rr.tenant_id, t.portal_only into r from relationship_roles rr left join core.org_role_type t on t.code = rr.role_type where rr.id = p_role;
  if r.role_type is null or (is_platform_admin() or r.tenant_id = current_tenant_id()) is not true then raise exception 'Not found'; end if;
  if not is_platform_admin() and (coalesce(r.portal_only, false) or not fn_has_perm('partners.edit')) then raise exception 'Not allowed'; end if;
  update relationship_roles set valid_to = p_day, is_active = false where id = p_role;
end $function$;
