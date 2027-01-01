set local lock_timeout = '3s';
-- One customs file for each shipment, with several declarations (docs/adr/0090). The number CST-00001 stands above the parts that are
-- there (cst.customs_file). A shipment is released when all its goods are declared and every declaration is released.

create function pg_temp.change(p_fn regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare v text := pg_get_functiondef(p_fn);
begin
  if (length(v) - length(replace(v, p_old, ''))) / length(p_old) <> 1 then raise exception '% does not hold this text once: %', p_fn, left(p_old, 80); end if;
  execute replace(v, p_old, p_new);
end $$;

-- ---------- the file of the whole shipment ----------
create table cst.shipment_customs (
  shipment_id uuid primary key references public.shipments (id) on delete cascade,
  tenant_id uuid not null references core.organizations (organization_id),
  seq integer not null check (seq > 0),
  file_no text not null generated always as ('CST-' || lpad(seq::text, greatest(5, length(seq::text)), '0')) stored,
  opened_at timestamptz not null default now(),
  rest_reason text check (length(btrim(rest_reason)) between 1 and 1000), rest_paper text check (length(btrim(rest_paper)) between 1 and 200),
  rest_by uuid, rest_at timestamptz,
  unique (tenant_id, seq), check (num_nonnulls(rest_reason, rest_paper, rest_at) in (0, 3))
);
comment on table cst.shipment_customs is '[Customs files of shipments|Customs|file_no|opened_at,rest_reason,rest_paper] One customs file for each shipment, above its parts and declarations. When goods that were on the shipment never come to customs, a person writes down why, with the paper, and the file is complete without them.';

-- the containers one declaration clears
create table cst.declaration_container (
  declaration_id uuid not null references cst.declaration (id) on delete cascade,
  container_no text not null check (md.fn_iso6346_ok(container_no)),
  tenant_id uuid not null references core.organizations (organization_id),
  primary key (declaration_id, container_no)
);
comment on table cst.declaration_container is '[Containers of a declaration|Customs|container_no|container_no] Which containers of the shipment an ICD or ECD clears. A container moves only when every declaration of its goods is released.';
create index declaration_container_tenant_idx on cst.declaration_container (tenant_id);
create index declaration_container_no_idx on cst.declaration_container (container_no);

-- customs lets a container leave before everything in it is released: the paper that says so
create table cst.container_early (
  shipment_id uuid not null references public.shipments (id) on delete cascade,
  container_no text not null check (md.fn_iso6346_ok(container_no)),
  tenant_id uuid not null references core.organizations (organization_id),
  reason text not null check (length(btrim(reason)) between 1 and 1000), paper text not null check (length(btrim(paper)) between 1 and 200),
  allowed_by uuid default auth.uid(), allowed_at timestamptz not null default now(),
  primary key (shipment_id, container_no)
);
comment on table cst.container_early is '[Containers that customs lets leave earlier|Customs|container_no|paper,reason] A container that customs lets leave before all its goods are released, with the paper of customs.';
create index container_early_tenant_idx on cst.container_early (tenant_id);
do $$
declare t text;
begin
  foreach t in array array['cst.shipment_customs', 'cst.declaration_container', 'cst.container_early'] loop
    execute format('alter table %s enable row level security', t);
    execute format('revoke all on %s from public, anon, authenticated', t);
    execute format('grant select on %s to authenticated', t);
    perform audit.fn_attach(t);
    execute format('create policy tenant_read on %s for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()))', t);
    execute format('create policy "managers: read" on %s as restrictive for select to authenticated using ((select public.fn_is_manager()))', t);
    execute format('create policy "modules of the person" on %s as restrictive for select to authenticated using (not (select public.fn_my_module_off(''CST'')))', t);
  end loop;
end $$;

-- a container that the carrier left in another port comes later and is cleared with its own ICD
alter table ops.consignment_unit add column waits_at text references md.unl (unl_code) on update cascade, add column waits_until date;
create index ix_ops_unit_waits_at on ops.consignment_unit (waits_at) where waits_at is not null;

-- how the declaration was filed, and the part of the customs file that a person chose for it (otherwise the app finds it)
alter table cst.declaration add column filed_by text check (filed_by in ('NAFEZA', 'MANUAL')), add column manual_reason text check (length(btrim(manual_reason)) between 1 and 500),
  add column manual_paper text check (length(btrim(manual_paper)) between 1 and 200), add column file_id uuid references cst.customs_file (id) on delete set null;
create index ix_declaration_file on cst.declaration (file_id) where file_id is not null;

-- every shipment with a customs file gets its number, the oldest first; the files themselves stay as they are
insert into cst.shipment_customs (shipment_id, tenant_id, seq, opened_at)
  select q.shipment_id, q.tenant_id, row_number() over (partition by q.tenant_id order by q.at, q.shipment_id), q.at from (select f.shipment_id, f.tenant_id, min(f.opened_at) as at from cst.customs_file f group by 1, 2) q;
create function cst.trg_shipment_customs() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if exists (select 1 from cst.shipment_customs c where c.shipment_id = new.shipment_id) then return null; end if;
  perform pg_advisory_xact_lock(hashtextextended('customs file number ' || new.tenant_id, 0));
  insert into cst.shipment_customs (shipment_id, tenant_id, seq, opened_at) select new.shipment_id, new.tenant_id, coalesce(max(c.seq), 0) + 1, new.opened_at from cst.shipment_customs c where c.tenant_id = new.tenant_id on conflict do nothing;
  return null;
end $$;
create trigger trg_50_one_file after insert on cst.customs_file for each row execute function cst.trg_shipment_customs();

-- ---------- what is declared, what is released ----------
-- The declarations of a shipment. An import that only takes goods out of customs custody comes later and does not count here.
create function cst.fn_ship_declarations(p_shipment uuid) returns setof cst.declaration language sql stable set search_path to '' as $$
  select d.* from cst.declaration d where d.shipment_id = p_shipment and d.status <> 'CANCELLED' and not (d.direction = 'IMPORT'
    and exists (select 1 from cst.declaration_line l join cst.declaration_source s on s.declaration_line_id = l.id where l.declaration_id = d.id and s.import_line_id is not null)
    and not exists (select 1 from cst.declaration_line l join cst.declaration_source s on s.declaration_line_id = l.id where l.declaration_id = d.id and s.import_line_id is null))
$$;
-- The goods of a shipment that no declaration holds yet. Empty when an older declaration does not say from which lines its goods come: then nobody can tell.
create function cst.fn_undeclared(p_shipment uuid) returns table (shipment_line_id uuid, quantity numeric, uom text) language sql stable set search_path to '' as $$
  select x.id, x.quantity - u.declared, x.uom from ops.shipment_line x
    cross join lateral (select coalesce(sum(s.quantity), 0) as declared from cst.declaration_source s join cst.declaration_line l on l.id = s.declaration_line_id join cst.declaration d on d.id = l.declaration_id where s.shipment_line_id = x.id and d.status <> 'CANCELLED') u
    where x.shipment_id = public.fn_ship_root(p_shipment) and x.quantity - u.declared > 0.0001 and not exists (select 1 from cst.shipment_customs c where c.shipment_id = p_shipment and c.rest_at is not null)
      and not exists (select 1 from cst.fn_ship_declarations(p_shipment) d join cst.declaration_line l on l.declaration_id = d.id where not exists (select 1 from cst.declaration_source s where s.declaration_line_id = l.id and s.shipment_line_id is not null))
$$;
create function cst.fn_cleared(p_shipment uuid, out n integer, out released integer, out goods_left boolean, out done boolean) language sql stable set search_path to '' as $$
  select q.n, q.r, q.more, q.n > 0 and q.r = q.n and not q.more
  from (select count(*)::integer as n, count(*) filter (where d.status = 'RELEASED')::integer as r, exists (select 1 from cst.fn_undeclared(p_shipment)) as more from cst.fn_ship_declarations(p_shipment) d) q
$$;
-- The part of the customs file a declaration belongs to: the one a person chose, the only one, or the only one with its regime. Otherwise a person has to say it.
create function cst.fn_part_of(d cst.declaration) returns uuid language sql stable set search_path to '' as $$
  select coalesce((select f.id from cst.customs_file f where f.id = d.file_id and f.shipment_id = d.shipment_id),
    (select case when count(*) = 1 then (array_agg(f.id))[1] end from cst.customs_file f where f.shipment_id = d.shipment_id),
    (select case when count(*) = 1 then (array_agg(f.id))[1] end from cst.customs_file f join cst.file_route r on r.code = f.route where f.shipment_id = d.shipment_id and r.regime = d.regime))
$$;

-- the days of customs on the shipment: declared with the first declaration, released when everything is
create function cst.fn_days_of_shipment(p_shipment uuid) returns void language plpgsql security definer set search_path to '' as $$
declare d record; e record;
begin
  select s.tenant_id, min(c.lodged_at) filter (where c.status <> 'DRAFT') as lodged, case when (select x.done from cst.fn_cleared(s.id) x) then max(coalesce(c.released_at, c.updated_at)) end as released into d
    from public.shipments s join public.modules m on m.id = s.module_id and m.code::text in ('FIN', 'FOU') left join lateral cst.fn_ship_declarations(s.id) c on c.direction = case m.code::text when 'FIN' then 'IMPORT' else 'EXPORT' end where s.id = p_shipment group by s.id, s.tenant_id;
  if d.tenant_id is null then return; end if;
  for e in select * from (values ('CUSTOMS_DECLARED', d.lodged), ('RELEASED', d.released)) x (code, at) loop
    if e.at is null then update ops.milestone x set actual_at = null, updated_at = now() where x.shipment_id = p_shipment and x.event_code = e.code and x.source = 'CUSTOMS' and x.actual_at is not null;
    else insert into ops.milestone as x (shipment_id, tenant_id, event_code, actual_at, source) values (p_shipment, d.tenant_id, e.code, e.at, 'CUSTOMS')
      on conflict (shipment_id, event_code) do update set actual_at = excluded.actual_at, source = excluded.source, updated_at = now() where x.actual_at is null or x.source = 'CUSTOMS' and x.actual_at is distinct from excluded.actual_at; end if;
  end loop;
end $$;
create or replace function cst.trg_days_of_shipment() returns trigger language plpgsql security definer set search_path to '' as $$
declare v_ship uuid;
begin
  foreach v_ship in array array(select distinct q from unnest(array[case when tg_op <> 'INSERT' then old.shipment_id end, case when tg_op <> 'DELETE' then new.shipment_id end]) q where q is not null) loop perform cst.fn_days_of_shipment(v_ship); end loop;
  return null;
end $$;
-- goods written on a declaration change what is left, so the days are counted again
create function cst.trg_days_of_line() returns trigger language plpgsql security definer set search_path to '' as $$
declare r jsonb := to_jsonb(case when tg_op = 'DELETE' then old else new end); v_ship uuid;
begin
  select d.shipment_id into v_ship from cst.declaration d where d.id = coalesce((r ->> 'declaration_id')::uuid, (select l.declaration_id from cst.declaration_line l where l.id = (r ->> 'declaration_line_id')::uuid));
  if v_ship is not null then perform cst.fn_days_of_shipment(v_ship); end if;
  return null;
end $$;
create constraint trigger trg_95_days after insert or delete or update of quantity on cst.declaration_line deferrable initially deferred for each row execute function cst.trg_days_of_line();
create constraint trigger trg_95_days after insert or delete or update of quantity on cst.declaration_source deferrable initially deferred for each row execute function cst.trg_days_of_line();
select pg_temp.change('ops.fn_next_step(uuid)', $a$    v_done := coalesce((select bool_and(d.status = 'RELEASED') from cst.declaration d where d.shipment_id = p_shipment and d.status <> 'CANCELLED'),
      exists$a$, $a$    v_done := coalesce((select case when c.n > 0 then c.done end from cst.fn_cleared(p_shipment) c),
      exists$a$);

-- ---------- the division the app proposes ----------
-- The regime of goods that are not declared yet: what an approved rule says for machinery, tools and samples, then the route of the only part of the file, then the plain one. Customs confirms it with the declaration.
create function cst.fn_division(p_shipment uuid) returns table (shipment_line_id uuid, quantity numeric, uom text, regime text, basis text) language sql stable security definer set search_path to '' as $$
  select u.shipment_line_id, u.quantity, u.uom, coalesce(k.regime, p.regime, case m.code::text when 'FOU' then 'EXPORT' else 'HOME_USE' end), case when k.regime is not null then 'CLASS' when p.regime is not null then 'ROUTE' else 'PLAIN' end
  from public.shipments s join public.modules m on m.id = s.module_id cross join lateral cst.fn_undeclared(s.id) u join ops.shipment_line x on x.id = u.shipment_line_id
    left join lateral (select c.regimes[1] as regime from ops.order_line_use w join public.purchase_order_lines o on o.id = w.po_line_id join goods_services.goods_services g on g.organization_uid = core.tenant_org(s.tenant_id) and g.item_code = goods_services.norm_code(o.item_code)
        join goods_services.goods_services_type t on t.organization_uid = g.organization_uid and t.type_code = g.type_code join ops.order_class c on c.id = ops.fn_class_rule(w.po_line_id, s.tenant_id, t.kind)
      where w.po_line_id = x.po_line_id and w.tenant_id = s.tenant_id and goods_services.is_asset_kind(t.kind)) k on true
    left join lateral (select case when count(distinct r.regime) = 1 then min(r.regime) end as regime from cst.customs_file f join cst.file_route r on r.code = f.route and r.direction = case m.code::text when 'FOU' then 'EXPORT' else 'IMPORT' end where f.shipment_id = s.id and not f.earlier is true) p on true
  where s.id = p_shipment and s.tenant_id = public.current_tenant_id()
$$;

-- ---------- containers ----------
-- Why a container may not leave customs yet; nothing when it may, or when no declaration of this shipment names a container
create function cst.fn_container_waits(p_shipment uuid, p_container text) returns text language sql stable set search_path to '' as $$
  with a as (select c.container_no, d.status from cst.fn_ship_declarations(p_shipment) d join cst.declaration_container c on c.declaration_id = d.id)
  select case when not exists (select 1 from a) or exists (select 1 from cst.container_early e where e.shipment_id = p_shipment and e.container_no = p_container) then null
    when not exists (select 1 from a where a.container_no = p_container) then 'NOT_DECLARED' when exists (select 1 from a where a.container_no = p_container and a.status <> 'RELEASED') then 'NOT_RELEASED' end
$$;
create function cst.trg_container_leaves() returns trigger language plpgsql security definer set search_path to '' as $$
declare v_why text;
begin
  if (select m.code::text from public.shipments s join public.modules m on m.id = s.module_id where s.id = new.shipment_id) = 'FIN' then v_why := cst.fn_container_waits(new.shipment_id, new.container_no); end if;
  if v_why = 'NOT_DECLARED' then raise exception 'Container % is in no declaration yet. It leaves when everything in it is released, or with a paper of customs in the customs file.', new.container_no using errcode = 'BKORD'; end if;
  if v_why = 'NOT_RELEASED' then raise exception 'Not everything in container % is released yet. It leaves when everything in it is released, or with a paper of customs in the customs file.', new.container_no using errcode = 'BKORD'; end if;
  return new;
end $$;
create trigger trg_20_released_first before update of left_on on ops.consignment_unit for each row when (new.left_on is not null and old.left_on is null and new.container_no is not null) execute function cst.trg_container_leaves();
-- the container that was left in another port is here: customs starts its own declaration
create function cst.trg_container_came() returns trigger language plpgsql security definer set search_path to '' as $$
declare v_ref text := (select s.reference from public.shipments s where s.id = new.shipment_id);
begin
  perform cst.fn_tell(new.tenant_id, (select array_agg(u.id) from public.users u where u.tenant_id = new.tenant_id and ops.fn_work_level(new.tenant_id, u.id, 'DECLARATIONS|DUTY') >= 2),
    'A container has arrived', concat_ws(' · ', v_ref, new.container_no, 'Its customs declaration can start'), '/customs/files');
  return null;
end $$;
create trigger trg_60_came after update of arrived_on on ops.consignment_unit for each row when (new.arrived_on is not null and old.arrived_on is null and new.waits_at is not null) execute function cst.trg_container_came();

-- ---------- a declaration starts from a shipment whose orders are approved, and says how it was filed ----------
create function cst.trg_declared_right() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if new.shipment_id is not null and (tg_op = 'INSERT' or new.shipment_id is distinct from old.shipment_id) then
    if (select s.is_request from public.shipments s where s.id = new.shipment_id) then raise exception 'This is still a shipping request. Its declaration starts when it has become a shipment.' using errcode = 'BKORD'; end if;
    if cst.fn_sources_needed(new.tenant_id) and exists (select 1 from ops.fn_order_holds(new.shipment_id) h where h.code in ('APPROVAL_NONE', 'APPROVAL_WAITING', 'APPROVAL_REFUSED', 'APPROVAL_WITHDRAWN', 'ORDER_CANCELLED'))
      -- what left under a valid approval is still declared, and never more than that (cst.trg_line_sourced)
      and not exists (select 1 from ops.shipment_line x cross join lateral ops.fn_line_steps(x.id) q where x.shipment_id = public.fn_ship_root(new.shipment_id) and q.dispatched > 0) then
      raise exception 'The order of this shipment is not approved: %', ops.fn_hold_said(new.shipment_id) using errcode = 'BKORD'; end if;
  end if;
  if new.filed_by = 'MANUAL' and new.status not in ('DRAFT', 'CANCELLED') and (tg_op = 'INSERT' or old.status in ('DRAFT', 'CANCELLED') or old.filed_by is distinct from new.filed_by or num_nulls(new.manual_reason, new.manual_paper) > 0)
    and num_nulls(new.declaration_no, new.customs_office, new.lodged_at, new.manual_reason, new.manual_paper) > 0 then
    raise exception 'A declaration that was filed by hand needs its number, the customs office, the day, the reason and the paper' using errcode = 'BKORD'; end if;
  return new;
end $$;
create trigger trg_11_declared_right before insert or update of shipment_id, status, filed_by, declaration_no, customs_office, lodged_at, manual_reason, manual_paper on cst.declaration for each row execute function cst.trg_declared_right();

select pg_temp.change('public.fn_cst_declaration_save(jsonb)', $a$    remark = nullif(p->>'remark','')
  where id = v_id;$a$, $a$    remark = nullif(p->>'remark',''),
    filed_by = case when p ? 'filed_by' then nullif(p->>'filed_by','') else filed_by end,
    manual_reason = case when p ? 'manual_reason' or p ? 'filed_by' then case when p->>'filed_by' = 'MANUAL' then nullif(btrim(p->>'manual_reason'),'') end else manual_reason end,
    manual_paper = case when p ? 'manual_paper' or p ? 'filed_by' then case when p->>'filed_by' = 'MANUAL' then nullif(btrim(p->>'manual_paper'),'') end else manual_paper end,
    file_id = case when p ? 'file_id' then (select f.id from cst.customs_file f where f.id = nullif(p->>'file_id','')::uuid and f.tenant_id = v_t and f.shipment_id = nullif(p->>'shipment_id','')::uuid) else file_id end
  where id = v_id;$a$);
select pg_temp.change('public.fn_cst_declaration_save(jsonb)', $a$  set constraints cst.trg_90_sources immediate;$a$, $a$  if p ? 'containers' then perform cst.fn_containers_put(v_id, coalesce(nullif(p -> 'containers', 'null'::jsonb), '[]'::jsonb)); end if;
  set constraints cst.trg_90_sources, cst.trg_95_days immediate;
  set constraints cst.trg_95_days deferred;$a$);
create function cst.fn_containers_put(p_declaration uuid, p_list jsonb) returns void language plpgsql security definer set search_path to '' as $$
declare d cst.declaration; v_no text;
begin
  if not public.fn_has_work() then raise exception 'You have no department, function or step in this organization yet' using errcode = '42501'; end if;
  select * into d from cst.declaration x where x.id = p_declaration and x.tenant_id = public.current_tenant_id();
  if d.id is null then raise exception 'Declaration not found' using errcode = '42501'; end if;
  select e.v into v_no from jsonb_array_elements_text(p_list) e (v) where not exists (select 1 from ops.consignment_unit u where u.shipment_id = public.fn_ship_root(d.shipment_id) and u.container_no = e.v) limit 1;
  if v_no is not null then raise exception 'Container % is not on this shipment', v_no; end if;
  delete from cst.declaration_container c where c.declaration_id = d.id and not p_list ? c.container_no;
  insert into cst.declaration_container (declaration_id, container_no, tenant_id) select d.id, e.v, d.tenant_id from jsonb_array_elements_text(p_list) e (v) on conflict do nothing;
end $$;
select pg_temp.change('public.fn_cst_declaration_get(uuid)', $a$    'acid_no', (select a.acid_no from cst.acid a where a.id = d.acid_id),$a$, $a$    'acid_no', (select a.acid_no from cst.acid a where a.id = d.acid_id),
    'containers', coalesce((select jsonb_agg(c.container_no order by c.container_no) from cst.declaration_container c where c.declaration_id = d.id), '[]'::jsonb),$a$);
-- the containers the shipment has, for the form of a declaration
select pg_temp.change('public.fn_declaration_choices(jsonb)', $a$  return jsonb_build_object('needed', cst.fn_sources_needed(v_t),$a$, $a$  return jsonb_build_object('needed', cst.fn_sources_needed(v_t),
    'containers', coalesce((select jsonb_agg(u.container_no order by u.container_no) from ops.consignment_unit u where u.shipment_id = v_ship and u.tenant_id = v_t and u.container_no is not null and u.unit_type = 'CONTAINER'), '[]'),$a$);

-- ---------- TO DECLARE: until all goods are declared ----------
select pg_temp.change('public.fn_customs_waiting()', $a$'ata', e.ata)$a$, $a$'ata', e.ata, 'declared', q.n, 'released', q.released)$a$);
select pg_temp.change('public.fn_customs_waiting()', $a$ cross join lateral ops.fn_next_step(s.id) n left join$a$, $a$ cross join lateral ops.fn_next_step(s.id) n cross join lateral cst.fn_cleared(s.id) q left join$a$);
select pg_temp.change('public.fn_customs_waiting()', $a$      and not exists (select 1 from cst.declaration d where d.shipment_id = s.id and d.status <> 'CANCELLED')), '[]')$a$, $a$      and (q.n = 0 or q.goods_left)), '[]')$a$);

