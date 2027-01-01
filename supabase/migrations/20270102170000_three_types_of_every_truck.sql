-- Every truck has three types (owner, 1 January 2027; docs/adr/0118): open (OP), closed (CL) and refrigerated (RF), for the Tomnya (TM), the Dababa (DB), the Jumbo (JM)
-- and the trailer (TR). The codes TMN, DBB, JMB, JMC, TRO, TRC and T45 are gone. The records of today are divided between the three types: in each organization and mode the
-- shipments take open, closed and refrigerated in turn, by reference; the loads, quotes and trucks of a shipment follow it. A contract price of today counts for all three.
set local lock_timeout = '3s';

create temp table truck_word (code text primary key, fam text, kind text, name text, per text, one text, names jsonb, pers jsonb, ones jsonb) on commit drop;
insert into truck_word values
  ('TMOP', 'TM', 'OP', 'Tomnya, open', 'Per open Tomnya', 'One price per open Tomnya.', '{"ar": "تمناية مفتوحة", "tr": "Tomnya, açık", "fr": "Tomnya, ouvert", "es": "Tomnya, abierto", "zh": "Tomnya，敞开式", "de": "Tomnya, offen", "hi": "तोमनया, खुला", "pt": "Tomnya, aberto", "ja": "トムナーヤ、オープン", "ru": "Томнайя, открытый", "ko": "톰나야, 개방형"}', '{"ar": "لكل تمناية مفتوحة", "tr": "Açık Tomnya başına", "fr": "Par Tomnya ouvert", "es": "Por Tomnya abierto", "zh": "每辆敞开式 Tomnya", "de": "Pro offenem Tomnya", "hi": "प्रति खुला तोमनया", "pt": "Por Tomnya aberto", "ja": "オープントムナーヤごと", "ru": "За открытый Томнайя", "ko": "개방형 톰나야당"}', '{"ar": "سعر واحد لكل تمناية مفتوحة.", "tr": "Açık Tomnya başına tek fiyat.", "fr": "Un prix par Tomnya ouvert.", "es": "Un precio por Tomnya abierto.", "zh": "每辆敞开式 Tomnya一个价格。", "de": "Ein Preis pro offenem Tomnya.", "hi": "प्रति खुला तोमनया एक मूल्य।", "pt": "Um preço por Tomnya aberto.", "ja": "オープントムナーヤごとに1つの価格。", "ru": "Одна цена за открытый Томнайя.", "ko": "개방형 톰나야당 하나의 가격."}'),
  ('TMCL', 'TM', 'CL', 'Tomnya, closed', 'Per closed Tomnya', 'One price per closed Tomnya.', '{"ar": "تمناية مغلقة", "tr": "Tomnya, kapalı", "fr": "Tomnya, fermé", "es": "Tomnya, cerrado", "zh": "Tomnya，封闭式", "de": "Tomnya, geschlossen", "hi": "तोमनया, बंद", "pt": "Tomnya, fechado", "ja": "トムナーヤ、箱型", "ru": "Томнайя, закрытый", "ko": "톰나야, 밀폐형"}', '{"ar": "لكل تمناية مغلقة", "tr": "Kapalı Tomnya başına", "fr": "Par Tomnya fermé", "es": "Por Tomnya cerrado", "zh": "每辆封闭式 Tomnya", "de": "Pro geschlossenem Tomnya", "hi": "प्रति बंद तोमनया", "pt": "Por Tomnya fechado", "ja": "箱型トムナーヤごと", "ru": "За закрытый Томнайя", "ko": "밀폐형 톰나야당"}', '{"ar": "سعر واحد لكل تمناية مغلقة.", "tr": "Kapalı Tomnya başına tek fiyat.", "fr": "Un prix par Tomnya fermé.", "es": "Un precio por Tomnya cerrado.", "zh": "每辆封闭式 Tomnya一个价格。", "de": "Ein Preis pro geschlossenem Tomnya.", "hi": "प्रति बंद तोमनया एक मूल्य।", "pt": "Um preço por Tomnya fechado.", "ja": "箱型トムナーヤごとに1つの価格。", "ru": "Одна цена за закрытый Томнайя.", "ko": "밀폐형 톰나야당 하나의 가격."}'),
  ('TMRF', 'TM', 'RF', 'Tomnya, refrigerated', 'Per refrigerated Tomnya', 'One price per refrigerated Tomnya.', '{"ar": "تمناية مبردة", "tr": "Tomnya, frigorifik", "fr": "Tomnya, frigorifique", "es": "Tomnya, refrigerado", "zh": "Tomnya，冷藏式", "de": "Tomnya, gekühlt", "hi": "तोमनया, रेफ्रिजरेटेड", "pt": "Tomnya, refrigerado", "ja": "トムナーヤ、冷蔵", "ru": "Томнайя, рефрижераторный", "ko": "톰나야, 냉장형"}', '{"ar": "لكل تمناية مبردة", "tr": "Frigorifik Tomnya başına", "fr": "Par Tomnya frigorifique", "es": "Por Tomnya refrigerado", "zh": "每辆冷藏式 Tomnya", "de": "Pro gekühltem Tomnya", "hi": "प्रति रेफ्रिजरेटेड तोमनया", "pt": "Por Tomnya refrigerado", "ja": "冷蔵トムナーヤごと", "ru": "За рефрижераторный Томнайя", "ko": "냉장형 톰나야당"}', '{"ar": "سعر واحد لكل تمناية مبردة.", "tr": "Frigorifik Tomnya başına tek fiyat.", "fr": "Un prix par Tomnya frigorifique.", "es": "Un precio por Tomnya refrigerado.", "zh": "每辆冷藏式 Tomnya一个价格。", "de": "Ein Preis pro gekühltem Tomnya.", "hi": "प्रति रेफ्रिजरेटेड तोमनया एक मूल्य।", "pt": "Um preço por Tomnya refrigerado.", "ja": "冷蔵トムナーヤごとに1つの価格。", "ru": "Одна цена за рефрижераторный Томнайя.", "ko": "냉장형 톰나야당 하나의 가격."}'),
  ('DBOP', 'DB', 'OP', 'Dababa, open', 'Per open Dababa', 'One price per open Dababa.', '{"ar": "دبابة مفتوحة", "tr": "Dababa, açık", "fr": "Dababa, ouvert", "es": "Dababa, abierta", "zh": "Dababa，敞开式", "de": "Dababa, offen", "hi": "दबाबा, खुला", "pt": "Dababa, aberta", "ja": "ダババ、オープン", "ru": "Дабаба, открытый", "ko": "다바바, 개방형"}', '{"ar": "لكل دبابة مفتوحة", "tr": "Açık Dababa başına", "fr": "Par Dababa ouvert", "es": "Por Dababa abierta", "zh": "每辆敞开式 Dababa", "de": "Pro offenem Dababa", "hi": "प्रति खुला दबाबा", "pt": "Por Dababa aberta", "ja": "オープンダババごと", "ru": "За открытый Дабаба", "ko": "개방형 다바바당"}', '{"ar": "سعر واحد لكل دبابة مفتوحة.", "tr": "Açık Dababa başına tek fiyat.", "fr": "Un prix par Dababa ouvert.", "es": "Un precio por Dababa abierta.", "zh": "每辆敞开式 Dababa一个价格。", "de": "Ein Preis pro offenem Dababa.", "hi": "प्रति खुला दबाबा एक मूल्य।", "pt": "Um preço por Dababa aberta.", "ja": "オープンダババごとに1つの価格。", "ru": "Одна цена за открытый Дабаба.", "ko": "개방형 다바바당 하나의 가격."}'),
  ('DBCL', 'DB', 'CL', 'Dababa, closed', 'Per closed Dababa', 'One price per closed Dababa.', '{"ar": "دبابة مغلقة", "tr": "Dababa, kapalı", "fr": "Dababa, fermé", "es": "Dababa, cerrada", "zh": "Dababa，封闭式", "de": "Dababa, geschlossen", "hi": "दबाबा, बंद", "pt": "Dababa, fechada", "ja": "ダババ、箱型", "ru": "Дабаба, закрытый", "ko": "다바바, 밀폐형"}', '{"ar": "لكل دبابة مغلقة", "tr": "Kapalı Dababa başına", "fr": "Par Dababa fermé", "es": "Por Dababa cerrada", "zh": "每辆封闭式 Dababa", "de": "Pro geschlossenem Dababa", "hi": "प्रति बंद दबाबा", "pt": "Por Dababa fechada", "ja": "箱型ダババごと", "ru": "За закрытый Дабаба", "ko": "밀폐형 다바바당"}', '{"ar": "سعر واحد لكل دبابة مغلقة.", "tr": "Kapalı Dababa başına tek fiyat.", "fr": "Un prix par Dababa fermé.", "es": "Un precio por Dababa cerrada.", "zh": "每辆封闭式 Dababa一个价格。", "de": "Ein Preis pro geschlossenem Dababa.", "hi": "प्रति बंद दबाबा एक मूल्य।", "pt": "Um preço por Dababa fechada.", "ja": "箱型ダババごとに1つの価格。", "ru": "Одна цена за закрытый Дабаба.", "ko": "밀폐형 다바바당 하나의 가격."}'),
  ('DBRF', 'DB', 'RF', 'Dababa, refrigerated', 'Per refrigerated Dababa', 'One price per refrigerated Dababa.', '{"ar": "دبابة مبردة", "tr": "Dababa, frigorifik", "fr": "Dababa, frigorifique", "es": "Dababa, refrigerada", "zh": "Dababa，冷藏式", "de": "Dababa, gekühlt", "hi": "दबाबा, रेफ्रिजरेटेड", "pt": "Dababa, refrigerada", "ja": "ダババ、冷蔵", "ru": "Дабаба, рефрижераторный", "ko": "다바바, 냉장형"}', '{"ar": "لكل دبابة مبردة", "tr": "Frigorifik Dababa başına", "fr": "Par Dababa frigorifique", "es": "Por Dababa refrigerada", "zh": "每辆冷藏式 Dababa", "de": "Pro gekühltem Dababa", "hi": "प्रति रेफ्रिजरेटेड दबाबा", "pt": "Por Dababa refrigerada", "ja": "冷蔵ダババごと", "ru": "За рефрижераторный Дабаба", "ko": "냉장형 다바바당"}', '{"ar": "سعر واحد لكل دبابة مبردة.", "tr": "Frigorifik Dababa başına tek fiyat.", "fr": "Un prix par Dababa frigorifique.", "es": "Un precio por Dababa refrigerada.", "zh": "每辆冷藏式 Dababa一个价格。", "de": "Ein Preis pro gekühltem Dababa.", "hi": "प्रति रेफ्रिजरेटेड दबाबा एक मूल्य।", "pt": "Um preço por Dababa refrigerada.", "ja": "冷蔵ダババごとに1つの価格。", "ru": "Одна цена за рефрижераторный Дабаба.", "ko": "냉장형 다바바당 하나의 가격."}'),
  ('JMOP', 'JM', 'OP', 'Jumbo truck, open', 'Per open jumbo truck', 'One price per open jumbo truck.', '{"ar": "شاحنة جامبو مفتوحة", "tr": "Jumbo kamyon, açık", "fr": "Camion jumbo, ouvert", "es": "Camión jumbo, abierto", "zh": "Jumbo 卡车，敞开式", "de": "Jumbo-Lkw, offen", "hi": "जंबो ट्रक, खुला", "pt": "Caminhão jumbo, aberto", "ja": "ジャンボトラック、オープン", "ru": "Грузовик джамбо, открытый", "ko": "점보 트럭, 개방형"}', '{"ar": "لكل شاحنة جامبو مفتوحة", "tr": "Açık jumbo kamyon başına", "fr": "Par camion jumbo ouvert", "es": "Por camión jumbo abierto", "zh": "每辆敞开式 Jumbo 卡车", "de": "Pro offenem Jumbo-Lkw", "hi": "प्रति खुला जंबो ट्रक", "pt": "Por caminhão jumbo aberto", "ja": "オープンジャンボトラックごと", "ru": "За открытый грузовик джамбо", "ko": "개방형 점보 트럭당"}', '{"ar": "سعر واحد لكل شاحنة جامبو مفتوحة.", "tr": "Açık jumbo kamyon başına tek fiyat.", "fr": "Un prix par camion jumbo ouvert.", "es": "Un precio por camión jumbo abierto.", "zh": "每辆敞开式 Jumbo 卡车一个价格。", "de": "Ein Preis pro offenem Jumbo-Lkw.", "hi": "प्रति खुला जंबो ट्रक एक मूल्य।", "pt": "Um preço por caminhão jumbo aberto.", "ja": "オープンジャンボトラックごとに1つの価格。", "ru": "Одна цена за открытый грузовик джамбо.", "ko": "개방형 점보 트럭당 하나의 가격."}'),
  ('JMCL', 'JM', 'CL', 'Jumbo truck, closed', 'Per closed jumbo truck', 'One price per closed jumbo truck.', '{"ar": "شاحنة جامبو مغلقة", "tr": "Jumbo kamyon, kapalı", "fr": "Camion jumbo, fermé", "es": "Camión jumbo, cerrado", "zh": "Jumbo 卡车，封闭式", "de": "Jumbo-Lkw, geschlossen", "hi": "जंबो ट्रक, बंद", "pt": "Caminhão jumbo, fechado", "ja": "ジャンボトラック、箱型", "ru": "Грузовик джамбо, закрытый", "ko": "점보 트럭, 밀폐형"}', '{"ar": "لكل شاحنة جامبو مغلقة", "tr": "Kapalı jumbo kamyon başına", "fr": "Par camion jumbo fermé", "es": "Por camión jumbo cerrado", "zh": "每辆封闭式 Jumbo 卡车", "de": "Pro geschlossenem Jumbo-Lkw", "hi": "प्रति बंद जंबो ट्रक", "pt": "Por caminhão jumbo fechado", "ja": "箱型ジャンボトラックごと", "ru": "За закрытый грузовик джамбо", "ko": "밀폐형 점보 트럭당"}', '{"ar": "سعر واحد لكل شاحنة جامبو مغلقة.", "tr": "Kapalı jumbo kamyon başına tek fiyat.", "fr": "Un prix par camion jumbo fermé.", "es": "Un precio por camión jumbo cerrado.", "zh": "每辆封闭式 Jumbo 卡车一个价格。", "de": "Ein Preis pro geschlossenem Jumbo-Lkw.", "hi": "प्रति बंद जंबो ट्रक एक मूल्य।", "pt": "Um preço por caminhão jumbo fechado.", "ja": "箱型ジャンボトラックごとに1つの価格。", "ru": "Одна цена за закрытый грузовик джамбо.", "ko": "밀폐형 점보 트럭당 하나의 가격."}'),
  ('JMRF', 'JM', 'RF', 'Jumbo truck, refrigerated', 'Per refrigerated jumbo truck', 'One price per refrigerated jumbo truck.', '{"ar": "شاحنة جامبو مبردة", "tr": "Jumbo kamyon, frigorifik", "fr": "Camion jumbo, frigorifique", "es": "Camión jumbo, refrigerado", "zh": "Jumbo 卡车，冷藏式", "de": "Jumbo-Lkw, gekühlt", "hi": "जंबो ट्रक, रेफ्रिजरेटेड", "pt": "Caminhão jumbo, refrigerado", "ja": "ジャンボトラック、冷蔵", "ru": "Грузовик джамбо, рефрижераторный", "ko": "점보 트럭, 냉장형"}', '{"ar": "لكل شاحنة جامبو مبردة", "tr": "Frigorifik jumbo kamyon başına", "fr": "Par camion jumbo frigorifique", "es": "Por camión jumbo refrigerado", "zh": "每辆冷藏式 Jumbo 卡车", "de": "Pro gekühltem Jumbo-Lkw", "hi": "प्रति रेफ्रिजरेटेड जंबो ट्रक", "pt": "Por caminhão jumbo refrigerado", "ja": "冷蔵ジャンボトラックごと", "ru": "За рефрижераторный грузовик джамбо", "ko": "냉장형 점보 트럭당"}', '{"ar": "سعر واحد لكل شاحنة جامبو مبردة.", "tr": "Frigorifik jumbo kamyon başına tek fiyat.", "fr": "Un prix par camion jumbo frigorifique.", "es": "Un precio por camión jumbo refrigerado.", "zh": "每辆冷藏式 Jumbo 卡车一个价格。", "de": "Ein Preis pro gekühltem Jumbo-Lkw.", "hi": "प्रति रेफ्रिजरेटेड जंबो ट्रक एक मूल्य।", "pt": "Um preço por caminhão jumbo refrigerado.", "ja": "冷蔵ジャンボトラックごとに1つの価格。", "ru": "Одна цена за рефрижераторный грузовик джамбо.", "ko": "냉장형 점보 트럭당 하나의 가격."}'),
  ('TROP', 'TR', 'OP', 'Trailer, open', 'Per open trailer', 'One price per open trailer.', '{"ar": "تريلا مفتوحة", "tr": "Tır, açık", "fr": "Semi-remorque, ouverte", "es": "Tráiler, abierto", "zh": "挂车，敞开式", "de": "Sattelzug, offen", "hi": "ट्रेलर, खुला", "pt": "Carreta, aberta", "ja": "トレーラー、オープン", "ru": "Прицеп, открытый", "ko": "트레일러, 개방형"}', '{"ar": "لكل تريلا مفتوحة", "tr": "Açık tır başına", "fr": "Par semi-remorque ouverte", "es": "Por tráiler abierto", "zh": "每辆敞开式挂车", "de": "Pro offenem Sattelzug", "hi": "प्रति खुला ट्रेलर", "pt": "Por carreta aberta", "ja": "オープントレーラーごと", "ru": "За открытый прицеп", "ko": "개방형 트레일러당"}', '{"ar": "سعر واحد لكل تريلا مفتوحة.", "tr": "Açık tır başına tek fiyat.", "fr": "Un prix par semi-remorque ouverte.", "es": "Un precio por tráiler abierto.", "zh": "每辆敞开式挂车一个价格。", "de": "Ein Preis pro offenem Sattelzug.", "hi": "प्रति खुला ट्रेलर एक मूल्य।", "pt": "Um preço por carreta aberta.", "ja": "オープントレーラーごとに1つの価格。", "ru": "Одна цена за открытый прицеп.", "ko": "개방형 트레일러당 하나의 가격."}'),
  ('TRCL', 'TR', 'CL', 'Trailer, closed', 'Per closed trailer', 'One price per closed trailer.', '{"ar": "تريلا مغلقة", "tr": "Tır, kapalı", "fr": "Semi-remorque, fermée", "es": "Tráiler, cerrado", "zh": "挂车，封闭式", "de": "Sattelzug, geschlossen", "hi": "ट्रेलर, बंद", "pt": "Carreta, fechada", "ja": "トレーラー、箱型", "ru": "Прицеп, закрытый", "ko": "트레일러, 밀폐형"}', '{"ar": "لكل تريلا مغلقة", "tr": "Kapalı tır başına", "fr": "Par semi-remorque fermée", "es": "Por tráiler cerrado", "zh": "每辆封闭式挂车", "de": "Pro geschlossenem Sattelzug", "hi": "प्रति बंद ट्रेलर", "pt": "Por carreta fechada", "ja": "箱型トレーラーごと", "ru": "За закрытый прицеп", "ko": "밀폐형 트레일러당"}', '{"ar": "سعر واحد لكل تريلا مغلقة.", "tr": "Kapalı tır başına tek fiyat.", "fr": "Un prix par semi-remorque fermée.", "es": "Un precio por tráiler cerrado.", "zh": "每辆封闭式挂车一个价格。", "de": "Ein Preis pro geschlossenem Sattelzug.", "hi": "प्रति बंद ट्रेलर एक मूल्य।", "pt": "Um preço por carreta fechada.", "ja": "箱型トレーラーごとに1つの価格。", "ru": "Одна цена за закрытый прицеп.", "ko": "밀폐형 트레일러당 하나의 가격."}'),
  ('TRRF', 'TR', 'RF', 'Trailer, refrigerated', 'Per refrigerated trailer', 'One price per refrigerated trailer.', '{"ar": "تريلا مبردة", "tr": "Tır, frigorifik", "fr": "Semi-remorque, frigorifique", "es": "Tráiler, refrigerado", "zh": "挂车，冷藏式", "de": "Sattelzug, gekühlt", "hi": "ट्रेलर, रेफ्रिजरेटेड", "pt": "Carreta, refrigerada", "ja": "トレーラー、冷蔵", "ru": "Прицеп, рефрижераторный", "ko": "트레일러, 냉장형"}', '{"ar": "لكل تريلا مبردة", "tr": "Frigorifik tır başına", "fr": "Par semi-remorque frigorifique", "es": "Por tráiler refrigerado", "zh": "每辆冷藏式挂车", "de": "Pro gekühltem Sattelzug", "hi": "प्रति रेफ्रिजरेटेड ट्रेलर", "pt": "Por carreta refrigerada", "ja": "冷蔵トレーラーごと", "ru": "За рефрижераторный прицеп", "ko": "냉장형 트레일러당"}', '{"ar": "سعر واحد لكل تريلا مبردة.", "tr": "Frigorifik tır başına tek fiyat.", "fr": "Un prix par semi-remorque frigorifique.", "es": "Un precio por tráiler refrigerado.", "zh": "每辆冷藏式挂车一个价格。", "de": "Ein Preis pro gekühltem Sattelzug.", "hi": "प्रति रेफ्रिजरेटेड ट्रेलर एक मूल्य।", "pt": "Um preço por carreta refrigerada.", "ja": "冷蔵トレーラーごとに1つの価格。", "ru": "Одна цена за рефрижераторный прицеп.", "ko": "냉장형 트레일러당 하나의 가격."}');
