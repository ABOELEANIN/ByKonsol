-- The Portal Super Admin approves everything that waits for a second person (docs/adr/0078): also the own work, and also during ACT AS. The rule stays for everybody else.
-- Who prepared and who approved is written down as before, so the own approval is seen in the record.
set local lock_timeout = '3s';
create function pg_temp.splice(f regprocedure, was text, becomes text) returns void language plpgsql as $$
declare d text := replace(pg_get_functiondef(f), chr(13), '');
begin
  if (length(d) - length(replace(d, was, ''))) <> length(was) then raise exception '% is not as expected: %', f, was; end if;
  execute replace(d, was, becomes);
end $$;

-- the person who is signed in, not the one who is acted for
create function ops.fn_super_decides() returns boolean language sql stable security definer set search_path = '' as $$
  select public.fn_aal2_ok() and exists (select 1 from public.users u where u.id = auth.uid() and u.portal_role = 'super_admin' and u.is_active and u.removed_at is null)
$$;
comment on function ops.fn_super_decides() is 'Whether the signed-in person is the Portal Super Admin, also during ACT AS: approves everything, also the own work';
revoke all on function ops.fn_super_decides() from public, anon;
-- some pages read with the rights of the person; it only answers about the person who asks
grant execute on function ops.fn_super_decides() to authenticated, service_role;

-- 1. The rules every approval goes through
select pg_temp.splice('cst.fn_two_people(uuid, uuid)', 'if p_prepared = auth.uid() and', 'if p_prepared = auth.uid() and not ops.fn_super_decides() and');
select pg_temp.splice('ops.fn_decide_right(uuid, uuid, text)', '  if v_two and p_prepared = auth.uid()', E'  if ops.fn_super_decides() then return; end if;\n  if v_two and p_prepared = auth.uid()');
select pg_temp.splice('ops.fn_director_decides()', 'not public.is_platform_admin()', 'not public.is_platform_admin() and not ops.fn_super_decides()');
select pg_temp.splice('ops.fn_may(text, text)', '  select public.fn_is_manager()', E'  select p_level = ''APPROVE'' and ops.fn_super_decides() or public.fn_is_manager()');
select pg_temp.splice('public.fn_approvals()', '  v_all := v_manager or', '  v_all := v_manager or ops.fn_super_decides() or');

-- 2. The steps that have the rule written in themselves
select pg_temp.splice('public.fn_rcv_claim_event_save(jsonb)', 'if c.prepared_by = auth.uid() and', 'if c.prepared_by = auth.uid() and not ops.fn_super_decides() and');
select pg_temp.splice('public.fn_exc_step(jsonb)', 'if auth.uid() is null or e.prepared_by = auth.uid() then', 'if auth.uid() is null or e.prepared_by = auth.uid() and not ops.fn_super_decides() then');
select pg_temp.splice('public.fn_exc_step(jsonb)', 'and x.prepared_by = auth.uid()) then', 'and x.prepared_by = auth.uid()) and not ops.fn_super_decides() then');
select pg_temp.splice('public.fn_exc_step(jsonb)', '-- always another person, also', '-- always another person or the Portal Super Admin, also');
select pg_temp.splice('public.fn_order_class_step(jsonb)', 'and r.created_by = auth.uid() then', 'and r.created_by = auth.uid() and not ops.fn_super_decides() then');
select pg_temp.splice('public.fn_office_list_step(jsonb)', 'if l.created_by = auth.uid() then', 'if l.created_by = auth.uid() and not ops.fn_super_decides() then');
select pg_temp.splice('public.fn_declaration_correction(jsonb)', 'if c.asked_by = auth.uid() then', 'if c.asked_by = auth.uid() and not ops.fn_super_decides() then');
select pg_temp.splice('public.fn_compliance_review(uuid, boolean, text)', 'if r.asked_by = public.fn_me() then', 'if r.asked_by = public.fn_me() and not ops.fn_super_decides() then');
select pg_temp.splice('public.fn_movement_incident_settle(jsonb)', 'not public.fn_is_manager() then', 'not (public.fn_is_manager() or ops.fn_super_decides()) then');
select pg_temp.splice('public.fn_movement_incident_settle(jsonb)', 'if i.reported_by = auth.uid() then', 'if i.reported_by = auth.uid() and not ops.fn_super_decides() then');

