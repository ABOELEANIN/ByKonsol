-- Release 42, V72-07: the yearly report of a large factory is made in the background. It is the same report as the one made at once, goes on after a fault, begins again when a record changes, and is written in one piece.
-- The year 2018 of 59: 60 production orders with figures by chance, one report already.
set client_min_messages = warning;
create function t.ask_report(code text, note text default null, background boolean default true) returns text language sql stable as $$ select t.rpc('fn_fyr_report_ask', jsonb_build_object('year', t.yr(code), 'note', note, 'background', background)) $$;
create function t.year_job(code text) returns cst.year_job language sql stable security definer as $$ select j from cst.year_job j where j.year_id = t.yr(code) order by j.asked_at desc, j.id limit 1 $$;
create function t.job_do(code text, action text) returns text language sql stable as $$ select t.rpc('fn_job_step', jsonb_build_object('id', (t.year_job(code)).id, 'action', action)) $$;
create function t.job_view(code text) returns jsonb language sql stable as $$ select r from jsonb_array_elements(public.fn_jobs_home() -> 'reports') r where r ->> 'id' = (t.year_job(code)).id::text $$;
create function t.year_lines(v integer) returns text language sql stable security definer as $$
  select md5(string_agg(x.line, chr(10) order by x.line)) from (select concat_ws('|', l.site_code, l.product, l.material, l.stage, l.lot_no, l.regime, l.line_id, l.norm_ids, l.produced, l.accepted, l.actual, l.excess, l.duty, l.vat, l.flags, (select string_agg(concat_ws('~', o.order_no, o.actual, o.excess), ',' order by o.order_no) from cst.yearly_order o where o.yearly_line_id = l.id)) as line
    from cst.yearly_line l join cst.yearly_report r on r.id = l.report_id where r.year_id = t.yr('2018') and r.version = v) x $$;
create function t.full_disk() returns trigger language plpgsql as $$ begin raise exception 'the disk is full' using errcode = '53100'; end $$;
grant execute on all functions in schema t to public;
set role authenticated;
select t.as_person('manager');

select t.refused('background', 'a year that is there already needs a reason for a new version', t.ask_report('2018'), 'Enter why a new version');
select t.refused('wrong input', 'a yearly report in the background of a year that is not there', t.rpc('fn_fyr_report_ask', '{"year": "00000000-0000-0000-0000-000000000000"}'), 'Fiscal year not found');
select t.refused('wrong input', 'a yearly report in the background of a year that has not ended', t.ask_report('NOW', 'x'), 'has not ended');
select t.refused('background', 'a closed year', t.ask_report('2025', 'x'), 'closed');
select t.ok('background', 'a small year is there at once', (t.do(t.ask_report('2018', 'at once', false))::jsonb ->> 'report') is not null and (t.year_job('2018')).id is null);
reset role;
select t.breaks('ask for the yearly report in the background', 'manager', t.ask_report('2018', 'in the background'), 'cst.year_job', '{cst.year_job}');
set role authenticated;
select t.refused('again', 'the same report in the background twice', t.ask_report('2018', 'x'), 'in the background already');
select t.refused('again', 'and at once beside it', format('select public.fn_fyr_report_make(%L, ''x'')', t.yr('2018')), 'in the background already');
select t.ok('background', 'it waits, with the number of its production orders', t.job_view('2018') ->> 'status' = 'WAITING' and (t.job_view('2018') ->> 'orders')::int = 60 and not (t.job_view('2018') ->> 'stale')::boolean, t.job_view('2018')::text);
reset role;

-- step by step: started, read, written
select coalesce(cst.fn_year_work(), '') as said1 \gset
select t.ok('background', 'it is started, and everybody sees it', :'said1' = 'RUNNING' and (t.year_job('2018')).status = 'RUNNING' and (t.year_job('2018')).started_at is not null);
select coalesce(cst.fn_year_work(), '') as said1 \gset
select t.ok('background', 'its rows are read; the report that is there stays the one that counts', :'said1' = 'READ' and (t.year_job('2018')).step = 'WRITE' and (t.year_job('2018')).lines > 0 and (select count(*) = (t.year_job('2018')).lines from cst.year_job_row w where w.job_id = (t.year_job('2018')).id)
  and (select r.version = 2 from cst.yearly_report r where r.year_id = t.yr('2018') and r.status = 'CURRENT'));
