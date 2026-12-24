-- The four recommended processes of ByKonsol become simple: import and export in six steps, local purchase and local sale in
-- three. The old ones (30 steps for import, 50 for export, 14 and 13 local, and a retired export process) are deleted.
-- The owner asked for both on 24 December 2026. The migration stops when a shipment still uses an old process.
set local lock_timeout = '3s';

do $do$
declare
  byk constant uuid := 'a1000000-0000-0000-0000-000000000001';
  old constant uuid[] := array['d5b1c813-2136-4230-b89e-313f5edf9eed', 'b5f97995-b2b5-47d5-a0bc-f7adf4177c9f', '172f1876-922c-e097-6f3d-88ae50c00e20',
    'e9265d01-9002-430b-3dce-844da6e564f9', 'f9153a95-e0fa-4762-ba2d-284c08fb395b'];
  -- fields: key, label, type, required, table of Master Data
  spec constant jsonb := $json$[
    {"code": "FIN", "name": "Import process", "about": "Six simple steps from the purchase order to the closed file", "steps": [
      {"phase": "Order", "name": "Purchase order", "by": "PUR", "f": [["po_ref", "Purchase order", "TEXT", true], ["supplier", "Supplier", "MASTER_DATA", true, "VND"], ["origin_country", "Country of origin", "MASTER_DATA", true, "CNT"], ["incoterm", "Incoterm", "MASTER_DATA", true, "INC"], ["cargo_ready_date", "Goods ready on", "DATE", false]]},
      {"phase": "Transport", "name": "Shipping documents", "by": "LOG", "f": [["invoice_number", "Commercial invoice", "TEXT", true], ["packing_list", "Packing list", "TEXT", true], ["bl_number", "Bill of lading", "TEXT", true], ["coo", "Certificate of origin", "TEXT", false], ["acid", "ACID", "TEXT", false], ["packages", "Packages", "NUMBER", false], ["gross_weight", "Gross weight (kg)", "NUMBER", false]]},
      {"phase": "Transport", "name": "On the way", "by": "LOG", "ms": true, "f": [["carrier", "Carrier", "TEXT", false], ["vessel", "Vessel or truck", "TEXT", false], ["container_number", "Container", "TEXT", false], ["pol", "Port of loading", "MASTER_DATA", true, "UNL"], ["pod", "Port of discharge", "MASTER_DATA", true, "UNL"], ["etd", "Departure", "DATE", true], ["eta", "Arrival", "DATE", true]]},
      {"phase": "Customs", "name": "Import declaration (ICD)", "by": "LOG", "ms": true, "f": [["declaration_no", "Declaration number", "TEXT", true], ["declaration_date", "Lodged on", "DATE", true], ["customs_duty", "Customs duty (EGP)", "NUMBER", false]]},
      {"phase": "Delivery", "name": "Release and delivery", "by": "WHS", "ms": true, "f": [["release_no", "Release number", "TEXT", true], ["release_date", "Released on", "DATE", true], ["delivery_date", "Delivered on", "DATE", true], ["grn_no", "Goods receipt", "TEXT", true]]},
      {"phase": "Delivery", "name": "Costs and closing", "by": "FIN", "f": [["payment_ref", "Payment reference", "TEXT", true], ["total_logistics_cost", "Total logistics cost (EGP)", "NUMBER", false]]}]},
    {"code": "FOU", "name": "Export process", "about": "Six simple steps from the sales order to the payment", "steps": [
      {"phase": "Order", "name": "Sales order", "by": "SAL", "f": [["so_ref", "Sales order", "TEXT", true], ["customer", "Customer", "MASTER_DATA", true, "CUS"], ["destination_country", "Country of destination", "MASTER_DATA", true, "CNT"], ["incoterm", "Incoterm", "MASTER_DATA", true, "INC"], ["required_date", "Required on", "DATE", false]]},
      {"phase": "Order", "name": "Packing list and export invoice", "by": "WHS", "f": [["packing_list", "Packing list", "TEXT", true], ["invoice_number", "Export invoice", "TEXT", true], ["packages", "Packages", "NUMBER", true], ["gross_weight", "Gross weight (kg)", "NUMBER", true], ["cargo_ready_date", "Goods ready on", "DATE", false]]},
      {"phase": "Customs", "name": "Export declaration (ECD)", "by": "LOG", "ms": true, "f": [["declaration_no", "Declaration number", "TEXT", true], ["declaration_date", "Lodged on", "DATE", true], ["release_date", "Released on", "DATE", false]]},
      {"phase": "Transport", "name": "Loading and departure", "by": "LOG", "ms": true, "f": [["carrier", "Carrier", "TEXT", false], ["vessel", "Vessel or truck", "TEXT", false], ["container_number", "Container", "TEXT", false], ["pol", "Port of loading", "MASTER_DATA", true, "UNL"], ["pod", "Port of discharge", "MASTER_DATA", true, "UNL"], ["etd", "Departure", "DATE", true], ["eta", "Arrival", "DATE", true]]},
      {"phase": "Transport", "name": "Bill of lading and certificate of origin", "by": "LOG", "f": [["bl_number", "Bill of lading", "TEXT", true], ["coo", "Certificate of origin", "TEXT", true]]},
      {"phase": "Delivery", "name": "Delivery and payment", "by": "FIN", "ms": true, "f": [["delivery_date", "Delivered on", "DATE", true], ["payment_ref", "Payment reference", "TEXT", true]]}]},
    {"code": "LIN", "name": "Local purchase process", "about": "Three simple steps: order, goods received, payment", "steps": [
      {"phase": "Order", "name": "Purchase order", "by": "PUR", "f": [["po_ref", "Purchase order", "TEXT", true], ["supplier", "Supplier", "MASTER_DATA", true, "VND"]]},
      {"phase": "Delivery", "name": "Goods received", "by": "WHS", "ms": true, "f": [["delivery_date", "Received on", "DATE", true], ["delivery_note", "Delivery note", "TEXT", true], ["grn_no", "Goods receipt", "TEXT", true], ["packages", "Packages", "NUMBER", false]]},
      {"phase": "Delivery", "name": "Invoice and payment", "by": "FIN", "f": [["invoice_number", "Supplier invoice", "TEXT", true], ["payment_ref", "Payment reference", "TEXT", true]]}]},
    {"code": "LOU", "name": "Local sale process", "about": "Three simple steps: order, delivery, payment", "steps": [
      {"phase": "Order", "name": "Sales order", "by": "SAL", "f": [["so_ref", "Sales order", "TEXT", true], ["customer", "Customer", "MASTER_DATA", true, "CUS"]]},
      {"phase": "Delivery", "name": "Packing and delivery", "by": "WHS", "ms": true, "f": [["packing_list", "Packing list", "TEXT", true], ["delivery_note", "Delivery note", "TEXT", true], ["delivery_date", "Delivered on", "DATE", true], ["packages", "Packages", "NUMBER", false]]},
      {"phase": "Delivery", "name": "Invoice and payment", "by": "FIN", "f": [["invoice_number", "Sales invoice", "TEXT", true], ["payment_ref", "Payment reference", "TEXT", true]]}]}
  ]$json$;
  p jsonb; s jsonb; tpl uuid; mod uuid; ph uuid; ph_name text; ph_pos int; stp uuid; pos int; v int; prev uuid; node uuid; step_ids uuid[];
