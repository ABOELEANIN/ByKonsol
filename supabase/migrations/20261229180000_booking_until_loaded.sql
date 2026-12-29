-- The rest of STEP 4 (owner, 29 December 2026; docs/adr/0062): the ACID number before a booking is requested, the bills the service provider has to make, its confirmation
-- number and loading dates, the steps until the goods are on board, and the drafts of the bills, sent and approved. With several shippers or consignees: for each of them.
set local lock_timeout = '5s';

alter table ops.booking add column confirmation_no text check (length(confirmation_no) between 1 and 60);
comment on column ops.booking.confirmation_no is 'The booking confirmation number of the service provider';

create table ops.booking_bill (
  id uuid primary key default gen_random_uuid(),
  shipment_id uuid not null references public.shipments (id) on delete cascade,
  tenant_id uuid not null references core.organizations (organization_id),
  organization_id uuid references core.organizations (organization_id),
  level text not null check (level in ('MASTER', 'HOUSE')),
  type text not null check (type in ('ORIGINAL', 'SEAWAY', 'EXPRESS', 'TELEX', 'PAPER', 'EAWB')),
  originals smallint not null check (originals between 0 and 9),
  copies smallint not null check (copies between 0 and 20),
  draft_path text, draft_name text check (length(draft_name) <= 300), draft_at timestamptz, draft_by uuid references public.users (id) on delete set null, draft_no smallint not null default 0,
  approved boolean, decided_at timestamptz, decided_by uuid references public.users (id) on delete set null, note text check (length(note) <= 2000),
  constraint booking_bill_party unique nulls not distinct (shipment_id, organization_id),
  constraint booking_bill_originals check (type <> 'ORIGINAL' or originals > 0),
  constraint booking_bill_draft check ((draft_path is null) = (draft_at is null) and (approved is null or draft_path is not null) and (approved is null) = (decided_at is null))
);
comment on table ops.booking_bill is '[Bills of a booking|Shipments|shipment_id|level,type,originals,copies,approved] The bill of lading or air waybill a booking asks for: one for the whole shipment, or one for each shipper or consignee, with its latest draft';
comment on column ops.booking_bill.organization_id is 'The shipper or consignee this bill is for; empty: one bill for the whole shipment';
comment on column ops.booking_bill.approved is 'What the Logistics team said of the latest draft; empty: it waits';
create table ops.booking_loading (
  shipment_id uuid not null references public.shipments (id) on delete cascade,
  organization_id uuid not null references core.organizations (organization_id),
  tenant_id uuid not null references core.organizations (organization_id),
  loading_on date not null,
  primary key (shipment_id, organization_id)
);
comment on table ops.booking_loading is '[Loading dates|Shipments|shipment_id|organization_id,loading_on] The day the goods of each shipper or consignee are expected to be loaded, when a shipment has several of them; the last one is the SHIPPER_LOADED of ops.milestone';
create index ix_booking_bill_tenant on ops.booking_bill (tenant_id);
create index ix_booking_bill_organization on ops.booking_bill (organization_id);
create index ix_booking_bill_draft_by on ops.booking_bill (draft_by);
create index ix_booking_bill_decided_by on ops.booking_bill (decided_by);
create index ix_booking_bill_draft on ops.booking_bill (draft_path) where draft_path is not null;
create index ix_booking_loading_organization on ops.booking_loading (organization_id);
create index ix_booking_loading_tenant on ops.booking_loading (tenant_id);

do $do$ declare v text; begin
  foreach v in array array['booking_bill', 'booking_loading'] loop
    execute format('alter table ops.%I enable row level security', v);
    execute format('create policy "tenant_read" on ops.%I for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), ''{}'')))', v);
    execute format('create policy "work: read" on ops.%I as restrictive for select to authenticated using ((select public.fn_has_work()))', v);
    execute format('revoke all on ops.%I from public, anon, authenticated', v);
    execute format('grant select on ops.%I to authenticated', v);
    execute format('create trigger zz_audit after insert or update or delete on ops.%I for each row execute function audit.fn_log()', v);
  end loop;
end $do$;

-- ---------- the ACID number ----------
-- A shipment needs its number also where the customs module is off, so THE JOURNEY may keep it in cst.acid
create or replace function cst.trg_require_cst() returns trigger language plpgsql set search_path to '' as $$
begin
  if not public.fn_module_on(new.tenant_id, 'CST') and not public.is_platform_admin() and not (tg_table_name = 'acid' and coalesce(current_setting('ops.acid_of_booking', true), '') = new.shipment_id::text) then
    raise exception 'Customs is switched off for this organization. The Logistics Manager can switch it on in Settings.';
  end if;
  return new;
end $$;
create or replace function ops.fn_customs_ref(p_shipment uuid, p_type text) returns text language sql stable set search_path to '' as $$
  select coalesce(
    (select string_agg(distinct x.no, ', ' order by x.no) from (
      select case p_type when 'UCR' then d.ucr_no when 'ACID' then (select a.acid_no from cst.acid a where a.id = d.acid_id) end as no
      from cst.declaration d where d.shipment_id = p_shipment and d.status <> 'CANCELLED') x),
    (select string_agg(a.acid_no, ', ' order by a.acid_no) from cst.acid a where p_type = 'ACID' and a.shipment_id = p_shipment and a.status not in ('REJECTED', 'CANCELLED', 'EXPIRED')),
    (select r.ref_value from ops.shipment_reference r where r.shipment_id = p_shipment and r.ref_type = p_type))
