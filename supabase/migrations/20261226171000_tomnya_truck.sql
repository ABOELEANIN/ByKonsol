-- A fourth truck for transport at home: the Tomnya, code TMN, for LIN and LOU (owner, 26 December 2026). It stands in the
-- shipment reference and in the choices of a new shipment like DBB, JMB and T45, and has its row in Master Data.
do $$ declare f text; d text; n text; begin
  foreach f in array array['ops.fn_flow_modes(text)', 'ops.trg_leg_load()'] loop
    d := pg_get_functiondef(f::regprocedure);
    n := replace(replace(d, '[''DBB'', ''JMB''', '[''TMN'', ''DBB'', ''JMB'''), '(''DBB'', ''JMB''', '(''TMN'', ''DBB'', ''JMB''');
    if n = d then raise exception '% is not what this change expects', f; end if;
    execute n;
  end loop;
end $$;
update md.flw set allowed_mot = 'TMN,' || allowed_mot, updated_at = now() where flw_code in ('LIN', 'LOU') and allowed_mot = 'DBB,JMB,T45';

-- the price per truck, and the truck itself; its load and its size are not known yet
insert into md.uom select (jsonb_populate_record(u, jsonb_build_object('row_key', 'TMN', 'uom_code', 'TMN', 'updated_at', now(),
    'uom_name', 'Per Tomnya truck', 'description', 'One price per Tomnya, the very small truck.', 'uom_name_ar', 'لكل سيارة تمناية', 'uom_name_de', 'Pro Tomnya-Lkw',
    'uom_name_es', 'Por camión Tomnya', 'uom_name_fr', 'Par camion Tomnya', 'uom_name_hi', 'प्रति तोमनया ट्रक', 'uom_name_ja', 'トムナーヤ・トラックごと', 'uom_name_ko', '톰나야 트럭당',
    'uom_name_pt', 'Por caminhão Tomnya', 'uom_name_ru', 'За грузовик «томнайя»', 'uom_name_tr', 'Tomnya kamyon başına', 'uom_name_zh', '每辆 Tomnya 卡车'))).*
  from md.uom u where u.row_key = 'DBB' on conflict do nothing;
insert into public.name_translations (en, kind, source, ar, tr, fr, es, zh_cn, de, hi, pt, ja, ru, ko)
values ('One price per Tomnya, the very small truck.', 'ui', 'units', 'سعر واحد لكل سيارة تمناية، الشاحنة الصغيرة جدا.', 'Çok küçük kamyon Tomnya başına tek fiyat.', 'Un prix par Tomnya, le très petit camion.',
  'Un precio por Tomnya, el camión muy pequeño.', '每辆 Tomnya 微型卡车一个价格。', 'Ein Preis pro Tomnya, dem sehr kleinen Lkw.', 'प्रति तोमनया, बहुत छोटे ट्रक, एक मूल्य।',
  'Um preço por Tomnya, o caminhão muito pequeno.', '超小型トラック、トムナーヤごとに1つの価格。', 'Одна цена за «томнайю», очень маленький грузовик.', '초소형 트럭 톰나야당 하나의 가격.')
on conflict do nothing;
with name (kind, v) as (values
  ('Mode', '{"mot_name": "Tomnya", "mot_name_ar": "تمناية", "mot_name_de": "Tomnya", "mot_name_es": "Tomnya", "mot_name_fr": "Tomnya", "mot_name_hi": "तोमनया", "mot_name_ja": "トムナーヤ", "mot_name_ko": "톰나야", "mot_name_pt": "Tomnya", "mot_name_ru": "Томнайя", "mot_name_tr": "Tomnya", "mot_name_zh": "Tomnya", "charge_uom": "TMN", "default_equ": "TMN"}'::jsonb),
  ('Equipment', '{"mot_name": "Tomnya (very small truck)", "note": "Very small open truck (Tomnya)", "equ_code": "TMN", "mot_name_ar": "تمناية (شاحنة صغيرة جدا)", "mot_name_de": "Tomnya (sehr kleiner Lkw)", "mot_name_es": "Tomnya (camión muy pequeño)", "mot_name_fr": "Tomnya (très petit camion)", "mot_name_hi": "तोमनया (बहुत छोटा ट्रक)", "mot_name_ja": "トムナーヤ（超小型トラック）", "mot_name_ko": "톰나야 (초소형 트럭)", "mot_name_pt": "Tomnya (caminhão muito pequeno)", "mot_name_ru": "Томнайя (очень маленький грузовик)", "mot_name_tr": "Tomnya (çok küçük kamyon)", "mot_name_zh": "Tomnya（微型卡车）"}'))
insert into md.mot select (jsonb_populate_record(m, name.v || jsonb_build_object('row_key', replace(m.row_key, 'DBB', 'TMN'), 'mot_code', replace(m.mot_code, 'DBB', 'TMN'),
    'parent_mot', replace(m.parent_mot, 'DBB', 'TMN'), 'updated_at', now(), 'capacity_kg', null, 'util_kg', null, 'pallets', null, 'volume_cbm', null, 'length_cm', null, 'width_cm', null, 'height_cm', null))).*
  from md.mot m join name on name.kind = m.row_type where m.row_key in ('DBB', 'DBB-DBB', 'DRF-DBB') order by m.row_type desc on conflict do nothing;
-- the Dababa is a pickup
update md.mot set mot_name = 'Dababa (pickup)', note = 'Pickup with a single cabin (dababa)', updated_at = now(), mot_name_ar = 'دبابة (بيك أب)', mot_name_de = 'Dababa (Pick-up)', mot_name_es = 'Dababa (camioneta pickup)',
  mot_name_fr = 'Dababa (pick-up)', mot_name_hi = 'दबाबा (पिकअप)', mot_name_ja = 'ダババ（ピックアップトラック）', mot_name_ko = '다바바 (픽업트럭)', mot_name_pt = 'Dababa (picape)', mot_name_ru = 'Дабаба (пикап)', mot_name_tr = 'Dababa (pikap)', mot_name_zh = 'Dababa（皮卡）'
  where row_key in ('DBB-DBB', 'DRF-DBB');
select public.fn_app_change_note('Shipments', 'A fourth truck for transport at home: the Tomnya, code TMN. It can be chosen on NEW SHIPMENT (/shipments/new) for LIN and LOU, stands in the reference of the shipment, such as MNL-LOU-TMN-0011, and is in the Master Data lists of modes of transport and units.');
