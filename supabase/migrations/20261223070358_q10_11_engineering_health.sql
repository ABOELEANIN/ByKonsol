-- The numbers behind ENGINEERING HEALTH (/admin/engineering-health), for the Portal Super Admin only. Everything is counted
-- from what the database already keeps; what is not measured gives no row or an empty value, never an estimate.
set local lock_timeout = '3s';

create table audit.uptime_day (
  day date primary key default current_date,
  checks integer not null default 0,
  answered integer not null default 0,
  last_at timestamptz not null default now(),
  last_failure text
);
comment on table audit.uptime_day is 'Per day: how often the sign-in page was asked for and answered 200. Filled every five minutes by audit.fn_uptime_tick()';

create table audit.uptime_state (
  only_row boolean primary key default true check (only_row),
  url text not null check (url like 'https://%'),
  request_id bigint,
  asked_at timestamptz
);
comment on table audit.uptime_state is 'The address that audit.fn_uptime_tick() asks for. No row: nothing is asked (test and local databases)';

create table audit.engineering_health (
  day date not null default current_date,
  key text not null,
  value numeric,
  n bigint,
  primary key (day, key)
);
comment on table audit.engineering_health is 'One value per measure and day, for the previous value and the trend. Filled every night by audit.fn_engineering_health_take()';
comment on column audit.engineering_health.n is 'How many things were counted; 0 or empty: nothing to measure, so no value';

alter table audit.uptime_day enable row level security;
alter table audit.uptime_state enable row level security;
alter table audit.engineering_health enable row level security;
revoke all on audit.uptime_day, audit.uptime_state, audit.engineering_health from public, anon, authenticated, service_role;

create function audit.fn_uptime_tick() returns void
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare s audit.uptime_state; r record; good boolean;
begin
  select * into s from audit.uptime_state for update;
  if not found then return; end if;
  if s.request_id is not null then
    select h.status_code, h.timed_out, h.error_msg into r from net._http_response h where h.id = s.request_id;
    if found then -- no answer on record: the asking failed here, which says nothing about the app
      good := coalesce(r.status_code, 0) = 200;
      insert into audit.uptime_day as d (checks, answered, last_failure)
      values (1, good::int, case when not good then now()::text || ' ' || coalesce(r.status_code::text, left(r.error_msg, 80), 'no answer') end)
      on conflict (day) do update set checks = d.checks + 1, answered = d.answered + excluded.answered, last_at = now(),
        last_failure = coalesce(excluded.last_failure, d.last_failure);
    end if;
  end if;
  update audit.uptime_state set request_id = net.http_get(url := s.url, timeout_milliseconds := 10000), asked_at = now();
end $$;
comment on function audit.fn_uptime_tick() is 'Notes the answer to the last request for the sign-in page and asks again (every five minutes)';

