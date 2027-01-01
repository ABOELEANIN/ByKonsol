set local lock_timeout = '3s';
-- Each organization switches its logistics modules on and off, and says under which operating regime it works (docs/adr/0082).
-- FIN, FOU, LIN and LOU work alone. Customs needs all four of them, and every other compliance module needs Customs and the four.

-- 1. What a module needs ------------------------------------------------------------------------------------------------------------
create table public.module_needs (
  module_code public.module_code not null,
  needs_code public.module_code not null,
  primary key (module_code, needs_code),
  constraint module_needs_other check (module_code <> needs_code)
);
comment on table public.module_needs is 'Which modules have to be on for a module to work. Every need is written out, also those of a needed module.';
create index module_needs_needs_idx on public.module_needs (needs_code);
insert into public.module_needs (module_code, needs_code)
  select m::public.module_code, n::public.module_code from unnest(array['CST', 'LCM', 'EDF', 'QIZ', 'COO', 'DRW', 'TAD', 'FZN', 'EZN', 'TMP', 'FNL', 'IDA', 'ICA']) m
    cross join unnest(array['FIN', 'FOU', 'LIN', 'LOU', 'CST']) n where m <> n;

-- 2. Which modules fit a company: advice only, it switches nothing on or off --------------------------------------------------------
create table public.module_fit (
  customs_side text not null check (customs_side in ('MAINLAND', 'FREE_ZONE', 'ECONOMIC_ZONE')),
  activity text not null check (activity in ('MANUFACTURER', 'TRADER', 'SERVICES')),
  module_code public.module_code not null,
  level text not null check (level in ('CORE', 'CONDITIONAL', 'OUTSIDE')),
  primary key (customs_side, activity, module_code)
);
comment on table public.module_fit is 'How well a compliance module fits a company: CORE is proposed, CONDITIONAL is offered, OUTSIDE is not proposed. The organization can always choose otherwise.';
insert into public.module_fit (customs_side, activity, module_code, level)
  select s, a, m::public.module_code, case
      when m in ('CST', 'LCM') then 'CORE'
      when m = 'FZN' then case s when 'FREE_ZONE' then 'CORE' else 'OUTSIDE' end
      when m = 'EZN' then case s when 'ECONOMIC_ZONE' then 'CORE' else 'OUTSIDE' end
      when m = 'COO' then case a when 'SERVICES' then 'CONDITIONAL' else 'CORE' end
      when m in ('QIZ', 'TAD', 'DRW') then case a when 'SERVICES' then 'OUTSIDE' else 'CONDITIONAL' end
      when m in ('ICA', 'IDA') then case a when 'MANUFACTURER' then 'CONDITIONAL' else 'OUTSIDE' end
      else 'CONDITIONAL' end
  from unnest(array['MAINLAND', 'FREE_ZONE', 'ECONOMIC_ZONE']) s cross join unnest(array['MANUFACTURER', 'TRADER', 'SERVICES']) a
    cross join unnest(array['CST', 'LCM', 'EDF', 'QIZ', 'COO', 'DRW', 'TAD', 'FZN', 'EZN', 'TMP', 'FNL', 'IDA', 'ICA']) m;

-- 3. The operating regime of an organization ----------------------------------------------------------------------------------------
create table core.operating_regime (
  code text primary key check (code ~ '^[A-Z]{3,4}$'),
  sort integer not null,
  customs_side text not null check (customs_side in ('MAINLAND', 'FREE_ZONE', 'ECONOMIC_ZONE')),
  name_en text not null, name_ar text not null, name_tr text not null, name_fr text not null, name_es text not null, name_zh text not null,
  name_de text not null, name_hi text not null, name_pt text not null, name_ja text not null, name_ru text not null, name_ko text not null,
  is_active boolean not null default true
);
comment on table core.operating_regime is 'Operating regimes of a company in Egypt. The customs side decides whether goods between two companies cross a customs border.';
insert into core.operating_regime (code, sort, customs_side, name_en, name_ar, name_tr, name_fr, name_es, name_zh, name_de, name_hi, name_pt, name_ja, name_ru, name_ko) values
('GEN', 1, 'MAINLAND', 'Mainland company outside the Investment Law', 'شركة داخل البلاد خارج قانون الاستثمار', 'Yatırım Kanunu dışındaki ülke içi şirket', 'Société sur le territoire douanier hors loi sur l''investissement', 'Empresa en territorio nacional fuera de la Ley de Inversiones', '投资法以外的境内公司', 'Unternehmen im Inland außerhalb des Investitionsgesetzes', 'निवेश कानून के बाहर मुख्यभूमि की कंपनी', 'Empresa no território nacional fora da Lei de Investimento', '投資法の対象外の国内会社', 'Компания на основной территории вне Закона об инвестициях', '투자법 적용 외 본토 회사'),
('MNLD', 2, 'MAINLAND', 'Mainland Investment', 'الاستثمار الداخلي', 'Ülke içi yatırım', 'Investissement sur le territoire national', 'Inversión en territorio nacional', '境内投资', 'Investition im Inland', 'मुख्यभूमि निवेश', 'Investimento no território nacional', '国内投資', 'Инвестиции на основной территории', '본토 투자'),
('INVZ', 3, 'MAINLAND', 'Investment Zone', 'منطقة استثمارية', 'Yatırım bölgesi', 'Zone d''investissement', 'Zona de inversión', '投资区', 'Investitionszone', 'निवेश क्षेत्र', 'Zona de investimento', '投資区域', 'Инвестиционная зона', '투자 구역'),
('TECZ', 4, 'MAINLAND', 'Technology Zone', 'منطقة تكنولوجية', 'Teknoloji bölgesi', 'Zone technologique', 'Zona tecnológica', '科技区', 'Technologiezone', 'प्रौद्योगिकी क्षेत्र', 'Zona tecnológica', 'テクノロジー区域', 'Технологическая зона', '기술 구역'),
('PUFZ', 5, 'FREE_ZONE', 'Public Free Zone', 'منطقة حرة عامة', 'Kamu serbest bölgesi', 'Zone franche publique', 'Zona franca pública', '公共自由区', 'Öffentliche Freizone', 'सार्वजनिक मुक्त क्षेत्र', 'Zona franca pública', '公共フリーゾーン', 'Общая свободная зона', '공공 자유 구역'),
('PRFZ', 6, 'FREE_ZONE', 'Private Free Zone', 'منطقة حرة خاصة', 'Özel serbest bölge', 'Zone franche privée', 'Zona franca privada', '私人自由区', 'Private Freizone', 'निजी मुक्त क्षेत्र', 'Zona franca privada', '専用フリーゾーン', 'Частная свободная зона', '민간 자유 구역'),
('SPZN', 7, 'ECONOMIC_ZONE', 'Special Economic Zone', 'منطقة اقتصادية ذات طبيعة خاصة', 'Özel ekonomik bölge', 'Zone économique spéciale', 'Zona económica especial', '经济特区', 'Sonderwirtschaftszone', 'विशेष आर्थिक क्षेत्र', 'Zona económica especial', '経済特区', 'Особая экономическая зона', '경제특구');

do $$
declare t text;
begin
  foreach t in array array['public.module_needs', 'public.module_fit', 'core.operating_regime'] loop
    execute format('alter table %s enable row level security', t);
    execute format('revoke all on %s from public, anon, authenticated', t);
    -- people read them through the functions below, never as tables
    execute format('create policy admin_read on %s for select to authenticated using ((select public.is_platform_admin()))', t);
    execute format('grant select on %s to service_role', t);
    perform audit.fn_attach(t::regclass, '{}');
  end loop;
end $$;
create trigger zz_cache_key after insert or update or delete or truncate on public.module_needs for each statement execute function public.tg_cache_bump_key('settings');
create trigger zz_cache_key after insert or update or delete or truncate on public.module_fit for each statement execute function public.tg_cache_bump_key('settings');

alter table core.organizations
  add column operating_regime text references core.operating_regime (code) on update cascade,
  add column zone_name text check (length(zone_name) <= 200),
  add column zone_licence_no text check (length(zone_licence_no) <= 100);
