-- Customs finance (docs/adr/0111): estimate, broker, customs and payment side by side, payments with their receipts, the customs value of a line,
-- anti-dumping and safeguard duty, versions of the tariff and of a declaration, decisions about HS codes, costs of one declaration or invoice.
set client_min_messages = warning;
reset role;
select t.class(x, 'RAW') from unnest('{FI-TILE,FI-BOLT}'::text[]) x;
insert into md.hsc (row_key, hsc_code, tenant_id) select x, x, (select h.tenant_id from md.hsc h where h.row_key = '110100') from unnest('{690721,731815}'::text[]) x on conflict do nothing;
insert into md.cnt (tenant_id, row_key, cnt_code, cnt_name) select 'a1000000-0000-0000-0000-000000000001', 'CN', 'CN', 'China' where not exists (select 1 from md.cnt c where c.cnt_code = 'CN');
update goods_services.goods_services g set hs_code = case item_code when 'FI-TILE' then '690721' else '731815' end, base_uom = 'KG' where g.organization_uid = t.org('NILE') and g.item_code in ('FI-TILE', 'FI-BOLT');
create function t.fi(fn text, p jsonb) returns text language sql stable as $$ select format('select public.fn_finance_%s(%L)', fn, p) $$;
create function t.fi_id(k text) returns uuid language sql immutable as $$ select md5('finance ' || k)::uuid $$;
create function t.fi_line(item text, v numeric, more jsonb default '{}') returns jsonb language sql immutable as $$ select jsonb_build_object('item_code', item, 'hs_code', case item when 'FI-TILE' then '690721' else '731815' end, 'quantity', v / 10, 'uom', 'KG', 'customs_value', v, 'origin_country', 'CN') || more $$;
create function t.fi_decl(no text, lines jsonb, more jsonb default '{}') returns text language sql stable as $$ select t.dec(no, 'x', jsonb_build_object('lines', lines) || more) $$;
create function t.fi_file(no text) returns jsonb language sql stable as $$ select public.fn_finance_file(t.decl(no)) $$;
create function t.fi_home(no text) returns jsonb language sql stable as $$ select x from jsonb_array_elements(public.fn_finance_home() -> 'rows') x where x ->> 'no' = $1 $$;
create function t.fi_tax(no text, tax text, n int default 1) returns jsonb language sql stable as $$ select x from jsonb_array_elements(t.fi_file(no) -> 'lines' -> (n - 1) -> 'taxes') x where x ->> 'tax' = $2 $$;
/* tax → amount of one line, or several lines as rows */
create function t.fi_rows(no text, amounts jsonb, n int default 1) returns jsonb language sql stable as $$ select jsonb_agg(jsonb_build_object('line', t.dline(no, n), 'tax', e.key, 'amount', e.value)) from jsonb_each_text(amounts) e $$;
create function t.fi_fig(no text, stage text, rows jsonb, more jsonb default '{}') returns text language sql stable as $$ select t.fi('figures_save', jsonb_build_object('declaration', t.decl(no), 'stage', stage, 'on', public.fn_today(), 'reference', stage || ' 1', 'rows', rows) || more) $$;
create function t.fi_pay(no text, k text, rows jsonb, more jsonb default '{}') returns text language sql stable as $$ select t.fi('pay', jsonb_build_object('id', t.fi_id(k), 'declaration', t.decl(no), 'receipt', 'R-' || k, 'on', public.fn_today(), 'rows', rows) || more) $$;
create function t.fi_undo(k text, why text default 'Wrong receipt') returns text language sql stable as $$ select format('select public.fn_finance_pay_undo(%L, %L)', t.fi_id(k), why) $$;
create function t.fi_value(no text, k text, parts jsonb, more jsonb default '{}', n int default 1) returns text language sql stable as $$ select t.fi('value_save', jsonb_build_object('id', t.fi_id(k), 'line', t.dline(no, n), 'method', 1, 'parts', parts) || more) $$;
create function t.fi_hs(k text, more jsonb default '{}') returns text language sql stable as $$ select t.fi('hs_save', jsonb_build_object('id', t.fi_id(k), 'item', 'FI-TILE', 'hs', '690721', 'rule', 1, 'made_by', 'OWN', 'reason', 'Glazed tiles', 'evidence', 'Data sheet 7', 'on', public.fn_today()) || more) $$;
create function t.fi_hs_do(k text, what text, why text default '') returns text language sql stable as $$ select t.fi('hs_save', jsonb_build_object('id', t.fi_id(k), 'action', what, 'why', why)) $$;
create function t.fi_hs_got(k text) returns jsonb language sql stable as $$ select x from jsonb_array_elements(public.fn_finance_home() -> 'decisions') x where x ->> 'id' = t.fi_id(k)::text $$;
create function t.fi_rule(more jsonb default '{}') returns text language sql stable as $$ select t.fi('rule_save', jsonb_build_object('list', 'REMEDY', 'kind', 'ANTI_DUMPING', 'hs', '6907', 'origin', 'CN', 'rate', 20, 'goods', 'Ceramic tiles', 'decision', 'Decision 1', 'from', '2026-01-01') || more) $$;
create function t.fi_tariff(more jsonb default '{}') returns text language sql stable as $$ select t.fi('rule_save', jsonb_build_object('list', 'TARIFF', 'name', 'Tariff of the test', 'from', '2026-11-01') || more) $$;
/* what the cost of one kind is for each lot of a consignment */
create function t.fi_cost(k text, code text, of text, id uuid, amount numeric, more jsonb default '{}') returns text language sql stable as $$ select t.cost(k, code, amount, jsonb_build_object('of', of, 'of_id', id, 'stage', 'ACTUAL') || more) $$;
grant execute on all functions in schema t to public;

