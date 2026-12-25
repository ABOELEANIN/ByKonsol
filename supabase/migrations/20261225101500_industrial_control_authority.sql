-- Release 21 (programme V6.0). ICA, the Industrial Control Authority (مصلحة الرقابة الصناعية): how much material a product may use.
-- Four layers that never overwrite each other: the standard of the organization, what was submitted to the authority, what the authority
-- accepted, and what the factory really used. Beside them: kinds of loss, the mass balance, and the register of disagreements.

insert into public.modules (code, name, direction, scope, family, settings_group, sort_order, description) values
  ('ICA', 'Industrial Control Authority', 'INBOUND', 'FOREIGN', 'COMPLIANCE', 2, 7,
   'Consumption of material, yield and losses: the standard of the organization, the figures submitted and accepted by the authority, and what the factory really used')
on conflict (code) do nothing;

-- 1. Kinds of loss: the same list for everybody, and how each organization and the authority treat them ----------------------------------
create table cst.loss_kind (
  code text primary key check (code ~ '^[A-Z_]{3,40}$'),
  name text not null unique,
  bucket text not null check (bucket in ('LOSS', 'SCRAP', 'WASTE', 'REWORK', 'BY_PRODUCT', 'SHORTAGE')),
  recoverable boolean not null,
  sort smallint not null
);
comment on table cst.loss_kind is '[Kinds of loss in production|Customs|code|name,bucket,recoverable] Where material goes in production beside the product. bucket = its place in the mass balance; REWORK stays in work and is never counted as a loss. The same for every organization.';
insert into cst.loss_kind (code, name, bucket, recoverable, sort) values
  ('EVAPORATION', 'Evaporation', 'LOSS', false, 1), ('MOISTURE', 'Moisture loss', 'LOSS', false, 2), ('DRYING', 'Drying', 'LOSS', false, 3),
  ('SHRINKAGE', 'Shrinkage', 'LOSS', false, 4), ('MELTING', 'Melting', 'LOSS', false, 5), ('OXIDATION', 'Oxidation', 'LOSS', false, 6),
  ('CHEMICAL', 'Chemical process loss', 'LOSS', false, 7), ('CUTTING', 'Cutting', 'SCRAP', true, 8), ('TRIMMING', 'Trimming', 'SCRAP', true, 9),
  ('PUNCHING', 'Punching', 'SCRAP', true, 10), ('DRILLING', 'Drilling', 'SCRAP', true, 11), ('GRINDING', 'Grinding', 'WASTE', false, 12),
  ('MACHINING', 'Machining waste', 'SCRAP', true, 13), ('RECOVERABLE_SCRAP', 'Recoverable scrap', 'SCRAP', true, 14),
  ('NON_RECOVERABLE_WASTE', 'Non-recoverable waste', 'WASTE', false, 15), ('DEFECTIVE', 'Defective production', 'SCRAP', true, 16),
  ('REWORK', 'Rework', 'REWORK', true, 17), ('BY_PRODUCT', 'By-product', 'BY_PRODUCT', true, 18), ('DAMAGE', 'Damage', 'WASTE', false, 19),
  ('THEFT', 'Theft', 'SHORTAGE', false, 20), ('SHORTAGE', 'Unexplained shortage', 'SHORTAGE', false, 21), ('SAMPLING', 'Sampling', 'WASTE', false, 22),
  ('TESTING', 'Testing', 'WASTE', false, 23), ('TRIAL', 'Trial production', 'SCRAP', true, 24), ('SETUP', 'Machine set-up', 'SCRAP', true, 25);

create table cst.loss_treatment (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  loss_code text not null references cst.loss_kind (code),
  party text not null check (party in ('ORGANIZATION', 'ICA')),
  accepted boolean not null default true,
  physically_recoverable boolean not null,
  commercially_recoverable boolean not null,
  stock_treatment text not null check (stock_treatment in ('NONE', 'SCRAP_STOCK', 'BACK_TO_STOCK')),
  cost_treatment text not null check (cost_treatment in ('PRODUCT_COST', 'EXPENSE', 'INCOME', 'RECEIVABLE')),
  customs_treatment text not null check (customs_treatment in ('WRITE_OFF', 'DUTY_PAYABLE', 'DEDUCT', 'IGNORE')),
  approved_pct numeric(9, 4) check (approved_pct >= 0 and approved_pct < 100),
  basis text not null default 'GROSS' check (basis in ('NET', 'GROSS')),
  disposal text check (length(disposal) <= 500),
  evidence text check (length(evidence) <= 500),
  valid_from date not null,
  updated_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, loss_code, party, valid_from),
  check (party = 'ORGANIZATION' or evidence is not null)
);
comment on table cst.loss_treatment is '[How kinds of loss are treated|Customs|loss_code|party,customs_treatment,approved_pct] How a kind of loss is treated in stock, in cost and by customs: once as the organization sees it, once as the authority accepted it (party ICA, which needs its paper).';
create index ix_loss_treatment_code on cst.loss_treatment (loss_code);

-- 2. The three layers on paper: standard, submitted, accepted ------------------------------------------------------------------------------
create table cst.norm (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  layer text not null check (layer in ('STANDARD', 'SUBMITTED', 'ACCEPTED')),
  norm_no text not null check (length(trim(norm_no)) between 1 and 60),
  version integer not null default 1 check (version >= 1),
  previous_id uuid references cst.norm (id),
  source_id uuid references cst.norm (id),
  item_code text not null,
  site_code text,
  uom text not null,
  basis_qty numeric(28, 10) not null default 1 check (basis_qty > 0),
  stages jsonb not null default '[]' check (jsonb_typeof(stages) = 'array'),
  yield_pct numeric(20, 10) not null default 100 check (yield_pct > 0 and yield_pct <= 100),
  recipe_id bigint references goods_services.recipe (recipe_id),
  valid_from date,
  valid_to date,
  status text not null default 'DRAFT' check (status in ('DRAFT', 'APPROVED', 'SENT', 'ANSWERED', 'REFUSED', 'REPLACED', 'WITHDRAWN')),
  application_no text check (length(application_no) <= 200),
  submitted_on date,
  document_no text check (length(document_no) <= 200),
  document_on date,
  study_ref text check (length(study_ref) <= 200),
  conditions text check (length(conditions) <= 4000),
  justification text check (length(justification) <= 4000),
  note text check (length(note) <= 2000),
  reason text check (length(reason) <= 2000),
  prepared_by uuid default auth.uid(),
  approved_by uuid,
  approved_at timestamptz,
  verified_by uuid,
  verified_at timestamptz,
  verified_how text check (length(verified_how) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, layer, norm_no, version),
  check (valid_to >= valid_from),
  check (status not in ('SENT', 'ANSWERED', 'REFUSED') or layer = 'SUBMITTED'),
  check (status not in ('APPROVED', 'REPLACED') or layer <> 'SUBMITTED' and valid_from is not null),
  check (layer <> 'ACCEPTED' or status not in ('APPROVED', 'REPLACED') or document_no is not null and document_on is not null)
);
comment on table cst.norm is '[Consumption figures of products|Customs|norm_no|layer,item_code,version,status] How much material a product uses, in three layers that never overwrite each other: STANDARD of the organization, SUBMITTED to the Industrial Control Authority, ACCEPTED by it. After the first step only the state changes; a change of figures is a new version.';
comment on column cst.norm.source_id is 'SUBMITTED: the standard it was made from. ACCEPTED: the submission it answers.';
comment on column cst.norm.basis_qty is 'The quantities of the lines are for this many units of the product';
comment on column cst.norm.stages is 'Stages of production in their order with their yield: [{"name": "Cutting", "yield_pct": 95}]';
comment on column cst.norm.yield_pct is 'All stages together: 95 % and 90 % make 85.5 %, not 85 %';
create index ix_norm_item on cst.norm (tenant_id, item_code, layer);
create index ix_norm_previous on cst.norm (previous_id);
create index ix_norm_source on cst.norm (source_id);
create index ix_norm_recipe on cst.norm (recipe_id);

create table cst.norm_line (
  id bigint generated always as identity primary key,
  norm_id uuid not null references cst.norm (id),
  tenant_id uuid not null references core.organizations (organization_id),
  line_no integer not null check (line_no > 0),
  item_code text not null,
  stage text check (length(stage) <= 100),
  method text not null default 'PER_UNIT' check (method in ('PER_UNIT', 'PER_BATCH', 'FIXED')),
  batch_qty numeric(28, 10) check (batch_qty > 0),
  loss_basis text not null default 'NONE' check (loss_basis in ('NONE', 'NET', 'GROSS', 'YIELD', 'INCLUDED')),
  losses jsonb not null default '[]' check (jsonb_typeof(losses) = 'array'),
  loss_pct numeric(20, 10) not null default 0 check (loss_pct >= 0),
  net_qty numeric(28, 10) not null check (net_qty > 0),
  gross_qty numeric(28, 10) not null,
  uom text not null,
  note text check (length(note) <= 500),
  unique (norm_id, line_no),
  check (gross_qty >= net_qty),
  check ((method = 'PER_BATCH') = (batch_qty is not null))
);
comment on table cst.norm_line is '[Lines of consumption figures|Customs|id|item_code,net_qty,gross_qty,loss_pct] Material of a product. net_qty is what is in the product, gross_qty what goes in. loss_basis: NET = the loss is a share of the net quantity, GROSS = of the gross quantity, YIELD = from the stages, INCLUDED = the coefficient holds the loss already.';
create index ix_norm_line_item on cst.norm_line (tenant_id, item_code);

-- Papers of the industrial authorities. One table for everything that needs evidence; about says what the paper belongs to.
create table cst.paper (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references core.organizations (organization_id),
  about text not null check (about in ('NORM')),
  about_id uuid not null,
  kind text not null check (kind in ('APPLICATION', 'DECISION', 'STUDY', 'CALCULATION', 'INSPECTION', 'LETTER', 'LICENCE', 'CERTIFICATE', 'INVOICE', 'OTHER')),
  file_name text not null check (length(trim(file_name)) between 1 and 255),
  storage_path text not null unique,
  mime_type text,
  size_bytes bigint check (size_bytes >= 0),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  removed_at timestamptz,
  removed_by uuid,
  removed_why text check (length(removed_why) <= 2000),
  check ((removed_at is null) = (removed_why is null))
);
comment on table cst.paper is '[Papers of the industrial authorities|Customs|file_name|about,kind,created_at] Papers that prove a record of customs. The file is in the storage bucket documents, folder papers. A paper that is taken out stays in the history with its file.';
create index ix_paper_about on cst.paper (about_id);
create index ix_paper_tenant on cst.paper (tenant_id);

