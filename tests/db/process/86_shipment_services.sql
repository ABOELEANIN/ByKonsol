-- THE SERVICE, the second part of THE PLAN (docs/adr/0038): the Logistics team chooses the services of a planned shipment; the Incoterm cost rules of its mode of
-- transport say which ones the organization arranges. The shipments of 84_shipment_plan.sql are planned already: P-FIN by sea, P-HOME, by truck, is made here. All are FCC.
set client_min_messages = warning;
insert into md.flw (tenant_id, row_key, flw_code) select t.id('NILE'), x, x from unnest(array['FIN', 'LIN']) x where not exists (select 1 from md.flw f where f.flw_code = x);
insert into md.svc (tenant_id, row_key, svc_code, svc_name, svc_name_ar) values (t.id('NILE'), 'T1', 'DTRK', 'Truck from the port', 'شاحنة من الميناء'), (t.id('NILE'), 'T2', 'dTRK', 'Truck at home', null),
  (t.id('NILE'), 'T3', 'iPKG', 'Packing', null), (t.id('NILE'), 'T4', 'ILAC', 'Test in a laboratory', null), (t.id('NILE'), 'T5', 'iFUL', 'Fuel surcharge', null);
insert into md.icr (tenant_id, row_key, icr_code, flw_code, svc_code, mot_code, node, fcs, fcc, rule_source) select t.id('NILE'), 'T-' || c || '-' || m, 'T-' || c || '-' || m, f, c, m, n, o, o, r from (values
  ('FIN', 'DTRK', 'LCL', 'PDL', true, 'Incoterms 2020'), ('FIN', 'iPKG', 'LCL', 'POR', false, 'Incoterms 2020'), ('FIN', 'ILAC', 'LCL', null, false, 'Agreed in the contract'),
  ('FIN', 'iFUL', 'FEX', null, false, 'Agreed in the contract'), ('LIN', 'dTRK', 'JMB', 'MAIN', true, 'Incoterms 2020')) v (f, c, m, n, o, r);
create function t.shipment_services(k text) returns jsonb language sql stable as $$ select public.fn_shipment_services(t.id(k)) $$;
create function t.service_of(k text, service text) returns jsonb language sql stable as $$ select e from jsonb_array_elements(t.shipment_services(k) -> 'list') e where e ->> 'key' = service $$;
create function t.choose_services(k text, variadic keys text[]) returns text language sql stable as $$ select format('select public.fn_shipment_services_save(%L, %L)', t.id(k), keys) $$;
create function t.services_chosen(k text) returns text language sql stable as $$ select string_agg(e ->> 'item', ' ' order by e ->> 'item') from jsonb_array_elements(t.shipment_services(k) -> 'chosen') e $$;
create function t.own_services() returns text language sql stable security definer as $$
  select string_agg(g.item_code, ' ' order by g.item_code) from goods_services.goods_services g where g.organization_uid = core.tenant_org(t.id('NILE')) and g.item_code in ('SRV-DTRK', 'SRV-LTRK', 'SRV-IPKG', 'SRV-ILAC', 'SRV-IFUL') $$;
grant execute on all functions in schema t to public;
select t.ship_of('P-HOME', 'LIN');

set role authenticated;
-- ---------- who ----------
select t.as_person('purchaser');
select t.ok('services of a shipment', 'Purchasing reads them and changes none', t.shipment_services('P-FIN') -> 'may' = 'false' and t.service_of('P-FIN', 'S:DTRK') is not null, t.shipment_services('P-FIN')::text);
select t.refused('services of a shipment', 'Purchasing chooses none', t.choose_services('P-FIN', 'S:DTRK'), 'Only the Logistics team');
select t.as_person('other_manager');
select t.ok('services of a shipment', 'another organization sees nothing', t.shipment_services('P-FIN') is null and (select count(*) from ops.shipment_service) = 0);
select t.refused('services of a shipment', 'and chooses nothing', t.choose_services('P-FIN', 'S:DTRK'), 'Shipment not found');

