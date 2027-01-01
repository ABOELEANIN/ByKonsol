set local lock_timeout = '3s';
-- The third group of parts that were left out (docs/adr/0117): own logistics statuses on My MAP, stock of a FIN for an organization without Customs, and the money of a return.

-- ---------- own logistics statuses on My MAP ----------
CREATE OR REPLACE FUNCTION public.fn_my_map(p_company uuid DEFAULT NULL::uuid, p_routes boolean DEFAULT true, p_find text[] DEFAULT NULL::text[])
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
    select * from ops.fn_map_shipments(v_scope, p_find) s where s.module_code <> all(v_off)
  ), sh as (
    select m.* from public.map_shipments m
    where p_find is null and (v_scope is null or m.tenant_id = any(v_scope)) and (m.module_code is null or m.module_code <> all(v_off))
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
    'is_admin', v_admin or cardinality(v_dir) > 0, 'is_director', not v_admin and cardinality(v_dir) > 0, 'now', now(), 'categories', ops.fn_categories(), 'statuses', public.fn_shipment_statuses(),
    'shipments', coalesce((select jsonb_agg(jsonb_build_object('truck', (select case when x.mot_code = 'DEX' then 'DEX' else x.truck_code end from public.shipments x where x.id = sh.shipment_id)) || jsonb_build_object(
        'id', sh.id, 'organization_id', sh.tenant_id, 'company', co.legal_name_en, 'acid', sh.acid, 'reference', sh.reference, 'shipment_id', sh.shipment_id,
        'direction', sh.direction, 'module', sh.module_code, 'mode', sh.mode,
        'mots', (select jsonb_agg(distinct x.mot) from (select ops.fn_mot(l.mode) as mot from ops.leg l where l.shipment_id = sh.shipment_id) x where x.mot is not null), 'load', sh.load_type, 'status', sh.status, 'status_at', sh.status_at,
        'carrier_key', sh.carrier_key, 'carrier_kind', sh.carrier_kind, 'carrier_name', sh.carrier_name, 'carrier_ident', sh.carrier_ident,
        'voyage', sh.voyage, 'bl_awb', sh.bl_awb, 'containers', to_jsonb(sh.containers),
        'origin_code', sh.origin_code, 'origin', coalesce(po.name, uo.unl_name), 'origin_country', coalesce(po.country_code, uo.cnt_code),
        'dest_code', sh.dest_code, 'dest', coalesce(pd.name, ud.unl_name), 'dest_country', coalesce(pd.country_code, ud.cnt_code),
        'customs', coalesce(pc.name, uc.unl_name), 'customs_code', sh.customs_code, 'place_code', sh.place_code, 'place', coalesce(fp.name, pp.name, up.unl_name),
        'place_kind', coalesce(fp.kind, pp.kind, case when up.cross_border and sh.mode = 'LAND' then 'CUSTOMS' when up.seaport and sh.mode <> 'AIR' then 'PORT' when up.airport then 'AIRPORT' when up.unl_code is not null then 'SITE' end),
        'lat', case when sh.status = 'IN_TRANSIT' and pos.lat is not null then pos.lat else sh.lat end,
        'lon', case when sh.status = 'IN_TRANSIT' and pos.lon is not null then pos.lon else sh.lon end,
        'shipper', sh.shipper, 'consignee', sh.consignee, 'goods', sh.goods, 'hs_code', sh.hs_code,
        'packages', sh.packages, 'gross_kg', sh.gross_kg, 'cbm', sh.cbm, 'incoterm', sh.incoterm,
        'value', sh.value_amount, 'currency', sh.currency, 'etd', sh.etd, 'eta', sh.eta, 'is_sample', sh.is_sample,
        'lsp', pos.operator,
        -- a real shipment under way: the page estimates where it is from its ports and dates
        'ends', case when not sh.is_sample and sh.carrier_key like 'EST-%' then jsonb_build_array(coalesce(fa.lat, uo.lat), coalesce(fa.lon, uo.lon), coalesce(fb.lat, ud.lat), coalesce(fb.lon, ud.lon)) end,
        -- free days and storage at the port of arrival, of an export at the port of loading; a sample shows days only, never an amount
        'port', case when sh.direction = 'IMPORT' then case when sh.is_sample
          then case when sh.mode <> 'LAND' and sh.status in ('ARRIVED', 'AT_CUSTOMS', 'CLEARED', 'DELIVERED') then jsonb_build_object('at', least(sh.eta, sh.status_at),
            'out', case when sh.status = 'DELIVERED' then sh.status_at end, 'back', case when sh.status = 'DELIVERED' then sh.status_at end,
            'free', case when sh.mode = 'SEA' then 14 end, 'store_free', 5) end
          else ops.fn_port_days(sh.shipment_id) end when sh.direction = 'EXPORT' and sh.mode = 'SEA' and not sh.is_sample then ops.fn_port_days(sh.shipment_id) end,
        'cx', coalesce(sh.customs, case when sh.is_sample then public.fn_map_sample_customs(sh.direction, sh.status, sh.reference, sh.hs_code, sh.value_amount, sh.currency, sh.mode) end)
      ) || jsonb_build_object(
        -- an own status of the Portal Super Admin whose event is recorded; the map itself keeps the status of the app
        'own', case when not sh.is_sample then (select jsonb_strip_nulls(jsonb_build_object('name', x.name, 'color', x.color)) from ops.status_value x join ops.milestone e on e.shipment_id = sh.shipment_id and e.event_code = x.event_code and e.actual_at is not null
          where x.own and x.area = 'LOGISTICS' and x.after_code = sh.status order by x.position desc limit 1) end,
        'border', case when sh.mode = 'LAND' and up.cross_border then ops.fn_border_twin(up.unl_code) end, 'category', (select ops.fn_category_of((select x.mot_code from public.shipments x where x.id = sh.shipment_id),
          coalesce((select l.mode from ops.leg l where l.shipment_id = sh.shipment_id order by l.seq limit 1), sh.mode), sh.direction = 'LOCAL')), 'equipment', public.fn_equipment_said(sh.shipment_id), 'ucr', case when sh.direction = 'EXPORT' then ops.fn_customs_ref(sh.shipment_id, 'UCR') end) order by sh.eta) from sh
      left join core.organizations co on co.organization_id = sh.tenant_id
      left join public.map_places po on po.code = sh.origin_code
      left join public.map_places pd on pd.code = sh.dest_code
      left join public.map_places pc on pc.code = sh.customs_code
      left join public.map_places pp on pp.code = sh.place_code
      left join md.unl uo on uo.unl_code = sh.origin_code
      left join md.unl ud on ud.unl_code = sh.dest_code
      left join md.unl uc on uc.unl_code = sh.customs_code
      left join md.unl up on up.unl_code = sh.place_code
      left join lateral ops.fn_facility_place(case when not sh.is_sample and length(sh.place_code) = 36 then sh.place_code::uuid end) fp on true
      -- a truck drives between its two facilities, not between the ports of its towns
      left join ops.shipment_plan tr on tr.shipment_id = sh.shipment_id and not sh.is_sample and sh.mode = 'LAND' and sh.status = 'IN_TRANSIT' and sh.place_code is null
        and not exists (select 1 from ops.leg l where l.shipment_id = sh.shipment_id and l.mode ~* 'rail')
      left join lateral ops.fn_facility_place(tr.origin_site) fa on true
      left join lateral ops.fn_facility_place(tr.destination_site) fb on true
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

-- ---------- stock of a FIN without Customs ----------
-- goods of this shipment stand in stock with a GRN
create function goods_services.fn_received(p_shipment uuid, p_item text default null) returns boolean
language sql stable set search_path to '' as $function$
  select exists (select 1 from goods_services.lot_entry e where e.shipment_id = p_shipment and e.kind = 'RECEIPT' and (p_item is null or e.item_code = p_item) and e.reverses_id is null and not exists (select 1 from goods_services.lot_entry y where y.reverses_id = e.id))
$function$;
-- who brings the goods of an unloaded shipment into stock: the warehouse with a GRN, or Customs from the declaration
create function goods_services.fn_receipt_by_grn(p_shipment uuid) returns boolean
language sql stable set search_path to '' as $function$
  select exists (select 1 from public.shipments h join public.modules m on m.id = h.module_id where h.id = p_shipment and (m.code::text <> 'FIN'
    or not public.fn_org_module_on(h.tenant_id, 'CST') and not exists (select 1 from cst.fn_ship_declarations(h.id))
    or goods_services.fn_received(h.id)))
$function$;

CREATE OR REPLACE FUNCTION goods_services.fn_receipt_waits(p_shipment uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select exists (select 1 from ops.warehouse_work w join ops.warehouse_line k on k.shipment_id = w.shipment_id join ops.shipment_line x on x.id = k.shipment_line_id
      join lateral (select a.item_code from public.purchase_order_lines a where a.id = ops.fn_line_order(x) union all select a.item_code from public.sales_order_lines a where a.id = ops.fn_line_order(x)) p on true
    where w.shipment_id = p_shipment and goods_services.fn_receipt_by_grn(p_shipment) and w.kind = 'UNLOAD' and w.done_at is not null and k.quantity > 0 and goods_services.fn_stock_item(core.tenant_org(w.tenant_id), p.item_code)
      and not exists (select 1 from goods_services.lot_entry e where e.shipment_line_id = k.shipment_line_id and e.reverses_id is null and not exists (select 1 from goods_services.lot_entry y where y.reverses_id = e.id)))
$function$;

CREATE OR REPLACE FUNCTION public.fn_receipt_save(p_shipment uuid, p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.shipments; w ops.warehouse_work; v_org text; v_paper text := nullif(btrim(left(p ->> 'paper', 60)), ''); v_site text := nullif(p ->> 'site', ''); v_day date; l record; r record; v_f numeric; v_sum numeric; v_bad numeric; v_want jsonb := '[]'; v_there jsonb;
  z goods_services.lot; v_back boolean := exists (select 1 from ops.shipment_return q where q.shipment_id = p_shipment); v_most numeric; v_partner text; v_cur text; v_base text; v_rate numeric; v_rate_on date; v_value numeric; x record;
begin
  select * into s from public.shipments q where q.id = p_shipment and (public.is_platform_admin() or q.tenant_id = public.current_tenant_id()) for update;
  if s.id is null or public.fn_shipment_module_off(p_shipment) then raise exception 'Shipment not found'; end if;
  if not public.fn_has_work() or not public.fn_can_work_warehouse() then raise exception 'Only the Warehouse and the Logistics team can load and unload' using errcode = '42501'; end if;
  select * into w from ops.warehouse_work q where q.shipment_id = p_shipment;
  if not goods_services.fn_receipt_by_grn(p_shipment) then raise exception 'Goods that customs released come into stock from their declaration' using errcode = 'BKORD'; end if;
  if w.kind is distinct from 'UNLOAD' or w.done_at is null then raise exception 'Goods come into stock after they were unloaded' using errcode = 'BKORD'; end if;
  if v_paper is null then raise exception 'Enter the goods receipt number (GRN)' using errcode = 'BKORD'; end if;
  v_org := core.tenant_org(s.tenant_id); v_day := (w.done_at at time zone 'UTC')::date;
  -- what is asked for, in the units of the goods
  for l in select f.shipment_line_id as id, f.order_no, f.line_no, f.item_code, f.uom, f.order_line_id, k.quantity, k.damaged from ops.fn_lines_free((select array_agg(q.id) from ops.shipment_line q where q.shipment_id = p_shipment)) f
      join ops.warehouse_line k on k.shipment_line_id = f.shipment_line_id where k.quantity > 0 and goods_services.fn_stock_item(v_org, f.item_code) order by f.order_no, f.line_no, f.shipment_line_id loop
    v_f := goods_services.fn_factor(v_org, l.item_code, l.uom); v_sum := 0; v_bad := 0;
    if v_f is null then raise exception '% cannot be counted in %. Enter in Goods & Services how many units of the goods one of them is.', l.item_code, l.uom using errcode = 'BKORD'; end if;
    begin
      for r in select upper(btrim(q.lot)) as lot, sum(q.qty::numeric) as qty, sum(coalesce(nullif(btrim(q.damaged), ''), '0')::numeric) as damaged from jsonb_to_recordset(coalesce(p #> array['lines', l.id::text], '[]')) q (lot text, qty text, damaged text)
          where nullif(btrim(q.lot), '') is not null or nullif(btrim(q.qty), '') is not null group by 1 order by 1 loop
        if nullif(r.lot, '') is null or length(r.lot) > 60 then raise exception 'Enter the lot number of every line' using errcode = 'BKORD'; end if;
        if r.qty is null or r.qty = 'NaN' or r.damaged = 'NaN' or r.qty <= 0 or r.damaged < 0 or r.damaged > r.qty then raise exception 'Enter the quantity of every lot' using errcode = 'BKORD'; end if;
        v_sum := v_sum + r.qty; v_bad := v_bad + r.damaged;
        v_want := v_want || jsonb_build_array(jsonb_build_object('line', l.id, 'order_line', l.order_line_id, 'item', l.item_code, 'lot', r.lot, 'said', r.qty, 'qty', trim_scale(round(r.qty * v_f, 6)), 'damaged', trim_scale(round(r.damaged * v_f, 6))));
      end loop;
    exception when invalid_text_representation or numeric_value_out_of_range then raise exception 'Enter the quantity of every lot' using errcode = 'BKORD'; end;
    if v_sum = 0 then raise exception 'Enter the lot number of every line' using errcode = 'BKORD'; end if;
    if v_sum <> l.quantity or v_bad <> l.damaged then raise exception 'Order % / %: % were unloaded and % of them are damaged. The lots make % and %.', l.order_no, l.line_no, trim_scale(l.quantity), trim_scale(l.damaged), trim_scale(v_sum), trim_scale(v_bad) using errcode = 'BKORD'; end if;
  end loop;
  if v_want = '[]' then raise exception 'None of these goods are kept in stock' using errcode = 'BKORD'; end if;
  -- the same receipt sent twice counts once
  select jsonb_agg(jsonb_build_object('line', e.shipment_line_id, 'lot', e.lot_no, 'qty', trim_scale(e.qty), 'damaged', trim_scale(e.held), 'paper', e.paper_no) order by e.shipment_line_id, e.lot_no) into v_there
    from goods_services.lot_entry e where e.shipment_id = p_shipment and e.kind = 'RECEIPT' and e.reverses_id is null and not exists (select 1 from goods_services.lot_entry y where y.reverses_id = e.id);
  if v_there is not null then
    if v_there = (select jsonb_agg(jsonb_build_object('line', q ->> 'line', 'lot', q ->> 'lot', 'qty', q -> 'qty', 'damaged', q -> 'damaged', 'paper', v_paper) order by (q ->> 'line')::uuid, q ->> 'lot') from jsonb_array_elements(v_want) q) then return public.fn_shipment_next(p_shipment); end if;
    raise exception 'These goods are in stock already. Open the unloading again to correct it.' using errcode = 'BKORD';
  end if;
  if not exists (select 1 from goods_services.site q where q.organization_uid = v_org) then
    -- an organization that never kept stock gets its first site by itself
    insert into goods_services.site (organization_uid, site_code, name_en, name_ar, org_location_id) select v_org, 'MAIN', coalesce(o.name_en, o.name_ar, 'Main warehouse'), coalesce(o.name_ar, o.name_en, 'Main warehouse'), o.id
      from (select 1) one left join core.org_locations o on o.site_id = s.own_site_id;
    v_site := 'MAIN';
  end if;
  if not exists (select 1 from goods_services.site q where q.organization_uid = v_org and q.site_code = v_site) then raise exception 'Choose the site where the goods are kept' using errcode = 'BKORD'; end if;
  select q.partner_uid::text into v_partner from core.organization_partners q join core.organizations o on o.org_uid = q.partner_uid where q.organization_uid = v_org and o.organization_id = s.counterparty_id and not v_back; -- what a customer returns has no vendor
  v_base := coalesce(cst.fn_base_currency(v_org), (select c.cur_code from core.organizations o join md.cnt c on c.cnt_code = o.country_code where o.org_uid = v_org and c.cur_code is not null order by c.cur_code limit 1));
  for x in select q.* from jsonb_to_recordset(v_want) q (line uuid, order_line uuid, item text, lot text, said numeric, qty numeric, damaged numeric) order by q.item, q.lot loop
    select * into z from goods_services.lot q where q.organization_uid = v_org and q.item_code = x.item and q.lot_no = x.lot for update;
    if z.lot_no is null then
      -- price and currency come from the purchase order; without an exchange rate the value stays open
      select o.currency, round(b.unit_price * x.said, 4) into v_cur, v_value from public.purchase_order_lines b join public.purchase_orders o on o.id = b.order_id where b.id = x.order_line;
      v_rate := null; v_rate_on := null;
      if v_cur = v_base then v_rate := 1; v_rate_on := v_day;
      elsif v_cur is not null then select case q.how when 'MULTIPLY' then q.rate else round(1 / nullif(q.rate, 0), 10) end, q.rate_on into v_rate, v_rate_on from cst.fn_rate_on(s.tenant_id, v_cur, v_base, v_day) q; end if;
      if v_rate is null or coalesce(v_value, 0) <= 0 then v_value := null; v_cur := null; v_rate := null; v_rate_on := null; end if;
      perform set_config('item.local_receipt', 'on', true);
      insert into goods_services.lot (organization_uid, item_code, lot_no, site_code, lot_source, qty, received_on, partner_uid, origin_basis, consignment_ref, invoice_value, invoice_currency, fx_rate, fx_date)
        values (v_org, x.item, x.lot, v_site, case when v_partner is null then 'OPENING' else 'RECEIPT' end, x.qty, v_day, v_partner, 'UNKNOWN', s.reference, v_value, v_cur, v_rate, v_rate_on);
      perform set_config('item.local_receipt', '', true);
    elsif v_back and exists (select 1 from ops.shipment_line q join goods_services.lot_entry e on e.shipment_line_id = q.returned_line_id where q.id = x.line and e.lot_no = x.lot) then
      -- goods that come back go into the lot they left from
      if z.customs_regime in ('TEMPORARY_ADMISSION', 'FREE_ZONE', 'ECONOMIC_ZONE', 'BONDED') then raise exception 'Lot % left the control of customs. Give the goods that come back another lot number.', x.lot using errcode = 'BKORD'; end if;
      v_most := coalesce((select q.qty from goods_services.fn_return_lots(x.line) q where q.lot_no = x.lot), 0);
      if x.qty > v_most then raise exception 'Only % of lot % left with the first shipment and are not back yet', trim_scale(v_most), x.lot using errcode = 'BKORD'; end if;
    elsif z.declaration_line_id is not null or z.lot_source = 'PRODUCTION' or z.customs_regime in ('TEMPORARY_ADMISSION', 'FREE_ZONE', 'ECONOMIC_ZONE', 'BONDED') or z.partner_uid::text is distinct from v_partner then
      raise exception 'Lot % of % is there already, from another vendor, an import or production. Give these goods another lot number.', x.lot, x.item using errcode = 'BKORD';
    end if;
    insert into goods_services.lot_entry (tenant_id, organization_uid, item_code, lot_no, kind, qty, usable, held, on_day, paper_no, shipment_id, shipment_line_id)
      values (s.tenant_id, v_org, x.item, x.lot, 'RECEIPT', x.qty, case when z.lot_no is null then 0 else x.qty end - x.damaged, x.damaged, v_day, v_paper, p_shipment, x.line);
  end loop;
  update ops.warehouse_work q set paper_no = v_paper where q.shipment_id = p_shipment and q.paper_no is distinct from v_paper;
  return public.fn_shipment_next(p_shipment);
end $function$;

CREATE OR REPLACE FUNCTION ops.fn_store_seen(s shipments, p_kind text, p_state text, p_mine boolean)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object('kind', p_kind, 'state', p_state, 'module', m.code, 'may', p_mine and public.fn_can_work_warehouse() and not ops.fn_file_closed(s.id) and (p_state = 'OPEN' or p_state = 'DONE' and s.status not in ('COMPLETED', 'CANCELLED') and not (p_kind = 'LOAD' and ops.fn_shipment_left(s.id))),
      'place', (select r ->> 'place' from jsonb_array_elements(ops.fn_booking_route(s.id)) r where r ->> 'point' = case p_kind when 'LOAD' then 'OFC' else 'DFC' end),
      'expected', case p_kind when 'LOAD' then q.d ->> 'loading' else q.d ->> 'eta' end, 'vessel', q.d ->> 'vessel', 'equipment', public.fn_equipment_said(s.id),
      'at', w.done_at, 'by', (select u.full_name from public.users u where u.id = w.done_by), 'paper', w.paper_no, 'note', w.note, 'reopened', case when w.done_at is null then w.reopened_why end,
      'receipt', case when p_kind = 'UNLOAD' and goods_services.fn_receipt_by_grn(s.id) and w.done_at is not null then goods_services.fn_receipt_seen(s) end,
      'lines', coalesce((select jsonb_agg(jsonb_build_object('id', f.shipment_line_id, 'order', f.order_no, 'line', f.line_no, 'code', f.item_code, 'name', f.description, 'uom', f.uom, 'qty', f.quantity, 'done', k.quantity, 'damaged', k.damaged,
          'held', case when p_kind = 'LOAD' and w.done_at is null and f.why is not null and f.gone < f.quantity then ops.fn_why_said(f.order_no, f.line_no, f.why, f.more) end)
          || case when not goods_services.fn_receipt_by_grn(s.id) then '{"stocked": false}' else goods_services.fn_line_stock(s.tenant_id, f.shipment_line_id, f.item_code, f.uom, p_kind, w.done_at is not null) end order by f.order_no, f.line_no, f.shipment_line_id)
        from ops.fn_lines_free((select array_agg(x.id) from ops.shipment_line x where x.shipment_id = s.id)) f left join ops.warehouse_line k on k.shipment_line_id = f.shipment_line_id), '[]'))
    from (select ops.fn_booking_details(s.id) as d) q join public.modules m on m.id = s.module_id left join ops.warehouse_work w on w.shipment_id = s.id
$function$;

CREATE OR REPLACE FUNCTION public.fn_warehouse_home()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := public.current_tenant_id();
begin
  if auth.uid() is null or v_t is null or not public.fn_has_work() then return null; end if;
  return jsonb_build_object('may', public.fn_can_work_warehouse(), 'rows', coalesce((
    with x as (select s.*, m.code::text as module, w.done_at, w.from_before from public.shipments s join public.modules m on m.id = s.module_id and m.code::text in ('LIN', 'LOU', 'FIN') left join ops.warehouse_work w on w.shipment_id = s.id
        where s.tenant_id = v_t and not s.is_request and not s.is_test and s.loaded_on is null and s.module_id <> all (coalesce(public.fn_my_modules_off(), '{}'))),
      open as (select x.*, n.kind, n.state from x cross join lateral ops.fn_store_step(x.id) n where x.done_at is null and x.status::text not in ('COMPLETED', 'CANCELLED') and n.state = 'OPEN'),
      done as (select x.*, case x.module when 'LOU' then 'LOAD' else 'UNLOAD' end as kind, case when g.waits is null then 'DONE' else g.waits end as state
        from x left join lateral (select case when x.from_before then 'EARLIER' else 'RECEIVE' end as waits where x.module in ('LIN', 'FIN') and goods_services.fn_receipt_waits(x.id)) g on true
        where x.done_at is not null order by g.waits = 'RECEIVE' desc nulls last, x.done_at desc limit 200),
      a as (select * from open union all select * from done)
    select jsonb_agg(jsonb_build_object('id', a.id, 'ref', a.reference, 'module', a.module, 'kind', a.kind, 'state', a.state, 'at', a.done_at, 'party', coalesce(c.legal_name_en, c.legal_name_ar), 'equipment', public.fn_equipment_said(a.id),
        'expected', e.day) order by a.done_at desc nulls first, e.day nulls last, a.reference)
      from a left join core.organizations c on c.organization_id = a.counterparty_id
        cross join lateral (select max(q.planned_at) as day from ops.milestone q where q.shipment_id = a.id and q.event_code = case a.kind when 'LOAD' then 'SHIPPER_LOADED' else 'ARRIVAL' end) e), '[]'));
end $function$;

CREATE OR REPLACE FUNCTION public.fn_stock_home(p_q text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := public.current_tenant_id(); v_org text; v_q text := nullif(btrim(p_q), '');
begin
  if auth.uid() is null or v_t is null or not public.fn_has_work() then return null; end if;
  v_org := core.tenant_org(v_t);
  return jsonb_build_object('may', public.fn_can_work_warehouse() and (public.fn_org_module_on(v_t, 'LIN') or public.fn_org_module_on(v_t, 'LOU')), 'customs', public.fn_org_module_on(v_t, 'CST') and not public.fn_my_module_off('CST') and ops.fn_may('DUTY', 'PREPARE'),
    'sites', goods_services.fn_sites(v_org), 'lots', coalesce((
      select jsonb_agg(jsonb_build_object('item', l.item_code, 'name', g.description, 'uom', g.base_uom, 'lot', l.lot_no, 'site', l.site_code, 'day', l.received_on, 'source', case when l.declaration_line_id is not null then 'IMPORT' when l.lot_source = 'PRODUCTION' then 'PRODUCTION' when b.kind is null then 'BY_HAND' when b.kind = 'RECEIPT' and exists (select 1 from public.shipments h join public.modules c on c.id = h.module_id where h.id = b.shipment_id and c.code::text = 'FIN') then 'FOREIGN' else b.kind end,
          'party', (select coalesce(o.legal_name_en, o.legal_name_ar) from core.organizations o where o.org_uid = l.partner_uid), 'paper', coalesce(b.paper_no, l.declaration_ref), 'got', trim_scale(l.qty + coalesce(m.more, 0)), 'loaded', trim_scale(coalesce(m.loaded, 0)),
          'usable', trim_scale(z.have), 'held', trim_scale(coalesce(m.held, 0)), 'may', trim_scale(z.may), 'under_customs', z.customs, 'fixed', b.kind is null, 'own', z.own, 'origin', l.origin_country, 'proven', l.origin_country is not null and l.origin_document_ref is not null,
          'value', l.invoice_value, 'currency', l.invoice_currency,
          'entries', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'kind', e.kind, 'back', e.reverses_id is not null, 'qty', trim_scale(case when e.kind = 'CORRECTION' then e.usable else e.qty end), 'damaged', trim_scale(case when e.kind = 'RECEIPT' then abs(e.held) else 0 end), 'day', e.on_day, 'at', e.entered_at, 'paper', e.paper_no, 'why', e.why, 'by', (select u.full_name from public.users u where u.id = e.entered_by), 'shipment', e.shipment_id, 'ref', (select h.reference from public.shipments h where h.id = e.shipment_id)) order by e.entered_at desc, e.id)
            from (select * from goods_services.lot_entry y where y.organization_uid = v_org and y.item_code = l.item_code and y.lot_no = l.lot_no order by y.entered_at desc limit 50) e), '[]')) order by l.received_on desc, l.item_code, l.lot_no)
      from (select x.* from goods_services.lot x join goods_services.goods_services i on i.organization_uid = x.organization_uid and i.item_code = x.item_code
          where x.organization_uid = v_org and (v_q is null or x.item_code ilike '%' || v_q || '%' or x.lot_no ilike '%' || v_q || '%' or i.description ilike '%' || v_q || '%') order by x.received_on desc, x.item_code, x.lot_no limit 500) l
        join goods_services.goods_services g on g.organization_uid = l.organization_uid and g.item_code = l.item_code
        cross join lateral goods_services.fn_lot_loadable(v_org, l.item_code, l.lot_no) z
        left join lateral (select e.kind, e.paper_no, e.shipment_id from goods_services.lot_entry e where e.organization_uid = v_org and e.item_code = l.item_code and e.lot_no = l.lot_no and e.kind in ('RECEIPT', 'OPENING') and e.reverses_id is null order by e.entered_at desc, e.id limit 1) b on true
        cross join lateral (select sum(e.held) as held, sum(case when e.reverses_id is null then e.qty else -e.qty end) filter (where e.kind = 'LOADING') as loaded, sum(e.usable + e.held) filter (where e.kind in ('RECEIPT', 'CORRECTION')) as more
          from goods_services.lot_entry e where e.organization_uid = v_org and e.item_code = l.item_code and e.lot_no = l.lot_no) m
      where v_q is not null or z.have > 0 or m.held > 0), '[]'));
end $function$;

-- Customs that is switched on later does not receive the same goods again
CREATE OR REPLACE FUNCTION cst.trg_no_second_receipt()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if exists (select 1 from cst.regime_move m where m.new_line_id = new.declaration_line_id and m.status not in ('WITHDRAWN', 'REVERSED')) then
    raise exception 'This declaration releases goods that are already in stock. They are not received a second time.' using errcode = '23514'; end if;
  if exists (select 1 from cst.declaration_line l join cst.declaration d on d.id = l.declaration_id where l.id = new.declaration_line_id and d.regime = 'TEMP_IMPORT') then
    raise exception 'A temporary import is followed as a machine, not as stock' using errcode = '23514'; end if;
  if exists (select 1 from cst.declaration_line l join cst.declaration d on d.id = l.declaration_id left join ops.shipment_line x on x.id = l.shipment_line_id where l.id = new.declaration_line_id and goods_services.fn_received(coalesce(x.shipment_id, d.shipment_id), new.item_code)) then
    raise exception 'These goods came into stock with their GRN while Customs was switched off. They are not received a second time.' using errcode = '23514'; end if;
  return new;
end $function$;

-- what was unloaded before today does not wait now: a person brings it into stock only if it is still there
update ops.warehouse_work w set from_before = true where w.done_at is not null and not w.from_before and exists (select 1 from public.shipments h join public.modules m on m.id = h.module_id where h.id = w.shipment_id and m.code::text = 'FIN') and goods_services.fn_receipt_waits(w.shipment_id);

-- ---------- the money of a return ----------
create table ops.return_note (
  id uuid primary key, tenant_id uuid not null references core.organizations (organization_id),
  shipment_id uuid not null references ops.shipment_return (shipment_id) on delete cascade,
  kind text not null check (kind in ('CREDIT', 'DEBIT')),
  note_no text not null check (length(btrim(note_no)) between 1 and 100),
  note_on date not null,
  amount numeric(18, 2) not null check (amount > 0),
  currency text not null references md.cur (cur_code) on update cascade,
  note text check (length(note) between 1 and 1000),
  settled_on date, settled_how text check (settled_how in ('PAID', 'OFFSET')), settled_ref text check (length(settled_ref) between 1 and 100), settled_by uuid,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  removed_at timestamptz, removed_by uuid, removed_why text check (length(removed_why) between 1 and 1000),
  check (settled_on >= note_on), check ((settled_on is null) = (settled_how is null)), check (settled_on is not null or settled_ref is null and settled_by is null), check ((removed_at is null) = (removed_why is null))
);
comment on table ops.return_note is '[Credit notes of returns|Shipments|note_no|shipment_id,kind,note_no,note_on,amount,currency,settled_on] The credit or debit notes of goods that came back or went back, and when each was paid or set off.';
comment on column ops.return_note.shipment_id is 'The return the note belongs to';
comment on column ops.return_note.settled_how is 'PAID = the money was paid, OFFSET = set off against another invoice';
create index return_note_tenant_idx on ops.return_note (tenant_id);
create index return_note_currency_idx on ops.return_note (currency);
create unique index return_note_number_key on ops.return_note (shipment_id, kind, upper(btrim(note_no))) where removed_at is null;
alter table ops.return_note enable row level security;
revoke all on ops.return_note from public, anon, authenticated;
grant select on ops.return_note to authenticated;
create policy tenant_read on ops.return_note for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), '{}'::uuid[])));
create policy "managers: read" on ops.return_note as restrictive for select to authenticated using ((select public.fn_is_manager()));
create policy "modules of the person" on ops.return_note as restrictive for select to authenticated using (cardinality((select public.fn_my_modules_off())) = 0 or not public.fn_shipment_module_off(shipment_id));
select audit.fn_attach('ops.return_note'::regclass);
select ops.fn_text_fields_add(array['ops.return_note|tenant_id|note,removed_why']);

