-- Step 1, THE TRIGGER (docs/adr/0063): a shipping request takes along the weight, volume and packages that the app read in the packing list of the vendor.
-- They go into ops.shipment_cargo, where THE SHIPMENT (step 3) already takes them from. The invoice and the packing list themselves are not kept. Adds only.
-- Undo: take the line with ops.fn_request_cargo out of ops.fn_request_put again and drop ops.fn_request_cargo(uuid, uuid, jsonb).
set local lock_timeout = '3s';

create function ops.fn_request_cargo(p_request uuid, p_tenant uuid, p jsonb) returns void
language plpgsql security definer set search_path to '' as $$
declare v_gross numeric; v_net numeric; v_m3 numeric; v_packages numeric;
begin
  if coalesce(jsonb_typeof(p), 'null') <> 'object' then return; end if;
  v_gross := round(nullif(p ->> 'gross_kg', '')::numeric, 3); v_net := round(nullif(p ->> 'net_kg', '')::numeric, 3);
  v_m3 := round(nullif(p ->> 'volume_m3', '')::numeric, 3); v_packages := nullif(p ->> 'packages', '')::numeric;
  if coalesce(v_gross, v_net, v_m3, v_packages) is null then return; end if;
  if least(v_gross, v_net, v_m3, v_packages) <= 0 or v_packages <> trunc(v_packages) then raise exception 'Weight, volume and packages have to be above 0, and packages a whole number' using errcode = 'BKORD'; end if;
  -- far more than any shipment: a point was read as a comma
  if greatest(v_gross, v_net) > 1000000000 or v_m3 > 10000000 or v_packages > 100000000 then raise exception 'The weight, the volume or the packages are too many. Check the numbers' using errcode = 'BKORD'; end if;
  if v_net > v_gross then raise exception 'The net weight is more than the gross weight' using errcode = 'BKORD'; end if;
  insert into ops.shipment_cargo as c (shipment_id, tenant_id, gross_kg, net_kg, volume_m3, packages) values (p_request, p_tenant, v_gross, v_net, v_m3, v_packages::integer)
    on conflict (shipment_id) do update set gross_kg = excluded.gross_kg, net_kg = excluded.net_kg, volume_m3 = excluded.volume_m3, packages = excluded.packages, updated_at = now();
end $$;
comment on function ops.fn_request_cargo(uuid, uuid, jsonb) is 'Writes the weight, volume and packages of a new shipping request. Who may is checked by the functions that call it';
revoke all on function ops.fn_request_cargo(uuid, uuid, jsonb) from public, anon, authenticated;

do $do$ declare v text := pg_get_functiondef('ops.fn_request_put(uuid,uuid,uuid,boolean,jsonb)'::regprocedure); v_was text := '  return v_id;'; begin
  if length(v) - length(replace(v, v_was, '')) <> length(v_was) then raise exception 'ops.fn_request_put: the end was not found once'; end if;
  execute replace(v, v_was, '  perform ops.fn_request_cargo(v_id, p_tenant, p -> ''cargo'');' || chr(10) || v_was);
end $do$;

select public.fn_app_change_note('Shipments', 'On THE TRIGGER (/shipments/new) Purchasing and the Logistics Manager can upload the vendor''s invoice and packing list of a FIN or LIN shipping request. The app reads the invoice and shows its quantities beside the entered quantities and the purchase order, with every difference marked. From the packing list it takes gross weight, net weight, CBM and packages, which the purchaser checks and which are saved with the request for the Logistics team. Both are optional, and the files themselves are not saved.');
