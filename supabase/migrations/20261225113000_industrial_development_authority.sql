-- Release 22 (programme V6.0). IDA, the Industrial Development Authority (الهيئة العامة للتنمية الصناعية): licences and registers of factories,
-- registered products, capacity that is never counted twice, importation requirements (الاحتياجات الاستيرادية) with the use of each approval,
-- and local content in four percentages that are never mixed. What the organization says, what the authority answered and what a certificate
-- states are records of their own.

insert into public.modules (code, name, direction, scope, family, settings_group, sort_order, description) values
  ('IDA', 'Industrial Development Authority', 'INBOUND', 'FOREIGN', 'COMPLIANCE', 2, 8,
   'Industrial licences, registered products and capacity, importation requirements and their approvals, and local content of products')
on conflict (code) do nothing;

-- 1. Licences and registers ------------------------------------------------------------------------------------------------------------------
create table cst.ida_licence (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  kind text not null check (kind in ('OPERATING_LICENCE', 'INDUSTRIAL_REGISTER', 'COMMERCIAL_REGISTER', 'TAX_REGISTER', 'CUSTOMS_REGISTER', 'PRODUCTION_LINE', 'MACHINERY', 'INPUT_APPROVAL', 'INVOICE_ENDORSEMENT', 'OTHER')),
  licence_no text not null check (length(trim(licence_no)) between 1 and 60),
  version integer not null default 1 check (version >= 1),
  previous_id uuid references cst.ida_licence (id),
  change_kind text check (change_kind in ('AMENDMENT', 'RENEWAL')),
  site_code text,
  authority text check (length(authority) <= 200),
  activity text check (length(activity) <= 1000),
  conditions text check (length(conditions) <= 4000),
  issued_on date,
  valid_from date,
  valid_to date,
  follow_up_on date,
  status text not null default 'DRAFT' check (status in ('DRAFT', 'ACTIVE', 'SUSPENDED', 'REPLACED', 'ENDED', 'WITHDRAWN')),
  reason text check (length(reason) <= 2000),
  prepared_by uuid default auth.uid(),
  approved_by uuid,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, kind, licence_no, version),
  check (valid_to >= valid_from),
  check ((previous_id is null) = (change_kind is null)),
  check (status in ('DRAFT', 'WITHDRAWN') or issued_on is not null and valid_from is not null)
);
comment on table cst.ida_licence is '[Industrial licences and registers|Customs|licence_no|kind,site_code,valid_to,status] Operating licence, industrial register, commercial, tax and customs register of a factory, and approvals for lines, machines, inputs and invoices. Each is a record of its own; an amendment or renewal is a new version.';
create index ix_ida_licence_previous on cst.ida_licence (previous_id);

create table cst.ida_event (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references core.organizations (organization_id),
  licence_id uuid references cst.ida_licence (id),
  kind text not null check (kind in ('INSPECTION', 'LETTER_IN', 'LETTER_OUT', 'REQUEST', 'OTHER')),
  happened_on date not null,
  reference text check (length(reference) <= 200),
  result text not null check (length(trim(result)) between 1 and 2000),
  next_on date,
  done_on date,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check (next_on >= happened_on),
  check (done_on is null or next_on is not null)
);
comment on table cst.ida_event is '[Inspections and letters of the authority|Customs|id|kind,happened_on,result,next_on] Inspections, letters and requests of the Industrial Development Authority, with the day by which an answer is due. A row is only closed, never changed.';
create index ix_ida_event_tenant on cst.ida_event (tenant_id);
create index ix_ida_event_licence on cst.ida_event (licence_id);

-- 2. Registered products and capacity ----------------------------------------------------------------------------------------------------------
create table cst.ida_product (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  licence_id uuid references cst.ida_licence (id),
  product_no text not null check (length(trim(product_no)) between 1 and 60),
  name text not null check (length(trim(name)) between 1 and 200),
  model text check (length(model) <= 200),
  site_code text,
  uom text not null check (length(trim(uom)) between 1 and 20),
  ended_on date,
  updated_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, product_no)
);
comment on table cst.ida_product is '[Products registered with the industrial authority|Customs|product_no|name,model,site_code,uom] A product as it is written in the industrial register. The goods that are sold as this product are in cst.ida_product_code.';
create index ix_ida_product_licence on cst.ida_product (licence_id);

create table cst.ida_product_code (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references core.organizations (organization_id),
  product_id uuid not null references cst.ida_product (id) on delete cascade,
  item_code text not null,
  units numeric(28, 10) not null default 1 check (units > 0),
  unique (product_id, item_code)
);
comment on table cst.ida_product_code is '[Goods sold as a registered product|Customs|id|product_id,item_code,units] Which goods, pack sizes included, are a registered product. units = how many units of the registered product one base unit of the goods holds.';
create index ix_ida_product_code_item on cst.ida_product_code (tenant_id, item_code);

create table cst.ida_line (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  line_no text not null check (length(trim(line_no)) between 1 and 60),
  name text not null check (length(trim(name)) between 1 and 200),
  site_code text,
  ended_on date,
  updated_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, line_no)
);
comment on table cst.ida_line is '[Production lines|Customs|line_no|name,site_code] A production line of a factory. Products that share a line share its time: their capacities are never added up.';

create table cst.ida_capacity (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  product_id uuid not null references cst.ida_product (id),
  line_id uuid references cst.ida_line (id),
  kind text not null check (kind in ('LICENSED', 'REGISTERED', 'INSTALLED', 'DESIGNED', 'PRACTICAL', 'PLANNED')),
  qty numeric(28, 10) not null check (qty >= 0),
  year integer not null check (year between 2000 and 2100),
  evidence text check (length(evidence) <= 500),
  updated_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  unique nulls not distinct (tenant_id, product_id, line_id, kind, year),
  check ((kind in ('LICENSED', 'REGISTERED')) = (line_id is null)),
  check (kind = 'PLANNED' or qty > 0)
);
comment on table cst.ida_capacity is '[Capacity of products and lines|Customs|id|product_id,line_id,kind,qty,year] Yearly capacity in units of the registered product. LICENSED and REGISTERED belong to the product, the others to one product on one line: what the line makes when it makes only this product. A value holds from its year until a later one; PLANNED counts for its own year only. Actual and available capacity are worked out, never typed.';
create index ix_ida_capacity_product on cst.ida_capacity (product_id);
create index ix_ida_capacity_line on cst.ida_capacity (line_id);

-- 3. Importation requirements and the use of approvals -------------------------------------------------------------------------------------------
create table cst.ida_need (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  layer text not null check (layer in ('INTERNAL', 'SUBMITTED', 'APPROVED')),
  need_no text not null check (length(trim(need_no)) between 1 and 60),
  version integer not null default 1 check (version >= 1),
  previous_id uuid references cst.ida_need (id),
  source_id uuid references cst.ida_need (id),
  site_code text,
  first_day date not null,
  last_day date not null,
  plan jsonb not null default '[]' check (jsonb_typeof(plan) = 'array'),
  status text not null default 'DRAFT' check (status in ('DRAFT', 'APPROVED', 'SENT', 'ACKNOWLEDGED', 'ANSWERED', 'REFUSED', 'REPLACED', 'WITHDRAWN')),
  application_no text check (length(application_no) <= 200),
  submitted_on date,
  acknowledged_no text check (length(acknowledged_no) <= 200),
  acknowledged_on date,
  document_no text check (length(document_no) <= 200),
  document_on date,
  invoice_no text check (length(invoice_no) <= 200),
  binding boolean not null default true,
  conditions text check (length(conditions) <= 4000),
  note text check (length(note) <= 2000),
  reason text check (length(reason) <= 2000),
  prepared_by uuid default auth.uid(),
  approved_by uuid,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, layer, need_no, version),
  check (last_day >= first_day),
  check (status not in ('SENT', 'ACKNOWLEDGED', 'ANSWERED', 'REFUSED') or layer = 'SUBMITTED'),
  check (status not in ('APPROVED', 'REPLACED') or layer <> 'SUBMITTED'),
  check (layer <> 'APPROVED' or status not in ('APPROVED', 'REPLACED') or document_no is not null and document_on is not null),
  check ((acknowledged_no is null) = (acknowledged_on is null))
);
comment on table cst.ida_need is '[Importation requirements|Customs|need_no|layer,first_day,last_day,status] What a factory needs to import, in three layers that never overwrite each other: INTERNAL requirement, SUBMITTED to the Industrial Development Authority, APPROVED by it. invoice_no: the approval counts for this invoice only. binding = false: the authority names a quantity that is no limit.';
create index ix_ida_need_previous on cst.ida_need (previous_id);
create index ix_ida_need_source on cst.ida_need (source_id);

create table cst.ida_need_line (
  id bigint generated always as identity primary key,
  need_id uuid not null references cst.ida_need (id),
  tenant_id uuid not null references core.organizations (organization_id),
  line_no integer not null check (line_no > 0),
  category text not null check (category in ('RAW_MATERIAL', 'COMPONENT', 'PACKAGING', 'CONSUMABLE', 'SPARE_PART', 'MACHINERY', 'EQUIPMENT', 'PRODUCTION_LINE', 'STARTUP', 'EXPANSION')),
  item_code text not null,
  uom text not null,
  parts jsonb not null default '[]' check (jsonb_typeof(parts) = 'array'),
  gross numeric(28, 10) check (gross >= 0),
  closing numeric(28, 10) not null default 0 check (closing >= 0),
  opening numeric(28, 10) not null default 0 check (opening >= 0),
  incoming numeric(28, 10) not null default 0 check (incoming >= 0),
  local_qty numeric(28, 10) not null default 0 check (local_qty >= 0),
  local_counted boolean not null default false,
  net_procurement numeric(28, 10) check (net_procurement >= 0),
  net_import numeric(28, 10) check (net_import >= 0),
  qty numeric(28, 10) not null check (qty > 0),
  value numeric(18, 2) check (value > 0),
  currency text check (currency ~ '^[A-Z]{3}$'),
  unique (need_id, line_no),
  unique (need_id, item_code),
  check ((value is null) = (currency is null)),
  check ((gross is null) = (net_procurement is null) and (gross is null) = (net_import is null))
);
comment on table cst.ida_need_line is '[Lines of importation requirements|Customs|id|item_code,category,qty,value] Material of a requirement. gross = planned production x gross consumption (the loss is already in it), net_procurement = gross + closing - opening - incoming, net_import = net_procurement - local_qty unless it is already counted. qty = what is needed, asked for or authorised.';
create index ix_ida_need_line_item on cst.ida_need_line (tenant_id, item_code);

