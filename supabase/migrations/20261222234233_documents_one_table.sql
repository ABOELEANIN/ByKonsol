-- Document types: one table. The Master Data lists UN DOCUMENT CODE (UND, table md.und) and CARGOX DOCUMENT TYPE (CXD, table md.cxd)
-- move into DOCUMENT TYPE (DOC, table md.doc). One row per document, and DOC_LIST says which list it belongs to:
--   Main list   = the documents ByKonsol works with. They carry their CargoX and UN code, as before.
--   CargoX list = other CargoX document types. DOC_CODE is the CargoX code.
--   UN list     = other UN/EDIFACT 1001 codes. DOC_CODE is UN + the code, for example UN380.
set local lock_timeout = '3s';

-- 1. Columns
alter table md.doc
  add column if not exists doc_list text,
  add column if not exists und_name text,
  add column if not exists und_desc text,
  add column if not exists cxd_name text,
  add column if not exists cxd_group text,
  add column if not exists aci_eg text,
  add column if not exists aci_mot text,
  add column if not exists aci_format text;
comment on column md.doc.doc_code is 'Own code of a Main document, the CargoX code of a CargoX document, UN + the code of a UN document.';
comment on column md.doc.doc_list is 'Which list the document belongs to: Main list (ByKonsol works with it), CargoX list or UN list. Filter on it.';
comment on column md.doc.und_code is 'UN/EDIFACT 1001 document code.';
comment on column md.doc.und_name is 'Official name of the UN code.';
comment on column md.doc.und_desc is 'Official description of the UN code.';
comment on column md.doc.cxd_code is 'CargoX document type code.';
comment on column md.doc.cxd_name is 'Name of the document type at CargoX.';
comment on column md.doc.cxd_group is 'Group of the document type at CargoX.';
comment on column md.doc.aci_eg is 'Egypt advance cargo information (ACI): M = mandatory, O = optional.';
comment on column md.doc.aci_mot is 'Transport modes for which ACI needs the document.';
comment on column md.doc.aci_format is 'File formats that ACI accepts.';

-- 2. Rows. Somebody may have edited a list since this was written: stop rather than lose a value.
do $do$
begin
  if exists (select 1 from md.und where coalesce(extra, '{}') <> '{}' or coalesce(cardinality(assigned_tenants), 0) + coalesce(cardinality(assigned_departments), 0) > 0)
     or exists (select 1 from md.cxd where coalesce(extra, '{}') <> '{}' or coalesce(cardinality(assigned_tenants), 0) + coalesce(cardinality(assigned_departments), 0) > 0) then
    raise exception 'md.und or md.cxd has values in extra or assignments that would be lost';
  end if;
  if exists (select 1 from md.doc d where d.cxd_code <> '' and not exists (select 1 from md.cxd c where c.tenant_id = d.tenant_id and c.cxd_code = d.cxd_code))
     or exists (select 1 from md.cxd c where c.und_code <> '' and not exists (select 1 from md.und u where u.tenant_id = c.tenant_id and u.und_code = c.und_code)) then
    raise exception 'a document points at a CargoX or UN code that is not in its list';
  end if;
end $do$;

alter table md.doc drop constraint if exists doc_und_1001_fk;

update md.doc set doc_list = 'Main list' where doc_list is null;
update md.doc d
   set cxd_name = c.cxd_name, cxd_group = c.cxd_group, aci_eg = c.aci_eg, aci_mot = c.aci_mot, aci_format = c.aci_format, updated_at = now()
  from md.cxd c
 where c.tenant_id = d.tenant_id and c.cxd_code = d.cxd_code;

insert into md.doc (tenant_id, row_key, doc_code, doc_list, doc_name, doc_name_ar, doc_name_tr, doc_name_fr, doc_name_es, doc_name_zh, doc_name_de, doc_name_hi, doc_name_pt, doc_name_ja, doc_name_ru, doc_name_ko,
                    und_code, cxd_code, cxd_name, cxd_group, aci_eg, aci_mot, aci_format, updated_by)
