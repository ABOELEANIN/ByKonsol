-- An outage is noticed within 5 minutes: the sign-in page is asked for every minute, and two failures in a row open a record.
set local lock_timeout = '3s';

create table audit.uptime_outage (
  id bigint generated always as identity primary key,
  started_at timestamptz not null,
  noticed_at timestamptz not null default now(),
  ended_at timestamptz,
  reason text not null,
  check (ended_at >= started_at)
);
create unique index uptime_outage_one_open on audit.uptime_outage ((true)) where ended_at is null;
comment on table audit.uptime_outage is 'One row per outage of the app: first failed answer, when it was certain (second failure in a row), first good answer after it. Filled by audit.fn_uptime_tick()';
alter table audit.uptime_outage enable row level security;
-- nobody gets rights: a new table in audit has none, and a replaced function keeps its own (tests/db/process/18)

alter table audit.uptime_state add column failing_since timestamptz;
comment on column audit.uptime_state.failing_since is 'When the first of the failures in a row was asked; empty: the last answer was good';
comment on table audit.uptime_day is 'Per day: how often the sign-in page was asked for and answered 200. Filled every minute by audit.fn_uptime_tick()';

create or replace function audit.fn_uptime_tick() returns void
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare s audit.uptime_state; r record; good boolean; why text;
begin
  select * into s from audit.uptime_state for update;
  if not found then return; end if;
  if s.request_id is not null then
    select h.status_code, h.timed_out, h.error_msg into r from net._http_response h where h.id = s.request_id;
    if found then -- no answer on record: the asking failed here, which says nothing about the app
      good := coalesce(r.status_code, 0) = 200;
      why := case when not good then coalesce(r.status_code::text, left(r.error_msg, 80), 'no answer') end;
      insert into audit.uptime_day as d (checks, answered, last_failure)
      values (1, good::int, now()::text || ' ' || why)
      on conflict (day) do update set checks = d.checks + 1, answered = d.answered + excluded.answered, last_at = now(),
        last_failure = coalesce(excluded.last_failure, d.last_failure);
      if good then
        update audit.uptime_outage set ended_at = s.asked_at where ended_at is null;
        s.failing_since := null;
      elsif s.failing_since is null then
        s.failing_since := s.asked_at; -- one failure alone can be a hiccup of the network
      else
        insert into audit.uptime_outage (started_at, reason) values (s.failing_since, why) on conflict ((true)) where ended_at is null do nothing;
      end if;
    end if;
  end if;
  update audit.uptime_state set request_id = net.http_get(url := s.url, timeout_milliseconds := 10000), asked_at = now(),
    failing_since = s.failing_since;
end $$;
comment on function audit.fn_uptime_tick() is 'Notes the answer to the last request for the sign-in page, opens or closes an outage, and asks again (every minute)';

select cron.schedule('uptime', '* * * * *', 'select audit.fn_uptime_tick()');
