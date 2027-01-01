-- Trade agreements: change of tariff heading, questions about a proof, checks by the authority, marks of a certificate, the list for import lines, and the file of a qualified zone. Every rule here is invented.
set client_min_messages = warning;
insert into goods_services.origin_scheme (scheme_code, name_ar, name_en, value_basis, input_valuation) select c, c, c, 'EX_WORKS', 'CUSTOMS_VALUE' from unnest(array['T-HEAD', 'T-MARK']) c;
insert into goods_services.origin_group_country (scheme_code, group_code, country_code, effective_from) select c, 'PARTIES', 'EG', '2020-01-01' from unnest(array['T-HEAD', 'T-MARK']) c;
insert into goods_services.origin_rule (scheme_code, rule_code, group_code, measure, pct, hs_digits, effective_from) values ('T-HEAD', 'HEADING', 'NON_ORIGINATING', 'MAX_PCT', 0, 4, '2020-01-01'), ('T-MARK', 'FOREIGN_MAX', 'NON_ORIGINATING', 'MAX_PCT', 100, null, '2020-01-01');
create function t.ag_item(ecd text) returns text language sql stable security definer as $$ select c.output_item from goods_services.export_consumption c where c.consumption_id = t.used_by(ecd) $$;
create function t.ag_hs(hs text) returns void language sql security definer as $$ update goods_services.goods_services set hs_code = hs where item_code = t.ag_item('AG-E') $$;
create function t.ag_lines(ecd text, qty numeric) returns jsonb language sql stable as $$ select jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('consumption_id', t.used_by(ecd), 'quantity', qty, 'ex_works', 10000))) $$;
create function t.ag_proof(no text, scheme text, more jsonb default '{}') returns text language sql stable as $$ select t.proof(no, jsonb_build_object('scheme_code', scheme) || t.ag_lines('AG-E', 10) || more) $$;
create function t.ag_answer(no text, topic text, answer text, more jsonb default '{"paper": "P-1", "note": "Read"}') returns text language sql stable as $$ select t.rpc('fn_coo_answer_save', jsonb_build_object('proof_id', t.proof_id(no), 'topic', topic, 'answer', answer) || more) $$;
create function t.ag_check(no text, more jsonb default '{}') returns text language sql stable as $$ select t.rpc('fn_coo_check_save', jsonb_build_object('proof_id', t.proof_id(no), 'asked_on', current_date - 20, 'asked_by', 'Customs of Germany', 'reference', 'L-' || no, 'last_day', current_date + 30) || more) $$;
create function t.ag_check_id(no text) returns uuid language sql stable security definer as $$ select v.id from cst.origin_verification v where v.proof_id = t.proof_id(no) order by v.answered_on is null desc, v.created_at desc limit 1 $$;
create function t.ag_first() returns uuid language sql stable security definer as $$ select v.id from cst.origin_verification v where v.proof_id = t.proof_id('AG-1') order by v.created_at limit 1 $$;
create function t.ag_reply(no text, answer text, more jsonb default '{}') returns text language sql stable as $$ select t.rpc('fn_coo_check_answer', jsonb_build_object('id', t.ag_check_id(no), 'answer', answer, 'answer_ref', 'A-' || no, 'answered_on', current_date - 1, 'answer_note', 'As written') || more) $$;
create function t.ag_marks(scheme text, more jsonb) returns text language sql stable as $$ select t.rpc('fn_coo_agreement_save', jsonb_build_object('scheme_code', scheme) || more) $$;
create function t.ag_home(no text) returns jsonb language sql as $$ select p from jsonb_array_elements(public.fn_coo_home() -> 'proofs') p where p ->> 'proof_no' = no $$;

set role authenticated;
select t.as_person('manager');
do $$ begin
  perform t.import('AG-0', 100, 100, jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('item_code', 'C-MAT', 'hs_code', '110100', 'quantity', 100, 'uom', 'KG', 'customs_value', 100, 'origin_country', 'DE'))));
  perform t.do(t.receive_no('AG-0')); perform t.export('AG-E', 100, 200); perform t.do(t.used_sql(100, 'AG-0/1', 'AG-E')); end $$;