-- a fault of the machine: nothing of the report stays, the rows that were read do, and it is tried again
create trigger zzz_full after insert on cst.exposure_event for each row execute function t.full_disk();
create trigger zzz_full after insert on cst.yearly_line for each row execute function t.full_disk();
create temp table before_fault as select count(*) as reports, (select count(*) from cst.yearly_line) as lines, (select md5(string_agg(e::text, '' order by e.id)) from cst.exposure e) as exposures from cst.yearly_report;
select coalesce(cst.fn_year_work(), '') as said1 \gset
select t.ok('background', 'a fault while it is written: nothing of it stays, and it is tried again', :'said1' = 'AGAIN' and (t.year_job('2018')).tries = 1 and (t.year_job('2018')).error = 'the disk is full' and (t.year_job('2018')).step = 'WRITE'
  and (select b.reports = (select count(*) from cst.yearly_report) and b.lines = (select count(*) from cst.yearly_line) and b.exposures = (select md5(string_agg(e::text, '' order by e.id)) from cst.exposure e) from before_fault b), (t.year_job('2018'))::text);
select coalesce(cst.fn_year_work(), '') as said1 \gset
select t.ok('background', 'not at once, but after a minute', :'said1' = '' and (t.year_job('2018')).next_try_at > now() + interval '50 seconds');
drop trigger zzz_full on cst.exposure_event; drop trigger zzz_full on cst.yearly_line;
update cst.year_job set next_try_at = now() where status = 'RUNNING';
select coalesce(cst.fn_year_work(), '') as said1 \gset
select t.ok('background', 'then it goes on from the rows it has read, and the report is there', :'said1' = 'DONE' and (t.year_job('2018')).status = 'DONE' and (select r.version = 3 and r.note = 'in the background' and r.prepared_by = t.id('manager') and r.id = (t.year_job('2018')).report_id from cst.yearly_report r where r.year_id = t.yr('2018') and r.status = 'CURRENT'), (t.year_job('2018'))::text);
select t.ok('background', 'line by line and order by order the same report as the one made at once', t.year_lines(3) = t.year_lines(2) and t.year_lines(3) is not null);
select t.ok('background', 'the rows it had read are gone, and the one who asked is told', not exists (select 1 from cst.year_job_row) and exists (select 1 from public.workflow_notifications n where n.title = 'The yearly report is ready' and n.message = '2018' and n.user_ids = array[t.id('manager')]));
select coalesce(cst.fn_year_work(), '') as said1 \gset
select t.ok('background', 'nothing is left to do', :'said1' = '');

-- a record of the year changes between reading and writing
set role authenticated;
do $$ begin perform t.do(t.ask_report('2018', 'a change on the way')); end $$;
reset role;
do $$ begin perform cst.fn_year_work(); perform cst.fn_year_work(); end $$;
set session_replication_role = replica; -- only this throw-away copy changes a finished order
create temp table kept as select o.id, o.produced from cst.making_order o join cst.fiscal_year y on y.id = t.yr('2018') where o.tenant_id = t.id('NILE') and o.finished_on between y.starts_on and y.ends_on order by o.order_no limit 1;
update cst.making_order o set produced = o.produced + 5 from kept where kept.id = o.id;
set session_replication_role = origin;
select coalesce(cst.fn_year_work(), '') as said1 \gset
select t.ok('background', 'it sees that a record has changed and reads again', :'said1' = 'CHANGED' and (t.year_job('2018')).restarts = 1 and (t.year_job('2018')).step = 'READ');
select coalesce(cst.fn_year_work(), '') as said1 \gset
select coalesce(cst.fn_year_work(), '') as said2 \gset
select t.ok('background', 'the report has the figures after the change', :'said1' = 'READ' and :'said2' = 'DONE' and t.year_lines(4) <> t.year_lines(3)
  and (select r.fingerprint = cst.fn_year_print(r.tenant_id, y.starts_on, y.ends_on) from cst.yearly_report r join cst.fiscal_year y on y.id = r.year_id where r.year_id = t.yr('2018') and r.version = 4));
set session_replication_role = replica;
update cst.making_order o set produced = kept.produced from kept where kept.id = o.id;
set session_replication_role = origin;

