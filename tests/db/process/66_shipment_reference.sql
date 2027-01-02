-- The reference of a shipment: organization, flow, mode of transport and number (20261226053000).
set client_min_messages = warning;
insert into public.modules (code, name, direction, scope) select x.c::public.module_code, x.n, x.d::public.shipment_direction, 'LOCAL' from (values ('LIN', 'Local Inbound', 'INBOUND'), ('LOU', 'Local Outbound', 'OUTBOUND')) x(c, n, d) where not exists (select 1 from public.modules m where m.code::text = x.c);
create function t.ref_new(flow text, mot text, ref text default '') returns text language plpgsql security definer set search_path = '' as $$
declare v text; begin
  insert into public.shipments (tenant_id, template_id, module_id, reference, mot_code) select t.id('NILE'), t.id('template'), m.id, ref, mot from public.modules m where m.code::text = flow returning reference into v;
  return v; end $$;
create function t.ref_leg(ref text) returns text language sql stable security definer set search_path = '' as $$ select concat_ws(' ', l.mode, coalesce(l.load_type, '-')) from ops.leg l join public.shipments s on s.id = l.shipment_id where s.reference = ref and l.seq = 1 $$;
create temp table kept as select trade_name_en was from core.organizations where organization_id = t.id('NILE');
update core.organizations set trade_name_en = 'MNLD MILLS' where organization_id = t.id('NILE');
select t.ok('shipment reference', 'a trade name that starts with the operating regime gives its four letters', ops.fn_ref_prefix(t.id('NILE')) = 'MNLD', ops.fn_ref_prefix(t.id('NILE')));
update core.organizations set trade_name_en = 'MNLDX MILLS' where organization_id = t.id('NILE');
select t.ok('shipment reference', 'another name gives its first three letters', ops.fn_ref_prefix(t.id('NILE')) = 'MNL', ops.fn_ref_prefix(t.id('NILE')));
update core.organizations o set trade_name_en = k.was from kept k where o.organization_id = t.id('NILE');
create temp table ref (k text primary key, v text);
create temp table org as select ops.fn_ref_prefix(t.id('NILE')) as p;
select t.ok('shipment reference', 'the organization has three letters or digits', (select p ~ '^[A-Z0-9]{3}$' from org), (select p from org));
insert into ref select 'fcl', t.ref_new('FOU', 'ofcl');
insert into ref select 'air', t.ref_new('FOU', 'APAX');
insert into ref select 'own', t.ref_new('FOU', 'ILTL', 'ERP-77');
insert into ref select 'none', t.ref_new('FOU', null);
insert into ref select 'truck', t.ref_new('LOU', 'RTEGJM-DY42');
insert into ref select 'local', t.ref_new('LIN', null);
select t.ok('shipment reference', 'mode and number stand in it', (select v from ref where k = 'fcl') = (select p || '-FOU-OFCL-0001' from org), (select v from ref where k = 'fcl'));
select t.ok('shipment reference', 'all modes of a flow share one count', (select v from ref where k = 'air') = (select p || '-FOU-APAX-0002' from org), (select v from ref where k = 'air'));
select t.ok('shipment reference', 'a reference of another system is kept', (select v from ref where k = 'own') = 'ERP-77');
select t.ok('shipment reference', 'without a mode it has none yet', (select v from ref where k = 'none') = (select p || '-FOU-0003' from org), (select v from ref where k = 'none'));
select t.ok('shipment reference', 'at home it says DOMT, and an older link that names the truck gives the truck of the shipment', (select v from ref where k = 'truck') = (select p || '-LOU-DOMT-0001' from org) and (select mot_code || ' ' || truck_code from public.shipments where reference = (select v from ref where k = 'truck')) = 'DOMT RTEGJM-DY42', (select v from ref where k = 'truck'));
select t.ok('shipment reference', 'the journey begins with the mode', (select string_agg(t.ref_leg(v), ',' order by k) from ref where k in ('fcl', 'air', 'own', 'truck')) = 'AIR -,SEA OFCL,LAND ILTL,LAND -', (select string_agg(t.ref_leg(v), ',' order by k) from ref));
insert into ref select 'dom', t.ref_new('LIN', 'DOMT');
select t.ok('shipment reference', 'DOMT goes by land, and no truck is known yet', (select v from ref where k = 'dom') like '%-LIN-DOMT-%' and exists (select from ops.leg l join public.shipments s on s.id = l.shipment_id where s.reference = (select v from ref where k = 'dom') and l.mode = 'LAND' and s.truck_code is null));
select t.refused('shipment reference', 'a truck of the city does not go abroad', $$select t.ref_new('FOU', 'PUEGDB-SC42')$$, 'fits this kind of shipment');
select t.refused('shipment reference', 'nor does DOMT', $$select t.ref_new('FOU', 'DOMT')$$, 'fits this kind of shipment');
select t.ok('shipment reference', 'the trucks are no modes of transport any more', ops.fn_flow_modes('LIN') = '{DOMT,DEXP}' and ops.fn_flow_modes('LOU') = '{DOMT,DEXP}');
select t.refused('shipment reference', 'nor a container by local transport', $$select t.ref_new('LIN', 'OFCL')$$, 'fits this kind of shipment');

