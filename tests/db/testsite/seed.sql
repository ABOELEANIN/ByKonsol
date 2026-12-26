-- Invented organizations, people, items, orders and shipments for the database of the test site. Everything here is made up.
-- Run once on a database that has the structure (supabase/schema + supabase/migrations) and the public lists, never on the
-- live database. The accounts get no password here: see tests/db/testsite/README.md.
do $$ begin
  if exists (select 1 from public.users) or exists (select 1 from core.organizations) then
    raise exception 'This database already has organizations or people. The seed is only for a new test database.';
  end if;
end $$;

create schema seed;
create table seed.ids (k text primary key, id uuid not null);
create function seed.id(k text) returns uuid language sql stable as $$ select i.id from seed.ids i where i.k = $1 $$;
-- act as this person, the way the app does
create function seed.as_person(k text) returns void language plpgsql as $$
begin
  perform set_config('byk.ctx', '', false);
  perform set_config('request.jwt.claims', case when k is null then '{}' else
    json_build_object('sub', seed.id(k), 'role', 'authenticated', 'aal', 'aal2')::text end, false);
end $$;

-- The platform has a fixed id (public lists belong to it); the others are Portal Customers
insert into core.organizations (org_uid, legal_name_ar, legal_name_en, org_kind, status, is_active, tax_id_verified, organization_id)
values (core.assign_unregistered_uid('EG'), 'المنصة التجريبية', 'ByKonsol Test Platform', 'COMPANY', 'UNREGISTERED', true, true, 'a1000000-0000-0000-0000-000000000001');
insert into core.org_tenant_link (org_uid, tenant_id, linked_at) select org_uid, organization_id, now() from core.organizations;
insert into seed.ids values ('PLATFORM', 'a1000000-0000-0000-0000-000000000001');
insert into seed.ids select k, core.org_create(name, tax, 'EG', name_ar) from (values
  ('NILE', 'Nile Foods', '900000001', 'أغذية النيل'), ('DELTA', 'Delta Mills', '900000002', 'مطاحن الدلتا'),
  ('OTHER', 'Red Sea Trading', '900000003', 'تجارة البحر الأحمر')) v (k, name, tax, name_ar);
insert into core.org_role (org_uid, role)
  select org_uid, case when organization_id = seed.id('PLATFORM') then 'PLT' else 'PCL' end from core.organizations on conflict do nothing;
select public.fn_seed_company_org(id) from seed.ids where k <> 'PLATFORM';

-- People
insert into seed.ids select k, md5('test site ' || k)::uuid
  from unnest(array['superadmin', 'portaladmin', 'manager', 'purchaser', 'seller', 'warehouse', 'reader', 'delta', 'other']) k;
insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change)
  select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', k || '@example.com', now(),
    '{"provider": "email", "providers": ["email"]}', '{}', now(), now(), '', '', '', ''
  from seed.ids where k = lower(k);
