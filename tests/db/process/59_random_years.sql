-- Rules that must hold whatever the numbers are: a year of random imports, orders and accepted figures, random settlements and random payments.
-- The numbers come from one seed, so a failure can be made again: psql -v seed=0.42. Nothing here works out the expected amount a second time;
-- each check compares two answers of the app with each other, or an answer with a limit.
\if :{?seed}
\else
\set seed 0.2612
\endif
set client_min_messages = warning;
select setseed(:seed);
select t.keep('seed', md5(:'seed')::uuid);
create function t.any(low numeric, high numeric, places int default 0) returns numeric language sql volatile as $$ select round((low + (high - low) * random())::numeric, places) $$;

-- the months of the charge, 3,000 pairs of days
create table t.t_months as select d, d + (random() * 1500)::int as e, (random() * 60)::int as n from (select '2015-01-01'::date + (random() * 3000)::int as d from generate_series(1, 3000)) x;
select t.ok('random numbers', 'months: a whole number of months later is that number, whatever a part counts for', (select bool_and(cst.fn_months(d, (d + make_interval(months => n))::date, p) = n) from t.t_months, unnest('{FULL,NONE,DAYS}'::text[]) p));
select t.ok('random numbers', 'months: by days lies between not at all and in full, and these are one apart at most', (select bool_and(a <= b and b <= c and c - a in (0, 1)) from t.t_months cross join lateral (select cst.fn_months(d, e, 'NONE') a, cst.fn_months(d, e, 'DAYS') b, cst.fn_months(d, e, 'FULL') c) x));
select t.ok('random numbers', 'months: a day later is never less', (select bool_and(cst.fn_months(d, e + 1, p) >= cst.fn_months(d, e, p)) from t.t_months, unnest('{FULL,NONE,DAYS}'::text[]) p));

-- 10 imports, 60 orders, accepted figures that change in the middle of the year
insert into goods_services.goods_services (organization_uid, item_code, description, type_code, base_uom, status)
  select g.organization_uid, x.code, x.code, g.type_code, g.base_uom, 'DRAFT' from goods_services.goods_services g, (values ('R-FG1'), ('R-FG2')) x (code) where g.item_code = 'C-MAT' on conflict do nothing;
do $$ begin perform t.accept('RN-1', 'R-FG1', t.any(1, 1.2, 3), '2018-01-01', '2018-06-30'); perform t.accept('RN-2', 'R-FG1', t.any(1, 1.2, 3), '2018-07-01', '2018-12-31'); perform t.accept('RN-3', 'R-FG2', t.any(1, 1.2, 3), '2018-01-01', '2018-12-31'); end $$;
set role authenticated;
select t.as_person('manager');
do $$ declare i int; d date; q int; begin
  perform t.do(t.year_sql('2018', '2018-01-01', '2018-12-31'));
  for i in 1..10 loop perform t.owed('RI-' || i, t.any(20000, 60000), t.any(1000, 900000, 2), t.any(1000, 900000, 2), t.on_day('2018-01-01'::date + (random() * 60)::int)); perform t.do(t.receive_no('RI-' || i)); end loop;
  for i in 1..60 loop q := t.any(50, 1500); d := '2018-04-15'::date + (random() * 250)::int;
    perform t.make('RO-' || i, 'R-FG' || (1 + i % 2), q, round(q * t.any(0.95, 1.3, 4), 2), 'RI-' || (1 + (random() * 9)::int) || '/1', d); end loop;
  perform t.do(format('select public.fn_fyr_report_make(%L)', t.yr('2018'))); end $$;
reset role;

create view t.v_order as select o.*, y.line_id, y.lot_no as lot, y.product as prod from cst.yearly_order o join cst.yearly_line y on y.id = o.yearly_line_id where y.report_id = (t.rep('2018')).id;
create view t.v_line as select y.*, b.assessed, (select sum(z.qty) from goods_services.lot z where z.declaration_line_id = y.line_id) as came from cst.yearly_line y join cst.fn_obligations(t.id('NILE')) b on b.line_id = y.line_id and b.component = 'DUTY' where y.report_id = (t.rep('2018')).id;
create view t.v_found as select e.*, f.state, f.left_qty, f.left_duty, f.left_vat from cst.exposure e join cst.fn_exposures(t.id('NILE'), t.yr('2018')) f on f.id = e.id where e.kind = 'EXCESS';

