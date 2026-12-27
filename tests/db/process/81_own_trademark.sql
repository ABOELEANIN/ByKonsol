-- Export support for goods under an own registered trademark: the day of the export decides what it adds. Every rate here is invented.
set client_min_messages = warning;
create function t.mark(n text, more jsonb default '{}') returns text language sql stable as $$
  select t.rpc('fn_trademark_save', jsonb_build_object('name', n, 'registration_no', 'TM-1', 'registered_on', current_date - 60) || more) $$;
create function t.mark_id(n text) returns uuid language sql stable security definer as $$ select id from cst.trademark where name = n $$;
create function t.mark_rates(r jsonb) returns text language sql stable as $$ select t.rpc('fn_trademark_rates_save', jsonb_build_object('rates', r)) $$;
create function t.mark_rate(pct numeric, a int, b int) returns jsonb language sql stable as $$
  select jsonb_build_object('rate_pct', pct, 'exports_from', current_date + a, 'exports_to', current_date + b, 'source_id', t.qsource('Trademark paper')) $$;
-- a claim of 10,000 at 5 % for one export under a trademark
create function t.mark_claim(no text, ecd text, mark uuid) returns text language sql stable as $$
  select t.edf(no, ecd, 1, 1, jsonb_build_object('programme', 'Marks', 'source_id', t.qsource('Trademark paper'), 'lines', jsonb_build_array(jsonb_build_object('declaration_line_id', t.dline(ecd), 'basis', 10000, 'rate_pct', 5, 'trademark_id', mark)))) $$;
create function t.asked(no text) returns numeric language sql as $$ select (t.claim(no) ->> 'claimed')::numeric $$;
create function t.edf_line(ecd text) returns jsonb language sql as $$ select l from jsonb_array_elements(public.fn_rcv_lines('EDF')) l where l ->> 'declaration_no' = ecd $$;
create function t.open_rule(no text) returns text language sql stable security definer as $$ select rule from cst.fn_unconfirmed(t.id('NILE')) where about_id = t.claim_id(no) $$;
create function t.confirm(n text) returns void language sql security definer as $$ update cst.reg_source set verified_on = current_date, verified_by = t.id('platform'), evidence = 'OFFICIAL' where regulation = n $$;
grant execute on all functions in schema t to public;

set role authenticated;
select t.as_person('platform');
select public.fn_reg_source_save('{"module": "EDF", "jurisdiction": "EG", "authority": "Fund", "regulation": "Trademark paper", "says": "Test"}');
select t.refused('wrong input', 'a trademark rate of 0', t.mark_rates(jsonb_build_array(t.mark_rate(0, -90, -21))), 'Rate 1: enter a rate');
select t.refused('wrong input', 'a trademark rate that ends before it starts', t.mark_rates(jsonb_build_array(t.mark_rate(1, -21, -90))), 'Rate 1: the last day');
select t.refused('wrong input', 'a trademark rate without a source', t.mark_rates(jsonb_build_array(t.mark_rate(1, -90, -21) - 'source_id')), 'Rate 1: choose the legal source');
select t.refused('wrong input', 'trademark rates that are no list', t.rpc('fn_trademark_rates_save', '{}'), 'Add at least one rate');
select t.refused('trademarks', 'two rates for one day', t.mark_rates(jsonb_build_array(t.mark_rate(1, -90, -20), t.mark_rate(2, -20, 90))), 'Rate 2: another rate counts');
reset role;
select t.breaks('save the trademark rates', 'platform', t.mark_rates(jsonb_build_array(t.mark_rate(1, -90, -21), t.mark_rate(2, -20, 90))), 'cst.trademark_rate', '{cst.trademark_rate}');
set role authenticated;
select t.as_person('manager');
select t.refused('no right', 'a manager writes the trademark rates', t.mark_rates('[]'), 'Only a portal admin');
select t.refused('wrong input', 'a trademark without its number', t.mark('X', '{"registration_no": " "}'), 'number of its registration');
select t.refused('wrong input', 'a trademark without its first day', t.mark('X', '{"registered_on": ""}'), 'day the trademark was registered');
select t.refused('wrong input', 'a trademark that ends before it starts', t.mark('X', jsonb_build_object('valid_to', current_date - 61)), 'cannot end before');
select t.refused('trademarks', 'a trademark that does not exist', t.mark('X', jsonb_build_object('id', gen_random_uuid())), 'Trademark not found');
reset role;
select t.breaks('save a trademark', 'manager', t.mark('Nile Star'), 'cst.trademark', '{cst.trademark}');
set role authenticated;
select t.refused('again', 'the same trademark twice, in other letters', t.mark(' NILE STAR'), 'there already');
do $$ begin perform t.do(t.mark('Short', jsonb_build_object('registration_no', 'TM-2', 'registered_on', current_date - 25, 'valid_to', current_date - 15)));
  perform t.export('TM-A', 100, 200, jsonb_build_object('released_at', current_date - 21, 'lodged_at', current_date - 30)); perform t.export('TM-B', 100, 200, jsonb_build_object('released_at', current_date - 20, 'lodged_at', current_date - 30));
  perform t.export('TM-C', 100, 200, jsonb_build_object('released_at', current_date - 91, 'lodged_at', current_date - 95)); end $$;