insert into auth.identities (id, provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  select gen_random_uuid(), id::text, id, jsonb_build_object('sub', id::text, 'email', email, 'email_verified', true), 'email', now(), now(), now() from auth.users;
insert into public.users (id, tenant_id, role, full_name, email, username, portal_role)
select seed.id(k), seed.id(org), r::public.tenant_role, name, k || '@example.com', k, pr::public.portal_role from (values
  ('superadmin', 'PLATFORM', 'ADMIN', 'Test Super Admin', 'super_admin'), ('portaladmin', 'PLATFORM', 'ADMIN', 'Test Portal Admin', 'portal_admin'),
  ('manager', 'NILE', 'ADMIN', 'Nile Manager', 'logistics_manager'), ('purchaser', 'NILE', 'OPERATOR', 'Nile Purchaser', 'stakeholder_user'),
  ('seller', 'NILE', 'OPERATOR', 'Nile Seller', 'stakeholder_user'), ('warehouse', 'NILE', 'OPERATOR', 'Nile Warehouse', 'stakeholder_user'),
  ('reader', 'NILE', 'OPERATOR', 'Nile Reader', 'stakeholder_user'), ('delta', 'DELTA', 'ADMIN', 'Delta Manager', 'logistics_manager'),
  ('other', 'OTHER', 'ADMIN', 'Red Sea Manager', 'logistics_manager')) v (k, org, r, name, pr);
insert into public.user_departments (user_id, department_id)
  select seed.id(k), d.id from (values ('purchaser', 'Purchasing'), ('seller', 'Sales'), ('warehouse', 'Warehouse')) v (k, dep)
  join public.departments d on d.organization_id = seed.id('NILE') and d.name = dep on conflict do nothing;

-- Partners of Nile Foods: Delta Mills, 40 vendors, 40 customers
select seed.as_person('manager');
insert into seed.ids select 'V' || g, (public.fn_request_stakeholder('Vendor ' || lpad(g::text, 2, '0') || ' Ltd', (910000000 + g)::text, 'EG', 'VENDOR')->>'id')::uuid from generate_series(1, 40) g;
insert into seed.ids select 'C' || g, (public.fn_request_stakeholder('Customer ' || lpad(g::text, 2, '0') || ' Ltd', (920000000 + g)::text, 'EG', 'CUSTOMER')->>'id')::uuid from generate_series(1, 40) g;
select public.fn_request_stakeholder('Delta Mills', '900000002', 'EG', 'VENDOR');
select seed.as_person(null);

-- Items
insert into goods_services.goods_services_type (organization_uid, type_code, name_en, name_ar, kind)
  select o.org_uid, c, e, a, k from core.organizations o, (values ('RAW', 'Raw material', 'مادة خام', 'RAW'), ('FINISHED', 'Finished product', 'منتج تام', 'FINISHED'),
    ('PACKAGING', 'Packaging', 'تعبئة وتغليف', 'PACKAGING')) v (c, e, a, k) where o.organization_id = seed.id('NILE') on conflict do nothing;
insert into goods_services.goods_services (organization_uid, item_code, type_code, description, base_uom, is_purchasable, is_sellable, status, net_weight_kg, gross_weight_kg, name_i18n)
  select o.org_uid, left(t, 3) || '-' || lpad(g::text, 4, '0'), t, n || ' ' || g, 'KGM', t <> 'FINISHED', t = 'FINISHED', 'DRAFT', 1, 1.05,
    jsonb_build_object('en', n || ' ' || g, 'ar', a || ' ' || g)
  from core.organizations o, generate_series(1, 300) g,
    lateral (select (array['RAW', 'FINISHED', 'PACKAGING'])[1 + g % 3] t, (array['Flour', 'Biscuit', 'Carton'])[1 + g % 3] n, (array['دقيق', 'بسكويت', 'كرتونة'])[1 + g % 3] a) v
  where o.organization_id = seed.id('NILE') on conflict do nothing;
update goods_services.goods_services set status = 'PENDING_APPROVAL';
update goods_services.goods_services set status = 'ACTIVE', approved_at = now(), approved_by = 'manager@example.com';

-- Orders, saved by the purchaser and the seller through the function of the app
select seed.as_person('purchaser');
select jsonb_array_length(public.fn_save_orders('PO', jsonb_agg(jsonb_build_object('order_no', 'PO-' || lpad(g::text, 4, '0'), 'order_date', current_date - g, 'approved_on', current_date - g, 'approved_by', 'Head of purchasing', 'approval_ref', 'ERP-' || g, 'incoterm', 'FOB',
  'currency', 'USD', 'stakeholder_id', seed.id('V' || (1 + g % 40)), 'lines', (select jsonb_agg(jsonb_build_object('line_no', l, 'item_code', 'RAW-' || lpad((3 * (1 + (g + l) % 99))::text, 4, '0'),
    'description_en', 'Flour ' || 3 * (1 + (g + l) % 99), 'uom', 'KGM', 'qty', 100 * l, 'unit_price', 0.5 * l)) from generate_series(1, 3) l))))->'saved') from generate_series(1, 120) g;
select seed.as_person('seller');
select jsonb_array_length(public.fn_save_orders('SO', jsonb_agg(jsonb_build_object('order_no', 'SO-' || lpad(g::text, 4, '0'), 'order_date', current_date - g, 'approved_on', current_date - g, 'approved_by', 'Head of sales', 'approval_ref', 'ERP-S' || g, 'incoterm', 'DAP',
  'currency', 'EGP', 'stakeholder_id', seed.id('C' || (1 + g % 40)), 'lines', (select jsonb_agg(jsonb_build_object('line_no', l, 'item_code', 'FIN-' || lpad((3 * ((g + l) % 99) + 1)::text, 4, '0'),
    'description_en', 'Biscuit ' || 3 * ((g + l) % 99) + 1, 'uom', 'KGM', 'qty', 50 * l, 'unit_price', 2 * l)) from generate_series(1, 2) l))))->'saved') from generate_series(1, 120) g;
-- the manager has compared 100 orders of each kind with the ERP; the others wait on /approvals
select seed.as_person('manager');
select public.fn_order_check((v ->> 'id')::bigint, true, 'Order, day and number of the approval seen in the ERP') from (
  select id from public.purchase_orders where order_no <= 'PO-0100' union all select id from public.sales_orders where order_no <= 'SO-0100') o,
  jsonb_array_elements(public.fn_order_versions(o.id)) v;
select seed.as_person(null);

-- A published process: check the documents, approve, unload; a refusal ends it
insert into seed.ids select 'module', id from public.modules where code = 'FIN';
insert into seed.ids select k, md5('test site ' || k)::uuid from unnest(array['template', 'phase', 's_docs', 's_approve', 's_unload', 'n_start', 'n_docs', 'n_approve', 'n_unload', 'n_end', 'n_stop']) k;
insert into public.templates (id, tenant_id, module_id, name) values (seed.id('template'), seed.id('NILE'), seed.id('module'), 'Import by sea');
insert into public.phases (id, template_id, tenant_id, name, position) values (seed.id('phase'), seed.id('template'), seed.id('NILE'), 'Arrival', 1);
insert into public.steps (id, phase_id, tenant_id, name, position, sla_hours) select seed.id(k), seed.id('phase'), seed.id('NILE'), n, p, 24
  from (values ('s_docs', 'Check the documents', 1), ('s_approve', 'Approve the release', 2), ('s_unload', 'Unload the container', 3)) v (k, n, p);
insert into public.step_assignments (step_id, tenant_id, department_id) select seed.id(k), seed.id('NILE'), d.id
  from (values ('s_docs', 'Purchasing'), ('s_approve', 'Sales'), ('s_unload', 'Warehouse')) v (k, dep) join public.departments d on d.organization_id = seed.id('NILE') and d.name = dep;
insert into public.workflow_nodes (id, template_id, tenant_id, kind, step_id, version, config) select seed.id(k), seed.id('template'), seed.id('NILE'), kind, seed.id(st), 0, c::jsonb
  from (values ('n_start', 'START', null, '{}'), ('n_docs', 'TASK', 's_docs', '{}'), ('n_approve', 'APPROVAL', 's_approve', '{"approver": "ASSIGNMENTS"}'),
    ('n_unload', 'TASK', 's_unload', '{}'), ('n_end', 'END', null, '{}'), ('n_stop', 'END', null, '{}')) v (k, kind, st, c);
insert into public.workflow_edges (template_id, from_node, to_node, branch, version) select seed.id('template'), seed.id(a), seed.id(b), br, 0
  from (values ('n_start', 'n_docs', null), ('n_docs', 'n_approve', null), ('n_approve', 'n_unload', 'YES'), ('n_approve', 'n_stop', 'NO'), ('n_unload', 'n_end', null)) v (a, b, br);
insert into public.step_form_fields (step_id, tenant_id, field_key, label, field_type, position, options) values
  (seed.id('s_docs'), seed.id('NILE'), 'file_no', 'File number', 'AUTO_NUMBER', 1, '{"prefix": "F-", "digits": 4}'), (seed.id('s_docs'), seed.id('NILE'), 'note', 'Note', 'TEXT', 2, '{}');
select seed.as_person('portaladmin');
select public.fn_flow_publish(seed.id('template'));

insert into md.unl (row_key, unl_code, unl_name, cnt_code, seaport, tenant_id, active) values ('CNSHA', 'CNSHA', 'Shanghai', 'CN', true, seed.id('PLATFORM'), true),
  ('EGALY', 'EGALY', 'Alexandria', 'EG', true, seed.id('PLATFORM'), true), ('EGCAI', 'EGCAI', 'Cairo', 'EG', false, seed.id('PLATFORM'), true) on conflict do nothing;
update md.unl set customs_office = true, import_filing = true, export_filing = true, transport_modes = case when seaport then 'Sea, Road' else 'Air, Road' end, loading = seaport, discharge = seaport where unl_code in ('EGALY', 'EGCAI');

-- 30 shipments; a third waits for the approval
select seed.as_person('manager');
insert into public.shipments (id, tenant_id, template_id, module_id, reference, incoterm, counterparty_id, port_of_loading, port_of_discharge)
  select md5('test site shipment ' || g)::uuid, seed.id('NILE'), seed.id('template'), seed.id('module'), 'SHP-' || lpad(g::text, 4, '0'), 'FOB', seed.id('V' || g), 'CNSHA', 'EGALY' from generate_series(1, 30) g;
select public.fn_order_ship(l.id, md5('test site shipment ' || g)::uuid, l.qty / 2) from generate_series(1, 30) g join public.purchase_orders o on o.order_no = 'PO-' || lpad(g::text, 4, '0')
  join public.purchase_order_lines l on l.order_id = o.id;
select public.fn_shipment_start(md5('test site shipment ' || g)::uuid) from generate_series(1, 30) g;
select seed.as_person('purchaser');
select public.fn_set_my_step_status(ss.id, 'COMPLETED') from public.shipment_steps ss join public.shipments s on s.id = ss.shipment_id
  where ss.step_id = seed.id('s_docs') and right(s.reference, 1) in ('3', '6', '9');
select seed.as_person(null);

-- Nothing leaves the test database: no AI, no sending of messages (no secrets are kept here either)
insert into public.workflow_settings (id, app_url, ai_silent_until, ai_daily_email_cap)
  values (1, 'https://bykonsol-test.vercel.app', '2099-01-01', 0) on conflict (id) do update set app_url = excluded.app_url, ai_silent_until = excluded.ai_silent_until, ai_daily_email_cap = 0;
drop schema seed cascade;