begin
  if not exists (select 1 from core.organizations where organization_id = byk) then return; end if; -- an empty database
  if exists (select 1 from public.shipments where template_id = any(old)) then
    raise exception 'A shipment still uses an old process'; end if;
  perform set_config('app.flow_bulk', '1', true);

  -- the old ones
  perform set_config('app.force_delete', 'on', true); -- they are assigned to a department, but nobody has work in them
  update public.step_form_fields f set carry_from_step_id = null, carry_from_field_key = null
    from public.steps st join public.phases h on h.id = st.phase_id
   where f.carry_from_step_id = st.id and h.template_id = any(old);
  delete from public.templates where id = any(old) and tenant_id = byk;
  perform set_config('app.force_delete', '', true);

  -- the simple ones
  for p in select * from jsonb_array_elements(spec) loop
    select id into mod from public.modules where code::text = p ->> 'code';
    insert into public.templates (tenant_id, module_id, name, description, is_default, is_active, flow_version, flow_published_at)
    values (byk, mod, p ->> 'name', p ->> 'about', true, true, 1, now()) returning id into tpl;
    ph_name := null; ph_pos := 0; pos := 0; step_ids := '{}';
    for s in select * from jsonb_array_elements(p -> 'steps') loop
      if ph_name is distinct from s ->> 'phase' then
        ph_name := s ->> 'phase'; ph_pos := ph_pos + 1;
        insert into public.phases (template_id, tenant_id, name, position) values (tpl, byk, ph_name, ph_pos) returning id into ph;
      end if;
      pos := pos + 1;
      insert into public.steps (phase_id, tenant_id, name, position, sla_hours, sender_party, is_milestone)
      values (ph, byk, s ->> 'name', pos, 48, (s ->> 'by')::party_code, coalesce((s ->> 'ms')::boolean, false)) returning id into stp;
      step_ids := step_ids || stp;
      insert into public.step_form_fields (step_id, tenant_id, field_key, label, field_type, is_required, position, master_data_table, options)
      select stp, byk, f ->> 0, f ->> 1, (f ->> 2)::field_type, (f ->> 3)::boolean, o, f ->> 4,
        case when f ->> 4 is null then '[]'::jsonb
             else jsonb_build_object('table', f ->> 4, 'value', (f ->> 4) || '_CODE', 'show', jsonb_build_array((f ->> 4) || '_NAME'), 'fill', '[]'::jsonb) end
      from jsonb_array_elements(s -> 'f') with ordinality x (f, o);
    end loop;
    -- version 0 is what the editor shows, version 1 is what shipments run
    for v in 0..1 loop
      insert into public.workflow_nodes (template_id, tenant_id, kind, config, pos_x, pos_y, version) values (tpl, byk, 'START', '{"trigger": "FORM"}', 0, 0, v) returning id into prev;
      for pos in 1..cardinality(step_ids) + 1 loop
        insert into public.workflow_nodes (template_id, tenant_id, kind, step_id, config, pos_x, pos_y, version)
        values (tpl, byk, case when pos > cardinality(step_ids) then 'END' else 'TASK' end, step_ids[pos], '{}', 0, pos * 130, v) returning id into node;
        insert into public.workflow_edges (template_id, from_node, to_node, version) values (tpl, prev, node, v);
        prev := node;
      end loop;
    end loop;
    insert into public.workflow_publishes (template_id, version) values (tpl, 1);
    update public.templates set flow_dirty = false where id = tpl;
  end loop;
  perform set_config('app.flow_bulk', '', true);
