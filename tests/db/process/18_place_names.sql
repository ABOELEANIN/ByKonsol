-- Names of ports, airports and cities on My MAP in the language of the viewer.
delete from md.place_name;
insert into intel.airports (ident, iata_code, name, airport_type, latitude, longitude, country_code, municipality)
values ('T-QAA', 'QQQ', 'T First Airport', 'large_airport', 1, 1, 'QX', 'T City'), ('T-QAB', 'QQR', 'T Second Airport', 'small_airport', 2, 2, 'QX', 'T City');
select id as uid from public.users where is_active order by id limit 1 \gset
select set_config('request.jwt.claims', jsonb_build_object('sub', :'uid', 'role', 'authenticated')::text, false);
select t.ok('places', 'no names yet', public.fn_map_place_names('ar', 'QX') = '{}');
select public.fn_map_place_names('ar', 'QX');
select t.ok('places', 'they wait now, each once', (select count(*) from md.place_name) = 3);
update md.place_name set req_id = 990010, tries = 1, pos = case en when 'T First Airport' then 1 when 'T City' then 2 else 3 end;
select t.answer(990010, 200, jsonb_build_array(t.langs(1, 'one'), t.langs(2, 'two'), t.langs(3, 'three') - 'ko'));
select t.ok('places', 'the answer is filled in', md.fn_places_collect() = 2);
select t.ok('places', 'the map gets the names in its language', public.fn_map_place_names('zh-CN', 'QX') = '{"T First Airport": "one zh", "T City": "two zh"}');
select t.ok('places', 'a half answer is asked again', (select req_id is null and ar is null and last_error = 'missing in the answer' from md.place_name where en = 'T Second Airport'));
select t.ok('places', 'only the border posts, when asked', public.fn_map_place_names('ar', 'QX', true) = '{}');
select t.ok('places', 'English and unknown languages give nothing', public.fn_map_place_names('en', 'QX') = '{}' and public.fn_map_place_names('xx', 'QX') = '{}');
insert into md.place_name (cnt_code, en) select 'QY', 'T ' || i from generate_series(1, 1000) i;
select t.ok('places', 'at most 1,000 new names a day', md.fn_places_queue('EG') = 0);
select set_config('request.jwt.claims', '', false);
select t.refused('places', 'not without signing in', 'select public.fn_map_place_names(''ar'', ''QX'')', 'Sign in first');
