-- The logistics modules of an organization (docs/adr/0082): each works alone, Customs needs all four, a module with open work stays
-- on, and without the Customs module Logistics records the release. OTHER starts empty here; NILE has Customs.
set client_min_messages = warning;
reset role;
create temp table mix_before as select module_code, enabled from public.organization_module_settings where organization_id = t.id('OTHER');
grant select on mix_before to public;
-- exactly these modules on, for an organization, whatever is open
create function t.only(org text, codes text[]) returns void language sql security definer as $$
  insert into public.organization_module_settings (organization_id, module_code, enabled) select t.id(org), m.code, m.code::text = any (codes) from public.modules m where m.family::text in ('FLOW', 'COMPLIANCE')
  on conflict (organization_id, module_code) do update set enabled = excluded.enabled $$;
create function t.put_shipment(org text, module text, k text default null, request boolean default true) returns text language sql stable security definer as $$
  select format('insert into public.shipments (id, tenant_id, module_id, template_id, reference, status, is_request) values (%L, %L, %L, %L, %L, ''PENDING'', %L)', coalesce(t.id(k), gen_random_uuid()), t.id(org),
    (select id from public.modules where code::text = module), t.id('template'), coalesce(k, module || '-' || left(gen_random_uuid()::text, 8)), request) $$;
-- does it go through? nothing of it stays
create function t.goes(sql text) returns text language plpgsql as $$
begin
  begin execute sql; raise exception 'undo'; exception when others then return case when sqlerrm = 'undo' then 'yes' else sqlerrm end; end;
end $$;
create function t.flow_on(p jsonb, code text) returns boolean language sql immutable as $$ select (e ->> 'enabled')::boolean from jsonb_array_elements((p -> 'flows') || (p -> 'modules')) e where e ->> 'code' = $2 $$;
create function t.ends(k text, state text) returns void language sql security definer as $$ update public.shipments set status = state::public.step_status where id = t.id(k) $$;
create function t.module_on(org text, code text) returns boolean language sql stable security definer as $$ select public.fn_org_module_on(t.id(org), code) $$;
create function t.has_file(k text) returns boolean language sql stable security definer as $$ select exists (select 1 from cst.customs_file f where f.shipment_id = t.id(k)) $$;
create function t.release(k text, more jsonb) returns text language sql stable as $$ select format('select public.fn_shipment_release_save(%L, %L)', t.id(k), more) $$;
grant execute on all functions in schema t to public;

-- ---------- 15 mixes, each with a request in all four kinds of shipment ----------
create temp table mix (codes text[], flow text, said text);
create temp table mix_cst (codes text[], said text);
grant all on mix, mix_cst to public;
select t.as_person('other_manager');
do $$ declare i int; c text[]; f text; begin
  for i in 1..15 loop
    c := array(select x from unnest(array['FIN', 'FOU', 'LIN', 'LOU']) with ordinality u (x, n) where i & (1 << (n - 1)::int) > 0);
    perform t.only('OTHER', c);
    foreach f in array array['FIN', 'FOU', 'LIN', 'LOU'] loop insert into mix values (c, f, t.goes(t.put_shipment('OTHER', f))); end loop;
    insert into mix_cst values (c, t.goes($q$ select public.fn_module_save('CST', true) $q$));
  end loop;
end $$;
select t.ok('modules', '15 mixes and four kinds of shipment: 32 requests are allowed and 28 refused', (select count(*) filter (where said = 'yes') = 32 and count(*) filter (where said like '% is switched off for this organization%') = 28 from mix),
  (select string_agg(distinct said, ' / ') from mix));
select t.ok('modules', 'exactly those of the modules that are on', (select bool_and((said = 'yes') = (flow = any (codes))) from mix));
select t.ok('modules', 'Customs is refused in the 14 mixes that are not complete', (select count(*) filter (where said like 'CST also needs %') = 14 and count(*) filter (where said = 'yes' and cardinality(codes) = 4) = 1 from mix_cst),
  (select string_agg(distinct said, ' / ') from mix_cst));
set role authenticated;

