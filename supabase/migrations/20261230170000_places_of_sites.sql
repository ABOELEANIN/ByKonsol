-- Every site has a defined place (owner, 30 Dec 2026): a UN/LOCODE, or a location of the list LOCATIONS & SITES of a Portal Customer.
-- docs/adr/0071. Nothing is filled in here: sites that have no place yet stay as they are and are listed until somebody chooses one.
-- Undo: the function bodies of the migrations before this one, then drop the new functions and the columns place_tenant, place_loc (both tables), goods_services.site.loc_code, md.loc.lat, md.loc.lon.
set local lock_timeout = '3s';

-- 1. A location can say where it stands on the map
alter table md.loc add column if not exists lat double precision constraint loc_lat_check check (lat between -90 and 90),
  add column if not exists lon double precision constraint loc_lon_check check (lon between -180 and 180);
comment on column md.loc.lat is 'Latitude in degrees, WGS 84. Empty: not known';
comment on column md.loc.lon is 'Longitude in degrees, WGS 84. Empty: not known';

-- 2. The place of a site
alter table core.org_locations add column if not exists place_tenant uuid, add column if not exists place_loc text;
alter table goods_services.site add column if not exists loc_code text, add column if not exists place_tenant uuid, add column if not exists place_loc text;
do $do$
declare t text;
begin
  foreach t in array array['core.org_locations', 'goods_services.site'] loop
    execute format('alter table %s add constraint %s_place_unlocode_fkey foreign key (loc_code) references md.unl (unl_code) on update cascade deferrable', t, split_part(t, '.', 2));
    execute format('alter table %s add constraint %s_place_location_fkey foreign key (place_tenant, place_loc) references md.loc (tenant_id, row_key) on update cascade deferrable', t, split_part(t, '.', 2));
    execute format('alter table %s add constraint %s_one_place_check check ((place_tenant is null) = (place_loc is null) and (loc_code is null or place_loc is null))', t, split_part(t, '.', 2));
    execute format('comment on column %s.loc_code is %L', t, 'Place of the site: UN/LOCODE (md.unl.unl_code). Empty when the place is a location (place_loc) or not chosen yet');
    execute format('comment on column %s.place_loc is %L', t, 'Place of the site: code of a location in LOCATIONS & SITES (md.loc.row_key) of the organization place_tenant');
    execute format('comment on column %s.place_tenant is %L', t, 'Organization whose list LOCATIONS & SITES holds the location place_loc');
  end loop;
end $do$;
create index if not exists ix_org_locations_loc_code on core.org_locations (loc_code) where loc_code is not null;
create index if not exists ix_org_locations_place on core.org_locations (place_tenant, place_loc) where place_loc is not null;
create index if not exists ix_site_loc_code on goods_services.site (loc_code) where loc_code is not null;
create index if not exists ix_site_place on goods_services.site (place_tenant, place_loc) where place_loc is not null;

