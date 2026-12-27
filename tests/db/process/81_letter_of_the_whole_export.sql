-- An import declaration is settled in parts, an export declaration only as a whole: under temporary admission no part of an export counts before the
-- consumption of all its made goods is saved and accepted figures cover every material in them.
set client_min_messages = warning;
insert into goods_services.goods_services (organization_uid, item_code, description, type_code, base_uom, status, is_manufacturable)
  select g.organization_uid, 'L-FG2', 'Second product of the same export', g.type_code, g.base_uom, 'DRAFT', true from goods_services.goods_services g where g.item_code = 'L-FG' on conflict do nothing;
select t.l_drop('LL-5'); select t.letter('LL-6', 'L-FG', 'L-MAT', 1);
create function t.w_use(ecd text, line int, code text, qty numeric) returns text language sql stable as $$
  select format('select public.fn_export_consumption_build(null, %L, %s, ''{}'', current_date, ''{}'', null, %L, null, true, ''{"L-MAT": ["LW-1/1"]}'')', code, qty, t.dline(ecd, line)) $$;
create function t.w_exports(why text) returns jsonb language sql as $$ select w -> 'exports' from jsonb_array_elements(public.fn_obl_home(false) -> 'waits') w where w ->> 'declaration_no' = 'LW-1' and w ->> 'why' = why $$;
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(format('select public.fn_recipe_save(%L, %L)', t.id('NILE'), jsonb_build_object('item_code', 'L-FG2', 'effective_from', current_date - 400, 'lines', jsonb_build_array(jsonb_build_object('component_code', 'L-MAT', 'qty', 1))))); end $$;
reset role;
create function t.w_recipe() returns bigint language sql stable security definer as $$ select max(recipe_id) from goods_services.recipe where item_code = 'L-FG2' $$;
set role authenticated;
select public.fn_recipe_status(t.id('NILE'), t.w_recipe(), 'APPROVE') is not null;
reset role;
select t.l_owed('LW-1', 400, 4000, 0);
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(t.receive_no('LW-1'));
  perform t.do(t.declaration_sql('LWX-1', jsonb_build_object('decl_type', 'ECD', 'regime', 'EXPORT', 'ucr_no', '2026000000000000019', 'status', 'RELEASED', 'released_at', current_date, 'lines', (select jsonb_agg(jsonb_build_object(
    'item_code', x, 'hs_code', '110100', 'quantity', 100, 'uom', 'KG', 'customs_value', 5000, 'origin_country', 'EG')) from unnest('{L-FG,L-FG2}'::text[]) x))));
  perform t.do(t.w_use('LWX-1', 1, 'L-FG', 100)); end $$;
select t.ok('whole export', 'the first of two goods has its letter, but the consumption of the second is not saved: nothing is discharged', t.on('LW-1', 'discharged') = 0 and t.on('LW-1', 'suspended') = 4000 and t.l_waits('LW-1') = 'REST_NOT_RECORDED 100 1000', t.l_waits('LW-1'));
select t.ok('whole export', 'the page names the export declaration', t.w_exports('REST_NOT_RECORDED') = '["LWX-1"]', t.w_exports('REST_NOT_RECORDED')::text);
do $$ begin perform t.do(t.w_use('LWX-1', 2, 'L-FG2', 60)); end $$;
select t.ok('whole export', 'the second has no letter: it waits for one, and the first waits with it', t.on('LW-1', 'discharged') = 0 and t.l_waits('LW-1') = 'NO_LETTER 60 600, REST_OF_EXPORT 100 1000', t.l_waits('LW-1'));
do $$ begin perform t.l_export('LWX-2', 100, '{LW-1/1}'); end $$;
select t.ok('whole export', 'another export of the same import is settled: the import is discharged in parts', t.on('LW-1', 'discharged') = 1000 and t.on('LW-1', 'suspended') = 3000, t.o('LW-1')::text);
reset role;
select t.letter('LL-7', 'L-FG2', 'L-MAT', 0.9);
set role authenticated;
select t.as_person('manager');
select t.ok('whole export', 'with both letters 40 kg of the second are still without consumption', t.on('LW-1', 'discharged') = 1000 and t.l_waits('LW-1') = 'REST_NOT_RECORDED 100 1000, REST_NOT_RECORDED 60 600', t.l_waits('LW-1'));
do $$ begin perform t.do(t.w_use('LWX-1', 2, 'L-FG2', 40)); end $$;
select t.ok('whole export', 'then the whole export counts, and only what is above the letter waits', t.on('LW-1', 'discharged') = 2900 and t.on('LW-1', 'suspended') = 1100 and t.l_waits('LW-1') = 'ABOVE_LETTER 10 100', t.l_waits('LW-1'));
reset role;
