-- The list of tests and rules for the page Compliance Tests, the check of the report itself, and the worker that runs what was asked for.
create table qa.rule (id text primary key, module text not null, title text not null, formula text not null, rounding text not null, source text not null, valid_from text not null, decides text not null, movements text not null, depends_on text[] not null, not_covered text not null, tests text[] not null, sort integer generated always as identity);
insert into qa.rule (id, module, title, formula, rounding, source, valid_from, decides, movements, depends_on, not_covered, tests) values
  ('R-QTY-01', 'ORDERS', 'Shipments never take more than the approved order line', 'taken by shipments <= approved quantity of the order line', 'none, exact quantities', 'Owner requirement V7.2, section 4', 'always', 'Logistics Manager', 'order line: open to allocated', '{}', 'Split and moved lines are in the process tests', '{P01,P02}'),
  ('R-QTY-02', 'CUSTOMS', 'Declarations never take more than the shipment line', 'declared by lodged declarations <= quantity of the shipment line', 'none, exact quantities', 'Owner requirement V7.2, section 4', 'always', 'Customs specialist', 'shipment line: open to declared', '{R-QTY-01}', 'Two filings at the same moment are in the concurrency tests', '{P04,P05,P06,P09,P10,P11,P12,P13,P14,P15,P18,P19,P20,P21}'),
  ('R-QTY-03', 'CUSTOMS', 'A quantity is more than 0 and has a unit that converts', 'quantity > 0, unit = unit of the source or a listed conversion', 'conversion with 10 decimals', 'Owner requirement V7.2, section 4', 'always', 'Customs specialist', 'none', '{R-QTY-02}', '', '{P24,P25,P30}'),
  ('R-LOC-01', 'CUSTOMS', 'Every declaration names its port and its customs office', 'import: discharge and filing; export: loading and filing', 'none', 'Owner requirement V7.2, section 7', 'always', 'Customs specialist', 'none', '{}', '', '{P07,P08,P16,P17}'),
  ('R-SRC-01', 'CUSTOMS', 'Declared goods are the goods of the source, in the same direction', 'goods of the line = goods of the source; import from import, export from export', 'none', 'Owner requirement V7.2, section 5', 'always', 'Customs specialist', 'none', '{R-QTY-02}', '', '{P03,P27,P28,P29}'),
  ('R-SRC-02', 'FNL', 'Goods go back only from their own refused lot', 'returned <= refused of this lot, with its case', 'none', 'Owner requirement V7.2, section 8', 'always', 'Quality manager', 'refused lot: held to returned', '{R-SRC-01}', 'The refund itself waits for a decision of customs', '{P22,P23,M-FNL-3}'),
  ('R-DOC-01', 'CUSTOMS', 'A declaration number counts once in one organization', 'number and office are unique', 'none', 'Owner requirement V7.2, section 6', 'always', 'Customs specialist', 'none', '{}', '', '{P26}'),
  ('R-TAX-01', 'FNL', 'Duty and VAT of a home use import', 'duty = value x rate; VAT = (value + duty) x VAT rate', 'half up to 0.01', 'Made-up rates of this test', 'date of the declaration', 'Customs specialist', 'duty and VAT: due to paid', '{}', 'Rates by agreement are in the origin tests', '{M-FNL-1}'),
  ('R-FNL-01', 'FNL', 'Home use duty stays paid, also after production or a credit note', 'refund = 0 without a decision of customs for a refused lot', 'none', 'Owner requirement V7.2, section 8', 'always', 'Customs manager', 'none', '{R-TAX-01}', '', '{M-FNL-2}'),
  ('R-DRW-01', 'DRW', 'Duty back for material that left in an export', 'paid duty / imported x used in exports - claimed before', 'half up to 0.01', 'Made-up case of section 40A.5', 'date of the export', 'Customs manager', 'paid duty: claimed, approved, received', '{R-TAX-01}', 'Interest on a late refund', '{M-DRW-1,M-DRW-2,M-DRW-3}'),
  ('R-GUA-01', 'TAD', 'A guarantee secures the duty that is still suspended', 'suspended - discharged - paid = still secured', 'half up to 0.01', 'Made-up case of section 40A.5', 'date of the declaration', 'Customs manager', 'guarantee: free, used, released', '{}', 'A claim of customs on the guarantee is in the process tests', '{M-TAD-1,M-TAD-2}'),
  ('R-CUS-01', 'FZN', 'Goods in a zone are always accounted for', 'opening + in - valid exits = under custody', 'none', 'Made-up case of section 40A.5', 'day of the movement', 'Warehouse manager', 'custody: in, moved, out', '{}', '', '{M-FZN-1}'),
  ('R-TMP-01', 'TMP', 'Charge for a machine by started months, up to the ceiling of a year', 'min(base x 2 % x started months, base x 20 %)', 'half up to 0.01', 'Made-up rate of section 40A.5', 'day of release', 'Customs specialist', 'charge: due to paid', '{}', 'The rate of the law waits for a confirmed source', '{M-TMP-1}'),
  ('R-ICA-01', 'ICA', 'All material of production is accounted for', 'input = product + scrap + waste + loss', 'none', 'Made-up case of section 40A.5', 'day of the order', 'Manufacturing engineer', 'none', '{}', '', '{M-ICA-1}'),
  ('R-ICA-02', 'ICA', 'Own, submitted and accepted figures stay apart', 'the accepted figure on the day of the order decides', 'none', 'Owner requirement V7.2, section 13', 'from the day of the decision', 'Industrial officer', 'none', '{}', '', '{M-ICA-2}'),
  ('R-IDA-01', 'IDA', 'Imports stay inside the approved requirement', 'reserved + used <= approved requirement', 'none', 'Owner requirement V7.2, section 14', 'validity of the approval', 'Industrial officer', 'requirement: free, reserved, used', '{}', '', '{M-IDA-1}'),
  ('R-DEV-01', 'EZN', 'Used above accepted is an excess, by order and by import line', 'sum by order of max(0, used - accepted); never set off without a confirmed rule', 'quantity exact, duty half up to 0.01', 'Owner requirement V7.2, section 16', 'fiscal year', 'Customs manager', 'suspended duty: due', '{R-ICA-02}', 'A confirmed set-off rule', '{F01,F07,Y07,Y09,Y10,Y11}'),
  ('R-CHG-01', 'EZN', 'Additional charge for every started month', 'duty x 1.5 % x started months from the day of the import', 'half up to 0.01', 'Made-up convention of section 40A.4, no confirmed law', 'day of the import to day of payment', 'Customs manager', 'charge: due to paid', '{R-DEV-01}', 'The rate of the law waits for a confirmed source', '{F02,F08,Y02,Y04}'),
  ('R-VAT-01', 'EZN', 'VAT on the additional charge stays apart', 'charge x 14 %; other VAT = (value + duty) of the excess x 14 %', 'half up to 0.01', 'Made-up rate of section 40A.4', 'day of payment', 'Finance manager', 'VAT: due to paid', '{R-CHG-01}', '', '{F03,F09}'),
  ('R-PAY-01', 'EZN', 'Pay only what customs asked for, each receipt once', 'open = asked - paid; no payment before the decision', 'none', 'Owner requirement V7.2, sections 19 and 20', 'after the decision', 'Finance manager', 'settlement: open, paid, closed, sent back', '{R-CHG-01,R-VAT-01}', '', '{F04,F10,Y01,Y03,Y05}'),
  ('R-LCM-01', 'LCM', 'Only what is no refund and no expense becomes cost of the goods', 'landed cost + duty paid later; charge is an expense, VAT comes back', 'half up to 0.01', 'Owner requirement V7.2, section 21', 'period of the entry', 'Finance manager', 'journal: cost, expense, VAT, payable', '{R-PAY-01}', '', '{F05,F11,Y06}'),
  ('R-LCM-02', 'LCM', 'Added cost follows the goods', 'sold + in stock + scrapped = added cost', 'the rest goes to the largest part', 'Owner requirement V7.2, section 21', 'day of the settlement', 'Finance accountant', 'cost: sold, stock, scrap', '{R-LCM-01}', '', '{F06,F12}'),
  ('R-LCM-03', 'LCM', 'A cost is divided without losing a cent', 'cost x share by value, weight, volume or quantity', 'half up to 0.01, the rest goes to the largest part', 'Owner requirement V7.2, section 21', 'rate of the day', 'Finance accountant', 'cost: divided', '{}', '', '{M-LCM-1,M-LCM-2}'),
  ('R-YEAR-01', 'EZN', 'A fiscal year closes when nothing is open', 'no open settlement, difference, gap, guarantee or cost', 'none', 'Owner requirement V7.2, section 16', 'fiscal year', 'Customs manager and Finance', 'year: open to closed', '{R-DEV-01,R-PAY-01}', '', '{Y08}'),
  ('R-QIZ-01', 'QIZ', 'Share of qualifying content reaches the limit', 'qualifying content / value >= limit', 'the share is compared unrounded', 'Made-up limit of section 40A.5', 'day of the export', 'Industrial officer', 'none', '{}', 'Evidence of the entry in the United States', '{M-QIZ-1}'),
  ('R-COO-01', 'COO', 'Origin is judged by the rule of each agreement', 'foreign value / price <= maximum of the agreement', 'the share is compared unrounded', 'Made-up limits of section 40A.5', 'day of the export', 'Industrial officer', 'none', '{}', 'Cumulation is in the process tests', '{M-COO-1}'),
  ('R-EDF-01', 'EDF', 'Export support is money of its own', 'exports x rate + additions - deductions; still to come = approved - received', 'half up to 0.01', 'Made-up programme of section 40A.5', 'programme and year', 'Finance manager', 'support: claimed, approved, received', '{}', '', '{M-EDF-1,M-EDF-2}');

