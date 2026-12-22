-- The nightly clean-up of the histories (audit.fn_retention): old goes, young stays, business records are never touched.
set client_min_messages = warning;
-- the nightly clean-up: old goes, young stays
select set_config('byk.audit_purge', 'on', false);
create table audit.change_log_202001 partition of audit.change_log for values from ('2020-01-01') to ('2020-02-01');
insert into audit.change_log (at, table_name, op) values ('2020-01-15', 'public.shipments', 'U');
insert into public.audit_log (table_name, action, changed_at) values
  ('test', 'old', now() - interval '5 years 2 days'), ('test', 'young', now() - interval '4 years 11 months');
insert into public.act_as_log (user_id, tenant_id, action, at)
  select id, tenant_id, a, w from (select id, tenant_id from public.users where tenant_id is not null limit 1) u,
    (values ('old', now() - interval '5 years 2 days'), ('young', now() - interval '2 years')) v (a, w);
insert into public.user_sessions (session_id, user_id, device_class, user_agent, started_at, last_seen)
  select gen_random_uuid(), id, 'browser', d, w, w from (select id from public.users limit 1) u,
    (values ('old', now() - interval '12 months 2 days'), ('young', now() - interval '11 months')) v (d, w);
insert into public.site_assistant_log (session_id, visitor_hash, question, verdict, created_at) values
  ('s', 'v', 'old', 'answer', now() - interval '13 months'), ('s', 'v', 'young', 'answer', now() - interval '1 month');
select set_config('byk.audit_purge', '', false);
create table t.before as select (select count(*) from public.purchase_orders) po, (select count(*) from public.shipments) sh,
  (select count(*) from audit.change_log) cl, (select count(*) from public.wa_messages) wa, (select count(*) from public.email_messages) em;
select audit.fn_retention();
select t.ok('history', 'a month older than 5 years is gone', to_regclass('audit.change_log_202001') is null);
select t.ok('history', 'the rest of the change history is still there', (select count(*) from audit.change_log) = cl - 1) from t.before;
select t.ok('history', 'orders, shipments and messages are untouched', (select count(*) from public.purchase_orders) = po
  and (select count(*) from public.shipments) = sh and (select count(*) from public.wa_messages) = wa and (select count(*) from public.email_messages) = em) from t.before;
select t.ok('history', 'rights and act-as history: 5 years',
  (select string_agg(action, ',') from public.audit_log where table_name = 'test') = 'young'
  and (select string_agg(action, ',') from public.act_as_log where action in ('old', 'young')) = 'young');
select t.ok('history', 'sign-ins and assistant questions: 1 year',
  (select string_agg(user_agent, ',') from public.user_sessions where user_agent in ('old', 'young')) = 'young'
  and (select string_agg(question, ',') from public.site_assistant_log where question in ('old', 'young')) = 'young');
select t.ok('history', 'what was removed is written down', (select sum(removed) from audit.retention_log) = 5, (select string_agg(what || ' ' || removed, ', ') from audit.retention_log));
select t.ok('history', 'a second run removes nothing', audit.fn_retention() = 0);
select t.refused('history', 'after the clean-up the history is closed again', 'delete from audit.change_log', 'append-only');
