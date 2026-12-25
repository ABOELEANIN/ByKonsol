-- Many people at once: the questions that every page asks. The answers stay the same, only the way to them is shorter.
-- A function in plain SQL is planned again at each call. Written in PL/pgSQL its plan is kept for the connection.

-- The organizations that are partners of one's own organization, asked as one list and not one by one.
-- The words are those of core.portal_account: an active customer of the portal is no partner here.
CREATE OR REPLACE FUNCTION public.fn_partner_company_ids()
 RETURNS SETOF uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
as $$
declare v_org text := (select tl.org_uid from core.org_tenant_link tl where tl.tenant_id = public.current_tenant_id());
begin
  if v_org is null then return; end if;
  return query select tp.tenant_id from core.organization_partners cp join core.org_tenant_link tp on tp.org_uid = cp.partner_uid
    where cp.organization_uid = v_org
      and exists (select 1 from core.partner_code_link l where l.partner_uid = tp.org_uid and l.prt_type in ('VND', 'CUS', 'LSP'))
      and tp.org_uid not in (select r.org_uid from core.org_role r where r.role in ('PLT', 'PCL') and r.active);
end
$$;

-- Whose name one acts in: names are looked up only while somebody does.
CREATE OR REPLACE FUNCTION public.fn__act_as_current_base()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
as $$
declare
  s act_as_sessions; m uuid := fn_acting_manager_customer(); v_name text; v_code text;
begin
  select * into s from fn__act_as_session() x where x.user_id is not null;
  if s.user_id is not null then
    select v.name, v.prt_code into v_name, v_code from core.v_partner_organization v
     where v.tenant_id = s.tenant_id and v.organization_id = s.party_organization_id
     order by (v.prt_type = s.party_type) desc, v.prt_code limit 1;
  end if;
  return jsonb_build_object(
    'types', to_jsonb(fn_act_as_types()),
    'platform', coalesce(is_platform_admin(), false),
    'director', public.fn_is_director(),
    'active', s.user_id is not null,
    'as_admin', coalesce(s.as_admin, false) and s.user_id is not null,
    'customer_id', s.tenant_id,
    'customer_name', (select legal_name_en from core.organizations where organization_id = s.tenant_id),
    'organization_id', s.party_organization_id,
    'party_type', s.party_type,
    'started_at', s.started_at,
    'name', coalesce(v_name, (select legal_name_en from core.organizations where organization_id = s.party_organization_id)),
    'prt_code', v_code,
    'manager_customer_id', m,
    'manager_customer_name', (select legal_name_en from core.organizations where organization_id = m),
    'manager_names', case when m is not null then (select string_agg(u.full_name, ', ' order by u.full_name) from users u
                       where u.tenant_id = m and u.portal_role = 'logistics_manager' and u.removed_at is null) end);
end
$$;

CREATE OR REPLACE FUNCTION public.fn_act_as_current()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
as $$
begin
  return (select public.fn__act_as_current_base() || jsonb_build_object(
    'ext_ok', coalesce((select portal_role::text in ('super_admin','portal_admin','logistics_manager','logistics_director') from users where id = auth.uid() and is_active), false),
    'internal_ok', cardinality(public.fn_internal_as_companies()) > 0,
    'internal_user_id', i.id,
    'internal_user_name', i.full_name,
    'internal_username', i.username,
    'internal_role', i.portal_role,
    'internal_company_id', i.tenant_id,
    'internal_company_name', (select legal_name_en from core.organizations where organization_id = i.tenant_id),
    'internal_departments', (select string_agg(d.name, ', ' order by d.name) from user_departments ud join departments d on d.id = ud.department_id where ud.user_id = i.id),
    'internal_started_at', (select started_at from act_as_internal_sessions where user_id = auth.uid() and visit = core.fn_visit() and ended_at is null))
  from (select 1) x left join users i on i.id = public.fn_acting_internal_user());
end
$$;

-- The departments of the person in use, by name in small letters: one question instead of one per department.
create or replace function public.fn_my_department_names() returns text[]
 language plpgsql stable security definer set search_path to 'public'
