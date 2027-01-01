-- How goods, bills of material, external organizations and locations come in: by hand, from a file, or both, as each organization chose.
set client_min_messages = warning;
reset role;
set session_replication_role = replica;
insert into public.mdx_tables (code, title, grp, kind, scope, cols, key_cols, access)
select 'LOC', 'LOCATIONS', 'Sites', 'Master', 'company', '[{"n": "LOC_CODE", "t": "text"}, {"n": "LOC_NAME", "t": "text"}]', '{LOC_CODE}', '{"lm": "O", "int": "R", "ext": "O"}'
 where not exists (select 1 from public.mdx_tables where code = 'LOC');
reset session_replication_role;
select md.rebuild_view();
insert into public.organization_columns (tenant_id, target, col_key, label, col_type) values (t.id('NILE'), 'ITM', 'X_A', 'A', 'number'), (t.id('NILE'), 'ITM', 'X_B', 'B', 'number');
select t.as_person('manager');
create function t.entry(kind text, mode text) returns void language sql as $$ select public.fn_data_entry_save(kind, mode) $$;
create function t.items(rows jsonb) returns jsonb language sql as $$ select public.fn_items_import(t.id('NILE'), rows) $$;
create function t.boms(rows jsonb, approve boolean default false) returns jsonb language sql as $$ select public.fn_recipes_import(t.id('NILE'), rows, approve) $$;
create function t.exts(rows jsonb) returns jsonb language sql as $$ select public.fn_external_organizations_import(t.id('NILE'), rows) $$;
create function t.locs(rows jsonb) returns jsonb language sql as $$ select public.fn_locations_import(t.id('NILE'), rows) $$;
create function t.item(code text) returns jsonb language sql security definer as $$
  select to_jsonb(i) from goods_services.goods_services i where organization_uid = t.org('NILE') and item_code = code $$;
create function t.versions(code text) returns text language sql security definer as $$
  select string_agg(format('%s %s %s lines', version, status, (select count(*) from goods_services.recipe_line l where l.organization_uid = r.organization_uid and l.recipe_id = r.recipe_id)), ', ' order by version)
    from goods_services.recipe r where organization_uid = t.org('NILE') and item_code = code $$;
create function t.gate() returns jsonb language sql as $$ select r.data from public.mdx_rows r join public.mdx_tables m on m.id = r.table_id where m.code = 'LOC' and r.tenant_id = t.id('NILE') and r.row_key = 'GATE-1' $$;
create function t.by_hand() returns text language sql stable as $$
  select format('select public.mdx_upsert_row(%L)', jsonb_build_object('table_id', id, 'tenant_id', t.id('NILE'), 'row_key', 'HAND', 'data', '{"LOC_CODE": "HAND", "LOC_NAME": "Hand"}'::jsonb)) from public.mdx_tables where code = 'LOC' $$;

-- the choice
select t.ok('entry settings', 'nothing chosen is both', public.fn_order_entry_get() @> '{"item_mode": "BOTH", "bom_mode": "BOTH", "ext_mode": "BOTH", "loc_mode": "BOTH"}');
select t.ok('entry settings', 'one choice leaves the others', public.fn_data_entry_save('ITM', 'SOURCE') @> '{"item_mode": "SOURCE", "bom_mode": "BOTH", "ext_mode": "BOTH", "loc_mode": "BOTH", "po_mode": "BOTH"}');
select t.ok('entry settings', 'the choice for orders leaves these', public.fn_order_entry_save('BOTH', 'BOTH') @> '{"item_mode": "SOURCE"}');
select t.refused('entry settings', 'a way that does not exist', $$select public.fn_data_entry_save('ITM', 'NONE')$$, 'Choose manual entry');
select t.refused('entry settings', 'a kind that does not exist', $$select public.fn_data_entry_save('XXX', 'BOTH')$$, 'Unknown setting');
select t.refused('entry settings', 'for another organization', format('select public.fn_data_entry_save(''ITM'', ''BOTH'', %L)', t.id('DELTA')), 'Only the Logistics Manager');

