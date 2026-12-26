-- The map of rights: what each of the seven may do with the rows of organization A, for every table, and which functions
-- change those rows for them. Triggers are on, as in real life. Every attempt is undone.
create table test.rights (kind text, object text, action text, n int, outcome text);
grant insert, select on test.rights to public;

-- One attempt: did the access rules let it through? A trigger can fail before the access rules are asked, so every attempt
-- runs twice: with triggers off (the access rules alone) and on (a trigger may refuse what they allow).
create function test.try_row(sql text) returns text language plpgsql as $$
declare n bigint; code text; msg text;
begin
  begin
    if sql ~ '^select' then execute sql into n; else execute sql; get diagnostics n = row_count; end if;
    raise exception using errcode = 'ZZ999', message = n::text;
  exception when others then
    get stacked diagnostics code = returned_sqlstate, msg = message_text;
    return case
      when code = 'ZZ999' then case msg when '0' then 'no' else 'yes' end
      when code in ('42501', 'P0001') then 'no' -- refused by the access rules, or by a rule in a trigger
      when code like '23%' or code = 'BKORD' then 'yes' -- got past the access rules, stopped by a constraint or by the state of an order or a declaration
      else 'error ' || code || ' ' || msg end;
  end;
end $$;

create table test.row_attempts (object text, action text, sql text);
do $$
declare s record; cols text; vals text; dst text;
begin
  for s in select * from test.seeded where t = 'A' loop
    select quote_ident(attname) into dst from pg_attribute where attrelid = s.tab and attnum > 0 and not attisdropped and attgenerated = '' and attidentity <> 'a' and test.usable(s.tab, attname, 'update') order by attnum limit 1;
    select string_agg(format('coalesce(quote_literal(%I::text), ''null'')', attname), ' || '','' || ' order by attnum),
      string_agg(quote_ident(attname), ',' order by attnum) into vals, cols from pg_attribute
      where attrelid = s.tab and attnum > 0 and not attisdropped and attgenerated = '' and test.usable(s.tab, attname, 'insert');
    execute format('select %s from %s where ctid = %L', vals, s.tab, s.row_ctid) into vals;
    insert into test.row_attempts values
      (s.tab::text, 'read', format('select count(*) from %s where %s', s.tab, test.row_where(s.tab, s.row_ctid))),
      (s.tab::text, 'change', format('update %s set %s = %2$s where %s', s.tab, dst, test.row_where(s.tab, s.row_ctid))),
      (s.tab::text, 'delete', format('delete from %s where %s', s.tab, test.row_where(s.tab, s.row_ctid))),
      (s.tab::text, 'add', format('insert into %s (%s) overriding system value values (%s)', s.tab, cols, vals));
  end loop;
end $$;
grant select on test.row_attempts to public;

set statement_timeout = '120s';
create table test.tried (triggers text, object text, action text, n int, outcome text);
grant insert, select on test.tried to public;
create procedure test.try_all(mode text) language plpgsql as $$
declare p record; a record;
begin
  for p in select * from test.identity order by n loop
    perform test.sign_in_as(p.id);
    set local role authenticated;
    for a in select * from test.row_attempts loop
      insert into test.tried values (mode, a.object, a.action, p.n, test.try_row(a.sql));
    end loop;
    reset role;
  end loop;
end $$;
set session_replication_role = replica;
call test.try_all('off');
set session_replication_role = origin;
call test.try_all('on');
insert into test.rights
  select 'table', r.object, r.action, r.n, case when r.outcome <> 'yes' then r.outcome when t.outcome = 'no' then 'no' else 'yes' end
  from test.tried r join test.tried t using (object, action, n) where r.triggers = 'off' and t.triggers = 'on';
