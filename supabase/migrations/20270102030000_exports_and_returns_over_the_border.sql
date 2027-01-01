set local lock_timeout = '3s';
-- Exports (EXF), goods abroad for a time (EXT), re-exports (REX) and goods that came back (RIM) as modules with a page each, the proof that goods
-- are the same, and returns over the customs border (docs/adr/0103).

create function pg_temp.patch(p_fn regproc, p_old text, p_new text) returns void language plpgsql as $$
declare v text := pg_get_functiondef(p_fn);
begin
  if strpos(v, p_old) = 0 then raise exception 'The part to change is not in %', p_fn; end if;
  execute replace(v, p_old, p_new);
end $$;

-- 1. The four modules ----------------------------------------------------------------------------------------------------------------------

insert into public.modules (code, name, direction, scope, family, settings_group, sort_order, description) values
  ('EXF', 'Export Permanent', 'OUTBOUND', 'FOREIGN', 'COMPLIANCE', 2, 13, 'Permanent exports with their declaration, the proof that the goods left, and the temporary admission, drawback and export support that wait for it'),
  ('EXT', 'Export Temporary', 'OUTBOUND', 'FOREIGN', 'COMPLIANCE', 2, 14, 'Goods abroad for a time: the reason, the last day, what came back and what was sold abroad'),
  ('REX', 'Re-export', 'OUTBOUND', 'FOREIGN', 'COMPLIANCE', 2, 15, 'Goods that leave again as they came, each with its import declaration'),
  ('RIM', 'Re-import', 'INBOUND', 'FOREIGN', 'COMPLIANCE', 2, 16, 'Goods that came back, each with its export declaration and the proof that they are the same goods')
on conflict (code) do nothing;
insert into public.module_needs (module_code, needs_code)
  select m::public.module_code, n::public.module_code from unnest(array['EXF', 'EXT', 'REX', 'RIM']) m cross join unnest(array['CST', 'FIN', 'FOU', 'LIN', 'LOU']) n on conflict do nothing;
insert into public.module_fit (customs_side, activity, module_code, level)
  select s, a, m::public.module_code, case m when 'EXF' then 'CORE' else 'CONDITIONAL' end from unnest(array['MAINLAND', 'FREE_ZONE', 'ECONOMIC_ZONE']) s cross join unnest(array['MANUFACTURER', 'TRADER', 'SERVICES']) a cross join unnest(array['EXF', 'EXT', 'REX', 'RIM']) m on conflict do nothing;
-- who works with Customs today could use these regimes already: nothing is taken away
insert into public.organization_module_settings (organization_id, module_code, enabled, updated_at)
  select s.organization_id, m::public.module_code, true, now() from public.organization_module_settings s cross join unnest(array['EXT', 'REX', 'RIM']) m where s.module_code::text = 'CST' and s.enabled on conflict do nothing;

-- every export needs EXF, so it is on whenever Customs is on
select pg_temp.patch('public.fn_org_module_on', 'from (select upper(p_code) as code union all', $b$from (select case upper(p_code) when 'EXF' then 'CST' else upper(p_code) end as code union all$b$);
select pg_temp.patch('public.fn_module_save', $a$where n.needs_code::text = v_code and public.fn_org_module_on(v_co, n.module_code::text);$a$, $b$where n.needs_code::text = v_code and n.module_code::text <> 'EXF' and public.fn_org_module_on(v_co, n.module_code::text);
    if v_code = 'EXF' then raise exception 'EXF is part of Customs. It is on as long as Customs is on.' using errcode = 'BKORD'; end if;$b$);

create or replace function cst.fn_regime_off(p_tenant uuid, p_regime text) returns boolean language sql stable set search_path to '' as $$
  select coalesce((select not public.fn_module_on(p_tenant, m.code) from (values ('BONDED', 'BWH'), ('TRANSIT', 'TRN'), ('TEMP_EXPORT', 'EXT'), ('RE_EXPORT', 'REX'), ('RE_IMPORT', 'RIM')) m (regime, code) where m.regime = p_regime), false)
$$;
select pg_temp.patch('ops.fn_module_open_work', $a$or p_code = 'TRN' and d.regime = 'TRANSIT')$a$, $b$or p_code = 'TRN' and d.regime = 'TRANSIT' or p_code = 'EXT' and d.regime = 'TEMP_EXPORT' or p_code = 'REX' and d.regime = 'RE_EXPORT' or p_code = 'RIM' and d.regime = 'RE_IMPORT')$b$);
select pg_temp.patch('ops.fn_module_open_work', $a$or p_code = 'TRN' and l.account like 'TR%')$a$, $b$or p_code = 'TRN' and l.account like 'TR%' or p_code = 'EXT' and l.account in ('EX02', 'EX03'))$b$);

