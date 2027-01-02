-- SHIPMENTS filters by the mode of transport too (docs/adr/0054). The new parameter stands last and may be left out, so the app of before still works.
do $do$
declare v text := pg_get_functiondef('public.fn_shipment_board(text, text, text, integer)'::regprocedure); r record; n int;
begin
  for r in select * from (values
    ('p_page integer DEFAULT 1)', 'p_page integer DEFAULT 1, p_mot text DEFAULT NULL::text)'),
    ('(coalesce(p_module, '''') = '''' or s.module = p_module)', '(coalesce(p_module, '''') = '''' or s.module = p_module) and (coalesce(p_mot, '''') = '''' or s.mot_code = p_mot)')
  ) x (was, now) loop
    n := (length(v) - length(replace(v, r.was, ''))) / length(r.was);
    if n <> 1 then raise exception '% was found % times', r.was, n; end if;
    v := replace(v, r.was, r.now);
  end loop;
  drop function public.fn_shipment_board(text, text, text, integer);
  execute v;
end $do$;
revoke all on function public.fn_shipment_board(text, text, text, integer, text) from public, anon;
grant execute on function public.fn_shipment_board(text, text, text, integer, text) to authenticated, service_role;

select public.fn_app_change_note('Shipments', 'SHIPMENTS has a second row of buttons, MOT, beside FLOW. It shows only the shipments of one mode of transport, such as OFCL, APAX or DOMT, in every status tab, and the numbers on the tabs follow it. Both rows work together. 0_ORDERS has no MOT row, because an order gets its mode of transport later.');
