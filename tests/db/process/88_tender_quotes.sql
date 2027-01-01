-- THE TENDER, second part (docs/adr/0040): preferred carriers among the approved ones, 8, 24 or 48 hours to respond, and the answer of a service provider in its portal.
-- P-FIN has an open tender for SRV-IPKG to T-SEA and one for SRV-DTRK to T-SEA (87_shipment_tender.sql); the second goes to T-SEA and T-4 here.
set client_min_messages = warning;
create function t.person(k text, org text) returns void language plpgsql security definer as $$ begin
  insert into t.ids values (k, md5(k)::uuid);
  insert into auth.users (id, email, aud, role) values (t.id(k), k || '@example.com', 'authenticated', 'authenticated');
  insert into public.users (id, tenant_id, role, full_name, email, username, portal_role) values (t.id(k), t.id(org), 'ADMIN', k, k || '@example.com', k, 'stakeholder_admin'); end $$;
select t.person('sea_person', 'T-SEA'), t.person('four_person', 'T-4'), t.person('air_person', 'T-AIR');
create function t.tender_of(k text, item text) returns uuid language sql stable security definer as $$ select x.id from ops.tender x join ops.tender_service y on y.tender_id = x.id where x.shipment_id = t.id(k) and y.item_code = item and x.status = 'OPEN' $$;
create function t.send(k text, item text, choice text, carriers text[], hours int, types text[] default '{<02CBM,>10CBM}') returns text language sql stable security definer as $$ select format('select public.fn_tender_send(%L, %L, %L, %L, %s, %L)', t.id(k), t.tender_of(k, item), choice, array(select t.id(x) from unnest(carriers) x), coalesce(hours::text, 'null'), types) $$;
create function t.quote(item text, p jsonb) returns text language sql stable security definer as $$ select format('select public.fn_tender_quote_submit(%L, %L)', t.tender_of('P-FIN', item), p) $$;
create function t.carrier_offer(carrier text, more jsonb default '{}') returns jsonb language sql stable security definer as $$ select jsonb_build_object('carrier', t.id(carrier), 'departs', current_date + 3, 'days', '21', 'free', '14', 'prices', '{"SRV-DTRK": {"<02CBM": "150.50", ">10CBM": "120"}}'::jsonb) || more $$;
create function t.answer_of(ref text, offers jsonb, more jsonb default '{}') returns jsonb language sql stable as $$ select jsonb_build_object('ref', ref, 'currency', 'USD', 'until', current_date + 30, 'offers', offers) || more $$;
create function t.sent_tender(item text) returns jsonb language sql stable security definer as $$ select e from jsonb_array_elements(public.fn_shipment_tender(t.id('P-FIN')) -> 'tenders') e where e ->> 'id' = t.tender_of('P-FIN', item)::text $$;
create function t.freight(item text) returns void language sql security definer as $$ insert into md.svc (tenant_id, row_key, svc_code, svc_name) select t.id('NILE'), 'T-IFRT', 'iFRT', 'Freight' where not exists (select 1 from md.svc where svc_code = 'iFRT');
  update goods_services.goods_services_service g set svc_row_key = m.row_key, svc_tenant_id = m.tenant_id from md.svc m where m.svc_code = 'iFRT' and g.organization_uid = core.tenant_org(t.id('NILE')) and g.item_code = item $$;
grant execute on all functions in schema t to public;

