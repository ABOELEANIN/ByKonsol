-- Load types in the whole app: how much of a container or truck a shipment fills, and for how many shippers and consignees.
--   LCL = part of an FCL and LTL = part of an FTL: several shippers and several consignees, import and export.
--   CNS is an FCL and GRP is an FTL: import several shippers and one consignee, export one shipper and several consignees.
-- Transport modes (md.mot): the code GRP, five columns with the rule, and names that no longer call LCL or LTL a consolidation.
-- Shipments: ops.leg.load_type on the first leg, shown and changed on the shipment, on My MAP and on the transport paper.
set local lock_timeout = '3s';

-- 1. Master Data: the rule in columns, after SCOPE
create temp table new_col (i serial, n text, c text) on commit drop;
insert into new_col (n, c) values
  ('PART_OF', 'The full unit this load type is a part of, or is: LCL and CNS belong to FCL, LTL and GRP to FTL (md.mot.mot_code).'),
  ('IMPORT_SHIPPERS', 'Shippers in one container or truck on import: Single or Multi.'),
  ('IMPORT_CONSIGNEES', 'Consignees in one container or truck on import: Single or Multi.'),
  ('EXPORT_SHIPPERS', 'Shippers in one container or truck on export: Single or Multi.'),
  ('EXPORT_CONSIGNEES', 'Consignees in one container or truck on export: Single or Multi.');