-- a new declaration takes only what no other one holds, drafts too, and only the goods of one regime when that is asked for
do $do$
declare v text := pg_get_functiondef('public.fn_customs_start(uuid)'::regprocedure);
begin
  drop function public.fn_customs_start(uuid);
  v := replace(v, 'fn_customs_start(p_shipment uuid)', 'fn_customs_start(p_shipment uuid, p_regime text default null)');
  v := replace(v, $a$select jsonb_agg(e.v) into v_lines from$a$, $a$select jsonb_agg(e.v || jsonb_build_object('left', (e.v ->> 'left')::numeric - (e.v ->> 'drafts')::numeric) order by e.v ->> 'order_no', (e.v ->> 'line_no')::int) into v_lines from$a$);
  v := replace(v, $a$and (e.v ->> 'left')::numeric > 0;$a$, $a$and (e.v ->> 'left')::numeric - (e.v ->> 'drafts')::numeric > 0
    and (p_regime is null or exists (select 1 from cst.fn_division(s.id) q where q.shipment_line_id = (e.v ->> 'id')::uuid and q.regime = p_regime));$a$);
  v := replace(v, $a$'regime', case when v_out then 'EXPORT' else 'HOME_USE' end,$a$, $a$'regime', coalesce(p_regime, case when v_out then 'EXPORT' else 'HOME_USE' end), 'filed_by', 'NAFEZA', 'containers', '[]'::jsonb,$a$);
  if v not like '%p_regime text default null%' or v not like '%fn_division%' or v not like '%filed_by%' or v not like '%drafts%' then raise exception 'fn_customs_start was not changed'; end if;
  execute v;
