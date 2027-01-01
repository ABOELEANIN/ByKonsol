-- My MAP writes the number on every container and unit load device (ULD) of a shipment (owner, 1 January 2027; docs/adr/0132).
-- public.fn_my_map gives each of them with its number, variant code and weight, for the same people as before.
set local lock_timeout = '3s';

do $do$
declare d text := pg_get_functiondef('public.fn_my_map(uuid, boolean, text[])'::regprocedure);
  v_old text := $a$, 'ucr', case when sh.direction = 'EXPORT' then ops.fn_customs_ref(sh.shipment_id, 'UCR') end)$a$;
begin
  if length(d) - length(replace(d, v_old, '')) <> length(v_old) then raise exception 'public.fn_my_map has changed: no place for the containers'; end if;
  execute replace(d, v_old, $b$,
        -- each of its containers and ULDs
        'boxes', (select jsonb_agg(jsonb_build_object('no', u.container_no, 'code', coalesce(u.size_type, ''), 'kg', u.gross_kg) order by u.line_no, u.container_no) from ops.consignment_unit u
          where u.shipment_id = sh.shipment_id and u.unit_type in ('CONTAINER', 'ULD'))$b$ || v_old);
end $do$;
