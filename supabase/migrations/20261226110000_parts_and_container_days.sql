-- Release 40 (programme V7.1, section 32). An order in a zone is finished in parts, and the days of containers that are out raise the landed cost every night.
create function pg_temp.splice(f regprocedure, was text, becomes text) returns void language plpgsql as $$
declare d text := replace(pg_get_functiondef(f), chr(13), '');
begin
  if (length(d) - length(replace(d, was, ''))) <> length(was) then raise exception '% is not as expected: %', f, was; end if;
  execute replace(d, was, becomes);
end $$;

-- 1. A part of an order: a finished order of its own with the material that went into it ---------------------------------------------------------------------------
-- so the book of customs, certificates, exports, periods and the material trace count it like any other order; what is not finished stays work in progress
alter table cst.zone_order add column part_of uuid references cst.zone_order (id);
create index ix_zone_order_part_of on cst.zone_order (part_of) where part_of is not null;
comment on column cst.zone_order.part_of is 'The order this one is a delivered part of';

create function cst.fn_zone_parts(p_order uuid) returns numeric language sql stable set search_path = '' as $$
  select coalesce(sum(o.produced), 0) from cst.zone_order o where o.part_of = p_order and o.status = 'FINISHED' $$;
comment on function cst.fn_zone_parts(uuid) is 'How much of an order in a zone was delivered in parts';

create function public.fn_zone_order_part(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_t uuid := cst.fn_work_tenant('ZONES', 'PREPARE'); v_co text := core.tenant_org(v_t); o cst.zone_order; v_made numeric := nullif(p ->> 'produced', '')::numeric; v_day date := cst.fn_day(p ->> 'day');
  v_last date; v_id uuid; m record; v_left numeric; v_n integer := 0;
begin
  perform public.fn_need_module('FZN', 'EZN');
  select * into o from cst.zone_order where id = nullif(p ->> 'id', '')::uuid and tenant_id = v_t for update;
  if o.id is null then raise exception 'Order not found'; end if;
  if o.status <> 'OPEN' then raise exception 'This step is not possible now. Open the order again: it may have changed.'; end if;
  if o.part_of is not null then raise exception 'A part is not divided again. Deliver another part of its order.'; end if;
  if coalesce(v_made, 0) <= 0 then raise exception 'Quantity must be more than 0'; end if;
  select max(x.moved_on) into v_last from cst.zone_move x where x.order_id = o.id;
  if v_day < greatest(v_last, o.started_on) then raise exception 'The last movement was on %. The order cannot end before it.', greatest(v_last, o.started_on); end if;
  perform goods_services.period_open(v_co, o.regime, v_day);
  insert into cst.zone_order (tenant_id, order_no, regime, item_code, uom, planned, started_on, recipe_id, part_of, prepared_by)
    values (v_t, o.order_no || '/' || (select count(*) + 1 from cst.zone_order x where x.part_of = o.id), o.regime, o.item_code, o.uom, v_made, o.started_on, o.recipe_id, o.id, auth.uid()) returning id into v_id;
  for m in select x ->> 'item_code' as item, nullif(x ->> 'lot_no', '') as lot, sum(nullif(x ->> 'qty', '')::numeric) as q from jsonb_array_elements(coalesce(p -> 'materials', '[]')) x group by 1, 2 having coalesce(sum(nullif(x ->> 'qty', '')::numeric), 0) <> 0 loop
    select coalesce(sum(w.used), 0) into v_left from cst.fn_zone_work(v_t, current_date) w where w.order_id = o.id and w.item_code = m.item and w.lot_no is not distinct from m.lot;
    if m.q < 0 then raise exception 'Quantity must be more than 0'; end if;
    if m.q > v_left then raise exception 'Only % of % is in work', trim_scale(v_left), coalesce(m.lot, m.item) using errcode = '23514'; end if;
    -- out of the work of the order and into its part, on one day: the store never sees it
    insert into cst.zone_move (tenant_id, regime, order_id, kind, item_code, lot_no, qty, moved_on, reference)
      values (v_t, o.regime, o.id, 'RETURN', m.item, m.lot, m.q, v_day, (select x.order_no from cst.zone_order x where x.id = v_id)), (v_t, o.regime, v_id, 'ISSUE', m.item, m.lot, m.q, v_day, o.order_no);
    v_n := v_n + 1;
  end loop;
  if v_n = 0 then raise exception 'Enter the material that is in this part'; end if;
  if not exists (select 1 from cst.fn_zone_work(v_t, current_date) w where w.order_id = o.id and w.used > 0) then raise exception 'This is all the material of the order. Finish the order instead.'; end if;
  update cst.zone_order set status = 'FINISHED', produced = v_made, finished_on = v_day, finished_by = auth.uid(), updated_at = now() where id = v_id;
  return v_id;
end $$;
comment on function public.fn_zone_order_part(jsonb) is 'Delivers a part of an open order in a zone: the part is a finished order of its own, the rest stays in work';
revoke all on function public.fn_zone_order_part(jsonb), cst.fn_zone_parts(uuid) from public, anon, authenticated;
grant execute on function public.fn_zone_order_part(jsonb) to authenticated;

-- a move between an order and its part is taken back by opening the part again, never by itself
select pg_temp.splice('public.fn_zone_move_undo(bigint,text)', $a$  v_day := case$a$, $b$  if exists (select 1 from cst.zone_order o where o.part_of = m.order_id and o.order_no = m.reference and m.kind = 'RETURN') or m.kind = 'ISSUE' and exists (select 1 from cst.zone_order o join cst.zone_order w on w.id = o.part_of where o.id = m.order_id and w.order_no = m.reference) then
    raise exception 'This movement belongs to a part of the order. Open the part again and send its material back to the store.'; end if;
  v_day := case$b$);
-- the movements name the order and its part, so both keep their numbers, their product and their zone
select pg_temp.splice('public.fn_zone_order_save(jsonb)', $a$    if v_day > v_first then$a$, $b$    if v_no is distinct from o.order_no and v_no is not null and (o.part_of is not null or exists (select 1 from cst.zone_order x where x.part_of = o.id)) then raise exception 'An order that was delivered in parts keeps its number'; end if;
    if v_day > v_first then$b$);
-- what the bill of material expects of the rest
select pg_temp.splice('public.fn_zone_making()', $a$coalesce(o.produced, o.planned), o.started_on)$a$, $b$coalesce(o.produced, greatest(o.planned - cst.fn_zone_parts(o.id), 0)), o.started_on), 'in_parts', cst.fn_zone_parts(o.id), 'part_of', o.part_of$b$);

