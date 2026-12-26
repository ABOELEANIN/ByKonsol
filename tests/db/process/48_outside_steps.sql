-- A step for the supplier or the logistics provider lands with that organization, and stays with the own Logistics department too.
insert into public.templates (id, tenant_id, module_id, name) values (t.keep('o_template', gen_random_uuid()), t.id('NILE'), t.id('module'), 'Import with the supplier');
insert into public.phases (id, template_id, tenant_id, name, position) values (t.keep('o_phase', gen_random_uuid()), t.id('o_template'), t.id('NILE'), 'Order', 1);
insert into public.steps (id, phase_id, tenant_id, name, position, sla_hours, sender_party, lsp_role) select t.keep(k, gen_random_uuid()), t.id('o_phase'), t.id('NILE'), k, p, 24, party::public.party_code, lsp::public.lsp_role
from (values ('o_confirm', 1, 'VND', null), ('o_move', 2, 'LSP', 'FORWARDER'), ('o_close', 3, 'LOG', null)) v (k, p, party, lsp);
insert into public.step_form_fields (step_id, tenant_id, field_key, label, field_type, is_required, position, options) values
  (t.id('o_confirm'), t.id('NILE'), 'confirmation_no', 'Confirmation number', 'TEXT', true, 1, '[]');
insert into public.workflow_nodes (id, template_id, tenant_id, kind, step_id, version) select t.keep('n_' || k, gen_random_uuid()), t.id('o_template'), t.id('NILE'), kind, t.id(st), 0
from (values ('o_start', 'START', null), ('o_confirm', 'TASK', 'o_confirm'), ('o_move', 'TASK', 'o_move'), ('o_close', 'TASK', 'o_close'), ('o_end', 'END', null)) v (k, kind, st);
insert into public.workflow_edges (template_id, from_node, to_node, version) select t.id('o_template'), t.id('n_' || a), t.id('n_' || b), 0
from (values ('o_start', 'o_confirm'), ('o_confirm', 'o_move'), ('o_move', 'o_close'), ('o_close', 'o_end')) v (a, b);
create function t.oship(k text, vendor uuid, forwarder uuid) returns void language plpgsql security definer as $$
declare v uuid;
begin
  insert into public.shipments (tenant_id, template_id, module_id, reference, incoterm, counterparty_id, lsp_forwarder_id)
  values (t.id('NILE'), t.id('o_template'), t.id('module'), k, 'FOB', vendor, forwarder) returning id into v;
  perform t.keep(k, v);
  perform public.fn_shipment_orders_save(v, array[t.id('PO-UP')]);
  perform t.goods(k);
  perform public.fn_shipment_start(v);
end $$;
create function t.has(ship text, step text) returns boolean language sql stable as $$ select exists (select 1 from public.fn_queue() q where q.shipment_step_id = t.ss(ship, step)) $$;
grant execute on all functions in schema t to public;

set role authenticated;
select t.as_person('platform');
select t.ok('outside', 'the process is published', public.fn_flow_publish(t.id('o_template')) = 1);
select t.as_person('manager');
select t.oship('OUT-1', t.id('DELTA'), t.id('DELTA'));
select t.oship('OUT-2', null, null);
select t.ok('outside', 'the own Logistics Manager has the step of the supplier', t.has('OUT-1', 'o_confirm') and t.has('OUT-2', 'o_confirm'));
select t.ok('outside', 'the step names the supplier', exists (select 1 from public.fn_shipment_step_detail(t.ss('OUT-1', 'o_confirm')) d where d::text like '%Delta Mills%'));

select t.as_person('other_manager');
select t.ok('outside', 'an organization that is not on the shipment has none', not t.has('OUT-1', 'o_confirm'));
select t.refused('outside', 'and does not do it', format('select public.fn_submit_record(%L, ''{"confirmation_no": "1"}'')', t.ss('OUT-1', 'o_confirm')), 'not assigned');

select t.as_person('delta_manager');
select t.ok('outside', 'the supplier has the step, only of its own shipment', t.has('OUT-1', 'o_confirm') and not t.has('OUT-2', 'o_confirm'));
select t.ok('outside', 'in a department of its own', (select d.organization_id = t.id('DELTA') from public.fn_queue() q join public.departments d on d.id = q.department_id where q.shipment_step_id = t.ss('OUT-1', 'o_confirm')));
select t.ok('outside', 'and may read it and its form', public.fn_can_view_ss(t.ss('OUT-1', 'o_confirm')) and exists (select 1 from public.fn_step_form(t.id('o_confirm')) f where f::text like '%Confirmation number%'));
select t.refused('outside', 'not the step of a shipment without it', format('select public.fn_submit_record(%L, ''{"confirmation_no": "1"}'')', t.ss('OUT-2', 'o_confirm')), 'not assigned');
select t.refused('outside', 'not the own step of the customer', format('select public.fn_set_my_step_status(%L, ''COMPLETED'')', t.ss('OUT-1', 'o_close')), 'not assigned');
select public.fn_submit_record(t.ss('OUT-1', 'o_confirm'), '{"confirmation_no": "D-77"}');
select t.done('OUT-1', 'o_confirm');
select t.ok('outside', 'the logistics provider is next', t.has('OUT-1', 'o_move'));
select t.done('OUT-1', 'o_move');
select t.ok('outside', 'the last step is not outside', not t.has('OUT-1', 'o_close'));
select t.as_person('manager');
select t.ok('outside', 'the answer of the supplier is on the shipment', t.steps('OUT-1') = 'CCP' and (select data ->> 'confirmation_no' = 'D-77' from public.form_records where shipment_step_id = t.ss('OUT-1', 'o_confirm')));
select public.fn_submit_record(t.ss('OUT-2', 'o_confirm'), '{"confirmation_no": "own"}');
select t.done('OUT-2', 'o_confirm');
select t.ok('outside', 'without a supplier on the portal the own department goes on', t.steps('OUT-2') = 'CPB');
reset role;