create function pg_temp.fam(p text) returns text language sql immutable as $$
  select case when p = 'TMN' then 'TM' when p = 'DBB' then 'DB' when p in ('JMB', 'JMC') then 'JM' when p in ('TRO', 'TRC', 'T45') then 'TR' end $$;
create function pg_temp.truck(p text, p_kind text) returns text language sql immutable as $$ select coalesce(pg_temp.fam(p) || p_kind, p) $$;
-- every code in a text, for the truck of one shipment
create function pg_temp.recode(p text, p_kind text) returns text language sql immutable as $$
  select regexp_replace(regexp_replace(regexp_replace(regexp_replace(p, '\mTMN\M', 'TM' || p_kind, 'g'), '\mDBB\M', 'DB' || p_kind, 'g'), '\mJM[BC]\M', 'JM' || p_kind, 'g'), '\m(TRO|TRC|T45)\M', 'TR' || p_kind, 'g') $$;
-- a text that names them keeps what its code said: TRC was the closed trailer, TRO the open one
create function pg_temp.said(p text) returns text language sql immutable as $$
  select regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(p, '\mTMN\M', 'TMOP', 'g'), '\mDBB\M', 'DBOP', 'g'), '\mJMB\M', 'JMOP', 'g'), '\mJMC\M', 'JMCL', 'g'), '\mTRO\M', 'TROP', 'g'), '\m(TRC|T45)\M', 'TRCL', 'g') $$;