create function audit.fn_engineering_health_measure() returns table (key text, value numeric, n bigint, measured_at timestamptz)
language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  with up as (select sum(checks) c, sum(answered) a, max(last_at) l from audit.uptime_day where day > current_date - 7),
  jobs as (select count(*) c, count(*) filter (where status = 'succeeded') a, max(end_time) l from cron.job_run_details
    where status in ('succeeded', 'failed') and end_time > now() - interval '1 day'),
  speed as (
    select x.metric, x.upto, x.c, sum(x.c) over (partition by x.metric order by x.upto) run, sum(x.c) over (partition by x.metric) total, x.l
    from (select metric, upto, sum(real_speed.n) c, max(max(day)) over () l from audit.real_speed where day > current_date - 7 group by 1, 2) x),
  p75 as (select metric, min(upto) filter (where run >= 0.75 * total) v, max(total) c, max(l) l from speed group by 1),
  calls as (select max(day) over () last, * from audit.query_speed where kind = 'app' and day > current_date - 7),
  slow as (select name, sum(total_ms) / nullif(sum(query_speed.calls), 0) ms from audit.query_speed
    where kind = 'app' and day > current_date - 7 group by 1 having sum(query_speed.calls) > 0),
  http as (select count(*) c, count(*) filter (where coalesce(status_code, 0) not between 200 and 299) bad, max(created) l from net._http_response),
  links as (select count(*) c, count(*) filter (where health is distinct from 'UP') bad from intel.api_providers where enabled),
  mail as (select count(*) c, count(*) filter (where sync_error is not null) bad, max(last_synced_at) l from public.organization_mailboxes where is_active),
  outbox as (select count(*) c, count(*) filter (where status = 'failed') bad from public.agent_email_outbox where updated_at > now() - interval '7 days'),
  wa as (select count(*) c, count(*) filter (where status = 'failed') bad from public.wa_messages where direction = 'out' and created_at > now() - interval '7 days'),
  copies as (select count(*) c, count(*) filter (where ok) a, max(finished_at) filter (where ok) l from ops.deploy_backup
    where finished_at > now() - interval '30 days'),
  releases as (select count(*) filter (where ended_at > now() - interval '7 days') c, max(ended_at) l from ops.deploy_lock
    where lane = 'PROD' and result like '%dpl\_%'),
  -- who changed how much: the organization of the person who made the change
  work as (select u.tenant_id, count(*) c from audit.change_log l join public.users u on u.id = l.actor
    where l.at > now() - interval '7 days' and u.tenant_id is not null group by 1),
  open_tables as (select count(*) c from pg_class c join pg_namespace s on s.oid = c.relnamespace
    where c.relkind in ('r', 'p') and not c.relrowsecurity and s.nspname not in ('pg_catalog', 'information_schema', 'net', 'realtime')
      and has_schema_privilege('authenticated', s.oid, 'usage')
      and (has_table_privilege('authenticated', c.oid, 'select') or has_table_privilege('anon', c.oid, 'select'))),
  admins as (select count(*) c, count(*) filter (where not exists (
      select 1 from auth.mfa_factors f where f.user_id = u.id and f.status::text = 'verified')) bad
    from public.users u where u.portal_role in ('super_admin', 'portal_admin') and u.is_active and u.removed_at is null)
  select 'uptime.pct', round(100.0 * a / nullif(c, 0), 2), c, l from up
  union all select 'jobs.pct', round(100.0 * a / nullif(c, 0), 2), c, l from jobs
  union all select 'web.' || lower(metric), v, c, l::timestamptz from p75 where metric in ('LCP', 'INP', 'CLS')
  union all select 'api.p75', v, c, l::timestamptz from p75 where metric = 'TIME'
  union all select 'api.good', round(100.0 * sum(c) filter (where upto <= 1000) / sum(c), 1), sum(c)::bigint, max(l)::timestamptz
    from speed where metric = 'TIME' having sum(c) > 0
  union all select 'db.avg', round(sum(total_ms) / nullif(sum(calls), 0), 1), sum(calls)::bigint, max(last)::timestamptz from calls where day = last
  union all select 'db.slow', count(*) filter (where ms > 1000), count(*), (select max(day)::timestamptz from audit.query_speed) from slow having count(*) > 0
  union all select 'db.cache', round(100.0 * sum(blks_hit) / nullif(sum(blks_hit + blks_read), 0), 2), sum(blks_hit + blks_read)::bigint, now() from pg_stat_database
  union all select 'infra.db_mb', round(pg_database_size(current_database()) / 1000000.0), 1, now()
  union all select 'infra.connections', round(100.0 * count(*) / current_setting('max_connections')::int, 1), count(*), now() from pg_stat_activity
  union all select 'infra.files_mb', round(coalesce(sum((metadata ->> 'size')::numeric), 0) / 1000000, 1), count(*), now() from storage.objects
  union all select 'sec.open_tables', c, 1, now() from open_tables
  union all select 'sec.admins', case when c > 0 then bad end, c, now() from admins
  union all select 'release.count', c, 1, l from releases
  union all select 'int.links', case when c > 0 then bad end, c, now() from links
  union all select 'int.calls', round(100.0 * bad / nullif(c, 0), 1), c, l from http
  union all select 'int.mailboxes', case when c > 0 then bad end, c, l from mail
  union all select 'tx.errors', (select count(*) from public.app_error_log where at > now() - interval '7 days'), 1, now()
  union all select 'tx.emails', case when c > 0 then bad end, c, now() from outbox
  union all select 'tx.whatsapp', case when c > 0 then bad end, c, now() from wa
  union all select 'backup.age', round(extract(epoch from now() - l) / 3600, 1), c, l from copies
  union all select 'backup.pct', round(100.0 * a / nullif(c, 0), 1), c, l from copies
  union all select 'tenant.active', count(*), 1, now() from work
  union all select 'tenant.changes', sum(c), count(*), now() from work having count(*) > 0
  union all select 'tenant.largest', round(100.0 * max(c) / sum(c), 1), count(*), now() from work having count(*) > 0 $$;
comment on function audit.fn_engineering_health_measure() is 'The measures of ENGINEERING HEALTH as they are now; an empty value means that there was nothing to measure';

create function audit.fn_engineering_health_take() returns integer
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare taken integer;
begin
  insert into audit.engineering_health (key, value, n)
  select m.key, m.value, m.n from audit.fn_engineering_health_measure() m where m.value is not null
  on conflict (day, key) do update set value = excluded.value, n = excluded.n;
  get diagnostics taken = row_count;
  return taken;
end $$;
comment on function audit.fn_engineering_health_take() is 'Keeps the values of today (every night)';

create function public.fn_engineering_health()
returns table (key text, value numeric, n bigint, measured_at timestamptz, previous numeric, previous_on date, trend numeric[])
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
begin
  if coalesce(public.me_role()::text, '') <> 'super_admin' or not coalesce(public.fn_aal2_ok(), false) then return; end if;
  return query
  select m.key, m.value, m.n, m.measured_at, b.value, b.day,
    (select array_agg(t.value order by t.day) from audit.engineering_health t
      where t.key = m.key and t.day > current_date - 30 and t.day < current_date)
  from audit.fn_engineering_health_measure() m
  left join lateral (select h.value, h.day from audit.engineering_health h
    where h.key = m.key and h.day < current_date order by h.day desc limit 1) b on true;
end $$;
comment on function public.fn_engineering_health() is 'ENGINEERING HEALTH: every measure now, the day before and over 30 days (Portal Super Admin only)';

revoke all on function audit.fn_uptime_tick(), audit.fn_engineering_health_measure(), audit.fn_engineering_health_take(),
  public.fn_engineering_health() from public, anon, authenticated, service_role;
grant execute on function public.fn_engineering_health() to authenticated;

select cron.schedule('uptime', '*/5 * * * *', 'select audit.fn_uptime_tick()');
select cron.schedule('engineering-health', '57 23 * * *', 'select audit.fn_engineering_health_take()');
