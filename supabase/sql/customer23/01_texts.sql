-- Texts that say "Portal Customer" instead of "client": German, Hindi, Portuguese, Japanese, Russian and Korean, and all
-- languages for the messages of the database. New rows only: the old rows stay, so the version before this one keeps its texts.
-- A second run adds nothing.
insert into public.name_translations (en, ar, tr, fr, es, zh_cn, de, hi, pt, ja, ru, ko, source, kind)
select m.new, o.ar, o.tr, o.fr, o.es, o.zh_cn,
  replace(replace(o.de, 'Portal-Client', 'Portal-Kunden'), 'Kunde –', 'Portal-Kunde –'),
  replace(replace(replace(replace(o.hi, 'क्लाइंट्स', 'ग्राहकों'), 'Portal Client', 'पोर्टल ग्राहक'), 'क्लाइंट —', 'पोर्टल ग्राहक —'), 'क्लाइंट', 'ग्राहक'),
  replace(replace(o.pt, 'organização do Portal Client', 'organização cliente do portal'), 'Cliente —', 'Cliente do portal —'),
  replace(replace(replace(replace(o.ja, 'ポータルの社内クライアントユーザー', 'ポータル顧客の社内ユーザー'), 'Portal Client', 'ポータル顧客'), '顧客 —', 'ポータル顧客 —'), 'クライアント', '顧客'),
  replace(replace(o.ru, 'организацию Portal Client', 'организацию-клиента портала'), 'Клиент —', 'Клиент портала —'),
  replace(replace(replace(o.ko, 'Portal Client', '포털 고객'), '고객 —', '포털 고객 —'), '클라이언트', '고객'),
  'customer23', o.kind
from (values
  ('{a} is already a portal client', '{a} is already a portal customer'),
  ('{a} is now a portal client', '{a} is now a portal customer'),
  ('{n} clients', '{n} Portal Customers'),
  ('A Logistics Director belongs to a Portal Client organization', 'A Logistics Director belongs to a Portal Customer organization'),
  ('A Logistics Director must belong to a Portal Client organization', 'A Logistics Director must belong to a Portal Customer organization'),
  ('Add a Portal Client', 'Add a Portal Customer'),
  ('After creating, open the organization and add its Logistics Manager (client) or External Admin with a login. External organizations get a default “Sales” department automatically.', 'After creating, open the organization and add its Logistics Manager (Portal Customer) or External Admin with a login. External organizations get a default “Sales” department automatically.'),
  ('Approved. The organization is now a Portal Client. Open it below to assign its Logistics Manager.', 'Approved. The organization is now a Portal Customer. Open it below to assign its Logistics Manager.'),
  ('Ask ByKonsol to make this organization a Portal Client. As a client you get a Logistics Manager, your own processes and your own external organizations.', 'Ask ByKonsol to make this organization a Portal Customer. As a Portal Customer you get a Logistics Manager, your own processes and your own external organizations.'),
  ('Ask ByKonsol to make your organization a Portal Client', 'Ask ByKonsol to make your organization a Portal Customer'),
  ('Choose a Portal Client', 'Choose a Portal Customer'),
  ('Choose client or external organization', 'Choose Portal Customer or external organization'),
  ('Choose Portal Client organizations only', 'Choose Portal Customer organizations only'),
  ('Choose the Logistics Manager of each Portal Client organization here.', 'Choose the Logistics Manager of each Portal Customer organization here.'),
  ('Choose the Portal Client you are working for (on behalf of its Logistics Manager), then one of its external organizations.', 'Choose the Portal Customer you are working for (on behalf of its Logistics Manager), then one of its external organizations.'),
  ('Client — has a logistics manager and processes', 'Portal Customer — has a logistics manager and processes'),
  ('Client — its own Logistics Manager, processes and orders', 'Portal Customer — its own Logistics Manager, processes and orders'),
  ('CLIENTS · {n}', 'PORTAL CUSTOMERS · {n}'),
  ('Domestic client', 'Domestic customer'),
  ('Export B2B client', 'Export B2B customer'),
  ('Export retail client', 'Export retail customer'),
  ('Make portal client', 'Make portal customer'),
  ('Mandatory for every Portal Client: it cannot be renamed, switched off or deleted', 'Mandatory for every Portal Customer: it cannot be renamed, switched off or deleted'),
  ('No client organizations', 'No Portal Customer organizations'),
  ('Only Portal Clients can share a shipment', 'Only Portal Customers can share a shipment'),
  ('Only the Portal Super Admin or Portal Admin can act as a client''s Logistics Manager', 'Only the Portal Super Admin or Portal Admin can act as a Portal Customer''s Logistics Manager'),
  ('ORGANIZATIONS AFFECTED (NONE = ALL CLIENTS)', 'ORGANIZATIONS AFFECTED (NONE = ALL PORTAL CUSTOMERS)'),
  ('Owner client', 'Owner portal customer'),
  ('People in your own organization are Portal Client Internal Users — set them up under', 'People in your own organization are Portal Customer Internal Users — set them up under'),
  ('Pick a Portal Client organization and a person below to make them a Logistics Director, then tick the organizations they direct and press SAVE ORGANIZATIONS.', 'Pick a Portal Customer organization and a person below to make them a Logistics Director, then tick the organizations they direct and press SAVE ORGANIZATIONS.'),
  ('PORTAL CLIENT', 'PORTAL CUSTOMER'),
  ('Portal Client Internal User', 'Portal Customer Internal User'),
  ('PORTAL CLIENTS', 'PORTAL CUSTOMERS'),
  ('Portal Clients User Manual (Detailed)', 'Portal Customers User Manual (Detailed)'),
  ('Portal Clients User Manual (General)', 'Portal Customers User Manual (General)'),
  ('Reports are open to the Portal Super Admin, the Portal Admin and the Portal Client Logistics Manager.', 'Reports are open to the Portal Super Admin, the Portal Admin and the Portal Customer Logistics Manager.'),
  ('Shipments other Portal Clients have put my organization on. Open one to see the common milestones and start our own process on it.', 'Shipments other Portal Customers have put my organization on. Open one to see the common milestones and start our own process on it.'),
  ('The {n} clients that list it as an external organization get a connection request they can accept or decline.', 'The {n} Portal Customers that list it as an external organization get a connection request they can accept or decline.'),
  ('The client that lists it as an external organization gets a connection request it can accept or decline.', 'The Portal Customer that lists it as an external organization gets a connection request it can accept or decline.'),
  ('This external organization is not in that client''s data', 'This external organization is not in that Portal Customer''s data'),
  ('This page is for the Logistics Manager and the internal users of a client organization.', 'This page is for the Logistics Manager and the internal users of a Portal Customer organization.'),
  ('Upgrade to client', 'Upgrade to portal customer'),
  ('YOU ARE ACTING AS THIS CLIENT''S LOGISTICS MANAGER', 'YOU ARE ACTING AS THIS PORTAL CUSTOMER''S LOGISTICS MANAGER')
) m(old, new) join public.name_translations o on o.en = m.old
on conflict do nothing;

