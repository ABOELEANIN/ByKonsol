-- Landed cost, second part (owner's programme V5.0, module LCM): more ways to divide a cost, all stages of a cost from the budget to the
-- invoice, prices from contracts, container days that become a cost, and reports.
create function pg_temp.splice(f regprocedure, was text, becomes text) returns void language plpgsql as $$
declare d text := replace(pg_get_functiondef(f), chr(13), ''); -- some older functions have Windows line ends
begin
  if (length(d) - length(replace(d, was, ''))) <> length(was) then raise exception '% is not as expected: %', f, was; end if;
  execute replace(d, was, becomes);
end $$;

-- 1. How the goods are packed ---------------------------------------------------------------------------------------------------------------
create table goods_services.lot_packing (
  organization_uid core.org_uid not null,
  item_code text not null,
  lot_no text not null,
  packages numeric(18,4) check (packages > 0),
  pallets numeric(18,4) check (pallets > 0),
  order_ref text check (length(order_ref) between 1 and 100),
  updated_at timestamptz not null default now(),
  primary key (organization_uid, item_code, lot_no),
  foreign key (organization_uid, item_code, lot_no) references goods_services.lot (organization_uid, item_code, lot_no) on update cascade deferrable
);
comment on table goods_services.lot_packing is 'Packages, pallets and purchase order of received goods: what a cost can be divided by. The lot itself is never edited.';
create table goods_services.lot_container (
  organization_uid core.org_uid not null,
  item_code text not null,
  lot_no text not null,
  container_no text not null check (md.fn_iso6346_ok(container_no)),
  feet integer not null check (feet in (20, 40, 45)),
  qty numeric(28,10) not null check (qty > 0),
  primary key (organization_uid, item_code, lot_no, container_no),
  foreign key (organization_uid, item_code, lot_no) references goods_services.lot (organization_uid, item_code, lot_no) on update cascade deferrable
);
comment on table goods_services.lot_container is 'Which container brought how much of a lot. One container may hold several lots, and one lot may come in several containers.';

-- 2. Prices of contracts ----------------------------------------------------------------------------------------------------------------------
create table ops.contract_price (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id) on delete cascade,
  contract_id uuid not null references ops.contract (id) on delete cascade,
  charge_code text not null,
  basis text not null check (basis in ('CONSIGNMENT', 'CONTAINER', 'TEU', 'KG', 'M3', 'VALUE_PCT', 'CONTAINER_DAY')),
  price numeric(18,4) not null check (price > 0),
  minimum numeric(18,2) check (minimum > 0),
  port_code text references md.unl (unl_code) on update cascade,
  feet integer check (feet in (20, 40, 45)),
  free_days integer check (free_days between 0 and 365),
  updated_at timestamptz not null default now(),
  check ((basis = 'CONTAINER_DAY') = (free_days is not null)),
  check (feet is null or basis in ('CONTAINER', 'CONTAINER_DAY'))
);
comment on table ops.contract_price is 'What a contract charges for freight, clearance, insurance, storage and other work, and which kind of cost it is in the landed cost.';
create index ix_contract_price_contract on ops.contract_price (contract_id);
create index ix_contract_price_tenant on ops.contract_price (tenant_id);
create index ix_contract_price_port on ops.contract_price (port_code) where port_code is not null;

do $$
declare t text;
begin
  foreach t in array array['goods_services.lot_packing', 'goods_services.lot_container', 'ops.contract_price'] loop
    execute format('alter table %s enable row level security', t);
    execute format('revoke all on %s from public, anon, authenticated', t);
    execute format('grant select on %s to authenticated', t);
    if t like 'ops.%' then
      execute format('create policy tenant_read on %s for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()))', t);
    else
      execute format('create policy tenant_read on %s for select to authenticated using ((select core.is_platform_admin()) or organization_uid::text = any ((select core.my_company_uids())::text[]))', t);
    end if;
    execute format('create policy "managers: read" on %s as restrictive for select to authenticated using ((select public.fn_is_manager()))', t);
    perform audit.fn_attach(t::regclass, '{updated_at}');
  end loop;
end $$;

-- 3. Stages and ways to divide ------------------------------------------------------------------------------------------------------------------
alter table goods_services.charge_type add column mix jsonb;
comment on column goods_services.charge_type.mix is 'Only for the basis MIX: the ways and their shares in percent, for example 60 by weight and 40 by value.';
alter table goods_services.charge_type drop constraint charge_type_basis_check,
  add constraint charge_type_basis_check check (basis in ('VALUE', 'GROSS_WEIGHT', 'NET_WEIGHT', 'VOLUME', 'CHARGEABLE_WEIGHT', 'QUANTITY', 'PALLETS', 'PACKAGES', 'CONTAINER', 'TEU', 'ORDER', 'MIX')),
  add constraint charge_type_mix_check check ((basis is not distinct from 'MIX') = (mix is not null));
alter table goods_services.landed_charge drop constraint landed_charge_stage_check,
  add constraint landed_charge_stage_check check (stage in ('BUDGET', 'QUOTE', 'ESTIMATE', 'COMMITTED', 'ACCRUED', 'ACTUAL')),
  add column invoice_group uuid, add column source text check (source ~ '^(DAYS|PRICE):[0-9a-f-]{36}$');
alter table goods_services.landed_run drop constraint landed_run_stage_check,
  add constraint landed_run_stage_check check (stage in ('BUDGET', 'QUOTE', 'ESTIMATE', 'COMMITTED', 'ACCRUED', 'ACTUAL'));
comment on column goods_services.landed_charge.invoice_group is 'The same for the parts of one invoice over several consignments. They are taken back together.';
comment on column goods_services.landed_charge.source is 'DAYS: and the shipment whose container days it is, or PRICE: and the price of a contract it was worked out with. Empty: typed by a person.';
create index ix_landed_charge_group on goods_services.landed_charge (organization_uid, invoice_group) where invoice_group is not null;
create index ix_landed_charge_source on goods_services.landed_charge (organization_uid, source) where source is not null;

-- The more certain a stage is, the higher. Of each kind of cost the most certain stage counts.
create function goods_services.fn_stage_rank(p_stage text) returns integer language sql immutable set search_path to ''
as $$ select array_position(array['BUDGET', 'QUOTE', 'ESTIMATE', 'COMMITTED', 'ACCRUED', 'ACTUAL'], p_stage) $$;
-- 20, 40 or 45 feet from what people and papers write: 40HC, 22G1, L5G1
create function goods_services.fn_feet(p_size text) returns integer language sql immutable set search_path to ''
as $$ select case when s ~ '^L' then 45 when s ~ '^2[0-9][A-Z][0-9]$' then 20 when s ~ '^4[0-9][A-Z][0-9]$' then 40 when s ~ '^(20|40|45)' then substr(s, 1, 2)::int end from (select upper(regexp_replace(coalesce(p_size, ''), '[^A-Za-z0-9]', '', 'g'))) x (s) $$;