-- ---------- which type each shipment and its load get ----------
create temp table truck_group on commit drop as
  select s.id as shipment_id, s.tenant_id, s.mot_code, s.reference,
      coalesce((select r.load_id from ops.load_request r where r.request_id = s.id order by r.load_id limit 1), (select l.id from ops.load_plan l where l.shipment_id = s.id order by l.id limit 1), s.id) as key,
      coalesce(pg_temp.fam(s.truck_code), (select min(pg_temp.fam(e.code)) from ops.load_plan l join ops.load_equipment e on e.load_id = l.id where l.shipment_id = s.id),
        (select min(pg_temp.fam(u.size_type)) from ops.consignment_unit u where u.shipment_id = s.id), 'XX') as fam
    from public.shipments s
    where pg_temp.fam(s.truck_code) is not null
      or exists (select 1 from ops.consignment_unit u where u.shipment_id = s.id and pg_temp.fam(u.size_type) is not null)
      or exists (select 1 from ops.load_plan l join ops.load_equipment e on e.load_id = l.id left join ops.load_request r on r.load_id = l.id where s.id in (l.shipment_id, r.request_id) and pg_temp.fam(e.code) is not null)
      or exists (select 1 from ops.tender d join ops.tender_type y on y.tender_id = d.id where d.shipment_id = s.id and pg_temp.fam(y.code) is not null)
      or exists (select 1 from public.quotations q where q.shipment_id = s.id and pg_temp.fam(q.freight_code) is not null);
