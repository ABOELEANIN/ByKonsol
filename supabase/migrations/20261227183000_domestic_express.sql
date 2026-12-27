-- DEX, Domestic Express, is a mode of transport of LIN and LOU (owner, 27 December 2026). It stands in Master Data (md.mot) already; now a shipment can use it.
set local lock_timeout = '3s';

-- the owner gave it this name; its names in the other languages stay
update md.mot set mot_name = 'Domestic Express', updated_at = now() where mot_code = 'DEX' and parent_mot is null and mot_name is distinct from 'Domestic Express';

create or replace function ops.fn_flow_modes(p_flow text) returns text[] language sql immutable set search_path to '' as $$
  select case when p_flow in ('FIN', 'FOU') then array['AFR', 'FEX', 'FCL', 'LCL', 'CNS', 'FTL', 'LTL', 'GRP'] when p_flow in ('LIN', 'LOU') then array['TMN', 'DBB', 'JMB', 'T45', 'DEX'] end
$$;

do $do$
declare r record; v text;
begin
  for r in select * from (values
    -- the journey of a DEX shipment goes by express; an express at home is a DEX, abroad a FEX
    ('ops.trg_leg_load()', 'when v_said = ''FEX'' then ''EXPRESS''', 'when v_said in (''FEX'', ''DEX'') then ''EXPRESS'''),
    ('ops.trg_leg_load()', 'case when v_said in (''TMN'', ''DBB'', ''JMB'', ''T45'') then v_said else', 'case when v_said in (''TMN'', ''DBB'', ''JMB'', ''T45'', ''DEX'') then v_said else'),
    -- at home the courier drives: My MAP shows a truck, not a plane
    ('ops.fn_map_shipments(uuid[],text[])', 'when s.leg_mode ~* ''air|flight|express'' then ''AIR''', 'when s.leg_mode ~* ''air|flight'' or s.leg_mode ~* ''express'' and s.direction <> ''LOCAL'' then ''AIR''')
  ) x (fn, was, now) loop
    v := pg_get_functiondef(r.fn::regprocedure);
    if position(r.was in v) = 0 then raise exception '%: % was not found', r.fn, r.was; end if;
    execute replace(v, r.was, r.now);
  end loop;
end $do$;

select public.fn_app_change_note('Shipments', 'LIN and LOU have a new mode of transport, Domestic Express (DEX): in THE PLAN of a shipment, in the usual routes of vendors and customers, and on My MAP.');
