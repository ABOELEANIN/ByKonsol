-- Threads take turns by themselves (owner, 22 Dec 2026). Three lanes that run side by side, one thread at a time in each:
-- DB (changes to the live database), PROD (production deploy), TEST (test site). How to use it: docs/deploy-lanes.md.
-- Only the database owner (the Supabase connection of the threads) can call this; the app and its users cannot.
set local lock_timeout = '3s';

create table ops.deploy_lock (
  id bigint generated always as identity primary key,
  lane text not null check (lane in ('DB', 'PROD', 'TEST')),
  thread text not null check (thread <> ''),
  title text not null,
  what text not null,
  asked_at timestamptz not null default now(),
  seen_at timestamptz not null default now(),
  taken_at timestamptz,
  expires_at timestamptz,
  ended_at timestamptz,
  result text,
  check ((taken_at is null) = (expires_at is null))
);
comment on table ops.deploy_lock is 'Who changes the live database (DB), deploys to production (PROD) or to the test site (TEST), who waits, and what was done. One row per turn. Used by ops.fn_lane_*';
comment on column ops.deploy_lock.thread is 'Id of the project thread, cmsg_...';
comment on column ops.deploy_lock.seen_at is 'Last time a waiting thread asked. After 2 hours without asking it leaves the queue';
comment on column ops.deploy_lock.taken_at is 'Empty: still waiting';
comment on column ops.deploy_lock.expires_at is 'The lane is free for the next thread from here on, unless the thread keeps it';
comment on column ops.deploy_lock.result is 'What was done: migration names, or deployment id and commit';
create unique index ux_deploy_lock_holder on ops.deploy_lock (lane) where taken_at is not null and ended_at is null;
create unique index ux_deploy_lock_thread on ops.deploy_lock (lane, thread) where ended_at is null;
alter table ops.deploy_lock enable row level security;
revoke all on ops.deploy_lock from public, anon, authenticated, service_role;

create table ops.deploy_backup (
  id bigint generated always as identity primary key,
  thread text not null check (thread <> ''),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  ok boolean,
  run text
);
comment on table ops.deploy_backup is 'Backups made before a change or a deploy. One good backup serves everybody for 30 minutes, until the next database change. Used by ops.fn_backup_*';
comment on column ops.deploy_backup.run is 'Run id of the db-backup workflow in the backup repository';
alter table ops.deploy_backup enable row level security;
revoke all on ops.deploy_backup from public, anon, authenticated, service_role;

-- Every function starts here: one caller at a time, and turns that ran out are closed.
create function ops.fn_lane_tidy() returns timestamptz language plpgsql set search_path = pg_catalog, pg_temp as $$
declare v_now timestamptz;
begin
  perform pg_advisory_xact_lock(hashtext('ops.deploy_lock'));
  v_now := clock_timestamp();
  update ops.deploy_lock set ended_at = expires_at, result = 'ran out of time' where ended_at is null and expires_at <= v_now;
  update ops.deploy_lock set ended_at = v_now, result = 'left the queue' where ended_at is null and taken_at is null and seen_at < v_now - interval '2 hours';
  update ops.deploy_backup set finished_at = v_now, ok = false where finished_at is null and started_at < v_now - interval '20 minutes';
  return v_now;
end $$;
comment on function ops.fn_lane_tidy() is 'Closes turns, waiting threads and backups that ran out of time. Holds the lock of all lanes until the end of the transaction';

create function ops.fn_backup_fresh() returns boolean language sql stable set search_path = pg_catalog, pg_temp as $$
  select exists (
    select 1 from ops.deploy_backup b
    where b.ok and b.finished_at > clock_timestamp() - interval '30 minutes'
      -- a change that is running now started from this backup; a finished one is not in it
      and not exists (select 1 from ops.deploy_lock l where l.lane = 'DB' and l.taken_at is not null and l.ended_at > b.started_at)
      -- a migration applied without the lane
      and not exists (select 1 from supabase_migrations.schema_migrations m
        where m.version > to_char(b.started_at at time zone 'UTC', 'YYYYMMDDHH24MISS')
          and m.version < coalesce((select to_char(l.taken_at at time zone 'UTC', 'YYYYMMDDHH24MISS') from ops.deploy_lock l
            where l.lane = 'DB' and l.taken_at is not null and l.ended_at is null), '99999999999999')))
