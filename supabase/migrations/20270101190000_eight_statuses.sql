-- Release 26 (docs/adr/0096): a shipment has eight statuses side by side: commercial, logistics, customs, regulatory, financial, delivery, customs
-- liability and reconciliation. Nobody types one: each follows from what people record. The Portal Super Admin renames them, and adds own
-- ones with a place and the event that sets them. The logistics status is the one of My MAP (ops.fn_map_shipments), never counted again.
set local lock_timeout = '3s';

create or replace function pg_temp.change(p_fn regprocedure, variadic p_pairs text[]) returns void
language plpgsql as $function$
declare d text := pg_get_functiondef(p_fn); i int;
begin
  for i in 1 .. cardinality(p_pairs) by 2 loop
    if length(d) - length(replace(d, p_pairs[i], '')) <> length(p_pairs[i]) then raise exception '%: % was not found once', p_fn, p_pairs[i]; end if;
    d := replace(d, p_pairs[i], p_pairs[i + 1]);
  end loop;
  execute d;
end $function$;

-- ---------- 1. the list ----------
create table ops.status_value (
  code text primary key check (code ~ '^[A-Z]{3}_[A-Z0-9_]{1,40}$'),
  area text not null check (area in ('COMMERCIAL', 'LOGISTICS', 'CUSTOMS', 'REGULATORY', 'FINANCIAL', 'DELIVERY', 'LIABILITY', 'RECONCILIATION')),
  position smallint not null,
  name text check (length(btrim(name)) between 1 and 40),
  color text check (color ~ '^#[0-9A-F]{6}$'),
  own boolean not null default false,
  after_code text,
  event_code text references md.evt (evt_code),
  updated_at timestamptz not null default now(),
  check (own = (after_code is not null and event_code is not null)),
  check (not own or name is not null)
);
create index ix_status_value_event on ops.status_value (event_code) where event_code is not null;
comment on table ops.status_value is '[Statuses of a shipment|SHIPMENTS|code|area,code,name,after_code,event_code] The values of the eight statuses of a shipment, for all organizations. Those of the app can be renamed, own ones can be added and removed. The eight logistics values stand in ops.shipment_status';
comment on column ops.status_value.name is 'Null: the standard name of the app';
comment on column ops.status_value.after_code is 'An own status stands behind this one and shows while the shipment is there';
comment on column ops.status_value.event_code is 'The event (md.evt) whose recorded date sets an own status';

insert into ops.status_value (code, area, position)
select v.code, a.area, v.n from (values
  ('COMMERCIAL', '{COM_CONFIRMED,COM_PARTLY_SHIPPED,COM_SHIPPED,COM_CANCELLED}'::text[]),
  ('CUSTOMS', '{CUS_NOT_STARTED,CUS_PREPARING,CUS_READY,CUS_SUBMITTED,CUS_REGISTERED,CUS_INSPECTION,CUS_ASSESSED,CUS_PARTLY_RELEASED,CUS_RELEASED,CUS_ON_HOLD}'),
  ('REGULATORY', '{REG_NOT_NEEDED,REG_PENDING,REG_APPROVED,REG_REFUSED,REG_EXPIRED}'),
  ('FINANCIAL', '{FIN_NOT_ASSESSED,FIN_DUTIES_PENDING,FIN_SUSPENDED,FIN_GUARANTEE,FIN_PAID,FIN_NOTHING_DUE}'),
  ('DELIVERY', '{DEL_AWAITING_RELEASE,DEL_READY,DEL_ON_THE_WAY,DEL_DELIVERED,DEL_RECEIVED}'),
  ('LIABILITY', '{LIA_NONE,LIA_OPEN,LIA_PARTLY_DISCHARGED,LIA_DISCHARGED,LIA_OVERDUE}'),
  ('RECONCILIATION', '{REC_NOT_NEEDED,REC_NOT_YET_DUE,REC_OPEN,REC_PARTLY_ALLOCATED,REC_ALLOCATED,REC_DOCUMENTS,REC_READY,REC_SUBMITTED,REC_UNDER_REVIEW,REC_INFO_REQUESTED,REC_PARTLY_APPROVED,REC_APPROVED,REC_REJECTED,REC_GUARANTEE_RELEASE,REC_REFUND,REC_DISCHARGED,REC_CLOSED}')
) a (area, codes) cross join lateral unnest(a.codes) with ordinality v (code, n);

