-- One ACID for several shippers of an import (docs/adr/0136): mode OCNS, one consignee, all shippers in the same country of origin.
-- L-1ST carries two requests of two vendors by sea (89_tender_load.sql); its mode and the consignee are changed here by the database itself.
set client_min_messages = warning;
create function t.one(no text) returns text language sql stable security definer as $$ select t.acid('L-1ST', jsonb_build_object('', no)) $$;
create function t.active(k text) returns text language sql stable security definer as $$ select string_agg(a.acid_no || case when a.all_shippers then ' all' else '' end, ', ' order by a.acid_no) from cst.acid a where a.shipment_id = t.id(k) and a.status <> 'CANCELLED' $$;
grant execute on all functions in schema t to public;
create table t.was as select s.mot_code from public.shipments s where s.id = t.id('L-1ST');

set role authenticated;
select t.as_person('manager');
select t.ok('one ACID', 'by OFCL each shipper needs its own', t.journey('L-1ST') -> 'acid_shared' = 'null' and jsonb_array_length(t.journey('L-1ST') -> 'acids') = 2, t.journey('L-1ST') ->> 'acids');
select t.refused('one ACID', 'so one for all is refused', t.one('7777777777777777701'), 'needs the mode OCNS');
reset role;
update public.shipments set mot_code = 'OCNS' where id = t.id('L-1ST');
set role authenticated;
select t.as_person('manager');
select t.ok('one ACID', 'by OCNS, with one consignee and one country, both are possible', t.journey('L-1ST') ->> 'acid_shared' = 'MAY' and jsonb_array_length(t.journey('L-1ST') -> 'acids') = 2, t.journey('L-1ST') ->> 'acids');
select t.refused('one ACID', 'it has 19 digits too', t.one('77'), '19 digits');
do $$ begin perform t.do(t.acid('L-1ST', jsonb_build_object(t.journey('L-1ST') #>> '{parties,0,id}', '7777777777777777711', t.journey('L-1ST') #>> '{parties,1,id}', '7777777777777777712'))); end $$;
select t.ok('one ACID', 'one for each is still taken', t.journey('L-1ST') ->> 'acid_shared' = 'MAY' and t.active('L-1ST') = '7777777777777777711, 7777777777777777712', t.active('L-1ST'));
do $$ begin perform t.do(t.one('7777777777777777701')); end $$;
select t.ok('one ACID', 'one for all takes the place of the numbers of each', t.journey('L-1ST') ->> 'acid_shared' = 'ON' and t.journey('L-1ST') -> 'acids' = '[{"party": null, "name": null, "no": "7777777777777777701"}]' and t.active('L-1ST') = '7777777777777777701 all', t.active('L-1ST'));
select t.ok('one ACID', 'the papers of customs say it once', ops.fn_customs_ref(t.id('L-1ST'), 'ACID') not like '%,%', ops.fn_customs_ref(t.id('L-1ST'), 'ACID'));
do $$ begin perform t.do(t.one('7777777777777777702')); end $$;
select t.ok('one ACID', 'a number that was typed wrong is corrected', t.active('L-1ST') = '7777777777777777702 all', t.active('L-1ST'));
select t.refused('one ACID', 'the number of another shipment', t.one((select a ->> 'no' from jsonb_array_elements(t.journey('L-AIR') -> 'acids') a limit 1)), 'belongs to another shipment');
do $$ begin perform t.do(t.acid('L-1ST', jsonb_build_object(t.journey('L-1ST') #>> '{parties,0,id}', '7777777777777777702', t.journey('L-1ST') #>> '{parties,1,id}', '7777777777777777703'))); end $$;
select t.ok('one ACID', 'back to one for each, the number for all may be that of one shipper', t.journey('L-1ST') ->> 'acid_shared' = 'MAY' and t.active('L-1ST') = '7777777777777777702, 7777777777777777703' and not exists (select 1 from jsonb_array_elements(t.journey('L-1ST') -> 'acids') a where a ->> 'no' is null), t.active('L-1ST'));
do $$ begin perform t.do(t.one('7777777777777777703')); end $$;
select t.ok('one ACID', 'and the number of one shipper that for all', t.active('L-1ST') = '7777777777777777703 all', t.active('L-1ST'));
do $$ begin perform t.do(t.one('7777777777777777701')); end $$;
select t.ok('one ACID', 'a number that left the shipment before can come back, alone', t.active('L-1ST') = '7777777777777777701 all', t.active('L-1ST'));

-- ---------- a shipper that only the shipment names, without a request
reset role;
create table t.own as select s.id, s.counterparty_id, s.port_of_loading, p.origin_site from public.shipments s left join ops.shipment_plan p on p.shipment_id = s.id where s.id = t.id('L-1ST');
update ops.shipment_plan set origin_site = null where shipment_id = t.id('L-1ST');
update public.shipments set counterparty_id = (select o.organization_id from core.organizations o where o.organization_id not in (select p.id from ops.fn_booking_parties(t.id('L-1ST')) p) order by o.organization_id limit 1), port_of_loading = 'TRZZP' where id = t.id('L-1ST');
select t.ok('one ACID', 'the shipper of the shipment itself counts: another country, so no number for all', ops.fn_acid_shared(t.id('L-1ST')) is null, coalesce(ops.fn_acid_shared(t.id('L-1ST')), 'null'));
update public.shipments s set counterparty_id = o.counterparty_id, port_of_loading = o.port_of_loading from t.own o where s.id = o.id;
update ops.shipment_plan p set origin_site = o.origin_site from t.own o where p.shipment_id = o.id;
drop table t.own;

-- ---------- the conditions end ----------
update public.shipments set consignee_organization_id = t.id('T-5') where loaded_on = t.id('L-1ST') and id = t.id('L-B');
set role authenticated;
select t.as_person('manager');
select t.ok('one ACID', 'two consignees: the number for all does not count, each shipper needs its own', t.journey('L-1ST') -> 'acid_shared' = 'null' and (select count(*) from jsonb_array_elements(t.journey('L-1ST') -> 'acids') a where a ->> 'no' is null) = 2, t.journey('L-1ST') ->> 'acids');
reset role;
select t.ok('one ACID', 'and Customs sees it missing', cst.fn_authorize_checks(t.id('L-1ST')) @> '[{"code": "ACID_NUMBER", "ok": "NO"}]');
update public.shipments set consignee_organization_id = null where id = t.id('L-B');
update public.shipments set port_of_loading = 'TRZZP' where id = t.id('L-B');
create table t.origin as select shipment_id, origin_site from ops.shipment_plan where shipment_id = t.id('L-B');
update ops.shipment_plan set origin_site = null where shipment_id = t.id('L-B');
select t.ok('one ACID', 'two countries of origin: nor then', ops.fn_acid_shared(t.id('L-1ST')) is null);
update ops.shipment_plan p set origin_site = o.origin_site from t.origin o where p.shipment_id = o.shipment_id;
select t.ok('one ACID', 'the conditions are met again, and it counts again', ops.fn_acid_shared(t.id('L-1ST')) = 'ON');
set role authenticated;
select t.as_person('other_manager');
select t.refused('one ACID', 'another organization enters none', t.one('7777777777777777709'), 'Shipment not found');
select t.refused('one ACID', 'nor asks the rule', format('select ops.fn_acid_shared(%L)', t.id('L-1ST')), 'permission denied');
reset role;
update public.shipments s set port_of_loading = a.port_of_loading from public.shipments a where s.id = t.id('L-B') and a.id = t.id('L-A');
update public.shipments set mot_code = (select mot_code from t.was) where id = t.id('L-1ST');
drop table t.was, t.origin;
