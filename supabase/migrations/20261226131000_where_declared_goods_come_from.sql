-- Release 41, part 2 (V7.2, V72-01 and V72-02; docs/adr/0026). Every quantity on a customs declaration names where it comes from: a line of a shipment (and
-- with it a line of an approved order and its version), a lot that was refused for good and may go back, or goods that are in the country under a suspended
-- duty. What a source holds can be declared once. A quantity that was filed is given free only by a correction that customs accepted and another person confirmed.
create function pg_temp.splice(f regprocedure, was text, becomes text) returns void language plpgsql as $$
declare d text := replace(pg_get_functiondef(f), chr(13), '');
begin
  if (length(d) - length(replace(d, was, ''))) <> length(was) then raise exception '% is not as expected: %', f, was; end if;
  execute replace(d, was, becomes);
end $$;

-- 1. Tables --------------------------------------------------------------------------------------------------------------------------------------------------
create table cst.declaration_source (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  declaration_line_id uuid not null references cst.declaration_line (id) on delete cascade,
  shipment_line_id uuid references ops.shipment_line (id),
  rejection_id uuid references cst.quality_rejection (id),
  import_line_id uuid references cst.declaration_line (id),
  declared numeric(28,10) not null check (declared > 0),
  quantity numeric(28,10) not null check (quantity > 0),
  uom text not null references md.uom (uom_code) on update cascade,
  factor numeric(28,10) not null check (factor > 0),
  factor_basis text not null check (factor_basis in ('SAME', 'GOODS', 'UNIT')),
  revision_id bigint references ops.order_revision (id),
  filed numeric(28,10) not null default 0 check (filed >= 0),
  origin text not null default 'ENTERED' check (origin in ('ENTERED', 'ONLY_MATCH', 'RETURN', 'BACKFILL')),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (num_nonnulls(shipment_line_id, rejection_id, import_line_id) = 1),
  unique nulls not distinct (declaration_line_id, shipment_line_id, rejection_id, import_line_id)
);
comment on table cst.declaration_source is '[Sources of declared goods|Customs|declared|declared,quantity,uom,origin] Where the goods of a declaration line come from: a line of a shipment (an approved order), a lot refused for good (cst.quality_rejection), or goods under suspended duty (their import line). declared = in the unit of the declaration, quantity = in the unit of the source, filed = what counts as declared now';
comment on column cst.declaration_source.filed is 'The quantity that customs has: 0 on a draft. Only the check of the declaration writes it; it goes down only with an accepted correction';
comment on column cst.declaration_source.factor is 'Units of the source for one unit of the declaration, as it was when the line was saved. A later change of the conversion does not touch it';
create index ix_declaration_source_shipment_line on cst.declaration_source (shipment_line_id) where shipment_line_id is not null;
create index ix_declaration_source_rejection on cst.declaration_source (rejection_id) where rejection_id is not null;
create index ix_declaration_source_import_line on cst.declaration_source (import_line_id) where import_line_id is not null;
create index ix_declaration_source_tenant on cst.declaration_source (tenant_id);
create index ix_declaration_source_uom on cst.declaration_source (uom);
create index ix_declaration_source_revision on cst.declaration_source (revision_id);
create index ix_declaration_source_created_by on cst.declaration_source (created_by);

create table cst.declaration_correction (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  declaration_id uuid not null references cst.declaration (id) on delete cascade,
  kind text not null check (kind in ('CANCEL', 'CHANGE')),
  authority_ref text not null check (length(trim(authority_ref)) between 1 and 200),
  authority_on date not null,
  reason text not null check (length(trim(reason)) between 1 and 2000),
  asked_by uuid default auth.uid(),
  asked_at timestamptz not null default now(),
  accepted boolean,
  answer_note text check (length(answer_note) <= 2000),
  answered_by uuid,
  answered_at timestamptz,
  used_at timestamptz,
  used_in xid8,
  check ((accepted is null) = (answered_at is null)), check (answered_by is null or answered_by is distinct from asked_by), check (used_at is null or accepted)
);
comment on table cst.declaration_correction is '[Corrections of declarations|Customs|authority_ref|authority_ref,authority_on,kind,reason] A declaration that customs cancelled or let be changed: the number and day of its decision, who asked, and the other person who confirmed it. Only then a filed quantity becomes free again';
create index ix_declaration_correction_declaration on cst.declaration_correction (declaration_id);
create index ix_declaration_correction_tenant on cst.declaration_correction (tenant_id);
create index ix_declaration_correction_asked_by on cst.declaration_correction (asked_by);
create index ix_declaration_correction_answered_by on cst.declaration_correction (answered_by);
create unique index ux_declaration_correction_open on cst.declaration_correction (declaration_id) where accepted is null or (accepted and used_at is null);

create table cst.declaration_source_event (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references core.organizations (organization_id),
  declaration_id uuid not null,
  declaration_line_id uuid not null,
  source_id uuid not null,
  shipment_line_id uuid,
  rejection_id uuid,
  import_line_id uuid,
  kind text not null check (kind in ('FILED', 'CHANGED', 'FREED', 'BACKFILL')),
  quantity_before numeric(28,10) not null,
  quantity_after numeric(28,10) not null,
  uom text not null,
  revision_id bigint,
  correction_id uuid,
  declaration jsonb not null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
comment on table cst.declaration_source_event is '[History of declared quantities|Customs|kind|kind,quantity_before,quantity_after,created_at] Every change of a filed quantity: before, after, and the declaration as it was then. Append only';
create index ix_declaration_source_event_declaration on cst.declaration_source_event (declaration_id);
create index ix_declaration_source_event_shipment_line on cst.declaration_source_event (shipment_line_id);
create index ix_declaration_source_event_tenant on cst.declaration_source_event (tenant_id);
create index ix_declaration_source_event_created_by on cst.declaration_source_event (created_by);

create table cst.declaration_line_before (
  declaration_line_id uuid primary key references cst.declaration_line (id) on delete cascade,
  tenant_id uuid not null references core.organizations (organization_id),
  result text not null check (result in ('MATCHED', 'AMBIGUOUS', 'MISSING', 'TOO_MUCH', 'NO_CODE', 'RETURN')),
  item_code text,
  quantity numeric(18,4),
  uom text,
  created_at timestamptz not null default now()
);
comment on table cst.declaration_line_before is '[Declaration lines from before|Customs|item_code|item_code,quantity,uom,result] Declaration lines that were at customs before their goods had to name a source: what was found for them. Filled once by the migration; no line is ever added by its date';
create index ix_declaration_line_before_tenant on cst.declaration_line_before (tenant_id);

create table cst.declaration_request (
  tenant_id uuid not null references core.organizations (organization_id),
  request_key text not null check (length(request_key) between 8 and 200),
  content_hash text not null,
  declaration_id uuid not null references cst.declaration (id) on delete cascade,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (tenant_id, request_key)
);
comment on table cst.declaration_request is '[Saves of declarations|Customs|request_key|request_key,created_at] Key and content of a save of a declaration: the same key with the same content is one save, with other content it is refused';
create index ix_declaration_request_declaration on cst.declaration_request (declaration_id);
create index ix_declaration_request_created_by on cst.declaration_request (created_by);

do $$ declare t text; begin
  foreach t in array '{declaration_source,declaration_correction,declaration_source_event,declaration_line_before,declaration_request}'::text[] loop
    execute format('alter table cst.%I enable row level security', t);
    execute format('revoke all on cst.%I from public, anon, authenticated', t);
    execute format('grant select on cst.%I to authenticated', t);
    execute format($p$create policy tenant_read on cst.%I for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), '{}'::uuid[])))$p$, t);
    execute format($p$create policy "modules of the person" on cst.%I as restrictive for select to authenticated using (not (select public.fn_my_module_off('CST')))$p$, t);
    perform audit.fn_attach(format('cst.%I', t)::regclass, '{updated_at}');
  end loop; end $$;
create trigger trg_10_append_only before update or delete on cst.declaration_source_event for each row execute function goods_services.guard_append_only();
comment on column cst.declaration_line.shipment_line_id is 'Not used: cst.declaration_source says which shipment lines the goods come from, also when there are several';