-- read and changed only through the functions below
alter table ops.status_value enable row level security;
revoke all on ops.status_value from public, anon, authenticated;
select audit.fn_attach('ops.status_value', '{updated_at}');
select ops.fn_text_fields_add('{ops.status_value||name}');

-- for the settings of the Portal Super Admin; nobody else gets the list
create function public.fn_status_values() returns jsonb
language sql stable security definer set search_path = '' as $function$
  select jsonb_agg(jsonb_build_object('code', s.code, 'area', s.area, 'name', s.name, 'color', s.color, 'own', s.own, 'after', s.after_code, 'event', s.event_code) order by s.area, s.position, s.code) from ops.status_value s where public.is_super_admin()
$function$;

-- One area at a time: the values of the app with their name and colour, and all own ones. An own one that is left out is removed.
-- The name decides which one is meant where no code is given, so sending the same list again adds nothing.
create function public.fn_status_values_save(p_area text, p_list jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $function$
declare v ops.status_value[]; v_places text[];
begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'Only the Portal Super Admin can change this' using errcode = '42501'; end if;
  if jsonb_typeof(p_list) is distinct from 'array' or not exists (select 1 from (values ('COMMERCIAL'), ('LOGISTICS'), ('CUSTOMS'), ('REGULATORY'), ('FINANCIAL'), ('DELIVERY'), ('LIABILITY'), ('RECONCILIATION')) a (area) where a.area = p_area) then raise exception 'These are no statuses of a shipment'; end if;
  -- two people who save at the same time: one after the other
  perform pg_advisory_xact_lock(hashtextextended('ops.status_value', 0));
  v_places := case when p_area = 'LOGISTICS' then array(select s.code from ops.shipment_status s) else array(select s.code from ops.status_value s where s.area = p_area and not s.own) end;
  v := array(select row(coalesce(nullif(btrim(a.code), ''), (select s.code from ops.status_value s where s.area = p_area and s.own and lower(s.name) = lower(btrim(a.name))), 'OWN_' || upper(replace(gen_random_uuid()::text, '-', '_'))),
      p_area, a.n, nullif(btrim(a.name), ''), nullif(upper(btrim(a.color)), ''), coalesce(a.own, false), case when a.own then a.after end, case when a.own then a.event end, now())::ops.status_value
    from rows from (jsonb_to_recordset(p_list) as (code text, name text, color text, own boolean, after text, event text)) with ordinality a (code, name, color, own, after, event, n));
  if exists (select 1 from unnest(v) a where length(a.name) > 40) then raise exception 'The name of a status has at most 40 characters'; end if;
  if exists (select 1 from unnest(v) a where a.color !~ '^#[0-9A-F]{6}$') then raise exception 'This is not a colour'; end if;
  if exists (select 1 from unnest(v) a where a.own and a.name is null) then raise exception 'A status of your own needs a name'; end if;
  if exists (select 1 from unnest(v) a where a.own and (a.after_code is null or not a.after_code = any (v_places))) then raise exception 'Choose the status it stands behind'; end if;
  if exists (select 1 from unnest(v) a where a.own and not exists (select 1 from md.evt e where e.evt_code = a.event_code)) then raise exception 'Choose the event that sets the status'; end if;
  if exists (select 1 from unnest(v) a where a.name is not null group by lower(a.name) having count(*) > 1) then raise exception 'Two statuses cannot have the same name'; end if;
  if exists (select 1 from unnest(v) a where a.own group by a.after_code, a.event_code having count(*) > 1) then raise exception 'Two statuses at the same place cannot have the same event'; end if;
  if exists (select 1 from unnest(v) a group by a.code having count(*) > 1) or exists (select 1 from unnest(v) a left join ops.status_value s on s.code = a.code where s.area <> p_area or s.own <> a.own or s.code is null and (not a.own or a.code !~ '^OWN_[0-9A-F]{8}_')) then
    raise exception 'These are no statuses of a shipment';
  end if;
  delete from ops.status_value s where s.area = p_area and s.own and not exists (select 1 from unnest(v) a where a.code = s.code);
  -- the place among the values of the app never changes; own ones behind the same value stand in the order of the list
  insert into ops.status_value as s (code, area, position, name, color, own, after_code, event_code) select a.code, a.area, a.position, a.name, a.color, a.own, a.after_code, a.event_code from unnest(v) a where a.own
    on conflict (code) do update set position = excluded.position, name = excluded.name, color = excluded.color, after_code = excluded.after_code, event_code = excluded.event_code, updated_at = now()
    where (s.position, s.name, s.color, s.after_code, s.event_code) is distinct from (excluded.position, excluded.name, excluded.color, excluded.after_code, excluded.event_code);
  update ops.status_value s set name = a.name, color = a.color, updated_at = now() from unnest(v) a where a.code = s.code and not a.own and (s.name, s.color) is distinct from (a.name, a.color);
  return public.fn_status_values();
end $function$;

-- ---------- 2. the logistics status of one shipment, from the query of My MAP ----------
do $do$
declare d text := pg_get_functiondef('ops.fn_map_shipments(uuid[], text[])'::regprocedure); r record;
begin
  for r in select * from (values
    ('p_find text[] DEFAULT NULL::text[])', 'p_find text[] DEFAULT NULL::text[], p_only uuid DEFAULT NULL::uuid)'),
    ('s.loaded_on is null and s.status <> ''CANCELLED''', 's.loaded_on is null and (p_only is null and s.status <> ''CANCELLED'' or s.id = p_only)'),
    ('and case when p_find is null then s.status', 'and case when p_only is not null then true when p_find is null then s.status')) x (old, new) loop
    if length(d) - length(replace(d, r.old, '')) <> length(r.old) then raise exception 'ops.fn_map_shipments: % was not found once', r.old; end if;
    d := replace(d, r.old, r.new);
  end loop;
  drop function ops.fn_map_shipments(uuid[], text[]);
  execute d;
end $do$;
revoke all on function ops.fn_map_shipments(uuid[], text[], uuid) from public, anon, authenticated;

-- ---------- 3. how each status follows ----------
-- Of several codes the one that is furthest behind counts, with its number: "Under inspection, 1 of 3"
create function ops.fn_furthest_behind(p_codes text[]) returns jsonb
language sql stable set search_path = '' as $function$
  select jsonb_build_object('code', x.code, 'n', x.n, 'of', cardinality(p_codes)) from (
    select c.code, count(*) as n, min(s.position) as place from unnest(p_codes) c (code) join ops.status_value s on s.code = c.code group by 1 order by place limit 1) x
$function$;

-- Confirmed, partly shipped, shipped in full: every order of the shipment with what has left on any shipment
create function ops.fn_status_commercial(p_shipment uuid) returns jsonb
language sql stable set search_path = '' as $function$
  with o as (
    select k.po_id, k.so_id, coalesce(p.status::text, q.status::text) = 'cancelled' as cancelled from ops.shipment_order k left join public.purchase_orders p on p.id = k.po_id left join public.sales_orders q on q.id = k.so_id where k.shipment_id = p_shipment
  ), l as (
    select o.po_id, o.so_id, x.id, greatest(0, x.qty - x.cancelled_qty) as wanted from o join public.purchase_order_lines x on x.order_id = o.po_id
    union all select o.po_id, o.so_id, x.id, greatest(0, x.qty - x.cancelled_qty) from o join public.sales_order_lines x on x.order_id = o.so_id
  ), g as (
    select l.*, coalesce((select sum(d.quantity) from ops.shipment_line y join ops.line_departure d on d.shipment_line_id = y.id where y.po_line_id = l.id or y.so_line_id = l.id), 0) as gone from l
  ), c as (
    select case when o.cancelled then 'COM_CANCELLED' when coalesce(sum(g.gone), 0) = 0 then 'COM_CONFIRMED' when bool_or(g.gone < g.wanted) then 'COM_PARTLY_SHIPPED' else 'COM_SHIPPED' end as code
    from o left join g on g.po_id is not distinct from o.po_id and g.so_id is not distinct from o.so_id group by o.po_id, o.so_id, o.cancelled
  ) select ops.fn_furthest_behind(array_agg(c.code)) from c having count(*) > 0
$function$;

-- Every declaration, or the customs file while there is none
create function cst.fn_status_customs(p_shipment uuid) returns jsonb
language plpgsql stable set search_path = '' as $function$
declare c record; v text[]; v_looked boolean;
begin
  select * into c from cst.fn_cleared(p_shipment);
  v_looked := exists (select 1 from cst.inspection i where i.shipment_id = p_shipment and i.removed_at is null and i.result = 'OPEN');
  if not c.done and (exists (select 1 from cst.inspection i where i.shipment_id = p_shipment and i.removed_at is null and i.result = 'FAILED') or exists (select 1 from cst.customs_file f cross join lateral cst.fn_file_facts(f.id) x where f.shipment_id = p_shipment and x.holds > 0)) then
    return jsonb_build_object('code', 'CUS_ON_HOLD');
  end if;
  if c.n > 0 then
    select array_agg(case when d.status = 'RELEASED' then case when c.goods_left and c.released = c.n then 'CUS_PARTLY_RELEASED' else 'CUS_RELEASED' end when d.status in ('ASSESSED', 'PAID') then 'CUS_ASSESSED' when d.status = 'INSPECTION' or d.status = 'LODGED' and v_looked then 'CUS_INSPECTION'
        when d.status = 'LODGED' then case when d.declaration_no is null then 'CUS_SUBMITTED' else 'CUS_REGISTERED' end
        when exists (select 1 from cst.customs_file f where f.shipment_id = p_shipment and (d.file_id is null or f.id = d.file_id) and cst.fn_file_state(f) not in ('QUESTION', 'REVIEW', 'PREPARE')) then 'CUS_READY' else 'CUS_PREPARING' end) into v
      from cst.fn_ship_declarations(p_shipment) d;
  else
    select array_agg(case cst.fn_file_state(f) when 'QUESTION' then 'CUS_NOT_STARTED' when 'REVIEW' then 'CUS_PREPARING' when 'PREPARE' then 'CUS_PREPARING' when 'READY' then 'CUS_READY' when 'SUBMITTED' then 'CUS_SUBMITTED' when 'REGISTERED' then 'CUS_REGISTERED' else 'CUS_RELEASED' end) into v
      from cst.customs_file f where f.shipment_id = p_shipment;
  end if;
  return ops.fn_furthest_behind(coalesce(v, '{CUS_NOT_STARTED}'));
end $function$;

-- What the authorities say: a refusal comes first, then what ran out, then what is still asked, with the names
create function cst.fn_status_regulatory(p_shipment uuid) returns jsonb
language sql stable set search_path = '' as $function$
  with a as (
    select case when q.status = 'REFUSED' then 1 when q.status = 'GRANTED' and q.valid_until < public.fn_today() and not (select c.done from cst.fn_cleared(p_shipment) c) then 2 when q.status = 'ASKED' then 3 when q.status = 'GRANTED' then 4 end as n, coalesce(q.authority_name, q.authority) as who
      from cst.approval q where q.shipment_id = p_shipment and q.removed_at is null
    union all select case when r ->> 'until' is null then 3 else 2 end, r ->> 'code' from jsonb_array_elements(cst.fn_registers_short(p_shipment)) r
    union all select 4, null from cst.permit_use u join ops.shipment_line x on x.id = u.shipment_line_id where x.shipment_id = p_shipment and u.taken_back_at is null
  ), m as (select min(a.n) as n from a)
  select jsonb_build_object('code', case m.n when 1 then 'REG_REFUSED' when 2 then 'REG_EXPIRED' when 3 then 'REG_PENDING' when 4 then 'REG_APPROVED' else 'REG_NOT_NEEDED' end,
    'who', case when m.n < 4 then (select string_agg(distinct a.who, ', ') from a where a.n = m.n) end) from m
$function$;

-- Duties and taxes of each declaration: still to be assessed, to be paid, suspended (with or without a guarantee), paid or nothing due.
-- Customs releases nothing before it is paid, so a missing figure of the payment on a released declaration means no open duty.
create function cst.fn_status_financial(s public.shipments) returns jsonb
language sql stable set search_path = '' as $function$
  with d as materialized (select x.* from cst.fn_ship_declarations(s.id) x),
  o as materialized (select l.declaration_id, sum(z.payable) filter (where z.paid_known or d.status not in ('PAID', 'RELEASED')) as payable, sum(z.suspended + z.deferred) as later, sum(z.assessed) as assessed from cst.fn_obligations(s.tenant_id) z join cst.declaration_line l on l.id = z.line_id join d on d.id = l.declaration_id group by 1)
  select ops.fn_furthest_behind(coalesce(array_agg(case when d.status not in ('ASSESSED', 'PAID', 'RELEASED') then 'FIN_NOT_ASSESSED' when o.payable > 0 then 'FIN_DUTIES_PENDING'
      when o.later > 0 then case when exists (select 1 from cst.guarantee_move g where g.declaration_id = d.id and g.kind = 'USE' and not exists (select 1 from cst.guarantee_move r where r.reverses_id = g.id)) then 'FIN_GUARANTEE' else 'FIN_SUSPENDED' end
      when o.assessed > 0 then 'FIN_PAID' else 'FIN_NOTHING_DUE' end), '{FIN_NOT_ASSESSED}'))
  from d left join o on o.declaration_id = d.id
$function$;

-- From the release to the receipt. Goods inside the country wait for no release.
create function ops.fn_status_delivery(s public.shipments, p_logistics text) returns jsonb
language sql stable set search_path = '' as $function$
  with e as (select array_agg(x.event_code) as codes from ops.milestone x where x.shipment_id = s.id and x.actual_at is not null),
    k as (select m.code::text as flow, ops.fn_next_step(s.id) as step from public.modules m where m.id = s.module_id)
  select jsonb_build_object('code', case
    when 'RECEIVED' = any (e.codes) or exists (select 1 from ops.warehouse_work w where w.shipment_id = s.id and w.done_at is not null and k.flow in ('FIN', 'LIN')) then 'DEL_RECEIVED'
    when p_logistics = 'DELIVERED' or e.codes && '{DELIVERED,ARRIVED_SITE}' then 'DEL_DELIVERED'
    when case k.flow when 'FIN' then 'GATE_OUT' = any (e.codes) else ops.fn_shipment_left(s.id) end then 'DEL_ON_THE_WAY'
    when k.flow in ('LIN', 'LOU') or (k.step).state = 'DONE' then 'DEL_READY' else 'DEL_AWAITING_RELEASE' end) from k cross join e
$function$;

-- Goods that came in under customs control and must still be settled: each line of the import declarations with such a regime
create function cst.fn_status_liability(s public.shipments) returns jsonb
language sql stable set search_path = '' as $function$
  with l as materialized (select l.id from cst.declaration d join cst.declaration_line l on l.declaration_id = d.id where d.shipment_id = s.id and d.direction = 'IMPORT' and d.status not in ('DRAFT', 'CANCELLED') and d.regime in ('TEMP_ADMISSION', 'TEMP_IMPORT', 'FREE_ZONE', 'ECONOMIC_ZONE', 'BONDED', 'TRANSIT')),
  t as materialized (select x.line_id, x.share from cst.fn_line_settled(s.tenant_id) x where x.line_id in (select l.id from l)),
  c as (select case when coalesce(t.share, 0) >= 1 then 'LIA_DISCHARGED'
      when exists (select 1 from goods_services.custody_balance b where b.organization_uid = core.tenant_org(s.tenant_id) and b.declaration_line_id = l.id and b.balance_qty > 0 and b.deadline < public.fn_today())
        or exists (select 1 from cst.machine_stay m where m.declaration_line_id = l.id and m.removed_why is null and m.left_on is null and cst.fn_machine_until(m.id) < public.fn_today()) then 'LIA_OVERDUE'
      when t.share > 0 then 'LIA_PARTLY_DISCHARGED' else 'LIA_OPEN' end as code from l left join t on t.line_id = l.id)
  select case when count(*) = 0 then '{"code": "LIA_NONE"}' when bool_or(c.code = 'LIA_OVERDUE') then jsonb_build_object('code', 'LIA_OVERDUE', 'n', count(*) filter (where c.code = 'LIA_OVERDUE'), 'of', count(*))
    when bool_or(c.code = 'LIA_DISCHARGED') and not bool_and(c.code = 'LIA_DISCHARGED') then '{"code": "LIA_PARTLY_DISCHARGED"}' else ops.fn_furthest_behind(array_agg(c.code)) end from c
$function$;

-- The applications to customs for these goods: drawback and final release claims, and settlements. Until there is one, the liability decides.
create function cst.fn_status_reconciliation(s public.shipments, p_liability text) returns jsonb
language sql stable set search_path = '' as $function$
  with l as materialized (select l.id, d.id as declaration_id from cst.declaration d join cst.declaration_line l on l.declaration_id = d.id where d.shipment_id = s.id and d.direction = 'IMPORT' and d.status not in ('DRAFT', 'CANCELLED')),
  a as (
    select case c.status when 'DRAFT' then 'REC_OPEN' when 'REVIEW' then 'REC_ALLOCATED' when 'READY' then 'REC_READY' when 'SUBMITTED' then 'REC_SUBMITTED' when 'UNDER_REVIEW' then 'REC_UNDER_REVIEW' when 'APPEALED' then 'REC_UNDER_REVIEW' when 'INFO_REQUESTED' then 'REC_INFO_REQUESTED'
        when 'PART_APPROVED' then 'REC_PARTLY_APPROVED' when 'APPROVED' then 'REC_REFUND' when 'REJECTED' then 'REC_REJECTED' else 'REC_CLOSED' end as code
      from cst.claim c where c.tenant_id = s.tenant_id and c.status <> 'CANCELLED' and c.id in (select x.claim_id from cst.claim_line x where x.declaration_line_id in (select l.id from l))
    union all select case when q.internal <> 'APPROVED' then 'REC_OPEN' else case q.customs when 'NOT_SENT' then 'REC_READY' when 'SUBMITTED' then 'REC_SUBMITTED' when 'ACCEPTED' then 'REC_APPROVED' when 'CLOSED' then 'REC_CLOSED' else 'REC_UNDER_REVIEW' end end
      from cst.settlement q where q.line_id in (select l.id from l) and q.internal <> 'WITHDRAWN'
  )
  select case when count(*) > 0 then ops.fn_furthest_behind(array_agg(a.code))
    when p_liability = 'LIA_NONE' then jsonb_build_object('code', case when exists (select 1 from cst.drawback_entitlement e where e.line_id in (select l.id from l) and e.closed_why is null) then 'REC_NOT_YET_DUE' else 'REC_NOT_NEEDED' end)
    when p_liability = 'LIA_DISCHARGED' then jsonb_build_object('code', case when exists (select 1 from cst.guarantee_move g where g.declaration_id in (select l.declaration_id from l) and g.kind in ('USE', 'RELEASE') and not exists (select 1 from cst.guarantee_move r where r.reverses_id = g.id) group by g.guarantee_id, g.declaration_id having sum(case g.kind when 'USE' then g.amount else -g.amount end) > 0) then 'REC_GUARANTEE_RELEASE' else 'REC_DISCHARGED' end)
    when p_liability = 'LIA_OVERDUE' then '{"code": "REC_OPEN"}' when p_liability = 'LIA_PARTLY_DISCHARGED' then '{"code": "REC_PARTLY_ALLOCATED"}' else '{"code": "REC_NOT_YET_DUE"}' end from a
$function$;

-- The statuses of one shipment in the order of the page. An own status shows while the shipment stands at its place and its event is recorded.
create function public.fn_shipment_statuses_of(p_shipment uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $function$
declare s public.shipments; r jsonb; v_log text; v_lia jsonb; v_customs boolean;
begin
  select * into s from public.shipments x where x.id = p_shipment and x.tenant_id = public.current_tenant_id() and x.module_id <> all (coalesce(public.fn_my_modules_off(), '{}'));
  if s.id is null or s.is_request or not ops.fn_may('SHIPMENTS|DUTY|COST', 'SEE') then return null; end if;
  r := jsonb_build_object('COMMERCIAL', ops.fn_status_commercial(s.id));
  if s.status <> 'CANCELLED' then
    select x.status into v_log from ops.fn_map_shipments(array[s.tenant_id], null, s.id) x;
    r := r || jsonb_build_object('LOGISTICS', jsonb_build_object('code', v_log), 'DELIVERY', ops.fn_status_delivery(s, v_log));
    v_customs := (select m.code::text in ('FIN', 'FOU') from public.modules m where m.id = s.module_id) and public.fn_module_on(s.tenant_id, 'CST') and not public.fn_my_module_off('CST') and ops.fn_may('SHIPMENTS|DUTY', 'SEE');
    if v_customs then
      v_lia := cst.fn_status_liability(s);
      r := r || jsonb_build_object('CUSTOMS', cst.fn_status_customs(s.id), 'REGULATORY', cst.fn_status_regulatory(s.id), 'FINANCIAL', cst.fn_status_financial(s), 'LIABILITY', v_lia, 'RECONCILIATION', cst.fn_status_reconciliation(s, v_lia ->> 'code'));
    end if;
  end if;
  return (select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('area', a.area, 'name', coalesce(k.name, l.name), 'color', coalesce(k.color, l.color), 'own', o.own) || (r -> a.area)) order by a.n)
    from unnest('{COMMERCIAL,LOGISTICS,CUSTOMS,REGULATORY,FINANCIAL,DELIVERY,LIABILITY,RECONCILIATION}'::text[]) with ordinality a (area, n)
      left join ops.status_value k on k.code = r -> a.area ->> 'code' left join ops.shipment_status l on l.code = r -> a.area ->> 'code' and a.area = 'LOGISTICS'
      left join lateral (select jsonb_build_object('name', x.name, 'color', x.color) as own from ops.status_value x join ops.milestone e on e.shipment_id = s.id and e.event_code = x.event_code and e.actual_at is not null
        where x.own and x.area = a.area and x.after_code = r -> a.area ->> 'code' order by x.position desc limit 1) o on true
    where r -> a.area ->> 'code' is not null);