set role authenticated;
-- ---------- approved carriers ----------
select t.as_person('purchaser');
select t.refused('quotes of a tender', 'Purchasing approves no carrier', format('select public.fn_carrier_modes_save(%L, %L)', t.id('rel T-5'), '{LCL}'), 'Only the Logistics team');
select t.as_person('manager');
do $$ begin perform public.fn_tender_cancel(t.id('P-FIN'), t.tender_of('P-FIN', 'SRV-DTRK')); perform t.do(t.make_tender('P-FIN', '{SRV-DTRK}', '{T-SEA,T-4}')); end $$;
select t.refused('quotes of a tender', 'nothing is sent before a carrier is approved', t.send('P-FIN', 'SRV-DTRK', 'PROVIDER', '{}', 24), 'No carrier .2PL. is approved');
do $$ begin perform public.fn_carrier_modes_save(t.id('rel T-SEA'), '{LCL,CNS}'), public.fn_carrier_modes_save(t.id('rel T-5'), '{LCL}'), public.fn_carrier_modes_save(t.id('rel T-6'), '{LCL}'), public.fn_carrier_modes_save(t.id('rel T-NEW'), '{LCL}'), public.fn_carrier_modes_save(t.id('rel T-AIR'), '{AFR}'); end $$;
select t.ok('quotes of a tender', 'an approval stands beside the modes it quotes for', public.fn_provider_modes(t.id('rel T-SEA')) @> '{"modes": ["FCL", "LCL"], "carrier": ["CNS", "LCL"]}', public.fn_provider_modes(t.id('rel T-SEA'))::text);
do $$ begin perform public.fn_provider_modes_save(t.id('rel T-SEA'), '{FCL}'), public.fn_carrier_modes_save(t.id('rel T-SEA'), '{LCL}'); end $$;
select t.ok('quotes of a tender', 'each of the two changes alone', public.fn_provider_modes(t.id('rel T-SEA')) - 'may' - 'provider' = '{"modes": ["FCL"], "carrier": ["LCL"]}' and (select count(*) from ops.provider_mode where provider_organization_id = t.id('T-SEA')) = 2);
do $$ begin perform public.fn_provider_modes_save(t.id('rel T-SEA'), '{FCL,LCL}'); end $$;
select t.ok('quotes of a tender', 'the approved carriers of the mode are listed', (select string_agg(e ->> 'name', ' ' order by e ->> 'name') from jsonb_array_elements(t.tender('P-FIN') -> 'carriers') e) = 'T-5 T-6 T-NEW T-SEA', (t.tender('P-FIN') -> 'carriers')::text);
select t.ok('quotes of a tender', 'one that is only a carrier is not asked for quotes', t.offered_providers('P-FIN') !~ 'T-5|T-6|T-NEW', t.offered_providers('P-FIN'));

-- ---------- the request ----------
select t.refused('quotes of a tender', 'a path is chosen', t.send('P-FIN', 'SRV-DTRK', 'NOBODY', '{T-5}', 24), 'who selects the carriers');
select t.refused('quotes of a tender', 'no other response time', t.send('P-FIN', 'SRV-DTRK', 'PROVIDER', '{}', 12), '8, 24 or 48');
select t.refused('quotes of a tender', 'a response time is needed', t.send('P-FIN', 'SRV-DTRK', 'PROVIDER', '{}', null), '8, 24 or 48');
select t.refused('quotes of a tender', 'preferred carriers are named', t.send('P-FIN', 'SRV-DTRK', 'LOGISTICS', '{}', 24), 'one to three preferred');
select t.refused('quotes of a tender', 'at most three', t.send('P-FIN', 'SRV-DTRK', 'LOGISTICS', '{T-SEA,T-5,T-6,T-NEW}', 24), 'one to three preferred');
select t.refused('quotes of a tender', 'only approved ones', t.send('P-FIN', 'SRV-DTRK', 'LOGISTICS', '{T-5,T-AIR}', 24), 'from the approved list');
reset role;
select t.freight('SRV-DTRK');
set role authenticated;
select t.ok('quotes of a tender', 'the equipment types of the mode of transport are listed', (t.tender('P-FIN') -> 'types') @> '[{"code": "<02CBM", "basis": "M3"}, {"code": ">10CBM"}]' and jsonb_array_length(t.tender('P-FIN') -> 'types') = 4 and (select string_agg(mot_code || ':' || n, ' ' order by mot_code) from (select mot_code, count(*) n from ops.freight_type group by 1) x) = 'AFR:6 CNS:10 DEX:5 DOM:12 FCL:10 FEX:5 FTL:6 GRP:6 LCL:4 LTL:4' and (select string_agg(code, ' ' order by place) from ops.freight_type where mot_code = 'DOM') = 'TMOP TMCL TMRF DBOP DBCL DBRF JMOP JMCL JMRF TROP TRCL TRRF');
select t.refused('quotes of a tender', 'freight is asked for equipment types', t.send('P-FIN', 'SRV-DTRK', 'PROVIDER', '{}', 24, '{}'), 'Select the equipment types');
select t.refused('quotes of a tender', 'those of its mode of transport', t.send('P-FIN', 'SRV-DTRK', 'PROVIDER', '{}', 24, '{40HC}'), 'of this mode of transport');
select t.as_person('purchaser');
select t.refused('quotes of a tender', 'Purchasing sends nothing', t.send('P-FIN', 'SRV-DTRK', 'PROVIDER', '{}', 24), 'Only the Logistics team');
select t.as_person('sea_person');
select t.ok('quotes of a tender', 'a service provider sees nothing before it is sent', (select count(*) from public.fn_my_tenders()) = 0 and public.fn_my_tender(t.tender_of('P-FIN', 'SRV-DTRK')) is null);
select t.as_person('manager');
do $$ begin perform t.do(t.send('P-FIN', 'SRV-DTRK', 'LOGISTICS', '{T-5,T-6}', 8)); perform t.do(t.send('P-FIN', 'SRV-IPKG', 'PROVIDER', '{T-5}', 48)); end $$;
select t.ok('quotes of a tender', 'the request keeps its path, its carriers and its hours', t.sent_tender('SRV-DTRK') @> '{"choice": "LOGISTICS", "hours": 8, "preferred": ["T-5", "T-6"]}' and (t.sent_tender('SRV-DTRK') ->> 'due')::timestamptz = (t.sent_tender('SRV-DTRK') ->> 'sent')::timestamptz + interval '8 hours' and t.sent_tender('SRV-DTRK') @> '{"freight": true, "types": [{"code": "<02CBM"}, {"code": ">10CBM"}]}' and t.sent_tender('SRV-IPKG') @> '{"choice": "PROVIDER", "preferred": [], "freight": false}' and t.sent_tender('SRV-IPKG') -> 'types' = '[]', t.sent_tender('SRV-DTRK')::text);
select t.refused('quotes of a tender', 'it is sent once', t.send('P-FIN', 'SRV-DTRK', 'PROVIDER', '{}', 48), 'sent already');

