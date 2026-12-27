-- A vendor or customer is either foreign or local, never both (docs/adr/0052). DELTA and vendor_m are in the country of NILE; vendor_m is in a free zone.
set client_min_messages = warning;
reset role;
select t.both_ways(false);
create function t.abroad(k text) returns boolean language sql stable as $$ select (p ->> 'foreign')::boolean from jsonb_array_elements(public.fn_shipment_start_choices() #> '{PO,parties}') p where p ->> 'id' = t.id(k)::text $$;
create function t.side(k text, abroad boolean) returns text language sql stable security definer as $$ select format('select public.fn_party_foreign_save(%L, %L)', r.id, abroad) from public.partner_relationships r where r.tenant_id = t.id('NILE') and r.partner_org_id = t.id(k) $$;
create function t.side_kept(k text) returns boolean language sql stable security definer as $$ select c.is_foreign from core.organization_partners c join public.partner_relationships r on r.id = c.id where r.tenant_id = t.id('NILE') and r.partner_org_id = t.id(k) $$;
grant execute on all functions in schema t to public;

set role authenticated;
select t.as_person('purchaser');
do $$ begin perform t.o_save('PO', 'FL-' || k, jsonb_build_array(t.o_line(1, 'T-RAW', 10)), jsonb_build_object('stakeholder_id', t.id(k))) from (values ('DELTA'), ('vendor_m')) v (k); end $$;
select t.as_person('approver');
do $$ begin perform t.do(t.o_check('FL-' || k, true)) from (values ('DELTA'), ('vendor_m')) v (k); end $$;
select t.as_person('manager');
select t.ok('foreign or local', 'the same country is local', not t.abroad('DELTA') and not t.abroad('vendor_m'), public.fn_shipment_start_choices()::text);
do $$ begin perform t.do(t.side('vendor_m', true)); end $$;
select t.ok('foreign or local', 'one in a free zone can count as foreign', t.abroad('vendor_m'), public.fn_shipment_start_choices()::text);
select t.refused('foreign or local', 'a local vendor has no FIN', t.from_sql(t.goods_of('FL-DELTA 1 1')), 'This organization is local');
do $$ begin perform t.create_it('FL-1', t.from_sql(t.goods_of('FL-vendor_m 1 1'))); end $$;
select t.ok('foreign or local', 'a foreign vendor has one', t.on_ship('FL-1') = 'FL-vendor_m/1=1');
select t.ok('foreign or local', 'the usual routes of a local one are LIN and LOU', t.usual() -> 'kinds' <@ '["LIN", "LOU"]' and t.usual() ->> 'foreign' = 'false', (t.usual() -> 'kinds')::text);

-- ---------- an organization in a zone ----------
select t.as_person('purchaser');
select t.refused('foreign or local', 'Purchasing does not change it', t.side('DELTA', true), 'Only the Logistics team');
select t.as_person('other_manager');
select t.refused('foreign or local', 'nor does another organization', t.side('DELTA', true), 'Not found');
select t.as_person('manager');
select t.refused('foreign or local', 'one of the two', t.side('DELTA', null), 'Choose foreign or local');
do $$ begin perform t.do(t.side('DELTA', true)); end $$;
select t.ok('foreign or local', 'the Logistics team says that it counts as foreign', t.abroad('DELTA') and t.side_kept('DELTA') and t.usual() -> 'kinds' <@ '["FIN", "FOU"]');
do $$ begin perform t.do(t.side('DELTA', false)); end $$;
select t.ok('foreign or local', 'back to what the country says, nothing is kept', not t.abroad('DELTA') and t.side_kept('DELTA') is null);
do $$ begin perform t.do(t.side('vendor_m', false)); end $$;
select t.refused('foreign or local', 'a vendor that counts as local has no FIN either', t.from_sql(t.goods_of('FL-vendor_m 1 1')), 'This organization is local');
do $$ begin perform t.do(t.side('vendor_m', true)); end $$;

-- ---------- the vendor itself ----------
select t.as_person('party_admin');
select t.ok('foreign or local', 'a vendor asks for the kind that fits it', (public.fn_issued_choices() #>> '{PO,parties,0,foreign}')::boolean, public.fn_issued_choices()::text);
select t.as_person('manager');
do $$ begin perform t.do(t.side('vendor_m', false)); end $$;
select t.as_person('party_admin');
select t.refused('foreign or local', 'and for no other', t.ask_sql('FIN', t.goods_of('FL-vendor_m 1 1')), 'This organization is local');
reset role;
-- the tests after this one use the same organizations both ways again
select t.both_ways(true);
