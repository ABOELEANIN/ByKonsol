-- A form field can pick from every business table of the app, not only from the Master Data lists. The tables are read from the
-- database itself, so a new table can be chosen as soon as it exists. Both functions run with the rights of the person: the row
-- rules of each table decide what the person sees, and columns the person may not read are not offered.

-- The tables a lookup can use, in the shape of public.mdx_tables. p_code gives one of them.
create function public.fn_app_tables(p_code text default null)
returns table (code text, title text, grp text, cols jsonb, key_cols text[], show_cols text[])
language sql stable set search_path to 'public', 'pg_temp'
as $function$
  with known (code, title, grp, val, shown) as (values
    ('public.purchase_orders', 'Purchase orders', 'Orders', 'order_no', 'order_date,status'),
    ('public.purchase_order_lines', 'Purchase order lines', 'Orders', 'id', 'item_code,description_en,qty'),
    ('public.sales_orders', 'Sales orders', 'Orders', 'order_no', 'order_date,status'),
    ('public.sales_order_lines', 'Sales order lines', 'Orders', 'id', 'item_code,description_en,qty'),
    ('public.order_links', 'Links between orders', 'Orders', null, null),
    ('public.shipments', 'Shipments', 'Shipments', 'reference', 'description,status'),
    ('public.shipment_steps', 'Shipment steps', 'Shipments', 'id', 'status,due_at'),
    ('public.shipment_parties', 'Shipment parties', 'Shipments', 'company_id', 'role'),
    ('public.quotations', 'Quotations', 'Shipments', 'id', 'lsp_name,carrier,total_rate'),
    ('public.documents', 'Documents', 'Shipments', 'id', 'name,status'),
    ('public.bl_checks', 'Bill of lading checks', 'Shipments', 'id', 'checked_at,discrepancy_notes'),
    ('public.unit_types', 'Cargo unit types', 'Shipments', null, null),
    ('public.form_records', 'Form answers', 'Shipments', null, null),
    ('public.map_shipments', 'Shipments on the map', 'Shipments', 'reference', 'mode,status'),
    ('public.map_places', 'Places on the map', 'Shipments', 'code', 'name,city'),
    ('ops.leg', 'Transport legs', 'Shipments', 'id', 'carrier_name,vessel_or_flight,from_code,to_code'),
    ('ops.consignment_unit', 'Containers and cargo units', 'Shipments', 'container_no', 'size_type,seal_no'),
    ('ops.shipment_cargo', 'Shipment cargo', 'Shipments', 'shipment_id', 'gross_kg,packages'),
    ('ops.shipment_line', 'Shipment lines', 'Shipments', 'id', 'quantity,uom'),
    ('ops.shipment_reference', 'Shipment reference numbers', 'Shipments', 'ref_value', 'ref_type'),
    ('ops.milestone', 'Shipment milestones', 'Shipments', 'event_code', 'planned_at,actual_at'),
    ('ops.charge', 'Shipment charges', 'Finance', 'charge_code', 'amount,currency,invoice_ref'),
    ('ops.commercial_invoice', 'Commercial invoices', 'Finance', 'invoice_no', 'invoice_date,currency'),
    ('ops.commercial_invoice_line', 'Commercial invoice lines', 'Finance', 'id', 'item_code,description,quantity'),
    ('cst.declaration', 'Customs declarations', 'Customs', 'declaration_no', 'decl_type,status'),
    ('cst.declaration_line', 'Customs declaration lines', 'Customs', 'id', 'item_code,description,hs_code'),
    ('cst.declaration_line_invoice', 'Invoice lines on customs declarations', 'Customs', null, null),
    ('cst.declaration_tax', 'Customs duties and taxes', 'Customs', 'id', 'tax_type,amount'),
    ('cst.acid', 'ACID numbers', 'Customs', 'acid_no', 'status,valid_until'),
    ('core.organizations', 'Organizations', 'Organization', 'org_uid', 'legal_name_en,country_code'),
    ('core.org_identifiers', 'Organization registration numbers', 'Organization', 'id_value', 'id_scheme,country_code'),
    ('core.org_locations', 'Organization sites', 'Organization', 'id', 'name_en,city_name,country_code'),
    ('core.org_type', 'Organization types', 'Organization', 'code', 'name_en'),
    ('core.org_role', 'Roles of organizations', 'Organization', null, null),
    ('core.org_role_type', 'Organization role types', 'Organization', 'code', 'label_en'),
    ('core.tax_id_formats', 'Tax number formats', 'Organization', 'country_code', null),
    ('core.organization_partners', 'External organization records', 'External organizations', 'internal_code', 'display_name,status'),
    ('core.organization_partner_roles', 'External organization terms', 'External organizations', 'id', 'role_code,currency,payment_terms_code'),
    ('public.partner_contacts', 'External organization contacts', 'External organizations', 'full_name', 'job_title,email'),
    ('public.role_terms', 'Default commercial terms', 'External organizations', 'id', 'currency,incoterm,payment_terms'),
    ('public.users', 'Users', 'Organization', 'full_name', 'email'),
    ('public.departments', 'Departments', 'Organization', 'code', 'name'),
    ('public.functions', 'Job functions', 'Organization', 'name', 'module_code'),
    ('public.user_departments', 'Users in departments', 'Organization', null, null),
    ('public.org_units', 'Organization units', 'Organization', null, null),
    ('public.contact_points', 'Phones and e-mail addresses', 'Organization', 'value', 'channel'),
    ('public.tenants', 'Portal clients', 'Organization', 'id', 'status'),
    ('public.tenant_entities', 'Legal entities', 'Organization', null, null),
    ('public.modules', 'Modules', 'Processes', 'code', 'name'),
    ('public.templates', 'Process templates', 'Processes', 'id', 'name'),
    ('public.phases', 'Process phases', 'Processes', 'id', 'name'),
    ('public.steps', 'Process steps', 'Processes', 'id', 'name'),
    ('public.document_types', 'Document types on steps', 'Processes', null, null),
    ('public.organization_document_types', 'Document types per organization', 'Processes', null, null),
    ('public.cities', 'Cities', 'General', 'name', 'country_code'),
    ('public.languages', 'Languages', 'General', 'code', null),
    ('intel.airports', 'Airports', 'Transport', 'iata_code', 'name,municipality,country_code'),
    ('intel.aviation_data', 'Flights', 'Transport', 'flight_number', 'airline_name,origin_airport,destination_airport'),
    ('intel.maritime_data', 'Vessels', 'Transport', 'vessel_name', 'imo,mmsi'),
    ('intel.watchlist', 'Tracked flights, vessels and containers', 'Transport', 'ref_value', 'kind'),
    ('intel.track_points', 'Position history', 'Transport', null, null),
    ('intel.aviation_weather', 'Airport weather', 'Transport', 'station_icao', null),
    ('goods_services.goods_services', 'Goods and services, all details', 'Goods & Services', 'item_code', 'description,base_uom'),
    ('goods_services.goods_services_type', 'Types of goods and services', 'Goods & Services', 'type_code', 'name_en'),
    ('goods_services.goods_services_category', 'Categories of goods and services', 'Goods & Services', 'category_code', 'name_en'),
    ('goods_services.goods_services_supplier', 'Goods and services per vendor', 'Goods & Services', 'item_code', null),
    ('goods_services.goods_services_customer', 'Goods and services per customer', 'Goods & Services', 'item_code', null),
    ('goods_services.goods_services_site', 'Goods and services per site', 'Goods & Services', 'item_code', 'site_code'),
    ('goods_services.goods_services_pack', 'Packing of goods', 'Goods & Services', 'pack_code', 'item_code'),
    ('goods_services.goods_services_trade', 'Trade data of goods', 'Goods & Services', 'item_code', null),
    ('goods_services.goods_services_manufacture', 'Production data of goods', 'Goods & Services', 'item_code', null),
    ('goods_services.goods_services_service', 'Service details', 'Goods & Services', 'item_code', null),
    ('goods_services.goods_services_substitute', 'Substitutes of goods', 'Goods & Services', 'substitute_code', 'item_code'),
    ('goods_services.goods_services_uom_conversion', 'Unit conversions of goods', 'Goods & Services', 'alt_uom', 'item_code'),
    ('goods_services.recipe', 'Bills of material', 'Goods & Services', 'recipe_id', 'item_code,version,status'),
    ('goods_services.recipe_line', 'Bill of material lines', 'Goods & Services', 'component_code', 'recipe_id,line_no'),
    ('goods_services.site', 'Stock sites', 'Stock', 'site_code', 'name_en'),
    ('goods_services.lot', 'Stock lots', 'Stock', 'lot_no', 'item_code,qty'),
    ('goods_services.serial', 'Serial numbers', 'Stock', 'serial_no', 'item_code'),
    ('goods_services.stock_move', 'Stock movements', 'Stock', 'id', 'item_code,move_type,qty'),
    ('goods_services.price_list', 'Price lists', 'Finance', 'price_list_code', 'name_en,currency'),
    ('goods_services.purchase_price', 'Purchase prices', 'Finance', 'id', 'item_code,currency'),
    ('goods_services.sales_price', 'Sales prices', 'Finance', 'id', 'item_code,currency'),
    ('goods_services.standard_cost', 'Standard costs', 'Finance', 'item_code', null),
    ('goods_services.charge_type', 'Landed cost charge types', 'Finance', 'charge_code', 'name_en'),
    ('goods_services.landed_charge', 'Landed cost charges', 'Finance', null, null),
    ('goods_services.goods_services_file', 'Files of goods', 'Goods & Services', 'file_name', 'item_code'),
    ('goods_services.recipe_approval', 'Bill of material approvals', 'Goods & Services', 'approval_id', 'recipe_id'),
    ('goods_services.recipe_line_formula', 'Bill of material formulas', 'Goods & Services', 'recipe_id', 'line_no'),
    ('goods_services.recipe_line_loss', 'Bill of material losses', 'Goods & Services', 'recipe_id', 'line_no,loss_class,loss_pct'),
    ('goods_services.recipe_line_matrix', 'Bill of material quantity tables', 'Goods & Services', 'recipe_id', 'line_no'),
    ('goods_services.recipe_line_rule', 'Bill of material rules', 'Goods & Services', 'recipe_id', 'line_no,rule_no'),
    ('goods_services.recipe_line_variant_qty', 'Bill of material quantities per variant', 'Goods & Services', 'recipe_id', 'line_no,axis_code,axis_value'),
    ('goods_services.routing', 'Production routes', 'Goods & Services', 'routing_code', 'name_en'),
    ('goods_services.routing_step', 'Production route steps', 'Goods & Services', 'step_no', 'routing_code'),
    ('goods_services.size_pack', 'Size packs', 'Goods & Services', 'pack_code', 'name_en'),
    ('goods_services.size_pack_line', 'Size pack lines', 'Goods & Services', 'variant_code', 'pack_code'),
    ('goods_services.variant_axis', 'Variant kinds', 'Goods & Services', 'axis_code', 'parent_code'),
    ('goods_services.variant_scale', 'Size and color scales', 'Goods & Services', 'scale_code', 'name_en'),
    ('goods_services.variant_scale_value', 'Sizes and colors', 'Goods & Services', 'value_code', 'scale_code'),
    ('goods_services.lot_consumption', 'Quantities taken from lots', 'Stock', null, null),
    ('goods_services.lot_period_extension', 'Extended storage periods of lots', 'Stock', 'id', 'item_code,lot_no'),
    ('goods_services.custody_release', 'Releases from customs custody', 'Customs', 'release_id', 'item_code,lot_no'),
    ('goods_services.entitlement_claim', 'Duty relief claims', 'Customs', 'id', 'scheme_code,status'),
    ('goods_services.entitlement_claim_line', 'Duty relief claim lines', 'Customs', null, null),
    ('goods_services.export_consumption', 'Materials used in exports', 'Customs', 'consumption_id', null),
    ('goods_services.export_consumption_line', 'Lines of materials used in exports', 'Customs', 'consumption_id', 'line_no'),
    ('goods_services.export_consumption_alloc', 'Lots used in exports', 'Customs', 'consumption_id', 'line_no,input_lot'),
    ('goods_services.organization_duty_override', 'Own customs duty rates', 'Customs', 'hs_code', null),
    ('goods_services.origin_determination', 'Origin results', 'Customs', 'id', 'item_code,scheme_code'),
    ('goods_services.origin_group_country', 'Countries of trade agreements', 'Customs', 'country_code', 'scheme_code,group_code'),
    ('goods_services.scheme_loss_treatment', 'Loss rules of duty relief schemes', 'Customs', 'scheme_code', 'subject'),
    ('goods_services.conversion_cost', 'Production costs', 'Finance', 'item_code', 'element'),
    ('goods_services.cost_run', 'Cost calculations', 'Finance', 'run_id', null),
    ('goods_services.landed_run', 'Landed cost calculations', 'Finance', 'run_id', null),
    ('goods_services.landed_allocation', 'Landed cost per item', 'Finance', 'item_code', 'run_id'),
    ('goods_services.duty_rate', 'Customs duty rates', 'Customs', 'hs_code', 'country_code'),
    ('goods_services.origin_scheme', 'Trade agreements', 'Customs', 'scheme_code', 'name_en'),
    ('goods_services.origin_rule', 'Rules of origin', 'Customs', 'rule_code', 'scheme_code,hs_prefix'),
    ('goods_services.entitlement_scheme', 'Duty relief schemes', 'Customs', 'scheme_code', 'name_en')
  ), app as (
    select r.oid, n.nspname || '.' || r.relname as code, r.relname
      from pg_class r join pg_namespace n on n.oid = r.relnamespace
     where r.relkind in ('r', 'p') and not r.relispartition and r.relrowsecurity
       and n.nspname in ('public', 'core', 'cst', 'ops', 'goods_services', 'intel')
       and (p_code is null or n.nspname || '.' || r.relname = p_code)
       and has_schema_privilege(n.oid, 'usage') and has_any_column_privilege(r.oid, 'select')
       -- the machinery of the app: rights, sessions, mail, logs, keys, settings, texts and the builder itself
       and r.relname !~ '^(account_|act_as_|agent_|aim_|api_|app_|auth_|cache_|deploy_|email_|field_|mdx_|nav_|rpt_|site_|sync_|ui_|wa_|workflow_|step_|user_(mail|whats|sess)|session_|map_sim)'
       and r.relname !~ '(_log|_logs|_history|_settings|_job|_jobs|_state|_locks|_counters|_names|_translations|_texts|_queue|_mailboxes|_email_links|_code_link|_tenant_link)$'
       and r.relname not in ('data_quality_score', 'director_organizations', 'effective_access', 'grant_scopes', 'memberships', 'order_import_profiles',
                             'organization_columns', 'organization_connections', 'organization_party_departments', 'organization_signups', 'organization_upgrade_requests',
                             'permissions', 'portal_invites', 'portal_roles', 'role_grants', 'role_permissions', 'shipment_flow', 'system_tools', 'tenant_connections',
                             'tool_runs', 'goods_services_xref')
  ), col as (
    select a.oid, jsonb_agg(jsonb_build_object('n', c.attname, 't', 'text') order by c.attnum) as cols, array_agg(c.attname::text order by c.attnum) as names
      from app a join pg_attribute c on c.attrelid = a.oid and c.attnum > 0 and not c.attisdropped
     where has_column_privilege(a.oid, c.attnum, 'select')
       and c.atttypid = any (array['text', 'varchar', 'bpchar', 'uuid', 'int2', 'int4', 'int8', 'numeric', 'float4', 'float8', 'bool', 'date', 'timestamp', 'timestamptz', 'time']::regtype[]
                             || array(select t.oid::regtype from pg_type t where t.typtype in ('e', 'd')))
       and c.attname !~ '(password|secret|token|hash|storage_path)'
     group by a.oid
  )
  select a.code, coalesce(k.title, initcap(left(replace(a.relname, '_', ' '), 1)) || substr(replace(a.relname, '_', ' '), 2)), coalesce(k.grp, 'Other tables'), c.cols,
         array[case when k.val = any (c.names) then k.val else c.names[1] end],
         case when k.shown is not null then array(select s from unnest(string_to_array(k.shown, ',')) with ordinality u (s, i) where s = any (c.names) order by i)
              else array(select s from unnest(c.names) with ordinality u (s, i) where s ~ '(^|_)(name|name_en|description|title|label)$' and s is distinct from k.val order by i limit 2) end
    from app a join col c on c.oid = a.oid left join known k on k.code = a.code
   order by k.grp is null, 3, 2