end $do$;

insert into public.name_translations as n (en, ar, tr, fr, es, zh_cn, de, hi, pt, ja, ru, ko, source, kind)
select v.*, 'dictionary', 'name' from (values
('Import process', 'عملية الاستيراد', 'İthalat süreci', 'Processus d''importation', 'Proceso de importación', '进口流程', 'Importprozess', 'आयात प्रक्रिया', 'Processo de importação', '輸入プロセス', 'Процесс импорта', '수입 프로세스'),
('Export process', 'عملية التصدير', 'İhracat süreci', 'Processus d''exportation', 'Proceso de exportación', '出口流程', 'Exportprozess', 'निर्यात प्रक्रिया', 'Processo de exportação', '輸出プロセス', 'Процесс экспорта', '수출 프로세스'),
('Local purchase process', 'عملية الشراء المحلي', 'Yurt içi satın alma süreci', 'Processus d''achat local', 'Proceso de compra local', '本地采购流程', 'Lokaler Einkaufsprozess', 'स्थानीय खरीद प्रक्रिया', 'Processo de compra local', '国内購入プロセス', 'Процесс местной закупки', '국내 구매 프로세스'),
('Local sale process', 'عملية البيع المحلي', 'Yurt içi satış süreci', 'Processus de vente locale', 'Proceso de venta local', '本地销售流程', 'Lokaler Verkaufsprozess', 'स्थानीय बिक्री प्रक्रिया', 'Processo de venda local', '国内販売プロセス', 'Процесс местной продажи', '국내 판매 프로세스'),
('Six simple steps from the purchase order to the closed file', 'ست خطوات بسيطة من أمر الشراء إلى إغلاق الملف', 'Satın alma siparişinden dosyanın kapanmasına kadar altı basit adım', 'Six étapes simples, de la commande d''achat à la clôture du dossier', 'Seis pasos sencillos, de la orden de compra al cierre del expediente', '从采购订单到结案的六个简单步骤', 'Sechs einfache Schritte von der Bestellung bis zur abgeschlossenen Akte', 'खरीद आदेश से फ़ाइल बंद होने तक छह सरल चरण', 'Seis etapas simples, do pedido de compra ao encerramento do processo', '発注書からファイルの完了までの6つの簡単なステップ', 'Шесть простых шагов от заказа на закупку до закрытия дела', '구매 주문부터 파일 종결까지 간단한 6단계'),
('Six simple steps from the sales order to the payment', 'ست خطوات بسيطة من أمر البيع إلى السداد', 'Satış siparişinden ödemeye kadar altı basit adım', 'Six étapes simples, de la commande client au paiement', 'Seis pasos sencillos, del pedido de venta al pago', '从销售订单到付款的六个简单步骤', 'Sechs einfache Schritte vom Kundenauftrag bis zur Zahlung', 'बिक्री आदेश से भुगतान तक छह सरल चरण', 'Seis etapas simples, do pedido de venda ao pagamento', '受注から支払いまでの6つの簡単なステップ', 'Шесть простых шагов от заказа на продажу до оплаты', '판매 주문부터 결제까지 간단한 6단계'),
('Three simple steps: order, goods received, payment', 'ثلاث خطوات بسيطة: الطلب، استلام البضاعة، السداد', 'Üç basit adım: sipariş, mal kabul, ödeme', 'Trois étapes simples : commande, réception des marchandises, paiement', 'Tres pasos sencillos: pedido, recepción de la mercancía, pago', '三个简单步骤：订单、收货、付款', 'Drei einfache Schritte: Bestellung, Wareneingang, Zahlung', 'तीन सरल चरण: आदेश, माल प्राप्ति, भुगतान', 'Três etapas simples: pedido, recebimento da mercadoria, pagamento', '3つの簡単なステップ：注文、入荷、支払い', 'Три простых шага: заказ, приёмка товара, оплата', '간단한 3단계: 주문, 입고, 결제'),
('Three simple steps: order, delivery, payment', 'ثلاث خطوات بسيطة: الطلب، التسليم، السداد', 'Üç basit adım: sipariş, teslimat, ödeme', 'Trois étapes simples : commande, livraison, paiement', 'Tres pasos sencillos: pedido, entrega, pago', '三个简单步骤：订单、交货、付款', 'Drei einfache Schritte: Auftrag, Lieferung, Zahlung', 'तीन सरल चरण: आदेश, डिलीवरी, भुगतान', 'Três etapas simples: pedido, entrega, pagamento', '3つの簡単なステップ：注文、納品、支払い', 'Три простых шага: заказ, доставка, оплата', '간단한 3단계: 주문, 배송, 결제'),
('On the way', 'في الطريق', 'Yolda', 'En transit', 'En camino', '在途', 'Unterwegs', 'रास्ते में', 'A caminho', '輸送中', 'В пути', '운송 중'),
('Import declaration (ICD)', 'بيان الاستيراد الجمركي (ICD)', 'İthalat beyannamesi (ICD)', 'Déclaration d''importation (ICD)', 'Declaración de importación (ICD)', '进口报关单 (ICD)', 'Einfuhranmeldung (ICD)', 'आयात घोषणा (ICD)', 'Declaração de importação (ICD)', '輸入申告 (ICD)', 'Импортная декларация (ICD)', '수입 신고 (ICD)'),
('Release and delivery', 'الإفراج والتسليم', 'Serbest bırakma ve teslimat', 'Mainlevée et livraison', 'Levante y entrega', '放行与交货', 'Freigabe und Lieferung', 'रिहाई और डिलीवरी', 'Liberação e entrega', '許可と納品', 'Выпуск и доставка', '반출 및 배송'),
('Costs and closing', 'التكاليف والإغلاق', 'Maliyetler ve kapanış', 'Coûts et clôture', 'Costes y cierre', '费用与结案', 'Kosten und Abschluss', 'लागत और समापन', 'Custos e encerramento', '費用と完了', 'Затраты и закрытие', '비용 및 종결'),
('Packing list and export invoice', 'قائمة التعبئة وفاتورة التصدير', 'Çeki listesi ve ihracat faturası', 'Liste de colisage et facture d''exportation', 'Lista de empaque y factura de exportación', '装箱单与出口发票', 'Packliste und Exportrechnung', 'पैकिंग सूची और निर्यात चालान', 'Lista de embalagem e fatura de exportação', 'パッキングリストと輸出インボイス', 'Упаковочный лист и экспортный счёт', '포장 명세서 및 수출 송장'),
('Export declaration (ECD)', 'بيان التصدير الجمركي (ECD)', 'İhracat beyannamesi (ECD)', 'Déclaration d''exportation (ECD)', 'Declaración de exportación (ECD)', '出口报关单 (ECD)', 'Ausfuhranmeldung (ECD)', 'निर्यात घोषणा (ECD)', 'Declaração de exportação (ECD)', '輸出申告 (ECD)', 'Экспортная декларация (ECD)', '수출 신고 (ECD)'),
('Loading and departure', 'التحميل والمغادرة', 'Yükleme ve kalkış', 'Chargement et départ', 'Carga y salida', '装货与出发', 'Verladung und Abfahrt', 'लदान और प्रस्थान', 'Carregamento e partida', '積込みと出発', 'Погрузка и отправление', '적재 및 출발'),
('Bill of lading and certificate of origin', 'بوليصة الشحن وشهادة المنشأ', 'Konşimento ve menşe şahadetnamesi', 'Connaissement et certificat d''origine', 'Conocimiento de embarque y certificado de origen', '提单与原产地证书', 'Konnossement und Ursprungszeugnis', 'लदान बिल और उत्पत्ति प्रमाणपत्र', 'Conhecimento de embarque e certificado de origem', '船荷証券と原産地証明書', 'Коносамент и сертификат происхождения', '선하증권 및 원산지 증명서'),
('Delivery and payment', 'التسليم والسداد', 'Teslimat ve ödeme', 'Livraison et paiement', 'Entrega y pago', '交货与付款', 'Lieferung und Zahlung', 'डिलीवरी और भुगतान', 'Entrega e pagamento', '納品と支払い', 'Доставка и оплата', '배송 및 결제'),
('Invoice and payment', 'الفاتورة والسداد', 'Fatura ve ödeme', 'Facture et paiement', 'Factura y pago', '发票与付款', 'Rechnung und Zahlung', 'चालान और भुगतान', 'Fatura e pagamento', '請求書と支払い', 'Счёт и оплата', '송장 및 결제'),
('Packing and delivery', 'التعبئة والتسليم', 'Paketleme ve teslimat', 'Emballage et livraison', 'Embalaje y entrega', '包装与交货', 'Verpackung und Lieferung', 'पैकिंग और डिलीवरी', 'Embalagem e entrega', '梱包と納品', 'Упаковка и доставка', '포장 및 배송'),
('Country of destination', 'بلد المقصد', 'Varış ülkesi', 'Pays de destination', 'País de destino', '目的国', 'Bestimmungsland', 'गंतव्य देश', 'País de destino', '仕向国', 'Страна назначения', '도착 국가'),
('Customs duty (EGP)', 'الرسوم الجمركية (ج.م)', 'Gümrük vergisi (EGP)', 'Droits de douane (EGP)', 'Derechos de aduana (EGP)', '关税 (EGP)', 'Zoll (EGP)', 'सीमा शुल्क (EGP)', 'Direitos aduaneiros (EGP)', '関税 (EGP)', 'Таможенная пошлина (EGP)', '관세 (EGP)'),
('Total logistics cost (EGP)', 'إجمالي تكلفة اللوجستيات (ج.م)', 'Toplam lojistik maliyeti (EGP)', 'Coût logistique total (EGP)', 'Coste logístico total (EGP)', '物流总成本 (EGP)', 'Logistikkosten gesamt (EGP)', 'कुल लॉजिस्टिक्स लागत (EGP)', 'Custo logístico total (EGP)', '物流費合計 (EGP)', 'Общие логистические затраты (EGP)', '총 물류비 (EGP)'),
('Goods ready on', 'البضاعة جاهزة في', 'Malların hazır olduğu tarih', 'Marchandises prêtes le', 'Mercancía lista el', '备货完成日期', 'Ware bereit am', 'माल तैयार होने की तिथि', 'Mercadoria pronta em', '貨物準備完了日', 'Товар готов', '화물 준비일'),
('Delivered on', 'تم التسليم في', 'Teslim tarihi', 'Livré le', 'Entregado el', '交货日期', 'Geliefert am', 'डिलीवरी की तिथि', 'Entregue em', '納品日', 'Доставлено', '배송일'),
('Received on', 'تم الاستلام في', 'Teslim alma tarihi', 'Reçu le', 'Recibido el', '收货日期', 'Erhalten am', 'प्राप्ति की तिथि', 'Recebido em', '受領日', 'Получено', '수령일'),
('Required on', 'مطلوب في', 'İstenen tarih', 'Requis le', 'Requerido el', '需求日期', 'Benötigt am', 'आवश्यक तिथि', 'Necessário em', '希望納期', 'Требуется к', '요청일'),
('Departure', 'المغادرة', 'Kalkış', 'Départ', 'Salida', '出发', 'Abfahrt', 'प्रस्थान', 'Partida', '出発', 'Отправление', '출발'),
('Vessel or truck', 'السفينة أو الشاحنة', 'Gemi veya kamyon', 'Navire ou camion', 'Buque o camión', '船舶或卡车', 'Schiff oder LKW', 'जहाज़ या ट्रक', 'Navio ou caminhão', '船舶またはトラック', 'Судно или грузовик', '선박 또는 트럭'),
('Payment reference', 'مرجع السداد', 'Ödeme referansı', 'Référence de paiement', 'Referencia de pago', '付款参考号', 'Zahlungsreferenz', 'भुगतान संदर्भ', 'Referência do pagamento', '支払い参照番号', 'Номер платежа', '결제 참조번호'),
('Export invoice', 'فاتورة التصدير', 'İhracat faturası', 'Facture d''exportation', 'Factura de exportación', '出口发票', 'Exportrechnung', 'निर्यात चालान', 'Fatura de exportação', '輸出インボイス', 'Экспортный счёт', '수출 송장'),
('Sales invoice', 'فاتورة المبيعات', 'Satış faturası', 'Facture de vente', 'Factura de venta', '销售发票', 'Verkaufsrechnung', 'बिक्री चालान', 'Fatura de venda', '売上請求書', 'Счёт на продажу', '판매 송장')
) as v (en, ar, tr, fr, es, zh_cn, de, hi, pt, ja, ru, ko)
where not exists (select 1 from public.name_translations o where lower(o.en) = lower(v.en))
on conflict (en) do nothing;

select public.fn_app_change_note('Processes', 'The recommended processes of ByKonsol are now simple. Import: purchase order, shipping documents, on the way, import declaration, release and delivery, costs and closing. Export: sales order, packing list and export invoice, export declaration, loading and departure, bill of lading and certificate of origin, delivery and payment. Local purchase and local sale have three steps each: order, goods, payment. The older, longer processes are deleted. New shipments of every organization without its own process use the simple ones. The page is Processes (/templates).');
