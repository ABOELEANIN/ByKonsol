-- THE TENDER, second part (owner, 27 December 2026; docs/adr/0040). The Logistics team names up to three preferred carriers, or leaves that choice to the service
-- provider, both among the carriers (2PL) it has approved for the mode of transport. It sends the request with 8, 24 or 48 hours to answer; the provider answers in its portal.
set local lock_timeout = '3s';

-- ---------- a carrier that the Logistics team has approved for a mode of transport ----------
alter table ops.provider_mode add column quotes boolean not null default true, add column carrier boolean not null default false, add constraint provider_mode_kind check (quotes or carrier);
comment on column ops.provider_mode.quotes is 'It is asked for quotes: a tender offers it as a service provider';
comment on column ops.provider_mode.carrier is 'Approved by the Logistics team as a carrier (2PL) for this mode of transport';

-- ---------- the request ----------
alter table ops.tender add column carrier_choice text check (carrier_choice in ('LOGISTICS', 'PROVIDER')), add column response_hours smallint check (response_hours in (8, 24, 48)),
  add column sent_at timestamptz, add column sent_by uuid references public.users (id) on delete set null, add column due_at timestamptz,
  add constraint tender_sent check ((sent_at is null) = (due_at is null) and (sent_at is null) = (carrier_choice is null) and (sent_at is null) = (response_hours is null));