-- Which bill of material counts for which purpose. The bill of the authority is not chosen here: it is its accepted figures.
create table cst.bom_use (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  item_code text not null,
  purpose text not null check (purpose in ('ENGINEERING', 'MANUFACTURING', 'COSTING', 'CUSTOMS', 'ORIGIN')),
  recipe_id bigint not null references goods_services.recipe (recipe_id),
  valid_from date not null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  unique (tenant_id, item_code, purpose, valid_from)
);
comment on table cst.bom_use is '[What a bill of material is used for|Customs|item_code|purpose,recipe_id,valid_from] Which version of a bill of material counts for engineering, manufacturing, costing, customs and origin. The bill of the Industrial Control Authority is its accepted figures in cst.norm.';
create index ix_bom_use_recipe on cst.bom_use (recipe_id);

-- 3. The fourth layer: what the factory really did -----------------------------------------------------------------------------------------
create table cst.making_order (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  order_no text not null check (length(trim(order_no)) between 1 and 60),
  batch_no text check (length(batch_no) <= 60),
  item_code text not null,
  site_code text,
  uom text not null,
  planned numeric(28, 10) not null check (planned > 0),
  started_on date not null,
  status text not null default 'OPEN' check (status in ('OPEN', 'FINISHED', 'CANCELLED')),
  produced numeric(28, 10) check (produced >= 0),
  finished_on date check (finished_on >= started_on),
  note text check (length(note) <= 2000),
  reason text check (length(reason) <= 2000),
  prepared_by uuid default auth.uid(),
  finished_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, order_no),
  check ((status = 'FINISHED') = (produced is not null and finished_on is not null))
);
comment on table cst.making_order is '[Production orders outside a zone|Customs|order_no|item_code,planned,produced,status] A production order of a factory outside a free or economic zone, as it really went. Orders inside a zone are in cst.zone_order and count too.';

create table cst.making_move (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references core.organizations (organization_id),
  order_id uuid references cst.making_order (id),
  kind text not null check (kind in ('OPENING', 'ISSUE', 'ADDITION', 'RETURN', 'CLOSING', 'SCRAP', 'WASTE', 'LOSS', 'BY_PRODUCT', 'OTHER_OUT', 'REWORK', 'SCRAP_OUT')),
  item_code text not null,
  lot_no text,
  stage text check (length(stage) <= 100),
  loss_code text references cst.loss_kind (code),
  output_code text,
  qty numeric(28, 10) not null check (qty > 0),
  moved_on date not null,
  reference text check (length(reference) <= 200),
  reason text check (length(reason) <= 500),
  reverses_id bigint unique references cst.making_move (id),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check ((kind = 'SCRAP_OUT') = (order_id is null)),
  check (kind <> 'SCRAP_OUT' or reference is not null),
  check ((kind in ('SCRAP', 'WASTE', 'LOSS', 'REWORK')) = (loss_code is not null)),
  check ((kind = 'BY_PRODUCT') = (output_code is not null)),
  check (reverses_id is null or reason is not null)
);
comment on table cst.making_move is '[Material movements of production orders|Customs|id|kind,item_code,qty,moved_on] What happened to the material of a production order, never changed: a mistake is taken back by a second row. SCRAP_OUT = scrap that left with a paper. REWORK is written down but counts in no balance.';
create index ix_making_move_order on cst.making_move (order_id);
create index ix_making_move_item on cst.making_move (tenant_id, item_code, lot_no);
create index ix_making_move_loss on cst.making_move (loss_code);

