-- The places of both sides decide between FIN or FOU and LIN or LOU (docs/adr/0084): seen by the seller and by the buyer, with sites
-- in another area, an ACID that is not required, and the permit of the zone authority before the declaration.
set client_min_messages = warning;
reset role;
select t.both_ways(false);
-- NILE is here (a zone with its name, or the mainland), DELTA there; both organizations say the same
create function t.placed(own text, own_zone text, other text, other_zone text) returns void language plpgsql security definer as $$ begin
  update core.organizations o set operating_regime = case x.area when 'DOMESTIC' then 'MNLD' when 'FREE_ZONE' then 'PUFZ' when 'ECONOMIC_ZONE' then 'SPZN' end, zone_name = x.zone
    from (values ('NILE', own, own_zone), ('DELTA', other, other_zone)) x (k, area, zone) where o.organization_id = t.id(x.k);
  update core.organization_partners c set customs_area = x.area, zone_name = x.zone, is_foreign = null
    from (values ('NILE', 'DELTA', other, other_zone), ('DELTA', 'NILE', own, own_zone)) x (tenant, party, area, zone), core.organizations a, core.organizations b
    where a.organization_id = t.id(x.tenant) and b.organization_id = t.id(x.party) and c.organization_uid = a.org_uid and c.partner_uid = b.org_uid; end $$;
