-- Four tables are removed.
-- public.items, public.shipment_step_data and public.rate_comparisons were empty and nothing filled them.
-- md.prc (Master Data list PARTNER COUNTRIES) was a copy: each partner and country in it is also in core.org_locations.
set local lock_timeout = '3s';

-- The two functions that still named them.
do $do$
declare d text; n text;
begin
  d := pg_get_functiondef('public.fn_learn_outcome(uuid, bigint)'::regprocedure);
  n := regexp_replace(d, ' union all\s+select ''lsp'', q\.lsp_id, ''carrier'' from rate_comparisons rc join quotations q on q\.id = rc\.selected_quotation_id\s+where rc\.shipment_id = s\.id', '');
  if n = d or n ~ 'rate_comparisons' then raise exception 'public.fn_learn_outcome: not changed'; end if;
  execute n;

  d := pg_get_functiondef('public.fn_partner_tree(uuid, text)'::regprocedure);
  n := regexp_replace(d, '\n    ''countries'', coalesce\([^\n]*\n[^\n]*x\.code = ''PRC''\)[^\n]*', '');
  if n = d or n ~ 'PRC' then raise exception 'public.fn_partner_tree: not changed'; end if;
  execute n;
end $do$;

-- Partner branches keep their column PRC_CODE, but it no longer points to a list.
update public.mdx_tables t
   set cols = (select jsonb_agg(case when c->>'ref' = 'PRC' then c - 'ref' else c end order by n) from jsonb_array_elements(t.cols) with ordinality x(c, n)),
       updated_at = now()
 where t.cols @> '[{"ref": "PRC"}]';

-- The trigger on public.mdx_tables builds the view public.mdx_rows again, without the list.
delete from public.mdx_tables where code = 'PRC';

-- A database built from the files has no rows in public.mdx_tables, so there the view is changed here.
do $do$
declare v text := pg_get_viewdef('public.mdx_rows'::regclass);
begin
  if v !~ 'FROM md\.prc\M' then return; end if;
  v := regexp_replace(v, 'SELECT ''[0-9a-f-]{36}''::uuid AS table_id,\s+prc\.tenant_id,.*?FROM md\.prc\s+UNION ALL\s+', '');
  if v ~ 'md\.prc\M' then raise exception 'public.mdx_rows: md.prc was not removed'; end if;
  execute 'create or replace view public.mdx_rows as ' || v;
end $do$;

set constraints all immediate;
drop table public.items, public.shipment_step_data, public.rate_comparisons, md.prc;

select public.fn_app_change_note('Master Data', 'The list Partner Countries (PRC) is gone from Master Data. The countries of a partner are in its branches. Three empty tables that no screen used are gone too.')
 where exists (select 1 from public.mdx_tables where code = 'UOM');
