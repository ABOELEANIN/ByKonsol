-- My MAP: a delivered shipment stands at its destination facility, never at the port (owner, 29 Dec 2026). Four processes.
reset role;
set client_min_messages = warning;
create function t.sent_to(k text, module text, dest text, seaport_to text default 'EGALY') returns void language plpgsql security definer as $$ begin
  perform t.ship_of(k, module, case when module in ('LIN', 'LOU') then 'DOMT' else 'OFCL' end);
  update public.shipments set port_of_loading = 'EGSOK', port_of_discharge = seaport_to where id = t.id(k);
  if dest is not null then insert into ops.shipment_plan (shipment_id, tenant_id, destination_site) values (t.id(k), t.id('NILE'), t.id(dest)); end if;
  insert into ops.milestone (shipment_id, tenant_id, event_code, actual_at, source) values (t.id(k), t.id('NILE'), 'DEPARTURE', now() - interval '9 days', 'MANUAL'), (t.id(k), t.id('NILE'), 'ARRIVAL', now() - interval '5 days', 'MANUAL')
    on conflict (shipment_id, event_code) do update set actual_at = excluded.actual_at;
end $$;
create function t.hand_over(k text) returns void language sql security definer as $$
  insert into ops.milestone (shipment_id, tenant_id, event_code, actual_at, source) values (t.id(k), t.id('NILE'), 'DELIVERED', now() - interval '2 days', 'MANUAL')
    on conflict (shipment_id, event_code) do update set actual_at = excluded.actual_at $$;
create function t.stands_at(k text) returns text language sql stable as $$
  select concat_ws(' ', s ->> 'status', case when s ->> 'place_code' = s ->> 'dest_code' then 'port-code' when s ->> 'place_code' is null then 'nowhere' else 'own-code' end, s ->> 'place_kind', s ->> 'lat', s ->> 'lon')
  from jsonb_array_elements(public.fn_my_map(null, false) -> 'shipments') s where s ->> 'id' = t.id(k)::text $$;
grant execute on all functions in schema t to public;
insert into md.unl (tenant_id, row_key, unl_code, unl_name, cnt_code, lat, lon, seaport, airport, cross_border) values
  (t.id('NILE'), 'DLVTN', 'EGQQ1', 'Delivery Town', 'EG', 30.5, 31.5, false, false, false), (t.id('NILE'), 'DLVPT', 'EGQQ2', 'Delivery Port', 'EG', 31.5, 32.5, true, false, false),
  (t.id('NILE'), 'DLVBR', 'EGQQ3', 'Delivery Border', 'EG', 30.9, 34.4, false, false, true);
insert into md.sty (tenant_id, row_key, sty_code) select t.id('NILE'), c, c from unnest(array['FAC', 'WHS', 'FZN', 'HQ']) c where not exists (select 1 from md.sty y where y.sty_code = c);
select t.site('D-GEO', 'NILE'), t.site('D-TOWN', 'NILE'), t.site('D-PORT', 'NILE'), t.site('D-CUST', 'DELTA');
update core.org_locations set site_type = 'FAC', geo = point(31.75, 30.25) where site_id = t.id('D-GEO');
update core.org_locations set site_type = 'WHS', city_name = 'delivery town' where site_id = t.id('D-TOWN');
update core.org_locations set site_type = 'FZN', city_name = 'Delivery Port' where site_id = t.id('D-PORT');
update core.org_locations set site_type = 'HQ', geo = point(28.85, 41.05) where site_id = t.id('D-CUST');
do $$ begin
  perform t.sent_to('D-FIN', 'FIN', 'D-GEO'); perform t.sent_to('D-LIN', 'LIN', 'D-TOWN'); perform t.sent_to('D-FOU', 'FOU', 'D-CUST'); perform t.sent_to('D-LOU', 'LOU', 'D-CUST');
  perform t.sent_to('D-ATPORT', 'FIN', 'D-PORT'); perform t.sent_to('D-NONE', 'FIN', null); perform t.sent_to('D-LOCAL', 'LOU', null, 'EGQQ1'); perform t.sent_to('D-BORDER', 'FIN', null, 'EGQQ3');
end $$;
set role authenticated;
select t.as_person('manager');
select t.ok('delivered', 'before the delivery an import stands in its port', t.stands_at('D-FIN') like 'ARRIVED port-code PORT%', t.stands_at('D-FIN'));
reset role;
do $$ declare k text; begin foreach k in array array['D-FIN', 'D-LIN', 'D-FOU', 'D-LOU', 'D-ATPORT', 'D-NONE', 'D-LOCAL', 'D-BORDER'] loop perform t.hand_over(k); end loop; end $$;
set role authenticated;
select t.as_person('manager');
select t.ok('delivered', 'an import stands at the factory', t.stands_at('D-FIN') = 'DELIVERED own-code FACTORY 30.25 31.75', t.stands_at('D-FIN'));
select t.ok('delivered', 'a facility without a point stands in its town', t.stands_at('D-LIN') = 'DELIVERED own-code WAREHOUSE 30.5 31.5', t.stands_at('D-LIN'));
select t.ok('delivered', 'an export stands at the customer', t.stands_at('D-FOU') = 'DELIVERED own-code OFFICE 41.05 28.85', t.stands_at('D-FOU'));
select t.ok('delivered', 'so does a mainland sale', t.stands_at('D-LOU') = 'DELIVERED own-code OFFICE 41.05 28.85', t.stands_at('D-LOU'));
select t.ok('delivered', 'a facility in a port town without a point is named, and not drawn on the port', t.stands_at('D-ATPORT') = 'DELIVERED own-code ZONE', t.stands_at('D-ATPORT'));
select t.ok('delivered', 'without a facility it is not drawn at the port', t.stands_at('D-NONE') = 'DELIVERED nowhere', t.stands_at('D-NONE'));
select t.ok('delivered', 'nor at a border', t.stands_at('D-BORDER') = 'DELIVERED nowhere', t.stands_at('D-BORDER'));
select t.ok('delivered', 'without a facility a mainland sale stands in its town', t.stands_at('D-LOCAL') = 'DELIVERED port-code SITE 30.5 31.5', t.stands_at('D-LOCAL'));
select t.ok('delivered', 'its card names the facility and the organization', (select s ->> 'place' from jsonb_array_elements(public.fn_my_map(null, false) -> 'shipments') s where s ->> 'id' = t.id('D-FIN')::text) like 'D-GEO · %');
select t.ok('delivered', 'no delivered shipment stands in a port', not exists (select 1 from jsonb_array_elements(public.fn_my_map(null, false) -> 'shipments') s where s ->> 'status' = 'DELIVERED' and not (s ->> 'is_sample')::boolean and s ->> 'place_kind' in ('PORT', 'AIRPORT')));
select t.ok('delivered', 'its storage ended on the day of the delivery', (select (s #>> '{port,out}')::timestamptz::date from jsonb_array_elements(public.fn_my_map(null, false) -> 'shipments') s where s ->> 'id' = t.id('D-FIN')::text) = (now() - interval '2 days')::date);
reset role;
-- the later tests see the map as before
update public.shipments set status = 'CANCELLED' where id in (t.id('D-FIN'), t.id('D-LIN'), t.id('D-FOU'), t.id('D-LOU'), t.id('D-ATPORT'), t.id('D-NONE'), t.id('D-LOCAL'), t.id('D-BORDER'));
