-- Port of filing (POF), of loading (POL) and of discharge (POD) of a declaration (programme V6.0, tests 1 to 6 and 12 to 20).
set client_min_messages = warning;
create function t.places(no text, more jsonb) returns text language sql stable as $$ select t.declaration_sql(no, jsonb_build_object('acid_no', '1234567890123456789') || more) $$;
create function t.exporting(no text, more jsonb) returns text language sql stable as $$ select t.declaration_sql(no, jsonb_build_object('decl_type', 'ECD', 'ucr_no', '2026000000000000019') || more) $$;
create function t.again(no text, more jsonb) returns text language sql as $$ select format('select public.fn_cst_declaration_save(%L)', public.fn_cst_declaration_get(t.decl(no)) - 'direction' || more) $$;
create function t.missing(no text) returns text language sql stable as $$ select array_to_string(array(select jsonb_array_elements_text(public.fn_cst_declaration_get(t.decl(no)) -> 'missing')), ' ') $$;
create function t.found(role text, q text, mode text default null) returns text language sql as $$ select coalesce(string_agg(x ->> 'code', ' ' order by x ->> 'code'), '') from jsonb_array_elements(public.fn_cst_places(role, q, mode)) x $$;
create function t.route(via text, a text default 'EGALY', b text default 'EGSOK') returns text language sql stable as $$ select format('select public.fn_shipment_journey_save(%L, %L)', t.id('SHIP-VIA'), jsonb_build_object('mode', 'SEA', 'from', a, 'to', b, 'via', via)) $$;
create function t.by(by text, k text) returns jsonb language sql as $$ select x from jsonb_array_elements(public.fn_cst_places_report(null, null, by)) x where x ->> 'key' = k $$;
insert into md.cnt (tenant_id, row_key, cnt_code, cnt_name) values ('a1000000-0000-0000-0000-000000000001', 'QY', 'QY', 'Test country') on conflict do nothing;
insert into md.unl (tenant_id, row_key, unl_code, unl_name, name_ar, cnt_code, cnt_name, active, seaport, customs_office, import_filing, export_filing, loading, discharge, transport_modes, customs_office_code, valid_to)
select t.id('BYK'), v.c, v.c, v.n, v.a, v.k, v.k, true, v.s, v.o, v.i, v.e, v.s, v.s, 'Sea', v.oc, v.until::date from (values
  ('EGXNO', 'Quay without customs', 'رصيف', 'EG', true, null, null, null, null, null), ('EGXIM', 'Office for imports only', 'مكتب', 'EG', false, true, true, false, 'OFF-7', null),
  ('EGXCL', 'Closed office', 'مغلق', 'EG', false, true, true, true, null, '2020-12-31'), ('QYXPT', 'Foreign harbour', null, 'QY', true, null, null, null, null, null)) v (c, n, a, k, s, o, i, e, oc, until);
set role authenticated;
select t.as_person('manager');

-- an import
do $$ begin perform t.do(t.places('PL-1', '{"customs_office": null, "discharge_place": null, "loading_place": null}')); end $$;
select t.ok('places', 'a draft may lack its places and says which', t.missing('PL-1') = 'POF POD', t.missing('PL-1'));
select t.refused('places', 'an import without port of filing goes to customs', t.again('PL-1', '{"status": "LODGED", "discharge_place": "EGALY"}'), 'port of filing');
select t.refused('places', 'an import without port of discharge', t.again('PL-1', '{"status": "LODGED", "customs_office": "EGCAI"}'), 'port of discharge');
select t.refused('places', 'filed at the port of discharge without a word that it is so', t.again('PL-1', '{"status": "LODGED", "customs_office": "EGALY", "discharge_place": "EGALY"}'), 'Confirm that the declaration is really filed at EGALY');
do $$ begin perform t.do(t.again('PL-1', '{"status": "LODGED", "customs_office": "EGALY", "discharge_place": "EGALY", "filing_confirmed": true}')); end $$;
select t.ok('places', 'confirmed, it goes, without a port of loading', t.missing('PL-1') = '' and public.fn_cst_declaration_get(t.decl('PL-1')) ->> 'loading_place' is null);
select t.refused('places', 'an import of which nobody named the places', t.places('PL-2', '{"status": "RELEASED", "customs_office": null}'), 'port of filing');

-- an export
select t.refused('places', 'an export without port of loading', t.exporting('PL-3', '{"status": "LODGED", "loading_place": null}'), 'port of loading');
do $$ begin perform t.do(t.exporting('PL-3', '{"status": "LODGED", "customs_office": "EGCAI", "loading_place": "EGALY", "discharge_place": null}')); end $$;
select t.ok('places', 'an export filed inland and loaded at a port needs no port of discharge', t.missing('PL-3') = '');

