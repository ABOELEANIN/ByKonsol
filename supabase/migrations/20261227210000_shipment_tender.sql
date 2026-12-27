-- THE TENDER, the third part of THE PLAN (owner, 27 December 2026; docs/adr/0039). For each service of a shipment the Logistics team uses the rate of a contract or a
-- tariff, or asks for a spot quote. What needs a spot quote goes into a tender with a number, to at most five service providers that work with the mode of transport.
set local lock_timeout = '3s';

-- ---------- the rate of each service, for this shipment only: the contract itself does not change ----------
alter table ops.shipment_service add column way text, add column contract_id uuid references ops.contract (id) on delete set null,
  add constraint shipment_service_way check (way in ('CONTRACT', 'TARIFF', 'SPOT')), add constraint shipment_service_spot check (way is distinct from 'SPOT' or contract_id is null);
comment on column ops.shipment_service.way is 'CONTRACT or TARIFF: the rate of contract_id is used; SPOT: a spot quote is asked; empty: not decided yet. Without its contract a service is undecided again';
create index ix_shipment_service_contract on ops.shipment_service (contract_id) where contract_id is not null;

-- ---------- the modes of transport a service provider works with ----------
create table ops.provider_mode (
  tenant_id uuid not null references core.organizations (organization_id) on delete cascade,
  provider_organization_id uuid not null references core.organizations (organization_id) on delete cascade,
  mot_code text not null,
  set_at timestamptz not null default now(),
  set_by uuid references public.users (id) on delete set null,
  primary key (tenant_id, provider_organization_id, mot_code)
);
comment on table ops.provider_mode is '[Modes of transport of service providers|Shipments|mot_code|mot_code,set_at] The modes of transport a service provider works with; a tender offers only the providers that fit the shipment';
create index ix_provider_mode_provider on ops.provider_mode (provider_organization_id);
create index ix_provider_mode_set_by on ops.provider_mode (set_by);

-- ---------- tenders ----------
create table ops.tender (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  shipment_id uuid not null references public.shipments (id) on delete cascade,
  tender_no text not null,
  status text not null default 'OPEN' check (status in ('OPEN', 'CANCELLED')),
  created_at timestamptz not null default now(),
  created_by uuid references public.users (id) on delete set null,
  cancelled_at timestamptz,
  cancelled_by uuid references public.users (id) on delete set null,
  constraint tender_number unique (tenant_id, tender_no),
  constraint tender_cancelled check ((status = 'CANCELLED') = (cancelled_at is not null))
);
comment on table ops.tender is '[Tenders|Shipments|tender_no|tender_no,status,created_at] THE TENDER: the spot quotes of a shipment, asked from up to five service providers under one number';
create index ix_tender_shipment on ops.tender (shipment_id);
create index ix_tender_created_by on ops.tender (created_by);
create index ix_tender_cancelled_by on ops.tender (cancelled_by);
create table ops.tender_service (
  tender_id uuid not null references ops.tender (id) on delete cascade,
  tenant_id uuid not null references core.organizations (organization_id),
  organization_uid core.org_uid not null,
  item_code text not null,
  primary key (tender_id, item_code),
  constraint tender_service_item foreign key (organization_uid, item_code) references goods_services.goods_services (organization_uid, item_code) on update cascade
);
comment on table ops.tender_service is '[Services of a tender|Shipments|item_code|item_code] The services that a tender asks a price for';
create index ix_tender_service_item on ops.tender_service (organization_uid, item_code);
create index ix_tender_service_tenant on ops.tender_service (tenant_id);
create table ops.tender_provider (
  tender_id uuid not null references ops.tender (id) on delete cascade,
  tenant_id uuid not null references core.organizations (organization_id),
  provider_organization_id uuid not null references core.organizations (organization_id),
  -- no more than five
  place smallint not null check (place between 1 and 5),
  primary key (tender_id, provider_organization_id),
  constraint tender_provider_place unique (tender_id, place)
);
comment on table ops.tender_provider is '[Service providers of a tender|Shipments|place|place] The service providers a tender is for, at most five';
create index ix_tender_provider_provider on ops.tender_provider (provider_organization_id);
create index ix_tender_provider_tenant on ops.tender_provider (tenant_id);