create temp table truck_kind on commit drop as
  select g.key, (array['OP', 'CL', 'RF'])[1 + (row_number() over (partition by g.tenant_id, g.mot_code, g.fam order by g.reference, g.key) - 1) % 3] as kind
    from (select x.key, min(x.tenant_id::text) as tenant_id, min(x.mot_code) as mot_code, min(x.fam) as fam, min(x.reference) as reference from truck_group x group by x.key) g;
create temp table truck_of on commit drop as select g.shipment_id, k.kind from truck_group g join truck_kind k on k.key = g.key;
create unique index on truck_of (shipment_id);

-- ---------- the equipment of the modes ----------
insert into ops.freight_type (mot_code, code, place, basis, usual)
  select m.mot, w.code, row_number() over (partition by m.mot order by array_position(array['TM', 'DB', 'JM', 'TR'], w.fam), array_position(array['OP', 'CL', 'RF'], w.kind)), 'TRUCK', false
    from unnest(array['DOM', 'FTL', 'GRP']) m (mot) join truck_word w on m.mot = 'DOM' or w.fam in ('JM', 'TR');
update ops.tender_type y set code = pg_temp.truck(y.code, k.kind) from ops.tender d join truck_of k on k.shipment_id = d.shipment_id where d.id = y.tender_id and pg_temp.fam(y.code) is not null;
delete from ops.freight_type f where pg_temp.fam(f.code) is not null;

