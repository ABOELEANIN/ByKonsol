-- Transport modes and equipment: one table. The Master Data list EQUIPMENT (EQU, table md.equ) moves into MODE OF TRANSPORT (MOT, table md.mot),
-- each equipment under the modes that use it: ROW_TYPE is Mode or Equipment, and PARENT_MOT is the mode an equipment is listed under. Equipment
-- of several modes has a row under each (FCL-20G and CNS-20G); EQU_CODE is the same in all of them and is what form answers keep.
set local lock_timeout = '3s';

-- 1. Columns
alter table md.mot
  add column if not exists row_type text,
  add column if not exists parent_mot text,
  add column if not exists equ_code text,
  add column if not exists equ_class text,
  add column if not exists std_code text,
  add column if not exists applies_to_mot text,
  add column if not exists length_cm numeric,
  add column if not exists width_cm numeric,
  add column if not exists height_cm numeric,
  add column if not exists volume_cbm numeric,
  add column if not exists tare_kg numeric,
  add column if not exists max_gross_kg numeric,
  add column if not exists teu numeric,
  add column if not exists pallets numeric,
  add column if not exists uom_code text,
  add column if not exists note text;
comment on column md.mot.mot_code is 'Code of the mode; for equipment the mode and the equipment, for example FCL-20G.';
comment on column md.mot.row_type is 'Mode, or Equipment that a mode uses. Set by the database from equ_code. Filter on it.';
comment on column md.mot.parent_mot is 'Mode of transport this equipment is listed under. Equipment of several modes has a row under each of them.';
comment on column md.mot.equ_code is 'Code of the equipment, for example 20G. The same under every mode; form answers keep this code.';
comment on column md.mot.equ_class is 'Kind of equipment: Container, Truck, Trailer, ULD (air cargo unit) or Unit basis.';
comment on column md.mot.std_code is 'Standard code of the equipment: ISO 6346 size and type of a container, IATA code of an air cargo unit.';
comment on column md.mot.default_equ is 'Equipment this mode normally uses: the EQU_CODE of one of its rows.';
comment on column md.mot.capacity_kg is 'Mode: weight one unit is planned with. Equipment: the most cargo it can carry.';
comment on column md.mot.util_kg is 'Weight usually carried.';
comment on column md.mot.uom_code is 'Unit the equipment is counted in.';

-- 2. Rows. Somebody may have edited the list since this was written: stop rather than lose a value.
do $do$
begin
  if exists (select 1 from md.equ where coalesce(extra, '{}') <> '{}' or coalesce(cardinality(assigned_tenants), 0) + coalesce(cardinality(assigned_departments), 0) > 0) then
    raise exception 'md.equ has values in extra or assignments that would be lost';
  end if;
  if exists (select 1 from md.equ where row_key is distinct from equ_code) or exists (select 1 from md.mot where row_key is distinct from mot_code) then
    raise exception 'a row has another key than its code';
  end if;
end $do$;

update md.mot set row_type = 'Mode' where row_type is null;
-- Under every mode of APPLIES_TO_MOT, and under the modes that name the equipment as their default.
create temporary table equ_mode on commit drop as
select e.tenant_id, e.equ_code, btrim(x) as mot from md.equ e, unnest(string_to_array(e.applies_to_mot, ',')) x where btrim(x) <> ''
union
select m.tenant_id, m.default_equ, m.mot_code from md.mot m where m.default_equ <> '';
do $do$
declare bad text;
begin
  select string_agg(equ_code || ' under ' || mot, ', ') into bad from equ_mode u
   where not exists (select 1 from md.mot m where m.tenant_id = u.tenant_id and m.mot_code = u.mot)
      or not exists (select 1 from md.equ e where e.tenant_id = u.tenant_id and e.equ_code = u.equ_code);
  if bad is not null then raise exception 'unknown mode or equipment: %', bad; end if;
  select string_agg(equ_code, ', ') into bad from md.equ e where not exists (select 1 from equ_mode u where u.tenant_id = e.tenant_id and u.equ_code = e.equ_code);
  if bad is not null then raise exception 'equipment without a mode would be lost: %', bad; end if;
