-- My MAP shows the Tomnya (TMN), the Dababa (DBB), the Jumbo (JMB) and the 45 ft trailer (T45) each with its own picture (owner, 26 December 2026).
-- Until now public.fn_my_map did not say which truck carries a shipment, so all of them had the picture of the trailer.
do $$ declare d text := pg_get_functiondef('public.fn_my_map(uuid,boolean)'::regprocedure); a text := '''load'', sh.load_type, '; begin
  if length(d) - length(replace(d, a, '')) <> length(a) then raise exception 'fn_my_map is not what this change expects'; end if;
  execute replace(d, a, a || '''truck'', (select x.mot_code from public.shipments x where x.id = sh.shipment_id and x.mot_code in (''TMN'', ''DBB'', ''JMB'', ''T45'')), ');
end $$;
select public.fn_app_change_note('My MAP', 'The Tomnya (TMN), the Dababa (DBB), the Jumbo (JMB) and the 45 ft trailer (T45) each have their own picture on My MAP and their own model in the close-up; the details of a shipment name the type of its truck. Before, all trucks had the picture of the trailer.');