-- 2. What a source holds and what is left of it ----------------------------------------------------------------------------------------------------------------
create function cst.fn_at_customs(p_status text) returns boolean language sql immutable set search_path = '' as $$ select p_status not in ('DRAFT', 'CANCELLED') $$;
create function cst.fn_sources_needed(p_tenant uuid) returns boolean language sql stable set search_path = '' as $$ select current_date >= ops.fn_order_control_from(p_tenant) $$;
create function cst.fn_suspended(p_regime text) returns boolean language sql immutable set search_path = '' as $$ select p_regime in ('DRAWBACK', 'TEMP_ADMISSION', 'TEMP_IMPORT', 'FREE_ZONE', 'ECONOMIC_ZONE') $$;
/** One unit of p_from in units of p_to for these goods, and where the number comes from */
create function cst.fn_factor(p_org text, p_code text, p_from text, p_to text, out factor numeric, out basis text) language plpgsql stable set search_path = '' as $$
begin
  if p_from = p_to then factor := 1; basis := 'SAME'; return; end if;
  factor := round(goods_services.convert_qty(p_org, p_code, 1, p_from, p_to), 10);
  basis := case when exists (select 1 from goods_services.goods_services_uom_conversion c where c.organization_uid = p_org and c.item_code = p_code and c.alt_uom in (p_from, p_to)) then 'GOODS' else 'UNIT' end;
exception when others then factor := null; basis := null;
end $$;

-- 3. The check of one line ---------------------------------------------------------------------------------------------------------------------------------------
create function cst.fn_correction_open(p_declaration uuid) returns uuid language sql stable set search_path = '' as $$
  select c.id from cst.declaration_correction c where c.declaration_id = p_declaration and c.accepted and (c.used_at is null or c.used_in = pg_current_xact_id()) order by c.answered_at desc limit 1 $$;
create function cst.fn_source_note(s cst.declaration_source, p_kind text, p_before numeric, p_after numeric, p_correction uuid) returns void language sql set search_path = '' as $$
  insert into cst.declaration_source_event (tenant_id, declaration_id, declaration_line_id, source_id, shipment_line_id, rejection_id, import_line_id, kind, quantity_before, quantity_after, uom, revision_id, correction_id, declaration)
    select s.tenant_id, d.id, l.id, s.id, s.shipment_line_id, s.rejection_id, s.import_line_id, p_kind, p_before, p_after, s.uom, s.revision_id, p_correction,
      jsonb_build_object('declaration_no', d.declaration_no, 'direction', d.direction, 'regime', d.regime, 'status', d.status, 'lodged_at', d.lodged_at, 'shipment_id', d.shipment_id, 'pof', d.customs_office, 'pol', d.loading_place, 'pod', d.discharge_place, 'line_no', l.line_no, 'item_code', l.item_code, 'quantity', l.quantity, 'uom', l.uom, 'customs_value', l.customs_value)
    from cst.declaration_line l join cst.declaration d on d.id = l.declaration_id where l.id = s.declaration_line_id $$;

create function cst.fn_line_sourced(p_line uuid) returns void language plpgsql security definer set search_path = '' as $$
declare l cst.declaration_line; d cst.declaration; s cst.declaration_source; f record; q cst.quality_rejection; i record; h record; v_org text; v_sum numeric; v_others numeric; v_fix uuid; v_kind text; v_in numeric; v_out numeric; v_unit text; v_left numeric;
begin
  select * into l from cst.declaration_line x where x.id = p_line;
  if l.id is null then return; end if;
  select * into d from cst.declaration x where x.id = l.declaration_id;
  if not cst.fn_at_customs(d.status) or not cst.fn_sources_needed(d.tenant_id) then return; end if;
  if l.tenant_id <> d.tenant_id then raise exception 'The shipment and the order belong to different organizations' using errcode = '42501'; end if;
  select x.* into h from cst.declaration_line_before x where x.declaration_line_id = l.id;
  if not exists (select 1 from cst.declaration_source x where x.declaration_line_id = l.id) then
    -- at customs before this began, and the goods are still the same and not more
    if h.declaration_line_id is not null and l.item_code is not distinct from h.item_code and l.uom is not distinct from h.uom and coalesce(l.quantity, 0) <= coalesce(h.quantity, 0) then return; end if;
    v_kind := (select ops.fn_order_kind_of(m.code::text) from public.shipments x join public.modules m on m.id = x.module_id where x.id = public.fn_ship_root(d.shipment_id));
    if d.shipment_id is null then raise exception 'Line %: goods are declared to customs under an approved order. Choose the shipment of these goods first, or say where they come from.', l.line_no using errcode = 'BKORD'; end if;
    perform ops.fn_shipment_go(d.shipment_id);
    if v_kind = 'PO' and d.direction = 'EXPORT' then raise exception 'Line %: this is an import shipment. An export declaration takes goods of a sales order, or goods that go back.', l.line_no using errcode = 'BKORD'; end if;
    if v_kind = 'SO' and d.direction = 'IMPORT' then raise exception 'Line %: this is an export shipment. An import declaration takes goods of a purchase order.', l.line_no using errcode = 'BKORD'; end if;
    if l.item_code is null then raise exception 'Line %: choose which goods of the shipment these are', l.line_no using errcode = 'BKORD'; end if;
    if not exists (select 1 from ops.shipment_line x left join public.purchase_order_lines p on p.id = x.po_line_id left join public.sales_order_lines z on z.id = x.so_line_id
      where x.shipment_id = public.fn_ship_root(d.shipment_id) and goods_services.norm_code(coalesce(p.item_code, z.item_code)) = goods_services.norm_code(l.item_code)) then raise exception 'Line %: these goods are on no order line of the shipment', l.line_no using errcode = 'BKORD'; end if;
    raise exception 'Line %: say from which lines of the shipment these goods come', l.line_no using errcode = 'BKORD';
  end if;
  if l.item_code is null then raise exception 'Line %: choose which goods of the shipment these are', l.line_no using errcode = 'BKORD'; end if;
  if l.quantity is null or l.quantity <= 0 or l.uom is null then raise exception 'Line %: enter the quantity and its unit', l.line_no using errcode = 'BKORD'; end if;
  select sum(x.declared) into v_sum from cst.declaration_source x where x.declaration_line_id = l.id;
  if v_sum <> l.quantity then raise exception 'Line %: % % are declared, their sources give %', l.line_no, trim_scale(l.quantity), l.uom, trim_scale(v_sum) using errcode = 'BKORD'; end if;
  v_org := core.tenant_org(d.tenant_id);
  v_fix := cst.fn_correction_open(d.id);

  for s in select * from cst.declaration_source x where x.declaration_line_id = l.id order by coalesce(x.shipment_line_id, x.rejection_id, x.import_line_id) loop
    if s.quantity < s.filed and v_fix is null then raise exception 'Line %: % % are at customs. Less is possible only with a correction that customs accepted.', l.line_no, trim_scale(s.filed), s.uom using errcode = 'BKORD', hint = 'Open the declaration and choose CORRECTION.'; end if;
    v_unit := s.uom;
    if s.shipment_line_id is not null then
      -- nobody else declares goods of this line while it is looked at
      perform 1 from ops.shipment_line x where x.id = s.shipment_line_id for update;
      select x.*, y.status as ship_status, y.is_test into f from ops.fn_lines_free(array[s.shipment_line_id]) x join public.shipments y on y.id = x.shipment_id;
      if f.shipment_line_id is null or f.tenant_id <> d.tenant_id then raise exception 'The shipment and the order belong to different organizations' using errcode = '42501'; end if;
      if f.kind = 'PO' and d.direction = 'EXPORT' then raise exception 'Line %: goods of a purchase order come in. An export declaration takes goods of a sales order.', l.line_no using errcode = 'BKORD'; end if;
      if f.kind = 'SO' and d.direction = 'IMPORT' then raise exception 'Line %: goods of a sales order go out. An import declaration takes goods of a purchase order.', l.line_no using errcode = 'BKORD'; end if;
      if goods_services.norm_code(f.item_code) <> goods_services.norm_code(l.item_code) then raise exception 'Line %: these goods are on no order line of the shipment (order % line % is for %)', l.line_no, f.order_no, f.line_no, f.item_code using errcode = 'BKORD'; end if;
      if f.uom <> s.uom then raise exception 'Order % line % is in %', f.order_no, f.line_no, f.uom using errcode = 'BKORD'; end if;
      if f.is_test then raise exception 'This is a test run: no goods leave with it' using errcode = 'BKORD'; end if;
      if s.quantity > s.filed then
        if f.ship_status = 'CANCELLED' then raise exception 'This shipment is cancelled' using errcode = 'BKORD'; end if;
        select r.id into s.revision_id from ops.fn_order_last(f.order_id) r;
        select coalesce(sum(x.filed), 0) into v_others from cst.declaration_source x where x.shipment_line_id = s.shipment_line_id and x.id <> s.id;
        -- a held line gives only what left under a valid approval
        v_left := case when f.why is null then f.quantity else f.gone end - v_others;
        if s.quantity > v_left then
          if f.why is not null and s.quantity <= f.quantity - v_others then raise exception 'This shipment is on hold: %', ops.fn_why_said(f.order_no, f.line_no, f.why, f.more) using errcode = 'BKORD'; end if;
          raise exception 'Line %: only % % of order % line % are left to declare from this shipment', l.line_no, trim_scale(greatest(v_left, 0)), f.uom, f.order_no, f.line_no using errcode = 'BKORD';
        end if;
      end if;
    elsif s.rejection_id is not null then
      select * into q from cst.quality_rejection x where x.id = s.rejection_id for update;
      if q.id is null or q.tenant_id <> d.tenant_id then raise exception 'Not found' using errcode = '42501'; end if;
      if d.direction <> 'EXPORT' then raise exception 'Line %: refused goods go out, they do not come in', l.line_no using errcode = 'BKORD'; end if;
      if q.item_code <> l.item_code then raise exception 'Line %: the case of the refusal % is for %', l.line_no, q.case_no, q.item_code using errcode = 'BKORD'; end if;
      if q.final_on is null then raise exception 'The goods were not refused for good yet. Enter the final refusal in the case first.' using errcode = 'BKORD'; end if;
      if q.return_ref is null then raise exception 'Enter the permission to return the goods in the case first' using errcode = 'BKORD'; end if;
      if not exists (select 1 from goods_services.lot z join cst.declaration_line y on y.id = z.declaration_line_id join cst.declaration e on e.id = y.declaration_id where z.organization_uid = v_org and z.item_code = q.item_code and z.lot_no = q.lot_no and e.tenant_id = d.tenant_id and e.direction = 'IMPORT') then
        raise exception 'Line %: the refused lot % came with no import declaration', l.line_no, q.lot_no using errcode = 'BKORD'; end if;
      if s.quantity > s.filed then
        select coalesce(sum(x.filed), 0) into v_others from cst.declaration_source x where x.rejection_id = s.rejection_id and x.id <> s.id;
        if s.quantity > q.rejected_qty - v_others then raise exception 'Line %: only % of the refused goods of case % are left to declare', l.line_no, trim_scale(greatest(q.rejected_qty - v_others, 0)), q.case_no using errcode = 'BKORD'; end if;
      end if;
    else
      perform 1 from cst.declaration_line x where x.id = s.import_line_id for update;
      select x.*, e.tenant_id as owner, e.direction, e.regime, e.status, e.declaration_no into i from cst.declaration_line x join cst.declaration e on e.id = x.declaration_id where x.id = s.import_line_id;
      if i.owner <> d.tenant_id then raise exception 'Not found' using errcode = '42501'; end if;
      if i.direction <> 'IMPORT' or not cst.fn_suspended(i.regime) or not cst.fn_at_customs(i.status) then raise exception 'Line %: import % holds no goods under suspended duty. Goods imported for home use go back only with the case of their refusal.', l.line_no, i.declaration_no using errcode = 'BKORD'; end if;
      if d.direction = 'IMPORT' and d.regime = i.regime then raise exception 'Line %: these goods are under this regime already', l.line_no using errcode = 'BKORD'; end if;
      if i.item_code is distinct from l.item_code then raise exception 'Line %: import % line % is for %', l.line_no, i.declaration_no, i.line_no, coalesce(i.item_code, '—') using errcode = 'BKORD'; end if;
      if s.quantity > s.filed then
        select coalesce(sum(x.filed), 0) into v_others from cst.declaration_source x where x.import_line_id = s.import_line_id and x.id <> s.id;
        -- a lot gives what is still in custody and not on its way out under another declaration; a machine is there or it is not
        select b.balance_qty + coalesce((select sum(r.qty) from cst.fn_returns(d.tenant_id) r where r.import_line = s.import_line_id and r.export_line in (select x.declaration_line_id from cst.declaration_source x where x.import_line_id = s.import_line_id)), 0) into v_in
          from goods_services.lot z join goods_services.custody_balance b on b.organization_uid = z.organization_uid and b.item_code = z.item_code and b.lot_no = z.lot_no where z.organization_uid = v_org and z.declaration_line_id = s.import_line_id;
        if v_in is null then v_in := case when exists (select 1 from cst.machine_stay m where m.declaration_line_id = s.import_line_id and m.removed_why is null and m.left_on is null) then i.quantity end; end if;
        if v_in is null then raise exception 'Line %: the goods of import % line % are not in custody', l.line_no, i.declaration_no, i.line_no using errcode = 'BKORD'; end if;
        if s.quantity > v_in - v_others then raise exception 'Line %: only % of import % line % are left to declare', l.line_no, trim_scale(greatest(v_in - v_others, 0)), i.declaration_no, i.line_no using errcode = 'BKORD'; end if;
      end if;
    end if;
    if s.quantity <> s.filed then
      v_in := s.filed; v_out := s.quantity;
      update cst.declaration_source x set filed = s.quantity, revision_id = s.revision_id, updated_at = now() where x.id = s.id returning * into s;
      perform cst.fn_source_note(s, case when v_in = 0 then 'FILED' else 'CHANGED' end, v_in, v_out, case when v_out < v_in then v_fix end);
      if v_out < v_in then update cst.declaration_correction c set used_at = coalesce(c.used_at, now()), used_in = pg_current_xact_id() where c.id = v_fix; end if;
    end if;
  end loop;
