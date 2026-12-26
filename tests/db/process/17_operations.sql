-- What the other files leave out of the list of operations (matrix.txt): repeated, broken off halfway, wrong input, history.
set client_min_messages = warning;

-- every row of these tables, as one value
create function t.state(tables text[]) returns text language plpgsql as $$
declare x text; one text; every text := '';
begin
  foreach x in array tables loop
    execute format('select md5(coalesce(string_agg(r::text, '','' order by r::text), '''')) from %s r', x) into one;
    every := every || one;
  end loop;
  return md5(every);
end $$;
create function t.broken() returns trigger language plpgsql as $$ begin raise exception 'the disk is full'; end $$;
-- The statement fails while it writes to the table `broken`: the person is told, nothing of it stays, and it works afterwards.
create function t.breaks(what text, person text, sql text, broken text, tables text[]) returns void language plpgsql as $$
declare before text := t.state(tables); told text := 'nothing'; start bigint := (select coalesce(max(id), 0) from audit.change_log);
begin
  perform t.as_person(person);
  execute format('create trigger zzz_broken after insert or update or delete on %s for each row execute function t.broken()', broken);
  begin
    execute sql;
  exception when others then told := sqlerrm;
  end;
  execute format('drop trigger zzz_broken on %s', broken);
  perform t.ok('halfway', what || ': the person is told', told ~ 'the disk is full', told);
  perform t.ok('halfway', what || ': nothing of it stays', t.state(tables) = before);
  execute sql;
  perform t.ok('afterwards', what, t.state(tables) <> before);
  perform t.ok('who did it', what, exists (select 1 from audit.change_log c where c.id > start and c.actor = t.id(person) and c.table_name = any (tables)),
    (select string_agg(distinct c.table_name || ' by ' || coalesce(c.actor::text, 'nobody'), ', ') from audit.change_log c where c.id > start));
end $$;
create function t.order_sql(kind text, no text, partner text) returns text language sql as $$
  select format('select public.fn_save_orders(%L, %L)', kind, jsonb_build_array(jsonb_build_object('order_no', no, 'order_date', '2026-12-11', 'stakeholder_id', t.id(partner),
    'lines', jsonb_build_array(jsonb_build_object('line_no', 1, 'item_code', 'FLOUR', 'description_en', 'Flour', 'uom', 'KG', 'qty', 10, 'unit_price', 1))))) $$;

-- orders
select t.breaks('save an order', 'purchaser', t.order_sql('PO', 'PO-M1', 'DELTA'), 'public.purchase_order_lines', '{public.purchase_orders,public.purchase_order_lines}');
select t.keep('po_m1', id) from public.purchase_orders where order_no = 'PO-M1';
select t.as_person('purchaser');
select t.refused('wrong input', 'cancel an order that does not exist', 'select public.fn_set_order_cancelled(''PO'', gen_random_uuid(), true)', 'Order not found');
select t.breaks('cancel an order', 'purchaser', format('select public.fn_set_order_cancelled(''PO'', %L, true)', t.id('po_m1')), 'public.purchase_orders', '{public.purchase_orders,public.purchase_order_lines}');
select t.ok('works', 'a cancelled order says so', (select status = 'cancelled' from public.purchase_orders where id = t.id('po_m1')));
select public.fn_set_order_cancelled('PO', t.id('po_m1'), true);
select t.ok('again', 'cancelling an order twice leaves it cancelled', (select status = 'cancelled' from public.purchase_orders where id = t.id('po_m1')));
select public.fn_set_order_cancelled('PO', t.id('po_m1'), false);

-- order links
select t.as_person('delta_manager');
do $$ begin execute t.order_sql('SO', 'SO-M1', 'NILE'); end $$;
select t.keep('so_m1', id) from public.sales_orders where order_no = 'SO-M1';
select t.refused('wrong input', 'link an order that is not one''s own', format('select public.fn_order_link(''PO'', %L, %L)', t.id('po_m1'), t.id('po_m1')), 'Choose one of your own');
select t.breaks('link two orders', 'delta_manager', format('select public.fn_order_link(''PO'', %L, %L)', t.id('po_m1'), t.id('so_m1')), 'public.order_links', '{public.order_links}');
select public.fn_order_link('PO', t.id('po_m1'), t.id('so_m1'));
select t.ok('again', 'linking two orders twice gives one link', (select count(*) = 1 from public.order_links where my_order = t.id('so_m1') and other_order = t.id('po_m1')));

-- a new external organization, with an order that waits for it
select t.as_person('purchaser');
select t.keep('vendor_m', (public.fn_request_stakeholder('Matrix Vendor', '100000019', 'EG', 'VENDOR')->>'id')::uuid);
do $$ begin execute t.order_sql('PO', 'PO-M2', 'vendor_m'); end $$;
select t.as_person('manager');
select t.refused('wrong input', 'approve an external organization that nobody asked for', 'select public.fn_decide_stakeholder(gen_random_uuid(), true)', 'was not found');
select t.breaks('approve an external organization', 'manager', format('select public.fn_decide_stakeholder(%L, true)', t.id('vendor_m')), 'public.purchase_orders', '{core.organization_partners,public.purchase_orders}');
select public.fn_decide_stakeholder(t.id('vendor_m'), true);
select t.ok('again', 'approving an external organization twice leaves it approved, once', (select count(*) = 1 and bool_and(approval_status = 'approved') from public.tenant_stakeholders where stakeholder_id = t.id('vendor_m')));

-- shipments
select t.as_person('manager');
select t.refused('wrong input', 'start a shipment that does not exist', 'select public.fn_shipment_start(gen_random_uuid())', 'Shipment not found');
insert into public.shipments (id, tenant_id, template_id, module_id, reference, incoterm)
values (t.keep('SHIP-M1', gen_random_uuid()), t.id('NILE'), t.id('template'), t.id('module'), 'SHIP-M1', 'FOB');
select public.fn_shipment_orders_save(t.id('SHIP-M1'), array[t.id('PO-UP')]);
select t.goods('SHIP-M1');
create function t.flow_tables() returns text[] language sql immutable as $$
  select '{public.shipments,public.shipment_steps,public.shipment_flow,public.workflow_events,public.form_records,public.form_counters}'::text[] $$;
select t.breaks('start a shipment', 'manager', format('select public.fn_shipment_start(%L)', t.id('SHIP-M1')), 'public.shipment_steps', t.flow_tables());
select t.as_person('purchaser');
select t.refused('wrong input', 'an unknown state of a step', format('select public.fn_set_my_step_status(%L, ''DONE'')', t.ss('SHIP-M1', 's_docs')), 'Invalid status');
select t.refused('wrong input', 'a form for a step that does not exist', 'select public.fn_submit_record(gen_random_uuid(), ''{}'')', 'Step not found');
select t.breaks('send in a form', 'purchaser', format('select public.fn_submit_record(%L, ''{"note": "x"}'')', t.ss('SHIP-M1', 's_docs')), 'public.form_records', t.flow_tables());
select t.keep('form_m1', id) from public.form_records where shipment_step_id = t.ss('SHIP-M1', 's_docs');
select public.fn_submit_record(t.ss('SHIP-M1', 's_docs'), '{"note": "y"}');
select t.ok('again', 'a form sent in twice is kept twice, the next number follows the first and none is lost',
  (select count(*) = 2 and max(substr(data->>'file_no', 3)::int) - min(substr(data->>'file_no', 3)::int) = 1 from public.form_records where shipment_step_id = t.ss('SHIP-M1', 's_docs')));
select t.breaks('complete a step', 'purchaser', format('select public.fn_set_my_step_status(%L, ''COMPLETED'')', t.ss('SHIP-M1', 's_docs')), 'public.workflow_events', t.flow_tables());
select public.fn_set_my_step_status(t.ss('SHIP-M1', 's_docs'), 'COMPLETED');
select t.ok('again', 'completing a step twice opens the next one once', t.status('SHIP-M1', 's_approve') = 'PENDING' and (select count(*) = 1 from public.workflow_events e
  join public.workflow_nodes n on n.id = e.node_id where e.shipment_id = t.id('SHIP-M1') and e.kind = 'ENTERED' and n.step_id = t.id('s_approve')));
select t.refused('wrong input', 'cancel a shipment that does not exist', 'select public.fn_run_cancel(gen_random_uuid())', 'Shipment not found');
select t.breaks('cancel a shipment', 'manager', format('select public.fn_run_cancel(%L, ''no longer needed'')', t.id('SHIP-M1')), 'public.workflow_events', t.flow_tables());

-- a start signal from another app
select t.breaks('start by a signal', 'platform', 'select public.fn_flow_webhook_start(''hook-1'', ''K-M1'', ''{"reference": "HOOK-M1", "order_no": "PO-UP", "lines": [{"line_no": 1, "qty": 1}]}'')', 'public.shipment_steps', t.flow_tables());

-- customs
create function t.invoice_sql(no text, more jsonb default '{}') returns text language sql as $$
  select format('select public.fn_invoice_save(%L)', jsonb_build_object('invoice_no', no, 'direction', 'PURCHASE', 'seller_org_uid', t.org('DELTA'), 'invoice_date', '2026-12-11', 'currency', 'USD',
    'lines', jsonb_build_array(jsonb_build_object('description', 'Flour', 'quantity', 10, 'uom', 'KG', 'unit_price', 1))) || more) $$;
create function t.customs_tables() returns text[] language sql immutable as $$
  select '{ops.commercial_invoice,ops.commercial_invoice_line,cst.acid,cst.declaration,cst.declaration_line,cst.declaration_line_invoice,cst.declaration_tax}'::text[] $$;
select t.breaks('save an invoice', 'purchaser', t.invoice_sql('INV-M1'), 'ops.commercial_invoice_line', t.customs_tables());
select t.keep('inv_m1', id) from ops.commercial_invoice where invoice_no = 'INV-M1';
do $$ begin execute t.invoice_sql('INV-M2'); end $$;
select t.refused('again', 'the same invoice of the same seller twice', t.invoice_sql(' inv-m2'), 'already have an invoice');
do $$ begin execute t.invoice_sql('INV-M2', jsonb_build_object('seller_org_uid', t.org('vendor_m'))); end $$;
do $$ begin execute t.invoice_sql('INV-M2', jsonb_build_object('direction', 'SALE', 'buyer_org_uid', t.org('DELTA'))); end $$;
select t.ok('works', 'another seller, or a sale, may have the same invoice number', (select count(*) = 3 from ops.commercial_invoice where invoice_no = 'INV-M2'));
set role authenticated;
select t.as_person('other_manager');
select t.refused('no right', 'change the invoice of another organization', t.invoice_sql('INV-M1', jsonb_build_object('id', t.id('inv_m1'))), 'Invoice not found');
reset role;
create function t.declaration_sql(no text, more jsonb default '{}') returns text language sql as $$
  select format('select public.fn_cst_declaration_save(%L)', jsonb_build_object('decl_type', 'ICD', 'declaration_no', no, 'currency', 'USD', 'fx_rate', 50, 'customs_office', 'EGCAI', 'loading_place', 'EGALY', 'discharge_place', 'EGALY', 'lines',
    jsonb_build_array(jsonb_build_object('hs_code', '110100', 'description', 'Flour', 'quantity', 10, 'uom', 'KG', 'customs_value', 500))) || more) $$;
select t.breaks('save a declaration', 'purchaser', t.declaration_sql('D-M1'), 'cst.declaration_tax', t.customs_tables());
select t.refused('again', 'the same declaration number twice', t.declaration_sql('D-M1'), 'already|duplicate');

-- e-mail about a shipment: the sender reports the same e-mail twice, because the first answer got lost on the way
select t.refused('wrong input', 'an e-mail without a text', format('select public.fn_agent_email_request(%L, %L, ''a'', ''i'', ''s'', '' '')', t.id('NILE'), t.fn_of('mailbox')), 'subject and body');
select t.as_person('manager');
select t.ship('SHIP-M2');
select t.keep('mail_m', public.fn_agent_email_request(t.id('NILE'), t.fn_of('mailbox'), 'agent-1', 'ask release', 'Release SHIP-M2?', '<p>Please confirm</p>', t.id('SHIP-M2')));
create function t.sent_sql() returns text language sql as $$
  select format('select public.fn_agent_email_sent(''test-secret'', %L, ''{"message_id": "m-m2", "from": "inbound@example.com", "to": ["customer@example.com"], "subject": "Release SHIP-M2?", "text": "Please confirm"}'')', t.id('mail_m')) $$;
do $$
declare first jsonb; tables text[] := '{public.agent_email_outbox,public.agent_email_threads,public.email_threads,public.email_messages,public.shipment_email_links}'; before text := t.state(tables); told text;
begin
  create trigger zzz_broken after insert on public.agent_email_threads for each row execute function t.broken();
  begin execute t.sent_sql(); exception when others then told := sqlerrm; end;
  drop trigger zzz_broken on public.agent_email_threads;
  perform t.ok('halfway', 'an e-mail that was sent but not recorded: nothing half recorded', told ~ 'the disk is full' and t.state(tables) = before, told);
  execute t.sent_sql() into first;
  perform t.ok('afterwards', 'an e-mail that was sent but not recorded', first->>'status' = 'sent');
end $$;
select t.refused('again', 'the same e-mail is not recorded a second time', t.sent_sql(), 'duplicate key');
select t.ok('again', 'an e-mail reported as sent twice is on the shipment once', (select count(*) = 1 from public.agent_email_threads where shipment_id = t.id('SHIP-M2')));
select t.ok('who did it', 'the e-mail names its agent, its shipment and its time', (select agent_id = 'agent-1' and sent_at is not null from public.agent_email_threads where shipment_id = t.id('SHIP-M2') limit 1));

-- registration: the last step of the decision fails
insert into auth.users (id, email, email_confirmed_at, aud, role) values (t.keep('reg_m', gen_random_uuid()), 'reg_m@example.com', now(), 'authenticated', 'authenticated');
select t.register('reg_m', 'Matrix Trading', '700000021');
select t.breaks('decide on a registration', 'reg_admin', format('select public.fn_signup_decide(%L, ''LM'')', t.signup('reg_m')), 'public.organization_signups', '{public.organization_signups,public.users,core.organizations}');
select t.refused('again', 'decide on the same registration twice', format('select public.fn_signup_decide(%L, ''LM'')', t.signup('reg_m')), 'already');

-- goods, a recipe, and an import that comes into custody
create function t.good_sql(code text, more jsonb default '{}') returns text language sql as $$
  select format('select public.fn_item_save(%L, %L, true)', t.id('NILE'), jsonb_build_object('item_code', code, 'description', 'Good ' || code, 'base_uom', 'KG', 'is_manufacturable', true) || more) $$;
create function t.goods_tables() returns text[] language sql immutable as $$
  select '{goods_services.goods_services,goods_services.recipe,goods_services.recipe_line,goods_services.lot}'::text[] $$;
select t.breaks('save a good', 'manager', t.good_sql('M-BREAD'), 'goods_services.goods_services', t.goods_tables());
select t.ok('works', 'a good is saved with its unit', (select base_uom = 'KG' and status = 'ACTIVE' from goods_services.goods_services where item_code = 'M-BREAD'));
select t.refused('again', 'the same goods code twice', t.good_sql('m-bread'), 'already exists');
select t.refused('wrong input', 'a good without a description', t.good_sql('M-NONE', '{"description": " "}'), 'Description is required');
do $$ begin execute t.good_sql('M-FLOUR'); end $$;
create function t.recipe_sql(qty numeric) returns text language sql as $$
  select format('select public.fn_recipe_save(%L, %L)', t.id('NILE'), jsonb_build_object('item_code', 'M-BREAD', 'lines', jsonb_build_array(jsonb_build_object('component_code', 'M-FLOUR', 'qty', qty)))) $$;
select t.refused('wrong input', 'a recipe with a quantity of 0', t.recipe_sql(0), 'above 0');
do $$ begin execute t.recipe_sql(2); end $$;
create function t.approve_sql() returns text language sql stable security definer as $$
  select format('select public.fn_recipe_status(%L, %s, ''APPROVE'')', t.id('NILE'), (select max(recipe_id) from goods_services.recipe where item_code = 'M-BREAD')) $$;
select t.refused('wrong input', 'an unknown decision on a recipe', replace(t.approve_sql(), 'APPROVE', 'MAYBE'), 'Unknown action');
select t.breaks('approve a recipe', 'manager', t.approve_sql(), 'goods_services.recipe', t.goods_tables());
select t.ok('works', 'an approved recipe says who and when', (select status = 'APPROVED' and approved_at is not null and approved_by is not null from goods_services.recipe where item_code = 'M-BREAD'));
select t.refused('again', 'the same recipe approved twice', t.approve_sql(), 'Only a DRAFT');

create function t.custody_declaration(no text) returns uuid language plpgsql as $$
declare r jsonb;
begin
  execute t.declaration_sql(no, jsonb_build_object('acid_no', '1234567890123456789', 'status', 'RELEASED', 'released_at', '2026-12-12', 'lines',
    jsonb_build_array(jsonb_build_object('item_code', 'M-FLOUR', 'hs_code', '110100', 'description', 'Flour', 'quantity', 10, 'uom', 'KG', 'customs_value', 500, 'origin_country', 'EG')))) into r;
  return (r->>'id')::uuid;
end $$;
select t.as_person('manager');
select t.keep('custody', t.custody_declaration('D-M2')), t.keep('custody_race', t.custody_declaration('D-M3'));
insert into goods_services.site (organization_uid, site_code, name_ar) select org_uid, 'WH1', 'المخزن' from core.organizations where organization_id = t.id('NILE');
create function t.receive_sql(k text) returns text language sql stable as $$
  select format('select public.fn_cmp_icd_receive(%L, %L, ''WH1'')', t.id('NILE'), t.id(k)) $$;
select t.refused('wrong input', 'a declaration that is not released comes into custody', t.receive_sql('icd'), 'must be released');
select t.breaks('take an import into custody', 'manager', t.receive_sql('custody'), 'goods_services.lot', t.goods_tables());
select t.ok('works', 'an import comes into custody with its quantity', (select count(*) = 1 and sum(qty) = 10 from goods_services.lot where lot_no like 'D-M2/%'));
select t.refused('again', 'the same import comes into custody twice', t.receive_sql('custody'), 'already in custody');
select t.as_person('other_manager');
select t.refused('no right', 'save a good for another organization', t.good_sql('M-OTHER'), 'cannot open this organization');
select t.refused('no right', 'approve a recipe of another organization', t.approve_sql(), 'cannot open this organization');
select t.refused('no right', 'take the import of another organization into custody', t.receive_sql('custody_race'), 'cannot open this organization');

-- a document
select t.as_person('manager');
insert into public.documents (id, shipment_step_id, tenant_id, name, storage_path, uploaded_by)
values (t.keep('doc_m', gen_random_uuid()), t.ss('SHIP-M2', 's_docs'), t.id('NILE'), 'Packing list', t.id('NILE') || '/pl.pdf', t.id('purchaser'));
create function t.doc_sql(status text) returns text language sql stable as $$ select format('update public.documents set status = %L where id = %L', status, t.id('doc_m')) $$;
select t.refused('wrong input', 'an unknown state of a document', t.doc_sql('FINE'), 'invalid input value');
select t.breaks('approve a document', 'manager', t.doc_sql('APPROVED'), 'public.documents', '{public.documents}');
do $$ begin execute t.doc_sql('APPROVED'); end $$;
select t.ok('again', 'approving a document twice leaves it approved', (select status = 'APPROVED' from public.documents where id = t.id('doc_m')));

-- a shipment shared with another organization
create function t.share_sql(company text) returns text language sql stable as $$ select format('select public.fn_shipment_add_party(%L, %L)', t.id('SHIP-M2'), t.id(company)) $$;
select t.as_person('delta_manager');
select t.refused('no right', 'share the shipment of another organization', t.share_sql('DELTA'), 'Only the owner');
select t.as_person('manager');
select t.refused('wrong input', 'share a shipment with an organization that is not on the portal', t.share_sql('vendor_m'), 'Only Portal Customers');
select t.breaks('share a shipment', 'manager', t.share_sql('DELTA'), 'public.shipment_parties', '{public.shipment_parties}');
do $$ begin execute t.share_sql('DELTA'); end $$;
select t.ok('again', 'a shipment shared twice is shared once', (select count(*) = 1 from public.shipment_parties where shipment_id = t.id('SHIP-M2') and organization_id = t.id('DELTA')));
set role authenticated;
select t.as_person('delta_manager');
select t.ok('works', 'the other organization finds the shared shipment', public.fn_shipments_shared_with_me()::text like '%SHIP-M2%');
reset role;
