-- The portals of the logistics service providers (docs/adr/0079): freight forwarder, mainland trucker and customs broker. Each one works on the jobs that Portal Customers
-- give it, keeps its trucks, drivers and own costs, and invoices the customer, who accepts or disputes the invoice.
set local lock_timeout = '3s';

-- 1. Tables ------------------------------------------------------------------------------------------------------------------------------------------------
create table ops.provider_job (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  shipment_id uuid not null references public.shipments (id) on delete cascade,
  provider_organization_id uuid not null references core.organizations (organization_id),
  slot text not null check (slot in ('MAIN', 'TRUCKING', 'CLEARANCE')),
  kind text not null check (kind in ('FFWD', 'TRKR', 'BRKR')),
  seq integer not null check (seq > 0),
  status text not null check (status in ('NEW', 'OPEN', 'DONE', 'REFUSED', 'CANCELLED')),
  asked_note text check (length(asked_note) <= 2000),
  own_ref text check (length(own_ref) <= 60),
  own_note text check (length(own_note) <= 2000),
  responsible uuid references public.users (id) on delete set null,
  given_at timestamptz not null default now(),
  given_by uuid references public.users (id) on delete set null,
  answered_at timestamptz,
  answered_by uuid references public.users (id) on delete set null,
  closed_at timestamptz,
  reason text check (length(reason) <= 2000),
  constraint provider_job_number unique (provider_organization_id, kind, seq)
);
comment on table ops.provider_job is '[Jobs of service providers|Shipments|shipment_id|kind,status,given_at] The work that a logistics service provider does on a shipment of a Portal Customer: the main transport (FFWD or TRKR), the inland trucking (TRKR) or the customs clearance (BRKR).';
comment on column ops.provider_job.own_note is 'For the service provider only; the customer never sees it';
create unique index ux_provider_job_live on ops.provider_job (shipment_id, slot) where status not in ('REFUSED', 'CANCELLED');
create index ix_provider_job_shipment on ops.provider_job (shipment_id);
create index ix_provider_job_tenant on ops.provider_job (tenant_id);
create index ix_provider_job_responsible on ops.provider_job (responsible);
create index ix_provider_job_given_by on ops.provider_job (given_by);
create index ix_provider_job_answered_by on ops.provider_job (answered_by);

create table ops.provider_job_event (
  id bigint generated always as identity primary key,
  job_id uuid not null references ops.provider_job (id) on delete cascade,
  provider_organization_id uuid not null references core.organizations (organization_id),
  code text not null check (code in ('ARRIVAL_NOTICE', 'DELIVERY_ORDER', 'BILL_SENT', 'DELIVERED', 'PAPERS_RECEIVED', 'FILED', 'INSPECTED', 'DUTY_PAID', 'RELEASED')),
  happened_at timestamptz not null,
  reference text check (length(reference) <= 100),
  note text check (length(note) <= 2000),
  created_at timestamptz not null default now(),
  created_by uuid references public.users (id) on delete set null,
  undone_at timestamptz,
  undone_by uuid references public.users (id) on delete set null,
  undone_why text check (length(undone_why) <= 2000),
  constraint provider_job_event_undone check ((undone_at is null) = (undone_why is null))
);
comment on table ops.provider_job_event is '[Steps of jobs|Shipments|code|happened_at,reference] What a service provider reports about its job. It is the word of the provider: it changes no customs file, declaration or milestone of the customer.';
create unique index ux_provider_job_event_live on ops.provider_job_event (job_id, code) where undone_at is null;
create index ix_provider_job_event_job on ops.provider_job_event (job_id);
create index ix_provider_job_event_provider on ops.provider_job_event (provider_organization_id);
create index ix_provider_job_event_created_by on ops.provider_job_event (created_by);
create index ix_provider_job_event_undone_by on ops.provider_job_event (undone_by);

create table ops.provider_vehicle (
  id uuid primary key default gen_random_uuid(),
  provider_organization_id uuid not null references core.organizations (organization_id),
  plate text not null check (length(btrim(plate)) between 1 and 30),
  truck_code text check (length(truck_code) <= 10),
  capacity_kg numeric(12,2) check (capacity_kg > 0),
  licence_until date,
  is_active boolean not null default true,
  note text check (length(note) <= 500),
  created_at timestamptz not null default now()
);
comment on table ops.provider_vehicle is '[Trucks of service providers|Shipments|plate|truck_code,licence_until,is_active] The trucks of a mainland trucker.';
create unique index ux_provider_vehicle_plate on ops.provider_vehicle (provider_organization_id, lower(regexp_replace(plate, '\s', '', 'g')));

