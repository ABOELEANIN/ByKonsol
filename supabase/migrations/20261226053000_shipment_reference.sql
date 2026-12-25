-- The reference of a shipment names its mode of transport (owner, 26 December 2026): organization-flow-mode-number, such as
-- EZN-FOU-FCL-0076. Abroad the mode is a code of Master Data such as AFR, FCL, LCL, FTL or LTL, at home the truck: DBB, JMB or T45.
-- The database gives the number: one count for each organization and flow. A reference from another system is kept as it was sent.
alter table public.shipments add column mot_code text;
comment on column public.shipments.mot_code is 'Mode of transport the shipment was booked by, as its reference says (md.mot). How it travels now is in ops.leg.';
-- the form of a new shipment writes it, as the other fields it asks for
grant insert (mot_code) on public.shipments to authenticated;

create function ops.fn_flow_modes(p_flow text) returns text[] language sql immutable set search_path = '' as $$
  select case when p_flow in ('FIN', 'FOU') then array['AFR', 'FEX', 'FCL', 'LCL', 'CNS', 'FTL', 'LTL', 'GRP'] when p_flow in ('LIN', 'LOU') then array['DBB', 'JMB', 'T45'] end
$$;
comment on function ops.fn_flow_modes(text) is 'Modes of transport of a flow that a shipment reference may name; the same as md.flw.allowed_mot. Empty: not a flow of shipments.';
-- the owner lists the trailer for local outbound too
update md.flw set allowed_mot = 'DBB,JMB,T45', updated_at = now() where flw_code = 'LOU' and allowed_mot = 'DBB,JMB';

-- the first three letters or digits of the trade name: MNL TEXTILE COMPANY gives MNL
create function ops.fn_ref_prefix(p_tenant uuid) returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select nullif(upper(left(regexp_replace(coalesce(nullif(trim(o.trade_name_en), ''), regexp_replace(o.legal_name_en, '^DEMO ', ''), ''), '[^A-Za-z0-9]', '', 'g'), 3)), '')
    from core.organizations o where o.organization_id = p_tenant), 'ORG')
$$;
create function ops.fn_ref_next(p_tenant uuid, p_flow text, p_mot text) returns text language plpgsql volatile security definer set search_path = '' as $$
declare v_start text := ops.fn_ref_prefix(p_tenant) || '-' || p_flow || '-'; n bigint;
begin
  -- two people at the same moment do not get the same number
  perform pg_advisory_xact_lock(hashtextextended('shipment reference ' || p_tenant || p_flow, 0));
  select coalesce(max(substring(s.reference from '^' || v_start || '(?:[A-Z][A-Z0-9]{2}-)?([0-9]{4,9})$')::bigint), 0) + 1 into n
    from public.shipments s where s.tenant_id = p_tenant and s.reference like v_start || '%';
  return v_start || coalesce(p_mot || '-', '') || case when n < 10000 then lpad(n::text, 4, '0') else n::text end;
end $$;

create function ops.trg_shipment_reference() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_flow text := (select m.code::text from public.modules m where m.id = new.module_id); v_modes text[] := ops.fn_flow_modes(v_flow);
begin
  new.mot_code := nullif(upper(trim(new.mot_code)), '');
  if new.mot_code <> all (coalesce(v_modes, '{}')) then
    raise exception 'Choose a mode of transport that fits this kind of shipment: %', coalesce(array_to_string(v_modes, ', '), '-') using errcode = 'BKORD';
  end if;
  if nullif(trim(new.reference), '') is null and v_modes is not null then new.reference := ops.fn_ref_next(new.tenant_id, v_flow, new.mot_code); end if;
  return new;
end $$;
create trigger trg_00_reference before insert on public.shipments for each row execute function ops.trg_shipment_reference();

-- the journey of a new shipment begins with the mode it was booked by
create function ops.trg_shipment_mot_leg() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into ops.leg (shipment_id, tenant_id, seq, mode) values (new.id, new.tenant_id, 1, new.mot_code) on conflict (shipment_id, seq) do nothing;
  return null;
end $$;
create trigger trg_shipment_mot_leg after insert on public.shipments for each row when (new.mot_code is not null) execute function ops.trg_shipment_mot_leg();

-- a shipment that began without a mode, such as one from a web link, gets it in its reference when the mode is first told; after that the reference stays
create function ops.fn_shipment_mot_told(p_shipment uuid, p_mot text) returns void language sql security definer set search_path = '' as $$
  update public.shipments s set mot_code = p_mot, reference = regexp_replace(s.reference, '([0-9]{4,9})$', p_mot || '-\1')
    from public.modules m where s.id = p_shipment and s.mot_code is null and m.id = s.module_id and p_mot = any (ops.fn_flow_modes(m.code::text))
      and s.reference ~ ('^' || ops.fn_ref_prefix(s.tenant_id) || '-' || m.code || '-[0-9]{4,9}$')
