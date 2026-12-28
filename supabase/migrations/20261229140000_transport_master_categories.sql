-- Each mode of transport belongs to a master category (owner, 29 December 2026; docs/adr/0060): OFR for FCL, LCL and CNS, AFR for AFR and FEX, IRF for FTL, LTL and GRP,
-- DRF for DOM and DEX. The categories are a list of Master Data, md.mtc, and md.mot says which mode is in which. AFR is a category and a mode, so the two have lists of their own.
set local lock_timeout = '3s';

create table md.mtc (
  tenant_id uuid not null references core.organizations (organization_id) deferrable initially deferred,
  row_key text not null,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  assigned_tenants uuid[],
  assigned_departments uuid[],
  extra jsonb,
  mtc_code text constraint mtc_mtc_code_key unique,
  mtc_name text, mtc_name_ar text, mtc_name_tr text, mtc_name_fr text, mtc_name_es text, mtc_name_zh text, mtc_name_de text, mtc_name_hi text, mtc_name_pt text, mtc_name_ja text, mtc_name_ru text, mtc_name_ko text,
  active boolean default true,
  primary key (tenant_id, row_key)
);
comment on table md.mtc is 'TRANSPORT MASTER CATEGORY (master-data list MTC)';
comment on column md.mtc.tenant_id is 'Portal client (tenant) that owns the row; row security filters on it.';
comment on column md.mtc.updated_at is 'When the row was last changed (UTC).';
comment on column md.mtc.mtc_code is 'Master category of modes of transport: OFR, AFR, IRF or DRF. md.mot.mtc_code says which modes are in it.';
alter table md.mtc enable row level security;
create policy ref_read on md.mtc for select to authenticated using (tenant_id = 'a1000000-0000-0000-0000-000000000001'::uuid or tenant_id = (select public.current_tenant_id()));
revoke all on md.mtc from public, anon, authenticated, service_role;
grant select on md.mtc to authenticated;
create trigger trg_01_text_unchanged before update of mtc_name on md.mtc for each row execute function public.trg_text_unchanged('mtc_name');
create trigger trg_80_text_typed after insert or delete or update of mtc_name on md.mtc for each row execute function public.trg_text_typed('', 'mtc_name:list:');
create trigger trg_names before insert or update of mtc_name, mtc_name_ar, mtc_name_tr, mtc_name_fr, mtc_name_es, mtc_name_zh, mtc_name_de, mtc_name_hi, mtc_name_pt, mtc_name_ja, mtc_name_ru, mtc_name_ko on md.mtc
  for each row execute function md.trg_names('mtc_name', 'mtc_name', 'true');
create trigger zz_audit after insert or delete or update on md.mtc for each row execute function audit.fn_log('updated_at');

alter table md.mot add column mtc_code text;
alter table md.mot add constraint mot_mtc_code_fkey foreign key (mtc_code) references md.mtc (mtc_code) on update cascade deferrable;
alter table md.mot add constraint mot_mtc_code_check check (mtc_code is null or parent_mot is null);
comment on column md.mot.mtc_code is 'Master category of the mode (md.mtc); empty for equipment and for a mode that no flow uses.';
create index ix_mot_mtc_code on md.mot (mtc_code);

-- the names of the list are kept in 12 languages, as those of the other lists
do $do$
declare d text := pg_get_functiondef('md.name_lists()'::regprocedure); v_old text := $a$('MOT', 'mot_name', 'mot_name', true),$a$;
begin
  if position(v_old in d) = 0 then raise exception 'md.name_lists: % was not found', v_old; end if;
  execute replace(d, v_old, v_old || $a$
  ('MTC', 'mtc_name', 'mtc_name', true),$a$);
end $do$;

