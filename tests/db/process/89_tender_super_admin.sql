-- docs/adr/0078: the Portal Super Admin approves everything that waits for a second person, also the own work and during ACT AS. Nobody else does.
set client_min_messages = warning;
reset role;
insert into cst.compliance_setting (tenant_id, two_people) values (t.id('NILE'), true) on conflict (tenant_id) do update set two_people = true;
create function t.sa_rate(why text default null) returns text language sql stable security definer as $$ select r.status || ' ' || coalesce((r.created_by = r.decided_by)::text, '-') from cst.fx_rate r where r.tenant_id = t.id('NILE') and r.source = 'Super Admin test' order by r.id desc limit 1 $$;
create function t.sa_step() returns text language sql stable security definer as $$ select format('select public.fn_fx_rate_step(%s, ''APPROVE'', null)', max(r.id)) from cst.fx_rate r where r.tenant_id = t.id('NILE') and r.source = 'Super Admin test' $$;
create function t.sa_fix(yes boolean) returns text language sql stable security definer as $$ select t.fix_say('SA-1', yes) $$;
grant execute on all functions in schema t to public;
set role authenticated;

-- ---------- one service provider for a shipment, the case of the owner ----------
select t.as_person('manager');
do $$ begin perform t.request('SA-A', 'L-1', 3); perform t.agreed('SA-A', 'OFCL', 'T-SEA', '{"CNDYGP-20ST": 1000}'); perform t.request('SA-B', 'L-1', 4); perform t.agreed('SA-B', 'OFCL', 'T-4', '{"CNDYGP-20ST": 900}'); end $$;
select t.as_person('pa_super');
select public.fn_act_as_manager_start(t.id('NILE'));
select t.as_person('pa_super');
do $$ begin perform t.keep('load', (t.do(t.to_load('{SA-A,SA-B}', '[{"code": "CNDYGP-20ST", "qty": 1}]'))::jsonb ->> 'id')::uuid); end $$;
select t.ok('super admin approves', 'what the Super Admin prepared as a Logistics Manager waits without a reason against it', t.load() @> '{"status": "SENT", "decide": true, "why": null}'
  and exists (select 1 from jsonb_array_elements(public.fn_approvals() -> 'waiting') w where w ->> 'item' = t.id('load')::text and w ->> 'why' is null), t.load()::text);
do $$ begin perform public.fn_load_decide(t.id('load'), true, 'O:' || t.id('T-4'), null); end $$;
reset role;
select t.ok('super admin approves', 'and is approved; the record names the same person twice', (select status = 'ASSIGNED' and sent_by = t.id('pa_super') and decided_by = t.id('pa_super') from ops.load_plan where id = t.id('load')));

-- ---------- the shared rule, and the ones written in a step or a table ----------
set role authenticated;
select t.as_person('pa_super');
do $$ begin perform t.do(t.rate_sql(47, current_date - 91, 'USD', 'EGP', 'Super Admin test')); perform t.do(t.sa_step()); end $$;
select t.ok('super admin approves', 'an own exchange rate', t.sa_rate() = 'APPROVED true', t.sa_rate());
do $$ begin perform t.do(t.k_in('SA-1', 'K-S1', jsonb_build_array(t.k_line('T-RAW', 1)))); perform t.do(t.fix('SA-1', 'CANCEL')); end $$;
select t.ok('super admin approves', 'the page offers the own correction', public.fn_cst_declaration_get(t.decl('SA-1')) #>> '{corrections,0,mine}' = 'false');
do $$ begin perform t.do(t.sa_fix(true)); end $$;
select t.ok('super admin approves', 'an own correction of a declaration', (select status = 'CANCELLED' from cst.declaration where id = t.decl('SA-1')));

-- ---------- without the code of the second step it is no Super Admin ----------
do $$ begin perform t.do(t.rate_sql(46, current_date - 92, 'USD', 'EGP', 'Super Admin test')); end $$;
select t.password_only('pa_super');
select t.refused('super admin approves', 'not with the password alone', t.sa_step(), 'Another person');
select t.as_person('pa_super');
do $$ begin perform t.do(t.sa_step()); end $$;
select public.fn_act_as_manager_stop();

-- ---------- everybody else ----------
select t.as_person('manager');
do $$ begin perform t.do(t.rate_sql(45, current_date - 93, 'USD', 'EGP', 'Super Admin test')); end $$;
select t.refused('super admin approves', 'a manager still needs another person', t.sa_step(), 'Another person');
do $$ begin perform t.do(t.k_in('SA-2', 'K-S1', jsonb_build_array(t.k_line('T-RAW', 1)))); perform t.do(t.fix('SA-2', 'CANCEL')); end $$;
select t.refused('super admin approves', 'also for a correction', t.fix_say('SA-2', true), 'Another person');
reset role;
select t.refused('super admin approves', 'and the table refuses it by itself', format('update cst.declaration_correction set accepted = true, answered_by = asked_by, answered_at = now() where declaration_id = %L', t.decl('SA-2')), 'Another person');
set role authenticated;
select t.as_person('pa_admin');
select public.fn_act_as_manager_start(t.id('NILE'));
select t.as_person('pa_admin');
do $$ begin perform t.do(t.rate_sql(44, current_date - 94, 'USD', 'EGP', 'Super Admin test')); end $$;
select t.refused('super admin approves', 'a Portal Admin too', t.sa_step(), 'Another person');
select public.fn_act_as_manager_stop();
reset role;
