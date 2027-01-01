-- One customs file for each shipment with several declarations (docs/adr/0090): what is declared, what is released, containers, and how a declaration was filed.
set client_min_messages = warning;
reset role;
update ops.order_control set from_day = current_date - 30 where tenant_id = t.id('NILE');
create function t.whole(ship text) returns jsonb language sql stable as $$ select t.cf_got(ship) -> 'whole' $$;
create function t.whole_sql(ship text, a text, more jsonb default '{}') returns text language sql stable as $$ select t.cf_sql('fn_file_whole_save', ship, jsonb_build_object('action', a) || more) $$;
create function t.waiting(ship text) returns jsonb language sql stable as $$ select x from jsonb_array_elements(public.fn_customs_waiting()) x where x ->> 'ref' = (select s.reference from public.shipments s where s.id = t.id(ship)) $$;
create function t.released_on(ship text) returns date language sql stable security definer as $$ select m.actual_at::date from ops.milestone m where m.shipment_id = t.id(ship) and m.event_code = 'RELEASED' $$;
create function t.box(ship text, box text) returns jsonb language sql stable as $$ select x from jsonb_array_elements(t.whole(ship) -> 'containers') x where x ->> 'no' = box $$;
create function t.box_set(ship text, box text, col text, day date) returns text language sql stable security definer as $$ select format('update ops.consignment_unit set %I = %L where shipment_id = %L and container_no = %L', col, day, t.id(ship), box) $$;
create function t.part_decl(ship text, no text) returns jsonb language sql stable as $$ select x from jsonb_array_elements(t.whole(ship) -> 'declarations') x where x ->> 'no' = no $$;
grant execute on all functions in schema t to public;
set role authenticated;
select t.as_person('manager');
do $$ begin
  perform t.k_order('PO', 'WF-1', jsonb_build_array(t.o_line(1, 'T-RAW', 400), t.o_line(2, 'T-RAW2', 300), t.o_line(3, 'T-RAW', 50)));
  perform t.keep('WF', t.go(t.from_sql(jsonb_build_array(jsonb_build_object('line_id', t.ol('WF-1', 1), 'qty', 400), jsonb_build_object('line_id', t.ol('WF-1', 2), 'qty', 300))))::uuid);
  perform t.keep('WF-2', t.go(t.from_sql(jsonb_build_array(jsonb_build_object('line_id', t.ol('WF-1', 3), 'qty', 50))))::uuid);
end $$;
reset role;
insert into ops.consignment_unit (shipment_id, tenant_id, unit_type, container_no, size_type) select t.id('WF'), t.id('NILE'), 'CONTAINER', c, 'CNDYGP-40HC' from unnest(array['TSTU1000003', 'TSTU1000019']) c;
insert into ops.milestone (shipment_id, tenant_id, event_code, actual_at, source) select t.id(k), t.id('NILE'), 'DEPARTURE', now() - interval '9 days', 'MANUAL' from unnest(array['WF', 'WF-2']) k on conflict (shipment_id, event_code) do update set actual_at = excluded.actual_at;
select t.cf_open('WF'); select t.cf_open('WF-2');
set role authenticated;

