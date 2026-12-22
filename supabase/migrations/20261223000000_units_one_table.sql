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

-- The names of a unit in the list are the ones every screen shows: a new or changed name goes to the app's translations.
-- A name without translations is added empty, and the translation job fills it.
create or replace function md.trg_uom_names() returns trigger
language plpgsql security definer set search_path to 'public', 'pg_temp'
as $$
begin
  if new.uom_name is null then return null; end if;
  update public.name_translations t
     set kind = 'name', source = 'units', updated_at = now(),
         ar = coalesce(new.uom_name_ar, t.ar), tr = coalesce(new.uom_name_tr, t.tr), fr = coalesce(new.uom_name_fr, t.fr),
         es = coalesce(new.uom_name_es, t.es), zh_cn = coalesce(new.uom_name_zh, t.zh_cn), de = coalesce(new.uom_name_de, t.de),
         hi = coalesce(new.uom_name_hi, t.hi), pt = coalesce(new.uom_name_pt, t.pt), ja = coalesce(new.uom_name_ja, t.ja),
         ru = coalesce(new.uom_name_ru, t.ru), ko = coalesce(new.uom_name_ko, t.ko)
   where lower(t.en) = lower(new.uom_name) and t.edited_at is null
     and num_nonnulls(new.uom_name_ar, new.uom_name_tr, new.uom_name_fr, new.uom_name_es, new.uom_name_zh, new.uom_name_de,
                      new.uom_name_hi, new.uom_name_pt, new.uom_name_ja, new.uom_name_ru, new.uom_name_ko) > 0;
  insert into public.name_translations (en, kind, source, ar, tr, fr, es, zh_cn, de, hi, pt, ja, ru, ko)
  values (new.uom_name, 'name', 'units', new.uom_name_ar, new.uom_name_tr, new.uom_name_fr, new.uom_name_es, new.uom_name_zh, new.uom_name_de,
          new.uom_name_hi, new.uom_name_pt, new.uom_name_ja, new.uom_name_ru, new.uom_name_ko)
  on conflict do nothing;
  return null;
end $$;
revoke all on function md.trg_uom_names() from public;
create or replace trigger trg_uom_names after insert or update of uom_name, uom_name_ar, uom_name_tr, uom_name_fr, uom_name_es, uom_name_zh, uom_name_de, uom_name_hi, uom_name_pt, uom_name_ja, uom_name_ru, uom_name_ko on md.uom
  for each row execute function md.trg_uom_names();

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
   set uom_class = case when u.uom_class = 'Area' then 'Surface area' else u.uom_class end, symbol = v.symbol, base_uom = v.base_uom, to_base = v.to_base, conversion = v.conversion, system = v.system,
       unece_code = v.unece_code, aliases = v.aliases, description = v.description,
       decimals = coalesce(u.decimals, case when v.conversion = 'Fixed' and v.base_uom <> 'PCS' then 3 when v.conversion <> 'None' or v.base_uom = 'PCS' then 0 end),
       updated_at = now()
  from v
 where u.uom_code = v.code and u.tenant_id = 'a1000000-0000-0000-0000-000000000001';