-- 2. Returns with a zone --------------------------------------------------------------------------------------------------------------------

-- the same procedure for both kinds of zone: goods that a mainland organization sent to a zone come back, and goods from a zone go back to it
update cst.file_route set from_places = from_places || array['FREE_ZONE', 'ECONOMIC_ZONE'], version = version + 1 where code in ('IM06', 'IM07');
update cst.file_route set to_places = to_places || array['FREE_ZONE', 'ECONOMIC_ZONE'], version = version + 1 where code in ('EX05', 'EX06');
-- a zone organization takes its own goods back
update cst.file_route set uses = uses || array['RETURN'], version = version + 1 where code in ('IM09', 'IM11', 'IM15', 'IM16') and not 'RETURN' = any (uses);
update cst.file_account set places = array['FREE_ZONE'], taken_by = array['IM06', 'IM07'] where route = 'EX11';
update cst.file_account set places = array['ECONOMIC_ZONE'], taken_by = array['IM06', 'IM07'] where route = 'EX13';

-- 3. The proof that goods are the same ------------------------------------------------------------------------------------------------------

create table cst.same_goods (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references core.organizations (organization_id), file_id uuid not null references cst.customs_file (id) on delete cascade,
  method text not null check (method in ('SERIAL_NUMBERS', 'MARKS', 'PHOTOS', 'INSPECTION', 'LABORATORY', 'CUSTOMS_SEAL', 'OTHER_WAY')), paper_no text not null check (length(btrim(paper_no)) between 1 and 100), checked_on date not null, note text check (length(note) <= 2000),
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), undone_at timestamptz, undone_by uuid, undone_why text check (length(undone_why) <= 2000), check ((undone_at is null) = (undone_why is null)));
comment on table cst.same_goods is '[Proof of the same goods|Customs|id|method,paper_no,checked_on,note] How customs can see that goods that come back, or leave again, are the same goods.';
create index ix_same_goods_file on cst.same_goods (file_id);
create index ix_same_goods_tenant on cst.same_goods (tenant_id);
alter table cst.same_goods enable row level security;
revoke all on cst.same_goods from public, anon, authenticated;
grant select on cst.same_goods to authenticated;
create policy tenant_read on cst.same_goods for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) and (select public.fn_has_work()));
create policy "modules of the person" on cst.same_goods as restrictive for select to authenticated using (not (select public.fn_my_module_off('CST')));
select audit.fn_attach('cst.same_goods'::regclass);
select ops.fn_text_fields_add(array['cst.same_goods|tenant_id|note,undone_why']);

-- the task IDENTITY of the customs file is done as long as one proof stands
create function cst.fn_same_goods_ticks(p_file uuid) returns void language sql security definer set search_path to '' as $$
  update cst.customs_file_item i set status = case when g.id is null then 'OPEN' else 'DONE' end, reference = g.paper_no, done_by = g.created_by, done_at = g.created_at, updated_at = now()
    from (select 1) one left join lateral (select s.* from cst.same_goods s where s.file_id = p_file and s.undone_at is null order by s.created_at desc, s.id limit 1) g on true where i.file_id = p_file and i.step = 'IDENTITY'