alter table qa.test add column rule_id text references qa.rule (id), add column earlier text, add column source text;
update qa.test t set rule_id = r.id from qa.rule r where t.id = any (r.tests);
update qa.test set source = 'tests/db/compliance/' || case when id like 'P%' then '10_filing.sql' when id like 'F%' then '20_year.sql' when id like 'Y%' then '21_year_more.sql' else '30_modules.sql' end;
-- what release 40 (fd24a6a) did, as the independent review reported it
update qa.test set earlier = case when id = any ('{P05,P06,P09,P11,P13,P15,P19,P21,P22,P28,P29,P30}') then 'Release 40 (fd24a6a): the database saved it. VERIFIED FAIL, corrected in release 41 (25663ed2).' else 'Release 40 (fd24a6a): VERIFIED PASS.' end where id ~ '^[PF]\d\d$';
do $$ begin
  if exists (select 1 from qa.test where rule_id is null) then raise exception 'Tests without a rule: %', (select string_agg(id, ' ') from qa.test where rule_id is null); end if;
  if exists (select 1 from qa.rule r, unnest(r.tests) x where not exists (select 1 from qa.test t where t.id = x)) then raise exception 'A rule names a test that does not exist'; end if; end $$;

-- ---------- the check of the report itself: a wrong expected figure, a broken preparation and a refusal for another reason have to be seen
create table qa.probe (like qa.test including all);
insert into qa.probe (id, module, requirement, title, purpose, inputs, fn, sort) values ('S1', '-', '40A.7', 'The right figure', '-', '-', 'probe', 1), ('S2', '-', '40A.7', 'One cent beside it', '-', '-', 'probe', 2), ('S3', '-', '40A.7', 'A preparation that does not work', '-', '-', 'probe', 3), ('S4', '-', '40A.7', 'Refused, but for another reason', '-', '-', 'probe', 4), ('S5', '-', '40A.7', 'Saved, though it has to be refused', '-', '-', 'probe', 5);
create function qa.probe(p_id text) returns void language plpgsql as $$ begin
  case p_id when 'S1' then perform qa.see('1,600 x 1.5 % x 84', '{"charge": 2016.00}', jsonb_build_object('charge', 1600 * 0.015 * 84));
    when 'S2' then perform qa.see('1,600 x 1.5 % x 84', '{"charge": 2016.01}', jsonb_build_object('charge', 1600 * 0.015 * 84));
    when 'S3' then perform qa.do('manager', 'select public.fn_that_is_not_there()');
    when 'S4' then perform qa.refuse('manager', 'A statement with a mistake', 'select public.fn_that_is_not_there()', 'left to declare');
    else perform qa.refuse('manager', 'A statement that works', 'select 1', 'left to declare'); end case; end $$;