-- what a shipment learns from its people, not from this change
alter table public.quotations disable trigger zz_learn;
alter table public.shipments disable trigger zz_learn;
update public.quotations q set freight_code = pg_temp.truck(q.freight_code, k.kind), rate_lines = pg_temp.recode(q.rate_lines::text, k.kind)::jsonb from truck_of k
  where k.shipment_id = q.shipment_id and (pg_temp.fam(q.freight_code) is not null or q.rate_lines::text ~ '\m(TMN|DBB|JMB|JMC|TRO|TRC|T45)\M');
update ops.consignment_unit u set size_type = pg_temp.truck(u.size_type, k.kind) from truck_of k where k.shipment_id = u.shipment_id and pg_temp.fam(u.size_type) is not null;
update ops.load_equipment e set code = pg_temp.truck(e.code, coalesce((select k.kind from truck_kind k where k.key = e.load_id), 'OP')),
    place = coalesce((select min(f.place) from ops.freight_type f where f.code = pg_temp.truck(e.code, 'OP') and f.mot_code = 'DOM'), e.place) where pg_temp.fam(e.code) is not null;
update ops.load_plan l set offer = pg_temp.recode(l.offer::text, k.kind)::jsonb from truck_kind k where k.key = l.id and l.offer::text ~ '\m(TMN|DBB|JMB|JMC|TRO|TRC|T45)\M';
alter table public.shipments drop constraint shipments_truck_code_check;
update public.shipments s set truck_code = pg_temp.truck(s.truck_code, k.kind) from truck_of k where k.shipment_id = s.id and pg_temp.fam(s.truck_code) is not null;
-- the trucks of the service providers, in turn by number plate
update ops.provider_vehicle v set truck_code = pg_temp.fam(v.truck_code) || (array['OP', 'CL', 'RF'])[1 + (x.n - 1) % 3]
  from (select y.id, row_number() over (partition by y.provider_organization_id order by y.plate, y.id) as n from ops.provider_vehicle y where pg_temp.fam(y.truck_code) is not null) x where x.id = v.id;