$$;
revoke all on function cst.fn_same_goods_ticks(uuid) from public, anon, authenticated;
-- a proof that was written down before the route was chosen counts too
select pg_temp.patch('public.fn_file_choose', 'perform cst.fn_zone_permit_ticks(f.id);', $b$perform cst.fn_zone_permit_ticks(f.id);
  if exists (select 1 from cst.same_goods g where g.file_id = f.id and g.undone_at is null) then perform cst.fn_same_goods_ticks(f.id); end if;$b$);

create function public.fn_same_goods_save(p jsonb) returns uuid language plpgsql security definer set search_path to '' as $$
declare v_t uuid := cst.fn_work_tenant('DUTY', 'PREPARE', 'EXT|REX|RIM'); f cst.customs_file; g cst.same_goods; v_id uuid; v_why text := left(nullif(btrim(p ->> 'reason'), ''), 2000); v_paper text := left(nullif(btrim(p ->> 'paper_no'), ''), 100);
begin
  perform public.fn_need_module('CST');
  if nullif(p ->> 'undo', '') is not null then
    select * into g from cst.same_goods x where x.id = (p ->> 'undo')::uuid and x.tenant_id = v_t for update;
    if g.id is null then raise exception 'This proof was not found'; end if;
    f := cst.fn_file_for_change(g.file_id::text, 'PREPARE');
    if g.undone_at is not null then raise exception 'This was already taken back'; end if;
    if v_why is null then raise exception 'Enter the reason'; end if;
    if f.closed_at is not null then raise exception 'This customs file is closed. Open it again first.'; end if;
    if f.ready_at is not null and not exists (select 1 from cst.same_goods x where x.file_id = f.id and x.undone_at is null and x.id <> g.id) then raise exception 'This file is ready for the declaration. Take that back first.'; end if;
    update cst.same_goods x set undone_at = now(), undone_by = auth.uid(), undone_why = v_why where x.id = g.id;
    perform cst.fn_same_goods_ticks(f.id);
    return g.id;
  end if;
  f := cst.fn_file_for_change(p ->> 'file', 'PREPARE');
  if f.closed_at is not null then raise exception 'This customs file is closed. Open it again first.'; end if;
  if f.route is null or not exists (select 1 from cst.file_step t where t.code = 'IDENTITY' and f.route = any (t.routes)) then raise exception 'Goods of this route need no proof that they are the same'; end if;
  if coalesce(p ->> 'method', '') not in ('SERIAL_NUMBERS', 'MARKS', 'PHOTOS', 'INSPECTION', 'LABORATORY', 'CUSTOMS_SEAL', 'OTHER_WAY') then raise exception 'Choose how the goods are recognised'; end if;
  if v_paper is null then raise exception 'Enter the number of the paper that proves it'; end if;
  insert into cst.same_goods (tenant_id, file_id, method, paper_no, checked_on, note) values (v_t, f.id, p ->> 'method', v_paper, cst.fn_day(p ->> 'checked_on'), left(nullif(btrim(p ->> 'note'), ''), 2000)) returning id into v_id;
  perform cst.fn_same_goods_ticks(f.id);
  return v_id;
end $$;

-- 4. Reading --------------------------------------------------------------------------------------------------------------------------------

-- goods abroad for a time: what came back, what is on its way back, and what was sold abroad
create function cst.fn_lot_abroad(l cst.file_lot) returns jsonb language sql stable set search_path to '' as $$
  select jsonb_build_object('back', trim_scale(coalesce(sum(m.quantity) filter (where x.route in ('IM06', 'IM07') and x.released), 0)), 'coming', trim_scale(coalesce(sum(m.quantity) filter (where not x.released), 0)), 'sold', trim_scale(coalesce(sum(m.quantity) filter (where x.route = 'EX15' and x.released), 0)),
    'ended', trim_scale(coalesce(sum(m.quantity) filter (where m.kind = 'CUSTOMS_END'), 0)))
  from cst.fn_lot_moves(l.id) m left join lateral (select f.route, k.released from cst.customs_file f cross join lateral cst.fn_file_facts(f.id) k where f.id = m.taker) x on true
