\set who random(0,199)
begin;
select set_config('request.jwt.claims', claims, true), set_config('z.t', tenant_id::text, true) from public.load_people where cid=:who;
set local role authenticated;
select count(*) from public.fn_companies((select array_agg(stakeholder_id) from (select stakeholder_id from public.purchase_orders limit 40) z)) x;
commit;
