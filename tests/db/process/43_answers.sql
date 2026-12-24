-- Extra months stand on a decree or an approval, and a shortage in a free zone is accepted only with its paper (programme V5.0).
set client_min_messages = warning;
update goods_services.entitlement_scheme set max_extension_months = 12 where scheme_code in ('EG-DRW', 'EG-TAD');
create function t.longer(icd text, n numeric, more jsonb default '{}') returns text language sql stable as $$ select format('select public.fn_rcv_extension_save(%L)',
  jsonb_strip_nulls(jsonb_build_object('item_code', 'C-MAT', 'lot_no', icd || '/1', 'months', n, 'approved_on', current_date - 1, 'reference', 'DECREE-1') || more)) $$;
create function t.shorter(icd text, note text default 'wrong lot') returns text language sql stable security definer as $$
  select format('select public.fn_rcv_extension_undo(%s, %L)', max(id), note) from goods_services.lot_period_extension where lot_no = icd || '/1' and reverses_id is null $$;
create function t.lot_long(icd text) returns jsonb language sql as $$ select x from jsonb_array_elements(public.fn_rcv_extensions() -> 'lots') x where x ->> 'lot_no' = icd || '/1' $$;

create function t.short_sql(counted numeric, more jsonb) returns text language sql stable as $$
  select t.zone('period_save', jsonb_build_object('id', t.period('FREE_ZONE', current_date - 30), 'lines', jsonb_build_array(jsonb_build_object('item_code', 'C-MAT', 'lot_no', 'GL-3/1', 'counted', counted, 'reason', 'Dried out') || more))) $$;
create function t.ica_report(qty numeric, more jsonb default '{}') returns jsonb language sql immutable as $$ select jsonb_strip_nulls(jsonb_build_object('accepted_as', 'LOSS_REPORT', 'accepted_qty', qty, 'accepted_pct', 4, 'accepted_ref', 'ICA-7') || more) $$;
create function t.lot_end(icd text) returns date language sql stable security definer as $$ select b.deadline from goods_services.custody_balance b where b.lot_no = icd || '/1' $$;

set role authenticated;
select t.as_person('manager');
do $$ begin
  -- released 20 months ago: the 18 months of the law are over, the export of a month ago came too late
  perform t.import('GL-1', 100, 2000, jsonb_build_object('released_at', (current_date - interval '20 months')::date, 'lodged_at', (current_date - interval '20 months')::date - 5)); perform t.do(t.receive_no('GL-1')); perform t.do(t.paid_sql('GL-1', 1000));
  perform t.export('GLX-1', 100, 900, jsonb_build_object('released_at', current_date - 30, 'lodged_at', current_date - 31)); perform t.do(t.used_sql(50, 'GL-1/1', 'GLX-1'));
  perform t.import('GL-2', 100, 2000, jsonb_build_object('regime', 'TEMP_ADMISSION')); perform t.do(t.receive_no('GL-2'));
  perform t.import('GL-3', 100, 2000, jsonb_build_object('regime', 'FREE_ZONE')); perform t.into_site('GL-3', 'WH1');