-- 3. The lists: latitude and longitude of a location; the list of branches keeps its location code and gets the UN/LOCODE beside it
do $do$
declare v text;
begin
  if exists (select 1 from public.mdx_tables where code = 'LOC') then return; end if;
  -- a database built from the files has no rows in public.mdx_tables, so there the view gets the same columns here
  v := pg_get_viewdef('public.mdx_rows'::regclass);
  if position('''ADDRESS'', loc.address' in v) = 0 or position('l.loc_code,' in v) = 0 or position('''LOC_CODE'', src_prb.loc_code' in v) = 0 then raise exception 'public.mdx_rows: the lists LOC and PRB were not found'; end if;
  v := replace(v, '''ADDRESS'', loc.address', '''ADDRESS'', loc.address, ''LAT'', loc.lat, ''LON'', loc.lon');
  v := replace(v, 'l.loc_code,', 'l.place_loc as loc_code, l.loc_code as unl_code,');
  v := replace(v, '''LOC_CODE'', src_prb.loc_code', '''LOC_CODE'', src_prb.loc_code, ''UNL_CODE'', src_prb.unl_code');
  execute 'create or replace view public.mdx_rows as ' || v;
end $do$;
update public.mdx_tables t set core_sql = replace(core_sql, 'l.loc_code,', 'l.place_loc as loc_code, l.loc_code as unl_code,'), updated_at = now(),
  cols = (select jsonb_agg(x.c order by x.o, x.i) from (select e.c, e.o, 0 i from jsonb_array_elements(t.cols) with ordinality e (c, o)
    union all select '{"n": "UNL_CODE", "t": "text", "ref": "UNL"}', e.o, 1 from jsonb_array_elements(t.cols) with ordinality e (c, o) where e.c ->> 'n' = 'LOC_CODE') x)
 where code = 'PRB' and not cols @> '[{"n": "UNL_CODE"}]';
update public.mdx_tables t set updated_at = now(),
  cols = (select jsonb_agg(x.c order by x.o, x.i) from (select e.c, e.o, 0 i from jsonb_array_elements(t.cols) with ordinality e (c, o)
    union all select n.c, e.o, n.i from jsonb_array_elements(t.cols) with ordinality e (c, o), (values ('{"n": "LAT", "t": "number"}'::jsonb, 1), ('{"n": "LON", "t": "number"}', 2)) n (c, i) where e.c ->> 'n' = 'ADDRESS') x)
 where code = 'LOC' and not cols @> '[{"n": "LAT"}]';

-- 4. A place in one word: UNL:<UN/LOCODE>, or LOC:<organization>:<location code>
create function core.fn_place_of(p_unl text, p_tenant uuid, p_loc text) returns text language sql immutable set search_path to '' as $$
  select case when p_loc is not null then 'LOC:' || p_tenant || ':' || p_loc when p_unl is not null then 'UNL:' || p_unl end $$;
comment on function core.fn_place_of(text, uuid, text) is 'The place of a site in one word: UNL:<UN/LOCODE> or LOC:<organization>:<location code>; empty when none is chosen';

create function core.fn_place_town(u md.unl) returns text language sql immutable set search_path to '' as $$
  select case when u.airport then coalesce(u.un_name, u.unl_name) else u.unl_name end $$;
comment on function core.fn_place_town(md.unl) is 'The town of a UN/LOCODE: where the list names the airport, the name in the list of the United Nations';

create function core.fn_place_name(p_unl text, p_tenant uuid, p_loc text) returns text language sql stable security definer set search_path to '' as $$
  select case when p_loc is not null then (select l.row_key || ' · ' || coalesce(l.loc_name, l.city, '') from md.loc l where l.tenant_id = p_tenant and l.row_key = p_loc)
    when p_unl is not null then (select u.unl_code || ' · ' || coalesce(core.fn_place_town(u), '') from md.unl u where u.unl_code = p_unl) end $$;
comment on function core.fn_place_name(text, uuid, text) is 'The place of a site for people: its code and name';

create function core.fn_place_owner(p_tenant uuid) returns uuid language sql stable security definer set search_path to '' as $$
  select case when p_tenant = public.current_tenant_id() or exists (select 1 from core.organizations o join core.org_role r on r.org_uid = o.org_uid::text and r.role = 'PCL' and r.active where o.organization_id = p_tenant)
    then p_tenant else public.current_tenant_id() end $$;
comment on function core.fn_place_owner(uuid) is 'Whose list LOCATIONS & SITES the places of an organization come from: its own when it is a Portal Customer, else that of the person who works on it';

create function core.fn_place_read(p_place text, p_owner uuid, p_country text, p_old text, out unl text, out tenant uuid, out loc text, out country text, out city text)
language plpgsql stable security definer set search_path to '' as $$
declare v text := nullif(btrim(p_place), '');
begin
  if v is null then raise exception 'Choose a UN/LOCODE or a location for this site' using errcode = 'BKORD'; end if;
  if v like 'UNL:%' then
    select u.unl_code, u.cnt_code, core.fn_place_town(u) into unl, country, city from md.unl u where u.unl_code = substr(v, 5) and (coalesce(u.active, true) or v = p_old);
  elsif v ~ '^LOC:[0-9a-f-]{36}:.' and (split_part(v, ':', 2)::uuid = p_owner or v = p_old) then
    select l.row_key, l.tenant_id, l.cnt_code, l.city into loc, tenant, country, city from md.loc l
      where l.tenant_id = split_part(v, ':', 2)::uuid and l.row_key = substr(v, 42) and (coalesce(l.active, true) or v = p_old);
  end if;
  if unl is null and loc is null then raise exception 'This place is not in the list' using errcode = 'BKORD'; end if;
  if country <> nullif(btrim(p_country), '') then raise exception 'This place is in another country than the site' using errcode = 'BKORD'; end if;
end $$;
comment on function core.fn_place_read(text, uuid, text, text) is 'Checks the place that was chosen for a site: it must exist, be in the country of the site, and a location must be of the right organization, unless it is the place the site already has';

-- whose locations a person may look through
create function core.fn_place_may(p_owner uuid) returns boolean language sql stable security definer set search_path to '' as $$
  select coalesce(p_owner = public.current_tenant_id() or public.is_platform_admin() or p_owner = any (coalesce(public.fn_director_companies(), '{}'::uuid[])), false) $$;
comment on function core.fn_place_may(uuid) is 'Whether the person works in, directs or administers the organization whose locations are asked for';

create function public.fn_place_search(p_tenant uuid, p_q text, p_country text default null, p_limit integer default 20)
returns table (place text, code text, name text, country text, country_name text, kind text) language plpgsql stable security definer set search_path to '' as $$
declare v_owner uuid := core.fn_place_owner(coalesce(p_tenant, public.current_tenant_id())); q text := btrim(coalesce(p_q, '')); v_like text; n integer := least(greatest(coalesce(p_limit, 20), 1), 50);
begin
  if auth.uid() is null then return; end if;
  if q ~ '^UNL:' then
    return query select 'UNL:' || u.unl_code, u.unl_code, core.fn_place_town(u), u.cnt_code, u.cnt_name, 'UN/LOCODE'::text from md.unl u where u.unl_code = substr(q, 5);
    return;
  end if;
  if not core.fn_place_may(v_owner) then return; end if;
  if q ~ '^LOC:' then
    return query select q, l.row_key, l.loc_name, l.cnt_code, c.cnt_name, 'LOCATION'::text from md.loc l left join md.cnt c on c.cnt_code = l.cnt_code
      where l.tenant_id = v_owner and q = core.fn_place_of(null, l.tenant_id, l.row_key);
    return;
  end if;
  v_like := '%' || replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  return query select core.fn_place_of(null, l.tenant_id, l.row_key), l.row_key, l.loc_name, l.cnt_code, c.cnt_name, 'LOCATION'::text
    from md.loc l left join md.cnt c on c.cnt_code = l.cnt_code
    where l.tenant_id = v_owner and coalesce(l.active, true) and (nullif(p_country, '') is null or l.cnt_code = p_country or l.cnt_code is null)
      and (l.row_key ilike v_like or l.loc_name ilike v_like or l.city ilike v_like)
    order by l.row_key ilike substr(v_like, 2) desc, l.parent_loc is null desc, l.row_key limit case when length(q) < 2 then n else greatest(n / 2, 1) end;
  if length(q) < 2 then return; end if;
  return query select 'UNL:' || u.unl_code, u.unl_code, core.fn_place_town(u), u.cnt_code, u.cnt_name, 'UN/LOCODE'::text from md.unl u
    where coalesce(u.active, true) and (nullif(p_country, '') is null or u.cnt_code = p_country)
      and (u.unl_code ilike substr(v_like, 2) or u.unl_name ilike v_like or u.un_name ilike v_like or u.airports ilike v_like)
    order by u.unl_code = upper(q) desc, lower(q) in (lower(u.unl_name), lower(u.un_name)) desc, u.unl_name ilike substr(v_like, 2) desc, u.unl_name limit n;
end $$;
comment on function public.fn_place_search(uuid, text, text, integer) is 'Places for a site: the locations of the organization first, then UN/LOCODE; with a place in one word it answers that place alone';

create function public.fn_place_new(p_tenant uuid, p jsonb) returns text language plpgsql set search_path to '' as $$
declare v_owner uuid := core.fn_place_owner(coalesce(p_tenant, public.current_tenant_id())); v_tab uuid := (select id from public.mdx_tables where code = 'LOC' and tenant_id is null limit 1);
  v_code text := upper(btrim(coalesce(p ->> 'code', ''))); v_cnt text := upper(btrim(coalesce(p ->> 'country', '')));
begin
  if v_code !~ '^[A-Z0-9][A-Z0-9._/-]{0,39}$' then raise exception 'Location code: capital letters, digits and . _ / - only' using errcode = 'BKORD'; end if;
  if btrim(coalesce(p ->> 'name', '')) = '' then raise exception 'Name is required' using errcode = 'BKORD'; end if;
  if btrim(coalesce(p ->> 'city', '')) = '' then raise exception 'City is required' using errcode = 'BKORD'; end if;
  if not exists (select 1 from public.countries where code = v_cnt) then raise exception 'Country is required' using errcode = 'BKORD'; end if;
  if (nullif(btrim(p ->> 'lat'), '') is null) <> (nullif(btrim(p ->> 'lon'), '') is null) then raise exception 'Give both latitude and longitude, or neither' using errcode = 'BKORD'; end if;
  if v_tab is null or not coalesce(public.mdx_write_ok(v_tab, v_owner, '{}'), false) then raise exception 'You can view locations but not add them' using errcode = '42501'; end if;
  if exists (select 1 from public.mdx_rows r where r.table_id = v_tab and r.tenant_id = v_owner and r.row_key = v_code) then raise exception 'This location code already exists' using errcode = 'BKORD'; end if;
  perform public.mdx_upsert_row(jsonb_build_object('table_id', v_tab, 'tenant_id', v_owner, 'row_key', v_code, 'data', jsonb_strip_nulls(jsonb_build_object(
    'LOC_CODE', v_code, 'LOC_NAME', btrim(p ->> 'name'), 'CNT_CODE', v_cnt, 'CITY', btrim(p ->> 'city'), 'ADDRESS', nullif(btrim(p ->> 'address'), ''),
    'LAT', nullif(btrim(p ->> 'lat'), ''), 'LON', nullif(btrim(p ->> 'lon'), ''), 'ACTIVE', 'Y'))));
  return core.fn_place_of(null, v_owner, v_code);
end $$;
comment on function public.fn_place_new(uuid, jsonb) is 'Adds a location to LOCATIONS & SITES while a site is filled in, with the rights and the way of entry of that list, and answers it as a place';

-- 5. The sites that have no place yet
create function core.fn_unplaced() returns table (kind text, id text, organization text, site text, country text, city text, address text, owner uuid) language sql stable security definer set search_path to '' as $$
  with me as materialized (select coalesce(public.is_platform_admin(), false) adm, public.current_tenant_id() t, coalesce(public.fn_is_manager(), false) mgr),
  mine as materialized (select l.org_uid::text org, m.t tenant from me m join core.org_tenant_link l on l.tenant_id = m.t),
  orgs as materialized (
    select x.org from (select m.org from mine m union select p.partner_uid::text from core.organization_partners p join mine m on m.org = p.organization_uid::text) x, me
      where not me.adm and public.fn_can_edit_org(core.tenant_of(x.org)) and (me.mgr or core.tenant_of(x.org) is distinct from me.t))
  select 'ORG', l.site_id::text, coalesce(o.legal_name_en, o.legal_name_ar), coalesce(l.name_en, l.name_ar), l.country_code::text, coalesce(c.name, l.city_name), l.address, core.fn_place_owner(o.organization_id)
    from core.org_locations l join core.organizations o on o.org_uid = l.org_uid left join public.cities c on c.id = l.city_id, me
    where l.loc_code is null and l.place_loc is null and coalesce(l.is_active, true) and (me.adm or l.org_uid::text in (select org from orgs))
  union all
  select 'STOCK', s.organization_uid || '|' || s.site_code, o.legal_name_en, s.site_code || ' · ' || coalesce(s.name_en, s.name_ar), o.country_code::text, null, null, core.fn_place_owner(o.organization_id)
    from goods_services.site s join core.organizations o on o.org_uid = s.organization_uid, me
    where s.loc_code is null and s.place_loc is null and coalesce(s.effective_to >= current_date, true) and (me.adm or (s.organization_uid::text in (select org from mine) and goods_services.can_write(s.organization_uid::text)))
$$;
comment on function core.fn_unplaced() is 'The active sites without a UN/LOCODE or location that the person may change: ORG = core.org_locations, STOCK = goods_services.site';

create function public.fn_sites_without_place(p_q text default null, p_limit integer default 50, p_offset integer default 0) returns jsonb language sql stable security definer set search_path to '' as $$
  with a as materialized (select u.* from core.fn_unplaced() u where (select auth.uid()) is not null
      and (coalesce(btrim(p_q), '') = '' or position(lower(btrim(p_q)) in lower(concat_ws(' ', u.organization, u.site, u.country, u.city, u.address))) > 0))
  select jsonb_build_object('total', (select count(*) from a), 'rows', coalesce((select jsonb_agg(to_jsonb(x)) from (select * from a order by a.organization, a.site, a.id
    limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0)) x), '[]'))
$$;
comment on function public.fn_sites_without_place(text, integer, integer) is 'The sites that still need a UN/LOCODE or a location: own and external for a Portal Customer, all for a portal admin';

create function public.fn_site_place_save(p_kind text, p_id text, p_place text) returns void language plpgsql security definer set search_path to '' as $$
declare u record; v record;
begin
  select * into u from core.fn_unplaced() x where x.kind = p_kind and x.id = p_id;
  if not found then raise exception 'This site already has a place, or you cannot change it' using errcode = 'BKORD'; end if;
  select * into v from core.fn_place_read(p_place, u.owner, u.country, null);
  if p_kind = 'ORG' then
    update core.org_locations set loc_code = v.unl, place_tenant = v.tenant, place_loc = v.loc, country_code = coalesce(country_code, v.country), city_name = coalesce(city_name, v.city) where site_id = p_id::uuid;
  else
    update goods_services.site set loc_code = v.unl, place_tenant = v.tenant, place_loc = v.loc where organization_uid = split_part(p_id, '|', 1) and site_code = split_part(p_id, '|', 2);
  end if;
end $$;
comment on function public.fn_site_place_save(text, text, text) is 'Gives a site of the list of sites without a place its UN/LOCODE or location';

revoke all on function core.fn_place_of(text, uuid, text), core.fn_place_town(md.unl), core.fn_place_name(text, uuid, text), core.fn_place_owner(uuid), core.fn_place_read(text, uuid, text, text), core.fn_place_may(uuid), core.fn_unplaced(),
  public.fn_place_search(uuid, text, text, integer), public.fn_place_new(uuid, jsonb), public.fn_sites_without_place(text, integer, integer), public.fn_site_place_save(text, text, text) from public, anon, authenticated;
-- fn_place_new runs with the rights of the person, so that the rules of the list hold
grant execute on function core.fn_place_of(text, uuid, text), core.fn_place_owner(uuid) to authenticated, service_role;
grant execute on function public.fn_place_search(uuid, text, text, integer), public.fn_place_new(uuid, jsonb), public.fn_sites_without_place(text, integer, integer), public.fn_site_place_save(text, text, text) to authenticated, service_role;

-- 6. The functions that save and show sites
CREATE OR REPLACE FUNCTION md.apply_upsert(p_table uuid, p_tenant uuid, p_key text, p_data jsonb, p_by uuid, p_at uuid[], p_ad uuid[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'md', 'public', 'pg_temp'
as $function$
declare v_code text := (select code from public.mdx_tables where id = p_table);
        v_name text := nullif(btrim(p_data ->> 'DPT_NAME'), '');
        v_act boolean := upper(coalesce(p_data ->> 'ACTIVE', 'Y')) not in ('N', 'NO', 'FALSE', '0');
        v_role text := md.role_of_list(v_code); v_co text; v_pa text; v_rel uuid;
begin
  if v_code is null then raise exception 'Unknown master-data list %', p_table; end if;
  if coalesce(p_key, '') = '' then raise exception 'The key is empty'; end if;
  perform md.write_row(v_code, p_tenant, p_key, coalesce(p_data, '{}'::jsonb), p_by, p_at, p_ad, true);
  if v_code = 'ITM' then
    perform goods_services.sync_item_from_mdx(p_tenant, p_data);
    return;
  elsif v_code = 'DPT' then
    update public.departments set name = coalesce(v_name, name), cost_center = nullif(btrim(p_data ->> 'COST_CENTER'), ''),
           is_active = v_act, updated_at = now()
     where organization_id = p_tenant and code = upper(btrim(p_key));
    if not found then
      insert into public.departments (organization_id, name, code, cost_center, is_active)
      values (p_tenant, coalesce(v_name, upper(btrim(p_key))), upper(btrim(p_key)), nullif(btrim(p_data ->> 'COST_CENTER'), ''), v_act);
    end if;
    return;
  elsif v_code = 'PRT' then
    perform set_config('bk.sync', '1', true);
    v_pa := core.sync_prt_row(p_tenant, p_key, p_data, true);
    perform set_config('bk.sync', '', true);
    v_co := core.tenant_org(p_tenant);
    update core.organization_partners cp
       set display_name = coalesce(nullif(btrim(p_data ->> 'PRT_NAME'), ''), cp.display_name),
           is_active = v_act,
           status = case when cp.status = 'BLACKLISTED' then cp.status when v_act then 'ACTIVE' else 'ON_HOLD' end,
           custom_fields = (coalesce(cp.custom_fields, '{}'::jsonb) - array['NAME_AR','SHORT_CODE','PCT_CODE','FLW_CODE','ORIGIN','CITY','CUR_CODE','CONTACT_EMAIL','STATUS_TAG','TAX_ID','CNT_CODE','PHONE','WEBSITE','LANGUAGE','REG_NO','EORI','AEO'])
             || jsonb_strip_nulls(jsonb_build_object(
                  'NAME_AR', nullif(p_data->>'NAME_AR',''), 'SHORT_CODE', nullif(p_data->>'SHORT_CODE',''), 'PCT_CODE', nullif(p_data->>'PCT_CODE',''),
                  'FLW_CODE', nullif(p_data->>'FLW_CODE',''), 'ORIGIN', nullif(p_data->>'ORIGIN',''), 'CITY', nullif(p_data->>'CITY',''),
                  'CUR_CODE', nullif(p_data->>'CUR_CODE',''), 'CONTACT_EMAIL', nullif(p_data->>'CONTACT_EMAIL',''), 'STATUS_TAG', nullif(p_data->>'STATUS_TAG',''),
                  'TAX_ID', case when nullif(p_data->>'TAX_ID','') is distinct from o.tax_id then nullif(p_data->>'TAX_ID','') end,
                  'CNT_CODE', case when nullif(p_data->>'CNT_CODE','') is distinct from o.country_code::text then nullif(p_data->>'CNT_CODE','') end))
             || coalesce((select jsonb_object_agg(key, value) from jsonb_each(p_data) where key ~ '^X_'), '{}'::jsonb)
             || md.partner_facts(cp.custom_fields, p_data, o.contact_phone),
           updated_at = now()
      from core.organizations o
     where cp.organization_uid = v_co and cp.internal_code = p_key and o.org_uid = cp.partner_uid;
    if p_data ? 'ORG_TYPE' then
      select o.organization_id into v_rel from core.organization_partners cp join core.organizations o on o.org_uid = cp.partner_uid
       where cp.organization_uid = v_co and cp.internal_code = p_key and o.org_type is distinct from nullif(p_data ->> 'ORG_TYPE', '');
      if v_rel is not null then perform public.fn_org_type_set(v_rel, p_data ->> 'ORG_TYPE'); end if;
    end if;
    return;
  elsif v_code = 'PRB' then
    if coalesce(nullif(p_data ->> 'LOC_CODE', ''), nullif(p_data ->> 'UNL_CODE', '')) is null then raise exception 'Choose a UN/LOCODE or a location for this site' using errcode = 'BKORD'; end if;
    v_co := core.tenant_org(p_tenant);
    update core.org_locations set
           name_en = coalesce(nullif(btrim(p_data ->> 'BRN_NAME'), ''), name_en),
           site_type = coalesce(nullif(p_data ->> 'BTY_CODE', ''), site_type),
           is_hq = coalesce(nullif(p_data ->> 'BTY_CODE', '') = 'HQ', is_hq),
           country_code = coalesce(nullif(p_data ->> 'CNT_CODE', ''), country_code::text),
           address = nullif(p_data ->> 'ADDRESS', ''), city_name = nullif(p_data ->> 'CITY', ''),
           parent_code = nullif(p_data ->> 'PARENT_BRN', ''), branch_swift = nullif(p_data ->> 'BRANCH_SWIFT', ''),
           phone = nullif(p_data ->> 'PHONE', ''), email = nullif(p_data ->> 'EMAIL', ''), working_hours = nullif(p_data ->> 'WORKING_HOURS', ''),
           loc_code = case when nullif(p_data ->> 'LOC_CODE', '') is null then nullif(p_data ->> 'UNL_CODE', '') end,
           place_loc = nullif(p_data ->> 'LOC_CODE', ''), place_tenant = case when nullif(p_data ->> 'LOC_CODE', '') is not null then p_tenant end,
           prt_code = coalesce(nullif(p_data ->> 'PRT_CODE', ''), prt_code), is_active = v_act
     where legacy_code = p_key and owner_organization_uid = v_co;
    if found then return; end if;
    v_pa := (select partner_uid from core.organization_partners where organization_uid = v_co and internal_code = nullif(btrim(p_data ->> 'PRT_CODE'), ''));
    if v_pa is null then raise exception 'External organization % not found. Add the external organization first.', coalesce(p_data ->> 'PRT_CODE', '(empty)'); end if;
    insert into core.org_locations (org_uid, site_kind, name_en, name_ar, site_type, is_hq, country_code, address, city_name, parent_code,
                                    branch_swift, phone, email, working_hours, loc_code, place_tenant, place_loc, legacy_code, prt_code, owner_organization_uid, is_active)
    values (v_pa, 'OFFICE', coalesce(nullif(btrim(p_data ->> 'BRN_NAME'), ''), p_key), coalesce(nullif(btrim(p_data ->> 'BRN_NAME'), ''), p_key),
            nullif(p_data ->> 'BTY_CODE', ''), coalesce(p_data ->> 'BTY_CODE', '') = 'HQ', nullif(p_data ->> 'CNT_CODE', ''),
            nullif(p_data ->> 'ADDRESS', ''), nullif(p_data ->> 'CITY', ''), nullif(p_data ->> 'PARENT_BRN', ''), nullif(p_data ->> 'BRANCH_SWIFT', ''),
            nullif(p_data ->> 'PHONE', ''), nullif(p_data ->> 'EMAIL', ''), nullif(p_data ->> 'WORKING_HOURS', ''),
            case when nullif(p_data ->> 'LOC_CODE', '') is null then nullif(p_data ->> 'UNL_CODE', '') end,
            case when nullif(p_data ->> 'LOC_CODE', '') is not null then p_tenant end, nullif(p_data ->> 'LOC_CODE', ''),
            p_key, p_data ->> 'PRT_CODE', v_co, v_act);
    return;
  elsif v_code = 'PUS' then
    v_co := core.tenant_org(p_tenant);
    update public.partner_contacts set
           full_name = coalesce(nullif(btrim(p_data ->> 'FULL_NAME'), ''), full_name), job_title = nullif(p_data ->> 'JOB_TITLE', ''),
           pdp_code = nullif(p_data ->> 'PDP_CODE', ''),
           site_id = coalesce((select site_id from core.org_locations where legacy_code = nullif(p_data ->> 'BRN_CODE', '') and owner_organization_uid = v_co), site_id),
           email = nullif(p_data ->> 'EMAIL', ''), phone = nullif(p_data ->> 'PHONE', ''), mobile = nullif(p_data ->> 'MOBILE', ''),
           top_mgmt = md.yn(p_data ->> 'TOP_MGMT'), manager_code = nullif(p_data ->> 'MANAGER_PUS', ''), regional_code = nullif(p_data ->> 'REGIONAL_PUS', ''),
           escalation = nullif(p_data ->> 'ESCALATION', ''), is_main = coalesce(md.yn(p_data ->> 'MAIN_CONTACT'), false),
           portal_user = md.yn(p_data ->> 'PORTAL_USER'), is_active = v_act
     where legacy_code = p_key and owner_tenant_id = p_tenant;
    if found then return; end if;
    v_rel := (select id from core.organization_partners where organization_uid = v_co and internal_code = nullif(btrim(p_data ->> 'PRT_CODE'), ''));
    if v_rel is null then raise exception 'External organization % not found. Add the external organization first.', coalesce(p_data ->> 'PRT_CODE', '(empty)'); end if;
    insert into public.partner_contacts (relationship_id, tenant_id, owner_tenant_id, site_id, full_name, job_title, pdp_code, email, phone, mobile,
                                         top_mgmt, manager_code, regional_code, escalation, is_main, portal_user, is_active, legacy_code)
    values (v_rel, p_tenant, p_tenant, (select site_id from core.org_locations where legacy_code = nullif(p_data ->> 'BRN_CODE', '') and owner_organization_uid = v_co),
            coalesce(nullif(btrim(p_data ->> 'FULL_NAME'), ''), p_key), nullif(p_data ->> 'JOB_TITLE', ''), nullif(p_data ->> 'PDP_CODE', ''),
            nullif(p_data ->> 'EMAIL', ''), nullif(p_data ->> 'PHONE', ''), nullif(p_data ->> 'MOBILE', ''), md.yn(p_data ->> 'TOP_MGMT'),
            nullif(p_data ->> 'MANAGER_PUS', ''), nullif(p_data ->> 'REGIONAL_PUS', ''), nullif(p_data ->> 'ESCALATION', ''),
            coalesce(md.yn(p_data ->> 'MAIN_CONTACT'), false), md.yn(p_data ->> 'PORTAL_USER'), v_act, p_key);
    return;
  elsif v_role is not null then
    perform md.role_row_save(v_code, p_tenant, p_key, coalesce(p_data, '{}'::jsonb));
    return;
  elsif v_code = 'PTY' then
    perform md.org_type_save(p_key, coalesce(p_data, '{}'::jsonb));
    return;
  end if;
end $function$;

CREATE OR REPLACE FUNCTION core.org_admin_site(o core.organizations, p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
as $function$
declare v_id uuid := nullif(p->>'id', '')::uuid; v_name text := nullif(btrim(p->>'name'), ''); v_city text := nullif(btrim(p->>'city'), '');
        v_country text := upper(nullif(btrim(p->>'country'), '')); v_type text := nullif(p->>'site_type', ''); v_city_id uuid; v_place record;
begin
  if v_name is null then raise exception 'Name is required'; end if;
  if v_country is not null and not exists (select 1 from public.countries where code = v_country) then raise exception 'Unknown country %', v_country; end if;
  select * into v_place from core.fn_place_read(p->>'place', core.fn_place_owner(o.organization_id), v_country, (select core.fn_place_of(l.loc_code, l.place_tenant, l.place_loc) from core.org_locations l where l.site_id = v_id));
  v_country := coalesce(v_country, v_place.country); v_city := coalesce(v_city, v_place.city);
  select c.id into v_city_id from public.cities c where c.country_code = v_country and lower(c.name) = lower(v_city) limit 1;
  if v_id is null then
    v_id := gen_random_uuid();
    insert into core.org_locations (site_id, org_uid, name_ar, name_en) values (v_id, o.org_uid, v_name, v_name);
  elsif not exists (select 1 from core.org_locations where site_id = v_id and org_uid::text = o.org_uid::text) then raise exception 'Not found'; end if;
  update core.org_locations set name_ar = case when name_ar = coalesce(name_en, name_ar) then v_name else name_ar end, name_en = v_name,
    site_kind = case when site_type is not distinct from v_type and site_kind is not null then site_kind else
      case v_type when 'WHS' then 'WAREHOUSE' when 'FAC' then 'FACTORY' when 'TRM' then 'PORT' when 'HQ' then 'OFFICE' when 'BRN' then 'OFFICE'
                  when 'REG' then 'OFFICE' when 'OFF' then 'OFFICE' end end,
    site_type = v_type, country_code = v_country, city_id = v_city_id, city_name = v_city, address = nullif(btrim(p->>'address'), ''),
    phone = nullif(btrim(p->>'phone'), ''), email = nullif(btrim(p->>'email'), ''), is_hq = coalesce((p->>'is_hq')::boolean, false),
    is_active = coalesce((p->>'is_active')::boolean, true),
    loc_code = v_place.unl, place_tenant = v_place.tenant, place_loc = v_place.loc
   where site_id = v_id;
end $function$;

CREATE OR REPLACE FUNCTION core.org_admin_detail(p_org uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
as $function$
  select jsonb_build_object(
    'card', jsonb_build_object('id', o.organization_id, 'uid', o.org_uid, 'name', o.legal_name_en,
      'local', case when o.legal_name_ar is distinct from o.legal_name_en then o.legal_name_ar end,
      'trade', o.trade_name_en, 'trade_local', o.trade_name_ar, 'country', o.country_code, 'org_type', o.org_type, 'kind', o.org_kind,
      'email', o.contact_email, 'phone', o.contact_phone, 'is_active', o.is_active,
      'parent_id', g.organization_id, 'parent', g.legal_name_en),
    'identifiers', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'scheme', i.id_scheme, 'country', i.country_code, 'value', i.id_value)
                      order by i.id_scheme, i.created_at), '[]') from core.org_identifiers i where i.org_uid = o.org_uid::text),
    'sites', (select coalesce(jsonb_agg(jsonb_build_object('id', l.site_id, 'name', coalesce(l.name_en, l.name_ar), 'site_type', l.site_type,
                      'country', l.country_code, 'city', coalesce(c.name, l.city_name), 'address', l.address, 'place', core.fn_place_of(l.loc_code, l.place_tenant, l.place_loc),
                      'place_name', core.fn_place_name(l.loc_code, l.place_tenant, l.place_loc), 'phone', l.phone, 'email', l.email,
                      'is_hq', l.is_hq, 'is_active', l.is_active) order by l.is_hq desc, coalesce(l.name_en, l.name_ar)), '[]')
                from core.org_locations l left join public.cities c on c.id = l.city_id where l.org_uid::text = o.org_uid::text),
    'contacts', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name, 'job_title', p.job_title, 'department', p.department,
                      'phone', p.phone, 'mobile', p.mobile, 'email', p.email, 'site_id', p.site_id, 'is_main', p.is_main, 'is_active', p.is_active,
                      'kept_by', k.legal_name_en) order by p.relationship_id is not null, p.is_main desc, p.full_name), '[]')
                from public.partner_contacts p
                left join core.organization_partners r on r.id = p.relationship_id
                left join core.organizations k on k.org_uid::text = r.organization_uid::text
               where (p.relationship_id is null and p.tenant_id = o.organization_id) or r.partner_uid::text = o.org_uid::text))
    from core.organizations o
    left join core.organizations g on g.org_uid::text = o.parent_org_uid
   where o.organization_id = p_org
