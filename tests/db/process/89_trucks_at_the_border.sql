-- My MAP: a truck never stands in a seaport; in transit it stands at the cross-border customs site (owner, 29 Dec 2026).
reset role;
set client_min_messages = warning;
insert into md.unl (tenant_id, row_key, unl_code, unl_name, cnt_code, lat, lon, seaport, airport, cross_border) values
  (t.id('NILE'), 'TRKEG', 'EGQQ5', 'Truck Gate (Egypt – Türkiye)', 'EG', 31.5, 25.15, false, false, true), (t.id('NILE'), 'TRKTR', 'TRQQ5', 'Truck Gate West', 'TR', 31.52, 25.12, false, false, true);
select t.site('K-FACTORY', 'NILE'), t.site('K-CUSTOMER', 'DELTA');
update core.org_locations set site_type = 'FAC', geo = point(31.75, 30.25) where site_id = t.id('K-FACTORY');
update core.org_locations set site_type = 'WHS', geo = point(28.85, 30.05) where site_id = t.id('K-CUSTOMER');
create function t.truck(k text, module text, ld text, pol text, pod text, planned boolean default true) returns void language plpgsql security definer as $$ begin
  perform t.ship_of(k, module, case when module in ('LIN', 'LOU') then 'DOMT' else ld end);
  update public.shipments set port_of_loading = pol, port_of_discharge = pod where id = t.id(k);
  if planned then insert into ops.shipment_plan (shipment_id, tenant_id, origin_site, destination_site) values (t.id(k), t.id('NILE'), t.id('K-FACTORY'), t.id('K-CUSTOMER')); end if;
end $$;
create function t.reached(k text, event text, days int) returns void language sql security definer as $$
  insert into ops.milestone (shipment_id, tenant_id, event_code, actual_at, source) values (t.id(k), t.id('NILE'), event, now() - make_interval(days => days), 'MANUAL')
    on conflict (shipment_id, event_code) do update set actual_at = excluded.actual_at $$;
