-- What a role may do counts for everybody who has the role. Until now public.fn_has_perm asked only public.memberships and
-- public.role_grants, and nothing fills those two when a person is created or gets a role: a Logistics Manager or an internal
-- user of a new organization was sent back from /external-organizations and saw no contacts.
set local lock_timeout = '3s';

-- The role of the person in the own organization, by its name in public.role_permissions; empty for somebody who is switched off,
-- or who works for another organization at the moment
create function public.fn_role_of_me() returns text
language sql stable security definer set search_path to '' as $function$
  select case when u.portal_role in ('logistics_manager', 'logistics_director') then 'logistics_manager'
              when core.portal_account(u.tenant_id) = 'customer' then 'internal_user'
              else u.portal_role::text end
    from public.users u
   where u.id = public.fn_me() and u.is_active and u.removed_at is null and u.tenant_id = public.current_tenant_id()
$function$;
revoke all on function public.fn_role_of_me() from public, anon, authenticated;

-- users.manage opens the tables of rights themselves: it stays with those who got it by name
create or replace function public.fn_has_perm(p_perm text) returns boolean
language sql stable security definer set search_path to 'public' as $function$
  select is_platform_admin() or exists (
    select 1 from memberships m
    join role_grants g on g.membership_id=m.id and current_date >= g.valid_from and (g.valid_to is null or current_date <= g.valid_to)
    join role_permissions rp on rp.role_code=g.role_code and rp.permission_code=p_perm
    where m.user_id=public.fn_me() and m.tenant_id=current_tenant_id() and m.status='active')
  or (p_perm <> 'users.manage' and exists (select 1 from role_permissions where role_code = public.fn_role_of_me() and permission_code = p_perm))
  or (fn_acting_manager_customer() is not null and public.fn_acting_internal_user() is null and exists (select 1 from role_permissions where role_code='logistics_manager' and permission_code=p_perm))
$function$;

select public.fn_app_change_note('Users and roles', 'Every Logistics Manager, Logistics Director and internal user of a Portal Customer opens External Organizations and sees its contacts from the first sign-in: the rights of the role count by themselves. Internal users look, Logistics Managers and Logistics Directors also change. Page /external-organizations.');
