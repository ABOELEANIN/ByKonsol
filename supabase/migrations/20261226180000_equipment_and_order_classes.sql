-- Release 42, part 1 (V7.2, V72-05; docs/adr/0029). Machinery, tools and samples are classes of their own, never raw material. A purchase order of material
-- brings them in only when a rule that two people made opens the class, the intended use and the regime for that day; without one the line stays blocked.
-- What came in under suspended duty is followed piece by piece: serial number, place, movements, loss, longer stay, and how it left.
create function pg_temp.splice(f regprocedure, was text, becomes text) returns void language plpgsql as $$
declare d text := replace(pg_get_functiondef(f), chr(13), '');
begin
  if (length(d) - length(replace(d, was, ''))) <> length(was) then raise exception '% is not as expected: %', f, was; end if;
  execute replace(d, was, becomes);
end $$;

-- 1. The classes of goods --------------------------------------------------------------------------------------------------------------------------------
alter table goods_services.goods_services_type drop constraint item_type_kind_check;
alter table goods_services.goods_services_type add constraint item_type_kind_check check (kind in ('RAW', 'SEMI', 'FINISHED', 'PACKAGING', 'CONSUMABLE', 'SPARE', 'TOOL', 'EQUIPMENT', 'SAMPLE', 'SERVICE', 'TRADED'));
create function goods_services.is_asset_kind(p_kind text) returns boolean language sql immutable set search_path to '' as $$ select coalesce(p_kind in ('EQUIPMENT', 'TOOL', 'SAMPLE'), false) $$;
create function goods_services.is_asset(p_org text, p_code text) returns boolean language sql stable set search_path to '' as $$
  select exists (select 1 from goods_services.goods_services g join goods_services.goods_services_type k on k.organization_uid = g.organization_uid and k.type_code = g.type_code
    where g.organization_uid = p_org and g.item_code = goods_services.norm_code(p_code) and goods_services.is_asset_kind(k.kind)) $$;

