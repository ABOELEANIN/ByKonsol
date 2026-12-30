-- The portal admins change the details of every organization: a Portal Customer, an External Organization, one nobody works with.
\pset tuples_only on
reset role;
select set_config('request.jwt.claims', '{}', false), set_config('request.jwt.claim.sub', '', false), set_config('byk.ctx', '', false);
insert into md.cnt (row_key, tenant_id, cnt_code, cnt_name, active) values ('TR', 'a1000000-0000-0000-0000-000000000001', 'TR', 'Türkiye', true) on conflict do nothing;
insert into md.unl (row_key, tenant_id, unl_code, unl_name, cnt_code, cnt_name, active) values ('TRZZP', 'a1000000-0000-0000-0000-000000000001', 'TRZZP', 'Zz yer', 'TR', 'Türkiye', true);
insert into md.sty (row_key, tenant_id, sty_code, sty_name) values ('HQ', 'a1000000-0000-0000-0000-000000000001', 'HQ', 'Head office') on conflict do nothing;
create temp table eo as select core.org_create('Directory Mills', null, 'EG', null, t.id('BYK')) dir;
grant select on eo to public;
create function t.part(org uuid, part text, val jsonb) returns text language sql as $$ select format('select public.fn_org_admin_save(%L, %L, %L)', org, part, val) $$;
grant execute on function t.part(uuid, text, jsonb) to public;
set role authenticated;
select t.as_person('manager');
select t.refused('edit organizations', 'a Logistics Manager reads no other organization there', format('select public.fn_org_admin_get(%L)', t.id('OTHER')), 'Not allowed');
select t.refused('edit organizations', 'nor changes one', t.part(t.id('NILE'), 'card', '{"name": "X"}'), 'Not allowed');
select t.refused('edit organizations', 'nor searches them all', 'select * from public.fn_org_admin_find(''Mills'')', 'Not allowed');
select t.refused('edit organizations', 'nor deletes', format('select public.fn_org_admin_delete(%L, ''sites'', %L)', t.id('NILE'), t.id('NILE')), 'Not allowed');

select t.refused('edit organizations', 'nor reads the lists of the form', 'select public.fn_org_admin_lists(''en'')', 'Not allowed');

select t.as_person('platform');
select t.ok('edit organizations', 'the form has its lists', l->'countries' @> '[{"value": "EG"}]' and l->'site_types' @> '[{"value": "HQ", "label": "Head office"}]') from public.fn_org_admin_lists('ar') l;
select t.ok('edit organizations', 'one that nobody works with is found', exists (select 1 from public.fn_org_admin_find('directory mi') f, eo where f.id = eo.dir and f.company_type is null));
select t.ok('edit organizations', 'a Portal Customer: names, telephone and type', a->'card'->>'name' = 'Nile Foods SAE' and a->'card'->>'local' = 'النيل' and a->'card'->>'phone' = '+20 2 1' and a->'card'->>'org_type' = 'MFG')
from public.fn_org_admin_save(t.id('NILE'), 'card', '{"name": "Nile Foods SAE", "local": "النيل", "phone": "+20 2 1", "org_type": "MFG"}') a;
select t.ok('edit organizations', 'one of the directory: country, group, kind', a->'card'->>'country' = 'TR' and a->'card'->>'parent_id' = t.id('NILE')::text and a->'card'->>'kind' = 'GROUP')
from eo, public.fn_org_admin_save(dir, 'card', jsonb_build_object('name', 'Directory Mills', 'country', 'TR', 'kind', 'GROUP', 'parent_id', t.id('NILE'))) a;
select t.refused('edit organizations', 'a name is needed', t.part(dir, 'card', '{"name": " "}'), 'Name is required') from eo;
select t.refused('edit organizations', 'and a country that exists', t.part(dir, 'card', '{"name": "A", "country": "QQ"}'), 'Unknown country') from eo;

