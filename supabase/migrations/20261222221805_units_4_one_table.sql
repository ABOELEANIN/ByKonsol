-- Units of measure, last step: one table. The Master Data list CONVERSION (CNV, table md.cnv) moves into UNIT OF MEASURE (UOM, table md.uom).
-- md.cnv had 4 rows, all plain unit facts: GRM = 0.001 KGM, metric ton = 1000 KGM (both already in md.uom.to_base), and
-- LTR = 1 KGM, GLN = 3.75 KGM (not unit facts: the weight of a litre depends on the liquid, item.item.net_weight_kg has it).
-- Conversions that differ per item stay in item.item_uom_conversion.
set local lock_timeout = '3s';

-- "Area" becomes "Surface area", because the app translates "Area" as a region.
update md.uom set uom_class = 'Surface area', updated_at = now() where uom_class = 'Area' and tenant_id = 'a1000000-0000-0000-0000-000000000001';
set constraints all immediate; -- or the drop below is refused
revoke all on function md.trg_uom_names() from public;

-- 1. The list shows the new columns; the list CONVERSION goes. The trigger on public.mdx_tables builds the view public.mdx_rows again.
update public.mdx_tables
   set cols = '[{"n": "UOM_CODE", "t": "text"}, {"n": "UOM_NAME", "t": "text"}, {"n": "UOM_NAME_AR", "t": "text"}, {"n": "UOM_NAME_TR", "t": "text"}, {"n": "UOM_NAME_FR", "t": "text"}, {"n": "UOM_NAME_ES", "t": "text"}, {"n": "UOM_NAME_ZH", "t": "text"}, {"n": "UOM_NAME_DE", "t": "text"}, {"n": "UOM_NAME_HI", "t": "text"}, {"n": "UOM_NAME_PT", "t": "text"}, {"n": "UOM_NAME_JA", "t": "text"}, {"n": "UOM_NAME_RU", "t": "text"}, {"n": "UOM_NAME_KO", "t": "text"},
                {"n": "SYMBOL", "t": "text"},
                {"n": "UOM_CLASS", "t": "text"}, {"n": "BASE_UOM", "t": "text", "ref": "UOM"}, {"n": "TO_BASE", "t": "number"}, {"n": "CONVERSION", "t": "text"},
                {"n": "SYSTEM", "t": "text"}, {"n": "KG_PER_UNIT", "t": "number"}, {"n": "DECIMALS", "t": "number"}, {"n": "UNECE_CODE", "t": "text"}, {"n": "ALIASES", "t": "text"},
                {"n": "USE", "t": "text"}, {"n": "DESCRIPTION", "t": "text"}, {"n": "ACTIVE", "t": "yesno"}]'::jsonb,
       updated_at = now()
 where code = 'UOM';
delete from public.mdx_tables where code = 'CNV';

