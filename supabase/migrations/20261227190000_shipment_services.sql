-- THE SERVICE, the second part of THE PLAN (owner, 27 December 2026; docs/adr/0038): the Logistics team chooses the services of each move of a shipment from
-- Goods & Services. Which ones, and who arranges them, comes from the Incoterm cost rules (md.icr), that now have one row for each mode of transport.
set local lock_timeout = '3s';

-- 1. The Incoterm cost rules per mode of transport. The column, also in the lists of Master Data (as 20261225013000 did it for others)
do $do$
declare v text := pg_get_viewdef('public.mdx_rows'::regclass); v_old text := '''FLW_CODE'', icr.flw_code'; v_new text := v_old || ', ''MOT_CODE'', icr.mot_code';
begin
  alter table md.icr add column mot_code text;
  comment on column md.icr.mot_code is 'Mode of transport (md.mot) this rule is for.';
  comment on column md.icr.node is 'The move the service belongs to: POR origin, POL port of loading, MAIN main transport, POD port of discharge, PDL destination; empty: the whole shipment.';
  -- a database built from the files has no rows in public.mdx_tables, so there the view gets the same column here
  if exists (select 1 from public.mdx_tables where code = 'ICR') or position('md.icr' in v) = 0 then return; end if;
  if position(v_old in v) = 0 then raise exception 'public.mdx_rows: % was not found', v_old; end if;
  execute 'create or replace view public.mdx_rows as ' || replace(v, v_old, v_new);
end $do$;
update public.mdx_tables t set updated_at = now(), cols = (select jsonb_agg(x.c order by x.o, x.i) from (select e.c, e.o, 0 as i from jsonb_array_elements(t.cols) with ordinality e (c, o)
    union all select '{"n": "MOT_CODE", "t": "text", "ref": "MOT"}', e.o, 1 from jsonb_array_elements(t.cols) with ordinality e (c, o) where e.c ->> 'n' = 'FLW_CODE') x)
  where t.code = 'ICR' and not t.cols @> '[{"n": "MOT_CODE"}]';

-- 2. The rows: every rule of today once for each mode in which its service exists, with the same answers. An express courier collects, carries, handles and delivers for
-- one price; a full truck drives from door to door; terminals and delivery orders belong to containers and to air freight.
create unique index ux_icr_rule on md.icr (tenant_id, flw_code, svc_code, mot_code) where mot_code is not null;
create temp table service_modes (codes text, modes text) on commit drop;
insert into service_modes values
  ('iPKG iFRT INSU DCDZ NFZA ADMN CRGX ILAC iCOM iDOX IXXX ECDZ ECOO EEDF EFRT eCOM eDOX HSPT', 'FCL LCL CNS AFR FTL LTL GRP FEX'),
  ('iORG DHND DSTG EHND eSTG', 'FCL LCL CNS AFR FTL LTL GRP'),
  ('DPRT EPRT', 'FCL LCL CNS FTL LTL GRP'),
  ('DTRK DTOL ETRK ETOL', 'FCL LCL CNS AFR LTL'),
  ('DDOR', 'FCL LCL CNS AFR'),
  ('DTHC ETHC', 'FCL LCL CNS'),
  ('DDEM eDTN', 'FCL CNS'),
  ('iFUL eFUL iSMP eSMP eMRK', 'FEX'),
  ('dLOD dTRK dUNL LTOL INSU MTLN PTLN LDOX LXXX', 'TMN DBB JMB T45'),
  ('dTRK INSU MTLN PTLN LDOX LXXX', 'DEX');
-- an exporter who sells DAP, DPU or DDP also arranges what happens after the main transport
insert into md.icr select (jsonb_populate_record(r, jsonb_build_object('row_key', 'FOU-' || r.svc_code, 'icr_code', 'FOU-' || r.svc_code, 'flw_code', 'FOU', 'exw', false, 'fcs', false, 'fcc', false, 'fas', false, 'fob', false,
    'cfr', false, 'cif', false, 'cpt', false, 'cip', false, 'dap', r.svc_code <> 'DCDZ', 'dpu', r.svc_code <> 'DCDZ', 'ddp', true, 'updated_at', now()))).*
  from md.icr r where r.flw_code = 'FIN' and r.svc_code in ('DTHC', 'DHND', 'DTRK', 'DCDZ') and not exists (select 1 from md.icr x where x.tenant_id = r.tenant_id and x.flw_code = 'FOU' and x.svc_code = r.svc_code);
update md.svc set flows = 'FIN, FOU', updated_at = now() where svc_code in ('DTHC', 'DHND', 'DTRK', 'DCDZ') and flows = 'FIN';
insert into md.icr select (jsonb_populate_record(r, jsonb_build_object('row_key', r.row_key || '-' || m.mot, 'icr_code', r.icr_code || '-' || m.mot, 'mot_code', m.mot, 'updated_at', now(),
    'node', case when r.svc_code in ('iFRT', 'EFRT', 'dTRK') then 'MAIN' when r.svc_code = 'iPKG' then 'POR' else r.node end,
    -- packing is the seller's under every Incoterm
    'rule_source', case when r.svc_code = 'iPKG' then 'Incoterms 2020' when r.svc_code = 'IXXX' then 'Agreed in the contract' else r.rule_source end)
    -- fees that nobody controls cannot be planned: they are offered and never chosen beforehand
    || case when r.svc_code = 'IXXX' then '{"exw": false, "fcs": false, "fcc": false, "fas": false, "fob": false, "cfr": false, "cif": false, "cpt": false, "cip": false, "dap": false, "dpu": false, "ddp": false}'::jsonb else '{}' end)).*
  from md.icr r cross join lateral (select distinct x.mot from service_modes s cross join lateral unnest(string_to_array(s.modes, ' ')) x (mot)
    where r.svc_code = any (string_to_array(s.codes, ' ')) and (x.mot in ('TMN', 'DBB', 'JMB', 'T45', 'DEX')) = (r.flw_code in ('LIN', 'LOU'))) m
  where r.mot_code is null;
-- the row without a mode has become those rows; one whose service has no mode above stays as it is
delete from md.icr r where r.mot_code is null and exists (select 1 from md.icr x where x.tenant_id = r.tenant_id and x.flw_code = r.flw_code and x.svc_code = r.svc_code and x.mot_code is not null);

-- 3. The services of a shipment
create table ops.shipment_service (
  id uuid primary key default gen_random_uuid(),
  shipment_id uuid not null references public.shipments (id) on delete cascade,
  tenant_id uuid not null references core.organizations (organization_id),
  organization_uid core.org_uid not null,
  item_code text not null,
  chosen_at timestamptz not null default now(),
  chosen_by uuid references public.users (id) on delete set null,
  constraint shipment_service_one unique (shipment_id, item_code),
  -- a service that a shipment uses cannot be deleted from Goods & Services
  constraint shipment_service_item foreign key (organization_uid, item_code) references goods_services.goods_services (organization_uid, item_code) on update cascade
);
comment on table ops.shipment_service is '[Shipment services|Shipments|id|item_code,chosen_at] THE SERVICE: the services of Goods & Services that a shipment needs, chosen by the Logistics team';
create index ix_shipment_service_tenant on ops.shipment_service (tenant_id);
create index ix_shipment_service_item on ops.shipment_service (organization_uid, item_code);
create index ix_shipment_service_chosen_by on ops.shipment_service (chosen_by);
alter table ops.shipment_plan add column services_at timestamptz, add column services_by uuid references public.users (id) on delete set null;
create index ix_shipment_plan_services_by on ops.shipment_plan (services_by);
alter table ops.shipment_service enable row level security;
-- written only by public.fn_shipment_services_save
revoke all on ops.shipment_service from public, anon, authenticated;
grant select on ops.shipment_service to authenticated;
grant all on ops.shipment_service to service_role;
create policy tenant_read on ops.shipment_service for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), '{}'::uuid[])));
create policy "work: read" on ops.shipment_service as restrictive for select to authenticated using ((select public.fn_has_work()));
create trigger zz_audit after insert or delete or update on ops.shipment_service for each row execute function audit.fn_log();

-- the logistics services of Master Data (md.svc) as services of an organization in Goods & Services; one that is linked already, by whatever code, stays
create function goods_services.fn_logistics_services(p_org text) returns integer
language plpgsql security definer set search_path to '' as $$
declare s md.svc; v_code text; v_n integer := 0;
begin
  perform goods_services.ensure_item_types(p_org);
  for s in select * from md.svc x where exists (select 1 from md.icr r where r.svc_code = x.svc_code and r.mot_code is not null) and coalesce(upper(x.status), 'ASG') <> 'INACTIVE'
      and not exists (select 1 from goods_services.goods_services_service g where g.organization_uid = p_org and g.svc_row_key = x.row_key and g.svc_tenant_id = x.tenant_id) order by x.svc_code loop
    -- the codes of Goods & Services are in capitals: dTRK (at home) and DTRK (from the port) need two of them
    v_code := 'SRV-' || case when s.svc_code ~ '^d' then 'L' || upper(substr(s.svc_code, 2)) else upper(s.svc_code) end;
    if not exists (select 1 from goods_services.goods_services g where g.organization_uid = p_org and g.item_code = v_code) then
      insert into goods_services.goods_services (organization_uid, item_code, type_code, description, name_i18n, base_uom, is_purchasable, is_sellable, is_manufacturable, is_service, status, approved_by)
        values (p_org, v_code, 'SERVICE', s.svc_name, jsonb_strip_nulls(jsonb_build_object('en', s.svc_name, 'ar', s.svc_name_ar, 'tr', s.svc_name_tr, 'fr', s.svc_name_fr, 'es', s.svc_name_es, 'zh-CN', s.svc_name_zh,
          'de', s.svc_name_de, 'hi', s.svc_name_hi, 'pt', s.svc_name_pt, 'ja', s.svc_name_ja, 'ru', s.svc_name_ru, 'ko', s.svc_name_ko)), 'LMS', true, false, false, true, 'PENDING_APPROVAL', 'MyLogistics');
      update goods_services.goods_services set status = 'ACTIVE' where organization_uid = p_org and item_code = v_code;
      v_n := v_n + 1;
    end if;
    -- a service that was made by hand under this code is the same service; goods under it are not touched
    insert into goods_services.goods_services_service as x (organization_uid, item_code, billing_basis, is_subscription, svc_tenant_id, svc_row_key)
      select p_org, v_code, 'FIXED', false, s.tenant_id, s.row_key from goods_services.goods_services g where g.organization_uid = p_org and g.item_code = v_code and g.is_service
      on conflict (organization_uid, item_code) do update set svc_tenant_id = excluded.svc_tenant_id, svc_row_key = excluded.svc_row_key, updated_at = now() where x.svc_row_key is null;
  end loop;
  return v_n;
end $$;
comment on function goods_services.fn_logistics_services(text) is 'Adds the logistics services of Master Data that an organization does not have yet to its Goods & Services; gives back how many';
revoke all on function goods_services.fn_logistics_services(text) from public, anon, authenticated;

-- every service that fits a shipment, with the move it belongs to and who arranges it: OWN the organization, OTHER the vendor or customer, null: agreed in the contract
create function ops.fn_service_choices(p_shipment uuid) returns table (key text, item text, svc text, name text, names jsonb, move text, who text)
language sql stable security definer set search_path to '' as $$
  with s as (select x.*, core.tenant_org(x.tenant_id) as org, (select m.code::text from public.modules m where m.id = x.module_id) as flow,
      -- FCA in the list has two places; the shipment names one FCA, where the seller hands over to the carrier
      lower(case x.incoterm when 'FCA' then 'FCC' else x.incoterm end) as rule from public.shipments x where x.id = p_shipment),
  own as (select g.item_code, g.description, goods_services.names(g.organization_uid, g.item_code, g.name_i18n) as names, v.svc_row_key, v.svc_tenant_id from s
    join goods_services.goods_services g on g.organization_uid = s.org and g.is_service and g.status = 'ACTIVE' left join goods_services.goods_services_service v on v.organization_uid = g.organization_uid and v.item_code = g.item_code),
  fits as (select distinct on (v.svc_code) v.svc_code, v.row_key, v.tenant_id, v.svc_name, jsonb_strip_nulls(jsonb_build_object('ar', v.svc_name_ar, 'tr', v.svc_name_tr, 'fr', v.svc_name_fr, 'es', v.svc_name_es, 'zh-CN', v.svc_name_zh,
        'de', v.svc_name_de, 'hi', v.svc_name_hi, 'pt', v.svc_name_pt, 'ja', v.svc_name_ja, 'ru', v.svc_name_ru, 'ko', v.svc_name_ko)) as names, coalesce(nullif(r.node, ''), 'ALL') as move,
      case when (to_jsonb(r) ->> s.rule)::boolean then 'OWN' when s.rule is not null and r.rule_source = 'Incoterms 2020' then 'OTHER' end as who
    from s join md.icr r on r.flw_code = s.flow and r.mot_code = s.mot_code and to_jsonb(r) ->> 'active' is distinct from 'false' join md.svc v on v.svc_code = r.svc_code and coalesce(upper(v.status), 'ASG') <> 'INACTIVE' order by v.svc_code, r.updated_at desc)
  select coalesce('I:' || o.item_code, 'S:' || f.svc_code), o.item_code, f.svc_code, coalesce(o.description, f.svc_name), coalesce(o.names, f.names), f.move, f.who
    from fits f left join own o on o.svc_row_key = f.row_key and o.svc_tenant_id = f.tenant_id
  -- the services the organization made itself have no rule: they are always offered
  union all select 'I:' || o.item_code, o.item_code, null, o.description, o.names, 'ALL', null from own o where o.svc_row_key is null
$$;
comment on function ops.fn_service_choices(uuid) is 'The services that fit the kind of shipment and its mode of transport, the move they belong to and who arranges them by the Incoterm';
revoke all on function ops.fn_service_choices(uuid) from public, anon, authenticated;

create function public.fn_shipment_services(p_shipment uuid) returns jsonb
language sql stable security definer set search_path to '' as $$
  -- the plan answers who may see the shipment and who may change it
  select case when x.plan is not null then jsonb_build_object('may', (x.plan ->> 'may')::boolean, 'planned', x.plan ->> 'planned_at' is not null, 'module', x.plan -> 'module', 'inbound', x.plan -> 'inbound', 'mot', x.plan -> 'mot',
      'incoterm', x.plan #> '{incoterm,code}', 'at', p.services_at, 'by', (select u.full_name from public.users u where u.id = p.services_by),
      'list', coalesce((select jsonb_agg(jsonb_build_object('key', c.key, 'item', c.item, 'name', c.name, 'names', c.names, 'move', c.move, 'who', c.who) order by c.who is distinct from 'OWN', lower(c.name), c.key) from ops.fn_service_choices(p_shipment) c), '[]'),
      'chosen', coalesce((select jsonb_agg(jsonb_build_object('key', 'I:' || v.item_code, 'item', v.item_code, 'name', g.description, 'names', goods_services.names(g.organization_uid, g.item_code, g.name_i18n), 'move', coalesce(c.move, 'ALL'), 'who', c.who) order by lower(g.description), v.item_code)
        from ops.shipment_service v join goods_services.goods_services g on g.organization_uid = v.organization_uid and g.item_code = v.item_code left join ops.fn_service_choices(p_shipment) c on c.item = v.item_code where v.shipment_id = p_shipment), '[]')) end
  from (select public.fn_shipment_plan(p_shipment) as plan) x left join ops.shipment_plan p on p.shipment_id = p_shipment
$$;
comment on function public.fn_shipment_services(uuid) is 'THE SERVICE of a shipment: the services that fit its mode of transport, who arranges them by the Incoterm, and those that were chosen';
revoke all on function public.fn_shipment_services(uuid) from public, anon;
grant execute on function public.fn_shipment_services(uuid) to authenticated, service_role;

create function public.fn_shipment_services_save(p_shipment uuid, p_keys text[]) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.shipments; v_org text; v_plan jsonb := public.fn_shipment_plan(p_shipment); v_items text[];
begin
  select * into s from public.shipments x where x.id = p_shipment and (public.is_platform_admin() or x.tenant_id = public.current_tenant_id()) for update;
  if s.id is null or v_plan is null then raise exception 'Shipment not found'; end if;
  if not public.fn_can_plan_shipments() then raise exception 'Only the Logistics team can plan a shipment' using errcode = '42501'; end if;
  if s.status in ('COMPLETED', 'CANCELLED') then raise exception 'This shipment is closed, its plan stays as it is' using errcode = 'BKORD'; end if;
  if v_plan ->> 'planned_at' is null then raise exception 'Plan the route first: the services follow the mode of transport' using errcode = 'BKORD'; end if;
  v_org := core.tenant_org(s.tenant_id);
  -- one that stands only in Master Data becomes a service of the organization with its first use
  if exists (select 1 from unnest(p_keys) k where k like 'S:%') then perform goods_services.fn_logistics_services(v_org); end if;
  select array_agg(distinct c.item) into v_items from unnest(p_keys) k join ops.fn_service_choices(p_shipment) c on c.key = k or c.svc = substr(k, 3) and k like 'S:%' where c.item is not null;
  -- what was chosen before stays possible after another mode of transport
  v_items := coalesce(v_items, '{}') || array(select v.item_code from ops.shipment_service v where v.shipment_id = p_shipment and 'I:' || v.item_code = any (p_keys) and v.item_code <> all (coalesce(v_items, '{}')));
  if cardinality(v_items) <> (select count(distinct k) from unnest(p_keys) k) then raise exception 'Choose the services from the list' using errcode = 'BKORD'; end if;
  delete from ops.shipment_service v where v.shipment_id = p_shipment and v.item_code <> all (v_items);
  insert into ops.shipment_service (shipment_id, tenant_id, organization_uid, item_code, chosen_by) select p_shipment, s.tenant_id, v_org, i, auth.uid() from unnest(v_items) i on conflict on constraint shipment_service_one do nothing;
  update ops.shipment_plan set services_at = now(), services_by = auth.uid() where shipment_id = p_shipment;
  return public.fn_shipment_services(p_shipment);
end $$;
comment on function public.fn_shipment_services_save(uuid, text[]) is 'The Logistics team saves the services that a shipment needs';
revoke all on function public.fn_shipment_services_save(uuid, text[]) from public, anon;
grant execute on function public.fn_shipment_services_save(uuid, text[]) to authenticated, service_role;

select public.fn_app_change_note('Shipments', 'THE PLAN has a second part, THE SERVICE: after the route the Logistics team chooses the services of each move from Goods & Services. The ones the organization arranges by the Incoterm are ticked already; the ones of the vendor or customer are shown. The rules are in Master Data, Incoterm cost rules (md.icr), one row for each kind of shipment, service and mode of transport.');
