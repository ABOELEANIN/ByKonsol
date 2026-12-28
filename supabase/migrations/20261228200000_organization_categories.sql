-- Each organization type has its categories (owner, 28 December 2026; docs/adr/0054): his own for LSP, MFG, BNK, TRD and SVC, and the same principle for GOV, NGO, NPO, IGO and FGE.
-- An organization has one or more of the categories of its type. The ten of LSP are also what a step of a process, a quotation and a contract say.
set local lock_timeout = '3s';

-- ---------- Master Data: the list EXTERNAL ORGANIZATION CATEGORY. Rows with a successor get its code, so that their history goes on ----------
alter table md.pct add column if not exists active boolean default true;
update md.pct p set row_key = x.now, pct_code = x.now, updated_at = now() from (values ('FWD', 'FFWD'), ('VOC', 'VOCC'), ('BRK', 'BRKR'), ('TRK', 'TRKR'),
    ('BCN', 'CNTB'), ('BCM', 'COMB'), ('GMN', 'MNST'), ('GCU', 'CUST'), ('GPA', 'PRTA'), ('GFZ', 'ZONE'), ('GRG', 'INSP')) x (was, now) where p.row_key = x.was;
-- the kinds of vendors and customers are not in the new list: the three the owner named go, the others are switched off. Nothing refers to any of them.
delete from md.pct where row_key in ('CPX', 'SPR', 'EBB');
update md.pct set active = false, updated_at = now() where row_key in ('MFR', 'MLC', 'OSC', 'MOT', 'MRK', 'DOM', 'ERT');
insert into md.pct as p (tenant_id, row_key, pct_code, prt_type, org_type, pct_name, description, flows, pct_name_ar, pct_name_tr, pct_name_fr, pct_name_es, pct_name_zh, pct_name_de, pct_name_hi, pct_name_pt, pct_name_ja, pct_name_ru, pct_name_ko)
select o.organization_id, x.code, x.code, x.type, t.code, x.name, x.says, nullif(x.flows, ''), x.ar, x.tr, x.fr, x.es, x.zh, x.de, x.hi, x.pt, x.ja, x.ru, x.ko from (values
  ('FFWD', 'LSP', 'Freight Forwarder', 'Organizes the transport and books space with the carriers.', 'FIN, FOU', 'وكيل الشحن', 'Nakliye komisyoncusu', 'Transitaire', 'Transitario', '货运代理', 'Spediteur', 'फ्रेट फ़ॉरवर्डर', 'Agente de cargas', 'フォワーダー', 'Экспедитор', '포워더'),
  ('NVOC', 'LSP', 'Non-Vessel Operating Carrier', 'Sells sea freight under its own bill of lading without running ships: it buys the space from a shipping line.', 'FIN, FOU', 'ناقل غير مشغّل للسفن', 'Gemi işletmeyen taşıyıcı', 'Transporteur non exploitant de navires', 'Transportista no operador de buques', '无船承运人', 'Verfrachter ohne eigene Schiffe', 'बिना जहाज़ वाला वाहक', 'Transportador não operador de navios', '非船舶運航業者', 'Перевозчик без собственных судов', '무선박 운송인'),
  ('VOCC', 'LSP', 'Vessel Operating Carrier', 'A shipping line: runs the ships and issues the master bill of lading.', 'FIN, FOU', 'ناقل مشغّل للسفن', 'Gemi işleten taşıyıcı', 'Transporteur exploitant de navires', 'Transportista operador de buques', '有船承运人', 'Verfrachter mit eigenen Schiffen', 'जहाज़ चलाने वाला वाहक', 'Transportador operador de navios', '船舶運航業者', 'Судоходная линия-перевозчик', '선박 운항 운송인'),
  ('TRMN', 'LSP', 'Terminal Operator', 'Runs a terminal: loads, discharges and stores the containers there.', 'FIN, FOU', 'مشغّل محطة', 'Terminal işletmecisi', 'Exploitant de terminal', 'Operador de terminal', '码头运营商', 'Terminalbetreiber', 'टर्मिनल ऑपरेटर', 'Operador de terminal', 'ターミナル運営会社', 'Оператор терминала', '터미널 운영사'),
  ('PORT', 'LSP', 'Port Operator', 'Runs a port: berths, port services and port charges.', 'FIN, FOU', 'مشغّل ميناء', 'Liman işletmecisi', 'Exploitant portuaire', 'Operador portuario', '港口运营商', 'Hafenbetreiber', 'बंदरगाह ऑपरेटर', 'Operador portuário', '港湾運営会社', 'Оператор порта', '항만 운영사'),
  ('BRKR', 'LSP', 'Customs Broker', 'Makes the customs declarations for the importer or exporter.', 'FIN, FOU', 'مخلص جمركي', 'Gümrük müşaviri', 'Commissionnaire en douane', 'Agente de aduanas', '报关行', 'Zollmakler', 'सीमा शुल्क दलाल', 'Despachante aduaneiro', '通関業者', 'Таможенный брокер', '관세사'),
  ('TRKR', 'LSP', 'Trucking Company', 'Moves goods by truck.', 'FIN, FOU, LIN, LOU', 'شركة النقل البري', 'Nakliye şirketi', 'Société de transport routier', 'Empresa de transporte por carretera', '卡车运输公司', 'Lkw-Transportunternehmen', 'ट्रकिंग कंपनी', 'Empresa de transporte rodoviário', 'トラック運送会社', 'Автотранспортная компания', '트럭 운송 회사'),
  ('YARD', 'LSP', 'Container Yard', 'A depot: stores full and empty containers, releases the empty ones and takes them back.', 'FIN, FOU', 'ساحة حاويات', 'Konteyner sahası', 'Parc à conteneurs', 'Patio de contenedores', '集装箱堆场', 'Containerdepot', 'कंटेनर यार्ड', 'Pátio de contêineres', 'コンテナヤード', 'Контейнерная площадка', '컨테이너 야드'),
  ('WHSF', 'LSP', 'Warehouse Facility', 'Stores goods, and packs and handles them on request.', 'FIN, FOU, LIN, LOU', 'مرفق تخزين', 'Depo tesisi', 'Entrepôt', 'Instalación de almacenamiento', '仓储设施', 'Lagerhaus', 'गोदाम सुविधा', 'Instalação de armazenagem', '倉庫施設', 'Складской комплекс', '창고 시설'),
  ('STVD', 'LSP', 'Stevedore', 'Loads and discharges the ships in the port.', 'FIN, FOU', 'مقاول شحن وتفريغ', 'Yükleme boşaltma şirketi', 'Entreprise de manutention portuaire', 'Empresa estibadora', '码头装卸公司', 'Stauerei', 'जहाज़ माल लदान-उतराई कंपनी', 'Empresa de estiva', '船内荷役業者', 'Стивидорная компания', '하역 회사'),
  ('MKTS', 'MFG', 'Make to Stock', 'Produces for its own stock and sells from it.', '', 'تصنيع للمخزون', 'Stoğa üretim', 'Production sur stock', 'Fabricación para inventario', '按库存生产', 'Lagerfertigung', 'स्टॉक के लिए उत्पादन', 'Produção para estoque', '見込み生産', 'Производство на склад', '재고 생산'),
  ('MKTO', 'MFG', 'Make to Order', 'Produces only what a customer has ordered.', '', 'تصنيع حسب الطلب', 'Siparişe göre üretim', 'Production à la commande', 'Fabricación bajo pedido', '按订单生产', 'Auftragsfertigung', 'ऑर्डर पर उत्पादन', 'Produção sob encomenda', '受注生産', 'Производство на заказ', '주문 생산'),
  ('CNTB', 'BNK', 'Central Bank', 'The bank of the state: currency rules and approval of banks.', '', 'بنك مركزي', 'Merkez bankası', 'Banque centrale', 'Banco central', '中央银行', 'Zentralbank', 'केंद्रीय बैंक', 'Banco central', '中央銀行', 'Центральный банк', '중앙은행'),
  ('COMB', 'BNK', 'Commercial Bank', 'Accounts, payments, letters of credit and Form 4.', '', 'بنك تجاري', 'Ticari banka', 'Banque commerciale', 'Banco comercial', '商业银行', 'Geschäftsbank', 'वाणिज्यिक बैंक', 'Banco comercial', '商業銀行', 'Коммерческий банк', '상업은행'),
  ('WHLS', 'TRD', 'Wholesaler', 'Sells large quantities to other companies.', '', 'تاجر جملة', 'Toptancı', 'Grossiste', 'Mayorista', '批发商', 'Großhändler', 'थोक विक्रेता', 'Atacadista', '卸売業者', 'Оптовый торговец', '도매업체'),
  ('SWHL', 'TRD', 'Semi-Wholesaler', 'Sells medium quantities to small shops.', '', 'تاجر نصف جملة', 'Yarı toptancı', 'Demi-grossiste', 'Semimayorista', '半批发商', 'Halbgroßhändler', 'अर्ध-थोक विक्रेता', 'Semiatacadista', '小口卸売業者', 'Мелкооптовый торговец', '소규모 도매업체'),
  ('AGNT', 'TRD', 'Agent', 'Sells in the name of a manufacturer or supplier, for a commission.', '', 'وكيل تجاري', 'Ticari temsilci', 'Agent commercial', 'Agente comercial', '代理商', 'Handelsvertreter', 'वाणिज्यिक एजेंट', 'Agente comercial', '販売代理店', 'Торговый агент', '판매 대리점'),
  ('RTLR', 'TRD', 'Retailer', 'Sells to the final consumer.', '', 'تاجر تجزئة', 'Perakendeci', 'Détaillant', 'Minorista', '零售商', 'Einzelhändler', 'खुदरा विक्रेता', 'Varejista', '小売業者', 'Розничный торговец', '소매업체'),
  ('MRKT', 'SVC', 'Marketing', 'Advertising, design, exhibitions and market studies.', '', 'تسويق', 'Pazarlama', 'Marketing', 'Marketing', '市场营销', 'Marketing', 'विपणन', 'Marketing', 'マーケティング', 'Маркетинг', '마케팅'),
  ('TECH', 'SVC', 'Technology', 'Software, hardware, networks and technical support.', '', 'تكنولوجيا', 'Teknoloji', 'Technologie', 'Tecnología', '技术', 'Technologie', 'प्रौद्योगिकी', 'Tecnologia', 'テクノロジー', 'Технологии', '기술'),
  ('FINA', 'SVC', 'Financial Services', 'Insurance, leasing, audit and accounting; banks have their own type.', '', 'خدمات مالية', 'Finansal hizmetler', 'Services financiers', 'Servicios financieros', '金融服务', 'Finanzdienstleistungen', 'वित्तीय सेवाएँ', 'Serviços financeiros', '金融サービス', 'Финансовые услуги', '금융 서비스'),
  ('EDUC', 'SVC', 'Education', 'Schools, universities and training.', '', 'تعليم', 'Eğitim', 'Éducation', 'Educación', '教育', 'Bildung', 'शिक्षा', 'Educação', '教育', 'Образование', '교육'),
  ('HLTH', 'SVC', 'Healthcare', 'Hospitals, clinics and laboratories.', '', 'رعاية صحية', 'Sağlık hizmetleri', 'Santé', 'Salud', '医疗保健', 'Gesundheitswesen', 'स्वास्थ्य सेवा', 'Saúde', '医療', 'Здравоохранение', '의료'),
  ('CNSL', 'SVC', 'Consulting', 'Advice on management, engineering, law or taxes.', '', 'استشارات', 'Danışmanlık', 'Conseil', 'Consultoría', '咨询', 'Beratung', 'परामर्श', 'Consultoria', 'コンサルティング', 'Консалтинг', '컨설팅'),
  ('MNST', 'GOV', 'Ministry', 'A ministry of the state.', '', 'وزارة', 'Bakanlık', 'Ministère', 'Ministerio', '政府部委', 'Ministerium', 'मंत्रालय', 'Ministério', '省庁', 'Министерство', '정부 부처'),
  ('CUST', 'GOV', 'Customs Authority', 'Clears goods and collects the duty.', '', 'مصلحة الجمارك', 'Gümrük idaresi', 'Administration des douanes', 'Autoridad aduanera', '海关', 'Zollbehörde', 'सीमा शुल्क प्राधिकरण', 'Autoridade aduaneira', '税関', 'Таможенный орган', '세관'),
  ('TAXA', 'GOV', 'Tax Authority', 'Collects taxes and gives the tax number.', '', 'مصلحة الضرائب', 'Vergi idaresi', 'Administration fiscale', 'Autoridad tributaria', '税务机关', 'Steuerbehörde', 'कर प्राधिकरण', 'Autoridade tributária', '税務当局', 'Налоговый орган', '세무 당국'),
  ('PRTA', 'GOV', 'Port Authority', 'Owns and supervises a port.', '', 'هيئة ميناء', 'Liman otoritesi', 'Autorité portuaire', 'Autoridad portuaria', '港务局', 'Hafenbehörde', 'बंदरगाह प्राधिकरण', 'Autoridade portuária', '港湾局', 'Администрация порта', '항만청'),
  ('ZONE', 'GOV', 'Free or Economic Zone Authority', 'Runs a free zone or an economic zone.', '', 'هيئة منطقة حرة أو اقتصادية', 'Serbest veya ekonomik bölge idaresi', 'Autorité de zone franche ou économique', 'Autoridad de zona franca o económica', '自由区或经济区管理局', 'Behörde einer Frei- oder Wirtschaftszone', 'मुक्त या आर्थिक क्षेत्र प्राधिकरण', 'Autoridade de zona franca ou econômica', '自由区・経済特区庁', 'Администрация свободной или экономической зоны', '자유구역 또는 경제구역청'),
  ('INSP', 'GOV', 'Inspection Body', 'Inspects goods on import and export and issues approvals.', '', 'جهة فحص ورقابة', 'Denetim kuruluşu', 'Organisme d''inspection', 'Organismo de inspección', '检验机构', 'Prüfbehörde', 'निरीक्षण निकाय', 'Órgão de inspeção', '検査機関', 'Инспекционный орган', '검사 기관'),
  ('MNCP', 'GOV', 'Municipality', 'The government of a city or a region.', '', 'سلطة محلية', 'Belediye', 'Municipalité', 'Municipio', '市政府', 'Kommunalverwaltung', 'नगरपालिका', 'Município', '地方自治体', 'Муниципалитет', '지방자치단체'),
  ('HUMN', 'NGO', 'Humanitarian Relief', 'Help in war, disaster and need.', '', 'إغاثة إنسانية', 'İnsani yardım', 'Aide humanitaire', 'Ayuda humanitaria', '人道救援', 'Humanitäre Hilfe', 'मानवीय राहत', 'Ajuda humanitária', '人道支援', 'Гуманитарная помощь', '인도적 지원'),
  ('DEVL', 'NGO', 'Development', 'Long-term projects for income, water, schools and health.', '', 'تنمية', 'Kalkınma', 'Développement', 'Desarrollo', '发展援助', 'Entwicklungszusammenarbeit', 'विकास', 'Desenvolvimento', '開発支援', 'Развитие', '개발 협력'),
  ('ENVR', 'NGO', 'Environment', 'Protection of nature and climate.', '', 'بيئة', 'Çevre', 'Environnement', 'Medio ambiente', '环境保护', 'Umweltschutz', 'पर्यावरण', 'Meio ambiente', '環境保護', 'Охрана окружающей среды', '환경 보호'),
  ('RGHT', 'NGO', 'Rights and Advocacy', 'Speaks for the rights of people, workers or consumers.', '', 'حقوق ومناصرة', 'Haklar ve savunuculuk', 'Droits et plaidoyer', 'Derechos e incidencia', '权益倡导', 'Rechte und Interessenvertretung', 'अधिकार और पैरवी', 'Direitos e advocacy', '権利擁護', 'Защита прав', '권익 옹호'),
  ('CHMB', 'NPO', 'Chamber of Commerce', 'Represents companies and issues certificates of origin.', '', 'غرفة تجارية', 'Ticaret odası', 'Chambre de commerce', 'Cámara de comercio', '商会', 'Handelskammer', 'वाणिज्य मंडल', 'Câmara de comércio', '商工会議所', 'Торговая палата', '상공회의소'),
  ('ASSC', 'NPO', 'Trade or Professional Association', 'An association of companies or of people of one profession.', '', 'جمعية مهنية أو تجارية', 'Mesleki veya ticari birlik', 'Association professionnelle', 'Asociación gremial o profesional', '行业或专业协会', 'Fach- oder Berufsverband', 'व्यापार या पेशेवर संघ', 'Associação comercial ou profissional', '業界・職業団体', 'Отраслевая или профессиональная ассоциация', '업종 또는 전문직 협회'),
  ('FNDT', 'NPO', 'Foundation', 'Uses its own funds for a public purpose.', '', 'مؤسسة غير ربحية', 'Vakıf', 'Fondation', 'Fundación', '基金会', 'Stiftung', 'फ़ाउंडेशन', 'Fundação', '財団', 'Фонд', '재단'),
  ('CHRT', 'NPO', 'Charity', 'Collects donations for people in need.', '', 'جمعية خيرية', 'Hayır kurumu', 'Organisation caritative', 'Organización benéfica', '慈善机构', 'Wohltätigkeitsorganisation', 'धर्मार्थ संस्था', 'Instituição de caridade', '慈善団体', 'Благотворительная организация', '자선 단체'),
  ('COOP', 'NPO', 'Cooperative', 'Owned by its members and working for them.', '', 'جمعية تعاونية', 'Kooperatif', 'Coopérative', 'Cooperativa', '合作社', 'Genossenschaft', 'सहकारी संस्था', 'Cooperativa', '協同組合', 'Кооператив', '협동조합'),
  ('RGLT', 'IGO', 'Independent Regulator', 'Sets and checks the rules of a sector, apart from the ministries.', '', 'جهاز تنظيمي مستقل', 'Bağımsız düzenleyici kurum', 'Autorité de régulation indépendante', 'Regulador independiente', '独立监管机构', 'Unabhängige Regulierungsbehörde', 'स्वतंत्र नियामक', 'Regulador independente', '独立規制機関', 'Независимый регулятор', '독립 규제 기관'),
  ('STND', 'IGO', 'Standards and Quality Body', 'Writes standards and certifies quality.', '', 'هيئة مواصفات وجودة', 'Standart ve kalite kuruluşu', 'Organisme de normalisation et de qualité', 'Organismo de normas y calidad', '标准与质量机构', 'Normungs- und Qualitätsstelle', 'मानक और गुणवत्ता निकाय', 'Órgão de normas e qualidade', '標準・品質機関', 'Орган по стандартам и качеству', '표준 및 품질 기관'),
  ('PROM', 'IGO', 'Trade and Investment Promotion', 'Supports exports and investment.', '', 'ترويج التجارة والاستثمار', 'Ticaret ve yatırım tanıtımı', 'Promotion du commerce et de l''investissement', 'Promoción del comercio y la inversión', '贸易与投资促进', 'Handels- und Investitionsförderung', 'व्यापार और निवेश संवर्धन', 'Promoção de comércio e investimento', '貿易・投資促進', 'Содействие торговле и инвестициям', '무역·투자 진흥'),
  ('AUDT', 'IGO', 'Audit Body', 'Audits the accounts of the state.', '', 'جهاز رقابة مالية', 'Sayıştay', 'Organisme d''audit public', 'Organismo de auditoría', '审计机构', 'Rechnungshof', 'लेखापरीक्षा निकाय', 'Órgão de auditoria', '会計検査機関', 'Счётная палата', '감사 기관'),
  ('STAT', 'IGO', 'Statistics Agency', 'Collects and publishes the statistics of the country.', '', 'جهاز إحصاء', 'İstatistik kurumu', 'Institut de statistique', 'Agencia de estadística', '统计机构', 'Statistikamt', 'सांख्यिकी एजेंसी', 'Agência de estatística', '統計機関', 'Статистическое ведомство', '통계 기관'),
  ('EMBS', 'FGE', 'Embassy', 'Represents its country in the capital.', '', 'سفارة', 'Büyükelçilik', 'Ambassade', 'Embajada', '大使馆', 'Botschaft', 'दूतावास', 'Embaixada', '大使館', 'Посольство', '대사관'),
  ('CNSU', 'FGE', 'Consulate', 'Serves citizens and companies; legalizes documents.', '', 'قنصلية', 'Konsolosluk', 'Consulat', 'Consulado', '领事馆', 'Konsulat', 'वाणिज्य दूतावास', 'Consulado', '領事館', 'Консульство', '영사관'),
  ('TRDO', 'FGE', 'Trade Office', 'Promotes the trade of its country abroad.', '', 'مكتب تجاري', 'Ticaret ofisi', 'Bureau commercial', 'Oficina comercial', '贸易代表处', 'Handelsvertretung', 'व्यापार कार्यालय', 'Escritório comercial', '貿易事務所', 'Торговое представительство', '무역 사무소'),
  ('FCUS', 'FGE', 'Foreign Customs Authority', 'The customs of another country.', '', 'جمارك دولة أجنبية', 'Yabancı gümrük idaresi', 'Douane étrangère', 'Autoridad aduanera extranjera', '外国海关', 'Ausländische Zollbehörde', 'विदेशी सीमा शुल्क प्राधिकरण', 'Autoridade aduaneira estrangeira', '外国税関', 'Таможенный орган другой страны', '외국 세관'),
  ('AIDA', 'FGE', 'Development Aid Agency', 'Gives loans, grants and technical help to other countries.', '', 'وكالة معونة وتنمية', 'Kalkınma yardım ajansı', 'Agence d''aide au développement', 'Agencia de ayuda al desarrollo', '发展援助机构', 'Entwicklungsagentur', 'विकास सहायता एजेंसी', 'Agência de ajuda ao desenvolvimento', '開発援助機関', 'Агентство по содействию развитию', '개발 원조 기관')
) x (code, type, name, says, flows, ar, tr, fr, es, zh, de, hi, pt, ja, ru, ko)
  join core.organizations o on o.organization_id = 'a1000000-0000-0000-0000-000000000001' join core.org_type t on t.code = x.type
