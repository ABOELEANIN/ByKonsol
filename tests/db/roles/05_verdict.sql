-- Compares the map of rights with rights.txt, and proves that the test still sees something.
create table test.lines as
select format('%s | %s | %s', action, object, string_agg(i.letter, '' order by i.n)) as line, action, object
from test.rights r join test.identity i on i.n = r.n where r.outcome = 'yes' group by 2, 3;
\pset tuples_only on
\pset format unaligned
\if :update
  \o tests/db/roles/rights.txt
  \qecho '# Who may do what with the rows of organization A. Made by the test: npm run test:roles -- --update'
  \qecho '# S Super Admin, L Logistics Manager, D Department Manager, I Internal user, X eXternal partner, O inactive (switched Off), U Unassigned user'
  \qecho '# read, add, change, delete: the table. run: the function changed a row of A for this person.'
  \qecho '# A changed line is a changed right: say in the pull request why it is right.'
  select line from test.lines order by action, object collate "C";
  \o
\endif
create table test.expected (line text);
\set rights `grep -vE '^(#|$)' tests/db/roles/rights.txt`
insert into test.expected select * from regexp_split_to_table(:'rights', E'\n');
create view test.role_problem as
select 'CHANGED RIGHT, now: ' || line as problem, split_part(line, ' | ', 2) as object from test.lines where line not in (select line from test.expected)
union all select 'CHANGED RIGHT, was: ' || line, split_part(line, ' | ', 2) from test.expected where line not in (select line from test.lines)
-- whatever rights.txt says: a partner or a switched-off person never writes in the tables of A, an unassigned person neither
union all select 'NEVER ALLOWED: ' || i.name || ' can ' || r.action || ' ' || r.object, r.object from test.rights r join test.identity i on i.n = r.n
  where r.kind = 'table' and r.outcome = 'yes' and r.action <> 'read' and i.letter in ('X', 'O', 'U')
union all select 'TEST BROKEN: ' || i.name || ' reads only ' || count(r.n) || ' tables', '' from test.identity i
  left join test.rights r on r.n = i.n and r.action = 'read' and r.outcome = 'yes' where i.letter not in ('X', 'O') group by i.name having count(r.n) < 100;
select problem from test.role_problem order by object, problem;
select count(*) || ' table rights and ' || (select count(*) from test.calls_a) || ' functions tried as 7 kinds of people; ' || (select count(*) from test.role_problem) || ' problems.'
from test.rights where kind = 'table';
do $$ begin if exists (select 1 from test.role_problem) then raise exception 'The rights inside an organization are not as agreed. See the list above.'; end if; end $$;
