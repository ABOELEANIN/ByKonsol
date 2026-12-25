-- The rights of a role count without a row in public.memberships (before 19_organization_window.sql, which adds such rows).
set session_replication_role = replica;
insert into public.permissions (code, module, name) select c, 'partners', c from unnest(array['partners.view', 'partners.edit', 'users.manage']) c on conflict do nothing;
insert into public.role_permissions (role_code, permission_code) values ('logistics_manager', 'partners.view'), ('logistics_manager', 'partners.edit'),
  ('logistics_manager', 'users.manage'), ('internal_user', 'partners.view') on conflict do nothing;
insert into public.users (id, tenant_id, role, full_name, email, username, portal_role) select t.keep(k, gen_random_uuid()), r.partner_org_id, 'OPERATOR', k, k || '@example.com', k, 'stakeholder_user'
  from (values ('rr_vendor')) v (k), public.partner_relationships r join core.organizations c on c.organization_id = r.partner_org_id
 where c.legal_name_en = 'Fresh Vendor' and r.tenant_id = t.id('NILE');
set session_replication_role = origin;
create function pg_temp.may() returns text language sql as $$
  select concat_ws(' ', case when public.fn_has_perm('partners.view') then 'view' end, case when public.fn_has_perm('partners.edit') then 'edit' end,
    case when public.fn_has_perm('users.manage') then 'rights' end) $$;
set role authenticated;
select t.as_person('manager');
select t.ok('access', 'a Logistics Manager works with external organizations from the first day', pg_temp.may() = 'view edit', pg_temp.may());
select t.as_person('purchaser');
select t.ok('access', 'an internal user sees them and changes nothing', pg_temp.may() = 'view', pg_temp.may());
select t.as_person('rr_vendor');
select t.ok('access', 'a person of an external organization does not', pg_temp.may() = '', pg_temp.may());
reset role;
set session_replication_role = replica;
update public.users set is_active = false where id = t.id('purchaser');
set session_replication_role = origin;
set role authenticated;
select t.as_person('purchaser');
select t.ok('access', 'nor somebody who is switched off', pg_temp.may() = '', pg_temp.may());
reset role;
set session_replication_role = replica;
update public.users set is_active = true where id = t.id('purchaser');
set session_replication_role = origin;
select set_config('request.jwt.claims', '{}', false), set_config('request.jwt.claim.sub', '', false), set_config('byk.ctx', '', false);
