-- The seven kinds of people of the role tests, added to the organizations of tests/db/tenant/01_fixture.sql. All of them
-- are tried on the rows of organization A: their own organization, except for the platform and the partner.
create function test.sign_in_as(p uuid) returns void language plpgsql as $$
begin
  perform set_config('byk.ctx', '', false);
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', 'aal2')::text, false);
end $$;

create table test.identity (n int primary key, letter text unique, name text unique, id uuid not null, note text);
insert into test.identity select n, letter, name, md5('identity ' || name)::uuid, note from (values
  (1, 'S', 'super_admin', 'Portal Super Admin'),
  (2, 'L', 'logistics_manager', 'Logistics Manager of A'),
  (3, 'D', 'department_manager', 'internal user of A, in a department, with people reporting to them'),
  (4, 'I', 'internal_user', 'internal user of A, in a department'),
  (5, 'X', 'external_partner', 'administrator of P, a partner of A'),
  (6, 'O', 'inactive_user', 'former Logistics Manager of A, switched off, still holding a session'),
  (7, 'U', 'unassigned_user', 'internal user of A without a department, function or step')) v (n, letter, name, note);

set session_replication_role = replica;
-- the people of the tenant test make room: an organization has one active Logistics Manager
delete from public.users u using test.people p where p.id = u.id;
insert into auth.users (id, email, aud, role) select id, name || '@example.com', 'authenticated', 'authenticated' from test.identity;
insert into public.users (id, tenant_id, role, full_name, email, username, portal_role, is_active)
  select id, test.u(case name when 'super_admin' then 'Z' when 'external_partner' then 'P' else 'A' end),
    (case when name in ('super_admin', 'logistics_manager', 'inactive_user') then 'ADMIN' else 'OPERATOR' end)::public.tenant_role,
    name, name || '@example.com', name,
    (case name when 'super_admin' then 'super_admin' when 'external_partner' then 'stakeholder_admin'
      when 'logistics_manager' then 'logistics_manager' when 'inactive_user' then 'logistics_manager' else 'stakeholder_user' end)::public.portal_role,
    name <> 'inactive_user'
  from test.identity;
update public.users set manager_id = (select id from test.identity where name = 'department_manager') where id = (select id from test.identity where name = 'internal_user');
insert into public.departments (id, organization_id, name) values (md5('department of A')::uuid, test.u('A'), 'Purchasing');
insert into public.user_departments (user_id, department_id)
  select id, md5('department of A')::uuid from test.identity where name in ('department_manager', 'internal_user');
-- the events that the functions record; a database made from the files has no platform to keep them for
insert into md.evt (tenant_id, row_key, evt_code, evt_seq, evt_name) select test.u('Z'), code, code, n, code
  from unnest(array['LOADED', 'DEPARTURE', 'ARRIVAL', 'CUSTOMS_DECLARED', 'RELEASED', 'GATE_OUT', 'DELIVERED', 'EMPTY_RETURNED']) with ordinality x (code, n) on conflict do nothing;
set session_replication_role = origin;
grant select on test.identity to public;
