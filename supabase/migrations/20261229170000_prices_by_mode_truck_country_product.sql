-- A price of a contract or a tariff can be for some modes of transport only, for a truck or a step of weight or volume, for a country of origin, or for one product
-- (owner, 29 December 2026; docs/adr/0061). Demurrage is asked for FCL only.
set local lock_timeout = '5s';

alter table ops.contract_price add column mot_codes text[], add column freight_code text, add column country_code character(2), add column product_code text,
  drop constraint contract_price_basis_check, add constraint contract_price_basis_check check (basis in ('CONSIGNMENT', 'CONTAINER', 'TEU', 'KG', 'M3', 'VALUE_PCT', 'CONTAINER_DAY', 'TRUCK')),
  add constraint contract_price_modes_check check (cardinality(mot_codes) > 0),
  -- a price for a truck names the truck; a step belongs to a price per kg or cubic metre
  add constraint contract_price_freight_check check (case basis when 'TRUCK' then freight_code is not null when 'KG' then true when 'M3' then true else freight_code is null end);
comment on column ops.contract_price.mot_codes is 'The modes of transport this price is for; empty: every mode';
comment on column ops.contract_price.freight_code is 'The truck (TMN, T45) or the step of weight or volume (<10KGM) this price is for, as in ops.freight_type';
comment on column ops.contract_price.country_code is 'The country the goods come from, for a fee that differs by country; empty: every country';
comment on column ops.contract_price.product_code is 'The product of the organization this price is for, as in Goods & Services; empty: every product';

-- an authority is not a port or a terminal: the port authority, the road authority, the customs authority
alter table ops.contract drop constraint contract_party_kind_check, add constraint contract_party_kind_check
  check (party_kind in ('FFWD', 'NVOC', 'VOCC', 'TRMN', 'PORT', 'BRKR', 'TRKR', 'YARD', 'WHSF', 'STVD', 'CARRIER', 'INSURER', 'AUTHORITY', 'SUPPLIER', 'OTHER'));

-- ---------- the prices that fit a shipment: one rule for THE TENDER and for the offers of STEP 3 ----------
create function ops.fn_shipment_prices(p_shipment uuid) returns table (service text, contract_id uuid, id uuid, price numeric, basis text, feet integer, code text, country text, product text)
language sql stable security definer set search_path to '' as $$
  with s as (select x.id, x.tenant_id, core.tenant_org(x.tenant_id) as org, x.mot_code, x.port_of_loading as pol, x.port_of_discharge as pod, p.filing_place as pof, ops.fn_request_country(x.id) as country from public.shipments x left join ops.shipment_plan p on p.shipment_id = x.id where x.id = p_shipment)
  select k.service_code, cp.contract_id, cp.id, cp.price, cp.basis, cp.feet, cp.freight_code, cp.country_code::text, cp.product_code
  from s join goods_services.charge_type k on k.organization_uid = s.org and k.service_code is not null and k.effective_from <= current_date and (k.effective_to is null or k.effective_to >= current_date)
    join ops.contract_price cp on cp.tenant_id = s.tenant_id and cp.charge_code = k.charge_code
  where (cp.port_code is null or cp.port_code = case cp.port_role when 'POL' then s.pol when 'POF' then s.pof else s.pod end)
    and (cp.valid_from is null or cp.valid_from <= current_date) and (cp.valid_to is null or cp.valid_to >= current_date)
    and (cp.mot_codes is null or s.mot_code = any (cp.mot_codes)) and (cp.country_code is null or cp.country_code = s.country)
    and (cp.product_code is null or exists (select 1 from ops.shipment_line l left join public.purchase_order_lines i on i.id = l.po_line_id left join public.sales_order_lines j on j.id = l.so_line_id
      where s.id in (l.shipment_id, l.request_id) and coalesce(i.item_ref, i.item_code, j.item_ref, j.item_code) = cp.product_code))
$$;
comment on function ops.fn_shipment_prices(uuid) is 'The prices of contracts and tariffs that fit a shipment today: its ports, its mode of transport, the country its goods come from and its products';
revoke all on function ops.fn_shipment_prices(uuid) from public, anon, authenticated;

