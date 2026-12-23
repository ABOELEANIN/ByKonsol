-- The slowest database calls (grade22): the lists kept in the browser and the counts in Master Data.
-- Every answer stays the same; only the way to get it changes.

-- 1. Which organizations are linked to mine: read once as sets, not one function call per partner.
create or replace function public.mdx_linked_tenants()
 returns uuid[]
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  with me as materialized (select public.current_tenant_id() tid),
  mo as materialized (select tl.org_uid org from core.org_tenant_link tl, me where tl.tenant_id = me.tid),
  approved as materialized (
    select case when c.from_tenant = me.tid then c.to_tenant else c.from_tenant end other
      from public.organization_connections c, me where c.status = 'approved' and me.tid in (c.from_tenant, c.to_tenant)),
  portal as materialized (select r.org_uid from core.org_role r where r.role in ('PLT', 'PCL') and r.active),
  is_partner as materialized (select distinct l.partner_uid from core.partner_code_link l where l.prt_type in ('VND', 'CUS', 'LSP')),
  me_partner as materialized (
    select exists (select 1 from core.organizations o, me where o.company_id = me.tid
                      and o.org_uid not in (select org_uid from portal) and o.org_uid in (select partner_uid from is_partner)) yes)
  select array_remove(array_agg(distinct q.x), null) from (
    select tid x from me
    union all
    select o.company_id from mo
      join core.organization_partners cp on cp.company_uid = mo.org
      join core.org_tenant_link tp on tp.org_uid = cp.partner_uid
      join core.organizations o on o.company_id = tp.tenant_id
     where (o.org_uid not in (select org_uid from portal) and o.org_uid in (select partner_uid from is_partner))
        or o.company_id in (select other from approved)
    union all
    select tl.tenant_id from mo
      join core.organization_partners cp on cp.partner_uid = mo.org
      join core.org_tenant_link tl on tl.org_uid = cp.company_uid
     where (select yes from me_partner) or tl.tenant_id in (select other from approved)
  ) q
$function$;

-- 2. Reference lists: the linked organizations are only read where the answer depends on them, and a list that is
--    the same for everyone (currencies, countries, units ...) is kept once instead of once per person's context.
create or replace function public.fn_cache_mdx_build(p_code text)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
declare t public.mdx_tables; lvl text; tid uuid := public.current_tenant_id(); linked uuid[];
        dep uuid := (select department_id from public.users where id = public.fn_me()); b text; v jsonb;
begin
  if upper(p_code) not in ('CUR', 'CNT', 'UOM', 'INC', 'DTY', 'PRT') then raise exception 'Not a cached list: %', p_code; end if;
  select * into t from public.mdx_tables m where m.code = upper(p_code) and (m.tenant_id is null or m.tenant_id = tid)
   order by m.tenant_id nulls last limit 1;
  if not found or not public.mdx_can_see(t) then return jsonb_build_object('key_col', null, 'rows', '[]'::jsonb); end if;
  lvl := public.mdx_level(t);
  if lvl = 'R' and t.scope::text <> 'portal' then linked := public.mdx_linked_tenants(); end if;
  b := public.mdx_branch_sql(t.id);
  if b is null then return jsonb_build_object('key_col', null, 'rows', '[]'::jsonb); end if;
  execute format($q$
    select coalesce(jsonb_agg(jsonb_build_array(r.row_key, r.data) order by r.row_key), '[]'::jsonb) from (%s) r
    where ($1 = 'F'
        or ($1 = 'R' and ($2 = 'portal' or r.tenant_id = any($3)))
        or ($1 = 'O' and ($2 = 'portal' or r.tenant_id = $4))
        or ($1 = 'RO' and r.tenant_id = $4)
        or ($1 = 'A' and ($4 = any(r.assigned_tenants) or (r.tenant_id = $4 and $5 = any(r.assigned_departments)))))$q$, b)
    into v using lvl, t.scope::text, linked, tid, dep;
  return jsonb_build_object('key_col', t.key_cols[1], 'rows', v);
end $function$;

