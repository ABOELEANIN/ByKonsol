-- Coverage per process, then every check that failed. Fails when a check failed or a process is covered less than agreed.
\set coverage `grep -vE '^(#|$)' tests/db/process/coverage.txt`
\pset tuples_only on
\pset format unaligned
\o
select pg_stat_force_next_flush();
create table t.coverage as
select area, minimum, count(p.oid) as functions, count(s.calls) filter (where s.calls > 0) as run,
  string_agg(p.proname, ', ' order by p.proname) filter (where coalesce(s.calls, 0) = 0) as not_run
from (select trim(split_part(l, '|', 1)) area, split_part(l, '|', 2)::int minimum, trim(regexp_replace(l, '^[^|]*\|[^|]*\|', '')) pattern
      from regexp_split_to_table(:'coverage', E'\n') l) c
join pg_proc p on p.pronamespace::regnamespace::text || '.' || p.proname ~ c.pattern
left join pg_stat_user_functions s on s.funcid = p.oid
group by 1, 2;
select format('%s: %s of %s functions run (%s%%, at least %s%%). Not run: %s', area, run, functions, 100 * run / functions, minimum, coalesce(not_run, 'none')) from t.coverage order by 1;
select count(*) || ' checks, ' || count(*) filter (where not ok) || ' failed.' from t.checks;
select format('FAILED (%s): %s: %s', area, what, detail) from t.checks where not ok order by n;
do $$ begin
  if exists (select 1 from t.checks where not ok) then raise exception 'A business process does not work as described. See the list above.'; end if;
  if exists (select 1 from t.coverage where 100 * run / functions < minimum) then raise exception 'Too few functions are tested. See the coverage above.'; end if;
end $$;
