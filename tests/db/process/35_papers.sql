-- Export support programmes with rates, limit and last day, and licences of an organization in a zone. All of them are invented.
set client_min_messages = warning;
create function t.programme_id(n text) returns uuid language sql stable security definer as $$ select id from cst.support_programme where name = n $$;
create function t.licence_id(n text) returns uuid language sql stable security definer as $$ select id from cst.zone_licence where licence_no = n $$;
create function t.programme(n text, more jsonb default '{}') returns text language sql stable as $$
  select format('select public.fn_programme_save(%L)', jsonb_build_object('name', n, 'source_id', t.qsource('Fund paper'), 'exports_from', current_date - 100, 'exports_to', current_date + 100, 'apply_by', current_date + 30,
    'ceiling', 700, 'currency', 'EGP', 'rates', '[{"sector": "Flour", "hs_prefix": "11.01", "rate_pct": 5}, {"sector": "Steel", "hs_prefix": "72", "rate_pct": 8}]'::jsonb) || more) $$;
create function t.licence(n text, more jsonb default '{}') returns text language sql stable as $$
  select format('select public.fn_zone_licence_save(%L)', jsonb_build_object('licence_no', n, 'regime', 'FREE_ZONE', 'zone_name', 'Test zone', 'activity', 'Milling', 'customs_office', 'Office 1', 'valid_from', current_date - 10, 'valid_to', current_date + 20) || more) $$;
create function t.day_of(k text, w text) returns int language sql as $$ select (d ->> 'days_left')::int from jsonb_array_elements(public.fn_rcv_home() -> 'deadlines') d where d ->> 'kind' = k and d ->> 'what' like w || '%' $$;
create function t.unlicensed(no text) returns text language sql as $$ select max(u ->> 'why') from jsonb_array_elements(public.fn_zone_home() -> 'unlicensed') u where u ->> 'lot_no' = no $$;
create function t.lines_of(ecd text, basis numeric, rate numeric) returns jsonb language sql stable as $$
  select jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('declaration_line_id', t.dline(ecd), 'basis', basis, 'rate_pct', rate))) $$;

-- programmes: only a portal admin, only with a source, and every rate is checked
set role authenticated;
select t.as_person('manager');
select t.refused('no right', 'a manager writes a support programme', t.programme('Wheat 1'), 'Only a portal admin');
select t.as_person('platform');
select public.fn_reg_source_save('{"module": "EDF", "jurisdiction": "EG", "authority": "Fund", "regulation": "Fund paper", "says": "Test"}');
select t.refused('wrong input', 'a support programme without a source', t.programme('Wheat 1', '{"source_id": ""}'), 'legal source');
select t.refused('papers', 'a source of another module', t.programme('Wheat 1', jsonb_build_object('source_id', t.qsource('Checked rule'))), 'legal source');
select t.refused('papers', 'a programme without a name', t.programme(' '), 'Enter the name');
select t.refused('papers', 'a programme without a first day', t.programme('Wheat 1', '{"exports_from": ""}'), 'from which day');
select t.refused('papers', 'a limit without a currency', t.programme('Wheat 1', '{"currency": ""}'), 'currency of the limit');
select t.refused('papers', 'a programme without rates', t.programme('Wheat 1', '{"rates": []}'), 'at least one rate');
select t.refused('papers', 'a rate without a sector', t.programme('Wheat 1', '{"rates": [{"sector": "", "rate_pct": 1}]}'), 'Rate 1: enter the sector');
select t.refused('papers', 'a rate of 0', t.programme('Wheat 1', '{"rates": [{"sector": "A", "rate_pct": 0}]}'), 'Rate 1: enter a rate');
select t.refused('papers', 'a rate above 100', t.programme('Wheat 1', '{"rates": [{"sector": "A", "rate_pct": 101}]}'), 'Rate 1: enter a rate');
select t.refused('papers', 'an HS code of letters', t.programme('Wheat 1', '{"rates": [{"sector": "A", "rate_pct": 1, "hs_prefix": "ab"}]}'), 'Rate 1: an HS code');
select t.refused('papers', 'a sector twice', t.programme('Wheat 1', '{"rates": [{"sector": "A", "rate_pct": 1}, {"sector": "a ", "rate_pct": 2}]}'), 'Rate 2: this sector');
select t.refused('papers', 'a last day before the first', t.programme('Wheat 1', jsonb_build_object('exports_to', current_date - 200)), 'check');
select t.refused('papers', 'a programme that does not exist', t.programme('Wheat 1', jsonb_build_object('id', gen_random_uuid())), 'Programme not found');
reset role;
select t.breaks('save a support programme', 'platform', t.programme('Wheat 1'), 'cst.support_rate', '{cst.support_programme,cst.support_rate}');
set role authenticated;
select t.as_person('platform');
do $$ begin perform t.do(t.programme('Wheat 1', jsonb_build_object('id', t.programme_id('Wheat 1')))); end $$;
select t.ok('again', 'saving a support programme twice keeps one', (select count(*) = 1 from cst.support_programme) and (select count(*) = 2 from cst.support_rate));
select t.refused('papers', 'the same name in other letters', t.programme(' WHEAT 1'), 'already a programme');

