\set who random(0,199)
begin;
select set_config('request.jwt.claims', claims, true), set_config('z.t', tenant_id::text, true) from public.load_people where cid=:who;
set local role authenticated;
select count(x::text) from public.mdx_page((select id from public.mdx_tables where code='UNL'),'Place 4',0,100) x;
commit;
