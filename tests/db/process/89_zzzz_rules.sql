-- Customs rules with versions, their approval, and the answer for a customs file (docs/adr/0089).
set client_min_messages = warning;
reset role;
insert into cst.reg_source (code, module, jurisdiction, authority, regulation, says, url, effective_from, evidence, verified_on, verified_by) values
  ('T-RULE-OK', 'CST', 'EG', 'Test authority', 'Test law of the rules', 'x', 'https://example.com/r', '2020-01-01', 'OFFICIAL', current_date, t.id('approver')), ('T-RULE-NO', 'CST', 'EG', 'Test authority', 'Test law nobody read', 'x', null, '2020-01-01', 'NONE', null, null);
-- the first rules for every organization are drafts that begin today; here they begin later, so that only the rules of this test answer
set session_replication_role = replica;
update cst.customs_rule_version set effective_from = current_date + 1 where tenant_id is null;
set session_replication_role = origin;
create function t.crule_sql(p jsonb) returns text language sql stable as $$ select format('select public.fn_rule_save(%L)', '{"direction": "IMPORT", "result": "ELIGIBLE", "purposes": ["IP01"], "routes": ["IM01"], "source_code": "T-RULE-OK", "effective_from": "2026-01-01"}'::jsonb || p) $$;
create function t.crule_of(p_name text) returns cst.customs_rule_version language sql stable security definer as $$ select v from cst.customs_rule_version v where v.name = p_name order by v.version desc limit 1 $$;
create function t.crule_seen(p_name text) returns jsonb language sql stable as $$ select x -> 'versions' -> 0 from jsonb_array_elements(public.fn_rule_home() -> 'rules') x where x -> 'versions' -> 0 ->> 'name' = p_name $$;
create function t.crule_step(p_name text, p_action text, p_note text default null) returns text language sql stable as $$ select format('select public.fn_rule_step(%L)', jsonb_build_object('version', (t.crule_of(p_name)).id, 'action', p_action, 'note', p_note)) $$;
-- a file of its own, so that nothing of it is in the way of other tests
select t.keep('rule file', (select f.id from cst.customs_file f join public.shipments s on s.id = f.shipment_id where s.reference = 'GC-8'));
create function t.crule_says() returns jsonb language sql stable as $$ select public.fn_rule_answers(t.id('rule file')) $$;
create function t.crule_ask() returns text language sql stable as $$ select format('select public.fn_rule_ask(%L)', t.id('rule file')) $$;
create function t.crule_facts(p jsonb) returns text language sql stable security definer as $$ select cst.fn_rules_answer(t.id('NILE'), '{"direction": "IMPORT", "purpose": "IP01", "route": "IM01", "side": "MAINLAND", "lines": []}'::jsonb || p, current_date) ->> 'result' $$;
grant execute on all functions in schema t to public;

-- written: wrong input is refused with its reason
set role authenticated;
select t.as_person('manager');
select t.refused('wrong input', 'a rule without a legal source', t.crule_sql('{"name": "R-1", "source_code": "NO-SUCH-LAW"}'), 'Choose the legal source');
select t.refused('customs rules', 'without a name', t.crule_sql('{"name": " "}'), 'Enter the name');
select t.refused('customs rules', 'without an answer', t.crule_sql('{"name": "R-1", "result": ""}'), 'what the rule answers');
select t.refused('customs rules', 'without its first day', t.crule_sql('{"name": "R-1", "effective_from": ""}'), 'from which the rule counts');
select t.refused('customs rules', 'that ends before it begins', t.crule_sql('{"name": "R-1", "effective_to": "2025-01-01"}'), 'before the first day');
select t.refused('customs rules', 'papers that nobody named', t.crule_sql('{"name": "R-1", "result": "DOCUMENTS"}'), 'Choose the papers');
select t.refused('customs rules', 'conditions that nobody wrote', t.crule_sql('{"name": "R-1", "result": "CONDITIONS"}'), 'Enter the condition');
select t.refused('customs rules', 'a wrong HS code', t.crule_sql('{"name": "R-1", "hs_codes": ["8A"]}'), '2 to 12 digits');
select t.refused('customs rules', 'a country that does not exist', t.crule_sql('{"name": "R-1", "origins": ["QQ"]}'), 'two letters');
select t.refused('customs rules', 'a route that does not exist', t.crule_sql('{"name": "R-1", "routes": ["IM99"]}'), 'from the lists');
select t.refused('customs rules', 'a period of nothing', t.crule_sql('{"name": "R-1", "deadline_count": "0"}'), 'above zero');
select t.refused('customs rules', 'a rule for every organization', t.crule_sql('{"name": "R-1", "shared": true}'), 'Only the Super Admin');
select t.as_person('w_auditor');
select t.refused('no right', 'an auditor writes a rule', t.crule_sql('{"name": "R-1"}'), 'see this, not change it');
select t.as_person('manager');
-- nobody approved a rule for this file yet
select t.ok('customs rules', 'without an approved rule a person has to check', t.crule_says() ->> 'result' = 'MANUAL', t.crule_says()::text);
reset role;
select t.breaks('write a customs rule', 'w_specialist', t.crule_sql('{"name": "R-1", "article": "5"}'), 'cst.customs_rule_version', '{cst.customs_rule,cst.customs_rule_version}');
set role authenticated;
select t.as_person('w_specialist');
select t.refused('again', 'the same rule written twice', t.crule_sql('{"name": "r-1"}'), 'is there already');
select t.ok('customs rules', 'a rule is kept as a draft with its number', t.crule_seen('R-1') @> '{"status": "DRAFT", "version": 1, "counts": false, "mine": true, "article": "5"}' and exists (select 1 from jsonb_array_elements(public.fn_rule_home() -> 'rules') x where x ->> 'no' = 'OWN-IMP-0001'), t.crule_seen('R-1')::text);
select t.ok('customs rules', 'a draft never answers that something is allowed', t.crule_says() ->> 'result' = 'MANUAL' and t.crule_says() -> 'rules' @> '[{"name": "R-1", "why_not": "RULE"}]', t.crule_says()::text);

