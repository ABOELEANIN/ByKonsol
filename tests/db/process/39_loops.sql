-- An arrow back to an earlier box: the run passes it, repeats the loop as often as the answer is NO, and goes on after YES.
-- pay -> advice -> match? NO -> amend -> advice; YES -> load -> photos? NO -> load; YES -> end
insert into public.templates (id, tenant_id, module_id, name) values (t.keep('l_template', gen_random_uuid()), t.id('NILE'), t.id('module'), 'Export with an L/C');
insert into public.phases (id, template_id, tenant_id, name, position) values (t.keep('l_phase', gen_random_uuid()), t.id('l_template'), t.id('NILE'), 'Payment', 1);
insert into public.steps (id, phase_id, tenant_id, name, position, sla_hours) select t.keep(k, gen_random_uuid()), t.id('l_phase'), t.id('NILE'), k, p, 24
from unnest(array['l_pay', 'l_advice', 'l_match', 'l_amend', 'l_load', 'l_photos']) with ordinality v (k, p);
insert into public.step_assignments (step_id, tenant_id, department_id) select s.id, t.id('NILE'), d.id
from public.steps s, public.departments d where s.phase_id = t.id('l_phase') and d.organization_id = t.id('NILE') and d.name = 'Sales';
insert into public.workflow_nodes (id, template_id, tenant_id, kind, step_id, version) select t.keep('n_' || k, gen_random_uuid()), t.id('l_template'), t.id('NILE'), kind, t.id(st), 0
from (values ('l_start', 'START', null), ('l_pay', 'TASK', 'l_pay'), ('l_advice', 'TASK', 'l_advice'), ('l_match', 'DECISION', 'l_match'), ('l_amend', 'TASK', 'l_amend'),
  ('l_load', 'TASK', 'l_load'), ('l_photos', 'DECISION', 'l_photos'), ('l_end', 'END', null)) v (k, kind, st);
insert into public.workflow_edges (template_id, from_node, to_node, branch, version) select t.id('l_template'), t.id('n_' || a), t.id('n_' || b), br, 0
from (values ('l_start', 'l_pay', null), ('l_pay', 'l_advice', null), ('l_advice', 'l_match', null), ('l_match', 'l_load', 'YES'), ('l_match', 'l_amend', 'NO'),
  ('l_amend', 'l_advice', null), ('l_load', 'l_photos', null), ('l_photos', 'l_load', 'NO'), ('l_photos', 'l_end', 'YES')) v (a, b, br);
create function t.lship(k text) returns void language plpgsql as $$
declare v uuid;
begin
  insert into public.shipments (tenant_id, template_id, module_id, reference, incoterm) values (t.id('NILE'), t.id('l_template'), t.id('module'), k, 'FOB') returning id into v;
  perform t.keep(k, v);
  perform public.fn_shipment_orders_save(v, array[t.id('PO-UP')]);
  perform t.goods(k);
  perform public.fn_shipment_start(v);
end $$;
create function t.done(ship text, step text, answer text default null) returns void language sql as $$
  select public.fn_set_my_step_status(t.ss(ship, step), 'COMPLETED', answer) $$;
create function t.steps(ship text) returns text language sql stable security definer as $$
  select string_agg(left(ss.status::text, 1), '' order by s.position) from public.shipment_steps ss join public.steps s on s.id = ss.step_id where ss.shipment_id = t.id(ship) $$;
create function t.flow(ship text) returns text language sql stable security definer as $$ select flow_status from public.shipments where id = t.id(ship) $$;
grant execute on all functions in schema t to public;

set role authenticated;
select t.as_person('platform');
select t.ok('shipments', 'a process with an arrow back has no warning about it', not exists (select 1 from public.fn_flow_validate(t.id('l_template')) where message ~ 'loop'));
select public.fn_flow_publish(t.id('l_template'));

-- P pending, B not reached, C completed, S skipped; the order is pay, advice, match, amend, load, photos
select t.as_person('manager');
select t.lship('LOOP-1');
select t.done('LOOP-1', 'l_pay');
select t.ok('shipments', 'the step an arrow leads back to opens the first time', t.steps('LOOP-1') = 'CPBBBB', t.steps('LOOP-1'));
select t.done('LOOP-1', 'l_advice');
select t.done('LOOP-1', 'l_match', 'NO');
select t.ok('shipments', 'NO opens the amendment and keeps the steps after the loop', t.steps('LOOP-1') = 'CCCPBB', t.steps('LOOP-1'));
select public.fn_submit_record(t.ss('LOOP-1', 'l_amend'), '{"asked": "ship later"}');
select t.done('LOOP-1', 'l_amend');
select t.ok('shipments', 'after the amendment the loop is open again', t.steps('LOOP-1') = 'CPBBBB', t.steps('LOOP-1'));
select t.done('LOOP-1', 'l_advice');
select t.done('LOOP-1', 'l_match', 'NO');
select t.done('LOOP-1', 'l_amend');
select t.done('LOOP-1', 'l_advice');
select t.ok('shipments', 'a second amendment works the same way', t.steps('LOOP-1') = 'CCPBBB', t.steps('LOOP-1'));
select t.done('LOOP-1', 'l_match', 'YES');
select t.ok('shipments', 'YES leaves the loop', t.steps('LOOP-1') = 'CCCSPB', t.steps('LOOP-1'));
select t.done('LOOP-1', 'l_load');
select t.done('LOOP-1', 'l_photos', 'NO');
select t.ok('shipments', 'an answer may lead back by itself', t.steps('LOOP-1') = 'CCCSPB', t.steps('LOOP-1'));
select t.done('LOOP-1', 'l_load');
select t.done('LOOP-1', 'l_photos', 'YES');
select t.ok('shipments', 'and the run ends', t.flow('LOOP-1') = 'COMPLETED' and t.steps('LOOP-1') = 'CCCSCC', t.flow('LOOP-1') || ' ' || t.steps('LOOP-1'));
reset role;
select t.ok('shipments', 'each round is in the history, and what was filled in stays',
  (select count(*) = 3 from public.workflow_events where shipment_id = t.id('LOOP-1') and kind = 'LOOPED')
  and exists (select 1 from public.form_records where shipment_step_id = t.ss('LOOP-1', 'l_amend') and data ->> 'asked' = 'ship later'));

