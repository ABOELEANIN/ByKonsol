-- People without an active account: signed in but unknown to the app, switched off, or removed. For them every "who am I"
-- answer is null, and a check like "if role not in (...)" lets null through. The functions test asks with B's ids; here
-- they ask with an id that nobody has, by tax number, and for the shipment of B with C as the new party.
create function test.tax(t text) returns text language sql immutable as $$ select substr(test.org(t), 3) $$;

create table test.unknown_calls as
  select id, fn, 'an id that nobody has' as what, replace(sql, test.u('B')::text, md5('nobody')::uuid::text) as sql from test.calls where variant = 'B arguments'
  union all select 'public.fn_stakeholder_lookup'::regproc, 'fn_stakeholder_lookup(text,text)', 'tax number',
    format('select string_agg(x::text, '' '') from public.fn_stakeholder_lookup(%L, ''EG'') x', test.tax('B'))
  union all select 'public.fn_stakeholder_create_or_link_for'::regproc, 'fn_stakeholder_create_or_link_for(uuid,text,text,text,text)', 'tax number',
    format('select string_agg(x::text, '' '') from public.fn_stakeholder_create_or_link_for(null, %L, ''x'', ''OTHER'', ''EG'') x', test.tax('B'))
  union all select 'public.fn_shipment_add_party'::regproc, 'fn_shipment_add_party(uuid,uuid)', 'another party',
    format('select public.fn_shipment_add_party(%L, %L)::text', test.u('B'), test.u('C'));
grant select on test.unknown_calls to public;
create table test.unknown_answers (persona text, fn text, what text, code text, msg text, answer text, touched text);
grant insert, select on test.unknown_answers to public;
do $$
declare p text; c record; r text[];
begin
  foreach p in array array['no_account', 'inactive_user', 'removed_user', 'manager'] loop
    perform test.sign_in(p);
    execute 'set local role authenticated';
    execute 'set local search_path = public, extensions';
    for c in select * from test.unknown_calls where has_function_privilege(id, 'execute') and (p <> 'manager' or what = 'tax number') loop
      r := test.call(c.sql);
      insert into test.unknown_answers values (p, c.fn, c.what, r[1], r[2], r[3], r[4]);
    end loop;
    reset role;
    reset search_path;
  end loop;
end $$;

insert into test.result
  select distinct on (persona, fn) persona, 'function', fn, 'read', what || ': ' || left(answer, 200) from test.unknown_answers
  where persona <> 'manager' and answer ~ 'LEAK_B_';
insert into test.result
  select distinct on (persona, fn) persona, 'function', fn, 'change', what || ': ' || touched from test.unknown_answers
  where persona <> 'manager' and touched <> '';
insert into test.id_problem
  select 'WITHOUT ACCOUNT: the manager finds nobody by tax number, the test asks wrongly'
  where not exists (select 1 from test.unknown_answers where persona = 'manager' and fn ~ 'fn_stakeholder_lookup' and answer ~ 'LEAK_B');