-- ---------- the prices of the contracts ----------
create temp table truck_price on commit drop as select c.id, pg_temp.fam(c.freight_code) as fam, case when c.freight_code in ('TRC', 'JMC', 'T45') then 'CL' else 'OP' end as kind,
    to_jsonb(c) - '{id,price,minimum,steps,step_way,tax_pct,updated_at,previous_id,freight_code}'::text[] as what from ops.contract_price c where pg_temp.fam(c.freight_code) is not null;
create temp table truck_price_new on commit drop as
  -- one source for a type that has no price yet: the closed truck before the open one
  select c.id as old_id, gen_random_uuid() as id, p.fam || k.kind as code
    from truck_price p join ops.contract_price c on c.id = p.id cross join (values ('OP'), ('CL'), ('RF')) k (kind)
    where not exists (select 1 from truck_price h where h.what = p.what and h.fam = p.fam and h.kind = k.kind)
      and p.kind = (select min(h.kind) from truck_price h where h.what = p.what and h.fam = p.fam);
insert into ops.contract_price select (jsonb_populate_record(c, jsonb_build_object('id', n.id, 'freight_code', n.code, 'updated_at', now(), 'previous_id', null))).* from truck_price_new n join ops.contract_price c on c.id = n.old_id;
update ops.contract_price c set previous_id = b.id from truck_price_new n join ops.contract_price o on o.id = n.old_id join truck_price_new b on b.old_id = o.previous_id and b.code = n.code where c.id = n.id;
update ops.contract_price c set freight_code = p.fam || p.kind from truck_price p where p.id = c.id;
comment on table ops.consignment_unit is 'One row for each container or truck of a shipment. Of a truck (unit_type TRAILER) container_no is the truck number and size_type its type: DBOP, JMCL, TRRF.';
comment on column ops.contract_price.freight_code is 'The truck (TMOP, TRCL) or the step of weight or volume (<10KGM) this price is for, as in ops.freight_type';

