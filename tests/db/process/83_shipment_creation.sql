-- THE TRIGGER, step 1 of the four processes (docs/adr/0036): Purchasing creates inbound shipments and Sales outbound ones, from orders that are approved
-- already. One vendor or customer per shipment; one or many orders and goods, each in full or in part.
set client_min_messages = warning;
create function t.goods_of(variadic x text[]) returns jsonb language sql stable as $$ -- 'order line quantity'
  select jsonb_agg(jsonb_build_object('line_id', t.ol(split_part(v, ' ', 1), split_part(v, ' ', 2)::int), 'qty', split_part(v, ' ', 3)::numeric)) from unnest(x) v $$;
create function t.on_ship(ship text) returns text language sql stable security definer as $$
  select string_agg(coalesce(p.order_no, s.order_no) || '/' || coalesce(a.line_no, b.line_no) || '=' || trim_scale(x.quantity), ' ' order by coalesce(p.order_no, s.order_no), coalesce(a.line_no, b.line_no))
  from ops.shipment_line x left join public.purchase_order_lines a on a.id = x.po_line_id left join public.purchase_orders p on p.id = a.order_id
    left join public.sales_order_lines b on b.id = x.so_line_id left join public.sales_orders s on s.id = b.order_id where x.shipment_id = t.id(ship) $$;
create function t.with_whom(ship text) returns uuid language sql stable security definer as $$ select counterparty_id from public.shipments where id = t.id(ship) $$;
create function t.shipments() returns bigint language sql stable security definer as $$ select count(*) from public.shipments $$;
create function t.party_row(kind text, k text) returns jsonb language sql stable as $$ select p from jsonb_array_elements(public.fn_shipment_start_choices() -> kind -> 'parties') p where (p ->> 'id')::uuid = t.id(k) $$;
create function t.create_it(k text, sql text) returns void language plpgsql as $$ begin perform t.keep(k, t.do(sql)::uuid); end $$;
grant execute on all functions in schema t to public;
-- an earlier file put the seller into a second department: here Sales only
delete from public.user_departments x using public.departments d where d.id = x.department_id and x.user_id = t.id('seller') and d.name <> 'Sales';

-- an order of an earlier file: here vendor_m has C-3 only
update public.purchase_orders set status = 'cancelled' where order_no = 'PO-M2';

set role authenticated;
select t.as_person('manager');
do $$ declare v jsonb := jsonb_build_object('stakeholder_id', t.id('vendor_m')); begin
  perform t.o_save('PO', 'C-1', jsonb_build_array(t.o_line(1, 'T-RAW', 100), t.o_line(2, 'T-RAW2', 40)));
  perform t.o_save('PO', 'C-2', jsonb_build_array(t.o_line(1, 'T-RAW', 60)));
  perform t.o_save('PO', 'C-3', jsonb_build_array(t.o_line(1, 'T-RAW', 70)), v);
  perform t.o_save('PO', 'C-4', jsonb_build_array(t.o_line(1, 'T-RAW', 80)));
  perform t.o_save('SO', 'C-S1', jsonb_build_array(t.o_line(1, 'T-FG', 100), t.o_line(2, 'T-FG2', 30)));
  perform t.o_save('SO', 'C-S2', jsonb_build_array(t.o_line(1, 'T-FG', 50)), v);
end $$;
select t.o_withdraw('PO', 'C-4');
select t.as_person('approver');
create temp table before as select t.shipments() as n;
select t.ok('creating a shipment', 'an approved order alone creates no shipment', (select n from before) = t.shipments());

