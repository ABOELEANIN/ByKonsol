-- No data is typed twice: customs profile of an item, the HS code customs accepted, a submitted declaration stays, a draft follows (docs/adr/0098).
set client_min_messages = warning;
reset role;
create function t.nr_profile(p jsonb) returns text language sql stable as $$ select format('select public.fn_item_customs_save(%L)', '{"item": "T-RAW", "hs": "110311"}' || p) $$;
create function t.nr_line(no text) returns uuid language sql stable security definer as $$ select l.id from cst.declaration_line l join cst.declaration d on d.id = l.declaration_id where d.declaration_no = no order by l.line_no limit 1 $$;
create function t.nr_hs(no text, p jsonb) returns text language sql stable security definer as $$ select format('select public.fn_hs_accepted_save(%L)', jsonb_build_object('line', t.nr_line(no)) || p) $$;
create function t.nr_said(no text) returns jsonb language sql stable security definer as $$ select to_jsonb(l) || jsonb_build_object('loading', d.loading_place, 'acid', (select a.acid_no from cst.acid a where a.id = d.acid_id)) from cst.declaration d join cst.declaration_line l on l.declaration_id = d.id where l.id = t.nr_line(no) $$;
create function t.nr_told(what text, about text) returns bigint language sql stable security definer as $$ select count(*) from public.workflow_notifications n where n.title = what and strpos(n.message, about) > 0 $$;
create function t.nr_news(ship text) returns jsonb language sql stable as $$ select public.fn_declaration_news(t.id(ship)) $$;
create function t.nr_step(ship text) returns boolean language sql stable as $$ select public.fn_open_steps() -> 'open' @> jsonb_build_array(jsonb_build_object('step', 'DECIDE_HS', 'of', t.id(ship))) $$;
grant execute on all functions in schema t to public;

set role authenticated;
select t.as_person('manager');
do $$ begin
  perform t.k_order('PO', 'NR-PO', jsonb_build_array(t.o_line(1, 'T-RAW', 1000)));
  perform t.k_ship('NR-A', 'PO', 'NR-PO', 100); perform t.k_ship('NR-B', 'PO', 'NR-PO', 200); perform t.k_ship('NR-C', 'PO', 'NR-PO', 50); perform t.k_ship('NR-E', 'PO', 'NR-PO', 30);
  perform t.do(t.k_in('NR-1', 'NR-A', jsonb_build_array(t.k_line('T-RAW', 100)), '{"currency": "EGP"}'));
  perform t.do(t.k_in('NR-C1', 'NR-C', jsonb_build_array(t.k_line('T-RAW', 50))));
end $$;
reset role;
update public.shipments set port_of_loading = 'EGALY' where id = t.id('NR-B');
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(t.k_in('NR-2', 'NR-B', jsonb_build_array(t.k_line('T-RAW', 200)), '{"status": "DRAFT", "lodged_at": "", "loading_place": "EGALY"}')); end $$;