-- ---------- the portal of the service provider ----------
select t.as_person('air_person');
select t.ok('quotes of a tender', 'one that is not asked sees nothing', (select count(*) from public.fn_my_tenders()) = 0 and public.fn_my_tender(t.tender_of('P-FIN', 'SRV-DTRK')) is null);
select t.refused('quotes of a tender', 'and answers nothing', t.quote('SRV-DTRK', t.answer_of('Q-1', jsonb_build_array(t.carrier_offer('T-5')))), 'was not found');
select t.as_person('sea_person');
select t.ok('quotes of a tender', 'one that is asked sees its requests and a message', (select count(*) from public.fn_my_tenders() where is_open and from_name = 'Nile Foods' and tender_no ~ '-TND-') = 2 and (select count(*) from public.workflow_notifications where title = 'Request for a spot quote') = 2);
select t.ok('quotes of a tender', 'with the route, the goods and the carriers to offer', public.fn_my_tender(t.tender_of('P-FIN', 'SRV-DTRK')) @> '{"mot": "LCL", "abroad": true, "choice": "LOGISTICS", "carriers": [{"name": "T-5"}, {"name": "T-6"}], "services": [{"item": "SRV-DTRK"}], "offers": []}' and jsonb_array_length(public.fn_my_tender(t.tender_of('P-FIN', 'SRV-DTRK')) -> 'route') >= 4, public.fn_my_tender(t.tender_of('P-FIN', 'SRV-DTRK'))::text);
select t.ok('quotes of a tender', 'not who else is asked, nor the shipment itself', public.fn_my_tender(t.tender_of('P-FIN', 'SRV-DTRK'))::text !~ 'T-4' and (select count(*) from ops.tender) = 0 and (select count(*) from public.shipments where id = t.id('P-FIN')) = 0);
select t.ok('quotes of a tender', 'a free choice is among all approved carriers', jsonb_array_length(public.fn_my_tender(t.tender_of('P-FIN', 'SRV-IPKG')) -> 'carriers') = 4);
select t.refused('quotes of a tender', 'missing: ' || what, t.quote('SRV-DTRK', p), message) from (values
  ('the quote reference', t.answer_of(' ', jsonb_build_array(t.carrier_offer('T-5'))), 'your quote reference'),
  ('the currency', t.answer_of('Q-1', jsonb_build_array(t.carrier_offer('T-5')), '{"currency": ""}'), 'the currency'),
  ('the validity', t.answer_of('Q-1', jsonb_build_array(t.carrier_offer('T-5')), '{"until": "2020-01-01"}'), 'today or later'),
  ('a real date', t.answer_of('Q-1', jsonb_build_array(t.carrier_offer('T-5')), '{"until": "2026-13-45"}'), 'today or later'),
  ('an offer', t.answer_of('Q-1', '[]'), 'one to three different'),
  ('a second carrier', t.answer_of('Q-1', jsonb_build_array(t.carrier_offer('T-5'), t.carrier_offer('T-5'))), 'one to three different'),
  ('a carrier of the list', t.answer_of('Q-1', jsonb_build_array(t.carrier_offer('T-NEW'))), 'approved list'),
  ('the departure', t.answer_of('Q-1', jsonb_build_array(t.carrier_offer('T-5', '{"departs": ""}'))), 'every field'),
  ('the transit days', t.answer_of('Q-1', jsonb_build_array(t.carrier_offer('T-5', '{"days": null}'))), 'every field'),
  ('the free days', t.answer_of('Q-1', jsonb_build_array(t.carrier_offer('T-5', '{"free": ""}'))), 'every field'),
  ('a price', t.answer_of('Q-1', jsonb_build_array(t.carrier_offer('T-5'), t.carrier_offer('T-6', '{"prices": {}}'))), 'every field'),
  ('a price in figures', t.answer_of('Q-1', jsonb_build_array(t.carrier_offer('T-5', '{"prices": {"SRV-DTRK": {"<02CBM": "-5", ">10CBM": "1"}}}'))), 'every field'),
  ('the freight of one equipment type', t.answer_of('Q-1', jsonb_build_array(t.carrier_offer('T-5', '{"prices": {"SRV-DTRK": {"<02CBM": "5"}}}'))), 'every field'),
  ('a freight charge', t.answer_of('Q-1', jsonb_build_array(t.carrier_offer('T-5', '{"prices": {"SRV-DTRK": {"<02CBM": "0", ">10CBM": "1"}}}'))), 'more than zero')) v (what, p, message);