select c.tenant_id, c.cxd_code, c.cxd_code, 'CargoX list', c.cxd_name, c.cxd_name_ar, c.cxd_name_tr, c.cxd_name_fr, c.cxd_name_es, c.cxd_name_zh, c.cxd_name_de, c.cxd_name_hi, c.cxd_name_pt, c.cxd_name_ja, c.cxd_name_ru, c.cxd_name_ko,
       c.und_code, c.cxd_code, c.cxd_name, c.cxd_group, c.aci_eg, c.aci_mot, c.aci_format, c.updated_by
  from md.cxd c
 where not exists (select 1 from md.doc d where d.tenant_id = c.tenant_id and d.cxd_code = c.cxd_code);

update md.doc d
   set und_name = u.und_name, und_desc = u.und_desc
  from md.und u
 where u.tenant_id = d.tenant_id and u.und_code = d.und_code;

-- A Main document may name another UN code than CargoX does (bill of lading: 705 here, 707 "copy" at CargoX). The UN row keeps a note of it.
insert into md.doc (tenant_id, row_key, doc_code, doc_list, doc_name, doc_name_ar, doc_name_tr, doc_name_fr, doc_name_es, doc_name_zh, doc_name_de, doc_name_hi, doc_name_pt, doc_name_ja, doc_name_ru, doc_name_ko,
                    und_code, und_name, und_desc, remark, updated_by)
select u.tenant_id, 'UN' || u.und_code, 'UN' || u.und_code, 'UN list', u.und_name, u.und_name_ar, u.und_name_tr, u.und_name_fr, u.und_name_es, u.und_name_zh, u.und_name_de, u.und_name_hi, u.und_name_pt, u.und_name_ja, u.und_name_ru, u.und_name_ko,
       u.und_code, u.und_name, u.und_desc,
       (select 'UN code of CargoX ' || string_agg(c.cxd_code, ', ' order by c.cxd_code) from md.cxd c where c.tenant_id = u.tenant_id and c.und_code = u.und_code),
       u.updated_by
  from md.und u
 where not exists (select 1 from md.doc d where d.tenant_id = u.tenant_id and d.und_code = u.und_code);

-- Every code of the old lists must be in the one table now.
do $do$
begin
  if exists (select 1 from md.und u where not exists (select 1 from md.doc d where d.tenant_id = u.tenant_id and d.und_code = u.und_code
                                                       and d.und_name is not distinct from u.und_name and d.und_desc is not distinct from u.und_desc))
     or exists (select 1 from md.cxd c where not exists (select 1 from md.doc d where d.tenant_id = c.tenant_id and d.cxd_code = c.cxd_code
                                                       and (d.cxd_name, d.cxd_group, d.aci_eg, d.aci_mot, d.aci_format)
                                                           is not distinct from (c.cxd_name, c.cxd_group, c.aci_eg, c.aci_mot, c.aci_format))) then
    raise exception 'md.doc does not have every UN and CargoX document';
  end if;
end $do$;
set constraints all immediate; -- or the drops below are refused

-- 3. The register of lists with names in 12 languages.
do $do$
declare f text := pg_get_functiondef('md.name_lists()'::regprocedure);
begin
  f := regexp_replace(f, ',\s*\(''(UND|CXD)'',[^)]*\)', '', 'g');
  if f ~ '''(UND|CXD)''' then raise exception 'md.name_lists: UND and CXD were not found'; end if;
  execute f;
end $do$;

