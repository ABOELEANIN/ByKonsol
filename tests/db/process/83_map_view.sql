-- MY MAP SETTINGS: the Portal Super Admin sets how near the globe and the close-up look, for everyone (owner, 27 December 2026).
reset role;
create function t.map_view(p jsonb) returns text language sql as $$ select format('select public.fn_map_view_save(%L)', p) $$;
set role authenticated;

select t.as_person('manager');
select t.ok('map view', 'at first nothing differs from the standard', public.fn_map_view() = '{}');
select t.refused('map view', 'a manager cannot change it', t.map_view('{"port": 9}'), 'Only the Portal Super Admin');

select t.as_person('two_factor_super');
select t.ok('map view', 'the Portal Super Admin can', public.fn_map_view_save('{"port": 9.5, "zoom_in": 40, "way_km": 1500}') ->> 'port' = '9.5');
select t.refused('map view', 'not nearer than the scene allows', t.map_view('{"ship": 1}'), 'not possible: ship');
select t.refused('map view', 'nor a step that never ends', t.map_view('{"zoom_in": 100}'), 'not possible: zoom_in');
select t.refused('map view', 'a word is no number', t.map_view('{"cargo": "3"}'), 'not possible: cargo');
select t.refused('map view', 'an unknown setting is refused', t.map_view('{"moon": 3}'), 'not possible: moon');
select t.refused('map view', 'a list is no setting', t.map_view('[1]'), 'no settings of the map');

select t.as_person('manager');
select t.ok('map view', 'and everyone gets it', public.fn_map_view() = '{"port": 9.5, "zoom_in": 40, "way_km": 1500}');
select t.as_person('two_factor_super');
select public.fn_map_view_save('{}');
select t.ok('map view', 'an empty choice brings the standard back', public.fn_map_view() = '{}');
reset role;