-- reviewed and approved: by another person, and only by those the owner named
select t.refused('customs rules', 'the one who wrote it checks it', t.crule_step('R-1', 'REVIEWED'), 'Another person');
select t.refused('no right', 'a customs specialist approves a rule', t.crule_step('R-1', 'APPROVED'), 'approves a customs rule');
select t.as_person('w_customs');
do $$ begin perform t.do(t.crule_step('R-1', 'REVIEWED')); perform t.do(t.crule_step('R-1', 'REVIEWED')); perform t.do(t.crule_step('R-1', 'DRAFT')); perform t.do(t.crule_step('R-1', 'REVIEWED')); end $$;
select t.ok('customs rules', 'the Customs Manager has read it', t.crule_seen('R-1') ->> 'status' = 'REVIEWED');
select t.as_person('manager');
do $$ begin perform t.do(t.crule_sql('{"name": "R-OWN"}')); end $$;
select t.refused('wrong input', 'the Logistics Manager approves an own rule', t.crule_step('R-OWN', 'APPROVED'), 'Another person than the one who wrote');
select t.refused('customs rules', 'an unknown step', t.crule_step('R-1', 'SOMETHING'), 'Unknown step');
reset role;
select t.breaks('approve a customs rule', 'w_customs', t.crule_step('R-1', 'APPROVED'), 'cst.customs_rule_version', '{cst.customs_rule_version}');
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(t.crule_step('R-1', 'APPROVED')); end $$;
select t.ok('again', 'a rule approved twice keeps the first person', (t.crule_of('R-1')).approved_by = t.id('w_customs') and t.crule_seen('R-1') ->> 'status' = 'APPROVED', t.crule_seen('R-1')::text);
select t.as_person('boss');
do $$ begin perform t.do(t.crule_step('R-OWN', 'RETIRED', 'Not needed')); end $$;
select t.ok('customs rules', 'an approved rule answers for the file', t.crule_says() ->> 'result' = 'ELIGIBLE', t.crule_says()::text);

-- a draft beside the approved rule: nobody has looked at it yet, so a person has to check
select t.as_person('w_specialist');
do $$ begin perform t.do(t.crule_sql('{"name": "R-DRAFT"}')); end $$;
select t.ok('customs rules', 'a draft beside an approved rule still asks a person to look', t.crule_says() ->> 'result' = 'MANUAL', t.crule_says()::text);
select t.as_person('boss');
do $$ begin perform t.do(t.crule_step('R-DRAFT', 'RETIRED', 'Only a try')); end $$;

