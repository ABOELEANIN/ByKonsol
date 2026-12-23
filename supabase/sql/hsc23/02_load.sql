-- Fills md.hsc: section, chapter and heading names, the standard unit, and the description in the languages. Run after the
-- migration hs_codes_hierarchy_and_search, in the DB lane. <IDS> = the net.http_get answers of hsc_1.tsv ... hsc_6.tsv
-- (made by load.py from the official texts; kept with the project files). Only empty cells are filled. Safe to run again.
-- The 10 national 10-digit codes take the texts of their 6-digit code.
set local lock_timeout = '5s';
create temp table l on commit drop as
  select string_to_array(x, E'\t') as a from net._http_response r, string_to_table(r.content, E'\n') x where r.id in (<IDS>) and x <> '';
do $$ begin if (select count(distinct a[1]) from l) <> 5612 or exists (select 1 from l where cardinality(a) <> 16) then
  raise exception 'The files are not complete'; end if; end $$;
create unique index on l ((a[1])); analyze l;
update md.hsc h
   set section = coalesce(h.section, l.a[2]), section_name = coalesce(h.section_name, l.a[3]), chapter_name = coalesce(h.chapter_name, l.a[4]),
       heading = coalesce(h.heading, l.a[5]), heading_name = coalesce(h.heading_name, l.a[6]), hs_edition = coalesce(h.hs_edition, 'HS 2022'),
       stat_uom = coalesce(h.stat_uom, nullif(l.a[7], '')),
       hsc_desc_ar = coalesce(h.hsc_desc_ar, l.a[8]), hsc_desc_tr = coalesce(h.hsc_desc_tr, l.a[9]), hsc_desc_fr = coalesce(h.hsc_desc_fr, l.a[10]),
       hsc_desc_es = coalesce(h.hsc_desc_es, l.a[11]), hsc_desc_zh = coalesce(h.hsc_desc_zh, l.a[12]), hsc_desc_de = coalesce(h.hsc_desc_de, l.a[13]),
       hsc_desc_pt = coalesce(h.hsc_desc_pt, l.a[14]), hsc_desc_ja = coalesce(h.hsc_desc_ja, l.a[15]), hsc_desc_ru = coalesce(h.hsc_desc_ru, l.a[16])
  from l where l.a[1] = left(h.hs_code, 6);