create function t.truck_at(k text) returns text language sql stable as $$
  select concat_ws(' ', s ->> 'status', coalesce(case when length(s ->> 'place_code') = 36 then 'facility' else s ->> 'place_code' end, 'nowhere'), s ->> 'place_kind', s ->> 'lat', s ->> 'lon', s #>> '{border,cc}', s #>> '{border,code}')
  from jsonb_array_elements(public.fn_my_map(null, false) -> 'shipments') s where s ->> 'id' = t.id(k)::text $$;
create function t.truck_ends(k text) returns text language sql stable as $$
  select (s -> 'ends')::text from jsonb_array_elements(public.fn_my_map(null, false) -> 'shipments') s where s ->> 'id' = t.id(k)::text $$;
grant execute on all functions in schema t to public;
do $$ begin
  perform t.truck('K-IFTL', 'FOU', 'IFTL', 'EGALY', 'TRQQ5'); perform t.truck('K-ILTL', 'FOU', 'ILTL', 'EGQQ5', 'EGSOK'); perform t.truck('K-IGRP', 'FIN', 'IGRP', 'EGSOK', 'EGQQ5');
  perform t.truck('K-PORTS', 'FOU', 'IFTL', 'EGALY', 'EGSOK'); perform t.truck('K-UNKNOWN', 'FOU', 'IFTL', 'EGALY', 'EGSOK', false); perform t.truck('K-HOME', 'LOU', null, 'EGALY', 'EGSOK');
  perform t.truck('K-SHIP', 'FOU', 'OFCL', 'EGALY', 'EGQQ5'); perform t.truck('K-RAIL', 'FOU', null, 'EGALY', 'EGQQ5');
  insert into ops.leg (shipment_id, tenant_id, seq, mode) values (t.id('K-RAIL'), t.id('NILE'), 1, 'RAIL') on conflict (shipment_id, seq) do update set mode = 'RAIL';
end $$;
set role authenticated;
select t.as_person('manager');
select t.ok('trucks', 'before it leaves, a truck stands at the facility of origin: ' || k, t.truck_at(k) = 'BOOKED facility FACTORY 30.25 31.75', t.truck_at(k)) from unnest(array['K-IFTL', 'K-ILTL', 'K-IGRP', 'K-PORTS', 'K-HOME']) k;
select t.ok('trucks', 'without a facility it is not drawn in the port', t.truck_at('K-UNKNOWN') = 'BOOKED nowhere', t.truck_at('K-UNKNOWN'));
select t.ok('trucks', 'a container by sea still waits in its port', t.truck_at('K-SHIP') like 'BOOKED EGALY PORT%', t.truck_at('K-SHIP'));
select t.ok('trucks', 'and so does a train', t.truck_at('K-RAIL') like 'BOOKED EGALY%', t.truck_at('K-RAIL'));
select t.ok('trucks', 'a line of SHIPMENTS names the shipper and the consignee', count(*) > 0 and bool_and(r ? 'shipper' and r ? 'consignee' and coalesce(r ->> 'shipper', r ->> 'consignee') is not null), count(*)::text)
  from jsonb_array_elements(public.fn_shipment_board('', '', '', 1) -> 'rows') r;
reset role;
do $$ declare k text; begin foreach k in array array['K-IFTL', 'K-ILTL', 'K-IGRP', 'K-PORTS', 'K-UNKNOWN', 'K-HOME', 'K-SHIP', 'K-RAIL'] loop perform t.reached(k, 'DEPARTURE', 3); end loop; end $$;
set role authenticated;
select t.as_person('manager');
select t.ok('trucks', 'in transit an IFTL stands at the crossing, with the country on the other side', t.truck_at('K-IFTL') = 'IN_TRANSIT TRQQ5 CUSTOMS 31.52 25.12 EG EGQQ5', t.truck_at('K-IFTL'));
select t.ok('trucks', 'an ILTL at the crossing it leaves through', t.truck_at('K-ILTL') = 'IN_TRANSIT EGQQ5 CUSTOMS 31.5 25.15 TR TRQQ5', t.truck_at('K-ILTL'));
select t.ok('trucks', 'a IGRP at the crossing it comes in through', t.truck_at('K-IGRP') = 'IN_TRANSIT EGQQ5 CUSTOMS 31.5 25.15 TR TRQQ5', t.truck_at('K-IGRP'));
select t.ok('trucks', 'without a crossing it is on the road between its facilities: ' || k, t.truck_at(k) = 'IN_TRANSIT nowhere' and t.truck_ends(k) = '[30.25, 31.75, 30.05, 28.85]', concat_ws(' ', t.truck_at(k), t.truck_ends(k))) from unnest(array['K-PORTS', 'K-HOME']) k;
select t.ok('trucks', 'a ship and a train are on their way, wherever they go: ' || k, t.truck_at(k) = 'IN_TRANSIT nowhere' and t.truck_ends(k) not like '%30.05%', concat_ws(' ', t.truck_at(k), t.truck_ends(k))) from unnest(array['K-SHIP', 'K-RAIL']) k;
reset role;
do $$ declare k text; begin foreach k in array array['K-IFTL', 'K-IGRP', 'K-UNKNOWN'] loop perform t.reached(k, 'ARRIVAL', 2); end loop; end $$;
set role authenticated;
select t.as_person('manager');
select t.ok('trucks', 'it stays at the crossing until the delivery', t.truck_at('K-IFTL') like 'ARRIVED TRQQ5 CUSTOMS%' and t.truck_at('K-IGRP') like 'ARRIVED EGQQ5 CUSTOMS%', concat_ws(' / ', t.truck_at('K-IFTL'), t.truck_at('K-IGRP')));
select t.ok('trucks', 'and is not drawn in a port of arrival', t.truck_at('K-UNKNOWN') = 'ARRIVED nowhere', t.truck_at('K-UNKNOWN'));
reset role;
do $$ begin perform t.reached('K-IGRP', 'DELIVERED', 1); end $$;
set role authenticated;
select t.as_person('manager');
select t.ok('trucks', 'delivered, it stands at the destination facility', t.truck_at('K-IGRP') = 'DELIVERED facility WAREHOUSE 30.05 28.85', t.truck_at('K-IGRP'));
reset role;
-- the later tests see the map as before
update public.shipments set status = 'CANCELLED' where id = any (array[t.id('K-IFTL'), t.id('K-ILTL'), t.id('K-IGRP'), t.id('K-PORTS'), t.id('K-UNKNOWN'), t.id('K-HOME'), t.id('K-SHIP'), t.id('K-RAIL')]);