$$;

-- what waits for an export declaration: temporary admission, drawback and export support, each with the paper that stands for it
create function cst.fn_export_waits(p_declaration uuid) returns jsonb language sql stable set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('what', e.what, 'state', case when w.state in ('APPROVED', 'CLOSED', 'PART_APPROVED') then 'FINISHED' when w.state is null then 'NOTHING_YET' when w.state in ('DRAFT', 'REVIEW', 'READY') then 'BEING_WRITTEN' else 'SENT_IN' end, 'no', w.no) order by e.what), '[]')
  from unnest(cst.fn_export_effect(p_declaration)) e (what) left join lateral (
    select q.state, q.no from (select a.status as state, a.application_no as no, a.created_at from cst.tad_application_export x join cst.tad_application a on a.id = x.application_id where e.what = 'SETTLES_TAD' and x.declaration_id = p_declaration and a.status not in ('REFUSED', 'WITHDRAWN')
      union all select c.status, c.claim_no, c.created_at from cst.claim c where c.module = case e.what when 'PROVES_DRW' then 'DRW' when 'MAY_GET_EDF' then 'EDF' end and c.status not in ('REJECTED', 'CANCELLED')
        and exists (select 1 from cst.claim_line n join cst.declaration_line l on l.id = n.declaration_line_id where n.claim_id = c.id and l.declaration_id = p_declaration)) q order by q.created_at desc limit 1) w on true
$$;
revoke all on function cst.fn_lot_abroad(cst.file_lot), cst.fn_export_waits(uuid) from public, anon, authenticated;

