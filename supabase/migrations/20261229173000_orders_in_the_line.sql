-- An opened line of SHIPMENTS shows its orders with their goods, and the line says the country of the vendor or customer (docs/adr/0054).
set local lock_timeout = '3s';

-- Without prices: these stand on the order itself
create function public.fn_shipment_order_details(p_shipment uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'no', o.order_no, 'date', o.order_date, 'incoterm', o.incoterm, 'notes', nullif(btrim(o.notes), ''), 'cancelled', o.status = 'cancelled', 'lines', g.lines) order by o.order_no, o.id)
    from (select p.id, p.order_no, p.order_date, p.incoterm, p.notes, p.status::text as status from ops.shipment_order k join public.purchase_orders p on p.id = k.po_id where k.shipment_id = s.id
      union select p.id, p.order_no, p.order_date, p.incoterm, p.notes, p.status::text from ops.shipment_order k join public.sales_orders p on p.id = k.so_id where k.shipment_id = s.id) o
      cross join lateral (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'line_no', l.line_no, 'item_code', l.item_code, 'description', coalesce(l.description, i.description), 'names', goods_services.names(i.organization_uid, i.item_code, i.name_i18n),
            'hs', coalesce(nullif(l.hs_code, ''), i.hs_code), 'uom', l.uom, 'ordered', l.qty, 'qty', x.quantity, 'kg', x.gross_kg, 'm3', x.volume_m3) order by l.line_no, x.id), '[]') as lines
          from ops.shipment_line x join lateral (select a.order_id, a.line_no, a.item_code, coalesce(a.description_en, a.description_ar) as description, a.hs_code, a.uom, a.qty from public.purchase_order_lines a where a.id = x.po_line_id
              union all select a.order_id, a.line_no, a.item_code, coalesce(a.description_en, a.description_ar), a.hs_code, a.uom, a.qty from public.sales_order_lines a where a.id = x.so_line_id) l on l.order_id = o.id
            left join goods_services.goods_services i on i.organization_uid = core.tenant_org(s.tenant_id) and i.item_code = goods_services.norm_code(l.item_code)
          where x.shipment_id = s.id) g), '[]')
  from public.shipments s where s.id = p_shipment and not public.fn_shipment_module_off(s.id) and (public.is_platform_admin() or s.tenant_id = public.current_tenant_id() or s.tenant_id = any (coalesce(public.fn_director_companies(), '{}'::uuid[])))
$$;
comment on function public.fn_shipment_order_details(uuid) is 'The orders of a shipment or shipping request with their goods, for its line in SHIPMENTS; without prices';
revoke all on function public.fn_shipment_order_details(uuid) from public, anon;
grant execute on function public.fn_shipment_order_details(uuid) to authenticated;

do $do$ declare r record; v text; begin
  for r in select * from (values
    ('public.fn_shipment_board(text,text,text,integer)', 'c.legal_name_en as party,', 'c.legal_name_en as party, c.country_code::text as country,'),
    ('public.fn_shipment_board(text,text,text,integer)', '''party'', k.party,', '''party'', k.party, ''country'', k.country,')
  ) x (fn, was, now) loop
    v := pg_get_functiondef(r.fn::regprocedure);
    if length(v) - length(replace(v, r.was, '')) <> length(r.was) then raise exception '%: % was not found once', r.fn, r.was; end if;
    execute replace(v, r.was, r.now);
  end loop;
end $do$;

select public.fn_app_change_note('Shipments', 'On the page /shipments each line shows the country of the vendor or customer beside its name. An opened line shows its orders above the card to work on: order date, Incoterm, notes and the goods with their quantity, without prices; each order opens and closes. Only the Portal Super Admin, the Portal Admin, the Logistics Director and the Logistics Manager can open a whole shipping request; the others plan its movement, services and tender under its line. The card THE SHIPMENT shows the picture of its mode of transport.');