$$;

-- The shippers of goods that come in, the consignees of goods that go out: of the shipping requests on the shipment, else of the shipment
create function ops.fn_booking_parties(p_shipment uuid) returns table (id uuid, name text, org text) language sql stable security definer set search_path to '' as $$
  with x as (select r.counterparty_id as id from public.shipments r where r.loaded_on = p_shipment and r.counterparty_id is not null
    union select s.counterparty_id from public.shipments s where s.id = p_shipment and s.counterparty_id is not null)
  select o.organization_id, coalesce(o.legal_name_en, o.legal_name_ar), o.org_uid::text from x join core.organizations o on o.organization_id = x.id order by 2, 1
$$;

-- Only goods that come into Egypt from abroad have an ACID number, one for each shipper
create function ops.fn_booking_acids(p_shipment uuid) returns jsonb language sql stable security definer set search_path to '' as $$
  with s as (select x.id from public.shipments x join public.modules m on m.id = x.module_id join core.organizations t on t.organization_id = x.tenant_id where x.id = p_shipment and m.code::text = 'FIN' and coalesce(left(x.port_of_discharge, 2), t.country_code::text) = 'EG'),
    p as (select y.id, y.name, y.org, count(*) over () as n from s cross join lateral (select * from ops.fn_booking_parties(s.id) union all select null, null, null where not exists (select 1 from ops.fn_booking_parties(s.id))) y)
  select jsonb_agg(jsonb_build_object('party', p.id, 'name', p.name, 'no', coalesce(
    (select a.acid_no from cst.acid a where a.shipment_id = p_shipment and a.status not in ('REJECTED', 'CANCELLED', 'EXPIRED') and (a.exporter_org_uid = p.org or p.n = 1) order by a.exporter_org_uid = p.org desc nulls last, a.created_at desc limit 1),
    (select r.ref_value from ops.shipment_reference r where p.n = 1 and r.shipment_id = p_shipment and r.ref_type = 'ACID' and r.ref_value ~ '^[0-9]{19}$'))) order by p.name) from p
$$;

-- ---------- what a booking asks for, and what its answer has ----------
create or replace function ops.fn_booking_fields(p_shipment uuid) returns jsonb language sql stable security definer set search_path to '' as $$
  select case
      when x.home and x.mode = 'EXPRESS' then '{"show": ["carrier", "etd", "eta"], "need": ["carrier", "etd", "eta"]}'
      when x.home then '{"show": ["carrier", "vessel", "etd", "eta"], "need": ["vessel", "etd", "eta"]}'
      when x.mode in ('AIR', 'EXPRESS') then '{"show": ["carrier", "voyage", "docs", "gate", "etd", "eta"], "need": ["carrier", "voyage", "docs", "gate", "etd", "eta"]}'
      when x.mode in ('ROAD', 'RAIL') then '{"show": ["carrier", "vessel", "docs", "gate", "etd", "eta"], "need": ["vessel", "etd", "eta"]}'
      else '{"show": ["carrier", "vessel", "voyage", "docs", "gate", "etd", "eta"], "need": ["vessel", "voyage", "docs", "gate", "etd", "eta"]}' end::jsonb
    -- only the service provider knows these; at home they are not needed
    || jsonb_build_object('mode', coalesce(x.mode, 'SEA'), 'home', x.home, 'answer', '["confirmation", "loading"]'::jsonb, 'answer_need', case when x.home then '[]' else '["confirmation", "loading"]' end::jsonb,
      'bill', case when x.home then null when coalesce(x.mode, 'SEA') = 'SEA' then 'BL' when x.mode = 'AIR' then 'AWB' end)
  from (select m.code::text in ('LIN', 'LOU') as home, ops.fn_mot(l.mode) as mode from public.shipments s join public.modules m on m.id = s.module_id left join ops.leg l on l.shipment_id = s.id and l.seq = 1 where s.id = p_shipment) x
$$;
create or replace function ops.fn_booking_details(p_shipment uuid) returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('carrier', l.carrier_name, 'vessel', l.vessel_or_flight, 'voyage', l.voyage, 'docs', t.docs, 'gate', t.gate, 'etd', t.etd, 'eta', t.eta, 'atd', t.atd, 'ata', t.ata, 'loading', t.loading, 'confirmation', (select b.confirmation_no from ops.booking b where b.shipment_id = p_shipment))
  from (select max(x.planned_at) filter (where x.event_code = 'DCO') as docs, max(x.planned_at) filter (where x.event_code = 'GCO') as gate, max(x.planned_at) filter (where x.event_code = 'SHIPPER_LOADED') as loading,
      max(x.planned_at) filter (where x.event_code = 'DEPARTURE') as etd, max(x.planned_at) filter (where x.event_code = 'ARRIVAL') as eta, max(x.actual_at) filter (where x.event_code = 'DEPARTURE') as atd, max(x.actual_at) filter (where x.event_code = 'ARRIVAL') as ata
    from ops.milestone x where x.shipment_id = p_shipment) t left join ops.leg l on l.shipment_id = p_shipment and l.seq = 1