-- goods that leave again
select t.refused('places', 'a re-export without its import', t.exporting('PL-4', '{"status": "LODGED", "regime": "RE_EXPORT"}'), 'import declaration of the goods that leave again');
select t.refused('places', 'an export as original import', t.exporting('PL-4', jsonb_build_object('regime', 'RE_EXPORT', 'original_ids', jsonb_build_array(t.decl('PL-3')))), 'Choose import declarations');
do $$ begin perform t.do(t.exporting('PL-4', jsonb_build_object('status', 'LODGED', 'regime', 'RE_EXPORT', 'original_ids', jsonb_build_array(t.decl('PL-1')))));
  perform t.do(t.exporting('PL-5', jsonb_build_object('status', 'LODGED', 'regime', 'RE_EXPORT', 'original_ids', jsonb_build_array(t.decl('PL-1'))))); end $$;
select t.ok('places', 'two exports of one import keep its number and its places', (select count(*) = 2 and bool_and(import_no = 'PL-1' and import_filing = 'EGALY' and import_discharge = 'EGALY') from cst.declaration_original where import_id = t.decl('PL-1')));
select t.refused('places', 'the import is taken away from an export at customs', t.again('PL-4', '{"original_ids": []}'), 'has to stay');

-- places that change later
select t.refused('places', 'another place of a declaration at customs without a reason', t.again('PL-1', '{"discharge_place": "EGSOK"}'), 'why the place is changed');
select t.refused('places', 'a place is taken out', t.again('PL-1', '{"discharge_place": null, "place_reason": "x"}'), 'not taken out');
do $$ begin perform t.do(t.again('PL-1', '{"discharge_place": "EGSOK", "place_reason": "Ship went to Sokhna"}')); end $$;
select t.ok('places', 'the earlier place stays with the reason and the person', (select x ->> 'place' = 'POD' and x ->> 'old' = 'EGALY' and x ->> 'new' = 'EGSOK' and x ->> 'reason' = 'Ship went to Sokhna' and x ->> 'by' is not null
  from jsonb_array_elements(public.fn_cst_declaration_get(t.decl('PL-1')) -> 'place_changes') x limit 1));
select t.ok('places', 'the export keeps the place its import had then', (select bool_and(import_discharge = 'EGALY') from cst.declaration_original where import_id = t.decl('PL-1')));
do $$ begin perform t.do(t.again('PL-1', '{"remark": "x"}') ); end $$;
select t.refused('places', 'nobody writes the history by hand', format('insert into cst.declaration_place_change (declaration_id, tenant_id, place) values (%L, %L, ''POF'')', t.decl('PL-1'), t.id('NILE')), 'permission denied');

-- which place fits which purpose
select t.refused('places', 'an export filed at an office for imports', t.exporting('PL-6', '{"customs_office": "EGXIM"}'), 'No declaration of this kind can be filed');
select t.refused('places', 'filed at an office that is closed', t.places('PL-6', '{"status": "LODGED", "customs_office": "EGXCL"}'), 'was not open');
select t.refused('places', 'a place that does not exist', t.places('PL-6', '{"discharge_place": "ZZNOT"}'), 'foreign key|does not exist');
select t.ok('places', 'filing offers customs offices, loading and discharge the ports', t.found('POF_IMPORT', 'EGX') = 'EGXIM' and t.found('POF_EXPORT', 'EGX') = '' and t.found('POL', 'EGX') = 'EGXNO', t.found('POF_IMPORT', 'EGX') || ' / ' || t.found('POF_EXPORT', 'EGX') || ' / ' || t.found('POL', 'EGX'));
select t.ok('places', 'found by office code, Arabic name and country', t.found('POF_IMPORT', 'off-7') = 'EGXIM' and t.found('POL', 'رصيف') = 'EGXNO' and t.found('POD', 'Egypt', 'AIR') !~ 'EGALY');
select t.ok('places', 'a country without known offices still offers its ports', t.found('POF_IMPORT', 'QYX') = 'QYXPT');
do $$ begin perform public.fn_cst_place_save('{"place_code": "egcai", "for_filing": true, "own_code": "C-1", "office_code": "0214"}'); end $$;
select t.ok('places', 'the own places stand first, with their own codes', t.found('POF_IMPORT', '') = 'EGCAI' and t.found('POF_IMPORT', '0214') = 'EGCAI' and (public.fn_cst_places('POF_EXPORT', 'Eg') -> 0) ->> 'code' = 'EGCAI');
select t.as_person('purchaser');
select t.refused('places', 'a user who is no manager chooses the places', 'select public.fn_cst_place_save(''{"place_code": "EGALY", "for_loading": true}'')', 'Only a manager');
select t.as_person('other_manager');
select t.ok('places', 'another organization sees none of it', (select public.fn_cst_places_home() ->> 'places' = '[]') and not exists (select 1 from cst.declaration_original) and not exists (select 1 from cst.declaration_place_change));
do $$ begin perform public.fn_module_save('REX', true); end $$;
select t.refused('places', 'nor ties its export to this import', t.exporting('PO-1', jsonb_build_object('regime', 'RE_EXPORT', 'original_ids', jsonb_build_array(t.decl('PL-1')))), 'of your organization');
do $$ begin perform public.fn_module_save('REX', false); end $$;

