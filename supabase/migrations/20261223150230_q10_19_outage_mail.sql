-- The owner gets an e-mail when an outage starts and when it is over, from the own mailbox to itself.
-- Sent by the function outage-mail at Supabase, because the app itself does not answer then. No address in
-- audit.uptime_state.mail_url: no e-mail (test and local databases).
set local lock_timeout = '3s';

alter table audit.uptime_state add column mail_url text check (mail_url like 'https://%');
comment on column audit.uptime_state.mail_url is 'The address of the function outage-mail; empty: nobody gets an e-mail';

create table audit.outage_mail (
  key uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('start', 'end', 'test')),
  outage_id bigint references audit.uptime_outage (id),
  made_at timestamptz not null default now(),
  tries integer not null default 0,
  posted_at timestamptz,
  taken_at timestamptz,
  sent_at timestamptz,
  error text,
  check ((kind = 'test') = (outage_id is null)),
  unique (kind, outage_id)
);
comment on table audit.outage_mail is 'E-mails about outages: one at the start, one at the end. The key lets the function outage-mail fetch the message once';
alter table audit.outage_mail enable row level security;

create function audit.fn_outage_mail_post() returns integer
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare address text := (select mail_url from audit.uptime_state); m audit.outage_mail; n integer := 0;
begin
  if address is null then return 0; end if;
  for m in update audit.outage_mail set tries = tries + 1, posted_at = now(), taken_at = null
    where sent_at is null and tries < 3 and made_at > now() - interval '1 day'
      and (posted_at is null or posted_at < now() - interval '2 minutes')
    returning * loop
    perform net.http_post(url := address, body := jsonb_build_object('key', m.key), timeout_milliseconds := 30000);
    n := n + 1;
  end loop;
  return n;
end $$;
comment on function audit.fn_outage_mail_post() is 'Asks the function outage-mail to send what is not sent yet: three tries, two minutes apart';

create function public.fn_outage_mail_take(p_key uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare m audit.outage_mail; o audit.uptime_outage; c jsonb; address text := (select url from audit.uptime_state);
begin
  update audit.outage_mail set taken_at = now()
    where key = p_key and taken_at is null and sent_at is null and posted_at > now() - interval '5 minutes' returning * into m;
  if not found then return null; end if;
  select * into o from audit.uptime_outage where id = m.outage_id;
  select public.fn_email_smtp_creds(b.kind, b.mailbox_id) into c from public.fn_assistant_alert_mailbox() b;
  if c is null or c ->> 'password' is null then
    update audit.outage_mail set error = 'no mailbox with a password' where key = p_key;
    return null;
  end if;
  return jsonb_build_object('address', c ->> 'email', 'host', c ->> 'smtp_host', 'username', c ->> 'username', 'password', c ->> 'password')
    || case m.kind
      when 'start' then jsonb_build_object(
        'subject', format('ByKonsol does not answer since %s', to_char(o.started_at at time zone 'Africa/Cairo', 'HH24:MI')),
        'text', format(E'The sign-in page of ByKonsol failed two times in a row.\n\nPage: %s\nSince: %s (Cairo time)\nAnswer: %s\n\nYou get one more e-mail when it answers again.',
          address, to_char(o.started_at at time zone 'Africa/Cairo', 'DD Mon YYYY, HH24:MI'), o.reason))
      when 'end' then jsonb_build_object(
        'subject', 'ByKonsol answers again',
        'text', format(E'The sign-in page of ByKonsol answers again.\n\nPage: %s\nFrom: %s\nTo: %s (Cairo time)\nMinutes: %s',
          address, to_char(o.started_at at time zone 'Africa/Cairo', 'DD Mon YYYY, HH24:MI'),
          to_char(o.ended_at at time zone 'Africa/Cairo', 'DD Mon YYYY, HH24:MI'),
          ceil(extract(epoch from o.ended_at - o.started_at) / 60)))
      else jsonb_build_object('subject', 'ByKonsol: test of the outage e-mail',
        'text', format(E'This is a test. ByKonsol works.\n\nWhen the sign-in page fails two times in a row, you get an e-mail like this one within 5 minutes, and one more when it answers again.\n\nPage: %s', address))
    end;
end $$;
comment on function public.fn_outage_mail_take(uuid) is 'Gives the function outage-mail (service role only) the message and the mailbox for one key, once';

create function public.fn_outage_mail_done(p_key uuid, p_error text) returns void
language sql security definer set search_path = pg_catalog, pg_temp as $$
  update audit.outage_mail set sent_at = case when p_error is null then now() end, error = p_error
  where key = p_key and taken_at is not null and sent_at is null;
$$;
comment on function public.fn_outage_mail_done(uuid, text) is 'The function outage-mail (service role only) tells whether the e-mail was sent';

revoke all on function audit.fn_outage_mail_post(), public.fn_outage_mail_take(uuid), public.fn_outage_mail_done(uuid, text)
  from public, anon, authenticated;
grant execute on function public.fn_outage_mail_take(uuid), public.fn_outage_mail_done(uuid, text) to service_role;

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
        with ended as (update audit.uptime_outage set ended_at = s.asked_at where ended_at is null returning id)
        insert into audit.outage_mail (kind, outage_id) select 'end', id from ended;
        s.failing_since := null;
      elsif s.failing_since is null then
        s.failing_since := s.asked_at; -- one failure alone can be a hiccup of the network
      else
        with began as (insert into audit.uptime_outage (started_at, reason) values (s.failing_since, why)
          on conflict ((true)) where ended_at is null do nothing returning id)
        insert into audit.outage_mail (kind, outage_id) select 'start', id from began;
      end if;
    end if;
  end if;
  update audit.uptime_state set request_id = net.http_get(url := s.url, timeout_milliseconds := 10000), asked_at = now(),
    failing_since = s.failing_since;
  begin
    perform audit.fn_outage_mail_post();
  exception when others then -- the checks go on when an e-mail cannot be asked for
    raise warning 'outage e-mail: %', sqlerrm;
  end;
end $$;
comment on function audit.fn_uptime_tick() is 'Notes the answer to the last request for the sign-in page, opens or closes an outage, has the e-mail about it sent, and asks again (every minute)';