end $$;
drop trigger trg_90_order on cst.declaration;
drop trigger trg_90_order on cst.declaration_line;
drop function cst.trg_declaration_order();
drop function cst.fn_declaration_order(uuid);
create function cst.trg_line_sourced() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_line uuid;
begin
  if tg_table_name = 'declaration' then
    for v_line in select l.id from cst.declaration_line l where l.declaration_id = new.id order by l.line_no loop perform cst.fn_line_sourced(v_line); end loop;
  elsif tg_table_name = 'declaration_line' then perform cst.fn_line_sourced(new.id);
  else perform cst.fn_line_sourced(case when tg_op = 'DELETE' then old.declaration_line_id else new.declaration_line_id end); end if;
  return null;
end $$;
-- looked at when the declaration is complete with its lines and their sources, whoever wrote them. What is filed already moves on: its release is a fact
create constraint trigger trg_90_sources after insert or update of status, direction, regime, shipment_id, tenant_id, lodged_at, released_at, customs_office, loading_place, discharge_place on cst.declaration deferrable initially deferred for each row when (new.status not in ('DRAFT', 'CANCELLED')) execute function cst.trg_line_sourced();
create constraint trigger trg_90_sources after insert or update of item_code, quantity, uom, declaration_id, tenant_id on cst.declaration_line deferrable initially deferred for each row execute function cst.trg_line_sourced();
create constraint trigger trg_90_sources after insert or delete or update of declaration_line_id, shipment_line_id, rejection_id, import_line_id, declared, quantity, uom, factor on cst.declaration_source deferrable initially deferred for each row execute function cst.trg_line_sourced();

-- 4. What was filed stays filed -------------------------------------------------------------------------------------------------------------------------------------
create function cst.trg_filed_stays() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_fix uuid; s cst.declaration_source;
begin
  if tg_table_name = 'declaration_source' then
    if old.filed = 0 then return coalesce(new, old); end if;
    if tg_op = 'UPDATE' and (new.declaration_line_id, new.shipment_line_id, new.rejection_id, new.import_line_id) is not distinct from (old.declaration_line_id, old.shipment_line_id, old.rejection_id, old.import_line_id) then return new; end if;
    if tg_op = 'UPDATE' then raise exception 'A source that customs has cannot be turned into another one'; end if;
    v_fix := cst.fn_correction_open((select l.declaration_id from cst.declaration_line l where l.id = old.declaration_line_id));
    if v_fix is null then raise exception '% % are at customs. Less is possible only with a correction that customs accepted.', trim_scale(old.filed), old.uom using errcode = 'BKORD', hint = 'Open the declaration and choose CORRECTION.'; end if;
    perform cst.fn_source_note(old, 'FREED', old.filed, 0, v_fix);
    update cst.declaration_correction c set used_at = coalesce(c.used_at, now()), used_in = pg_current_xact_id() where c.id = v_fix;
    return old;
  end if;
  if tg_table_name = 'declaration_line' then
    -- its sources go with it: while the line is still there they can say what they were
    delete from cst.declaration_source x where x.declaration_line_id = old.id;
    if cst.fn_at_customs((select d.status from cst.declaration d where d.id = old.declaration_id)) and cst.fn_sources_needed(old.tenant_id) and exists (select 1 from cst.declaration_line_before b where b.declaration_line_id = old.id) and cst.fn_correction_open(old.declaration_id) is null then
      raise exception 'This line is at customs. It can be taken out only with a correction that customs accepted.' using errcode = 'BKORD'; end if;
    return old;
  end if;
  -- the declaration itself
  if not cst.fn_at_customs(old.status) or not cst.fn_sources_needed(old.tenant_id) then return coalesce(new, old); end if;
  if tg_op = 'UPDATE' then
    if new.tenant_id <> old.tenant_id then raise exception 'A declaration does not change its organization'; end if;
    if cst.fn_at_customs(new.status) then
      if new.direction <> old.direction then raise exception 'The declaration is at customs: an import stays an import and an export stays an export' using errcode = 'BKORD'; end if;
      return new;
    end if;
  end if;
  v_fix := cst.fn_correction_open(old.id);
  if tg_op = 'DELETE' then raise exception 'Declaration % is at customs. It is cancelled with the decision of customs, not deleted.', coalesce(old.declaration_no, '') using errcode = 'BKORD'; end if;
  if v_fix is null then raise exception 'Declaration % is at customs. Enter the decision of customs under CORRECTION and have another person confirm it.', coalesce(old.declaration_no, '') using errcode = 'BKORD'; end if;
  for s in select x.* from cst.declaration_source x join cst.declaration_line l on l.id = x.declaration_line_id where l.declaration_id = old.id and x.filed > 0 order by coalesce(x.shipment_line_id, x.rejection_id, x.import_line_id) for update of x loop
    perform cst.fn_source_note(s, 'FREED', s.filed, 0, v_fix);
    update cst.declaration_source x set filed = 0, updated_at = now() where x.id = s.id;
  end loop;
  update cst.declaration_correction c set used_at = coalesce(c.used_at, now()), used_in = pg_current_xact_id() where c.id = v_fix;
  return new;
