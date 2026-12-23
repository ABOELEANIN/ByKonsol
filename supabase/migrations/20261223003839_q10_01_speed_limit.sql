-- Speed measurement: the limit of 500 names a day also holds when several people report at the same moment, and inside one report.
-- Before, each report counted the names before it added its own, so reports at the same time could pass the limit together.
create or replace function public.fn_real_speed_add(p_samples jsonb) returns integer
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  edges constant int[] := array[10, 25, 50, 100, 150, 200, 300, 400, 500, 650, 800, 1000, 1300, 1800, 2500, 3200, 4000, 6000, 10000];
  max_names constant int := 500;
  good jsonb; fresh text[]; k int;
begin
  -- only people with an active account count
  if public.me_role() is null or jsonb_typeof(p_samples) is distinct from 'array' then return 0; end if;

  select jsonb_agg(jsonb_build_object('kind', s.kind, 'name', s.name, 'metric', s.metric, 'value', s.value)) into good
  from (
    select x ->> 'kind' as kind, x ->> 'name' as name, x ->> 'metric' as metric, (x ->> 'value')::numeric as value
    from jsonb_array_elements(p_samples) with ordinality a (x, i)
    where i <= 100 and jsonb_typeof(x -> 'value') = 'number') s
  where s.kind in ('page', 'api') and s.name ~ '^[]A-Za-z0-9/_[ -]{1,80}$' and s.value between 0 and 600000
    and (s.kind = 'api') = (s.metric = 'TIME') and s.metric in ('LCP', 'INP', 'CLS', 'FCP', 'TTFB', 'TIME');
  if good is null then return 0; end if;

  -- names that nobody reported today; most reports have none and wait for nobody
  select array_agg(distinct (g ->> 'kind') || ' ' || (g ->> 'name')) into fresh
  from jsonb_array_elements(good) g
  where not exists (select 1 from audit.real_speed o where o.day = current_date and o.kind = g ->> 'kind' and o.name = g ->> 'name');
  if fresh is not null then
    -- one at a time: the count below includes what the report before this one added
    perform pg_advisory_xact_lock(hashtextextended('audit.real_speed new names', 0));
    select array_agg(f.name) into fresh from (
      select u.name from unnest(fresh) u (name) order by u.name
      limit greatest(0, max_names - (select count(distinct (o.kind, o.name)) from audit.real_speed o where o.day = current_date))) f;
  end if;

  insert into audit.real_speed as r (kind, name, metric, upto, n)
  select g ->> 'kind', g ->> 'name', g ->> 'metric',
    coalesce((select min(e) from unnest(edges) e where e >= (g ->> 'value')::numeric), 600000), count(*)
  from jsonb_array_elements(good) g
  where (g ->> 'kind') || ' ' || (g ->> 'name') = any (coalesce(fresh, '{}'))
    or exists (select 1 from audit.real_speed o where o.day = current_date and o.kind = g ->> 'kind' and o.name = g ->> 'name')
  group by 1, 2, 3, 4
  order by 1, 2, 3, 4
  on conflict (day, kind, name, metric, upto) do update set n = r.n + excluded.n;
  get diagnostics k = row_count;
  return k;
end $$;
