-- Release 36, part 1 (V7.1, section 28; docs/adr/0020). An approval counts when it comes from the system of the order itself, or when a second person
-- has checked it there. Every version of an approved order is kept as it came: who approved it, when, under which number, and all its terms. They change
-- only with the next approved version.
create function pg_temp.splice(f regprocedure, was text, becomes text) returns void language plpgsql as $$
declare d text := replace(pg_get_functiondef(f), chr(13), '');
begin
  if (length(d) - length(replace(d, was, ''))) <> length(was) then raise exception '% is not as expected: %', f, was; end if;
  execute replace(d, was, becomes);
end $$;
create function pg_temp.lock_up(t regclass, about text, notice text) returns void language plpgsql as $$
begin
  execute format('comment on table %s is %L', t, about);
  execute format('alter table %s enable row level security', t);
  execute format('revoke all on %s from public, anon, authenticated', t);
  execute format('grant select on %s to authenticated', t);
  execute format('create policy tenant_read on %s for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), ''{}''::uuid[])))', t);
  if notice is not null then execute format('create trigger trg_10_append_only before update or delete on %s for each row execute function goods_services.guard_append_only()', t); end if;
  perform audit.fn_attach(t, '{}');
end $$;

-- 1. Where orders come from ----------------------------------------------------------------------------------------------------------------------------
create table ops.order_source (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  name text not null check (length(trim(name)) between 1 and 100),
  kinds text[] not null check (kinds <@ '{PO,SO}'::text[] and cardinality(kinds) > 0),
  key_hash text not null unique,
  key_end text not null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  closed_by uuid references public.users (id) on delete set null,
  closed_at timestamptz
);
create index ix_order_source_tenant on ops.order_source (tenant_id);
create index ix_order_source_created_by on ops.order_source (created_by);
create index ix_order_source_closed_by on ops.order_source (closed_by);
select pg_temp.lock_up('ops.order_source', '[Systems that send orders|Orders|name|name,kinds,key_end] The ERP and other systems of an organization that send approved orders. Only a hash of the key is kept.', null);
-- the hash is nobody's business in the app
revoke select on ops.order_source from authenticated;

create table ops.order_revision (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references core.organizations (organization_id),
  po_id uuid references public.purchase_orders (id) on delete cascade,
  so_id uuid references public.sales_orders (id) on delete cascade,
  origin text not null check (origin in ('ERP', 'RECORDED', 'DEMO')),
  status text not null check (status in ('APPROVED', 'WITHDRAWN', 'CLOSED', 'CANCELLED')),
  revision bigint check (revision >= 0),
  source_id uuid references ops.order_source (id),
  source_name text,
  source_order_id text,
  message_id text,
  approved_at timestamptz,
  approved_on date,
  approved_by text,
  approval_ref text,
  terms jsonb not null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check (num_nonnulls(po_id, so_id) = 1),
  check (origin <> 'ERP' or num_nonnulls(source_id, revision, source_order_id, message_id) = 4),
  check (status <> 'APPROVED' or approved_on is not null and coalesce(approved_by, approval_ref) is not null)
);
create index ix_order_revision_po on ops.order_revision (po_id, id desc);
create index ix_order_revision_so on ops.order_revision (so_id, id desc);
create index ix_order_revision_tenant on ops.order_revision (tenant_id);
create index ix_order_revision_source on ops.order_revision (source_id, source_order_id);
create index ix_order_revision_created_by on ops.order_revision (created_by);
select pg_temp.lock_up('ops.order_revision', '[Versions of approved orders|Orders|revision|origin,status,approved_on,approved_by,approval_ref] Every approved version of an order with all its terms, as it came from the ERP or was recorded here. Only added to.', 'append');

create table ops.order_check (
  revision_id bigint primary key references ops.order_revision (id) on delete cascade,
  tenant_id uuid not null references core.organizations (organization_id),
  result text not null check (result in ('CONFIRMED', 'REFUSED')),
  evidence text not null check (length(trim(evidence)) between 1 and 1000),
  checked_by uuid not null default auth.uid(),
  checked_at timestamptz not null default now()
);
create index ix_order_check_tenant on ops.order_check (tenant_id);
select pg_temp.lock_up('ops.order_check', '[Checks of recorded approvals|Orders|result|result,evidence,checked_at] A second person compared a recorded approval with the system it was given in. Only added to.', 'append');

create table ops.order_message (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references core.organizations (organization_id),
  source_id uuid not null references ops.order_source (id),
  message_id text not null,
  body_hash text not null,
  kind text,
  order_no text,
  revision text,
  result text not null check (result in ('ACCEPTED', 'SAME', 'REFUSED')),
  reason text,
  said text,
  answer jsonb not null,
  tries integer not null default 1,
  received_at timestamptz not null default now(),
  unique (source_id, message_id)
);
create index ix_order_message_tenant on ops.order_message (tenant_id, id desc);
select pg_temp.lock_up('ops.order_message', '[Messages with orders|Orders|message_id|order_no,revision,result,said] What the ERP sent and what became of it: taken in, already here, or refused with the reason.', null);