-- all of them are written only by the functions below
do $$ declare x text; begin
  foreach x in array array['provider_mode', 'tender', 'tender_service', 'tender_provider'] loop
    execute format('alter table ops.%I enable row level security', x);
    execute format('revoke all on ops.%I from public, anon, authenticated', x);
    execute format('grant select on ops.%I to authenticated', x);
    execute format('grant all on ops.%I to service_role', x);
    execute format('create policy tenant_read on ops.%I for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), ''{}''::uuid[])))', x);
    execute format('create policy "work: read" on ops.%I as restrictive for select to authenticated using ((select public.fn_has_work()))', x);
    execute format('create trigger zz_audit after insert or delete or update on ops.%I for each row execute function audit.fn_log()', x);
  end loop;
end $$;

-- ---------- what a contract or a tariff covers ----------
create function ops.fn_service_rates(p_shipment uuid) returns table (item text, way text, contract_id uuid, own boolean, party text, contract_no text, valid_to date, prices jsonb)
language sql stable security definer set search_path to '' as $$
  with s as (select x.tenant_id, core.tenant_org(x.tenant_id) as org, x.port_of_loading as pol, x.port_of_discharge as pod, p.filing_place as pof from public.shipments x left join ops.shipment_plan p on p.shipment_id = x.id where x.id = p_shipment),
  priced as (select v.item_code, cp.contract_id, cp.price, cp.basis, cp.feet
    from s join ops.shipment_service v on v.shipment_id = p_shipment join goods_services.charge_type k on k.organization_uid = v.organization_uid and k.service_code = v.item_code and k.effective_from <= current_date and (k.effective_to is null or k.effective_to >= current_date)
      join ops.contract_price cp on cp.tenant_id = s.tenant_id and cp.charge_code = k.charge_code
    where (cp.port_code is null or cp.port_code = case cp.port_role when 'POL' then s.pol when 'POF' then s.pof else s.pod end)
      and (cp.valid_from is null or cp.valid_from <= current_date) and (cp.valid_to is null or cp.valid_to >= current_date)),
  -- a tariff has the free days and the fees after them (md.svc DDEM and DSTG), of the organization itself or published for everybody
  tariff as (select distinct v.item_code, l.contract_id from s join ops.shipment_service v on v.shipment_id = p_shipment
      join goods_services.goods_services_service g on g.organization_uid = v.organization_uid and g.item_code = v.item_code join md.svc m on m.row_key = g.svc_row_key and m.tenant_id = g.svc_tenant_id
      join ops.tariff_line l on l.svc_code = m.svc_code and (l.tenant_id is null or l.tenant_id = s.tenant_id)
    where (l.port_code is null or l.port_code = s.pod) and (l.valid_from is null or l.valid_from <= current_date) and (l.valid_to is null or l.valid_to >= current_date)),
  found as (select p.item_code, 'CONTRACT' as way, p.contract_id,
      -- prices are for managers only, as on the page of the contracts
      case when public.fn_is_manager() then jsonb_agg(jsonb_build_object('price', p.price, 'basis', p.basis, 'feet', p.feet) order by p.basis, p.feet nulls first, p.price) end as prices from priced p group by p.item_code, p.contract_id
    union all select t.item_code, 'TARIFF', t.contract_id, null from tariff t where not exists (select 1 from priced p where p.item_code = t.item_code and p.contract_id = t.contract_id))
  select f.item_code, f.way, c.id, c.tenant_id is not null, c.party_name, c.contract_no, c.valid_to,
    (select jsonb_agg(e || jsonb_build_object('currency', c.currency)) from jsonb_array_elements(f.prices) e)
  from found f join s on true join ops.contract c on c.id = f.contract_id and (c.tenant_id is null or c.tenant_id = s.tenant_id) and c.valid_from <= current_date and (c.valid_to is null or c.valid_to >= current_date)
