-- The owner gets an e-mail when the backups in Google Drive reach 40 GB of the 60 GB there (owner, 30 December 2026).
-- The backup job tells how much there is; the e-mail goes the way of the outage e-mail, from the owner's mailbox to itself.
set local lock_timeout = '3s';

alter table audit.outage_mail
  add column drive_bytes bigint check (drive_bytes >= 0),
  drop constraint outage_mail_kind_check,
  drop constraint outage_mail_check,
  add constraint outage_mail_kind_check check (kind in ('start', 'end', 'test', 'space')),
  add constraint outage_mail_check check ((kind in ('test', 'space')) = (outage_id is null)),
  add constraint outage_mail_space_check check ((kind = 'space') = (drive_bytes is not null));
comment on column audit.outage_mail.drive_bytes is 'Only for kind space: how much the backups in Google Drive used, in bytes';
comment on table audit.outage_mail is 'E-mails to the owner about outages (one at the start, one at the end) and about the space of the backups. The key lets the function outage-mail fetch the message once';

create function audit.fn_backup_space(p_bytes bigint) returns text
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  if p_bytes is null or p_bytes < 40 * 1024::bigint ^ 3 then return 'enough space'; end if;
  perform pg_advisory_xact_lock(hashtext('audit.fn_backup_space'));
  if exists (select 1 from audit.outage_mail where kind = 'space' and made_at > now() - interval '7 days') then return 'told this week'; end if;
  insert into audit.outage_mail (kind, drive_bytes) values ('space', p_bytes);
  return 'e-mail asked for';
end $$;
comment on function audit.fn_backup_space(bigint) is 'The backup job says how much its files in Google Drive use: from 40 GB on the owner gets an e-mail, at most one a week';
revoke all on function audit.fn_backup_space(bigint) from public, anon, authenticated;

create or replace function public.fn_outage_mail_take(p_key uuid) returns jsonb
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
        'subject', format('MyLogistics does not answer since %s', to_char(o.started_at at time zone 'Africa/Cairo', 'HH24:MI')),
        'text', format(E'The sign-in page of MyLogistics failed two times in a row.\n\nPage: %s\nSince: %s (Cairo time)\nAnswer: %s\n\nYou get one more e-mail when it answers again.',
          address, to_char(o.started_at at time zone 'Africa/Cairo', 'DD Mon YYYY, HH24:MI'), o.reason))
      when 'end' then jsonb_build_object(
        'subject', 'MyLogistics answers again',
        'text', format(E'The sign-in page of MyLogistics answers again.\n\nPage: %s\nFrom: %s\nTo: %s (Cairo time)\nMinutes: %s',
          address, to_char(o.started_at at time zone 'Africa/Cairo', 'DD Mon YYYY, HH24:MI'),
          to_char(o.ended_at at time zone 'Africa/Cairo', 'DD Mon YYYY, HH24:MI'),
          ceil(extract(epoch from o.ended_at - o.started_at) / 60)))
      when 'space' then jsonb_build_object(
        'subject', format('MyLogistics: the backups in Google Drive use %s GB', round(m.drive_bytes / 1024.0 ^ 3, 1)),
        'text', format(E'The backups of MyLogistics in Google Drive use %s GB. You asked for an e-mail from 40 GB on.\n\nYour organization has 60 GB in Google Drive, shared with its mail. When it is full, new backups fail and e-mails can stop arriving.\n\nTwo ways out: keep the backups for fewer days, or buy more space.\n\nLook: https://drive.google.com/drive/shared-drives\n\nYou get this e-mail at most once a week.',
          round(m.drive_bytes / 1024.0 ^ 3, 1)))
      else jsonb_build_object('subject', 'MyLogistics: test of the outage e-mail',
        'text', format(E'This is a test. MyLogistics works.\n\nWhen the sign-in page fails two times in a row, you get an e-mail like this one within 5 minutes, and one more when it answers again.\n\nPage: %s', address))
    end;
end $$;