end $do$;

insert into md.mot (tenant_id, row_key, mot_code, row_type, parent_mot, mot_name, mot_name_ar, mot_name_tr, mot_name_fr, mot_name_es, mot_name_zh, mot_name_de, mot_name_hi, mot_name_pt, mot_name_ja, mot_name_ru, mot_name_ko,
                    capacity_kg, util_kg, equ_code, equ_class, std_code, applies_to_mot, length_cm, width_cm, height_cm, volume_cbm, tare_kg, max_gross_kg, teu, pallets, uom_code, note, updated_by)
select e.tenant_id, u.mot || '-' || e.equ_code, u.mot || '-' || e.equ_code, 'Equipment', u.mot, e.equ_name, e.equ_name_ar, e.equ_name_tr, e.equ_name_fr, e.equ_name_es, e.equ_name_zh, e.equ_name_de, e.equ_name_hi, e.equ_name_pt, e.equ_name_ja, e.equ_name_ru, e.equ_name_ko,
       e.capacity_kg, e.utilised_kg, e.equ_code, e.equ_class, e.std_code, e.applies_to_mot, e.length_cm, e.width_cm, e.height_cm, e.volume_cbm, e.tare_kg, e.max_gross_kg, e.teu, e.pallets, e.uom_code, e.note, e.updated_by
  from equ_mode u join md.equ e on e.tenant_id = u.tenant_id and e.equ_code = u.equ_code;

-- Every equipment must be in the one table now, with all its values.
do $do$
begin
  if exists (select 1 from md.equ e where not exists (
       select 1 from md.mot m where m.tenant_id = e.tenant_id and m.row_type = 'Equipment'
          and (m.mot_name, m.mot_name_ar, m.mot_name_tr, m.mot_name_fr, m.mot_name_es, m.mot_name_zh, m.mot_name_de, m.mot_name_hi, m.mot_name_pt, m.mot_name_ja, m.mot_name_ru, m.mot_name_ko) is not distinct from (e.equ_name, e.equ_name_ar, e.equ_name_tr, e.equ_name_fr, e.equ_name_es, e.equ_name_zh, e.equ_name_de, e.equ_name_hi, e.equ_name_pt, e.equ_name_ja, e.equ_name_ru, e.equ_name_ko)
          and (m.capacity_kg, m.util_kg, m.equ_code, m.equ_class, m.std_code, m.applies_to_mot, m.length_cm, m.width_cm, m.height_cm, m.volume_cbm, m.tare_kg, m.max_gross_kg, m.teu, m.pallets, m.uom_code, m.note)
              is not distinct from (e.capacity_kg, e.utilised_kg, e.equ_code, e.equ_class, e.std_code, e.applies_to_mot, e.length_cm, e.width_cm, e.height_cm, e.volume_cbm, e.tare_kg, e.max_gross_kg, e.teu, e.pallets, e.uom_code, e.note))) then
    raise exception 'md.mot does not have every equipment';
  end if;
end $do$;
set constraints all immediate; -- or the drop below is refused

-- What must be true from now on.
alter table md.mot drop constraint if exists mot_std_code_check, drop constraint if exists mot_row_type_check, drop constraint if exists mot_parent_fkey;
alter table md.mot
  add constraint mot_std_code_check check (equ_class is distinct from 'Container' or std_code ~ '^[0-9L][0-9A-Z][A-Z][0-9A-Z]$'),
  add constraint mot_row_type_check check ((row_type = 'Equipment') = (equ_code is not null) and (parent_mot is null) = (equ_code is null)),
  add constraint mot_parent_fkey foreign key (tenant_id, parent_mot) references md.mot (tenant_id, row_key) deferrable;
