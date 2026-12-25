-- Demo visitors may act on behalf of a customer, vendor, LSP or internal user of the demo organization, also as External Admin.
-- All visitors share one account, so each visit has its own line: what one acts as does not change what another one sees.
-- For everybody else nothing changes: their visit is always the same one.

create function core.fn_visit() returns uuid
language sql stable set search_path to ''
as $$
  select case when core.fn_demo_visitor() then coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'session_id', '00000000-0000-0000-0000-000000000000')::uuid
    else '00000000-0000-0000-0000-000000000000'::uuid end
$$;
comment on function core.fn_visit() is 'The visit of a demo visitor (their sign-in), and zeros for everybody else. Keeps the visitors of one demo account apart in public.act_as_sessions and public.act_as_internal_sessions';
grant execute on function core.fn_visit() to anon, authenticated, service_role;

alter table public.act_as_sessions add column visit uuid not null default core.fn_visit(), drop constraint act_as_sessions_pkey, add constraint act_as_sessions_pkey primary key (user_id, visit);
alter table public.act_as_internal_sessions add column visit uuid not null default core.fn_visit(), drop constraint act_as_internal_sessions_pkey, add constraint act_as_internal_sessions_pkey primary key (user_id, visit);
comment on column public.act_as_sessions.visit is 'Zeros, or the visit of a demo visitor (core.fn_visit)';
comment on column public.act_as_internal_sessions.visit is 'Zeros, or the visit of a demo visitor (core.fn_visit)';
create policy "own visit" on public.act_as_sessions as restrictive for select to authenticated using (visit = (select core.fn_visit()));
create policy "own visit" on public.act_as_internal_sessions as restrictive for select to authenticated using (visit = (select core.fn_visit()));

-- An organization that is a Portal Customer itself, or also stands on the list of somebody outside the demo, has data there that a visitor must not see
create function core.trg_demo_party() returns trigger
language plpgsql security definer set search_path to ''
as $$
begin
  if new.ended_at is null and (not core.fn_demo_org_ours((select o.org_uid::text from core.organizations o where o.organization_id = new.party_organization_id))
    or core.portal_account(new.party_organization_id) in ('customer', 'platform') and not exists (select 1 from core.demo_account d where d.organization_id = new.party_organization_id)) then
    raise exception 'This is switched off in the demo.';
  end if;
  return new;
end $$;
revoke all on function core.trg_demo_party() from public, anon, authenticated;
drop trigger a_demo_off on public.act_as_sessions;
drop trigger a_demo_off on public.act_as_internal_sessions;
create trigger a_demo_party before insert or update on public.act_as_sessions for each row when (core.fn_demo_visitor()) execute function core.trg_demo_party();
-- RESET DEMO takes these lines away
create trigger zz_demo_keep after insert or update or delete on public.act_as_sessions for each row when (core.fn_demo_visitor()) execute function core.trg_demo_keep();
create trigger zz_demo_keep after insert or update or delete on public.act_as_internal_sessions for each row when (core.fn_demo_visitor()) execute function core.trg_demo_keep();

-- The same functions as before, each now looking only at its own visit
CREATE OR REPLACE FUNCTION public.fn__act_as_session()
 RETURNS act_as_sessions
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select s.* from act_as_sessions s
   where s.user_id = auth.uid() and s.visit = core.fn_visit() and s.ended_at is null
     and ((s.as_admin and s.party_organization_id = fn_acting_external_company())
          or ((s.tenant_id = current_tenant_id() or is_platform_admin())
              and s.party_type = any(fn_act_as_types())
              and fn__act_as_is_partner_in(s.tenant_id, s.party_organization_id, s.party_type)))
$function$;

