-- The time zone of a person: the own choice, else the one of the country of the organization (docs/adr/0081).
reset role;
insert into md.cnt (tenant_id, row_key, cnt_code) select t.id('BYK'), 'EG', 'EG' where not exists (select 1 from md.cnt where cnt_code = 'EG');
create temp table zone_before as select time_zone from md.cnt where cnt_code = 'EG';
update md.cnt set time_zone = 'Africa/Cairo' where cnt_code = 'EG';
set role authenticated;
select t.as_person('manager');
select t.ok('time zone', 'without a choice it is the zone of the country', public.fn_my_time_zone() = '{"own": null, "country": "Africa/Cairo"}');
select t.ok('time zone', 'a person chooses another', (public.fn_my_time_zone_set('Asia/Dubai') ->> 'ok')::boolean and public.fn_my_time_zone() ->> 'own' = 'Asia/Dubai');
select t.ok('time zone', 'a zone that does not exist is refused, and the choice stays', public.fn_my_time_zone_set('Mars/Olympus') ->> 'reason' = 'This time zone is not known'
  and public.fn_my_time_zone() ->> 'own' = 'Asia/Dubai');
select t.as_person('platform');
select t.ok('time zone', 'the choice of one person is not the choice of another', public.fn_my_time_zone() ->> 'own' is null);
select t.as_person('manager');
select t.ok('time zone', 'empty takes the choice back', (public.fn_my_time_zone_set('') ->> 'ok')::boolean and public.fn_my_time_zone() ->> 'own' is null);
reset role;
update md.cnt set time_zone = 'Pacific/Midway, Pacific/Wake' where cnt_code = 'EG';
set role authenticated;
select t.ok('time zone', 'of two zones without a capital the first counts', public.fn_my_time_zone() ->> 'country' = 'Pacific/Midway');
reset role;
update md.cnt set time_zone = null where cnt_code = 'EG';
set role authenticated;
select t.ok('time zone', 'a country without a zone gives none', public.fn_my_time_zone() ->> 'country' is null);
reset role;
update md.cnt set time_zone = (select time_zone from zone_before) where cnt_code = 'EG';
set role anon;
select t.refused('time zone', 'nobody asks without signing in', 'select public.fn_my_time_zone()', 'permission denied');
reset role;