reset role;
create table t.ag_kept as select g.item_code, g.hs_code from goods_services.goods_services g where g.item_code = t.ag_item('AG-E');

-- 1. the tariff heading: foreign material counts only when its heading is the heading of the goods
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.ag_hs('520511'); end $$;
select t.ok('agreements', 'material of another heading does not count against the goods', t.under('AG-E', 'T-HEAD') ->> 'state' = 'QUALIFIED', t.under('AG-E', 'T-HEAD')::text);
do $$ begin perform t.ag_hs('110100'); end $$;
select t.ok('agreements', 'material of the same heading does', t.under('AG-E', 'T-HEAD') ->> 'state' = 'NOT_QUALIFIED', t.under('AG-E', 'T-HEAD')::text);
do $$ begin perform t.ag_hs('110290'); end $$;
select t.ok('agreements', 'another heading of the same chapter is another heading', t.under('AG-E', 'T-HEAD') ->> 'state' = 'QUALIFIED', t.under('AG-E', 'T-HEAD')::text);
select t.as_person('platform');
do $$ begin perform t.do(t.origin_rule('T-HEAD', 'HEADING', '{"hs_digits": 2}')); perform t.as_person('manager'); end $$;
select t.ok('agreements', 'a rule about the chapter looks at two digits', t.under('AG-E', 'T-HEAD') ->> 'state' = 'NOT_QUALIFIED', t.under('AG-E', 'T-HEAD')::text);
select t.ok('agreements', 'the agreements have short names, and two are new', (select count(*) = 2 from jsonb_array_elements(public.fn_coo_rules() -> 'agreements') a where a ->> 'short' in ('UK', 'BIL')));
select t.ok('agreements', 'an agreement without a rule never says that goods qualify', (select bool_and(t.under('AG-E', c) ->> 'state' = 'NOT_ASSESSED') from unnest(array['UK-EG', 'BILATERAL']) c));
select t.as_person('platform');
select t.refused('agreements', 'a share that has to be reached does not look at the heading', (select format('select public.fn_coo_rule_save(%L)', '{"key": {"scheme_code": "NOWHERE"}}')), 'Rule not found');
do $$ begin perform t.do(t.rpc('fn_coo_rule_save', '{"key": {"scheme_code": "BILATERAL"}, "rule_code": "T_FIRST", "pct": 60, "effective_from": "2020-01-01", "source": "Letter 2", "provisional": true}')); end $$;
select t.ok('agreements', 'an agreement gets its first rule', (select count(*) = 1 from t.rules_of('BILATERAL') r where r ->> 'rule_code' = 'T_FIRST' and r ->> 'measure' = 'MAX_PCT'));
reset role; delete from goods_services.origin_rule where rule_code = 'T_FIRST'; set role authenticated;