-- whether a quantity falls into a step such as <10KGM: at least the step below it, less than its own
create function ops.fn_in_step(p_code text, p_modes text[], p_n numeric) returns boolean
language sql stable set search_path to '' as $$
  with f as (select x.mot_code, left(x.code, 1) = '<' as under, substring(x.code from '[0-9]+')::numeric as at from ops.freight_type x where x.code = p_code and (p_modes is null or x.mot_code = any (p_modes)))
  select exists (select 1 from f where case when f.under then p_n < f.at and not exists (select 1 from ops.freight_type y where y.mot_code = f.mot_code and left(y.code, 1) = '<' and substring(y.code from '[0-9]+')::numeric > p_n and substring(y.code from '[0-9]+')::numeric < f.at) else p_n >= f.at end)
$$;
comment on function ops.fn_in_step(text, text[], numeric) is 'Whether a weight or volume falls into a step of the freight types, such as <10KGM';
revoke all on function ops.fn_in_step(text, text[], numeric) from public, anon;
grant execute on function ops.fn_in_step(text, text[], numeric) to authenticated, service_role;

-- the prices of a contract with the names of their services, to those who may read ops.contract_price: the same rule as its policies
create function ops.fn_contract_prices(p_contract uuid) returns jsonb language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('charge', p.charge_code, 'name', coalesce(k.name_en, k.name_ar), 'service', g.description, 'names', goods_services.names(g.organization_uid, g.item_code, g.name_i18n), 'basis', p.basis, 'price', p.price, 'minimum', p.minimum, 'feet', p.feet, 'free', p.free_days,
      'mots', p.mot_codes, 'code', p.freight_code, 'country', p.country_code, 'product', p.product_code, 'port', p.port_code) order by p.charge_code, p.mot_codes nulls first, p.feet nulls first, p.product_code nulls first, p.country_code nulls first, p.price), '[]')
  from ops.contract_price p left join lateral (select t.* from goods_services.charge_type t where t.organization_uid = core.tenant_org(p.tenant_id) and t.charge_code = p.charge_code order by t.effective_from desc limit 1) k on true
    left join goods_services.goods_services g on g.organization_uid = k.organization_uid and g.item_code = k.service_code
  where p.contract_id = p_contract and (p.valid_to is null or p.valid_to >= current_date) and public.fn_sees_contract_prices() and (public.is_platform_admin() or p.tenant_id = public.current_tenant_id())
$$;
comment on function ops.fn_contract_prices(uuid) is 'The prices of a contract or tariff that are not over, with the names of their services; empty for who may not see prices';
revoke all on function ops.fn_contract_prices(uuid) from public, anon;
grant execute on function ops.fn_contract_prices(uuid) to authenticated, service_role;