$$;

-- The steps until the goods are on board, by how they travel; each is an event of ops.milestone
create function ops.fn_booking_steps(p_shipment uuid) returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_agg(jsonb_build_object('code', c.code, 'on', m.actual_at) order by c.n)
  from (select f ->> 'mode' as mode, (f ->> 'home')::boolean as home, coalesce(l.load_type, s.mot_code) as load from public.shipments s left join ops.leg l on l.shipment_id = s.id and l.seq = 1 cross join lateral ops.fn_booking_fields(s.id) f where s.id = p_shipment) x
    cross join lateral unnest(case when x.home then '{SHIPPER_LOADED}' when x.mode = 'SEA' and x.load is distinct from 'LCL' then '{EMPTY_PICKED_UP,SHIPPER_LOADED,PORT_IN,EXPORT_CLEARED,ON_BOARD}' when x.mode in ('SEA', 'AIR') then '{SHIPPER_LOADED,WAREHOUSE_IN,EXPORT_CLEARED,ON_BOARD}'
      when x.mode = 'EXPRESS' then '{SHIPPER_LOADED,ON_BOARD}' else '{SHIPPER_LOADED,EXPORT_CLEARED}' end::text[]) with ordinality c (code, n)
    left join ops.milestone m on m.shipment_id = p_shipment and m.event_code = c.code
$$;

-- What both sides see beside the details: the parties, the ACID numbers, the bills and the steps. STEP 4 is finished when every step is done and every draft is approved.
create function ops.fn_booking_papers(p_shipment uuid) returns jsonb language sql stable security definer set search_path to '' as $$
  with f as (select ops.fn_booking_fields(p_shipment) as f), st as (select coalesce(ops.fn_booking_steps(p_shipment), '[]') as list),
    b as (select x.*, o.legal_name_en, o.legal_name_ar from ops.booking_bill x left join core.organizations o on o.organization_id = x.organization_id where x.shipment_id = p_shipment)
  select jsonb_build_object('folder', public.current_tenant_id(), 'side', (select case when m.code::text in ('FIN', 'LIN') then 'SHIPPER' else 'CONSIGNEE' end from public.shipments s join public.modules m on m.id = s.module_id where s.id = p_shipment),
    'parties', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'loading', l.loading_on)) from ops.fn_booking_parties(p_shipment) p left join ops.booking_loading l on l.shipment_id = p_shipment and l.organization_id = p.id), '[]'),
    'acids', ops.fn_booking_acids(p_shipment), 'steps', st.list,
    'bills', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'party', b.organization_id, 'name', coalesce(b.legal_name_en, b.legal_name_ar), 'level', b.level, 'type', b.type, 'originals', b.originals, 'copies', b.copies,
      'draft', case when b.draft_path is not null then jsonb_build_object('path', b.draft_path, 'file', b.draft_name, 'at', b.draft_at, 'no', b.draft_no) end, 'approved', b.approved, 'decided', b.decided_at, 'note', b.note) order by coalesce(b.legal_name_en, b.legal_name_ar), b.id) from b), '[]'),
    -- what a bill of lading was before STEP 4 asked for it
    'bill_before', (select jsonb_build_object('type', s.bl_type, 'originals', s.bl_originals) from public.shipments s where s.id = p_shipment and s.bl_type is not null),
    'finished', exists (select 1 from ops.booking x where x.shipment_id = p_shipment and x.answered_at is not null) and not exists (select 1 from jsonb_array_elements(st.list) e where e ->> 'on' is null)
      and (f.f ->> 'bill' is null or exists (select 1 from b) and not exists (select 1 from b where b.approved is not true)))
  from f, st
$$;

