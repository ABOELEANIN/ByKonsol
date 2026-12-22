-- UN/LOCODE list (md.unl): one row per UN city, with its airports in a column of their own (owner, 23 Dec 2026).
-- Airports whose own code the UN uses for another town are merged into the UN row of their city: supabase/sql/unl22/06_recode.sql.
set local lock_timeout = '5s';
alter table md.unl add column if not exists airports text;
comment on column md.unl.airports is 'Airports of this place: IATA code and name, separated by "; " (OurAirports)';

-- Show it in Master Data, right after IATA. The trigger on public.mdx_tables renews the view public.mdx_rows.
update public.mdx_tables t
   set cols = (select jsonb_agg(c order by o)
                 from (select c, i::numeric o from jsonb_array_elements(t.cols) with ordinality e (c, i)
                       union all
                       select '{"n": "AIRPORTS", "t": "text"}'::jsonb, i + 0.5
                         from jsonb_array_elements(t.cols) with ordinality e (c, i) where c ->> 'n' = 'IATA') x),
       descr = replace(replace(descr, ', CONFLICT = our own code that the UN uses for another place.', '.'),
                       'CODE_SRC: UN', 'AIRPORTS lists the airports of a city by IATA code. An express hub has the position of the capital of its country. CODE_SRC: UN'),
       updated_at = now()
 where t.code = 'UNL' and not t.cols @> '[{"n": "AIRPORTS"}]';

-- An airport that is not a row of its own is found through the city that lists it.
create or replace function public.fn_map_port_info(p_kind text, p_code text) returns jsonb
    language plpgsql stable security definer
    set search_path to ''
    as $$
declare
  a intel.airports%rowtype; u md.unl%rowtype; r jsonb;
begin
  if p_code is null or length(p_code) > 10 then return null; end if;
  if p_kind = 'A' then
    select * into a from intel.airports where iata_code = upper(p_code)
      order by case airport_type when 'large_airport' then 1 when 'medium_airport' then 2 else 3 end limit 1;
    if not found then return null; end if;
    select * into u from md.unl where iata = a.iata_code and cnt_code = a.country_code and active
      order by airport desc, unl_code limit 1;
    if not found then
      select * into u from md.unl
       where cnt_code = a.country_code and active and '; ' || airports like '%; ' || a.iata_code || ' %'
       order by unl_code limit 1;
    end if;
  else
    select * into u from md.unl where unl_code = upper(p_code) limit 1;
    if not found then return null; end if;
  end if;
  r := jsonb_build_object(
    'kind', p_kind,
    'name', coalesce(a.name, u.unl_name),
    'cc', coalesce(a.country_code, u.cnt_code),
    'country', coalesce(u.cnt_name, (select c.cnt_name from md.cnt c where c.cnt_code = a.country_code limit 1)),
    'unl', u.unl_code,
    'iata', coalesce(a.iata_code, u.iata),
    'icao', a.icao_code,
    'city', a.municipality,
    'types', u.unl_type,
    'size', case when p_kind = 'A' then a.airport_type else u.port_size end,
    'lat', coalesce(a.latitude, u.lat),
    'lon', coalesce(a.longitude, u.lon),
    'svc', (select coalesce(jsonb_agg(k), '[]'::jsonb) from (values ('fcl', u.fcl), ('lcl', u.lcl), ('afr', u.afr), ('ftl', u.ftl), ('rfc', u.rfc)) v(k, on_) where on_)
  );
  return jsonb_strip_nulls(r);
end $$;

create or replace function public.fn_unlocode_search(p_q text, p_limit integer default 20)
    returns table(code text, name text, country text, country_name text, seaport boolean, airport boolean, dryport boolean)
    language sql stable security definer
    set search_path to 'public', 'md'
    as $$
  with q as (select upper(btrim(coalesce(p_q, ''))) u, btrim(coalesce(p_q, '')) t)
  select x.unl_code, x.unl_name, x.cnt_code, x.cnt_name, coalesce(x.seaport, false), coalesce(x.airport, false), coalesce(x.dryport, false)
    from md.unl x, q
   where auth.uid() is not null and coalesce(x.active, true)
     and length(q.t) >= 2
     and (x.unl_code like q.u || '%' or x.unl_name ilike '%' || q.t || '%' or x.cnt_name ilike q.t || '%'
          or x.airports ilike '%' || q.t || '%')
   order by (x.unl_code = q.u) desc, (x.unl_name ilike q.t || '%') desc,
            (coalesce(x.seaport, false) or coalesce(x.airport, false)) desc, x.unl_name
   limit least(greatest(coalesce(p_limit, 20), 1), 50)
$$;

-- The browser's own port list gets the airports as an eighth value, only on rows that have some.
create or replace function public.fn_cache_ports() returns jsonb
    language plpgsql security definer
    set search_path to ''
    as $$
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
                    || case when x.airports is null then '[]'::jsonb else jsonb_build_array(x.airports) end
                    order by x.unl_code), '[]'::jsonb)
    into v_body from md.unl x where coalesce(x.active, true);
  begin
    insert into public.cache_mdx_blob(code, ctx, version, body, built_at, last_used_at) values ('UNL', 'ports', v_ver, v_body, now(), now())
    on conflict (code, ctx) do update set version = excluded.version, body = excluded.body, built_at = now(), last_used_at = now();
  exception when others then null;
  end;
  return v_body;
end $$;
comment on column md.unl.code_src is 'UN = in the official list; LOCAL = our own code';
