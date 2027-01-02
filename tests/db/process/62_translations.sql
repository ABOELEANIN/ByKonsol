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
-- From the reply of the AI to the table: the last version in a reply counts, a wrong one is asked again
insert into public.app_docs (id, code, group_no, group_title, title, kind) values ('00000000-0000-4000-8000-00000000aa01', 'zz_test', 1, 'x', 'x', 'text');
insert into public.app_doc_sections (id, doc_id, sort_order, heading, body) values ('00000000-0000-4000-8000-00000000aa02', '00000000-0000-4000-8000-00000000aa01', 1, 'Your orders', '<p>The order is with the customer and the list is on this page.</p>');
insert into public.app_doc_i18n_job (section_id, lang, src_md5, req_id, tries) select id, l, md5(heading || body), n, 1 from public.app_doc_sections, (values ('es', -901), ('de', -902), ('hi', -903)) v(l, n) where id = '00000000-0000-4000-8000-00000000aa02';
insert into net._http_response (id, status_code, content) select n, 200, json_build_object('stop_reason', 'end_turn', 'content', json_build_array(json_build_object('type', 'text', 'text', c)))::text from (values
  (-901, E'<<<HEADING>>>\nSus pedidos\n<<<BODY>>>\n<p>El pedido está con el cliente y la lista está en esta página.</p>'),
  (-902, E'<<<HEADING>>>\nSus pedidos\n<<<BODY>>>\n<p>El pedido está con el cliente y la lista está en esta página.</p>'),
  (-903, E'<<<HEADING>>>\nЗаказы\n<<<BODY>>>\nWait, it must be in Hindi.\n\n<<<HEADING>>>\nआपके ऑर्डर\n<<<BODY>>>\n<p>ऑर्डर ग्राहक के पास है और सूची इस पृष्ठ पर है।</p>')) v(n, c);
select public.fn_app_doc_translate_collect() as taken \gset
select t.ok('translations', 'a right reply and a reply that corrects itself are taken, without the remark',
  (select string_agg(lang || ' ' || heading, ', ' order by lang) from public.app_doc_section_i18n where section_id = '00000000-0000-4000-8000-00000000aa02') = 'es Sus pedidos, hi आपके ऑर्डर', :'taken');
select t.ok('translations', 'a reply in another language waits for the next try',
  (select string_agg(lang || ' ' || last_error, ',') from public.app_doc_i18n_job where section_id = '00000000-0000-4000-8000-00000000aa02' and req_id is null) = 'de reply not in the right language');
delete from net._http_response where id in (-901, -902, -903);
delete from public.app_docs where id = '00000000-0000-4000-8000-00000000aa01';
