-- An external organization becomes a Portal Customer (docs/adr/0053): its request, the plan the window shows, the Logistics Manager, and the answer on the page CONNECTIONS.
reset role;
insert into t.ids select 'gu_' || lower(right(n, 4)), core.org_create(n, x, 'EG') from (values ('Guided Grow', '900100001'), ('Guided None', null)) v (n, x);
insert into core.partner_code_link (organization_uid, internal_code, partner_uid, prt_type)
  select n.org_uid, right(g.legal_name_en, 4), g.org_uid, 'VND' from core.organizations g, core.organizations n where g.legal_name_en like 'Guided %' and n.organization_id = t.id('NILE');
insert into public.tenant_stakeholders (tenant_id, stakeholder_id, category, approval_status) values (t.id('NILE'), t.id('gu_grow'), 'VENDOR', 'approved');
set session_replication_role = replica;
insert into t.ids values ('gu_admin', md5('gu_admin')::uuid);
insert into auth.users (id, email, aud, role) values (t.id('gu_admin'), 'gu_admin@example.com', 'authenticated', 'authenticated');
insert into public.users (id, tenant_id, role, full_name, email, username, portal_role) values (t.id('gu_admin'), t.id('gu_grow'), 'ADMIN', 'Guided Admin', 'gu_admin@example.com', 'gu_admin', 'stakeholder_admin');
set session_replication_role = origin;
create function t.gu_told(k text, p text) returns bigint language sql stable security definer as $$ select count(*) from public.workflow_notifications n where t.id(k) = any (n.user_ids) and n.title = p and n.link_page = '/connections' and n.message ~ 'Nile Foods|Guided Grow' $$;
create function t.gu_link() returns public.organization_connections language sql stable security definer as $$ select c from public.organization_connections c where c.to_tenant = t.id('gu_grow') $$;
grant execute on all functions in schema t to public;

set role authenticated;
select t.as_person('gu_admin');
select public.fn_upgrade_request('We grow');
select t.refused('upgrade', 'an External Admin does not see the plan', format('select public.fn_upgrade_plan(%L)', t.id('gu_grow')), 'Only a Portal Admin');
select t.as_person('platform');
select t.ok('upgrade', 'the plan names who lists it and the open request', public.fn_upgrade_plan(t.id('gu_grow')) @> '{"customer": false, "temporary": false, "tax_id": "900100001", "listed_by": ["Nile Foods"], "connections": [], "request": {"by": "Guided Admin", "note": "We grow"}}', public.fn_upgrade_plan(t.id('gu_grow'))::text);
select t.ok('upgrade', 'an organization without a Tax ID of its own is told', (public.fn_upgrade_plan(t.id('gu_none')) ->> 'temporary')::boolean);
select t.refused('upgrade', 'an organization that is not there', format('select public.fn_upgrade_plan(%L)', gen_random_uuid()), 'Organization not found');
select t.ok('upgrade', 'the search says the same of both', (select jsonb_object_agg(x ->> 'name', x -> 'temporary') from jsonb_array_elements(public.fn_portal_company_candidates('Guided')) x) = '{"Guided Grow": false, "Guided None": true}', public.fn_portal_company_candidates('Guided')::text);
select t.ok('upgrade', 'and finds it by its Tax ID', jsonb_array_length(public.fn_portal_company_candidates('900100001')) = 1);
select t.ok('upgrade', 'it becomes a Portal Customer', (public.fn_make_portal_company(t.id('gu_grow'), 'customer') ->> 'connection_requests')::int = 1);
select t.ok('upgrade', 'its request is answered with it', not exists (select 1 from public.fn_upgrade_requests() r where r.organization_id = t.id('gu_grow') and r.status = 'pending') and exists (select 1 from public.fn_upgrade_requests() r where r.organization_id = t.id('gu_grow') and r.status = 'approved' and r.tax_id = '900100001'));
select t.ok('upgrade', 'the plan shows the connection that waits', public.fn_upgrade_plan(t.id('gu_grow')) @> '{"customer": true, "request": null, "connections": [{"name": "Nile Foods", "status": "pending"}]}', public.fn_upgrade_plan(t.id('gu_grow'))::text);
select t.ok('connections', 'nobody is told before there is a manager', t.gu_told('gu_admin', 'Connection requests wait for your answer') = 0);
select public.fn_set_logistics_manager(t.id('gu_grow'), t.id('gu_admin'));
select t.ok('connections', 'the new Logistics Manager is told', t.gu_told('gu_admin', 'Connection requests wait for your answer') = 1);

select t.as_person('manager');
select t.refused('connections', 'the organization that asked does not answer', format('select public.fn_connection_decide(%L, true)', (t.gu_link()).id), 'that was asked');
select t.as_person('gu_admin');
select t.ok('connections', 'the page shows it', public.fn_connections_mine() @> '[{"company": "Nile Foods", "status": "pending", "direction": "incoming", "can_decide": true, "relation": "VENDOR", "tax_id": "100000001"}]', public.fn_connections_mine()::text);
select t.refused('connections', 'an answer that says nothing', format('select public.fn_connection_decide(%L, null)', (t.gu_link()).id), 'Choose accept or decline');
select t.ok('connections', 'it declines with a reason', public.fn_connection_decide((t.gu_link()).id, false, 'Not yet') = 'rejected');
select t.ok('connections', 'the reason is kept', (t.gu_link()).decision_note = 'Not yet');
select t.ok('connections', 'the other organization is told', t.gu_told('manager', 'Your connection request was declined') = 1);
select t.ok('connections', 'and later accepts', public.fn_connection_decide((t.gu_link()).id, true) = 'approved');
select t.ok('connections', 'and that is told too', t.gu_told('manager', 'Your connection request was accepted') = 1);
select t.refused('connections', 'an accepted one is not answered again', format('select public.fn_connection_decide(%L, false)', (t.gu_link()).id), 'already accepted');
reset role;
