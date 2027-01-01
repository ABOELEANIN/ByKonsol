-- Two Portal Customers, A and B, with one row each in every table that can hold one, and the people who try to
-- reach B's rows. Loaded into a throw-away database only (npm run test:tenant).
--
-- The trick that keeps this short: every uuid in a row of B is the SAME uuid (test.u('B')), every text starts with
-- LEAK_B and every organization number is B's. So any function called with B's uuid finds B's rows, and any answer that
-- contains LEAK_B is a leak. Foreign keys and triggers are off while the rows are written.
set client_min_messages = warning;
create schema test;
grant usage on schema test to public;

create function test.u(t text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-0000000000' || lpad(to_hex(ascii(t)), 2, '0'))::uuid
$$;
create function test.org(t text) returns text language sql immutable as $$ select 'EG99000000' || ascii(t) $$;

create table test.seeded (tab regclass, t text, row_ctid tid, tenant_col text, primary key (tab, t));
create table test.not_seeded (tab regclass, why text);
create table test.people (persona text primary key, id uuid, tenant text, role public.portal_role, note text);

set session_replication_role = replica;

-- filled by its migration; it makes room for the sample row
delete from ops.shipment_status;
delete from cst.zone_procedure;

-- The organizations. C is another customer of A's director, P is a partner of A, Z is the platform.
insert into core.organizations (org_uid, legal_name_ar, legal_name_en, organization_id, status)
  select test.org(t), 'LEAK_' || t || '_org', 'LEAK_' || t || '_org', test.u(t), 'VERIFIED' from unnest(array['A', 'B', 'C', 'P', 'Z']) t;
insert into public.tenants (id) select test.u(t) from unnest(array['A', 'B', 'C', 'P', 'Z']) t on conflict do nothing;
insert into core.org_tenant_link (org_uid, tenant_id) select test.org(t), test.u(t) from unnest(array['A', 'B', 'C', 'P', 'Z']) t;
insert into core.org_role (org_uid, role) values
  (test.org('A'), 'PCL'), (test.org('B'), 'PCL'), (test.org('C'), 'PCL'), (test.org('Z'), 'PLT');
insert into core.partner_code_link (organization_uid, partner_uid, prt_type, internal_code) values (test.org('A'), test.org('P'), 'LSP', 'LSP-1');
insert into core.organization_partners (organization_uid, partner_uid, status) values (test.org('A'), test.org('P'), 'ACTIVE');

-- The people
insert into test.people (persona, id, tenant, role, note)
  select persona, md5('person ' || persona)::uuid, t, r::public.portal_role, note from (values
    ('manager', 'A', 'logistics_manager', 'Logistics Manager of A'),
    ('company_admin', 'A', 'stakeholder_admin', 'administrator user of A'),
    ('internal_user', 'A', 'stakeholder_user', 'internal user of A'),
    ('director', 'A', 'logistics_director', 'Logistics Director of A and C'),
    ('partner', 'P', 'stakeholder_admin', 'user of P, a partner of A'),
    ('removed_user', 'A', 'logistics_manager', 'former Logistics Manager of A, still holding a session'),
    ('inactive_user', 'A', 'logistics_manager', 'Logistics Manager of A, switched off'),
    ('admin_as_manager', 'Z', 'portal_admin', 'Portal Admin while acting as the manager of A'),
    ('portal_admin', 'Z', 'portal_admin', 'control: sees everything'),
    ('no_account', null, null, 'signed in, but unknown to the app')) v (persona, t, r, note);
insert into test.people values ('visitor', null, null, null, 'not signed in');
insert into auth.users (id, email, aud, role) select id, persona || '@example.com', 'authenticated', 'authenticated' from test.people where id is not null;
insert into public.users (id, tenant_id, role, full_name, email, username, portal_role, is_active, removed_at)
  select id, test.u(tenant), 'OPERATOR', persona, persona || '@example.com', persona, role, persona not in ('inactive_user', 'removed_user'),
    case persona when 'removed_user' then now() end
  from test.people where role is not null;
insert into public.director_organizations (user_id, tenant_id) select id, test.u(t) from test.people, unnest(array['A', 'C']) t where persona = 'director';
insert into public.act_as_manager_sessions (user_id, customer_id, started_at) select id, test.u('A'), now() from test.people where persona = 'admin_as_manager';

-- A value of the right type for a column of tenant t
create function test.val(t text, col text, typ oid, typmod int) returns text language plpgsql stable as $$
declare
  n int := case t when 'A' then 1 else 2 end;
  ty text := format_type(typ, null);
  base record;
begin
  if (ty in ('text', 'core.org_uid') and col ~ '(org|organization|company|partner|carrier|supplier|customer)_uid$') or ty = 'core.org_uid' then return test.org(t); end if;
  select * into base from pg_type where oid = typ;
  if base.typtype = 'e' then return (select enumlabel from pg_enum where enumtypid = typ order by enumsortorder limit 1); end if;
  if base.typtype = 'd' then return test.val(t, col, base.typbasetype, base.typtypmod); end if;
  return case
    when ty = 'uuid' then test.u(t)::text
    when ty = 'uuid[]' then '{' || test.u(t) || '}'
    when ty in ('text', 'citext', 'character varying') then left('LEAK_' || t || '_' || col, case when typmod > 4 then typmod - 4 else 99 end)
    when ty = 'character' then left(case when col ~ 'country|nationality|origin' then 'EG' when col ~ 'curr' then 'USD' else repeat(t, 9) end, greatest(typmod - 4, 1))
    when ty in ('text[]') then '{LEAK_' || t || '}'
    -- B's own templates are not the standard ones that everybody may read
    when ty = 'boolean' then (col !~ '^is_default$')::text
    when ty in ('jsonb', 'json') then '{"mark": "LEAK_' || t || '"}'
    when ty in ('integer', 'bigint') then (900000 + n)::text
    when ty in ('smallint', 'numeric', 'double precision', 'real') then n::text
    when ty in ('numeric[]', 'integer[]') then '{' || n || '}'
    when ty = 'date' then current_date::text
    when ty like 'timestamp%' then now()::text
    when ty like 'time %' then '08:00'
    when ty = 'interval' then '1 day'
    when ty = 'xid8' then n::text
    when ty = 'inet' then '10.0.0.' || n
    when ty = 'point' then '(1,1)'
    when ty = 'ltree' then 'LEAK_' || t
    when ty = 'tsvector' then 'leak'
    when ty = 'bytea' then '\x00'
  end;
end $$;

-- Write one row for each tenant in every table. When a CHECK lists the allowed values, take the first one; drop any other
-- CHECK that is in the way (this database is thrown away).
do $$
declare
  c record; a record; tt text; v jsonb; cols text; vals text; tries int; k text; def text; lit text; ct tid; tcol text; msg text; cname text;
begin
  for c in
    select r.oid, r.oid::regclass tab, n.nspname, r.relname from pg_class r join pg_namespace n on n.oid = r.relnamespace
    where r.relkind in ('r', 'p') and not r.relispartition
      and n.nspname in ('public', 'core', 'goods_services', 'ops', 'cst', 'audit', 'intel')
      and r.oid not in ('core.organizations'::regclass, 'public.tenants'::regclass, 'core.org_tenant_link'::regclass, 'core.org_role'::regclass)
    order by 1
  loop
    select attname into tcol from pg_attribute where attrelid = c.oid and attnum > 0 and not attisdropped
      and attname = any (array['tenant_id', 'organization_id', 'organization_uid', 'org_uid', 'my_tenant', 'from_tenant'])
      order by array_position(array['tenant_id', 'organization_id', 'organization_uid', 'org_uid', 'my_tenant', 'from_tenant'], attname::text) limit 1;
    foreach tt in array array['A', 'B'] loop
      v := '{}';
      for a in select attname, atttypid, atttypmod, attnotnull from pg_attribute where attrelid = c.oid and attnum > 0 and not attisdropped and attgenerated = '' loop
        -- the second pass: optional links are empty. "x = me" is then neither true nor false, which has let people through.
        if current_setting('test.empty_links', true) = 'on' and not a.attnotnull and a.atttypid = 'uuid'::regtype
          and a.attname is distinct from tcol then continue; end if;
        -- "this ended" columns stay empty, so that a row counts as current
        if not a.attnotnull and a.attname ~ '(deleted|removed|ended|archived|revoked|expired|expires|cancelled|closed|valid_to|until)' then continue; end if;
        -- whose turn it is on a shared demo account: its default means everybody else
        if a.attname = 'visit' then continue; end if;
        v := v || jsonb_build_object(a.attname, test.val(tt, a.attname::text, a.atttypid, a.atttypmod));
      end loop;
      -- the regime of a declaration fits its direction (docs/adr/0092)
      if c.tab = 'cst.declaration'::regclass then v := v || '{"direction": "IMPORT", "regime": "HOME_USE"}'; end if;
      for tries in 1..40 loop
        begin
          select string_agg(quote_ident(key), ','), string_agg(coalesce(quote_literal(value), 'null'), ',') into cols, vals from jsonb_each_text(v);
          execute format('insert into %s (%s) overriding system value values (%s) returning ctid', c.tab, cols, vals) into ct;
          insert into test.seeded values (c.tab, tt, ct, tcol);
          exit;
        exception when check_violation then
          get stacked diagnostics cname = constraint_name, msg = message_text;
          select pg_get_constraintdef(oid) into def from pg_constraint where conrelid = c.oid and conname = cname;
          select x.attname into k from pg_constraint co join pg_attribute x on x.attrelid = co.conrelid and x.attnum = co.conkey[1]
            where co.conrelid = c.oid and co.conname = cname and cardinality(co.conkey) = 1 and x.attname <> coalesce(tcol, '');
          lit := (regexp_match(def, '= ANY \(+ARRAY\[''([^'']+)''::'))[1];
          if k is not null and lit is not null and v ->> k is distinct from lit then
            v := v || jsonb_build_object(k, lit);
          else
            execute format('alter table %s drop constraint %I', c.tab, cname);
          end if;
        when others then
          get stacked diagnostics msg = message_text;
          -- a table without a tenant may hold a single row, or one for the same days: the one of A is enough, or the one a migration wrote
          if tcol is null and sqlstate in ('23505', '23P01') then
            if tt = 'A' then
              execute format('select ctid from %s limit 1', c.tab) into ct;
              insert into test.seeded values (c.tab, tt, ct, tcol);
            end if;
          else insert into test.not_seeded values (c.tab, tt || ': ' || msg); end if;
          exit;
        end;
      end loop;
    end loop;
  end loop;
end $$;
insert into test.seeded
  select x.tab, t, x.ct, x.col from (
    select 'core.organizations'::regclass tab, organization_id id, ctid ct, 'organization_id' col from core.organizations
    union all select 'public.tenants'::regclass, id, ctid, null from public.tenants
    union all select 'core.org_tenant_link'::regclass, tenant_id, ctid, 'tenant_id' from core.org_tenant_link
  ) x, unnest(array['A', 'B']) t where x.id = test.u(t);
insert into test.seeded select 'core.org_role'::regclass, t, ctid, 'org_uid' from core.org_role, unnest(array['A', 'B']) t where org_uid = test.org(t);
set session_replication_role = origin;
grant select on test.seeded, test.people to public;

-- How the app would reach a row. Where a signed-in person may use only some columns, the attempt uses those columns, so that
-- the row rules are still tried and not just the column rights.
create function test.row_where(tab regclass, at_ctid tid) returns text language plpgsql as $$
declare v text;
begin
  if not has_table_privilege('authenticated', tab, 'select') and has_any_column_privilege('authenticated', tab, 'select')
    and exists (select 1 from pg_attribute where attrelid = tab and attname = 'id' and not attisdropped and has_column_privilege('authenticated', tab, 'id', 'select')) then
    execute format('select id::text from %s where ctid = %L', tab, at_ctid) into v;
    return format('id = %L', v);
  end if;
  return format('ctid = %L', at_ctid);
end $$;
create function test.usable(tab regclass, col name, action text) returns boolean language sql stable as $$
  select has_column_privilege('authenticated', tab, col, action) or not has_any_column_privilege('authenticated', tab, action) $$;