-- the mode told later completes the reference once; a correction leaves it
do $$ declare s uuid := (select id from public.shipments where reference = (select v from ref where k = 'none')); r text; begin
  insert into ops.leg (shipment_id, tenant_id, seq, mode) values (s, t.id('NILE'), 1, 'SEA');
  select reference into r from public.shipments where id = s;
  insert into ref values ('sea', r);
  update ops.leg set mode = 'OLCL' where shipment_id = s and seq = 1;
  select reference into r from public.shipments where id = s;
  insert into ref values ('told', r);
  update ops.leg set mode = 'AIR' where shipment_id = s and seq = 1;
  select reference into r from public.shipments where id = s;
  insert into ref values ('later', r);
  s := (select id from public.shipments where reference = (select v from ref where k = 'local'));
  insert into ops.leg (shipment_id, tenant_id, seq, mode) values (s, t.id('NILE'), 1, 'TRGCDV-AX03');
  select reference into r from public.shipments where id = s;
  insert into ref values ('trailer', r);
end $$;
select t.ok('shipment reference', 'sea alone does not say OFCL or OLCL', (select v from ref where k = 'sea') = (select v from ref where k = 'none'));
select t.ok('shipment reference', 'the mode told later completes it', (select v from ref where k = 'told') = (select p || '-FOU-OLCL-0003' from org), (select v from ref where k = 'told'));
select t.ok('shipment reference', 'a later change of mode leaves it', (select v from ref where k = 'later') = (select v from ref where k = 'told'));
select t.ok('shipment reference', 'a trailer told later completes a local one, and is its truck', (select v from ref where k = 'trailer') = (select p || '-LIN-DOMT-0001' from org) and (select truck_code from public.shipments where reference = (select v from ref where k = 'trailer')) = 'TRGCDV-AX03', (select v from ref where k = 'trailer'));

-- a web link names the mode in its field "mode"
create temp table ref_order as select o.order_no from public.purchase_orders o where o.id = t.id('UP-1');
create temp table ref_hook as select public.fn_flow_webhook_start('hook-1', 'REF-A', jsonb_build_object('mode', 'ofcl', 'lines', '[{"line_no": 1, "qty": 1}]'::jsonb, 'order_no', (select order_no from ref_order))) as a, public.fn_flow_webhook_start('hook-1', 'REF-B', jsonb_build_object('mode', 'RTEGJM-DY42', 'order_no', (select order_no from ref_order))) as b;
select t.ok('shipment reference', 'a shipment from a web link gets one too', (select a ->> 'reference' ~ '-FIN-OFCL-[0-9]{4}$' from ref_hook), (select a::text from ref_hook));
select t.ok('shipment reference', 'and a mode that does not fit is refused with the reason', (select not (b ->> 'ok')::boolean and b ->> 'error' like '%fits this kind of shipment%' from ref_hook), (select b::text from ref_hook));
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(t.up_sql('REF-PO', jsonb_build_object('approved_on', current_date - 4, 'approval_ref', 'ERP-R'))); perform t.keep('REF-PO', (select id from public.purchase_orders where order_no = 'REF-PO')); perform t.trust('REF-PO');
  perform t.keep('REF-M', public.fn_flow_start_manual(t.id('template'), null, 'REF-PO', 'ILTL')); end $$;
reset role;
select t.ok('shipment reference', 'START A RUN with a mode', (select reference ~ '-FIN-ILTL-[0-9]{4}$' from public.shipments where id = t.id('REF-M')), (select reference from public.shipments where id = t.id('REF-M')));
-- the form of a new shipment, as the person
set role authenticated;
do $$ declare v uuid; begin
  insert into public.shipments (tenant_id, template_id, module_id, reference, mot_code, status) values (t.id('NILE'), t.id('template'), t.id('module'), '', 'OFCL', 'PENDING') returning id into v;
  perform t.keep('REF-F', v);
end $$;
reset role;
select t.ok('shipment reference', 'NEW SHIPMENT gives one to the person', (select reference ~ '-FIN-OFCL-[0-9]{4}$' from public.shipments where id = t.id('REF-F')), (select reference from public.shipments where id = t.id('REF-F')));
