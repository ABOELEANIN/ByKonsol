-- LIN and LOU travel by two modes of transport (owner, 27 December 2026; docs/adr/0045): DOM, by road, and DEX, Domestic Express. The trucks TMN, DBB, JMB and T45
-- are no modes any more but the equipment of DOM and the unit it is counted in. A shipment keeps the truck it was given in a field of its own.
set local lock_timeout = '3s';

alter table public.shipments add column if not exists truck_code text;
alter table public.shipments add constraint shipments_truck_code_check check (truck_code in ('TMN', 'DBB', 'JMB', 'T45')) not valid;
comment on column public.shipments.truck_code is 'The truck of a shipment at home by road (mode DOM), as far as it is known; empty for every other mode';
comment on column public.shipments.mot_code is 'Mode of transport the shipment was booked by, as its reference says (md.mot): at home DOM or DEX. How it travels now is in ops.leg.';

create or replace function ops.fn_flow_modes(p_flow text) returns text[] language sql immutable set search_path to '' as $$
  select case when p_flow in ('FIN', 'FOU') then array['AFR', 'FEX', 'FCL', 'LCL', 'CNS', 'FTL', 'LTL', 'GRP'] when p_flow in ('LIN', 'LOU') then array['DOM', 'DEX'] end
$$;

do $do$
declare r record; v text;
begin
  for r in select * from (values
    -- another system or an older web link may still name the truck as the mode: it is the truck of a DOM shipment
    ('ops.trg_shipment_reference()', 'new.mot_code := nullif(upper(trim(new.mot_code)), '''');', $b$new.mot_code := nullif(upper(trim(new.mot_code)), '');
  if v_flow in ('LIN', 'LOU') and new.mot_code in ('TMN', 'DBB', 'JMB', 'T45') then new.truck_code := new.mot_code; new.mot_code := 'DOM'; end if;$b$),
    -- a form that names the truck on the journey tells which one drives
    ('ops.trg_leg_load()', 'when v_said in (''TMN'', ''DBB'', ''JMB'', ''T45'') then ''LAND''', 'when v_said in (''DOM'', ''TMN'', ''DBB'', ''JMB'', ''T45'') then ''LAND'''),
    ('ops.trg_leg_load()', 'v_said := case when v_said in (''TMN'', ''DBB'', ''JMB'', ''T45'', ''DEX'') then v_said else', $b$if v_said in ('TMN', 'DBB', 'JMB', 'T45') then
      update public.shipments s set truck_code = v_said from public.modules m where s.id = new.shipment_id and m.id = s.module_id and m.code::text in ('LIN', 'LOU') and s.truck_code is distinct from v_said;
      v_said := 'DOM';
    end if;
    v_said := case when v_said in ('DOM', 'DEX') then v_said else$b$),
    -- My MAP draws the truck
    ('public.fn_my_map(uuid,boolean,text[])', '(select x.mot_code from public.shipments x where x.id = sh.shipment_id and x.mot_code in (''TMN'', ''DBB'', ''JMB'', ''T45'', ''DEX''))',
      $b$(select case when x.mot_code = 'DEX' then 'DEX' else x.truck_code end from public.shipments x where x.id = sh.shipment_id)$b$),
    ('public.fn_shipment_plan(uuid)', '''mot'', s.mot_code, ''origin''', '''mot'', s.mot_code, ''truck'', s.truck_code, ''origin'''),
    ('public.fn_shipment_plan_save(uuid,jsonb)', 'set mot_code = v_mot, port_of_loading', 'set mot_code = v_mot, truck_code = case when v_mot = ''DOM'' then x.truck_code end, port_of_loading')
  ) x (fn, was, now) loop
    v := pg_get_functiondef(r.fn::regprocedure);
    if length(v) - length(replace(v, r.was, '')) <> length(r.was) then raise exception '%: % was not found once', r.fn, r.was; end if;
    execute replace(v, r.was, r.now);
  end loop;
end $do$;

-- ---------- Master Data: DRF, Mainland Road Freight, is the mode the owner calls DOM ----------
set constraints all deferred;
update md.mot set row_key = regexp_replace(row_key, '^DRF', 'DOM'), mot_code = regexp_replace(mot_code, '^DRF', 'DOM'), parent_mot = regexp_replace(parent_mot, '^DRF$', 'DOM'), updated_at = now()
  where row_key ~ '^DRF(-|$)';
