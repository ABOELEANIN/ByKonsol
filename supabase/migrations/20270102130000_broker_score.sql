set local lock_timeout = '3s';
-- The score of a customs broker (docs/adr/0114): half for the clearance time, a quarter for corrected declarations, a quarter for penalties. Owner, 1 January 2027.

-- in_time = released within three days of lodging, in percent of the declarations of the broker. broker null = all brokers together
create function cst.fn_broker_scores(p_tenant uuid, p_from date, p_to date) returns table (broker text, n bigint, in_time numeric, uncorrected numeric, unpunished numeric, score numeric) language sql stable set search_path to '' as $$
  with d as (select x.broker_org_uid as broker, (x.status = 'RELEASED' and x.released_at <= x.lodged_at + interval '3 days')::int as quick,
        (not exists (select 1 from cst.declaration_correction c where c.declaration_id = x.id and c.accepted))::int as right_first, (not exists (select 1 from cst.finding f where f.declaration_id = x.id and f.kind = 'VIOLATION' and f.removed_at is null))::int as clean
      from cst.declaration x where x.tenant_id = p_tenant and x.broker_org_uid is not null and x.status not in ('DRAFT', 'CANCELLED') and x.lodged_at is not null
        and case when x.status = 'RELEASED' then x.released_at::date between p_from and p_to
          -- one that waits longer than three days is late already
          else x.lodged_at < now() - interval '3 days' and x.lodged_at::date <= p_to end),
    s as (select d.broker, count(*) as n, 100 * avg(d.quick) as quick, 100 * avg(d.right_first) as right_first, 100 * avg(d.clean) as clean from d group by grouping sets ((d.broker), ()) having count(*) > 0)
  select s.broker, s.n, round(s.quick, 1), round(s.right_first, 1), round(s.clean, 1), round(0.5 * s.quick + 0.25 * s.right_first + 0.25 * s.clean, 1) from s $$;
comment on function cst.fn_broker_scores(uuid, date, date) is 'The score of each customs broker in percent: half for a release within three days of lodging, a quarter for declarations without a correction, a quarter for declarations without a penalty.';
revoke all on function cst.fn_broker_scores(uuid, date, date) from public, anon, authenticated;

create function pg_temp.patch(f regprocedure, was text, becomes text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(f);
begin
  if (length(d) - length(replace(d, was, ''))) <> length(was) then raise exception '% is not as expected: %', f, was; end if;
  execute replace(d, was, becomes);
end $$;
select pg_temp.patch('cst.fn_key_figures(uuid, date, date)', 'union all select ''VARIANCE'',', 'union all select ''BROKER'', b.score, null, b.n, 0 from cst.fn_broker_scores(p_tenant, p_from, p_to) b where b.broker is null
  union all select ''VARIANCE'',');
select pg_temp.patch('cst.fn_report_sums(uuid, text, date, date)', 'max(public.fn_today() - q.lodged_at::date) filter (where q.status <> ''RELEASED''))', 'max(public.fn_today() - q.lodged_at::date) filter (where q.status <> ''RELEASED''))
        || case p_code when ''BROKER_AGE'' then coalesce((select jsonb_build_array(b.in_time, b.uncorrected, b.unpunished, b.score) from cst.fn_broker_scores(p_tenant, p_from, p_to) b where b.broker = q.by_broker), ''[null, null, null, null]'') else ''[]'' end');
select pg_temp.patch('cst.fn_report_sums(uuid, text, date, date)', 'where o.org_uid = d.broker_org_uid) end as who', 'where o.org_uid = d.broker_org_uid) end as who, case p_code when ''BROKER_AGE'' then d.broker_org_uid end as by_broker');
select pg_temp.patch('cst.fn_report_sums(uuid, text, date, date)', 'group by q.who order by count(*) desc, q.who', 'group by q.who, q.by_broker order by count(*) desc, q.who, q.by_broker');

select public.fn_app_change_note('Customs', 'Customs brokers have a score in percent. Half of it is the clearance time (released within three days of lodging), a quarter is declarations without a correction and a quarter is declarations without a penalty. The KEY FIGURES of the CONTROL TOWER show it for all brokers together, and the report Performance of customs brokers in CUSTOMS REPORTS shows it for each broker. A penalty counts when it is entered in COMPLIANCE & DISPUTES with its declaration.');