-- ---------- the list in Master Data, and its code in the list of modes. The trigger on public.mdx_tables builds the view public.mdx_rows again ----------
insert into public.mdx_tables (id, code, title, grp, kind, scope, source, access, key_cols, position, cols)
  select '5b0c8f7e-3d52-4c1a-9a64-7e2f1c9d6a30', 'MTC', 'TRANSPORT MASTER CATEGORY', m.grp, m.kind, m.scope, m.source, m.access, array['MTC_CODE'], 19,
    (select jsonb_agg(jsonb_build_object('n', n, 't', case n when 'ACTIVE' then 'yesno' else 'text' end) order by i)
      from unnest(array['MTC_CODE', 'MTC_NAME', 'MTC_NAME_AR', 'MTC_NAME_TR', 'MTC_NAME_FR', 'MTC_NAME_ES', 'MTC_NAME_ZH', 'MTC_NAME_DE', 'MTC_NAME_HI', 'MTC_NAME_PT', 'MTC_NAME_JA', 'MTC_NAME_RU', 'MTC_NAME_KO', 'ACTIVE']) with ordinality x (n, i))
  from public.mdx_tables m where m.code = 'MOT';
update public.mdx_tables t set updated_at = now(), cols = (select jsonb_agg(x.c order by x.o, x.i) from (select e.c, e.o, 0 as i from jsonb_array_elements(t.cols) with ordinality e (c, o)
    union all select '{"n": "MTC_CODE", "t": "text", "ref": "MTC"}', e.o, 1 from jsonb_array_elements(t.cols) with ordinality e (c, o) where e.c ->> 'n' = 'PARENT_MOT') x)
  where t.code = 'MOT' and not t.cols @> '[{"n": "MTC_CODE"}]';
