-- Foreign goods that are exported again unchanged: their duty comes back under its own rule and its own last day (programme V5.0).
set client_min_messages = warning;
update goods_services.entitlement_scheme set return_months = 12 where scheme_code = 'EG-DRW';
insert into cst.refused_goods_rule (country_code, refund_pct, return_months, effective_from, basis) select 'EG', 100, 12, '2020-01-01', 'Test rule for refused goods' where not exists (select 1 from cst.refused_goods_rule);
create function t.back(icd text, ecd text, kg numeric, more jsonb default '{}') returns text language sql stable as $$ select format('select public.fn_rcv_return_save(%L)', jsonb_strip_nulls(jsonb_build_object('item_code', 'C-MAT', 'lot_no', icd || '/1',
  'declaration_line_id', t.dline(ecd), 'qty', kg, 'reason', 'NO_LOCAL_EQUIVALENT', 'checked_on', current_date - 5, 'check_ref', 'CHECK-1', 'released_on', current_date - 4) || more)) $$;
create function t.unback(id bigint, note text default 'wrong lot') returns text language sql immutable as $$ select format('select public.fn_rcv_return_undo(%s, %L)', id, note) $$;
create function t.back_id(icd text) returns bigint language sql stable security definer as $$ select max(x.release_id) from cst.return_export x join goods_services.custody_release r on r.release_id = x.release_id where r.lot_no = icd || '/1' $$;
-- the same goods leave again: an export of what came in
create function t.leave(no text, kg numeric, more jsonb default '{}') returns void language plpgsql as $$ begin
  perform t.export(no, kg, 1000, jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('item_code', 'C-MAT', 'hs_code', '110100', 'quantity', kg, 'uom', 'KG', 'customs_value', 1000, 'origin_country', 'EG'))) || more);
end $$;

set role authenticated;
select t.as_person('manager');
do $$ begin
  perform t.import('N-1', 1000, 20000); perform t.do(t.receive_no('N-1')); perform t.do(t.paid_sql('N-1', 100000));
  perform t.import('N-2', 100, 2000); perform t.do(t.receive_no('N-2')); perform t.do(t.paid_sql('N-2', 5000));
  perform t.import('N-3', 100, 2000); perform t.do(t.receive_no('N-3'));
  perform t.leave('NX-1', 300, '{"status": "LODGED"}'); perform t.leave('NX-2', 1000); perform t.export('NX-3', 600, 9000);
end $$;

select t.refused('wrong input', 'goods return without the paper of customs', t.back('N-1', 'NX-1', 300, '{"check_ref": " "}'), 'customs committee that checked the goods');
select t.refused('exported again', 'customs checks before the goods leave, not after', t.back('N-1', 'NX-1', 300, jsonb_build_object('checked_on', current_date - 3)), 'before they leave');
select t.refused('exported again', 'a reason of the law is needed', t.back('N-1', 'NX-1', 300, '{"reason": "OTHER"}'), 'why the duty comes back');
select t.refused('exported again', 'a lot whose duty was not paid', t.back('N-3', 'NX-1', 10), 'whose duty was paid');
select t.refused('exported again', 'an export line of other goods', t.back('N-1', 'NX-3', 10), 'for other goods');
select t.refused('exported again', 'an import line as the export', replace(t.back('N-1', 'NX-1', 10), t.dline('NX-1')::text, t.dline('N-2')::text), 'line of the export declaration');
select t.refused('exported again', 'a quantity of 0', t.back('N-1', 'NX-1', 0), 'more than 0');
select t.refused('exported again', 'before the goods came in', t.back('N-1', 'NX-1', 1, jsonb_build_object('released_on', current_date - 300, 'checked_on', current_date - 301)), 'came in on');
select t.refused('exported again', 'more than the lot has', t.back('N-2', 'NX-2', 101), 'Only 100 of N-2/1');
select t.refused('exported again', 'more than the export line carries', t.back('N-1', 'NX-1', 301), 'carries 300, but 301');
reset role;
select t.breaks('record goods exported again', 'manager', t.back('N-1', 'NX-1', 300), 'cst.return_export', '{cst.return_export,goods_services.custody_release}');
set role authenticated;
select t.ok('exported again', 'they leave the lot', t.balance('N-1') = 700, t.balance('N-1')::text);
select t.ok('exported again', 'and prove nothing while customs has not released the export', (t.pick('DRW', 'N-1') ->> 'share_used')::numeric = 0.3 and (t.pick('DRW', 'N-1') ->> 'entitled')::numeric = 0, t.pick('DRW', 'N-1')::text);
select t.ok('exported again', 'the last day is one year after the payment, and is among the deadlines', exists (select 1 from jsonb_array_elements(t.home('deadlines')) d where d ->> 'kind' = 'RETURN' and (d ->> 'due')::date = (current_date - 10 + interval '1 year')::date));
select t.export('NX-1', 300, 1000, public.fn_cst_declaration_get(t.decl('NX-1')) - 'direction' || jsonb_build_object('status', 'RELEASED', 'released_at', current_date - 2));
select t.ok('exported again', '300 of 1,000 released abroad give back 30,000 of 100,000', (t.pick('DRW', 'N-1') ->> 'entitled')::numeric = 30000, t.pick('DRW', 'N-1')::text);
select t.ok('exported again', 'then the last day is done', not exists (select 1 from jsonb_array_elements(t.home('deadlines')) d where d ->> 'kind' = 'RETURN'));
do $$ begin perform t.do(t.used_sql(600, 'N-1/1', 'NX-3')); end $$;
select t.ok('exported again', 'goods used in a product come on top: 90,000', (t.pick('DRW', 'N-1') ->> 'entitled')::numeric = 90000 and t.balance('N-1') = 100, t.pick('DRW', 'N-1')::text);
select t.refused('exported again', 'the same goods never count twice', t.back('N-1', 'NX-2', 101), 'Only 100 of N-1/1');
select t.refused('exported again', 'no claim above both together', t.drw('NB-1', 'N-1', 90001), 'only 90000.00 is proven');
do $$ begin perform t.do(t.drw('NB-1', 'N-1', 90000)); end $$;
select t.refused('exported again', 'what a claim stands on is not taken back', t.unback(t.back_id('N-1')), 'would ask for');
select t.refused('exported again', 'nor by the page of customs custody', format('select public.fn_cmp_release_reverse(null, %s)', t.back_id('N-1')), 'would ask for');
select t.refused('exported again', 'nor is the export made smaller', format('select public.fn_cst_declaration_save(%L)', jsonb_set(public.fn_cst_declaration_get(t.decl('NX-1')), '{lines,0,quantity}', '299')), 'carries 299, but 300|correction that customs accepted');
select t.refused('exported again', 'nor is its line removed', format('select public.fn_cst_declaration_save(%L)', public.fn_cst_declaration_get(t.decl('NX-1')) || '{"lines": []}'), 'has to stay in the declaration');
reset role;
select t.ok('exported again', 'the export counts as used by the claim for duty back', (select u.refs = array['NB-1'] from cst.fn_export_uses(t.id('NILE'), t.dline('NX-1')) u where u.module = 'DRW'));
set role authenticated;
do $$ begin perform t.do(t.step('NB-1', 'CANCEL', '{"note": "test"}')); end $$;

