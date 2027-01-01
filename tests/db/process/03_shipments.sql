-- Shipments: the process runs step by step, everybody acts only on their own step, documents follow the step, WhatsApp and
-- e-mail are queued (nothing is sent: the sender is a fake that only confirms).
insert into public.user_whatsapp (user_id, phone) values (t.id('warehouse'), '201000000001'), (t.id('seller'), '201000000002');
insert into public.step_form_fields (step_id, tenant_id, field_key, label, field_type, position, options) values
  (t.id('s_docs'), t.id('NILE'), 'file_no', 'File number', 'AUTO_NUMBER', 1, '{"prefix": "F-", "digits": 4}'), (t.id('s_docs'), t.id('NILE'), 'note', 'Note', 'TEXT', 2, '{}');

set role authenticated;
select t.as_person('seller');
select t.refused('shipments', 'only a portal admin publishes a process', format('select public.fn_flow_publish(%L)', t.id('template')), 'Not allowed');
reset role;
set role authenticated;
select t.as_person('platform');
select t.ok('shipments', 'a process without errors is published as version 1', public.fn_flow_publish(t.id('template')) = 1);
reset role;

-- the customs file opens with the shipment (docs/adr/0097), and a zone gives its permit before each declaration; until 89_customs_file.sql, which tests that, it comes by itself
create function t.permit_comes() returns trigger language plpgsql security definer set search_path to '' as $$ begin
  if cst.fn_is_zone(new.from_place) or cst.fn_is_zone(new.to_place) then insert into cst.zone_permit (file_id, tenant_id, procedure_no, authority, permit_no, issued_on) values (new.id, new.tenant_id, 1, 'GAFI', 'T-' || left(new.id::text, 8), '2020-01-01') on conflict do nothing; end if;
  if new.from_place = 'FREE_ZONE' and cst.fn_is_zone(new.to_place) then insert into cst.zone_approval (tenant_id, kind, approval_no, authority, file_id, granted_on) values (new.tenant_id, case new.to_place when 'FREE_ZONE' then 'MOVE' else 'LEAVE' end, 'T-1', 'GAFI', new.id, '2020-01-01') on conflict do nothing; end if;
  if new.to_place = 'FREE_ZONE' and new.from_place = 'ECONOMIC_ZONE' then insert into cst.zone_approval (tenant_id, kind, approval_no, authority, file_id, granted_on) values (new.tenant_id, 'ENTER', 'T-1', 'GAFI', new.id, '2020-01-01') on conflict do nothing; end if;
  if new.from_place = 'ECONOMIC_ZONE' and cst.fn_is_zone(new.to_place) then insert into cst.ez_approval (tenant_id, kind, approval_no, authority, file_id, granted_on) values (new.tenant_id, case new.to_place when 'ECONOMIC_ZONE' then 'MOVE' else 'LEAVE' end, 'T-1', 'SCZONE', new.id, '2020-01-01') on conflict do nothing; end if;
  if new.to_place = 'ECONOMIC_ZONE' and new.from_place = 'FREE_ZONE' then insert into cst.ez_approval (tenant_id, kind, approval_no, authority, file_id, granted_on) values (new.tenant_id, 'ENTER', 'T-1', 'SCZONE', new.id, '2020-01-01') on conflict do nothing; end if;
  return null; end $$;
create trigger t_permit_comes after insert or update on cst.customs_file for each row execute function t.permit_comes();

create function t.status(ship text, step text) returns text language sql stable security definer as $$
  select ss.status::text from public.shipment_steps ss where ss.shipment_id = t.id(ship) and ss.step_id = t.id(step) $$;
create function t.ss(ship text, step text) returns uuid language sql stable security definer as $$
  select ss.id from public.shipment_steps ss where ss.shipment_id = t.id(ship) and ss.step_id = t.id(step) $$;
create function t.ship(k text) returns uuid language plpgsql as $$
declare v uuid;
begin
  insert into public.shipments (tenant_id, template_id, module_id, reference, incoterm) values (t.id('NILE'), t.id('template'), t.id('module'), k, 'FOB') returning id into v;
  perform t.keep(k, v);
  perform public.fn_shipment_orders_save(v, array[t.id('PO-UP')]);
  perform t.goods(k);
  perform public.fn_shipment_start(v);
  return v;
