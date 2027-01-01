-- The 12 customs regimes, the three questions of an import line, and the entitlement to drawback (docs/adr/0092).
set client_min_messages = warning;
reset role;
-- the goods of this file are older than the rule that every line names its order
select coalesce((select from_day from ops.order_control where tenant_id = t.id('NILE'))::text, '') as was \gset
update ops.order_control set from_day = current_date + 1 where tenant_id = t.id('NILE');
create function t.regime_first(no text) returns jsonb language sql stable as $$ select public.fn_cst_declaration_get(t.decl(no)) #> '{lines,0}' $$;
create function t.regime_sql(no text, regime text, line jsonb default '{}', more jsonb default '{}') returns text language sql stable as $$
  select t.declaration_sql(no, jsonb_build_object('acid_no', '1234567890123456789', 'regime', regime, 'lines', jsonb_build_array(jsonb_build_object('item_code', 'C-MAT', 'hs_code', '110100', 'quantity', 100, 'uom', 'KG', 'customs_value', 1000, 'origin_country', 'EG') || line)) || more) $$;
create function t.regime_line(no text, line jsonb) returns text language sql stable as $$
  select format('select public.fn_cst_declaration_save(%L)', d || jsonb_build_object('lines', jsonb_build_array((d #> '{lines,0}') || line))) from public.fn_cst_declaration_get(t.decl(no)) d $$;
create function t.drr_sql(no text, action text, note text default null) returns text language sql stable as $$ select format('select public.fn_drawback_right_save(%L)', jsonb_build_object('line_id', t.dline(no), 'action', action, 'note', note)) $$;
create function t.drr_of(no text) returns jsonb language sql stable as $$ select x from jsonb_array_elements(public.fn_drawback_rights() -> 'lines') x where x ->> 'line_id' = t.dline(no)::text $$;
grant execute on all functions in schema t to public;
set role authenticated;
select t.as_person('manager');

-- the regimes
select t.ok('regimes', 'an ICD takes the eight regimes of an import and transit', (select count(*) from cst.regime) = 12 and (select array_agg(word order by word) from cst.regime where 'IMPORT' = any (ways)) = '{BONDED,DRAWBACK,ECONOMIC_ZONE,FREE_ZONE,HOME_USE,RE_IMPORT,TEMP_ADMISSION,TEMP_IMPORT,TRANSIT}');
select t.refused('regimes', 'an ICD with the regime of an export', t.regime_sql('RG-BAD', 'RE_EXPORT'), 'does not fit an ICD');
select t.refused('regimes', 'an ECD with the regime of an import', t.declaration_sql('RG-BAD', '{"decl_type": "ECD", "ucr_no": "2026000000000000019", "regime": "HOME_USE"}'), 'does not fit an ECD');
select t.refused('regimes', 'QIZ is an agreement, not a regime', t.regime_sql('RG-BAD', 'QIZ'), 'does not fit an ICD');
do $$ begin perform t.do(t.regime_sql('RG-BWH', 'BONDED')); perform t.do(t.regime_sql('RG-TAD', 'TEMP_ADMISSION')); perform t.do(t.regime_sql('RG-FNL', 'HOME_USE')); perform t.do(t.regime_sql('RG-RIM', 'RE_IMPORT')); end $$;

-- purpose, procedure, treatment: the app proposes
select t.ok('import clearance', 'the procedure follows from the regime', public.fn_cst_declaration_get(t.decl('RG-BWH')) ->> 'procedure' = 'BWH' and public.fn_cst_declaration_get(t.decl('RG-TAD')) ->> 'procedure' = 'TAD' and public.fn_cst_declaration_get(t.decl('RG-RIM')) ->> 'procedure' = 'RIM');
select t.ok('import clearance', 'temporary admission proposes suspension under a guarantee', t.regime_first('RG-TAD') -> 'proposal' @> '{"treatment": "SUSPENSION", "guaranteed": true}', t.regime_first('RG-TAD')::text);
select t.ok('import clearance', 'final release proposes standard duty', t.regime_first('RG-FNL') #>> '{proposal,treatment}' = 'STANDARD' and not (t.regime_first('RG-FNL') #>> '{proposal,guaranteed}')::boolean);
select t.ok('import clearance', 'goods that come back: a person decides', t.regime_first('RG-RIM') #>> '{proposal,treatment}' is null);
select t.ok('import clearance', 'nothing is confirmed by the app', t.regime_first('RG-TAD') ->> 'treatment' is null and t.regime_first('RG-TAD') ->> 'treatment_who' is null);
select t.refused('wrong input', 'a partial exemption without its share', t.regime_line('RG-FNL', '{"treatment": "PARTIAL_EXEMPTION"}'), 'share of the duty');
select t.refused('wrong input', 'a conditional exemption without its condition', t.regime_line('RG-FNL', '{"treatment": "CONDITIONAL_EXEMPTION"}'), 'condition of the exemption');
select t.as_person('w_auditor');
select t.refused('no right', 'an auditor confirms a treatment', format('select public.fn_cst_declaration_save(%L)', jsonb_build_object('id', t.decl('RG-FNL'), 'decl_type', 'ICD', 'lines', '[{"treatment": "STANDARD"}]'::jsonb)), '');
reset role;
select t.breaks('confirm the treatment of a line', 'manager', t.regime_line('RG-FNL', '{"import_purpose": "MAC", "treatment": "PARTIAL_EXEMPTION", "treatment_share": 40, "treatment_proof": "Article 5"}'), 'cst.declaration_line', '{cst.declaration_line}') from t.as_person('manager');
set role authenticated;
select t.as_person('manager');
select t.ok('import clearance', 'who confirmed it stands beside it', t.regime_first('RG-FNL') @> '{"import_purpose": "MAC", "treatment": "PARTIAL_EXEMPTION", "treatment_share": 40, "treatment_proof": "Article 5"}' and t.regime_first('RG-FNL') ->> 'treatment_who' is not null, t.regime_first('RG-FNL')::text);
select t.keep('treatment_at', md5(t.regime_first('RG-FNL') ->> 'treatment_at')::uuid);
do $$ begin perform t.do(t.regime_line('RG-FNL', '{"treatment": "PARTIAL_EXEMPTION"}')); end $$;
select t.ok('again', 'the same treatment confirmed twice keeps its first moment', t.id('treatment_at') = md5(t.regime_first('RG-FNL') ->> 'treatment_at')::uuid);
do $$ begin perform t.do(t.regime_line('RG-FNL', '{"treatment": "STANDARD"}')); end $$;
select t.ok('import clearance', 'another treatment drops the share', t.regime_first('RG-FNL') ->> 'treatment_share' is null and t.regime_first('RG-FNL') ->> 'treatment_proof' = 'Article 5');
select t.ok('import clearance', 'the list of declarations can be filtered by all of it', (select d ->> 'procedure' = 'FNL' and d -> 'purposes' = '["MAC"]' and d -> 'treatments' = '["STANDARD"]' from jsonb_array_elements(public.fn_cst_home() -> 'declarations') d where d ->> 'id' = t.decl('RG-FNL')::text));

-- the entitlement to drawback
do $$ begin perform t.do(t.regime_sql('RG-DRW', 'DRAWBACK', '{}', jsonb_build_object('status', 'RELEASED', 'lodged_at', current_date - 12, 'released_at', current_date - 10))); end $$;
select t.ok('entitlement', 'nothing was paid yet, so there is nothing to open', t.drr_of('RG-DRW') is null);
select t.refused('wrong input', 'an entitlement to drawback without a payment', t.drr_sql('RG-DRW', 'OPEN'), 'whose duty is paid');
do $$ begin perform t.do(t.paid_sql('RG-DRW', 800)); end $$;
select t.ok('entitlement', 'the paid line stands on the list with its money', t.drr_of('RG-DRW') @> '{"paid": 800, "claimed": 0, "received": 0, "opened_at": null}', t.drr_of('RG-DRW')::text);
select t.ok('entitlement', 'OPEN STEPS reminds of it', exists (select 1 from jsonb_array_elements(public.fn_open_steps() -> 'open') s where s ->> 'kind' = 'DRAWBACK' and s ->> 'ref' like 'RG-DRW%'), (select jsonb_agg(s)::text from jsonb_array_elements(public.fn_open_steps() -> 'open') s where s ->> 'kind' = 'DRAWBACK'));
select t.refused('wrong input', 'an entitlement closed before it was open', t.drr_sql('RG-DRW', 'CLOSE', 'x'), 'not open');
select t.refused('entitlement', 'goods of a permanent import have none', t.drr_sql('RG-FNL', 'OPEN'), 'whose duty is paid');
select t.as_person('w_auditor');
select t.refused('no right', 'an auditor opens an entitlement', t.drr_sql('RG-DRW', 'OPEN'), 'see this, not change it');
select t.refused('no right', 'an auditor closes an entitlement', t.drr_sql('RG-DRW', 'CLOSE', 'x'), 'see this, not change it');
reset role;
select t.breaks('open an entitlement to drawback', 'manager', t.drr_sql('RG-DRW', 'OPEN', 'For order 7'), 'cst.drawback_entitlement', '{cst.drawback_entitlement}') from t.as_person('manager');
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(t.drr_sql('RG-DRW', 'OPEN', 'Another note')); end $$;
select t.ok('again', 'an entitlement opened twice keeps its first note', t.drr_of('RG-DRW') ->> 'note' = 'For order 7');
select t.ok('works', 'an open entitlement leaves OPEN STEPS', not exists (select 1 from jsonb_array_elements(public.fn_open_steps() -> 'open') s where s ->> 'kind' = 'DRAWBACK' and s ->> 'ref' like 'RG-DRW%'));
select t.refused('entitlement', 'closed without a reason', t.drr_sql('RG-DRW', 'CLOSE'), 'Enter the reason');
reset role;
select t.breaks('close an entitlement to drawback', 'manager', t.drr_sql('RG-DRW', 'CLOSE', 'Sold in Egypt'), 'cst.drawback_entitlement', '{cst.drawback_entitlement}') from t.as_person('manager');
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(t.drr_sql('RG-DRW', 'CLOSE', 'Another reason')); end $$;
select t.ok('again', 'an entitlement closed twice keeps its first reason', t.drr_of('RG-DRW') ->> 'closed_why' = 'Sold in Egypt');
select t.ok('works', 'a closed entitlement says why', t.drr_of('RG-DRW') ->> 'closed_at' is not null);
do $$ begin perform t.do(t.drr_sql('RG-DRW', 'OPEN')); end $$;
select t.ok('entitlement', 'it can be opened again', t.drr_of('RG-DRW') ->> 'closed_at' is null and t.drr_of('RG-DRW') ->> 'opened_at' is not null);
select t.refused('entitlement', 'an unknown step', t.drr_sql('RG-DRW', 'X'), 'Unknown step');
select t.as_person('outsider');
select t.refused('entitlement', 'not for another organization', t.drr_sql('RG-DRW', 'OPEN'), '');
reset role;
update ops.order_control set from_day = nullif(:'was', '')::date where tenant_id = t.id('NILE');
