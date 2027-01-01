-- Compliance and finance modules in an organization without the module Customs (docs/adr/0127).
set client_min_messages = warning;
reset role;
create table t.wc_was as select module_code, enabled from public.organization_module_settings where organization_id = t.id('NILE');
-- what the reader gets: nothing when the page opens, else the refusal
create function t.wc_says(sql text) returns text language plpgsql as $$ begin execute sql; return null; exception when others then return sqlerrm; end $$;
create function t.wc_all(fns text[]) returns text language sql as $$ select string_agg(f || ': ' || t.wc_says('select public.' || f), ' / ') from unnest(fns) f where t.wc_says('select public.' || f) is not null $$;
create function t.wc_line(k text, n int default 1) returns uuid language sql stable security definer as $$ select id from ops.shipment_line where shipment_id = t.id(k) order by quantity desc offset n - 1 limit 1 $$;
create function t.wc_export(k text, no text, value text, more jsonb default '{}') returns text language sql stable as $$
  select format('select public.fn_export_record_save(%L, %L)', t.id(k), jsonb_build_object('no', no, 'currency', 'EGP', 'lines', jsonb_build_object(t.wc_line(k), jsonb_build_object('hs', '520811', 'value', value))) || more) $$;
create function t.wc_row(no text) returns cst.declaration language sql stable security definer as $$ select d from cst.declaration d where d.declaration_no = no $$;
create function t.wc_fou(k text, ucr text, line int default 1) returns void language plpgsql security definer as $$ begin
  perform t.ship_of(k, 'FOU', 'OFCL');
  set local session_replication_role = replica; -- the order is an old one
  insert into ops.shipment_line (shipment_id, tenant_id, so_line_id, quantity, uom) select t.id(k), t.id('NILE'), l.id, 40, l.uom from public.sales_order_lines l join public.sales_orders o on o.id = l.order_id where o.tenant_id = t.id('NILE') and o.order_no = 'K-SO' and l.line_no = line;
  set local session_replication_role = origin;
  if ucr is not null then insert into ops.shipment_reference (shipment_id, tenant_id, ref_type, ref_value, source) values (t.id(k), t.id('NILE'), 'UCR', ucr, 'MANUAL') on conflict (shipment_id, ref_type) do update set ref_value = excluded.ref_value; end if;
  insert into ops.milestone (shipment_id, tenant_id, event_code, actual_at, source) values (t.id(k), t.id('NILE'), 'DEPARTURE', now() - interval '3 days', 'USER') on conflict (shipment_id, event_code) do update set actual_at = excluded.actual_at; end $$;
create function t.wc_out(k text) returns jsonb language sql stable as $$ select t.next(k) #> '{release,export}' $$;
grant execute on all functions in schema t to public;
set session_replication_role = replica;
insert into public.sales_order_lines (id, tenant_id, order_id, line_no, item_code, description_en, qty, unit_price, uom, line_key) select t.tg_id('wc line'), o.tenant_id, l.order_id, 99, 'C-OUT', 'Goods with a recipe', 1000, 2, l.uom, 'wc' from public.sales_order_lines l join public.sales_orders o on o.id = l.order_id where o.tenant_id = t.id('NILE') and o.order_no = 'K-SO' and l.line_no = 1;
set session_replication_role = origin;
select t.tg_customs(false);
select t.wc_fou('WC-X1', '7777777777777777101'), t.wc_fou('WC-X2', null, 99);

-- ---------- pages ----------
set role authenticated;
select t.as_person('manager');
select t.ok('without customs', 'the modules stay on', (select bool_and(t.flow_on(public.fn_modules_get(), c)) from unnest('{IDA,ICA,QIZ,COO,LCM,EDF}'::text[]) c) and not t.flow_on(public.fn_modules_get(), 'CST'));
select t.ok('without customs', 'every page of the six opens', t.wc_all('{fn_ida_home(),fn_ica_home(),fn_qiz_home(),fn_coo_home(),fn_coo_rules(),fn_lcm_home(),fn_rcv_home(),fn_edf_forecast(),fn_exc_home(),fn_cmp_home(null),fn_jobs_home(),fn_fyr_home(),fn_bills(),fn_books_home(),fn_lca_home()}') is null,
  t.wc_all('{fn_ida_home(),fn_ica_home(),fn_qiz_home(),fn_coo_home(),fn_coo_rules(),fn_lcm_home(),fn_rcv_home(),fn_edf_forecast(),fn_exc_home(),fn_cmp_home(null),fn_jobs_home(),fn_fyr_home(),fn_bills(),fn_books_home(),fn_lca_home()}'));