update md.mot set applies_to_mot = regexp_replace(applies_to_mot, '\yDRF\y', 'DOM'), updated_at = now() where applies_to_mot ~ '\yDRF\y';
update md.doc set applies_to_mot = regexp_replace(applies_to_mot, '\yDRF\y', 'DOM'), updated_at = now() where applies_to_mot ~ '\yDRF\y';
delete from md.mot where parent_mot in ('TMN', 'DBB', 'JMB', 'T45');
delete from md.mot where row_key in ('TMN', 'DBB', 'JMB', 'T45') and parent_mot is null;
update md.mot set charge_uom = 'KGM', updated_at = now() where row_key = 'DEX';
update md.flw set allowed_mot = 'DOM,DEX', updated_at = now() where flw_code in ('LIN', 'LOU');
-- the services of the four trucks are the same: one set of rows stays
delete from md.icr where flw_code in ('LIN', 'LOU') and mot_code in ('TMN', 'DBB', 'T45');
update md.icr set mot_code = 'DOM', row_key = regexp_replace(row_key, 'JMB$', 'DOM'), icr_code = regexp_replace(icr_code, 'JMB$', 'DOM'), updated_at = now() where flw_code in ('LIN', 'LOU') and mot_code = 'JMB';

-- ---------- what the organizations chose ----------
-- the equipment of DOM: four trucks (owner's choice of the same day); open and closed are not priced apart at home. Abroad FTL keeps JMC and TRC.
insert into ops.freight_type (mot_code, code, place, basis, usual) values ('DOM', 'TMN', 1, 'TRUCK', false), ('DOM', 'DBB', 2, 'TRUCK', false), ('DOM', 'JMB', 3, 'TRUCK', false), ('DOM', 'T45', 4, 'TRUCK', false);
create temp table old_types on commit drop as select distinct tender_id, tenant_id, case when code in ('JMO', 'JMC') then 'JMB' when code in ('TRO', 'TRC') then 'T45' else code end as code
  from ops.tender_type where mot_code in ('TMN', 'DBB', 'JMB', 'T45');
delete from ops.tender_type where mot_code in ('TMN', 'DBB', 'JMB', 'T45');
insert into ops.tender_type (tender_id, tenant_id, mot_code, code) select tender_id, tenant_id, 'DOM', code from old_types;
delete from ops.freight_type where mot_code in ('TMN', 'DBB', 'JMB', 'T45');
insert into ops.provider_mode (tenant_id, provider_organization_id, mot_code, set_at, set_by, quotes, carrier)
  select distinct on (tenant_id, provider_organization_id) tenant_id, provider_organization_id, 'DOM', max(set_at) over w, set_by, bool_or(quotes) over w, bool_or(carrier) over w
    from ops.provider_mode where mot_code in ('TMN', 'DBB', 'JMB', 'T45') window w as (partition by tenant_id, provider_organization_id) order by tenant_id, provider_organization_id, set_at desc on conflict do nothing;
delete from ops.provider_mode where mot_code in ('TMN', 'DBB', 'JMB', 'T45');
-- one usual route for each vendor or customer and mode: the newest of its trucks
delete from ops.party_route r where r.mot_code in ('TMN', 'DBB', 'JMB', 'T45') and exists (select 1 from ops.party_route o where o.tenant_id = r.tenant_id and o.party_organization_id = r.party_organization_id
  and o.module_code = r.module_code and o.mot_code in ('TMN', 'DBB', 'JMB', 'T45') and (o.updated_at, o.id) > (r.updated_at, r.id));
update ops.party_route set mot_code = 'DOM' where mot_code in ('TMN', 'DBB', 'JMB', 'T45');
update public.shipments set truck_code = mot_code, mot_code = 'DOM' where mot_code in ('TMN', 'DBB', 'JMB', 'T45');
alter table public.shipments validate constraint shipments_truck_code_check;

select public.fn_app_change_note('Shipments', 'LIN and LOU have two modes of transport: DOM, by road, and DEX, Domestic Express. The trucks TMN, DBB, JMB and T45 are no modes of transport any more: they are the equipment of DOM. A shipment keeps its truck, and My MAP still draws it. New references say DOM, such as MNL-LOU-DOM-0088.');