-- 2. questions with an answer and a paper
select t.as_person('manager');
do $$ begin perform t.do(t.ag_proof('AG-1', 'T-MARK')); perform t.do(t.ag_proof('AG-UK', 'UK-EG')); end $$;
select t.refused('wrong input', 'a yes without the paper that shows it', t.ag_answer('AG-1', 'DIRECT_TRANSPORT', 'YES', '{}'), 'paper that shows it');
select t.refused('agreements', 'a no without its reason', t.ag_answer('AG-1', 'DIRECT_TRANSPORT', 'NO', '{}'), 'Enter the reason');
select t.refused('agreements', 'a question that is not there', t.ag_answer('AG-1', 'COLOUR', 'YES'), 'Choose the question');
select t.refused('agreements', 'an answer that is not there', t.ag_answer('AG-1', 'PROCESSING', 'PERHAPS'), 'Choose the answer');
select t.refused('agreements', 'a question about no proof', t.ag_answer('NOT-THERE', 'PROCESSING', 'YES'), 'Proof not found');
reset role;
select t.breaks('answer a question about a proof of origin', 'manager', t.ag_answer('AG-1', 'DIRECT_TRANSPORT', 'NO'), 'cst.origin_proof', '{cst.origin_answer,cst.origin_proof}'::text[]);
set role authenticated;
select t.as_person('approver');
select t.refused('agreements', 'a proof with a clear no is not confirmed', t.proof_step('AG-1', 'CONFIRM'), 'answered with no');
select t.as_person('manager');
do $$ begin perform t.do(t.ag_answer('AG-1', 'DIRECT_TRANSPORT', 'OPEN')); perform t.as_person('approver'); perform t.do(t.proof_step('AG-1', 'CONFIRM')); end $$;
select t.ok('agreements', 'the newest answer counts, and an open question gives a condition', t.state('AG-1') = 'CONDITIONAL' and jsonb_array_length(t.ag_home('AG-1') -> 'answers') = 1, t.ag_home('AG-1')::text);
do $$ begin perform t.as_person('manager'); perform t.do(t.ag_answer('AG-1', 'DIRECT_TRANSPORT', 'YES')); perform t.do(t.ag_answer('AG-1', 'DIRECT_TRANSPORT', 'YES')); end $$;
select t.ok('agreements', 'answered with a paper there is no condition', t.state('AG-1') = 'QUALIFIED', t.state('AG-1'));
select t.ok('again', 'the same answer again stays beside the first one', (select count(*) = 4 from cst.origin_answer a where a.proof_id = t.proof_id('AG-1')) and t.state('AG-1') = 'QUALIFIED');
select t.as_person('approver');
select t.refused('agreements', 'under an agreement without a rule nobody can say that goods qualify', t.proof_step('AG-UK', 'CONFIRM'), 'no rule for these goods yet');
do $$ begin perform t.as_person('manager'); perform t.do(t.ag_answer('AG-UK', 'WHOLLY_OBTAINED', 'YES')); perform t.as_person('approver'); perform t.do(t.proof_step('AG-UK', 'CONFIRM')); end $$;
select t.ok('agreements', 'goods that are wholly obtained need no rule, but the agreement itself is not confirmed yet', t.state('AG-UK') = 'CONDITIONAL', t.state('AG-UK'));
select t.as_person('purchaser');
select t.refused('no right', 'an internal user answers a question about a proof', t.ag_answer('AG-1', 'PROCESSING', 'YES'), 'Only a manager');
select t.refused('no right', 'an internal user writes down a check of a proof', t.ag_check('AG-1'), 'Only a manager');

