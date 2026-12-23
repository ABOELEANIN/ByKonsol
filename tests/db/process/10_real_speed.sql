-- The speed that people really get: only counts, only checked values, only for Portal Admins to read.
set role authenticated;
select t.as_person('purchaser');
select t.ok('speed', 'measurements are counted per time range', public.fn_real_speed_add('[{"kind":"page","name":"/shipments/[id]","metric":"LCP","value":1200},
  {"kind":"page","name":"/shipments/[id]","metric":"LCP","value":1250},{"kind":"page","name":"/shipments/[id]","metric":"LCP","value":900},{"kind":"page","name":"/shipments/[id]","metric":"LCP","value":3900}]') = 3);
select t.ok('speed', 'wrong values are left out', public.fn_real_speed_add('[{"kind":"page","name":"<script>","metric":"LCP","value":1},{"kind":"page","name":"/x","metric":"NAME","value":1},
  {"kind":"api","name":"/x","metric":"LCP","value":1},{"kind":"page","name":"/x","metric":"LCP","value":-5},{"kind":"page","name":"/x","metric":"LCP","value":"1"},{"kind":"page"}, 7]') = 0);
select t.ok('speed', 'and anything that is not a list', public.fn_real_speed_add('{"a": 1}') = 0 and public.fn_real_speed_add(null) = 0);
select t.ok('speed', 'a Portal Customer does not read them', not exists (select 1 from public.fn_real_speed()));
select t.refused('speed', 'nobody reads the table itself', 'select * from audit.real_speed', 'permission denied');
reset role;
insert into t.ids values ('nobody', gen_random_uuid());
set role authenticated;
select t.as_person('nobody');
select t.ok('speed', 'somebody without an account counts nothing', public.fn_real_speed_add('[{"kind":"page","name":"/x","metric":"LCP","value":1}]') = 0);
select t.as_person('platform');
select t.ok('speed', 'a Portal Admin sees within what time 3 of 4 pages were shown', (select (n, within_ms, good_ms, good_share) = (4, 1300, 2500, 75) from public.fn_real_speed() where name = '/shipments/[id]'));
reset role;
select t.ok('speed', 'the table has no column for a person', not exists (select 1 from information_schema.columns where table_schema = 'audit' and table_name = 'real_speed' and column_name ~ 'user|tenant|org|actor|person'));
insert into audit.real_speed (kind, name, metric, upto) select 'page', '/made-up-' || g, 'LCP', 10 from generate_series(1, 500) g;
set role authenticated;
select t.as_person('purchaser');
select t.ok('speed', 'made-up names do not fill the table', public.fn_real_speed_add('[{"kind":"page","name":"/one-more","metric":"LCP","value":1}]') = 0);
reset role;