$function$;

CREATE OR REPLACE FUNCTION public.fn_pv2_save_site(p jsonb)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
as $function$
declare
  v_org uuid := fn_pv2_editable_org(nullif(p->>'rel_id', '')::uuid);
  v_id uuid := nullif(p->>'id', '')::uuid;
  v_name text := nullif(btrim(p->>'name'), '');
  v_cnt text := upper(nullif(btrim(p->>'country'), ''));
  v_city text := nullif(btrim(p->>'city'), '');
  v_city_id uuid;
  v_found boolean := true;
  old sites;
  v_place record;
begin
  if v_name is null then raise exception 'Name is required'; end if;
  if v_cnt is not null and not exists (select 1 from countries where code = v_cnt) then raise exception 'Unknown country %', v_cnt; end if;
  if v_id is not null then
    select * into old from sites where id = v_id and org_id = v_org;
    if old.id is null then raise exception 'Not found'; end if;
  end if;
  select * into v_place from core.fn_place_read(p->>'place', core.fn_place_owner((select tenant_id from partner_relationships where id = nullif(p->>'rel_id', '')::uuid)), v_cnt,
    (select core.fn_place_of(l.loc_code, l.place_tenant, l.place_loc) from core.org_locations l where l.site_id = v_id));
  v_cnt := coalesce(v_cnt, v_place.country);
  if v_city is not null then
    select id into v_city_id from cities where country_code = v_cnt and lower(name) = lower(v_city);
    v_found := v_city_id is not null;
    -- an unknown city changes nothing, except that the old city does not belong to another country
    if not v_found and old.country_code is not distinct from v_cnt then v_city_id := old.city_id; end if;
  end if;
  if v_id is null then
    v_id := gen_random_uuid();
    insert into sites (id, org_id, name, site_type, country_code, city_id, address, is_hq)
    values (v_id, v_org, v_name, nullif(p->>'site_type', ''), v_cnt, v_city_id, nullif(p->>'address', ''), coalesce((p->>'is_hq')::boolean, false));
  else
    update sites set name = v_name, site_type = nullif(p->>'site_type', ''), country_code = v_cnt, city_id = v_city_id,
      address = nullif(p->>'address', ''), is_hq = coalesce((p->>'is_hq')::boolean, false) where id = v_id;
  end if;
  update core.org_locations set loc_code = v_place.unl, place_tenant = v_place.tenant, place_loc = v_place.loc,
    city_name = coalesce(v_city, v_place.city) where site_id = v_id;
  return json_build_object('id', v_id, 'city_found', v_found);
