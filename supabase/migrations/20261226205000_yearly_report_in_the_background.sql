-- Release 42 (programme V7.2, V72-07). The yearly report of a large factory is made in the background, step by step: started, read, compared with the records once more, written in one piece.
-- A step that breaks off is done again, a job that keeps failing says so, and one page shows the background work of an organization that waits, failed or stands still.

create function pg_temp.splice(f regprocedure, was text, becomes text) returns void language plpgsql as $$
declare d text := replace(pg_get_functiondef(f), chr(13), '');
begin
  if (length(d) - length(replace(d, was, ''))) <> length(was) then raise exception '% is not as expected: %', f, was; end if;
  execute replace(d, was, becomes);
end $$;

-- 1. The job, and the rows it has read --------------------------------------------------------------------------------------------------------------------------
create table cst.year_job (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  year_id uuid not null references cst.fiscal_year (id),
  note text check (length(note) <= 2000),
  status text not null default 'WAITING' check (status in ('WAITING', 'RUNNING', 'DONE', 'FAILED', 'STOPPED')),
  step text not null default 'READ' check (step in ('READ', 'WRITE')),
  orders integer not null default 0 check (orders >= 0),
  lines integer check (lines >= 0),
  print text,
  restarts integer not null default 0 check (restarts >= 0),
  tries integer not null default 0 check (tries >= 0),
  error text check (length(error) <= 1000),
  report_id uuid references cst.yearly_report (id),
  asked_by uuid not null,
  asked_at timestamptz not null default now(),
  started_at timestamptz,
  beat_at timestamptz not null default now(),
  next_try_at timestamptz not null default now(),
  ended_at timestamptz,
  check ((status in ('DONE', 'FAILED', 'STOPPED')) = (ended_at is not null)),
  check ((status = 'DONE') = (report_id is not null))
);
comment on table cst.year_job is '[Yearly reports in the background|Customs|asked_at|asked_at,status,step,orders,lines,tries,restarts,error,ended_at] A yearly report that is made in the background: how far it is, how often it was tried, why it failed, and the report it became.';
create unique index ux_year_job_open on cst.year_job (year_id) where status in ('WAITING', 'RUNNING');
create index ix_year_job_tenant on cst.year_job (tenant_id, asked_at desc);
create index ix_year_job_report on cst.year_job (report_id);

create table cst.year_job_row as select null::uuid as job_id, null::integer as nr, r.* from cst.fn_year_rows(null, null, null) r with no data;
alter table cst.year_job_row alter column job_id set not null, alter column nr set not null, add primary key (job_id, nr);
comment on table cst.year_job_row is '[Rows read for a yearly report|Customs|material|product,material,lot_no,regime,produced,actual,excess] Working copy: the rows a background job has read for a yearly report. They are removed when the report is written or the job ends.';

do $do$
declare x text;
begin
  foreach x in array array['cst.year_job', 'cst.year_job_row'] loop
    execute format('alter table %s enable row level security', x);
    execute format('revoke all on %s from public, anon, authenticated', x);
  end loop;
  grant select on cst.year_job to authenticated;
  create policy tenant_read on cst.year_job for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), '{}'::uuid[])));
  create policy "managers: read" on cst.year_job as restrictive for select to authenticated using ((select public.fn_is_manager()));
  create policy "modules of the person" on cst.year_job as restrictive for select to authenticated using (not (select public.fn_my_module_off('CST')));
  create policy "nobody reads it here" on cst.year_job_row for select to authenticated using (false);
  perform audit.fn_attach('cst.year_job'::regclass, '{}');
end $do$;

-- 2. One way to write a report, for both: at once, and in the background -------------------------------------------------------------------------------------------
do $do$
declare d text := replace(pg_get_functiondef('public.fn_fyr_report_make(uuid, text)'::regprocedure), chr(13), ''); w text[]; i integer;
begin
  w := array[
    'public.fn_fyr_report_make(p_year uuid, p_note text DEFAULT NULL::text)', 'cst.fn_year_write(p_tenant uuid, p_year uuid, p_note text, p_job uuid)',
    ' SECURITY DEFINER', '',
    E'  perform public.fn_need_module(''ICA'');\n  v_t := cst.fn_work_tenant(''YEAR'', ''PREPARE'');\n', E'  v_t := p_tenant;\n',
    '  for z in select * from cst.fn_year_rows(v_t, y.starts_on, y.ends_on) loop',
    E'  if p_job is null then insert into cst.year_job_row select v_read, row_number() over (), r.* from cst.fn_year_rows(v_t, y.starts_on, y.ends_on) r; end if;\n  for z in select * from cst.year_job_row w where w.job_id = v_read order by w.nr loop',
    'v_line bigint;', 'v_line bigint; v_read uuid := coalesce(p_job, gen_random_uuid());',
    E'  end loop;\n  if not exists', E'  end loop;\n  delete from cst.year_job_row w where w.job_id = v_read;\n  if not exists'];
  for i in 1..cardinality(w) / 2 loop
    if (length(d) - length(replace(d, w[2 * i - 1], ''))) <> length(w[2 * i - 1]) then raise exception 'The yearly report is not as expected: %', w[2 * i - 1]; end if;
    d := replace(d, w[2 * i - 1], w[2 * i]);
  end loop;
  execute d;
