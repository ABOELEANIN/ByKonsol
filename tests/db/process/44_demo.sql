-- TRY A DEMO: a visitor comes in as the Logistics Manager without the password, may edit the demo, and RESET DEMO puts it back. All data are invented.
set client_min_messages = warning;
select core.fn_demo_offer(t.id('manager'));
select t.ok('demo', 'the organization stands on the sign-in page', (select count(*) = 1 and bool_and(id = t.id('NILE')) from public.fn_demo_list()));
insert into auth.sessions (id, user_id, created_at) values (t.keep('visit', gen_random_uuid()), t.id('manager'), now()), (t.keep('visit two', gen_random_uuid()), t.id('manager'), now()), (t.keep('old visit', gen_random_uuid()), t.id('manager'), now() - interval '1 day'), (t.keep('owner', gen_random_uuid()), t.id('manager'), now() - interval '1 day');
insert into auth.mfa_amr_claims (session_id, authentication_method) values (t.id('old visit'), 'otp'), (t.id('owner'), 'password');
select t.ok('demo', 'the server gets the sign-in of its manager', public.fn_demo_open(t.id('NILE')) = (select email from auth.users where id = t.id('manager')));
select t.ok('demo', 'visits of yesterday end, the one with the password stays', (select count(*) = 2 and bool_and(id <> t.id('old visit')) from auth.sessions where id in (t.id('visit'), t.id('old visit'), t.id('owner'))));
select t.ok('demo', 'an organization that is not offered does not open', public.fn_demo_open(t.id('DELTA')) is null);

-- nobody can shut the others out
select t.refused('demo', 'a new password', format('update auth.users set encrypted_password = %L where id = %L', 'x', t.id('manager')), 'cannot be changed');
select t.refused('demo', 'a second step', format('insert into auth.mfa_factors (id, user_id, factor_type, status, created_at, updated_at) values (gen_random_uuid(), %L, %L, %L, now(), now())', t.id('manager'), 'totp', 'unverified'), 'cannot be changed');
select t.refused('demo', 'an own Google account', format('insert into auth.identities (provider_id, user_id, identity_data, provider) values (%L, %L, %L, %L)', 'g1', t.id('manager'), '{}', 'google'), 'cannot be changed');
update auth.users set last_sign_in_at = now() where id = t.id('manager');

create function pg_temp.comes_in(p_method text, p_visit text default 'visit') returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', t.id('manager'), 'role', 'authenticated', 'aal', 'aal1', 'session_id', t.id(p_visit), 'app_metadata', json_build_object('demo', true), 'amr', json_build_array(json_build_object('method', p_method)))::text, false),
    set_config('request.jwt.claim.sub', t.id('manager')::text, false), set_config('byk.ctx', '', false) $$;
set role authenticated;
select pg_temp.comes_in('password');
select t.ok('demo', 'with the password it is an ordinary sign-in', not core.fn_demo_visitor());
select pg_temp.comes_in('otp');
select t.ok('demo', 'without it, a visitor', core.fn_demo_visitor());
select t.ok('demo', 'a visit is not counted, so visitors do not end each other', public.fn_session_touch('browser', 'd1') = '{"ok": true, "tracked": false, "reason": "signed_out"}');
select t.refused('demo', 'no file is stored', $$insert into storage.objects (bucket_id, name) values ('documents', 'x')$$, 'row-level security');
-- what a visitor may not do
select t.refused('demo', 'people', format('update public.users set full_name = %L where id = %L', 'X', t.id('manager')), 'switched off in the demo');
select t.refused('demo', 'invitations', $$insert into public.portal_invites (email) values ('x@example.com')$$, 'switched off in the demo|row-level');
select public.fn_set_my_language('fr');
select t.ok('demo', 'the language of a visitor is not the language of the next', (select language is distinct from 'fr' from public.users where id = t.id('manager')));
select t.refused('demo', 'the reset is not for visitors', 'select public.fn_demo_reset()', 'Portal Admin');
reset role;
select t.refused('demo', 'a step that sends mail', format('insert into public.workflow_nodes select (jsonb_populate_record(n, jsonb_build_object(%L, gen_random_uuid(), %L, %L, %L, null))).* from public.workflow_nodes n limit 1', 'id', 'kind', 'WEBHOOK', 'step_id'), 'switched off in the demo');
select t.refused('demo', 'an organization that is on the list of others', format('update core.organizations set legal_name_en = %L where organization_id = %L', 'X', t.id('OTHER')), 'switched off in the demo');

