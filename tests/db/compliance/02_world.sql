-- The made-up world of every test: organization A (a factory with its people), a second organization B with the same document numbers,
-- supplier, customer and broker, two processes, goods and places. Built again for each test, by the functions that the app itself uses.
create function qa.ref(p_sql text) returns void language plpgsql as $$ begin set local session_replication_role = replica; execute p_sql; set local session_replication_role = origin; end $$;
create function qa.world() returns void language plpgsql set search_path = 'public' as $$
declare p uuid := public.platform_tenant_id(); k text; r record;
begin
  -- reference lists: only what is not there yet
  perform qa.ref(format($s$
    insert into public.languages (code, name) values ('en', 'English') on conflict do nothing;
    insert into md.cnt (row_key, tenant_id, cnt_code, cnt_name, active) select 'EG', %1$L, 'EG', 'Egypt', true where not exists (select 1 from md.cnt where cnt_code = 'EG');
    insert into md.cnt (row_key, tenant_id, cnt_code, cnt_name, active) select 'DE', %1$L, 'DE', 'Germany', true where not exists (select 1 from md.cnt where cnt_code = 'DE');
    insert into md.uom (row_key, uom_code, tenant_id, active) select u, u, %1$L, true from unnest('{KG,PCS,CTN}'::text[]) u where not exists (select 1 from md.uom x where x.uom_code = u);
    insert into md.inc (row_key, inc_code, tenant_id) select 'FOB', 'FOB', %1$L where not exists (select 1 from md.inc where inc_code = 'FOB');
    insert into md.cur (row_key, cur_code, cur_name, tenant_id) select c, c, c, %1$L from unnest('{USD,EGP}'::text[]) c where not exists (select 1 from md.cur x where x.cur_code = c);
    insert into md.evt (tenant_id, row_key, evt_code, evt_seq, evt_name) select %1$L, v.c, v.c, v.n, v.t from (values ('CUSTOMS_DECLARED', 150, 'Declaration lodged'), ('RELEASED', 160, 'Released by customs')) v (c, n, t) where not exists (select 1 from md.evt x where x.evt_code = v.c);
    insert into core.org_role_type (code, label_en, role_group) values ('PCL', 'Portal customer', 'PLATFORM'), ('PLT', 'Platform', 'PLATFORM'), ('VND', 'Vendor', 'TRADE'), ('CUS', 'Customer', 'TRADE') on conflict do nothing;
    insert into md.hsc (row_key, hsc_code, tenant_id) select '110100', '110100', %1$L where not exists (select 1 from md.hsc where hsc_code = '110100')$s$, p));
  insert into md.unl (tenant_id, row_key, unl_code, unl_name, cnt_code, cnt_name, active, seaport, airport, customs_office, import_filing, export_filing, loading, discharge, transport_modes, customs_office_type)
    select p, c, c, n, 'EG', 'Egypt', true, s, not s, true, true, true, true, true, m, 'Port' from (values ('EGALY', 'Alexandria', true, 'Sea, Road'), ('EGCAI', 'Cairo', false, 'Air, Road')) v (c, n, s, m) on conflict (unl_code) do nothing;
  update md.unl set active = true, customs_office = true, import_filing = true, export_filing = true, loading = true, discharge = true, valid_from = null, valid_to = null where unl_code in ('EGALY', 'EGCAI');
  if not exists (select 1 from core.organizations where organization_id = p) then
    insert into core.organizations (org_uid, legal_name_ar, legal_name_en, org_kind, status, is_active, tax_id_verified, organization_id) values (core.assign_unregistered_uid('EG'), 'المنصة', 'The platform', 'COMPANY', 'UNREGISTERED', true, true, p);
    insert into core.org_tenant_link (org_uid, tenant_id, linked_at) select org_uid, organization_id, now() from core.organizations where organization_id = p;
  end if;
  perform qa.keep('BYK', p);
  -- organizations
  for r in select * from (values ('A', 'QA Factory A', '990000001', 'PCL'), ('B', 'QA Factory B', '990000002', 'PCL'), ('SUPPLIER', 'QA Supplier', '990000003', 'VND'), ('CUSTOMER', 'QA Customer', '990000004', 'CUS'), ('BROKER', 'QA Broker', '990000005', 'PCL')) v (k, name, tax, role) loop
    perform qa.keep(r.k, core.org_create(r.name, r.tax, 'EG'));
    insert into core.org_role (org_uid, role) select org_uid, r.role from core.organizations where organization_id = qa.id(r.k) on conflict do nothing;
  end loop;
  perform public.fn_seed_company_org(qa.id('A')), public.fn_seed_company_org(qa.id('B'));
  -- the controls of orders are on from the first day, as on the live system
  insert into ops.order_control (tenant_id, from_day) select qa.id(x), current_date - 3650 from unnest('{A,B}'::text[]) x on conflict (tenant_id) do update set from_day = excluded.from_day;
  -- people: who records is never who checks
  foreach k in array '{manager,buyer,seller,quality,finance,b_manager,b_buyer,second,platform}'::text[] loop
    perform qa.keep(k, md5('qa ' || k)::uuid);
    insert into auth.users (id, email, aud, role) values (qa.id(k), 'qa.' || k || '@example.com', 'authenticated', 'authenticated');
  end loop;
  insert into public.users (id, tenant_id, role, full_name, email, username, portal_role)
    select qa.id(u), qa.id(o), rl::public.tenant_role, 'QA ' || u, 'qa.' || u || '@example.com', 'qa.' || u, pr::public.portal_role from (values ('manager', 'A', 'ADMIN', 'logistics_manager'), ('buyer', 'A', 'OPERATOR', 'stakeholder_user'), ('seller', 'A', 'OPERATOR', 'stakeholder_user'),
      ('quality', 'A', 'OPERATOR', 'stakeholder_user'), ('finance', 'A', 'OPERATOR', 'stakeholder_user'), ('b_manager', 'B', 'ADMIN', 'logistics_manager'), ('b_buyer', 'B', 'OPERATOR', 'stakeholder_user'), ('second', 'BYK', 'ADMIN', 'portal_admin'), ('platform', 'BYK', 'ADMIN', 'portal_admin')) v (u, o, rl, pr);
  insert into public.act_as_manager_sessions (user_id, customer_id) values (qa.id('second'), qa.id('A'));
  insert into public.user_departments (user_id, department_id) select qa.id(u), d.id from (values ('buyer', 'A', 'Purchasing'), ('seller', 'A', 'Sales'), ('quality', 'A', 'Warehouse'), ('finance', 'A', 'Purchasing'), ('b_buyer', 'B', 'Purchasing')) v (u, o, dep)
    join public.departments d on d.organization_id = qa.id(v.o) and d.name = v.dep on conflict do nothing;
  -- modules and one simple process each way
  insert into public.modules (code, name, direction, scope, family) select c::public.module_code, c, 'INBOUND', 'FOREIGN', 'COMPLIANCE' from unnest('{CST,FNL,DRW,TAD,FZN,EZN,TMP,ICA,IDA,QIZ,COO,EDF,LCM}'::text[]) c where not exists (select 1 from public.modules m where m.code::text = c);
  insert into public.modules (code, name, direction, scope) select c::public.module_code, c, d::public.shipment_direction, s::public.shipment_scope from (values ('FIN', 'INBOUND', 'FOREIGN'), ('FOU', 'OUTBOUND', 'FOREIGN')) v (c, d, s) where not exists (select 1 from public.modules m where m.code::text = c);
  for r in select v.*, (select m.id from public.modules m where m.code::text = v.m) as module, v.o || '_' || v.m as key from (values ('A', 'FIN'), ('A', 'FOU'), ('B', 'FIN'), ('B', 'FOU')) v (o, m) loop
    insert into public.templates (id, tenant_id, module_id, name) values (qa.keep('tpl_' || r.key, gen_random_uuid()), qa.id(r.o), r.module, 'QA ' || r.key);
    insert into public.phases (id, template_id, tenant_id, name, position) values (qa.keep('ph_' || r.key, gen_random_uuid()), qa.id('tpl_' || r.key), qa.id(r.o), 'QA', 1);
    insert into public.steps (id, phase_id, tenant_id, name, position, sla_hours) select qa.keep(s || r.key, gen_random_uuid()), qa.id('ph_' || r.key), qa.id(r.o), s, n, 24 from (values ('book_', 1), ('load_', 2)) x (s, n);
  end loop;
  perform qa.do(x.m, qa.rpc('fn_module_save', c, 'true')) from (values ('manager'), ('b_manager')) x (m), unnest('{CST,FNL,DRW,TAD,FZN,EZN,TMP,ICA,IDA,QIZ,COO,EDF,LCM}'::text[]) c;
  -- goods, with the class that decides which way they may go
  for r in select o.k as org, g.* from (values ('A'), ('B')) o (k), (values ('T-RAW', 'RAW'), ('T-RAW2', 'RAW'), ('C-MAT', 'RAW'), ('T-FG', 'FINISHED'), ('T-FG2', 'FINISHED')) g (code, kind) loop
    insert into goods_services.goods_services_type (organization_uid, type_code, name_en, name_ar, kind) values (qa.org(r.org), r.kind, initcap(r.kind), initcap(r.kind), r.kind) on conflict do nothing;
    insert into goods_services.goods_services (organization_uid, item_code, description, type_code, base_uom, status) values (qa.org(r.org), r.code, r.code, r.kind, 'KG', 'DRAFT');
  end loop;
  insert into goods_services.site (organization_uid, site_code, name_ar) select qa.org(o), s, s from unnest('{A,B}'::text[]) o, unnest('{WH1,FACTORY}'::text[]) s;
  -- both count as foreign, as in a free zone (docs/adr/0052): the world ships FIN and FOU
  insert into core.organization_partners (organization_uid, partner_uid, is_foreign) select qa.org('A'), qa.org(x), true from unnest('{SUPPLIER,CUSTOMER}'::text[]) x on conflict do nothing;
