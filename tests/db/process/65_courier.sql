-- Courier and tracking number of a shipment (owner, 26 Dec 2026).
reset role;
select t.as_person('manager');
select t.ship('COURIER-1');
create function t.courier(courier text, no text) returns text language sql stable as $$
  select format('select public.fn_shipment_courier_save(%L, %L)', t.id('COURIER-1'), jsonb_build_object('courier', courier, 'number', no)) $$;
create function t.courier_now() returns text language sql stable as $$ select public.fn_shipment_courier(t.id('COURIER-1'))::text $$;
grant execute on all functions in schema t to public;

set role authenticated;
select t.as_person('manager');
select t.ok('courier', 'nothing is typed yet', t.courier_now() = '{"number": null, "courier": null}', t.courier_now());
select t.refused('courier', 'a number needs its courier', t.courier('', '1234567890'), 'Enter both the courier and the tracking number');
select t.refused('courier', 'only a courier of the list', t.courier('PIGEON', '1234567890'), 'Choose a courier from the list');
select t.refused('courier', 'a number that cannot be one', t.courier('DHL', '12?45'), 'A tracking number has 5 to 50 letters, digits or dashes');
do $$ begin execute t.courier('dhl', ' 12345 6789a '); end $$;
select t.ok('courier', 'the number is kept clean', t.courier_now() = '{"number": "123456789A", "courier": "DHL"}', t.courier_now());
do $$ begin execute t.courier('ARAMEX', '55555'); end $$;
select t.ok('courier', 'another courier replaces it', t.courier_now() = '{"number": "55555", "courier": "ARAMEX"}', t.courier_now());
do $$ begin execute t.courier('', ''); end $$;
select t.ok('courier', 'and it can be emptied', t.courier_now() = '{"number": null, "courier": null}', t.courier_now());
reset role;