end $do$;
revoke all on function public.fn_customs_start(uuid, text) from public, anon;
grant execute on function public.fn_customs_start(uuid, text) to authenticated;

-- ---------- the whole file on the page CUSTOMS FILES ----------
create function cst.fn_whole_file(p_shipment uuid) returns jsonb language sql stable set search_path to '' as $$
  select jsonb_build_object('no', h.file_no, 'n', q.n, 'released', q.released, 'goods_left', q.goods_left, 'done', q.done,
    'rest', case when h.rest_at is not null then jsonb_build_object('reason', h.rest_reason, 'paper', h.rest_paper, 'on', h.rest_at::date, 'by', (select u.full_name from public.users u where u.id = h.rest_by)) end,
    'parts', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'no', f.part_no, 'covers', f.covers, 'route', f.route, 'state', cst.fn_file_state(f)) order by f.part_no), '[]') from cst.customs_file f where f.shipment_id = s.id),
    'declarations', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'no', d.declaration_no, 'type', d.decl_type, 'regime', d.regime, 'status', d.status, 'part', cst.fn_part_of(d), 'filed_by', d.filed_by, 'reason', d.manual_reason, 'paper', d.manual_paper, 'currency', d.currency,
        'value', (select coalesce(sum(l.customs_value), 0) from cst.declaration_line l where l.declaration_id = d.id), 'containers', (select coalesce(jsonb_agg(c.container_no order by c.container_no), '[]') from cst.declaration_container c where c.declaration_id = d.id)) order by d.created_at, d.id), '[]')
      from cst.declaration d where d.shipment_id = s.id and d.status <> 'CANCELLED'),
    'goods', (select coalesce(jsonb_agg(jsonb_build_object('id', v.shipment_line_id, 'item', coalesce(p.item_code, o.item_code), 'name', coalesce(p.description_en, o.description_en), 'quantity', trim_scale(v.quantity), 'uom', v.uom, 'regime', v.regime, 'basis', v.basis) order by v.regime, x.created_at, x.id), '[]')
      from cst.fn_division(s.id) v join ops.shipment_line x on x.id = v.shipment_line_id left join public.purchase_order_lines p on p.id = x.po_line_id left join public.sales_order_lines o on o.id = x.so_line_id),
    'containers', (select coalesce(jsonb_agg(jsonb_build_object('no', u.container_no, 'size', u.size_type, 'arrived', u.arrived_on, 'left', u.left_on, 'waits_at', u.waits_at, 'waits_name', cst.fn_place_name(u.waits_at), 'waits_until', u.waits_until, 'why', cst.fn_container_waits(s.id, u.container_no),
        'declared', exists (select 1 from cst.fn_ship_declarations(s.id) d join cst.declaration_container c on c.declaration_id = d.id where c.container_no = u.container_no),
        'early', (select jsonb_build_object('reason', e.reason, 'paper', e.paper) from cst.container_early e where e.shipment_id = s.id and e.container_no = u.container_no)) order by u.container_no), '[]')
      from ops.consignment_unit u where u.shipment_id = s.id and u.container_no is not null and u.unit_type = 'CONTAINER'))
  from public.shipments s left join cst.shipment_customs h on h.shipment_id = s.id cross join lateral cst.fn_cleared(s.id) q where s.id = p_shipment
