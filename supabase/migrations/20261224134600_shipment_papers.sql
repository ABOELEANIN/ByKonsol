-- What the papers of one shipment say: commercial invoice, packing list, transport document, certificates of origin and customs
-- declarations. It reads with the rights of the person: row level security decides, as on every other page of the shipment.
create function public.fn_shipment_papers(p_shipment uuid) returns jsonb language sql stable set search_path to '' as $$
  with s as (select * from public.shipments where id = p_shipment),
  i as ( -- the screen leaves our own side of an invoice empty
    select v.*, coalesce(ops.fn_invoice_org_name(v.tenant_id, v.seller_org_uid), a.legal_name_en, v.seller_org_uid) as seller, m.no as seller_tax,
      coalesce(ops.fn_invoice_org_name(v.tenant_id, v.buyer_org_uid), b.legal_name_en, v.buyer_org_uid) as buyer, n.no as buyer_tax
    from ops.commercial_invoice v join s on s.id = v.shipment_id left join core.organizations w on w.organization_id = v.tenant_id
    left join core.organizations a on a.org_uid = coalesce(v.seller_org_uid, case v.direction when 'SALE' then w.org_uid end)
    left join core.organizations b on b.org_uid = coalesce(v.buyer_org_uid, case v.direction when 'PURCHASE' then w.org_uid end)
    -- a tax number that does not fit the form of its country stands in core.org_identifiers; X and 8 digits is only our own number
    left join lateral (select coalesce((select min(t.id_value) from core.org_identifiers t where t.org_uid = a.org_uid and t.id_scheme = 'TAX'), case when a.tax_id !~ '^X[0-9]{8}$' then a.tax_id end) as no) m on true
    left join lateral (select coalesce((select min(t.id_value) from core.org_identifiers t where t.org_uid = b.org_uid and t.id_scheme = 'TAX'), case when b.tax_id !~ '^X[0-9]{8}$' then b.tax_id end) as no) n on true)
  select jsonb_build_object('organization_id', s.tenant_id, 'reference', s.reference, 'incoterm', s.incoterm, 'from', s.port_of_loading, 'to', s.port_of_discharge, 'originals', s.bl_originals,
    'mode', l.mode, 'vessel', l.vessel_or_flight, 'voyage', l.voyage, 'carrier', coalesce(l.carrier_name, k.ref_value), 'transport_no', r.ref_value,
    'departure', (select coalesce(m.actual_at, m.planned_at) from ops.milestone m where m.shipment_id = s.id and m.event_code = 'DEPARTURE'),
    'cargo', (select jsonb_build_object('packages', c.packages, 'net_kg', c.net_kg, 'gross_kg', c.gross_kg, 'volume_m3', c.volume_m3) from ops.shipment_cargo c where c.shipment_id = s.id),
    'units', coalesce((select jsonb_agg(jsonb_build_object('container_no', u.container_no, 'size', u.size_type, 'seal_no', u.seal_no, 'gross_kg', u.gross_kg) order by u.container_no)
      from ops.consignment_unit u where u.shipment_id = s.id), '[]'),
    'invoices', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'direction', i.direction, 'invoice_no', i.invoice_no, 'invoice_date', i.invoice_date, 'currency', i.currency, 'incoterm', i.incoterm,
        'seller', i.seller, 'seller_tax', i.seller_tax, 'buyer', i.buyer, 'buyer_tax', i.buyer_tax,
        'lines', coalesce((select jsonb_agg(jsonb_build_object('line_no', x.line_no, 'item_code', x.item_code, 'description', x.description, 'hs_code', x.hs_code, 'origin_country', x.origin_country,
            'quantity', x.quantity, 'uom', x.uom, 'unit_price', x.unit_price, 'value', x.line_value, 'net_kg', x.net_kg, 'gross_kg', x.gross_kg) order by x.line_no)
          from ops.commercial_invoice_line x where x.invoice_id = i.id), '[]')) order by i.invoice_date, i.invoice_no) from i), '[]'),
    'proofs', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'kind', p.kind, 'proof_no', p.proof_no, 'agreement', coalesce(g.name_en, p.scheme_code), 'origin_country', p.origin_country, 'authority', p.authority,
        'exporter', p.exporter, 'manufacturer', p.manufacturer, 'importer', p.importer, 'invoice_ref', p.invoice_ref, 'issued_on', p.issued_on, 'valid_until', p.valid_until, 'status', p.status,
        'lines', coalesce((select jsonb_agg(jsonb_build_object('item_code', x.item_code, 'description', (select h.description from goods_services.goods_services h where h.organization_uid = o.org_uid and h.item_code = x.item_code),
            'quantity', x.quantity, 'uom', x.uom, 'lot_no', x.lot_no) order by x.id) from cst.origin_proof_line x where x.proof_id = p.id), '[]')) order by p.issued_on, p.proof_no)
      from cst.origin_proof p left join goods_services.origin_scheme g on g.scheme_code = p.scheme_code
      where p.tenant_id = s.tenant_id and p.status in ('DRAFT', 'CONFIRMED') and (p.shipment_ref = s.reference or p.invoice_ref in (select i.invoice_no from i))), '[]'),
    'declarations', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'direction', d.direction, 'declaration_no', d.declaration_no, 'regime', d.regime, 'status', d.status, 'customs_office', d.customs_office,
        'currency', d.currency, 'tax_currency', d.tax_currency, 'lodged_at', d.lodged_at, 'released_at', d.released_at,
        'lines', coalesce((select jsonb_agg(jsonb_build_object('line_no', x.line_no, 'item_code', x.item_code, 'description', x.description, 'hs_code', x.hs_code, 'origin_country', x.origin_country, 'quantity', x.quantity, 'uom', x.uom,
            'gross_kg', x.gross_kg, 'net_kg', x.net_kg, 'value', x.customs_value) order by x.line_no) from cst.declaration_line x where x.declaration_id = d.id), '[]'),
        'taxes', coalesce((select jsonb_agg(q) from (select t.tax_type, sum(coalesce(t.paid_amount, t.amount)) as amount from cst.declaration_line x join cst.declaration_tax t on t.line_id = x.id
          where x.declaration_id = d.id group by t.tax_type order by t.tax_type) q), '[]')) order by d.lodged_at nulls last, d.declaration_no)
      from cst.declaration d where d.shipment_id = s.id and d.status <> 'CANCELLED'), '[]'))
  from s left join core.organizations o on o.organization_id = s.tenant_id left join ops.leg l on l.shipment_id = s.id and l.seq = 1
  left join ops.shipment_reference r on r.shipment_id = s.id and r.ref_type = 'BL' left join ops.shipment_reference k on k.shipment_id = s.id and k.ref_type = 'CARRIER'
$$;
revoke all on function public.fn_shipment_papers(uuid) from public, anon;
grant execute on function public.fn_shipment_papers(uuid) to authenticated, service_role;