create table ops.provider_driver (
  id uuid primary key default gen_random_uuid(),
  provider_organization_id uuid not null references core.organizations (organization_id),
  name text not null check (length(btrim(name)) between 1 and 120),
  phone text check (length(phone) <= 30),
  licence_no text check (length(licence_no) <= 40),
  licence_until date,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
comment on table ops.provider_driver is '[Drivers of service providers|Shipments|name|phone,licence_until,is_active] The drivers of a mainland trucker.';
create index ix_provider_driver_provider on ops.provider_driver (provider_organization_id);

create table ops.provider_trip (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references ops.provider_job (id) on delete cascade,
  provider_organization_id uuid not null references core.organizations (organization_id),
  vehicle_id uuid references ops.provider_vehicle (id),
  driver_id uuid references ops.provider_driver (id),
  unit text check (length(unit) <= 60),
  planned_on date not null,
  loaded_at timestamptz,
  delivered_at timestamptz,
  waybill_no text check (length(waybill_no) <= 60),
  received_by text check (length(received_by) <= 120),
  note text check (length(note) <= 1000),
  created_at timestamptz not null default now(),
  created_by uuid references public.users (id) on delete set null,
  constraint provider_trip_order check (delivered_at is null or delivered_at >= loaded_at and loaded_at is not null),
  constraint provider_trip_truck check (loaded_at is null or vehicle_id is not null and driver_id is not null)
);
comment on table ops.provider_trip is '[Trips of truckers|Shipments|job_id|planned_on,loaded_at,delivered_at] The trips of a trucking job: which truck and driver, when loaded and delivered, and who received the goods.';
create index ix_provider_trip_job on ops.provider_trip (job_id);
create index ix_provider_trip_provider on ops.provider_trip (provider_organization_id);
create index ix_provider_trip_vehicle on ops.provider_trip (vehicle_id);
create index ix_provider_trip_driver on ops.provider_trip (driver_id);
create index ix_provider_trip_created_by on ops.provider_trip (created_by);

create table ops.provider_cost (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references ops.provider_job (id) on delete cascade,
  provider_organization_id uuid not null references core.organizations (organization_id),
  description text not null check (length(btrim(description)) between 1 and 200),
  supplier text check (length(supplier) <= 200),
  paper_no text check (length(paper_no) <= 60),
  spent_on date not null,
  amount numeric(18,2) not null check (amount > 0),
  currency text not null references md.cur (cur_code) on update cascade,
  rebill boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid references public.users (id) on delete set null
);
comment on table ops.provider_cost is '[Costs of service providers|Shipments|description|amount,currency,spent_on] What a job costs the service provider itself. The customer never sees it, unless it is invoiced on as money paid out for the customer (rebill).';
create index ix_provider_cost_job on ops.provider_cost (job_id);
create index ix_provider_cost_provider on ops.provider_cost (provider_organization_id);
create index ix_provider_cost_currency on ops.provider_cost (currency);
create index ix_provider_cost_created_by on ops.provider_cost (created_by);

create table ops.provider_invoice (
  id uuid primary key default gen_random_uuid(),
  provider_organization_id uuid not null references core.organizations (organization_id),
  tenant_id uuid not null references core.organizations (organization_id),
  status text not null default 'DRAFT' check (status in ('DRAFT', 'SENT', 'ACCEPTED', 'DISPUTED', 'CANCELLED')),
  invoice_no text check (length(btrim(invoice_no)) between 1 and 60),
  tax_paper_no text check (length(tax_paper_no) <= 80),
  issued_on date,
  due_days integer not null default 30 check (due_days between 0 and 365),
  currency text not null references md.cur (cur_code) on update cascade,
  note text check (length(note) <= 2000),
  created_at timestamptz not null default now(),
  created_by uuid references public.users (id) on delete set null,
  sent_at timestamptz,
  sent_by uuid references public.users (id) on delete set null,
  decided_at timestamptz,
  decided_by uuid references public.users (id) on delete set null,
  reason text check (length(reason) <= 2000),
  constraint provider_invoice_sent check (status = 'DRAFT' or sent_at is not null and invoice_no is not null and issued_on is not null),
  constraint provider_invoice_reason check (status not in ('DISPUTED', 'CANCELLED') or reason is not null)
);
comment on table ops.provider_invoice is '[Invoices of service providers|Shipments|invoice_no|status,issued_on,currency] What a service provider invoices a Portal Customer for its jobs. After it is sent its lines do not change.';
comment on column ops.provider_invoice.tax_paper_no is 'The number of the electronic invoice at the tax authority. This app does not send invoices there.';
create unique index ux_provider_invoice_no on ops.provider_invoice (provider_organization_id, lower(btrim(invoice_no))) where invoice_no is not null;
create index ix_provider_invoice_tenant on ops.provider_invoice (tenant_id);
create index ix_provider_invoice_currency on ops.provider_invoice (currency);
create index ix_provider_invoice_created_by on ops.provider_invoice (created_by);
create index ix_provider_invoice_sent_by on ops.provider_invoice (sent_by);
create index ix_provider_invoice_decided_by on ops.provider_invoice (decided_by);

create table ops.provider_invoice_line (
  id bigint generated always as identity primary key,
  invoice_id uuid not null references ops.provider_invoice (id) on delete cascade,
  provider_organization_id uuid not null references core.organizations (organization_id),
  job_id uuid not null references ops.provider_job (id),
  place smallint not null,
  description text not null check (length(btrim(description)) between 1 and 300),
  quantity numeric(14,3) not null check (quantity > 0),
  unit_price numeric(18,4) not null check (unit_price > 0),
  tax_pct numeric(6,3) check (tax_pct between 0 and 100),
  cost_id uuid references ops.provider_cost (id),
  price_key text check (length(price_key) <= 100),
  agreed_price numeric(18,4),
  constraint provider_invoice_line_one check (cost_id is null or price_key is null)
);
comment on table ops.provider_invoice_line is '[Lines of invoices of service providers|Shipments|description|quantity,unit_price,tax_pct] One service, or money paid out for the customer, on an invoice.';
comment on column ops.provider_invoice_line.agreed_price is 'The price that was agreed on when the line was saved; empty: nothing was agreed on, or in another currency';
create index ix_provider_invoice_line_invoice on ops.provider_invoice_line (invoice_id);
create index ix_provider_invoice_line_provider on ops.provider_invoice_line (provider_organization_id);
create index ix_provider_invoice_line_job on ops.provider_invoice_line (job_id);
create index ix_provider_invoice_line_cost on ops.provider_invoice_line (cost_id);

create table ops.provider_payment (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references ops.provider_invoice (id) on delete cascade,
  provider_organization_id uuid not null references core.organizations (organization_id),
  received_on date not null,
  amount numeric(18,2) not null check (amount > 0),
  reference text check (length(reference) <= 100),
  created_at timestamptz not null default now(),
  created_by uuid references public.users (id) on delete set null,
  undone_at timestamptz,
  undone_by uuid references public.users (id) on delete set null,
  undone_why text check (length(undone_why) <= 2000),
  constraint provider_payment_undone check ((undone_at is null) = (undone_why is null))
);
comment on table ops.provider_payment is '[Payments of invoices of service providers|Shipments|invoice_id|received_on,amount,reference] Money that a service provider received for an invoice.';
create index ix_provider_payment_invoice on ops.provider_payment (invoice_id);
create index ix_provider_payment_provider on ops.provider_payment (provider_organization_id);
create index ix_provider_payment_created_by on ops.provider_payment (created_by);
create index ix_provider_payment_undone_by on ops.provider_payment (undone_by);

-- Nobody reads these tables directly: the functions below decide who sees what. The customer must not see the costs, notes and drafts of its provider.
do $$
declare t text;
begin
  foreach t in array array['provider_job', 'provider_job_event', 'provider_vehicle', 'provider_driver', 'provider_trip', 'provider_cost', 'provider_invoice', 'provider_invoice_line', 'provider_payment'] loop
    execute format('alter table ops.%I enable row level security', t);
    execute format('revoke all on ops.%I from public, anon, authenticated', t);
    execute format('create policy provider_read on ops.%I for select to authenticated using (provider_organization_id = (select public.current_tenant_id()))', t);
    perform audit.fn_attach(format('ops.%I', t)::regclass, '{}');
  end loop;
end $$;

-- 2. Who has which job -------------------------------------------------------------------------------------------------------------------------------------
create function ops.fn_org_name(p_org uuid) returns text language sql stable security definer set search_path to '' as $$
  select coalesce(o.legal_name_en, o.legal_name_ar) from core.organizations o where o.organization_id = p_org
$$;

create function ops.fn_job_no(p_kind text, p_seq integer) returns text language sql immutable set search_path to '' as $$
  select case p_kind when 'FFWD' then 'FWD-' when 'TRKR' then 'TRK-' else 'CLR-' end || lpad(p_seq::text, greatest(4, length(p_seq::text)), '0')
$$;

-- What the main service provider of a shipment is: by its categories (ops.organization_category), and by the way to travel when it is both or neither
create function ops.fn_main_kind(p_tenant uuid, p_provider uuid, p_mot text) returns text language sql stable security definer set search_path to '' as $$
  select case when x.truck and (x.road or not x.forward) then 'TRKR' when x.forward then 'FFWD' when x.road then 'TRKR' else 'FFWD' end
  from (select coalesce(bool_or(c.category = 'TRKR'), false) as truck, coalesce(bool_or(c.category in ('FFWD', 'NVOC', 'VOCC')), false) as forward, coalesce(p_mot in ('DOM', 'FTL', 'LTL', 'GRP'), false) as road
    from ops.organization_category c where c.tenant_id = p_tenant and c.organization_id = p_provider) x
$$;

-- The service providers of a shipment, as the shipment names them. Between two sites of one country there is no clearance and one transport.
create function ops.fn_provider_slots(p_shipment uuid) returns table (slot text, provider uuid, kind text) language sql stable security definer set search_path to '' as $$
  with s as (select x.*, m.code::text in ('LIN', 'LOU') as home, case when m.code::text in ('LIN', 'LOU') then coalesce(x.lsp_trucker_id, x.lsp_forwarder_id) else x.lsp_forwarder_id end as main
      from public.shipments x join public.modules m on m.id = x.module_id
      where x.id = p_shipment and not x.is_request and not x.is_test and x.loaded_on is null and x.parent_ship is null and x.status <> 'CANCELLED'),
    k as (select s.*, ops.fn_main_kind(s.tenant_id, s.main, s.mot_code) as main_kind from s)
  select v.slot, v.provider, v.kind from k cross join lateral (values ('MAIN', k.main, k.main_kind),
      ('TRUCKING', case when not k.home and not (k.lsp_trucker_id is not distinct from k.main and k.main_kind = 'TRKR') then k.lsp_trucker_id end, 'TRKR'),
      ('CLEARANCE', case when not k.home then k.lsp_broker_id end, 'BRKR')) v (slot, provider, kind)
  where v.provider is not null and v.provider <> k.tenant_id
$$;

create function ops.fn_provider_people(p_provider uuid) returns uuid[] language sql stable security definer set search_path to '' as $$
  select coalesce(array_agg(u.id), '{}') from public.users u where u.tenant_id = p_provider and u.is_active and u.removed_at is null
$$;

create function ops.fn_provider_tell(p_job ops.provider_job, p_title text, p_page text) returns void language plpgsql security definer set search_path to '' as $$
declare v_ids uuid[] := ops.fn_provider_people(p_job.provider_organization_id);
begin
  -- a message to nobody would be read by everyone
  if cardinality(v_ids) > 0 then
    insert into public.workflow_notifications (tenant_id, title, message, user_ids, link_page)
      values (p_job.provider_organization_id, p_title, concat_ws(' · ', (select s.reference from public.shipments s where s.id = p_job.shipment_id), ops.fn_org_name(p_job.tenant_id)), v_ids, p_page);
  end if;
end $$;

-- Keeps the jobs of a shipment as the shipment names its service providers. The main transport was agreed on in STEP 3; clearance and inland trucking are asked for and can be refused.
create function ops.fn_provider_jobs_sync(p_shipment uuid, p_old boolean default false) returns void language plpgsql security definer set search_path to '' as $$
declare r record; j ops.provider_job; v_done boolean;
begin
  for j in select x.* from ops.provider_job x where x.shipment_id = p_shipment and x.status in ('NEW', 'OPEN')
      and not exists (select 1 from ops.fn_provider_slots(p_shipment) s where s.slot = x.slot and s.provider = x.provider_organization_id) for update loop
    update ops.provider_job x set status = 'CANCELLED', closed_at = now() where x.id = j.id;
    perform ops.fn_provider_tell(j, 'A job was taken back', '/provider/jobs/' || j.id);
  end loop;
  v_done := (select s.status = 'COMPLETED' from public.shipments s where s.id = p_shipment);
  for r in select s.* from ops.fn_provider_slots(p_shipment) s where not exists (select 1 from ops.provider_job x where x.shipment_id = p_shipment and x.slot = s.slot and x.status not in ('REFUSED', 'CANCELLED')) loop
    perform pg_advisory_xact_lock(hashtextextended('provider_job ' || r.provider || r.kind, 0));
    insert into ops.provider_job (tenant_id, shipment_id, provider_organization_id, slot, kind, seq, status, given_by, answered_at, closed_at)
      select s.tenant_id, s.id, r.provider, r.slot, r.kind, coalesce((select max(x.seq) from ops.provider_job x where x.provider_organization_id = r.provider and x.kind = r.kind), 0) + 1,
        case when p_old and v_done then 'DONE' when p_old or r.slot = 'MAIN' then 'OPEN' else 'NEW' end, case when not p_old then public.fn_me() end, case when p_old or r.slot = 'MAIN' then now() end, case when p_old and v_done then now() end
      from public.shipments s where s.id = p_shipment returning * into j;
    if not p_old then perform ops.fn_provider_tell(j, 'You have a new job', '/provider/jobs/' || j.id); end if;
  end loop;
end $$;

create function ops.trg_provider_jobs() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  perform ops.fn_provider_jobs_sync(new.id);
  return null;
end $$;
create trigger trg_90_provider_jobs after insert or update of lsp_forwarder_id, lsp_trucker_id, lsp_broker_id, status, loaded_on, is_request on public.shipments for each row
  when (not new.is_request and not new.is_test) execute function ops.trg_provider_jobs();

-- 3. The portal of a service provider ----------------------------------------------------------------------------------------------------------------------
-- The organization of the person, when it works. Money is for its managers and its Finance department.
create function ops.fn_provider_me(p_money boolean default false) returns uuid language plpgsql stable security definer set search_path to '' as $$
declare v uuid := public.current_tenant_id();
begin
  if auth.uid() is null or v is null or not public.fn_has_work() then raise exception 'Not allowed' using errcode = '42501'; end if;
  if p_money and not ops.fn_provider_money() then raise exception 'Costs and invoices are for the managers and the Finance department' using errcode = '42501'; end if;
  return v;
end $$;
create function ops.fn_provider_money() returns boolean language sql stable security definer set search_path to '' as $$
  select public.fn_is_manager() or public.fn_in_department('Finance') or public.fn_in_department('Accounting')
$$;

-- The portals that an organization has: by its jobs, and by the categories its customers gave it
create function public.fn_my_provider_kinds() returns text[] language sql stable security definer set search_path to '' as $$
  select coalesce(array_agg(distinct x.kind order by x.kind), '{}') from (
    select j.kind from ops.provider_job j where j.provider_organization_id = public.current_tenant_id()
    union select case c.category when 'TRKR' then 'TRKR' when 'BRKR' then 'BRKR' else 'FFWD' end from ops.organization_category c where c.organization_id = public.current_tenant_id() and c.category in ('FFWD', 'NVOC', 'TRKR', 'BRKR')) x
  where auth.uid() is not null and public.fn_has_work()
$$;

create function ops.fn_provider_steps(p_kind text, p_module text) returns table (n bigint, code text, needed boolean, paper boolean) language sql immutable set search_path to '' as $$
  select x.n, split_part(x.s, ':', 1), split_part(x.s, ':', 2) like '%n%', split_part(x.s, ':', 2) like '%p%'
  from unnest(case when p_kind = 'BRKR' and p_module = 'FIN' then '{PAPERS_RECEIVED:n,FILED:np,INSPECTED:,DUTY_PAID:p,RELEASED:n}' when p_kind = 'BRKR' then '{PAPERS_RECEIVED:n,FILED:np,INSPECTED:,RELEASED:n}'
    when p_kind = 'TRKR' then '{}' when p_module = 'FIN' then '{ARRIVAL_NOTICE:n,DELIVERY_ORDER:n}' when p_module = 'FOU' then '{BILL_SENT:np}' else '{DELIVERED:n}' end::text[]) with ordinality x (s, n)
$$;

create function ops.fn_provider_steps_of(p_job uuid) returns jsonb language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('code', c.code, 'needed', c.needed, 'paper', c.paper, 'id', e.id, 'on', e.happened_at, 'reference', e.reference, 'note', e.note, 'by', (select u.full_name from public.users u where u.id = e.created_by)) order by c.n), '[]')
  from ops.provider_job j join public.shipments s on s.id = j.shipment_id join public.modules m on m.id = s.module_id cross join lateral ops.fn_provider_steps(j.kind, m.code::text) c
    left join ops.provider_job_event e on e.job_id = j.id and e.code = c.code and e.undone_at is null where j.id = p_job