-- The bills that are asked for: one for the whole shipment, or one for each shipper or consignee. A bill that stays the same keeps its draft.
create function ops.fn_booking_bills_write(p_shipment uuid, p jsonb) returns void language plpgsql security definer set search_path to '' as $$
declare v_kind text := ops.fn_booking_fields(p_shipment) ->> 'bill'; v_tenant uuid := (select s.tenant_id from public.shipments s where s.id = p_shipment); v_all uuid[] := array(select x.id from ops.fn_booking_parties(p_shipment) x); v_ids uuid[]; e record;
begin
  if v_kind is null then return; end if;
  if jsonb_typeof(p) is distinct from 'array' or jsonb_array_length(p) = 0 then raise exception 'Fill in the bill the service provider has to make' using errcode = 'BKORD'; end if;
  v_ids := array(select nullif(x ->> 'party', '')::uuid from jsonb_array_elements(p) x);
  if not (v_ids = array[null::uuid]) and not (cardinality(v_ids) = cardinality(v_all) and v_ids @> v_all) then raise exception 'Fill in one bill for the shipment, or one for each shipper or consignee' using errcode = 'BKORD'; end if;
  delete from ops.booking_bill b where b.shipment_id = p_shipment and not exists (select 1 from unnest(v_ids) i (id) where i.id is not distinct from b.organization_id);
  for e in select nullif(x ->> 'party', '')::uuid as party, upper(x ->> 'level') as level, upper(x ->> 'type') as type, x ->> 'originals' as originals, x ->> 'copies' as copies from jsonb_array_elements(p) x loop
    if e.level is null or e.level not in ('MASTER', 'HOUSE') then raise exception 'Choose a master or a house bill' using errcode = 'BKORD'; end if;
    if e.type is null or e.type <> all (case v_kind when 'BL' then array['ORIGINAL', 'SEAWAY', 'EXPRESS', 'TELEX'] else array['PAPER', 'EAWB'] end) then raise exception 'Choose the type of the bill from the list' using errcode = 'BKORD'; end if;
    if coalesce(e.originals, '') !~ '^[0-9]$' then raise exception 'The number of originals is 0 to 9' using errcode = 'BKORD'; end if;
    if e.type = 'ORIGINAL' and e.originals = '0' then raise exception 'An original bill of lading needs at least one original' using errcode = 'BKORD'; end if;
    if coalesce(e.copies, '') !~ '^(1?[0-9]|20)$' then raise exception 'The number of copies is 0 to 20' using errcode = 'BKORD'; end if;
    insert into ops.booking_bill as b (shipment_id, tenant_id, organization_id, level, type, originals, copies) values (p_shipment, v_tenant, e.party, e.level, e.type, e.originals::smallint, e.copies::smallint)
      on conflict (shipment_id, organization_id) do update set level = excluded.level, type = excluded.type, originals = excluded.originals, copies = excluded.copies, draft_path = null, draft_name = null, draft_at = null, draft_by = null, approved = null, decided_at = null, decided_by = null, note = null
        where (b.level, b.type, b.originals, b.copies) is distinct from (excluded.level, excluded.type, excluded.originals, excluded.copies);
  end loop;
end $$;

-- What only the answer has: the confirmation number, and the loading date or one for each shipper or consignee ("loadings": {organization: day})
create function ops.fn_booking_answer_write(p_shipment uuid, p jsonb, p_must boolean, p_source text) returns void language plpgsql security definer set search_path to '' as $$
declare v_tenant uuid := (select s.tenant_id from public.shipments s where s.id = p_shipment); v_need boolean := p_must and jsonb_array_length(ops.fn_booking_fields(p_shipment) -> 'answer_need') > 0; d jsonb := ops.fn_booking_details(p_shipment); v_no text; v_day timestamptz; v_parties uuid[] := array(select x.id from ops.fn_booking_parties(p_shipment) x); v_last date;
begin
  v_no := case when p ? 'confirmation' then nullif(left(btrim(p ->> 'confirmation'), 60), '') else d ->> 'confirmation' end;
  if v_need and v_no is null then raise exception 'Enter the booking confirmation number' using errcode = 'BKORD'; end if;
  update ops.booking b set confirmation_no = v_no where b.shipment_id = p_shipment and b.confirmation_no is distinct from v_no;
  if exists (select 1 from jsonb_each_text(coalesce(nullif(p -> 'loadings', 'null'), '{}') || jsonb_build_object('', p -> 'loading')) x where nullif(x.value, '') is not null and ops.to_ts(x.value) is null) then raise exception 'Enter the date and the time' using errcode = 'BKORD'; end if;
  if cardinality(v_parties) > 1 then
    if p ? 'loadings' then
      delete from ops.booking_loading l where l.shipment_id = p_shipment and nullif(p -> 'loadings' ->> l.organization_id::text, '') is null;
      insert into ops.booking_loading as l (shipment_id, organization_id, tenant_id, loading_on) select p_shipment, i.id, v_tenant, (ops.fn_booking_day(p -> 'loadings' ->> i.id::text) at time zone 'UTC')::date from unnest(v_parties) i (id) where nullif(p -> 'loadings' ->> i.id::text, '') is not null
        on conflict (shipment_id, organization_id) do update set loading_on = excluded.loading_on where l.loading_on is distinct from excluded.loading_on;
    end if;
    if v_need and exists (select 1 from unnest(v_parties) i (id) where not exists (select 1 from ops.booking_loading l where l.shipment_id = p_shipment and l.organization_id = i.id)) then raise exception 'Enter the expected loading date of each shipper or consignee' using errcode = 'BKORD'; end if;
    v_last := (select max(l.loading_on) from ops.booking_loading l where l.shipment_id = p_shipment);
    v_day := v_last::timestamp at time zone 'UTC';
  else
    v_day := case when p ? 'loading' then ops.fn_booking_day(nullif(p ->> 'loading', '')) else (d ->> 'loading')::timestamptz end;
    if v_need and v_day is null then raise exception 'Enter the expected loading date' using errcode = 'BKORD'; end if;
  end if;
  if v_day > ops.fn_booking_day(d ->> 'etd') then raise exception 'The loading date cannot be after the departure' using errcode = 'BKORD'; end if;
  if v_day is distinct from (d ->> 'loading')::timestamptz then
    insert into ops.milestone as x (shipment_id, tenant_id, event_code, planned_at, source) values (p_shipment, v_tenant, 'SHIPPER_LOADED', v_day, p_source) on conflict (shipment_id, event_code) do update set planned_at = excluded.planned_at, source = excluded.source, updated_at = now();
  end if;