create function t.crosses(a text, b text, site text default null) returns boolean language sql stable security definer as $$ select ops.fn_crosses(t.id(a), t.id(b), t.id(site)) $$;
create function t.rel_of(party text) returns uuid language sql stable security definer as $$ select r.id from public.partner_relationships r where r.tenant_id = t.id('NILE') and r.partner_org_id = t.id(party) $$;
create function t.places_ok(k text) returns text language sql stable as $$ select format('select t.places_checked(%L)', k) $$;
create function t.places_checked(k text) returns void language sql stable security definer as $$ select ops.fn_places_ok(t.id(k)) $$;
create function t.placed_ship(k text, module text) returns void language plpgsql security definer as $$ begin perform t.ship_of(k, module, case when module = 'LIN' then 'DOMT' else 'OFCL' end); update public.shipments set by_places = true where id = t.id(k); end $$;
create function t.exempt(k text, p jsonb) returns text language sql stable as $$ select format('select public.fn_acid_exemption_save(%L, %L)', t.id(k), p) $$;
create function t.fitting(k text) returns text language sql stable as $$ select string_agg(p ->> 'no', ' ' order by (p ->> 'no')::int) from jsonb_array_elements(t.cf_got(k) #> '{permit,procedures}') p where (p ->> 'fits')::boolean $$;
create function t.file_opens(k text) returns void language sql security definer as $$ select cst.fn_file_open(t.id(k)) $$;
grant execute on all functions in schema t to public;

-- ---------- the table of places, seen from both sides ----------
do $$ declare x record; begin
  for x in select * from (values
    ('DOMESTIC', null, 'DOMESTIC', null, false), ('DOMESTIC', null, 'FREE_ZONE', 'Zone A', true), ('DOMESTIC', null, 'ECONOMIC_ZONE', 'Zone E', true),
    ('FREE_ZONE', 'Zone A', 'DOMESTIC', null, true), ('FREE_ZONE', 'Zone A', 'FREE_ZONE', 'Zone A', true), ('FREE_ZONE', 'Zone A', 'FREE_ZONE', 'Zone B', true),
    ('FREE_ZONE', 'Zone A', 'ECONOMIC_ZONE', 'Zone E', true), ('ECONOMIC_ZONE', 'Zone E', 'DOMESTIC', null, true), ('ECONOMIC_ZONE', 'Zone E', 'ECONOMIC_ZONE', 'Zone E', true),
    ('ECONOMIC_ZONE', 'Zone E', 'FREE_ZONE', 'Zone A', true)) v (own, own_zone, other, other_zone, crosses) loop
    perform t.placed(x.own, x.own_zone, x.other, x.other_zone);
    perform t.ok('places', format('%s and %s %s: %s, for the seller and for the buyer', x.own, x.other, coalesce(x.other_zone, ''), case when x.crosses then 'FOU and FIN' else 'LOU and LIN' end),
      t.crosses('NILE', 'DELTA') = x.crosses and t.crosses('DELTA', 'NILE') = x.crosses);
  end loop; end $$;

-- ---------- sites in another area ----------
select t.placed('DOMESTIC', null, 'DOMESTIC', null);
set role authenticated;
select t.as_person('purchaser');
select t.refused('places', 'Purchasing does not place a site', format('select public.fn_site_area_save(%L, ''FREE_ZONE'', ''Zone A'')', t.id('P-OWN')), 'Only the Logistics Manager');
select t.as_person('manager');
select t.ok('places', 'sites in one area are no question on a new request', public.fn_shipment_start_choices() -> 'sites' = '[]');
select t.refused('places', 'a zone without its name', format('select public.fn_site_area_save(%L, ''FREE_ZONE'', '' '')', t.id('P-OWN')), 'name of the zone');
select t.refused('places', 'a site of another organization', format('select public.fn_site_area_save(%L, ''FREE_ZONE'', ''Zone A'')', t.id('P-DELTA')), 'site was not found');
do $$ begin perform public.fn_site_area_save(t.id('P-OWN'), 'FREE_ZONE', 'Zone A'); end $$;
select t.ok('places', 'a site in a zone crosses the border, the organization itself does not', t.crosses('NILE', 'DELTA', 'P-OWN') and not t.crosses('NILE', 'DELTA'));
select t.ok('places', 'now the new request asks for the site', jsonb_path_exists(public.fn_shipment_start_choices() -> 'sites', '$[*] ? (@.area == "FREE_ZONE")'), public.fn_shipment_start_choices() ->> 'sites');
do $$ begin perform public.fn_site_area_save(t.id('P-OWN'), '', null); perform public.fn_site_area_save(t.id('P-DELTA'), 'ECONOMIC_ZONE', 'Zone E', t.rel_of('DELTA')); end $$;
select t.ok('places', 'the site of a customer has its own area too', jsonb_path_exists(public.fn_site_areas(t.rel_of('DELTA')), '$.sites[*] ? (@.area == "ECONOMIC_ZONE" && @.zone == "Zone E")'), public.fn_site_areas(t.rel_of('DELTA'))::text);
do $$ begin perform public.fn_site_area_save(t.id('P-DELTA'), '', null, t.rel_of('DELTA')); end $$;
select t.as_person('other_manager');
select t.ok('places', 'another organization sees none of them', public.fn_site_areas(t.rel_of('DELTA')) is null);

-- ---------- an external organization says where it is from the start ----------
select t.as_person('manager');
select t.refused('places', 'a new one in Egypt without its area', t.rpc('fn_pv2_save_partner', jsonb_build_object('tenant_id', t.id('NILE'), 'name', 'Placed Mill', 'country', 'EG', 'roles', jsonb_build_array('VND'))), 'Choose mainland');
select t.refused('places', 'nor a zone without its name', t.rpc('fn_pv2_save_partner', jsonb_build_object('tenant_id', t.id('NILE'), 'name', 'Placed Mill', 'country', 'EG', 'area', 'FREE_ZONE', 'roles', jsonb_build_array('VND'))), 'name of the zone');
select t.keep('rel PLACED', public.fn_pv2_save_partner(jsonb_build_object('tenant_id', t.id('NILE'), 'name', 'Placed Mill', 'country', 'EG', 'area', 'FREE_ZONE', 'zone', 'Zone A', 'roles', jsonb_build_array('VND'))));
select t.ok('places', 'kept with its zone', public.fn_party_area(t.id('rel PLACED')) @> '{"area": "FREE_ZONE", "zone": "Zone A"}');

-- ---------- a booking waits for both places, and for places that still fit ----------
reset role;
select t.placed('DOMESTIC', null, 'FREE_ZONE', 'Zone A');
select t.placed_ship('PL-1', 'FIN'), t.placed_ship('PL-2', 'FOU'), t.placed_ship('PL-3', 'LIN');
select t.ok('places', 'both known and right', t.opens(t.places_ok('PL-1')));
select t.refused('places', 'a LIN from a zone', t.places_ok('PL-3'), 'cross the customs border');
select t.placed('DOMESTIC', null, 'DOMESTIC', null);
select t.refused('places', 'the vendor moved to the mainland', t.places_ok('PL-1'), 'on the mainland now');
select t.placed('DOMESTIC', null, null, null);
select t.refused('places', 'nobody said where the vendor is', t.places_ok('PL-3'), 'external organization is');
update core.organizations set operating_regime = null, zone_name = null where organization_id = t.id('NILE');
update cst.zone_licence set valid_to = current_date - 1 where tenant_id = t.id('NILE') and valid_from < current_date - 1;
select t.placed('DOMESTIC', null, 'FREE_ZONE', 'Zone A');

-- ---------- ACID not required ----------
set role authenticated;
select t.as_person('manager');
select t.ok('places', 'possible for a purchase from a zone, not for a sale', public.fn_acid_exemption(t.id('PL-1')) = '{"may": true, "now": null}' and public.fn_acid_exemption(t.id('PL-2')) is null, public.fn_acid_exemption(t.id('PL-1'))::text);
select t.refused('places', 'an exemption without its paper', t.exempt('PL-1', '{"reason": "Purchase from a zone"}'), 'reason and the paper');
select t.as_person('purchaser');
select t.refused('places', 'Purchasing records none', t.exempt('PL-1', '{"reason": "x", "paper": "y"}'), 'Only the Logistics Director');
select t.as_person('other_manager');
select t.ok('places', 'another organization sees none', public.fn_acid_exemption(t.id('PL-1')) is null);
select t.as_person('manager');
do $$ begin perform t.do(t.exempt('PL-1', '{"reason": "Purchase from a zone", "paper": "Letter 7"}')); end $$;
reset role;
select t.placed_ship('PL-4', 'FIN');
select t.ok('places', 'it counts for the next purchase from this vendor too, and the booking asks for no number', cst.fn_acid_exempt(t.id('PL-4')) is not null and ops.fn_booking_acids(t.id('PL-1')) is null);
select t.placed('DOMESTIC', null, 'FREE_ZONE', 'Zone B');
select t.ok('places', 'another zone of the vendor ends it', cst.fn_acid_exempt(t.id('PL-1')) is null);
select t.placed('DOMESTIC', null, 'FREE_ZONE', 'Zone A');
set role authenticated;
select t.as_person('manager');
select t.ok('places', 'who, when, why and which paper', public.fn_acid_exemption(t.id('PL-1')) -> 'now' @> jsonb_build_object('reason', 'Purchase from a zone', 'paper', 'Letter 7', 'on', current_date), public.fn_acid_exemption(t.id('PL-1'))::text);
do $$ begin perform t.do(t.exempt('PL-1', '{"end": true}')); end $$;
select t.ok('places', 'taken back', public.fn_acid_exemption(t.id('PL-1')) = '{"may": true, "now": null}');

-- ---------- the permit of the zone authority ----------
reset role;
select t.file_opens('PL-1'), t.file_opens('PL-2');
set role authenticated;
select t.as_person('manager');
select t.ok('places', 'the file opens with the real places', t.cf_got('PL-1') -> 'file' @> '{"from_place": "FREE_ZONE", "to_place": "MAINLAND"}' and t.cf_got('PL-2') -> 'file' @> '{"from_place": "MAINLAND", "to_place": "FREE_ZONE"}', t.cf_got('PL-1') ->> 'file');
select t.ok('places', 'goods into the zone: the procedures from the local market fit', t.fitting('PL-2') like '1 2 3 4 5 6 7 %' and t.cf_got('PL-2') #>> '{permit,authority}' = 'GAFI', t.fitting('PL-2'));
do $$ begin perform t.do(t.cf_moves('PL-1', 'FREE_ZONE', 'MAINLAND', 'SELL', '{"earlier": false}')); perform t.do(t.cf_route('PL-1', 'IM10', 'IP01')); end $$;
select t.refused('places', 'the line of the checklist follows the permit', t.cf_item('PL-1', 'ZONE'), 'PERMIT OF THE ZONE');
select t.refused('places', 'a permit without its number', t.cf_permit('PL-1', '{"no": ""}'), 'number and the day');
select t.refused('places', 'a permit of tomorrow', t.cf_permit('PL-1', jsonb_build_object('issued_on', current_date + 1)), 'in the future');
do $$ begin perform t.do(t.cf_permit('PL-1', '{"procedure": 17}')); end $$;
select t.ok('places', 'the permit ticks the checklist and stands in the history', jsonb_path_exists(t.cf_got('PL-1'), '$.items[*] ? (@.step == "ZONE" && @.status == "DONE" && @.reference == "ZP-PL-1")') and jsonb_path_exists(t.cf_got('PL-1'), '$.events[*] ? (@.kind == "PERMIT")'), t.cf_got('PL-1') ->> 'items');
do $$ begin perform t.cf_all('PL-1', 'PREPARE'); perform t.do(t.cf_permit('PL-1', jsonb_build_object('procedure', 17, 'issued_on', current_date - 9, 'valid_until', current_date - 1))); end $$;
select t.as_person('approver');
select t.refused('places', 'no declaration on a permit that is over', t.cf_step('PL-1', 'READY', 'Broker'), 'still valid');
select t.as_person('manager');
do $$ begin perform t.do(t.cf_permit('PL-1', '{"procedure": 17}')); end $$;
select t.as_person('approver');
do $$ begin perform t.do(t.cf_step('PL-1', 'READY', 'Broker')); end $$;
select t.ok('places', 'ready with a valid permit', t.cf_state('PL-1') = 'READY');
select t.as_person('manager');
select t.ok('places', 'goods from abroad to the mainland ask for no permit', jsonb_typeof(t.cf_got('CF-1') -> 'permit') = 'null');
select t.as_person('delta_manager');
select t.refused('places', 'another organization enters no permit', t.cf_permit('PL-1'), 'was not found');

-- goods between two projects of one zone, and of two zones
reset role;
select t.placed('FREE_ZONE', 'Zone A', 'FREE_ZONE', 'Zone A');
select t.placed_ship('PL-5', 'FOU');
select t.file_opens('PL-5');
set role authenticated;
select t.as_person('manager');
create temp table in_one_zone as select t.fitting('PL-5') as fits;
reset role;
select t.placed('FREE_ZONE', 'Zone A', 'FREE_ZONE', 'Zone B');
set role authenticated;
select t.as_person('manager');
select t.ok('places', 'inside one zone and between two zones the procedures differ, and both have some', fits <> '' and t.fitting('PL-5') <> '' and fits <> t.fitting('PL-5'), format('%s | %s', fits, t.fitting('PL-5'))) from in_one_zone;
reset role;
select t.ok('places', 'every movement of a zone has a procedure', not exists (select 1 from unnest(array['IN:ABROAD', 'IN:MAINLAND', 'IN:SAME_ZONE', 'IN:OTHER_ZONE', 'OUT:ABROAD', 'OUT:MAINLAND', 'OUT:SAME_ZONE', 'OUT:OTHER_ZONE']) m where not exists (select 1 from cst.zone_procedure z where m = any (z.moves))));
-- the files after this one use the same organizations both ways again
select t.placed('DOMESTIC', null, 'DOMESTIC', null);
select t.both_ways(true);