-- one number above the parts
select t.ok('whole file', 'every shipment has one file with its number, and the next one counts on', t.whole('WF') ->> 'no' ~ '^CST-[0-9]{5}$' and right(t.whole('WF-2') ->> 'no', 5)::int = right(t.whole('WF') ->> 'no', 5)::int + 1, t.whole('WF')::text);
do $$ begin perform t.do(t.cf_step('WF', 'SPLIT', 'The second container')); end $$;
select t.ok('whole file', 'a part more has the same number', jsonb_array_length(t.whole('WF') -> 'parts') = 2 and t.cf_got('WF', 2) #> '{whole,no}' = t.whole('WF') -> 'no');
reset role;
select t.refused('whole file', 'a shipment gets a second file', format('insert into cst.shipment_customs (shipment_id, tenant_id, seq) values (%L, %L, 9999)', t.id('WF'), t.id('NILE')), 'duplicate key');
set role authenticated;

-- nothing declared: everything is left, with the regime the app proposes
select t.ok('whole file', 'the app proposes the regime of the goods that are left', jsonb_array_length(t.whole('WF') -> 'goods') = 2 and t.whole('WF') #>> '{goods,0,regime}' = 'HOME_USE' and t.whole('WF') #>> '{goods,0,basis}' = 'PLAIN', t.whole('WF')::text);
select t.ok('whole file', 'the shipment waits for its first declaration', t.waiting('WF') @> '{"declared": 0, "released": 0}');
select t.ok('whole file', 'a new declaration starts with the goods of the regime that was chosen', jsonb_array_length(public.fn_customs_start(t.id('WF'), 'HOME_USE') -> 'lines') = 2 and jsonb_array_length(public.fn_customs_start(t.id('WF'), 'TEMP_ADMISSION') -> 'lines') = 0);

-- the first declaration, for one container
select t.refused('whole file', 'a container of another shipment', t.k_in('WF-D1', 'WF', jsonb_build_array(t.k_line('T-RAW', 400)), '{"containers": ["CSQU3054383"]}'), 'is not on this shipment');
do $$ begin perform t.do(t.k_in('WF-D1', 'WF', jsonb_build_array(t.k_line('T-RAW', 400)), jsonb_build_object('containers', jsonb_build_array('TSTU1000003'), 'status', 'RELEASED', 'released_at', current_date, 'filed_by', 'NAFEZA'))); end $$;
select t.ok('whole file', 'one released declaration does not release the shipment while goods are left', t.whole('WF') @> '{"n": 1, "released": 1, "goods_left": true, "done": false}' and t.released_on('WF') is null, t.whole('WF')::text);
select t.ok('whole file', 'it stays on the list TO DECLARE', t.waiting('WF') @> '{"declared": 1, "released": 1}');
select t.ok('whole file', 'the next declaration starts with what is left, under the same ACID', public.fn_customs_start(t.id('WF')) @> '{"lines": [{"item_code": "T-RAW2", "quantity": 300}]}' and jsonb_array_length(public.fn_customs_start(t.id('WF')) -> 'lines') = 1);
select t.ok('whole file', 'the page of the shipment says so too', public.fn_shipment_next(t.id('WF')) @> '{"state": "OPEN", "declared": 1, "released": 1, "goods_left": true}', public.fn_shipment_next(t.id('WF'))::text);

-- containers
select t.as_person('w_auditor');
select t.refused('no right', 'an auditor writes about a container', t.whole_sql('WF', 'WAITS', '{"container": "TSTU1000019", "port": "EGZZP"}'), 'see this, not change it');
select t.as_person('other_manager');
select t.refused('whole file', 'another organization changes the file', t.whole_sql('WF', 'REST', '{"reason": "x", "paper": "y"}'), 'was not found|switched off');
select t.as_person('manager');
select t.refused('wrong input', 'a container left in a port that does not exist', t.whole_sql('WF', 'WAITS', '{"container": "TSTU1000019", "port": "XXXXX"}'), 'Choose the port');
select t.refused('whole file', 'a container that is not on the shipment', t.whole_sql('WF', 'WAITS', '{"container": "CSQU3054383", "port": "EGZZP"}'), 'is not on this shipment');
reset role;
select t.breaks('say where a container waits', 'w_customs', t.whole_sql('WF', 'WAITS', jsonb_build_object('container', 'TSTU1000019', 'port', 'EGZZP', 'day', current_date + 20)), 'ops.consignment_unit', '{ops.consignment_unit}') from t.as_person('w_customs');
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(t.whole_sql('WF', 'WAITS', jsonb_build_object('container', 'TSTU1000019', 'port', 'EGZZP', 'day', current_date + 20))); end $$;
select t.ok('whole file', 'the container that stayed in another port shows the port and the new day', t.box('WF', 'TSTU1000019') @> jsonb_build_object('waits_at', 'EGZZP', 'waits_until', current_date + 20, 'declared', false), t.box('WF', 'TSTU1000019')::text);
reset role;
select t.ok('again', 'the same port written twice is one change', (select count(*) = 1 from audit.change_log c where c.table_name = 'ops.consignment_unit' and c.new_values ->> 'waits_at' = 'EGZZP'));
select t.refused('whole file', 'a container without a declaration leaves', t.box_set('WF', 'TSTU1000019', 'left_on', current_date), 'is in no declaration yet');
do $$ begin execute t.box_set('WF', 'TSTU1000003', 'arrived_on', current_date - 2); execute t.box_set('WF', 'TSTU1000003', 'left_on', current_date); end $$;
select t.ok('whole file', 'the container whose goods are released leaves', (select u.left_on = current_date from ops.consignment_unit u where u.shipment_id = t.id('WF') and u.container_no = 'TSTU1000003'));
do $$ begin execute t.box_set('WF', 'TSTU1000019', 'arrived_on', current_date); end $$;
select t.ok('whole file', 'the customs team is told when the other one comes', exists (select 1 from public.workflow_notifications n where n.tenant_id = t.id('NILE') and n.title = 'A container has arrived' and n.message like '%TSTU1000019%' and t.id('w_customs') = any (n.user_ids)));
set role authenticated;
select t.as_person('manager');
select t.refused('whole file', 'a container that is here waits in no other port', t.whole_sql('WF', 'WAITS', '{"container": "TSTU1000019", "port": "EGZZP"}'), 'has arrived already');

-- the second declaration, filed by hand
select t.refused('wrong input', 'a declaration by hand without its paper', t.k_in('WF-D2', 'WF', jsonb_build_array(t.k_line('T-RAW2', 300)), '{"filed_by": "MANUAL", "customs_office": "EGCAI", "manual_reason": "Container left in the transit port"}'), 'filed by hand needs its number');
do $$ begin perform t.do(t.k_in('WF-D2', 'WF', jsonb_build_array(t.k_line('T-RAW2', 300)), '{"filed_by": "MANUAL", "customs_office": "EGCAI", "manual_reason": "Container left in the transit port", "manual_paper": "icd-2.pdf", "containers": ["TSTU1000019"]}')); end $$;
select t.ok('whole file', 'it is kept with its reason and paper', t.part_decl('WF', 'WF-D2') @> '{"filed_by": "MANUAL", "reason": "Container left in the transit port", "paper": "icd-2.pdf", "containers": ["TSTU1000019"]}');
select t.ok('whole file', 'partly released, one of two', t.whole('WF') @> '{"n": 2, "released": 1, "goods_left": false, "done": false}' and t.released_on('WF') is null and t.waiting('WF') is null, t.whole('WF')::text);
reset role;
select t.refused('whole file', 'its container leaves before the release', t.box_set('WF', 'TSTU1000019', 'left_on', current_date), 'Not everything in container');

-- with a paper of customs it may leave earlier
set role authenticated;
select t.as_person('manager');
select t.refused('wrong input', 'an earlier way out without its paper', t.whole_sql('WF', 'EARLY', '{"container": "TSTU1000019", "reason": "Cold goods"}'), 'reason and the paper');
select t.as_person('w_auditor');
select t.refused('no right', 'an auditor lets a container leave', t.whole_sql('WF', 'EARLY', '{"container": "TSTU1000019", "reason": "Cold goods", "paper": "C-1"}'), 'see this, not change it');
reset role;
select t.breaks('let a container leave earlier', 'w_customs', t.whole_sql('WF', 'EARLY', '{"container": "TSTU1000019", "reason": "Cold goods", "paper": "C-1"}'), 'cst.container_early', '{cst.container_early}') from t.as_person('w_customs');
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(t.whole_sql('WF', 'EARLY', '{"container": "TSTU1000019", "reason": "Other reason", "paper": "C-2"}')); end $$;
select t.ok('again', 'the same container allowed twice keeps the first paper', t.box('WF', 'TSTU1000019') #>> '{early,paper}' = 'C-1' and t.box('WF', 'TSTU1000019') ->> 'why' is null);
do $$ begin perform t.do(t.whole_sql('WF', 'EARLY_BACK', '{"container": "TSTU1000019"}')); end $$;
select t.ok('whole file', 'and it can be taken back while the container is here', t.box('WF', 'TSTU1000019') ->> 'why' = 'NOT_RELEASED');

-- the part of each declaration
select t.ok('whole file', 'with two parts and no route nobody guesses the part', t.part_decl('WF', 'WF-D2') ->> 'part' is null and exists (select 1 from jsonb_array_elements(public.fn_file_home() -> 'files') x where x ->> 'id' = t.cf('WF')::text and (x ->> 'unplaced')::int = 2));
select t.ok('whole file', 'with one part it is that part', (select x ->> 'unplaced' = '0' from jsonb_array_elements(public.fn_file_home() -> 'files') x where x ->> 'id' = t.cf('WF-2')::text));
select t.refused('wrong input', 'a part of another shipment', t.whole_sql('WF', 'PART', jsonb_build_object('declaration', t.decl('WF-D2'), 'part', t.cf('WF-2'))), 'Choose a part');
select t.as_person('w_auditor');
select t.refused('no right', 'an auditor chooses the part of a declaration', t.whole_sql('WF', 'PART', jsonb_build_object('declaration', t.decl('WF-D2'), 'part', t.cf('WF', 2))), 'see this, not change it');
reset role;
select t.breaks('choose the part of a declaration', 'w_customs', t.whole_sql('WF', 'PART', jsonb_build_object('declaration', t.decl('WF-D2'), 'part', t.cf('WF', 2))), 'cst.declaration', '{cst.declaration}') from t.as_person('w_customs');
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(t.whole_sql('WF', 'PART', jsonb_build_object('declaration', t.decl('WF-D2'), 'part', t.cf('WF', 2)))); end $$;
select t.ok('again', 'the same part chosen twice stays', t.part_decl('WF', 'WF-D2') ->> 'part' = t.cf('WF', 2)::text);

-- released when everything is
do $$ begin perform t.do(t.k_again('WF-D2', jsonb_build_object('decl_type', 'ICD', 'status', 'RELEASED', 'released_at', current_date))); end $$;
select t.ok('whole file', 'the last release releases the shipment', t.whole('WF') @> '{"n": 2, "released": 2, "done": true}' and t.released_on('WF') is not null, t.whole('WF')::text);

reset role;
do $$ begin execute t.box_set('WF', 'TSTU1000019', 'left_on', current_date); end $$;
select t.ok('whole file', 'and its container leaves', (select u.left_on is not null from ops.consignment_unit u where u.shipment_id = t.id('WF') and u.container_no = 'TSTU1000019'));
set role authenticated;

-- goods that never come to customs
select t.refused('wrong input', 'goods left out while nothing is declared', t.whole_sql('WF-2', 'REST', '{"reason": "Lost", "paper": "P"}'), 'No declaration of this shipment');
do $$ begin perform t.do(t.k_in('WF-D3', 'WF-2', jsonb_build_array(t.k_line('T-RAW', 30)), jsonb_build_object('status', 'RELEASED', 'released_at', current_date))); end $$;
select t.ok('whole file', '20 of 50 kg are left', t.whole('WF-2') #>> '{goods,0,quantity}' = '20' and not (t.whole('WF-2') ->> 'done')::boolean);
select t.refused('whole file', 'left out without a paper', t.whole_sql('WF-2', 'REST', '{"reason": "Lost"}'), 'reason and the paper');
select t.as_person('w_auditor');
select t.refused('no right', 'an auditor leaves goods out', t.whole_sql('WF-2', 'REST', '{"reason": "Lost", "paper": "P-1"}'), 'see this, not change it');
reset role;
select t.breaks('leave out goods that never came', 'w_customs', t.whole_sql('WF-2', 'REST', '{"reason": "Lost at sea", "paper": "P-1"}'), 'cst.shipment_customs', '{cst.shipment_customs,ops.milestone}') from t.as_person('w_customs');
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(t.whole_sql('WF-2', 'REST', '{"reason": "Another reason", "paper": "P-2"}')); end $$;
select t.ok('again', 'goods left out twice keep the first reason', t.whole('WF-2') #>> '{rest,reason}' = 'Lost at sea');
select t.ok('whole file', 'then the shipment is released', (t.whole('WF-2') ->> 'done')::boolean and t.released_on('WF-2') is not null);
do $$ begin perform t.do(t.whole_sql('WF-2', 'REST_BACK')); end $$;
select t.ok('whole file', 'taken back, it waits again', not (t.whole('WF-2') ->> 'done')::boolean and t.released_on('WF-2') is null and t.waiting('WF-2') is not null);
select t.refused('whole file', 'an unknown step', t.whole_sql('WF', 'SOMETHING'), 'Unknown step');

-- a declaration starts from a shipment whose order is approved
reset role;
update public.shipments set is_request = true where id = t.id('WF-2');
set role authenticated;
select t.refused('whole file', 'a declaration on a shipping request', t.k_in('WF-D4', 'WF-2', jsonb_build_array(t.k_line('T-RAW', 1)), '{"status": "DRAFT"}'), 'still a shipping request');
reset role;
update public.shipments set is_request = false where id = t.id('WF-2');
select t.o_withdraw('PO', 'WF-1');
set role authenticated;
select t.refused('whole file', 'a declaration while the order is not approved', t.k_in('WF-D4', 'WF-2', jsonb_build_array(t.k_line('T-RAW', 1)), '{"status": "DRAFT"}'), 'is not approved');
reset role;
update ops.order_control set from_day = current_date + 1 where tenant_id = t.id('NILE');
