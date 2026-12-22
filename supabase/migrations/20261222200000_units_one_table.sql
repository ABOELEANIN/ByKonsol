-- Units of measure: one table. The Master Data list CONVERSION (CNV, table md.cnv) moves into UNIT OF MEASURE (UOM, table md.uom).
-- md.cnv had 4 rows, all plain unit facts: GRM = 0.001 KGM, TNE = 1000 KGM (both already in md.uom.to_base), and
-- LTR = 1 KGM, GLN = 3.75 KGM (not unit facts: the weight of a litre depends on the liquid, item.item.net_weight_kg has it).
-- Conversions that differ per item stay in item.item_uom_conversion.
-- Codes and factors: UN/ECE Recommendation 20 (units) and 21 (packages).
set local lock_timeout = '3s';

-- 1. Columns
alter table md.uom
  add column if not exists symbol text,
  add column if not exists base_uom text,
  add column if not exists conversion text,
  add column if not exists system text,
  add column if not exists unece_code text,
  add column if not exists aliases text,
  add column if not exists description text;
comment on column md.uom.symbol is 'Short sign for documents and labels, for example kg or m³.';
comment on column md.uom.base_uom is 'The unit that TO_BASE counts in. Two units convert into each other only when they have the same one.';
comment on column md.uom.to_base is 'How many BASE_UOM one of this unit is: 1 TNE = 1000 KGM. Empty = no fixed factor.';
comment on column md.uom.conversion is 'Fixed = always the same factor (TO_BASE). Per item = depends on the item (item.item_uom_conversion). None = a charge basis, never converted.';
comment on column md.uom.system is 'Metric or US customary. Empty for counts, packages and charge bases.';
comment on column md.uom.unece_code is 'Code for e-invoices, customs and EDI: UN/ECE Recommendation 20, or X and the Recommendation 21 code for a package. Empty = no standard code.';
comment on column md.uom.aliases is 'Other spellings, separated by commas. Imports and item sync read them as this unit (item.uom_from_mdx).';
comment on column md.uom.description is 'What the unit is, in one sentence.';

-- 2. Values
with v(code, symbol, base_uom, to_base, conversion, system, unece_code, aliases, description) as (values
  ('KGM', 'kg', 'KGM', 1, 'Fixed', 'Metric', 'KGM', 'KG, KGS, KILO, KILOGRAM, KILOGRAMS', 'Base unit of weight.'),
  ('GRM', 'g', 'KGM', 0.001, 'Fixed', 'Metric', 'GRM', 'G, GR, GRAM, GRAMS', 'One thousandth of a kilogram.'),
  ('TNE', 't', 'KGM', 1000, 'Fixed', 'Metric', 'TNE', 'T, MT, TON, TONS, TONNE', 'Metric ton, 1000 kilograms. Not the US short ton or the UK long ton.'),
  ('MTR', 'm', 'MTR', 1, 'Fixed', 'Metric', 'MTR', 'M, METER, METERS, METRE', 'Base unit of length.'),
  ('CMT', 'cm', 'MTR', 0.01, 'Fixed', 'Metric', 'CMT', 'CM, CENTIMETER', 'One hundredth of a metre.'),
  ('MTK', 'm²', 'MTK', 1, 'Fixed', 'Metric', 'MTK', 'M2, M², SQM', 'Base unit of area.'),
  ('CMK', 'cm²', 'MTK', 0.0001, 'Fixed', 'Metric', 'CMK', 'CM2, CM²', 'One ten-thousandth of a square metre.'),
  ('CBM', 'm³', 'CBM', 1, 'Fixed', 'Metric', 'MTQ', 'M3, M³, MTQ', 'Base unit of volume, also for freight volume.'),
  ('CMQ', 'cm³', 'CBM', 0.000001, 'Fixed', 'Metric', 'CMQ', 'CM3, CM³, CC, ML', 'One millionth of a cubic metre, the same as a millilitre.'),
  ('LTR', 'L', 'CBM', 0.001, 'Fixed', 'Metric', 'LTR', 'L, LT, LITER, LITERS, LITRE', 'One thousandth of a cubic metre. Its weight depends on the liquid.'),
  ('GLN', 'gal', 'CBM', 0.0037854118, 'Fixed', 'US customary', 'GLL', 'GAL, GALLON, GALLONS, GLL', 'US gallon, 3.785 litres. The UK gallon is 4.546 litres. Its weight depends on the liquid.'),
  ('HUR', 'h', 'HUR', 1, 'Fixed', null, 'HUR', 'H, HR, HRS, HOUR, HOURS', 'Base unit of time.'),
  ('PCS', 'pc', 'PCS', 1, 'Fixed', null, 'H87', 'PC, PCE, PIECE, PIECES, EA, EACH, H87', 'One single article. Base unit of count.'),
  ('PAR', 'pr', 'PCS', 2, 'Fixed', null, 'PR', 'PR, PAIR, PAIRS', 'Two pieces that belong together.'),
  ('SET', 'set', null, null, 'Per item', null, 'SET', 'SETS', 'Articles sold together. How many depends on the item.'),
  ('ROL', 'roll', null, null, 'Per item', null, 'XRO', 'ROLL, ROLLS', 'One roll. Its length or weight depends on the item.'),
  ('CONE', 'cone', null, null, 'Per item', null, 'XAJ', 'CONES', 'One cone, for example of yarn. Its weight depends on the item.'),
  ('BOX', 'box', null, null, 'Per item', null, 'XBX', 'BX, BOXES', 'One box. What is inside depends on the item.'),
  ('CTN', 'ctn', null, null, 'Per item', null, 'XCT', 'CT, CARTON, CARTONS', 'One carton. What is inside depends on the item.'),
  ('PLT', 'plt', null, null, 'Per item', null, 'XPX', 'PALLET, PALLETS', 'One loaded pallet. What is on it depends on the item.'),
  ('LS', null, null, null, 'None', null, 'LS', 'LUMP SUM', 'One price for the whole service.'),
  ('SHP', null, null, null, 'None', null, 'SX', 'SHIPMENT', 'One price per shipment.'),
  ('TRP', null, null, null, 'None', null, 'E54', 'TRIP', 'One price per trip.'),
  ('TEU', 'TEU', null, null, 'None', null, 'E22', null, 'Twenty-foot equivalent unit: a 20-ft container is 1, a 40-ft container is 2.'),
  ('ULD', 'ULD', null, null, 'None', null, null, null, 'One air cargo pallet or container.'),
  ('T45', null, null, null, 'None', null, null, null, 'One price per 45-ft trailer.'),
  ('JMB', null, null, null, 'None', null, null, null, 'One price per jumbo truck.'),
  ('DBB', null, null, null, 'None', null, null, null, 'One price per dababa truck, the small city truck.')
)
update md.uom u
   set symbol = v.symbol, base_uom = v.base_uom, to_base = v.to_base, conversion = v.conversion, system = v.system,
       unece_code = v.unece_code, aliases = v.aliases, description = v.description,
       decimals = coalesce(u.decimals, case when v.conversion = 'Fixed' and v.base_uom <> 'PCS' then 3 when v.conversion <> 'None' or v.base_uom = 'PCS' then 0 end),
       uom_name_ar = coalesce(u.uom_name_ar, case v.code when 'BOX' then 'صندوق' when 'PAR' then 'زوج' when 'PLT' then 'طبلية' when 'CMK' then 'سنتيمتر مربع' when 'CMQ' then 'سنتيمتر مكعب' end),
       updated_at = now()
  from v
 where u.uom_code = v.code and u.tenant_id = 'a1000000-0000-0000-0000-000000000001';

