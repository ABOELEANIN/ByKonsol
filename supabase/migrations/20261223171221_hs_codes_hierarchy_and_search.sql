-- HS codes (Master Data list HSC, table md.hsc): section, chapter, heading and their names, the edition of the nomenclature,
-- and a search that stays fast and works in every language once the descriptions are filled.
-- The values are loaded afterwards with supabase/sql/hsc23/02_load.sql. Duty rates stay in goods_services.duty_rate (linked by hs_code).
set local lock_timeout = '3s';

-- 1. Columns
alter table md.hsc
  add column if not exists section text,
  add column if not exists section_name text,
  add column if not exists chapter_name text,
  add column if not exists heading text,
  add column if not exists heading_name text,
  add column if not exists hs_edition text;
comment on column md.hsc.section is 'Section of the Harmonized System, a Roman number from I to XXI.';
comment on column md.hsc.section_name is 'Title of the section.';
comment on column md.hsc.chapter_name is 'Title of the chapter (first 2 digits). Source: UN Comtrade, HS 2022.';
comment on column md.hsc.heading is 'Heading, the first 4 digits.';
comment on column md.hsc.heading_name is 'Title of the heading. Source: UN Comtrade, HS 2022.';
comment on column md.hsc.hs_edition is 'Edition of the Harmonized System that the code belongs to. The next one is HS 2028.';
comment on column md.hsc.stat_uom is 'Standard unit of quantity of the World Customs Organization for this code (md.uom). Empty when the list of units has no such unit, for example carat.';
comment on column md.hsc.hsc_desc_ar is 'Full description in Arabic: Abu Dhabi Customs (common tariff of the Gulf states, HS 2022) and Egyptian Customs; a few texts written by Claude.';
comment on column md.hsc.hsc_desc_tr is 'Full description in Turkish: read by machine from the scanned customs tariff (Resmi Gazete, 30 December 2025), so small reading errors are possible; gaps written by Claude.';
comment on column md.hsc.hsc_desc_fr is 'Description in French: European Union, Combined Nomenclature 2026.';
comment on column md.hsc.hsc_desc_es is 'Description in Spanish: European Union, Combined Nomenclature 2026.';
comment on column md.hsc.hsc_desc_zh is 'Full description in Chinese (simplified): customs tariff of China.';
comment on column md.hsc.hsc_desc_de is 'Description in German: European Union, Combined Nomenclature 2026.';
comment on column md.hsc.hsc_desc_pt is 'Full description in Portuguese: European Union, Combined Nomenclature 2026.';
comment on column md.hsc.hsc_desc_ja is 'Full description in Japanese: customs tariff of Japan.';
comment on column md.hsc.hsc_desc_ru is 'Full description in Russian: customs tariff of the Eurasian Economic Union.';

-- 2. Show them in the list, around CHAPTER. The trigger on public.mdx_tables builds the view public.mdx_rows again.
update public.mdx_tables t
   set cols = (select jsonb_agg(x.c order by x.o, x.k) from (
                 select case c ->> 'n' when 'STAT_UOM' then c || '{"ref": "UOM"}' else c end c, o, 1 k
                   from jsonb_array_elements(t.cols) with ordinality e(c, o)
                 union all
                 select n.c, e.o, n.k from jsonb_array_elements(t.cols) with ordinality e(c, o)
                  cross join (values ('{"n": "SECTION", "t": "text"}'::jsonb, -1), ('{"n": "SECTION_NAME", "t": "text"}', 0),
                                     ('{"n": "CHAPTER_NAME", "t": "text"}', 2), ('{"n": "HEADING", "t": "text"}', 3),
                                     ('{"n": "HEADING_NAME", "t": "text"}', 4), ('{"n": "HS_EDITION", "t": "text"}', 5)) n(c, k)
                  where e.c ->> 'n' = 'CHAPTER') x),
       updated_at = now()
 where t.code = 'HSC' and not t.cols @> '[{"n": "HEADING"}]';