-- 4. The list DOCUMENT TYPE shows the new columns; the two other lists go. The trigger on public.mdx_tables builds the view public.mdx_rows again.
update public.mdx_tables
   set cols = '[{"n": "DOC_CODE", "t": "text"}, {"n": "DOC_NAME", "t": "text"}, {"n": "DOC_NAME_AR", "t": "text"}, {"n": "DOC_NAME_TR", "t": "text"}, {"n": "DOC_NAME_FR", "t": "text"},
                {"n": "DOC_NAME_ES", "t": "text"}, {"n": "DOC_NAME_ZH", "t": "text"}, {"n": "DOC_NAME_DE", "t": "text"}, {"n": "DOC_NAME_HI", "t": "text"}, {"n": "DOC_NAME_PT", "t": "text"},
                {"n": "DOC_NAME_JA", "t": "text"}, {"n": "DOC_NAME_RU", "t": "text"}, {"n": "DOC_NAME_KO", "t": "text"}, {"n": "DOC_LIST", "t": "text"}, {"n": "ISSUED_BY", "t": "text"},
                {"n": "FIN", "t": "text"}, {"n": "LIN", "t": "text"}, {"n": "FOU", "t": "text"}, {"n": "LOU", "t": "text"}, {"n": "UND_CODE", "t": "text"},
                {"n": "UND_NAME", "t": "text"}, {"n": "UND_DESC", "t": "text"}, {"n": "CXD_CODE", "t": "text"}, {"n": "CXD_NAME", "t": "text"}, {"n": "CXD_GROUP", "t": "text"},
                {"n": "ACI_EG", "t": "text"}, {"n": "ACI_MOT", "t": "text"}, {"n": "ACI_FORMAT", "t": "text"}, {"n": "APPLIES_TO_MOT", "t": "text"}, {"n": "REMARK", "t": "text"}]'::jsonb,
       updated_at = now()
 where code = 'DOC';
delete from public.mdx_tables where code in ('UND', 'CXD');