-- goods & services
select t.refused('entry settings', 'a good by hand when they come from a file', format('select public.fn_item_save(%L, %L, true)', t.id('NILE'), '{"item_code": "E-1", "description": "By hand"}'), 'read from a source only');
select t.refused('entry settings', 'nor from an order line', format('select public.fn_order_item_create(''PO'', %L, %L)', t.id('NILE'), '{"item_code": "E-1", "description": "By hand"}'), 'read from a source only');
select t.ok('entry settings', 'a file adds goods, and says which rows are wrong', x = '[{"code": "E-1", "done": "ADDED"}, {"code": "E-2", "error": "Description is required"}, {"code": "E-3", "error": "Type NOPE is not one of your goods & services types"}, {"code": "E-4", "error": "Unit NOPE is not in the list of units"}, {"code": "E-5", "done": "ADDED"}]', x::text)
  from t.items('[{"item_code": "e-1", "description": "Flour", "barcode": "B1", "base_uom": "KG", "is_manufacturable": true, "attrs": {"X_A": 1}}, {"item_code": "E-2"},
    {"item_code": "E-3", "description": "x", "type_code": "NOPE"}, {"item_code": "E-4", "description": "x", "base_uom": "NOPE"}, {"item_code": "E-5", "description": "Bag"}]') x;
select t.ok('entry settings', 'a second file changes only what it names', t.items('[{"item_code": "E-1", "hs_code": "1101.00", "attrs": {"X_B": 2}}]') = '[{"code": "E-1", "done": "UPDATED"}]'
  and t.item('E-1') @> '{"description": "Flour", "barcode": "B1", "hs_code": "110100", "status": "ACTIVE", "attrs": {"X_A": 1, "X_B": 2}}', t.item('E-1')::text);
select t.ok('entry settings', 'the unit of a good in use stays', t.items('[{"item_code": "E-1", "base_uom": "PCS"}]') -> 0 ->> 'error' like 'The type and unit%');
select t.entry('ITM', 'MANUAL');
select t.refused('entry settings', 'a file when goods are entered by hand', $$select t.items('[]')$$, 'by hand only');
select public.fn_item_save(t.id('NILE'), '{"item_code": "E-6", "description": "By hand"}', true);
select t.refused('entry settings', 'a hand that says it is a file', format('select public.fn_item_save(%L, %L, true)', t.id('NILE'), '{"item_code": "E-7", "description": "x", "via": "source"}'), 'by hand only');
select t.entry('ITM', 'BOTH');
select t.refused('entry settings', 'too many rows at once', $$select t.items((select jsonb_agg('{}'::jsonb) from generate_series(1, 201)))$$, 'up to 200');

-- bills of material
select t.entry('BOM', 'SOURCE');
select t.refused('entry settings', 'a bill of material by hand', format('select public.fn_recipe_save(%L, %L)', t.id('NILE'), '{"item_code": "E-1", "lines": [{"component_code": "E-5", "qty": 1}]}'), 'read from a source only');
select t.ok('entry settings', 'a file makes drafts', t.boms('[{"item_code": "e-1", "lines": [{"component_code": "E-5", "qty": 1}]}, {"item_code": "E-5", "lines": [{"component_code": "E-1", "qty": 1}]}]') -> 0 = '{"code": "E-1", "done": "DRAFT", "version": 1}'
  and t.versions('E-1') = '1 DRAFT 1 lines' and t.versions('E-5') is null, t.versions('E-1'));
select t.ok('entry settings', 'the next file takes the place of the draft, and approves it when asked', t.boms('[{"item_code": "E-1", "lines": [{"component_code": "E-5", "qty": 1}, {"component_code": "E-6", "qty": 2}]}]', true) = '[{"code": "E-1", "done": "APPROVED", "version": 1}]'
  and t.versions('E-1') = '1 APPROVED 2 lines', t.versions('E-1'));
select t.ok('entry settings', 'what cannot be approved leaves nothing', t.boms('[{"item_code": "E-1", "lines": [{"component_code": "E-5", "qty": 1}]}]', true) -> 0 ->> 'error' like 'Another approved version%' and t.versions('E-1') = '1 APPROVED 2 lines', t.versions('E-1'));
select t.refused('entry settings', 'a new version by hand', format('select public.fn_recipe_new_version(%L, (select (r ->> ''recipe_id'')::bigint from jsonb_array_elements(public.fn_recipe_list(%L, ''E-1'') -> ''recipes'') r limit 1))', t.id('NILE'), t.id('NILE')), 'read from a source only');
select t.entry('BOM', 'MANUAL');
select t.refused('entry settings', 'a file of bills of material', $$select t.boms('[]')$$, 'by hand only');
select t.entry('BOM', 'BOTH');
select t.refused('entry settings', 'too many bills at once', $$select t.boms((select jsonb_agg('{}'::jsonb) from generate_series(1, 101)))$$, 'up to 100');

