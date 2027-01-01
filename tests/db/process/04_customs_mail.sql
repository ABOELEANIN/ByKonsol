-- Customs (invoice, ICD import declaration, ECD export declaration) and e-mails that the app sends for a shipment.
insert into public.modules (code, name, direction, scope, family) values ('CST', 'Customs', 'INBOUND', 'FOREIGN', 'COMPLIANCE');
-- a customs office inland, and two ports
insert into md.unl (tenant_id, row_key, unl_code, unl_name, cnt_code, cnt_name, active, seaport, airport, customs_office, import_filing, export_filing, loading, discharge, transport_modes, customs_office_type)
select t.id('BYK'), c, c, n, 'EG', 'Egypt', true, s, not s, true, true, true, true, true, m, 'Port' from (values ('EGALY', 'Alexandria', true, 'Sea, Road'), ('EGCAI', 'Cairo', false, 'Air, Road'), ('EGSOK', 'Sokhna Port', true, 'Sea, Road')) v (c, n, s, m) on conflict (unl_code) do nothing;
set role authenticated;
select t.as_person('manager');
select t.refused('customs', 'nothing while the module is off', 'select public.fn_cst_declaration_save(''{}'')', 'switched off');
select t.as_person('purchaser');
select t.refused('customs', 'an internal user does not switch it on', 'select public.fn_module_save(''CST'', true)', 'Only the Logistics Manager');
select t.as_person('manager');
select public.fn_module_save('CST', true);
select public.fn_module_save(c, true) from unnest(array['BWH', 'TRN', 'EXT', 'REX', 'RIM']) c;

create temp table inv as select public.fn_invoice_save(jsonb_build_object('invoice_no', 'INV-1', 'seller_org_uid', t.org('DELTA'), 'direction', 'PURCHASE', 'invoice_date', '2026-12-05', 'currency', 'usd',
  'lines', jsonb_build_array(jsonb_build_object('description', 'Flour', 'quantity', 1000, 'uom', 'KG', 'unit_price', 0.4)))) as j;
select t.keep('invoice', (j->>'id')::uuid), t.keep('invoice_line', (j->'lines'->0->>'id')::uuid) from inv;
select t.ok('customs', 'the invoice line is worth quantity times price', (select (j->'lines'->0->>'line_value')::numeric = 400 from inv));
select t.refused('customs', 'an invoice needs a number', 'select public.fn_invoice_save(''{"direction": "PURCHASE"}'')', 'invoice number');
select t.ok('customs', 'the invoice shows the name of its seller', (select j->>'other_name' = 'Delta Mills' from inv));
select t.refused('customs', 'a purchase invoice needs its seller', 'select public.fn_invoice_save(''{"invoice_no": "I2"}'')', 'Choose the seller');
select t.refused('customs', 'a sales invoice needs its buyer', format('select public.fn_invoice_save(''{"invoice_no": "I2", "direction": "SALE", "seller_org_uid": "%s"}'')', t.org('DELTA')), 'Choose the buyer');
select t.refused('customs', 'the seller is one of the external organizations', 'select public.fn_invoice_save(''{"invoice_no": "I2", "seller_org_uid": "EGX99999999"}'')', 'from your list');
select t.refused('customs', 'and quantities', 'select public.fn_invoice_save(''{"invoice_no": "I2", "seller_org_uid": "' || t.org('DELTA') || '", "lines": [{"description": "x", "quantity": 0}]}'')', 'enter the quantity');

create function pg_temp.icd(extra jsonb) returns jsonb language sql as $$
  select public.fn_cst_declaration_save(jsonb_build_object('decl_type', 'ICD', 'currency', 'USD', 'fx_rate', 50, 'lines', jsonb_build_array(jsonb_build_object(
    'hs_code', '110100', 'description', 'Flour', 'quantity', 1000, 'uom', 'KG', 'customs_value', 20000,
    'invoice_links', jsonb_build_array(jsonb_build_object('invoice_line_id', t.id('invoice_line'), 'quantity', 1000, 'value', 400))))) || extra) $$;