-- ---------- what is offered ----------
select t.as_person('manager');
do $$ begin perform t.do(t.to_plan('P-HOME', 'JMB', 'P-DELTA', 'P-OWN')); end $$;
select t.ok('services of a shipment', 'the Incoterm stands here, with who arranges what', t.shipment_services('P-FIN') -> 'incoterm' @> '{"code": "FCC", "pre": "S", "main": "B"}', (t.shipment_services('P-FIN') -> 'incoterm')::text);
select t.ok('services of a shipment', 'the Incoterm says that the organization arranges one', t.service_of('P-FIN', 'S:DTRK') @> '{"who": "OWN", "move": "PDL", "item": null}', t.shipment_services('P-FIN')::text);
select t.ok('services of a shipment', 'and the vendor another one', t.service_of('P-FIN', 'S:iPKG') @> '{"who": "OTHER", "move": "POR"}');
select t.ok('services of a shipment', 'and that a third one is agreed in the contract', t.service_of('P-FIN', 'S:ILAC') @> '{"who": null, "move": "ALL"}');
select t.ok('services of a shipment', 'a service of another mode of transport is not offered', t.service_of('P-FIN', 'S:iFUL') is null and t.service_of('P-FIN', 'S:dTRK') is null and t.service_of('P-HOME', 'S:dTRK') is not null);
select t.ok('services of a shipment', 'the name comes in the languages of Master Data', t.service_of('P-FIN', 'S:DTRK') #>> '{names,ar}' = 'شاحنة من الميناء');

-- FCA has two places (docs/adr/0046): at the shipper's premises the buyer pays the way to the carrier, at the carrier's premises the vendor does
reset role;
insert into md.icr (tenant_id, row_key, icr_code, flw_code, svc_code, mot_code, node, fcs, fcc, rule_source) values (t.id('NILE'), 'T-PICK', 'T-PICK', 'FIN', 'T-PICK', 'LCL', 'POR', true, false, 'Incoterms 2020');
insert into md.svc (tenant_id, row_key, svc_code, svc_name) values (t.id('NILE'), 'T-PICK', 'T-PICK', 'Truck to the carrier');
select t.ok('services of a shipment', 'under FCC the vendor brings the goods to the carrier', t.service_of('P-FIN', 'S:T-PICK') @> '{"who": "OTHER"}', t.service_of('P-FIN', 'S:T-PICK')::text);
update public.shipments set incoterm = 'FCS' where id = t.id('P-FIN');
select t.ok('services of a shipment', 'under FCS the organization fetches them', t.service_of('P-FIN', 'S:T-PICK') @> '{"who": "OWN"}' and t.shipment_services('P-FIN') -> 'incoterm' @> '{"code": "FCS", "pre": "B", "main": "B"}', (t.shipment_services('P-FIN') -> 'incoterm')::text);
select t.refused('services of a shipment', 'FCA alone does not say which one it is', format('update public.shipments set incoterm = %L where id = %L', 'FCA', t.id('P-FIN')), 'choose FCS (shipper premises) or FCC (carrier premises)');
update public.shipments set incoterm = 'FCC' where id = t.id('P-FIN');
delete from md.icr where row_key = 'T-PICK';
delete from md.svc where row_key = 'T-PICK';
set role authenticated;
select t.as_person('manager');

-- ---------- chosen ----------
select t.refused('services of a shipment', 'a service that does not fit', t.choose_services('P-FIN', 'S:iFUL'), 'Choose the services from the list');
select t.refused('services of a shipment', 'goods are no service', t.choose_services('P-FIN', 'I:NOTHING'), 'Choose the services from the list');
select t.ok('services of a shipment', 'a refused choice leaves nothing in Goods & Services', t.own_services() is null, t.own_services());
do $$ begin perform t.do(t.choose_services('P-FIN', 'S:DTRK', 'S:ILAC')); end $$;
select t.ok('services of a shipment', 'the chosen ones are kept, as services of the organization', t.services_chosen('P-FIN') = 'SRV-DTRK SRV-ILAC' and t.shipment_services('P-FIN') ->> 'at' is not null and t.shipment_services('P-FIN') ->> 'by' is not null, t.shipment_services('P-FIN')::text);
select t.ok('services of a shipment', 'the truck at home and the truck from the port have a code each', t.own_services() = 'SRV-DTRK SRV-IFUL SRV-ILAC SRV-IPKG SRV-LTRK', t.own_services());
select t.ok('services of a shipment', 'now they are offered from Goods & Services, once', t.service_of('P-FIN', 'I:SRV-DTRK') @> '{"who": "OWN", "item": "SRV-DTRK"}' and t.service_of('P-FIN', 'S:DTRK') is null);
do $$ begin perform t.do(t.choose_services('P-FIN', 'I:SRV-DTRK', 'I:SRV-IPKG')); end $$;
select t.ok('services of a shipment', 'another choice replaces the first', t.services_chosen('P-FIN') = 'SRV-DTRK SRV-IPKG', t.services_chosen('P-FIN'));
do $$ begin perform t.do(t.choose_services('P-HOME', 'I:SRV-LTRK')); end $$;
select t.ok('services of a shipment', 'a mainland shipment has its own', t.services_chosen('P-HOME') = 'SRV-LTRK' and t.services_chosen('P-FIN') = 'SRV-DTRK SRV-IPKG');
do $$ begin perform t.do(t.choose_services('P-HOME', variadic '{}')); end $$;
select t.ok('services of a shipment', 'no service at all is a choice too', t.services_chosen('P-HOME') is null and t.shipment_services('P-HOME') ->> 'at' is not null);
do $$ begin perform t.do(t.choose_services('P-HOME', 'I:SRV-LTRK')); end $$;

-- ---------- what is refused later ----------
select t.refused('services of a shipment', 'no service is written past the function', format('update ops.shipment_service set item_code = %L where shipment_id = %L', 'SRV-ILAC', t.id('P-FIN')), 'permission denied');
reset role;
select t.ship_of('P-NEW', 'FIN', 'FCL');
set role authenticated;
select t.refused('services of a shipment', 'before the route is planned', t.choose_services('P-NEW', 'I:SRV-DTRK'), 'Plan the route first');
reset role;
update public.shipments set status = 'CANCELLED' where id = t.id('P-HOME');
set role authenticated;
select t.refused('services of a shipment', 'a closed shipment keeps its services', t.choose_services('P-HOME', 'I:SRV-LTRK'), 'closed');
reset role;

-- ---------- Domestic Express (DEX), a mode of transport of LIN and LOU ----------
select t.ship_of('P-DEX', 'LOU'), t.ship_of('P-ABROAD', 'FOU');
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(t.to_plan('P-DEX', 'DEX', 'P-OWN', 'P-DELTA')); end $$;
select t.ok('domestic express', 'a mainland shipment goes by it', t.plan('P-DEX') ->> 'mot' = 'DEX' and t.legs('P-DEX') = '1/EXPRESS' and t.ref_of('P-DEX') ~ '-LOU-DEX-\d+$', t.legs('P-DEX') || ' ' || t.ref_of('P-DEX'));
select t.refused('domestic express', 'a shipment abroad does not', t.to_plan('P-ABROAD', 'DEX', 'P-OWN', 'P-DELTA', '{"pol": "EGCAI", "pod": "EGALY", "pof": "EGCAI"}'), 'does not fit');
reset role;
select t.ok('domestic express', 'My MAP shows it on the road', (select m.mode from ops.fn_map_shipments(array[t.id('NILE')], null) m where m.shipment_id = t.id('P-DEX')) = 'LAND');
set role authenticated;
select t.as_person('manager');
select t.ok('domestic express', 'and as a courier van', (select x ->> 'truck' from jsonb_array_elements(public.fn_my_map() -> 'shipments') x where x ->> 'id' = t.id('P-DEX')::text) = 'DEX');
reset role;