-- from this day on goods are declared to customs only under an approved order; what lies before it is history
create table ops.order_control (
  tenant_id uuid primary key references core.organizations (organization_id),
  from_day date not null
);
select pg_temp.lock_up('ops.order_control', '[First day of the order control|Orders|from_day|from_day] From this day an organization declares goods to customs only under an approved order. Empty: from the day the organization joined.', null);
insert into ops.order_control (tenant_id, from_day) select l.tenant_id, current_date from core.org_tenant_link l join core.organizations o on o.organization_id = l.tenant_id where o.created_at < current_date group by 1;
create function ops.fn_order_control_from(p_tenant uuid) returns date language sql stable set search_path = '' as $$
  select coalesce((select c.from_day from ops.order_control c where c.tenant_id = p_tenant), (select o.created_at::date from core.organizations o where o.organization_id = p_tenant), current_date) $$;

-- 2. A line can be cut, held, closed or cancelled upstream ---------------------------------------------------------------------------------------------
do $$ declare t text; begin
  foreach t in array array['purchase_order_lines', 'sales_order_lines'] loop
    execute format('alter table public.%1$I add column cancelled_qty numeric(18,4) not null default 0 constraint %2$I check (cancelled_qty >= 0 and cancelled_qty <= qty),
      add column line_state text not null default ''OPEN'' constraint %3$I check (line_state in (''OPEN'', ''HELD'', ''CLOSED'', ''CANCELLED'')), add column source_line_id text', t, t || '_cancelled_qty_check', t || '_line_state_check');
    execute format('comment on column public.%I.cancelled_qty is ''Quantity of the line that was cancelled in the ERP''', t);
    execute format('comment on column public.%I.line_state is ''State of the line in the ERP: OPEN, HELD, CLOSED or CANCELLED. Only an open line takes new quantities.''', t);
    execute format('comment on column public.%I.source_line_id is ''Id of the line in the ERP it came from''', t);
  end loop;
end $$;

-- 3. The versions of an order --------------------------------------------------------------------------------------------------------------------------
-- the terms that were approved: with whom, in which currency and on which terms, and each line
create function ops.fn_order_terms(p_kind text, p_order uuid) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('party', o.stakeholder_id, 'currency', o.currency, 'incoterm', o.incoterm, 'lines', coalesce((
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('line_no', l.line_no, 'item_code', upper(btrim(l.item_code)), 'uom', l.uom, 'qty', trim_scale(l.qty), 'unit_price', trim_scale(l.unit_price), 'cancelled_qty', nullif(trim_scale(l.cancelled_qty), 0), 'state', nullif(l.line_state, 'OPEN'), 'source_line_id', l.source_line_id)) order by l.line_no)
        from (select x.order_id, x.line_no, x.item_code, x.uom, x.qty, x.unit_price, x.cancelled_qty, x.line_state, x.source_line_id from public.purchase_order_lines x where p_kind = 'PO' and x.order_id = p_order
          union all select x.order_id, x.line_no, x.item_code, x.uom, x.qty, x.unit_price, x.cancelled_qty, x.line_state, x.source_line_id from public.sales_order_lines x where p_kind = 'SO' and x.order_id = p_order) l), '[]'))
  from (select x.id, x.stakeholder_id, x.currency, x.incoterm from public.purchase_orders x where p_kind = 'PO' and x.id = p_order union all select x.id, x.stakeholder_id, x.currency, x.incoterm from public.sales_orders x where p_kind = 'SO' and x.id = p_order) o
$$;
create function ops.fn_order_last(p_order uuid) returns ops.order_revision language sql stable set search_path = '' as $$
  select r from ops.order_revision r where r.id = greatest((select max(x.id) from ops.order_revision x where x.po_id = p_order), (select max(x.id) from ops.order_revision x where x.so_id = p_order)) $$;
-- NONE: no approval. WAITING: recorded, nobody has checked it. TRUSTED: goods may go
create function ops.fn_order_trust(p_order uuid) returns text language sql stable set search_path = '' as $$
  select coalesce((select case when r.status <> 'APPROVED' then r.status when r.origin in ('ERP', 'DEMO') then 'TRUSTED' else coalesce((select case c.result when 'CONFIRMED' then 'TRUSTED' else 'REFUSED' end from ops.order_check c where c.revision_id = r.id), 'WAITING') end
    from ops.fn_order_last(p_order) r where r.id is not null), 'NONE') $$;
-- one more version, from what the order says now
create function ops.fn_order_revise(p_kind text, p_order uuid, p_origin text, p_status text, more jsonb default '{}') returns bigint language plpgsql set search_path = '' as $$
declare v_id bigint;
begin
  insert into ops.order_revision (tenant_id, po_id, so_id, origin, status, revision, source_id, source_name, source_order_id, message_id, approved_at, approved_on, approved_by, approval_ref, terms)
    select o.tenant_id, case p_kind when 'PO' then o.id end, case p_kind when 'SO' then o.id end, p_origin, p_status, (more ->> 'revision')::bigint, (more ->> 'source_id')::uuid, more ->> 'source_name', more ->> 'source_order_id', more ->> 'message_id', (more ->> 'approved_at')::timestamptz,
      o.approved_on, o.approved_by, o.approval_ref, ops.fn_order_terms(p_kind, o.id)
    from (select x.id, x.tenant_id, x.approved_on, x.approved_by, x.approval_ref from public.purchase_orders x where p_kind = 'PO' and x.id = p_order union all select x.id, x.tenant_id, x.approved_on, x.approved_by, x.approval_ref from public.sales_orders x where p_kind = 'SO' and x.id = p_order) o returning id into v_id;
  return v_id;
