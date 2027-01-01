-- STEP 3 (docs/adr/0051): open shipping requests are loaded on a shipment with its equipment. One service provider: the number comes at once; several: a manager assigns one first.
set client_min_messages = warning;
reset role;
create function t.request(k text, order_no text, qty numeric) returns void language plpgsql as $$ begin perform t.keep(k, t.do(t.from_sql(t.goods_of(order_no || ' 1 ' || qty)))::uuid); end $$;
-- movement and services stand; the quote of this service provider was approved, one price for each type of equipment
create function t.agreed(k text, mot text, provider text, prices jsonb, currency text default 'USD', clearance numeric default 0) returns void language plpgsql security definer as $$ declare v uuid := gen_random_uuid(); begin
  perform set_config('session_replication_role', 'replica', true);
  update public.shipments set mot_code = mot, port_of_loading = 'EGSOK', port_of_discharge = 'EGALY' where id = t.id(k);
  insert into ops.leg (shipment_id, tenant_id, seq, mode, from_code, to_code) values (t.id(k), t.id('NILE'), 1, mot, 'EGSOK', 'EGALY') on conflict (shipment_id, seq) do update set mode = excluded.mode, from_code = 'EGSOK', to_code = 'EGALY';
  insert into ops.shipment_plan (shipment_id, tenant_id, origin_site, filing_place, destination_site, services_at) values (t.id(k), t.id('NILE'), t.id('P-DELTA'), 'EGCAI', t.id('P-OWN'), now()) on conflict (shipment_id) do update set services_at = now();
  insert into ops.shipment_service (shipment_id, tenant_id, organization_uid, item_code, way) values (t.id(k), t.id('NILE'), core.tenant_org(t.id('NILE')), 'SRV-DTRK', 'SPOT');
  insert into ops.shipment_cargo (shipment_id, tenant_id, gross_kg, volume_m3) values (t.id(k), t.id('NILE'), 100.5, 4) on conflict (shipment_id) do update set gross_kg = 100.5, volume_m3 = 4;
  if provider is not null then
    insert into ops.tender (id, tenant_id, shipment_id, tender_no) values (v, t.id('NILE'), t.id(k), 'TND-' || k);
    insert into ops.tender_service (tender_id, tenant_id, organization_uid, item_code) values (v, t.id('NILE'), core.tenant_org(t.id('NILE')), 'SRV-DTRK');
    insert into public.quotations (shipment_id, tenant_id, tender_id, lsp_id, carrier_organization_id, carrier, freight_code, transit_days, currency, rate_lines, status)
      select t.id(k), t.id('NILE'), v, t.id(provider), t.id('T-5'), 'T-5', p.key, 14, currency, jsonb_build_array(jsonb_build_object('type', 'Freight', 'amount', p.value::text::numeric, 'basis', case mot when 'OFCL' then 'CONTAINER' when 'APAX' then 'KG' when 'ACAO' then 'KG' else 'M3' end), jsonb_build_object('type', 'Clearance', 'amount', clearance, 'basis', null)), 'SELECTED' from jsonb_each(prices) p;
    insert into ops.tender_comparison (tender_id, tenant_id, provider_organization_id, carrier_organization_id, status, decided_at) values (v, t.id('NILE'), t.id(provider), t.id('T-5'), 'APPROVED', now());
  end if;
  perform set_config('session_replication_role', 'origin', true); end $$;
