-- Release 42, V72-06 and V72-07: the report of order lines with its filters, and what customs offices may do, taken from a published list that a second person approves.
set client_min_messages = warning;
create function t.on_way(p jsonb) returns integer language sql stable as $$ select (public.fn_lines_report(p) ->> 'all')::integer $$;
create function t.offices(p jsonb) returns text language sql stable as $$ select t.rpc('fn_office_list_save', jsonb_build_object('country', 'EG', 'authority', 'Egyptian Customs Authority', 'title', 'Test list', 'paper_ref', 'L-1', 'published_on', '2026-01-10', 'rows', '[{"place_code": "eg nw1", "name": "New office", "office_code": "of-1", "import_filing": true, "export_filing": false, "loading": null, "discharge": true}]'::jsonb) || p) $$;
create function t.office_list() returns uuid language sql stable security definer as $$ select l.id from md.office_list l order by l.created_at desc, l.version desc limit 1 $$;
create function t.offices_do(action text, note text default null) returns text language sql stable as $$ select t.rpc('fn_office_list_step', jsonb_build_object('id', t.office_list(), 'action', action, 'note', note)) $$;
create function t.unl_row(code text) returns md.unl language sql stable security definer as $$ select u from md.unl u where u.unl_code = code $$;
grant execute on all functions in schema t to public;
insert into md.unl (unl_code, unl_name, cnt_code, cnt_name, seaport, active, tenant_id, row_key) select 'EGNW1', 'New office', 'EG', 'Egypt', true, true, u.tenant_id, 'EGNW1' from md.unl u where u.unl_code = 'EGALY';
set role authenticated;
select t.as_person('manager');

-- every order line on its way: counted here from the tables, not from the report
reset role;
create temp table truth as select x.id, x.quantity, s.reference, coalesce(z.qty, 0) as declared, (x.po_line_id is not null) as bought from ops.shipment_line x join public.shipments s on s.id = x.shipment_id and not s.is_test and s.status <> 'CANCELLED'
  left join (select y.shipment_line_id as id, sum(y.quantity) as qty from cst.declaration_source y join cst.declaration_line l on l.id = y.declaration_line_id join cst.declaration d on d.id = l.declaration_id and d.status <> 'CANCELLED' group by 1) z on z.id = x.id where x.tenant_id = t.id('NILE');
grant select on truth to public;
set role authenticated;
select t.ok('order lines', 'each shipment line is there once, with its quantity', (select count(*) = (select count(*) from truth) and count(*) = count(distinct r ->> 'id') and bool_and(q.id is not null and (r ->> 'quantity')::numeric = q.quantity and (r ->> 'declared')::numeric = q.declared) from jsonb_array_elements(public.fn_lines_report('{"size": 5000}') -> 'rows') r left join truth q on q.id = (r ->> 'id')::uuid));
select t.ok('order lines', 'filters: bought and sold', t.on_way('{"kind": "PO"}') = (select count(*) from truth where bought) and t.on_way('{"kind": "SO"}') = (select count(*) from truth where not bought));
select t.ok('order lines', 'filters: not, partly, fully and too much declared are all lines, each once', t.on_way('{"declared": "NONE"}') = (select count(*) from truth where declared = 0) and t.on_way('{"declared": "PART"}') = (select count(*) from truth where declared > 0 and declared < quantity)
  and t.on_way('{"declared": "FULL"}') = (select count(*) from truth where declared = quantity) and t.on_way('{"declared": "MORE"}') = (select count(*) from truth where declared > quantity));
select t.ok('order lines', 'filters: held and free are all lines; a held line says why and how much', t.on_way('{"held": "HELD"}') + t.on_way('{"held": "FREE"}') = (select count(*) from truth) and t.on_way('{"held": "HELD"}') > 0
  and (select bool_and(r ->> 'why' is not null and (r ->> 'held')::numeric between 0 and (r ->> 'quantity')::numeric) from jsonb_array_elements(public.fn_lines_report('{"held": "HELD", "size": 5000}') -> 'rows') r));
