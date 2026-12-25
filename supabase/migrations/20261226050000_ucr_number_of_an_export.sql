-- The UCR number of an export from Egypt, like the ACID number of an import (owner, 26 Dec 2026).
-- Nafeza gives the exporter one number of 19 digits for each export shipment; the carrier asks for it with the booking
-- (Maersk, 13 July 2026: https://www.maersk.com/news/articles/2026/07/13/egypt-ucr-nafeza-export-requirements-july).

-- 1. What is filled in on a step of a process becomes the UCR reference of the shipment, under the names people use for it
insert into ops.field_dictionary (std_field, target, detail, description) values ('ucr', 'reference', 'UCR', 'Egypt UCR number (Nafeza)') on conflict (std_field) do nothing;
insert into ops.field_alias (alias, std_field) select a, 'ucr' from unnest(array['ucr', 'ucr_no', 'ucr_number', 'ucrd']) a on conflict (alias) do nothing;

-- 2. The Export process asks for it with the export invoice, before the booking. The step stays the same, so running shipments show it too.
do $$
declare v_step uuid; v_owner uuid;
begin
  select s.id, s.tenant_id into v_step, v_owner from public.steps s join public.phases p on p.id = s.phase_id join public.templates t on t.id = p.template_id
    where t.is_default and t.name = 'Export process' and s.name = 'Packing list and export invoice' order by s.created_at desc limit 1;
  if v_step is null or exists (select 1 from public.step_form_fields f where f.step_id = v_step and f.field_key = 'ucr') then return; end if; -- an empty database
  update public.step_form_fields set position = position + 1 where step_id = v_step and position > 2;
  insert into public.step_form_fields (step_id, tenant_id, field_key, label, field_type, is_required, position, options) values (v_step, v_owner, 'ucr', 'UCR number', 'TEXT', false, 3, '[]');
end $$;

-- 3. The document type beside ACID
insert into md.doc (tenant_id, row_key, doc_code, doc_name, issued_by, fou, applies_to_mot, remark, doc_list, doc_name_ar, doc_name_tr, doc_name_fr, doc_name_es, doc_name_zh, doc_name_de, doc_name_hi, doc_name_pt,
    doc_name_ja, doc_name_ru, doc_name_ko)
  select a.tenant_id, 'UCR', 'UCR', 'UCR / Unique Consignment Reference', 'Exporter / Nafeza', 'Y', a.applies_to_mot, 'Egypt number of an export shipment, 19 digits', a.doc_list, 'UCR / المرجع الفريد للشحنة',
    'UCR / Benzersiz Sevkiyat Referansı', 'UCR / Référence unique de l''envoi', 'UCR / Referencia única del envío', 'UCR / 货物唯一编号', 'UCR / Eindeutige Sendungsreferenz', 'UCR / अद्वितीय खेप संदर्भ',
    'UCR / Referência única da remessa', 'UCR / 貨物固有参照番号', 'UCR / Уникальный номер партии', 'UCR / 고유 화물 참조번호'
  from md.doc a where a.row_key = 'ACID' and not exists (select 1 from md.doc u where u.tenant_id = a.tenant_id and u.row_key = 'UCR');

-- 4. One place that tells the customs number of a shipment: from its declarations, else from what was filled in on its steps
create function ops.fn_customs_ref(p_shipment uuid, p_type text) returns text
language sql stable set search_path to ''
as $function$
  select coalesce(
    (select string_agg(distinct x.no, ', ' order by x.no) from (
      select case p_type when 'UCR' then d.ucr_no when 'ACID' then (select a.acid_no from cst.acid a where a.id = d.acid_id) end as no
      from cst.declaration d where d.shipment_id = p_shipment and d.status <> 'CANCELLED') x),
    (select r.ref_value from ops.shipment_reference r where r.shipment_id = p_shipment and r.ref_type = p_type))
$function$;
revoke all on function ops.fn_customs_ref(uuid, text) from public, anon, authenticated;
grant execute on function ops.fn_customs_ref(uuid, text) to authenticated, service_role;
comment on function ops.fn_customs_ref(uuid, text) is 'The ACID number (import) or the UCR number (export) of a shipment: of its declarations, else of its steps. Several numbers are told with commas.';

-- 5. A declaration takes 19 digits only, and takes the number of its shipment when none is given; the papers and My MAP tell it
CREATE OR REPLACE FUNCTION public.fn_cst_declaration_save(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v_t uuid := public.current_tenant_id(); v_id uuid := nullif(p->>'id','')::uuid; l jsonb; k jsonb; i int := 0; v_co text;
        v_dir text := case upper(coalesce(p->>'decl_type', p->>'direction', 'ICD')) when 'ECD' then 'EXPORT' when 'EXPORT' then 'EXPORT' else 'IMPORT' end;
        v_acid uuid := nullif(p->>'acid_id','')::uuid; v_acid_no text := regexp_replace(coalesce(p->>'acid_no',''), '\s', '', 'g');
        v_line uuid; v_ucr text := nullif(regexp_replace(coalesce(p->>'ucr_no',''), '\s', '', 'g'), '');
begin
  perform public.fn_need_module('CST');
  if not public.fn_module_on(v_t, 'CST') then
    raise exception 'Customs is switched off for this organization. The Logistics Manager can switch it on in Settings.';
  end if;
  select org_uid into v_co from core.org_tenant_link where tenant_id = v_t limit 1;
  if v_dir = 'IMPORT' and v_acid is null and v_acid_no <> '' then
    if v_acid_no !~ '^[0-9]{19}$' then raise exception 'The ACID number has 19 digits'; end if;
    select id into v_acid from cst.acid where tenant_id = v_t and acid_no = v_acid_no;
    if v_acid is null then
      insert into cst.acid(tenant_id, shipment_id, acid_no, status) values (v_t, nullif(p->>'shipment_id','')::uuid, v_acid_no, 'APPROVED')
      returning id into v_acid;
    end if;
  end if;
  if v_dir = 'EXPORT' then
    v_acid := null;
    if v_ucr !~ '^[0-9]{19}$' then raise exception 'The UCR number has 19 digits'; end if;
    -- the number was already filled in on a step of the shipment
    if v_ucr is null then
      select r.ref_value into v_ucr from ops.shipment_reference r
        where r.shipment_id = nullif(p->>'shipment_id','')::uuid and r.tenant_id = v_t and r.ref_type = 'UCR' and r.ref_value ~ '^[0-9]{19}$';
    end if;
  else v_ucr := null; end if;
  if coalesce(nullif(p->>'status',''),'DRAFT') not in ('DRAFT','CANCELLED') then
    if v_dir = 'IMPORT' and v_acid is null then raise exception 'Enter the ACID number before the ICD moves on from DRAFT'; end if;
    if v_dir = 'EXPORT' and v_ucr is null then raise exception 'Enter the UCR number before the ECD moves on from DRAFT'; end if;
  end if;
  if v_id is null then
    insert into cst.declaration(tenant_id, direction) values (v_t, v_dir) returning id into v_id;
  end if;
  -- places that the caller does not name stay as they are: an older upload does not empty them
  if p ? 'original_ids' then
    perform cst.fn_originals_set(v_id, array(select (e #>> '{}')::uuid from jsonb_array_elements(coalesce(nullif(p -> 'original_ids', 'null'::jsonb), '[]'::jsonb)) e));
  end if;
  perform set_config('cst.place_reason', coalesce(p ->> 'place_reason', ''), true);
  update cst.declaration set
    shipment_id = nullif(p->>'shipment_id','')::uuid, acid_id = v_acid, ucr_no = v_ucr,
    direction = v_dir, regime = coalesce(nullif(p->>'regime',''), case v_dir when 'EXPORT' then 'EXPORT' else 'HOME_USE' end),
    declaration_no = nullif(trim(p->>'declaration_no'),''), customs_office = nullif(upper(p->>'customs_office'),''),
    loading_place = case when p ? 'loading_place' then nullif(upper(trim(p->>'loading_place')),'') else loading_place end,
    discharge_place = case when p ? 'discharge_place' then nullif(upper(trim(p->>'discharge_place')),'') else discharge_place end,
    filing_confirmed_at = case when p->>'filing_confirmed' = 'true' then case when customs_office is not distinct from nullif(upper(p->>'customs_office'),'') then coalesce(filing_confirmed_at, now()) else now() end
      when p ? 'filing_confirmed' then null else filing_confirmed_at end,
    filing_confirmed_by = case when p->>'filing_confirmed' = 'true' then auth.uid() when p ? 'filing_confirmed' then null else filing_confirmed_by end,
    currency = coalesce(nullif(upper(p->>'currency'),''),'USD'), fx_rate = nullif(p->>'fx_rate','')::numeric,
    channel = nullif(p->>'channel',''), status = coalesce(nullif(p->>'status',''),'DRAFT'),
    lodged_at = nullif(p->>'lodged_at','')::timestamptz, released_at = nullif(p->>'released_at','')::timestamptz,
    remark = nullif(p->>'remark','')
  where id = v_id;
  if not found then raise exception 'Declaration not found'; end if;
  perform set_config('cst.place_reason', '', true);
  if p ? 'lines' then
    -- a line keeps its id: customs custody, exports, paid duty and claims point to it
    begin
      delete from cst.declaration_line x where x.declaration_id = v_id
        and x.id not in (select (e->>'id')::uuid from jsonb_array_elements(p->'lines') e where coalesce(e->>'id','') <> '');
    exception when foreign_key_violation then
      raise exception 'A removed line is already in customs custody, in an export or in a claim. It has to stay in the declaration.';
    end;
    update cst.declaration_line x set line_no = -o.n
      from (select (e->>'id')::uuid as id, n from jsonb_array_elements(p->'lines') with ordinality q(e, n) where coalesce(e->>'id','') <> '') o
      where x.id = o.id and x.declaration_id = v_id and x.line_no <> o.n;
    for l in select * from jsonb_array_elements(p->'lines') loop
      i := i + 1;
      if coalesce(l->>'hs_code','') = '' then raise exception 'Line %: choose the HS code', i; end if;
      v_line := null;
      if coalesce(l->>'id','') <> '' then
        if exists (select 1 from cst.declaration_line x join goods_services.lot z on z.declaration_line_id = x.id
                   where x.id = (l->>'id')::uuid and x.declaration_id = v_id
                     and (x.item_code is distinct from nullif(l->>'item_code','') or x.quantity is distinct from round(nullif(l->>'quantity','')::numeric, 4)
                       or x.uom is distinct from nullif(upper(l->>'uom'),''))) then
          raise exception 'Line %: these goods are already in customs custody. Their code, quantity and unit cannot be changed.', i;
        end if;
        update cst.declaration_line set line_no = i, organization_uid = case when nullif(l->>'item_code','') is null then null else v_co end,
          item_code = nullif(l->>'item_code',''), description = nullif(l->>'description',''), hs_code = l->>'hs_code',
          origin_country = nullif(upper(l->>'origin_country'),''), quantity = nullif(l->>'quantity','')::numeric, uom = nullif(upper(l->>'uom'),''),
          gross_kg = nullif(l->>'gross_kg','')::numeric, net_kg = nullif(l->>'net_kg','')::numeric,
          customs_value = coalesce(nullif(l->>'customs_value','')::numeric, 0), preference = coalesce(nullif(l->>'preference',''),'NONE'),
          preference_ref = nullif(l->>'preference_ref','')
        where id = (l->>'id')::uuid and declaration_id = v_id returning id into v_line;
        delete from cst.declaration_line_invoice where declaration_line_id = v_line;
      end if;
      if v_line is null then
        insert into cst.declaration_line(declaration_id, tenant_id, line_no, organization_uid, item_code, description, hs_code, origin_country,
          quantity, uom, gross_kg, net_kg, customs_value, preference, preference_ref)
        values (v_id, v_t, i, case when nullif(l->>'item_code','') is null then null else v_co end, nullif(l->>'item_code',''),
          nullif(l->>'description',''), l->>'hs_code', nullif(upper(l->>'origin_country'),''),
          nullif(l->>'quantity','')::numeric, nullif(upper(l->>'uom'),''), nullif(l->>'gross_kg','')::numeric, nullif(l->>'net_kg','')::numeric,
          coalesce(nullif(l->>'customs_value','')::numeric, 0), coalesce(nullif(l->>'preference',''),'NONE'), nullif(l->>'preference_ref',''))
        returning id into v_line;
      end if;
      for k in select * from jsonb_array_elements(coalesce(l->'invoice_links','[]'::jsonb)) loop
        if not exists (select 1 from ops.v_invoice_line_pick v where v.id = (k->>'invoice_line_id')::uuid and v.tenant_id = v_t
                       and v.direction = case v_dir when 'EXPORT' then 'SALE' else 'PURCHASE' end) then
          raise exception 'Line %: an % links only to % invoice lines', i, case v_dir when 'EXPORT' then 'ECD' else 'ICD' end,
            case v_dir when 'EXPORT' then 'sales' else 'purchase' end;
        end if;
        insert into cst.declaration_line_invoice(declaration_line_id, invoice_line_id, tenant_id, quantity, value)
        values (v_line, (k->>'invoice_line_id')::uuid, v_t, nullif(k->>'quantity','')::numeric, nullif(k->>'value','')::numeric)
        on conflict do nothing;
      end loop;
    end loop;
  end if;
  perform cst.fn_estimate_taxes(v_id, coalesce(nullif(p->>'vat_pct','')::numeric, 14));
  return public.fn_cst_declaration_get(v_id);
end $function$;

CREATE OR REPLACE FUNCTION public.fn_shipment_papers(p_shipment uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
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
    'mode', l.mode, 'load', l.load_type, 'vessel', l.vessel_or_flight, 'voyage', l.voyage, 'carrier', coalesce(l.carrier_name, k.ref_value), 'transport_no', r.ref_value,
    'acid', ops.fn_customs_ref(s.id, 'ACID'), 'ucr', ops.fn_customs_ref(s.id, 'UCR'),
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
    'declarations', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'direction', d.direction, 'declaration_no', d.declaration_no, 'ucr', d.ucr_no,
        'acid', (select c.acid_no from cst.acid c where c.id = d.acid_id), 'regime', d.regime, 'status', d.status, 'customs_office', d.customs_office,
        'currency', d.currency, 'tax_currency', d.tax_currency, 'lodged_at', d.lodged_at, 'released_at', d.released_at,
        'lines', coalesce((select jsonb_agg(jsonb_build_object('line_no', x.line_no, 'item_code', x.item_code, 'description', x.description, 'hs_code', x.hs_code, 'origin_country', x.origin_country, 'quantity', x.quantity, 'uom', x.uom,
            'gross_kg', x.gross_kg, 'net_kg', x.net_kg, 'value', x.customs_value) order by x.line_no) from cst.declaration_line x where x.declaration_id = d.id), '[]'),
        'taxes', coalesce((select jsonb_agg(q) from (select t.tax_type, sum(coalesce(t.paid_amount, t.amount)) as amount from cst.declaration_line x join cst.declaration_tax t on t.line_id = x.id
          where x.declaration_id = d.id group by t.tax_type order by t.tax_type) q), '[]')) order by d.lodged_at nulls last, d.declaration_no)
      from cst.declaration d where d.shipment_id = s.id and d.status <> 'CANCELLED'), '[]'))
  from s left join core.organizations o on o.organization_id = s.tenant_id left join ops.leg l on l.shipment_id = s.id and l.seq = 1
  left join ops.shipment_reference r on r.shipment_id = s.id and r.ref_type = 'BL' left join ops.shipment_reference k on k.shipment_id = s.id and k.ref_type = 'CARRIER'
$function$;

CREATE OR REPLACE FUNCTION public.fn_my_map(p_company uuid DEFAULT NULL::uuid, p_routes boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_admin boolean := public.is_platform_admin(); v_dir uuid[] := public.fn_director_companies(); v_t uuid := public.current_tenant_id(); r jsonb;
  v_scope uuid[] := case when v_admin then case when p_company is not null then array[p_company] end
    when cardinality(v_dir) > 0 then case when p_company is null then v_dir else array(select unnest(v_dir) intersect select p_company) end
    else array[v_t] end;
  v_off text[] := array(select m.code::text from public.modules m where m.id = any(public.fn_my_modules_off()));
begin
  perform public.fn_need_my_map();
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  -- an organization keeps its sample shipments only until it has a real one with its ports filled in
  with live as materialized (
    select * from ops.fn_map_shipments(v_scope) s where s.module_code <> all(v_off)
  ), sh as (
    select m.* from public.map_shipments m
    where (v_scope is null or m.tenant_id = any(v_scope)) and (m.module_code is null or m.module_code <> all(v_off))
      and not (m.is_sample and exists (select 1 from live where live.tenant_id = m.tenant_id and live.origin_code is not null and live.dest_code is not null))
    union all
    select live.* from live
  ), car as (
    select distinct sh.carrier_key, sh.carrier_kind from sh where sh.carrier_key is not null and sh.carrier_key not like 'EST-%'
  ), pos as (
    select car.carrier_key as key, car.carrier_kind as kind,
      coalesce(md.vessel_name, ad.flight_number, sc.name) as name,
      coalesce(md.call_sign, ad.callsign, sc.ident) as ident,
      coalesce(md.latitude, ad.latitude, sc.lat) as lat, coalesce(md.longitude, ad.longitude, sc.lon) as lon,
      coalesce(md.heading_deg, ad.heading_deg, sc.heading) as heading,
      coalesce(md.speed_knots * 1.852, ad.speed_kmh, sc.speed) as speed_kmh,
      ad.altitude_m,
      coalesce(md.navigation_status, ad.flight_status, sc.state) as nav,
      coalesce(md.departure_port, ad.origin_airport, case when sc.leg = 'B' then sc.dest_code else sc.origin_code end) as from_code,
      coalesce(md.destination_port, ad.destination_airport, case when sc.leg = 'B' then sc.origin_code else sc.dest_code end) as to_code,
      coalesce(md.eta, ad.estimated_arrival, sc.eta) as eta,
      coalesce(md.position_at, ad.position_at, sc.updated_at) as position_at,
      sc.state, sc.leg, sc.progress, sc.route, sc.operator,
      coalesce(md.vessel_type, sc.extra->>'type') as vessel_type,
      coalesce((md.raw_payload->>'sample')::boolean, (ad.raw_payload->>'sample')::boolean, sc.key is not null) as is_sample,
      (select jsonb_agg(jsonb_build_array(tp.latitude, tp.longitude) order by tp.at) from intel.track_points tp
        where tp.record_key = car.carrier_key and tp.at > now() - interval '30 days') as trail
    from car
    left join intel.maritime_data md on car.carrier_kind = 'VESSEL' and md.record_key = car.carrier_key
    left join intel.aviation_data ad on car.carrier_kind = 'FLIGHT' and ad.record_key = car.carrier_key
    left join public.map_sim_carriers sc on sc.key = car.carrier_key
  )
  select jsonb_build_object(
    'is_admin', v_admin or cardinality(v_dir) > 0, 'is_director', not v_admin and cardinality(v_dir) > 0, 'now', now(),
    'shipments', coalesce((select jsonb_agg(jsonb_build_object(
        'id', sh.id, 'organization_id', sh.tenant_id, 'company', co.legal_name_en, 'acid', sh.acid, 'reference', sh.reference, 'shipment_id', sh.shipment_id,
        'direction', sh.direction, 'module', sh.module_code, 'mode', sh.mode,
        'mots', (select jsonb_agg(distinct x.mot) from (select ops.fn_mot(l.mode) as mot from ops.leg l where l.shipment_id = sh.shipment_id) x where x.mot is not null), 'load', sh.load_type, 'status', sh.status, 'status_at', sh.status_at,
        'carrier_key', sh.carrier_key, 'carrier_kind', sh.carrier_kind, 'carrier_name', sh.carrier_name, 'carrier_ident', sh.carrier_ident,
        'voyage', sh.voyage, 'bl_awb', sh.bl_awb, 'containers', to_jsonb(sh.containers),
        'origin_code', sh.origin_code, 'origin', coalesce(po.name, uo.unl_name), 'origin_country', coalesce(po.country_code, uo.cnt_code),
        'dest_code', sh.dest_code, 'dest', coalesce(pd.name, ud.unl_name), 'dest_country', coalesce(pd.country_code, ud.cnt_code),
        'customs', coalesce(pc.name, uc.unl_name), 'customs_code', sh.customs_code, 'place_code', sh.place_code, 'place', coalesce(pp.name, up.unl_name),
        'place_kind', coalesce(pp.kind, case when up.seaport and sh.mode <> 'AIR' then 'PORT' when up.airport then 'AIRPORT' when up.unl_code is not null then 'SITE' end),
        'lat', case when sh.status = 'IN_TRANSIT' and pos.lat is not null then pos.lat else sh.lat end,
        'lon', case when sh.status = 'IN_TRANSIT' and pos.lon is not null then pos.lon else sh.lon end,
        'shipper', sh.shipper, 'consignee', sh.consignee, 'goods', sh.goods, 'hs_code', sh.hs_code,
        'packages', sh.packages, 'gross_kg', sh.gross_kg, 'cbm', sh.cbm, 'incoterm', sh.incoterm,
        'value', sh.value_amount, 'currency', sh.currency, 'etd', sh.etd, 'eta', sh.eta, 'is_sample', sh.is_sample,
        'lsp', pos.operator,
        -- a real shipment under way: the page estimates where it is from its ports and dates
        'ends', case when not sh.is_sample and sh.carrier_key like 'EST-%' then jsonb_build_array(uo.lat, uo.lon, ud.lat, ud.lon) end,
        -- free days and storage at the port of arrival; a sample shows days only, never an amount
        'port', case when sh.direction = 'IMPORT' then case when sh.is_sample
          then case when sh.mode <> 'LAND' and sh.status in ('ARRIVED', 'AT_CUSTOMS', 'CLEARED', 'DELIVERED') then jsonb_build_object('at', least(sh.eta, sh.status_at),
            'out', case when sh.status = 'DELIVERED' then sh.status_at end, 'back', case when sh.status = 'DELIVERED' then sh.status_at end,
            'free', case when sh.mode = 'SEA' then 14 end, 'store_free', 5) end
          else ops.fn_port_days(sh.shipment_id) end end,
        'cx', coalesce(sh.customs, case when sh.is_sample then public.fn_map_sample_customs(sh.direction, sh.status, sh.reference, sh.hs_code, sh.value_amount, sh.currency, sh.mode) end)
      ) || jsonb_build_object('ucr', case when sh.direction = 'EXPORT' then ops.fn_customs_ref(sh.shipment_id, 'UCR') end) order by sh.eta) from sh
      left join core.organizations co on co.organization_id = sh.tenant_id
      left join public.map_places po on po.code = sh.origin_code
      left join public.map_places pd on pd.code = sh.dest_code
      left join public.map_places pc on pc.code = sh.customs_code
      left join public.map_places pp on pp.code = sh.place_code
      left join md.unl uo on uo.unl_code = sh.origin_code
      left join md.unl ud on ud.unl_code = sh.dest_code
      left join md.unl uc on uc.unl_code = sh.customs_code
      left join md.unl up on up.unl_code = sh.place_code
      left join pos on pos.key = sh.carrier_key), '[]'::jsonb),
    'carriers', coalesce((select jsonb_agg(jsonb_build_object(
        'key', pos.key, 'kind', pos.kind, 'name', pos.name, 'ident', pos.ident, 'operator', pos.operator, 'vessel_type', pos.vessel_type,
        'lat', pos.lat, 'lon', pos.lon, 'heading', pos.heading, 'speed_kmh', round(pos.speed_kmh::numeric, 1), 'altitude_m', pos.altitude_m,
        'nav', pos.nav, 'state', pos.state, 'leg', pos.leg, 'progress', pos.progress,
        'from_code', pos.from_code, 'from', pf.name, 'to_code', pos.to_code, 'to', pt.name,
        'eta', pos.eta, 'position_at', pos.position_at, 'route', case when p_routes then pos.route end, 'trail', case when p_routes then pos.trail end, 'is_sample', pos.is_sample))
      from pos left join public.map_places pf on pf.code = pos.from_code left join public.map_places pt on pt.code = pos.to_code
      where pos.lat is not null), '[]'::jsonb),
    'companies', case when v_admin or cardinality(v_dir) > 0 then coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name) order by x.name)
        from (select distinct co.organization_id as id, co.legal_name_en as name from (select tenant_id from public.map_shipments union select s.tenant_id from public.shipments s where not s.is_test and s.status <> 'CANCELLED'
          union select o.organization_id from core.organizations o join core.org_role r on r.org_uid = o.org_uid where v_admin and r.role = 'PCL' and r.active) m
          join core.organizations co on co.organization_id = m.tenant_id where v_admin or m.tenant_id = any(v_dir)) x), '[]'::jsonb) end
  ) into r;
  return r;
end $function$;

comment on column cst.declaration.ucr_no is 'UCR number (Unique Consignment Reference) of an export declaration, 19 digits, from Nafeza. An import has an ACID number instead.';

select public.fn_app_change_note('Customs', 'Exports from Egypt have their UCR number (19 digits, from Nafeza), as imports have their ACID number. It is a field of the Export process, in the step Packing list and export invoice; the export declaration takes it from there. My MAP shows it and finds a shipment by it, and it stands on the invoice, packing list, transport document and declaration of the shipment.');
