-- "TRY A DEMO" on the sign-in page: a visitor chooses a demo organization and comes in as its Logistics Manager, to look and to edit.
-- What visitors change is kept in core.demo_change; RESET DEMO (Portal Super Admin and Portal Admin) puts it back.
-- Anybody can come in, so the limits are here and not only on the screens. The mark "demo" stands in the sign-in token
-- (auth.users.raw_app_meta_data), which only the server can write. A demo visitor is a demo account whose session did not
-- begin with the password: the person who has the password works in the demo as usual.

create table core.demo_account (
  user_id uuid primary key references public.users (id) on delete cascade,
  organization_id uuid not null unique references core.organizations (organization_id) on delete cascade,
  sort_order smallint not null default 100,
  is_open boolean not null default true,
  created_at timestamptz not null default now()
);
alter table core.demo_account enable row level security;
revoke all on core.demo_account from anon, authenticated;
grant select on core.demo_account to service_role;
select audit.fn_attach('core.demo_account');
comment on table core.demo_account is 'Demo organizations offered on the sign-in page, each with the Logistics Manager as whom a visitor comes in. is_open false takes one off the page. Written by core.fn_demo_offer';

create function core.fn_demo_visitor() returns boolean
language sql stable set search_path to ''
as $$
  select coalesce(c -> 'app_metadata' ->> 'demo' = 'true', false) and not coalesce(c -> 'amr' @> '[{"method": "password"}]', false)
  from (select nullif(current_setting('request.jwt.claims', true), '')::jsonb) v (c)
$$;
grant usage on schema core to anon, authenticated, service_role;
comment on function core.fn_demo_visitor() is 'True for a visitor who came in with TRY A DEMO: a demo account without the password';
grant execute on function core.fn_demo_visitor() to anon, authenticated, service_role;

-- Files do not pass the data API
create policy "demo visitors: no upload" on storage.objects as restrictive for insert to authenticated with check (not (select core.fn_demo_visitor()));
create policy "demo visitors: no change" on storage.objects as restrictive for update to authenticated using (not (select core.fn_demo_visitor()));
create policy "demo visitors: no delete" on storage.objects as restrictive for delete to authenticated using (not (select core.fn_demo_visitor()));

-- The sign-in service does not pass it either: one visitor could change the password, add a second step or link their own Google
-- account, and shut everybody else out. While an account is offered as a demo, nobody can. core.fn_demo_offer(…, false) frees it.
create function core.trg_demo_sign_in_kept() returns trigger
language plpgsql set search_path to ''
as $$
begin
  if tg_table_name = 'users' then
    if old.raw_app_meta_data ->> 'demo' = 'true' and new.raw_app_meta_data ->> 'demo' = 'true' then raise exception 'The sign-in of a demo account cannot be changed'; end if;
  elsif exists (select 1 from auth.users u where u.id = new.user_id and u.raw_app_meta_data ->> 'demo' = 'true') then
    raise exception 'The sign-in of a demo account cannot be changed';
  end if;
  return new;
end $$;
create trigger demo_sign_in_kept before update on auth.users for each row
  when (old.encrypted_password is distinct from new.encrypted_password or old.email is distinct from new.email or old.phone is distinct from new.phone
    or coalesce(old.email_change, '') is distinct from coalesce(new.email_change, '') or old.raw_user_meta_data is distinct from new.raw_user_meta_data)
  execute function core.trg_demo_sign_in_kept();
create trigger demo_sign_in_kept before insert on auth.identities for each row execute function core.trg_demo_sign_in_kept();
create trigger demo_sign_in_kept before insert on auth.mfa_factors for each row execute function core.trg_demo_sign_in_kept();

create function core.fn_demo_offer(p_user uuid, p_offer boolean default true, p_sort smallint default 100) returns void
language plpgsql security definer set search_path to ''
as $$
declare v_org uuid;
begin
  select u.tenant_id into v_org from public.users u where u.id = p_user and u.portal_role = 'logistics_manager' and u.is_active;
  if p_offer and v_org is null then raise exception 'Only an active Logistics Manager can be offered as a demo'; end if;
  update auth.users set raw_app_meta_data = case when p_offer then coalesce(raw_app_meta_data, '{}') || '{"demo": true}' else raw_app_meta_data - 'demo' end where id = p_user;
  delete from core.demo_account where user_id = p_user;
  if p_offer then insert into core.demo_account (user_id, organization_id, sort_order) values (p_user, v_org, p_sort); end if;
end $$;
comment on function core.fn_demo_offer(uuid, boolean, smallint) is 'Offers a Logistics Manager as a demo on the sign-in page, or takes the offer back. Run by hand in the database';
revoke all on function core.fn_demo_offer(uuid, boolean, smallint) from public, anon, authenticated;

create function public.fn_demo_list() returns table (id uuid, name text)
language sql stable security definer set search_path to ''
as $$
  select o.organization_id, coalesce(o.legal_name_en, o.legal_name_ar) from core.demo_account d join core.organizations o on o.organization_id = d.organization_id join public.users u on u.id = d.user_id and u.is_active
  where d.is_open order by d.sort_order, 2
$$;
comment on function public.fn_demo_list() is 'The demo organizations of the sign-in page. Server only (/api/demo)';