-- the right terms at once
set role authenticated;
select t.as_person('manager');
select t.lship('LOOP-2');
select t.done('LOOP-2', 'l_pay');
select t.done('LOOP-2', 'l_advice');
select t.done('LOOP-2', 'l_match', 'YES');
select t.ok('shipments', 'without an amendment the loop is passed once', t.steps('LOOP-2') = 'CCCSPB', t.steps('LOOP-2'));

-- paused in the middle of the loop
select t.lship('LOOP-3');
select t.done('LOOP-3', 'l_pay');
select t.done('LOOP-3', 'l_advice');
select t.done('LOOP-3', 'l_match', 'NO');
select public.fn_run_skip(t.id('LOOP-3'), t.node('LOOP-3', 'l_amend'));
select t.ok('shipments', 'a skipped amendment also leads back', t.steps('LOOP-3') = 'CPBBBB', t.steps('LOOP-3'));
select t.done('LOOP-3', 'l_advice');
select t.done('LOOP-3', 'l_match', 'NO');
reset role;
-- the last step of the loop ends while the run is paused, so the arrow back waits for Resume
update public.shipments set flow_status = 'PAUSED' where id = t.id('LOOP-3');
update public.shipment_steps set status = 'COMPLETED' where id = t.ss('LOOP-3', 'l_amend');
select t.ok('shipments', 'a paused run stays where it is', t.steps('LOOP-3') = 'CCCCBB', t.steps('LOOP-3'));
set role authenticated;
select t.as_person('manager');
select public.fn_run_resume(t.id('LOOP-3'));
select t.ok('shipments', 'and goes back once after Resume', t.steps('LOOP-3') = 'CPBBBB', t.steps('LOOP-3'));
select t.done('LOOP-3', 'l_advice');
select t.done('LOOP-3', 'l_match', 'YES');
select public.fn_run_rewind(t.id('LOOP-3'), t.node('LOOP-3', 'l_advice'));
select t.ok('shipments', 'Rewind into the loop works too', t.steps('LOOP-3') = 'CPBBBB', t.steps('LOOP-3'));
select t.done('LOOP-3', 'l_advice');
select t.done('LOOP-3', 'l_match', 'NO');
select t.done('LOOP-3', 'l_amend');
select t.done('LOOP-3', 'l_advice');
select t.done('LOOP-3', 'l_match', 'YES');
select t.ok('shipments', 'and the loop still works after it', t.steps('LOOP-3') = 'CCCSPB', t.steps('LOOP-3'));

-- a test run that answers NO ends, because the next round gets the other answer
select t.as_person('platform');
select t.keep('LOOP-T', public.fn_flow_test_start(t.id('l_template'), '{}', jsonb_build_object('answers', jsonb_build_object(t.id('n_l_match')::text, 'NO'))));
select t.ok('shipments', 'a test run through the loop ends', t.flow('LOOP-T') = 'COMPLETED', t.flow('LOOP-T'));
-- a loop without a person in it stops instead of running for ever
update public.workflow_nodes set config = '{"pin": {"outcome": "NO"}}' where id = t.id('n_l_match');
select t.keep('LOOP-E', public.fn_flow_test_start(t.id('l_template')));
reset role;
select t.ok('shipments', 'an endless loop is stopped with a reason', (select flow_status = 'FAILED' and flow_error ~ '20 times' from public.shipments where id = t.id('LOOP-E')), t.flow('LOOP-E'));

-- two ways into a loop: nobody can say which box comes first, so the check warns
insert into public.workflow_edges (template_id, from_node, to_node, version) values (t.id('l_template'), t.id('n_l_pay'), t.id('n_l_match'), 0);
set role authenticated;
select t.as_person('platform');
select t.ok('shipments', 'a loop with two ways in gets a warning', exists (select 1 from public.fn_flow_validate(t.id('l_template')) where message ~ 'same loop'));
reset role;
delete from public.shipments where id in (t.id('LOOP-T'), t.id('LOOP-E'));
