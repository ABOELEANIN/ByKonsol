-- The customs dashboard (docs/adr/0112): eighteen key figures and fifteen reports, read from the records of the pages that do the work.
set client_min_messages = warning;
reset role;
create function t.da_figures(a date default '2025-01-01', z date default '2027-12-31') returns jsonb language sql stable as $$ select public.fn_key_figures(a, z) $$;
create function t.da_sum(k text, c text default 'EGP') returns numeric language sql stable as $$ select (x ->> 'amount')::numeric from jsonb_array_elements(t.da_figures()) x where x ->> 'kind' = k and x ->> 'currency' = c $$;
create function t.da_n(k text) returns bigint language sql stable as $$ select (x ->> 'n')::bigint from jsonb_array_elements(t.da_figures()) x where x ->> 'kind' = k and x ->> 'currency' is null $$;
create function t.da(code text, a date default '2025-01-01', z date default '2027-12-31') returns jsonb language sql stable as $$ select public.fn_customs_report(code, a, z) -> 'rows' $$;
create function t.da_sql(code text, a date default '2025-01-01', z date default '2027-12-31') returns text language sql immutable as $$ select format('select public.fn_customs_report(%L, %L, %L)', code, a, z) $$;
grant execute on all functions in schema t to public;
insert into cst.finding (id, tenant_id, kind, about, title, found_by, found_on, amount, currency, responsible, due_on) values (md5('dashboard V')::uuid, t.id('NILE'), 'VIOLATION', 'DEADLINE', 'DA penalty', 'CUSTOMS', '2026-06-01', 1500, 'EGP', t.id('w_customs'), '2026-07-01'), (md5('dashboard U')::uuid, t.id('NILE'), 'VIOLATION', 'DEADLINE', 'DA penalty abroad', 'CUSTOMS', '2026-06-02', 20, 'XRA', t.id('w_customs'), '2026-07-01');

set role authenticated;
select t.as_person('manager');
-- ---------- the figures ----------
select t.ok('dashboard', 'each figure has one line for each currency', (select count(*) = count(distinct (x ->> 'kind', x ->> 'currency')) from jsonb_array_elements(t.da_figures()) x));
select t.ok('dashboard', 'an amount without an approved rate stays in its own currency', t.da_sum('PENALTIES') >= 1500 and t.da_sum('PENALTIES', 'XRA') = 20, t.da_figures()::text);
select t.ok('dashboard', 'a period without data has no figure, not a zero', not exists (select 1 from jsonb_array_elements(t.da_figures('2001-01-01', '2001-12-31')) x where x ->> 'kind' in ('DUTY_PAID', 'VAT_PAID', 'PENALTIES', 'AGREEMENT_SAVINGS', 'PORT_COSTS')) and (select x -> 'amount' = 'null' from jsonb_array_elements(t.da_figures('2001-01-01', '2001-12-31')) x where x ->> 'kind' = 'CLEARANCE_HOURS'));
reset role;
select t.ok('dashboard', 'active files are the files that are not closed', (select f.n from cst.fn_key_figures(t.id('NILE'), '2025-01-01', '2027-12-31') f where f.kind = 'FILES') = (select count(*) from cst.customs_file f join public.shipments s on s.id = f.shipment_id where f.tenant_id = t.id('NILE') and f.closed_at is null and not s.is_test and s.status::text <> 'CANCELLED'));
select t.ok('dashboard', 'duty paid is the duty of the declarations', (select sum(f.amount) from cst.fn_key_figures(t.id('NILE'), '2025-01-01', '2027-12-31') f where f.kind = 'DUTY_PAID')
  = (select sum(x.paid_amount) from cst.declaration_tax x join cst.declaration_line l on l.id = x.line_id join cst.declaration d on d.id = l.declaration_id where d.tenant_id = t.id('NILE') and d.direction = 'IMPORT' and d.status in ('PAID', 'RELEASED') and not x.is_estimate and x.tax_type = 'DUTY' and coalesce(d.paid_at, d.released_at) >= '2025-01-01'));
select t.ok('dashboard', 'what is suspended is what the obligations say, in each currency', not exists (select 1 from cst.fn_key_figures(t.id('NILE'), '2025-01-01', '2027-12-31') f
  where f.kind = 'SUSPENDED' and f.amount <> (select sum(o.suspended) from cst.fn_obligations(t.id('NILE')) o join cst.declaration_line l on l.id = o.line_id join cst.declaration d on d.id = l.declaration_id where cst.fn_tax_currency(d) = f.currency)));