$$;
select pg_temp.change('public.fn_file_get(uuid)', $a$'checks', cst.fn_checks_of(f.shipment_id))$a$, $a$'checks', cst.fn_checks_of(f.shipment_id), 'whole', cst.fn_whole_file(f.shipment_id))$a$);
select pg_temp.change('public.fn_file_home()', $a$'flow', m.code, 'mode', s.mot_code,$a$, $a$'flow', m.code, 'mode', s.mot_code, 'no', h.file_no, 'declared', q.n, 'released', q.released, 'goods_left', q.goods_left,
        'unplaced', (select count(*) from cst.declaration d where d.shipment_id = s.id and d.status <> 'CANCELLED' and cst.fn_part_of(d) is null),$a$);
select pg_temp.change('public.fn_file_home()', $a$cross join lateral cst.fn_file_facts(f.id) x$a$, $a$cross join lateral cst.fn_file_facts(f.id) x left join cst.shipment_customs h on h.shipment_id = f.shipment_id cross join lateral cst.fn_cleared(f.shipment_id) q$a$);

-- What a person writes down about the whole file: the part of a declaration, goods that never come to customs, a container that comes later, and one that customs lets leave earlier
create function public.fn_file_whole_save(p jsonb) returns void language plpgsql security definer set search_path to '' as $$
declare f cst.customs_file; v_do text := p ->> 'action'; v_note text := nullif(btrim(p ->> 'reason'), ''); v_paper text := nullif(btrim(p ->> 'paper'), ''); v_box text := p ->> 'container'; v_port text := nullif(upper(btrim(p ->> 'port')), ''); v_day date := nullif(p ->> 'day', '')::date; u ops.consignment_unit; h cst.shipment_customs;
begin
  perform public.fn_need_module('CST');
  f := cst.fn_file_for_change(p ->> 'id', 'PREPARE');
  select * into h from cst.shipment_customs c where c.shipment_id = f.shipment_id for update;
  if v_do = 'PART' then
    if not exists (select 1 from cst.customs_file c where c.id = nullif(p ->> 'part', '')::uuid and c.shipment_id = f.shipment_id) then raise exception 'Choose a part of this customs file'; end if;
    update cst.declaration d set file_id = (p ->> 'part')::uuid where d.id = nullif(p ->> 'declaration', '')::uuid and d.shipment_id = f.shipment_id and d.tenant_id = f.tenant_id;
    if not found then raise exception 'Declaration not found'; end if;
  elsif v_do = 'REST' then
    if h.rest_at is not null then return; end if;
    if (select q.n from cst.fn_cleared(f.shipment_id) q) = 0 then raise exception 'No declaration of this shipment is in the app yet'; end if;
    if not exists (select 1 from cst.fn_undeclared(f.shipment_id)) then raise exception 'All goods of this shipment are declared'; end if;
    if v_note is null or v_paper is null then raise exception 'Enter the reason and the paper'; end if;
    update cst.shipment_customs c set rest_reason = left(v_note, 1000), rest_paper = left(v_paper, 200), rest_by = auth.uid(), rest_at = now() where c.shipment_id = f.shipment_id;
    perform cst.fn_days_of_shipment(f.shipment_id);
  elsif v_do = 'REST_BACK' then
    update cst.shipment_customs c set rest_reason = null, rest_paper = null, rest_by = null, rest_at = null where c.shipment_id = f.shipment_id and c.rest_at is not null;
    perform cst.fn_days_of_shipment(f.shipment_id);
  elsif v_do in ('WAITS', 'WAITS_BACK', 'EARLY', 'EARLY_BACK') then
    select * into u from ops.consignment_unit x where x.shipment_id = f.shipment_id and x.container_no = v_box for update;
    if u.id is null then raise exception 'Container % is not on this shipment', coalesce(v_box, ''); end if;
    if v_do = 'WAITS' then
      if u.arrived_on is not null then raise exception 'This container has arrived already'; end if;
      if v_port is null or not exists (select 1 from md.unl x where x.unl_code = v_port) then raise exception 'Choose the port where the container was left'; end if;
      update ops.consignment_unit x set waits_at = v_port, waits_until = v_day, updated_at = now() where x.id = u.id and (x.waits_at, x.waits_until) is distinct from (v_port, v_day);
    elsif v_do = 'WAITS_BACK' then update ops.consignment_unit x set waits_at = null, waits_until = null, updated_at = now() where x.id = u.id and x.waits_at is not null;
    elsif v_do = 'EARLY' then
      if v_note is null or v_paper is null then raise exception 'Enter the reason and the paper'; end if;
      insert into cst.container_early (shipment_id, container_no, tenant_id, reason, paper) values (f.shipment_id, v_box, f.tenant_id, left(v_note, 1000), left(v_paper, 200)) on conflict do nothing;
    else
      if u.left_on is not null then raise exception 'This container has left customs already'; end if;
      delete from cst.container_early e where e.shipment_id = f.shipment_id and e.container_no = v_box;
    end if;
  else raise exception 'Unknown step'; end if;
