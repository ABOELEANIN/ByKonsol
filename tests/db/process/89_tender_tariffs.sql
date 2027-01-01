-- Tariffs and contracted rates (docs/adr/0061): a price can be for some modes of transport, a truck or a step of weight, a country or a product.
-- P-FIN is a request by OLCL (86_shipment_services.sql); W-CONTRACT and t.price come from 39_landed_ways.sql.
set client_min_messages = warning;
select t.keep('C-AUTH', gen_random_uuid());
insert into ops.contract (id, tenant_id, party_kind, party_name, contract_no, valid_from, currency, is_tariff) values (t.id('C-AUTH'), t.id('NILE'), 'AUTHORITY', 'Test Port Authority', 'TA-1', '2020-01-01', 'EGP', true);
create function t.fits(more text) returns boolean language plpgsql security definer as $$ declare v uuid; r boolean; begin
  execute format('insert into ops.contract_price (tenant_id, contract_id, charge_code, basis, price, mot_codes, freight_code, country_code, product_code) select %L, %L, ''T_TRUCK'', x.basis, 7, x.mot_codes, x.freight_code, x.country_code, x.product_code
    from jsonb_populate_record(null::ops.contract_price, %L) x returning id', t.id('NILE'), t.id('C-AUTH'), '{"basis": "CONSIGNMENT"}'::jsonb || more::jsonb) into v;
  r := exists (select 1 from ops.fn_shipment_prices(t.id('P-FIN')) p where p.id = v);
  delete from ops.contract_price where id = v; return r; end $$;
create function t.product_of(k text) returns text language sql stable security definer as $$ select coalesce(i.item_ref, i.item_code) from ops.shipment_line l join public.purchase_order_lines i on i.id = l.po_line_id where t.id(k) in (l.shipment_id, l.request_id) and coalesce(i.item_ref, i.item_code) is not null limit 1 $$;
grant execute on all functions in schema t to public;
select t.ok('tariffs', 'a price without a limit fits every shipment', t.fits('{}'));
select t.ok('tariffs', 'a price for its mode of transport fits, one for another mode does not', t.fits('{"mot_codes": ["OFCL", "OLCL"]}') and not t.fits('{"mot_codes": ["OFCL"]}'));
select t.ok('tariffs', 'the same for the country the goods come from', t.fits(jsonb_build_object('country_code', ops.fn_request_country(t.id('P-FIN')))::text) and not t.fits('{"country_code": "FJ"}'), ops.fn_request_country(t.id('P-FIN')));
select t.ok('tariffs', 'and for a product', not t.fits('{"product_code": "NOT-ON-IT"}') and (t.product_of('P-FIN') is null or t.fits(jsonb_build_object('product_code', t.product_of('P-FIN'))::text)), t.product_of('P-FIN'));
select t.ok('tariffs', 'a weight falls into one step only', ops.fn_in_step('<10KGM', '{FEXP}', 7) and not ops.fn_in_step('<10KGM', '{FEXP}', 10) and (select count(*) = 1 from ops.freight_type f where f.mot_code = 'FEXP' and f.basis = 'KG' and ops.fn_in_step(f.code, '{FEXP}', 7)));

set role authenticated;
select t.as_person('manager');
select t.refused('tariffs', 'a price per truck names the truck', t.price('TRUCK', 3000), 'Choose the truck');
select t.refused('tariffs', 'a truck that does not exist', t.price('TRUCK', 3000, '{"freight_code": "ZZZ"}'), 'does not belong to the mode');
select t.refused('tariffs', 'a step of another mode', t.price('KG', 5, '{"mot_codes": ["DEXP"], "freight_code": "NONE"}'), 'does not belong to the mode');
select t.refused('tariffs', 'a mode that does not exist', t.price('CONSIGNMENT', 5, '{"mot_codes": ["ZZZ"]}'), 'Choose the mode');
select t.refused('tariffs', 'a country that does not exist', t.price('CONSIGNMENT', 5, '{"country_code": "ZZ"}'), 'country code does not exist');
select t.refused('tariffs', 'a product that does not exist', t.price('CONSIGNMENT', 5, '{"product_code": "NOT-THERE"}'), 'product does not exist');
do $$ begin perform t.do(t.price('TRUCK', 3000, '{"freight_code": "TRGCDV-AX03", "country_code": "tr", "mot_codes": ["OLCL", "OFCL"]}')); end $$;
select t.ok('tariffs', 'the page of the contracts shows it, with its truck, country and modes', exists (select 1 from jsonb_array_elements(public.fn_contracts()) c, jsonb_array_elements(c -> 'prices') p where p @> '{"basis": "TRUCK", "price": 3000, "code": "TRGCDV-AX03", "country": "TR", "mots": ["OFCL", "OLCL"]}'));
select t.ok('tariffs', 'an authority is a party of its own', exists (select 1 from jsonb_array_elements(public.fn_contracts()) c where c ->> 'party_kind' = 'AUTHORITY' and (c ->> 'is_tariff')::boolean));
select t.ok('tariffs', 'the form offers the steps of weight; the vehicles come from their own window', (public.fn_lcm_home() -> 'sizes') @> '[{"mot": "FEXP", "basis": "KG"}]' and not (public.fn_lcm_home() -> 'sizes') @> '[{"basis": "TRUCK"}]');
select t.as_person('purchaser');
select t.ok('tariffs', 'who may not see prices sees none on the page', not exists (select 1 from jsonb_array_elements(coalesce(public.fn_contracts(), '[]')) c, jsonb_array_elements(c -> 'prices') p));
select t.as_person('other_manager');
select t.ok('tariffs', 'nor does another organization', not exists (select 1 from jsonb_array_elements(coalesce(public.fn_contracts(), '[]')) c where c ->> 'party_name' = 'Test Port Authority'));
reset role;
