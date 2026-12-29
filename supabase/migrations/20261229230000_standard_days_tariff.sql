-- The standard tariff of demurrage and storage for every FCL container of an import (owner, 29 December 2026; docs/adr/0067). It counts only where nothing else does:
-- a value typed on the container or the shipment comes first, then the contract or tariff chosen on the shipment, then this one.
set local lock_timeout = '3s';

alter table ops.contract add column is_standard boolean not null default false,
  add constraint contract_standard_is_published check (not is_standard or (tenant_id is null and is_tariff));
comment on column ops.contract.is_standard is 'The published tariff that counts for every FCL import without a contract, a chosen tariff or a typed value of its own';

do $$
declare v_dem uuid := gen_random_uuid(); v_sto uuid := gen_random_uuid(); x record; v uuid;
begin
  -- a database without Master Data (a rebuilt one) has no currencies yet
  if (select count(*) from md.cur where cur_code in ('USD', 'EGP')) < 2 then return; end if;
  insert into ops.contract (id, tenant_id, party_kind, party_name, contract_no, valid_from, currency, is_tariff, is_standard, note) values
    (v_dem, null, 'OTHER', 'Standard tariff', 'STD-FCL-DEMURRAGE', '2020-01-01', 'USD', true, true, 'Counts for every FCL import without a contract, a chosen tariff or typed days and prices.'),
    (v_sto, null, 'OTHER', 'Standard tariff', 'STD-FCL-STORAGE', '2020-01-01', 'EGP', true, true, 'Counts for every FCL import without a contract, a chosen tariff or typed days and prices.');
  -- the line without a size has the free days only: for a container whose size is not known, and for 45 feet, which has no standard price
  for x in select * from (values (v_dem, 'DDEM', '20', 14, 50), (v_dem, 'DDEM', '40', 14, 80), (v_dem, 'DDEM', null, 14, null), (v_sto, 'DSTG', '20', 0, 250), (v_sto, 'DSTG', '40', 0, 400), (v_sto, 'DSTG', null, 0, null)) y (contract_id, svc, size, free, price) loop
    insert into ops.tariff_line (contract_id, tenant_id, svc_code, container_size, basis, free_days) values (x.contract_id, null, x.svc, x.size, 'CONTAINER', x.free) returning id into v;
    if x.price is not null then insert into ops.tariff_step (line_id, tenant_id, from_day, per_day) values (v, null, x.free + 1, x.price); end if;
  end loop;
end $$;

create function ops.fn_tariff_or_standard(p_shipment uuid, p_contract uuid, p_svc text, p_port text, p_size text, p_day date)
returns table (free_days integer, currency text, label text, basis text, steps jsonb) language sql stable security definer set search_path to '' as $$
  with own as (select * from ops.fn_tariff(p_contract, p_svc, p_port, p_size, p_day))
  select * from own
  union all
  -- the standard price is one price: it counts from the first charged day, also when other free days were typed
  (select f.free_days, f.currency, f.label, f.basis, jsonb_set(f.steps, '{0,from}', '1')
    from public.shipments s join public.modules m on m.id = s.module_id and m.direction::text = 'INBOUND' and m.scope::text <> 'LOCAL'
    join ops.contract c on c.is_standard cross join lateral ops.fn_tariff(c.id, p_svc, p_port, p_size, p_day) f
    where s.id = p_shipment and s.mot_code = 'FCL' and not exists (select 1 from own) order by c.valid_from desc limit 1)
$$;
comment on function ops.fn_tariff_or_standard(uuid, uuid, text, text, text, date) is 'The tariff line of the contract chosen for a shipment, else, for an FCL import, of the standard tariff (ops.contract.is_standard).';

create function ops.fn_port_tariff(p_shipment uuid, p_contract uuid, p_svc text, p_port text, p_size text, p_count integer, p_day date)
returns table (free_days integer, currency text, label text, steps jsonb, units integer) language sql stable security definer set search_path to '' as $$
  -- size and number as entered on the shipment, else those of its containers
  with u as (select coalesce(goods_services.fn_feet(x.size_type)::text, p_size) as size, count(*)::int as n from ops.consignment_unit x
      where x.shipment_id = p_shipment and x.unit_type = 'CONTAINER' and (p_size is null or p_count is null) group by 1),
  box as (select u.size, u.n from u union all select p_size, p_count where not exists (select 1 from u)),
  k as (select b.n, t.* from box b cross join lateral ops.fn_tariff_or_standard(p_shipment, p_contract, p_svc, p_port, b.size, p_day) t),
  a as (select count(*) as found, (select count(*) from box) as sizes, min(k.free_days) as free, max(k.free_days) as free9, min(k.currency) as cur, min(k.label) as label, bool_or(k.basis = 'SHIPMENT') as whole,
      bool_and(k.steps is not null) as priced, (array_agg(k.steps))[1] as steps, min(k.n) as n from k)
  select a.free, a.cur, a.label,
    case when a.found < a.sizes or not a.priced then null when a.sizes = 1 or a.whole then a.steps when a.free = a.free9 then
      -- containers of several sizes: the price of a day is that of all of them together
      (select jsonb_agg(jsonb_build_object('from', d.day, 'price', q.price) order by d.day) from (select distinct (e ->> 'from')::int as day from k, jsonb_array_elements(k.steps) e) d
        cross join lateral (select case when count(p.price) = count(*) then sum(k.n * p.price) end as price from k left join lateral
          (select (e ->> 'price')::numeric as price from jsonb_array_elements(k.steps) e where (e ->> 'from')::int <= d.day order by (e ->> 'from')::int desc limit 1) p on true) q where q.price is not null) end,
    case when a.whole or a.sizes > 1 then 1 else coalesce(p_count, a.n) end
  from a where a.found > 0