-- one list for the four pages: the customs files of a regime with their declarations, goods, earlier declaration and proofs
create function public.fn_regime_home(p_code text) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_t uuid; v_regime text := case p_code when 'EXF' then 'EXPORT' when 'EXT' then 'TEMP_EXPORT' when 'REX' then 'RE_EXPORT' when 'RIM' then 'RE_IMPORT' end; v_most constant integer := 500; v_rows jsonb; v_n bigint;
begin
  if v_regime is null then raise exception 'Unknown module %', p_code; end if;
  perform public.fn_need_module(p_code);
  v_t := cst.fn_work_tenant('DUTY', 'SEE');
  with f as materialized (select c.*, s.reference, s.counterparty_id, s.export_scenario, r.procedure from cst.customs_file c join public.shipments s on s.id = c.shipment_id left join cst.file_route r on r.code = c.route
      where c.tenant_id = v_t and not s.is_test and s.status::text <> 'CANCELLED' and (r.regime = v_regime or r.code is null and exists (select 1 from cst.declaration d where d.file_id = c.id and d.regime = v_regime and d.status <> 'CANCELLED'))),
    t as (select f.* from f order by f.closed_at is not null, f.opened_at desc, f.id limit v_most)
  select (select count(*) from f), coalesce(jsonb_agg(jsonb_build_object('file_id', t.id, 'shipment_id', t.shipment_id, 'ref', t.reference || case when t.part_no > 1 then ' / ' || t.part_no else '' end, 'party', coalesce(o.legal_name_en, o.legal_name_ar), 'route', t.route, 'procedure', t.procedure,
      'use', t.use_code, 'scenario', t.export_scenario, 'from_place', t.from_place, 'to_place', t.to_place, 'closed', t.closed_at is not null, 'earlier_ref', t.earlier_ref,
      'state', case when t.closed_at is not null then 'FINISHED' when k.left_customs then 'GONE' when k.released then 'RELEASED' else 'PREPARED' end,
      'released_on', e.released_on, 'left_on', e.left_on, 'left_paper', e.left_paper, 'left_packages', k.left_packages, 'released_packages', k.released_packages,
      'why', (select b.why from ops.shipment_return b where b.shipment_id = t.shipment_id), 'return_of', (select jsonb_build_object('id', b.first_id, 'ref', y.reference) from ops.shipment_return b join public.shipments y on y.id = b.first_id where b.shipment_id = t.shipment_id),
      'declarations', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'no', d.declaration_no, 'status', d.status, 'imports', (select coalesce(jsonb_agg(coalesce(q.import_no, i.declaration_no) order by 1), '[]') from cst.declaration_original q left join cst.declaration i on i.id = q.import_id where q.export_id = d.id),
          'waits', case when p_code = 'EXF' then cst.fn_export_waits(d.id) else '[]' end,
          'lines', (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'item_code', l.item_code, 'description', l.description, 'quantity', trim_scale(l.quantity), 'uom', l.uom) order by l.line_no), '[]') from cst.declaration_line l where l.declaration_id = d.id)) order by d.created_at, d.id), '[]')
        from cst.declaration d where d.file_id = t.id and d.status <> 'CANCELLED'),
      'goods', case when p_code = 'EXT' then (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'item_code', l.item_code, 'description', l.description, 'marks', l.marks, 'uom', l.uom, 'quantity', trim_scale(l.quantity), 'open', trim_scale(cst.fn_lot_open(l)),
          'last_day', (select m.last_day from cst.fn_lot_moves(l.id) m where m.kind = 'LAST_DAY' order by m.id desc limit 1)) || cst.fn_lot_abroad(l) order by l.id), '[]') from cst.file_lot l where l.file_id = t.id and l.earlier_ref is null and cst.fn_lot_live(l)) else '[]' end,
      'taken', case when p_code in ('REX', 'RIM') then (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'item_code', l.item_code, 'description', l.description, 'marks', l.marks, 'quantity', trim_scale(m.quantity), 'uom', l.uom, 'declaration', coalesce(l.earlier_ref, (select string_agg(d.declaration_no, ', ' order by d.declaration_no) from cst.declaration d where d.file_id = l.file_id and d.status <> 'CANCELLED')), 'line', l.earlier_line, 'from', case when l.earlier_ref is null then y.reference end) order by m.id), '[]')
        from cst.file_move m join cst.file_lot l on l.id = m.lot_id join cst.customs_file c on c.id = l.file_id join public.shipments y on y.id = c.shipment_id where m.taker = t.id and m.kind = 'TAKEN' and not exists (select 1 from cst.file_move b where b.takes_back = m.id)) else '[]' end,
      'need_proof', exists (select 1 from cst.file_step q where q.code = 'IDENTITY' and t.route = any (q.routes)),
      'proofs', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'method', g.method, 'paper_no', g.paper_no, 'checked_on', g.checked_on, 'note', g.note, 'undone_why', g.undone_why, 'by', u.full_name) order by g.created_at, g.id), '[]') from cst.same_goods g left join public.users u on u.id = g.created_by where g.file_id = t.id))
    order by t.closed_at is not null, t.opened_at desc, t.id), '[]') into v_n, v_rows
  from t left join core.organizations o on o.organization_id = t.counterparty_id cross join lateral cst.fn_file_facts(t.id) k
    cross join lateral (select max(h.happened_on) filter (where h.kind = 'RELEASED') as released_on, max(h.happened_on) filter (where h.kind = 'LEFT') as left_on, (array_agg(h.reference order by h.id desc) filter (where h.kind = 'LEFT'))[1] as left_paper
      from cst.customs_file_event h where h.file_id = t.id and not exists (select 1 from cst.customs_file_event b where b.takes_back = h.id)) e;
  return jsonb_build_object('on', public.fn_module_on(v_t, p_code), 'may', ops.fn_may('DUTY', 'PREPARE'), 'today', public.fn_today(), 'files', v_rows, 'hidden', greatest(0, v_n - v_most),
    -- shipments over the border whose customs file has no route yet stand on none of these pages
    'no_route', (select count(*) from cst.customs_file c join public.shipments s on s.id = c.shipment_id join public.modules m on m.id = s.module_id where c.tenant_id = v_t and c.route is null and c.closed_at is null and not s.is_test and s.status::text not in ('CANCELLED', 'COMPLETED')
      and m.code::text = case p_code when 'RIM' then 'FIN' else 'FOU' end and not exists (select 1 from cst.declaration d where d.file_id = c.id and d.status <> 'CANCELLED')));