-- 3. the authority checks a proof
select t.as_person('manager');
select t.refused('wrong input', 'a check without who asked', t.ag_check('AG-1', '{"asked_by": " "}'), 'Enter who asked');
select t.refused('agreements', 'a check without the number of its letter', t.ag_check('AG-1', '{"reference": ""}'), 'number of the letter');
select t.refused('agreements', 'a letter from tomorrow', t.ag_check('AG-1', jsonb_build_object('asked_on', current_date + 2)), 'not in the future');
select t.refused('agreements', 'a last day before the letter', t.ag_check('AG-1', jsonb_build_object('last_day', current_date - 21)), 'before the first day');
select t.refused('agreements', 'a check of no proof', t.ag_check('NOT-THERE'), 'Proof not found');
do $$ begin perform t.do(t.ag_proof('AG-2', 'T-MARK')); end $$;
select t.refused('agreements', 'a check of a draft', t.ag_check('AG-2'), 'Only a confirmed or suspended');
reset role;
select t.breaks('write down a check of a proof of origin', 'manager', t.ag_check('AG-1'), 'cst.origin_verification', '{cst.origin_verification}'::text[]);
select t.ok('agreements', 'the last day for the answer is a last day at customs', exists (select 1 from cst.fn_last_days((select tenant_id from cst.origin_proof where id = t.proof_id('AG-1'))) d where d.kind = 'ORIGIN_CHECK' and d.due = current_date + 30));
set role authenticated;
select t.refused('again', 'a second check while one is open', t.ag_check('AG-1'), 'still open');
do $$ begin perform t.do(t.ag_check('AG-1', jsonb_build_object('id', t.ag_check_id('AG-1'), 'last_day', current_date + 40))); end $$;
select t.ok('agreements', 'an open check can be corrected', t.ag_home('AG-1') -> 'checks' -> 0 ->> 'last_day' = (current_date + 40)::text, t.ag_home('AG-1')::text);
select t.as_person('purchaser');
select t.refused('no right', 'an internal user writes down the answer of the authority', t.ag_reply('AG-1', 'CONFIRMED'), 'Only a manager');
select t.as_person('approver');
select t.refused('wrong input', 'an answer of the authority without its reference', t.ag_reply('AG-1', 'CONFIRMED', '{"answer_ref": ""}'), 'reference of the answer');
select t.refused('agreements', 'an answer that says nothing', t.ag_reply('AG-1', 'PERHAPS'), 'Choose the answer');
select t.refused('agreements', 'an answer before the letter', t.ag_reply('AG-1', 'CONFIRMED', jsonb_build_object('answered_on', current_date - 30)), 'not before the letter');
select t.refused('agreements', 'not confirmed without a reason', t.ag_reply('AG-1', 'NOT_CONFIRMED', '{"answer_note": ""}'), 'Enter the reason');
select t.refused('agreements', 'an answer to no check', t.ag_reply('AG-2', 'CONFIRMED'), 'Check not found');
reset role;
select t.breaks('write down the answer of the authority', 'approver', t.ag_reply('AG-1', 'NOT_CONFIRMED'), 'cst.origin_proof', '{cst.origin_verification,cst.origin_proof}'::text[]);
set role authenticated;
select t.refused('again', 'the answer to a check twice', t.ag_reply('AG-1', 'CONFIRMED'), 'has its answer already');
select t.ok('agreements', 'a proof that the authority does not confirm is suspended', t.state('AG-1') = 'SUSPENDED', t.state('AG-1'));
select t.refused('agreements', 'and nobody takes it back without a new answer', t.proof_step('AG-1', 'RESUME', '{"note": "Please"}'), 'did not confirm this proof');
select t.refused('agreements', 'a check with its answer is not changed', t.ag_check('AG-1', jsonb_build_object('id', t.ag_first())), 'has its answer already');
do $$ begin perform t.do(t.ag_check('AG-1', '{"reference": "L-2"}')); perform t.do(t.ag_reply('AG-1', 'CONFIRMED', jsonb_build_object('answered_on', current_date))); perform t.do(t.proof_step('AG-1', 'RESUME', '{"note": "Confirmed now"}')); end $$;
select t.ok('agreements', 'after a good answer it counts again', t.state('AG-1') = 'QUALIFIED' and t.ag_home('AG-1') ->> 'verified_ref' = 'A-AG-1', t.ag_home('AG-1')::text);