on conflict (tenant_id, row_key) do update set pct_code = excluded.pct_code, prt_type = excluded.prt_type, org_type = excluded.org_type, pct_name = excluded.pct_name, description = excluded.description, flows = coalesce(excluded.flows, p.flows), active = true, updated_at = now(),
  pct_name_ar = excluded.pct_name_ar, pct_name_tr = excluded.pct_name_tr, pct_name_fr = excluded.pct_name_fr, pct_name_es = excluded.pct_name_es, pct_name_zh = excluded.pct_name_zh, pct_name_de = excluded.pct_name_de,
  pct_name_hi = excluded.pct_name_hi, pct_name_pt = excluded.pct_name_pt, pct_name_ja = excluded.pct_name_ja, pct_name_ru = excluded.pct_name_ru, pct_name_ko = excluded.pct_name_ko;

create function public.fn_org_categories(p_lang text default 'en') returns table (code text, org_type text, name text)
language sql stable security definer set search_path to '' as $$
  select c.pct_code, c.org_type, coalesce(nullif(to_jsonb(c) ->> ('pct_name_' || lower(left(p_lang, 2))), ''), c.pct_name)
    from md.pct c join core.org_type t on t.code = c.org_type where t.is_active and c.active is not false and auth.uid() is not null
    -- the ten of LSP stand in the order of the owner
    order by t.sort, array_position(enum_range(null::public.lsp_role)::text[], c.pct_code), c.pct_code
