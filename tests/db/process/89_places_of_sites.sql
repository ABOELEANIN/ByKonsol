-- Every site has a defined place (docs/adr/0072): a UN/LOCODE, or a location of the list LOCATIONS & SITES of a Portal Customer.
reset role;
set client_min_messages = warning;
select set_config('request.jwt.claims', '{}', false), set_config('request.jwt.claim.sub', '', false), set_config('byk.ctx', '', false);
update public.mdx_tables set cols = cols || (select jsonb_agg(c) from jsonb_array_elements('[{"n": "CNT_CODE", "t": "text", "ref": "CNT"}, {"n": "CITY", "t": "text"}, {"n": "ADDRESS", "t": "text"}, {"n": "LAT", "t": "number"}, {"n": "LON", "t": "number"}, {"n": "ACTIVE", "t": "yesno"}]') c
  where not cols @> jsonb_build_array(jsonb_build_object('n', c ->> 'n'))) where code = 'LOC' and tenant_id is null and not cols @> '[{"n": "LAT"}]';
insert into core.org_locations (site_id, org_uid, name_ar, name_en, country_code) select t.keep(k, gen_random_uuid()), t.org(o)::core.org_uid, n, n, 'EG'
  from (values ('PS-OWN', 'NILE', 'Placeless own'), ('PS-ALIEN', 'OTHER', 'Placeless alien')) v (k, o, n);
insert into goods_services.site (organization_uid, site_code, name_ar, name_en) values (t.org('NILE'), 'PS-STOCK', 'Placeless store', 'Placeless store');
insert into md.unl (row_key, tenant_id, unl_code, unl_name, un_name, cnt_code, airport, active) values ('EGZZA', t.id('BYK'), 'EGZZA', 'Zed airport', 'Zedtown', 'EG', true, true);
create function t.ps_rel() returns uuid language sql stable security definer as $$ select t.id('contact_rel') $$;
create function t.ps_site(more jsonb) returns text language sql stable as $$ select format('select public.fn_pv2_save_site(%L)', jsonb_build_object('rel_id', t.ps_rel(), 'name', 'Placed') || more) $$;
create function t.ps_loc(code text, more jsonb default '{}') returns text language sql stable as $$
  select format('select public.fn_place_new(%L, %L)', t.id('NILE'), jsonb_build_object('code', code, 'name', 'Yard of ' || code, 'country', 'EG', 'city', 'Somewhere') || more) $$;
create function t.ps_found(q text, cnt text default null) returns text language sql stable as $$ select coalesce(string_agg(s.place, ' '), '') from public.fn_place_search(t.id('NILE'), q, cnt) s $$;
create function t.ps_open(q text default null) returns text language sql stable as $$ select coalesce(string_agg(x ->> 'site', ', ' order by x ->> 'site' collate "C"), '') from jsonb_array_elements(public.fn_sites_without_place(q) -> 'rows') x $$;
create function t.ps_row(k text) returns text language sql stable security definer as $$ select concat_ws(' ', l.loc_code, l.place_loc, l.city_name, l.country_code) from core.org_locations l where l.site_id = t.id(k) $$;
create function t.ps_point(k text) returns text language sql stable security definer as $$ select p.lat || ' ' || p.lon from ops.fn_facility_place(t.id(k)) p $$;
grant execute on all functions in schema t to public;

set role authenticated;
select t.as_person('manager');
-- a location is made while a site is filled in
select t.refused('places of sites', 'a location needs a city', t.ps_loc('PS-YARD', '{"city": " "}'), 'City is required');
select t.refused('places of sites', 'and a country', t.ps_loc('PS-YARD', '{"country": "QQ"}'), 'Country is required');
select t.refused('places of sites', 'and a name', t.ps_loc('PS-YARD', '{"name": ""}'), 'Name is required');
select t.refused('places of sites', 'and a code of the right letters', t.ps_loc('a b'), 'Location code');
select t.refused('places of sites', 'half a point is no point', t.ps_loc('PS-YARD', '{"lat": "30"}'), 'both latitude and longitude');
select t.refused('places of sites', 'a point outside the world', t.ps_loc('PS-YARD', '{"lat": "95", "lon": "31"}'), 'loc_lat_check');
select t.ok('places of sites', 'a location is added', public.fn_place_new(t.id('NILE'), '{"code": "ps-yard", "name": "Yard", "country": "eg", "city": "Somewhere", "lat": "30.1", "lon": "31.2"}') = 'LOC:' || t.id('NILE') || ':PS-YARD');
select t.refused('places of sites', 'not twice', t.ps_loc('PS-YARD'), 'already exists');
select t.refused('places of sites', 'not by a file only organization', 'select public.fn_data_entry_save(''LOC'', ''SOURCE''), ' || substr(t.ps_loc('PS-HAND'), 8), 'read from a source only');
select t.as_person('purchaser');
select t.refused('places of sites', 'who may only look adds none', t.ps_loc('PS-LOOK'), 'not add them');
select t.as_person('other_manager');
select t.ok('places of sites', 'the locations are those of the own organization', t.ps_found('PS-YARD') = '' and t.ps_found('LOC:' || t.id('NILE') || ':PS-YARD') = '', t.ps_found('PS-YARD'));

select t.as_person('manager');
-- the search
select t.ok('places of sites', 'locations are found by code, name and city', t.ps_found('ps-ya') like 'LOC:%:PS-YARD' and t.ps_found('somewh') like 'LOC:%:PS-YARD', t.ps_found('ps-ya'));
select t.ok('places of sites', 'UN/LOCODE by code and name', t.ps_found('EGZZP') = 'UNL:EGZZP' and t.ps_found('zz pl') = 'UNL:EGZZP' and t.ps_found('UNL:EGZZP') = 'UNL:EGZZP', t.ps_found('zz pl'));
select t.ok('places of sites', 'only in the country of the site', t.ps_found('zz pl', 'TR') = '' and t.ps_found('PS-YARD', 'TR') = '');
select t.ok('places of sites', 'a sign of the search is a letter', t.ps_found('%') = '' and t.ps_found('PS_YARD') = '');