create function qa.self_test() returns jsonb language plpgsql as $$ declare v jsonb := '[]'; p record; r jsonb; begin
  for p in select x.id, x.title, t.want from qa.probe x join (values ('S1', 'VERIFIED PASS'), ('S2', 'VERIFIED FAIL'), ('S3', 'BLOCKED'), ('S4', 'VERIFIED FAIL'), ('S5', 'VERIFIED FAIL')) t (id, want) on t.id = x.id order by x.id loop
    r := qa.run_test(p.id); v := v || jsonb_build_object('id', p.id, 'title', p.title, 'expected', p.want, 'actual', r ->> 'status', 'ok', r ->> 'status' = p.want); end loop;
  return v; end $$;

-- ---------- what the results belong to
create table qa.kit (one boolean primary key default true check (one), digest text not null, installed_at timestamptz not null default now());
insert into qa.kit (digest) values (:'digest');
create function qa.versions() returns jsonb language sql stable as $$
  select jsonb_build_object('kit', (select k.digest from qa.kit k), 'database', version(), 'timezone', current_setting('TimeZone'), 'clock', now(), 'money', 'numeric, 2 decimals, half up', 'quantity', 'numeric, 10 decimals', 'seed', 'none: every figure is written in the test',
    'rules', (select md5(string_agg(md5(p.prosrc), '' order by n.nspname, p.proname, p.oid::regprocedure::text)) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'cst', 'ops', 'core', 'goods_services', 'md') and p.proname not like 'fn\_compliance\_%'),
    'migration', (select (regexp_match(q.x::text, '>(\d{14})<'))[1] from (select query_to_xml('select max(version) as v from supabase_migrations.schema_migrations', false, false, '') as x where to_regclass('supabase_migrations.schema_migrations') is not null) q)) $$;