select public.fn_ui_queue(array['MTC_CODE', 'MTC_NAME', 'TRANSPORT MASTER CATEGORY']) where exists (select 1 from public.mdx_tables where code = 'MOT');
-- a database built from the files has no rows in public.mdx_tables, so there the view gets the same here
do $do$
declare v text := pg_get_viewdef('public.mdx_rows'::regclass); r record;
begin
  if exists (select 1 from public.mdx_tables where code = 'MOT') or position('md.mot' in v) = 0 then return; end if;
  for r in select * from (values
    ('''MODE'', mot.mode', '''MTC_CODE'', mot.mtc_code, ''MODE'', mot.mode'),
    (E'           FROM md.mot\n', E'           FROM md.mot
        UNION ALL
         SELECT ''5b0c8f7e-3d52-4c1a-9a64-7e2f1c9d6a30''::uuid AS table_id, mtc.tenant_id, mtc.row_key,
            (COALESCE(mtc.extra, ''{}''::jsonb) || jsonb_strip_nulls(jsonb_build_object(''MTC_CODE'', mtc.mtc_code, ''MTC_NAME'', mtc.mtc_name, ''MTC_NAME_AR'', mtc.mtc_name_ar, ''MTC_NAME_TR'', mtc.mtc_name_tr, ''MTC_NAME_FR'', mtc.mtc_name_fr, ''MTC_NAME_ES'', mtc.mtc_name_es, ''MTC_NAME_ZH'', mtc.mtc_name_zh, ''MTC_NAME_DE'', mtc.mtc_name_de, ''MTC_NAME_HI'', mtc.mtc_name_hi, ''MTC_NAME_PT'', mtc.mtc_name_pt, ''MTC_NAME_JA'', mtc.mtc_name_ja, ''MTC_NAME_RU'', mtc.mtc_name_ru, ''MTC_NAME_KO'', mtc.mtc_name_ko, ''ACTIVE'',
              CASE WHEN mtc.active THEN ''Y''::text WHEN (NOT mtc.active) THEN ''N''::text ELSE NULL::text END))) AS data,
            mtc.updated_at, mtc.updated_by, mtc.assigned_tenants, mtc.assigned_departments
           FROM md.mtc
')) x (was, now) loop
    if length(v) - length(replace(v, r.was, '')) <> length(r.was) then raise exception 'public.mdx_rows: % was not found once', r.was; end if;
    v := replace(v, r.was, r.now);
  end loop;
  execute 'create or replace view public.mdx_rows as ' || v;
end $do$;

-- ---------- the four categories, and the modes in them ----------
insert into md.mtc (tenant_id, row_key, mtc_code, mtc_name, mtc_name_ar, mtc_name_tr, mtc_name_fr, mtc_name_es, mtc_name_zh, mtc_name_de, mtc_name_hi, mtc_name_pt, mtc_name_ja, mtc_name_ru, mtc_name_ko)
select o.organization_id, x.code, x.code, x.name, x.ar, x.tr, x.fr, x.es, x.zh, x.de, x.hi, x.pt, x.ja, x.ru, x.ko from (values
  ('OFR', 'Ocean Freight', 'شحن بحري', 'Deniz yolu yük taşımacılığı', 'Fret maritime', 'Flete marítimo', '海运', 'Seefracht', 'समुद्री माल ढुलाई', 'Frete marítimo', '海上貨物輸送', 'Морские грузоперевозки', '해상 화물 운송'),
  ('AFR', 'Air Freight', 'شحن جوي', 'Hava kargo', 'Fret aérien', 'Carga aérea', '空运货物', 'Luftfracht', 'हवाई माल', 'Carga aérea', '航空貨物', 'Авиагрузы', '항공 화물'),
  ('IRF', 'International Road Freight', 'الشحن البري الدولي', 'Uluslararası Karayolu Navlunu', 'Fret routier international', 'Flete internacional por carretera', '国际公路货运', 'Internationaler Straßengüterverkehr', 'अंतर्राष्ट्रीय सड़क माल ढुलाई', 'Frete rodoviário internacional', '国際道路貨物輸送', 'Международные автомобильные грузовые перевозки', '국제 도로 화물 운송'),
  ('DRF', 'Mainland Road Freight', 'شحن بري داخل البر الرئيسي', 'Ana Kara Karayolu Yük Taşımacılığı', 'Fret routier sur le territoire principal', 'Flete por carretera en el territorio principal', '本土公路货运', 'Festland-Straßengüterverkehr', 'मुख्य भूमि सड़क माल ढुलाई', 'Frete rodoviário no território principal', '本土道路貨物輸送', 'Автомобильные перевозки по материковой части', '본토 도로 화물')
) x (code, name, ar, tr, fr, es, zh, de, hi, pt, ja, ru, ko) join core.organizations o on o.organization_id = 'a1000000-0000-0000-0000-000000000001'
  where exists (select 1 from public.mdx_tables where code = 'MOT');
update md.mot m set mtc_code = c.mtc_code, updated_at = now() from (values ('OFR', 'FCL'), ('OFR', 'LCL'), ('OFR', 'CNS'), ('AFR', 'AFR'), ('AFR', 'FEX'), ('IRF', 'FTL'), ('IRF', 'LTL'), ('IRF', 'GRP'), ('DRF', 'DOM'), ('DRF', 'DEX')) x (mtc, mot)
  join md.mtc c on c.mtc_code = x.mtc where m.mot_code = x.mot and m.parent_mot is null;

-- ---------- THE JOURNEY says the mode of transport and its master category, for the Logistics team and for the service provider ----------
create function ops.fn_mode_category(p_mot text) returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('code', c.mtc_code, 'name', c.mtc_name) from md.mot m join md.mtc c on c.mtc_code = m.mtc_code
    where m.mot_code = p_mot and m.parent_mot is null order by m.tenant_id = 'a1000000-0000-0000-0000-000000000001' desc limit 1
$$;
comment on function ops.fn_mode_category(text) is 'The master category (md.mtc) of a mode of transport (md.mot), code and English name';
revoke all on function ops.fn_mode_category(text) from public, anon, authenticated;
do $do$
declare r record; v text;
begin
  for r in select * from (values ('public.fn_shipment_booking(uuid)'), ('public.fn_my_booking(uuid)')) x (fn) loop
    v := pg_get_functiondef(r.fn::regprocedure);
    if length(v) - length(replace(v, '''mot'', s.mot_code,', '')) <> length('''mot'', s.mot_code,') then raise exception '%: the mode of transport was not found once', r.fn; end if;
    execute replace(v, '''mot'', s.mot_code,', '''mot'', s.mot_code, ''category'', ops.fn_mode_category(s.mot_code),');
  end loop;
end $do$;

select public.fn_app_change_note('Shipments', 'Each mode of transport belongs to a master category: OFR Ocean Freight (FCL, LCL, CNS), AFR Air Freight (AFR, FEX), IRF International Road Freight (FTL, LTL, GRP), DRF Mainland Road Freight (DOM, DEX). They are the list TRANSPORT MASTER CATEGORY in Master Data, and the list of transport modes says which mode is in which. THE JOURNEY of a shipment, and the booking that the service provider sees, show the category and the mode.');
