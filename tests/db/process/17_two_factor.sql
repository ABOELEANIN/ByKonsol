-- Admins have admin rights only when the sign-in was confirmed with the code of an authenticator app (aal2). Other roles do not change.
create function t.password_only(k text) returns void language plpgsql as $$
begin
  perform t.as_person(k);
  perform set_config('request.jwt.claims', json_build_object('sub', t.id(k), 'role', 'authenticated', 'aal', 'aal1')::text, false);
end $$;
insert into auth.users (id, email, aud, role) values (t.keep('two_factor_super', gen_random_uuid()), 'two_factor@example.com', 'authenticated', 'authenticated');
insert into public.users (id, tenant_id, role, full_name, email, username, portal_role)
values (t.id('two_factor_super'), t.id('BYK'), 'ADMIN', 'Two Factor', 'two_factor@example.com', 'two_factor', 'super_admin');
set role authenticated;
select t.as_person('platform');
select t.ok('access', 'a Portal Admin with the code is an admin', public.fn_aal2_ok() and public.is_platform_admin());
select t.password_only('platform');
select t.ok('access', 'a Portal Admin with only the password is not', not public.fn_aal2_ok() and not public.is_platform_admin());
select t.as_person('two_factor_super');
select t.ok('access', 'a Super Admin with the code is an admin', public.is_super_admin() and public.is_platform_admin());
select t.password_only('two_factor_super');
select t.ok('access', 'a Super Admin with only the password is not', not public.is_super_admin() and not public.is_platform_admin());
select t.password_only('manager');
select t.ok('access', 'a Logistics Manager keeps the manager rights', public.fn_is_manager());
select set_config('request.jwt.claims', '{}', false), set_config('request.jwt.claim.sub', '', false);
select t.ok('access', 'without a sign-in the gate is closed', not public.fn_aal2_ok());
reset role;