create table cst.ida_take (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  line_id bigint not null references cst.ida_need_line (id),
  stage text not null check (stage in ('RESERVED', 'SHIPPED', 'DECLARED', 'USED', 'RELEASED')),
  qty numeric(28, 10) not null check (qty > 0),
  value numeric(18, 2) check (value >= 0),
  reference text not null check (length(trim(reference)) between 1 and 200),
  declaration_line_id uuid references cst.declaration_line (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (stage not in ('DECLARED', 'USED') or declaration_line_id is not null)
);
comment on table cst.ida_take is '[Use of import approvals|Customs|id|line_id,stage,qty,reference] A quantity taken from an approval on its way: reserved for a purchase, shipped, on an import declaration, used. A quantity stands in one stage at a time, so it is never counted twice.';
create index ix_ida_take_line on cst.ida_take (line_id);
create index ix_ida_take_declaration on cst.ida_take (declaration_line_id);
create index ix_ida_take_tenant on cst.ida_take (tenant_id);

create table cst.ida_take_move (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references core.organizations (organization_id),
  take_id uuid not null references cst.ida_take (id),
  from_stage text,
  to_stage text not null,
  qty numeric(28, 10) not null check (qty > 0),
  happened_on date not null,
  reference text check (length(reference) <= 200),
  note text check (length(note) <= 2000),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
comment on table cst.ida_take_move is '[Steps of the use of import approvals|Customs|id|take_id,to_stage,qty,happened_on] Every step of a quantity taken from an approval. Rows are only added.';
create index ix_ida_take_move_take on cst.ida_take_move (take_id);
create index ix_ida_take_move_tenant on cst.ida_take_move (tenant_id);

-- 4. Local content ---------------------------------------------------------------------------------------------------------------------------------
create table cst.ida_content (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  layer text not null check (layer in ('CALCULATION', 'DECLARATION', 'ASSESSMENT', 'CERTIFICATE')),
  content_no text not null check (length(trim(content_no)) between 1 and 60),
  version integer not null default 1 check (version >= 1),
  previous_id uuid references cst.ida_content (id),
  source_id uuid references cst.ida_content (id),
  item_code text not null,
  product_id uuid references cst.ida_product (id),
  site_code text,
  recipe_id bigint references goods_services.recipe (recipe_id),
  norm_id uuid references cst.norm (id),
  measure text not null check (measure in ('LOCAL_CONTENT', 'INDUSTRIAL_COMPONENT', 'LOCAL_MANUFACTURING', 'LOCAL_VALUE_ADDED')),
  purpose text not null check (purpose in ('EXPORT_SUBSIDY', 'PROCUREMENT', 'PREFERENCE', 'CUSTOMS_INCENTIVE', 'ASSEMBLY', 'ORIGIN')),
  method text not null check (method in ('COMPONENTS', 'VALUE_LESS_FOREIGN', 'VALUE_ADDED')),
  rule text check (length(rule) <= 500),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  product_value numeric(18, 4) check (product_value > 0),
  basis_value numeric(18, 4) check (basis_value > 0),
  above numeric(18, 4) not null default 0,
  below numeric(18, 4) not null default 0,
  pct numeric(9, 4),
  stated_pct numeric(9, 4) check (stated_pct between 0 and 100),
  document_no text check (length(document_no) <= 200),
  document_on date,
  valid_from date,
  valid_to date,
  status text not null default 'DRAFT' check (status in ('DRAFT', 'APPROVED', 'REPLACED', 'WITHDRAWN')),
  note text check (length(note) <= 2000),
  reason text check (length(reason) <= 2000),
  prepared_by uuid default auth.uid(),
  approved_by uuid,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, layer, content_no, version),
  check (valid_to >= valid_from),
  check (method <> 'VALUE_ADDED' or basis_value is not null and rule is not null),
  check (method <> 'VALUE_LESS_FOREIGN' or product_value is not null),
  check (layer not in ('ASSESSMENT', 'CERTIFICATE') or status not in ('APPROVED', 'REPLACED') or stated_pct is not null and document_no is not null and document_on is not null)
);
comment on table cst.ida_content is '[Local content of products|Customs|content_no|layer,item_code,measure,pct,stated_pct] Local content of a product. Four percentages (measure), three ways to work them out (method) and four layers: own CALCULATION, DECLARATION of the organization, ASSESSMENT of the authority, CERTIFICATE. pct = above / below x 100 as worked out from the lines; stated_pct = what the paper of the authority says. Neither ever replaces the other.';
create index ix_ida_content_item on cst.ida_content (tenant_id, item_code);
create index ix_ida_content_previous on cst.ida_content (previous_id);
create index ix_ida_content_source on cst.ida_content (source_id);
create index ix_ida_content_product on cst.ida_content (product_id);
create index ix_ida_content_recipe on cst.ida_content (recipe_id);
create index ix_ida_content_norm on cst.ida_content (norm_id);

create table cst.ida_content_line (
  id bigint generated always as identity primary key,
  content_id uuid not null references cst.ida_content (id),
  tenant_id uuid not null references core.organizations (organization_id),
  line_no integer not null check (line_no > 0),
  kind text not null check (kind in ('COMPONENT', 'SERVICE', 'MANUFACTURING')),
  item_code text,
  name text not null check (length(trim(name)) between 1 and 300),
  value numeric(18, 4) not null check (value > 0),
  supplier text check (length(supplier) <= 200),
  supplier_local boolean,
  made_in text check (made_in ~ '^[A-Z]{2}$'),
  local_pct numeric(9, 4) not null default 0 check (local_pct between 0 and 100),
  evidence text check (length(evidence) <= 500),
  in_basis boolean not null default true,
  left_out_why text check (length(left_out_why) <= 500),
  local_value numeric(18, 4) not null default 0,
  unique (content_id, line_no),
  check (local_pct = 0 or made_in is not distinct from 'EG' and evidence is not null),
  check (in_basis or left_out_why is not null)
);
comment on table cst.ida_content_line is '[Lines of local content|Customs|id|name,kind,value,local_pct] Components, services and own manufacturing of a product. Only what was made in Egypt and is proven counts as local: goods made abroad stay foreign also when a supplier in Egypt sold them.';

create trigger trg_10_append_only before update or delete on cst.ida_take_move for each row execute function goods_services.guard_append_only();

-- 5. What was approved stays as it is ------------------------------------------------------------------------------------------------------------------
create function cst.trg_ida_frozen() returns trigger language plpgsql set search_path = '' as $$
declare v_free text[] := array['status', 'reason', 'approved_by', 'approved_at', 'updated_at', 'acknowledged_no', 'acknowledged_on', 'follow_up_on', 'valid_to', 'last_day'];
begin
  if tg_op = 'DELETE' then raise exception 'This record is never deleted' using errcode = '42501'; end if;
  if old.status <> 'DRAFT' and to_jsonb(new) - v_free <> to_jsonb(old) - v_free then raise exception 'This is no draft any more. Make a new version.' using errcode = '42501'; end if;
  return new;
end $$;
create trigger trg_10_frozen before update or delete on cst.ida_licence for each row execute function cst.trg_ida_frozen();
create trigger trg_10_frozen before update or delete on cst.ida_need for each row execute function cst.trg_ida_frozen();
create trigger trg_10_frozen before update or delete on cst.ida_content for each row execute function cst.trg_ida_frozen();
create function cst.trg_ida_line_frozen() returns trigger language plpgsql set search_path = '' as $$
declare r jsonb := to_jsonb(coalesce(new, old)); v_status text;
begin
  if tg_table_name = 'ida_need_line' then select n.status into v_status from cst.ida_need n where n.id = (r ->> 'need_id')::uuid;
  else select c.status into v_status from cst.ida_content c where c.id = (r ->> 'content_id')::uuid; end if;
  if v_status <> 'DRAFT' then raise exception 'This is no draft any more. Make a new version.' using errcode = '42501'; end if;
  return coalesce(new, old);
end $$;
create trigger trg_10_frozen before insert or update or delete on cst.ida_need_line for each row execute function cst.trg_ida_line_frozen();
create trigger trg_10_frozen before insert or update or delete on cst.ida_content_line for each row execute function cst.trg_ida_line_frozen();

do $$
declare t text;
begin
  foreach t in array array['ida_licence', 'ida_event', 'ida_product', 'ida_product_code', 'ida_line', 'ida_capacity', 'ida_need', 'ida_need_line', 'ida_take', 'ida_take_move', 'ida_content', 'ida_content_line'] loop
    execute format('alter table cst.%I enable row level security', t);
    execute format('revoke all on cst.%I from public, anon, authenticated', t);
    execute format('grant select on cst.%I to authenticated', t);
    execute format('create policy tenant_read on cst.%I for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), ''{}''::uuid[])))', t);
    execute format('create policy "managers: read" on cst.%I as restrictive for select to authenticated using ((select public.fn_is_manager()))', t);
    execute format('create policy "modules of the person" on cst.%I as restrictive for select to authenticated using (not (select public.fn_my_module_off(''IDA'')))', t);
    perform audit.fn_attach(format('cst.%I', t)::regclass, '{}');
  end loop;
end $$;

-- 6. Who may work here, and what every record checks ----------------------------------------------------------------------------------------------------
create function cst.fn_ida_tenant() returns uuid language plpgsql set search_path = '' as $$
declare v_t uuid := cst.fn_manager_tenant();
begin
  if not public.fn_module_on(v_t, 'IDA') then raise exception 'This module is switched off for this organization. The Logistics Manager can switch it on in Settings.'; end if;
  return v_t;
end $$;
create function cst.fn_ida_site(p_tenant uuid, p_site text) returns text language plpgsql stable set search_path = '' as $$
begin
  if nullif(p_site, '') is null then return null; end if;
  if not exists (select 1 from goods_services.site x where x.organization_uid = core.tenant_org(p_tenant) and x.site_code = p_site) then raise exception 'Choose the factory'; end if;
  return p_site;
end $$;
-- The document of the authority has to be with a record before it counts
create function cst.fn_ida_has_paper(p_about uuid) returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from cst.paper f where f.about_id = p_about and f.removed_at is null and f.kind in ('DECISION', 'LICENCE', 'CERTIFICATE'))
$$;