end $$;
create trigger trg_10_filed_stays before update or delete on cst.declaration_source for each row execute function cst.trg_filed_stays();
create trigger trg_10_filed_stays before delete on cst.declaration_line for each row execute function cst.trg_filed_stays();
create trigger trg_10_filed_stays before update of status, direction, tenant_id or delete on cst.declaration for each row execute function cst.trg_filed_stays();

-- the shipment line, the shipment and the case of a refusal keep what was declared from them
create function cst.trg_source_holds() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_filed numeric;
begin
  if tg_table_name = 'shipment_line' then
    select coalesce(sum(x.filed), 0) into v_filed from cst.declaration_source x where x.shipment_line_id = old.id;
    if v_filed > 0 and (tg_op = 'DELETE' or new.quantity < v_filed or (new.po_line_id, new.so_line_id, new.shipment_id, new.uom) is distinct from (old.po_line_id, old.so_line_id, old.shipment_id, old.uom)) then
      raise exception '% % of this line are declared to customs. They stay on the shipment.', trim_scale(v_filed), old.uom using errcode = 'BKORD'; end if;
    if tg_op = 'DELETE' then delete from cst.declaration_source x where x.shipment_line_id = old.id; return old; end if;
    return new;
  elsif tg_table_name = 'shipments' then
    if exists (select 1 from cst.declaration_source x join ops.shipment_line l on l.id = x.shipment_line_id where l.shipment_id = new.id and x.filed > 0) then raise exception 'Goods of this shipment are declared to customs. The declaration is cancelled first, with the decision of customs.' using errcode = 'BKORD'; end if;
    return new;
  end if;
  select coalesce(sum(x.filed), 0) into v_filed from cst.declaration_source x where x.rejection_id = old.id;
  if v_filed > 0 and (tg_op = 'DELETE' or new.rejected_qty < v_filed or new.final_on is null or new.return_ref is null or (new.item_code, new.lot_no, new.tenant_id) is distinct from (old.item_code, old.lot_no, old.tenant_id)) then
    raise exception '% of these goods are declared for their way back. The case has to stay as it is.', trim_scale(v_filed) using errcode = 'BKORD'; end if;
  return coalesce(new, old);
end $$;
create trigger trg_10_source_holds before update of quantity, po_line_id, so_line_id, shipment_id, uom or delete on ops.shipment_line for each row execute function cst.trg_source_holds();
create trigger trg_10_source_holds before update of status on public.shipments for each row when (new.status = 'CANCELLED' and old.status <> 'CANCELLED') execute function cst.trg_source_holds();
create trigger trg_10_source_holds before update or delete on cst.quality_rejection for each row execute function cst.trg_source_holds();

-- 5. Saving: sources come with the line, or are found when there is exactly one ---------------------------------------------------------------------------------------
create function cst.fn_sources_put(p_line uuid, p_sources jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v_t uuid := public.current_tenant_id(); l cst.declaration_line; d cst.declaration; e jsonb; v_org text; v_ship uuid; v_kind text; v_n integer; v_one uuid; v_unit text; v_code text; v_f record; v_q numeric; v_keep uuid[] := '{}'; v_id uuid; v_origin text := 'ENTERED'; v_rev bigint; v_sl uuid; v_rj uuid; v_il uuid;
begin
  if not public.fn_has_work() then raise exception 'You have no department, function or step in this organization yet' using errcode = '42501'; end if;
  select * into l from cst.declaration_line x where x.id = p_line and x.tenant_id = v_t;
  if l.id is null then raise exception 'Declaration not found' using errcode = '42501'; end if;
  select * into d from cst.declaration x where x.id = l.declaration_id;
  v_org := core.tenant_org(v_t);
  if p_sources is null then
    -- nothing was said: one source that is there goes on, and the only line of the shipment with these goods is taken. Two are never chosen between
    select count(*), (array_agg(x.id))[1] into v_n, v_one from cst.declaration_source x where x.declaration_line_id = l.id;
    if v_n > 1 then return; end if;
    if v_n = 1 then
      select jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('shipment_line_id', x.shipment_line_id, 'rejection_id', x.rejection_id, 'import_line_id', x.import_line_id, 'qty', l.quantity))), x.origin into p_sources, v_origin from cst.declaration_source x where x.id = v_one;
    elsif l.item_code is not null and l.quantity is not null and d.shipment_id is not null then
      v_ship := public.fn_ship_root(d.shipment_id); v_kind := case d.direction when 'IMPORT' then 'PO' else 'SO' end;
      select count(*), (array_agg(x.id))[1] into v_n, v_one from ops.shipment_line x left join public.purchase_order_lines p on p.id = x.po_line_id left join public.sales_order_lines z on z.id = x.so_line_id
        where x.shipment_id = v_ship and x.tenant_id = v_t and (v_kind = 'PO') = (x.po_line_id is not null) and goods_services.norm_code(coalesce(p.item_code, z.item_code)) = goods_services.norm_code(l.item_code);
      if v_n <> 1 then return; end if;
      p_sources := jsonb_build_array(jsonb_build_object('shipment_line_id', v_one, 'qty', l.quantity)); v_origin := 'ONLY_MATCH';
    else return; end if;
  end if;
  if jsonb_typeof(p_sources) <> 'array' or jsonb_array_length(p_sources) > 500 then raise exception 'Line %: the sources are not readable', l.line_no; end if;
  for e in select * from jsonb_array_elements(p_sources) loop
    v_q := nullif(e ->> 'qty', '')::numeric; v_sl := nullif(e ->> 'shipment_line_id', '')::uuid; v_rj := nullif(e ->> 'rejection_id', '')::uuid; v_il := nullif(e ->> 'import_line_id', '')::uuid; v_rev := null; v_unit := null;
    if num_nonnulls(v_sl, v_rj, v_il) <> 1 then raise exception 'Line %: each source is one line of a shipment, one refused lot or one import line', l.line_no; end if;
    if coalesce(v_q, 0) <= 0 then raise exception 'Line %: enter a quantity above 0 for every source', l.line_no; end if;
    if v_sl is not null then
      select x.uom, coalesce(p.item_code, z.item_code), (select r.id from ops.fn_order_last(coalesce(p.order_id, z.order_id)) r) into v_unit, v_code, v_rev from ops.shipment_line x left join public.purchase_order_lines p on p.id = x.po_line_id left join public.sales_order_lines z on z.id = x.so_line_id where x.id = v_sl and x.tenant_id = v_t;
      if nullif(e ->> 'revision_id', '') is not null and (e ->> 'revision_id')::bigint is distinct from v_rev and not exists (select 1 from cst.declaration_source x where x.declaration_line_id = l.id and x.shipment_line_id = v_sl and x.quantity <= x.filed) then
        raise exception 'Line %: the order has a newer version. Open the declaration again and look at the quantities.', l.line_no using errcode = 'BKORD'; end if;
    elsif v_rj is not null then
      select g.base_uom, q.item_code into v_unit, v_code from cst.quality_rejection q join goods_services.goods_services g on g.organization_uid = v_org and g.item_code = q.item_code where q.id = v_rj and q.tenant_id = v_t;
    else
      select coalesce(case when exists (select 1 from goods_services.lot z where z.organization_uid = v_org and z.declaration_line_id = x.id) then g.base_uom end, x.uom), x.item_code into v_unit, v_code from cst.declaration_line x left join goods_services.goods_services g on g.organization_uid = v_org and g.item_code = x.item_code where x.id = v_il and x.tenant_id = v_t;
    end if;
    if v_unit is null then raise exception 'Line %: the source of these goods was not found', l.line_no; end if;
    -- the goods of the source are the goods of the line, also when nobody typed their code
    if l.item_code is null then
      select g.item_code into l.item_code from goods_services.goods_services g where g.organization_uid = v_org and g.item_code = goods_services.norm_code(v_code);
      update cst.declaration_line x set item_code = l.item_code, organization_uid = v_org where x.id = l.id and l.item_code is not null;
    end if;
    if l.uom is null then raise exception 'Line %: enter the quantity and its unit', l.line_no; end if;
    select * into v_f from cst.fn_factor(v_org, goods_services.norm_code(coalesce(l.item_code, v_code)), l.uom, v_unit);
    if v_f.factor is null or v_f.factor <= 0 then raise exception 'Line %: there is no conversion from % to % for %. Enter it in Goods & Services first.', l.line_no, l.uom, v_unit, coalesce(l.item_code, v_code) using errcode = 'BKORD'; end if;
    insert into cst.declaration_source as t (tenant_id, declaration_line_id, shipment_line_id, rejection_id, import_line_id, declared, quantity, uom, factor, factor_basis, revision_id, origin)
      values (v_t, l.id, v_sl, v_rj, v_il, v_q, round(v_q * v_f.factor, 6), v_unit, v_f.factor, v_f.basis, v_rev, v_origin)
      on conflict (declaration_line_id, shipment_line_id, rejection_id, import_line_id) do update set declared = excluded.declared, quantity = excluded.quantity, uom = excluded.uom, factor = excluded.factor, factor_basis = excluded.factor_basis, updated_at = now(),
        origin = case when t.origin = 'ONLY_MATCH' then excluded.origin else t.origin end
        where (t.declared, t.quantity, t.uom, t.factor) is distinct from (excluded.declared, excluded.quantity, excluded.uom, excluded.factor)
      returning t.id into v_id;
    if v_id is null then select x.id into v_id from cst.declaration_source x where x.declaration_line_id = l.id and x.shipment_line_id is not distinct from v_sl and x.rejection_id is not distinct from v_rj and x.import_line_id is not distinct from v_il; end if;
    if v_id = any (v_keep) then raise exception 'Line %: the same source is named twice', l.line_no; end if;
    v_keep := v_keep || v_id; v_id := null;
  end loop;
  delete from cst.declaration_source x where x.declaration_line_id = l.id and x.id <> all (v_keep);