$$;

create function ops.fn_provider_trips_of(p_job uuid) returns jsonb language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'vehicle', t.vehicle_id, 'plate', v.plate, 'truck', v.truck_code, 'driver', t.driver_id, 'driver_name', d.name, 'phone', d.phone, 'unit', t.unit, 'planned', t.planned_on,
    'loaded', t.loaded_at, 'delivered', t.delivered_at, 'waybill', t.waybill_no, 'receiver', t.received_by, 'note', t.note) order by t.planned_on, t.created_at, t.id), '[]')
  from ops.provider_trip t left join ops.provider_vehicle v on v.id = t.vehicle_id left join ops.provider_driver d on d.id = t.driver_id where t.job_id = p_job
$$;

-- What is still missing before a job is finished
create function ops.fn_provider_job_ready(p_job uuid) returns boolean language sql stable security definer set search_path to '' as $$
  select case j.kind when 'TRKR' then exists (select 1 from ops.provider_trip t where t.job_id = j.id) and not exists (select 1 from ops.provider_trip t where t.job_id = j.id and t.delivered_at is null)
    else not exists (select 1 from jsonb_array_elements(ops.fn_provider_steps_of(j.id)) e where (e ->> 'needed')::boolean and e ->> 'on' is null) end
  from ops.provider_job j where j.id = p_job
$$;

create function ops.fn_provider_invoice_sums(p_invoice uuid, out net numeric, out tax numeric, out total numeric, out paid numeric) language sql stable security definer set search_path to '' as $$
  select x.net, x.tax, x.net + x.tax, coalesce((select sum(p.amount) from ops.provider_payment p where p.invoice_id = p_invoice and p.undone_at is null), 0)
  from (select coalesce(sum(round(l.quantity * l.unit_price, 2)), 0) as net, coalesce(sum(round(round(l.quantity * l.unit_price, 2) * coalesce(l.tax_pct, 0) / 100, 2)), 0) as tax from ops.provider_invoice_line l where l.invoice_id = p_invoice) x
$$;

-- One line of a list of invoices, for both sides
create function ops.fn_provider_invoice_row(i ops.provider_invoice) returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('id', i.id, 'no', i.invoice_no, 'status', case when i.status = 'ACCEPTED' and s.paid >= s.total then 'PAID' else i.status end, 'provider', ops.fn_org_name(i.provider_organization_id), 'customer', ops.fn_org_name(i.tenant_id), 'customer_id', i.tenant_id,
    'issued', i.issued_on, 'due', i.issued_on + i.due_days, 'late', i.status in ('SENT', 'ACCEPTED', 'DISPUTED') and s.paid < s.total and i.issued_on + i.due_days < current_date, 'currency', i.currency, 'net', s.net, 'tax', s.tax, 'total', s.total, 'paid', s.paid,
    'jobs', coalesce((select jsonb_agg(distinct jsonb_build_object('id', j.id, 'kind', j.kind, 'no', ops.fn_job_no(j.kind, j.seq), 'ref', x.reference)) from ops.provider_invoice_line l join ops.provider_job j on j.id = l.job_id join public.shipments x on x.id = j.shipment_id where l.invoice_id = i.id), '[]'))
  from ops.fn_provider_invoice_sums(i.id) s
$$;

create function public.fn_provider_home(p_kind text) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v uuid := ops.fn_provider_me(); v_money boolean := ops.fn_provider_money();
begin
  return jsonb_build_object('money', v_money,
    'jobs', coalesce((select jsonb_agg(jsonb_build_object('id', j.id, 'no', ops.fn_job_no(j.kind, j.seq), 'status', j.status, 'ref', s.reference, 'module', m.code, 'mot', s.mot_code, 'customer', ops.fn_org_name(j.tenant_id), 'customer_id', j.tenant_id,
          'from', s.port_of_loading, 'to', s.port_of_discharge, 'route', ops.fn_booking_route(s.id), 'equipment', public.fn_equipment_said(s.id), 'given', j.given_at, 'etd', d.etd, 'eta', d.eta, 'own_ref', j.own_ref, 'responsible', (select u.full_name from public.users u where u.id = j.responsible),
          'steps', case when j.kind <> 'TRKR' then ops.fn_provider_steps_of(j.id) end, 'trips', t.n, 'delivered', t.done, 'next_trip', t.next, 'ready', j.status = 'OPEN' and ops.fn_provider_job_ready(j.id),
          'invoiced', case when v_money then exists (select 1 from ops.provider_invoice_line l join ops.provider_invoice i on i.id = l.invoice_id where l.job_id = j.id and i.status not in ('DRAFT', 'CANCELLED')) end,
          -- the customer asked for the booking details and has no answer yet
          'booking', case when j.status = 'OPEN' then b.shipment_id end)
        order by j.status = 'NEW' desc, (j.status = 'OPEN' and b.shipment_id is not null) desc, j.status = 'OPEN' desc, j.given_at desc, j.seq desc)
      from (select * from ops.provider_job x where x.provider_organization_id = v and x.kind = p_kind order by x.status in ('NEW', 'OPEN') desc, x.given_at desc, x.seq desc limit 300) j join public.shipments s on s.id = j.shipment_id join public.modules m on m.id = s.module_id
        left join ops.booking b on b.shipment_id = s.id and b.provider_organization_id = v and b.sent_at is not null and b.answered_at is null
        cross join lateral (select max(coalesce(x.actual_at, x.planned_at)) filter (where x.event_code = 'DEPARTURE') as etd, max(coalesce(x.actual_at, x.planned_at)) filter (where x.event_code = 'ARRIVAL') as eta from ops.milestone x where x.shipment_id = s.id) d
        cross join lateral (select count(*) as n, count(x.delivered_at) as done, min(x.planned_on) filter (where x.delivered_at is null) as next from ops.provider_trip x where x.job_id = j.id) t), '[]'),
    'invoices', case when v_money then coalesce((select jsonb_agg(ops.fn_provider_invoice_row(i) order by i.status = 'DRAFT' desc, i.issued_on desc, i.created_at desc) from (select * from ops.provider_invoice x where x.provider_organization_id = v order by x.created_at desc limit 500) i), '[]') end);
end $$;

