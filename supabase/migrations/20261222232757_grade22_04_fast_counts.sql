-- The counts in Master Data: the hidden partner codes are read once into a list. As a condition inside each count
-- (grade22_03) PostgreSQL chose a slow plan on the live amount of data.
create or replace function public.mdx_counts()
 returns table(table_id uuid, n bigint)
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
declare t public.mdx_tables; lvl text; tid uuid := public.current_tenant_id(); linked uuid[];
        dep uuid := (select department_id from public.users where id = public.fn_me()); c bigint;
        v_pa boolean := public.is_platform_admin(); v_show text; b text;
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
    if not public.mdx_can_see(t) then continue; end if;
    lvl := public.mdx_level(t);
    if lvl = 'R' and t.scope::text <> 'portal' and linked is null then linked := public.mdx_linked_tenants(); end if;
    v_show := case when v_pa then ''
      when t.code = 'PRT' then $w$ and coalesce(r.data->>'PRT_TYPE', '') in ('VND', 'CUS', 'LSP')$w$
      when t.code in ('PRC', 'PRB', 'PDP', 'PUS') then $w$ and coalesce(r.tenant_id || '|' || (r.data->>'PRT_CODE') <> all ($6), true)$w$
      else '' end;
    b := public.mdx_branch_pick(parts, t.id);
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
