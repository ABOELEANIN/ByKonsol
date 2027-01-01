-- Free zone and economic zone: a period is counted and closed, a product sold in the country gets a certificate of its parts. Programme V5.0, scenario 6.
set client_min_messages = warning;
insert into public.modules (code, name, direction, scope, family) select c::public.module_code, c, 'INBOUND', 'FOREIGN', 'COMPLIANCE' from unnest(array['FZN', 'EZN']) c where not exists (select 1 from public.modules m where m.code::text = c);
-- free zones and economic zones have functions of their own (docs/adr/0104): the zone of the call says which; without one a period is of a free zone and the rest of an economic zone
create function t.zone(fn text, p jsonb) returns text language sql stable security definer as $$
  select format('select public.fn_%s_%s(%L)', case when 'ECONOMIC_ZONE' = coalesce(p ->> 'regime', case when fn not like 'period%' or exists (select 1 from cst.ez_period z where z.id::text = p ->> 'id') then 'ECONOMIC_ZONE' end) then 'ez' else 'zone' end, fn, jsonb_strip_nulls(p)) $$;
create function t.into_site(no text, site text) returns void language plpgsql as $$ begin execute format('select public.fn_cmp_icd_receive(null, %L, %L)', t.decl(no), site); end $$;
create function t.period(r text, d date) returns uuid language sql stable security definer as $$ select id from cst.v_custody_period where regime = r and first_day = d $$;
create function t.period_new(r text, f date, l date) returns text language sql stable as $$ select t.zone('period_save', jsonb_build_object('regime', r, 'first_day', f, 'last_day', l)) $$;
create function t.count_sql(f date, lot text, qty numeric, reason text default null, r text default 'FREE_ZONE') returns text language sql stable as $$
  select t.zone('period_save', jsonb_build_object('id', t.period(r, f), 'lines', jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('item_code', 'C-MAT', 'lot_no', lot, 'counted', qty, 'reason', reason))))) $$;
create function t.close_sql(f date, r text default 'FREE_ZONE') returns text language sql stable as $$ select format('select public.fn_%s_period_close(%L, ''LETTER-1'')', case r when 'ECONOMIC_ZONE' then 'ez' else 'zone' end, t.period(r, f)) $$;
create function t.ledger(f date, lot text) returns jsonb language sql as $$ select x from jsonb_array_elements(public.fn_zone_period_lines(t.period('FREE_ZONE', f))) x where x ->> 'lot_no' = lot $$;
create function t.out_sql(lot text, qty numeric, why text, d date) returns text language sql stable as $$
  select format('select public.fn_cmp_release_save(null, %L)', jsonb_build_object('item_code', 'C-MAT', 'lot_no', lot, 'qty', qty, 'reason', why, 'released_on', d, 'declaration_ref', 'OUT-1')) $$;
create function t.cert(no text, more jsonb default '{}') returns text language sql stable as $$
  select t.zone('certificate_save', jsonb_build_object('certificate_no', no, 'regime', 'ECONOMIC_ZONE', 'item_code', 'C-OUT', 'quantity', 100, 'made_on', current_date, 'manufacturing_cost', 3000, 'operating_cost', 2000,
    'selling_price', 40000, 'stock_value', 21000, 'product_rate_pct', 20, 'production_ref', 'PO-1', 'lines', jsonb_build_array(jsonb_build_object('kind', 'FOREIGN', 'item_code', 'C-MAT', 'lot_no', 'EZ-1/1', 'quantity', 100),
    jsonb_build_object('kind', 'LOCAL', 'item_code', 'Local yarn', 'quantity', 5, 'value', 7000))) || more) $$;
