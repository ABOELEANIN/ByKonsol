-- Order of the letters: super admin, logistics manager, department manager, internal user (both in Purchasing), external
-- partner, inactive user, unassigned user. A new operation: add a line with the letters you intend, then run the test.
insert into t.duty (area, what, may, sql) values
  -- Orders
  ('orders', 'see the purchase orders of the organization', 'yyyynny', format('select count(*) from public.purchase_orders where tenant_id = %L', t.id('NILE'))),
  ('orders', 'save a purchase order', 'yyyynnn', pg_temp.save('PO')),
  ('orders', 'save a sales order (work of Sales)', 'yynnnnn', pg_temp.save('SO')),
  ('orders', 'cancel a purchase order', 'yyyynnn', format('select public.fn_set_order_cancelled(''PO'', %L, true)::text', t.id('po'))),
  ('orders', 'write in the order table past the functions', 'nnnnnnn', format('update public.purchase_orders set order_no = ''X'' where id = %L', t.id('po'))),
  ('orders', 'choose how orders come in, in their own organization', 'nynnynn', 'select public.fn_order_entry_save(''MANUAL'', ''BOTH'')::text'),
  -- Shipments
  ('shipments', 'see a shipment', 'yyyynny', format('select count(*) from public.shipments where id = %L', t.id('DUTY'))),
  ('shipments', 'make a shipment', 'yyyynnn', format('insert into public.shipments (tenant_id, template_id, module_id, reference) values (%L, %L, %L, ''N'')', t.id('NILE'), t.id('template'), t.id('module'))),
  ('shipments', 'start a shipment', 'yyyynnn', format('select public.fn_shipment_start(%L)::text', t.id('DUTY'))),
  ('shipments', 'change a shipment', 'yyyynnn', format('update public.shipments set status = status where id = %L', t.id('DUTY'))),
  ('shipments', 'save the journey of a shipment', 'yyyynnn', format('select public.fn_shipment_journey_save(%L, ''{"mode":"SEA","from":"EGAAA","to":"EGBBB","etd":"2026-12-01","eta":"2026-12-30"}'')::text', t.id('DUTY'))),
  ('shipments', 'save the free days and storage of a shipment', 'yyyynnn', format('select public.fn_shipment_port_days_save(%L, ''{"free":"14","day":"90","cur":"USD","store_free":"5"}'')::text', t.id('DUTY'))),
  ('contracts', 'keep a contract with its prices, in their own organization', 'yynnynn', 'select public.fn_contract_save(null, ''{"party_kind":"LINE","party_name":"Test Line","currency":"USD","valid_from":"2026-01-01","lines":[{"svc":"DDEM","free":"7","steps":[{"from":"8","price":"20"}]}]}'')::text'),
  ('shipments', 'delete a shipment', 'ynnnnnn', format('delete from public.shipments where id = %L', t.id('DUTY'))),
  ('shipments', 'fill in a step of their department', 'yyyynnn', format('select public.fn_submit_record(%L, ''{}'')::text', t.ss('DUTY', 's_docs'))),
  ('shipments', 'complete a step of their department', 'yyyynnn', format('select public.fn_set_my_step_status(%L, ''COMPLETED'')::text', t.ss('DUTY', 's_docs'))),
  ('shipments', 'approve a step of another department', 'yynnnnn', format('select public.fn_set_my_step_status(%L, ''COMPLETED'', ''YES'')::text', t.ss('DUTY-2', 's_approve'))),
  ('shipments', 'complete a step past the functions', 'nnnnnnn', format('update public.shipment_steps set status = ''COMPLETED'' where id = %L', t.ss('DUTY', 's_docs'))),
  ('shipments', 'pause a shipment', 'yynnnnn', format('select public.fn_run_pause(%L)::text', t.id('DUTY'))),
  ('shipments', 'cancel a shipment', 'yynnnnn', format('select public.fn_run_cancel(%L, ''x'')::text', t.id('DUTY'))),
  ('shipments', 'skip a step', 'yynnnnn', format('select public.fn_run_skip(%L, %L)::text', t.id('DUTY'), (select f.node_id from public.shipment_flow f join public.workflow_nodes n on n.id = f.node_id where f.shipment_id = t.id('DUTY') and n.step_id = t.id('s_docs')))),
  -- Documents
  ('documents', 'see a document', 'yyyynny', format('select count(*) from public.documents where id = %L', t.id('doc'))),
  ('documents', 'add a document', 'yyyynnn', format('insert into public.documents (shipment_step_id, tenant_id, name, storage_path) values (%L, %L, ''N'', ''n'')', t.ss('DUTY', 's_docs'), t.id('NILE'))),
  ('documents', 'approve a document', 'yynnnnn', format('update public.documents set status = ''REJECTED'' where id = %L', t.id('doc'))),
  ('documents', 'delete a document', 'ynnnnnn', format('delete from public.documents where id = %L', t.id('doc'))),
  -- Processes: the platform only
  ('processes', 'publish a process', 'ynnnnnn', format('select public.fn_flow_publish(%L)', t.id('template'))),
  ('processes', 'rename a process', 'ynnnnnn', format('update public.templates set name = ''N'' where id = %L', t.id('template'))),
  ('processes', 'give a step to a department', 'ynnnnnn', format('delete from public.step_assignments where step_id = %L', t.id('s_docs'))),
  ('processes', 'assign a step', 'ynnnnnn', format('select public.fn_assign_step(%L, %L)::text', t.id('s_unload'), t.id('dep'))),
  ('processes', 'take a step away from a department', 'ynnnnnn', format('select public.fn_unassign_step(%L)::text', (select id from public.step_assignments where step_id = t.id('s_docs')))),
  ('processes', 'change the order of the phases', 'ynnnnnn', format('select public.fn_reorder_phases(%L, %L)::text', t.id('template'), array[t.id('phase')])),
  -- Partners
  ('partners', 'ask for a new partner', 'yyyynnn', format('select public.fn_request_stakeholder(''New Partner'', ''100000010'', ''EG'', ''VENDOR'', null, null, %L)->>''id''', t.id('NILE'))),
  ('partners', 'approve a partner', 'yynnnnn', format('select public.fn_decide_stakeholder(%L, false, ''no'', %L)::text', t.id('new_vendor'), t.id('NILE'))),
  -- People and rights
  ('people', 'see colleagues', 'yyyynny', format('select count(*) from public.users where id = %L', t.id('warehouse'))),
  ('people', 'choose who reports to whom', 'yynnnnn', format('select public.fn_set_user_manager(%L, %L)::text', t.id('warehouse'), t.id('purchaser'))),
  ('people', 'put a colleague in a department', 'yynnnnn', format('select public.fn_user_department_add(%L, %L)::text', t.id('warehouse'), t.id('dep'))),
  ('people', 'remove a colleague', 'yynnnnn', format('select public.fn_user_remove(%L)::text', t.id('warehouse'))),
  ('people', 'make a colleague Super Admin', 'ynnnnnn', format('update public.users set portal_role = ''super_admin'' where id = %L', t.id('warehouse'))),
  ('people', 'change their own role', 'ynnnnnn', 'update public.users set portal_role = ''portal_admin'' where id = auth.uid()'),
  ('people', 'make themselves administrator', 'nnnnnnn', 'update public.users set role = ''ADMIN'' where id = auth.uid() and role <> ''ADMIN'''),
  ('people', 'move themselves to another organization', 'ynnnnnn', format('update public.users set tenant_id = %L where id = auth.uid()', t.id('OTHER'))),
  ('people', 'put themselves in a department', 'nnnnnnn', format('insert into public.user_departments (user_id, department_id) values (auth.uid(), (select id from public.departments where organization_id = %L and name = ''Sales''))', t.id('NILE'))),
  ('people', 'change their own name', 'yyyyyny', 'select public.fn_my_profile_save(''New Name'', null)->>''ok'''),
  ('people', 'add a department', 'yynnnnn', format('insert into public.departments (organization_id, name) values (%L, ''New'')', t.id('NILE'))),
  -- Customs and invoices
  ('customs', 'see a declaration', 'yyyynny', format('select count(*) from cst.declaration where id = %L', t.id('d_decl'))),
  ('customs', 'save an invoice', 'yyyynnn', format('select public.fn_invoice_save(%L)->>''id''', jsonb_build_object('id', t.id('d_invoice'), 'seller_org_uid', t.org('DELTA'), 'invoice_no', 'D-2'))),
  ('customs', 'save a declaration', 'nyyynnn', format('select public.fn_cst_declaration_save(%L)->>''id''', jsonb_build_object('id', t.id('d_decl'), 'decl_type', 'ICD'))),
  ('customs', 'delete a declaration', 'yynnnnn', format('delete from cst.declaration where id = %L', t.id('d_decl'))),
  ('customs', 'delete an invoice', 'yynnnnn', format('delete from ops.commercial_invoice where id = %L', t.id('d_invoice'))),
  ('customs', 'switch the customs module off, in their own organization', 'nynnynn', 'select public.fn_module_save(''CST'', false)::text'),
  -- The organization itself
  ('organization', 'change its tax and register numbers', 'yynnnnn', format('update core.org_identifiers set org_uid = org_uid where org_uid = %L', (select org_uid from core.org_tenant_link where tenant_id = t.id('NILE')))),
  ('organization', 'change its telephone number', 'yynnnnn', format('select public.fn_company_update(%L, ''{"contact_phone":"+20 2 1234567"}'')::text', t.id('NILE'))),
  ('organization', 'choose what kind of organization it is', 'yynnnnn', format('select public.fn_org_type_set(%L, ''MFG'')::text', t.id('NILE'))),
  -- The platform
  ('platform', 'change the public website', 'ynnnnnn', 'insert into public.site_content (key) values (''duty'')'),
  ('platform', 'read the error log', 'ynnnnnn', 'select count(*) from public.app_error_log'),
  ('platform', 'work as the manager of a portal customer', 'ynnnnnn', format('select public.fn_act_as_manager_start(%L)::text', t.id('NILE')));
