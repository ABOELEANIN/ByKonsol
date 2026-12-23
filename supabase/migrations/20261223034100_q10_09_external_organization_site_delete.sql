-- Deleting a site from the window of an external organization, with the same check as public.fn_pv2_save_site.
create function public.fn_pv2_delete_site(p_rel uuid, p_site uuid) returns void
language plpgsql security definer set search_path to 'public' as $function$
begin
  delete from sites where id = p_site and org_id = fn_pv2_editable_org(p_rel);
  if not found then raise exception 'Not found'; end if;
end $function$;
grant execute on function public.fn_pv2_delete_site(uuid, uuid) to authenticated;
