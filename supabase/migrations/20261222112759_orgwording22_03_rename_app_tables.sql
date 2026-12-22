-- The last four tables that still said "company"; the app that reads the new names is deployed at the same moment (owner 22 Dec: "Rename all, delete nothing in use").
-- A rename keeps every row, right, policy, index and foreign key. Views follow by themselves; functions keep their text, so
-- the ones that name a renamed table are re-created with the new name (same logic, owner and rights).
set local lock_timeout = '3s';

do $do$
declare
  names text[][] := array[
    ['public', 'company_columns', 'organization_columns'],
    ['public', 'company_mailboxes', 'organization_mailboxes'],
    ['public', 'company_module_settings', 'organization_module_settings'],
    ['public', 'company_signups', 'organization_signups']
  ];
  fn record;
  def text;
  i int;
begin
  for i in 1 .. array_length(names, 1) loop
    execute format('alter table %I.%I rename to %I', names[i][1], names[i][2], names[i][3]); -- also renames a view
  end loop;
  -- a function may use another one that is re-created later in this loop
  perform set_config('check_function_bodies', 'off', true);
  for fn in
    select p.oid
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    join pg_catalog.pg_language l on l.oid = p.prolang
    where n.nspname not in ('pg_catalog', 'information_schema', 'extensions') and p.prokind in ('f', 'p')
      and l.lanname in ('plpgsql', 'sql') and p.prosrc ~ 'compan(y|ies)'
  loop
    def := pg_catalog.pg_get_functiondef(fn.oid);
    for i in 1 .. array_length(names, 1) loop
      def := regexp_replace(def, '\m' || names[i][2] || '\M', names[i][3], 'g');
    end loop;
    if def is distinct from pg_catalog.pg_get_functiondef(fn.oid) then
      execute def;
    end if;
  end loop;
  -- Master Data keeps the query of its views as text
  for i in 1 .. array_length(names, 1) loop
    update public.mdx_tables set core_sql = regexp_replace(core_sql, '\m' || names[i][2] || '\M', names[i][3], 'g')
    where core_sql ~ ('\m' || names[i][2] || '\M');
  end loop;
end $do$;

select public.fn_app_change_note('Organizations', 'The last four database tables with company in their name (own columns, mailboxes, module switches, registrations) now have organization names. Nothing changes on the screens and no data was lost.');