select pg_temp.splice('goods_services.ensure_item_types(text)', $s$    (p_company, 'SERVICE',      'Service', $s$, $s$    (p_company, 'SPARE',        'Spare parts',                   'قطع غيار',                    'SPARE',      true),
    (p_company, 'MAINTENANCE',  'Maintenance supplies',          'مستلزمات صيانة',              'CONSUMABLE', true),
    (p_company, 'TOOL',         'Tools and moulds',              'عدد وقوالب',                  'TOOL',       false),
    (p_company, 'MACHINE',      'Machinery and equipment',       'آلات ومعدات',                 'EQUIPMENT',  false),
    (p_company, 'SAMPLE',       'Samples',                       'عينات',                       'SAMPLE',     false),
    (p_company, 'SERVICE',      'Service', $s$);
select goods_services.ensure_item_types(x.organization_uid) from (select distinct t.organization_uid::text from goods_services.goods_services_type t) x;
select pg_temp.splice('public.fn_item_type_save(uuid,jsonb,boolean)', $s$'CONSUMABLE','SERVICE'$s$, $s$'CONSUMABLE','SPARE','TOOL','EQUIPMENT','SAMPLE','SERVICE'$s$);
select pg_temp.splice('public.fn_bom_meta(uuid)', $s$jsonb_build_array('FINISHED','SEMI','RAW','PACKAGING','CONSUMABLE','SERVICE','TRADED')$s$, $s$jsonb_build_array('FINISHED','SEMI','RAW','PACKAGING','CONSUMABLE','SPARE','TOOL','EQUIPMENT','SAMPLE','SERVICE','TRADED')$s$);
select pg_temp.splice('public.fn_bom_meta(uuid)', $s$array['FINISHED','SEMI','RAW','PACKAGING','CONSUMABLE','SERVICE','TRADED']$s$, $s$array['FINISHED','SEMI','RAW','PACKAGING','CONSUMABLE','SPARE','TOOL','EQUIPMENT','SAMPLE','SERVICE','TRADED']$s$);

-- machinery, tools and samples are not used up: no lot of stock, no part of a bill of material, so never in a yield or a loss
create function goods_services.guard_not_an_asset() returns trigger language plpgsql set search_path to '' as $$
declare v_code text := to_jsonb(new) ->> tg_argv[0];
begin
  if goods_services.is_asset(new.organization_uid::text, v_code) then
    raise exception '%', case tg_table_name when 'lot' then format('%s is a machine, a tool or a sample. It is followed piece by piece, not as stock.', v_code)
      else format('%s is a machine, a tool or a sample. It is not used up, so it is no part of a bill of material.', v_code) end using errcode = '23514'; end if;
  return new;
end $$;
create trigger trg_16_not_an_asset before insert on goods_services.lot for each row execute function goods_services.guard_not_an_asset('item_code');
create trigger trg_22_not_an_asset before insert or update of component_code on goods_services.recipe_line for each row execute function goods_services.guard_not_an_asset('component_code');
create function goods_services.guard_asset_class() returns trigger language plpgsql set search_path to '' as $$
declare v_code text;
begin
  if tg_table_name = 'goods_services' then
    if not exists (select 1 from goods_services.goods_services_type k where k.organization_uid = new.organization_uid and k.type_code = new.type_code and goods_services.is_asset_kind(k.kind)) then return new; end if;
    v_code := new.item_code;
    if not exists (select 1 from goods_services.lot z where z.organization_uid = new.organization_uid and z.item_code = v_code) and not exists (select 1 from goods_services.recipe_line r where r.organization_uid = new.organization_uid and r.component_code = v_code) then return new; end if;
  else
    if not goods_services.is_asset_kind(new.kind) then return new; end if;
    select g.item_code into v_code from goods_services.goods_services g where g.organization_uid = new.organization_uid and g.type_code = new.type_code
      and (exists (select 1 from goods_services.lot z where z.organization_uid = g.organization_uid and z.item_code = g.item_code) or exists (select 1 from goods_services.recipe_line r where r.organization_uid = g.organization_uid and r.component_code = g.item_code)) limit 1;
    if v_code is null then return new; end if;
  end if;
  raise exception '% has stock or is part of a bill of material. It cannot become a machine, a tool or a sample.', v_code using errcode = '23514';
end $$;
create trigger trg_40_asset_class before update of type_code on goods_services.goods_services for each row when (new.type_code is distinct from old.type_code) execute function goods_services.guard_asset_class();
create trigger trg_40_asset_class before update of kind on goods_services.goods_services_type for each row when (new.kind is distinct from old.kind) execute function goods_services.guard_asset_class();

-- 2. What a purchase order of material may bring in besides material ------------------------------------------------------------------------------------
create table ops.order_class (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  kind text not null check (kind in ('EQUIPMENT', 'TOOL', 'SAMPLE')),
  purpose text not null check (purpose in ('OWN_USE', 'CONTRACT', 'REPAIR', 'TRIAL')),
  regimes text[] not null check (cardinality(regimes) > 0 and regimes <@ '{HOME_USE,TEMP_ADMISSION,TEMP_IMPORT,FREE_ZONE,ECONOMIC_ZONE}'::text[]),
  valid_from date not null,
  valid_to date,
  evidence text not null check (length(evidence) between 1 and 1000),
  status text not null default 'DRAFT' check (status in ('DRAFT', 'APPROVED', 'REFUSED', 'WITHDRAWN')),
  created_by uuid default auth.uid() references public.users (id),
  created_at timestamptz not null default now(),
  decided_by uuid references public.users (id),
  decided_at timestamptz,
  decided_why text check (length(decided_why) <= 1000),
  updated_at timestamptz not null default now(),
  check (valid_to >= valid_from), check ((status = 'DRAFT') = (decided_at is null))
);
comment on table ops.order_class is '[Rules for machinery, tools and samples on purchase orders|Orders|kind|kind,purpose,regimes,status] Which goods besides material an approved purchase order may bring in: class, intended use, customs regimes and days. Counts once a second person approved it.';
create index ix_order_class_tenant on ops.order_class (tenant_id);
create index ix_order_class_created_by on ops.order_class (created_by);
create index ix_order_class_decided_by on ops.order_class (decided_by);

create table ops.order_line_use (
  po_line_id uuid primary key references public.purchase_order_lines (id) on delete cascade,
  tenant_id uuid not null references core.organizations (organization_id),
  purpose text not null check (purpose in ('OWN_USE', 'CONTRACT', 'REPAIR', 'TRIAL')),
  created_by uuid default auth.uid() references public.users (id),
  updated_at timestamptz not null default now()
);
comment on table ops.order_line_use is '[Intended use of machinery, tools and samples|Orders|po_line_id|purpose] What a machine, a tool or a sample on a purchase order line is meant for.';
create index ix_order_line_use_tenant on ops.order_line_use (tenant_id);
create index ix_order_line_use_created_by on ops.order_line_use (created_by);

-- which rule opens this order line today; with a regime, only one that names it
create function ops.fn_class_rule(p_line uuid, p_tenant uuid, p_kind text, p_regime text default null) returns uuid language sql stable set search_path to '' as $$
  select r.id from ops.order_line_use u join ops.order_class r on r.tenant_id = u.tenant_id and r.purpose = u.purpose
    where u.po_line_id = p_line and u.tenant_id = p_tenant and r.kind = p_kind and r.status = 'APPROVED' and r.valid_from <= current_date and coalesce(r.valid_to, 'infinity') >= current_date and (p_regime is null or p_regime = any (r.regimes)) limit 1 $$;
create function ops.fn_class_block(p_line uuid, p_tenant uuid, p_kind text) returns text language sql stable set search_path to '' as $$
  select case when not exists (select 1 from ops.order_class r where r.tenant_id = p_tenant and r.kind = p_kind and r.status = 'APPROVED' and r.valid_from <= current_date and coalesce(r.valid_to, 'infinity') >= current_date) then 'CLASS_NOT_OPENED'
    when not exists (select 1 from ops.order_line_use u where u.po_line_id = p_line and u.tenant_id = p_tenant) then 'NO_USE' when ops.fn_class_rule(p_line, p_tenant, p_kind) is null then 'CLASS_NOT_OPENED' end $$;
select pg_temp.splice('ops.fn_order_lines(uuid[])', $s$when l.kind = 'PO' and k.kind not in ('RAW', 'SEMI', 'PACKAGING', 'CONSUMABLE') then 'NOT_MATERIAL' when l.kind = 'SO' and k.kind <> 'FINISHED' then 'NOT_FINISHED' end$s$,
  $s$when l.kind = 'PO' and goods_services.is_asset_kind(k.kind) then ops.fn_class_block(l.id, l.tenant_id, k.kind) when l.kind = 'PO' and k.kind not in ('RAW', 'SEMI', 'PACKAGING', 'CONSUMABLE', 'SPARE') then 'NOT_MATERIAL' when l.kind = 'SO' and k.kind <> 'FINISHED' then 'NOT_FINISHED' end$s$);
select pg_temp.splice('ops.fn_block_said(text)', $s$when 'NOT_MATERIAL' then$s$, $s$when 'CLASS_NOT_OPENED' then 'machinery, tools and samples need an approved rule for this use and day' when 'NO_USE' then 'nobody has said what the machine, tool or sample is meant for' when 'NOT_MATERIAL' then$s$);

create function public.fn_order_classes() returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_t uuid := public.current_tenant_id(); v_org text := core.tenant_org(v_t);
begin
  if v_t is null or not ops.fn_may('ORDERS', 'SEE') then raise exception 'Only a manager, or a person whose work role allows it, sees these rules' using errcode = '42501'; end if;
  return jsonb_build_object('may', ops.fn_may('ORDERS', 'PREPARE'), 'may_decide', ops.fn_may('ORDERS', 'APPROVE'), 'me', auth.uid(),
    'rules', coalesce((select jsonb_agg(to_jsonb(r) - 'tenant_id' || jsonb_build_object('by', (select u.full_name from public.users u where u.id = r.created_by), 'decided_by_name', (select u.full_name from public.users u where u.id = r.decided_by),
        'counts', r.status = 'APPROVED' and r.valid_from <= current_date and coalesce(r.valid_to, 'infinity') >= current_date) order by r.created_at desc) from ops.order_class r where r.tenant_id = v_t), '[]'),
    'lines', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'order_no', x.order_no, 'line_no', x.line_no, 'item_code', x.item_code, 'description', x.description, 'qty', x.qty, 'uom', x.uom, 'kind', x.kind, 'purpose', x.purpose, 'why', (select f.block from ops.fn_order_lines(array[x.id]) f)) order by x.order_date desc, x.order_no, x.line_no)
      from (select l.id, o.order_no, o.order_date, l.line_no, l.item_code, coalesce(l.description_en, l.description_ar) as description, l.qty, l.uom, k.kind, u.purpose from public.purchase_orders o join public.purchase_order_lines l on l.order_id = o.id
          join goods_services.goods_services g on g.organization_uid = v_org and g.item_code = goods_services.norm_code(l.item_code) join goods_services.goods_services_type k on k.organization_uid = g.organization_uid and k.type_code = g.type_code and goods_services.is_asset_kind(k.kind)
          left join ops.order_line_use u on u.po_line_id = l.id where o.tenant_id = v_t and o.status <> 'cancelled' order by o.order_date desc, o.order_no, l.line_no limit 300) x), '[]'));