$$;

create or replace function ops.trg_leg_load() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_said text := upper(trim(new.mode));
begin
  -- a form of a step asks for the mode and may answer with a load type
  if upper(new.mode) in ('FCL', 'LCL', 'CNS', 'FTL', 'LTL', 'GRP') then new.load_type := upper(new.mode); new.mode := null; end if;
  -- or with another code of Master Data: air, express, and the trucks at home
  new.mode := case when v_said = 'AFR' then 'AIR' when v_said = 'FEX' then 'EXPRESS' when v_said in ('DBB', 'JMB', 'T45') then 'LAND' else new.mode end;
  -- another way to travel: the load type that was not chosen again belongs to the old one
  if tg_op = 'UPDATE' and new.mode is distinct from old.mode and new.mode is not null and new.load_type is not distinct from old.load_type then new.load_type := null; end if;
  if new.load_type is not null and new.mode is null then
    new.mode := case when new.load_type in ('FCL', 'LCL', 'CNS') then 'SEA' else 'LAND' end;
  end if;
  if new.seq = 1 then
    v_said := case when v_said in ('DBB', 'JMB', 'T45') then v_said else coalesce(new.load_type, case ops.fn_mot(new.mode) when 'AIR' then 'AFR' when 'EXPRESS' then 'FEX' end) end;
    if v_said is not null then perform ops.fn_shipment_mot_told(new.shipment_id, v_said); end if;
  end if;
  return new;
end $$;

-- the web link and START A RUN: the field "mode" names it; without a reference the database gives one
do $$ declare d text := pg_get_functiondef('public.fn_flow_trigger_once(uuid,text,text,jsonb)'::regprocedure); n text; begin
  n := replace(d, $a$ref := coalesce(nullif(p_payload->>'reference',''), mcode ||$a$, $b$ref := coalesce(nullif(p_payload->>'reference',''), case when ops.fn_flow_modes(mcode) is not null then '' end, mcode ||$b$);
  n := replace(n, 'trigger_type, trigger_key, trigger_payload)', 'trigger_type, trigger_key, trigger_payload, mot_code)');
  n := replace(n, $a$p_type, p_key, coalesce(p_payload, '{}'))$a$, $b$p_type, p_key, coalesce(p_payload, '{}'), case when ops.fn_flow_modes(mcode) is not null then p_payload->>'mode' end)$b$);
  if length(n) - length(d) <> 146 then raise exception 'fn_flow_trigger_once is not what this change expects: %', length(n) - length(d); end if;
  execute n;
end $$;
drop function public.fn_flow_start_manual(uuid, text, text);
create function public.fn_flow_start_manual(p_template uuid, p_reference text default null, p_order text default null, p_mode text default null) returns uuid language plpgsql security definer set search_path = '' as $$
declare t public.templates; v_id uuid;
begin
  select * into t from public.templates x where x.id = p_template;
  if t.id is null or not (public.is_platform_admin() or t.tenant_id = public.current_tenant_id()) then raise exception 'Not allowed'; end if;
  if not public.fn_has_work() then raise exception 'You have no department, function or step in this organization yet'; end if;
  v_id := public.fn_flow_trigger(p_template, 'MANUAL', null, jsonb_build_object('reference', p_reference, 'order_no', p_order, 'mode', p_mode));
  update public.shipments x set created_by = coalesce(x.created_by, auth.uid()) where x.id = v_id;
  return v_id;
end $$;
revoke all on function public.fn_flow_start_manual(uuid, text, text, text) from public, anon;
grant execute on function public.fn_flow_start_manual(uuid, text, text, text) to authenticated, service_role;
revoke all on function ops.fn_ref_prefix(uuid), ops.fn_ref_next(uuid, text, text), ops.trg_shipment_reference(), ops.trg_shipment_mot_leg(), ops.trg_leg_load(), ops.fn_shipment_mot_told(uuid, text) from public, anon, authenticated;

select public.fn_app_change_note('Shipments', 'The reference of a new shipment is given by the app: organization, flow, mode of transport and number, such as EZN-FOU-FCL-0076. On NEW SHIPMENT (/shipments/new) you choose the mode of transport: AFR, FEX, FCL, LCL, CNS, FTL, LTL or GRP for foreign shipments, DBB, JMB or T45 for local ones. A reference sent by another system through a web link is kept.');
