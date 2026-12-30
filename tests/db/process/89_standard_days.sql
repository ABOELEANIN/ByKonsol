-- The standard tariff of demurrage and storage for every FCL import and export (docs/adr/0067). A rebuilt database has no currencies when the migration runs, so the tariff is made here.
reset role;
set client_min_messages = warning;
insert into md.cur (tenant_id, row_key, cur_code, cur_name) select t.id('NILE'), c, c, c from unnest(array['USD', 'EGP']) c where not exists (select 1 from md.cur m where m.cur_code = c);
select t.keep('STD-D', gen_random_uuid()), t.keep('STD-S', gen_random_uuid());
insert into ops.contract (id, party_kind, party_name, contract_no, valid_from, currency, is_tariff, is_standard) values (t.id('STD-D'), 'OTHER', 'Standard tariff', 'D', '2020-01-01', 'USD', true, true), (t.id('STD-S'), 'OTHER', 'Standard tariff', 'S', '2020-01-01', 'EGP', true, true);
with x as (insert into ops.tariff_line (contract_id, svc_code, container_size, free_days) values (t.id('STD-D'), 'DDEM', '20', 14), (t.id('STD-D'), 'DDEM', '40', 14), (t.id('STD-D'), 'DDEM', '45', 14), (t.id('STD-D'), 'DDEM', null, 14), (t.id('STD-S'), 'DSTG', '20', 0), (t.id('STD-S'), 'DSTG', '40', 0), (t.id('STD-S'), 'DSTG', '45', 0), (t.id('STD-S'), 'DSTG', null, 0) returning *)
  insert into ops.tariff_step (line_id, from_day, per_day) select x.id, x.free_days + 1, case x.svc_code || x.container_size when 'DDEM20' then 50 when 'DDEM40' then 80 when 'DDEM45' then 80 when 'DSTG20' then 250 else 400 end from x where x.container_size is not null;
-- an FCL import that arrived 20 days ago with these containers
create function t.landed_with(k text, module text, mot text, variadic sizes text[]) returns void language plpgsql security definer as $$ begin
  perform t.ship_of(k, module, mot);
  insert into ops.milestone (shipment_id, tenant_id, event_code, actual_at, source) values (t.id(k), t.id('NILE'), 'ARRIVAL', now() - interval '20 days', 'MANUAL') on conflict (shipment_id, event_code) do update set actual_at = excluded.actual_at;
  insert into ops.consignment_unit (shipment_id, tenant_id, unit_type, size_type) select t.id(k), t.id('NILE'), 'CONTAINER', x from unnest(sizes) x; end $$;
