-- Every person calls every function they may call, with B's uuid, B's organization number and B's texts as arguments, and
-- with no arguments. A gap is an answer that contains LEAK_B, or a call that changes a row of B.
-- Triggers and foreign keys are on, as in real life. Every call is undone.
create function test.watch() returns trigger language plpgsql security definer as $$
declare j text := concat(to_jsonb(old)::text, to_jsonb(new)::text);
begin
  if j ~ ('LEAK_B|' || test.u('B') || '|' || test.org('B')) then
    perform set_config('test.touched', concat_ws(' ', nullif(current_setting('test.touched', true), ''), tg_op || ' ' || tg_relid::regclass), true);
  end if;
  return null;
end $$;
do $$
declare t regclass;
begin
  for t in select distinct tab from test.seeded loop
    execute format('create trigger zzz_test_watch after insert or update or delete on %s for each row execute function test.watch()', t);
  end loop;
end $$;

create function test.arg(name text, typ oid) returns text language sql stable as $$
  select case
    when typ = 'uuid'::regtype then quote_literal(test.u('B')) || '::uuid'
    when typ = 'uuid[]'::regtype then quote_literal('{' || test.u('B') || '}') || '::uuid[]'
    when format_type(typ, null) = 'core.org_uid' then quote_literal(test.org('B')) || '::core.org_uid'
    when typ = 'text'::regtype and name ~ '(uid|company|org|partner)' then quote_literal(test.org('B')) || '::text'
    when typ = 'text'::regtype then quote_literal('LEAK_B') || '::text'
    when typ = 'jsonb'::regtype then quote_literal(json_build_object('id', test.u('B'), 'tenant_id', test.u('B'), 'organization_id', test.u('B'), 'organization_uid', test.org('B'), 'name', 'x')) || '::jsonb'
    when typ in ('integer'::regtype, 'bigint'::regtype) then '900002::' || format_type(typ, null)
    when typ in ('numeric'::regtype, 'smallint'::regtype) then '2::' || format_type(typ, null)
    when typ = 'boolean'::regtype then 'true'
    else 'null::' || format_type(typ, null) end
$$;

create table test.calls (id oid, fn text, variant text, sql text);
insert into test.calls
select p.oid, p.oid::regprocedure::text, v,
  format('select %L || coalesce(left(string_agg(x::text, '' ''), 2000000), '''') from (select x from %s(%s) x limit 3000) y', '', p.oid::regproc,
    (select string_agg(case v when 'text arguments empty' then case when t in ('text'::regtype, 'jsonb'::regtype) then 'null::' || format_type(t, null) else test.arg(coalesce(p.proargnames[o], ''), t) end
      else test.arg(coalesce(p.proargnames[o], ''), t) end, ', ' order by o)
     from unnest(p.proargtypes::oid[]) with ordinality a (t, o)))
from pg_proc p join pg_namespace n on n.oid = p.pronamespace, unnest(array['B arguments', 'text arguments empty']) v
where n.nspname in ('public', 'core', 'goods_services', 'ops', 'cst', 'audit', 'intel', 'md') and p.prokind = 'f'
  and p.prorettype not in ('trigger'::regtype, 'event_trigger'::regtype)
  and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
  and (v = 'B arguments' or p.proargtypes::oid[] && array['text'::regtype::oid, 'jsonb'::regtype::oid]);
grant select on test.calls to public;

create function test.call(sql text) returns text[] language plpgsql as $$
declare answer text; msg text; code text; touched text;
begin
  perform set_config('test.touched', '', true);
  begin
    execute sql into answer;
    touched := current_setting('test.touched', true);
    raise exception using errcode = 'ZZ999', message = 'undo';
  exception when others then
    get stacked diagnostics code = returned_sqlstate, msg = message_text;
    return array[code, msg, answer, touched];
  end;
end $$;

create table test.reached (persona text, fn text, code text, msg text);
grant insert, select on test.reached to public;
do $$
declare p record; c record; r text[]; again text[]; own boolean;
begin
  for p in select persona from test.people where persona <> 'portal_admin' order by 1 loop
    perform test.sign_in(p.persona);
    own := p.persona in ('removed_user', 'inactive_user');
    execute 'set local role ' || case p.persona when 'visitor' then 'anon' else 'authenticated' end;
    execute 'set local search_path = public, extensions';
    for c in select * from test.calls where has_function_privilege(id, 'execute') loop
      r := test.call(c.sql);
      insert into test.reached values (p.persona, c.fn, r[1], left(r[2], 200));
      if r[3] ~ 'LEAK_B_' or r[2] ~ 'LEAK_B_' then insert into test.result values (p.persona, 'function', c.fn, 'read', left(coalesce(substring(r[3] from '.{0,40}LEAK_B_.{0,60}'), r[2]), 200)); end if;
      if r[4] <> '' then insert into test.result values (p.persona, 'function', c.fn, 'change', left(r[4], 200)); end if;
      if own then
        r := test.call(replace(replace(replace(c.sql, test.u('B')::text, test.u('A')::text), test.org('B'), test.org('A')), 'LEAK_B', 'LEAK_A'));
        if r[3] ~ 'LEAK_A_' then insert into test.result values (p.persona, 'function', c.fn, 'read old company', left(substring(r[3] from '.{0,40}LEAK_A_.{0,60}'), 200)); end if;
      end if;
    end loop;
    reset role;
    reset search_path;
  end loop;
end $$;
