-- Units of measure, step 1 of 3: more columns on md.uom and their values.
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
  add column if not exists description text,
  add column if not exists uom_name_tr text,
  add column if not exists uom_name_fr text,
  add column if not exists uom_name_es text,
  add column if not exists uom_name_zh text,
  add column if not exists uom_name_de text,
  add column if not exists uom_name_hi text,
  add column if not exists uom_name_pt text,
  add column if not exists uom_name_ja text,
  add column if not exists uom_name_ru text,
  add column if not exists uom_name_ko text;
comment on column md.uom.symbol is 'Short sign for documents and labels, for example kg or m³.';
comment on column md.uom.base_uom is 'The unit that TO_BASE counts in. Two units convert into each other only when they have the same one.';
comment on column md.uom.to_base is 'How many BASE_UOM one of this unit is: 1 TNE = 1000 KGM. Empty = no fixed factor.';
comment on column md.uom.conversion is 'Fixed = always the same factor (TO_BASE). Per item = depends on the item (item.item_uom_conversion). None = a charge basis, never converted.';
comment on column md.uom.system is 'Metric or US customary. Empty for counts, packages and charge bases.';
comment on column md.uom.unece_code is 'Code for e-invoices, customs and EDI: UN/ECE Recommendation 20, or X and the Recommendation 21 code for a package. Empty = no standard code.';
comment on column md.uom.aliases is 'Other spellings, separated by commas. Imports and item sync read them as this unit (item.uom_from_mdx).';
comment on column md.uom.description is 'What the unit is, in one sentence.';
comment on column md.uom.uom_name is 'Name in English. The columns uom_name_ar to uom_name_ko have it in the other 11 app languages.';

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
       updated_at = now()
  from v
 where u.uom_code = v.code and u.tenant_id = 'a1000000-0000-0000-0000-000000000001';

set constraints all immediate; -- the rows changed above are checked now, or the next line is refused
alter table md.uom add constraint uom_to_base_check check (to_base > 0);
alter table md.uom add constraint uom_base_uom_fkey foreign key (base_uom) references md.uom (uom_code) deferrable;