end $$;

-- what a person changed in an order: a new approval makes a new version, and without one the approved terms stay
create function ops.fn_order_saved(p_kind text, p_order uuid, p_was jsonb) returns void language plpgsql set search_path = '' as $$
declare r ops.order_revision := ops.fn_order_last(p_order); v_trust text := ops.fn_order_trust(p_order); v_now jsonb := ops.fn_order_state(p_kind, p_order); v_terms boolean := v_now -> 'terms' is distinct from p_was -> 'terms'; v_approval boolean := v_now -> 'approval' is distinct from p_was -> 'approval';
begin
  if not v_terms and not v_approval and (r.id is not null or v_now ->> 'approved_on' is null) then return; end if;
  if r.origin = 'ERP' then raise exception 'Order % comes from %. Its terms and its approval change there.', v_now ->> 'order_no', r.source_name; end if;
  if v_now ->> 'approved_on' is null then
    if r.id is not null and r.status <> 'WITHDRAWN' then perform ops.fn_order_revise(p_kind, p_order, 'RECORDED', 'WITHDRAWN'); end if;
    return;
  end if;
  if v_terms and not v_approval and v_trust = 'TRUSTED' then
    raise exception 'The terms of order % are approved. Enter the new approval with them: its day, who gave it or its number.', v_now ->> 'order_no'; end if;
  perform ops.fn_order_revise(p_kind, p_order, 'RECORDED', 'APPROVED');
end $$;
create function ops.fn_order_state(p_kind text, p_order uuid) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('order_no', o.order_no, 'approved_on', o.approved_on, 'approval', jsonb_build_array(o.approved_on, o.approved_by, o.approval_ref), 'terms', ops.fn_order_terms(p_kind, o.id))
  from (select x.id, x.order_no, x.approved_on, x.approved_by, x.approval_ref from public.purchase_orders x where p_kind = 'PO' and x.id = p_order union all select x.id, x.order_no, x.approved_on, x.approved_by, x.approval_ref from public.sales_orders x where p_kind = 'SO' and x.id = p_order) o
$$;

select pg_temp.splice('public.fn_save_orders(text, jsonb, uuid)', $a$  v_extra jsonb; v_old jsonb; v_lx jsonb; v_entry text; v_src boolean; v_twice text;$a$, $b$  v_extra jsonb; v_old jsonb; v_lx jsonb; v_entry text; v_src boolean; v_twice text; v_was jsonb;$b$);
select pg_temp.splice('public.fn_save_orders(text, jsonb, uuid)', $a$    v_old := '{}'::jsonb;
$a$, $b$    v_old := '{}'::jsonb; v_was := ops.fn_order_state(p_kind, v_id);
    -- an approved version may make a line smaller than what is on its way: that is held and shown, not refused
    perform set_config('ops.new_version', case when o ? 'approved_on' and nullif(trim(o ->> 'approved_on'), '') is not null
      and jsonb_build_array((o ->> 'approved_on'), nullif(trim(o ->> 'approved_by'), ''), nullif(trim(o ->> 'approval_ref'), '')) is distinct from v_was -> 'approval' then coalesce(v_id::text, '') else '' end, true);
$b$);
select pg_temp.splice('public.fn_save_orders(text, jsonb, uuid)', $a$      if p_kind = 'PO' then perform ops.fn_order_lines_leave(v_id, o -> 'lines'); end if;$a$, $b$      perform ops.fn_order_lines_leave(v_id, o -> 'lines');$b$);
select pg_temp.splice('public.fn_save_orders(text, jsonb, uuid)', $a$    v_out := v_out || jsonb_build_object('id', v_id, 'order_no', v_no);$a$,
  $b$    perform ops.fn_order_saved(p_kind, v_id, v_was);
    perform set_config('ops.new_version', '', true);
    v_out := v_out || jsonb_build_object('id', v_id, 'order_no', v_no);$b$);

-- a purchase order line and a sales order line have the same limits now
create or replace function ops.trg_order_line_in_use() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_on numeric;
begin
  select greatest(coalesce((select sum(x.quantity) from ops.shipment_line x join public.shipments h on h.id = x.shipment_id and h.status <> 'CANCELLED' where new.id in (x.po_line_id, x.so_line_id)), 0),
    coalesce((select sum(c.qty) from ops.order_confirmation c where c.po_line_id = new.id and c.withdrawn_at is null), 0)) into v_on;
  if v_on = 0 then return new; end if;
  if new.qty < v_on and coalesce(current_setting('ops.new_version', true), '') <> new.order_id::text then raise exception 'Line %: % are on shipments or confirmed by the supplier already', new.line_no, trim_scale(v_on); end if;
  if (upper(btrim(new.item_code)), new.uom) is distinct from (upper(btrim(old.item_code)), old.uom) then raise exception 'Line % is on a shipment or confirmed by the supplier: its code and unit stay', new.line_no; end if;
  return new;