end $$;

-- ---------- THE JOURNEY for the Logistics team ----------
create or replace function public.fn_shipment_booking(p_shipment uuid) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare s public.shipments; v_mode text;
begin
  select * into s from public.shipments x where x.id = p_shipment;
  if s.id is null or s.is_request or not (public.is_platform_admin() or s.tenant_id = public.current_tenant_id() or s.tenant_id = any (coalesce(public.fn_director_companies(), '{}'))) or public.fn_shipment_module_off(p_shipment) or not public.fn_has_work() then return null; end if;
  if ops.fn_flow_modes((select m.code::text from public.modules m where m.id = s.module_id)) is null then return null; end if;
  v_mode := (select l.mode from ops.leg l where l.shipment_id = s.id and l.seq = 1);
  return jsonb_build_object('mode', v_mode, 'load', (select l.load_type from ops.leg l where l.shipment_id = s.id and l.seq = 1), 'mot', s.mot_code, 'category', ops.fn_mode_category(s.mot_code), 'route', ops.fn_booking_route(s.id), 'fields', ops.fn_booking_fields(s.id), 'now', ops.fn_booking_details(s.id),
    'may', public.fn_can_plan_shipments() and (public.is_platform_admin() or s.tenant_id = public.current_tenant_id()) and s.status <> 'CANCELLED', 'open', s.status not in ('COMPLETED', 'CANCELLED') and not ops.fn_shipment_left(s.id), 'running', s.status not in ('COMPLETED', 'CANCELLED'),
    'provider', coalesce((select b.provider_name from ops.booking b where b.shipment_id = s.id), (ops.fn_booking_provider(s.id)).name), 'booking', ops.fn_booking_said(s.id)) || ops.fn_booking_papers(s.id);
end $$;