$$;
comment on function public.fn_org_categories(text) is 'The categories of each organization type (md.pct), named in the given language';
revoke all on function public.fn_org_categories(text) from public, anon;
grant execute on function public.fn_org_categories(text) to authenticated, service_role;

-- ---------- the type of the database: made anew, because a value added to a type cannot be used in the same migration ----------
alter type public.lsp_role rename to lsp_role_before;
create type public.lsp_role as enum ('FFWD', 'NVOC', 'VOCC', 'TRMN', 'PORT', 'BRKR', 'TRKR', 'YARD', 'WHSF', 'STVD');
alter table public.steps alter column lsp_role type public.lsp_role
  using (case lsp_role::text when 'FORWARDER' then 'FFWD' when 'TRUCKER' then 'TRKR' when 'BROKER' then 'BRKR' end)::public.lsp_role;
drop type public.lsp_role_before;
comment on type public.lsp_role is 'What a logistics service provider does; the same codes as the rows of md.pct with the type LSP';
comment on column public.steps.lsp_role is 'What the logistics service provider of this step does (md.pct, type LSP)';

-- ---------- the categories of an organization, as the organization that works with it sees it ----------
create table ops.organization_category (
  tenant_id uuid not null references core.organizations (organization_id) on delete cascade,
  organization_id uuid not null references core.organizations (organization_id) on delete cascade,
  category text not null check (category ~ '^[A-Z0-9]{2,10}$'),
  set_at timestamptz not null default now(),
  set_by uuid references public.users (id) on delete set null,
  primary key (tenant_id, organization_id, category)
);
comment on table ops.organization_category is '[Categories of external organizations|External Organizations|category|category,set_at] What an external organization is within its organization type: one category or more (md.pct)';
create index ix_organization_category_organization on ops.organization_category (organization_id);
create index ix_organization_category_set_by on ops.organization_category (set_by);
alter table ops.organization_category enable row level security;
revoke all on ops.organization_category from public, anon, authenticated;
grant select on ops.organization_category to authenticated;
grant all on ops.organization_category to service_role;
create policy tenant_read on ops.organization_category for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), '{}'::uuid[])));
create policy "work: read" on ops.organization_category as restrictive for select to authenticated using ((select public.fn_has_work()));
create trigger zz_audit after insert or delete or update on ops.organization_category for each row execute function audit.fn_log();