end $$;
create trigger trg_90_in_use before update of qty, item_code, uom on public.sales_order_lines for each row when (old.qty is distinct from new.qty or old.item_code is distinct from new.item_code or old.uom is distinct from new.uom) execute function ops.trg_order_line_in_use();
create or replace function ops.fn_order_lines_leave(p_order uuid, p_lines jsonb) returns void language plpgsql set search_path = '' as $$
declare v_line integer; v_gone uuid[];
begin
  perform 1 from public.purchase_order_lines l where l.order_id = p_order order by l.id for update;
  perform 1 from public.sales_order_lines l where l.order_id = p_order order by l.id for update;
  select min(l.line_no) filter (where exists (select 1 from ops.shipment_line x join public.shipments h on h.id = x.shipment_id and h.status <> 'CANCELLED' where l.id in (x.po_line_id, x.so_line_id)) or exists (select 1 from ops.order_confirmation c where c.po_line_id = l.id and c.withdrawn_at is null)), array_agg(l.id)
    into v_line, v_gone from (select a.id, a.line_no from public.purchase_order_lines a where a.order_id = p_order union all select a.id, a.line_no from public.sales_order_lines a where a.order_id = p_order) l
    where not exists (select 1 from jsonb_array_elements(p_lines) e where e ->> 'line_no' = l.line_no::text);
  if v_line is not null then raise exception 'Line % is on a shipment or confirmed by the supplier. Take it off there first.', v_line; end if;
  -- what a cancelled shipment still names goes with the line
  if jsonb_array_length(p_lines) > 0 then delete from ops.shipment_line x where x.po_line_id = any (v_gone) or x.so_line_id = any (v_gone); end if;
end $$;

-- cancelled here, or opened again: a version of its own
select pg_temp.splice('public.fn_set_order_cancelled(text, uuid, boolean)', 'v_company uuid;', 'v_company uuid; r ops.order_revision;');
select pg_temp.splice('public.fn_set_order_cancelled(text, uuid, boolean)', $a$  if p_kind = 'PO' and p_cancel then perform ops.fn_order_lines_leave(p_id, '[]'); end if;$a$,
  $b$  select * into r from ops.fn_order_last(p_id);
  if r.origin = 'ERP' then raise exception 'This order comes from %. It is cancelled and opened again there.', r.source_name; end if;
  if p_cancel then perform ops.fn_order_lines_leave(p_id, '[]'); end if;$b$);
select pg_temp.splice('public.fn_set_order_cancelled(text, uuid, boolean)', $a$ using p_id, case when p_cancel then 'cancelled' else 'open' end;$a$,
  $b$ using p_id, case when p_cancel then 'cancelled' else 'open' end;
  -- opened again, its approval has to be looked at again
  if r.id is not null and p_cancel <> (r.status = 'CANCELLED') then perform ops.fn_order_revise(p_kind, p_id, 'RECORDED', case when p_cancel then 'CANCELLED' when (ops.fn_order_state(p_kind, p_id) ->> 'approved_on') is null then 'WITHDRAWN' else 'APPROVED' end); end if;$b$);

-- 4. The second person ---------------------------------------------------------------------------------------------------------------------------------
create function public.fn_order_check(p_revision bigint, p_ok boolean, p_evidence text) returns void language plpgsql security definer set search_path = '' as $$
declare v_t uuid := public.current_tenant_id(); r ops.order_revision;
begin
  if not public.fn_is_manager() then raise exception 'Only a manager, or a person who stands in for one, checks an approval' using errcode = '42501'; end if;
  select * into r from ops.order_revision x where x.id = p_revision and x.tenant_id = v_t for update;
  if r.id is null then raise exception 'Order not found'; end if;
  if r.id <> (ops.fn_order_last(coalesce(r.po_id, r.so_id))).id then raise exception 'There is a newer version of this order. Open it again.'; end if;
  if ops.fn_order_trust(coalesce(r.po_id, r.so_id)) <> 'WAITING' then raise exception 'This approval does not wait for a check any more'; end if;
  -- also where one person may otherwise do both: the check is what makes a typed approval count
  if r.created_by = auth.uid() and coalesce(p_ok, false) then raise exception 'Another person than the one who recorded the approval has to check it' using errcode = '42501'; end if;
  if p_ok is null then raise exception 'Choose approve or refuse'; end if;
  if nullif(trim(p_evidence), '') is null then raise exception 'Enter what you compared: the paper or the screen of the system the order comes from'; end if;
  insert into ops.order_check (revision_id, tenant_id, result, evidence) values (r.id, v_t, case when p_ok then 'CONFIRMED' else 'REFUSED' end, left(trim(p_evidence), 1000));
