-- FTL, LTL and GRP by road on My MAP (owner, 29 Dec 2026): "FTL are only available on cross border sites in transit to final destinations".
-- A truck never stands in a seaport. It loads at the facility of origin, stands at the cross-border customs site while it is in transit, and
-- ends at its destination facility. A mainland truck drives between the two facilities. Rail, sea and air stay as they were.

-- The crossing on the other side of a border: the nearest one of another country, else the country in "(A – B)"
create function ops.fn_border_twin(p_code text) returns jsonb language sql stable set search_path to '' as $$
  select jsonb_build_object('cc', coalesce(v.cnt_code, c.cnt_code), 'name', coalesce(v.unl_name, c.cnt_name), 'code', v.unl_code)
  from md.unl u
  left join lateral (select w.unl_code, w.unl_name, w.cnt_code from md.unl w
    where w.cross_border and w.cnt_code <> u.cnt_code and w.lat between u.lat - 0.15 and u.lat + 0.15 and w.lon between u.lon - 0.2 and u.lon + 0.2
    order by (w.lat - u.lat) ^ 2 + (w.lon - u.lon) ^ 2 limit 1) v on true
  left join lateral (select n.cnt_code, n.cnt_name from md.cnt n
    where v.unl_code is null and n.cnt_code <> u.cnt_code
      and n.cnt_name ilike nullif(trim(regexp_replace(split_part(substring(u.unl_name from '\((.*)\)\s*$'), ' – ', 2), '\s*\(.*$', '')), '') || '%' limit 1) c on true
  where u.unl_code = p_code and u.cross_border and coalesce(v.cnt_code, c.cnt_code) is not null
$$;
comment on function ops.fn_border_twin(text) is 'Country, name and code of the other side of a border crossing, for the close-up of My MAP';
revoke all on function ops.fn_border_twin(text) from public, anon, authenticated;

create or replace function pg_temp.change(p_fn regprocedure, variadic p_pairs text[]) returns void
language plpgsql as $function$
declare d text := pg_get_functiondef(p_fn); i int;
begin
  for i in 1 .. cardinality(p_pairs) by 2 loop
    if length(d) - length(replace(d, p_pairs[i], '')) <> length(p_pairs[i]) then raise exception '%: % was not found once', p_fn, p_pairs[i]; end if;
    d := replace(d, p_pairs[i], p_pairs[i + 1]);
  end loop;
  execute d;
end $function$;

