-- Regenerates docs/data/dictionary.md: run with psql -At (or the Supabase SQL editor) and paste the output.
-- Reads table and column descriptions (COMMENT ON) from the live catalog. Read-only.
with t as (
  select n.nspname s, c.relname t, c.oid, case c.relkind when 'v' then 'view' else 'table' end kind,
         coalesce(obj_description(c.oid, 'pg_class'), '') d
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname in ('core', 'goods_services', 'ops', 'cst', 'md', 'intel', 'public', 'audit')
    and c.relkind in ('r', 'p', 'v') and not c.relispartition
)
select string_agg(line, E'\n' order by s, t, ord) from (
  select s, t, 0 ord, format(E'\n### %s.%s (%s)\n\n%s\n\n| Column | Type | Description |\n| --- | --- | --- |', s, t, kind, d) line from t
  union all
  select t.s, t.t, a.attnum, format('| %s | %s | %s |', a.attname, format_type(a.atttypid, a.atttypmod), coalesce(col_description(t.oid, a.attnum), ''))
  from t join pg_attribute a on a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped
) x;