create or replace function public.fn_cache_mdx(p_code text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare c text := upper(coalesce(p_code, '')); t public.mdx_tables; tid uuid := public.current_tenant_id();
        lvl text; v_ctx text; v_key text; v_ver bigint; v_body jsonb; v_used timestamptz;
begin
  if c not in ('CUR', 'CNT', 'UOM', 'INC', 'DTY', 'PRT') then raise exception 'Not a cached list: %', p_code; end if;
  select * into t from public.mdx_tables m where m.code = c and (m.tenant_id is null or m.tenant_id = tid)
   order by m.tenant_id nulls last limit 1;
  if not found or not public.mdx_can_see(t) then return public.fn_cache_mdx_build(c); end if;
  lvl := public.mdx_level(t);
  -- everything the answer depends on: the table and the level, and only where the rows differ by person also the
  -- organization, the linked organizations and the department
  v_ctx := md5(concat_ws('|', 'v2', t.id, lvl, t.scope,
             case when lvl = 'F' or (lvl in ('R', 'O') and t.scope::text = 'portal') then 'same for all'
                  when lvl = 'R' then concat_ws('|', tid, public.mdx_linked_tenants()::text)
                  when lvl = 'A' then concat_ws('|', tid, (select department_id from public.users where id = public.fn_me()))
                  else tid::text end));
  v_key := case when c = 'PRT' then 'partners:ANY' else 'mdx:' || c end;
  for i in 1..2 loop
    select coalesce(max(version), 0) into v_ver from public.cache_versions where list_key = v_key;
    select body, last_used_at into v_body, v_used from public.cache_mdx_blob where code = c and ctx = v_ctx and version = v_ver;
    if v_body is not null then
      if v_used < now() - interval '1 hour' then
        begin update public.cache_mdx_blob set last_used_at = now() where code = c and ctx = v_ctx; exception when others then null; end;
      end if;
      return v_body;
    end if;
    -- one person builds it, the others wait for that copy instead of building the same list again
    if i = 1 then perform pg_advisory_xact_lock(hashtextextended('cache_mdx_blob:' || c || v_ctx, 0)); end if;
  end loop;
  v_body := public.fn_cache_mdx_build(c);
  begin
    insert into public.cache_mdx_blob(code, ctx, version, body, built_at, last_used_at) values (c, v_ctx, v_ver, v_body, now(), now())
    on conflict (code, ctx) do update set version = excluded.version, body = excluded.body, built_at = now(), last_used_at = now();
    delete from public.cache_mdx_blob where last_used_at < now() - interval '14 days';
  exception when others then null;
  end;
  return v_body;
end $function$;

-- 3. Ports: a stored copy, like the other lists. It was put together from all 41,000 places on every call.
create or replace function public.fn_cache_ports()
 returns jsonb
 language plpgsql
 volatile security definer
 set search_path to ''
as $function$
declare v_ver bigint; v_body jsonb; v_used timestamptz;
begin
  if auth.uid() is null then return null; end if;
  for i in 1..2 loop
    select coalesce(max(version), 0) into v_ver from public.cache_versions where list_key = 'mdx:UNL';
    select body, last_used_at into v_body, v_used from public.cache_mdx_blob where code = 'UNL' and ctx = 'ports' and version = v_ver;
    if v_body is not null then
      if v_used < now() - interval '1 hour' then
        begin update public.cache_mdx_blob set last_used_at = now() where code = 'UNL' and ctx = 'ports'; exception when others then null; end;
      end if;
      return v_body;
    end if;
    if i = 1 then perform pg_advisory_xact_lock(hashtextextended('cache_mdx_blob:ports', 0)); end if;
  end loop;
  select coalesce(jsonb_agg(jsonb_build_array(x.unl_code, x.unl_name, x.cnt_code, x.cnt_name,
                    coalesce(x.seaport, false), coalesce(x.airport, false), coalesce(x.dryport, false))
                    order by x.unl_code), '[]'::jsonb)
    into v_body from md.unl x where coalesce(x.active, true);
  begin
    insert into public.cache_mdx_blob(code, ctx, version, body, built_at, last_used_at) values ('UNL', 'ports', v_ver, v_body, now(), now())
    on conflict (code, ctx) do update set version = excluded.version, body = excluded.body, built_at = now(), last_used_at = now();
  exception when others then null;
  end;
  return v_body;
end $function$;

-- 4. Items: the list is built by one function, which the job below also uses to have it ready before anyone asks.
create or replace function public.fn_cache_items_build(p_co text, p_lang text)
 returns jsonb
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  with made as materialized (select distinct r.item_code from item.recipe r where r.company_uid = p_co and r.status <> 'RETIRED'),
  -- English is always in the item itself; the other languages are kept apart in item.item_names
  nm as materialized (select e.key code, e.value nm from item.item_names b, jsonb_each_text(b.names -> p_lang) e
                       where b.company_uid = p_co and p_lang <> 'en')
  select jsonb_build_object('company', p_co, 'rows', coalesce(
    jsonb_agg(jsonb_build_array(
             i.item_code, i.description, i.name_i18n ->> 'ar', i.base_uom, i.hs_code, i.type_code, i.status, i.barcode,
             nullif(jsonb_strip_nulls(jsonb_build_object('en', i.name_i18n ->> 'en', p_lang,
                      coalesce(i.name_i18n ->> p_lang, case when i.name_i18n ? 'en' then x.nm end))), '{}'::jsonb),
             t.kind, i.is_manufacturable, m.item_code is not null)
           order by i.item_code), '[]'::jsonb))
    from item.item i
    left join item.item_type t on t.company_uid = i.company_uid and t.type_code = i.type_code
    left join nm x on x.code = i.item_code
    left join made m on m.item_code = i.item_code
   where i.company_uid = p_co
$function$;
revoke all on function public.fn_cache_items_build(text, text) from public, anon, authenticated;
grant execute on function public.fn_cache_items_build(text, text) to service_role;

create or replace function public.fn_cache_items(p_lang text default 'en'::text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare v_co text; v_ver bigint; v_body jsonb; v_used timestamptz; v_lang text := coalesce(nullif(p_lang,''),'en');
begin
  begin v_co := item.screen_company(null); exception when others then return null; end;
  if v_co is null then return null; end if;
  for i in 1..2 loop
    select coalesce(max(version),0) into v_ver from public.cache_versions where list_key = 'items:' || v_co;
    select body, last_used_at into v_body, v_used from public.cache_items_blob where company = v_co and lang = v_lang and version = v_ver;
    if v_body is not null then
      if v_used < now() - interval '1 hour' then
        begin
          update public.cache_items_blob set last_used_at = now() where company = v_co and lang = v_lang;
        exception when others then null;
        end;
      end if;
      return v_body;
    end if;
    if i = 1 then perform pg_advisory_xact_lock(hashtextextended('cache_items_blob:' || v_co || v_lang, 0)); end if;
  end loop;
  v_body := public.fn_cache_items_build(v_co, v_lang);
  insert into public.cache_items_blob(company, lang, version, body, built_at, last_used_at) values (v_co, v_lang, v_ver, v_body, now(), now())
  on conflict (company, lang) do update set version = excluded.version, body = excluded.body, built_at = now(), last_used_at = now();
  return v_body;
end $function$;

-- 5. Partners: roles and portal accounts are read once for all partners, not again for each one.
create or replace function public.fn_partner_list_v2_build(p_company uuid default null::uuid)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to 'public', 'core', 'pg_temp'
as $function$
declare
  v_sa boolean := is_super_admin();
  v_dir uuid[] := public.fn_director_companies();
  v_all boolean := p_company is null and (v_sa or cardinality(v_dir) > 0);
  v_company uuid := coalesce(p_company, current_tenant_id());
  v_co text := core.tenant_org(v_company);
  v_pa boolean := is_platform_admin();
  v_every boolean := coalesce(v_all and v_sa, false);
  v_orgs text[];
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if not (v_pa or v_company = current_tenant_id() or v_company = any(v_dir)) then raise exception 'You can only see your own organization''s partners'; end if;
  v_orgs := array(select tl.org_uid from core.org_tenant_link tl where v_all and tl.tenant_id = any(v_dir)) || v_co;
  return (
    with roles as materialized (
      select pr.company_uid, pr.partner_uid, jsonb_agg(distinct pr.role_code) codes from core.organization_partner_roles pr
       where pr.valid_to is null or pr.valid_to >= current_date group by 1, 2)
    select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'key', l.internal_code,
      'name', coalesce(case when cp.internal_code = l.internal_code then cp.display_name end, o.legal_name_en, o.legal_name_ar),
      'name_ar', o.legal_name_ar,
      'tax_id', coalesce(case when o.status <> 'UNREGISTERED' then o.tax_id end, nullif(cp.custom_fields->>'TAX_ID', '')),
      'country', coalesce(o.country_code::text, nullif(cp.custom_fields->>'CNT_CODE', '')),
      'type', l.prt_type,
      'city', nullif(cp.custom_fields->>'CITY', ''),
      'active', cp.status = 'ACTIVE' and coalesce(cp.is_active, true),
      'org_uid', o.org_uid, 'org_status', o.status, 'partner_status', cp.status,
      'roles', ro.codes,
      'stakeholder_id', pc.company_id, 'approval', coalesce(cp.approval_status, 'approved'), 'verified', pc.tax_id_verified,
      -- the same rule as core.portal_account: a client, or a partner, but not the platform itself
      'portal_company', case when pc.org_uid not in (select r.org_uid from core.org_role r where r.role = 'PLT' and r.active)
                              and (pc.org_uid in (select r.org_uid from core.org_role r where r.role = 'PCL' and r.active)
                                   or pc.org_uid in (select l2.partner_uid from core.partner_code_link l2
                                                      where l2.prt_type in ('VND', 'CUS', 'LSP') and l2.partner_uid is not null))
                             then pc.company_id end,
      'requested_at', cp.created_at,
      'tenant_id', tl.tenant_id, 'company', tc.legal_name_en))
      order by lower(coalesce(case when cp.internal_code = l.internal_code then cp.display_name end, o.legal_name_en, l.internal_code)), l.internal_code, l.company_uid), '[]'::jsonb)
    from core.partner_code_link l
    join core.org_tenant_link tl on tl.org_uid = l.company_uid
    join core.organizations tc on tc.company_id = tl.tenant_id
    join core.organizations o on o.org_uid = l.partner_uid
    left join core.organization_partners cp on cp.company_uid = l.company_uid and cp.partner_uid = l.partner_uid
    left join core.org_tenant_link tp on tp.org_uid = l.partner_uid
    left join core.organizations pc on pc.company_id = tp.tenant_id
    left join roles ro on ro.company_uid = l.company_uid and ro.partner_uid = l.partner_uid
    where (v_every or l.company_uid = any(v_orgs))
      and (v_pa or coalesce(l.prt_type, '') in ('VND', 'CUS', 'LSP')));