-- claims: rate, day, limit and last day
select t.as_person('manager');
do $$ begin perform t.export('P-X1', 100, 200); perform t.export('P-X2', 100, 200); perform t.export('P-X3', 100, 200, jsonb_build_object('released_at', current_date - 200, 'lodged_at', current_date - 210)); end $$;
select t.ok('works', 'a manager sees the support programme and its rates', (select jsonb_array_length(g -> 'rates') = 2 and g ->> 'verified_on' is null from jsonb_array_elements(public.fn_rcv_home() -> 'programmes') g where g ->> 'name' = 'Wheat 1'));
select t.refused('papers', 'a rate of another sector', t.edf('P-1', 'P-X1', 10000, 8, '{"programme": "Wheat 1"}'), 'Line 1: the programme has no rate of 8');
select t.refused('papers', 'a rate that nobody wrote, and the name in small letters', t.edf('P-1', 'P-X1', 10000, 6, '{"programme": "wheat 1 "}'), 'Line 1: the programme has no rate of 6');
select t.refused('papers', 'an export of before the programme', t.edf('P-1', 'P-X3', 10000, 5, '{"programme": "Wheat 1"}'), 'Line 1: the programme is for exports released from');
do $$ begin perform t.do(t.edf('P-1', 'P-X1', 10000, 5, '{"programme": "wheat 1"}')); end $$;
select t.ok('papers', 'the claim takes the programme, its name and its source', (select programme = 'Wheat 1' and programme_id = t.programme_id('Wheat 1') and source_id = t.qsource('Fund paper') from cst.claim where claim_no = 'P-1'));
select t.refused('papers', 'a second claim goes above the limit of 700', t.edf('P-2', 'P-X2', 4001, 5, '{"programme": "Wheat 1"}'), 'P-1, P-2 would ask for 700.05');
do $$ begin perform t.do(t.edf('P-2', 'P-X2', 4000, 5, '{"programme": "Wheat 1"}')); end $$;
select t.ok('papers', 'up to the limit it is saved', (select sum(l.amount) = 700 from cst.claim_line l join cst.claim c on c.id = l.claim_id where c.claim_no in ('P-1', 'P-2')));
do $$ begin perform t.do(t.edf('P-OLD', 'P-X3', 100, 3, '{"programme": "A name that is not in the list"}')); end $$;
select t.ok('papers', 'a programme that is not in the list is typed as before', (select programme_id is null from cst.claim where claim_no = 'P-OLD'));
select t.ok('papers', 'the last day of the programme is a deadline', t.day_of('PROGRAMME', 'Wheat 1') = 30, t.day_of('PROGRAMME', 'Wheat 1')::text);
select t.as_person('platform');
select t.refused('papers', 'new rates while a claim uses them', t.programme('Wheat 1', jsonb_build_object('id', t.programme_id('Wheat 1'), 'rates', '[{"sector": "Flour", "rate_pct": 9}]'::jsonb)), 'A claim uses this programme');
select t.refused('papers', 'a lower limit while a claim uses it', t.programme('Wheat 1', jsonb_build_object('id', t.programme_id('Wheat 1'), 'ceiling', 1)), 'A claim uses this programme');
do $$ begin perform t.do(t.programme('Wheat 1', jsonb_build_object('id', t.programme_id('Wheat 1'), 'apply_by', current_date - 1))); end $$;
select t.as_person('manager');
select t.ok('papers', 'the last day can change, and it stays a deadline while a claim is not sent', t.day_of('PROGRAMME', 'Wheat 1') = -1);
do $$ begin perform t.do(t.step('P-1', 'REVIEW')); perform t.as_person('approver'); perform t.do(t.step('P-1', 'APPROVE', '{"note": "Test"}')); end $$;
select t.allow(t.claim_id('P-1'));
select t.refused('papers', 'a claim is sent too late without a reason', t.step('P-1', 'SUBMIT', '{"reference": "R-1"}'), 'Enter why the claim is sent later');
do $$ begin perform t.allow(t.claim_id('P-1')); perform t.do(t.step('P-1', 'SUBMIT', '{"reference": "R-1", "note": "The office asked for it"}')); end $$;
select t.ok('papers', 'with a reason it is sent', (select status = 'SUBMITTED' from cst.claim where claim_no = 'P-1'));
do $$ begin perform t.do(t.step('P-1', 'DECIDE', '{"amount": 300, "rejected": 200, "reference": "D-1"}')); perform t.export('P-X4', 100, 200); perform t.do(t.edf('P-3', 'P-X4', 4000, 5, '{"programme": "Wheat 1"}')); end $$;
select t.ok('papers', 'what the authority refused is free again under the limit', (select count(*) = 1 from cst.claim where claim_no = 'P-3'));
select t.as_person('platform');
select t.refused('papers', 'a limit in a currency that is not the one of the claim', t.programme('Wheat 1', jsonb_build_object('id', t.programme_id('Wheat 1'), 'currency', 'USD')), 'A claim uses this programme');
do $$ begin perform t.do(t.programme('Dollar', '{"currency": "USD"}')); perform t.do(t.pair('EDF', 'FZN', 'REVIEW'));
  perform t.do(t.programme('No zones', '{"without_zones": true, "ceiling": "", "rates": [{"sector": "All", "rate_pct": 2}]}')); end $$;
