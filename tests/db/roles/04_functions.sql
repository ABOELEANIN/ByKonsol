-- Which functions change rows of organization A, for whom. Every person calls every function they may call with A's ids.
create function test.watch_a() returns trigger language plpgsql security definer as $$
begin
  if concat(to_jsonb(old)::text, to_jsonb(new)::text) ~ ('LEAK_A|' || test.u('A') || '|' || test.org('A')) then perform set_config('test.touched', 'yes', true); end if;
  return null;
end $$;
do $$
declare t regclass;
begin
  for t in select distinct tab from test.seeded loop
    execute format('create trigger zzz_test_watch after insert or update or delete on %s for each row execute function test.watch_a()', t);
  end loop;
end $$;

create function test.arg_a(name text, typ oid) returns text language sql stable as $$
  select case
    when typ = 'uuid'::regtype then quote_literal(test.u('A')) || '::uuid'
    when typ = 'uuid[]'::regtype then quote_literal('{' || test.u('A') || '}') || '::uuid[]'
    when format_type(typ, null) = 'core.org_uid' then quote_literal(test.org('A')) || '::core.org_uid'
    when typ = 'text'::regtype and name ~ '(uid|company|org|partner)' then quote_literal(test.org('A')) || '::text'
    when typ = 'text'::regtype and name = 'p_order' then quote_literal('LEAK_A_order_no') || '::text'
    when typ = 'text'::regtype and name = 'p_mode' then quote_literal('OFCL') || '::text'
    when typ = 'text'::regtype then quote_literal('LEAK_A') || '::text'
    when typ = 'jsonb'::regtype then quote_literal(json_build_object('id', test.u('A'), 'tenant_id', test.u('A'), 'organization_id', test.u('A'), 'organization_uid', test.org('A'), 'name', 'x')) || '::jsonb'
    when typ in ('integer'::regtype, 'bigint'::regtype) then '900001::' || format_type(typ, null)
    when typ in ('numeric'::regtype, 'smallint'::regtype) then '1::' || format_type(typ, null)
    when typ = 'boolean'::regtype then 'true'
    else 'null::' || format_type(typ, null) end
$$;
create table test.calls_a as
select p.oid as id, p.oid::regprocedure::text as fn, format('select count(*) from %s(%s) x', p.oid::regproc,
  (select string_agg(test.arg_a(coalesce(p.proargnames[o], ''), t), ', ' order by o) from unnest(p.proargtypes::oid[]) with ordinality a (t, o))) as sql
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname in ('public', 'core', 'goods_services', 'ops', 'cst', 'audit', 'intel', 'md') and p.prokind = 'f' and p.provolatile = 'v'
  and p.prorettype not in ('trigger'::regtype, 'event_trigger'::regtype)
  and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e');
grant select on test.calls_a to public;

create function test.changes_a(sql text) returns boolean language plpgsql as $$
declare touched text; code text;
begin
  perform set_config('test.touched', '', true);
  begin
    execute sql;
    touched := current_setting('test.touched', true);
    raise exception using errcode = 'ZZ999';
  exception when others then
    get stacked diagnostics code = returned_sqlstate;
    return code = 'ZZ999' and coalesce(touched, '') <> '';
  end;
end $$;
do $$
declare p record; c record;
begin
  for p in select * from test.identity order by n loop
    perform test.sign_in_as(p.id);
    set local role authenticated;
    set local search_path = public, extensions;
    for c in select * from test.calls_a where has_function_privilege(id, 'execute') loop
      if test.changes_a(c.sql) then insert into test.rights values ('function', c.fn, 'run', p.n, 'yes'); end if;
    end loop;
    reset role;
    reset search_path;
  end loop;
end $$;