select public.fn_org_admin_save(dir, 'identifiers', '{"scheme": "TAX", "value": "777-888-999"}') from eo;
select t.ok('edit organizations', 'a number is added and corrected', jsonb_array_length(b->'identifiers') = 1 and b->'identifiers'->0->>'value' = '777-888-990')
from eo, public.fn_org_admin_get(dir) a, public.fn_org_admin_save(dir, 'identifiers', jsonb_build_object('id', a->'identifiers'->0->>'id', 'scheme', 'TAX', 'value', '777-888-990')) b;
select t.ok('edit organizations', 'and found by it', exists (select 1 from public.fn_org_admin_find('777888990') f, eo where f.id = eo.dir));
select t.refused('edit organizations', 'the same number twice', t.part(dir, 'identifiers', '{"scheme": "TAX", "value": "777888990"}'), 'already has this number') from eo;
select t.refused('edit organizations', 'the tax ID of another organization', t.part(t.id('NILE'), 'identifiers', '{"scheme": "TAX", "value": "777888990", "country": "TR"}'), 'already exists');
select public.fn_org_admin_save(dir, 'identifiers', '{"scheme": "COMM_REG", "value": "CR 55"}') from eo;
select t.refused('edit organizations', 'the commercial register of another organization', t.part(t.id('NILE'), 'identifiers', '{"scheme": "COMM_REG", "value": "CR-55"}'), 'Another organization already has this number');
select public.fn_org_admin_delete(dir, 'identifiers', (i->>'id')::uuid) from eo, jsonb_array_elements(public.fn_org_admin_get(dir)->'identifiers') i where i->>'scheme' = 'COMM_REG';
select t.refused('edit organizations', 'an empty number', t.part(dir, 'identifiers', '{"scheme": "TAX", "value": "-"}'), 'The number is required') from eo;

select public.fn_org_admin_save(dir, 'sites', '{"name": "Main office", "site_type": "HQ", "country": "TR", "place": "UNL:TRZZP", "city": "Anywhere", "address": "Street 1", "phone": "1", "is_hq": true}') from eo;
select t.ok('edit organizations', 'an address is added', a->'sites'->0->>'city' = 'Anywhere' and a->'sites'->0->>'address' = 'Street 1' and (a->'sites'->0->>'is_hq')::boolean) from eo, public.fn_org_admin_get(dir) a;
select public.fn_org_admin_save(dir, 'contacts', jsonb_build_object('name', 'Mona', 'email', 'mona@example.com', 'is_main', true, 'site_id', public.fn_org_admin_get(dir)->'sites'->0->>'id')) from eo;
select t.ok('edit organizations', 'a contact of its own is added', a->'contacts'->0->>'email' = 'mona@example.com' and a->'contacts'->0->>'kept_by' is null) from eo, public.fn_org_admin_get(dir) a;
select t.ok('edit organizations', 'the address goes, the contact stays', b->'sites' = '[]' and b->'contacts'->0->>'site_id' is null)
from eo, public.fn_org_admin_get(dir) a, public.fn_org_admin_delete(dir, 'sites', (a->'sites'->0->>'id')::uuid) b;
select t.refused('edit organizations', 'nothing of another organization is deleted', format('select public.fn_org_admin_delete(%L, ''contacts'', %L)', t.id('NILE'), a->'contacts'->0->>'id'), 'Not found') from eo, public.fn_org_admin_get(dir) a;
select t.ok('edit organizations', 'the contact and the number are deleted', c->'contacts' = '[]' and c->'identifiers' = '[]')
from eo, public.fn_org_admin_get(dir) a, public.fn_org_admin_delete(dir, 'contacts', (a->'contacts'->0->>'id')::uuid) b,
  public.fn_org_admin_delete(dir, 'identifiers', (b->'identifiers'->0->>'id')::uuid) c;
select public.fn_org_admin_save(t.id('NILE'), 'card', '{"name": "Nile Foods"}');
select set_config('request.jwt.claims', '{}', false), set_config('request.jwt.claim.sub', '', false), set_config('byk.ctx', '', false);
