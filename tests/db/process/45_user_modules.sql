-- Modules of a person: the Logistics Manager, the Logistics Director and the portal admins choose them; what is off is gone for
-- that person only, on the pages and in the rows.
reset role;
insert into public.modules (code, name, direction, scope, family) select 'CST', 'Customs', 'INBOUND', 'FOREIGN', 'COMPLIANCE' where not exists (select 1 from public.modules m where m.code::text = 'CST');
insert into public.organization_module_settings (organization_id, module_code, enabled) values (t.id('NILE'), 'CST', true) on conflict (organization_id, module_code) do update set enabled = true;
-- a Logistics Director of NILE, and a Portal Super Admin beside the Portal Admin
set session_replication_role = replica;
insert into t.ids select k, md5(k)::uuid from unnest(array['um_director', 'um_super']) k;
insert into auth.users (id, email, aud, role) select t.id(k), k || '@example.com', 'authenticated', 'authenticated' from unnest(array['um_director', 'um_super']) k;
insert into public.users (id, tenant_id, role, full_name, email, username, portal_role) select t.id(k), t.id('BYK'), 'ADMIN', k, k || '@example.com', k, r::public.portal_role
from (values ('um_director', 'logistics_director'), ('um_super', 'super_admin')) v (k, r);
insert into public.director_organizations (user_id, tenant_id) values (t.id('um_director'), t.id('NILE'));
set session_replication_role = origin;
create function t.sets(who text, code text, on_ boolean) returns text language sql as $$ select format('select public.fn_user_module_save(%L, %L, %L)', t.id(who), code, on_) $$;
create function t.off_for(who text, code text, answer jsonb) returns boolean language sql as $$
  select jsonb_path_exists(answer, '$.users[*] ? (@.id == $id && @.off[*] == $code)', jsonb_build_object('id', t.id(who), 'code', code)) $$;
grant execute on all functions in schema t to public;

set role authenticated;
select t.as_person('manager');
select t.ship('UM-1');
select t.as_person('purchaser');
select t.ok('user modules', 'everybody uses every module until somebody chooses', exists (select 1 from public.shipments where id = t.id('UM-1'))
  and exists (select 1 from public.fn_queue() q where q.shipment_step_id = t.ss('UM-1', 's_docs')) and public.fn_modules_get()->'off' = '[]'::jsonb and public.fn_module_on(t.id('NILE'), 'CST'));
select t.refused('user modules', 'an internal user chooses for nobody', t.sets('purchaser', 'FIN', false), 'cannot choose');
select t.ok('user modules', 'and does not see the card', public.fn_user_modules_get() = '{"can_edit": false}'::jsonb);
select t.refused('user modules', 'nor writes in the table', format('insert into public.user_module_settings (user_id, module_code, enabled) values (%L, ''FIN'', false)', t.id('seller')), 'permission denied');

-- who chooses for whom
select t.as_person('manager');
select t.refused('user modules', 'a Logistics Manager not for another organization', t.sets('delta_manager', 'FIN', false), 'cannot choose');
select t.refused('user modules', 'nor for himself', t.sets('manager', 'FIN', false), 'cannot choose');
select t.refused('user modules', 'an unknown module', t.sets('purchaser', 'XXX', false), 'Unknown module');
select t.refused('user modules', 'mail is not a module of a person', t.sets('purchaser', 'MAIL', false), 'Unknown module');
select t.ok('user modules', 'he sees only his own people', jsonb_array_length(a->'organizations') = 1 and not jsonb_path_exists(a, '$.users[*] ? (@.role == "logistics_manager")') and jsonb_array_length(a->'users') >= 3)
from public.fn_user_modules_get(t.id('DELTA')) a;
select t.ok('user modules', 'the compliance modules offered are those of the organization', jsonb_path_exists(a, '$.modules[*] ? (@.code == "CST")') and jsonb_path_exists(a, '$.modules[*] ? (@.code == "FIN")'))
from public.fn_user_modules_get() a;
select t.ok('user modules', 'a Logistics Manager switches a module off', t.off_for('purchaser', 'FIN', public.fn_user_module_save(t.id('purchaser'), 'fin', false)));
select t.as_person('um_director');
select t.ok('user modules', 'a Logistics Director for a user and for a Logistics Manager', t.off_for('seller', 'CST', public.fn_user_module_save(t.id('seller'), 'CST', false))
  and t.off_for('manager', 'CST', public.fn_user_module_save(t.id('manager'), 'CST', false)));