create index organizations_operating_regime_idx on core.organizations (operating_regime) where operating_regime is not null;
comment on column core.organizations.operating_regime is 'core.operating_regime: under which law and in which kind of place the company works. Empty: not known.';
comment on column core.organizations.zone_name is 'The zone of a company in a free zone or an economic zone';
alter table public.organization_signups
  add column operating_regime text references core.operating_regime (code) on update cascade, add column zone_name text, add column zone_licence_no text;

create function public.fn_operating_regimes(p_lang text default 'en') returns table (code text, side text, name text)
language sql stable security definer set search_path to '' as $$
  select r.code, r.customs_side, coalesce(to_jsonb(r) ->> ('name_' || lower(left(p_lang, 2))), r.name_en) from core.operating_regime r where r.is_active and auth.uid() is not null order by r.sort
$$;

-- 4. On or off ------------------------------------------------------------------------------------------------------------------------
/* A kind of shipment is on until somebody switches it off, every other module is off until somebody switches it on. It works only while all it needs is on too. */
create or replace function public.fn_org_module_on(p_company uuid, p_code text) returns boolean
language sql stable security definer set search_path to '' as $$
  select coalesce((select bool_and(coalesce(s.enabled, c.code in ('FIN', 'FOU', 'LIN', 'LOU')))
    from (select upper(p_code) as code union all select n.needs_code::text from public.module_needs n where n.module_code::text = upper(p_code)) c
      left join public.organization_module_settings s on s.organization_id = p_company and s.module_code::text = c.code), false)
$$;

/* What has to be finished before a module can be switched off, in groups */
create function ops.fn_flow_offered(p_company uuid, p_foreign boolean, p_way text) returns boolean
language sql stable security definer set search_path to '' as $$
  select (coalesce(p_foreign, true) and public.fn_org_module_on(p_company, 'F' || p_way)) or (not coalesce(p_foreign, false) and public.fn_org_module_on(p_company, 'L' || p_way))
$$;
comment on function ops.fn_flow_offered(uuid, boolean, text) is 'Can the organization ship with this partner? p_way is IN or OU. A partner without a country may be at home or abroad, so one of the two modules is enough.';
create function ops.fn_module_open_work(p_company uuid, p_code text) returns table (kind text, n bigint, refs text)
language sql stable security definer set search_path to '' as $$
  with flow as (
    select s.is_request, s.reference from public.shipments s join public.modules m on m.id = s.module_id
    where p_code in ('FIN', 'FOU', 'LIN', 'LOU') and m.code::text = p_code and s.tenant_id = p_company and not s.is_test and s.status not in ('COMPLETED', 'CANCELLED')
  ), regime as (select r.regime from (values ('TAD', 'TEMPORARY_ADMISSION'), ('FZN', 'FREE_ZONE'), ('EZN', 'ECONOMIC_ZONE')) r (code, regime) where p_code in (r.code, 'CST')
    union all select 'BONDED' where p_code = 'CST'),
  w (nr, kind, ref) as (
    select 1, 'REQUESTS', f.reference from flow f where f.is_request
    union all select 2, 'SHIPMENTS', f.reference from flow f where not f.is_request
    union all select 3, 'DECLARATIONS', coalesce(d.declaration_no, s.reference) from cst.declaration d left join public.shipments s on s.id = d.shipment_id
      where d.tenant_id = p_company and d.status not in ('RELEASED', 'CANCELLED') and (p_code = 'CST' or p_code = 'TAD' and d.regime = 'TEMP_ADMISSION' or p_code = 'DRW' and d.regime = 'DRAWBACK'
        or p_code = 'TMP' and d.regime = 'TEMP_IMPORT' or p_code = 'FZN' and d.regime = 'FREE_ZONE' or p_code = 'EZN' and d.regime = 'ECONOMIC_ZONE' or p_code = 'QIZ' and d.regime = 'QIZ')
    -- a file that nobody worked on counts only while its shipment is on the way
    union all select 4, 'CUSTOMS_FILES', s.reference from cst.customs_file f join public.shipments s on s.id = f.shipment_id
      where p_code = 'CST' and f.tenant_id = p_company and f.closed_at is null and s.status <> 'CANCELLED' and (s.status <> 'COMPLETED' or f.chosen_at is not null)
    union all select 5, 'GUARANTEES', g.guarantee_no from cst.guarantee g where p_code = 'CST' and g.tenant_id = p_company and g.ended_on is null
    union all select 6, 'CLAIMS', c.claim_no from cst.claim c where c.tenant_id = p_company and p_code in (c.module, 'CST') and c.status not in ('CLOSED', 'CANCELLED', 'REJECTED')
    union all select 7, 'SETTLEMENTS', t.settlement_no from cst.settlement t where p_code in ('CST', 'ICA') and t.tenant_id = p_company and t.internal <> 'WITHDRAWN' and t.customs <> 'CLOSED'
    union all select 8, 'DUTIES', coalesce(d.declaration_no, '—') || ' / ' || l.line_no from (select distinct o.line_id from cst.fn_obligations(p_company) o where p_code = 'CST' and (o.suspended > 0 or o.payable > 0)) o
      join cst.declaration_line l on l.id = o.line_id join cst.declaration d on d.id = l.declaration_id
    union all select 9, 'LOTS', b.item_code || ' / ' || b.lot_no from goods_services.custody_balance b join regime r on r.regime = b.customs_regime where b.organization_uid::text = core.tenant_org(p_company) and b.balance_qty > 0
    union all select 10, 'MACHINES', m.name from cst.machine_stay m where p_code in ('TMP', 'CST') and m.tenant_id = p_company and m.left_on is null and m.removed_why is null
    union all select 11, 'ZONE_ORDERS', z.order_no from cst.zone_order z join regime r on r.regime = z.regime where z.tenant_id = p_company and z.status = 'OPEN'
    union all select 12, 'PERIODS', y.first_day::text || ' – ' || y.last_day::text from cst.custody_period y join regime r on r.regime = y.regime where y.tenant_id = p_company and y.status = 'OPEN'
    union all select 12, 'PERIODS', q.first_day::text || ' – ' || q.last_day::text from cst.qiz_period q where p_code = 'QIZ' and q.tenant_id = p_company and q.status = 'OPEN'
    union all select 13, 'ADJUSTMENTS', left(a.id::text, 8) from cst.cost_adjustment a where p_code = 'LCM' and a.tenant_id = p_company and a.status not in ('CLOSED', 'WITHDRAWN', 'RECONCILED')
    union all select 14, 'PROOFS', left(o.id::text, 8) from cst.origin_proof o where p_code = 'COO' and o.tenant_id = p_company and o.status = 'DRAFT'
    union all select 15, 'APPLICATIONS', left(o.id::text, 8) from cst.norm o where p_code = 'ICA' and o.tenant_id = p_company and o.status = 'SENT'
    union all select 15, 'APPLICATIONS', left(o.id::text, 8) from cst.ida_need o where p_code = 'IDA' and o.tenant_id = p_company and o.status in ('SENT', 'ACKNOWLEDGED')
    union all select 16, 'DISPUTES', o.material from cst.norm_dispute o where p_code = 'ICA' and o.tenant_id = p_company and o.status <> 'CLOSED')
  select x.kind, x.n, x.refs from (select w.nr, w.kind, count(*) as n, string_agg(w.ref, ', ' order by w.ref) filter (where w.place <= 10) as refs
    from (select w.*, row_number() over (partition by w.nr, w.kind order by w.ref) as place from w) w group by w.nr, w.kind) x order by x.nr
$$;
comment on function ops.fn_module_open_work(uuid, text) is 'Open work of a module in an organization: a module with open work cannot be switched off. The first ten references of each kind.';

