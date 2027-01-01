-- CLAIM REQUEST (docs/adr/0108): the place of a service is a free text in Master Data (md.icr.node), so an organization can write DFC, OFC or CST there. A tariff charge is at one of the six places of the journey.
set local lock_timeout = '3s';
create or replace function pg_temp.change(p_fn regprocedure, variadic p_pairs text[]) returns void language plpgsql as $function$
declare v text := pg_get_functiondef(p_fn); i int;
begin
  for i in 1 .. cardinality(p_pairs) / 2 loop
    if length(v) - length(replace(v, p_pairs[2 * i - 1], '')) <> length(p_pairs[2 * i - 1]) then raise exception '% is not as expected: %', p_fn, left(p_pairs[2 * i - 1], 120); end if;
    v := replace(v, p_pairs[2 * i - 1], p_pairs[2 * i]);
  end loop;
  execute v;
end $function$;

select pg_temp.change('ops.fn_shipment_tariffs(uuid)',
  $a$coalesce(n.move, 'ALL') as node$a$,
  $b$case when n.move in ('POR', 'POL', 'MAIN', 'POD', 'PDL') then n.move when upper(n.move) = 'OFC' then 'POR' when upper(n.move) = 'DFC' then 'PDL'
      when upper(n.move) = 'CST' then (select case m.code::text when 'FIN' then 'POD' when 'FOU' then 'POL' else 'ALL' end from public.shipments s join public.modules m on m.id = s.module_id where s.id = p_shipment) else 'ALL' end as node$b$,
  -- a toll is paid on the road, wherever the list puts it
  $a$when v.node in ('POR', 'PDL') then 'TRUCKING'$a$, $b$when v.node in ('POR', 'PDL') or v.svc ~* 'TOL$' then 'TRUCKING'$b$);

select public.fn_app_change_note('Service providers', 'The tariff charges of a shipment stand at the six places of the journey, also when Master Data names a place as OFC, DFC or CST: customs fees belong to the port, charges at a facility and every road toll to the trucker, who claims them back with a claim request.');
