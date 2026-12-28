-- The Portal Super Admin works as Portal Admin (owner, 28 Dec 2026): the pages and rights of a Portal Admin, until STOP or for two hours.
-- And STOP goes back one step: from an external organization to the Logistics Manager who chose it.
-- The own person and organization stay; what only a Super Admin may do is refused meanwhile, also by the database.
set local lock_timeout = '3s';

create table public.act_as_admin_sessions (
  user_id uuid primary key references public.users (id) on delete cascade,
  started_at timestamptz not null default now(),
  ended_at timestamptz
);
comment on table public.act_as_admin_sessions is 'When the Portal Super Admin works as Portal Admin; one row per person, open while ended_at is empty and for two hours at most.';
alter table public.act_as_admin_sessions enable row level security;
revoke all on public.act_as_admin_sessions from public, anon, authenticated;
-- only the functions below read and write it
create policy "own admin session" on public.act_as_admin_sessions for select to authenticated using (user_id = (select auth.uid()));

create function public.fn_acting_portal_admin() returns boolean
language sql stable security definer set search_path to 'public' as $function$ select coalesce((public.fn_ctx()->>'adm')::boolean, false) $function$;
revoke all on function public.fn_acting_portal_admin() from public, anon;
grant execute on function public.fn_acting_portal_admin() to authenticated, service_role;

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
  v_dir uuid[]; v_role portal_role; v_tenant uuid; v_org text; v_adm boolean;
begin
  if c is not null and c <> '' then
    j := c::jsonb;
    if (j->>'uid') is not distinct from v_uid::text then return j; end if;
  end if;
  select s.party_organization_id into v_ext from public.act_as_sessions s join public.users u on u.id = s.user_id
   where s.user_id = v_uid and s.visit = core.fn_visit() and s.ended_at is null and s.as_admin
     and s.started_at > now() - interval '2 hours'
     and u.is_active
     and (u.portal_role in ('super_admin','portal_admin')
          or (u.portal_role = 'logistics_manager' and u.removed_at is null and s.tenant_id = u.tenant_id)
          or (u.portal_role = 'logistics_director' and u.removed_at is null
              and exists (select 1 from public.director_organizations dc
                           where dc.user_id = u.id and dc.tenant_id = s.tenant_id and dc.ended_at is null)))
   limit 1;
  select ms.customer_id into v_mgr from public.act_as_manager_sessions ms join public.users u on u.id = ms.user_id
   where ms.user_id = v_uid and ms.ended_at is null and ms.started_at > now() - interval '2 hours' and u.is_active
     and (u.portal_role in ('super_admin','portal_admin')
          or (u.portal_role = 'logistics_director' and u.removed_at is null
              and exists (select 1 from public.director_organizations dc
                           where dc.user_id = u.id and dc.tenant_id = ms.customer_id and dc.ended_at is null)))
   limit 1;
  -- an external organization on top of the Logistics Manager: only its own rights count, the manager waits below until STOP
  if v_ext is not null then v_mgr := null; end if;
  -- the Portal Super Admin at work as Portal Admin: the own organization, without the rights only a Super Admin has
  v_adm := exists (select 1 from public.act_as_admin_sessions s join public.users u on u.id = s.user_id
                    where s.user_id = v_uid and s.ended_at is null and s.started_at > now() - interval '2 hours'
                      and u.is_active and u.removed_at is null and u.portal_role = 'super_admin');
  select coalesce(array_agg(dc.tenant_id order by c2.legal_name_en), '{}'::uuid[]) into v_dir_all
    from public.director_organizations dc
    join public.users u on u.id = dc.user_id
    join core.organizations c2 on c2.organization_id = dc.tenant_id
   where dc.user_id = v_uid and dc.ended_at is null
     and u.is_active and u.removed_at is null and u.portal_role = 'logistics_director'
     and core.portal_account(c2.organization_id) = 'customer';
  v_int_as := case
    when v_ext is not null then '{}'::uuid[]
    when v_mgr is not null then array[v_mgr]
    else coalesce((
      select case when u.portal_role = 'logistics_manager' and core.portal_account(c2.organization_id) = 'customer' then array[u.tenant_id]
                  when u.portal_role = 'logistics_director' then v_dir_all end
        from public.users u join core.organizations c2 on c2.organization_id = u.tenant_id
       where u.id = v_uid and u.is_active and u.removed_at is null), '{}'::uuid[]) end;
  select s.target_user_id into v_int_user from public.act_as_internal_sessions s join public.users t on t.id = s.target_user_id
   where s.user_id = v_uid and s.visit = core.fn_visit() and s.ended_at is null and s.started_at > now() - interval '2 hours'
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
                 when v_adm then 'portal_admin'::portal_role
                 else (select u.portal_role from public.users u where u.id = v_uid and u.is_active and u.removed_at is null) end;
  v_tenant := coalesce(v_ext, v_int_tenant, v_mgr, (select u.tenant_id from public.users u where u.id = v_uid and u.is_active and u.removed_at is null limit 1),
    -- signed in without an active account: a company that matches nothing. Without a sign-in (scheduled jobs) it stays null
    case when v_uid is not null then '00000000-0000-0000-0000-000000000000'::uuid end);
  select l.org_uid::text into v_org from core.org_tenant_link l where l.tenant_id = v_tenant limit 1;
  j := jsonb_build_object(
    'uid', v_uid, 'ext', v_ext, 'mgr', v_mgr, 'dir_all', to_jsonb(v_dir_all), 'int_as', to_jsonb(v_int_as),
    'adm', v_adm, 'int_user', v_int_user, 'int_tenant', v_int_tenant, 'dir', to_jsonb(v_dir), 'role', v_role,
    'tenant', v_tenant, 'org', v_org,
    'pa', coalesce(v_role in ('super_admin','portal_admin'), false),
    'sa', coalesce(v_role = 'super_admin', false));
  perform set_config('byk.ctx', j::text, true);
  return j;