create or replace function public.fn_modules_get(p_company uuid default null::uuid) returns jsonb
language sql stable security definer set search_path to '' as $$
  with me as (select coalesce(p_company, public.current_tenant_id()) as id),
  own as (select me.id, (select public.is_platform_admin()) or me.id = public.current_tenant_id() or me.id = any (coalesce(public.fn_director_companies(), '{}'::uuid[])) as may from me),
  org as (select o.country_code, o.operating_regime, o.zone_name, o.zone_licence_no, r.customs_side,
      case o.org_type when 'MFG' then 'MANUFACTURER' when 'TRD' then 'TRADER' when 'SVC' then 'SERVICES' when 'LSP' then 'SERVICES' end as activity
    from own join core.organizations o on o.organization_id = own.id left join core.operating_regime r on r.code = o.operating_regime where own.may),
  m as (select m.code::text as code, m.name, m.family::text as family, m.settings_group, m.sort_order, public.fn_org_module_on(own.id, m.code::text) as enabled,
      (select coalesce(jsonb_agg(n.needs_code order by n.needs_code::text), '[]') from public.module_needs n where n.module_code = m.code) as needs,
      -- without the activity of the company only what is the same for all activities
      (select case when count(distinct f.level) = 1 then min(f.level) end from org join public.module_fit f on f.customs_side = org.customs_side and f.activity = coalesce(org.activity, f.activity) where f.module_code = m.code) as level
    from public.modules m cross join own where own.may and m.is_active and m.family::text in ('FLOW', 'COMPLIANCE'))
  select jsonb_build_object(
    'can_edit', public.fn_order_entry_can_edit((select me.id from me)),
    -- the modules this person may not use, whatever the organization has
    'off', (select coalesce(jsonb_agg(o.code order by o.code), '[]'::jsonb) from public.modules o where o.id = any (public.fn_my_modules_off())),
    'flows', coalesce((select jsonb_agg(jsonb_build_object('code', m.code, 'name', m.name, 'enabled', m.enabled) order by array_position(array['FIN', 'FOU', 'LIN', 'LOU'], m.code)) from m where m.family = 'FLOW'), '[]'::jsonb),
    'modules', coalesce((select jsonb_agg(jsonb_build_object('code', m.code, 'name', m.name, 'family', m.family, 'enabled', m.enabled, 'base', m.code = 'CST', 'group', m.settings_group, 'needs', m.needs, 'level', m.level)
        order by m.settings_group nulls last, m.sort_order nulls last, m.name) from m where m.family = 'COMPLIANCE'), '[]'::jsonb),
    'regime', (select jsonb_build_object('egypt', org.country_code = 'EG', 'code', org.operating_regime, 'side', org.customs_side, 'zone', org.zone_name, 'licence', org.zone_licence_no) from org))
$$;

drop function public.fn_module_save(text, boolean, uuid);
create function public.fn_module_save(p_code text, p_on boolean, p_company uuid default null::uuid, p_with_needs boolean default false) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_co uuid := coalesce(p_company, public.current_tenant_id()); v_code text := upper(coalesce(p_code, '')); v_family text; v_list text; v_open jsonb; r record;
begin
  if not public.fn_order_entry_can_edit(v_co) then
    raise exception 'Only the Logistics Manager of this organization can switch modules on or off';
  end if;
  if p_on is null then raise exception 'On or off is missing'; end if;
  select m.family::text into v_family from public.modules m where m.code::text = v_code and m.is_active and m.family::text in ('FLOW', 'COMPLIANCE');
  if v_family is null then raise exception 'Unknown module %', v_code; end if;
  -- new shipments and declarations of this organization wait until this is decided, and the other way round
  perform pg_advisory_xact_lock(hashtextextended('modules:' || v_co, 0));
  if p_on then
    select string_agg(n.needs_code::text, ', ' order by n.needs_code::text) into v_list from public.module_needs n where n.module_code::text = v_code and not public.fn_org_module_on(v_co, n.needs_code::text)
      -- Customs itself stands on the four kinds of shipment: name it only when it is switched off, not when one of them is
      and coalesce((select not s.enabled from public.organization_module_settings s where s.organization_id = v_co and s.module_code = n.needs_code), n.needs_code::text not in ('FIN', 'FOU', 'LIN', 'LOU'));
    if v_list is not null and not coalesce(p_with_needs, false) then raise exception '% also needs %. Switch them on too.', v_code, v_list using errcode = 'BKORD'; end if;
    insert into public.organization_module_settings as s (organization_id, module_code, enabled, updated_at, updated_by)
      select v_co, c.code, true, now(), auth.uid() from (select v_code::public.module_code as code union select n.needs_code from public.module_needs n where n.module_code::text = v_code) c
      on conflict (organization_id, module_code) do update set enabled = true, updated_at = now(), updated_by = auth.uid() where not s.enabled;
    -- imports and exports that waited for customs while it was off get their customs file now
    if public.fn_org_module_on(v_co, 'CST') then
      for r in select h.shipment_id from ops.shipment_handover h join public.shipments s on s.id = h.shipment_id
        where h.tenant_id = v_co and h.goes_to = 'CUSTOMS' and s.status not in ('COMPLETED', 'CANCELLED') and not exists (select 1 from cst.customs_file f where f.shipment_id = h.shipment_id)
          and not exists (select 1 from ops.release_record x where x.shipment_id = h.shipment_id) loop
        perform cst.fn_file_open(r.shipment_id);
      end loop;
    end if;
  elsif public.fn_org_module_on(v_co, v_code) then
    select string_agg(n.module_code::text, ', ' order by n.module_code::text) into v_list from public.module_needs n where n.needs_code::text = v_code and public.fn_org_module_on(v_co, n.module_code::text);
    if v_list is not null then raise exception '% is needed by %. Switch these off first.', v_code, v_list using errcode = 'BKORD'; end if;
    if v_family = 'FLOW' and not exists (select 1 from unnest(array['FIN', 'FOU', 'LIN', 'LOU']) f where f <> v_code and public.fn_org_module_on(v_co, f)) then
      raise exception 'At least one logistics module stays on' using errcode = 'BKORD';
    end if;
    select jsonb_agg(jsonb_build_object('kind', w.kind, 'n', w.n, 'refs', w.refs)) into v_open from ops.fn_module_open_work(v_co, v_code) w;
    -- the answer lists what is open, and nothing was changed
    if v_open is not null then return public.fn_modules_get(v_co) || jsonb_build_object('open', jsonb_build_object('code', v_code, 'work', v_open)); end if;
    insert into public.organization_module_settings (organization_id, module_code, enabled, updated_at, updated_by) values (v_co, v_code::public.module_code, false, now(), auth.uid())
      on conflict (organization_id, module_code) do update set enabled = false, updated_at = now(), updated_by = auth.uid();
  else
    -- it did not work anyway because something it needs is off: take the choice back
    update public.organization_module_settings s set enabled = false, updated_at = now(), updated_by = auth.uid() where s.organization_id = v_co and s.module_code::text = v_code and s.enabled;
  end if;
  return public.fn_modules_get(v_co);
end $$;
comment on function public.fn_module_save(text, boolean, uuid, boolean) is 'Switches a module of an organization on or off. With open work it stays on, and the answer lists that work under open.';

create function public.fn_operating_regime_save(p_company uuid, p_regime text, p_zone text default null, p_licence text default null) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_co uuid := coalesce(p_company, public.current_tenant_id()); v_side text; v_zone text := nullif(btrim(p_zone), '');
begin
  if not public.fn_order_entry_can_edit(v_co) then raise exception 'Only the Logistics Manager of this organization can change this'; end if;
  select r.customs_side into v_side from core.operating_regime r where r.code = p_regime and r.is_active;
  if v_side is null then raise exception 'Choose an operating regime from the list'; end if;
  if v_side <> 'MAINLAND' and v_zone is null then raise exception 'Enter the name of the zone'; end if;
  update core.organizations o set operating_regime = p_regime, zone_name = case when v_side <> 'MAINLAND' then v_zone end, zone_licence_no = case when v_side <> 'MAINLAND' then nullif(btrim(p_licence), '') end, updated_at = now() where o.organization_id = v_co;
  return public.fn_modules_get(v_co);
end $$;

-- 5. No shipping request and no shipment in a module that is off ----------------------------------------------------------------------
create function ops.trg_shipment_module_on() returns trigger language plpgsql security definer set search_path to '' as $$
declare v_code text;
begin
  if new.is_test then return new; end if;
  select m.code::text into v_code from public.modules m where m.id = new.module_id and m.family::text = 'FLOW';
  if v_code is null then return new; end if;
  perform pg_advisory_xact_lock_shared(hashtextextended('modules:' || new.tenant_id, 0));
  if not public.fn_org_module_on(new.tenant_id, v_code) then
    raise exception '% is switched off for this organization. The Logistics Manager can switch it on in Settings.', v_code using errcode = 'BKORD';
  end if;
  return new;