-- 4. marks of a certificate against the agreement
select t.as_person('manager');
select t.refused('no right', 'a manager changes the marks of an agreement', t.ag_marks('T-MARK', '{}'), 'Only a portal admin');
select t.refused('agreements', 'an invoice of another company names the company', t.ag_proof('AG-3', 'T-MARK', '{"third_party_invoice": true}'), 'company that wrote the invoice');
do $$ begin perform t.do(t.ag_proof('AG-3', 'T-MARK', '{"third_party_invoice": true, "third_party": "Trader in Dubai", "issued_afterwards": true}')); end $$;
select t.as_person('platform');
select t.refused('wrong input', 'marks of an agreement that is not there', t.ag_marks('NOWHERE', '{}'), 'from the list');
select t.refused('agreements', 'origin without a preference has no marks', t.ag_marks('NON-PREFERENTIAL', '{}'), 'not an agreement');
reset role;
select t.breaks('change the marks of an agreement', 'platform', t.ag_marks('T-MARK', '{"third_party_invoice": false, "issued_afterwards": true}'), 'goods_services.origin_scheme', '{goods_services.origin_scheme}'::text[]);
set role authenticated;
select t.as_person('approver');
select t.refused('agreements', 'a mark that the agreement does not accept stops the certificate', t.proof_step('AG-3', 'CONFIRM'), 'does not accept a mark');
select t.as_person('platform');
do $$ begin perform t.do(t.ag_marks('T-MARK', '{"issued_afterwards": true}')); perform t.do(t.ag_marks('T-MARK', '{"issued_afterwards": true}')); perform t.as_person('approver'); perform t.do(t.proof_step('AG-3', 'CONFIRM')); end $$;
select t.ok('agreements', 'a mark that nobody has confirmed gives a condition', t.state('AG-3') = 'CONDITIONAL', t.state('AG-3'));
select t.as_person('platform');
do $$ begin perform t.do(t.ag_marks('T-MARK', '{"third_party_invoice": true, "issued_afterwards": true}')); end $$;
select t.as_person('manager');
select t.ok('agreements', 'marks that the agreement accepts give none', t.state('AG-3') = 'QUALIFIED', t.state('AG-3'));
select t.ok('again', 'the same marks of an agreement again change nothing', (select s.third_party_invoice and s.issued_afterwards and s.triangular_trade is null from goods_services.origin_scheme s where s.scheme_code = 'T-MARK'));
select t.refused('agreements', 'an agreement that is not in the list', t.ag_proof('AG-4', 'NOWHERE'), 'from the list');

-- 5. the lines of a declaration use the same agreements
do $$ begin perform t.import('AG-I', 10, 100, jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('item_code', 'C-MAT', 'hs_code', '110100', 'quantity', 10, 'uom', 'KG', 'customs_value', 100, 'origin_country', 'DE', 'preference', 'UK-EG')))); end $$;
select t.ok('agreements', 'an import line takes an agreement of the same list', (select l.preference = 'UK-EG' from cst.declaration_line l where l.id = t.dline('AG-I')) and public.fn_cst_home() -> 'agreements' @> '[{"short": "UK"}]' and not public.fn_cst_home() -> 'agreements' @> '[{"short": "NPO"}]');
reset role;
select t.refused('agreements', 'and no other word', format('update cst.declaration_line set preference = ''NOWHERE'' where id = %L', t.dline('AG-I')), 'list of agreements');
select t.ok('agreements', 'duty is only left out where that is confirmed', cst.fn_duty_free('EUR1') and not coalesce(cst.fn_duty_free('UK-EG'), false));
update goods_services.goods_services g set hs_code = k.hs_code from t.ag_kept k where k.item_code = g.item_code;