-- what the returned goods are worth at the prices of their first order: what really went once the warehouse wrote it down, else what is planned
create function ops.fn_return_worth(p_shipment uuid) returns table (currency text, amount numeric)
language sql stable set search_path to '' as $function$
  select o.currency::text, round(sum(coalesce(k.quantity, x.quantity) * o.unit_price), 2)
  from ops.shipment_line x left join ops.warehouse_work w on w.shipment_id = x.shipment_id and w.done_at is not null left join ops.warehouse_line k on k.shipment_line_id = x.id and w.shipment_id is not null
    cross join lateral (select a.currency, l.unit_price from public.purchase_order_lines l join public.purchase_orders a on a.id = l.order_id where l.id = ops.fn_line_order(x)
      union all select a.currency, l.unit_price from public.sales_order_lines l join public.sales_orders a on a.id = l.order_id where l.id = ops.fn_line_order(x)) o
  where x.shipment_id = p_shipment and x.returned_line_id is not null group by o.currency
$function$;
-- who works with the money of a return: the cost team, and the people who may create the return
create function ops.fn_may_return_money(p_shipment uuid, p_level text) returns boolean
language sql stable set search_path to '' as $function$
  select ops.fn_may('COST', p_level) or exists (select 1 from ops.shipment_return r join public.shipments f on f.id = r.first_id join public.modules m on m.id = f.module_id where r.shipment_id = p_shipment and public.fn_can_create_shipments(ops.fn_order_kind_of(m.code::text)))
