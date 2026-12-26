-- Extra columns of the Master Data lists: figures that follow the payment term, members that follow the countries.
insert into md.pay (tenant_id, row_key, pay_code, s1_mode, s1_ref, s1_days, s1_pct, s2_mode, s2_ref, s2_days, s2_pct)
select t.id('NILE'), c, c, m1, r1, d1, p1, m2, r2, d2, p2
from (values ('T_ADV', 'WT', 'PIN', 0, 20, 'WT', 'RDY', 0, 80), ('T_CRED', 'WT', 'PIN', 0, 25, 'WT', 'CIN', 30, 75), ('T_LC', 'LC', 'BOL', 90, 100, null, null, null, null))
  x(c, m1, r1, d1, p1, m2, r2, d2, p2);
select t.ok('master columns', 'advance and part before shipment', (select (data->>'ADVANCE_PCT')::numeric = 20 and (data->>'BEFORE_SHIPMENT_PCT')::numeric = 100
  and (data->>'CREDIT_DAYS')::numeric = 0 and data->>'SHORT_NAME' = '20% in advance, 80% when the goods are ready' from public.mdx_rows where row_key = 'T_ADV'));
select t.ok('master columns', 'credit days and their average', (select credit_pct = 75 and credit_days = 30 and average_days = 22.5 from md.pay where row_key = 'T_CRED'));
select t.ok('master columns', 'one instalment by letter of credit', (select payments = 1 and short_name = '100% 90 days after shipment by letter of credit' from md.pay where row_key = 'T_LC'));
update md.pay set s2_days = 60, short_name = 'typed' where row_key = 'T_CRED';
select t.ok('master columns', 'the figures follow a change', (select average_days = 45 and short_name = '25% in advance, 75% 60 days after invoice' from md.pay where row_key = 'T_CRED'));

insert into md.cnt (tenant_id, row_key, cnt_code, cnt_name, trade_blocs) select 'a1000000-0000-0000-0000-000000000001', c, c, c, b
from (values ('XT', 'TBLOC, OTHER'), ('XU', 'TBLOC'), ('XV', null)) x(c, b);
insert into md.coo (tenant_id, row_key, coo_code, coo_name, trade_bloc) values (t.id('NILE'), 'T_COO', 'T_COO', 'Test certificate', 'TBLOC, XV');
select t.ok('master columns', 'members are the countries of the bloc and single countries', (select members = 'XT, XU, XV' from md.coo where row_key = 'T_COO'));
update md.cnt set trade_blocs = null where cnt_code = 'XU';
select t.ok('master columns', 'members follow the countries', (select members = 'XT, XV' from md.coo where row_key = 'T_COO'));

-- Customs facts of a place show in the UN/LOCODE list; an empty value stays away, it is never "no".
insert into md.unl (tenant_id, row_key, unl_code, unl_name, name_ar, cnt_code, customs_office, loading)
values (t.id('NILE'), 'EGZZ1', 'EGZZ1', 'Test port', 'ميناء تجريبي', 'EG', true, null);
select t.ok('master columns', 'a customs office shows, a value not confirmed is empty', (select data->>'CUSTOMS_OFFICE' = 'Y' and data->>'NAME_AR' = 'ميناء تجريبي'
  and data->>'LOADING' is null from public.mdx_rows where row_key = 'EGZZ1'));
