-- Compares the results with reviewed.txt and proves that the test itself still works. Lists every problem, then fails.
create table test.reviewed (action text, object text, audience text, why text, primary key (action, object));
\set reviewed `grep -vE '^(#|$)' tests/db/tenant/reviewed.txt`
insert into test.reviewed
select trim(split_part(l, '|', 1)), trim(split_part(l, '|', 2)), trim(split_part(l, '|', 3)), trim(split_part(l, '|', 4))
from regexp_split_to_table(:'reviewed', E'\n') l;

create view test.found as
select action, object, max(w) as width, string_agg(distinct persona, ', ' order by persona) as people
from (
  select action, object, persona, case persona when 'visitor' then 4 when 'admin_as_manager' then 1
    when 'no_account' then 3 when 'inactive_user' then 3 when 'removed_user' then 3 else 2 end as w
  from test.result where persona <> 'portal_admin') x
group by 1, 2;

create view test.problem as
select 'GAP: ' || f.people || ' can ' || f.action || ' ' || f.object || coalesce(' (reviewed only for: ' || r.audience || ')', '') as problem
from test.found f
left join test.reviewed r on r.object = f.object
  and (r.action = f.action or (f.action = 'read old company' and r.action = 'read'))
where r.object is null or f.width > array_position(array['admin', 'member', 'account', 'visitor'], r.audience)
union all
select 'OUT OF DATE in reviewed.txt: ' || r.action || ' | ' || r.object
from test.reviewed r where current_setting('test.empty_links', true) is distinct from 'on' and r.why not like 'second pass: %'
  and not exists (select 1 from test.found f where f.action = r.action and f.object = r.object)
union all
select 'NO REASON in reviewed.txt: ' || object from test.reviewed where why = '' or audience not in ('admin', 'member', 'account', 'visitor')
union all
-- the test must be able to see something: people see their own rows, and a portal admin sees everybody's
select 'TEST BROKEN: ' || p || ' sees only ' || n || ' tables with own rows'
from (select p, (select count(*) from test.own_rows o where o.persona = p) n
      from unnest(array['manager', 'company_admin', 'internal_user', 'director', 'admin_as_manager']) p) x where n < 100
union all
select 'TEST BROKEN: the portal admin does not see other organizations'
where (select count(*) from test.result where persona = 'portal_admin' and action = 'read') < 100
union all
select 'NOT TESTED: no sample row for ' || tab || ': ' || why from test.not_seeded
union all
select problem from test.id_problem;

\pset tuples_only on
\pset format unaligned
select problem from test.problem order by 1;
select count(*) || ' tables and ' || (select count(distinct fn) from test.reached) || ' functions tried as ' ||
  (select count(*) from test.people) || ' kinds of people; ' || (select count(*) from test.problem) || ' problems.'
from (select distinct tab from test.seeded) x;
do $$ begin if exists (select 1 from test.problem) then raise exception 'The tenant access test failed. See the list above.'; end if; end $$;
