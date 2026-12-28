-- The Portal Super Admin works as Portal Admin (public.act_as_admin_sessions): the rights of a Portal Admin, not those of a Super Admin.
reset role;
set session_replication_role = replica;
insert into t.ids values ('pa_super', md5('pa_super')::uuid) on conflict do nothing;
insert into auth.users (id, email, aud, role) values (t.id('pa_super'), 'pa_super@example.com', 'authenticated', 'authenticated');
insert into public.users (id, tenant_id, role, full_name, email, username, portal_role)
values (t.id('pa_super'), t.id('BYK'), 'ADMIN', 'Act Super', 'pa_super@example.com', 'pa_super', 'super_admin');
insert into public.users (id, tenant_id, role, full_name, email, username, portal_role)
select t.keep('pa_admin', gen_random_uuid()), t.id('BYK'), 'ADMIN', 'Act Admin', 'pa_admin@example.com', 'pa_admin', 'portal_admin';
set session_replication_role = origin;
create function t.pa_rights() returns text language sql security definer as $$
  select concat_ws(' ', public.me_role(), public.mdx_role_key(), case when public.is_platform_admin() then 'admin' end, case when public.is_super_admin() then 'super' end,
    case when public.fn_nav_menu_is_owner() then 'menu' end, case when public.fn_app_doc_is_owner() then 'docs' end) $$;
grant execute on function t.pa_rights() to public;
set role authenticated;
select t.as_person('pa_super');
select t.ok('act as', 'the Portal Super Admin before', t.pa_rights() = 'super_admin sa admin super menu docs', t.pa_rights());
select t.ok('act as', 'ACT AS offers it', public.fn_act_as_current() @> '{"admin_ok": true, "admin_active": false}');
select t.ok('act as', 'it starts', public.fn_act_as_admin_start() @> '{"admin_ok": true, "admin_active": true, "platform": true}');
select t.as_person('pa_admin');
select t.ok('act as', 'nobody else is touched', t.pa_rights() = 'portal_admin pa admin' and not public.fn_acting_portal_admin(), t.pa_rights());
select t.as_person('pa_super');
select t.ok('act as', 'then exactly the rights of a Portal Admin', t.pa_rights() = 'portal_admin pa admin', t.pa_rights());
select t.ok('act as', 'in the own organization and as the own person', public.current_tenant_id() = t.id('BYK') and public.fn_me() = t.id('pa_super'));
select t.refused('act as', 'registrations stay with the Super Admin', 'select public.fn_signup_list()', 'Only the Portal Super Admin');
select t.refused('act as', 'and so does a new Portal Admin',
  format('insert into public.portal_invites (organization_id, email, portal_role, invited_by) values (%L, %L, %L, %L)', t.id('BYK'), 'new_admin@example.com', 'portal_admin', t.id('pa_super')), 'Only the Super Admin');
-- a Portal Admin may act for a Portal Customer: on top of it, and back to Portal Admin
select t.ok('act as', 'on top of it as a Logistics Manager', public.fn_act_as_manager_start(t.id('NILE')) ->> 'manager_customer_id' = t.id('NILE')::text);
select t.as_person('pa_super');
select t.ok('act as', 'with the rights of that manager', public.me_role() = 'logistics_manager' and public.current_tenant_id() = t.id('NILE'));
select public.fn_act_as_manager_stop();
select t.as_person('pa_super');
select t.ok('act as', 'and back to Portal Admin', t.pa_rights() = 'portal_admin pa admin', t.pa_rights());
select t.ok('act as', 'STOP', public.fn_act_as_admin_stop() @> '{"admin_active": false}');
select t.as_person('pa_super');
select t.ok('act as', 'brings the Super Admin back', t.pa_rights() = 'super_admin sa admin super menu docs', t.pa_rights());
-- STOP goes back one step: an external organization, the Logistics Manager who chose it, the Super Admin
select public.fn_act_as_manager_start(t.id('NILE'));
select t.as_person('pa_super');
select public.fn_act_as_external_start(t.id('NILE'), t.id('DELTA'), 'VND');
select t.as_person('pa_super');
select t.ok('act as', 'an external organization on top of the manager has only its own rights', public.me_role() = 'stakeholder_admin' and public.current_tenant_id() = t.id('DELTA')
  and public.fn_acting_manager_customer() is null and not public.fn_has_perm('partners.view') and not public.is_platform_admin());
select t.ok('act as', 'the bar says that STOP goes back to the manager', public.fn_act_as_current() @> '{"as_admin": true, "back_to_manager": true, "manager_customer_id": null}');
select public.fn_act_as_stop();
select t.as_person('pa_super');
select t.ok('act as', 'STOP: the Logistics Manager again', public.me_role() = 'logistics_manager' and public.current_tenant_id() = t.id('NILE') and public.fn_act_as_current() @> '{"back_to_manager": false}');
select public.fn_act_as_manager_stop();
select t.as_person('pa_super');
select t.ok('act as', 'STOP once more: the Super Admin', public.is_super_admin());
select public.fn_act_as_external_start(t.id('NILE'), t.id('DELTA'), 'VND');
select t.as_person('pa_super');
select t.ok('act as', 'chosen by the Super Admin directly: STOP goes back to the Super Admin', public.fn_act_as_current() @> '{"as_admin": true, "back_to_manager": false}');
select public.fn_act_as_stop();
select t.as_person('pa_super');
-- it ends by itself after two hours
select public.fn_act_as_admin_start();
reset role;
update public.act_as_admin_sessions set started_at = now() - interval '121 minutes' where user_id = t.id('pa_super');
select t.ok('act as', 'start and stop are recorded', (select string_agg(action, ', ' order by id) from public.act_as_log where user_id = t.id('pa_super') and action like 'portal admin%')
  = 'portal admin start, portal admin stop, portal admin start');
set role authenticated;
select t.as_person('pa_super');
select t.ok('act as', 'after two hours it is over', public.is_super_admin());
select public.fn_act_as_admin_stop();
-- nobody else may
select t.as_person('pa_admin');
select t.refused('act as', 'a Portal Admin does not need it', 'select public.fn_act_as_admin_start()', 'Only the Portal Super Admin');
select t.as_person('manager');
select t.refused('act as', 'a Logistics Manager may not', 'select public.fn_act_as_admin_start()', 'Only the Portal Super Admin');
select t.ok('act as', 'and is not offered it', public.fn_act_as_current() @> '{"admin_ok": false, "admin_active": false}');
reset role;
select set_config('request.jwt.claims', '{}', false), set_config('request.jwt.claim.sub', '', false), set_config('byk.ctx', '', false);