select t.refused('user modules', 'not for an organization of others', t.sets('delta_manager', 'FIN', false), 'cannot choose');
select t.refused('user modules', 'and not for himself', t.sets('um_director', 'FIN', false), 'cannot choose');
select t.as_person('platform');
create temp table um_admin as select public.fn_user_modules_get(t.id('DELTA')) a;
select t.ok('user modules', 'a Portal Admin for every organization', t.off_for('delta_manager', 'FIN', public.fn_user_module_save(t.id('delta_manager'), 'FIN', false)));
select public.fn_user_module_save(t.id('delta_manager'), 'FIN', true);
select t.refused('user modules', 'nobody limits a portal admin', t.sets('um_super', 'FIN', false), 'cannot choose');
select t.as_person('um_super');
select t.ok('user modules', 'the Portal Super Admin sees and does the same', public.fn_user_modules_get(t.id('DELTA')) = (select a from um_admin)
  and t.off_for('delta_manager', 'FIN', public.fn_user_module_save(t.id('delta_manager'), 'FIN', false)));
select public.fn_user_module_save(t.id('delta_manager'), 'FIN', true);

-- a kind of shipment that is off
select t.as_person('purchaser');
select t.ok('user modules', 'its shipments, steps and processes are gone', not exists (select 1 from public.shipments) and not exists (select 1 from public.shipment_steps)
  and not exists (select 1 from public.templates where module_id = t.id('module')) and not exists (select 1 from public.form_records) and not exists (select 1 from ops.leg));
select t.ok('user modules', 'and the steps to do', not exists (select 1 from public.fn_queue()) and not exists (select 1 from public.fn_shipment_step_detail(t.ss('UM-1', 's_docs'))));
select t.ok('user modules', 'the menu is told', public.fn_modules_get()->'off' = '["FIN"]'::jsonb);
select t.refused('user modules', 'a step of it cannot be done', format('select public.fn_set_my_step_status(%L, ''COMPLETED'')', t.ss('UM-1', 's_docs')), 'switched off for you');
select t.refused('user modules', 'nor filled in', format('select public.fn_submit_record(%L, ''{}'')', t.ss('UM-1', 's_docs')), 'switched off for you');
select t.refused('user modules', 'nor a shipment made', format('insert into public.shipments (tenant_id, template_id, module_id, reference) values (%L, %L, %L, ''UM-2'')', t.id('NILE'), t.id('template'), t.id('module')), 'row-level security');
select t.as_person('manager');
select t.ok('user modules', 'the others go on as before', exists (select 1 from public.shipments where id = t.id('UM-1')) and exists (select 1 from public.fn_queue() q where q.shipment_step_id = t.ss('UM-1', 's_docs')));

-- customs that is off for a person and on for the organization
select t.refused('user modules', 'a customs page', 'select public.fn_cst_home()', 'switched off for you');
select t.refused('user modules', 'and a module built on customs', 'select public.fn_zone_home()', 'switched off for you');
select t.ok('user modules', 'the settings of the organization stay as they are', jsonb_path_exists(public.fn_modules_get(), '$.modules[*] ? (@.code == "CST" && @.enabled == true)')
  and not public.fn_module_on(t.id('NILE'), 'CST'));
select t.ok('user modules', 'its rows are not read', not exists (select 1 from cst.declaration) and not exists (select 1 from cst.acid));
reset role;
select t.ok('user modules', 'every customs page and change asks for the module of the person', count(*) = 0, string_agg(p.proname, ', '))
from pg_proc p join pg_language l on l.oid = p.prolang where p.pronamespace = 'public'::regnamespace and l.lanname = 'plpgsql'
  and p.proname ~ '^fn_(cst|cmp|custody|rcv|coo|lcm|qiz|zone|tad|ica|ida|obl|rgm|fyr|stl|export_consumption)_' and p.prosrc !~ 'fn_need_module|fn_work_tenant';
select t.ok('user modules', 'every customs table of an organization too', count(*) = 0, string_agg(p.tablename, ', '))
from pg_policies p where p.schemaname = 'cst' and p.policyname in ('tenant_read', 'tenant_rw') and p.qual <> 'true'
  and not exists (select 1 from pg_policies q where q.schemaname = 'cst' and q.tablename = p.tablename and q.policyname = 'modules of the person');
select set_config('byk.ctx', '', false), set_config('request.jwt.claims', '', false), set_config('request.jwt.claim.sub', '', false);
select t.ok('user modules', 'jobs have no person and are not limited', auth.uid() is null and public.fn_module_on(t.id('NILE'), 'CST'));

-- on again
set role authenticated;
select t.as_person('platform');
select public.fn_user_module_save(t.id(k), c, true) from (values ('purchaser', 'FIN'), ('seller', 'CST'), ('manager', 'CST')) v (k, c);
select t.as_person('purchaser');
select t.ok('user modules', 'switched on again, everything is back', exists (select 1 from public.shipments where id = t.id('UM-1')) and exists (select 1 from public.fn_queue()));
reset role;
select t.ok('user modules', 'who chose it is in the history', exists (select 1 from audit.change_log where table_name = 'public.user_module_settings'));
-- the rest of the story has no Logistics Director: with one, the approvals would go to the Director (docs/adr/0049)
update public.director_organizations set ended_at = now() where user_id = t.id('um_director');
