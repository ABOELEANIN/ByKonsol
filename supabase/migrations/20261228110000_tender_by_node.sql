-- THE TENDER shows its services by node, and a rate can be the tariff of an authority or a terminal, not only a contract (docs/adr/0050).
set lock_timeout = '5s';
alter table ops.contract add column if not exists is_tariff boolean not null default false;
comment on column ops.contract.is_tariff is 'A tariff of an authority, a port or a terminal: a price that is published for everybody, not one that was agreed';

do $do$ declare r record; v text; begin
  for r in select * from (values
    ('ops.fn_service_rates(uuid)', 'select f.item_code, f.way, c.id', 'select f.item_code, case when c.is_tariff then ''TARIFF'' else f.way end, c.id'),
    ('public.fn_shipment_tender(uuid)', 'g.item_code = v.item_code where v.shipment_id = p_shipment', 'g.item_code = v.item_code left join ops.fn_service_choices(p_shipment) n on n.item = v.item_code where v.shipment_id = p_shipment'),
    -- the node of the journey each service belongs to, as in THE SERVICE
    ('public.fn_shipment_tender(uuid)', 'jsonb_build_object(''item'', v.item_code, ''name'', g.description, ''names'', goods_services.names(g.organization_uid, g.item_code, g.name_i18n),
          ''way''', 'jsonb_build_object(''item'', v.item_code, ''name'', g.description, ''names'', goods_services.names(g.organization_uid, g.item_code, g.name_i18n), ''move'', coalesce(n.move, ''ALL''),
          ''way'''),
    ('public.fn_contract_save(uuid,jsonb)', 'valid_to, currency, note)', 'valid_to, currency, note, is_tariff)'),
    ('public.fn_contract_save(uuid,jsonb)', 'p_data ->> ''currency'', nullif(trim(p_data ->> ''note''), ''''))', 'p_data ->> ''currency'', nullif(trim(p_data ->> ''note''), ''''), coalesce((p_data ->> ''is_tariff'')::boolean, false))'),
    ('public.fn_contract_save(uuid,jsonb)', 'note = nullif(trim(p_data ->> ''note''), ''''), updated_at', 'note = nullif(trim(p_data ->> ''note''), ''''), is_tariff = coalesce((p_data ->> ''is_tariff'')::boolean, c.is_tariff), updated_at')
  ) x (fn, was, now) loop
    v := pg_get_functiondef(r.fn::regprocedure);
    if length(v) - length(replace(v, r.was, '')) <> length(r.was) then raise exception '%: % was not found once', r.fn, r.was; end if;
    execute replace(v, r.was, r.now);
  end loop;
end $do$;

select public.fn_app_change_note('Shipments', 'THE TENDER lists its services by node: origin facility, port of loading, main transport, port of discharge, destination facility. A contract on the page CONTRACTS & TARIFFS can be marked as a tariff.');