$function$;
-- NOTE = the goods moved and nobody entered a note, SETTLE = a note is not paid or set off yet
create function ops.fn_return_money_state(p_shipment uuid) returns text
language sql stable set search_path to '' as $function$
  select case when count(n.id) > 0 then case when count(n.id) = count(n.settled_on) then 'DONE' else 'SETTLE' end
    when exists (select 1 from ops.warehouse_work w join public.shipments h on h.id = w.shipment_id where w.shipment_id = p_shipment and w.done_at is not null and h.status::text <> 'CANCELLED') then 'NOTE' else 'WAIT' end
  from ops.return_note n where n.shipment_id = p_shipment and n.removed_at is null
$function$;

create function public.fn_return_money(p_shipment uuid) returns jsonb
language sql stable security definer set search_path to '' as $function$
  select jsonb_build_object('side', case ops.fn_order_kind_of(m.code::text) when 'PO' then 'VENDOR' else 'CUSTOMER' end, 'party', ops.fn_org_name(f.counterparty_id), 'state', ops.fn_return_money_state(s.id), 'today', public.fn_today(),
      'may', public.fn_has_work() and s.status::text <> 'CANCELLED' and ops.fn_may_return_money(s.id, 'PREPARE'),
      'worth', coalesce((select jsonb_agg(jsonb_build_object('currency', z.currency, 'amount', trim_scale(z.amount), 'noted', trim_scale(coalesce((select sum(n.amount) from ops.return_note n where n.shipment_id = s.id and n.removed_at is null and n.currency = z.currency), 0))) order by z.currency) from ops.fn_return_worth(s.id) z), '[]'),
      'notes', coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'kind', n.kind, 'no', n.note_no, 'on', n.note_on, 'amount', trim_scale(n.amount), 'currency', n.currency, 'note', n.note, 'settled_on', n.settled_on, 'settled_how', n.settled_how, 'settled_ref', n.settled_ref,
        'by', (select u.full_name from public.users u where u.id = n.created_by), 'removed', n.removed_why) order by n.removed_at is not null, n.note_on, n.note_no, n.id) from ops.return_note n where n.shipment_id = s.id), '[]'))
  from ops.shipment_return r join public.shipments s on s.id = r.shipment_id join public.shipments f on f.id = r.first_id join public.modules m on m.id = f.module_id
  where r.shipment_id = p_shipment and s.tenant_id = public.current_tenant_id() and not public.fn_shipment_module_off(s.id) and ops.fn_may_return_money(s.id, 'SEE')