-- The name in the other 11 languages. "Area" became "Surface area" above, because the app translates "Area" as a region.
with v(code, ar, tr, fr, es, zh, de, hi, pt, ja, ru, ko) as (values
  ('KGM', 'كيلوجرام', 'Kilogram', 'Kilogramme', 'Kilogramo', '千克', 'Kilogramm', 'किलोग्राम', 'Quilograma', 'キログラム', 'Килограмм', '킬로그램'),
  ('GRM', 'جرام', 'Gram', 'Gramme', 'Gramo', '克', 'Gramm', 'ग्राम', 'Grama', 'グラム', 'Грамм', '그램'),
  ('TNE', 'طن', 'Metrik ton', 'Tonne métrique', 'Tonelada métrica', '公吨', 'Metrische Tonne', 'मीट्रिक टन', 'Tonelada métrica', 'メートルトン', 'Метрическая тонна', '미터톤'),
  ('MTR', 'متر', 'Metre', 'Mètre', 'Metro', '米', 'Meter', 'मीटर', 'Metro', 'メートル', 'Метр', '미터'),
  ('CMT', 'سنتيمتر', 'Santimetre', 'Centimètre', 'Centímetro', '厘米', 'Zentimeter', 'सेंटीमीटर', 'Centímetro', 'センチメートル', 'Сантиметр', '센티미터'),
  ('MTK', 'متر مربع', 'Metrekare', 'Mètre carré', 'Metro cuadrado', '平方米', 'Quadratmeter', 'वर्ग मीटर', 'Metro quadrado', '平方メートル', 'Квадратный метр', '제곱미터'),
  ('CMK', 'سنتيمتر مربع', 'Santimetrekare', 'Centimètre carré', 'Centímetro cuadrado', '平方厘米', 'Quadratzentimeter', 'वर्ग सेंटीमीटर', 'Centímetro quadrado', '平方センチメートル', 'Квадратный сантиметр', '제곱센티미터'),
  ('CBM', 'متر مكعب', 'Metreküp', 'Mètre cube', 'Metro cúbico', '立方米', 'Kubikmeter', 'घन मीटर', 'Metro cúbico', '立方メートル', 'Кубический метр', '세제곱미터'),
  ('CMQ', 'سنتيمتر مكعب', 'Santimetreküp', 'Centimètre cube', 'Centímetro cúbico', '立方厘米', 'Kubikzentimeter', 'घन सेंटीमीटर', 'Centímetro cúbico', '立方センチメートル', 'Кубический сантиметр', '세제곱센티미터'),
  ('LTR', 'لتر', 'Litre', 'Litre', 'Litro', '升', 'Liter', 'लीटर', 'Litro', 'リットル', 'Литр', '리터'),
  ('GLN', 'جالون', 'Galon', 'Gallon', 'Galón', '加仑', 'Gallone', 'गैलन', 'Galão', 'ガロン', 'Галлон', '갤런'),
  ('HUR', 'ساعة', 'Saat', 'Heure', 'Hora', '小时', 'Stunde', 'घंटा', 'Hora', '時間', 'Час', '시간'),
  ('PCS', 'قطعة', 'Adet', 'Pièces', 'Piezas', '件', 'Stück', 'पीस', 'Peças', '個', 'Штуки', '개'),
  ('PAR', 'زوج', 'Çift', 'Paire', 'Par', '双', 'Paar', 'जोड़ी', 'Par', '組（2個）', 'Пара', '켤레'),
  ('SET', 'طقم', 'Takım', 'Jeu', 'Juego', '套', 'Satz', 'सेट', 'Conjunto', 'セット', 'Комплект', '세트'),
  ('ROL', 'رول', 'Rulo', 'Rouleau', 'Rollo', '卷', 'Rolle', 'रोल', 'Rolo', 'ロール', 'Рулон', '롤'),
  ('CONE', 'بكرة', 'Koni bobin', 'Cône', 'Cono', '锥形筒', 'Kone', 'कोन', 'Cone', 'コーン', 'Конус', '콘'),
  ('BOX', 'صندوق', 'Kutu', 'Boîte', 'Caja', '盒', 'Kiste', 'बॉक्स', 'Caixa', '箱', 'Ящик', '상자'),
  ('CTN', 'كرتونة', 'Koli', 'Carton', 'Cartón', '纸箱', 'Karton', 'कार्टन', 'Caixa de papelão', 'カートン', 'Картонная коробка', '카톤'),
  ('PLT', 'طبلية', 'Palet', 'Palette', 'Palé', '托盘', 'Palette', 'पैलेट', 'Palete', 'パレット', 'Паллета', '팔레트'),
  ('LS', 'مبلغ مقطوع (خدمة)', 'Götürü bedel (hizmet)', 'Forfait (service)', 'Suma global (servicio)', '一次性总价（服务）', 'Pauschalbetrag (Dienstleistung)', 'एकमुश्त राशि (सेवा)', 'Valor global (serviço)', '一式（サービス）', 'Паушальная сумма (услуга)', '일괄 금액 (서비스)'),
  ('SHP', 'لكل شحنة', 'Sevkiyat başına', 'Par expédition', 'Por envío', '每票货物', 'Pro Sendung', 'प्रति शिपमेंट', 'Por remessa', '出荷ごと', 'За отправку', '출하당'),
  ('TRP', 'رحلة', 'Sefer', 'Trajet', 'Viaje', '行程', 'Fahrt', 'यात्रा', 'Viagem', '運行', 'Рейс', '운행'),
  ('TEU', 'لكل وحدة مكافئة لحاوية 20 قدم', '20 ft eşdeğer birim başına', 'Par équivalent 20 pieds', 'Por unidad equivalente de 20 pies', '每20英尺标准箱', 'Pro 20-Fuß-Äquivalenteinheit', 'प्रति 20-फुट समकक्ष इकाई', 'Por unidade equivalente a 20 pés', '20フィート換算単位ごと', 'За единицу 20-футового эквивалента', '20피트 환산 단위당'),
  ('ULD', 'لكل وحدة تحميل جوي (ULD)', 'Uçak yükleme birimi (ULD) başına', 'Par ULD (unité de chargement aérien)', 'Por ULD (unidad de carga aérea)', '每个航空集装器（ULD）', 'Pro ULD (Luftfracht-Ladeeinheit)', 'प्रति ULD (हवाई लोड यूनिट)', 'Por ULD (unidade de carga aérea)', 'ULD（航空搭載用具）ごと', 'За ULD (средство пакетирования авиагрузов)', 'ULD(항공 탑재 용기)당'),
  ('T45', 'لكل مقطورة 45 قدم', '45 ft treyler başına', 'Par remorque de 45 pieds', 'Por remolque de 45 pies', '每辆45英尺拖车', 'Pro 45-Fuß-Trailer', 'प्रति 45-फुट ट्रेलर', 'Por carreta de 45 pés', '45フィートトレーラーごと', 'За 45-футовый прицеп', '45피트 트레일러당'),
  ('JMB', 'لكل شاحنة جامبو', 'Jumbo kamyon başına', 'Par camion jumbo', 'Por camión jumbo', '每辆大型卡车', 'Pro Jumbo-LKW', 'प्रति जंबो ट्रक', 'Por caminhão jumbo', 'ジャンボトラックごと', 'За грузовик «джамбо»', '점보 트럭당'),
  ('DBB', 'لكل سيارة دبابة', 'Dababa kamyonet başına', 'Par camion dababa', 'Por camión dababa', '每辆 dababa 小货车', 'Pro Dababa-LKW', 'प्रति दबाबा ट्रक', 'Por caminhão dababa', 'ダバーバ小型トラックごと', 'За грузовик «дабаба»', '다바바 트럭당')
)
update md.uom u
   set uom_name_ar = coalesce(u.uom_name_ar, v.ar), uom_name_tr = v.tr, uom_name_fr = v.fr, uom_name_es = v.es, uom_name_zh = v.zh, uom_name_de = v.de, uom_name_hi = v.hi, uom_name_pt = v.pt, uom_name_ja = v.ja, uom_name_ru = v.ru, uom_name_ko = v.ko
  from v
 where u.uom_code = v.code and u.tenant_id = 'a1000000-0000-0000-0000-000000000001';