$$;
comment on function ops.fn_service_rates(uuid) is 'The contracts and tariffs that cover the chosen services of a shipment today, at its ports; prices only for managers';
revoke all on function ops.fn_service_rates(uuid) from public, anon, authenticated;

-- ---------- who can be asked ----------
create function ops.fn_tender_providers(p_tenant uuid, p_mot text) returns table (id uuid, name text, roles text[], modes text[])
language sql stable security definer set search_path to '' as $$
  select x.* from (select r.partner_org_id as id, coalesce(o.legal_name_en, o.legal_name_ar) as name,
      (select array_agg(distinct y.role_type order by y.role_type) from public.relationship_roles y where y.relationship_id = r.id and y.role_type in ('LSP', 'CRR', 'BRK') and y.is_active and (y.valid_to is null or y.valid_to >= current_date)) as roles,
      array(select m.mot_code from ops.provider_mode m where m.tenant_id = p_tenant and m.provider_organization_id = r.partner_org_id order by m.mot_code) as modes
    from public.partner_relationships r join core.organizations o on o.organization_id = r.partner_org_id where r.tenant_id = p_tenant and r.is_active and r.approval_status = 'approved') x
  -- one without modes of transport is offered too, and marked: nobody has set them yet
  where x.roles is not null and (cardinality(x.modes) = 0 or p_mot = any (x.modes))
$$;
comment on function ops.fn_tender_providers(uuid, text) is 'The service providers of an organization (logistics providers, carriers, customs brokers) that work with a mode of transport, and those whose modes are not set yet';
revoke all on function ops.fn_tender_providers(uuid, text) from public, anon, authenticated;

create function public.fn_shipment_tender(p_shipment uuid) returns jsonb
language sql stable security definer set search_path to '' as $$
  -- the plan answers who may see the shipment and who may change it
  select case when x.plan is not null then jsonb_build_object('may', (x.plan ->> 'may')::boolean, 'ready', p.services_at is not null, 'mot', x.plan -> 'mot',
    'services', coalesce((select jsonb_agg(jsonb_build_object('item', v.item_code, 'name', g.description, 'names', goods_services.names(g.organization_uid, g.item_code, g.name_i18n),
          'way', case when v.way = 'SPOT' or v.contract_id is not null then v.way end, 'contract', v.contract_id,
          'used', (select jsonb_build_object('party', c.party_name, 'no', c.contract_no, 'until', c.valid_to) from ops.contract c where c.id = v.contract_id),
          'tender', (select t.tender_no from ops.tender t join ops.tender_service y on y.tender_id = t.id where t.shipment_id = p_shipment and t.status = 'OPEN' and y.item_code = v.item_code limit 1),
          'rates', coalesce((select jsonb_agg(jsonb_build_object('way', r.way, 'contract', r.contract_id, 'own', r.own, 'party', r.party, 'no', r.contract_no, 'until', r.valid_to, 'prices', r.prices) order by r.way, not r.own, r.party, r.contract_no, r.contract_id)
            from ops.fn_service_rates(p_shipment) r where r.item = v.item_code), '[]')) order by lower(g.description), v.item_code)
        from ops.shipment_service v join goods_services.goods_services g on g.organization_uid = v.organization_uid and g.item_code = v.item_code where v.shipment_id = p_shipment), '[]'),
    'tenders', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'no', t.tender_no, 'open', t.status = 'OPEN', 'at', t.created_at, 'by', (select u.full_name from public.users u where u.id = t.created_by),
          'services', (select jsonb_agg(jsonb_build_object('item', y.item_code, 'name', g.description, 'names', goods_services.names(g.organization_uid, g.item_code, g.name_i18n)) order by lower(g.description), y.item_code)
            from ops.tender_service y join goods_services.goods_services g on g.organization_uid = y.organization_uid and g.item_code = y.item_code where y.tender_id = t.id),
          'providers', (select jsonb_agg(coalesce(o.legal_name_en, o.legal_name_ar) order by y.place) from ops.tender_provider y join core.organizations o on o.organization_id = y.provider_organization_id where y.tender_id = t.id)) order by t.created_at desc, t.tender_no desc)
        from ops.tender t where t.shipment_id = p_shipment), '[]'),
    'providers', case when (x.plan ->> 'may')::boolean then coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'name', q.name, 'roles', q.roles, 'set', cardinality(q.modes) > 0) order by cardinality(q.modes) = 0, lower(q.name), q.id)
        from public.shipments s cross join lateral ops.fn_tender_providers(s.tenant_id, s.mot_code) q where s.id = p_shipment), '[]') else '[]' end) end
  from (select public.fn_shipment_plan(p_shipment) as plan) x left join ops.shipment_plan p on p.shipment_id = p_shipment
