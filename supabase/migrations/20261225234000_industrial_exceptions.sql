-- What stands without its industrial approval (programme V7.0, sections 15 and 16, scenario 8). The two authorities are independent:
-- NO_IDA an import under a suspended regime, or with drawback, whose goods were not taken from an approved need; NO_ICA an order that used such material
-- for a product without accepted figures on its day (the last day of the order, or today while it is open). An approval of one says nothing about the other.
create function cst.fn_industrial_exceptions(p_tenant uuid) returns table (kind text, what text, item_code text, day date, qty numeric, uom text) language sql stable set search_path to '' as $$
  select 'NO_IDA', concat_ws(' / ', d.declaration_no, l.line_no), l.item_code, coalesce(d.released_at, d.lodged_at, d.created_at)::date, l.quantity - k.taken, l.uom
    from cst.declaration d join cst.declaration_line l on l.declaration_id = d.id
      cross join lateral (select coalesce(sum(t.qty), 0) as taken from cst.ida_take t where t.declaration_line_id = l.id and t.stage in ('DECLARED', 'USED')) k
    where d.tenant_id = p_tenant and d.direction = 'IMPORT' and d.regime in ('TEMP_ADMISSION', 'DRAWBACK', 'FREE_ZONE', 'ECONOMIC_ZONE') and d.status not in ('DRAFT', 'CANCELLED')
      and coalesce(d.released_at, d.lodged_at, d.created_at) >= current_date - 365 and l.quantity > k.taken and public.fn_module_on(p_tenant, 'IDA')
  union all
  select 'NO_ICA', o.order_no, o.item_code, coalesce(o.finished_on, current_date), coalesce(o.produced, o.planned), o.uom
    from cst.making_order o
    where o.tenant_id = p_tenant and o.status <> 'CANCELLED' and coalesce(o.finished_on, current_date) >= current_date - 365 and public.fn_module_on(p_tenant, 'ICA')
      and cst.fn_norm_at(p_tenant, 'ACCEPTED', o.item_code, o.site_code, coalesce(o.finished_on, current_date)) is null
      and exists (select 1 from cst.making_move m join goods_services.custody_balance b on b.organization_uid = core.tenant_org(p_tenant) and b.item_code = m.item_code and b.lot_no = m.lot_no
        where m.order_id = o.id and m.kind in ('ISSUE', 'ADDITION') and b.customs_regime in ('TEMPORARY_ADMISSION', 'DRAWBACK', 'FREE_ZONE', 'ECONOMIC_ZONE'))
$$;
revoke all on function cst.fn_industrial_exceptions(uuid) from public, anon, authenticated;

create or replace function public.fn_tower_home() returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare v_t uuid;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_trace_tenant();
  return jsonb_build_object('as_of', now(), 'on', (select jsonb_object_agg(m.code, public.fn_module_on(v_t, m.code::text)) from public.modules m where m.family::text = 'COMPLIANCE'),
    'money', coalesce((select jsonb_agg(to_jsonb(x)) from cst.fn_tower_money(v_t) x), '[]'), 'counts', coalesce((select jsonb_agg(to_jsonb(x)) from cst.fn_tower_counts(v_t) x), '[]'),
    'ports', coalesce((select jsonb_agg(to_jsonb(x) order by x.role, x.direction, x.declarations desc, x.code) from cst.fn_tower_ports(v_t) x), '[]'),
    'missing', coalesce((select jsonb_agg(to_jsonb(x) order by x.day desc, x.kind, x.what) from (select * from cst.fn_industrial_exceptions(v_t) y order by y.day desc, y.kind, y.what limit 500) x), '[]'),
    'days', coalesce((select jsonb_agg(to_jsonb(x) || jsonb_build_object('days_left', x.due - current_date) order by x.due, x.kind, x.what) from (select * from cst.fn_last_days(v_t) y where y.due is not null order by y.due, y.kind, y.what limit 100) x), '[]'));
end $function$;

select public.fn_app_change_note('Customs', 'The CONTROL TOWER has a tab WITHOUT APPROVAL: imports whose goods are not taken from an import approval of the industrial authority (IDA), and production orders of a product without consumption figures accepted by the control authority (ICA) on their day. Each of the two is shown by itself.');