-- every table as it is now, without the histories, the logs and what is counted or copied
create table t.demo_print (moment text, tbl text, hash text);
create function t.demo_look(p_moment text) returns void language plpgsql as $$
declare c text;
begin
  for c in select x.oid::regclass::text from pg_class x join pg_namespace n on n.oid = x.relnamespace where x.relkind = 'r' and not x.relispartition and n.nspname in ('public', 'core', 'goods_services', 'md', 'cst', 'ops')
    and x.oid::regclass::text !~ '^(core\.demo_change|core\.demo_reset|core\.demo_copy|(public\.)?(audit_log|cache_.*|rpt_.*|aim_.*|act_as_log|app_error_log|order_edit_locks|user_sessions))$'
  loop execute format('insert into t.demo_print select %L, %L, md5(coalesce(string_agg(h, %L order by h), %L)) from (select md5(to_jsonb(r)::text) h from %s r) q', p_moment, c, '', '', c); end loop;
end $$;
create temp table po_was as select order_date, updated_at from public.purchase_orders where id = t.id('po');
select t.demo_look('before');
set role authenticated;
select pg_temp.comes_in('otp');
select t.keep('visitor org', (public.fn_request_stakeholder('Visitor Mills', '199999991', 'EG', 'VENDOR')->>'id')::uuid);
select t.keep('visitor po', (public.fn_save_orders('PO', jsonb_build_array(jsonb_build_object('order_no', 'DEMO-PO', 'order_date', '2026-12-01', 'stakeholder_id', t.id('DELTA'), 'notes', 'ملاحظة الزائر', 'lines', jsonb_build_array(
  jsonb_build_object('line_no', 1, 'item_code', 'FLOUR', 'description_en', 'Flour', 'uom', 'KG', 'qty', 3, 'unit_price', 2)))))->'saved'->0->>'id')::uuid);
select t.ship('DEMO-SHIP');
select t.keep('their po', (public.fn_save_orders('PO', jsonb_build_array(jsonb_build_object('order_no', 'DEMO-THEIRS', 'order_date', '2026-12-02', 'stakeholder_id', t.id('visitor org'), 'lines', jsonb_build_array(
  jsonb_build_object('line_no', 1, 'item_code', 'FLOUR', 'description_en', 'Flour', 'uom', 'KG', 'qty', 3, 'unit_price', 2)))))->'saved'->0->>'id')::uuid);
reset role;
update public.shipments set counterparty_id = t.id('visitor org'), lsp_trucker_id = t.id('visitor org') where id = t.id('DEMO-SHIP');
select t.ok('demo', 'an external organization is a party of the shipment it is named on, once', (select count(*) = 1 and bool_and(role = 'counterparty') from public.shipment_parties where shipment_id = t.id('DEMO-SHIP') and organization_id = t.id('visitor org')));
set role authenticated;
-- acting on behalf: each visit for itself
select t.refused('demo', 'acting for an organization that is a Portal Customer itself', format('select public.fn_act_as_start(%L, %L)', t.id('DELTA'), 'VND'), 'switched off in the demo');
select t.ok('demo', 'a visitor acts as a vendor', (a ->> 'active')::boolean and a ->> 'organization_id' = t.id('visitor org')::text and not (a ->> 'as_admin')::boolean) from public.fn_act_as_start(t.id('visitor org'), 'VND') a;
select t.ok('demo', 'and sees its shipments and orders with the demo organization, nothing else', r -> 'shipments' -> 0 ->> 'reference' = 'DEMO-SHIP' and jsonb_array_length(r -> 'shipments') = 1
  and r -> 'orders' -> 0 ->> 'order_no' = 'DEMO-THEIRS' and (r -> 'orders' -> 0 ->> 'total')::numeric = 6 and jsonb_array_length(r -> 'orders') = 1, r::text) from public.fn_act_as_records() r;