create index if not exists mot_parent_idx on md.mot (tenant_id, parent_mot);
create or replace function md.trg_mot_row() returns trigger language plpgsql set search_path to 'pg_temp' as $function$
begin
  new.equ_code := nullif(btrim(new.equ_code), '');
  new.parent_mot := nullif(btrim(new.parent_mot), '');
  new.row_type := case when new.equ_code is null then 'Mode' else 'Equipment' end;
  return new;
end $function$;
revoke all on function md.trg_mot_row() from public;
drop trigger if exists trg_10_mot_row on md.mot;
create trigger trg_10_mot_row before insert or update on md.mot for each row execute function md.trg_mot_row();

-- 3. A lookup can show each value once (p_once = the column that is saved): 20G is under two modes, and a form offers it one time.
drop function public.mdx_lookup(text, text, text, text, text, integer);
create function public.mdx_lookup(p_code text, p_q text default null::text, p_filter_col text default null::text, p_filter_val text default null::text, p_key text default null::text, p_limit integer default 30, p_once text default null::text)
returns table(row_key text, data jsonb)
language plpgsql stable security definer set search_path to 'public'
as $function$
declare t public.mdx_tables; lvl text; tid uuid := public.current_tenant_id(); linked uuid[] := public.mdx_linked_tenants();
        dep uuid := (select department_id from public.users where id = public.fn_me()); q text := nullif(trim(coalesce(p_q,'')), ''); b text;
begin
  select * into t from public.mdx_tables m where m.code = upper(p_code) and (m.tenant_id is null or m.tenant_id = tid)
   order by m.tenant_id nulls last limit 1;
  if not found or not public.mdx_can_see(t) then return; end if;
  lvl := public.mdx_level(t);
  b := public.mdx_branch_sql(t.id);
  if b is null then return; end if;
  if t.code = 'HSC' and p_key is not null then b := b || ' where hsc.row_key = $6 or hsc.hsc_code = $6';
  elsif t.code = 'HSC' and q is not null then b := b || ' where md.hsc_search(hsc) ilike ''%''||$10||''%'''; end if;  -- uses md.ix_hsc_search
  return query execute format($q$
  select r.row_key, r.data from (select %s r.row_key, r.data from (%s) r
  where ($1 = 'F'
      or ($1 = 'R' and ($2 = 'portal' or r.tenant_id = any($3)))
      or ($1 = 'O' and ($2 = 'portal' or r.tenant_id = $4))
      or ($1 = 'RO' and r.tenant_id = $4)
      or ($1 = 'A' and ($4 = any(r.assigned_tenants) or (r.tenant_id = $4 and $5 = any(r.assigned_departments)))))
    and ($6::text is null or ($13::text is null and (r.row_key = $6 or r.data->>($7) = $6)) or r.data->>$13 = $6)
    and (nullif($8,'') is null or nullif($9,'') is null or r.data->>$8 = $9)
    and ($10::text is null or r.row_key ilike '%%'||$10||'%%' or r.data::text ilike '%%'||$10||'%%')
  %s) r
  order by ($10 is not null and (upper(r.row_key) = upper($10) or coalesce(upper(r.data->>$13) = upper($10), false))) desc,
           ($10 is not null and r.row_key ilike $10||'%%') desc,
           ($10 is not null and coalesce(r.data->>$12 ilike $10||'%%', false)) desc,
           ($10 is not null and coalesce(r.data->>$12 ilike '%%'||$10||'%%', false)) desc, r.row_key
  limit least(greatest(coalesce($11,30),1), 100)$q$, case when p_once <> '' then 'distinct on (coalesce(nullif(r.data->>$13, ''''), r.row_key))' end, b,
       case when p_once <> '' then 'order by coalesce(nullif(r.data->>$13, ''''), r.row_key), r.row_key' end)
  using lvl, t.scope::text, linked, tid, dep, p_key, t.key_cols[1], p_filter_col, p_filter_val, q, p_limit, t.code || '_NAME', nullif(p_once, '');
