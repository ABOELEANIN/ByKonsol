-- My MAP is only for the Logistics Manager, the Logistics Director and the portal admins, as whom a person acts now
-- (owner rule 25 Dec 2026).
reset role;
insert into public.nav_start_pages (scope, href) values ('*', '/my-map/full') on conflict (scope) do update set href = excluded.href;
delete from public.nav_start_pages where scope <> '*';
-- an external organization of NILE with a person of its own
select t.keep('mm_vendor', core.org_create('Map Vendor', '100000049', 'EG'));
set session_replication_role = replica;
insert into t.ids values ('mm_external', md5('mm_external')::uuid);
insert into auth.users (id, email, aud, role) values (t.id('mm_external'), 'mm_external@example.com', 'authenticated', 'authenticated');
insert into public.users (id, tenant_id, role, full_name, email, username, portal_role)
values (t.id('mm_external'), t.id('mm_vendor'), 'ADMIN', 'mm_external', 'mm_external@example.com', 'mm_external', 'stakeholder_admin');
insert into public.map_shipments (tenant_id, reference, direction, mode, module_code) values (t.id('NILE'), 'MM-1', 'IMPORT', 'SEA', 'FIN');
insert into public.map_places (code, name, kind, lat, lon) values ('MMP', 'Map place', 'PORT', 1, 1) on conflict do nothing;
set session_replication_role = origin;

create function t.map_calls() returns text[] language sql as $$ select array['select public.fn_my_map()', 'select public.fn_my_map_replay()',
  'select public.fn_map_country_geo(null, ''EG'')', 'select public.fn_map_order_search(array[''flour''])', 'select public.fn_map_port_info(''S'', ''EGALY'')', 'select public.fn_map_place_names(''ar'', ''EG'')',
  format('select public.fn_shipment_places(%L)', t.id('SHIP-VIA'))] $$;
create function t.map_closed(who text) returns void language plpgsql as $$
declare c text;
begin
  foreach c in array t.map_calls() loop perform t.refused('my map', who || ': ' || substring(c from 'fn_\w+'), c, 'only for Logistics Managers'); end loop;
  perform t.ok('my map', who || ': no rows', not exists (select 1 from public.map_shipments) and not exists (select 1 from public.map_places) and not exists (select 1 from public.map_sim_carriers));
  perform t.ok('my map', who || ': may not, and starts on the usual page', not public.fn_may_use_my_map() and public.fn_nav_start_page() is null);
end $$;
create function t.map_open(who text) returns void language plpgsql as $$
declare c text;
begin
  foreach c in array t.map_calls() loop execute c; end loop;
  perform t.ok('my map', who || ': sees the map and starts on it', public.fn_may_use_my_map() and public.fn_nav_start_page() = '/my-map/full' and exists (select 1 from public.map_places where code = 'MMP'));
exception when others then perform t.ok('my map', who || ': sees the map and starts on it', false, sqlerrm);
end $$;
grant execute on all functions in schema t to public;

-- the Logistics Director of 45_user_modules.sql, only here
update public.director_organizations set ended_at = null where user_id = t.id('um_director');
set role authenticated;
select t.as_person('manager'); select t.map_open('a Logistics Manager');
select t.ok('my map', 'the manager sees the rows of the organization', exists (select 1 from public.map_shipments where reference = 'MM-1'));
select t.as_person('um_director'); select t.map_open('a Logistics Director');
select t.as_person('platform'); select t.map_open('a Portal Admin');
select t.as_person('um_super'); select t.map_open('the Portal Super Admin');
select t.as_person('purchaser'); select t.map_closed('an internal user');
select t.as_person('mm_external'); select t.map_closed('an external organization');

-- acting as somebody else: the role as which the person acts counts
select t.as_person('manager');
select public.fn_act_as_internal_start(t.id('purchaser'));
select t.as_person('manager'); select t.map_closed('a manager who acts as an internal user');
select public.fn_act_as_internal_stop();
select t.as_person('manager'); select t.map_open('the same manager afterwards');
select t.as_person('platform');
select public.fn_act_as_external_start(t.id('NILE'), t.id('DELTA'), 'VND');
select t.as_person('platform'); select t.map_closed('a Portal Admin who acts as an external organization');
select public.fn_act_as_stop();
select t.as_person('platform');
select public.fn_act_as_manager_start(t.id('NILE'));
select t.as_person('platform'); select t.map_open('a Portal Admin who acts as a Logistics Manager');
select public.fn_act_as_internal_start(t.id('purchaser'));
select t.as_person('platform'); select t.map_closed('a Portal Admin who acts as an internal user');
select public.fn_act_as_internal_stop();
select t.as_person('platform');
select public.fn_act_as_manager_stop();

-- a kind of shipment that is off for a manager is not on the map either
select t.as_person('um_director');
select public.fn_user_module_save(t.id('manager'), 'FIN', false);
select t.as_person('manager');
select t.ok('my map', 'a module that is off is not on the map', not jsonb_path_exists(public.fn_my_map(), '$.shipments[*] ? (@.module == "FIN")'));
select t.as_person('um_director');
select public.fn_user_module_save(t.id('manager'), 'FIN', true);

-- the list from which the portal admins choose a Portal Customer
select t.as_person('manager');
select t.ok('my map', 'a manager has no list to choose from', public.fn_my_map() -> 'companies' = 'null'::jsonb);
select t.as_person('platform');
select t.ok('my map', 'a Portal Admin chooses among all Portal Customers, also without a shipment', jsonb_path_exists(public.fn_my_map(), '$.companies[*] ? (@.id == $o)', jsonb_build_object('o', t.id('OTHER'))));
select t.ok('my map', 'and sees only the one chosen', jsonb_path_exists(m, '$.shipments[*]') and not jsonb_path_exists(m, '$.shipments[*] ? (@.organization_id != $o)', jsonb_build_object('o', t.id('NILE')))) from public.fn_my_map(t.id('NILE')) m;

-- another start page, and nobody signed in
reset role;
insert into public.nav_start_pages (scope, href) values ('stakeholder_user', '/portal'), ('logistics_manager', '/dashboard');
set role authenticated;
select t.as_person('purchaser');
select t.ok('my map', 'a start page that is not the map stays', public.fn_nav_start_page() = '/portal');
select t.as_person('manager');
select t.ok('my map', 'the page of the role comes before the page of everybody', public.fn_nav_start_page() = '/dashboard');
select set_config('byk.ctx', '', false), set_config('request.jwt.claims', '', false), set_config('request.jwt.claim.sub', '', false);
select t.refused('my map', 'nobody without signing in', 'select public.fn_my_map()', 'Sign in first');
reset role;
select t.as_person('platform');
update public.director_organizations set ended_at = now() where user_id = t.id('um_director');