end $$;
create trigger trg_02_module_on before insert on public.shipments for each row execute function ops.trg_shipment_module_on();
create trigger trg_02_module_on_again before update of module_id, status on public.shipments for each row
  when (new.module_id is distinct from old.module_id or old.status in ('COMPLETED', 'CANCELLED') and new.status not in ('COMPLETED', 'CANCELLED')) execute function ops.trg_shipment_module_on();

-- 6. The release by customs while the Customs module is off: Logistics enters it ------------------------------------------------------
create table ops.release_record (
  shipment_id uuid primary key references public.shipments (id) on delete cascade,
  tenant_id uuid not null references core.organizations (organization_id),
  reference text not null check (length(btrim(reference)) between 1 and 100),
  paper_path text check (length(paper_path) <= 500),
  paper_name text check (length(paper_name) <= 300),
  note text check (length(note) <= 2000),
  entered_by uuid references public.users (id) on delete set null,
  entered_at timestamptz not null default now(),
  constraint release_record_paper check ((paper_path is null) = (paper_name is null))
);
comment on table ops.release_record is 'Release of an import or export by customs in an organization without the Customs module: reference and paper of the customs broker. The day is the event RELEASED in ops.milestone.';
create index release_record_tenant_idx on ops.release_record (tenant_id);
create index release_record_entered_by_idx on ops.release_record (entered_by);
alter table ops.release_record enable row level security;
revoke all on ops.release_record from public, anon, authenticated;
create policy own_read on ops.release_record for select to authenticated using (tenant_id = (select public.current_tenant_id()));
select audit.fn_attach('ops.release_record'::regclass, '{entered_at}');

create function public.fn_shipment_release_save(p_shipment uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare s public.shipments := ops.fn_booking_mine(p_shipment); n record; v_at timestamptz := ops.to_ts(nullif(p ->> 'at', '')); v_ref text := nullif(btrim(p ->> 'reference'), ''); v_path text := nullif(p ->> 'path', ''); v_old ops.release_record;
begin
  if public.fn_org_module_on(s.tenant_id, 'CST') then raise exception 'Customs is switched on: the release comes from its declaration' using errcode = 'BKORD'; end if;
  select * into n from ops.fn_next_step(s.id);
  if n.kind is distinct from 'CUSTOMS' then raise exception 'This shipment does not go to customs' using errcode = 'BKORD'; end if;
  if n.state not in ('OPEN', 'DONE') then raise exception 'Finish the step before this one first' using errcode = 'BKORD'; end if;
  if ops.fn_file_closed(s.id) then raise exception 'The file of this shipment is closed. Open it again first.' using errcode = 'BKORD'; end if;
  if v_at is null then raise exception 'Enter the date and the time' using errcode = 'BKORD'; end if;
  if v_at > now() + interval '5 minutes' then raise exception 'This moment lies in the future' using errcode = 'BKORD'; end if;
  if v_ref is null then raise exception 'Enter the reference of the customs broker' using errcode = 'BKORD'; end if;
  select * into v_old from ops.release_record x where x.shipment_id = s.id;
  if v_path is not null and v_path is distinct from v_old.paper_path and (v_path not like public.current_tenant_id()::text || '/releases/' || s.id::text || '/%' or nullif(btrim(p ->> 'name'), '') is null) then raise exception 'Choose the file of the paper' using errcode = 'BKORD'; end if;
  -- without a new file the one from before stays
  insert into ops.release_record as x (shipment_id, tenant_id, reference, paper_path, paper_name, note, entered_by) values (s.id, s.tenant_id, v_ref, v_path, case when v_path is not null then left(coalesce(nullif(btrim(p ->> 'name'), ''), v_old.paper_name), 300) end, nullif(btrim(p ->> 'note'), ''), public.fn_me())
    on conflict (shipment_id) do update set reference = excluded.reference, note = excluded.note, entered_by = excluded.entered_by, entered_at = now(), paper_path = coalesce(excluded.paper_path, x.paper_path), paper_name = coalesce(excluded.paper_name, x.paper_name);
  perform public.fn_shipment_dates_save(s.id, jsonb_build_object('RELEASED', v_at));
  return public.fn_shipment_next(s.id);
end $$;

-- 7. What offers, lists and starts shipments ------------------------------------------------------------------------------------------

-- MY PORTAL and the own form: a vendor or customer whose kind of shipment is switched off is offered with that reason

CREATE OR REPLACE FUNCTION public.fn_shipment_start_choices()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := public.current_tenant_id(); v_kind text; v_may boolean; v_lines uuid[]; v_out jsonb := '{}';
begin
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  foreach v_kind in array array['PO', 'SO'] loop
    v_may := public.fn_can_create_shipments(v_kind);
    v_lines := case when not v_may then null when v_kind = 'PO' then (select array_agg(x.id) from public.purchase_order_lines x join public.purchase_orders o on o.id = x.order_id where o.tenant_id = v_t and o.status = 'open')
      else (select array_agg(x.id) from public.sales_order_lines x join public.sales_orders o on o.id = x.order_id where o.tenant_id = v_t and o.status = 'open') end;
    v_out := v_out || jsonb_build_object(v_kind, jsonb_build_object('may', v_may, 'parties', coalesce((
      select jsonb_agg(jsonb_build_object('id', z.party, 'name', z.name, 'orders', z.orders, 'lines', z.lines, 'foreign', ops.fn_foreign(v_t, z.party), 'off', not ops.fn_flow_offered(v_t, ops.fn_foreign(v_t, z.party), case v_kind when 'PO' then 'IN' else 'OU' end)) order by lower(z.name), z.party) from (
        select o.party, coalesce(g.legal_name_en, g.legal_name_ar) as name, count(distinct l.order_id) as orders, count(*) as lines from ops.fn_order_lines(v_lines) l
          join lateral (select a.party_organization_id as party from public.purchase_orders a where a.id = l.order_id union all select a.party_organization_id from public.sales_orders a where a.id = l.order_id) o on true
          join core.organizations g on g.organization_id = o.party where l.block is null and l.allocated < l.approved group by 1, 2) z), '[]')));
  end loop;
  return v_out;
end $function$;

CREATE OR REPLACE FUNCTION public.fn_issued_choices()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_kind text; v_from uuid[]; v_out jsonb := '{}';
begin
  foreach v_kind in array array['PO', 'SO'] loop
    v_from := ops.fn_issuers(v_kind);
    v_out := v_out || jsonb_build_object(v_kind, jsonb_build_object('may', cardinality(v_from) > 0, 'parties', coalesce((
      select jsonb_agg(jsonb_build_object('id', z.tenant_id, 'name', z.name, 'orders', z.orders, 'lines', z.lines, 'foreign', ops.fn_foreign(z.tenant_id, public.current_tenant_id()), 'off', not ops.fn_flow_offered(z.tenant_id, ops.fn_foreign(z.tenant_id, public.current_tenant_id()), case v_kind when 'PO' then 'IN' else 'OU' end)) order by lower(z.name), z.tenant_id) from (
        select l.tenant_id, coalesce(g.legal_name_en, g.legal_name_ar) as name, count(distinct l.order_id) as orders, count(*) as lines
        from ops.fn_order_lines(ops.fn_issued_lines(v_kind, v_from)) l join core.organizations g on g.organization_id = l.tenant_id
        where l.block is null and l.allocated < l.approved group by 1, 2) z), '[]')));
  end loop;
  return v_out;
end $function$;


-- an approved order whose module is switched off stays in the list and says why it cannot be shipped

CREATE OR REPLACE FUNCTION public.fn_orders_to_ship(p_group text DEFAULT NULL::text, p_module text DEFAULT NULL::text, p_search text DEFAULT NULL::text, p_page integer DEFAULT 1)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := public.current_tenant_id(); v_off text[]; v_org_off text[]; v_find text := lower(btrim(coalesce(p_search, ''))); v_size constant int := 25; v_today date := (now() at time zone 'Africa/Cairo')::date; v_lines uuid[]; v jsonb;
begin
  if auth.uid() is null or v_t is null or not public.fn_has_work() then return null; end if;
  select coalesce(array_agg(m.code::text), '{}') into v_off from public.modules m where m.id = any (coalesce(public.fn_my_modules_off(), '{}'));
  select coalesce(array_agg(f), '{}') into v_org_off from unnest(array['FIN', 'FOU', 'LIN', 'LOU']) f where not public.fn_org_module_on(v_t, f);
  select array_agg(l.id) into v_lines from (select x.id from public.purchase_order_lines x join public.purchase_orders o on o.id = x.order_id where o.tenant_id = v_t and o.status = 'open'
    union all select x.id from public.sales_order_lines x join public.sales_orders o on o.id = x.order_id where o.tenant_id = v_t and o.status = 'open') l;
  with l as materialized (select x.* from ops.fn_order_lines(v_lines) x where x.block is null),
  -- an order stays here while something of it is on no request and no shipment
  w as materialized (select l.order_id, l.kind, bool_or(l.allocated > 0) as partly from l group by 1, 2 having bool_or(l.allocated < l.approved)),
  o as materialized (select w.*, h.order_no, h.order_date, h.incoterm, h.notes, h.ready_on, h.party from w join lateral (
      select p.order_no, p.order_date, p.incoterm, p.notes, p.ready_on, p.party_organization_id as party from public.purchase_orders p where w.kind = 'PO' and p.id = w.order_id
      union all select p.order_no, p.order_date, p.incoterm, p.notes, p.ready_on, p.party_organization_id from public.sales_orders p where w.kind = 'SO' and p.id = w.order_id) h on true),
  -- foreign goods come in by FIN and go out by FOU, the others by LIN and LOU
  c as materialized (select g.organization_id as party, coalesce(g.legal_name_en, g.legal_name_ar) as name, g.country_code::text as country, coalesce(ops.fn_foreign(v_t, g.organization_id), false) as abroad from core.organizations g where g.organization_id in (select o.party from o)),
  f as materialized (select o.*, c.name, c.country, m.module, ops.fn_ready_group(o.ready_on, v_today) as grp from o left join c on c.party = o.party
      cross join lateral (select case when coalesce(c.abroad, false) then 'F' else 'L' end || case o.kind when 'PO' then 'IN' else 'OU' end as module) m
    where m.module <> all (v_off) and (coalesce(p_module, '') = '' or m.module = p_module)
      and (v_find = '' or strpos(lower(concat_ws(' ', o.order_no, c.name)), v_find) > 0 or exists (select 1 from l where l.order_id = o.order_id and strpos(lower(concat_ws(' ', l.item_code, l.description)), v_find) > 0))),
  r as (select f.*, row_number() over (order by f.ready_on nulls last, f.order_date, f.order_no, f.order_id) as nr from f where f.grp = p_group),
  k as (select r.* from r order by r.nr limit v_size offset (greatest(coalesce(p_page, 1), 1) - 1) * v_size),
  may as (select x.kind, public.fn_can_edit_orders(x.kind) as edit, public.fn_can_create_shipments(x.kind) as ship from (values ('PO'), ('SO')) x (kind))
  select jsonb_build_object('week', ops.fn_week_start(v_today), 'size', v_size, 'groups', coalesce((select jsonb_object_agg(g.grp, g.n) from (select f.grp, count(*) as n from f group by 1) g), '{}'),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('id', k.order_id, 'kind', k.kind, 'no', k.order_no, 'date', k.order_date, 'ready', k.ready_on, 'incoterm', k.incoterm, 'notes', nullif(btrim(k.notes), ''), 'party', k.name, 'country', k.country, 'module', k.module, 'partly', k.partly, 'edit', may.edit, 'ship', may.ship and k.module <> all (v_org_off), 'off', k.module = any (v_org_off),
        'lines', (select jsonb_agg(jsonb_build_object('id', l.line_id, 'line_no', l.line_no, 'item_code', l.item_code, 'description', l.description, 'names', goods_services.names(i.organization_uid, i.item_code, i.name_i18n), 'uom', l.uom, 'ordered', l.approved, 'shipped', l.allocated, 'left', greatest(l.approved - l.allocated, 0)) order by l.line_no, l.line_id)
          from l left join goods_services.goods_services i on i.organization_uid = core.tenant_org(v_t) and i.item_code = goods_services.norm_code(l.item_code) where l.order_id = k.order_id)) order by k.nr) from k join may on may.kind = k.kind), '[]')) into v;
  return v;
