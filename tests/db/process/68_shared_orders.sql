-- One production order, the same material from two imports (programme V7.1, scenario 19). What each import may have is approved before anything counts as too much.
set client_min_messages = warning;
insert into goods_services.goods_services (organization_uid, item_code, description, type_code, base_uom, status)
  select g.organization_uid, x.code, x.name, g.type_code, g.base_uom, 'DRAFT' from goods_services.goods_services g, (values ('S-FG', 'Product of a shared order')) x (code, name) where g.item_code = 'C-MAT' on conflict do nothing;
create function t.shared_order(no text) returns jsonb language sql stable as $$ select x from jsonb_array_elements(public.fn_fyr_shares('2017-01-01', '2017-12-31')) x where x ->> 'order_no' = no $$;
create function t.src(no text, icd text) returns text language sql stable as $$ select s ->> 'source' from jsonb_array_elements(t.shared_order(no) -> 'sources') s where s ->> 'declaration_no' = icd $$;
create function t.share_sql(no text, method text, a numeric, b numeric, more jsonb default '{}') returns text language sql stable as $$
  select t.rpc('fn_fyr_share_save', jsonb_build_object('order_id', t.shared_order(no) ->> 'order_id', 'material', 'C-MAT', 'method', method, 'reference', 'SH-1', 'basis', 'Approval of the authority',
    'lines', jsonb_build_array(jsonb_build_object('source', t.src(no, 'SA'), 'value', a), jsonb_build_object('source', t.src(no, 'SB'), 'value', b))) || more) $$;
create function t.shr(no text) returns cst.order_share language sql stable security definer as $$ select h from cst.order_share h where h.order_no = no order by h.version desc limit 1 $$;
create function t.shr_step(no text, action text, note text default null) returns text language sql stable as $$ select t.rpc('fn_fyr_share_step', jsonb_build_object('id', (t.shr(no)).id, 'action', action, 'note', note)) $$;
create function t.used17(icd text, field text) returns numeric language sql stable as $$ select sum((l ->> field)::numeric) from jsonb_array_elements(public.fn_fyr_rows('2017-01-01', '2017-12-31')) l where l ->> 'declaration_no' = icd $$;
create function t.gaps17() returns bigint language sql stable as $$ select count(*) from jsonb_array_elements(public.fn_stl_home() -> 'found') f where f ->> 'year' = '2017' and f ->> 'kind' = 'NO_SHARE' and f ->> 'state' <> 'GONE' $$;
do $$ begin perform t.accept('SN-1', 'S-FG', 1.8, '2017-01-01', null); end $$;
set role authenticated;
select t.as_person('manager');
do $$ begin
  perform t.do(t.year_sql('2017', '2017-01-01', '2017-12-31'));
  perform t.owed('SA', 300, 30000, 0, t.on_day('2017-01-10')); perform t.do(t.receive_no('SA')); perform t.owed('SB', 300, 12000, 0, t.on_day('2017-04-10')); perform t.do(t.receive_no('SB'));
  perform t.do(t.mo_sql('SO-1', '{"item_code": "S-FG", "planned": 100, "started_on": "2017-05-01"}'));
  perform t.do(t.mv('SO-1', 'ISSUE', 150, '{"item_code": "C-MAT", "lot_no": "SA/1", "moved_on": "2017-05-05"}')); perform t.do(t.mv('SO-1', 'ISSUE', 50, '{"item_code": "C-MAT", "lot_no": "SB/1", "moved_on": "2017-05-05"}'));
  perform t.do(t.mo_step('SO-1', 'FINISH', '{"produced": 100, "day": "2017-05-31"}'));
end $$;

-- without an approved share: a gap, no amounts, and no approval of the report
select t.ok('V7.1', 'S19: two imports in one order wait for a share: 180 accepted, 150 and 50 used', (t.shared_order('SO-1') ->> 'open')::boolean and (t.shared_order('SO-1') ->> 'accepted')::numeric = 180
  and (select string_agg(trim_scale((s ->> 'used')::numeric)::text, ' ' order by s ->> 'declaration_no') = '150 50' from jsonb_array_elements(t.shared_order('SO-1') -> 'sources') s), t.shared_order('SO-1')::text);
