-- Temporary admission: duty and VAT stay suspended, and their guarantee in use, until a letter of the Industrial Control Authority accepts what the
-- export used, waste included. One export from several imports (make to stock) bears a shortage of the letter by the share of each import.
set client_min_messages = warning;
insert into goods_services.goods_services (organization_uid, item_code, description, type_code, base_uom, status, is_manufacturable)
  select g.organization_uid, x.code, x.name, g.type_code, g.base_uom, 'DRAFT', x.made from goods_services.goods_services g, (values ('L-FG', 'Product that waits for its letter', true), ('L-MAT', 'Material under temporary admission', false)) x (code, name, made) where g.item_code = 'C-MAT' on conflict do nothing;
create function t.l_owed(no text, kg numeric, duty numeric, vat numeric, regime text default 'TEMP_ADMISSION') returns void language sql as $$
  select t.owed(no, kg, duty, vat, jsonb_build_object('regime', regime, 'lines', jsonb_build_array(jsonb_build_object('item_code', 'L-MAT', 'hs_code', '110100', 'quantity', kg, 'uom', 'KG', 'customs_value', 1000, 'origin_country', 'EG')))) $$;
create function t.l_export(ecd text, qty numeric, lots text[]) returns void language plpgsql as $$ begin
  execute t.declaration_sql(ecd, jsonb_build_object('decl_type', 'ECD', 'regime', 'EXPORT', 'ucr_no', '2026000000000000019', 'status', 'RELEASED', 'released_at', current_date, 'lines', jsonb_build_array(
    jsonb_build_object('item_code', 'L-FG', 'hs_code', '110100', 'quantity', qty, 'uom', 'KG', 'customs_value', 5000, 'origin_country', 'EG'))));
  perform set_config('t.l_use', public.fn_export_consumption_build(null, 'L-FG', qty, '{}', current_date, '{}', null, t.dline(ecd), null, true, jsonb_build_object('L-MAT', to_jsonb(lots))) ->> 'consumption_id', false); end $$;
create function t.l_drop(no text) returns void language sql security definer set session_replication_role = replica as $$ delete from cst.norm_line where norm_id = t.norm_id(no); delete from cst.norm where norm_no = no $$;
create function t.l_waits(no text) returns text language sql as $$ select string_agg(concat_ws(' ', w ->> 'why', trim_scale((w ->> 'waiting')::numeric), trim_scale((w ->> 'amount')::numeric)), ', ' order by w ->> 'why') from jsonb_array_elements(public.fn_obl_home(false) -> 'waits') w where w ->> 'declaration_no' = no $$;
create function t.l_report(no text) returns jsonb language sql as $$ select l from jsonb_array_elements(public.fn_tad_report(current_date - 30, current_date) -> 'lots') l where l ->> 'declaration_no' = no $$;
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(format('select public.fn_recipe_save(%L, %L)', t.id('NILE'), jsonb_build_object('item_code', 'L-FG', 'effective_from', current_date - 400, 'lines', jsonb_build_array(jsonb_build_object('component_code', 'L-MAT', 'qty', 1))))); end $$;
reset role;
create function t.l_recipe() returns bigint language sql stable security definer as $$ select max(recipe_id) from goods_services.recipe where item_code = 'L-FG' $$;
set role authenticated;
select public.fn_recipe_status(t.id('NILE'), t.l_recipe(), 'APPROVE') is not null;

-- 1,000 kg with 10,000 duty and 14,000 VAT, both guaranteed; 400 kg leave in the product
reset role;
select t.l_owed('LT-1', 1000, 10000, 14000);
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(t.receive_no('LT-1')); perform t.do(t.lg('LT-G', 30000, '{"scheme": "TAD"}'));
  perform t.do(t.gmove('LT-G', 'USE', jsonb_build_object('amount', x.n, 'component', x.k, 'declaration_id', t.decl('LT-1')))) from (values ('DUTY', 10000), ('VAT', 14000)) x (k, n);
  perform t.l_export('LX-1', 400, '{LT-1/1}'); end $$;
select t.ok('letter', 'without a letter the export discharges nothing, although 400 kg are gone from custody', t.on('LT-1', 'suspended') = 10000 and t.on('LT-1', 'suspended', 'VAT') = 14000 and t.on('LT-1', 'discharged') = 0 and t.balance('LT-1') = 600, t.o('LT-1')::text);
select t.ok('letter', 'the page says that 400 kg with 9,600 wait for a letter', t.l_waits('LT-1') = 'NO_LETTER 400 9600', t.l_waits('LT-1'));
select t.ok('letter', 'and so does the page of the guarantees', exists (select 1 from jsonb_array_elements(t.home('waits')) w where w ->> 'declaration_no' = 'LT-1' and (w ->> 'waiting')::numeric = 400));
select t.ok('letter', 'the report of temporary admission keeps all of it suspended', (t.l_report('LT-1') ->> 'suspended')::numeric = 24000 and (t.l_report('LT-1') ->> 'waits')::numeric = 400 and (t.l_report('LT-1') ->> 'book')::numeric = 600, t.l_report('LT-1')::text);
select t.refused('letter', 'the guarantee of the duty is not released', t.gmove('LT-G', 'RELEASE', jsonb_build_object('amount', 1, 'component', 'DUTY', 'reference', 'C', 'declaration_id', t.decl('LT-1'))), 'letter of the Industrial Control Authority');
select t.refused('letter', 'nor that of the VAT', t.gmove('LT-G', 'RELEASE', jsonb_build_object('amount', 1, 'component', 'VAT', 'reference', 'C', 'declaration_id', t.decl('LT-1'))), 'letter of the Industrial Control Authority');

