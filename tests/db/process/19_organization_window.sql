-- The window of an external organization: contacts with phone and e-mail, sites and roles of an organization the client added.
set session_replication_role = replica;
insert into public.permissions (code, module, name) select c, 'partners', c from unnest(array['partners.view', 'partners.edit']) c on conflict do nothing;
insert into public.role_permissions (role_code, permission_code) select 'logistics_manager', c from unnest(array['partners.view', 'partners.edit']) c on conflict do nothing;
with m as (insert into public.memberships (user_id, tenant_id) values (t.id('manager'), t.id('NILE')), (t.id('other_manager'), t.id('OTHER')) on conflict do nothing returning id)
insert into public.role_grants (membership_id, role_code) select id, 'logistics_manager' from m;
update core.organizations c set created_by_organization_id = t.id('NILE') from public.partner_relationships r where r.partner_org_id = c.organization_id and r.tenant_id = t.id('NILE') and c.legal_name_en = 'Fresh Vendor';
insert into core.org_locations (site_id, org_uid, name_en, name_ar, country_code) select t.keep('own_site', gen_random_uuid()), org_uid, 'Mill', 'Mill', 'EG' from core.organizations where legal_name_en = 'Fresh Vendor';
insert into core.org_locations (site_id, org_uid, name_en, name_ar, country_code) select t.keep('delta_site', gen_random_uuid()), org_uid, 'Delta hall', 'Delta hall', 'EG' from core.organizations where legal_name_en = 'Delta Mills';
insert into public.cities (country_code, name) values ('EG', 'Giza'), ('EG', 'Suez') on conflict do nothing;
update core.org_role_type set partner_role = true where code in ('VND', 'CUS');
set session_replication_role = origin;
insert into t.ids select case c.legal_name_en when 'Fresh Vendor' then 'contact_rel' else 'delta_rel' end, r.id from public.partner_relationships r join core.organizations c on c.organization_id = r.partner_org_id where r.tenant_id = t.id('NILE') and c.legal_name_en in ('Fresh Vendor', 'Delta Mills');
set role authenticated;
select t.as_person('manager');
insert into public.partner_contacts (relationship_id, tenant_id, full_name, phone, email) values (t.id('contact_rel'), t.id('NILE'), 'Mona Contact', '+20 100 000 0000', 'mona@example.com');
insert into public.partner_contacts (relationship_id, tenant_id, full_name, phone, email) values (t.id('contact_rel'), t.id('NILE'), 'Without a number', null, ' ');
create function pg_temp.contact(p_name text) returns json language sql as $$
  select c from json_array_elements(public.fn_pv2_detail(t.id('contact_rel'))->'contacts') c where c->>'full_name' = p_name $$;
select t.ok('access', 'the phone and e-mail of a contact are shown', pg_temp.contact('Mona Contact')->>'phones' = '["+20 100 000 0000"]' and pg_temp.contact('Mona Contact')->>'emails' = '["mona@example.com"]', pg_temp.contact('Mona Contact')::text);
select t.ok('access', 'a contact without them shows none', pg_temp.contact('Without a number')->>'phones' = '[]' and pg_temp.contact('Without a number')->>'emails' = '[]', pg_temp.contact('Without a number')::text);

-- sites: the city stays, is found by its name, is emptied, and an unknown one is reported
create function pg_temp.site(p_more jsonb) returns json language sql as $$
  select public.fn_pv2_save_site(jsonb_build_object('rel_id', t.id('contact_rel'), 'id', t.id('own_site'), 'name', 'Mill', 'country', 'EG') || p_more) $$;
create function pg_temp.shown(p_field text) returns text language sql as $$
  select s->>p_field from json_array_elements(public.fn_pv2_detail(t.id('contact_rel'))->'sites') s where s->>'id' = t.id('own_site')::text $$;
