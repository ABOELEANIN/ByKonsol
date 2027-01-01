-- The cargo weight of every truck (owner, 1 January 2027, "it should show the weight per each truck"; docs/adr/0130): the line of a truck in STEP 4 and in the booking of the service
-- provider has it too, in ops.consignment_unit.gross_kg, which a container already used. Nobody has to fill it in, and a blank request keeps it: it belongs to the goods, not to the truck.
do $do$
declare r record; v text; n int;
begin
  for r in select * from (values
    ('ops.fn_unit_fields(text, boolean)', '"eta", "driver", "phone"]'' else', '"eta", "driver", "phone", "gross"]'' else'),
    ('ops.fn_unit_fields(text, boolean)', '"driver", "phone", "seal"]'' end', '"driver", "phone", "gross", "seal"]'' end'),
    ('ops.fn_booking_units_write(uuid, jsonb)', 'if v ->> ''temperature'' !~ ''^-?[0-9]{1,3}([.][0-9]{1,3})?$'' then', 'if v ->> ''temperature'' !~ ''^-?[0-9]{1,3}([.][0-9]{1,3})?$'' or v ->> ''gross'' !~ ''^[0-9]{1,9}([.][0-9]{1,3})?$'' then'),
    -- the weight of the shipment, for both sides of a booking: the screen says when the trucks do not add up to it
    ('ops.fn_booking_papers(uuid)', '''units'', ops.fn_booking_units(p_shipment), ', '''units'', ops.fn_booking_units(p_shipment), ''cargo_kg'', (select c.gross_kg from ops.shipment_cargo c where c.shipment_id = p_shipment), ')
  ) x (fn, was, now) loop
    v := pg_get_functiondef(r.fn::regprocedure);
    n := (length(v) - length(replace(v, r.was, ''))) / length(r.was);
    if n <> 1 then raise exception '%: % was found % times', r.fn, r.was, n; end if;
    execute replace(v, r.was, r.now);
  end loop;
end $do$;

select public.fn_app_change_note('Shipments', 'Every truck of a booking can have its cargo weight in kg, in STEP 4 THE JOURNEY and in the booking of the service provider. The form adds the trucks up and says when they differ from the weight of the shipment. This is advice: nothing is refused.');
