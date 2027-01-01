-- Phones per user, browsers per user and minutes without activity do not apply to the Portal Super Admin (owner, 1 January 2027).
-- The person who signed in counts, so this also holds while the Super Admin acts as somebody else. Everybody else keeps the limits.
create function core.fn_no_sign_in_limits(p_user uuid) returns boolean
language sql stable security definer set search_path to ''
as $$ select exists (select 1 from public.users u where u.id = p_user and u.portal_role::text = 'super_admin') $$;
revoke all on function core.fn_no_sign_in_limits(uuid) from public, anon, authenticated;

do $do$
declare v text; c record;
begin
  for c in select * from (values
    ('public.fn_session_touch(text,text,text)', 'u.last_seen < now() - make_interval(mins => l.idle_minutes)', 'u.last_seen < now() - make_interval(mins => l.idle_minutes) and not core.fn_no_sign_in_limits(v_uid)'),
    ('public.fn_session_touch(text,text,text)', 'if l.enabled and v_open >= v_max then', 'if l.enabled and v_open >= v_max and not core.fn_no_sign_in_limits(v_uid) then'),
    ('public.fn_session_admin_list()', 'u.last_seen >= now() - make_interval(mins => l.idle_minutes)', '(u.last_seen >= now() - make_interval(mins => l.idle_minutes) or core.fn_no_sign_in_limits(u.user_id))')
  ) x (fn, was, becomes) loop
    v := pg_get_functiondef(c.fn::regprocedure);
    if length(v) - length(replace(v, c.was, '')) <> length(c.was) then raise exception '%: the place was not found once', c.fn; end if;
    execute replace(v, c.was, c.becomes);
  end loop;
end $do$;

select public.fn_app_change_note('Sign-in security', 'The Portal Super Admin is exempt from three sign-in limits on the card SUPER ADMIN SETTINGS of ALL SETTINGS: phones per user, browsers per user and minutes without activity. Everybody else, the Portal Admin included, keeps them. The AI agent check keeps its own switch.');