select t.ok('V7.1', 'S19: until then neither import has an accepted quantity or a difference', t.used17('SA', 'accepted') is null and t.used17('SA', 'excess') is null and t.used17('SB', 'excess') is null and t.used17('SA', 'actual') = 150, public.fn_fyr_rows('2017-01-01', '2017-12-31')::text);
do $$ begin perform t.do(format('select public.fn_fyr_report_make(%L)', t.yr('2017'))); end $$;
select t.ok('V7.1', 'S19: the report names the gap for each import and no duty', t.gaps17() = 2 and t.found_in('2017', 'SA') is null, (public.fn_stl_home() -> 'found')::text);
select t.refused('V7.1', 'S19: an explanation does not answer it', (select t.ans_sql(f ->> 'exposure_no', 'EXPLAINED') from jsonb_array_elements(public.fn_stl_home() -> 'found') f where f ->> 'year' = '2017' and f ->> 'kind' = 'NO_SHARE' limit 1), 'Only an approved share');
do $$ begin perform t.do(t.ystep('2017', x)) from unnest('{PRODUCTION_REVIEW,INVENTORY_REVIEW,ICA_EVIDENCE,CUSTOMS_REVIEW,FINANCE_REVIEW}'::text[]) x; perform t.as_person('approver'); end $$;
select t.refused('V7.1', 'S19: and the report cannot be approved', t.ystep('2017', 'APPROVAL'), 'no approved shares');
select t.as_person('manager');

-- quantities for each import
select t.refused('V7.1', 'the shares must add up to what is accepted', t.share_sql('SO-1', 'LINES', 130, 40), '170 together, and 180');
select t.refused('V7.1', 'no import is left out', t.share_sql('SO-1', 'LINES', 130, null), 'each import');
select t.refused('V7.1', 'a share says what it is based on', t.share_sql('SO-1', 'LINES', 130, 50, '{"basis": " "}'), 'based on');
select t.refused('V7.1', 'and on which paper', t.share_sql('SO-1', 'LINES', 130, 50, '{"reference": ""}'), 'number of the paper');
select t.refused('V7.1', 'one of the two ways has to be chosen', t.share_sql('SO-1', 'BY_USE', 130, 50), 'how the quantity');
reset role;
select t.breaks('write down a share', 'manager', t.share_sql('SO-1', 'LINES', 130, 50), 'cst.order_share_line', '{cst.order_share,cst.order_share_line}');
set role authenticated;
select t.refused('V7.1', 'one share at a time', t.share_sql('SO-1', 'LINES', 120, 60), 'waits for an approval');
select t.ok('V7.1', 'S19: written down alone it changes nothing', t.used17('SA', 'excess') is null and (t.shared_order('SO-1') ->> 'open')::boolean);
select t.refused('V7.1', 'S19: nobody approves the own share', t.shr_step('SO-1', 'APPROVE'), 'Another person');
select t.as_person('approver');
select t.ok('V7.1', 'S19: it waits on the page of approvals', exists (select 1 from jsonb_array_elements(public.fn_approvals() -> 'waiting') w where w ->> 'kind' = 'SHARE' and w ->> 'item' = (t.shr('SO-1')).id::text), (public.fn_approvals() -> 'waiting')::text);
select t.refused('V7.1', 'S19: without the paper it is not approved', t.shr_step('SO-1', 'APPROVE'), 'document of the authority');
select t.decision('ORDER_SHARE', (t.shr('SO-1')).id);
do $$ begin perform public.fn_approval_decide(jsonb_build_object('kind', 'SHARE', 'item', (t.shr('SO-1')).id, 'approve', true)); perform t.as_person('manager'); end $$;
select t.ok('V7.1', 'S19: approved 130 and 50 against 150 and 50 used: 20 and 0 too much', t.used17('SA', 'excess') = 20 and t.used17('SB', 'excess') = 0 and t.used17('SB', 'favourable') = 0, public.fn_fyr_rows('2017-01-01', '2017-12-31')::text);
select t.ok('V7.1', 'S19: the report from before is old now', t.waits_for('2017') like '%REPORT_OLD%', t.waits_for('2017'));
do $$ begin perform t.do(format('select public.fn_fyr_report_make(%L, ''the share'')', t.yr('2017'))); end $$;
select t.ok('V7.1', 'S19: its duty is 2,000 on import A alone, from the day of import A, and the gaps are gone', (t.found_in('2017', 'SA') ->> 'duty')::numeric = 2000 and t.found_in('2017', 'SA') ->> 'registered_on' = '2017-01-10' and t.found_in('2017', 'SB') is null and t.gaps17() = 0, (public.fn_stl_home() -> 'found')::text);