-- 4. Where the organization and the authority do not agree ---------------------------------------------------------------------------------
create table cst.norm_dispute (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  submission_id uuid not null references cst.norm (id),
  accepted_id uuid references cst.norm (id),
  material text,
  kinds text[] not null check (cardinality(kinds) > 0 and kinds <@ array['REFUSED', 'LOWER_CONSUMPTION', 'HIGHER_CONSUMPTION', 'DIFFERENT_YIELD', 'DIFFERENT_LOSS', 'REFUSED_LOSS_KIND', 'RECLASSIFIED', 'REFUSED_MATERIAL', 'ADDED_MATERIAL']),
  submitted_gross numeric(28, 10),
  accepted_gross numeric(28, 10),
  uom text,
  status text not null default 'OPEN' check (status in ('OPEN', 'OBJECTED', 'RESUBMITTED', 'APPEALED', 'REVISED', 'CLOSED')),
  position text check (length(position) <= 4000),
  justification text check (length(justification) <= 4000),
  impact numeric(18, 2),
  currency text check (currency ~ '^[A-Z]{3}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((impact is null) = (currency is null))
);
comment on table cst.norm_dispute is '[Disagreements with the Industrial Control Authority|Customs|id|material,status,impact] One row for each material on which the submitted and the accepted figures differ. kinds holds every way in which they differ: they are measures of one difference and are never added up.';
create index ix_norm_dispute_tenant on cst.norm_dispute (tenant_id);
create index ix_norm_dispute_submission on cst.norm_dispute (submission_id);
create index ix_norm_dispute_accepted on cst.norm_dispute (accepted_id);

create table cst.norm_dispute_event (
  id bigint generated always as identity primary key,
  dispute_id uuid not null references cst.norm_dispute (id),
  tenant_id uuid not null references core.organizations (organization_id),
  action text not null check (action in ('OBJECT', 'RESUBMIT', 'APPEAL', 'REVISE', 'CLOSE', 'REOPEN')),
  happened_on date not null,
  reference text check (length(reference) <= 200),
  note text check (length(note) <= 2000),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
comment on table cst.norm_dispute_event is '[Steps of disagreements with the authority|Customs|id|action,happened_on,reference] What was done about a disagreement. Rows are only added.';
create index ix_norm_dispute_event_dispute on cst.norm_dispute_event (dispute_id);
create index ix_norm_dispute_event_tenant on cst.norm_dispute_event (tenant_id);

create trigger trg_10_append_only before update or delete on cst.making_move for each row execute function goods_services.guard_append_only();
create trigger trg_10_append_only before update or delete on cst.norm_dispute_event for each row execute function goods_services.guard_append_only();
do $$
declare t text;
begin
  foreach t in array array['loss_treatment', 'norm', 'norm_line', 'paper', 'bom_use', 'making_order', 'making_move', 'norm_dispute', 'norm_dispute_event'] loop
    execute format('alter table cst.%I enable row level security', t);
    execute format('revoke all on cst.%I from public, anon, authenticated', t);
    execute format('grant select on cst.%I to authenticated', t);
    execute format('create policy tenant_read on cst.%I for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), ''{}''::uuid[])))', t);
    execute format('create policy "managers: read" on cst.%I as restrictive for select to authenticated using ((select public.fn_is_manager()))', t);
    execute format('create policy "modules of the person" on cst.%I as restrictive for select to authenticated using (not (select public.fn_my_module_off(''CST'')))', t);
    perform audit.fn_attach(format('cst.%I', t)::regclass, '{}');
  end loop;
end $$;
select audit.fn_attach('cst.loss_kind'::regclass, '{}');
alter table cst.loss_kind enable row level security;
revoke all on cst.loss_kind from public, anon, authenticated;
grant select on cst.loss_kind to authenticated;
create policy managers_read on cst.loss_kind for select to authenticated using ((select public.fn_is_manager()));
create policy "modules of the person" on cst.loss_kind as restrictive for select to authenticated using (not (select public.fn_my_module_off('CST')));

-- The files: folder <organization>/papers/, for managers only, and a file that a record names is never deleted
drop policy "documents: claims read" on storage.objects;
create policy "documents: claims read" on storage.objects as restrictive for select to authenticated
  using (bucket_id <> 'documents' or coalesce((storage.foldername(name))[2], '') not in ('claims', 'papers') or (select public.fn_is_manager()));
drop policy "documents: claims upload" on storage.objects;
create policy "documents: claims upload" on storage.objects as restrictive for insert to authenticated
  with check (bucket_id <> 'documents' or coalesce((storage.foldername(name))[2], '') not in ('claims', 'papers') or (select public.fn_is_manager()));
drop policy "documents: claims kept" on storage.objects;
create policy "documents: claims kept" on storage.objects as restrictive for delete to authenticated
  using (bucket_id <> 'documents' or coalesce((storage.foldername(name))[2], '') not in ('claims', 'papers')
    or (select public.fn_is_manager()) and not exists (select 1 from cst.claim_file f where f.storage_path = objects.name) and not exists (select 1 from cst.paper f where f.storage_path = objects.name));

-- 5. Figures that were approved, sent or accepted stay as they are --------------------------------------------------------------------------
create function cst.trg_norm_frozen() returns trigger language plpgsql set search_path = '' as $$
declare v_free text[] := array['status', 'valid_to', 'reason', 'approved_by', 'approved_at', 'verified_by', 'verified_at', 'verified_how', 'updated_at'];
begin
  if tg_op = 'DELETE' then raise exception 'Consumption figures are never deleted' using errcode = '42501'; end if;
  if old.status <> 'DRAFT' and to_jsonb(new) - v_free <> to_jsonb(old) - v_free then
    raise exception 'These figures are no draft any more. Make a new version.' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger trg_10_norm_frozen before update or delete on cst.norm for each row execute function cst.trg_norm_frozen();

create function cst.trg_norm_line_frozen() returns trigger language plpgsql set search_path = '' as $$
begin
  if (select n.status from cst.norm n where n.id = coalesce(new.norm_id, old.norm_id)) <> 'DRAFT' then
    raise exception 'These figures are no draft any more. Make a new version.' using errcode = '42501';
  end if;
  return coalesce(new, old);
end $$;
create trigger trg_10_norm_line_frozen before insert or update or delete on cst.norm_line for each row execute function cst.trg_norm_line_frozen();

-- 6. The arithmetic -------------------------------------------------------------------------------------------------------------------------
-- 1,000 kg net with 5 %: 1,050 kg when the loss is a share of the net quantity, 1,052.631579 kg when it is a share of the gross quantity
create function cst.fn_norm_amounts(p_qty numeric, p_basis text, p_loss numeric, p_yield numeric, out net numeric, out gross numeric) language sql immutable set search_path = '' as $$
  select round(case p_basis when 'INCLUDED' then p_qty * (100 - p_loss) / 100 else p_qty end, 10),
    round(case p_basis when 'NET' then p_qty * (100 + p_loss) / 100 when 'GROSS' then p_qty * 100 / (100 - p_loss) when 'YIELD' then p_qty * 100 / p_yield else p_qty end, 10)
$$;
comment on function cst.fn_norm_amounts(numeric, text, numeric, numeric) is 'Net and gross quantity of a line. p_yield = all stages multiplied, in percent.';

-- What a line asks for when p_made units are made, in the base unit of the material
create function cst.fn_norm_need(p_org text, l cst.norm_line, p_basis numeric, p_made numeric, out net numeric, out gross numeric) language plpgsql stable set search_path = '' as $$
declare f numeric := case l.method when 'FIXED' then case when p_made > 0 then 1 else 0 end when 'PER_BATCH' then ceil(p_made / l.batch_qty) else p_made / p_basis end; v_uom text;
begin
  select g.base_uom into v_uom from goods_services.goods_services g where g.organization_uid = p_org and g.item_code = l.item_code;
  net := round(goods_services.convert_qty(p_org, l.item_code, l.net_qty * f, l.uom, coalesce(v_uom, l.uom)), 10);
  gross := round(goods_services.convert_qty(p_org, l.item_code, l.gross_qty * f, l.uom, coalesce(v_uom, l.uom)), 10);
end $$;

-- The loss of a line by kind, for p_made units. A share is of the net or of the gross quantity, as the line says.
create function cst.fn_norm_losses(p_org text, l cst.norm_line, p_basis numeric, p_made numeric) returns table (loss_code text, recoverable boolean, qty numeric) language sql stable set search_path = '' as $$
  select x ->> 'code', coalesce((x ->> 'recoverable')::boolean, k.recoverable), round(case l.loss_basis when 'NET' then n.net else n.gross end * (x ->> 'pct')::numeric / 100, 10)
  from cst.fn_norm_need(p_org, l, p_basis, p_made) n cross join jsonb_array_elements(l.losses) x join cst.loss_kind k on k.code = x ->> 'code'
$$;

-- The figures of a layer that hold for a product in a factory on a day. Figures for one factory go before figures for all.
create function cst.fn_norm_at(p_tenant uuid, p_layer text, p_item text, p_site text, p_day date) returns uuid language sql stable set search_path = '' as $$
  select n.id from cst.norm n
  where n.tenant_id = p_tenant and n.layer = p_layer and n.item_code = p_item and (n.site_code is null or n.site_code = p_site)
    and n.status in ('APPROVED', 'REPLACED', 'SENT', 'ANSWERED') and coalesce(n.valid_from, n.submitted_on) <= p_day and (n.valid_to is null or n.valid_to >= p_day)
  order by n.site_code is null, coalesce(n.valid_from, n.submitted_on) desc, n.status = 'REPLACED', n.approved_at desc nulls last, n.version desc limit 1
$$;

-- Every production order, in a zone or outside
create function cst.fn_made(p_tenant uuid) returns table (order_id uuid, order_no text, batch_no text, item_code text, site_code text, uom text, status text, produced numeric, started_on date, finished_on date, in_zone boolean) language sql stable set search_path = '' as $$
  select o.id, o.order_no, o.batch_no, o.item_code, o.site_code, o.uom, o.status, o.produced, o.started_on, o.finished_on, false from cst.making_order o where o.tenant_id = p_tenant and o.status <> 'CANCELLED'
  union all select z.id, z.order_no, null, z.item_code, null, z.uom, z.status, z.produced, z.started_on, z.finished_on, true from cst.zone_order z where z.tenant_id = p_tenant and z.status <> 'CANCELLED'
$$;
-- Every movement of their material; a row that was taken back and the row that took it back make 0. A by-product of a zone names no material, so it is not here.
create function cst.fn_made_moves(p_tenant uuid) returns table (order_id uuid, kind text, item_code text, lot_no text, stage text, loss_code text, qty numeric, moved_on date) language sql stable set search_path = '' as $$
  select m.order_id, m.kind, m.item_code, m.lot_no, m.stage, m.loss_code, case when m.reverses_id is null then m.qty else -m.qty end, m.moved_on from cst.making_move m where m.tenant_id = p_tenant and m.order_id is not null
  union all select z.order_id, z.kind, z.item_code, z.lot_no, null, case z.kind when 'SCRAP' then 'RECOVERABLE_SCRAP' when 'LOSS' then 'NON_RECOVERABLE_WASTE' end, case when z.reverses_id is null then z.qty else -z.qty end, z.moved_on
    from cst.zone_move z where z.tenant_id = p_tenant and z.order_id is not null and z.kind in ('ISSUE', 'RETURN', 'SCRAP', 'LOSS')
$$;

-- The mass balance of a period, one row for each order, material, lot and stage:
-- opening + issued - returned + added = in the product + still in work + scrap + waste + loss + by-product + other + not explained
create function cst.fn_mass_rows(p_tenant uuid, p_from date, p_to date) returns table (order_id uuid, item_code text, lot_no text, stage text, opening numeric, issued numeric, added numeric, returned numeric, content numeric,
  closing numeric, scrap numeric, waste numeric, loss numeric, by_product numeric, other_out numeric, unexplained numeric, content_from text) language plpgsql stable set search_path = '' as $$
declare v_co text := core.tenant_org(p_tenant);
begin
  return query
  with o as (select m.*, coalesce(m.finished_on <= p_to, false) as done, coalesce(cst.fn_norm_at(p_tenant, 'STANDARD', m.item_code, m.site_code, m.finished_on), cst.fn_norm_at(p_tenant, 'ACCEPTED', m.item_code, m.site_code, m.finished_on)) as norm_id
      from cst.fn_made(p_tenant) m where m.started_on <= p_to and (m.finished_on is null or m.finished_on >= p_from)),
    -- goods that were in work before the period began count as opening
    s as (select o.order_id, v.item_code, v.lot_no, v.stage, o.done,
        coalesce(sum(case when v.kind = 'OPENING' then v.qty when v.moved_on < p_from then case when v.kind in ('ISSUE', 'ADDITION') then v.qty when v.kind <> 'REWORK' then -v.qty end end), 0) as opening,
        coalesce(sum(v.qty) filter (where v.kind = 'ISSUE' and v.moved_on >= p_from), 0) as issued, coalesce(sum(v.qty) filter (where v.kind = 'ADDITION' and v.moved_on >= p_from), 0) as added,
        coalesce(sum(v.qty) filter (where v.kind = 'RETURN' and v.moved_on >= p_from), 0) as returned, coalesce(sum(v.qty) filter (where v.kind = 'CLOSING' and v.moved_on >= p_from), 0) as closing,
        coalesce(sum(v.qty) filter (where v.kind = 'SCRAP' and v.moved_on >= p_from), 0) as scrap, coalesce(sum(v.qty) filter (where v.kind = 'WASTE' and v.moved_on >= p_from), 0) as waste,
        coalesce(sum(v.qty) filter (where v.kind = 'LOSS' and v.moved_on >= p_from), 0) as loss, coalesce(sum(v.qty) filter (where v.kind = 'BY_PRODUCT' and v.moved_on >= p_from), 0) as by_product,
        coalesce(sum(v.qty) filter (where v.kind = 'OTHER_OUT' and v.moved_on >= p_from), 0) as other_out
      from o join cst.fn_made_moves(p_tenant) v on v.order_id = o.order_id where v.moved_on <= p_to group by o.order_id, v.item_code, v.lot_no, v.stage, o.done),
    r as (select s.*, s.opening + s.issued + s.added - s.returned - s.closing - s.scrap - s.waste - s.loss - s.by_product - s.other_out as left_over from s),
    -- what the product holds by the figures, for each material of a finished order
    n as (select o.order_id, l.item_code, sum(q.net) as net, min(k.layer) as layer from o join cst.norm k on k.id = o.norm_id join cst.norm_line l on l.norm_id = k.id
      cross join lateral cst.fn_norm_need(v_co, l, k.basis_qty, o.produced) q where o.done group by o.order_id, l.item_code),
    w as (select r.*, n.net, n.layer, sum(greatest(r.left_over, 0)) over (partition by r.order_id, r.item_code) as total, row_number() over (partition by r.order_id, r.item_code order by r.lot_no, r.stage) as nr
      from r left join n on n.order_id = r.order_id and n.item_code = r.item_code)
  select w.order_id, w.item_code, w.lot_no, w.stage, w.opening, w.issued, w.added, w.returned, c.content, case when w.done then w.closing else w.closing + w.left_over end, w.scrap, w.waste, w.loss, w.by_product, w.other_out,
    case when w.done then w.left_over - c.content else 0 end, case when w.done then w.layer end
  from w cross join lateral (select case when not w.done then 0 when w.net is null then null when w.total > 0 then round(w.net * greatest(w.left_over, 0) / w.total, 10) when w.nr = 1 then w.net else 0 end as content) c;
end $$;

-- 7. The four layers beside each other --------------------------------------------------------------------------------------------------------
-- One row for each product, factory and material. Every variance is a measure of its own; they are never added up.
create function cst.fn_norm_compare(p_tenant uuid, p_from date, p_to date) returns table (item_code text, site_code text, material text, uom text, produced numeric, standard numeric, submitted numeric, accepted numeric,
  actual numeric, actual_relevant numeric, accepted_relevant numeric, standard_yield numeric, accepted_yield numeric, actual_yield numeric, actual_loss numeric, accepted_loss numeric, kinds jsonb, flags text[]) language plpgsql stable set search_path = '' as $$
declare v_co text := core.tenant_org(p_tenant);
begin
  return query
  with o as (select m.* from cst.fn_made(p_tenant) m where m.status = 'FINISHED' and m.finished_on between p_from and p_to),
    fig as (select o.order_id, n.layer, l.item_code as material, q.net, q.gross, l as line, n.basis_qty, o.produced from o cross join (values ('STANDARD'), ('SUBMITTED'), ('ACCEPTED')) y (layer)
      join cst.norm n on n.id = cst.fn_norm_at(p_tenant, y.layer, o.item_code, o.site_code, o.finished_on) join cst.norm_line l on l.norm_id = n.id cross join lateral cst.fn_norm_need(v_co, l, n.basis_qty, o.produced) q),
    act as (select v.order_id, v.item_code as material, sum(case when v.kind in ('OPENING', 'ISSUE', 'ADDITION') then v.qty when v.kind in ('RETURN', 'CLOSING') then -v.qty else 0 end) as used,
        -- only material under a customs regime counts for customs
        sum(case when g.customs_regime in ('TEMPORARY_ADMISSION', 'DRAWBACK', 'FREE_ZONE', 'ECONOMIC_ZONE') then case when v.kind in ('OPENING', 'ISSUE', 'ADDITION') then v.qty when v.kind in ('RETURN', 'CLOSING') then -v.qty else 0 end else 0 end) as relevant,
        coalesce(sum(v.qty) filter (where v.kind in ('SCRAP', 'WASTE', 'LOSS')), 0) as lost
      from o join cst.fn_made_moves(p_tenant) v on v.order_id = o.order_id left join goods_services.lot g on g.organization_uid = v_co and g.item_code = v.item_code and g.lot_no = v.lot_no group by v.order_id, v.item_code),
    pairs as (select f.order_id, f.material from fig f union select a.order_id, a.material from act a),
    lay as (select f.order_id, f.material, sum(f.gross) filter (where f.layer = 'STANDARD') as std, sum(f.net) filter (where f.layer = 'STANDARD') as std_net, sum(f.gross) filter (where f.layer = 'SUBMITTED') as sub,
        sum(f.gross) filter (where f.layer = 'ACCEPTED') as acc, sum(f.net) filter (where f.layer = 'ACCEPTED') as acc_net from fig f group by f.order_id, f.material),
    one as (select o.item_code, o.site_code, p.material, o.order_id, o.produced, l.std, l.std_net, l.sub, l.acc, l.acc_net, coalesce(a.used, 0) as used, coalesce(a.relevant, 0) as relevant, coalesce(a.lost, 0) as lost,
        case when coalesce(a.used, 0) > 0 then l.acc * a.relevant / a.used else 0 end as acc_relevant, exists (select 1 from cst.norm n where n.id = cst.fn_norm_at(p_tenant, 'ACCEPTED', o.item_code, o.site_code, o.finished_on)) as has_acc
      from pairs p join o on o.order_id = p.order_id left join lay l on l.order_id = p.order_id and l.material = p.material left join act a on a.order_id = p.order_id and a.material = p.material),
    k as (select o.item_code, o.site_code, x.material, x.code, sum(x.std) as std, sum(x.sub) as sub, sum(x.acc) as acc, sum(x.act) as act from o join (
        select f.order_id, f.material, z.loss_code as code, case f.layer when 'STANDARD' then z.qty end as std, case f.layer when 'SUBMITTED' then z.qty end as sub, case f.layer when 'ACCEPTED' then z.qty end as acc, null::numeric as act
          from fig f cross join lateral cst.fn_norm_losses(v_co, f.line, f.basis_qty, f.produced) z
        union all select v.order_id, v.item_code, v.loss_code, null, null, null, v.qty from cst.fn_made_moves(p_tenant) v where v.kind in ('SCRAP', 'WASTE', 'LOSS')) x on x.order_id = o.order_id group by o.item_code, o.site_code, x.material, x.code),
    t as (select e.item_code, e.site_code, e.material, sum(e.produced) as produced, sum(e.std) as std, sum(e.std_net) as std_net, sum(e.sub) as sub, sum(e.acc) as acc, sum(e.acc_net) as acc_net, sum(e.used) as used, sum(e.relevant) as relevant,
        sum(e.lost) as lost, sum(e.acc_relevant) as acc_relevant, bool_and(e.has_acc) as has_acc, bool_or(e.acc is null) as acc_lacks, bool_or(e.std is null) as std_lacks from one e group by e.item_code, e.site_code, e.material)
  select t.item_code, t.site_code, t.material, g.base_uom, t.produced, t.std, t.sub, t.acc, t.used, t.relevant, round(t.acc_relevant, 10),
    round(t.std_net * 100 / nullif(t.std, 0), 6), round(t.acc_net * 100 / nullif(t.acc, 0), 6), round(coalesce(t.std_net, t.acc_net) * 100 / nullif(t.used, 0), 6), t.lost, t.acc - t.acc_net,
    coalesce((select jsonb_agg(jsonb_build_object('code', k.code, 'standard', k.std, 'submitted', k.sub, 'accepted', k.acc, 'actual', k.act) order by d.sort) from k join cst.loss_kind d on d.code = k.code
      where k.item_code = t.item_code and k.site_code is not distinct from t.site_code and k.material = t.material), '[]'),
    array_remove(array[case when t.std_lacks then 'NO_STANDARD' end, case when not t.has_acc then 'NO_ACCEPTANCE' when t.acc_lacks then 'NOT_IN_ACCEPTANCE' end, case when t.relevant > t.acc_relevant and t.has_acc then 'OVER_ACCEPTED' end,
      case when exists (select 1 from k where k.item_code = t.item_code and k.site_code is not distinct from t.site_code and k.material = t.material and k.act > 0 and k.acc is null) and t.has_acc then 'LOSS_NOT_ACCEPTED' end], null)
  from t left join goods_services.goods_services g on g.organization_uid = v_co and g.item_code = t.material;
end $$;

-- How a submission and its answer differ, for each material
create function cst.fn_norm_gap(p_submission uuid, p_accepted uuid) returns table (material text, kinds text[], submitted numeric, accepted numeric, uom text) language sql stable set search_path = '' as $$
  with n as (select n.*, core.tenant_org(n.tenant_id) as org from cst.norm n where n.id in (p_submission, p_accepted)),
    l as (select n.id = p_submission as mine, l.item_code, sum(q.gross) as gross, sum(q.net) as net from n join cst.norm_line l on l.norm_id = n.id cross join lateral cst.fn_norm_need(n.org, l, n.basis_qty, 1) q group by 1, 2),
    k as (select n.id = p_submission as mine, l.item_code, z.loss_code, bool_or(z.recoverable) as recoverable, sum(z.qty) as qty from n join cst.norm_line l on l.norm_id = n.id cross join lateral cst.fn_norm_losses(n.org, l, n.basis_qty, 1) z group by 1, 2, 3),
    d as (select coalesce(a.item_code, b.item_code) as item, a.gross as sub, b.gross as acc, a.net as sub_net, b.net as acc_net from (select * from l where mine) a full join (select * from l where not mine) b on b.item_code = a.item_code),
    j as (select coalesce(a.item_code, b.item_code) as item, a.loss_code as mine, b.loss_code as theirs, a.recoverable as r1, b.recoverable as r2, a.qty as q1, b.qty as q2
      from (select * from k where mine) a full join (select * from k where not mine) b on b.item_code = a.item_code and b.loss_code = a.loss_code),
    e as (select d.item, d.sub, d.acc, array_remove(array[case when d.acc is null then 'REFUSED_MATERIAL' when d.sub is null then 'ADDED_MATERIAL' end, case when d.acc < d.sub then 'LOWER_CONSUMPTION' when d.acc > d.sub then 'HIGHER_CONSUMPTION' end,
        case when round(d.sub_net * d.acc - d.acc_net * d.sub, 8) <> 0 then 'DIFFERENT_YIELD' end, case when round((d.sub - d.sub_net) - (d.acc - d.acc_net), 8) <> 0 then 'DIFFERENT_LOSS' end,
        case when d.sub is not null and d.acc is not null and exists (select 1 from j where j.item = d.item and j.theirs is null) then 'REFUSED_LOSS_KIND' end,
        case when d.sub is not null and d.acc is not null and exists (select 1 from j where j.item = d.item and (j.mine is null or j.r1 <> j.r2 or j.theirs is not null and round(j.q1 - j.q2, 8) <> 0)) then 'RECLASSIFIED' end], null) as kinds from d)
  select e.item, e.kinds, e.sub, e.acc, g.base_uom from e cross join (select min(n.org) as org from n) o left join goods_services.goods_services g on g.organization_uid = o.org and g.item_code = e.item where cardinality(e.kinds) > 0
$$;

-- 8. Changes ----------------------------------------------------------------------------------------------------------------------------------
create function cst.fn_ica_tenant() returns uuid language plpgsql set search_path = '' as $$
declare v_t uuid := cst.fn_manager_tenant();
begin
  if not public.fn_module_on(v_t, 'ICA') then raise exception 'This module is switched off for this organization. The Logistics Manager can switch it on in Settings.'; end if;
  return v_t;
end $$;

-- A product may be made of parts that have figures of their own, never of itself
create function cst.fn_norm_circular(p_tenant uuid, p_layer text, p_item text, p_part text) returns boolean language sql stable set search_path = '' as $$
  with recursive d as (select p_part as code union select l.item_code from d join cst.norm n on n.tenant_id = p_tenant and n.layer = p_layer and n.item_code = d.code and n.status in ('DRAFT', 'APPROVED', 'SENT', 'ANSWERED') join cst.norm_line l on l.norm_id = n.id)
  select exists (select 1 from d where d.code = p_item)
$$;

-- The lines of a draft are written again as a whole
create function cst.fn_norm_lines_set(n cst.norm, p_lines jsonb) returns void language plpgsql set search_path = '' as $$
declare v_co text := core.tenant_org(n.tenant_id); l jsonb; x jsonb; i integer := 0; v_item text; v_base text; v_uom text; v_basis text; v_qty numeric; v_pct numeric; v_method text; v_batch numeric; a record;
begin
  delete from cst.norm_line where norm_id = n.id;
  if jsonb_array_length(coalesce(p_lines, '[]')) = 0 then raise exception 'Add at least one material'; end if;
  for l in select value from jsonb_array_elements(p_lines) loop
    i := i + 1; v_item := l ->> 'item_code'; v_basis := coalesce(nullif(l ->> 'loss_basis', ''), 'NONE'); v_method := coalesce(nullif(l ->> 'method', ''), 'PER_UNIT');
    v_qty := nullif(l ->> 'qty', '')::numeric; v_batch := case when v_method = 'PER_BATCH' then nullif(l ->> 'batch_qty', '')::numeric end;
    select g.base_uom into v_base from goods_services.goods_services g where g.organization_uid = v_co and g.item_code = v_item;
    if v_base is null then raise exception 'Line %: choose the material', i; end if;
    if coalesce(v_qty, 0) <= 0 then raise exception 'Line %: the quantity must be more than 0', i; end if;
    if v_method = 'PER_BATCH' and coalesce(v_batch, 0) <= 0 then raise exception 'Line %: enter how many products one batch makes', i; end if;
    if cst.fn_norm_circular(n.tenant_id, n.layer, n.item_code, v_item) then raise exception 'Line %: % is made of this product. A product is not made of itself.', i, v_item; end if;
    v_uom := coalesce(nullif(l ->> 'uom', ''), v_base);
    perform goods_services.convert_qty(v_co, v_item, 1, v_uom, v_base);
    for x in select value from jsonb_array_elements(coalesce(l -> 'losses', '[]')) loop
      if not exists (select 1 from cst.loss_kind k where k.code = x ->> 'code') then raise exception 'Line %: choose the kind of loss', i; end if;
      if coalesce(nullif(x ->> 'pct', '')::numeric, 0) <= 0 then raise exception 'Line %: enter the percentage of the loss', i; end if;
    end loop;
    if (select count(*) <> count(distinct z ->> 'code') from jsonb_array_elements(coalesce(l -> 'losses', '[]')) z) then raise exception 'Line %: a kind of loss is there twice', i; end if;
    select coalesce(sum((z ->> 'pct')::numeric), 0) into v_pct from jsonb_array_elements(coalesce(l -> 'losses', '[]')) z;
    if v_basis = 'NONE' and v_pct > 0 then raise exception 'Line %: say what the percentage is taken of', i; end if;
    if v_basis in ('GROSS', 'INCLUDED', 'YIELD') and v_pct >= 100 then raise exception 'Line %: the losses must stay below 100 percent', i; end if;
    if v_basis = 'YIELD' and v_pct > 100 - n.yield_pct then raise exception 'Line %: the losses are more than the stages lose', i; end if;
    select * into a from cst.fn_norm_amounts(v_qty, v_basis, v_pct, n.yield_pct);
    insert into cst.norm_line (norm_id, tenant_id, line_no, item_code, stage, method, batch_qty, loss_basis, losses, loss_pct, net_qty, gross_qty, uom, note)
      values (n.id, n.tenant_id, i, v_item, nullif(trim(l ->> 'stage'), ''), v_method, v_batch, v_basis,
        coalesce((select jsonb_agg(jsonb_build_object('code', z ->> 'code', 'pct', (z ->> 'pct')::numeric, 'recoverable', coalesce((z ->> 'recoverable')::boolean, (select k.recoverable from cst.loss_kind k where k.code = z ->> 'code')))) from jsonb_array_elements(l -> 'losses') z), '[]'),
        case when v_basis = 'YIELD' then 100 - n.yield_pct else v_pct end, a.net, a.gross, v_uom, nullif(trim(l ->> 'note'), ''));
  end loop;
end $$;

create function cst.fn_stage_yield(p_stages jsonb) returns numeric language plpgsql immutable set search_path = '' as $$
declare x jsonb; y numeric := 100; v numeric;
begin
  for x in select value from jsonb_array_elements(coalesce(p_stages, '[]')) loop
    v := nullif(x ->> 'yield_pct', '')::numeric;
    if nullif(trim(x ->> 'name'), '') is null or v is null or v <= 0 or v > 100 then raise exception 'Each stage needs a name and a yield above 0 and up to 100 percent'; end if;
    y := y * v / 100;
  end loop;
  return round(y, 10);
end $$;

create function public.fn_ica_norm_save(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_t uuid; v_co text; v_id uuid := nullif(p ->> 'id', '')::uuid; n cst.norm; s cst.norm; v_layer text := p ->> 'layer'; v_item text := p ->> 'item_code'; v_site text := nullif(p ->> 'site_code', ''); v_no text := nullif(trim(p ->> 'norm_no'), ''); v_uom text; v_yield numeric;
  v_prev uuid := nullif(p ->> 'previous_id', '')::uuid; v_source uuid := nullif(p ->> 'source_id', '')::uuid; v_version integer := 1;
begin
  perform public.fn_need_module('ICA');
  v_t := cst.fn_ica_tenant(); v_co := core.tenant_org(v_t);
  if v_layer is null or v_layer not in ('STANDARD', 'SUBMITTED', 'ACCEPTED') then raise exception 'Choose whose figures these are'; end if;
  select g.base_uom into v_uom from goods_services.goods_services g where g.organization_uid = v_co and g.item_code = v_item;
  if v_uom is null then raise exception 'Choose the product'; end if;
  if v_site is not null and not exists (select 1 from goods_services.site x where x.organization_uid = v_co and x.site_code = v_site) then raise exception 'Choose the factory'; end if;
  v_yield := cst.fn_stage_yield(p -> 'stages');
  if v_source is not null then
    select * into s from cst.norm where id = v_source and tenant_id = v_t;
    if s.id is null or s.layer is distinct from (case v_layer when 'SUBMITTED' then 'STANDARD' when 'ACCEPTED' then 'SUBMITTED' end) or s.status in ('DRAFT', 'WITHDRAWN') then raise exception 'Choose approved figures of the organization, or a submission that was sent'; end if;
    if s.item_code <> v_item then raise exception 'These figures are for another product'; end if;
  end if;
  if v_id is null then
    if v_prev is not null then
      select * into s from cst.norm where id = v_prev and tenant_id = v_t and layer = v_layer and item_code = v_item;
      if s.id is null then raise exception 'The version before was not found'; end if;
      v_no := s.norm_no; v_version := (select max(x.version) + 1 from cst.norm x where x.tenant_id = v_t and x.layer = v_layer and x.norm_no = s.norm_no);
    end if;
    if v_no is null then select case v_layer when 'STANDARD' then 'STD-' when 'SUBMITTED' then 'SUB-' else 'ACC-' end || (count(distinct x.norm_no) + 1) into v_no from cst.norm x where x.tenant_id = v_t and x.layer = v_layer; end if;
    insert into cst.norm (tenant_id, layer, norm_no, version, previous_id, item_code, uom) values (v_t, v_layer, v_no, v_version, v_prev, v_item, v_uom) returning id into v_id;
  else
    select * into n from cst.norm where id = v_id and tenant_id = v_t for update;
    if n.id is null then raise exception 'Figures not found'; end if;
    if n.status <> 'DRAFT' then raise exception 'These figures are no draft any more. Make a new version.'; end if;
    if n.layer <> v_layer then raise exception 'The layer of the figures stays'; end if;
  end if;
  update cst.norm set item_code = v_item, uom = v_uom, site_code = v_site, source_id = v_source, basis_qty = coalesce(nullif(p ->> 'basis_qty', '')::numeric, 1), stages = coalesce(p -> 'stages', '[]'), yield_pct = v_yield,
    recipe_id = (select r.recipe_id from goods_services.recipe r where r.organization_uid = v_co and r.recipe_id = nullif(p ->> 'recipe_id', '')::bigint and r.item_code = v_item),
    valid_from = nullif(p ->> 'valid_from', '')::date, valid_to = nullif(p ->> 'valid_to', '')::date, application_no = nullif(trim(p ->> 'application_no'), ''), submitted_on = nullif(p ->> 'submitted_on', '')::date,
    document_no = nullif(trim(p ->> 'document_no'), ''), document_on = nullif(p ->> 'document_on', '')::date, study_ref = nullif(trim(p ->> 'study_ref'), ''), conditions = nullif(trim(p ->> 'conditions'), ''),
    justification = nullif(trim(p ->> 'justification'), ''), note = nullif(trim(p ->> 'note'), ''), prepared_by = auth.uid(), updated_at = now() where id = v_id returning * into n;
  perform cst.fn_norm_lines_set(n, p -> 'lines');
  return v_id;
exception
  when unique_violation then raise exception 'You already have figures with this number';
end $$;

-- An answer of the authority that differs from the submission opens a disagreement for each material
create function cst.fn_disputes_open(p_submission uuid, p_accepted uuid) returns void language sql set search_path = '' as $$
  insert into cst.norm_dispute (tenant_id, submission_id, accepted_id, material, kinds, submitted_gross, accepted_gross, uom)
    select s.tenant_id, s.id, p_accepted, g.material, g.kinds, g.submitted, g.accepted, g.uom from cst.norm s cross join lateral cst.fn_norm_gap(p_submission, p_accepted) g where s.id = p_submission
$$;

create function public.fn_ica_norm_step(p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v_t uuid; n cst.norm; act text := p ->> 'action'; v_note text := nullif(trim(p ->> 'note'), '');
begin
  perform public.fn_need_module('ICA');
  v_t := cst.fn_ica_tenant();
  select * into n from cst.norm where id = nullif(p ->> 'id', '')::uuid and tenant_id = v_t for update;
  if n.id is null then raise exception 'Figures not found'; end if;
  if not coalesce(case act when 'APPROVE' then n.layer <> 'SUBMITTED' and n.status = 'DRAFT' when 'SEND' then n.layer = 'SUBMITTED' and n.status = 'DRAFT' when 'REFUSED' then n.status = 'SENT'
      when 'VERIFY' then n.layer = 'ACCEPTED' and n.status in ('APPROVED', 'REPLACED') and n.verified_at is null when 'WITHDRAW' then n.status in ('DRAFT', 'APPROVED', 'SENT') end, false) then
    raise exception 'This step is not possible now. Open the figures again: they may have changed.'; end if;
  if act in ('REFUSED', 'WITHDRAW', 'VERIFY') and v_note is null then raise exception 'Enter the reason'; end if;
  if act = 'APPROVE' then
    if n.valid_from is null then raise exception 'Enter from which day the figures hold'; end if;
    if n.layer = 'ACCEPTED' and (n.document_no is null or n.document_on is null) then raise exception 'Enter the number and the day of the document of the authority'; end if;
    if n.layer = 'ACCEPTED' and not exists (select 1 from cst.paper f where f.about = 'NORM' and f.about_id = n.id and f.kind = 'DECISION' and f.removed_at is null) then raise exception 'Add the document of the authority first. Without it the figures cannot be recorded as accepted.'; end if;
    perform cst.fn_two_people(v_t, n.prepared_by);
    update cst.norm set status = 'REPLACED', valid_to = case when valid_from < n.valid_from then least(coalesce(valid_to, 'infinity'), n.valid_from - 1) else valid_to end, updated_at = now()
      where tenant_id = v_t and layer = n.layer and item_code = n.item_code and site_code is not distinct from n.site_code and status = 'APPROVED' and valid_from <= n.valid_from;
    update cst.norm set status = 'APPROVED', approved_by = auth.uid(), approved_at = now(), updated_at = now() where id = n.id;
    if n.layer = 'ACCEPTED' and n.source_id is not null then
      update cst.norm set status = 'ANSWERED', updated_at = now() where id = n.source_id and status = 'SENT';
      perform cst.fn_disputes_open(n.source_id, n.id);
    end if;
  elsif act = 'SEND' then
    if n.application_no is null or n.submitted_on is null then raise exception 'Enter the number and the day of the application'; end if;
    update cst.norm set status = 'SENT', approved_by = auth.uid(), approved_at = now(), updated_at = now() where id = n.id;
  elsif act = 'REFUSED' then
    update cst.norm set status = 'REFUSED', reason = v_note, updated_at = now() where id = n.id;
    insert into cst.norm_dispute (tenant_id, submission_id, kinds) values (v_t, n.id, '{REFUSED}');
  elsif act = 'VERIFY' then
    perform cst.fn_two_people(v_t, n.prepared_by);
    update cst.norm set verified_by = auth.uid(), verified_at = now(), verified_how = left(v_note, 500), updated_at = now() where id = n.id;
  else
    update cst.norm set status = 'WITHDRAWN', reason = v_note, updated_at = now() where id = n.id;
  end if;
end $$;

create function public.fn_ica_treatment_save(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_t uuid; v_id uuid;
begin
  perform public.fn_need_module('ICA');
  v_t := cst.fn_ica_tenant();
  if not exists (select 1 from cst.loss_kind k where k.code = p ->> 'loss_code') then raise exception 'Choose the kind of loss'; end if;
  if nullif(p ->> 'valid_from', '') is null then raise exception 'Enter from which day this holds'; end if;
  if p ->> 'party' = 'ICA' and nullif(trim(p ->> 'evidence'), '') is null then raise exception 'Enter the paper in which the authority says so'; end if;
  insert into cst.loss_treatment as x (tenant_id, loss_code, party, accepted, physically_recoverable, commercially_recoverable, stock_treatment, cost_treatment, customs_treatment, approved_pct, basis, disposal, evidence, valid_from)
    values (v_t, p ->> 'loss_code', p ->> 'party', coalesce((p ->> 'accepted')::boolean, true), coalesce((p ->> 'physically_recoverable')::boolean, false), coalesce((p ->> 'commercially_recoverable')::boolean, false), p ->> 'stock_treatment', p ->> 'cost_treatment',
      p ->> 'customs_treatment', nullif(p ->> 'approved_pct', '')::numeric, coalesce(nullif(p ->> 'basis', ''), 'GROSS'), nullif(trim(p ->> 'disposal'), ''), nullif(trim(p ->> 'evidence'), ''), (p ->> 'valid_from')::date)
    on conflict (tenant_id, loss_code, party, valid_from) do update set accepted = excluded.accepted, physically_recoverable = excluded.physically_recoverable, commercially_recoverable = excluded.commercially_recoverable,
      stock_treatment = excluded.stock_treatment, cost_treatment = excluded.cost_treatment, customs_treatment = excluded.customs_treatment, approved_pct = excluded.approved_pct, basis = excluded.basis, disposal = excluded.disposal,
      evidence = excluded.evidence, updated_by = auth.uid(), updated_at = now() returning x.id into v_id;
  return v_id;
exception when check_violation or not_null_violation then raise exception 'Choose how this loss is treated in stock, in cost and by customs';
end $$;

create function public.fn_ica_use_save(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_t uuid; v_id uuid; v_recipe bigint := nullif(p ->> 'recipe_id', '')::bigint;
begin
  perform public.fn_need_module('ICA');
  v_t := cst.fn_ica_tenant();
  if coalesce(p ->> 'purpose', '') not in ('ENGINEERING', 'MANUFACTURING', 'COSTING', 'CUSTOMS', 'ORIGIN') then raise exception 'Choose what the bill of material is used for'; end if;
  if not exists (select 1 from goods_services.recipe r where r.organization_uid = core.tenant_org(v_t) and r.recipe_id = v_recipe and r.item_code = p ->> 'item_code' and r.status <> 'DRAFT') then raise exception 'Choose an approved bill of material of this product'; end if;
  if nullif(p ->> 'valid_from', '') is null then raise exception 'Enter from which day this holds'; end if;
  insert into cst.bom_use as x (tenant_id, item_code, purpose, recipe_id, valid_from) values (v_t, p ->> 'item_code', p ->> 'purpose', v_recipe, (p ->> 'valid_from')::date)
    on conflict (tenant_id, item_code, purpose, valid_from) do update set recipe_id = excluded.recipe_id, created_by = auth.uid(), created_at = now() returning x.id into v_id;
  return v_id;
end $$;

create function public.fn_ica_order_save(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_t uuid; v_co text; v_id uuid := nullif(p ->> 'id', '')::uuid; o cst.making_order; v_no text := nullif(trim(p ->> 'order_no'), ''); v_item text := p ->> 'item_code'; v_site text := nullif(p ->> 'site_code', ''); v_day date := cst.fn_day(p ->> 'started_on'); v_uom text; v_first date;
begin
  perform public.fn_need_module('ICA');
  v_t := cst.fn_ica_tenant(); v_co := core.tenant_org(v_t);
  select g.base_uom into v_uom from goods_services.goods_services g where g.organization_uid = v_co and g.item_code = v_item;
  if v_uom is null then raise exception 'Choose the product'; end if;
  if v_site is not null and not exists (select 1 from goods_services.site x where x.organization_uid = v_co and x.site_code = v_site) then raise exception 'Choose the factory'; end if;
  if coalesce(nullif(p ->> 'planned', '')::numeric, 0) <= 0 then raise exception 'Quantity must be more than 0'; end if;
  if v_id is null then
    if v_no is null then select 'MO-' || to_char(current_date, 'YYYY') || '-' || (count(*) + 1) into v_no from cst.making_order x where x.tenant_id = v_t; end if;
    insert into cst.making_order (tenant_id, order_no, item_code, uom, planned, started_on) values (v_t, v_no, v_item, v_uom, (p ->> 'planned')::numeric, v_day) returning id into v_id;
  else
    select * into o from cst.making_order where id = v_id and tenant_id = v_t for update;
    if o.id is null then raise exception 'Order not found'; end if;
    if o.status <> 'OPEN' then raise exception 'Only an open order can be changed'; end if;
    select min(m.moved_on) into v_first from cst.making_move m where m.order_id = o.id;
    if v_first is not null and o.item_code <> v_item then raise exception 'This order has movements: its product stays'; end if;
    if v_day > v_first then raise exception 'The first movement was on %. The order cannot start after it.', v_first; end if;
  end if;
  update cst.making_order set order_no = coalesce(v_no, order_no), batch_no = nullif(trim(p ->> 'batch_no'), ''), item_code = v_item, site_code = v_site, uom = v_uom, planned = (p ->> 'planned')::numeric, started_on = v_day, note = nullif(trim(p ->> 'note'), ''),
    prepared_by = auth.uid(), updated_at = now() where id = v_id;
  return v_id;
exception when unique_violation then raise exception 'You already have an order with this number';
end $$;

-- What is still in work of a material (or of one lot of it)
create function cst.fn_making_left(p_order uuid, p_item text, p_lot text) returns numeric language sql stable set search_path = '' as $$
  select coalesce(sum(case when m.reverses_id is null then 1 else -1 end * case when m.kind in ('OPENING', 'ISSUE', 'ADDITION') then m.qty when m.kind = 'REWORK' then 0 else -m.qty end), 0)
  from cst.making_move m where m.order_id = p_order and m.item_code = p_item and m.lot_no is not distinct from p_lot
$$;
-- Scrap that was not yet given away with a paper
create function cst.fn_scrap_left(p_tenant uuid, p_item text) returns numeric language sql stable set search_path = '' as $$
  select coalesce(sum(case when m.reverses_id is null then 1 else -1 end * case m.kind when 'SCRAP' then m.qty else -m.qty end), 0) from cst.making_move m where m.tenant_id = p_tenant and m.item_code = p_item and m.kind in ('SCRAP', 'SCRAP_OUT')
$$;

create function public.fn_ica_move_save(p jsonb) returns bigint language plpgsql security definer set search_path = '' as $$
declare v_t uuid; v_co text; o cst.making_order; v_kind text := p ->> 'kind'; v_item text := p ->> 'item_code'; v_lot text := nullif(p ->> 'lot_no', ''); v_q numeric := nullif(p ->> 'qty', '')::numeric; v_day date := cst.fn_day(p ->> 'moved_on');
  v_loss text := nullif(p ->> 'loss_code', ''); v_out text := nullif(p ->> 'output_code', ''); v_ref text := nullif(trim(p ->> 'reference'), ''); v_left numeric; v_bucket text; v_in date; v_id bigint;
begin
  perform public.fn_need_module('ICA');
  v_t := cst.fn_ica_tenant(); v_co := core.tenant_org(v_t);
  if v_kind is null or v_kind not in ('OPENING', 'ISSUE', 'ADDITION', 'RETURN', 'CLOSING', 'SCRAP', 'WASTE', 'LOSS', 'BY_PRODUCT', 'OTHER_OUT', 'REWORK', 'SCRAP_OUT') then raise exception 'Choose what happened'; end if;
  if coalesce(v_q, 0) <= 0 then raise exception 'Quantity must be more than 0'; end if;
  if not exists (select 1 from goods_services.goods_services g where g.organization_uid = v_co and g.item_code = v_item) then raise exception 'Choose the goods'; end if;
  if v_kind = 'SCRAP_OUT' then
    if v_ref is null then raise exception 'Enter the paper that allows the scrap to leave'; end if;
    v_left := cst.fn_scrap_left(v_t, v_item);
    if v_q > v_left then raise exception 'Only % of % can be taken', trim_scale(greatest(v_left, 0)), v_item using errcode = '23514'; end if;
    v_lot := null;
  else
    select * into o from cst.making_order where id = nullif(p ->> 'order_id', '')::uuid and tenant_id = v_t for update;
    if o.id is null then raise exception 'Order not found'; end if;
    if o.status <> 'OPEN' then raise exception 'Only an open order can be changed'; end if;
    if v_day < o.started_on then raise exception 'The order starts on %', o.started_on; end if;
    if v_item = o.item_code then raise exception 'A product is not made of itself'; end if;
  end if;
  if v_lot is not null then
    select l.received_on into v_in from goods_services.lot l where l.organization_uid = v_co and l.item_code = v_item and l.lot_no = v_lot;
    if v_in is null then raise exception 'Lot % of % was not found', v_lot, v_item; end if;
    if v_day < v_in then raise exception 'Lot % came in on %', v_lot, v_in; end if;
  end if;
  if v_kind in ('SCRAP', 'WASTE', 'LOSS', 'REWORK') then
    select k.bucket into v_bucket from cst.loss_kind k where k.code = v_loss;
    if v_bucket is null then raise exception 'Choose the kind of loss'; end if;
    if (v_kind = 'REWORK') <> (v_bucket = 'REWORK') then raise exception 'Rework stays in work and is written down as rework only'; end if;
  else v_loss := null; end if;
  if v_kind = 'BY_PRODUCT' then
    if v_out is null or v_out = o.item_code or not exists (select 1 from goods_services.goods_services g where g.organization_uid = v_co and g.item_code = v_out) then raise exception 'Choose the by-product'; end if;
  else v_out := null; end if;
  if v_kind not in ('OPENING', 'ISSUE', 'ADDITION', 'SCRAP_OUT') then
    v_left := cst.fn_making_left(o.id, v_item, v_lot);
    if v_q > v_left then raise exception 'Only % of % is in work', trim_scale(greatest(v_left, 0)), coalesce(v_lot, v_item) using errcode = '23514'; end if;
  end if;
  insert into cst.making_move (tenant_id, order_id, kind, item_code, lot_no, stage, loss_code, output_code, qty, moved_on, reference, reason)
    values (v_t, o.id, v_kind, v_item, v_lot, nullif(trim(p ->> 'stage'), ''), v_loss, v_out, v_q, v_day, v_ref, nullif(trim(p ->> 'reason'), '')) returning id into v_id;
  return v_id;
end $$;

create function public.fn_ica_move_undo(p_move bigint, p_reason text) returns void language plpgsql security definer set search_path = '' as $$
declare v_t uuid; m cst.making_move;
begin
  perform public.fn_need_module('ICA');
  v_t := cst.fn_ica_tenant();
  select * into m from cst.making_move where id = p_move and tenant_id = v_t;
  if m.id is null then raise exception 'Movement not found'; end if;
  if nullif(trim(p_reason), '') is null then raise exception 'Enter the reason'; end if;
  if m.reverses_id is not null or exists (select 1 from cst.making_move b where b.reverses_id = m.id) then raise exception 'This movement was already taken back'; end if;
  if m.order_id is not null and not exists (select 1 from cst.making_order o where o.id = m.order_id and o.status = 'OPEN') then raise exception 'Only an open order can be changed'; end if;
  insert into cst.making_move (tenant_id, order_id, kind, item_code, lot_no, stage, loss_code, output_code, qty, moved_on, reference, reason, reverses_id)
    values (v_t, m.order_id, m.kind, m.item_code, m.lot_no, m.stage, m.loss_code, m.output_code, m.qty, m.moved_on, m.reference, left(trim(p_reason), 500), m.id);
  if m.order_id is not null and cst.fn_making_left(m.order_id, m.item_code, m.lot_no) < 0 or m.kind = 'SCRAP' and cst.fn_scrap_left(v_t, m.item_code) < 0 then
    raise exception 'These goods were moved on since. Take the later movement back first.' using errcode = '23514'; end if;
end $$;

create function public.fn_ica_order_step(p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v_t uuid; act text := p ->> 'action'; v_note text := nullif(trim(p ->> 'note'), ''); o cst.making_order; v_day date := cst.fn_day(p ->> 'day'); v_last date; v_made numeric := nullif(p ->> 'produced', '')::numeric;
begin
  perform public.fn_need_module('ICA');
  v_t := cst.fn_ica_tenant();
  select * into o from cst.making_order where id = nullif(p ->> 'id', '')::uuid and tenant_id = v_t for update;
  if o.id is null then raise exception 'Order not found'; end if;
  if not coalesce((act in ('FINISH', 'CANCEL') and o.status = 'OPEN') or (act = 'BACK' and o.status = 'FINISHED'), false) then raise exception 'This step is not possible now. Open the order again: it may have changed.'; end if;
  if act in ('BACK', 'CANCEL') and v_note is null then raise exception 'Enter the reason'; end if;
  if act = 'FINISH' then
    if coalesce(v_made, -1) < 0 then raise exception 'Enter how much was made'; end if;
    select max(m.moved_on) into v_last from cst.making_move m where m.order_id = o.id;
    if v_last is null then raise exception 'No material is in work for this order'; end if;
    if v_day < v_last then raise exception 'The last movement was on %. The order cannot end before it.', v_last; end if;
    update cst.making_order set status = 'FINISHED', produced = v_made, finished_on = v_day, finished_by = auth.uid(), reason = v_note, updated_at = now() where id = o.id;
  elsif act = 'BACK' then
    update cst.making_order set status = 'OPEN', produced = null, finished_on = null, finished_by = null, reason = v_note, updated_at = now() where id = o.id;
  else
    if exists (select 1 from cst.making_move m where m.order_id = o.id and m.reverses_id is null and not exists (select 1 from cst.making_move b where b.reverses_id = m.id)) then raise exception 'Take the movements of this order back first'; end if;
    update cst.making_order set status = 'CANCELLED', reason = v_note, updated_at = now() where id = o.id;
  end if;
end $$;

create function public.fn_ica_dispute_save(p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v_t uuid; d cst.norm_dispute; act text := nullif(p ->> 'action', ''); v_impact numeric := nullif(p ->> 'impact', '')::numeric; v_ref text := nullif(trim(p ->> 'reference'), ''); v_note text := nullif(trim(p ->> 'note'), '');
begin
  perform public.fn_need_module('ICA');
  v_t := cst.fn_ica_tenant();
  select * into d from cst.norm_dispute where id = nullif(p ->> 'id', '')::uuid and tenant_id = v_t for update;
  if d.id is null then raise exception 'Disagreement not found'; end if;
  if act is not null then
    if not coalesce(case act when 'OBJECT' then d.status = 'OPEN' when 'RESUBMIT' then d.status in ('OPEN', 'OBJECTED', 'APPEALED') when 'APPEAL' then d.status in ('OBJECTED', 'RESUBMITTED') when 'REVISE' then d.status in ('OBJECTED', 'RESUBMITTED', 'APPEALED')
        when 'CLOSE' then d.status <> 'CLOSED' when 'REOPEN' then d.status = 'CLOSED' end, false) then raise exception 'This step is not possible now. Open the disagreement again: it may have changed.'; end if;
    if act in ('CLOSE', 'REOPEN') and v_note is null then raise exception 'Enter the reason'; end if;
    if act not in ('CLOSE', 'REOPEN') and v_ref is null then raise exception 'Enter the number of the paper'; end if;
    insert into cst.norm_dispute_event (dispute_id, tenant_id, action, happened_on, reference, note) values (d.id, v_t, act, cst.fn_day(p ->> 'day'), v_ref, v_note);
  end if;
  update cst.norm_dispute set position = case when p ? 'position' then nullif(trim(p ->> 'position'), '') else position end, justification = case when p ? 'justification' then nullif(trim(p ->> 'justification'), '') else justification end,
    impact = case when p ? 'impact' then v_impact else impact end, currency = case when p ? 'impact' then case when v_impact is not null then upper(trim(p ->> 'currency')) end else currency end,
    status = case act when 'OBJECT' then 'OBJECTED' when 'RESUBMIT' then 'RESUBMITTED' when 'APPEAL' then 'APPEALED' when 'REVISE' then 'REVISED' when 'CLOSE' then 'CLOSED' when 'REOPEN' then 'OPEN' else status end, updated_at = now() where id = d.id;
exception when check_violation then raise exception 'Enter the amount together with its currency';
end $$;

create function public.fn_cst_paper_save(p jsonb) returns bigint language plpgsql security definer set search_path = '' as $$
declare v_t uuid; v_about text := p ->> 'about'; v_of uuid := nullif(p ->> 'about_id', '')::uuid; o record; v_path text := p ->> 'storage_path'; v_id bigint;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_manager_tenant();
  if not coalesce(v_about = 'NORM' and exists (select 1 from cst.norm n where n.id = v_of and n.tenant_id = v_t), false) then raise exception 'The record of this paper was not found'; end if;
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

create function public.fn_cst_paper_remove(p_id bigint, p_note text) returns void language plpgsql security definer set search_path = '' as $$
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
  update cst.paper set removed_at = now(), removed_by = auth.uid(), removed_why = left(trim(p_note), 2000) where id = f.id;
end $$;

-- 9. What the page reads ----------------------------------------------------------------------------------------------------------------------
create function cst.fn_papers(p_about uuid) returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'kind', f.kind, 'file_name', f.file_name, 'storage_path', f.storage_path, 'size_bytes', f.size_bytes, 'added_on', f.created_at::date,
    'by', (select u.full_name from public.users u where u.id = f.created_by), 'removed_why', f.removed_why) order by f.removed_at is not null, f.id desc), '[]') from cst.paper f where f.about_id = p_about
$$;

create function public.fn_ica_home() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_t uuid := public.current_tenant_id(); v_co text;
begin
  perform public.fn_need_module('ICA');
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not public.fn_is_manager() then raise exception 'This page is for the Logistics Manager and admins.' using errcode = '42501'; end if;
  v_co := core.tenant_org(v_t);
  return jsonb_build_object('organization', v_t, 'on', public.fn_module_on(v_t, 'ICA'),
    'kinds', (select jsonb_agg(to_jsonb(k) - 'sort' order by k.sort) from cst.loss_kind k),
    'treatments', coalesce((select jsonb_agg(to_jsonb(x) - 'tenant_id' - 'updated_by' - 'updated_at' order by x.loss_code, x.party, x.valid_from desc) from cst.loss_treatment x where x.tenant_id = v_t), '[]'),
    'norms', coalesce((select jsonb_agg(to_jsonb(n) - 'tenant_id' - 'created_at' - 'updated_at' - 'prepared_by' - 'approved_by' - 'verified_by' || jsonb_build_object('description', g.description,
        'prepared_by', (select u.full_name from public.users u where u.id = n.prepared_by), 'mine', n.prepared_by = auth.uid(), 'approved_by', (select u.full_name from public.users u where u.id = n.approved_by),
        'verified_by', (select u.full_name from public.users u where u.id = n.verified_by), 'papers', cst.fn_papers(n.id),
        'lines', coalesce((select jsonb_agg(to_jsonb(l) - 'tenant_id' - 'norm_id' - 'id' || jsonb_build_object('description', i.description) order by l.line_no) from cst.norm_line l left join goods_services.goods_services i on i.organization_uid = v_co and i.item_code = l.item_code where l.norm_id = n.id), '[]')) order by n.item_code, n.layer, n.created_at desc)
      from (select * from cst.norm x where x.tenant_id = v_t order by x.created_at desc limit 1000) n left join goods_services.goods_services g on g.organization_uid = v_co and g.item_code = n.item_code), '[]'),
    'uses', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'item_code', b.item_code, 'purpose', b.purpose, 'recipe_id', b.recipe_id, 'version', r.version, 'valid_from', b.valid_from) order by b.item_code, b.purpose, b.valid_from desc) from cst.bom_use b join goods_services.recipe r on r.recipe_id = b.recipe_id where b.tenant_id = v_t), '[]'),
    'orders', coalesce((select jsonb_agg(to_jsonb(o) - 'tenant_id' - 'created_at' - 'updated_at' - 'prepared_by' - 'finished_by' || jsonb_build_object('description', g.description, 'finished_by', (select u.full_name from public.users u where u.id = o.finished_by),
        'moves', coalesce((select jsonb_agg(to_jsonb(m) - 'tenant_id' - 'order_id' - 'created_at' - 'created_by' || jsonb_build_object('uom', i.base_uom, 'undone', exists (select 1 from cst.making_move b where b.reverses_id = m.id), 'by', (select u.full_name from public.users u where u.id = m.created_by)) order by m.id desc)
          from cst.making_move m left join goods_services.goods_services i on i.organization_uid = v_co and i.item_code = m.item_code where m.order_id = o.id), '[]')) order by o.status = 'OPEN' desc, o.started_on desc, o.created_at desc)
      from (select * from cst.making_order x where x.tenant_id = v_t order by x.status = 'OPEN' desc, x.started_on desc limit 500) o left join goods_services.goods_services g on g.organization_uid = v_co and g.item_code = o.item_code), '[]'),
    'scrap', coalesce((select jsonb_agg(jsonb_build_object('item_code', s.item_code, 'uom', g.base_uom, 'made', s.made, 'gone', s.gone, 'left', s.made - s.gone) order by s.item_code) from (select m.item_code, coalesce(sum(case when m.reverses_id is null then m.qty else -m.qty end) filter (where m.kind = 'SCRAP'), 0) as made,
        coalesce(sum(case when m.reverses_id is null then m.qty else -m.qty end) filter (where m.kind = 'SCRAP_OUT'), 0) as gone from cst.making_move m where m.tenant_id = v_t and m.kind in ('SCRAP', 'SCRAP_OUT') group by m.item_code) s
      left join goods_services.goods_services g on g.organization_uid = v_co and g.item_code = s.item_code), '[]'),
    'disputes', coalesce((select jsonb_agg(to_jsonb(d) - 'tenant_id' - 'created_at' - 'updated_at' || jsonb_build_object('item_code', s.item_code, 'submission_no', s.norm_no, 'opened_on', d.created_at::date, 'reason', s.reason,
        'events', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'action', e.action, 'happened_on', e.happened_on, 'reference', e.reference, 'note', e.note, 'by', (select u.full_name from public.users u where u.id = e.created_by)) order by e.id desc) from cst.norm_dispute_event e where e.dispute_id = d.id), '[]')) order by d.status = 'CLOSED', d.created_at desc)
      from cst.norm_dispute d join cst.norm s on s.id = d.submission_id where d.tenant_id = v_t), '[]'),
    'sites', coalesce((select jsonb_agg(jsonb_build_object('code', x.site_code, 'name', coalesce(x.name_en, x.name_ar)) order by x.site_code) from goods_services.site x where x.organization_uid = v_co), '[]'),
    'lots', coalesce((select jsonb_agg(jsonb_build_object('item_code', l.item_code, 'lot_no', l.lot_no, 'regime', l.customs_regime, 'qty', l.qty, 'icd', l.declaration_ref) order by l.received_on desc) from (select * from goods_services.lot y where y.organization_uid = v_co and y.lot_source <> 'PRODUCTION' order by y.received_on desc limit 1000) l), '[]'));