alter table md.uom add constraint uom_to_base_check check (to_base > 0);
alter table md.uom add constraint uom_base_uom_fkey foreign key (base_uom) references md.uom (uom_code) deferrable;

-- 3. The list shows the new columns; the list CONVERSION goes. The trigger on public.mdx_tables builds the view public.mdx_rows again.
update public.mdx_tables
   set cols = '[{"n": "UOM_CODE", "t": "text"}, {"n": "UOM_NAME", "t": "text"}, {"n": "UOM_NAME_AR", "t": "text"}, {"n": "SYMBOL", "t": "text"},
                {"n": "UOM_CLASS", "t": "text"}, {"n": "BASE_UOM", "t": "text", "ref": "UOM"}, {"n": "TO_BASE", "t": "number"}, {"n": "CONVERSION", "t": "text"},
                {"n": "SYSTEM", "t": "text"}, {"n": "DECIMALS", "t": "number"}, {"n": "UNECE_CODE", "t": "text"}, {"n": "ALIASES", "t": "text"},
                {"n": "USE", "t": "text"}, {"n": "DESCRIPTION", "t": "text"}, {"n": "ACTIVE", "t": "yesno"}]'::jsonb,
       updated_at = now()
 where code = 'UOM';
delete from public.mdx_tables where code = 'CNV';