CREATE OR REPLACE FUNCTION public.fn_act_as_current()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select public.fn__act_as_current_base() || jsonb_build_object(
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
  from (select 1) x left join users i on i.id = public.fn_acting_internal_user()
$function$;

CREATE OR REPLACE FUNCTION public.fn_act_as_start(p_company uuid, p_type text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_tenant uuid := current_tenant_id();
begin
  if auth.uid() is null or v_tenant is null then raise exception 'Sign in first'; end if;
  if not (p_type = any(fn_act_as_types())) then
    raise exception 'Your role cannot act as a %', case p_type when 'CUS' then 'customer' when 'VND' then 'vendor' when 'LSP' then 'logistics service provider' else coalesce(p_type,'?') end;
  end if;
  if not fn__act_as_is_partner(p_company, p_type) then
    raise exception 'This external organization is not in your organization''s data';
  end if;
  insert into act_as_sessions (user_id, tenant_id, party_organization_id, party_type, started_at, ended_at, as_admin)
  values (auth.uid(), v_tenant, p_company, p_type, now(), null, false)
  on conflict (user_id, visit) do update set tenant_id = excluded.tenant_id, party_organization_id = excluded.party_organization_id,
    party_type = excluded.party_type, started_at = now(), ended_at = null, as_admin = false;
  insert into act_as_log (user_id, tenant_id, party_organization_id, party_type, action) values (auth.uid(), v_tenant, p_company, p_type, 'start');
  return fn_act_as_current();
end $function$;

CREATE OR REPLACE FUNCTION public.fn_act_as_start_for(p_customer uuid, p_company uuid, p_type text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if not is_platform_admin() then raise exception 'Only the Portal Super Admin or Portal Admin can act for another organization'; end if;
  if core.portal_account(p_customer) is distinct from 'customer' then raise exception 'Choose a Portal Customer'; end if;
  if p_type not in ('CUS','VND','LSP') then raise exception 'Choose customer, vendor or LSP'; end if;
  if not fn__act_as_is_partner_in(p_customer, p_company, p_type) then raise exception 'This external organization is not in that Portal Customer''s data'; end if;
  insert into act_as_sessions (user_id, tenant_id, party_organization_id, party_type, started_at, ended_at, as_admin)
  values (auth.uid(), p_customer, p_company, p_type, now(), null, false)
  on conflict (user_id, visit) do update set tenant_id = excluded.tenant_id, party_organization_id = excluded.party_organization_id,
    party_type = excluded.party_type, started_at = now(), ended_at = null, as_admin = false;
  insert into act_as_log (user_id, tenant_id, party_organization_id, party_type, action) values (auth.uid(), p_customer, p_company, p_type, 'start');
  return fn_act_as_current();
end $function$;

CREATE OR REPLACE FUNCTION public.fn_act_as_external_start(p_customer uuid, p_company uuid, p_type text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_role text; v_tenant uuid; v_removed timestamptz; v_customer uuid := p_customer;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select portal_role::text, tenant_id, removed_at into v_role, v_tenant, v_removed from users where id = auth.uid() and is_active;
  if v_role in ('super_admin','portal_admin') then
    null;
  elsif v_role = 'logistics_manager' and v_removed is null then
    v_customer := coalesce(v_customer, v_tenant);
    if v_customer is distinct from v_tenant then raise exception 'You can act only for external organizations of your own organization'; end if;
  elsif v_role = 'logistics_director' and v_removed is null then
    if v_customer is null or not exists (select 1 from director_organizations dc where dc.user_id = auth.uid() and dc.tenant_id = v_customer and dc.ended_at is null) then
      raise exception 'You can act only for external organizations of your own organizations'; end if;
  else
    raise exception 'Only the Portal Super Admin, Portal Admin, Logistics Director or Logistics Manager can act as an external organization''s External Admin';
  end if;
  if core.portal_account(v_customer) is distinct from 'customer' then raise exception 'Choose a Portal Customer'; end if;
  if p_type not in ('CUS','VND','LSP') then raise exception 'Choose customer, vendor or LSP'; end if;
  if not fn__act_as_is_partner_in(v_customer, p_company, p_type) then raise exception 'This external organization is not in that Portal Customer''s data'; end if;
  update act_as_internal_sessions set ended_at = now() where user_id = auth.uid() and visit = core.fn_visit() and ended_at is null;
  update act_as_manager_sessions set ended_at = now() where user_id = auth.uid() and ended_at is null;
  insert into act_as_sessions (user_id, tenant_id, party_organization_id, party_type, started_at, ended_at, as_admin)
  values (auth.uid(), v_customer, p_company, p_type, now(), null, true)
  on conflict (user_id, visit) do update set tenant_id = excluded.tenant_id, party_organization_id = excluded.party_organization_id,
    party_type = excluded.party_type, started_at = now(), ended_at = null, as_admin = true;
  insert into act_as_log (user_id, tenant_id, party_organization_id, party_type, action) values (auth.uid(), v_customer, p_company, p_type, 'external admin start');
  return fn_act_as_current();
end $function$;

CREATE OR REPLACE FUNCTION public.fn_act_as_internal_start(p_user uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare t users;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into t from users where id = p_user;
  if t.id is null or not t.is_active or t.removed_at is not null or t.portal_role not in ('stakeholder_user','stakeholder_admin') then
    raise exception 'Choose an active Internal User'; end if;
  if not (t.tenant_id = any(public.fn_internal_as_companies())) then
    raise exception 'Only the Logistics Manager or Logistics Director of this organization can act as its Internal Users'; end if;
  update act_as_sessions set ended_at = now() where user_id = auth.uid() and visit = core.fn_visit() and ended_at is null;
  insert into act_as_internal_sessions (user_id, tenant_id, target_user_id, started_at, ended_at)
  values (auth.uid(), t.tenant_id, t.id, now(), null)
  on conflict (user_id, visit) do update set tenant_id = excluded.tenant_id, target_user_id = excluded.target_user_id, started_at = now(), ended_at = null;
  insert into act_as_log (user_id, tenant_id, action, detail)
  values (auth.uid(), t.tenant_id, 'internal user start', jsonb_build_object('target_user_id', t.id, 'full_name', t.full_name));
  return fn_act_as_current();
end $function$;

CREATE OR REPLACE FUNCTION public.fn_act_as_internal_stop()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare s act_as_internal_sessions;
begin
  update act_as_internal_sessions set ended_at = now() where user_id = auth.uid() and visit = core.fn_visit() and ended_at is null returning * into s;
  if s.user_id is not null then
    update act_as_sessions set ended_at = now() where user_id = auth.uid() and visit = core.fn_visit() and ended_at is null;
    insert into act_as_log (user_id, tenant_id, action, detail)
    values (s.user_id, s.tenant_id, 'internal user stop', jsonb_build_object('target_user_id', s.target_user_id));
  end if;
  return fn_act_as_current();
end $function$;

CREATE OR REPLACE FUNCTION public.fn_act_as_manager_stop()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare c uuid;
begin
  update act_as_manager_sessions set ended_at = now() where user_id = auth.uid() and ended_at is null returning customer_id into c;
  update act_as_internal_sessions set ended_at = now() where user_id = auth.uid() and visit = core.fn_visit() and ended_at is null;
  if c is not null then
    update act_as_sessions set ended_at = now() where user_id = auth.uid() and visit = core.fn_visit() and ended_at is null;
    insert into act_as_log (user_id, tenant_id, action) values (auth.uid(), c, 'manager stop');
  end if;
  return fn_act_as_current();
end $function$;

CREATE OR REPLACE FUNCTION public.fn_act_as_manager_start(p_customer uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if not exists (select 1 from users where id = auth.uid() and is_active and portal_role in ('super_admin','portal_admin'))
     and not (p_customer = any(public.fn_director_all_companies())) then
    raise exception 'Only the Portal Super Admin or Portal Admin can act as a Portal Customer''s Logistics Manager'; end if;
  if core.portal_account(p_customer) is distinct from 'customer' then raise exception 'Choose a Portal Customer'; end if;
  update act_as_internal_sessions set ended_at = now() where user_id = auth.uid() and visit = core.fn_visit() and ended_at is null;
  insert into act_as_manager_sessions (user_id, customer_id, started_at, ended_at) values (auth.uid(), p_customer, now(), null)
  on conflict (user_id) do update set customer_id = excluded.customer_id, started_at = now(), ended_at = null;
  update act_as_sessions set ended_at = now() where user_id = auth.uid() and visit = core.fn_visit() and ended_at is null and tenant_id <> p_customer;
  insert into act_as_log (user_id, tenant_id, action) values (auth.uid(), p_customer, 'manager start');
  return fn_act_as_current();
end $function$;

CREATE OR REPLACE FUNCTION public.fn_act_as_stop()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare s act_as_sessions;
begin
  update act_as_sessions set ended_at = now(), as_admin = false where user_id = auth.uid() and visit = core.fn_visit() and ended_at is null returning * into s;
  if s.user_id is not null then
    insert into act_as_log (user_id, tenant_id, party_organization_id, party_type, action) values (s.user_id, s.tenant_id, s.party_organization_id, s.party_type, 'stop');
  end if;
  return fn_act_as_current();
end $function$;

CREATE OR REPLACE FUNCTION public.fn_ctx()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := auth.uid();
  c text := current_setting('byk.ctx', true);
  j jsonb;
  v_ext uuid; v_mgr uuid; v_dir_all uuid[]; v_int_as uuid[]; v_int_user uuid; v_int_tenant uuid;
  v_dir uuid[]; v_role portal_role; v_tenant uuid; v_org text;
begin
  if c is not null and c <> '' then
    j := c::jsonb;
    if (j->>'uid') is not distinct from v_uid::text then return j; end if;
  end if;
  select s.party_organization_id into v_ext from public.act_as_sessions s join public.users u on u.id = s.user_id
   where s.user_id = v_uid and s.visit = core.fn_visit() and s.ended_at is null and s.as_admin
     and s.started_at > now() - interval '2 hours'
     and u.is_active
     and (u.portal_role in ('super_admin','portal_admin')
          or (u.portal_role = 'logistics_manager' and u.removed_at is null and s.tenant_id = u.tenant_id)
          or (u.portal_role = 'logistics_director' and u.removed_at is null
              and exists (select 1 from public.director_organizations dc
                           where dc.user_id = u.id and dc.tenant_id = s.tenant_id and dc.ended_at is null)))
   limit 1;
  select ms.customer_id into v_mgr from public.act_as_manager_sessions ms join public.users u on u.id = ms.user_id
   where ms.user_id = v_uid and ms.ended_at is null and ms.started_at > now() - interval '2 hours' and u.is_active
     and (u.portal_role in ('super_admin','portal_admin')
          or (u.portal_role = 'logistics_director' and u.removed_at is null
              and exists (select 1 from public.director_organizations dc
                           where dc.user_id = u.id and dc.tenant_id = ms.customer_id and dc.ended_at is null)))
   limit 1;
  select coalesce(array_agg(dc.tenant_id order by c2.legal_name_en), '{}'::uuid[]) into v_dir_all
    from public.director_organizations dc
    join public.users u on u.id = dc.user_id
    join core.organizations c2 on c2.organization_id = dc.tenant_id
   where dc.user_id = v_uid and dc.ended_at is null
     and u.is_active and u.removed_at is null and u.portal_role = 'logistics_director'
     and core.portal_account(c2.organization_id) = 'customer';
  v_int_as := case
    when v_ext is not null then '{}'::uuid[]
    when v_mgr is not null then array[v_mgr]
    else coalesce((
      select case when u.portal_role = 'logistics_manager' and core.portal_account(c2.organization_id) = 'customer' then array[u.tenant_id]
                  when u.portal_role = 'logistics_director' then v_dir_all end
        from public.users u join core.organizations c2 on c2.organization_id = u.tenant_id
       where u.id = v_uid and u.is_active and u.removed_at is null), '{}'::uuid[]) end;
  select s.target_user_id into v_int_user from public.act_as_internal_sessions s join public.users t on t.id = s.target_user_id
   where s.user_id = v_uid and s.visit = core.fn_visit() and s.ended_at is null and s.started_at > now() - interval '2 hours'
     and t.is_active and t.removed_at is null and t.tenant_id = s.tenant_id
     and t.portal_role in ('stakeholder_user','stakeholder_admin')
     and s.tenant_id = any(v_int_as)
   limit 1;
  if v_int_user is not null then
    select u.tenant_id into v_int_tenant from public.users u where u.id = v_int_user;
  end if;
  v_dir := case when v_mgr is not null or v_int_user is not null then '{}'::uuid[] else v_dir_all end;
  v_role := case when v_ext is not null then 'stakeholder_admin'::portal_role
                 when v_int_user is not null then (select u.portal_role from public.users u where u.id = v_int_user)
                 when v_mgr is not null then 'logistics_manager'::portal_role
                 else (select u.portal_role from public.users u where u.id = v_uid and u.is_active and u.removed_at is null) end;
  v_tenant := coalesce(v_ext, v_int_tenant, v_mgr, (select u.tenant_id from public.users u where u.id = v_uid and u.is_active and u.removed_at is null limit 1),
    -- signed in without an active account: a company that matches nothing. Without a sign-in (scheduled jobs) it stays null
    case when v_uid is not null then '00000000-0000-0000-0000-000000000000'::uuid end);
  select l.org_uid::text into v_org from core.org_tenant_link l where l.tenant_id = v_tenant limit 1;
  j := jsonb_build_object(
    'uid', v_uid, 'ext', v_ext, 'mgr', v_mgr, 'dir_all', to_jsonb(v_dir_all), 'int_as', to_jsonb(v_int_as),
    'int_user', v_int_user, 'int_tenant', v_int_tenant, 'dir', to_jsonb(v_dir), 'role', v_role,
    'tenant', v_tenant, 'org', v_org,
    'pa', coalesce(v_role in ('super_admin','portal_admin'), false),
    'sa', coalesce(v_role = 'super_admin', false));
  perform set_config('byk.ctx', j::text, true);
  return j;
end
$function$;

-- The other six languages of the new texts of the ACT AS window
insert into public.name_translations (en, kind, source, de, hi, pt, ja, ru, ko)
select v.en, 'dict', 'demo25', v.de, v.hi, v.pt, v.ja, v.ru, v.ko from (values
  ('Logistics Provider', 'Logistikdienstleister', 'लॉजिस्टिक्स प्रदाता', 'Provedor de logística', '物流プロバイダー', 'Логистический провайдер', '물류 제공업체'),
  ('Search logistics provider name or code', 'Name oder Code des Logistikdienstleisters suchen', 'लॉजिस्टिक्स प्रदाता का नाम या कोड खोजें', 'Pesquisar nome ou código do provedor de logística', '物流プロバイダー名またはコードを検索', 'Поиск по названию или коду логистического провайдера', '물류 제공업체 이름 또는 코드 검색'),
  ('LOGISTICS PROVIDER PORTAL', 'LOGISTIKDIENSTLEISTER-PORTAL', 'लॉजिस्टिक्स प्रदाता पोर्टल', 'PORTAL DO PROVEDOR DE LOGÍSTICA', '物流プロバイダーポータル', 'ПОРТАЛ ЛОГИСТИЧЕСКОГО ПРОВАЙДЕРА', '물류 제공업체 포털')
) v (en, de, hi, pt, ja, ru, ko)
where not exists (select 1 from public.name_translations n where lower(n.en) = lower(v.en));

select public.fn_app_change_note('Demo', 'Visitors who came in with TRY A DEMO can use ACT AS for customers, vendors, LSPs and internal users of the demo organization, also AS EXTERNAL ADMIN. Each visitor acts for themselves; RESET DEMO ends it.');
