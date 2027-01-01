-- Transport modes and equipment are one list: equipment is listed under each mode that uses it.
insert into md.mot (tenant_id, row_key, mot_code, mot_name, parent_mot, equ_code, equ_class, std_code, capacity_kg)
select t.id('NILE'), c, c, n, p, e, k, s, w
from (values ('T_SEA', 'Test sea', null, null, null, null, 24000), ('T_OCNS', 'Test groupage', null, null, null, null, 18000),
             ('T_SEA-T_BOX', 'Test box', 'T_SEA', 'T_BOX', 'Container', '22G1', 28000),
             ('T_OCNS-T_BOX', 'Test box', 'T_OCNS', 'T_BOX', 'Container', '22G1', 28000)) x(c, n, p, e, k, s, w);

select t.ok('transport', 'the list tells modes and equipment apart', (select string_agg(row_key || ':' || (data->>'ROW_TYPE') || ':' || coalesce(data->>'PARENT_MOT', '-'), ' ' order by row_key collate "C")
  = 'T_OCNS:Mode:- T_OCNS-T_BOX:Equipment:T_OCNS T_SEA:Mode:- T_SEA-T_BOX:Equipment:T_SEA' from public.mdx_rows where row_key ~ '^T_(SEA|OCNS)'));
select t.refused('transport', 'equipment needs a mode', $$insert into md.mot (tenant_id, row_key, mot_code, equ_code) values (t.id('NILE'), 'T_X', 'T_X', 'T_X')$$, 'mot_row_type_check');
select t.refused('transport', 'the mode must exist', $$update md.mot set parent_mot = 'T_NOPE' where mot_code = 'T_SEA-T_BOX'$$, 'mot_parent_fkey');
select t.refused('transport', 'a container needs an ISO code', $$update md.mot set std_code = 'BOX' where mot_code = 'T_SEA-T_BOX'$$, 'mot_std_code_check');
select t.ok('transport', 'the separate list is gone', to_regclass('md.equ') is null and not exists (select 1 from md.name_lists() where code = 'EQU'));
-- the master category of a mode (docs/adr/0060)
insert into md.mtc (tenant_id, row_key, mtc_code, mtc_name) values (t.id('NILE'), 'T_OFR', 'T_OFR', 'Test ocean freight');
update md.mot set mtc_code = 'T_OFR' where mot_code = 'T_SEA';
select t.ok('transport', 'the categories are a list of Master Data, and the list of modes says the category', exists (select 1 from public.mdx_rows where row_key = 'T_OFR' and data ->> 'MTC_NAME' = 'Test ocean freight' and data ->> 'ACTIVE' = 'Y')
  and (select data ->> 'MTC_CODE' from public.mdx_rows where row_key = 'T_SEA') = 'T_OFR');
