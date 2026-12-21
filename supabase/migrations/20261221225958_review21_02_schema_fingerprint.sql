-- Lists the database structure every night, for the comparison with this repository (review findings, step 3)
-- A nightly list of every database object of the app with the md5 of its definition. The app repository rebuilds the
-- database from its own files and compares: a difference means that the live database was changed outside the repository.
create table audit.schema_fingerprint (
  kind text not null,
  schema text not null,
  name text not null,
  hash text not null,
  taken_at timestamptz not null default now(),
  primary key (kind, schema, name)
);
comment on table audit.schema_fingerprint is 'Latest nightly list of database objects (kind, schema, name) with the md5 of each definition. Compared with the app repository by its Database check.';
alter table audit.schema_fingerprint enable row level security;
revoke all on audit.schema_fingerprint from public, anon, authenticated;

-- The same query as supabase/schema/fingerprint.sql: change both together.
create function audit.fn_schema_fingerprint_take() returns integer
language plpgsql security definer set search_path = pg_catalog as $fn$
declare cnt integer;
begin
  delete from audit.schema_fingerprint;
  insert into audit.schema_fingerprint (kind, schema, name, hash)
with
sch as (
  select n.oid, n.nspname::text collate "C" as s, n.nspacl, n.nspowner
  from pg_namespace n
  where n.nspname in ('public', 'core', 'item', 'md', 'intel', 'audit', 'cst', 'ops')
),
ext as (select classid, objid from pg_depend where deptype = 'e'),
rel as (
  select c.*, sch.s from pg_class c join sch on sch.oid = c.relnamespace
  where c.relkind in ('r', 'p', 'v', 'm', 'S') and not c.relispartition
    and not exists (select 1 from ext where ext.classid = 'pg_class'::regclass and ext.objid = c.oid)
),
-- who may do what: independent of the order in which the rights were given
acl as (
  select 'relation' k, r.oid, coalesce(r.relacl, acldefault(case r.relkind when 'S' then 's'::"char" else 'r' end, r.relowner)) a from rel r
  union all
  select 'schema', sch.oid, coalesce(sch.nspacl, acldefault('n', sch.nspowner)) from sch
  union all
  select 'function', p.oid, coalesce(p.proacl, acldefault('f', p.proowner)) from pg_proc p join sch on sch.oid = p.pronamespace
),
grants as (
  select a.k, a.oid, string_agg(
    case when x.grantee = 0 then 'public' else pg_get_userbyid(x.grantee)::text end || ':' || x.privilege_type, ',' order by
    case when x.grantee = 0 then 'public' else pg_get_userbyid(x.grantee)::text end collate "C", x.privilege_type collate "C") g
  from acl a cross join lateral aclexplode(a.a) x
  where x.grantee = 0 or pg_get_userbyid(x.grantee) in ('anon', 'authenticated', 'service_role')
  group by 1, 2
),
obj as (
  select 'schema' kind, sch.s, sch.s obj, coalesce(g.g, '') def
  from sch left join grants g on g.k = 'schema' and g.oid = sch.oid
  union all
  select case r.relkind when 'v' then 'view' when 'm' then 'materialized view' when 'S' then 'sequence' else 'table' end,
    r.s, r.relname,
    concat_ws('|', r.relrowsecurity, r.relforcerowsecurity, r.reloptions::text, coalesce(g.g, ''),
      case when r.relkind in ('v', 'm') then pg_get_viewdef(r.oid) end,
      case when r.relkind <> 'S' then (
        select string_agg(concat_ws(' ', a.attname, format_type(a.atttypid, a.atttypmod), a.attnotnull, a.attidentity, a.attgenerated,
          pg_get_expr(d.adbin, d.adrelid), a.attacl::text), ',' order by a.attname collate "C")
        from pg_attribute a left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
        where a.attrelid = r.oid and a.attnum > 0 and not a.attisdropped) end)
  from rel r left join grants g on g.k = 'relation' and g.oid = r.oid
  union all
  select 'constraint', r.s, r.relname || '.' || c.conname, pg_get_constraintdef(c.oid)
  from pg_constraint c join rel r on r.oid = c.conrelid
  where c.conparentid = 0
  union all
  select 'index', r.s, r.relname || '.' || i.relname, pg_get_indexdef(i.oid)
  from pg_index x join rel r on r.oid = x.indrelid join pg_class i on i.oid = x.indexrelid
  union all
  select 'trigger', n.nspname::text, c.relname || '.' || t.tgname, pg_get_triggerdef(t.oid) || t.tgenabled::text
  from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
    join pg_proc f on f.oid = t.tgfoid join sch fs on fs.oid = f.pronamespace
  where not t.tgisinternal and not c.relispartition
    and (n.nspname in (select s from sch) or n.nspname in ('auth', 'storage'))
  union all
  select 'policy', p.schemaname::text, p.tablename || '.' || p.policyname,
    concat_ws('|', p.permissive, p.roles::text, p.cmd, p.qual, 'check', p.with_check)
  from pg_policies p
  where (p.schemaname in (select s from sch) or p.schemaname = 'storage')
    and not (p.schemaname = 'audit' and p.tablename ~ '^change_log_\d{6}$')
  union all
  select 'function', sch.s, p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')',
    concat_ws('|', case when p.prokind in ('f', 'p') then pg_get_functiondef(p.oid) else pg_get_function_result(p.oid) end, coalesce(g.g, ''))
  from pg_proc p join sch on sch.oid = p.pronamespace left join grants g on g.k = 'function' and g.oid = p.oid
  where not exists (select 1 from ext where ext.classid = 'pg_proc'::regclass and ext.objid = p.oid)
  union all
  select 'type', sch.s, t.typname,
    coalesce((select string_agg(e.enumlabel, ',' order by e.enumsortorder) from pg_enum e where e.enumtypid = t.oid),
      format_type(t.typbasetype, t.typtypmod))
  from pg_type t join sch on sch.oid = t.typnamespace
  where t.typtype in ('e', 'd')
    and not exists (select 1 from ext where ext.classid = 'pg_type'::regclass and ext.objid = t.oid)
  union all
  select 'bucket', 'storage', b.id, concat_ws('|', b.public, b.file_size_limit, b.allowed_mime_types::text) from storage.buckets b
  union all
  select 'scheduled job', 'cron', j.jobname, concat_ws('|', j.schedule, j.command, j.active) from cron.job j
)
select kind, s as schema, obj as name, md5(coalesce(def, '')) as hash
from obj order by kind collate "C", s collate "C", obj collate "C", hash;
  get diagnostics cnt = row_count;
  return cnt;