end $$;

-- the same key twice is one save
create function cst.fn_request_seen(p_key text, p_content jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_t uuid := public.current_tenant_id(); r cst.declaration_request;
begin
  perform pg_advisory_xact_lock(hashtextextended('declaration ' || v_t || ' ' || p_key, 0));
  select * into r from cst.declaration_request x where x.tenant_id = v_t and x.request_key = p_key;
  if r.request_key is null then return null; end if;
  if r.content_hash <> encode(sha256(convert_to((p_content - 'request_key')::text, 'UTF8')), 'hex') then raise exception 'This was saved already with other content. Open the declaration again.' using errcode = 'BKORD'; end if;
  return r.declaration_id;
end $$;
create function cst.fn_request_keep(p_key text, p_content jsonb, p_declaration uuid) returns void language sql security definer set search_path = '' as $$
  insert into cst.declaration_request (tenant_id, request_key, content_hash, declaration_id) select d.tenant_id, p_key, encode(sha256(convert_to((p_content - 'request_key')::text, 'UTF8')), 'hex'), d.id from cst.declaration d where d.id = p_declaration and d.tenant_id = public.current_tenant_id() $$;

select pg_temp.splice('public.fn_cst_declaration_save(jsonb)', $a$  select org_uid into v_co from core.org_tenant_link where tenant_id = v_t limit 1;$a$, $b$  if nullif(p ->> 'request_key', '') is not null then
    v_line := cst.fn_request_seen(p ->> 'request_key', p);
    if v_line is not null then return public.fn_cst_declaration_get(v_line); end if;
  end if;
  select org_uid into v_co from core.org_tenant_link where tenant_id = v_t limit 1;$b$);
select pg_temp.splice('public.fn_cst_declaration_save(jsonb)', $a$      for k in select * from jsonb_array_elements(coalesce(l->'invoice_links','[]'::jsonb)) loop$a$, $b$      perform cst.fn_sources_put(v_line, nullif(l -> 'sources', 'null'::jsonb));
      for k in select * from jsonb_array_elements(coalesce(l->'invoice_links','[]'::jsonb)) loop$b$);
select pg_temp.splice('public.fn_cst_declaration_save(jsonb)', $a$  set constraints cst.trg_90_order immediate;
  set constraints cst.trg_90_order deferred;$a$, $b$  set constraints cst.trg_90_sources immediate;
  set constraints cst.trg_90_sources deferred;
  if nullif(p ->> 'request_key', '') is not null then perform cst.fn_request_keep(p ->> 'request_key', p, v_id); end if;$b$);

-- 6. The way back of refused goods --------------------------------------------------------------------------------------------------------------------------------------
-- the export line is declared from the same refused lot; a draft that says nothing yet gets it from here
select pg_temp.splice('public.fn_rcv_return_save(jsonb)', $a$  return v_id;$a$, $b$  perform cst.fn_return_source(v_id);
  return v_id;$b$);
create function cst.fn_return_source(p_release bigint) returns void language plpgsql security definer set search_path = '' as $$
declare r cst.return_export; z record; l cst.declaration_line; d cst.declaration; s cst.declaration_source; v_out numeric; v_unit text; v_f record;
begin
  select * into r from cst.return_export x where x.release_id = p_release;
  select y.declaration_line_id, y.item_code into z from goods_services.custody_release c join goods_services.lot y on y.organization_uid = c.organization_uid and y.item_code = c.item_code and y.lot_no = c.lot_no where c.release_id = p_release;
  select * into l from cst.declaration_line x where x.id = r.declaration_line_id for update;
  select * into d from cst.declaration x where x.id = l.declaration_id;
  if not cst.fn_sources_needed(d.tenant_id) then return; end if;
  select sum(y.qty) into v_out from cst.fn_returns(d.tenant_id) y join cst.return_export x on x.release_id = y.release_id where y.export_line = l.id and case when r.rejection_id is not null then x.rejection_id = r.rejection_id else x.rejection_id is null and y.import_line = z.declaration_line_id end;
  select * into s from cst.declaration_source x where x.declaration_line_id = l.id and case when r.rejection_id is not null then x.rejection_id = r.rejection_id else x.import_line_id = z.declaration_line_id end;
  if s.id is not null then
    if v_out > s.quantity then raise exception 'The export declaration names % of these goods, % left', trim_scale(s.quantity), trim_scale(v_out) using errcode = 'BKORD'; end if;
    return;
  end if;
  if cst.fn_at_customs(d.status) then
    if not exists (select 1 from cst.declaration_source x where x.declaration_line_id = l.id) and exists (select 1 from cst.declaration_line_before b where b.declaration_line_id = l.id) then return; end if;
    raise exception 'The export line was declared from another source, not from this lot' using errcode = 'BKORD';
  end if;
  select g.base_uom into v_unit from goods_services.goods_services g where g.organization_uid = core.tenant_org(d.tenant_id) and g.item_code = z.item_code;
  select * into v_f from cst.fn_factor(core.tenant_org(d.tenant_id), z.item_code, v_unit, l.uom);
  insert into cst.declaration_source (tenant_id, declaration_line_id, rejection_id, import_line_id, declared, quantity, uom, factor, factor_basis, origin)
    values (d.tenant_id, l.id, r.rejection_id, case when r.rejection_id is null then z.declaration_line_id end, round(v_out * v_f.factor, 6), v_out, v_unit, round(1 / v_f.factor, 10), v_f.basis, 'RETURN');
end $$;

-- 7. What can be declared, corrections and differences -------------------------------------------------------------------------------------------------------------------
/** The lines a declaration may take goods from: those of its shipment and those it names already; with a search text also of other shipments, refused lots and goods in custody */
create function public.fn_declaration_choices(p jsonb) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_t uuid := public.current_tenant_id(); v_dir text := case when upper(coalesce(p ->> 'direction', 'IMPORT')) = 'EXPORT' then 'EXPORT' else 'IMPORT' end; v_dec uuid := nullif(p ->> 'declaration_id', '')::uuid; v_ship uuid := public.fn_ship_root(nullif(p ->> 'shipment_id', '')::uuid);
  v_find text := lower(trim(coalesce(p ->> 'search', ''))); v_ids uuid[]; v_org text := core.tenant_org(v_t);
begin
  if v_t is null or not public.fn_has_work() or public.fn_my_module_off('CST') then raise exception 'You have no department, function or step in this organization yet' using errcode = '42501'; end if;
  select array_agg(q.id) into v_ids from (select x.id from ops.shipment_line x join public.shipments h on h.id = x.shipment_id and h.status <> 'CANCELLED' and not h.is_test left join public.purchase_order_lines a on a.id = x.po_line_id left join public.purchase_orders b on b.id = a.order_id left join public.sales_order_lines c on c.id = x.so_line_id left join public.sales_orders e on e.id = c.order_id
    where x.tenant_id = v_t and (v_dir = 'IMPORT') = (x.po_line_id is not null) and not public.fn_shipment_module_off(h.id)
      and (x.shipment_id = v_ship or x.id in (select s.shipment_line_id from cst.declaration_source s join cst.declaration_line l on l.id = s.declaration_line_id where l.declaration_id = v_dec)
        or (length(v_find) >= 2 and strpos(lower(concat_ws(' ', h.reference, b.order_no, e.order_no, a.item_code, c.item_code)), v_find) > 0)) order by (x.shipment_id = v_ship) desc nulls last, h.created_at desc, x.id limit 300) q;
  return jsonb_build_object('needed', cst.fn_sources_needed(v_t),
    'lines', coalesce((select jsonb_agg(jsonb_build_object('kind', 'ORDER', 'id', f.shipment_line_id, 'shipment_id', f.shipment_id, 'shipment', h.reference, 'here', f.shipment_id is not distinct from v_ship, 'order_id', f.order_id, 'order_no', f.order_no, 'line_no', f.line_no,
          'revision_id', r.id, 'version', (select count(*) from ops.order_revision n where n.id <= r.id and f.order_id in (n.po_id, n.so_id)), 'item_code', f.item_code, 'description', f.description, 'uom', f.uom, 'ordered', f.ordered, 'approved', f.approved, 'on_shipment', f.quantity,
          'held', case when f.why is not null then f.quantity - f.gone else 0 end, 'why', f.why, 'released', u.released, 'filed', u.filed, 'drafts', u.drafts, 'left', greatest(0, case when f.why is null then f.quantity else f.gone end - u.filed)) order by f.shipment_id is not distinct from v_ship desc, f.order_no, f.line_no)
        from ops.fn_lines_free(v_ids) f join public.shipments h on h.id = f.shipment_id left join lateral ops.fn_order_last(f.order_id) r on true cross join lateral (select coalesce(sum(s.filed), 0) as filed, coalesce(sum(s.filed) filter (where d.status = 'RELEASED'), 0) as released, coalesce(sum(s.quantity) filter (where d.status = 'DRAFT'), 0) as drafts
          from cst.declaration_source s join cst.declaration_line l on l.id = s.declaration_line_id join cst.declaration d on d.id = l.declaration_id where s.shipment_line_id = f.shipment_line_id and d.id is distinct from v_dec) u), '[]'),
    'refused', case when v_dir = 'EXPORT' then coalesce((select jsonb_agg(jsonb_build_object('kind', 'REFUSED', 'id', q.id, 'case_no', q.case_no, 'item_code', q.item_code, 'lot_no', q.lot_no, 'uom', g.base_uom, 'original', q.rejected_qty, 'permission', q.return_ref, 'import_no', i.declaration_no, 'import_line', il.line_no, 'order_no', (select string_agg(distinct o.order_no, ', ') from cst.declaration_source s join ops.shipment_line x on x.id = s.shipment_line_id join public.purchase_order_lines pl on pl.id = x.po_line_id join public.purchase_orders o on o.id = pl.order_id where s.declaration_line_id = il.id),
          'why', case when q.final_on is null then 'NOT_FINAL' when q.return_ref is null then 'NO_PERMISSION' end, 'filed', u.filed, 'drafts', u.drafts, 'left', case when q.final_on is null or q.return_ref is null then 0 else greatest(0, q.rejected_qty - u.filed) end) order by q.final_on desc nulls last, q.case_no)
        from cst.quality_rejection q join goods_services.lot z on z.organization_uid = v_org and z.item_code = q.item_code and z.lot_no = q.lot_no join cst.declaration_line il on il.id = z.declaration_line_id join cst.declaration i on i.id = il.declaration_id join goods_services.goods_services g on g.organization_uid = v_org and g.item_code = q.item_code
          cross join lateral (select coalesce(sum(s.filed), 0) as filed, coalesce(sum(s.quantity) filter (where d.status = 'DRAFT'), 0) as drafts from cst.declaration_source s join cst.declaration_line l on l.id = s.declaration_line_id join cst.declaration d on d.id = l.declaration_id where s.rejection_id = q.id and d.id is distinct from v_dec) u
        where q.tenant_id = v_t and ops.fn_may('QUALITY|DUTY|DECLARATIONS', 'SEE') and (q.rejected_qty > u.filed or q.id in (select s.rejection_id from cst.declaration_source s join cst.declaration_line l on l.id = s.declaration_line_id where l.declaration_id = v_dec))), '[]') else '[]' end,
    'custody', coalesce((select jsonb_agg(jsonb_build_object('kind', 'CUSTODY', 'id', y.id, 'import_no', y.declaration_no, 'import_line', y.line_no, 'regime', y.regime, 'item_code', y.item_code, 'uom', y.uom, 'lot_no', y.lot_no, 'original', y.original, 'filed', y.filed, 'left', greatest(0, y.balance - y.filed)) order by y.declaration_no, y.line_no)
        from (select il.id, i.declaration_no, il.line_no, i.regime, il.item_code, z.lot_no, coalesce(g.base_uom, il.uom) as uom, coalesce(z.qty, il.quantity) as original, coalesce(b.balance_qty, case when m.id is not null then il.quantity end) as balance, u.filed
            from cst.declaration i join cst.declaration_line il on il.declaration_id = i.id left join goods_services.lot z on z.organization_uid = v_org and z.declaration_line_id = il.id left join goods_services.goods_services g on z.lot_no is not null and g.organization_uid = v_org and g.item_code = il.item_code
              left join goods_services.custody_balance b on b.organization_uid = z.organization_uid and b.item_code = z.item_code and b.lot_no = z.lot_no left join cst.machine_stay m on m.declaration_line_id = il.id and m.removed_why is null and m.left_on is null
              cross join lateral (select coalesce(sum(s.filed) - coalesce(sum((select sum(r.qty) from cst.fn_returns(v_t) r where r.export_line = l.id and r.import_line = il.id)), 0), 0) as filed from cst.declaration_source s join cst.declaration_line l on l.id = s.declaration_line_id where s.import_line_id = il.id and l.declaration_id is distinct from v_dec) u
            where i.tenant_id = v_t and i.direction = 'IMPORT' and cst.fn_suspended(i.regime) and cst.fn_at_customs(i.status) and il.item_code is not null and ((length(v_find) >= 2 and strpos(lower(concat_ws(' ', i.declaration_no, il.item_code, z.lot_no)), v_find) > 0) or il.id in (select s.import_line_id from cst.declaration_source s join cst.declaration_line l on l.id = s.declaration_line_id where l.declaration_id = v_dec))
            order by i.lodged_at desc nulls last limit 200) y where y.balance > 0), '[]'));
end $$;
select pg_temp.splice('public.fn_cst_declaration_get(uuid)', $a$        'taxes', coalesce($a$, $b$        'sources', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('shipment_line_id', s.shipment_line_id, 'rejection_id', s.rejection_id, 'import_line_id', s.import_line_id, 'qty', trim_scale(s.declared), 'quantity', trim_scale(s.quantity), 'uom', s.uom, 'filed', trim_scale(s.filed), 'origin', s.origin)) order by s.created_at, s.id) from cst.declaration_source s where s.declaration_line_id = l.id), '[]'::jsonb),
        'taxes', coalesce($b$);