end $function$;


-- the Logistics Manager chooses for a user among the modules of the organization

CREATE OR REPLACE FUNCTION public.fn_user_modules_get(p_company uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_orgs jsonb; v_co uuid;
begin
  if not coalesce(public.is_platform_admin() or public.me_role() in ('logistics_director', 'logistics_manager'), false) then
    return jsonb_build_object('can_edit', false);
  end if;
  with mine as (
    select distinct u.tenant_id from public.users u
     where (public.is_platform_admin() or u.tenant_id = public.current_tenant_id() or u.tenant_id = any(coalesce(public.fn_director_companies(), '{}'::uuid[])))
       and public.fn_can_set_user_modules(u.id))
  select coalesce(jsonb_agg(jsonb_build_object('id', o.organization_id, 'name', o.legal_name_en) order by o.legal_name_en), '[]'::jsonb)
    into v_orgs from mine join core.organizations o on o.organization_id = mine.tenant_id;
  -- the organization asked for, else the own one, else the first
  select (x.o->>'id')::uuid into v_co from jsonb_array_elements(v_orgs) with ordinality x (o, n)
   order by (x.o->>'id')::uuid is not distinct from p_company desc, (x.o->>'id')::uuid is not distinct from public.current_tenant_id() desc, x.n limit 1;
  return jsonb_build_object('can_edit', true, 'organizations', v_orgs, 'organization', v_co,
    -- the kinds of shipment and the compliance modules the organization has
    'modules', (select coalesce(jsonb_agg(jsonb_build_object('code', m.code, 'name', m.name, 'family', m.family)
          order by (m.family::text = 'COMPLIANCE'), m.settings_group nulls first, m.sort_order nulls last, m.name), '[]'::jsonb)
        from public.modules m where m.is_active and m.family::text in ('FLOW', 'COMPLIANCE') and public.fn_org_module_on(v_co, m.code::text)),
    'users', (select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'name', u.full_name, 'role', u.portal_role,
          'off', (select coalesce(jsonb_agg(s.module_code order by s.module_code), '[]'::jsonb) from public.user_module_settings s where s.user_id = u.id and not s.enabled),
          -- modules of which steps are still given to this person by name
          'open', (select coalesce(jsonb_agg(distinct m.code), '[]'::jsonb) from public.shipment_steps ss join public.shipments sh on sh.id = ss.shipment_id
                     join public.modules m on m.id = sh.module_id
                    where ss.assigned_to = u.id and ss.status::text in ('PENDING', 'IN_PROGRESS', 'BLOCKED') and not sh.is_test and sh.status::text not in ('COMPLETED', 'CANCELLED')))
          order by u.full_name), '[]'::jsonb)
        from public.users u where u.tenant_id = v_co and public.fn_can_set_user_modules(u.id)));
end $function$;


-- Customs off: no customs file, and no notice to the customs team. Logistics records the release itself.