-- the types whose categories fit: its own, and LSP for everyone that works as a service provider
create function ops.fn_category_types(p_tenant uuid, p_party uuid) returns text[] language sql stable security definer set search_path to '' as $$
  select array(select o.org_type from core.organizations o where o.organization_id = p_party and o.org_type is not null
    union select 'LSP' from public.partner_relationships r join public.relationship_roles x on x.relationship_id = r.id
      where r.tenant_id = p_tenant and r.partner_org_id = p_party and x.role_type in ('LSP', 'CRR', 'BRK', 'WHS') and x.is_active and (x.valid_to is null or x.valid_to >= current_date) order by 1)
$$;
comment on function ops.fn_category_types(uuid, uuid) is 'The organization types whose categories an external organization can have';
revoke all on function ops.fn_category_types(uuid, uuid) from public, anon, authenticated;

create function public.fn_org_category_of(p_rel uuid) returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('may', p.may or public.fn_has_perm('partners.edit'), 'types', ops.fn_category_types(p.tenant, p.party),
    'categories', array(select c.category from ops.organization_category c where c.tenant_id = p.tenant and c.organization_id = p.party order by c.category))
  from ops.fn_route_party(p_rel) p
$$;
comment on function public.fn_org_category_of(uuid) is 'The categories of an external organization, the types it can choose them from, and whether the person may';
create function public.fn_org_category_save(p_rel uuid, p_categories text[]) returns void
language plpgsql security definer set search_path to '' as $$
declare v record; v_all text[] := array(select distinct c from unnest(p_categories) c);
begin
  select * into v from ops.fn_route_party(p_rel);
  if v.tenant is null then raise exception 'Not found'; end if;
  if not (v.may or public.fn_has_perm('partners.edit')) then raise exception 'You can view external organizations but not change them' using errcode = '42501'; end if;
  if exists (select 1 from unnest(v_all) c where not exists (select 1 from md.pct x where x.pct_code = c and x.active is not false and x.org_type = any (ops.fn_category_types(v.tenant, v.party)))) then
    raise exception 'Choose a category of its organization type' using errcode = 'BKORD';
  end if;
  delete from ops.organization_category c where c.tenant_id = v.tenant and c.organization_id = v.party and c.category <> all (v_all);
  insert into ops.organization_category (tenant_id, organization_id, category, set_by) select v.tenant, v.party, c, auth.uid() from unnest(v_all) c on conflict do nothing;
