-- Permits of authorities and the list of open steps (docs/adr/0088).
set client_min_messages = warning;
reset role;
create function t.permit_sql(p jsonb) returns text language sql stable as $$ select format('select public.fn_permit_save(%L)', '{"authority": "GOEIC", "kind": "IMPORT", "issued_on": "2026-06-01", "paper": "permit.pdf"}'::jsonb || p) $$;
create function t.permit_of(p_no text) returns uuid language sql stable security definer as $$ select id from cst.permit where permit_no = p_no order by created_at desc limit 1 $$;
create function t.permit_seen(p_no text) returns jsonb language sql stable as $$ select x from jsonb_array_elements(public.fn_permit_home() -> 'permits') x where x ->> 'no' = p_no $$;
create function t.permit_use(p_no text, p jsonb) returns text language sql stable as $$ select format('select public.fn_permit_use(%L)', jsonb_build_object('permit', t.permit_of(p_no), 'line', t.id('permit line')) || p) $$;
create function t.permit_end(p_no text, why text default 'Withdrawn') returns text language sql stable as $$ select format('select public.fn_permit_end(%L, %L)', t.permit_of(p_no), why) $$;
create function t.permit_back(p_no text, why text default 'Wrong goods') returns text language sql stable security definer as $$ select format('select public.fn_permit_use_back(%s, %L)', (select min(u.id) from cst.permit_use u where u.permit_id = t.permit_of(p_no)), why) $$;
create function t.approved(p_authority text) returns numeric language sql stable security definer as $$ select cst.fn_approved_qty(t.id('permit line'), p_authority) $$;
create function t.steps(p_list text, p_kind text, p_ref text default null) returns int language sql stable as $$ select count(*)::int from jsonb_array_elements(public.fn_open_steps() -> p_list) x where x ->> 'kind' = p_kind and (p_ref is null or x ->> 'ref' = p_ref) $$;
grant execute on all functions in schema t to public;

set role authenticated;
select t.as_person('manager');
select t.refused('wrong input', 'a permit without its paper', t.permit_sql('{"no": "P-1", "paper": " "}'), 'Enter the paper');
select t.refused('permits', 'without its number', t.permit_sql('{"no": ""}'), 'Enter the number');
select t.refused('permits', 'of nobody', t.permit_sql('{"no": "P-1", "authority": "XXX"}'), 'Choose the authority');
select t.refused('permits', 'of another authority without its name', t.permit_sql('{"no": "P-1", "authority": "OTHER"}'), 'Choose the authority');
select t.refused('permits', 'of a day that is still to come', t.permit_sql(jsonb_build_object('no', 'P-1', 'issued_on', current_date + 2)), 'in the future');
select t.refused('permits', 'that ends before it begins', t.permit_sql('{"no": "P-1", "valid_until": "2026-05-01"}'), 'before the first day');
select t.refused('permits', 'a quantity without a unit', t.permit_sql('{"no": "P-1", "quantity": "5"}'), 'together with its unit');
select t.refused('permits', 'for goods that do not exist', t.permit_sql('{"no": "P-1", "item": "NOTHING-1"}'), 'goods from the list');
select t.refused('permits', 'held by a stranger', t.permit_sql('{"no": "P-1", "holder": "EGX99999999"}'), 'external organizations');
select t.as_person('w_auditor');
select t.refused('no right', 'an auditor enters a permit', t.permit_sql('{"no": "P-1"}'), 'see this, not change it');
select t.as_person('other_manager');
select t.refused('permits', 'another organization changes it', t.permit_sql(jsonb_build_object('no', 'P-1', 'id', gen_random_uuid())), 'not found|switched off');
reset role;
select t.breaks('enter a permit', 'manager', t.permit_sql(jsonb_build_object('no', 'P-1', 'valid_until', current_date + 20)), 'cst.permit', '{cst.permit}');
set role authenticated;
select t.as_person('manager');
select t.refused('again', 'the same permit entered twice', t.permit_sql('{"no": "p-1"}'), 'is there already');
select t.ok('permits', 'it is kept with its holder and days', t.permit_seen('P-1') @> '{"authority": "GOEIC", "holder": null, "late": false, "ended_on": null}', t.permit_seen('P-1')::text);
select t.ok('permits', 'its last day is an open step', t.steps('open', 'DAY', 'P-1') = 1);
do $$ begin perform t.do(t.permit_sql(jsonb_build_object('no', 'P-2', 'valid_until', current_date + 300))); end $$;
select t.ok('permits', 'a newer one takes its place', t.steps('open', 'DAY', 'P-1') = 0);

