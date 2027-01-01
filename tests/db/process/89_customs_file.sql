-- The customs file of a shipment (docs/adr/0074): opened with the shipment (docs/adr/0097), the first question, routes with reasons, checklist, second person, facts of the authority, packages, closing.
set client_min_messages = warning;
reset role;
drop trigger t_permit_comes on cst.customs_file;
-- NILE has licences of a free zone from earlier files; here it says that it works on the mainland (docs/adr/0084)
update core.organizations set operating_regime = 'MNLD' where organization_id = t.id('NILE');
insert into public.modules (code, name, direction, scope, family) select 'FOU'::public.module_code, 'Foreign Outbound', 'OUTBOUND', 'FOREIGN', 'LOGISTICS' where not exists (select 1 from public.modules m where m.code = 'FOU');
create function t.cf(ship text, part int default 1) returns uuid language sql stable security definer as $$ select f.id from cst.customs_file f where f.shipment_id = t.id(ship) and f.part_no = part $$;
create function t.cf_got(ship text, part int default 1) returns jsonb language sql stable as $$ select public.fn_file_get(t.cf(ship, part)) $$;
create function t.cf_state(ship text, part int default 1) returns text language sql stable as $$ select t.cf_got(ship, part) ->> 'state' $$;
create function t.cf_sql(fn text, ship text, p jsonb, part int default 1) returns text language sql stable as $$ select format('select public.%I(%L)', fn, jsonb_build_object('id', t.cf(ship, part)) || p) $$;
create function t.cf_moves(ship text, a text, b text, u text, more jsonb default '{}') returns text language sql stable as $$ select t.cf_sql('fn_file_answer', ship, jsonb_build_object('from_place', a, 'to_place', b, 'use_code', u) || more) $$;
create function t.cf_route(ship text, r text, p text) returns text language sql stable as $$ select t.cf_sql('fn_file_choose', ship, jsonb_build_object('route', r, 'purpose', p)) $$;
create function t.cf_step(ship text, a text, note text default null, more jsonb default '{}') returns text language sql stable as $$ select t.cf_sql('fn_file_step', ship, jsonb_build_object('action', a, 'note', note) || more) $$;
create function t.cf_fact(ship text, k text, ref text, more jsonb default '{}') returns text language sql stable as $$ select t.cf_sql('fn_file_event_save', ship, jsonb_build_object('kind', k, 'reference', ref) || more) $$;
create function t.cf_item(ship text, s text, more jsonb default '{"status": "DONE", "reference": "R-1"}') returns text language sql stable security definer as $$ select format('select public.fn_file_item_save(%L)', jsonb_build_object('id', i.id) || more) from cst.customs_file_item i where i.file_id = t.cf(ship) and i.step = s $$;
create function t.cf_permit(ship text, more jsonb default '{}') returns text language sql stable as $$ select t.cf_sql('fn_zone_permit_save', ship, jsonb_build_object('procedure', 1, 'authority', 'GAFI', 'no', 'ZP-' || ship, 'issued_on', current_date) || more) $$;
create function t.cf_all(ship text, stages text) returns void language plpgsql as $$ declare i jsonb; begin
  if stages like '%PREPARE%' and jsonb_typeof(t.cf_got(ship) -> 'permit') = 'object' and t.cf_got(ship) #>> '{permit,now,no}' is null then perform t.do(t.cf_permit(ship)); end if;
  for i in select x from jsonb_array_elements(t.cf_got(ship) -> 'items') x where x ->> 'status' = 'OPEN' and x ->> 'stage' = any (string_to_array(stages, ' ')) loop perform t.do(t.cf_item(ship, i ->> 'step')); end loop; end $$;
create function t.cf_open(ship text, goes text default 'CUSTOMS') returns void language sql security definer as $$ insert into ops.shipment_handover (shipment_id, tenant_id, goes_to) select id, tenant_id, goes from public.shipments where id = t.id(ship) $$;
create function t.verdict_of(r text, p text) returns text language sql stable security definer as $$ select verdict from cst.file_fit where route = r and purpose = p $$;
insert into md.cnt (row_key, tenant_id, cnt_code, cnt_name, active) select 'EG', t.id('BYK'), 'EG', 'Egypt', true where not exists (select 1 from md.cnt where cnt_code = 'EG');
insert into cst.reg_source (code, module, jurisdiction, authority, regulation, says, url, evidence) values ('EG-TEMP-ADMISSION', 'CST', 'EG', 'Customs', 'Temporary admission', 'One year and six months', 'https://customs.gov.eg/', 'OFFICIAL') on conflict do nothing;