-- ---------- the functions that name them ----------
do $do$
declare r record; v text; n int;
begin
  for r in select * from (values
    ('ops.trg_leg_load()', 1, 'v_said text := case upper(trim(new.mode)) when ''T45'' then ''TRC'' else upper(trim(new.mode)) end;', 'v_said text := upper(trim(new.mode));'),
    ('ops.trg_leg_load()', 1, 'when v_said in (''DOM'', ''TMN'', ''DBB'', ''JMB'', ''TRO'', ''TRC'') then ''LAND''', 'when v_said = ''DOM'' or v_said ~ ''^(TM|DB|JM|TR)(OP|CL|RF)$'' then ''LAND'''),
    ('ops.trg_leg_load()', 1, 'if v_said in (''TMN'', ''DBB'', ''JMB'', ''TRO'', ''TRC'') then', 'if v_said ~ ''^(TM|DB|JM|TR)(OP|CL|RF)$'' then'),
    ('ops.trg_shipment_reference()', 1, '
  if new.mot_code = ''T45'' then new.mot_code := ''TRC''; end if;', ''),
    ('ops.trg_shipment_reference()', 1, 'new.mot_code in (''TMN'', ''DBB'', ''JMB'', ''TRO'', ''TRC'')', 'new.mot_code ~ ''^(TM|DB|JM|TR)(OP|CL|RF)$'''),
    -- a refrigerated truck has a temperature, and nobody has to fill it in
    ('ops.fn_unit_fields(text, boolean)', 1, '"driver", "phone", "seal"]'' end::jsonb,', '"driver", "phone", "seal"]'' end::jsonb || case when p_code ~ ''RF$'' then ''["temperature"]'' else ''[]'' end::jsonb,'),
    ('ops.fn_booking_units_write(uuid, jsonb)', 1, '
      if (v ->> ''temperature'')::numeric not between -90 and 60 then raise exception ''The temperature is between -90 and 60 degrees'' using errcode = ''BKORD''; end if;', ''),
    ('ops.fn_booking_units_write(uuid, jsonb)', 1, '
      if exists (select 1 from unnest(array[''loading'', ''etd'', ''eta'']) k', '
      if v ->> ''temperature'' !~ ''^-?[0-9]{1,3}([.][0-9]{1,3})?$'' then raise exception ''Enter a number'' using errcode = ''BKORD''; end if;
      if exists (select 1 from unnest(array[''loading'', ''etd'', ''eta'']) k'),
    ('ops.fn_booking_units_write(uuid, jsonb)', 1, '
    if v_no is not null and exists (select 1 from ops.consignment_unit c where', '
    if (v ->> ''temperature'')::numeric not between -90 and 60 then raise exception ''The temperature is between -90 and 60 degrees'' using errcode = ''BKORD''; end if;
    if v_no is not null and exists (select 1 from ops.consignment_unit c where')
  ) x (fn, times, was, now) loop
    v := pg_get_functiondef(r.fn::regprocedure);
    n := (length(v) - length(replace(v, r.was, ''))) / length(r.was);
    if n <> r.times then raise exception '%: % was found % times', r.fn, r.was, n; end if;
    execute replace(v, r.was, r.now);
  end loop;
end $do$;

-- ---------- Master Data: units and modes of transport ----------
set constraints all deferred;
insert into public.name_translations (en, kind, source, ar, tr, fr, es, zh_cn, de, hi, pt, ja, ru, ko)
  select w.one, 'ui', 'units', w.ones ->> 'ar', w.ones ->> 'tr', w.ones ->> 'fr', w.ones ->> 'es', w.ones ->> 'zh', w.ones ->> 'de', w.ones ->> 'hi', w.ones ->> 'pt', w.ones ->> 'ja', w.ones ->> 'ru', w.ones ->> 'ko' from truck_word w on conflict do nothing;
create function pg_temp.names(p jsonb, p_column text) returns jsonb language sql immutable as $$ select jsonb_object_agg(p_column || '_' || e.key, e.value) from jsonb_each(p) e $$;
insert into md.uom select (jsonb_populate_record(null::md.uom, to_jsonb(u) || jsonb_build_object('row_key', w.code, 'uom_code', w.code, 'uom_name', w.per, 'description', w.one, 'updated_at', now()) || pg_temp.names(w.pers, 'uom_name'))).*
  from truck_word w join lateral (select x.* from md.uom x where pg_temp.fam(x.uom_code) = w.fam order by (x.uom_code = 'TRC') desc, x.uom_code limit 1) u on true;
delete from md.uom u where pg_temp.fam(u.uom_code) is not null;
-- the same bed for the three. An open truck has no height or volume to fill, but the sides of the Dababa; nobody measured the box of a closed Tomnya or Dababa yet
create temp table truck_mot on commit drop as select distinct on (m.tenant_id, m.parent_mot, pg_temp.fam(m.equ_code)) pg_temp.fam(m.equ_code) as fam, m.parent_mot as mot, to_jsonb(m) as j
  from md.mot m where pg_temp.fam(m.equ_code) is not null order by m.tenant_id, m.parent_mot, pg_temp.fam(m.equ_code), (m.equ_code in ('TRC', 'JMC')) desc;
insert into truck_mot select t.fam, x.mot, t.j || jsonb_build_object('parent_mot', x.mot) from truck_mot t, unnest(array['FTL', 'GRP']) x (mot)
  where t.fam = 'JM' and t.mot = 'DOM' and exists (select 1 from md.mot m where m.tenant_id = (t.j ->> 'tenant_id')::uuid and m.row_key = x.mot) and not exists (select 1 from truck_mot o where o.fam = 'JM' and o.mot = x.mot);
insert into md.mot select (jsonb_populate_record(null::md.mot, t.j || jsonb_build_object('row_key', t.mot || '-' || w.code, 'mot_code', t.mot || '-' || w.code, 'equ_code', w.code, 'mot_name', w.name, 'updated_at', now(),
    'applies_to_mot', case when w.fam in ('JM', 'TR') then 'DOM,FTL,GRP' else 'DOM' end, 'note', case w.fam when 'JM' then 'Jumbo truck' when 'TR' then '45 ft semi-trailer' when 'DB' then 'Pickup with a single cabin (dababa)' else 'Very small truck (Tomnya)' end)
    || case when w.fam in ('JM', 'TR') and w.kind = 'OP' or w.fam = 'DB' and w.kind <> 'OP' then '{"height_cm": null, "volume_cbm": null}' else '{}' end::jsonb || pg_temp.names(w.names, 'mot_name'))).*
  from truck_mot t join truck_word w on w.fam = t.fam;
update md.mot set default_equ = case when row_key = 'DOM' then 'JMOP' when pg_temp.fam(default_equ) = 'TR' then 'TRCL' else pg_temp.said(default_equ) end, updated_at = now() where pg_temp.fam(default_equ) is not null;
update md.mot set charge_uom = pg_temp.said(charge_uom), updated_at = now() where pg_temp.fam(charge_uom) is not null;
update md.svc set charge_uom = pg_temp.said(charge_uom), updated_at = now() where pg_temp.fam(charge_uom) is not null;
delete from md.mot m where pg_temp.fam(m.equ_code) is not null;
set constraints all immediate;

-- ---------- Master Data: which places take which truck ----------
do $do$
declare v_add text; v_drop text;
begin
  -- a new column starts with what the place said for the truck before; none says anything about the Tomnya yet
  select string_agg(format('add column if not exists %I boolean%s', lower(w.code), case w.fam when 'DB' then ' generated always as (dbb) stored' when 'JM' then ' generated always as (jmb) stored' when 'TR' then ' generated always as (t45) stored' else '' end), ', '),
      string_agg(format('alter column %I drop expression', lower(w.code)), ', ') filter (where w.fam <> 'TM') into v_add, v_drop from truck_word w;
  execute 'alter table md.unl ' || v_add;
  execute 'alter table md.unl ' || v_drop;
end $do$;
update public.mdx_tables t set cols = (select jsonb_agg(x.col order by x.at, x.n) from (
      select c.col, c.at, 0 as n from jsonb_array_elements(t.cols) with ordinality c (col, at) where pg_temp.fam(c.col ->> 'n') is null
      union all select jsonb_build_object('n', w.code, 't', 'yesno'), d.at, row_number() over (order by array_position(array['TM', 'DB', 'JM', 'TR'], w.fam), array_position(array['OP', 'CL', 'RF'], w.kind))
        from truck_word w, (select min(c.at) as at from jsonb_array_elements(t.cols) with ordinality c (col, at) where c.col ->> 'n' = 'DBB') d) x), updated_at = now()
  where t.code = 'UNL' and exists (select 1 from jsonb_array_elements(t.cols) c where c ->> 'n' = 'DBB');
-- the trigger on public.mdx_tables built the view public.mdx_rows again; a database built from the files has no rows there, so its view gets the same here
do $do$
declare v text := pg_get_viewdef('public.mdx_rows'::regclass); v_one text := '''%s'', CASE WHEN unl.%s THEN ''Y''::text WHEN (NOT unl.%s) THEN ''N''::text ELSE NULL::text END,'; r record;
begin
  if position('unl.dbb' in v) = 0 then return; end if;
  for r in select x.was, (select string_agg(format(v_one, w.code, lower(w.code), lower(w.code)), ' ' order by w.code) from truck_word w where w.fam = any (x.fams)) as now from (values ('DBB', array['TM', 'DB']), ('JMB', array['JM']), ('T45', array['TR'])) x (was, fams) loop
    v := regexp_replace(v, '''' || r.was || ''',\s+CASE\s+WHEN unl\.\w+ THEN ''Y''::text\s+WHEN \(NOT unl\.\w+\) THEN ''N''::text\s+ELSE NULL::text\s+END,', r.now);
  end loop;
  execute 'create or replace view public.mdx_rows as ' || v;
end $do$;
alter table md.unl drop column dbb, drop column jmb, drop column t45;
update public.ui_table_layouts l set pref = jsonb_set(l.pref, '{widths}', (l.pref -> 'widths') - '{DBB,JMB,T45}'::text[]) where l.pref -> 'widths' ?| array['DBB', 'JMB', 'T45'];

-- ---------- the documentation in the app ----------
create function pg_temp.doc(p text) returns text language sql immutable as $$
  select pg_temp.said(regexp_replace(p, 'TMN([^A-Z]{1,3})DBB[^A-Z]{1,3}JMB[^A-Z]{1,3}JMC[^A-Z]{1,3}TRO[^A-Z]{1,3}TRC', 'TMOP\1TMCL\1TMRF\1DBOP\1DBCL\1DBRF\1JMOP\1JMCL\1JMRF\1TROP\1TRCL\1TRRF', 'g')) $$;
create temp table truck_doc on commit drop as select s.id, s.heading, s.body from public.app_doc_sections s where s.heading || s.body ~ '(TMN|DBB|JMB|JMC|TRO|TRC|T45)' and pg_temp.doc(s.body) <> s.body;
update public.app_doc_sections s set body = pg_temp.doc(s.body) from truck_doc d where d.id = s.id;
update public.app_doc_section_i18n i set body = regexp_replace(pg_temp.doc(i.body), 'TMN', 'TMOP', 'g'), src_md5 = case when i.src_md5 = md5(d.heading || d.body) then md5(s.heading || s.body) else i.src_md5 end
  from truck_doc d join public.app_doc_sections s on s.id = d.id where i.section_id = d.id;

alter table public.shipments add constraint shipments_truck_code_check check (truck_code ~ '^(TM|DB|JM|TR)(OP|CL|RF)$');
alter table public.quotations enable trigger zz_learn;
alter table public.shipments enable trigger zz_learn;

select public.fn_app_change_note('Shipments', 'Every truck has three types, open (OP), closed (CL) and refrigerated (RF): TMOP, TMCL, TMRF (Tomnya), DBOP, DBCL, DBRF (Dababa), JMOP, JMCL, JMRF (Jumbo) and TROP, TRCL, TRRF (trailer). DOM offers all twelve, FTL and GRP the Jumbo and the trailer. The codes TMN, DBB, JMB, JMC, TRO and TRC are gone; the shipments, loads, quotes, contract prices and trucks of service providers were divided between the new types. A refrigerated truck has a field for its temperature. Master Data has the same types in the modes of transport, the units and the places.');