create temp table decl as select pg_temp.icd('{"acid_no": "1234567890123456789", "status": "LODGED", "customs_office": "EGCAI", "discharge_place": "EGALY"}') as j;
select t.keep('icd', (j->>'id')::uuid) from decl;
select t.ok('customs', 'the import declaration is saved with its ACID and the invoice line', (select j->>'acid_no' = '1234567890123456789' and j->'lines'->0->'invoice_links'->0->>'invoice_no' = 'INV-1' from decl));
select t.ok('customs', 'VAT is 14% of value plus duty', (select v.amount = round((20000 + d.amount) * 0.14, 2) from cst.declaration_tax v join cst.declaration_tax d on d.line_id = v.line_id and d.tax_type = 'DUTY'
  join cst.declaration_line l on l.id = v.line_id where v.tax_type = 'VAT' and l.declaration_id = t.id('icd')));
select t.refused('customs', 'an ACID number has 19 digits', 'select pg_temp.icd(''{"acid_no": "123"}'')', '19 digits');
select t.refused('customs', 'no lodging without the ACID number', 'select pg_temp.icd(''{"status": "LODGED"}'')', 'ACID number before');
select t.refused('customs', 'an export declaration needs the UCRD number', 'select public.fn_cst_declaration_save(''{"decl_type": "ECD", "status": "LODGED"}'')', 'UCRD number');
select t.refused('customs', 'an export declaration takes no purchase invoice', 'select pg_temp.icd(''{"decl_type": "ECD"}'')', 'sales invoice lines');
select t.refused('customs', 'an HS code on every line', 'select public.fn_cst_declaration_save(''{"lines": [{"quantity": 1}]}'')', 'HS code');
select t.refused('customs', 'a declared invoice line cannot disappear', format('select public.fn_invoice_save(''{"id": "%s", "invoice_no": "INV-1", "seller_org_uid": "%s", "lines": []}'')', t.id('invoice'), t.org('DELTA')), 'linked to a customs declaration');
select t.as_person('other_manager');
select public.fn_module_save('CST', true);
select t.ok('customs', 'another organization does not see the declaration', public.fn_cst_declaration_get(t.id('icd')) is null and not exists (select 1 from cst.declaration));
select t.refused('customs', 'or change it', format('select public.fn_cst_declaration_save(''{"id": "%s"}'')', t.id('icd')), 'not found|row-level security');
select t.refused('customs', 'or use the invoice', 'select pg_temp.icd(''{}'')', 'links only to');
reset role;

-- E-mail: queued by the app, sent by a fake sender with the shared secret
select vault.create_secret('test-secret', 'email_sync_secret');
insert into public.organization_mailboxes (id, organization_id, function_id, email_address, provider, credentials_secret_id)
select t.keep('mailbox', gen_random_uuid()), t.id('NILE'), f.id, 'inbound@example.com', 'imap', vault.create_secret('x', 'mailbox-test')
from public.functions f where f.organization_id = t.id('NILE') and f.module_code::text = 'FIN';
set role authenticated;
select t.as_person('manager');
select t.ship('SHIP-4');
select public.fn_set_my_step_status(t.ss('SHIP-4', 's_docs'), 'COMPLETED');
reset role;
create function t.fn_of(k text) returns uuid language sql stable as $$ select function_id from public.organization_mailboxes where id = t.id(k) $$;
select t.keep('mail', public.fn_agent_email_request(t.id('NILE'), t.fn_of('mailbox'), 'agent-1', 'ask release', 'Release SHIP-4?', '<p>Please confirm</p>', t.id('SHIP-4'), null,
  (select n.id from public.workflow_nodes n where n.step_id = t.id('s_approve') and n.version = 1)));
