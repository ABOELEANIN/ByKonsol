-- The acceptance scenarios of the programme V7.0 (section 41) that no earlier file has: the difference of each import line, the closing of a year,
-- refused goods apart from drawback, places with a confirmed use, and the landed cost that follows a settlement by itself.
set client_min_messages = warning;
insert into goods_services.goods_services (organization_uid, item_code, description, type_code, base_uom, status)
  select g.organization_uid, x.code, x.name, g.type_code, g.base_uom, 'DRAFT' from goods_services.goods_services g, (values ('V-FG', 'Product of two imports')) x (code, name) where g.item_code = 'C-MAT' on conflict do nothing;
create function t.found_in(year text, icd text) returns jsonb language sql stable as $$ select f from jsonb_array_elements(public.fn_stl_home() -> 'found') f where f ->> 'year' = found_in.year and f ->> 'declaration_no' = icd and f ->> 'kind' = 'EXCESS' $$;
create function t.waits_for(year text) returns text language sql stable as $$ select string_agg(o ->> 'code', ' ' order by n) from jsonb_array_elements(public.fn_fyr_home() -> 'years') y cross join jsonb_array_elements(y -> 'still_open') with ordinality x (o, n) where y ->> 'code' = waits_for.year $$;
create function t.job(no text) returns cst.cost_job language sql stable security definer as $$ select j from cst.cost_job j where j.settlement_id = (t.stl(no)).id $$;
create function t.auto(no text) returns cst.cost_adjustment language sql stable security definer as $$ select a from cst.cost_adjustment a where a.id = (t.job(no)).adjustment_id $$;
create function t.follow(no text) returns text language sql security definer as $$ select cst.fn_cost_follow((t.stl(no)).id) $$;
create function t.vat_rate(icd text) returns void language sql security definer as $$ update cst.declaration_tax set rate_pct = 14 where line_id = t.dline(icd) and tax_type = 'VAT' $$;
create function t.back_rule(p jsonb) returns text language sql stable as $$ select t.rpc('fn_fnl_rule_save', p) $$;
do $$ begin perform t.accept('VN-1', 'V-FG', 1, '2022-01-01', null); end $$;
set role authenticated;
select t.as_person('manager');

-- two imports of the same material, one product, one site, one regime. The first is used too much, the second too little
do $$ begin
  perform t.do(t.year_sql('2022', '2022-01-01', '2022-12-31'));
  perform t.owed('VA', 200, 20000, 2800, t.on_day('2022-01-10')); perform t.do(t.receive_no('VA')); perform t.owed('VB', 200, 8000, 1120, t.on_day('2022-03-10')); perform t.do(t.receive_no('VB')); perform t.vat_rate('VA');
  perform t.make('VO-1', 'V-FG', 100, 110, 'VA/1', '2022-05-31'); perform t.make('VO-2', 'V-FG', 100, 90, 'VB/1', '2022-08-31');
  perform t.do(format('select public.fn_fyr_report_make(%L)', t.yr('2022')));
end $$;
select t.ok('V7.0', 'import A: 110 used and 100 accepted at a duty of 100 are 1,000', (t.found_in('2022', 'VA') ->> 'qty')::numeric = 10 and (t.found_in('2022', 'VA') ->> 'duty')::numeric = 1000 and (t.found_in('2022', 'VA') ->> 'vat')::numeric = 140, t.found_in('2022', 'VA')::text);
select t.ok('V7.0', 'import B: 90 used and 100 accepted at a duty of 40 are 0, and its 10 kg take nothing off import A', t.found_in('2022', 'VB') is null
  and (select (l ->> 'favourable')::numeric = 10 and (l ->> 'excess')::numeric = 0 from jsonb_array_elements(public.fn_fyr_report((t.rep('2022')).id) -> 'lines') l where l ->> 'declaration_no' = 'VB'), (public.fn_fyr_report((t.rep('2022')).id) -> 'lines')::text);