do $$ begin perform t.do(t.quote('SRV-DTRK', t.answer_of('Q-1', jsonb_build_array(t.carrier_offer('T-6'), t.carrier_offer('T-5', '{"prices": {"SRV-DTRK": {"<02CBM": "140", ">10CBM": "110"}}}'))))); end $$;
select t.ok('quotes of a tender', 'a complete quote is kept', public.fn_my_tender(t.tender_of('P-FIN', 'SRV-DTRK')) @> '{"ref": "Q-1", "late": false, "offers": [{"carrier": "T-6", "type": "<02CBM", "total": null, "currency": "USD", "days": 21, "free": 14, "lines": [{"amount": 150.50, "basis": "M3"}]}, {"carrier": "T-6", "type": ">10CBM"}, {"carrier": "T-5", "type": ">10CBM", "lines": [{"amount": 110}]}]}', public.fn_my_tender(t.tender_of('P-FIN', 'SRV-DTRK'))::text);
select t.refused('quotes of a tender', 'it is sent once', t.quote('SRV-DTRK', t.answer_of('Q-2', jsonb_build_array(t.carrier_offer('T-5')))), 'sent already');
select t.refused('quotes of a tender', 'a reference is used once', t.quote('SRV-IPKG', t.answer_of('q-1', jsonb_build_array(t.carrier_offer('T-5', '{"prices": {"SRV-IPKG": "5"}}')))), 'used this quote reference');
select t.as_person('four_person');
select t.ok('quotes of a tender', 'another service provider does not see it', public.fn_my_tender(t.tender_of('P-FIN', 'SRV-DTRK'))::text !~ 'Q-1' and (select count(*) from public.quotations) = 0);

