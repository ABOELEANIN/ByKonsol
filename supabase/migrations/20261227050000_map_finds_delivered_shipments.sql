-- The search of My MAP finds a delivered shipment by its number or reference, however long ago it was delivered (owner, 27 December 2026).
-- Until now the map read delivered shipments for 30 days only, so the search could not know older ones. They are still not read with the map:
-- p_find holds the words searched for, and then only the older shipments that have all of them in their numbers are given back, 50 at most.
create function pg_temp.moved(p_function text, p_head text, p_new_head text, variadic p_parts text[]) returns void language plpgsql as $$
declare d text := pg_get_functiondef(p_function::regprocedure);
begin
  p_parts := array[p_head, p_new_head] || p_parts;
  for i in 1 .. cardinality(p_parts) by 2 loop
    if length(d) - length(replace(d, p_parts[i], '')) <> length(p_parts[i]) then raise exception '% is not what this change expects: %', p_function, p_parts[i]; end if;
    d := replace(d, p_parts[i], p_parts[i + 1]);
  end loop;
  -- another argument makes another function: the one before goes, or a call could mean both
  execute 'drop function ' || p_function;
  execute d;
end $$;

select pg_temp.moved('ops.fn_map_shipments(uuid[])', 'p_tenants uuid[] DEFAULT NULL::uuid[])', 'p_tenants uuid[] DEFAULT NULL::uuid[], p_find text[] DEFAULT NULL::text[])',
  $a$and (s.status <> 'COMPLETED' or coalesce(s.completed_at, s.updated_at) > now() - interval '30 days')
    order by s.created_at desc limit 2000$a$,
  $b$and case when p_find is null then s.status <> 'COMPLETED' or coalesce(s.completed_at, s.updated_at) > now() - interval '30 days'
        else s.status = 'COMPLETED' and coalesce(s.completed_at, s.updated_at) <= now() - interval '30 days' and (
          select bool_and(position(lower(left(w, 80)) in n.numbers) > 0) and max(length(w)) >= 3
          from (select lower(concat_ws(' ', s.reference, ops.fn_customs_ref(s.id, 'ACID'), ops.fn_customs_ref(s.id, 'UCR'),
            (select string_agg(r.ref_value, ' ') from ops.shipment_reference r where r.shipment_id = s.id and r.ref_type in ('ACID', 'BL', 'AWB')),
            (select string_agg(cu.container_no, ' ') from ops.consignment_unit cu where cu.shipment_id = s.id))) as numbers) n, unnest(p_find[1:8]) w) end
    order by s.created_at desc limit case when p_find is null then 2000 else 50 end$b$);
revoke all on function ops.fn_map_shipments(uuid[], text[]) from public, anon, authenticated;
comment on function ops.fn_map_shipments(uuid[], text[]) is 'The real shipments of the given organizations (all when null) in the shape of public.map_shipments, with their estimated carrier. With p_find: only those delivered more than 30 days ago that have all the words in their numbers.';

select pg_temp.moved('public.fn_my_map(uuid, boolean)', 'p_routes boolean DEFAULT true)', 'p_routes boolean DEFAULT true, p_find text[] DEFAULT NULL::text[])',
  'ops.fn_map_shipments(v_scope)', 'ops.fn_map_shipments(v_scope, p_find)',
  'where (v_scope is null or m.tenant_id = any(v_scope)) and (m.module_code is null', 'where p_find is null and (v_scope is null or m.tenant_id = any(v_scope)) and (m.module_code is null');
revoke all on function public.fn_my_map(uuid, boolean, text[]) from public, anon;
grant execute on function public.fn_my_map(uuid, boolean, text[]) to authenticated, service_role;

select public.fn_app_change_note('My MAP', 'The list SHIPMENTS beside the map shows every status except Delivered. A search by shipment number or reference (also ACID, UCR, B/L, air waybill or container) finds a delivered shipment too, however long ago it was delivered. The button Delivered and the count Delivered this week still list the delivered ones. Used by the Logistics Manager, the Logistics Director, the Portal Admin and the Portal Super Admin at /my-map.');