comment on column ops.tender.carrier_choice is 'LOGISTICS: the carriers are in ops.tender_carrier; PROVIDER: each service provider chooses up to three of the approved carriers';
comment on column ops.tender.due_at is 'sent_at and the response time of 8, 24 or 48 hours';
create index ix_tender_sent_by on ops.tender (sent_by);
create table ops.tender_carrier (
  tender_id uuid not null references ops.tender (id) on delete cascade,
  tenant_id uuid not null references core.organizations (organization_id),
  carrier_organization_id uuid not null references core.organizations (organization_id),
  -- no more than three
  place smallint not null check (place between 1 and 3),
  primary key (tender_id, carrier_organization_id),
  constraint tender_carrier_place unique (tender_id, place)
);
comment on table ops.tender_carrier is '[Preferred carriers of a tender|Shipments|place|place] The carriers (2PL) that the Logistics team prefers for a tender, at most three';
create index ix_tender_carrier_carrier on ops.tender_carrier (carrier_organization_id);
create index ix_tender_carrier_tenant on ops.tender_carrier (tenant_id);
-- ---------- what the freight is priced by: containers, trucks, or steps of volume and weight (owner's list, 27 December 2026) ----------
create table ops.freight_type (
  mot_code text not null,
  code text not null,
  place smallint not null,
  basis text not null check (basis in ('CONTAINER', 'TRUCK', 'M3', 'KG')),
  usual boolean not null default false,
  primary key (mot_code, code)
);
comment on table ops.freight_type is '[Equipment types of a tender|Shipments|mot_code|mot_code,code,basis] For each mode of transport the equipment types, or the steps of volume or weight, that a tender can ask the freight for';
comment on column ops.freight_type.basis is 'One price for a container or a truck, or the price of one cubic metre or one kilogram in that step';
comment on column ops.freight_type.usual is 'Fits the truck that the shipment already names, so it is ticked at first';
insert into ops.freight_type (mot_code, code, place, basis, usual)
  select m, c.code, c.n, l.basis, l.modes = '{TMN,DBB,JMB,T45}' and m = case c.code when 'JMO' then 'JMB' when 'JMC' then 'JMB' when 'TRO' then 'T45' when 'TRC' then 'T45' else c.code end
  from (values ('{FCL,CNS}'::text[], 'CONTAINER', '{20GP,40GP,40HC,40FR,40RF}'::text[]), ('{LCL,LTL}', 'M3', '{<02CBM,<05CBM,<10CBM,>10CBM}'), ('{TMN,DBB,JMB,T45}', 'TRUCK', '{TMN,DBB,JMO,JMC,TRO,TRC}'),
    ('{FTL,GRP}', 'TRUCK', '{JMC,TRC}'), ('{AFR}', 'KG', '{<045KGM,<100KGM,<300KGM,<500KGM,<999KGM,>999KGM}'),
    ('{FEX,DEX}', 'KG', '{<05KGM,<10KGM,<25KGM,<50KGM,>50KGM}')) l (modes, basis, codes), unnest(l.modes) m, unnest(l.codes) with ordinality c (code, n);
alter table ops.freight_type enable row level security;
revoke all on ops.freight_type from public, anon, authenticated;
grant select on ops.freight_type to authenticated;
grant all on ops.freight_type to service_role;
create policy "everybody reads" on ops.freight_type for select to authenticated using (true);
create trigger zz_audit after insert or delete or update on ops.freight_type for each row execute function audit.fn_log();
create table ops.tender_type (
  tender_id uuid not null references ops.tender (id) on delete cascade,
  tenant_id uuid not null references core.organizations (organization_id),
  mot_code text not null,
  code text not null,
  primary key (tender_id, code),
  constraint tender_type_freight foreign key (mot_code, code) references ops.freight_type (mot_code, code)
);
comment on table ops.tender_type is '[Equipment types asked in a tender|Shipments|code|code] The equipment types, or steps of volume or weight, that the Logistics team asks the freight for';
create index ix_tender_type_freight on ops.tender_type (mot_code, code);
create index ix_tender_type_tenant on ops.tender_type (tenant_id);
do $$ declare x text; begin
  foreach x in array array['tender_carrier', 'tender_type'] loop
    execute format('alter table ops.%I enable row level security', x);
    execute format('revoke all on ops.%I from public, anon, authenticated', x);
    execute format('grant select on ops.%I to authenticated', x);
    execute format('grant all on ops.%I to service_role', x);
    execute format('create policy tenant_read on ops.%I for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), ''{}''::uuid[])))', x);
    execute format('create policy "work: read" on ops.%I as restrictive for select to authenticated using ((select public.fn_has_work()))', x);
    execute format('create trigger zz_audit after insert or delete or update on ops.%I for each row execute function audit.fn_log()', x);
  end loop;
end $$;

-- ---------- the answer of a service provider ----------
alter table ops.tender_provider add column mailed_at timestamptz, add column quote_ref text, add column answered_at timestamptz, add column answered_by uuid references public.users (id) on delete set null,
  add constraint tender_provider_answer check ((answered_at is null) = (quote_ref is null));
comment on column ops.tender_provider.quote_ref is 'The quote reference of the service provider itself; it uses each one once';
create unique index ux_tender_provider_quote_ref on ops.tender_provider (provider_organization_id, lower(quote_ref)) where quote_ref is not null;
create index ix_tender_provider_answered_by on ops.tender_provider (answered_by);
-- the quotes stand with the other quotations of the shipment, one row for each carrier and equipment type that was offered
alter table public.quotations add column tender_id uuid references ops.tender (id) on delete cascade, add column carrier_organization_id uuid references core.organizations (organization_id),
  add column quote_ref text, add column freight_code text, add column free_days integer check (free_days between 0 and 365), add column departs_on date;
create index ix_quotations_tender on public.quotations (tender_id) where tender_id is not null;
create index ix_quotations_carrier on public.quotations (carrier_organization_id) where carrier_organization_id is not null;
comment on column public.quotations.freight_code is 'The equipment type, or the step of volume or weight, that this price is for (ops.freight_type). A price of one cubic metre or one kilogram has no total';
comment on column public.quotations.tender_id is 'The tender this quote answers; the service provider wrote it, and only its status can change';

create function ops.trg_tender_quote() returns trigger language plpgsql set search_path to '' as $$
begin
  -- the functions below, and the deletion of a shipment, run as the owner of the table
  if current_user not in ('authenticated', 'anon') then return coalesce(new, old); end if;
  if (tg_op = 'INSERT' and new.tender_id is not null) or (tg_op = 'DELETE' and old.tender_id is not null)
    or (tg_op = 'UPDATE' and coalesce(old.tender_id, new.tender_id) is not null and to_jsonb(new) - '{status,updated_at}'::text[] is distinct from to_jsonb(old) - '{status,updated_at}'::text[]) then
    raise exception 'The quote of a tender stays as the service provider sent it' using errcode = 'BKORD';
  end if;
  return coalesce(new, old);
end $$;
revoke all on function ops.trg_tender_quote() from public, anon, authenticated;
create trigger trg_10_tender_quote before insert or update or delete on public.quotations for each row execute function ops.trg_tender_quote();

-- ---------- who can be asked, and which carriers are approved ----------
create or replace function ops.fn_tender_providers(p_tenant uuid, p_mot text) returns table (id uuid, name text, roles text[], modes text[])
language sql stable security definer set search_path to '' as $$
  select x.id, x.name, x.roles, x.modes from (select r.partner_org_id as id, coalesce(o.legal_name_en, o.legal_name_ar) as name,
      (select array_agg(distinct y.role_type order by y.role_type) from public.relationship_roles y where y.relationship_id = r.id and y.role_type in ('LSP', 'CRR', 'BRK') and y.is_active and (y.valid_to is null or y.valid_to >= current_date)) as roles,
      array(select m.mot_code from ops.provider_mode m where m.tenant_id = p_tenant and m.provider_organization_id = r.partner_org_id and m.quotes order by m.mot_code) as modes,
      exists (select 1 from ops.provider_mode m where m.tenant_id = p_tenant and m.provider_organization_id = r.partner_org_id) as known
    from public.partner_relationships r join core.organizations o on o.organization_id = r.partner_org_id where r.tenant_id = p_tenant and r.is_active and r.approval_status = 'approved') x
  -- one without modes of transport is offered too, and marked: nobody has set them yet
  where x.roles is not null and (not x.known or p_mot = any (x.modes))
$$;
create function ops.fn_tender_carriers(p_tenant uuid, p_mot text) returns table (id uuid, name text)
language sql stable security definer set search_path to '' as $$
  select o.organization_id, coalesce(o.legal_name_en, o.legal_name_ar) from ops.provider_mode m join core.organizations o on o.organization_id = m.provider_organization_id
  where m.tenant_id = p_tenant and m.mot_code = p_mot and m.carrier and exists (select 1 from public.partner_relationships r join public.relationship_roles y on y.relationship_id = r.id
    where r.tenant_id = p_tenant and r.partner_org_id = m.provider_organization_id and r.is_active and r.approval_status = 'approved' and y.role_type in ('LSP', 'CRR', 'BRK') and y.is_active and (y.valid_to is null or y.valid_to >= current_date))
$$;
comment on function ops.fn_tender_carriers(uuid, text) is 'The carriers (2PL) that the Logistics team of an organization has approved for a mode of transport';
revoke all on function ops.fn_tender_carriers(uuid, text) from public, anon, authenticated;

create or replace function public.fn_provider_modes(p_rel uuid) returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('may', p.may, 'provider', exists (select 1 from public.relationship_roles x where x.relationship_id = p_rel and x.role_type in ('LSP', 'CRR', 'BRK') and x.is_active and (x.valid_to is null or x.valid_to >= current_date)),
    'modes', array(select m.mot_code from ops.provider_mode m where m.tenant_id = p.tenant and m.provider_organization_id = p.party and m.quotes order by m.mot_code),
    'carrier', array(select m.mot_code from ops.provider_mode m where m.tenant_id = p.tenant and m.provider_organization_id = p.party and m.carrier order by m.mot_code))
  from ops.fn_route_party(p_rel) p
$$;

create function ops.fn_provider_modes_set(p_rel uuid, p_modes text[], p_carrier boolean) returns void
language plpgsql security definer set search_path to '' as $$
declare v record;
begin
  select * into v from ops.fn_route_party(p_rel);
  if v.tenant is null then raise exception 'Not found'; end if;
  if not v.may then raise exception 'Only the Logistics team can set the modes of transport' using errcode = '42501'; end if;
  if exists (select 1 from unnest(p_modes) m where m is null or m <> all (ops.fn_flow_modes('FIN') || ops.fn_flow_modes('LIN'))) then raise exception 'Choose the mode of transport' using errcode = 'BKORD'; end if;
  -- a row says two things: what is not said any more goes, and the row with it when nothing is left
  delete from ops.provider_mode m where m.tenant_id = v.tenant and m.provider_organization_id = v.party and m.mot_code <> all (coalesce(p_modes, '{}')) and not case when p_carrier then m.quotes else m.carrier end;
  update ops.provider_mode m set quotes = m.quotes and p_carrier, carrier = m.carrier and not p_carrier where m.tenant_id = v.tenant and m.provider_organization_id = v.party and m.mot_code <> all (coalesce(p_modes, '{}')) and case when p_carrier then m.carrier else m.quotes end;
  insert into ops.provider_mode as m (tenant_id, provider_organization_id, mot_code, set_by, quotes, carrier) select distinct v.tenant, v.party, x, auth.uid(), not p_carrier, p_carrier from unnest(p_modes) x
    on conflict (tenant_id, provider_organization_id, mot_code) do update set quotes = m.quotes or excluded.quotes, carrier = m.carrier or excluded.carrier where not case when p_carrier then m.carrier else m.quotes end;
end $$;
comment on function ops.fn_provider_modes_set(uuid, text[], boolean) is 'Sets the modes of transport an organization is asked for quotes for, or those it is approved for as a carrier';
revoke all on function ops.fn_provider_modes_set(uuid, text[], boolean) from public, anon, authenticated;
create or replace function public.fn_provider_modes_save(p_rel uuid, p_modes text[]) returns void
language sql security definer set search_path to '' as $$ select ops.fn_provider_modes_set(p_rel, p_modes, false) $$;
create function public.fn_carrier_modes_save(p_rel uuid, p_modes text[]) returns void
language sql security definer set search_path to '' as $$ select ops.fn_provider_modes_set(p_rel, p_modes, true) $$;
comment on function public.fn_carrier_modes_save(uuid, text[]) is 'The Logistics team approves an organization as a carrier (2PL) for these modes of transport';
revoke all on function public.fn_carrier_modes_save(uuid, text[]) from public, anon;
grant execute on function public.fn_carrier_modes_save(uuid, text[]) to authenticated, service_role;

-- ---------- the request, for the Logistics team ----------
-- the freight itself (md.svc: freight abroad, trucking on the mainland) is priced by equipment type, every other service once
create function ops.fn_tender_freight(p_tender uuid) returns text[]
language sql stable security definer set search_path to '' as $$
  select array(select y.item_code from ops.tender t join public.shipments s on s.id = t.shipment_id join public.modules m on m.id = s.module_id join ops.tender_service y on y.tender_id = t.id
      join goods_services.goods_services_service g on g.organization_uid = y.organization_uid and g.item_code = y.item_code join md.svc v on v.row_key = g.svc_row_key and v.tenant_id = g.svc_tenant_id
    where t.id = p_tender and lower(v.svc_code) = any (case when m.code::text in ('FIN', 'FOU') then array['ifrt', 'efrt'] else array['ifrt', 'efrt', 'dtrk', 'etrk'] end) order by y.item_code)
$$;
comment on function ops.fn_tender_freight(uuid) is 'The services of a tender that are the freight of the shipment: their price is asked for each equipment type';
revoke all on function ops.fn_tender_freight(uuid) from public, anon, authenticated;
create function ops.fn_tender_types(p_tender uuid) returns jsonb
language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('code', f.code, 'basis', f.basis) order by f.place), '[]') from ops.tender_type x join ops.freight_type f on f.mot_code = x.mot_code and f.code = x.code where x.tender_id = p_tender
$$;
comment on function ops.fn_tender_types(uuid) is 'The equipment types a tender asks the freight for';
revoke all on function ops.fn_tender_types(uuid) from public, anon, authenticated;
create function ops.fn_tender_state(p_tender uuid) returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('sent', t.sent_at, 'due', t.due_at, 'hours', t.response_hours, 'choice', t.carrier_choice, 'freight', cardinality(ops.fn_tender_freight(t.id)) > 0, 'types', ops.fn_tender_types(t.id),
    'preferred', coalesce((select jsonb_agg(coalesce(o.legal_name_en, o.legal_name_ar) order by c.place) from ops.tender_carrier c join core.organizations o on o.organization_id = c.carrier_organization_id where c.tender_id = t.id), '[]'),
    'asked', (select jsonb_agg(jsonb_build_object('id', p.provider_organization_id, 'name', coalesce(o.legal_name_en, o.legal_name_ar), 'mailed', p.mailed_at, 'ref', p.quote_ref, 'answered', p.answered_at, 'late', coalesce(p.answered_at > t.due_at, false),
        'offers', coalesce((select jsonb_agg(jsonb_build_object('carrier', q.carrier, 'type', q.freight_code, 'lines', q.rate_lines, 'total', q.total_rate, 'currency', q.currency, 'days', q.transit_days, 'free', q.free_days, 'departs', q.departs_on, 'until', q.validity_date) order by q.option_number)
          from public.quotations q where q.tender_id = t.id and q.lsp_id = p.provider_organization_id), '[]')) order by p.place)
      from ops.tender_provider p join core.organizations o on o.organization_id = p.provider_organization_id where p.tender_id = t.id))
  from ops.tender t where t.id = p_tender