-- the 8 answers
reset role;
do $$
declare r jsonb;
begin
  for r in select * from jsonb_array_elements('[{"name": "R-CON", "purposes": ["IP03"], "result": "CONDITIONS", "condition": "Only for own use"}, {"name": "R-DOC", "purposes": ["IP05"], "result": "DOCUMENTS", "documents": ["LICENCE", "ORIGIN"]},
    {"name": "R-APP", "purposes": ["IP06"], "hs_codes": ["85"], "result": "APPROVAL", "authority": "NTRA"}, {"name": "R-RES", "purposes": ["IP07"], "origins": ["EG"], "result": "RESTRICTED"}, {"name": "R-PRO", "purposes": ["IP08"], "result": "PROHIBITED"},
    {"name": "R-ZON", "purposes": ["IP02"], "sides": ["FREE_ZONE"], "result": "ELIGIBLE"}, {"name": "R-NOLAW", "purposes": ["IP04"], "source_code": "T-RULE-NO", "result": "ELIGIBLE"}, {"name": "R-OLD", "purposes": ["IP09"], "effective_to": "2026-02-01", "result": "ELIGIBLE"}]') loop
    perform t.as_person('w_specialist'); perform t.do(t.crule_sql(r)); perform t.as_person('w_customs'); perform t.do(t.crule_step(r ->> 'name', 'APPROVED'));
  end loop;
end $$;
select t.ok('customs rules', 'eligible with conditions', t.crule_facts('{"purpose": "IP03"}') = 'CONDITIONS');
select t.ok('customs rules', 'additional documents are asked for until they are there', t.crule_facts('{"purpose": "IP05"}') = 'DOCUMENTS' and t.crule_facts('{"purpose": "IP05", "papers": ["LICENCE"]}') = 'DOCUMENTS' and t.crule_facts('{"purpose": "IP05", "papers": ["LICENCE", "ORIGIN"]}') = 'ELIGIBLE');
select t.ok('customs rules', 'an approval is asked for until it covers the goods', t.crule_facts('{"purpose": "IP06", "lines": [{"hs": "851713"}]}') = 'APPROVAL' and t.crule_facts('{"purpose": "IP06", "lines": [{"hs": "851713", "approved": ["NTRA"]}, {"hs": "090121"}]}') = 'ELIGIBLE'
  and t.crule_facts('{"purpose": "IP06", "lines": [{"hs": "851713", "approved": ["NTRA"]}, {"hs": "8528"}]}') = 'APPROVAL');
select t.ok('customs rules', 'restricted, and prohibited whatever else is unknown', t.crule_facts('{"purpose": "IP07", "lines": [{"origin": "EG"}]}') = 'RESTRICTED' and t.crule_facts('{"purpose": "IP08", "side": null}') = 'PROHIBITED');
select t.ok('customs rules', 'a missing fact is insufficient information', t.crule_facts('{"purpose": "IP06"}') = 'INSUFFICIENT' and t.crule_facts('{"purpose": "IP07", "lines": [{"hs": "85"}]}') = 'INSUFFICIENT' and t.crule_facts('{"purpose": null}') = 'INSUFFICIENT' and t.crule_facts('{"purpose": "IP06", "lines": [{"hs": "8"}]}') = 'INSUFFICIENT');
select t.ok('customs rules', 'a rule for a free zone says nothing about the mainland', t.crule_facts('{"purpose": "IP02"}') = 'MANUAL' and t.crule_facts('{"purpose": "IP02", "side": "FREE_ZONE"}') = 'ELIGIBLE');
select t.ok('customs rules', 'an approved rule on a source nobody confirmed waits, and one that has ended counts no more', t.crule_facts('{"purpose": "IP04"}') = 'MANUAL' and t.crule_facts('{"purpose": "IP09"}') = 'MANUAL');
select t.ok('customs rules', 'on its own day the old rule still counts', cst.fn_rules_answer(t.id('NILE'), '{"direction": "IMPORT", "purpose": "IP09", "route": "IM01", "lines": []}', '2026-01-15') ->> 'result' = 'ELIGIBLE');

-- the answer is kept with the file: the day, the facts and the versions
set role authenticated;
select t.as_person('w_auditor');
select t.refused('no right', 'an auditor keeps an answer', t.crule_ask(), 'see this, not change it');
select t.as_person('manager');
select t.refused('wrong input', 'an answer for a file that is not there', format('select public.fn_rule_ask(%L)', gen_random_uuid()), 'was not found');
reset role;
select t.breaks('keep an answer', 'manager', t.crule_ask(), 'cst.customs_rule_answer', '{cst.customs_rule_answer}');
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(t.crule_ask()); end $$;
select t.ok('again', 'the same answer to the same facts is kept once', jsonb_array_length(t.crule_says() -> 'before') = 1, t.crule_says()::text);
select t.ok('customs rules', 'the answer is kept with the version that gave it', t.crule_says() -> 'before' -> 0 @> '{"result": "ELIGIBLE", "rules": ["OWN-IMP-0001 / 1"]}', t.crule_says()::text);