end
$function$;

CREATE OR REPLACE FUNCTION public.fn_act_as_current()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  return (select public.fn__act_as_current_base() || jsonb_build_object(
    'ext_ok', coalesce((select portal_role::text in ('super_admin','portal_admin','logistics_manager','logistics_director') from users where id = auth.uid() and is_active), false),
    -- the Portal Super Admin may work as Portal Admin
    'admin_ok', public.fn_aal2_ok() and coalesce((select portal_role = 'super_admin' from users where id = auth.uid() and is_active and removed_at is null), false),
    'admin_active', public.fn_acting_portal_admin(),
    -- acting as an external organization that was chosen as Logistics Manager: STOP goes back there
    'back_to_manager', public.fn_acting_external_company() is not null and exists (select 1 from act_as_manager_sessions where user_id = auth.uid() and ended_at is null and started_at > now() - interval '2 hours'),
    'internal_ok', cardinality(public.fn_internal_as_companies()) > 0,
    'internal_user_id', i.id,
    'internal_user_name', i.full_name,
    'internal_username', i.username,
    'internal_role', i.portal_role,
    'internal_company_id', i.tenant_id,
    'internal_company_name', (select legal_name_en from core.organizations where organization_id = i.tenant_id),
    'internal_departments', (select string_agg(d.name, ', ' order by d.name) from user_departments ud join departments d on d.id = ud.department_id where ud.user_id = i.id),
    'internal_started_at', (select started_at from act_as_internal_sessions where user_id = auth.uid() and visit = core.fn_visit() and ended_at is null))
  from (select 1) x left join users i on i.id = public.fn_acting_internal_user());
end
$function$;

CREATE OR REPLACE FUNCTION public.mdx_role_key()
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select case when public.fn_acting_external_company() is not null then 'ext'
              when public.fn_acting_internal_user() is not null then 'int'
              when public.fn_acting_manager_customer() is not null then 'lm' else (
    select case u.portal_role::text when 'super_admin' then case when public.fn_acting_portal_admin() then 'pa' else 'sa' end when 'portal_admin' then 'pa' when 'logistics_manager' then 'lm'
             when 'stakeholder_admin' then case when core.portal_account(u.tenant_id) = 'customer' then 'int' else 'ext' end
             when 'stakeholder_user' then case when core.portal_account(u.tenant_id) = 'customer' then 'int' else 'ext' end end
      from public.users u where u.id = auth.uid() and u.is_active) end
$function$;

CREATE OR REPLACE FUNCTION public.fn_nav_menu_is_owner()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select not public.fn_acting_portal_admin() and exists (select 1 from public.users u where u.id = auth.uid() and u.portal_role = 'super_admin' and u.is_active and u.removed_at is null)
$function$;

CREATE OR REPLACE FUNCTION public.fn_app_doc_is_owner()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select not public.fn_acting_portal_admin() and exists (select 1 from public.users u where u.id = auth.uid() and u.portal_role = 'super_admin' and u.is_active and u.removed_at is null)
$function$;

