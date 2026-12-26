-- My MAP shows the Tomnya (TMN), the Dababa (DBB), the Jumbo (JMB) and the 45 ft trailer (T45) each with its own picture (owner, 26 December 2026).
-- Until now public.fn_my_map did not say which truck carries a shipment, so all of them had the picture of the trailer.
-- An object of its own, since the other one is at the limit of 50 fields that one call can take.
do $$ declare d text := pg_get_functiondef('public.fn_my_map(uuid,boolean)'::regprocedure); a text := $a$'shipments', coalesce((select jsonb_agg(jsonb_build_object($a$; begin
  if length(d) - length(replace(d, a, '')) <> length(a) then raise exception 'fn_my_map is not what this change expects'; end if;
  execute replace(d, a, $b$'shipments', coalesce((select jsonb_agg(jsonb_build_object('truck', (select x.mot_code from public.shipments x where x.id = sh.shipment_id and x.mot_code in ('TMN', 'DBB', 'JMB', 'T45'))) || jsonb_build_object($b$);
end $$;
select public.fn_app_change_note('My MAP', 'The Tomnya (TMN), the Dababa (DBB), the Jumbo (JMB) and the 45 ft trailer (T45) each have their own picture on My MAP and their own model in the close-up; the details of a shipment name the type of its truck. Before, all trucks had the picture of the trailer.');