-- 3. Three tables refused the same person themselves. A trigger keeps that, because a check cannot ask who is signed in
create function ops.trg_second_person() returns trigger language plpgsql set search_path = '' as $$
begin
  if to_jsonb(new) ->> tg_argv[0] = to_jsonb(new) ->> tg_argv[1] and not ops.fn_super_decides() then
    raise exception 'Another person than the one who prepared it has to approve it' using errcode = '23514';
  end if;
  return new;
end $$;
comment on function ops.trg_second_person() is 'Refuses a decision by the person who prepared the record (first argument: who prepared, second: who decided), except by the Portal Super Admin';
revoke all on function ops.trg_second_person() from public, anon, authenticated;
alter table ops.movement_incident drop constraint movement_incident_check2;
alter table cst.declaration_correction drop constraint declaration_correction_check1;
alter table ops.compliance_run drop constraint compliance_run_check1;
create trigger second_person before insert or update of settled_by, reported_by on ops.movement_incident for each row when (new.settled_by is not null) execute function ops.trg_second_person('reported_by', 'settled_by');
create trigger second_person before insert or update of answered_by, asked_by on cst.declaration_correction for each row when (new.answered_by is not null) execute function ops.trg_second_person('asked_by', 'answered_by');
create trigger second_person before insert or update of reviewed_by, asked_by on ops.compliance_run for each row when (new.reviewed_by is not null) execute function ops.trg_second_person('asked_by', 'reviewed_by');

-- 4. What the pages show: 'mine' hides the button of an approval, so it is false for the Portal Super Admin
select pg_temp.splice('public.fn_exc_home()', $a$'mine', e.prepared_by = auth.uid()$a$, $b$'mine', e.prepared_by = auth.uid() and not ops.fn_super_decides()$b$);
select pg_temp.splice('ops.fn_compliance_run_row(ops.compliance_run)', $a$'mine', coalesce(r.asked_by = public.fn_me(), false)$a$, $b$'mine', coalesce(r.asked_by = public.fn_me(), false) and not ops.fn_super_decides()$b$);
select pg_temp.splice('public.fn_movement_incidents(uuid)', $a$'mine', i.reported_by is not distinct from public.fn_me()$a$, $b$'mine', i.reported_by is not distinct from public.fn_me() and not ops.fn_super_decides()$b$);
select pg_temp.splice('public.fn_office_lists(jsonb)', $a$'mine', l.created_by = auth.uid()$a$, $b$'mine', l.created_by = auth.uid() and not ops.fn_super_decides()$b$);
select pg_temp.splice('public.fn_cst_declaration_get(uuid)', $a$'mine', c.asked_by = auth.uid()$a$, $b$'mine', c.asked_by = auth.uid() and not ops.fn_super_decides()$b$);
select pg_temp.splice('public.fn_order_classes()', $a$'me', auth.uid()$a$, $b$'me', case when not ops.fn_super_decides() then auth.uid() end$b$);
-- a guarantee is taken back by the one who prepared it, so 'mine' stays and the right to approve it stands beside it
select pg_temp.splice('public.fn_rcv_home()', $a$'mine', q.prepared_by = auth.uid(), 'by'$a$, $b$'mine', q.prepared_by = auth.uid(), 'own_ok', ops.fn_super_decides(), 'by'$b$);

select public.fn_app_change_note('Organization', 'The Portal Super Admin can approve everything that waits for a second person, also what the Portal Super Admin prepared and also during ACT AS: on APPROVALS (/approvals), on the comparison of quotes, the choice of one service provider for a shipment, customs files, claims, settlements, exceptions, corrections of declarations and every other step with this rule. For everybody else another person still has to approve. The record shows who prepared and who approved.');
