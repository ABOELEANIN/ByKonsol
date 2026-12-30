-- The number of a shipment at home is the Local Consignment Number Document, LCND (owner, 30 December 2026; docs/adr/0065): EZN-LCN-0035 becomes EZN-LCND-0035.
-- And a service provider sees the number in the list of its bookings; SHIPMENTS finds a shipment by its numbers too.
set local lock_timeout = '5s';

create or replace function pg_temp.change(p_fn regprocedure, variadic p_pairs text[]) returns void language plpgsql as $function$
declare d text := pg_get_functiondef(p_fn); i int;
begin
  for i in 1 .. cardinality(p_pairs) by 2 loop
    if length(d) - length(replace(d, p_pairs[i], '')) <> length(p_pairs[i]) then raise exception '%: % was not found once', p_fn, p_pairs[i]; end if;
    d := replace(d, p_pairs[i], p_pairs[i + 1]);
  end loop;
  execute d;
end $function$;

-- no shipment gets a number while they change
lock table ops.shipment_reference in share row exclusive mode;
select pg_temp.change('ops.trg_shipment_local_no()', $a$|| '-LCN-';$a$, $b$|| '-LCND-';$b$, $a$'-LCN-([0-9]$a$, $b$'-LCND-([0-9]$b$, $a$r.ref_type = 'LCN'$a$, $b$r.ref_type = 'LCND'$b$, $a$new.tenant_id, 'LCN',$a$, $b$new.tenant_id, 'LCND',$b$);
select pg_temp.change('ops.fn_booking_papers(uuid)', $a$r.ref_type = 'LCN'$a$, $b$r.ref_type = 'LCND'$b$);
update ops.shipment_reference r set ref_type = 'LCND', ref_value = regexp_replace(r.ref_value, '-LCN-([0-9]+)$', '-LCND-\1'), updated_at = now() where r.ref_type = 'LCN';

-- A number typed the old way is found too
select pg_temp.change('public.fn_shipment_board(text, text, text, integer)',
  $a$strpos(lower(concat_ws(' ', s.reference, s.party, s.description)), v_find) > 0$a$,
  $b$strpos(lower(concat_ws(' ', s.reference, s.party, s.description)), v_find) > 0
        or exists (select 1 from ops.shipment_reference n where n.shipment_id = s.id and strpos(lower(n.ref_value), regexp_replace(v_find, '-lcn(-|$)', '-lcnd\1')) > 0)$b$);

drop function public.fn_my_bookings();
create function public.fn_my_bookings() returns table (id uuid, reference text, from_name text, module text, mot text, sent_at timestamptz, is_open boolean, blank boolean, answered_at timestamptz, no text)
language sql stable security definer set search_path to '' as $$
  select s.id, s.reference, coalesce(o.legal_name_en, o.legal_name_ar), m.code::text, s.mot_code, b.sent_at, s.status not in ('COMPLETED', 'CANCELLED') and not ops.fn_shipment_left(s.id), b.asked is null, b.answered_at,
    (select r.ref_value from ops.shipment_reference r where r.shipment_id = s.id and r.ref_type = 'LCND')
  from ops.booking b join public.shipments s on s.id = b.shipment_id join public.modules m on m.id = s.module_id join core.organizations o on o.organization_id = b.tenant_id
  where b.provider_organization_id = public.current_tenant_id() order by b.answered_at is null desc, b.sent_at desc limit 200
$$;
revoke all on function public.fn_my_bookings() from public, anon, authenticated;
grant execute on function public.fn_my_bookings() to authenticated;

select public.fn_app_change_note('Shipments', 'The number the app gives a shipment at home (LIN, LOU) is called Local Consignment Number Document, LCND: EZN-LCN-0035 is EZN-LCND-0035 now. SHIPMENTS finds a shipment by it. A service provider sees its booking requests on SHIPMENTS too, tab SHARED WITH US, and on the page of the shipment, with a button to fill in or confirm the booking.');
