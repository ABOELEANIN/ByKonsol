-- Names of the settings that are now together under SETTINGS in the side menu (owner, 24 Dec 2026), in the six languages
-- that come from the database. The menu itself is in the app (sidebarNav.tsx). Only texts are added.
insert into public.name_translations (en, kind, source, de, hi, pt, ja, ru, ko)
select v.* from (values
  ('ALL SETTINGS', 'dict', 'settingsmenu', 'ALLE EINSTELLUNGEN', 'सभी सेटिंग्स', 'TODAS AS CONFIGURAÇÕES', 'すべての設定', 'ВСЕ НАСТРОЙКИ', '모든 설정'),
  ('ACCOUNT SETTINGS', 'dict', 'settingsmenu', 'KONTOEINSTELLUNGEN', 'खाता सेटिंग्स', 'CONFIGURAÇÕES DA CONTA', 'アカウント設定', 'НАСТРОЙКИ УЧЁТНОЙ ЗАПИСИ', '계정 설정'),
  ('APPEARANCE SETTINGS', 'dict', 'settingsmenu', 'DARSTELLUNGSEINSTELLUNGEN', 'दिखावट सेटिंग्स', 'CONFIGURAÇÕES DE APARÊNCIA', '外観設定', 'НАСТРОЙКИ ВНЕШНЕГО ВИДА', '화면 스타일 설정'),
  ('MY MAP SETTINGS', 'dict', 'settingsmenu', 'EINSTELLUNGEN MEINER KARTE', 'मेरा मानचित्र सेटिंग्स', 'CONFIGURAÇÕES DO MEU MAPA', 'マイマップ設定', 'НАСТРОЙКИ МОЕЙ КАРТЫ', '내 지도 설정'),
  ('MAIL & DOCUMENTS ON / OFF', 'dict', 'settingsmenu', 'E-MAIL & DOKUMENTE EIN / AUS', 'मेल और दस्तावेज़ चालू / बंद', 'E-MAIL E DOCUMENTOS LIGAR / DESLIGAR', 'メールと書類のオン／オフ', 'ПОЧТА И ДОКУМЕНТЫ ВКЛ / ВЫКЛ', '메일 및 문서 켜기 / 끄기'),
  ('ORDER ENTRY SETTINGS', 'dict', 'settingsmenu', 'EINSTELLUNGEN ZUR AUFTRAGSERFASSUNG', 'ऑर्डर प्रविष्टि सेटिंग्स', 'CONFIGURAÇÕES DE ENTRADA DE PEDIDOS', '注文入力設定', 'НАСТРОЙКИ ВВОДА ЗАКАЗОВ', '주문 입력 설정'),
  ('ITEM ENTRY SETTINGS', 'dict', 'settingsmenu', 'EINSTELLUNGEN ZUR ARTIKELERFASSUNG', 'आइटम प्रविष्टि सेटिंग्स', 'CONFIGURAÇÕES DE ENTRADA DE ITENS', '品目入力設定', 'НАСТРОЙКИ ВВОДА ТОВАРОВ', '품목 입력 설정'),
  ('BOM ENTRY SETTINGS', 'dict', 'settingsmenu', 'EINSTELLUNGEN ZUR STÜCKLISTENERFASSUNG', 'सामग्री सूची प्रविष्टि सेटिंग्स', 'CONFIGURAÇÕES DE ENTRADA DE LISTA DE MATERIAIS', '部品表入力設定', 'НАСТРОЙКИ ВВОДА СПЕЦИФИКАЦИЙ', '자재명세서 입력 설정'),
  ('COMPLIANCE SETTINGS', 'dict', 'settingsmenu', 'COMPLIANCE-EINSTELLUNGEN', 'अनुपालन सेटिंग्स', 'CONFIGURAÇÕES DE CONFORMIDADE', 'コンプライアンス設定', 'НАСТРОЙКИ СООТВЕТСТВИЯ ТРЕБОВАНИЯМ', '규정 준수 설정'),
  ('EXCHANGE RATE SETTINGS', 'dict', 'settingsmenu', 'WECHSELKURSEINSTELLUNGEN', 'विनिमय दर सेटिंग्स', 'CONFIGURAÇÕES DE TAXAS DE CÂMBIO', '為替レート設定', 'НАСТРОЙКИ КУРСОВ ВАЛЮТ', '환율 설정'),
  ('SYSTEM SETTINGS', 'dict', 'settingsmenu', 'SYSTEMEINSTELLUNGEN', 'सिस्टम सेटिंग्स', 'CONFIGURAÇÕES DO SISTEMA', 'システム設定', 'НАСТРОЙКИ СИСТЕМЫ', '시스템 설정'),
  ('E-MAIL SETTINGS', 'dict', 'settingsmenu', 'E-MAIL-EINSTELLUNGEN', 'ई-मेल सेटिंग्स', 'CONFIGURAÇÕES DE E-MAIL', 'メール設定', 'НАСТРОЙКИ ПОЧТЫ', '이메일 설정'),
  ('WHATSAPP SETTINGS', 'dict', 'settingsmenu', 'WHATSAPP-EINSTELLUNGEN', 'व्हाट्सऐप सेटिंग्स', 'CONFIGURAÇÕES DO WHATSAPP', 'WHATSAPP設定', 'НАСТРОЙКИ WHATSAPP', 'WHATSAPP 설정'),
  ('WECOM SETTINGS', 'dict', 'settingsmenu', 'WECOM-EINSTELLUNGEN', 'WECOM सेटिंग्स', 'CONFIGURAÇÕES DO WECOM', 'WECOM設定', 'НАСТРОЙКИ WECOM', 'WECOM 설정'),
  ('PROCESS SETTINGS', 'dict', 'settingsmenu', 'PROZESSEINSTELLUNGEN', 'प्रक्रिया सेटिंग्स', 'CONFIGURAÇÕES DE PROCESSOS', 'プロセス設定', 'НАСТРОЙКИ ПРОЦЕССОВ', '프로세스 설정'),
  ('WEBSITE SETTINGS', 'dict', 'settingsmenu', 'WEBSITE-EINSTELLUNGEN', 'वेबसाइट सेटिंग्स', 'CONFIGURAÇÕES DO SITE', 'ウェブサイト設定', 'НАСТРОЙКИ САЙТА', '웹사이트 설정'),
  ('APP ICON SETTINGS', 'dict', 'settingsmenu', 'APP-SYMBOL-EINSTELLUNGEN', 'ऐप आइकन सेटिंग्स', 'CONFIGURAÇÕES DE ÍCONES DO APLICATIVO', 'アプリアイコン設定', 'НАСТРОЙКИ ЗНАЧКОВ ПРИЛОЖЕНИЯ', '앱 아이콘 설정'),
  ('TRANSLATION SETTINGS', 'dict', 'settingsmenu', 'ÜBERSETZUNGSEINSTELLUNGEN', 'अनुवाद सेटिंग्स', 'CONFIGURAÇÕES DE TRADUÇÃO', '翻訳設定', 'НАСТРОЙКИ ПЕРЕВОДА', '번역 설정'),
  ('CHANGE LOG SETTINGS', 'dict', 'settingsmenu', 'ÄNDERUNGSPROTOKOLL-EINSTELLUNGEN', 'परिवर्तन लॉग सेटिंग्स', 'CONFIGURAÇÕES DO REGISTRO DE ALTERAÇÕES', '変更履歴設定', 'НАСТРОЙКИ ЖУРНАЛА ИЗМЕНЕНИЙ', '변경 로그 설정'),
  ('API & INTEGRATION SETTINGS', 'dict', 'settingsmenu', 'API- UND INTEGRATIONSEINSTELLUNGEN', 'API और एकीकरण सेटिंग्स', 'CONFIGURAÇÕES DE API E INTEGRAÇÃO', 'APIと連携の設定', 'НАСТРОЙКИ API И ИНТЕГРАЦИЙ', 'API 및 연동 설정'),
  ('MY ACCOUNT', 'dict', 'settingsmenu', 'MEIN KONTO', 'मेरा खाता', 'MINHA CONTA', 'マイアカウント', 'МОЯ УЧЁТНАЯ ЗАПИСЬ', '내 계정'),
  ('MESSAGES', 'dict', 'settingsmenu', 'NACHRICHTEN', 'संदेश', 'MENSAGENS', 'メッセージ', 'СООБЩЕНИЯ', '메시지'),
  ('DATA ENTRY', 'dict', 'settingsmenu', 'DATENERFASSUNG', 'डेटा प्रविष्टि', 'ENTRADA DE DADOS', 'データ入力', 'ВВОД ДАННЫХ', '데이터 입력'),
  ('SYSTEM', 'dict', 'settingsmenu', 'SYSTEM', 'सिस्टम', 'SISTEMA', 'システム', 'СИСТЕМА', '시스템'),
  ('DAY AND NIGHT', 'dict', 'settingsmenu', 'TAG UND NACHT', 'दिन और रात', 'DIA E NOITE', '昼と夜', 'ДЕНЬ И НОЧЬ', '낮과 밤'),
  ('ROUTES', 'dict', 'settingsmenu', 'ROUTEN', 'मार्ग', 'ROTAS', 'ルート', 'МАРШРУТЫ', '경로'),
  ('Shows on the globe where it is day and where it is night.', 'dict', 'settingsmenu', 'Zeigt auf dem Globus, wo Tag und wo Nacht ist.', 'ग्लोब पर दिखाता है कि कहाँ दिन है और कहाँ रात।', 'Mostra no globo onde é dia e onde é noite.', '地球儀上で昼の地域と夜の地域を表示します。', 'Показывает на глобусе, где день, а где ночь.', '지구본에서 낮인 곳과 밤인 곳을 보여 줍니다.'),
  ('Shows the routes of the ships, planes and trucks.', 'dict', 'settingsmenu', 'Zeigt die Routen der Schiffe, Flugzeuge und LKW.', 'जहाज़ों, विमानों और ट्रकों के मार्ग दिखाता है।', 'Mostra as rotas dos navios, aviões e caminhões.', '船舶、航空機、トラックのルートを表示します。', 'Показывает маршруты судов, самолётов и грузовиков.', '선박, 항공기, 트럭의 경로를 보여 줍니다.'),
  ('OPEN E-MAIL SETTINGS', 'dict', 'settingsmenu', 'E-MAIL-EINSTELLUNGEN ÖFFNEN', 'ई-मेल सेटिंग्स खोलें', 'ABRIR CONFIGURAÇÕES DE E-MAIL', 'メール設定を開く', 'ОТКРЫТЬ НАСТРОЙКИ ПОЧТЫ', '이메일 설정 열기'),
  ('OPEN WHATSAPP SETTINGS', 'dict', 'settingsmenu', 'WHATSAPP-EINSTELLUNGEN ÖFFNEN', 'व्हाट्सऐप सेटिंग्स खोलें', 'ABRIR CONFIGURAÇÕES DO WHATSAPP', 'WHATSAPP設定を開く', 'ОТКРЫТЬ НАСТРОЙКИ WHATSAPP', 'WHATSAPP 설정 열기'),
  ('Your organization has no WeCom account yet. The Portal Super Admin connects one in WECOM SETTINGS.', 'dict', 'settingsmenu', 'Ihre Organisation hat noch kein WeCom-Konto. Der Portal-Superadministrator verbindet eines unter WECOM-EINSTELLUNGEN.', 'आपके संगठन का अभी कोई WeCom खाता नहीं है। पोर्टल सुपर एडमिन WECOM सेटिंग्स में एक खाता जोड़ता है।', 'Sua organização ainda não tem uma conta WeCom. O superadministrador do portal conecta uma em CONFIGURAÇÕES DO WECOM.', 'お客様の組織にはまだWeComアカウントがありません。ポータルのスーパー管理者が「WECOM設定」で接続します。', 'У вашей организации ещё нет учётной записи WeCom. Суперадминистратор портала подключает её в разделе НАСТРОЙКИ WECOM.', '조직에 아직 WeCom 계정이 없습니다. 포털 최고 관리자가 WECOM 설정에서 연결합니다.'),
  ('Truck routing is switched off. A Portal Admin can switch VALHALLA on in API & INTEGRATION SETTINGS.', 'dict', 'settingsmenu', 'Die LKW-Routenplanung ist ausgeschaltet. Ein Portal-Administrator kann VALHALLA unter API- UND INTEGRATIONSEINSTELLUNGEN einschalten.', 'ट्रक मार्ग सुविधा बंद है। पोर्टल एडमिन API और एकीकरण सेटिंग्स में VALHALLA चालू कर सकता है।', 'O cálculo de rotas de caminhão está desligado. Um administrador do portal pode ligar o VALHALLA em CONFIGURAÇÕES DE API E INTEGRAÇÃO.', 'トラックのルート検索はオフです。ポータル管理者が「APIと連携の設定」でVALHALLAをオンにできます。', 'Построение маршрутов для грузовиков отключено. Администратор портала может включить VALHALLA в разделе НАСТРОЙКИ API И ИНТЕГРАЦИЙ.', '트럭 경로 기능이 꺼져 있습니다. 포털 관리자가 API 및 연동 설정에서 VALHALLA를 켤 수 있습니다.')
) v(en, kind, source, de, hi, pt, ja, ru, ko)
on conflict do nothing;

select public.fn_app_change_note('Settings', 'Every setting is now in one place: SETTINGS in the side menu, in the groups MY ACCOUNT, MESSAGES, DATA ENTRY, PROCESS SETTINGS, PLATFORM and SYSTEM. Email, WhatsApp and WeCom setup moved there from MAIL BOX and are now called E-MAIL, WHATSAPP and WECOM SETTINGS. Account, appearance, order entry, compliance, exchange rates and system each have a page of their own; ALL SETTINGS still shows them together. New: MY MAP SETTINGS (day and night, routes). Each person sees only the settings their role may use. The page addresses did not change.');