$$;
comment on function ops.fn_port_tariff(uuid, uuid, text, text, text, integer, date) is 'Free days and prices per day of all containers of a shipment together, for demurrage (DDEM) or storage (DSTG). Only ops.fn_port_days calls it.';
revoke all on function ops.fn_tariff_or_standard(uuid, uuid, text, text, text, date), ops.fn_port_tariff(uuid, uuid, text, text, text, integer, date) from public, anon, authenticated;

-- pairs of text: what it was, what it is now
create function pg_temp.swap(f regprocedure, variadic pairs text[]) returns void language plpgsql as $$
declare v text := pg_get_functiondef(f); begin
  for i in 1 .. array_length(pairs, 1) by 2 loop
    if length(v) - length(replace(v, pairs[i], '')) <> length(pairs[i]) then raise exception '%: this place was not found once: %', f, pairs[i]; end if;
    v := replace(v, pairs[i], pairs[i + 1]);
  end loop;
  execute v;
end $$;
select pg_temp.swap('ops.fn_port_days(uuid)', $q$ops.fn_tariff(c.demurrage_contract_id, 'DDEM', s.port_of_discharge, c.container_size, m.at::date)$q$, $q$ops.fn_port_tariff(s.id, c.demurrage_contract_id, 'DDEM', s.port_of_discharge, c.container_size, c.container_count, m.at::date)$q$,
    $q$ops.fn_tariff(c.storage_contract_id, 'DSTG', s.port_of_discharge, c.container_size, m.at::date)$q$, $q$ops.fn_port_tariff(s.id, c.storage_contract_id, 'DSTG', s.port_of_discharge, c.container_size, c.container_count, m.at::date)$q$,
    $q$case d.basis when 'SHIPMENT' then 1 else c.container_count end$q$, 'd.units',
    $q$case t.basis when 'SHIPMENT' then 1 else c.container_count end$q$, 't.units'),
  pg_temp.swap('ops.fn_unit_days(uuid, date)', 'ops.fn_tariff(c.demurrage_contract_id,', 'ops.fn_tariff_or_standard(u.shipment_id, c.demurrage_contract_id,'),
  -- shipments count with it without naming it: new prices need the day they begin, and it is not deleted
  pg_temp.swap('ops.fn_contract_used(uuid)', 'select exists (select 1 from ops.shipment_cargo', 'select exists (select 1 from ops.contract o where o.id = p_contract and o.is_standard) or exists (select 1 from ops.shipment_cargo'),
  pg_temp.swap('public.fn_contract_save(uuid, jsonb)', 'v_used := exists (', 'v_used := coalesce(o.is_standard, false) or exists ('),
  pg_temp.swap('public.fn_contract_delete(uuid)', 'if exists (select 1 from ops.shipment_cargo', 'if exists (select 1 from ops.contract o where o.id = p_id and o.is_standard) or exists (select 1 from ops.shipment_cargo'),
  pg_temp.swap('public.fn_contracts()', $q$'used', exists ($q$, $q$'used', c.is_standard or exists ($q$),
  -- THE TENDER offers it to an FCL import only, and only for a service without a contract or tariff of its own
  pg_temp.swap('ops.fn_service_rates(uuid)', 'and c.valid_from <= current_date and (c.valid_to is null or c.valid_to >= current_date)', $q$and c.valid_from <= current_date and (c.valid_to is null or c.valid_to >= current_date)
  where not c.is_standard or (exists (select 1 from public.shipments x join public.modules m on m.id = x.module_id where x.id = p_shipment and x.mot_code = 'FCL' and m.direction::text = 'INBOUND' and m.scope::text <> 'LOCAL')
    and not exists (select 1 from found g join ops.contract o on o.id = g.contract_id where g.item_code = f.item_code and not o.is_standard and o.valid_from <= current_date and (o.valid_to is null or o.valid_to >= current_date)))$q$);

select public.fn_app_change_note('Contracts and tariffs', 'A standard tariff counts for every FCL import that has no contract, no chosen tariff and no typed days or prices: demurrage has 14 free days, then 50 USD a day for a container of 20 feet and 80 USD for 40 feet, of any type; storage has no free days and costs 250 EGP a day for 20 feet and 400 EGP for 40 feet. My MAP and the landed cost use it, the page CONTRACTS AND TARIFFS shows it, and only a platform admin changes it. A container of 45 feet gets the free days without a price.');