end $do$;

create or replace function public.fn_fyr_report_make(p_year uuid, p_note text default null) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_t uuid;
begin
  perform public.fn_need_module('ICA');
  v_t := cst.fn_work_tenant('YEAR', 'PREPARE');
  if exists (select 1 from cst.year_job j where j.year_id = p_year and j.tenant_id = v_t and j.status in ('WAITING', 'RUNNING')) then raise exception 'This report is being made in the background already'; end if;
  return cst.fn_year_write(v_t, p_year, p_note, null);
end $$;

-- 3. Asked for: a small year is there at once, a large one is made in the background ----------------------------------------------------------------------------------
create function cst.fn_year_size(p_tenant uuid, p_from date, p_to date) returns integer language sql stable set search_path = '' as $$
  select count(*)::integer from cst.fn_made(p_tenant) m where m.started_on <= p_to and (m.finished_on is null or m.finished_on >= p_from)
$$;

create function public.fn_fyr_report_ask(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_t uuid; y cst.fiscal_year; v_n integer; v_id uuid; v_note text := left(nullif(trim(p ->> 'note'), ''), 2000);
begin
  perform public.fn_need_module('ICA');
  v_t := cst.fn_work_tenant('YEAR', 'PREPARE');
  select * into y from cst.fiscal_year where id = (p ->> 'year')::uuid and tenant_id = v_t;
  if y.id is null then raise exception 'Fiscal year not found'; end if;
  v_n := cst.fn_year_size(v_t, y.starts_on, y.ends_on);
  if v_n <= 500 and not coalesce((p ->> 'background')::boolean, false) then return jsonb_build_object('report', public.fn_fyr_report_make(y.id, v_note)); end if;
  if y.status = 'CLOSED' then raise exception 'This fiscal year is closed. Reopen it first, with a reason.'; end if;
  if y.ends_on >= current_date then raise exception 'The year has not ended yet. Look at the days so far instead.'; end if;
  if v_n = 0 then raise exception 'Nothing was made in this year: write down the production first'; end if;
  if v_note is null and exists (select 1 from cst.yearly_report r where r.year_id = y.id and r.status = 'CURRENT') then raise exception 'There is a report of this year already. Enter why a new version is needed.'; end if;
  if exists (select 1 from cst.year_job j where j.year_id = y.id and j.status in ('WAITING', 'RUNNING')) then raise exception 'This report is being made in the background already'; end if;
  insert into cst.year_job (tenant_id, year_id, note, orders, asked_by) values (v_t, y.id, v_note, v_n, auth.uid()) returning id into v_id;
  return jsonb_build_object('job', v_id, 'orders', v_n);
end $$;

-- 4. The worker: one step of one job each time it is called -----------------------------------------------------------------------------------------------------------
create function cst.fn_year_work() returns text language plpgsql security definer set search_path = '' as $$
declare j cst.year_job; y cst.fiscal_year; v_print text; v_n integer; v_report uuid; v_state text; v_said text; v_over boolean;
begin
  select * into j from cst.year_job x where x.status in ('WAITING', 'RUNNING') and x.next_try_at <= now() order by x.beat_at, x.asked_at limit 1 for update skip locked;
  if j.id is null then return null; end if;
  -- the start is stored before the work, so that everybody sees that it is being worked on
  if j.status = 'WAITING' then
    update cst.year_job x set status = 'RUNNING', started_at = coalesce(x.started_at, now()), beat_at = now() where x.id = j.id;
    return 'RUNNING';
  end if;
  select * into y from cst.fiscal_year f where f.id = j.year_id;
  begin
    -- the report, its exposures and the history name the person who asked for it
    perform set_config('request.jwt.claims', jsonb_build_object('sub', j.asked_by, 'role', 'authenticated')::text, true);
    if not exists (select 1 from public.users u where u.id = j.asked_by and u.is_active and u.removed_at is null) then raise exception 'The person who asked for this report does not work here any more. Ask for it again.'; end if;
    if j.step = 'READ' then
      v_print := cst.fn_year_print(j.tenant_id, y.starts_on, y.ends_on);
      delete from cst.year_job_row w where w.job_id = j.id;
      insert into cst.year_job_row select j.id, row_number() over (), r.* from cst.fn_year_rows(j.tenant_id, y.starts_on, y.ends_on) r;
      get diagnostics v_n = row_count;
      update cst.year_job x set step = 'WRITE', print = v_print, lines = v_n, tries = 0, error = null, beat_at = now() where x.id = j.id;
      v_state := 'READ';
    else
      perform pg_advisory_xact_lock(hashtextextended('cst.claims ' || j.tenant_id, 0));
      if cst.fn_year_print(j.tenant_id, y.starts_on, y.ends_on) is distinct from j.print then
        if j.restarts >= 5 then raise exception 'The records of this year keep changing while the report is made. Ask for it again when the changes are done.'; end if;
        update cst.year_job x set step = 'READ', lines = null, print = null, restarts = x.restarts + 1, tries = 0, beat_at = now() where x.id = j.id;
        v_state := 'CHANGED';
      else
        v_report := cst.fn_year_write(j.tenant_id, j.year_id, j.note, j.id);
        update cst.year_job x set status = 'DONE', report_id = v_report, error = null, beat_at = now(), ended_at = now() where x.id = j.id;
        perform cst.fn_tell(j.tenant_id, array[j.asked_by], 'The yearly report is ready', y.code, '/customs/yearly');
        v_state := 'DONE';
      end if;
    end if;
  exception when query_canceled or others then
    v_said := left(sqlerrm, 1000);
    -- a refusal of the app stays a refusal; anything else is tried three times
    v_over := sqlstate = 'P0001' or j.tries >= 2;
    update cst.year_job x set tries = x.tries + 1, error = v_said, beat_at = now(), status = case when v_over then 'FAILED' else 'RUNNING' end, ended_at = case when v_over then now() end,
      next_try_at = now() + case when j.tries = 0 then interval '1 minute' else interval '5 minutes' end where x.id = j.id;
    if v_over then
      delete from cst.year_job_row w where w.job_id = j.id;
      perform cst.fn_tell(j.tenant_id, array[j.asked_by], 'A yearly report could not be made', y.code || ' · ' || v_said, '/customs/jobs');
    end if;
    v_state := case when v_over then 'FAILED' else 'AGAIN' end;
  end;
  perform set_config('request.jwt.claims', '{}', true);
  return v_state;
end $$;

create function public.fn_job_step(p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v_t uuid; j cst.year_job; v_do text := p ->> 'action';
begin
  perform public.fn_need_module('ICA');
  v_t := cst.fn_work_tenant('YEAR', 'PREPARE');
  begin select * into j from cst.year_job x where x.id = (p ->> 'id')::uuid and x.tenant_id = v_t for update nowait;
  exception when lock_not_available then raise exception 'This is being worked on right now. Try again in a moment.'; end;
  if j.id is null then raise exception 'Background work not found'; end if;
  if v_do = 'STOP' and j.status in ('WAITING', 'RUNNING') then
    update cst.year_job x set status = 'STOPPED', ended_at = now(), beat_at = now(), error = null where x.id = j.id;
    delete from cst.year_job_row w where w.job_id = j.id;
  elsif v_do = 'AGAIN' and j.status in ('FAILED', 'STOPPED') then
    if exists (select 1 from cst.year_job x where x.year_id = j.year_id and x.status in ('WAITING', 'RUNNING')) then raise exception 'This report is being made in the background already'; end if;
    if exists (select 1 from cst.fiscal_year y where y.id = j.year_id and y.status = 'CLOSED') then raise exception 'This fiscal year is closed. Reopen it first, with a reason.'; end if;
    update cst.year_job x set status = 'WAITING', step = 'READ', lines = null, print = null, tries = 0, restarts = 0, error = null, asked_by = auth.uid(), asked_at = now(), started_at = null, beat_at = now(), next_try_at = now(), ended_at = null where x.id = j.id;
  else raise exception 'This does not fit the state of this work'; end if;
end $$;

-- 5. What waits, failed or stands still ---------------------------------------------------------------------------------------------------------------------------------
create function public.fn_jobs_home() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_t uuid := cst.fn_work_tenant('YEAR|COST|ORDERS|SETTLEMENTS', 'SEE');
begin
  return jsonb_build_object('may', jsonb_build_object('year', ops.fn_may('YEAR', 'PREPARE') and public.fn_module_on(v_t, 'ICA')),
    'reports', case when not ops.fn_may('YEAR', 'SEE') then '[]' else coalesce((select jsonb_agg(jsonb_build_object('id', j.id, 'year', y.code, 'status', j.status, 'step', j.step, 'orders', j.orders, 'lines', j.lines, 'tries', j.tries, 'restarts', j.restarts, 'error', j.error, 'by', u.full_name,
        'asked_at', j.asked_at, 'started_at', j.started_at, 'beat_at', j.beat_at, 'ended_at', j.ended_at, 'next_try_at', case when j.status = 'RUNNING' and j.tries > 0 then j.next_try_at end, 'stale', j.status in ('WAITING', 'RUNNING') and greatest(j.beat_at, j.next_try_at) < now() - interval '10 minutes') order by j.asked_at desc)
      from (select * from cst.year_job x where x.tenant_id = v_t order by x.asked_at desc limit 100) j join cst.fiscal_year y on y.id = j.year_id left join public.users u on u.id = j.asked_by), '[]') end,
    'costs', case when not ops.fn_may('COST', 'SEE') or not public.fn_module_on(v_t, 'LCM') then '[]' else coalesce((select jsonb_agg(jsonb_build_object('id', j.settlement_id, 'settlement_no', s.settlement_no, 'status', j.status, 'tries', j.tries, 'error', j.error, 'created_at', j.created_at, 'updated_at', j.updated_at,
        'stale', j.updated_at < now() - interval '26 hours') order by j.updated_at) from cst.cost_job j join cst.settlement s on s.id = j.settlement_id where j.tenant_id = v_t and j.status <> 'DONE'), '[]') end,
    'notices', case when not ops.fn_may('COST', 'SEE') or not public.fn_module_on(v_t, 'LCM') then '[]' else coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'adjustment_no', a.adjustment_no, 'kind', n.kind, 'tries', n.nr, 'error', n.error, 'sent_at', n.sent_at) order by n.sent_at desc)
        from (select distinct on (q.adjustment_id) q.* from cst.finance_notice q where q.tenant_id = v_t order by q.adjustment_id, q.nr desc) n join cst.cost_adjustment a on a.id = n.adjustment_id where n.error is not null and a.status in ('APPROVED', 'NOTIFIED')), '[]') end,
    'messages', case when not ops.fn_may('ORDERS', 'SEE') then '[]' else coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'source', s.name, 'message_id', m.message_id, 'kind', m.kind, 'order_no', m.order_no, 'revision', m.revision, 'reason', m.reason, 'error', m.said, 'tries', m.tries, 'received_at', m.received_at) order by m.received_at desc)
        from (select * from ops.order_message x where x.tenant_id = v_t and x.result = 'REFUSED'
          -- a later message about the same order that was taken settles it
          and not exists (select 1 from ops.order_message z where z.source_id = x.source_id and z.result <> 'REFUSED' and z.order_no = x.order_no and z.kind is not distinct from x.kind and z.received_at > x.received_at) order by x.received_at desc limit 200) m join ops.order_source s on s.id = m.source_id), '[]') end);
end $$;

revoke all on function cst.fn_year_write(uuid, uuid, text, uuid), cst.fn_year_size(uuid, date, date), cst.fn_year_work() from public, anon, authenticated;
revoke all on function public.fn_fyr_report_ask(jsonb), public.fn_job_step(jsonb), public.fn_jobs_home() from public, anon;
grant execute on function public.fn_fyr_report_ask(jsonb), public.fn_job_step(jsonb), public.fn_jobs_home() to authenticated;

select cron.schedule('yearly-reports', '15 seconds', 'select cst.fn_year_work()');
select public.fn_app_change_note('Yearly reconciliation', 'The yearly report of a factory with more than 500 production orders is made in the background: it goes on by itself after a fault, begins again when a record of the year changes, and is written in one piece. The page BACKGROUND WORK (/customs/jobs) shows people with the right what waits, failed or stands still: yearly reports, landed cost after a settlement, messages to Finance and refused order messages.');
