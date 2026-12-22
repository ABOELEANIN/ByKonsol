-- "Organization" names for the tables that still said "company" (owner 22 Dec: "Rename all, delete nothing in use").
-- A rename keeps every row, right, policy, index and foreign key. Views follow by themselves; functions keep their text, so
-- the ones that name a renamed table are re-created with the new name (same logic, owner and rights).
set local lock_timeout = '3s';

do $do$
declare
  names text[][] := array[
    ['core', 'company_partners', 'organization_partners'],
    ['core', 'company_partner_roles', 'organization_partner_roles'],
    ['core', 'v_partner_company', 'v_partner_organization'],
    ['item', 'company_settings', 'organization_settings'],
    ['item', 'company_duty_override', 'organization_duty_override'],
    ['public', 'aim_company_benchmarks', 'aim_organization_benchmarks'],
    ['public', 'company_connections', 'organization_connections'],
    ['public', 'company_doc_settings', 'organization_doc_settings'],
    ['public', 'company_document_types', 'organization_document_types'],
    ['public', 'company_order_settings', 'organization_order_settings'],
    ['public', 'company_party_departments', 'organization_party_departments'],
    ['public', 'company_process_benchmarks', 'organization_process_benchmarks'],
    ['public', 'company_stakeholder_profiles', 'organization_stakeholder_profiles'],
    ['public', 'company_upgrade_requests', 'organization_upgrade_requests'],
    ['public', 'director_companies', 'director_organizations'],
    ['public', 'rpt_company_counts', 'rpt_organization_counts']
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

select public.fn_app_change_note('Organizations', 'The database tables that still had company in their name, such as the partner list, now have organization names. Nothing changes on the screens and no data was lost.');