create function t.to_load(requests text[], equipment jsonb) returns text language sql stable security definer as $$ select t.rpc('fn_load_submit', jsonb_build_object('requests', (select jsonb_agg(t.id(x)) from unnest(requests) x), 'equipment', equipment)) $$;
create function t.open_row(k text) returns jsonb language sql stable as $$ select r from jsonb_array_elements(public.fn_load_choices() -> 'requests') r where r ->> 'id' = t.id(k)::text $$;
create function t.load() returns jsonb language sql stable as $$ select public.fn_load(t.id('load')) $$;
create function t.offer_of(name text) returns jsonb language sql stable as $$ select o from jsonb_array_elements(t.load() -> 'offers') o where o ->> 'name' = offer_of.name $$;
create function t.said(k text) returns text language sql stable security definer as $$ select reference || ' ' || coalesce(public.fn_equipment_said(id), '-') from public.shipments where id = t.id(k) $$;
grant execute on all functions in schema t to public;
update md.cur set rate_to_egp = 50 where cur_code = 'USD';
set role authenticated;
select t.as_person('manager');
do $$ begin
  perform t.o_save('PO', 'L-1', jsonb_build_array(t.o_line(1, 'T-RAW', 1000)));
  perform t.o_save('PO', 'L-2', jsonb_build_array(t.o_line(1, 'T-RAW', 1000)), jsonb_build_object('stakeholder_id', t.id('vendor_m')));
end $$;
select t.as_person('approver');
select t.as_person('manager');
do $$ begin perform t.request('L-A', 'L-1', 10), t.request('L-B', 'L-2', 20), t.request('L-C', 'L-1', 30), t.request('L-D', 'L-1', 40), t.request('L-E', 'L-1', 50), t.request('L-F', 'L-2', 60); end $$;

-- ---------- which requests are open and ready ----------
select t.ok('loading a shipment', 'a request starts no process by itself', (t.id('L-A') is not null) and not exists (select 1 from public.shipment_steps where shipment_id = t.id('L-A')));
select t.ok('loading a shipment', 'a new request needs its movement first', t.open_row('L-A') ->> 'missing' = 'MOVEMENT');
do $$ begin
  perform t.agreed('L-A', 'OFCL', 'T-SEA', '{"CNDYGP-20ST": 1000, "CNDYGP-40HC": 1800}', 'USD', 70);
  perform t.agreed('L-B', 'OFCL', 'T-SEA', '{"CNDYGP-20ST": 900, "CNDYGP-40ST": 1500}');
  perform t.agreed('L-C', 'OFCL', 'T-4', '{"CNDYGP-20ST": 800, "CNDYGP-40HC": 2000}');
  perform t.agreed('L-D', 'APAX', 'T-SEA', '{"<045KGM": 5, "<300KGM": 3}');
  perform t.agreed('L-E', 'OFCL', null, '{}');
  perform t.agreed('L-F', 'OFCL', 'T-4', '{"CNDYGP-20ST": 700}', 'EGP');
