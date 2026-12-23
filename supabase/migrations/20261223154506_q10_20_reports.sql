-- Reports: rates in different currencies are never averaged together (one row per provider and currency), and the 200 overdue
-- steps shown are the oldest ones, with the number of all of them beside.
set local lock_timeout = '3s';

CREATE OR REPLACE FUNCTION public.fn_reports(p_from date DEFAULT NULL::date, p_to date DEFAULT NULL::date, p_module text DEFAULT NULL::text, p_test boolean DEFAULT false, p_section text DEFAULT NULL::text, p_q text DEFAULT NULL::text, p_limit integer DEFAULT 1000, p_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
with sh as (
  select s.*, m.code::text as module_code,
         coalesce(s.started_at, s.created_at) as t0
  from shipments s join modules m on m.id = s.module_id
  where (p_test or not coalesce(s.is_test, false))
    and (p_module is null or m.code::text = p_module)
    and (p_from is null or s.created_at >= p_from)
    and (p_to is null or s.created_at < p_to + 1)
    and s.parent_ship is null
),
ss as (
  select ss.*, st.name as step_name, st.sla_hours, st.sender_party, ph.name as phase_name, ph.position as phase_pos, st.position as step_pos,
         coalesce(ss.started_at, ss.created_at) as t0, sh.module_code
  from shipment_steps ss join sh on sh.id = ss.shipment_id
  join steps st on st.id = ss.step_id join phases ph on ph.id = st.phase_id
),
reg as (
  select * from sh
  where p_q is null or p_q = '' or concat_ws(' ', sh.reference, sh.port_of_loading, sh.port_of_discharge, sh.status::text) ilike '%' || p_q || '%'
)
select jsonb_build_object(
  'generated_at', now(),
  'section', p_section,
  'summary', case when p_section is null or p_section = 'overview' then (select jsonb_build_object(
      'total', count(*),
      'open', count(*) filter (where status::text not in ('COMPLETED','CANCELLED')),
      'completed', count(*) filter (where status::text = 'COMPLETED'),
      'cancelled', count(*) filter (where status::text = 'CANCELLED'),
      'avg_days', round(avg(extract(epoch from (completed_at - t0)) / 86400) filter (where completed_at is not null)::numeric, 1),
      'late', count(*) filter (where due_at is not null and coalesce(completed_at, now()) > due_at)) from sh) end,
  'by_module', case when p_section is null or p_section = 'overview' then coalesce((select jsonb_agg(x order by x->>'module') from (
      select jsonb_build_object('module', module_code, 'total', count(*),
        'open', count(*) filter (where status::text not in ('COMPLETED','CANCELLED')),
        'completed', count(*) filter (where status::text = 'COMPLETED'),
        'avg_days', round(avg(extract(epoch from (completed_at - t0)) / 86400) filter (where completed_at is not null)::numeric, 1)) x
      from sh group by module_code) q), '[]'::jsonb) else '[]'::jsonb end,
  'by_month', case when p_section is null or p_section = 'overview' then coalesce((select jsonb_agg(x order by x->>'month') from (
      select jsonb_build_object('month', to_char(date_trunc('month', created_at), 'YYYY-MM'), 'created', count(*),
        'completed', count(*) filter (where status::text = 'COMPLETED')) x
      from sh group by date_trunc('month', created_at)) q), '[]'::jsonb) else '[]'::jsonb end,
  'steps', case when p_section is null or p_section = 'steps' then coalesce((select jsonb_agg(x order by (x->>'phase_pos')::int, (x->>'step_pos')::int) from (
      select jsonb_build_object('module', module_code, 'phase', phase_name, 'phase_pos', phase_pos, 'step_pos', step_pos, 'step', step_name, 'party', sender_party, 'sla_hours', sla_hours,
        'done', count(*) filter (where status::text = 'COMPLETED'),
        'open', count(*) filter (where status::text in ('PENDING','IN_PROGRESS','BLOCKED')),
        'skipped', count(*) filter (where status::text = 'SKIPPED'),
        'avg_hours', round(avg(extract(epoch from (completed_at - t0)) / 3600) filter (where status::text = 'COMPLETED' and completed_at is not null)::numeric, 1),
        'late', count(*) filter (where due_at is not null and status::text <> 'SKIPPED' and coalesce(completed_at, now()) > due_at),
        'overdue_now', count(*) filter (where due_at is not null and status::text in ('PENDING','IN_PROGRESS','BLOCKED') and now() > due_at)) x
      from ss group by module_code, phase_name, phase_pos, step_pos, step_name, sender_party, sla_hours) q), '[]'::jsonb) else '[]'::jsonb end,
  'overdue', case when p_section is null or p_section = 'overdue' then coalesce((select jsonb_agg(x order by x->>'due_at') from (
      select jsonb_build_object('shipment_id', ss.shipment_id, 'reference', sh.reference, 'module', ss.module_code, 'step', ss.step_name, 'party', ss.sender_party,
        'due_at', ss.due_at, 'hours_late', round(extract(epoch from (now() - ss.due_at)) / 3600)) x
      from ss join sh on sh.id = ss.shipment_id
      where ss.status::text in ('PENDING','IN_PROGRESS','BLOCKED') and ss.due_at is not null and now() > ss.due_at
      order by ss.due_at limit 200) q), '[]'::jsonb) else '[]'::jsonb end,
  'overdue_total', case when p_section is null or p_section = 'overdue' then (select count(*) from ss
      where ss.status::text in ('PENDING','IN_PROGRESS','BLOCKED') and ss.due_at is not null and now() > ss.due_at) end,
  'forwarders', case when p_section is null or p_section = 'forwarders' then coalesce((select jsonb_agg(x order by (x->>'quotes')::int desc, x->>'lsp', x->>'currency') from (
      select jsonb_build_object('lsp', coalesce(l.legal_name_en, q.carrier, 'Unknown'), 'quotes', count(*),
        'selected', count(*) filter (where q.status = 'SELECTED'),
        'shipments', count(distinct q.shipment_id),
        'currency', q.currency,
        'avg_rate', round(avg(q.total_rate)::numeric, 2), 'min_rate', min(q.total_rate),
        'avg_transit', round(avg(q.transit_days)::numeric, 1)) x
      from quotations q join sh on sh.id = q.shipment_id left join core.organizations l on l.company_id = q.lsp_id
      group by coalesce(l.legal_name_en, q.carrier, 'Unknown'), q.currency) q), '[]'::jsonb) else '[]'::jsonb end,
  'tools', case when p_section is null or p_section = 'tools' then coalesce((select jsonb_agg(x order by (x->>'runs')::int desc) from (
      select jsonb_build_object('tool', t.name, 'code', t.code, 'runs', count(r.id),
        'pass', count(*) filter (where r.verdict = 'PASS'), 'fail', count(*) filter (where r.verdict = 'FAIL'),
        'review', count(*) filter (where r.verdict = 'REVIEW')) x
      from tool_runs r join sh on sh.id = r.shipment_id join system_tools t on t.id = r.tool_id
      group by t.name, t.code) q), '[]'::jsonb) else '[]'::jsonb end,
  'shipments_total', case when p_section is null or p_section = 'shipments' then (select count(*) from reg) end,
  'shipments', case when p_section is null or p_section = 'shipments' then coalesce((select jsonb_agg(x order by x->>'created_at' desc) from (
      select jsonb_build_object('id', pg.id, 'reference', pg.reference, 'module', pg.module_code, 'status', pg.status, 'is_test', pg.is_test,
        'created_at', pg.created_at, 'completed_at', pg.completed_at, 'due_at', pg.due_at,
        'days', round((extract(epoch from (coalesce(pg.completed_at, now()) - pg.t0)) / 86400)::numeric, 1),
        'pol', pg.port_of_loading, 'pod', pg.port_of_discharge, 'incoterm', pg.incoterm,
        'steps_done', coalesce(k.done, 0), 'steps_total', coalesce(k.total, 0)) x
      from (select * from reg order by created_at desc limit greatest(1, least(coalesce(p_limit, 1000), 1000)) offset greatest(0, coalesce(p_offset, 0))) pg
      left join lateral (select count(*) filter (where x.status::text = 'COMPLETED') done, count(*) filter (where x.status::text <> 'SKIPPED') total
                   from shipment_steps x where x.shipment_id = pg.id) k on true) q), '[]'::jsonb) else '[]'::jsonb end
)
$function$;