-- The prices that were agreed on: the offer that won STEP 3, and the contracts of the customer that name this provider
create function ops.fn_provider_job_prices(p_job uuid) returns table (key text, name text, code text, basis text, price numeric, quantity numeric, currency text, source text) language sql stable security definer set search_path to '' as $$
  with j as (select x.*, core.tenant_org(x.tenant_id) as org from ops.provider_job x where x.id = p_job),
    offer as (select l.offer, l.id from j join ops.load_plan l on l.shipment_id = j.shipment_id and l.provider_organization_id = j.provider_organization_id and l.status = 'DONE' where j.slot = 'MAIN' and jsonb_typeof(l.offer -> 'rates') = 'array' and l.offer -> 'rates' <> '[]' limit 1),
    c as (select g.gross_kg, g.volume_m3, g.container_count, g.container_size from j join ops.shipment_cargo g on g.shipment_id = j.shipment_id),
    e as (select q.code, q.quantity from j cross join lateral ops.fn_equipment(j.shipment_id) q)
  select 'O:' || o.id || ':' || (r ->> 'code'), 'Freight', r ->> 'code', r ->> 'basis', (r ->> 'rate')::numeric, (r ->> 'qty')::numeric, r ->> 'currency', (select string_agg(distinct x ->> 'no', ', ') from jsonb_array_elements(case jsonb_typeof(o.offer -> 'sources') when 'array' then o.offer -> 'sources' else '[]' end) x)
    from offer o cross join lateral jsonb_array_elements(o.offer -> 'rates') r where (r ->> 'rate')::numeric > 0
  union all
  select distinct on (p.id) 'C:' || p.id, coalesce(nullif(k.name_en, ''), k.name_ar, x.charge_code), p.code, p.basis, p.price,
      case when p.basis = 'CONSIGNMENT' then 1 when p.basis = 'KG' then (select c.gross_kg from c) when p.basis = 'M3' then (select c.volume_m3 from c) when p.basis = 'TRUCK' then (select sum(e.quantity) from e where p.code is null or e.code = p.code)
        when p.basis = 'CONTAINER' then coalesce((select sum(e.quantity) from e where e.code ~ '^[24]' and (p.feet is null or left(e.code, 2) = left(p.feet::text, 2))), (select c.container_count from c where p.feet is null or c.container_size like p.feet || '%')) end,
      t.currency, t.contract_no
    from j join ops.contract t on t.tenant_id = j.tenant_id and not t.is_tariff and t.valid_from <= current_date and (t.valid_to is null or t.valid_to >= current_date)
        and exists (select 1 from core.organizations o where o.organization_id = j.provider_organization_id and lower(btrim(t.party_name)) in (lower(o.legal_name_en), lower(o.legal_name_ar)))
      join ops.fn_shipment_prices(j.shipment_id) p on p.contract_id = t.id join ops.contract_price x on x.id = p.id left join goods_services.charge_type k on k.organization_uid = j.org and k.charge_code = x.charge_code
    where p.basis in ('CONSIGNMENT', 'KG', 'M3', 'TRUCK', 'CONTAINER') and not (exists (select 1 from offer) and p.basis <> 'CONSIGNMENT')
$$;

create function ops.fn_provider_job_mine(p_job uuid, p_open boolean default true) returns ops.provider_job language plpgsql security definer set search_path to '' as $$
declare v uuid := ops.fn_provider_me(); j ops.provider_job;
begin
  select * into j from ops.provider_job x where x.id = p_job and x.provider_organization_id = v for update;
  if j.id is null then raise exception 'Job not found'; end if;
  if p_open and j.status <> 'OPEN' then raise exception 'This job is not open' using errcode = 'BKORD'; end if;
  return j;
end $$;

create function public.fn_provider_job(p_job uuid) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v uuid := ops.fn_provider_me(); v_money boolean := ops.fn_provider_money(); j ops.provider_job; s public.shipments; v_module text;
begin
  select * into j from ops.provider_job x where x.id = p_job and x.provider_organization_id = v;
  if j.id is null then return null; end if;
  select * into s from public.shipments x where x.id = j.shipment_id;
  v_module := (select m.code::text from public.modules m where m.id = s.module_id);
  return jsonb_build_object('id', j.id, 'no', ops.fn_job_no(j.kind, j.seq), 'kind', j.kind, 'slot', j.slot, 'status', j.status, 'reason', j.reason, 'asked', j.asked_note, 'own_ref', j.own_ref, 'own_note', j.own_note, 'responsible', j.responsible, 'given', j.given_at,
      'customer', ops.fn_org_name(j.tenant_id), 'customer_id', j.tenant_id, 'money', v_money, 'ready', ops.fn_provider_job_ready(j.id), 'people', (select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'name', u.full_name) order by u.full_name), '[]') from public.users u where u.id = any (ops.fn_provider_people(v))),
      'steps', ops.fn_provider_steps_of(j.id), 'trips', ops.fn_provider_trips_of(j.id))
    -- a job that was refused or taken back shows nothing more of the shipment
    || case when j.status in ('REFUSED', 'CANCELLED') then jsonb_build_object('ref', s.reference, 'module', v_module, 'mot', s.mot_code, 'route', '[]'::jsonb, 'goods', '[]'::jsonb, 'acids', null, 'ucrd', null, 'booking', null) else
      jsonb_build_object('ref', s.reference, 'module', v_module, 'mot', s.mot_code, 'route', ops.fn_booking_route(s.id), 'equipment', public.fn_equipment_said(s.id), 'dates', ops.fn_booking_details(s.id), 'booking', (select b.shipment_id from ops.booking b where b.shipment_id = s.id and b.provider_organization_id = v),
        'to_book', exists (select 1 from ops.booking b where b.shipment_id = s.id and b.provider_organization_id = v and b.sent_at is not null and b.answered_at is null),
        'cargo', (select jsonb_build_object('kg', c.gross_kg, 'm3', c.volume_m3, 'packages', c.packages) from ops.shipment_cargo c where c.shipment_id = s.id),
        'acids', case when j.kind <> 'TRKR' then ops.fn_booking_acids(s.id) end, 'ucrd', case when j.kind <> 'TRKR' then ops.fn_booking_ucrd(s.id) ->> 'no' end,
        'goods', coalesce((select jsonb_agg(jsonb_build_object('name', g.description, 'qty', x.quantity, 'uom', g.uom) order by g.order_no, g.line_no) from ops.shipment_line x cross join lateral ops.fn_order_lines(array[coalesce(x.po_line_id, x.so_line_id)]) g where x.shipment_id = s.id), '[]')) end
    || case when v_money then jsonb_build_object('costs', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'description', c.description, 'supplier', c.supplier, 'paper', c.paper_no, 'on', c.spent_on, 'amount', c.amount, 'currency', c.currency, 'rebill', c.rebill,
          'invoice', (select coalesce(i.invoice_no, 'DRAFT') from ops.provider_invoice_line l join ops.provider_invoice i on i.id = l.invoice_id where l.cost_id = c.id and i.status <> 'CANCELLED' limit 1)) order by c.spent_on, c.created_at, c.id) from ops.provider_cost c where c.job_id = j.id), '[]'),
        'prices', case when j.status in ('REFUSED', 'CANCELLED') then '[]' else coalesce((select jsonb_agg(to_jsonb(p) order by p.key) from ops.fn_provider_job_prices(j.id) p), '[]') end,
        'invoices', coalesce((select jsonb_agg(ops.fn_provider_invoice_row(i) || jsonb_build_object('here', (select sum(round(l.quantity * l.unit_price, 2)) from ops.provider_invoice_line l where l.invoice_id = i.id and l.job_id = j.id)) order by i.created_at desc) from ops.provider_invoice i where exists (select 1 from ops.provider_invoice_line l where l.invoice_id = i.id and l.job_id = j.id)), '[]')) else '{}' end;
end $$;

-- A job that was asked for is accepted or refused; a refusal says why and frees the place on the shipment
create function public.fn_provider_job_answer(p_job uuid, p_yes boolean, p_why text default null) returns jsonb language plpgsql security definer set search_path to '' as $$
declare j ops.provider_job := ops.fn_provider_job_mine(p_job, false); v_why text := nullif(btrim(p_why), '');
begin
  if j.status <> 'NEW' then raise exception 'This job is answered already' using errcode = 'BKORD'; end if;
  if not coalesce(p_yes, false) and v_why is null then raise exception 'Enter the reason'; end if;
  update ops.provider_job x set status = case when p_yes then 'OPEN' else 'REFUSED' end, answered_at = now(), answered_by = public.fn_me(), closed_at = case when not p_yes then now() end, reason = case when not p_yes then v_why end where x.id = j.id;
  if not p_yes then
    update public.shipments s set lsp_trucker_id = case when j.slot = 'TRUCKING' then null else s.lsp_trucker_id end, lsp_broker_id = case when j.slot = 'CLEARANCE' then null else s.lsp_broker_id end where s.id = j.shipment_id;
  end if;
  perform cst.fn_tell(j.tenant_id, array[j.given_by], case when p_yes then 'A service provider accepted a job' else 'A service provider refused a job' end, concat_ws(' · ', (select s.reference from public.shipments s where s.id = j.shipment_id), ops.fn_org_name(j.provider_organization_id), v_why), '/shipments/' || j.shipment_id);
  return public.fn_provider_job(j.id);
end $$;

