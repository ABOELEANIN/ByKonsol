-- Units of measure: one list holds the units and their fixed factors, what depends on the item needs the item's own factor.
set session_replication_role = replica;
insert into md.uom (tenant_id, row_key, uom_code, uom_name, uom_class, base_uom, to_base, aliases, active)
select 'a1000000-0000-0000-0000-000000000001', c, c, c, k, b, f, a, true
from (values ('KGM', 'Weight', 'KGM', 1, 'T_KILO, t_kgs'), ('T_G', 'Weight', 'KGM', 0.001, null), ('T_L', 'Volume', 'T_M3', 0.001, null),
             ('T_M3', 'Volume', 'T_M3', 1, null), ('T_PC', 'Count', 'T_PC', 1, null), ('T_PAIR', 'Count', 'T_PC', 2, null),
             ('T_CTN', 'Package', null, null, null)) x(c, k, b, f, a);
reset session_replication_role;

create function t.convert(q numeric, f text, base text) returns numeric language sql as $$
  select q * r.num / r.den from goods_services.base_units_per(jsonb_populate_record(null::goods_services.goods_services, jsonb_build_object('organization_uid', 'EG100000001', 'item_code', 'NO-FACTOR', 'base_uom', base)), f) r
$$;
select t.ok('units', '2500 g are 2.5 kg', t.convert(2500, 'T_G', 'KGM') = 2.5);
select t.ok('units', '3 pairs are 6 pieces', t.convert(3, 'T_PAIR', 'T_PC') = 6);
select t.refused('units', 'a carton is not one piece', $$select t.convert(1, 'T_CTN', 'T_PC')$$, 'no conversion between');
select t.refused('units', 'a litre has no fixed weight', $$select t.convert(1, 'T_L', 'KGM')$$, 'no conversion between');
select t.ok('units', 'other spellings are read, in any case', goods_services.uom_from_mdx(' t_kilo ') = 'KGM' and goods_services.uom_from_mdx('T_KGS') = 'KGM' and goods_services.uom_from_mdx('t_g') = 'T_G');
select t.ok('units', 'an unknown or empty spelling gives nothing', goods_services.uom_from_mdx('T_NOPE') is null and goods_services.uom_from_mdx('') is null and goods_services.uom_from_mdx(null) is null);
select t.ok('units', 'the order screen gets kg only for weights', (select kg_per_unit = 0.001 from public.fn_master_uoms() where code = 'T_G') and (select kg_per_unit is null from public.fn_master_uoms() where code = 'T_L'));
select t.refused('units', 'a base unit must exist', $$update md.uom set base_uom = 'T_NOPE' where uom_code = 'T_CTN'$$, 'uom_base_uom_fkey');

-- The names in the list are the ones the screens show
update md.uom set uom_name = 'Test bundle', uom_name_de = 'Testbündel', uom_name_ko = '시험' where uom_code = 'T_CTN';
select t.ok('units', 'a unit name in another language reaches the app', (select de = 'Testbündel' and ko = '시험' from public.fn_name_translations_x() where en = 'Test bundle'));
update md.uom set uom_name_de = 'Bündel' where uom_code = 'T_CTN';
select t.ok('units', 'a corrected one too, and the others stay', (select de = 'Bündel' and ko = '시험' from public.fn_name_translations_x() where en = 'Test bundle'));