-- ---------- who ----------
select t.as_person('purchaser');
select t.ok('creating a shipment', 'Purchasing may create inbound shipments only', (public.fn_shipment_start_choices() #>> '{PO,may}')::boolean and not (public.fn_shipment_start_choices() #>> '{SO,may}')::boolean and public.fn_shipment_start_choices() #> '{SO,parties}' = '[]');
select t.refused('creating a shipment', 'Purchasing creates no outbound shipment', t.from_sql(t.goods_of('C-S1 1 5'), 't_out'), 'Only Sales and the Logistics Manager');
select t.as_person('seller');
select t.ok('creating a shipment', 'Sales may create outbound shipments only', (public.fn_shipment_start_choices() #>> '{SO,may}')::boolean and not (public.fn_shipment_start_choices() #>> '{PO,may}')::boolean);
select t.refused('creating a shipment', 'Sales creates no inbound shipment', t.from_sql(t.goods_of('C-1 1 5')), 'Only Purchasing and the Logistics Manager');
select t.refused('creating a shipment', 'nor by START A RUN', format('select public.fn_flow_start_manual(%L, null, ''C-1'', ''ILTL'')', t.id('template')), 'Only Purchasing and the Logistics Manager');
select t.as_person('warehouse');
select t.refused('creating a shipment', 'the warehouse creates none, inbound', t.from_sql(t.goods_of('C-1 1 5')), 'Only Purchasing and the Logistics Manager');
select t.refused('creating a shipment', 'the warehouse creates none, outbound', t.from_sql(t.goods_of('C-S1 1 5'), 't_out'), 'Only Sales and the Logistics Manager');
select t.as_person('manager');
select t.ok('creating a shipment', 'the Logistics Manager creates both', (public.fn_shipment_start_choices() #>> '{PO,may}')::boolean and (public.fn_shipment_start_choices() #>> '{SO,may}')::boolean);

-- ---------- with whom ----------
select t.as_person('purchaser');
select t.ok('creating a shipment', 'only vendors with approved goods that are free are offered', (t.party_row('PO', 'vendor_m') ->> 'orders')::int = 1 and (t.party_row('PO', 'vendor_m') ->> 'lines')::int = 1 and t.party_row('PO', 'NILE') is null, public.fn_shipment_start_choices()::text);
select t.refused('creating a shipment', 'goods of two vendors on one shipment', t.from_sql(t.goods_of('C-1 1 5', 'C-3 1 5')), 'one vendor only');
select t.refused('creating a shipment', 'an order whose approval was withdrawn', t.from_sql(t.goods_of('C-4 1 5')), 'was withdrawn');
select t.ok('creating a shipment', 'a refused one leaves nothing', (select n from before) = t.shipments());
select t.ok('creating a shipment', 'the goods of one vendor, or of one order', (select count(*) = 1 and min(l ->> 'order_no') = 'C-3' from jsonb_array_elements(public.fn_order_queue(jsonb_build_object('kind', 'PO', 'party', t.id('vendor_m'))) -> 'lines') l)
  and (select count(*) = 2 and min(l ->> 'order_no') = 'C-1' and max(l ->> 'order_no') = 'C-1' from jsonb_array_elements(public.fn_order_queue(jsonb_build_object('kind', 'PO', 'order', t.id('C-1'))) -> 'lines') l));

-- ---------- how much ----------
do $$ begin perform t.create_it('CS-1', t.from_sql(t.goods_of('C-1 1 30'))); end $$;
select t.ok('creating a shipment', 'part of one line of one order', t.on_ship('CS-1') = 'C-1/1=30', t.on_ship('CS-1'));
select t.ok('creating a shipment', 'it is a shipping request with a number of its own', (select is_request and reference ~ '^[A-Z0-9]{3}-SRQ-[0-9]{4}$' from public.shipments where id = t.id('CS-1')), (select reference from public.shipments where id = t.id('CS-1')));
select t.ok('creating a shipment', 'its counterparty is the vendor of the order', t.with_whom('CS-1') = t.id('DELTA'));
do $$ begin perform t.create_it('CS-2', t.from_sql(t.goods_of('C-1 1 70', 'C-1 2 40', 'C-2 1 10'), 'template', jsonb_build_object('counterparty_id', t.id('vendor_m')))); end $$;
select t.ok('creating a shipment', 'the rest of one order and part of another', t.on_ship('CS-2') = 'C-1/1=70 C-1/2=40 C-2/1=10', t.on_ship('CS-2'));
select t.ok('creating a shipment', 'the vendor of the orders counts, whatever was sent', t.with_whom('CS-2') = t.id('DELTA'));
select t.refused('creating a shipment', 'more than what is left of a line', t.from_sql(t.goods_of('C-2 1 51')), 'Only 50 of this line');
select t.refused('creating a shipment', 'an order of another vendor added later', t.o_ship('C-3', 'CS-1', 5), 'one vendor only');
do $$ begin perform t.do(t.o_ship('C-2', 'CS-1', 5)); end $$;
select t.ok('creating a shipment', 'another order of the same vendor is added later', t.on_ship('CS-1') = 'C-1/1=30 C-2/1=5', t.on_ship('CS-1'));
select t.as_person('seller');
select t.refused('creating a shipment', 'goods of two customers on one shipment', t.from_sql(t.goods_of('C-S1 1 5', 'C-S2 1 5'), 't_out'), 'one customer only');
do $$ begin perform t.create_it('CS-3', t.from_sql(t.goods_of('C-S1 1 100', 'C-S1 2 30'), 't_out', '{"cargo": {"gross_kg": 900, "volume_m3": 3.2}}')); end $$;
select t.ok('creating a shipment', 'requests are counted together, also those of Sales', (select count(distinct reference) = 3 and bool_and(is_request) from public.shipments where id in (t.id('CS-1'), t.id('CS-2'), t.id('CS-3'))));
select t.ok('creating a shipment', 'Sales sends a whole sales order', t.on_ship('CS-3') = 'C-S1/1=100 C-S1/2=30' and t.with_whom('CS-3') = t.id('DELTA'), t.on_ship('CS-3'));
select t.ok('creating a shipment', 'a customer whose goods are all on shipments has nothing of it left to offer', not exists (select 1 from jsonb_array_elements(public.fn_order_queue('{"kind": "SO", "search": "C-S1"}') -> 'lines')));
select t.as_person('other_manager');
select t.refused('creating a shipment', 'another organization ships none of it', t.from_sql(t.goods_of('C-2 1 5')), 'process for this module');
select t.ok('creating a shipment', 'nor is it offered its vendors', t.party_row('PO', 'vendor_m') is null);
reset role;
select t.refused('creating a shipment', 'also straight into the table', format('insert into ops.shipment_order (shipment_id, tenant_id, po_id) values (%L, %L, %L)', t.id('CS-1'), t.id('NILE'), t.id('C-3')), 'one vendor only');

-- ---------- weight and volume of the packing list (docs/adr/0063) ----------
create function t.cargo_of(ship text) returns text language sql stable security definer as $$
  select concat_ws(' ', trim_scale(c.gross_kg), trim_scale(c.net_kg), trim_scale(c.volume_m3), c.packages) from ops.shipment_cargo c where c.shipment_id = t.id(ship) $$;
create function t.from_packed(cargo jsonb) returns text language sql stable as $$ select t.from_sql(t.goods_of('C-2 1 1'), 'template', jsonb_build_object('cargo', cargo)) $$;
grant execute on function t.cargo_of(text), t.from_packed(jsonb) to public;
set role authenticated;
select t.as_person('purchaser');
do $$ begin
  perform t.create_it('CS-P1', t.from_packed('{"gross_kg": 120.5, "net_kg": 110, "volume_m3": 1.8, "packages": 4}'));
  perform t.create_it('CS-P2', t.from_packed('{"volume_m3": 2.1}'));
  perform t.create_it('CS-P3', t.from_packed('{}'));
end $$;
select t.ok('creating a shipment', 'weight, volume and packages go with the request', t.cargo_of('CS-P1') = '120.5 110 1.8 4', t.cargo_of('CS-P1'));
select t.ok('creating a shipment', 'or only what the packing list says', t.cargo_of('CS-P2') = '2.1', t.cargo_of('CS-P2'));
select t.ok('creating a shipment', 'without any of it nothing is written', t.cargo_of('CS-P3') is null and t.cargo_of('CS-1') is null);
select t.ok('creating a shipment', 'those of Sales too', t.cargo_of('CS-3') = '900 3.2', t.cargo_of('CS-3'));
select t.refused('creating a shipment', 'a weight of nothing', t.from_packed('{"gross_kg": 0}'), 'above 0');
select t.refused('creating a shipment', 'half a package', t.from_packed('{"packages": 1.5}'), 'whole number');
select t.refused('creating a shipment', 'more net than gross', t.from_packed('{"gross_kg": 5, "net_kg": 6}'), 'more than the gross weight');
select t.refused('creating a shipment', 'a weight that no shipment has', t.from_packed('{"gross_kg": 99999999999}'), 'too many');
reset role;