end $function$;

create or replace function public.fn_partner_list_v2(p_company uuid default null::uuid)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'core', 'pg_temp'
as $function$
declare
  v_sa boolean := is_super_admin();
  v_dir uuid[] := public.fn_director_companies();
  v_all boolean := p_company is null and (v_sa or cardinality(v_dir) > 0);
  v_company uuid := coalesce(p_company, current_tenant_id());
  v_co text := core.tenant_org(v_company);
  v_pa boolean := is_platform_admin();
  v_key text; v_ver bigint; v_body jsonb;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if not (v_pa or v_company = current_tenant_id() or v_company = any(v_dir)) then raise exception 'You can only see your own organization''s partners'; end if;
  v_key := md5(jsonb_build_array(v_pa, v_sa, v_all, v_co,
             case when v_all and not v_sa then (select array_agg(x order by x) from unnest(v_dir) x) end)::text);
  for i in 1..2 loop
    select coalesce(max(version),0) into v_ver from public.cache_versions where list_key = 'partners:ANY';
    select body into v_body from public.cache_partner_blob where ctx_key = v_key and version = v_ver and day = current_date;
    if v_body is not null then return v_body; end if;
    if i = 1 then perform pg_advisory_xact_lock(hashtextextended('cache_partner_blob:' || v_key, 0)); end if;
  end loop;
  v_body := public.fn_partner_list_v2_build(p_company);
  insert into public.cache_partner_blob(ctx_key, version, day, body) values (v_key, v_ver, current_date, v_body)
  on conflict (ctx_key) do update set version = excluded.version, day = excluded.day, body = excluded.body, built_at = now();
  return v_body;