-- A database built from the files has no rows in public.mdx_tables, so there the view is changed here.
do $do$
declare v text := pg_get_viewdef('public.mdx_rows'::regclass); w text;
begin
  if exists (select 1 from public.mdx_tables where code = 'UOM') then return; end if;
  w := replace(v, '''KG_PER_UNIT'', uom.kg_per_unit, ', '');
  w := replace(w, '''TO_BASE'', uom.to_base', $v$'TO_BASE', uom.to_base, 'SYMBOL', uom.symbol, 'BASE_UOM', uom.base_uom, 'CONVERSION', uom.conversion, 'SYSTEM', uom.system, 'UNECE_CODE', uom.unece_code, 'ALIASES', uom.aliases, 'DESCRIPTION', uom.description$v$);
  w := regexp_replace(w, 'SELECT ''[0-9a-f-]{36}''::uuid AS table_id,\s+cnv\.tenant_id,.*?FROM md\.cnv\s+UNION ALL\s+', '');
  if w ~ 'cnv\.|kg_per_unit' or w !~ 'uom\.unece_code' then raise exception 'public.mdx_rows: the unit columns were not found'; end if;
  execute 'create or replace view public.mdx_rows as ' || w;
end $do$;

-- 4. What reads the units
create or replace view item.uom as
 select uom_code,
    uom_name as name_en,
    uom_name_ar as name_ar,
        case uom_class
            when 'Weight' then 'MASS'
            when 'Package' then 'COUNT'
            else upper(uom_class)
        end as uom_class,
    coalesce(decimals, case when uom_class in ('Count', 'Package') then 0 else 3 end)::smallint as decimals,
    to_base as to_class_base,
    base_uom
   from md.uom u
  where tenant_id = 'a1000000-0000-0000-0000-000000000001'::uuid and coalesce(active, true);

-- Same base unit = fixed factor. A box, carton, pallet, roll, set or cone no longer counts as one piece: it needs the item's own factor.
create or replace function item.base_units_per(i item.item, u text, out num numeric, out den numeric) returns record
language plpgsql stable set search_path to 'item', 'core', 'extensions', 'pg_temp'
as $$
declare
  cu item.uom;
  cb item.uom;
begin
  den := 1;
  if u = i.base_uom then
    num := 1;
    return;
  end if;
  select factor_to_base into num from item.item_uom_conversion
   where company_uid = i.company_uid and item_code = i.item_code and alt_uom = u;
  if found then
    return;
  end if;
  select * into cu from item.uom where uom_code = u;
  select * into cb from item.uom where uom_code = i.base_uom;
  if cu.base_uom = cb.base_uom and cu.to_class_base is not null and cb.to_class_base is not null then
    num := cu.to_class_base;  den := cb.to_class_base;
  elsif i.width_m is not null and cu.uom_class = 'AREA' and cb.uom_class = 'LENGTH' then
    num := cu.to_class_base;  den := i.width_m * cb.to_class_base;   -- 1 m² = 1/width metres
  elsif i.width_m is not null and cu.uom_class = 'LENGTH' and cb.uom_class = 'AREA' then
    num := cu.to_class_base * i.width_m;  den := cb.to_class_base;
  else
    raise exception 'convert: no conversion between % and % for item %', u, i.base_uom, i.item_code using errcode = '22023';
  end if;
end;
$$;

-- Other spellings come from the list (they were written in this function before).
create or replace function item.uom_from_mdx(p text) returns text
language sql stable set search_path to 'item', 'pg_temp'
as $$
  select u.uom_code from md.uom u, (select upper(btrim(coalesce(p, ''))) t) x
   where u.tenant_id = 'a1000000-0000-0000-0000-000000000001'
     and x.t <> ''
     and (u.uom_code = x.t or x.t = any (regexp_split_to_array(upper(btrim(u.aliases)), '\s*,\s*')))
   order by u.uom_code = x.t desc, u.uom_code
   limit 1
$$;

create or replace function public.fn_master_uoms() returns table(code text, name text, uom_class text, use text, kg_per_unit numeric)
language sql stable security definer set search_path to 'public'
as $$
  select upper(btrim(r.row_key)), coalesce(r.uom_name, r.extra->>'UOM_NAME', r.row_key),
         coalesce(r.uom_class, r.extra->>'UOM_CLASS'), coalesce(r.use, r.extra->>'USE'),
         case when r.base_uom = 'KGM' then r.to_base end
    from md.uom r
   where upper(coalesce(case when r.active then 'Y' when not r.active then 'N' end, r.extra->>'ACTIVE','Y')) in ('Y','YES','TRUE','1')
   order by 1
$$;

-- 5. The second copy goes: TO_BASE has the kilograms, and nothing else read these.
alter table md.uom drop column kg_per_unit;
drop table md.cnv;

-- 6. The new texts in the other languages (translation queue), and the note for the in-app documentation.
select public.fn_ui_queue(array(
  select distinct x from md.uom u, unnest(array[u.description, u.conversion, u.system, u.uom_name, u.uom_class]) x where x is not null
  union
  select n ->> 'n' from public.mdx_tables t, jsonb_array_elements(t.cols) n where t.code = 'UOM'))
 where exists (select 1 from public.mdx_tables where code = 'UOM');
select public.fn_app_change_note('Master Data', 'The Unit of Measure list now holds the standard conversions too, so the separate Conversion list is gone. New columns: symbol, base unit, how it converts, metric or US, UN/ECE code, other spellings and description. A box, carton, pallet, roll, set or cone no longer counts as one piece: it needs the item''s own conversion. Logistics Managers and Portal Admins see it in Master Data.')
 where exists (select 1 from public.mdx_tables where code = 'UOM');