select t.ok('order lines', 'filters: declared under an older approved version', t.on_way('{"version": "OLDER"}') + t.on_way('{"version": "CURRENT"}') = (select count(*) from truth) and (select bool_and((r ->> 'older')::boolean and (r #>> '{declarations,0,version}')::int < (r ->> 'version')::int) from jsonb_array_elements(public.fn_lines_report('{"version": "OLDER"}') -> 'rows') r));
select t.ok('order lines', 'filters: shipment, declaration, words of the goods and days', t.on_way(jsonb_build_object('shipment', (select reference from truth order by reference limit 1))) >= 1 and t.on_way('{"declaration": "EQD-1"}') = 1 and t.on_way('{"q": "q-press"}') > 0 and t.on_way('{"q": "no such goods"}') = 0 and t.on_way('{"to": "2000-01-01"}') = 0);
select t.ok('order lines', 'page by page: no line twice, none left out', (select count(distinct r ->> 'id') = (select count(*) from truth) from generate_series(0, 400, 20) s cross join lateral jsonb_array_elements(public.fn_lines_report(jsonb_build_object('size', 20, 'start', s)) -> 'rows') r));
select t.ok('order lines', 'what is held is added up for each currency by itself', (select count(*) = count(distinct (g ->> 'kind') || (g ->> 'currency')) and count(*) > 0 from jsonb_array_elements(public.fn_lines_report('{}') -> 'held_worth') g));
select t.refused('order lines', 'a filter that does not exist', $$select public.fn_lines_report('{"held": "X"}')$$, 'does not exist');
select t.as_person('other_manager');
select t.ok('order lines', 'another organization sees none of these lines', not exists (select 1 from jsonb_array_elements(public.fn_lines_report('{"size": 5000}') -> 'rows') r join truth q on q.id = (r ->> 'id')::uuid));

-- customs offices: a list with its source
select t.as_person('manager');
select t.refused('wrong input', 'a list of customs offices without its source', t.offices('{"paper_ref": " "}'), 'where the list can be read');
select t.refused('wrong input', 'a list of customs offices without its day', t.offices('{"published_on": ""}'), 'day the list was published');
select t.refused('wrong input', 'a list of customs offices from tomorrow', t.offices(jsonb_build_object('published_on', current_date + 1)), 'future');
select t.refused('wrong input', 'a list of customs offices without a country', t.offices('{"country": "XX"}'), 'country');
select t.refused('wrong input', 'a list of customs offices without rows', t.offices('{"rows": []}'), 'no rows');
select t.refused('wrong input', 'a list of customs offices with unknown places only', t.offices('{"rows": [{"place_code": "EGQQQ", "import_filing": true}]}'), 'No row of this list');
select t.ok('offices', 'an office that nobody described is blocked', cst.fn_place_refused(t.id('NILE'), 'EGNW1', 'POF_IMPORT', current_date) = 'NOT_CONFIRMED');
reset role;
select t.breaks('bring in a list of customs offices', 'manager', t.offices('{"rows": [{"place_code": "eg nw1", "name": "New office", "office_code": "of-1", "import_filing": true, "export_filing": false, "discharge": true}, {"place_code": "EGXIM", "import_filing": true, "export_filing": true}, {"place_code": "EGQQQ", "import_filing": true}, {"place_code": "QYXPT", "loading": true}, {"place_code": "EGNW1", "loading": true}, {"place_code": "EGCAI", "import_filing": true}, {"place_code": "EGBBB"}]}'), 'md.office_list_row', '{md.office_list,md.office_list_row}');
set role authenticated;
select t.ok('offices', 'every row says what it would do', (select jsonb_object_agg(r ->> 'nr', r ->> 'state') = '{"1": "CHANGED", "2": "CHANGED", "3": "UNKNOWN_PLACE", "4": "OTHER_COUNTRY", "5": "TWICE", "6": "SAME", "7": "SAYS_NOTHING"}' or (select jsonb_object_agg(r ->> 'nr', r ->> 'state') = '{"1": "NEW", "2": "CHANGED", "3": "UNKNOWN_PLACE", "4": "OTHER_COUNTRY", "5": "TWICE", "6": "SAME", "7": "SAYS_NOTHING"}' from jsonb_array_elements(public.fn_office_lists(jsonb_build_object('list', t.office_list())) -> 'rows') r) from jsonb_array_elements(public.fn_office_lists(jsonb_build_object('list', t.office_list())) -> 'rows') r), (public.fn_office_lists(jsonb_build_object('list', t.office_list())) -> 'rows')::text);
select t.ok('offices', 'a list that nobody approved changes nothing', cst.fn_place_refused(t.id('NILE'), 'EGNW1', 'POF_IMPORT', current_date) = 'NOT_CONFIRMED');
select t.refused('again', 'a second list of the same country beside it', t.offices('{}'), 'waits for its approval');
select t.refused('no right', 'a manager approves a list of customs offices', t.offices_do('APPROVE'), 'Only a portal admin');
select t.as_person('platform');
select t.refused('wrong input', 'a list of customs offices refused without a reason', t.offices_do('REFUSE'), 'Enter the reason');
reset role;
select t.breaks('decide on a list of customs offices', 'platform', t.offices_do('APPROVE'), 'md.unl', '{md.office_list,md.office_list_row,md.unl}');
set role authenticated;
select t.refused('again', 'a list of customs offices approved twice', t.offices_do('APPROVE'), 'does not fit');
select t.ok('offices', 'the office may do what the list says, and nothing more', cst.fn_place_refused(t.id('NILE'), 'EGNW1', 'POF_IMPORT', current_date) is null and cst.fn_place_refused(t.id('NILE'), 'EGNW1', 'POF_EXPORT', current_date) = 'NO' and cst.fn_place_refused(t.id('NILE'), 'EGNW1', 'POD', current_date) is null and cst.fn_place_refused(t.id('NILE'), 'EGNW1', 'POL', current_date) = 'NOT_CONFIRMED'
  and (t.unl_row('EGNW1')).customs_office_code = 'OF-1' and (t.unl_row('EGNW1')).source_ref = 'Test list · 2026-01-10' and (t.unl_row('EGXIM')).export_filing and (t.unl_row('EGXIM')).customs_office_code = 'OFF-7', (t.unl_row('EGNW1'))::text);
select t.ok('offices', 'another country and a place without a statement are not touched', (t.unl_row('QYXPT')).source_ref is null and (t.unl_row('EGBBB')).import_filing is null);
select t.ok('offices', 'the gaps name the places that nobody described, and the offices that are not in the list', (select bool_or(g ->> 'code' = 'EGBBB' and g ->> 'import_filing' is null) and bool_or(g ->> 'code' = 'EGALY' and (g ->> 'not_in_list')::boolean) and not bool_or(g ->> 'code' = 'EGCAI') from jsonb_array_elements(public.fn_office_lists('{}') #> '{gaps,rows}') g), (public.fn_office_lists('{}') -> 'gaps')::text);
select t.refused('offices', 'the same file again', t.offices('{"rows": [{"place_code": "eg nw1", "name": "New office", "office_code": "of-1", "import_filing": true, "export_filing": false, "discharge": true}, {"place_code": "EGXIM", "import_filing": true, "export_filing": true}, {"place_code": "EGQQQ", "import_filing": true}, {"place_code": "QYXPT", "loading": true}, {"place_code": "EGNW1", "loading": true}, {"place_code": "EGCAI", "import_filing": true}, {"place_code": "EGBBB"}]}'), 'counts already');
do $$ begin perform t.do(t.offices('{"title": "Own list"}')); end $$;
select t.refused('offices', 'the one who brought it in does not approve it', t.offices_do('APPROVE'), 'you brought it in');
do $$ begin perform t.do(t.offices_do('REFUSE', 'Wrong file')); end $$;
reset role;
-- somebody changes one of the two places afterwards; then the list is taken back
update md.unl set export_filing = false where unl_code = 'EGXIM';
set role authenticated;
do $$ begin perform t.do(t.rpc('fn_office_list_step', jsonb_build_object('id', l.id, 'action', 'TAKE_BACK', 'note', 'The authority withdrew it'))) from md.office_list l where l.status = 'APPROVED'; end $$;
select t.ok('offices', 'taken back, the places are as before; a later change of a person stays', (t.unl_row('EGNW1')).import_filing is null and (t.unl_row('EGNW1')).customs_office_code is null and (t.unl_row('EGNW1')).source_ref is null and not (t.unl_row('EGXIM')).export_filing and cst.fn_place_refused(t.id('NILE'), 'EGNW1', 'POF_IMPORT', current_date) = 'NOT_CONFIRMED', (t.unl_row('EGNW1'))::text);
select t.as_person('purchaser');
select t.refused('no right', 'a purchaser brings in a list of customs offices', t.offices('{}'), 'Only a manager|switched off');
select t.refused('offices', 'a purchaser opens the lists', 'select public.fn_office_lists()', 'Only a manager|switched off');
reset role;