end $function$;

CREATE OR REPLACE FUNCTION public.fn_pv2_detail(p_rel uuid)
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
as $function$
declare pr partner_relationships; v json;
begin
  select * into pr from partner_relationships where id=p_rel;
  if pr.id is null or not (is_platform_admin() or (pr.tenant_id=current_tenant_id() and fn_has_perm('partners.view'))) then raise exception 'Not found'; end if;
  select json_build_object(
    'relationship', to_json(pr),
    'org', (select json_build_object('id',c.organization_id,'name',c.legal_name_en,'legal_name_local',case when c.legal_name_ar is distinct from c.legal_name_en then c.legal_name_ar end,'country_code',c.country_code,'org_type',c.org_type,'verification',case when c.status = 'VERIFIED' then 'verified' else 'unverified' end,
                    'is_tenant', exists (select 1 from tenants t where t.id=c.organization_id), 'parent', (select p.legal_name_en from core.organizations p where p.org_uid=c.parent_org_uid)) from core.organizations c where c.organization_id=pr.partner_org_id),
    'identifiers', (select coalesce(json_agg(json_build_object('id',i.id,'type',i.id_type,'country',i.country_code,'value',i.value) order by i.id_type),'[]'::json) from org_identifiers i where i.org_id=pr.partner_org_id),
    'roles', (select coalesce(json_agg(json_build_object('id',rr.id,'role_type',rr.role_type,'valid_from',rr.valid_from,'valid_to',rr.valid_to,'is_active',rr.is_active,'details',rr.details,
               'terms',(select coalesce(json_agg(json_build_object('id',t.id,'currency',t.currency,'incoterm',t.incoterm,'payment_terms',t.payment_terms,'valid_from',t.valid_from,'valid_to',t.valid_to) order by t.valid_from desc),'[]'::json) from role_terms t where t.role_id=rr.id)) order by rr.role_type),'[]'::json)
             from relationship_roles rr where rr.relationship_id=pr.id),
    'sites', (select coalesce(json_agg(json_build_object('id',s.id,'name',s.name,'site_type',s.site_type,'city',coalesce((select name from cities where id=s.city_id),l.city_name),'place',core.fn_place_of(l.loc_code,l.place_tenant,l.place_loc),'place_name',core.fn_place_name(l.loc_code,l.place_tenant,l.place_loc),'country_code',s.country_code,'address',s.address,'is_hq',s.is_hq,'is_active',s.is_active) order by s.is_hq desc, s.name),'[]'::json) from sites s join core.org_locations l on l.site_id=s.id where s.org_id=pr.partner_org_id),
    'contacts', (select coalesce(json_agg(json_build_object('id',c.id,'full_name',c.full_name,'department',c.department,'job_title',c.job_title,'is_main',c.is_main,'site_id',c.site_id,'user_id',c.user_id,
               'phones',(select coalesce(json_agg(p.v),'[]'::json) from (select c.phone v union select c.mobile
                          union select cp.value from contact_points cp where cp.owner_type='contact' and cp.owner_id=c.id and cp.channel in ('phone','mobile','whatsapp')) p where btrim(p.v) <> ''),
               'emails',(select coalesce(json_agg(e.v),'[]'::json) from (select c.email v
                          union select cp.value from contact_points cp where cp.owner_type='contact' and cp.owner_id=c.id and cp.channel='email') e where btrim(e.v) <> '')) order by c.is_main desc, c.full_name),'[]'::json)
             from partner_contacts c where c.relationship_id=pr.id),
    'connection', (select to_json(tc) from tenant_connections tc where tc.relationship_id=pr.id),
    'can_edit', fn_has_perm('partners.edit') and (is_platform_admin() or pr.tenant_id=current_tenant_id()),
    'can_edit_org', fn_can_edit_org(pr.partner_org_id)
  ) into v;
  return v;