end $fn$;
revoke all on function audit.fn_schema_fingerprint_take() from public, anon, authenticated;

-- What the check may read without a password: one md5 per kind and schema, and the md5 of each migration name since the
-- baseline. No object names, no definitions, no data.
create function public.fn_schema_fingerprint() returns jsonb
language sql stable security definer set search_path = pg_catalog as $fn$
  select jsonb_build_object(
    'taken_at', (select max(taken_at) from audit.schema_fingerprint),
    'groups', (select jsonb_object_agg(g, h) from (
      select kind || ' ' || schema g, md5(string_agg(name || '=' || hash, ',' order by name collate "C")) h
      from audit.schema_fingerprint group by kind, schema) x),
    'migrations', (select coalesce(jsonb_agg(md5(name) order by version), '[]') from supabase_migrations.schema_migrations
      where version > '20261221225529'))
$fn$;
revoke all on function public.fn_schema_fingerprint() from public;
grant execute on function public.fn_schema_fingerprint() to anon, authenticated, service_role;

select cron.schedule('schema-fingerprint', '40 1 * * *', 'select audit.fn_schema_fingerprint_take()');
select audit.fn_schema_fingerprint_take();

select public.fn_app_change_note('Security', 'Every night the database structure is compared with the files in the app repository, so a change made outside the repository is noticed.');
