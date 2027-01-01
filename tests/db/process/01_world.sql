-- A small, realistic world for the process tests: a client (Nile Foods) with a Logistics Manager, a purchaser, a warehouse
-- person and a sales person, its vendor (Delta Mills, also a client of the portal), and another client that must see nothing.
set client_min_messages = warning;
create schema t;
grant usage on schema t to public;
create table t.checks (n int generated always as identity, area text, what text, ok boolean, detail text);
create table t.ids (k text primary key, id uuid);
grant select, insert, update on t.checks, t.ids to public;

create function t.id(k text) returns uuid language sql stable as $$ select id from t.ids where ids.k = $1 $$;
create function t.keep(k text, id uuid) returns uuid language sql as $$
  insert into t.ids values (k, id) on conflict (k) do update set id = excluded.id returning id $$;
create function t.org(k text) returns text language sql stable security definer as $$ select org_uid::text from core.organizations where organization_id = t.id(k) $$;
-- a check that must hold
create function t.ok(area text, what text, ok boolean, detail text default null) returns void language sql as $$
  insert into t.checks (area, what, ok, detail) values (area, what, coalesce(ok, false), detail) $$;
-- a statement that must be refused, with this message
create function t.refused(area text, what text, sql text, message text) returns void language plpgsql as $$
begin
  begin
    execute sql;
  exception when others then
    perform t.ok(area, what, sqlerrm ~* message, sqlerrm);
    return;
  end;
  perform t.ok(area, what, false, 'it was allowed');
end $$;
-- a statement that must change exactly n rows
create function t.changes(area text, what text, sql text, n int) returns void language plpgsql as $$
declare c int;
begin
  execute sql;
  get diagnostics c = row_count;
  perform t.ok(area, what, c = n, c || ' rows');