-- in proportion, by weights that are written down
do $$ begin perform t.do(t.share_sql('SO-1', 'PROPORTION', 150, 50)); perform t.decision('ORDER_SHARE', (t.shr('SO-1')).id); end $$;
reset role;
select t.breaks('decide on a share', 'approver', t.shr_step('SO-1', 'APPROVE'), 'cst.order_share', '{cst.order_share}');
set role authenticated;
select t.as_person('approver');
select t.refused('again', 'decide on a share twice', t.shr_step('SO-1', 'APPROVE'), 'does not fit');
do $$ begin perform t.as_person('manager'); perform t.do(format('select public.fn_fyr_report_make(%L, ''in proportion'')', t.yr('2017'))); end $$;
select t.ok('V7.1', 'S19: 180 in proportion are 135 and 45: 15 and 5 too much', t.used17('SA', 'accepted') = 135 and t.used17('SB', 'accepted') = 45 and t.used17('SA', 'excess') = 15 and t.used17('SB', 'excess') = 5);
select t.ok('V7.1', 'S19: together 1,700, each import from its own day', (t.found_in('2017', 'SA') ->> 'duty')::numeric = 1500 and (t.found_in('2017', 'SB') ->> 'duty')::numeric = 200 and t.found_in('2017', 'SB') ->> 'registered_on' = '2017-04-10', (public.fn_stl_home() -> 'found')::text);
select t.ok('V7.1', 'the share before it stays to be read as replaced', (select string_agg(h ->> 'status', ' ' order by (h ->> 'version')::int) = 'REPLACED APPROVED' from jsonb_array_elements(t.shared_order('SO-1') -> 'shares') h), (t.shared_order('SO-1') -> 'shares')::text);
do $$ begin perform t.do(t.share_sql('SO-1', 'PROPORTION', 2, 1.1)); end $$;
select t.ok('V7.1', 'what rounding leaves over goes to the greatest weight and is written down', (select sum((l ->> 'qty')::numeric) = 180 from jsonb_array_elements(t.shared_order('SO-1') #> '{shares,0,lines}') l) and abs((t.shr('SO-1')).residual) < 0.00001, (t.shared_order('SO-1') #> '{shares,0}')::text);
select t.refused('V7.1', 'refusing needs a reason', t.shr_step('SO-1', 'REFUSE'), 'Enter the reason');
do $$ begin perform t.do(t.shr_step('SO-1', 'REFUSE', 'Wrong weights')); end $$;
select t.ok('V7.1', 'a refused share leaves the approved one as it is', t.used17('SA', 'excess') = 15);
select t.refused('V7.1', 'a refused share is finished', t.shr_step('SO-1', 'APPROVE'), 'does not fit');

-- figures that change afterwards end the share
reset role;
update cst.norm set status = 'REPLACED', valid_to = '2017-05-01' where norm_no = 'SN-1';
do $$ begin perform t.accept('SN-2', 'S-FG', 1.7, '2017-05-02', null); end $$;
set role authenticated;
select t.ok('V7.1', 'S19: with other accepted figures the share does not count any more', (t.shared_order('SO-1') ->> 'open')::boolean and t.used17('SA', 'excess') is null, t.shared_order('SO-1')::text);
do $$ begin perform t.do(t.share_sql('SO-1', 'LINES', 120, 50)); perform t.decision('ORDER_SHARE', (t.shr('SO-1')).id); perform t.as_person('approver'); perform t.do(t.shr_step('SO-1', 'APPROVE')); perform t.as_person('manager'); end $$;
select t.ok('V7.1', 'a new one for the new figures does', t.used17('SA', 'excess') = 30 and t.used17('SB', 'excess') = 0);
do $$ begin perform t.do(t.shr_step('SO-1', 'TAKE_BACK', 'The paper was withdrawn')); end $$;
select t.ok('V7.1', 'taken back it is a gap again', (t.shared_order('SO-1') ->> 'open')::boolean);

-- one import with two lots is no shared order
do $$ begin perform t.make('SO-2', 'S-FG', 10, 17, 'SA/1', '2017-07-31'); end $$;
select t.ok('V7.1', 'an order with one import needs no share', t.shared_order('SO-2') is null and t.used17('SA', 'accepted') = 17, public.fn_fyr_rows('2017-01-01', '2017-12-31')::text);
select t.refused('V7.1', 'and takes none', t.rpc('fn_fyr_share_save', jsonb_build_object('order_id', (select l from t.mo('SO-2') l), 'material', 'C-MAT', 'method', 'LINES')), 'several imports');
select t.as_person('warehouse');
select t.refused('V7.1', 'only a manager sees and writes shares', 'select public.fn_fyr_shares(''2017-01-01'', ''2017-12-31'')', 'manager');
select t.as_person('purchaser');
select t.refused('V7.1', 'nor does a purchaser decide on one', t.shr_step('SO-1', 'TAKE_BACK', 'x'), 'manager');
reset role;
select t.refused('V7.1', 'the quantities of a share are never changed', 'update cst.order_share_line set qty = 1', 'only added to|append');