end $$;

-- ---------- orders, shipments and declarations, as the app sends them
create function qa.line(p_no integer, p_code text, p_qty numeric, p_more jsonb default '{}') returns jsonb language sql immutable as $$ select jsonb_build_object('line_no', p_no, 'item_code', p_code, 'description_en', p_code, 'uom', 'KG', 'qty', p_qty, 'unit_price', 10) || p_more $$;
create function qa.order_sql(p_kind text, p_no text, p_lines jsonb, p_more jsonb default '{}') returns text language sql stable as $$
  select qa.rpc('fn_save_orders', p_kind, jsonb_build_array(jsonb_build_object('id', qa.id(p_no), 'order_no', p_no, 'order_date', current_date - 30, 'currency', 'USD', 'stakeholder_id', qa.id(case p_kind when 'PO' then 'SUPPLIER' else 'CUSTOMER' end),
    'approved_on', current_date - 25, 'approved_by', 'Board', 'approval_ref', 'ERP-' || p_no, 'lines', p_lines) || p_more)::text) $$;
/** An order that is recorded here was approved in the system it comes from */
create function qa.order(p_kind text, p_no text, p_lines jsonb, p_more jsonb default '{}') returns void language plpgsql as $$ begin
  perform qa.keep(p_no, (qa.do(case p_kind when 'PO' then 'buyer' else 'seller' end, qa.order_sql(p_kind, p_no, p_lines, p_more))::jsonb #>> '{saved,0,id}')::uuid); end $$;
create function qa.ol(p_no text, p_line integer default 1) returns uuid language sql stable security definer as $$
  select coalesce((select id from public.purchase_order_lines where order_id = qa.id(p_no) and line_no = p_line), (select id from public.sales_order_lines where order_id = qa.id(p_no) and line_no = p_line)) $$;
create function qa.ship_sql(p_module text, p_lines jsonb) returns text language sql stable as $$ select qa.rpc('fn_shipment_from_orders', jsonb_build_object('template_id', qa.id('tpl_A_' || p_module), 'lines', p_lines)::text) $$;
create function qa.take(p_no text, p_qty numeric, p_line integer default 1) returns jsonb language sql stable as $$ select jsonb_build_object('line_id', qa.ol(p_no, p_line), 'qty', p_qty) $$;
-- a declaration starts only when the request is on its way as a shipment (docs/adr/0090); how that happens is tested in tests/db/process
create function qa.as_shipment(p_id uuid) returns uuid language plpgsql security definer as $$ begin update public.shipments set is_request = false where id = p_id; return p_id; end $$;
create function qa.ship(p_name text, p_module text, variadic p_lines jsonb[]) returns void language plpgsql as $$ begin perform qa.keep(p_name, qa.as_shipment(qa.do('manager', qa.ship_sql(p_module, to_jsonb(p_lines)))::uuid)); end $$;
create function qa.sl(p_ship text, p_no text default null, p_line integer default 1) returns uuid language sql stable security definer as $$ select x.id from ops.shipment_line x where x.shipment_id = qa.id(p_ship) and (p_no is null or qa.ol(p_no, p_line) in (x.po_line_id, x.so_line_id)) order by x.created_at, x.id limit 1 $$;
/** One line of a declaration; p_from says which shipment lines it takes its goods from (release 41), as [name of shipment, order, line, quantity] */
create function qa.dline(p_code text, p_qty numeric, p_more jsonb default '{}') returns jsonb language sql immutable as $$ select jsonb_build_object('item_code', p_code, 'hs_code', '110100', 'quantity', p_qty, 'uom', 'KG', 'customs_value', greatest(p_qty, 0) * 10, 'origin_country', 'EG') || p_more $$;
create function qa.icd_sql(p_no text, p_ship text, p_lines jsonb, p_more jsonb default '{}') returns text language sql stable as $$
  select qa.rpc('fn_cst_declaration_save', (jsonb_build_object('decl_type', 'ICD', 'regime', 'HOME_USE', 'declaration_no', p_no, 'acid_no', '1234567890123456788', 'currency', 'USD', 'fx_rate', 50, 'customs_office', 'EGCAI', 'discharge_place', 'EGALY',
    'shipment_id', qa.id(p_ship), 'status', 'LODGED', 'lodged_at', current_date, 'lines', p_lines) || p_more)::text) $$;
create function qa.ecd_sql(p_no text, p_ship text, p_lines jsonb, p_more jsonb default '{}') returns text language sql stable as $$
  select qa.rpc('fn_cst_declaration_save', (jsonb_build_object('decl_type', 'ECD', 'regime', 'EXPORT', 'declaration_no', p_no, 'ucr_no', '2026000000000000019', 'currency', 'USD', 'fx_rate', 50, 'customs_office', 'EGCAI', 'loading_place', 'EGALY',
    'shipment_id', qa.id(p_ship), 'status', 'LODGED', 'lodged_at', current_date, 'lines', p_lines) || p_more)::text) $$;
create function qa.decl(p_no text) returns uuid language sql stable security definer as $$ select id from cst.declaration where declaration_no = p_no and tenant_id = qa.id('A') $$;
create function qa.dl(p_no text, p_line integer default 1) returns uuid language sql stable security definer as $$ select id from cst.declaration_line where declaration_id = qa.decl(p_no) and line_no = p_line $$;
create function qa.read_decl(p_no text) returns text language sql stable as $$ select format($s$select jsonb_build_object('status', d.status, 'quantity', (select sum(l.quantity) from cst.declaration_line l where l.declaration_id = d.id)) from cst.declaration d where d.declaration_no = %L and d.tenant_id = qa.id('A')$s$, p_no) $$;
