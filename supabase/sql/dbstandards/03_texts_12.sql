-- dbstd21_03: 12-language texts for Admin > DATA QUALITY. Adds missing texts, fills only empty cells.
with v(en,ar,tr,fr,es,zh_cn,de,hi,pt,ja,ru,ko) as (values
('DATA QUALITY','جودة البيانات','VERİ KALİTESİ','QUALITÉ DES DONNÉES','CALIDAD DE LOS DATOS','数据质量','DATENQUALITÄT','डेटा गुणवत्ता','QUALIDADE DOS DADOS','データ品質','КАЧЕСТВО ДАННЫХ','데이터 품질'),
('Share of records that pass each rule, measured every night (ISO/IEC 25012).','نسبة السجلات التي تجتاز كل قاعدة، تُقاس كل ليلة (ISO/IEC 25012).','Her kuralı geçen kayıtların oranı, her gece ölçülür (ISO/IEC 25012).','Part des enregistrements qui respectent chaque règle, mesurée chaque nuit (ISO/IEC 25012).','Porcentaje de registros que cumplen cada regla, medido cada noche (ISO/IEC 25012).','每条规则的记录通过率，每晚测量一次（ISO/IEC 25012）。','Anteil der Datensätze, die jede Regel erfüllen, jede Nacht gemessen (ISO/IEC 25012).','प्रत्येक नियम पर खरे उतरने वाले रिकॉर्ड का हिस्सा, हर रात मापा जाता है (ISO/IEC 25012)।','Percentual de registros que cumprem cada regra, medido todas as noites (ISO/IEC 25012).','各ルールを満たすレコードの割合（毎晩測定、ISO/IEC 25012）。','Доля записей, проходящих каждое правило, измеряется каждую ночь (ISO/IEC 25012).','각 규칙을 통과한 레코드 비율, 매일 밤 측정 (ISO/IEC 25012).'),
('No measurement yet. It runs every night.','لا يوجد قياس بعد. يتم كل ليلة.','Henüz ölçüm yok. Her gece çalışır.','Pas encore de mesure. Elle a lieu chaque nuit.','Aún no hay medición. Se ejecuta cada noche.','尚无测量结果。每晚运行一次。','Noch keine Messung. Sie läuft jede Nacht.','अभी कोई माप नहीं। यह हर रात चलता है।','Ainda não há medição. Ela roda todas as noites.','まだ測定がありません。毎晩実行されます。','Измерений пока нет. Оно выполняется каждую ночь.','아직 측정값이 없습니다. 매일 밤 실행됩니다.'),
('AREA','المجال','ALAN','DOMAINE','ÁREA','领域','BEREICH','क्षेत्र','ÁREA','領域','ОБЛАСТЬ','영역'),
('CHECKED','المفحوص','KONTROL EDİLEN','VÉRIFIÉS','REVISADOS','已检查','GEPRÜFT','जाँचे गए','VERIFICADOS','確認数','ПРОВЕРЕНО','확인됨'),
('PASSING','المجتاز','GEÇEN','CONFORMES','CORRECTOS','通过','BESTANDEN','सफल','APROVADOS','合格','ПРОШЛИ','통과'),
('SCORE','النتيجة','PUAN','SCORE','PUNTUACIÓN','得分','WERT','अंक','PONTUAÇÃO','スコア','ОЦЕНКА','점수'),
('MEASURED ON','تاريخ القياس','ÖLÇÜM TARİHİ','MESURÉ LE','MEDIDO EL','测量日期','GEMESSEN AM','माप की तारीख','MEDIDO EM','測定日','ДАТА ИЗМЕРЕНИЯ','측정일'),
('ORGANIZATIONS','المؤسسات','KURULUŞLAR','ORGANISATIONS','ORGANIZACIONES','组织','ORGANISATIONEN','संगठन','ORGANIZAÇÕES','組織','ОРГАНИЗАЦИИ','조직'),
('PARTNER TERMS','شروط الشركاء','ORTAK KOŞULLARI','CONDITIONS PARTENAIRES','CONDICIONES DE SOCIOS','合作伙伴条款','PARTNERKONDITIONEN','साझेदार शर्तें','CONDIÇÕES DE PARCEIROS','取引先条件','УСЛОВИЯ ПАРТНЁРОВ','파트너 조건'),
('ORDER LINES','بنود الطلبات','SİPARİŞ SATIRLARI','LIGNES DE COMMANDE','LÍNEAS DE PEDIDO','订单行','AUFTRAGSPOSITIONEN','ऑर्डर पंक्तियाँ','LINHAS DE PEDIDO','注文明細','СТРОКИ ЗАКАЗОВ','주문 라인'),
('DECLARATION LINES','بنود البيانات الجمركية','BEYANNAME SATIRLARI','LIGNES DE DÉCLARATION','LÍNEAS DE DECLARACIÓN','申报行','ANMELDUNGSPOSITIONEN','घोषणा पंक्तियाँ','LINHAS DE DECLARAÇÃO','申告明細','СТРОКИ ДЕКЛАРАЦИЙ','신고 라인'),
('TRACEABILITY','إمكانية التتبع','İZLENEBİLİRLİK','TRAÇABILITÉ','TRAZABILIDAD','可追溯性','RÜCKVERFOLGBARKEIT','अनुरेखणीयता','RASTREABILIDADE','トレーサビリティ','ПРОСЛЕЖИВАЕМОСТЬ','추적성'),
('NAME IN ENGLISH','الاسم بالإنجليزية','İNGİLİZCE AD','NOM EN ANGLAIS','NOMBRE EN INGLÉS','英文名称','NAME AUF ENGLISCH','अंग्रेज़ी में नाम','NOME EM INGLÊS','英語名','НАЗВАНИЕ НА АНГЛИЙСКОМ','영문 이름'),
('IDENTIFIER','المعرّف','TANIMLAYICI','IDENTIFIANT','IDENTIFICADOR','标识号','KENNUNG','पहचानकर्ता','IDENTIFICADOR','識別番号','ИДЕНТИФИКАТОР','식별자'),
('LOCATION','الموقع','KONUM','EMPLACEMENT','UBICACIÓN','地点','STANDORT','स्थान','LOCALIZAÇÃO','所在地','МЕСТОПОЛОЖЕНИЕ','위치'),
('PAYMENT TERMS','شروط الدفع','ÖDEME KOŞULLARI','CONDITIONS DE PAIEMENT','CONDICIONES DE PAGO','付款条件','ZAHLUNGSBEDINGUNGEN','भुगतान शर्तें','CONDIÇÕES DE PAGAMENTO','支払条件','УСЛОВИЯ ОПЛАТЫ','결제 조건'),
('ITEM NAME','اسم الصنف','ÜRÜN ADI','NOM DE L''ARTICLE','NOMBRE DEL ARTÍCULO','物料名称','ARTIKELNAME','आइटम का नाम','NOME DO ITEM','品目名','НАЗВАНИЕ ТОВАРА','품목명'),
('QUANTITY','الكمية','MİKTAR','QUANTITÉ','CANTIDAD','数量','MENGE','मात्रा','QUANTIDADE','数量','КОЛИЧЕСТВО','수량'),
('TABLES WITH CHANGE HISTORY','جداول بسجل تغييرات','DEĞİŞİKLİK GEÇMİŞİ OLAN TABLOLAR','TABLES AVEC HISTORIQUE DES MODIFICATIONS','TABLAS CON HISTORIAL DE CAMBIOS','有变更历史的表','TABELLEN MIT ÄNDERUNGSVERLAUF','परिवर्तन इतिहास वाली तालिकाएँ','TABELAS COM HISTÓRICO DE ALTERAÇÕES','変更履歴のあるテーブル','ТАБЛИЦЫ С ИСТОРИЕЙ ИЗМЕНЕНИЙ','변경 이력이 있는 테이블')
), ins as (
  insert into public.name_translations (en,ar,tr,fr,es,zh_cn,de,hi,pt,ja,ru,ko,source,kind,reviewed)
  select v.*, 'dbstd21','dict',false from v
  where not exists (select 1 from public.name_translations n where lower(n.en)=lower(v.en))
  returning en
)
update public.name_translations n set
  ar=coalesce(n.ar,v.ar), tr=coalesce(n.tr,v.tr), fr=coalesce(n.fr,v.fr), es=coalesce(n.es,v.es), zh_cn=coalesce(n.zh_cn,v.zh_cn),
  de=coalesce(n.de,v.de), hi=coalesce(n.hi,v.hi), pt=coalesce(n.pt,v.pt), ja=coalesce(n.ja,v.ja), ru=coalesce(n.ru,v.ru), ko=coalesce(n.ko,v.ko),
  updated_at=now()
from v where lower(n.en)=lower(v.en) and n.en not in (select en from ins)
  and (n.ar is null or n.tr is null or n.fr is null or n.es is null or n.zh_cn is null or n.de is null or n.hi is null or n.pt is null or n.ja is null or n.ru is null or n.ko is null);