select t.ok('V7.0', 'both together are 1,000, never 600 or 0', (select sum((f ->> 'duty')::numeric) = 1000 from jsonb_array_elements(public.fn_stl_home() -> 'found') f where f ->> 'year' = '2022'));
select t.ok('V7.0', 'the difference names the order and the accepted figures it comes from', (select o ->> 'order_no' = 'VO-1' and (o ->> 'actual')::numeric = 110 and (o ->> 'accepted')::numeric = 100 and o ->> 'figures' like 'VN-1%' from jsonb_array_elements(t.found_in('2022', 'VA') -> 'orders') o), (t.found_in('2022', 'VA') -> 'orders')::text);

-- a rule that would let imports be set off against each other needs an official source that somebody checked
reset role;
insert into cst.netting_rule (regime, scope, valid_from, source_id, basis) select 'TEMP_ADMISSION', 'APPROVAL', '2022-01-01', id, 'Test' from cst.reg_source where regulation = 'Test law of machines';
select t.ok('V7.0', 'a set-off without a confirmed source is no rule', cst.fn_netting('TEMP_ADMISSION', '2022-12-31') is null, cst.fn_netting('TEMP_ADMISSION', '2022-12-31'));
set role authenticated;

-- a year does not close over it
do $$ declare p record; begin for p in select id from cst.fiscal_period where year_id = t.yr('2022') loop perform public.fn_fyr_period_lock(p.id, true); end loop;
  perform t.do(t.ystep('2022', x)) from unnest('{PRODUCTION_REVIEW,INVENTORY_REVIEW,ICA_EVIDENCE,CUSTOMS_REVIEW,FINANCE_REVIEW}'::text[]) x; perform t.as_person('approver'); perform t.do(t.ystep('2022', 'APPROVAL')); perform t.as_person('manager');
  perform t.do(t.ystep('2022', 'SUBMITTED', 'V-1')); perform t.do(t.ystep('2022', 'ACKNOWLEDGED', 'V-2')); perform t.decision('YEARLY_REPORT', (t.rep('2022')).id); perform t.do(t.ystep('2022', 'CUSTOMS_CLOSED', 'V-3')); perform t.do(t.ystep('2022', 'FINANCE_ACKNOWLEDGED')); perform t.do(t.ystep('2022', 'POSTING_CHECKED')); end $$;
select t.ok('V7.0', 'every review, customs and Finance are done, and the page still names what is open', t.waits_for('2022') = 'DIFFERENCES GAPS', t.waits_for('2022'));
select t.as_person('approver');
select t.refused('V7.0', 'so the year is not closed, though there is no settlement to wait for', format('select public.fn_fyr_close(%L, true)', t.yr('2022')), 'Differences without an answer');
select t.as_person('manager');

