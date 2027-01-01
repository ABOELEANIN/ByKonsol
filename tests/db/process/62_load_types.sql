-- Load types: OFCL, OLCL and OCNS by sea, IFTL, ILTL and IGRP by land, none by air.
set client_min_messages = warning;
create function t.load(mode text, load text) returns text language sql stable as $$ select format('select public.fn_shipment_journey_save(%L, %L)', t.id('SHIP-LOAD'), jsonb_strip_nulls(jsonb_build_object('mode', mode, 'load', load))) $$;
create function t.leg() returns text language sql stable as $$ select concat_ws(' ', coalesce(mode, '-'), coalesce(load_type, '-')) from ops.leg where shipment_id = t.id('SHIP-LOAD') and seq = 1 $$;
set role authenticated;
select t.as_person('manager');
select t.ship('SHIP-LOAD');
select t.refused('load types', 'a truck load does not go by sea', t.load('SEA', 'IGRP'), 'fits how the shipment travels');
select t.refused('load types', 'nor a container by air', t.load('AIR', 'OFCL'), 'fits how the shipment travels');
select t.refused('load types', 'and an unknown one does not exist', t.load('SEA', 'XXX'), 'fits how the shipment travels');
do $$ begin perform t.do(t.load('SEA', 'ocns')); end $$;
select t.ok('load types', 'a consolidation is kept', public.fn_shipment_journey(t.id('SHIP-LOAD')) ->> 'load' = 'OCNS' and public.fn_shipment_papers(t.id('SHIP-LOAD')) ->> 'load' = 'OCNS', t.leg());
do $$ begin perform t.do(t.load('SEA', null)); end $$;
select t.ok('load types', 'an app that does not know it yet leaves it', t.leg() = 'SEA OCNS', t.leg());
do $$ begin perform t.do(t.load('LAND', null)); end $$;
select t.ok('load types', 'another way to travel empties it', t.leg() = 'LAND -', t.leg());
do $$ begin perform t.do(t.load('LAND', 'IGRP')); end $$;
reset role;
select t.ok('load types', 'My MAP gets it', (select load_type = 'IGRP' and mode = 'LAND' from ops.fn_map_shipments() where id = t.id('SHIP-LOAD')));

-- a form of a step answers the mode with a load type, or has its own field for it
insert into ops.field_dictionary (std_field, target, detail, description) values ('mode', 'leg', 'mode', 'Mode of transport') on conflict do nothing;
insert into ops.field_alias (alias, std_field) values ('quote_mode', 'mode') on conflict do nothing;
select ops.fn_apply_form(t.id('SHIP-LOAD'), '{"quote_mode": "OLCL"}');
select t.ok('load types', 'OLCL as the mode of a quotation is sea and OLCL', t.leg() = 'SEA OLCL', t.leg());
select ops.fn_apply_form(t.id('SHIP-LOAD'), '{"load_type": "iftl"}');
select t.ok('load types', 'a field for the load type also tells how it travels', t.leg() = 'LAND IFTL', t.leg());
select ops.fn_apply_form(t.id('SHIP-LOAD'), '{"load_type": "half"}');
select t.ok('load types', 'another word changes nothing', t.leg() = 'LAND IFTL', t.leg());
select ops.fn_apply_form(t.id('SHIP-LOAD'), '{"quote_mode": "Air"}');
select t.ok('load types', 'by air there is none', t.leg() = 'Air -', t.leg());
select t.refused('load types', 'the table itself refuses a type that does not fit', format('update ops.leg set mode = %L, load_type = %L where shipment_id = %L', 'SEA', 'ILTL', t.id('SHIP-LOAD')), 'leg_load_type_check');
select t.refused('load types', 'shippers and consignees are single or multi', $$insert into md.mot (tenant_id, row_key, mot_code, import_shippers) values (t.id('NILE'), 'T_Y', 'T_Y', 'Some')$$, 'mot_parties_check');