create function t.cert_row(no text) returns jsonb language sql as $$ select c from jsonb_array_elements(public.fn_ez_home() -> 'certificates') c where c ->> 'certificate_no' = no $$;
create function t.cert_id(no text) returns uuid language sql stable security definer as $$ select id from cst.ez_certificate where certificate_no = no $$;
create function t.cert_step(no text, action text, more jsonb default '{}') returns text language sql stable as $$ select t.zone('certificate_step', jsonb_build_object('id', t.cert_id(no), 'action', action) || more) $$;
create function t.rule(more jsonb) returns text language sql stable as $$ select t.zone('rule_save', jsonb_build_object('regime', 'ECONOMIC_ZONE', 'basis', 'FOREIGN_PARTS', 'capped', true, 'source_id', t.id('zone_src'), 'effective_from', '2020-01-01') || more) $$;
create function t.rule_id() returns uuid language sql stable security definer as $$ select id from cst.ez_valuation_rule where regime = 'ECONOMIC_ZONE' order by effective_from desc limit 1 $$;
create function t.zone_tables() returns text[] language sql immutable as $$ select '{cst.custody_period,cst.custody_count,cst.ez_certificate,cst.ez_certificate_line,cst.ez_certificate_tax,cst.ez_valuation_rule,goods_services.custody_release}'::text[] $$;
create function t.duty_rate(no text, pct numeric) returns void language sql security definer as $$ update cst.declaration_tax set rate_pct = pct where line_id = t.dline(no) and tax_type = 'DUTY' $$;

create function t.capped(yes boolean) returns void language sql security definer as $$ update cst.ez_valuation_rule set capped = yes where regime = 'ECONOMIC_ZONE' $$;
create function t.tax(kind text, base text, pct numeric) returns jsonb language sql immutable as $$ select jsonb_build_object('tax_type', kind, 'base', base, 'rate_pct', pct, 'paper', 'Letter 7') $$;
create function t.taxed(taxes jsonb, more jsonb default '{}') returns text language sql stable as $$ select t.cert('CC-3', jsonb_strip_nulls(jsonb_build_object('id', t.cert_id('CC-3'), 'taxes', taxes)) || more) $$;
create function t.cert_taxes(no text) returns text language sql as $$ select string_agg(coalesce(trim_scale((x ->> 'amount')::numeric)::text, '?'), '/' order by x ->> 'place') from jsonb_array_elements(t.cert_row(no) -> 'taxes') x $$;
set role authenticated;
select t.as_person('manager');
select public.fn_cmp_site_save(null, '{"site_code": "EZ1", "place": "UNL:EGZZP", "name_en": "Zone factory", "customs_regime": "ECONOMIC_ZONE"}') is not null;

-- 1. the period: 1,000 came in, 200 left for the country, 30 were destroyed, 50 used
do $$ begin perform t.import('FZ-1', 1000, 10000, jsonb_build_object('regime', 'FREE_ZONE', 'released_at', current_date - 60, 'lodged_at', current_date - 70)); perform t.into_site('FZ-1', 'WH1');
  perform t.do(t.out_sql('FZ-1/1', 200, 'LOCAL_USE_DUTY_PAID', current_date - 50)); perform t.do(t.out_sql('FZ-1/1', 30, 'DESTROYED', current_date - 20)); perform t.do(t.used_sql(50, 'FZ-1/1')); end $$;
select t.refused('zones', 'a period is counted when it is over', t.period_new('FREE_ZONE', current_date - 65, current_date + 1), 'when it is over');
select t.refused('zones', 'a period ends after it starts', t.period_new('FREE_ZONE', current_date - 1, current_date - 5), 'before the first day');
do $$ begin perform t.do(t.period_new('FREE_ZONE', current_date - 65, current_date - 31)); end $$;
select t.ok('zones', 'the book of a period: opening, in, out and what should be there', (select x ->> 'opening' = '0' and (x ->> 'received')::numeric = 1000 and (x ->> 'released')::numeric = 200 and (x ->> 'destroyed')::numeric = 0 and (x ->> 'book')::numeric = 800
  from t.ledger(current_date - 65, 'FZ-1/1') x), t.ledger(current_date - 65, 'FZ-1/1')::text);
