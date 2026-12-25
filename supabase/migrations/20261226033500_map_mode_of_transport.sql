-- My MAP filters by mode of transport: sea, air, road, rail and express, as in Master Data (owner, 25 Dec 2026).
-- Until now a shipment knew only sea, air and land. The journey of a shipment can now also say rail and express.

create or replace function ops.fn_mot(p_mode text) returns text
language sql stable set search_path to ''
as $function$
  -- a code of Master Data (md.mot) says its mode; an older form may have saved words such as "Ocean FCL"
  select case
      when x.w ~* 'express|courier' then 'EXPRESS'
      when x.w ~* 'rail' then 'RAIL'
      when x.w ~* 'air|flight' then 'AIR'
      when x.w ~* 'road|truck|land(?!ed)|^(ftl|ltl|grp)$' and x.w !~* 'inland water' then 'ROAD'
      when x.w ~* 'sea|ocean|vessel|water|fcl|lcl|cns' then 'SEA' end
  from (select coalesce((select m.mode from md.mot m where m.mot_code = upper(trim(p_mode)) and m.parent_mot is null limit 1), p_mode) as w) x
$function$;
comment on function ops.fn_mot(text) is 'Mode of transport of a leg (ops.leg.mode) as SEA, AIR, ROAD, RAIL or EXPRESS; empty when it is not known.';
revoke all on function ops.fn_mot(text) from public, anon, authenticated;

create or replace function pg_temp.change(p_fn regprocedure, variadic p_pairs text[]) returns void
language plpgsql as $function$
declare d text := pg_get_functiondef(p_fn); i int;
begin
  for i in 1 .. cardinality(p_pairs) by 2 loop
    if length(d) - length(replace(d, p_pairs[i], '')) <> length(p_pairs[i]) then raise exception '%: % was not found once', p_fn, p_pairs[i]; end if;
    d := replace(d, p_pairs[i], p_pairs[i + 1]);
  end loop;
  execute d;
end $function$;

-- the ship, plane or truck drawn on the map: express flies, rail goes by land
select pg_temp.change('ops.fn_map_shipments(uuid[])',
  'l.mode as leg_mode,', 'coalesce(ops.fn_mot(l.mode), l.mode) as leg_mode,', '~* ''air|flight''', '~* ''air|flight|express''');
-- every mode of the journey, so a container that goes by truck, ship and truck is found under sea and under road
select pg_temp.change('public.fn_my_map(uuid, boolean)', '''mode'', sh.mode, ', '''mode'', sh.mode,
        ''mots'', (select jsonb_agg(distinct x.mot) from (select ops.fn_mot(l.mode) as mot from ops.leg l where l.shipment_id = sh.shipment_id) x where x.mot is not null), ');
select pg_temp.change('public.fn_shipment_journey_save(uuid, jsonb)',
  'v_mode not in (''SEA'', ''AIR'', ''LAND'') then raise exception ''Choose sea, air or land''',
  'v_mode not in (''SEA'', ''AIR'', ''LAND'', ''RAIL'', ''EXPRESS'') then raise exception ''Choose sea, air, road, rail or express''');