end $$;
select t.ok('extra months', 'an export after the last day proves nothing', (t.pick('DRW', 'GL-1') ->> 'entitled')::numeric = 0, t.pick('DRW', 'GL-1')::text);
select t.refused('wrong input', 'drawback without the decree', t.longer('GL-1', 6, '{"reference": " "}'), 'decree of the Minister of Finance');
select t.refused('wrong input', 'temporary admission without the approval', t.longer('GL-2', 6, '{"approved_on": ""}'), 'approval of customs');
select t.refused('wrong input', 'half a month', t.longer('GL-1', 1.5), 'whole months');
select t.refused('wrong input', 'no months', t.longer('GL-1', 0), 'whole months');
select t.refused('extra months', 'a decree of tomorrow', t.longer('GL-1', 1, jsonb_build_object('approved_on', current_date + 1)), 'in the future');
select t.refused('extra months', 'more than the law allows', t.longer('GL-1', 13), 'allows 12 more months');
select t.refused('extra months', 'a lot in a free zone has no such period', t.longer('GL-3', 1), 'period can be longer');
reset role;
select t.breaks('add extra months', 'manager', t.longer('GL-1', 6), 'goods_services.lot_period_extension', '{goods_services.lot_period_extension}');
set role authenticated;
select t.ok('extra months', 'with 6 months more the export is in time: 500 of 1,000', (t.pick('DRW', 'GL-1') ->> 'entitled')::numeric = 500, t.pick('DRW', 'GL-1')::text);
select t.ok('extra months', 'the last day moves and 6 months are left', (select (x ->> 'left')::int = 6 and (x ->> 'last_day')::date > current_date from t.lot_long('GL-1') x), t.lot_long('GL-1')::text);
select t.refused('extra months', 'all together never more than 12', t.longer('GL-1', 7), 'allows 6 more months');
do $$ begin perform t.do(t.drw('GLB-1', 'GL-1', 500)); end $$;
select t.refused('extra months', 'months that a claim stands on stay', t.shorter('GL-1'), 'would ask for');
do $$ begin perform t.do(t.step('GLB-1', 'CANCEL', '{"note": "test"}')); end $$;
select t.refused('wrong input', 'take extra months back without a reason', t.shorter('GL-1', ' '), 'Enter the reason');
reset role;
select t.breaks('take extra months back', 'manager', t.shorter('GL-1'), 'goods_services.lot_period_extension', '{goods_services.lot_period_extension}');
set role authenticated;
select t.ok('extra months', 'taken back, the export is late again and 12 months are left', (t.pick('DRW', 'GL-1') ->> 'entitled')::numeric = 0 and (t.lot_long('GL-1') ->> 'left')::int = 12, t.lot_long('GL-1')::text);
select t.ok('extra months', 'the row and the reason stay', exists (select 1 from jsonb_array_elements(public.fn_rcv_extensions() -> 'extensions') e where (e ->> 'undone')::boolean and e ->> 'why' = 'wrong lot'));
select t.refused('again', 'take the same months back twice', t.shorter('GL-1'), 'already taken back');
do $$ begin perform t.do(t.longer('GL-2', 3, '{"reference": "Approval 5"}')); end $$;
select t.ok('extra months', 'temporary admission moves its deadline too', t.lot_end('GL-2') = (t.lot_long('GL-2') ->> 'last_day')::date, t.lot_long('GL-2')::text);
select t.refused('extra months', 'nobody writes past the page', 'insert into goods_services.lot_period_extension (organization_uid, item_code, lot_no, scheme_code, months, approved_on, reference) select organization_uid, item_code, lot_no, ''EG-DRW'', 1, current_date, ''x'' from goods_services.lot limit 1', 'permission denied');
select t.as_person('purchaser');
select t.refused('extra months', 'only a manager reads them', 'select public.fn_rcv_extensions()', 'for the Logistics Manager');
select t.refused('no right', 'an internal user adds extra months', t.longer('GL-2', 1), 'Only a manager');
select t.refused('no right', 'an internal user takes extra months back', t.shorter('GL-2'), 'Only a manager');
select t.as_person('other_manager');
select t.refused('extra months', 'another organization takes nothing back', t.shorter('GL-2'), 'Not found|switched off');

-- a shortage in the free zone
select t.as_person('manager');
select t.refused('zones', 'a shortage accepted without its paper', t.short_sql(90, t.ica_report(4, '{"accepted_ref": " "}')), 'number of the paper');
select t.refused('zones', 'a report without its share of loss', t.short_sql(90, t.ica_report(4, '{"accepted_pct": ""}')), 'share of loss');
select t.refused('zones', 'a share above 100', t.short_sql(90, t.ica_report(4, '{"accepted_pct": 101}')), 'share of loss');
select t.refused('zones', 'nothing accepted', t.short_sql(90, t.ica_report(0)), 'how much of the shortage');
select t.refused('zones', 'another reason', t.short_sql(90, t.ica_report(4, '{"accepted_as": "OTHER"}')), 'why the shortage');
do $$ begin perform t.do(t.zone('period_save', jsonb_build_object('id', t.period('FREE_ZONE', current_date - 30), 'lines', (select jsonb_agg(x || jsonb_build_object('counted', x -> 'book')) from jsonb_array_elements(public.fn_zone_period_lines(t.period('FREE_ZONE', current_date - 30))) x))));
  perform t.do(t.short_sql(90, t.ica_report(11))); perform t.as_person('approver'); end $$;
select t.refused('zones', 'no paper covers more than what is missing', t.close_sql(current_date - 30), 'more is accepted than is missing');
select t.as_person('manager');
do $$ begin perform t.do(t.short_sql(90, t.ica_report(4))); end $$;
select t.ok('zones', 'the accepted part, its paper and the duty of one unit are with the lot', (select (x ->> 'accepted_qty')::numeric = 4 and x ->> 'accepted_ref' = 'ICA-7' and (x ->> 'book')::numeric = 100 and x ? 'duty_each' from t.ledger(current_date - 30, 'GL-3/1') x), t.ledger(current_date - 30, 'GL-3/1')::text);
do $$ begin perform t.do(t.short_sql(90, '{"accepted_as": "EVAPORATION", "accepted_qty": 10, "accepted_pct": 4, "accepted_ref": "Note 3"}')); end $$;
select t.ok('zones', 'evaporation has no share of a report', (select x ->> 'accepted_as' = 'EVAPORATION' and x ->> 'accepted_pct' is null from t.ledger(current_date - 30, 'GL-3/1') x));
select t.as_person('approver');
do $$ begin perform t.do(t.close_sql(current_date - 30)); end $$;
select t.ok('zones', 'the closed period keeps it', (select (x ->> 'accepted_qty')::numeric = 10 from t.ledger(current_date - 30, 'GL-3/1') x));
select t.as_person('manager');
do $$ begin perform t.do(format('select public.fn_zone_period_reopen(%L, ''one more lot'')', t.period('FREE_ZONE', current_date - 30))); perform t.do(t.short_sql(100, '{}')); end $$;
reset role;