as $$
declare v_me uuid := public.fn_me();
begin
  return array(
    select lower(d.name) from users u join departments d on d.id = u.department_id where u.id = v_me and u.is_active
    union
    select lower(d.name) from user_departments ud join departments d on d.id = ud.department_id join users u on u.id = ud.user_id
     where ud.user_id = v_me and u.is_active and d.organization_id = u.tenant_id);
end
$$;
revoke execute on function public.fn_my_department_names() from public, anon, authenticated;

create or replace function public.fn_in_department(p_name text) returns boolean
 language plpgsql stable security definer set search_path to 'public'
as $$
begin
  return coalesce(lower(p_name) = any (public.fn_my_department_names()), false);
end
$$;

create or replace function public.fn_act_as_types() returns text[]
 language plpgsql stable security definer set search_path to 'public'
as $$
declare v_names text[];
begin
  if auth.uid() is null then return array[]::text[]; end if;
  if is_platform_admin() or coalesce(me_role() = 'logistics_manager', false) then return array['CUS', 'VND', 'LSP']; end if;
  v_names := public.fn_my_department_names();
  return array_remove(array[
    case when 'sales' = any (v_names) then 'CUS' end,
    case when 'purchasing' = any (v_names) then 'VND' end,
    case when 'logistics' = any (v_names) then 'LSP' end], null);
end
$$;

-- Most people act in nobody's name: then the rules of it are not asked at all.
create or replace function public.fn__act_as_session() returns act_as_sessions
 language plpgsql stable security definer set search_path to 'public'
as $$
declare s act_as_sessions; v_uid uuid := auth.uid();
begin
  if v_uid is null or not exists (select 1 from act_as_sessions x where x.user_id = v_uid and x.ended_at is null) then return null; end if;
  select x.* into s from act_as_sessions x
   where x.user_id = v_uid and x.visit = core.fn_visit() and x.ended_at is null
     and ((x.as_admin and x.party_organization_id = fn_acting_external_company())
          or ((x.tenant_id = current_tenant_id() or is_platform_admin())
              and x.party_type = any (fn_act_as_types())
              and fn__act_as_is_partner_in(x.tenant_id, x.party_organization_id, x.party_type)));
  if not found then return null; end if;
  return s;
end
$$;

CREATE OR REPLACE FUNCTION public.fn_modules_off_of(p_user uuid)
 RETURNS uuid[]
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
as $$
begin
  return (select coalesce(array_agg(m.id), '{}'::uuid[])
    from public.user_module_settings s
    join public.users u on u.id = s.user_id and u.portal_role not in ('super_admin', 'portal_admin')
    join public.modules m on m.code = s.module_code
   where s.user_id = p_user and not s.enabled);
end
$$;

CREATE OR REPLACE FUNCTION public.fn_step_routed_to(p_ss uuid, p_user uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
as $$
begin
  return (select exists (
    select 1 from public.shipment_steps ss
    join public.steps st on st.id = ss.step_id
    join public.users u on u.id = p_user and u.is_active
    cross join lateral (select case when p_user = public.fn_me() then public.current_tenant_id() else u.tenant_id end tenant,
                               case when p_user = public.fn_me() then public.me_role() else u.portal_role end as role) me
    where ss.id = p_ss and st.sender_party is not null
      and ((me.tenant = ss.tenant_id
            and not exists (select 1 from public.step_assignments sa join public.departments d on d.id = sa.department_id
                             where sa.step_id = st.id and d.organization_id = ss.tenant_id)
            and (me.role in ('logistics_manager','stakeholder_admin')
                 or exists (select 1 from public.user_departments ud where ud.user_id = u.id
                             and ud.department_id = public.fn_party_department(ss.tenant_id, st.sender_party::text))))
        or (me.tenant <> ss.tenant_id and st.sender_party in ('VND', 'CNE', 'LSP') and me.tenant = public.fn_step_outside(ss.id)
            and (me.role in ('logistics_manager','stakeholder_admin')
                 or exists (select 1 from public.user_departments ud where ud.user_id = u.id
                             and ud.department_id = public.fn_outside_department(me.tenant, st.sender_party::text)))))));
end
$$;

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
    -- once a minute is enough: every page asks this, and two pages of one person would wait for each other
    if v_row.last_seen < now() - interval '1 minute' then update public.user_sessions set last_seen = now() where session_id = v_sid; end if;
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
