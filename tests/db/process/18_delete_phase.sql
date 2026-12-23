-- A phase is deleted with all its steps in one change; the workflow around it stays connected.
insert into public.templates (id, tenant_id, module_id, name) values (t.keep('dp', gen_random_uuid()), t.id('NILE'), t.id('module'), 'Delete a phase');
insert into public.phases (id, template_id, tenant_id, name, position) select t.keep(k, gen_random_uuid()), t.id('dp'), t.id('NILE'), k, p
from (values ('dp_middle', 1), ('dp_last', 2)) v (k, p);
insert into public.steps (id, phase_id, tenant_id, name, position) select t.keep(k, gen_random_uuid()), t.id(ph), t.id('NILE'), k, p
from (values ('dp_a', 'dp_middle', 1), ('dp_b', 'dp_middle', 2), ('dp_c', 'dp_middle', 3), ('dp_z', 'dp_last', 1)) v (k, ph, p);
delete from public.workflow_nodes where template_id = t.id('dp');
insert into public.workflow_nodes (id, template_id, tenant_id, kind, step_id, version) select t.keep('n_' || k, gen_random_uuid()), t.id('dp'), t.id('NILE'), kind, t.id(st), 0
from (values ('dp_s', 'START', null), ('dp_a', 'TASK', 'dp_a'), ('dp_b', 'TASK', 'dp_b'), ('dp_c', 'TASK', 'dp_c'), ('dp_z', 'TASK', 'dp_z'), ('dp_e', 'END', null)) v (k, kind, st);
insert into public.workflow_edges (template_id, from_node, to_node, version) select t.id('dp'), t.id('n_' || a), t.id('n_' || b), 0
from (values ('dp_s', 'dp_a'), ('dp_a', 'dp_b'), ('dp_b', 'dp_c'), ('dp_c', 'dp_z'), ('dp_z', 'dp_e')) v (a, b);
delete from public.phases where id = t.id('dp_middle');
select t.ok('processes', 'a phase with connected steps is deleted with its steps',
  (select count(*) = 1 from public.steps s join public.phases p on p.id = s.phase_id where p.template_id = t.id('dp')));
select t.ok('processes', 'the box before the phase leads to the one after it',
  (select array_agg(e.to_node order by e.from_node = t.id('n_dp_z')) = array[t.id('n_dp_z'), t.id('n_dp_e')]
     from public.workflow_edges e where e.template_id = t.id('dp')));