reset role;
-- a letter that starts after the export, one for another material, one for less, and one for all of it
select t.letter('LL-1', 'L-FG', 'L-MAT', 1, current_date + 1);
select t.ok('letter', 'a letter that counts from tomorrow does not cover the export of today', t.l_waits('LT-1') = 'NO_LETTER 400 9600', t.l_waits('LT-1'));
select t.l_drop('LL-1'); select t.letter('LL-2', 'L-FG', 'C-MAT', 1);
select t.ok('letter', 'nor does a letter without this material', t.l_waits('LT-1') = 'NOT_IN_LETTER 400 9600' and t.on('LT-1', 'discharged') = 0, t.l_waits('LT-1'));
select t.l_drop('LL-2'); select t.letter('LL-3', 'L-FG', 'L-MAT', 0.9);
select t.ok('letter', 'a letter for 0.9 kg discharges 360 of 400 kg: 3,600 duty and 5,040 VAT', t.on('LT-1', 'discharged') = 3600 and t.on('LT-1', 'discharged', 'VAT') = 5040 and t.on('LT-1', 'suspended') = 6400 and t.l_waits('LT-1') = 'ABOVE_LETTER 40 960', t.l_waits('LT-1'));
select t.refused('letter', 'the guarantee is released for no more than that', t.gmove('LT-G', 'RELEASE', jsonb_build_object('amount', 3601, 'component', 'DUTY', 'reference', 'C', 'declaration_id', t.decl('LT-1'))), 'Only 3600.00 can be released');
do $$ begin perform t.do(t.gmove('LT-G', 'RELEASE', jsonb_build_object('amount', 3600, 'component', 'DUTY', 'reference', 'C-1', 'declaration_id', t.decl('LT-1')))); perform t.given('LT-G'); end $$;
select t.ok('letter', '3,600 are given back once a second person approves', t.lg_now('LT-G', 'used') = 20400, t.lg_now('LT-G', 'used')::text);
select t.refused('letter', 'and nothing a second time', t.gmove('LT-G', 'RELEASE', jsonb_build_object('amount', 1, 'component', 'DUTY', 'reference', 'C', 'declaration_id', t.decl('LT-1'))), 'Only 0');
select t.l_drop('LL-3'); select t.letter('LL-4', 'L-FG', 'L-MAT', 1);
select t.ok('letter', 'a letter for all of it leaves only the stock suspended', t.on('LT-1', 'suspended') = 6000 and t.on('LT-1', 'suspended', 'VAT') = 8400 and t.l_waits('LT-1') is null, t.o('LT-1')::text);
select t.refused('letter', 'a use without its declaration cannot be compared, so it is not released', t.gmove('LT-G', 'RELEASE', '{"amount": 1, "reference": "C"}'), 'names no import declaration|Only 0');
do $$ begin perform t.do(t.gmove('LT-G', 'USE', '{"amount": 5}')); end $$;
select t.refused('letter', 'neither when it was written down that way', t.gmove('LT-G', 'RELEASE', '{"amount": 5, "reference": "C"}'), 'names no import declaration');
do $$ begin perform t.do(format('select public.fn_export_consumption_reverse(null, %s)', current_setting('t.l_use'))); end $$;
select t.ok('letter', 'a reversed export discharges nothing and waits for nothing', t.on('LT-1', 'discharged') = 0 and t.balance('LT-1') = 1000 and t.l_waits('LT-1') is null, t.o('LT-1')::text);

-- make to stock: one export from two imports under temporary admission and one of home use; the letter accepts 80 %
reset role;
select t.l_drop('LL-4'); select t.letter('LL-5', 'L-FG', 'L-MAT', 0.8);
select t.l_owed('LT-2', 100, 1000, 1400), t.l_owed('LT-3', 300, 6000, 8400), t.l_owed('LT-H', 100, 500, 700, 'HOME_USE'), t.l_owed('LT-Z', 100, 800, 0, 'FREE_ZONE');
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(t.receive_no(x)) from unnest('{LT-2,LT-3,LT-H,LT-Z}'::text[]) x; perform t.l_export('LX-2', 100, '{LT-2/1}'); perform t.l_export('LX-3', 300, '{LT-3/1}'); perform t.l_export('LX-Z', 100, '{LT-Z/1}'); end $$;
select t.ok('letter', 'each import bears its own share: 80 % of both is discharged', t.on('LT-2', 'discharged') = 800 and t.on('LT-3', 'discharged') = 4800 and t.l_waits('LT-2') = 'ABOVE_LETTER 20 480' and t.l_waits('LT-3') = 'ABOVE_LETTER 60 2880', concat_ws(' / ', t.l_waits('LT-2'), t.l_waits('LT-3')));
select t.ok('letter', 'a free zone needs no letter for this', t.on('LT-Z', 'discharged') = 800 and t.l_waits('LT-Z') is null, t.o('LT-Z')::text);
reset role;
select t.l_owed('LT-4', 100, 1000, 0), t.l_owed('LT-5', 100, 2000, 0);
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(t.receive_no(x)) from unnest('{LT-4,LT-5}'::text[]) x; perform t.l_export('LX-4', 200, '{LT-4/1,LT-5/1}'); end $$;
select t.ok('letter', 'one export from two imports: 160 of 200 kg accepted, 80 on each', t.on('LT-4', 'discharged') = 800 and t.on('LT-5', 'discharged') = 1600 and t.balance('LT-4') + t.balance('LT-5') = 0, concat_ws(' ', t.o('LT-4'), t.o('LT-5')));
select t.ok('letter', 'a lot of which nothing is left stays in the report while it waits', (t.l_report('LT-4') ->> 'waits')::numeric = 20 and (t.l_report('LT-4') ->> 'suspended')::numeric = 200, t.l_report('LT-4')::text);
reset role;