-- one half is settled, the other half waived by customs
do $$ begin perform t.do(t.stl_sql('VS-1', 'VA', null, jsonb_build_object('report_id', (t.rep('2022')).id, 'qty', 5, 'required_on', '2023-01-10', 'counts_until', '2023-01-10'))); end $$;
select t.ok('V7.0', 'half of it settled: 500 of duty, 70 of VAT, and the charge from the day of the import: 500 × 1.5 % × 12 = 90', (t.stl('VS-1')).principal = 500 and (t.stl('VS-1')).vat_on_duty = 70 and t.calc('VS-1', 'charge') = 90 and t.sview('VS-1') #>> '{calc,from}' = '2022-01-10', t.sview('VS-1')::text);
select t.ok('V7.0', 'the other half is still open', t.found_in('2022', 'VA') ->> 'state' = 'OPEN' and (t.found_in('2022', 'VA') ->> 'left_duty')::numeric = 500, t.found_in('2022', 'VA')::text);
select t.refused('V7.0', 'the day the import was registered stays while a settlement counts from it', format('update cst.declaration set lodged_at = %L where id = %L', '2022-06-01', t.decl('VA')), 'registered');
do $$ declare n text; begin for n in select f ->> 'exposure_no' from jsonb_array_elements(public.fn_stl_home() -> 'found') f where f ->> 'year' = '2022' and f ->> 'state' = 'OPEN' loop
  perform t.do(t.ans_sql(n, 'WAIVED')); perform t.decision('EXPOSURE_ANSWER', (t.ans(n)).id); perform t.as_person('approver'); perform t.do(t.ans_step(n, 'APPROVE')); perform t.as_person('manager'); end loop; end $$;
select t.ok('V7.0', 'then only the settlement keeps the year open', t.waits_for('2022') = 'SETTLEMENTS DIFFERENCES', t.waits_for('2022'));

-- customs accepts it: the landed cost is prepared at once, without anybody asking for it
do $$ begin perform t.accepted('VS-1'); perform t.do(t.sstep('VS-1', 'ASSESS', '{"reference": "VAS-1", "duty": 500, "charge": 90, "vat": 0, "other_vat": 70}')); perform t.as_person('approver'); perform t.do(t.sstep('VS-1', 'ACCEPT')); perform t.do(t.sstep('VS-1', 'AUTHORISE')); perform t.as_person('manager'); end $$;
select t.ok('V7.0', 'accepting the assessment prepares the landed cost: 500 duty, 90 charge, 70 VAT, each apart', (t.job('VS-1')).status = 'DONE' and (t.auto('VS-1')).status = 'DRAFT' and (t.auto('VS-1')).cause = 'TAD_SETTLEMENT' and (t.auto('VS-1')).line_id = t.dline('VA')
  and (select string_agg((p ->> 'code') || ' ' || trim_scale((p ->> 'amount')::numeric), ', ' order by p ->> 'code') = 'ADDITIONAL_CUSTOMS_CHARGE 90, DUTY_PRINCIPAL_DUE 500, OTHER_VAT_ADJUSTMENT 70' from jsonb_array_elements(t.aview((t.auto('VS-1')).adjustment_no) -> 'parts') p), coalesce((t.job('VS-1')).error, t.aview((t.auto('VS-1')).adjustment_no)::text));
select t.ok('V7.0', 'asked again it prepares nothing new', t.follow('VS-1') = 'DONE' and t.follow('VS-1') = 'DONE' and (select count(*) = 1 from cst.cost_adjustment where settlement_id = (t.stl('VS-1')).id));
reset role;
select t.ok('V7.0', 'and its people have one message about it', (select count(*) = 1 from public.workflow_notifications where message like '%VS-1%' and link_page = '/customs/cost-adjustments' and t.id('manager') = any (user_ids)));
select t.ok('V7.0', 'the ledger owes the principal once: nothing is added to the duty that was suspended', not exists (select 1 from cst.obligation_move where line_id = t.dline('VA') and component = 'DUTY' and kind = 'INCREASE') and (select outstanding = 20000 from cst.fn_obligations(t.id('NILE')) where line_id = t.dline('VA') and component = 'DUTY'));
set role authenticated;
select t.refused('V7.0', 'an assessment that is accepted twice', t.sstep('VS-1', 'ACCEPT'), 'does not fit|Another person');

-- customs assesses again: the open draft follows, there is still one
do $$ begin perform t.do(t.sstep('VS-1', 'ASSESS', '{"reference": "VAS-2", "duty": 400, "charge": 72, "vat": 0, "other_vat": 56}')); perform t.as_person('approver'); perform t.do(t.sstep('VS-1', 'ACCEPT')); perform t.do(t.sstep('VS-1', 'AUTHORISE')); perform t.as_person('manager'); end $$;
select t.ok('V7.0', 'a new assessment changes the same draft', (select count(*) = 1 from cst.cost_adjustment where settlement_id = (t.stl('VS-1')).id) and (select sum(amount) = 528 from cst.cost_adjustment_part where adjustment_id = (t.auto('VS-1')).id));

-- paid in part, paid back, paid in full
do $$ begin perform t.do(t.spay('VS-1', 'VR-1', '{"duty": 150}')); end $$;
select t.ok('V7.0', '400 less 150 paid leaves 250, the charge is asked for once', t.on('VA', 'payable') = 250 and t.on('VA', 'payable', 'MONTHLY_CHARGE') = 72, t.o('VA')::text);
do $$ begin perform t.do(format('select public.fn_stl_pay_undo(%s, ''bank sent it back'')', (select max(id) from cst.settlement_payment))); end $$;
select t.ok('V7.0', 'taken back, 400 are due again', t.on('VA', 'payable') = 400 and t.on('VA', 'payable', 'MONTHLY_CHARGE') = 72, t.o('VA')::text);

-- goods that have not arrived: it says why, and is made when they are here
do $$ begin perform t.owed('VC', 100, 1000, 0, t.on_day('2025-01-01')); perform t.do(t.stl_sql('VS-2', 'VC', 100)); perform t.accepted('VS-2'); perform t.do(t.sstep('VS-2', 'ASSESS', '{"reference": "VAS-3", "duty": 100, "charge": 18, "vat": 2.52}')); perform t.as_person('approver'); perform t.do(t.sstep('VS-2', 'ACCEPT')); perform t.as_person('manager'); end $$;
select t.ok('V7.0', 'what cannot be prepared says why, and customs is not held up by it', (t.stl('VS-2')).customs = 'ACCEPTED' and (t.job('VS-2')).status = 'FAILED' and (t.job('VS-2')).error like '%Receive the goods first%', (t.job('VS-2')).error);
do $$ begin perform t.do(t.receive_no('VC')); end $$;
reset role;
-- the job of the night has no person behind it
select set_config('request.jwt.claims', '{}', false);
select cst.fn_cost_jobs_run();
select t.ok('V7.0', 'the job of the night makes what failed before', (t.job('VS-2')).status = 'DONE' and (t.job('VS-2')).error is null, (t.job('VS-2')).error);
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(format('select public.fn_lca_retry(%L)', (t.stl('VS-2')).id)); end $$;
select t.ok('V7.0', 'when the goods are here it is prepared, once', (t.job('VS-2')).status = 'DONE' and (select count(*) = 1 from cst.cost_adjustment where settlement_id = (t.stl('VS-2')).id), (t.job('VS-2')).error);
select t.refused('landed cost adjustments', 'the job of a settlement that is not there', format('select public.fn_lca_retry(%L)', gen_random_uuid()), 'Settlement not found');

-- refused goods: their refund stands on a rule of its own
reset role;
create table t.t_back as select 'before' as at, line_id, refund_pct, last_day, entitled from cst.fn_home_refund(t.id('NILE'));
update goods_services.entitlement_scheme set refund_pct = 1, return_months = null where scheme_code = 'EG-DRW';
insert into t.t_back select 'after', line_id, refund_pct, last_day, entitled from cst.fn_home_refund(t.id('NILE'));
update goods_services.entitlement_scheme set refund_pct = 100, return_months = 12 where scheme_code = 'EG-DRW';
select t.ok('V7.0', 'the rule of drawback changes, the refund for refused goods does not', (select count(*) > 1 and bool_or(entitled > 0) from t.t_back) and not exists ((select line_id, refund_pct, last_day, entitled from t.t_back where at = 'before') except (select line_id, refund_pct, last_day, entitled from t.t_back where at = 'after')), (select string_agg(at || ' ' || coalesce(refund_pct, -1) || ' ' || entitled, ', ') from t.t_back));
set role authenticated;
select t.refused('no right', 'a manager sets the rule for refused goods', t.back_rule('{"refund_pct": 100, "return_months": 6, "effective_from": "2030-01-01", "basis": "x"}'), 'Only the Portal Admin');
select t.as_person('platform');
select t.refused('wrong input', 'a rule for refused goods without its basis', t.back_rule('{"refund_pct": 100, "return_months": 6, "effective_from": "2030-01-01"}'), 'stands on');
select t.refused('wrong input', 'a rule for refused goods over 100 percent', t.back_rule('{"refund_pct": 101, "return_months": 6, "effective_from": "2030-01-01", "basis": "x"}'), 'between 0 and 100');
select t.refused('wrong input', 'a rule for refused goods without months', t.back_rule('{"refund_pct": 100, "effective_from": "2030-01-01", "basis": "x"}'), 'how many months');
reset role;
select t.breaks('set the rule for refused goods', 'platform', t.back_rule('{"refund_pct": 90, "return_months": 6, "effective_from": "2030-01-01", "basis": "Test"}'), 'cst.refused_goods_rule', '{cst.refused_goods_rule}');
set role authenticated;
select t.refused('again', 'a rule for refused goods from the same day', t.back_rule('{"refund_pct": 90, "return_months": 6, "effective_from": "2030-01-01", "basis": "Test"}'), 'newer rule');
select t.ok('refused goods', 'a new rule ends the one before it, and an unconfirmed one says so', (select count(*) = 2 and count(*) filter (where r ->> 'effective_to' = '2029-12-31') = 1 and bool_and(r ->> 'confirmed' = 'false') from jsonb_array_elements(public.fn_fnl_rules() -> 'rules') r), (public.fn_fnl_rules() -> 'rules')::text);

-- places: not known is not a yes
select t.as_person('manager');
reset role;
insert into md.unl (tenant_id, row_key, unl_code, unl_name, cnt_code, cnt_name, active, seaport, customs_office, import_filing, export_filing, loading, discharge, transport_modes, valid_to)
  select t.id('BYK'), c, c, n, 'EG', 'Egypt', a, true, o, i, x, l, d, 'Sea', v::date from (values ('EGVUN', 'Unknown office', true, null::boolean, null::boolean, null::boolean, null::boolean, null::boolean, null), ('EGVOF', 'Place out of use', false, true, true, true, true, true, null), ('EGVEX', 'Place until 2024', true, true, true, true, true, true, '2024-12-31')) p (c, n, a, o, i, x, l, d, v);
set role authenticated;
select t.refused('V7.0', 'a place of filing whose use nobody confirmed', t.places('VP-1', '{"status": "LODGED", "customs_office": "EGVUN"}'), 'Nobody has confirmed that declarations');
select t.refused('V7.0', 'a port of discharge whose use nobody confirmed', t.places('VP-1', '{"status": "LODGED", "customs_office": "EGCAI", "discharge_place": "EGVUN"}'), 'loaded or discharged');
select t.refused('V7.0', 'a port of loading whose use nobody confirmed', t.exporting('VP-1', '{"status": "LODGED", "customs_office": "EGCAI", "loading_place": "EGVUN"}'), 'loaded or discharged');
select t.refused('V7.0', 'a place that is out of use', t.places('VP-1', '{"status": "LODGED", "customs_office": "EGCAI", "discharge_place": "EGVOF"}'), 'not in use');
select t.refused('V7.0', 'a port that was closed on the day of the declaration', t.places('VP-1', '{"status": "LODGED", "customs_office": "EGCAI", "discharge_place": "EGVEX"}'), 'was not open');
select t.refused('V7.0', 'a proof without its day', 'select public.fn_cst_place_save(''{"place_code": "EGVUN", "for_filing": true, "for_discharge": true, "proof_ref": "Letter 7"}'')', 'day of the paper');
do $$ begin perform t.do(t.places('VP-1', '{"customs_office": "EGVUN"}')); perform public.fn_cst_place_save('{"place_code": "EGVUN", "for_filing": true}'); end $$;
select t.refused('V7.0', 'the organization uses it, but that alone proves nothing', t.again('VP-1', '{"status": "LODGED"}'), 'Nobody has confirmed that declarations');
select t.ok('V7.0', 'the page says which of its uses nobody confirmed', (select p -> 'unconfirmed' = '["POF_IMPORT", "POF_EXPORT"]' from jsonb_array_elements(public.fn_cst_places_home() -> 'places') p where p ->> 'place_code' = 'EGVUN'));
do $$ begin perform public.fn_cst_place_save('{"place_code": "EGVUN", "for_filing": true, "for_discharge": true, "proof_ref": "Letter 7", "proof_on": "2025-01-01"}'); perform t.do(t.again('VP-1', '{"status": "LODGED"}')); end $$;
select t.ok('V7.0', 'with the paper it may be used, for what the paper is about', (select status = 'LODGED' from cst.declaration where id = t.decl('VP-1')));
select t.refused('V7.0', 'a later correction is looked at just as well', t.again('VP-1', '{"discharge_place": "EGVOF", "place_reason": "x"}'), 'not in use');
select t.refused('V7.0', 'and a place is not taken out', t.again('VP-1', '{"customs_office": null, "place_reason": "x"}'), 'not taken out|port of filing');
do $$ begin perform t.do(t.places('VP-2', '{"status": "LODGED", "customs_office": "EGALY", "discharge_place": "EGALY", "filing_confirmed": true}')); end $$;
select t.ok('V7.0', 'one confirmed place in two roles is fine when somebody says so', (select status = 'LODGED' from cst.declaration where id = t.decl('VP-2')));
select t.as_person('manager');
reset role;
