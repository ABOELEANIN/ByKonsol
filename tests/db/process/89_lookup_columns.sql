-- A column of an organization that takes its values from a list: only the ten lists, and never a record of another organization.
set client_min_messages = warning;
reset role;
set session_replication_role = replica;
insert into public.mdx_tables (code, title, grp, kind, scope, cols, key_cols, access)
select 'CUR', 'CURRENCY', 'Finance', 'Lookup', 'portal', '[{"n": "CUR_CODE", "t": "text"}, {"n": "CUR_NAME", "t": "text"}]', '{CUR_CODE}', '{"lm": "R", "int": "R", "ext": "R"}'
 where not exists (select 1 from public.mdx_tables where code = 'CUR');
reset session_replication_role;
select md.rebuild_view();
create function t.look(k text, q text default null, key text default null) returns text language sql stable as $$
  select coalesce(string_agg(row_key, ',' order by row_key), '') from public.fn_column_lookup(t.id(k), q, key, 100) $$;
create function t.column_of(who text, name text, source text) returns void language plpgsql as $$
begin
  perform t.as_person(who);
  perform t.keep(who || '_' || source, public.fn_table_column_save('PO', name, 'lookup', jsonb_build_object('table', source, 'more', 'x')));
end $$;
create function t.docks(rows jsonb) returns jsonb language sql as $$ select public.fn_locations_import(t.id('NILE'), rows) $$;
create function t.dock(k text) returns text language sql as $$
  select r.data ->> 'X_MAIN_GOOD' from public.mdx_rows r join public.mdx_tables m on m.id = r.table_id where m.code = 'LOC' and r.tenant_id = t.id('NILE') and r.row_key = k $$;
create function t.book(rows jsonb) returns integer language sql as $$
  select public.mdx_import((select to_jsonb(m) from public.mdx_tables m where code = 'LOC' and tenant_id is null), rows, t.id('NILE')) $$;
-- both organizations have a location and a good, under names that say whose they are
select t.as_person('platform');
insert into md.loc (row_key, loc_code, loc_name, tenant_id, active) select k || '-DOCK', k || '-DOCK', 'Dock of ' || k, t.id(k), true from unnest(array['NILE', 'OTHER']) k;
select t.as_person('manager');
select public.fn_data_entry_save('ITM', 'BOTH');
select public.fn_item_save(t.id('NILE'), '{"item_code": "NILE-LOOK", "description": "Good of Nile"}', true);
select t.as_person('other_manager');
select public.fn_item_save(t.id('OTHER'), '{"item_code": "OTHER-LOOK", "description": "Good of Other"}', true);

set role authenticated;
select t.column_of('manager', 'Look ' || s, s) from unnest(array['CUR', 'LOC', 'ITM', 'VND', 'CUS']) s;
select t.column_of('other_manager', 'Look ' || s, s) from unnest(array['CUR', 'LOC', 'ITM', 'VND', 'CUS']) s;
select t.as_person('manager');
select t.ok('lookup columns', 'exactly the ten lists the owner approved', (select string_agg(code, ',' order by code) from public.fn_column_sources()) = 'CNT,CUR,CUS,HSC,ITM,LOC,MOT,UNL,UOM,VND');
select t.ok('lookup columns', 'only the list is kept with the column', (select options = '{"table": "LOC"}' from public.organization_columns where id = t.id('manager_LOC')));
select t.refused('lookup columns', 'no column without a list', $$select public.fn_table_column_save('PO', 'Bad', 'lookup')$$, 'Choose the list');
select t.refused('lookup columns', 'not from ' || s, format('select public.fn_table_column_save(''PO'', ''Bad'', ''lookup'', %L)', jsonb_build_object('table', s)), 'Choose the list')
  from unnest(array['core.organizations', 'public.users', 'PRT', 'LSP', 'RTL', 'SET', 'public.purchase_orders', '']) s;

select t.ok('lookup columns', 'a shared list', t.look('manager_CUR') like '%EGP%USD%', t.look('manager_CUR'));
select t.ok('lookup columns', 'own locations, and none of another organization', t.look('manager_LOC') like '%NILE-DOCK%' and t.look('manager_LOC') not like '%OTHER%', t.look('manager_LOC'));
select t.ok('lookup columns', 'own goods, and none of another organization', t.look('manager_ITM') like '%NILE-LOOK%' and t.look('manager_ITM') not like '%OTHER%', t.look('manager_ITM'));
select t.ok('lookup columns', 'one row by its saved value', t.look('manager_ITM', null, 'NILE-LOOK') = 'NILE-LOOK');
select t.ok('lookup columns', 'found by its name', t.look('manager_ITM', 'good of nile') = 'NILE-LOOK' and t.look('manager_LOC', 'dock of nile') = 'NILE-DOCK');
-- one organization tries to read another
select t.ok('lookup columns', 'searching or naming a record of another organization finds nothing', t.look('manager_' || s, 'OTHER') || t.look('manager_' || s, null, 'OTHER-LOOK') || t.look('manager_' || s, null, 'OTHER-DOCK') = '')
  from unnest(array['LOC', 'ITM', 'VND', 'CUS']) s;