$$;
comment on function ops.fn_tender_state(uuid) is 'How far a tender is: when it was sent, until when it is answered, and the quotes that came';
revoke all on function ops.fn_tender_state(uuid) from public, anon, authenticated;
do $$
declare v_old text := pg_get_functiondef('public.fn_shipment_tender(uuid)'::regprocedure); v_new text;
begin
  v_new := replace(v_old, 'where y.tender_id = t.id)) order by t.created_at desc', 'where y.tender_id = t.id)) || ops.fn_tender_state(t.id) order by t.created_at desc');
  if v_new = v_old then raise exception 'fn_shipment_tender has another text'; end if;
  v_old := v_new;
  v_new := replace(v_old, '    ''providers'', case when', '    ''carriers'', case when (x.plan ->> ''may'')::boolean then coalesce((select jsonb_agg(jsonb_build_object(''id'', q.id, ''name'', q.name) order by lower(q.name), q.id)
        from public.shipments s cross join lateral ops.fn_tender_carriers(s.tenant_id, s.mot_code) q where s.id = p_shipment), ''[]'') else ''[]'' end,
    ''providers'', case when');
  if v_new = v_old then raise exception 'fn_shipment_tender has another text'; end if;
  v_old := v_new;
  v_new := replace(v_old, '    ''carriers'', case when', '    ''types'', coalesce((select jsonb_agg(jsonb_build_object(''code'', f.code, ''basis'', f.basis, ''usual'', f.usual) order by f.place) from public.shipments s join ops.freight_type f on f.mot_code = s.mot_code where s.id = p_shipment), ''[]''),
    ''carriers'', case when');
  if v_new = v_old then raise exception 'fn_shipment_tender has another text'; end if;
  execute v_new;
end $$;

-- a message to the people of a service provider, in the app
create function ops.fn_tender_tell(p_tender uuid, p_title text) returns void
language sql security definer set search_path to '' as $$
  insert into public.workflow_notifications (tenant_id, title, message, user_ids, link_page)
  select p.provider_organization_id, p_title, concat_ws(' · ', t.tender_no, coalesce(o.legal_name_en, o.legal_name_ar)), u.ids, '/portal/tenders/' || t.id
  from ops.tender t join ops.tender_provider p on p.tender_id = t.id join core.organizations o on o.organization_id = t.tenant_id
    -- a message to nobody would be read by everyone
    join lateral (select array_agg(x.id) as ids from public.users x where x.tenant_id = p.provider_organization_id and x.is_active and x.removed_at is null) u on u.ids is not null
  where t.id = p_tender
$$;
comment on function ops.fn_tender_tell(uuid, text) is 'Tells the users of the service providers of a tender something, with a link to it';
revoke all on function ops.fn_tender_tell(uuid, text) from public, anon, authenticated;

create function public.fn_tender_send(p_shipment uuid, p_tender uuid, p_choice text, p_carriers uuid[], p_hours integer, p_types text[]) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.shipments := ops.fn_plan_turn(p_shipment); v uuid[]; v_types text[] := array(select distinct x from unnest(p_types) x where x is not null);
begin
  if p_choice is null or p_choice not in ('LOGISTICS', 'PROVIDER') then raise exception 'Choose who selects the carriers' using errcode = 'BKORD'; end if;
  if p_hours is null or p_hours not in (8, 24, 48) then raise exception 'Choose the time to respond: 8, 24 or 48 hours' using errcode = 'BKORD'; end if;
  if not exists (select 1 from ops.fn_tender_carriers(s.tenant_id, s.mot_code)) then raise exception 'No carrier (2PL) is approved for this mode of transport yet' using errcode = 'BKORD'; end if;
  if p_choice = 'LOGISTICS' then
    v := array(select i from unnest(p_carriers) with ordinality u (i, n) where i is not null group by i order by min(u.n));
    if cardinality(v) not between 1 and 3 then raise exception 'Select one to three preferred carriers' using errcode = 'BKORD'; end if;
    if exists (select 1 from unnest(v) i where not exists (select 1 from ops.fn_tender_carriers(s.tenant_id, s.mot_code) c where c.id = i)) then raise exception 'Choose the carriers from the approved list' using errcode = 'BKORD'; end if;
  end if;
  update ops.tender t set carrier_choice = p_choice, response_hours = p_hours, sent_at = now(), sent_by = auth.uid(), due_at = now() + make_interval(hours => p_hours)
    where t.id = p_tender and t.shipment_id = p_shipment and t.status = 'OPEN' and t.sent_at is null;
  if not found then raise exception 'This tender is sent already or not open any more' using errcode = 'BKORD'; end if;
  insert into ops.tender_carrier (tender_id, tenant_id, carrier_organization_id, place) select p_tender, s.tenant_id, i, u.n from unnest(v) with ordinality u (i, n);
  if cardinality(ops.fn_tender_freight(p_tender)) = 0 then v_types := '{}';
  elsif cardinality(v_types) = 0 then raise exception 'Select the equipment types the freight is asked for' using errcode = 'BKORD';
  end if;
  if exists (select 1 from unnest(v_types) x where not exists (select 1 from ops.freight_type f where f.mot_code = s.mot_code and f.code = x)) then raise exception 'Choose the equipment types of this mode of transport' using errcode = 'BKORD'; end if;
  insert into ops.tender_type (tender_id, tenant_id, mot_code, code) select p_tender, s.tenant_id, s.mot_code, x from unnest(v_types) x;
  perform ops.fn_tender_tell(p_tender, 'Request for a spot quote');
  return public.fn_shipment_tender(p_shipment);
end $$;
comment on function public.fn_tender_send(uuid, uuid, text, uuid[], integer, text[]) is 'The Logistics team sends a tender to its service providers: who selects the carriers, 8, 24 or 48 hours to respond, and the equipment types the freight is asked for';
revoke all on function public.fn_tender_send(uuid, uuid, text, uuid[], integer, text[]) from public, anon;
grant execute on function public.fn_tender_send(uuid, uuid, text, uuid[], integer, text[]) to authenticated, service_role;

create or replace function public.fn_tender_cancel(p_shipment uuid, p_tender uuid) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_sent timestamptz;
begin
  perform ops.fn_plan_turn(p_shipment);
  update ops.tender t set status = 'CANCELLED', cancelled_at = now(), cancelled_by = auth.uid() where t.id = p_tender and t.shipment_id = p_shipment and t.status = 'OPEN' returning t.sent_at into v_sent;
  if not found then raise exception 'This tender is not open any more' using errcode = 'BKORD'; end if;
  if v_sent is not null then perform ops.fn_tender_tell(p_tender, 'A request for a spot quote was cancelled'); end if;
  return public.fn_shipment_tender(p_shipment);
end $$;

-- ---------- the portal of the service provider ----------
-- of the other service providers it learns nothing, and of the shipment only what a price needs
create function public.fn_my_tenders() returns table (id uuid, tender_no text, from_name text, module text, mot text, sent_at timestamptz, due_at timestamptz, is_open boolean, quote_ref text, answered_at timestamptz)
language sql stable security definer set search_path to '' as $$
  select t.id, t.tender_no, coalesce(o.legal_name_en, o.legal_name_ar), m.code::text, s.mot_code, t.sent_at, t.due_at, t.status = 'OPEN' and s.status not in ('COMPLETED', 'CANCELLED'), p.quote_ref, p.answered_at
  from ops.tender_provider p join ops.tender t on t.id = p.tender_id join public.shipments s on s.id = t.shipment_id join public.modules m on m.id = s.module_id join core.organizations o on o.organization_id = t.tenant_id
  where p.provider_organization_id = public.current_tenant_id() and t.sent_at is not null
  order by p.answered_at is null and t.status = 'OPEN' desc, t.due_at desc limit 200
$$;
comment on function public.fn_my_tenders() is 'The spot quote requests sent to my organization, those that wait for an answer first';
revoke all on function public.fn_my_tenders() from public, anon;
grant execute on function public.fn_my_tenders() to authenticated, service_role;

create function public.fn_my_tender(p_tender uuid) returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('id', t.id, 'no', t.tender_no, 'from', coalesce(o.legal_name_en, o.legal_name_ar), 'module', m.code, 'mot', s.mot_code, 'incoterm', s.incoterm, 'abroad', m.code::text in ('FIN', 'FOU'),
    'sent', t.sent_at, 'due', t.due_at, 'hours', t.response_hours, 'open', t.status = 'OPEN' and s.status not in ('COMPLETED', 'CANCELLED'), 'choice', t.carrier_choice, 'ref', p.quote_ref, 'answered', p.answered_at, 'late', coalesce(p.answered_at > t.due_at, false),
    'route', (select jsonb_agg(jsonb_build_object('point', r.point, 'place', r.place) order by r.n) from (values
        (1, 'OFC', (select concat_ws(', ', coalesce(nullif(l.name_en, ''), l.name_ar), nullif(l.city_name, ''), l.country_code) from core.org_locations l where l.site_id = n.origin_site)),
        (2, 'POL', s.port_of_loading), (3, 'POT', case when m.code::text in ('FIN', 'FOU') then (select l.from_code from ops.leg l where l.shipment_id = s.id and l.seq = 2) end), (4, 'POD', s.port_of_discharge), (5, 'POF', n.filing_place),
        (6, 'DFC', (select concat_ws(', ', coalesce(nullif(l.name_en, ''), l.name_ar), nullif(l.city_name, ''), l.country_code) from core.org_locations l where l.site_id = n.destination_site))) r (n, point, place) where nullif(r.place, '') is not null),
    'goods', coalesce((select jsonb_agg(jsonb_build_object('name', g.description, 'qty', x.quantity, 'uom', g.uom) order by g.order_no, g.line_no) from ops.shipment_line x cross join lateral ops.fn_order_lines(array[coalesce(x.po_line_id, x.so_line_id)]) g where x.shipment_id = s.id), '[]'),
    'cargo', (select jsonb_build_object('kg', c.gross_kg, 'm3', c.volume_m3, 'packages', c.packages, 'containers', c.container_count, 'size', c.container_size) from ops.shipment_cargo c where c.shipment_id = s.id),
    'services', (select jsonb_agg(jsonb_build_object('item', y.item_code, 'freight', y.item_code = any (ops.fn_tender_freight(t.id)), 'name', g.description, 'names', goods_services.names(g.organization_uid, g.item_code, g.name_i18n)) order by lower(g.description), y.item_code)
      from ops.tender_service y join goods_services.goods_services g on g.organization_uid = y.organization_uid and g.item_code = y.item_code where y.tender_id = t.id),
    'types', ops.fn_tender_types(t.id),
    'carriers', case when t.carrier_choice = 'LOGISTICS' then (select jsonb_agg(jsonb_build_object('id', c.carrier_organization_id, 'name', coalesce(x.legal_name_en, x.legal_name_ar)) order by c.place) from ops.tender_carrier c join core.organizations x on x.organization_id = c.carrier_organization_id where c.tender_id = t.id)
      else coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by lower(c.name), c.id) from ops.fn_tender_carriers(t.tenant_id, s.mot_code) c), '[]') end,
    'offers', coalesce((select jsonb_agg(jsonb_build_object('carrier', q.carrier, 'type', q.freight_code, 'lines', q.rate_lines, 'total', q.total_rate, 'currency', q.currency, 'days', q.transit_days, 'free', q.free_days, 'departs', q.departs_on, 'until', q.validity_date) order by q.option_number)
      from public.quotations q where q.tender_id = t.id and q.lsp_id = p.provider_organization_id), '[]'))
  from ops.tender_provider p join ops.tender t on t.id = p.tender_id join public.shipments s on s.id = t.shipment_id join public.modules m on m.id = s.module_id join core.organizations o on o.organization_id = t.tenant_id left join ops.shipment_plan n on n.shipment_id = s.id
  where t.id = p_tender and p.provider_organization_id = public.current_tenant_id() and t.sent_at is not null
