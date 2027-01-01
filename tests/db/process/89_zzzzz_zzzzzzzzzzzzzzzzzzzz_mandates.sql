-- The mandate of a customs broker, what the warehouse did with a lot, and the local share of an export for export support (docs/adr/0116).
set client_min_messages = warning;
reset role;
create function t.ma_id(k text) returns uuid language sql immutable as $$ select md5('mandate ' || k)::uuid $$;
create function t.ma_broker() returns uuid language sql stable security definer as $$ select organization_id from ops.organization_category where tenant_id = t.id('NILE') and category = 'BRKR' limit 1 $$;
create function t.ma(k text, more jsonb default '{}') returns text language sql stable as $$ select format('select public.fn_mandate_save(%L)', jsonb_build_object('id', t.ma_id(k), 'broker', t.ma_broker(), 'no', 'M-' || k, 'from', public.fn_today() - 300, 'until', public.fn_today() + 20) || more) $$;
create function t.ma_got(k text) returns jsonb language sql stable as $$ select x from jsonb_array_elements(public.fn_compliance_register() -> 'mandates') x where x ->> 'id' = t.ma_id(k)::text $$;
create function t.ma_why() returns text language sql stable as $$ select string_agg(x ->> 'detail' || coalesce(' ' || (x ->> 'due'), ''), ',') from jsonb_array_elements(public.fn_compliance_register() -> 'rows') x where x ->> 'detail' in ('NO_MANDATE', 'DAY MANDATE') $$;
create function t.ma_due() returns text language sql stable security definer as $$ select string_agg(q::text, ',') from cst.fn_paper_days(t.id('NILE')) q where q.kind = 'MANDATE' $$;
create function t.ma_tab() returns jsonb language sql stable security definer as $$ select x from public.shipments s cross join jsonb_array_elements(cst.fn_tab_company(s) -> 'company') x where s.lsp_broker_id = t.ma_broker() and s.tenant_id = t.id('NILE') and x ->> 'kind' = 'MANDATE' limit 1 $$;
create function t.ma_share(ecd text) returns numeric language sql stable security definer as $$ select cst.fn_line_local_pct(t.dline(ecd)) $$;
create function t.ma_steps(item text, lot text) returns text language sql stable security definer as $$ select string_agg(concat_ws(' ', q.kind, trim_scale(q.qty)), ', ' order by q.place, q.kind, q.qty) from cst.fn_trace_steps(t.id('NILE'), item, lot, (select z.declaration_line_id from goods_services.lot z where z.item_code = item and z.lot_no = lot and z.organization_uid = core.tenant_org(t.id('NILE')))) q where q.kind like 'LOT\_%' $$;
grant execute on all functions in schema t to public;

set role authenticated;
select t.as_person('manager');
select t.ok('mandates', 'a broker that works without a mandate stands in the register', t.ma_why() = 'NO_MANDATE', t.ma_why());
select t.ok('mandates', 'and can be chosen', exists (select 1 from jsonb_array_elements(public.fn_compliance_register() -> 'brokers') b where b ->> 'id' = t.ma_broker()::text and (b ->> 'open')::boolean));
select t.ok('mandates', 'the shipment says that it is missing', t.ma_tab() ->> 'state' = 'MISSING', t.ma_tab()::text);
select t.refused('wrong input', 'a mandate without a number', t.ma('1', '{"no": " "}'), 'Enter the number of the mandate');
select t.refused('wrong input', 'a mandate without a first day', t.ma('1', '{"from": ""}'), 'Enter the first day');
select t.refused('wrong input', 'a mandate that ends before it starts', t.ma('1', '{"until": "2020-01-01"}'), 'The last day is before the first day');
select t.refused('wrong input', 'a mandate of an organization that is no customs broker', t.ma('1', jsonb_build_object('broker', t.id('DELTA'))), 'Choose the customs broker');
select t.refused('wrong input', 'a mandate without a broker', t.ma('1', '{"broker": ""}'), 'Choose the customs broker');
select t.refused('wrong input', 'a mandate with an unknown step', t.ma('1', '{"action": "X"}'), 'Unknown step');
select t.refused('wrong input', 'a mandate nobody knows is removed', t.ma('1', '{"action": "REMOVE", "why": "x"}'), 'not found');
select t.as_person('w_auditor');
select t.refused('no right', 'an auditor enters a mandate', t.ma('1'), 'see this, not change it|approve');
reset role;
select t.breaks('enter a mandate', 'manager', t.ma('1'), 'cst.broker_mandate', '{cst.broker_mandate}');
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(t.ma('1', '{"note": "Signed at the notary"}')); end $$;
select t.ok('again', 'a mandate saved twice is one', (select count(*) = 1 from jsonb_array_elements(public.fn_compliance_register() -> 'mandates')) and t.ma_got('1') ->> 'note' = 'Signed at the notary', t.ma_got('1')::text);
select t.ok('mandates', 'its last day is among the last days and in the register', t.ma_due() like '%M-1%' and t.ma_why() = 'DAY MANDATE ' || (public.fn_today() + 20), concat_ws(' | ', t.ma_due(), t.ma_why()));
select t.ok('mandates', 'the shipment shows it with its last day', t.ma_tab() ->> 'state' = 'VALID' and (t.ma_tab() ->> 'until')::date = public.fn_today() + 20, t.ma_tab()::text);
select t.refused('mandates', 'the same number twice', t.ma('2', '{"no": "m-1"}'), 'is there already');
do $$ begin perform t.do(t.ma('3', jsonb_build_object('from', public.fn_today() + 21, 'until', public.fn_today() + 400))); end $$;
select t.ok('mandates', 'the next one does not count before its first day', t.ma_tab() ->> 'what' like 'M-1%');
do $$ begin perform t.do(t.ma('4', '{"until": ""}')); end $$;
select t.ok('mandates', 'after a mandate without an end nobody is reminded', t.ma_due() is null and t.ma_why() is null and t.ma_tab() ->> 'what' like 'M-4%', concat_ws(' | ', t.ma_due(), t.ma_why(), t.ma_tab()::text));
select t.refused('mandates', 'a mandate goes away with a reason', t.ma('4', '{"action": "REMOVE"}'), 'Enter the reason');
do $$ begin perform t.do(t.ma('4', '{"action": "REMOVE", "why": "Taken back"}')); perform t.do(t.ma('1', jsonb_build_object('until', public.fn_today() - 1))); end $$;
select t.ok('mandates', 'one that is over is told with its day', t.ma_tab() ->> 'state' = 'EXPIRED' and t.ma_why() = 'DAY MANDATE ' || (public.fn_today() - 1), concat_ws(' | ', t.ma_why(), t.ma_tab()::text));
select t.refused('mandates', 'what was removed is not changed', t.ma('4'), 'not found');
select t.as_person('other_manager');
select t.refused('mandates', 'another organization does not change it', t.ma('1'), 'not found|switched off');
reset role;

