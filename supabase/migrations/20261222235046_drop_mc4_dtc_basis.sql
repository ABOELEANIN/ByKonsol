-- md.mc4.dtc_basis said how the duty category of a sub-category was picked. The duty categories are gone, so it goes too.
set local lock_timeout = '3s';

-- The trigger on public.mdx_tables builds the view public.mdx_rows again, without the column.
update public.mdx_tables t
   set cols = (select jsonb_agg(c order by n) from jsonb_array_elements(t.cols) with ordinality x(c, n) where c->>'n' <> 'DTC_BASIS'),
       updated_at = now()
 where t.code = 'MC4';

-- A database built from the files has no rows in public.mdx_tables, so there the view is changed here.
do $do$
declare v text := pg_get_viewdef('public.mdx_rows'::regclass);
begin
  if v !~ 'dtc_basis' then return; end if;
  v := regexp_replace(v, ', ''DTC_BASIS'', mc4\.dtc_basis', '');
  if v ~* 'dtc_basis' then raise exception 'public.mdx_rows: dtc_basis was not removed'; end if;
  execute 'create or replace view public.mdx_rows as ' || v;
end $do$;

set constraints all immediate;
alter table md.mc4 drop column dtc_basis;

select public.fn_app_change_note('Master Data', 'The column DTC_BASIS is gone from the item sub-categories (MC4). It explained the duty category, which no longer exists.')
 where exists (select 1 from public.mdx_tables where code = 'UOM');