end $$;
comment on function public.fn_org_category_save(uuid, text[]) is 'Sets the categories of an external organization: one or more of those of its organization type';
revoke all on function public.fn_org_category_of(uuid), public.fn_org_category_save(uuid, text[]) from public, anon;
grant execute on function public.fn_org_category_of(uuid), public.fn_org_category_save(uuid, text[]) to authenticated, service_role;

-- another type has other categories: those of the old type go with it
create function ops.trg_organization_type_changed() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  delete from ops.organization_category c where c.organization_id = new.organization_id
    and not exists (select 1 from md.pct x where x.pct_code = c.category and x.org_type = any (ops.fn_category_types(c.tenant_id, c.organization_id)));
  return null;
end $$;
comment on function ops.trg_organization_type_changed() is 'Takes the categories of the old organization type away when the type changes';
revoke all on function ops.trg_organization_type_changed() from public, anon, authenticated;
create trigger trg_organization_type_changed after update of org_type on core.organizations for each row when (old.org_type is distinct from new.org_type) execute function ops.trg_organization_type_changed();

-- ---------- where the old words stood, and the list of external organizations ----------
do $do$
declare r record; v text;
begin
  for r in select * from (values
    ('public.fn_step_outside(uuid)', $a$when 'BROKER' then$a$, $b$when 'BRKR' then$b$),
    ('public.fn_step_outside(uuid)', $a$when 'TRUCKER' then$a$, $b$when 'TRKR' then$b$),
    ('public.fn_queue(uuid)', $a$coalesce(initcap(lower(st.lsp_role::text)), 'service provider')$a$,
      $b$coalesce((select lower(c.pct_name) from md.pct c where c.pct_code = st.lsp_role::text and c.org_type = 'LSP' limit 1), 'service provider')$b$)
  ) x (fn, was, now) loop
    v := pg_get_functiondef(r.fn::regprocedure);
    if length(v) - length(replace(v, r.was, '')) <> length(r.was) then raise exception '%: % was not found once', r.fn, r.was; end if;
    execute replace(v, r.was, r.now);
  end loop;