end $function$;
revoke all on function public.mdx_lookup(text, text, text, text, text, integer, text) from public, anon;
grant execute on function public.mdx_lookup(text, text, text, text, text, integer, text) to authenticated, service_role;

-- 4. The form fields that pick from a list: equipment fields read the one list now, and each field still offers only its own kind.
--    Answers stay equipment codes such as 20G.
update public.step_form_fields
   set master_data_table = 'MOT',
       options = options || jsonb_build_object('table', 'MOT', 'once', true,
                   'filter', coalesce(nullif(options -> 'filter', 'null'), '{"col": "ROW_TYPE", "field": "", "is": "Equipment"}'),
                   'show', replace((options -> 'show')::text, '"EQU_NAME', '"MOT_NAME')::jsonb)
 where master_data_table = 'EQU';
update public.step_form_fields
   set options = options || '{"filter": {"col": "ROW_TYPE", "field": "", "is": "Mode"}}'
 where master_data_table = 'MOT' and options ->> 'value' = 'MOT_CODE' and coalesce(options -> 'filter', 'null') = 'null';
do $do$
begin
  if exists (select 1 from public.step_form_fields where options::text ~ '"(EQU|EQU_NAME[A-Z_]*)"' or master_data_table = 'EQU') then
    raise exception 'a form field still reads the list EQU';
  end if;
end $do$;

-- 5. The register of lists with names in 12 languages.
do $do$
declare f text := pg_get_functiondef('md.name_lists()'::regprocedure);
begin
  f := regexp_replace(f, '\s*\(''EQU'',[^)]*\),', '');
  if f ~ '''EQU''' then raise exception 'md.name_lists: EQU was not found'; end if;
  execute f;
end $do$;

-- 6. The list MOT shows the new columns, the list EQU goes. The trigger on public.mdx_tables builds the view public.mdx_rows again.
update public.mdx_tables
   set title = 'TRANSPORT MODES AND EQUIPMENT',
       cols = '[{"n": "MOT_CODE", "t": "text"}, {"n": "MOT_NAME", "t": "text"}, {"n": "MOT_NAME_AR", "t": "text"}, {"n": "MOT_NAME_TR", "t": "text"}, {"n": "MOT_NAME_FR", "t": "text"},
                {"n": "MOT_NAME_ES", "t": "text"}, {"n": "MOT_NAME_ZH", "t": "text"}, {"n": "MOT_NAME_DE", "t": "text"}, {"n": "MOT_NAME_HI", "t": "text"}, {"n": "MOT_NAME_PT", "t": "text"},
                {"n": "MOT_NAME_JA", "t": "text"}, {"n": "MOT_NAME_RU", "t": "text"}, {"n": "MOT_NAME_KO", "t": "text"}, {"n": "ROW_TYPE", "t": "text"}, {"n": "PARENT_MOT", "t": "text"},
                {"n": "MODE", "t": "text"}, {"n": "SCOPE", "t": "text"}, {"n": "DEFAULT_EQU", "t": "text"}, {"n": "CHARGE_UOM", "t": "text"}, {"n": "CAPACITY_KG", "t": "number"},
                {"n": "UTIL_PCT", "t": "number"}, {"n": "UTIL_KG", "t": "number"}, {"n": "EPS", "t": "number"}, {"n": "EQU_CODE", "t": "text"}, {"n": "EQU_CLASS", "t": "text"},
                {"n": "STD_CODE", "t": "text"}, {"n": "APPLIES_TO_MOT", "t": "text"}, {"n": "LENGTH_CM", "t": "number"}, {"n": "WIDTH_CM", "t": "number"}, {"n": "HEIGHT_CM", "t": "number"},
                {"n": "VOLUME_CBM", "t": "number"}, {"n": "TARE_KG", "t": "number"}, {"n": "MAX_GROSS_KG", "t": "number"}, {"n": "TEU", "t": "number"}, {"n": "PALLETS", "t": "number"},
                {"n": "UOM_CODE", "t": "text", "ref": "UOM"}, {"n": "NOTE", "t": "text"}]'::jsonb,
       updated_at = now()
 where code = 'MOT';
