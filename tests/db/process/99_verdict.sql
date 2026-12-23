-- Coverage per process, then every check that failed. Fails when a check failed or a process is covered less than agreed.
\set coverage `grep -vE '^(#|$)' tests/db/process/coverage.txt`
\set matrix `grep -vE '^(#|$)' tests/db/process/matrix.txt`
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
-- the operations: every one has all eight cases, and every named check exists
create table t.matrix as
select trim(split_part(l, '|', 1)) operation, trim(split_part(l, '|', 2)) kind, trim(split_part(l, '|', 3)) proof from regexp_split_to_table(:'matrix', E'\n') l;
select t.ok('operations', operation || ': misses ' || kind, false, 'add it to matrix.txt')
from (select distinct operation from t.matrix) o cross join unnest(array['works', 'wrong input', 'no right', 'two at once', 'again', 'breaks off halfway', 'works afterwards', 'history']) kind
where not exists (select 1 from t.matrix m where m.operation = o.operation and m.kind = kind.kind);
select t.ok('operations', m.operation || ', ' || m.kind, count(c.n) > 0 and bool_and(c.ok), 'no such check, or it failed: ' || m.proof)
from t.matrix m left join t.checks c on c.area || ': ' || c.what = m.proof group by m.operation, m.kind, m.proof;
select format('%s operations, %s of %s cases proven.', count(distinct operation), count(*) filter (where c.ok), count(*))
from t.matrix m join t.checks c on c.area = 'operations' and c.what = m.operation || ', ' || m.kind;
select count(*) || ' checks, ' || count(*) filter (where not ok) || ' failed.' from t.checks;
select format('FAILED (%s): %s: %s', area, what, detail) from t.checks where not ok order by n;
do $$ begin
  if exists (select 1 from t.checks where not ok) then raise exception 'A business process does not work as described. See the list above.'; end if;
  if exists (select 1 from t.coverage where 100 * run / functions < minimum) then raise exception 'Too few functions are tested. See the coverage above.'; end if;
end $$;