end $$;

create function public.fn_order_class_save(p jsonb) returns uuid language plpgsql security definer set search_path to '' as $$
declare v_t uuid := public.current_tenant_id(); r ops.order_class; v_regimes text[] := case when jsonb_typeof(p -> 'regimes') = 'array' then array(select distinct x from jsonb_array_elements_text(p -> 'regimes') x order by x) else '{}' end; v_from date := nullif(p ->> 'valid_from', '')::date; v_to date := nullif(p ->> 'valid_to', '')::date;
begin
  if v_t is null or not ops.fn_may('ORDERS', 'PREPARE') then raise exception 'Only a manager, or a person whose work role allows it, prepares these rules' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_t::text || 'ops.order_class', 0));
  if nullif(p ->> 'id', '') is not null then
    select * into r from ops.order_class x where x.id = (p ->> 'id')::uuid and x.tenant_id = v_t for update;
    if r.id is null then raise exception 'Rule not found'; end if;
    if r.status <> 'DRAFT' then raise exception 'This rule was decided. Withdraw it and write a new one.'; end if;
  end if;
  if coalesce(p ->> 'kind', '') not in ('EQUIPMENT', 'TOOL', 'SAMPLE') then raise exception 'Choose machinery, tools or samples'; end if;
  if coalesce(p ->> 'purpose', '') not in ('OWN_USE', 'CONTRACT', 'REPAIR', 'TRIAL') then raise exception 'Choose the intended use'; end if;
  if cardinality(v_regimes) = 0 or not v_regimes <@ '{HOME_USE,TEMP_ADMISSION,TEMP_IMPORT,FREE_ZONE,ECONOMIC_ZONE}'::text[] then raise exception 'Choose at least one customs regime of imports'; end if;
  if v_from is null then raise exception 'Enter the first day of the rule'; end if;
  if v_to < v_from then raise exception 'The last day is before the first day'; end if;
  if nullif(trim(p ->> 'evidence'), '') is null then raise exception 'Enter the decision that this rule stands on'; end if;
  if exists (select 1 from ops.order_class x where x.tenant_id = v_t and x.id is distinct from r.id and x.kind = p ->> 'kind' and x.purpose = p ->> 'purpose' and x.status in ('DRAFT', 'APPROVED') and x.regimes && v_regimes
    and daterange(x.valid_from, x.valid_to, '[]') && daterange(v_from, v_to, '[]')) then raise exception 'There is a rule for this class, use and regime on these days already'; end if;
  insert into ops.order_class as t (id, tenant_id, kind, purpose, regimes, valid_from, valid_to, evidence) values (coalesce(r.id, gen_random_uuid()), v_t, p ->> 'kind', p ->> 'purpose', v_regimes, v_from, v_to, left(trim(p ->> 'evidence'), 1000))
  on conflict (id) do update set kind = excluded.kind, purpose = excluded.purpose, regimes = excluded.regimes, valid_from = excluded.valid_from, valid_to = excluded.valid_to, evidence = excluded.evidence, created_by = auth.uid(), updated_at = now() returning t.id into r.id;
  return r.id;
end $$;

create function public.fn_order_class_step(p jsonb) returns void language plpgsql security definer set search_path to '' as $$
declare v_t uuid := public.current_tenant_id(); r ops.order_class; act text := p ->> 'action'; v_note text := left(nullif(trim(p ->> 'note'), ''), 1000);
begin
  if v_t is null or not ops.fn_may('ORDERS', 'APPROVE') then raise exception 'Only a manager, or a person who stands in for one, decides on these rules' using errcode = '42501'; end if;
  select * into r from ops.order_class x where x.id = nullif(p ->> 'id', '')::uuid and x.tenant_id = v_t for update;
  if r.id is null then raise exception 'Rule not found'; end if;
  if not coalesce(case when act in ('APPROVE', 'REFUSE') then r.status = 'DRAFT' when act = 'WITHDRAW' then r.status = 'APPROVED' end, false) then raise exception 'This step does not fit the rule as it is now'; end if;
  -- also where one person may otherwise do both: such a rule widens what may come in
  if act = 'APPROVE' and r.created_by = auth.uid() then raise exception 'Another person than the one who wrote the rule has to approve it' using errcode = '42501'; end if;
  if act <> 'APPROVE' and v_note is null then raise exception 'Enter the reason'; end if;
  update ops.order_class set status = case act when 'APPROVE' then 'APPROVED' when 'REFUSE' then 'REFUSED' else 'WITHDRAWN' end, decided_by = auth.uid(), decided_at = now(), decided_why = v_note, updated_at = now() where id = r.id;