select pg_temp.change('ops.fn_map_shipments(uuid[], text[])',
  '(coalesce(ud.dryport, false) or coalesce(ud.cross_border, false))) as d_town,',
  '(coalesce(ud.dryport, false) or coalesce(ud.cross_border, false))) as d_town,
      coalesce(uo.seaport or uo.airport, false) as o_port, coalesce(ud.seaport or ud.airport, false) as d_port,',
  '    select a.*,
',
  '    select a.*, a.mode = ''LAND'' and coalesce(a.leg_mode, '''') !~* ''rail'' as road,
',
  '(select k.customs_office from cst.declaration k where k.shipment_id = b.id and k.status <> ''CANCELLED'' and k.direction = b.direction order by k.created_at desc limit 1),',
  'k.customs_office,',
  'case when b.state in (''BOOKED'', ''LOADING'', ''EXPORT_CUSTOMS'') then b.o_code when b.state = ''DELIVERED'' then coalesce(f.code, case when b.d_town then b.d_code end) when b.state <> ''IN_TRANSIT'' then b.d_code end,',
  'pt.code,',
  'case when b.state in (''BOOKED'', ''LOADING'', ''EXPORT_CUSTOMS'') then b.o_lat when b.state = ''DELIVERED'' then coalesce(f.lat, case when b.d_town then b.d_lat end) when b.state <> ''IN_TRANSIT'' then b.d_lat end::float8,',
  'pt.lat::float8,',
  'case when b.state in (''BOOKED'', ''LOADING'', ''EXPORT_CUSTOMS'') then b.o_lon when b.state = ''DELIVERED'' then coalesce(f.lon, case when b.d_town then b.d_lon end) when b.state <> ''IN_TRANSIT'' then b.d_lon end::float8,',
  'pt.lon::float8,',
  'left join ops.shipment_plan pl on pl.shipment_id = b.id and b.state = ''DELIVERED''',
  'left join lateral (select d.customs_office from cst.declaration d where d.shipment_id = b.id and d.status <> ''CANCELLED'' and d.direction = b.direction order by d.created_at desc limit 1) k on true
  left join ops.shipment_plan pl on pl.shipment_id = b.id and (b.state = ''DELIVERED'' or b.road and b.state in (''BOOKED'', ''LOADING'', ''EXPORT_CUSTOMS''))',
  'left join lateral ops.fn_facility_place(pl.destination_site) f on true',
  'left join lateral ops.fn_facility_place(case when b.state = ''DELIVERED'' then pl.destination_site else pl.origin_site end) f on true
  -- the cross-border customs site of a truck: where its declaration is filed, else the crossing of its route
  left join lateral (
    select u.unl_code as code, u.lat, u.lon
    from unnest(case when b.direction = ''IMPORT'' then array[k.customs_office, b.d_code, b.o_code] when b.state = ''ARRIVED'' then array[b.d_code, k.customs_office, b.o_code]
      else array[k.customs_office, b.o_code, b.d_code] end) with ordinality c (code, n) join md.unl u on u.unl_code = c.code
    where b.road and b.direction <> ''LOCAL'' and b.state not in (''BOOKED'', ''LOADING'', ''DELIVERED'') and u.cross_border and u.lat is not null
    order by c.n limit 1) x on true
  -- where it stands: the first of these that is known; without one it is in the list only, or on its way
  left join lateral (
    select v.code, v.lat, v.lon from (values
      (1, x.code, x.lat::float8, x.lon::float8, x.code is not null),
      (2, f.code, f.lat, f.lon, f.lat is not null),
      (3, coalesce(f.code, b.o_code), b.o_lat::float8, b.o_lon::float8, b.state in (''BOOKED'', ''LOADING'', ''EXPORT_CUSTOMS'') and not (b.road and b.o_port)),
      (4, coalesce(f.code, b.d_code), b.d_lat::float8, b.d_lon::float8, case when b.state = ''DELIVERED'' then b.d_town else b.state in (''ARRIVED'', ''AT_CUSTOMS'', ''CLEARED'') and not (b.road and b.d_port) end),
      (5, f.code, null, null, f.code is not null)) v (n, code, lat, lon, known)
    where v.known order by v.n limit 1) pt on true');

select pg_temp.change('public.fn_my_map(uuid, boolean, text[])',
  'coalesce(fp.kind, pp.kind, case when up.seaport', 'coalesce(fp.kind, pp.kind, case when up.cross_border and sh.mode = ''LAND'' then ''CUSTOMS'' when up.seaport',
  'jsonb_build_array(uo.lat, uo.lon, ud.lat, ud.lon) end,',
  'jsonb_build_array(coalesce(fa.lat, uo.lat), coalesce(fa.lon, uo.lon), coalesce(fb.lat, ud.lat), coalesce(fb.lon, ud.lon)) end,',
  '|| jsonb_build_object(''category'',', '|| jsonb_build_object(''border'', case when sh.mode = ''LAND'' and up.cross_border then ops.fn_border_twin(up.unl_code) end, ''category'',',
  'fn_facility_place(case when sh.status = ''DELIVERED'' and length(sh.place_code) = 36', 'fn_facility_place(case when not sh.is_sample and length(sh.place_code) = 36',
  'left join pos on pos.key = sh.carrier_key), ''[]''::jsonb)',
  '-- a truck drives between its two facilities, not between the ports of its towns
      left join ops.shipment_plan tr on tr.shipment_id = sh.shipment_id and not sh.is_sample and sh.mode = ''LAND'' and sh.status = ''IN_TRANSIT'' and sh.place_code is null
        and not exists (select 1 from ops.leg l where l.shipment_id = sh.shipment_id and l.mode ~* ''rail'')
      left join lateral ops.fn_facility_place(tr.origin_site) fa on true
      left join lateral ops.fn_facility_place(tr.destination_site) fb on true
      left join pos on pos.key = sh.carrier_key), ''[]''::jsonb)');