$$;
comment on function ops.fn_backup_fresh() is 'Is there a good backup of the last 30 minutes with no finished database change after it?';

create function ops.fn_lane_next() returns jsonb language sql stable set search_path = pg_catalog, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('lane', w.lane, 'thread', w.thread, 'title', w.title) order by w.lane), '[]')
  from (select distinct on (lane) lane, thread, title from ops.deploy_lock where ended_at is null and taken_at is null order by lane, id) w
  where not exists (select 1 from ops.deploy_lock h where h.lane = w.lane and h.taken_at is not null and h.ended_at is null)
$$;
comment on function ops.fn_lane_next() is 'The first waiting thread of every lane that is free';

create function ops.fn_lane_take(p_lane text, p_thread text, p_title text, p_what text, p_minutes integer default 20, p_backup boolean default null)
returns jsonb language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  v_now timestamptz := ops.fn_lane_tidy();
  v_until timestamptz := v_now + make_interval(mins => least(greatest(coalesce(p_minutes, 20), 1), 60));
  me ops.deploy_lock; holder ops.deploy_lock; first ops.deploy_lock; db ops.deploy_lock; backup ops.deploy_backup;
  v_free timestamptz; v_place bigint;
begin
  select * into me from ops.deploy_lock where lane = p_lane and thread = p_thread and ended_at is null;
  if me.taken_at is not null then return jsonb_build_object('status', 'yours', 'until', me.expires_at); end if;
  if me.id is null then
    insert into ops.deploy_lock (lane, thread, title, what) values (p_lane, p_thread, p_title, p_what) returning * into me;
  else
    update ops.deploy_lock set seen_at = v_now, title = p_title, what = p_what where id = me.id;
  end if;
  select count(*) into v_place from ops.deploy_lock where lane = p_lane and ended_at is null and taken_at is null and id <= me.id;

  select * into holder from ops.deploy_lock where lane = p_lane and taken_at is not null and ended_at is null;
  if holder.id is not null then
    return jsonb_build_object('status', 'wait', 'why', 'in use', 'by', holder.title, 'thread', holder.thread, 'until', holder.expires_at, 'place', v_place);
  end if;

  -- the first in the queue has 5 minutes to come; a backup that is running does not count against it
  select * into first from ops.deploy_lock where lane = p_lane and ended_at is null and taken_at is null order by id limit 1;
  select greatest(first.asked_at, (select max(ended_at) from ops.deploy_lock where lane = p_lane and taken_at is not null),
    (select max(coalesce(finished_at, v_now)) from ops.deploy_backup)) into v_free;
  if first.id <> me.id and v_free > v_now - interval '5 minutes' then
    return jsonb_build_object('status', 'wait', 'why', 'kept for the first in the queue', 'by', first.title, 'thread', first.thread,
      'until', v_free + interval '5 minutes', 'place', v_place);
  end if;

  select * into backup from ops.deploy_backup where finished_at is null order by id desc limit 1;
  if p_lane = 'DB' and backup.id is not null then
    return jsonb_build_object('status', 'wait', 'why', 'a backup is running', 'thread', backup.thread, 'place', v_place);
  end if;
  if coalesce(p_backup, p_lane <> 'TEST') and not ops.fn_backup_fresh() then
    if backup.id is not null then
      return jsonb_build_object('status', 'wait', 'why', 'a backup is running', 'thread', backup.thread, 'place', v_place);
    end if;
    select * into db from ops.deploy_lock where lane = 'DB' and taken_at is not null and ended_at is null;
    if db.id is not null then
      return jsonb_build_object('status', 'wait', 'why', 'needs a backup, and the database is being changed', 'by', db.title, 'thread', db.thread,
        'until', db.expires_at, 'place', v_place);
    end if;
    return jsonb_build_object('status', 'backup', 'why', 'no backup of the last 30 minutes that has the latest database change', 'place', v_place);
  end if;

  update ops.deploy_lock set taken_at = v_now, expires_at = v_until where id = me.id;
  return jsonb_build_object('status', 'yours', 'until', v_until);
end $$;
comment on function ops.fn_lane_take(text, text, text, text, integer, boolean) is 'Asks for a lane, and joins its queue. yours: go. wait: ask again later. backup: you are first, make a backup (you hold nothing meanwhile) and ask again';