set constraints all immediate; -- the rows changed above are checked now, or the next line is refused
alter table md.uom add constraint uom_to_base_check check (to_base > 0);
alter table md.uom add constraint uom_base_uom_fkey foreign key (base_uom) references md.uom (uom_code) deferrable;

-- 3. The list shows the new columns; the list CONVERSION goes. The trigger on public.mdx_tables builds the view public.mdx_rows again.
update public.mdx_tables
   set cols = '[{"n": "UOM_CODE", "t": "text"}, {"n": "UOM_NAME", "t": "text"}, {"n": "UOM_NAME_AR", "t": "text"}, {"n": "UOM_NAME_TR", "t": "text"}, {"n": "UOM_NAME_FR", "t": "text"}, {"n": "UOM_NAME_ES", "t": "text"}, {"n": "UOM_NAME_ZH", "t": "text"}, {"n": "UOM_NAME_DE", "t": "text"}, {"n": "UOM_NAME_HI", "t": "text"}, {"n": "UOM_NAME_PT", "t": "text"}, {"n": "UOM_NAME_JA", "t": "text"}, {"n": "UOM_NAME_RU", "t": "text"}, {"n": "UOM_NAME_KO", "t": "text"},
                {"n": "SYMBOL", "t": "text"},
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
  w := replace(w, '''TO_BASE'', uom.to_base', $v$'TO_BASE', uom.to_base, 'SYMBOL', uom.symbol, 'BASE_UOM', uom.base_uom, 'CONVERSION', uom.conversion, 'SYSTEM', uom.system, 'UNECE_CODE', uom.unece_code, 'ALIASES', uom.aliases, 'DESCRIPTION', uom.description, 'UOM_NAME_TR', uom.uom_name_tr, 'UOM_NAME_FR', uom.uom_name_fr, 'UOM_NAME_ES', uom.uom_name_es, 'UOM_NAME_ZH', uom.uom_name_zh, 'UOM_NAME_DE', uom.uom_name_de, 'UOM_NAME_HI', uom.uom_name_hi, 'UOM_NAME_PT', uom.uom_name_pt, 'UOM_NAME_JA', uom.uom_name_ja, 'UOM_NAME_RU', uom.uom_name_ru, 'UOM_NAME_KO', uom.uom_name_ko$v$);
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
            when 'Surface area' then 'AREA'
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

-- 6. The other texts of the list in the 11 languages, and the note for the in-app documentation.
insert into public.name_translations (en, kind, source, ar, tr, fr, es, zh_cn, de, hi, pt, ja, ru, ko)
select v.en, 'ui', 'units', v.ar, v.tr, v.fr, v.es, v.zh, v.de, v.hi, v.pt, v.ja, v.ru, v.ko
from (values
  ('UNIT OF MEASURE', 'وحدة القياس', 'ÖLÇÜ BİRİMİ', 'UNITÉ DE MESURE', 'UNIDAD DE MEDIDA', '计量单位', 'MASSEINHEIT', 'माप की इकाई', 'UNIDADE DE MEDIDA', '計量単位', 'ЕДИНИЦА ИЗМЕРЕНИЯ', '측정 단위'),
  ('UOM_CODE', 'رمز الوحدة', 'BİRİM KODU', 'CODE UNITÉ', 'CÓDIGO DE UNIDAD', '单位代码', 'EINHEITENCODE', 'इकाई कोड', 'CÓDIGO DA UNIDADE', '単位コード', 'КОД ЕДИНИЦЫ', '단위 코드'),
  ('UOM_NAME', 'اسم الوحدة', 'BİRİM ADI', 'NOM DE L’UNITÉ', 'NOMBRE DE UNIDAD', '单位名称', 'EINHEITENNAME', 'इकाई का नाम', 'NOME DA UNIDADE', '単位名', 'НАЗВАНИЕ ЕДИНИЦЫ', '단위 이름'),
  ('UOM_CLASS', 'فئة الوحدة', 'BİRİM SINIFI', 'CLASSE D’UNITÉ', 'CLASE DE UNIDAD', '单位类别', 'EINHEITENKLASSE', 'इकाई वर्ग', 'CLASSE DA UNIDADE', '単位区分', 'КЛАСС ЕДИНИЦЫ', '단위 분류'),
  ('BASE_UOM', 'الوحدة الأساسية', 'TEMEL BİRİM', 'UNITÉ DE BASE', 'UNIDAD BASE', '基本单位', 'BASISEINHEIT', 'आधार इकाई', 'UNIDADE BASE', '基本単位', 'БАЗОВАЯ ЕДИНИЦА', '기본 단위'),
  ('TO_BASE', 'المعامل إلى الأساسية', 'TEMEL BİRİME ÇARPAN', 'FACTEUR VERS LA BASE', 'FACTOR A LA BASE', '换算系数', 'FAKTOR ZUR BASIS', 'आधार गुणक', 'FATOR PARA A BASE', '基本単位への係数', 'КОЭФФИЦИЕНТ К БАЗЕ', '기본 단위 계수'),
  ('CONVERSION', 'التحويل', 'DÖNÜŞÜM', 'CONVERSION', 'CONVERSIÓN', '换算', 'UMRECHNUNG', 'रूपांतरण', 'CONVERSÃO', '換算', 'ПЕРЕСЧЁТ', '환산'),
  ('DECIMALS', 'المنازل العشرية', 'ONDALIK BASAMAK', 'DÉCIMALES', 'DECIMALES', '小数位数', 'DEZIMALSTELLEN', 'दशमलव स्थान', 'CASAS DECIMAIS', '小数桁数', 'ЗНАКОВ ПОСЛЕ ЗАПЯТОЙ', '소수 자릿수'),
  ('UNECE_CODE', 'رمز UN/ECE', 'UN/ECE KODU', 'CODE UN/ECE', 'CÓDIGO UN/ECE', 'UN/ECE 代码', 'UN/ECE-CODE', 'UN/ECE कोड', 'CÓDIGO UN/ECE', 'UN/ECE コード', 'КОД UN/ECE', 'UN/ECE 코드'),
  ('ALIASES', 'تسميات أخرى', 'DİĞER YAZIMLAR', 'AUTRES GRAPHIES', 'OTRAS GRAFÍAS', '其他写法', 'ANDERE SCHREIBWEISEN', 'अन्य वर्तनियाँ', 'OUTRAS GRAFIAS', '別表記', 'ДРУГИЕ НАПИСАНИЯ', '다른 표기'),
  ('Fixed', 'ثابت', 'Sabit', 'Fixe', 'Fijo', '固定', 'Fest', 'निश्चित', 'Fixo', '固定', 'Фиксированный', '고정'),
  ('Per item', 'لكل صنف', 'Kaleme göre', 'Par article', 'Por artículo', '按物料', 'Je Artikel', 'प्रति आइटम', 'Por item', '品目ごと', 'По товару', '품목별'),
  ('Metric', 'متري', 'Metrik', 'Métrique', 'Métrico', '公制', 'Metrisch', 'मीट्रिक', 'Métrico', 'メートル法', 'Метрическая', '미터법'),
  ('US customary', 'أمريكي', 'ABD birimleri', 'Système américain', 'Sistema estadounidense', '美制', 'US-Maßsystem', 'अमेरिकी प्रणाली', 'Sistema americano', '米国慣用単位', 'Американская', '미국 단위계'),
  ('Surface area', 'المساحة', 'Yüzey alanı', 'Superficie', 'Superficie', '面积', 'Fläche', 'क्षेत्रफल', 'Área de superfície', '面積', 'Площадь', '면적'),
  ('Count', 'العدد', 'Sayı', 'Nombre', 'Cantidad', '计数', 'Anzahl', 'गिनती', 'Contagem', '個数', 'Количество', '개수'),
  ('Package', 'عبوة', 'Ambalaj', 'Emballage', 'Embalaje', '包装', 'Verpackung', 'पैकेज', 'Embalagem', '梱包', 'Упаковка', '포장'),
  ('Basis', 'أساس الاحتساب', 'Hesap esası', 'Base de calcul', 'Base de cálculo', '计费基础', 'Berechnungsbasis', 'गणना का आधार', 'Base de cálculo', '計算基準', 'Основа расчёта', '산정 기준'),
  ('Charge', 'رسوم', 'Ücret', 'Frais', 'Cargo', '费用', 'Gebühr', 'शुल्क', 'Encargo', '料金', 'Сбор', '요금'),
  ('Item + charge', 'صنف + رسوم', 'Kalem + ücret', 'Article + frais', 'Artículo + cargo', '物料 + 费用', 'Artikel + Gebühr', 'आइटम + शुल्क', 'Item + encargo', '品目 + 料金', 'Товар + сбор', '품목 + 요금'),
  ('Base unit of weight.', 'الوحدة الأساسية للوزن.', 'Ağırlığın temel birimi.', 'Unité de base du poids.', 'Unidad base de peso.', '重量的基本单位。', 'Basiseinheit für Gewicht.', 'वज़न की आधार इकाई।', 'Unidade base de peso.', '重量の基本単位。', 'Базовая единица веса.', '무게의 기본 단위.'),
  ('One thousandth of a kilogram.', 'جزء من ألف من الكيلوجرام.', 'Kilogramın binde biri.', 'Un millième de kilogramme.', 'Una milésima de kilogramo.', '千分之一千克。', 'Ein Tausendstel Kilogramm.', 'किलोग्राम का हज़ारवाँ भाग।', 'Um milésimo de quilograma.', 'キログラムの1000分の1。', 'Одна тысячная килограмма.', '킬로그램의 1000분의 1.'),
  ('Metric ton, 1000 kilograms. Not the US short ton or the UK long ton.', 'طن متري، 1000 كيلوجرام. ليس الطن الأمريكي القصير ولا الطن البريطاني الطويل.', 'Metrik ton, 1000 kilogram. ABD kısa tonu veya İngiliz uzun tonu değildir.', 'Tonne métrique, 1000 kilogrammes. Ni la tonne courte américaine ni la tonne longue britannique.', 'Tonelada métrica, 1000 kilogramos. No es la tonelada corta de EE. UU. ni la larga británica.', '公吨，1000 千克。不是美制短吨或英制长吨。', 'Metrische Tonne, 1000 Kilogramm. Nicht die US-Short-Ton oder die britische Long Ton.', 'मीट्रिक टन, 1000 किलोग्राम। अमेरिकी शॉर्ट टन या ब्रिटिश लॉन्ग टन नहीं।', 'Tonelada métrica, 1000 quilogramas. Não é a tonelada curta dos EUA nem a longa britânica.', 'メートルトン、1000キログラム。米トンや英トンではありません。', 'Метрическая тонна, 1000 килограммов. Не американская короткая и не британская длинная тонна.', '미터톤, 1000킬로그램. 미국 쇼트톤이나 영국 롱톤이 아닙니다.'),
  ('Base unit of length.', 'الوحدة الأساسية للطول.', 'Uzunluğun temel birimi.', 'Unité de base de la longueur.', 'Unidad base de longitud.', '长度的基本单位。', 'Basiseinheit für Länge.', 'लंबाई की आधार इकाई।', 'Unidade base de comprimento.', '長さの基本単位。', 'Базовая единица длины.', '길이의 기본 단위.'),
  ('One hundredth of a metre.', 'جزء من مئة من المتر.', 'Metrenin yüzde biri.', 'Un centième de mètre.', 'Una centésima de metro.', '百分之一米。', 'Ein Hundertstel Meter.', 'मीटर का सौवाँ भाग।', 'Um centésimo de metro.', 'メートルの100分の1。', 'Одна сотая метра.', '미터의 100분의 1.'),
  ('Base unit of area.', 'الوحدة الأساسية للمساحة.', 'Alanın temel birimi.', 'Unité de base de la superficie.', 'Unidad base de superficie.', '面积的基本单位。', 'Basiseinheit für Fläche.', 'क्षेत्रफल की आधार इकाई।', 'Unidade base de área.', '面積の基本単位。', 'Базовая единица площади.', '면적의 기본 단위.'),
  ('One ten-thousandth of a square metre.', 'جزء من عشرة آلاف من المتر المربع.', 'Metrekarenin on binde biri.', 'Un dix-millième de mètre carré.', 'Una diezmilésima de metro cuadrado.', '万分之一平方米。', 'Ein Zehntausendstel Quadratmeter.', 'वर्ग मीटर का दस हज़ारवाँ भाग।', 'Um décimo de milésimo de metro quadrado.', '平方メートルの1万分の1。', 'Одна десятитысячная квадратного метра.', '제곱미터의 1만분의 1.'),
  ('Base unit of volume, also for freight volume.', 'الوحدة الأساسية للحجم، وأيضًا لحجم الشحن.', 'Hacmin temel birimi, navlun hacmi için de kullanılır.', 'Unité de base du volume, aussi pour le volume de fret.', 'Unidad base de volumen, también para el volumen de carga.', '体积的基本单位，也用于货运体积。', 'Basiseinheit für Volumen, auch für Frachtvolumen.', 'आयतन की आधार इकाई, माल के आयतन के लिए भी।', 'Unidade base de volume, também para volume de frete.', '体積の基本単位。貨物の容積にも使用。', 'Базовая единица объёма, также для объёма груза.', '부피의 기본 단위. 화물 부피에도 사용.'),
  ('One millionth of a cubic metre, the same as a millilitre.', 'جزء من مليون من المتر المكعب، ويساوي مليلترًا.', 'Metreküpün milyonda biri, bir mililitreye eşittir.', 'Un millionième de mètre cube, soit un millilitre.', 'Una millonésima de metro cúbico, igual a un mililitro.', '百万分之一立方米，等于一毫升。', 'Ein Millionstel Kubikmeter, gleich einem Milliliter.', 'घन मीटर का दस लाखवाँ भाग, एक मिलीलीटर के बराबर।', 'Um milionésimo de metro cúbico, igual a um mililitro.', '立方メートルの100万分の1、1ミリリットルと同じ。', 'Одна миллионная кубического метра, то же что миллилитр.', '세제곱미터의 100만분의 1, 1밀리리터와 같음.'),
  ('One thousandth of a cubic metre. Its weight depends on the liquid.', 'جزء من ألف من المتر المكعب. يعتمد وزنه على السائل.', 'Metreküpün binde biri. Ağırlığı sıvıya bağlıdır.', 'Un millième de mètre cube. Son poids dépend du liquide.', 'Una milésima de metro cúbico. Su peso depende del líquido.', '千分之一立方米。重量取决于液体。', 'Ein Tausendstel Kubikmeter. Das Gewicht hängt von der Flüssigkeit ab.', 'घन मीटर का हज़ारवाँ भाग। इसका वज़न तरल पर निर्भर है।', 'Um milésimo de metro cúbico. O peso depende do líquido.', '立方メートルの1000分の1。重さは液体によります。', 'Одна тысячная кубического метра. Вес зависит от жидкости.', '세제곱미터의 1000분의 1. 무게는 액체에 따라 다름.'),
  ('US gallon, 3.785 litres. The UK gallon is 4.546 litres. Its weight depends on the liquid.', 'جالون أمريكي، 3.785 لتر. الجالون البريطاني 4.546 لتر. يعتمد وزنه على السائل.', 'ABD galonu, 3.785 litre. İngiliz galonu 4.546 litredir. Ağırlığı sıvıya bağlıdır.', 'Gallon américain, 3.785 litres. Le gallon britannique fait 4.546 litres. Son poids dépend du liquide.', 'Galón estadounidense, 3.785 litros. El galón británico son 4.546 litros. Su peso depende del líquido.', '美制加仑，3.785 升。英制加仑为 4.546 升。重量取决于液体。', 'US-Gallone, 3.785 Liter. Die britische Gallone hat 4.546 Liter. Das Gewicht hängt von der Flüssigkeit ab.', 'अमेरिकी गैलन, 3.785 लीटर। ब्रिटिश गैलन 4.546 लीटर है। इसका वज़न तरल पर निर्भर है।', 'Galão americano, 3.785 litros. O galão britânico tem 4.546 litros. O peso depende do líquido.', '米ガロン、3.785リットル。英ガロンは4.546リットル。重さは液体によります。', 'Американский галлон, 3.785 литра. Британский галлон 4.546 литра. Вес зависит от жидкости.', '미국 갤런, 3.785리터. 영국 갤런은 4.546리터. 무게는 액체에 따라 다름.'),
  ('Base unit of time.', 'الوحدة الأساسية للوقت.', 'Zamanın temel birimi.', 'Unité de base du temps.', 'Unidad base de tiempo.', '时间的基本单位。', 'Basiseinheit für Zeit.', 'समय की आधार इकाई।', 'Unidade base de tempo.', '時間の基本単位。', 'Базовая единица времени.', '시간의 기본 단위.'),
  ('One single article. Base unit of count.', 'قطعة واحدة. الوحدة الأساسية للعدد.', 'Tek bir ürün. Sayının temel birimi.', 'Un seul article. Unité de base du comptage.', 'Un solo artículo. Unidad base de conteo.', '单件物品。计数的基本单位。', 'Ein einzelner Artikel. Basiseinheit für Stückzahlen.', 'एक अकेली वस्तु। गिनती की आधार इकाई।', 'Um único artigo. Unidade base de contagem.', '1つの品。個数の基本単位。', 'Одно изделие. Базовая единица счёта.', '물품 한 개. 개수의 기본 단위.'),
  ('Two pieces that belong together.', 'قطعتان مترافقتان.', 'Birbirine ait iki parça.', 'Deux pièces qui vont ensemble.', 'Dos piezas que van juntas.', '成对的两件。', 'Zwei zusammengehörige Stücke.', 'साथ में आने वाले दो पीस।', 'Duas peças que formam um par.', '対になる2個。', 'Два изделия, составляющие пару.', '짝을 이루는 두 개.'),
  ('Articles sold together. How many depends on the item.', 'قطع تباع معًا. عددها يعتمد على الصنف.', 'Birlikte satılan ürünler. Sayısı kaleme bağlıdır.', 'Articles vendus ensemble. Leur nombre dépend de l’article.', 'Artículos vendidos juntos. La cantidad depende del artículo.', '一起出售的物品。数量取决于物料。', 'Zusammen verkaufte Teile. Die Anzahl hängt vom Artikel ab.', 'साथ बिकने वाली वस्तुएँ। संख्या आइटम पर निर्भर है।', 'Artigos vendidos juntos. A quantidade depende do item.', 'まとめて販売される品。数は品目によります。', 'Изделия, продаваемые вместе. Количество зависит от товара.', '함께 판매되는 물품. 개수는 품목에 따라 다름.'),
  ('One roll. Its length or weight depends on the item.', 'رول واحد. طوله أو وزنه يعتمد على الصنف.', 'Bir rulo. Uzunluğu veya ağırlığı kaleme bağlıdır.', 'Un rouleau. Sa longueur ou son poids dépend de l’article.', 'Un rollo. Su longitud o peso depende del artículo.', '一卷。长度或重量取决于物料。', 'Eine Rolle. Länge oder Gewicht hängt vom Artikel ab.', 'एक रोल। लंबाई या वज़न आइटम पर निर्भर है।', 'Um rolo. O comprimento ou peso depende do item.', '1ロール。長さや重さは品目によります。', 'Один рулон. Длина или вес зависит от товара.', '한 롤. 길이나 무게는 품목에 따라 다름.'),
  ('One cone, for example of yarn. Its weight depends on the item.', 'بكرة واحدة، مثل بكرة الغزل. وزنها يعتمد على الصنف.', 'Bir koni bobin, örneğin iplik. Ağırlığı kaleme bağlıdır.', 'Un cône, par exemple de fil. Son poids dépend de l’article.', 'Un cono, por ejemplo de hilo. Su peso depende del artículo.', '一个锥形筒，例如纱线。重量取决于物料。', 'Eine Kone, zum Beispiel Garn. Das Gewicht hängt vom Artikel ab.', 'एक कोन, जैसे धागे का। वज़न आइटम पर निर्भर है।', 'Um cone, por exemplo de fio. O peso depende do item.', '糸などのコーン1本。重さは品目によります。', 'Один конус, например пряжи. Вес зависит от товара.', '실 등의 콘 한 개. 무게는 품목에 따라 다름.'),
  ('One box. What is inside depends on the item.', 'صندوق واحد. محتواه يعتمد على الصنف.', 'Bir kutu. İçeriği kaleme bağlıdır.', 'Une boîte. Le contenu dépend de l’article.', 'Una caja. El contenido depende del artículo.', '一盒。内装数量取决于物料。', 'Eine Kiste. Der Inhalt hängt vom Artikel ab.', 'एक बॉक्स। अंदर की मात्रा आइटम पर निर्भर है।', 'Uma caixa. O conteúdo depende do item.', '1箱。中身は品目によります。', 'Один ящик. Содержимое зависит от товара.', '한 상자. 내용물은 품목에 따라 다름.'),
  ('One carton. What is inside depends on the item.', 'كرتونة واحدة. محتواها يعتمد على الصنف.', 'Bir koli. İçeriği kaleme bağlıdır.', 'Un carton. Le contenu dépend de l’article.', 'Un cartón. El contenido depende del artículo.', '一个纸箱。内装数量取决于物料。', 'Ein Karton. Der Inhalt hängt vom Artikel ab.', 'एक कार्टन। अंदर की मात्रा आइटम पर निर्भर है।', 'Uma caixa de papelão. O conteúdo depende do item.', '1カートン。中身は品目によります。', 'Одна картонная коробка. Содержимое зависит от товара.', '한 카톤. 내용물은 품목에 따라 다름.'),
  ('One loaded pallet. What is on it depends on the item.', 'طبلية محملة واحدة. ما عليها يعتمد على الصنف.', 'Bir yüklü palet. Üzerindeki miktar kaleme bağlıdır.', 'Une palette chargée. Son contenu dépend de l’article.', 'Un palé cargado. Su contenido depende del artículo.', '一个满载托盘。装载量取决于物料。', 'Eine beladene Palette. Die Menge hängt vom Artikel ab.', 'एक भरा पैलेट। उस पर की मात्रा आइटम पर निर्भर है।', 'Um palete carregado. O conteúdo depende do item.', '積載済みパレット1枚。積載量は品目によります。', 'Одна загруженная паллета. Содержимое зависит от товара.', '적재된 팔레트 한 개. 적재량은 품목에 따라 다름.'),
  ('One price for the whole service.', 'سعر واحد للخدمة كلها.', 'Tüm hizmet için tek fiyat.', 'Un prix pour tout le service.', 'Un precio por todo el servicio.', '整项服务一个价格。', 'Ein Preis für die ganze Leistung.', 'पूरी सेवा का एक मूल्य।', 'Um preço por todo o serviço.', 'サービス全体で1つの価格。', 'Одна цена за всю услугу.', '서비스 전체에 대한 하나의 가격.'),
  ('One price per shipment.', 'سعر واحد لكل شحنة.', 'Sevkiyat başına tek fiyat.', 'Un prix par expédition.', 'Un precio por envío.', '每票货物一个价格。', 'Ein Preis pro Sendung.', 'प्रति शिपमेंट एक मूल्य।', 'Um preço por remessa.', '出荷ごとに1つの価格。', 'Одна цена за отправку.', '출하당 하나의 가격.'),
  ('One price per trip.', 'سعر واحد لكل رحلة.', 'Sefer başına tek fiyat.', 'Un prix par trajet.', 'Un precio por viaje.', '每次行程一个价格。', 'Ein Preis pro Fahrt.', 'प्रति यात्रा एक मूल्य।', 'Um preço por viagem.', '運行ごとに1つの価格。', 'Одна цена за рейс.', '운행당 하나의 가격.'),
  ('Twenty-foot equivalent unit: a 20-ft container is 1, a 40-ft container is 2.', 'وحدة مكافئة لعشرين قدمًا: حاوية 20 قدم تساوي 1، وحاوية 40 قدم تساوي 2.', 'Yirmi fit eşdeğer birim: 20 ft konteyner 1, 40 ft konteyner 2 sayılır.', 'Équivalent vingt pieds : un conteneur de 20 pieds compte 1, un de 40 pieds compte 2.', 'Unidad equivalente a veinte pies: un contenedor de 20 pies es 1, uno de 40 pies es 2.', '二十英尺标准箱：20 英尺集装箱为 1，40 英尺集装箱为 2。', 'Zwanzig-Fuß-Äquivalent: Ein 20-Fuß-Container zählt 1, ein 40-Fuß-Container 2.', 'बीस-फुट समकक्ष इकाई: 20-फुट कंटेनर 1, 40-फुट कंटेनर 2।', 'Unidade equivalente a vinte pés: um contêiner de 20 pés vale 1, um de 40 pés vale 2.', '20フィート換算単位：20フィートコンテナは1、40フィートコンテナは2。', 'Двадцатифутовый эквивалент: контейнер 20 футов равен 1, 40 футов равен 2.', '20피트 환산 단위: 20피트 컨테이너는 1, 40피트 컨테이너는 2.'),
  ('One air cargo pallet or container.', 'طبلية أو حاوية شحن جوي واحدة.', 'Bir hava kargo paleti veya konteyneri.', 'Une palette ou un conteneur de fret aérien.', 'Un palé o contenedor de carga aérea.', '一个航空货运托盘或集装箱。', 'Eine Luftfrachtpalette oder ein Luftfrachtcontainer.', 'एक हवाई माल पैलेट या कंटेनर।', 'Um palete ou contêiner de carga aérea.', '航空貨物用のパレットまたはコンテナ1台。', 'Одна авиационная паллета или контейнер.', '항공 화물 팔레트 또는 컨테이너 한 개.'),
  ('One price per 45-ft trailer.', 'سعر واحد لكل مقطورة 45 قدم.', '45 ft treyler başına tek fiyat.', 'Un prix par remorque de 45 pieds.', 'Un precio por remolque de 45 pies.', '每辆 45 英尺拖车一个价格。', 'Ein Preis pro 45-Fuß-Trailer.', 'प्रति 45-फुट ट्रेलर एक मूल्य।', 'Um preço por carreta de 45 pés.', '45フィートトレーラーごとに1つの価格。', 'Одна цена за 45-футовый прицеп.', '45피트 트레일러당 하나의 가격.'),
  ('One price per jumbo truck.', 'سعر واحد لكل شاحنة جامبو.', 'Jumbo kamyon başına tek fiyat.', 'Un prix par camion jumbo.', 'Un precio por camión jumbo.', '每辆大型卡车一个价格。', 'Ein Preis pro Jumbo-LKW.', 'प्रति जंबो ट्रक एक मूल्य।', 'Um preço por caminhão jumbo.', 'ジャンボトラックごとに1つの価格。', 'Одна цена за грузовик «джамбо».', '점보 트럭당 하나의 가격.'),
  ('One price per dababa truck, the small city truck.', 'سعر واحد لكل سيارة دبابة، شاحنة المدينة الصغيرة.', 'Küçük şehir kamyoneti dababa başına tek fiyat.', 'Un prix par camion dababa, le petit camion de ville.', 'Un precio por camión dababa, el camión pequeño de ciudad.', '每辆 dababa 小型城市货车一个价格。', 'Ein Preis pro Dababa-LKW, dem kleinen Stadt-LKW.', 'प्रति दबाबा ट्रक (छोटा शहरी ट्रक) एक मूल्य।', 'Um preço por caminhão dababa, o pequeno caminhão urbano.', '小型の市内用トラック、ダバーバごとに1つの価格。', 'Одна цена за «дабабу», малый городской грузовик.', '소형 도심 트럭인 다바바당 하나의 가격.')
) v(en, ar, tr, fr, es, zh, de, hi, pt, ja, ru, ko)
 where exists (select 1 from public.mdx_tables where code = 'UOM')
on conflict do nothing;
select public.fn_app_change_note('Master Data', 'The Unit of Measure list now holds the standard conversions too, so the separate Conversion list is gone. New columns: symbol, base unit, how it converts, metric or US, UN/ECE code, other spellings, description, and the name in all 12 languages. A box, carton, pallet, roll, set or cone no longer counts as one piece: it needs the item''s own conversion. Logistics Managers and Portal Admins see it in Master Data.')
 where exists (select 1 from public.mdx_tables where code = 'UOM');
