-- Machinery released temporarily (programme V5.0, article 34): the charge per started month, its limit per year, payments, and how it left.
set client_min_messages = warning;
insert into public.modules (code, name, direction, scope, family) select 'TAD', 'TAD', 'INBOUND', 'FOREIGN', 'COMPLIANCE' where not exists (select 1 from public.modules m where m.code::text = 'TAD');
create function t.machine(no text, more jsonb default '{}') returns text language sql stable as $$ select format('select public.fn_tad_machine_save(%L)', jsonb_build_object('line_id', t.dline(no), 'name', 'Press ' || no, 'kind', 'GENERAL') || more) $$;
create function t.machine_id(no text) returns uuid language sql stable security definer as $$ select id from cst.machine_stay where name = 'Press ' || no order by created_at desc limit 1 $$;
create function t.unmachine(no text, note text default 'wrong line') returns text language sql stable as $$ select format('select public.fn_tad_machine_remove(%L, %L)', t.machine_id(no), note) $$;
create function t.charge(no text, receipt text, more jsonb default '{}') returns text language sql stable as $$ select format('select public.fn_tad_payment_save(%L)', jsonb_build_object('machine_id', t.machine_id(no), 'amount', 50, 'receipt', receipt) || more) $$;
create function t.uncharge(receipt text, note text default 'typed wrong') returns text language sql stable security definer as $$ select format('select public.fn_tad_payment_undo(%s, %L)', max(id), note) from cst.machine_payment where receipt = $1 $$;
create function t.machine_row(no text) returns jsonb language sql as $$ select x from jsonb_array_elements(public.fn_tad_machines() -> 'machines') x where x ->> 'name' = 'Press ' || no $$;
-- a machine that customs released that many months ago; its duty is 1,000 when nothing else is said
create function t.machine_in(no text, months int, duty numeric default 1000) returns void language plpgsql security definer as $$ begin
  perform t.import(no, 1, 100, jsonb_build_object('regime', 'TEMP_ADMISSION', 'currency', 'EGP', 'tax_currency', 'EGP', 'fx_rate', 1, 'released_at', (current_date - make_interval(months => months))::date, 'lodged_at', (current_date - make_interval(months => months, days => 3))::date));
  delete from cst.declaration_tax where line_id = t.dline(no) and tax_type = 'DUTY';
  if duty is not null then insert into cst.declaration_tax (line_id, tenant_id, tax_type, base, amount) select id, tenant_id, 'DUTY', 0, duty from cst.declaration_line where id = t.dline(no); end if;
end $$;
delete from cst.machine_rule;
with s as (insert into cst.reg_source (module, jurisdiction, authority, regulation, article, says) values ('TAD', 'EG', 'Customs', 'Test law of machines', '34', 'Only for the test') returning id)
insert into cst.machine_rule (jurisdiction, kind, month_pct, year_pct, source_id, effective_from) select 'EG', k, m, y, id, current_date - 2000 from s, (values ('GENERAL', 2, 20), ('RENEWABLE', 1, 10)) v (k, m, y);

select t.ok('machinery', 'a part of a month counts as a month, and a year costs at most its limit', (select string_agg(x.months || ':' || trim_scale(x.share_pct), ' ' order by d.day) = '1:2 1:2 2:4 10:20 12:20 13:22 25:42' from
  unnest(array['2025-01-15', '2025-02-14', '2025-02-15', '2025-10-20', '2026-01-14', '2026-01-15', '2027-01-20']::date[]) d (day), cst.fn_machine_share('2025-01-15', d.day, 2, 20) x));

