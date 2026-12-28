-- A click on the name of a column sorts the whole list, also where a list comes in pages of 100: Goods & Services and Master Data (docs/adr/0056).
-- The functions of before go on, without an order of their own.
create or replace function public.fn_number_in(p_word text) returns numeric language sql immutable set search_path to '' as $$
  select case when p_word ~ '^-?[0-9]{1,15}(\.[0-9]{1,10})?$' then p_word::numeric end $$;

CREATE OR REPLACE FUNCTION public.fn_items_page_by(p_tenant uuid DEFAULT NULL::uuid, p_q text DEFAULT NULL::text, p_type text DEFAULT NULL::text, p_status text DEFAULT NULL::text, p_offset integer DEFAULT 0, p_limit integer DEFAULT 100, p_sort text DEFAULT NULL::text, p_down boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'goods_services', 'core', 'public', 'pg_temp'
AS $function$
-- speed: permission checks run once (not per item row); full rows built only for the page.
declare
  v_admin boolean := core.is_platform_admin();
  v_dirs  uuid[]  := coalesce(public.fn_director_companies(), '{}'::uuid[]);
  v_all   boolean := p_tenant is null and (v_admin or cardinality(v_dirs) > 0);
  v_co    text    := case when v_all then null else goods_services.screen_company(p_tenant) end;
  v_cos   text[];
  v_q     text    := nullif(trim(coalesce(p_q, '')), '');
  v_hs    text;
  v_total bigint;
  v_rows  jsonb;
begin
  if not v_all and v_co is null then
    return jsonb_build_object('total', 0, 'rows', '[]'::jsonb);
  end if;
  if v_all and not v_admin then
    select coalesce(array_agg(l.org_uid::text), '{}') into v_cos from core.org_tenant_link l where l.tenant_id = any(v_dirs);
  elsif not v_all then
    v_cos := array[v_co];
  end if;  -- v_cos null = every company (platform admin)
  if v_q ~ '^[0-9./ ]{4,}$' then v_hs := regexp_replace(v_q, '[^0-9]', '', 'g'); end if;
  select count(*) into v_total from goods_services.goods_services i
   where (v_cos is null or i.organization_uid::text = any(v_cos))
     and (p_type is null or p_type = '' or i.type_code = p_type)
     and (p_status is null or p_status = '' or i.status = p_status)
     and (v_q is null or i.item_code ilike '%' || v_q || '%' or i.description ilike '%' || v_q || '%'
          or (i.name_i18n ->> 'ar') ilike '%' || v_q || '%' or i.barcode = v_q or (v_hs is not null and i.hs_code like v_hs || '%'));
  select coalesce(jsonb_agg(s.r order by s.at), '[]'::jsonb) into v_rows
    from (
      select jsonb_build_object(
               'organization_uid', f.organization_uid, 'tenant_id', l.tenant_id, 'organization_name', c.legal_name_en,
               'item_code', f.item_code, 'type_code', f.type_code, 'type_name', t.name_en,
               'description', f.description, 'names', goods_services.names(f.organization_uid, f.item_code, f.name_i18n), 'description_ar', f.name_i18n ->> 'ar',
               'base_uom', f.base_uom, 'status', f.status, 'hs_code', f.hs_code, 'hs_desc', h.description,
               'barcode', f.barcode, 'net_weight_kg', f.net_weight_kg, 'gross_weight_kg', f.gross_weight_kg,
               'volume_m3', f.volume_m3, 'is_purchasable', f.is_purchasable, 'is_sellable', f.is_sellable,
               'is_manufacturable', f.is_manufacturable, 'lot_tracked', f.lot_tracked, 'attrs', f.attrs,
               'approved_at', f.approved_at, 'created_at', f.created_at,
               'legacy', goods_services.itm_legacy(f)) r, pg.at
        from (
          select o.*, row_number() over () as at from (
          select i.organization_uid, i.item_code, l.tenant_id
            from goods_services.goods_services i
            join core.org_tenant_link l on l.org_uid = i.organization_uid
            join core.organizations c on c.organization_id = l.tenant_id
            -- what the chosen column shows; a name that is no column of the list is one of the organization's own
            left join lateral (select case p_sort when 'ORGANIZATION' then c.legal_name_en when 'CODE' then i.item_code when 'DESCRIPTION' then i.description
                when 'TYPE' then (select coalesce(t.name_en, t.type_code) from goods_services.goods_services_type t where t.organization_uid = i.organization_uid and t.type_code = i.type_code)
                when 'UNIT' then i.base_uom when 'HS CODE' then i.hs_code when 'NET KG' then i.net_weight_kg::text when 'BARCODE' then i.barcode
                when 'STATUS' then i.status else i.attrs ->> p_sort end as word) v on p_sort is not null
           where (v_cos is null or i.organization_uid::text = any(v_cos))
             and (p_type is null or p_type = '' or i.type_code = p_type)
             and (p_status is null or p_status = '' or i.status = p_status)
             and (v_q is null or i.item_code ilike '%' || v_q || '%' or i.description ilike '%' || v_q || '%'
                  or (i.name_i18n ->> 'ar') ilike '%' || v_q || '%' or i.barcode = v_q or (v_hs is not null and i.hs_code like v_hs || '%'))
           order by case when p_sort is not null then coalesce(v.word, '') = '' end,
             case when not p_down then public.fn_number_in(v.word) end, case when p_down then public.fn_number_in(v.word) end desc nulls last,
             case when not p_down then lower(v.word) end, case when p_down then lower(v.word) end desc nulls last,
             c.legal_name_en, i.item_code
          offset greatest(coalesce(p_offset, 0), 0) limit least(greatest(coalesce(p_limit, 100), 1), 500)) o
        ) pg
        join goods_services.goods_services f on f.organization_uid = pg.organization_uid and f.item_code = pg.item_code
        join core.org_tenant_link l on l.org_uid = f.organization_uid and l.tenant_id = pg.tenant_id
        join core.organizations c on c.organization_id = l.tenant_id
        left join goods_services.goods_services_type t on t.organization_uid = f.organization_uid and t.type_code = f.type_code
        left join goods_services.hs_code h on h.hs_code = f.hs_code
    ) s;
  return jsonb_build_object('total', v_total, 'rows', v_rows);
end $function$;

create or replace function public.fn_items_page(p_tenant uuid default null, p_q text default null, p_type text default null, p_status text default null, p_offset integer default 0, p_limit integer default 100)
returns jsonb language sql stable security definer set search_path to '' as $$ select public.fn_items_page_by(p_tenant, p_q, p_type, p_status, p_offset, p_limit, null, false) $$;

CREATE OR REPLACE FUNCTION public.mdx_page_by(p_table uuid, p_q text, p_offset integer, p_limit integer, p_tenant uuid, p_sort text, p_down boolean)
 RETURNS TABLE(tenant_id uuid, row_key text, data jsonb, updated_at timestamp with time zone, assigned_tenants uuid[], assigned_departments uuid[], total bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare t public.mdx_tables; lvl text; tid uuid := public.current_tenant_id(); linked uuid[];
        dep uuid := (select department_id from public.users where id = public.fn_me());
        v_filter boolean; b text; own text; src text; v_where text; v_word text; v_order text := 'r.row_key'; v_at text := 'null::bigint';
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
  -- by a column of the list, or by the organization a row belongs to; numbers as numbers, empty ones last
  if p_sort = 'ORGANIZATION' then v_word := '(select o.legal_name_en from core.organizations o where o.organization_id = r.tenant_id)';
  elsif exists (select 1 from jsonb_array_elements(t.cols) c where c ->> 'n' = p_sort) then v_word := format('(r.data ->> %L)', p_sort); end if;
  if v_word is not null then
    v_order := format('coalesce(%1$s, '''') = '''', public.fn_number_in(%1$s) %2$s nulls last, lower(%1$s) %2$s, r.row_key', v_word, case when p_down then 'desc' else 'asc' end);
    v_at := 'row_number() over (order by ' || v_order || ')';
  end if;
  own := substring(b from 'FROM md\.([a-z0-9_]+)\s*$');  -- the list is one md table, with (tenant_id, row_key) as its key
  if own is not null then
    src := b || case when coalesce(p_q, '') = '' then ''
      when own = 'unl' and length(p_q) >= 3 then ' where md.unl_search(unl) ilike ''%''||$8||''%'''  -- uses md.ix_unl_search
      when own = 'hsc' and length(p_q) >= 3 then ' where md.hsc_search(hsc) ilike ''%''||$8||''%'''  -- uses md.ix_hsc_search
      else format(' where %I::text ilike ''%%''||$8||''%%''', own) end;
    return query execute 'with k as materialized (
        select r.tenant_id, r.row_key, count(*) over () as n, ' || v_at || ' as at from (' || src || ') r where ' || v_where || '
         order by ' || v_order || ' offset greatest($9,0) limit least(greatest($10,1), 500))
      select r.tenant_id, r.row_key, r.data, r.updated_at, r.assigned_tenants, r.assigned_departments, k.n
        from k join (' || b || ') r on r.tenant_id = k.tenant_id and r.row_key = k.row_key order by k.at, r.row_key'
    using lvl, t.scope::text, linked, tid, dep, v_filter, t.code, p_q, p_offset, p_limit, p_tenant;
    return;
  end if;
  return query execute 'with f as (
      select r.tenant_id, r.row_key, r.data, r.updated_at, r.assigned_tenants, r.assigned_departments from (' || b || ') r where ' || v_where || ')
    select r.tenant_id, r.row_key, r.data, r.updated_at, r.assigned_tenants, r.assigned_departments, count(*) over () from f r
     order by ' || v_order || ' offset greatest($9,0) limit least(greatest($10,1), 500)'
  using lvl, t.scope::text, linked, tid, dep, v_filter, t.code, p_q, p_offset, p_limit, p_tenant;
end $function$;

create or replace function public.mdx_page_co(p_table uuid, p_q text, p_offset integer, p_limit integer, p_tenant uuid)
returns table (tenant_id uuid, row_key text, data jsonb, updated_at timestamptz, assigned_tenants uuid[], assigned_departments uuid[], total bigint)
language sql stable security definer set search_path to '' as $$ select * from public.mdx_page_by(p_table, p_q, p_offset, p_limit, p_tenant, null, false) $$;

revoke all on function public.fn_number_in(text), public.fn_items_page_by(uuid, text, text, text, integer, integer, text, boolean), public.mdx_page_by(uuid, text, integer, integer, uuid, text, boolean) from public, anon;
grant execute on function public.fn_number_in(text), public.fn_items_page_by(uuid, text, text, text, integer, integer, text, boolean), public.mdx_page_by(uuid, text, integer, integer, uuid, text, boolean) to authenticated, service_role;

select public.fn_app_change_note('Tables', 'Every table of the app sorts: a click on the name of a column sorts it ascending, a second click descending, a third click brings the order of the page back. The line between two column names is dragged to make a column wider or narrower. The button COLUMNS above a table shows, hides and moves columns and sets the font size of the table. Everything is kept for each person and each table.');
