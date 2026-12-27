-- Who changed what: every table is in the change history or has a reason here why not, and id numbers stay out.
set client_min_messages = warning;
create table t.not_logged (pattern text, why text);
insert into t.not_logged values
  ('audit.%', 'the histories themselves'),
  ('retired.%', 'copies kept for undo'),
  ('t.%', 'this test'),
  ('core.sync_issue', 'written by a job'), ('core.demo_change', 'what people changed in the demo, kept for the reset: a history itself'), ('core.demo_copy', 'backup of the last resets of the demo: a history itself'),
  ('intel.air%', 'public reference and flight data, from outside'), ('intel.aviation%', 'flight and weather data, from outside'),
  ('intel.maritime_data', 'vessel data, from outside'), ('intel.track_points', 'positions, from outside'),
  ('intel.api_sync_jobs', 'run state of jobs'), ('intel.api_usage%', 'counters'),
  ('md.name_job', 'run state of a job'), ('md.cur_rate', 'a history itself: the exchange rate of each day'), ('md.place_name', 'translations made by a job'), ('public.record_texts', 'translations made by a job; the typed text is in the history of its record'), ('goods_services.goods_services_i18n_job', 'run state of a job'), ('goods_services.%_history', 'a history itself'),
  ('public.act_as%', 'its own history: public.act_as_log'), ('public.aim_%', 'what the assistant learned, no client records'),
  ('public.app_change_notes', 'a history itself'), ('public.app_doc_%', 'help pages, own history'), ('public.app_error_log', 'a log'),
  ('public.audit_log', 'the history itself'), ('public.auth_rate_log', 'counters'), ('public.ai_usage', 'a log'), ('public.password_change_log', 'a log'),
  ('public.cache_%', 'copies for speed'), ('public.cities', 'fixed list'), ('public.languages', 'fixed list'),
  ('public.data_quality_score', 'measured every night'), ('public.effective_access', 'calculated from the rights'),
  ('public.rpt_%', 'calculated'), ('public.job_state', 'run state of jobs'), ('public.form_counters', 'last number used'),
  ('public.agent_email%', 'messages, kept as sent'), ('public.email_%', 'messages, kept as received'),
  ('public.wa_%', 'messages and link codes'), ('public.site_assistant_log', 'a log'), ('public.user_sessions', 'a log'),
  ('ops.approval_pass', 'holds a row only inside one decision; the decision is in ops.approval_decision'),
  ('ops.compliance_rule', 'comes from the test files; each new set is a line of ops.compliance_event'), ('ops.compliance_test', 'comes from the test files; each new set is a line of ops.compliance_event'),
  ('ops.compliance_result', 'written once and never changed: a history itself'),
  ('ops.deploy_%', 'who deploys now and before: a history itself'),
  ('public.order_edit_locks', 'who has an order open now; the change itself is in the history of the order'),
  ('public.map_%', 'sample shipments that move every two minutes'), ('public.name_translations', 'translations made by a job'),
  ('public.site_content%', 'own history: public.site_content_history'), ('public.ui_%', 'column widths and order per person'),
  ('cst.year_job_row', 'the rows of a report in work, gone when it is made; the report itself is in the history'),
  ('cst.reg_source_version', 'a history itself: what a legal source said before each change'),
  ('public.workflow_%', 'own history: public.workflow_changes and public.workflow_events');
select t.ok('history', 'in the change history, or a reason why not: ' || x.name, false, 'attach audit.fn_attach() or add it to 05_history.sql')
from (select n.nspname || '.' || c.relname as name, c.oid from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where c.relkind in ('r', 'p') and not c.relispartition and n.nspname in ('public', 'core', 'goods_services', 'md', 'cst', 'ops', 'intel', 'audit', 'retired')) x
where not exists (select 1 from pg_trigger g join pg_proc p on p.oid = g.tgfoid where g.tgrelid = x.oid and p.proname in ('fn_log', 'trg_audit'))
  and not exists (select 1 from t.not_logged l where x.name like l.pattern);
select t.ok('history', 'tables with a change history: ' || count(distinct tgrelid), count(distinct tgrelid) > 170)
from pg_trigger where tgname in ('zz_audit', 't_audit');

-- id numbers: that they changed, never what they are
update public.users set passport_number = 'A1234567', national_id = '29001010000001', nationality = 'EG', phone = '+201000000001' where id = (select min(id::text)::uuid from public.users);
select t.ok('history', 'a passport number is not in the history, the change is', new_values ->> 'passport_number' = '(hidden)'
    and new_values ->> 'national_id' = '(hidden)' and new_values ->> 'phone' = '+201000000001', new_values::text)
from audit.change_log where table_name = 'public.users' order by id desc limit 1;
select t.ok('history', 'no id number anywhere in it', not exists (select 1 from audit.change_log where new_values::text ~ 'A1234567|29001010000001'));
update public.modules set description = repeat('x', 9000) where id = (select id from public.modules limit 1);
select t.ok('history', 'a very long value is kept as its size', new_values ->> 'description' ~ '^\(900\d characters, md5 [0-9a-f]{32}\)$', left(new_values ->> 'description', 60))
from audit.change_log where table_name = 'public.modules' order by id desc limit 1;
select t.refused('history', 'nobody changes the history', 'update audit.change_log set actor = null', 'append-only');
select t.refused('history', 'nobody empties the history', 'delete from public.audit_log', 'append-only');
