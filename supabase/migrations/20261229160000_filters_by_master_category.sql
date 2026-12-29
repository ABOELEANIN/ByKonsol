-- My MAP and Landed cost are filtered by master category of transport (md.mtc), no longer by sea, air, road, rail and express (docs/adr/0060).
set local lock_timeout = '3s';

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

create function ops.fn_category_of(p_mot text, p_mode text, p_local boolean) returns text
language sql stable security definer set search_path to '' as $function$
  select ops.fn_mode_category(coalesce(nullif(upper(trim(p_mot)), ''), case ops.fn_mot(p_mode)
    when 'SEA' then 'FCL' when 'AIR' then 'AFR'
    when 'ROAD' then case when p_local then 'DOM' else 'FTL' end
    when 'EXPRESS' then case when p_local then 'DEX' else 'FEX' end end)) ->> 'code'
$function$;
comment on function ops.fn_category_of(text, text, boolean) is 'Code of the master category (md.mtc) of a shipment: that of its mode of transport (md.mot). Without one, that of the usual mode by sea, air, road or express; p_local: a transport on the mainland.';
revoke all on function ops.fn_category_of(text, text, boolean) from public, anon, authenticated;

create function ops.fn_categories() returns jsonb
language sql stable security definer set search_path to '' as $function$
  select coalesce(jsonb_agg(jsonb_build_object('code', c.mtc_code, 'name', c.mtc_name)
    order by array_position(array['OFR', 'AFR', 'IRF', 'DRF'], c.mtc_code::text) nulls last, c.mtc_code), '[]')
  from (select distinct on (x.mtc_code) x.mtc_code, x.mtc_name from md.mtc x where x.active
    order by x.mtc_code, x.tenant_id = 'a1000000-0000-0000-0000-000000000001' desc) c
$function$;
comment on function ops.fn_categories() is 'The master categories of transport (md.mtc) in use, code and English name, for the buttons of a filter';
revoke all on function ops.fn_categories() from public, anon, authenticated;

select pg_temp.change('public.fn_my_map(uuid, boolean, text[])',
  '|| jsonb_build_object(''equipment'',', '|| jsonb_build_object(''category'', (select ops.fn_category_of((select x.mot_code from public.shipments x where x.id = sh.shipment_id),
          coalesce((select l.mode from ops.leg l where l.shipment_id = sh.shipment_id order by l.seq limit 1), sh.mode), sh.direction = ''LOCAL'')), ''equipment'',',
  '''now'', now(),', '''now'', now(), ''categories'', ops.fn_categories(),');
select pg_temp.change('cst.fn_way_of(uuid[])',
  '    ''ports'', coalesce(', '    ''categories'', coalesce((select jsonb_agg(x.c order by x.c) from (select distinct ops.fn_category_of(d.mot_code,
      (select l.mode from ops.leg l where l.shipment_id = d.shipment_id order by l.seq limit 1), false) as c from d where d.shipment_id is not null) x where x.c is not null), ''[]''),
    ''ports'', coalesce(');
select pg_temp.change('public.fn_lcm_home()',
  '''currency'', cst.fn_base_currency(v_co),', '''currency'', cst.fn_base_currency(v_co), ''categories'', ops.fn_categories(),');

select public.fn_app_change_note('My MAP', 'My MAP (/my-map) and the consignments of Landed cost (/customs/landed-cost) are filtered by master category of transport: OFR Ocean Freight, AFR Air Freight, IRF International Road Freight and DRF Mainland Road Freight, instead of sea, air, road, rail and express. A shipment is in one category, that of its mode of transport. The buttons come from Master Data, list TRANSPORT MASTER CATEGORY.');
