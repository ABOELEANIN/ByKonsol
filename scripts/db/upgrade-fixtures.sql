-- The tests of the older release invent places and codes that are none: a country T1, a port ZZAA1 in Egypt, a document 9999.
-- Since 20261226160000 (rules for Master Data) that is refused, and the move stops there and changes nothing. The lists of the
-- live database were put right before; here the invented ones are, the same way. Used by test-upgrade.sh, before the first count.
insert into md.cnt (tenant_id, row_key, cnt_code, cnt_name)
select distinct on (left(u.unl_code, 2)) u.tenant_id, left(u.unl_code, 2), left(u.unl_code, 2), 'Country of a test port' from md.unl u
where not exists (select 1 from md.cnt c where c.cnt_code = left(u.unl_code, 2));
update md.unl set cnt_code = left(unl_code, 2) where cnt_code <> left(unl_code, 2);
update md.cnt set cnt_code = translate(cnt_code, '0123456789', 'ABCDEFGHIJ') where cnt_code ~ '[0-9]';
update md.doc set und_code = right(und_code, 3) where length(und_code) > 3;
-- 19_organization_window.sql and others of that release give rights to roles that they never enter (their triggers are off), and a
-- copy with such rows cannot be restored. On the live database every link was followed on 26 December 2026: none is broken.
insert into public.portal_roles (code, name)
select distinct p.role_code, initcap(replace(p.role_code, '_', ' ')) from public.role_permissions p
where not exists (select 1 from public.portal_roles r where r.code = p.role_code);
-- 49_industrial_development.sql of that release takes a rule away and lets an import be released without an ACID, to try an old
-- record. The live database has the rule and no such row, and 20261231210000 widens it: here both are put right first.
alter table cst.declaration disable trigger user;
update cst.declaration set status = 'CANCELLED', released_at = null
where status not in ('DRAFT', 'CANCELLED') and (direction = 'IMPORT' and acid_id is null or direction = 'EXPORT' and ucr_no is null);
alter table cst.declaration enable trigger user;
alter table cst.declaration drop constraint if exists declaration_link_when_lodged;
alter table cst.declaration add constraint declaration_link_when_lodged check (
  status in ('DRAFT', 'CANCELLED') or direction = 'IMPORT' and acid_id is not null or direction = 'EXPORT' and ucr_no is not null);