select t.ok('dashboard', 'a rate turned round gives the same money', (select count(*) = 2 from cst.fn_egp_rates(t.id('NILE'), '{EGP,EGP,XRA}', public.fn_today()) r right join (values (1), (2)) v (x) on r.currency = 'EGP'));
insert into cst.fx_rate (tenant_id, from_currency, to_currency, rate, rate_on, source, status, decided_at) values (t.id('NILE'), 'EGP', 'XRA', 4, public.fn_today(), 'Test bank', 'APPROVED', now());
set role authenticated;
select t.as_person('manager');
select t.ok('dashboard', 'with an approved rate it is counted in EGP', t.da_sum('PENALTIES', 'XRA') is null and t.da_sum('PENALTIES') >= 1505, t.da_sum('PENALTIES')::text);

-- ---------- the reports ----------
select t.ok('dashboard', 'every report answers with rows of one length', (select count(*) = 15 and bool_and(q.one) from unnest('{DAILY_IMPORT,DAILY_EXPORT,SHIPMENT_AGE,INSPECTION_AGE,MISSING_PAPERS,ACID_UCR,DISPUTES,FINDINGS,OFFICE_AGE,BROKER_AGE,DUTY_ITEM,DUTY_HS,REGIME_LIABILITY,EZ_COMPONENTS,AGREEMENTS}'::text[]) c
  cross join lateral (select count(distinct jsonb_array_length(x)) <= 1 as one from jsonb_array_elements(t.da(c)) x) q));
select t.ok('dashboard', 'the daily import report holds each declaration once', (select count(*) = count(distinct x ->> 1) and count(*) > 0 from jsonb_array_elements(t.da('DAILY_IMPORT')) x where x ->> 1 is not null) and t.da('DAILY_IMPORT', '2001-01-01', '2001-01-31') = '[]');
select t.ok('dashboard', 'offices and brokers count the same declarations', (select sum((x ->> 1)::int) from jsonb_array_elements(t.da('OFFICE_AGE')) x) = (select sum((x ->> 1)::int) from jsonb_array_elements(t.da('BROKER_AGE')) x));
select t.ok('dashboard', 'duties by item and by HS code give the same total', (select sum(coalesce((x ->> 3)::numeric, 0) + coalesce((x ->> 4)::numeric, 0) + coalesce((x ->> 5)::numeric, 0)) from jsonb_array_elements(t.da('DUTY_ITEM')) x)
  = (select sum(coalesce((x ->> 3)::numeric, 0) + coalesce((x ->> 4)::numeric, 0) + coalesce((x ->> 5)::numeric, 0)) from jsonb_array_elements(t.da('DUTY_HS')) x));
select t.ok('dashboard', 'a balance in an economic zone is what came in less what left', not exists (select 1 from jsonb_array_elements(t.da('EZ_COMPONENTS')) x where (x ->> 2)::numeric + (x ->> 3)::numeric - (x ->> 4)::numeric - (x ->> 5)::numeric - (x ->> 6)::numeric <> (x ->> 7)::numeric), t.da('EZ_COMPONENTS')::text);
select t.ok('dashboard', 'the findings name the penalty', t.da('FINDINGS') @> '[["DA penalty"]]');
select t.ok('dashboard', 'lines of an agreement show what was saved and never a minus', not exists (select 1 from jsonb_array_elements(t.da('AGREEMENTS')) x where (x ->> 4)::numeric < 0));

-- ---------- the score of customs brokers: half clearance time, a quarter corrections, a quarter penalties ----------
reset role;
-- four declarations of one broker: two released in time (one corrected), one released late with a penalty, one still open after ten days; a fresh one and a draft do not count
set session_replication_role = replica;
insert into cst.declaration (id, tenant_id, country_code, direction, regime, declaration_no, broker_org_uid, currency, status, lodged_at, released_at)
  select md5('score ' || v.k)::uuid, t.id('NILE'), 'EG', 'IMPORT', 'HOME_USE', 'SCORE-' || v.k, b.org_uid, 'USD', v.s, v.l, v.r
    from (select min(o.org_uid) as org_uid from core.organizations o) b, (values ('A', 'RELEASED', timestamptz '2025-03-01 10:00+02', timestamptz '2025-03-03 10:00+02'), ('B', 'RELEASED', '2025-03-01 10:00+02', '2025-03-04 10:00+02'), ('C', 'RELEASED', '2025-03-01 10:00+02', '2025-03-04 11:00+02'),
      ('D', 'LODGED', '2025-03-10 10:00+02', null), ('E', 'LODGED', now() - interval '1 day', null), ('F', 'DRAFT', null, null)) v (k, s, l, r);
