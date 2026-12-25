-- The data API of the live database refuses an UPDATE or DELETE without WHERE (extension safeupdate), also inside a function.
-- This database does not have that extension, so the texts of the functions are read instead.
create function t.without_where() returns text language sql as $f$
  select string_agg(distinct p.oid::regprocedure::text, ', ')
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace,
    regexp_split_to_table(regexp_replace(p.prosrc, '--[^\n]*', '', 'g'), ';') statement
  where n.nspname in ('public', 'core', 'ops', 'cst', 'intel', 'goods_services', 'md') and p.prokind in ('f', 'p')
    and statement ~* '\m(update\s+[a-z_."]+(\s+(as\s+)?[a-z_]+)?\s+set|delete\s+from)\M' and statement !~* '\mwhere\M' and statement !~* 'on conflict'
$f$;
select t.ok('access', 'no function changes a whole table without saying so: ' || coalesce(t.without_where(), 'none'), t.without_where() is null);
insert into public.ui_table_layouts (user_id, table_key, pref) values (t.id('manager'), 'whole table', '{"hidden":["a"]}'), (t.id('manager'), '_appearance', '{"theme":"daylight"}'),
  (t.id('manager'), 'view:claims', '{"views":[]}');
set session_replication_role = replica;
update public.users set portal_role = 'super_admin' where id = t.id('platform');
set session_replication_role = origin;
set role authenticated;
select t.as_person('manager');
select t.refused('access', 'a Logistics Manager does not reset the table layouts of everybody', 'select public.fn_layouts_reset_all()', 'Only the Portal Super Admin');
select t.as_person('platform');
select t.ok('access', 'a Portal Super Admin resets the table layouts of everybody', public.fn_layouts_reset_all() >= 1);
reset role;
select t.ok('access', 'and none is left, but the theme and the saved views of each person', (select array_agg(table_key order by table_key collate "C") from public.ui_table_layouts) = '{_appearance,view:claims}');
set session_replication_role = replica;
update public.users set portal_role = 'portal_admin' where id = t.id('platform');
set session_replication_role = origin;
