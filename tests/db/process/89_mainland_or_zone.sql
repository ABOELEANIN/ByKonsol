-- An external organization of the own country is in the mainland, a free zone or an economic zone (docs/adr/0069): screens write (MNLD), (FZN), (EZN) behind its name.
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

-- (LSP) for a logistics service provider and (FRG) for one of another country, both where both fit (docs/adr/0106)
create function t.signs_of(p_name text) returns text language sql stable as $$ select string_agg(a.area, ' ' order by n) from public.fn_party_areas() with ordinality a (name, area, n) where a.name = p_name $$;
create function t.signs_add(nm text, country text, roles text, area text default null, tax text default '') returns text language sql stable security definer as $$
  select format('select public.fn_pv2_save_partner(%L)', jsonb_build_object('tenant_id', t.id('NILE'), 'name', nm, 'country', country, 'tax', tax, 'roles', roles::jsonb, 'area', area, 'zone', case when area <> 'DOMESTIC' then 'Test zone' end)) $$;
grant execute on function t.signs_of(text), t.signs_add(text, text, text, text, text) to public;
insert into core.org_role_type (code, label_en, role_group) values ('LSP', 'Logistics service provider', 'SERVICE'), ('BRK', 'Customs broker', 'SERVICE') on conflict do nothing;
set role authenticated;
select t.as_person('platform');
select t.refused('signs', 'a provider in Egypt says where it is', t.signs_add('Signs Forwarder', 'EG', '["LSP"]'), 'Choose mainland');
select t.refused('signs', 'a customs broker too', t.signs_add('Signs Broker', 'EG', '["BRK"]'), 'Choose mainland');
do $$ begin
  perform t.do(t.signs_add('Signs Forwarder', 'EG', '["LSP"]', 'FREE_ZONE', '100000971'));
  perform t.do(t.signs_add('Signs Broker', 'EG', '["BRK"]', 'DOMESTIC'));
  perform t.do(t.signs_add('Signs Abroad Line', 'DE', '["LSP"]'));
  perform t.do(t.signs_add('Signs Abroad Mill', 'TR', '["VND"]'));
end $$;
-- the form for several organizations asks the same
create function pg_temp.desk(more jsonb) returns text language sql as $$ select format('select public.fn_director_partner_add(array[%L]::uuid[], %L)', t.id('NILE'), jsonb_build_object('name', 'Signs Desk Carrier', 'country', 'EG', 'roles', jsonb_build_array('LSP')) || more) $$;
select t.refused('signs', 'the desk of a director asks too', pg_temp.desk('{}'), 'Choose mainland');
select t.refused('signs', 'with the name of the zone', pg_temp.desk('{"area": "ECONOMIC_ZONE"}'), 'name of the zone');
do $$ begin perform t.do(pg_temp.desk('{"area": "ECONOMIC_ZONE", "zone": "Ain Sokhna"}')); end $$;
select t.ok('signs', 'and keeps it', t.signs_of('Signs Desk Carrier') = 'LSP ECONOMIC_ZONE', t.signs_of('Signs Desk Carrier'));
select t.as_person('manager');
select t.ok('signs', 'a provider in a zone has both', t.signs_of('Signs Forwarder') = 'LSP FREE_ZONE', t.signs_of('Signs Forwarder'));
select t.ok('signs', 'a customs broker is a provider', t.signs_of('Signs Broker') = 'LSP DOMESTIC', t.signs_of('Signs Broker'));
select t.ok('signs', 'a provider abroad has both', t.signs_of('Signs Abroad Line') = 'LSP FOREIGN', t.signs_of('Signs Abroad Line'));
select t.ok('signs', 'a vendor abroad has one', t.signs_of('Signs Abroad Mill') = 'FOREIGN', t.signs_of('Signs Abroad Mill'));
-- the company of the same provider in another area has its own tax ID, so it is an organization of its own
select t.keep('signs second', (public.fn_request_stakeholder('Signs Forwarder', '100000972', 'EG', 'FREIGHT_3PL', null, null, t.id('NILE'), 'ECONOMIC_ZONE', 'Ain Sokhna') ->> 'id')::uuid);
select t.keep('signs third', (public.fn_request_stakeholder('Signs Forwarder', '100000974', 'EG', 'FREIGHT_3PL', null, null, t.id('NILE'), 'ECONOMIC_ZONE', 'Ain Sokhna') ->> 'id')::uuid);
select t.ok('signs', 'two tax IDs are two organizations', t.id('signs third') is not null and t.id('signs third') <> t.id('signs second'));
select t.ok('signs', 'the same tax ID is the same one', (public.fn_request_stakeholder('Signs Forwarder', '100000972', 'EG', 'FREIGHT_3PL', null, null, t.id('NILE')) ->> 'id')::uuid = t.id('signs second'));
select t.ok('signs', 'a name of two areas shows none of them', t.signs_of('Signs Forwarder') = 'LSP', t.signs_of('Signs Forwarder'));
select t.as_person('purchaser');
select t.refused('signs', 'purchasing adds no provider as a vendor', format('select public.fn_request_stakeholder(%L, %L, %L, %L)', 'Signs Haulier', '100000973', 'EG', 'FREIGHT_3PL'), 'Your department can add');
reset role;

