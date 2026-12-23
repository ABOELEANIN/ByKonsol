-- A step that is assigned to no department of the organization: its Logistics Manager sends in the form, nobody else does.
create temp table before_this as select * from public.step_assignments where step_id = t.id('s_docs');
delete from public.step_assignments where step_id = t.id('s_docs');
set role authenticated;
select t.as_person('manager');
select t.ship('SHIP-NOBODY');
select t.as_person('purchaser');
select t.refused('shipments', 'a step of nobody is not filled in by an operator', format('select public.fn_submit_record(%L, ''{}'')', t.ss('SHIP-NOBODY', 's_docs')), 'not assigned');
select t.as_person('other_manager');
select t.refused('shipments', 'or by the manager of another organization', format('select public.fn_submit_record(%L, ''{}'')', t.ss('SHIP-NOBODY', 's_docs')), 'not assigned');
select t.refused('shipments', 'who adds no file to it either', format('insert into storage.objects (bucket_id, name) values (''form-files'', %L)', t.ss('SHIP-NOBODY', 's_docs') || '/z.pdf'), 'row-level security');
select t.as_person('manager');
insert into storage.objects (bucket_id, name) values ('form-files', t.ss('SHIP-NOBODY', 's_docs') || '/manager.pdf');
select public.fn_submit_record(t.ss('SHIP-NOBODY', 's_docs'), '{"note": "by the manager"}');
select t.ok('shipments', 'the manager of the own organization fills it in and sees it', (select data->>'note' = 'by the manager' from public.form_records where shipment_step_id = t.ss('SHIP-NOBODY', 's_docs')));
reset role;
insert into public.step_assignments select * from before_this;
