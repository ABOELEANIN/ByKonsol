\set who random(0,199)
begin;
select set_config('request.jwt.claims', claims, true), set_config('z.t', tenant_id::text, true) from public.load_people where cid=:who;
set local role authenticated;
select json_agg(x) from (select id,tenant_id,stakeholder_id,order_no,order_date,status,extra,(select json_agg(l) from public.purchase_order_lines l where l.order_id=p.id) lines from public.purchase_orders p order by order_date desc, order_no limit 1000) x;
commit;