create function public.fn_provider_job_save(p_job uuid, p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare j ops.provider_job := ops.fn_provider_job_mine(p_job, false); v_who uuid := nullif(p ->> 'responsible', '')::uuid;
begin
  if v_who is not null and not v_who = any (ops.fn_provider_people(j.provider_organization_id)) then raise exception 'Choose a person of your organization'; end if;
  update ops.provider_job x set own_ref = nullif(btrim(p ->> 'own_ref'), ''), own_note = nullif(btrim(p ->> 'own_note'), ''), responsible = v_who where x.id = j.id;
  return public.fn_provider_job(j.id);
end $$;

-- A step that the provider reports. It stays its word: nothing of the customer's customs file, declaration or milestones changes.
create function public.fn_provider_job_step(p_job uuid, p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare j ops.provider_job := ops.fn_provider_job_mine(p_job); v record; v_at timestamptz := ops.to_ts(nullif(p ->> 'at', '')); v_ref text := nullif(btrim(p ->> 'reference'), '');
begin
  select e ->> 'code' as code, (e ->> 'paper')::boolean as paper, (e ->> 'needed')::boolean as needed, e ->> 'on' as done into v from jsonb_array_elements(ops.fn_provider_steps_of(j.id)) e where e ->> 'code' = p ->> 'code';
  if v.code is null then raise exception 'This step does not belong to the job'; end if;
  if v.done is not null then raise exception 'This step is entered already. Take it back first.' using errcode = 'BKORD'; end if;
  if v_at is null then raise exception 'Enter the date and the time' using errcode = 'BKORD'; end if;
  if v_at > now() + interval '5 minutes' then raise exception 'This moment lies in the future' using errcode = 'BKORD'; end if;
  if v.paper and v_ref is null then raise exception 'Enter the number of the paper'; end if;
  if v.code = 'RELEASED' and exists (select 1 from jsonb_array_elements(ops.fn_provider_steps_of(j.id)) e where e ->> 'code' = 'FILED' and (e ->> 'on' is null or (e ->> 'on')::timestamptz > v_at)) then
    raise exception 'The declaration is filed before the goods are released' using errcode = 'BKORD';
  end if;
  insert into ops.provider_job_event (job_id, provider_organization_id, code, happened_at, reference, note, created_by) values (j.id, j.provider_organization_id, v.code, v_at, v_ref, nullif(btrim(p ->> 'note'), ''), public.fn_me());
  if v.code in ('RELEASED', 'DELIVERY_ORDER', 'BILL_SENT', 'DELIVERED') then
    perform cst.fn_tell(j.tenant_id, array[j.given_by], 'A service provider reported a step', concat_ws(' · ', (select s.reference from public.shipments s where s.id = j.shipment_id), ops.fn_org_name(j.provider_organization_id), v_ref), '/shipments/' || j.shipment_id);
  end if;
  return public.fn_provider_job(j.id);
end $$;

create function public.fn_provider_job_step_undo(p_event bigint, p_why text) returns jsonb language plpgsql security definer set search_path to '' as $$
declare e ops.provider_job_event; j ops.provider_job; v_why text := nullif(btrim(p_why), '');
begin
  select * into e from ops.provider_job_event x where x.id = p_event and x.provider_organization_id = ops.fn_provider_me() and x.undone_at is null;
  if e.id is null then raise exception 'Not found'; end if;
  j := ops.fn_provider_job_mine(e.job_id);
  if v_why is null then raise exception 'Enter the reason'; end if;
  if e.code = 'FILED' and exists (select 1 from ops.provider_job_event x where x.job_id = j.id and x.code = 'RELEASED' and x.undone_at is null) then raise exception 'Take back the release first' using errcode = 'BKORD'; end if;
  update ops.provider_job_event x set undone_at = now(), undone_by = public.fn_me(), undone_why = v_why where x.id = e.id and x.undone_at is null;
  return public.fn_provider_job(j.id);
end $$;

create function public.fn_provider_job_finish(p_job uuid, p_done boolean, p_why text default null) returns jsonb language plpgsql security definer set search_path to '' as $$
declare j ops.provider_job := ops.fn_provider_job_mine(p_job, false); v_why text := nullif(btrim(p_why), '');
begin
  if j.status <> (case when p_done then 'OPEN' else 'DONE' end) then raise exception 'This job is not open' using errcode = 'BKORD'; end if;
  if v_why is null and (not p_done or not ops.fn_provider_job_ready(j.id)) then raise exception 'Enter the reason'; end if;
  update ops.provider_job x set status = case when p_done then 'DONE' else 'OPEN' end, closed_at = case when p_done then now() end, reason = v_why where x.id = j.id;
  return public.fn_provider_job(j.id);
end $$;

-- 4. Trucks, drivers and trips -----------------------------------------------------------------------------------------------------------------------------
create function public.fn_provider_fleet() returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v uuid := ops.fn_provider_me();
begin
  return jsonb_build_object(
    'trucks', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'plate', x.plate, 'truck', x.truck_code, 'kg', x.capacity_kg, 'until', x.licence_until, 'active', x.is_active, 'note', x.note, 'on_road', exists (select 1 from ops.provider_trip t where t.vehicle_id = x.id and t.loaded_at is not null and t.delivered_at is null)) order by x.is_active desc, x.plate)
      from ops.provider_vehicle x where x.provider_organization_id = v), '[]'),
    'drivers', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'phone', x.phone, 'licence', x.licence_no, 'until', x.licence_until, 'active', x.is_active, 'on_road', exists (select 1 from ops.provider_trip t where t.driver_id = x.id and t.loaded_at is not null and t.delivered_at is null)) order by x.is_active desc, x.name)
      from ops.provider_driver x where x.provider_organization_id = v), '[]'),
    'kinds', coalesce((select jsonb_agg(z.code order by z.place) from (select f.code, min(f.place) as place from ops.freight_type f where f.mot_code in ('DOM', 'FTL') group by f.code) z), '[]'));
end $$;

create function public.fn_provider_truck_save(p jsonb) returns uuid language plpgsql security definer set search_path to '' as $$
declare v uuid := ops.fn_provider_me(); v_id uuid := nullif(p ->> 'id', '')::uuid; v_plate text := nullif(btrim(p ->> 'plate'), ''); v_code text := nullif(p ->> 'truck', '');
begin
  if v_plate is null then raise exception 'Enter the plate number'; end if;
  if exists (select 1 from ops.provider_vehicle x where x.provider_organization_id = v and x.id is distinct from v_id and lower(regexp_replace(x.plate, '\s', '', 'g')) = lower(regexp_replace(v_plate, '\s', '', 'g'))) then raise exception 'This plate number is in the list already' using errcode = 'BKORD'; end if;
  if v_code is not null and not exists (select 1 from ops.freight_type f where f.code = v_code and f.mot_code in ('DOM', 'FTL')) then raise exception 'Choose the type of truck'; end if;
  if v_id is null then
    insert into ops.provider_vehicle (provider_organization_id, plate, truck_code, capacity_kg, licence_until, is_active, note)
      values (v, v_plate, v_code, nullif(p ->> 'kg', '')::numeric, nullif(p ->> 'until', '')::date, coalesce((p ->> 'active')::boolean, true), nullif(btrim(p ->> 'note'), '')) returning id into v_id;
  else
    update ops.provider_vehicle x set plate = v_plate, truck_code = v_code, capacity_kg = nullif(p ->> 'kg', '')::numeric, licence_until = nullif(p ->> 'until', '')::date, is_active = coalesce((p ->> 'active')::boolean, true), note = nullif(btrim(p ->> 'note'), '') where x.id = v_id and x.provider_organization_id = v;
    if not found then raise exception 'Not found'; end if;
  end if;
  return v_id;
end $$;

create function public.fn_provider_driver_save(p jsonb) returns uuid language plpgsql security definer set search_path to '' as $$
declare v uuid := ops.fn_provider_me(); v_id uuid := nullif(p ->> 'id', '')::uuid; v_name text := nullif(btrim(p ->> 'name'), '');
begin
  if v_name is null then raise exception 'Enter the name'; end if;
  if v_id is null then
    insert into ops.provider_driver (provider_organization_id, name, phone, licence_no, licence_until, is_active)
      values (v, v_name, nullif(btrim(p ->> 'phone'), ''), nullif(btrim(p ->> 'licence'), ''), nullif(p ->> 'until', '')::date, coalesce((p ->> 'active')::boolean, true)) returning id into v_id;
  else
    update ops.provider_driver x set name = v_name, phone = nullif(btrim(p ->> 'phone'), ''), licence_no = nullif(btrim(p ->> 'licence'), ''), licence_until = nullif(p ->> 'until', '')::date, is_active = coalesce((p ->> 'active')::boolean, true) where x.id = v_id and x.provider_organization_id = v;
    if not found then raise exception 'Not found'; end if;
  end if;
  return v_id;
end $$;

