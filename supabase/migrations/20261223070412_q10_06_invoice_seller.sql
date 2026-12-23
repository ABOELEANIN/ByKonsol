-- A commercial invoice names the other side: the seller of a purchase invoice, the buyer of a sales invoice.
-- With it the same number cannot be saved twice for one organization (owner's decision, 23 December 2026).
set local lock_timeout = '3s';

-- The name of an organization in the list of one's own organization; null when it is not in that list, or the list is not the person's own.
create or replace function ops.fn_invoice_org_name(p_tenant uuid, p_org text)
 returns text
 language sql
 stable security definer
 set search_path to ''
as $function$
  select coalesce(cp.display_name, o.trade_name_en, o.legal_name_en, o.legal_name_ar, cp.partner_uid)
    from core.organization_partners cp left join core.organizations o on o.org_uid = cp.partner_uid
   where p_org is not null and cp.partner_uid = p_org and cp.company_uid = core.tenant_org(p_tenant)
     and core.is_my_company(core.tenant_org(p_tenant))
   limit 1
$function$;
revoke all on function ops.fn_invoice_org_name(uuid, text) from public, anon;
grant execute on function ops.fn_invoice_org_name(uuid, text) to authenticated, service_role;

create unique index if not exists ux_commercial_invoice_number on ops.commercial_invoice
  (tenant_id, direction, (case direction when 'SALE' then buyer_org_uid else seller_org_uid end), upper(btrim(invoice_no)));

CREATE OR REPLACE FUNCTION public.fn_invoice_save(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v_t uuid := public.current_tenant_id(); v_id uuid := nullif(p->>'id','')::uuid; l jsonb; i int := 0; v_co text; v_other text;
        v_dir text := case upper(coalesce(p->>'direction','PURCHASE')) when 'SALE' then 'SALE' else 'PURCHASE' end;
begin
  if coalesce(trim(p->>'invoice_no'),'') = '' then raise exception 'Enter the invoice number'; end if;
  if v_id is not null then
    select tenant_id into v_t from ops.commercial_invoice where id = v_id;
    if not found then raise exception 'Invoice not found'; end if;
  end if;
  v_other := nullif(trim(p->>case v_dir when 'SALE' then 'buyer_org_uid' else 'seller_org_uid' end), '');
  if v_other is null then
    if v_dir = 'SALE' then raise exception 'Choose the buyer'; else raise exception 'Choose the seller'; end if;
  end if;
  if ops.fn_invoice_org_name(v_t, v_other) is null then raise exception 'Choose an organization from your list'; end if;
  select org_uid into v_co from core.org_tenant_link where tenant_id = v_t limit 1;
  begin
  if v_id is null then
    insert into ops.commercial_invoice(tenant_id, direction, invoice_no) values (v_t, v_dir, trim(p->>'invoice_no')) returning id into v_id;
  end if;
  update ops.commercial_invoice set direction = v_dir, invoice_no = trim(p->>'invoice_no'),
    invoice_date = nullif(p->>'invoice_date','')::date,
    seller_org_uid = nullif(p->>'seller_org_uid',''), buyer_org_uid = nullif(p->>'buyer_org_uid',''),
    currency = nullif(upper(p->>'currency'),''), incoterm = nullif(upper(p->>'incoterm'),''),
    purchase_order_id = nullif(p->>'purchase_order_id','')::uuid, sales_order_id = nullif(p->>'sales_order_id','')::uuid,
    shipment_id = nullif(p->>'shipment_id','')::uuid, remark = nullif(p->>'remark',''), updated_at = now()
  where id = v_id;
  if not found then raise exception 'Invoice not found'; end if;
  exception when unique_violation then raise exception 'You already have an invoice with this number for this organization';
  end;
  if p ? 'lines' then
    if exists (select 1 from ops.commercial_invoice_line x join cst.declaration_line_invoice k on k.invoice_line_id = x.id
               where x.invoice_id = v_id
                 and x.id not in (select (e->>'id')::uuid from jsonb_array_elements(p->'lines') e where coalesce(e->>'id','') <> '')) then
      raise exception 'A removed line is linked to a customs declaration. Unlink it in the declaration first.';
    end if;
    delete from ops.commercial_invoice_line x where x.invoice_id = v_id
      and x.id not in (select (e->>'id')::uuid from jsonb_array_elements(p->'lines') e where coalesce(e->>'id','') <> '');
    for l in select * from jsonb_array_elements(p->'lines') loop
      i := i + 1;
      if coalesce(nullif(l->>'quantity','')::numeric, 0) <= 0 then raise exception 'Line %: enter the quantity', i; end if;
      if coalesce(l->>'id','') <> '' then
        update ops.commercial_invoice_line set line_no = -i where id = (l->>'id')::uuid and invoice_id = v_id;
      end if;
    end loop;
    i := 0;
    for l in select * from jsonb_array_elements(p->'lines') loop
      i := i + 1;
      if coalesce(l->>'id','') <> '' then
        update ops.commercial_invoice_line set line_no = i,
          purchase_order_line_id = nullif(l->>'purchase_order_line_id','')::uuid, sales_order_line_id = nullif(l->>'sales_order_line_id','')::uuid,
          company_uid = case when nullif(l->>'item_code','') is null then null else v_co end, item_code = nullif(l->>'item_code',''),
          description = nullif(l->>'description',''), hs_code = nullif(l->>'hs_code',''), origin_country = nullif(upper(l->>'origin_country'),''),
          quantity = (l->>'quantity')::numeric, uom = nullif(upper(l->>'uom'),''), unit_price = nullif(l->>'unit_price','')::numeric,
          line_value = coalesce(nullif(l->>'line_value','')::numeric, nullif(l->>'unit_price','')::numeric * (l->>'quantity')::numeric),
          net_kg = nullif(l->>'net_kg','')::numeric, gross_kg = nullif(l->>'gross_kg','')::numeric
        where id = (l->>'id')::uuid and invoice_id = v_id;
      else
        insert into ops.commercial_invoice_line(invoice_id, tenant_id, line_no, purchase_order_line_id, sales_order_line_id, company_uid, item_code,
          description, hs_code, origin_country, quantity, uom, unit_price, line_value, net_kg, gross_kg)
        values (v_id, v_t, i, nullif(l->>'purchase_order_line_id','')::uuid, nullif(l->>'sales_order_line_id','')::uuid,
          case when nullif(l->>'item_code','') is null then null else v_co end, nullif(l->>'item_code',''),
          nullif(l->>'description',''), nullif(l->>'hs_code',''), nullif(upper(l->>'origin_country'),''),
          (l->>'quantity')::numeric, nullif(upper(l->>'uom'),''), nullif(l->>'unit_price','')::numeric,
          coalesce(nullif(l->>'line_value','')::numeric, nullif(l->>'unit_price','')::numeric * (l->>'quantity')::numeric),
          nullif(l->>'net_kg','')::numeric, nullif(l->>'gross_kg','')::numeric);
      end if;
    end loop;
  end if;
  return public.fn_invoice_get(v_id);
end $function$;

CREATE OR REPLACE FUNCTION public.fn_invoice_get(p_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select to_jsonb(i) || jsonb_build_object('other_name', ops.fn_invoice_org_name(i.tenant_id, case i.direction when 'SALE' then i.buyer_org_uid else i.seller_org_uid end),
    'lines', coalesce((select jsonb_agg(to_jsonb(l) order by l.line_no)
    from ops.commercial_invoice_line l where l.invoice_id = i.id), '[]'::jsonb))
  from ops.commercial_invoice i where i.id = p_id;
$function$;

CREATE OR REPLACE FUNCTION public.fn_cst_home()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare v_t uuid := public.current_tenant_id(); v_on boolean;
begin
  v_on := public.fn_module_on(v_t, 'CST');
  if not v_on then return jsonb_build_object('on', false); end if;
  return jsonb_build_object('on', true,
    'acid', coalesce((select jsonb_agg(to_jsonb(a) || jsonb_build_object('shipment_ref', s.reference) order by a.created_at desc)
                        from cst.acid a left join public.shipments s on s.id = a.shipment_id where a.tenant_id = v_t), '[]'::jsonb),
    'declarations', coalesce((select jsonb_agg(to_jsonb(d) order by d.lodged_at desc nulls first, d.id)
                        from cst.v_declaration_list d where d.tenant_id = v_t), '[]'::jsonb),
    'invoices', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'direction', i.direction, 'invoice_no', i.invoice_no,
                          'invoice_date', i.invoice_date, 'currency', i.currency, 'seller_org_uid', i.seller_org_uid,
                          'buyer_org_uid', i.buyer_org_uid,
                          'other_name', ops.fn_invoice_org_name(i.tenant_id, case i.direction when 'SALE' then i.buyer_org_uid else i.seller_org_uid end),
                          'shipment_id', i.shipment_id,
                          'lines', (select count(*) from ops.commercial_invoice_line l where l.invoice_id = i.id),
                          'value', (select coalesce(sum(l.line_value),0) from ops.commercial_invoice_line l where l.invoice_id = i.id))
                        order by i.invoice_date desc nulls last, i.created_at desc)
                        from ops.commercial_invoice i where i.tenant_id = v_t), '[]'::jsonb),
    'invoice_lines', coalesce((select jsonb_agg(to_jsonb(v) order by v.invoice_date desc nulls last, v.invoice_no, v.line_no)
                        from ops.v_invoice_line_pick v where v.tenant_id = v_t), '[]'::jsonb),
    'shipments', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'reference', s.reference) order by s.created_at desc)
                        from (select * from public.shipments where tenant_id = v_t order by created_at desc limit 500) s), '[]'::jsonb));
