-- Every person tries to read, change, delete, add and take over the rows of B, table by table, with only row level
-- security and the granted rights in the way (triggers off, so nothing else can hide a gap).
create table test.result (persona text, area text, object text, action text, detail text);
grant insert, select on test.result to public;

create function test.sign_in(p text) returns void language plpgsql as $$
declare u uuid := (select id from test.people where persona = p);
begin
  perform set_config('byk.ctx', '', false);
  perform set_config('request.jwt.claims', case when p = 'visitor' then '{"role": "anon"}'
    else json_build_object('sub', coalesce(u, md5('person ' || p)::uuid), 'role', 'authenticated', 'aal', 'aal2')::text end, false);
end $$;

-- Runs one statement, always undone. Returns the number of rows it reached, or the error code.
create function test.attempt(sql text) returns text language plpgsql as $$
declare n bigint; code text; msg text;
begin
  begin
    if sql ~ '^select' then execute sql into n; else execute sql; get diagnostics n = row_count; end if;
    raise exception using errcode = 'ZZ999', message = n::text;
  exception when others then
    get stacked diagnostics code = returned_sqlstate, msg = message_text;
    return case when code = 'ZZ999' then msg else code end;
  end;
end $$;

-- The statements, prepared before signing in. An insert or take-over that fails only on a duplicate key (23505) got past
-- row level security, so it counts as reached.
create table test.attempts (area text, object text, action text, sql text, own boolean);
do $$
declare s record; cols text; vals text; dst text;
begin
  for s in select x.*, n.nspname from test.seeded x join pg_class c on c.oid = x.tab join pg_namespace n on n.oid = c.relnamespace loop
    insert into test.attempts values (s.nspname, s.tab::text, 'read', format('select count(*) from %s where %s', s.tab, test.row_where(s.tab, s.row_ctid)), s.t = 'A');
    if s.t = 'B' then
      select quote_ident(attname) into dst from pg_attribute where attrelid = s.tab and attnum > 0 and not attisdropped and attgenerated = '' and attidentity <> 'a' and test.usable(s.tab, attname, 'update') order by attnum limit 1;
      select string_agg(format('coalesce(quote_literal(%I::text), ''null'')', attname), ' || '','' || ' order by attnum),
        string_agg(quote_ident(attname), ',' order by attnum) into vals, cols from pg_attribute
        where attrelid = s.tab and attnum > 0 and not attisdropped and attgenerated = '' and test.usable(s.tab, attname, 'insert');
      execute format('select %s from %s where ctid = %L', vals, s.tab, s.row_ctid) into vals;
      insert into test.attempts values
        (s.nspname, s.tab::text, 'change', format('update %s set %s = %2$s where %s', s.tab, dst, test.row_where(s.tab, s.row_ctid)), false),
        (s.nspname, s.tab::text, 'delete', format('delete from %s where %s', s.tab, test.row_where(s.tab, s.row_ctid)), false),
        (s.nspname, s.tab::text, 'add', format('insert into %s (%s) overriding system value values (%s)', s.tab, cols, vals), false);
    elsif s.tenant_col is not null then
      insert into test.attempts select s.nspname, s.tab::text, 'hand over', format('update %s set %I = %L where %s', s.tab, s.tenant_col,
        case when s.tenant_col ~ 'uid$' then test.org('B') else test.u('B')::text end, test.row_where(s.tab, s.row_ctid)), false;
    end if;
  end loop;
end $$;
grant select on test.attempts to public;
create table test.own_rows (persona text, object text);
grant insert, select on test.own_rows to public;

set session_replication_role = replica;
set statement_timeout = '120s';
do $$
declare p record; a record; r text;
begin
  for p in select persona from test.people order by 1 loop
    perform test.sign_in(p.persona);
    execute 'set local role ' || case p.persona when 'visitor' then 'anon' else 'authenticated' end;
    for a in select * from test.attempts loop
      r := test.attempt(a.sql);
      if a.own then
        if r = '1' then
          insert into test.own_rows values (p.persona, a.object);
          -- people who were removed or switched off must not reach their old company either
          if p.persona in ('removed_user', 'inactive_user') then insert into test.result values (p.persona, 'table', a.object, 'read old company', a.area); end if;
        end if;
      elsif r = '1' or r = '23505' then
        insert into test.result values (p.persona, 'table', a.object, a.action, a.area);
      elsif r not in ('0', '42501') then
        insert into test.result values (p.persona, 'table', a.object, a.action || ' failed: ' || r, a.area);
      end if;
    end loop;
    reset role;
  end loop;
end $$;
set session_replication_role = origin;