-- an export that customs released after the year gives nothing back
do $$ begin perform t.do(t.paid_sql('N-2', 5000, jsonb_build_object('paid_on', current_date - 380))); end $$;
select t.refused('exported again', 'after one year from the payment', t.back('N-2', 'NX-2', 10), 'last day to export these goods again was');
do $$ begin perform t.do(t.paid_sql('N-2', 5000)); perform t.do(t.back('N-2', 'NX-2', 50, '{"reason": "REJECTED"}')); end $$;
select t.ok('exported again', 'rejected goods count too: half of 5,000', (t.pick('DRW', 'N-2') ->> 'entitled')::numeric = 2500, t.pick('DRW', 'N-2')::text);
do $$ begin perform t.do(t.paid_sql('N-2', 5000, jsonb_build_object('paid_on', current_date - 380))); end $$;
select t.ok('exported again', 'when the payment turns out to be older than a year, nothing comes back', (t.pick('DRW', 'N-2') ->> 'entitled')::numeric = 0, t.pick('DRW', 'N-2')::text);
do $$ begin perform t.do(t.paid_sql('N-2', 5000)); end $$;

-- the page
select t.ok('exported again', 'the page lists them with their papers and what is left', (select (r ->> 'qty')::numeric = 50 and r ->> 'reason' = 'REJECTED' and (r ->> 'proven')::boolean and r ->> 'export_no' = 'NX-2' and r ->> 'import_no' = 'N-2' and not (r ->> 'undone')::boolean
    from jsonb_array_elements(public.fn_rcv_returns() -> 'returns') r where r ->> 'lot_no' = 'N-2/1')
  and (select (l ->> 'left')::numeric = 100 from jsonb_array_elements(public.fn_rcv_returns() -> 'lots') l where l ->> 'lot_no' = 'N-1/1')
  and not exists (select 1 from jsonb_array_elements(public.fn_rcv_returns() -> 'lots') l where l ->> 'lot_no' = 'N-3/1') and jsonb_array_length(public.fn_rcv_returns() -> 'exports') > 2);

-- taken back
select t.refused('wrong input', 'take goods exported again back without a reason', t.unback(t.back_id('N-2'), ' '), 'Enter the reason');
reset role;
select t.breaks('take goods exported again back', 'manager', t.unback(t.back_id('N-2')), 'goods_services.custody_release', '{cst.return_export,goods_services.custody_release}');
set role authenticated;
select t.refused('again', 'goods exported again are taken back twice', t.unback(t.back_id('N-2')), 'already taken back');
select t.ok('exported again', 'taken back: the lot has all of it again and nothing is proven', t.balance('N-2') = 100 and (t.pick('DRW', 'N-2') ->> 'entitled')::numeric = 0 and exists (select 1 from jsonb_array_elements(public.fn_rcv_returns() -> 'returns') r where (r ->> 'undone')::boolean));
do $$ begin perform t.do(t.back('N-2', 'NX-2', 100)); end $$;
select t.refused('again', 'the same goods are recorded twice', t.back('N-2', 'NX-2', 100), 'Only 0 of N-2/1');

-- who may what
select t.as_person('purchaser');
select t.refused('no right', 'an internal user records goods exported again', t.back('N-1', 'NX-2', 1), 'Only a manager');
select t.refused('no right', 'an internal user takes goods exported again back', t.unback(t.back_id('N-1')), 'Only a manager');
select t.refused('exported again', 'an internal user reads the list', 'select public.fn_rcv_returns()', 'for the Logistics Manager');
select t.ok('exported again', 'nor the rows', not exists (select 1 from cst.return_export));
select t.as_person('other_manager');
select t.ok('exported again', 'another organization sees nothing of it', public.fn_rcv_returns() -> 'returns' = '[]' and not exists (select 1 from cst.return_export));
select t.refused('exported again', 'nor takes it back', t.unback(t.back_id('N-1')), 'Not found|switched off');
select t.as_person('manager');
select t.refused('exported again', 'the rows are only added to', 'delete from cst.return_export', 'permission denied');
do $$ begin perform t.import('N-RACE', 10, 100); perform t.do(t.receive_no('N-RACE')); perform t.do(t.paid_sql('N-RACE', 100)); end $$;