delete from public.mdx_tables where code = 'EQU';

-- A database built from the files has no rows in public.mdx_tables, so there the view is changed here.
do $do$
declare w text := pg_get_viewdef('public.mdx_rows'::regclass);
begin
  if exists (select 1 from public.mdx_tables where code = 'MOT') then return; end if;
  w := replace(w, '''MODE'', mot.mode', $v$'ROW_TYPE', mot.row_type, 'PARENT_MOT', mot.parent_mot, 'EQU_CODE', mot.equ_code, 'EQU_CLASS', mot.equ_class, 'STD_CODE', mot.std_code, 'APPLIES_TO_MOT', mot.applies_to_mot, 'LENGTH_CM', mot.length_cm, 'WIDTH_CM', mot.width_cm, 'HEIGHT_CM', mot.height_cm, 'VOLUME_CBM', mot.volume_cbm, 'TARE_KG', mot.tare_kg, 'MAX_GROSS_KG', mot.max_gross_kg, 'TEU', mot.teu, 'PALLETS', mot.pallets, 'UOM_CODE', mot.uom_code, 'NOTE', mot.note, 'MODE', mot.mode$v$);
  w := regexp_replace(w, 'SELECT ''[0-9a-f-]{36}''::uuid AS table_id,\s+equ\.tenant_id,.*?FROM md\.equ\s+UNION ALL\s+', '');
  if w ~ '\mequ\.' or w !~ 'mot\.parent_mot' then raise exception 'public.mdx_rows: the transport columns were not found'; end if;
  execute 'create or replace view public.mdx_rows as ' || w;
end $do$;

-- 7. The other table goes.
drop table md.equ;
comment on table md.mot is 'TRANSPORT MODES AND EQUIPMENT (master-data list MOT). Filter on row_type.';

-- 8. The new words in the 11 other languages, and the note for the in-app documentation.
insert into public.name_translations (en, kind, source, ar, tr, fr, es, zh_cn, de, hi, pt, ja, ru, ko)
select v.en, 'ui', 'transport', v.ar, v.tr, v.fr, v.es, v.zh, v.de, v.hi, v.pt, v.ja, v.ru, v.ko
from (values
  ('TRANSPORT MODES AND EQUIPMENT', 'وسائل النقل والمعدات', 'TAŞIMA ŞEKİLLERİ VE EKİPMAN', 'MODES DE TRANSPORT ET ÉQUIPEMENTS', 'MODOS DE TRANSPORTE Y EQUIPOS', '运输方式和设备', 'TRANSPORTARTEN UND EQUIPMENT', 'परिवहन साधन और उपकरण', 'MODOS DE TRANSPORTE E EQUIPAMENTOS', '輸送モードと機材', 'ВИДЫ ТРАНСПОРТА И ОБОРУДОВАНИЕ', '운송 방식 및 장비'),
  ('ROW_TYPE', 'نوع الصف', 'SATIR TÜRÜ', 'TYPE DE LIGNE', 'TIPO DE FILA', '行类型', 'ZEILENART', 'पंक्ति प्रकार', 'TIPO DE LINHA', '行の種類', 'ТИП СТРОКИ', '행 유형'),
  ('PARENT_MOT', 'وسيلة النقل الأصلية', 'ÜST TAŞIMA ŞEKLİ', 'MODE DE TRANSPORT PARENT', 'MODO DE TRANSPORTE SUPERIOR', '所属运输方式', 'ÜBERGEORDNETE TRANSPORTART', 'मूल परिवहन साधन', 'MODO DE TRANSPORTE SUPERIOR', '親輸送モード', 'ОСНОВНОЙ ВИД ТРАНСПОРТА', '상위 운송 방식'),
  ('EQU_CODE', 'رمز المعدة', 'EKİPMAN KODU', 'CODE D''ÉQUIPEMENT', 'CÓDIGO DE EQUIPO', '设备代码', 'EQUIPMENTCODE', 'उपकरण कोड', 'CÓDIGO DO EQUIPAMENTO', '機材コード', 'КОД ОБОРУДОВАНИЯ', '장비 코드'),
  ('EQU_CLASS', 'فئة المعدة', 'EKİPMAN SINIFI', 'CLASSE D''ÉQUIPEMENT', 'CLASE DE EQUIPO', '设备类别', 'EQUIPMENTKLASSE', 'उपकरण वर्ग', 'CLASSE DO EQUIPAMENTO', '機材区分', 'КЛАСС ОБОРУДОВАНИЯ', '장비 분류'),
  ('ONLY SOME OF THE ROWS (OPTIONAL)', 'بعض الصفوف فقط (اختياري)', 'YALNIZCA BAZI SATIRLAR (İSTEĞE BAĞLI)', 'SEULEMENT CERTAINES LIGNES (FACULTATIF)', 'SOLO ALGUNAS FILAS (OPCIONAL)', '仅部分行（可选）', 'NUR BESTIMMTE ZEILEN (OPTIONAL)', 'केवल कुछ पंक्तियाँ (वैकल्पिक)', 'APENAS ALGUMAS LINHAS (OPCIONAL)', '一部の行のみ（任意）', 'ТОЛЬКО НЕКОТОРЫЕ СТРОКИ (НЕОБЯЗАТЕЛЬНО)', '일부 행만 (선택 사항)'),
  ('Always the same value', 'نفس القيمة دائمًا', 'Her zaman aynı değer', 'Toujours la même valeur', 'Siempre el mismo valor', '始终为同一值', 'Immer derselbe Wert', 'हमेशा वही मान', 'Sempre o mesmo valor', '常に同じ値', 'Всегда одно и то же значение', '항상 같은 값'),
  ('Value, for example Y', 'القيمة، مثل Y', 'Değer, örneğin Y', 'Valeur, par exemple Y', 'Valor, por ejemplo Y', '值，例如 Y', 'Wert, zum Beispiel Y', 'मान, जैसे Y', 'Valor, por exemplo Y', '値（例：Y）', 'Значение, например Y', '값(예: Y)'),
  ('choose the field or the value for the filter', 'اختر الحقل أو القيمة للتصفية', 'filtre için alanı veya değeri seçin', 'choisissez le champ ou la valeur du filtre', 'elija el campo o el valor del filtro', '请选择筛选的字段或值', 'Feld oder Wert für den Filter wählen', 'फ़िल्टर के लिए फ़ील्ड या मान चुनें', 'escolha o campo ou o valor do filtro', 'フィルターの項目または値を選択してください', 'выберите поле или значение для фильтра', '필터의 필드 또는 값을 선택하세요')
) v(en, ar, tr, fr, es, zh, de, hi, pt, ja, ru, ko)
 where exists (select 1 from public.mdx_tables where code = 'MOT')
on conflict do nothing;

select public.fn_app_change_note('Master Data', 'The Equipment list is now part of the Mode of Transport list, which is called Transport modes and equipment. Each equipment is listed under the modes that use it: ROW_TYPE says Mode or Equipment, PARENT_MOT is the mode, and the code is the mode and the equipment, for example FCL-20G. Equipment used by several modes has a row under each of them, so change its weights in every row. Form fields for a transport mode still offer only modes, and fields for a container or truck type offer each equipment once. In the form builder a lookup field can also be limited to rows with a fixed value (Always the same value).')
 where exists (select 1 from public.mdx_tables where code = 'MOT');
