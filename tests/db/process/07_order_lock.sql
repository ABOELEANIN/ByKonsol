-- One person at a time edits an order: the first one who opens it.
create function pg_temp.age(gone interval) returns void language sql security definer as $$
  update public.order_edit_locks set seen_at = now() - gone where order_id = t.id('lock') $$;
set role authenticated;
create function pg_temp.save(id uuid, qty numeric) returns jsonb language sql as $$
  select public.fn_save_orders('PO', jsonb_build_array(jsonb_build_object('id', id, 'order_no', 'PO-LOCK', 'order_date', '2026-12-20', 'stakeholder_id', t.id('DELTA'),
    'lines', jsonb_build_array(jsonb_build_object('line_no', 1, 'item_code', 'X', 'description_en', 'X', 'uom', 'KG', 'qty', qty, 'unit_price', 1))))) $$;
create function pg_temp.save_sql(qty numeric) returns text language sql as $$ select format('select pg_temp.save(%L, %s)', t.id('lock'), qty) $$;
select t.refused('order lock', 'nobody reads or changes the holds directly', 'select 1 from public.order_edit_locks', 'permission denied');
select t.as_person('purchaser');
select t.keep('lock', (pg_temp.save(null, 1)->'saved'->0->>'id')::uuid);
select t.keep('token1', (public.fn_order_edit_open('PO', t.id('lock'))->>'token')::uuid);
select t.ok('order lock', 'the first person gets the order', t.id('token1') is not null);
select t.ok('order lock', 'your own order is not in the list of others', not exists (select 1 from public.fn_order_editors('PO')));

select t.as_person('manager');
select t.ok('order lock', 'the second person gets a name, not the order', x ? 'name' and x->>'name' <> '' and not x ? 'token', x::text) from public.fn_order_edit_open('PO', t.id('lock')) x;
select t.ok('order lock', 'and sees it in the list', (select count(*) = 1 from public.fn_order_editors('PO') e where e.order_id = t.id('lock')));
select t.refused('order lock', 'the second person does not save', pg_temp.save_sql(50), 'Editing this order right now');
select t.refused('order lock', 'nor cancel', format('select public.fn_set_order_cancelled(''PO'', %L, true)', t.id('lock')), 'Editing this order right now');
select t.refused('order lock', 'nor import over it', format('select public.fn_save_orders(''PO'', %L)', jsonb_build_array(jsonb_build_object('order_no', 'PO-LOCK', 'order_date', '2026-12-20',
  'stakeholder_id', t.id('DELTA'), 'on_existing', 'update', 'lines', jsonb_build_array(jsonb_build_object('line_no', 1, 'item_code', 'X', 'description_en', 'X', 'uom', 'KG', 'qty', 50, 'unit_price', 1))))), 'Editing this order right now');
select t.ok('order lock', 'the second person cannot keep or close it for the first', not public.fn_order_edit_keep(t.id('lock'), t.id('token1')));
select public.fn_order_edit_close(t.id('lock'), t.id('token1'));
select t.ok('order lock', 'it is still held', public.fn_order_edit_open('PO', t.id('lock')) ? 'name');

select t.as_person('seller');
select t.refused('order lock', 'who may not edit purchase orders cannot hold one', format('select public.fn_order_edit_open(''PO'', %L)', t.id('lock')), 'cannot change');
select t.ok('order lock', 'nor see who does', not exists (select 1 from public.fn_order_editors('PO')));
select t.as_person('other_manager');
select t.refused('order lock', 'nor can another organization', format('select public.fn_order_edit_open(''PO'', %L)', t.id('lock')), 'cannot change');
select t.ok('order lock', 'which sees nothing either', not exists (select 1 from public.fn_order_editors('PO', t.id('NILE'))));

select t.as_person('purchaser');
select pg_temp.save(t.id('lock'), 2);
select t.ok('order lock', 'the first person saves', (select qty = 2 from public.purchase_order_lines where order_id = t.id('lock')));
select t.keep('token2', (public.fn_order_edit_open('PO', t.id('lock'))->>'token')::uuid);
select t.ok('order lock', 'the same person in a second tab goes on there, the first tab stops', not public.fn_order_edit_keep(t.id('lock'), t.id('token1')) and public.fn_order_edit_keep(t.id('lock'), t.id('token2')));

-- away for 3 minutes
select pg_temp.age('4 minutes');
select t.ok('order lock', 'away and nobody else came: goes on', public.fn_order_edit_keep(t.id('lock'), t.id('token2')));
select pg_temp.age('4 minutes');
select t.as_person('manager');
select t.ok('order lock', 'away for 3 minutes: no longer in the list', not exists (select 1 from public.fn_order_editors('PO')));
select pg_temp.save(t.id('lock'), 3);
select t.as_person('purchaser');
select t.ok('order lock', 'away and the order was changed: the first person lost it', not public.fn_order_edit_keep(t.id('lock'), t.id('token2')));
select t.keep('token3', (public.fn_order_edit_open('PO', t.id('lock'))->>'token')::uuid);
select public.fn_order_edit_close(t.id('lock'), t.id('token3'));
select t.as_person('manager');
select t.keep('token4', (public.fn_order_edit_open('PO', t.id('lock'))->>'token')::uuid);
select t.ok('order lock', 'after closing, the next person gets it', t.id('token4') is not null);
-- a partner decision is not an edit
select t.as_person('purchaser');
select t.refused('order lock', 'now the first person waits', pg_temp.save_sql(9), 'Editing this order right now');
reset role;
update public.purchase_orders set updated_at = now() where id = t.id('lock');
select t.ok('order lock', 'automatic changes go through', true);
set role authenticated;
select t.as_person('manager');
select public.fn_order_edit_close(t.id('lock'), t.id('token4'));
select public.fn_set_order_cancelled('PO', t.id('lock'), true);
select t.refused('order lock', 'a cancelled order is not opened', format('select public.fn_order_edit_open(''PO'', %L)', t.id('lock')), 'cancelled');
reset role;