-- A database built from the files has no rows in public.mdx_tables, so there the view is changed here.
do $do$
declare w text := pg_get_viewdef('public.mdx_rows'::regclass);
begin
  if exists (select 1 from public.mdx_tables where code = 'DOC') then return; end if;
  w := replace(w, '''ISSUED_BY'', doc.issued_by', $v$'DOC_LIST', doc.doc_list, 'UND_NAME', doc.und_name, 'UND_DESC', doc.und_desc, 'CXD_NAME', doc.cxd_name, 'CXD_GROUP', doc.cxd_group, 'ACI_EG', doc.aci_eg, 'ACI_MOT', doc.aci_mot, 'ACI_FORMAT', doc.aci_format, 'ISSUED_BY', doc.issued_by$v$);
  w := regexp_replace(w, 'SELECT ''[0-9a-f-]{36}''::uuid AS table_id,\s+cxd\.tenant_id,.*?FROM md\.cxd\s+UNION ALL\s+', '');
  w := regexp_replace(w, 'SELECT ''[0-9a-f-]{36}''::uuid AS table_id,\s+und\.tenant_id,.*?FROM md\.und\s+UNION ALL\s+', '');
  if w ~ '(cxd|und)\.' or w !~ 'doc\.aci_format' then raise exception 'public.mdx_rows: the document columns were not found'; end if;
  execute 'create or replace view public.mdx_rows as ' || w;
end $do$;

-- 5. The two other tables go.
drop table md.cxd;
drop table md.und;
comment on table md.doc is 'DOCUMENT TYPE (master-data list DOC): own documents, CargoX document types and UN/EDIFACT 1001 codes. Filter on doc_list.';

-- 6. The column names in the 11 other languages, and the note for the in-app documentation.
insert into public.name_translations (en, kind, source, ar, tr, fr, es, zh_cn, de, hi, pt, ja, ru, ko)
select v.en, 'ui', 'documents', v.ar, v.tr, v.fr, v.es, v.zh, v.de, v.hi, v.pt, v.ja, v.ru, v.ko
from (values
  ('DOC_LIST', 'القائمة', 'LİSTE', 'LISTE', 'LISTA', '清单', 'LISTE', 'सूची', 'LISTA', 'リスト', 'СПИСОК', '목록'),
  ('UND_NAME', 'اسم الأمم المتحدة', 'BM ADI', 'NOM ONU', 'NOMBRE ONU', '联合国名称', 'UN-NAME', 'UN नाम', 'NOME ONU', '国連名称', 'НАЗВАНИЕ ООН', 'UN 명칭'),
  ('UND_DESC', 'وصف الأمم المتحدة', 'BM AÇIKLAMASI', 'DESCRIPTION ONU', 'DESCRIPCIÓN ONU', '联合国说明', 'UN-BESCHREIBUNG', 'UN विवरण', 'DESCRIÇÃO ONU', '国連の説明', 'ОПИСАНИЕ ООН', 'UN 설명'),
  ('CXD_NAME', 'اسم CargoX', 'CARGOX ADI', 'NOM CARGOX', 'NOMBRE CARGOX', 'CargoX 名称', 'CARGOX-NAME', 'CargoX नाम', 'NOME CARGOX', 'CargoX 名称', 'НАЗВАНИЕ CARGOX', 'CargoX 명칭'),
  ('CXD_GROUP', 'مجموعة CargoX', 'CARGOX GRUBU', 'GROUPE CARGOX', 'GRUPO CARGOX', 'CargoX 组别', 'CARGOX-GRUPPE', 'CargoX समूह', 'GRUPO CARGOX', 'CargoX グループ', 'ГРУППА CARGOX', 'CargoX 그룹'),
  ('ACI_EG', 'التسجيل المسبق ACI مصر', 'ACI MISIR', 'ACI ÉGYPTE', 'ACI EGIPTO', '埃及 ACI', 'ACI ÄGYPTEN', 'ACI मिस्र', 'ACI EGITO', 'エジプト ACI', 'ACI ЕГИПЕТ', '이집트 ACI'),
  ('ACI_MOT', 'وسائل النقل في ACI', 'ACI TAŞIMA ŞEKİLLERİ', 'MODES DE TRANSPORT ACI', 'MODOS DE TRANSPORTE ACI', 'ACI 运输方式', 'ACI-TRANSPORTARTEN', 'ACI परिवहन साधन', 'MODOS DE TRANSPORTE ACI', 'ACI 輸送モード', 'ВИДЫ ТРАНСПОРТА ACI', 'ACI 운송 방식'),
  ('ACI_FORMAT', 'صيغة ملف ACI', 'ACI DOSYA BİÇİMİ', 'FORMAT DE FICHIER ACI', 'FORMATO DE ARCHIVO ACI', 'ACI 文件格式', 'ACI-DATEIFORMAT', 'ACI फ़ाइल प्रारूप', 'FORMATO DE ARQUIVO ACI', 'ACI ファイル形式', 'ФОРМАТ ФАЙЛА ACI', 'ACI 파일 형식'),
  ('Main list', 'القائمة الأساسية', 'Ana liste', 'Liste principale', 'Lista principal', '主要清单', 'Hauptliste', 'मुख्य सूची', 'Lista principal', 'メインリスト', 'Основной список', '기본 목록'),
  ('CargoX list', 'قائمة CargoX', 'CargoX listesi', 'Liste CargoX', 'Lista CargoX', 'CargoX 清单', 'CargoX-Liste', 'CargoX सूची', 'Lista CargoX', 'CargoX リスト', 'Список CargoX', 'CargoX 목록'),
  ('UN list', 'قائمة الأمم المتحدة', 'BM listesi', 'Liste ONU', 'Lista ONU', '联合国清单', 'UN-Liste', 'UN सूची', 'Lista ONU', '国連リスト', 'Список ООН', 'UN 목록')
) v(en, ar, tr, fr, es, zh, de, hi, pt, ja, ru, ko)
 where exists (select 1 from public.mdx_tables where code = 'DOC')
on conflict do nothing;

select public.fn_app_change_note('Master Data', 'The Document Type list now holds the CargoX document types and the UN document codes too, so those two separate lists are gone. The new column DOC_LIST says Main list (documents ByKonsol works with), CargoX list or UN list; search for one of them to see only that list. Codes of UN rows start with UN, for example UN649. Logistics Managers and Portal Admins see it in Master Data.')
 where exists (select 1 from public.mdx_tables where code = 'DOC');
