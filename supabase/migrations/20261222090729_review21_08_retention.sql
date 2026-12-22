-- How long the histories are kept (owner decision 22 Dec 2026): who changed what 5 years, sign-ins and assistant questions 1 year.
-- Every night; what was removed is written in audit.retention_log. Orders, shipments, documents and messages are not touched.
set local lock_timeout = '3s';

create table audit.retention_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  what text not null,
  older_than timestamptz not null,
  removed bigint not null
);
comment on table audit.retention_log is 'What the nightly clean-up of the histories removed; one row per kind, only when something was removed';
alter table audit.retention_log enable row level security;
create policy platform_read on audit.retention_log for select to authenticated using ((select core.is_platform_admin()));
revoke all on audit.retention_log from public, anon, authenticated, service_role;
grant select on audit.retention_log to authenticated;

create function audit.fn_retention() returns bigint language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  five timestamptz := date_trunc('day', now()) - interval '5 years';
  one timestamptz := date_trunc('day', now()) - interval '12 months';
  r record; c bigint; total bigint := 0;
begin
  perform set_config('lock_timeout', '5s', true);
  -- the histories refuse every change; only this job, as the database owner, may take old rows out
  perform set_config('byk.audit_purge', 'on', true);
  -- the change history is stored per month: a month goes when all of it is older than 5 years
  for r in
    select k.oid::regclass part from pg_inherits i join pg_class k on k.oid = i.inhrelid
    where i.inhparent = 'audit.change_log'::regclass and k.relname ~ '^change_log_[0-9]{6}$'
      and to_date(right(k.relname, 6), 'YYYYMM') + interval '1 month' <= five
  loop
    execute format('select count(*) from %s', r.part) into c;
    execute format('drop table %s', r.part);
    insert into audit.retention_log (what, older_than, removed) values (r.part::text, five, c);
    total := total + c;
  end loop;
  for r in
    select * from (values
      ('audit.change_log_default', 'at', five), ('public.audit_log', 'changed_at', five), ('public.act_as_log', 'at', five),
      ('public.user_sessions', 'last_seen', one), ('public.password_change_log', 'at', one), ('public.auth_rate_log', 'since', one),
      ('public.site_assistant_log', 'created_at', one)) v (t, col, before)
  loop
    execute format('delete from %s where %I < $1', r.t::regclass, r.col) using r.before;
    get diagnostics c = row_count;
    if c > 0 then
      insert into audit.retention_log (what, older_than, removed) values (r.t, r.before, c);
      total := total + c;
    end if;
  end loop;
  perform set_config('byk.audit_purge', '', true);
  return total;
end $$;
comment on function audit.fn_retention() is 'Nightly: removes change history older than 5 years and sign-in and assistant logs older than 12 months';
revoke all on function audit.fn_retention() from public, anon, authenticated, service_role;

-- the monthly job only prepares the coming months now; it used to remove history after 24 months
select cron.schedule('audit-partitions', '15 1 1 * *', 'select audit.fn_ensure_partitions(3)');
select cron.schedule('history-retention', '50 2 * * *', 'select audit.fn_retention()');

select public.fn_app_change_note('Security', 'History is kept for a fixed time: who changed what 5 years, sign-ins and website assistant questions 1 year. Older entries are removed every night. Orders, shipments, documents and messages are never removed by this.');