end $$;

create function public.fn_order_line_use(p jsonb) returns void language plpgsql security definer set search_path to '' as $$
declare v_t uuid := public.current_tenant_id(); v_line uuid := nullif(p ->> 'line_id', '')::uuid; v_code text; v_was text;
begin
  if v_t is null or not ops.fn_may('ORDERS', 'PREPARE') then raise exception 'Only a manager, or a person whose work role allows it, names the use' using errcode = '42501'; end if;
  select l.item_code into v_code from public.purchase_order_lines l join public.purchase_orders o on o.id = l.order_id where l.id = v_line and o.tenant_id = v_t for update of l;
  if not found then raise exception 'Order line not found'; end if;
  if not goods_services.is_asset(core.tenant_org(v_t), v_code) then raise exception 'Only a machine, a tool or a sample has an intended use'; end if;
  if coalesce(p ->> 'purpose', '') not in ('OWN_USE', 'CONTRACT', 'REPAIR', 'TRIAL') then raise exception 'Choose the intended use'; end if;
  select u.purpose into v_was from ops.order_line_use u where u.po_line_id = v_line;
  if v_was = p ->> 'purpose' then raise exception 'This use is recorded already'; end if;
  if v_was is not null and exists (select 1 from ops.shipment_line x join public.shipments h on h.id = x.shipment_id and h.status <> 'CANCELLED' where x.po_line_id = v_line) then raise exception 'This line is on a shipment. Its use stays as it is.'; end if;
  insert into ops.order_line_use (po_line_id, tenant_id, purpose) values (v_line, v_t, p ->> 'purpose') on conflict (po_line_id) do update set purpose = excluded.purpose, created_by = auth.uid(), updated_at = now();
end $$;

-- customs: the regime of the declaration has to be one that the rule opened
create function cst.fn_class_regime(p_line_no integer, p_order_line uuid, p_tenant uuid, p_code text, p_regime text) returns void language plpgsql stable security definer set search_path to '' as $$
declare v_kind text := (select k.kind from goods_services.goods_services g join goods_services.goods_services_type k on k.organization_uid = g.organization_uid and k.type_code = g.type_code where g.organization_uid = core.tenant_org(p_tenant) and g.item_code = goods_services.norm_code(p_code));
begin
  if goods_services.is_asset_kind(v_kind) and ops.fn_class_rule(p_order_line, p_tenant, v_kind, p_regime) is null then
    raise exception 'Line %: no approved rule lets % come in under this customs regime for its intended use', p_line_no, p_code using errcode = 'BKORD', hint = 'Approved orders, MACHINERY, TOOLS AND SAMPLES.'; end if;
end $$;
select pg_temp.splice('cst.fn_line_sourced(uuid)', $s$      if s.quantity > s.filed then
        if f.ship_status = 'CANCELLED'$s$, $s$      if s.quantity > s.filed then
        if f.kind = 'PO' then perform cst.fn_class_regime(l.line_no, f.order_line_id, d.tenant_id, l.item_code, d.regime); end if;
        if f.ship_status = 'CANCELLED'$s$);

-- 3. Machines and tools under suspended duty, piece by piece -------------------------------------------------------------------------------------------
alter table cst.machine_stay add column units numeric(28,10) not null default 1 check (units > 0), add column export_line_id uuid references cst.declaration_line (id);
create index ix_machine_stay_export on cst.machine_stay (export_line_id) where export_line_id is not null;
update cst.machine_stay x set units = l.quantity from cst.declaration_line l where l.id = x.declaration_line_id and l.quantity > 0 and l.quantity <> 1;
drop index cst.ux_machine_stay_line;
alter table cst.machine_stay drop constraint machine_stay_left_how_check, add constraint machine_stay_left_how_check check (left_how in ('RE_EXPORTED', 'FINAL_RELEASE', 'DISPOSED')),
  add constraint machine_stay_export_check check (export_line_id is null or left_how is not distinct from 'RE_EXPORTED');

create table cst.machine_move (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references core.organizations (organization_id),
  machine_id uuid not null references cst.machine_stay (id),
  kind text not null check (kind in ('MOVED', 'COUNTED', 'MISSING', 'FOUND')),
  place text check (length(place) <= 200),
  happened_on date not null,
  paper_no text check (length(paper_no) <= 100),
  note text check (length(note) <= 2000),
  created_by uuid default auth.uid() references public.users (id),
  created_at timestamptz not null default now(),
  check (kind = 'MISSING' or place is not null), check (kind <> 'MISSING' or note is not null)
);
comment on table cst.machine_move is '[Movements of machinery and tools|Customs|id|kind,place,happened_on] Where a machine or a tool under suspended duty is: moved, counted, missing, found again. Nothing is changed afterwards; a later line corrects an earlier one.';
create index ix_machine_move_machine on cst.machine_move (machine_id);
create index ix_machine_move_tenant on cst.machine_move (tenant_id);
create index ix_machine_move_created_by on cst.machine_move (created_by);
create trigger trg_10_append_only before update or delete on cst.machine_move for each row execute function goods_services.guard_append_only();

do $$ declare t text; begin
  foreach t in array array['ops.order_class', 'ops.order_line_use', 'cst.machine_move'] loop
    execute format('alter table %s enable row level security', t);
    execute format('revoke all on %s from public, anon, authenticated', t);
    execute format('grant select on %s to authenticated', t);
    execute format($p$create policy tenant_read on %s for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), '{}'::uuid[])))$p$, t);
    perform audit.fn_attach(t::regclass, case t when 'cst.machine_move' then '{}'::text[] else '{updated_at}'::text[] end);
  end loop;
  create policy "managers: read" on cst.machine_move as restrictive for select to authenticated using ((select public.fn_is_manager()));
  create policy "modules of the person" on cst.machine_move as restrictive for select to authenticated using (not (select public.fn_my_module_off('CST')));
