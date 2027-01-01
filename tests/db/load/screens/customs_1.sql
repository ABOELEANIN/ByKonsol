-- the pages of the customs programme, opened by the people who may
\set page random(1,6)
begin;
select set_config('request.jwt.claims', claims, true) from public.load_people where customs_ok order by random() limit 1;
set local role authenticated;
\if :page = 1
select length(public.fn_rcv_home()::text);
\elif :page = 2
select length(public.fn_fyr_home()::text);
\elif :page = 3
select length(public.fn_ida_home()::text);
\elif :page = 4
select length(public.fn_tower_home()::text);
\elif :page = 5
select length(public.fn_zone_home()::text);
select length(public.fn_ez_home()::text);
\else
select length(public.fn_ica_home()::text);
\endif
commit;