select t.ok('lookup columns', 'the column of another organization answers nothing: ' || s, t.look('other_manager_' || s) = '' and not exists (select 1 from public.fn_column_lookup_own(t.id('other_manager_' || s), null, null, 100)))
  from unnest(array['CUR', 'LOC', 'ITM', 'VND', 'CUS']) s;
-- a column written around the function, straight into the table, does not open another table or another organization
insert into public.organization_columns (tenant_id, target, col_key, label, col_type, options) values
  (t.id('NILE'), 'PO', 'X_SLY_ORG', 'Sly', 'lookup', '{"table": "core.organizations"}'), (t.id('NILE'), 'PO', 'X_SLY_USERS', 'Sly', 'lookup', '{"table": "public.users"}');
select t.ok('lookup columns', 'a list that is not approved answers nothing', not exists (select 1 from public.organization_columns c, lateral public.fn_column_lookup(c.id) where c.col_key like 'X\_SLY%'));
select t.refused('lookup columns', 'no column for another organization', format($$insert into public.organization_columns (tenant_id, target, col_key, label, col_type, options)
  values (%L, 'PO', 'X_SLY', 'Sly', 'lookup', '{"table": "ITM"}')$$, t.id('OTHER')), 'row-level security');
-- a portal admin sees every organization, but a column still offers only the records of its own
select t.as_person('platform');
select t.ok('lookup columns', 'a portal admin gets the records of the organization of the column', t.look('manager_ITM') like '%NILE-LOOK%' and t.look('manager_ITM') not like '%OTHER%'
  and t.look('other_manager_LOC') like '%OTHER-DOCK%' and t.look('other_manager_LOC') not like '%NILE%', t.look('manager_ITM') || ' / ' || t.look('other_manager_LOC'));
-- a removed column answers no more
select t.as_person('manager');
select public.fn_table_column_remove(t.id('manager_CUR'));
select t.ok('lookup columns', 'a removed column answers nothing', t.look('manager_CUR') = '');
-- goods keep a looked-up value like a text
select t.keep('good_column', public.fn_table_column_save('ITM', 'Dock', 'lookup', '{"table": "LOC"}'));
select public.fn_item_save(t.id('NILE'), '{"item_code": "NILE-LOOK", "description": "Good of Nile", "attrs": {"X_DOCK": "NILE-DOCK"}}', false);
select t.ok('lookup columns', 'a good keeps the value', (select attrs ->> 'X_DOCK' from goods_services.goods_services where item_code = 'NILE-LOOK') = 'NILE-DOCK');
select t.ok('lookup columns', 'the page of goods knows which column to ask', public.fn_item_meta(t.id('NILE')) -> 'columns' @> jsonb_build_array(jsonb_build_object('id', t.id('good_column'), 'type', 'lookup')));
-- an uploaded file: the value must be in the list, and what belongs to another organization is answered like a value that does not exist
select t.ok('lookup columns', 'a file of goods: only the row with a wrong value stays out, and small letters are put right',
  x -> 0 ->> 'done' = 'ADDED' and x -> 1 ->> 'error' = 'Column Dock: NO-DOCK is not in the list of this column. Write a code from the list.' and x -> 3 ->> 'done' = 'UPDATED' and x -> 4 ->> 'done' = 'ADDED'
  and x -> 2 ->> 'error' = replace(x -> 1 ->> 'error', 'NO-DOCK', 'OTHER-DOCK'), x::text)
  from public.fn_items_import(t.id('NILE'), '[{"item_code": "UP-A", "description": "a", "attrs": {"X_DOCK": "nile-dock"}}, {"item_code": "UP-B", "description": "b", "attrs": {"X_DOCK": "NO-DOCK"}},
    {"item_code": "UP-C", "description": "c", "attrs": {"X_DOCK": "OTHER-DOCK"}}, {"item_code": "NILE-LOOK", "attrs": {"X_DOCK": "NILE-DOCK"}}, {"item_code": "UP-D", "description": "d"}]') x;
