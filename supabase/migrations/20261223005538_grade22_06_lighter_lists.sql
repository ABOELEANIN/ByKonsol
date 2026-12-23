-- Lighter Master Data: the counts look up the person's role once instead of once per list, and the search in UN/LOCODE uses an index.
-- Nothing is deleted or changed in the data; the answers stay the same.

-- all text of one port row, only for the search: the answer is checked again on the shown columns by public.mdx_page_co
create or replace function md.unl_search(r md.unl) returns text language sql immutable parallel safe as $$ select r::text $$;
revoke all on function md.unl_search(md.unl) from public;
grant execute on function md.unl_search(md.unl) to authenticated, service_role;
create index if not exists ix_unl_search on md.unl using gin (md.unl_search(unl) extensions.gin_trgm_ops);

CREATE OR REPLACE FUNCTION public.mdx_counts()
 RETURNS TABLE(table_id uuid, n bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare t public.mdx_tables; lvl text; tid uuid := public.current_tenant_id(); linked uuid[];
        dep uuid := (select department_id from public.users where id = public.fn_me()); c bigint;
        v_pa boolean := public.is_platform_admin(); v_key text := public.mdx_role_key(); v_show text; b text;
        -- the definition of public.mdx_rows is long: read and split once, not once per list
        parts text[] := regexp_split_to_array(pg_get_viewdef('public.mdx_rows'::regclass), E'\n        UNION ALL\n');
        hidden text[];
begin
  -- the same rule as public.mdx_partner_hidden, as one list
  if not v_pa then
    hidden := array(select tl.tenant_id || '|' || l.internal_code from core.partner_code_link l join core.org_tenant_link tl on tl.org_uid = l.company_uid
                     where l.prt_type not in ('VND', 'CUS', 'LSP') and l.internal_code <> '');
  end if;
  for t in select * from public.mdx_tables loop
    -- the rules of public.mdx_level and public.mdx_can_see, with the person's role looked up once instead of once per list
    lvl := case when v_key in ('sa', 'pa') then 'F' when v_key is null then 'N' else coalesce(t.access->>v_key, 'N') end;
    if lvl = 'N' then continue; end if;
    if linked is null and ((lvl = 'R' and t.scope::text <> 'portal') or (not v_pa and t.tenant_id is not null)) then
      linked := public.mdx_linked_tenants();
    end if;
    if not v_pa and t.tenant_id is not null and not coalesce(t.tenant_id = any(linked), false) then continue; end if;
    v_show := case when v_pa then ''
      when t.code = 'PRT' then $w$ and coalesce(r.data->>'PRT_TYPE', '') in ('VND', 'CUS', 'LSP')$w$
      when t.code in ('PRC', 'PRB', 'PDP', 'PUS') then $w$ and coalesce(r.tenant_id || '|' || (r.data->>'PRT_CODE') <> all ($6), true)$w$
      else '' end;
    b := public.mdx_branch_pick(parts, t.id);
    -- PRT: look at the partner type itself; building the whole row for it costs four times as much
    if not v_pa and t.code = 'PRT' and b ~ '\) src_prt\s*$' then
      b := b || $w$ where coalesce(src_prt.prt_type, src_prt.extra->>'PRT_TYPE', '') in ('VND', 'CUS', 'LSP')$w$;
      v_show := '';
    end if;
    if b is null then c := 0;
    else
      execute format($q$
      select count(*) from (%s) r
      where ($1 = 'F'
          or ($1 = 'R' and ($2 = 'portal' or r.tenant_id = any($3)))
          or ($1 = 'O' and ($2 = 'portal' or r.tenant_id = $4))
          or ($1 = 'RO' and r.tenant_id = $4)
          or ($1 = 'A' and ($4 = any(r.assigned_tenants) or (r.tenant_id = $4 and $5 = any(r.assigned_departments)))))%s$q$, b, v_show)
      into c using lvl, t.scope::text, linked, tid, dep, hidden;
    end if;
    table_id := t.id; n := c; return next;
  end loop;
end $function$;

CREATE OR REPLACE FUNCTION public.mdx_page_co(p_table uuid, p_q text, p_offset integer, p_limit integer, p_tenant uuid)
 RETURNS TABLE(tenant_id uuid, row_key text, data jsonb, updated_at timestamp with time zone, assigned_tenants uuid[], assigned_departments uuid[], total bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare t public.mdx_tables; lvl text; tid uuid := public.current_tenant_id(); linked uuid[];
        dep uuid := (select department_id from public.users where id = public.fn_me());
        v_filter boolean; b text; own text; src text; v_where text;
begin
  select * into t from public.mdx_tables m where m.id = p_table;
  if not found or not public.mdx_can_see(t) then return; end if;
  lvl := public.mdx_level(t);
  if lvl = 'R' and t.scope::text <> 'portal' then linked := public.mdx_linked_tenants(); end if;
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
    src := b || case when coalesce(p_q, '') = '' then ''
      when own = 'unl' and length(p_q) >= 3 then ' where md.unl_search(unl) ilike ''%''||$8||''%'''  -- uses md.ix_unl_search
      else format(' where %I::text ilike ''%%''||$8||''%%''', own) end;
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