create function ops.fn_lane_keep(p_lane text, p_thread text, p_minutes integer default 20) returns timestamptz language plpgsql set search_path = pg_catalog, pg_temp as $$
declare v_now timestamptz := ops.fn_lane_tidy(); v_until timestamptz;
begin
  update ops.deploy_lock set expires_at = greatest(expires_at, v_now + make_interval(mins => least(greatest(coalesce(p_minutes, 20), 1), 60)))
  where lane = p_lane and thread = p_thread and taken_at is not null and ended_at is null returning expires_at into v_until;
  if v_until is null then raise exception 'Stop: you do not hold the % lane. Ask for it again with ops.fn_lane_take', p_lane; end if;
  return v_until;
end $$;
comment on function ops.fn_lane_keep(text, text, integer) is 'Call it right before every step that changes something: gives more time, and fails when the lane was lost';

create function ops.fn_lane_release(p_lane text, p_thread text, p_result text) returns jsonb language plpgsql set search_path = pg_catalog, pg_temp as $$
declare v_now timestamptz := ops.fn_lane_tidy(); v_done boolean;
begin
  update ops.deploy_lock set ended_at = v_now, result = p_result where lane = p_lane and thread = p_thread and ended_at is null;
  v_done := found;
  return jsonb_build_object('released', v_done, 'tell', ops.fn_lane_next());
end $$;
comment on function ops.fn_lane_release(text, text, text) is 'Gives a lane back, or leaves its queue. tell: the threads to send a message, their turn has come';

create function ops.fn_backup_start(p_thread text) returns jsonb language plpgsql set search_path = pg_catalog, pg_temp as $$
declare v_now timestamptz := ops.fn_lane_tidy(); db ops.deploy_lock; b ops.deploy_backup;
begin
  select * into db from ops.deploy_lock where lane = 'DB' and taken_at is not null and ended_at is null;
  if db.id is not null then return jsonb_build_object('status', 'wait', 'why', 'the database is being changed', 'by', db.title, 'thread', db.thread, 'until', db.expires_at); end if;
  select * into b from ops.deploy_backup where finished_at is null limit 1;
  if b.id is not null and b.thread <> p_thread then return jsonb_build_object('status', 'wait', 'why', 'a backup is running, use that one', 'thread', b.thread); end if;
  if b.id is null then insert into ops.deploy_backup (thread, started_at) values (p_thread, v_now); end if;
  return jsonb_build_object('status', 'run it');
end $$;
comment on function ops.fn_backup_start(text) is 'Call it before starting the db-backup workflow. No database change starts until the backup is done (at most 20 minutes)';

create function ops.fn_backup_done(p_thread text, p_run text, p_ok boolean) returns jsonb language plpgsql set search_path = pg_catalog, pg_temp as $$
declare v_now timestamptz := ops.fn_lane_tidy();
begin
  update ops.deploy_backup set finished_at = v_now, ok = p_ok, run = p_run where thread = p_thread and finished_at is null;
  if not found then raise exception 'No backup of this thread is running: it took more than 20 minutes, or ops.fn_backup_start was not called'; end if;
  return jsonb_build_object('tell', ops.fn_lane_next());
end $$;
comment on function ops.fn_backup_done(text, text, boolean) is 'The workflow has finished: true only when its conclusion is success. tell: the threads to send a message';

create view ops.v_deploy_lane with (security_invoker = true) as
  select l.lane, case when l.taken_at is null then 'waiting' when l.ended_at is null and l.expires_at > now() then 'working' else 'last done' end as state,
    l.title, l.what, l.thread, l.asked_at, l.taken_at, l.expires_at, l.ended_at, l.result
  from ops.deploy_lock l
  where l.ended_at is null or l.id = (select max(d.id) from ops.deploy_lock d where d.lane = l.lane and d.taken_at is not null and d.ended_at is not null);
comment on view ops.v_deploy_lane is 'Every lane now: who works, who waits (oldest first by asked_at), and the last turn with its result';
revoke all on ops.v_deploy_lane from public, anon, authenticated, service_role;

revoke all on function ops.fn_lane_tidy(), ops.fn_backup_fresh(), ops.fn_lane_next(), ops.fn_lane_take(text, text, text, text, integer, boolean),
  ops.fn_lane_keep(text, text, integer), ops.fn_lane_release(text, text, text), ops.fn_backup_start(text), ops.fn_backup_done(text, text, boolean)
  from public, anon, authenticated, service_role;
