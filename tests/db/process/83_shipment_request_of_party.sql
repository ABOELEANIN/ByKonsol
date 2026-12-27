-- THE TRIGGER from the other side (docs/adr/0044): a vendor asks for the goods of purchase orders issued to it, a customer for those of sales orders issued to
-- it, and neither sees anything else. vendor_m has C-3 (PO, 70) and C-S2 (SO, 50) of NILE; DELTA has the other orders and is a Portal Customer itself.
set client_min_messages = warning;
create function t.party_person(k text, org text, r text) returns void language plpgsql security definer as $$ begin
  insert into t.ids values (k, md5(k)::uuid);
  insert into auth.users (id, email, aud, role) values (t.id(k), k || '@example.com', 'authenticated', 'authenticated');
  insert into public.users (id, tenant_id, role, full_name, email, username, portal_role) values (t.id(k), t.id(org), 'ADMIN', k, k || '@example.com', k, r::public.portal_role); end $$;
select t.party_person('party_admin', 'vendor_m', 'stakeholder_admin'), t.party_person('party_guest', 'vendor_m', 'stakeholder_user');
create function t.ask_sql(module text, lines jsonb, more jsonb default '{}') returns text language sql stable security definer as $$ select format('select public.fn_issued_request(%L)', jsonb_build_object('issuer', t.id('NILE'), 'module', module, 'lines', lines) || more) $$;
create function t.issued(kind text, find text default '') returns text language sql stable as $$ select string_agg(l ->> 'order_no' || '/' || (l ->> 'line_no') || '=' || trim_scale((l ->> 'available')::numeric), ' ' order by l ->> 'order_no', l ->> 'line_no') from jsonb_array_elements(public.fn_issued_queue(jsonb_build_object('kind', kind, 'search', find)) -> 'lines') l $$;
create function t.request(k text) returns public.shipments language sql stable security definer as $$ select s from public.shipments s where s.id = t.id(k) $$;
create function t.told(k text) returns text language sql stable security definer as $$ select string_agg(distinct u.username, ' ' order by u.username) from public.workflow_notifications n join public.users u on u.id = any (n.user_ids) where n.link_page = '/shipments/' || t.id(k) and n.title ~ 'created a shipping request' $$;
create function t.connected(p text) returns void language sql security definer as $$ update public.organization_connections set status = p where id = t.id('connection') $$;
create function t.act_for(org text, party text) returns void language sql security definer as $$ delete from public.act_as_sessions where user_id = t.id('platform');
  insert into public.act_as_sessions (user_id, tenant_id, party_organization_id, party_type, as_admin) select t.id('platform'), t.id(org), t.id(party), 'VND', true where org is not null $$;
grant execute on all functions in schema t to public;