set role authenticated;
select t.as_person('manager');
do $$ begin perform t.machine_in('MC-1', 3); perform t.machine_in('MC-2', 14); perform t.machine_in('MC-3', 14); perform t.machine_in('MC-4', 1, null); perform t.machine_in('MC-5', 80); perform t.machine_in('MC-6', 1); perform t.import('MC-9', 1, 100); end $$;
select t.refused('machinery', 'a module that is switched off', t.machine('MC-1'), 'switched off');
do $$ begin perform public.fn_module_save('TAD', true); end $$;
select t.refused('wrong input', 'a machine whose import was not released temporarily', t.machine('MC-9'), 'released temporarily');
select t.refused('machinery', 'a machine without a name', t.machine('MC-1', '{"name": " "}'), 'name of the machine');
select t.refused('machinery', 'a machine without its kind', t.machine('MC-1', '{"kind": "CAR"}'), 'kind of machine');
select t.ok('machinery', 'the import line can be chosen', exists (select 1 from jsonb_array_elements(public.fn_tad_machines() -> 'lines') x where x ->> 'declaration_no' = 'MC-1') and not exists (select 1 from jsonb_array_elements(public.fn_tad_machines() -> 'lines') x where x ->> 'declaration_no' = 'MC-9'));
reset role;
select t.breaks('add a machine', 'manager', t.machine('MC-1'), 'cst.machine_stay', '{cst.machine_stay}');
set role authenticated;
select t.refused('again', 'the same import line is added twice', t.machine('MC-1'), 'already in the list');
do $$ begin perform t.do(t.machine('MC-2')); perform t.do(t.machine('MC-3', '{"kind": "RENEWABLE"}')); perform t.do(t.machine('MC-4')); perform t.do(t.machine('MC-5')); end $$;
select t.ok('machinery', '3 months and a day: 4 started months, 8 % of 1,000', (select (x ->> 'months')::int = 4 and (x ->> 'charge')::numeric = 80 and (x ->> 'paid')::numeric = 0 from t.machine_row('MC-1') x), t.machine_row('MC-1')::text);
select t.ok('machinery', '14 months: 20 % for the first year and 3 started months', (t.machine_row('MC-2') ->> 'charge')::numeric = 260, t.machine_row('MC-2')::text);
select t.ok('machinery', 'renewable energy costs half', (t.machine_row('MC-3') ->> 'charge')::numeric = 130, t.machine_row('MC-3')::text);
select t.ok('machinery', 'an unknown duty leaves the charge unknown', t.machine_row('MC-4') ->> 'charge' is null and (t.machine_row('MC-4') ->> 'months')::int = 2, t.machine_row('MC-4')::text);
select t.ok('machinery', 'and so does a release before the rule', t.machine_row('MC-5') ->> 'charge' is null, t.machine_row('MC-5')::text);

-- payments
select t.refused('wrong input', 'a charge without a receipt', t.charge('MC-1', ' '), 'customs receipt');
select t.refused('machinery', 'a charge of 0', t.charge('MC-1', 'R-1', '{"amount": 0}'), 'more than 0');
select t.refused('machinery', 'a charge paid tomorrow', t.charge('MC-1', 'R-1', jsonb_build_object('paid_on', current_date + 1)), 'in the future');
reset role;
select t.breaks('record a charge for a machine', 'manager', t.charge('MC-1', 'R-1'), 'cst.machine_payment', '{cst.machine_payment}');
set role authenticated;
select t.refused('again', 'the same receipt twice', t.charge('MC-1', 'R-1'), 'already recorded');
select t.ok('machinery', 'what was paid is told beside the charge', (t.machine_row('MC-1') ->> 'paid')::numeric = 50);
select t.refused('machinery', 'a machine with payments stays', t.unmachine('MC-1'), 'payments of this machine first');
select t.refused('wrong input', 'take a charge back without a reason', t.uncharge('R-1', ''), 'Enter the reason');
reset role;
select t.breaks('take back a charge', 'manager', t.uncharge('R-1'), 'cst.machine_payment', '{cst.machine_payment}');
set role authenticated;
select t.refused('again', 'a charge is taken back twice', t.uncharge('R-1'), 'already taken back');
select t.ok('machinery', 'taken back, it stays in the list with its reason and does not count', (select (x ->> 'paid')::numeric = 0 and x -> 'payments' -> 0 ->> 'undone_why' = 'typed wrong' from t.machine_row('MC-1') x));