/** Takes away what is left of the made-up data. Every test takes its own data back, so nothing should be left; the answer says what was. */
create function qa.reset() returns jsonb language plpgsql as $$ declare v_left bigint; begin
  perform qa.guard();
  select count(*) into v_left from core.organizations o where o.legal_name_en in ('QA Factory A', 'QA Factory B', 'QA Supplier', 'QA Customer', 'QA Broker');
  if v_left > 0 then raise exception '% made-up organizations are left on this database. Install the tests again.', v_left; end if;
  truncate qa.id, qa.step restart identity;
  return jsonb_build_object('left_over', v_left);
end $$;

-- ---------- the worker: runs what was asked for, writes every result down at once, and takes up a run that was interrupted
create procedure qa.work() language plpgsql as $$ declare r ops.compliance_run; v_test text; v jsonb; begin
  perform qa.guard();
  if not exists (select 1 from ops.compliance_run x where x.status in ('QUEUED', 'RUNNING')) then return; end if;
  if not pg_try_advisory_lock(hashtext('qa.work')) then return; end if;
  select * into r from ops.compliance_run x where x.status in ('QUEUED', 'RUNNING') order by x.run_no limit 1;
  if r.id is null then perform pg_advisory_unlock(hashtext('qa.work')); return; end if;
  update ops.compliance_run set status = 'RUNNING', started_at = coalesce(started_at, clock_timestamp()), taken_up = taken_up + (r.status = 'RUNNING')::integer, versions = versions || qa.versions() where id = r.id;
  commit;
  v := qa.self_test();
  update ops.compliance_run set self_test = v where id = r.id;
  commit;
  foreach v_test in array r.tests loop
    exit when not exists (select 1 from ops.compliance_run x where x.id = r.id and x.status = 'RUNNING');
    continue when exists (select 1 from ops.compliance_result s where s.run_id = r.id and s.test_id = v_test);
    v := qa.run_test(v_test);
    perform ops.fn_compliance_keep(r.id, v);
    commit;
  end loop;
  update ops.compliance_run set status = 'DONE', finished_at = clock_timestamp() where id = r.id and status = 'RUNNING';
  update ops.compliance_run set gate = ops.fn_compliance_gate(id) where id = r.id;
  perform pg_advisory_unlock(hashtext('qa.work'));
end $$;

-- ---------- the list of the page
delete from ops.compliance_test; delete from ops.compliance_rule;
insert into ops.compliance_rule (id, module, title, formula, rounding, source, valid_from, decides, movements, depends_on, not_covered, kit, sort) select r.id, r.module, r.title, r.formula, r.rounding, r.source, r.valid_from, r.decides, r.movements, r.depends_on, r.not_covered, k.digest, r.sort from qa.rule r, qa.kit k;
insert into ops.compliance_test (id, module, rule_id, requirement, scenario, title, purpose, inputs, owner, severity, earlier, source, kit, sort) select t.id, t.module, t.rule_id, t.requirement, t.scenario, t.title, t.purpose, t.inputs, t.owner, t.severity, t.earlier, t.source, k.digest, t.sort from qa.test t, qa.kit k;
select ops.fn_compliance_note('TESTS_CHANGED', null, (select digest from qa.kit));
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then perform cron.schedule('compliance-tests', '30 seconds', 'call qa.work()'); end if; end $$;
