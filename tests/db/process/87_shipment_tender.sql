-- THE TENDER, the third part of THE PLAN (docs/adr/0039): each service has a contract, a tariff or a spot quote; spot quotes are asked in a tender with a number, from at
-- most five service providers that work with the mode of transport. P-FIN (OLCL to EGALY, services SRV-DTRK and SRV-IPKG) comes from 86_shipment_services.sql.
set client_min_messages = warning;
create function t.tender(k text) returns jsonb language sql stable as $$ select public.fn_shipment_tender(t.id(k)) $$;
create function t.rated(k text, item text) returns jsonb language sql stable as $$ select e from jsonb_array_elements(t.tender(k) -> 'services') e where e ->> 'item' = rated.item $$;
create function t.rate_services(k text, p jsonb) returns text language sql stable as $$ select format('select public.fn_shipment_rates_save(%L, %L)', t.id(k), p) $$;
create function t.make_tender(k text, items text[], providers text[]) returns text language sql stable as $$ select format('select public.fn_tender_create(%L, %L, %L)', t.id(k), items, array(select t.id(x) from unnest(providers) x)) $$;
create function t.provider(k text, role text default 'LSP') returns void language plpgsql security definer as $$ declare r uuid; begin
  perform t.keep(k, core.org_create(k, (300000000 + ascii(right(k, 1)))::text, 'EG'));
  insert into public.partner_relationships (tenant_id, partner_org_id, approval_status, is_active) values (t.id('NILE'), t.id(k), 'approved', true);
  select id into r from public.partner_relationships where tenant_id = t.id('NILE') and partner_org_id = t.id(k);
  insert into public.relationship_roles (relationship_id, tenant_id, role_type, is_active) values (r, t.id('NILE'), role, true);
  perform t.keep('rel ' || k, r); end $$;
create function t.offered_providers(k text) returns text language sql stable as $$ select string_agg(e ->> 'name' || case when (e ->> 'set')::boolean then '' else '?' end, ' ' order by e ->> 'name') from jsonb_array_elements(t.tender(k) -> 'providers') e $$;
grant execute on all functions in schema t to public;
insert into core.org_role_type (code, label_en, role_group) values ('LSP', 'Logistics service provider', 'SERVICE'), ('CRR', 'Carrier', 'SERVICE'), ('BRK', 'Customs broker', 'SERVICE') on conflict do nothing;
update core.org_role_type set partner_role = true where code in ('LSP', 'CRR', 'BRK');
select t.provider('T-SEA'), t.provider('T-AIR'), t.provider('T-NEW', 'CRR'), t.provider('T-4', 'BRK'), t.provider('T-5'), t.provider('T-6');
insert into goods_services.charge_type (organization_uid, charge_code, name_ar, name_en, behaviour, basis, effective_from, service_code) values (core.tenant_org(t.id('NILE')), 'T_TRUCK', 'شاحنة', 'Truck', 'APPORTIONED', 'VALUE', '2020-01-01', 'SRV-DTRK');
select t.keep('C-GOOD', gen_random_uuid()), t.keep('C-PORT', gen_random_uuid()), t.keep('C-OLD', gen_random_uuid());
insert into ops.contract (id, tenant_id, party_kind, party_name, contract_no, valid_from, valid_to, currency) values (t.id('C-GOOD'), t.id('NILE'), 'CARRIER', 'Good Trucks', 'GT-1', '2020-01-01', null, 'EGP'),
  (t.id('C-PORT'), t.id('NILE'), 'CARRIER', 'Other Port', null, '2020-01-01', null, 'EGP'), (t.id('C-OLD'), t.id('NILE'), 'CARRIER', 'Old Trucks', null, '2020-01-01', '2020-12-31', 'EGP');
insert into ops.contract_price (tenant_id, contract_id, charge_code, basis, price, port_code) values (t.id('NILE'), t.id('C-GOOD'), 'T_TRUCK', 'CONSIGNMENT', 1500, 'EGALY'), (t.id('NILE'), t.id('C-PORT'), 'T_TRUCK', 'CONSIGNMENT', 900, 'EGSOK'), (t.id('NILE'), t.id('C-OLD'), 'T_TRUCK', 'CONSIGNMENT', 100, null);