-- A database built from the files has no rows in public.mdx_tables, so there the view is changed here.
do $do$
declare v text := pg_get_viewdef('public.mdx_rows'::regclass); w text;
begin
  if exists (select 1 from public.mdx_tables where code = 'UOM') then return; end if;
  w := replace(v, '''TO_BASE'', uom.to_base', $v$'TO_BASE', uom.to_base, 'SYMBOL', uom.symbol, 'BASE_UOM', uom.base_uom, 'CONVERSION', uom.conversion, 'SYSTEM', uom.system, 'UNECE_CODE', uom.unece_code, 'ALIASES', uom.aliases, 'DESCRIPTION', uom.description, 'UOM_NAME_TR', uom.uom_name_tr, 'UOM_NAME_FR', uom.uom_name_fr, 'UOM_NAME_ES', uom.uom_name_es, 'UOM_NAME_ZH', uom.uom_name_zh, 'UOM_NAME_DE', uom.uom_name_de, 'UOM_NAME_HI', uom.uom_name_hi, 'UOM_NAME_PT', uom.uom_name_pt, 'UOM_NAME_JA', uom.uom_name_ja, 'UOM_NAME_RU', uom.uom_name_ru, 'UOM_NAME_KO', uom.uom_name_ko$v$);
  w := regexp_replace(w, 'SELECT ''[0-9a-f-]{36}''::uuid AS table_id,\s+cnv\.tenant_id,.*?FROM md\.cnv\s+UNION ALL\s+', '');
  if w ~ 'cnv\.' or w !~ 'uom\.unece_code' then raise exception 'public.mdx_rows: the unit columns were not found'; end if;
  execute 'create or replace view public.mdx_rows as ' || w;
end $do$;

-- 2. What reads the units
create or replace view item.uom as
 select uom_code,
    uom_name as name_en,
    uom_name_ar as name_ar,
        case uom_class
            when 'Weight' then 'MASS'
            when 'Surface area' then 'AREA'
            when 'Package' then 'COUNT'
            else upper(uom_class)
        end as uom_class,
    coalesce(decimals, case when uom_class in ('Count', 'Package') then 0 else 3 end)::smallint as decimals,
    to_base as to_class_base,
    base_uom
   from md.uom u
  where tenant_id = 'a1000000-0000-0000-0000-000000000001'::uuid and coalesce(active, true);

-- Same base unit = fixed factor. A box, carton, pallet, roll, set or cone no longer counts as one piece: it needs the item's own factor.
create or replace function item.base_units_per(i item.item, u text, out num numeric, out den numeric) returns record
language plpgsql stable set search_path to 'item', 'core', 'extensions', 'pg_temp'
as $$
declare
  cu item.uom;
  cb item.uom;
begin
  den := 1;
  if u = i.base_uom then
    num := 1;
    return;
  end if;
  select factor_to_base into num from item.item_uom_conversion
   where company_uid = i.company_uid and item_code = i.item_code and alt_uom = u;
  if found then
    return;
  end if;
  select * into cu from item.uom where uom_code = u;
  select * into cb from item.uom where uom_code = i.base_uom;
  if cu.base_uom = cb.base_uom and cu.to_class_base is not null and cb.to_class_base is not null then
    num := cu.to_class_base;  den := cb.to_class_base;
  elsif i.width_m is not null and cu.uom_class = 'AREA' and cb.uom_class = 'LENGTH' then
    num := cu.to_class_base;  den := i.width_m * cb.to_class_base;   -- 1 m² = 1/width metres
  elsif i.width_m is not null and cu.uom_class = 'LENGTH' and cb.uom_class = 'AREA' then
    num := cu.to_class_base * i.width_m;  den := cb.to_class_base;
  else
    raise exception 'convert: no conversion between % and % for item %', u, i.base_uom, i.item_code using errcode = '22023';
  end if;
end;
$$;

-- Other spellings come from the list (they were written in this function before).
create or replace function item.uom_from_mdx(p text) returns text
language sql stable set search_path to 'item', 'pg_temp'
as $$
  select u.uom_code from md.uom u, (select upper(btrim(coalesce(p, ''))) t) x
   where u.tenant_id = 'a1000000-0000-0000-0000-000000000001'
     and x.t <> ''
     and (u.uom_code = x.t or x.t = any (regexp_split_to_array(upper(btrim(u.aliases)), '\s*,\s*')))
   order by u.uom_code = x.t desc, u.uom_code
   limit 1
$$;

create or replace function public.fn_master_uoms() returns table(code text, name text, uom_class text, use text, kg_per_unit numeric)
language sql stable security definer set search_path to 'public'
as $$
  select upper(btrim(r.row_key)), coalesce(r.uom_name, r.extra->>'UOM_NAME', r.row_key),
         coalesce(r.uom_class, r.extra->>'UOM_CLASS'), coalesce(r.use, r.extra->>'USE'),
         case when r.base_uom = 'KGM' then r.to_base else r.kg_per_unit end
    from md.uom r
   where upper(coalesce(case when r.active then 'Y' when not r.active then 'N' end, r.extra->>'ACTIVE','Y')) in ('Y','YES','TRUE','1')
   order by 1
$$;

-- 3. The second copy goes: TO_BASE has the kilograms of a weight unit, and a litre has no fixed weight. KG_PER_UNIT stays for units like a truck.
update md.uom set kg_per_unit = null, updated_at = now() where base_uom is not null and kg_per_unit is not null;
comment on column md.uom.kg_per_unit is 'Kilograms of one, for a unit that is not a weight, for example a truck load. A weight unit has it in TO_BASE.';
drop table md.cnv;

-- 4. The note for the in-app documentation.
select public.fn_app_change_note('Master Data', 'The Unit of Measure list now holds the standard conversions too, so the separate Conversion list is gone. New columns: symbol, base unit, how it converts, metric or US, UN/ECE code, other spellings, description, and the name in all 12 languages. A box, carton, pallet, roll, set or cone no longer counts as one piece: it needs the item''s own conversion. Logistics Managers and Portal Admins see it in Master Data.')
 where exists (select 1 from public.mdx_tables where code = 'UOM');