-- a change is a new version; the old one stays, and so does what it answered
do $$ begin perform t.do(t.crule_sql(jsonb_build_object('rule', (t.crule_of('R-1')).rule_id, 'name', 'R-1', 'result', 'PROHIBITED'))); end $$;
select t.ok('customs rules', 'until the new version is approved the old one counts', (t.crule_of('R-1')).version = 2 and t.crule_says() ->> 'result' = 'ELIGIBLE', t.crule_says()::text);
select t.as_person('boss');
do $$ begin perform t.do(t.crule_step('R-1', 'APPROVED')); end $$;
select t.ok('customs rules', 'then the new one answers, and the kept answer stays', t.crule_says() ->> 'result' = 'PROHIBITED' and t.crule_says() -> 'before' -> 0 ->> 'result' = 'ELIGIBLE');
reset role;
select t.refused('customs rules', 'an approved version is changed', format('update cst.customs_rule_version set result = ''ELIGIBLE'' where id = %L', (t.crule_of('R-1')).id), 'never changed');
select t.refused('customs rules', 'a kept answer is changed', 'update cst.customs_rule_answer set result = ''ELIGIBLE''', 'never changed');

-- what an approved rule prohibits is not made ready for customs
do $$ begin perform t.as_person('manager'); perform t.cf_all('GC-8', 'PREPARE'); end $$;
set role authenticated;
select t.as_person('approver');
select t.refused('customs rules', 'a prohibited file is made ready', t.cf_step('GC-8', 'READY', 'Broker'), 'customs rule prohibits this');

-- ended
select t.as_person('boss');
select t.refused('wrong input', 'a rule ended without a reason', t.crule_step('R-1', 'RETIRED', ' '), 'Enter the reason');
select t.as_person('w_specialist');
select t.refused('no right', 'a customs specialist ends a rule', t.crule_step('R-1', 'RETIRED', 'x'), 'approves a customs rule');
reset role;
select t.breaks('end a customs rule', 'boss', t.crule_step('R-1', 'RETIRED', 'Wrong'), 'cst.customs_rule_version', '{cst.customs_rule_version}');
set role authenticated;
select t.as_person('boss');
do $$ begin perform t.do(t.crule_step('R-1', 'RETIRED', 'Again')); end $$;
select t.ok('again', 'a rule ended twice keeps the first reason', t.crule_seen('R-1') ->> 'retired_why' = 'Wrong');
select t.ok('customs rules', 'after the end of a version the one before it counts again', t.crule_says() ->> 'result' = 'ELIGIBLE', t.crule_says()::text);
select t.refused('customs rules', 'an ended version is approved', t.crule_step('R-1', 'APPROVED'), 'has ended');

-- a changed law marks its rules, and changes none
reset role;
select t.ok('customs rules', 'before the change nothing is marked', not cst.fn_rule_review(t.crule_of('R-CON'), now() - interval '1 minute'));
insert into cst.reg_source_version (source_id, was, why, changed_at) select id, '{}', 'Decree', now() + interval '1 second' from cst.reg_source where code = 'T-RULE-OK';
select t.ok('customs rules', 'a changed law marks its rules for another reading and changes none', cst.fn_rule_review(t.crule_of('R-CON'), now()) and t.crule_facts('{"purpose": "IP03"}') = 'CONDITIONS');

-- a rule for every organization: one organization approves it for itself, the Super Admin for all and alone
set role authenticated;
select t.as_person('manager');
select t.refused('customs rules', 'an organization changes a rule for all', t.crule_sql(jsonb_build_object('rule', (t.crule_of('UCRD for exports from Egypt')).rule_id, 'name', 'x')), 'Only the Super Admin');
select t.refused('customs rules', 'an organization ends a rule for all', t.crule_step('UCRD for exports from Egypt', 'RETIRED', 'x'), 'Only the Super Admin ends');
do $$ begin perform t.do(t.crule_step('UCRD for exports from Egypt', 'APPROVED')); perform t.do(t.crule_step('UCRD for exports from Egypt', 'APPROVED')); end $$;
select t.ok('customs rules', 'it counts for this organization only', t.crule_seen('UCRD for exports from Egypt') @> '{"counts": true, "own_approval": true, "status": "DRAFT"}');
reset role;
select t.ok('customs rules', 'and not for another one', not cst.fn_rule_counts(t.crule_of('UCRD for exports from Egypt'), t.id('OTHER')));
set role authenticated;
do $$ begin perform t.do(t.crule_step('UCRD for exports from Egypt', 'RETIRED', 'Wait for the broker')); end $$;
select t.ok('customs rules', 'the organization takes its approval back', t.crule_seen('UCRD for exports from Egypt') @> '{"counts": false, "status": "DRAFT"}');
set role anon;
select t.refused('customs rules', 'nobody asks without signing in', 'select public.fn_rule_home()', 'permission denied');
reset role;
