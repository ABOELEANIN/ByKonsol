-- Three Master Data lists are removed: COLOR (TAG, md.tag, 6 rows), DUTY (DTY, md.dty, 171 rows) and DUTY CATEGORY (DTC, md.dtc, 60 rows).
-- The duty of an item comes from item.duty_rate. The duty category code goes too: on items (item.item.attrs X_DTC_CODE),
-- in md.mc4 and in md.irl.
set local lock_timeout = '3s';

-- The items list (ITM), the sub-categories (MC4) and the item rules (IRL) lose their column DTC_CODE.
update public.mdx_tables t
   set cols = (select jsonb_agg(c order by n) from jsonb_array_elements(t.cols) with ordinality x(c, n) where c->>'n' <> 'DTC_CODE'),
       core_sql = regexp_replace(replace(t.core_sql, $a$'X_DTC_CODE'::text, $a$, ''), $a$\(i\.attrs ->> 'X_DTC_CODE'::text\) AS dtc_code,\s+$a$, ''),
       updated_at = now()
 where t.code in ('ITM', 'MC4', 'IRL');

-- The trigger on public.mdx_tables builds the view public.mdx_rows again, without the three tables.
delete from public.mdx_tables where code in ('TAG', 'DTY', 'DTC');

-- A database built from the files has no rows in public.mdx_tables, so there the view is changed here.
do $do$
declare v text := pg_get_viewdef('public.mdx_rows'::regclass); t text;
begin
  if v !~ 'FROM md\.(tag|dty|dtc)\M' then return; end if;
  foreach t in array array['tag', 'dty', 'dtc'] loop
    v := regexp_replace(v, 'SELECT ''[0-9a-f-]{36}''::uuid AS table_id,\s+' || t || '\.tenant_id,.*?FROM md\.' || t || '\s+UNION ALL\s+', '');
  end loop;
  v := regexp_replace(v, '''DTC_CODE'', \w+\.dtc_code, ', '', 'g');
  v := regexp_replace(v, '\(i\.attrs ->> ''X_DTC_CODE''::text\) AS dtc_code,\s+', '');
  v := replace(v, '''X_DTC_CODE''::text, ', '');
  if v ~* 'md\.(tag|dty|dtc)\M|dtc_code' then raise exception 'public.mdx_rows: a table was not removed'; end if;
  execute 'create or replace view public.mdx_rows as ' || v;
end $do$;

-- The register of the lists with names in 12 languages, without TAG and DTC.
create or replace function md.name_lists() returns table(code text, base text, pre text, to_app boolean)
language sql immutable set search_path to 'pg_temp'
as $function$ values
  ('ACC', 'acc_name', 'acc_name', false),
  ('BTY', 'bty_name', 'bty_name', true),
  ('CNT', 'cnt_name', 'cnt_name', true),
  ('COO', 'coo_name', 'coo_name', true),
  ('CUR', 'cur_name', 'cur_name', true),
  ('CXD', 'cxd_name', 'cxd_name', true),
  ('DOC', 'doc_name', 'doc_name', true),
  ('EQU', 'equ_name', 'equ_name', true),
  ('FLW', 'flw_name', 'flw_name', true),
  ('HSC', 'hsc_desc', 'hsc_desc', false),
  ('INC', 'inc_name', 'inc_name', true),
  ('LOC', 'loc_name', 'loc_name', false),
  ('LTY', 'lty_name', 'lty_name', true),
  ('MC1', 'mc1_name', 'mc1_name', false),
  ('MC2', 'mc2_name', 'mc2_name', false),
  ('MC3', 'mc3_name', 'mc3_name', false),
  ('MC4', 'mc4_name', 'mc4_name', false),
  ('MOT', 'mot_name', 'mot_name', true),
  ('PAY', 'description', 'description', true),
  ('PCT', 'pct_name', 'pct_name', true),
  ('PDP', 'pdp_name', 'pdp_name', false),
  ('PDT', 'pdt_name', 'pdt_name', true),
  ('PRF', 'prf_name', 'prf_name', true),
  ('PTY', 'pty_name', 'pty_name', true),
  ('PYM', 'pym_name', 'pym_name', true),
  ('SGL', 'name_en', 'name', false),
  ('SRC', 'src_name', 'src_name', false),
  ('STY', 'sty_name', 'sty_name', true),
  ('SVC', 'svc_name', 'svc_name', true),
  ('UND', 'und_name', 'und_name', true)
$function$;


create or replace function item.itm_legacy(i item.item) returns jsonb
language sql stable set search_path to 'public', 'extensions', 'pg_temp'
as $function$
  select coalesce(i.attrs - array['X_MC3_CODE','X_MC4_CODE','X_HS_STATUS','X_UOM_WHY','X_INV_CATEGORY','X_INV_CATEGORY_NAME',
                                  'X_PUR_CATEGORY','X_PUR_SUB_CATEGORY','X_SALES_CATEGORIES','X_SALES_CATEGORY','X_CATALOG','X_BRAND','X_FAMILY','X_SUB_FAMILY'], '{}'::jsonb)
      || jsonb_strip_nulls(jsonb_build_object(
           'ITM_CODE', i.item_code, 'ITM_DESC', i.description, 'BARCODE', i.barcode,
           'MC3_CODE', i.attrs ->> 'X_MC3_CODE', 'MC4_CODE', i.attrs ->> 'X_MC4_CODE',
           'BASE_UOM', i.base_uom,
           'KGM_PER_UOM', case when i.base_uom = 'KGM' then 1 when i.base_uom = 'GRM' then 0.001 else i.net_weight_kg end,
           'HSC_CODE', nullif(item.hs_to_mdx(i.hs_code), ''),
           'HS_STATUS', i.attrs ->> 'X_HS_STATUS', 'UOM_WHY', i.attrs ->> 'X_UOM_WHY',
           'INV_CATEGORY', i.attrs ->> 'X_INV_CATEGORY', 'INV_CATEGORY_NAME', i.attrs ->> 'X_INV_CATEGORY_NAME',
           'PUR_CATEGORY', i.attrs ->> 'X_PUR_CATEGORY', 'PUR_SUB_CATEGORY', i.attrs ->> 'X_PUR_SUB_CATEGORY',
           'SALES_CATEGORIES', i.attrs ->> 'X_SALES_CATEGORIES', 'SALES_CATEGORY', i.attrs ->> 'X_SALES_CATEGORY',
           'CATALOG', i.attrs ->> 'X_CATALOG', 'BRAND', i.attrs ->> 'X_BRAND', 'FAMILY', i.attrs ->> 'X_FAMILY', 'SUB_FAMILY', i.attrs ->> 'X_SUB_FAMILY',
           'ACTIVE', case when i.status in ('ACTIVE','PHASE_OUT','PENDING_APPROVAL','DRAFT') then 'Y' else 'N' end)) $function$;

-- The codes on the items, then the column "Duty category" itself.
update item.item set attrs = attrs - 'X_DTC_CODE' where attrs ? 'X_DTC_CODE';
delete from public.organization_columns where target = 'ITM' and col_key = 'X_DTC_CODE';

set constraints all immediate;
alter table md.irl drop column dtc_code;
alter table md.mc4 drop column dtc_code;
drop table md.tag, md.dty, md.dtc;

select public.fn_app_change_note('Master Data', 'Three lists are gone from Master Data: Color (TAG), Duty (DTY) and Duty Category (DTC). The duty category code is also gone from items, sub-categories and item rules. Duty rates come from the duty table by HS code.')
 where exists (select 1 from public.mdx_tables where code = 'UOM');
