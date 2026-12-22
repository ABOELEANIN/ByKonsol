-- Faster pages in Master Data, needed for the wider UN/LOCODE list (41,535 rows, 70 columns).
-- A list kept in its own md table first picks the keys of the page, then makes the data of those rows only.
-- A search looks in the plain row first: the data is made for the hits only, and column names no longer count as hits. Rights stay the same.
set local lock_timeout = '3s';
create or replace function public.mdx_page_co(p_table uuid, p_q text, p_offset integer, p_limit integer, p_tenant uuid)
 returns table(tenant_id uuid, row_key text, data jsonb, updated_at timestamp with time zone, assigned_tenants uuid[], assigned_departments uuid[], total bigint)
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
declare t public.mdx_tables; lvl text; tid uuid := public.current_tenant_id(); linked uuid[] := public.mdx_linked_tenants();
        dep uuid := (select department_id from public.users where id = public.fn_me());
        v_filter boolean; b text; own text; src text; v_where text;
begin
  select * into t from public.mdx_tables m where m.id = p_table;
  if not found or not public.mdx_can_see(t) then return; end if;
  lvl := public.mdx_level(t);
  v_filter := not public.is_platform_admin() and t.code in ('PRT','PRC','PRB','PDP','PUS');
  b := public.mdx_branch_sql(p_table);
  if b is null then return; end if;
  v_where := $q$ ($11::uuid is null or r.tenant_id = $11)
      and ($1 = 'F'
        or ($1 = 'R' and ($2 = 'portal' or r.tenant_id = any($3)))
        or ($1 = 'O' and ($2 = 'portal' or r.tenant_id = $4))
        or ($1 = 'RO' and r.tenant_id = $4)
        or ($1 = 'A' and ($4 = any(r.assigned_tenants) or (r.tenant_id = $4 and $5 = any(r.assigned_departments)))))
      and (not $6 or not public.mdx_partner_hidden($7, r.tenant_id, r.data))
      and (coalesce($8,'') = '' or r.row_key ilike '%'||$8||'%' or r.data::text ilike '%'||$8||'%')$q$;
  own := substring(b from 'FROM md\.([a-z0-9_]+)\s*$');  -- the list is one md table, with (tenant_id, row_key) as its key
  if own is not null then
    src := b || case when coalesce(p_q, '') <> '' then format(' where %I::text ilike ''%%''||$8||''%%''', own) else '' end;
    return query execute 'with k as materialized (
        select r.tenant_id, r.row_key, count(*) over () as n from (' || src || ') r where ' || v_where || '
         order by r.row_key offset greatest($9,0) limit least(greatest($10,1), 500))
      select r.tenant_id, r.row_key, r.data, r.updated_at, r.assigned_tenants, r.assigned_departments, k.n
        from k join (' || b || ') r on r.tenant_id = k.tenant_id and r.row_key = k.row_key order by r.row_key'
    using lvl, t.scope::text, linked, tid, dep, v_filter, t.code, p_q, p_offset, p_limit, p_tenant;
    return;
  end if;
  return query execute 'with f as (
      select r.tenant_id, r.row_key, r.data, r.updated_at, r.assigned_tenants, r.assigned_departments from (' || b || ') r where ' || v_where || ')
    select f.tenant_id, f.row_key, f.data, f.updated_at, f.assigned_tenants, f.assigned_departments, count(*) over () from f
     order by f.row_key offset greatest($9,0) limit least(greatest($10,1), 500)'
  using lvl, t.scope::text, linked, tid, dep, v_filter, t.code, p_q, p_offset, p_limit, p_tenant;
end $function$;

-- The same page without a chosen organization.
create or replace function public.mdx_page(p_table uuid, p_q text, p_offset integer, p_limit integer)
 returns table(tenant_id uuid, row_key text, data jsonb, updated_at timestamp with time zone, assigned_tenants uuid[], assigned_departments uuid[], total bigint)
 language sql
 stable security definer
 set search_path to 'public'
as $function$ select * from public.mdx_page_co(p_table, p_q, p_offset, p_limit, null) $function$;