end $$;

create function cst.fn_machine_module_on(p_tenant uuid, p_regime text) returns boolean language sql stable set search_path to '' as $$
  select case p_regime when 'FREE_ZONE' then public.fn_module_on(p_tenant, 'FZN') when 'ECONOMIC_ZONE' then public.fn_module_on(p_tenant, 'EZN') else public.fn_module_on(p_tenant, 'TAD') or public.fn_module_on(p_tenant, 'TMP') end $$;
create function cst.fn_machine_missing(p_machine uuid) returns boolean language sql stable set search_path to '' as $$
  select coalesce((select m.kind = 'MISSING' from cst.machine_move m where m.machine_id = p_machine and m.kind in ('MISSING', 'FOUND') order by m.id desc limit 1), false) $$;
-- what of an import line can be declared out: the pieces that are here, and those that left under a declaration (it counts them itself); null: no machine
create function cst.fn_line_machines(p_line uuid) returns numeric language sql stable set search_path to '' as $$
  select case when count(*) filter (where x.left_on is null) > 0 then coalesce(sum(x.units) filter (where x.export_line_id is not null or x.left_on is null and not cst.fn_machine_missing(x.id)), 0) end from cst.machine_stay x where x.declaration_line_id = p_line and x.removed_why is null $$;
select pg_temp.splice('cst.fn_line_sourced(uuid)', $s$v_in := case when exists (select 1 from cst.machine_stay m where m.declaration_line_id = s.import_line_id and m.removed_why is null and m.left_on is null) then i.quantity end;$s$, $s$v_in := cst.fn_line_machines(s.import_line_id);$s$);
select pg_temp.splice('public.fn_declaration_choices(jsonb)', $s$left join cst.machine_stay m on m.declaration_line_id = il.id and m.removed_why is null and m.left_on is null$s$, $s$cross join lateral (select cst.fn_line_machines(il.id) as units) m$s$);
select pg_temp.splice('public.fn_declaration_choices(jsonb)', $s$case when m.id is not null then il.quantity end$s$, $s$m.units$s$);

-- a line with several pieces is settled as far as its pieces left; each piece carries its part of the duty; only temporary releases pay by the month
create or replace function cst.fn_line_settled(p_tenant uuid) returns table(line_id uuid, share numeric) language sql stable set search_path to '' as $$
  select b.declaration_line_id, least(1, sum(b.export_written_off_qty + b.released_qty) / nullif(sum(b.received_qty), 0)) from goods_services.custody_balance b
    where b.organization_uid = core.tenant_org(p_tenant) and b.declaration_line_id is not null group by 1
  union all select x.declaration_line_id, least(1, coalesce(sum(x.units) filter (where x.left_on is not null), 0) / greatest(sum(x.units), coalesce(max(l.quantity), 0))) from cst.machine_stay x join cst.declaration_line l on l.id = x.declaration_line_id where x.tenant_id = p_tenant and x.removed_why is null group by 1
$$;
select pg_temp.splice('cst.fn_machines(uuid)', $s$round(t.amount * case when d.currency = d.tax_currency then 1 else d.fx_rate end, 2) as duty$s$, $s$round(t.amount * case when d.currency = d.tax_currency then 1 else d.fx_rate end * least(1, x.units / coalesce(nullif(l.quantity, 0), x.units)), 2) as duty$s$);
select pg_temp.splice('cst.fn_machines(uuid)', $s$where z.jurisdiction = d.country_code$s$, $s$where d.regime in ('TEMP_ADMISSION', 'TEMP_IMPORT') and z.jurisdiction = d.country_code$s$);