$$;
comment on function public.fn_shipment_tender(uuid) is 'THE TENDER of a shipment: the rate of each chosen service, its tenders, and the service providers that can be asked';
revoke all on function public.fn_shipment_tender(uuid) from public, anon;
grant execute on function public.fn_shipment_tender(uuid) to authenticated, service_role;

-- the shipment, when this person may plan it: the same answers for each change
create function ops.fn_plan_turn(p_shipment uuid) returns public.shipments
language plpgsql security definer set search_path to '' as $$
declare s public.shipments;
begin
  select * into s from public.shipments x where x.id = p_shipment and (public.is_platform_admin() or x.tenant_id = public.current_tenant_id()) for update;
  if s.id is null or public.fn_shipment_plan(p_shipment) is null then raise exception 'Shipment not found'; end if;
  if not public.fn_can_plan_shipments() then raise exception 'Only the Logistics team can plan a shipment' using errcode = '42501'; end if;
  if s.status in ('COMPLETED', 'CANCELLED') then raise exception 'This shipment is closed, its plan stays as it is' using errcode = 'BKORD'; end if;
  return s;
end $$;
comment on function ops.fn_plan_turn(uuid) is 'Locks a shipment for a change of its plan, or says why this person cannot change it';
revoke all on function ops.fn_plan_turn(uuid) from public, anon, authenticated;