-- the rules themselves
select t.ok('customs file', 'every purpose of a direction has an answer for every route of it', count(*) = 0, string_agg(p || ' ' || r.code, ', '))
from (select distinct purpose p from cst.file_fit) x join cst.file_route r on r.direction = case left(p, 2) when 'IP' then 'IMPORT' else 'EXPORT' end where not exists (select 1 from cst.file_fit f where f.purpose = p and f.route = r.code);
select t.ok('customs file', 'every route has papers and tasks, and a source', count(*) = 0, string_agg(r.code, ', ')) from cst.file_route r where cardinality(r.sources) = 0 or not exists (select 1 from cst.file_step s where r.code = any (s.routes));
select t.ok('customs file', 'the checklist names only routes that exist', count(*) = 0, string_agg(x, ', ')) from cst.file_step s cross join unnest(s.routes) x where not exists (select 1 from cst.file_route r where r.code = x);

-- opened with the shipment
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.ship('CF-1'); perform t.ship('CF-2'); perform t.ship('CF-3'); perform t.ship('CF-4'); end $$;
reset role;
set session_replication_role = replica;
update public.shipments set module_id = (select id from public.modules where code = 'FOU') where id in (t.id('CF-3'), t.id('CF-4'));
set session_replication_role = origin;
select t.ok('customs file', 'every import and export has its file as soon as it is there', (select count(*) from cst.customs_file f where f.shipment_id in (t.id('CF-1'), t.id('CF-2'), t.id('CF-3'), t.id('CF-4'))) = 4);
update cst.customs_file f set (from_place, to_place) = (select x.from_place, x.to_place from cst.fn_file_places(f.shipment_id) x) where f.shipment_id in (t.id('CF-3'), t.id('CF-4'));
select t.cf_open(k) from unnest(array['CF-1', 'CF-3', 'CF-4']) k;
select t.ok('customs file', 'the end of STEP 4 opens no second one', (select count(*) from cst.customs_file f where f.shipment_id in (t.id('CF-1'), t.id('CF-3'), t.id('CF-4'))) = 3);
set role authenticated;
select t.refused('customs file', 'nobody opens a file by hand', format('insert into cst.customs_file (tenant_id, shipment_id) values (%L, %L)', t.id('NILE'), t.id('CF-2')), 'permission denied');
select t.refused('customs file', 'nor through the function', format('select cst.fn_file_open(%L)', t.id('CF-2')), 'permission denied');
select t.as_person('manager');
select t.ok('customs file', 'an import comes from abroad and an export goes there', t.cf_state('CF-1') = 'QUESTION' and t.cf_got('CF-1') #>> '{file,from_place}' = 'OVERSEAS' and t.cf_got('CF-3') #>> '{file,to_place}' = 'OVERSEAS', t.cf_got('CF-1')::text);
select t.ok('customs file', 'the list shows it', (select count(*) from jsonb_array_elements(public.fn_file_home() -> 'files') f where f ->> 'reference' like 'CF-%') = 4);

-- who may
select t.as_person('purchaser');
select t.refused('customs file', 'without a work role no customs files', 'select public.fn_file_home()', 'Only a manager');
select t.refused('customs file', 'nor a change of one', t.cf_moves('CF-1', 'OVERSEAS', 'MAINLAND', 'PROCESS'), 'Only a manager');
select t.as_person('delta_manager');
do $$ begin perform public.fn_module_save('CST', true); end $$;
select t.refused('customs file', 'another organization finds none', format('select public.fn_file_get(%L)', t.cf('CF-1')), 'was not found');
select t.refused('customs file', 'and changes none', t.cf_moves('CF-1', 'OVERSEAS', 'MAINLAND', 'PROCESS'), 'was not found');
select t.ok('customs file', 'nor reads the rows', not exists (select 1 from cst.customs_file) and not exists (select 1 from cst.customs_file_event));
select t.as_person('manager');

-- the first question: production does not mean suspension
select t.refused('customs file', 'a movement without its end', t.cf_moves('CF-1', 'OVERSEAS', '', 'PROCESS'), 'where they go');
select t.refused('customs file', 'an earlier declaration without its number', t.cf_moves('CF-1', 'OVERSEAS', 'MAINLAND', 'PROCESS', '{"earlier": true}'), 'number of the earlier declaration');
do $$ begin perform t.do(t.cf_moves('CF-1', 'OVERSEAS', 'MAINLAND', 'PROCESS', '{"earlier": false}')); end $$;
select t.ok('customs file', 'fabric for production has four ways, none is chosen for the person', (select array_agg(r ->> 'code' order by r ->> 'code') from jsonb_array_elements(t.cf_got('CF-1') -> 'routes') r) = '{IM01,IM02,IM03,IM05}' and t.cf_got('CF-1') #>> '{file,route}' is null,
  t.cf_got('CF-1') ->> 'routes');
select t.refused('customs file', 'a route for another movement', t.cf_route('CF-1', 'IM09', 'IP02'), 'does not cover the movement');
select t.refused('customs file', 'a route for another purpose', t.cf_route('CF-1', 'IM03', 'IP04'), 'not for this purpose');
select t.refused('customs file', 'a route without a purpose', t.cf_route('CF-1', 'IM03', ''), 'Choose the purpose');
do $$ begin perform t.do(t.cf_route('CF-1', 'IM03', 'IP02')); end $$;
select t.ok('customs file', 'the route brings its papers, its regime and its modules', t.cf_state('CF-1') = 'PREPARE' and t.cf_got('CF-1') #>> '{file,regime}' = 'TEMP_ADMISSION' and jsonb_array_length(t.cf_got('CF-1') -> 'items') > 10
  and (select array_agg(m ->> 'code') from jsonb_array_elements(t.cf_got('CF-1') -> 'modules') m where (m ->> 'applies')::boolean) = '{LCM,TAD,ICA,IDA}', t.cf_got('CF-1') ->> 'modules');
select t.ok('customs file', 'all twelve modules start from the file, in the order of the owner', (select string_agg(m ->> 'code', ' ') from jsonb_array_elements(t.cf_got('CF-1') -> 'modules') m) = 'LCM EDF QIZ COO DRW TAD FZN EZN TMP ICA IDA FNL');
select t.ok('customs file', 'the rule is kept as it was', t.cf_got('CF-1') #>> '{file,rules,verdict}' = 'CONDITIONAL' and not (t.cf_got('CF-1') ->> 'rules_changed')::boolean);
reset role;
update cst.reg_source set says = 'One year' where code = 'EG-TEMP-ADMISSION';
set role authenticated;
select t.ok('customs file', 'a rule that changed later is told', (t.cf_got('CF-1') ->> 'rules_changed')::boolean and t.cf_got('CF-1') #>> '{file,rules,sources,0,says}' <> 'One year');

-- the checklist
select t.refused('customs file', 'a paper without its number', t.cf_item('CF-1', 'INVOICE', '{"status": "DONE"}'), 'number or name of the paper');
select t.refused('customs file', 'a paper that is over', t.cf_item('CF-1', 'MANDATE', jsonb_build_object('status', 'DONE', 'reference', 'M-1', 'valid_until', current_date - 1)), 'no longer valid');
select t.refused('customs file', 'a paper that is always needed is not left out', t.cf_item('CF-1', 'ICA_LETTER', '{"status": "NOT_NEEDED", "note": "later"}'), 'cannot be left out');
select t.refused('customs file', 'nothing is left out without a reason', t.cf_item('CF-1', 'ACID', '{"status": "NOT_NEEDED"}'), 'why this is not needed');
do $$ begin perform t.do(t.cf_item('CF-1', 'ACID', '{"status": "NOT_NEEDED", "note": "Exempt air consignment"}')); end $$;
select t.as_person('approver');
select t.refused('customs file', 'not ready while a paper is open', t.cf_step('CF-1', 'READY', 'Broker'), 'still open');
select t.as_person('manager');
do $$ begin perform t.cf_all('CF-1', 'PREPARE'); end $$;
select t.refused('customs file', 'the one who chose the route does not say that it is ready', t.cf_step('CF-1', 'READY', 'Broker'), 'Another person');
select t.refused('customs file', 'nothing is sent before a second person agreed', t.cf_fact('CF-1', 'SUBMITTED', 'S-1'), 'second person');
select t.as_person('approver');
select t.refused('customs file', 'ready only with the name of who checked the rules', t.cf_step('CF-1', 'READY'), 'who checked the rules');
reset role;
select t.breaks('make a customs file ready', 'approver', t.cf_step('CF-1', 'READY', 'Checked by the customs broker'), 'cst.customs_file_event', '{cst.customs_file,cst.customs_file_event}');
set role authenticated;
select t.as_person('manager');
select t.refused('customs file', 'a ready file keeps its movement', t.cf_moves('CF-1', 'OVERSEAS', 'MAINLAND', 'SELL'), 'ready for the declaration');
select t.refused('customs file', 'and its route', t.cf_route('CF-1', 'IM01', 'IP02'), 'ready for the declaration');
select t.refused('customs file', 'and its papers', t.cf_item('CF-1', 'INVOICE', '{"status": "OPEN"}'), 'Take that back first');

-- what the authority did
select t.refused('customs file', 'a fact without its evidence', t.cf_fact('CF-1', 'SUBMITTED', ' '), 'proves it');
select t.refused('customs file', 'a fact of tomorrow', t.cf_fact('CF-1', 'SUBMITTED', 'S-1', jsonb_build_object('happened_on', current_date + 1)), 'in the future');
select t.refused('customs file', 'an unknown fact', t.cf_fact('CF-1', 'READY', 'S-1'), 'Choose what happened');
select t.refused('customs file', 'a number before the declaration was sent', t.cf_fact('CF-1', 'REGISTERED', 'D-1'), 'was sent');
reset role;
select t.breaks('write down a fact of customs', 'manager', t.cf_fact('CF-1', 'SUBMITTED', 'S-1'), 'cst.customs_file_event', '{cst.customs_file_event}');
set role authenticated;
select t.refused('customs file', 'the same event twice', t.cf_fact('CF-1', 'SUBMITTED', 's-1'), 'already written down');
select t.refused('customs file', 'a release before the number of customs', t.cf_fact('CF-1', 'RELEASED', 'X-1'), 'number customs gave');
do $$ begin perform t.do(t.cf_fact('CF-1', 'REGISTERED', 'D-1')); end $$;
select t.refused('customs file', 'a hold without its authority', t.cf_fact('CF-1', 'HOLD', 'H-1'), 'which authority');
do $$ begin perform t.do(t.cf_fact('CF-1', 'HOLD', 'H-1', '{"note": "GOEIC takes samples"}')); perform t.cf_all('CF-1', 'DECLARE INSPECT'); end $$;
select t.refused('customs file', 'no release while an authority holds the goods', t.cf_fact('CF-1', 'RELEASED', 'X-1', '{"packages": 500}'), 'still holds');
do $$ begin perform t.do(t.cf_fact('CF-1', 'HOLD_OVER', 'H-1')); end $$;
select t.refused('customs file', 'no hold is over twice', t.cf_fact('CF-1', 'HOLD_OVER', 'H-2'), 'No authority holds');
select t.refused('customs file', 'goods do not leave before the release', t.cf_fact('CF-1', 'LEFT', 'G-1', '{"packages": 5}'), 'released the goods');

-- 500 cartons released, 480 left: the other 20 never count as gone
do $$ begin perform t.do(t.cf_fact('CF-1', 'RELEASED', 'X-1', '{"packages": 500}')); end $$;
select t.refused('customs file', 'how many left is asked', t.cf_fact('CF-1', 'LEFT', 'G-1'), 'how many packages left');
select t.refused('customs file', 'none is not a number of packages', t.cf_fact('CF-1', 'LEFT', 'G-1', '{"packages": 0}'), 'above 0');
do $$ begin perform t.do(t.cf_fact('CF-1', 'LEFT', 'G-1', '{"packages": 480}')); end $$;
select t.refused('customs file', 'more than customs released cannot leave', t.cf_fact('CF-1', 'LEFT', 'G-2', '{"packages": 21}'), 'released 500 packages and 480 left before');
select t.ok('customs file', '480 of 500 left', t.cf_state('CF-1') = 'LEFT' and (t.cf_got('CF-1') #>> '{facts,left_packages}')::numeric = 480 and (t.cf_got('CF-1') #>> '{facts,released_packages}')::numeric = 500);
select t.refused('customs file', 'an earlier line is not taken back before the later ones', t.cf_step('CF-1', 'TAKEN_BACK', 'typed wrong', jsonb_build_object('event', (select e ->> 'id' from jsonb_array_elements(t.cf_got('CF-1') -> 'events') e where e ->> 'kind' = 'RELEASED'))), 'later lines first');
do $$ declare v jsonb := jsonb_build_object('event', (select e ->> 'id' from jsonb_array_elements(t.cf_got('CF-1') -> 'events') e where e ->> 'kind' = 'LEFT')); begin
  perform t.do(t.cf_step('CF-1', 'TAKEN_BACK', 'typed wrong', v));
  perform t.refused('customs file', 'a line is taken back once', t.cf_step('CF-1', 'TAKEN_BACK', 'typed wrong', v), 'taken back already');
end $$;
select t.ok('customs file', 'a line taken back does not count and stays in the history', t.cf_state('CF-1') = 'RELEASED' and (select count(*) from jsonb_array_elements(t.cf_got('CF-1') -> 'events') e where e ->> 'kind' = 'LEFT' and (e ->> 'back')::boolean) = 1);
do $$ begin perform t.do(t.cf_fact('CF-1', 'LEFT', 'G-1', '{"packages": 480}')); end $$;
reset role;
select t.refused('customs file', 'the history is never changed', format('update cst.customs_file_event set note = ''x'' where file_id = %L', t.cf('CF-1')), 'never changed');
select t.refused('customs file', 'nor deleted', format('delete from cst.customs_file_event where file_id = %L', t.cf('CF-1')), 'never changed');
set role authenticated;

-- closing: the settlement stays visible until it is done
select t.as_person('approver');
select t.refused('customs file', 'not closed while the settlement is open', t.cf_step('CF-1', 'CLOSED'), 'still open');
select t.as_person('manager');
do $$ begin perform t.cf_all('CF-1', 'RELEASE SETTLE'); end $$;
select t.refused('customs file', 'the one who chose the route does not close it', t.cf_step('CF-1', 'CLOSED', 'done'), 'Another person');
select t.as_person('approver');
select t.refused('customs file', '20 packages that stayed need their reason', t.cf_step('CF-1', 'CLOSED'), 'what happened to the rest');
do $$ begin perform t.do(t.cf_step('CF-1', 'CLOSED', '20 cartons stayed in the port')); end $$;
select t.refused('again', 'close a customs file twice', t.cf_step('CF-1', 'CLOSED', 'x'), 'is closed');
select t.as_person('manager');
select t.refused('customs file', 'a closed file takes no fact', t.cf_fact('CF-1', 'LEFT', 'G-3', '{"packages": 1}'), 'is closed');
select t.as_person('approver');
select t.refused('customs file', 'nor is it opened again without a reason', t.cf_step('CF-1', 'REOPENED'), 'reason');
do $$ begin perform t.do(t.cf_step('CF-1', 'REOPENED', 'Customs asks again')); end $$;
select t.ok('customs file', 'opened again with its history', t.cf_state('CF-1') = 'LEFT' and exists (select 1 from jsonb_array_elements(t.cf_got('CF-1') -> 'events') e where e ->> 'kind' = 'CLOSED'));

-- a combination without a source waits for a review by a second person, and work on the papers goes on
select t.as_person('manager');
do $$ begin perform t.do(t.cf_moves('CF-3', 'MAINLAND', 'OVERSEAS', 'REPAIR')); perform t.do(t.cf_route('CF-3', 'EX03', 'EP07')); perform t.do(t.cf_item('CF-3', 'INVOICE')); end $$;
select t.ok('customs file', 'no source: a review, never allowed by silence', t.verdict_of('EX03', 'EP07') = 'PENDING' and t.cf_state('CF-3') = 'REVIEW');
select t.refused('customs file', 'the one who chose does not review', t.cf_step('CF-3', 'REVIEW_AGREED', 'Law 207'), 'Another person');
select t.as_person('approver');
select t.refused('customs file', 'nothing is ready while the review is open', t.cf_step('CF-3', 'READY', 'x'), 'cannot be made ready');
select t.refused('customs file', 'a review names what it stands on', t.cf_step('CF-3', 'REVIEW_AGREED'), 'decision stands on');
do $$ begin perform t.do(t.cf_step('CF-3', 'REVIEW_REFUSED', 'Take the route for goods that come back unchanged')); end $$;
select t.ok('customs file', 'refused: the route is open again', t.cf_state('CF-3') = 'QUESTION');
select t.as_person('manager');
do $$ begin perform t.do(t.cf_route('CF-3', 'EX03', 'EP07')); end $$;
select t.as_person('approver');
do $$ begin perform t.do(t.cf_step('CF-3', 'REVIEW_AGREED', 'Letter of the customs lawyer')); end $$;
select t.ok('customs file', 'agreed: the papers go on', t.cf_state('CF-3') = 'PREPARE' and exists (select 1 from jsonb_array_elements(t.cf_got('CF-3') -> 'items') i where i ->> 'step' = 'INVOICE' and i ->> 'status' = 'DONE'));

-- no route at all, a route that needs an earlier declaration, two parts
select t.as_person('manager');
do $$ begin perform t.do(t.cf_moves('CF-4', 'DUTY_FREE', 'TEMP_STORE', 'REPAIR')); end $$;
select t.ok('customs file', 'a movement no rule covers has no route', t.cf_got('CF-4') -> 'routes' = '[]' and t.cf_state('CF-4') = 'QUESTION');
select t.refused('customs file', 'a review needs its question', t.cf_step('CF-4', 'REVIEW_ASKED'), 'has to decide');
do $$ begin perform t.do(t.cf_step('CF-4', 'REVIEW_ASKED', 'Which way is right?')); end $$;
select t.ok('customs file', 'it goes to a reviewer', t.cf_state('CF-4') = 'REVIEW');
select t.as_person('approver');
select t.refused('customs file', 'nobody agrees to no route', t.cf_step('CF-4', 'REVIEW_AGREED', 'x'), 'No route was chosen');
do $$ begin perform t.do(t.cf_step('CF-4', 'REVIEW_REFUSED', 'They are sold abroad')); end $$;
select t.as_person('manager');
do $$ begin perform t.do(t.cf_moves('CF-4', 'MAINLAND', 'OVERSEAS', 'SELL')); end $$;
select t.refused('customs file', 'an export of temporary admission names its import', t.cf_route('CF-4', 'EX07', 'EP07'), 'needs an earlier declaration');
do $$ begin perform t.do(t.cf_moves('CF-4', 'MAINLAND', 'OVERSEAS', 'SELL', '{"earlier": true, "earlier_ref": "ICD-1"}')); perform t.do(t.cf_route('CF-4', 'EX07', 'EP07')); perform t.do(t.cf_step('CF-4', 'SPLIT', 'Samples')); end $$;
select t.ok('customs file', 'goods of a second route have a part of their own', t.cf_state('CF-4', 2) = 'QUESTION' and t.cf_got('CF-4', 2) #>> '{file,covers}' = 'Samples' and t.cf_state('CF-4') = 'PREPARE');
-- a cancelled declaration is prepared anew
do $$ begin perform t.cf_all('CF-4', 'PREPARE'); perform t.as_person('approver'); perform t.do(t.cf_step('CF-4', 'READY', 'Broker')); perform t.as_person('manager');
  perform t.do(t.cf_fact('CF-4', 'SUBMITTED', 'S-4')); perform t.do(t.cf_fact('CF-4', 'REGISTERED', 'D-4')); perform t.do(t.cf_fact('CF-4', 'CANCELLED', 'C-4')); end $$;
select t.ok('customs file', 'a cancelled declaration starts again before the second person', t.cf_state('CF-4') = 'PREPARE' and not (t.cf_got('CF-4') #>> '{facts,submitted}')::boolean);
select t.ok('customs file', 'the rules for a report', jsonb_array_length(public.fn_file_rules() -> 'routes') = 38);
reset role;
select t.ok('customs file', 'a shipment that goes takes its file with it', exists (select 1 from cst.customs_file where shipment_id = t.id('CF-3')));