end $function$;

-- an event code that an own status uses stays as it is
select pg_temp.change('md.trg_event_code_stays()', 'old.evt_code = any (s.import || s.export || s.local))', 'old.evt_code = any (s.import || s.export || s.local)) or exists (select 1 from ops.status_value o where o.event_code = old.evt_code)');

revoke all on function public.fn_status_values(), public.fn_status_values_save(text, jsonb), public.fn_shipment_statuses_of(uuid), ops.fn_furthest_behind(text[]), ops.fn_status_commercial(uuid), ops.fn_status_delivery(public.shipments, text),
  cst.fn_status_customs(uuid), cst.fn_status_regulatory(uuid), cst.fn_status_financial(public.shipments), cst.fn_status_liability(public.shipments), cst.fn_status_reconciliation(public.shipments, text) from public, anon, authenticated;
grant execute on function public.fn_status_values(), public.fn_status_values_save(text, jsonb), public.fn_shipment_statuses_of(uuid) to authenticated;

select public.fn_app_change_note('Shipments', 'The OVERVIEW of a shipment shows eight statuses side by side: commercial, logistics, customs, regulatory, financial, delivery, customs liability and reconciliation. Nobody types one: each follows from what people record, and a click opens the tab where the work is done. Of several declarations the one furthest behind counts, with its number. Without the Customs module only commercial, logistics and delivery show. In SHIPMENT STATUS SETTINGS (page Settings) the Portal Super Admin renames every status and adds own ones, each with its place and the event that sets it.');