select t.ok('access', 'a city is found by its name', pg_temp.site('{"city": " giza "}')->>'city_found' = 'true' and pg_temp.shown('city') = 'Giza');
select t.ok('access', 'the city stays when the address is changed', pg_temp.site('{"city": "Giza", "address": "Gate 4"}')->>'city_found' = 'true' and pg_temp.shown('city') = 'Giza' and pg_temp.shown('address') = 'Gate 4');
select t.ok('access', 'an unknown city is reported and the old one stays', pg_temp.site('{"city": "Nowhere"}')->>'city_found' = 'false' and pg_temp.shown('city') = 'Giza');
select t.ok('access', 'an emptied city is emptied', pg_temp.site('{"city": ""}')->>'city_found' = 'true' and pg_temp.shown('city') is null);
select t.refused('access', 'a site needs a name', 'select pg_temp.site(''{"name": " "}'')', 'Name is required');
select t.refused('access', 'and a known country', 'select pg_temp.site(''{"country": "QQ"}'')', 'Unknown country');
select t.refused('access', 'a site of another organization is not reached through this one', format('select pg_temp.site(%L)', jsonb_build_object('id', t.id('delta_site'))), 'Not found');
select t.ok('access', 'a new site is added', (public.fn_pv2_save_site(jsonb_build_object('rel_id', t.id('contact_rel'), 'name', 'Yard', 'city', 'Suez', 'country', 'eg'))->>'id') is not null);
select t.refused('access', 'an organization on the portal keeps its own sites', format('select public.fn_pv2_save_site(%L)', jsonb_build_object('rel_id', t.id('delta_rel'), 'name', 'X')), 'Not allowed');
select t.refused('access', 'also from deletion', format('select public.fn_pv2_delete_site(%L, %L)', t.id('delta_rel'), t.id('delta_site')), 'Not allowed');

-- roles: ended with a date, not removed
create function pg_temp.role() returns json language sql as $$ select public.fn_pv2_detail(t.id('contact_rel'))->'roles'->0 $$;
insert into t.ids select 'own_role', (pg_temp.role()->>'id')::uuid;
select public.fn_pv2_end_role(t.id('own_role'), current_date);
select t.ok('access', 'a role is ended and kept', pg_temp.role()->>'is_active' = 'false' and pg_temp.role()->>'valid_to' = current_date::text, pg_temp.role()::text);

select t.as_person('purchaser');
select t.refused('access', 'nobody without the right changes a site', 'select pg_temp.site(''{}'')', 'Not found|Not allowed');
select t.refused('access', 'or ends a role', format('select public.fn_pv2_end_role(%L, current_date)', t.id('own_role')), 'Not allowed');
select t.as_person('other_manager');
select t.refused('access', 'nor another organization', 'select pg_temp.site(''{}'')', 'Not found');
select t.refused('access', 'which cannot end its role', format('select public.fn_pv2_end_role(%L, current_date)', t.id('own_role')), 'Not found');
select t.refused('access', 'or delete the site', format('select public.fn_pv2_delete_site(%L, %L)', t.id('contact_rel'), t.id('own_site')), 'Not found');
select t.refused('access', 'another organization does not see the contacts', format('select public.fn_pv2_detail(%L)', t.id('contact_rel')), 'Not found');
select t.refused('access', 'or add one', format('insert into public.partner_contacts (relationship_id, tenant_id, full_name) values (%L, %L, ''X'')', t.id('contact_rel'), t.id('NILE')), 'row-level security');
select t.as_person('manager');
select public.fn_pv2_delete_site(t.id('contact_rel'), t.id('own_site'));
select t.ok('access', 'a site is deleted by its manager', pg_temp.shown('name') is null);
reset role;
select t.ok('access', 'a visitor cannot call the functions of this window', not exists (
  select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'fn\_pv2\_%' and has_function_privilege('anon', p.oid, 'execute')));
select set_config('request.jwt.claims', '', false), set_config('request.jwt.claim.sub', '', false), set_config('byk.ctx', '', false);