-- an organization that works with the app shows its own area, from its operating regime (docs/adr/0118)
reset role;
create table t.own_was as select o.organization_id, o.operating_regime from core.organizations o where o.organization_id = t.id('NILE');
create function t.own_regime(p_regime text) returns void language sql security definer as $$ update core.organizations set operating_regime = p_regime where organization_id = t.id('NILE') $$;
create function t.own_sign() returns text language sql stable as $$ select t.signs_of((select o.legal_name_en from core.organizations o where o.organization_id = t.id('NILE'))) $$;
grant execute on function t.own_sign(), t.own_regime(text) to public;
set session_replication_role = replica;
select t.ok('signs of own', 'MNLD is called Mainland, and GEN is gone',
  (select name_en from core.operating_regime where code = 'MNLD') = 'Mainland' and not exists (select 1 from core.operating_regime where code = 'GEN'));
select t.own_regime(null);
set role authenticated;
select t.as_person('manager');
select t.ok('signs of own', 'without an operating regime it shows none', t.own_sign() is null, t.own_sign());
do $$ begin perform t.own_regime('SPZN'); end $$;
select t.ok('signs of own', 'an economic zone', t.own_sign() = 'ECONOMIC_ZONE', t.own_sign());
do $$ begin perform t.own_regime('SCZN'); end $$;
select t.ok('signs of own', 'the Suez Canal zone is an economic zone', t.own_sign() = 'ECONOMIC_ZONE', t.own_sign());
select t.ok('signs of own', 'and gets the same advice on modules', public.fn_module_levels('SCZN', 'MFG') = public.fn_module_levels('SPZN', 'MFG') and public.fn_module_levels('SCZN', 'MFG') <> public.fn_module_levels('MNLD', 'MFG'));
do $$ begin perform t.own_regime('PUFZ'); end $$;
select t.ok('signs of own', 'a free zone', t.own_sign() = 'FREE_ZONE', t.own_sign());
do $$ begin perform t.own_regime('MNLD'); end $$;
select t.ok('signs of own', 'the mainland', t.own_sign() = 'DOMESTIC', t.own_sign());
select t.ok('signs of own', 'external organizations keep theirs', t.signs_of('Signs Abroad Mill') = 'FOREIGN', t.signs_of('Signs Abroad Mill'));
select t.as_person('platform');
select t.ok('signs of own', 'the operator of the app sees it too', t.own_sign() = 'DOMESTIC', t.own_sign());
select t.as_person('other_manager');
select t.ok('signs of own', 'another organization does not', t.own_sign() is null, t.own_sign());
reset role;
update core.organizations o set operating_regime = w.operating_regime from t.own_was w where w.organization_id = o.organization_id;
set session_replication_role = origin;