select t.as_person('manager');
select t.refused('papers', 'a claim in another currency than the limit', t.edf('P-4', 'P-X4', 100, 5, '{"programme": "Dollar"}'), 'The limit of the programme Dollar is in USD');

-- goods of a zone and a programme that leaves them out, whichever comes first
do $$ declare s text := (select z.site_code from goods_services.lot z where z.customs_regime = 'FREE_ZONE' limit 1); begin
  perform t.import('P-Z', 100, 100, '{"regime": "FREE_ZONE"}'); perform t.into_site('P-Z', s); perform t.export('P-X5', 50, 100); perform t.export('P-X6', 50, 100);
  perform t.do(t.used_sql(50, 'P-Z/1', 'P-X5')); perform t.do(t.edf('P-6', 'P-X6', 100, 2, '{"programme": "No zones"}')); end $$;
select t.refused('papers', 'support for an export with goods of a zone', t.edf('P-5', 'P-X5', 100, 2, '{"programme": "No zones"}'), 'leaves out exports from a zone');
select t.refused('papers', 'goods of a zone into an export with that support', t.used_sql(50, 'P-Z/1', 'P-X6'), 'leaves out exports from a zone');
select t.ok('papers', 'the refused goods stay in the zone', t.balance('P-Z') = 50, t.balance('P-Z')::text);

-- licences
select t.ok('papers', 'goods in a zone without a licence are named', t.unlicensed('P-Z/1') = 'NO_LICENCE', t.unlicensed('P-Z/1'));
select t.refused('wrong input', 'a zone licence without its number', t.licence(' '), 'Enter the number');
select t.refused('papers', 'a licence without a zone', t.licence('L-1', '{"regime": "BONDED"}'), 'Choose the zone');
select t.refused('papers', 'a licence without a first day', t.licence('L-1', '{"valid_from": ""}'), 'from which day');
select t.refused('papers', 'a licence that ends before it starts', t.licence('L-1', jsonb_build_object('valid_to', current_date - 20)), 'check');
select t.refused('papers', 'a licence for goods that are not in the list', t.licence('L-1', '{"goods": ["NOTHING"]}'), 'not in your list');
select t.refused('papers', 'a licence that does not exist', t.licence('L-1', jsonb_build_object('id', gen_random_uuid())), 'Licence not found');
reset role;
select t.breaks('save a zone licence', 'manager', t.licence('L-1', '{"goods": ["C-OUT"]}'), 'cst.zone_licence_goods', '{cst.zone_licence,cst.zone_licence_goods}');
set role authenticated;
select t.as_person('manager');
select t.ok('papers', 'a licence for other goods does not cover them', t.unlicensed('P-Z/1') = 'NOT_NAMED', t.unlicensed('P-Z/1'));
do $$ begin perform t.do(t.licence('L-1', jsonb_build_object('id', t.licence_id('L-1'), 'goods', '["C-OUT", "C-MAT", "C-MAT"]'::jsonb))); end $$;
select t.ok('works', 'the zone licence covers the goods it names', t.unlicensed('P-Z/1') is null and (select count(*) = 2 from cst.zone_licence_goods), t.unlicensed('P-Z/1'));
select t.refused('again', 'the same zone licence twice', t.licence('L-1'), 'already have a licence');
select t.ok('papers', 'the last day of the licence is a deadline', t.day_of('LICENCE', 'L-1') = 20, t.day_of('LICENCE', 'L-1')::text);
do $$ begin perform t.do(t.licence('L-2', jsonb_build_object('valid_from', current_date + 21, 'valid_to', current_date + 400))); end $$;
select t.ok('papers', 'a licence that follows takes the deadline over', t.day_of('LICENCE', 'L-1') is null and t.day_of('LICENCE', 'L-2') = 400);
select t.as_person('purchaser');
select t.refused('no right', 'an internal user writes a zone licence', t.licence('L-3'), 'Only a manager');
select t.ok('papers', 'an internal user reads no licence and no programme', (select count(*) = 0 from cst.zone_licence) and (select count(*) = 0 from cst.support_programme) and (select count(*) = 0 from cst.support_rate) and (select count(*) = 0 from cst.zone_licence_goods));
select t.as_person('other_manager');
select t.ok('papers', 'another organization reads no licence of this one', (select count(*) = 0 from cst.zone_licence) and (select count(*) = 0 from cst.zone_licence_goods) and (select count(*) = 3 from cst.support_programme));
select t.refused('papers', 'nor changes it', t.licence('L-1', jsonb_build_object('id', t.licence_id('L-1'))), 'not found|switched off');
reset role;
