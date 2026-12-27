-- Five 10-digit codes of ours are not in the Egyptian tariff (customs.gov.eg, 26 Dec 2026): retired, not deleted, because records may use them.
update md.hsc set active = false, valid_to = date '2026-12-27', updated_at = now()
 where hs_code in ('2710192000', '2710198000', '3824999000', '3926909000', '7320209000') and active;

-- Two national codes we already had carry another rate on the site: 8301.40.10.00 60% (was 40) and 8302.41.00.10 20% (was 10).
update goods_services.duty_rate set effective_to = date '2026-12-26'
 where country_code = 'EG' and hs_code in ('8301401000', '8302410010') and effective_to is null and effective_from < date '2026-12-27';
insert into goods_services.duty_rate (country_code, hs_code, duty_pct, effective_from)
select 'EG', v.code, v.duty, date '2026-12-27' from (values ('8301401000', 60), ('8302410010', 20)) v(code, duty)
  join md.hsc h on h.hs_code = v.code
 where not exists (select 1 from goods_services.duty_rate d where d.country_code = 'EG' and d.hs_code = v.code and d.effective_to is null);

-- The HS code pickers no longer offer a retired code (public.mdx_lookup does the same).
create or replace function public.fn_cache_hs() returns jsonb
language sql stable security definer set search_path to '' as $function$
  select case when auth.uid() is null then null else
    coalesce(jsonb_agg(jsonb_build_array(h.hs_code, h.hsc_desc) order by h.hs_code), '[]'::jsonb) end
    from md.hsc h
   where h.active is not false
$function$;

create or replace function public.fn_hs_search(p_q text) returns jsonb
language sql stable security definer set search_path to 'md', 'public', 'extensions', 'pg_temp' as $function$
  with a as materialized (
    select h.hs_code, h.hsc_desc, 1 as n from md.hsc h
     where auth.uid() is not null and h.active is not false
       and (h.hs_code like regexp_replace(coalesce(p_q, ''), '[^0-9]', '', 'g') || '%' and regexp_replace(coalesce(p_q, ''), '[^0-9]', '', 'g') <> ''
            or h.hsc_desc ilike '%' || p_q || '%')
     order by h.hs_code limit 30),
  b as materialized (
    select h.hs_code, h.hsc_desc, 2 as n from md.hsc h
     where auth.uid() is not null and h.active is not false and length(trim(p_q)) >= 2 and (select count(*) from a) < 30
       and md.hsc_search(h) ilike '%' || trim(p_q) || '%'
       and not exists (select 1 from a where a.hs_code = h.hs_code)
     order by h.hs_code limit 30)
  select coalesce(jsonb_agg(jsonb_build_object('code', s.hs_code, 'description', s.hsc_desc) order by s.n, s.hs_code), '[]'::jsonb)
    from (select * from a union all select * from b order by n, hs_code limit 30) s
$function$;

update public.mdx_tables set edition = 'HS 2022; Egyptian national codes of 27 Dec 2026', standard_checked = date '2026-12-27'
 where code = 'HSC';

comment on column md.hsc.extra is 'NATIONAL_OF: country (ISO 3166-1) whose national tariff has this 10-digit code; empty for the general HS 2022 lines';