select t.ok('random numbers', 'the year holds both: orders over and orders under the accepted figures, on one import', exists (select 1 from t.v_order group by line_id having sum(excess) > 0 and sum(favourable) > 0) and (select count(*) = 60 from t.v_order), (select count(*)::text from t.v_order));
select t.ok('random numbers', 'each order is either over or under, and the two together are what was used less what was accepted', (select bool_and(excess >= 0 and favourable >= 0 and excess * favourable = 0 and actual - accepted = excess - favourable) from t.v_order));
select t.ok('random numbers', 'an import bears the orders that were over, all of them, and nothing is taken off for the others', (select bool_and(y.excess = o.excess and y.favourable = o.favourable and y.set_off = 0) from cst.yearly_line y join (select yearly_line_id, sum(excess) excess, sum(favourable) favourable from t.v_order group by 1) o on o.yearly_line_id = y.id));
select t.ok('random numbers', 'so it is never less than what the import as a whole was over', (select bool_and(excess >= actual - accepted) and bool_or(excess > greatest(0, actual - accepted)) from t.v_line));
select t.ok('random numbers', 'the duty of a difference is the share of the goods in the duty of the import, to a cent', (select bool_and(abs(duty * came - assessed * excess) <= 0.01 * came) from t.v_line));
select t.ok('random numbers', 'and no import bears more than its duty', (select bool_and(d <= a) from (select sum(duty) d, max(assessed) a from t.v_line group by line_id) x));
select t.ok('random numbers', 'the twelve months are the year', (select sum(w.excess) from generate_series(1, 12) m cross join lateral cst.fn_year_rows(t.id('NILE'), make_date(2018, m, 1), (make_date(2018, m, 1) + interval '1 month')::date - 1) w) = (select sum(excess) from t.v_line));

-- each difference is settled in one to four parts of random size, the last one takes what is left
create table t.t_stl (no text primary key, icd text, principal numeric, vat numeric);
grant all on t.t_stl to authenticated; grant select on t.v_found, t.v_line to authenticated;
create function t.left_on(icd text) returns numeric language sql stable security definer as $$ select sum(left_qty) from t.v_found f where f.line_id = t.dline(icd) $$;
create function t.random_settlements() returns void language plpgsql as $$ declare i int; k int; n int; no text; q numeric; begin
  for i in 1..10 loop continue when coalesce(t.left_on('RI-' || i), 0) = 0; n := 1 + (random() * 3)::int;
    for k in 1..n loop no := 'RS-' || i || '-' || k; q := t.left_on('RI-' || i); q := case when k = n then q else round(q * t.any(0.05, 0.6, 3), 3) end;
      perform t.do(t.stl_sql(no, 'RI-' || i, null, jsonb_build_object('report_id', (t.rep('2018')).id, 'qty', q, 'required_on', '2026-01-15', 'counts_until', '2026-01-15')));
      insert into t.t_stl values (no, 'RI-' || i, (t.stl(no)).principal, (t.stl(no)).vat_on_duty); end loop;
    perform t.refused('random numbers', 'RI-' || i || ': when all of it is settled there is nothing left to settle', t.stl_sql('RS-X', 'RI-' || i, null, jsonb_build_object('report_id', (t.rep('2018')).id)), 'already settled');
  end loop; end $$;
set role authenticated;
select t.as_person('manager');
select t.random_settlements();
reset role;
select t.ok('random numbers', 'however a difference is cut up, the parts add up to it to the cent', (select bool_and(coalesce(s.p, 0) = f.duty and coalesce(s.v, 0) = f.vat) from (select line_id, sum(duty) duty, sum(vat) vat from t.v_found group by 1) f left join (select t.dline(icd) line_id, sum(principal) p, sum(vat) v from t.t_stl group by 1) s on s.line_id = f.line_id),
  (select string_agg(concat_ws(' ', f.exposure_no, f.duty, f.left_duty, f.left_qty), ', ') from t.v_found f));