insert into cst.declaration_correction (tenant_id, declaration_id, kind, authority_ref, authority_on, reason, asked_by, accepted, answered_by, answered_at) select t.id('NILE'), md5('score ' || v.k)::uuid, 'CHANGE', 'SC-' || v.k, '2025-03-05', 'Weight', t.id('manager'), v.a, t.id('w_customs'), now() from (values ('A', true), ('B', false)) v (k, a);
insert into cst.finding (id, tenant_id, kind, about, title, found_by, found_on, amount, currency, declaration_id, responsible, due_on, removed_at, removed_why) select md5('score V' || v.d)::uuid, t.id('NILE'), v.k, 'DEADLINE', 'Score ' || v.d, 'CUSTOMS', '2025-03-06', 10, 'EGP', md5('score ' || v.d)::uuid, t.id('w_customs'), '2025-04-01', v.gone, case when v.gone is not null then 'Entered twice' end from (values ('C', 'VIOLATION', null::timestamptz), ('A', 'FINDING', null), ('B', 'VIOLATION', now())) v (d, k, gone);
set session_replication_role = origin;
create function t.da_score(a date, z date) returns jsonb language sql stable as $$ select coalesce(jsonb_agg(to_jsonb(s) - 'broker' order by s.broker nulls last), '[]') from cst.fn_broker_scores(t.id('NILE'), a, z) s $$;
select t.ok('dashboard', 'a broker is scored on time, corrections and penalties, and all brokers together', t.da_score('2025-03-01', '2025-03-31') = '[{"n": 4, "in_time": 50.0, "uncorrected": 75.0, "unpunished": 75.0, "score": 62.5}, {"n": 4, "in_time": 50.0, "uncorrected": 75.0, "unpunished": 75.0, "score": 62.5}]', t.da_score('2025-03-01', '2025-03-31')::text);
select t.ok('dashboard', 'a period without declarations of a broker has no score', t.da_score('2001-01-01', '2001-12-31') = '[]');
set role authenticated;
select t.as_person('manager');
select t.ok('dashboard', 'the key figure is the score of all brokers', (select (x ->> 'amount')::numeric = 62.5 and (x ->> 'n')::int = 4 from jsonb_array_elements(t.da_figures('2025-03-01', '2025-03-31')) x where x ->> 'kind' = 'BROKER') and not exists (select 1 from jsonb_array_elements(t.da_figures('2001-01-01', '2001-12-31')) x where x ->> 'kind' = 'BROKER'));
select t.ok('dashboard', 'the report shows the three parts and the score of each broker, and none without a broker', (select count(*) = 1 from jsonb_array_elements(t.da('BROKER_AGE', '2025-03-01', '2025-03-31')) x where x ->> 0 is not null and x -> 7 = '50.0' and x -> 8 = '75.0' and x -> 9 = '75.0' and x -> 10 = '62.5')
  and not exists (select 1 from jsonb_array_elements(t.da('BROKER_AGE')) x where x ->> 0 is null and x ->> 10 is not null), t.da('BROKER_AGE', '2025-03-01', '2025-03-31')::text);
reset role;
delete from cst.finding f where f.title like 'Score _';
delete from cst.declaration d where d.declaration_no like 'SCORE-_';
set role authenticated;
select t.as_person('manager');
select t.refused('dashboard', 'a report nobody knows', t.da_sql('SECRET'), 'was not found');
select t.refused('dashboard', 'a period that ends before it starts', t.da_sql('DUTY_HS', '2027-02-01', '2027-01-01'), 'before the first day');
select t.refused('dashboard', 'a period without its first day', t.da_sql('DUTY_HS', null), 'Enter the first and the last day');
select t.refused('dashboard', 'more than three years', t.da_sql('DUTY_HS', '2020-01-01'), 'three years at most');
select t.as_person('purchaser');
select t.refused('dashboard', 'an internal user without the right reads the figures', 'select public.fn_key_figures(''2026-01-01'', ''2026-12-31'')', 'work role opens it');
select t.refused('dashboard', 'or a report', t.da_sql('DUTY_HS'), 'work role opens it');
select t.as_person('other_manager');
select t.refused('dashboard', 'an organization without Customs has no figures', 'select public.fn_key_figures(''2026-01-01'', ''2026-12-31'')', 'Customs is switched off');
select t.refused('dashboard', 'and no reports', t.da_sql('FINDINGS'), 'Customs is switched off');
select t.refused('dashboard', 'the parts behind them are closed', format('select * from cst.fn_key_figures(%L, ''2026-01-01'', ''2026-12-31'')', t.id('NILE')), 'permission denied');
reset role;
-- with Customs on, another organization sees only its own, and a module that is off has no report
update public.organization_module_settings s set enabled = true where s.organization_id = t.id('OTHER') and s.module_code = 'CST';
set role authenticated;
select t.as_person('other_manager');
select t.ok('dashboard', 'another organization sees none of it', coalesce(t.da_sum('PENALTIES'), 0) = 0 and not t.da('FINDINGS') @> '[["DA penalty"]]');
select t.refused('dashboard', 'economic zones are switched off', t.da_sql('EZ_COMPONENTS'), 'switched off');
reset role;
update public.organization_module_settings s set enabled = false where s.organization_id = t.id('OTHER') and s.module_code = 'CST';
