-- The reconciliation of temporary admission says the same as the custody and the overview, on every day that is asked for.
set client_min_messages = warning;
create function t.report(d1 int default -400, d2 int default 0) returns jsonb language sql as $$ select public.fn_tad_report(current_date + d1, current_date + d2) $$;
create function t.report_lot(lot text, d1 int default -400, d2 int default 0) returns jsonb language sql as $$ select l from jsonb_array_elements(t.report(d1, d2) -> 'lots') l where l ->> 'lot_no' = lot $$;
create function t.report_money(k text, d2 int default 0) returns numeric language sql as $$ select (m ->> k)::numeric from jsonb_array_elements(t.report(-400, d2) -> 'money') m where m ->> 'currency' = 'EGP' $$;
create function t.report_guarantee(no text, d2 int default 0) returns jsonb language sql as $$ select g from jsonb_array_elements(t.report(-400, d2) -> 'guarantees') g where g ->> 'guarantee_no' = no $$;
create function t.admitted() returns numeric language sql stable security definer as $$ select sum(b.balance_qty) from goods_services.custody_balance b where b.customs_regime = 'TEMPORARY_ADMISSION' and b.organization_uid = t.org('NILE') $$;
create function t.taxes_of(no text) returns numeric language sql stable security definer as $$ select sum(x.amount) * 50 from cst.declaration_tax x where x.line_id = t.dline(no) $$;
create function t.ledger_adds_up() returns boolean language sql as $$ select bool_and((l ->> 'opening')::numeric + (l ->> 'received')::numeric - (l ->> 'used')::numeric - (l ->> 'released')::numeric - (l ->> 'destroyed')::numeric = (l ->> 'book')::numeric) from jsonb_array_elements(t.report(-5) -> 'lots') l $$;

set role authenticated;
select t.as_person('manager');
do $$ begin perform t.import('RT-1', 1000, 2000, '{"regime": "TEMP_ADMISSION"}'); perform t.do(t.receive_no('RT-1')); end $$;
select t.ok('reports', 'a lot shows what came in and the taxes that are suspended on it', (t.report_lot('RT-1/1') ->> 'book')::numeric = 1000 and (t.report_lot('RT-1/1') ->> 'suspended')::numeric = round(t.taxes_of('RT-1'), 2)
  and t.taxes_of('RT-1') > 0 and t.report_lot('RT-1/1') ->> 'declaration_no' = 'RT-1', t.report_lot('RT-1/1')::text);
select t.ok('reports', 'opening, in, out and what is left add up for every lot', t.ledger_adds_up());
select t.ok('reports', 'on a day before the goods came the lot is not there', t.report_lot('RT-1/1', -400, -30) is null);

-- the overview counts every regime, the report only temporary admission
reset role;
create temp table others as select coalesce(sum(x.unit_taxes * b.balance_qty), 0) as taxes from cst.fn_lot_taxes(t.id('NILE')) x
  join goods_services.custody_balance b on b.organization_uid = t.org('NILE') and b.item_code = x.item_code and b.lot_no = x.lot_no where x.regime <> 'TEMPORARY_ADMISSION' and x.currency = 'EGP';
grant select on others to public;
set role authenticated;
select t.as_person('manager');
select t.ok('reports', 'the report and the overview suspend the same', abs(t.report_money('suspended') + (select taxes from others) - t.money('suspended')) < 0.05, t.report_money('suspended') || ' ' || t.money('suspended'));

-- the guarantees behind it, as they stood on the last day
do $$ begin perform t.do(t.rcv('guarantee', jsonb_build_object('guarantee_no', 'RG-1', 'kind', 'BANK', 'scheme', 'TAD', 'currency', 'EGP', 'amount', 100000, 'issued_on', current_date - 60, 'expires_on', current_date + 60)));
  perform t.do(t.rcv('guarantee', jsonb_build_object('guarantee_no', 'RG-2', 'kind', 'BANK', 'scheme', 'FZN', 'currency', 'EGP', 'amount', 100000, 'issued_on', current_date - 60, 'expires_on', current_date + 60))); end $$;
create temp table covered as select t.report_money('covered') as was;
do $$ begin perform t.do(t.gmove('RG-1', 'USE', jsonb_build_object('amount', 700, 'moved_on', current_date - 6))); perform t.do(t.gmove('RG-2', 'USE', jsonb_build_object('amount', 50, 'moved_on', current_date - 6))); end $$;
select t.ok('reports', 'a used guarantee covers, one of a free zone does not', t.report_money('covered') = (select was + 700 from covered) and t.report_guarantee('RG-2') is null, t.report('-400') ->> 'money');
select t.ok('reports', 'before its use it covered nothing', (t.report_guarantee('RG-1', -7) ->> 'used')::numeric = 0 and (t.report_guarantee('RG-1') ->> 'used')::numeric = 700);
select t.ok('reports', 'what no guarantee covers is the rest', t.report_money('uncovered') = greatest(t.report_money('suspended') - t.report_money('covered'), 0));
select t.ok('reports', 'the report of today and the custody hold the same goods', (select sum((l ->> 'book')::numeric) from jsonb_array_elements(t.report() -> 'lots') l) =
  t.admitted());

-- who may read it, and for which days
select t.refused('reports', 'a report that ends before it starts', $$select t.report(0, -1)$$, 'before the last day');
select t.refused('reports', 'a report without a day', $$select public.fn_tad_report(null, current_date)$$, 'before the last day');
select t.refused('reports', 'a report of tomorrow', $$select t.report(0, 1)$$, 'in the future');
select t.as_person('purchaser');
select t.refused('reports', 'an internal user reads no report', $$select t.report()$$, 'for the Logistics Manager');
select t.as_person('other_manager');
select t.ok('reports', 'another organization sees nothing of it', t.report() -> 'lots' = '[]' and t.report() -> 'guarantees' = '[]');
reset role;