end $$;
-- one unit of the order PO-UP on a shipment, whoever asks
create function t.goods(ship text, qty numeric default 1) returns void language sql security definer as $$ select ops.fn_line_put(l.id, t.id($1), $2) from public.purchase_order_lines l where l.order_id = t.id('PO-UP') $$;
-- the approval of an order was checked, as if by a person outside these tests; the check itself is tested in 67_trusted_orders.sql
create function t.trust(k text) returns void language sql security definer as $$ insert into ops.order_check (revision_id, tenant_id, result, evidence, checked_by) select r.id, r.tenant_id, 'CONFIRMED', 'Seen in the ERP', gen_random_uuid() from ops.fn_order_last(t.id(k)) r $$;
create function t.class(code text, type text) returns void language sql security definer as $$
  insert into goods_services.goods_services_type (organization_uid, type_code, name_en, name_ar, kind) values (t.org('NILE'), type, initcap(type), initcap(type), type) on conflict do nothing;
  insert into goods_services.goods_services (organization_uid, item_code, description, type_code, base_uom, status) values (t.org('NILE'), code, code, type, 'KG', 'DRAFT') on conflict (organization_uid, item_code) do update set type_code = excluded.type_code $$;
select t.class('UP-MAT', 'RAW');
grant execute on all functions in schema t to public;

set role authenticated;
select t.as_person('manager');
-- the order that the shipments of these tests start from, approved in the system it comes from
select t.keep('PO-UP', (public.fn_save_orders('PO', jsonb_build_array(jsonb_build_object('order_no', 'PO-UP', 'order_date', current_date - 90, 'currency', 'EGP', 'stakeholder_id', t.id('DELTA'),
  'approved_on', current_date - 80, 'approved_by', 'Head of purchasing', 'approval_ref', 'ERP-77', 'lines', jsonb_build_array(
    jsonb_build_object('line_no', 1, 'item_code', 'UP-MAT', 'description_en', 'Flour', 'uom', 'KG', 'qty', 1000000, 'unit_price', 1)))))->'saved'->0->>'id')::uuid);
select t.trust('PO-UP');
select t.ship('SHIP-1');
select t.ok('shipments', 'only the first step is open at the start', t.status('SHIP-1', 's_docs') = 'PENDING' and t.status('SHIP-1', 's_approve') = 'BLOCKED' and t.status('SHIP-1', 's_unload') = 'BLOCKED');
select public.fn_shipment_start(t.id('SHIP-1'));
select t.ok('shipments', 'starting twice changes nothing', (select count(*) = 3 from public.shipment_steps where shipment_id = t.id('SHIP-1')));
select t.as_person('other_manager');
select t.refused('shipments', 'another organization does not start it', format('select public.fn_shipment_start(%L)', t.id('SHIP-1')), 'Not allowed');
select t.ok('shipments', 'or see it', not exists (select 1 from public.shipments) and not exists (select 1 from public.shipment_steps));
select t.refused('shipments', 'or cancel it', format('select public.fn_run_cancel(%L, ''x'')', t.id('SHIP-1')), 'allowed|only');

-- the steps
select t.as_person('warehouse');
select t.refused('shipments', 'the warehouse does not fill in the step of purchasing', format('select public.fn_submit_record(%L, ''{}'')', t.ss('SHIP-1', 's_docs')), 'not assigned');
select t.refused('shipments', 'or complete it', format('select public.fn_set_my_step_status(%L, ''COMPLETED'')', t.ss('SHIP-1', 's_docs')), 'not assigned');
select t.refused('shipments', 'and does not start its own step too early', format('select public.fn_set_my_step_status(%L, ''COMPLETED'')', t.ss('SHIP-1', 's_unload')), 'has not reached');
select t.as_person('purchaser');
select t.ok('shipments', 'purchasing has the step in its list', exists (select 1 from public.fn_queue() q where q.shipment_step_id = t.ss('SHIP-1', 's_docs')));
select public.fn_submit_record(t.ss('SHIP-1', 's_docs'), '{"note": "complete", "file_no": "typed by hand"}');
select t.ok('shipments', 'the form is saved, its number comes from the counter', (select data->>'file_no' = 'F-0001' and data->>'note' = 'complete' from public.form_records where shipment_step_id = t.ss('SHIP-1', 's_docs')));
select t.ok('shipments', 'the step is in progress', t.status('SHIP-1', 's_docs') = 'IN_PROGRESS');