-- declarations from before that lack a place wait in a list; nothing is filled in
reset role;
alter table cst.declaration disable trigger trg_15_places;
update cst.declaration set discharge_place = null where declaration_no = 'PL-5';
update cst.declaration set loading_place = null where declaration_no = 'PL-5';
alter table cst.declaration enable trigger trg_15_places;
set role authenticated;
select t.as_person('manager');
select t.ok('places', 'an old declaration without its place stands in the list', (select x -> 'missing' = '["POL"]' from jsonb_array_elements(public.fn_cst_places_home() -> 'open') x where x ->> 'declaration_no' = 'PL-5'));
do $$ begin perform t.do(t.again('PL-5', '{"loading_place": "EGALY"}')); end $$;
select t.ok('places', 'filled in without a reason, it leaves the list', not exists (select 1 from jsonb_array_elements(public.fn_cst_places_home() -> 'open') x where x ->> 'declaration_no' = 'PL-5'));

-- the shipment: ports in between, places for the map, differences
select t.ship('SHIP-VIA');
select t.refused('places', 'the same port twice in a row', t.route('EGALY'), 'the same');
select t.refused('places', 'an unknown port in between', t.route('QQQQQ'), 'does not exist');
do $$ begin perform t.do(t.route('EGCAI, QYXPT')); end $$;
select t.ok('places', 'the legs run from port to port', (select string_agg(from_code || '-' || to_code, ' ' order by seq) = 'EGALY-EGCAI EGCAI-QYXPT QYXPT-EGSOK' from ops.leg where shipment_id = t.id('SHIP-VIA')));
do $$ begin perform t.do(t.route('QYXPT')); perform t.do(t.places('PL-7', jsonb_build_object('shipment_id', t.id('SHIP-VIA'), 'status', 'LODGED', 'lodged_at', current_date - 4))); end $$;
select t.ok('places', 'one port less, one leg less', public.fn_shipment_journey(t.id('SHIP-VIA')) ->> 'via' = 'QYXPT');
select t.ok('places', 'the map gets loading, ports in between, discharge and filing apart', (select string_agg(x ->> 'role' || ' ' || (x ->> 'code'), ', ') = 'POL EGALY, VIA QYXPT, POD EGSOK, POF EGCAI' from jsonb_array_elements(public.fn_shipment_places(t.id('SHIP-VIA'))) x), public.fn_shipment_places(t.id('SHIP-VIA'))::text);
select t.ok('places', 'a declaration that names another port than its shipment is shown', (select x ->> 'declared' = 'EGALY' and x ->> 'shipped' = 'EGSOK' from jsonb_array_elements(public.fn_cst_places_home() -> 'differs') x where x ->> 'declaration_no' = 'PL-7' and x ->> 'place' = 'POD'));

-- numbers by place: filing counts at the port of filing, exports at the port of loading, imports at the port of discharge
select t.ok('places', 'numbers by port of filing hold both ways, by port of loading only exports, by port of discharge only imports',
  (t.by('POF', 'EGCAI') ->> 'imports')::int > 0 and (t.by('POF', 'EGCAI') ->> 'exports')::int > 0 and (t.by('POL', 'EGALY') ->> 'imports')::int = 0 and (t.by('POD', 'EGALY') ->> 'exports')::int = 0 and (t.by('POD', 'EGSOK') ->> 'import_value')::numeric = 25000, t.by('POD', 'EGSOK')::text);
select t.ok('places', 'duty stands in the currency of customs', (select sum(cst.fn_tax_due(x, d)) from cst.declaration d join cst.declaration_line l on l.declaration_id = d.id join cst.declaration_tax x on x.line_id = l.id and x.tax_type = 'DUTY' where d.discharge_place = 'EGSOK' and d.direction = 'IMPORT' and d.status not in ('DRAFT', 'CANCELLED')) is not distinct from (t.by('POD', 'EGSOK') ->> 'duty')::numeric, t.by('POD', 'EGSOK')::text);
select t.ok('places', 'and by regime and trading partner', t.by('REGIME', 'RE_EXPORT') is not null and jsonb_array_length(public.fn_cst_places_report(null, null, 'PARTY')) > 0);
reset role;
