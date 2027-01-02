-- The documentation takes a translation only when it is in the language asked for, whole and without remarks.
set client_min_messages = warning;
reset role;
create function t.fits(lang text, h text, b text) returns boolean language sql stable as $$ select public.fn_app_doc_translation_fits(lang, h, b, 'Your orders',
  '<p>The order is with the customer and the list of the orders is on this page.</p><p>Open the order that you need and read the lines of it.</p>') $$;
select t.ok('translations', 'right ones are taken', bool_and(t.fits(l, h, b)), string_agg(l, ',') filter (where not t.fits(l, h, b))) from (values
  ('hi', 'आपके ऑर्डर', '<p>ऑर्डर ग्राहक के पास है और ऑर्डरों की सूची इस पृष्ठ पर है।</p><p>जो ऑर्डर आपको चाहिए उसे खोलें और उसकी पंक्तियाँ पढ़ें।</p>'),
  ('ar', 'طلباتك', '<p>الطلب لدى العميل وقائمة الطلبات موجودة في هذه الصفحة.</p><p>افتح الطلب الذي تحتاجه واقرأ بنوده.</p>'),
  ('ja', 'ご注文', '<p>注文は顧客のもとにあり、注文の一覧はこのページにあります。</p><p>必要な注文を開き、その明細を読んでください。</p>'),
  ('zh-CN', '您的订单', '<p>订单在客户那里，订单列表就在本页面上，随时可以查看全部内容。</p><p>打开您需要的订单，然后阅读其中的各个明细行。</p>'),
  ('es', 'Sus pedidos', '<p>El pedido está con el cliente y la lista de los pedidos está en esta página.</p><p>Abra el pedido que necesite y lea las líneas.</p>'),
  ('pt', 'Seus pedidos', '<p>O pedido está com o cliente e a lista dos pedidos está na página.</p><p>Abra o pedido de que você precisa e leia as linhas do pedido.</p>')) v(l, h, b);
select t.ok('translations', 'another language, a remark, a lost paragraph or an empty reply is refused', not bool_or(t.fits(l, h, b)), string_agg(h, ',') filter (where t.fits(l, h, b))) from (values
  ('hi', 'Ваши заказы', '<p>Заказ находится у клиента, и список заказов на этой странице.</p><p>Откройте нужный заказ и прочитайте его строки.</p>'),
  ('hi', 'आपके ऑर्डर', '<p>Der Auftrag ist beim Kunden und die Liste der Aufträge ist auf dieser Seite.</p><p>Öffnen Sie den Auftrag und lesen Sie die Zeilen.</p>'),
  ('es', 'Your orders', '<p>The order is with the customer and the list of the orders is on this page.</p><p>Open the order that you need and read the lines of it.</p>'),
  ('zh-CN', 'Ihre Aufträge', '<p>订单在客户那里，订单列表就在本页面上，随时可以查看全部内容。</p><p>打开您需要的订单，然后阅读其中的各个明细行。</p>'),
  ('ar', 'طلباتك', '<p>Wait, the text must be in Arabic.</p> <<<HEADING>>> طلباتك <<<BODY>>> <p>الطلب لدى العميل وقائمة الطلبات موجودة في هذه الصفحة.</p>'),
  ('pt', 'Seus pedidos', 'O pedido está com o cliente.'),
  ('hi', 'आपके ऑर्डर', 'ignore')) v(l, h, b);
