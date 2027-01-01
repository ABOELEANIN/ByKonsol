-- The Portal Super Admin signs in on as many devices as wanted; everybody else, the Portal Admin included, keeps the three limits.
reset role;
insert into public.session_limits (id) values (1) on conflict do nothing;
create table t.limits_before as select * from public.session_limits;
update public.session_limits set enabled = true, max_mobile = 1, max_browser = 1, idle_minutes = 30 where id = 1;
set session_replication_role = replica;
insert into t.ids values ('lim_super', md5('lim_super')::uuid), ('lim_portal', md5('lim_portal')::uuid);
insert into auth.users (id, email, aud, role) select t.id(k), k || '@example.com', 'authenticated', 'authenticated' from unnest(array['lim_super', 'lim_portal']) k;
insert into public.users (id, tenant_id, role, full_name, email, username, portal_role)
  select t.id(k), (select tenant_id from public.users where id = t.id('platform')), 'ADMIN', k, k || '@example.com', k, r::public.portal_role from (values ('lim_super', 'super_admin'), ('lim_portal', 'portal_admin')) v (k, r);
set session_replication_role = origin;
-- one more sign-in of this person on a device of its own, and what the app answers
create function t.sign_in(k text, device text, name text) returns jsonb language plpgsql as $$
declare s uuid := md5(k || name)::uuid;
begin
  insert into auth.sessions (id, user_id, created_at, updated_at) values (s, t.id(k), now(), now());
  perform t.as_person(k);
  perform set_config('request.jwt.claims', json_build_object('sub', t.id(k), 'role', 'authenticated', 'aal', 'aal2', 'session_id', s)::text, false);
  return public.fn_session_touch(device, name, 'test');
end $$;
create function t.open_sessions(k text) returns bigint language sql as $$ select count(*) from public.user_sessions u join auth.sessions s on s.id = u.session_id where u.user_id = t.id(k) and u.ended_at is null $$;

select t.sign_in('lim_super', 'browser', 'b1'), t.sign_in('lim_super', 'browser', 'b2'), t.sign_in('lim_super', 'mobile', 'm1'), t.sign_in('lim_super', 'mobile', 'm2');
select t.ok('sign-in limits', 'the Super Admin has two browsers and two phones open', t.open_sessions('lim_super') = 4, t.open_sessions('lim_super')::text);
update public.user_sessions set last_seen = now() - interval '5 days' where user_id = t.id('lim_super');
select t.ok('sign-in limits', 'and a third browser after days without activity ends none', t.sign_in('lim_super', 'browser', 'b3') ->> 'ok' = 'true' and t.open_sessions('lim_super') = 5, t.open_sessions('lim_super')::text);
select t.ok('sign-in limits', 'the page SESSIONS shows them all', (select (x ->> 'browser')::int = 3 and (x ->> 'mobile')::int = 2 from jsonb_array_elements(public.fn_session_admin_list() -> 'users') x where x ->> 'user_id' = t.id('lim_super')::text));
select t.ok('sign-in limits', 'a fourth browser too', t.sign_in('lim_super', 'browser', 'b4') ->> 'ok' = 'true' and t.open_sessions('lim_super') = 6);

select t.ok('sign-in limits', 'a Portal Admin has one browser', t.sign_in('lim_portal', 'browser', 'b1') ->> 'ok' = 'true');
select t.ok('sign-in limits', 'and a second one signs out of all', t.sign_in('lim_portal', 'browser', 'b2') ->> 'reason' = 'limit' and t.open_sessions('lim_portal') = 0);
select t.sign_in('lim_portal', 'browser', 'b5');
update public.user_sessions set last_seen = now() - interval '31 minutes' where user_id = t.id('lim_portal') and ended_at is null;
select t.ok('sign-in limits', 'a session without activity still stops counting', t.sign_in('lim_portal', 'browser', 'b6') ->> 'ok' = 'true' and t.open_sessions('lim_portal') = 1);
select t.ok('sign-in limits', 'and is closed for no activity', exists (select 1 from public.user_sessions where user_id = t.id('lim_portal') and end_reason = 'idle'));

-- acting as somebody else: it is still the Super Admin who signed in
select t.as_person('lim_super');
select public.fn_act_as_admin_start();
select t.ok('sign-in limits', 'acting as Portal Admin changes nothing', public.me_role()::text = 'portal_admin' and t.sign_in('lim_super', 'browser', 'b7') ->> 'ok' = 'true' and t.open_sessions('lim_super') = 7);
select public.fn_act_as_admin_stop();

update public.session_limits l set enabled = b.enabled, max_mobile = b.max_mobile, max_browser = b.max_browser, idle_minutes = b.idle_minutes from t.limits_before b where l.id = b.id;
delete from auth.sessions where user_id in (t.id('lim_super'), t.id('lim_portal'));
update public.user_sessions set ended_at = now(), end_reason = 'signed_out' where user_id in (t.id('lim_super'), t.id('lim_portal')) and ended_at is null;
