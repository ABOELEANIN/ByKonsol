-- An organization's own column can take its values from a list of the app. The lists are fixed here: shared reference lists, and
-- records of the organization that owns the column. Never the table of all organizations, never users, never a table by its name.
set local lock_timeout = '3s';

alter table public.organization_columns drop constraint company_columns_col_type_check;
alter table public.organization_columns add constraint company_columns_col_type_check
  check (col_type = any (array['text', 'number', 'date', 'yesno', 'list', 'lookup']));

-- The lists a column may use. own: only the records of the organization that owns the column.
create function public.fn_column_sources() returns table (code text, own boolean)
language sql immutable set search_path to 'public', 'pg_temp'
as $function$
  values ('CNT', false), ('UNL', false), ('CUR', false), ('UOM', false), ('HSC', false), ('MOT', false),
         ('VND', true), ('CUS', true), ('ITM', true), ('LOC', true)
$function$;
revoke all on function public.fn_column_sources() from public, anon;
grant execute on function public.fn_column_sources() to authenticated, service_role;

-- Rows of the organization's own Master Data lists for one column. It runs with the rights of the owner of the function, because the
-- lists are read through one function for all tables, so it checks the person itself: the column must be one they may read, the
-- list one they may see, and only rows of the organization of the column come back.
create function public.fn_column_lookup_own(p_column uuid, p_q text, p_key text, p_limit integer)
returns table (row_key text, name text)
language plpgsql stable security definer set search_path to 'public', 'pg_temp'
as $function$
declare c record; t public.mdx_tables; b text;
begin
  select o.tenant_id, o.options ->> 'table' as code into c from public.organization_columns o
    join public.fn_column_sources() s on s.code = o.options ->> 'table' and s.own
   where o.id = p_column and o.col_type = 'lookup' and not o.archived
     and (o.tenant_id = public.current_tenant_id() or public.is_platform_admin() or o.tenant_id = any (coalesce(public.fn_director_companies(), '{}'::uuid[])));
  if not found then return; end if;
  select * into t from public.mdx_tables m where m.code = c.code and m.tenant_id is null;
  if not found or not coalesce(public.mdx_can_see(t), false) or coalesce(public.mdx_level(t), 'N') = 'N' then return; end if;
  b := public.mdx_branch_sql(t.id);
  if b is null then return; end if;
  return query execute format($q$
    select r.row_key::text, coalesce(r.data ->> $5, r.data ->> $6) from (%s) r
     where r.tenant_id = $1
       and ($7 <> 'A' or (r.tenant_id = public.current_tenant_id() and (select u.department_id from public.users u where u.id = public.fn_me()) = any (r.assigned_departments)))
       and ($2::text is null or r.row_key = $2)
       and ($3::text is null or concat_ws(' ', r.row_key, r.data ->> $5, r.data ->> $6) ilike '%%' || $3 || '%%')
       and ($2::text is not null or r.data ->> 'ACTIVE' is distinct from 'N')
     order by ($3 is not null and r.row_key ilike $3 || '%%') desc, r.row_key limit $4$q$, b)
  using c.tenant_id, p_key, p_q, p_limit, c.code || '_NAME', c.code || '_DESC', public.mdx_level(t);
end $function$;
revoke all on function public.fn_column_lookup_own(uuid, text, text, integer) from public, anon;
grant execute on function public.fn_column_lookup_own(uuid, text, text, integer) to authenticated, service_role;

-- The values a person can choose in a lookup column. The screen names the column, never a table. It runs with the rights of the
-- person, and on top of the row rules it keeps to the organization of the column, also for a portal admin who sees everything.
create function public.fn_column_lookup(p_column uuid, p_q text default null, p_key text default null, p_limit integer default 30)
returns table (row_key text, data jsonb)
language plpgsql stable set search_path to 'public', 'pg_temp'
as $function$
declare c record; q text := nullif(btrim(coalesce(p_q, '')), ''); n int := least(greatest(coalesce(p_limit, 30), 1), 100);
begin
  select o.tenant_id, s.code, s.own into c from public.organization_columns o join public.fn_column_sources() s on s.code = o.options ->> 'table'
   where o.id = p_column and o.col_type = 'lookup' and not o.archived;
  if not found then return; end if;
  if not c.own then
    return query select m.row_key, jsonb_build_object('name', coalesce(m.data ->> (c.code || '_NAME'), m.data ->> (c.code || '_DESC')))
      from public.mdx_lookup(c.code, p_q => q, p_key => p_key, p_limit => n) m;
  elsif c.code = 'ITM' then
    return query select x.item_code::text, jsonb_build_object('name', x.description) from goods_services.goods_services x
     where x.organization_uid = (select l.org_uid from core.org_tenant_link l where l.tenant_id = c.tenant_id limit 1)
       and (p_key is null or x.item_code = p_key) and (p_key is not null or x.status <> 'OBSOLETE')
       and (q is null or concat_ws(' ', x.item_code, x.description) ilike '%' || q || '%')
     order by (q is not null and x.item_code ilike q || '%') desc, x.item_code limit n;
  else
    return query select x.row_key, jsonb_build_object('name', x.name) from public.fn_column_lookup_own(p_column, q, p_key, n) x;
  end if;
end $function$;
revoke all on function public.fn_column_lookup(uuid, text, text, integer) from public, anon;
grant execute on function public.fn_column_lookup(uuid, text, text, integer) to authenticated, service_role;

-- The existing functions learn the new kind: only a list from fn_column_sources can be saved, and nothing else is kept with it.
do $$
declare
  f regprocedure;
  was text;
  now_ text;
  change text[];
begin
  foreach change slice 1 in array array[
    ['public.fn_table_column_save(text,text,text,jsonb,boolean,uuid,integer)',
     $a$raise exception 'Give the column a name'; end if;$a$,
     $b$raise exception 'Give the column a name'; end if;
  if p_type = 'lookup' then
    p_options := (select jsonb_build_object('table', s.code) from fn_column_sources() s where s.code = p_options ->> 'table');
    if p_options is null then raise exception 'Choose the list the values come from'; end if;
  end if;$b$],
    ['public.fn_item_meta(uuid)', $a$jsonb_build_object('key', col_key,$a$, $b$jsonb_build_object('id', id, 'key', col_key,$b$],
    ['goods_services.guard_item_attrs()', $a$(c.col_type = 'text' and$a$, $b$(c.col_type in ('text', 'lookup') and$b$]
  ] loop
    f := change[1]::regprocedure;
    was := pg_get_functiondef(f);
    now_ := replace(was, change[2], change[3]);
    if now_ = was then raise exception 'the place to change is not in %', f; end if;
    execute now_;
  end loop;
end $$;

select public.fn_app_change_note('Own columns', 'An organization that adds a column with + COLUMNS can choose the type Lookup. The values then come from a list of the app: countries, ports, currencies, units, HS codes, modes of transport, or the organization''s own vendors, customers, goods and services and locations. Records of another organization are never offered. Logistics Managers and administrators of an organization add such columns on the pages of orders, goods and services, external organizations and locations.');