-- what the warehouse did with a lot
select t.ok('material trace', 'what was put aside, used again, thrown away and corrected, and what was loaded', t.ma_steps('T-RAW', 'LK-1') = 'LOT_HELD 1, LOT_HELD 7, LOT_USABLE 2, LOT_LOADING 40, LOT_DISCARDED 3, LOT_CORRECTION -15, LOT_CORRECTION -10, LOT_CORRECTION -3, LOT_CORRECTION 3', t.ma_steps('T-RAW', 'LK-1'));
select t.ok('material trace', 'goods for a local customer show their shipment', exists (select 1 from cst.fn_trace_steps(t.id('NILE'), 'T-RAW', 'BUY-1', null) q where q.kind = 'LOT_LOADING' and q.reference is not null and q.detail is not null));

-- the local share
select t.ok('export support', 'the local share is what is left after the materials from abroad', t.ma_share('A-X3') = 99.70 and t.ma_share('HX-1') = 11.11 and t.ma_share('X-2') = 33.33, concat_ws(' ', t.ma_share('A-X3'), t.ma_share('HX-1'), t.ma_share('X-2')));
select t.ok('export support', 'it is not known when the materials were not written off, or only for a part', t.ma_share('LX-1') is null and t.ma_share('MX-1') is null and t.ma_share('G7-1') is null, concat_ws(' ', t.ma_share('LX-1'), t.ma_share('MX-1'), t.ma_share('G7-1')));
set role authenticated;
select t.as_person('platform');
select t.refused('wrong input', 'a local share above 100', t.programme('Local', '{"local_pct": 101}'), 'above 0 and up to 100');
do $$ begin perform t.do(t.programme('Local', '{"local_pct": 30, "ceiling": null, "currency": null}')); perform t.do(t.programme('Mostly local', '{"local_pct": 70, "ceiling": null, "currency": null}')); end $$;
select t.as_person('manager');
select t.ok('export support', 'the estimate says whose local share is enough, too low or not known', t.forecast('X-2', 'Local') ->> 'missing' is null and (t.forecast('X-2', 'Local') ->> 'local_share')::numeric = 33.33 and t.forecast('X-2', 'Mostly local') ->> 'missing' = 'LOCAL' and t.forecast('G7-1', 'Local') ->> 'missing' = 'LOCAL_OPEN', concat_ws(' ', t.forecast('X-2', 'Local'), t.forecast('X-2', 'Mostly local'), t.forecast('G7-1', 'Local')));
do $$ begin perform t.do(t.edf('MA-C', 'X-2', 1000, 5, '{"programme": "Mostly local"}')); perform t.do(t.step('MA-C', 'REVIEW', '{}'::jsonb)); perform t.as_person('approver'); perform t.do(t.step('MA-C', 'APPROVE', '{"note": "The source is not confirmed yet"}'::jsonb)); perform t.as_person('manager'); perform t.allow(t.claim_id('MA-C')); end $$;
select t.refused('export support', 'a claim is not sent when the local share is too low', t.step('MA-C', 'SUBMIT', '{"reference": "F-9"}'::jsonb), 'its local share is 33.33 %, the programme asks for 70 %');
reset role;