select t.ok('random numbers', 'a longer time never costs less, and the charge stands on the principal alone', (select bool_and((cst.fn_settlement_calc((t.stl(s.no)).id, d + 40) ->> 'charge')::numeric >= (cst.fn_settlement_calc((t.stl(s.no)).id, d) ->> 'charge')::numeric and cst.fn_settlement_calc((t.stl(s.no)).id, d) #>> '{parts,0,amount}' = s.principal::text) from t.t_stl s, unnest('{2020-02-29,2022-07-31,2025-12-31}'::date[]) d));

-- customs accepts them as worked out; random payments on random days, some taken back
create table t.t_pay (no text, part int, day date, duty numeric);
grant all on t.t_pay to authenticated;
create table t.t_before as select s.no, (cst.fn_settlement_calc((t.stl(s.no)).id) ->> 'charge')::numeric charge from t.t_stl s;
grant select on t.t_before to authenticated;
create function t.calc_of(no text, until_day date default null) returns jsonb language sql stable security definer as $$ select cst.fn_settlement_calc((t.stl(no)).id, until_day) $$;
create function t.open_of(no text) returns numeric language sql stable security definer as $$ select amount - paid from cst.fn_settlement_sums((t.stl(no)).id) where code = 'DUTY_PRINCIPAL_DUE' $$;
create function t.random_payments() returns void language plpgsql as $$ declare s record; k int; n int; a numeric; d date; c jsonb; begin
  for s in select * from t.t_stl order by no loop
    c := t.calc_of(s.no); perform t.accepted(s.no);
    perform t.do(t.sstep(s.no, 'ASSESS', jsonb_build_object('reference', 'RA-' || s.no, 'duty', s.principal, 'charge', c -> 'charge', 'vat', c -> 'vat', 'other_vat', s.vat)));
    perform t.as_person('approver'); perform t.do(t.sstep(s.no, 'ACCEPT')); perform t.do(t.sstep(s.no, 'AUTHORISE')); perform t.as_person('manager');
    n := 1 + (random() * 3)::int; d := '2020-01-01';
    for k in 1..n loop a := t.open_of(s.no); exit when a = 0; a := case when k = n then a else round(a * t.any(0.1, 0.9, 3), 2) end; continue when a = 0; d := d + (random() * 500)::int;
      perform t.do(t.spay(s.no, 'RP-' || k, jsonb_build_object('duty', a, 'paid_on', d))); insert into t.t_pay values (s.no, k, d, a); end loop;
    perform t.refused('random numbers', s.no || ': when all is paid a cent more is refused', t.spay(s.no, 'RP-X', '{"duty": 0.01}'), 'Only 0');
  end loop; end $$;
set role authenticated;
select t.random_payments();
reset role;
select t.ok('random numbers', 'the payments of a settlement are its principal, in the ledger too', (select bool_and(p.d = s.principal) from t.t_stl s join (select no, sum(duty) d from t.t_pay group by 1) p using (no)) and (select sum(duty) from t.t_pay) = (select sum(amount) from cst.obligation_move m where m.kind = 'PAYMENT' and m.component = 'DUTY' and m.reference like 'RS-%'));
select t.ok('random numbers', 'who pays earlier never owes a higher charge', (select bool_and((t.calc_of(b.no) ->> 'charge')::numeric <= b.charge + 0.02) from t.t_before b));
select t.ok('random numbers', 'and each part bears the charge up to its own day', (select bool_and((select sum((x ->> 'amount')::numeric) from jsonb_array_elements(t.calc_of(s.no) -> 'parts') x) = s.principal) from t.t_stl s));
select t.ok('random numbers', 'the ledger holds: what was assessed is what was paid, what left, what is due and what is suspended', (select bool_and(o.assessed + o.increased - o.reduced - o.exempt - o.paid - o.discharged = o.outstanding and o.payable + o.suspended = o.outstanding and least(o.payable, o.suspended, o.outstanding) >= 0) from cst.fn_obligations(t.id('NILE')) o where o.line_id in (select t.dline('RI-' || i) from generate_series(1, 10) i)),
  (select string_agg(to_jsonb(o)::text, ' ') from cst.fn_obligations(t.id('NILE')) o where o.line_id = t.dline('RI-1')));

-- a payment that is taken back leaves everything as it was
create table t.t_state as select o.line_id, o.component, o.paid, o.payable, o.suspended from cst.fn_obligations(t.id('NILE')) o;
set role authenticated;
do $$ declare x record; begin for x in select p.id, p.duty, p.paid_on, p.receipt, s.settlement_no from cst.settlement_payment p join cst.settlement s on s.id = p.settlement_id where s.settlement_no like 'RS-%' order by random() limit 8 loop
  perform public.fn_stl_pay_undo(x.id, 'the bank sent it back');
  perform t.ok('random numbers', x.settlement_no || ': what was paid back is due again', t.open_of(x.settlement_no) = x.duty, t.open_of(x.settlement_no)::text);
  perform t.do(t.spay(x.settlement_no, x.receipt || 'b', jsonb_build_object('duty', x.duty, 'paid_on', x.paid_on))); end loop; end $$;
reset role;
select t.ok('random numbers', 'taken back and paid again is the same as paid once', not exists (select o.line_id, o.component, o.paid, o.payable, o.suspended from cst.fn_obligations(t.id('NILE')) o except select * from t.t_state));

-- the landed cost that follows them
select t.ok('random numbers', 'each settlement has one draft of the landed cost, over what customs assessed', (select bool_and((t.job(s.no)).status = 'DONE' and x.n = 1 and x.amount = (select sum(z.amount) from cst.fn_settlement_sums((t.stl(s.no)).id) z)) from t.t_stl s
  cross join lateral (select count(distinct a.id) n, sum(p.amount) amount from cst.cost_adjustment a join cst.cost_adjustment_part p on p.adjustment_id = a.id where a.settlement_id = (t.stl(s.no)).id) x));
