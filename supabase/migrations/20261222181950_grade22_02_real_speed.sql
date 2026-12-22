-- How fast the app is for the people who use it: page measures (Core Web Vitals) and the time of server calls, taken in
-- the browser of every signed-in person. Only counts per day are kept: no person, organization, id or search text.
set local lock_timeout = '3s';

create table audit.real_speed (
  day date not null default current_date,
  kind text not null check (kind in ('page', 'api')),
  name text not null check (name ~ '^[]A-Za-z0-9/_[ -]{1,80}$'),
  metric text not null check (metric in ('LCP', 'INP', 'CLS', 'FCP', 'TTFB', 'TIME')),
  upto integer not null,
  n bigint not null default 1,
  primary key (day, kind, name, metric, upto)
);
comment on table audit.real_speed is 'Per day, page or server call: how many measurements fell in each time range. Filled by public.fn_real_speed_add()';
comment on column audit.real_speed.upto is 'Upper end of the range in milliseconds (layout shift: times 1,000); 600000 = longer than 10 seconds';
alter table audit.real_speed enable row level security;
revoke all on audit.real_speed from public, anon, authenticated, service_role;

create function public.fn_real_speed_add(p_samples jsonb) returns integer
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare edges constant int[] := array[10, 25, 50, 100, 150, 200, 300, 400, 500, 650, 800, 1000, 1300, 1800, 2500, 3200, 4000, 6000, 10000]; k int;
begin
  -- only people with an active account count
  if public.me_role() is null or jsonb_typeof(p_samples) is distinct from 'array' then return 0; end if;
  insert into audit.real_speed as r (kind, name, metric, upto, n)
  select s.kind, s.name, s.metric, coalesce((select min(e) from unnest(edges) e where e >= s.value), 600000), count(*)
  from (
    select x ->> 'kind' as kind, x ->> 'name' as name, x ->> 'metric' as metric, (x ->> 'value')::numeric as value
    from jsonb_array_elements(p_samples) with ordinality a (x, i)
    where i <= 100 and jsonb_typeof(x -> 'value') = 'number') s
  where s.kind in ('page', 'api') and s.name ~ '^[]A-Za-z0-9/_[ -]{1,80}$' and s.value between 0 and 600000
    and (s.kind = 'api') = (s.metric = 'TIME') and s.metric in ('LCP', 'INP', 'CLS', 'FCP', 'TTFB', 'TIME')
    -- made-up names cannot fill the table: at most 500 names a day
    and (exists (select 1 from audit.real_speed o where o.day = current_date and o.kind = s.kind and o.name = s.name)
      or (select count(distinct (o.kind, o.name)) from audit.real_speed o where o.day = current_date) < 500)
  group by 1, 2, 3, 4
  order by 1, 2, 3, 4
  on conflict (day, kind, name, metric, upto) do update set n = r.n + excluded.n;
  get diagnostics k = row_count;
  return k;
end $$;
comment on function public.fn_real_speed_add(jsonb) is 'Counts speed measurements of a signed-in browser. Keeps no trace of who sent them';
revoke all on function public.fn_real_speed_add(jsonb) from public, anon, service_role;
grant execute on function public.fn_real_speed_add(jsonb) to authenticated;

-- good_ms: the limits of web.dev/vitals for a good page, and 1 second for a server call. within_ms: 3 of 4 were at least this fast
create function public.fn_real_speed(p_days integer default 7)
returns table (kind text, name text, metric text, n bigint, within_ms integer, good_ms integer, good_share integer)
language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  with g (metric, good) as (values ('LCP', 2500), ('INP', 200), ('CLS', 100), ('FCP', 1800), ('TTFB', 800), ('TIME', 1000)),
  s as (
    select r.kind, r.name, r.metric, r.upto, sum(r.n) c from audit.real_speed r
    where r.day > current_date - least(greatest(coalesce(p_days, 7), 1), 90) group by 1, 2, 3, 4),
  w as (
    select s.*, sum(s.c) over (partition by s.kind, s.name, s.metric order by s.upto) run, sum(s.c) over (partition by s.kind, s.name, s.metric) total from s)
  select w.kind, w.name, w.metric, max(w.total)::bigint, (min(w.upto) filter (where w.run >= 0.75 * w.total))::integer, g.good,
    round(100 * coalesce(sum(w.c) filter (where w.upto <= g.good), 0) / max(w.total))::integer
  from w join g on g.metric = w.metric
  where coalesce(public.is_platform_admin(), false)
  group by w.kind, w.name, w.metric, g.good
  order by (min(w.upto) filter (where w.run >= 0.75 * w.total))::numeric / g.good desc, max(w.total) desc, w.name
  limit 300 $$;
comment on function public.fn_real_speed(integer) is 'Page and server speed as people got it in the last days, the slowest against its limit first (Portal Admins only)';
revoke all on function public.fn_real_speed(integer) from public, anon, service_role;
grant execute on function public.fn_real_speed(integer) to authenticated;

select cron.schedule('real-speed-retention', '35 2 * * *', 'delete from audit.real_speed where day < current_date - 90');

select public.fn_app_change_note('Speed', 'The admin page SPEED (/admin/speed) also shows how fast pages and server calls are for the people who use the app, measured in their browsers. No personal data is kept.');