end $$;
-- the customs box on the page of the shipment: partly released, 2 of 3
select pg_temp.change('public.fn_shipment_next(uuid)', $a$    return v || jsonb_build_object('on',$a$, $a$    return v || (select jsonb_build_object('declared', c.n, 'released', c.released, 'goods_left', c.n > 0 and c.goods_left) from cst.fn_cleared(s.id) c) || jsonb_build_object('on',$a$);

do $do$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'cst'::regnamespace and p.proname in ('trg_shipment_customs', 'fn_ship_declarations', 'fn_undeclared', 'fn_cleared', 'fn_part_of', 'fn_days_of_shipment', 'trg_days_of_line', 'fn_division', 'fn_container_waits', 'trg_container_leaves', 'trg_container_came', 'trg_declared_right', 'fn_containers_put', 'fn_whole_file') loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $do$;
-- used by the functions that run with the rights of the person who calls them
grant execute on function cst.fn_division(uuid), cst.fn_containers_put(uuid, jsonb) to authenticated;
revoke all on function public.fn_file_whole_save(jsonb) from public, anon;
grant execute on function public.fn_file_whole_save(jsonb) to authenticated;

select public.fn_app_change_note('Customs files', 'Every shipment has one customs file with a number such as CST-00001, above its parts. It shows all declarations of the shipment, the goods that no declaration holds yet with the customs regime the app proposes for them, and every container. A shipment is released only when all its goods are declared and every declaration is released; before that it shows how many are, such as 2 of 3. It stays on the list TO DECLARE until all goods are declared.');
select public.fn_app_change_note('Customs declarations', 'A declaration says whether it was filed through Nafeza or by hand. By hand it needs its number, the customs office, the day, the reason and the paper. It names the containers it clears, and a container leaves customs only when everything in it is released, or with a paper of customs. A container that the carrier left in another port gets its own declaration under the same ACID. No declaration starts on a shipping request or on a shipment whose order is not approved.');