end $$;
select t.ok('loading a shipment', 'a service without an agreed price is named', t.open_row('L-E') ->> 'missing' = 'TENDER');
select t.ok('loading a shipment', 'a ready one shows flow, mode, country, orders and its service provider', t.open_row('L-A') @> jsonb_build_object('missing', null, 'module', 'FIN', 'mot', 'OFCL', 'country', 'EG', 'orders', '["L-1"]'::jsonb, 'providers', jsonb_build_array(jsonb_build_object('key', 'O:' || t.id('T-SEA'), 'name', 'T-SEA'))), t.open_row('L-A')::text);
select t.ok('loading a shipment', 'each mode has its equipment, volume or weight; vehicles and containers come from their own window', not (public.fn_load_choices() -> 'equipment') ?| array['DOMT', 'OFCL', 'OCNS'] and (public.fn_load_choices() -> 'equipment') ?& array['APAX', 'OLCL']
  and public.fn_load_choices() #> '{equipment,OLCL}' = '[{"code": "CBM", "whole": false}]' and public.fn_load_choices() #> '{equipment,APAX}' = '[{"code": "KGM", "whole": false}]');

-- ---------- who, and what goes together ----------
select t.as_person('purchaser');
select t.ok('loading a shipment', 'Purchasing sees the open requests and loads none', not (public.fn_load_choices() ->> 'may')::boolean and t.open_row('L-A') is not null);
select t.refused('loading a shipment', 'Purchasing creates no shipment', t.to_load('{L-A}', '[{"code": "CNDYGP-20ST", "qty": 1}]'), 'Only the Logistics team');
select t.as_person('other_manager');
select t.ok('loading a shipment', 'another organization sees none', t.open_row('L-A') is null);
select t.refused('loading a shipment', 'and loads none', t.to_load('{L-A}', '[{"code": "CNDYGP-20ST", "qty": 1}]'), 'request not found');
select t.as_person('manager');
select t.refused('wrong input', 'a shipment without requests', t.to_load('{}', '[{"code": "CNDYGP-20ST", "qty": 1}]'), 'Choose the shipping requests');
select t.refused('wrong input', 'a shipment without equipment', t.to_load('{L-A}', '[]'), 'Choose the equipment');
select t.refused('wrong input', 'equipment of another mode', t.to_load('{L-A}', '[{"code": "RTEGJM-DY42", "qty": 1}]'), 'does not fit');
select t.refused('wrong input', 'half a container', t.to_load('{L-A}', '[{"code": "CNDYGP-20ST", "qty": 1.5}]'), 'whole numbers');
select t.refused('wrong input', 'no container', t.to_load('{L-A}', '[{"code": "CNDYGP-20ST", "qty": 0}]'), 'above 0');
select t.refused('loading a shipment', 'a request that is not ready', t.to_load('{L-A,L-E}', '[{"code": "CNDYGP-20ST", "qty": 1}]'), 'without an agreed price');
select t.refused('loading a shipment', 'two modes on one shipment', t.to_load('{L-A,L-D}', '[{"code": "CNDYGP-20ST", "qty": 1}]'), 'same flow and mode');
reset role;
update public.shipments set port_of_discharge = 'EGSOK' where id = t.id('L-B');
set role authenticated;
select t.refused('loading a shipment', 'two ports of discharge', t.to_load('{L-A,L-B}', '[{"code": "CNDYGP-20ST", "qty": 1}]'), 'same port of loading');
reset role;
update public.shipments set port_of_discharge = 'EGALY' where id = t.id('L-B');
select t.breaks('load requests on a shipment', 'manager', t.to_load('{L-A,L-B}', '[{"code": "CNDYGP-20ST", "qty": 1}, {"code": "CNDYGP-40HC", "qty": 2}, {"code": "CNDYGP-20ST", "qty": 1}]'), 'public.shipment_steps', '{public.shipments,public.shipment_steps,ops.shipment_line,ops.shipment_order,ops.load_plan,ops.load_request,ops.load_equipment}');
select t.keep('L-1ST', s.loaded_on) from public.shipments s where s.id = t.id('L-A');

-- ---------- one service provider: the number at once ----------
set role authenticated;
select t.as_person('manager');
select t.ok('loading a shipment', 'the number, with the equipment behind it', t.said('L-1ST') ~ '^[A-Z0-9]{3}-FIN-OFCL-[0-9]{4} \(2/CNDYGP-20ST, 2/CNDYGP-40HC\)$', t.said('L-1ST'));
select t.ok('loading a shipment', 'the list has it too, and the request left the open ones', (select equipment = '(2/CNDYGP-20ST, 2/CNDYGP-40HC)' and not is_request from public.v_shipments where id = t.id('L-1ST')) and t.open_row('L-A') is null and t.open_row('L-B') is null);
select t.ok('loading a shipment', 'the goods moved, they do not stand twice', t.on_ship('L-1ST') = 'L-1/1=10 L-2/1=20' and t.on_ship('L-A') is null and (t.q_row('PO', 'L-1') ->> 'allocated')::numeric = 10 + 30 + 40 + 50, t.on_ship('L-1ST'));
select t.ok('loading a shipment', 'goods of two vendors: no single vendor stands on it, and its process runs', t.with_whom('L-1ST') is null and exists (select 1 from public.shipment_steps where shipment_id = t.id('L-1ST')));
select t.ok('loading a shipment', 'every rate offered stands beside what was used, the lowest of the service provider, other services once', public.fn_shipment_load(t.id('L-1ST')) @> '{"request": false, "provider": "T-SEA", "equipment": [{"code": "CNDYGP-20ST", "qty": 2}, {"code": "CNDYGP-40HC", "qty": 2}], "offer": {"others": 3500, "total": 273500}}'
  and (select string_agg(concat_ws(' ', r ->> 'code', r ->> 'rate', r ->> 'qty', r ->> 'cost'), ', ' order by r ->> 'code') from jsonb_array_elements(public.fn_shipment_load(t.id('L-1ST')) #> '{offer,rates}') r) = 'CNDYGP-20ST 900 2 1800.00, CNDYGP-40HC 1800 2 3600.00, CNDYGP-40ST 1500', public.fn_shipment_load(t.id('L-1ST'))::text);
select t.ok('loading a shipment', 'the request says where it is', public.fn_shipment_load(t.id('L-A')) @> jsonb_build_object('request', true, 'missing', 'LOADED', 'shipment', jsonb_build_object('id', t.id('L-1ST'), 'equipment', '(2/CNDYGP-20ST, 2/CNDYGP-40HC)')));
select t.refused('loading a shipment', 'a request is loaded once', t.to_load('{L-A}', '[{"code": "CNDYGP-20ST", "qty": 1}]'), 'loaded on a shipment already');
select t.refused('loading a shipment', 'and its plan stays', format('select public.fn_shipment_services_save(%L, ''{}'')', t.id('L-A')), 'closed');

-- ---------- by weight ----------
do $$ begin perform t.do(t.to_load('{L-D}', '[{"code": "KGM", "qty": 289.666}]')); end $$;
reset role;
select t.keep('L-AIR', s.loaded_on) from public.shipments s where s.id = t.id('L-D');
set role authenticated;
select t.ok('loading a shipment', 'weight has two decimals behind the number', t.said('L-AIR') ~ '-FIN-APAX-[0-9]{4} \(289\.67/KGM\)$', t.said('L-AIR'));
select t.ok('loading a shipment', 'the weight chooses the size step', (select string_agg(concat_ws(' ', r ->> 'code', r ->> 'qty', r ->> 'cost'), ', ' order by r ->> 'code') from jsonb_array_elements(public.fn_shipment_load(t.id('L-AIR')) #> '{offer,rates}') r) = '<045KGM, <300KGM 289.666 869.00' and t.with_whom('L-AIR') = t.id('DELTA'), public.fn_shipment_load(t.id('L-AIR'))::text);

-- ---------- several service providers: a manager assigns one ----------
do $$ begin perform t.request('L-G', 'L-1', 5); perform t.agreed('L-G', 'OFCL', 'T-SEA', '{"CNDYGP-20ST": 1000}'); perform t.request('L-H', 'L-1', 6); perform t.agreed('L-H', 'OFCL', 'T-SEA', '{"CNDYGP-20ST": 1000}'); end $$;
select t.as_person('approver');
do $$ begin perform t.keep('load', (t.do(t.to_load('{L-C,L-G}', '[{"code": "CNDYGP-20ST", "qty": 3}]'))::jsonb ->> 'id')::uuid); end $$;
select t.ok('loading a shipment', 'two service providers: no number yet', t.load() @> '{"status": "SENT", "shipment": null, "decide": false, "why": "OWN"}' and t.open_row('L-C') ->> 'missing' = 'WAITS' and public.fn_shipment_load(t.id('L-C')) #>> '{load,status}' = 'SENT', t.load()::text);
select t.ok('loading a shipment', 'side by side for the equipment that was chosen, the better one marked', t.offer_of('T-4') @> '{"total": 120000, "better": true}' and t.offer_of('T-SEA') @> '{"total": 150000, "better": false}', (t.load() -> 'offers')::text);
select t.refused('loading a shipment', 'no number before one is assigned', format('select public.fn_load_step(%L, ''SUBMIT'')', t.id('load')), 'assigns one service provider first');
select t.refused('loading a shipment', 'a request that waits keeps its services', format('select public.fn_shipment_services_save(%L, ''{}'')', t.id('L-C')), 'waits to be loaded');
select t.refused('loading a shipment', 'and is not loaded a second time', t.to_load('{L-C}', '[{"code": "CNDYGP-20ST", "qty": 1}]'), 'waits to be loaded already');
select t.refused('loading a shipment', 'the one who sent it assigns nobody', format('select public.fn_load_decide(%L, true, %L, null)', t.id('load'), 'O:' || t.id('T-4')), 'Another person');
select t.refused('loading a shipment', 'the addresses are for the server only', format('select * from public.fn_load_mails(%L)', t.id('load')), 'permission denied');
reset role;
select t.ok('loading a shipment', 'the managers get an e-mail once', (select count(*) > 0 and bool_and(m.mail_to <> 'approver@example.com') from public.fn_load_mails(t.id('load')) m));
select public.fn_load_mailed(t.id('load'));
select t.ok('loading a shipment', 'and not again', not exists (select 1 from public.fn_load_mails(t.id('load'))));
set role authenticated;
select t.as_person('purchaser');
select t.refused('loading a shipment', 'Purchasing assigns nobody', format('select public.fn_load_decide(%L, true, %L, null)', t.id('load'), 'O:' || t.id('T-4')), 'Only a manager|does not approve');
select t.as_person('other_manager');
select t.ok('loading a shipment', 'another organization does not see it', t.load() is null);
select t.refused('loading a shipment', 'nor decides it', format('select public.fn_load_decide(%L, true, ''x'', null)', t.id('load')), 'Not found');
select t.refused('loading a shipment', 'nor cancels it', format('select public.fn_load_step(%L, ''CANCEL'')', t.id('load')), 'Not found');
select t.as_person('manager');
select t.ok('loading a shipment', 'the manager finds it on the page APPROVALS', t.load() ->> 'decide' = 'true' and exists (select 1 from jsonb_array_elements(public.fn_approvals() -> 'waiting') w where w ->> 'kind' = 'LOAD' and w ->> 'page' = '/shipments/load/' || t.id('load') and w ->> 'why' is null)
  and exists (select 1 from public.workflow_notifications n where n.title = 'A shipment waits for one service provider' and t.id('manager') = any (n.user_ids)));
select t.refused('loading a shipment', 'one of the service providers has to be named', format('select public.fn_approval_decide(%L)', jsonb_build_object('kind', 'LOAD', 'item', t.id('load'), 'approve', true)), 'assign one service provider');
select t.refused('loading a shipment', 'a refusal says why', format('select public.fn_load_decide(%L, false, null, '' '')', t.id('load')), 'Enter the reason');
do $$ begin perform public.fn_load_decide(t.id('load'), true, 'O:' || t.id('T-4'), 'Better rate'); end $$;
select t.ok('loading a shipment', 'assigned: back to the Logistics team, who is told', t.load() @> '{"status": "ASSIGNED", "provider_name": "T-4", "may": true, "shipment": null}' and exists (select 1 from ops.approval_decision where kind = 'LOAD' and decision = 'APPROVED'));
select t.as_person('approver');
select t.ok('loading a shipment', 'with a notice', exists (select 1 from public.workflow_notifications n where n.title ~ '^One service provider is assigned' and t.id('approver') = any (n.user_ids)));
do $$ begin perform public.fn_load_step(t.id('load'), 'SUBMIT'); end $$;
select t.ok('loading a shipment', 'submitted again, it has its number', t.load() @> '{"status": "DONE", "shipment": {"equipment": "(3/CNDYGP-20ST)"}}' and t.load() #>> '{shipment,ref}' ~ '-FIN-OFCL-[0-9]{4}$', t.load()::text);
select t.refused('loading a shipment', 'once', format('select public.fn_load_step(%L, ''SUBMIT'')', t.id('load')), 'closed already');

-- ---------- refused, cancelled ----------
do $$ begin perform t.keep('load', (t.do(t.to_load('{L-H,L-F}', '[{"code": "CNDYGP-20ST", "qty": 1}]'))::jsonb ->> 'id')::uuid); end $$;
select t.as_person('manager');
do $$ begin perform public.fn_load_decide(t.id('load'), false, null, 'Two shipments are better'); end $$;
select t.ok('loading a shipment', 'refused: the requests are open again, and the window says why', t.load() @> '{"status": "REFUSED", "reason": "Two shipments are better"}' and t.open_row('L-H') -> 'missing' = 'null' and exists (select 1 from jsonb_array_elements(public.fn_load_choices() -> 'loads') l where l ->> 'status' = 'REFUSED'));
do $$ begin perform t.keep('load', (t.do(t.to_load('{L-H,L-F}', '[{"code": "CNDYGP-20ST", "qty": 1}]'))::jsonb ->> 'id')::uuid); perform public.fn_load_step(t.id('load'), 'CANCEL'); end $$;
select t.ok('loading a shipment', 'cancelled: the requests are open again', t.load() ->> 'status' = 'CANCELLED' and t.open_row('L-F') -> 'missing' = 'null');
select t.refused('loading a shipment', 'no other action', format('select public.fn_load_step(%L, ''PRINT'')', t.id('load')), 'Unknown action');
-- a portal admin, who is in no organization
do $$ begin perform t.keep('load', (t.do(t.to_load('{L-H,L-F}', '[{"code": "CNDYGP-20ST", "qty": 1}]'))::jsonb ->> 'id')::uuid); end $$;
select t.as_person('platform');
do $$ begin perform public.fn_load_decide(t.id('load'), true, 'O:' || t.id('T-SEA'), null); end $$;
select t.ok('loading a shipment', 'a portal admin decides too, and it is in the same list', t.load() ->> 'status' = 'ASSIGNED' and (select count(*) from ops.approval_decision where kind = 'LOAD') = 3);

-- ---------- contracts ----------
reset role;
insert into ops.contract_price (tenant_id, contract_id, charge_code, basis, price, feet) values (t.id('NILE'), t.id('C-GOOD'), 'T_TRUCK', 'CONTAINER', 4000, 20), (t.id('NILE'), t.id('C-GOOD'), 'T_TRUCK', 'TEU', 100, null);
update ops.shipment_service set way = 'CONTRACT', contract_id = t.id('C-GOOD') where shipment_id = t.id('L-E');
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.keep('load', (t.do(t.to_load('{L-E}', '[{"code": "CNDYGP-20ST", "qty": 2}]'))::jsonb ->> 'id')::uuid); end $$;
select t.ok('loading a shipment', 'a contract gives the rate of each size, and its price for the shipment counts once', t.offer_of('Good Trucks') @> '{"others": 1500, "total": 9700}', (t.load() -> 'offers')::text);
select t.keep('L-CON', (t.load() #>> '{shipment,id}')::uuid);
select t.as_person('purchaser');
select t.ok('loading a shipment', 'contract prices are for managers only', public.fn_shipment_load(t.id('L-CON')) @> '{"hidden": true, "provider": "Good Trucks"}' and not (public.fn_shipment_load(t.id('L-CON')) -> 'offer') ? 'rates' and t.offer_of('Good Trucks') @> '{"hidden": true, "rates": [], "total": null}', public.fn_shipment_load(t.id('L-CON'))::text);

-- ---------- the bill of lading ----------
select t.refused('loading a shipment', 'Purchasing does not fill in the bill of lading', format('select public.fn_shipment_bl_save(%L, ''{"type": "TELEX"}'')', t.id('L-CON')), 'Only the Logistics team');
select t.as_person('approver');
select t.ok('loading a shipment', 'the Logistics team does, on the shipment', public.fn_shipment_bl_save(t.id('L-CON'), '{"type": "ORIGINAL", "originals": "3"}') = '{"type": "ORIGINAL", "originals": 3}' and public.fn_shipment_bl_save(t.id('L-CON'), '{"type": "", "originals": ""}') = '{"type": null, "originals": null}');
select t.refused('loading a shipment', 'a type of the list', format('select public.fn_shipment_bl_save(%L, ''{"type": "PINK"}'')', t.id('L-CON')), 'from the list');
select t.refused('loading a shipment', 'at most nine originals', format('select public.fn_shipment_bl_save(%L, ''{"originals": "12"}'')', t.id('L-CON')), '0 to 9');
select t.refused('loading a shipment', 'a request has none', format('select public.fn_shipment_bl_save(%L, ''{"type": "TELEX"}'')', t.id('L-H')), 'shipping request has no');
select t.as_person('other_manager');
select t.refused('loading a shipment', 'nor has another organization a say', format('select public.fn_shipment_bl_save(%L, ''{"type": "TELEX"}'')', t.id('L-CON')), 'Shipment not found');

-- ---------- the equipment of shipments from before ----------
reset role;
select t.ship_of('L-O1', 'FIN', 'OFCL'), t.ship_of('L-O2', 'FIN', 'OCNS'), t.ship_of('L-O3', 'LIN', 'DOMT'), t.ship_of('L-O4', 'FOU', 'OLCL'), t.ship_of('L-O5', 'LOU', 'DEXP'), t.ship_of('L-O6', 'FIN', 'OFCL');
select t.ok('loading a shipment', 'the size code of a container names its type', (select string_agg(coalesce(ops.fn_size_said(x), '-'), ' ' order by n) from unnest(array['22G1', '42G1', '45G1', '22U1', '42U1', '22R1', '45R1', '22P1', '42P3', '22T6', 'L5G1', 'CNTKLQ-2024', 'X']) with ordinality u (x, n)) = 'CNDYGP-20ST CNDYGP-40ST CNDYGP-40HC CNOPOT-20ST CNOPOT-40ST CNCLRF-20ST CNCLRF-40HC CNFLFR-20ST CNFLFR-40HC CNTKLQ-2024 CNDYGP-45HC CNTKLQ-2024 -');
insert into ops.consignment_unit (shipment_id, tenant_id, size_type) values (t.id('L-O1'), t.id('NILE'), 'CNDYGP-40HC'), (t.id('L-O1'), t.id('NILE'), '45G1'), (t.id('L-O1'), t.id('NILE'), '22G1'), (t.id('L-O1'), t.id('NILE'), '42P1');
insert into ops.shipment_cargo (shipment_id, tenant_id, gross_kg, volume_m3, container_size, container_count) values (t.id('L-O2'), t.id('NILE'), 5, 5, '40', 2), (t.id('L-O4'), t.id('NILE'), 5, 1.674, null, null), (t.id('L-O5'), t.id('NILE'), 0.5, 5, null, null)
  on conflict (shipment_id) do update set gross_kg = excluded.gross_kg, volume_m3 = excluded.volume_m3, container_size = excluded.container_size, container_count = excluded.container_count;
update public.shipments set truck_code = 'RTEGJM-DY42' where id = t.id('L-O3');
select t.ok('loading a shipment', 'containers, truck, volume or weight of a shipment from before', (select string_agg(coalesce(public.fn_equipment_said(t.id(x)), '-'), ' ' order by x) from unnest(array['L-O1', 'L-O2', 'L-O3', 'L-O4', 'L-O5', 'L-O6', 'L-H']) x) = '- (1/CNDYGP-20ST, 2/CNDYGP-40HC, 1/CNFLFR-40HC) (2/CNDYGP-40ST) (1/RTEGJM-DY42) (1.67/CBM) (0.50/KGM) -', (select string_agg(coalesce(public.fn_equipment_said(t.id(x)), '-'), ' ' order by x) from unnest(array['L-O1', 'L-O2', 'L-O3', 'L-O4', 'L-O5', 'L-O6', 'L-H']) x));
reset role;