create or replace function public.fn_tad_machines() returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_t uuid := cst.fn_work_tenant('DUTY', 'SEE'); v_org text := core.tenant_org(v_t);
begin
  perform public.fn_need_module('TAD', 'TMP', 'FZN', 'EZN');
  return jsonb_build_object('on', public.fn_module_on(v_t, 'TAD') or public.fn_module_on(v_t, 'TMP') or public.fn_module_on(v_t, 'FZN') or public.fn_module_on(v_t, 'EZN'), 'by_declaration', cst.fn_sources_needed(v_t),
    'machines', coalesce((select jsonb_agg(to_jsonb(m) - 'rule_id' || jsonb_build_object('name', x.name, 'kind', x.kind, 'line_id', l.id, 'declaration_no', d.declaration_no, 'line_no', l.line_no, 'note', x.note,
        'left_how', x.left_how, 'left_on', x.left_on, 'left_ref', x.left_ref, 'month_pct', r.month_pct, 'year_pct', r.year_pct, 'regime', d.regime, 'units', x.units, 'uom', l.uom,
        'serial_no', x.serial_no, 'asset_code', x.asset_code, 'permit_no', x.permit_no, 'approved_until', x.approved_until, 'until', cst.fn_machine_until(x.id),
        'missing', x.left_on is null and cst.fn_machine_missing(x.id), 'place', (select v.place from cst.machine_move v where v.machine_id = x.id and v.place is not null order by v.id desc limit 1),
        'moves', coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'kind', v.kind, 'place', v.place, 'happened_on', v.happened_on, 'paper_no', v.paper_no, 'note', v.note, 'by', (select u.full_name from public.users u where u.id = v.created_by)) order by v.id desc) from cst.machine_move v where v.machine_id = x.id), '[]'),
        'guarantees', coalesce((select jsonb_agg(distinct jsonb_build_object('no', g.guarantee_no, 'issuer', g.issuer)) from cst.guarantee_move v join cst.guarantee g on g.id = v.guarantee_id where v.declaration_id = d.id and v.kind = 'USE' and not exists (select 1 from cst.guarantee_move w where w.reverses_id = v.id)), '[]'),
        'extensions', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'until_day', e.until_day, 'permit_no', e.permit_no, 'decided_on', e.decided_on, 'note', e.note, 'undone_why', e.undone_why,
          'by', (select u.full_name from public.users u where u.id = e.created_by)) order by e.decided_on, e.id) from cst.machine_extension e where e.machine_id = x.id), '[]'),
        'payments', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'paid_on', p.paid_on, 'amount', p.amount, 'receipt', p.receipt, 'undone_why', p.undone_why,
          'by', (select u.full_name from public.users u where u.id = p.created_by)) order by p.paid_on, p.id) from cst.machine_payment p where p.machine_id = x.id), '[]'))
        order by x.left_on desc nulls first, m.released_on, x.name)
      from cst.fn_machines(v_t) m join cst.machine_stay x on x.id = m.id join cst.declaration_line l on l.id = x.declaration_line_id join cst.declaration d on d.id = l.declaration_id left join cst.machine_rule r on r.id = m.rule_id), '[]'),
    -- every import line with pieces: declared, in the list, here, missing, and how the rest left
    'balance', coalesce((select jsonb_agg(to_jsonb(q) order by q.declaration_no, q.line_no) from (select d.declaration_no, l.line_no, d.regime, l.uom, coalesce(l.quantity, sum(x.units)) as declared, sum(x.units) as listed, coalesce(sum(x.units) filter (where x.left_on is null and not cst.fn_machine_missing(x.id)), 0) as here,
        coalesce(sum(x.units) filter (where x.left_on is null and cst.fn_machine_missing(x.id)), 0) as missing, coalesce(sum(x.units) filter (where x.left_how = 'RE_EXPORTED'), 0) as re_exported, coalesce(sum(x.units) filter (where x.left_how = 'FINAL_RELEASE'), 0) as released, coalesce(sum(x.units) filter (where x.left_how = 'DISPOSED'), 0) as disposed
      from cst.machine_stay x join cst.declaration_line l on l.id = x.declaration_line_id join cst.declaration d on d.id = l.declaration_id where x.tenant_id = v_t and x.removed_why is null group by d.id, l.id) q), '[]'),
    -- goods that were received as stock are followed there
    'lines', coalesce((select jsonb_agg(jsonb_build_object('line_id', l.id, 'declaration_no', d.declaration_no, 'line_no', l.line_no, 'description', coalesce(l.description, l.item_code), 'released_on', d.released_at::date, 'regime', d.regime, 'uom', l.uom, 'left', coalesce(l.quantity, 1) - n.listed) order by d.released_at desc, l.line_no)
      from cst.declaration d join cst.declaration_line l on l.declaration_id = d.id cross join lateral (select coalesce(sum(x.units), 0) as listed from cst.machine_stay x where x.declaration_line_id = l.id and x.removed_why is null) n
      where d.tenant_id = v_t and d.direction = 'IMPORT' and d.status = 'RELEASED' and d.released_at is not null and (d.regime in ('TEMP_ADMISSION', 'TEMP_IMPORT') or d.regime in ('FREE_ZONE', 'ECONOMIC_ZONE') and goods_services.is_asset(v_org, l.item_code))
        and cst.fn_machine_module_on(v_t, d.regime) and n.listed < coalesce(nullif(l.quantity, 0), 1) and not exists (select 1 from goods_services.lot z where z.declaration_line_id = l.id)), '[]'),
    'unconfirmed', exists (select 1 from cst.machine_rule r join cst.reg_source s on s.id = r.source_id where s.verified_on is null));
end $$;

-- the export declaration that takes these pieces from their own import line
create function cst.fn_machine_export(p_tenant uuid, p_machine uuid, p_line uuid, p_units numeric, p_no text) returns uuid language plpgsql stable set search_path to '' as $$
declare v_id uuid;
begin
  select l.id into v_id from cst.declaration_source s join cst.declaration_line l on l.id = s.declaration_line_id join cst.declaration e on e.id = l.declaration_id
    where s.import_line_id = p_line and s.tenant_id = p_tenant and e.direction = 'EXPORT' and upper(e.declaration_no) = upper(p_no) and cst.fn_at_customs(e.status)
      and s.filed >= p_units + coalesce((select sum(x.units) from cst.machine_stay x where x.export_line_id = l.id and x.declaration_line_id = p_line and x.removed_why is null and x.id <> p_machine), 0) order by l.line_no limit 1;
  if v_id is null and cst.fn_sources_needed(p_tenant) then
    raise exception 'Export declaration % does not take this machine out of its own import line. Declare it there first, with the goods in custody as its source.', p_no using errcode = 'BKORD'; end if;
  return v_id;
end $$;

create or replace function public.fn_tad_machine_save(p jsonb) returns uuid language plpgsql security definer set search_path to '' as $$
declare v_t uuid; x cst.machine_stay; l record; v_line uuid := nullif(p ->> 'line_id', '')::uuid; v_units numeric := nullif(p ->> 'units', '')::numeric; v_free numeric; v_export uuid;
  v_out date := nullif(p ->> 'left_on', '')::date; v_how text := nullif(p ->> 'left_how', ''); v_ref text := left(nullif(trim(p ->> 'left_ref'), ''), 200); v_until date := nullif(p ->> 'approved_until', '')::date; v_serial text := left(nullif(trim(p ->> 'serial_no'), ''), 100);