end $function$;

-- 6. Counts in Master Data (always over 3 seconds for real users): the hidden partner types as one set,
--    and the linked organizations only once and only where needed.
create or replace function public.mdx_branch_pick(p_parts text[], p_table uuid)
 returns text
 language plpgsql
 immutable
 set search_path to 'public'
as $function$
declare b text; p int; tag text := ''''||p_table||'''::uuid AS table_id';
begin
  if p_table is null then return null; end if;
  select x into b from unnest(p_parts) x where strpos(x, tag) > 0 limit 1;
  if b is null then return null; end if;
  p := strpos(b, 'FROM ( SELECT '||tag);
  if p > 0 then b := substr(b, p + 7); end if;
  p := strpos(b, E') u\n  WHERE');
  if p > 0 then b := left(b, p - 1); end if;
  return b;
end $function$;
revoke all on function public.mdx_branch_pick(text[], uuid) from public, anon, authenticated;
grant execute on function public.mdx_branch_pick(text[], uuid) to service_role;

create or replace function public.mdx_branch_sql(p_table uuid)
 returns text
 language sql
 stable
 set search_path to 'public'
as $function$
  select public.mdx_branch_pick(regexp_split_to_array(pg_get_viewdef('public.mdx_rows'::regclass), E'\n        UNION ALL\n'), p_table)