select t.ok('without customs', 'the report of the landed cost too', public.fn_lcm_report((public.fn_today() - 300)::date, public.fn_today()::date) is not null);
select t.refused('without customs', 'the page of Customs ' || split_part(f, '(', 1), 'select public.' || f, 'switched off') from unnest('{fn_stl_home(),fn_tad_home()}'::text[]) f;
select t.ok('without customs', 'nor does a declaration start there', t.wc_says(format('select public.fn_cst_declaration_save(%L)', jsonb_build_object('shipment_id', t.id('WC-X1'), 'direction', 'EXPORT'))) is not null);

-- ---------- the released export declaration ----------
select t.refused('export record', 'before the release', t.wc_export('WC-X1', 'WC-46-1', '4000'), 'Enter the release by customs first');
do $$ begin perform t.do(t.release('WC-X1', jsonb_build_object('at', now() - interval '2 days', 'reference', 'BR-X1'))); perform t.do(t.release('WC-X2', jsonb_build_object('at', now() - interval '2 days', 'reference', 'BR-X2'))); end $$;
select t.ok('export record', 'the release asks for it, with what the order says', t.wc_out('WC-X1') @> '{"saved": false, "no": null, "currency": "EGP", "base": "EGP", "ucrd": true}' and jsonb_array_length(t.wc_out('WC-X1') -> 'lines') = 1 and t.wc_out('WC-X1') #> '{lines,0}' @> '{"code": "T-FG", "qty": 40, "value": 80}', t.wc_out('WC-X1')::text);
select t.refused('export record', 'without a number', t.wc_export('WC-X1', ' ', '4000'), 'number of the export declaration');
select t.refused('export record', 'without a UCRD number', t.wc_export('WC-X2', 'WC-46-2', '4000'), 'UCRD');
select t.refused('export record', 'in no currency', t.wc_export('WC-X1', 'WC-46-1', '4000', '{"currency": "XQX"}'), 'Enter a currency');
select t.refused('export record', 'a rate below zero', t.wc_export('WC-X1', 'WC-46-1', '4000', '{"currency": "USD", "rate": "-3"}'), 'exchange rate');
select t.refused('export record', 'a rate in words', t.wc_export('WC-X1', 'WC-46-1', '4000', '{"currency": "USD", "rate": "fifty"}'), 'exchange rate');
select t.refused('export record', 'no value', t.wc_export('WC-X1', 'WC-46-1', ''), 'value of the goods');
select t.refused('export record', 'a value below zero', t.wc_export('WC-X1', 'WC-46-1', '-1'), 'above 0');
select t.refused('export record', 'an HS code that is not in the list', t.wc_export('WC-X1', 'WC-46-1', '4000', jsonb_build_object('lines', jsonb_build_object(t.wc_line('WC-X1'), '{"hs": "0000", "value": "4000"}'::jsonb))), 'HS code');
select t.as_person('other_manager');
select t.refused('export record', 'of another organization', t.wc_export('WC-X1', 'WC-46-1', '4000'), 'not found');
select t.as_person('manager');
do $$ begin perform t.do(t.wc_export('WC-X1', 'WC-46-1', '4000')); perform t.do(t.wc_export('WC-X1', 'WC-46-1', '4000')); end $$;
select t.ok('export record', 'saved twice it is there once, released on the day of the release', (select count(*) = 1 from cst.declaration where shipment_id = t.id('WC-X1')) and (t.wc_row('WC-46-1')).status = 'RELEASED' and (t.wc_row('WC-46-1')).typed and (t.wc_row('WC-46-1')).ucr_no = '7777777777777777101'
  and t.wc_out('WC-X1') @> '{"saved": true, "no": "WC-46-1", "rate": 1}' and (t.wc_out('WC-X1') #>> '{lines,0,value}')::numeric = 4000, t.wc_out('WC-X1')::text);
select t.ok('export record', 'the shipment still says that the broker released it', t.next('WC-X1') @> '{"state": "DONE", "on": false, "declarations": [], "release": {"reference": "BR-X1"}}', t.next('WC-X1')::text);
do $$ begin perform t.do(t.release('WC-X1', jsonb_build_object('at', now() - interval '1 day', 'reference', 'BR-X1'))); end $$;
select t.ok('export record', 'a corrected release corrects its day', (t.wc_row('WC-46-1')).released_at::date = (now() - interval '1 day')::date, (t.wc_row('WC-46-1')).released_at::text);
reset role;
insert into ops.shipment_reference (shipment_id, tenant_id, ref_type, ref_value, source) values (t.id('WC-X2'), t.id('NILE'), 'UCR', '7777777777777777102', 'MANUAL') on conflict (shipment_id, ref_type) do update set ref_value = excluded.ref_value;
set role authenticated;
select t.as_person('manager');
select t.refused('export record', 'the number of another shipment', t.wc_export('WC-X2', 'WC-46-1', '500'), 'another shipment');
do $$ begin perform t.do(t.wc_export('WC-X2', 'WC-46-2', '100', '{"currency": "USD", "rate": "48.5"}')); end $$;
select t.ok('export record', 'in another currency with its rate', (t.wc_row('WC-46-2')).fx_rate = 48.5 and (t.wc_row('WC-46-2')).currency = 'USD');
select t.ok('export record', 'nobody writes one past the form', t.wc_says(format('insert into cst.declaration (tenant_id, direction, regime, status, typed) values (%L, ''EXPORT'', ''EXPORT'', ''RELEASED'', true)', t.id('NILE'))) is not null
  and t.wc_says(format('update cst.declaration set typed = false where id = %L', (t.wc_row('WC-46-1')).id)) is not null or (t.wc_row('WC-46-1')).typed);

-- ---------- EDF ----------
select t.ok('export support', 'the exports can be claimed', t.home('on') @> '{"CST": false, "EDF": true}' and public.fn_rcv_lines('EDF')::text like '%WC-46-1%', public.fn_rcv_lines('EDF')::text);
do $$ begin perform t.do(t.edf('WC-C1', 'WC-46-1', 4000, 5)); end $$;
select t.ok('export support', 'the claim counts the rate on the value', (t.claim('WC-C1') ->> 'claimed')::numeric = 200, t.claim('WC-C1')::text);
select t.refused('export support', 'the value of goods in a claim stays', t.wc_export('WC-X1', 'WC-46-1', '0'), 'value of the goods|in a claim');
select t.refused('export support', 'duty back needs Customs', t.drw('WC-C2', 'O-X1', 10), 'switched off|Customs');
do $$ begin perform t.do(t.money_in('WC-46-1', 1500)); end $$;
select t.ok('export support', 'the money of the export comes in', t.receipt('WC-46-1') is not null and public.fn_edf_forecast()::text like '%WC-46-1%');

-- ---------- QIZ and origin ----------
select t.ok('QIZ', 'the exports can be entered', public.fn_qiz_home() -> 'exports' @> '[{"declaration_no": "WC-46-1"}]', (public.fn_qiz_home() -> 'exports')::text);
do $$ begin perform t.do(format('select public.fn_export_consumption_build(null, ''C-OUT'', 20, ''{}'', public.fn_today(), ''{}'', null, %L, null, true, ''{}'')', t.dline('WC-46-2'))); end $$;
select t.ok('origin', 'what the export used is kept for its line', t.used_by('WC-46-2') is not null);
do $$ begin perform t.do(t.proof('WC-EUR', jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('consumption_id', t.used_by('WC-46-2'), 'quantity', 20, 'ex_works', 20000))))); end $$;
select t.ok('origin', 'a proof is made for the export', t.proof_id('WC-EUR') is not null and public.fn_coo_home() -> 'exports' @> '[{"declaration_no": "WC-46-2"}]', left((public.fn_coo_home() -> 'exports')::text, 600));

-- ---------- IDA: an import counts from its GRN ----------
reset role;
set session_replication_role = replica;
insert into cst.ida_need select (jsonb_populate_record(n, jsonb_build_object('id', t.tg_id('wc need'), 'need_no', 'WC-AP'))).* from cst.ida_need n where n.id = t.need('AP-1');
insert into cst.ida_need_line overriding system value select (jsonb_populate_record(l, jsonb_build_object('id', 990001, 'need_id', t.tg_id('wc need'), 'item_code', 'T-RAW', 'qty', 100))).* from cst.ida_need_line l where l.need_id = t.need('AP-1') and l.line_no = 1;
set session_replication_role = origin;
set role authenticated;
select t.as_person('manager');
select t.ok('imports', 'the lot of a GRN is an import', public.fn_ida_home() -> 'customs' = 'false' and public.fn_ida_home() -> 'imports' @> '[{"id": "LOT:FF-2", "lot": "FF-2", "item_code": "T-RAW"}]', (public.fn_ida_home() -> 'imports')::text);
do $$ begin perform t.do(t.take_sql('WC-AP', 15, 'WC-PO', '{"value": 750}')); perform t.do(t.take_sql('WC-AP', 15, 'WC-PO2', '{"value": 750}')); end $$;
select t.refused('imports', 'a lot that no import brought', t.take_step('WC-PO', 'DECLARE', '{"declaration_line_id": "LOT:NO-LOT"}'), 'Choose a lot of T-RAW');
do $$ begin perform t.do(t.take_step('WC-PO', 'DECLARE', '{"declaration_line_id": "LOT:FF-2"}')); end $$;
select t.refused('imports', 'the same goods for a second quantity', t.take_step('WC-PO2', 'DECLARE', '{"declaration_line_id": "LOT:FF-2"}'), 'More than lot FF-2 holds');
do $$ begin perform t.do(t.take_step('WC-PO2', 'DECLARE', '{"declaration_line_id": "LOT:FF-2", "qty": "5"}')); perform t.do(t.take_step('WC-PO', 'USE')); end $$;
select t.ok('imports', 'used, and the rest waits', t.tk('WC-PO', 'USED') is not null and t.tk('WC-PO2', 'RESERVED') is not null and t.free('WC-AP') = 70, t.free('WC-AP')::text);

-- ---------- LCM: the consignment is the shipment of the GRN ----------
create temp table wc_cons as select c ->> 'consignment' as no from jsonb_array_elements(public.fn_lcm_home() -> 'consignments') c where public.fn_lcm_file(c ->> 'consignment')::text like '%"FF-2"%';
select t.ok('landed cost without customs', 'the lot stands in one consignment, without a missing declaration', (select count(*) = 1 from wc_cons) and (select l -> 'missing' from wc_cons, jsonb_array_elements(public.fn_lcm_file(no) -> 'lots') l where l ->> 'lot_no' = 'FF-2')::text not like '%DECLARATION%', (select (public.fn_lcm_file(no) -> 'lots')::text from wc_cons limit 1));
do $$ begin perform t.do(t.kind('WC_DUTY', 'VALUE', 'STOCK')); perform t.do(t.cost((select no from wc_cons), 'WC_DUTY', 70, '{"stage": "ACTUAL", "document_ref": "DUTY-1"}')); end $$;
select t.ok('landed cost without customs', 'the duty is a cost of the lot, and the lot that was opened again and emptied carries none', (select string_agg(l ->> 'lot_no' || ' ' || (l ->> 'stock_charges'), ', ') = 'FF-2 70.00' from wc_cons, jsonb_array_elements(public.fn_lcm_file(no) -> 'lots') l), (select left((public.fn_lcm_file(no) -> 'lots')::text, 900) from wc_cons));

-- ---------- Customs on again ----------
reset role;
select t.tg_customs(true);
set role authenticated;
select t.as_person('manager');
select t.ok('with customs again', 'the typed declaration stays readable and is no longer changed here', (t.wc_row('WC-46-1')).typed and t.claim('WC-C1') is not null and t.wc_says(t.wc_export('WC-X1', 'WC-46-1', '4100')) like 'Customs is switched on%');
reset role;
update public.organization_module_settings s set enabled = b.enabled from t.wc_was b where s.organization_id = t.id('NILE') and s.module_code = b.module_code;