end $$;

-- The bills of material of a product, with their lines as they would be copied into a standard
create function public.fn_ica_recipes(p_item text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_t uuid := public.current_tenant_id(); v_co text;
begin
  perform public.fn_need_module('ICA');
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not public.fn_is_manager() then raise exception 'This page is for the Logistics Manager and admins.' using errcode = '42501'; end if;
  v_co := core.tenant_org(v_t);
  return coalesce((select jsonb_agg(jsonb_build_object('recipe_id', r.recipe_id, 'version', r.version, 'status', r.status, 'effective_from', r.effective_from, 'base_qty', r.base_qty,
      'lines', coalesce((select jsonb_agg(jsonb_build_object('item_code', l.component_code, 'qty', l.qty, 'uom', g.base_uom, 'method', case l.qty_basis when 'FIXED' then 'FIXED' else 'PER_UNIT' end, 'loss_basis', case when l.loss_pct > 0 then 'GROSS' else 'NONE' end,
          'losses', case when l.loss_pct > 0 then jsonb_build_array(jsonb_build_object('code', case l.loss_class when 'EVAPORATE' then 'EVAPORATION' when 'NON_SALEABLE' then 'NON_RECOVERABLE_WASTE' else 'RECOVERABLE_SCRAP' end, 'pct', l.loss_pct, 'recoverable', l.loss_class in ('REUSABLE', 'SALEABLE'))) else '[]'::jsonb end) order by l.line_no)
        from goods_services.recipe_line l join goods_services.goods_services g on g.organization_uid = l.organization_uid and g.item_code = l.component_code where l.organization_uid = r.organization_uid and l.recipe_id = r.recipe_id and l.line_role = 'INPUT'), '[]')) order by r.effective_from desc, r.version desc)
    from goods_services.recipe r where r.organization_uid = v_co and r.item_code = p_item and r.status <> 'DRAFT'), '[]');
end $$;

create function public.fn_ica_compare(p_from date, p_to date) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_t uuid := public.current_tenant_id();
begin
  perform public.fn_need_module('ICA');
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not public.fn_is_manager() then raise exception 'This page is for the Logistics Manager and admins.' using errcode = '42501'; end if;
  if p_from is null or p_to is null or p_from > p_to then raise exception 'Enter the first and the last day'; end if;
  return coalesce((select jsonb_agg(to_jsonb(c) || jsonb_build_object('submission_variance', c.submitted - c.standard, 'acceptance_variance', c.submitted - c.accepted, 'disagreement', c.standard - c.accepted, 'operational_variance', c.actual - c.standard,
      'settlement_variance', c.actual_relevant - c.accepted_relevant, 'yield_variance', c.actual_yield - c.accepted_yield, 'loss_variance', c.actual_loss - c.accepted_loss) order by c.item_code, c.site_code, c.material) from cst.fn_norm_compare(v_t, p_from, p_to) c), '[]');
end $$;

create function public.fn_ica_balance(p_from date, p_to date, p_by text default 'ORDER') returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_t uuid := public.current_tenant_id(); v_co text;
begin
  perform public.fn_need_module('ICA');
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not public.fn_is_manager() then raise exception 'This page is for the Logistics Manager and admins.' using errcode = '42501'; end if;
  if p_from is null or p_to is null or p_from > p_to then raise exception 'Enter the first and the last day'; end if;
  if p_by is null or p_by not in ('ORDER', 'BATCH', 'PRODUCT', 'FACTORY', 'STAGE', 'MATERIAL', 'LOT', 'REGIME', 'ICD', 'MONTH') then raise exception 'Choose how the balance is grouped'; end if;
  v_co := core.tenant_org(v_t);
  return coalesce((select jsonb_agg(to_jsonb(z) || jsonb_build_object('uom', g.base_uom) order by z.key nulls last, z.item_code) from (
    select case p_by when 'ORDER' then o.order_no when 'BATCH' then o.batch_no when 'PRODUCT' then o.item_code when 'FACTORY' then o.site_code when 'STAGE' then r.stage when 'LOT' then r.lot_no when 'REGIME' then l.customs_regime
        when 'ICD' then coalesce(d.declaration_no, l.declaration_ref) when 'MONTH' then to_char(coalesce(case when o.finished_on <= p_to then o.finished_on end, p_to), 'YYYY-MM') end as key, r.item_code,
      sum(r.opening) as opening, sum(r.issued) as issued, sum(r.added) as added, sum(r.returned) as returned, case when bool_or(r.content is null) then null else sum(r.content) end as content, sum(r.closing) as closing, sum(r.scrap) as scrap, sum(r.waste) as waste,
      sum(r.loss) as loss, sum(r.by_product) as by_product, sum(r.other_out) as other_out, case when bool_or(r.unexplained is null) then null else sum(r.unexplained) end as unexplained, count(distinct r.order_id) as orders
    from cst.fn_mass_rows(v_t, p_from, p_to) r join cst.fn_made(v_t) o on o.order_id = r.order_id left join goods_services.lot l on l.organization_uid = v_co and l.item_code = r.item_code and l.lot_no = r.lot_no
      left join cst.declaration_line dl on dl.id = l.declaration_line_id left join cst.declaration d on d.id = dl.declaration_id group by 1, 2) z left join goods_services.goods_services g on g.organization_uid = v_co and g.item_code = z.item_code), '[]');
end $$;

-- 10. Rights ------------------------------------------------------------------------------------------------------------------------------------
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proname like 'fn\_ica\_%' or p.proname in ('fn_cst_paper_save', 'fn_cst_paper_remove')) loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

