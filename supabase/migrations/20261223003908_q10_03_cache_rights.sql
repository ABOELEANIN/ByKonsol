-- The browser empties its copies when the context of a person changes. The context now also covers what the person may do: a change of
-- departments, functions or Director organizations, or a switched-off account, empties them at the next check (every page, 5 minutes).
create or replace function public.fn_cache_versions() RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_uid uuid := auth.uid();
  v_tenant uuid; v_role text; v_items text; v_partners text; v_all boolean; v_ctx text;
begin
  if v_uid is null then return null; end if;
  v_tenant := public.current_tenant_id();
  v_role := public.me_role()::text;
  v_all := public.is_super_admin() or cardinality(coalesce(public.fn_director_companies(), '{}')) > 0;
  begin v_items := item.screen_company(null); exception when others then v_items := null; end;
  v_partners := core.tenant_org(v_tenant);
  v_ctx := md5(concat_ws('|', v_uid, v_tenant, v_role, v_items, v_all,
                         public.fn_act_as_current()::text, public.fn_act_as_internal_me()::text,
                         -- what the person may do: departments, functions, organizations of a Director, account switched off
                         (select concat_ws(',', u.is_active, u.removed_at, u.portal_role, u.department_id, (select string_agg(x::text, ' ' order by x) from unnest(u.function_ids) x))
                            from public.users u where u.id = public.fn_me()),
                         (select string_agg(d.department_id::text, ' ' order by d.department_id) from public.user_departments d where d.user_id = public.fn_me()),
                         (select string_agg(c::text, ' ' order by c) from unnest(public.fn_director_companies()) c)));
  return jsonb_build_object(
    'ctx', v_ctx, 'uid', v_uid, 'tenant', v_tenant, 'tenant_org', v_partners, 'item_company', v_items, 'all', v_all,
    'v', (select coalesce(jsonb_object_agg(k.key, coalesce(cv.version, 0)), '{}'::jsonb)
            from unnest(array['mdx:CUR', 'mdx:CNT', 'mdx:UOM', 'mdx:INC', 'mdx:DTY', 'mdx:UNL', 'mdx:HSC', 'settings',
                              case when v_items is not null then 'items:' || v_items end,
                              case when v_all then 'partners:ANY' when v_partners is not null then 'partners:' || v_partners end]) k(key)
            left join public.cache_versions cv on cv.list_key = k.key
           where k.key is not null));
end $$;