-- 6. qualified zones: products and addresses
create function t.ag_entry(doc text) returns jsonb language sql as $$ select e from jsonb_array_elements(public.fn_qiz_entries(t.qpid(-60, 'Weave'))) e where e ->> 'document_ref' = doc $$;
create function t.ag_qentry(kind text, doc text, amount numeric, more jsonb default '{}') returns text language sql stable as $$ select t.qentry(-60, kind, doc, amount, jsonb_build_object('period_id', t.qpid(-60, 'Weave')) || more) $$;
create function t.ag_product(more jsonb default '{}') returns text language sql stable as $$ select t.rpc('fn_qiz_product_save', jsonb_build_object('item_code', 'C-MAT', 'basis', 'Would pay a duty', 'valid_from', current_date - 100) || more) $$;
create function t.ag_address(address text, more jsonb default '{}') returns text language sql stable as $$ select t.rpc('fn_qiz_address_save', jsonb_build_object('facility_id', t.factory_id('Weave'), 'address', address, 'approval_ref', 'AP-1', 'approved_on', current_date - 100) || more) $$;
create function t.ag_address_id(a text) returns uuid language sql stable security definer as $$ select id from cst.qiz_address where address = a $$;
create function t.ag_chain(doc text, rows jsonb) returns text language sql stable as $$ select t.rpc('fn_qiz_invoices_save', jsonb_build_object('entry_id', t.qeid(doc), 'invoices', rows)) $$;
create function t.ag_invoice(seller text, buyer text, no text) returns jsonb language sql stable as $$ select jsonb_build_object('seller', seller, 'buyer', buyer, 'invoice_no', no, 'day', current_date - 50, 'amount', 1000, 'currency', 'USD') $$;
create function t.ag_result() returns jsonb language sql as $$ select p -> 'result' from jsonb_array_elements(public.fn_qiz_home() -> 'periods') p where (p ->> 'id')::uuid = t.qpid(-60, 'Weave') $$;
create function t.ag_cost(more jsonb) returns text language sql stable as $$ select t.qperiod('Weave', -60, 20, jsonb_build_object('id', t.qpid(-60, 'Weave')) || more) $$;
create function t.ag_open() returns text language sql as $$ select string_agg(x ->> 'kind', ' ' order by x ->> 'kind') from jsonb_array_elements(public.fn_qiz_home() -> 'exceptions') x where x ->> 'facility' = 'Weave' $$;
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(t.factory('Weave')); perform t.do(t.qperiod('Weave', -60, 20)); perform t.do(t.ag_qentry('EXPORT', 'AG-X', 1000, '{"intermediary": "Trader", "importer": "Shop", "sale_ref": "S-1", "transport_ref": "BL-7", "direct_shipment": true}')); end $$;
select t.ok('agreements', 'one list names all that an export still lacks', t.ag_open() like '%ADDRESS CHAIN MAKER%PRODUCT QUESTIONS%', t.ag_open());
select t.refused('wrong input', 'an eligible product that is not in Goods & Services', t.ag_product('{"item_code": "NOT-THERE"}'), 'from Goods & Services');
select t.refused('agreements', 'a product without why', t.ag_product('{"basis": ""}'), 'why this product');
select t.refused('agreements', 'a product without its first day', t.ag_product('{"valid_from": ""}'), 'first day');
select t.refused('agreements', 'a product that ends before it starts', t.ag_product(jsonb_build_object('valid_to', current_date - 101)), 'before the first day');
reset role;
select t.breaks('save an eligible product', 'manager', t.ag_product(), 'cst.qiz_product', '{cst.qiz_product}'::text[]);
set role authenticated;
select t.refused('again', 'the same eligible product twice', t.ag_product(), 'already in the list');
select t.refused('agreements', 'an eligible product that is gone', t.ag_product(jsonb_build_object('item_code', t.ag_item('AG-E'), 'id', gen_random_uuid())), 'Product not found');
select t.refused('wrong input', 'an approved address without its approval', t.ag_address('Plot 1', '{"approval_ref": ""}'), 'number of the approval');
select t.refused('agreements', 'an address of no factory', t.ag_address('Plot 1', '{"facility_id": ""}'), 'Choose a factory');
select t.refused('agreements', 'an address without words', t.ag_address(' '), 'Enter the address');
select t.refused('agreements', 'an address without its day', t.ag_address('Plot 1', '{"approved_on": ""}'), 'day of the approval');
select t.refused('agreements', 'an address that ends before its approval', t.ag_address('Plot 1', jsonb_build_object('ended_on', current_date - 101)), 'before the first day');
reset role;
select t.breaks('save a production address', 'manager', t.ag_address('Plot 1'), 'cst.qiz_address', '{cst.qiz_address}'::text[]);
set role authenticated;
select t.refused('again', 'the same production address twice', t.ag_address('plot 1 '), 'already in the list');
select t.refused('agreements', 'a production address that is gone', t.ag_address('Plot 2', jsonb_build_object('id', gen_random_uuid())), 'Address not found');