-- ---------- on and off by the Logistics Manager ----------
do $$ begin perform t.only('OTHER', array['FIN']); end $$;
select t.refused('modules', 'the last logistics module stays on', $$ select public.fn_module_save('FIN', false) $$, 'At least one logistics module stays on');
select t.refused('modules', 'the message names what is missing', $$ select public.fn_module_save('CST', true) $$, 'CST also needs FOU, LIN, LOU');
select t.refused('modules', 'an unknown module', $$ select public.fn_module_save('MAIL', true) $$, 'Unknown module');
select t.refused('modules', 'neither on nor off', $$ select public.fn_module_save('FIN', null) $$, 'On or off is missing');
do $$ begin perform t.only('OTHER', array['FIN', 'FOU', 'LOU', 'CST']); end $$;
select t.ok('modules', 'Customs does not work while one of the four is off', not t.flow_on(public.fn_modules_get(), 'CST') and not t.module_on('OTHER', 'CST'));
do $$ begin perform t.only('OTHER', array['FIN', 'FOU', 'LOU']); end $$;
select t.ok('modules', 'EDF brings Local Inbound along in one press, and not Customs', (select bool_and(t.flow_on(p, c) = (c <> 'CST')) from public.fn_module_save('EDF', true, null, true) p, unnest(array['FIN', 'FOU', 'LIN', 'LOU', 'CST', 'EDF']) c));
do $$ begin perform public.fn_module_save('COO', true); perform public.fn_module_save('DRW', true, null, true); end $$;
select t.ok('modules', 'DRW brings Customs along', t.module_on('OTHER', 'CST'));
select t.refused('modules', 'what others need stays on, and they are named', $$ select public.fn_module_save('LIN', false) $$, 'LIN is needed by .*COO.*EDF');
select t.refused('modules', 'also Customs', $$ select public.fn_module_save('CST', false) $$, 'CST is needed by DRW');
do $$ begin perform public.fn_module_save('DRW', false); perform public.fn_module_save('COO', false); perform public.fn_module_save('EDF', false); perform public.fn_module_save('CST', false); end $$;
select t.ok('modules', 'one after the other they go off', t.flow_on(public.fn_module_save('LIN', false), 'LIN') = false);
select t.as_person('manager');
select t.refused('modules', 'not of another organization', format($$ select public.fn_module_save('FIN', false, %L) $$, t.id('OTHER')), 'Only the Logistics Manager');
select t.ok('modules', 'nor does somebody else read them', public.fn_modules_get(t.id('OTHER')) @> '{"can_edit": false, "flows": [], "modules": [], "regime": null}');

