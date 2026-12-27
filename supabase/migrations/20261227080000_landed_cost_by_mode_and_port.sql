-- The consignments of LANDED COST are filtered by mode of transport and port of discharge (owner, 27 December 2026).
-- A consignment comes from import declarations. Their shipments say how the goods travelled, with the same modes as My MAP (ops.fn_mot):
-- goods that came by ship and truck are found under both. The port is the one of the declaration, or else the one of the shipment.
create function cst.fn_way_of(p_declarations uuid[]) returns jsonb
language sql stable security definer set search_path to ''
as $$
  with d as (
    select s.id as shipment_id, s.mot_code, coalesce(d.discharge_place, nullif(upper(trim(s.port_of_discharge)), '')) as port
    from cst.declaration d left join public.shipments s on s.id = d.shipment_id where d.id = any (p_declarations)),
  mots as (
    select ops.fn_mot(l.mode) as mot from d join ops.leg l on l.shipment_id = d.shipment_id
    union select ops.fn_mot(d.mot_code) from d where not exists (select 1 from ops.leg l where l.shipment_id = d.shipment_id and ops.fn_mot(l.mode) is not null))
  select jsonb_build_object(
    'mots', coalesce((select jsonb_agg(m.mot order by m.mot) from mots m where m.mot is not null), '[]'),
    'ports', coalesce((select jsonb_agg(jsonb_build_object('code', p.port, 'name', (select u.unl_name from md.unl u where u.unl_code = p.port)) order by p.port)
      from (select distinct d.port from d where d.port is not null) p), '[]'))
$$;
comment on function cst.fn_way_of(uuid[]) is 'How the goods of these import declarations came: mots = every mode of transport of their shipments (SEA, AIR, ROAD, RAIL, EXPRESS), ports = where they were discharged, with code and name.';
revoke all on function cst.fn_way_of(uuid[]) from public, anon, authenticated;

do $$
declare d text := pg_get_functiondef('public.fn_lcm_home()'::regprocedure); p text[] := array[
  'jsonb_agg(to_jsonb(c) order by', 'jsonb_agg(to_jsonb(c) - ''declarations'' || cst.fn_way_of(c.declarations) order by',
  'bool_or(z.invoice_value is null) as no_value,', 'bool_or(z.invoice_value is null) as no_value, array_agg(distinct dl.declaration_id) as declarations,',
  'from goods_services.lot z where', 'from goods_services.lot z left join cst.declaration_line dl on dl.id = z.declaration_line_id where'];
begin
  for i in 1 .. cardinality(p) by 2 loop
    if length(d) - length(replace(d, p[i], '')) <> length(p[i]) then raise exception 'public.fn_lcm_home is not what this change expects: %', p[i]; end if;
    d := replace(d, p[i], p[i + 1]);
  end loop;
  execute d;
end $$;

select public.fn_app_change_note('Landed cost', 'The tab CONSIGNMENTS shows how each consignment travelled and where it was discharged, and is filtered by mode of transport (All, Sea, Air, Road, Rail, Express, the same buttons as My MAP) and by port of discharge. Goods that came by ship and truck are found under both. Used by the Logistics Manager, the Logistics Director and people whose work role opens costs at /customs/landed-cost.');