select t.refused('e-mail', 'no e-mail about the shipment of another organization', format('select public.fn_agent_email_request(%L, %L, ''a'', ''i'', ''s'', ''b'', %L)', t.id('OTHER'), t.fn_of('mailbox'), t.id('SHIP-4')), 'mailbox|another company');
select t.refused('e-mail', 'the queue opens only with the secret', 'select public.fn_agent_email_jobs(''wrong'')', 'not allowed');
select t.ok('e-mail', 'the sender takes the job', (select count(*) = 1 from public.fn_agent_email_jobs('test-secret')));
select t.ok('e-mail', 'a second sender gets nothing', (select count(*) = 0 from public.fn_agent_email_jobs('test-secret')));
select public.fn_agent_email_sent('test-secret', t.id('mail'), null, 'server busy');
select t.ok('e-mail', 'a failed e-mail goes back to the queue', (select status = 'queued' and last_error = 'server busy' from public.agent_email_outbox where id = t.id('mail')));
select public.fn_agent_email_jobs('test-secret');
select t.keep('agent_thread', (public.fn_agent_email_sent('test-secret', t.id('mail'), '{"message_id": "m1", "from": "inbound@example.com", "to": ["customer@example.com"], "subject": "Release SHIP-4?", "text": "Please confirm"}')->>'agent_thread')::uuid);
select t.ok('e-mail', 'a sent e-mail is on the shipment', exists (select 1 from public.shipment_email_links where shipment_id = t.id('SHIP-4')));
select public.fn_email_sync_save('test-secret', 'shared', t.id('mailbox'), '[{"key": "k1", "message_id": "m2", "in_reply_to": "m1", "from": "stranger@example.net", "text": "yes", "date": "2099-01-01"}]', '{}');
select t.ok('e-mail', 'an answer from a person who was not asked goes to people', (select status = 'escalated' and reply_message_id is null from public.agent_email_threads where id = t.id('agent_thread')));
select public.fn_email_sync_save('test-secret', 'shared', t.id('mailbox'), '[{"key": "k2", "message_id": "m3", "in_reply_to": "m1", "from": "Customer@example.com", "text": "yes", "date": "2099-01-02"}]', '{}');
select t.ok('e-mail', 'the answer of the person who was asked is read', (select status = 'reply_received' from public.agent_email_threads where id = t.id('agent_thread')));
update public.agent_email_threads set status = 'reply_received' where id = t.id('agent_thread');
select t.ok('e-mail', 'an unsure answer goes to a person', (select public.fn_agent_reply_result('test-secret', t.id('agent_thread'), '{"decision": "approve", "confidence": 0.4, "summary": "maybe"}')->>'status') = 'escalated');
select t.ok('e-mail', 'and leaves the step open', t.status('SHIP-4', 's_approve') = 'PENDING');
update public.agent_email_threads set status = 'reply_received' where id = t.id('agent_thread');
select public.fn_agent_reply_result('test-secret', t.id('agent_thread'), '{"decision": "approve", "confidence": 0.95, "summary": "released"}');
select t.ok('e-mail', 'a clear yes completes the approval and opens the next step', t.status('SHIP-4', 's_approve') = 'COMPLETED' and t.status('SHIP-4', 's_unload') = 'PENDING');

-- Registration: a new organization can work at once, but its first person gets no manager rights
insert into auth.users (id, email, email_confirmed_at, aud, role) values (t.keep('newcomer', gen_random_uuid()), 'new@example.com', now(), 'authenticated', 'authenticated');
set role authenticated;
select t.as_person('newcomer');
select t.ok('registration', 'before it registers a new sign-in sees nothing', not exists (select 1 from public.shipments) and not exists (select 1 from public.purchase_orders) and not exists (select 1 from core.organizations));
select public.fn_signup_save('{"full_name": "New Person", "phone": "+201000000000", "organization_name": "Brand New Org", "country_code": "EG", "operating_regime": "MNLD", "org_type": "MFT", "legal_structure_other": "Branch of a foreign company", "tax_id": "555666777", "modules": ["FIN"]}');
select t.ok('registration', 'the organization is made at once', public.fn_signup_submit()->>'state' = 'member');
select t.as_person('newcomer');
select t.ok('registration', 'its person is an internal user', public.me_role() = 'stakeholder_user');
select t.refused('registration', 'who switches no modules on', 'select public.fn_module_save(''CST'', true)', 'Only the Logistics Manager');
reset role;
select t.ok('registration', 'the organization has its row in public.tenants', exists (select 1 from public.tenants x join public.users u on u.tenant_id = x.id where u.id = t.id('newcomer')));
