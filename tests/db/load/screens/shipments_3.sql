\set who random(0,199)
begin;
select set_config('request.jwt.claims', claims, true), set_config('z.t', tenant_id::text, true) from public.load_people where cid=:who;
set local role authenticated;
select * from public.v_shipments order by created_at desc limit 50;
commit;
