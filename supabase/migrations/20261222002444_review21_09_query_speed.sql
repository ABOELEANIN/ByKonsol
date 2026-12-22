-- The slowest questions to the database, per day, for the admins (/admin/speed). Taken every night from pg_stat_statements,
-- which only knows totals since its last reset: each night the difference with the night before is kept.
-- Only names of functions, tables and jobs are kept, never a value that somebody typed.
set local lock_timeout = '3s';

create table audit.query_speed (
  day date not null,
  kind text not null check (kind in ('app', 'job')),
  name text not null,
  calls bigint not null,
  total_ms numeric not null,
  max_ms numeric not null,
  sum_calls bigint not null,
  sum_ms numeric not null,
  primary key (day, kind, name)
);
comment on table audit.query_speed is 'Per day and database function or table: how often it was asked and how long it took. Filled by audit.fn_query_speed_take()';
comment on column audit.query_speed.max_ms is 'Slowest single call since the statistics were last reset';
comment on column audit.query_speed.sum_calls is 'Total since the last reset, to calculate the next day';
alter table audit.query_speed enable row level security;
revoke all on audit.query_speed from public, anon, authenticated, service_role;

create function audit.fn_query_speed_take() returns integer language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare n integer;
begin
  insert into audit.query_speed (day, kind, name, calls, total_ms, max_ms, sum_calls, sum_ms)
  with named as (
    select case when r.rolname = 'postgres' then 'job' else 'app' end as kind,
      case when r.rolname = 'postgres' then substring(s.query from '^\s*select\s+((?:public|audit)\.fn_[a-z0-9_]+)')
        else replace(substring(s.query from '"(?:public|core)"\."[a-z0-9_]+"'), '"', '') end as name,
      s.calls, s.total_exec_time, s.max_exec_time
    from extensions.pg_stat_statements s join pg_roles r on r.oid = s.userid
    where s.toplevel and (r.rolname in ('authenticated', 'anon', 'service_role') and s.query like 'WITH pgrst_%'
      or r.rolname = 'postgres' and exists (select 1 from cron.job j where j.active and starts_with(ltrim(j.command),
        substring(s.query from '^\s*(select\s+(?:public|audit)\.fn_[a-z0-9_]+)'))))
  ), now_total as (
    select named.kind, named.name, sum(named.calls)::bigint c, sum(named.total_exec_time)::numeric ms, max(named.max_exec_time)::numeric mx
    from named where named.name is not null group by 1, 2
  )
  select current_date, t.kind, t.name,
    case when p.sum_calls <= t.c then t.c - p.sum_calls else t.c end,
    round(case when p.sum_calls <= t.c then greatest(t.ms - p.sum_ms, 0) else t.ms end, 1),
    round(t.mx, 1), t.c, round(t.ms, 1)
  from now_total t left join lateral (
    select q.sum_calls, q.sum_ms from audit.query_speed q
    where q.kind = t.kind and q.name = t.name and q.day < current_date order by q.day desc limit 1) p on true
  on conflict (day, kind, name) do update set calls = excluded.calls, total_ms = excluded.total_ms, max_ms = excluded.max_ms,
    sum_calls = excluded.sum_calls, sum_ms = excluded.sum_ms;
  get diagnostics n = row_count;
  return n;
end $$;
comment on function audit.fn_query_speed_take() is 'Nightly: keeps how long each database function and table took since the night before';
revoke all on function audit.fn_query_speed_take() from public, anon, authenticated, service_role;

-- limit_ms: what a person should not wait longer than on average, 1 second on a screen and 5 seconds for a job in the background
create function public.fn_query_speed(p_days integer default 7)
returns table (day date, kind text, name text, calls bigint, avg_ms numeric, max_ms numeric, total_ms numeric, before_ms numeric, limit_ms integer)
language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  with last as (select max(q.day) d from audit.query_speed q),
  span as (select least(greatest(coalesce(p_days, 7), 1), 90) n),
  sums as (
    select q.kind, q.name, max(q.max_ms) mx,
      sum(q.calls) filter (where q.day > last.d - span.n) c, sum(q.total_ms) filter (where q.day > last.d - span.n) ms,
      sum(q.calls) filter (where q.day <= last.d - span.n) c0, sum(q.total_ms) filter (where q.day <= last.d - span.n) ms0
    from audit.query_speed q, last, span where q.day > last.d - 2 * span.n group by 1, 2
  )
  select last.d, s.kind, s.name, s.c::bigint, round(s.ms / s.c), round(s.mx), round(s.ms), round(s.ms0 / nullif(s.c0, 0)),
    case s.kind when 'app' then 1000 else 5000 end
  from sums s, last
  where coalesce(public.is_platform_admin(), false) and s.c > 0
  order by s.ms desc limit 100 $$;
comment on function public.fn_query_speed(integer) is 'The database calls that took most time in the last days, with the days before (Portal Admins only)';
revoke all on function public.fn_query_speed(integer) from public, anon, service_role;
grant execute on function public.fn_query_speed(integer) to authenticated;

-- The heaviest job looked through the whole learning queue every five minutes to find that nothing was waiting
create index if not exists aim_learn_queue_waiting on public.aim_learn_queue (id) where not processed;
create index if not exists aim_learn_queue_done on public.aim_learn_queue (processed_at) where processed;

select cron.schedule('query-speed', '55 23 * * *', 'select audit.fn_query_speed_take()');

select public.fn_app_change_note('Speed', 'New admin page SPEED (/admin/speed): the database calls that take most time, taken every night, with a limit of 1 second on average for a screen.');