-- ---------- a module with open work stays on ----------
select t.as_person('other_manager');
reset role;
select t.keep('MOD-1', gen_random_uuid()), t.keep('MOD-2', gen_random_uuid());
do $$ begin execute t.put_shipment('OTHER', 'FOU', 'MOD-1'); execute t.put_shipment('OTHER', 'FOU', 'MOD-2', false); end $$;
set role authenticated;
create temp table refused_off as select public.fn_module_save('FOU', false) as p;
select t.ok('modules', 'the switch refuses and lists the request and the shipment', t.flow_on(p, 'FOU') and p #>> '{open,code}' = 'FOU'
  and (select string_agg((w ->> 'kind') || ' ' || (w ->> 'n') || ' ' || (w ->> 'refs'), ', ' order by w ->> 'kind') from jsonb_array_elements(p #> '{open,work}') w) ~ '^REQUESTS 1 .+, SHIPMENTS 1 .+$', (p -> 'open')::text) from refused_off;
do $$ begin perform t.ends('MOD-1', 'CANCELLED'), t.ends('MOD-2', 'COMPLETED'); end $$;
select t.ok('modules', 'finished and cancelled, it goes off', not t.flow_on(p, 'FOU') and not p ? 'open', p::text) from public.fn_module_save('FOU', false) p;
select t.ok('modules', 'closed shipments stay readable', (select count(*) from public.shipments where id in (t.id('MOD-1'), t.id('MOD-2'))) = 2);
select t.refused('modules', 'but are not opened again while it is off', $$ select t.ends('MOD-2', 'PENDING') $$, 'FOU is switched off for this organization');
select t.ok('modules', 'on again, they can be', t.flow_on(public.fn_module_save('FOU', true), 'FOU') and t.goes($$ select t.ends('MOD-2', 'PENDING') $$) = 'yes');

-- ---------- which modules fit: advice, by regime and activity ----------
select t.refused('modules', 'a regime that is not in the list', $$ select public.fn_company_profile_save(null, '{"regime": "XXXX"}') $$, 'from the list');
select t.refused('modules', 'a free zone has a name', $$ select public.fn_company_profile_save(null, '{"regime": "PUFZ"}') $$, 'name of the zone');
select t.ok('modules', 'a free zone company: Free Zone is core, Economic Zone is outside', p @> '{"regime": {"code": "PUFZ", "side": "FREE_ZONE", "zone": "Nasr City"}}'
  and jsonb_path_exists(p, '$.modules[*] ? (@.code == "FZN" && @.level == "CORE")') and jsonb_path_exists(p, '$.modules[*] ? (@.code == "EZN" && @.level == "OUTSIDE")'), p::text) from public.fn_company_profile_save(null, '{"regime": "PUFZ", "zone": "Nasr City", "licence": "L-1"}') p
  where exists (select 1 from public.modules where code::text = 'FZN');
select t.ok('modules', 'on the mainland again the zone goes', p #> '{regime}' @> '{"code": "INVZ", "side": "MAINLAND", "zone": null, "licence": null}') from public.fn_company_profile_save(null, '{"regime": "INVZ", "zone": "Nasr City", "licence": "L-1"}') p;
select t.ok('modules', 'the seven regimes in the language of the reader', (select count(*) = 7 and count(*) filter (where code = 'PUFZ' and name = 'Zone franche publique') = 1 from public.fn_operating_regimes('fr')));

-- ---------- what is offered ----------
reset role;
select t.both_ways(false);
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.only('NILE', array['FIN', 'FOU', 'LOU']); end $$;
select t.ok('modules', 'a vendor at home is offered with the word that its module is off', (select bool_and((x ->> 'off')::boolean = not (x ->> 'foreign')::boolean) and count(*) > 0 from jsonb_array_elements(public.fn_shipment_start_choices() #> '{PO,parties}') x));
select t.ok('modules', 'an approved order of a module that is off stays visible and cannot be shipped', (select bool_and((r ->> 'off')::boolean = (r ->> 'module' = 'LIN') and ((r ->> 'module' <> 'LIN') or not (r ->> 'ship')::boolean)) and count(*) filter (where r ->> 'module' = 'LIN') > 0
  from unnest(array['DELAYED_2', 'DELAYED_1', 'READY', 'READY_NEXT', 'NOT_READY']) g, jsonb_array_elements(public.fn_orders_to_ship(g) -> 'rows') r));
select t.ok('modules', 'a user gets only modules of the organization', not jsonb_path_exists(public.fn_user_modules_get(), '$.modules[*] ? (@.code == "LIN" || @.code == "CST")') and jsonb_path_exists(public.fn_user_modules_get(), '$.modules[*] ? (@.code == "FIN")'));

-- ---------- Customs off: STEP 5 stays with Logistics ----------
reset role;
select t.both_ways(true);
select t.ok('modules', 'a partner without a country is offered while one of the two modules is on', ops.fn_flow_offered(t.id('NILE'), null, 'IN') and not ops.fn_flow_offered(t.id('NILE'), false, 'IN') and ops.fn_flow_offered(t.id('NILE'), true, 'IN'));
select t.only('NILE', array['FIN', 'FOU', 'LIN', 'LOU']);
select t.ship_of('M-FIN', 'FIN', 'OFCL'), t.ship_of('M-FOU', 'FOU', 'OFCL'), t.ship_of('M-LATE', 'FIN', 'OFCL');
create temp table told_before as select count(*) as n from public.workflow_notifications where title = 'A shipment goes to customs';
insert into ops.milestone (shipment_id, tenant_id, event_code, actual_at, source) select t.id(k), t.id('NILE'), 'DEPARTURE', now() - interval '3 days', 'MANUAL' from unnest(array['M-FIN', 'M-FOU', 'M-LATE']) k
  on conflict (shipment_id, event_code) do update set actual_at = excluded.actual_at;
select ops.fn_pass_on(t.id(k)) from unnest(array['M-FIN', 'M-FOU', 'M-LATE']) k;
select t.ok('modules', 'no customs file and no notice to the customs team', not t.has_file('M-FIN') and not t.has_file('M-FOU') and (select count(*) from public.workflow_notifications where title = 'A shipment goes to customs') = (select n from told_before));
set role authenticated;
select t.as_person('manager');
select t.ok('modules', 'the shipment asks Logistics for the release', t.next('M-FIN') @> '{"kind": "CUSTOMS", "state": "OPEN", "on": false, "release": {"may": true, "at": null}}', t.next('M-FIN')::text);
select t.refused('modules', 'the release needs its day', t.release('M-FIN', '{"reference": "BR-1"}'), 'date and the time');
select t.refused('modules', 'and not one in the future', t.release('M-FIN', jsonb_build_object('reference', 'BR-1', 'at', now() + interval '1 day')), 'in the future');
select t.refused('modules', 'and the reference of the broker', t.release('M-FIN', jsonb_build_object('at', now() - interval '1 day')), 'reference of the customs broker');
select t.refused('modules', 'a paper from another place', t.release('M-FIN', jsonb_build_object('at', now() - interval '1 day', 'reference', 'BR-1', 'path', t.id('OTHER') || '/releases/x/a.pdf', 'name', 'a.pdf')), 'Choose the file');
select t.as_person('other_manager');
select t.refused('modules', 'not by another organization', t.release('M-FIN', jsonb_build_object('at', now() - interval '1 day', 'reference', 'BR-1')), 'Shipment not found');
select t.as_person('manager');
select t.ok('modules', 'recorded: STEP 5 is done, with reference and paper', public.fn_shipment_release_save(t.id('M-FIN'), jsonb_build_object('at', now() - interval '1 day', 'reference', 'BR-1', 'path', t.id('NILE') || '/releases/' || t.id('M-FIN') || '/a.pdf', 'name', 'a.pdf'))
  @> '{"state": "DONE", "release": {"reference": "BR-1", "paper": "a.pdf"}}', t.next('M-FIN')::text);
select t.ok('modules', 'corrected without a new file, the paper stays', public.fn_shipment_release_save(t.id('M-FIN'), jsonb_build_object('at', now() - interval '2 days', 'reference', 'BR-2')) #> '{release}' @> '{"reference": "BR-2", "paper": "a.pdf"}');
select t.ok('modules', 'an export the same way', public.fn_shipment_release_save(t.id('M-FOU'), jsonb_build_object('at', now() - interval '1 day', 'reference', 'BR-3')) ->> 'state' = 'DONE');
do $$ begin perform public.fn_module_save('CST', true); end $$;
select t.ok('modules', 'Customs switched on: what waited gets its file, what is released does not', t.has_file('M-LATE') and not t.has_file('M-FIN') and not t.has_file('M-FOU'));
select t.refused('modules', 'and the release comes from the declaration', t.release('M-LATE', jsonb_build_object('at', now() - interval '1 day', 'reference', 'BR-4')), 'Customs is switched on');
select t.ok('modules', 'Customs does not go off while files are open', jsonb_path_exists(public.fn_module_save('CST', false), '$.open.work[*] ? (@.kind == "CUSTOMS_FILES" && @.n > 0)'));

-- as it was, for the tests of two people at once
reset role;
select t.ends('MOD-2', 'COMPLETED');
update public.organization_module_settings s set enabled = b.enabled from mix_before b where s.organization_id = t.id('OTHER') and s.module_code = b.module_code;
update public.organization_module_settings set enabled = true where organization_id = t.id('OTHER') and module_code::text in ('FIN', 'FOU', 'LIN', 'LOU');
select t.only('NILE', (select array_agg(code::text) from public.modules));
