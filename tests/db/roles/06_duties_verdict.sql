-- Every scenario whose answer is not the intended one, and every refusal that is not a refusal but a broken test.
create view t.duty_problem as
select format('%s: %s: %s %s (%s)', d.area, d.what, w.name, case when left(r.answer, 1) = 'y' then 'CAN, but must not' else 'CANNOT, but must' end, r.answer) as problem, d.n
from t.duty d join t.duty_result r on r.duty = d.n join t.who w on w.n = r.who where left(r.answer, 1) <> substr(d.may, w.n, 1)
union all
select format('%s: %s: BROKEN TEST for %s: %s', d.area, d.what, w.name, r.answer), d.n
from t.duty d join t.duty_result r on r.duty = d.n join t.who w on w.n = r.who where r.answer !~ '^(y|n: (42501|P0001|nothing))';
\pset tuples_only on
\pset format unaligned
\o
select problem from t.duty_problem order by n, 1;
select count(*) || ' scenarios of allowed and refused work; ' || (select count(*) from t.duty_problem) || ' problems.' from t.duty_result;
do $$ begin if exists (select 1 from t.duty_problem) then raise exception 'Somebody may do too much or too little. See the list above.'; end if; end $$;
