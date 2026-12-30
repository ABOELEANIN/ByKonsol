-- "Customs cleared the goods for export" of FOU moves from STEP 4 to STEP 5 (docs/adr/0073): the customs team clears an export, not the service provider.
-- FIN keeps the step in STEP 4: there the goods are cleared in the country they come from. Days that were entered before stay.
create or replace function pg_temp.change(p_fn regprocedure, variadic p_pairs text[]) returns void language plpgsql as $function$
declare d text := pg_get_functiondef(p_fn); i int;
begin
  for i in 1 .. cardinality(p_pairs) by 2 loop
    if length(d) - length(replace(d, p_pairs[i], '')) <> length(p_pairs[i]) then raise exception '%: % was not found once', p_fn, p_pairs[i]; end if;
    d := replace(d, p_pairs[i], p_pairs[i + 1]);
  end loop;
  execute d;
end $function$;

-- STEP 4 of an export has no clearance any more
select pg_temp.change('ops.fn_booking_steps(uuid)',
  $a$    left join ops.milestone m on m.shipment_id = p_shipment and m.event_code = c.code$a$, $b$    left join ops.milestone m on m.shipment_id = p_shipment and m.event_code = c.code
  where c.code <> 'EXPORT_CLEARED' or not exists (select 1 from public.shipments s join public.modules q on q.id = s.module_id where s.id = p_shipment and q.code::text = 'FOU')$b$);

-- STEP 5 of an export opens where the clearance stood: the booking is confirmed and every step before the loading on board is done
create or replace function ops.fn_next_step(p_shipment uuid, out kind text, out state text) language plpgsql stable security definer set search_path to '' as $$
declare v_status text; v_done boolean; v_gone boolean; v_left boolean; v_export boolean; v_answered boolean;
begin
  select case m.code::text when 'FIN' then 'CUSTOMS' when 'FOU' then 'CUSTOMS' when 'LIN' then 'UNLOAD' when 'LOU' then 'LOAD' end, s.status::text, m.code::text = 'FOU' into kind, v_status, v_export
    from public.shipments s join public.modules m on m.id = s.module_id where s.id = p_shipment and not s.is_request;
  if kind is null then return; end if;
  if kind = 'CUSTOMS' then
    v_done := coalesce((select bool_and(d.status = 'RELEASED') from cst.declaration d where d.shipment_id = p_shipment and d.status <> 'CANCELLED'),
      exists (select 1 from ops.milestone x where x.shipment_id = p_shipment and (x.event_code = 'RELEASED' or v_export and x.event_code = 'EXPORT_CLEARED') and x.actual_at is not null));
  else v_done := exists (select 1 from ops.warehouse_work w where w.shipment_id = p_shipment and w.done_at is not null); end if;
  v_left := ops.fn_shipment_left(p_shipment);
  v_gone := v_status in ('COMPLETED', 'CANCELLED') or exists (select 1 from ops.milestone x where x.shipment_id = p_shipment and x.event_code = 'DELIVERED' and x.actual_at is not null) or kind = 'LOAD' and v_left;
  v_answered := exists (select 1 from ops.booking b where b.shipment_id = p_shipment and b.answered_at is not null);
  state := case when v_done then 'DONE' when v_gone then 'MISSED'
    when kind = 'LOAD' and v_answered then 'OPEN'
    when v_export and v_answered and not exists (select 1 from jsonb_array_elements(ops.fn_booking_steps(p_shipment)) e where e ->> 'code' <> 'ON_BOARD' and e ->> 'on' is null) then 'OPEN'
    when kind <> 'LOAD' and (v_left or (ops.fn_booking_papers(p_shipment) ->> 'finished')::boolean) then 'OPEN' else 'WAIT' end;
end $$;

-- An export does not go on board before the day customs released it
select pg_temp.change('public.fn_booking_step(uuid, text, date)',
  $a$ then raise exception 'The steps follow each other$a$, $b$
    or p_code = 'ON_BOARD' and exists (select 1 from public.shipments s join public.modules q on q.id = s.module_id and q.code::text = 'FOU' join ops.milestone m on m.shipment_id = s.id and m.event_code in ('RELEASED', 'EXPORT_CLEARED') where s.id = p_shipment and (m.actual_at at time zone 'UTC')::date > p_on)
    then raise exception 'The steps follow each other$b$);

-- The days of the export declaration are the customs days of the shipment, as they are for an import
select pg_temp.change('cst.trg_days_of_shipment()',
  $a$m.code::text = 'FIN' left join$a$, $b$m.code::text in ('FIN', 'FOU') left join$b$,
  $a$c.direction = 'IMPORT'$a$, $b$c.direction = case m.code::text when 'FIN' then 'IMPORT' else 'EXPORT' end$b$);

select public.fn_app_change_note('Shipments', 'For exports (FOU) the step "Customs cleared the goods for export" moved from STEP 4 to STEP 5. Customs gets the shipment when the goods are loaded at the shipper and are in the port or the warehouse of the service provider, before they go on board. Registration and release of the export declaration (ECD) set the customs days of the shipment. Imports (FIN) keep the step in STEP 4, because their goods are cleared in the country they come from.');
select public.fn_app_change_note('Customs', 'The customs file (/customs/files) of an export (FOU) opens when its goods are ready to be cleared for export, before they go on board. The file of an import (FIN) opens when its STEP 4 ends.');