create function public.fn_provider_trip_save(p_job uuid, p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare j ops.provider_job := ops.fn_provider_job_mine(p_job); v_id uuid := nullif(p ->> 'id', '')::uuid; t ops.provider_trip; n ops.provider_trip; c ops.provider_vehicle; d ops.provider_driver; v_day date;
begin
  if j.kind <> 'TRKR' then raise exception 'Only a trucking job has trips' using errcode = 'BKORD'; end if;
  if v_id is not null then
    select * into t from ops.provider_trip x where x.id = v_id and x.job_id = j.id for update;
    if t.id is null then raise exception 'Not found'; end if;
  end if;
  n.planned_on := nullif(p ->> 'planned', '')::date; n.loaded_at := ops.to_ts(nullif(p ->> 'loaded', '')); n.delivered_at := ops.to_ts(nullif(p ->> 'delivered', ''));
  if n.planned_on is null then raise exception 'Enter the day of the trip'; end if;
  select * into c from ops.provider_vehicle x where x.id = nullif(p ->> 'vehicle', '')::uuid and x.provider_organization_id = j.provider_organization_id;
  select * into d from ops.provider_driver x where x.id = nullif(p ->> 'driver', '')::uuid and x.provider_organization_id = j.provider_organization_id;
  if nullif(p ->> 'vehicle', '') is not null and c.id is null or nullif(p ->> 'driver', '') is not null and d.id is null then raise exception 'Not found'; end if;
  if n.loaded_at is not null and (c.id is null or d.id is null) then raise exception 'Choose the truck and the driver before the loading' using errcode = 'BKORD'; end if;
  if greatest(n.loaded_at, n.delivered_at) > now() + interval '5 minutes' then raise exception 'This moment lies in the future' using errcode = 'BKORD'; end if;
  if n.delivered_at is not null and (n.loaded_at is null or n.delivered_at < n.loaded_at) then raise exception 'The goods are loaded before they are delivered' using errcode = 'BKORD'; end if;
  -- what is switched off or out of date cannot be planned newly; an old trip keeps its truck and driver
  v_day := coalesce((n.loaded_at at time zone 'UTC')::date, n.planned_on);
  if c.id is not null and c.id is distinct from t.vehicle_id and not c.is_active or d.id is not null and d.id is distinct from t.driver_id and not d.is_active then raise exception 'This truck or driver is switched off' using errcode = 'BKORD'; end if;
  if c.licence_until < v_day then raise exception 'The licence of this truck ends before the trip' using errcode = 'BKORD'; end if;
  if d.licence_until < v_day then raise exception 'The licence of this driver ends before the trip' using errcode = 'BKORD'; end if;
  if v_id is null then
    insert into ops.provider_trip (job_id, provider_organization_id, vehicle_id, driver_id, unit, planned_on, loaded_at, delivered_at, waybill_no, received_by, note, created_by)
      values (j.id, j.provider_organization_id, c.id, d.id, nullif(btrim(p ->> 'unit'), ''), n.planned_on, n.loaded_at, n.delivered_at, nullif(btrim(p ->> 'waybill'), ''), nullif(btrim(p ->> 'receiver'), ''), nullif(btrim(p ->> 'note'), ''), public.fn_me());
  else
    update ops.provider_trip x set vehicle_id = c.id, driver_id = d.id, unit = nullif(btrim(p ->> 'unit'), ''), planned_on = n.planned_on, loaded_at = n.loaded_at, delivered_at = n.delivered_at, waybill_no = nullif(btrim(p ->> 'waybill'), ''), received_by = nullif(btrim(p ->> 'receiver'), ''), note = nullif(btrim(p ->> 'note'), '') where x.id = t.id;
  end if;
  if n.delivered_at is not null and t.delivered_at is null then
    perform cst.fn_tell(j.tenant_id, array[j.given_by], 'A trucker delivered the goods', concat_ws(' · ', (select s.reference from public.shipments s where s.id = j.shipment_id), ops.fn_org_name(j.provider_organization_id), c.plate), '/shipments/' || j.shipment_id);
  end if;
  return public.fn_provider_job(j.id);
end $$;

create function public.fn_provider_trip_drop(p_trip uuid) returns jsonb language plpgsql security definer set search_path to '' as $$
declare t ops.provider_trip; j ops.provider_job;
begin
  select * into t from ops.provider_trip x where x.id = p_trip and x.provider_organization_id = ops.fn_provider_me();
  if t.id is null then raise exception 'Not found'; end if;
  j := ops.fn_provider_job_mine(t.job_id);
  delete from ops.provider_trip x where x.id = t.id and x.loaded_at is null;
  if not found then raise exception 'The goods are loaded already, this trip stays' using errcode = 'BKORD'; end if;
  return public.fn_provider_job(j.id);
end $$;

-- 5. Costs and invoices ------------------------------------------------------------------------------------------------------------------------------------
create function public.fn_provider_cost_save(p_job uuid, p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare v uuid := ops.fn_provider_me(true); j ops.provider_job := ops.fn_provider_job_mine(p_job, false); v_amount numeric := round(nullif(p ->> 'amount', '')::numeric, 2); v_day date := nullif(p ->> 'on', '')::date; v_text text := nullif(btrim(p ->> 'description'), '');
begin
  if j.status not in ('OPEN', 'DONE') then raise exception 'This job is not open' using errcode = 'BKORD'; end if;
  if v_text is null then raise exception 'Say what the money was for'; end if;
  if coalesce(v_amount, 0) <= 0 then raise exception 'Enter an amount above 0'; end if;
  if v_day is null then raise exception 'Enter the day'; end if;
  if v_day > current_date + 1 then raise exception 'This day lies in the future'; end if;
  if not exists (select 1 from md.cur c where c.cur_code = p ->> 'currency') then raise exception 'Choose the currency'; end if;
  insert into ops.provider_cost (job_id, provider_organization_id, description, supplier, paper_no, spent_on, amount, currency, rebill, created_by)
    values (j.id, v, v_text, nullif(btrim(p ->> 'supplier'), ''), nullif(btrim(p ->> 'paper'), ''), v_day, v_amount, p ->> 'currency', coalesce((p ->> 'rebill')::boolean, false), public.fn_me());
  return public.fn_provider_job(j.id);
end $$;

create function public.fn_provider_cost_drop(p_cost uuid) returns jsonb language plpgsql security definer set search_path to '' as $$
declare c ops.provider_cost; j ops.provider_job;
begin
  select * into c from ops.provider_cost x where x.id = p_cost and x.provider_organization_id = ops.fn_provider_me(true);
  if c.id is null then raise exception 'Not found'; end if;
  j := ops.fn_provider_job_mine(c.job_id, false);
  if exists (select 1 from ops.provider_invoice_line l where l.cost_id = c.id) then raise exception 'This cost is on an invoice' using errcode = 'BKORD'; end if;
  delete from ops.provider_cost x where x.id = c.id;
  return public.fn_provider_job(j.id);
end $$;

-- An invoice for its provider, and from the moment it is sent for its customer
create function public.fn_provider_invoice(p_invoice uuid) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v uuid := public.current_tenant_id(); i ops.provider_invoice; v_mine boolean;
begin
  select * into i from ops.provider_invoice x where x.id = p_invoice;
  if i.id is null or auth.uid() is null or not public.fn_has_work() then return null; end if;
  v_mine := i.provider_organization_id = v and ops.fn_provider_money();
  if not v_mine and not (i.status <> 'DRAFT' and i.tenant_id = v and public.fn_is_manager()) then return null; end if;
  return ops.fn_provider_invoice_row(i) || jsonb_build_object('side', case when v_mine then 'PROVIDER' else 'CUSTOMER' end, 'note', i.note, 'tax_paper', i.tax_paper_no, 'due_days', i.due_days, 'reason', i.reason, 'sent', i.sent_at, 'decided', i.decided_at,
    'decided_by', (select u.full_name from public.users u where u.id = i.decided_by),
    'lines', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'job', l.job_id, 'job_no', ops.fn_job_no(j.kind, j.seq), 'ref', s.reference, 'shipment', case when not v_mine then s.id end, 'description', l.description, 'qty', l.quantity, 'price', l.unit_price, 'tax', l.tax_pct, 'net', round(l.quantity * l.unit_price, 2),
        'cost', l.cost_id, 'key', l.price_key, 'agreed', l.agreed_price, 'paid_out', l.cost_id is not null) order by l.place, l.id) from ops.provider_invoice_line l join ops.provider_job j on j.id = l.job_id join public.shipments s on s.id = j.shipment_id where l.invoice_id = i.id), '[]'),
    'payments', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'on', p.received_on, 'amount', p.amount, 'reference', p.reference) order by p.received_on, p.created_at) from ops.provider_payment p where p.invoice_id = i.id and p.undone_at is null), '[]'));
end $$;

-- What can be put on an invoice to one customer: its jobs, their agreed prices and the money paid out that is not invoiced yet
create function public.fn_provider_to_invoice(p_customer uuid, p_invoice uuid default null) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v uuid := ops.fn_provider_me(true);
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id', j.id, 'no', ops.fn_job_no(j.kind, j.seq), 'ref', s.reference, 'status', j.status, 'prices', coalesce((select jsonb_agg(to_jsonb(p) order by p.key) from ops.fn_provider_job_prices(j.id) p), '[]'),
      'costs', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'description', c.description, 'amount', c.amount, 'currency', c.currency) order by c.spent_on, c.id) from ops.provider_cost c where c.job_id = j.id and c.rebill
        and not exists (select 1 from ops.provider_invoice_line l join ops.provider_invoice i on i.id = l.invoice_id where l.cost_id = c.id and i.status <> 'CANCELLED' and i.id is distinct from p_invoice)), '[]'),
      'invoiced', (select string_agg(distinct coalesce(i.invoice_no, 'DRAFT'), ', ') from ops.provider_invoice_line l join ops.provider_invoice i on i.id = l.invoice_id where l.job_id = j.id and i.status <> 'CANCELLED' and i.id is distinct from p_invoice)) order by j.given_at desc, j.seq desc)
    from (select * from ops.provider_job x where x.provider_organization_id = v and x.tenant_id = p_customer and x.status in ('OPEN', 'DONE') order by x.given_at desc, x.seq desc limit 100) j join public.shipments s on s.id = j.shipment_id), '[]');
end $$;

create function ops.fn_provider_invoice_mine(p_invoice uuid) returns ops.provider_invoice language plpgsql security definer set search_path to '' as $$
declare v uuid := ops.fn_provider_me(true); i ops.provider_invoice;
begin
  select * into i from ops.provider_invoice x where x.id = p_invoice and x.provider_organization_id = v for update;
  if i.id is null then raise exception 'Invoice not found'; end if;
  return i;
end $$;

