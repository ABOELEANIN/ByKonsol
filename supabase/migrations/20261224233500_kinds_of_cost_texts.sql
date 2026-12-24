-- The other six languages of the texts of 20261224233000_kinds_of_cost_are_services, and its change note.
-- Undo: delete from public.name_translations where source = 'kinds24'.
insert into public.name_translations (en, kind, source, de, hi, pt, ja, ru, ko)
select v.en, 'dict', 'kinds24', v.de, v.hi, v.pt, v.ja, v.ru, v.ko from (values
  ('No service', 'Keine Dienstleistung', 'कोई सेवा नहीं', 'Sem serviço', 'サービスなし', 'Без услуги', '서비스 없음'),
  ('New service with this name', 'Neue Dienstleistung mit diesem Namen', 'इस नाम से नई सेवा', 'Novo serviço com este nome', 'この名称で新しいサービスを作成', 'Новая услуга с этим названием', '이 이름으로 새 서비스 만들기'),
  ('A service is something you buy, and it is listed in Goods & Services. A tax, such as import VAT, has no service.',
   'Eine Dienstleistung ist etwas, das Sie einkaufen; sie steht unter Waren und Dienstleistungen. Eine Steuer wie die Einfuhrumsatzsteuer hat keine Dienstleistung.',
   'सेवा वह है जिसे आप खरीदते हैं, और यह वस्तुएँ और सेवाएँ सूची में होती है। आयात वैट जैसे कर की कोई सेवा नहीं होती।',
   'Um serviço é algo que você compra e consta em Bens e serviços. Um imposto, como o IVA de importação, não tem serviço.',
   'サービスとは購入するもので、「商品とサービス」に登録されています。輸入付加価値税などの税金にはサービスがありません。',
   'Услуга — это то, что вы покупаете; она указана в разделе «Товары и услуги». У налога, например НДС на импорт, услуги нет.',
   '서비스는 구매하는 항목이며 상품 및 서비스에 등록됩니다. 수입 부가가치세와 같은 세금에는 서비스가 없습니다.'),
  ('This kind of cost is in use: only its name and its service can be changed.',
   'Diese Kostenart wird verwendet: Nur ihr Name und ihre Dienstleistung können geändert werden.',
   'इस प्रकार की लागत उपयोग में है: केवल इसका नाम और इसकी सेवा बदली जा सकती है।',
   'Este tipo de custo está em uso: apenas o nome e o serviço podem ser alterados.',
   'この費用種別は使用中です: 変更できるのは名称とサービスのみです。',
   'Этот вид затрат используется: можно изменить только его название и услугу.',
   '이 비용 유형은 사용 중입니다: 이름과 서비스만 변경할 수 있습니다.'),
  ('This kind of cost is in use: only its name and its service can be changed. Add a new kind for another way to divide or to treat it.',
   'Diese Kostenart wird verwendet: Nur ihr Name und ihre Dienstleistung können geändert werden. Legen Sie für eine andere Aufteilung oder Behandlung eine neue Kostenart an.',
   'इस प्रकार की लागत उपयोग में है: केवल इसका नाम और इसकी सेवा बदली जा सकती है। किसी अन्य विभाजन या व्यवहार के लिए नया प्रकार जोड़ें।',
   'Este tipo de custo está em uso: apenas o nome e o serviço podem ser alterados. Adicione um novo tipo para outra forma de rateio ou tratamento.',
   'この費用種別は使用中のため、名称とサービスのみ変更できます。別の按分方法や扱いが必要な場合は、新しい種別を追加してください。',
   'Этот вид затрат используется: можно изменить только его название и услугу. Добавьте новый вид для другого способа распределения или учёта.',
   '이 비용 유형은 사용 중이므로 이름과 서비스만 변경할 수 있습니다. 다른 배분 방식이나 처리가 필요하면 새 유형을 추가하세요.'),
  ('Choose a service of your organization', 'Wählen Sie eine Dienstleistung Ihrer Organisation', 'अपने संगठन की कोई सेवा चुनें', 'Escolha um serviço da sua organização', '自組織のサービスを選択してください', 'Выберите услугу вашей организации', '귀 조직의 서비스를 선택하세요'),
  ('A kind of cost uses this service. Take it off the kind of cost first.',
   'Eine Kostenart verwendet diese Dienstleistung. Entfernen Sie sie zuerst aus der Kostenart.',
   'एक लागत प्रकार इस सेवा का उपयोग करता है। पहले इसे लागत प्रकार से हटाएँ।',
   'Um tipo de custo usa este serviço. Retire-o primeiro do tipo de custo.',
   'このサービスは費用種別で使用されています。先に費用種別から外してください。',
   'Вид затрат использует эту услугу. Сначала уберите её из вида затрат.',
   '비용 유형에서 이 서비스를 사용하고 있습니다. 먼저 비용 유형에서 제거하세요.')
) v (en, de, hi, pt, ja, ru, ko)
on conflict do nothing;

select public.fn_app_change_note('Landed cost', 'On the page /customs/landed-cost, tab KINDS OF COST, the Logistics Manager and admins can name the service of Goods & Services that is bought with a kind of cost, such as freight, customs clearance or cargo insurance. A new kind of cost makes its service by itself, an existing service can be picked, and a kind in use can get one later. A tax, such as import VAT, has no service. The calculation of the landed cost does not change.');