set role authenticated;
-- ---------- what the vendor or customer sees ----------
select t.as_person('party_admin');
select t.ok('requests of a party', 'the vendor sees only the purchase orders issued to it', t.issued('PO') = 'C-3/1=70', t.issued('PO'));
select t.ok('requests of a party', 'the customer sees only the sales orders issued to it', t.issued('SO') = 'C-S2/1=50', t.issued('SO'));
select t.ok('requests of a party', 'they are found by a search, and those of others are not', t.issued('PO', 'c-3') = 'C-3/1=70' and t.issued('PO', 'C-2') is null);
select t.ok('requests of a party', 'no price and nothing of the approval is told', public.fn_issued_queue('{"kind": "PO"}')::text !~ 'price|currency|evidence' and public.fn_issued_queue('{"kind": "PO"}') #> '{lines,0,approval}' = 'null');
select t.ok('requests of a party', 'the page offers the organization that issued them', public.fn_issued_choices() #>> '{PO,parties,0,id}' = t.id('NILE')::text and jsonb_array_length(public.fn_issued_choices() #> '{PO,parties}') = 1 and (public.fn_issued_choices() #>> '{SO,may}')::boolean, public.fn_issued_choices()::text);
select t.ok('requests of a party', 'the orders themselves stay closed', (select count(*) from public.purchase_orders) + (select count(*) from public.sales_orders) + (select count(*) from public.shipments) = 0);
select t.refused('requests of a party', 'a kind of order that does not exist', 'select public.fn_issued_queue(''{"kind": "XX"}'')', 'Choose purchase orders or sales orders');
select t.as_person('party_guest');
select t.ok('requests of a party', 'a person without a department or function sees nothing', t.issued('PO') is null and not (public.fn_issued_choices() #>> '{PO,may}')::boolean);
select t.refused('requests of a party', 'and asks for nothing', t.ask_sql('FIN', t.goods_of('C-3 1 5')), 'issued no orders to yours');

-- ---------- what it may ask for ----------
select t.as_person('party_admin');
select t.refused('requests of a party', 'goods of an order issued to another vendor', t.ask_sql('FIN', t.goods_of('C-2 1 5')), 'issued to your organization');
select t.refused('requests of a party', 'also when some of the goods are its own', t.ask_sql('FIN', t.goods_of('C-3 1 5', 'C-2 1 5')), 'issued to your organization');
select t.refused('requests of a party', 'an organization that issued nothing to it', t.ask_sql('FIN', t.goods_of('C-3 1 5'), jsonb_build_object('issuer', t.id('OTHER'))), 'issued no orders to yours');
select t.refused('requests of a party', 'goods of a purchase order going out', t.ask_sql('FOU', t.goods_of('C-3 1 5')), 'issued to your organization');
select t.refused('requests of a party', 'a kind of shipment that does not exist', t.ask_sql('XXX', t.goods_of('C-3 1 5')), 'Choose the kind of shipment');
select t.refused('requests of a party', 'no goods', t.ask_sql('FIN', '[]'), 'Choose the goods of the order');
select t.refused('requests of a party', 'more than is free', t.ask_sql('FIN', t.goods_of('C-3 1 71')), 'Only 70 of this line');
select t.refused('requests of a party', 'nothing of a line', t.ask_sql('FIN', t.goods_of('C-3 1 0')), 'above 0');
do $$ begin perform t.create_it('PR-1', t.ask_sql('FIN', t.goods_of('C-3 1 30'), '{"description": "Ready on Monday", "incoterm": "DAP", "bl_type": "SEAWAY"}')); end $$;
select t.ok('requests of a party', 'part of its order is asked for', t.on_ship('PR-1') = 'C-3/1=30' and t.issued('PO') = 'C-3/1=40', t.on_ship('PR-1'));
select t.ok('requests of a party', 'it is a shipping request of the organization that issued the order, with its number', (select (r).tenant_id = t.id('NILE') and (r).is_request and (r).asked_by_party and (r).reference ~ '-SRQ-[0-9]{4}$' and (r).counterparty_id = t.id('vendor_m') and (r).created_by = t.id('party_admin') from t.request('PR-1') r));
select t.ok('requests of a party', 'the Incoterm of the order stays', (select coalesce((r).incoterm, '') <> 'DAP' and (r).bl_type = 'SEAWAY' and (r).description = 'Ready on Monday' from t.request('PR-1') r));
select t.ok('requests of a party', 'Purchasing and the managers are told, Sales is not', t.told('PR-1') ~ 'manager' and t.told('PR-1') ~ 'purchaser' and t.told('PR-1') !~ 'seller', t.told('PR-1'));
select t.ok('requests of a party', 'the vendor finds it in its portal, and what it asked for', (select count(*) from public.fn_shipments_shared_with_me() where shipment_id = t.id('PR-1')) = 1 and public.fn_issued_goods(t.id('PR-1')) #>> '{0,order_no}' = 'C-3' and (public.fn_issued_goods(t.id('PR-1')) #>> '{0,qty}')::numeric = 30, public.fn_issued_goods(t.id('PR-1'))::text);
do $$ begin perform t.create_it('PR-2', t.ask_sql('FOU', t.goods_of('C-S2 1 50'))); end $$;
select t.ok('requests of a party', 'the customer asks for all of its sales order', t.on_ship('PR-2') = 'C-S2/1=50' and t.issued('SO') is null);
select t.ok('requests of a party', 'Sales is told', t.told('PR-2') ~ 'seller' and t.told('PR-2') !~ 'purchaser', t.told('PR-2'));

-- ---------- the organization that issued the orders ----------
select t.as_person('manager');
select t.ok('requests of a party', 'it stands among the requests of the organization, marked', (select asked_by_party and is_request from public.v_shipments where id = t.id('PR-1')) and not (select asked_by_party from public.v_shipments where id = t.id('CS-1')));
select t.ok('requests of a party', 'its own people are shown nothing here', t.issued('PO') is null and public.fn_issued_goods(t.id('PR-1')) = '[]');
select t.as_person('other_manager');
select t.ok('requests of a party', 'another organization sees none of it', t.issued('PO') is null and public.fn_issued_goods(t.id('PR-1')) = '[]');

-- ---------- a vendor that uses the app itself ----------
reset role; select t.connected('pending'); set role authenticated;
select t.as_person('delta_manager');
select t.ok('requests of a party', 'a Portal Customer that is not connected sees nothing', t.issued('PO') is null);
reset role; select t.connected('approved'); set role authenticated;
select t.as_person('delta_manager');
select t.ok('requests of a party', 'connected, it sees the orders issued to it', t.issued('PO', 'C-2') ~ 'C-2/1' and t.issued('PO', 'C-3') is null, t.issued('PO', 'C-'));

-- ---------- acting for the vendor ----------
reset role; select t.act_for('NILE', 'vendor_m'); set role authenticated;
select t.as_person('platform');
select t.ok('requests of a party', 'who acts for the vendor sees the orders of that organization', t.issued('PO') = 'C-3/1=40' and jsonb_array_length(public.fn_issued_goods(t.id('PR-1'))) = 1, t.issued('PO'));
reset role; select t.act_for('OTHER', 'vendor_m'); set role authenticated;
select t.as_person('platform');
select t.ok('requests of a party', 'and not those of another one', t.issued('PO') is null and public.fn_issued_goods(t.id('PR-1')) = '[]', t.issued('PO'));
reset role; select t.act_for(null, null);