-- 7. the chain of invoices
select t.refused('wrong input', 'an invoice of an export without a buyer', t.ag_chain('AG-X', jsonb_build_array(t.ag_invoice('Weave', '', 'F-1'))), 'who sold and who bought');
select t.refused('agreements', 'an invoice without its number', t.ag_chain('AG-X', jsonb_build_array(t.ag_invoice('Weave', 'Trader', ''))), 'number of the invoice');
select t.refused('agreements', 'an invoice without its day', t.ag_chain('AG-X', jsonb_build_array(t.ag_invoice('Weave', 'Trader', 'F-1') || '{"day": ""}')), 'enter the day');
select t.refused('agreements', 'an invoice of nothing', t.ag_chain('AG-X', jsonb_build_array(t.ag_invoice('Weave', 'Trader', 'F-1') || '{"amount": 0}')), 'above 0');
select t.refused('agreements', 'an invoice in no currency', t.ag_chain('AG-X', jsonb_build_array(t.ag_invoice('Weave', 'Trader', 'F-1') || '{"currency": "QQQ"}')), 'enter a currency');
select t.refused('agreements', 'more invoices than an export has', t.ag_chain('AG-X', (select jsonb_agg(t.ag_invoice('A', 'B', 'F' || n)) from generate_series(1, 21) n)), 'at most 20');
do $$ begin perform t.do(t.ag_qentry('INPUT', 'AG-I1', 50, '{"evidence_ref": ""}')); end $$;
select t.refused('agreements', 'the invoices of a purchase', t.ag_chain('AG-I1', '[]'), 'Only an export');
select t.refused('agreements', 'the invoices of nothing', t.ag_chain('NOT-THERE', '[]'), 'Entry not found');
reset role;
select t.breaks('save the invoices of an export', 'manager', t.ag_chain('AG-X', jsonb_build_array(t.ag_invoice('Weave', 'Trader', 'F-1'), t.ag_invoice('Other trader', 'Shop', 'F-2'))), 'cst.qiz_invoice', '{cst.qiz_invoice}'::text[]);
set role authenticated;
select t.ok('agreements', 'a chain that breaks in the middle is named', t.ag_entry('AG-X') -> 'missing' @> '["CHAIN"]' and jsonb_array_length(t.ag_entry('AG-X') -> 'invoices') = 2, t.ag_entry('AG-X')::text);
do $$ begin for i in 1..2 loop perform t.do(t.ag_chain('AG-X', jsonb_build_array(t.ag_invoice('Weave', 'Trader', 'F-1'), t.ag_invoice('trader ', 'Shop', 'F-2')))); end loop; end $$;
select t.ok('again', 'the same invoices of an export again stay the same', not t.ag_entry('AG-X') -> 'missing' @> '["CHAIN"]' and jsonb_array_length(t.ag_entry('AG-X') -> 'invoices') = 2, t.ag_entry('AG-X')::text);
select t.as_person('purchaser');
select t.refused('no right', 'an internal user saves an eligible product', t.ag_product(), 'Only a manager');
select t.refused('no right', 'an internal user saves a production address', t.ag_address('Plot 9'), 'Only a manager');
select t.refused('no right', 'an internal user saves the invoices of an export', t.ag_chain('AG-X', '[]'), 'Only a manager');
select t.as_person('manager');

-- 8. the file is complete
select t.refused('agreements', 'an address of another factory', t.ag_qentry('EXPORT', 'AG-Y', 5, jsonb_build_object('address_id', gen_random_uuid())), 'address of this factory');
select t.refused('agreements', 'an export of a product that is not there', t.ag_qentry('EXPORT', 'AG-Y', 5, '{"item_code": "NOT-THERE"}'), 'from Goods & Services');
do $$ declare q text; begin
  perform t.do(t.ag_qentry('EXPORT', 'AG-X', 1000, jsonb_build_object('id', t.qeid('AG-X'), 'intermediary', 'Trader', 'importer', 'Shop', 'sale_ref', 'S-1', 'transport_ref', 'BL-7', 'direct_shipment', true, 'item_code', 'C-MAT', 'address_id', t.ag_address_id('Plot 1'), 'maker_ref', 'MD-1', 'maker_on', current_date - 55)));
  foreach q in array '{ORIGIN,QUALIFICATION,VALUATION,SALE,DOCUMENTS}'::text[] loop perform t.do(t.rpc('fn_qiz_check_save', jsonb_build_object('entry_id', t.qeid('AG-X'), 'topic', q, 'answer', 'YES', 'basis', 'Read'))); end loop; end $$;
