-- Kinds of cost and Goods & Services (owner, 24 Dec 2026): freight, clearance, insurance, transport and storage are services that an
-- organization buys. They stand in goods_services.goods_services too, and each kind of cost names its service. Both tables stay: the kind of
-- cost says how a cost is divided and treated, the service is what is bought. A tax has no service.
-- Undo: put back fn_lcm_type_save and fn_lcm_home of 20261224123000_landed_cost_ways, drop the two triggers with their function, then the column.
set local lock_timeout = '3s';
create function pg_temp.splice(f regprocedure, was text, becomes text) returns void language plpgsql as $$
declare d text := replace(pg_get_functiondef(f), chr(13), ''); -- some older functions have Windows line ends
begin
  if (length(d) - length(replace(d, was, ''))) <> length(was) then raise exception '% is not as expected: %', f, was; end if;
  execute replace(d, was, becomes);
end $$;

alter table goods_services.charge_type add column service_code text,
  add constraint charge_type_service_fkey foreign key (organization_uid, service_code) references goods_services.goods_services (organization_uid, item_code) on update cascade deferrable;
comment on column goods_services.charge_type.service_code is 'The service in goods_services.goods_services that is bought with this kind of cost; empty for a tax. It changes nothing in the calculation.';
create index ix_charge_type_service on goods_services.charge_type (organization_uid, service_code) where service_code is not null;

-- Only a service can be named, and it stays a service while a kind of cost names it
create function goods_services.guard_charge_service() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if tg_table_name = 'charge_type' then
    if not exists (select 1 from goods_services.goods_services g where g.organization_uid = new.organization_uid and g.item_code = new.service_code and g.is_service) then
      raise exception 'Choose a service of your organization' using errcode = '23514';
    end if;
  elsif exists (select 1 from goods_services.charge_type t where t.organization_uid = new.organization_uid and t.service_code = new.item_code) then
    raise exception 'A kind of cost uses this service. Take it off the kind of cost first.' using errcode = '23514';
  end if;
  return new;
end $$;
revoke all on function goods_services.guard_charge_service() from public, anon, authenticated;
create trigger trg_10_charge_service before insert or update of service_code on goods_services.charge_type
  for each row when (new.service_code is not null) execute function goods_services.guard_charge_service();
create trigger trg_12_charge_service before update of is_service on goods_services.goods_services
  for each row when (old.is_service and not new.is_service) execute function goods_services.guard_charge_service();

-- Saving a kind of cost. service: a code, "+" for a new service with the name of the kind, or "" for none; left out, it stays as it is.
select pg_temp.splice('public.fn_lcm_type_save(jsonb)', 'v_mix jsonb; o goods_services.charge_type;', 'v_mix jsonb; o goods_services.charge_type; v_service text := nullif(upper(trim(p ->> ''service'')), '''');');
select pg_temp.splice('public.fn_lcm_type_save(jsonb)', $w$Choose another one.'; end if;
$w$, $b$Choose another one.'; end if;
  if v_service = '+' then
    v_service := 'SRV-' || v_code;
    if not exists (select 1 from goods_services.goods_services g where g.organization_uid = v_co and g.item_code = v_service) then
      perform public.fn_item_save(core.tenant_of(v_co), jsonb_build_object('item_code', v_service, 'type_code', 'SERVICE', 'description', v_name, 'base_uom', 'LMS', 'is_purchasable', true), true);
      perform public.fn_itemx_save(core.tenant_of(v_co), v_service, '{"item": {"is_service": true}, "service": {"billing_basis": "FIXED"}}');
    end if;
  end if;
$b$);
select pg_temp.splice('public.fn_lcm_type_save(jsonb)', 'volumetric_kg_per_m3, mix, effective_from)', 'volumetric_kg_per_m3, mix, effective_from, service_code)');
select pg_temp.splice('public.fn_lcm_type_save(jsonb)', 'v_vol, v_mix, v_from);', 'v_vol, v_mix, v_from, v_service);');
select pg_temp.splice('public.fn_lcm_type_save(jsonb)', 'mix = v_mix, effective_from = v_from where', 'mix = v_mix, effective_from = v_from, service_code = case when p ? ''service'' then v_service else service_code end where');
select pg_temp.splice('public.fn_lcm_type_save(jsonb)', 'only its name can be changed. Add', 'only its name and its service can be changed. Add');

select pg_temp.splice('public.fn_lcm_home()', $w$'effective_to', t.effective_to,$w$, $b$'effective_to', t.effective_to, 'service', t.service_code, 'service_name', (select g.description from goods_services.goods_services g where g.organization_uid = v_co and g.item_code = t.service_code),$b$);
select pg_temp.splice('public.fn_lcm_home()', $w$    'consignments', coalesce($w$, $b$    'services', coalesce((select jsonb_agg(jsonb_build_object('code', g.item_code, 'name', g.description) order by g.item_code)
      from goods_services.goods_services g where g.organization_uid = v_co and g.is_service and g.status <> 'OBSOLETE'), '[]'),
    'consignments', coalesce($b$);