end $function$;

-- ar, tr, fr, es and zh-CN are in the app itself (src/infra/i18n/dict)
insert into public.name_translations (en, kind, source, de, hi, pt, ja, ru, ko)
select v.en, 'dict', 'q10invoice', v.de, v.hi, v.pt, v.ja, v.ru, v.ko from (values
  ('Choose the seller', 'Wählen Sie den Verkäufer', 'विक्रेता चुनें', 'Escolha o vendedor', '売主を選択してください', 'Выберите продавца', '판매자를 선택하세요'),
  ('Choose the buyer', 'Wählen Sie den Käufer', 'खरीदार चुनें', 'Escolha o comprador', '買主を選択してください', 'Выберите покупателя', '구매자를 선택하세요'),
  ('Choose an organization from your list', 'Wählen Sie eine Organisation aus Ihrer Liste', 'अपनी सूची से कोई संगठन चुनें', 'Escolha uma organização da sua lista', '一覧から組織を選択してください', 'Выберите организацию из своего списка', '목록에서 조직을 선택하세요'),
  ('You already have an invoice with this number for this organization', 'Für diese Organisation gibt es bereits eine Rechnung mit dieser Nummer', 'इस संगठन के लिए इस नंबर का चालान पहले से मौजूद है', 'Já tem uma fatura com este número para esta organização', 'この組織には同じ番号の請求書が既にあります', 'У вас уже есть счёт с этим номером для этой организации', '이 조직에 대해 같은 번호의 송장이 이미 있습니다'),
  ('SELLER', 'VERKÄUFER', 'विक्रेता', 'VENDEDOR', '売主', 'ПРОДАВЕЦ', '판매자'),
  ('BUYER', 'KÄUFER', 'खरीदार', 'COMPRADOR', '買主', 'ПОКУПАТЕЛЬ', '구매자'),
  ('SELLER / BUYER', 'VERKÄUFER / KÄUFER', 'विक्रेता / खरीदार', 'VENDEDOR / COMPRADOR', '売主 / 買主', 'ПРОДАВЕЦ / ПОКУПАТЕЛЬ', '판매자 / 구매자'),
  ('Type 2 letters of the name', '2 Buchstaben des Namens eingeben', 'नाम के 2 अक्षर लिखें', 'Escreva 2 letras do nome', '名前を2文字入力', 'Введите 2 буквы названия', '이름 두 글자를 입력하세요')
) v (en, de, hi, pt, ja, ru, ko)
on conflict do nothing;