end $$;
revoke all on function public.fn_order_check(bigint, boolean, text) from public, anon;
grant execute on function public.fn_order_check(bigint, boolean, text) to authenticated;
select pg_temp.splice('ops.fn_waiting(uuid)', $a$  ) v cross join lateral$a$, $b$    union all select 'ORDERS', 'ORDER', r.id::text, concat_ws(' · ', coalesce(p.order_no, s.order_no), g.legal_name_en, r.approved_on, r.approved_by, r.approval_ref), (select sum((l ->> 'qty')::numeric * (l ->> 'unit_price')::numeric) from jsonb_array_elements(r.terms -> 'lines') l), r.terms ->> 'currency', r.created_by, r.created_at, '/orders/approved', 'CONFIRM', 'REFUSE'
      from ops.order_revision r left join public.purchase_orders p on p.id = r.po_id left join public.sales_orders s on s.id = r.so_id left join core.organizations g on g.organization_id = coalesce(p.stakeholder_id, s.stakeholder_id)
      where r.tenant_id = p_tenant and r.status = 'APPROVED' and r.origin = 'RECORDED' and coalesce(p.status, s.status) <> 'cancelled' and not exists (select 1 from ops.order_check c where c.revision_id = r.id) and not exists (select 1 from ops.order_revision n where n.id > r.id and (n.po_id = r.po_id or n.so_id = r.so_id))
  ) v cross join lateral$b$);
select pg_temp.splice('ops.fn_waiting(uuid)', $a$  where public.fn_module_on(p_tenant, 'CST') and case v.module$a$, $b$  where v.module = 'ORDERS' or public.fn_module_on(p_tenant, 'CST') and case v.module$b$);
select pg_temp.splice('public.fn_approval_decide(jsonb)', $a$    when 'CLAIM' then$a$, $b$    when 'ORDER' then perform public.fn_order_check(w.item::bigint, v_yes, v_note);
    when 'CLAIM' then$b$);

-- 5. An order from the ERP -----------------------------------------------------------------------------------------------------------------------------
create function public.fn_order_source_save(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_t uuid := public.current_tenant_id(); v_key text; v_id uuid;
begin
  if v_t is null or not public.fn_is_manager() then raise exception 'Only a manager connects a system' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('order source ' || v_t, 0));
  if p ? 'close' then
    update ops.order_source x set closed_at = now(), closed_by = auth.uid() where x.id = (p ->> 'close')::uuid and x.tenant_id = v_t and x.closed_at is null returning x.id into v_id;
    if v_id is null then raise exception 'This connection does not exist, or is closed already'; end if;
    return jsonb_build_object('id', v_id);
  end if;
  if nullif(trim(p ->> 'name'), '') is null then raise exception 'Enter the name of the system'; end if;
  if not coalesce(array(select jsonb_array_elements_text(p -> 'kinds')) <@ '{PO,SO}'::text[], false) or jsonb_array_length(p -> 'kinds') = 0 then raise exception 'Choose purchase orders, sales orders or both'; end if;
  if (select count(*) from ops.order_source x where x.tenant_id = v_t and x.closed_at is null) >= 10 then raise exception 'Up to 10 connections'; end if;
  if exists (select 1 from ops.order_source x where x.tenant_id = v_t and x.closed_at is null and upper(x.name) = upper(left(trim(p ->> 'name'), 100))) then raise exception 'A connection with this name is open already'; end if;
  v_key := 'ord_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into ops.order_source (tenant_id, name, kinds, key_hash, key_end) values (v_t, left(trim(p ->> 'name'), 100), array(select distinct jsonb_array_elements_text(p -> 'kinds')), encode(sha256(convert_to(v_key, 'UTF8')), 'hex'), right(v_key, 4)) returning id into v_id;
  -- told once: nobody can read it again
  return jsonb_build_object('id', v_id, 'key', v_key);
end $$;
revoke all on function public.fn_order_source_save(jsonb) from public, anon;
grant execute on function public.fn_order_source_save(jsonb) to authenticated;

create function ops.fn_order_text(p jsonb, k text, what text, most int default 200) returns text language plpgsql immutable set search_path = '' as $$
declare v text := nullif(trim(p ->> k), '');
begin
  if v is null then raise exception 'FORMAT: % (%) is missing', what, k using errcode = 'BKMSG'; end if;
  if length(v) > most then raise exception 'FORMAT: % (%) is longer than % characters', what, k, most using errcode = 'BKMSG'; end if;
  return v;