set role authenticated;
-- ---------- contract, tariff or spot ----------
select t.as_person('manager');
select t.ok('tender of a shipment', 'only a contract of today and of its port covers a service', jsonb_array_length(t.rated('P-FIN', 'SRV-DTRK') -> 'rates') = 1 and t.rated('P-FIN', 'SRV-DTRK') @> '{"way": null, "rates": [{"way": "CONTRACT", "no": "GT-1", "prices": [{"price": 1500, "currency": "EGP"}]}]}', t.rated('P-FIN', 'SRV-DTRK')::text);
select t.ok('tender of a shipment', 'and another service has none', t.rated('P-FIN', 'SRV-IPKG') -> 'rates' = '[]');
select t.refused('tender of a shipment', 'every service needs an answer', t.rate_services('P-FIN', '{"SRV-DTRK": "SPOT"}'), 'for every service');
select t.refused('tender of a shipment', 'a contract that does not cover it', t.rate_services('P-FIN', jsonb_build_object('SRV-DTRK', t.id('C-OLD'), 'SRV-IPKG', 'SPOT')), 'does not cover');
do $$ begin perform t.do(t.rate_services('P-FIN', jsonb_build_object('SRV-DTRK', t.id('C-GOOD'), 'SRV-IPKG', 'SPOT'))); end $$;
select t.ok('tender of a shipment', 'the answers are kept', t.rated('P-FIN', 'SRV-DTRK') @> '{"way": "CONTRACT", "used": {"party": "Good Trucks"}}' and t.rated('P-FIN', 'SRV-IPKG') ->> 'way' = 'SPOT');
select t.refused('tender of a shipment', 'a contracted service is not tendered', t.make_tender('P-FIN', '{SRV-DTRK}', '{T-SEA}'), 'needs a spot quote');
do $$ begin perform t.do(t.rate_services('P-FIN', '{"SRV-DTRK": "SPOT", "SRV-IPKG": "SPOT"}')); end $$;
select t.ok('tender of a shipment', 'a contract is overridden to spot, for this shipment only', t.rated('P-FIN', 'SRV-DTRK') @> '{"way": "SPOT", "contract": null}' and (select count(*) from ops.contract_price where contract_id = t.id('C-GOOD')) = 1);
select t.as_person('purchaser');
select t.ok('tender of a shipment', 'Purchasing reads it without prices and changes nothing', t.tender('P-FIN') @> '{"may": false, "providers": []}' and t.rated('P-FIN', 'SRV-DTRK') #>> '{rates,0,no}' = 'GT-1' and t.rated('P-FIN', 'SRV-DTRK') #>> '{rates,0,prices}' is null, t.rated('P-FIN', 'SRV-DTRK')::text);
reset role;
set session_replication_role = replica;
update public.users set portal_role = 'stakeholder_admin' where id = t.id('purchaser');
set session_replication_role = origin;
set role authenticated;
select t.ok('tender of a shipment', 'an External Admin sees no price of a contract either', public.me_role()::text = 'stakeholder_admin' and t.rated('P-FIN', 'SRV-DTRK') #>> '{rates,0,no}' = 'GT-1' and t.rated('P-FIN', 'SRV-DTRK') #>> '{rates,0,prices}' is null and (select count(*) from ops.contract_price) = 0, t.rated('P-FIN', 'SRV-DTRK')::text);
reset role;
set session_replication_role = replica;
update public.users set portal_role = 'stakeholder_user' where id = t.id('purchaser');
set session_replication_role = origin;
set role authenticated;
select t.refused('tender of a shipment', 'Purchasing chooses no rate', t.rate_services('P-FIN', '{}'), 'Only the Logistics team');
select t.refused('tender of a shipment', 'Purchasing makes no tender', t.make_tender('P-FIN', '{SRV-DTRK}', '{T-SEA}'), 'Only the Logistics team');
select t.refused('tender of a shipment', 'nor sets modes of transport', format('select public.fn_provider_modes_save(%L, %L)', t.id('rel T-SEA'), '{OLCL}'), 'Only the Logistics team');
select t.as_person('other_manager');
select t.ok('tender of a shipment', 'another organization sees nothing', t.tender('P-FIN') is null and public.fn_provider_modes(t.id('rel T-SEA')) is null);
select t.refused('tender of a shipment', 'and makes no tender', t.make_tender('P-FIN', '{SRV-DTRK}', '{T-SEA}'), 'Shipment not found');

-- ---------- service providers by mode of transport ----------
select t.as_person('manager');
select t.refused('tender of a shipment', 'a mode of transport that does not exist', format('select public.fn_provider_modes_save(%L, %L)', t.id('rel T-SEA'), '{ZZZ}'), 'Choose the mode');
do $$ begin perform public.fn_provider_modes_save(t.id('rel T-SEA'), '{OLCL,OFCL}'), public.fn_provider_modes_save(t.id('rel T-AIR'), '{APAX,OLCL}'), public.fn_provider_modes_save(t.id('rel T-AIR'), '{APAX}'); end $$;
select t.ok('tender of a shipment', 'the modes of a service provider are kept', public.fn_provider_modes(t.id('rel T-SEA')) - 'carrier' = '{"may": true, "provider": true, "modes": ["OFCL", "OLCL"]}' and public.fn_provider_modes(t.id('rel T-AIR')) -> 'modes' = '["APAX"]');
select t.ok('tender of a shipment', 'those of the mode are offered, those without a setting are marked', t.offered_providers('P-FIN') like '%T-4? T-5? T-6? T-NEW? T-SEA%' and t.offered_providers('P-FIN') not like '%T-AIR%', t.offered_providers('P-FIN'));

-- ---------- the tender ----------
select t.refused('tender of a shipment', 'no service', t.make_tender('P-FIN', '{}', '{T-SEA}'), 'at least one service for');
select t.refused('tender of a shipment', 'nobody to ask', t.make_tender('P-FIN', '{SRV-DTRK}', '{}'), 'at least one service provider');
select t.refused('tender of a shipment', 'a provider of another mode', t.make_tender('P-FIN', '{SRV-DTRK}', '{T-AIR}'), 'providers from the list');
do $$ begin perform t.do(format('select public.fn_provider_modes_save(%L, %L)', t.id('rel T-AIR'), '{APAX,OLCL}')); end $$;
select t.refused('tender of a shipment', 'six providers', t.make_tender('P-FIN', '{SRV-DTRK}', '{T-SEA,T-AIR,T-NEW,T-4,T-5,T-6}'), 'five service providers at most');
do $$ begin perform t.do(t.make_tender('P-FIN', '{SRV-DTRK}', '{T-SEA,T-AIR,T-NEW,T-4,T-5}')); perform t.do(t.make_tender('P-FIN', '{SRV-IPKG}', '{T-SEA}')); end $$;
select t.ok('tender of a shipment', 'each tender has the next number of the organization', t.tender('P-FIN') #>> '{tenders,0,no}' ~ '^[A-Z0-9]{3}-TND-0002$' and t.tender('P-FIN') #>> '{tenders,1,no}' ~ '-TND-0001$' and t.rated('P-FIN', 'SRV-DTRK') ->> 'tender' ~ '-0001$', (t.tender('P-FIN') -> 'tenders')::text);
select t.ok('tender of a shipment', 'with its services and its providers in the order chosen', t.tender('P-FIN') #> '{tenders,1,providers}' = '["T-SEA", "T-AIR", "T-NEW", "T-4", "T-5"]' and t.tender('P-FIN') #>> '{tenders,1,services,0,item}' = 'SRV-DTRK');
select t.refused('tender of a shipment', 'one open tender for a service', t.make_tender('P-FIN', '{SRV-DTRK}', '{T-SEA}'), 'cancel the tender first');
select t.refused('tender of a shipment', 'a tendered service gets no contract', t.rate_services('P-FIN', jsonb_build_object('SRV-DTRK', t.id('C-GOOD'), 'SRV-IPKG', 'SPOT')), 'cancel the tender first');
select t.refused('tender of a shipment', 'and stays on the shipment', t.choose_services('P-FIN', 'I:SRV-IPKG'), 'cancel the tender first');
select t.refused('tender of a shipment', 'the mode of transport stays too', t.to_plan('P-FIN', 'OFCL', 'P-DELTA', 'P-OWN', '{"pol": "EGSOK", "pod": "EGALY", "pof": "EGALY"}'), 'cancel the tender first');
do $$ begin perform t.do(format('select public.fn_tender_cancel(%L, %L)', t.id('P-FIN'), t.tender('P-FIN') #>> '{tenders,1,id}')); end $$;
select t.refused('tender of a shipment', 'a tender is cancelled once', format('select public.fn_tender_cancel(%L, %L)', t.id('P-FIN'), t.tender('P-FIN') #>> '{tenders,1,id}'), 'not open any more');
do $$ begin perform t.do(t.make_tender('P-FIN', '{SRV-DTRK}', '{T-SEA}')); end $$;
select t.ok('tender of a shipment', 'after that the service is tendered again, under a new number', t.rated('P-FIN', 'SRV-DTRK') ->> 'tender' ~ '-0003$' and jsonb_array_length(t.tender('P-FIN') -> 'tenders') = 3);
select t.refused('tender of a shipment', 'nothing is written past the functions', 'update ops.tender set tender_no = ''X''', 'permission denied');
reset role;

-- ---------- a tariff, and a contract that is deleted ----------
insert into md.svc (tenant_id, row_key, svc_code, svc_name) select t.id('NILE'), 'T-DSTG', 'DSTG', 'Storage' where not exists (select 1 from md.svc where svc_code = 'DSTG');
update goods_services.goods_services_service g set svc_row_key = m.row_key, svc_tenant_id = m.tenant_id from md.svc m where m.svc_code = 'DSTG' and g.organization_uid = core.tenant_org(t.id('NILE')) and g.item_code = 'SRV-ILAC';
insert into ops.shipment_service (shipment_id, tenant_id, organization_uid, item_code) values (t.id('P-FIN'), t.id('NILE'), core.tenant_org(t.id('NILE')), 'SRV-ILAC');
select t.keep('C-PUBLIC', gen_random_uuid());
insert into ops.contract (id, party_kind, party_name, valid_from, currency) values (t.id('C-PUBLIC'), 'PORT', 'Published port', '2020-01-01', 'EGP');
insert into ops.tariff_line (contract_id, svc_code, port_code, free_days) values (t.id('C-PUBLIC'), 'DSTG', 'EGALY', 5);
set role authenticated;
do $$ begin perform t.do(t.rate_services('P-FIN', jsonb_build_object('SRV-DTRK', 'SPOT', 'SRV-IPKG', 'SPOT', 'SRV-ILAC', t.id('C-PUBLIC')))); end $$;
select t.ok('tender of a shipment', 'a published tariff covers the storage at the port', t.rated('P-FIN', 'SRV-ILAC') @> '{"way": "TARIFF", "used": {"party": "Published port"}}', t.rated('P-FIN', 'SRV-ILAC')::text);
reset role;
delete from ops.contract where id = t.id('C-PUBLIC');
set role authenticated;
select t.keep('C-TARIFF', public.fn_contract_save(null, '{"party_kind": "OTHER", "party_name": "Customs house", "valid_from": "2020-01-01", "currency": "EGP", "is_tariff": true, "lines": []}'));
reset role;
insert into ops.contract_price (tenant_id, contract_id, charge_code, basis, price) values (t.id('NILE'), t.id('C-TARIFF'), 'T_TRUCK', 'CONSIGNMENT', 5000);
set role authenticated;
select t.ok('tender of a shipment', 'the fee of an authority is a tariff with its price', exists (select 1 from jsonb_array_elements(t.rated('P-FIN', 'SRV-DTRK') -> 'rates') r where r @> jsonb_build_object('way', 'TARIFF', 'own', true, 'contract', t.id('C-TARIFF')) and (r #>> '{prices,0,price}')::numeric = 5000), t.rated('P-FIN', 'SRV-DTRK')::text);
do $$ begin perform public.fn_contract_save(t.id('C-TARIFF'), '{"party_kind": "OTHER", "party_name": "Customs", "valid_from": "2020-01-01", "currency": "EGP", "lines": []}'); end $$;
select t.ok('tender of a shipment', 'a tariff stays one when other things of it change', exists (select 1 from jsonb_array_elements(public.fn_contracts()) c where c ->> 'party_name' = 'Customs' and (c ->> 'is_tariff')::boolean));
select t.ok('tender of a shipment', 'each service has the node it has in THE SERVICE', (select count(*) > 0 and bool_and(s ->> 'move' = c ->> 'move') from jsonb_array_elements(t.tender('P-FIN') -> 'services') s join jsonb_array_elements(public.fn_shipment_services(t.id('P-FIN')) -> 'chosen') c on c ->> 'item' = s ->> 'item') and t.rated('P-FIN', 'SRV-DTRK') ->> 'move' <> 'ALL', t.rated('P-FIN', 'SRV-DTRK')::text);
reset role;
delete from ops.contract where id = t.id('C-TARIFF');
set role authenticated;
select t.ok('tender of a shipment', 'without its contract the service is undecided again', t.rated('P-FIN', 'SRV-ILAC') ->> 'way' is null and t.rated('P-FIN', 'SRV-ILAC') is not null);
reset role;