-- The ACID numbers, {"organization or empty": "19 digits"}; an empty box changes nothing
create function public.fn_booking_acid_save(p_shipment uuid, p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare s public.shipments := ops.fn_booking_mine(p_shipment); v jsonb := ops.fn_booking_acids(p_shipment); e record; v_no text; v_org text; v_row cst.acid;
begin
  if v is null then raise exception 'This shipment has no ACID number' using errcode = 'BKORD'; end if;
  perform set_config('ops.acid_of_booking', s.id::text, true);
  for e in select x ->> 'party' as party, x ->> 'no' as no from jsonb_array_elements(v) x loop
    v_no := regexp_replace(coalesce(p ->> coalesce(e.party, ''), ''), '\s', '', 'g');
    continue when v_no = '' or v_no is not distinct from e.no and exists (select 1 from cst.acid a where a.tenant_id = s.tenant_id and a.acid_no = v_no and a.shipment_id = s.id);
    if v_no !~ '^[0-9]{19}$' then raise exception 'The ACID number has 19 digits' using errcode = 'BKORD'; end if;
    v_org := (select o.org_uid::text from core.organizations o where o.organization_id = e.party::uuid);
    select * into v_row from cst.acid a where a.tenant_id = s.tenant_id and a.acid_no = v_no for update;
    if v_row.id is not null and (v_row.shipment_id is distinct from s.id and v_row.shipment_id is not null or v_row.exporter_org_uid is distinct from v_org and v_row.exporter_org_uid is not null) then raise exception 'This ACID number belongs to another shipment or shipper' using errcode = 'BKORD'; end if;
    if v_row.id is not null then
      update cst.acid a set shipment_id = s.id, exporter_org_uid = v_org, status = case when a.status in ('USED', 'APPROVED') then a.status else 'APPROVED' end where a.id = v_row.id;
    elsif exists (select 1 from cst.acid a where a.shipment_id = s.id and a.acid_no = e.no) then update cst.acid a set acid_no = v_no, exporter_org_uid = v_org where a.shipment_id = s.id and a.acid_no = e.no; -- a number that was typed wrong
    else insert into cst.acid (tenant_id, shipment_id, acid_no, exporter_org_uid, status) values (s.tenant_id, s.id, v_no, v_org, 'APPROVED'); end if;
  end loop;
  perform set_config('ops.acid_of_booking', '', true);
  return public.fn_shipment_booking(s.id);
end $$;

create or replace function public.fn_shipment_booking_save(p_shipment uuid, p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare s public.shipments := ops.fn_booking_mine(p_shipment); d jsonb; v_atd timestamptz; v_ata timestamptz;
begin
  perform ops.fn_booking_write(s.id, p, 'MANUAL');
  if exists (select 1 from ops.booking b where b.shipment_id = s.id) then
    if p ? 'bills' then perform ops.fn_booking_bills_write(s.id, p -> 'bills'); end if;
    perform ops.fn_booking_answer_write(s.id, p, false, 'MANUAL');
  end if;
  d := ops.fn_booking_details(s.id);
  v_atd := case when p ? 'atd' then ops.fn_booking_day(nullif(p ->> 'atd', '')) else (d ->> 'atd')::timestamptz end; v_ata := case when p ? 'ata' then ops.fn_booking_day(nullif(p ->> 'ata', '')) else (d ->> 'ata')::timestamptz end;
  if v_atd > now() + interval '14 hours' or v_ata > now() + interval '14 hours' then raise exception 'An actual date cannot be in the future'; end if;
  if v_ata is not null and v_atd is null and d ->> 'etd' is null then raise exception 'Enter the departure before the arrival'; end if;
  if v_ata < ops.fn_booking_day(coalesce(v_atd::text, d ->> 'etd')) then raise exception 'The arrival cannot be before the departure'; end if;
  insert into ops.milestone as x (shipment_id, tenant_id, event_code, actual_at, source) values (s.id, s.tenant_id, 'DEPARTURE', v_atd, 'MANUAL'), (s.id, s.tenant_id, 'ARRIVAL', v_ata, 'MANUAL')
    on conflict (shipment_id, event_code) do update set actual_at = excluded.actual_at, source = excluded.source, updated_at = now() where x.actual_at is distinct from excluded.actual_at;
  return public.fn_shipment_booking(s.id);
end $$;

create or replace function public.fn_booking_send(p_shipment uuid, p_blank boolean, p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare s public.shipments := ops.fn_booking_mine(p_shipment); v record; v_asked jsonb; f jsonb := ops.fn_booking_fields(p_shipment);
begin
  if s.status = 'COMPLETED' or ops.fn_shipment_left(s.id) then raise exception 'The goods left already, a booking is not needed any more' using errcode = 'BKORD'; end if;
  select * into v from ops.fn_booking_provider(s.id);
  if v.name is null then raise exception 'This shipment has no service provider yet' using errcode = 'BKORD'; end if;
  if exists (select 1 from jsonb_array_elements(ops.fn_booking_acids(s.id)) a where a ->> 'no' is null) then raise exception 'Fill in the ACID number before the booking is requested' using errcode = 'BKORD'; end if;
  if p_blank then
    -- the carrier may be the one of the agreed rate, it stays
    perform ops.fn_booking_write(s.id, (select jsonb_object_agg(k, null) from jsonb_array_elements_text(f -> 'show') k where k <> 'carrier'), 'MANUAL');
  else
    perform ops.fn_booking_write(s.id, p, 'MANUAL');
    v_asked := (select jsonb_object_agg(d.key, d.value) from jsonb_each(ops.fn_booking_details(s.id)) d where f -> 'show' ? d.key);
    if ops.fn_booking_lacks(s.id, v_asked) then raise exception 'Fill in every detail of the booking, or send it blank' using errcode = 'BKORD'; end if;
  end if;
  perform ops.fn_booking_bills_write(s.id, p -> 'bills');
  insert into ops.booking (shipment_id, tenant_id, provider_organization_id, provider_name, asked, note, sent_by) values (s.id, s.tenant_id, v.id, v.name, v_asked, nullif(btrim(p ->> 'note'), ''), auth.uid())
    on conflict (shipment_id) do update set provider_organization_id = excluded.provider_organization_id, provider_name = excluded.provider_name, asked = excluded.asked, note = excluded.note, sent_at = now(), sent_by = excluded.sent_by,
      mailed_at = null, answered_at = null, answered_by = null, answered_for = null, remark = null, confirmation_no = null;
  -- a new request has a new answer
  delete from ops.booking_loading l where l.shipment_id = s.id;
  update ops.milestone x set planned_at = null, updated_at = now() where x.shipment_id = s.id and x.event_code = 'SHIPPER_LOADED' and x.planned_at is not null;
  insert into public.workflow_notifications (tenant_id, title, message, user_ids, link_page)
    select v.id, 'A booking is requested from you', concat_ws(' · ', s.reference, (select coalesce(o.legal_name_en, o.legal_name_ar) from core.organizations o where o.organization_id = s.tenant_id)), u.ids, '/portal/bookings/' || s.id
    -- a message to nobody would be read by everyone
    from (select array_agg(x.id) as ids from public.users x where x.tenant_id = v.id and x.is_active and x.removed_at is null) u where u.ids is not null;
  return public.fn_shipment_booking(s.id);
end $$;

-- ---------- both sides ----------
-- Who works on a booking: its service provider, or the Logistics team that enters what came by phone or e-mail
create function ops.fn_booking_side(p_shipment uuid, out b ops.booking, out by_provider boolean) language plpgsql security definer set search_path to '' as $$
declare v_me uuid := public.current_tenant_id();
begin
  select * into b from ops.booking x where x.shipment_id = p_shipment for update;
  by_provider := coalesce(b.provider_organization_id = v_me, false);
  if b.shipment_id is null or not by_provider and b.tenant_id is distinct from v_me and not public.is_platform_admin() then raise exception 'This request was not found'; end if;
  if not by_provider then perform ops.fn_booking_mine(p_shipment); end if;
  if exists (select 1 from public.shipments s where s.id = p_shipment and s.status in ('COMPLETED', 'CANCELLED')) then raise exception 'This request is closed' using errcode = 'BKORD'; end if;
end $$;

create or replace function public.fn_booking_answer(p_shipment uuid, p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare x record; b ops.booking; v_source text; v_ref text := (select s.reference from public.shipments s where s.id = p_shipment);
begin
  select * into x from ops.fn_booking_side(p_shipment); b := x.b;
  if ops.fn_shipment_left(p_shipment) then raise exception 'This request is closed' using errcode = 'BKORD'; end if;
  if ops.fn_booking_lacks(p_shipment, ops.fn_booking_details(p_shipment) || coalesce(p, '{}')) then raise exception 'Fill in every detail of the booking' using errcode = 'BKORD'; end if;
  v_source := case when x.by_provider then 'PORTAL' else 'MANUAL' end;
  perform ops.fn_booking_write(p_shipment, p, v_source);
  perform ops.fn_booking_answer_write(p_shipment, coalesce(p, '{}'), true, v_source);
  update ops.booking y set answered_at = now(), answered_by = auth.uid(), answered_for = public.current_tenant_id(), remark = nullif(btrim(p ->> 'remark'), '') where y.shipment_id = p_shipment;
  if x.by_provider then perform cst.fn_tell(b.tenant_id, array[b.sent_by], 'The service provider answered the booking', concat_ws(' · ', v_ref, b.provider_name), '/shipments/' || p_shipment); end if;
  return case when x.by_provider then public.fn_my_booking(p_shipment) else public.fn_shipment_booking(p_shipment) end;
end $$;

-- One step is done on a day, or not done yet (no day)
create function public.fn_booking_step(p_shipment uuid, p_code text, p_on date) returns jsonb language plpgsql security definer set search_path to '' as $$
declare x record; b ops.booking; v jsonb; v_n int; v_day timestamptz := p_on::timestamp at time zone 'UTC';
begin
  select * into x from ops.fn_booking_side(p_shipment); b := x.b;
  if b.answered_at is null then raise exception 'Confirm the booking first' using errcode = 'BKORD'; end if;
  v := ops.fn_booking_steps(p_shipment);
  v_n := (select e.n from jsonb_array_elements(v) with ordinality e (v, n) where e.v ->> 'code' = p_code);
  if v_n is null then raise exception 'This step does not belong to the shipment' using errcode = 'BKORD'; end if;
  if v_day > now() + interval '14 hours' then raise exception 'An actual date cannot be in the future'; end if;
  if exists (select 1 from jsonb_array_elements(v) with ordinality e (v, n) where e.n < v_n and (e.v ->> 'on')::timestamptz > v_day or e.n > v_n and (e.v ->> 'on')::timestamptz < v_day) then raise exception 'The steps follow each other: check the dates before and after' using errcode = 'BKORD'; end if;
  if (v -> (v_n - 1) ->> 'on')::timestamptz is distinct from v_day then
    insert into ops.milestone as m (shipment_id, tenant_id, event_code, actual_at, source) values (p_shipment, b.tenant_id, p_code, v_day, case when x.by_provider then 'PORTAL' else 'MANUAL' end)
      on conflict (shipment_id, event_code) do update set actual_at = excluded.actual_at, source = excluded.source, updated_at = now();
    if x.by_provider and p_on is not null then perform cst.fn_tell(b.tenant_id, array[b.sent_by], 'The service provider updated the shipment', concat_ws(' · ', (select s.reference from public.shipments s where s.id = p_shipment), b.provider_name), '/shipments/' || p_shipment); end if;
  end if;
  return case when x.by_provider then public.fn_my_booking(p_shipment) else public.fn_shipment_booking(p_shipment) end;
end $$;

-- The draft of a bill: a file that was put in the folder of who sends it
create function public.fn_booking_draft(p_bill uuid, p_path text, p_name text) returns jsonb language plpgsql security definer set search_path to '' as $$
declare k ops.booking_bill; x record; b ops.booking;
begin
  select * into k from ops.booking_bill y where y.id = p_bill;
  if k.id is null then raise exception 'This request was not found'; end if;
  select * into x from ops.fn_booking_side(k.shipment_id); b := x.b;
  select * into k from ops.booking_bill y where y.id = p_bill for update;
  if b.answered_at is null then raise exception 'Confirm the booking first' using errcode = 'BKORD'; end if;
  if k.approved then raise exception 'This draft is approved already' using errcode = 'BKORD'; end if;
  if coalesce(p_path, '') not like public.current_tenant_id()::text || '/bookings/' || k.id::text || '/%' or nullif(btrim(p_name), '') is null then raise exception 'Choose the file of the draft' using errcode = 'BKORD'; end if;
  update ops.booking_bill y set draft_path = p_path, draft_name = left(p_name, 300), draft_at = now(), draft_by = auth.uid(), draft_no = y.draft_no + 1, approved = null, decided_at = null, decided_by = null, note = null where y.id = k.id;
  if x.by_provider then perform cst.fn_tell(b.tenant_id, array[b.sent_by], 'A draft waits for your confirmation', concat_ws(' · ', (select s.reference from public.shipments s where s.id = k.shipment_id), b.provider_name), '/shipments/' || k.shipment_id); end if;
  return case when x.by_provider then public.fn_my_booking(k.shipment_id) else public.fn_shipment_booking(k.shipment_id) end;
end $$;

create function public.fn_booking_draft_decide(p_bill uuid, p_ok boolean, p_note text) returns jsonb language plpgsql security definer set search_path to '' as $$
declare k ops.booking_bill; s public.shipments; v_provider uuid; v_note text := nullif(btrim(left(p_note, 2000)), '');
begin
  select * into k from ops.booking_bill y where y.id = p_bill;
  if k.id is null then raise exception 'Shipment not found'; end if;
  s := ops.fn_booking_mine(k.shipment_id);
  select * into k from ops.booking_bill y where y.id = p_bill for update;
  if k.draft_path is null or k.approved is not null then raise exception 'No draft waits here' using errcode = 'BKORD'; end if;
  if not coalesce(p_ok, false) and v_note is null then raise exception 'Say what has to be corrected' using errcode = 'BKORD'; end if;
  update ops.booking_bill y set approved = coalesce(p_ok, false), decided_at = now(), decided_by = auth.uid(), note = v_note where y.id = k.id;
  v_provider := (select b.provider_organization_id from ops.booking b where b.shipment_id = s.id);
  insert into public.workflow_notifications (tenant_id, title, message, user_ids, link_page)
    select v_provider, case when p_ok then 'Your draft is approved' else 'Your draft has to be corrected' end, concat_ws(' · ', s.reference, v_note), u.ids, '/portal/bookings/' || s.id
    from (select array_agg(x.id) as ids from public.users x where x.tenant_id = v_provider and x.is_active and x.removed_at is null) u where u.ids is not null;
  return public.fn_shipment_booking(s.id);
end $$;

-- ---------- MY PORTAL ----------
do $do$ declare v text := pg_get_functiondef('public.fn_my_booking(uuid)'::regprocedure); a text := $a$  from ops.booking b join public.shipments s$a$; begin
  if length(v) - length(replace(v, a, '')) <> length(a) then raise exception 'fn_my_booking was not as expected'; end if;
  execute replace(v, a, $a$    || jsonb_build_object('running', s.status not in ('COMPLETED', 'CANCELLED')) || ops.fn_booking_papers(s.id)
$a$ || a);
end $do$;

-- The file of a draft is read by both sides, and stays while it is the draft
create function public.fn_draft_open(p_name text) returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from ops.booking_bill k join ops.booking b on b.shipment_id = k.shipment_id where k.draft_path = p_name and public.fn_has_work()
    and (public.is_platform_admin() or public.current_tenant_id() in (k.tenant_id, b.provider_organization_id) or k.tenant_id = any (coalesce(public.fn_director_companies(), '{}'))))
$$;
create policy "documents: drafts read" on storage.objects for select to authenticated using (bucket_id = 'documents' and (storage.foldername(name))[2] = 'bookings' and public.fn_draft_open(name));
create policy "documents: drafts kept" on storage.objects as restrictive for delete to authenticated using (bucket_id <> 'documents' or coalesce((storage.foldername(name))[2], '') <> 'bookings' or not public.fn_draft_open(name));

-- the papers of a shipment count the originals of STEP 4; before it they stood on the shipment
do $do$ declare v text := pg_get_functiondef('public.fn_shipment_papers(uuid)'::regprocedure); a text := $a$'originals', s.bl_originals$a$; begin
  if length(v) - length(replace(v, a, '')) <> length(a) then raise exception 'fn_shipment_papers was not as expected'; end if;
  execute replace(v, a, $a$'originals', coalesce((select sum(k.originals)::smallint from ops.booking_bill k where k.shipment_id = s.id), s.bl_originals)$a$);
end $do$;

revoke all on function ops.fn_booking_parties(uuid), ops.fn_booking_acids(uuid), ops.fn_booking_steps(uuid), ops.fn_booking_papers(uuid), ops.fn_booking_bills_write(uuid, jsonb), ops.fn_booking_answer_write(uuid, jsonb, boolean, text), ops.fn_booking_side(uuid),
  public.fn_booking_acid_save(uuid, jsonb), public.fn_booking_step(uuid, text, date), public.fn_booking_draft(uuid, text, text), public.fn_booking_draft_decide(uuid, boolean, text), public.fn_draft_open(text) from public, anon, authenticated;
grant execute on function public.fn_booking_acid_save(uuid, jsonb), public.fn_booking_step(uuid, text, date), public.fn_booking_draft(uuid, text, text), public.fn_booking_draft_decide(uuid, boolean, text), public.fn_draft_open(text) to authenticated;

select public.fn_app_change_note('Shipments', 'STEP 4, THE JOURNEY, goes on: a booking is requested only with the ACID number of the shipment (goods from abroad into Egypt), one for each shipper. The request says which bill is needed, master or house, its type, originals and copies, for the shipment or for each shipper or consignee. The service provider answers with its booking confirmation number and the expected loading dates, enters each step until the goods are on board, and sends the drafts, which the Logistics team approves or sends back.');
