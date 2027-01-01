-- The company profile (docs/adr/0083): main business, legal structure, capacities and registers. A FIN or FOU carries one capacity,
-- and the customs file proposes its purpose. Nothing of it blocks a shipment. NILE is as 89_zz_modules_of_organization leaves it.
set client_min_messages = warning;
reset role;
create function t.capacity_of(k text) returns text language sql stable security definer as $$ select trade_capacity from public.shipments where id = t.id(k) $$;
create function t.profile(org text) returns core.company_profile language sql stable security definer as $$ select * from core.company_profile where organization_id = t.id(org) $$;
create function t.profile_form(more jsonb default '{}') returns jsonb language sql immutable as $$
  select '{"org_type": "MFT", "regime": "MNLD", "legal_structure": "LLC", "capacities": ["IPD"], "importers_no": " IR-1 ", "importers_until": "2030-01-01"}'::jsonb || more $$;
grant execute on all functions in schema t to public;
set role authenticated;
select t.as_person('manager');

-- ---------- the lists ----------
select t.ok('profile', 'seven main businesses, eight capacities and seven legal structures', jsonb_array_length(l -> 'types') = 7 and jsonb_array_length(l -> 'capacities') = 8 and jsonb_array_length(l -> 'structures') = 7, l::text) from public.fn_company_lists('en') l;
select t.ok('profile', 'in the language of the reader', jsonb_path_exists(public.fn_company_lists('fr'), '$.structures[*] ? (@.code == "SAE" && @.name == "Société anonyme")'));
select t.ok('profile', 'a bank is no main business of a company that registers', not jsonb_path_exists(public.fn_company_lists('en'), '$.types[*] ? (@.code == "BNK")'));
select t.ok('profile', 'every proposed capacity is in the list', (select bool_and(jsonb_path_exists(l, '$.capacities[*] ? (@.code == $c)', jsonb_build_object('c', c))) from public.fn_company_lists('en') l, jsonb_path_query(l, '$.types[*].capacities[*]') c));
select t.ok('profile', 'a mainland manufacturer: Certificate of Origin is core and the zones are outside', l @> '{"FZN": "OUTSIDE", "EZN": "OUTSIDE", "COO": "CORE", "TAD": "CONDITIONAL"}', l::text) from public.fn_module_levels('MNLD', 'MFG') l;
select t.ok('profile', 'a service company in a free zone', l @> '{"FZN": "CORE", "TAD": "OUTSIDE", "COO": "CONDITIONAL"}', l::text) from public.fn_module_levels('PUFZ', 'SRV') l;
select t.ok('profile', 'a farm counts as a manufacturer', public.fn_module_levels('MNLD', 'AGR') = public.fn_module_levels('MNLD', 'MFG'));
select t.ok('profile', 'without a regime nothing is said', public.fn_module_levels('', 'MFG') = '{}');

-- ---------- one form, one save ----------
select t.ok('profile', 'saved, and the modules answer', jsonb_path_exists(public.fn_company_profile_save(null, t.profile_form()), '$.modules[*] ? (@.level == "CORE")'));
select t.ok('profile', 'and read again', p @> '{"egypt": true, "org_type": "MFT", "regime": "MNLD", "legal_structure": "LLC", "capacities": ["IPD"], "importers_no": "IR-1", "importers_until": "2030-01-01", "exporters_no": null}', p::text) from public.fn_company_profile_get() p;
select t.refused('profile', 'a main business that is not offered', $$ select public.fn_company_profile_save(null, t.profile_form('{"org_type": "BNK"}')) $$, 'main business from the list');
select t.refused('profile', 'an unknown legal structure', $$ select public.fn_company_profile_save(null, t.profile_form('{"legal_structure": "XXX"}')) $$, 'legal structure from the list');
select t.refused('profile', 'an unknown capacity', $$ select public.fn_company_profile_save(null, t.profile_form('{"capacities": ["XXX"]}')) $$, 'capacity from the list');
do $$ begin perform public.fn_company_profile_save(null, t.profile_form('{"legal_structure": "", "legal_structure_other": " Branch "}')); end $$;
select t.ok('profile', 'another structure is typed, and then none of the list', (p).legal_structure is null and (p).legal_structure_other = 'Branch') from t.profile('NILE') p;
select t.as_person('purchaser');
select t.refused('profile', 'only a manager changes it', format('select public.fn_company_profile_save(%L, t.profile_form())', t.id('NILE')), 'Only the Logistics Manager');
select t.ok('profile', 'and only a manager reads it', public.fn_company_profile_get(t.id('NILE')) is null);
select t.as_person('other_manager');
select t.refused('profile', 'nor another organization', format('select public.fn_company_profile_save(%L, t.profile_form())', t.id('NILE')), 'Only the Logistics Manager');
select t.ok('profile', 'which does not see it either', public.fn_company_profile_get(t.id('NILE')) is null);
select t.refused('profile', 'the tables are closed', 'select * from core.company_profile', 'permission denied');