-- the last day of the old rate and the first day of the new one
do $$ begin perform t.do(t.mark_claim('M-A', 'TM-A', t.mark_id('Nile Star'))); perform t.do(t.mark_claim('M-B', 'TM-B', t.mark_id('Nile Star'))); perform t.do(t.mark_claim('M-0', 'TM-C', null)); end $$;
select t.ok('trademarks', 'on the last day of the old rate 10,000 × (5 % + 1 %) = 600', t.asked('M-A') = 600, t.claim('M-A')::text);
select t.ok('trademarks', 'on the first day of the new rate 10,000 × (5 % + 2 %) = 700', t.asked('M-B') = 700, t.claim('M-B')::text);
select t.ok('trademarks', 'the claim keeps the trademark and what it adds', t.claim('M-B') #> '{lines,0}' @> '{"trademark": "Nile Star", "trademark_pct": 2}');
select t.ok('trademarks', 'without a trademark nothing is added', t.asked('M-0') = 500);
select t.refused('trademarks', 'an export of a day without a rate', t.mark_claim('M-C', 'TM-C', t.mark_id('Nile Star')), 'was not registered on|no trademark incentive');
select t.refused('trademarks', 'a trademark that was not registered yet', t.mark_claim('M-N', 'TM-C', t.mark_id('Short')), 'Line 1: the trademark Short was not registered');
select t.refused('trademarks', 'a trademark of nobody', t.mark_claim('M-N', 'TM-C', gen_random_uuid()), 'Line 1: choose a registered trademark');
select t.refused('trademarks', 'another name for a trademark that a claim uses', t.mark('Other', jsonb_build_object('id', t.mark_id('Nile Star'))), 'A claim uses this trademark');
do $$ begin perform t.do(t.mark('Nile Star', jsonb_build_object('id', t.mark_id('Nile Star'), 'registered_on', current_date - 60, 'valid_to', current_date + 400, 'note', 'Class 30'))); end $$;
select t.ok('trademarks', 'its last day can change', (select m ->> 'note' = 'Class 30' from jsonb_array_elements(public.fn_rcv_home() -> 'trademarks') m where m ->> 'name' = 'Nile Star'));
do $$ begin perform t.do(t.mark('Early', jsonb_build_object('registration_no', 'TM-3', 'registered_on', current_date - 400))); end $$;
select t.refused('trademarks', 'a registered trademark on a day that no rate covers', t.mark_claim('M-N', 'TM-C', t.mark_id('Early')), 'Line 1: there is no trademark incentive');

-- the brand of the goods suggests the trademark, in the claim and in the estimate
select t.ok('trademarks', 'goods without the brand get no suggestion', t.edf_line('TM-B') ->> 'trademark_id' is null and (t.edf_line('TM-B') ->> 'trademark_pct')::numeric = 2);
reset role;
update goods_services.goods_services set brand = 'NILE star ' where item_code = 'C-OUT' and organization_uid = core.tenant_org(t.id('NILE'));
set role authenticated;
select t.as_person('manager');
select t.ok('trademarks', 'goods with the brand of the same name do', (t.edf_line('TM-B') ->> 'trademark_id')::uuid = t.mark_id('Nile Star'));
select t.as_person('platform');
do $$ begin perform t.do(t.programme('Marks forecast', '{"ceiling": null, "currency": null}')); end $$;
select t.as_person('manager');
select t.ok('trademarks', 'the estimate adds it: value × (5 % + 2 %)', (select (e ->> 'expected')::numeric = round((e ->> 'open_value')::numeric * 7 / 100, 2) and (e ->> 'trademark_pct')::numeric = 2 from t.forecast('TM-B', 'Marks forecast') e), t.forecast('TM-B', 'Marks forecast')::text);

-- a rate that is corrected does not slip through in a claim that was saved before
select t.as_person('platform');
do $$ begin perform t.do(t.mark_rates(jsonb_build_array(t.mark_rate(1, -90, -21), t.mark_rate(3, -20, 90)))); end $$;
select t.as_person('manager');
select t.refused('trademarks', 'a claim with the rate of before goes on', t.step('M-B', 'REVIEW'), 'The trademark incentive changed');
do $$ begin perform t.do(t.edf('M-B', 'TM-B', 1, 1, jsonb_build_object('id', t.claim_id('M-B'), 'programme', 'Marks', 'source_id', t.qsource('Trademark paper'), 'lines', jsonb_build_array(jsonb_build_object('declaration_line_id', t.dline('TM-B'), 'basis', 10000, 'rate_pct', 5, 'trademark_id', t.mark_id('Nile Star')))))); end $$;
select t.ok('trademarks', 'saved again it asks for 10,000 × (5 % + 3 %) = 800', t.asked('M-B') = 800);
do $$ begin perform t.do(t.step('M-B', 'REVIEW')); end $$;

-- a rate that no source confirms needs an exception, also when the source of the programme is confirmed
select t.ok('trademarks', 'the open rule names both sources', t.open_rule('M-A') = 'source ' || t.qsource('Trademark paper') || ' trademark ' || t.qsource('Trademark paper'), t.open_rule('M-A'));
select t.ok('trademarks', 'without a trademark it names one', t.open_rule('M-0') = 'source ' || t.qsource('Trademark paper'));
reset role;
select t.confirm('Trademark paper');
select t.ok('trademarks', 'confirmed, nothing is open', t.open_rule('M-A') is null and t.open_rule('M-B') is null, t.open_rule('M-A'));

-- other people
set role authenticated;
select t.as_person('purchaser');
select t.refused('no right', 'staff enters a trademark', t.mark('Staff'), 'manager|work role|allow');
select t.ok('no right', 'staff sees no trademark and no rate', not exists (select 1 from cst.trademark) and not exists (select 1 from cst.trademark_rate));
reset role;