end $do$;

-- one more filter: p_category, or NONE for an organization without one
do $do$
declare r record; v text; v_has constant text := $s$
      and (p_category is null or exists (select 1 from ops.organization_category oc where oc.tenant_id = pr.tenant_id and oc.organization_id = pr.partner_org_id and oc.category = p_category)
        or p_category = 'NONE' and not exists (select 1 from ops.organization_category oc where oc.tenant_id = pr.tenant_id and oc.organization_id = pr.partner_org_id))$s$;
begin
  for r in select * from (values
    (1, 'public.fn_pv2_list(uuid,text,text,text,text,integer,text)', 1, 'p_type text DEFAULT NULL::text)', 'p_type text DEFAULT NULL::text, p_category text DEFAULT NULL::text)'),
    (2, 'public.fn_pv2_list(uuid,text,text,text,text,integer,text)', 1, '           (select count(*) from sites s', $b$           array(select x.category from ops.organization_category x where x.tenant_id = pr.tenant_id and x.organization_id = pr.partner_org_id order by x.category) categories,
           (select count(*) from sites s$b$),
    (3, 'public.fn_pv2_list(uuid,text,text,text,text,integer,text)', 1, '      and (p_after is null', substr(v_has, 2) || E'\n      and (p_after is null'),
    (4, 'public.fn_pv2_counts(uuid,text,text)', 1, 'p_type text DEFAULT NULL::text)', 'p_type text DEFAULT NULL::text, p_category text DEFAULT NULL::text)'),
    (5, 'public.fn_pv2_counts(uuid,text,text)', 2, E'\n        group by 1) x', v_has || E'\n        group by 1) x'),
    (6, 'public.fn_pv2_counts(uuid,text,text)', 1, $a$    'pending', $a$, $b$    -- how many of each category, for the chosen role and type; NONE = no category yet
    'categories', (select coalesce(json_object_agg(ca, n),'{}'::json) from (
        select coalesce(oc.category, 'NONE') ca, count(*) n from partner_relationships pr join core.organizations c on c.organization_id=pr.partner_org_id
          left join ops.organization_category oc on oc.tenant_id=pr.tenant_id and oc.organization_id=pr.partner_org_id
        where pr.tenant_id=fn_pv2_tenant(p_tenant)
          and (p_role is null or exists (select 1 from relationship_roles rr where rr.relationship_id=pr.id and rr.role_type=p_role and rr.is_active))
          and (p_type is null or coalesce(c.org_type, 'NONE') = p_type)
        group by 1) y),
    'pending', $b$)
  ) x (n, fn, times, was, now) order by x.n loop
    -- the first change of a function makes it anew under its longer name; the next ones work on that
    v := pg_get_functiondef(coalesce(to_regprocedure(replace(r.fn, ')', ',text)')), r.fn::regprocedure));
    if length(v) - length(replace(v, r.was, '')) <> r.times * length(r.was) then raise exception '%: % was not found % times', r.fn, r.was, r.times; end if;
    execute replace(v, r.was, r.now);
  end loop;
end $do$;
drop function public.fn_pv2_list(uuid, text, text, text, text, integer, text);
drop function public.fn_pv2_counts(uuid, text, text);
revoke all on function public.fn_pv2_list(uuid, text, text, text, text, integer, text, text), public.fn_pv2_counts(uuid, text, text, text) from public, anon;
grant execute on function public.fn_pv2_list(uuid, text, text, text, text, integer, text, text), public.fn_pv2_counts(uuid, text, text, text) to authenticated, service_role;

-- ---------- contracts and quotations ----------
alter table ops.contract drop constraint contract_party_kind_check;
update ops.contract set party_kind = case party_kind when 'LINE' then 'VOCC' when 'FORWARDER' then 'FFWD' when 'BROKER' then 'BRKR' else 'WHSF' end where party_kind in ('LINE', 'FORWARDER', 'BROKER', 'WAREHOUSE');
-- an airline, a railway and a courier have no category among the ten: they stay CARRIER
alter table ops.contract add constraint contract_party_kind_check check (party_kind in ('FFWD', 'NVOC', 'VOCC', 'TRMN', 'PORT', 'BRKR', 'TRKR', 'YARD', 'WHSF', 'STVD', 'CARRIER', 'INSURER', 'SUPPLIER', 'OTHER'));
-- only the word changes: nothing to learn from it and nobody to tell
set local session_replication_role = replica;
update public.quotations set lsp_role = case lsp_role when 'FORWARDER' then 'FFWD' when 'TRUCKER' then 'TRKR' else 'BRKR' end where lsp_role in ('FORWARDER', 'TRUCKER', 'BROKER');
set local session_replication_role = origin;

-- ---------- the external organizations of the demo ----------
insert into ops.organization_category (tenant_id, organization_id, category)
select distinct r.tenant_id, r.partner_org_id, x.category from (values
    ('DEMO Two Seas Forwarding', 'FFWD'), ('DEMO Lotus Freight', 'FFWD'), ('DEMO Falcon Express', 'FFWD'),
    ('DEMO Two Seas Forwarding', 'NVOC'),
    ('DEMO Blue Anchor Line', 'VOCC'), ('DEMO Delta Ocean Line', 'VOCC'), ('DEMO Red Coral Shipping', 'VOCC'),
    ('DEMO Delta Road Transport', 'TRKR'), ('DEMO Nile Wheels Haulage', 'TRKR'),
    ('DEMO Lighthouse Customs Broker', 'BRKR'),
    ('DEMO Coastal Poly Bags', 'MKTS'), ('DEMO Gujarat Cotton Yarn', 'MKTS'), ('DEMO Local Pigments', 'MKTS'), ('DEMO Ningbo Garment Accessories', 'MKTS'), ('DEMO Port Said Hangers (Free Zone)', 'MKTS'), ('DEMO Southern Textile Chemicals', 'MKTS'),
    ('DEMO Haifa Bay Cartons', 'MKTO'), ('DEMO Local Weaving Mill', 'MKTO'), ('DEMO Marmara Trims', 'MKTO'), ('DEMO Sokhna Fabrics (Economic Zone)', 'MKTO'),
    ('DEMO Alexandria Family Wear', 'RTLR'), ('DEMO Nile Fashion Stores', 'RTLR'), ('DEMO Blue Mesa Outfitters', 'RTLR'), ('DEMO Bosphorus Moda', 'RTLR'), ('DEMO Rhone Mode', 'RTLR'), ('DEMO Seine Pret-a-Porter', 'RTLR'),
    ('DEMO Gulf Style Trading', 'WHLS'), ('DEMO Maple Harbor Apparel', 'WHLS'), ('DEMO Canal Apparel Hub (Economic Zone)', 'WHLS'), ('DEMO Port Said Garment Hub (Free Zone)', 'WHLS')) x (name, category)
  join core.organizations o on o.legal_name_en = x.name join public.partner_relationships r on r.partner_org_id = o.organization_id
on conflict do nothing;
update ops.contract set party_kind = 'TRKR' where party_kind = 'CARRIER' and party_name = 'DEMO Delta Road Transport';

select public.fn_app_change_note('External Organizations', 'Each organization type has its own categories, and an external organization has one or more of them. LSP: FFWD, NVOC, VOCC, TRMN, PORT, BRKR, TRKR, YARD, WHSF, STVD. MFG: MKTS make to stock, MKTO make to order. BNK: CNTB, COMB. TRD: WHLS, SWHL, AGNT, RTLR. SVC: MRKT, TECH, FINA, EDUC, HLTH, CNSL. GOV, NGO, NPO, IGO and FGE have theirs too. They are ticked in the window of the organization, part CATEGORIES, and the list can be filtered by them. The steps of a process, the quotations and the contracts use the ten of LSP. All of them stand in the Master Data list EXTERNAL ORGANIZATION CATEGORY.');