-- Texts that needed more than one other word
update public.name_translations n set de = v.de, hi = v.hi, pt = v.pt, ja = v.ja, ru = v.ru, ko = v.ko
from (values
  ('Upgrade to portal customer', 'Zum Portal-Kunden machen', 'पोर्टल ग्राहक में अपग्रेड करें', 'Tornar cliente do portal', 'ポータル顧客にアップグレード', 'Перевести в клиенты портала', '포털 고객으로 업그레이드'),
  ('{n} Portal Customers', '{n} Portal-Kunden', '{n} पोर्टल ग्राहक', '{n} clientes do portal', 'ポータル顧客 {n} 件', 'Клиенты портала: {n}', '포털 고객 {n}개'),
  ('PORTAL CUSTOMERS · {n}', 'PORTAL-KUNDEN · {n}', 'पोर्टल ग्राहक · {n}', 'CLIENTES DO PORTAL · {n}', 'ポータル顧客 · {n}', 'КЛИЕНТЫ ПОРТАЛА · {n}', '포털 고객 · {n}'),
  ('No Portal Customer organizations', 'Keine Portal-Kunden-Organisationen', 'कोई पोर्टल ग्राहक संगठन नहीं', 'Nenhuma organização cliente do portal', 'ポータル顧客の組織はありません', 'Нет организаций-клиентов портала', '포털 고객 조직 없음'),
  ('Owner portal customer', 'Zuständiger Portal-Kunde', 'स्वामी पोर्टल ग्राहक', 'Cliente do portal proprietário', '所有ポータル顧客', 'Клиент портала — владелец', '소유 포털 고객'),
  ('Choose Portal Customer or external organization', 'Portal-Kunde oder externe Organisation auswählen', 'पोर्टल ग्राहक या बाहरी संगठन चुनें', 'Escolha cliente do portal ou organização externa', 'ポータル顧客または外部組織を選択', 'Выберите клиента портала или внешнюю организацию', '포털 고객 또는 외부 조직 선택')
) v(en, de, hi, pt, ja, ru, ko)
where n.en = v.en and n.source = 'customer23';
update public.name_translations n set ar = v.ar, tr = v.tr, fr = v.fr, es = v.es, zh_cn = v.zh_cn
from (values
  ('PORTAL CUSTOMERS · {n}', 'عملاء البوابة · {n}', 'PORTAL MÜŞTERİLERİ · {n}', 'CLIENTS DU PORTAIL · {n}', 'CLIENTES DEL PORTAL · {n}', '门户客户 · {n}'),
  ('Choose Portal Customer or external organization', 'اختر عميل البوابة أو مؤسسة خارجية', 'Portal müşterisi veya harici kuruluş seçin', 'Choisissez un client du portail ou une organisation externe', 'Elija cliente del portal u organización externa', '选择门户客户或外部组织')
) v(en, ar, tr, fr, es, zh_cn)
where n.en = v.en and n.source = 'customer23';