$function$;
revoke all on function public.fn_app_tables(text) from public, anon;
grant execute on function public.fn_app_tables(text) to authenticated, service_role;

-- Rows of one of them, like public.mdx_lookup: found by the saved column or the shown ones
create function public.fn_app_table_rows(p_code text, p_value text, p_show text[] default '{}', p_q text default null, p_filter_col text default null,
                                         p_filter_val text default null, p_key text default null, p_limit integer default 30)
returns table (row_key text, data jsonb)
language plpgsql stable set search_path to 'public', 'pg_temp'
as $function$
declare t record; names text[]; v_find text; q text := nullif(btrim(coalesce(p_q, '')), '');
begin
  select * into t from public.fn_app_tables(p_code) x where p_code is not null;
  if not found then return; end if;
  names := array(select c ->> 'n' from jsonb_array_elements(t.cols) c);
  p_value := coalesce(nullif(p_value, ''), t.key_cols[1]);
  if not p_value = any (names) then return; end if;
  if nullif(p_filter_col, '') is not null and not p_filter_col = any (names) then return; end if;
  v_find := (select string_agg(format('t.%I::text', s), ', ') from unnest(array[p_value] || coalesce(p_show, '{}')) s where s = any (names));
  return query execute format($q$
    select t.%1$I::text, (select to_jsonb(x) from (select %2$s) x)
      from %3$I.%4$I t
     where t.%1$I is not null and ($1::text is null or t.%1$I::text = $1) and ($2::text is null or concat_ws(' ', %5$s) ilike '%%' || $2 || '%%') %6$s
     order by ($2 is not null and lower(t.%1$I::text) = lower($2)) desc, ($2 is not null and t.%1$I::text ilike $2 || '%%') desc, t.%1$I
     limit least(greatest(coalesce($4, 30), 1), 100)$q$,
    p_value, (select string_agg(format('t.%I', n), ', ') from unnest(names) n), split_part(p_code, '.', 1), split_part(p_code, '.', 2), v_find,
    case when nullif(p_filter_col, '') is not null and nullif(p_filter_val, '') is not null then format('and t.%I::text = $3', p_filter_col) else '' end)
  using p_key, q, p_filter_val, p_limit;
end $function$;
revoke all on function public.fn_app_table_rows(text, text, text[], text, text, text, text, integer) from public, anon;
grant execute on function public.fn_app_table_rows(text, text, text[], text, text, text, text, integer) to authenticated, service_role;