select t.ok('lookup columns', 'what the file saved', (select string_agg(item_code || ':' || coalesce(attrs ->> 'X_DOCK', '-'), ',' order by item_code) from goods_services.goods_services where item_code like 'UP-_') = 'UP-A:NILE-DOCK,UP-D:-');
select t.keep('dock_column', public.fn_table_column_save('LOC', 'Main good', 'lookup', '{"table": "ITM"}'));
select t.ok('lookup columns', 'a file of locations', x -> 0 ->> 'done' = 'ADDED' and x -> 1 ->> 'error' like 'Column Main good: OTHER-LOOK is not in the list%' and t.dock('UP-1') = 'NILE-LOOK' and t.dock('UP-2') is null, x::text)
  from t.docks('[{"LOC_CODE": "UP-1", "LOC_NAME": "One", "X_MAIN_GOOD": "Nile-Look"}, {"LOC_CODE": "UP-2", "LOC_NAME": "Two", "X_MAIN_GOOD": "OTHER-LOOK"}]') x;
-- a value that left the list stays on its record, and does not come to another one
reset role;
update md.loc set extra = extra || '{"X_MAIN_GOOD": "GONE"}' where loc_code = 'UP-1' and tenant_id = t.id('NILE');
set role authenticated;
select t.ok('lookup columns', 'a value the record has already is no obstacle', t.dock('UP-1') = 'GONE' and x -> 0 ->> 'done' = 'UPDATED' and x -> 1 ->> 'error' like '%GONE is not in the list%', x::text)
  from t.docks('[{"LOC_CODE": "UP-1", "LOC_NAME": "One again", "X_MAIN_GOOD": "GONE"}, {"LOC_CODE": "UP-3", "LOC_NAME": "Three", "X_MAIN_GOOD": "GONE"}]') x;
-- the workbook of Master Data, which a Portal Super Admin imports for an organization
select t.as_person('two_factor_super');
select t.refused('lookup columns', 'a workbook with a good of another organization', $$select t.book('[{"k": "WB-1", "d": {"LOC_CODE": "WB-1", "LOC_NAME": "One", "X_MAIN_GOOD": "NILE-LOOK"}},
  {"k": "WB-2", "d": {"LOC_CODE": "WB-2", "LOC_NAME": "Two", "X_MAIN_GOOD": "OTHER-LOOK"}}, {"k": "WB-3", "d": {"LOC_CODE": "WB-3", "LOC_NAME": "Three", "X_MAIN_GOOD": "NOPE"}}]')$$,
  'Row WB-2, column Main good: OTHER-LOOK is not in the list of this column. Values that are not in a list: 2.');
select t.ok('lookup columns', 'a workbook with codes of the list, and with what a record has already', t.book('[{"k": "WB-1", "d": {"LOC_CODE": "WB-1", "LOC_NAME": "One", "X_MAIN_GOOD": "nile-look"}},
  {"k": "UP-1", "d": {"LOC_CODE": "UP-1", "LOC_NAME": "One", "X_MAIN_GOOD": "GONE"}}, {"k": "WB-4", "d": {"LOC_CODE": "WB-4", "LOC_NAME": "Four"}}]') = 3);
select t.ok('lookup columns', 'what the workbook saved', t.dock('WB-1') = 'NILE-LOOK' and t.dock('UP-1') = 'GONE' and t.dock('WB-4') is null, concat_ws(',', t.dock('WB-1'), t.dock('UP-1')));
select t.as_person('other_manager');
select t.ok('lookup columns', 'nor when its columns and codes are named: ' || s, not exists (select 1 from public.fn_column_codes(t.id('manager_' || s), array['NILE-DOCK', 'NILE-LOOK', 'EGP', 'USD'])))
  from unnest(array['LOC', 'ITM', 'VND', 'CUS']) s;
select t.ok('lookup columns', 'its own column does not know them either', not exists (select 1 from public.fn_column_codes(t.id('other_manager_LOC'), array['NILE-DOCK']))
  and (select string_agg(row_key, ',') from public.fn_column_codes(t.id('other_manager_LOC'), array['NILE-DOCK', 'OTHER-DOCK'])) = 'OTHER-DOCK');
select t.ok('lookup columns', 'the lists of another organization answer nothing to a file', public.fn_lookup_codes(t.id('NILE'), 'LOC', '[{"X_MAIN_GOOD": "NILE-LOOK"}]') = '{}');
reset role;
select t.ok('lookup columns', 'visitors cannot ask with a file', not has_function_privilege('anon', 'public.fn_lookup_codes(uuid,text,jsonb)', 'execute') and not has_function_privilege('anon', 'public.fn_column_codes(uuid,text[])', 'execute') and not has_function_privilege('anon', 'public.fn_lookup_fit(jsonb,jsonb,jsonb)', 'execute'));
select t.ok('lookup columns', 'visitors have no right to it', not has_function_privilege('anon', 'public.fn_column_lookup(uuid,text,text,integer)', 'execute')
  and not has_function_privilege('anon', 'public.fn_column_lookup_own(uuid,text,text,integer)', 'execute'));
select t.as_person('platform');