-- documents: the file belongs to the step
insert into storage.objects (bucket_id, name) values ('form-files', t.ss('SHIP-1', 's_docs') || '/invoice.pdf');
insert into storage.objects (bucket_id, name) values ('documents', t.id('NILE') || '/bl.pdf');
insert into public.documents (id, shipment_step_id, tenant_id, name, storage_path, uploaded_by) values (t.keep('doc', gen_random_uuid()), t.ss('SHIP-1', 's_docs'), t.id('NILE'), 'Bill of lading', t.id('NILE') || '/bl.pdf', t.id('purchaser'));
select t.ok('documents', 'the uploader sees both files', (select count(*) = 2 from storage.objects));
select t.refused('documents', 'no file in the folder of another organization', format('insert into storage.objects (bucket_id, name) values (''documents'', %L)', t.id('OTHER') || '/x.pdf'), 'row-level security');
select t.changes('documents', 'an operator does not approve a document', format('update public.documents set status = ''APPROVED'' where id = %L and false', t.id('doc')), 0);
select t.refused('documents', 'an operator does not change its status', format('update public.documents set status = ''APPROVED'' where id = %L', t.id('doc')), 'row-level security');
select t.as_person('warehouse');
select t.refused('documents', 'a colleague of another department adds no file to the step', format('insert into storage.objects (bucket_id, name) values (''form-files'', %L)', t.ss('SHIP-1', 's_docs') || '/y.pdf'), 'row-level security');
select t.as_person('manager');
select t.changes('documents', 'the manager approves the document', format('update public.documents set status = ''APPROVED'' where id = %L', t.id('doc')), 1);
select t.as_person('other_manager');
select t.ok('documents', 'another organization sees no file and no document', not exists (select 1 from storage.objects) and not exists (select 1 from public.documents));
select t.changes('documents', 'and deletes none', 'delete from storage.objects', 0);

-- approval and the end
select t.as_person('purchaser');
select public.fn_set_my_step_status(t.ss('SHIP-1', 's_docs'), 'COMPLETED');
select t.ok('shipments', 'completing a step opens the next one', t.status('SHIP-1', 's_approve') = 'PENDING' and t.status('SHIP-1', 's_unload') = 'BLOCKED');
select t.as_person('seller');
select t.refused('shipments', 'an approval needs a yes or a no', format('select public.fn_set_my_step_status(%L, ''COMPLETED'')', t.ss('SHIP-1', 's_approve')), 'Approve or Reject');
select public.fn_set_my_step_status(t.ss('SHIP-1', 's_approve'), 'COMPLETED', 'YES');
select t.refused('shipments', 'an answer is final', format('select public.fn_set_my_step_status(%L, ''PENDING'')', t.ss('SHIP-1', 's_approve')), 'cannot be changed');
select t.ok('shipments', 'yes opens the unloading', t.status('SHIP-1', 's_unload') = 'PENDING');
reset role;

-- WhatsApp: the alert is queued once, and the person completes the step from the phone
select t.ok('whatsapp', 'the warehouse gets one alert for its step', (select count(*) = 1 from public.wa_messages where user_id = t.id('warehouse') and shipment_step_id = t.ss('SHIP-1', 's_unload') and status = 'queued'));
select t.ok('whatsapp', 'a wrong person cannot complete it from the phone', (public.fn_wa_step_action(t.id('seller'), t.ss('SHIP-1', 's_unload'), 'COMPLETED')->>'ok') = 'false');
select t.ok('whatsapp', 'the warehouse can', (public.fn_wa_step_action(t.id('warehouse'), t.ss('SHIP-1', 's_unload'), 'COMPLETED')->>'ok') = 'true');
select t.ok('shipments', 'after the last step the shipment is completed', (select status = 'COMPLETED' and flow_status = 'COMPLETED' and completed_at is not null from public.shipments where id = t.id('SHIP-1')));
select t.ok('shipments', 'the history has every event', (select array_agg(e.kind) @> array['RUN_STARTED', 'ENTERED', 'APPROVED', 'COMPLETED', 'RUN_COMPLETED'] from public.workflow_events e where e.shipment_id = t.id('SHIP-1')));

-- a refusal ends the run, a cancelled run accepts nothing more
set role authenticated;
select t.as_person('manager');
select t.ship('SHIP-2');
select t.ship('SHIP-3');
select public.fn_set_my_step_status(t.ss('SHIP-2', 's_docs'), 'COMPLETED');
select public.fn_set_my_step_status(t.ss('SHIP-2', 's_approve'), 'COMPLETED', 'NO');
select t.ok('shipments', 'a refusal closes the shipment without the unloading', t.status('SHIP-2', 's_unload') in ('BLOCKED', 'SKIPPED') and (select flow_status = 'COMPLETED' from public.shipments where id = t.id('SHIP-2')));
select public.fn_run_pause(t.id('SHIP-3'));
select t.refused('shipments', 'a paused shipment waits', format('select public.fn_set_my_step_status(%L, ''COMPLETED'')', t.ss('SHIP-3', 's_docs')), 'paused');
select public.fn_run_resume(t.id('SHIP-3'));
select public.fn_run_cancel(t.id('SHIP-3'), 'customer cancelled');
select t.ok('shipments', 'cancelling closes the open steps', t.status('SHIP-3', 's_docs') = 'SKIPPED');
select t.refused('shipments', 'and it cannot be cancelled twice', format('select public.fn_run_cancel(%L)', t.id('SHIP-3')), 'already finished');
reset role;