end $$;
create function ops.fn_order_party(p_tenant uuid, p jsonb) returns uuid language plpgsql stable set search_path = '' as $$
declare v_id uuid; v_org text := core.tenant_org(p_tenant); v_code text := nullif(trim(p ->> 'party_code'), ''); v_tax text := regexp_replace(coalesce(p ->> 'party_tax_id', ''), '[^0-9A-Za-z]', '', 'g');
begin
  if v_code is not null then select o.organization_id into v_id from core.partner_code_link l join core.organizations o on o.org_uid = l.partner_uid where l.organization_uid = v_org and l.internal_code = v_code; end if;
  if v_id is null and v_tax <> '' then select o.organization_id into v_id from core.organizations o join public.tenant_stakeholders s on s.stakeholder_id = o.organization_id and s.tenant_id = p_tenant where regexp_replace(o.tax_id, '[^0-9A-Za-z]', '', 'g') = v_tax order by o.created_at limit 1; end if;
  if v_id is null or not exists (select 1 from public.tenant_stakeholders s where s.tenant_id = p_tenant and s.stakeholder_id = v_id) then raise exception 'PARTY: this supplier or customer is not among the external organizations of Master Data' using errcode = 'BKMSG'; end if;
  return v_id;
end $$;

-- the header and the lines, exactly as they were sent. A line that is on its way and is not sent any more counts as cancelled
create function ops.fn_order_write(p_kind text, p_id uuid, p_tenant uuid, p_party uuid, p jsonb) returns uuid language plpgsql set search_path = '' as $$
declare v_ht text := case p_kind when 'PO' then 'purchase_orders' else 'sales_orders' end; v_lt text := case p_kind when 'PO' then 'purchase_order_lines' else 'sales_order_lines' end; v_id uuid := p_id; l jsonb; v_at timestamptz := (p ->> 'approved_at')::timestamptz; v_no integer; v_lines integer[] := '{}'; v_n integer;
begin
  if v_id is null then
    execute format('insert into public.%I (tenant_id, stakeholder_id, order_no, order_date, incoterm, currency, entry_source) values ($1, $2, $3, $4, $5, $6, ''SOURCE'') returning id', v_ht)
      into v_id using p_tenant, p_party, trim(p ->> 'order_no'), (p ->> 'order_date')::date, nullif(upper(trim(p ->> 'incoterm')), ''), nullif(upper(trim(p ->> 'currency')), '');
  end if;
  execute format('update public.%I set stakeholder_id = $2, order_no = $3, order_date = $4, incoterm = $5, currency = $6, entry_source = ''SOURCE'', status = ''open'', approved_on = $7, approved_by = $8, approval_ref = $9 where id = $1', v_ht)
    using v_id, p_party, trim(p ->> 'order_no'), (p ->> 'order_date')::date, nullif(upper(trim(p ->> 'incoterm')), ''), nullif(upper(trim(p ->> 'currency')), ''), (v_at at time zone 'Africa/Cairo')::date, trim(p ->> 'approved_by'), trim(p ->> 'approval_ref');
  perform set_config('ops.new_version', v_id::text, true);
  for l in select * from jsonb_array_elements(p -> 'lines') loop
    v_no := (l ->> 'line_no')::integer;
    if v_no = any (v_lines) then raise exception 'FORMAT: line % is there twice', v_no using errcode = 'BKMSG'; end if;
    v_lines := v_lines || v_no;
    if coalesce(upper(l ->> 'status'), 'OPEN') not in ('OPEN', 'HELD', 'CLOSED', 'CANCELLED') then raise exception 'FORMAT: line %: status is open, held, closed or cancelled', v_no using errcode = 'BKMSG'; end if;
    execute format('insert into public.%I (order_id, tenant_id, line_no, item_code, description_en, uom, qty, unit_price, hs_code, line_key, source_line_id, cancelled_qty, line_state) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, '''', $10, $11, $12)
        on conflict (order_id, line_no) do update set item_code = excluded.item_code, description_en = excluded.description_en, uom = excluded.uom, qty = excluded.qty, unit_price = excluded.unit_price, hs_code = coalesce(excluded.hs_code, %1$I.hs_code), source_line_id = excluded.source_line_id, cancelled_qty = excluded.cancelled_qty, line_state = excluded.line_state', v_lt)
      using v_id, p_tenant, v_no, ops.fn_order_text(l, 'item_code', 'the code of the goods', 100), coalesce(nullif(trim(l ->> 'description'), ''), trim(l ->> 'item_code')), upper(ops.fn_order_text(l, 'uom', 'the unit', 20)), (ops.fn_order_text(l, 'qty', 'the quantity'))::numeric, (ops.fn_order_text(l, 'unit_price', 'the price'))::numeric,
        nullif(trim(l ->> 'hs_code'), ''), ops.fn_order_text(l, 'source_line_id', 'the id of the line'), coalesce((l ->> 'cancelled_qty')::numeric, 0), coalesce(upper(l ->> 'status'), 'OPEN');
  end loop;
  for v_no in execute format('select l.line_no from public.%I l where l.order_id = $1 and l.line_no <> all ($2)', v_lt) using v_id, v_lines loop
    execute format('update public.%I l set line_state = ''CANCELLED'' where l.order_id = $1 and l.line_no = $2 and (exists (select 1 from ops.shipment_line x where x.po_line_id = l.id or x.so_line_id = l.id) or exists (select 1 from ops.order_confirmation c where c.po_line_id = l.id))', v_lt) using v_id, v_no;
    get diagnostics v_n = row_count;
    if v_n = 0 then execute format('delete from public.%I l where l.order_id = $1 and l.line_no = $2', v_lt) using v_id, v_no; end if;
  end loop;
  perform set_config('ops.new_version', '', true);
  return v_id;
end $$;

create function ops.fn_order_take(s ops.order_source, p jsonb) returns jsonb language plpgsql set search_path = '' as $$
declare v_kind text := upper(ops.fn_order_text(p, 'kind', 'PO or SO')); v_no text := ops.fn_order_text(p, 'order_no', 'the number of the order', 100); v_src text := ops.fn_order_text(p, 'source_order_id', 'the id of the order'); v_status text := lower(ops.fn_order_text(p, 'status', 'the status'));
  v_rev bigint; v_id uuid; r ops.order_revision; v_party uuid; v_more jsonb; v_at timestamptz;
begin
  if v_kind <> all (s.kinds) then raise exception 'KIND: this connection does not send % orders', v_kind using errcode = 'BKMSG'; end if;
  if regexp_replace(ops.fn_order_text(p, 'organization_tax_id', 'the tax number of the organization'), '[^0-9A-Za-z]', '', 'g') is distinct from (select regexp_replace(o.tax_id, '[^0-9A-Za-z]', '', 'g') from core.organizations o where o.organization_id = s.tenant_id) then
    raise exception 'ORGANIZATION: this order belongs to another organization' using errcode = 'BKMSG'; end if;
  if v_status not in ('approved', 'withdrawn', 'closed', 'cancelled') then raise exception 'STATUS: only approved orders are taken in, this one is %', v_status using errcode = 'BKMSG'; end if;
  if ops.fn_order_text(p, 'revision', 'the number of the version') !~ '^[0-9]{1,18}$' then raise exception 'FORMAT: revision is a whole number' using errcode = 'BKMSG'; end if;
  v_rev := (p ->> 'revision')::bigint;
  select coalesce(x.po_id, x.so_id) into v_id from ops.order_revision x where x.source_id = s.id and x.source_order_id = v_src and (x.po_id is not null) = (v_kind = 'PO') order by x.id desc limit 1;
  if v_id is null and v_status = 'approved' then
    v_party := ops.fn_order_party(s.tenant_id, p);
    select o.id into v_id from (select x.id, x.tenant_id, x.stakeholder_id, x.order_no from public.purchase_orders x where v_kind = 'PO' union all select x.id, x.tenant_id, x.stakeholder_id, x.order_no from public.sales_orders x where v_kind = 'SO') o
      where o.tenant_id = s.tenant_id and o.stakeholder_id = v_party and upper(btrim(o.order_no)) = upper(v_no);
  end if;
  if v_id is null and v_status <> 'approved' then raise exception 'UNKNOWN: this order was never taken in' using errcode = 'BKMSG'; end if;
  -- nobody puts goods of it on a shipment while its version changes
  if v_kind = 'PO' then perform 1 from public.purchase_orders x where x.id = v_id for update; else perform 1 from public.sales_orders x where x.id = v_id for update; end if;
  select * into r from ops.order_revision x where v_id in (x.po_id, x.so_id) and x.origin = 'ERP' order by x.id desc limit 1;
  if r.source_id <> s.id then raise exception 'SOURCE: this order comes from %', r.source_name using errcode = 'BKMSG'; end if;
  if v_rev < r.revision or v_rev = r.revision and (r.status <> 'APPROVED' or v_status = 'approved') then raise exception 'STALE: version % of this order is here already', r.revision using errcode = 'BKMSG'; end if;
  v_more := jsonb_build_object('revision', v_rev, 'source_id', s.id, 'source_name', s.name, 'source_order_id', v_src, 'message_id', p ->> 'message_id');
  if v_status = 'approved' then
    v_party := coalesce(v_party, ops.fn_order_party(s.tenant_id, p));
    v_at := (ops.fn_order_text(p, 'approved_at', 'the time of the approval'))::timestamptz;
    if v_at > now() + interval '5 minutes' then raise exception 'FORMAT: approved_at lies in the future' using errcode = 'BKMSG'; end if;
    perform ops.fn_order_text(p, 'approved_by', 'who approved it'), ops.fn_order_text(p, 'approval_ref', 'the number of the approval'), ops.fn_order_text(p, 'order_date', 'the day of the order');
    if coalesce(jsonb_typeof(p -> 'lines'), '') <> 'array' or jsonb_array_length(p -> 'lines') not between 1 and 5000 then raise exception 'FORMAT: lines holds 1 to 5000 lines' using errcode = 'BKMSG'; end if;
    v_id := ops.fn_order_write(v_kind, v_id, s.tenant_id, v_party, p);
    v_more := v_more || jsonb_build_object('approved_at', v_at);
  elsif v_status = 'cancelled' then
    execute format('update public.%I set status = ''cancelled'' where id = $1', case v_kind when 'PO' then 'purchase_orders' else 'sales_orders' end) using v_id;
  end if;
  perform ops.fn_order_revise(v_kind, v_id, 'ERP', upper(v_status), v_more);
  return jsonb_build_object('ok', true, 'order_id', v_id, 'order_no', v_no, 'revision', v_rev, 'status', v_status);
end $$;

-- one message, one answer. The same message again gets the same answer; one that was refused may come again when its reason is gone
create function public.fn_orders_receive(p_key text, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare s ops.order_source; m ops.order_message; v_hash text := encode(sha256(convert_to(p::text, 'UTF8')), 'hex'); v_answer jsonb; v_result text := 'ACCEPTED'; v_said text; v_mid text := nullif(trim(p ->> 'message_id'), '');
begin
  select * into s from ops.order_source x where x.key_hash = encode(sha256(convert_to(coalesce(p_key, ''), 'UTF8')), 'hex') and x.closed_at is null;
  if s.id is null then return jsonb_build_object('ok', false, 'reason', 'KEY', 'error', 'Unknown or closed key'); end if;
  if v_mid is null or length(v_mid) > 200 then return jsonb_build_object('ok', false, 'reason', 'FORMAT', 'error', 'message_id is missing or too long'); end if;
  perform pg_advisory_xact_lock(hashtextextended('order message ' || s.id || upper(coalesce(p ->> 'source_order_id', v_mid)), 0));
  select * into m from ops.order_message x where x.source_id = s.id and x.message_id = v_mid for update;
  if m.id is not null and m.body_hash <> v_hash and m.result <> 'REFUSED' then return jsonb_build_object('ok', false, 'reason', 'REPLAY', 'error', 'This message_id was used for another order'); end if;
  if m.id is not null and m.result <> 'REFUSED' then
    update ops.order_message x set tries = x.tries + 1 where x.id = m.id;
    return m.answer || '{"duplicate": true}';
  end if;
  begin
    v_answer := ops.fn_order_take(s, p);
  exception
    when sqlstate 'BKMSG' then v_result := 'REFUSED'; v_said := sqlerrm;
    when raise_exception then v_result := 'REFUSED'; v_said := 'CONFLICT: ' || sqlerrm;
    when data_exception or integrity_constraint_violation then v_result := 'REFUSED'; v_said := 'FORMAT: a number, a day, a unit, a currency or an Incoterm is not valid';
  end;
  if v_result = 'REFUSED' then v_answer := jsonb_build_object('ok', false, 'reason', split_part(v_said, ':', 1), 'error', trim(substr(v_said, strpos(v_said, ':') + 1))); end if;
  insert into ops.order_message as x (tenant_id, source_id, message_id, body_hash, kind, order_no, revision, result, reason, said, answer)
    values (s.tenant_id, s.id, v_mid, v_hash, left(p ->> 'kind', 10), left(p ->> 'order_no', 200), left(p ->> 'revision', 40), v_result, v_answer ->> 'reason', v_answer ->> 'error', v_answer)
    on conflict (source_id, message_id) do update set body_hash = excluded.body_hash, kind = excluded.kind, order_no = excluded.order_no, revision = excluded.revision, result = excluded.result, reason = excluded.reason, said = excluded.said, answer = excluded.answer, tries = x.tries + 1, received_at = now();
  return v_answer;
end $$;
revoke all on function public.fn_orders_receive(text, jsonb) from public, anon, authenticated;
grant execute on function public.fn_orders_receive(text, jsonb) to service_role;
revoke all on function ops.fn_order_control_from(uuid), ops.fn_order_terms(text, uuid), ops.fn_order_last(uuid), ops.fn_order_trust(uuid), ops.fn_order_revise(text, uuid, text, text, jsonb), ops.fn_order_saved(text, uuid, jsonb), ops.fn_order_state(text, uuid), ops.fn_order_text(jsonb, text, text, integer), ops.fn_order_party(uuid, jsonb),
  ops.fn_order_write(text, uuid, uuid, uuid, jsonb), ops.fn_order_take(ops.order_source, jsonb) from public, anon, authenticated;

-- a person who once decided something can be removed: the history keeps the id, as in every table that is only added to
alter table ops.approval_decision drop constraint approval_decision_decided_by_fkey;

-- 6. What is here already ------------------------------------------------------------------------------------------------------------------------------
-- the invented approvals of the demo organizations are named as what they are; any other approval waits for its check
do $$ declare o record; begin
  for o in select 'PO' as kind, x.id, x.tenant_id, x.status from public.purchase_orders x where x.approved_on is not null union all select 'SO', x.id, x.tenant_id, x.status from public.sales_orders x where x.approved_on is not null loop
    perform ops.fn_order_revise(o.kind, o.id, case when exists (select 1 from core.demo_account d where d.organization_id = o.tenant_id) then 'DEMO' else 'RECORDED' end, case o.status when 'cancelled' then 'CANCELLED' else 'APPROVED' end);
  end loop;
end $$;

select public.fn_app_change_note('Orders', 'An approval that is typed in the order, or read from a file, waits until another manager has compared it with the system the order comes from: APPROVALS (/approvals). Until then no goods of the order go on a shipment. An ERP that is connected sends its approved orders itself, and these count at once.');
select public.fn_app_change_note('Orders', 'The terms of an approved order are fixed: supplier or customer, currency, Incoterm, goods, quantities and prices change only together with the new approval. Every approved version is kept.');