select public.fn_act_as_external_start(null, t.id('visitor org'), 'VND');
select set_config('byk.ctx', '', false);
select t.ok('demo', 'and as its external admin', public.current_tenant_id() = t.id('visitor org') and public.me_role() = 'stakeholder_admin' and (select count(*) = 1 from public.act_as_sessions));
select t.ok('demo', 'who finds the shipment and the order', (select count(*) = 1 and bool_and(reference = 'DEMO-SHIP') from public.fn_shipments_shared_with_me()) and jsonb_path_query_array(public.fn_shared_orders('SO'), '$[*].order_no') = '["DEMO-THEIRS"]');
select t.ok('demo', 'opens it and does not see the steps of the owner', public.fn_shipment_shared(t.id('DEMO-SHIP')) ->> 'reference' = 'DEMO-SHIP' and not exists (select 1 from public.shipments where id = t.id('DEMO-SHIP')));
select t.refused('demo', 'who still cannot invite people', $$insert into public.portal_invites (email) values ('x@example.com')$$, 'switched off in the demo|row-level');
select pg_temp.comes_in('otp', 'visit two');
select t.ok('demo', 'the next visitor is the manager as before', public.current_tenant_id() = t.id('NILE') and not (public.fn_act_as_current() ->> 'active')::boolean and not exists (select 1 from public.act_as_sessions));
select t.ok('demo', 'and acts as an internal user', public.fn_act_as_internal_start(t.id('purchaser')) ->> 'internal_user_id' = t.id('purchaser')::text);
select pg_temp.comes_in('password');
select t.ok('demo', 'whoever has the password is not touched by visitors', public.current_tenant_id() = t.id('NILE') and public.fn_act_as_current() ->> 'internal_user_id' is null and not exists (select 1 from public.act_as_sessions));
select public.fn_act_as_stop(), public.fn_act_as_internal_stop();
select pg_temp.comes_in('otp', 'visit two');
select t.ok('demo', 'and stops nobody but themselves', public.fn_act_as_current() ->> 'internal_user_id' = t.id('purchaser')::text);
select t.ok('demo', 'a visitor stops acting', public.fn_act_as_internal_stop() ->> 'internal_user_id' is null);
select pg_temp.comes_in('otp');
select t.ok('demo', 'the other one goes on', (public.fn_act_as_current() ->> 'as_admin')::boolean);
select t.ok('demo', 'until they stop too', not (public.fn_act_as_stop() ->> 'active')::boolean);
reset role;
update public.purchase_orders set notes = 'changed by a visitor' where id = t.id('po');
-- an order with its versions is gone, as nobody could do it in the app
alter table ops.order_revision disable trigger trg_10_append_only;
delete from public.purchase_orders where id = (select id from public.purchase_orders where order_no = 'PO-2');
alter table ops.order_revision enable trigger trg_10_append_only;
update public.purchase_orders set notes = 'changed again' where id = t.id('po');
delete from public.shipments where id = t.id('SHIP-1');
delete from public.step_assignments where step_id = t.id('s_docs');
update public.departments set display_order = 90;
delete from goods_services.goods_services where organization_uid = (select org_uid from core.organizations where organization_id = t.id('NILE')) and item_code = 'BAGS';
update core.organizations set legal_name_en = 'Visited' where organization_id = t.id('NILE');
insert into core.demo_change (table_name, op, row_key) values ('public.table_that_went', 'I', '{}');
select t.ok('demo', 'a visitor edits like a manager', (select count(*) > 30 from core.demo_change) and (select notes = 'changed again' from public.purchase_orders where id = t.id('po')), (select count(*)::text from core.demo_change));
select t.ok('demo', 'no text of a visitor waits for the paid translation', not exists (select 1 from public.record_texts where typed = 'ملاحظة الزائر'));
-- meanwhile somebody with a password works in the same organization, also on what the visitor made
select set_config('request.jwt.claims', '{}', false), set_config('request.jwt.claim.sub', '', false), set_config('byk.ctx', '', false);
update public.purchase_orders set order_date = '2026-12-09' where id = t.id('po');
update public.purchase_orders set order_date = '2026-12-09' where id = t.id('visitor po');