$function$;

create function public.fn_return_note_save(p jsonb) returns uuid
language plpgsql security definer set search_path to '' as $function$
declare v jsonb := (select coalesce(jsonb_object_agg(e.key, btrim(e.value)), '{}') from jsonb_each_text(p) e where btrim(e.value) <> ''); v_id uuid := (v ->> 'id')::uuid; v_do text := coalesce(v ->> 'action', 'ADD'); q ops.return_note; s public.shipments; v_amount numeric; v_day date := (v ->> 'on')::date;
begin
  if v_id is null or v_do not in ('ADD', 'SETTLE', 'REMOVE') then raise exception 'Unknown step'; end if;
  select * into s from public.shipments x where x.id = coalesce((select n.shipment_id from ops.return_note n where n.id = v_id), (v ->> 'shipment')::uuid) and x.tenant_id = public.current_tenant_id() and exists (select 1 from ops.shipment_return r where r.shipment_id = x.id) for update;
  if s.id is null or public.fn_shipment_module_off(s.id) then raise exception 'Shipment not found'; end if;
  if not public.fn_has_work() or not ops.fn_may_return_money(s.id, 'PREPARE') then raise exception 'Only a manager, or a person whose work role allows it, can do this' using errcode = '42501'; end if;
  select * into q from ops.return_note n where n.id = v_id for update;
  if v_do <> 'ADD' and (q.id is null or q.removed_at is not null) then raise exception 'This line was not found'; end if;
  if v_do = 'REMOVE' then
    if v ->> 'why' is null then raise exception 'Enter the reason'; end if;
    update ops.return_note n set removed_at = now(), removed_by = auth.uid(), removed_why = left(v ->> 'why', 1000), updated_at = now() where n.id = v_id;
    return v_id;
  end if;
  if v_day is null then raise exception 'Enter the day'; end if;
  if v_day > public.fn_today() then raise exception 'The day lies in the future'; end if;
  if v_do = 'SETTLE' then
    if q.settled_on is not null then raise exception 'This note is paid or set off already'; end if;
    if coalesce(v ->> 'how', '') not in ('PAID', 'OFFSET') then raise exception 'Say whether the note was paid or set off'; end if;
    if v_day < q.note_on then raise exception 'It cannot be paid or set off before the day of the note'; end if;
    update ops.return_note n set settled_on = v_day, settled_how = v ->> 'how', settled_ref = left(v ->> 'ref', 100), settled_by = auth.uid(), updated_at = now() where n.id = v_id;
    return v_id;
  end if;
  -- the same answer sent twice counts once
  if q.id is not null then return v_id; end if;
  if s.status::text = 'CANCELLED' then raise exception 'This return was cancelled'; end if;
  if coalesce(v ->> 'kind', '') not in ('CREDIT', 'DEBIT') then raise exception 'Choose the kind of the note'; end if;
  if v ->> 'no' is null then raise exception 'Enter the number of the note'; end if;
  begin v_amount := round((v ->> 'amount')::numeric, 2); exception when invalid_text_representation or numeric_value_out_of_range then v_amount := null; end;
  if v_amount is null or v_amount = 'NaN' or v_amount <= 0 or v_amount >= 1e16 then raise exception 'Enter an amount above 0'; end if;
  if not exists (select 1 from md.cur c where c.cur_code = upper(v ->> 'currency')) then raise exception 'Choose the currency'; end if;
  insert into ops.return_note (id, tenant_id, shipment_id, kind, note_no, note_on, amount, currency, note) values (v_id, s.tenant_id, s.id, v ->> 'kind', left(v ->> 'no', 100), v_day, v_amount, upper(v ->> 'currency'), left(v ->> 'note', 1000));
  return v_id;