select t.refused('zones', 'a second period waits for the first', t.period_new('FREE_ZONE', current_date - 30, current_date), 'Close the period before');
select t.refused('zones', 'a quantity below 0', t.count_sql(current_date - 65, 'FZ-1/1', -1), 'below 0');
select t.refused('wrong input', 'count a lot that is not in the period', t.count_sql(current_date - 65, 'EZ-9', 1), 'not in this period');
reset role;
select t.breaks('save the counts of a period', 'manager', t.count_sql(current_date - 65, 'FZ-1/1', 795), 'cst.custody_period', t.zone_tables());
set role authenticated;
select t.refused('zones', 'whoever counted does not close it', t.close_sql(current_date - 65), 'Another person');
select t.as_person('approver');
select t.refused('zones', 'a difference needs its reason', t.close_sql(current_date - 65), 'reason of the difference');
select t.as_person('manager');
do $$ begin perform t.do(t.count_sql(current_date - 65, 'FZ-1/1', 795, 'Weighing')); end $$;
reset role;
select t.breaks('close a period', 'approver', t.close_sql(current_date - 65), 'cst.custody_period', t.zone_tables());
set role authenticated;
select t.refused('again', 'close a closed period', t.close_sql(current_date - 65), 'is closed');
select t.refused('zones', 'the counts of a closed period stay', t.count_sql(current_date - 65, 'FZ-1/1', 1), 'is closed');
select t.as_person('manager');
select t.ok('zones', 'a difference changes no balance', t.balance('FZ-1') = 1000 - 200 - 30 - 50, t.balance('FZ-1')::text);
select t.refused('zones', 'nothing leaves on a day of a closed period', t.out_sql('FZ-1/1', 1, 'DESTROYED', current_date - 40), 'closed until');
do $$ begin perform t.import('FZ-2', 10, 100, jsonb_build_object('regime', 'FREE_ZONE', 'released_at', current_date - 40, 'lodged_at', current_date - 45)); end $$;
select t.refused('zones', 'nor comes in', format('select t.into_site(''FZ-2'', ''WH1'')'), 'closed until');
select t.refused('zones', 'the next period follows without a gap', t.period_new('FREE_ZONE', current_date - 29, current_date), 'starts on');
do $$ begin perform t.do(t.period_new('FREE_ZONE', current_date - 30, current_date)); end $$;
select t.ok('zones', 'the next opening is the last closing', (select (x ->> 'opening')::numeric = 800 and (x ->> 'destroyed')::numeric = 30 and (x ->> 'used')::numeric = 50 and (x ->> 'book')::numeric = 720 from t.ledger(current_date - 30, 'FZ-1/1') x), t.ledger(current_date - 30, 'FZ-1/1')::text);
select t.refused('zones', 'a period with a later one stays closed', format('select public.fn_zone_period_reopen(%L, ''x'')', t.period('FREE_ZONE', current_date - 65)), 'Only the last period');
select t.as_person('approver');
select t.refused('zones', 'a lot that was not counted holds the closing up', t.close_sql(current_date - 30), 'not counted');
select t.as_person('manager');
do $$ begin perform t.do(t.zone('period_save', jsonb_build_object('id', t.period('FREE_ZONE', current_date - 30), 'lines', (select jsonb_agg(x || jsonb_build_object('counted', x -> 'book')) from jsonb_array_elements(public.fn_zone_period_lines(t.period('FREE_ZONE', current_date - 30))) x)))); perform t.as_person('approver'); perform t.do(t.close_sql(current_date - 30)); end $$;
select t.as_person('manager');
select t.refused('wrong input', 'open a period again without a reason', format('select public.fn_zone_period_reopen(%L, '''')', t.period('FREE_ZONE', current_date - 30)), 'Enter the reason');
reset role;
select t.breaks('open a period again', 'manager', format('select public.fn_zone_period_reopen(%L, ''A paper came late'')', t.period('FREE_ZONE', current_date - 30)), 'cst.custody_period', t.zone_tables());
set role authenticated;
select t.refused('again', 'open an open period', format('select public.fn_zone_period_reopen(%L, ''x'')', t.period('FREE_ZONE', current_date - 30)), 'is open');
select t.ok('zones', 'the reason of the opening stays with the period', exists (select 1 from jsonb_array_elements(public.fn_zone_home() -> 'periods') p where p ->> 'status' = 'OPEN' and p ->> 'note' ~ 'A paper came late'));
do $$ begin perform t.do(t.out_sql('FZ-1/1', 20, 'DESTROYED', current_date)); end $$;
select t.ok('zones', 'and movements are possible again', t.balance('FZ-1') = 700);

-- 2. scenario 6: the values stay apart, and the rule decides which one customs uses. 1,000 kg for 10,000 USD at 50 is 500 a kg.
do $$ begin perform t.import('EZ-1', 1000, 200, '{"regime": "FREE_ZONE"}'); perform t.into_site('EZ-1', 'EZ1'); perform t.duty_rate('EZ-1', 10); end $$;
select t.refused('zones', 'a module that is switched off', t.cert('CC-1'), 'switched off');
do $$ begin perform public.fn_module_save('EZN', true); perform public.fn_module_save('FZN', true); end $$;
select t.refused('wrong input', 'a certificate without parts', t.cert('CC-1', '{"lines": []}'), 'at least one part');
select t.refused('zones', 'a foreign part names a lot of this regime', t.cert('CC-1', '{"lines": [{"kind": "FOREIGN", "item_code": "C-MAT", "lot_no": "FZ-1/1", "quantity": 1}]}'), 'in custody under this regime');
select t.refused('zones', 'a currency other than that of the import', t.cert('CC-1', '{"currency": "USD"}'), 'was valued in EGP');
reset role;
select t.breaks('save a certificate', 'manager', t.cert('CC-1'), 'cst.ez_certificate_line', t.zone_tables());
set role authenticated;
select t.refused('again', 'the same certificate number twice', t.cert('CC-1'), 'already have a certificate');
select t.ok('V5.0', '6: each value stands alone: foreign parts 1,000, local parts 7,000, costs 3,000 and 2,000, price 40,000, margin 27,000, books 21,000', (select (c -> 'money' ->> 'foreign_value')::numeric = 1000
  and (c -> 'money' ->> 'local_value')::numeric = 7000 and (c ->> 'manufacturing_cost')::numeric = 3000 and (c ->> 'operating_cost')::numeric = 2000 and (c ->> 'selling_price')::numeric = 40000 and (c -> 'money' ->> 'margin')::numeric = 27000
  and (c ->> 'stock_value')::numeric = 21000 from t.cert_row('CC-1') c), t.cert_row('CC-1') ->> 'money');
select t.ok('zones', 'a certificate names the version of the bill of material', t.cert_row('CC-1') ->> 'recipe_version' = '1');
select t.ok('V5.0', '6: without a rule there is no value for customs', t.cert_row('CC-1') -> 'money' ->> 'customs_basis' is null and t.cert_row('CC-1') -> 'money' ->> 'duty' is null);
select t.as_person('approver');
select t.refused('V5.0', '6: and no approval', t.cert_step('CC-1', 'APPROVE', '{"note": "x"}'), 'no valuation rule');

select t.as_person('manager');
select t.refused('no right', 'a manager changes no valuation rule', t.zone('rule_save', '{}'), 'Only a portal admin');
select t.refused('no right', 'nor ends one', format('select public.fn_ez_rule_end(%L, current_date)', gen_random_uuid()), 'Only a portal admin');
select t.as_person('platform');
select t.keep('zone_src', t.do(t.source('{"module": "EZN", "article": "20"}'))::uuid);
select t.refused('wrong input', 'a valuation rule without a legal source', t.rule(jsonb_build_object('source_id', '')), 'Choose the legal source');
reset role;
select t.breaks('save a valuation rule', 'platform', t.rule('{}'), 'cst.ez_valuation_rule', t.zone_tables());
set role authenticated;
select t.refused('again', 'two rules from the same day', t.rule('{}'), 'already a rule');
select t.as_person('manager');
do $$ begin perform t.do(t.cert('CC-1', jsonb_build_object('id', t.cert_id('CC-1')))); end $$;
select t.ok('V5.0', '6: rule on foreign parts: 10 % of 1,000', (select (c ->> 'customs_basis')::numeric = 1000 and (c ->> 'duty')::numeric = 100 from (select t.cert_row('CC-1') -> 'money' as c) x), t.cert_row('CC-1') ->> 'money');
select t.as_person('platform');
do $$ begin perform t.do(t.rule(jsonb_build_object('id', t.rule_id(), 'with_costs', true))); end $$;
select t.as_person('manager');
select t.ok('V5.0', '6: rule with costs: 1,000 and 5,000 of costs, 100 and 20 % of 5,000', (select (c ->> 'customs_basis')::numeric = 6000 and (c ->> 'duty')::numeric = 1100 from (select t.cert_row('CC-1') -> 'money' as c) x), t.cert_row('CC-1') ->> 'money');
select t.as_person('platform');
do $$ begin perform t.do(t.rule(jsonb_build_object('id', t.rule_id(), 'basis', 'PRODUCT_PRICE', 'with_costs', true))); end $$;
select t.as_person('manager');
select t.ok('V5.0', '6: rule on the price: 20 % of 40,000', (select (c ->> 'customs_basis')::numeric = 40000 and (c ->> 'duty')::numeric = 8000 from (select t.cert_row('CC-1') -> 'money' as c) x), t.cert_row('CC-1') ->> 'money');
select t.as_person('platform');
do $$ begin perform t.do(t.rule(jsonb_build_object('id', t.rule_id()))); end $$;
select t.as_person('manager');
do $$ begin perform t.do(t.cert('CC-1', jsonb_build_object('id', t.cert_id('CC-1'), 'product_rate_pct', 0.1))); end $$;
select t.ok('V5.0', '6: never more than the duty on the product', (t.cert_row('CC-1') -> 'money' ->> 'duty')::numeric = 40, t.cert_row('CC-1') ->> 'money');
do $$ begin perform t.do(t.cert('CC-1', jsonb_build_object('id', t.cert_id('CC-1'), 'product_rate_pct', ''))); end $$;
select t.ok('V5.0', '6: an unknown limit leaves the duty unknown', t.cert_row('CC-1') -> 'money' ->> 'duty' is null);
select t.as_person('approver');
select t.refused('zones', 'and holds the approval up', t.cert_step('CC-1', 'APPROVE', '{"note": "x"}'), 'value that is missing');
select t.as_person('manager');
do $$ begin perform t.do(t.cert('CC-1', jsonb_build_object('id', t.cert_id('CC-1')))); end $$;
select t.refused('zones', 'whoever prepared a certificate does not approve it', t.cert_step('CC-1', 'APPROVE', '{"note": "x"}'), 'Another person');
select t.refused('zones', 'nothing is released before the approval', t.cert_step('CC-1', 'RELEASE', '{"reference": "x"}'), 'not possible now');
select t.as_person('approver');
select t.refused('zones', 'a source that nobody confirmed needs a reason', t.cert_step('CC-1', 'APPROVE'), 'not confirmed');
do $$ begin perform t.do(t.cert_step('CC-1', 'APPROVE', '{"note": "The zone agreed by letter"}')); end $$;
select t.ok('zones', 'the approval keeps the value and the duty, and leaves the goods in custody', (select (c ->> 'customs_basis')::numeric = 1000 and (c ->> 'duty')::numeric = 100 from t.cert_row('CC-1') c) and t.balance('EZ-1') = 1000);
select t.as_person('platform');
select t.refused('zones', 'a rule that was used stays as it is', t.rule(jsonb_build_object('id', t.rule_id())), 'used in a certificate');
select t.refused('zones', 'and is not ended before the certificate', format('select public.fn_ez_rule_end(%L, current_date - 1)', t.rule_id()), 'uses the rule');
reset role;
select t.breaks('end a valuation rule', 'platform', format('select public.fn_ez_rule_end(%L, current_date)', t.rule_id()), 'cst.ez_valuation_rule', t.zone_tables());
set role authenticated;
select t.as_person('manager');
select t.refused('zones', 'an approved certificate is not changed', t.cert('CC-1', jsonb_build_object('id', t.cert_id('CC-1'))), 'Only a draft');
select t.refused('wrong input', 'release without the paper of customs', t.cert_step('CC-1', 'RELEASE'), 'number of the customs declaration');
reset role;
select t.refused('zones', 'nor without an exception while nobody confirmed the rule of its value', t.cert_step('CC-1', 'RELEASE', '{"reference": "46-1"}'), 'needs an exception');
select t.allow(t.cert_id('CC-1'));
select t.breaks('release a certificate', 'manager', t.cert_step('CC-1', 'RELEASE', '{"reference": "46-1"}'), 'goods_services.custody_release', t.zone_tables());
set role authenticated;
select t.ok('zones', 'only the foreign parts leave custody', t.balance('EZ-1') = 900, t.balance('EZ-1')::text);
select t.refused('again', 'release a certificate twice', t.cert_step('CC-1', 'RELEASE', '{"reference": "46-1"}'), 'not possible now');
select t.refused('zones', 'sending back needs a reason', t.cert_step('CC-1', 'BACK'), 'Enter the reason');
do $$ begin perform t.do(t.cert_step('CC-1', 'BACK', '{"note": "Wrong lot"}')); end $$;
select t.ok('zones', 'sent back, the parts are in custody again', t.balance('EZ-1') = 1000 and t.cert_row('CC-1') ->> 'status' = 'DRAFT' and t.cert_row('CC-1') ->> 'duty' is null);
do $$ begin perform t.do(t.cert('CC-2', '{"lines": [{"kind": "FOREIGN", "item_code": "C-MAT", "lot_no": "EZ-1/1", "quantity": 1001}]}')); perform t.as_person('approver'); perform t.do(t.cert_step('CC-2', 'APPROVE', '{"note": "x"}')); end $$;
select t.allow(t.cert_id('CC-2'));
select t.refused('zones', 'more than custody holds is not released', t.cert_step('CC-2', 'RELEASE', '{"reference": "46-2"}'), 'less in custody');
do $$ begin perform t.do(t.cert_step('CC-2', 'CANCEL', '{"note": "Wrong quantity"}')); end $$;
select t.refused('zones', 'a cancelled certificate stays cancelled', t.cert_step('CC-2', 'APPROVE', '{"note": "x"}'), 'not possible now');

-- 3. the taxes beside the duty: each on its own value, in their order. Value for customs 1,000, duty 100, price 40,000.
select t.as_person('manager');
select t.refused('zone taxes', 'a tax without its kind', t.taxed('[{"base": "WITH_DUTY", "rate_pct": 1, "paper": "x"}]'), 'Tax 1: choose which');
select t.refused('zone taxes', 'a tax without the value it is worked out on', t.taxed('[{"tax_type": "VAT", "rate_pct": 1, "paper": "x"}]'), 'Tax 1: choose what');
select t.refused('zone taxes', 'a tax without a rate', t.taxed('[{"tax_type": "VAT", "base": "WITH_DUTY", "paper": "x"}]'), 'Tax 1: enter the rate');
select t.refused('zone taxes', 'a rate below 0', t.taxed(jsonb_build_array(t.tax('VAT', 'WITH_DUTY', -1))), 'not possible');
select t.refused('zone taxes', 'a rate without the paper that gives it', t.taxed('[{"tax_type": "VAT", "base": "WITH_DUTY", "rate_pct": 1}]'), 'enter the law or paper');
do $$ begin perform t.do(t.taxed(jsonb_build_array(t.tax('EXCISE', 'CUSTOMS_VALUE', 5), t.tax('SERVICE_FEE', 'WITH_DUTY', 1), t.tax('VAT', 'WITH_DUTY_AND_TAXES', 10), t.tax('OTHER', 'SELLING_PRICE', 0.5)))); end $$;
select t.ok('zone taxes', '5 % of 1,000, 1 % of 1,100, 10 % of 1,161, 0.5 % of 40,000', t.cert_taxes('CC-3') = '50/11/116.1/200', t.cert_taxes('CC-3'));
do $$ begin perform t.do(t.cert('CC-3', jsonb_build_object('id', t.cert_id('CC-3')))); end $$;
select t.ok('zone taxes', 'a page from before that sends no taxes changes none', t.cert_taxes('CC-3') = '50/11/116.1/200');
do $$ begin perform t.do(t.taxed(jsonb_build_array(t.tax('OTHER', 'SELLING_PRICE', 0.5), t.tax('VAT', 'WITH_DUTY_AND_TAXES', 10)), '{"selling_price": ""}')); end $$;
select t.ok('zone taxes', 'an unknown price leaves the tax unknown, and every tax that counts it', t.cert_taxes('CC-3') = '?/?', t.cert_taxes('CC-3'));
select t.as_person('approver');
select t.capped(false); -- a limit on the duty would need the price as well
select t.refused('zone taxes', 'and holds the approval up', t.cert_step('CC-3', 'APPROVE', '{"note": "x"}'), 'selling price first');
select t.capped(true);
select t.as_person('manager');
do $$ begin perform t.do(t.taxed(jsonb_build_array(t.tax('VAT', 'WITH_DUTY', 10)))); perform t.as_person('approver'); perform t.do(t.cert_step('CC-3', 'APPROVE', '{"note": "x"}')); end $$;
select t.ok('zone taxes', 'the approval keeps the tax', (select amount = 110 from cst.ez_certificate_tax where certificate_id = t.cert_id('CC-3')));
do $$ begin perform t.do(t.cert_step('CC-3', 'BACK', '{"note": "New rate"}')); end $$;
select t.ok('zone taxes', 'sent back, it is worked out again', (select amount is null from cst.ez_certificate_tax where certificate_id = t.cert_id('CC-3')) and t.cert_taxes('CC-3') = '110');
select t.as_person('manager');
do $$ begin perform t.do(t.taxed('[]')); end $$;
select t.ok('zone taxes', 'and can be taken off', t.cert_row('CC-3') -> 'taxes' = '[]');
select t.refused('zone taxes', 'the taxes are changed by the page only', 'insert into cst.ez_certificate_tax (place) values (1)', 'permission denied');
do $$ begin perform t.do(t.cert_step('CC-3', 'CANCEL', '{"note": "Only a trial"}')); end $$;

-- who may what
select t.as_person('purchaser');
select t.refused('no right', 'an internal user counts a period', t.count_sql(current_date - 30, 'FZ-1/1', 1), 'Only a manager');
select t.refused('no right', 'an internal user closes a period', t.close_sql(current_date - 30), 'Only a manager');
select t.refused('no right', 'an internal user opens a period', format('select public.fn_zone_period_reopen(%L, ''x'')', t.period('FREE_ZONE', current_date - 30)), 'Only a manager');
select t.refused('no right', 'an internal user saves a certificate', t.cert('CC-9'), 'Only a manager');
select t.refused('no right', 'an internal user releases a certificate', t.cert_step('CC-1', 'RELEASE', '{"reference": "x"}'), 'Only a manager');
select t.refused('zones', 'an internal user does not open the page', 'select public.fn_ez_home()', 'for the Logistics Manager');
select t.refused('zones', 'nor reads a period', format('select public.fn_zone_period_lines(%L)', t.period('FREE_ZONE', current_date - 30)), 'for the Logistics Manager');
select t.as_person('other_manager');
select t.ok('zones', 'another organization sees nothing of it', public.fn_zone_home() -> 'periods' = '[]' and public.fn_ez_home() -> 'certificates' = '[]' and public.fn_zone_home() -> 'lots' = '[]' and not exists (select 1 from cst.custody_count));
select t.refused('zones', 'nor opens its period', format('select public.fn_zone_period_lines(%L)', t.period('FREE_ZONE', current_date - 30)), 'Period not found');
select t.refused('zones', 'nor closes it', t.close_sql(current_date - 30), 'Period not found');
select t.refused('zones', 'nor moves its certificate on', t.cert_step('CC-1', 'CANCEL', '{"note": "x"}'), 'Certificate not found');
select t.as_person('manager');