do $do$ declare r record; v text; begin
  for r in select * from (values
    -- THE TENDER
    ('ops.fn_service_rates(uuid)', $a$select v.item_code, cp.contract_id, cp.price, cp.basis, cp.feet
    from s join ops.shipment_service v on v.shipment_id = p_shipment join goods_services.charge_type k on k.organization_uid = v.organization_uid and k.service_code = v.item_code and k.effective_from <= current_date and (k.effective_to is null or k.effective_to >= current_date)
      join ops.contract_price cp on cp.tenant_id = s.tenant_id and cp.charge_code = k.charge_code
    where (cp.port_code is null or cp.port_code = case cp.port_role when 'POL' then s.pol when 'POF' then s.pof else s.pod end)
      and (cp.valid_from is null or cp.valid_from <= current_date) and (cp.valid_to is null or cp.valid_to >= current_date))$a$,
      $a$select v.item_code, cp.contract_id, cp.price, cp.basis, cp.feet, cp.code, cp.country, cp.product
    from ops.shipment_service v join ops.fn_shipment_prices(p_shipment) cp on cp.service = v.item_code where v.shipment_id = p_shipment)$a$),
    ('ops.fn_service_rates(uuid)', $a$'feet', p.feet) order by p.basis, p.feet nulls first, p.price)$a$, $a$'feet', p.feet, 'code', p.code, 'country', p.country, 'product', p.product) order by p.basis, p.feet nulls first, p.product nulls first, p.price)$a$),
    -- the offers of STEP 3
    ('ops.fn_request_offers(uuid)', $a$select distinct u.contract_id, cp.id, cp.price, cp.basis, cp.feet from s join u on u.contract_id is not null
        join goods_services.charge_type k on k.organization_uid = u.organization_uid and k.service_code = u.item_code and k.effective_from <= current_date and (k.effective_to is null or k.effective_to >= current_date)
        join ops.contract_price cp on cp.contract_id = u.contract_id and cp.tenant_id = s.tenant_id and cp.charge_code = k.charge_code
      where (cp.port_code is null or cp.port_code = case cp.port_role when 'POL' then s.pol when 'POF' then s.pof else s.pod end) and (cp.valid_from is null or cp.valid_from <= current_date) and (cp.valid_to is null or cp.valid_to >= current_date))$a$,
      $a$select distinct u.contract_id, cp.id, cp.price, cp.basis, cp.feet, cp.code from u join ops.fn_shipment_prices(p_request) cp on cp.contract_id = u.contract_id and cp.service = u.item_code)$a$),
    ('ops.fn_request_offers(uuid)', $a$select p.contract_id, case p.basis when 'M3' then 'CBM' else 'KGM' end, sum(p.price), p.basis from price p where p.basis in ('M3', 'KG') group by 1, 2, p.basis)$a$,
      $a$select p.contract_id, coalesce(p.code, case p.basis when 'M3' then 'CBM' else 'KGM' end), sum(p.price), p.basis from price p where p.basis in ('M3', 'KG', 'TRUCK') group by 1, 2, p.basis)$a$),
    -- the landed cost of a consignment: a truck is not known there, so its price has no amount
    ('cst.fn_price_offers(uuid,text)', $a$when 'KG' then (select m.n$a$, $a$when 'TRUCK' then null when 'KG' then (select m.n$a$),
    ('cst.fn_price_offers(uuid,text)', $a$  where p.port_code is null or exists (select 1 from goods_services.lot z join cst.declaration_line l on l.id = z.declaration_line_id join cst.declaration d on d.id = l.declaration_id
    left join public.shipments t on t.id = d.shipment_id where z.organization_uid = o.org and z.consignment_ref = p_ref
      and p.port_code = case p.port_role when 'POF' then d.customs_office when 'POL' then coalesce(d.loading_place, t.port_of_loading) else coalesce(d.discharge_place, t.port_of_discharge) end)$a$, $a$  where (p.mot_codes is null or exists (select 1 from s join public.shipments x on x.id = s.id where x.mot_code = any (p.mot_codes)))
    and (p.country_code is null or exists (select 1 from s where ops.fn_request_country(s.id) = p.country_code))
    and (p.product_code is null or exists (select 1 from goods_services.lot z where z.organization_uid = o.org and z.consignment_ref = p_ref and z.item_code = p.product_code))
    and (p.freight_code is null or p.basis = 'TRUCK' or q.n is null or ops.fn_in_step(p.freight_code, p.mot_codes, q.n))
    and (p.port_code is null or exists (select 1 from goods_services.lot z join cst.declaration_line l on l.id = z.declaration_line_id join cst.declaration d on d.id = l.declaration_id
    left join public.shipments t on t.id = d.shipment_id where z.organization_uid = o.org and z.consignment_ref = p_ref
      and p.port_code = case p.port_role when 'POF' then d.customs_office when 'POL' then coalesce(d.loading_place, t.port_of_loading) else coalesce(d.discharge_place, t.port_of_discharge) end))$a$),
    -- the form of a price
    ('public.fn_lcm_price_save(jsonb)', $a$v_one record;$a$, $a$v_one record; v_code text := case when p ->> 'basis' in ('TRUCK', 'KG', 'M3') then nullif(p ->> 'freight_code', '') end; v_country text := nullif(upper(trim(p ->> 'country_code')), ''); v_product text := nullif(trim(p ->> 'product_code'), '');
  v_modes text[] := (select array_agg(distinct x order by x) from jsonb_array_elements_text(case jsonb_typeof(p -> 'mot_codes') when 'array' then p -> 'mot_codes' else '[]' end) x);$a$),
    ('public.fn_lcm_price_save(jsonb)', $a$'VALUE_PCT', 'CONTAINER_DAY') then raise$a$, $a$'VALUE_PCT', 'CONTAINER_DAY', 'TRUCK') then raise$a$),
    ('public.fn_lcm_price_save(jsonb)', $a$  if v_role not in ($a$, $a$  if exists (select 1 from unnest(v_modes) m where m <> all (ops.fn_flow_modes('FIN') || ops.fn_flow_modes('LIN'))) then raise exception 'Choose the mode of transport'; end if;
  if v_basis = 'TRUCK' and v_code is null then raise exception 'Choose the truck of this price'; end if;
  if v_code is not null and not exists (select 1 from ops.freight_type f where f.code = v_code and f.basis = v_basis and (v_basis = 'TRUCK' or v_modes is null or f.mot_code = any (v_modes))) then raise exception 'This size does not belong to the mode of transport'; end if;
  if v_country is not null and not exists (select 1 from md.cnt n where n.cnt_code = v_country) then raise exception 'This country code does not exist'; end if;
  if v_product is not null and not exists (select 1 from goods_services.goods_services g where g.organization_uid = v_co and g.item_code = v_product and not g.is_service) then raise exception 'This product does not exist'; end if;
  if v_role not in ($a$),
    ('public.fn_lcm_price_save(jsonb)', $a$o.steps, o.step_way, o.tax_pct) is not$a$, $a$o.steps, o.step_way, o.tax_pct, o.mot_codes, o.freight_code, o.country_code::text, o.product_code) is not$a$),
    ('public.fn_lcm_price_save(jsonb)', $a$v_free, v_steps, v_way, v_tax) then$a$, $a$v_free, v_steps, v_way, v_tax, v_modes, v_code, v_country, v_product) then$a$),
    ('public.fn_lcm_price_save(jsonb)', $a$steps, step_way, tax_pct) values$a$, $a$steps, step_way, tax_pct, mot_codes, freight_code, country_code, product_code) values$a$),
    ('public.fn_lcm_price_save(jsonb)', $a$o.id, v_steps, v_way, v_tax) returning$a$, $a$o.id, v_steps, v_way, v_tax, v_modes, v_code, v_country, v_product) returning$a$),
    ('public.fn_lcm_price_save(jsonb)', $a$tax_pct = v_tax, valid_from$a$, $a$tax_pct = v_tax, mot_codes = v_modes, freight_code = v_code, country_code = v_country, product_code = v_product, valid_from$a$),
    ('public.fn_lcm_home()', $a$    'shipments', coalesce($a$, $a$    'sizes', (select jsonb_agg(jsonb_build_object('mot', f.mot_code, 'code', f.code, 'basis', f.basis) order by f.mot_code, f.place) from ops.freight_type f),
    'shipments', coalesce($a$),
    -- the page of the contracts shows every price
    ('public.fn_contracts()', $a$      'lines', (select$a$, $a$      'prices', ops.fn_contract_prices(c.id),
      'lines', (select$a$)
  ) x (fn, was, now) loop
    v := pg_get_functiondef(r.fn::regprocedure);
    if length(v) - length(replace(v, r.was, '')) <> length(r.was) then raise exception '%: % was not found once', r.fn, r.was; end if;
    execute replace(v, r.was, r.now);
  end loop;
end $do$;

-- demurrage is asked for FCL only (owner, 29 December 2026)
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'md' and table_name = 'icr' and column_name = 'active') then
    execute 'update md.icr set active = false, updated_at = now() where svc_code = ''DDEM'' and mot_code is distinct from ''FCL'' and active is distinct from false';
  end if;
end $$;

select public.fn_app_change_note('Finance', 'A price of a contract or a tariff can be for some modes of transport only, for a truck or a step of weight or volume, for the country the goods come from, or for one product. The page CONTRACTS & TARIFFS shows all prices. An authority is its own kind of party. Demurrage is asked for FCL only.');