create function public.fn_demo_open(p_organization uuid) returns text
language plpgsql security definer set search_path to ''
as $$
declare v_user uuid; v_email text;
begin
  select a.id, a.email into v_user, v_email from core.demo_account d join public.users u on u.id = d.user_id and u.is_active join auth.users a on a.id = d.user_id
    where d.organization_id = p_organization and d.is_open and a.raw_app_meta_data ->> 'demo' = 'true';
  -- visits of yesterday end, those with the password stay
  delete from auth.sessions s where s.user_id = v_user and s.created_at < now() - interval '12 hours'
    and not exists (select 1 from auth.mfa_amr_claims m where m.session_id = s.id and m.authentication_method = 'password');
  return v_email;
end $$;
comment on function public.fn_demo_open(uuid) is 'The sign-in e-mail of the Logistics Manager of a demo organization, null when it is not offered. Ends visits older than 12 hours. Server only (/api/demo)';
revoke all on function public.fn_demo_list(), public.fn_demo_open(uuid) from public, anon, authenticated;
grant execute on function public.fn_demo_list(), public.fn_demo_open(uuid) to service_role;

-- The same function with one line more, for demo visitors
CREATE OR REPLACE FUNCTION public.fn_session_touch(p_device text, p_device_id text DEFAULT NULL::text, p_user_agent text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_sid uuid := nullif(auth.jwt() ->> 'session_id', '')::uuid;
  v_dev text := case when p_device = 'mobile' then 'mobile' else 'browser' end;
  v_row public.user_sessions;
  l public.session_limits;
  v_open int;
  v_max int;
  v_ip inet;
begin
  if v_uid is null or v_sid is null then return jsonb_build_object('ok', true, 'tracked', false); end if;
  -- visitors of a demo share one account: they are not counted, and one does not end the visit of another
  if core.fn_demo_visitor() then return jsonb_build_object('ok', exists (select 1 from auth.sessions where id = v_sid), 'tracked', false, 'reason', 'signed_out'); end if;
  select * into l from public.session_limits where id = 1;
  select * into v_row from public.user_sessions where session_id = v_sid;
  if found then
    if v_row.ended_at is not null then
      return jsonb_build_object('ok', false, 'reason', v_row.end_reason);
    end if;
    if not exists (select 1 from auth.sessions where id = v_sid) then
      update public.user_sessions set ended_at = now(), end_reason = 'signed_out' where session_id = v_sid;
      return jsonb_build_object('ok', false, 'reason', 'signed_out');
    end if;
    update public.user_sessions set last_seen = now() where session_id = v_sid;
    return jsonb_build_object('ok', true);
  end if;
  perform pg_advisory_xact_lock(hashtext('byk_session:' || v_uid::text));
  begin v_ip := split_part(coalesce(current_setting('request.headers', true)::json ->> 'x-forwarded-for', ''), ',', 1)::inet;
  exception when others then v_ip := null; end;
  update public.user_sessions u set ended_at = now(), end_reason = 'signed_out'
   where u.user_id = v_uid and u.ended_at is null and not exists (select 1 from auth.sessions s where s.id = u.session_id);
  with idle as (
    update public.user_sessions u set ended_at = now(), end_reason = 'idle'
     where u.user_id = v_uid and u.ended_at is null and u.last_seen < now() - make_interval(mins => l.idle_minutes)
    returning u.session_id)
  delete from auth.sessions s using idle where s.id = idle.session_id;
  if p_device_id is not null and p_device_id <> '' then
    with rep as (
      update public.user_sessions u set ended_at = now(), end_reason = 'replaced'
       where u.user_id = v_uid and u.ended_at is null and u.device_id = p_device_id
      returning u.session_id)
    delete from auth.sessions s using rep where s.id = rep.session_id;
  end if;
  select count(*) into v_open from public.user_sessions where user_id = v_uid and ended_at is null and device_class = v_dev;
  v_max := case when v_dev = 'mobile' then l.max_mobile else l.max_browser end;
  if l.enabled and v_open >= v_max then
    insert into public.user_sessions (session_id, user_id, device_class, device_id, user_agent, ip)
      values (v_sid, v_uid, v_dev, nullif(p_device_id, ''), left(p_user_agent, 400), v_ip);
    perform public.fn__session_end_all(v_uid, 'limit');
    return jsonb_build_object('ok', false, 'reason', 'limit');
  end if;
  insert into public.user_sessions (session_id, user_id, device_class, device_id, user_agent, ip)
    values (v_sid, v_uid, v_dev, nullif(p_device_id, ''), left(p_user_agent, 400), v_ip);
  return jsonb_build_object('ok', true, 'tracked', true);
end $function$;

-- The same function with one line more: a visitor who looks like a robot ends only this visit
CREATE OR REPLACE FUNCTION public.fn_session_flag_bot(p_signal text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare v_uid uuid := auth.uid(); v_sid uuid := nullif(auth.jwt() ->> 'session_id', '')::uuid; l public.session_limits;
begin
  if v_uid is null then return jsonb_build_object('ok', true); end if;
  select * into l from public.session_limits where id = 1;
  if not l.bot_check then return jsonb_build_object('ok', true, 'checked', false); end if;
  if core.fn_demo_visitor() then delete from auth.sessions where id = v_sid; return jsonb_build_object('ok', false, 'reason', 'bot'); end if;
  if l.bot_exempt_super and public.me_role()::text is not distinct from 'super_admin' then return jsonb_build_object('ok', true, 'exempt', true); end if;
  if v_sid is not null then
    update public.user_sessions set end_signal = left(p_signal, 200) where session_id = v_sid;
    if not found then
      insert into public.user_sessions (session_id, user_id, device_class, end_signal) values (v_sid, v_uid, 'browser', left(p_signal, 200));
    end if;
  end if;
  perform public.fn__session_end_all(v_uid, 'bot');
  return jsonb_build_object('ok', false, 'reason', 'bot');
end $function$;