set role authenticated;
select t.as_person('platform');
select t.ok('demo', 'the settings tell how much waits', (public.fn_demo_state() ->> 'changes')::int > 30 and public.fn_demo_state() ->> 'reset_at' is null);
select t.ok('demo', 'a portal admin resets the demo', public.fn_demo_reset() > 30);
select t.ok('demo', 'and sees when', (public.fn_demo_state() ->> 'changes')::int = 0 and public.fn_demo_state() ->> 'reset_at' is not null);
select t.ok('demo', 'a second reset finds nothing', public.fn_demo_reset() = 0);
reset role;
select t.ok('demo', 'the triggers work again', current_setting('session_replication_role') = 'origin');
select t.ok('demo', 'work of others on a changed order stays, the change of the visitor goes', (select order_date = '2026-12-09' and notes is distinct from 'changed again' from public.purchase_orders where id = t.id('po')));
set session_replication_role = replica;
update public.purchase_orders o set order_date = w.order_date, updated_at = w.updated_at from po_was w where o.id = t.id('po');
delete from ops.order_revision where po_id = t.id('po') and created_by is null; -- the versions of the other person's work
set session_replication_role = origin;
select t.demo_look('after');
select t.ok('demo', 'after the reset every table is as before: ' || b.tbl, false, 'differs')
from t.demo_print b join t.demo_print a on a.tbl = b.tbl and a.moment = 'after' where b.moment = 'before' and a.hash <> b.hash;
select t.ok('demo', 'tables compared after the reset: ' || count(*), count(*) > 250) from t.demo_print where moment = 'after';

