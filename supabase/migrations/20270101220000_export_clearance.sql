set local lock_timeout = '3s';
-- Export clearance: how the goods leave (procedure, it follows from the route) and why they leave (scenario, one question to Logistics) (docs/adr/0099).

-- changes a part of a function that exists; stops when the part is not there any more
create function pg_temp.patch(p_fn regproc, p_old text, p_new text) returns void language plpgsql as $$
declare v text := pg_get_functiondef(p_fn);
begin
  if strpos(v, p_old) = 0 then raise exception 'The part to change is not in %', p_fn; end if;
  execute replace(v, p_old, p_new);
end $$;

-- 1. How the goods leave: seven procedures in the list of procedures ------------------------------------------------------------------

alter table cst.customs_procedure add column confirmed boolean not null default true;
comment on column cst.customs_procedure.confirmed is 'No: the match with the official procedure still has to be confirmed by a customs broker. It blocks nothing';
insert into cst.customs_procedure (code, sort, regime, treatment, name_en, name_ar, confirmed) values
  ('EXF', 21, 'EXF', null, 'Permanent Export', 'تصدير نهائي', true), ('EXT', 22, 'EXT', null, 'Temporary Export', 'تصدير مؤقت', true), ('REX', 23, 'REX', null, 'Re-export', 'إعادة تصدير', true),
  ('EAD', 24, 'EXF', null, 'Export against Temporary Admission', 'صادر تسوية سماح مؤقت', false), ('EDR', 25, 'EXF', null, 'Export against Drawback', 'صادر دروباك', false),
  ('EFR', 26, 'EXF', null, 'Export from Free Zone', 'صادر منطقة حرة', false), ('EEZ', 27, 'EXF', null, 'Export from Economic Zone', 'صادر منطقة اقتصادية', false);
update cst.file_route r set procedure = v.p from (values ('EX01', 'EXF'), ('EX02', 'EXT'), ('EX03', 'EXT'), ('EX04', 'REX'), ('EX05', 'REX'), ('EX06', 'REX'), ('EX07', 'EAD'), ('EX08', 'EDR'), ('EX09', 'REX'),
  ('EX10', 'EFR'), ('EX11', 'EXF'), ('EX12', 'EEZ'), ('EX13', 'EXF'), ('EX15', 'EXF'), ('EX16', 'EFR'), ('EX17', 'EEZ')) v (r, p) where r.code = v.r;

select pg_temp.patch('cst.fn_procedure', $a$else 'FNL' end
        else$a$, $b$else 'FNL' end
        when 'EXPORT' then case f.from_place when 'FREE_ZONE' then 'EFR' when 'ECONOMIC_ZONE' then 'EEZ' else 'EXF' end
        else$b$);
