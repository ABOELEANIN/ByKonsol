-- Document types: the list DOCUMENT TYPE also holds the CargoX document types and the UN codes; DOC_LIST tells them apart.
set session_replication_role = replica;
insert into md.doc (tenant_id, row_key, doc_code, doc_list, doc_name, und_code, und_name, cxd_code, cxd_name, aci_eg)
select 'a1000000-0000-0000-0000-000000000001', c, c, l, n, u, un, x, xn, a
from (values ('T_BL', 'Main list', 'Test bill', '9705', 'UN test bill', 'T_BLC', 'CargoX test bill', 'M'),
             ('T_EBL', 'CargoX list', 'Test e-bill', '9705', 'UN test bill', 'T_EBL', 'Test e-bill', null),
             ('UN9999', 'UN list', 'Test code', '9999', 'Test code', null, null, null)) x(c, l, n, u, un, x, xn, a);
reset session_replication_role;

select t.ok('documents', 'one row shows the own, UN and CargoX names', (select data->>'DOC_NAME' = 'Test bill' and data->>'UND_NAME' = 'UN test bill' and data->>'CXD_NAME' = 'CargoX test bill' and data->>'ACI_EG' = 'M' from public.mdx_rows where row_key = 'T_BL'));
select t.ok('documents', 'the three lists are told apart', (select count(distinct data->>'DOC_LIST') = 3 from public.mdx_rows where row_key in ('T_BL', 'T_EBL', 'UN9999')));
select t.ok('documents', 'the separate lists are gone', to_regclass('md.und') is null and to_regclass('md.cxd') is null and not exists (select 1 from md.name_lists() where code in ('UND', 'CXD')));