-- an organization that a visitor made and somebody outside the demo now works with
set role authenticated;
select pg_temp.comes_in('otp');
select t.keep('visitor two', (public.fn_request_stakeholder('Visitor Two', '199999992', 'EG', 'VENDOR')->>'id')::uuid);
select t.as_person('platform');
reset role;
insert into core.organization_partners (organization_uid, partner_uid) select o.org_uid, v.org_uid from core.organizations o, core.organizations v where o.organization_id = t.id('OTHER') and v.organization_id = t.id('visitor two');
select t.ok('demo', 'who works with somebody outside the demo sees nothing of it', core.fn_demo_sharers(t.id('visitor two')) = '{}');
set role authenticated;
select public.fn_demo_reset();
reset role;
select t.ok('demo', 'it stays on their list and leaves the list of the demo', (select count(*) = 1 from core.organization_partners p join core.organizations v on v.org_uid = p.partner_uid where v.organization_id = t.id('visitor two')));
-- every 48 hours: also what people with a password and a portal admin at work changed
create function pg_temp.signs_in(k text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', t.id(k), 'role', 'authenticated', 'aal', 'aal2', 'session_id', gen_random_uuid(), 'amr', json_build_array(json_build_object('method', 'password')))::text, false),
    set_config('request.jwt.claim.sub', t.id(k)::text, false), set_config('byk.ctx', '', false), set_config('byk.demo', '', false) $$;
create function pg_temp.script() returns void language sql as $$
  select set_config('request.jwt.claims', '{}', false), set_config('request.jwt.claim.sub', '', false), set_config('byk.ctx', '', false), set_config('byk.demo', '', false) $$;
select pg_temp.script();
update public.purchase_orders set notes = 'starting point' where id = t.id('po');
select t.ok('demo', 'what a script writes is the starting point', not exists (select 1 from core.demo_change));
insert into core.organization_partners (organization_uid, partner_uid) select o.org_uid, v.org_uid from core.organizations o, core.organizations v where o.organization_id = t.id('NILE') and v.organization_id = t.id('OTHER') on conflict do nothing;
select t.ok('demo', 'a Portal Customer that only a demo organization has on its list', core.fn_demo_org_ours((select org_uid::text from core.organizations where organization_id = t.id('OTHER'))) and core.portal_account(t.id('OTHER')) = 'customer');
create temp table admin_was as select full_name, updated_at from public.users where id = t.id('platform');
truncate t.demo_print;
select t.demo_look('before');
set role authenticated;
select pg_temp.signs_in('manager');
select t.ship('PASSWORD-SHIP');
reset role;
update public.purchase_orders set notes = 'tested' where id = t.id('po');
set role authenticated;
select t.keep('password vendor', (public.fn_request_stakeholder('Password Vendor', '199999995', 'EG', 'VENDOR')->>'id')::uuid);
select pg_temp.signs_in('other_manager');
reset role;
with x as (insert into public.shipments (tenant_id, template_id, module_id, reference) values (t.id('OTHER'), t.id('template'), t.id('module'), 'NOT-DEMO') returning id) select t.keep('NOT-DEMO', id) from x;
select t.ok('demo', 'what people with a password change in the demo waits for the reset', (select count(*) > 5 and bool_and(not by_visitor) from core.demo_change));
select t.ok('demo', 'and keeps its own work', not exists (select 1 from core.demo_change c where c.row_key ->> 'id' = t.id('NOT-DEMO')::text or t.id('OTHER')::text in (c.old_row ->> 'tenant_id', c.new_row ->> 'tenant_id')));
select pg_temp.signs_in('platform');
update public.shipments set incoterm = 'FOB' where id = t.id('NOT-DEMO');
update public.users set full_name = 'At WORK' where id = t.id('platform');
select t.ok('demo', 'nor is the work of a portal admin elsewhere, or their own profile', not exists (select 1 from core.demo_change c where c.table_name = 'public.users' or c.row_key ->> 'id' = t.id('NOT-DEMO')::text));
update public.users set is_active = false where id = t.id('seller');
select t.ok('demo', 'a portal admin who changes a demo organization is', exists (select 1 from core.demo_change c where c.table_name = 'public.users' and c.row_key ->> 'id' = t.id('seller')::text));
select pg_temp.script();
select t.ok('demo', 'not due the day between', core.fn_demo_reset_job('2026-12-30 03:00+00') is null and exists (select 1 from core.demo_change));
select t.ok('demo', 'nor before it began', core.fn_demo_reset_job('2026-12-27 03:00+00') is null);
select t.ok('demo', 'every 48 hours, over the end of a month and a year', core.fn_demo_next('2026-12-27 20:00+00') = '2026-12-29 03:00+00' and core.fn_demo_next('2026-12-29 03:00+00') = '2026-12-31 03:00+00' and core.fn_demo_next('2026-12-31 04:00+00') = '2027-01-02 03:00+00');
select t.ok('demo', 'the reset by itself', core.fn_demo_reset_job('2026-12-31 03:00+00') > 5);
select t.ok('demo', 'is written down, with a copy of what went', (select r.automatic and r.by_user is null and r.changes > 5 and exists (select 1 from core.demo_copy c where c.reset_id = r.id and c.op = 'I' and c.row ->> 'reference' = 'PASSWORD-SHIP') from core.demo_reset r order by r.id desc limit 1));
select t.ok('demo', 'it does not run twice', core.fn_demo_reset_job(now()) is null);
delete from public.shipments where id = t.id('NOT-DEMO');
select t.ok('demo', 'the profile of the portal admin stays', (select full_name = 'At WORK' from public.users where id = t.id('platform')));
set session_replication_role = replica;
update public.users u set full_name = w.full_name, updated_at = w.updated_at from admin_was w where u.id = t.id('platform');
set session_replication_role = origin;
select t.ok('demo', 'orders, shipments and people are back', (select notes = 'starting point' from public.purchase_orders where id = t.id('po')) and (select is_active from public.users where id = t.id('seller'))
  and not exists (select 1 from public.shipments where id = t.id('PASSWORD-SHIP')) and not exists (select 1 from core.organizations where organization_id = t.id('password vendor')));
select t.demo_look('after');
select t.ok('demo', 'what the 48 hours leave different: ' || b.tbl, false, 'differs')
from t.demo_print b join t.demo_print a on a.tbl = b.tbl and a.moment = 'after' where b.moment = 'before' and a.hash <> b.hash;
set role authenticated;
select pg_temp.comes_in('otp');
select t.refused('demo', 'a visitor cannot ask for the list of demos', 'select * from public.fn_demo_list()', 'permission denied');
reset role;
select core.fn_demo_offer(t.id('manager'), false);
select t.ok('demo', 'taken off the page, it is an ordinary account again', not exists (select 1 from public.fn_demo_list()) and (select raw_app_meta_data ->> 'demo' is null from auth.users where id = t.id('manager')));
-- without the demo a shipment is shared with Portal Customers only
set role authenticated;
select t.as_person('manager');
select t.ship('PLAIN-SHIP');
select t.keep('plain vendor', (public.fn_request_stakeholder('Plain Vendor', '199999994', 'EG', 'VENDOR')->>'id')::uuid);
reset role;
update public.shipments set counterparty_id = t.id('plain vendor') where id = t.id('PLAIN-SHIP');
select t.ok('demo', 'outside the demo an external organization is no party', not exists (select 1 from public.shipment_parties where organization_id = t.id('plain vendor')));
set role authenticated;
select public.fn_act_as_start(t.id('plain vendor'), 'VND');
select t.ok('demo', 'and acting for it lists no shipments', public.fn_act_as_records() = '{"shipments": [], "orders": []}');
select public.fn_act_as_stop();
reset role;
