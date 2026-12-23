-- A form field can pick from every business table, with the rights of the person who picks.
set client_min_messages = warning;
select t.as_person('manager');
set role authenticated;
select t.ok('table lookups', 'orders, shipments, invoices, users and organizations are offered',
  (select count(*) from public.fn_app_tables() where code in ('public.purchase_orders', 'public.shipments', 'ops.commercial_invoice', 'public.users', 'core.organizations', 'goods_services.lot')) = 6);
select t.ok('table lookups', 'the machinery of the app is not', not exists (select 1 from public.fn_app_tables()
  where code ~ '(session|mailbox|credential|audit|_log|permission|role_grants|invite|secret|whatsapp|workflow|cache)'));
select t.ok('table lookups', 'every offered table has a title, a group and a column to save', not exists (select 1 from public.fn_app_tables()
  where grp = 'Other tables' or key_cols[1] is null or not cols @> jsonb_build_array(jsonb_build_object('n', key_cols[1]))),
  (select string_agg(code, ', ') from public.fn_app_tables() where grp = 'Other tables'));
select t.ok('table lookups', 'every one of them can be searched', (select bool_and(n >= 0) from (select (select count(*) from public.fn_app_table_rows(a.code, a.key_cols[1], a.show_cols, 'a')) n from public.fn_app_tables() a) x));
select t.ok('table lookups', 'no names of columns with secrets', not exists (select 1 from public.fn_app_tables() a, jsonb_array_elements(a.cols) c where c ->> 'n' ~ '(password|secret|token)'));
select t.ok('table lookups', 'a manager picks from the orders of their own organization', (select count(*) > 0 and bool_and(data ->> 'tenant_id' = t.id('NILE')::text) from public.fn_app_table_rows('public.purchase_orders', 'order_no', p_limit => 100)));
select t.ok('table lookups', 'one row by the saved value', (select count(*) >= 1 and bool_and(data ->> 'order_no' = o.order_no) from (select order_no from public.purchase_orders limit 1) o,
  lateral public.fn_app_table_rows('public.purchase_orders', 'order_no', p_key => o.order_no)));
select t.ok('table lookups', 'only rows that match another field', (select count(*) > 0 and bool_and(data ->> 'order_id' = o.order_id::text) from (select order_id from public.purchase_order_lines limit 1) o,
  lateral public.fn_app_table_rows('public.purchase_order_lines', 'id', p_filter_col => 'order_id', p_filter_val => o.order_id::text)));
select t.ok('table lookups', 'nothing from a table that is not offered', not exists (select 1 from public.fn_app_table_rows('public.audit_log', 'id'))
  and not exists (select 1 from public.fn_app_table_rows('pg_catalog.pg_class', 'relname')) and not exists (select 1 from public.fn_app_table_rows(null, 'id')));
select t.ok('table lookups', 'nor by a column that does not exist', not exists (select 1 from public.fn_app_table_rows('public.purchase_orders', 'id; select 1'))
  and not exists (select 1 from public.fn_app_table_rows('public.purchase_orders', 'id', p_filter_col => 'x''y', p_filter_val => '1')));
reset role;
select t.ok('table lookups', 'visitors have no right to either function', not has_function_privilege('anon', 'public.fn_app_tables(text)', 'execute')
  and not has_function_privilege('anon', 'public.fn_app_table_rows(text,text,text[],text,text,text,text,integer)', 'execute'));
select t.as_person('platform');