-- an approval belongs to exact units of a line
select t.keep('permit line', (select (x ->> 'id')::uuid from jsonb_array_elements(public.fn_permit_lines(t.permit_of('P-2'))) x where (x ->> 'left')::numeric >= 4 order by x ->> 'shipment', x ->> 'id' limit 1));
create temp table line_was as select (x ->> 'left')::numeric as n, x ->> 'uom' as uom, x ->> 'item' as item from jsonb_array_elements(public.fn_permit_lines(t.permit_of('P-2'))) x where x ->> 'id' = t.id('permit line')::text;
grant select on line_was to public;
select t.refused('wrong input', 'more goods than the shipment has', t.permit_use('P-2', jsonb_build_object('quantity', (select n + 1 from line_was))), 'still need an approval');
select t.refused('permits', 'nothing', t.permit_use('P-2', '{"quantity": "0"}'), 'Enter the quantity');
select t.refused('permits', 'goods of no shipment', t.permit_use('P-2', jsonb_build_object('quantity', '1', 'line', gen_random_uuid())), 'goods of a shipment');
select t.as_person('w_auditor');
select t.refused('no right', 'an auditor approves goods', t.permit_use('P-2', '{"quantity": "1"}'), 'see this, not change it');
reset role;
select t.breaks('approve goods', 'manager', t.permit_use('P-2', '{"quantity": "1"}'), 'cst.permit_use', '{cst.permit_use}');
set role authenticated;
select t.as_person('manager');
do $$ declare q text := t.permit_use('P-2', jsonb_build_object('quantity', '2', 'key', gen_random_uuid())); begin perform t.do(q); perform t.do(q); end $$;
select t.ok('again', 'the same goods approved twice count once', t.approved('GOEIC') = 3, t.approved('GOEIC')::text);
select t.ok('permits', 'three units have the approval of this authority and none of another', t.approved('GOEIC') = 3 and t.approved('NFSA') = 0);
select t.ok('permits', 'the rest still waits for it', (select (x ->> 'left')::numeric from jsonb_array_elements(public.fn_permit_lines(t.permit_of('P-1'))) x where x ->> 'id' = t.id('permit line')::text) = (select n - 3 from line_was));
do $$ begin perform t.do(t.permit_sql(jsonb_build_object('no', 'P-Q', 'authority', 'NFSA', 'quantity', 2, 'uom', (select uom from line_was), 'item', (select item from line_was)))); perform t.do(t.permit_sql('{"no": "P-U", "authority": "EDA", "quantity": 2, "uom": "ZZZ"}')); end $$;
select t.refused('permits', 'more than the permit allows', t.permit_use('P-Q', '{"quantity": "3"}'), 'Only 2 are left on this permit');
select t.refused('permits', 'in another unit', t.permit_use('P-U', '{"quantity": "1"}'), 'counts in ZZZ');
do $$ begin perform t.do(t.permit_use('P-Q', '{"quantity": "2"}')); end $$;
select t.refused('permits', 'the permit is made smaller than what was approved', t.permit_sql(jsonb_build_object('id', t.permit_of('P-Q'), 'no', 'P-Q', 'authority', 'NFSA', 'quantity', 1, 'uom', (select uom from line_was))), 'Take them back first');

-- taken back: it stays in the history and the goods wait again
select t.refused('wrong input', 'an approval taken back without a reason', t.permit_back('P-2', ' '), 'Enter the reason');
select t.refused('permits', 'an approval that is not there', 'select public.fn_permit_use_back(-1, ''x'')', 'was not found');
select t.as_person('w_auditor');
select t.refused('no right', 'an auditor takes an approval back', t.permit_back('P-2'), 'see this, not change it');
reset role;
select t.breaks('take an approval back', 'manager', t.permit_back('P-2'), 'cst.permit_use', '{cst.permit_use}');
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(t.permit_back('P-2', 'Again')); end $$;
select t.ok('again', 'an approval taken back twice keeps the first reason', t.permit_seen('P-2') @> '{"uses": [{"quantity": 1, "back_why": "Wrong goods"}]}', t.permit_seen('P-2')::text);
select t.ok('permits', 'the goods wait for the approval again', t.approved('GOEIC') = 2);

-- an ended permit counts no more and stays in the list
select t.refused('wrong input', 'a permit ended without a reason', t.permit_end('P-Q', ''), 'Enter the reason');
select t.as_person('w_auditor');
select t.refused('no right', 'an auditor ends a permit', t.permit_end('P-Q'), 'see this, not change it');
reset role;
select t.breaks('end a permit', 'manager', t.permit_end('P-Q'), 'cst.permit', '{cst.permit}');
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(t.permit_end('P-Q', 'Again')); end $$;
select t.ok('again', 'a permit ended twice keeps the first reason', t.permit_seen('P-Q') ->> 'ended_why' = 'Withdrawn');
select t.ok('permits', 'an ended permit covers nothing any more, and stands under finished', t.approved('NFSA') = 0 and t.steps('done', 'PERMIT', 'P-Q') = 1);
select t.refused('permits', 'goods on an ended permit', t.permit_use('P-Q', '{"quantity": "1"}'), 'no longer valid');
select t.refused('permits', 'an ended permit is changed', t.permit_sql(jsonb_build_object('id', t.permit_of('P-Q'), 'no', 'P-Q')), 'has ended');

-- the list: everybody sees the steps of the own work, and a finished step leaves it
select t.ok('open steps', 'tasks of the customs files, goods of the warehouse and last days stand together', t.steps('open', 'ITEM') > 0 and t.steps('open', 'STORE') > 0 and t.steps('open', 'DAY') > 0);
select t.ok('open steps', 'finished ones have their day and person', (select bool_and(x ->> 'at' is not null) and count(*) > 0 from jsonb_array_elements(public.fn_open_steps() -> 'done') x));
select t.ok('open steps', 'no step is open and finished at once', not exists (select 1 from jsonb_array_elements(public.fn_open_steps() -> 'open') a join jsonb_array_elements(public.fn_open_steps() -> 'done') b on (a ->> 'kind', a ->> 'step', a ->> 'of') = (b ->> 'kind', b ->> 'step', b ->> 'of') where a ->> 'kind' in ('ITEM', 'STORE')));
select t.as_person('warehouse');
select t.ok('open steps', 'the warehouse sees its goods and no customs tasks', t.steps('open', 'STORE') > 0 and t.steps('open', 'ITEM') + t.steps('open', 'FILE') = 0 and not (public.fn_open_steps() -> 'permits')::boolean);
select t.as_person('other_manager');
select t.ok('open steps', 'another organization sees none of these', not exists (select 1 from jsonb_array_elements(public.fn_open_steps() -> 'open') x where x ->> 'ref' in ('P-1', 'CF-3', 'GC-1')));
set role anon;
select t.refused('open steps', 'nobody asks without signing in', 'select public.fn_open_steps()', 'permission denied');
reset role;