CREATE OR REPLACE FUNCTION cst.fn_file_open(p_shipment uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare s record; v_id uuid; v_own text;
begin
  select h.id, h.tenant_id, m.code::text as flow into s from public.shipments h join public.modules m on m.id = h.module_id where h.id = p_shipment;
  if s.flow is null or s.flow not in ('FIN', 'FOU') or not public.fn_org_module_on(s.tenant_id, 'CST') then return null; end if;
  -- the licence says that the organization is in a zone; without one the mainland is proposed, and a person confirms it
  select coalesce(min(z.regime), 'MAINLAND') into v_own from cst.zone_licence z where z.tenant_id = s.tenant_id and (z.valid_to is null or z.valid_to >= current_date) having count(distinct z.regime) < 2;
  insert into cst.customs_file (tenant_id, shipment_id, from_place, to_place) values (s.tenant_id, s.id, case when s.flow = 'FIN' then 'OVERSEAS' else v_own end, case when s.flow = 'FIN' then v_own else 'OVERSEAS' end)
    on conflict (shipment_id, part_no) do nothing returning id into v_id;
  if v_id is not null then insert into cst.customs_file_event (file_id, tenant_id, kind) values (v_id, s.tenant_id, 'OPENED'); end if;
  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION ops.fn_pass_on(p_shipment uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare n record; s public.shipments;
begin
  if exists (select 1 from ops.shipment_handover h where h.shipment_id = p_shipment) then return; end if;
  select * into n from ops.fn_next_step(p_shipment);
  if n.state is distinct from 'OPEN' then return; end if;
  select * into s from public.shipments x where x.id = p_shipment;
  insert into ops.shipment_handover (shipment_id, tenant_id, goes_to) values (s.id, s.tenant_id, n.kind) on conflict do nothing;
  if not found then return; end if;
  if n.kind = 'CUSTOMS' then
    if not public.fn_org_module_on(s.tenant_id, 'CST') then return; end if;
    perform cst.fn_tell(s.tenant_id, ops.fn_team(s.tenant_id, 'Compliance', array['CUSTOMS_MANAGER', 'CUSTOMS_SPECIALIST']), 'A shipment goes to customs', s.reference, '/customs');
  else
    perform cst.fn_tell(s.tenant_id, ops.fn_team(s.tenant_id, 'Warehouse', array['WAREHOUSE_MANAGER']), case n.kind when 'LOAD' then 'A shipment has to be loaded' else 'A shipment has to be unloaded' end, s.reference, '/warehouse');
  end if;
end $function$;

CREATE OR REPLACE FUNCTION cst.trg_require_cst()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  -- so that nobody can switch Customs off at the same moment
  perform pg_advisory_xact_lock_shared(hashtextextended('modules:' || new.tenant_id, 0));
  if not public.fn_module_on(new.tenant_id, 'CST') and not public.is_platform_admin() and not (tg_table_name = 'acid' and coalesce(current_setting('ops.acid_of_booking', true), '') = new.shipment_id::text) then
    raise exception 'Customs is switched off for this organization. The Logistics Manager can switch it on in Settings.';
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.fn_shipment_next(p_shipment uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.shipments; n record; v jsonb; v_mine boolean;
begin
  select * into s from public.shipments x where x.id = p_shipment;
  v_mine := public.is_platform_admin() or s.tenant_id = public.current_tenant_id();
  if s.id is null or s.is_request or not (v_mine or s.tenant_id = any (coalesce(public.fn_director_companies(), '{}'))) or public.fn_shipment_module_off(p_shipment) or not public.fn_has_work() then return null; end if;
  select * into n from ops.fn_next_step(s.id);
  if n.kind is null then return null; end if;
  v := jsonb_build_object('kind', n.kind, 'state', n.state, 'module', (select m.code from public.modules m where m.id = s.module_id));
  if n.kind = 'CUSTOMS' then
    if not public.fn_org_module_on(s.tenant_id, 'CST') then
      v := v || jsonb_build_object('release', jsonb_build_object('may', v_mine and public.fn_can_plan_shipments() and n.state in ('OPEN', 'DONE') and s.status <> 'CANCELLED' and not ops.fn_file_closed(s.id), 'folder', public.current_tenant_id(),
        'at', (select x.actual_at from ops.milestone x where x.shipment_id = s.id and x.event_code = 'RELEASED')) || coalesce((select jsonb_build_object('reference', r.reference, 'path', r.paper_path, 'paper', r.paper_name, 'note', r.note, 'by', (select u.full_name from public.users u where u.id = r.entered_by)) from ops.release_record r where r.shipment_id = s.id), '{}'));
    end if;
    return v || jsonb_build_object('on', public.fn_org_module_on(s.tenant_id, 'CST') and not public.fn_my_module_off('CST'),
      'declarations', case when public.fn_my_module_off('CST') then '[]' else coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'no', d.declaration_no, 'status', d.status, 'lodged', d.lodged_at, 'released', d.released_at) order by d.created_at, d.id)
        from cst.declaration d where d.shipment_id = s.id and d.status <> 'CANCELLED'), '[]') end);
  end if;
  return v || (select jsonb_build_object('may', v_mine and public.fn_can_work_warehouse() and not ops.fn_file_closed(s.id) and (n.state = 'OPEN' or n.state = 'DONE' and s.status not in ('COMPLETED', 'CANCELLED') and not (n.kind = 'LOAD' and ops.fn_shipment_left(s.id))),
      'place', (select r ->> 'place' from jsonb_array_elements(ops.fn_booking_route(s.id)) r where r ->> 'point' = case n.kind when 'LOAD' then 'OFC' else 'DFC' end),
      'expected', case n.kind when 'LOAD' then d ->> 'loading' else d ->> 'eta' end, 'vessel', d ->> 'vessel', 'equipment', public.fn_equipment_said(s.id),
      'at', w.done_at, 'by', (select u.full_name from public.users u where u.id = w.done_by), 'paper', w.paper_no, 'note', w.note, 'reopened', case when w.done_at is null then w.reopened_why end,
      'lines', coalesce((select jsonb_agg(jsonb_build_object('id', f.shipment_line_id, 'order', f.order_no, 'line', f.line_no, 'code', f.item_code, 'name', f.description, 'uom', f.uom, 'qty', f.quantity, 'done', k.quantity, 'damaged', k.damaged,
          'held', case when n.kind = 'LOAD' and w.done_at is null and f.why is not null and f.gone < f.quantity then ops.fn_why_said(f.order_no, f.line_no, f.why, f.more) end) order by f.order_no, f.line_no, f.shipment_line_id)
        from ops.fn_lines_free((select array_agg(x.id) from ops.shipment_line x where x.shipment_id = s.id)) f left join ops.warehouse_line k on k.shipment_line_id = f.shipment_line_id), '[]'))
    from (select ops.fn_booking_details(s.id) as d) q left join ops.warehouse_work w on w.shipment_id = s.id);
end $function$;


-- registration: the operating regime, and whoever asks for Customs gets the four kinds of shipment with it

CREATE OR REPLACE FUNCTION public.fn_signup_save(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_mail text; s organization_signups; v_phone text; v_extra jsonb; o jsonb; f text;
  t text[] := array['full_name','phone','job_title','organization_name','organization_name_local','tax_id','city','address','website','zone_name','zone_licence_no'];
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if exists (select 1 from users where id = auth.uid()) then raise exception 'You already belong to an organization'; end if;
  select email into v_mail from auth.users where id = auth.uid() and email_confirmed_at is not null and not coalesce(is_anonymous, false);
  if v_mail is null then raise exception 'Confirm your e-mail first'; end if;
  if jsonb_typeof(p) is distinct from 'object' then raise exception 'Nothing to save'; end if;
  if p ? 'extra_orgs' and (jsonb_typeof(p->'extra_orgs') is distinct from 'array' or jsonb_array_length(p->'extra_orgs') > 19) then
    raise exception 'You can register up to 20 organizations at once'; end if;
  for o in select p union all select x from jsonb_array_elements(coalesce(p->'extra_orgs', '[]'::jsonb)) x loop
    foreach f in array t loop
      if length(coalesce(o->>f, '')) > 300 then raise exception 'One of the fields is too long'; end if;
    end loop;
    if coalesce(o->>'country_code', '') <> '' and not exists (select 1 from countries where code = o->>'country_code') then
      raise exception 'Choose a country from the list'; end if;
    if coalesce(o->>'operating_regime', '') <> '' and not exists (select 1 from core.operating_regime r where r.code = upper(btrim(o->>'operating_regime')) and r.is_active) then
      raise exception 'Choose an operating regime from the list'; end if;
  end loop;
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'organization_name', nullif(btrim(x->>'organization_name'), ''), 'organization_name_local', nullif(btrim(x->>'organization_name_local'), ''),
      'country_code', nullif(x->>'country_code', ''), 'tax_id', nullif(btrim(x->>'tax_id'), ''), 'city', nullif(btrim(x->>'city'), ''),
      'address', nullif(btrim(x->>'address'), ''), 'website', nullif(btrim(x->>'website'), ''),
      'operating_regime', nullif(upper(btrim(x->>'operating_regime')), ''), 'zone_name', nullif(btrim(x->>'zone_name'), ''), 'zone_licence_no', nullif(btrim(x->>'zone_licence_no'), ''))) order by n), '[]'::jsonb)
    into v_extra from jsonb_array_elements(coalesce(p->'extra_orgs', '[]'::jsonb)) with ordinality e(x, n);
  v_phone := nullif(btrim(p->>'phone'), '');
  if v_phone is not null and coalesce(p->>'phone_country', '') <> '' then
    v_phone := public.fn_phone_full(p->>'phone_country', v_phone);
    if v_phone is null then raise exception 'This phone number does not fit the chosen country'; end if;
  end if;
  insert into organization_signups (user_id, email) values (auth.uid(), v_mail) on conflict (user_id) do nothing;
  select * into s from organization_signups where user_id = auth.uid() for update;
  if s.status not in ('DRAFT','INFO') then raise exception 'Your registration was already sent'; end if;
  update organization_signups set
    email = v_mail,
    full_name = case when p ? 'full_name' then btrim(coalesce(p->>'full_name', '')) else full_name end,
    phone = case when p ? 'phone' then v_phone else phone end,
    phone_country = case when p ? 'phone' then nullif(p->>'phone_country', '') else phone_country end,
    requested_role = case when p->>'requested_role' in ('LM','LD') then p->>'requested_role' else requested_role end,
    extra_orgs = case when p->>'requested_role' = 'LM' then '[]'::jsonb when p ? 'extra_orgs' then v_extra else extra_orgs end,
    job_title = case when p ? 'job_title' then nullif(btrim(p->>'job_title'), '') else job_title end,
    language = case when exists (select 1 from languages where code = p->>'language') then p->>'language' else language end,
    organization_name = case when p ? 'organization_name' then nullif(btrim(p->>'organization_name'), '') else organization_name end,
    organization_name_local = case when p ? 'organization_name_local' then nullif(btrim(p->>'organization_name_local'), '') else organization_name_local end,
    country_code = case when p ? 'country_code' then nullif(p->>'country_code', '') else country_code end,
    tax_id = case when p ? 'tax_id' then nullif(btrim(p->>'tax_id'), '') else tax_id end,
    city = case when p ? 'city' then nullif(btrim(p->>'city'), '') else city end,
    address = case when p ? 'address' then nullif(btrim(p->>'address'), '') else address end,
    website = case when p ? 'website' then nullif(btrim(p->>'website'), '') else website end,
    operating_regime = case when p ? 'operating_regime' then nullif(upper(btrim(p->>'operating_regime')), '') else operating_regime end,
    zone_name = case when p ? 'zone_name' then nullif(btrim(p->>'zone_name'), '') else zone_name end,
    zone_licence_no = case when p ? 'zone_licence_no' then nullif(btrim(p->>'zone_licence_no'), '') else zone_licence_no end,
    modules = case when jsonb_typeof(p->'modules') = 'array'
      then array(select distinct x from jsonb_array_elements_text(p->'modules') x
                 where x in ('FIN','FOU','LIN','LOU','WMS','CST','LCM','EDF','QIZ','COO','DRW','TAD','FZN','EZN','TMP','FNL','IDA','ICA')) else modules end
  where id = s.id;
  return public.fn_signup_me();
