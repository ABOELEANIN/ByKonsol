\set who random(0,199)
begin;
select set_config('request.jwt.claims', claims, true), set_config('z.t', tenant_id::text, true) from public.load_people where cid=:who;
set local role authenticated;
select length(public.fn_cache_mdx('CUR')::text);
select length(public.fn_cache_items('en')::text);
select length(public.fn_partner_list_v2(null)::text);
select length(public.fn_cache_ports()::text);
commit;