-- ---------- extra duty ----------
set session_replication_role = replica;
update public.users set portal_role = 'super_admin' where id = t.id('platform');
set session_replication_role = origin;
set role authenticated;
select t.as_person('manager');
select t.refused('no right', 'a manager changes the extra duties', t.fi_rule(), 'Only the Portal Super Admin');
select t.as_person('platform');
select t.refused('wrong input', 'an extra duty of 0 percent', t.fi_rule('{"rate": 0}'), 'above 0');
select t.refused('customs finance', 'nor without its first day', t.fi_rule('{"from": ""}'), 'first day');
select t.refused('customs finance', 'nor for a code nobody knows', t.fi_rule('{"hs": "99999"}'), 'not in the list');
select t.refused('customs finance', 'nor for a country nobody knows', t.fi_rule('{"origin": "XX"}'), 'Choose the country');
select t.refused('customs finance', 'nor without the number of its decision', t.fi_rule('{"decision": ""}'), 'number of the decision');
select t.refused('customs finance', 'nor with a last day before the first', t.fi_rule('{"to": "2025-01-01"}'), 'before the first day');
select t.refused('customs finance', 'nor of a kind nobody knows', t.fi_rule('{"kind": "OTHER"}'), 'Choose the tax');
reset role;
select t.breaks('save an extra duty', 'platform', t.fi_rule(), 'cst.trade_remedy', '{cst.trade_remedy}');
set role authenticated;
select t.as_person('platform');
select t.refused('again', 'the same extra duty twice', t.fi_rule(), 'stands in the list already|already');
do $$ begin perform t.do(t.fi_rule('{"kind": "SAFEGUARD", "hs": "7318", "origin": "", "rate": 10, "whole": "false", "goods": "Only bolts of steel", "decision": "Decision 2"}'));
  perform t.do(t.fi_rule('{"hs": "6907", "origin": "", "rate": 5, "goods": "All other tiles", "decision": "Decision 3"}')); end $$;
select t.ok('works', 'the list shows the extra duties', (select count(*) = 3 from jsonb_array_elements(public.fn_finance_rules() -> 'remedies') r where r ->> 'decision' like 'Decision %'));
-- versions of the tariff
select t.refused('customs finance', 'a version of the tariff has a name', t.fi_tariff('{"name": ""}'), 'Enter a name');
do $$ begin perform t.do(t.fi_tariff()); perform t.do(t.fi_tariff('{"name": "Next tariff", "from": "2099-01-01"}')); end $$;
select t.refused('customs finance', 'two versions do not begin on one day', t.fi_tariff('{"name": "Other"}'), 'begins on this day already');