select t.ok('places of sites', 'where the list names an airport, the town is meant', (select s.name from public.fn_place_search(t.id('NILE'), 'zedtown') s) = 'Zedtown');

-- a site needs a place
select t.refused('places of sites', 'a site of an external organization', t.ps_site('{}'), 'Choose a UN/LOCODE or a location');
select t.refused('places of sites', 'a place that does not exist', t.ps_site('{"place": "UNL:EGQQZ"}'), 'not in the list');
select t.refused('places of sites', 'a word that is no place', t.ps_site('{"place": "EGZZP"}'), 'not in the list');
select t.refused('places of sites', 'a location of another organization', t.ps_site(jsonb_build_object('place', 'LOC:' || t.id('OTHER') || ':PS-YARD')), 'not in the list');
select t.refused('places of sites', 'a place of another country', t.ps_site('{"place": "UNL:EGZZP", "country": "TR"}'), 'another country');
select t.refused('places of sites', 'a warehouse', format('select public.fn_itemx_site_save(%L, %L, true)', t.id('NILE'), '{"code": "PS1", "name": "x"}'), 'Choose a UN/LOCODE');
select t.refused('places of sites', 'a customs site', $$select public.fn_cmp_site_save(null, '{"site_code": "PS1", "name_en": "x"}')$$, 'Choose a UN/LOCODE');
select t.keep('PS-EXT', (public.fn_pv2_save_site(jsonb_build_object('rel_id', t.ps_rel(), 'name', 'Placed', 'place', 'LOC:' || t.id('NILE') || ':PS-YARD')) ->> 'id')::uuid);
select t.ok('places of sites', 'the site takes country and city from its place', t.ps_row('PS-EXT') = 'PS-YARD Somewhere EG', t.ps_row('PS-EXT'));
select t.ok('places of sites', 'and stands on the map where the location is', t.ps_point('PS-EXT') = '30.1 31.2', t.ps_point('PS-EXT'));
select t.ok('places of sites', 'its window names the place', exists (select 1 from json_array_elements(public.fn_pv2_detail(t.ps_rel()) -> 'sites') s where s ->> 'name' = 'Placed' and s ->> 'place' = 'LOC:' || t.id('NILE') || ':PS-YARD' and s ->> 'place_name' = 'PS-YARD · Yard'));
select t.refused('places of sites', 'a location in use is not deleted', format('delete from public.mdx_rows where tenant_id = %L and row_key = ''PS-YARD''', t.id('NILE')), 'foreign key');
select public.fn_itemx_site_save(t.id('NILE'), '{"code": "PS2", "name": "Shed", "place": "UNL:EGZZP"}', true);
select public.fn_cmp_site_save(null, jsonb_build_object('site_code', 'PS2', 'name_en', 'Shed', 'place', 'LOC:' || t.id('NILE') || ':PS-YARD'));
select t.ok('places of sites', 'customs sites and warehouses keep one place', exists (select 1 from jsonb_array_elements(public.fn_cmp_home(null) -> 'sites') s where s ->> 'site_code' = 'PS2' and s ->> 'place_name' = 'PS-YARD · Yard')
  and exists (select 1 from jsonb_array_elements(public.fn_itemx_meta(t.id('NILE')) -> 'sites') s where s ->> 'code' = 'PS2' and s ->> 'place' = 'LOC:' || t.id('NILE') || ':PS-YARD'));

-- the older sites
select t.ok('places of sites', 'the older ones are listed, own sites and warehouses', t.ps_open('placeless') = 'PS-STOCK · Placeless store, Placeless own', t.ps_open('placeless'));
select t.ok('places of sites', 'one with a place is not', t.ps_open('Placed') = '');
select t.refused('places of sites', 'a site of another organization gets none here', format('select public.fn_site_place_save(''ORG'', %L, ''UNL:EGZZP'')', t.id('PS-ALIEN')), 'cannot change it');
select t.refused('places of sites', 'an empty choice', format('select public.fn_site_place_save(''ORG'', %L, '''')', t.id('PS-OWN')), 'Choose a UN/LOCODE');
select public.fn_site_place_save('ORG', t.id('PS-OWN')::text, 'UNL:EGZZP'), public.fn_site_place_save('STOCK', t.org('NILE') || '|PS-STOCK', 'UNL:EGZZP');
select t.ok('places of sites', 'the chosen place is kept and the site leaves the list', t.ps_row('PS-OWN') = 'EGZZP Zz place EG' and t.ps_open('placeless') = '', t.ps_row('PS-OWN'));
select t.as_person('purchaser');
select t.ok('places of sites', 'who may not change sites has nothing to do', t.ps_open() = '', t.ps_open());
select t.as_person('platform');
select t.ok('places of sites', 'a portal admin sees all', t.ps_open('placeless') = 'Placeless alien', t.ps_open('placeless'));
select t.refused('places of sites', 'edit details asks for one too', t.part(t.id('OTHER'), 'sites', '{"name": "Office", "country": "EG"}'), 'Choose a UN/LOCODE');
select t.ok('places of sites', 'and shows it', exists (select 1 from jsonb_array_elements(public.fn_org_admin_save(t.id('OTHER'), 'sites', '{"name": "Office", "place": "UNL:EGZZP"}') -> 'sites') s where s ->> 'place_name' = 'EGZZP · Zz place' and s ->> 'country' = 'EG' and s ->> 'city' = 'Zz place'));
reset role;