-- 11. A new organization may ask for the new compliance modules too
CREATE OR REPLACE FUNCTION public.fn_signup_save(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_mail text; s organization_signups; v_phone text; v_extra jsonb; o jsonb; f text;
  t text[] := array['full_name','phone','job_title','organization_name','organization_name_local','tax_id','city','address','website'];
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if exists (select 1 from users where id = auth.uid()) then raise exception 'You already belong to an organization'; end if;
  select email into v_mail from auth.users where id = auth.uid() and email_confirmed_at is not null and not coalesce(is_anonymous, false);
  if v_mail is null then raise exception 'Confirm your e-mail first'; end if;
  if jsonb_typeof(p) is distinct from 'object' then raise exception 'Nothing to save'; end if;
  if p ? 'extra_orgs' and (jsonb_typeof(p->'extra_orgs') is distinct from 'array' or jsonb_array_length(p->'extra_orgs') > 19) then
    raise exception 'You can register up to 20 organizations at once'; end if;
  for o in select p union all select x from jsonb_array_elements(coalesce(p->'extra_orgs', '[]'::jsonb)) x loop
    foreach f in array t loop
      if length(coalesce(o->>f, '')) > 300 then raise exception 'One of the fields is too long'; end if;
    end loop;
    if coalesce(o->>'country_code', '') <> '' and not exists (select 1 from countries where code = o->>'country_code') then
      raise exception 'Choose a country from the list'; end if;
  end loop;
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'organization_name', nullif(btrim(x->>'organization_name'), ''), 'organization_name_local', nullif(btrim(x->>'organization_name_local'), ''),
      'country_code', nullif(x->>'country_code', ''), 'tax_id', nullif(btrim(x->>'tax_id'), ''), 'city', nullif(btrim(x->>'city'), ''),
      'address', nullif(btrim(x->>'address'), ''), 'website', nullif(btrim(x->>'website'), ''))) order by n), '[]'::jsonb)
    into v_extra from jsonb_array_elements(coalesce(p->'extra_orgs', '[]'::jsonb)) with ordinality e(x, n);
  v_phone := nullif(btrim(p->>'phone'), '');
  if v_phone is not null and coalesce(p->>'phone_country', '') <> '' then
    v_phone := public.fn_phone_full(p->>'phone_country', v_phone);
    if v_phone is null then raise exception 'This phone number does not fit the chosen country'; end if;
  end if;
  insert into organization_signups (user_id, email) values (auth.uid(), v_mail) on conflict (user_id) do nothing;
  select * into s from organization_signups where user_id = auth.uid() for update;
  if s.status not in ('DRAFT','INFO') then raise exception 'Your registration was already sent'; end if;
  update organization_signups set
    email = v_mail,
    full_name = case when p ? 'full_name' then btrim(coalesce(p->>'full_name', '')) else full_name end,
    phone = case when p ? 'phone' then v_phone else phone end,
    phone_country = case when p ? 'phone' then nullif(p->>'phone_country', '') else phone_country end,
    requested_role = case when p->>'requested_role' in ('LM','LD') then p->>'requested_role' else requested_role end,
    extra_orgs = case when p->>'requested_role' = 'LM' then '[]'::jsonb when p ? 'extra_orgs' then v_extra else extra_orgs end,
    job_title = case when p ? 'job_title' then nullif(btrim(p->>'job_title'), '') else job_title end,
    language = case when exists (select 1 from languages where code = p->>'language') then p->>'language' else language end,
    organization_name = case when p ? 'organization_name' then nullif(btrim(p->>'organization_name'), '') else organization_name end,
    organization_name_local = case when p ? 'organization_name_local' then nullif(btrim(p->>'organization_name_local'), '') else organization_name_local end,
    country_code = case when p ? 'country_code' then nullif(p->>'country_code', '') else country_code end,
    tax_id = case when p ? 'tax_id' then nullif(btrim(p->>'tax_id'), '') else tax_id end,
    city = case when p ? 'city' then nullif(btrim(p->>'city'), '') else city end,
    address = case when p ? 'address' then nullif(btrim(p->>'address'), '') else address end,
    website = case when p ? 'website' then nullif(btrim(p->>'website'), '') else website end,
    modules = case when jsonb_typeof(p->'modules') = 'array'
      then array(select distinct x from jsonb_array_elements_text(p->'modules') x
                 where x in ('FIN','FOU','LIN','LOU','WMS','CST','LCM','EDF','QIZ','COO','DRW','TAD','FZN','EZN','TMP','FNL','IDA','ICA')) else modules end
  where id = s.id;
  return public.fn_signup_me();
end $function$;

select public.fn_app_change_note('Customs', 'New page INDUSTRIAL CONTROL AUTHORITY (ICA) for Logistics Managers and admins: the consumption of a product in four layers that never overwrite each other (own standard, submitted, accepted by the authority with its document, and what the factory really used), 25 kinds of loss, comparison and mass balance for a period, and a register of disagreements with the authority. Page /customs/ica.');