-- it leaves: the charge stops
select t.refused('machinery', 'it leaves with a day, a way and a declaration', t.machine('MC-2', jsonb_build_object('id', t.machine_id('MC-2'), 'left_on', current_date)), 'together');
select t.refused('machinery', 'not before it came', t.machine('MC-2', jsonb_build_object('id', t.machine_id('MC-2'), 'left_on', current_date - 900, 'left_how', 'RE_EXPORTED', 'left_ref', 'E-1')), 'was released on');
select t.refused('machinery', 'and not tomorrow', t.machine('MC-2', jsonb_build_object('id', t.machine_id('MC-2'), 'left_on', current_date + 1, 'left_how', 'RE_EXPORTED', 'left_ref', 'E-1')), 'in the future');
do $$ begin perform t.do(t.machine('MC-2', jsonb_build_object('id', t.machine_id('MC-2'), 'left_on', (current_date - make_interval(months => 14) + interval '40 days')::date, 'left_how', 'RE_EXPORTED', 'left_ref', 'E-1'))); end $$;
select t.ok('machinery', 'after it left, no month is added', (select (x ->> 'charge')::numeric = 40 and x ->> 'left_ref' = 'E-1' from t.machine_row('MC-2') x), t.machine_row('MC-2')::text);
select t.refused('wrong input', 'take a machine out without a reason', t.unmachine('MC-3', ''), 'Enter the reason');
reset role;
select t.breaks('take a machine out', 'manager', t.unmachine('MC-3'), 'cst.machine_stay', '{cst.machine_stay}');
set role authenticated;
select t.refused('again', 'a machine is taken out twice', t.unmachine('MC-3'), 'Machine not found');
select t.ok('machinery', 'its import line can be chosen again', t.machine_row('MC-3') is null and exists (select 1 from jsonb_array_elements(public.fn_tad_machines() -> 'lines') x where x ->> 'declaration_no' = 'MC-3'));
do $$ begin perform t.do(t.charge('MC-4', 'R-4')); end $$;

-- the duty is kept in the currency of the declaration and owed in the one of customs
reset role;
create temp table t_fx on commit preserve rows as select id, currency, fx_rate from cst.declaration where id = t.decl('MC-1');
update cst.declaration set currency = 'USD', fx_rate = 50 where id = t.decl('MC-1');
select t.ok('machinery', 'the duty of a machine declared in a foreign currency is counted at the rate of the declaration', (select duty = 50000 and charge = round(50000 * share_pct / 100, 2) from cst.fn_machines(t.id('NILE')) where id = t.machine_id('MC-1')), (select jsonb_agg(m)::text from cst.fn_machines(t.id('NILE')) m where id = t.machine_id('MC-1')));
update cst.declaration d set currency = f.currency, fx_rate = f.fx_rate from t_fx f where f.id = d.id;
set role authenticated;

-- who may what
select t.as_person('purchaser');
select t.refused('no right', 'an internal user adds a machine', t.machine('MC-6'), 'Only a manager');
select t.refused('no right', 'an internal user takes a machine out', t.unmachine('MC-1'), 'Only a manager');
select t.refused('no right', 'an internal user records a charge', t.charge('MC-1', 'R-9'), 'Only a manager');
select t.refused('no right', 'an internal user takes a charge back', t.uncharge('R-4'), 'Only a manager');
select t.refused('machinery', 'nor opens the list', 'select public.fn_tad_machines()', 'Only a manager');
select t.as_person('other_manager');
select t.ok('machinery', 'another organization sees none', public.fn_tad_machines() -> 'machines' = '[]' and public.fn_tad_machines() -> 'lines' = '[]' and not exists (select 1 from cst.machine_stay) and not exists (select 1 from cst.machine_payment));
select t.refused('machinery', 'nor pays for its machine', t.charge('MC-1', 'R-9'), 'Machine not found');
select t.refused('machinery', 'nor takes a payment back', t.uncharge('R-4'), 'already taken back');
select t.as_person('manager');