-- ---------- the customs profile of an item ----------
select t.ok('customs profile', 'the item has none yet and a manager may approve one', public.fn_item_customs('T-RAW') @> '{"may": true, "profiles": []}', public.fn_item_customs('T-RAW')::text);
select t.refused('wrong input', 'a customs profile without an HS code', t.nr_profile('{"hs": ""}'), 'Choose the HS code');
select t.refused('wrong input', 'a customs profile with an unknown HS code', t.nr_profile('{"hs": "999999"}'), 'not in the list');
select t.refused('wrong input', 'a customs profile with an unknown country', t.nr_profile('{"origin": "XX"}'), 'country is not in the list');
select t.refused('wrong input', 'a customs profile that ended before today', t.nr_profile(jsonb_build_object('until', public.fn_today() - 1)), 'passed already');
select t.refused('wrong input', 'a customs profile of an item that is not there', t.nr_profile('{"item": "NO-SUCH"}'), 'Item not found');
select t.as_person('w_specialist');
select t.refused('no right', 'a customs specialist approves the customs profile of an item', t.nr_profile('{}'), 'approves the customs profile');
select t.as_person('other_manager');
select t.refused('no right', 'another organization approves it', t.nr_profile('{}'), 'Item not found|switched off');
reset role;
select t.breaks('approve the customs profile of an item', 'manager', t.nr_profile('{"origin": "EG", "manufacturer": "Mill of the test", "purpose": "CMP", "authorities": ["GOEIC"]}'), 'cst.item_profile', '{cst.item_profile,goods_services.goods_services}');
set role authenticated;
select t.as_person('manager');
select t.ok('works', 'the customs profile of an item is approved', public.fn_item_customs('T-RAW') @> '{"hs": "110311", "origin": "EG", "profiles": [{"hs": "110311", "state": "COUNTS_NOW", "authorities": ["GOEIC"]}]}', public.fn_item_customs('T-RAW')::text);
do $$ begin perform t.do(t.nr_profile('{"origin": "EG", "manufacturer": "Mill of the test", "purpose": "CMP", "authorities": ["GOEIC"]}')); end $$;
select t.ok('again', 'the same customs profile twice stays one', jsonb_array_length(public.fn_item_customs('T-RAW') -> 'profiles') = 1);
reset role;
select t.ok('who did it', 'approve the customs profile of an item', exists (select 1 from audit.change_log l where l.table_name = 'cst.item_profile' and l.actor = t.id('manager') and l.new_values ->> 'item_code' = 'T-RAW'));
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(t.nr_profile('{"origin": "EG", "manufacturer": "Mill of the test", "purpose": "CMP", "authorities": ["GOEIC", "NFSA"]}')); end $$;
select t.ok('afterwards', 'a new customs profile takes the place of the first', jsonb_array_length(public.fn_item_customs('T-RAW') -> 'profiles') = 2 and public.fn_item_customs('T-RAW') #>> '{profiles,0,state}' = 'COUNTS_NOW' and public.fn_item_customs('T-RAW') #>> '{profiles,1,state}' = 'REPLACED_BY', public.fn_item_customs('T-RAW')::text);
select t.ok('customs profile', 'a new declaration is filled from it', public.fn_customs_start(t.id('NR-E')) @> '{"lines": [{"hs_code": "110311", "origin_country": "EG"}]}', public.fn_customs_start(t.id('NR-E'))::text);

-- ---------- a submitted declaration stays, a draft follows ----------
select t.refused('declared values', 'the currency of a submitted declaration', t.k_again('NR-1', '{"currency": "EUR"}'), 'only with a correction');
select t.refused('declared values', 'its HS code', t.rpc('fn_cst_declaration_save', jsonb_set(g, '{lines,0,hs_code}', '"110290"')), 'only with a correction') from (select public.fn_cst_declaration_get(t.decl('NR-1')) as g) x;
do $$ begin perform t.do(t.k_again('NR-1', '{}')); end $$;
select t.ok('declared values', 'saved again without a change it stays as it was', (t.nr_said('NR-1') ->> 'quantity')::numeric = 100);
reset role;
update public.shipments set port_of_loading = 'EGSOK' where id = t.id('NR-B');
update ops.shipment_line set quantity = 180 where shipment_id = t.id('NR-B');
update public.purchase_order_lines set unit_price = unit_price * 2 where id = t.ol('NR-PO');
set role authenticated;
select t.as_person('manager');
select t.ok('follows', 'the draft took the port and the quantity', t.nr_said('NR-2') ->> 'loading' = 'EGSOK' and (t.nr_said('NR-2') ->> 'quantity')::numeric = 180, t.nr_said('NR-2')::text || t.nr_news('NR-B')::text);
select t.ok('follows', 'the page shows what followed', t.nr_news('NR-B') -> 'changes' @> '[{"field": "LOADING_PORT", "after": "EGSOK", "followed": true}, {"field": "QUANTITY_OF", "after": "180", "followed": true}]', t.nr_news('NR-B')::text);
select t.ok('follows', 'the submitted declaration keeps its value, the page says what differs', t.nr_news('NR-A') -> 'changes' @> '[{"field": "PRICE_OF", "followed": false}]' and t.nr_news('NR-A') -> 'now' @> '[{"field": "PRICE_OF", "draft": false}]', t.nr_news('NR-A')::text);
select t.ok('follows', 'and Customs was told', t.nr_told('A price changed after the declaration', 'NR-1 / 1') = 1);
select t.as_person('other_manager');
select t.ok('follows', 'another organization reads nothing of it', t.nr_news('NR-A') is null and public.fn_hs_accepted(t.id('NR-A')) is null and public.fn_item_customs('T-RAW') is null);

-- ---------- the HS code customs accepted ----------
select t.as_person('manager');
select t.refused('wrong input', 'an accepted HS code for a draft', t.nr_hs('NR-2', '{"hs": "110290"}'), 'after the declaration was submitted');
select t.refused('wrong input', 'an accepted HS code that is not in the list', t.nr_hs('NR-1', '{"hs": "999999"}'), 'not in the list');
select t.refused('wrong input', 'an HS code accepted tomorrow', t.nr_hs('NR-1', jsonb_build_object('hs', '110290', 'on', public.fn_today() + 1)), 'not in the future');
select t.refused('no right', 'another organization enters the HS code customs accepted', x, 'Declaration not found|switched off') from (select t.nr_hs('NR-1', '{"hs": "110290"}') as x, set_config('request.jwt.claims', current_setting('request.jwt.claims'), false)) q, lateral (select t.as_person('other_manager')) p;
select t.as_person('purchaser');
select t.refused('no right', 'Purchasing enters the HS code customs accepted', t.nr_hs('NR-1', '{"hs": "110290"}'), 'permission|right|may not|not allowed|role');
reset role;
select t.breaks('enter the HS code customs accepted', 'w_specialist', t.nr_hs('NR-1', '{"hs": "110290"}'), 'cst.hs_accepted', '{cst.hs_accepted,public.workflow_notifications}');
set role authenticated;
select t.as_person('w_specialist');
do $$ begin perform t.do(t.nr_hs('NR-1', '{"hs": "110290", "reference": "REL-1"}')); end $$;
select t.ok('works', 'customs accepted another HS code, both stand side by side', (select l ->> 'accepted' = '110290' and l ->> 'company' <> '110290' and (l ->> 'differs')::boolean from jsonb_array_elements(public.fn_hs_accepted(t.id('NR-A')) -> 'lines') l), public.fn_hs_accepted(t.id('NR-A'))::text);
select t.ok('accepted code', 'the item keeps the code of the company', public.fn_item_customs('T-RAW') @> '{"hs": "110311", "accepted": [{"accepted": "110290"}]}', public.fn_item_customs('T-RAW')::text);
do $$ begin perform t.do(t.nr_hs('NR-1', '{"hs": "110290", "reference": "REL-1"}')); end $$;
select t.ok('again', 'the same accepted HS code twice tells the managers once', t.nr_told('Customs accepted another HS code: decide about a dispute', 'NR-1 / 1') = 1);
reset role;
select t.ok('who did it', 'enter the HS code customs accepted', exists (select 1 from audit.change_log l where l.table_name = 'cst.hs_accepted' and l.actor = t.id('w_specialist') and (l.new_values ->> 'line_id')::uuid = t.nr_line('NR-1')));
set role authenticated;
select t.as_person('w_specialist');
do $$ begin perform t.do(t.nr_hs('NR-C1', '{"hs": "110290"}')); end $$;
select t.ok('afterwards', 'the next HS code customs accepted is entered too', (select l ->> 'accepted' = '110290' from jsonb_array_elements(public.fn_hs_accepted(t.id('NR-C')) -> 'lines') l));

-- ---------- a dispute or not ----------
select t.refused('no right', 'a customs specialist decides about a dispute', t.nr_hs('NR-1', '{"action": "DECIDE", "decision": "OPEN_DISPUTE", "why": "x"}'), 'decides about a dispute');
select t.as_person('manager');
select t.ok('a dispute', 'the decision is an open step', t.nr_step('NR-A'));
select t.refused('wrong input', 'a decision about a dispute without a reason', t.nr_hs('NR-1', '{"action": "DECIDE", "decision": "OPEN_DISPUTE"}'), 'Enter the reason');
reset role;
select t.breaks('decide about a dispute', 'manager', t.nr_hs('NR-1', '{"action": "DECIDE", "decision": "OPEN_DISPUTE", "why": "Our laboratory says so"}'), 'cst.dispute', '{cst.hs_accepted,cst.dispute}');
set role authenticated;
select t.as_person('manager');
select t.ok('works', 'a dispute about the HS code is opened', (select count(*) = 1 from cst.dispute d where d.line_id = t.nr_line('NR-1') and d.about = 'HS_CODE' and d.status = 'OPEN') and not t.nr_step('NR-A'));
select t.ok('a dispute', 'its case file begins with the codes of both sides', (select d.our_position like 'HS %' and d.customs_position like 'HS %' and d.our_position <> d.customs_position and d.case_no > 0 and d.declaration_id is not null from cst.dispute d where d.line_id = t.nr_line('NR-1') and d.about = 'HS_CODE'));
select t.refused('again', 'a dispute is decided once', t.nr_hs('NR-1', '{"action": "DECIDE", "decision": "NO_DISPUTE", "why": "x"}'), 'decided already');
select t.refused('a dispute', 'the accepted code stays while the dispute is open', t.nr_hs('NR-1', '{"hs": "520511"}'), 'how it ended first');
reset role;
select t.ok('who did it', 'decide about a dispute', exists (select 1 from audit.change_log l where l.table_name = 'cst.dispute' and l.actor = t.id('manager') and (l.new_values ->> 'line_id')::uuid = t.nr_line('NR-1')));
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(t.nr_hs('NR-C1', '{"action": "DECIDE", "decision": "NO_DISPUTE", "why": "Customs is right"}')); end $$;
select t.ok('afterwards', 'the next decision is no dispute', (select l ->> 'decision' = 'NO_DISPUTE' from jsonb_array_elements(public.fn_hs_accepted(t.id('NR-C')) -> 'lines') l) and not exists (select 1 from cst.dispute d where d.line_id = t.nr_line('NR-C1')));

-- ---------- the shipment on its customs file ----------
select t.ok('from the shipment', 'the file shows the shipment as it is now', public.fn_file_shipment((t.auth_file('NR-B')).id) @> '{"from": "EGSOK", "makers": ["Mill of the test"]}', public.fn_file_shipment((t.auth_file('NR-B')).id)::text);
reset role;
-- for concurrent.sh: one line with another code that waits for its decision
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.k_ship('NR-D', 'PO', 'NR-PO', 20); perform t.do(t.k_in('NR-D1', 'NR-D', jsonb_build_array(t.k_line('T-RAW', 20)))); end $$;
reset role;