create function goods_services.fn_box_no(p_no text) returns text language sql immutable set search_path to ''
as $$ select upper(regexp_replace(coalesce(p_no, ''), '[^A-Za-z0-9]', '', 'g')) $$;

-- What each lot counts when a cost is divided. Empty = not known; nobody may guess it.
create function goods_services.fn_measure(p_org text, p_refs text[], p_basis text, p_vol numeric default null, p_mix jsonb default null)
returns table (consignment_ref text, item_code text, lot_no text, w numeric)
language plpgsql stable set search_path to ''
as $$
#variable_conflict use_column
begin
  if p_basis = 'MIX' then
    return query select x.consignment_ref, x.item_code, x.lot_no, case when count(x.w / nullif(x.total, 0)) = count(*) then sum(x.w / nullif(x.total, 0) * x.pct) end
      from (select m.*, (e ->> 'pct')::numeric as pct, sum(m.w) over (partition by e ->> 'basis') as total from jsonb_array_elements(p_mix) e cross join lateral goods_services.fn_measure(p_org, p_refs, e ->> 'basis') m) x
      group by x.consignment_ref, x.item_code, x.lot_no;
    return;
  end if;
  return query
  with z as (
    select l.consignment_ref, l.item_code, l.lot_no, l.qty, l.invoice_value * l.fx_rate as val, coalesce(l.qty * g.gross_weight_kg, d.gross_kg) as gross, coalesce(l.qty * g.net_weight_kg, d.net_kg) as net,
      l.qty * g.volume_m3 as m3, coalesce(p.pallets, l.pallets) as pallets, p.packages, p.order_ref
    from goods_services.lot l join goods_services.goods_services g on g.organization_uid = l.organization_uid and g.item_code = l.item_code left join cst.declaration_line d on d.id = l.declaration_line_id
    left join goods_services.lot_packing p on p.organization_uid = l.organization_uid and p.item_code = l.item_code and p.lot_no = l.lot_no
    where l.organization_uid = p_org and l.consignment_ref = any (p_refs)
  ), b as (
    -- a container or an order counts as one, and is shared by the value of the goods in it
    select x.item_code, x.lot_no, sum(x.inside / nullif(x.total, 0) * case p_basis when 'TEU' then case x.feet when 20 then 1 else 2 end else 1 end) as boxes
    from (select z.item_code, z.lot_no, c.feet, z.val * c.qty / z.qty as inside, sum(z.val * c.qty / z.qty) over (partition by c.container_no) as total
      from z join goods_services.lot_container c on c.organization_uid = p_org and c.item_code = z.item_code and c.lot_no = z.lot_no) x group by x.item_code, x.lot_no
  )
  select z.consignment_ref, z.item_code, z.lot_no, case p_basis when 'VALUE' then z.val when 'QUANTITY' then z.qty when 'PALLETS' then z.pallets when 'PACKAGES' then z.packages when 'GROSS_WEIGHT' then z.gross when 'NET_WEIGHT' then z.net
      when 'VOLUME' then z.m3 when 'CHARGEABLE_WEIGHT' then case when z.gross is not null and z.m3 is not null then greatest(z.gross, z.m3 * p_vol) end when 'CONTAINER' then b.boxes when 'TEU' then b.boxes
      when 'ORDER' then case when z.order_ref is not null then z.val / nullif(sum(z.val) over (partition by lower(z.order_ref)), 0) end end
  from z left join b on b.item_code = z.item_code and b.lot_no = z.lot_no;
end $$;

