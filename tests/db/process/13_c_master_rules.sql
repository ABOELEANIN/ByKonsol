-- Rules of the Master Data lists: links between lists, the form of a code, retired codes, real dates, the rate of each day.
select t.refused('master rules', 'a place in a country that does not exist', $$insert into md.unl (tenant_id, row_key, unl_code, unl_name, cnt_code)
  values (t.id('BYK'), 'QQZZ1', 'QQZZ1', 'Nowhere', 'QQ')$$, 'unl_cnt_code_fkey');
select t.refused('master rules', 'a place code of another country', $$insert into md.unl (tenant_id, row_key, unl_code, unl_name, cnt_code)
  values (t.id('BYK'), 'FRZZ1', 'FRZZ1', 'Wrong', 'EG')$$, 'unl_code_form_check');
select t.refused('master rules', 'a country with a currency that does not exist', $$update md.cnt set cur_code = 'QQQ' where cnt_code = 'EG'$$, 'cnt_cur_code_fkey');
select t.refused('master rules', 'a country code of three letters', $$insert into md.cnt (tenant_id, row_key, cnt_code, cnt_name)
  values ('a1000000-0000-0000-0000-000000000001', 'EGY', 'EGY', 'Egypt')$$, 'cnt_code_form_check');
select t.refused('master rules', 'an HS code with letters', $$update md.hsc set hsc_code = '11O100' where hsc_code = '110100'$$, 'hsc_code_form_check');
select t.refused('master rules', 'a code that ends before it starts', $$update md.cur set valid_from = '2026-02-01', valid_to = '2026-01-01' where cur_code = 'EGP'$$, 'cur_valid_dates_check');

-- The rate of each day stays when the next one comes.
update md.cur set rate_to_egp = 51, latest_fx_date = '2026-01-11' where cur_code = 'XTA';
update md.cur set rate_to_egp = 53, latest_fx_date = '2026-01-12' where cur_code = 'XTA';
update md.cur set rate_to_egp = 52 where cur_code = 'XTA';
select t.ok('master rules', 'the rate of each day is kept, a correction of the day replaces it',
  (select array_agg(rate_to_egp order by rate_date) = array[51, 52]::numeric[] from md.cur_rate where cur_code = 'XTA'));
select t.ok('master rules', 'a list shows a date as year, month, day', (select data ->> 'LATEST_FX_DATE' = '2026-01-12' from public.mdx_rows where row_key = 'XTA'));

-- A list writes an empty link and an empty date as no value; a retired code is found by its key, not offered.
insert into public.mdx_tables (code, title, grp, cols, key_cols, scope, access) values ('XRT', 'Retired test', 'Test',
  '[{"n":"XRT_CODE","t":"text"},{"n":"XRT_NAME","t":"text"},{"n":"CNT_CODE","t":"text","ref":"CNT"},{"n":"VALID_FROM","t":"date"},{"n":"ACTIVE","t":"yesno"}]',
  array['XRT_CODE'], 'portal', '{"lm":"R","ext":"R","int":"R"}');
insert into public.mdx_rows (table_id, tenant_id, row_key, data)
select m.id, 'a1000000-0000-0000-0000-000000000001', d ->> 'XRT_CODE', d from public.mdx_tables m, (values
  ('{"XRT_CODE":"XR1","XRT_NAME":"Used","CNT_CODE":"","VALID_FROM":"","ACTIVE":"Y"}'::jsonb), ('{"XRT_CODE":"XR2","XRT_NAME":"Not said","VALID_FROM":"2026-05-01"}'),
  ('{"XRT_CODE":"XR3","XRT_NAME":"Retired","ACTIVE":"N"}')) x (d) where m.code = 'XRT';
select t.ok('master rules', 'an empty link and an empty date are no value', (select cnt_code is null and valid_from is null from md.xrt where row_key = 'XR1'));
select t.ok('master rules', 'a date column holds a date', (select pg_typeof(valid_from) = 'date'::regtype and valid_from = '2026-05-01' from md.xrt where row_key = 'XR2'));
set role authenticated;
select t.as_person('manager');
select t.ok('master rules', 'a retired code is not offered', (select array_agg(row_key order by row_key) = array['XR1', 'XR2'] from public.mdx_lookup('XRT')));
select t.ok('master rules', 'a record that has a retired code still shows it', (select count(*) = 1 from public.mdx_lookup('XRT', p_key => 'XR3')));
reset role;