CREATE OR REPLACE FUNCTION public.trg_invites_admin_roles_super_only()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_caller uuid := coalesce(auth.uid(), new.invited_by); v_role portal_role;
begin
  if new.portal_role in ('super_admin','portal_admin') and v_caller is not null then
    select portal_role into v_role from public.users where id = v_caller and is_active;
    if v_role is distinct from 'super_admin' or public.fn_acting_manager_customer() is not null or public.fn_acting_portal_admin() then
      raise exception 'Only the Super Admin can create Portal Admins';
    end if;
  end if;
  if new.portal_role = 'logistics_director' and v_caller is not null then
    select portal_role into v_role from public.users where id = v_caller and is_active;
    if v_role is distinct from 'super_admin' or public.fn_acting_manager_customer() is not null or public.fn_acting_portal_admin() then
      raise exception 'Only the Portal Super Admin can create a Logistics Director';
    end if;
    if core.portal_account(new.organization_id) is distinct from 'customer' then
      raise exception 'A Logistics Director belongs to a Portal Customer organization';
    end if;
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.fn_act_as_external_start(p_customer uuid, p_company uuid, p_type text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_role text; v_tenant uuid; v_removed timestamptz; v_customer uuid := p_customer;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select portal_role::text, tenant_id, removed_at into v_role, v_tenant, v_removed from users where id = auth.uid() and is_active;
  if v_role in ('super_admin','portal_admin') then
    null;
  elsif v_role = 'logistics_manager' and v_removed is null then
    v_customer := coalesce(v_customer, v_tenant);
    if v_customer is distinct from v_tenant then raise exception 'You can act only for external organizations of your own organization'; end if;
  elsif v_role = 'logistics_director' and v_removed is null then
    if v_customer is null or not exists (select 1 from director_organizations dc where dc.user_id = auth.uid() and dc.tenant_id = v_customer and dc.ended_at is null) then
      raise exception 'You can act only for external organizations of your own organizations'; end if;
  else
    raise exception 'Only the Portal Super Admin, Portal Admin, Logistics Director or Logistics Manager can act as an external organization''s External Admin';
  end if;
  if core.portal_account(v_customer) is distinct from 'customer' then raise exception 'Choose a Portal Customer'; end if;
  if p_type not in ('CUS','VND','LSP') then raise exception 'Choose customer, vendor or LSP'; end if;
  if not fn__act_as_is_partner_in(v_customer, p_company, p_type) then raise exception 'This external organization is not in that Portal Customer''s data'; end if;
  update act_as_internal_sessions set ended_at = now() where user_id = auth.uid() and visit = core.fn_visit() and ended_at is null;
  -- the Logistics Manager of the same organization waits below: STOP goes back there (owner, 28 Dec 2026)
  update act_as_manager_sessions set ended_at = now() where user_id = auth.uid() and ended_at is null and customer_id <> v_customer;
  insert into act_as_sessions (user_id, tenant_id, party_organization_id, party_type, started_at, ended_at, as_admin)
  values (auth.uid(), v_customer, p_company, p_type, now(), null, true)
  on conflict (user_id, visit) do update set tenant_id = excluded.tenant_id, party_organization_id = excluded.party_organization_id,
    party_type = excluded.party_type, started_at = now(), ended_at = null, as_admin = true;
  insert into act_as_log (user_id, tenant_id, party_organization_id, party_type, action) values (auth.uid(), v_customer, p_company, p_type, 'external admin start');
  return fn_act_as_current();
end $function$;

create function public.fn_act_as_admin_start() returns jsonb
language plpgsql security definer set search_path to 'public' as $function$
declare v_org uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select u.tenant_id into v_org from public.users u
   where u.id = auth.uid() and u.is_active and u.removed_at is null and u.portal_role = 'super_admin' and public.fn_aal2_ok();
  if v_org is null then raise exception 'Only the Portal Super Admin can act as Portal Admin' using errcode = '42501'; end if;
  update act_as_internal_sessions set ended_at = now() where user_id = auth.uid() and visit = core.fn_visit() and ended_at is null;
  update act_as_sessions set ended_at = now() where user_id = auth.uid() and visit = core.fn_visit() and ended_at is null;
  update act_as_manager_sessions set ended_at = now() where user_id = auth.uid() and ended_at is null;
  insert into act_as_admin_sessions (user_id) values (auth.uid()) on conflict (user_id) do update set started_at = now(), ended_at = null;
  insert into act_as_log (user_id, tenant_id, action) values (auth.uid(), v_org, 'portal admin start');
  perform set_config('byk.ctx', '', true); -- the rights are asked again
  return fn_act_as_current();
end $function$;

create function public.fn_act_as_admin_stop() returns jsonb
language plpgsql security definer set search_path to 'public' as $function$
begin
  update act_as_admin_sessions set ended_at = now() where user_id = auth.uid() and ended_at is null;
  if found then
    insert into act_as_log (user_id, tenant_id, action) select u.id, u.tenant_id, 'portal admin stop' from public.users u where u.id = auth.uid();
  end if;
  perform set_config('byk.ctx', '', true);
  return fn_act_as_current();
end $function$;
revoke all on function public.fn_act_as_admin_start(), public.fn_act_as_admin_stop() from public, anon;
grant execute on function public.fn_act_as_admin_start(), public.fn_act_as_admin_stop() to authenticated;

select public.fn_app_change_note('Users and roles', 'The Portal Super Admin can act on behalf of the Portal Admin: ACT AS, then ACT AS PORTAL ADMIN. The whole app then shows the pages and rights of a Portal Admin, and what only a Super Admin may do is refused. A bar says ACTING AS PORTAL ADMIN; STOP brings the Super Admin back, and it ends by itself after 2 hours. Every start and stop is recorded.');
select public.fn_app_change_note('Users and roles', 'STOP goes back one step: whoever acts as a Logistics Manager and then as one of its customers, vendors or logistics providers comes back to the Logistics Manager, and can choose the next one there.');