do $do$
declare r record; v text := pg_get_viewdef('public.mdx_rows'::regclass); v_old constant text := '''SCOPE'', mot.scope'; v_add text := '';
begin
  for r in select * from new_col order by i loop
    execute format('alter table md.mot add column if not exists %I text', lower(r.n));
    execute format('comment on column md.mot.%I is %L', lower(r.n), r.c);
    v_add := v_add || format(', %L, mot.%I', r.n, lower(r.n));
  end loop;
  -- A database built from the files has no rows in public.mdx_tables, so there the view gets the same columns here.
  if exists (select 1 from public.mdx_tables where code = 'MOT') then return; end if;
  if position(v_old in v) = 0 then raise exception 'public.mdx_rows: % was not found', v_old; end if;
  execute 'create or replace view public.mdx_rows as ' || replace(v, v_old, v_old || v_add);
end $do$;
alter table md.mot add constraint mot_parties_check check (import_shippers in ('Single', 'Multi') and import_consignees in ('Single', 'Multi')
  and export_shippers in ('Single', 'Multi') and export_consignees in ('Single', 'Multi'));
-- The trigger on public.mdx_tables builds the view public.mdx_rows again.
update public.mdx_tables t
   set cols = (select jsonb_agg(x.c order by x.o, x.i) from (
                 select e.c, e.o, 0 i from jsonb_array_elements(t.cols) with ordinality e(c, o)
                 union all
                 select jsonb_build_object('n', n.n, 't', 'text'), e.o, n.i
                   from new_col n join jsonb_array_elements(t.cols) with ordinality e(c, o) on e.c ->> 'n' = 'SCOPE') x),
       updated_at = now()
 where t.code = 'MOT' and not t.cols @> '[{"n": "PART_OF"}]';

-- 2. GRP is a full truck, so it has the figures and the equipment of FTL.
do $do$
declare g md.mot; r md.mot;
begin
  for r in select * from md.mot where mot_code = 'FTL' or parent_mot = 'FTL' order by parent_mot nulls first, row_key loop
    g := r;
    g.row_key := regexp_replace(r.row_key, '^FTL', 'GRP');
    g.mot_code := regexp_replace(r.mot_code, '^FTL', 'GRP');
    if r.parent_mot is null then g.mot_name := 'Consolidation in a Full Truck (international)'; else g.parent_mot := 'GRP'; end if;
    g.updated_at := now();
    if not exists (select 1 from md.mot m where m.tenant_id = g.tenant_id and m.row_key = g.row_key) then insert into md.mot select g.*; end if;
  end loop;
end $do$;
update md.mot set applies_to_mot = regexp_replace(applies_to_mot, '(^|,)( *)FTL', '\1\2FTL,GRP')
 where applies_to_mot ~ '(^|,) *FTL' and applies_to_mot !~ 'GRP';

-- 3. Names in 12 languages: a consolidation is only CNS and GRP
create temp table new_name (code text, en text, ar text, tr text, fr text, es text, zh text, de text, hi text, pt text, ja text, ru text, ko text) on commit drop;
insert into new_name values
  ('CNS', 'Consolidation in a Full Container (per TEU)', 'التجميع في حاوية كاملة (لكل TEU)', 'Tam konteynerde konsolidasyon (TEU başına)', 'Consolidation en conteneur complet (par EVP)', 'Consolidación en contenedor completo (por TEU)', '整箱集运（每TEU）', 'Konsolidierung im vollen Container (je TEU)', 'पूर्ण कंटेनर में समेकन (प्रति TEU)', 'Consolidação em contêiner completo (por TEU)', 'コンテナ単位の集約（TEUあたり）', 'Консолидация в полном контейнере (за TEU)', '만재 컨테이너 통합 적재 (TEU당)'),
  ('GRP', 'Consolidation in a Full Truck (international)', 'التجميع في شاحنة كاملة (دولي)', 'Tam kamyonda konsolidasyon (uluslararası)', 'Consolidation en camion complet (international)', 'Consolidación en camión completo (internacional)', '整车集运（国际）', 'Konsolidierung im vollen Lkw (international)', 'पूर्ण ट्रक में समेकन (अंतर्राष्ट्रीय)', 'Consolidação em caminhão completo (internacional)', 'トラック単位の集約（国際）', 'Консолидация в полном грузовике (международная)', '만재 트럭 통합 적재 (국제)'),
  ('LTL', 'Less than Truck Load (international)', 'شحنة أقل من حمولة الشاحنة (دولية)', 'Kamyon yükünden az (uluslararası)', 'Chargement partiel de camion (international)', 'Carga parcial de camión (internacional)', '零担货物（国际）', 'Teil einer Lkw-Ladung (international)', 'ट्रक लोड से कम (अंतर्राष्ट्रीय)', 'Carga parcial de caminhão (internacional)', 'トラック小口貨物（国際）', 'Часть загрузки грузовика (международная)', '트럭 일부 적재 (국제)'),
  ('LCL', 'Less than Container Load', 'شحنة أقل من حمولة الحاوية', 'Konteyner yükünden az', 'Chargement partiel de conteneur', 'Carga parcial de contenedor', '非整箱货物', 'Teil einer Containerladung', 'कंटेनर लोड से कम', 'Carga parcial de contêiner', 'コンテナ小口貨物', 'Часть загрузки контейнера', '컨테이너 일부 적재'),
  ('RLW', 'Rail Less than Wagon', 'شحنة أقل من حمولة عربة السكك الحديدية', 'Demiryolu: vagon yükünden az', 'Chargement partiel de wagon (rail)', 'Carga parcial de vagón (ferrocarril)', '铁路零担货物', 'Teil einer Wagenladung (Bahn)', 'रेल वैगन लोड से कम', 'Carga parcial de vagão (ferrovia)', '鉄道貨車小口貨物', 'Часть загрузки вагона (ж/д)', '철도 화차 일부 적재');
insert into public.name_translations (en, kind, source, ar, tr, fr, es, zh_cn, de, hi, pt, ja, ru, ko)
select en, 'name', 'master data', ar, tr, fr, es, zh, de, hi, pt, ja, ru, ko from new_name n
 where not exists (select 1 from public.name_translations t where lower(t.en) = lower(n.en));
update md.mot m
   set mot_name = n.en, mot_name_ar = n.ar, mot_name_tr = n.tr, mot_name_fr = n.fr, mot_name_es = n.es, mot_name_zh = n.zh, mot_name_de = n.de,
       mot_name_hi = n.hi, mot_name_pt = n.pt, mot_name_ja = n.ja, mot_name_ru = n.ru, mot_name_ko = n.ko, updated_at = now()
  from new_name n where m.mot_code = n.code and m.parent_mot is null;

with v(code, part_of, ish, ico, esh, eco) as (values
  ('FCL', null, 'Single', 'Single', 'Single', 'Single'), ('LCL', 'FCL', 'Multi', 'Multi', 'Multi', 'Multi'), ('CNS', 'FCL', 'Multi', 'Single', 'Single', 'Multi'),
  ('FTL', null, 'Single', 'Single', 'Single', 'Single'), ('LTL', 'FTL', 'Multi', 'Multi', 'Multi', 'Multi'), ('GRP', 'FTL', 'Multi', 'Single', 'Single', 'Multi'))
update md.mot m set part_of = v.part_of, import_shippers = v.ish, import_consignees = v.ico, export_shippers = v.esh, export_consignees = v.eco, updated_at = now()
  from v where m.mot_code = v.code and m.parent_mot is null;
update md.flw set allowed_mot = 'FCL,LCL,CNS,FTL,LTL,GRP,AFR,FEX', updated_at = now()
 where flw_code in ('FIN', 'FOU') and allowed_mot in ('FCL,CNS,LCL,AFR,FEX', 'FCL,LCL,FTL,AFR,FEX');

-- 4. Shipments: the load type stands on the first leg and fits how it travels
alter table ops.leg add column if not exists load_type text;
comment on column ops.leg.load_type is 'How much of the container or truck the shipment fills: FCL, LCL or CNS by sea, FTL, LTL or GRP by land, empty by air. The rule per type stands in md.mot.';
alter table ops.leg add constraint leg_load_type_check check (load_type is null
  or (load_type in ('FCL', 'LCL', 'CNS') and coalesce(mode, '') = 'SEA') or (load_type in ('FTL', 'LTL', 'GRP') and coalesce(mode, '') = 'LAND'));

create or replace function ops.trg_leg_load() returns trigger
language plpgsql set search_path to ''
as $function$
begin
  -- a form of a step asks for the mode and may answer with a load type
  if upper(new.mode) in ('FCL', 'LCL', 'CNS', 'FTL', 'LTL', 'GRP') then new.load_type := upper(new.mode); new.mode := null; end if;
  -- another way to travel: the load type that was not chosen again belongs to the old one
  if tg_op = 'UPDATE' and new.mode is distinct from old.mode and new.mode is not null and new.load_type is not distinct from old.load_type then new.load_type := null; end if;
  if new.load_type is not null and new.mode is null then
    new.mode := case when new.load_type in ('FCL', 'LCL', 'CNS') then 'SEA' else 'LAND' end;
  end if;
  return new;
end $function$;
comment on function ops.trg_leg_load() is 'Keeps the load type of a leg (ops.leg.load_type) in step with how it travels (ops.leg.mode).';
revoke all on function ops.trg_leg_load() from public, anon, authenticated;
create or replace trigger trg_10_leg_load before insert or update of mode, load_type on ops.leg for each row execute function ops.trg_leg_load();

alter table public.map_shipments add column if not exists load_type text;
comment on column public.map_shipments.load_type is 'Load type of the shipment, as in ops.leg.load_type.';

insert into ops.field_dictionary (std_field, target, detail, description) values ('load_type', 'leg', 'load_type', 'Load type') on conflict do nothing;
insert into ops.field_alias (alias, std_field) values ('load_type', 'load_type') on conflict do nothing;

-- 5. The functions that read and save it. Each change is made in the function as it is now; a text that is not found stops the migration.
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

select pg_temp.change('public.fn_shipment_journey(uuid)', '''mode'', l.mode,', '''mode'', l.mode, ''load'', l.load_type,');
select pg_temp.change('public.fn_shipment_papers(uuid)', '''mode'', l.mode,', '''mode'', l.mode, ''load'', l.load_type,');
select pg_temp.change('public.fn_my_map(uuid, boolean)', '''mode'', sh.mode, ''status''', '''mode'', sh.mode, ''load'', sh.load_type, ''status''');
select pg_temp.change('ops.fn_map_shipments(uuid[])',
  'l.mode as leg_mode,', 'l.mode as leg_mode, l.load_type,',
  'b.created_at, b.updated_at, null::jsonb', 'b.created_at, b.updated_at, null::jsonb, b.load_type');
select pg_temp.change('public.fn_shipment_journey_save(uuid, jsonb)',
  $a$  v_ship text :=$a$, $b$  v_load text := nullif(upper(trim(p_data ->> 'load')), '');
  v_ship text :=$b$,
  $a$raise exception 'Choose sea, air or land'; end if;$a$, $b$raise exception 'Choose sea, air or land'; end if;
  if v_load is not null and v_load <> all (case v_mode when 'SEA' then array['FCL', 'LCL', 'CNS'] when 'LAND' then array['FTL', 'LTL', 'GRP'] else '{}' end) then
    raise exception 'Choose a load type that fits how the shipment travels';
  end if;$b$,
  $a$  if not p_data ? 'via' then$a$, $b$  if not p_data ? 'load' then
    v_load := (select x.load_type from ops.leg x where x.shipment_id = p_shipment and x.seq = 1 and x.mode = v_mode);
  end if;
  if not p_data ? 'via' then$b$,
  '(shipment_id, tenant_id, seq, mode, vessel_or_flight, voyage) values (p_shipment, ten, 1, v_mode, v_ship, v_voy)',
  '(shipment_id, tenant_id, seq, mode, load_type, vessel_or_flight, voyage) values (p_shipment, ten, 1, v_mode, v_load, v_ship, v_voy)',
  'set mode = excluded.mode,', 'set mode = excluded.mode, load_type = excluded.load_type,');
select pg_temp.change('ops.fn_apply_form(uuid, jsonb, text, uuid)',
  $a$('vessel_or_flight','voyage','mode','carrier_name') then$a$, $b$('vessel_or_flight','voyage','mode','carrier_name','load_type') then
      if r.detail = 'load_type' then
        v := upper(v);
        continue when v not in ('FCL', 'LCL', 'CNS', 'FTL', 'LTL', 'GRP');
        -- the load type also tells how it travels
        insert into ops.leg (shipment_id, tenant_id, seq) values (p_shipment, ten, 1) on conflict (shipment_id, seq) do nothing;
        update ops.leg set load_type = v, mode = case when v in ('FCL', 'LCL', 'CNS') then 'SEA' else 'LAND' end where shipment_id = p_shipment and seq = 1;
        n := n + 1;
        continue;
      end if;$b$);
do $do$
begin
  if to_regprocedure('public.fn_flow_rebuild()') is not null then
    perform pg_temp.change('public.fn_flow_rebuild()', '["FCL","LCL","Air","Express","Road","Rail","Bulk"]', '["FCL","LCL","CNS","FTL","LTL","GRP","Air","Express","Road","Rail","Bulk"]');
  end if;
end $do$;

-- 6. The three demo organizations: load types by size. A container shared with another shipment is a consolidation and is set with its own data.
update ops.leg l
   set load_type = case l.mode
     when 'SEA' then case when g.volume_m3 < 15 and (select count(*) from ops.consignment_unit u where u.shipment_id = l.shipment_id) < 2 then 'LCL' else 'FCL' end
     when 'LAND' then case when g.volume_m3 < 15 then 'LTL' else 'FTL' end end
  from ops.shipment_cargo g
 where g.shipment_id = l.shipment_id and l.seq = 1 and l.load_type is null and l.mode in ('SEA', 'LAND')
   and l.tenant_id in (select d.organization_id from core.demo_account d)
   and not exists (select 1 from ops.consignment_unit a join ops.consignment_unit b on b.container_no = a.container_no and b.shipment_id <> a.shipment_id
                    where a.shipment_id = l.shipment_id);

-- 7. The new words in the other 11 languages (translation queue), and the note for the in-app documentation.
select public.fn_ui_queue(array(select n from new_col) || array['Single', 'Multi', 'Load type']) where exists (select 1 from public.mdx_tables where code = 'MOT');
select public.fn_app_change_note('Shipments', 'A shipment has a load type. By sea: FCL is a full container for one shipper and one consignee; LCL is a part of a full container that several shippers and several consignees share; CNS (consolidation) is a full container with several shippers and one consignee on import, or one shipper and several consignees on export. By road the same three are FTL, LTL and GRP (consolidation) for a truck. It is chosen in the JOURNEY card of the shipment, shown on the transport paper, and My MAP can filter and search by it. Master Data, Transport modes, holds the rule per code: part of which full unit, and single or multi shippers and consignees on import and export.')
 where exists (select 1 from public.mdx_tables where code = 'MOT');