begin
  perform public.fn_need_module('TAD', 'TMP', 'FZN', 'EZN');
  v_t := cst.fn_work_tenant('DUTY', 'PREPARE', 'TAD|TMP|FZN|EZN');
  if nullif(p ->> 'id', '') is not null then
    select * into x from cst.machine_stay y where y.id = (p ->> 'id')::uuid and y.tenant_id = v_t and y.removed_why is null for update;
    if x.id is null then raise exception 'Machine not found'; end if;
    if exists (select 1 from cst.regime_move m where m.machine_id = x.id and m.status = 'DONE') then raise exception 'This machine was released for good. Take the release back first.'; end if;
    v_line := x.declaration_line_id;
  end if;
  select y.id, y.item_code, y.quantity, d.regime, d.released_at::date as day into l from cst.declaration_line y join cst.declaration d on d.id = y.declaration_id where y.id = v_line and d.tenant_id = v_t and d.direction = 'IMPORT' and d.status = 'RELEASED' and d.released_at is not null
    and (d.regime in ('TEMP_ADMISSION', 'TEMP_IMPORT') or d.regime in ('FREE_ZONE', 'ECONOMIC_ZONE') and goods_services.is_asset(core.tenant_org(v_t), y.item_code)) for update of y;
  if l.id is null then raise exception 'Choose an import line that customs released temporarily, or a machine, tool or sample in a zone'; end if;
  if not cst.fn_machine_module_on(v_t, l.regime) then raise exception 'This module is switched off for this organization. The Logistics Manager can switch it on in Settings.'; end if;
  if x.id is null and exists (select 1 from goods_services.lot z where z.declaration_line_id = v_line) then raise exception 'The goods of this import line are in stock. They are followed there.'; end if;
  v_free := coalesce(nullif(l.quantity, 0), 1) - coalesce((select sum(y.units) from cst.machine_stay y where y.declaration_line_id = v_line and y.removed_why is null and y.id is distinct from x.id), 0);
  if x.id is null and v_free <= 0 then raise exception 'This import line is already in the list'; end if;
  v_units := coalesce(v_units, x.units, v_free);
  if v_units <= 0 then raise exception 'Quantity must be more than 0'; end if;
  if v_units > v_free and v_units is distinct from x.units then raise exception 'Only % of this import line are left', trim_scale(v_free); end if;
  if nullif(trim(p ->> 'name'), '') is null then raise exception 'Enter the name of the machine'; end if;
  if coalesce(p ->> 'kind', '') not in ('GENERAL', 'RENEWABLE') then raise exception 'Choose the kind of machine'; end if;
  if num_nonnulls(v_out, v_how, v_ref) not in (0, 3) then raise exception 'Enter how the machine left, the day and the declaration together'; end if;
  if v_out < l.day or v_until < l.day then raise exception 'The machine was released on %', l.day; end if;
  if v_out > current_date then raise exception 'The day cannot be in the future'; end if;
  -- the same serial number twice in the country is a mistake: one of the two would leave in the place of the other
  if v_serial is not null and v_out is null and (upper(v_serial) is distinct from upper(x.serial_no) or x.left_on is not null) and exists (select 1 from cst.machine_stay y where y.tenant_id = v_t and y.id is distinct from x.id and y.removed_why is null and y.left_on is null and upper(y.serial_no) = upper(v_serial)) then
    raise exception 'Serial number % is in the list already', v_serial; end if;
  v_export := x.export_line_id;
  if (v_how, v_ref, v_units, v_out) is distinct from (x.left_how, x.left_ref, x.units, x.left_on) then
    v_export := null;
    if v_how is not null and x.id is not null and cst.fn_machine_missing(x.id) then raise exception 'This machine is missing. Record that it was found first; or have it released for the local market, with its duty.'; end if;
    if v_how is not null and not coalesce(v_how in ('RE_EXPORTED', 'FINAL_RELEASE', 'DISPOSED'), false) then raise exception 'Choose how the machine left'; end if;
    if v_how = 'RE_EXPORTED' then v_export := cst.fn_machine_export(v_t, coalesce(x.id, gen_random_uuid()), v_line, v_units, v_ref);
    elsif v_how = 'FINAL_RELEASE' and cst.fn_sources_needed(v_t) then raise exception 'A machine stays for good through a release for the local market, which another person approves';
    elsif v_how = 'DISPOSED' then
      if x.id is null then raise exception 'Add the machine first'; end if;
      if not ops.fn_may('DUTY', 'APPROVE') then raise exception 'Your work role prepares this. A person who may approve has to decide.' using errcode = '42501'; end if;
      perform cst.fn_two_people(v_t, x.created_by);
    end if;
  end if;
  insert into cst.machine_stay as t (id, tenant_id, declaration_line_id, name, kind, units, left_how, left_on, left_ref, export_line_id, note, serial_no, asset_code, permit_no, approved_until)
    values (coalesce(x.id, gen_random_uuid()), v_t, v_line, left(trim(p ->> 'name'), 200), p ->> 'kind', v_units, v_how, v_out, v_ref, v_export, left(nullif(trim(p ->> 'note'), ''), 2000), v_serial, left(nullif(trim(p ->> 'asset_code'), ''), 100), left(nullif(trim(p ->> 'permit_no'), ''), 100), v_until)
  on conflict (id) do update set name = excluded.name, kind = excluded.kind, units = excluded.units, left_how = excluded.left_how, left_on = excluded.left_on, left_ref = excluded.left_ref, export_line_id = excluded.export_line_id, note = excluded.note,
    serial_no = excluded.serial_no, asset_code = excluded.asset_code, permit_no = excluded.permit_no, approved_until = excluded.approved_until, updated_at = now() returning t.id into x.id;
  return x.id;
end $$;

