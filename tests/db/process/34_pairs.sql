-- One import in every module at once (programme V5.0, scenario 9), and which regimes, claims and assessments go together.
set client_min_messages = warning;
create function t.pair(a text, b text, answer text, more jsonb default '{}') returns text language sql stable security definer as $$
  select format('select public.fn_pair_save(%L)', jsonb_build_object('id', (select id from cst.regime_pair where module_a = a and module_b = b), 'answer', answer, 'why', 'Test', 'source_id', t.qsource('Checked rule')) || more) $$;
create function t.shared(no text) returns jsonb language sql as $$ select x from jsonb_array_elements(public.fn_pair_home() -> 'exports') x where x ->> 'declaration_no' = no $$;
create function t.uses(no text) returns text language sql as $$ select string_agg(u ->> 'module', ' ' order by u ->> 'module') from jsonb_array_elements(t.shared(no) -> 'uses') u $$;
create function t.landed(no text, k text) returns numeric language sql as $$ select sum((l ->> k)::numeric) from jsonb_array_elements(public.fn_lcm_file(no) -> 'lots') l $$;
create function t.moves(lot text) returns bigint language sql stable security definer as $$ select count(*) from goods_services.export_consumption_alloc where input_lot = lot $$;

set role authenticated;
select t.as_person('manager');
-- 100 kg for 100 USD (5,000 EGP) with 500 EGP of duty paid and 1,000 EGP of freight, all of it in one export of 200 USD (10,000 EGP)
do $$ begin
  perform t.import('S-1', 100, 100); perform t.do(t.paid_sql('S-1', 500)); perform t.do(t.receive_no('S-1')); perform t.do(t.cost('S-1', 'FREIGHT', 1000));
  perform t.export('S-X1', 100, 200); perform t.do(t.used_sql(100, 'S-1/1', 'S-X1')); end $$;
select t.ok('V5.0', '9: the export used the material once', t.balance('S-1') = 0 and t.moves('S-1/1') = 1, t.balance('S-1')::text);
select t.ok('V5.0', '9: the landed cost has the goods, the freight and the duty once', t.landed('S-1', 'total') = 6500, t.landed('S-1', 'total')::text);
do $$ begin
  perform t.do(t.proof('S-EUR', jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('consumption_id', t.used_by('S-X1'), 'quantity', 100, 'ex_works', 10000)))));
  perform t.do(t.drw('S-DB', 'S-1', 500)); perform t.do(t.edf('S-EDF', 'S-X1', 10000, 5));
  perform t.do(t.qentry(-10, 'EXPORT', 'S-Q', 200, jsonb_build_object('declaration_line_id', t.dline('S-X1')))); end $$;
select t.ok('V5.0', '9: origin, duty back, export support, the zone and the landed cost use the same export', t.uses('S-X1') = 'COO DRW EDF LCM QIZ', t.shared('S-X1')::text);
select t.ok('V5.0', '9: and still nothing more left the stock', t.balance('S-1') = 0 and t.moves('S-1/1') = 1);
select t.ok('V5.0', '9: a claim that is not paid yet does not change the landed cost', t.landed('S-1', 'total') = 6500, t.landed('S-1', 'total')::text);
do $$ begin perform t.export('S-X2', 100, 200); perform t.do(t.used_sql(1, 'S-1/1', 'S-X2')); end $$;
select t.ok('V5.0', '9: a second export that asks for the same lot gets another one: the lot is used up', t.moves('S-1/1') = 1 and t.balance('S-1') = 0, t.moves('S-1/1')::text);
select t.refused('V5.0', '9: nor its duty into a second claim', t.drw('S-DB2', 'S-1', 1), 'would ask for');
select t.refused('V5.0', '9: nor the value of the export into the programme again', t.edf('S-EDF2', 'S-X1', 1, 5), 'would use');
select t.refused('V5.0', '9: nor the export into another period of the zone', t.qentry(-200, 'EXPORT', 'S-Q2', 200, jsonb_build_object('declaration_line_id', t.dline('S-X1'))), '.');
select t.ok('pairs', 'pairs without a legal source are named, and landed cost is none of them', (select count(*) = 6 and bool_and(p ->> 'answer' = 'REVIEW') from jsonb_array_elements(t.shared('S-X1') -> 'pairs') p), t.shared('S-X1') ->> 'pairs');
select t.ok('pairs', 'every two of the eight modules have an answer', jsonb_array_length(public.fn_pair_home() -> 'pairs') = 28);

-- the answers: a portal admin, and never one in law without its source
select t.refused('no right', 'a manager changes which regimes go together', t.pair('EDF', 'FZN', 'EXCLUSIVE'), 'Only a portal admin');
select t.as_person('platform');
select t.refused('wrong input', 'an answer in law without a source', t.pair('EDF', 'FZN', 'EXCLUSIVE', '{"source_id": ""}'), 'legal source');
select t.refused('pairs', 'an answer without a reason', t.pair('EDF', 'FZN', 'REVIEW', '{"why": " "}'), 'Enter the reason');
select t.refused('pairs', 'an answer that does not exist', t.pair('EDF', 'FZN', 'MAYBE'), 'Choose an answer');
reset role;
select t.breaks('say which regimes go together', 'platform', t.pair('EDF', 'FZN', 'EXCLUSIVE'), 'cst.regime_pair', '{cst.regime_pair}');
set role authenticated;
do $$ begin perform t.do(t.pair('EDF', 'FZN', 'EXCLUSIVE')); end $$;
select t.ok('again', 'the same answer twice changes nothing', (select answer = 'EXCLUSIVE' from cst.regime_pair where module_a = 'EDF' and module_b = 'FZN') and (select count(*) = 28 from cst.regime_pair));

-- what excludes each other is refused, whichever comes second (invented: export support against a free zone)
select t.as_person('manager');
do $$ declare s text := (select z.site_code from goods_services.lot z where z.customs_regime = 'FREE_ZONE' limit 1); begin
  perform t.import('S-Z', 100, 100, '{"regime": "FREE_ZONE"}'); perform t.into_site('S-Z', s); perform t.export('S-X3', 50, 100); perform t.export('S-X4', 50, 100);
  perform t.do(t.used_sql(50, 'S-Z/1', 'S-X3')); perform t.do(t.edf('S-E4', 'S-X4', 100, 5)); end $$;
select t.refused('pairs', 'support for an export with goods of a free zone', t.edf('S-E3', 'S-X3', 100, 5), 'cannot use both: EDF');
select t.refused('pairs', 'and goods of a free zone into an export with support', t.used_sql(50, 'S-Z/1', 'S-X4'), 'cannot use both: EDF');
select t.ok('works', 'the refused goods stay in the zone', t.balance('S-Z') = 50, t.balance('S-Z')::text);
do $$ begin perform t.do(t.step('S-E4', 'CANCEL', '{"note": "Test"}')); perform t.do(t.used_sql(50, 'S-Z/1', 'S-X4')); end $$;
select t.ok('pairs', 'without the claim the goods can go', t.balance('S-Z') = 0);

select t.as_person('purchaser');
select t.refused('pairs', 'an internal user does not open the list', 'select public.fn_pair_home()', 'for the Logistics Manager');
select t.as_person('other_manager');
select t.ok('pairs', 'another organization sees the list and no exports of this one', public.fn_pair_home() -> 'exports' = '[]' and jsonb_array_length(public.fn_pair_home() -> 'pairs') = 28);
reset role;