-- p: each chosen service and its answer, SPOT or the contract or tariff that is used
create function public.fn_shipment_rates_save(p_shipment uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
begin
  perform ops.fn_plan_turn(p_shipment);
  if exists (select 1 from ops.shipment_service v where v.shipment_id = p_shipment and nullif(p ->> v.item_code, '') is null) then
    raise exception 'Choose a rate or a spot quote for every service' using errcode = 'BKORD';
  end if;
  if exists (select 1 from ops.tender t join ops.tender_service y on y.tender_id = t.id where t.shipment_id = p_shipment and t.status = 'OPEN' and p ->> y.item_code is distinct from 'SPOT') then
    raise exception 'A service of this shipment is in an open tender: cancel the tender first' using errcode = 'BKORD';
  end if;
  -- the one it has already stays possible, also when it has run out since
  if exists (select 1 from ops.shipment_service v where v.shipment_id = p_shipment and p ->> v.item_code <> 'SPOT' and p ->> v.item_code is distinct from v.contract_id::text
      and not exists (select 1 from ops.fn_service_rates(p_shipment) r where r.item = v.item_code and r.contract_id::text = p ->> v.item_code)) then
    raise exception 'This contract or tariff does not cover the service' using errcode = 'BKORD';
  end if;
  update ops.shipment_service v set way = 'SPOT', contract_id = null where v.shipment_id = p_shipment and p ->> v.item_code = 'SPOT' and v.way is distinct from 'SPOT';
  update ops.shipment_service v set way = r.way, contract_id = r.contract_id from ops.fn_service_rates(p_shipment) r
    where v.shipment_id = p_shipment and r.item = v.item_code and r.contract_id::text = p ->> v.item_code and v.contract_id is distinct from r.contract_id;
  return public.fn_shipment_tender(p_shipment);
end $$;
comment on function public.fn_shipment_rates_save(uuid, jsonb) is 'The Logistics team says for each service of a shipment which contract or tariff is used, or that a spot quote is asked; the contract itself does not change';
revoke all on function public.fn_shipment_rates_save(uuid, jsonb) from public, anon;
grant execute on function public.fn_shipment_rates_save(uuid, jsonb) to authenticated, service_role;

create function public.fn_tender_create(p_shipment uuid, p_items text[], p_providers uuid[]) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.shipments := ops.fn_plan_turn(p_shipment); v_items text[]; v_providers uuid[]; v_start text; n bigint; v_id uuid;
begin
  v_items := array(select distinct i from unnest(p_items) i where i is not null);
  v_providers := array(select i from unnest(p_providers) with ordinality u (i, n) where i is not null group by i order by min(u.n));
  if cardinality(v_items) = 0 then raise exception 'Choose at least one service for the tender' using errcode = 'BKORD'; end if;
  if cardinality(v_providers) = 0 then raise exception 'Choose at least one service provider' using errcode = 'BKORD'; end if;
  if cardinality(v_providers) > 5 then raise exception 'A tender goes to five service providers at most' using errcode = 'BKORD'; end if;
  if exists (select 1 from unnest(v_items) i where not exists (select 1 from ops.shipment_service v where v.shipment_id = p_shipment and v.item_code = i and v.way = 'SPOT')) then
    raise exception 'Only a service that needs a spot quote can be tendered' using errcode = 'BKORD';
  end if;
  if exists (select 1 from ops.tender t join ops.tender_service y on y.tender_id = t.id where t.shipment_id = p_shipment and t.status = 'OPEN' and y.item_code = any (v_items)) then
    raise exception 'A service of this shipment is in an open tender: cancel the tender first' using errcode = 'BKORD';
  end if;
  if exists (select 1 from unnest(v_providers) i where not exists (select 1 from ops.fn_tender_providers(s.tenant_id, s.mot_code) q where q.id = i)) then
    raise exception 'Choose the service providers from the list' using errcode = 'BKORD';
  end if;
  v_start := ops.fn_ref_prefix(s.tenant_id) || '-TND-';
  -- two people at the same moment do not get the same number
  perform pg_advisory_xact_lock(hashtextextended('tender number ' || s.tenant_id, 0));
  select coalesce(max(substring(t.tender_no from '-TND-([0-9]{4,9})$')::bigint), 0) + 1 into n from ops.tender t where t.tenant_id = s.tenant_id;
  insert into ops.tender (tenant_id, shipment_id, tender_no, created_by) values (s.tenant_id, p_shipment, v_start || case when n < 10000 then lpad(n::text, 4, '0') else n::text end, auth.uid()) returning id into v_id;
  insert into ops.tender_service (tender_id, tenant_id, organization_uid, item_code) select v_id, s.tenant_id, v.organization_uid, v.item_code from ops.shipment_service v where v.shipment_id = p_shipment and v.item_code = any (v_items);
  insert into ops.tender_provider (tender_id, tenant_id, provider_organization_id, place) select v_id, s.tenant_id, i, u.n from unnest(v_providers) with ordinality u (i, n);
  return public.fn_shipment_tender(p_shipment);
end $$;
comment on function public.fn_tender_create(uuid, text[], uuid[]) is 'The Logistics team makes a tender, with its number, for the services of a shipment that need a spot quote and at most five service providers';
revoke all on function public.fn_tender_create(uuid, text[], uuid[]) from public, anon;
grant execute on function public.fn_tender_create(uuid, text[], uuid[]) to authenticated, service_role;

create function public.fn_tender_cancel(p_shipment uuid, p_tender uuid) returns jsonb
language plpgsql security definer set search_path to '' as $$
begin
  perform ops.fn_plan_turn(p_shipment);
  update ops.tender t set status = 'CANCELLED', cancelled_at = now(), cancelled_by = auth.uid() where t.id = p_tender and t.shipment_id = p_shipment and t.status = 'OPEN';
  if not found then raise exception 'This tender is not open any more' using errcode = 'BKORD'; end if;
  return public.fn_shipment_tender(p_shipment);
end $$;
comment on function public.fn_tender_cancel(uuid, uuid) is 'The Logistics team cancels an open tender of a shipment; its number is not given again';
revoke all on function public.fn_tender_cancel(uuid, uuid) from public, anon;
grant execute on function public.fn_tender_cancel(uuid, uuid) to authenticated, service_role;

-- ---------- an open tender keeps its services and its mode of transport ----------
do $$
declare v_old text; v_new text;
begin
  v_old := pg_get_functiondef('public.fn_shipment_services_save(uuid,text[])'::regprocedure);
  v_new := replace(v_old, '  delete from ops.shipment_service v where', '  if exists (select 1 from ops.tender t join ops.tender_service y on y.tender_id = t.id where t.shipment_id = p_shipment and t.status = ''OPEN'' and y.item_code <> all (v_items)) then
    raise exception ''A service of this shipment is in an open tender: cancel the tender first'' using errcode = ''BKORD'';
  end if;
  delete from ops.shipment_service v where');
  if v_new = v_old then raise exception 'fn_shipment_services_save has another text'; end if;
  execute v_new;
  v_old := pg_get_functiondef('public.fn_shipment_plan_save(uuid,jsonb)'::regprocedure);
  v_new := replace(v_old, '  -- the number of the shipment gets its mode', '  if s.mot_code is distinct from v_mot and exists (select 1 from ops.tender t where t.shipment_id = p_shipment and t.status = ''OPEN'') then
    raise exception ''This shipment has an open tender for its mode of transport: cancel the tender first'' using errcode = ''BKORD'';
  end if;
  -- the number of the shipment gets its mode');
  if v_new = v_old then raise exception 'fn_shipment_plan_save has another text'; end if;
  execute v_new;
end $$;

-- ---------- the modes of transport of a service provider, in its own window ----------
create function public.fn_provider_modes(p_rel uuid) returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('may', p.may, 'provider', exists (select 1 from public.relationship_roles x where x.relationship_id = p_rel and x.role_type in ('LSP', 'CRR', 'BRK') and x.is_active and (x.valid_to is null or x.valid_to >= current_date)),
    'modes', array(select m.mot_code from ops.provider_mode m where m.tenant_id = p.tenant and m.provider_organization_id = p.party order by m.mot_code))
  from ops.fn_route_party(p_rel) p
$$;
comment on function public.fn_provider_modes(uuid) is 'The modes of transport that a service provider works with';
revoke all on function public.fn_provider_modes(uuid) from public, anon;
grant execute on function public.fn_provider_modes(uuid) to authenticated, service_role;

create function public.fn_provider_modes_save(p_rel uuid, p_modes text[]) returns void
language plpgsql security definer set search_path to '' as $$
declare v record;
begin
  select * into v from ops.fn_route_party(p_rel);
  if v.tenant is null then raise exception 'Not found'; end if;
  if not v.may then raise exception 'Only the Logistics team can set the modes of transport' using errcode = '42501'; end if;
  if exists (select 1 from unnest(p_modes) m where m is null or m <> all (ops.fn_flow_modes('FIN') || ops.fn_flow_modes('LIN'))) then raise exception 'Choose the mode of transport' using errcode = 'BKORD'; end if;
  delete from ops.provider_mode m where m.tenant_id = v.tenant and m.provider_organization_id = v.party and m.mot_code <> all (coalesce(p_modes, '{}'));
  insert into ops.provider_mode (tenant_id, provider_organization_id, mot_code, set_by) select distinct v.tenant, v.party, m, auth.uid() from unnest(p_modes) m on conflict do nothing;
end $$;
comment on function public.fn_provider_modes_save(uuid, text[]) is 'The Logistics team sets the modes of transport that a service provider works with';
revoke all on function public.fn_provider_modes_save(uuid, text[]) from public, anon;
grant execute on function public.fn_provider_modes_save(uuid, text[]) to authenticated, service_role;

select public.fn_app_change_note('Shipments', 'THE PLAN has a third part, THE TENDER: for each service the Logistics team sees the contracts and tariffs that cover it and uses one, or asks for a spot quote, for this shipment only. When a contract or tariff covers every service the shipment goes to step 3. For the others it chooses up to five service providers that work with the mode of transport, and a tender with its own number (such as NIL-TND-0001) is made. The window of a logistics provider, carrier or customs broker in External Organizations has a part MODES OF TRANSPORT for this choice.');
