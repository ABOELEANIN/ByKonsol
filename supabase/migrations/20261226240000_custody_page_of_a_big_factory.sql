-- Release 42, V72-07: the list of imports on the page of customs custody (goods_services.custody_balance) added all consumption of the organization up
-- again for every import line. With 450 imports it took 0.3 seconds, and four times as long for twice as many. Now it is added up once.
-- The answer is the same. Undo: run the function public.fn_cmp_icd_home of supabase/schema/baseline.sql again.
set local lock_timeout = '3s';

create or replace function public.fn_cmp_icd_home(p_tenant uuid)
returns jsonb language plpgsql stable security definer set search_path to 'goods_services', 'core', 'public', 'pg_temp' as $$
declare v_co text := goods_services.x_co(p_tenant, false); v_t uuid := coalesce(p_tenant, public.current_tenant_id());
begin
  perform public.fn_need_module('CST');
  perform ops.fn_need_work('DUTY', 'SEE');
  return jsonb_build_object('icds', coalesce((
    with icd as materialized (select d.* from cst.declaration d where d.tenant_id = v_t and d.direction = 'IMPORT' and d.status <> 'CANCELLED'),
    b as materialized (select * from goods_services.custody_balance x where x.organization_uid = v_co and x.declaration_line_id is not null),
    used as materialized (
      select a.input_item, a.input_lot, jsonb_agg(jsonb_build_object('consumption_id', c.consumption_id, 'qty', a.qty, 'as_of', c.as_of, 'output_item', c.output_item,
          'reversed', exists (select 1 from goods_services.export_consumption r where r.organization_uid = c.organization_uid and r.reverses_id = c.consumption_id)) order by c.consumption_id) as builds
        from goods_services.export_consumption_alloc a
        join goods_services.export_consumption c on c.organization_uid = a.organization_uid and c.consumption_id = a.consumption_id
       where a.organization_uid = v_co and c.kind = 'BUILD' group by a.input_item, a.input_lot),
    lines as materialized (
      select l.declaration_id, jsonb_agg(jsonb_build_object(
          'line_id', l.id, 'line_no', l.line_no, 'item_code', l.item_code, 'description', l.description,
          'hs_code', l.hs_code, 'origin_country', l.origin_country, 'quantity', l.quantity, 'uom', l.uom,
          'customs_value', l.customs_value, 'preference', l.preference,
          'lot_no', b.lot_no, 'received', b.lot_no is not null, 'customs_regime', b.customs_regime,
          'written_off_qty', b.export_written_off_qty, 'released_qty', b.released_qty, 'balance_qty', b.balance_qty,
          'deadline', b.deadline, 'used_by', coalesce(u.builds, '[]')) order by l.line_no) as rows
        from icd join cst.declaration_line l on l.declaration_id = icd.id
        left join b on b.declaration_line_id = l.id
        left join used u on u.input_item = l.item_code and u.input_lot = b.lot_no
       group by l.declaration_id)
    select jsonb_agg(jsonb_build_object(
        'declaration_id', d.id, 'declaration_no', d.declaration_no, 'regime', d.regime, 'status', d.status,
        'released_at', d.released_at, 'currency', d.currency, 'lines', coalesce(n.rows, '[]')) order by d.released_at desc nulls last, d.declaration_no)
      from icd d left join lines n on n.declaration_id = d.id), '[]'));
end $$;
revoke all on function public.fn_cmp_icd_home(uuid) from public, anon;
grant execute on function public.fn_cmp_icd_home(uuid) to authenticated, service_role;
select public.fn_app_change_note('Customs custody', 'The list of imports on the page CUSTOMS CUSTODY (/customs/custody) opens quickly for a factory with thousands of imports a year. Nothing else about it changed.');