create function public.fn_ida_licence_save(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_t uuid; v_id uuid := nullif(p ->> 'id', '')::uuid; v_prev uuid := nullif(p ->> 'previous_id', '')::uuid; l cst.ida_licence; b cst.ida_licence; v_no text := nullif(trim(p ->> 'licence_no'), ''); v_site text;
begin
  perform public.fn_need_module('IDA');
  v_t := cst.fn_ida_tenant(); v_site := cst.fn_ida_site(v_t, p ->> 'site_code');
  if v_no is null then raise exception 'Enter the number of the document'; end if;
  if v_id is null then
    if v_prev is not null then
      select * into b from cst.ida_licence where id = v_prev and tenant_id = v_t;
      if b.id is null or b.status not in ('ACTIVE', 'SUSPENDED') then raise exception 'Only a document that holds can be amended or renewed'; end if;
      if coalesce(p ->> 'change_kind', '') not in ('AMENDMENT', 'RENEWAL') then raise exception 'Choose amendment or renewal'; end if;
    end if;
    insert into cst.ida_licence (tenant_id, kind, licence_no, version, previous_id, change_kind)
      values (v_t, coalesce(b.kind, p ->> 'kind'), v_no, coalesce((select max(x.version) + 1 from cst.ida_licence x where b.id is not null and x.tenant_id = v_t and x.kind = b.kind and x.licence_no = v_no), b.version + 1, 1), b.id, case when b.id is not null then p ->> 'change_kind' end) returning id into v_id;
  end if;
  select * into l from cst.ida_licence where id = v_id and tenant_id = v_t for update;
  if l.id is null then raise exception 'Document not found'; end if;
  if l.status <> 'DRAFT' then raise exception 'This is no draft any more. Make a new version.'; end if;
  update cst.ida_licence set licence_no = v_no, site_code = v_site, authority = nullif(trim(p ->> 'authority'), ''), activity = nullif(trim(p ->> 'activity'), ''), conditions = nullif(trim(p ->> 'conditions'), ''),
    issued_on = nullif(p ->> 'issued_on', '')::date, valid_from = nullif(p ->> 'valid_from', '')::date, valid_to = nullif(p ->> 'valid_to', '')::date, follow_up_on = nullif(p ->> 'follow_up_on', '')::date, prepared_by = auth.uid(), updated_at = now() where id = v_id;
  return v_id;
exception
  when unique_violation then raise exception 'You already have a document with this number';
  when not_null_violation then raise exception 'Choose the kind of document';
end $$;

create function public.fn_ida_licence_step(p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v_t uuid; l cst.ida_licence; act text := p ->> 'action'; v_note text := nullif(trim(p ->> 'note'), '');
begin
  perform public.fn_need_module('IDA');
  v_t := cst.fn_ida_tenant();
  select * into l from cst.ida_licence where id = nullif(p ->> 'id', '')::uuid and tenant_id = v_t for update;
  if l.id is null then raise exception 'Document not found'; end if;
  if not coalesce(case act when 'APPROVE' then l.status = 'DRAFT' when 'WITHDRAW' then l.status = 'DRAFT' when 'SUSPEND' then l.status = 'ACTIVE' when 'RESUME' then l.status = 'SUSPENDED' when 'END' then l.status in ('ACTIVE', 'SUSPENDED') end, false) then
    raise exception 'This step is not possible now. Open the document again: it may have changed.'; end if;
  if act <> 'APPROVE' and v_note is null then raise exception 'Enter the reason'; end if;
  if act = 'APPROVE' then
    if l.issued_on is null or l.valid_from is null then raise exception 'Enter when the document was issued and from which day it holds'; end if;
    if not cst.fn_ida_has_paper(l.id) then raise exception 'Add the document of the authority first'; end if;
    perform cst.fn_two_people(v_t, l.prepared_by);
    update cst.ida_licence set status = 'REPLACED', valid_to = case when valid_from < l.valid_from then least(coalesce(valid_to, 'infinity'), l.valid_from - 1) else valid_to end, updated_at = now() where id = l.previous_id and status in ('ACTIVE', 'SUSPENDED');
    if not found and l.previous_id is not null then raise exception 'The version before was changed. Make the amendment again.'; end if;
    update cst.ida_product set licence_id = l.id where licence_id = l.previous_id;
    update cst.ida_licence set status = 'ACTIVE', approved_by = auth.uid(), approved_at = now(), updated_at = now() where id = l.id;
  else
    update cst.ida_licence set status = case act when 'WITHDRAW' then 'WITHDRAWN' when 'SUSPEND' then 'SUSPENDED' when 'RESUME' then 'ACTIVE' else 'ENDED' end, reason = v_note, updated_at = now() where id = l.id;
  end if;
end $$;

create function public.fn_ida_event_save(p jsonb) returns bigint language plpgsql security definer set search_path = '' as $$
declare v_t uuid; v_licence uuid := nullif(p ->> 'licence_id', '')::uuid; v_day date := cst.fn_day(p ->> 'happened_on'); v_id bigint := nullif(p ->> 'id', '')::bigint;
begin
  perform public.fn_need_module('IDA');
  v_t := cst.fn_ida_tenant();
  if v_id is not null then
    update cst.ida_event set done_on = v_day where id = v_id and tenant_id = v_t and next_on is not null and done_on is null;
    if not found then raise exception 'There is nothing left to do here'; end if;
    return v_id;
  end if;
  if v_licence is not null and not exists (select 1 from cst.ida_licence l where l.id = v_licence and l.tenant_id = v_t) then raise exception 'Document not found'; end if;
  if coalesce(p ->> 'kind', '') not in ('INSPECTION', 'LETTER_IN', 'LETTER_OUT', 'REQUEST', 'OTHER') then raise exception 'Choose what happened'; end if;
  if nullif(trim(p ->> 'result'), '') is null then raise exception 'Write down what was said or found'; end if;
  if nullif(p ->> 'next_on', '')::date < v_day then raise exception 'The answer cannot be due before the event'; end if;
  insert into cst.ida_event (tenant_id, licence_id, kind, happened_on, reference, result, next_on) values (v_t, v_licence, p ->> 'kind', v_day, nullif(trim(p ->> 'reference'), ''), trim(p ->> 'result'), nullif(p ->> 'next_on', '')::date) returning id into v_id;
  return v_id;
end $$;

-- 7. Products, lines, capacity ------------------------------------------------------------------------------------------------------------------------
create function public.fn_ida_product_save(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_t uuid; v_id uuid := nullif(p ->> 'id', '')::uuid; v_licence uuid := nullif(p ->> 'licence_id', '')::uuid; v_site text; x jsonb; v_item text; v_other text; v_units numeric;
begin
  perform public.fn_need_module('IDA');
  v_t := cst.fn_ida_tenant(); v_site := cst.fn_ida_site(v_t, p ->> 'site_code');
  if nullif(trim(p ->> 'product_no'), '') is null or nullif(trim(p ->> 'name'), '') is null or nullif(trim(p ->> 'uom'), '') is null then raise exception 'Enter number, name and unit of the product as they are registered'; end if;
  if v_licence is not null and not exists (select 1 from cst.ida_licence l where l.id = v_licence and l.tenant_id = v_t and l.kind in ('INDUSTRIAL_REGISTER', 'OPERATING_LICENCE')) then raise exception 'Choose the industrial register or the operating licence'; end if;
  if v_id is null then insert into cst.ida_product (tenant_id, product_no, name, uom) values (v_t, trim(p ->> 'product_no'), trim(p ->> 'name'), trim(p ->> 'uom')) returning id into v_id; end if;
  update cst.ida_product set product_no = trim(p ->> 'product_no'), name = trim(p ->> 'name'), model = nullif(trim(p ->> 'model'), ''), uom = trim(p ->> 'uom'), site_code = v_site, licence_id = v_licence, ended_on = nullif(p ->> 'ended_on', '')::date,
    updated_by = auth.uid(), updated_at = now() where id = v_id and tenant_id = v_t;
  if not found then raise exception 'Product not found'; end if;
  delete from cst.ida_product_code where product_id = v_id;
  for x in select value from jsonb_array_elements(coalesce(p -> 'goods', '[]')) loop
    v_item := x ->> 'item_code'; v_units := nullif(x ->> 'units', '')::numeric;
    if not exists (select 1 from goods_services.goods_services g where g.organization_uid = core.tenant_org(v_t) and g.item_code = v_item) then raise exception 'Choose the goods'; end if;
    if coalesce(v_units, 0) <= 0 then raise exception 'Enter how many units of the product % holds', v_item; end if;
    -- the same production must not fill two registered products
    select q.product_no into v_other from cst.ida_product_code c join cst.ida_product q on q.id = c.product_id where c.tenant_id = v_t and c.item_code = v_item and q.id <> v_id and q.ended_on is null and (q.site_code is null or v_site is null or q.site_code = v_site) limit 1;
    if v_other is not null then raise exception '% already belongs to the registered product %', v_item, v_other; end if;
    insert into cst.ida_product_code (tenant_id, product_id, item_code, units) values (v_t, v_id, v_item, v_units);
  end loop;
  return v_id;
exception when unique_violation then raise exception 'This number or these goods are there twice';
end $$;

create function public.fn_ida_line_save(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_t uuid; v_id uuid := nullif(p ->> 'id', '')::uuid; v_site text;
begin
  perform public.fn_need_module('IDA');
  v_t := cst.fn_ida_tenant(); v_site := cst.fn_ida_site(v_t, p ->> 'site_code');
  if nullif(trim(p ->> 'line_no'), '') is null or nullif(trim(p ->> 'name'), '') is null then raise exception 'Enter number and name of the line'; end if;
  if v_id is null then insert into cst.ida_line (tenant_id, line_no, name) values (v_t, trim(p ->> 'line_no'), trim(p ->> 'name')) returning id into v_id; end if;
  update cst.ida_line set line_no = trim(p ->> 'line_no'), name = trim(p ->> 'name'), site_code = v_site, ended_on = nullif(p ->> 'ended_on', '')::date, updated_by = auth.uid(), updated_at = now() where id = v_id and tenant_id = v_t;
  if not found then raise exception 'Production line not found'; end if;
  return v_id;
exception when unique_violation then raise exception 'You already have a production line with this number';
end $$;

create function public.fn_ida_capacity_save(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_t uuid; v_id uuid; v_kind text := p ->> 'kind'; v_product uuid := nullif(p ->> 'product_id', '')::uuid; v_line uuid := nullif(p ->> 'line_id', '')::uuid; v_q numeric := nullif(p ->> 'qty', '')::numeric; v_year integer := nullif(p ->> 'year', '')::integer; v_paper text := nullif(trim(p ->> 'evidence'), '');
begin
  perform public.fn_need_module('IDA');
  v_t := cst.fn_ida_tenant();
  if coalesce(v_kind, '') not in ('LICENSED', 'REGISTERED', 'INSTALLED', 'DESIGNED', 'PRACTICAL', 'PLANNED') then raise exception 'Choose the kind of capacity'; end if;
  if not exists (select 1 from cst.ida_product x where x.id = v_product and x.tenant_id = v_t) then raise exception 'Choose the registered product'; end if;
  if v_kind in ('LICENSED', 'REGISTERED') then
    v_line := null;
    if v_paper is null then raise exception 'Enter the document that states this capacity'; end if;
  elsif not exists (select 1 from cst.ida_line x where x.id = v_line and x.tenant_id = v_t) then raise exception 'Choose the production line'; end if;
  if v_year is null or v_year not between 2000 and 2100 then raise exception 'Enter the year'; end if;
  if coalesce(v_q, -1) < 0 or v_q = 0 and v_kind <> 'PLANNED' then raise exception 'Quantity must be more than 0'; end if;
  insert into cst.ida_capacity as x (tenant_id, product_id, line_id, kind, qty, year, evidence) values (v_t, v_product, v_line, v_kind, v_q, v_year, v_paper)
    on conflict (tenant_id, product_id, line_id, kind, year) do update set qty = excluded.qty, evidence = excluded.evidence, updated_by = auth.uid(), updated_at = now() returning x.id into v_id;
  return v_id;
end $$;

-- What holds in a year for each product on each line. used_pct is the whole line: the shares of all its products added up.
create function cst.fn_ida_line_year(p_tenant uuid, p_year integer) returns table (line_id uuid, product_id uuid, installed numeric, designed numeric, practical numeric, planned numeric, used_pct numeric, available numeric) language sql stable set search_path = '' as $$
  with v as (
    select distinct on (c.line_id, c.product_id, c.kind) c.line_id, c.product_id, c.kind, c.qty from cst.ida_capacity c join cst.ida_line l on l.id = c.line_id join cst.ida_product q on q.id = c.product_id
    where c.tenant_id = p_tenant and (case c.kind when 'PLANNED' then c.year = p_year else c.year <= p_year end) and coalesce(l.ended_on, 'infinity') >= make_date(p_year, 1, 1) and coalesce(q.ended_on, 'infinity') >= make_date(p_year, 1, 1)
    order by c.line_id, c.product_id, c.kind, c.year desc),
  w as (select v.line_id, v.product_id, max(v.qty) filter (where v.kind = 'INSTALLED') as installed, max(v.qty) filter (where v.kind = 'DESIGNED') as designed, max(v.qty) filter (where v.kind = 'PRACTICAL') as practical, max(v.qty) filter (where v.kind = 'PLANNED') as planned from v group by 1, 2),
  u as (select w.line_id, sum(coalesce(w.planned, 0) * 100 / coalesce(w.practical, w.designed, w.installed)) as pct, bool_or(w.planned > 0 and coalesce(w.practical, w.designed, w.installed) is null) as unknown from w group by 1)
  select w.line_id, w.product_id, w.installed, w.designed, w.practical, w.planned, case when not u.unknown then round(coalesce(u.pct, 0), 4) end,
    case when not u.unknown then round(coalesce(w.practical, w.designed, w.installed) * greatest(100 - coalesce(u.pct, 0), 0) / 100, 4) end from w join u on u.line_id = w.line_id
$$;
comment on function cst.fn_ida_line_year(uuid, integer) is 'available = what this product could still get when it takes all the free time of the line. Two products of one line cannot both have it.';

create function public.fn_ida_capacity(p_year integer) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_t uuid := public.current_tenant_id();
begin
  perform public.fn_need_module('IDA');
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not public.fn_is_manager() then raise exception 'This page is for the Logistics Manager and admins.' using errcode = '42501'; end if;
  if p_year is null or p_year not between 2000 and 2100 then raise exception 'Enter the year'; end if;
  return jsonb_build_object(
    'products', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'product_no', q.product_no, 'name', q.name, 'uom', q.uom, 'site_code', q.site_code, 'licensed', a.licensed, 'registered', a.registered, 'planned', a.planned, 'actual', a.actual,
        'over', a.actual > least(a.licensed, a.registered) or a.planned > least(a.licensed, a.registered)) order by q.product_no)
      from cst.ida_product q cross join lateral (select
        (select c.qty from cst.ida_capacity c where c.product_id = q.id and c.kind = 'LICENSED' and c.year <= p_year order by c.year desc limit 1) as licensed,
        (select c.qty from cst.ida_capacity c where c.product_id = q.id and c.kind = 'REGISTERED' and c.year <= p_year order by c.year desc limit 1) as registered,
        (select sum(y.planned) from cst.fn_ida_line_year(v_t, p_year) y where y.product_id = q.id) as planned,
        (select coalesce(sum(o.produced * g.units), 0) from cst.fn_made(v_t) o join cst.ida_product_code g on g.product_id = q.id and g.item_code = o.item_code
          where o.status = 'FINISHED' and extract(year from o.finished_on) = p_year and (q.site_code is null or o.site_code is null or o.site_code = q.site_code)) as actual) a
      where q.tenant_id = v_t and coalesce(q.ended_on, 'infinity') >= make_date(p_year, 1, 1)), '[]'),
    'lines', coalesce((select jsonb_agg(to_jsonb(y) || jsonb_build_object('line_no', l.line_no, 'name', l.name, 'site_code', l.site_code, 'product_no', q.product_no, 'product', q.name, 'uom', q.uom, 'shared', count_of.n > 1) order by l.line_no, q.product_no)
      from cst.fn_ida_line_year(v_t, p_year) y join cst.ida_line l on l.id = y.line_id join cst.ida_product q on q.id = y.product_id cross join lateral (select count(*) as n from cst.fn_ida_line_year(v_t, p_year) z where z.line_id = y.line_id) count_of), '[]'));
end $$;

-- 8. Importation requirements -------------------------------------------------------------------------------------------------------------------------
create function cst.fn_ida_norm(p_tenant uuid, p_item text, p_site text, p_day date) returns setof cst.norm language sql stable set search_path = '' as $$
  select n.* from cst.norm n where n.tenant_id = p_tenant and n.item_code = p_item and n.layer in ('ACCEPTED', 'STANDARD') and n.status = 'APPROVED' and n.valid_from <= p_day and coalesce(n.valid_to, 'infinity') >= p_day
    and (n.site_code is null or n.site_code is not distinct from p_site) order by n.layer, n.site_code is null, n.valid_from desc limit 1
$$;
comment on function cst.fn_ida_norm(uuid, text, text, date) is 'The consumption figures that count for a product on a day: those accepted by the Industrial Control Authority before the own standard, those of the factory before the general ones';

-- Planned production, exploded into its materials: a part that is made in-house gives way to its own materials
create function public.fn_ida_plan(p jsonb) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_t uuid := public.current_tenant_id(); v_co text; v_day date := coalesce(nullif(p ->> 'first_day', '')::date, current_date); v_site text := nullif(p ->> 'site_code', '');
begin
  perform public.fn_need_module('IDA');
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not public.fn_is_manager() then raise exception 'This page is for the Logistics Manager and admins.' using errcode = '42501'; end if;
  v_co := core.tenant_org(v_t);
  return (with recursive r as (
      select x ->> 'item_code' as code, (x ->> 'qty')::numeric as qty, x ->> 'item_code' as product, null::text as figures, 0 as depth, array[x ->> 'item_code'] as path from jsonb_array_elements(coalesce(p -> 'plan', '[]')) x where nullif(x ->> 'qty', '')::numeric > 0
      union all
      select l.item_code, a.gross, r.product, n.layer || ' ' || n.norm_no || ' v' || n.version, r.depth + 1, r.path || l.item_code from r cross join lateral cst.fn_ida_norm(v_t, r.code, v_site, v_day) n join cst.norm_line l on l.norm_id = n.id
        cross join lateral cst.fn_norm_need(v_co, l, n.basis_qty, r.qty) a where r.depth < 10 and not l.item_code = any (r.path)),
    leaf as (select r.* from r where r.depth > 0 and not exists (select 1 from cst.fn_ida_norm(v_t, r.code, v_site, v_day)))
    select jsonb_build_object(
      'lines', coalesce((select jsonb_agg(z.line order by z.code) from (select f.code, jsonb_build_object('item_code', f.code, 'description', min(g.description), 'uom', min(g.base_uom), 'gross', round(sum(f.qty), 6),
          'parts', jsonb_agg(jsonb_build_object('product', f.product, 'qty', round(f.qty, 6), 'figures', f.figures) order by f.product)) as line from leaf f left join goods_services.goods_services g on g.organization_uid = v_co and g.item_code = f.code group by f.code) z), '[]'),
      'without', coalesce((select jsonb_agg(distinct r.code) from r where r.depth = 0 and not exists (select 1 from cst.fn_ida_norm(v_t, r.code, v_site, v_day))), '[]')));
end $$;

create function cst.fn_ida_need_lines_set(n cst.ida_need, p_lines jsonb) returns void language plpgsql set search_path = '' as $$
declare l jsonb; i integer := 0; v_uom text; v_gross numeric; v_buy numeric; v_import numeric; v_q numeric;
begin
  delete from cst.ida_need_line where need_id = n.id;
  if jsonb_array_length(coalesce(p_lines, '[]')) = 0 then raise exception 'Add at least one material'; end if;
  for l in select value from jsonb_array_elements(p_lines) loop
    i := i + 1;
    select g.base_uom into v_uom from goods_services.goods_services g where g.organization_uid = core.tenant_org(n.tenant_id) and g.item_code = l ->> 'item_code';
    if v_uom is null then raise exception 'Line %: choose the material', i; end if;
    v_gross := case when n.layer <> 'APPROVED' then nullif(l ->> 'gross', '')::numeric end; v_buy := null; v_import := null;
    if v_gross is not null then
      v_buy := greatest(v_gross + coalesce(nullif(l ->> 'closing', '')::numeric, 0) - coalesce(nullif(l ->> 'opening', '')::numeric, 0) - coalesce(nullif(l ->> 'incoming', '')::numeric, 0), 0);
      v_import := greatest(v_buy - case when coalesce((l ->> 'local_counted')::boolean, false) then 0 else coalesce(nullif(l ->> 'local_qty', '')::numeric, 0) end, 0);
    end if;
    -- the own requirement is what comes out; what is asked for or authorised is what the paper says
    v_q := case when n.layer = 'INTERNAL' and v_gross is not null then v_import else coalesce(nullif(l ->> 'qty', '')::numeric, v_import) end;
    if coalesce(v_q, 0) <= 0 then raise exception 'Line %: nothing of % has to be imported. Take the line out or enter a quantity.', i, l ->> 'item_code'; end if;
    insert into cst.ida_need_line (need_id, tenant_id, line_no, category, item_code, uom, parts, gross, closing, opening, incoming, local_qty, local_counted, net_procurement, net_import, qty, value, currency)
      values (n.id, n.tenant_id, i, l ->> 'category', l ->> 'item_code', v_uom, coalesce(l -> 'parts', '[]'), v_gross, coalesce(nullif(l ->> 'closing', '')::numeric, 0), coalesce(nullif(l ->> 'opening', '')::numeric, 0), coalesce(nullif(l ->> 'incoming', '')::numeric, 0),
        coalesce(nullif(l ->> 'local_qty', '')::numeric, 0), coalesce((l ->> 'local_counted')::boolean, false), v_buy, v_import, v_q, nullif(l ->> 'value', '')::numeric, case when nullif(l ->> 'value', '') is not null then upper(trim(l ->> 'currency')) end);
  end loop;
exception
  when unique_violation then raise exception 'A material is there twice';
  when not_null_violation then raise exception 'Line %: choose what the material is for', i;
end $$;

create function public.fn_ida_need_save(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_t uuid; v_id uuid := nullif(p ->> 'id', '')::uuid; v_prev uuid := nullif(p ->> 'previous_id', '')::uuid; v_source uuid := nullif(p ->> 'source_id', '')::uuid; v_layer text := p ->> 'layer'; v_no text := nullif(trim(p ->> 'need_no'), ''); v_version integer := 1; n cst.ida_need; s cst.ida_need; v_site text;
begin
  perform public.fn_need_module('IDA');
  v_t := cst.fn_ida_tenant(); v_site := cst.fn_ida_site(v_t, p ->> 'site_code');
  if coalesce(v_layer, '') not in ('INTERNAL', 'SUBMITTED', 'APPROVED') then raise exception 'Choose whose figures these are'; end if;
  if nullif(p ->> 'first_day', '') is null or nullif(p ->> 'last_day', '') is null or (p ->> 'first_day')::date > (p ->> 'last_day')::date then raise exception 'Enter the first and the last day'; end if;
  if v_source is not null and not exists (select 1 from cst.ida_need x where x.id = v_source and x.tenant_id = v_t and x.layer = (case v_layer when 'SUBMITTED' then 'INTERNAL' when 'APPROVED' then 'SUBMITTED' end) and x.status not in ('DRAFT', 'WITHDRAWN')) then
    raise exception 'Choose an approved requirement of the organization, or a submission that was sent'; end if;
  if v_id is null then
    if v_prev is not null then
      select * into s from cst.ida_need x where x.id = v_prev and x.tenant_id = v_t and x.layer = v_layer;
      if s.id is null then raise exception 'The version before was not found'; end if;
      v_no := s.need_no; v_version := (select max(x.version) + 1 from cst.ida_need x where x.tenant_id = v_t and x.layer = v_layer and x.need_no = v_no);
    end if;
    if v_no is null then select case v_layer when 'INTERNAL' then 'REQ-' when 'SUBMITTED' then 'SUB-' else 'APP-' end || (count(distinct x.need_no) + 1) into v_no from cst.ida_need x where x.tenant_id = v_t and x.layer = v_layer; end if;
    insert into cst.ida_need (tenant_id, layer, need_no, version, previous_id, first_day, last_day) values (v_t, v_layer, v_no, v_version, v_prev, (p ->> 'first_day')::date, (p ->> 'last_day')::date) returning id into v_id;
  end if;
  select * into n from cst.ida_need x where x.id = v_id and x.tenant_id = v_t for update;
  if n.id is null then raise exception 'Requirement not found'; end if;
  if n.status <> 'DRAFT' then raise exception 'This is no draft any more. Make a new version.'; end if;
  if n.layer <> v_layer then raise exception 'The layer of the figures stays'; end if;
  update cst.ida_need set site_code = v_site, source_id = v_source, first_day = (p ->> 'first_day')::date, last_day = (p ->> 'last_day')::date, plan = coalesce(p -> 'plan', '[]'), application_no = nullif(trim(p ->> 'application_no'), ''), submitted_on = nullif(p ->> 'submitted_on', '')::date,
    document_no = nullif(trim(p ->> 'document_no'), ''), document_on = nullif(p ->> 'document_on', '')::date, invoice_no = nullif(trim(p ->> 'invoice_no'), ''), binding = coalesce((p ->> 'binding')::boolean, true), conditions = nullif(trim(p ->> 'conditions'), ''),
    note = nullif(trim(p ->> 'note'), ''), prepared_by = auth.uid(), updated_at = now() where id = v_id returning * into n;
  perform cst.fn_ida_need_lines_set(n, p -> 'lines');
  return v_id;
exception when unique_violation then raise exception 'You already have figures with this number';
end $$;

create function public.fn_ida_need_step(p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v_t uuid; n cst.ida_need; act text := p ->> 'action'; v_note text := nullif(trim(p ->> 'note'), '');
begin
  perform public.fn_need_module('IDA');
  v_t := cst.fn_ida_tenant();
  select * into n from cst.ida_need where id = nullif(p ->> 'id', '')::uuid and tenant_id = v_t for update;
  if n.id is null then raise exception 'Requirement not found'; end if;
  if not coalesce(case act when 'APPROVE' then n.layer <> 'SUBMITTED' and n.status = 'DRAFT' when 'SEND' then n.layer = 'SUBMITTED' and n.status = 'DRAFT' when 'ACKNOWLEDGE' then n.status = 'SENT' when 'REFUSED' then n.status in ('SENT', 'ACKNOWLEDGED')
      when 'WITHDRAW' then n.status in ('DRAFT', 'APPROVED', 'SENT', 'ACKNOWLEDGED') end, false) then raise exception 'This step is not possible now. Open the requirement again: it may have changed.'; end if;
  if act in ('REFUSED', 'WITHDRAW') and v_note is null then raise exception 'Enter the reason'; end if;
  if act = 'APPROVE' then
    if n.layer = 'APPROVED' then
      if n.document_no is null or n.document_on is null then raise exception 'Enter the number and the day of the document of the authority'; end if;
      if not cst.fn_ida_has_paper(n.id) then raise exception 'Add the document of the authority first'; end if;
      if n.previous_id is not null and exists (select 1 from cst.ida_take k join cst.ida_need_line l on l.id = k.line_id where l.need_id = n.previous_id and k.stage in ('RESERVED', 'SHIPPED', 'DECLARED')) then raise exception 'Quantities of the version before are still on their way. Finish or release them first.'; end if;
    end if;
    perform cst.fn_two_people(v_t, n.prepared_by);
    update cst.ida_need set status = 'REPLACED', updated_at = now() where id = n.previous_id and status = 'APPROVED';
    update cst.ida_need set status = 'APPROVED', approved_by = auth.uid(), approved_at = now(), updated_at = now() where id = n.id;
    if n.layer = 'APPROVED' then update cst.ida_need set status = 'ANSWERED', updated_at = now() where id = n.source_id and status in ('SENT', 'ACKNOWLEDGED'); end if;
  elsif act = 'SEND' then
    if n.application_no is null or n.submitted_on is null then raise exception 'Enter the number and the day of the application'; end if;
    update cst.ida_need set status = 'SENT', approved_by = auth.uid(), approved_at = now(), updated_at = now() where id = n.id;
  elsif act = 'ACKNOWLEDGE' then
    if nullif(trim(p ->> 'reference'), '') is null then raise exception 'Enter the number of the paper'; end if;
    update cst.ida_need set status = 'ACKNOWLEDGED', acknowledged_no = trim(p ->> 'reference'), acknowledged_on = cst.fn_day(p ->> 'day'), updated_at = now() where id = n.id;
  else
    if act = 'WITHDRAW' and exists (select 1 from cst.ida_take k join cst.ida_need_line l on l.id = k.line_id where l.need_id = n.id and k.stage <> 'RELEASED') then raise exception 'Quantities of this approval are in use. Release them first.'; end if;
    update cst.ida_need set status = case act when 'REFUSED' then 'REFUSED' else 'WITHDRAWN' end, reason = v_note, updated_at = now() where id = n.id;
  end if;
end $$;

-- What is still free of an approved line. A quantity used under the version before still counts.
create function cst.fn_ida_free(p_line bigint) returns table (used numeric, reserved numeric, free numeric, value_used numeric) language sql stable set search_path = '' as $$
  with recursive v as (select n.id, n.previous_id from cst.ida_need_line l join cst.ida_need n on n.id = l.need_id where l.id = p_line union all select n.id, n.previous_id from v join cst.ida_need n on n.id = v.previous_id)
  select coalesce(sum(k.qty) filter (where k.stage = 'USED'), 0), coalesce(sum(k.qty) filter (where k.stage in ('RESERVED', 'SHIPPED', 'DECLARED')), 0),
    (select l.qty from cst.ida_need_line l where l.id = p_line) - coalesce(sum(k.qty) filter (where k.stage <> 'RELEASED'), 0), coalesce(sum(k.value) filter (where k.stage <> 'RELEASED'), 0)
  from cst.ida_take k join cst.ida_need_line x on x.id = k.line_id where x.need_id in (select v.id from v) and x.item_code = (select l.item_code from cst.ida_need_line l where l.id = p_line)
$$;

create function public.fn_ida_take_save(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_t uuid; l cst.ida_need_line; n cst.ida_need; f record; v_id uuid; v_q numeric := nullif(p ->> 'qty', '')::numeric; v_value numeric := nullif(p ->> 'value', '')::numeric; v_ref text := nullif(trim(p ->> 'reference'), ''); v_day date := cst.fn_day(p ->> 'day');
begin
  perform public.fn_need_module('IDA');
  v_t := cst.fn_ida_tenant();
  select * into l from cst.ida_need_line where id = nullif(p ->> 'line_id', '')::bigint and tenant_id = v_t;
  select * into n from cst.ida_need where id = l.need_id for update;
  if n.id is null or n.layer <> 'APPROVED' or n.status <> 'APPROVED' then raise exception 'Choose an approval of the authority that holds'; end if;
  if v_day not between n.first_day and n.last_day then raise exception 'This approval holds from % to %', n.first_day, n.last_day; end if;
  if coalesce(v_q, 0) <= 0 then raise exception 'Quantity must be more than 0'; end if;
  if v_ref is null then raise exception 'Enter the purchase order or another reference'; end if;
  if n.invoice_no is not null and n.invoice_no is distinct from nullif(trim(p ->> 'invoice_no'), '') then raise exception 'This approval counts for invoice % only', n.invoice_no; end if;
  select * into f from cst.fn_ida_free(l.id);
  if n.binding and v_q > f.free then raise exception 'Only % of % is still free in this approval', trim_scale(greatest(f.free, 0)), l.item_code using errcode = '23514'; end if;
  if n.binding and l.value is not null and v_value is null then raise exception 'This approval has a limit in %. Enter the value.', l.currency; end if;
  if n.binding and f.value_used + v_value > l.value then raise exception 'Only % % is still free in this approval', trim_scale(greatest(l.value - f.value_used, 0)), l.currency using errcode = '23514'; end if;
  insert into cst.ida_take (tenant_id, line_id, stage, qty, value, reference) values (v_t, l.id, 'RESERVED', v_q, v_value, v_ref) returning id into v_id;
  insert into cst.ida_take_move (tenant_id, take_id, to_stage, qty, happened_on, reference, note) values (v_t, v_id, 'RESERVED', v_q, v_day, v_ref, nullif(trim(p ->> 'note'), ''));
  return v_id;
end $$;

create function public.fn_ida_take_step(p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v_t uuid; k cst.ida_take; act text := p ->> 'action'; v_to text; v_q numeric; v_note text := nullif(trim(p ->> 'note'), ''); v_ref text := nullif(trim(p ->> 'reference'), ''); v_day date := cst.fn_day(p ->> 'day'); v_dl uuid := nullif(p ->> 'declaration_line_id', '')::uuid; d record; l cst.ida_need_line; v_value numeric; v_new uuid; v_icd text;
begin
  perform public.fn_need_module('IDA');
  v_t := cst.fn_ida_tenant();
  select * into k from cst.ida_take where id = nullif(p ->> 'id', '')::uuid and tenant_id = v_t for update;
  if k.id is null then raise exception 'Quantity not found'; end if;
  v_to := case when act = 'SHIP' and k.stage = 'RESERVED' then 'SHIPPED' when act = 'DECLARE' and k.stage in ('RESERVED', 'SHIPPED') then 'DECLARED' when act = 'USE' and k.stage = 'DECLARED' then 'USED'
    when act = 'BACK' then case k.stage when 'USED' then 'DECLARED' when 'DECLARED' then 'SHIPPED' when 'SHIPPED' then 'RESERVED' end when act = 'RELEASE' and k.stage in ('RESERVED', 'SHIPPED', 'DECLARED') then 'RELEASED' end;
  if v_to is null then raise exception 'This step is not possible now. Open the approval again: it may have changed.'; end if;
  if act in ('BACK', 'RELEASE') and v_note is null then raise exception 'Enter the reason'; end if;
  v_q := coalesce(nullif(p ->> 'qty', '')::numeric, k.qty);
  if v_q <= 0 or v_q > k.qty or act = 'BACK' and v_q <> k.qty then raise exception 'Enter a quantity up to %', trim_scale(k.qty); end if;
  select * into l from cst.ida_need_line where id = k.line_id;
  v_dl := case v_to when 'DECLARED' then coalesce(k.declaration_line_id, v_dl) when 'USED' then k.declaration_line_id end;
  if v_to in ('DECLARED', 'USED') then
    select x.item_code, x.quantity, x.uom, h.status, h.direction, h.declaration_no into d from cst.declaration_line x join cst.declaration h on h.id = x.declaration_id where x.id = v_dl and h.tenant_id = v_t for update of x;
    if d.item_code is null or d.direction <> 'IMPORT' or d.item_code <> l.item_code or d.status in ('CANCELLED', 'REJECTED') then raise exception 'Choose a line of an import declaration with %', l.item_code; end if;
    if v_to = 'USED' and act = 'USE' and d.status <> 'RELEASED' then raise exception 'Customs has not released declaration % yet', coalesce(d.declaration_no, '—'); end if;
    v_icd := d.declaration_no;
    -- one imported quantity uses an approval once
    if v_q + (select coalesce(sum(o.qty), 0) from cst.ida_take o where o.declaration_line_id = v_dl and o.stage in ('DECLARED', 'USED') and o.id <> k.id)
        > round(goods_services.convert_qty(core.tenant_org(v_t), l.item_code, coalesce(d.quantity, 0), coalesce(d.uom, l.uom), l.uom), 6) then
      raise exception 'More than this line of declaration % holds. An imported quantity uses an approval only once.', coalesce(d.declaration_no, '—') using errcode = '23514'; end if;
  end if;
  v_value := round(k.value * v_q / k.qty, 2);
  if v_q < k.qty then
    -- the rest stays where it was, as a quantity of its own
    insert into cst.ida_take (tenant_id, line_id, stage, qty, value, reference, declaration_line_id) values (v_t, k.line_id, k.stage, k.qty - v_q, k.value - v_value, k.reference, k.declaration_line_id) returning id into v_new;
    insert into cst.ida_take_move (tenant_id, take_id, from_stage, to_stage, qty, happened_on, reference, note) values (v_t, v_new, k.stage, k.stage, k.qty - v_q, v_day, k.reference, 'The rest of a quantity that was split');
  end if;
  update cst.ida_take set stage = v_to, qty = v_q, value = v_value, declaration_line_id = v_dl, updated_at = now() where id = k.id;
  insert into cst.ida_take_move (tenant_id, take_id, from_stage, to_stage, qty, happened_on, reference, note) values (v_t, k.id, k.stage, v_to, v_q, v_day, coalesce(v_ref, v_icd), v_note);
end $$;

-- 9. Local content ------------------------------------------------------------------------------------------------------------------------------------
-- COMPONENTS: local value of the components / all components of the basis. VALUE_LESS_FOREIGN: (product value - foreign value) / product value.
-- VALUE_ADDED: local services and own manufacturing / the basis that the rule defines.
create function cst.fn_ida_content_count(p_id uuid, out above numeric, out below numeric) language sql stable set search_path = '' as $$
  select case c.method when 'COMPONENTS' then coalesce(sum(l.local_value) filter (where l.kind = 'COMPONENT'), 0) when 'VALUE_LESS_FOREIGN' then c.product_value - coalesce(sum(l.value - l.local_value), 0) else coalesce(sum(l.local_value) filter (where l.kind <> 'COMPONENT'), 0) end,
    case c.method when 'COMPONENTS' then coalesce(sum(l.value) filter (where l.kind = 'COMPONENT'), 0) when 'VALUE_LESS_FOREIGN' then c.product_value else c.basis_value end
  from cst.ida_content c left join cst.ida_content_line l on l.content_id = c.id and l.in_basis where c.id = p_id group by c.id
$$;

create function cst.fn_ida_content_lines_set(c cst.ida_content, p_lines jsonb) returns void language plpgsql set search_path = '' as $$
declare l jsonb; i integer := 0; v_pct numeric; v_value numeric; v_name text; v_in boolean;
begin
  delete from cst.ida_content_line where content_id = c.id;
  if jsonb_array_length(coalesce(p_lines, '[]')) = 0 then raise exception 'Add at least one component, service or cost of manufacturing'; end if;
  for l in select value from jsonb_array_elements(p_lines) loop
    i := i + 1; v_value := nullif(l ->> 'value', '')::numeric; v_pct := coalesce(nullif(l ->> 'local_pct', '')::numeric, 0); v_in := coalesce((l ->> 'in_basis')::boolean, true);
    v_name := coalesce(nullif(trim(l ->> 'name'), ''), (select g.description from goods_services.goods_services g where g.organization_uid = core.tenant_org(c.tenant_id) and g.item_code = l ->> 'item_code'), nullif(l ->> 'item_code', ''));
    if v_name is null then raise exception 'Line %: enter a name', i; end if;
    if coalesce(v_value, 0) <= 0 then raise exception 'Line %: enter the value', i; end if;
    if v_pct < 0 or v_pct > 100 then raise exception 'Line %: enter a percentage between 0 and 100', i; end if;
    if v_pct > 0 and upper(l ->> 'made_in') is distinct from 'EG' then raise exception 'Line %: only what was made in Egypt is local. Goods made abroad stay foreign, also when a supplier in Egypt sold them.', i; end if;
    if v_pct > 0 and nullif(trim(l ->> 'evidence'), '') is null then raise exception 'Line %: enter the paper of the supplier that proves it', i; end if;
    if not v_in and nullif(trim(l ->> 'left_out_why'), '') is null then raise exception 'Line %: say why it does not count', i; end if;
    insert into cst.ida_content_line (content_id, tenant_id, line_no, kind, item_code, name, value, supplier, supplier_local, made_in, local_pct, evidence, in_basis, left_out_why, local_value)
      values (c.id, c.tenant_id, i, l ->> 'kind', nullif(l ->> 'item_code', ''), left(v_name, 300), v_value, nullif(trim(l ->> 'supplier'), ''), nullif(l ->> 'supplier_local', '')::boolean, nullif(upper(trim(l ->> 'made_in')), ''), v_pct, nullif(trim(l ->> 'evidence'), ''),
        v_in, case when not v_in then trim(l ->> 'left_out_why') end, round(v_value * v_pct / 100, 4));
  end loop;
exception when not_null_violation then raise exception 'Line %: choose component, service or manufacturing', i;
end $$;

create function public.fn_ida_content_save(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_t uuid; v_co text; v_id uuid := nullif(p ->> 'id', '')::uuid; v_prev uuid := nullif(p ->> 'previous_id', '')::uuid; v_source uuid := nullif(p ->> 'source_id', '')::uuid; v_layer text := p ->> 'layer'; v_no text := nullif(trim(p ->> 'content_no'), ''); v_version integer := 1; v_item text := p ->> 'item_code'; c cst.ida_content; s cst.ida_content; r record; v_site text;
begin
  perform public.fn_need_module('IDA');
  v_t := cst.fn_ida_tenant(); v_co := core.tenant_org(v_t); v_site := cst.fn_ida_site(v_t, p ->> 'site_code');
  if coalesce(v_layer, '') not in ('CALCULATION', 'DECLARATION', 'ASSESSMENT', 'CERTIFICATE') then raise exception 'Choose whose figures these are'; end if;
  if not exists (select 1 from goods_services.goods_services g where g.organization_uid = v_co and g.item_code = v_item) then raise exception 'Choose the product'; end if;
  if coalesce(p ->> 'measure', '') = '' or coalesce(p ->> 'purpose', '') = '' or coalesce(p ->> 'method', '') = '' then raise exception 'Choose the percentage, its purpose and how it is worked out'; end if;
  if p ->> 'method' = 'VALUE_LESS_FOREIGN' and coalesce(nullif(p ->> 'product_value', '')::numeric, 0) <= 0 then raise exception 'Enter the value of the product'; end if;
  if p ->> 'method' = 'VALUE_ADDED' and (coalesce(nullif(p ->> 'basis_value', '')::numeric, 0) <= 0 or nullif(trim(p ->> 'rule'), '') is null) then raise exception 'Enter the basis and the rule that defines it'; end if;
  if v_source is not null and not exists (select 1 from cst.ida_content x where x.id = v_source and x.tenant_id = v_t and x.item_code = v_item and x.measure = p ->> 'measure' and x.status in ('APPROVED', 'REPLACED')
      and x.layer = any (case v_layer when 'DECLARATION' then array['CALCULATION'] when 'ASSESSMENT' then array['DECLARATION'] when 'CERTIFICATE' then array['DECLARATION', 'ASSESSMENT'] else '{}'::text[] end)) then raise exception 'Choose the approved figures that this one follows'; end if;
  if v_id is null then
    if v_prev is not null then
      select * into s from cst.ida_content x where x.id = v_prev and x.tenant_id = v_t and x.layer = v_layer and x.item_code = v_item;
      if s.id is null then raise exception 'The version before was not found'; end if;
      v_no := s.content_no; v_version := (select max(x.version) + 1 from cst.ida_content x where x.tenant_id = v_t and x.layer = v_layer and x.content_no = v_no);
    end if;
    if v_no is null then select 'LC-' || (count(distinct x.content_no) + 1) into v_no from cst.ida_content x where x.tenant_id = v_t and x.layer = v_layer; end if;
    insert into cst.ida_content (tenant_id, layer, content_no, version, previous_id, item_code, measure, purpose, method, currency, product_value, basis_value, rule)
      values (v_t, v_layer, v_no, v_version, v_prev, v_item, p ->> 'measure', p ->> 'purpose', p ->> 'method', upper(trim(coalesce(p ->> 'currency', 'EGP'))), nullif(p ->> 'product_value', '')::numeric, nullif(p ->> 'basis_value', '')::numeric, nullif(trim(p ->> 'rule'), '')) returning id into v_id;
  end if;
  select * into c from cst.ida_content x where x.id = v_id and x.tenant_id = v_t for update;
  if c.id is null then raise exception 'Figures not found'; end if;
  if c.status <> 'DRAFT' then raise exception 'This is no draft any more. Make a new version.'; end if;
  if c.layer <> v_layer then raise exception 'The layer of the figures stays'; end if;
  update cst.ida_content set item_code = v_item, site_code = v_site, source_id = v_source, measure = p ->> 'measure', purpose = p ->> 'purpose', method = p ->> 'method', rule = nullif(trim(p ->> 'rule'), ''), currency = upper(trim(coalesce(p ->> 'currency', 'EGP'))),
    product_id = (select q.id from cst.ida_product q join cst.ida_product_code g on g.product_id = q.id where q.tenant_id = v_t and g.item_code = v_item and q.ended_on is null and (q.site_code is null or q.site_code is not distinct from v_site) order by q.site_code is null limit 1),
    recipe_id = (select x.recipe_id from goods_services.recipe x where x.organization_uid = v_co and x.item_code = v_item and x.status <> 'DRAFT' order by x.effective_from desc, x.version desc limit 1),
    norm_id = (select x.id from cst.fn_ida_norm(v_t, v_item, v_site, coalesce(nullif(p ->> 'valid_from', '')::date, current_date)) x where x.layer = 'ACCEPTED'),
    product_value = nullif(p ->> 'product_value', '')::numeric, basis_value = nullif(p ->> 'basis_value', '')::numeric, stated_pct = case when v_layer in ('ASSESSMENT', 'CERTIFICATE') then nullif(p ->> 'stated_pct', '')::numeric end, document_no = nullif(trim(p ->> 'document_no'), ''),
    document_on = nullif(p ->> 'document_on', '')::date, valid_from = nullif(p ->> 'valid_from', '')::date, valid_to = nullif(p ->> 'valid_to', '')::date, note = nullif(trim(p ->> 'note'), ''), prepared_by = auth.uid(), updated_at = now() where id = v_id returning * into c;
  perform cst.fn_ida_content_lines_set(c, p -> 'lines');
  select * into r from cst.fn_ida_content_count(v_id);
  if r.above < 0 then raise exception 'The foreign parts are worth more than the product. Check the value of the product.'; end if;
  if r.above > r.below and r.below > 0 then raise exception 'The local value is more than its basis. Check the basis.'; end if;
  update cst.ida_content set above = r.above, below = r.below, pct = case when r.below > 0 then round(r.above * 100 / r.below, 4) end where id = v_id;
  return v_id;
exception when unique_violation then raise exception 'You already have figures with this number';
end $$;

create function public.fn_ida_content_step(p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v_t uuid; c cst.ida_content; act text := p ->> 'action'; v_note text := nullif(trim(p ->> 'note'), '');
begin
  perform public.fn_need_module('IDA');
  v_t := cst.fn_ida_tenant();
  select * into c from cst.ida_content where id = nullif(p ->> 'id', '')::uuid and tenant_id = v_t for update;
  if c.id is null then raise exception 'Figures not found'; end if;
  if not coalesce(case act when 'APPROVE' then c.status = 'DRAFT' when 'WITHDRAW' then c.status in ('DRAFT', 'APPROVED') end, false) then raise exception 'This step is not possible now. Open the figures again: they may have changed.'; end if;
  if act = 'WITHDRAW' then
    if v_note is null then raise exception 'Enter the reason'; end if;
    update cst.ida_content set status = 'WITHDRAWN', reason = v_note, updated_at = now() where id = c.id;
    return;
  end if;
  if c.pct is null then raise exception 'There is no basis to work out the percentage'; end if;
  if c.layer in ('ASSESSMENT', 'CERTIFICATE') then
    if c.stated_pct is null or c.document_no is null or c.document_on is null then raise exception 'Enter the percentage, the number and the day of the document of the authority'; end if;
    if not cst.fn_ida_has_paper(c.id) then raise exception 'Add the document of the authority first'; end if;
  elsif c.layer = 'DECLARATION' and c.rule is null then raise exception 'Enter the rule that this declaration follows'; end if;
  if c.layer = 'CERTIFICATE' and c.valid_from is null then raise exception 'Enter from which day the certificate holds'; end if;
  perform cst.fn_two_people(v_t, c.prepared_by);
  update cst.ida_content set status = 'REPLACED', updated_at = now() where id = c.previous_id and status = 'APPROVED';
  update cst.ida_content set status = 'APPROVED', approved_by = auth.uid(), approved_at = now(), updated_at = now() where id = c.id;
end $$;

-- 10. Papers of these records, and last days ------------------------------------------------------------------------------------------------------------
alter table cst.paper drop constraint paper_about_check;
alter table cst.paper add constraint paper_about_check check (about in ('NORM', 'IDA_LICENCE', 'IDA_NEED', 'IDA_CONTENT'));

create or replace function public.fn_cst_paper_save(p jsonb) returns bigint language plpgsql security definer set search_path = '' as $$
declare v_t uuid; v_about text := p ->> 'about'; v_of uuid := nullif(p ->> 'about_id', '')::uuid; o record; v_path text := p ->> 'storage_path'; v_id bigint;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_manager_tenant();
  if not coalesce(case v_about when 'NORM' then exists (select 1 from cst.norm n where n.id = v_of and n.tenant_id = v_t) when 'IDA_LICENCE' then exists (select 1 from cst.ida_licence n where n.id = v_of and n.tenant_id = v_t)
      when 'IDA_NEED' then exists (select 1 from cst.ida_need n where n.id = v_of and n.tenant_id = v_t) when 'IDA_CONTENT' then exists (select 1 from cst.ida_content n where n.id = v_of and n.tenant_id = v_t) end, false) then raise exception 'The record of this paper was not found'; end if;
  if nullif(trim(p ->> 'file_name'), '') is null then raise exception 'The file has no name'; end if;
  if v_path is null or not starts_with(v_path, v_t || '/papers/' || v_of || '/') then raise exception 'The file is not in the folder of this record' using errcode = '42501'; end if;
  select (s.metadata ->> 'size')::bigint as size, s.metadata ->> 'mimetype' as mime into o from storage.objects s where s.bucket_id = 'documents' and s.name = v_path;
  if not found then raise exception 'The file did not arrive. Send it again.'; end if;
  insert into cst.paper (tenant_id, about, about_id, kind, file_name, storage_path, mime_type, size_bytes) values (v_t, v_about, v_of, p ->> 'kind', left(trim(p ->> 'file_name'), 255), v_path, o.mime, o.size) returning id into v_id;
  return v_id;
exception
  when unique_violation then raise exception 'This file is already with the record';
  when check_violation or not_null_violation then raise exception 'Choose the kind of paper';
end $$;

create or replace function public.fn_cst_paper_remove(p_id bigint, p_note text) returns void language plpgsql security definer set search_path = '' as $$
declare v_t uuid; f cst.paper;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_manager_tenant();
  if nullif(trim(p_note), '') is null then raise exception 'Enter the reason'; end if;
  select * into f from cst.paper where id = p_id and tenant_id = v_t and removed_at is null for update;
  if f.id is null then raise exception 'This paper is not with the record any more'; end if;
  -- figures that count as accepted stand on the document of the authority
  if f.kind = 'DECISION' and exists (select 1 from cst.norm n where n.id = f.about_id and n.layer = 'ACCEPTED' and n.status in ('APPROVED', 'REPLACED'))
    and not exists (select 1 from cst.paper x where x.about_id = f.about_id and x.kind = 'DECISION' and x.removed_at is null and x.id <> f.id) then
    raise exception 'The accepted figures stand on this document. Add the right one first.'; end if;
  if f.kind in ('DECISION', 'LICENCE', 'CERTIFICATE') and (exists (select 1 from cst.ida_licence n where n.id = f.about_id and n.status not in ('DRAFT', 'WITHDRAWN')) or exists (select 1 from cst.ida_need n where n.id = f.about_id and n.layer = 'APPROVED' and n.status in ('APPROVED', 'REPLACED'))
      or exists (select 1 from cst.ida_content n where n.id = f.about_id and n.layer in ('ASSESSMENT', 'CERTIFICATE') and n.status in ('APPROVED', 'REPLACED')))
    and not exists (select 1 from cst.paper x where x.about_id = f.about_id and x.kind in ('DECISION', 'LICENCE', 'CERTIFICATE') and x.removed_at is null and x.id <> f.id) then
    raise exception 'This record stands on this document. Add the right one first.'; end if;
  update cst.paper set removed_at = now(), removed_by = auth.uid(), removed_why = left(trim(p_note), 2000) where id = f.id;
end $$;

create or replace function cst.fn_paper_days(p_tenant uuid) returns table (kind text, what text, due date) language sql stable set search_path = '' as $$
  select 'PROGRAMME', g.name, g.apply_by from cst.support_programme g where g.apply_by is not null and public.fn_module_on(p_tenant, 'EDF')
    and (g.apply_by >= current_date or exists (select 1 from cst.claim c where c.programme_id = g.id and c.tenant_id = p_tenant and c.status in ('DRAFT', 'REVIEW', 'READY')))
  union all
  select 'LICENCE', l.licence_no || ' · ' || l.zone_name, l.valid_to from cst.zone_licence l where l.tenant_id = p_tenant and l.valid_to is not null
    and not exists (select 1 from cst.zone_licence n where n.tenant_id = p_tenant and n.regime = l.regime and upper(trim(n.zone_name)) = upper(trim(l.zone_name)) and coalesce(n.valid_to, 'infinity') > l.valid_to and n.valid_from <= l.valid_to + 1)
  union all select 'IDA_LICENCE', l.licence_no, l.valid_to from cst.ida_licence l where l.tenant_id = p_tenant and l.status in ('ACTIVE', 'SUSPENDED') and l.valid_to is not null and public.fn_module_on(p_tenant, 'IDA')
  union all select 'IDA_FOLLOW_UP', l.licence_no, l.follow_up_on from cst.ida_licence l where l.tenant_id = p_tenant and l.status in ('ACTIVE', 'SUSPENDED') and l.follow_up_on is not null and public.fn_module_on(p_tenant, 'IDA')
  union all select 'IDA_ANSWER', coalesce(e.reference, left(e.result, 60)), e.next_on from cst.ida_event e where e.tenant_id = p_tenant and e.next_on is not null and e.done_on is null and public.fn_module_on(p_tenant, 'IDA')
  union all select 'IDA_APPROVAL', n.need_no || ' · ' || n.document_no, n.last_day from cst.ida_need n where n.tenant_id = p_tenant and n.layer = 'APPROVED' and n.status = 'APPROVED' and public.fn_module_on(p_tenant, 'IDA')
    and exists (select 1 from cst.ida_need_line l cross join lateral cst.fn_ida_free(l.id) f where l.need_id = n.id and (f.free > 0 or f.reserved > 0))
$$;

create or replace function cst.fn_last_days_tell(p_tenant uuid) returns integer language plpgsql security definer set search_path = '' as $$
declare v_days integer[] := coalesce((select s.notice_days from cst.compliance_setting s where s.tenant_id = p_tenant), '{30,7,1}'); v_users uuid[]; v_lines text[];
begin
  if cardinality(v_days) = 0 or not public.fn_module_on(p_tenant, 'CST') then return 0; end if;
  select array_agg(u.id) into v_users from public.users u where u.is_active and u.removed_at is null
    and (u.tenant_id = p_tenant and u.portal_role in ('logistics_manager', 'stakeholder_admin')
      or u.portal_role = 'logistics_director' and exists (select 1 from public.director_organizations d where d.user_id = u.id and d.tenant_id = p_tenant and d.ended_at is null));
  -- an organization without a manager is looked after by the portal admins
  if v_users is null then select array_agg(u.id) into v_users from public.users u where u.is_active and u.removed_at is null and u.portal_role in ('super_admin', 'portal_admin'); end if;
  -- a message to nobody would be read by everyone
  if v_users is null then return 0; end if;
  with told as (
    insert into cst.last_day_notice as n (tenant_id, kind, what, due, step)
      select distinct p_tenant, l.kind, l.what, l.due, case when l.due < current_date then -1 else (select min(d) from unnest(v_days) d where d >= l.due - current_date) end
      from cst.fn_last_days(p_tenant) l where l.due < current_date or l.due - current_date <= (select max(d) from unnest(v_days) d)
    on conflict do nothing returning n.kind, n.what, n.due)
  select array_agg(concat_ws(' · ', t.due, t.what, case t.kind when 'CUSTODY' then 'Goods in customs custody' when 'GUARANTEE' then 'Guarantee ends' when 'ACID' then 'ACID number ends' when 'CLAIM' then 'Claim' when 'RETURN' then 'Goods exported again: release by'
      when 'PROGRAMME' then 'Support programme: apply by' when 'LICENCE' then 'Licence of a zone ends' when 'ORIGIN' then 'Proof of origin ends' when 'QIZ' then 'Qualified zone period ends' when 'IDA_LICENCE' then 'Industrial licence or register ends'
      when 'IDA_FOLLOW_UP' then 'Industrial licence: look again' when 'IDA_ANSWER' then 'Answer to the industrial authority is due' when 'IDA_APPROVAL' then 'Import approval ends' end) order by t.due, t.kind, t.what)
    into v_lines from told t;
  if v_lines is null then return 0; end if;
  insert into public.workflow_notifications (tenant_id, title, message, user_ids, link_page)
    values (p_tenant, 'Last days at customs', array_to_string(v_lines[1:15], chr(10)) || case when cardinality(v_lines) > 15 then chr(10) || '+' || cardinality(v_lines) - 15 else '' end, v_users, '/customs/claims');
  return cardinality(v_lines);
end $$;

-- 11. What the page reads --------------------------------------------------------------------------------------------------------------------------------
create function cst.fn_name_of(p_user uuid) returns text language sql stable set search_path = '' as $$ select u.full_name from public.users u where u.id = p_user $$;

create function public.fn_ida_home() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_t uuid := public.current_tenant_id(); v_co text;
begin
  perform public.fn_need_module('IDA');
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not public.fn_is_manager() then raise exception 'This page is for the Logistics Manager and admins.' using errcode = '42501'; end if;
  v_co := core.tenant_org(v_t);
  return jsonb_build_object('organization', v_t, 'on', public.fn_module_on(v_t, 'IDA'),
    'licences', coalesce((select jsonb_agg(to_jsonb(l) - 'tenant_id' - 'created_at' - 'updated_at' || jsonb_build_object('prepared_by', cst.fn_name_of(l.prepared_by), 'approved_by', cst.fn_name_of(l.approved_by), 'papers', cst.fn_papers(l.id)) order by l.status not in ('DRAFT', 'ACTIVE', 'SUSPENDED'), l.kind, l.licence_no, l.version desc) from cst.ida_licence l where l.tenant_id = v_t), '[]'),
    'events', coalesce((select jsonb_agg(to_jsonb(e) - 'tenant_id' - 'created_at' - 'created_by' || jsonb_build_object('by', cst.fn_name_of(e.created_by)) order by e.happened_on desc, e.id desc) from (select * from cst.ida_event x where x.tenant_id = v_t order by x.happened_on desc, x.id desc limit 500) e), '[]'),
    'products', coalesce((select jsonb_agg(to_jsonb(q) - 'tenant_id' - 'created_at' - 'updated_at' - 'updated_by' || jsonb_build_object('goods', coalesce((select jsonb_agg(jsonb_build_object('item_code', g.item_code, 'units', g.units) order by g.item_code) from cst.ida_product_code g where g.product_id = q.id), '[]')) order by q.product_no) from cst.ida_product q where q.tenant_id = v_t), '[]'),
    'lines', coalesce((select jsonb_agg(to_jsonb(l) - 'tenant_id' - 'created_at' - 'updated_at' - 'updated_by' order by l.line_no) from cst.ida_line l where l.tenant_id = v_t), '[]'),
    'needs', coalesce((select jsonb_agg(to_jsonb(n) - 'tenant_id' - 'created_at' - 'updated_at' || jsonb_build_object('prepared_by', cst.fn_name_of(n.prepared_by), 'approved_by', cst.fn_name_of(n.approved_by), 'papers', cst.fn_papers(n.id),
        'lines', coalesce((select jsonb_agg(to_jsonb(l) - 'tenant_id' - 'need_id' || jsonb_build_object('description', g.description) || case when n.layer = 'APPROVED' then (select to_jsonb(f) from cst.fn_ida_free(l.id) f) || jsonb_build_object('takes', coalesce((
              select jsonb_agg(to_jsonb(k) - 'tenant_id' - 'line_id' - 'created_at' - 'updated_at' || jsonb_build_object('declaration_no', (select d.declaration_no from cst.declaration_line x join cst.declaration d on d.id = x.declaration_id where x.id = k.declaration_line_id),
                'moves', (select jsonb_agg(to_jsonb(m) - 'tenant_id' - 'take_id' - 'created_at' - 'created_by' || jsonb_build_object('by', cst.fn_name_of(m.created_by)) order by m.id desc) from cst.ida_take_move m where m.take_id = k.id)) order by k.created_at desc) from cst.ida_take k where k.line_id = l.id), '[]')) else '{}' end order by l.line_no)
          from cst.ida_need_line l left join goods_services.goods_services g on g.organization_uid = v_co and g.item_code = l.item_code where l.need_id = n.id), '[]')) order by n.created_at desc) from (select * from cst.ida_need x where x.tenant_id = v_t order by x.created_at desc limit 300) n), '[]'),
    'contents', coalesce((select jsonb_agg(to_jsonb(c) - 'tenant_id' - 'created_at' - 'updated_at' || jsonb_build_object('prepared_by', cst.fn_name_of(c.prepared_by), 'approved_by', cst.fn_name_of(c.approved_by), 'papers', cst.fn_papers(c.id), 'description', g.description,
        'product_no', (select q.product_no from cst.ida_product q where q.id = c.product_id), 'recipe', (select 'v' || r.version from goods_services.recipe r where r.recipe_id = c.recipe_id), 'norm', (select x.norm_no || ' v' || x.version from cst.norm x where x.id = c.norm_id),
        'lines', coalesce((select jsonb_agg(to_jsonb(l) - 'tenant_id' - 'content_id' - 'id' order by l.line_no) from cst.ida_content_line l where l.content_id = c.id), '[]')) order by c.item_code, c.created_at desc)
      from (select * from cst.ida_content x where x.tenant_id = v_t order by x.created_at desc limit 500) c left join goods_services.goods_services g on g.organization_uid = v_co and g.item_code = c.item_code), '[]'),
    'sites', coalesce((select jsonb_agg(jsonb_build_object('code', x.site_code, 'name', coalesce(x.name_en, x.name_ar)) order by x.site_code) from goods_services.site x where x.organization_uid = v_co), '[]'),
    'imports', coalesce((select jsonb_agg(jsonb_build_object('id', z.id, 'item_code', z.item_code, 'qty', z.quantity, 'uom', z.uom, 'no', z.declaration_no, 'line', z.line_no, 'status', z.status) order by z.created_at desc) from (select x.id, x.item_code, x.quantity, x.uom, x.line_no, d.declaration_no, d.status, d.created_at
      from cst.declaration_line x join cst.declaration d on d.id = x.declaration_id where d.tenant_id = v_t and d.direction = 'IMPORT' and d.status not in ('CANCELLED', 'REJECTED') and x.item_code in (select l.item_code from cst.ida_need_line l join cst.ida_need n on n.id = l.need_id where l.tenant_id = v_t and n.layer = 'APPROVED') order by d.created_at desc limit 500) z), '[]'));
end $$;

do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'fn\_ida\_%' loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

select public.fn_app_change_note('Customs', 'New page INDUSTRIAL DEVELOPMENT AUTHORITY (IDA) for Logistics Managers and admins: industrial licences and registers with amendments, renewals and inspections; registered products and the goods sold as them; capacity of production lines that is never counted twice; importation requirements worked out from the production plan, their submission and approval, and the use of each approval from purchase to customs; local content in four percentages with own calculation, declaration, assessment and certificate apart.');