create function public.fn_provider_invoice_save(p jsonb) returns uuid language plpgsql security definer set search_path to '' as $$
declare v uuid := ops.fn_provider_me(true); i ops.provider_invoice; v_id uuid := nullif(p ->> 'id', '')::uuid; v_customer uuid := nullif(p ->> 'customer', '')::uuid; v_no text := nullif(btrim(p ->> 'no'), ''); v_lines jsonb := coalesce(p -> 'lines', '[]'); l record; j ops.provider_job; c ops.provider_cost; v_key text; v_agreed numeric; v_days integer := coalesce(nullif(p ->> 'due_days', '')::integer, 30);
begin
  if v_id is not null then
    i := ops.fn_provider_invoice_mine(v_id);
    if i.status <> 'DRAFT' then raise exception 'This invoice is sent, its lines stay as they are' using errcode = 'BKORD'; end if;
    v_customer := i.tenant_id;
  end if;
  if not exists (select 1 from ops.provider_job x where x.provider_organization_id = v and x.tenant_id = v_customer) then raise exception 'Choose the customer'; end if;
  if not exists (select 1 from md.cur k where k.cur_code = p ->> 'currency') then raise exception 'Choose the currency'; end if;
  if v_days not between 0 and 365 then raise exception 'The days to pay lie between 0 and 365'; end if;
  if v_no is not null and exists (select 1 from ops.provider_invoice x where x.provider_organization_id = v and x.id is distinct from v_id and lower(btrim(x.invoice_no)) = lower(v_no)) then raise exception 'You have an invoice with this number already' using errcode = 'BKORD'; end if;
  if jsonb_array_length(v_lines) > 200 then raise exception 'An invoice has 200 lines at most'; end if;
  if v_id is null then
    insert into ops.provider_invoice (provider_organization_id, tenant_id, invoice_no, tax_paper_no, due_days, currency, note, created_by)
      values (v, v_customer, v_no, nullif(btrim(p ->> 'tax_paper'), ''), v_days, p ->> 'currency', nullif(btrim(p ->> 'note'), ''), public.fn_me()) returning id into v_id;
  else
    update ops.provider_invoice x set invoice_no = v_no, tax_paper_no = nullif(btrim(p ->> 'tax_paper'), ''), due_days = v_days, currency = p ->> 'currency', note = nullif(btrim(p ->> 'note'), '') where x.id = v_id;
    delete from ops.provider_invoice_line x where x.invoice_id = v_id;
  end if;
  for l in select e.value as x, e.ordinality as n from jsonb_array_elements(v_lines) with ordinality e order by nullif(e.value ->> 'cost', '') loop
    select * into j from ops.provider_job x where x.id = nullif(l.x ->> 'job', '')::uuid and x.provider_organization_id = v and x.tenant_id = v_customer and x.status in ('OPEN', 'DONE');
    if j.id is null then raise exception 'Choose a job of this customer for every line'; end if;
    if nullif(btrim(l.x ->> 'description'), '') is null then raise exception 'Say in every line what it is for'; end if;
    if coalesce(nullif(l.x ->> 'qty', '')::numeric, 0) <= 0 or coalesce(nullif(l.x ->> 'price', '')::numeric, 0) <= 0 then raise exception 'Every line needs a quantity and a price above 0'; end if;
    c := null; v_key := null; v_agreed := null;
    if nullif(l.x ->> 'cost', '') is not null then
      select * into c from ops.provider_cost x where x.id = (l.x ->> 'cost')::uuid and x.job_id = j.id and x.rebill for update;
      if c.id is null then raise exception 'Not found'; end if;
      if exists (select 1 from ops.provider_invoice_line y join ops.provider_invoice z on z.id = y.invoice_id where y.cost_id = c.id and z.status <> 'CANCELLED') then raise exception 'This cost is on an invoice' using errcode = 'BKORD'; end if;
      -- money paid out for the customer is passed on as it was paid
      if c.currency <> p ->> 'currency' or c.amount <> round((l.x ->> 'qty')::numeric * (l.x ->> 'price')::numeric, 2) then raise exception 'Money paid out for the customer is invoiced with the same amount and currency' using errcode = 'BKORD'; end if;
    elsif nullif(l.x ->> 'key', '') is not null then
      select q.key, case when q.currency = p ->> 'currency' then q.price end as price into v_key, v_agreed from ops.fn_provider_job_prices(j.id) q where q.key = l.x ->> 'key';
    end if;
    insert into ops.provider_invoice_line (invoice_id, provider_organization_id, job_id, place, description, quantity, unit_price, tax_pct, cost_id, price_key, agreed_price)
      values (v_id, v, j.id, l.n, btrim(l.x ->> 'description'), (l.x ->> 'qty')::numeric, (l.x ->> 'price')::numeric, nullif(l.x ->> 'tax', '')::numeric, c.id, v_key, v_agreed);
  end loop;
  return v_id;
end $$;

create function public.fn_provider_invoice_send(p_invoice uuid, p_day date default null) returns jsonb language plpgsql security definer set search_path to '' as $$
declare i ops.provider_invoice := ops.fn_provider_invoice_mine(p_invoice); v_no text; v_day date := coalesce(p_day, current_date); v_n integer;
begin
  if i.status <> 'DRAFT' then raise exception 'This invoice is sent already' using errcode = 'BKORD'; end if;
  if not exists (select 1 from ops.provider_invoice_line l where l.invoice_id = i.id) then raise exception 'An invoice needs a line' using errcode = 'BKORD'; end if;
  if exists (select 1 from ops.provider_invoice_line l where l.invoice_id = i.id and l.tax_pct is null) then raise exception 'Enter the tax of every line, 0 when there is none' using errcode = 'BKORD'; end if;
  if v_day > current_date + 1 then raise exception 'This day lies in the future'; end if;
  v_no := i.invoice_no;
  if v_no is null then
    -- one after the other, so that no number is missing or given twice
    perform pg_advisory_xact_lock(hashtextextended('provider_invoice ' || i.provider_organization_id, 0));
    select coalesce(max(substring(x.invoice_no from '^INV-[0-9]{4}-([0-9]{4,9})$')::integer), 0) + 1 into v_n from ops.provider_invoice x where x.provider_organization_id = i.provider_organization_id and x.invoice_no like 'INV-' || to_char(v_day, 'YYYY') || '-%';
    v_no := 'INV-' || to_char(v_day, 'YYYY') || '-' || lpad(v_n::text, greatest(4, length(v_n::text)), '0');
  end if;
  update ops.provider_invoice x set status = 'SENT', invoice_no = v_no, issued_on = v_day, sent_at = now(), sent_by = public.fn_me() where x.id = i.id;
  perform cst.fn_tell(i.tenant_id, null, 'A service provider sent an invoice', concat_ws(' · ', v_no, ops.fn_org_name(i.provider_organization_id)), '/provider-invoices/' || i.id);
  return public.fn_provider_invoice(i.id);
end $$;

create function public.fn_provider_invoice_drop(p_invoice uuid) returns void language plpgsql security definer set search_path to '' as $$
declare i ops.provider_invoice := ops.fn_provider_invoice_mine(p_invoice);
begin
  if i.status <> 'DRAFT' then raise exception 'Only a draft can be deleted' using errcode = 'BKORD'; end if;
  delete from ops.provider_invoice x where x.id = i.id;
end $$;

-- An invoice that was wrong is cancelled with a reason; its lines go to a new draft
create function public.fn_provider_invoice_cancel(p_invoice uuid, p_why text) returns uuid language plpgsql security definer set search_path to '' as $$
declare i ops.provider_invoice := ops.fn_provider_invoice_mine(p_invoice); v_why text := nullif(btrim(p_why), ''); v_id uuid;
begin
  if i.status not in ('SENT', 'DISPUTED') then raise exception 'Only an invoice that the customer did not accept yet can be cancelled' using errcode = 'BKORD'; end if;
  if v_why is null then raise exception 'Enter the reason'; end if;
  if (ops.fn_provider_invoice_sums(i.id)).paid > 0 then raise exception 'Money was received for this invoice' using errcode = 'BKORD'; end if;
  update ops.provider_invoice x set status = 'CANCELLED', reason = v_why where x.id = i.id;
  insert into ops.provider_invoice (provider_organization_id, tenant_id, due_days, currency, note, created_by) values (i.provider_organization_id, i.tenant_id, i.due_days, i.currency, i.note, public.fn_me()) returning id into v_id;
  insert into ops.provider_invoice_line (invoice_id, provider_organization_id, job_id, place, description, quantity, unit_price, tax_pct, cost_id, price_key, agreed_price)
    select v_id, l.provider_organization_id, l.job_id, l.place, l.description, l.quantity, l.unit_price, l.tax_pct, l.cost_id, l.price_key, l.agreed_price from ops.provider_invoice_line l where l.invoice_id = i.id;
  perform cst.fn_tell(i.tenant_id, null, 'A service provider cancelled an invoice', concat_ws(' · ', i.invoice_no, ops.fn_org_name(i.provider_organization_id), v_why), '/provider-invoices/' || i.id);
  return v_id;
end $$;

create function public.fn_provider_payment_save(p_invoice uuid, p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare i ops.provider_invoice := ops.fn_provider_invoice_mine(p_invoice); s record; v_amount numeric := round(nullif(p ->> 'amount', '')::numeric, 2); v_day date := nullif(p ->> 'on', '')::date;
begin
  if i.status <> 'ACCEPTED' then raise exception 'The customer has to accept the invoice first' using errcode = 'BKORD'; end if;
  if coalesce(v_amount, 0) <= 0 then raise exception 'Enter an amount above 0'; end if;
  if v_day is null then raise exception 'Enter the day'; end if;
  if v_day > current_date + 1 then raise exception 'This day lies in the future'; end if;
  select * into s from ops.fn_provider_invoice_sums(i.id);
  if v_amount > s.total - s.paid then raise exception 'This is more than what is still to be paid' using errcode = 'BKORD'; end if;
  insert into ops.provider_payment (invoice_id, provider_organization_id, received_on, amount, reference, created_by) values (i.id, i.provider_organization_id, v_day, v_amount, nullif(btrim(p ->> 'reference'), ''), public.fn_me());
  return public.fn_provider_invoice(i.id);
end $$;

create function public.fn_provider_payment_undo(p_payment uuid, p_why text) returns jsonb language plpgsql security definer set search_path to '' as $$
declare p ops.provider_payment; i ops.provider_invoice;
begin
  select * into p from ops.provider_payment x where x.id = p_payment and x.provider_organization_id = ops.fn_provider_me(true) and x.undone_at is null;
  if p.id is null then raise exception 'Not found'; end if;
  i := ops.fn_provider_invoice_mine(p.invoice_id);
  if nullif(btrim(p_why), '') is null then raise exception 'Enter the reason'; end if;
  update ops.provider_payment x set undone_at = now(), undone_by = public.fn_me(), undone_why = btrim(p_why) where x.id = p.id and x.undone_at is null;
  return public.fn_provider_invoice(i.id);
end $$;

-- 6. The side of the customer ------------------------------------------------------------------------------------------------------------------------------
create function public.fn_provider_bills() returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v uuid := public.current_tenant_id();
begin
  if auth.uid() is null or v is null or not public.fn_is_manager() then raise exception 'This page is for the Logistics Manager and admins.' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(ops.fn_provider_invoice_row(i) order by i.status = 'SENT' desc, i.issued_on desc, i.sent_at desc) from (select * from ops.provider_invoice x where x.tenant_id = v and x.status <> 'DRAFT' order by x.status = 'SENT' desc, x.sent_at desc limit 500) i), '[]');