select t.ok('agreements', 'with product, address, declaration, invoices and answers the export lacks nothing', t.ag_entry('AG-X') -> 'missing' = '[]', t.ag_entry('AG-X')::text);
select t.ok('agreements', 'the purchase without evidence stays in the list', t.ag_open() like '%NO_EVIDENCE%' and t.ag_open() not like '%CHAIN%', t.ag_open());
do $$ begin perform t.do(t.ag_address('Plot 1', jsonb_build_object('id', t.ag_address_id('Plot 1'), 'ended_on', current_date - 70))); end $$;
select t.ok('agreements', 'an address whose approval ended before the export does not count', t.ag_entry('AG-X') -> 'missing' = '["ADDRESS"]', t.ag_entry('AG-X')::text);

-- 9. the cost of production
select t.as_person('platform');
select t.refused('agreements', 'a share of something else', t.qrule('T_COST', '{ISRAEL}', 20, -100, null, 'Checked rule', '{"method": "WEIGHT"}'), 'share is taken of');
do $$ begin perform t.do(t.qrule('T_COST', '{ISRAEL}', 20, -100, null, 'Checked rule', '{"method": "PRODUCTION_COST"}')); end $$;
select t.as_person('manager');
select t.ok('agreements', 'a period by export value does not ask for the cost rule', not t.ag_result() -> 'rules' @> '[{"rule_code": "T_COST"}]', t.ag_result()::text);
select t.refused('agreements', 'another way of working out a period', t.ag_cost('{"method": "WEIGHT"}'), 'how the period is worked out');
select t.refused('agreements', 'a cost of production without its paper', t.ag_cost('{"method": "PRODUCTION_COST", "production_cost": 200}'), 'paper that shows');
select t.refused('agreements', 'a cost of production of nothing', t.ag_cost('{"method": "PRODUCTION_COST", "production_cost": 0, "production_cost_ref": "B-1"}'), 'above 0');
do $$ begin perform t.do(t.ag_cost('{"method": "PRODUCTION_COST"}')); end $$;
select t.ok('agreements', 'without the cost the period cannot be judged', t.ag_result() ->> 'state' = 'COST_MISSING' and t.ag_open() like '%PERIOD_COST_MISSING%', t.ag_result()::text);
do $$ begin perform t.do(t.ag_cost('{"method": "PRODUCTION_COST", "production_cost": 200, "production_cost_ref": "B-1"}')); perform t.do(t.ag_qentry('INPUT', 'AG-I1', 40, jsonb_build_object('id', t.qeid('AG-I1')))); end $$;
select t.ok('agreements', 'a share of the cost: 40 of 200 is exactly 20 %', (select r ->> 'state' = 'MET' and (r ->> 'needed')::numeric = 40 and (r ->> 'share')::numeric = 20 from jsonb_array_elements(t.ag_result() -> 'rules') r where r ->> 'rule_code' = 'T_COST'), t.ag_result()::text);
select t.as_person('platform');
do $$ begin perform t.do(t.qrule('T_COST', '{ISRAEL}', 20, -100, null, 'Checked rule', jsonb_build_object('method', 'EXPORT_VALUE', 'id', (select id from cst.qiz_rule where rule_code = 'T_COST')))); end $$;
select t.as_person('manager');
select t.ok('agreements', 'a period by cost without a rule about the cost is not judged', t.ag_result() ->> 'state' = 'NOT_ASSESSED', t.ag_result()::text);
do $$ begin perform t.do(t.ag_cost('{}')); end $$;
reset role;
delete from cst.qiz_rule where rule_code = 'T_COST';