end $$;
-- act as this person, the way the app does (role authenticated + the person's token)
create function t.as_person(k text) returns void language plpgsql as $$
begin
  perform set_config('byk.ctx', '', false);
  perform set_config('request.jwt.claims', json_build_object('sub', t.id(k), 'role', 'authenticated', 'aal', 'aal2')::text, false);
  perform set_config('request.jwt.claim.sub', t.id(k)::text, false);
end $$;
-- a module of my organization that is off, also while it has open work (public.fn_module_save would refuse)
create function t.switched_off(code text) returns void language sql security definer as $$
  update public.organization_module_settings set enabled = false where organization_id = public.current_tenant_id() and module_code::text = code $$;

-- Reference lists
set session_replication_role = replica;
insert into public.languages (code, name) values ('en', 'English');
insert into md.cnt (row_key, tenant_id, cnt_code, cnt_name, active) values ('EG', 'a1000000-0000-0000-0000-000000000001', 'EG', 'Egypt', true);
-- a place without a harbour, for the sites that the tests save
insert into md.unl (row_key, tenant_id, unl_code, unl_name, cnt_code, cnt_name, active) values ('EGZZP', 'a1000000-0000-0000-0000-000000000001', 'EGZZP', 'Zz place', 'EG', 'Egypt', true);
insert into md.uom (row_key, uom_code, tenant_id, active) select k, k, 'a1000000-0000-0000-0000-000000000001', true from unnest(array['KG', 'PCS', 'LMS']) k;
insert into md.inc (row_key, inc_code, tenant_id) select k, k, 'a1000000-0000-0000-0000-000000000001' from unnest(array['FOB', 'DAP', 'FCS', 'FCC', 'FCA']) k;
update md.inc set active = false where inc_code = 'FCA';
insert into md.cur (row_key, cur_code, cur_name, tenant_id) select k, k, k, 'a1000000-0000-0000-0000-000000000001' from unnest(array['USD', 'EGP']) k;
insert into core.org_role_type (code, label_en, role_group) values ('PCL', 'Portal customer', 'PLATFORM'), ('PLT', 'Platform', 'PLATFORM'), ('VND', 'Vendor', 'TRADE'), ('CUS', 'Customer', 'TRADE') on conflict do nothing;
insert into md.hsc (row_key, hsc_code, tenant_id) values ('110100', '110100', 'a1000000-0000-0000-0000-000000000001');
set session_replication_role = origin;

-- Organizations: NILE is the client of the story, DELTA its vendor (also on the portal), OTHER must see nothing.
select t.keep(k, core.org_create(name, tax, 'EG')) from (values ('NILE', 'Nile Foods', '100000001'), ('DELTA', 'Delta Mills', '100000002'),
  ('OTHER', 'Other Trading', '100000003')) v (k, name, tax);
-- the platform has a fixed id: the shared lists belong to it (public.platform_tenant_id)
insert into core.organizations (org_uid, legal_name_ar, legal_name_en, org_kind, status, is_active, tax_id_verified, organization_id)
values (core.assign_unregistered_uid('EG'), 'المنصة', 'The platform', 'COMPANY', 'UNREGISTERED', true, true, t.keep('BYK', public.platform_tenant_id()));
insert into core.org_tenant_link (org_uid, tenant_id, linked_at) select org_uid, organization_id, now() from core.organizations where organization_id = t.id('BYK');
-- what can happen to a shipment: the list of the migration, which had no platform yet to belong to
insert into md.evt (tenant_id, row_key, evt_code, evt_seq, evt_name) select t.id('BYK'), code, code, n * 10, name from (values
  (1.0, 'CARGO_READY', 'Cargo ready'),
  (2, 'PICKUP', 'Cargo picked up'),
  (3, 'EMPTY_PICKED_UP', 'Empty containers picked up'),
  (4, 'SHIPPER_LOADED', 'Goods loaded at the shipper'),
  (5, 'WAREHOUSE_IN', 'Goods received in the warehouse of the service provider'),
  (6, 'CUT_OFF', 'Cut-off'),
  (7, 'PORT_IN', 'Containers entered the port'),
  (8, 'LOADED', 'Loaded'),
  (9, 'EXPORT_CLEARED', 'Customs cleared the goods for export'),
  (10, 'ON_BOARD', 'On board'),
  (11, 'DISPATCHED', 'Dispatched'),
  (12, 'DEPARTURE', 'Departure'),
  (13, 'ARRIVAL', 'Arrival'),
  (14, 'CUSTOMS_DECLARED', 'Declared to customs'),
  (15, 'RELEASED', 'Released'),
  (16, 'GATE_OUT', 'Left the port'),
  (17, 'ARRIVED_SITE', 'Arrived at the site'),
  (18, 'RECEIVED', 'Received'),
  (19, 'DELIVERED', 'Delivered'),
  (20, 'EMPTY_RETURNED', 'Empty container returned'),
  (6.2, 'DCO', 'Documents cut-off (DCO)'),
  (6.5, 'GCO', 'Gate in cut-off (GCO)')) v (n, code, name) on conflict do nothing;
insert into core.org_role (org_uid, role) select org_uid, case organization_id when t.id('BYK') then 'PLT' else 'PCL' end from core.organizations on conflict do nothing;
select public.fn_seed_company_org(id) from t.ids where k in ('NILE', 'DELTA', 'OTHER');
-- the customs tests look at customs alone; that goods are declared only under an approved order is tested in 67_trusted_orders.sql
insert into ops.order_control (tenant_id, from_day) select id, current_date + 2 from t.ids where k in ('NILE', 'DELTA', 'OTHER'); -- two days: tomorrow of the server can be today of the organization

-- People: one Logistics Manager per organization, and three departments of NILE
insert into t.ids select k, md5(k)::uuid from unnest(array['manager', 'purchaser', 'seller', 'warehouse', 'delta_manager', 'other_manager', 'platform']) k;
insert into auth.users (id, email, aud, role) select id, k || '@example.com', 'authenticated', 'authenticated' from t.ids where k in ('manager', 'purchaser', 'seller', 'warehouse', 'delta_manager', 'other_manager', 'platform');
insert into public.users (id, tenant_id, role, full_name, email, username, portal_role)
select t.id(k), t.id(org), r::public.tenant_role, k, k || '@example.com', k, pr::public.portal_role from (values
  ('manager', 'NILE', 'ADMIN', 'logistics_manager'), ('purchaser', 'NILE', 'OPERATOR', 'stakeholder_user'),
  ('seller', 'NILE', 'OPERATOR', 'stakeholder_user'), ('warehouse', 'NILE', 'OPERATOR', 'stakeholder_user'),
  ('delta_manager', 'DELTA', 'ADMIN', 'logistics_manager'), ('other_manager', 'OTHER', 'ADMIN', 'logistics_manager'), ('platform', 'BYK', 'ADMIN', 'portal_admin')) v (k, org, r, pr);
insert into public.user_departments (user_id, department_id)
select t.id(k), d.id from (values ('purchaser', 'Purchasing'), ('seller', 'Sales'), ('warehouse', 'Warehouse')) v (k, dep)
join public.departments d on d.organization_id = t.id('NILE') and d.name = dep on conflict do nothing;

-- A published process of NILE: check the documents -> the manager approves -> unload; a refusal ends it
insert into public.modules (id, code, name, direction, scope) values (t.keep('module', gen_random_uuid()), 'FIN', 'Foreign Inbound', 'INBOUND', 'FOREIGN');
insert into public.templates (id, tenant_id, module_id, name) values (t.keep('template', gen_random_uuid()), t.id('NILE'), t.id('module'), 'Import by sea');
insert into public.phases (id, template_id, tenant_id, name, position) values (t.keep('phase', gen_random_uuid()), t.id('template'), t.id('NILE'), 'Arrival', 1);
insert into public.steps (id, phase_id, tenant_id, name, position, sla_hours) select t.keep(k, gen_random_uuid()), t.id('phase'), t.id('NILE'), n, p, 24
from (values ('s_docs', 'Check the documents', 1), ('s_approve', 'Approve the release', 2), ('s_unload', 'Unload the container', 3)) v (k, n, p);
insert into public.step_assignments (step_id, tenant_id, department_id) select t.id(k), t.id('NILE'), d.id
from (values ('s_docs', 'Purchasing'), ('s_approve', 'Sales'), ('s_unload', 'Warehouse')) v (k, dep) join public.departments d on d.organization_id = t.id('NILE') and d.name = dep;
insert into public.workflow_nodes (id, template_id, tenant_id, kind, step_id, version, config) select t.keep(k, gen_random_uuid()), t.id('template'), t.id('NILE'), kind, t.id(st), 0, c::jsonb
from (values ('n_start', 'START', null, '{}'), ('n_docs', 'TASK', 's_docs', '{}'), ('n_approve', 'APPROVAL', 's_approve', '{"approver": "ASSIGNMENTS"}'),
  ('n_unload', 'TASK', 's_unload', '{}'), ('n_end', 'END', null, '{}'), ('n_stop', 'END', null, '{}')) v (k, kind, st, c);
insert into public.workflow_edges (template_id, from_node, to_node, branch, version) select t.id('template'), t.id(a), t.id(b), br, 0
from (values ('n_start', 'n_docs', null), ('n_docs', 'n_approve', null), ('n_approve', 'n_unload', 'YES'), ('n_approve', 'n_stop', 'NO'), ('n_unload', 'n_end', null)) v (a, b, br);