end $$;

create function public.fn_provider_bill_decide(p_invoice uuid, p_yes boolean, p_why text default null) returns jsonb language plpgsql security definer set search_path to '' as $$
declare v uuid := public.current_tenant_id(); i ops.provider_invoice; v_why text := nullif(btrim(p_why), ''); v_ids uuid[];
begin
  select * into i from ops.provider_invoice x where x.id = p_invoice and x.tenant_id = v and x.status <> 'DRAFT' for update;
  if i.id is null then raise exception 'Invoice not found'; end if;
  if not public.fn_is_manager() then raise exception 'This page is for the Logistics Manager and admins.' using errcode = '42501'; end if;
  if i.status <> 'SENT' and not (i.status = 'DISPUTED' and p_yes) then raise exception 'This invoice is answered already' using errcode = 'BKORD'; end if;
  if not coalesce(p_yes, false) and v_why is null then raise exception 'Enter the reason'; end if;
  update ops.provider_invoice x set status = case when p_yes then 'ACCEPTED' else 'DISPUTED' end, reason = v_why, decided_at = now(), decided_by = public.fn_me() where x.id = i.id;
  v_ids := ops.fn_provider_people(i.provider_organization_id);
  if cardinality(v_ids) > 0 then
    insert into public.workflow_notifications (tenant_id, title, message, user_ids, link_page)
      values (i.provider_organization_id, case when p_yes then 'A customer accepted your invoice' else 'A customer disputes your invoice' end, concat_ws(' · ', i.invoice_no, ops.fn_org_name(i.tenant_id), v_why), v_ids, '/provider/invoices/' || i.id);
  end if;
  return public.fn_provider_invoice(i.id);
end $$;

-- The card SERVICE PROVIDERS of a shipment: who does what, how far it is, and who can get the clearance and the inland trucking
create function public.fn_shipment_work(p_shipment uuid) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare s public.shipments; v_module text; v_may boolean;
begin
  select * into s from public.shipments x where x.id = p_shipment;
  if s.id is null or s.is_request or not (public.is_platform_admin() or s.tenant_id = public.current_tenant_id() or s.tenant_id = any (coalesce(public.fn_director_companies(), '{}'))) or public.fn_shipment_module_off(p_shipment) or not public.fn_has_work() then return null; end if;
  v_module := (select m.code::text from public.modules m where m.id = s.module_id);
  if v_module is null or v_module not in ('FIN', 'FOU', 'LIN', 'LOU') then return null; end if;
  v_may := public.fn_can_plan_shipments() and (public.is_platform_admin() or s.tenant_id = public.current_tenant_id()) and s.status not in ('COMPLETED', 'CANCELLED') and v_module in ('FIN', 'FOU');
  return jsonb_build_object('module', v_module, 'may', v_may, 'main', s.lsp_forwarder_id is not null,
    'jobs', coalesce((select jsonb_agg(jsonb_build_object('id', j.id, 'slot', j.slot, 'kind', j.kind, 'status', j.status, 'provider', ops.fn_org_name(j.provider_organization_id), 'reason', j.reason, 'asked', j.asked_note, 'steps', ops.fn_provider_steps_of(j.id),
        'trips', (select coalesce(jsonb_agg(t.x - 'vehicle' - 'driver' - 'note' order by t.o), '[]') from jsonb_array_elements(ops.fn_provider_trips_of(j.id)) with ordinality t (x, o)))
      order by array_position('{MAIN,TRUCKING,CLEARANCE}'::text[], j.slot), j.given_at) from ops.provider_job j where j.shipment_id = s.id and j.status <> 'CANCELLED'), '[]'),
    'choices', case when v_may then coalesce((select jsonb_agg(distinct jsonb_build_object('id', o.organization_id, 'name', coalesce(o.legal_name_en, o.legal_name_ar), 'slot', case c.category when 'BRKR' then 'CLEARANCE' else 'TRUCKING' end))
      from ops.organization_category c join core.organizations o on o.organization_id = c.organization_id where c.tenant_id = s.tenant_id and c.category in ('BRKR', 'TRKR')
        and exists (select 1 from public.partner_relationships r where r.tenant_id = s.tenant_id and r.partner_org_id = o.organization_id and r.is_active)), '[]') else '[]' end);
end $$;

create function public.fn_shipment_work_give(p_shipment uuid, p_slot text, p_provider uuid, p_note text default null) returns jsonb language plpgsql security definer set search_path to '' as $$
declare s public.shipments := ops.fn_booking_mine(p_shipment); v jsonb := public.fn_shipment_work(p_shipment);
begin
  if p_slot is null or p_slot not in ('TRUCKING', 'CLEARANCE') or v ->> 'module' not in ('FIN', 'FOU') then raise exception 'This work is not given by hand' using errcode = 'BKORD'; end if;
  if s.status in ('COMPLETED', 'CANCELLED') then raise exception 'This shipment is closed, its plan stays as it is' using errcode = 'BKORD'; end if;
  -- without a main service provider the trucker would be asked for the booking (ops.fn_booking_provider)
  if s.lsp_forwarder_id is null and p_slot = 'TRUCKING' and p_provider is not null then raise exception 'This shipment has no service provider yet' using errcode = 'BKORD'; end if;
  if p_provider is not null and not exists (select 1 from jsonb_array_elements(v -> 'choices') c where c ->> 'id' = p_provider::text and c ->> 'slot' = p_slot) then raise exception 'Choose a service provider from the list'; end if;
  if exists (select 1 from ops.provider_job j where j.shipment_id = s.id and j.slot = p_slot and j.status = 'DONE') then raise exception 'This job is finished already' using errcode = 'BKORD'; end if;
  if p_provider is not null and p_slot = 'TRUCKING' and p_provider = s.lsp_forwarder_id and ops.fn_main_kind(s.tenant_id, p_provider, s.mot_code) = 'TRKR' then raise exception 'This trucker has the whole transport already' using errcode = 'BKORD'; end if;
  update public.shipments x set lsp_trucker_id = case when p_slot = 'TRUCKING' then p_provider else x.lsp_trucker_id end, lsp_broker_id = case when p_slot = 'CLEARANCE' then p_provider else x.lsp_broker_id end where x.id = s.id;
  update ops.provider_job j set asked_note = nullif(btrim(p_note), '') where j.shipment_id = s.id and j.slot = p_slot and j.status in ('NEW', 'OPEN');
  return public.fn_shipment_work(s.id);
end $$;

-- 7. Rights ------------------------------------------------------------------------------------------------------------------------------------------------
do $$
declare f record;
begin
  for f in select p.oid::regprocedure::text as name, n.nspname as area from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'ops' and (p.proname like 'fn_provider\_%' and p.proname not like 'fn_provider\_modes%' or p.proname in ('fn_org_name', 'fn_job_no', 'fn_main_kind', 'trg_provider_jobs'))
      or n.nspname = 'public' and (p.proname in ('fn_my_provider_kinds', 'fn_shipment_work', 'fn_shipment_work_give') or p.proname ~ '^fn_provider_(home|job|job_answer|job_save|job_step|job_step_undo|job_finish|fleet|truck_save|driver_save|trip_save|trip_drop|cost_save|cost_drop|invoice|to_invoice|invoice_save|invoice_send|invoice_drop|invoice_cancel|payment_save|payment_undo|bills|bill_decide)$') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.name);
    if f.area = 'public' then execute format('grant execute on function %s to authenticated, service_role', f.name); end if;
  end loop;
end $$;
comment on function public.fn_my_provider_kinds() is 'The portals of my organization as a service provider: FFWD, TRKR, BRKR';
comment on function public.fn_provider_home(text) is 'The jobs of one kind of my organization, and its invoices for those who may see money';
comment on function public.fn_provider_invoice(uuid) is 'One invoice, for the service provider and, once it is sent, for the managers of its customer';

-- The shipments that name their service providers already; nobody gets a notice for them
do $$
declare r record;
begin
  for r in select s.id from public.shipments s where not s.is_request and not s.is_test and s.loaded_on is null and s.status <> 'CANCELLED' and coalesce(s.lsp_forwarder_id, s.lsp_trucker_id, s.lsp_broker_id) is not null order by s.created_at, s.id loop
    perform ops.fn_provider_jobs_sync(r.id, true);
  end loop;
end $$;

select public.fn_app_change_note('Service providers', 'Logistics service providers have their own portals: freight forwarder (/provider/forwarder), mainland trucker (/provider/trucker) and customs broker (/provider/broker). Each sees the jobs that Portal Customers gave it, reports its steps, keeps its own costs, and sends invoices to the customer (/provider/invoices). Truckers also keep their trucks, drivers and trips. The Logistics team gives the customs clearance and the inland trucking of FIN and FOU to a provider in the card SERVICE PROVIDERS of a shipment. The Logistics Manager accepts or disputes the invoices on /provider-invoices. The invoices are not sent to the tax authority and do not go into the landed cost by themselves.');