end $function$;

CREATE OR REPLACE FUNCTION public.fn_cmp_site_save(p_tenant uuid, p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'goods_services', 'core', 'public', 'pg_temp'
as $function$
declare v_co text := goods_services.x_co(p_tenant, false); v_code text := upper(btrim(coalesce(p->>'site_code', '')));
  v_en text := nullif(btrim(coalesce(p->>'name_en', '')), ''); v_ar text := nullif(btrim(coalesce(p->>'name_ar', '')), '');
  v_reg text := coalesce(nullif(p->>'customs_regime', ''), 'DOMESTIC'); v_old goods_services.site; v_place record;
begin
  perform public.fn_need_module('CST');
  perform ops.fn_need_work('DUTY', 'PREPARE');
  if v_code !~ '^[A-Z0-9_-]{1,20}$' then raise exception 'Site code: 1 to 20 letters, digits, - or _' using errcode = '22023'; end if;
  if v_en is null and v_ar is null then raise exception 'Give the site a name' using errcode = '22023'; end if;
  select * into v_old from goods_services.site where organization_uid = v_co and site_code = v_code;
  select * into v_place from core.fn_place_read(p->>'place', core.tenant_of(v_co), null, core.fn_place_of(v_old.loc_code, v_old.place_tenant, v_old.place_loc));
  if v_old.site_code is not null then
    if v_old.customs_regime <> v_reg and exists (select 1 from goods_services.lot where organization_uid = v_co and site_code = v_code) then
      raise exception 'This site already has lots, so its customs regime cannot change' using errcode = '42501';
    end if;
    update goods_services.site set name_en = v_en, name_ar = coalesce(v_ar, v_en), customs_regime = v_reg,
           effective_to = nullif(p->>'effective_to', '')::date, loc_code = v_place.unl, place_tenant = v_place.tenant, place_loc = v_place.loc
     where organization_uid = v_co and site_code = v_code;
  else
    insert into goods_services.site (organization_uid, site_code, name_en, name_ar, customs_regime, effective_from, effective_to, loc_code, place_tenant, place_loc)
    values (v_co, v_code, v_en, coalesce(v_ar, v_en), v_reg, coalesce(nullif(p->>'effective_from', '')::date, current_date),
            nullif(p->>'effective_to', '')::date, v_place.unl, v_place.tenant, v_place.loc);
  end if;
  return public.fn_cmp_home(p_tenant);
end $function$;

CREATE OR REPLACE FUNCTION public.fn_cmp_home(p_tenant uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'goods_services', 'core', 'public', 'pg_temp'
as $function$
declare v_co text := goods_services.x_co(p_tenant, false);
begin
  perform public.fn_need_module('CST');
  perform ops.fn_need_work('DUTY', 'SEE');
  return jsonb_build_object(
    'company', v_co,
    'can_edit', ops.fn_may('DUTY', 'PREPARE'),
    'sites', coalesce((select jsonb_agg(jsonb_build_object('site_code', s.site_code, 'name_en', s.name_en, 'name_ar', s.name_ar,
               'customs_regime', s.customs_regime, 'effective_from', s.effective_from, 'effective_to', s.effective_to,
               'place', core.fn_place_of(s.loc_code, s.place_tenant, s.place_loc), 'place_name', core.fn_place_name(s.loc_code, s.place_tenant, s.place_loc),
               'lots', (select count(*) from goods_services.lot l where l.organization_uid = s.organization_uid and l.site_code = s.site_code))
             order by s.site_code) from goods_services.site s where s.organization_uid = v_co), '[]'),
    'schemes', coalesce((select jsonb_agg(jsonb_build_object('scheme_code', e.scheme_code, 'kind', e.kind, 'name_ar', e.name_ar,
               'period_months', e.period_months, 'max_extension_months', e.max_extension_months, 'refund_pct', e.refund_pct)
             order by e.scheme_code) from goods_services.entitlement_scheme e
             where e.scheme_code like substring(v_co, 1, 2) || '-%' and (e.effective_to is null or e.effective_to >= current_date)), '[]'),
    'custody', coalesce((select jsonb_agg(jsonb_build_object(
               'item_code', b.item_code, 'description', i.description, 'names', goods_services.names(i.organization_uid, i.item_code, i.name_i18n), 'lot_no', b.lot_no,
               'site_code', b.site_code, 'customs_regime', b.customs_regime, 'declaration_ref', b.declaration_ref,
               'origin_country', b.origin_country, 'received_qty', b.received_qty, 'consumed_qty', b.consumed_qty,
               'export_written_off_qty', b.export_written_off_qty, 'released_qty', b.released_qty, 'balance_qty', b.balance_qty,
               'uom', i.base_uom, 'customs_release_date', b.customs_release_date, 'scheme_code', b.ta_scheme,
               'deadline', b.deadline, 'days_left', b.deadline - current_date)
             order by b.deadline nulls last, b.item_code, b.lot_no)
             from goods_services.custody_balance b join goods_services.goods_services i on i.organization_uid = b.organization_uid and i.item_code = b.item_code
             where b.organization_uid = v_co), '[]'),
    'releases', coalesce((select jsonb_agg(jsonb_build_object('release_id', r.release_id, 'item_code', r.item_code, 'lot_no', r.lot_no,
               'kind', r.kind, 'reverses_id', r.reverses_id, 'reason', r.reason, 'qty', r.qty, 'released_on', r.released_on,
               'declaration_ref', r.declaration_ref, 'note', r.note,
               'reversed', exists (select 1 from goods_services.custody_release x where x.organization_uid = r.organization_uid and x.reverses_id = r.release_id))
             order by r.release_id desc) from goods_services.custody_release r where r.organization_uid = v_co), '[]'),
    'loss_rules', coalesce((select jsonb_agg(jsonb_build_object('scheme_code', t.scheme_code, 'subject', t.subject, 'treatment', t.treatment,
               'effective_from', t.effective_from, 'effective_to', t.effective_to, 'confirmed_ref', t.confirmed_ref, 'note', t.note)
             order by t.scheme_code, t.subject) from goods_services.scheme_loss_treatment t
             where t.organization_uid = v_co and (t.effective_to is null or t.effective_to >= current_date)), '[]'),
    'consumptions', coalesce((select jsonb_agg(x order by (x->>'consumption_id')::bigint desc) from (
             select jsonb_build_object('consumption_id', c.consumption_id, 'kind', c.kind, 'reverses_id', c.reverses_id,
               'output_item', c.output_item, 'description', i.description, 'names', goods_services.names(i.organization_uid, i.item_code, i.name_i18n), 'output_lot', c.output_lot,
               'qty', c.qty, 'uom', c.uom, 'as_of', c.as_of, 'scheme_codes', c.scheme_codes, 'recipe_id', c.recipe_id,
               'recipe_version', c.recipe_version, 'declaration_line_id', c.declaration_line_id, 'created_at', c.created_at,
               'lines', (select count(*) from goods_services.export_consumption_line l where l.organization_uid = c.organization_uid and l.consumption_id = c.consumption_id),
               'reversed', exists (select 1 from goods_services.export_consumption z where z.organization_uid = c.organization_uid and z.reverses_id = c.consumption_id)) x
               from goods_services.export_consumption c join goods_services.goods_services i on i.organization_uid = c.organization_uid and i.item_code = c.output_item
              where c.organization_uid = v_co order by c.consumption_id desc limit 300) q), '[]'),
    'alerts', public.fn_custody_alerts(p_tenant, 60, current_date));
end $function$;

CREATE OR REPLACE FUNCTION public.fn_itemx_site_save(p_tenant uuid, p_site jsonb, p_is_new boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'goods_services', 'core', 'public', 'pg_temp'
as $function$
declare v_co text := goods_services.x_co(p_tenant, true); v_code text := upper(trim(coalesce(p_site ->> 'code', ''))); v_place record;
begin
  if coalesce(trim(p_site ->> 'name'), '') = '' and coalesce(trim(p_site ->> 'name_ar'), '') = '' then raise exception 'Name is required' using errcode = '23502'; end if;
  select * into v_place from core.fn_place_read(p_site ->> 'place', core.tenant_of(v_co), null,
    (select core.fn_place_of(x.loc_code, x.place_tenant, x.place_loc) from goods_services.site x where x.organization_uid = v_co and x.site_code = v_code));
  if p_is_new then
    insert into goods_services.site (organization_uid, site_code, name_en, name_ar, customs_regime, loc_code, place_tenant, place_loc)
    values (v_co, v_code, nullif(trim(p_site ->> 'name'), ''), coalesce(nullif(trim(p_site ->> 'name_ar'), ''), trim(p_site ->> 'name')),
            coalesce(nullif(p_site ->> 'regime', ''), 'DOMESTIC'), v_place.unl, v_place.tenant, v_place.loc);
  else
    update goods_services.site set name_en = nullif(trim(p_site ->> 'name'), ''), name_ar = coalesce(nullif(trim(p_site ->> 'name_ar'), ''), trim(p_site ->> 'name')),
           loc_code = v_place.unl, place_tenant = v_place.tenant, place_loc = v_place.loc
     where organization_uid = v_co and site_code = v_code;
    if not found then raise exception 'Site % not found', v_code using errcode = 'P0002'; end if;
  end if;
  return jsonb_build_object('ok', true, 'code', v_code);
end $function$;

CREATE OR REPLACE FUNCTION public.fn_itemx_meta(p_tenant uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'goods_services', 'core', 'public', 'pg_temp'
as $function$
declare v_co text := goods_services.screen_company(p_tenant); v_tenant uuid := core.tenant_of(v_co);
begin
  return jsonb_build_object(
    'organization_uid', v_co, 'tenant_id', v_tenant,
    'organization_name', (select legal_name_en from core.organizations where organization_id = v_tenant),
    'can_write', v_co is not null and goods_services.can_write(v_co),
    'is_platform_admin', core.is_platform_admin(),
    'tax_codes', coalesce((select jsonb_agg(to_jsonb(t) order by country_code, tax_code) from md.tax_code t), '[]'),
    'currencies', coalesce((select jsonb_agg(cur_code order by cur_code) from md.cur where coalesce(active, true) and cur_code ~ '^[A-Z]{3}$'), '[]'),
    'categories', coalesce((select jsonb_agg(jsonb_build_object('code', category_code, 'parent', parent_code, 'name', name_en, 'name_ar', name_ar,
                    'names', name_i18n, 'sort', sort_order, 'active', active,
                    'items', (select count(*) from goods_services.goods_services i where i.organization_uid = c.organization_uid and i.category_code = c.category_code))
                    order by sort_order, category_code) from goods_services.goods_services_category c where organization_uid = v_co), '[]'),
    'price_lists', coalesce((select jsonb_agg(jsonb_build_object('code', price_list_code, 'name', name_en, 'name_ar', name_ar, 'currency', currency,
                    'incl_tax', prices_include_tax, 'is_default', is_default, 'active', active,
                    'prices', (select count(*) from goods_services.sales_price s where s.organization_uid = l.organization_uid and s.price_list_code = l.price_list_code))
                    order by price_list_code) from goods_services.price_list l where organization_uid = v_co), '[]'),
    'sites', coalesce((select jsonb_agg(jsonb_build_object('code', site_code, 'name', coalesce(name_en, name_ar), 'name_ar', name_ar, 'regime', customs_regime,
                    'place', core.fn_place_of(loc_code, place_tenant, place_loc), 'place_name', core.fn_place_name(loc_code, place_tenant, place_loc))
                    order by site_code) from goods_services.site where organization_uid = v_co), '[]'),
    'routings', coalesce((select jsonb_agg(jsonb_build_object('code', routing_code, 'name', name_en, 'name_ar', name_ar, 'active', active,
                    'steps', coalesce((select jsonb_agg(to_jsonb(s) - 'organization_uid' - 'routing_code' order by step_no) from goods_services.routing_step s
                                        where s.organization_uid = r.organization_uid and s.routing_code = r.routing_code), '[]'))
                    order by routing_code) from goods_services.routing r where organization_uid = v_co), '[]'),
    'scales', coalesce((select jsonb_agg(jsonb_build_object('code', scale_code, 'kind', axis_kind, 'name', name_en, 'name_ar', name_ar, 'active', active,
                    'values', coalesce((select jsonb_agg(to_jsonb(v) - 'organization_uid' - 'scale_code' order by sort_order, value_code) from goods_services.variant_scale_value v
                                        where v.organization_uid = s.organization_uid and v.scale_code = s.scale_code), '[]'))
                    order by scale_code) from goods_services.variant_scale s where organization_uid = v_co), '[]'),
    'types', coalesce((select jsonb_agg(jsonb_build_object('code', type_code, 'name', name_en, 'kind', kind,
                    'inventory_account', inventory_account, 'cogs_account', cogs_account,
                    'revenue_account', revenue_account, 'expense_account', expense_account) order by type_code)
                    from goods_services.goods_services_type where organization_uid = v_co), '[]'),
    'services', coalesce((select jsonb_agg(jsonb_build_object('tenant_id', tenant_id, 'row_key', row_key, 'code', svc_code, 'name', svc_name, 'unit', charge_uom) order by svc_code)
                    from md.svc where tenant_id in (v_tenant, 'a1000000-0000-0000-0000-000000000001'::uuid)
                     and coalesce(upper(status), 'ASG') <> 'INACTIVE'), '[]'),
    'countries', coalesce((select jsonb_agg(jsonb_build_object('code', code, 'name', name) order by name) from public.countries where coalesce(is_active, true)), '[]'),
    'companies', case when core.is_platform_admin() then coalesce((
        select jsonb_agg(jsonb_build_object('tenant_id', l.tenant_id, 'organization_uid', l.org_uid, 'name', c.legal_name_en, 'items', n) order by c.legal_name_en)
          from (select organization_uid, count(*) n from goods_services.goods_services group by 1) x
          join core.org_tenant_link l on l.org_uid = x.organization_uid
          join core.organizations c on c.organization_id = l.tenant_id), '[]'::jsonb) end);
end $function$;

CREATE OR REPLACE FUNCTION ops.fn_facility_place(p_site uuid)
 RETURNS TABLE(code text, name text, kind text, lat double precision, lon double precision)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
as $function$
  select l.site_id::text, concat_ws(' · ', coalesce(nullif(l.name_en, ''), l.name_ar), coalesce(o.legal_name_en, o.legal_name_ar)),
    case when l.site_type = 'FZN' then 'ZONE' when l.site_type = 'FAC' then 'FACTORY' when l.site_type = 'WHS' then 'WAREHOUSE' when l.site_type is null then 'SITE' else 'OFFICE' end,
    coalesce(l.geo[1], p.lat), coalesce(l.geo[0], p.lon)
  from core.org_locations l left join core.organizations o on o.org_uid = l.org_uid
  left join lateral (
    select min(t.lat) as lat, min(t.lon) as lon from (
      select x.lat, x.lon from md.loc x
      where l.geo is null and x.tenant_id = l.place_tenant and x.row_key = l.place_loc and x.lat is not null and x.lon is not null
      union all
      select u.lat, u.lon from md.unl u
      where l.geo is null and u.unl_code = l.loc_code
        and u.lat is not null and u.lon is not null and not coalesce(u.seaport, false) and not coalesce(u.airport, false)
      union all
      select u.lat, u.lon from md.unl u
      where l.geo is null and l.loc_code is null and not exists (select 1 from md.loc x where x.tenant_id = l.place_tenant and x.row_key = l.place_loc and x.lat is not null and x.lon is not null)
        and u.cnt_code = l.country_code and lower(u.unl_name) = lower(trim(l.city_name))
        and u.lat is not null and u.lon is not null and not coalesce(u.seaport, false) and not coalesce(u.airport, false)) t
    having count(*) = 1) p on true
  where l.site_id = p_site
$function$;

select public.fn_app_change_note('Locations & Sites', 'Every site has a defined place: a UN/LOCODE, or a location from LOCATIONS & SITES. The place is chosen when a site of an organization, of an external organization, a customs site or a warehouse is saved, and a location that does not exist yet can be added in the same form. The card SITES WITHOUT A PLACE on the page LOCATIONS & SITES lists the older sites that still need one. A location can have a latitude and a longitude, and My MAP then shows the site there. A location that a site uses cannot be deleted.');
