-- Closes the gaps the tenant-access tests found (review findings, step 4).
-- The access checks answered "unknown" (null) instead of "no". Callers write "if not check then raise", and "not null" does
-- not raise, so the call went on. From now on every check answers true or false, and a person without an active account has
-- a company that matches nothing instead of no company.
set local lock_timeout = '3s';

-- 1. The check behind 19 functions (users, departments, functions, shipment runs)
CREATE OR REPLACE FUNCTION public.is_company_manager(p_company uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce(case when public.fn_acting_external_company() is not null then p_company = public.fn_acting_external_company()
              when public.fn_acting_internal_user() is not null then p_company is not null and p_company = public.fn_acting_internal_tenant()
                   and exists (select 1 from public.users where id = public.fn_acting_internal_user() and portal_role = 'stakeholder_admin')
              else (
         public.is_platform_admin()
      or (p_company is not null and p_company = public.fn_acting_manager_client())
      or (p_company is not null and p_company = any(public.fn_director_companies()))
      or exists (select 1 from public.users u where u.id = auth.uid() and u.is_active and u.tenant_id = p_company
                  and u.portal_role in ('logistics_manager','stakeholder_admin'))) end, false)
$function$;

-- 2. Switched-off and removed users, and people who only signed up, belong to no company
CREATE OR REPLACE FUNCTION public.fn_ctx()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := auth.uid();
  c text := current_setting('byk.ctx', true);
  j jsonb;
  v_ext uuid; v_mgr uuid; v_dir_all uuid[]; v_int_as uuid[]; v_int_user uuid; v_int_tenant uuid;
  v_dir uuid[]; v_role portal_role; v_tenant uuid; v_org text;
begin
  if c is not null and c <> '' then
    j := c::jsonb;
    if (j->>'uid') is not distinct from v_uid::text then return j; end if;
  end if;
  select s.party_company_id into v_ext from public.act_as_sessions s join public.users u on u.id = s.user_id
   where s.user_id = v_uid and s.ended_at is null and s.as_admin
     and s.started_at > now() - interval '2 hours'
     and u.is_active
     and (u.portal_role in ('super_admin','portal_admin')
          or (u.portal_role = 'logistics_manager' and u.removed_at is null and s.tenant_id = u.tenant_id)
          or (u.portal_role = 'logistics_director' and u.removed_at is null
              and exists (select 1 from public.director_companies dc
                           where dc.user_id = u.id and dc.tenant_id = s.tenant_id and dc.ended_at is null)))
   limit 1;
  select ms.client_id into v_mgr from public.act_as_manager_sessions ms join public.users u on u.id = ms.user_id
   where ms.user_id = v_uid and ms.ended_at is null and ms.started_at > now() - interval '2 hours' and u.is_active
     and (u.portal_role in ('super_admin','portal_admin')
          or (u.portal_role = 'logistics_director' and u.removed_at is null
              and exists (select 1 from public.director_companies dc
                           where dc.user_id = u.id and dc.tenant_id = ms.client_id and dc.ended_at is null)))
   limit 1;
  select coalesce(array_agg(dc.tenant_id order by c2.legal_name_en), '{}'::uuid[]) into v_dir_all
    from public.director_companies dc
    join public.users u on u.id = dc.user_id
    join core.organizations c2 on c2.company_id = dc.tenant_id
   where dc.user_id = v_uid and dc.ended_at is null
     and u.is_active and u.removed_at is null and u.portal_role = 'logistics_director'
     and core.portal_account(c2.company_id) = 'client';
  v_int_as := case
    when v_ext is not null then '{}'::uuid[]
    when v_mgr is not null then array[v_mgr]
    else coalesce((
      select case when u.portal_role = 'logistics_manager' and core.portal_account(c2.company_id) = 'client' then array[u.tenant_id]
                  when u.portal_role = 'logistics_director' then v_dir_all end
        from public.users u join core.organizations c2 on c2.company_id = u.tenant_id
       where u.id = v_uid and u.is_active and u.removed_at is null), '{}'::uuid[]) end;
  select s.target_user_id into v_int_user from public.act_as_internal_sessions s join public.users t on t.id = s.target_user_id
   where s.user_id = v_uid and s.ended_at is null and s.started_at > now() - interval '2 hours'
     and t.is_active and t.removed_at is null and t.tenant_id = s.tenant_id
     and t.portal_role in ('stakeholder_user','stakeholder_admin')
     and s.tenant_id = any(v_int_as)
   limit 1;
  if v_int_user is not null then
    select u.tenant_id into v_int_tenant from public.users u where u.id = v_int_user;
  end if;
  v_dir := case when v_mgr is not null or v_int_user is not null then '{}'::uuid[] else v_dir_all end;
  v_role := case when v_ext is not null then 'stakeholder_admin'::portal_role
                 when v_int_user is not null then (select u.portal_role from public.users u where u.id = v_int_user)
                 when v_mgr is not null then 'logistics_manager'::portal_role
                 else (select u.portal_role from public.users u where u.id = v_uid and u.is_active and u.removed_at is null) end;
  v_tenant := coalesce(v_ext, v_int_tenant, v_mgr, (select u.tenant_id from public.users u where u.id = v_uid and u.is_active and u.removed_at is null limit 1),
    -- signed in without an active account: a company that matches nothing. Without a sign-in (scheduled jobs) it stays null
    case when v_uid is not null then '00000000-0000-0000-0000-000000000000'::uuid end);
  select l.org_uid::text into v_org from core.org_tenant_link l where l.tenant_id = v_tenant limit 1;
  j := jsonb_build_object(
    'uid', v_uid, 'ext', v_ext, 'mgr', v_mgr, 'dir_all', to_jsonb(v_dir_all), 'int_as', to_jsonb(v_int_as),
    'int_user', v_int_user, 'int_tenant', v_int_tenant, 'dir', to_jsonb(v_dir), 'role', v_role,
    'tenant', v_tenant, 'org', v_org,
    'pa', coalesce(v_role in ('super_admin','portal_admin'), false),
    'sa', coalesce(v_role = 'super_admin', false));
  perform set_config('byk.ctx', j::text, true);
  return j;
end
$function$;

CREATE OR REPLACE FUNCTION core.is_my_company(p_company text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'core', 'extensions', 'pg_temp'
AS $function$
  select coalesce(p_company = core.auth_company_uid(), false) or core.is_platform_admin() or core.is_director_company(p_company)
$function$;

CREATE OR REPLACE FUNCTION core.has_company_role(p_company text, p_roles text[])
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'core', 'extensions', 'pg_temp'
AS $function$ select coalesce(p_company = core.legacy_company_uid() and core.legacy_company_role() = any (p_roles), false) $function$;

CREATE OR REPLACE FUNCTION public.can_manage_templates(p_company uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select public.is_platform_admin()
      or coalesce(p_company is not null and p_company = public.fn_acting_manager_client() and public.fn_acting_internal_user() is null
          and public.fn_real_role() in ('super_admin','portal_admin'), false)
$function$;

CREATE OR REPLACE FUNCTION item.can_write(p_company text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'core', 'extensions', 'pg_temp'
AS $function$
  select core.is_platform_admin() or core.is_director_company(p_company)
      or coalesce(p_company = core.auth_company_uid() and core.has_company_role(p_company, '{ADMIN,MANAGER,MEMBER}'), false)
$function$;

CREATE OR REPLACE FUNCTION public.fn_can_edit_orders(p_kind text, p_company uuid DEFAULT NULL::uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select public.is_platform_admin() or coalesce(
    coalesce(p_company, public.current_tenant_id()) = public.current_tenant_id() and (
      public.me_role() in ('logistics_manager','stakeholder_admin')
      or public.fn_in_department(case when p_kind = 'PO' then 'Purchasing' else 'Sales' end)), false)
$function$;

-- 3. The kind and question of a step: only for people who may see the step
CREATE OR REPLACE FUNCTION public.fn_step_flow(p_ss uuid)
 RETURNS TABLE(kind text, question text, outcome text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select n.kind, coalesce(nullif(n.config->>'question',''), s.name), ss.outcome
  from public.shipment_steps ss join public.steps s on s.id = ss.step_id
  join public.shipments sh on sh.id = ss.shipment_id
  left join public.workflow_nodes n on n.step_id = ss.step_id and n.version = coalesce(sh.flow_version, -1)
  where ss.id = p_ss and public.fn_can_view_ss(p_ss)
$function$;

-- 4. Internal helpers, called only by other functions: not callable from outside
revoke execute on function public.fn_flow_log(uuid, uuid, text, jsonb) from public, anon, authenticated;
revoke execute on function public.fn_flow_lock_check(uuid) from public, anon, authenticated;
revoke execute on function public.fn_flow_title(text, text, uuid) from public, anon, authenticated;

-- 5. A company could rewrite a connection request (other company, "accepted") and so approve it for itself. The app only
--    uses public.fn_pv2_request_connection, so nobody writes to the table directly.
revoke insert, update, delete, truncate on public.tenant_connections from public, anon, authenticated;

-- 6. The writer of the change log works only from a trigger, so nobody can add made-up lines by calling it
CREATE OR REPLACE FUNCTION core.vw_audit(p_tbl text, p_op text, p_old jsonb, p_new jsonb)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  insert into public.audit_log(table_name, record_id, action, tenant_id, before, after)
  select p_tbl, coalesce(p_new->>'id', p_old->>'id'), p_op,
          coalesce((p_new->>'tenant_id')::uuid, (p_old->>'tenant_id')::uuid, (p_new->>'org_id')::uuid, (p_old->>'org_id')::uuid),
          case when p_op <> 'INSERT' then p_old end, case when p_op <> 'DELETE' then p_new end where pg_trigger_depth() > 0 $function$;

select public.fn_app_change_note('Security', 'The checks that keep organizations apart now always answer yes or no. Switched-off and removed users, and people who only signed up, reach no organization data. Connection requests between organizations can no longer be changed directly.');