exception when unique_violation then raise exception 'A note with this number is there already';
end $function$;

CREATE OR REPLACE FUNCTION public.fn_open_steps()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := public.current_tenant_id(); v_customs boolean; v_ships boolean; v_store boolean; v_duty boolean; v_cost boolean; v_open jsonb; v_done jsonb;
begin
  if auth.uid() is null or v_t is null or not public.fn_has_work() then return null; end if;
  v_customs := public.fn_module_on(v_t, 'CST') and not public.fn_my_module_off('CST');
  v_ships := ops.fn_may('SHIPMENTS|DUTY', 'SEE'); v_duty := v_customs and ops.fn_may('DUTY', 'SEE'); v_store := v_ships or public.fn_can_work_warehouse();
  v_cost := v_customs and public.fn_module_on(v_t, 'LCM') and not public.fn_my_module_off('LCM') and ops.fn_may('COST', 'SEE');
  with s as (select x.id, x.reference, m.code::text as module, x.status::text as status from public.shipments x join public.modules m on m.id = x.module_id
      where x.tenant_id = v_t and not x.is_request and not x.is_test and x.status::text <> 'CANCELLED' and x.module_id <> all (coalesce(public.fn_my_modules_off(), '{}'))),
    f as (select c.*, s.reference || case when exists (select 1 from cst.customs_file y where y.shipment_id = c.shipment_id and y.id <> c.id) then ' / ' || c.part_no else '' end as ref from cst.customs_file c join s on s.id = c.shipment_id where v_duty and c.tenant_id = v_t and c.closed_at is null),
    now as (select distinct on (i.file_id) i.file_id, t.stage from cst.customs_file_item i join f on f.id = i.file_id join cst.file_step t on t.code = i.step where i.status = 'OPEN' order by i.file_id, t.sort),
    a (kind, step, team, ref, detail, due, page, of) as (
      select 'STORE', n.kind, 'WAREHOUSE', s.reference, null, (select max(q.planned_at)::date from ops.milestone q where q.shipment_id = s.id and q.event_code = case n.kind when 'LOAD' then 'SHIPPER_LOADED' else 'ARRIVAL' end), 'WAREHOUSE', s.id::text
        from s cross join lateral ops.fn_store_step(s.id) n where v_store and s.module in ('LIN', 'LOU', 'FIN') and s.status <> 'COMPLETED' and n.state = 'OPEN'
      union all select 'STORE', 'RECEIVE', 'WAREHOUSE', s.reference, null, null, 'WAREHOUSE', s.id::text from s join ops.warehouse_work w on w.shipment_id = s.id where v_store and s.module in ('LIN', 'FIN') and w.done_at is not null and not w.from_before and goods_services.fn_receipt_waits(s.id)
      union all select 'STORE', 'RELEASE', 'LOGISTICS', s.reference, null, null, 'SHIPMENT', s.id::text from s cross join lateral ops.fn_next_step(s.id) n where v_ships and not v_customs and s.module in ('FIN', 'FOU') and s.status <> 'COMPLETED' and n.state = 'OPEN'
      union all select 'REMIND', case z.state when 'NOTE' then 'RETURN_NOTE' else 'RETURN_SETTLE' end, 'FINANCE', s.reference, null, null, 'SHIPMENT', s.id::text from s join ops.shipment_return r on r.shipment_id = s.id cross join lateral (select ops.fn_return_money_state(s.id) as state) z
        where z.state in ('NOTE', 'SETTLE') and ops.fn_may_return_money(s.id, 'PREPARE')
      union all select 'REMIND', case z.state when 'CHANGED' then 'AUTHORIZE_AGAIN' else 'AUTHORIZE_IMPORT' end, 'CUSTOMS', s.reference, null, null, 'SHIPMENT', s.id::text from s join ops.shipment_plan p on p.shipment_id = s.id cross join lateral cst.fn_authorization(s.id) z
        where v_customs and v_ships and s.module = 'FIN' and s.status <> 'COMPLETED' and z.state <> 'GIVEN' and not exists (select 1 from ops.booking q where q.shipment_id = s.id and q.answered_at is not null) and not ops.fn_shipment_left(s.id)
      union all select 'REMIND', 'DECIDE_HS', 'CUSTOMS', s.reference, null, null, 'SHIPMENT', s.id::text from s where v_duty and exists (select 1 from cst.declaration d join cst.declaration_line l on l.declaration_id = d.id join cst.hs_accepted h on h.line_id = l.id where d.shipment_id = s.id and d.status <> 'CANCELLED' and h.hs_code <> l.hs_code and h.decision is null)
      union all select 'REMIND', case w.why when 'PART' then 'ASK_AUTHORITY' else 'OPEN_AUTHORITY' end, 'CUSTOMS', w.shipment, w.authority || ' · ' || string_agg(distinct coalesce(w.item, w.name), ', '), null, 'AUTHORITY', w.shipment_id::text from cst.fn_authority_open(v_t) w join s on s.id = w.shipment_id where v_duty and s.module = 'FIN' group by w.why = 'PART', w.why, w.shipment, w.authority, w.shipment_id
      union all select 'REMIND', 'START_DECLARATION', 'CUSTOMS', s.reference, null, null, 'DECLARE', s.id::text from s join ops.shipment_handover h on h.shipment_id = s.id and h.goes_to = 'CUSTOMS' where v_duty and s.status <> 'COMPLETED' and not exists (select 1 from cst.fn_ship_declarations(s.id))
      union all select 'REMIND', 'EXIT_EVIDENCE', 'CUSTOMS', f.ref, null, null, 'FILE', f.id::text from f join s on s.id = f.shipment_id left join now n on n.file_id = f.id where s.module = 'FOU' and ops.fn_shipment_left(s.id) and n.stage is distinct from 'RELEASE' and not exists (select 1 from cst.customs_file_item i where i.file_id = f.id and i.step = 'EXIT' and i.status <> 'OPEN')
      union all select 'REMIND', 'TAKE_INTO_STOCK', 'CUSTOMS', s.reference, null, null, 'DECLARE', s.id::text from s join ops.warehouse_work w on w.shipment_id = s.id and w.done_at is not null where v_duty and s.module = 'FIN'
        and exists (select 1 from cst.fn_ship_declarations(s.id) d join cst.declaration_line l on l.declaration_id = d.id where d.status = 'RELEASED' and goods_services.fn_stock_item(core.tenant_org(v_t), l.item_code) and not exists (select 1 from goods_services.lot b where b.declaration_line_id = l.id) and not goods_services.fn_received(s.id, l.item_code))
      union all select 'BACK', c ->> 'kind', 'LOGISTICS', s.reference, concat_ws(' · ', c ->> 'title', c ->> 'why'), null, 'SHIPMENT', s.id::text
        from s cross join lateral jsonb_array_elements(cst.fn_checks_of(s.id)) c where v_customs and v_ships and s.status <> 'COMPLETED' and c ->> 'state' = 'BACK'
          and exists (select 1 from cst.data_check d where d.tenant_id = v_t and not d.ok)
      union all select 'FILE', case when f.route is null then 'ROUTE' else 'REVIEW' end, 'CUSTOMS', f.ref, null, f.due_on, 'FILE', f.id::text from f where f.route is null or f.review = 'ASKED' or f.verdict = 'PENDING' and f.review is null
      union all select 'FILE', 'ZONE_PERMIT', 'CUSTOMS', f.ref, null, f.due_on, 'FILE', f.id::text from f where (cst.fn_is_zone(f.from_place) or cst.fn_is_zone(f.to_place)) and not (select x.submitted from cst.fn_file_facts(f.id) x)
        and not exists (select 1 from cst.zone_permit z where z.file_id = f.id and (z.valid_until is null or z.valid_until >= public.fn_today()))
      union all select 'ITEM', i.step, case t.who when 'BROKER' then 'CUSTOMS' else t.who end, f.ref, null, f.due_on, 'FILE', f.id::text from f join now n on n.file_id = f.id join cst.customs_file_item i on i.file_id = f.id and i.status = 'OPEN' join cst.file_step t on t.code = i.step and t.stage = n.stage
      union all select 'REMIND', 'SETTLE_TAD', 'CUSTOMS', d.declaration_no, null, null, 'TAD', d.id::text from cst.fn_tad_exports(v_t) e join cst.declaration d on d.id = e.declaration_id
        where v_duty and public.fn_module_on(v_t, 'TAD') and not public.fn_my_module_off('TAD') and e.why is null and e.ready > 0 and not exists (select 1 from cst.tad_application_export x join cst.tad_application a on a.id = x.application_id where x.declaration_id = d.id and a.status = 'DRAFT')
      union all select 'REMIND', 'PLACE_GOODS', 'CUSTOMS', s.reference, l.description, null, 'BWH', l.id::text from cst.file_lot l join cst.customs_file c on c.id = l.file_id join s on s.id = c.shipment_id
        where v_duty and public.fn_module_on(v_t, 'BWH') and not public.fn_my_module_off('BWH') and l.tenant_id = v_t and l.place = 'BONDED' and l.earlier_ref is null and cst.fn_lot_live(l) and cst.fn_lot_open(l) > 0 and (select x.released from cst.fn_file_facts(c.id) x) and not exists (select 1 from cst.warehouse_stay q where q.lot_id = l.id)
      union all select 'REMIND', 'COUNT_DECISION', 'CUSTOMS', w.name, c.counted_on::text, null, 'BWH', c.id::text from cst.warehouse_count c join cst.warehouse w on w.id = c.warehouse_id
        where v_duty and public.fn_module_on(v_t, 'BWH') and not public.fn_my_module_off('BWH') and c.tenant_id = v_t and c.closed_at is not null and exists (select 1 from cst.warehouse_count_line n where n.count_id = c.id and n.found <> n.book and n.decision is null)
      union all select 'REMIND', 'PLAN_TRANSIT', 'CUSTOMS', x.ref, null, null, 'TRN', x.file_id::text from cst.fn_transits(v_t) x where v_duty and public.fn_module_on(v_t, 'TRN') and not public.fn_my_module_off('TRN') and x.state <> 'ARRIVED' and x.expected_on is null
      union all select 'REMIND', 'PAY_ASSESSMENT', 'FINANCE', coalesce(d.declaration_no, d.decl_type), (select x.reference from s x where x.id = d.shipment_id), null, 'TAX', d.id::text from cst.declaration d where v_duty and d.tenant_id = v_t and d.direction = 'IMPORT' and d.status = 'ASSESSED'
      union all select 'REMIND', 'USE_INVOICE', 'CUSTOMS', s.reference, i.invoice_no, null, 'DECLARE', s.id::text from s join ops.commercial_invoice i on i.shipment_id = s.id and i.tenant_id = v_t where v_duty and s.module = 'FIN'
        and exists (select 1 from ops.commercial_invoice_line y where y.invoice_id = i.id) and exists (select 1 from cst.fn_ship_declarations(s.id) d where d.status = 'DRAFT')
        and not exists (select 1 from ops.commercial_invoice_line y join cst.declaration_line_invoice x on x.invoice_line_id = y.id join cst.declaration_line l on l.id = x.declaration_line_id join cst.declaration d on d.id = l.declaration_id where y.invoice_id = i.id and d.status <> 'CANCELLED')
      union all select distinct 'REMIND', 'ENTER_COSTS', 'FINANCE', z.consignment_ref, d.declaration_no, null::date, 'COST', z.consignment_ref from goods_services.lot z join cst.declaration_line l on l.id = z.declaration_line_id join cst.declaration d on d.id = l.declaration_id
        where v_cost and z.organization_uid = core.tenant_org(v_t) and z.consignment_ref is not null and d.tenant_id = v_t and d.status = 'RELEASED' and d.released_at > now() - interval '90 days'
          and not exists (select 1 from goods_services.landed_charge c where c.organization_uid = z.organization_uid and c.consignment_ref = z.consignment_ref and c.stage in ('ACCRUED', 'ACTUAL'))
      union all select 'DRAWBACK', 'OPEN_RIGHT', 'FINANCE', r.declaration_no || ' / ' || r.line_no, r.item_code, r.last_day, 'DRAWBACK', r.line_id::text from cst.fn_drawback_rights(v_t) r where v_duty and public.fn_module_on(v_t, 'DRW') and not public.fn_my_module_off('DRW') and r.opened_at is null
      union all select 'DAY', l.kind, case when l.kind in ('CLAIM', 'GUARANTEE', 'RENEWAL', 'DEFERRAL', 'SETTLEMENT', 'COST_ADJUSTMENT', 'YEAR_CLOSE', 'PERIOD_CLOSE', 'PROGRAMME') then 'FINANCE' when l.kind = 'CONTRACT' then 'LOGISTICS' else 'CUSTOMS' end, l.what, null, l.due, 'DAY', l.kind
        from cst.fn_last_days(v_t) l where (v_duty or l.kind = 'CONTRACT' and v_ships) and l.due <= public.fn_today() + 30)
  select coalesce(jsonb_agg(jsonb_build_object('kind', a.kind, 'step', a.step, 'team', a.team, 'ref', a.ref, 'detail', a.detail, 'due', a.due, 'page', a.page, 'of', a.of) order by a.due nulls last, a.ref, a.kind, a.step), '[]') into v_open from (select * from a order by a.due nulls last, a.ref, a.kind, a.step limit 2000) a;
  with s as (select x.id, x.reference from public.shipments x where x.tenant_id = v_t and not x.is_test and x.module_id <> all (coalesce(public.fn_my_modules_off(), '{}'))),
    d (kind, step, team, ref, detail, at, by, page, of) as (
      select 'ITEM', i.step, case t.who when 'BROKER' then 'CUSTOMS' else t.who end, s.reference, i.reference, i.done_at, i.done_by, 'FILE', c.id::text from cst.customs_file_item i join cst.customs_file c on c.id = i.file_id join s on s.id = c.shipment_id join cst.file_step t on t.code = i.step where v_duty and i.status <> 'OPEN' and i.done_at > now() - interval '90 days'
      union all select 'CHECK', k.kind, 'CUSTOMS', coalesce((select s.reference from s where s.id::text = k.subject), (select s.reference from cst.acid q join s on s.id = q.shipment_id where q.id::text = k.subject), (select s.reference from ops.commercial_invoice q join s on s.id = q.shipment_id where q.id::text = k.subject), nullif(split_part(k.subject, ' ', 2), '')), null, k.checked_at, k.checked_by, null, null
        from cst.data_check k where v_duty and k.tenant_id = v_t and k.ok and k.checked_at > now() - interval '90 days'
      union all select 'STORE', w.kind, 'WAREHOUSE', s.reference, null, w.done_at, w.done_by, 'WAREHOUSE', s.id::text from ops.warehouse_work w join s on s.id = w.shipment_id where v_store and w.done_at > now() - interval '90 days'
      union all select 'PERMIT', case when p.ended_at is null then 'ENTERED' else 'ENDED' end, 'CUSTOMS', p.permit_no, p.ended_why, coalesce(p.ended_at, p.created_at), coalesce(p.ended_by, p.created_by), 'PERMIT', p.id::text from cst.permit p where v_customs and v_ships and p.tenant_id = v_t and coalesce(p.ended_at, p.created_at) > now() - interval '90 days')
  select coalesce(jsonb_agg(jsonb_build_object('kind', d.kind, 'step', d.step, 'team', d.team, 'ref', d.ref, 'detail', d.detail, 'at', d.at, 'by', (select u.full_name from public.users u where u.id = d.by), 'page', d.page, 'of', d.of) order by d.at desc, d.ref, d.step), '[]') into v_done from (select * from d order by d.at desc, d.ref, d.step limit 500) d;
  return jsonb_build_object('open', v_open, 'done', v_done, 'permits', v_customs and v_ships);
