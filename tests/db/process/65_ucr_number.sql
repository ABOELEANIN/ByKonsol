-- An export from Egypt has its UCRD number, as an import has its ACID number (owner, 26 Dec 2026). All data are invented.
reset role;
select t.as_person('manager');
select t.ship('UCR-OUT'); select t.ship('UCR-IN');
update public.shipments set module_id = (select id from public.modules where code = 'FOU') where id = t.id('UCR-OUT');
update public.shipments set module_id = (select id from public.modules where code = 'FIN') where id = t.id('UCR-IN');
create function t.papers_of(ref text) returns jsonb language sql stable as $$ select public.fn_shipment_papers(t.id(ref)) $$;
create function t.on_map(ref text) returns text language sql stable as $$
  select concat_ws(' ', coalesce(s ->> 'acid', '-'), coalesce(s ->> 'ucr', '-')) from jsonb_array_elements(public.fn_my_map(null, false) -> 'shipments') s where s ->> 'reference' = ref $$;
create function t.ecd(no text, more jsonb) returns text language sql stable as $$
  select t.declaration_sql(no, jsonb_build_object('decl_type', 'ECD', 'regime', 'EXPORT', 'shipment_id', t.id('UCR-OUT')) || more) $$;
create function t.ucr_of(no text) returns text language sql stable as $$ select coalesce(ucr_no, '-') from cst.declaration where declaration_no = no $$;
grant execute on all functions in schema t to public;

-- a step of the process fills it in; "ucrd" is another name for it
select ops.fn_apply_form(t.id('UCR-OUT'), '{"ucrd": "2026000000000000101"}');
insert into ops.field_dictionary (std_field, target, detail, description) values ('acid', 'reference', 'ACID', 'ACID') on conflict do nothing;
insert into ops.field_alias (alias, std_field) values ('acid', 'acid') on conflict do nothing;
select ops.fn_apply_form(t.id('UCR-IN'), '{"acid": "2026000000000000201"}');

set role authenticated;
select t.as_person('manager');
select t.ok('ucr', 'the number of the step is on the papers of the export', t.papers_of('UCR-OUT') ->> 'ucr' = '2026000000000000101' and t.papers_of('UCR-OUT') -> 'acid' = 'null', t.papers_of('UCR-OUT') ->> 'ucr');
select t.ok('ucr', 'and an import has its ACID number there', t.papers_of('UCR-IN') ->> 'acid' = '2026000000000000201' and t.papers_of('UCR-IN') -> 'ucr' = 'null', t.papers_of('UCR-IN') ->> 'acid');
select t.ok('ucr', 'My MAP tells both', t.on_map('UCR-OUT') = '- 2026000000000000101' and t.on_map('UCR-IN') = '2026000000000000201 -', concat_ws(' / ', t.on_map('UCR-OUT'), t.on_map('UCR-IN')));

select t.refused('ucr', 'a UCRD number has 19 digits', t.ecd('UCR-D0', '{"ucr_no": "2026-101"}'), '19 digits');
do $$ begin perform t.do(t.ecd('UCR-D1', '{"status": "LODGED"}')); end $$;
select t.ok('ucr', 'the export declaration takes the number of its shipment', t.ucr_of('UCR-D1') = '2026000000000000101', t.ucr_of('UCR-D1'));
do $$ begin perform t.do(t.ecd('UCR-D2', '{"ucr_no": " 2026 0000 0000 0000 102 "}')); end $$;
select t.ok('ucr', 'spaces do not matter', t.ucr_of('UCR-D2') = '2026000000000000102', t.ucr_of('UCR-D2'));
select t.ok('ucr', 'a shipment split in two has both numbers', t.papers_of('UCR-OUT') ->> 'ucr' = '2026000000000000101, 2026000000000000102', t.papers_of('UCR-OUT') ->> 'ucr');
select t.ok('ucr', 'each declaration tells its own', (select string_agg(d ->> 'ucr', ' ' order by d ->> 'ucr') from jsonb_array_elements(t.papers_of('UCR-OUT') -> 'declarations') d) = '2026000000000000101 2026000000000000102');
do $$ begin perform t.do(t.declaration_sql('UCR-D3', '{"ucr_no": "2026000000000000103"}')); end $$;
select t.ok('ucr', 'an import declaration never has one', t.ucr_of('UCR-D3') = '-', t.ucr_of('UCR-D3'));
select t.as_person('other_manager');
select t.ok('ucr', 'another organization reads no number', ops.fn_customs_ref(t.id('UCR-OUT'), 'UCR') is null and ops.fn_customs_ref(t.id('UCR-IN'), 'ACID') is null);
reset role;
