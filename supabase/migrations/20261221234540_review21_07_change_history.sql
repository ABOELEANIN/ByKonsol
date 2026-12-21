-- Change history on every table that people or partners fill in, not only on orders, items, shipments and customs.
-- Passport numbers, national ids and one-time codes are never copied into the history: it only says that they changed.
-- Very long values (a logo, a stamp) are kept as their size and fingerprint.
set local lock_timeout = '3s';

create function audit.fn_clean(p jsonb) returns jsonb language sql immutable set search_path = pg_catalog, pg_temp as $$
  select case
    when p is null or not (p ?| array['passport_number', 'national_id', 'code_hash'] or pg_column_size(p) > 8000) then p
    else (select jsonb_object_agg(key, case
        when jsonb_typeof(value) = 'null' then value
        when key in ('passport_number', 'national_id', 'code_hash') then '"(hidden)"'::jsonb
        when length(value::text) > 8000 then to_jsonb(format('(%s characters, md5 %s)', length(value::text), md5(value::text)))
        else value end)
      from jsonb_each(p)) end $$;
comment on function audit.fn_clean(jsonb) is 'What the change history may hold of a row: id numbers hidden, very long values as size and fingerprint';
revoke all on function audit.fn_clean(jsonb) from public, anon, authenticated;

create or replace function audit.fn_log() returns trigger language plpgsql security definer set search_path to 'audit', 'public', 'pg_temp' as $$
declare
  pk text[];  o jsonb;  n jsonb;  k text;  d_old jsonb := '{}';  d_new jsonb := '{}';  key jsonb := '{}';
  ignore text[] := coalesce(tg_argv, '{}');
  ctx jsonb := public.fn_ctx();
begin
  select array_agg(a.attname order by a.attnum) into pk
  from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey)
  where i.indrelid = tg_relid and i.indisprimary;
  if tg_op <> 'INSERT' then o := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then n := to_jsonb(new); end if;
  foreach k in array coalesce(pk, '{}') loop key := key || jsonb_build_object(k, coalesce(n, o) -> k); end loop;
  if tg_op = 'UPDATE' then
    for k in select jsonb_object_keys(n) loop
      if k <> all(ignore) and (o -> k) is distinct from (n -> k) then
        d_old := d_old || jsonb_build_object(k, o -> k);  d_new := d_new || jsonb_build_object(k, n -> k);
      end if;
    end loop;
    if d_new = '{}'::jsonb then return null; end if;
    o := d_old; n := d_new;
  end if;
  insert into audit.change_log (table_name, op, row_key, old_values, new_values, acting)
  values (tg_table_schema || '.' || tg_table_name, left(tg_op, 1), key, audit.fn_clean(o), audit.fn_clean(n),
          nullif(jsonb_strip_nulls(jsonb_build_object('mgr', ctx -> 'mgr', 'ext', ctx -> 'ext', 'int_user', ctx -> 'int_user')), '{}'::jsonb));
  return null;
end $$;

-- The columns named here change by themselves (sync times, counters): a change in only these is not written down.
do $$
declare
  noise text[] := array['updated_at', 'last_synced_at', 'sync_cursor', 'sync_status', 'sync_error', 'sync_lock_until', 'oauth_expires_at',
    'checked_at', 'tries', 'code_expires', 'attempts', 'request_id', 'wait_until', 'health', 'last_success_at', 'last_error_at', 'last_error', 'last_verified_at'];
  t regclass; ig text[];
begin
  for t in
    select c.oid::regclass from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where c.relkind = 'r' and not exists (select 1 from pg_trigger g where g.tgrelid = c.oid and g.tgname in ('zz_audit', 't_audit'))
      and (n.nspname = 'md'
        or n.nspname = 'intel' and c.relname in ('api_credentials', 'api_endpoints', 'api_providers', 'api_settings', 'watchlist')
        or n.nspname = 'public' and c.relname in (
          'account_recovery', 'app_docs', 'bl_checks', 'company_connections', 'company_doc_settings', 'company_document_types',
          'company_mailboxes', 'company_module_settings', 'company_party_departments', 'company_upgrade_requests', 'contact_points',
          'document_types', 'documents', 'form_records', 'functions', 'item_xref', 'items', 'mdx_tables', 'modules', 'nav_menu_nodes',
          'nav_start_pages', 'order_import_profiles', 'order_links', 'partner_review_queue', 'permissions', 'portal_roles', 'quotations',
          'rate_comparisons', 'role_permissions', 'session_limits', 'shipment_email_links', 'shipment_flow', 'shipment_parties',
          'shipment_step_data', 'step_assignments', 'step_dependencies', 'step_form_fields', 'step_receivers', 'system_tools',
          'tool_runs', 'unit_types', 'user_mailboxes', 'user_whatsapp', 'workflow_settings'))
    order by 1
  loop
    select array_agg(a.attname::text order by a.attnum) into ig from pg_attribute a where a.attrelid = t and a.attnum > 0 and a.attname = any(noise);
    perform audit.fn_attach(t, coalesce(ig, '{}'));
  end loop;
end $$;

select public.fn_app_change_note('Security', 'The change history now also covers master data, access rights, process steps, documents, quotations, connections and settings. Passport and national id numbers are never copied into it.');