end $function$;

revoke all on function goods_services.fn_receipt_by_grn(uuid), goods_services.fn_received(uuid, text), ops.fn_return_worth(uuid), ops.fn_may_return_money(uuid, text), ops.fn_return_money_state(uuid) from public, anon, authenticated;
revoke all on function public.fn_return_money(uuid), public.fn_return_note_save(jsonb) from public, anon;
grant execute on function public.fn_return_money(uuid), public.fn_return_note_save(jsonb) to authenticated, service_role;

select public.fn_app_change_note('Shipments', 'The money of a return: on the page of a return, MONEY OF THE RETURN shows what the goods are worth at the prices of the first order and keeps the credit or debit notes with their number, day, amount, and when each was paid or set off. OPEN STEPS reminds of a missing or open note. Used by the cost team, Purchasing, Sales and the managers.');
select public.fn_app_change_note('Shipments', 'An organization without the Customs module brings the goods of an unloaded foreign inbound shipment (FIN) into stock on the page WAREHOUSE with the GRN and lot numbers, like a local inbound shipment (LIN). With Customs they still come from the released declaration, and the same goods never come in twice.');
select public.fn_app_change_note('My MAP', 'An own logistics status that the Portal Super Admin added in SHIPMENT STATUS SETTINGS shows on My MAP too, in the lists and on the card of the shipment, with the status of the app below it. The buttons, the place on the map and the counts stay with the eight statuses of the app.');
