\set who random(0,199)
begin;
select set_config('request.jwt.claims', claims, true), set_config('z.t', tenant_id::text, true) from public.load_people where cid=:who;
set local role authenticated;
select public.fn_session_touch('browser');
select id,email,full_name,tenant_id,portal_role from public.users where id=auth.uid();
select public.fn_cache_versions();
select name from public.fn_companies(array[current_setting('z.t')::uuid]);
select public.fn_act_as_current();
select public.fn_act_as_internal_me();
select public.fn_modules_get(null);
select public.fn_nav_menu_get();
select public.fn_features_get(null);
commit;