select pg_temp.splice('public.fn_cst_declaration_get(uuid)', $a$    'missing', to_jsonb($a$, $b$    'corrections', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'kind', c.kind, 'ref', c.authority_ref, 'on', c.authority_on, 'reason', c.reason, 'asked_by', (select u.full_name from public.users u where u.id = c.asked_by), 'asked_at', c.asked_at, 'mine', c.asked_by = auth.uid(), 'accepted', c.accepted, 'note', c.answer_note, 'answered_by', (select u.full_name from public.users u where u.id = c.answered_by), 'used_at', c.used_at) order by c.asked_at desc) from cst.declaration_correction c where c.declaration_id = d.id), '[]'::jsonb),
    'missing', to_jsonb($b$);

create function public.fn_declaration_correction(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_t uuid := cst.fn_work_tenant('DECLARATIONS', 'PREPARE'); d cst.declaration; c cst.declaration_correction; v_id uuid; v_day date := nullif(p ->> 'on', '')::date;
begin
  perform public.fn_need_module('CST');
  if nullif(p ->> 'id', '') is null then
    select * into d from cst.declaration x where x.id = nullif(p ->> 'declaration_id', '')::uuid and x.tenant_id = v_t for update;
    if d.id is null then raise exception 'Declaration not found'; end if;
    if not cst.fn_at_customs(d.status) then raise exception 'This declaration is not at customs. It can be changed without a correction.'; end if;
    if upper(p ->> 'kind') not in ('CANCEL', 'CHANGE') or p ->> 'kind' is null then raise exception 'Choose what customs decided'; end if;
    if nullif(trim(p ->> 'ref'), '') is null or v_day is null then raise exception 'Enter the number and the day of the decision of customs'; end if;
    if v_day > current_date then raise exception 'The day cannot be in the future'; end if;
    if nullif(trim(p ->> 'reason'), '') is null then raise exception 'Enter the reason'; end if;
    if exists (select 1 from cst.declaration_correction x where x.declaration_id = d.id and (x.accepted is null or (x.accepted and x.used_at is null))) then raise exception 'A correction of this declaration is open already'; end if;
    insert into cst.declaration_correction (tenant_id, declaration_id, kind, authority_ref, authority_on, reason) values (v_t, d.id, upper(p ->> 'kind'), trim(p ->> 'ref'), v_day, trim(p ->> 'reason')) returning id into v_id;
    return v_id;
  end if;
  perform ops.fn_need_work('DECLARATIONS', 'APPROVE');
  select * into c from cst.declaration_correction x where x.id = (p ->> 'id')::uuid and x.tenant_id = v_t for update;
  if c.id is null then raise exception 'Not found'; end if;
  if c.accepted is not null then raise exception 'This was settled already'; end if;
  if c.asked_by = auth.uid() then raise exception 'Another person has to confirm this, not the one who entered it' using errcode = '42501'; end if;
  if (p ->> 'accept')::boolean is null then raise exception 'Choose yes or no'; end if;
  if not (p ->> 'accept')::boolean and nullif(trim(p ->> 'note'), '') is null then raise exception 'Enter the reason'; end if;
  update cst.declaration_correction set accepted = (p ->> 'accept')::boolean, answer_note = nullif(left(trim(p ->> 'note'), 2000), ''), answered_by = auth.uid(), answered_at = now() where id = c.id;
  -- customs cancelled it: that is what it is from now on
  if c.kind = 'CANCEL' and (p ->> 'accept')::boolean then update cst.declaration set status = 'CANCELLED' where id = c.declaration_id; end if;
  return c.id;
end $$;

/** Quantities that do not agree between order, shipment, declaration and return, one row each */
create function public.fn_declaration_differences() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_t uuid := public.current_tenant_id();
begin
  if v_t is null or not public.fn_has_work() or public.fn_my_module_off('CST') then raise exception 'You have no department, function or step in this organization yet' using errcode = '42501'; end if;
  return jsonb_build_object('needed', cst.fn_sources_needed(v_t),
    'before', (select coalesce(jsonb_object_agg(q.result, q.n), '{}') from (select b.result, count(*) as n from cst.declaration_line_before b where b.tenant_id = v_t group by 1) q),
    'rows', coalesce((select jsonb_agg(to_jsonb(y) order by y.sort, y.declaration_no nulls last, y.order_no, y.line_no) from (
      -- at customs before, and nobody has said yet where the goods come from
      select 1 as sort, 'BEFORE_' || b.result as why, d.id as declaration_id, d.declaration_no, d.direction, l.line_no as declaration_line, d.shipment_id, (select h.reference from public.shipments h where h.id = d.shipment_id) as shipment, null::text as order_no, null::integer as line_no, l.item_code, l.uom, l.quantity as declared, null::numeric as on_shipment, null::numeric as difference
        from cst.declaration_line_before b join cst.declaration_line l on l.id = b.declaration_line_id join cst.declaration d on d.id = l.declaration_id and cst.fn_at_customs(d.status) where b.tenant_id = v_t and not exists (select 1 from cst.declaration_source s where s.declaration_line_id = l.id)
      -- more at customs than the shipment has, or than the order allows now
      union all select 2, case when z.filed > f.quantity then 'MORE_THAN_SHIPPED' else 'HELD_AFTER_FILING' end, null, z.numbers, case f.kind when 'PO' then 'IMPORT' else 'EXPORT' end, null, f.shipment_id, h.reference, f.order_no, f.line_no, f.item_code, f.uom, z.filed, f.quantity, case when z.filed > f.quantity then z.filed - f.quantity else least(z.filed, f.more) end
        from (select s.shipment_line_id, sum(s.filed) as filed, string_agg(distinct d.declaration_no, ', ') as numbers from cst.declaration_source s join cst.declaration_line l on l.id = s.declaration_line_id join cst.declaration d on d.id = l.declaration_id where s.tenant_id = v_t and s.shipment_line_id is not null and s.filed > 0 group by 1) z
          cross join lateral ops.fn_lines_free(array[z.shipment_line_id]) f join public.shipments h on h.id = f.shipment_id where z.filed > f.quantity or (f.why is not null and z.filed > f.gone)
      -- left or completed, and not declared in full
      union all select 3, 'NOT_DECLARED', null, null, case f.kind when 'PO' then 'IMPORT' else 'EXPORT' end, null, f.shipment_id, h.reference, f.order_no, f.line_no, f.item_code, f.uom, z.filed, f.quantity, f.quantity - z.filed
        from public.shipments h join ops.shipment_line x on x.shipment_id = h.id cross join lateral ops.fn_lines_free(array[x.id]) f cross join lateral (select coalesce(sum(s.filed), 0) as filed from cst.declaration_source s where s.shipment_line_id = x.id) z
        where h.tenant_id = v_t and h.status = 'COMPLETED' and not h.is_test and z.filed > 0 and z.filed < f.quantity
      -- on its way back, and the declaration names more than left
      union all select 4, 'RETURN_NOT_LEFT', d.id, d.declaration_no, 'EXPORT', l.line_no, null, q.case_no, null, null, l.item_code, s.uom, s.filed, null, s.filed - coalesce((select sum(r.qty) from cst.fn_returns(v_t) r join cst.return_export e on e.release_id = r.release_id where e.rejection_id = q.id and r.export_line = l.id), 0)
        from cst.declaration_source s join cst.quality_rejection q on q.id = s.rejection_id join cst.declaration_line l on l.id = s.declaration_line_id join cst.declaration d on d.id = l.declaration_id
        where s.tenant_id = v_t and s.filed > coalesce((select sum(r.qty) from cst.fn_returns(v_t) r join cst.return_export e on e.release_id = r.release_id where e.rejection_id = q.id and r.export_line = l.id), 0)
      limit 2000) y), '[]'));
end $$;

/** One chain, from whichever end it is asked: order line and version, shipment line, declaration line, lot, refusal, return */
create function public.fn_goods_chain(p jsonb) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_t uuid := public.current_tenant_id(); v_org text := core.tenant_org(v_t); v_ids uuid[];
begin
  if v_t is null or not public.fn_has_work() or public.fn_my_module_off('CST') then raise exception 'You have no department, function or step in this organization yet' using errcode = '42501'; end if;
  select array_agg(distinct s.id) into v_ids from cst.declaration_source s left join ops.shipment_line x on x.id = s.shipment_line_id
    where s.tenant_id = v_t and (s.declaration_line_id = nullif(p ->> 'declaration_line_id', '')::uuid or s.shipment_line_id = nullif(p ->> 'shipment_line_id', '')::uuid or nullif(p ->> 'order_line_id', '')::uuid in (x.po_line_id, x.so_line_id) or s.rejection_id = nullif(p ->> 'rejection_id', '')::uuid);
  return coalesce((select jsonb_agg(jsonb_build_object('order_no', f.order_no, 'order_line', f.line_no, 'version', (select count(*) from ops.order_revision n where n.id <= s.revision_id and f.order_id in (n.po_id, n.so_id)), 'shipment_id', f.shipment_id, 'shipment', (select h.reference from public.shipments h where h.id = f.shipment_id), 'on_shipment', f.quantity,
      'declaration_id', d.id, 'declaration_no', d.declaration_no, 'direction', d.direction, 'regime', d.regime, 'status', d.status, 'declaration_line', l.line_no, 'item_code', l.item_code, 'declared', s.declared, 'declared_uom', l.uom, 'quantity', s.quantity, 'uom', s.uom, 'factor', s.factor, 'factor_basis', s.factor_basis, 'filed', s.filed,
      'case_no', q.case_no, 'permission', q.return_ref, 'lots', (select jsonb_agg(jsonb_build_object('lot_no', z.lot_no, 'qty', z.qty, 'received_on', z.received_on) order by z.lot_no) from goods_services.lot z where z.organization_uid = v_org and (z.declaration_line_id = l.id or z.declaration_line_id = s.import_line_id or (z.item_code = q.item_code and z.lot_no = q.lot_no))),
      'history', (select jsonb_agg(jsonb_build_object('at', e.created_at, 'kind', e.kind, 'before', e.quantity_before, 'after', e.quantity_after, 'by', (select u.full_name from public.users u where u.id = e.created_by)) order by e.id) from cst.declaration_source_event e where e.source_id = s.id)) order by d.created_at, l.line_no)
    from cst.declaration_source s join cst.declaration_line l on l.id = s.declaration_line_id join cst.declaration d on d.id = l.declaration_id left join cst.quality_rejection q on q.id = s.rejection_id left join lateral ops.fn_lines_free(array[s.shipment_line_id]) f on true where s.id = any (v_ids)), '[]');
end $$;

-- goods of several order lines under one code are told apart by their sources now
select pg_temp.splice('ops.fn_sales_lines(uuid[])', $a$case when bool_or(z.same > 1) then null else coalesce(sum((select sum(y.quantity) from cst.declaration_line y join cst.declaration d on d.id = y.declaration_id and d.direction = 'EXPORT' and d.status = 'RELEASED' where d.shipment_id = z.shipment_id and y.item_code = z.item_code and y.uom = z.uom)), 0) end$a$,
  $b$case when bool_or(z.same > 1 and exists (select 1 from cst.declaration_line y join cst.declaration d on d.id = y.declaration_id and d.direction = 'EXPORT' and d.status = 'RELEASED' where d.shipment_id = z.shipment_id and y.item_code = z.item_code and not exists (select 1 from cst.declaration_source k where k.declaration_line_id = y.id))) then null
      else coalesce(sum(coalesce((select sum(k.filed) from cst.declaration_source k join cst.declaration_line y on y.id = k.declaration_line_id join cst.declaration d on d.id = y.declaration_id and d.status = 'RELEASED' where k.shipment_line_id = z.id), 0)
        + coalesce((select sum(y.quantity) from cst.declaration_line y join cst.declaration d on d.id = y.declaration_id and d.direction = 'EXPORT' and d.status = 'RELEASED' where d.shipment_id = z.shipment_id and y.item_code = z.item_code and y.uom = z.uom and not exists (select 1 from cst.declaration_source k where k.declaration_line_id = y.id)), 0)), 0) end$b$);

-- 8. What is at customs today: linked where there is one answer, listed where there is none ---------------------------------------------------------------------------------
insert into cst.declaration_line_before (declaration_line_id, tenant_id, result, item_code, quantity, uom)
  select l.id, l.tenant_id, case when l.item_code is null then 'NO_CODE' when exists (select 1 from cst.return_export r where r.declaration_line_id = l.id) then 'RETURN' when c.n = 0 then 'MISSING' when c.n > 1 then 'AMBIGUOUS' else 'MATCHED' end, l.item_code, l.quantity, l.uom
  from cst.declaration d join cst.declaration_line l on l.declaration_id = d.id
    cross join lateral (select count(*) as n from ops.shipment_line x left join public.purchase_order_lines p on p.id = x.po_line_id left join public.sales_order_lines z on z.id = x.so_line_id
      where x.shipment_id = public.fn_ship_root(d.shipment_id) and (d.direction = 'IMPORT') = (x.po_line_id is not null) and goods_services.norm_code(coalesce(p.item_code, z.item_code)) = goods_services.norm_code(l.item_code)) c
  where cst.fn_at_customs(d.status);
create temp table t_link on commit drop as
  select b.declaration_line_id, b.tenant_id, x.id as shipment_line_id, b.quantity as declared, x.uom, x.quantity as room, f.factor, f.basis, (select r.id from ops.fn_order_last(coalesce(p.order_id, z.order_id)) r) as revision_id
  from cst.declaration_line_before b join cst.declaration_line l on l.id = b.declaration_line_id join cst.declaration d on d.id = l.declaration_id join ops.shipment_line x on x.shipment_id = public.fn_ship_root(d.shipment_id) and (d.direction = 'IMPORT') = (x.po_line_id is not null)
    left join public.purchase_order_lines p on p.id = x.po_line_id left join public.sales_order_lines z on z.id = x.so_line_id left join lateral cst.fn_factor(core.tenant_org(b.tenant_id), goods_services.norm_code(l.item_code), l.uom, x.uom) f on true
  where b.result = 'MATCHED' and goods_services.norm_code(coalesce(p.item_code, z.item_code)) = goods_services.norm_code(l.item_code);
-- together more than the shipment has, or no conversion: listed, not linked
update cst.declaration_line_before b set result = 'TOO_MUCH' where b.result = 'MATCHED' and b.declaration_line_id in
  (select k.declaration_line_id from t_link k where k.factor is null or k.declared is null or k.shipment_line_id in (select g.shipment_line_id from t_link g group by g.shipment_line_id, g.room having sum(round(g.declared * g.factor, 6)) > g.room));
alter table cst.declaration_source disable trigger trg_90_sources;
insert into cst.declaration_source (tenant_id, declaration_line_id, shipment_line_id, declared, quantity, uom, factor, factor_basis, revision_id, filed, origin, created_by)
  select k.tenant_id, k.declaration_line_id, k.shipment_line_id, k.declared, round(k.declared * k.factor, 6), k.uom, k.factor, k.basis, k.revision_id, round(k.declared * k.factor, 6), 'BACKFILL', null from t_link k join cst.declaration_line_before b on b.declaration_line_id = k.declaration_line_id and b.result = 'MATCHED';
-- goods that went back with the case of their refusal: the case is the source
insert into cst.declaration_source (tenant_id, declaration_line_id, rejection_id, declared, quantity, uom, factor, factor_basis, filed, origin, created_by)
  select l.tenant_id, l.id, q.id, q.qty, q.qty, l.uom, 1, 'SAME', q.qty, 'BACKFILL', null from cst.declaration_line l join cst.declaration d on d.id = l.declaration_id and cst.fn_at_customs(d.status)
    join lateral (select r.rejection_id as id, sum(c.qty) as qty, g.base_uom from cst.return_export r join goods_services.custody_release c on c.release_id = r.release_id join goods_services.goods_services g on g.organization_uid = c.organization_uid and g.item_code = c.item_code
      where r.declaration_line_id = l.id and r.rejection_id is not null and not exists (select 1 from goods_services.custody_release v where v.organization_uid = c.organization_uid and v.reverses_id = c.release_id) group by 1, 3) q on q.base_uom = l.uom
  where l.id in (select b.declaration_line_id from cst.declaration_line_before b where b.result = 'RETURN') and l.quantity = (select sum(c.qty) from cst.return_export r join goods_services.custody_release c on c.release_id = r.release_id where r.declaration_line_id = l.id and r.rejection_id is not null and not exists (select 1 from goods_services.custody_release v where v.organization_uid = c.organization_uid and v.reverses_id = c.release_id));
alter table cst.declaration_source enable trigger trg_90_sources;
insert into cst.declaration_source_event (tenant_id, declaration_id, declaration_line_id, source_id, shipment_line_id, rejection_id, kind, quantity_before, quantity_after, uom, revision_id, declaration, created_by)
  select s.tenant_id, d.id, l.id, s.id, s.shipment_line_id, s.rejection_id, 'BACKFILL', 0, s.filed, s.uom, s.revision_id, jsonb_build_object('declaration_no', d.declaration_no, 'direction', d.direction, 'status', d.status, 'line_no', l.line_no, 'quantity', l.quantity, 'uom', l.uom), null
  from cst.declaration_source s join cst.declaration_line l on l.id = s.declaration_line_id join cst.declaration d on d.id = l.declaration_id;

-- 9. Who may call what
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'cst' and p.proname in ('fn_line_sourced', 'fn_source_note', 'fn_return_source', 'trg_line_sourced', 'trg_filed_stays', 'trg_source_holds', 'fn_correction_open') loop execute format('revoke all on function %s from public, anon, authenticated', f); end loop;
end $$;
revoke all on function cst.fn_sources_put(uuid, jsonb), cst.fn_request_seen(text, jsonb), cst.fn_request_keep(text, jsonb, uuid), public.fn_declaration_choices(jsonb), public.fn_declaration_correction(jsonb), public.fn_declaration_differences(), public.fn_goods_chain(jsonb) from public, anon;
grant execute on function cst.fn_sources_put(uuid, jsonb), cst.fn_request_seen(text, jsonb), cst.fn_request_keep(text, jsonb, uuid), public.fn_declaration_choices(jsonb), public.fn_declaration_correction(jsonb), public.fn_declaration_differences(), public.fn_goods_chain(jsonb) to authenticated;
select public.fn_app_change_note('Customs', 'Every line of an import or export declaration says where its goods come from: the lines of the shipment and their approved orders, a refused lot that may go back, or goods in customs custody. The page shows the quantity on the shipment, held, declared already and left. No more than that can be filed, over all declarations together. A filed quantity becomes free only with a correction that customs accepted and a second person confirmed. CUSTOMS, tab DIFFERENCES, lists what does not agree.');