do $$
declare d text := replace(pg_get_functiondef('goods_services.allocate_landed_cost(text,text,text)'::regprocedure), chr(13), ''); a int; b int;
begin
  a := position('    -- basis quantity per lot' in d); b := position('    if exists (select 1 from unnest(w) x where x is null) then' in d);
  if a = 0 or b < a then raise exception 'allocate_landed_cost is not as expected'; end if;
  perform pg_temp.splice('goods_services.allocate_landed_cost(text,text,text)', substr(d, a, b - a), '    -- what each lot counts
    select array_agg(m.w order by m.item_code, m.lot_no) into w from goods_services.fn_measure(p_company, array[p_consignment], ct.basis, ct.volumetric_kg_per_m3, ct.mix) m;
');
  -- an assessed duty belongs to the stage of the invoice alone
  perform pg_temp.splice('goods_services.allocate_landed_cost(text,text,text)', '    else
      for c in select * from goods_services.landed_charge lc', '    elsif p_stage = ''ACTUAL'' then
      for c in select * from goods_services.landed_charge lc');
  perform pg_temp.splice('goods_services.landed_run_current(text,text,bigint,text)', '(l.stage = ''ACTUAL'') desc', 'goods_services.fn_stage_rank(l.stage) desc');
end $$;

-- One lot, each kind of cost in each stage. A cost that was taken back counts no more.
create function goods_services.fn_lot_stages(p_org text, p_item text, p_lot text)
returns table (charge_code text, stage text, amount numeric, recoverable boolean)
language sql stable set search_path to ''
as $$
  with runs as (
    select r.stage, max(r.run_id) as run_id from goods_services.landed_run r
    where r.organization_uid = p_org and r.consignment_ref = (select l.consignment_ref from goods_services.lot l where l.organization_uid = p_org and l.item_code = p_item and l.lot_no = p_lot)
    group by r.stage
  )
  select a.charge_code, r.stage, sum(a.amount_base), bool_or(a.recoverable)
  from runs r join goods_services.landed_allocation a on a.organization_uid = p_org and a.run_id = r.run_id and a.item_code = p_item and a.lot_no = p_lot
  left join goods_services.landed_charge c on c.organization_uid = a.organization_uid and c.id = a.charge_id
  where c.reverses_id is null and not exists (select 1 from goods_services.landed_charge b where b.organization_uid = a.organization_uid and b.reverses_id = a.charge_id)
  group by a.charge_code, r.stage
$$;
create or replace function goods_services.lot_landed(p_company text, p_item text, p_lot text)
returns table (charge_code text, estimate numeric, actual numeric, current_amount numeric, variance numeric, recoverable boolean, stage_used text)
language sql stable set search_path to ''
as $$
  select s.charge_code, max(s.amount) filter (where s.stage = 'ESTIMATE'), max(s.amount) filter (where s.stage = 'ACTUAL'), (array_agg(s.amount order by goods_services.fn_stage_rank(s.stage) desc))[1],
    max(s.amount) filter (where s.stage = 'ACTUAL') - coalesce(max(s.amount) filter (where s.stage = 'ESTIMATE'), 0), bool_or(s.recoverable), (array_agg(s.stage order by goods_services.fn_stage_rank(s.stage) desc))[1]
  from goods_services.fn_lot_stages(p_company, p_item, p_lot) s group by s.charge_code order by 1
$$;
select pg_temp.splice('cst.fn_lot_cost(text,text,text)', 'a.variance, goods_services.fn_treatment', 'a.variance, a.stage_used as stage,
        (select s.amount from goods_services.fn_lot_stages(p_org, p_item, p_lot) s where s.charge_code = a.charge_code and s.stage = ''BUDGET'') as budget, goods_services.fn_treatment');

-- 4. Writing a cost -----------------------------------------------------------------------------------------------------------------------------
create or replace function goods_services.fn_lcm_divide(p_org text, p_ref text, p_stage text)
returns void
language plpgsql set search_path to ''
as $$
begin
  insert into goods_services.organization_settings (organization_uid, base_currency) select p_org, c from cst.fn_base_currency(p_org) c where c is not null on conflict do nothing;
  perform goods_services.allocate_landed_cost(p_org, p_ref, p_stage);
exception
  when not_null_violation then raise exception 'The cost cannot be divided: something is not known for goods of this consignment, such as their value, weight, volume, packages, order or container. Enter it at PACKING first, or choose a kind of cost that is divided another way.';
  when division_by_zero then raise exception 'The cost cannot be divided: all goods of this consignment count 0. Choose a kind of cost that is divided another way.';
  when no_data_found then raise exception 'There is no exchange rate for this day. Enter the rate.';
end $$;

-- Adds a cost to one consignment, or divides one invoice over several of them the way its kind is divided
create function goods_services.fn_lcm_add(p_org text, p jsonb, p_source text default null)
returns bigint
language plpgsql set search_path to ''
as $$
declare v_ref text := p ->> 'consignment'; v_refs text[]; v_code text := p ->> 'charge_code'; v_stage text := p ->> 'stage'; v_amount numeric := nullif(p ->> 'amount', '')::numeric; v_cur text := upper(trim(p ->> 'currency')); v_day date := nullif(p ->> 'charge_date', '')::date;
  v_inv text := nullif(trim(p ->> 'invoice_ref'), ''); v_lot text := nullif(p ->> 'lot_no', ''); v_item text := nullif(p ->> 'item_code', ''); v_id bigint; v_new bigint; v_group uuid; ct goods_services.charge_type; w numeric[]; parts numeric[]; i int;
begin
  select array_agg(distinct x) into v_refs from (select v_ref union select jsonb_array_elements_text(coalesce(p -> 'also', '[]'))) y (x);
  if exists (select 1 from unnest(v_refs) r where not exists (select 1 from goods_services.lot z where z.organization_uid = p_org and z.consignment_ref = r)) or v_ref is null then raise exception 'Consignment not found'; end if;
  if v_lot is not null and cardinality(v_refs) > 1 then raise exception 'A cost of one lot cannot be divided over several consignments'; end if;
  if v_lot is not null and not exists (select 1 from goods_services.lot z where z.organization_uid = p_org and z.consignment_ref = v_ref and z.item_code = v_item and z.lot_no = v_lot) then raise exception 'Choose a lot of this consignment'; end if;
  if goods_services.fn_stage_rank(v_stage) is null then raise exception 'Choose a stage'; end if;
  if coalesce(v_amount, 0) = 0 then raise exception 'Enter an amount'; end if;
  if v_day is null then raise exception 'Enter the day of the cost'; end if;
  if not exists (select 1 from md.cur c where c.cur_code = v_cur) then raise exception 'Enter a currency, for example EGP'; end if;
  ct := goods_services.charge_rule(p_org, v_code, v_day);
  if ct.behaviour is distinct from 'APPORTIONED' then raise exception 'Choose a kind of cost that is valid on this day'; end if;
  if v_inv is not null and exists (select 1 from goods_services.landed_charge c where c.organization_uid = p_org and c.consignment_ref = any (v_refs) and c.charge_code = v_code and c.stage = v_stage and lower(c.invoice_ref) = lower(v_inv) and c.reverses_id is null and c.lot_no is not distinct from v_lot
      and not exists (select 1 from goods_services.landed_charge b where b.organization_uid = p_org and b.reverses_id = c.id)) then raise exception 'This invoice is already entered for this kind of cost'; end if;
  parts := array[v_amount];
  if cardinality(v_refs) > 1 then
    v_group := gen_random_uuid();
    select array_agg(x.w order by x.ref) into w from (select m.consignment_ref as ref, case when count(m.w) = count(*) then sum(m.w) end as w from goods_services.fn_measure(p_org, v_refs, ct.basis, ct.volumetric_kg_per_m3, ct.mix) m group by m.consignment_ref) x;
    select array_agg(r order by r) into v_refs from unnest(v_refs) r;
    if array_position(w, null) is not null or (select sum(x) from unnest(w) x) = 0 then raise exception 'The invoice cannot be divided over these consignments: something is not known for their goods. Enter it at PACKING first, or choose a kind of cost that is divided another way.'; end if;
    parts := goods_services.spread(v_amount, w);
  end if;
  for i in 1 .. cardinality(v_refs) loop
    continue when parts[i] = 0;
    insert into goods_services.landed_charge (organization_uid, consignment_ref, charge_code, stage, amount, currency, fx_rate, fx_date, charge_date, invoice_ref, item_code, lot_no, note, invoice_group, source)
      values (p_org, v_refs[i], v_code, v_stage, parts[i], v_cur, nullif(p ->> 'fx_rate', '')::numeric, v_day, v_day, v_inv, v_item, v_lot, nullif(trim(p ->> 'note'), ''), v_group, p_source) returning id into v_new;
    if v_id is null or v_refs[i] = v_ref then v_id := v_new; end if;
    perform goods_services.fn_lcm_divide(p_org, v_refs[i], v_stage);
  end loop;
  return v_id;
end $$;
create or replace function public.fn_lcm_charge_save(p jsonb)
returns bigint
language plpgsql security definer set search_path to ''
as $$ begin return goods_services.fn_lcm_add(core.tenant_org(cst.fn_lcm_tenant()), p); end $$;

-- Takes back a cost with the opposite amount, with all parts of its invoice
create function goods_services.fn_lcm_undo(p_org text, p_id bigint, p_reason text)
returns void
language plpgsql set search_path to ''
as $$
declare c goods_services.landed_charge; x goods_services.landed_charge;
begin
  select * into c from goods_services.landed_charge y where y.organization_uid = p_org and y.id = p_id;
  if c.id is null or c.reverses_id is not null then raise exception 'Cost not found'; end if;
  if nullif(trim(p_reason), '') is null then raise exception 'Enter the reason'; end if;
  if exists (select 1 from goods_services.landed_charge b where b.organization_uid = p_org and b.reverses_id = c.id) then raise exception 'This cost was already taken back'; end if;
  for x in select * from goods_services.landed_charge y where y.organization_uid = p_org and y.reverses_id is null and (y.id = c.id or y.invoice_group = c.invoice_group) order by y.id loop
    insert into goods_services.landed_charge (organization_uid, consignment_ref, charge_code, stage, amount, currency, fx_rate, fx_date, charge_date, partner_uid, invoice_ref, item_code, lot_no, reverses_id, note)
      values (p_org, x.consignment_ref, x.charge_code, x.stage, -x.amount, x.currency, x.fx_rate, x.fx_date, x.charge_date, x.partner_uid, x.invoice_ref, x.item_code, x.lot_no, x.id, trim(p_reason));
    perform goods_services.fn_lcm_divide(p_org, x.consignment_ref, x.stage);
  end loop;
end $$;
create or replace function public.fn_lcm_charge_reverse(p_id bigint, p_reason text)
returns void
language plpgsql security definer set search_path to ''
as $$ begin perform goods_services.fn_lcm_undo(core.tenant_org(cst.fn_lcm_tenant()), p_id, p_reason); end $$;

create or replace function public.fn_lcm_type_save(p jsonb)
returns void
language plpgsql security definer set search_path to ''
as $$
declare v_co text := core.tenant_org(cst.fn_lcm_tenant()); v_code text := upper(trim(p ->> 'charge_code')); v_name text := nullif(trim(p ->> 'name'), ''); v_basis text := p ->> 'basis'; v_how text := p ->> 'treatment';
  v_vol numeric := case when p ->> 'basis' = 'CHARGEABLE_WEIGHT' then nullif(p ->> 'volumetric', '')::numeric end; v_from date := nullif(p ->> 'effective_from', '')::date; v_mix jsonb; o goods_services.charge_type;
begin
  if coalesce(v_code, '') !~ '^[A-Z][A-Z0-9_]{1,19}$' then raise exception 'The code has 2 to 20 letters, digits or _ and begins with a letter'; end if;
  if v_name is null then raise exception 'Enter a name'; end if;
  if v_from is null then raise exception 'Enter the first day'; end if;
  if v_basis = 'CHARGEABLE_WEIGHT' and coalesce(v_vol, 0) <= 0 then raise exception 'Enter how many kg one cubic metre counts'; end if;
  if v_basis = 'MIX' then
    select jsonb_agg(jsonb_build_object('basis', e ->> 'basis', 'pct', (e ->> 'pct')::numeric) order by e ->> 'basis') into v_mix from jsonb_array_elements(coalesce(p -> 'mix', '[]')) e where nullif(e ->> 'pct', '') is not null;
    if exists (select 1 from jsonb_array_elements(v_mix) e where coalesce(e ->> 'basis', '') not in ('VALUE', 'GROSS_WEIGHT', 'NET_WEIGHT', 'VOLUME', 'QUANTITY', 'PALLETS', 'PACKAGES', 'CONTAINER', 'TEU', 'ORDER') or (e ->> 'pct')::numeric <= 0)
      or (select count(distinct e ->> 'basis') <> count(*) from jsonb_array_elements(v_mix) e) then raise exception 'Choose each way of a mix once, with a share above 0'; end if;
    if coalesce(jsonb_array_length(v_mix), 0) < 2 or (select sum((e ->> 'pct')::numeric) from jsonb_array_elements(v_mix) e) <> 100 then raise exception 'A mix has at least two ways, and their shares make 100 %%'; end if;
  end if;
  select * into o from goods_services.charge_type t where t.organization_uid = v_co and t.charge_code = v_code order by t.effective_from desc limit 1 for update;
  if o.behaviour = 'SPECIFIC' then raise exception 'This code belongs to the duty. Choose another one.'; end if;
  if o.charge_code is null then
    insert into goods_services.charge_type (organization_uid, charge_code, name_ar, name_en, behaviour, basis, treatment, recoverable, volumetric_kg_per_m3, mix, effective_from)
      values (v_co, v_code, v_name, v_name, 'APPORTIONED', v_basis, v_how, v_how = 'RECOVERABLE', v_vol, v_mix, v_from);
  elsif exists (select 1 from goods_services.landed_charge c where c.organization_uid = v_co and c.charge_code = v_code) and (o.basis, o.treatment, o.effective_from, coalesce(o.volumetric_kg_per_m3, 0), coalesce(o.mix, '[]')) is distinct from (v_basis, v_how, v_from, coalesce(v_vol, 0), coalesce(v_mix, '[]')) then
    raise exception 'This kind of cost is in use: only its name can be changed. Add a new kind for another way to divide or to treat it.';
  else
    update goods_services.charge_type set name_en = v_name, basis = v_basis, treatment = v_how, recoverable = (v_how = 'RECOVERABLE'), volumetric_kg_per_m3 = v_vol, mix = v_mix, effective_from = v_from where organization_uid = v_co and charge_code = v_code and effective_from = o.effective_from;
  end if;
end $$;

-- How a lot is packed. Costs that were divided before are divided again with it.
create function public.fn_lcm_packing_save(p jsonb)
returns void
language plpgsql security definer set search_path to ''
as $$
declare v_co text := core.tenant_org(cst.fn_lcm_tenant()); z goods_services.lot; v_sum numeric;
begin
  select * into z from goods_services.lot l where l.organization_uid = v_co and l.item_code = p ->> 'item_code' and l.lot_no = p ->> 'lot_no' for update;
  if z.lot_no is null then raise exception 'Choose a lot of this consignment'; end if;
  if least(nullif(p ->> 'packages', '')::numeric, nullif(p ->> 'pallets', '')::numeric) <= 0 then raise exception 'Enter a number above 0'; end if;
  if exists (select 1 from jsonb_array_elements(coalesce(p -> 'containers', '[]')) e where not coalesce(md.fn_iso6346_ok(goods_services.fn_box_no(e ->> 'container_no')), false)) then raise exception 'This is not a valid container number: four letters and seven digits, the last one is a check digit'; end if;
  if exists (select 1 from jsonb_array_elements(coalesce(p -> 'containers', '[]')) e where goods_services.fn_feet(e ->> 'feet') is null) then raise exception 'Choose the size of each container'; end if;
  if exists (select 1 from jsonb_array_elements(coalesce(p -> 'containers', '[]')) e group by goods_services.fn_box_no(e ->> 'container_no') having count(*) > 1) then raise exception 'A container is in the list twice'; end if;
  if exists (select 1 from jsonb_array_elements(p -> 'containers') e join goods_services.lot_container c on c.organization_uid = v_co and c.container_no = goods_services.fn_box_no(e ->> 'container_no') and (c.item_code, c.lot_no) <> (z.item_code, z.lot_no) and c.feet <> goods_services.fn_feet(e ->> 'feet')
      join goods_services.lot l on l.organization_uid = v_co and l.item_code = c.item_code and l.lot_no = c.lot_no and l.consignment_ref = z.consignment_ref) then raise exception 'Other goods of this consignment name this container with another size'; end if;
  select sum(coalesce(nullif(e ->> 'qty', '')::numeric, 0)) into v_sum from jsonb_array_elements(coalesce(p -> 'containers', '[]')) e;
  if v_sum <> z.qty or exists (select 1 from jsonb_array_elements(coalesce(p -> 'containers', '[]')) e where coalesce(nullif(e ->> 'qty', '')::numeric, 0) <= 0) then raise exception 'The containers hold % of %. Enter what is in each of them.', trim_scale(v_sum), trim_scale(z.qty); end if;
  insert into goods_services.lot_packing as k (organization_uid, item_code, lot_no, packages, pallets, order_ref) values (v_co, z.item_code, z.lot_no, nullif(p ->> 'packages', '')::numeric, nullif(p ->> 'pallets', '')::numeric, nullif(trim(p ->> 'order_ref'), ''))
    on conflict (organization_uid, item_code, lot_no) do update set packages = excluded.packages, pallets = excluded.pallets, order_ref = excluded.order_ref, updated_at = now();
  delete from goods_services.lot_container c where c.organization_uid = v_co and c.item_code = z.item_code and c.lot_no = z.lot_no;
  insert into goods_services.lot_container (organization_uid, item_code, lot_no, container_no, feet, qty)
    select v_co, z.item_code, z.lot_no, goods_services.fn_box_no(e ->> 'container_no'), goods_services.fn_feet(e ->> 'feet'), (e ->> 'qty')::numeric from jsonb_array_elements(coalesce(p -> 'containers', '[]')) e;
  if exists (select 1 from goods_services.landed_charge c where c.organization_uid = v_co and c.consignment_ref = z.consignment_ref) then perform public.fn_lcm_recalculate(z.consignment_ref); end if;
end $$;

-- 5. Container days as a cost ---------------------------------------------------------------------------------------------------------------------
-- The cost of the days that is in the landed cost now, and the one that is right today
create function cst.fn_days_now(p_tenant uuid, p_shipment uuid)
returns table (amount numeric, currency text, running boolean, unknown bigint, booked numeric, booked_stage text, booked_code text, fx_rate numeric, refs text[], charge_id bigint)
language sql stable set search_path to ''
as $$
  select u.amount, u.currency, u.running, u.unknown, b.amount, b.stage, b.charge_code, b.fx_rate, b.refs, b.id
  from (select round(sum(f.amount), 2) as amount, max(f.currency) filter (where f.amount is not null) as currency, coalesce(bool_or(f.running), false) as running,
      count(*) filter (where f.amount is null or f.currency is null) + case when count(distinct f.currency) > 1 then 1 else 0 end as unknown from ops.fn_unit_days(p_shipment) f) u
  left join lateral (select sum(c.amount) as amount, max(c.stage) as stage, max(c.charge_code) as charge_code, max(c.fx_rate) as fx_rate, array_agg(c.consignment_ref order by c.consignment_ref) as refs, max(c.id) as id
    from goods_services.landed_charge c where c.organization_uid = core.tenant_org(p_tenant) and c.source = 'DAYS:' || p_shipment and c.reverses_id is null
      and not exists (select 1 from goods_services.landed_charge r where r.organization_uid = c.organization_uid and r.reverses_id = c.id) having count(*) > 0) b on true
$$;
create function goods_services.fn_lcm_days_book(p_tenant uuid, p_shipment uuid, p_refs text[], p_code text, p_fx numeric)
returns bigint
language plpgsql set search_path to ''
as $$
declare v_co text := core.tenant_org(p_tenant); n record; v_stage text;
begin
  perform pg_advisory_xact_lock(hashtextextended('lcm-days' || p_shipment, 0));
  select * into n from cst.fn_days_now(p_tenant, p_shipment);
  if n.unknown > 0 then raise exception 'The days cannot be counted yet: a container has no arrival, free days or price, or the prices are in several currencies'; end if;
  -- while a container is out the amount still grows
  v_stage := case when n.running then 'ACCRUED' else 'ACTUAL' end;
  if n.charge_id is not null then
    if (n.booked, n.booked_stage, n.booked_code, n.refs) is not distinct from (n.amount, v_stage, p_code, (select array_agg(r order by r) from unnest(p_refs) r)) then return n.charge_id; end if;
    perform goods_services.fn_lcm_undo(v_co, n.charge_id, 'Container days were counted again');
  elsif coalesce(n.amount, 0) = 0 then raise exception 'No container of this shipment costs anything yet'; end if;
  if coalesce(n.amount, 0) = 0 then return null; end if;
  return goods_services.fn_lcm_add(v_co, jsonb_build_object('consignment', p_refs[1], 'also', to_jsonb(p_refs), 'charge_code', p_code, 'stage', v_stage, 'amount', n.amount, 'currency', n.currency, 'fx_rate', p_fx, 'charge_date', current_date), 'DAYS:' || p_shipment);
end $$;
create function public.fn_lcm_days_save(p jsonb)
returns bigint
language plpgsql security definer set search_path to ''
as $$
declare v_t uuid := cst.fn_lcm_tenant(); v_ship uuid := nullif(p ->> 'shipment', '')::uuid; v_refs text[] := array(select jsonb_array_elements_text(coalesce(p -> 'consignments', '[]')));
begin
  if not exists (select 1 from public.shipments s where s.id = v_ship and s.tenant_id = v_t) then raise exception 'Shipment not found'; end if;
  if cardinality(v_refs) = 0 then raise exception 'Choose the consignment that carries this cost'; end if;
  return goods_services.fn_lcm_days_book(v_t, v_ship, v_refs, p ->> 'charge_code', nullif(p ->> 'fx_rate', '')::numeric);
end $$;
-- A container that was saved again corrects the cost that is already there. While its days cannot be counted the old cost stays and the page says so.
create function goods_services.fn_lcm_days_again(p_tenant uuid, p_shipment uuid)
returns void
language plpgsql set search_path to ''
as $$
declare n record;
begin
  select * into n from cst.fn_days_now(p_tenant, p_shipment);
  if n.charge_id is not null and n.unknown = 0 then perform goods_services.fn_lcm_days_book(p_tenant, p_shipment, n.refs, n.booked_code, n.fx_rate); end if;
end $$;
do $$ begin
  perform pg_temp.splice('public.fn_lcm_unit_save(jsonb)', '  return v_id;', '  perform goods_services.fn_lcm_days_again(v_t, v_ship);
  return v_id;');
  perform pg_temp.splice('public.fn_lcm_units(uuid)', '''unknown'', (select count(*) from d', '''booked'', (select case when n.charge_id is not null then jsonb_build_object(''charge_code'', n.booked_code, ''stage'', n.booked_stage, ''amount'', n.booked, ''consignments'', to_jsonb(n.refs), ''current'', n.booked = coalesce(n.amount, 0) and n.unknown = 0 and (n.booked_stage = ''ACCRUED'') = n.running) end from cst.fn_days_now(v_t, p_shipment) n),
      ''unknown'', (select count(*) from d');
end $$;

-- 6. Prices of contracts as a cost --------------------------------------------------------------------------------------------------------------
create function public.fn_lcm_price_save(p jsonb)
returns uuid
language plpgsql security definer set search_path to ''
as $$
declare v_t uuid := cst.fn_lcm_tenant(); v_co text := core.tenant_org(v_t); v_id uuid := nullif(p ->> 'id', '')::uuid; k ops.contract; v_basis text := p ->> 'basis'; v_price numeric := nullif(p ->> 'price', '')::numeric; v_min numeric := nullif(p ->> 'minimum', '')::numeric; v_port text := nullif(upper(trim(p ->> 'port_code')), '');
  v_free int := case when p ->> 'basis' = 'CONTAINER_DAY' then nullif(p ->> 'free_days', '')::int end; v_feet int := case when p ->> 'basis' in ('CONTAINER', 'CONTAINER_DAY') then goods_services.fn_feet(p ->> 'feet') end;
begin
  select * into k from ops.contract c where c.id = nullif(p ->> 'contract_id', '')::uuid and (c.tenant_id = v_t or c.tenant_id is null);
  if k.id is null then raise exception 'Contract not found'; end if;
  if not exists (select 1 from goods_services.charge_type t where t.organization_uid = v_co and t.charge_code = p ->> 'charge_code' and t.behaviour = 'APPORTIONED') then raise exception 'Choose a kind of cost'; end if;
  if coalesce(v_basis, '') not in ('CONSIGNMENT', 'CONTAINER', 'TEU', 'KG', 'M3', 'VALUE_PCT', 'CONTAINER_DAY') then raise exception 'Choose what the price is for'; end if;
  if coalesce(v_price, 0) <= 0 or v_min <= 0 then raise exception 'Enter a price above 0'; end if;
  if v_basis = 'CONTAINER_DAY' and (v_free is null or v_free not between 0 and 365) then raise exception 'Free days must be between 0 and 365'; end if;
  if v_basis = 'VALUE_PCT' and v_min is not null and k.currency is distinct from cst.fn_base_currency(v_co) then raise exception 'A percentage has a lowest amount only when the contract is in the currency of your organization'; end if;
  if v_port is not null and not exists (select 1 from md.unl u where u.unl_code = v_port) then raise exception 'This port code does not exist'; end if;
  if v_id is null then
    insert into ops.contract_price (tenant_id, contract_id, charge_code, basis, price, minimum, port_code, feet, free_days) values (v_t, k.id, p ->> 'charge_code', v_basis, v_price, v_min, v_port, v_feet, v_free) returning id into v_id;
  else
    update ops.contract_price set contract_id = k.id, charge_code = p ->> 'charge_code', basis = v_basis, price = v_price, minimum = v_min, port_code = v_port, feet = v_feet, free_days = v_free, updated_at = now() where id = v_id and tenant_id = v_t;
    if not found then raise exception 'Price not found'; end if;
  end if;
  return v_id;
end $$;
-- Costs that were worked out with the price stay: they carry their own amount
create function public.fn_lcm_price_delete(p_id uuid)
returns void
language plpgsql security definer set search_path to ''
as $$
declare v_t uuid := cst.fn_lcm_tenant();
begin
  delete from ops.contract_price x where x.id = p_id and x.tenant_id = v_t;
  if not found then raise exception 'Price not found'; end if;
end $$;

-- What the contracts that were valid when the goods came ask for this consignment. Without an amount: what is not known.
create function cst.fn_price_offers(p_tenant uuid, p_ref text)
returns table (price_id uuid, charge_code text, contract text, basis text, price numeric, units numeric, amount numeric, currency text, running boolean, booked numeric, booked_stage text, charge_id bigint)
language sql stable set search_path to ''
as $$
  with o as (select core.tenant_org(p_tenant) as org),
  g as (select min(z.received_on) as day, sum(z.invoice_value * z.fx_rate) as val, count(*) filter (where z.invoice_value is null) as no_val from goods_services.lot z, o where z.organization_uid = o.org and z.consignment_ref = p_ref),
  s as (select distinct d.shipment_id as id from goods_services.lot z join cst.declaration_line l on l.id = z.declaration_line_id join cst.declaration d on d.id = l.declaration_id, o where z.organization_uid = o.org and z.consignment_ref = p_ref and d.shipment_id is not null),
  packed as (select c.container_no as no, max(c.feet) as feet from goods_services.lot_container c join goods_services.lot z on z.organization_uid = c.organization_uid and z.item_code = c.item_code and z.lot_no = c.lot_no, o where z.organization_uid = o.org and z.consignment_ref = p_ref group by c.container_no),
  named as (select u.container_no as no, goods_services.fn_feet(u.size_type) as feet, f.arrived_on, u.left_on from s cross join lateral ops.fn_unit_days(s.id) f join ops.consignment_unit u on u.id = f.unit_id),
  -- the containers the goods were packed in, else the ones of the shipment
  box as (select k.no, k.feet, n.arrived_on, n.left_on from packed k left join named n on n.no = k.no union all select n.no, n.feet, n.arrived_on, n.left_on from named n where not exists (select 1 from packed)),
  m as (select x.b as basis, case when count(w.w) = count(*) then sum(w.w) end as n from (values ('KG', 'GROSS_WEIGHT'), ('M3', 'VOLUME')) x (b, how), o cross join lateral goods_services.fn_measure(o.org, array[p_ref], x.how) w group by x.b)
  select p.id, p.charge_code, concat_ws(' ', c.party_name, c.contract_no), p.basis, p.price, q.n, case when q.n = 0 then 0 else round(greatest(q.n * p.price, p.minimum), 2) end, case when p.basis = 'VALUE_PCT' then cst.fn_base_currency(o.org) else c.currency end,
    p.basis = 'CONTAINER_DAY' and exists (select 1 from box b where b.left_on is null), b.amount, b.stage, b.id
  from o cross join g join ops.contract_price p on p.tenant_id = p_tenant join ops.contract c on c.id = p.contract_id and g.day >= c.valid_from and (c.valid_to is null or g.day <= c.valid_to)
  cross join lateral (select case p.basis when 'CONSIGNMENT' then 1 when 'VALUE_PCT' then case when g.no_val = 0 then g.val / 100 end when 'KG' then (select m.n from m where m.basis = 'KG') when 'M3' then (select m.n from m where m.basis = 'M3')
    when 'TEU' then (select case when count(b.feet) = count(*) then sum(case b.feet when 20 then 1 else 2 end) end from box b)
    when 'CONTAINER' then (select case when count(*) > 0 and (p.feet is null or count(b.feet) = count(*)) then count(*) filter (where p.feet is null or b.feet = p.feet) end from box b)
    else (select case when count(*) > 0 and count(b.arrived_on) = count(*) and (p.feet is null or count(b.feet) = count(*)) then coalesce(sum(greatest(coalesce(b.left_on, current_date) - b.arrived_on - p.free_days, 0)) filter (where p.feet is null or b.feet = p.feet), 0) end from box b) end as n) q
  left join lateral (select h.amount, h.stage, h.id from goods_services.landed_charge h where h.organization_uid = o.org and h.consignment_ref = p_ref and h.source = 'PRICE:' || p.id and h.reverses_id is null
    and not exists (select 1 from goods_services.landed_charge r where r.organization_uid = h.organization_uid and r.reverses_id = h.id) order by h.id desc limit 1) b on true
  where p.port_code is null or exists (select 1 from s join public.shipments t on t.id = s.id where t.port_of_discharge = p.port_code)
$$;
create function public.fn_lcm_price_use(p jsonb)
returns bigint
language plpgsql security definer set search_path to ''
as $$
declare v_t uuid := cst.fn_lcm_tenant(); v_co text := core.tenant_org(v_t); v_stage text := coalesce(nullif(p ->> 'stage', ''), 'ESTIMATE'); n record;
begin
  perform pg_advisory_xact_lock(hashtextextended('lcm-price' || (p ->> 'price_id') || (p ->> 'consignment'), 0));
  select * into n from cst.fn_price_offers(v_t, p ->> 'consignment') f where f.price_id = nullif(p ->> 'price_id', '')::uuid;
  if n.price_id is null then raise exception 'Price not found'; end if;
  if v_stage = 'ACTUAL' then raise exception 'A price of a contract is no invoice. Enter the invoice as an actual cost.'; end if;
  if n.amount is null then raise exception 'This price cannot be worked out yet: the weight, volume, value or containers of the goods are not known'; end if;
  if n.amount = 0 then raise exception 'This price costs nothing here'; end if;
  if n.charge_id is not null then
    if (n.booked, n.booked_stage) = (n.amount, v_stage) then return n.charge_id; end if;
    perform goods_services.fn_lcm_undo(v_co, n.charge_id, 'The price was worked out again');
  end if;
  return goods_services.fn_lcm_add(v_co, jsonb_build_object('consignment', p ->> 'consignment', 'charge_code', n.charge_code, 'stage', v_stage, 'amount', n.amount, 'currency', n.currency, 'fx_rate', nullif(p ->> 'fx_rate', ''), 'charge_date', current_date, 'note', n.contract), 'PRICE:' || n.price_id);
end $$;

-- 7. Reading --------------------------------------------------------------------------------------------------------------------------------------
do $$ begin
  perform pg_temp.splice('public.fn_lcm_home()', '''volumetric'', t.volumetric_kg_per_m3,', '''volumetric'', t.volumetric_kg_per_m3, ''mix'', t.mix,');
  perform pg_temp.splice('public.fn_lcm_home()', '''shipments'', coalesce(', '''contracts'', coalesce((select jsonb_agg(jsonb_build_object(''id'', c.id, ''name'', concat_ws('' '', c.party_name, c.contract_no), ''currency'', c.currency, ''valid_to'', c.valid_to) order by c.party_name, c.valid_from desc) from ops.contract c where c.tenant_id = v_t or c.tenant_id is null), ''[]''),
    ''prices'', coalesce((select jsonb_agg(to_jsonb(x) - ''tenant_id'' - ''updated_at'' || jsonb_build_object(''contract'', concat_ws('' '', c.party_name, c.contract_no), ''currency'', case when x.basis <> ''VALUE_PCT'' then c.currency end) order by x.charge_code, c.party_name, x.id) from ops.contract_price x join ops.contract c on c.id = x.contract_id where x.tenant_id = v_t), ''[]''),
    ''shipments'', coalesce(');
  perform pg_temp.splice('public.fn_lcm_file(text)', 'jsonb_agg(cst.fn_lot_cost(v_co, z.item_code, z.lot_no) order by', 'jsonb_agg(cst.fn_lot_cost(v_co, z.item_code, z.lot_no) || jsonb_build_object(''packing'', (select jsonb_build_object(''packages'', k.packages, ''pallets'', k.pallets, ''order_ref'', k.order_ref) from goods_services.lot_packing k where k.organization_uid = v_co and k.item_code = z.item_code and k.lot_no = z.lot_no),
      ''containers'', coalesce((select jsonb_agg(jsonb_build_object(''container_no'', b.container_no, ''feet'', b.feet, ''qty'', b.qty) order by b.container_no) from goods_services.lot_container b where b.organization_uid = v_co and b.item_code = z.item_code and b.lot_no = z.lot_no), ''[]'')) order by');
  perform pg_temp.splice('public.fn_lcm_file(text)', '''reversed'', b.id is not null', '''source'', split_part(h.source, '':'', 1), ''also'', (select count(*) from goods_services.landed_charge g where g.organization_uid = v_co and g.invoice_group = h.invoice_group and g.id <> h.id), ''reversed'', b.id is not null');
  perform pg_temp.splice('public.fn_lcm_file(text)', '''shipments'', coalesce(', '''offers'', coalesce((select jsonb_agg(to_jsonb(f) order by f.charge_code, f.contract) from cst.fn_price_offers(v_t, p_consignment) f), ''[]''),
    ''shipments'', coalesce(');
  perform pg_temp.splice('public.fn_app_tables(text)', '    (''goods_services.landed_run'',', '    (''goods_services.lot_packing'', ''Packing of received goods'', ''Goods & Services'', ''item_code'', ''lot_no,packages,pallets,order_ref''),
    (''goods_services.lot_container'', ''Containers of received goods'', ''Goods & Services'', ''item_code'', ''lot_no,container_no,feet,qty''),
    (''ops.contract_price'', ''Prices of contracts'', ''Finance'', ''charge_code'', ''basis,price,minimum''),
    (''goods_services.landed_run'',');
end $$;

-- Every lot that was received between two days, with what the reports add up: the page groups it
create function public.fn_lcm_report(p_from date, p_to date)
returns jsonb
language plpgsql stable security definer set search_path to ''
as $$
declare v_t uuid := public.current_tenant_id(); v_co text;
begin
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not public.fn_is_manager() then raise exception 'This page is for the Logistics Manager and admins.' using errcode = '42501'; end if;
  if p_from is null or p_to is null or p_to < p_from then raise exception 'Choose the first and the last day'; end if;
  v_co := core.tenant_org(v_t);
  if (select count(*) from goods_services.lot z where z.organization_uid = v_co and z.consignment_ref is not null and z.lot_source <> 'PRODUCTION' and z.received_on between p_from and p_to) > 2000 then raise exception 'More than 2,000 lots were received in this time. Choose fewer days.'; end if;
  return (with z as materialized (
      select l.item_code, l.lot_no, l.consignment_ref, l.received_on, l.origin_country, l.site_code, l.partner_uid, l.declaration_line_id, cst.fn_lot_cost(v_co, l.item_code, l.lot_no) as c
      from goods_services.lot l where l.organization_uid = v_co and l.consignment_ref is not null and l.lot_source <> 'PRODUCTION' and l.received_on between p_from and p_to),
    r as (select array_agg(distinct z.consignment_ref) as refs from z),
    m as (select w.item_code, w.lot_no, max(w.w) filter (where x.b = 'GROSS_WEIGHT') as kg, max(w.w) filter (where x.b = 'VOLUME') as m3, max(w.w) filter (where x.b = 'CONTAINER') as boxes, max(w.w) filter (where x.b = 'TEU') as teu
      from r, unnest(array['GROSS_WEIGHT', 'VOLUME', 'CONTAINER', 'TEU']) x (b) cross join lateral goods_services.fn_measure(v_co, r.refs, x.b) w group by w.item_code, w.lot_no),
    y as (select z.consignment_ref as consignment, z.item_code, z.lot_no, z.received_on, z.origin_country as origin, coalesce(t.name_en, t.name_ar) as destination, s.reference as shipment, s.incoterm::text as incoterm, coalesce(o.legal_name_en, o.trade_name_en, o.legal_name_ar) as supplier,
        m.kg, m.m3, m.boxes, m.teu, (z.c ->> 'goods')::numeric as goods, (z.c ->> 'total')::numeric as total, (z.c -> 'duty' ->> 'amount')::numeric as duty, z.c -> 'duty' ->> 'state' as duty_state, k.cost, k.budget, k.estimate, k.actual, k.accrued, k.kinds
      from z join m on m.item_code = z.item_code and m.lot_no = z.lot_no left join goods_services.site t on t.organization_uid = v_co and t.site_code = z.site_code
      left join cst.declaration_line l on l.id = z.declaration_line_id left join cst.declaration d on d.id = l.declaration_id left join public.shipments s on s.id = d.shipment_id left join cst.acid a on a.id = d.acid_id
      left join core.organizations o on o.org_uid::text = coalesce(z.partner_uid::text, a.exporter_org_uid::text)
      -- the logistics cost: costs of the goods and of the period, without taxes that come back and what is already in the value
      cross join lateral (select coalesce(sum((e ->> 'amount')::numeric), 0) as cost, sum((e ->> 'budget')::numeric) as budget, sum((e ->> 'estimate')::numeric) as estimate, sum((e ->> 'actual')::numeric) as actual,
          sum((e ->> 'amount')::numeric) filter (where e ->> 'stage' = 'ACCRUED') as accrued, count(*) as kinds from jsonb_array_elements(z.c -> 'charges') e where e ->> 'treatment' in ('STOCK', 'EXPENSE')) k)
    select jsonb_build_object('from', p_from, 'to', p_to, 'currency', cst.fn_base_currency(v_co), 'lots', coalesce(jsonb_agg(to_jsonb(y) order by y.received_on, y.consignment, y.lot_no, y.item_code), '[]')) from y);
end $$;

-- 8. Rights ---------------------------------------------------------------------------------------------------------------------------------------
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where (n.nspname = 'cst' and p.proname in ('fn_days_now', 'fn_price_offers')) or (n.nspname = 'goods_services' and p.proname in ('fn_stage_rank', 'fn_feet', 'fn_box_no', 'fn_measure', 'fn_lot_stages', 'fn_lcm_add', 'fn_lcm_undo', 'fn_lcm_days_book', 'fn_lcm_days_again'))
        or (n.nspname = 'public' and p.proname in ('fn_lcm_packing_save', 'fn_lcm_days_save', 'fn_lcm_price_save', 'fn_lcm_price_delete', 'fn_lcm_price_use', 'fn_lcm_report')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    if f::text ~ '^(public\.)?fn_lcm_|fn_stage_rank|fn_lot_stages|fn_measure' then execute format('grant execute on function %s to authenticated, service_role', f); end if;
  end loop;
end $$;