end $$;
revoke all on function public.fn_regime_home(text), public.fn_same_goods_save(jsonb) from public, anon;
grant execute on function public.fn_regime_home(text), public.fn_same_goods_save(jsonb) to authenticated;

-- the last day of goods abroad stands among the last days
select pg_temp.patch('cst.fn_last_days', $a$  union all select 'CLAIM', c.claim_no$a$, $b$  union all select 'ABROAD', s.reference || ' · ' || l.description, q.last_day from cst.file_lot l join cst.customs_file f on f.id = l.file_id join public.shipments s on s.id = f.shipment_id
    cross join lateral (select m.last_day from cst.fn_lot_moves(l.id) m where m.kind = 'LAST_DAY' order by m.id desc limit 1) q where l.tenant_id = p_tenant and l.account in ('EX02', 'EX03') and cst.fn_lot_live(l) and cst.fn_lot_open(l) > 0 and public.fn_module_on(p_tenant, 'EXT')
  union all select 'CLAIM', c.claim_no$b$);

-- 5. Returns over the customs border --------------------------------------------------------------------------------------------------------

-- which kind of shipment brings goods back: the border between the two sides decides, as for every shipment
create function ops.fn_return_kind(p_module text, p_crosses boolean) returns text language sql immutable set search_path to '' as $$
  select case when p_module in ('FIN', 'LIN') then case when p_crosses then 'FOU' else 'LOU' end when p_module in ('FOU', 'LOU') then case when p_crosses then 'FIN' else 'LIN' end end
$$;
-- the modules a return needs and that are off. With Customs on, a mainland organization also needs the module of the regime
create function ops.fn_return_off(p_tenant uuid, p_back text, p_site uuid) returns text[] language sql stable security definer set search_path to '' as $$
  select coalesce(array_agg(x.code order by x.nr), '{}') from (select 1 as nr, p_back as code
    union all select 2, case p_back when 'FOU' then 'REX' else 'RIM' end where p_back in ('FIN', 'FOU') and public.fn_org_module_on(p_tenant, 'CST') and coalesce((select a.area from ops.fn_area_of(p_tenant, p_tenant, p_site) a), 'DOMESTIC') = 'DOMESTIC') x
  where not public.fn_org_module_on(p_tenant, x.code)
$$;
revoke all on function ops.fn_return_kind(text, boolean), ops.fn_return_off(uuid, text, uuid) from public, anon, authenticated;

select pg_temp.patch('public.fn_shipment_goods', 'ops.fn_return_kind(m.code::text) is not null', $b$m.code::text in ('FIN', 'FOU', 'LIN', 'LOU')$b$);
select pg_temp.patch('public.fn_return_choices', $a$'back', ops.fn_return_kind(z.module), 'on', public.fn_org_module_on(v_t, ops.fn_return_kind(z.module))$a$, $b$'back', k.back, 'off', to_jsonb(k.off)$b$);
select pg_temp.patch('public.fn_return_choices', $a$'LOU') join ops.warehouse_work$a$, $b$'LOU', 'FIN', 'FOU') join ops.warehouse_work$b$);
select pg_temp.patch('public.fn_return_choices', 'from (select s.id, s.reference, m.code::text as module,', 'from (select s.id, s.reference, s.counterparty_id, s.own_site_id, m.code::text as module,');
select pg_temp.patch('public.fn_return_choices', 'order by w.done_at desc, s.id limit 100) z)', $b$order by w.done_at desc, s.id limit 100) z
      cross join lateral (select ops.fn_return_kind(z.module, case when z.counterparty_id is null then z.module in ('FIN', 'FOU') else ops.fn_crosses(v_t, z.counterparty_id, z.own_site_id) end) as back) y cross join lateral (select y.back, ops.fn_return_off(v_t, y.back, z.own_site_id) as off) k)$b$);