$$;
comment on function public.fn_my_tender(uuid) is 'One spot quote request to my organization: the route, the goods, the services to price, the carriers to offer, and my own answer';
revoke all on function public.fn_my_tender(uuid) from public, anon;
grant execute on function public.fn_my_tender(uuid) to authenticated, service_role;

-- a date and a number as a person sends them; null when it is not one
create function ops.fn_day(p text) returns date language plpgsql immutable set search_path to '' as $$
begin
  return case when p ~ '^\d{4}-\d{2}-\d{2}$' then make_date(left(p, 4)::int, substr(p, 6, 2)::int, right(p, 2)::int) end;
exception when others then return null;
end $$;
comment on function ops.fn_day(text) is 'A date written as 2026-12-31; null for anything else';
revoke all on function ops.fn_day(text) from public, anon, authenticated;

-- p: ref, currency, until, and one to three offers: carrier, departs, days, free, prices (item: amount, and for the freight item: {equipment type: amount}). Nothing may be missing.
create function public.fn_tender_quote_submit(p_tender uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_me uuid := public.current_tenant_id(); t ops.tender; s public.shipments; v_abroad boolean; v_ref text := btrim(p ->> 'ref'); v_until date := ops.fn_day(p ->> 'until'); v_offers jsonb := case when jsonb_typeof(p -> 'offers') = 'array' then p -> 'offers' else '[]' end; e record; v_name text; v_freight text[];
begin
  -- one answer at a time
  perform 1 from ops.tender_provider x where x.tender_id = p_tender and x.provider_organization_id = v_me for update;
  if not found then raise exception 'This request was not found'; end if;
  select * into t from ops.tender x where x.id = p_tender and x.sent_at is not null for share;
  if t.id is null then raise exception 'This request was not found'; end if;
  select * into s from public.shipments x where x.id = t.shipment_id;
  if t.status <> 'OPEN' or s.status in ('COMPLETED', 'CANCELLED') then raise exception 'This request is closed' using errcode = 'BKORD'; end if;
  if exists (select 1 from ops.tender_provider x where x.tender_id = p_tender and x.provider_organization_id = v_me and x.answered_at is not null) then raise exception 'Your quote was sent already' using errcode = 'BKORD'; end if;
  v_freight := ops.fn_tender_freight(t.id);
  v_abroad := (select m.code::text from public.modules m where m.id = s.module_id) in ('FIN', 'FOU');
  if coalesce(v_ref, '') = '' then raise exception 'Fill in your quote reference' using errcode = 'BKORD'; end if;
  if length(v_ref) > 60 then raise exception 'A quote reference has at most 60 characters' using errcode = 'BKORD'; end if;
  if exists (select 1 from ops.tender_provider x where x.provider_organization_id = v_me and lower(x.quote_ref) = lower(v_ref)) then raise exception 'You have used this quote reference before: each quote has its own' using errcode = 'BKORD'; end if;
  if not exists (select 1 from md.cur c where c.cur_code = p ->> 'currency') then raise exception 'Choose the currency of the quote' using errcode = 'BKORD'; end if;
  if v_until is null or v_until < current_date then raise exception 'Fill in until when the quote is valid, today or later' using errcode = 'BKORD'; end if;
  if jsonb_array_length(v_offers) not between 1 and 3 or (select count(distinct x ->> 'carrier') from jsonb_array_elements(v_offers) x) <> jsonb_array_length(v_offers) then
    raise exception 'Offer one to three different carriers' using errcode = 'BKORD';
  end if;
  for e in select o.x, o.n from jsonb_array_elements(v_offers) with ordinality o (x, n) loop
    select c.name into v_name from (select q.id, q.name from ops.fn_tender_carriers(t.tenant_id, s.mot_code) q where t.carrier_choice = 'PROVIDER'
      union all select y.carrier_organization_id, coalesce(o.legal_name_en, o.legal_name_ar) from ops.tender_carrier y join core.organizations o on o.organization_id = y.carrier_organization_id where y.tender_id = t.id) c where c.id::text = e.x ->> 'carrier';
    if v_name is null then raise exception 'Choose the carriers from the approved list' using errcode = 'BKORD'; end if;
    if coalesce(ops.fn_day(e.x ->> 'departs') < current_date, true) or coalesce(e.x ->> 'days', '') !~ '^\d{1,3}$' or v_abroad and coalesce(e.x ->> 'free', '') !~ '^\d{1,3}$'
      or exists (select 1 from ops.tender_service y left join ops.tender_type z on z.tender_id = t.id and y.item_code = any (v_freight) where y.tender_id = t.id
        and coalesce(case when z.code is null then e.x -> 'prices' ->> y.item_code else e.x -> 'prices' -> y.item_code ->> z.code end, '') !~ '^\d{1,10}(\.\d{1,2})?$') then
      raise exception 'Fill in every field of every carrier: departure, days and all prices' using errcode = 'BKORD';
    end if;
    if (e.x ->> 'days')::int > 365 or v_abroad and (e.x ->> 'free')::int > 365 then raise exception 'Use at most 365 days' using errcode = 'BKORD'; end if;
    if exists (select 1 from ops.tender_type z, unnest(v_freight) i where z.tender_id = t.id and (e.x -> 'prices' -> i ->> z.code)::numeric = 0) then raise exception 'The freight charge is more than zero' using errcode = 'BKORD'; end if;
    -- one row for each equipment type, with the other services in each; one row when the tender has no freight
    insert into public.quotations (shipment_id, tenant_id, tender_id, lsp_id, lsp_name, lsp_role, mode_of_transport, carrier, carrier_organization_id, freight_code, option_number, quote_ref, transit_days, free_days, departs_on, validity_date, currency, total_rate, rate_lines, status, submitted_at)
      select t.shipment_id, t.tenant_id, t.id, v_me, (select coalesce(o.legal_name_en, o.legal_name_ar) from core.organizations o where o.organization_id = v_me), 'SERVICE PROVIDER', s.mot_code, v_name, (e.x ->> 'carrier')::uuid, z.code, (e.n - 1) * 10 + z.place, v_ref,
        (e.x ->> 'days')::int, case when v_abroad then (e.x ->> 'free')::int end, ops.fn_day(e.x ->> 'departs'), v_until, p ->> 'currency', case when z.basis not in ('M3', 'KG') then sum(z.amount) end,
        jsonb_agg(jsonb_build_object('type', z.name, 'desc', '', 'item', z.item_code, 'amount', z.amount, 'basis', case when z.freight then z.basis end) order by not z.freight, lower(z.name), z.item_code), 'RECEIVED', now()
      from (select f.code, coalesce(f.basis, '') as basis, coalesce(f.place, 1) as place, y.item_code, g.description as name, y.item_code = any (v_freight) as freight,
          (case when y.item_code = any (v_freight) then e.x -> 'prices' -> y.item_code ->> f.code else e.x -> 'prices' ->> y.item_code end)::numeric as amount
        from (select 1) one left join (ops.tender_type w join ops.freight_type f on f.mot_code = w.mot_code and f.code = w.code) on w.tender_id = t.id
          join ops.tender_service y on y.tender_id = t.id join goods_services.goods_services g on g.organization_uid = y.organization_uid and g.item_code = y.item_code) z
      group by z.code, z.basis, z.place having sum(z.amount) > 0;
    if not found then raise exception 'The total of an offer is more than zero' using errcode = 'BKORD'; end if;
  end loop;
  update ops.tender_provider x set quote_ref = v_ref, answered_at = now(), answered_by = auth.uid() where x.tender_id = t.id and x.provider_organization_id = v_me;
  insert into public.workflow_notifications (tenant_id, shipment_id, title, message, user_ids, link_page)
    select t.tenant_id, t.shipment_id, 'A spot quote has arrived', concat_ws(' · ', t.tender_no, coalesce(o.legal_name_en, o.legal_name_ar), v_ref), array[t.sent_by], '/shipments/' || t.shipment_id
    from core.organizations o where o.organization_id = v_me and t.sent_by is not null;
  return public.fn_my_tender(p_tender);
end $$;
comment on function public.fn_tender_quote_submit(uuid, jsonb) is 'A service provider answers a spot quote request, once and complete: its own quote reference, currency, validity, and for one to three carriers the departure, days and a price for every service, for the freight one for each equipment type';
revoke all on function public.fn_tender_quote_submit(uuid, jsonb) from public, anon;
grant execute on function public.fn_tender_quote_submit(uuid, jsonb) to authenticated, service_role;

-- ---------- the e-mail, written by the server of the app ----------
create function public.fn_tender_mails(p_tender uuid) returns table (provider uuid, mail_to text, name text, language text, tender_no text, from_name text, due_at timestamptz)
language sql stable security definer set search_path to '' as $$
  select p.provider_organization_id, a.email, a.name, a.language, t.tender_no, coalesce(o.legal_name_en, o.legal_name_ar), t.due_at
  from ops.tender t join ops.tender_provider p on p.tender_id = t.id join core.organizations o on o.organization_id = t.tenant_id join core.organizations x on x.organization_id = p.provider_organization_id
    cross join lateral (with u as (select u.email::text, u.full_name as name, u.language from public.users u where u.tenant_id = p.provider_organization_id and u.is_active and u.removed_at is null and u.email::text not like '%@portal.bykonsol.com' order by u.created_at limit 5)
      select * from u union all
      -- nobody has a sign-in with an e-mail yet: its main contact person
      (select c.email, c.full_name, null from public.partner_contacts c join public.partner_relationships r on r.id = c.relationship_id
        where r.tenant_id = t.tenant_id and r.partner_org_id = p.provider_organization_id and c.is_active and c.email like '%_@_%.__%' and not exists (select 1 from u) order by c.is_main desc nulls last limit 1)) a
  -- the addresses of the demo belong to nobody
  where t.id = p_tender and t.status = 'OPEN' and t.sent_at is not null and p.answered_at is null and not core.fn_demo_org_ours(x.org_uid::text) and not exists (select 1 from core.demo_account d where d.organization_id = t.tenant_id)
$$;
comment on function public.fn_tender_mails(uuid) is 'Whom the e-mail of a spot quote request goes to, for the server of the app: the users of each service provider that has not answered, else its main contact person';
create function public.fn_tender_mailed(p_tender uuid, p_providers uuid[]) returns void
language sql security definer set search_path to '' as $$ update ops.tender_provider p set mailed_at = now() where p.tender_id = p_tender and p.provider_organization_id = any (p_providers) $$;
comment on function public.fn_tender_mailed(uuid, uuid[]) is 'The server of the app has sent the e-mail of a spot quote request to these service providers';
revoke all on function public.fn_tender_mails(uuid), public.fn_tender_mailed(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.fn_tender_mails(uuid), public.fn_tender_mailed(uuid, uuid[]) to service_role;

select public.fn_app_change_note('Shipments', 'THE TENDER goes to the service providers: the Logistics team names up to three preferred carriers, or lets each service provider select up to three, always among the carriers (2PL) it approved for the mode of transport in the window of the organization (part APPROVED CARRIER). It chooses the equipment types the freight is asked for (such as 20GP and 40HC, or steps of weight for air freight) and 8, 24 or 48 hours to respond and sends the request. The service provider sees it in My Portal, gets an e-mail with a link, and answers once with its own quote reference and every field filled in. The quotes stand on the shipment under TENDER NUMBERS and in the rate comparison.');