select pg_temp.patch('cst.fn_procedure', $a$where d.id = p_declaration and d.direction = 'IMPORT' and ($a$, $b$where d.id = p_declaration and ($b$);

-- 2. Why the goods leave: six scenarios ------------------------------------------------------------------------------------------------

create table cst.export_scenario (code text primary key check (code ~ '^[A-Z]{3}$'), sort smallint not null, routes text[] not null, purpose text not null, capacity text references core.trade_capacity (code), confirmed boolean not null, name_en text not null, name_ar text not null);
comment on table cst.export_scenario is '[Export scenarios|Customs|code|name_en,name_ar,routes,purpose,confirmed] Why goods leave the country when it is no normal sale of own goods. It decides which routes and which purpose the customs file offers.';
comment on column cst.export_scenario.routes is 'The routes that fit (cst.file_route)';
comment on column cst.export_scenario.purpose is 'The purpose of the customs file it stands for';
comment on column cst.export_scenario.capacity is 'The trade capacity that proposes it';
comment on column cst.export_scenario.confirmed is 'No: a customs broker still has to confirm the match. It blocks nothing';
insert into cst.export_scenario (code, sort, routes, purpose, capacity, confirmed, name_en, name_ar) values
  ('ERT', 1, '{EX04,EX05,EX06}', 'EP06', null, true, 'Return to Foreign Supplier', 'مرتجع للمورد الأجنبي'), ('ERP', 2, '{EX03}', 'EP05', null, true, 'Export for Repair', 'تصدير للإصلاح'),
  ('EPR', 3, '{EX03}', 'EP05', null, false, 'Export for Processing', 'تصدير للتصنيع بالخارج'), ('ESM', 4, '{EX01,EX02}', 'EP03', null, false, 'Commercial Samples', 'عينات تجارية'),
  ('EEX', 5, '{EX02,EX15}', 'EP04', null, false, 'Exhibition and Demonstration', 'معارض وعروض'), ('ETP', 6, '{EX01,EX07,EX08}', 'EP02', 'ETP', false, 'Third-Party Export', 'تصدير منتجات الغير');
alter table cst.export_scenario enable row level security;
revoke all on cst.export_scenario from public, anon, authenticated;
grant select on cst.export_scenario to authenticated;
create policy "everyone reads" on cst.export_scenario for select to authenticated using (true);
select audit.fn_attach('cst.export_scenario'::regclass);

alter table public.shipments add column export_scenario text references cst.export_scenario (code);
create index ix_shipments_export_scenario on public.shipments (export_scenario) where export_scenario is not null;
comment on column public.shipments.export_scenario is 'Why the goods of an export leave; empty: a normal sale of own goods';
create function cst.trg_scenario_way() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if not exists (select 1 from public.modules m where m.id = new.module_id and m.code::text = 'FOU') then new.export_scenario := null;
  -- the capacity of a trader proposes the export of goods of another maker, when nothing else was said
  elsif new.export_scenario is null and (tg_op = 'INSERT' or new.trade_capacity is distinct from old.trade_capacity) then new.export_scenario := (select e.code from cst.export_scenario e where e.capacity = new.trade_capacity); end if;
  return new;
end $$;
-- after the trigger that fills the capacity
create trigger trg_06_scenario_way before insert or update of export_scenario, trade_capacity, module_id on public.shipments for each row execute function cst.trg_scenario_way();

create function public.fn_shipment_scenario(p_shipment uuid) returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('may', (y.plan ->> 'may')::boolean, 'code', s.export_scenario, 'choices', (select jsonb_agg(jsonb_build_object('code', e.code, 'confirmed', e.confirmed) order by e.sort) from cst.export_scenario e))
  from (select public.fn_shipment_plan(p_shipment) as plan) y join public.shipments s on s.id = p_shipment where y.plan ->> 'module' = 'FOU'
$$;
create function public.fn_shipment_scenario_save(p_shipment uuid, p_scenario text) returns jsonb language plpgsql security definer set search_path to '' as $$
declare v jsonb := public.fn_shipment_scenario(p_shipment); v_code text := nullif(btrim(p_scenario), '');
begin
  if v is null then raise exception 'Shipment not found'; end if;
  if not (v ->> 'may')::boolean then raise exception 'Only the Logistics team can plan a shipment' using errcode = '42501'; end if;
  if v_code is not null and not exists (select 1 from cst.export_scenario e where e.code = v_code) then raise exception 'Choose a scenario of the list' using errcode = 'BKORD'; end if;
  -- a route that was taken for another reason is chosen again, before the declaration starts from it
  if v_code is distinct from v ->> 'code' and exists (select 1 from cst.customs_file f join cst.export_scenario e on e.code = v_code where f.shipment_id = p_shipment and f.ready_at is not null and f.from_place = 'MAINLAND' and not coalesce(f.route = any (e.routes), true)) then
    raise exception 'The customs file is ready for its declaration with another route. Customs has to take that back first.' using errcode = 'BKORD';
  end if;
  update public.shipments s set export_scenario = v_code where s.id = p_shipment and s.export_scenario is distinct from v_code;
  return public.fn_shipment_scenario(p_shipment);
end $$;

-- 3. The customs file offers what fits the scenario ------------------------------------------------------------------------------------

-- goods that leave the mainland for abroad; the routes of the zones have no scenario of their own
select pg_temp.patch('cst.fn_route_for', $a$  select f.from_place = any (r.from_places)$a$, $b$  select (r.direction <> 'EXPORT' or f.from_place = 'MAINLAND' and cst.fn_is_zone(f.to_place) or cst.fn_is_zone(f.from_place)
      or not exists (select 1 from public.shipments s join cst.export_scenario e on e.code = s.export_scenario where s.id = f.shipment_id and not r.code = any (e.routes))) and f.from_place = any (r.from_places)$b$);
select pg_temp.patch('public.fn_file_get', $a$where s.id = f.shipment_id), 'facts',$a$, $b$where s.id = f.shipment_id),
    'scenario', (select jsonb_build_object('code', e.code, 'purpose', e.purpose, 'confirmed', e.confirmed, 'left_out', f.route is not null and f.from_place = 'MAINLAND' and not cst.fn_is_zone(f.to_place) and not f.route = any (e.routes)) from public.shipments s join cst.export_scenario e on e.code = s.export_scenario where s.id = f.shipment_id),
    'procedure', (select jsonb_build_object('code', p.code, 'confirmed', p.confirmed) from cst.customs_procedure p where p.code = r.procedure), 'facts',$b$);