create function public.fn_tad_machine_move(p jsonb) returns bigint language plpgsql security definer set search_path to '' as $$
declare v_t uuid; x cst.machine_stay; v_kind text := p ->> 'kind'; v_place text := left(nullif(trim(p ->> 'place'), ''), 200); v_day date := nullif(p ->> 'happened_on', '')::date; v_note text := left(nullif(trim(p ->> 'note'), ''), 2000); v_missing boolean; v_last date; v_id bigint;
begin
  perform public.fn_need_module('TAD', 'TMP', 'FZN', 'EZN');
  v_t := cst.fn_work_tenant('DUTY', 'PREPARE', 'TAD|TMP|FZN|EZN');
  select * into x from cst.machine_stay y where y.id = nullif(p ->> 'machine_id', '')::uuid and y.tenant_id = v_t and y.removed_why is null for update;
  if x.id is null then raise exception 'Machine not found'; end if;
  if not cst.fn_machine_module_on(v_t, (select d.regime from cst.declaration_line l join cst.declaration d on d.id = l.declaration_id where l.id = x.declaration_line_id)) then raise exception 'This module is switched off for this organization. The Logistics Manager can switch it on in Settings.'; end if;
  if x.left_on is not null then raise exception 'This machine left on %', x.left_on; end if;
  if coalesce(v_kind, '') not in ('MOVED', 'COUNTED', 'MISSING', 'FOUND') then raise exception 'Choose what happened'; end if;
  if v_day is null then raise exception 'Enter the day'; end if;
  if v_day > current_date then raise exception 'The day cannot be in the future'; end if;
  select greatest(max(m.happened_on), (select d.released_at::date from cst.declaration_line l join cst.declaration d on d.id = l.declaration_id where l.id = x.declaration_line_id)) into v_last from cst.machine_move m where m.machine_id = x.id;
  if v_day < v_last then raise exception 'The last entry is of %. A movement cannot be before it.', v_last; end if;
  if v_kind <> 'MISSING' and v_place is null then raise exception 'Enter where the machine is'; end if;
  if v_kind = 'MISSING' and v_note is null then raise exception 'Write down what happened'; end if;
  v_missing := cst.fn_machine_missing(x.id);
  if v_missing and v_kind <> 'FOUND' then raise exception 'This machine is missing. Record that it was found first.'; end if;
  if not v_missing and v_kind = 'FOUND' then raise exception 'This machine is not missing'; end if;
  if v_kind = 'MOVED' and v_place is not distinct from (select m.place from cst.machine_move m where m.machine_id = x.id and m.place is not null order by m.id desc limit 1) then raise exception 'The machine is there already'; end if;
  insert into cst.machine_move (tenant_id, machine_id, kind, place, happened_on, paper_no, note) values (v_t, x.id, v_kind, case when v_kind <> 'MISSING' then v_place end, v_day, left(nullif(trim(p ->> 'paper_no'), ''), 100), v_note) returning id into v_id;
  return v_id;
end $$;

-- the same two modules more for what belongs to a machine; taking a release back also takes back where it went
do $$ declare f regprocedure; d text; begin
  foreach f in array array['public.fn_tad_machine_remove(uuid,text)', 'public.fn_tad_payment_save(jsonb)', 'public.fn_tad_extension_save(jsonb)']::regprocedure[] loop
    d := replace(replace(pg_get_functiondef(f), $s$'TAD', 'TMP')$s$, $s$'TAD', 'TMP', 'FZN', 'EZN')$s$), $s$'TAD|TMP'$s$, $s$'TAD|TMP|FZN|EZN'$s$);
    if d !~ 'EZN' then raise exception '% is not as expected', f; end if;
    execute d;
  end loop;
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('fn_tad_payment_undo', 'fn_tad_extension_undo') loop
    execute replace(replace(pg_get_functiondef(f), $s$'TAD', 'TMP')$s$, $s$'TAD', 'TMP', 'FZN', 'EZN')$s$), $s$'TAD|TMP'$s$, $s$'TAD|TMP|FZN|EZN'$s$); end loop;
end $$;

select pg_temp.splice('public.fn_tad_extension_save(jsonb)', $s$if x.left_on is not null then$s$, $s$if not cst.fn_machine_module_on(v_t, (select d.regime from cst.declaration_line l join cst.declaration d on d.id = l.declaration_id where l.id = x.declaration_line_id)) then raise exception 'This module is switched off for this organization. The Logistics Manager can switch it on in Settings.'; end if;
  if x.left_on is not null then$s$);

-- 4. Who may call what ---------------------------------------------------------------------------------------------------------------------------------
do $$ declare f regprocedure; begin
  foreach f in array array['ops.fn_class_rule(uuid,uuid,text,text)', 'ops.fn_class_block(uuid,uuid,text)', 'cst.fn_class_regime(integer,uuid,uuid,text,text)', 'cst.fn_machine_module_on(uuid,text)', 'cst.fn_machine_missing(uuid)', 'cst.fn_line_machines(uuid)', 'cst.fn_machine_export(uuid,uuid,uuid,numeric,text)', 'goods_services.guard_asset_class()', 'goods_services.guard_not_an_asset()',
    'goods_services.is_asset_kind(text)', 'goods_services.is_asset(text,text)', 'public.fn_order_classes()', 'public.fn_order_class_save(jsonb)', 'public.fn_order_class_step(jsonb)', 'public.fn_order_line_use(jsonb)', 'public.fn_tad_machine_move(jsonb)']::regprocedure[] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    if f::text ~ '^fn_|is_asset' then execute format('grant execute on function %s to authenticated', f); end if;
  end loop; end $$;

select public.fn_app_change_note('Orders', 'Machinery, tools, spare parts, maintenance supplies and samples are types of their own in Goods & Services. Approved Orders has the tab MACHINERY, TOOLS AND SAMPLES: such a line of a purchase order goes on a shipment only when its intended use is named and a rule for class, use, customs regime and days was approved by a second person. Spare parts and supplies count as material. Sales orders stay for finished goods.');
select public.fn_app_change_note('Customs', 'Machinery and tools under temporary import, in a free zone or in an economic zone are followed piece by piece (Customs claims, MACHINERY): pieces per import line, serial number, place, moves, counts, missing and found, longer stay, guarantees. A machine leaves only with an export declaration that names its own import line, with a release for the local market, or by a disposal that customs allowed and a second person records. They are never stock and never part of a bill of material.');