end $function$;

CREATE OR REPLACE FUNCTION public.fn_signup_submit()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare s organization_signups; v_match uuid; v_hold text; o record;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  select * into s from organization_signups where user_id = auth.uid() for update;
  if s.id is null then raise exception 'Fill in your organization first'; end if;
  if s.status not in ('DRAFT','INFO') then return public.fn_signup_me(); end if;
  if length(s.full_name) < 3 then raise exception 'Enter your full name'; end if;
  if s.phone is null then raise exception 'Enter your phone number'; end if;
  for o in select s.organization_name nm, s.country_code cc, s.tax_id tx, s.operating_regime rg, s.zone_name zn
           union all select x->>'organization_name', x->>'country_code', x->>'tax_id', x->>'operating_regime', x->>'zone_name' from jsonb_array_elements(s.extra_orgs) x loop
    if length(coalesce(o.nm, '')) < 2 then raise exception 'Enter the organization name'; end if;
    if o.cc is null then raise exception 'Choose the country'; end if;
    if o.cc = 'EG' and o.rg is null then raise exception 'Choose the operating regime'; end if;
    if o.zn is null and exists (select 1 from core.operating_regime r where r.code = o.rg and r.customs_side <> 'MAINLAND') then raise exception 'Enter the name of the zone'; end if;
    if public.fn_signup_tax_problem(o.cc, o.tx) = 'MISSING' then raise exception 'Enter the organization Tax ID'; end if;
  end loop;
  if exists (select 1 from (select s.organization_name nm, s.country_code cc, s.tax_id tx
                            union all select x->>'organization_name', x->>'country_code', x->>'tax_id' from jsonb_array_elements(s.extra_orgs) x) a
              group by a.cc, coalesce(public.md_norm_tax(a.tx), lower(a.nm)) having count(*) > 1) then
    raise exception 'The same organization is listed twice'; end if;
  perform pg_advisory_xact_lock(hashtextextended('company_signup', 7));
  select company, why into v_match, v_hold from public.fn_signup_match(s.country_code, s.tax_id, s.organization_name, s.organization_name_local);
  if v_hold is null and (select count(*) from organization_signups where submitted_at > now() - interval '1 day' and status in ('ACTIVE','DONE')) >= 30 then
    v_hold := 'LIMIT'; end if;
  update organization_signups set submitted_at = now(), terms_at = now(), reason = null, match_organization = v_match, hold_reason = v_hold,
    status = case when v_hold is null then status else 'HELD' end where id = s.id;
  if v_hold is null then perform public.fn_signup_activate(s.id, null); end if;
  return public.fn_signup_me();
end $function$;

CREATE OR REPLACE FUNCTION public.fn_signup_me()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare s organization_signups; u users; a record;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  select * into u from users where id = auth.uid();
  select * into s from organization_signups where user_id = auth.uid();
  select email, raw_user_meta_data->>'full_name' fn, raw_user_meta_data->>'name' nm into a from auth.users where id = auth.uid();
  return jsonb_build_object(
    'state', case when u.id is not null then 'member' when s.id is null then 'new' else lower(s.status) end,
    'awaiting_role', coalesce(u.portal_role = 'stakeholder_user' and s.status = 'ACTIVE', false),
    'email', a.email,
    'full_name', coalesce(nullif(s.full_name, ''), a.fn, a.nm, ''),
    'phone', s.phone, 'phone_country', s.phone_country, 'requested_role', s.requested_role, 'extra_orgs', coalesce(s.extra_orgs, '[]'::jsonb),
    'job_title', s.job_title, 'language', s.language,
    'organization_name', s.organization_name, 'organization_name_local', s.organization_name_local, 'country_code', s.country_code,
    'tax_id', s.tax_id, 'city', s.city, 'address', s.address, 'website', s.website,
    'operating_regime', s.operating_regime, 'zone_name', s.zone_name, 'zone_licence_no', s.zone_licence_no,
    'modules', coalesce(to_jsonb(s.modules), '[]'::jsonb),
    -- one entry per organization, the first one first: null, FORMAT (a warning) or MISSING
    'tax_problems', (select jsonb_agg(public.fn_signup_tax_problem(o.cc, o.tx) order by o.n)
       from (select 0 n, s.country_code cc, s.tax_id tx
             union all select n, x->>'country_code', x->>'tax_id' from jsonb_array_elements(coalesce(s.extra_orgs, '[]'::jsonb)) with ordinality e(x, n)) o),
    'reason', case when s.status in ('INFO','REJECTED') then s.reason end);
end $function$;

CREATE OR REPLACE FUNCTION public.fn_signup_list()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.is_super_admin() then raise exception 'Only the Portal Super Admin can see new registrations'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', s.id, 'status', s.status, 'hold_reason', s.hold_reason, 'full_name', s.full_name, 'email', s.email, 'phone', s.phone,
      'job_title', s.job_title, 'language', s.language, 'organization_name', s.organization_name, 'organization_name_local', s.organization_name_local,
      'country_code', s.country_code, 'tax_id', s.tax_id, 'city', s.city, 'address', s.address, 'website', s.website, 'modules', s.modules,
      'operating_regime', s.operating_regime, 'zone_name', s.zone_name, 'zone_licence_no', s.zone_licence_no,
      'organization_id', s.organization_id, 'joined_existing', s.joined_existing, 'submitted_at', s.submitted_at,
      'requested_role', s.requested_role, 'tax_fits', public.fn_signup_tax_problem(s.country_code, s.tax_id) is null,
      'extra_orgs', (select coalesce(jsonb_agg(x || jsonb_build_object('tax_fits', public.fn_signup_tax_problem(x->>'country_code', x->>'tax_id') is null,
          'exists', (select legal_name_en from core.organizations where organization_id = (public.fn_signup_match(x->>'country_code', x->>'tax_id',
             x->>'organization_name', x->>'organization_name_local')).company)) order by n), '[]'::jsonb) from jsonb_array_elements(s.extra_orgs) with ordinality e(x, n)),
      'match', case when m.organization_id is not null then jsonb_build_object('name', m.legal_name_en, 'account', core.portal_account(m.organization_id)) end,
      'manager', (select u.full_name from users u where u.tenant_id = s.organization_id and u.portal_role = 'logistics_manager' and u.is_active limit 1))
      order by s.submitted_at)
    from organization_signups s left join core.organizations m on m.organization_id = s.match_organization
    where s.status in ('HELD','ACTIVE') and s.user_id is not null), '[]'::jsonb);
