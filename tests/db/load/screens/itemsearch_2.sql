\set who random(0,199)
begin;
select set_config('request.jwt.claims', claims, true), set_config('z.t', tenant_id::text, true) from public.load_people where cid=:who;
set local role authenticated;
select case when (select items_ok from public.load_people where cid=:who) then (select count(x::text) from public.fn_order_item_search(current_setting('z.t')::uuid,'item 77',8) x) end;
commit;
