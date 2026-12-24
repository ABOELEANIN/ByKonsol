-- An import into an economic zone: its declaration says so, its duty is suspended. And the papers of a shipment. All data are invented.
set client_min_messages = warning;
create function pg_temp.lot_regime() returns text language sql security definer as $$ select customs_regime from goods_services.lot where lot_no = 'EZD-1/1' $$;
create function pg_temp.lot_state() returns text language sql security definer as $$ select f.state from goods_services.lot z cross join lateral cst.fn_lot_duty(z.organization_uid, z.item_code, z.lot_no) f where z.lot_no = 'EZD-1/1' $$;
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.import('EZD-1', 100, 1000, jsonb_build_object('regime', 'ECONOMIC_ZONE', 'released_at', current_date)); perform t.duty_rate('EZD-1', 10); perform t.do(t.receive_no('EZD-1')); end $$;
select t.ok('economic zone', 'goods take the regime of their declaration', pg_temp.lot_regime() = 'ECONOMIC_ZONE', pg_temp.lot_regime());
select t.ok('economic zone', 'their duty is suspended', pg_temp.lot_state() = 'SUSPENDED' and (t.pick('PAY', 'EZD-1') ->> 'suspended')::boolean, pg_temp.lot_state());
select t.refused('economic zone', 'and it is not paid', t.paid_sql('EZD-1', 100), 'suspended under this regime');
select t.refused('economic zone', 'a regime that nobody knows', t.declaration_sql('EZD-2', '{"regime": "MOON"}'), 'regime');

-- the papers: one invoice, one declaration, one certificate that names the shipment and one that names the invoice
reset role;
insert into public.shipments (id, tenant_id, template_id, module_id, reference, incoterm, port_of_loading, port_of_discharge)
  select t.keep('PAPERS', gen_random_uuid()), t.id('NILE'), t.id('template'), t.id('module'), 'PAPERS-1', 'FOB', 'EGAAA', 'EGBBB';
insert into ops.shipment_cargo (shipment_id, tenant_id, packages, net_kg, gross_kg) values (t.id('PAPERS'), t.id('NILE'), 7, 90, 100);
insert into ops.shipment_reference (shipment_id, tenant_id, ref_type, ref_value, source) values (t.id('PAPERS'), t.id('NILE'), 'BL', 'BL-77', 'MANUAL');
set role authenticated;
select t.as_person('manager');
do $$ begin
  perform t.do(t.invoice_sql('PAPER-INV', jsonb_build_object('shipment_id', t.id('PAPERS'))));
  perform t.do(t.declaration_sql('PAPER-ICD', jsonb_build_object('shipment_id', t.id('PAPERS'), 'regime', 'ECONOMIC_ZONE')));
  perform t.do(t.paper('PAPER-COO', 'EZD-1/1', '{"shipment_ref": "PAPERS-1"}')); perform t.do(t.paper('PAPER-EUR', 'EZD-1/1', '{"invoice_ref": "PAPER-INV"}')); perform t.do(t.paper('PAPER-NOT', 'EZD-1/1', '{"shipment_ref": "PAPERS-2"}'));
end $$;
create function pg_temp.papers() returns jsonb language sql as $$ select public.fn_shipment_papers(t.id('PAPERS')) $$;
select t.ok('papers', 'the invoice with its seller, buyer and lines', (select v ->> 'invoice_no' = 'PAPER-INV' and v ->> 'seller' = 'Delta Mills' and v ->> 'buyer' <> '' and v ->> 'buyer_tax' = '100000001' and v -> 'seller_tax' = 'null' and (v -> 'lines' -> 0 ->> 'value')::numeric = 10
  from jsonb_array_elements(pg_temp.papers() -> 'invoices') v), (pg_temp.papers() -> 'invoices')::text);
select t.ok('papers', 'what was packed and the number of the transport document', pg_temp.papers() ->> 'transport_no' = 'BL-77' and (pg_temp.papers() -> 'cargo' ->> 'packages')::int = 7 and pg_temp.papers() -> 'units' = '[]');
select t.ok('papers', 'the certificates that name the shipment or its invoice, no other', (select string_agg(p ->> 'proof_no', ' ' order by p ->> 'proof_no') = 'PAPER-COO PAPER-EUR' from jsonb_array_elements(pg_temp.papers() -> 'proofs') p));
select t.ok('papers', 'the declaration with its regime and taxes', (select d ->> 'regime' = 'ECONOMIC_ZONE' and jsonb_array_length(d -> 'lines') = 1 and jsonb_array_length(d -> 'taxes') >= 1
  from jsonb_array_elements(pg_temp.papers() -> 'declarations') d), (pg_temp.papers() -> 'declarations')::text);
select t.as_person('purchaser');
select t.ok('papers', 'an internal user reads them too', pg_temp.papers() -> 'invoices' -> 0 ->> 'invoice_no' = 'PAPER-INV');
select t.as_person('other_manager');
select t.ok('papers', 'another organization gets nothing', pg_temp.papers() is null);
reset role;
