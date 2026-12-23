-- People are found by the number of their ID card or passport. The rows of B hold LEAK_B texts, which never equal a number
-- that somebody types, so here B's people get real-looking (invented) numbers, and everybody asks for them.
-- Outside the own organizations the answer may only be that the number is in use, never whose it is.
set session_replication_role = replica;
create table test.person_id (t text, what text, number text, primary key (t, what));
insert into test.person_id values
  ('A', 'person', '29001010100018'), ('B', 'person', '29102020200026'), ('C', 'person', '29203030300034'),
  ('A', 'passport', 'A10000018'), ('B', 'passport', 'A20000026'), ('C', 'passport', 'A30000034'),
  ('A', 'invite', '29304040400042'), ('B', 'invite', '29405050500050'), ('C', 'invite', '29506060600068');
grant select on test.person_id to public;
create function test.number(tt text, w text) returns text language sql stable as $$ select number from test.person_id where t = tt and what = w $$;

delete from public.users where full_name ~ '^LEAK_[ABC]_';
insert into public.users (id, tenant_id, role, full_name, email, portal_role, nationality, national_id, passport_number)
  select md5('holder ' || t)::uuid, test.u(t), 'OPERATOR', 'LEAK_' || t || '_holder', 'holder.' || t || '@example.com', 'stakeholder_user', 'EG',
    test.number(t, 'person'), test.number(t, 'passport') from unnest(array['A', 'B', 'C']) t;
delete from public.portal_invites where full_name ~ '^LEAK_[ABC]_';
insert into public.portal_invites (full_name, organization_id, portal_role, nationality, national_id)
  select 'LEAK_' || t || '_invited', test.u(t), 'stakeholder_user', 'EG', test.number(t, 'invite') from unnest(array['A', 'B', 'C']) t;
set session_replication_role = origin;

-- Every function that takes such a number, also a new one: the argument is recognized by its name.
create table test.id_calls as
select p.oid as id, p.oid::regprocedure::text as fn, n.t, n.what,
  format('select string_agg(x::text, '' '') from %s(%s) x', p.oid::regproc,
    (select string_agg(case
        when name ~ 'country|nationality' then quote_literal('EG')
        when name ~ 'id_type' then quote_literal(case n.what when 'passport' then 'PASSPORT' else 'NATIONAL_ID' end)
        when name ~ 'passport' then case when n.what = 'passport' then quote_literal(n.number) else 'null' end
        when name ~ 'national_id' then case when n.what <> 'passport' then quote_literal(n.number) else 'null' end
        when name ~ 'id_number' then quote_literal(n.number)
        when name ~ 'except' then 'null'
        when typ = 'uuid'::regtype and name ~ 'user' then quote_literal(md5('person internal_user')::uuid)
        when typ = 'uuid'::regtype then quote_literal(test.u('A'))
        when typ = 'text'::regtype then quote_literal('Somebody')
        else 'null' end || '::' || format_type(typ, null), ', ' order by o)
     from (select coalesce(p.proargnames[o], '') as name, typ, o from unnest(p.proargtypes::oid[]) with ordinality a (typ, o)) x)) as sql
from pg_proc p join pg_namespace s on s.oid = p.pronamespace, test.person_id n
where s.nspname in ('public', 'core', 'goods_services', 'ops', 'cst', 'audit', 'intel', 'md') and p.prokind = 'f'
  and exists (select 1 from unnest(p.proargnames[1:p.pronargs]) a where a ~ '(national_id|passport|id_number)');
grant select on test.id_calls to public;

create table test.id_answers (persona text, fn text, t text, what text, answer text);
grant insert, select on test.id_answers to public;
do $$
declare p record; c record; r text[];
begin
  for p in select persona from test.people order by 1 loop
    perform test.sign_in(p.persona);
    execute 'set local role ' || case p.persona when 'visitor' then 'anon' else 'authenticated' end;
    for c in select * from test.id_calls where has_function_privilege(id, 'execute') loop
      r := test.call(c.sql);
      -- a refusal ("This ID already belongs to ...") is an answer too
      insert into test.id_answers values (p.persona, c.fn, c.t, c.what, coalesce(r[3], case when r[1] <> 'ZZ999' then r[2] end));
    end loop;
    reset role;
  end loop;
end $$;

insert into test.result
  select distinct on (persona, fn) persona, 'function', fn, 'read', left(answer, 200) from test.id_answers
  where persona <> 'portal_admin' and answer ~ 'LEAK_B'
    or persona in ('manager', 'admin_as_manager') and answer ~ 'LEAK_C';

-- What has to keep working, so that nobody gets a second account: the number is reported as used, and inside the own
-- organizations with the name.
create table test.id_problem as
select format('PERSON ID: %s asks for the %s number of %s and gets "%s"', w.persona, a.what, a.t, coalesce(a.answer, 'nothing')) as problem
from (values ('manager', '{A}'::text[]), ('admin_as_manager', '{A}'), ('director', '{A,C}'), ('portal_admin', '{A,B,C}')) w (persona, named)
join test.id_answers a on a.persona = w.persona and a.fn ~ 'fn_person_id_owner'
where a.answer is null or (a.answer ~ ('LEAK_' || a.t)) <> (a.t = any (w.named));
insert into test.id_problem select 'PERSON ID: not every kind of person asked' where (select count(*) from test.id_answers where fn ~ 'fn_person_id_owner'
  and persona in ('manager', 'admin_as_manager', 'director', 'portal_admin')) <> 36;