-- ---------- the capacity of a shipment ----------
select t.as_person('manager');
do $$ begin perform public.fn_company_profile_save(null, t.profile_form()); end $$;
reset role;
select t.ship_of('CAP-1', 'FIN', 'OFCL'), t.ship_of('CAP-2', 'FOU', 'OFCL'), t.ship_of('CAP-3', 'LIN', 'DOMT');
select t.ok('profile', 'the only one that fits is filled in, and nothing where none fits', t.capacity_of('CAP-1') = 'IPD' and t.capacity_of('CAP-2') is null and t.capacity_of('CAP-3') is null);
set role authenticated;
select t.as_person('manager');
do $$ begin perform public.fn_company_profile_save(null, t.profile_form('{"capacities": ["IET", "IPD", "REX", "IOU"]}')); end $$;
select t.ok('profile', 'stored in the order of the list', (p).trade_capacities = array['IPD', 'IOU', 'REX', 'IET']) from t.profile('NILE') p;
reset role;
select t.ship_of('CAP-4', 'FIN', 'OFCL');
set role authenticated;
select t.as_person('manager');
select t.ok('profile', 'with several a person chooses', c @> '{"may": true, "code": null, "registers": []}' and c -> 'choices' = '["IPD", "IOU", "IET"]', c::text) from public.fn_shipment_capacity(t.id('CAP-4')) c;
select t.ok('profile', 'the new request offers them too', (public.fn_shipment_start_choices() -> 'capacities') = '{"FIN": ["IPD", "IOU", "IET"], "FOU": ["REX", "IET"]}');
select t.ok('profile', 'chosen: the importers register is there', c @> '{"code": "IET", "registers": []}', c::text) from public.fn_shipment_capacity_save(t.id('CAP-4'), 'IET') c;
select t.ok('profile', 'an export asks for the exporters register', c -> 'registers' = '[{"until": null, "register": "EXPORTERS"}]', c::text) from public.fn_shipment_capacity_save(t.id('CAP-2'), 'IET') c;
select t.refused('profile', 'a capacity the organization does not have', format('select public.fn_shipment_capacity_save(%L, ''ITR'')', t.id('CAP-4')), 'capacity of the company profile');
do $$ begin perform public.fn_company_profile_save(null, t.profile_form('{"capacities": ["IPD", "IOU", "REX", "IET"], "importers_until": "2020-01-01"}')); end $$;
select t.ok('profile', 'an entry that expired is told', public.fn_shipment_capacity(t.id('CAP-4')) -> 'registers' = '[{"until": "2020-01-01", "register": "IMPORTERS"}]');
select t.ok('profile', 'a shipment at home has none', public.fn_shipment_capacity(t.id('CAP-3')) is null);