-- A database built from the files has no rows in public.mdx_tables, so there the view gets the same columns here.
do $do$
declare v text := pg_get_viewdef('public.mdx_rows'::regclass); v_old text := '''CHAPTER'', hsc.chapter, '; v_new text;
begin
  if exists (select 1 from public.mdx_tables where code = 'HSC') then return; end if;
  v_new := '''SECTION'', hsc.section, ''SECTION_NAME'', hsc.section_name, ' || v_old
        || '''CHAPTER_NAME'', hsc.chapter_name, ''HEADING'', hsc.heading, ''HEADING_NAME'', hsc.heading_name, ''HS_EDITION'', hsc.hs_edition, ';
  if position(v_old in v) = 0 then raise exception 'public.mdx_rows: the HS code columns were not found'; end if;
  execute 'create or replace view public.mdx_rows as ' || replace(v, v_old, v_new);
end $do$;

-- 3. Search text with an index, as for the places (md.unl_search)
create or replace function md.hsc_search(r md.hsc) returns text
  language sql immutable parallel safe
as $function$ select r::text $function$;
create index if not exists ix_hsc_search on md.hsc using gin (md.hsc_search(hsc.*) gin_trgm_ops);

-- The Master Data page and the lookups read only the matching HS codes, instead of building all of them for every search.
do $do$
declare f text; o text; n text;
begin
  f := pg_get_functiondef('public.mdx_page_co'::regproc);
  if position('md.hsc_search' in f) = 0 then
    o := 'else format('' where %I::text ilike';
    n := 'when own = ''hsc'' and length(p_q) >= 3 then '' where md.hsc_search(hsc) ilike ''''%''''||$8||''''%''''''  -- uses md.ix_hsc_search' || E'\n      ' || o;
    if position(o in f) = 0 then raise exception 'public.mdx_page_co has another text'; end if;
    execute replace(f, o, n);
  end if;
  f := pg_get_functiondef('public.mdx_lookup'::regproc);
  if position('md.hsc_search' in f) = 0 then
    o := 'if b is null then return; end if;';
    n := o || $n$
  if t.code = 'HSC' and p_key is not null then b := b || ' where hsc.row_key = $6 or hsc.hsc_code = $6';
  elsif t.code = 'HSC' and q is not null then b := b || ' where md.hsc_search(hsc) ilike ''%''||$10||''%'''; end if;  -- uses md.ix_hsc_search$n$;
    if position(o in f) = 0 then raise exception 'public.mdx_lookup has another text'; end if;
    execute replace(f, o, n);
  end if;
end $do$;

-- 4. The HS code picker: first the code or the English text, then the text in every other language
create or replace function public.fn_hs_search(p_q text) returns jsonb
  language sql stable security definer
  set search_path to 'md', 'public', 'extensions', 'pg_temp'
as $function$
  with a as materialized (
    select h.hs_code, h.hsc_desc, 1 as n from md.hsc h
     where auth.uid() is not null
       and (h.hs_code like regexp_replace(coalesce(p_q, ''), '[^0-9]', '', 'g') || '%' and regexp_replace(coalesce(p_q, ''), '[^0-9]', '', 'g') <> ''
            or h.hsc_desc ilike '%' || p_q || '%')
     order by h.hs_code limit 30),
  b as materialized (
    select h.hs_code, h.hsc_desc, 2 as n from md.hsc h
     where auth.uid() is not null and (length(trim(p_q)) >= 2 or p_q ~ '[^ -~]') and (select count(*) from a) < 30
       and md.hsc_search(h) ilike '%' || trim(p_q) || '%'
       and not exists (select 1 from a where a.hs_code = h.hs_code)
     order by h.hs_code limit 30)
  select coalesce(jsonb_agg(jsonb_build_object('code', s.hs_code, 'description', s.hsc_desc) order by s.n, s.hs_code), '[]'::jsonb)
    from (select * from a union all select * from b order by n, hs_code limit 30) s
$function$;