create function t.days_of(k text) returns text language sql stable security definer as $$
  select replace(concat_ws(' ', p ->> 'free', p ->> 'cur', p #>> '{steps,0,price}', p #>> '{units}', '/', p ->> 'store_free', p ->> 'store_cur', p #>> '{store_steps,0,price}', p ->> 'store_units'), '.0000', '') from ops.fn_port_days(t.id(k)) p $$;
create function t.box_cost(k text) returns text language sql stable security definer as $$
  select string_agg(concat_ws(' ', u.size_type, d.free_days, d.charged_days, coalesce(d.amount::int::text, '-')), ', ' order by u.size_type) from ops.fn_unit_days(t.id(k)) d join ops.consignment_unit u on u.id = d.unit_id $$;
grant execute on all functions in schema t to public;
select t.landed_with('STD-20', 'FIN', 'FCL', '20GP', '20RF'), t.landed_with('STD-40', 'FIN', 'FCL', '40HC'), t.landed_with('STD-MIX', 'FIN', 'FCL', '20GP', '40OT', '40HC'), t.landed_with('STD-45', 'FIN', 'FCL', '45HC'),
  t.landed_with('STD-LCL', 'FIN', 'LCL', '40HC'), t.landed_with('STD-OUT', 'FOU', 'FCL', '40HC'), t.landed_with('STD-OWN', 'FIN', 'FCL', '40HC'), t.landed_with('STD-SEVEN', 'FIN', 'FCL', '40HC'), t.landed_with('STD-NONE', 'FIN', 'FCL', variadic '{}');
select t.ok('standard tariff', '20 feet of any type: 14 free days then 50 USD, storage 250 EGP from the first day', t.days_of('STD-20') = '14 USD 50 2 / 0 EGP 250 2' and t.box_cost('STD-20') = '20GP 14 6 300, 20RF 14 6 300', t.days_of('STD-20') || ' | ' || t.box_cost('STD-20'));
select t.ok('standard tariff', '40 feet: 80 USD and 400 EGP', t.days_of('STD-40') = '14 USD 80 1 / 0 EGP 400 1' and t.box_cost('STD-40') = '40HC 14 6 480', t.days_of('STD-40') || ' | ' || t.box_cost('STD-40'));
select t.ok('standard tariff', 'containers of several sizes: a day costs what all of them cost together', t.days_of('STD-MIX') = '14 USD 210 1 / 0 EGP 1050 1' and t.box_cost('STD-MIX') = '20GP 14 6 300, 40HC 14 6 480, 40OT 14 6 480', t.days_of('STD-MIX') || ' | ' || t.box_cost('STD-MIX'));
select t.ok('standard tariff', '45 feet costs the same as 40 feet', t.days_of('STD-45') = '14 USD 80 1 / 0 EGP 400 1' and t.box_cost('STD-45') = '45HC 14 6 480', t.days_of('STD-45') || ' | ' || t.box_cost('STD-45'));
select t.ok('standard tariff', 'without containers yet, the free days are known', t.days_of('STD-NONE') = '14 USD / 0 EGP', t.days_of('STD-NONE'));
select t.ok('standard tariff', 'LCL has none', t.days_of('STD-LCL') = '/' and t.box_cost('STD-LCL') = '40HC 0 0', t.days_of('STD-LCL') || t.box_cost('STD-LCL'));
-- an export counts at the port of loading, never from its arrival abroad
create function t.happened(k text, code text, days int) returns void language sql security definer as $$
  insert into ops.milestone (shipment_id, tenant_id, event_code, actual_at, source) values (t.id(k), t.id('NILE'), code, now() - make_interval(days => days), 'MANUAL') on conflict (shipment_id, event_code) do update set actual_at = excluded.actual_at $$;
create function t.timers(k text) returns text language sql stable security definer as $$
  select concat_ws(' ', current_date - (p ->> 'at')::date, current_date - (p ->> 'out')::date, '/', jsonb_array_length(p -> 'each'), current_date - (p #>> '{each,0,back}')::date, current_date - (p #>> '{each,0,out}')::date) from ops.fn_port_days(t.id(k)) p $$;
grant execute on all functions in schema t to public;
select t.ok('standard tariff', 'an export has no days before its containers entered the port', t.days_of('STD-OUT') = '/' and t.timers('STD-OUT') = '/ 0' and t.box_cost('STD-OUT') = '40HC 0 0', t.days_of('STD-OUT') || ' | ' || t.timers('STD-OUT') || ' | ' || t.box_cost('STD-OUT'));
select t.happened('STD-OUT', 'LOADED', 40), t.happened('STD-OUT', 'PORT_IN', 30);
select t.ok('standard tariff', 'its days run from the day the containers entered the port; the loading of the truck before it does not end them', t.days_of('STD-OUT') = '14 USD 80 1 / 0 EGP 400 1' and t.timers('STD-OUT') = '30 / 1' and t.box_cost('STD-OUT') = '40HC 14 16 1280', t.timers('STD-OUT') || ' | ' || t.box_cost('STD-OUT'));
select t.happened('STD-OUT', 'DEPARTURE', 8);
select t.ok('standard tariff', 'they end at the departure when nobody recorded the loading', t.timers('STD-OUT') = '30 8 / 1 8 8' and t.box_cost('STD-OUT') = '40HC 14 8 640', t.timers('STD-OUT') || ' | ' || t.box_cost('STD-OUT'));
select t.happened('STD-OUT', 'ON_BOARD', 10);
select t.ok('standard tariff', 'and at the loading on the vessel when it is recorded', t.timers('STD-OUT') = '30 10 / 1 10 10' and t.box_cost('STD-OUT') = '40HC 14 6 480', t.timers('STD-OUT') || ' | ' || t.box_cost('STD-OUT'));
insert into ops.shipment_cargo (shipment_id, tenant_id, free_days) values (t.id('STD-SEVEN'), t.id('NILE'), 7) on conflict (shipment_id) do update set free_days = 7;
select t.ok('standard tariff', 'typed free days come first, the standard price counts after them', t.box_cost('STD-SEVEN') = '40HC 7 13 1040', t.box_cost('STD-SEVEN'));
select t.keep('STD-C', gen_random_uuid());
insert into ops.contract (id, tenant_id, party_kind, party_name, valid_from, currency) values (t.id('STD-C'), t.id('NILE'), 'VOCC', 'Own Line', '2020-01-01', 'USD');
with x as (insert into ops.tariff_line (contract_id, tenant_id, svc_code, container_size, free_days) values (t.id('STD-C'), t.id('NILE'), 'DDEM', '40', 10) returning id) insert into ops.tariff_step (line_id, tenant_id, from_day, per_day) select id, t.id('NILE'), 11, 30 from x;
insert into ops.shipment_cargo (shipment_id, tenant_id, demurrage_contract_id) values (t.id('STD-OWN'), t.id('NILE'), t.id('STD-C')) on conflict (shipment_id) do update set demurrage_contract_id = excluded.demurrage_contract_id;
select t.ok('standard tariff', 'the contract of the shipment comes first, storage stays standard', t.box_cost('STD-OWN') = '40HC 10 10 300' and t.days_of('STD-OWN') = '10 USD 30 1 / 0 EGP 400 1', t.box_cost('STD-OWN') || ' | ' || t.days_of('STD-OWN'));
set role authenticated;
select t.as_person('manager');
select t.ok('standard tariff', 'the page of the contracts shows it to every organization, which cannot change it', (select count(*) = 2 and bool_and((c ->> 'used')::boolean and not (c ->> 'may_change')::boolean) from jsonb_array_elements(public.fn_contracts()) c where (c ->> 'is_standard')::boolean));
select t.refused('standard tariff', 'nor delete it', format('select public.fn_contract_delete(%L)', t.id('STD-D')), 'Shipments use this contract|not found');
select t.ok('standard tariff', 'the card of an export takes the day of entering the port and of the loading', (select (p ->> 'export')::boolean and (p ->> 'at')::date = current_date - 5 and (p ->> 'out')::date = current_date - 2 and p ->> 'back' is null
  from public.fn_shipment_port_days_save(t.id('STD-OUT'), jsonb_build_object('at', now() - interval '5 days', 'out', now() - interval '2 days')) p));
select t.refused('standard tariff', 'in this order', format('select public.fn_shipment_port_days_save(%L, %L)', t.id('STD-OUT'), jsonb_build_object('at', now() - interval '2 days', 'out', now() - interval '5 days')), 'not in the right order');
reset role;
select t.ok('standard tariff', 'an export keeps no days of an import', not exists (select 1 from ops.milestone where shipment_id = t.id('STD-OUT') and event_code in ('GATE_OUT', 'EMPTY_RETURNED')));
-- not for the tests after this one
delete from ops.contract where is_standard;
