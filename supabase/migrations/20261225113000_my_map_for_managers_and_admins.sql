-- My MAP is only for the Logistics Manager, the Logistics Director, the Portal Admin and the Portal Super Admin (owner rule,
-- 25 Dec 2026). The role is the one as which the person acts now: an admin who acts as an internal user or as an external
-- organization does not see the map either.

create function public.fn_may_use_my_map() returns boolean
language sql stable security definer set search_path to ''
as $function$
  select coalesce(public.me_role()::text in ('super_admin', 'portal_admin', 'logistics_director', 'logistics_manager'), false)
$function$;

create function public.fn_need_my_map() returns void
language plpgsql stable security definer set search_path to ''
as $function$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if not public.fn_may_use_my_map() then
    raise exception 'My MAP is only for Logistics Managers, Logistics Directors and portal admins.' using errcode = '42501';
  end if;
end $function$;

revoke all on function public.fn_may_use_my_map(), public.fn_need_my_map() from public, anon, authenticated;
grant execute on function public.fn_may_use_my_map(), public.fn_need_my_map() to authenticated, service_role;

-- 1. Everything the map asks refuses the other roles before anything is read.
do $$
declare v_f regprocedure; v_def text; v_new text;
begin
  foreach v_f in array array['public.fn_my_map(uuid, boolean)', 'public.fn_my_map_replay(uuid, integer, integer)', 'public.fn_map_country_geo(uuid, text)',
      'public.fn_map_port_info(text, text)', 'public.fn_map_place_names(text, text, boolean)', 'public.fn_shipment_places(uuid)']::regprocedure[] loop
    v_def := pg_get_functiondef(v_f);
    v_new := regexp_replace(v_def, E'\nbegin\n', E'\nbegin\n  perform public.fn_need_my_map();\n', 'i');
    if v_new = v_def then raise exception 'No place for the check in %', v_f; end if;
    execute v_new;
  end loop;
end $$;

-- The portal admins choose one Portal Customer on the map: the list names all of them, also those without a shipment yet.
do $$
declare v_def text := pg_get_functiondef('public.fn_my_map(uuid, boolean)'::regprocedure);
  v_old text := 'where not s.is_test and s.status <> ''CANCELLED'') m';
begin
  if position(v_old in v_def) = 0 then raise exception 'public.fn_my_map is not the version this migration expects'; end if;
  execute replace(v_def, v_old, 'where not s.is_test and s.status <> ''CANCELLED''
          union select o.organization_id from core.organizations o join core.org_role r on r.org_uid = o.org_uid where v_admin and r.role = ''PCL'' and r.active) m');
end $$;

-- 2. The rows of the map themselves.
create policy "only who may use My MAP" on public.map_shipments as restrictive for all to authenticated
  using ((select public.fn_may_use_my_map())) with check ((select public.fn_may_use_my_map()));
create policy "only who may use My MAP" on public.map_places as restrictive for all to authenticated
  using ((select public.fn_may_use_my_map())) with check ((select public.fn_may_use_my_map()));
create policy "only who may use My MAP" on public.map_sim_carriers as restrictive for all to authenticated
  using ((select public.fn_may_use_my_map())) with check ((select public.fn_may_use_my_map()));

-- 3. The map is the start page of everybody ('*'): whoever may not use it gets the usual page (no answer).
create or replace function public.fn_nav_start_page() returns text
language sql stable security definer set search_path to 'public'
as $function$
  select s.href from public.nav_start_pages s
   where (s.scope = '*' or s.scope = (select u.portal_role::text from public.users u where u.id = auth.uid() and u.is_active and u.removed_at is null))
     and (s.href !~ '^/my-map(/|$)' or public.fn_may_use_my_map())
   order by s.scope = '*'
   limit 1
$function$;