select pg_temp.patch('public.fn_return_start', 'v_party uuid[]; l record;', 'v_party uuid[]; v_off text[]; l record;');
select pg_temp.patch('public.fn_return_start', 'v_module := ops.fn_return_kind(v_from);', '');
select pg_temp.patch('public.fn_return_start', $a$  if v_module is null then raise exception 'A return over the customs border needs its own declaration. The app cannot do it yet.' using errcode = 'BKORD'; end if;
$a$, '');
select pg_temp.patch('public.fn_return_start', $a$  if ops.fn_crosses(v_t, v_party[1], s.own_site_id) then raise exception 'A return over the customs border needs its own declaration. The app cannot do it yet.' using errcode = 'BKORD'; end if;
$a$, $b$  v_module := ops.fn_return_kind(v_from, ops.fn_crosses(v_t, v_party[1], s.own_site_id));
  v_off := ops.fn_return_off(v_t, v_module, s.own_site_id);
  if cardinality(v_off) > 0 then raise exception '% is switched off for this organization. The Logistics Manager can switch it on in Settings.', array_to_string(v_off, ', ') using errcode = 'BKORD'; end if;
$b$);
-- the goods go the same way back
select pg_temp.patch('public.fn_return_start', $a$'own_site', s.own_site_id))$a$, $b$'own_site', s.own_site_id, 'port_of_loading', case when v_module in ('FIN', 'FOU') then s.port_of_discharge end, 'port_of_discharge', case when v_module in ('FIN', 'FOU') then s.port_of_loading end))$b$);
drop function ops.fn_return_kind(text);

-- the customs file of a return knows that goods come back and which declaration they had before; a person still chooses the route
create function cst.fn_file_of_return(p_shipment uuid) returns void language plpgsql security definer set search_path to '' as $$
declare v_refs text;
begin
  if not exists (select 1 from ops.shipment_return r where r.shipment_id = p_shipment) then return; end if;
  select left(string_agg(d.declaration_no, ', ' order by d.declaration_no), 200) into v_refs from ops.shipment_return r cross join lateral cst.fn_ship_declarations(r.first_id) d where r.shipment_id = p_shipment and d.declaration_no is not null;
  update cst.customs_file f set use_code = 'RETURN', earlier = case when v_refs is not null then true end, earlier_ref = v_refs, updated_at = now() where f.shipment_id = p_shipment and f.route is null and f.use_code is null and f.chosen_by is null;
  if found then
    update public.shipments s set export_scenario = 'ERT' from public.modules m where s.id = p_shipment and m.id = s.module_id and m.code::text = 'FOU' and s.export_scenario is null
      and exists (select 1 from cst.customs_file f where f.shipment_id = s.id and f.from_place = 'MAINLAND' and f.to_place = 'OVERSEAS');
  end if;
end $$;
create function cst.trg_file_of_return() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  perform cst.fn_file_of_return(new.shipment_id);
  return null;
end $$;
revoke all on function cst.fn_file_of_return(uuid), cst.trg_file_of_return() from public, anon, authenticated;
create trigger trg_50_customs_file after insert on ops.shipment_return for each row execute function cst.trg_file_of_return();
select pg_temp.patch('cst.fn_file_open', $a$'OPENED'); end if;$a$, $b$'OPENED'); perform cst.fn_file_of_return(s.id); end if;$b$);

select public.fn_app_change_note('Customs', 'PERMANENT EXPORTS, TEMPORARY EXPORTS, RE-EXPORTS and RE-IMPORTS are four new pages under Customs, each with a switch in the settings; permanent exports are on as long as Customs is on. They show the customs files of each kind with declarations, goods, last days and the proof that goods are the same.');
select public.fn_app_change_note('Shipments', 'RETURN OF GOODS now also works over the customs border and with zones: goods to a foreign vendor go back with an FOU, goods of a foreign customer come back with a FIN, and the customs file names the first declaration.');
