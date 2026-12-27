-- Names of ports, airports and cities on My MAP in the language of the viewer.
delete from md.place_name;
insert into intel.airports (ident, iata_code, name, airport_type, latitude, longitude, country_code, municipality)
values ('T-QAA', 'QQQ', 'T First Airport', 'large_airport', 1, 1, 'QX', 'T City'), ('T-QAB', 'QQR', 'T Second Airport', 'small_airport', 2, 2, 'QX', 'T City');
select t.id('manager') as uid \gset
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

-- the same names on every other screen and report
select set_config('request.jwt.claims', jsonb_build_object('sub', :'uid', 'role', 'authenticated')::text, false);
delete from md.place_name;
insert into md.place_name (cnt_code, en, ar, zh_cn) values ('QX', 'T Port', 'ميناء ت', '港');
select t.ok('places', 'a screen shows the name of a port in its language', (select array_agg(v) = array['ميناء ت'] from public.fn_shown_texts(array['T Port', 'T nothing'], 'ar'))
  and (select v = '港' from public.fn_shown_texts(array['T Port'], 'zh-CN')));
select t.ok('places', 'only places wait for a translation', (select count(*) = 1 from md.place_name));
select u.unl_name as port from md.unl u where u.cnt_code ~ '^[A-Z]{2}$' and coalesce(u.active, true) order by u.unl_code limit 1 \gset
select public.fn_shown_texts(array[:'port'], 'en');
select t.ok('places', 'an English screen asks for nothing', (select count(*) = 1 from md.place_name));
select public.fn_shown_texts(array[:'port', :'port' || ' x'], 'ar');
select public.fn_shown_texts(array[:'port'], 'fr');
select t.ok('places', 'a port that nobody asked for before waits once', (select count(*) = 1 from md.place_name where en = :'port' and ar is null) and (select count(*) = 2 from md.place_name));
insert into md.place_name (cnt_code, en) select 'QY', 'T ' || i from generate_series(1, 1000) i;
select t.ok('places', 'at most 1,000 new names a day, from every screen', md.fn_places_shown((select array_agg(x) from (select u.unl_name x from md.unl u limit 50) l)) = 0);
select set_config('request.jwt.claims', '', false);

-- an answer that mixes two alphabets in one word is not taken
delete from md.place_name;
insert into md.place_name (cnt_code, en, req_id, tries, pos) values ('QX', 'T One', 990011, 1, 1), ('QX', 'T Two', 990011, 1, 2);
select t.answer(990011, 200, jsonb_build_array(t.langs(1, 'one') || '{"ar":"جenova"}', t.langs(2, 'two') || '{"ar":"ميناء T2"}'));
select t.ok('places', 'a clean answer beside it is taken', md.fn_places_collect() = 1 and md.fn_mixed_letters('جenova') and not md.fn_mixed_letters('ميناء T2'));
select t.ok('places', 'a half Arabic word is asked for again', (select ar is null and req_id is null from md.place_name where en = 'T One')
  and (select ar = 'ميناء T2' from md.place_name where en = 'T Two'));
