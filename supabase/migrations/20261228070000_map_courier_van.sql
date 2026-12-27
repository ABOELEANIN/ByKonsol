-- My MAP shows a Domestic Express (DEX) shipment as a courier van (owner's picture, 27 December 2026).
-- Until now public.fn_my_map named only the four trucks, so a DEX shipment had the picture of the long truck.
do $$ declare d text := pg_get_functiondef('public.fn_my_map(uuid,boolean,text[])'::regprocedure); a text := $a$x.mot_code in ('TMN', 'DBB', 'JMB', 'T45')$a$; begin
  if length(d) - length(replace(d, a, '')) <> length(a) then raise exception 'fn_my_map is not what this change expects'; end if;
  execute replace(d, a, $b$x.mot_code in ('TMN', 'DBB', 'JMB', 'T45', 'DEX')$b$);
end $$;
select public.fn_app_change_note('Shipments and My MAP', 'THE MOVEMENT, THE SERVICE, THE TENDER, the comparison and shipping requests have their own icons, and so has every mode of transport and type of equipment. My MAP shows a Domestic Express (DEX) shipment as a courier van.');
