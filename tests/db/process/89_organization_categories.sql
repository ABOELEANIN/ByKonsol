-- Each organization type has its categories (docs/adr/0056): an external organization has one or more of those of its type, and the list is filtered by them.
set client_min_messages = warning;
-- the list of the Master Data belongs to the portal organization, which this database does not have
insert into md.pct (tenant_id, row_key, pct_code, pct_name, pct_name_ar, org_type, active) select t.id('NILE'), x.code, x.code, x.name, x.ar, x.type, x.active from (values
  ('VOCC', 'Vessel Operating Carrier', 'ناقل مشغّل للسفن', 'LSP', true), ('NVOC', 'Non-Vessel Operating Carrier', null, 'LSP', true), ('FFWD', 'Freight Forwarder', null, 'LSP', true),
  ('MKTS', 'Make to Stock', null, 'MFG', true), ('MKTO', 'Make to Order', null, 'MFG', true), ('RTLR', 'Retailer', null, 'TRD', true), ('MFR', 'Manufacturer', null, 'MFG', false)) x (code, name, ar, type, active);
create function t.categories_save(k text, codes text) returns text language sql stable security definer as $$ select format('select public.fn_org_category_save(%L, %L)', t.id(k), codes) $$;
create function t.categories(k text) returns text language sql stable as $$ select public.fn_org_category_of(t.id(k)) ->> 'categories' $$;
create function t.with_category(code text) returns int language sql stable as $$ select json_array_length(public.fn_pv2_list(t.id('NILE'), p_category => code, p_limit => 500) -> 'rows') $$;
grant execute on function t.categories_save(text, text), t.categories(text), t.with_category(text) to public;

set role authenticated;
select t.as_person('platform');
select t.keep('rel C-MILL', public.fn_pv2_save_partner(jsonb_build_object('tenant_id', t.id('NILE'), 'name', 'Category Mill', 'country', 'EG', 'area', 'DOMESTIC', 'roles', jsonb_build_array('VND'), 'org_type', 'MFG')));
select t.keep('rel C-NONE', public.fn_pv2_save_partner(jsonb_build_object('tenant_id', t.id('NILE'), 'name', 'Category None', 'country', 'EG', 'area', 'DOMESTIC', 'roles', jsonb_build_array('CUS'))));
select t.as_person('other_manager');
select t.refused('organization categories', 'another organization sets none', t.categories_save('rel T-SEA', '{FFWD}'), 'Not found');
select t.ok('organization categories', 'and sees none', public.fn_org_category_of(t.id('rel T-SEA')) is null);
select t.as_person('purchaser');
select t.refused('organization categories', 'who may only look sets none', t.categories_save('rel T-SEA', '{FFWD}'), 'not change them');
select t.as_person('manager');
select t.ok('organization categories', 'the list: LSP in the order of the owner, nothing that is switched off, in the language of the viewer',
  (select string_agg(c.code, ' ') from public.fn_org_categories('ar') c) = 'MKTO MKTS RTLR FFWD NVOC VOCC' and (select name from public.fn_org_categories('ar') where code = 'VOCC') like 'ناقل%' and (select name from public.fn_org_categories('ar') where code = 'FFWD') = 'Freight Forwarder');
select t.ok('organization categories', 'a service provider chooses from LSP, whatever its type', public.fn_org_category_of(t.id('rel T-SEA')) @> '{"may": true, "types": ["LSP"], "categories": []}');
select t.ok('organization categories', 'without a type there is nothing to choose', public.fn_org_category_of(t.id('rel C-NONE')) -> 'types' = '[]');
select t.refused('organization categories', 'a category of another type', t.categories_save('rel C-MILL', '{RTLR}'), 'of its organization type');
select t.refused('organization categories', 'one that is switched off', t.categories_save('rel C-MILL', '{MFR}'), 'of its organization type');
do $$ begin perform t.do(t.categories_save('rel C-MILL', '{MKTS,MKTO}')); perform t.do(t.categories_save('rel T-SEA', '{FFWD,VOCC,VOCC}')); perform t.do(t.categories_save('rel T-SEA', '{NVOC,VOCC}')); end $$;
select t.ok('organization categories', 'one or more are kept', t.categories('rel T-SEA') = '["NVOC", "VOCC"]' and t.categories('rel C-MILL') = '["MKTO", "MKTS"]');
select t.ok('organization categories', 'the list filters by one, and says all', t.with_category('VOCC') = 1 and t.with_category('FFWD') = 0
  and (select r -> 'categories' = '["NVOC", "VOCC"]' from jsonb_array_elements(public.fn_pv2_list(t.id('NILE'), p_category => 'VOCC')::jsonb -> 'rows') r));
select t.ok('organization categories', 'the numbers beside the filter', (select x ->> 'VOCC' = '1' and x ->> 'MKTO' = '1' and (x ->> 'NONE')::int = t.with_category('NONE') from (select public.fn_pv2_counts(t.id('NILE')) -> 'categories' as x) y));
select t.ok('organization categories', 'the countries count only the chosen category', (select sum((c ->> 'n')::int) from json_array_elements(public.fn_pv2_counts(t.id('NILE'), p_category => 'VOCC') -> 'countries') c) = 1);
select t.as_person('platform');
select public.fn_pv2_save_partner(jsonb_build_object('tenant_id', t.id('NILE'), 'rel_id', t.id('rel C-MILL'), 'org_type', 'TRD'));
select t.as_person('manager');
select t.ok('organization categories', 'another type: its old categories go, those of others stay', t.categories('rel C-MILL') = '[]' and t.categories('rel T-SEA') = '["NVOC", "VOCC"]');
reset role;