-- ---------- after the response time, and the side of the Logistics team ----------
reset role;
update ops.tender_provider set answered_at = now() - interval '2 hours' where tender_id = t.tender_of('P-FIN', 'SRV-DTRK') and answered_at is not null;
update ops.tender set sent_at = now() - interval '9 hours', due_at = now() - interval '1 hour' where id = t.tender_of('P-FIN', 'SRV-DTRK');
set role authenticated;
do $$ begin perform t.do(t.quote('SRV-DTRK', t.answer_of('Q-1', jsonb_build_array(t.carrier_offer('T-5'))))); end $$;
select t.ok('quotes of a tender', 'an answer after the response time is marked, and another provider may have the same reference', public.fn_my_tender(t.tender_of('P-FIN', 'SRV-DTRK')) @> '{"ref": "Q-1", "late": true}');
select t.as_person('manager');
select t.ok('quotes of a tender', 'the Logistics team sees both quotes', t.sent_tender('SRV-DTRK') @> '{"asked": [{"name": "T-SEA", "ref": "Q-1", "late": false}, {"name": "T-4", "late": true, "offers": [{"carrier": "T-5"}]}]}' and (select count(*) from public.quotations where shipment_id = t.id('P-FIN') and tender_id is not null) = 6 and (select count(*) from public.workflow_notifications where title = 'A spot quote has arrived') = 2, t.sent_tender('SRV-DTRK')::text);
select t.refused('quotes of a tender', 'nobody changes a quote', 'update public.quotations set total_rate = 1 where tender_id is not null', 'stays as the service provider sent it');
select t.refused('quotes of a tender', 'or deletes one', 'delete from public.quotations where tender_id is not null', 'stays as the service provider sent it');
select t.refused('quotes of a tender', 'or writes one for a provider', format('insert into public.quotations (shipment_id, tenant_id, tender_id) values (%L, %L, %L)', t.id('P-FIN'), t.id('NILE'), t.tender_of('P-FIN', 'SRV-DTRK')), 'stays as the service provider sent it');
select t.refused('quotes of a tender', 'nobody selects one without the approval', 'update public.quotations set status = ''SELECTED'' where tender_id is not null and carrier = ''T-6''', 'approved by the Logistics Manager');
select t.refused('quotes of a tender', 'the addresses are for the server only', format('select * from public.fn_tender_mails(%L)', t.tender_of('P-FIN', 'SRV-IPKG')), 'permission denied');
reset role;
select t.ok('quotes of a tender', 'the e-mail goes to the users of a provider that has not answered', (select string_agg(mail_to, ' ') from public.fn_tender_mails(t.tender_of('P-FIN', 'SRV-IPKG'))) = 'sea_person@example.com' and (select count(*) from public.fn_tender_mails(t.tender_of('P-FIN', 'SRV-DTRK'))) = 0);
select public.fn_tender_mailed(t.tender_of('P-FIN', 'SRV-IPKG'), array[t.id('T-SEA')]);
set role authenticated;
select t.ok('quotes of a tender', 'and the Logistics team sees that it was sent', t.sent_tender('SRV-IPKG') #>> '{asked,0,mailed}' is not null);
select t.as_person('four_person');
select t.refused('quotes of a tender', 'a provider answers only what it was asked', t.quote('SRV-IPKG', t.answer_of('Q-7', jsonb_build_array(t.carrier_offer('T-5')))), 'was not found');
select t.as_person('manager');
select t.keep('sent tender', t.tender_of('P-FIN', 'SRV-IPKG'));
do $$ begin perform public.fn_tender_cancel(t.id('P-FIN'), t.id('sent tender')); end $$;
select t.as_person('sea_person');
select t.ok('quotes of a tender', 'a cancelled request is closed in the portal', (public.fn_my_tender(t.id('sent tender')) ->> 'open') = 'false' and (select count(*) from public.workflow_notifications where title = 'A request for a spot quote was cancelled') = 1);
select t.refused('quotes of a tender', 'and takes no quote', format('select public.fn_tender_quote_submit(%L, %L)', t.id('sent tender'), t.answer_of('Q-9', jsonb_build_array(t.carrier_offer('T-5')))), 'is closed');
reset role;