-- ---------- first and last day of a capacity (docs/adr/0115) ----------
do $$ begin perform public.fn_company_profile_save(null, t.profile_form('{"capacities": ["IPD", "IOU", "REX", "IET"], "capacity_days": {"IOU": {"from": "", "to": "2020-01-01"}, "IET": {"from": "2099-01-01", "to": ""}, "IPD": {"from": "2020-01-01", "to": "2099-01-01"}, "ITR": {"from": "2020-01-01"}}}')); end $$;
select t.ok('profile', 'the days of the chosen capacities are kept, and read again', p -> 'capacity_days' = '{"IET": {"to": "", "from": "2099-01-01"}, "IOU": {"to": "2020-01-01", "from": ""}, "IPD": {"to": "2099-01-01", "from": "2020-01-01"}}', p::text) from public.fn_company_profile_get() p;
select t.ok('profile', 'a new request is offered only what counts today', (public.fn_shipment_start_choices() -> 'capacities') = '{"FIN": ["IPD"], "FOU": ["REX"]}');
select t.ok('profile', 'a shipment keeps the capacity it has', public.fn_shipment_capacity(t.id('CAP-4')) @> '{"code": "IET", "choices": ["IPD", "IET"]}', public.fn_shipment_capacity(t.id('CAP-4'))::text);
select t.refused('profile', 'a last day before the first', $$ select public.fn_company_profile_save(null, t.profile_form('{"capacity_days": {"IPD": {"from": "2026-02-01", "to": "2026-01-01"}}}')) $$, 'before the first day');
do $$ begin perform public.fn_company_profile_save(null, t.profile_form('{"capacities": ["IPD"], "capacity_days": {"IPD": {"from": "", "to": "2020-01-01"}}}')); end $$;
select t.ok('profile', 'an organization whose capacities are all over can take none of the others', public.fn_shipment_capacity(t.id('CAP-4')) -> 'choices' = '["IET"]', public.fn_shipment_capacity(t.id('CAP-4'))::text);
do $$ begin perform public.fn_company_profile_save(null, t.profile_form('{"capacities": ["IPD", "IOU", "REX", "IET"], "importers_until": "2020-01-01", "capacity_days": {"IPD": {"from": "", "to": ""}}}')); end $$;
select t.ok('profile', 'without days a capacity counts without an end', public.fn_company_profile_get() -> 'capacity_days' = '{}' and (public.fn_shipment_start_choices() -> 'capacities') = '{"FIN": ["IPD", "IOU", "IET"], "FOU": ["REX", "IET"]}');
select t.refused('profile', 'the days are closed as a table', 'select * from core.capacity_period', 'permission denied');
select t.as_person('other_manager');
select t.refused('profile', 'another organization does not choose it', format('select public.fn_shipment_capacity_save(%L, ''IPD'')', t.id('CAP-4')), 'Shipment not found');
reset role;
select t.refused('profile', 'an export capacity on an import', format('update public.shipments set trade_capacity = ''REX'' where id = %L', t.id('CAP-4')), 'does not fit the kind of shipment');

-- ---------- the customs file ----------
select cst.fn_file_open(t.id(k)) from unnest(array['CAP-1', 'CAP-2', 'CAP-4']) k;
create function t.file_id(k text) returns uuid language sql stable security definer as $$ select id from cst.customs_file where shipment_id = t.id(k) $$;
create function t.file_capacity(k text) returns jsonb language sql stable as $$ select public.fn_file_get(f.id) -> 'capacity' from t.file_id(k) f (id) $$;
grant execute on all functions in schema t to public;
set role authenticated;
select t.as_person('manager');
select t.ok('profile', 'production inputs for Import for Production', t.file_capacity('CAP-1') = '{"code": "IPD", "purposes": ["IP02"]}', t.file_capacity('CAP-1')::text);
select t.ok('profile', 'a trader of both: the purpose of the direction', t.file_capacity('CAP-4') = '{"code": "IET", "purposes": ["IP01"]}' and t.file_capacity('CAP-2') = '{"code": "IET", "purposes": ["EP02"]}');
reset role;
select t.ok('profile', 'supplies of a service activity follow the rules of goods for the own business', not exists (select route, verdict from cst.file_fit where purpose = 'IP13' except select route, verdict from cst.file_fit where purpose = 'IP03')
  and (select count(*) from cst.file_fit where purpose = 'IP13') = (select count(*) from cst.file_fit where purpose = 'IP03'));
select t.ok('profile', 'every proposed purpose is one the rules know', not exists (select 1 from core.trade_capacity c cross join unnest(c.purposes) p where not exists (select 1 from cst.file_fit f where f.purpose = p)));
select t.ok('profile', 'a company that makes and trades has the categories of both', ops.fn_category_types(t.id('NILE'), t.id('NILE')) @> array['MFG', 'MFT', 'TRD']);
