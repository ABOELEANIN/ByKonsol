-- Currencies: the list CURRENCY holds the exchange rates, and the cost calculation reads them there.
set session_replication_role = replica;
insert into md.cur (tenant_id, row_key, cur_code, cur_name, rate_to_egp, latest_fx_date, budget_year, budget_m01, active)
select 'a1000000-0000-0000-0000-000000000001', c, c, c, r, d::date, y, b, true
from (values ('XTA', 50, '2026-01-10', 2027, 52), ('XTB', 25, null, null, null)) x(c, r, d, y, b);
reset session_replication_role;

select t.ok('currencies', 'a rate is read from the currency list', (select rate = 50 and rate_date = '2026-01-10' from goods_services.fx('XTA', 'EGP', '2026-02-01')));
select t.ok('currencies', 'the same currency is 1', (select rate = 1 from goods_services.fx('EGP', 'EGP', '2026-02-01')));
select t.refused('currencies', 'a rate from later is not used', $$select * from goods_services.fx('XTA', 'EGP', '2026-01-01')$$, 'rate on or before');
select t.refused('currencies', 'a rate without a date is not used', $$select * from goods_services.fx('XTB', 'EGP', '2026-02-01')$$, 'rate on or before');
select t.ok('currencies', 'the list shows the budget rates', (select (data->>'BUDGET_YEAR')::numeric = 2027 and (data->>'BUDGET_M01')::numeric = 52 from public.mdx_rows where row_key = 'XTA'));
select t.ok('currencies', 'the separate rate list is gone', to_regclass('md.fxe') is null);
