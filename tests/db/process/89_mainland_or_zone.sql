-- An external organization of the own country is in the mainland, a free zone or an economic zone (docs/adr/0069): screens write (MNL), (FZN), (EZN) behind its name.
set client_min_messages = warning;
create function t.area_save(k text, area text) returns text language sql stable security definer as $$ select format('select public.fn_party_area_save(%L, %L, %L)', t.id(k), area, case when area <> 'DOMESTIC' then 'Test zone' end) $$;
create function t.area_unknown(k text) returns void language sql security definer as $$ update core.organization_partners set customs_area = null, zone_name = null where id = t.id(k) $$;
create function t.area_of(p_name text) returns text language sql stable as $$ select a.area from public.fn_party_areas() a where a.name = p_name $$;
grant execute on function t.area_save(text, text), t.area_of(text), t.area_unknown(text) to public;

set role authenticated;
select t.as_person('platform');
select t.keep('rel A-HOME', public.fn_pv2_save_partner(jsonb_build_object('tenant_id', t.id('NILE'), 'name', 'Area Home Mill', 'country', 'EG', 'area', 'DOMESTIC', 'roles', jsonb_build_array('VND'))));
select t.keep('rel A-AWAY', public.fn_pv2_save_partner(jsonb_build_object('tenant_id', t.id('NILE'), 'name', 'Area Away Mill', 'country', 'TR', 'roles', jsonb_build_array('VND'))));
do $$ begin perform t.area_unknown('rel A-HOME'); end $$;
select t.as_person('other_manager');
select t.refused('mainland or zone', 'another organization chooses nothing', t.area_save('rel A-HOME', 'FREE_ZONE'), 'Not found');
select t.as_person('purchaser');
select t.refused('mainland or zone', 'who may only look chooses nothing', t.area_save('rel A-HOME', 'FREE_ZONE'), 'not change them');
select t.as_person('manager');
select t.ok('mainland or zone', 'nobody guesses it', public.fn_party_area(t.id('rel A-HOME')) = '{"may": true, "area": null, "zone": null}' and t.area_of('Area Home Mill') is null, public.fn_party_area(t.id('rel A-HOME'))::text);
select t.ok('mainland or zone', 'one of another country has none', public.fn_party_area(t.id('rel A-AWAY')) is null);
select t.refused('mainland or zone', 'and gets none', t.area_save('rel A-AWAY', 'FREE_ZONE'), 'Not found');
select t.refused('mainland or zone', 'one of the three', t.area_save('rel A-HOME', 'BONDED'), 'Choose mainland');
do $$ begin perform t.do(t.area_save('rel A-HOME', 'FREE_ZONE')); end $$;
select t.ok('mainland or zone', 'it is kept and goes to every screen', public.fn_party_area(t.id('rel A-HOME')) ->> 'area' = 'FREE_ZONE' and t.area_of('Area Home Mill') = 'FREE_ZONE');
select t.as_person('purchaser');
select t.ok('mainland or zone', 'everybody who works there sees it', t.area_of('Area Home Mill') = 'FREE_ZONE');
select t.as_person('other_manager');
select t.ok('mainland or zone', 'another organization does not', t.area_of('Area Home Mill') is null);
reset role;