-- ---------- the estimate ----------
select t.as_person('manager');
do $$ begin perform t.do(t.fi_decl('FI-1', jsonb_build_array(t.fi_line('FI-TILE', 1000), t.fi_line('FI-BOLT', 500)))); end $$;
do $$ begin perform cst.fn_estimate_taxes(t.decl('FI-1')); end $$;
select t.ok('customs finance', 'the rule for the country of origin counts before the one for all', t.fi_tax('FI-1', 'ANTI_DUMPING') @> '{"estimate": 10000, "rate": 20}', t.fi_tax('FI-1', 'ANTI_DUMPING')::text);
select t.ok('customs finance', 'VAT counts on the value, the duty and the extra duty', (t.fi_tax('FI-1', 'VAT') ->> 'estimate')::numeric = round((50000 + (t.fi_tax('FI-1', 'DUTY') ->> 'estimate')::numeric + 10000) * 0.14, 2), t.fi_file('FI-1') ->> 'lines');
select t.ok('customs finance', 'a duty on some goods only is said and not counted', t.fi_tax('FI-1', 'SAFEGUARD', 2) is null and t.fi_file('FI-1') #> '{lines,1,remedies,0}' @> '{"kind": "SAFEGUARD", "whole": false}', t.fi_file('FI-1') ->> 'lines');
select t.ok('customs finance', 'the declaration shows the version of the tariff of its day', t.fi_file('FI-1') ->> 'tariff' = 'Tariff of the test', t.fi_file('FI-1') ->> 'tariff');

-- ---------- the figures of the broker and of customs ----------
select t.refused('customs finance', 'figures of nobody', t.fi_fig('FI-1', 'NOBODY', '[]'), 'broker or customs');
select t.refused('customs finance', 'figures without their paper', t.fi_fig('FI-1', 'BROKER', t.fi_rows('FI-1', '{"DUTY": 1}'), '{"reference": " "}'), 'number of the paper');
select t.refused('customs finance', 'figures of tomorrow', t.fi_fig('FI-1', 'BROKER', t.fi_rows('FI-1', '{"DUTY": 1}'), jsonb_build_object('on', public.fn_today() + 1)), 'in the future');
select t.refused('wrong input', 'an assessment below 0', t.fi_fig('FI-1', 'CUSTOMS', t.fi_rows('FI-1', '{"DUTY": -1}')), 'below 0');
select t.refused('customs finance', 'a tax nobody knows', t.fi_fig('FI-1', 'CUSTOMS', t.fi_rows('FI-1', '{"TOLL": 1}')), 'Choose the tax');
select t.refused('customs finance', 'a line of another declaration', t.fi_fig('FI-1', 'CUSTOMS', t.fi_rows('L-1', '{"DUTY": 1}')), 'Declaration not found');
select t.as_person('w_auditor');
select t.refused('no right', 'an auditor enters the figures of customs', t.fi_fig('FI-1', 'CUSTOMS', t.fi_rows('FI-1', '{"DUTY": 1}')), 'see this, not change it');
select t.ok('customs finance', 'but the auditor sees them', (public.fn_finance_home() ->> 'may')::boolean is false and t.fi_home('FI-1') is not null);
select t.as_person('other_manager');
select t.refused('customs finance', 'another organization opens the file', format('select public.fn_finance_file(%L)', t.decl('FI-1')), 'not found|switched off');
select t.as_person('manager');
do $$ begin perform t.do(t.fi_fig('FI-1', 'BROKER', t.fi_rows('FI-1', '{"DUTY": 4900, "VAT": 9000}'))); end $$;
select t.ok('customs finance', 'the figure of the broker stands beside the estimate and changes nothing of it', t.fi_tax('FI-1', 'DUTY') ->> 'broker' = '4900.00' and t.fi_tax('FI-1', 'DUTY') ->> 'customs' is null and (t.fi_tax('FI-1', 'DUTY') ->> 'estimate')::numeric is not null, t.fi_tax('FI-1', 'DUTY')::text);
reset role;
select t.breaks('enter the figures of customs', 'manager', t.fi_fig('FI-1', 'CUSTOMS', t.fi_rows('FI-1', '{"DUTY": 5001.11, "VAT": 9100.10, "ANTI_DUMPING": 10000, "SERVICE_FEE": 250}')), 'cst.declaration_tax', '{cst.tax_figure,cst.declaration_tax}');
set role authenticated;
select t.as_person('manager');
select t.ok('works', 'the assessment is kept to the cent and the estimate stays', t.fi_tax('FI-1', 'DUTY') ->> 'customs' = '5001.11' and t.fi_tax('FI-1', 'DUTY') ->> 'estimate' is not null and t.fi_tax('FI-1', 'DUTY') ->> 'broker' = '4900.00', t.fi_tax('FI-1', 'DUTY')::text);
select t.ok('customs finance', 'a tax that only customs names has no estimate', t.fi_tax('FI-1', 'SERVICE_FEE') ->> 'estimate' is null and t.fi_tax('FI-1', 'SERVICE_FEE') ->> 'customs' = '250.00', t.fi_tax('FI-1', 'SERVICE_FEE')::text);
select t.ok('customs finance', 'a declaration that customs has is listed before anybody entered a tax', t.fi_home('A-10') is not null or exists (select 1 from jsonb_array_elements(public.fn_finance_home() -> 'rows') x where x -> 'estimate' = 'null' and x -> 'customs' = 'null' and not (x ->> 'assessed')::boolean));
select t.ok('customs finance', 'the declaration is assessed only in part', not (t.fi_home('FI-1') ->> 'assessed')::boolean, t.fi_home('FI-1')::text);
select t.ok('again', 'the same assessment twice changes nothing', t.do(t.fi_fig('FI-1', 'CUSTOMS', t.fi_rows('FI-1', '{"DUTY": 5001.11, "VAT": 9100.10, "ANTI_DUMPING": 10000, "SERVICE_FEE": 250}'))) = '0');
do $$ begin perform cst.fn_estimate_taxes(t.decl('FI-1')); end $$;
select t.ok('customs finance', 'a new estimate leaves what customs assessed', t.fi_tax('FI-1', 'DUTY') ->> 'customs' = '5001.11');
do $$ begin perform t.do(t.fi_fig('FI-1', 'CUSTOMS', t.fi_rows('FI-1', '{"SERVICE_FEE": "", "VAT": 9100}'))); end $$;
select t.ok('customs finance', 'an assessment taken out again goes, a changed one replaces the earlier', t.fi_tax('FI-1', 'SERVICE_FEE') is null and t.fi_tax('FI-1', 'VAT') ->> 'customs' = '9100.00', t.fi_file('FI-1') ->> 'lines');
do $$ begin perform t.do(t.fi_fig('FI-1', 'CUSTOMS', t.fi_rows('FI-1', '{"ANTI_DUMPING": ""}'))); end $$;
select t.ok('customs finance', 'the estimate comes back where customs assessed nothing', t.fi_tax('FI-1', 'ANTI_DUMPING') @> '{"estimate": 10000}' and t.fi_tax('FI-1', 'ANTI_DUMPING') ->> 'customs' is null, t.fi_tax('FI-1', 'ANTI_DUMPING')::text);
do $$ begin perform t.do(t.fi_decl('FI-0', jsonb_build_array(t.fi_line('FI-TILE', 100)), '{"status": "DRAFT", "lodged_at": null}')); end $$;
select t.refused('customs finance', 'customs assesses no draft', t.fi_fig('FI-0', 'CUSTOMS', t.fi_rows('FI-0', '{"DUTY": 1}')), 'after it was submitted');

-- ---------- payments ----------
select t.refused('wrong input', 'a payment of nothing', t.fi_pay('FI-1', 'P0', '[]'), 'Enter what was paid');
select t.refused('customs finance', 'a payment without its receipt', t.fi_pay('FI-1', 'P0', t.fi_rows('FI-1', '{"DUTY": 1}'), '{"receipt": ""}'), 'customs receipt');
select t.refused('customs finance', 'a payment of tomorrow', t.fi_pay('FI-1', 'P0', t.fi_rows('FI-1', '{"DUTY": 1}'), jsonb_build_object('on', public.fn_today() + 1)), 'in the future');
select t.refused('customs finance', 'a payment of a draft', t.fi_pay('FI-0', 'P0', t.fi_rows('FI-0', '{"DUTY": 1}')), 'after the declaration is lodged');
select t.as_person('w_auditor');
select t.refused('no right', 'an auditor enters a payment to customs', t.fi_pay('FI-1', 'P0', t.fi_rows('FI-1', '{"DUTY": 1}')), 'see this, not change it');
reset role;
select t.breaks('enter a payment to customs', 'manager', t.fi_pay('FI-1', 'P1', t.fi_rows('FI-1', '{"DUTY": 3000, "VAT": 9100}')), 'cst.declaration_tax', '{cst.tax_payment,cst.tax_payment_line,cst.declaration_tax}');
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(t.fi_pay('FI-1', 'P2', t.fi_rows('FI-1', '{"DUTY": 2001.11}'))); perform t.do(t.fi_pay('FI-1', 'P2', t.fi_rows('FI-1', '{"DUTY": 2001.11}'))); end $$;
select t.ok('works', 'two receipts make one paid amount', t.fi_tax('FI-1', 'DUTY') ->> 'paid' = '5001.11' and jsonb_array_length(t.fi_file('FI-1') -> 'payments') = 2 and t.fi_file('FI-1') ->> 'status' = 'PAID', t.fi_file('FI-1') ->> 'payments');
select t.ok('customs finance', 'the register shows estimate, customs, paid and the variance of what is known', (select (h ->> 'paid')::numeric = 14101.11 and (h ->> 'variance')::numeric = 14101.11 - (t.fi_tax('FI-1', 'DUTY') ->> 'estimate')::numeric - (t.fi_tax('FI-1', 'VAT') ->> 'estimate')::numeric from t.fi_home('FI-1') h), t.fi_home('FI-1')::text);
select t.refused('again', 'the same receipt entered twice', t.fi_pay('FI-1', 'P3', t.fi_rows('FI-1', '{"DUTY": 1}'), '{"receipt": "r-p1"}'), 'entered already');
select t.refused('customs finance', 'PAID DUTY does not write over several payments', t.rpc('fn_rcv_payment_save', jsonb_build_object('declaration_id', t.decl('FI-1'), 'payment_ref', 'X', 'paid_on', current_date, 'lines', jsonb_build_array(jsonb_build_object('line_id', t.dline('FI-1'), 'tax_type', 'DUTY', 'amount', 1)))), 'several payments');
select t.refused('wrong input', 'a payment taken back without a reason', t.fi_undo('P2', ' '), 'Enter the reason');
select t.as_person('w_auditor');
select t.refused('no right', 'an auditor takes a payment to customs back', t.fi_undo('P2'), 'see this, not change it');
reset role;
select t.breaks('take a payment to customs back', 'manager', t.fi_undo('P2'), 'cst.tax_payment', '{cst.tax_payment,cst.declaration_tax}');
set role authenticated;
select t.as_person('manager');
select t.ok('works', 'a payment taken back counts no more and stays in the list with its reason', t.fi_tax('FI-1', 'DUTY') ->> 'paid' = '3000.00' and t.fi_file('FI-1') -> 'payments' @> '[{"undone_why": "Wrong receipt"}]', t.fi_file('FI-1') ->> 'payments');
select t.refused('again', 'a payment to customs taken back twice', t.fi_undo('P2'), 'taken back already');
do $$ begin perform t.do(t.fi_undo('P1')); end $$;
select t.ok('customs finance', 'without any payment the declaration is assessed again', t.fi_file('FI-1') ->> 'status' = 'ASSESSED' and t.fi_tax('FI-1', 'DUTY') ->> 'paid' is null, t.fi_file('FI-1') ->> 'status');
-- an amount from before there was one record for each payment
do $$ begin perform t.do(t.fi_decl('FI-2', jsonb_build_array(t.fi_line('FI-BOLT', 1000)))); end $$;
reset role;
set session_replication_role = replica;
update cst.declaration_tax x set paid_amount = 700 where x.line_id = t.dline('FI-2') and x.tax_type = 'VAT';
insert into cst.declaration_tax (line_id, tenant_id, tax_type, amount, paid_amount, is_estimate) select t.dline('FI-2'), t.id('NILE'), 'VAT', 14, 700, false where not exists (select 1 from cst.declaration_tax x where x.line_id = t.dline('FI-2') and x.tax_type = 'VAT');
update cst.declaration set paid_at = current_date - 3, payment_ref = 'OLD-1', tax_currency = 'EGP' where id = t.decl('FI-2');
set session_replication_role = origin;
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(t.fi_pay('FI-2', 'P4', t.fi_rows('FI-2', '{"VAT": 50}'))); end $$;
select t.ok('customs finance', 'an earlier payment becomes a receipt of its own and nothing of it is lost', t.fi_tax('FI-2', 'VAT') ->> 'paid' = '750.00' and t.fi_file('FI-2') -> 'payments' @> '[{"receipt": "OLD-1"}]', t.fi_file('FI-2') ->> 'payments');
-- suspended duty is never paid
do $$ begin perform t.do(t.fi_decl('FI-T', jsonb_build_array(t.fi_line('FI-TILE', 100)), '{"regime": "TRANSIT"}')); end $$;
select t.refused('customs finance', 'suspended duty is not paid', t.fi_pay('FI-T', 'P5', t.fi_rows('FI-T', '{"DUTY": 1}')), 'suspended');

-- ---------- the customs value of a line ----------
select t.refused('wrong input', 'a customs value without a price', t.fi_value('FI-1', 'V1', '[]'), 'price of the goods');
select t.refused('customs finance', 'an addition without its paper', t.fi_value('FI-1', 'V1', '[{"kind": "PRICE", "amount": 900}, {"kind": "FREIGHT", "amount": 50}]'), 'needs its paper');
select t.refused('customs finance', 'a later method without the reason', t.fi_value('FI-1', 'V1', '[{"kind": "PRICE", "amount": 900}]', '{"method": 3}'), 'do not apply');
select t.refused('customs finance', 'a method nobody knows', t.fi_value('FI-1', 'V1', '[{"kind": "PRICE", "amount": 900}]', '{"method": 7}'), 'Choose the method');
select t.refused('customs finance', 'more taken off than the value', t.fi_value('FI-1', 'V1', '[{"kind": "PRICE", "amount": 9}, {"kind": "DISCOUNT", "amount": 50, "paper": "C-1"}]'), 'more than the value');
select t.as_person('w_auditor');
select t.refused('no right', 'an auditor builds the customs value of a line', t.fi_value('FI-1', 'V1', '[{"kind": "PRICE", "amount": 900}]'), 'see this, not change it');
reset role;
select t.breaks('build the customs value of a line', 'manager', t.fi_value('FI-1', 'V1', '[{"kind": "PRICE", "amount": 900}, {"kind": "FREIGHT", "amount": 150, "paper": "B/L 1"}, {"kind": "DISCOUNT", "amount": 50, "paper": "C-1"}]'), 'cst.line_value_part', '{cst.line_value,cst.line_value_part}');
set role authenticated;
select t.as_person('manager');
select t.ok('works', 'price, additions and deductions make the customs value', t.fi_file('FI-1') #> '{values,0}' @> '{"total": 1000, "declared": 1000, "method": 1}', t.fi_file('FI-1') ->> 'values');
select t.refused('again', 'a second customs value of one line', t.fi_value('FI-1', 'V2', '[{"kind": "PRICE", "amount": 900}]'), 'its valuation already');
select t.refused('customs finance', 'a value at customs changes only with a correction', t.fi_value('FI-1', 'V1', '[{"kind": "PRICE", "amount": 800}]', '{"use": "true"}'), 'correction that customs accepted');
do $$ begin perform t.do(t.fi_value('FI-0', 'V3', '[{"kind": "PRICE", "amount": 300}]', '{"use": "true", "method": 2, "method_why": "No sale"}')); end $$;
select t.ok('customs finance', 'a draft takes the value over, and its estimate follows', t.fi_file('FI-0') #>> '{lines,0,value}' = '300.00' and t.fi_tax('FI-0', 'ANTI_DUMPING') @> '{"estimate": 3000}', t.fi_file('FI-0') ->> 'lines');
select t.refused('customs finance', 'a value removed without a reason', t.fi_value('FI-0', 'V3', '[]', '{"remove": "true"}'), 'Enter the reason');
do $$ begin perform t.do(t.fi_value('FI-0', 'V3', '[]', '{"remove": "true", "why": "Wrong line"}')); end $$;
select t.ok('customs finance', 'a value that was removed is gone from the page', t.fi_file('FI-0') -> 'values' = '[]');

-- ---------- versions of a declaration ----------
select t.ok('customs finance', 'the declaration as it was submitted is version 1', jsonb_array_length(t.fi_file('FI-1') -> 'versions') = 1 and t.fi_file('FI-1') #>> '{versions,0,said,lines,0,hs}' = '690721' and t.fi_file('FI-0') -> 'versions' = '[]', t.fi_file('FI-1') ->> 'versions');
do $$ begin perform t.do(t.fix('FI-2', 'CHANGE')); end $$;
select t.as_person('approver');
do $$ begin perform t.do(t.fix_say('FI-2', true)); end $$;
select t.as_person('manager');
do $$ begin perform t.do(t.k_again('FI-2', jsonb_build_object('lines', jsonb_set(public.fn_cst_declaration_get(t.decl('FI-2')) -> 'lines', '{0,customs_value}', '900')))); end $$;
select t.ok('customs finance', 'a correction of customs makes version 2, with its paper', t.fi_file('FI-2') #>> '{versions,1,said,lines,0,value}' = '900' and t.fi_file('FI-2') #>> '{versions,0,said,lines,0,value}' = '1000' and t.fi_file('FI-2') #>> '{versions,1,paper}' = 'CUS-1', t.fi_file('FI-2') ->> 'versions');

-- ---------- decisions about HS codes ----------
select t.refused('wrong input', 'a decision about an HS code without evidence', t.fi_hs('H1', '{"evidence": ""}'), 'Enter the evidence');
select t.refused('customs finance', 'a decision for goods nobody knows', t.fi_hs('H1', '{"item": "NOTHING"}'), 'Choose the goods');
select t.refused('customs finance', 'a decision for a code nobody knows', t.fi_hs('H1', '{"hs": "999999"}'), 'not in the list');
select t.refused('customs finance', 'a decision without its general rule', t.fi_hs('H1', '{"rule": 9}'), 'general rule');
select t.refused('customs finance', 'a decision of nobody', t.fi_hs('H1', '{"made_by": "X"}'), 'who decided');
select t.refused('customs finance', 'a decision that ends before it begins', t.fi_hs('H1', '{"until": "2020-01-01"}'), 'before the first day');
select t.as_person('w_auditor');
select t.refused('no right', 'an auditor decides about an HS code', t.fi_hs('H1'), 'see this, not change it');
reset role;
select t.breaks('decide about an HS code', 'manager', t.fi_hs('H1'), 'cst.hs_decision', '{cst.hs_decision}');
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(t.fi_hs('H1', '{"reason": "Glazed tiles of clay"}')); end $$;
select t.ok('works', 'a decision waits for approval with its reason', t.fi_hs_got('H1') @> '{"state": "DRAFT", "reason": "Glazed tiles of clay"}', t.fi_hs_got('H1')::text);
select t.ok('again', 'the same decision about an HS code saved twice is one', (select count(*) = 1 from jsonb_array_elements(public.fn_finance_home() -> 'decisions') x where x ->> 'item' = 'FI-TILE'));
select t.refused('wrong input', 'an unknown decision is approved', t.fi_hs_do('H9', 'APPROVE'), 'not found');
select t.as_person('w_auditor');
select t.refused('no right', 'an auditor approves a decision about an HS code', t.fi_hs_do('H1', 'APPROVE'), 'see this, not change it');
reset role;
select t.breaks('approve a decision about an HS code', 'manager', t.fi_hs_do('H1', 'APPROVE'), 'cst.hs_decision', '{cst.hs_decision}');
set role authenticated;
select t.as_person('manager');
select t.ok('again', 'an approved decision approved again stays approved', t.do(t.fi_hs_do('H1', 'APPROVE')) is not null and t.fi_hs_got('H1') ->> 'state' = 'APPROVED');
select t.refused('customs finance', 'an approved decision is not written over', t.fi_hs('H1', '{"hs": "731815"}'), 'stays as it is');
do $$ begin perform t.do(t.fi_hs('H2', '{"hs": "731815", "made_by": "RULING"}')); perform t.do(t.fi_hs_do('H2', 'APPROVE')); end $$;
select t.ok('works', 'the newer approved decision takes the place of the earlier', t.fi_hs_got('H1') ->> 'state' = 'ENDED' and t.fi_hs_got('H2') ->> 'state' = 'APPROVED');
select t.ok('customs finance', 'the page says which drafts and profiles have another code', t.fi_hs_got('H2') -> 'other' @> '["690721"]', t.fi_hs_got('H2')::text);
select t.refused('customs finance', 'a decision ends with a reason', t.fi_hs_do('H2', 'END'), 'Enter the reason');
do $$ begin perform t.do(t.fi_hs_do('H2', 'END', 'Goods changed')); end $$;
select t.ok('customs finance', 'an ended decision keeps its reason', t.fi_hs_got('H2') ->> 'ended_why' = 'Goods changed');

-- ---------- costs of one declaration or one invoice ----------
do $$ begin
  perform t.do(t.invoice_sql('FI-INV', jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('item_code', 'C-MAT', 'description', 'Material', 'quantity', 10, 'uom', 'KG', 'unit_price', 30)))));
  perform t.import('FI-L', 10, 600, (select jsonb_build_object('lines', jsonb_agg(jsonb_build_object('item_code', 'C-MAT', 'hs_code', '110100', 'quantity', 10, 'uom', 'KG', 'customs_value', v, 'origin_country', 'EG')
    || case v when 300 then jsonb_build_object('invoice_links', jsonb_build_array(jsonb_build_object('invoice_line_id', (select y.id from ops.commercial_invoice_line y join ops.commercial_invoice i on i.id = y.invoice_id where i.invoice_no = 'FI-INV'), 'quantity', 10, 'value', 300))) else '{}' end order by v desc)) from unnest(array[600, 300, 100]) v));
  perform t.do(t.receive_no('FI-L')); end $$;
select t.ok('customs finance', 'the consignment names its declaration and its invoice', public.fn_lcm_file('FI-L') -> 'parts' @> '[{"of": "DECLARATION", "no": "FI-L"}, {"of": "INVOICE", "no": "FI-INV"}]', public.fn_lcm_file('FI-L') ->> 'parts');
do $$ begin perform t.do(t.fi_cost('FI-L', 'PORT', 'INVOICE', (select (x ->> 'id')::uuid from jsonb_array_elements(public.fn_lcm_file('FI-L') -> 'parts') x where x ->> 'of' = 'INVOICE'), 90)); perform t.do(t.fi_cost('FI-L', 'FREIGHT', 'DECLARATION', t.decl('FI-L'), 1000)); end $$;
select t.ok('customs finance', 'a cost of one invoice goes to its goods only, a cost of a declaration to all of its goods by value', t.part('FI-L', 'PORT') ~ '90' and t.part('FI-L', 'FREIGHT') = '600.00 300.00 100.00', coalesce(t.part('FI-L', 'PORT'), '') || ' / ' || t.part('FI-L', 'FREIGHT'));
select t.refused('customs finance', 'a cost of a declaration without goods here', t.fi_cost('FI-L', 'PORT', 'DECLARATION', t.decl('FI-1'), 90), 'No received goods');
select t.refused('customs finance', 'a cost is divided in one way', t.fi_cost('FI-L', 'PORT', 'DECLARATION', t.decl('FI-L'), 90, '{"also": ["L-1"]}'), 'one way');

-- the usual kinds of cost
select t.as_person('w_auditor');
select t.refused('no right', 'an auditor adds the usual kinds of cost', 'select public.fn_finance_usual_kinds()', 'see this, not change it|approve');
reset role;
delete from goods_services.charge_type c where c.organization_uid = t.org('NILE') and c.charge_code in ('PENALTIES', 'GUARANTEE_FEE') and not exists (select 1 from goods_services.landed_charge x where x.organization_uid = c.organization_uid and x.charge_code = c.charge_code);
select t.breaks('add the usual kinds of cost', 'manager', 'select public.fn_finance_usual_kinds()', 'goods_services.charge_type', '{goods_services.charge_type}');
set role authenticated;
select t.as_person('manager');
select t.ok('works', 'the usual kinds of cost stand in the list', exists (select 1 from goods_services.charge_type c where c.organization_uid = t.org('NILE') and c.charge_code = 'PENALTIES' and c.treatment = 'EXPENSE'));
select t.ok('again', 'the usual kinds of cost added twice stay as they are', public.fn_finance_usual_kinds() = 0);

-- what the concurrent checks need
do $$ begin perform t.do(t.fi_decl('FI-R', jsonb_build_array(t.fi_line('FI-TILE', 200)))); perform t.do(t.fi_pay('FI-R', 'R0', t.fi_rows('FI-R', '{"DUTY": 10}'))); perform t.do(t.fi_hs('HR', '{"item": "FI-BOLT", "hs": "731815"}')); end $$;
select t.as_person('other_manager');
select t.ok('customs finance', 'another organization sees nothing of it', coalesce(public.fn_finance_home() -> 'rows', '[]') = '[]' or not public.fn_finance_home() -> 'rows' @> '[{"no": "FI-1"}]');
reset role;
set session_replication_role = replica;
update public.users set portal_role = 'portal_admin' where id = t.id('platform');
set session_replication_role = origin;
