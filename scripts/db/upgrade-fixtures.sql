-- The tests of the older release invent places and codes that are none: a country T1, a port ZZAA1 in Egypt, a document 9999.
-- Since 20261226160000 (rules for Master Data) that is refused, and the move stops there and changes nothing. The lists of the
-- live database were put right before; here the invented ones are, the same way. Used by test-upgrade.sh, before the first count.
insert into md.cnt (tenant_id, row_key, cnt_code, cnt_name)
select distinct on (left(u.unl_code, 2)) u.tenant_id, left(u.unl_code, 2), left(u.unl_code, 2), 'Country of a test port' from md.unl u
where not exists (select 1 from md.cnt c where c.cnt_code = left(u.unl_code, 2));
update md.unl set cnt_code = left(unl_code, 2) where cnt_code <> left(unl_code, 2);
update md.cnt set cnt_code = translate(cnt_code, '0123456789', 'ABCDEFGHIJ') where cnt_code ~ '[0-9]';
update md.doc set und_code = right(und_code, 3) where length(und_code) > 3;
