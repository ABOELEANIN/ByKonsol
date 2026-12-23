-- Records link only to records of the same organization, and the functions check the person.
insert into public.templates (id, tenant_id, module_id, name) values (t.keep('other_template', gen_random_uuid()), t.id('OTHER'), t.id('module'), 'Other process');
insert into public.phases (id, template_id, tenant_id, name, position) values (t.keep('other_phase', gen_random_uuid()), t.id('other_template'), t.id('OTHER'), 'P', 1);
insert into public.steps (id, phase_id, tenant_id, name, position) values (t.keep('other_step', gen_random_uuid()), t.id('other_phase'), t.id('OTHER'), 'S', 1);
insert into public.shipments (id, tenant_id, module_id, template_id, reference, status)
values (t.keep('other_ship', gen_random_uuid()), t.id('OTHER'), t.id('module'), t.id('other_template'), 'OTHER-1', 'PENDING');
insert into public.user_mailboxes (id, user_id, company_id, email_address, provider, imap_host, imap_port, smtp_host, smtp_port, username, credentials_secret_id)
values (t.keep('my_mailbox', gen_random_uuid()), t.id('purchaser'), t.id('NILE'), 'purchaser@example.com', 'imap', 'imap.example.com', 993, 'smtp.example.com', 465, 'purchaser@example.com', vault.create_secret('{"password":"x"}', 'mailbox-17'));
set role authenticated;

-- links to another organization
select t.as_person('manager');
select t.refused('access', 'no process of another organization', format('insert into public.shipments (tenant_id, module_id, template_id, reference, status) values (%L, %L, %L, ''X-17'', ''PENDING'')', t.id('NILE'), t.id('module'), t.id('other_template')), 'row-level security');
select t.refused('access', 'no quotation on the shipment of another organization', format('insert into public.quotations (tenant_id, shipment_id) values (%L, %L)', t.id('NILE'), t.id('other_ship')), 'row-level security');
select t.refused('access', 'no check on the shipment of another organization', format('insert into public.bl_checks (tenant_id, shipment_id) values (%L, %L)', t.id('NILE'), t.id('other_ship')), 'row-level security');
select t.changes('access', 'the status of an own shipment can still change', format('update public.shipments set status = status where id = %L', t.id('SHIP-4')), 1);

select t.refused('access', 'no document type for the step of another organization', format('insert into public.document_types (tenant_id, step_id, name) values (%L, %L, ''X'')', t.id('NILE'), t.id('other_step')), 'row-level security');

-- steps
select t.refused('shipments', 'a step of a workflow is not skipped by hand', format('select public.fn_set_my_step_status(%L, ''SKIPPED'')', t.ss('SHIP-4', 's_unload')), 'Invalid status');

-- mailboxes: the saved password goes only to the server it was entered for
select t.as_person('purchaser');
create function pg_temp.box(imap text, smtp text, usr text, pass text) returns uuid language sql as $$
  select public.fn_email_save_imap('personal', null, 'purchaser@example.com', imap, 993, true, smtp, 465, true, usr, pass, 'P') $$;
select t.refused('access', 'another incoming server needs the password again', 'select pg_temp.box(''evil.example.net'', ''smtp.example.com'', null, '''')', 'Enter the mailbox password');
select t.refused('access', 'another outgoing server too', 'select pg_temp.box(''imap.example.com'', ''evil.example.net'', null, '''')', 'Enter the mailbox password');
select t.ok('access', 'a new name needs no password', pg_temp.box('imap.example.com', 'smtp.example.com', null, '') = t.id('my_mailbox'));
select t.ok('access', 'a new server with its password is saved', pg_temp.box('mail.example.org', 'mail.example.org', null, 'y') = t.id('my_mailbox'));

-- ID numbers and counts
select t.ok('access', 'an internal user gets no ID numbers', not exists (select 1 from public.fn_people_ids(t.id('NILE'))));
select t.ok('access', 'counts of another organization are empty', (select active_assignments = 0 from public.assignment_counts('company', t.id('OTHER'))));
reset role;
set session_replication_role = replica;
update public.users set national_id = '29001010000099', nationality = 'EG' where id = t.id('seller');
set session_replication_role = origin;
set role authenticated;
select t.as_person('manager');
select t.ok('access', 'the Logistics Manager reads the ID numbers of the own people', exists (select 1 from public.fn_people_ids(t.id('NILE')) where id = t.id('seller') and national_id = '29001010000099'));
select t.ok('access', 'the counts still work for the own organization', (select active_assignments > 0 from public.assignment_counts('company', t.id('NILE'))));
select t.as_person('other_manager');
select t.ok('access', 'but not another organization''s', not exists (select 1 from public.fn_people_ids(t.id('NILE'))));
select t.refused('access', 'or the checks of its process', format('select * from public.fn_flow_validate(%L)', t.id('template')), 'Not allowed');
reset role;