$function$;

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
begin
  for t in select * from public.mdx_tables loop
    if not public.mdx_can_see(t) then continue; end if;
    lvl := public.mdx_level(t);
    if lvl = 'R' and t.scope::text <> 'portal' and linked is null then linked := public.mdx_linked_tenants(); end if;
    -- the same rule as public.mdx_partner_hidden
    v_show := case when v_pa then ''
      when t.code = 'PRT' then $w$ and coalesce(r.data->>'PRT_TYPE', '') in ('VND', 'CUS', 'LSP')$w$
      when t.code in ('PRC', 'PRB', 'PDP', 'PUS') then
        $w$ and not exists (select 1 from core.partner_code_link l join core.org_tenant_link tl on tl.org_uid = l.company_uid
              where tl.tenant_id = r.tenant_id and l.internal_code = r.data->>'PRT_CODE' and l.internal_code <> ''
                and l.prt_type not in ('VND', 'CUS', 'LSP'))$w$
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
      into c using lvl, t.scope::text, linked, tid, dep;
    end if;
    table_id := t.id; n := c; return next;
  end loop;
end $function$;

-- 7. After items or ports change, have the new list ready before the next person opens a page.
--    Waits for one quiet minute, so a large import is not followed by a rebuild after each step.
create or replace function public.fn_cache_prewarm()
 returns integer
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare r record; n integer := 0;
begin
  if not pg_try_advisory_xact_lock(hashtextextended('fn_cache_prewarm', 0)) then return 0; end if;
  for r in select b.company, b.lang, v.version from public.cache_items_blob b
             join public.cache_versions v on v.list_key = 'items:' || b.company
            where b.version <> v.version and v.changed_at < now() - interval '1 minute'
              and b.last_used_at > now() - interval '3 days'
            order by b.last_used_at desc limit 2 loop
    update public.cache_items_blob set version = r.version, body = public.fn_cache_items_build(r.company, r.lang), built_at = now()
     where company = r.company and lang = r.lang;
    n := n + 1;
  end loop;
  return n;
end $function$;
revoke all on function public.fn_cache_prewarm() from public, anon, authenticated;
grant execute on function public.fn_cache_prewarm() to service_role;
select cron.schedule('cache-prewarm', '*/2 * * * *', 'select public.fn_cache_prewarm()');