-- 2. Container days ------------------------------------------------------------------------------------------------------------------------------------------
-- Only what somebody made a cost before is counted again, with the same kind of cost, consignments and rate. One shipment that cannot be counted does not stop the others.
create function cst.fn_days_cost_run() returns integer language plpgsql security definer set search_path = '' as $$
declare r record; n integer := 0;
begin
  for r in select distinct s.tenant_id, s.id from goods_services.landed_charge c join public.shipments s on 'DAYS:' || s.id = c.source and core.tenant_org(s.tenant_id) = c.organization_uid
    where c.source like 'DAYS:%' and c.stage = 'ACCRUED' and c.reverses_id is null and not exists (select 1 from goods_services.landed_charge b where b.organization_uid = c.organization_uid and b.reverses_id = c.id) loop
    begin
      if exists (select 1 from cst.fn_days_now(r.tenant_id, r.id) d where d.unknown = 0 and d.amount is distinct from d.booked) then
        perform goods_services.fn_lcm_days_again(r.tenant_id, r.id);
        n := n + 1;
      end if;
    exception when others then raise warning 'container days of shipment %: %', r.id, sqlerrm;
    end;
  end loop;
  return n;
end $$;
comment on function cst.fn_days_cost_run() is 'Every night: counts the days of containers that are still out again and corrects the landed cost they were made part of';
revoke all on function cst.fn_days_cost_run() from public, anon, authenticated;
select cron.schedule('container-days-cost', '10 5 * * *', 'select cst.fn_days_cost_run()');

-- 3. A person whose work role only prepares never lets a guarantee change count alone, also where the organization has switched the second person off ---------------
select pg_temp.splice('public.fn_rcv_guarantee_move_save(jsonb)', $a$or not coalesce((select s.two_people from cst.compliance_setting s where s.tenant_id = v_t), true) then$a$, $b$or not coalesce((select s.two_people from cst.compliance_setting s where s.tenant_id = v_t), true) and ops.fn_may('DUTY', 'APPROVE') then$b$);

-- 4. The duty of the import lines is worked out once for a year, not again for every order: a year with 500 orders took 13 seconds -----------------------------------
select pg_temp.splice('cst.fn_year_orders(uuid,date,date)', '    tax as (select', '    tax as materialized (select');
select pg_temp.splice('cst.fn_year_orders(uuid,date,date)', '    unit as (select', '    unit as materialized (select');

select public.fn_app_change_note('Customs', 'An order in a free or economic zone can be delivered in parts: DELIVER A PART in the order, with the material that is in it. The rest stays in work.');
select public.fn_app_change_note('Landed cost', 'The days of containers that are still out raise the landed cost every night by themselves, once they were added as a cost.');