-- The search of My MAP (owner, 29 Dec 2026: "multi words ... contains, even the item codes inside a PO or SO"): 20 words, and a shipment
-- delivered long ago is found by its orders, their lines and its customer or vendor too, not by its own numbers only.
create function ops.fn_order_words(p_shipment uuid) returns text language sql stable set search_path to '' as $$
  with po as (select l.po_line_id as line, null::uuid as orders from ops.shipment_line l where l.shipment_id = p_shipment and l.po_line_id is not null
      union select null, x.po_id from ops.shipment_order x where x.shipment_id = p_shipment and x.po_id is not null),
    so as (select l.so_line_id as line, null::uuid as orders from ops.shipment_line l where l.shipment_id = p_shipment and l.so_line_id is not null
      union select null, x.so_id from ops.shipment_order x where x.shipment_id = p_shipment and x.so_id is not null),
    line as (select o.order_no, l.item_code, l.item_ref, l.item_organization_uid as org, l.description_en, l.description_ar, l.hs_code
        from po join public.purchase_order_lines l on l.id = po.line or l.order_id = po.orders join public.purchase_orders o on o.id = l.order_id
      union select o.order_no, l.item_code, l.item_ref, l.item_organization_uid, l.description_en, l.description_ar, l.hs_code
        from so join public.sales_order_lines l on l.id = so.line or l.order_id = so.orders join public.sales_orders o on o.id = l.order_id)
  select string_agg(concat_ws(' ', line.order_no, line.item_code, line.item_ref, line.description_en, line.description_ar, line.hs_code, g.barcode, g.manufacturer_part_no, g.name_i18n::text), ' ')
  from line left join goods_services.goods_services g on g.organization_uid = line.org and g.item_code = line.item_ref
$$;
comment on function ops.fn_order_words(uuid) is 'The order numbers, item codes and names of the purchase and sales orders of a shipment in one text, for the search of My MAP';
revoke all on function ops.fn_order_words(uuid) from public, anon, authenticated;
select pg_temp.change('ops.fn_map_shipments(uuid[], text[])',
  '(select string_agg(cu.container_no, '' '') from ops.consignment_unit cu where cu.shipment_id = s.id)))',
  '(select string_agg(cu.container_no, '' '') from ops.consignment_unit cu where cu.shipment_id = s.id),
            s.mot_code, (select o.legal_name_en from core.organizations o where o.organization_id = s.counterparty_id), public.fn_equipment_said(s.id), ops.fn_order_words(s.id)))',
  'unnest(p_find[1:8])', 'unnest(p_find[1:20])');
select pg_temp.change('public.fn_map_order_search(text[], uuid, text)', 'unnest(p_words[1:8])', 'unnest(p_words[1:20])',
  '
      and (s.status <> ''COMPLETED'' or coalesce(s.completed_at, s.updated_at) > now() - interval ''30 days'')', '');

-- the list of shipments names the shipper and the consignee, as My MAP does (owner, 29 Dec 2026)
select pg_temp.change('public.fn_shipment_board(text, text, text, integer)',
  's.mot_code, s.port_of_loading,', 's.mot_code, s.consignee_id, s.port_of_loading,',
  '''party'', k.party,', '''party'', k.party, ''shipper'', case when k.module in (''FIN'', ''LIN'') then k.party else me.own end,
        ''consignee'', coalesce((select o.legal_name_en from core.organizations o where o.organization_id = k.consignee_id), case when k.module in (''FIN'', ''LIN'') then me.own else k.party end),',
  '      from k
', '      from k cross join (select (select o.legal_name_en from core.organizations o where o.organization_id = v_t) as own) me
');

select public.fn_app_change_note('My MAP', 'On My MAP (/my-map) a truck (FTL, LTL, GRP) never stands in a seaport. It loads at its facility of origin, stands at the cross-border customs site while it is in transit, with the cargo inside the truck in the close-up, and ends at its destination facility. A mainland truck drives between its two facilities. When neither the cross-border site nor the facility is known, it is in the list only and its card says so.');
select public.fn_app_change_note('Shipments', 'In the shipment lists (/shipments, /my-map) each fact has its own line: shipment number, equipment, shipper, consignee, route, storage, demurrage. The page of a shipment and THE LOAD show the equipment on the line under the number.');
select public.fn_app_change_note('My MAP', 'The filters of My MAP (/my-map) have Equipment: every type of container (20GP, 40HC and the others) and truck (TMN, DBB, JMB, JMC, TRO, TRC), CBM and KGM. A type that no shipment has now is grey.');
select public.fn_app_change_note('My MAP', 'The search of My MAP (/my-map) takes up to 20 words, with spaces or commas between them. A shipment is shown when it has all of them, each as a part of a text: its numbers, equipment, parties, ports and goods, and the order numbers, item codes and names of its PO and SO lines, also when it was delivered long ago. Delivered shipments come last in the list.');