-- a job that keeps failing says so; it is stopped or done again by a person
set role authenticated;
do $$ begin perform t.do(t.ask_report('2018', 'as it was')); end $$;
reset role;
create trigger zzz_full after insert on cst.yearly_line for each row execute function t.full_disk();
do $$ begin perform cst.fn_year_work(); perform cst.fn_year_work(); for i in 1..3 loop update cst.year_job set next_try_at = now() where status = 'RUNNING'; perform cst.fn_year_work(); end loop; end $$;
drop trigger zzz_full on cst.yearly_line;
select t.ok('background', 'after three tries it has failed, with the reason, and the one who asked is told', (t.year_job('2018')).status = 'FAILED' and (t.year_job('2018')).tries = 3 and not exists (select 1 from cst.year_job_row) and exists (select 1 from public.workflow_notifications n where n.title = 'A yearly report could not be made' and n.message ~ 'disk is full'));
select t.ok('background', 'the report before it still counts', (select r.version = 4 from cst.yearly_report r where r.year_id = t.yr('2018') and r.status = 'CURRENT'));
set role authenticated;
select t.ok('background', 'the page shows what failed and why', t.job_view('2018') ->> 'status' = 'FAILED' and t.job_view('2018') ->> 'error' = 'the disk is full');
select t.refused('wrong input', 'work in the background stopped that is over', t.job_do('2018', 'STOP'), 'does not fit');
reset role;
select t.breaks('stop or do again what runs in the background', 'manager', t.job_do('2018', 'AGAIN'), 'cst.year_job', '{cst.year_job}');
set role authenticated;
select t.refused('again', 'done again twice', t.job_do('2018', 'AGAIN'), 'does not fit');
do $$ begin perform t.do(t.job_do('2018', 'STOP')); end $$;
reset role;
select coalesce(cst.fn_year_work(), '') as said1 \gset
select t.ok('background', 'what was stopped is not worked on', :'said1' = '' and (t.year_job('2018')).status = 'STOPPED');
set role authenticated;
do $$ begin perform t.do(t.job_do('2018', 'AGAIN')); end $$;
reset role;
update cst.year_job set beat_at = now() - interval '11 minutes', next_try_at = now() - interval '11 minutes' where status = 'WAITING';
set role authenticated;
select t.ok('background', 'what nobody has worked on for ten minutes stands still', (t.job_view('2018') ->> 'stale')::boolean);
reset role;
set session_replication_role = replica;
update public.users set is_active = false where id = t.id('manager');
set session_replication_role = origin;
do $$ begin perform cst.fn_year_work(); perform cst.fn_year_work(); end $$;
set session_replication_role = replica;
update public.users set is_active = true where id = t.id('manager');
set session_replication_role = origin;
select t.ok('background', 'nothing is prepared in the name of a person who left', (t.year_job('2018')).status = 'FAILED' and (t.year_job('2018')).error ~ 'does not work here any more');
set role authenticated;
do $$ begin perform t.do(t.job_do('2018', 'AGAIN')); end $$;
reset role;
do $$ begin perform cst.fn_year_work(); perform cst.fn_year_work(); perform cst.fn_year_work(); end $$;
select t.ok('afterwards', 'a report that failed is made after all, as the one before the change', (t.year_job('2018')).status = 'DONE' and t.year_lines(5) = t.year_lines(3), (t.year_job('2018'))::text);

-- the other work that runs by itself: refused messages of an ERP system stay visible until the order is taken
insert into ops.order_message (tenant_id, source_id, message_id, body_hash, kind, order_no, revision, result, reason, said, answer) select s.tenant_id, s.id, 'LATE-1', 'x', 'PO', 'E-LATE', '1', 'REFUSED', 'FORMAT', 'qty is not a number', '{}' from ops.order_source s where s.tenant_id = t.id('NILE') order by s.created_at limit 1;
set role authenticated;
select t.ok('background', 'refused order messages are shown with their reason', (select bool_or(m ->> 'order_no' = 'E-LATE' and m ->> 'error' = 'qty is not a number') and bool_and(m ->> 'reason' is not null) from jsonb_array_elements(public.fn_jobs_home() -> 'messages') m), (public.fn_jobs_home() -> 'messages')::text);
select t.ok('background', 'an order that was refused first and taken later is not among them', not exists (select 1 from jsonb_array_elements(public.fn_jobs_home() -> 'messages') m where m ->> 'order_no' = 'E-1') and exists (select 1 from ops.order_message m where m.order_no = 'E-1' and m.result = 'REFUSED'));

select t.as_person('purchaser');
select t.refused('no right', 'a purchaser asks for the yearly report in the background', t.ask_report('2018', 'x'), 'manager');
select t.refused('no right', 'a purchaser stops what runs in the background', t.job_do('2018', 'STOP'), 'manager');
select t.refused('background', 'a purchaser does not see the background work', 'select public.fn_jobs_home()', 'manager');
select t.as_person('other_manager');
select t.ok('background', 'another organization sees none of it', not exists (select 1 from cst.year_job));
select t.refused('background', 'the rows that were read are closed to everybody', 'select 1 from cst.year_job_row', 'permission denied');
select t.refused('background', 'and stops none of it', t.job_do('2018', 'STOP'), 'not found|switched off');
reset role;