select pg_temp.patch('public.fn_file_home', $a$'route', f.route, 'purpose', f.purpose,$a$, $b$'route', f.route, 'procedure', (select r.procedure from cst.file_route r where r.code = f.route), 'scenario', s.export_scenario, 'purpose', f.purpose,$b$);
select pg_temp.patch('public.fn_cst_home', $a$jsonb_build_object('procedure', cst.fn_procedure(d.id))$a$, $b$jsonb_build_object('procedure', cst.fn_procedure(d.id), 'scenario', case when d.direction = 'EXPORT' then (select s.export_scenario from public.shipments s where s.id = d.shipment_id) end)$b$);
-- what an export does for the duty, from its route; empty: nothing
create function cst.fn_export_effect(p_declaration uuid) returns text[] language sql stable security definer set search_path to '' as $$
  select array_remove(array[case when q.p = 'EAD' then 'SETTLES_TAD' end, case when q.p = 'EDR' then 'PROVES_DRW' end,
      case when q.p in ('EXF', 'EAD', 'EDR') and not public.fn_my_module_off('EDF') and public.fn_module_on(d.tenant_id, 'EDF') then 'MAY_GET_EDF' end], null)
  from cst.declaration d cross join lateral (select cst.fn_procedure(d.id) as p) q where d.id = p_declaration and d.direction = 'EXPORT' and (d.tenant_id = (select public.current_tenant_id()) or (select public.is_platform_admin()))
$$;
select pg_temp.patch('public.fn_cst_declaration_get', $a$'procedure', cst.fn_procedure(d.id),$a$, $b$'procedure', cst.fn_procedure(d.id), 'scenario', case when d.direction = 'EXPORT' then (select s.export_scenario from public.shipments s where s.id = d.shipment_id) end,
    'settles', case when d.direction = 'EXPORT' then cst.fn_export_effect(d.id) end,$b$);

select pg_temp.patch('cst.fn_customs_options', $a$case when r.code in ('RIM', 'REX') and$a$, $b$case when s.export_scenario is not null and not exists (select 1 from cst.export_scenario e join cst.file_route q on q.code = any (e.routes) where e.code = s.export_scenario and q.regime = r.word) then 'SCENARIO' end,
          case when r.code in ('RIM', 'REX') and$b$);

revoke all on function cst.trg_scenario_way(), cst.fn_export_effect(uuid), public.fn_shipment_scenario(uuid), public.fn_shipment_scenario_save(uuid, text) from public, anon, authenticated;
grant execute on function public.fn_shipment_scenario(uuid), public.fn_shipment_scenario_save(uuid, text), cst.fn_export_effect(uuid) to authenticated;

select public.fn_app_change_note('customs', 'Every export shows how its goods leave and, when it is no normal sale, why. The procedure follows from the route of the customs file: permanent export, temporary export, re-export, export against temporary admission, export against drawback, export from a free zone or from an economic zone. Logistics chooses the scenario on a FOU: return to the supplier, repair, processing, samples, exhibition or goods of another maker. The customs file then offers only the routes that fit and proposes the purpose. DECLARATIONS and CUSTOMS FILES can be filtered by both.');