-- external organizations
select t.as_person('platform');
reset role;
insert into public.organization_order_settings (organization_id, ext_mode) values (t.id('NILE'), 'SOURCE') on conflict (organization_id) do update set ext_mode = 'SOURCE';
set role authenticated;
select t.refused('entry settings', 'an external organization by hand', format('select public.fn_pv2_save_partner(%L)', jsonb_build_object('tenant_id', t.id('NILE'), 'name', 'Hand', 'country', 'EG', 'area', 'DOMESTIC', 'roles', '["VND"]'::jsonb)), 'read from a source only');
select t.refused('entry settings', 'nor from its form', format('select public.fn_request_stakeholder(''Hand'', ''100000077'', ''EG'', ''VENDOR'', null, null, %L)', t.id('NILE')), 'read from a source only');
create temp table ext as select t.exts('[{"name": "Entry Mill", "country": "EG", "tax": "100-000-055", "roles": ["VND"], "partner_code": "EM-1"}, {"name": "No Tax", "country": "EG", "roles": ["CUS"]}, {"name": "No Role", "country": "EG"}, {"name": "No Country", "roles": ["VND"]}, {"name": "Odd", "country": "EG", "roles": ["ODD"]}]') x;
select t.ok('entry settings', 'a file adds external organizations', x -> 0 = '{"code": "EM-1", "done": "ADDED"}' and x -> 1 ->> 'done' = 'ADDED' and x -> 2 ->> 'error' like 'Choose an external%' and x -> 3 ->> 'error' = 'Country is required' and x -> 4 ->> 'error' like 'Unknown external%', x::text) from ext;
select t.ok('entry settings', 'found again by tax ID, by name and by code, and not doubled', x = '[{"code": "EM-1", "done": "UPDATED"}, {"code": "EM-1", "done": "UPDATED"}]', x::text)
  from t.exts('[{"name": "Entry Mill", "country": "EG", "tax": "100000055", "alias": "Mill", "roles": ["CUS"]}, {"partner_code": "EM-1", "country": "EG"}]') x;
select t.ok('entry settings', 'the one without a tax ID too', t.exts('[{"name": "no tax", "country": "EG"}]') -> 0 ->> 'done' = 'UPDATED');
select t.ok('entry settings', 'a code does not take the tax ID of another', t.exts('[{"partner_code": "EM-1", "country": "EG", "tax": "100000003"}]') -> 0 ->> 'error' like 'Another organization has%');
select t.ok('entry settings', 'its alias and roles are there', exists (select 1 from json_array_elements(public.fn_pv2_list(t.id('NILE'), p_q => 'Entry Mill') -> 'rows') r where r ->> 'partner_code' = 'EM-1' and r::jsonb -> 'roles' @> '["VND", "CUS"]'));
reset role;
update public.organization_order_settings set ext_mode = 'MANUAL' where organization_id = t.id('NILE');
set role authenticated;
select t.refused('entry settings', 'a file of external organizations', $$select t.exts('[]')$$, 'by hand only');
reset role;
update public.organization_order_settings set ext_mode = 'BOTH' where organization_id = t.id('NILE');
set role authenticated;
select t.as_person('purchaser');
select t.refused('entry settings', 'a purchaser uploads no external organizations', $$select t.exts('[]')$$, 'not change them');
select t.refused('entry settings', 'nor goods', $$select t.items('[]')$$, 'not change them');
select t.refused('entry settings', 'nor bills of material', $$select t.boms('[]')$$, 'not change them');

-- locations
select t.as_person('manager');
select t.entry('LOC', 'SOURCE');
create temp table loc as select t.locs('[{"LOC_CODE": "gate-1", "LOC_NAME": "Gate", "CNT_CODE": "EG"}, {"LOC_CODE": "B 1", "LOC_NAME": "x"}, {"LOC_CODE": "C1"}, {"LOC_CODE": "D1", "LOC_NAME": "x", "CNT_CODE": "ZZ"}]') x;
select t.ok('entry settings', 'a file adds locations', x -> 0 = '{"code": "GATE-1", "done": "ADDED"}' and x -> 1 ->> 'error' like 'Location code%' and x -> 2 ->> 'error' = 'Name is required' and x -> 3 ->> 'error' = 'Unknown country ZZ', x::text) from loc;
select t.ok('entry settings', 'a second file changes only what it names', t.locs('[{"LOC_CODE": "GATE-1", "CITY": "Giza"}]') -> 0 ->> 'done' = 'UPDATED' and t.gate() @> '{"LOC_NAME": "Gate", "CITY": "Giza", "ACTIVE": "Y"}', t.gate()::text);
select t.refused('entry settings', 'a location by hand', t.by_hand(), 'read from a source only');
select t.entry('LOC', 'MANUAL');
select t.refused('entry settings', 'a file of locations', $$select t.locs('[]')$$, 'by hand only');
do $$ begin execute t.by_hand(); end $$;
select t.entry('LOC', 'BOTH');
reset role;
