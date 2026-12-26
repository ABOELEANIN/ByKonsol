-- What a move of the database did to its rows. Used by test-upgrade.sh, on throw-away databases only.
-- upg.fn_take('before') writes every row of every table of the app down; upg.fn_changes('before') compares them with the rows of now.
create schema if not exists upg;
create table if not exists upg.row_copy (copy text, tbl text, key text, r jsonb);
create index if not exists row_copy_ix on upg.row_copy (copy, tbl, key);
create or replace function upg.tables() returns table (tbl text, keys text[]) language sql stable as $$
  select format('%I.%I', n.nspname, c.relname), (select array_agg(a.attname::text order by a.attnum) from pg_index i join pg_attribute a on a.attrelid = c.oid and a.attnum = any (i.indkey) where i.indrelid = c.oid and i.indisprimary)
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where c.relkind in ('r', 'p') and not c.relispartition and n.nspname not like 'pg\_%'
    and n.nspname not in ('information_schema', 'upg', 't', 'cron', 'net', 'vault', 'extensions', 'graphql', 'realtime')
$$;
create or replace function upg.fn_take(p_copy text) returns bigint language plpgsql as $$
declare x record; n bigint := 0; m bigint;
begin
  delete from upg.row_copy where copy = p_copy;
  for x in select * from upg.tables() loop
    -- a table without a key: the whole row is its key, and equal rows are numbered
    execute format('insert into upg.row_copy select %L, %L, %s, to_jsonb(q) - %L from (select z.*, row_number() over (partition by to_jsonb(z)) as upg_nr from %s z) q',
      p_copy, x.tbl, case when x.keys is null then 'md5((to_jsonb(q) - ''upg_nr'')::text) || ''/'' || q.upg_nr' else (select string_agg(format('coalesce(q.%I::text, '''')', k), ' || ''/'' || ') from unnest(x.keys) k) end, 'upg_nr', x.tbl);
    get diagnostics m = row_count;
    n := n + m;
  end loop;
  analyze upg.row_copy;
  return n;
end $$;
-- For each table: rows before and now, and how many went, came or have another value in a column that was there before
create or replace function upg.fn_changes(a text, b text) returns table (tbl text, rows_before bigint, rows_now bigint, gone bigint, came bigint, changed bigint, columns text) language sql stable as $$
  with j as (select coalesce(o.tbl, w.tbl) as tbl, o.r as o, w.r as w from (select * from upg.row_copy where copy = a) o full join (select * from upg.row_copy where copy = b) w on w.tbl = o.tbl and w.key = o.key),
  d as (select j.tbl, j.o is not null as was, j.w is not null as is_now, case when j.o is null or j.w is null or j.o = j.w then '{}' else (select array_agg(e.key order by e.key) from jsonb_each(j.o) e where j.w -> e.key is distinct from e.value) end as cols from j)
  select d.tbl, count(*) filter (where was), count(*) filter (where is_now), count(*) filter (where was and not is_now), count(*) filter (where is_now and not was), count(*) filter (where cols <> '{}'), (select string_agg(distinct c, ', ') from d e, unnest(e.cols) c where e.tbl = d.tbl)
  from d group by d.tbl
$$;