end $function$;

CREATE OR REPLACE FUNCTION public.fn_signup_activate(p_id uuid, p_existing uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare s organization_signups; v_co uuid := p_existing; v_dep uuid;
begin
  select * into s from organization_signups where id = p_id for update;
  if s.user_id is null then raise exception 'This person no longer has a sign-in'; end if;
  if exists (select 1 from users where id = s.user_id) then raise exception 'This person already belongs to an organization'; end if;
  if v_co is null then
    v_co := core.org_create(s.organization_name, s.tax_id, s.country_code, s.organization_name_local, null, s.email::text, s.phone, false);
    insert into core.org_role (org_uid, role, source) select org_uid, 'PCL', 'fn_signup_activate' from core.organizations where organization_id = v_co
    on conflict (org_uid, role) do update set active = true;
    update core.organizations set operating_regime = s.operating_regime, zone_name = s.zone_name, zone_licence_no = s.zone_licence_no where organization_id = v_co;
    perform public.fn_seed_company_org(v_co);
  end if;
  select id into v_dep from departments where organization_id = v_co and lower(name) = 'logistics' and is_active limit 1;
  insert into users (id, tenant_id, role, full_name, email, phone, portal_role, department_id, language, must_change_password)
  values (s.user_id, v_co, 'OPERATOR', s.full_name, s.email, s.phone, 'stakeholder_user', v_dep, s.language, false);
  update organization_signups set status = 'ACTIVE', organization_id = v_co, joined_existing = p_existing is not null, hold_reason = null where id = p_id;
  return v_co;
end $function$;

CREATE OR REPLACE FUNCTION public.fn_signup_extra_create(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
-- Creates the further organizations of a new Logistics Director and gives the person access to them. One that already exists is never
-- linked: its name comes back, and the Portal Super Admin decides.
declare s organization_signups; x jsonb; v_co uuid; v_skip jsonb := '[]'::jsonb;
begin
  select * into s from organization_signups where id = p_id;
  perform pg_advisory_xact_lock(hashtextextended('company_signup', 7));
  for x in select e from jsonb_array_elements(s.extra_orgs) e loop
    if (public.fn_signup_match(x->>'country_code', x->>'tax_id', x->>'organization_name', x->>'organization_name_local')).company is not null then
      v_skip := v_skip || jsonb_build_array(x->>'organization_name'); continue; end if;
    v_co := core.org_create(x->>'organization_name', x->>'tax_id', x->>'country_code', x->>'organization_name_local', null, s.email::text, s.phone, false);
    insert into core.org_role (org_uid, role, source) select org_uid, 'PCL', 'fn_signup_extra_create' from core.organizations where organization_id = v_co
    on conflict (org_uid, role) do update set active = true;
    update core.organizations set operating_regime = x->>'operating_regime', zone_name = x->>'zone_name', zone_licence_no = x->>'zone_licence_no' where organization_id = v_co;
    perform public.fn_seed_company_org(v_co);
    insert into organization_module_settings (organization_id, module_code, enabled, updated_by)
    select v_co, m.code, m.is_on, auth.uid() from fn_signup_module_rows(s.modules) m on conflict (organization_id, module_code) do nothing;
    insert into director_organizations (user_id, tenant_id, granted_by, is_lm) values (s.user_id, v_co, auth.uid(), false)
    on conflict (user_id, tenant_id) do nothing;
  end loop;
  return v_skip;
end $function$;

create function public.fn_signup_module_rows(p_chosen text[]) returns table (code public.module_code, is_on boolean)
language sql stable set search_path to '' as $$
  with c as (select x::public.module_code as code from unnest(p_chosen) x union select n.needs_code from public.module_needs n where n.module_code::text = any (p_chosen)),
    -- whoever chose no kind of shipment starts with all four
    f as (select x::public.module_code as code, x::public.module_code in (select c.code from c) or not exists (select 1 from c where c.code::text in ('FIN', 'FOU', 'LIN', 'LOU')) as is_on from unnest(array['FIN', 'FOU', 'LIN', 'LOU']) x)
  select f.code, f.is_on from f union all select c.code, true from c where c.code not in (select f.code from f)
$$;
create or replace function public.trg_signup_modules() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  -- an organization that was there before keeps the kinds of shipment it has
  insert into public.organization_module_settings (organization_id, module_code, enabled, updated_by)
    select new.organization_id, m.code, m.is_on, auth.uid() from public.fn_signup_module_rows(new.modules) m where m.is_on or not new.joined_existing
    on conflict (organization_id, module_code) do nothing;
  return null;
end $$;
drop function public.fn_signup_modules(text[]);

-- 8. Rights ----------------------------------------------------------------------------------------------------------------------------
revoke all on function public.fn_operating_regimes(text), public.fn_module_save(text, boolean, uuid, boolean), public.fn_operating_regime_save(uuid, text, text, text), public.fn_shipment_release_save(uuid, jsonb),
  public.fn_signup_module_rows(text[]), ops.fn_module_open_work(uuid, text), ops.fn_flow_offered(uuid, boolean, text), ops.trg_shipment_module_on() from public, anon, authenticated;
grant execute on function public.fn_operating_regimes(text), public.fn_module_save(text, boolean, uuid, boolean), public.fn_operating_regime_save(uuid, text, text, text), public.fn_shipment_release_save(uuid, jsonb) to authenticated, service_role;

-- 9. The organizations that are there: all four kinds of shipment stay on, and the regime follows from the zone licence or the sites
insert into public.organization_module_settings (organization_id, module_code, enabled)
  select o.organization_id, f::public.module_code, true from core.organizations o join core.org_role r on r.org_uid = o.org_uid and r.role = 'PCL' and r.active cross join unnest(array['FIN', 'FOU', 'LIN', 'LOU']) f
  on conflict (organization_id, module_code) do nothing;
update core.organizations o set operating_regime = x.regime, zone_name = x.zone, zone_licence_no = x.licence
from (select o.organization_id, coalesce(l.regime, case when o.org_type = 'MFG' and s.mainland then 'GEN' end) as regime, l.zone_name as zone, l.licence_no as licence
    from core.organizations o join core.org_role r on r.org_uid = o.org_uid and r.role = 'PCL' and r.active
      left join lateral (select case when z.regime = 'ECONOMIC_ZONE' then 'SPZN' when z.zone_kind = 'PRIVATE' then 'PRFZ' else 'PUFZ' end as regime, z.zone_name, z.licence_no
        from cst.zone_licence z where z.tenant_id = o.organization_id and (z.valid_to is null or z.valid_to >= current_date) order by z.valid_from desc limit 1) l on true
      left join lateral (select bool_and(s.customs_regime = 'DOMESTIC') as mainland from goods_services.site s where s.organization_uid = o.org_uid) s on true) x
where x.organization_id = o.organization_id and o.country_code = 'EG' and x.regime is not null and o.operating_regime is null;

select public.fn_app_change_note('Settings', 'The Logistics Manager switches the logistics modules FIN, FOU, LIN and LOU of the organization on and off on ALL SETTINGS, card LOGISTICS MODULES. At least one stays on, and a module with open requests or shipments stays on until they are finished. Customs and every compliance module need all four.');
select public.fn_app_change_note('Registration', 'A company in Egypt chooses its operating regime when it registers: mainland, investment, technology, free or economic zone. It is shown and changed on ALL SETTINGS, card LOGISTICS MODULES, and the compliance modules say how well they fit.');
select public.fn_app_change_note('Shipments', 'In an organization without the Customs module, STEP 5 of a FIN or FOU asks the Logistics team for the day of release, the reference of the customs broker and its paper. No customs file is opened and the customs team gets no notice.');
